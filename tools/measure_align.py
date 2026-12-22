# -*- coding: utf-8 -*-
"""v26 정렬 실측 도우미 — 1024×678 에서 주요 박스의 getBoundingClientRect 를 출력한다.
실행: LD_LIBRARY_PATH=/workspace/.chromedeps/usr/lib/x86_64-linux-gnu python3 work/family-tablet-dashboard/tools/measure_align.py [index.html|ipad.html]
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
  const R = (sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), r: +(r.x + r.width).toFixed(1), b: +(r.y + r.height).toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) }; };
  const out = {
    docH: document.documentElement.scrollHeight, docW: document.documentElement.scrollWidth, innerH: window.innerHeight, innerW: window.innerWidth,
    topbar: R('#topbar'), hdLeft: R('.hd-left'), dateStrip: R('#dateStrip'), calBtn: R('#openFamilyCalBtn'), sep1: R('.hd-left .hd-sep'), weather: R('#weatherBox'), clock: R('.hd-clock'), hdGrid: R('#hdGrid') || R('.hd-grid'),
    weekBar: R('#weekBar'), wbLabel: R('#weekBar .wb-label'), wbFirst: R('#weekBar .wb-cell'), wbLast: R('#weekBar .wb-cell:last-child'),
    callout: R('#calloutBar'),
    stage: R('#stage'), leftCol: R('#leftCol'), supplies: R('#suppliesPanel'), dad: R('#dadPanel'), mom: R('#momTodayPanel'),
    board: R('#board'), k1: R('.kidcol[data-kid="k1"]'), k2: R('.kidcol[data-kid="k2"]'),
    k1head: R('.kidcol[data-kid="k1"] .khead'), k2head: R('.kidcol[data-kid="k2"] .khead'),
    k1sched: R('.kidcol[data-kid="k1"] .sched-sec'), k2sched: R('.kidcol[data-kid="k2"] .sched-sec'),
    k1rout: R('.kidcol[data-kid="k1"] .krout-sec'), k2rout: R('.kidcol[data-kid="k2"] .krout-sec'),
    k1act: R('.kidcol[data-kid="k1"] .actgrid'), k2act: R('.kidcol[data-kid="k2"] .actgrid'),
    k1actRow1: R('.kidcol[data-kid="k1"] .actgrid .actbtn:nth-child(1)'),
    k1act2: R('.kidcol[data-kid="k1"] .actgrid .actbtn:nth-child(3)'),
    k2act1: R('.kidcol[data-kid="k2"] .actgrid .actbtn:nth-child(1)'),
    k2act2: R('.kidcol[data-kid="k2"] .actgrid .actbtn:nth-child(3)'),
    k1point: R('.kidcol[data-kid="k1"] .kpoints'), k1done: R('.kidcol[data-kid="k1"] [data-kdone]'), k1mode: R('.kidcol[data-kid="k1"] [data-kmode]'), k1name: R('.kidcol[data-kid="k1"] .kname'), k1av: R('.kidcol[data-kid="k1"] .kavatar'), k1edit: R('.kidcol[data-kid="k1"] .kedit'),
    k2point: R('.kidcol[data-kid="k2"] .kpoints'), k2done: R('.kidcol[data-kid="k2"] [data-kdone]'), k2mode: R('.kidcol[data-kid="k2"] [data-kmode]'), k2name: R('.kidcol[data-kid="k2"] .kname'), k2av: R('.kidcol[data-kid="k2"] .kavatar'), k2edit: R('.kidcol[data-kid="k2"] .kedit'),
    momHead: R('#momTodayPanel .mt-head'), momCal: R('#openMomCalBtn'), momTitle: R('#momTodayPanel .mt-title'), dadHead: R('#dadPanel .dt-head'), supHead: R('#suppliesPanel .sup-head'),
    familyBar: R('#familyBar'), app: R('#app'),
    topbarH: R('#topbar').h, weekBarH: R('#weekBar').h, calloutH: R('#calloutBar').h,
  };
  // 버튼 텍스트 정중앙 오차: 버튼 안 보이는 자식(아이콘·글자) 전체 합집합 박스 중심 vs 버튼 중심
  const centers = [];
  document.querySelectorAll('.hbtn, .hd-cal, .mt-cal, .rt-start, .rt-done, .mt-done, .mt-all, .mt-add, .dt-add, .actbtn, .fcal-nav, .fcal-today, .wb-cell, .mt-edit, .kedit').forEach((b, i) => {
    const r = b.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return;
    let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9, found = false;
    const kids = b.querySelectorAll('*');
    for (const k of kids) {
      const cs = getComputedStyle(k);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const kr = k.getBoundingClientRect();
      if (kr.width < 0.5 || kr.height < 0.5) continue;
      // svg 래퍼는 안쪽 g/path 대신 실제 svg 박스만
      minX = Math.min(minX, kr.x); minY = Math.min(minY, kr.y); maxX = Math.max(maxX, kr.x + kr.width); maxY = Math.max(maxY, kr.y + kr.height); found = true;
    }
    // 직접 텍스트 노드(자식 요소가 없는 버튼) 포함
    const tw = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = tw.nextNode())) {
      if (!n.textContent.trim()) continue;
      const rg = document.createRange(); rg.selectNodeContents(n);
      const rr = rg.getBoundingClientRect();
      if (rr.width < 0.5 || rr.height < 0.5) continue;
      minX = Math.min(minX, rr.x); minY = Math.min(minY, rr.y); maxX = Math.max(maxX, rr.x + rr.width); maxY = Math.max(maxY, rr.y + rr.height); found = true;
    }
    if (!found) return;
    const dx = ((minX + maxX) / 2) - (r.x + r.width / 2);
    const dy = ((minY + maxY) / 2) - (r.y + r.height / 2);
    centers.push({ i, cls: b.className.slice(0, 28), txt: (b.innerText || '').trim().slice(0, 12).replace(/\n/g, ' '), dx: +dx.toFixed(1), dy: +dy.toFixed(1), bw: +r.width.toFixed(1), bh: +r.height.toFixed(1) });
  });
  out.centerMax = centers.reduce((m, c) => Math.max(m, Math.abs(c.dy)), 0);
  out.centerMaxX = centers.reduce((m, c) => Math.max(m, Math.abs(c.dx)), 0);
  out.centerBad = centers.filter(c => Math.abs(c.dy) > 1.0 || Math.abs(c.dx) > 1.0).slice(0, 40);
  return out;
}
"""


def main():
    file = sys.argv[1] if len(sys.argv) > 1 else 'index.html'
    mode = sys.argv[2] if len(sys.argv) > 2 else 'kids'
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--no-sandbox'])
        ctx = b.new_context(viewport={'width': 1024, 'height': 678}, locale='ko-KR', timezone_id='Asia/Seoul')
        page = ctx.new_page()
        page.clock.install(time=datetime.datetime(2026, 12, 22, 15, 29, 0))
        page.goto(URL + file, wait_until='networkidle')
        page.wait_for_timeout(500)
        if mode == 'mom':
            page.click('#btnMomMode')
            page.wait_for_timeout(200)
        res = page.evaluate(JS)
        print('== %s (%s) ==' % (file, mode))
        print('docH=%s docW=%s inner=%sx%s' % (res['docH'], res['docW'], res['innerW'], res['innerH']))
        for k, v in res.items():
            if k in ('centerBad', 'docH', 'docW', 'innerH', 'innerW'):
                continue
            print('%-10s %s' % (k, v))
        print('centerMax dy=%.2f dx=%.2f' % (res['centerMax'], res['centerMaxX']))
        for c in res['centerBad'][:30]:
            print('  ', c)
        b.close()


if __name__ == '__main__':
    main()
