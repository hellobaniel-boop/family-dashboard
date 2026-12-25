# -*- coding: utf-8 -*-
"""v34 상단 헤더 실측 도우미 — 날짜/날씨/시계/버튼 박스의 getBoundingClientRect 와 겹침·간격을 출력한다.
실행: LD_LIBRARY_PATH=/workspace/.chromedeps/usr/lib/x86_64-linux-gnu python3 work/family-tablet-dashboard/tools/measure_header.py [index.html|ipad.html] [W] [H]
"""
import datetime
import functools
import http.server
import json
import os
import socketserver
import sys
import threading

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(os.path.dirname(os.path.dirname(ROOT)), 'downloads', 'family_dashboard')
os.makedirs(OUT, exist_ok=True)

SAMPLE_WX = {
    'current': {'time': '2026-12-25T10:52', 'temperature_2m': -1.1, 'apparent_temperature': -2.0, 'weather_code': 0, 'relative_humidity_2m': 45},
    'daily': {'temperature_2m_max': [1.0], 'temperature_2m_min': [-6.0], 'weather_code': [0], 'precipitation_probability_max': [0]},
}


class _H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass


socketserver.ThreadingTCPServer.allow_reuse_address = True
srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(_H, directory=ROOT))
srv.daemon_threads = True
PORT = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = 'http://127.0.0.1:%d/' % PORT

JS = r"""
() => {
  const R = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { x: +r.x.toFixed(1), r: +(r.x + r.width).toFixed(1), y: +r.y.toFixed(1), b: +(r.y + r.height).toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) }; };
  const q = (s) => document.querySelector(s);
  // 텍스트 잉크 박스 (Range)
  const TR = (e) => { if (!e) return null; const rg = document.createRange(); rg.selectNodeContents(e); const r = rg.getBoundingClientRect(); if (!r.width) return null; return { x: +r.x.toFixed(1), r: +(r.x + r.width).toFixed(1), y: +r.y.toFixed(1), b: +(r.y + r.height).toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) }; };
  const all = (sel) => [...document.querySelectorAll(sel)];
  const out = {
    docW: document.documentElement.scrollWidth, innerW: window.innerWidth, innerH: window.innerHeight,
    topbar: R(q('#topbar')), hdLeft: R(q('.hd-left')), cal: R(q('#openFamilyCalBtn')), calIco: R(q('#openFamilyCalBtn .ti')),
    dateStrip: R(q('#dateStrip')), month: TR(q('#clockDate')), wkBadge: R(q('#headerWkBadge')), cells: R(q('.mc-cells')),
    mcCells: all('.mc-cell').map(c => ({ t: c.innerText.replace(/\s+/g, ' ').trim(), box: R(c), k: TR(c.querySelector('.mc-k')), d: TR(c.querySelector('.mc-d')) })),
    weather: R(q('#weatherBox')), weatherIco: R(q('#weatherBox .w-ico .ti')), wTemp: TR(q('#weatherBox .w-temp')), wDesc: TR(q('#weatherBox .w-desc')),
    clock: R(q('.hd-clock')), time: R(q('.hd-time')), period: R(q('#clockPeriod')), am: TR(q('#clockAm')), pm: TR(q('#clockPm')),
    hm: R(q('#clockHM')), sec: R(q('#clockSec')), secTxt: TR(q('#clockSec')),
    grid: R(q('.hd-grid')), btns: all('.hd-grid .hbtn').map(b => ({ t: b.innerText.trim(), box: R(b), vis: getComputedStyle(b).display !== 'none' })),
    seps: all('.hd-left .hd-sep').map(R),
  };
  // 텍스트들
  out.clockTxt = { period: q('#clockPeriod').getBoundingClientRect().toJSON(), hm: TR(q('#clockHM')), sec: TR(q('#clockSec')) };
  return out;
}
"""


def main():
    file = sys.argv[1] if len(sys.argv) > 1 else 'ipad.html'
    W = int(sys.argv[2]) if len(sys.argv) > 2 else 1024
    H = int(sys.argv[3]) if len(sys.argv) > 3 else 678
    mode = sys.argv[4] if len(sys.argv) > 4 else 'kids'
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--no-sandbox', '--disable-dev-shm-usage'])
        ctx = b.new_context(viewport={'width': W, 'height': H}, locale='ko-KR', timezone_id='Asia/Seoul')
        page = ctx.new_page()
        page.route('**/api.open-meteo.com/**', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps(SAMPLE_WX)))
        page.route('**/api.allorigins.win/**', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps({'contents': json.dumps(SAMPLE_WX)})))
        page.clock.install(time=datetime.datetime(2026, 12, 25, 10, 52, 7))
        page.goto(URL + file, wait_until='networkidle')
        page.wait_for_timeout(1200)
        if mode == 'mom':
            page.click('#btnMomMode')
            page.wait_for_timeout(300)
        res = page.evaluate(JS)
        print('== %s %dx%d (%s) ==' % (file, W, H, mode))
        print('docW=%s innerW=%s' % (res['docW'], res['innerW']))
        for k in ('topbar', 'hdLeft', 'cal', 'calIco', 'dateStrip', 'month', 'wkBadge', 'cells', 'weather', 'weatherIco', 'wTemp', 'wDesc', 'clock', 'time', 'period', 'am', 'pm', 'hm', 'sec', 'secTxt', 'grid'):
            print('%-10s %s' % (k, res[k]))
        for c in res['mcCells']:
            print('  cell %-12s box=%s k=%s d=%s' % (c['t'], c['box'], c['k'], c['d']))
        for x in res['btns']:
            if x['vis']:
                print('  btn %-8s %s' % (x['t'], x['box']))
        print('  seps', res['seps'])
        b.close()


if __name__ == '__main__':
    main()
