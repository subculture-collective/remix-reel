import json
import tempfile
import unittest
from pathlib import Path

import sync


def mp4(name, fmt="MPEG4", size=100, length="60", **extra):
    return {"name": name, "format": fmt, "size": str(size), "length": length, **extra}


def payload(**metadata):
    base = {"identifier": "film", "mediatype": "movies", "subject": "Remix Contest 2027", "title": "A Film",
            "addeddate": "2026-12-01 10:00:00", "uploader": "maker@example.com"}
    return {"metadata": {**base, **metadata}, "files": [
        mp4("a.mp4", size=900, md5="x"), mp4("a.ia.mp4", "h.264 IA", 100, original="a.mp4"),
        {"name": "film.thumbs/a b_000030.jpg", "format": "Thumbnail", "size": "900", "original": "a.mp4"},
        {"name": "film.thumbs/a b_000001.jpg", "format": "Thumbnail", "size": "300", "original": "a.mp4"},
        {"name": "film.thumbs/a b_000060.jpg", "format": "Thumbnail", "size": "20", "original": "a.mp4"}]}


class Files(unittest.TestCase):
    def test_prefers_the_smaller_streaming_derivative(self):
        files = [mp4("a.mp4", size=900), mp4("a.ia.mp4", "h.264 IA", 100), mp4("a_720p.mp4", "h.264 720P", 300)]
        self.assertEqual(sync.choose_file(files)["name"], "a_720p.mp4")

    def test_longest_video_wins_in_a_multi_video_item(self):
        self.assertEqual(sync.choose_file([mp4("trailer.mp4", "h.264 IA", length="20"), mp4("film.mp4", length="200")])["name"], "film.mp4")

    def test_skips_private_nested_and_unplayable(self):
        self.assertIsNone(sync.choose_file([mp4("a.mp4", private="true"), mp4("x/a.mp4"), mp4("b.mov"), mp4("c.mp4", length=None)]))

    def test_keeps_the_bound_file_when_a_better_one_appears(self):
        files = [mp4("a.mp4"), mp4("a.ia.mp4", "h.264 IA", 1)]
        self.assertEqual(sync.choose_file(files, "a.mp4")["name"], "a.mp4")
        self.assertIsNone(sync.choose_file(files, "gone.mp4"))


class Describe(unittest.TestCase):
    def test_film_record_has_no_uploader_address(self):
        film, reason = sync.describe("film", payload())
        self.assertEqual(reason, "")
        self.assertNotIn("maker@example.com", json.dumps(film))
        self.assertEqual(film["file"], "a.ia.mp4")
        self.assertEqual(film["year"], 2027)
        self.assertEqual(film["frames"], {"prefix": "https://archive.org/download/film/film.thumbs/a%20b", "at": [1, 30], "poster": 30})

    def test_frames_come_from_one_video(self):
        stills = [{"name": f"t/{n}_{at:06}.jpg", "format": "Thumbnail", "size": "9"} for n, at in (("a", 1), ("b", 1), ("b", 30))]
        self.assertEqual(sync.frames("film", stills, mp4("c.mp4"))["at"], [1, 30])
        self.assertEqual(sync.frames("film", [], mp4("c.mp4"))["at"], [])

    def test_contest_year(self):
        held = {"collection": ["2025-public-domain-day-film-contest", "opensource_movies"]}
        self.assertEqual(sync.contest_year(held), 2025)
        self.assertEqual(sync.contest_year({**held, "subject": "remix contest 2027"}), 2025)
        self.assertEqual(sync.contest_year({"collection": "opensource_movies", "subject": "remix contest 2027"}), 2027)
        self.assertIsNone(sync.contest_year({"subject": "remix contest 2026"}))

    def test_reasons_a_film_is_not_shown(self):
        self.assertEqual(sync.describe("film", {}), (None, "removed from archive.org"))
        self.assertEqual(sync.describe("film", {**payload(), "is_dark": True})[1], "removed from archive.org")
        self.assertEqual(sync.describe("film", payload(subject="cats"))[1], "no longer in a contest")
        self.assertEqual(sync.describe("film", payload(mediatype="audio"))[1], "not a video item")

    def test_tag_inside_a_list_or_joined_string(self):
        self.assertTrue(sync.has_tag({"subject": ["dance", "remix contest 2027"]}))
        self.assertTrue(sync.has_tag({"subject": "dance; Remix Contest 2027"}))
        self.assertFalse(sync.has_tag({"subject": "remix contest 2026"}))

    def test_notes_become_plain_text_with_line_breaks(self):
        self.assertEqual(sync.plain("<div>One&nbsp;&amp;</div><div>Two<br />Three</div><script>"), "One &\n\nTwo\nThree")

    def test_linked_sources_once_each_without_the_film_itself(self):
        notes = ('<a href="https://archive.org/details/tabu-1931">Tabu</a> https://archive.org/details/tabu-1931. '
                 "https://archive.org/download/song.1926/x.mp3 https://archive.org/details/film")
        self.assertEqual(sync.source_ids("film", notes), ["tabu-1931", "song.1926"])


class Plan(unittest.TestCase):
    def run_plan(self, film, snapshot, known, public=False):
        with tempfile.TemporaryDirectory() as directory:
            steps = sync.plan("film", film, snapshot, known, "Reviewed", public, Path(directory))
            written = {p.name: json.loads(p.read_text()) for p in Path(directory).iterdir()}
        return [s[0] for s in steps], steps, written

    def setUp(self):
        self.film, _ = sync.describe("film", payload())

    def test_new_film(self):
        names, _, written = self.run_plan(self.film, "a" * 64, {})
        self.assertEqual(names, ["source", "catalog", "review"])
        review = written["film.review.json"]["review"]
        self.assertTrue(review["playback"])
        self.assertFalse(review["public"])
        self.assertNotIn("download", review)

    def test_every_planned_input_exists(self):
        _, steps, written = self.run_plan(self.film, "a" * 64, {}, public=True)
        for step, _, args in steps:
            if step != "source":
                self.assertIn(args.split("/inputs/")[1], written)
        self.assertIn("--approve-public", steps[-1][2])

    def test_unchanged_changed_and_withdrawn(self):
        known = {"film": self.film, "snapshot": "a" * 64, "access": "private"}
        self.assertEqual(self.run_plan(self.film, "a" * 64, known)[0], [])
        self.assertEqual(self.run_plan(self.film, "b" * 64, known)[0], ["source", "rebind"])
        names, _, written = self.run_plan(None, "a" * 64, known)
        self.assertEqual(names, ["withdraw"])
        self.assertFalse(written["film.withdraw.json"]["review"]["playback"])
        known["access"] = "withdrawn"
        self.assertEqual(self.run_plan(None, "a" * 64, known)[0], [])
        self.assertEqual(self.run_plan(self.film, "a" * 64, known)[0], ["review"])

    def test_snapshot_changes_only_with_what_is_shown(self):
        raw = b'{"a":1}'
        known = {}
        first = sync.new_snapshot(known, self.film, raw)
        known.update(film=self.film, snapshot=first)
        self.assertEqual(sync.new_snapshot(known, self.film, b'{"a":2}'), first)
        edited = {**self.film, "title": "New"}
        self.assertNotEqual(sync.new_snapshot(known, edited, b'{"a":2}'), first)
        self.assertEqual(known["film"], self.film)
        self.assertEqual(sync.new_snapshot(known, edited, raw), first)
        self.assertEqual(known["film"], edited)

    def test_failed_import_resumes_and_withdrawn_films_leave_the_facts(self):
        known = {}
        sync.record(known, "source", self.film, "a" * 64, False)
        self.assertEqual(self.run_plan(self.film, "a" * 64, known)[0], ["source", "catalog", "review"])
        sync.record(known, "catalog", self.film, "a" * 64, False)
        self.assertEqual(self.run_plan(self.film, "a" * 64, known)[0], ["review"])
        state = {"films": {"film": known}, "sources": {}}
        self.assertEqual(sync.public_facts(state, {})["films"], {})
        sync.record(known, "review", self.film, "a" * 64, False)
        self.assertIn("film", sync.public_facts(state, {})["films"])
        sync.record(known, "withdraw", None, "a" * 64, False)
        self.assertEqual(sync.public_facts(state, {})["films"], {})

    def test_awards_sources_and_previews(self):
        film = {**self.film, "title": 'A "<b>" Film', "sources": ["known", "gone"]}
        state = {"films": {"film": {"film": film, "access": "public"}}, "sources": {"known": {"title": "T"}, "gone": {}, "unused": {"title": "U"}}}
        facts = sync.public_facts(state, {"2026": {"source": "https://x", "films": [["other", "First place"], ["film", "Finalist"]]}})
        self.assertEqual((facts["films"]["film"]["award"], facts["films"]["film"]["rank"]), ("Finalist", 1))
        self.assertEqual(facts["sources"], {"known": {"title": "T"}})
        film.update(creator="me@mail.example.com", description="Write to a.b+c@example.org.")
        masked = sync.public_facts(state, {})["films"]["film"]
        self.assertEqual((masked["creator"], masked["description"]), ("", "Write to [address on archive.org]."))
        tags = sync.head("film", film)
        self.assertNotIn("<b>", tags)
        self.assertIn("a%20b_000030.jpg", tags)
        with tempfile.TemporaryDirectory() as directory:
            data = Path(directory)
            sync.write_text(data / "head/withdrawn.html", "x")
            sync.write_site_files(data, facts)
            self.assertEqual([p.name for p in (data / "head").iterdir()], ["film.html"])
            self.assertIn("/film/film</loc>", (data / "sitemap.xml").read_text())


if __name__ == "__main__":
    unittest.main()
