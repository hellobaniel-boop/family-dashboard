#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""우리집 가족 대시보드 · 정적 빌드
src/style.css + src/body.html + src/app.js → index.html 한 파일
"""
import os

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "src")
OUT = os.path.join(HERE, "index.html")

HEAD = """<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>우리집 가족 대시보드 · @twoai_mom</title>
<meta name="description" content="거실 태블릿에 상시 띄워 두는 우리집 가족 대시보드. 아이별 하루 동그리 시계, 루틴 타이머·완료 ⭐ 적립, 오늘 일정·동선, 👩 엄마 일정 차임벨·음성·팝업 알림과 .ics 내보내기, 남양주 다산동 실시간 날씨, 야간 수면 시계, 화면 꺼짐 방지까지 한 화면에.">
<meta name="theme-color" content="#FCF6E8">
<meta name="apple-mobile-web-app-title" content="우리집 대시보드">
<meta name="application-name" content="우리집 대시보드">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="mobile-web-app-capable" content="yes">
<link rel="manifest" href="./manifest.webmanifest">
<link rel="icon" type="image/png" sizes="192x192" href="./icon-192.png">
<link rel="icon" type="image/png" sizes="512x512" href="./icon-512.png">
<link rel="apple-touch-icon" sizes="180x180" href="./apple-touch-icon.png">
<meta property="og:title" content="우리집 가족 대시보드 · @twoai_mom">
<meta property="og:description" content="아이별 루틴 타이머 · ⭐ 별 적립 · 실시간 날씨 · 야간 수면 시계. 거실 태블릿용 가족 대시보드.">
<meta property="og:type" content="website">
<style>
"""

TAIL = """</style>
</head>
<body>
"""

FOOT = """
<script src="./vendor/qrcode.js"></script>
<script>
"""

END = """</script>
</body>
</html>
"""


def main():
    css = open(os.path.join(SRC, "style.css"), encoding="utf-8").read()
    body = open(os.path.join(SRC, "body.html"), encoding="utf-8").read()
    js = open(os.path.join(SRC, "app.js"), encoding="utf-8").read()
    html = HEAD + css + TAIL + body + FOOT + js + END
    open(OUT, "w", encoding="utf-8").write(html)
    print("built", OUT, f"{len(html) / 1024:.1f} KB")


if __name__ == "__main__":
    main()
