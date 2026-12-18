import math as m
from contextlib import contextmanager
from functools import lru_cache

import cairo as c
import numpy as np

WIDTH, HEIGHT = 1920, 1080
TAU = m.pi * 2
INK = "0E3036"
PAPER = "F8F1DA"
WHITE = "FFFAE8"
BLACK = "092329"
GOLD = "FFBE4C"
RED = "EB4C28"
RUST = "C43F20"
ORANGE = "FF7446"
MINT = "59E1C3"
TEAL = "007467"
SOFT = "B3CBC4"
SANS = "Nimbus Sans"


def lim(v, a=0, b=1):
    return max(a, min(b, v))


def mix(a, b, t):
    return a + (b - a) * t


def ramp(x, a, b):
    return lim((x - a) / (b - a))


def smooth(t):
    return t * t * (3 - 2 * t)


def fade(x, a, b):
    return smooth(ramp(x, a, b))


def out(x, a, b):
    return 1 - (1 - ramp(x, a, b)) ** 3


def move(x, a, b, r=0.22):
    t = ramp(x, a, b)
    if t < r:
        return 0.5 * t * t / (r * (1 - r))
    if t > 1 - r:
        return 1 - 0.5 * (1 - t) ** 2 / (r * (1 - r))
    return (t - r / 2) / (1 - r)


def pulse(t, a, d=0.6):
    return m.sin(m.pi * ramp(t, a, a + d)) ** 2


def window(t, a, b, tween=0.25):
    return fade(t, a, a + tween) * (1 - fade(t, b - tween, b))


@lru_cache(None)
def rgb(col):
    return tuple(value / 255 for value in bytes.fromhex(col))


def gradient(x0, y0, x1, y1, *stops):
    g = c.LinearGradient(x0, y0, x1, y1)
    for i, v in enumerate(stops):
        if isinstance(v, str):
            g.add_color_stop_rgb(i / (len(stops) - 1), *rgb(v))
        else:
            g.add_color_stop_rgba(v[0], *rgb(v[1]), v[2])
    return g


def surface(w=WIDTH, h=HEIGHT):
    return c.ImageSurface(c.FORMAT_RGB24, w, h)


class Pen:
    def __init__(self, s):
        self.s = s
        self.g = c.Context(s)
        opt = c.FontOptions()
        opt.set_antialias(c.ANTIALIAS_GRAY)
        opt.set_hint_style(c.HINT_STYLE_NONE)
        opt.set_hint_metrics(c.HINT_METRICS_OFF)
        self.g.set_font_options(opt)
        self.g.set_line_join(c.LINE_JOIN_ROUND)

    @contextmanager
    def at(self, x=0, y=0, k=1, angle=0, ky=None):
        g = self.g
        g.save()
        g.translate(x, y)
        if angle:
            g.rotate(angle)
        g.scale(k, k if ky is None else ky)
        try:
            yield self
        finally:
            g.restore()

    def paint(self, src, x=0, y=0, a=1):
        if a <= 0:
            return
        g = self.g
        g.set_source_surface(src, x, y)
        if a >= 1:
            g.paint()
        else:
            g.paint_with_alpha(a)

    def col(self, fill, a=1):
        if isinstance(fill, str):
            self.g.set_source_rgba(*rgb(fill), lim(a))
        else:
            self.g.set_source(fill)

    def rect(self, x, y, w, h, fill, a=1, r=0):
        g = self.g
        if w == 0 or h == 0 or a <= 0:
            return
        if r > 0:
            r = min(r, abs(w) / 2, abs(h) / 2)
            g.new_sub_path()
            g.arc(x + w - r, y + r, r, -m.pi / 2, 0)
            g.arc(x + w - r, y + h - r, r, 0, m.pi / 2)
            g.arc(x + r, y + h - r, r, m.pi / 2, m.pi)
            g.arc(x + r, y + r, r, m.pi, 1.5 * m.pi)
            g.close_path()
        else:
            g.rectangle(x, y, w, h)
        self.col(fill, a)
        g.fill()

    def disk(self, x, y, r, fill, a=1):
        if r <= 0 or a <= 0:
            return
        g = self.g
        g.new_sub_path()
        g.arc(x, y, r, 0, TAU)
        self.col(fill, a)
        g.fill()

    def oval(self, x, y, rx, ry, fill, a=1):
        if rx <= 0 or ry <= 0:
            return
        with self.at(x, y, rx, ky=ry):
            self.disk(0, 0, 1, fill, a)

    def ring(self, x, y, r, fill, w=2, a=1):
        if r <= 0 or a <= 0:
            return
        g = self.g
        g.new_sub_path()
        g.arc(x, y, r, 0, TAU)
        self.col(fill, a)
        g.set_line_width(w)
        g.stroke()

    def poly(self, pts, fill, a=1):
        if a <= 0 or len(pts) < 3:
            return
        g = self.g
        g.move_to(*pts[0])
        for v in pts[1:]:
            g.line_to(*v)
        g.close_path()
        self.col(fill, a)
        g.fill()

    def line(self, pts, fill, w=2, a=1, bend=False, dash=()):
        if a <= 0 or w <= 0 or len(pts) < 2:
            return
        g = self.g
        g.move_to(*pts[0])
        for v in pts[1:]:
            g.line_to(*v)
        self.col(fill, a)
        g.set_line_width(w)
        g.set_line_cap(c.LINE_CAP_ROUND if bend else c.LINE_CAP_BUTT)
        if dash:
            g.set_dash(dash)
        g.stroke()
        if dash:
            g.set_dash([])

    def seg(self, x, y, u, v, fill, w=2, a=1, bend=False, dash=()):
        self.line([(x, y), (u, v)], fill, w, a, bend, dash)

    def bez(self, start, paths, fill, w=0, a=1):
        g = self.g
        g.move_to(*start)
        for p in paths:
            if len(p) == 6:
                g.curve_to(*p)
            elif len(p) == 2:
                g.line_to(*p)
        self.col(fill, a)
        if w:
            g.set_line_cap(c.LINE_CAP_ROUND)
            g.set_line_width(w)
            g.stroke()
        else:
            g.close_path()
            g.fill()

    def type(self, size, font=SANS, bold=True, italic=False):
        g = self.g
        g.select_font_face(
            font,
            c.FONT_SLANT_ITALIC if italic else c.FONT_SLANT_NORMAL,
            c.FONT_WEIGHT_BOLD if bold else c.FONT_WEIGHT_NORMAL,
        )
        g.set_font_size(size)

    def label(
        self,
        x,
        y,
        text,
        size,
        fill=INK,
        align="left",
        a=1,
        sp=0,
        font=SANS,
        bold=True,
        italic=False,
    ):
        if not text or a <= 0:
            return 0
        g = self.g
        self.type(size, font, bold, italic)
        self.col(fill, a)
        if sp:
            widths = [g.text_extents(char).x_advance + sp for char in text]
            width = sum(widths) - sp
        else:
            width = g.text_extents(text).x_advance
        if align == "right":
            x -= width
        if align == "center":
            x -= width * 0.5
        if sp:
            for char, step in zip(text, widths, strict=True):
                g.move_to(x, y)
                g.show_text(char)
                x += step
        else:
            g.move_to(x, y)
            g.show_text(text)
        return width

    def arrow(self, p, q, color, w=8, tip=24, a=1):
        x, y = p
        u, v = q
        dist = m.hypot(u - x, v - y)
        if dist < 2 or a <= 0:
            return
        n = min(tip, dist * 0.7)
        with self.at(x, y, angle=m.atan2(v - y, u - x)):
            self.seg(0, 0, dist - n * 0.82, 0, color, w, a)
            self.poly(
                [(dist, 0), (dist - n, -n * 0.63), (dist - n, n * 0.63)], color, a
            )


@lru_cache(1)
def noise():
    rng = np.random.default_rng(5227)
    arr = np.clip(rng.normal(0, 7.6, (HEIGHT, WIDTH)), 0, 20).astype(np.uint8)
    return c.ImageSurface.create_for_data(arr, c.FORMAT_A8, WIDTH, HEIGHT)


def grain(d):
    d.col("1C1511")
    d.g.mask_surface(noise(), 0, 0)
    d.col("FFF7D0", 0.52)
    pattern = c.SurfacePattern(noise())
    pattern.set_extend(c.EXTEND_REPEAT)
    pattern.set_matrix(c.Matrix(x0=143, y0=71))
    d.g.mask(pattern)
