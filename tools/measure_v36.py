# -*- coding: utf-8 -*-
"""v36 실측: 미니 캘린더 아이콘 잘림(버튼 안 SVG 포함 여부 · 합계와 간격) + 복장&준비물 헤더/아이 이름줄 치수
실행: LD_LIBRARY_PATH=/workspace/.chromedeps/usr/lib/x86_64-linux-gnu python3 work/family-tablet-dashboard/tools/measure_v36.py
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

SAMPLE_WX = {
    'current': {'time': '2026-12-25T15:00', 'temperature_2m': -1.1, 'apparent_temperature': -2.0, 'weather_code': 0, 'relative_humidity_2m': 45},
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
  const fs = (e) => e ? parseFloat(getComputedStyle(e).fontSize) : null;
  const pad = (b, k) => ({ l: +(k.x - b.x).toFixed(1), r: +(b.r - k.r).toFixed(1), t: +(k.y - b.y).toFixed(1), b: +(b.b - k.b).toFixed(1) });
  const cal = (btnSel, sumSel) => {
    const btn = q(btnSel), svg = q(btnSel + ' .ti'), sum = q(sumSel);
    if (!btn || !svg) return null;
    const B = R(btn), S = R(svg), U = sum ? R(sum) : null;
    const cs = getComputedStyle(btn);
    return {
      btn: B, svg: S, sum: U,
      inside: S.x >= B.x && S.r <= B.r && S.y >= B.y && S.b <= B.b,
      pad: pad(B, S), gap: U ? +(U.x - B.r).toFixed(1) : null,
      btnOverflow: cs.overflow, btnRadius: cs.borderRadius, btnBorder: cs.borderTopWidth,
      svgOverflow: getComputedStyle(svg).overflow, svgDisplay: getComputedStyle(svg).display,
    };
  };
  const head = q('#suppliesPanel .sup-head');
  const title = q('#suppliesPanel .sup-title');
  const tIco = q('#suppliesPanel .sup-title .ti');
  const badge = q('#suppliesPanel [data-sup-daybadge]');
  const daywrap = q('#suppliesPanel .sup-daywrap');
  const toggle = q('#suppliesPanel .sup-toggle');
  const kc = q('#suppliesPanel .sup-kcard[data-kid="k1"]');
  const kh = q('#suppliesPanel .sup-kcard[data-kid="k1"] .sup-kcard-head');
  const kav = q('#suppliesPanel .sup-kcard[data-kid="k1"] .sup-av svg');
  const kname = q('#suppliesPanel .sup-kcard[data-kid="k1"] .sup-kname');
  const rows = Array.from(document.querySelectorAll('#suppliesPanel .sup-kcard[data-kid="k1"] .sup-krow'));
  const H = R(head), T = R(title), TI = R(tIco), BD = R(badge), KC = R(kc), KH = R(kh), KN = R(kname), KA = R(kav);
  return {
    docW: document.documentElement.scrollWidth, docH: document.documentElement.scrollHeight,
    sup: R(q('#suppliesPanel')), supHead: H, supHeadCS: { minH: getComputedStyle(head).minHeight, pad: getComputedStyle(head).padding, gap: getComputedStyle(head).gap },
    title: T, titleFS: fs(title), titleIco: TI, gapTitleBadge: BD ? +(BD.x - T.r).toFixed(1) : null,
    badge: BD, badgeFS: fs(badge), daywrap: R(daywrap), toggle: R(toggle),
    kcard: KC, kcardHead: KH, kcardHeadPad: getComputedStyle(kh).padding, kAv: KA, kName: KN, kNameFS: fs(kname),
    firstRow: rows[0] ? R(rows[0]) : null, rowCount: rows.length,
    kcardH: KC.h, kcardW: KC.w,
    momCal: cal('#openMomCalBtn', '#momTodaySum'), dadCal: cal('#openDadCalBtn', '#dadPanelSum'),
    momHead: R(q('#momTodayPanel .mt-head')), dadHead: R(q('#dadPanel .dt-head')),
    momTitle: R(q('#momTodayPanel .mt-title')), dadTitle: R(q('#dadPanel .dt-title')),
    momAll: R(q('#momTodayPanel .mt-all')), dadAll: R(q('#dadPanel .dt-all')),
    momSum: R(q('#momTodaySum')), dadSum: R(q('#dadPanelSum')),
    momHeadH: R(q('#momTodayPanel .mt-head')).h, dadHeadH: R(q('#dadPanel .dt-head')).h,
    kidsTitleFS: q('#board .kname') ? fs(q('#board .kname')) : null,
  };
}
"""


def run(b, file, w, h, mode):
    ctx = b.new_context(viewport={'width': w, 'height': h}, locale='ko-KR', timezone_id='Asia/Seoul', device_scale_factor=2)
    page = ctx.new_page()
    page.route('**/api.open-meteo.com/**', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps(SAMPLE_WX)))
    page.route('**/api.allorigins.win/**', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps({'contents': json.dumps(SAMPLE_WX)})))
    page.clock.install(time=datetime.datetime(2026, 12, 25, 15, 0, 5))
    page.goto(URL + file, wait_until='networkidle')
    page.wait_for_timeout(1200)
    if mode == 'mom':
        page.click('#btnMomMode')
        page.wait_for_timeout(400)
    res = page.evaluate(JS)
    ctx.close()
    return res


with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--no-sandbox', '--disable-dev-shm-usage'])
    for file, w, h, mode in [('ipad.html', 1024, 678, 'kids'), ('index.html', 1024, 678, 'kids'), ('ipad.html', 1024, 678, 'mom'), ('index.html', 1024, 678, 'mom'), ('ipad.html', 1280, 800, 'kids')]:
        r = run(b, file, w, h, mode)
        print('\n== %s %dx%d %s ==' % (file, w, h, mode))
        print(' doc %sx%s' % (r['docW'], r['docH']))
        print(' supHead', r['supHead'], r['supHeadCS'])
        print(' title', r['title'], 'fs', r['titleFS'], 'ico', r['titleIco'], 'gapTitleBadge', r['gapTitleBadge'], 'badge', r['badge'], r['badgeFS'])
        print(' kcard', r['kcard'], 'head', r['kcardHead'], 'pad', r['kcardHeadPad'], 'av', r['kAv'], 'name', r['kName'], 'fs', r['kNameFS'])
        print(' firstRow', r['firstRow'], 'rows', r['rowCount'])
        for k in ('momCal', 'dadCal'):
            c = r[k]
            if c:
                print(' %s btn %s svg %s inside=%s pad %s gap=%s svgDisp=%s svgOv=%s' % (k, c['btn'], c['svg'], c['inside'], c['pad'], c['gap'], c['svgDisplay'], c['svgOverflow']))
        print(' momHead h=%.1f dadHead h=%.1f · momTitle %s · dadTitle %s' % (r['momHeadH'], r['dadHeadH'], r['momTitle'], r['dadTitle']))
        print(' momSum %s dadSum %s momAll %s dadAll %s' % (r['momSum'], r['dadSum'], r['momAll'], r['dadAll']))
    b.close()

srv.shutdown()
