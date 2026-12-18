from art import logo, number, tag
from landscape import PLATFORM_X, TURNAROUND_X, backdrop
from rolling import train
from studio import (
    INK,
    ORANGE,
    RED,
    RUST,
    WHITE,
    fade,
    mix,
    move,
    out,
    pulse,
)
from timeline import Timeline


def header(d, title, accent, part, alpha=1, x=88, y=250, size=165):
    logo(d, 95, 95, 1, INK, accent)
    tag(d, 185, 92, "MOTION ALONG A LINE", INK)
    d.seg(536, 70, 536, 95, INK, 1.8, 0.45)
    tag(d, 561, 92, f"0{part}  /  03", INK, 0.64, size=21)
    d.label(x, y, title, size, INK, "left", alpha, -0.046 * size)


def metric(d, txt, value, k=1, color=RUST, unit="m"):
    if k <= 0.001:
        return
    tag(d, 1825, 92 + 18 * (1 - k), txt, color, k, "right")
    number(d, 1825, 250 + 18 * (1 - k), value, unit, color, 135, k)


def station_dot(d, x, y, c=WHITE, a=1, r=11):
    d.disk(x, y, r + 6, INK, a)
    d.disk(x, y, r, c, a)
    d.disk(x, y, r * 0.47, INK, a)


def pointer(d, x, y, color, offset=0):
    d.poly([(x - 15, 711), (x + 15, 711), (x, 726)], color)
    d.seg(x, 730, x, y - 15, color, 2.6, 0.84, False, (6, 7))
    if offset:
        d.ring(x, y, 14 + offset * 28, color, 2.5, 1 - offset)


def measure_row(
    d,
    y,
    p,
    v,
    label,
    start=334,
    end=1586,
    col=ORANGE,
    show=True,
    intensity=1,
    done=False,
    nums=True,
):
    sign = 1 if end > start else -1
    d.label(95, y + 12, label, 37, WHITE, "left", intensity, -1)
    d.seg(start, y, end, y, "527272", 4)
    for j in range(13):
        x = mix(start, end, j / 12)
        h = 15 if not j % 3 else 9
        if p * 12 >= j and p > 0:
            c = col
            a = intensity
        else:
            c = "749390"
            a = 0.55
        d.seg(x, y - h, x, y + h, c, 3, a)
    u = mix(start, end, p)
    if p > 0:
        d.seg(start, y, u, y, col, 12, intensity)
        for j in range(1, 12, 2):
            if p * 12 < j + 0.2:
                continue
            x = mix(start, end, j / 12)
            d.poly(
                [(x + sign * 7, y), (x - sign * 4, y - 5), (x - sign * 4, y + 5)],
                INK,
                0.95,
            )
    if done or p == 1:
        d.poly(
            [
                (end + sign * 10, y),
                (end - sign * 17, y - 18),
                (end - sign * 17, y + 18),
            ],
            col,
            intensity,
        )
    else:
        station_dot(d, end, y, "78948E", 1, 9)
    station_dot(d, start, y, col if p else "78948E", 1, 10)
    if show:
        d.disk(u, y, 16, WHITE)
        d.disk(u, y, 9, col)
    if nums:
        number(d, 1824, y + 21, v, "m", WHITE, 61, intensity)


def journey(cues: Timeline, t):
    phase = (
        "intro"
        if t < cues.example_cut
        else ("example" if t < cues.return_cut else "return")
    )
    if phase == "intro":
        t = cues.intro_time(t)
        a = move(t, 1.35, 4.26, 0.23)
        b = move(t, 4.53, 6.46, 0.24)
    elif phase == "example":
        a = move(t, cues.out - 0.36, cues.back - 0.28, 0.21)
        b = move(t, cues.back - 0.07, cues.total - 0.02, 0.2)
    else:
        a = 1
        b = move(t, cues.shrink + 1.05, cues.displacement_start - 1.66, 0.2)
    return phase, a, b


def intro_route(d, t, a, b):
    y = 837
    z = 941
    d.label(96, y + 13, "Out", 40, WHITE, sp=-1.5)
    d.label(96, z + 13, "Back", 40, WHITE, sp=-1.5)
    d.seg(PLATFORM_X, y, TURNAROUND_X, y, "456766", 6)
    d.seg(TURNAROUND_X, z, PLATFORM_X, z, "456766", 6)
    d.bez(
        (TURNAROUND_X, y),
        [(TURNAROUND_X + 70, y, TURNAROUND_X + 70, z, TURNAROUND_X, z)],
        "456766",
        6,
    )
    if a > 0:
        d.arrow((PLATFORM_X, y), (mix(PLATFORM_X, TURNAROUND_X, a), y), ORANGE, 11, 32)
    if a == 1:
        d.bez(
            (TURNAROUND_X, y),
            [(TURNAROUND_X + 70, y, TURNAROUND_X + 70, z, TURNAROUND_X, z)],
            ORANGE,
            9,
            fade(t, 4.24, 4.55),
        )
    if b > 0:
        d.arrow(
            (TURNAROUND_X, z), (mix(TURNAROUND_X, PLATFORM_X, b), z), ORANGE, 11, 32
        )
    station_dot(d, PLATFORM_X, y, WHITE)
    station_dot(d, PLATFORM_X, z, WHITE if b == 1 else "70918D")
    front = mix(PLATFORM_X, TURNAROUND_X, a - b)
    row = z if b > 0 else y
    pointer(d, front, row, WHITE)
    d.disk(front, row, 12, WHITE)


def meters(v):
    digit = round(float(v), 1)
    return str(int(digit)) if digit.is_integer() else f"{digit:.1f}"


def distance_frame(cues: Timeline, d, t):
    phase, a, b = journey(cues, t)
    front = mix(PLATFORM_X, TURNAROUND_X, a - b)
    delta = journey(cues, t + 0.002)
    vel = (delta[1] - delta[2] - a + b) * (TURNAROUND_X - PLATFORM_X) / 0.002
    backdrop(d, t)
    header(d, "Distance", RED, 1)
    train(d, front, t, 1, back=b > 0 or (a == 1 and t > cues.back - 0.22), velocity=vel)
    if phase == "intro":
        intro_route(d, cues.intro_time(t), a, b)
        alpha = out(t, 1.33, 2.04)
        d.label(
            1825,
            239 + 18 * (1 - alpha),
            "Total path length",
            61,
            RUST,
            "right",
            alpha,
            -2,
        )
        return
    total = round(12 * a, 1) + round(12 * b, 1)
    digits = meters(total)
    metric(d, "TOTAL DISTANCE", digits, out(t, cues.example_cut, cues.train + 0.08))
    first_intensity = 1 if phase != "return" else 0.81
    v = 12 * a
    w = 12 * b
    measure_row(d, 808, a, meters(v), "Out", show=b == 0, intensity=first_intensity)
    measure_row(d, 954, b, meters(w), "Back", TURNAROUND_X, PLATFORM_X, show=b > 0)
    pointer(d, front, 954 if b > 0 else 808, WHITE)
    if phase == "example":
        emphasis = pulse(t, cues.total + 0.56, 0.78)
        for x in (PLATFORM_X, TURNAROUND_X):
            if emphasis > 0.02:
                d.ring(x, 808, 22 + emphasis * 16, ORANGE, 3, emphasis)
        if t > cues.total + 0.6:
            al = out(t, cues.total + 0.6, cues.total + 1.05)
            d.label(1824, 315 + 15 * (1 - al), "12 m + 12 m", 39, INK, "right", al, -1)
        if t > cues.twice - 0.6:
            for y in (808, 954):
                p = pulse(t, cues.twice - (0.60 if y == 808 else 0.22), 0.87)
                if p > 0.02:
                    d.seg(PLATFORM_X + 38, y, TURNAROUND_X - 38, y, WHITE, 6, p * 0.85)
    if phase == "return":
        al = out(t, cues.grow - 0.18, cues.grow + 0.30)
        d.label(1824, 316, "Return leg", 37, INK, "right", 1 - al, -0.95)
        if al > 0:
            d.label(
                1824,
                316 + 10 * (1 - al),
                "Every meter counts",
                37,
                INK,
                "right",
                al,
                -0.95,
            )
