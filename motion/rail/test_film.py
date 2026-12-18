import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from statistics import mean
from struct import iter_unpack

FILM = Path(__file__).resolve().with_name("film.py")
SCRIPTS = FILM.parents[2] / "scripts/pipeline/fixtures/rail-scripts.json"


def lesson(step_ms=400):
    parts = []
    start = 0
    for i, script in enumerate(json.loads(SCRIPTS.read_text(encoding="utf-8"))):
        speech = start + (1000 if i == 0 else 0)
        words = [
            {
                "w": token,
                "s": (speech + step_ms * j) / 1000,
                "e": (speech + step_ms * (j + 1) - 1) / 1000,
            }
            for j, token in enumerate(script.split())
        ]
        end = speech + step_ms * len(words) + 2000
        parts.append(
            {
                "id": f"cell-{i}",
                "kind": "recap" if i == 2 else "topic",
                "script": script,
                "start": start / 1000,
                "end": end / 1000,
                "words": words,
            }
        )
        start = end
    return {"format": "rail-motion-v1", "parts": parts}


def run_film(timeline, *options):
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "timeline.json"
        path.write_text(json.dumps(timeline), encoding="utf-8")
        return subprocess.run(
            [sys.executable, "-B", "-O", FILM, path.name, *options],
            capture_output=True,
            cwd=folder,
        )


def train_center(frame):
    stride = 1920 * 4
    row = frame[605 * stride : 606 * stride]
    return mean(
        x
        for x, (b, g, r) in enumerate(iter_unpack("BBBx", row))
        if r > 190 and b < 70 and g < 100
    )


class RailFilmTest(unittest.TestCase):
    def render(self, timeline, *options):
        result = run_film(timeline, *options)
        self.assertEqual(result.returncode, 0, result.stderr.decode())
        return result.stdout

    def rejected(self, timeline, *options):
        result = run_film(timeline, *options)
        self.assertEqual(result.returncode, 2, result.stderr.decode())
        self.assertEqual(result.stdout, b"")

    def test_check_reports_physics_for_every_frame(self):
        report = json.loads(self.render(lesson(), "--check"))
        self.assertEqual(
            (report["width"], report["height"], report["fps"]), (1920, 1080, 30)
        )
        self.assertEqual(report["duration"], 89.8)
        self.assertEqual(report["frames"], 2694)
        model = report["motion"]
        self.assertEqual(sum(model["frames"].values()), 2694)
        self.assertEqual(model["distanceMeters"], 24)
        self.assertEqual(model["roundTripDisplacementMeters"], 0)
        self.assertEqual(model["inspectorDisplacementMeters"], -5)
        self.assertGreater(model["plantedFootComparisonsDuringWalk"], 60)
        self.assertTrue(model["fixedEndpointsWhilePathExtends"])
        self.assertGreater(model["longerPathRatio"], 1)
        self.assertEqual(model["finalDisplacementMeters"], 0)

    def test_revoicing_moves_the_train_at_the_new_word_times(self):
        original = self.render(lesson(), "--frame", "240")
        faster = self.render(lesson(330), "--frame", "240")
        self.assertEqual(len(original), 1920 * 1080 * 4)
        self.assertEqual(len(faster), len(original))
        self.assertAlmostEqual(train_center(original), 334, delta=5)
        self.assertAlmostEqual(train_center(faster), 1006, delta=5)

    def test_rejects_out_of_range_frames(self):
        for index in ("-1", "2694"):
            with self.subTest(index=index):
                self.rejected(lesson(), "--frame", index)

    def test_requires_three_distinct_parts_in_order(self):
        timeline = lesson()
        timeline["parts"].pop()
        self.rejected(timeline, "--check")
        timeline = lesson()
        timeline["parts"][2]["kind"] = "topic"
        self.rejected(timeline, "--check")
        timeline = lesson()
        timeline["parts"][1]["id"] = timeline["parts"][0]["id"]
        self.rejected(timeline, "--check")

    def test_rejects_a_rewritten_script_even_with_matching_timed_words(self):
        timeline = lesson()
        part = timeline["parts"][0]
        part["script"] = part["script"].replace("model", "freight")
        part["words"][17]["w"] = "freight"
        self.rejected(timeline, "--check")

    def test_rejects_incorrect_cues_and_missing_lead(self):
        timeline = lesson()
        timeline["parts"][2]["words"][22]["w"] = "Distance"
        self.rejected(timeline, "--check")
        timeline = lesson()
        timeline["parts"][0]["words"][0]["s"] = 0
        self.rejected(timeline, "--check")

    def test_rejects_overlapping_clips_or_words(self):
        timeline = lesson()
        timeline["parts"][1]["start"] -= 0.1
        self.rejected(timeline, "--check")
        timeline = lesson()
        timeline["parts"][0]["words"][4]["s"] -= 0.1
        self.rejected(timeline, "--check")

    def test_rejects_an_unrenderable_pace_before_drawing(self):
        self.rejected(lesson(120), "--frame", "0")

    def test_rejects_invalid_timeline_bounds(self):
        for end in (True, float("inf"), 1e12):
            with self.subTest(end=end):
                timeline = lesson()
                timeline["parts"][-1]["end"] = end
                self.rejected(timeline, "--check")


if __name__ == "__main__":
    unittest.main()
