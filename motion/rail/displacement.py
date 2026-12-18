from art import number, tag
from inspector import METRE, inspector, mark
from journey import header, meters, metric, pointer, station_dot
from landscape import PLATFORM_X, TURNAROUND_X, backdrop
from rolling import train
from studio import (
    GOLD,
    MINT,
    ORANGE,
    SOFT,
    TEAL,
    WHITE,
    fade,
    lim,
    mix,
    move,
    out,
    pulse,
    window,
)
from timeline import Timeline


def progress(cues: Timeline, t):
    return move(t, cues.walk - 0.38, cues.apart - 0.16, 0.12)


def track_scale(cues: Timeline, d, t, x, amount):
    line_y = 800
    a = fade(t, cues.walker - 0.62, cues.walker + 0.01)
    start = mark(8)
    finish = mark(3)
    if a > 0:
        d.seg(mark(0), line_y, mark(10), line_y, "8BB0A9", 3, a)
        q = fade(t, cues.numbers + 0.14, cues.numbers + 1.32)
        for j in range(51):
            xx = mark(j / 5)
            strength = q * 10
            lit = t > cues.numbers and t < cues.numbers + 2.3 and j / 5 <= strength
            v = lim(1 - abs(strength - j / 5)) if lit else 0
            key = j in (15, 40)
            h = 26 if key else (17 if j % 5 == 0 else 8)
            col = MINT if key else GOLD if lit else SOFT
            d.seg(
                xx,
                line_y - h,
                xx,
                line_y + h,
                col,
                5 if key else 2,
                a * (1 if not j % 5 else 0.58),
            )
            if j % 5 == 0:
                d.label(
                    xx,
                    871 - 5 * v,
                    str(j // 5),
                    47 if key else 39,
                    col,
                    "center",
                    a,
                    bold=True,
                )
        d.label(mark(0) - 44, 870, "m", 29, SOFT, "right", a)
        if t > cues.numbers:
            q2 = window(t, cues.numbers, cues.numbers + 2.35, 0.25)
            d.arrow((mark(0), 742), (mark(10 * q), 742), GOLD, 5, 17, q2)
        if amount > 0.001:
            d.seg(x, 800, start, 800, MINT, 7, a)
        pointer(d, x, 800, WHITE)
        station_dot(d, start, 800, MINT, 1, 12)
        d.disk(x, 800, 12, WHITE)
        d.disk(x, 800, 6, TEAL)
        if t > cues.walk:
            d.seg(start, 885, start, 970, "7AA49B", 2, a, False, (5, 7))
            d.seg(x, 885, x, 970, "7AA49B", 2, a, False, (5, 7))
            if amount > 0:
                q = fade(t, cues.apart - 0.10, cues.five + 0.56)
                d.arrow((start, 964), (x, 964), MINT, 12, 29, a)
                for j in range(5):
                    p = fade(5 * q, j, j + 0.42)
                    if p > 0:
                        xx = mark(8 - j)
                        d.rect(xx - METRE + 4, 926, METRE - 8, 9, GOLD, p, 3)
                d.disk(start, 964, 12, MINT)
            texta = fade(t, cues.apart - 0.05, cues.five + 0.01)
            tag(d, start + 46, 972, "START", SOFT, a, size=21)
            tag(d, finish - 46, 972, "FINISH", SOFT, texta, "right", size=21)
    if a < 1:
        f = 1 - a
        y = 885
        xlim = mix(
            start,
            finish,
            out(t, cues.displacement_start + 1.46, cues.displacement_start + 3.93),
        )
        d.seg(finish, y, start, y, "53827D", 5, f)
        d.arrow((start, y), (xlim, y), MINT, 14, 37, f)
        station_dot(d, start, y, WHITE, f, 16)
        station_dot(d, finish, y, MINT, f, 16)
        d.label(start, 834, "Start", 47, WHITE, "center", f, -1.8)
        d.label(finish, 834, "Finish", 47, WHITE, "center", f, -1.8)
        d.label(
            (start + finish) / 2,
            967,
            "Direction",
            39,
            MINT,
            "center",
            f * fade(t, cues.displacement_start + 3.54, cues.displacement_start + 4.11),
            -1,
        )
        d.seg(start, 711, start, 773, WHITE, 2, f, False, (6, 7))
        d.poly([(start - 12, 711), (start + 12, 711), (start, 723)], WHITE, f)


def walk_frame(cues: Timeline, d, t):
    q = progress(cues, t)
    x = mark(8 - 5 * q)
    backdrop(d, t, cues.displacement_start)
    header(d, "Displacement", TEAL, 2, size=155)
    inspector(d, x, t, q)
    track_scale(cues, d, t, x, q)
    a = fade(t, cues.displacement_start + 0.86, cues.displacement_start + 1.38) * (
        1 - fade(t, cues.walker - 0.51, cues.walker - 0.02)
    )
    d.label(1825, 239 + 14 * (1 - a), "Change in position", 60, TEAL, "right", a, -2)
    if t >= cues.walker - 0.34 and t < cues.apart + 0.29:
        k = window(t, cues.walker - 0.34, cues.apart + 0.29, 0.26)
        tag(d, 1825, 92, "POSITION", TEAL, k, "right")
        number(d, 1825, 250, meters(8 - 5 * q), "m", TEAL, 135, k)
    if t > cues.apart + 0.29:
        a = fade(t, cues.apart + 0.29, cues.five + 0.23)
        b = fade(t, cues.left - 0.19, cues.left + 0.44)
        tag(d, 1825, 92, "GAP BETWEEN MARKS", TEAL, a * (1 - b), "right")
        tag(d, 1825, 92, "DISPLACEMENT", TEAL, b, "right")
        shift = 196 * b
        number(d, 1825 - shift, 250 + 15 * (1 - a), 5, "m", TEAL, 135, a)
        d.label(1825, 250 + 15 * (1 - b), "left", 96, TEAL, "right", b, -3.3)
        if b > 0:
            d.arrow((1369, 199), (1247, 199), TEAL, 11, 32, b)


def roundtrip(cues: Timeline, t):
    return move(t, cues.round_trip - 0.34, cues.round_trip + 0.79, 0.2), move(
        t, cues.round_trip + 0.87, cues.zero + 0.32, 0.2
    )


def roundtrip_frame(cues: Timeline, d, t):
    a, b = roundtrip(cues, t)
    q = a - b
    x = mix(PLATFORM_X, TURNAROUND_X, q)
    backdrop(d, t)
    header(d, "Displacement", TEAL, 2, size=155)
    train(d, x, t, back=b > 0)
    metric(d, "DISPLACEMENT", meters(12 * q), 1, TEAL)
    if q > 0:
        d.arrow((1220, 199), (1342, 199), TEAL, 11, 32, fade(q, 0, 0.08))
    y = 814
    z = 956
    pulse0 = pulse(t, cues.zero - 0.19, 1.03)
    active = fade(t, cues.both - 0.26, cues.both + 0.38)
    d.label(99, y + 12, "Change", 37, WHITE, sp=-1.25)
    done = q == 0 and t > cues.zero - 0.1
    d.seg(
        PLATFORM_X + 408 if done else PLATFORM_X,
        y,
        TURNAROUND_X,
        y,
        "557570",
        3,
        0.76,
        False,
        (8, 10),
    )
    d.arrow((PLATFORM_X, y), (x, y), MINT, 13, 31)
    station_dot(d, PLATFORM_X, y, MINT, r=13)
    d.disk(x, y, 9, MINT)
    pointer(d, x, y, WHITE)
    if pulse0:
        d.ring(PLATFORM_X, y, 15 + 27 * pulse0, MINT, 4, pulse0)
    number(d, 1824, y + 21, meters(12 * q), "m", MINT, 61)
    d.label(99, z + 11, "Distance", 37, WHITE, "left", 0.57 + 0.43 * active, -1.25)
    d.seg(PLATFORM_X, z - 19, TURNAROUND_X, z - 19, "527272", 3)
    d.seg(PLATFORM_X, z + 19, TURNAROUND_X, z + 19, "527272", 3)
    d.arrow(
        (PLATFORM_X, z - 19),
        (mix(PLATFORM_X, TURNAROUND_X, a), z - 19),
        ORANGE,
        9,
        22,
        0.64 + 0.36 * active,
    )
    d.arrow(
        (TURNAROUND_X, z + 19),
        (mix(TURNAROUND_X, PLATFORM_X, b), z + 19),
        ORANGE,
        9,
        22,
        0.64 + 0.36 * active,
    )
    d.bez(
        (TURNAROUND_X, z - 19),
        [(TURNAROUND_X + 24, z - 19, TURNAROUND_X + 24, z + 19, TURNAROUND_X, z + 19)],
        ORANGE,
        6,
        0.70 * fade(a, 0.98, 1),
    )
    number(d, 1824, z + 21, meters(12 * (a + b)), "m", ORANGE, 61, 0.65 + 0.35 * active)
    if t >= cues.both - 0.1:
        u = move(t, cues.both + 0.2, cues.both + 1.99)
        v = move(t, cues.both + 2, cues.both + 3.32)
        d.disk(
            mix(PLATFORM_X, TURNAROUND_X, u - v),
            z + (19 if v else -19),
            12,
            WHITE,
            window(t, cues.both + 0.14, cues.recap_start - 0.03, 0.31),
        )
    if done:
        v = fade(t, cues.zero + 0.32, cues.zero + 0.7)
        d.label(
            PLATFORM_X + 50, y + 12, "Same start and finish", 33, MINT, "left", v, -0.6
        )


def displacement_frame(cues: Timeline, d, t):
    if t < cues.round_cut:
        walk_frame(cues, d, t)
    else:
        roundtrip_frame(cues, d, t)
