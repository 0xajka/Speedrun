import math as m

from art import logo
from landscape import PLATFORM_X, RAIL
from studio import BLACK, INK, PAPER, RED, WHITE, gradient


def wheel(d, x, y, r, turn):
    with d.at(x, y, k=r / 22, angle=turn):
        d.disk(0, 0, 22, BLACK)
        d.ring(0, 0, 19, "C1C4AB", 3.3)
        d.disk(0, 0, 15.7, "254444")
        for i in range(8):
            with d.at(angle=i * m.pi / 4):
                d.rect(-1.8, -15, 3.6, 13, "92AB9B")
        d.disk(0, 0, 7, "0C2B30")
        d.disk(0, 0, 4, "D7D5AE")


def window_pane(d, x, y, w, h):
    d.rect(x - 2, y - 2, w + 4, h + 5, "9A341D", 1, 5)
    d.rect(x, y, w, h, "FFDE9D", 1, 3)
    d.rect(x + 2, y + 2, w - 4, h - 4, INK, 1, 2)
    d.rect(
        x + 4, y + 4, w - 8, h - 8, gradient(0, y, 0, y + h, "275D64", "599898"), 1, 2
    )
    with d.at(x + 4, y + 4):
        d.g.rectangle(0, 0, w - 8, h - 8)
        d.g.clip()
        d.poly(
            [(w * 0.44, 0), (w * 0.72, 0), (0.02 * w, h), (-0.25 * w, h)],
            "F2FBDE",
            0.45,
        )
        d.poly(
            [(w * 0.84, 0), (w * 0.95, 0), (0.3 * w, h), (0.2 * w, h)], "F2FBDE", 0.36
        )


def train(d, x, t, s=1, travel=None, y=RAIL - 6, back=False, velocity=0):
    dist = x - PLATFORM_X if travel is None else travel
    q = dist / (22 * s)
    with d.at(x, y, s):
        d.oval(0, 1, 176, 6, BLACK, 0.53)
        d.rect(-140, -42, 280, 20, "15383A", 1, 7)
        d.rect(-145, -39, 40, 15, BLACK)
        d.rect(105, -39, 40, 15, BLACK)
        for i in [-1, 1]:
            with d.at(0, 0, i, ky=1):
                d.rect(140, -47, 17, 9, BLACK)
                d.rect(153, -53, 9, 18, "203B3D", 1, 2)
                d.rect(157, -53, 5, 18, "071E25", 1, 2)
                d.rect(116, -35, 27, 20, "142E30")
                d.rect(122, -28, 18, 9, "385552")
                d.rect(136, -33, 8, 17, RED)
                d.rect(134, -19, 12, 3, "FFD984")
        for u in (-87, 0, 87):
            wheel(d, u, -22, 22, q)
        d.seg(
            -87 + 10 * m.cos(q),
            -22 + 10 * m.sin(q),
            87 + 10 * m.cos(q),
            -22 + 10 * m.sin(q),
            "183235",
            9,
            1,
            True,
        )
        d.seg(
            -87 + 10 * m.cos(q),
            -22 + 10 * m.sin(q),
            87 + 10 * m.cos(q),
            -22 + 10 * m.sin(q),
            "ACC5B2",
            5,
            1,
            True,
        )
        for u in (-87, 0, 87):
            d.disk(u + 10 * m.cos(q), -22 + 10 * m.sin(q), 6, "384B47")
            d.disk(u + 10 * m.cos(q), -22 + 10 * m.sin(q), 3.5, "FAD79B")
        for u in (-43, 43):
            d.rect(u - 14, -40, 28, 17, "375454", 1, 3)
            for z in range(3):
                d.rect(u - 11, -38 + z * 5, 22, 2, BLACK)
        vib = m.sin(t * 28) * (0.35 + 0.4 * min(1, abs(velocity) / 380))
        with d.at(0, vib):
            d.rect(-149, -59, 298, 17, "061F29", 1, 2)
            d.rect(-148, -50, 296, 3, "54716D")
            d.rect(-149, -62, 298, 5, "FFC26E")
            d.rect(-119, -94, 226, 33, "AD321C", 1, 4)
            d.rect(-101, -140, 95, 92, "AD341F", 1, 5)
            d.rect(-97, -136, 85, 77, RED, 1, 4)
            d.rect(-107, -144, 110, 9, BLACK, 1, 4)
            d.rect(-106, -145, 108, 5, "61716C", 1, 2.5)
            d.rect(-88, -149, 24, 4, "354F4A", 1, 1.5)
            d.rect(-36, -149, 12, 5, INK)
            d.rect(-33, -154, 7, 6, "FFB34D", 1, 1.5)
            d.rect(-99, -136, 93, 4, "7A2D1C")
            window_pane(d, -91, -125, 33, 38)
            window_pane(d, -51, -125, 32, 38)
            d.rect(51, -119, 15, 32, INK)
            d.rect(52, -117, 5, 28, "667A69")
            d.rect(47, -121, 23, 6, "0B2329", 1, 2)
            d.rect(7, -104, 103, 8, "98361E", 1, 2)
            d.rect(5, -99, 112, 37, gradient(0, -99, 0, -61, "FE6434", "D6411F"), 1, 5)
            d.rect(1, -101, 116, 4, "FBB967", 1, 2)
            d.rect(108, -99, 11, 37, "9F341E", 1, 2)
            d.rect(111, -92, 6, 25, BLACK)
            d.rect(111, -99, 7, 2, "FFE2A4")
            d.rect(-122, -98, 23, 36, RED, 1, 3)
            d.rect(-122, -99, 24, 3, "FFBE73", 1, 2)
            d.rect(-122, -74, 230, 6, PAPER)
            d.rect(-122, -66, 230, 3, "FFB451")
            d.rect(-96, -84, 84, 22, RED)
            logo(d, -69, -67, 0.51, WHITE, "FFBA73")
            for u in (-13, 30, 74, 103):
                d.seg(u, -97, u, -76, "BE3A1D", 1)
            for i in range(12):
                d.rect(39 + i * 4.8, -94, 2.4, 15, "692F25", 1, 0.8)
            d.rect(11, -90, 9, 4, WHITE, 0.85, 1)
            for j in range(4):
                d.disk(-15 + j * 39, -57, 1.5, "E4C7A1")
            for u in (-114, 125):
                d.rect(u - 2, -90, 4, 31, INK)
                d.rect(u - 5, -86, 10, 4, INK)
            for i in (-1, 1):
                with d.at(0, 0, i, ky=1):
                    d.line(
                        [(142, -60), (142, -89), (136, -94), (123, -94)],
                        "132E33",
                        3,
                        1,
                        True,
                    )
                    d.rect(119, -84, 10, 12, BLACK, 1, 2)
                    on = (i == 1) != back
                    d.rect(126, -82, 4, 8, "FFE78E" if on else RED, 1, 1)
                    if on:
                        d.disk(130, -78, 12, "FFF3AC", 0.12)
                        d.disk(130, -78, 7, "FFDF68", 0.35)
                        d.disk(130, -78, 3, "FFFCEB")
