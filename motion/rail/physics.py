import math as m
from collections import Counter

import numpy as np
from displacement import progress, roundtrip
from inspector import METRE, foot, hip_height, knee, mark
from journey import journey, meters
from recap import END, FAR, HOME, NEAR, START, lengths, route, route_cues, section
from timeline import FPS, Timeline


def require(condition: bool, reason: str) -> None:
    if not condition:
        raise ValueError(f"rail motion check failed for {reason}")


def check_train(phase, a, b, previous):
    require(0 <= b <= a <= 1 and (b == 0 or a == 1), f"{phase} leg order")
    delta = 12 * (a - b)
    total = 12 * (a + b)
    require(0 <= delta <= 12 and 0 <= total <= 24, f"{phase} travel bounds")
    require(
        m.isclose(
            float(meters(round(12 * a, 1) + round(12 * b, 1))),
            float(meters(12 * a)) + float(meters(12 * b)),
        ),
        f"{phase} displayed distance",
    )
    old_a, old_b = previous
    require(old_a <= a and old_b <= b, f"{phase} forward progress")
    if b > old_b:
        require(
            delta < 12 * (old_a - old_b) and total > 12 * (old_a + old_b),
            f"{phase} return distance and displacement",
        )


def check_step(q, footfalls):
    pos = mark(8 - 5 * q)
    require(mark(3) <= pos <= mark(8), "inspector position")
    s = 8 * q
    legs = [foot(s, i) for i in range(2)]
    body = hip_height(s, legs)
    fixed = 0
    for i, (x, y, theta) in enumerate(legs):
        for corner in (-33, 13):
            require(
                y + corner * m.sin(theta) + 14 * m.cos(theta) < 1e-7, "foot clearance"
            )
        hip = (-4 if i == 0 else 3, body)
        kn = knee(hip, (x, y))
        require(m.isclose(m.dist(hip, kn), 73, abs_tol=1e-6), "thigh length")
        require(m.isclose(m.dist((x, y), kn), 70, abs_tol=1e-6), "shin length")
        if y == -14 and abs(theta) < 1e-7:
            if footfalls[i] is not None:
                require(abs(pos + x - footfalls[i]) < 1e-6, "planted foot")
                if 0 < q < 1:
                    fixed += 1
            footfalls[i] = pos + x
        else:
            footfalls[i] = None
    return fixed


def check_route(cues, t, previous_length, previous_remaining):
    e, a, b, s = route_cues(cues, t)
    path = route(e)
    require(
        np.array_equal(path[0], START) and np.array_equal(path[-1], END),
        "fixed endpoints",
    )
    require(
        np.all(path[:, 1] >= 374) and np.all(path[:, 1] <= START[1]), "route bounds"
    )
    require(0 <= b <= s <= a <= 1, "recap order")
    if 0 < e < 1:
        require(s == 1 and b == 0, "recap extension with a fixed displacement")
    length = lengths(path)[-1]
    require(length >= previous_length - 1e-6, "recap distance")
    remaining = m.dist(START, section(HOME, b)[-1])
    require(remaining <= previous_remaining + 1e-5, "recap displacement")
    return length, remaining


def check_motion(cues: Timeline) -> dict:
    cues.check_pace()
    runs = Counter()
    journeys = {}
    walk = fixed = length = 0
    remaining = m.dist(START, END)
    footfalls = [None, None]
    for frame in range(cues.frames):
        t = frame / FPS
        if t < cues.displacement_start or cues.round_cut <= t < cues.recap_start:
            if t < cues.displacement_start:
                phase, a, b = journey(cues, t)
            else:
                phase = "roundTrip"
                a, b = roundtrip(cues, t)
            check_train(phase, a, b, journeys.get(phase, (0, 0)))
            journeys[phase] = a, b
        elif t < cues.round_cut:
            phase = "inspector"
            q = progress(cues, t)
            require(walk <= q <= 1, "inspector progress")
            walk = q
            fixed += check_step(q, footfalls)
        else:
            phase = "recap"
            length, remaining = check_route(cues, t, length, remaining)
        runs[phase] += 1
    for phase in ("intro", "example", "return", "roundTrip"):
        require(journeys.get(phase) == (1, 1), f"complete {phase} journey")
    require(walk == 1 and fixed > 60, "inspector walking pace")
    require(mark(3) - mark(8) == -5 * METRE, "inspector displacement")
    require(remaining == 0 and np.array_equal(HOME[-1], START), "return to start")
    require(np.array_equal(HOME[0], END), "start of return leg")
    require(sum(runs.values()) == cues.frames, "complete frame count")
    far, near = lengths(FAR)[-1], lengths(NEAR)[-1]
    require(far > near > m.dist(START, END), "longer and shorter paths")
    return {
        "frames": runs,
        "outMeters": 12,
        "backMeters": 12,
        "distanceMeters": 24,
        "roundTripDisplacementMeters": 0,
        "inspectorStartMeters": 8,
        "inspectorFinishMeters": 3,
        "inspectorDisplacementMeters": -5,
        "plantedFootComparisonsDuringWalk": fixed,
        "longerPathRatio": round(float(far / near), 6),
        "fixedEndpointsWhilePathExtends": True,
        "finalDisplacementMeters": 0,
    }
