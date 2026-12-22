#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""우리집 가족 대시보드 아이콘: 크림 바탕 + 파스텔 4색 하루 동그리 시계."""
import math
import os
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SS = 4  # supersample
BASE = 1024
W = BASE * SS
C = W / 2

BG = "#FCF6E8"
MILK = "#FFFDF7"
INK = "#3B2D1F"
BUTTER = "#F6DA7F"
SLICES = ["#F6DA7F", "#F4B79F", "#A9D6BC", "#C9BCEB"]


def arc_slice(draw, cx, cy, r_out, r_in, a0, a1, color):
    # draw ring slice between angles (deg, 0=right, clockwise since PIL y-down)
    n = 120
    pts = []
    for i in range(n + 1):
        a = math.radians(a0 + (a1 - a0) * i / n)
        pts.append((cx + math.cos(a) * r_out, cy + math.sin(a) * r_out))
    for i in range(n + 1):
        a = math.radians(a1 + (a0 - a1) * i / n)
        pts.append((cx + math.cos(a) * r_in, cy + math.sin(a) * r_in))
    draw.polygon(pts, fill=color)


def main():
    img = Image.new("RGB", (W, W), BG)
    d = ImageDraw.Draw(img)

    r_out = W * 0.40
    r_in = W * 0.285
    gap = 1.6  # degrees between slices
    for i, col in enumerate(SLICES):
        a0 = -90 + i * 90 + gap
        a1 = -90 + (i + 1) * 90 - gap
        arc_slice(d, C, C, r_out, r_in, a0, a1, col)

    # inner milk disc
    d.ellipse([C - r_in + 2, C - r_in + 2, C + r_in - 2, C + r_in - 2], fill=MILK)

    # hour marks (every 3h)
    for h in range(4):
        a = math.radians(-90 + h * 90)
        x0 = C + math.cos(a) * (r_out + W * 0.015)
        y0 = C + math.sin(a) * (r_out + W * 0.015)
        x1 = C + math.cos(a) * (r_out + W * 0.045)
        y1 = C + math.sin(a) * (r_out + W * 0.045)
        d.line([x0, y0, x1, y1], fill="#C9B58E", width=int(W * 0.012))
        d.ellipse([x1 - W * 0.014, y1 - W * 0.014, x1 + W * 0.014, y1 + W * 0.014], fill="#C9B58E")

    # clock hands: 8:10-ish (hour to ~245deg, minute to 60deg)
    def hand(deg, length, width, col=INK):
        a = math.radians(deg)
        x1 = C + math.cos(a) * length
        y1 = C + math.sin(a) * length
        d.line([C, C, x1, y1], fill=col, width=width)
        d.ellipse([x1 - width / 2, y1 - width / 2, x1 + width / 2, y1 + width / 2], fill=col)

    hand(-150, r_in * 0.52, int(W * 0.034))   # hour hand
    hand(-30, r_in * 0.74, int(W * 0.026))    # minute hand

    # center dot
    r_dot = W * 0.05
    d.ellipse([C - r_dot, C - r_dot, C + r_dot, C + r_dot], fill=BUTTER)
    d.ellipse([C - r_dot * 0.42, C - r_dot * 0.42, C + r_dot * 0.42, C + r_dot * 0.42], fill=INK)

    img = img.resize((BASE, BASE), Image.LANCZOS)
    img.save(os.path.join(ROOT, "icon-512.png")) if False else None
    for name, size in [("icon-512.png", 512), ("icon-192.png", 192), ("apple-touch-icon.png", 180)]:
        im = img.resize((size, size), Image.LANCZOS)
        im.save(os.path.join(ROOT, name))
        print(name, size)


if __name__ == "__main__":
    main()
