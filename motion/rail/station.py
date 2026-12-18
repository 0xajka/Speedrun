from studio import BLACK, INK, RED, TAU, WHITE


def lamp(d, x, y, k, mirror=False):
    with d.at(x, y, -k if mirror else k, ky=k):
        d.rect(-6, -188, 12, 188, INK)
        d.rect(-3, -187, 3, 183, "73A096")
        d.seg(-3, -189, 42, -189, INK, 8, 1, True)
        d.seg(0, -147, 34, -189, INK, 5)
        d.rect(36, -193, 8, 26, INK)
        d.disk(40, -153, 14, "FFF4B5")
        d.poly([(14, -155), (27, -171), (51, -171), (66, -155)], INK)
        d.rect(14, -156, 52, 5, BLACK)
        d.rect(-11, -27, 22, 27, INK)


def station(d, t):
    d.rect(-20, 623, 477, 43, "9F7955")
    d.rect(-20, 617, 495, 8, "FFE6AB")
    d.rect(-20, 625, 495, 8, "4E513E")
    for x in range(12, 423, 39):
        d.rect(x, 634, 3, 31, "755D45")
    d.rect(0, 483, 195, 132, "EEBA71")
    for x in range(0, 195, 13):
        d.rect(x, 483, 2, 132, "D1915A")
    for x in [16, 90]:
        d.rect(x, 510, 54, 99, INK)
        d.rect(x + 7, 517, 40, 55, "4F8783")
        d.rect(x + 25, 517, 4, 55, INK)
        d.rect(x + 7, 546, 40, 4, INK)
    d.rect(152, 487, 47, 129, "7B4936")
    for x in (165, 361):
        d.rect(x, 463, 13, 154, INK)
        d.rect(x + 1, 466, 3, 148, "578174")
        d.seg(x - 48, 469, x + 4, 516, INK, 8)
        d.seg(x + 48, 469, x + 4, 516, INK, 8)
        d.rect(x - 5, 600, 24, 17, BLACK)
    d.rect(0, 451, 436, 18, INK)
    d.poly([(0, 408), (356, 408), (448, 448), (0, 448)], "A53720")
    for x in range(-55, 360, 20):
        d.seg(x, 412, x + 78, 447, "D36039", 4, 0.9)
    d.rect(-3, 445, 454, 9, "FFBC5C")
    d.rect(194, 468, 7, 27, INK)
    d.rect(318, 468, 7, 27, INK)
    d.rect(189, 483, 143, 40, INK, 1, 4)
    d.label(260, 511, "PLATFORM", 19, WHITE, "center", sp=1.2)
    d.disk(84, 462, 38, INK)
    d.disk(84, 462, 32, WHITE)
    for i in range(12):
        with d.at(84, 462, angle=i * TAU / 12):
            d.rect(-1, -28, 2, 5, INK)
    d.line([(72, 452), (84, 462), (100, 450)], INK, 4, 1, True)
    with d.at(84, 462, angle=t * TAU / 60):
        d.seg(0, 6, 0, -26, RED, 1.8)
    d.disk(84, 462, 3.5, RED)
    lamp(d, 1713, 665, 1.04, True)
