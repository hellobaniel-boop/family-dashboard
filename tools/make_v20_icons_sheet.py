# -*- coding: utf-8 -*-
"""투아이 대시보드 아이콘 전체 모아보기 시트 → downloads/family_dashboard/v20_icons_sheet.png
실행:
  LD_LIBRARY_PATH=/workspace/.chromedeps/usr/lib/x86_64-linux-gnu python3 work/family-tablet-dashboard/tools/make_v20_icons_sheet.py
"""
import functools
import http.server
import os
import socketserver
import threading

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
WS = os.path.dirname(os.path.dirname(ROOT))
OUT = os.path.join(WS, 'downloads', 'family_dashboard')
os.makedirs(OUT, exist_ok=True)


class _H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


socketserver.ThreadingTCPServer.allow_reuse_address = True
srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(_H, directory=ROOT))
srv.daemon_threads = True
PORT = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = 'http://127.0.0.1:%d/' % PORT

JS = r"""() => {
  const FD = window.FDV14;
  const names = FD.iconNames();
  const emo = FD.emojiIcon || {};
  const inv = {};
  Object.keys(emo).forEach(k => { const n = emo[k]; if (n && !inv[n]) inv[n] = k; });
  document.documentElement.lang = 'ko';
  document.body.innerHTML = '';
  document.body.style.cssText = 'margin:0;padding:18px 20px 24px;background:#FCF6E8;font-family:"Pretendard","Apple SD Gothic Neo",sans-serif;color:#1E3D2E';
  const head = document.createElement('div');
  head.innerHTML = '<div style="display:flex;align-items:center;gap:12px;margin:0 0 4px">' +
    '<div style="display:inline-block;line-height:1;font-size:34px">' + FD.icon('sprout', 34) + '</div>' +
    '<div><div style="font-size:25px;font-weight:800;letter-spacing:-0.01em">우리집 대시보드 · 투아이 아이콘 모음</div>' +
    '<div style="font-size:12.5px;font-weight:700;color:#6B5A47;margin-top:2px">GIPHY @twoaimom <b>투아이</b> 모노라인(#1E3D2E) + 파스텔 포인트 · 인라인 SVG 24×24 viewBox · 총 ' + names.length + '종</div></div></div>' +
    '<div style="display:flex;gap:6px;margin:8px 0 14px;font-size:11px;font-weight:700;color:#5A4A34;flex-wrap:wrap">' +
    ['#F6DA7F 버터', '#F2B8A6 피치', '#AED5C4 민트', '#C5B9E4 라벤더', '#C6E2FA 스카이', '#FAD0DC 핑크', '#FCF6E8 크림'].map(function (t) {
      const c = t.split(' ')[0];
      return '<span style="display:inline-flex;align-items:center;gap:5px;background:#FFFDF7;border:1px solid #E7DCC2;border-radius:999px;padding:3px 9px"><i style="width:11px;height:11px;border-radius:50%;background:' + c + ';border:1.5px solid #1E3D2E;display:inline-block"></i>' + t + '</span>';
    }).join('') + '</div>';
  document.body.appendChild(head);
  const grid = document.createElement('div');
  grid.style.cssText = 'display:flex;flex-wrap:wrap;gap:9px';
  names.forEach(function (n) {
    const cell = document.createElement('div');
    cell.style.cssText = 'width:104px;background:#FFFDF7;border:1px solid #E7DCC2;border-radius:13px;padding:9px 4px 7px;text-align:center;box-sizing:border-box';
    cell.innerHTML = '<div style="height:58px;display:flex;align-items:center;justify-content:center">' + FD.icon(n, 52) + '</div>' +
      '<div style="height:20px;display:flex;align-items:center;justify-content:center">' + FD.icon(n, 18) + '</div>' +
      '<div style="font-size:10px;font-weight:800;margin-top:4px">' + (inv[n] || '') + ' ' + n + '</div>';
    grid.appendChild(cell);
  });
  document.body.appendChild(grid);
  return names.length;
}"""

with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--no-sandbox', '--disable-dev-shm-usage'])
    ctx = b.new_context(viewport={'width': 1120, 'height': 900}, device_scale_factor=2, locale='ko-KR')
    pg = ctx.new_page()
    pg.route('**/api.open-meteo.com/**', lambda r: r.abort())
    pg.route('**/api.allorigins.win/**', lambda r: r.abort())
    pg.route('**/*firebasedatabase.app/**', lambda r: r.abort())
    pg.goto(BASE + 'index.html', wait_until='domcontentloaded')
    pg.wait_for_timeout(500)
    n = pg.evaluate(JS)
    pg.wait_for_timeout(250)
    pg.screenshot(path=os.path.join(OUT, 'v20_icons_sheet.png'), full_page=True)
    print('saved v20_icons_sheet.png · icons =', n)
    b.close()
