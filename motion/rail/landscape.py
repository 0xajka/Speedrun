import math as m
import random
from functools import lru_cache

from art import bird, cloud, pine, sun
from station import lamp, station
from studio import (
    BLACK,
    HEIGHT,
    INK,
    PAPER,
    WIDTH,
    Pen,
    gradient,
    surface,
)

RAIL = 687
PLATFORM_X = 334
TURNAROUND_X = 1586


def ridge(d, x, y, span, rise, base, shade, snow, shadow, seed):
    rng = random.Random(seed)
    left = [(x, y)]
    right = [(x, y)]
    for j in range(1, 19):
        z = j / 18
        left.append(
            (
                x - span * z * (0.96 + 0.04 * rng.random()),
                y + rise * (z + rng.uniform(-0.06, 0.07)),
            )
        )
        right.append(
            (
                x + span * z * (0.88 + 0.02 * rng.random()),
                y + rise * (z * 0.92 + rng.uniform(-0.05, 0.06)),
            )
        )
    crown = list(reversed(left)) + right[1:]
    d.poly(crown + [(x + span * 0.9, RAIL), (x - span, RAIL)], base)
    seam = [
        (x + span * u, y + rise * v)
        for u, v in [
            (0, 0),
            (0.084, 0.244),
            (0.075, 0.286),
            (0.165, 0.382),
            (0.178, 0.52),
            (0.26, 0.62),
            (0.31, 0.85),
            (0.44, 1.10),
        ]
    ]
    d.poly(
        right + [(right[-1][0], RAIL), (seam[-1][0], RAIL)] + list(reversed(seam)),
        shade,
    )
    for sign, edge, face, bright in [(-1, left, shade, base), (1, right, base, shade)]:
        for j in range(3, 17, 3):
            u, v = edge[j]
            p, q = edge[j + 1]
            d.poly(
                [
                    (u, v),
                    (p, q),
                    (p + span * sign * 0.05, q + rise * 0.18),
                    (p, q + rise * 0.13),
                    (u + 0.11 * span * sign, v + rise * 0.37),
                ],
                face,
                0.50,
            )
        cap = edge[:7] + [
            (x + sign * span * u, y + rise * v)
            for u, v in [
                (0.19, 0.242),
                (0.21, 0.33),
                (0.125, 0.20),
                (0.172, 0.485),
                (0.08, 0.29),
                (0.067, 0.37),
                (0.028, 0.163),
                (0.0, 0.23),
            ]
        ]
        d.poly(cap, shadow if sign > 0 else snow)
        for j in range(2, 5):
            u, v = edge[j]
            d.poly(
                [
                    (u, v),
                    (u + 0.06 * span * sign, v + 0.09 * rise),
                    (u + 0.025 * span * sign, v + 0.11 * rise),
                    (u + 0.062 * span * sign, v + 0.198 * rise),
                    (u - 0.014 * span * sign, v + 0.076 * rise),
                ],
                shadow if sign > 0 else snow,
                0.86,
            )


def mountain_range(d, ref, c1, c2, seed):
    rng = random.Random(seed)
    pts = []
    for i in range(-5, 73):
        x = i * 32
        y = (
            ref
            + 45 * m.sin(i * 0.14 + 0.6 * seed)
            + 19 * m.cos(i * 0.37)
            + rng.uniform(-12, 10)
        )
        pts.append((x, y))
    d.poly(pts + [(2304, RAIL), (-160, RAIL)], c1)
    for i, (x, y) in enumerate(pts[:-1]):
        if i % 3 == 1:
            d.poly(
                [
                    (x, y),
                    pts[i + 1],
                    (x - 48, y + 92),
                    (x - 4, y + 25),
                    (x - 68, y + 74),
                ],
                c2,
                0.42,
            )


def hills(d, y, amp, period, p1, p2, c1, c2, seed, size):
    def edge(x):
        return y + amp * m.sin(x / period + p1) + 0.4 * amp * m.cos(x / 94 + p2)

    d.poly(
        [(x, edge(x)) for x in range(-160, 2110, 14)] + [(2110, RAIL), (-160, RAIL)], c1
    )
    rng = random.Random(seed)
    for i in range(-4, 139):
        x = i * 16 + rng.uniform(-6, 6)
        h = size * (0.2 + 0.80 * rng.random())
        pine(d, x, edge(x) + 4, h, c1, c2)


def chalet(d, x, y, k, wall, roof):
    with d.at(x, y, k):
        d.rect(-28, -23, 56, 23, wall)
        d.poly([(-28, -23), (-5, -40), (18, -23)], wall)
        d.poly(
            [(-36, -20), (-5, -44), (24, -20), (15, -20), (-5, -37), (-27, -20)], roof
        )
        d.poly([(-5, -44), (23, -44), (45, -20), (22, -20)], roof)
        d.rect(18, -20, 20, 20, roof, 0.7)
        for u in [-20, 5]:
            d.rect(u, -16, 6, 8, roof)
        d.rect(-9, -16, 9, 16, roof)
        d.rect(15, -48, 5, 14, roof)


def viaduct(d, x, y, unit, n, c1, c2):
    with d.at(x, y):
        d.rect(0, -9, n * unit, 12, c1)
        for i in range(n):
            with d.at(i * unit, 0):
                d.rect(1, -16, 2, 8, c2)
                d.rect(unit / 2, -16, 2, 8, c2)
                d.rect(0, -16, unit, 2, c2)
                d.poly([(0, 0), (unit * 0.105, 0), (unit * 0.14, 138), (0, 138)], c1)
                d.poly(
                    [(unit * 0.89, 0), (unit, 0), (unit, 138), (unit * 0.86, 138)], c1
                )
                d.bez(
                    (0, 0),
                    [
                        (unit, 0),
                        (unit, 59),
                        (unit * 0.83, 59),
                        (unit * 0.83, 0, unit * 0.17, 0, unit * 0.17, 59),
                        (0, 59),
                    ],
                    c1,
                )
                d.bez(
                    (unit * 0.83, 62),
                    [(unit * 0.83, 1, unit * 0.17, 1, unit * 0.17, 62)],
                    c2,
                    5,
                )
                d.rect(unit * 0.025, 53, unit * 0.18, 4, c2)
                d.rect(unit * 0.795, 53, unit * 0.18, 4, c2)


@lru_cache(3)
def mountains(cool):
    s = surface()
    d = Pen(s)
    sky = ("DFEFE9", "D2EAE7", "FBF1D1") if cool else ("F9F3DD", "FCF1D5", "FFD292")
    d.rect(0, 0, WIDTH, RAIL, gradient(0, 0, 0, RAIL, *sky))
    if cool:
        sun(d, 426, 417, 110, "FFC464")
    else:
        sun(d, 1327, 357, 112, "FFAC3C")
    cloud(d, 832 if cool else 645, 392, 0.92, 0.62)
    cloud(d, 1604 if cool else 1842, 326, 0.78, 0.8)
    cloud(d, 176 if cool else 951, 328, 0.49, 0.8)
    mountain_range(d, 490, "A9CCC3" if cool else "BDD0B6", "E1E1B8", 2)
    if cool:
        ridge(d, 182, 392, 436, 261, "78AEAD", "639EA4", "FAF4D6", "C5DDD4", 110)
        ridge(d, 746, 423, 513, 236, "92BEB7", "609BA0", "F7F3D8", "C7DCD2", 104)
        ridge(d, 1189, 352, 583, 309, "72B0B0", "418890", "F7F2D9", "B7D9D2", 132)
        ridge(d, 1635, 321, 472, 322, "589999", "326E7D", "F1F0D9", "B5D9D9", 108)
        ridge(d, 2035, 397, 406, 254, "6FA6A6", "5A969C", "F6F6DF", "DCE8D5", 134)
    else:
        ridge(d, 852, 440, 520, 268, "91B9AC", "6C9E95", "FFFAD9", "D9DFBE", 3)
        ridge(d, 290, 384, 480, 332, "87AE9C", "62978F", "FFFAD9", "D6DDB7", 31)
        ridge(d, 1129, 389, 477, 285, "7FB0A7", "4E8A8C", "FFF9E2", "C6D5B8", 9)
        ridge(d, 1652, 303, 615, 379, "69A09B", "39737B", "FAF3D7", "B1CDC1", 24)
        ridge(d, 2027, 412, 430, 256, "468B88", "285F6C", "F6F2D3", "D6DEBB", 48)
    hills(d, 564, 35, 233, 0.45, 2, "538D81" if not cool else "428486", "79A694", 7, 26)
    d.bez(
        (-10, 612),
        [
            (328, 520, 664, 594, 919, 596),
            (1214, 600, 1600, 498, 1930, 551),
            (WIDTH, 715),
            (0, 715),
        ],
        "8FAE75" if not cool else "81AFA0",
    )
    d.bez(
        (-30, 606),
        [(476, 595, 536, 638, 1219, 601), (850, 610, 539, 665, 14, 640)],
        "E4CD79" if not cool else "B7CCA0",
    )
    for j, (x, y, k) in enumerate(
        [
            (594, 583, 0.68),
            (539, 585, 0.49),
            (637, 591, 0.38),
            (1002, 581, 0.4),
            (1091, 592, 0.62),
            (1747, 535, 0.66),
            (1798, 548, 0.49),
            (1690, 542, 0.38),
        ]
    ):
        chalet(d, x, y, k, PAPER, "925442" if j % 2 == 0 else "2E6260")
    viaduct(d, 676, 594, 113, 7, "A5A573" if not cool else "739A84", "517D6F")
    hills(d, 627, 27, 190, 4, 5, "236460", "34796A", 2, 43)
    for x, y, h in [
        (-8, 696, 301),
        (78, 681, 187),
        (102, 683, 249),
        (188, 689, 182),
        (1828, 693, 203),
        (1891, 683, 311),
        (1942, 693, 192),
        (1774, 695, 112),
        (1520, 691, 75),
        (1468, 686, 121),
        (1333, 690, 87),
        (718, 683, 111),
        (651, 685, 65),
        (467, 689, 105),
    ]:
        pine(d, x, y, h, "104647", "266254")
    hills(d, 677, 12, 165, 4, 5, "163F3D", "1D4D43", 76, 44)
    return s


def backdrop(d, t, displacement_start=None):
    cool = displacement_start is not None
    d.paint(mountains(cool))
    for i, (x, y, k) in enumerate(
        [(785, 313, 0.94), (740, 338, 0.69), (812, 346, 0.55)]
    ):
        u = x + (t - displacement_start) * 23 - 16 if cool else x + t * 14
        bird(d, u, y + 11 * m.sin(t * 0.57 + i * 0.64), k, t + i * 1.3, INK)
    if not cool:
        station(d, t)
    else:
        lamp(d, 85, 670, 1.13)
        lamp(d, 1806, 670, 1.13, True)
    d.rect(0, 662, WIDTH, 26, "294343")
    for x in range(-30, WIDTH + 42, 51):
        d.rect(x, 667, 33, 22, "80563C")
    d.rect(0, 661, WIDTH, 5, "9BB3A3")
    d.rect(0, 666, WIDTH, 6, BLACK)
    d.rect(0, RAIL, WIDTH, HEIGHT - RAIL, INK)
    d.rect(0, RAIL - 7, WIDTH, 6, "B1C4B0")
    d.rect(0, RAIL - 2, WIDTH, 11, "09252B")
    d.rect(0, RAIL + 8, WIDTH, 3, "2A5250")
    for x in range(15, WIDTH, 62):
        d.rect(x, RAIL + 11, 36, 9, "0A292E")
        d.rect(x, RAIL + 11, 36, 2, "315758")
    d.rect(
        0,
        RAIL + 20,
        WIDTH,
        HEIGHT - RAIL - 20,
        gradient(0, RAIL + 20, 0, HEIGHT, INK, "0C292F"),
    )
