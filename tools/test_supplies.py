# -*- coding: utf-8 -*-
"""우리집 가족 대시보드 · 🎒 요일별 준비물 표 검증 스크립트
실행:
  LD_LIBRARY_PATH=/workspace/.chromedeps/usr/lib/x86_64-linux-gnu python3 work/family-tablet-dashboard/tools/test_supplies.py
검증 항목:
  1) 가로 1280×800: 표가 아이들 보드 최상단(아이 카드 위) · 6줄(첫째/둘째 × 복장·준비물·행사·메모) ·
     월~금 헤더·오늘(화) 열 강조·아이 이름 rowspan=3·행 높이 26~28px·카드(동그리 시계+루틴+일정) 잘림 없음
  2) 인라인 편집(Enter 저장 · 바깥 클릭 저장 · 다른 칸 클릭 시 연속 편집 · Esc 취소) · 줄 이름 변경 ·
     새로고침 유지 · ＋ 줄 추가/✕ 삭제 · ▾ 접기/펼치기 유지
  3) ⚙️ 부모 설정: 줄 이름·요일 내용 편집, ＋ 준비물 줄 추가/삭제, 3·4번째 아이 기본 3줄 자동 생성·삭제 정리
  4) 공유 코드 · 링크(URL 해시) · QR · JSON 파일 · (예전 sp 없는 JSON 가져오기 폴백) · 실시간 동기화(sp 포함)
  5) 세로 390×844: 컴팩트 렌더 · 표만 가로 스크롤 · 아이/구분 열 sticky · 오늘 열 강조 · 탭 전환(가족=표시, 엄마=숨김) ·
     셀 탭 인라인 편집 · 스크린샷 supplies_390.png
  6) 주말(토): 오늘 열 강조 없음 · '주말' 안내
  7) 기존 저장분(supplies 없음) → 기본 샘플 6줄 안전 마이그레이션
  8) 개인정보 grep 0건 · 기본 샘플 범용 문구 · sw.js 캐시 v4 · 콘솔 에러 0건
"""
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


# ---------------------------------------------------------------- mock Firebase (REST) — sp 포함 확인용
class CloudState:
    def __init__(self):
        self.store = None
        self.clients = []
        self.lock = threading.Lock()
        self.puts = []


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
        self.rfile.read(n)
        self._json(200, {'idToken': 'mock-token', 'expiresIn': '3600', 'localId': 'mock-anon', 'refreshToken': 'r'})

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

T_DAY = datetime.datetime(2026, 12, 22, 10, 35, 20)   # 화요일
T_SAT = datetime.datetime(2026, 12, 26, 10, 0, 0)     # 토요일

console_errors = []
page_errors = []


def attach(page, tag):
    page.on('console', lambda m: console_errors.append((tag, m.text)) if m.type == 'error' else None)
    page.on('pageerror', lambda e: page_errors.append((tag, str(e))))
    page.on('dialog', lambda d: d.accept())


def new_page(b, w=1280, h=800, clock=T_DAY, mobile=False):
    kw = dict(viewport={'width': w, 'height': h}, locale='ko-KR', timezone_id='Asia/Seoul')
    if mobile:
        kw.update(device_scale_factor=2, is_mobile=True, has_touch=True)
    ctx = b.new_context(**kw)
    pg = ctx.new_page()
    if clock:
        pg.clock.install(time=clock)
    return ctx, pg


def state_of(pg):
    return pg.evaluate("JSON.parse(localStorage.getItem('fd_state_v1'))")


with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, args=['--no-sandbox', '--disable-dev-shm-usage'])

    # =================================================================== 1. 가로 1280×800
    print('\n=== 1) 가로 1280×800 · 표 위치/구조/오늘 강조 ===')
    ctxA, A = new_page(browser)
    attach(A, 'landscape')
    A.goto(URL, wait_until='networkidle')
    A.wait_for_timeout(1000)

    check(A.locator('#suppliesPanel').is_visible(), '준비물 표 표시')
    check(A.inner_text('.sup-title') == '🎒 하루일정&준비물', '헤더 제목(하루일정&준비물)', A.inner_text('.sup-title'))
    check(A.inner_text('.sup-title') == '🎒 하루일정&준비물' and A.locator('.sup-hint').count() == 0, '헤더 제목(잔글씨 안내 제거)', A.locator('.sup-hint').count())
    check('접기' in A.inner_text('[data-sup-toggle]') and A.get_attribute('[data-sup-toggle]', 'aria-expanded') == 'true', '▾ 접기 토글(펼침 상태)', A.inner_text('[data-sup-toggle]'))

    box = A.evaluate("""() => {
      const r = e => { const b = e.getBoundingClientRect(); return {top: b.top, bottom: b.bottom, h: b.height, left: b.left}; };
      const sup = document.querySelector('#suppliesPanel'), board = document.querySelector('#board');
      const col = document.querySelector('.kidcol');
      return {sup: r(sup), board: r(board), col: r(col)};
    }""")
    check(box['sup']['bottom'] <= box['board']['top'] + 1 and box['sup']['bottom'] <= box['col']['top'] + 1, '표가 아이 카드 위(아이들 보드 최상단)', 'sup.bottom=%.0f board.top=%.0f' % (box['sup']['bottom'], box['board']['top']))
    check(box['sup']['h'] <= 215, '표 전체 높이 슬림(≤215px)', '%.0fpx' % box['sup']['h'])

    days = [A.locator('.sup-dayh').nth(i).inner_text() for i in range(7)]
    check(days == ['월', '화', '수', '목', '금', '토', '일'], '가로 헤더 월~일 7일', days)
    th_today = A.locator('.sup-dayh.today')
    check(th_today.count() == 1 and th_today.inner_text() == '화', '오늘(화) 요일 헤더만 강조', th_today.inner_text() if th_today.count() else '-')

    check(A.locator('.sup-row').count() == 6, '기본 6줄 (아이 2명 × 3줄)', A.locator('.sup-row').count())
    for kid, name in [('k1', '첫째'), ('k2', '둘째')]:
        labels = [A.locator('.sup-row[data-kid="%s"] .sup-badge' % kid).nth(i).inner_text() for i in range(3)]
        check(labels == ['복장', '준비물', '행사·메모'], '%s 3줄 라벨 복장·준비물·행사·메모' % name, labels)
        kid_cell = A.locator('.sup-kid[data-kid="%s"]' % kid)
        check(kid_cell.count() == 1 and kid_cell.get_attribute('rowspan') == '3' and name in kid_cell.inner_text(), '%s 이름 셀 rowspan=3' % name, kid_cell.get_attribute('rowspan'))
    check(A.locator('.sup-cell.today').count() == 6, '오늘(화) 열 셀 6개 강조', A.locator('.sup-cell.today').count())
    check(A.locator('.sup-cell.today').first.get_attribute('data-day') == 'tue', '오늘 강조 열 = data-day=tue')

    def cell(kid, row, day):
        return A.locator('.sup-row[data-kid="%s"]' % kid).nth(row).locator('.sup-cell[data-day="%s"]' % day).inner_text().strip()

    samples = [
        ('k1 복장 월', cell('k1', 0, 'mon'), '단정복'),
        ('k1 복장 수', cell('k1', 0, 'wed'), '체육복'),
        ('k1 복장 금', cell('k1', 0, 'fri'), '자유복'),
        ('k1 준비물 월', cell('k1', 1, 'mon'), '실내화·물통'),
        ('k1 준비물 수', cell('k1', 1, 'wed'), '줄넘기'),
        ('k1 준비물 금', cell('k1', 1, 'fri'), '도서관 책'),
        ('k1 행사·메모 목', cell('k1', 2, 'thu'), '방과후 공개수업'),
        ('k2 복장 월', cell('k2', 0, 'mon'), '활동복'),
        ('k2 복장 목', cell('k2', 0, 'thu'), '여벌옷 확인'),
        ('k2 준비물 월', cell('k2', 1, 'mon'), '낮잠이불'),
        ('k2 준비물 금', cell('k2', 1, 'fri'), '낮잠이불 챙기기'),
        ('k2 행사·메모 금', cell('k2', 2, 'fri'), '생일파티'),
    ]
    check(all(got == want for _, got, want in samples), '기본 샘플 값 12칸 일치', str([(n, g) for n, g, w in samples if g != w]))

    row_h = A.evaluate("Math.round(document.querySelector('.sup-row').getBoundingClientRect().height)")
    fs = A.evaluate("parseFloat(getComputedStyle(document.querySelector('.sup-cell')).fontSize)")
    check(24 <= row_h <= 30 and fs <= 12.5, '행 높이 26~28px대·폰트 12px대', 'row=%dpx font=%.1fpx' % (row_h, fs))
    tones = A.evaluate("""() => ['복장','준비물','행사·메모'].map((t,i) => getComputedStyle(document.querySelectorAll('.sup-row[data-kid="k1"] .sup-badge')[i]).backgroundColor)""")
    check(len(set(tones)) == 3, '복장·준비물·행사·메모 파스텔 배지 색 구분', tones)

    fitA = A.evaluate("""() => {
      const kl = document.querySelector('.kidcol .klists');
      const rts = [...document.querySelector('.kidcol').querySelectorAll('.rt')];
      const last = rts[rts.length - 1].getBoundingClientRect();
      const kb = kl.getBoundingClientRect();
      return {kh: kl.clientHeight, sh: kl.scrollHeight, lastBottom: last.bottom, klBottom: kb.bottom,
              docH: document.documentElement.scrollHeight, innerH: innerHeight,
              dial: (()=>{const d=document.querySelector('.kidcol .kdial').getBoundingClientRect(); return d.top >= 0 && d.bottom <= innerHeight && d.height > 80;})()};
    }""")
    check(fitA['docH'] <= fitA['innerH'] + 1, '1280×800 문서 넘침 없음', '%d/%d' % (fitA['docH'], fitA['innerH']))
    check(fitA['sh'] <= fitA['kh'] + 2, '아이 카드 목록 잘림 없음(루틴 4개+일정 스크롤 불필요)', 'client=%d scroll=%d' % (fitA['kh'], fitA['sh']))
    check(fitA['lastBottom'] <= fitA['klBottom'] + 1 and fitA['dial'], '동그리 시계·루틴 4개·일정 모두 화면 안', 'last rt bottom=%.0f kl bottom=%.0f' % (fitA['lastBottom'], fitA['klBottom']))

    A.screenshot(path=os.path.join(OUT, 'supplies_1280.png'))
    print('  saved supplies_1280.png')

    # =================================================================== 2. 인라인 편집 · 줄 추가/삭제 · 접기
    print('\n=== 2) 인라인 편집 · 줄 이름 · ＋줄/✕ · 접기 ===')
    c_k1_tue = A.locator('.sup-row[data-kid="k1"]').nth(0).locator('.sup-cell[data-day="tue"]')
    c_k1_tue.click()
    A.wait_for_timeout(150)
    check(A.locator('.sup-input').count() == 1 and A.evaluate("document.activeElement && document.activeElement.className.indexOf('sup-input') >= 0"), '셀 클릭 → 인라인 입력창 포커스')
    A.locator('.sup-input').fill('줄넘기')
    A.keyboard.press('Enter')
    A.wait_for_timeout(150)
    check(cell('k1', 0, 'tue') == '줄넘기' and state_of(A)['supplies']['k1'][0]['tue'] == '줄넘기', 'Enter 저장 → 셀·저장소 반영', state_of(A)['supplies']['k1'][0]['tue'])

    c_k2_tue = A.locator('.sup-row[data-kid="k2"]').nth(0).locator('.sup-cell[data-day="tue"]')
    c_k2_tue.click()
    A.wait_for_timeout(150)
    A.locator('.sup-input').fill('체육복')
    A.locator('.sup-title').click()
    A.wait_for_timeout(150)
    check(cell('k2', 0, 'tue') == '체육복' and A.locator('.sup-input').count() == 0, '바깥 클릭(blur) 저장', cell('k2', 0, 'tue'))

    # 다른 칸 클릭 → 첫 칸 저장 + 새 칸 편집창 열림
    A.locator('.sup-row[data-kid="k1"]').nth(1).locator('.sup-cell[data-day="tue"]').click()
    A.wait_for_timeout(120)
    A.locator('.sup-input').fill('물병')
    A.locator('.sup-row[data-kid="k1"]').nth(2).locator('.sup-cell[data-day="tue"]').click()
    A.wait_for_timeout(200)
    check(cell('k1', 1, 'tue') == '물병' and A.locator('.sup-row[data-kid="k1"]').nth(2).locator('.sup-input').count() == 1, '편집 중 다른 칸 클릭 → 먼저 저장 후 새 칸 편집', cell('k1', 1, 'tue'))
    A.locator('.sup-input').fill('취소될값')
    A.keyboard.press('Escape')
    A.wait_for_timeout(150)
    check(cell('k1', 2, 'tue') == '' and A.locator('.sup-input').count() == 0, 'Esc → 편집 취소(저장 안 함)', repr(cell('k1', 2, 'tue')))

    # 줄 이름 변경
    A.locator('.sup-row[data-kid="k1"]').nth(2).locator('.sup-badge').click()
    A.wait_for_timeout(150)
    check(A.locator('.sup-input-lab').count() == 1 and A.locator('.sup-input-lab').input_value() == '행사·메모', '줄 배지 클릭 → 줄 이름 입력창', A.locator('.sup-input-lab').input_value() if A.locator('.sup-input-lab').count() else '-')
    A.locator('.sup-input-lab').fill('특별메모')
    A.keyboard.press('Enter')
    A.wait_for_timeout(150)
    check(A.locator('.sup-row[data-kid="k1"]').nth(2).locator('.sup-badge').inner_text() == '특별메모' and state_of(A)['supplies']['k1'][2]['label'] == '특별메모', '줄 이름 변경 저장', state_of(A)['supplies']['k1'][2]['label'])

    A.reload(wait_until='networkidle')
    A.wait_for_timeout(800)
    check(cell('k1', 0, 'tue') == '줄넘기' and cell('k2', 0, 'tue') == '체육복' and cell('k1', 1, 'tue') == '물병' and A.locator('.sup-row[data-kid="k1"]').nth(2).locator('.sup-badge').inner_text() == '특별메모', '새로고침 후 편집·라벨 유지')

    # ＋ 줄 추가 / ✕ 삭제는 ⚙️ 설정 > 준비물에서 (메인 보드는 셀 클릭 수정 전용)
    check(A.locator('.sup-x').count() == 0 and A.locator('.sup-addrow').count() == 0 and A.locator('[data-sup-add-kid]').count() == 0, '메인 보드에서 ✕·＋줄 버튼 제거', '')
    A.click('#btnSettings')
    A.wait_for_timeout(300)
    A.click('[data-sel-kid="k2"]')
    A.wait_for_timeout(250)
    A.click('[data-add-srow]')
    A.wait_for_timeout(250)
    A.click('#settingsClose')
    A.wait_for_timeout(250)
    check(A.locator('.sup-row').count() == 7 and A.locator('.sup-kid[data-kid="k2"]').get_attribute('rowspan') == '4', '설정 ＋줄 → 둘째 4줄 · rowspan=4', 'rows=%d rowspan=%s' % (A.locator('.sup-row').count(), A.locator('.sup-kid[data-kid="k2"]').get_attribute('rowspan')))
    new_row = A.locator('.sup-row[data-kid="k2"]').nth(3)
    check(new_row.locator('.sup-badge').inner_text() == '메모', '새 줄 기본 라벨 = 메모', new_row.locator('.sup-badge').inner_text())
    new_row.locator('.sup-cell[data-day="wed"]').click()
    A.wait_for_timeout(120)
    A.locator('.sup-input').fill('특별 준비물')
    A.keyboard.press('Enter')
    A.wait_for_timeout(150)
    check(cell('k2', 3, 'wed') == '특별 준비물' and len(state_of(A)['supplies']['k2']) == 4, '새 줄 칸 입력 저장', cell('k2', 3, 'wed'))
    # ✕ 삭제 (내용 있는 줄 → confirm 자동 수락)
    A.click('#btnSettings')
    A.wait_for_timeout(300)
    A.click('[data-sel-kid="k2"]')
    A.wait_for_timeout(250)
    A.locator('#settingsSupplies .sup-ed').nth(3).locator('.ed-del').click()
    A.wait_for_timeout(300)
    A.click('#settingsClose')
    A.wait_for_timeout(250)
    check(A.locator('.sup-row').count() == 6 and A.locator('.sup-kid[data-kid="k2"]').get_attribute('rowspan') == '3' and len(state_of(A)['supplies']['k2']) == 3, '설정에서 줄 삭제 → 6줄 복귀', A.locator('.sup-row').count())

    # ▾ 접기 / 유지 / 펼치기
    A.locator('[data-sup-toggle]').click()
    A.wait_for_timeout(200)
    check(A.locator('.sup-table').count() == 0 and A.inner_text('[data-sup-toggle]') and '펼치기' in A.inner_text('[data-sup-toggle]') and A.get_attribute('[data-sup-toggle]', 'aria-expanded') == 'false', '▾ 접기 → 표 숨김·▸ 펼치기', A.inner_text('[data-sup-toggle]'))
    A.reload(wait_until='networkidle')
    A.wait_for_timeout(700)
    check(A.locator('.sup-table').count() == 0, '접힌 상태 새로고침 후 유지')
    A.locator('[data-sup-toggle]').click()
    A.wait_for_timeout(200)
    check(A.locator('.sup-table').count() == 1 and A.locator('.sup-row').count() == 6, '▸ 펼치기 → 표 복귀', A.locator('.sup-row').count())

    # =================================================================== 3. 부모 설정 편집 · 새 아이 3줄 자동
    print('\n=== 3) ⚙️ 부모 설정 편집 · 3·4번째 아이 자동 3줄 ===')
    A.click('#btnSettings')
    A.wait_for_timeout(300)
    sp_ed = A.locator('#settingsSupplies .sup-ed')
    check(sp_ed.count() == 3, '설정 · 첫째 준비물 줄 3개', sp_ed.count())
    check(sp_ed.nth(0).locator('input[data-spf="label"]').input_value() == '복장' and sp_ed.nth(0).locator('input[data-spf="mon"]').input_value() == '단정복', '설정 패널에 줄 이름·요일 값 노출', sp_ed.nth(0).locator('input[data-spf="mon"]').input_value())
    mon_in = sp_ed.nth(0).locator('input[data-spf="wed"]')
    mon_in.fill('체육복(특별)')
    mon_in.dispatch_event('change')
    A.wait_for_timeout(250)
    check(state_of(A)['supplies']['k1'][0]['wed'] == '체육복(특별)' and cell('k1', 0, 'wed') == '체육복(특별)', '설정에서 수정 → 표·저장소 반영', cell('k1', 0, 'wed'))
    A.click('[data-add-srow]')
    A.wait_for_timeout(250)
    check(A.locator('#settingsSupplies .sup-ed').count() == 4 and A.locator('.sup-row[data-kid="k1"]').count() == 4, '설정 ＋ 준비물 줄 추가 → 4줄', A.locator('#settingsSupplies .sup-ed').count())
    A.locator('#settingsSupplies .sup-ed').nth(3).locator('.ed-del').click()
    A.wait_for_timeout(250)
    check(A.locator('#settingsSupplies .sup-ed').count() == 3 and A.locator('.sup-row').count() == 6, '설정에서 줄 삭제 → 3줄 복귀', A.locator('#settingsSupplies .sup-ed').count())

    # 3·4번째 아이 추가 → 각각 기본 3줄
    A.click('[data-add-kid]')
    A.wait_for_timeout(250)
    A.click('[data-add-kid]')
    A.wait_for_timeout(300)
    st = state_of(A)
    id3, id4 = st['kids'][2]['id'], st['kids'][3]['id']
    check(A.locator('.sup-row').count() == 12, '아이 4명 → 준비물 12줄 자동', A.locator('.sup-row').count())
    l3 = [r['label'] for r in st['supplies'][id3]]
    l4 = [r['label'] for r in st['supplies'][id4]]
    check(l3 == ['복장', '준비물', '행사·메모'] and l4 == ['복장', '준비물', '행사·메모'], '3·4번째 아이 기본 3줄(복장·준비물·행사·메모)', l3)
    empty3 = all(not str(r[d]).strip() for r in st['supplies'][id3] for d in ['mon', 'tue', 'wed', 'thu', 'fri'])
    check(empty3 and A.locator('.sup-kid[data-kid="%s"]' % id3).get_attribute('rowspan') == '3', '새 아이 3줄 내용은 빈칸·rowspan=3', empty3)
    A.screenshot(path=os.path.join(OUT, 'supplies_1280_4kids.png'))
    # 4명일 때도 문서 넘침 없음
    check(A.evaluate('document.documentElement.scrollHeight <= innerHeight + 1'), '아이 4명(12줄)에서도 문서 넘침 없음', A.evaluate('document.documentElement.scrollHeight'))
    A.click('[data-del-kid="%s"]' % id4)
    A.wait_for_timeout(250)
    A.click('[data-sel-kid="%s"]' % id3)
    A.wait_for_timeout(250)
    check(A.locator('#settingsSupplies .sup-ed').count() == 3, '3번째 아이 설정 준비물 3줄 선택됨', A.locator('#settingsSupplies .sup-ed').count())
    A.click('[data-del-kid="%s"]' % id3)
    A.wait_for_timeout(250)
    keys = sorted(state_of(A)['supplies'].keys())
    check(A.locator('.sup-row').count() == 6 and keys == ['k1', 'k2'] and A.locator('.sup-kid').count() == 2, '아이 삭제 → 준비물 줄·저장소 정리', keys)
    A.click('#settingsClose')
    A.wait_for_timeout(200)

    # =================================================================== 4. 공유 코드 · 링크 · QR · JSON · 클라우드
    print('\n=== 4) 공유 코드 · 링크 · QR · JSON · 클라우드(sp 포함) ===')
    c_k1_wed = A.locator('.sup-row[data-kid="k1"]').nth(0).locator('.sup-cell[data-day="wed"]')
    c_k1_wed.click()
    A.wait_for_timeout(120)
    A.locator('.sup-input').fill('체육복 특별')
    A.keyboard.press('Enter')
    A.wait_for_timeout(150)
    A.click('#btnSettings')
    A.click('#settingsTabs button[data-stab="sync"]')
    A.wait_for_timeout(250)
    A.click('[data-share-copy]')
    A.wait_for_timeout(500)
    code = A.input_value('#shareCodeOut')
    check(code.startswith('FD1.') and len(code) < 2800, '공유 코드 생성(준비물 포함)', code[:20] + '… (' + str(len(code)) + '자)')
    A.click('[data-share-qr]')
    A.wait_for_timeout(500)
    qr_px = A.evaluate("(() => { const c = document.querySelector('#qrCanvas'); if (!c || c.style.display === 'none') return -1; const d = c.getContext('2d').getImageData(0,0,c.width,c.height).data; let dark=0; for (let i=0;i<d.length;i+=4) if (d[i] < 100) dark++; return dark; })()")
    check(qr_px > 500, 'QR 코드 렌더(준비물 포함 코드)', 'dark px=' + str(qr_px))
    A.click('[data-share-link]')
    A.wait_for_timeout(400)
    link = A.input_value('#shareCodeOut')
    check(link.startswith(URL) and '#s=FD1.' in link, '공유 링크(URL 해시) 생성', link[:50] + '…')
    with A.expect_download() as dl_info:
        A.click('[data-share-file]')
    dl = dl_info.value
    dlpath = os.path.join(OUT, 'family-dashboard-supplies-test.json')
    dl.save_as(dlpath)
    saved = json.load(open(dlpath, encoding='utf-8'))
    check(saved['sp'][0][0][1:8] == ['복장', '단정복', '줄넘기', '체육복 특별', '', '자유복', ''], 'JSON 저장에 sp 포함(V2 7일)', saved['sp'][0][0][:9])
    check(saved['sp'][1][2][1] == '행사·메모', 'JSON sp 둘째 3번째 줄 라벨', saved['sp'][1][2][1])

    # B 기기: 공유 코드 붙여넣기
    ctxB, B = new_page(browser)
    attach(B, 'devB')
    B.goto(URL, wait_until='networkidle')
    B.wait_for_timeout(600)
    B.click('#btnSettings')
    B.click('#settingsTabs button[data-stab="sync"]')
    B.wait_for_timeout(200)
    B.fill('#shareCodeIn', code)
    B.click('[data-import-code]')
    B.wait_for_timeout(700)
    stB = state_of(B)
    supB = list(stB['supplies'].values())
    check(B.locator('.sup-row').count() == 6 and B.locator('.sup-row').nth(0).locator('.sup-cell[data-day="wed"]').inner_text() == '체육복 특별', 'B 기기: 공유 코드로 준비물 왕복', B.locator('.sup-row').nth(0).locator('.sup-cell[data-day="wed"]').inner_text())
    check(B.locator('.sup-row').nth(2).locator('.sup-badge').inner_text() == '특별메모' and B.locator('.sup-row').nth(0).locator('.sup-cell[data-day="tue"]').inner_text() == '줄넘기' and B.locator('.sup-row').nth(3).locator('.sup-cell[data-day="tue"]').inner_text() == '체육복', 'B 기기: 라벨·인라인 편집값까지 유지')
    check(supB[0][1]['tue'] == '물병' and len(supB) == 2 and len(supB[0]) == 3 and len(supB[1]) == 3, 'B 기기: 저장소 supplies 반영(아이 2×3줄)', supB[0][1]['tue'])
    ctxB.close()

    # C 기기: 링크(#s=)로 열기
    ctxC, C = new_page(browser, 390, 844, mobile=True)
    attach(C, 'devC')
    C.goto(link, wait_until='networkidle')
    C.wait_for_timeout(900)
    check(C.locator('#importSheet').is_visible() and '루틴' in C.inner_text('#importPreview'), 'C 기기: 링크 열면 불러오기 확인 시트')
    C.click('#importApply')
    C.wait_for_timeout(600)
    check(C.locator('.sup-row').count() == 6 and C.locator('.sup-row').nth(0).locator('.sup-cell[data-day="wed"]').inner_text() == '체육복 특별', 'C 기기: 링크로 준비물 불러오기 완료')
    ctxC.close()

    # B 기기: 예전 JSON(sp 없음) → 기본 샘플로 폴백
    ctxB2, B2 = new_page(browser)
    attach(B2, 'devOldJson')
    B2.goto(URL, wait_until='networkidle')
    B2.wait_for_timeout(500)
    old = json.loads(json.dumps(saved))
    old.pop('sp', None)
    B2.click('#btnSettings')
    B2.click('#settingsTabs button[data-stab="sync"]')
    B2.wait_for_timeout(200)
    B2.fill('#shareCodeIn', json.dumps(old, ensure_ascii=False))
    B2.click('[data-import-code]')
    B2.wait_for_timeout(600)
    check(B2.locator('.sup-row').count() == 6 and B2.locator('.sup-row').nth(0).locator('.sup-cell[data-day="mon"]').inner_text() == '단정복' and B2.locator('.sup-row').nth(5).locator('.sup-cell[data-day="fri"]').inner_text() == '생일파티', '예전 JSON(sp 없음) 불러오기 → 기본 샘플 6줄로 폴백')
    ctxB2.close()

    # 실시간 동기화(Firebase 모의 REST) — 업로드 payload(data=전체 state)에 sp 자동 포함 + 자동 반영
    ctxE, E = new_page(browser)
    attach(E, 'cloud')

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

    E.route(re.compile(r'firebasedatabase\.app'), _fb_route)
    E.goto(URL, wait_until='networkidle')
    E.wait_for_timeout(500)
    ROOM16 = 'suproom123456789'
    E.evaluate("""(room) => { localStorage.setItem('fd_sync_room_v1', room); const s = JSON.parse(localStorage.getItem('fd_state_v1')); s.meta.deviceId = 'dev-A'; localStorage.setItem('fd_state_v1', JSON.stringify(s)); }""", ROOM16)
    CS.store = None
    CS.puts.clear()
    E.reload(wait_until='networkidle')
    E.wait_for_timeout(1600)
    sd = (CS.store or {}).get('data') or {}
    check(CS.store is not None and 'supplies' in sd and sd['supplies']['k1'][0]['label'] == '복장' and sd['supplies']['k2'][2]['label'] == '행사·메모', '동기화 업로드(PUT) data 에 supplies 자동 포함', str((sd.get('supplies') or {}).get('k1', [{}])[0].get('label')) if sd else 'None')
    remote = json.loads(json.dumps(CS.store))
    remote['data']['supplies']['k1'][0]['mon'] = '원격 단정복'
    remote['rev'] = remote['rev'] + 60000
    remote['by'] = 'dev-B'
    req = urllib.request.Request(CLOUD_URL + '/rooms/' + ROOM16 + '/state.json', data=json.dumps(remote).encode('utf-8'), method='PUT', headers={'Content-Type': 'application/json'})
    urllib.request.urlopen(req).read()
    E.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    E.wait_for_timeout(1100)
    check(E.locator('.sup-row').nth(0).locator('.sup-cell[data-day="mon"]').inner_text() == '원격 단정복', '다른 기기 준비물 수정 → 실시간 자동 반영', E.locator('.sup-row').nth(0).locator('.sup-cell[data-day="mon"]').inner_text())
    ctxE.close()

    A.close()
    ctxA.close()

    # =================================================================== 5. 세로 390×844
    print('\n=== 5) 세로 390×844 ===')
    ctxP, P = new_page(browser, 390, 844, mobile=True)
    attach(P, 'portrait')
    P.goto(URL, wait_until='networkidle')
    P.wait_for_timeout(1200)
    P.screenshot(path=os.path.join(OUT, 'supplies_390.png'))
    print('  saved supplies_390.png')

    check(P.locator('#suppliesPanel').is_visible(), '세로: 준비물 표 표시')
    geo = P.evaluate("""() => {
      const q = s => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return {top: b.top, bottom: b.bottom, left: b.left, right: b.right, h: b.height, w: b.width}; };
      const sc = document.querySelector('.sup-scroll');
      return {sup: q('#suppliesPanel'), board: q('#board'), sc: {cw: sc.clientWidth, sw: sc.scrollWidth, ch: sc.clientHeight, sh: sc.scrollHeight}, docW: document.documentElement.scrollWidth, innerW: innerWidth, docH: document.documentElement.scrollHeight, innerH: innerHeight};
    }""")
    check(geo['sup']['bottom'] <= geo['board']['top'] + 1, '세로: 표가 아이 카드 위', '%.0f / %.0f' % (geo['sup']['bottom'], geo['board']['top']))
    check(geo['docW'] <= geo['innerW'] + 1 and geo['docH'] <= geo['innerH'] + 1, '390: 문서 가로·세로 넘침 없음', '%dx%d' % (geo['docW'], geo['docH']))
    check(geo['sc']['sw'] > geo['sc']['cw'] + 50, '세로: 표만 가로 스크롤(스크롤 폭 > 표시 폭)', 'client=%d scroll=%d' % (geo['sc']['cw'], geo['sc']['sw']))
    check(geo['sup']['h'] <= 230, '세로: 표 높이 컴팩트(≤230px)', '%.0fpx' % geo['sup']['h'])
    check(P.locator('.sup-row').count() == 6 and P.locator('.sup-cell.today').count() == 6 and P.locator('.sup-dayh.today').inner_text() == '화', '세로: 6줄·오늘(화) 강조')

    stk = P.evaluate("""() => {
      const sc = document.querySelector('.sup-scroll'); const kid = document.querySelector('.sup-kid'); const lab = document.querySelector('.sup-lab');
      const a = sc.getBoundingClientRect(); const k0 = kid.getBoundingClientRect(); const l0 = lab.getBoundingClientRect();
      sc.scrollLeft = 100;
      const k1 = kid.getBoundingClientRect(); const l1 = lab.getBoundingClientRect();
      const res = {scLeft: a.left, kid0: k0.left, kid1: k1.left, lab0: l0.left, lab1: l1.left, kidW: k0.width, sl: sc.scrollLeft};
      sc.scrollLeft = 0;
      return res;
    }""")
    check(abs(stk['kid1'] - stk['scLeft']) <= 1 and abs(stk['kid0'] - stk['scLeft']) <= 1 and stk['sl'] >= 100, '세로: 가로 스크롤해도 아이 이름 열 sticky', 'kid=%.0f scLeft=%.0f scroll=%d' % (stk['kid1'], stk['scLeft'], stk['sl']))
    check(abs(stk['lab1'] - stk['lab0']) <= 1 and abs(stk['lab1'] - (stk['kid1'] + stk['kidW'])) <= 1.5, '세로: 구분(복장/준비물) 열 sticky', 'lab=%.0f kidRight=%.0f' % (stk['lab1'], stk['kid1'] + stk['kidW']))

    pfit = P.evaluate("""() => {
      const kl = document.querySelector('.kidcol.active .klists'); const kb = kl.getBoundingClientRect();
      const rts = [...document.querySelectorAll('.kidcol.active .rt')];
      const vis = rts.filter(r => r.getBoundingClientRect().bottom <= kb.bottom + 1).length;
      return {rtVis: vis, rtTotal: rts.length, dial: !!document.querySelector('.kidcol.active .kdial svg'), boardH: document.querySelector('#board').getBoundingClientRect().height};
    }""")
    check(pfit['dial'] and pfit['boardH'] >= 380 and pfit['rtVis'] >= 2, '세로: 동그리 시계·루틴 보이고 카드 높이 확보', pfit)

    # 세로에서 셀 탭 → 인라인 편집 → 새로고침 유지
    pc = P.locator('.sup-row[data-kid="k1"]').nth(0).locator('.sup-cell[data-day="tue"]')
    pc.tap()
    P.wait_for_timeout(200)
    check(P.locator('.sup-input').count() == 1, '세로: 셀 탭 → 인라인 입력창')
    P.locator('.sup-input').fill('줄넘기')
    P.keyboard.press('Enter')
    P.wait_for_timeout(200)
    check(P.locator('.sup-row[data-kid="k1"]').nth(0).locator('.sup-cell[data-day="tue"]').inner_text() == '줄넘기' and state_of(P)['supplies']['k1'][0]['tue'] == '줄넘기', '세로: 인라인 편집 저장')
    P.reload(wait_until='networkidle')
    P.wait_for_timeout(700)
    check(P.locator('.sup-row[data-kid="k1"]').nth(0).locator('.sup-cell[data-day="tue"]').inner_text() == '줄넘기', '세로: 새로고침 후 유지')

    # 탭 전환
    P.locator('#kidTabs button[data-tab="family"]').tap()
    P.wait_for_timeout(250)
    check(P.locator('#suppliesPanel').is_visible() and P.locator('#familyPanel').is_visible(), '세로: 가족 탭에서도 준비물 표 표시')
    P.locator('#kidTabs button[data-tab="mom"]').tap()
    P.wait_for_timeout(250)
    check(P.locator('#suppliesPanel').is_hidden() and P.locator('#momPanel').is_visible(), '세로: 엄마 탭에서는 준비물 표 숨김')
    P.locator('#kidTabs button[data-tab="k2"]').tap()
    P.wait_for_timeout(250)
    check(P.locator('#suppliesPanel').is_visible() and P.locator('.kidcol.active').get_attribute('data-kid') == 'k2', '세로: 둘째 탭에서도 표 표시')
    P.click('#btnSettings')
    P.wait_for_timeout(350)
    P.locator('#settingsSupplies').scroll_into_view_if_needed()
    P.wait_for_timeout(150)
    check(P.locator('#settingsSupplies .sup-ed').count() == 3 and P.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), '세로: 부모 설정 준비물 편집 3줄·가로 넘침 없음')
    ctxP.close()

    # =================================================================== 6. 주말(토)
    print('\n=== 6) 주말(토) 표시 ===')
    ctxS, S = new_page(browser, 1280, 800, clock=T_SAT)
    attach(S, 'saturday')
    S.goto(URL, wait_until='networkidle')
    S.wait_for_timeout(800)
    check(S.locator('.sup-hint').count() == 0 and S.locator('.sup-dayh.today').count() == 1 and S.locator('.sup-dayh.today').inner_text() == '토' and S.locator('.sup-cell.today').count() == 6, '토요일: 7일 표에서 오늘(토) 열 강조', S.locator('.sup-dayh').count())
    check(S.locator('.sup-row').count() == 6 and S.inner_text('.sup-dayh >> nth=0') == '월' and S.inner_text('.sup-dayh >> nth=6') == '일', '토요일: 월~일 7일 표 그대로')
    ctxS.close()

    # =================================================================== 7. 기존 저장분 마이그레이션
    print('\n=== 7) 기존 저장분(supplies 없음) 마이그레이션 ===')
    ctxM, M = new_page(browser, 1280, 800)
    attach(M, 'migration')
    M.goto(URL, wait_until='networkidle')
    M.wait_for_timeout(600)
    M.evaluate("""() => { const s = JSON.parse(localStorage.getItem('fd_state_v1')); delete s.supplies; localStorage.setItem('fd_state_v1', JSON.stringify(s)); }""")
    M.reload(wait_until='networkidle')
    M.wait_for_timeout(800)
    stM = state_of(M)
    check(M.locator('.sup-row').count() == 6 and stM['supplies']['k1'][0]['mon'] == '단정복' and stM['supplies']['k2'][2]['fri'] == '생일파티', 'supplies 없는 기존 저장분 → 기본 샘플 6줄 마이그레이션')
    ctxM.close()

    browser.close()

app_server.shutdown()
cloud_server.shutdown()

# ---------------------------------------------------------------- 8. 개인정보 grep · 기본 샘플 범용 · sw v4
print('\n=== 8) 개인정보 grep · 기본 샘플 범용 문구 · sw.js v19 ===')
scan_files = []
for name in ['index.html', 'sw.js', 'manifest.webmanifest', 'README.md', 'build.py']:
    fp = os.path.join(ROOT, name)
    if os.path.exists(fp):
        scan_files.append(fp)
for sub in ['src', 'fonts', 'vendor']:
    d = os.path.join(ROOT, sub)
    if os.path.isdir(d):
        for fn in sorted(os.listdir(d)):
            if fn.lower().endswith(('.js', '.css', '.html', '.md', '.txt')):
                scan_files.append(os.path.join(d, fn))
PRIVATE_PATTERNS = [
    ('전화번호 형태', re.compile(r'01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}')),
    ('유정 님 휴대폰 일부(9083)', re.compile(r'9083')),
    ('유정 님 휴대폰 일부(3722)', re.compile(r'3722')),
    ('실명(김유정)', re.compile(r'김유정')),
    ('도로명+번지 형태 주소', re.compile(r'[가-힣]{1,8}(로|길)\s*\d{1,4}(-\d{1,4})?')),
    ('이메일 주소', re.compile(r'[\w.+-]+@(gmail|naver|kakao|daum|hanmail)\.com', re.I)),
]
hits = []
for fp in scan_files:
    try:
        txt = open(fp, encoding='utf-8').read()
    except Exception:
        continue
    for label, rx in PRIVATE_PATTERNS:
        for m in rx.finditer(txt):
            hits.append((os.path.relpath(fp, ROOT), label, m.group(0)))
check(len(hits) == 0, '개인정보 패턴 grep 0건 (%d개 파일)' % len(scan_files), hits[:5])

appjs = open(os.path.join(ROOT, 'src', 'app.js'), encoding='utf-8').read()
m = re.search(r'function defaultSampleSupplies\(\) \{(.*?)\n  \}', appjs, re.S)
sup_sample = m.group(1) if m else ''
check(bool(sup_sample) and not re.search(r'어린이집|유치원|초등학교|학원', sup_sample), '준비물 기본 샘플에 실제 기관명 없음')
check(all(x in sup_sample for x in ["'복장'", "'준비물'", "'행사·메모'", "'단정복'", "'체육복'", "'줄넘기'", "'낮잠이불'", "'방과후 공개수업'", "'생일파티'"]), '준비물 기본 샘플 = 범용 문구 9종')
check("const VERSION = 'v19'" in open(os.path.join(ROOT, 'sw.js'), encoding='utf-8').read(), 'sw.js 캐시 VERSION v19')

# 기존 테스트 버전 체크도 v4 기준
check("const VERSION = 'v19'" in open(os.path.join(HERE, 'test_mom_schedule.py'), encoding='utf-8').read() and "const VERSION = 'v19'" in open(os.path.join(HERE, 'test_start_voice.py'), encoding='utf-8').read(), '기존 테스트 회귀 기준도 sw v18로 갱신')

print('\n=== 콘솔 에러 ===')
print('console errors:', len(console_errors), console_errors[:10])
print('page errors:', len(page_errors), page_errors[:10])
check(len(console_errors) == 0 and len(page_errors) == 0, '콘솔 에러 0건 (console.error + pageerror)', str(console_errors[:3]) + str(page_errors[:3]))

passed = sum(1 for r in RESULTS if r[0])
failed = [r for r in RESULTS if not r[0]]
print('\n================ SUPPLIES RESULT: %d/%d PASS ================' % (passed, len(RESULTS)))
for ok, label, extra in failed:
    print('  FAIL:', label, '→', extra)

with open(os.path.join(OUT, 'supplies_report.txt'), 'w', encoding='utf-8') as f:
    f.write('우리집 가족 대시보드 · 🎒 요일별 준비물 표 검증 결과 (Playwright)\n')
    f.write('통과 %d / %d\n\n' % (passed, len(RESULTS)))
    for ok, label, extra in RESULTS:
        f.write(('PASS  ' if ok else 'FAIL  ') + label + (('  → ' + str(extra)) if extra else '') + '\n')
    f.write('\nconsole errors: %d\npage errors: %d\n' % (len(console_errors), len(page_errors)))

sys.exit(0 if not failed else 1)
