#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""우리집 가족 대시보드 · 정적 빌드
  index.html : src/style.css + src/body.html + src/app.js (최신 기기용)
  ipad.html  : src/ipad.style.css + src/ipad.body.html + src/ipad.app.js (iPad 3 · iOS 9.3.2 호환 ES5 판)
"""
import os

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "src")
OUT = os.path.join(HERE, "index.html")
OUT_IPAD = os.path.join(HERE, "ipad.html")

# iOS 9 (iPad 3 등) Safari를 아주 가볍게 감지해 ipad.html로 자동 이동 (최신 기기는 아무 영향 없음)
IOS9_REDIRECT = """<script>
/* iPad 3 · iOS 9.3.2 자동 호환판 이동 (ES5 전용 · 최신 기기는 통과) */
(function () {
  try {
    var ua = navigator.userAgent || '';
    var old = /(?:CPU OS|iPhone OS|OS) 9[_;]/.test(ua);
    var apple = /iPad|iPhone|iPod/i.test(ua);
    if (old && apple && !/ipad\\.html/i.test(location.pathname)) {
      var p = location.pathname.replace(/\\/+$/, '').replace(/\\/index\\.html$/i, '');
      location.replace(p + '/ipad.html' + (location.hash || ''));
    }
  } catch (e) {}
})();
</script>
"""

HEAD = """<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
""" + IOS9_REDIRECT + """<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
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

# ---------------------------------------------------------------- ipad.html (iPad 3 · iOS 9.3.2 호환)
# - 시스템 폰트(웹폰트 woff2 미사용) · CSS 변수/그리드/gap 없음 · ES5 + XMLHttpRequest + Audio
# - <head> 첫 스크립트: 메인 스크립트가 SyntaxError/런타임 오류로 멈춰도 흰 화면 대신 상단 오류 배너를 띄우는 ES5 안전망
IPAD_ERROR_GUARD = r"""<script>
/* iPad 3 · iOS 9.3.2 안전망 (ES5 전용 · 메인 스크립트보다 먼저 실행)
   메인 스크립트가 문법(SyntaxError)이나 초기 실행 오류로 멈춰도 흰 화면 대신
   상단 고정 배너에 오류 메시지와 줄 번호를 보여준다. */
(function () {
  function show(msg, src, line, col) {
    try {
      var el = document.getElementById('bootErrorBanner');
      if (!el) {
        el = document.createElement('div');
        el.id = 'bootErrorBanner';
        el.setAttribute('role', 'alert');
        el.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:2147483647;display:block;background:#B3261E;color:#ffffff;padding:10px 14px;font-family:-apple-system,"Apple SD Gothic Neo",sans-serif;font-size:13px;font-weight:700;line-height:1.45;white-space:pre-wrap;word-break:break-word;text-align:left;box-shadow:0 2px 12px rgba(0,0,0,0.35);';
        var host = document.body || document.documentElement;
        if (host) host.appendChild(el);
        el.onclick = function () { el.style.display = 'none'; };
      }
      var text = '⚠️ 스크립트 오류: ' + (msg || '알 수 없는 오류');
      if (line) text += '\n줄 ' + line + (col ? ':' + col : '');
      if (src) text += ' · ' + String(src).split('/').pop();
      text += '\n(탭하면 이 안내를 숨겨요)';
      el.textContent = text;
      el.style.display = 'block';
    } catch (e) {}
  }
  window.onerror = function (msg, src, line, col) { show(msg, src, line, col); return false; };
  try {
    window.addEventListener('error', function (ev) {
      if (ev && (ev.message || ev.lineno)) show(ev.message, ev.filename, ev.lineno, ev.colno);
    }, false);
  } catch (e2) {}
  /* 홈 화면 풀스크린(standalone)에서는 iOS 상태바(~20px)가 상단을 덮으므로 html.standalone 클래스 부여 → padding-top 24px */
  try {
    var standalone = false;
    try { standalone = (navigator.standalone === true); } catch (e3) {}
    try {
      if (!standalone && window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) standalone = true;
    } catch (e4) {}
    if (standalone) {
      var de = document.documentElement;
      de.className = de.className ? (de.className + ' standalone') : 'standalone';
    }
  } catch (e5) {}
})();
</script>
"""

IPAD_HEAD = """<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no">
<title>우리집 가족 대시보드 · 아이패드</title>
<meta name="description" content="iPad 3 (iOS 9.3.2) 거실 태블릿용 우리집 가족 대시보드 호환판. 아이별 루틴 타이머·⭐ 적립·요일별 준비물·엄마 일정·실시간 날씨·야간 수면 시계.">
<meta name="theme-color" content="#FCF6E8">
<meta name="apple-mobile-web-app-title" content="우리집 대시보드">
<meta name="application-name" content="우리집 대시보드">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="format-detection" content="telephone=no">
""" + IPAD_ERROR_GUARD + """<link rel="apple-touch-icon" href="./apple-touch-icon.png">
<link rel="icon" type="image/png" href="./icon-192.png">
<style>
"""

IPAD_TAIL = """</style>
</head>
<body>
"""

IPAD_FOOT = """
<script>
"""

IPAD_END = """</script>
</body>
</html>
"""


def read_src(name):
    return open(os.path.join(SRC, name), encoding="utf-8").read()


def build_index():
    css = read_src("style.css")
    body = read_src("body.html")
    js = read_src("v14core.js") + "\n" + read_src("app.js")
    html = HEAD + css + TAIL + body + FOOT + js + END
    open(OUT, "w", encoding="utf-8").write(html)
    print("built", OUT, f"{len(html) / 1024:.1f} KB")


def build_ipad():
    css = read_src("ipad.style.css")
    body = read_src("ipad.body.html")
    js = read_src("v14core.js") + "\n" + read_src("ipad.app.js")
    html = IPAD_HEAD + css + IPAD_TAIL + body + IPAD_FOOT + js + IPAD_END
    open(OUT_IPAD, "w", encoding="utf-8").write(html)
    print("built", OUT_IPAD, f"{len(html) / 1024:.1f} KB")


def main():
    build_index()
    build_ipad()


if __name__ == "__main__":
    main()
