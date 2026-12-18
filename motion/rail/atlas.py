import math as m
import random
from functools import lru_cache

import numpy as np
from art import pine
from studio import (
    HEIGHT,
    SOFT,
    TAU,
    WIDTH,
    Pen,
    gradient,
    surface,
)


def cartography(d, x, y, w, h, angle, levels, phase):
    with d.at(x, y, angle=angle):
        for j in range(levels):
            pts = []
            for t in np.linspace(0, TAU, 161):
                v = (j + 1) / levels
                f = v * (
                    1
                    + 0.14 * m.sin(3 * t + phase + v * 2)
                    + 0.05 * m.cos(5 * t - phase)
                    + 0.04 * m.cos(8 * t + v * 1.2)
                )
                pts.append((w * f * m.cos(t), h * f * m.sin(t)))
            d.line(
                pts,
                "8BBCAC",
                2.4 if j % 5 == 1 else 1.5,
                0.116 if j % 5 == 1 else 0.071,
                True,
            )


@lru_cache(1)
def atlas():
    d = Pen(surface())
    d.rect(0, 0, WIDTH, HEIGHT, gradient(0, 0, 0, HEIGHT, "0B2A30", "103A3F", "123D40"))
    cartography(d, -115, 810, 530, 605, 0.13, 22, 0.71)
    cartography(d, 1802, 543, 432, 490, 0.26, 17, 0.4)
    cartography(d, 740, 409, 385, 260, -0.25, 14, 0.7)
    cartography(d, 1403, 1131, 605, 328, -0.45, 15, 0.2)
    cartography(d, 575, 1205, 332, 230, 0.62, 10, 0.4)
    for x in range(60, WIDTH, 150):
        for y in range(70, HEIGHT, 150):
            d.seg(x - 6, y, x + 6, y, SOFT, 2, 0.16)
            d.seg(x, y - 6, x, y + 6, SOFT, 2, 0.16)
    river = [
        (1151, 257, 996, 262, 1054, 428),
        (1097, 555, 1186, 578, 1116, 652),
        (1055, 718, 913, 774, 936, 877),
        (956, 978, 1092, 1042, 1053, 1166),
    ]
    for lw, col, a in [
        (48, "1F5053", 0.55),
        (31, "327477", 0.7),
        (23, "1F565D", 1),
        (3, "408587", 0.53),
    ]:
        d.bez((1395, -48), river, col, lw, a)
    rng = random.Random(231)
    for x, y, r, count in [
        (50, 355, 160, 20),
        (329, 992, 124, 9),
        (772, 828, 109, 9),
        (1785, 937, 180, 18),
        (1720, 404, 175, 18),
        (650, 490, 65, 5),
        (1301, 843, 69, 6),
        (140, 1040, 78, 7),
    ]:
        accents = sorted(
            (rng.uniform(-0.45, 0.45) * r, rng.uniform(-r, r), rng.uniform(26, 56))
            for _ in range(count)
        )
        for i, j, h in accents:
            pine(d, x + j, y + i, h, "0B2B31", "1F5051")
    d.rect(
        0,
        0,
        WIDTH,
        545,
        gradient(
            0, 0, 0, 545, (0, "0B2A30", 1), (0.46, "0B2A30", 0.98), (1, "0B2A30", 0)
        ),
    )
    return d.s
