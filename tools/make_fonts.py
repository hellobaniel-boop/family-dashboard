#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""우리집 가족 대시보드 · 브랜드 서체 서브셋 빌드.

- 원본: /workspace/work/fonts/ (온글잎 베리려원 TTF, Pretendard OTF v1.3.9)
- 결과: ./fonts/*.woff2
아이 이름·루틴처럼 사용자가 직접 쓰는 글자도 표시돼야 하므로
KS X 1001 한글 2,350자 + ASCII + 문장부호/기호를 넣는다.
"""
import os
import subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SRC = os.path.join(ROOT, "..", "fonts")
OUT = os.path.join(ROOT, "fonts")

JOBS = [
    ("Pretendard-Regular.otf", "Pretendard-Regular.woff2"),
    ("Pretendard-SemiBold.otf", "Pretendard-SemiBold.woff2"),
    ("Pretendard-Bold.otf", "Pretendard-Bold.woff2"),
    ("OwnglyphBerryRyeowon.ttf", "OwnglyphBerryRyeowon.woff2"),
]

EXTRA = (
    "0123456789"
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
    " !\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~"
    "·…—–‘’“”《》〈〉「」『』【】〔〕、。"
    "→←↑↓↔★☆♥♡♬♪♩✓✔✕✖✗✘⚡℃°×÷±•※"
    "＋－％＜＞＝"
)


def main():
    ks = open(os.path.join(HERE, "ksx1001.txt"), encoding="utf-8").read()
    chars = "".join(sorted(set(ks + EXTRA)))
    tf = os.path.join(HERE, "_charset.txt")
    open(tf, "w", encoding="utf-8").write(chars)
    print("chars:", len(chars))
    os.makedirs(OUT, exist_ok=True)
    for src, dst in JOBS:
        s = os.path.join(SRC, src)
        o = os.path.join(OUT, dst)
        subprocess.run([
            "pyftsubset", s, f"--output-file={o}", "--flavor=woff2",
            f"--text-file={tf}", "--layout-features=*", "--no-hinting",
            "--desubroutinize", "--drop-tables+=DSIG",
        ], check=True)
        print(f"  {dst}: {os.path.getsize(o) / 1024:.1f} KB")
    os.remove(tf)


if __name__ == "__main__":
    main()
