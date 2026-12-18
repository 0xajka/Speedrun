import hashlib
import math
from dataclasses import dataclass

FPS = 30
MAX_TAKE_SECONDS = 1800
MAX_CLIP_SECONDS = MAX_TAKE_SECONDS + 1.0 + 1.2 + 2.0
SCRIPTS = (
    (
        "topic",
        {
            "e285e247c0199d423617d61174a7f00799337375a78a69f56e48dca50c095d7c",
            "b263dbd5018619ef631838f42849ee88a2db064cc29a74fb44cc8f679064c552",
        },
    ),
    (
        "topic",
        {
            "83253971212d664d7d1a38df90550df20bc2e6b95ebcfc20b6706e886017ab52",
        },
    ),
    (
        "recap",
        {
            "c2081b042942930d7504d51a99c5553a0bd10231b1a0d0eb69c9b1bb2fcb7086",
            "9c963eac5449125e0a99753e2e429c3c52403b3500576152d160e6e1ec56ddf1",
        },
    ),
)


@dataclass(frozen=True, kw_only=True)
class Timeline:
    duration: float
    displacement_start: float
    recap_start: float
    train: float
    out: float
    back: float
    total: float
    twice: float
    shrink: float
    grow: float
    walker: float
    walk: float
    apart: float
    five: float
    numbers: float
    left: float
    round_trip: float
    zero: float
    both: float
    path: float
    vector: float
    longer: float
    same: float
    return_trip: float
    finish: float

    @property
    def frames(self) -> int:
        return math.ceil(self.duration * FPS)

    @property
    def example_cut(self) -> float:
        return self.train - 0.36

    @property
    def return_cut(self) -> float:
        return self.shrink - 0.4

    @property
    def round_cut(self) -> float:
        return self.round_trip - 0.38

    def intro_time(self, t: float) -> float:
        end = self.example_cut - 2 / FPS
        if end >= 6.46 or t <= 1.35:
            return t
        return 1.35 + (t - 1.35) * (6.46 - 1.35) / (end - 1.35)

    def check_pace(self) -> None:
        for scene, start, end in (
            ("opening title", 2.04, self.example_cut),
            ("total distance", self.total + 1.05, self.return_cut),
            ("return leg", self.shrink + 1.05, self.displacement_start - 1.66),
            ("distance label", self.grow + 0.30, self.displacement_start),
            ("direction", self.displacement_start + 3.54, self.walker + 0.01),
            ("gap", self.apart + 0.29, self.five + 0.23),
            ("number line", self.numbers + 1.32, self.round_cut),
            ("leftward displacement", self.left + 0.44, self.round_cut),
            ("round trip", self.round_trip + 0.87, self.zero + 0.32),
            ("distance replay", self.both + 3.32, self.recap_start),
            ("recap opening", self.recap_start + 0.20, self.path - 1.26),
            ("recap route", self.path - 0.12, self.vector - 0.35),
            ("displacement arrow", self.vector + 2.41, self.longer - 0.07),
            ("longer path", self.longer + 1.63, self.same + 0.10),
            ("same endpoints", self.same + 0.44, self.return_trip + 0.03),
            ("final label", self.finish + 0.56, self.duration),
        ):
            if end - start < 1 / FPS:
                raise ValueError(f"unsupported rail narration pace for {scene}")


def seconds(value: object) -> float:
    if type(value) not in (int, float) or not math.isfinite(value) or value < 0:
        raise ValueError("rail timeline needs finite, nonnegative seconds")
    return value


def parse_timeline(data: object) -> Timeline:
    if not isinstance(data, dict) or data.get("format") != "rail-motion-v1":
        raise ValueError("expected a rail-motion-v1 timeline")
    parts = data.get("parts")
    if not isinstance(parts, list) or len(parts) != len(SCRIPTS):
        raise ValueError("rail requires Distance, Displacement and Recap in order")

    ids = set()
    previous_end = 0
    for i, (part, (kind, allowed)) in enumerate(zip(parts, SCRIPTS, strict=True)):
        if not isinstance(part, dict) or part.get("kind") != kind:
            raise ValueError(f"rail part {i + 1} must be a {kind}")
        key = part.get("id")
        if not isinstance(key, str) or not key.strip() or key in ids:
            raise ValueError("rail parts must have unique nonempty IDs")
        ids.add(key)
        script = part.get("script")
        if (
            not isinstance(script, str)
            or hashlib.sha256(script.strip().encode()).hexdigest() not in allowed
        ):
            raise ValueError(f"unsupported script for rail part {i + 1} ({key})")
        start, end = seconds(part.get("start")), seconds(part.get("end"))
        if start != previous_end or end <= start:
            raise ValueError(f"rail clips must be contiguous from zero at {key}")
        if end - start > MAX_CLIP_SECONDS:
            raise ValueError(f"rail clip exceeds the supported duration at {key}")
        previous_end = end
        tokens = script.split()
        words = part.get("words")
        if not isinstance(words, list) or len(words) != len(tokens):
            raise ValueError(f"rail word count does not match the script for {key}")
        cursor = start + (1 if i == 0 else 0)
        for j, (token, word) in enumerate(zip(tokens, words, strict=True)):
            if not isinstance(word, dict) or word.get("w") != token:
                raise ValueError(
                    f"rail word {j + 1} does not match the script for {key}"
                )
            s, e = seconds(word.get("s")), seconds(word.get("e"))
            if not cursor <= s < e <= end:
                raise ValueError(f"overlapping or out-of-clip word {j + 1} for {key}")
            cursor = e

    def cue(track: int, index: int, token: str) -> float:
        word = parts[track]["words"][index]
        if word["w"] != token:
            raise ValueError(
                f"rail cue {token!r} missing at word {index + 1} of part {track + 1}"
            )
        return word["s"]

    return Timeline(
        duration=previous_end,
        displacement_start=parts[1]["start"],
        recap_start=parts[2]["start"],
        train=cue(0, 16, "A"),
        out=cue(0, 19, "rolls"),
        back=cue(0, 25, "then"),
        total=cue(0, 30, "Its"),
        twice=cue(0, 44, "twice."),
        shrink=cue(0, 45, "Distance"),
        grow=cue(0, 58, "keeps"),
        walker=cue(1, 12, "A"),
        walk=cue(1, 15, "walks"),
        apart=cue(1, 24, "The"),
        five=cue(1, 27, "five"),
        numbers=cue(1, 30, "Since"),
        left=cue(1, 42, "five"),
        round_trip=cue(1, 47, "On"),
        zero=cue(1, 53, "zero"),
        both=cue(1, 60, "Distance"),
        path=cue(2, 12, "Distance"),
        vector=cue(2, 22, "Displacement"),
        longer=cue(2, 36, "A"),
        same=cue(2, 48, "but"),
        return_trip=cue(2, 52, "So"),
        finish=cue(2, 59, "zero"),
    )
