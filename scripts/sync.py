#!/usr/bin/env python3
"""Bring the engine catalog in line with the contest entries on archive.org.

Finds items carrying the contest's subject tag, keeps each item's complete
metadata response in the engine, reviews its MP4 for streaming from archive.org,
and writes data/films.json: the display facts the engine's catalog does not
carry (runtime, frames, license, linked sources). It never downloads video.

A film leaves the site when archive.org removes it, when its maker removes the
tag, or when it is listed in holds.json. A search that omits a known film does
not remove it; only the item's own metadata does.
"""
import argparse
import hashlib
import html
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
COLLECTION = "public-domain-film-contest"
TAG = "remix contest 2027"
SAFE_ID = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,200}$")
# Smaller derivatives first: they start faster and are enough for a web player.
FORMATS = ["h.264 720P", "h.264 IA", "h.264"]


def text(value) -> str:
    if isinstance(value, list):
        return "; ".join(text(v) for v in value)
    return "" if value is None else str(value).strip()


def plain(value) -> str:
    """Maker's notes as plain text, keeping their line breaks."""
    s = value if isinstance(value, str) else "\n".join(value or [])
    s = re.sub(r"<br\s*/?>|</?(?:div|p|li|ul|ol|h\d)\b[^>]*>", "\n", s, flags=re.I)
    s = html.unescape(re.sub(r"<[^>]*>", "", s)).replace(" ", " ")
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in s.splitlines()]
    return re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()


def has_tag(metadata: dict) -> bool:
    subject = metadata.get("subject") or []
    parts = subject if isinstance(subject, list) else [subject]
    return any(TAG == p.strip().lower() for s in parts for p in re.split(r"[;,]", s))


def number(value) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return 0.0


def choose_file(files: list, bound: str | None = None) -> dict | None:
    """Pick the MP4 to stream. A file already bound in the engine is kept."""
    usable = [f for f in files if f.get("name", "").lower().endswith(".mp4") and not re.search(r"[/\\\0]", f["name"])
              and str(f.get("private", "false")) != "true" and number(f.get("length")) > 0]
    if bound:
        return next((f for f in usable if f["name"] == bound), None)
    if not usable:
        return None
    # An item can hold several videos; the longest is the film.
    longest = max(round(number(f["length"])) for f in usable)
    same = [f for f in usable if round(number(f["length"])) >= longest - 1]
    return min(same, key=lambda f: (FORMATS.index(f["format"]) if f.get("format") in FORMATS else len(FORMATS),
                                    number(f.get("size")), f["name"]))


def frames(identifier: str, files: list, video: dict) -> list:
    """archive.org's still frames for the chosen video, as {at, url, bytes}."""
    roots = {video["name"], video.get("original")}
    stills = [f for f in files if f.get("format") == "Thumbnail"]
    own = [f for f in stills if f.get("original") in roots] or stills
    out = []
    for f in own:
        at = re.search(r"_(\d{6})\.jpg$", f["name"])
        if at:
            out.append({"at": int(at.group(1)), "bytes": int(number(f.get("size"))),
                        "url": f"https://archive.org/download/{identifier}/{urllib.parse.quote(f['name'])}"})
    # Black frames from fades compress to a small fraction of the others.
    floor = max((f["bytes"] for f in out), default=0) * 0.12
    return sorted((f for f in out if f["bytes"] >= floor), key=lambda f: f["at"])


def source_ids(identifier: str, description) -> list:
    """archive.org items the maker links in the notes, in order."""
    raw = html.unescape(text(description))
    found = re.findall(r"archive\.org/(?:details|download|embed)/([A-Za-z0-9][A-Za-z0-9_.-]*)", raw)
    return [i for i in dict.fromkeys(i.rstrip(".") for i in found) if i != identifier]


def describe(identifier: str, payload: dict, bound: str | None = None) -> tuple[dict | None, str]:
    """Return (film, "") or (None, reason the film cannot be shown)."""
    metadata = payload.get("metadata")
    if not metadata or payload.get("is_dark"):
        return None, "removed from archive.org"
    if metadata.get("identifier") != identifier or metadata.get("mediatype") != "movies":
        return None, "not a video item"
    if not has_tag(metadata):
        return None, "contest tag removed"
    video = choose_file(payload.get("files", []), bound)
    if not video:
        return None, "no playable MP4"
    stills = frames(identifier, payload["files"], video)
    # The largest file is the most detailed frame.
    poster = max(stills, key=lambda f: f["bytes"])["at"] if stills else None
    return {
        "title": text(metadata.get("title")) or identifier,
        "creator": text(metadata.get("creator")),
        "description": plain(metadata.get("description")),
        "date": text(metadata.get("addeddate"))[:10],
        "file": video["name"], "md5": video.get("md5", ""),
        "runtime": round(number(video["length"])),
        "frames": [{"at": f["at"], "url": f["url"]} for f in stills],
        "poster": poster,
        "license": text(metadata.get("licenseurl")),
        "sources": source_ids(identifier, metadata.get("description")),
    }, ""


class Archive:
    def __init__(self, delay: float):
        self.delay = delay

    def get(self, path: str) -> bytes:
        time.sleep(self.delay)
        request = urllib.request.Request("https://archive.org" + path, headers={"User-Agent": "archive-metadata-sync/1.0"})
        with urllib.request.urlopen(request, timeout=60) as response:
            return response.read()

    def search(self, query: str, fields: list, rows: int) -> list:
        params = [("q", query), *(("fl[]", f) for f in fields), ("sort[]", "identifier asc"), ("rows", rows), ("output", "json")]
        response = json.loads(self.get("/advancedsearch.php?" + urllib.parse.urlencode(params)))["response"]
        if response["numFound"] > rows:
            raise RuntimeError(f"search returned {response['numFound']} results, more than the {rows} requested")
        return response["docs"]


def review(film: dict, snapshot: str, notes: str, public: bool, shown: bool = True) -> dict:
    return {"snapshot_sha256": snapshot, "files": [film["file"]] if shown else [], "playback": shown,
            "public": shown and public, "notes": notes}


def plan(identifier: str, film: dict | None, snapshot: str, known: dict, notes: str, public: bool, inputs: Path) -> list:
    """Write the engine inputs a film needs and return its steps."""
    steps = []
    access = "public" if public else "private"
    flags = f"--collection {COLLECTION} --id {identifier}"

    def add(step: str, args: str, name: str, value) -> None:
        (inputs / f"{identifier}.{step}.json").write_text(json.dumps(value, ensure_ascii=False))
        steps.append((step, identifier, f"{args} --file /inputs/{name}"))

    if film is None:
        if known.get("access") in ("public", "private"):
            add("withdraw", f"review-transport {flags} --representation film", f"{identifier}.withdraw.json",
                {"review": review(known["film"], known["snapshot"], notes, public, shown=False)})
        return steps
    representation = {"id": "film", "media": "video", "source_item_id": identifier, "snapshot_sha256": snapshot,
                      "file": film["file"], "collections": [COLLECTION], "extension": {"video": {"episode_id": identifier}}}
    approve = " --approve-public" if public else ""
    if not known.get("snapshot"):
        steps.append(("source", identifier, f"import-source {flags} --file /inputs/{identifier}.source.json"))
        add("catalog", "import-catalog", f"{identifier}.catalog.json",
            {"id": identifier, "title": film["title"], "description": film["description"], "date": film["date"],
             "creator": film["creator"], "collections": [COLLECTION], "representations": [representation]})
    elif known["snapshot"] != snapshot:
        steps.append(("source", identifier, f"import-source {flags} --file /inputs/{identifier}.source.json"))
        add("rebind", f"rebind-representation {flags} --representation film{approve}", f"{identifier}.rebind.json",
            {"representation": representation, "review": review(film, snapshot, notes, public)})
        return steps
    if known.get("access") != access:
        add("review", f"review-transport {flags} --representation film{approve}", f"{identifier}.review.json",
            {"review": review(film, snapshot, notes, public)})
    return steps


def record(known: dict, step: str, film: dict | None, snapshot: str, public: bool) -> None:
    """Remember a step the engine accepted, so a rerun resumes after it."""
    access = "public" if public else "private"
    if step == "withdraw":
        known["access"] = "withdrawn"
    elif step == "catalog":
        known.update(snapshot=snapshot, film=film, access="unreviewed")
    elif step == "rebind":
        known.update(snapshot=snapshot, film=film, access=access)
    elif step == "review":
        known["access"] = access


def new_snapshot(known: dict, film: dict, raw: bytes) -> str:
    """The snapshot this film should bind.

    archive.org's response differs between fetches even when nothing about the
    film changed, so the bound snapshot stays until something shown does. When
    only this script's reading of the same response changed, the engine has
    nothing to do and the record is updated here.
    """
    if film == known.get("film"):
        return known["snapshot"]
    digest = hashlib.sha256(raw).hexdigest()
    if digest == known.get("snapshot"):
        known["film"] = film
    return digest


def write_json(path: Path, value) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(value, ensure_ascii=False, indent=1, sort_keys=True))
    temporary.chmod(0o644)
    os.replace(temporary, path)


def public_facts(state: dict) -> dict:
    """The browser-facing file. Uploader addresses never enter the film record."""
    films = {}
    for identifier, known in state["films"].items():
        if known.get("access") not in ("public", "private"):
            continue
        film = known["film"]
        films[identifier] = {k: film[k] for k in ("title", "creator", "description", "runtime", "frames", "poster", "license")}
        films[identifier]["sources"] = [{"id": s, **state["sources"].get(s, {})} for s in film["sources"]]
    return films


def look_up_sources(archive: Archive, state: dict) -> None:
    wanted = {s for known in state["films"].values() for s in known.get("film", {}).get("sources", [])}
    missing = sorted(wanted - state["sources"].keys())
    for start in range(0, len(missing), 40):
        batch = missing[start:start + 40]
        query = "identifier:(" + " OR ".join(f'"{i}"' for i in batch) + ")"
        for doc in archive.search(query, ["identifier", "title", "date", "year"], len(batch)):
            entry = {"title": text(doc.get("title"))}
            year = re.match(r"\d{4}", text(doc.get("date")) or text(doc.get("year")))
            if year:
                entry["year"] = year.group()
            state["sources"][doc["identifier"]] = entry


def engine(steps: list, runtime: Path, notes: str) -> list:
    (runtime / "inputs/plan.tsv").write_text("".join("\t".join(s) + "\n" for s in steps))
    command = ["docker", "compose", "--env-file", str(ROOT / "deploy/archive-core.env"), "-f", str(ROOT / "deploy/compose.yml"),
               "run", "--rm", "-T", "-e", "REVIEW_NOTES", "-v", f"{ROOT / 'scripts/apply.sh'}:/apply.sh:ro",
               "--entrypoint", "sh", "operator", "/apply.sh", "/inputs/plan.tsv"]
    done = subprocess.run(command, stdout=subprocess.PIPE, text=True, env={**os.environ, "REVIEW_NOTES": notes})
    results = [tuple(line.split("\t")) for line in done.stdout.splitlines() if line.count("\t") == 2]
    if len(results) != len(steps):
        print(f"engine reported {len(results)} of {len(steps)} steps", file=sys.stderr)
    return results


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--runtime", type=Path, default=ROOT / "runtime")
    parser.add_argument("--notes", required=True, help="who authorized this review, recorded with every decision")
    parser.add_argument("--public", action="store_true", help="approve films for a public engine; needs the owner's decision")
    parser.add_argument("--delay", type=float, default=1.0, help="seconds between archive.org requests")
    args = parser.parse_args()
    inputs, state_path = args.runtime / "inputs", args.runtime / "state.json"
    inputs.mkdir(parents=True, exist_ok=True)
    for old in inputs.iterdir():
        old.unlink()
    state = json.loads(state_path.read_text()) if state_path.exists() else {"films": {}, "sources": {}}
    if not args.public and any(k.get("access") == "public" for k in state["films"].values()):
        sys.exit("this catalog is public; pass --public, or the run would withdraw every film from the public engine")
    holds = json.loads((ROOT / "holds.json").read_text())
    archive = Archive(args.delay)
    found = [d["identifier"] for d in archive.search(f'subject:"{TAG}" AND mediatype:movies', ["identifier"], 5000)]

    steps, current, problems = [], {}, []
    for identifier in sorted({*found, *state["films"]}):
        if not SAFE_ID.match(identifier):
            problems.append(f"{identifier}: identifier not supported by the engine")
            continue
        known = state["films"].get(identifier, {})
        film, reason, snapshot = None, holds.get(identifier, ""), known.get("snapshot", "")
        if not reason:
            try:
                raw = archive.get(f"/metadata/{identifier}")
                film, reason = describe(identifier, json.loads(raw), known.get("film", {}).get("file"))
            except (urllib.error.URLError, TimeoutError, ValueError) as error:
                problems.append(f"{identifier}: metadata unavailable ({error}); left unchanged")
                continue
            if film:
                snapshot = new_snapshot(known, film, raw)
                (inputs / f"{identifier}.source.json").write_bytes(raw)
        if film is None:
            problems.append(f"{identifier}: not shown, {reason}")
        current[identifier] = (film, snapshot)
        steps += plan(identifier, film, snapshot, known, args.notes, args.public, inputs)

    failed = 0
    if steps:
        for status, step, identifier in engine(steps, args.runtime, args.notes):
            if status == "ok":
                record(state["films"].setdefault(identifier, {}), step, *current[identifier], args.public)
            else:
                failed += 1
                problems.append(f"{identifier}: engine refused {step}")
        write_json(state_path, state)
    for used in inputs.iterdir():
        used.unlink()  # Source responses include uploader addresses; the engine keeps its own copy.
    try:
        look_up_sources(archive, state)
    except (urllib.error.URLError, TimeoutError, ValueError) as error:
        problems.append(f"source titles unavailable ({error}); the site shows identifiers until the next run")
    write_json(state_path, state)
    films = public_facts(state)
    write_json(args.runtime / "data/films.json", {"updated": datetime.now(timezone.utc).isoformat(timespec="seconds"), "films": films})
    for problem in problems:
        print(problem, file=sys.stderr)
    print(f"{len(found)} tagged on archive.org, {len(films)} shown, {len(steps)} engine steps, {failed} failed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
