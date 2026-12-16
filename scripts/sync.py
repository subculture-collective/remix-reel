#!/usr/bin/env python3
"""Bring the engine catalog in line with the contest entries on archive.org.

Finds the entries of every contest year, keeps each item's complete metadata
response in the engine, reviews its MP4 for streaming from archive.org, and
writes what the browser needs: data/films.json, data/sitemap.xml and one set of
link-preview tags per film in data/head/. It never downloads video.

The open contest's entries are the items carrying its tag. Earlier years are the
collections archive.org curated for them. A film leaves the site when archive.org
removes it, when it leaves its contest's tag or collection, or when it is listed
in holds.json. A search that omits a known film does not remove it; only the
item's own metadata does.

A normal run checks the open contest and films not seen before. --full rechecks
earlier years too.
"""
import argparse
import fcntl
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
SITE = "https://remix-reel.subcult.tv"
OPEN = 2027
TAG = f"remix contest {OPEN}"
# archive.org holds no entry collection for 2021 or 2022.
PAST = [2026, 2025, 2024, 2023]
EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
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


def contest_collection(year: int) -> str:
    return f"{year}-public-domain-day-film-contest"


def contest_year(metadata: dict) -> int | None:
    held = metadata.get("collection") or []
    held = held if isinstance(held, list) else [held]
    for year in (OPEN, *PAST):
        if contest_collection(year) in held:
            return year
    return OPEN if has_tag(metadata) else None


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


def frames(identifier: str, files: list, video: dict) -> dict:
    """archive.org's still frames for the chosen video.

    Their addresses differ only in the time, so {prefix, at} stands for
    prefix_000001.jpg, prefix_000030.jpg and so on. The poster is the largest
    file, which is the most detailed frame.
    """
    roots = {video["name"], video.get("original")}
    stills = [f for f in files if f.get("format") == "Thumbnail"]
    own = [f for f in stills if f.get("original") in roots] or stills
    groups = {}
    for f in own:
        match = re.fullmatch(r"(.+)_(\d{6})\.jpg", f["name"])
        if match:
            groups.setdefault(match.group(1), {})[int(match.group(2))] = number(f.get("size"))
    if not groups:
        return {"prefix": "", "at": [], "poster": None}
    prefix, sizes = max(groups.items(), key=lambda g: len(g[1]))
    # Black frames from fades compress to a small fraction of the others.
    floor = max(sizes.values()) * 0.12
    return {"prefix": f"https://archive.org/download/{identifier}/{urllib.parse.quote(prefix)}",
            "at": sorted(at for at, size in sizes.items() if size >= floor), "poster": max(sizes, key=sizes.get)}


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
    year = contest_year(metadata)
    if not year:
        return None, "no longer in a contest"
    video = choose_file(payload.get("files", []), bound)
    if not video:
        return None, "no playable MP4"
    return {
        "year": year,
        "title": text(metadata.get("title")) or identifier,
        "creator": text(metadata.get("creator")),
        "description": plain(metadata.get("description")),
        "date": text(metadata.get("addeddate"))[:10],
        "file": video["name"], "md5": video.get("md5", ""),
        "runtime": round(number(video["length"])),
        "frames": frames(identifier, payload["files"], video),
        "license": text(metadata.get("licenseurl")),
        "sources": source_ids(identifier, metadata.get("description")),
    }, ""


class Archive:
    def __init__(self, delay: float):
        self.delay = delay

    def get(self, path: str) -> bytes:
        time.sleep(self.delay)
        request = urllib.request.Request("https://archive.org" + path, headers={"User-Agent": "RemixReel/1.0 (metadata sync; +https://remix-reel.subcult.tv)"})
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


def write_text(path: Path, value: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + ".tmp")
    temporary.write_text(value)
    temporary.chmod(0o644)
    os.replace(temporary, path)


def write_json(path: Path, value) -> None:
    write_text(path, json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")))


def public_facts(state: dict, awards: dict) -> dict:
    """The browser-facing file. Uploader addresses never enter the film record."""
    films, linked = {}, set()
    for identifier, known in state["films"].items():
        if known.get("access") not in ("public", "private"):
            continue
        film = known["film"]
        films[identifier] = {k: film[k] for k in ("year", "title", "creator", "description", "date", "runtime", "frames", "license", "sources")}
        # Some makers put their own address in a name or note. It stays on archive.org.
        films[identifier]["creator"] = EMAIL.sub("", film["creator"]).strip()
        films[identifier]["description"] = EMAIL.sub("[address on archive.org]", film["description"])
        linked.update(film["sources"])
    winners = {}
    for year, contest in awards.items():
        winners[year] = contest["source"]
        for rank, (identifier, award, *maker) in enumerate(contest["films"]):
            if identifier in films:
                films[identifier].update(award=award, rank=rank)
                # The announcement's credit, for an item whose record names no maker.
                films[identifier]["creator"] = films[identifier]["creator"] or "".join(maker)
    return {"films": films, "winners": winners, "sources": {s: state["sources"][s] for s in sorted(linked) if state["sources"].get(s)}}


def clock(seconds: int) -> str:
    return f"{seconds // 60}:{seconds % 60:02}"


def head(identifier: str, film: dict) -> str:
    """Link-preview tags for one film page; nginx puts them in the page."""
    by = f" by {film['creator']}" if film["creator"] else ""
    about = f"A {clock(film['runtime'])} film{by}, entered in the Internet Archive’s {film['year']} public domain film contest."
    tags = [("property", "og:title", film["title"]), ("property", "og:description", about), ("property", "og:type", "video.other"),
            ("property", "og:url", f"{SITE}/film/{identifier}"), ("property", "og:site_name", "Remix Reel"), ("name", "description", about)]
    if film["frames"]["at"]:
        tags += [("property", "og:image", f"{film['frames']['prefix']}_{film['frames']['poster']:06}.jpg"), ("name", "twitter:card", "summary_large_image")]
    return (f"<title>{html.escape(film['title'])} | Remix Reel</title>\n<link rel=\"canonical\" href=\"{SITE}/film/{identifier}\">\n"
            + "".join(f'<meta {kind}="{name}" content="{html.escape(value)}">\n' for kind, name, value in tags))


def write_site_files(data: Path, facts: dict) -> None:
    films = facts["films"]
    write_json(data / "films.json", facts)
    for identifier, film in films.items():
        write_text(data / "head" / f"{identifier}.html", head(identifier, film))
    for old in (data / "head").glob("*.html"):
        if old.name.removesuffix(".html") not in films:
            old.unlink()
    pages = ["/", *(f"/{year}" for year in PAST), *(f"/film/{i}" for i in sorted(films))]
    write_text(data / "sitemap.xml", '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
               + "".join(f"<url><loc>{SITE}{page}</loc></url>\n" for page in pages) + "</urlset>\n")


def look_up_sources(archive: Archive, state: dict, retry: bool) -> None:
    """Titles of linked works. One that archive.org does not list is kept as {}."""
    wanted = {s for known in state["films"].values() for s in known.get("film", {}).get("sources", [])}
    missing = sorted(s for s in wanted if s not in state["sources"] or retry and not state["sources"][s])
    # archive.org refuses long queries; 40 identifiers of 78 rpm records were too many.
    for start in range(0, len(missing), 20):
        batch = missing[start:start + 20]
        query = "identifier:(" + " OR ".join(f'"{i}"' for i in batch) + ")"
        found = {}
        for doc in archive.search(query, ["identifier", "title", "date", "year"], len(batch)):
            found[doc["identifier"]] = entry = {"title": text(doc.get("title"))}
            year = re.match(r"\d{4}", text(doc.get("date")) or text(doc.get("year")))
            if year:
                entry["year"] = year.group()
        state["sources"].update({i: found.get(i, {}) for i in batch})


def engine(steps: list, runtime: Path, notes: str) -> list:
    (runtime / "inputs/plan.tsv").write_text("".join("\t".join(s) + "\n" for s in steps))
    command = [str(ROOT / "scripts/compose.sh"), "run", "--rm", "-T", "-e", "REVIEW_NOTES", "-v", f"{ROOT / 'scripts/apply.sh'}:/apply.sh:ro",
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
    parser.add_argument("--full", action="store_true", help="recheck every film of earlier years, not only new ones")
    parser.add_argument("--delay", type=float, default=1.0, help="seconds between archive.org requests")
    args = parser.parse_args()
    inputs, state_path = args.runtime / "inputs", args.runtime / "state.json"
    inputs.mkdir(parents=True, exist_ok=True)
    lock = (args.runtime / "lock").open("w")
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        sys.exit("another sync is running")
    for old in inputs.iterdir():
        old.unlink()
    state = json.loads(state_path.read_text()) if state_path.exists() else {"films": {}, "sources": {}}
    if not args.public and any(k.get("access") == "public" for k in state["films"].values()):
        sys.exit("this catalog is public; pass --public, or the run would withdraw every film from the public engine")
    holds = json.loads((ROOT / "holds.json").read_text())
    archive = Archive(args.delay)
    contests = " OR ".join(f'collection:"{contest_collection(y)}"' for y in (OPEN, *PAST))
    found = [d["identifier"] for d in archive.search(f'(subject:"{TAG}" OR {contests}) AND mediatype:movies', ["identifier"], 5000)]

    steps, current, problems = [], {}, []
    for identifier in sorted({*found, *state["films"]}):
        if not SAFE_ID.match(identifier):
            problems.append(f"{identifier}: identifier not supported by the engine")
            continue
        known = state["films"].get(identifier, {})
        film, reason, snapshot = None, holds.get(identifier, ""), known.get("snapshot", "")
        if not args.full and not reason and known.get("access") in ("public", "private") and known["film"].get("year", OPEN) != OPEN:
            continue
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
        look_up_sources(archive, state, args.full)
    except (urllib.error.URLError, TimeoutError, ValueError) as error:
        problems.append(f"source titles unavailable ({error}); the site shows identifiers until the next run")
    write_json(state_path, state)
    facts = {"updated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
             **public_facts(state, json.loads((ROOT / "awards.json").read_text()))}
    write_site_files(args.runtime / "data", facts)
    for problem in problems:
        print(problem, file=sys.stderr)
    print(f"{len(found)} entries on archive.org, {len(facts['films'])} shown, {len(steps)} engine steps, {failed} failed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
