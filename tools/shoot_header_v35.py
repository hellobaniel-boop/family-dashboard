# -*- coding: utf-8 -*-
"""v35 상단 헤더 스크린샷 + 겹침/간격 실측 (index.html · ipad.html · 1024×678 / 1280×800 · 아이/엄마 모드)
실행: LD_LIBRARY_PATH=/workspace/.chromedeps/usr/lib/x86_64-linux-gnu python3 work/family-tablet-dashboard/tools/shoot_header_v35.py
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

# 헤더 안 겹침 검사: 날짜 블록 · 날씨 · 시계(초 포함) · 우측 버튼 그리드 · 캘린더 아이콘
JS = r"""
() => {
  const q = (s) => document.querySelector(s);
  const R = (e) => { const r = e.getBoundingClientRect(); return { x: r.x, r: r.right, y: r.y, b: r.bottom, w: r.width, h: r.height }; };
  const TR = (e) => { const rg = document.createRange(); rg.selectNodeContents(e); return R(rg); };
  const date = R(q('#dateStrip'));
  const weather = R(q('#weatherBox'));
  const clockBox = R(q('.hd-clock'));
  const htime = R(q('.hd-time'));
  const hm = R(q('#clockHM'));
  const hmTxt = TR(q('#clockHM'));
  const sec = TR(q('#clockSec'));
  const secBox = R(q('#clockSec'));
  const svgInk = (svg) => { if (!svg) return null; const bb = svg.getBBox(); const r = svg.getBoundingClientRect(); const s = r.width / 24; return { box: R(svg), ink: { x: +(r.x + bb.x * s).toFixed(1), y: +(r.y + bb.y * s).toFixed(1), w: +(bb.width * s).toFixed(1), h: +(bb.height * s).toFixed(1) } }; };
  const calSvg = svgInk(q('#openFamilyCalBtn .ti'));
  const momCalBtn = R(q('#openMomCalBtn')), momCalSvg = svgInk(q('#openMomCalBtn .ti'));
  const dadCalBtn = R(q('#openDadCalBtn')), dadCalSvg = svgInk(q('#openDadCalBtn .ti'));
  const grid = R(q('.hd-grid'));
  const cal = R(q('#openFamilyCalBtn'));
  const clockContent = { x: Math.min(htime.x, sec.x), r: Math.max(htime.r, sec.r), y: Math.min(htime.y, sec.y), b: Math.max(htime.b, sec.b) };
  const ov = (a, b) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.x, b.x)) > 0.5 && Math.max(0, Math.min(a.b, b.b) - Math.max(a.y, b.y)) > 0.5;
  const mid = (a) => (a.y + a.b) / 2;
  const cells = [...document.querySelectorAll('.mc-cell')].map(c => ({ t: c.innerText.replace(/\s+/g, ' ').trim(), box: R(c) }));
  return {
    docW: document.documentElement.scrollWidth, innerW: window.innerWidth, docH: document.documentElement.scrollHeight, innerH: window.innerHeight,
    gap_cal_date: +(date.x - cal.r).toFixed(1),
    gap_date_weather: +(weather.x - date.r).toFixed(1),
    gap_weather_clock: +(clockContent.x - weather.r).toFixed(1),
    gap_clock_grid: +(grid.x - clockContent.r).toFixed(1),
    gap_sec_grid: +(grid.x - secBox.r).toFixed(1),
    overlap_date_weather: ov(date, weather), overlap_weather_clock: ov(weather, clockContent), overlap_clock_grid: ov(clockContent, grid), overlap_clockbox_grid: ov(clockBox, grid),
    center_weather: +mid(weather).toFixed(2), center_clock: +mid(htime).toFixed(2), center_hm: +mid(hm).toFixed(2), center_grid: +mid(grid).toFixed(2),
    cal: { w: +cal.w.toFixed(1), h: +cal.h.toFixed(1) }, grid: { w: +grid.w.toFixed(1), h: +grid.h.toFixed(1), x: +grid.x.toFixed(1), r: +grid.r.toFixed(1) },
    topbarH: +R(q('#topbar')).h.toFixed(1), hdLeftH: +R(q('.hd-left')).h.toFixed(1),
    cells,
    hmFs: parseFloat(getComputedStyle(q('#clockHM')).fontSize), hbtnH: +R(q('.hd-grid .hbtn')).h.toFixed(1), hbtnFont: parseFloat(getComputedStyle(q('.hd-grid .hbtn')).fontSize),
    secText: q('#clockSec').textContent, hmText: q('#clockHM').textContent, hmSecGap: +(sec.x - hm.r).toFixed(1), hmInkGap: +(sec.x - hmTxt.r).toFixed(1), hmBox: hm, secBox2: secBox, hmTxt: hmTxt, secTxt2: sec,
    calBox: cal, calSvg: calSvg, momCalBtn: momCalBtn, momCalSvg: momCalSvg, dadCalBtn: dadCalBtn, dadCalSvg: dadCalSvg,
    momSum: (q('#momTodaySum') || {}).textContent || '', dadSum: (q('#dadPanelSum') || {}).textContent || '',
  };
}
"""


def run(b, file, w, h, mode, shot_full, shot_head):
    ctx = b.new_context(viewport={'width': w, 'height': h}, locale='ko-KR', timezone_id='Asia/Seoul', device_scale_factor=2)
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
    if shot_full:
        page.screenshot(path=shot_full)
    if shot_head:
        tb = page.evaluate("() => { const r = document.querySelector('#topbar').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }")
        page.screenshot(path=shot_head, clip={'x': 0, 'y': max(0, tb['y'] - 2), 'width': w, 'height': tb['height'] + 4})
    ctx.close()
    return res


with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--no-sandbox', '--disable-dev-shm-usage'])
    jobs = [
        ('ipad.html', 1024, 678, 'kids', 'v35_ipad_1024x678.png', 'v35_ipad_1024x678_header.png'),
        ('index.html', 1024, 678, 'kids', 'v35_index_1024x678.png', 'v35_index_1024x678_header.png'),
        ('ipad.html', 1024, 678, 'mom', None, 'v35_ipad_1024x678_mom_header.png'),
        ('ipad.html', 1280, 800, 'kids', 'v35_ipad_1280x800.png', 'v35_ipad_1280x800_header.png'),
        ('index.html', 1280, 800, 'kids', 'v35_index_1280x800.png', 'v35_index_1280x800_header.png'),
    ]
    for file, w, h, mode, sf, sh in jobs:
        r = run(b, file, w, h, mode,
                os.path.join(OUT, sf) if sf else None,
                os.path.join(OUT, sh) if sh else None)
        cells = ' | '.join(c['t'] for c in r['cells'])
        print('%s %dx%d %s: cells=[%s]' % (file, w, h, mode, cells))
        print('  gaps: cal→date %.1f · date→weather %.1f · weather→clock %.1f · clock→grid %.1f (sec→grid %.1f)' % (r['gap_cal_date'], r['gap_date_weather'], r['gap_weather_clock'], r['gap_clock_grid'], r['gap_sec_grid']))
        print('  overlaps: d/w %s w/c %s c/g %s (clockbox/grid %s) · centers: weather %.2f clock %.2f hm %.2f grid %.2f' % (r['overlap_date_weather'], r['overlap_weather_clock'], r['overlap_clock_grid'], r['overlap_clockbox_grid'], r['center_weather'], r['center_clock'], r['center_hm'], r['center_grid']))
        print('  cal %sx%s · grid %.1fx%.1f @x=%.1f→%.1f · topbarH %.1f · hdLeftH %.1f · clock %.0fpx · hbtn %.1fx%.1f font %.1f · docW %d/%d docH %d/%d' % (r['cal']['w'], r['cal']['h'], r['grid']['w'], r['grid']['h'], r['grid']['x'], r['grid']['r'], r['topbarH'], r['hdLeftH'], r['hmFs'], r['grid']['w'] / 3, r['hbtnH'], r['hbtnFont'], r['docW'], r['innerW'], r['docH'], r['innerH']))
        cs = r['calSvg']; cb = r['calBox']
        if cs:
            bx = cs['box']; ik = cs['ink']
            print('  clock text: hm=[%s] sec=[%s] hm→sec box gap %.1fpx (ink gap %.1fpx) | CAL svg %.1fx%.1f in box %.1fx%.1f @(%.1f,%.1f) · ink %.1fx%.1f @(%.1f,%.1f) · pad L%.1f R%.1f T%.1f B%.1f' % (r['hmText'], r['secText'], r['hmSecGap'], r['hmInkGap'], bx['w'], bx['h'], cb['w'], cb['h'], cb['x'], cb['y'], ik['w'], ik['h'], ik['x'], ik['y'], ik['x'] - cb['x'], cb['r'] - (ik['x'] + ik['w']), ik['y'] - cb['y'], cb['b'] - (ik['y'] + ik['h'])))
        for nm in ('momCal', 'dadCal'):
            bbtn = r[nm + 'Btn']; s = r[nm + 'Svg']
            if bbtn and s:
                bx = s['box']; ik = s['ink']
                print('  %s btn %.1fx%.1f · svg %.1fx%.1f · ink %.1fx%.1f · pad L%.1f R%.1f T%.1f B%.1f | momSum=[%s] dadSum=[%s]' % (nm, bbtn['w'], bbtn['h'], bx['w'], bx['h'], ik['w'], ik['h'], ik['x'] - bbtn['x'], bbtn['r'] - (ik['x'] + ik['w']), ik['y'] - bbtn['y'], bbtn['b'] - (ik['y'] + ik['h']), r['momSum'], r['dadSum']))
    b.close()
