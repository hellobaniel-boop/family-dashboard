# -*- coding: utf-8 -*-
"""깔끔·심플 리디자인 스크린샷 2종 (iPad 3 1024×768 · index 1280×800)
실행:
  LD_LIBRARY_PATH=/workspace/.chromedeps/usr/lib/x86_64-linux-gnu python3 work/family-tablet-dashboard/tools/take_clean_shots.py
"""
import datetime
import functools
import http.server
import json
import os
import socketserver
import threading

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
WS = os.path.dirname(os.path.dirname(ROOT))
OUT = os.path.join(WS, 'downloads', 'family_dashboard')
os.makedirs(OUT, exist_ok=True)

SAMPLE_WX = {
    'current': {'time': '2026-12-22T15:00', 'temperature_2m': 4.2, 'apparent_temperature': 1.6, 'weather_code': 1, 'relative_humidity_2m': 42},
    'daily': {'temperature_2m_max': [5.8], 'temperature_2m_min': [-3.1], 'weather_code': [1], 'precipitation_probability_max': [10]},
}


class _StaticHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


socketserver.ThreadingTCPServer.allow_reuse_address = True
srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(_StaticHandler, directory=ROOT))
srv.daemon_threads = True
PORT = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = 'http://127.0.0.1:%d/' % PORT

T = datetime.datetime(2026, 12, 22, 15, 29, 20)   # 화요일 15:29


def shot(browser, url, w, h, path):
    ctx = browser.new_context(viewport={'width': w, 'height': h}, locale='ko-KR', timezone_id='Asia/Seoul')
    pg = ctx.new_page()
    pg.clock.install(time=T)
    pg.route('**/api.open-meteo.com/**', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps(SAMPLE_WX)))
    pg.route('**/api.allorigins.win/**', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps({'contents': json.dumps(SAMPLE_WX)})))
    pg.goto(url, wait_until='networkidle')
    pg.wait_for_timeout(1200)
    pg.screenshot(path=path)
    print('saved', path)
    ctx.close()


with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--no-sandbox', '--disable-dev-shm-usage'])
    shot(b, BASE + 'ipad.html', 1024, 768, os.path.join(OUT, 'clean_ipad3_1024x768.png'))
    shot(b, BASE + 'index.html', 1280, 800, os.path.join(OUT, 'clean_index_1280x800.png'))
    b.close()
