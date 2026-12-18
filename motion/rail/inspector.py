import math as m

from landscape import RAIL
from studio import (
    BLACK,
    INK,
    TAU,
    fade,
    lim,
    mix,
    smooth,
)

M0 = 115
METRE = 169


def mark(n):
    return M0 + METRE * n


stride = METRE * 5 / 8
skin = "AC5738"
light_skin = "DF9060"
PANT = "1E4252"
COAT = "F2541D"
LITE = "FFE776"
BASELINE = RAIL - 8


def limbs(d, top, mid, end, widths, color):
    for (x, y), (u, v), w1, w2 in zip([top, mid], [mid, end], widths, widths[1:]):
        n = m.hypot(u - x, v - y)
        a = (v - y) / n
        b = (x - u) / n
        d.poly(
            [
                (x + a * w1, y + b * w1),
                (x - a * w1, y - b * w1),
                (u - a * w2, v - b * w2),
                (u + a * w2, v + b * w2),
            ],
            color,
        )
    for p, r in zip([top, mid, end], widths):
        d.disk(*p, r, color)


def knee(h, a):
    dx, dy = a[0] - h[0], a[1] - h[1]
    mag = m.hypot(dx, dy)
    l1, l2 = 73, 70
    q = (mag**2 + l1**2 - l2**2) / (2 * mag)
    height = m.sqrt(max(l1 * l1 - q * q, 0))
    return h[0] + (q * dx - height * dy) / mag, h[1] + (q * dy + height * dx) / mag


def foot(s, j):
    step = int(s + 0.5)
    if j != step % 2:
        pos = 0.08 if step == 0 else 8.08 if step == 8 else step
        return (s - pos) * stride, -14, 0
    phase = s - step + 0.5
    start, end = step - 1, step + 1
    if step == 0:
        start, phase = -0.08, 2 * s
    if step == 1:
        start = 0.08
    if step == 7:
        end = 8.08
    if step == 8:
        end, phase = 7.92, (s - 7.5) * 2
    phase = lim(phase)
    lift = m.sin(m.pi * phase) ** 1.7
    leg = smooth(phase)
    x = (s - mix(start, end, leg)) * stride
    theta = -0.41 * m.sin(TAU * phase) * m.sin(m.pi * phase)
    sole = max(u * m.sin(theta) + 14 * m.cos(theta) for u in (-33, 13))
    return x, -max(sole, 14 + lift * (24 if step not in (0, 8) else 12)), theta


def boot(d, leg, near):
    x, y, a = leg
    with d.at(x, y, 1, a):
        d.bez(
            (-10, -9),
            [(9, -9), (12, 10), (-32, 10), (-35, 5, -30, 0, -21, -1), (-11, -6)],
            "713C2D" if near else BLACK,
        )
        d.rect(-33, 8, 46, 6, BLACK, 1, 2)
        d.rect(-32, 7, 32, 2, "CC9054" if near else "594235")
        d.seg(-12, -4, -4, -2, "EFAD58", 2)
        d.seg(-14, 0, -6, 2, "EFAD58", 2)


def leg(d, hip, ankle, near):
    kneept = knee(hip, ankle)
    col = PANT if near else "0C282F"
    limbs(d, hip, kneept, ankle[:2], (16, 13, 10), col)
    boot(d, ankle, near)
    if near:
        x, y = kneept
        d.line(
            [(hip[0] + 10, hip[1]), (x + 9, y), (ankle[0] + 7, ankle[1] - 8)],
            "2C5663",
            3,
            bend=True,
        )
        d.rect(x - 10, y - 7, 19, 13, "315865", 1, 3)
        d.seg(ankle[0] - 10, ankle[1] - 9, ankle[0] + 10, ankle[1] - 9, "ADC9B3", 3)
        px = mix(hip[0], x, 0.40)
        py = mix(hip[1], y, 0.40)
        d.rect(px - 10, py - 8, 20, 21, "142F3B", 1, 3)
        d.rect(px - 11, py - 9, 22, 6, "416071", 1, 1)


def arm(d, p, swing, near):
    x, y = p
    angle = 0.12 + swing * 0.73
    elbow = x + 44 * m.sin(angle), y + 44 * m.cos(angle)
    wrist = elbow[0] + 40 * m.sin(angle - 0.68), elbow[1] + 40 * m.cos(angle - 0.68)
    arms = "103C45" if near else "122E33"
    limbs(d, (x, y), elbow, wrist, (12, 10, 7.5), arms)
    with d.at(*elbow, angle=-angle):
        d.rect(-11, -24, 22, 7, "D9E5BF" if near else "A8A784")
    with d.at(*wrist, angle=0.68 - angle):
        d.rect(-8, -8, 16, 7, "47716C")
        d.rect(-7, -1, 14, 17, "BC7D40" if near else "774C26", 1, 5)
        d.rect(-6, 9, 12, 7, "754531", 1, 3)
        d.disk(-7, 5, 3.5, "EBAC5C")


def head(d):
    d.rect(-8, -15, 21, 23, skin, 1, 4)
    d.bez(
        (-19, -39),
        [
            (-24, -26),
            (-24, -20),
            (-29, -14),
            (-23, -12),
            (-21, -4),
            (-17, 0, -5, -3, 5, -10),
            (16, -19),
            (16, -39),
        ],
        light_skin,
    )
    d.poly(
        [
            (-21, -8),
            (-16, -6),
            (-3, -11),
            (1, -25),
            (13, -24),
            (7, -7),
            (-12, 1),
            (-19, -1),
        ],
        "563528",
    )
    d.bez(
        (-23, -37),
        [
            (-18, -51, 7, -54, 15, -43),
            (26, -37, 23, -14, 13, -11),
            (8, -12),
            (0, -26),
            (-12, -26),
        ],
        "292A26",
    )
    d.disk(2, -18, 6, skin)
    d.disk(1, -17, 4, "D68459")
    d.bez((-26, -25), [(-10, -25), (-11, -16), (-21, -16), (-25, -19)], "122F36")
    d.seg(-14, -23, 3, -21, INK, 3)
    d.seg(-23, -21, -19, -23, "69B1A4", 2)
    d.bez((-27, -34), [(-26, -65, 22, -65, 23, -34), (23, -31), (-27, -31)], "FFBB24")
    d.bez(
        (-24, -37),
        [(-23, -50, -11, -54, -2, -55), (-13, -52, -14, -49, -16, -36)],
        "FFEA87",
    )
    d.seg(8, -52, 14, -34, "DD7B1C", 4, 1, True)
    d.rect(-40, -35, 64, 6, "D96F16", 1, 3)
    d.rect(-41, -37, 65, 5, "FFD249", 1, 2)
    d.rect(-17, -41, 11, 4, "FFF2B9", 1, 1)


def hip_height(s, legs):
    walk = fade(s, 0, 0.47) * (1 - fade(s, 7.5, 8))
    base = -155 + (1 - m.cos(TAU * s)) * 6.75 * walk
    return max(
        base,
        *(
            y - m.sqrt(143**2 - (x - offset) ** 2)
            for (x, y, _), offset in zip(legs, (-4, 3))
        ),
    )


def inspector(d, x, t, p, k=1):
    s = 8 * p
    sh = m.sin(2 * m.pi * s)
    walk = fade(s, 0, 0.47) * (1 - fade(s, 7.5, 8))
    breathing = 1.4 * m.sin(t * 2.8)
    lean = 0.065 * walk + 0.012 * m.sin(t * 2.5)
    legs = [foot(s, i) for i in range(2)]
    body_y = hip_height(s, legs)
    with d.at(x, BASELINE, k):
        d.oval(0, 1, 88, 9, BLACK, 0.55)
        for z, y, _ in legs:
            d.oval(z - 5, 1, 29, 3, BLACK, 0.58)
        leg(d, (-4, body_y), legs[0], False)
        swing = lim(legs[1][0] / 62, -1, 1)
        shoulder = (-5 - lean * 66, body_y - 67 + breathing)
        arm(d, (shoulder[0] - 4, shoulder[1] + 2), swing, False)
        leg(d, (3, body_y), legs[1], True)
        with d.at(0, body_y, 1, -lean):
            d.rect(-21, -17, 41, 29, PANT, 1, 7)
            d.rect(-21, -17, 43, 8, BLACK, 1, 3)
            d.rect(8, -15, 15, 19, "774331", 1, 2)
            d.rect(8, -15, 15, 5, "D69A45", 1, 1)
            with d.at(0, breathing):
                d.bez(
                    (-22, -8),
                    [
                        (-19, -43, -33, -79, -9, -85),
                        (4, -90, 18, -86, 23, -74),
                        (28, -52, 15, -40, 23, -9),
                    ],
                    "BF401D",
                )
                d.bez(
                    (-24, -10),
                    [
                        (-23, -26, -27, -56, -22, -74),
                        (-17, -86, -6, -87, 9, -83),
                        (11, -77, 9, -36, 13, -10),
                    ],
                    COAT,
                )
                d.rect(-24, -31, 46, 8, LITE)
                d.rect(-24, -29, 46, 3, "F7F2D3")
                d.rect(-24, -18, 46, 5, "FF9953")
                for u in (-18, 11):
                    d.seg(u, -79, u - 1, -31, "F5E768", 6)
                    d.seg(u, -79, u - 1, -31, "F9F8C6", 2)
                d.rect(-26, -62, 9, 16, INK, 1, 2)
                d.seg(-24, -60, -26, -72, INK, 2)
                d.rect(-22, -83, 34, 9, "163A42", 1, 2)
                with d.at(-7, -80, angle=m.sin(t * 1.77) * 0.035 + 0.02 * sh):
                    head(d)
        arm(d, (shoulder[0] + 10, shoulder[1]), -swing, True)
