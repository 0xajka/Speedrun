import math as m

from studio import INK, RUST, WHITE


def sun(d, x, y, r, base):
    d.disk(x, y, r, base)
    for i in range(8):
        v = (i + 1) * r * 0.11
        u = m.sqrt(r * r - v * v)
        d.rect(x - u, y + v, 2 * u, 1 + i * 0.58, WHITE, 0.3)


def cloud(d, x, y, scale, a=0.7):
    with d.at(x, y, scale):
        d.bez(
            (-133, 0),
            [
                (-129, -11, -117, -15, -84, -16),
                (-74, -40, -56, -42, -31, -35),
                (-14, -75, 42, -80, 64, -31),
                (83, -32, 103, -22, 104, -12),
                (126, -12, 139, -10, 147, 0),
            ],
            WHITE,
            0,
            a,
        )
        d.seg(-173, 8, 55, 8, WHITE, 3, a * 0.6)


def pine(d, x, y, h, color, side=None):
    with d.at(x, y, h / 100):
        d.rect(-2, -25, 4, 25, color)
        d.poly(
            [
                (0, -100),
                (-14, -62),
                (-9, -64),
                (-19, -39),
                (-12, -42),
                (-24, -12),
                (0, -15),
                (24, -12),
                (13, -42),
                (19, -39),
                (9, -64),
                (14, -62),
            ],
            color,
        )
        if side:
            d.poly(
                [
                    (0, -100),
                    (-14, -62),
                    (-9, -64),
                    (-19, -39),
                    (-12, -42),
                    (-24, -12),
                    (0, -15),
                ],
                side,
            )


def bird(d, x, y, k, t, color):
    a = m.sin(t * 4.7 + x * 0.004) * 3
    with d.at(x, y, k):
        d.bez(
            (-14, -4 - a),
            [(-8, -6 - a, -2, -3, 0, 1), (4, -5, 10, -7 - a, 16, -6 - a)],
            color,
            2.6,
        )


def logo(d, x, y, k, primary, other):
    with d.at(x, y, k):
        for i, color in enumerate((other, primary, primary)):
            u = i * 19
            d.poly([(u, 0), (u + 13, 0), (u + 27, -27), (u + 14, -27)], color)


def tag(d, x, y, text, col=INK, a=1, align="left", size=23):
    d.label(x, y, text, size, col, align, a, sp=3.5)


def number(d, x, y, v, unit="m", tone=RUST, size=135, a=1):
    unit_width = 0
    if unit:
        unit_width = (
            d.label(x, y, unit, size * 0.57, tone, "right", a, -1) + size * 0.09
        )
    d.label(x - unit_width, y, str(v), size, tone, "right", a, -size * 0.055)
