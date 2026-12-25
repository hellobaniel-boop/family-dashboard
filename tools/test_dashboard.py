# -*- coding: utf-8 -*-
"""우리집 가족 대시보드 · Playwright 검증 스크립트
실행:
  LD_LIBRARY_PATH=/workspace/.chromedeps/usr/lib/x86_64-linux-gnu python3 work/family-tablet-dashboard/tools/test_dashboard.py
검증 항목:
  1) 가로 1280×800 (고정 시각 10:35) — 시계/호명 배너/날씨(Open-Meteo 실수신)/아이 카드/동그리 시계
  2) 미션 체크 & ⭐ P 적립 & n/m 완료 & 타이머 시작→카운트다운→종료
  3) 야간 수면 시계 (22:30 자동 ON, 터치 30초 밝아짐, 수동 토글, 07:00 자동 OFF)
  4) 세로 390×844 (탭 전환·가족 탭·오버플로 없음) + 768×1024 + 1024×768
  5) 공유 코드·링크(URL 해시)·QR·JSON 파일 내보내기/불러오기 (다른 "기기" 컨텍스트로)
  6) 실시간 자동 동기화 — 로컬 모의 Firebase REST(rooms/{room}/state.json)로 수신/발신 검증
  7) 콘솔 에러 0건
"""
import base64
import datetime
import functools
import http.server
import json
import os
import queue
import re
import socketserver
import sys
import threading
import time
import urllib.request

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
WS = os.path.dirname(os.path.dirname(ROOT))
OUT = os.path.join(WS, 'downloads', 'family_dashboard')
os.makedirs(OUT, exist_ok=True)

RESULTS = []


def check(cond, label, extra=''):
    RESULTS.append((bool(cond), label, extra))
    print(('PASS ' if cond else 'FAIL ') + label + (('  → ' + str(extra)) if extra else ''))
    return bool(cond)


# ---------------------------------------------------------------- static app server
class _StaticHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


socketserver.ThreadingTCPServer.allow_reuse_address = True
app_server = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(_StaticHandler, directory=ROOT))
app_server.daemon_threads = True
APP_PORT = app_server.server_address[1]
threading.Thread(target=app_server.serve_forever, daemon=True).start()
URL = 'http://127.0.0.1:%d/' % APP_PORT


# ---------------------------------------------------------------- mock Firebase (REST + SSE)
class CloudState:
    def __init__(self):
        self.store = None
        self.clients = []
        self.lock = threading.Lock()
        self.puts = []
        self.auths = 0


CS = CloudState()


class _CloudHandler(http.server.BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def log_message(self, *a):
        pass

    def _cors(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, PUT, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')

    def _json(self, code, obj):
        body = json.dumps(obj).encode('utf-8')
        self.send_response(code)
        self._cors()
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.send_header('Content-Length', '0')
        self.end_headers()

    def do_POST(self):
        n = int(self.headers.get('Content-Length') or 0)
        _ = self.rfile.read(n)
        if 'signUp' in self.path:
            CS.auths += 1
            self._json(200, {'idToken': 'mock-token', 'expiresIn': '3600', 'localId': 'mock-anon', 'refreshToken': 'r'})
        else:
            self._json(404, {'error': 'not found'})

    def do_PUT(self):
        n = int(self.headers.get('Content-Length') or 0)
        raw = self.rfile.read(n)
        obj = json.loads(raw.decode('utf-8'))
        with CS.lock:
            CS.store = obj
            CS.puts.append(obj)
            clients = list(CS.clients)
        msg = json.dumps({'path': '/', 'data': obj})
        for q in clients:
            q.put(msg)
        self._json(200, obj)

    def do_GET(self):
        if 'text/event-stream' in (self.headers.get('Accept') or ''):
            self.send_response(200)
            self._cors()
            self.send_header('Content-Type', 'text/event-stream')
            self.send_header('Cache-Control', 'no-cache')
            self.send_header('Connection', 'close')
            self.end_headers()
            q = queue.Queue()
            with CS.lock:
                CS.clients.append(q)
                cur = CS.store
            try:
                self.wfile.write(('event: put\ndata: ' + json.dumps({'path': '/', 'data': cur}) + '\n\n').encode('utf-8'))
                self.wfile.flush()
                while True:
                    try:
                        msg = q.get(timeout=8)
                        self.wfile.write(('event: put\ndata: ' + msg + '\n\n').encode('utf-8'))
                    except queue.Empty:
                        self.wfile.write(b': keep-alive\n\n')
                    self.wfile.flush()
            except Exception:
                pass
            finally:
                with CS.lock:
                    if q in CS.clients:
                        CS.clients.remove(q)
            return
        with CS.lock:
            cur = CS.store
        self._json(200, cur)


cloud_server = socketserver.ThreadingTCPServer(('127.0.0.1', 0), _CloudHandler)
cloud_server.daemon_threads = True
CLOUD_PORT = cloud_server.server_address[1]
threading.Thread(target=cloud_server.serve_forever, daemon=True).start()
CLOUD_URL = 'http://127.0.0.1:%d' % CLOUD_PORT

T_LANDSCAPE = datetime.datetime(2026, 12, 22, 10, 35, 20)
T_NIGHT = datetime.datetime(2026, 12, 22, 22, 30, 0)
T_PRE_DAWN = datetime.datetime(2026, 12, 23, 6, 59, 55)

console_errors = []
mon_errors = []


def attach(page, tag):
    def on_console(m):
        if m.type == 'error':
            console_errors.append((tag, m.text))

    def on_err(e):
        mon_errors.append((tag, str(e)))
    page.on('console', on_console)
    page.on('pageerror', on_err)


def new_ctx(b, w, h, clock_time=None, **kw):
    ctx = b.new_context(viewport={'width': w, 'height': h}, locale='ko-KR', timezone_id='Asia/Seoul', **kw)
    return ctx


with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, args=['--no-sandbox', '--disable-dev-shm-usage'])

    # =================================================================== 1. LANDSCAPE 1280×800
    print('\n=== 1) 가로 1280×800 ===')
    ctx = new_ctx(browser, 1280, 800)
    page = ctx.new_page()
    attach(page, 'landscape')
    page.clock.install(time=T_LANDSCAPE)
    wx = []
    page.on('response', lambda r: wx.append((r.status, r.url)) if 'open-meteo.com' in r.url else None)
    page.goto(URL, wait_until='networkidle')
    page.wait_for_timeout(1800)

    check(page.title().startswith('우리집 가족 대시보드'), '페이지 제목', page.title())
    hm = page.inner_text('#clockHM')
    sec = page.inner_text('#clockSec')
    check(hm == '10:35' and len(sec) == 2 and sec.isdigit(), '상단 실시간 시계 HH:MM + SS (v35 콜론 없음)', hm + ' ' + sec)
    check(page.inner_text('#clockDate') == '2026년 12월 22일 화요일', '날짜·요일', page.inner_text('#clockDate'))
    check(len(wx) >= 1 and wx[-1][0] == 200, 'Open-Meteo 실수신 200', wx[:1])
    wbox = page.inner_text('#weatherBox').replace('\n', ' ')
    check('°' in wbox and '최고' in wbox and '최저' in wbox and '남양주 다산동' in wbox, '날씨 표시(현재·최고·최저·지역)', wbox)
    check(page.inner_text('#calloutText') == '둘째야, 책 읽어주기 할 시간이야!', '실시간 호명 배너 (10:35 둘째 책 읽어주기)', page.inner_text('#calloutText'))

    cols = page.locator('.kidcol')
    check(cols.count() == 2, '아이별 2컬럼', cols.count())
    k1 = page.locator('.kidcol[data-kid="k1"]')
    k2 = page.locator('.kidcol[data-kid="k2"]')
    check('첫째' in k1.locator('.kname').inner_text() and '8세' in k1.locator('.kname').inner_text(), '카드 헤더 첫째 · 8세', k1.locator('.kname').inner_text())
    check('둘째' in k2.locator('.kname').inner_text() and '29개월' in k2.locator('.kname').inner_text(), '카드 헤더 둘째 · 29개월', k2.locator('.kname').inner_text())
    check('0 P' in k1.locator('.kpoints').inner_text().replace('\n', ' '), '⭐ 0 P 포인트 카운터', k1.locator('.kpoints').inner_text().replace('\n', ' '))
    check(k1.locator('[data-kdone]').inner_text() == '0/4 완료', '0/4 완료 진행 배지', k1.locator('[data-kdone]').inner_text())
    check(page.locator('.kdial svg').count() == 2, '원형 하루 동그리 미니 시계 2개', page.locator('.kdial svg').count())
    now_title = k2.locator('[data-nowtitle]').inner_text()
    check(now_title == '책 읽어주기', '지금 해야 할 활동 크게 표시', now_title)
    check(page.locator('.rt').count() == 8, '루틴 행 8개(2명×4)', page.locator('.rt').count())
    need = ['07:30', '기상 및 세수', '10분', '시작', '완료']
    rowtxt = k1.locator('.rt').first.inner_text().replace('\n', ' ')
    check(all(x in rowtxt for x in need), '루틴 행 구성 [시간][루틴명][분][시작][완료]', rowtxt)
    check('지금' in k1.locator('.slist .sl.now').count().__str__() or k1.locator('.slist .sl').count() >= 3, '일정·동선 리스트', k1.locator('.slist').inner_text().replace('\n', ' '))
    check('다음 일정' in page.inner_text('#familyBar') and '수요일 체육복' not in page.inner_text('#familyBar') and page.locator('#familyBar .fb-memo').count() == 0, '하단 가족 바: 중복 메모 제거 · 엄마 다음 일정만', page.inner_text('#familyBar').replace('\n', ' ')[:60])
    check('D-3' in page.inner_text('#familyBar') and '크리스마스' in page.inner_text('#familyBar'), '하단 D-day 카운트다운', page.inner_text('#familyBar').replace('\n', ' ')[-30:])
    check(page.evaluate('document.documentElement.scrollHeight <= innerHeight + 1'), '1280×800 세로 넘침 없음')
    check(page.evaluate("document.fonts.check('16px Pretendard') && document.fonts.check('16px OwnglyphBerry')"), '브랜드 서체 로드(프리텐다드·온글잎 베리려원)')

    # dial needle rotation check
    tr0 = page.locator('.kidcol[data-kid="k1"] [data-needle]').get_attribute('transform')
    page.clock.fast_forward(60000)
    page.wait_for_timeout(300)
    tr1 = page.locator('.kidcol[data-kid="k1"] [data-needle]').get_attribute('transform')
    check(tr0 != tr1, '동그리 시계 바늘 회전(1분 경과)', tr0 + ' → ' + tr1)

    page.screenshot(path=os.path.join(OUT, 'landscape_1280.png'))
    print('  saved landscape_1280.png')

    # =================================================================== 2. 미션 체크 & 별 적립 & 타이머
    print('\n=== 2) 완료 체크 · ⭐ 적립 · 타이머 ===')
    # 현재 10:36 → 다시 10:35 로 두고 싶지만 흐른 시간 그대로 진행 (루틴 대상: 첫째 07:30 기상 및 세수)
    done_btn = k1.locator('.rt').first.locator('.rt-done')
    done_btn.click()
    page.wait_for_timeout(350)
    check('10 P' in k1.locator('.kpoints').inner_text().replace('\n', ' '), '완료 → ⭐ 10 P 적립', k1.locator('.kpoints').inner_text().replace('\n', ' '))
    check(k1.locator('[data-kdone]').inner_text() == '1/4 완료', '완료 → 1/4 완료 즉시 갱신', k1.locator('[data-kdone]').inner_text())
    check('done' in (k1.locator('.rt').first.get_attribute('class') or ''), '완료 행 done 체크 표시')
    check('+10 P' in page.inner_text('#toast'), '완료 축하 토스트', page.inner_text('#toast'))
    page.screenshot(path=os.path.join(OUT, 'mission_checked_1280.png'))
    print('  saved mission_checked_1280.png')
    # 완료 취소 → 포인트 원복
    k1.locator('.rt').first.locator('.rt-done').click()
    page.wait_for_timeout(200)
    check('0 P' in k1.locator('.kpoints').inner_text().replace('\n', ' ') and k1.locator('[data-kdone]').inner_text() == '0/4 완료', '완료 취소 → 포인트/완료 되돌림', k1.locator('.kpoints').inner_text().replace('\n', ' '))
    # 다시 완료 (스크린샷 상태 유지용)
    k1.locator('.rt').first.locator('.rt-done').click()
    page.wait_for_timeout(200)

    # 타이머 시작 (첫째 숙제 30분)
    hw = k1.locator('.rt').nth(1)  # 16:00 숙제
    hw.locator('.rt-start').click()
    page.wait_for_timeout(400)
    cls = hw.get_attribute('class') or ''
    tm0 = hw.locator('.rt-timer').inner_text()
    check('running' in cls and '30:00' in tm0 or tm0.startswith('30:') or tm0.startswith('29:'), '시작 → 실시간 카운트다운 표시', tm0 + ' / ' + cls)
    check('숙제' in k1.locator('[data-nowtitle]').inner_text(), '지금 할 일 → 타이머 루틴으로 전환', k1.locator('[data-nowtitle]').inner_text())
    check('숙제 할 시간이야!' in page.inner_text('#calloutText') and '⏱' in page.inner_text('#calloutText'), '배너에 타이머 표시', page.inner_text('#calloutText'))
    page.clock.fast_forward(5000)
    page.wait_for_timeout(300)
    tm1 = hw.locator('.rt-timer').inner_text()
    check(tm1 != tm0, '카운트다운 감소', tm0 + ' → ' + tm1)
    # 30분 경과 → 종료 차임벨/TTS/배너
    page.clock.fast_forward(30 * 60 * 1000)
    page.wait_for_timeout(500)
    check('timeup' in (hw.get_attribute('class') or ''), '타이머 종료 → 완료 버튼 timeup 펄스', hw.get_attribute('class'))
    check('시간 끝' in page.inner_text('#calloutText') and '숙제' in page.inner_text('#calloutText'), '타이머 종료 배너', page.inner_text('#calloutText'))
    page.screenshot(path=os.path.join(OUT, 'timer_end_1280.png'))
    print('  saved timer_end_1280.png')
    # 완료 누르면 timeup 해제 + 10P
    hw.locator('.rt-done').click()
    page.wait_for_timeout(300)
    check('done' in (hw.get_attribute('class') or '') and 'timeup' not in (hw.get_attribute('class') or ''), '타이머 종료 후 완료 → done', hw.get_attribute('class'))
    check('20 P' in k1.locator('.kpoints').inner_text().replace('\n', ' '), '두 번째 완료 → ⭐ 20 P', k1.locator('.kpoints').inner_text().replace('\n', ' '))
    # 시작 후 그만 (토글)
    rb = k1.locator('.rt').nth(1)
    rb.locator('.rt-start').click()   # 시작
    page.wait_for_timeout(200)
    rb.locator('.rt-start').click()   # 그만
    page.wait_for_timeout(200)
    check('running' not in (rb.get_attribute('class') or ''), '시작 → 그만 토글 해제', rb.get_attribute('class'))

    # =================================================================== 3. 야간 수면 시계
    print('\n=== 3) 야간 수면 시계 ===')
    ctx.close()
    ctx = new_ctx(browser, 1280, 800)
    npage = ctx.new_page()
    attach(npage, 'night')
    npage.clock.install(time=T_NIGHT)
    npage.goto(URL, wait_until='networkidle')
    npage.wait_for_timeout(900)
    check(npage.locator('#nightOverlay').is_visible(), '22:30 → 야간 수면 시계 자동 표시')
    check(npage.inner_text('#nightHM') == '22:30', '야간 큰 시계', npage.inner_text('#nightHM') + npage.inner_text('#nightSec'))
    npage.screenshot(path=os.path.join(OUT, 'night_mode_1280.png'))
    print('  saved night_mode_1280.png')
    npage.click('#nightOverlay')
    npage.wait_for_timeout(250)
    check('peek' in (npage.locator('#nightOverlay').get_attribute('class') or ''), '야간 화면 터치 → 30초 밝아짐(peek)')
    npage.clock.fast_forward(31000)
    npage.wait_for_timeout(400)
    check('peek' not in (npage.locator('#nightOverlay').get_attribute('class') or '') and npage.locator('#nightOverlay').is_visible(), '30초 뒤 다시 어두운 시계로')
    npage.click('#nightOverlay')
    npage.wait_for_timeout(200)
    npage.click('#btnNight')  # 밝게 보기 (override off)
    npage.wait_for_timeout(300)
    check(not npage.locator('#nightOverlay').is_visible(), '수동 토글 [밝게 보기] → 낮 화면')
    npage.click('#btnNight')  # 다시 야간
    npage.wait_for_timeout(200)
    check(npage.locator('#nightOverlay').is_visible(), '수동 토글 [야간 모드] → 다시 어두운 시계')
    ctx.close()

    # 06:59:55 → 07:00 자동 해제
    ctx = new_ctx(browser, 1280, 800)
    dpage = ctx.new_page()
    attach(dpage, 'dawn')
    dpage.clock.install(time=T_PRE_DAWN)
    dpage.goto(URL, wait_until='networkidle')
    dpage.wait_for_timeout(500)
    before = dpage.locator('#nightOverlay').is_visible()
    dpage.clock.fast_forward(8000)
    dpage.wait_for_timeout(400)
    after = dpage.locator('#nightOverlay').is_visible()
    check(before and not after, '06:59:55 → 07:00 야간 모드 자동 종료', str(before) + ' → ' + str(after))
    ctx.close()

    # =================================================================== 4. PORTRAIT 390×844 / 768×1024 / 1024×768
    print('\n=== 4) 세로 390×844 · 768×1024 · 1024×768 ===')
    ctx = new_ctx(browser, 390, 844, device_scale_factor=2, is_mobile=True, has_touch=True)
    ppage = ctx.new_page()
    attach(ppage, 'portrait')
    ppage.clock.install(time=T_LANDSCAPE)
    ppage.goto(URL, wait_until='networkidle')
    ppage.wait_for_timeout(1500)
    check(ppage.locator('#kidTabs button').count() == 4 and '엄마' in ppage.locator('#kidTabs').inner_text(), '세로: 아이 탭 4개(첫째/둘째/엄마/가족)', ppage.locator('#kidTabs').inner_text().replace('\n', ' '))
    check(ppage.locator('.kidcol.active').count() == 1 and ppage.locator('.kidcol.active').get_attribute('data-kid') == 'k1', '세로: 첫째 탭 활성')
    check(ppage.locator('#btnSound').is_visible() and ppage.locator('#btnSettings').is_visible(), '세로: 헤더 소리/설정 버튼')
    check(ppage.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), '390: 가로 넘침 없음')
    ppage.screenshot(path=os.path.join(OUT, 'portrait_390.png'))
    print('  saved portrait_390.png')
    ppage.click('#kidTabs button[data-tab="k2"]')
    ppage.wait_for_timeout(300)
    check(ppage.locator('.kidcol.active').get_attribute('data-kid') == 'k2', '세로: 둘째 탭 전환')
    ppage.screenshot(path=os.path.join(OUT, 'portrait_390_kid2.png'))
    ppage.click('#kidTabs button[data-tab="family"]')
    ppage.wait_for_timeout(300)
    check(ppage.locator('#familyPanel').is_visible() and '수요일 체육복' in ppage.inner_text('#familyPanel') and 'D-3' in ppage.inner_text('#familyPanel'), '세로: 가족 탭(메모·D-day)', ppage.inner_text('#familyPanel').replace('\n', ' ')[:80])
    ppage.screenshot(path=os.path.join(OUT, 'portrait_390_family.png'))
    ppage.click('#kidTabs button[data-tab="k1"]')
    ppage.wait_for_timeout(200)
    check(ppage.locator('#board').is_visible(), '세로: 아이 탭으로 복귀')
    # portrait settings modal usable
    ppage.click('#btnSettings')
    ppage.wait_for_timeout(400)
    check(ppage.locator('#settingsModal').is_visible() and ppage.locator('#settingsModal .modal-card').bounding_box()['width'] >= 380, '세로: 부모 설정 모달 표시')
    ppage.screenshot(path=os.path.join(OUT, 'portrait_390_settings.png'))
    ppage.click('#settingsClose')
    ctx.close()

    # 768×1024 portrait tablet
    ctx = new_ctx(browser, 768, 1024)
    tpage = ctx.new_page()
    attach(tpage, 'portrait768')
    tpage.clock.install(time=T_LANDSCAPE)
    tpage.goto(URL, wait_until='networkidle')
    tpage.wait_for_timeout(1200)
    check(tpage.locator('#kidTabs').is_visible() and tpage.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), '768×1024 세로 태블릿 OK')
    tpage.screenshot(path=os.path.join(OUT, 'portrait_768.png'))
    ctx.close()

    # 1024×768 landscape
    ctx = new_ctx(browser, 1024, 768)
    lpage = ctx.new_page()
    attach(lpage, 'land1024')
    lpage.clock.install(time=T_LANDSCAPE)
    lpage.goto(URL, wait_until='networkidle')
    lpage.wait_for_timeout(1200)
    check(lpage.locator('.kidcol').count() == 2 and lpage.locator('.kidcol').nth(0).is_visible() and lpage.locator('.kidcol').nth(1).is_visible(), '1024×768 가로 2컬럼 표시')
    check(lpage.evaluate('document.documentElement.scrollHeight <= innerHeight + 1'), '1024×768 세로 넘침 없음')
    lpage.screenshot(path=os.path.join(OUT, 'landscape_1024.png'))
    ctx.close()

    # =================================================================== 5. 공유 코드 · 링크 · QR · JSON
    print('\n=== 5) 공유 코드 · 링크(URL 해시) · QR · JSON ===')
    ctxA = new_ctx(browser, 1280, 800)
    pa = ctxA.new_page()
    attach(pa, 'devA')
    pa.on('dialog', lambda d: d.accept())
    pa.clock.install(time=T_LANDSCAPE)
    pa.goto(URL, wait_until='networkidle')
    pa.wait_for_timeout(900)
    # A 기기에서 내용 수정: 첫째 루틴 제목 하나 바꾸고 완료 1개
    pa.click('#btnSettings')
    pa.wait_for_timeout(300)
    pa.locator('input[data-pi="title"][data-pid="k1r2"]').fill('수학 숙제')
    pa.locator('input[data-pi="title"][data-pid="k1r2"]').dispatch_event('change')
    pa.wait_for_timeout(200)
    pa.click('#settingsClose')
    pa.wait_for_timeout(200)
    pa.locator('.kidcol[data-kid="k1"] .rt').nth(1).locator('.rt-done').click()
    pa.wait_for_timeout(250)
    check('수학 숙제' in pa.inner_text('#board') and '10 P' in pa.locator('.kidcol[data-kid="k1"] .kpoints').inner_text().replace('\n', ' '), 'A 기기 수정(루틴명·완료 10P)')
    pa.click('#btnSettings')
    pa.click('#settingsTabs button[data-stab="sync"]')
    pa.wait_for_timeout(300)
    pa.click('[data-share-copy]')
    pa.wait_for_timeout(600)
    code = pa.input_value('#shareCodeOut')
    check(code.startswith('FD1.') and len(code) < 2800, '공유 코드 생성', code[:24] + '… (' + str(len(code)) + '자)')
    pa.click('[data-share-qr]')
    pa.wait_for_timeout(600)
    qr_px = pa.evaluate("(() => { const c = document.querySelector('#qrCanvas'); if (!c || c.style.display === 'none') return -1; const d = c.getContext('2d').getImageData(0,0,c.width,c.height).data; let dark=0; for (let i=0;i<d.length;i+=4) if (d[i] < 100) dark++; return dark; })()")
    check(qr_px > 500, 'QR 코드 캔버스 렌더', 'dark px=' + str(qr_px))
    check(pa.locator('#qrBox').is_visible(), 'QR 박스 표시')
    pa.screenshot(path=os.path.join(OUT, 'settings_sync_1280.png'))
    print('  saved settings_sync_1280.png')
    pa.click('[data-share-link]')
    pa.wait_for_timeout(500)
    link = pa.input_value('#shareCodeOut')
    check(link.startswith(URL) and '#s=FD1.' in link, '공유 링크(URL 해시) 생성', link[:60] + '…')
    with pa.expect_download() as dl_info:
        pa.click('[data-share-file]')
    dl = dl_info.value
    dlpath = os.path.join(OUT, 'family-dashboard-backup-test.json')
    dl.save_as(dlpath)
    saved = json.load(open(dlpath, encoding='utf-8'))
    check(dl.suggested_filename.startswith('family-dashboard-') and saved['kids'][0]['r'][1][1] == '수학 숙제' and saved['kids'][0]['p'] == 10, 'JSON 파일 저장', dl.suggested_filename)

    # B 기기: 링크 열기 → 불러오기 시트 → 적용
    ctxB = new_ctx(browser, 390, 844, device_scale_factor=2, is_mobile=True, has_touch=True)
    pb = ctxB.new_page()
    attach(pb, 'devB')
    pb.clock.install(time=T_LANDSCAPE)
    pb.goto(link, wait_until='networkidle')
    pb.wait_for_timeout(1200)
    check(pb.locator('#importSheet').is_visible(), 'B 기기: 링크(#s=) 열면 불러오기 확인 시트')
    pv = pb.inner_text('#importPreview')
    check('첫째' in pv and '루틴' in pv, 'B 기기: 불러오기 미리보기', pv)
    pb.screenshot(path=os.path.join(OUT, 'portrait_import_sheet.png'))
    pb.click('#importApply')
    pb.wait_for_timeout(600)
    check('수학 숙제' in pb.inner_text('#board') and '10 P' in pb.locator('.kidcol.active .kpoints').inner_text().replace('\n', ' ') and pb.locator('#importSheet').is_hidden(), 'B 기기: 링크로 설정 이전 완료 (수학 숙제·10 P)')
    check('#s=' not in pb.url, '적용 후 주소에서 코드 제거', pb.url)
    # B 기기에서 코드 붙여넣기로 다시 불러오기 (JSON 파일)
    pb.click('#btnSettings'); pb.click('#settingsTabs button[data-stab="sync"]'); pb.wait_for_timeout(200)
    pb.set_input_files('#importFileInput', dlpath)
    pb.wait_for_timeout(600)
    check('수학 숙제' in pb.inner_text('#board'), 'JSON 파일 불러오기(파일 선택)')
    ctxA.close(); ctxB.close()

    # =================================================================== 6. 실시간 자동 동기화 (로컬 모의 Firebase REST)
    print('\n=== 6) 실시간 자동 동기화 (로컬 모의 Firebase REST · rooms/{room}/state.json) ===')
    ctxC = new_ctx(browser, 1280, 800)
    pc = ctxC.new_page()
    attach(pc, 'cloud')

    def _fb_route(route):
        # 앱이 실제 Firebase 주소로 보내는 요청을 로컬 모의 서버(CLOUD_URL)로 그대로 전달 (실서버에 쓰지 않음)
        rq = route.request
        if rq.method == 'OPTIONS':
            route.fulfill(status=204, headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS', 'Access-Control-Allow-Headers': 'content-type'})
            return
        path = rq.url.split('firebasedatabase.app', 1)[1]
        if rq.method == 'PUT':
            body = (rq.post_data or '{}').encode('utf-8')
            try:
                r2 = urllib.request.Request(CLOUD_URL + path, data=body, method='PUT', headers={'Content-Type': 'application/json'})
                urllib.request.urlopen(r2, timeout=10).read()
            except Exception:
                pass
            route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=body.decode('utf-8'))
        else:
            try:
                r3 = urllib.request.urlopen(CLOUD_URL + path, timeout=10)
                txt = r3.read().decode('utf-8')
                code = r3.status
            except Exception:
                txt, code = 'null', 200
            route.fulfill(status=code, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=txt)

    pc.route(re.compile(r'firebasedatabase\.app'), _fb_route)
    pc.goto(URL, wait_until='networkidle')
    pc.wait_for_timeout(700)
    ROOM16 = 'testroom12345678'
    pc.evaluate("""(room) => {
      localStorage.setItem('fd_sync_room_v1', room);
      localStorage.setItem('fd_device_v1', 'dev-A');
      const s = JSON.parse(localStorage.getItem('fd_state_v1'));
      s.meta.deviceId = 'dev-A';
      localStorage.setItem('fd_state_v1', JSON.stringify(s));
    }""", ROOM16)
    CS.store = None
    CS.puts.clear()
    pc.reload(wait_until='networkidle')
    pc.wait_for_timeout(1600)
    check(CS.store is not None and CS.store.get('v') == 2 and CS.store.get('by') == 'dev-A' and CS.store['data']['kids'][0]['name'] == '첫째', '첫 연결(원격 비어 있음) → 로컬 상태를 PUT 업로드 (v/rev/by/data)', str(CS.store.get('by')) if CS.store else 'None')
    check(isinstance(CS.store.get('rev'), int) and CS.store['rev'] > 0 and 'cloud' not in CS.store.get('data', {}), 'rev = ms 타임스탬프 · data 에 예전 cloud 설정 없음', CS.store.get('rev'))
    badge = pc.inner_text('#syncBadge').replace('\n', ' ')
    check('동기화됨' in badge, '상단 동기화 상태 배지 (☁️ 동기화됨 HH:MM)', badge)
    pc.click('#btnSettings')
    pc.click('#settingsTabs button[data-stab="sync"]')
    pc.wait_for_timeout(500)
    cs_txt = pc.inner_text('#syncStatus')
    check('연결됨' in cs_txt and ROOM16[:6] in cs_txt, '동기화 패널 연결 상태 표시', cs_txt)
    check(pc.input_value('#syncRoomInput') == ROOM16, '방 코드 입력칸에 저장된 방 코드')
    # 외부(다른 기기 B)에서 더 새로운 상태를 PUT → 탭 복귀(visibilitychange) 즉시 확인
    remote = json.loads(json.dumps(CS.store))
    remote['data']['kids'][0]['name'] = '첫째(원격)'
    remote['data']['kids'][0]['points'] = 30
    remote['rev'] = remote['rev'] + 60000
    remote['by'] = 'dev-B'
    req = urllib.request.Request(CLOUD_URL + '/rooms/' + ROOM16 + '/state.json', data=json.dumps(remote).encode('utf-8'), method='PUT', headers={'Content-Type': 'application/json'})
    urllib.request.urlopen(req).read()
    pc.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    pc.wait_for_timeout(1100)
    name_now = pc.locator('.kidcol').nth(0).locator('.kname').inner_text()
    check('첫째(원격)' in name_now and '30' in pc.locator('.kidcol').nth(0).locator('.kpoints').inner_text().replace('\n', ' '), '다른 기기 변경 → 자동 반영 (rev 높고 by 다른 기기일 때만)', name_now)
    check('받았어요' in pc.inner_text('#toast'), '실시간 수신 토스트', pc.inner_text('#toast'))
    # 이 기기에서 완료 → 0.8초 디바운스 PUT → 클라우드 저장 확인 (by=dev-A · rev 증가)
    pc.click('#settingsClose')
    pc.wait_for_timeout(200)
    before_puts = len(CS.puts)
    prev_rev = CS.store['rev']
    pc.locator('.kidcol').nth(0).locator('.rt').nth(0).locator('.rt-done').click()
    pc.wait_for_timeout(1900)
    check(len(CS.puts) > before_puts and CS.store['data']['kids'][0]['points'] == 40 and CS.store['by'] == 'dev-A' and CS.store['rev'] > prev_rev, '이 기기 변경 → 자동 저장 (PUT · 0.8초 디바운스)', 'p=' + str(CS.store['data']['kids'][0]['points']) + ' puts=' + str(len(CS.puts)))
    # 에코 방지: 자기 PUT 뒤 다시 확인해도 그대로 (updatedAt 변화 없음)
    rev_before = pc.evaluate("JSON.parse(localStorage.getItem('fd_state_v1')).meta.updatedAt")
    pc.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    pc.wait_for_timeout(900)
    rev_after = pc.evaluate("JSON.parse(localStorage.getItem('fd_state_v1')).meta.updatedAt")
    check(rev_before == rev_after and '첫째(원격)' in pc.locator('.kidcol').nth(0).locator('.kname').inner_text(), '에코 방지 (내가 올린 내용은 다시 덮어쓰지 않음)', str(rev_before) + ' → ' + str(rev_after))
    # 연결 해제
    pc.click('#btnSettings'); pc.click('#settingsTabs button[data-stab="sync"]'); pc.wait_for_timeout(300)
    pc.click('[data-sync-disconnect]')
    pc.wait_for_timeout(500)
    check('꺼짐' in pc.inner_text('#syncStatus') and pc.locator('#syncBadge').is_hidden(), '동기화 연결 해제', pc.inner_text('#syncStatus'))
    puts_after_off = len(CS.puts)
    pc.click('#settingsClose'); pc.wait_for_timeout(200)
    pc.locator('.kidcol').nth(0).locator('.rt').nth(1).locator('.rt-done').click()
    pc.wait_for_timeout(2000)
    check(len(CS.puts) == puts_after_off, '해제 뒤에는 업로드 안 함', str(len(CS.puts)))
    ctxC.close()

    # =================================================================== 7. 4명 확장 + 설정 편집
    print('\n=== 7) 설정 편집(아이 추가·색상·루틴) ===')
    ctxD = new_ctx(browser, 1280, 800)
    pd = ctxD.new_page()
    attach(pd, 'settings')
    pd.on('dialog', lambda d: d.accept())
    pd.clock.install(time=T_LANDSCAPE)
    pd.goto(URL, wait_until='networkidle')
    pd.wait_for_timeout(800)
    pd.click('#btnSettings'); pd.wait_for_timeout(300)
    pd.click('[data-add-kid]'); pd.wait_for_timeout(300)
    pd.click('[data-add-kid]'); pd.wait_for_timeout(300)
    check(pd.locator('.kidcol').count() == 4, '아이 추가 → 최대 4명', pd.locator('.kidcol').count())
    check('최대 4명' in pd.inner_text('#settingsBody') or pd.locator('[data-add-kid]').count() == 0, '4명에서 추가 버튼 숨김')
    pd.click('#settingsClose'); pd.wait_for_timeout(200)
    check(pd.locator('#board').get_attribute('data-nk') == '4', '보드 data-nk=4')
    pd.screenshot(path=os.path.join(OUT, 'landscape_4kids_1280.png'))
    pd.click('#btnSettings'); pd.wait_for_timeout(200)
    pd.click('[data-sel-kid="k1"]'); pd.wait_for_timeout(200)
    # 루틴 추가/삭제
    pd.click('[data-add-routine="day"]'); pd.wait_for_timeout(250)
    # 같은 시간·제목 중복 등록은 막히므로(중복 방지) 첫 추가 루틴의 이름을 바꾼 뒤 하나 더 추가
    pd.locator('.plan-ed[data-sec="day"] input[data-pi="title"]').last.fill('새 루틴 둘'); pd.locator('.plan-ed[data-sec="day"] input[data-pi="title"]').last.dispatch_event('change'); pd.wait_for_timeout(250)
    pd.click('[data-add-routine="day"]'); pd.wait_for_timeout(250)
    n_after_add = pd.locator('.kidcol[data-kid="k1"] .rt').count()
    check(n_after_add == 6, '루틴 추가', n_after_add)
    pd.locator('[data-del-routine]').last.click(); pd.wait_for_timeout(250)
    check(pd.locator('.kidcol[data-kid="k1"] .rt').count() == 5, '루틴 삭제', pd.locator('.kidcol[data-kid="k1"] .rt').count())
    # 색상 변경
    pd.click('[data-set-color="lilac"]'); pd.wait_for_timeout(200)
    check('#C5B9E4' in (pd.locator('.kidcol[data-kid="k1"]').get_attribute('style') or ''), '카드 색상 변경', pd.locator('.kidcol[data-kid="k1"]').get_attribute('style')[:40])
    # 가족 탭: D-day 추가, 메모 변경
    pd.click('#settingsTabs button[data-stab="family"]'); pd.wait_for_timeout(200)
    pd.click('[data-add-dday]'); pd.wait_for_timeout(200)
    pd.locator('textarea[data-ff="memo"]').fill('이번 주 준비물: 체육복')
    pd.locator('textarea[data-ff="memo"]').dispatch_event('change')
    pd.wait_for_timeout(250)
    check('체육복' not in pd.inner_text('#familyBar') and pd.locator('.dday').count() == 2 and '새 기념일' in pd.inner_text('#familyBar'), '가족 메모는 하단 바에서 빠지고 D-day 편집만 반영', pd.inner_text('#familyBar').replace('\n', ' ')[:50])
    # 화면·소리 탭
    pd.click('#settingsTabs button[data-stab="display"]'); pd.wait_for_timeout(300)
    ws = pd.inner_text('#wakeStatus'); check(any(k in ws for k in ['작동 중', '대기 중', '지원하지 않아요', '거절됐어요']), 'Wake Lock 상태 표시', ws)
    check('아이패드' in pd.inner_text('#settingsBody') and '갤럭시탭' in pd.inner_text('#settingsBody'), '화면 꺼짐 방지 팁(아이패드·갤럭시탭) 노출')
    pd.screenshot(path=os.path.join(OUT, 'settings_display_1280.png'))
    # 소리 토글
    pd.click('#settingsClose'); pd.wait_for_timeout(150)
    pd.click('#btnSound'); pd.wait_for_timeout(150)
    check(pd.locator('#btnSound').get_attribute('aria-pressed') == 'false', '소리 원탭 끄기', pd.inner_text('#btnSound'))
    pd.click('#btnSound'); pd.wait_for_timeout(150)
    check(pd.locator('#btnSound').get_attribute('aria-pressed') == 'true', '소리 원탭 켜기', pd.inner_text('#btnSound'))
    ctxD.close()

    browser.close()

app_server.shutdown()
cloud_server.shutdown()

# ---------------------------------------------------------------- summary
print('\n=== 콘솔 에러 ===')
print('console errors:', len(console_errors), console_errors[:10])
print('page errors:', len(mon_errors), mon_errors[:10])
check(len(console_errors) == 0 and len(mon_errors) == 0, '콘솔 에러 0건 (console.error + pageerror)', str(console_errors[:3]) + str(mon_errors[:3]))

passed = sum(1 for r in RESULTS if r[0])
failed = [r for r in RESULTS if not r[0]]
print('\n================ RESULT: %d/%d PASS ================' % (passed, len(RESULTS)))
for ok, label, extra in failed:
    print('  FAIL:', label, '→', extra)

with open(os.path.join(OUT, 'verify_report.txt'), 'w', encoding='utf-8') as f:
    f.write('우리집 가족 대시보드 검증 결과 (Playwright %s)\n' % '1.65')
    f.write('통과 %d / %d\n\n' % (passed, len(RESULTS)))
    for ok, label, extra in RESULTS:
        f.write(('PASS  ' if ok else 'FAIL  ') + label + (('  → ' + str(extra)) if extra else '') + '\n')
    f.write('\nconsole errors: %d\npage errors: %d\n' % (len(console_errors), len(mon_errors)))

sys.exit(0 if not failed else 1)
