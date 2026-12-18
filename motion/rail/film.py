import argparse
import json
import sys
from pathlib import Path

from displacement import displacement_frame
from journey import distance_frame
from physics import check_motion
from recap import recap_frame
from studio import (
    HEIGHT,
    INK,
    MINT,
    ORANGE,
    WIDTH,
    Pen,
    grain,
    mix,
    move,
    ramp,
    surface,
)
from timeline import FPS, Timeline, parse_timeline


def scene(cues: Timeline, d, t):
    if t < cues.displacement_start:
        distance_frame(cues, d, t)
    elif t < cues.recap_start:
        displacement_frame(cues, d, t)
    else:
        recap_frame(cues, d, t)


def frame(cues: Timeline, index: int):
    t = index / FPS
    d = Pen(surface())
    for cut, length, color in (
        (cues.example_cut, 0.30, ORANGE),
        (cues.return_cut, 0.54, ORANGE),
        (cues.displacement_start, 0.66, MINT),
        (cues.round_cut, 0.44, ORANGE),
        (cues.recap_start, 0.68, MINT),
    ):
        p = ramp(t, cut - length * 0.61, cut + length * 0.39)
        if not 0 < p < 1:
            continue
        scene(cues, d, min(t, cut - 0.001))
        span = 306
        x = mix(-46, WIDTH + span + 46, move(p, 0, 1, 0.17))
        with d.at():
            g = d.g
            g.move_to(0, 0)
            g.line_to(x, 0)
            g.line_to(x - span, HEIGHT)
            g.line_to(min(x - span, 0), HEIGHT)
            g.line_to(min(x - span, 0), 0)
            g.close_path()
            g.clip()
            scene(cues, d, max(t, cut + 0.001))
        d.seg(x, 0, x - span, HEIGHT, INK, 32)
        d.seg(x - 4, 0, x - 4 - span, HEIGHT, color, 16)
        break
    else:
        scene(cues, d, t)
    grain(d)
    d.s.flush()
    return d.s.get_data()


def main():
    parser = argparse.ArgumentParser(
        description="Render the rail lesson as raw bgr0 frames."
    )
    parser.add_argument("timeline", type=Path)
    parser.add_argument("--frame", type=int, help="Render a single zero-based frame.")
    parser.add_argument(
        "--check", action="store_true", help="Print JSON diagnostics without pixels."
    )
    args = parser.parse_args()
    try:
        cues = parse_timeline(json.loads(args.timeline.read_text(encoding="utf-8")))
        if args.frame is not None and not 0 <= args.frame < cues.frames:
            raise ValueError(f"expected a frame index in 0..{cues.frames - 1}")
        motion = check_motion(cues)
    except (ValueError, OSError, OverflowError) as error:
        parser.error(str(error))
    if args.check:
        print(
            json.dumps(
                {
                    "width": WIDTH,
                    "height": HEIGHT,
                    "fps": FPS,
                    "frames": cues.frames,
                    "duration": cues.duration,
                    "motion": motion,
                }
            )
        )
        return
    if sys.byteorder != "little":
        parser.error("bgr0 output requires little-endian Cairo surfaces")
    indices = range(cues.frames) if args.frame is None else (args.frame,)
    for index in indices:
        sys.stdout.buffer.write(frame(cues, index))


if __name__ == "__main__":
    main()
