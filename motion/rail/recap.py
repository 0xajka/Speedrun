import math as m

import numpy as np
from art import logo, tag
from atlas import atlas
from studio import (
    INK,
    MINT,
    ORANGE,
    RUST,
    SOFT,
    WHITE,
    fade,
    mix,
    move,
    out,
    pulse,
    ramp,
    window,
)
from timeline import Timeline

START = (390.0, 726.0)
END = (1530.0, 726.0)
SHORT = (
    (390, 650, 501, 578, 660, 578),
    (776, 578, 837, 609, 960, 609),
    (1100, 609, 1157, 560, 1277, 560),
    (1433, 560, 1530, 641, 1530, 726),
)
LONG = (
    (390, 584, 496, 393, 659, 393),
    (814, 393, 822, 540, 960, 540),
    (1117, 540, 1118, 386, 1277, 386),
    (1447, 386, 1530, 548, 1530, 726),
)
RETURN_LEG = (
    (1530, 857, 1361, 975, 1165, 975),
    (1042, 975, 931, 917, 815, 917),
    (708, 917, 663, 948, 601, 937),
    (477, 915, 390, 844, 390, 726),
)


def sample(start, curve):
    arc = [np.array(start)]
    t = np.linspace(0, 1, 101)[1:, None]
    u = 1 - t
    for segment in curve:
        a, b, end = np.array(segment).reshape((3, 2))
        xy = u**3 * arc[-1] + 3 * u**2 * t * a + 3 * u * t**2 * b + t**3 * end
        arc.extend(xy)
    return np.array(arc)


NEAR = sample(START, SHORT)
FAR = sample(START, LONG)
HOME = sample(END, RETURN_LEG)


def route(factor):
    return NEAR + (FAR - NEAR) * factor


def lengths(pts):
    return np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]


def section(pts, f):
    if f <= 0:
        return pts[:1]
    if f >= 1:
        return pts
    through = lengths(pts)
    target = f * through[-1]
    idx = np.searchsorted(through, target)
    p = mix(
        pts[idx - 1],
        pts[idx],
        (target - through[idx - 1]) / (through[idx] - through[idx - 1]),
    )
    return np.vstack((pts[:idx], p))


def track(d, pts, opacity=1):
    if opacity <= 0.001 or len(pts) < 2:
        return
    p = pts.tolist()
    d.line(p, "061E26", 45, opacity * 0.72, True)
    d.line(p, "E17A4B", 38, opacity * 0.8, dash=(5, 14))
    d.line(p, ORANGE, 23, opacity, True)
    d.line(p, "742F24", 8, opacity, True)


def route_cues(cues: Timeline, t):
    extend = fade(t, cues.longer - 0.07, cues.longer + 1.75)
    advance = move(t, cues.path - 0.12, cues.vector - 0.35, 0.18)
    retreat = move(t, cues.return_trip - 0.18, cues.finish + 0.17, 0.21)
    shaft = out(t, cues.vector + 0.11, cues.vector + 2.41)
    return extend, advance, retreat, shaft


def heading(cues: Timeline, d, t):
    logo(d, 95, 95, 1, WHITE, ORANGE)
    tag(d, 185, 92, "MOTION ALONG A LINE", WHITE)
    d.seg(536, 70, 536, 95, SOFT, 1.8, 0.7)
    tag(d, 561, 92, "03  /  03", SOFT, size=21)
    tag(d, 1825, 92, "RECAP", SOFT, align="right", size=21)
    a = fade(t, cues.path - 0.41, cues.path + 0.14)
    b = fade(t, cues.vector - 0.25, cues.vector + 0.34)
    d.label(90, 236, "Distance", 127, ORANGE, sp=-5.8)
    d.label(949, 236, "Displacement", 127, MINT, sp=-5.8)
    line1 = fade(t, cues.longer - 0.03, cues.longer + 0.56)
    line2 = fade(t, cues.same - 0.17, cues.same + 0.44)
    end = fade(t, cues.return_trip - 0.33, cues.return_trip + 0.03)
    for text, alpha, x, j in [
        ("Length of the whole path", a * (1 - fade(line1, 0, 0.46)), 95, 1),
        ("Change in position", b * (1 - fade(line2, 0, 0.46)), 954, 1),
        ("Longer path", fade(line1, 0.48, 1) * (1 - fade(end, 0, 0.50)), 95, -1),
        (
            "Same change in position",
            fade(line2, 0.48, 1) * (1 - fade(end, 0, 0.50)),
            954,
            -1,
        ),
        ("The full round trip", fade(end, 0.51, 1), 95, 1),
    ]:
        if alpha:
            d.label(x, 315 + 12 * j * (1 - alpha), text, 50, WHITE, "left", alpha, -1.4)
    z = out(t, cues.finish + 0.17, cues.finish + 0.56)
    if z:
        d.label(956, 315 + 12 * (1 - z), "0 m", 61, WHITE, "left", z, -1)
        d.label(
            1088, 315 + 12 * (1 - z), "Back at the start", 50, SOFT, "left", z, -1.4
        )


def marker(d, point, ratio=1, a=1, c=WHITE):
    if a <= 0:
        return
    x, y = point
    d.disk(x, y, 33 * ratio, INK, a)
    d.disk(x, y, 26 * ratio, c, a)
    d.disk(x, y, 12 * ratio, INK, a)


def glow(d, xy, p, color=MINT):
    if 0 < p < 1:
        d.ring(*xy, 31 + 43 * p, color, 5 - 1.5 * p, m.sin(m.pi * p) * 0.9)


def signal(d, points, t, start, end, a=1):
    if start < t < end:
        q = move(t, start, end, 0.15)
        x, y = section(points, q)[-1]
        intensity = window(t, start, end, 0.16) * a
        d.disk(x, y, 15, RUST, intensity)
        d.disk(x, y, 10, WHITE, intensity)


def vector(d, p, a, accent):
    dist = m.dist(START, p)
    if a <= 0 or dist < 42:
        return
    unit = ((p[0] - START[0]) / dist, (p[1] - START[1]) / dist)
    end = (p[0] - unit[0] * 34, p[1] - unit[1] * 34)
    d.arrow(START, end, "082A2D", 30, 66, a)
    d.arrow(START, end, MINT, 16 + 5 * accent, 47 + 6 * accent, a)


def start_text(d, k):
    d.label(323 - 42 * k, 744 - 32 * k, "Start", 55, WHITE, "right", 1, -1.9)
    if k:
        d.label(323 - 42 * k, 774 + 8 * (1 - k), "Finish", 55, WHITE, "right", k, -1.9)
        d.seg(307, 694, 307, 758, SOFT, 3, k)
        for y in [694, 758]:
            d.seg(293, y, 308, y, SOFT, 3, k)


def opening(cues: Timeline, d, t):
    joint = np.vstack((FAR, HOME[1:]))
    k = move(t, cues.recap_start + 0.20, cues.path - 1.26, 0.17)
    done = fade(t, cues.path - 1.34, cues.path - 0.91)
    old = 1 - fade(t, cues.path - 0.77, cues.path - 0.18)
    p = section(joint, k)
    track(d, p, old)
    start_text(d, done * old)
    marker(d, START)
    if 0 < k < 1:
        marker(d, p[-1], 0.82)
    if done:
        glow(d, START, ramp(t, cues.path - 1.32, cues.path - 0.25))


def compare(cues: Timeline, d, t):
    e, a, b, s = route_cues(cues, t)
    pts = route(e)
    shown = section(pts, a)
    returning = section(HOME, b)
    start_label = fade(t, cues.finish + 0.12, cues.finish + 0.54)
    end_label = fade(t, cues.path - 0.1, cues.path + 0.38) * (
        1 - fade(t, cues.return_trip - 0.33, cues.return_trip + 0.01)
    )
    old = e * (1 - fade(t, cues.same + 0.09, cues.same + 0.87))
    if old:
        d.line(NEAR.tolist(), "F5986E", 7, 0.58 * old, False, (15, 14))
    if a < 1:
        d.line(pts.tolist(), SOFT, 4, 0.49, False, (10, 14))
    if b > 0:
        track(d, np.vstack((shown, returning[1:])))
    else:
        track(d, shown)
    target = returning[-1] if b else mix(np.array(START), np.array(END), s)
    accent = pulse(t, cues.vector + 3, 0.99) + pulse(t, cues.same - 0.17, 1.38)
    vector(d, target, fade(t, cues.vector - 0.04, cues.vector + 0.35), accent)
    if t > cues.vector + 2.8 and t < cues.vector + 5.2:
        z = move(t, cues.vector + 2.8, cues.vector + 4.92, 0.15)
        x = mix(START[0] + 44, END[0] - 90, z)
        with d.at(x, START[1]):
            d.line(
                [(-22, -19), (0, 0), (-22, 19)],
                WHITE,
                7,
                window(t, cues.vector + 2.8, cues.vector + 5.2, 0.3),
                True,
            )
    signal(d, pts, t, cues.longer + 1.63, cues.same + 0.1)
    signal(
        d, np.vstack((FAR, HOME[1:])), t, cues.finish + 0.35, cues.finish + 3.29, 0.9
    )
    start_text(d, start_label)
    marker(d, START)
    if end_label:
        marker(d, END, 1, end_label, WHITE if a == 1 else SOFT)
        d.label(1593, 744, "Finish", 55, WHITE, "left", end_label, -1.9)
    if 0 < a < 1:
        marker(d, shown[-1], 0.81)
    if 0 < b < 1:
        marker(d, returning[-1], 0.81)
    glow(d, END, ramp(t, cues.vector - 0.56, cues.vector + 0.32), ORANGE)
    for p in [START, END]:
        glow(d, p, ramp(t, cues.longer + 0.94, cues.longer + 2.19), WHITE)
    if b == 1:
        glow(d, START, ramp(t, cues.finish + 0.12, cues.finish + 1.16))
        glow(d, START, ramp(t, cues.finish + 2.12, cues.finish + 3.65))
        d.disk(*START, 12, MINT, start_label)


def recap_frame(cues: Timeline, d, t):
    d.paint(atlas())
    heading(cues, d, t)
    if t < cues.path - 0.15:
        opening(cues, d, t)
    else:
        compare(cues, d, t)
