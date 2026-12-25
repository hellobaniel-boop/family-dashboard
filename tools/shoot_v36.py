# -*- coding: utf-8 -*-
"""v36 스크린샷 + 실측: 미니 캘린더 잘림 0 · 합계 간격 ≥4px · 복장&준비물 헤더 여유 · 아이 이름줄 슬림
실행: LD_LIBRARY_PATH=/workspace/.chromedeps/usr/lib/x86_64-linux-gnu python3 work/family-tablet-dashboard/tools/shoot_v36.py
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
  const q = (s) => document.querySelector(s);
  const R = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { x: +r.x.toFixed(1), r: +r.right.toFixed(1), y: +r.y.toFixed(1), b: +r.bottom.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) }; };
  const fs = (e) => parseFloat(getComputedStyle(e).fontSize);
  const cal = (btnSel, sumSel) => {
    const btn = q(btnSel), svg = q(btnSel + ' .ti'), sum = q(sumSel);
    const B = R(btn), S = R(svg), U = R(sum);
    return { btn: B, svg: S, sum: U, inside: S.x >= B.x && S.r <= B.r && S.y >= B.y && S.b <= B.b, gap: +(U.x - B.r).toFixed(1),
      pad: { l: +(S.x - B.x).toFixed(1), r: +(B.r - S.r).toFixed(1), t: +(S.y - B.y).toFixed(1), b: +(B.b - S.b).toFixed(1) },
      overflow: getComputedStyle(btn).overflow, svgOverflow: getComputedStyle(svg).overflow };
  };
  const title = q('#suppliesPanel .sup-title'), badge = q('#suppliesPanel [data-sup-daybadge]'), head = q('#suppliesPanel .sup-head');
  const kh = q('#suppliesPanel .sup-kcard[data-kid="k1"] .sup-kcard-head'), kav = q('#suppliesPanel .sup-kcard[data-kid="k1"] .sup-av svg'), kn = q('#suppliesPanel .sup-kcard[data-kid="k1"] .sup-kname');
  const T = R(title), BD = R(badge), H = R(head), KH = R(kh), KA = R(kav), KN = R(kn);
  const ov = (a, b) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.x, b.x)) > 0.5 && Math.max(0, Math.min(a.b, b.b) - Math.max(a.y, b.y)) > 0.5;
  return {
    docW: document.documentElement.scrollWidth, docH: document.documentElement.scrollHeight,
    momCal: cal('#openMomCalBtn', '#momTodaySum'), dadCal: cal('#openDadCalBtn', '#dadPanelSum'),
    supHead: H, title: T, titleFS: fs(title), titleIco: R(q('#suppliesPanel .sup-title .ti')), badge: BD, badgeFS: fs(badge),
    gapTitleBadge: +(BD.x - T.r).toFixed(1), overlapTitleBadge: ov(T, BD), headOverflowW: +(q('#suppliesPanel .sup-head').scrollWidth - q('#suppliesPanel .sup-head').clientWidth).toFixed(1),
    kcardHead: KH, kcardHeadFS: fs(kn), kAv: KA, kName: KN, kNameFS: fs(kn),
    rows: Array.from(document.querySelectorAll('#suppliesPanel .sup-kcard[data-kid="k1"] .sup-krow')).map(r => R(r).h),
    supPanel: R(q('#suppliesPanel')), dadPanel: R(q('#dadPanel')), momPanel: R(q('#momTodayPanel')),
  };
}
"""


def run(b, file, w, h, mode, shot=None, crop=None):
    ctx = b.new_context(viewport={'width': w, 'height': h}, locale='ko-KR', timezone_id='Asia/Seoul', device_scale_factor=2)
    page = ctx.new_page()
    page.route('**/api.open-meteo.com/**', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps(SAMPLE_WX)))
    page.route('**/api.allorigins.win/**', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps({'contents': json.dumps(SAMPLE_WX)})))
    page.clock.install(time=datetime.datetime(2026, 12, 25, 10, 52, 7))
    page.goto(URL + file, wait_until='networkidle')
    page.wait_for_timeout(1200)
    if mode == 'mom':
        page.click('#btnMomMode')
        page.wait_for_timeout(400)
    res = page.evaluate(JS)
    if shot:
        page.screenshot(path=shot)
    if crop:
        el = page.locator('#leftCol')
        el.screenshot(path=crop)
    ctx.close()
    return res


def report(tag, r):
    print('\n== %s ==' % tag)
    print(' doc %sx%s · supHead h=%.1f (y %.1f~%.1f) · titleFS=%.1f ico=%s · title→badge %.1fpx overlap=%s headOverflow=%s' % (
        r['docW'], r['docH'], r['supHead']['h'], r['supHead']['y'], r['supHead']['b'], r['titleFS'], r['titleIco'], r['gapTitleBadge'], r['overlapTitleBadge'], r['headOverflowW']))
    print(' kcardHead h=%.1f · kNameFS=%.1f · av %s · rows %s' % (r['kcardHead']['h'], r['kNameFS'], r['kAv'], r['rows']))
    for k in ('momCal', 'dadCal'):
        c = r[k]
        print(' %s btn %sx%s @(%.1f~%.1f, %.1f~%.1f) · svg %s · inside=%s pad=%s gap=%.1f clip=%s' % (
            k, c['btn']['w'], c['btn']['h'], c['btn']['x'], c['btn']['r'], c['btn']['y'], c['btn']['b'], c['svg']['w'], c['inside'], c['pad'], c['gap'], c['overflow']))
    print(' panels: sup %.1f~%.1f · dad %.1f~%.1f · mom %.1f~%.1f (viewport %s)' % (r['supPanel']['y'], r['supPanel']['b'], r['dadPanel']['y'], r['dadPanel']['b'], r['momPanel']['y'], r['momPanel']['b'], r['docH']))


with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--no-sandbox', '--disable-dev-shm-usage'])
    jobs = [
        ('ipad.html', 1024, 678, 'kids', 'v36_ipad_1024x678.png', 'v36_ipad_1024x678_leftcol.png'),
        ('index.html', 1024, 678, 'kids', 'v36_index_1024x678.png', 'v36_index_1024x678_leftcol.png'),
        ('ipad.html', 1024, 678, 'mom', None, 'v36_ipad_1024x678_mom_leftcol.png'),
        ('index.html', 1024, 678, 'mom', None, 'v36_index_1024x678_mom_leftcol.png'),
        ('ipad.html', 1280, 800, 'kids', 'v36_ipad_1280x800.png', None),
        ('index.html', 1280, 800, 'kids', 'v36_index_1280x800.png', None),
    ]
    for file, w, h, mode, sf, cf in jobs:
        r = run(b, file, w, h, mode, os.path.join(OUT, sf) if sf else None, os.path.join(OUT, cf) if cf else None)
        report('%s %dx%d %s' % (file, w, h, mode), r)
    b.close()

srv.shutdown()
