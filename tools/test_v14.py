# -*- coding: utf-8 -*-
"""우리집 가족 대시보드 V1.4 검증 (Playwright)
실행:
  LD_LIBRARY_PATH=/workspace/.chromedeps/usr/lib/x86_64-linux-gnu python3 work/family-tablet-dashboard/tools/test_v14.py

검증:
  0) ipad.html 순수 ES5 정적 검사 PASS · sw.js v16
  1) V1.3.0 localStorage/JSON → V1.4 자동 마이그레이션 (포인트·루틴·준비물·엄마 일정 보존 100%)
  2) 루틴 3분류(아침/저녁/요일) + 요일 예외(시간/제외) + 임시 일정 + 평일/주말/방학 모드
  3) 자정 날짜 변경 자동 전환 · 완료 체크 초기화 · 날짜별 기록 보존 · 누적 포인트 유지
  4) 하루일정&준비물 ↔ 요일 루틴 중복 방지 (연결 체크 공유 · 동일 루틴 중복 차단)
  5) 24시간 확대 시계 터치 상세 · 390×844 아이별 탭 · 1024×768 아이패드 가로 · 768×1024 아이패드 세로
  6) PIN 잠금 · 다기기 충돌 병합(양쪽 수정 보존) · 알림 중복 방지
  7) 스크린샷 저장 (v14_ipad3_1024x768 / v14_ipad_portrait_768x1024 / v14_phone_390x844 + 시계 상세·PIN)
"""
import datetime
import functools
import http.server
import json
import os
import re
import socketserver
import subprocess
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
console_errors = []
page_errors = []


def check(cond, label, extra=''):
    RESULTS.append((bool(cond), label, extra))
    print(('PASS ' if cond else 'FAIL ') + label + (('  → ' + str(extra)) if extra else ''))
    return bool(cond)


class _StaticHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


socketserver.ThreadingTCPServer.allow_reuse_address = True
app_server = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(_StaticHandler, directory=ROOT))
app_server.daemon_threads = True
APP_PORT = app_server.server_address[1]
threading.Thread(target=app_server.serve_forever, daemon=True).start()
URL = 'http://127.0.0.1:%d/' % APP_PORT

WX = {
    'current': {'time': '2026-12-22T15:00', 'temperature_2m': 4.2, 'apparent_temperature': 1.6, 'weather_code': 1, 'relative_humidity_2m': 42},
    'daily': {'temperature_2m_max': [5.8], 'temperature_2m_min': [-3.1], 'weather_code': [1], 'precipitation_probability_max': [10]},
}
T = datetime.datetime(2026, 12, 22, 15, 29, 20)   # 화요일 오후


def attach(page, tag):
    page.on('console', lambda m: console_errors.append((tag, m.text)) if m.type == 'error' else None)
    page.on('pageerror', lambda e: page_errors.append((tag, str(e))))


def new_ctx(browser, w, h, init_js=None, clock_time=None, mobile=False):
    kw = {'viewport': {'width': w, 'height': h}, 'locale': 'ko-KR', 'timezone_id': 'Asia/Seoul'}
    if mobile:
        kw.update({'is_mobile': True, 'has_touch': True})
    ctx = browser.new_context(**kw)
    ctx.add_init_script(WX_INIT)
    if init_js:
        ctx.add_init_script(init_js)
    return ctx


WX_INIT = """
(() => {
  try {
    const orig = window.fetch;
    window.fetch = function (u, o) {
      if (String(u).indexOf('open-meteo.com') >= 0) {
        return Promise.resolve(new Response(JSON.stringify(%s), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
      return orig.apply(this, arguments);
    };
  } catch (e) {}
})();
""" % json.dumps(WX)


def state_of(page):
    return page.evaluate("JSON.parse(localStorage.getItem('fd_state_v1'))")


# ---------------------------------------------------------------- V1.3.0 픽스처
V13_STATE = {
    'v': 1,
    'kids': [
        {'id': 'k1', 'name': '첫째', 'call': '', 'age': '8세', 'avatar': '🐰', 'color': 'butter', 'points': 120,
         'routines': [
             {'id': 'k1r1', 'time': '07:30', 'title': '기상 및 세수', 'min': 10, 'doneOn': None},
             {'id': 'k1r2', 'time': '16:00', 'title': '숙제', 'min': 30, 'doneOn': '2026-12-22'},
             {'id': 'k1r3', 'time': '18:30', 'title': '저녁 먹기', 'min': 30, 'doneOn': None},
             {'id': 'k1r4', 'time': '19:30', 'title': '독서', 'min': 20, 'doneOn': None}],
         'schedule': [{'id': 'k1s1', 'time': '08:30', 'text': '등교'}]},
        {'id': 'k2', 'name': '둘째', 'call': '', 'age': '29개월', 'avatar': '🐻', 'color': 'peach', 'points': 40,
         'routines': [
             {'id': 'k2r1', 'time': '07:30', 'title': '기상 및 세수', 'min': 10, 'doneOn': None},
             {'id': 'k2r2', 'time': '10:30', 'title': '책 읽어주기', 'min': 20, 'doneOn': None},
             {'id': 'k2r3', 'time': '19:30', 'title': '그림책 보기', 'min': 15, 'doneOn': None}],
         'schedule': []}],
    'supplies': {
        'k1': [
            {'id': 'k1sp1', 'label': '복장', 'mon': '단정복', 'tue': '', 'wed': '체육복', 'thu': '', 'fri': '자유복'},
            {'id': 'k1sp2', 'label': '준비물', 'mon': '실내화·물통', 'tue': '', 'wed': '줄넘기', 'thu': '', 'fri': '도서관 책'},
            {'id': 'k1sp3', 'label': '행사·메모', 'mon': '', 'tue': '', 'wed': '', 'thu': '방과후 공개수업', 'fri': ''}],
        'k2': [
            {'id': 'k2sp1', 'label': '복장', 'mon': '활동복', 'tue': '', 'wed': '', 'thu': '여벌옷 확인', 'fri': ''},
            {'id': 'k2sp2', 'label': '준비물', 'mon': '낮잠이불', 'tue': '', 'wed': '', 'thu': '', 'fri': '낮잠이불 챙기기'},
            {'id': 'k2sp3', 'label': '행사·메모', 'mon': '', 'tue': '', 'wed': '', 'thu': '', 'fri': '생일파티'}]},
    'momItems': [
        {'id': 'm1', 'time': '08:30', 'title': '등원 준비', 'category': '등원', 'remindBefore': 10, 'repeatDays': 'all', 'done': False, 'doneOn': None, 'note': ''},
        {'id': 'm2', 'time': '15:30', 'title': '하원 시간', 'category': '하원', 'remindBefore': 30, 'repeatDays': 'all', 'done': False, 'doneOn': None, 'note': ''},
        {'id': 'm3', 'time': '11:00', 'title': '오늘의 집안일', 'category': '집안일', 'remindBefore': 0, 'repeatDays': 'all', 'done': False, 'doneOn': None, 'note': ''},
        {'id': 'm4', 'time': '17:00', 'title': '저녁 준비', 'category': '집안일', 'remindBefore': 10, 'repeatDays': 'all', 'done': False, 'doneOn': None, 'note': ''}],
    'family': {'memo': 'V1.3 메모', 'ddays': [{'id': 'd1', 'emoji': '🎄', 'label': '크리스마스', 'date': '2026-12-25'}]},
    'settings': {'pointsPerDone': 10, 'resetDaily': True, 'sound': True, 'tts': True, 'nightAuto': True, 'nightStart': '22:00', 'nightEnd': '07:00'},
    'ui': {'activeTab': 'k1', 'lastTab': 'k1', 'nightOverride': None, 'suppliesCollapsed': False},
    'meta': {'updatedAt': 1700000000000, 'deviceId': ''},
}

# V1.3.0 백업 파일(packState v1) 형식
V13_PACK = {
    'v': 1, 'u': 1700000000123,
    'kids': [
        {'n': '첫째', 'c': '', 'g': '8세', 'av': '🐰', 'co': 'butter', 'p': 70,
         'r': [['07:30', '기상 및 세수', 10, ''], ['16:00', '숙제', 30, ''], ['18:30', '저녁 먹기', 30, ''], ['19:30', '독서', 20, '']],
         's': [['08:30', '등교']]},
        {'n': '둘째', 'c': '', 'g': '29개월', 'av': '🐻', 'co': 'peach', 'p': 30,
         'r': [['07:30', '기상 및 세수', 10, ''], ['10:30', '책 읽어주기', 20, ''], ['19:30', '그림책 보기', 15, '']], 's': []}],
    'f': {'m': '백업 메모', 'd': [['🎄', '크리스마스', '2026-12-25']]},
    'mom': [['08:30', '등원 준비', '등원', 10, 'a', '', ''], ['15:30', '하원 시간', '하원', 30, 'a', '', '']],
    'sp': [[['복장', '단정복', '', '체육복', '', '자유복'], ['준비물', '실내화·물통', '', '줄넘기', '', '도서관 책'], ['행사·메모', '', '', '', '방과후 공개수업', '']],
           [['복장', '활동복', '', '', '여벌옷 확인', ''], ['준비물', '낮잠이불', '', '', '', '낮잠이불 챙기기'], ['행사·메모', '', '', '', '', '생일파티']]],
    'st': {'p': 10, 'r': 1, 'so': 1, 'tt': 1, 'na': 1, 'ns': '22:00', 'ne': '07:00'},
}


def init_state_js(obj):
    return "try { if (!localStorage.getItem('fd_state_v1')) localStorage.setItem('fd_state_v1', JSON.stringify(%s)); } catch (e) {}" % json.dumps(obj, ensure_ascii=False)


# ---------------------------------------------------------------- 0) 정적 검사
print('\n=== 0) 정적 검사 (ipad ES5 · sw.js v16) ===')
r = subprocess.run([sys.executable, os.path.join(HERE, 'check_ipad_es5.py')], capture_output=True, text=True)
check(r.returncode == 0 and 'PASS' in r.stdout and 'FAIL: 0' not in r.stdout, 'ipad.html 순수 ES5 정적 검사 PASS', [l for l in r.stdout.splitlines() if 'CHECK' in l][-1] if 'CHECK' in r.stdout else r.stdout[-120:])
sw_txt = open(os.path.join(ROOT, 'sw.js'), encoding='utf-8').read()
check("const VERSION = 'v16'" in sw_txt, "sw.js VERSION v16", re.search(r"const VERSION = '([^']+)'", sw_txt).group(1) if re.search(r"const VERSION = '([^']+)'", sw_txt) else '-')

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, args=['--no-sandbox', '--disable-dev-shm-usage'])

    # =============================================================== 1) V1.3 → V1.4 마이그레이션
    print('\n=== 1) V1.3.0 → V1.4 자동 마이그레이션 (index · ipad · V1.3 JSON 백업) ===')
    for url_name, tag in [('index.html', 'mig-index'), ('ipad.html', 'mig-ipad')]:
        ctx = new_ctx(browser, 1280, 800, init_js=init_state_js(V13_STATE))
        pg = ctx.new_page()
        attach(pg, tag)
        pg.clock.install(time=T)
        pg.goto(URL + url_name, wait_until='networkidle')
        pg.wait_for_timeout(900)
        st = state_of(pg)
        k1, k2 = st['kids'][0], st['kids'][1]
        check(st.get('schemaVersion') == 2 and k1.get('plan') and k2.get('plan'), '%s: schemaVersion 2 · plan 생성' % url_name, st.get('schemaVersion'))
        check(k1['points'] == 120 and k2['points'] == 40, '%s: 누적 포인트 보존 (120 / 40)' % url_name, '%s / %s' % (k1['points'], k2['points']))
        pl = k1['plan']
        mo_t = [x['title'] for x in pl['morning']]
        ev_t = [x['title'] for x in pl['evening']]
        day_t = [x['title'] for x in pl['days']['tue']]
        check(mo_t == ['기상 및 세수'] and ev_t == ['저녁 먹기', '독서'] and day_t == ['숙제'] and all(len(pl['days'][d]) == 1 for d in ['mon', 'wed', 'thu', 'fri', 'sat', 'sun']),
              '%s: V1.3 루틴 3분류 (07:30→아침 · 16:00→요일7일 복제 · 18:30/19:30→저녁)' % url_name, '%s | %s | %s' % (mo_t, ev_t, day_t))
        check(k1['completionsByDate'].get('2026-12-22', {}).get('k1r2') is not None, '%s: doneOn → completionsByDate 이전' % url_name, list(k1['completionsByDate'].get('2026-12-22', {}).keys()))
        rt_titles = [r['title'] for r in k1['routines']]
        check(len(k1['routines']) == 4 and '기상 및 세수' in rt_titles and '숙제' in rt_titles and '독서' in rt_titles and len(k2['routines']) == 3,
              '%s: 오늘의 루틴 합성 (첫째 4 · 둘째 3)' % url_name, rt_titles)
        srcs = sorted(set(r.get('source') for r in k1['routines']))
        check(srcs == ['day', 'evening', 'morning'], '%s: 출처 라벨(아침/요일/저녁) 부여' % url_name, srcs)
        sup_k1 = st['supplies']['k1']
        check(len(sup_k1) == 3 and sup_k1[0]['label'] == '복장' and sup_k1[0]['mon'] == '단정복' and sup_k1[1]['wed'] == '줄넘기' and sup_k1[0].get('sat') == '' and sup_k1[0].get('sun') == '',
              '%s: 요일별 준비물 보존 + 토·일 칸 추가' % url_name, [sup_k1[0].get('mon'), sup_k1[0].get('sat')])
        check(len(st['momItems']) == 4 and st['momItems'][1]['title'] == '하원 시간' and st['family']['memo'] == 'V1.3 메모' and st['family']['ddays'][0]['label'] == '크리스마스' and k1['schedule'][0]['text'] == '등교',
              '%s: 엄마 일정 4 · 가족 메모/D-day · 동선 보존' % url_name, len(st['momItems']))
        check(pg.locator('.rt').count() == 7 and pg.locator('.sup-cell').count() == 42 and pg.locator('.dial-minnum').count() == 24, '%s: 화면에 루틴 7 · 준비물 42칸 · 5분 숫자 24개' % url_name, pg.locator('.rt').count())
        done_txt = pg.locator('.kidcol[data-kid="k1"] [data-kdone]').inner_text()
        check('1/4' in done_txt, '%s: 오늘 완료 1/4 (k1r2 이어짐)' % url_name, done_txt)
        if url_name == 'ipad.html':
            check(pg.evaluate('document.documentElement.scrollHeight <= innerHeight + 1'), 'ipad 1024×768 세로 넘침 없음(마이그레이션 후 7일 표 포함)')
            pg.screenshot(path=os.path.join(OUT, 'v14_ipad3_1024x768.png'))
            print('  saved v14_ipad3_1024x768.png')
        ctx.close()

    # V1.3 JSON 백업 파일(v:1 팩) → 자동 마이그레이션
    ctx = new_ctx(browser, 1280, 800)
    pg = ctx.new_page()
    attach(pg, 'mig-pack')
    pg.on('dialog', lambda d: d.accept())
    pg.clock.install(time=T)
    pg.goto(URL, wait_until='networkidle')
    pg.wait_for_timeout(600)
    pg.click('#btnSettings')
    pg.wait_for_timeout(200)
    pg.click('#settingsTabs button[data-stab="sync"]')
    pg.wait_for_timeout(250)
    pg.fill('#shareCodeIn', json.dumps(V13_PACK, ensure_ascii=False))
    pg.click('[data-import-code]')
    pg.wait_for_timeout(700)
    st = state_of(pg)
    check(st['kids'][0]['points'] == 70 and st['kids'][0]['plan']['morning'][0]['title'] == '기상 및 세수' and st['kids'][0]['plan']['evening'][0]['title'] == '저녁 먹기'
          and st['kids'][0]['plan']['days']['fri'][0]['title'] == '숙제' and list(st['supplies'].values())[0][0]['mon'] == '단정복' and len(st['momItems']) == 2 and st['family']['memo'] == '백업 메모',
          'V1.3 JSON 백업(v:1 팩) 불러오기 → 자동 마이그레이션 (포인트·루틴·준비물·일정 보존)', 'p=%s mo=%s' % (st['kids'][0]['points'], len(st['kids'][0]['plan']['morning'])))
    pg.click('#settingsClose')
    pg.wait_for_timeout(200)
    check(pg.locator('.kidcol').nth(0).locator('.rt').count() == 4 and '0/4' in pg.locator('.kidcol').nth(0).locator('[data-kdone]').inner_text(), 'V1.3 백업 불러온 뒤 화면에 루틴 4개 (첫째)', pg.locator('.kidcol').nth(0).locator('.rt').count())
    ctx.close()

    # =============================================================== 2) 루틴 3분류 + 예외 + 임시 + 모드
    print('\n=== 2) 루틴 3분류 · 요일 예외 · 임시 일정 · 평일/주말/방학 모드 ===')
    ctx = new_ctx(browser, 1280, 800)
    pg = ctx.new_page()
    attach(pg, 'plan')
    pg.clock.install(time=T)
    pg.goto(URL, wait_until='networkidle')
    pg.wait_for_timeout(800)
    pg.click('#btnSettings')
    pg.wait_for_timeout(300)
    check(pg.locator('[data-sec-panel="morning"]').count() == 1 and pg.locator('[data-sec-panel="evening"]').count() == 1 and pg.locator('[data-sec-panel="day"]').count() == 1 and pg.locator('[data-sec-panel="vacation"]').count() == 1 and pg.locator('[data-sec-panel="temp"]').count() == 1,
          '부모 설정: ① 아침 ② 저녁 ③ 요일 ④ 방학 ⑤ 임시 패널 존재')
    n_mo = pg.locator('.plan-ed[data-sec="morning"]').count()
    n_ev = pg.locator('.plan-ed[data-sec="evening"]').count()
    n_day = pg.locator('.plan-ed[data-sec="day"]').count()
    check(n_mo == 1 and n_ev == 2 and n_day == 1, '기본 분류: 아침 1 · 저녁 2 · 화요일 1', '%d/%d/%d' % (n_mo, n_ev, n_day))
    check(pg.locator('[data-set-day]').count() == 7 and pg.locator('.mday.on').inner_text() == '화', '요일 칩 7개 · 오늘(화) 선택', pg.locator('.mday.on').inner_text())
    # 아침 루틴 추가
    pg.click('[data-add-routine="morning"]')
    pg.wait_for_timeout(250)
    pg.locator('.plan-ed[data-sec="morning"]').last.locator('input[data-pi="title"]').fill('아침 스트레칭')
    pg.locator('.plan-ed[data-sec="morning"]').last.locator('input[data-pi="title"]').dispatch_event('change')
    pg.locator('.plan-ed[data-sec="morning"]').last.locator('input[data-pi="time"]').fill('06:40')
    pg.locator('.plan-ed[data-sec="morning"]').last.locator('input[data-pi="time"]').dispatch_event('change')
    pg.wait_for_timeout(300)
    check(pg.locator('.plan-ed[data-sec="morning"]').count() == 2, '① 아침 루틴 추가', pg.locator('.plan-ed[data-sec="morning"]').count())
    # 요일 예외: 화요일 아침 k1r1(기상 및 세수) 제외
    ex_skip = pg.locator('input[data-exf="skip"][data-exid="k1r1"]')
    check(ex_skip.count() == 1, '화요일 예외 목록에 아침 공통 루틴 노출')
    ex_skip.check()
    pg.wait_for_timeout(350)
    st = state_of(pg)
    check(st['kids'][0]['plan']['exceptions'].get('tue', {}).get('k1r1', {}).get('skip') is True, '예외: 화요일 k1r1 skip 저장')
    board_titles = pg.evaluate("Array.prototype.map.call(document.querySelectorAll('.kidcol[data-kid=\"k1\"] .rt .rt-title'), function(e){return e.textContent;})")
    check(all('기상 및 세수' not in t for t in board_titles) and any('아침 스트레칭' in t for t in board_titles) and len(board_titles) == 4, '예외 제외 → 오늘 보드에서 빠지고 아침 스트레칭 포함 4개', board_titles)
    pg.locator('input[data-exf="skip"][data-exid="k1r1"]').uncheck()
    pg.wait_for_timeout(300)
    # 예외 시간 변경
    time_in = pg.locator('input[data-exf="time"][data-exid="k1r1"]')
    time_in.fill('06:50')
    time_in.dispatch_event('change')
    pg.wait_for_timeout(350)
    def k1_row_text(pg, title):
        return pg.evaluate("(function(t){ var rows = document.querySelectorAll('.kidcol[data-kid=\"k1\"] .rt'); for (var i=0;i<rows.length;i++){ if (rows[i].innerText.indexOf(t) >= 0) return rows[i].innerText.replace(/\\n/g,' '); } return ''; })", title)
    t_now = k1_row_text(pg, '기상 및 세수')
    check('06:50' in t_now, '예외: 화요일만 06:50으로 변경 → 보드 기상 및 세수 줄', t_now[:28])
    pg.click('[data-ex-clear="k1r1"]')
    pg.wait_for_timeout(300)
    t_now2 = k1_row_text(pg, '기상 및 세수')
    check('07:30' in t_now2, '예외 ↺ 지우기 → 07:30 원복', t_now2[:28])
    # 임시 일정 (오늘)
    pg.click('[data-add-routine="temp"]')
    pg.wait_for_timeout(250)
    pg.locator('.temp-ed').last.locator('input[data-tf="title"]').fill('치과 방문')
    pg.locator('.temp-ed').last.locator('input[data-tf="title"]').dispatch_event('change')
    pg.locator('.temp-ed').last.locator('input[data-tf="time"]').fill('14:00')
    pg.locator('.temp-ed').last.locator('input[data-tf="time"]').dispatch_event('change')
    pg.wait_for_timeout(350)
    st = state_of(pg)
    check(any(t['date'] == '2026-12-22' and t['title'] == '치과 방문' and t['time'] == '14:00' for t in st['kids'][0]['tempItems']), '특정 날짜 임시 일정 등록')
    board_titles = pg.evaluate("Array.prototype.map.call(document.querySelectorAll('.kidcol[data-kid=\"k1\"] .rt .rt-title'), function(e){return e.textContent;})")
    times_now = pg.evaluate("Array.prototype.map.call(document.querySelectorAll('.kidcol[data-kid=\"k1\"] .rt .rt-time'), function(e){return e.textContent;})")
    check(len(board_titles) == 6 and times_now == sorted(times_now) and any('📌' in t and '치과 방문' in t for t in board_titles), '임시 일정이 시간순으로 보드에 📌 로 표시', str(times_now))
    check('2026-12-23' not in [t['date'] for t in st['kids'][0]['tempItems']], '임시 일정은 그 날짜에만')
    # 요일 루틴 (수요일) 추가 → 화요일 보드에는 안 보임
    pg.click('[data-set-day="wed"]')
    pg.wait_for_timeout(250)
    pg.click('[data-add-routine="day"]')
    pg.wait_for_timeout(250)
    pg.locator('.plan-ed[data-sec="day"]').last.locator('input[data-pi="title"]').fill('수요일 미술')
    pg.locator('.plan-ed[data-sec="day"]').last.locator('input[data-pi="title"]').dispatch_event('change')
    pg.wait_for_timeout(300)
    st = state_of(pg)
    check(any(x['title'] == '수요일 미술' for x in st['kids'][0]['plan']['days']['wed']) and not any(x['title'] == '수요일 미술' for x in st['kids'][0]['plan']['days']['tue']),
          '③ 요일 루틴은 그 요일(수)에만 저장')
    # 토요일 요일 루틴 추가 (주말 모드 확인용)
    pg.click('[data-set-day="sat"]')
    pg.wait_for_timeout(250)
    pg.click('[data-add-routine="day"]')
    pg.wait_for_timeout(250)
    pg.locator('.plan-ed[data-sec="day"]').last.locator('input[data-pi="title"]').fill('토요일 축구')
    pg.locator('.plan-ed[data-sec="day"]').last.locator('input[data-pi="title"]').dispatch_event('change')
    pg.wait_for_timeout(300)
    # 방학 루틴 추가
    pg.click('[data-add-routine="vacation"]')
    pg.wait_for_timeout(250)
    pg.locator('.plan-ed[data-sec="vacation"]').last.locator('input[data-pi="title"]').fill('방학 아침 산책')
    pg.locator('.plan-ed[data-sec="vacation"]').last.locator('input[data-pi="title"]').dispatch_event('change')
    pg.wait_for_timeout(300)
    # 모드: weekend(수동) → 화요일인데 토요일 요일 루틴 적용
    pg.click('[data-set-mode="weekend"]')
    pg.wait_for_timeout(450)
    bt = pg.evaluate("Array.prototype.map.call(document.querySelectorAll('.kidcol[data-kid=\"k1\"] .rt .rt-title'), function(e){return e.textContent;})")
    check(any('토요일 축구' in t for t in bt) and all('수요일 미술' not in t for t in bt), '모드=주말(수동): 화요일인데 토요일 루틴(토요일 축구) 적용', bt)
    check(pg.inner_text('.kidcol[data-kid="k1"] [data-kmode]').startswith('주말'), '카드에 오늘 모드 배지(주말) 표시', pg.inner_text('.kidcol[data-kid="k1"] [data-kmode]'))
    # vacation
    pg.click('[data-set-mode="vacation"]')
    pg.wait_for_timeout(450)
    bt = pg.evaluate("Array.prototype.map.call(document.querySelectorAll('.kidcol[data-kid=\"k1\"] .rt .rt-title'), function(e){return e.textContent;})")
    check(any('방학 아침 산책' in t for t in bt) and all('토요일 축구' not in t for t in bt), '모드=방학: 방학 루틴 적용 (요일 루틴 없음)', bt)
    # weekday(수동) → 화요일은 화요일 그대로 (숙제 포함)
    pg.click('[data-set-mode="weekday"]')
    pg.wait_for_timeout(450)
    bt = pg.evaluate("Array.prototype.map.call(document.querySelectorAll('.kidcol[data-kid=\"k1\"] .rt .rt-title'), function(e){return e.textContent;})")
    check(any('숙제' in t for t in bt) and all('토요일 축구' not in t for t in bt), '모드=평일(수동): 화요일 요일 루틴 적용(숙제 포함)', bt)
    # auto 복귀
    pg.click('[data-set-mode="auto"]')
    pg.wait_for_timeout(400)
    st = state_of(pg)
    check(st['settings']['scheduleMode'] == 'auto', '모드=자동 복귀', st['settings']['scheduleMode'])
    pg.click('#settingsClose')
    pg.wait_for_timeout(200)

    # ipad에서도 3분류·모드 동작
    ctx_i = new_ctx(browser, 1024, 768, init_js=init_state_js(V13_STATE))
    pi = ctx_i.new_page()
    attach(pi, 'plan-ipad')
    pi.clock.install(time=T)
    pi.goto(URL + 'ipad.html', wait_until='networkidle')
    pi.wait_for_timeout(800)
    pi.click('#btnSettings')
    pi.wait_for_timeout(300)
    check(pi.locator('[data-sec-panel="morning"]').count() == 1 and pi.locator('.plan-ed[data-sec="evening"]').count() == 2 and pi.locator('[data-set-day]').count() == 7 and pi.locator('[data-set-mode]').count() == 4,
          'ipad 부모 설정: 3분류 패널 · 7일 칩 · 4모드 칩')
    pi.click('[data-set-day="sat"]')
    pi.wait_for_timeout(250)
    pi.click('[data-add-routine="day"]')
    pi.wait_for_timeout(250)
    pi.locator('.plan-ed[data-sec="day"]').last.locator('input[data-pi="title"]').fill('토요일 축구')
    pi.locator('.plan-ed[data-sec="day"]').last.locator('input[data-pi="title"]').dispatch_event('change')
    pi.wait_for_timeout(300)
    pi.click('[data-set-mode="weekend"]')
    pi.wait_for_timeout(400)
    bt_i = pi.evaluate("Array.prototype.map.call(document.querySelectorAll('.kidcol[data-kid=\"k1\"] .rt .rt-title'), function(e){return e.textContent;})")
    check(any('토요일 축구' in t for t in bt_i) and len(bt_i) == 5, 'ipad 모드=주말: 토요일 루틴(토요일 축구) 적용', bt_i)
    ctx_i.close()
    ctx.close()

    # =============================================================== 3) 자정 날짜 변경
    print('\n=== 3) 자정 날짜 변경 자동 전환 · 완료 초기화 · 날짜별 기록 보존 · 누적 포인트 ===')
    ctx = new_ctx(browser, 1280, 800, init_js=init_state_js({'v': 1, 'settings': {'nightAuto': False}}))
    pg = ctx.new_page()
    attach(pg, 'midnight')
    pg.clock.install(time=datetime.datetime(2026, 12, 22, 23, 59, 30))
    pg.goto(URL, wait_until='networkidle')
    pg.wait_for_timeout(800)
    pg.locator('.kidcol[data-kid="k1"] .rt').nth(0).locator('.rt-done').click()
    pg.wait_for_timeout(400)
    st = state_of(pg)
    check(st['kids'][0]['points'] == 10 and '1/4' in pg.locator('.kidcol[data-kid="k1"] [data-kdone]').inner_text(), '23:59 화요일: 첫째 1개 완료 +10P (1/4)', pg.locator('.kidcol[data-kid="k1"] [data-kdone]').inner_text())
    first_id = st['kids'][0]['routines'][0]['sourceId'] if st['kids'][0]['routines'] else None
    check(first_id and first_id in st['kids'][0]['completionsByDate'].get('2026-12-22', {}), 'completionsByDate["2026-12-22"] 기록 저장', list(st['kids'][0]['completionsByDate'].get('2026-12-22', {}).keys()))
    pg.clock.fast_forward(70000)   # → 2026-12-23 00:00:40 수요일
    pg.wait_for_timeout(400)
    date_txt = pg.inner_text('#clockDate')
    check('12월 23일 수요일' in date_txt, '자정 넘어 날짜 변경 (12월 23일 수요일)', date_txt)
    kd = pg.locator('.kidcol[data-kid="k1"] [data-kdone]').inner_text()
    st_in = pg.evaluate("JSON.parse(localStorage.getItem('fd_state_v1'))")
    check('0/4' in kd, '완료 체크 자동 초기화 (수요일 0/4)', kd)
    pts_txt = pg.locator('.kidcol[data-kid="k1"] .kpoints').inner_text().replace('\n', ' ')
    check('10' in pts_txt, '누적 포인트 유지 (10 P)', pts_txt)
    # 날짜별 기록: 새로고침(저장) 후에도 어제 기록 남아 있어야
    pg.reload(wait_until='networkidle')
    pg.wait_for_timeout(700)
    st2 = state_of(pg)
    check(st2['kids'][0]['points'] == 10 and first_id in st2['kids'][0].get('completionsByDate', {}).get('2026-12-22', {}) and not st2['kids'][0]['completionsByDate'].get('2026-12-23'),
          '새로고침 후: 날짜별 완료 기록 보존(어제) · 오늘(23일) 기록 없음 · 포인트 10 유지', 'p=%s' % st2['kids'][0]['points'])
    check('0/4' in pg.locator('.kidcol[data-kid="k1"] [data-kdone]').inner_text() and len(st2['kids'][0]['routines']) == 4, '수요일 루틴 자동 적용 (0/4)')
    # 오늘(수) 완료 추가 → 내일(목)로 넘어가도 유지
    pg.locator('.kidcol[data-kid="k1"] .rt').nth(0).locator('.rt-done').click()
    pg.wait_for_timeout(350)
    st3 = state_of(pg)
    check(st3['kids'][0]['points'] == 20 and len(st3['kids'][0]['completionsByDate'].get('2026-12-23', {})) == 1 and len(st3['kids'][0]['completionsByDate'].get('2026-12-22', {})) == 1,
          '날짜별 기록 누적 (22일 1개 · 23일 1개 · 포인트 20)', list(st3['kids'][0]['completionsByDate'].keys()))
    ctx.close()

    # =============================================================== 4) 중복 방지
    print('\n=== 4) 하루일정&준비물 ↔ 요일 루틴 중복 방지 ===')
    ctx = new_ctx(browser, 1280, 800)
    pg = ctx.new_page()
    attach(pg, 'dedupe')
    pg.clock.install(time=T)
    pg.goto(URL, wait_until='networkidle')
    pg.wait_for_timeout(800)
    pg.click('#btnSettings')
    pg.wait_for_timeout(300)
    # 화요일 숙제(k1r2) → 준비물 줄 k1sp2(준비물)에 연결
    sel = pg.locator('select[data-pi="linkedSupplyId"][data-pid="k1r2"]')
    check(sel.count() == 1, '루틴 행에 준비물 연결 선택칸(linkedSupplyId)')
    sel.select_option('k1sp2')
    pg.wait_for_timeout(350)
    st = state_of(pg)
    check(any(x.get('linkedSupplyId') == 'k1sp2' for x in st['kids'][0]['plan']['days']['tue']), 'linkedSupplyId=k1sp2 저장')
    # 같은 요일 같은 시간·제목 루틴 중복 등록 차단
    n_before = pg.locator('.plan-ed[data-sec="day"]').count()
    pg.click('[data-add-routine="day"]')
    pg.wait_for_timeout(250)
    n_after_add = pg.locator('.plan-ed[data-sec="day"]').count()
    pg.click('[data-add-routine="day"]')   # 같은 09:00 '새 루틴' 또 추가 → 차단
    pg.wait_for_timeout(300)
    n_after_dup = pg.locator('.plan-ed[data-sec="day"]').count()
    check(n_before == 1 and n_after_add == 2 and n_after_dup == 2 and '중복' in pg.inner_text('#toast'), '같은 시간·제목 루틴 중복 등록 차단', '%d→%d→%d' % (n_before, n_after_add, n_after_dup))
    # 방금 추가한 09:00 새 루틴은 삭제해서 원래(숙제 1개)로
    pg.locator('.plan-ed[data-sec="day"]').last.locator('[data-del-routine]').click()
    pg.wait_for_timeout(300)
    pg.click('#settingsClose')
    pg.wait_for_timeout(300)
    cell = pg.locator('.sup-row[data-kid="k1"][data-sid="k1sp2"] .sup-cell[data-day="tue"]')
    check(cell.get_attribute('data-linked') is not None and cell.locator('.sup-chk').count() == 1, '연결된 준비물 칸에 체크박스 + data-linked (연결 루틴 id)')
    cell.locator('.sup-chk').click()
    pg.wait_for_timeout(500)
    st = state_of(pg)
    rt = [r for r in st['kids'][0]['routines'] if r['sourceId'] == 'k1r2'][0]
    check(rt.get('doneOn') == '2026-12-22' and st['kids'][0]['points'] == 10 and '1/4' in pg.locator('.kidcol[data-kid="k1"] [data-kdone]').inner_text(),
          '준비물 체크 → 연결된 루틴 숙제 완료 공유(이중 완료 없음 · +10P 한 번)', '%s · %s' % (rt.get('doneOn'), pg.locator('.kidcol[data-kid="k1"] [data-kdone]').inner_text()))
    check(cell.get_attribute('data-checked') == '1' and pg.locator('.kidcol[data-kid="k1"] .rt.done').count() == 1 and pg.locator('.kidcol[data-kid="k1"] .rt').count() == 4,
          '보드에 같은 일정 이중 표시 없음 (숙제 1줄 · done 1)')
    # 루틴 완료 버튼으로 해제 → 준비물 체크도 함께 풀림
    pg.locator('.kidcol[data-kid="k1"] .rt.done .rt-done').click()
    pg.wait_for_timeout(450)
    cell2 = pg.locator('.sup-row[data-kid="k1"][data-sid="k1sp2"] .sup-cell[data-day="tue"]')
    check(cell2.get_attribute('data-checked') == '0' and state_of(pg)['kids'][0]['points'] == 0, '루틴 완료 취소 → 준비물 체크도 함께 해제 · 포인트 원복')
    ctx.close()

    # =============================================================== 5) 확대 시계 터치 상세 · 뷰포트
    print('\n=== 5) 24h 확대 시계 터치 상세 · 390×844 탭 · 1024×768 · 768×1024 ===')
    ctx = new_ctx(browser, 1024, 768)
    pg = ctx.new_page()
    attach(pg, 'v14-ipad3-shot')
    pg.clock.install(time=T)
    pg.goto(URL + 'ipad.html', wait_until='networkidle')
    pg.wait_for_timeout(900)
    dims = pg.evaluate("(() => { const d = document.querySelector('.kdial').getBoundingClientRect(); return {w: Math.round(d.width), h: Math.round(d.height), docH: document.documentElement.scrollHeight, docW: document.documentElement.scrollWidth, innerH: innerHeight, innerW: innerWidth, kl: (()=>{const k=document.querySelector('.klists'); return [k.clientHeight, k.scrollHeight];})()}; })()")
    check(dims['w'] >= 120 and dims['w'] == dims['h'], '아이패드 1024×768: 동그리 시계 1.5배 이상 확대 (82→132)', dims['w'])
    check(dims['docH'] <= dims['innerH'] + 1 and dims['docW'] <= dims['innerW'] + 1 and dims['kl'][1] <= dims['kl'][0] + 2, '아이패드 1024×768: 문서 넘침 없음 · 카드 내부 스크롤 불필요', str(dims['kl']))
    check(pg.locator('.dial-minnum').count() == 24 and pg.locator('.dial-hour').count() == 48 and pg.locator('.dial-dot').count() == 120 and pg.locator('.dial-legend').count() == 2,
          'ipad 시계 구성: 5분 숫자 24 · 시 48 · 1분 점 120 · 범례 2')
    pg.screenshot(path=os.path.join(OUT, 'v14_ipad3_1024x768.png'))
    print('  saved v14_ipad3_1024x768.png')
    # 시계 조각 터치 → 상세 팝오버
    pg.locator('.kidcol[data-kid="k1"] .dial-slice').first.click(force=True)
    pg.wait_for_timeout(400)
    pop_ok = pg.locator('#dialPop').is_visible() and pg.locator('#dialPopCard').is_visible()
    pop_txt = pg.inner_text('#dialPopCard') if pop_ok else ''
    check(pop_ok and ('기상 및 세수' in pop_txt) and ('분' in pop_txt) and ('출처' in pop_txt) and ('아침' in pop_txt), 'ipad 시계 조각 터치 → 상세 팝오버(활동명·시간·분류·출처)', pop_txt.replace('\n', ' ')[:90])
    pg.screenshot(path=os.path.join(OUT, 'v14_clock_detail.png'))
    print('  saved v14_clock_detail.png')
    pg.locator('#dialPopCard [data-pop-done]').click()
    pg.wait_for_timeout(450)
    check('1/4' in pg.locator('.kidcol[data-kid="k1"] [data-kdone]').inner_text() and '10' in pg.locator('.kidcol[data-kid="k1"] .kpoints').inner_text(), '팝오버 [✓ 완료] → 완료 처리 +10P')
    pg.locator('#dialPopCard [data-pop-close]').first.click()
    pg.wait_for_timeout(250)
    check(pg.locator('#dialPop').is_hidden(), '팝오버 닫기')
    ctx.close()

    # ipad 세로 768×1024
    ctx = new_ctx(browser, 768, 1024)
    pg = ctx.new_page()
    attach(pg, 'v14-ipad-portrait')
    pg.clock.install(time=T)
    pg.goto(URL + 'ipad.html', wait_until='networkidle')
    pg.wait_for_timeout(900)
    dims = pg.evaluate("(() => { const d = document.querySelector('.kdial').getBoundingClientRect(); const act = document.querySelector('.kidcol.active'); return {w: Math.round(d.width), docH: document.documentElement.scrollHeight, docW: document.documentElement.scrollWidth, innerH: innerHeight, innerW: innerWidth, active: act ? act.getAttribute('data-kid') : null, visCards: Array.prototype.filter.call(document.querySelectorAll('.kidcol'), function(e){ return e.getBoundingClientRect().height > 0; }).length}; })()")
    check(dims['w'] >= 180 and dims['docH'] <= dims['innerH'] + 1 and dims['docW'] <= dims['innerW'] + 1 and dims['active'] == 'k1' and dims['visCards'] == 1,
          'ipad 768×1024 세로: 큰 시계(196px) · 넘침 없음 · 활성 아이 카드 1개', str(dims))
    pg.screenshot(path=os.path.join(OUT, 'v14_ipad_portrait_768x1024.png'))
    print('  saved v14_ipad_portrait_768x1024.png')
    ctx.close()

    # 휴대폰 390×844 (index) — 아이별 탭 전환
    ctx = new_ctx(browser, 390, 844, mobile=True)
    pg = ctx.new_page()
    attach(pg, 'v14-phone')
    pg.clock.install(time=T)
    pg.goto(URL, wait_until='networkidle')
    pg.wait_for_timeout(900)
    tabs = pg.locator('#kidTabs button')
    check(tabs.count() == 4 and pg.locator('.kidcol.active').get_attribute('data-kid') == 'k1' and pg.locator('.kidcol:visible').count() == 1,
          '휴대폰 390×844: 탭 4개(첫째/둘째/엄마/가족) · 첫째 카드만 표시', pg.locator('#kidTabs').inner_text().replace('\n', ' '))
    pg.locator('#kidTabs button[data-tab="k2"]').click()
    pg.wait_for_timeout(400)
    check(pg.locator('.kidcol.active').get_attribute('data-kid') == 'k2' and pg.locator('.kidcol:visible').count() == 1 and '책 읽어주기' in pg.locator('.kidcol.active').inner_text(), '휴대폰: 둘째 탭 전환 → 둘째 카드 표시')
    check(pg.evaluate('document.documentElement.scrollWidth <= innerWidth + 1 && document.documentElement.scrollHeight <= innerHeight + 1'), '휴대폰 390×844: 가로·세로 넘침 없음')
    pg.screenshot(path=os.path.join(OUT, 'v14_phone_390x844.png'))
    print('  saved v14_phone_390x844.png')
    pg.locator('#kidTabs button[data-tab="k1"]').click()
    pg.wait_for_timeout(300)
    # 휴대폰에서 시계 조각 탭 → 상세
    pg.locator('.kidcol.active .dial-slice').first.click(force=True)
    pg.wait_for_timeout(350)
    check(pg.locator('#dialPop').is_visible() and '기상 및 세수' in pg.inner_text('#dialPopCard'), '휴대폰: 시계 조각 탭 → 상세 팝오버')
    pg.locator('#dialPopCard [data-pop-close]').last.click()
    pg.wait_for_timeout(200)
    ctx.close()

    # =============================================================== 6) PIN · 병합 · 알림 중복 방지
    print('\n=== 6) PIN 잠금 · 다기기 충돌 병합 · 알림 중복 방지 ===')
    ctx = new_ctx(browser, 1280, 800)
    pg = ctx.new_page()
    attach(pg, 'pin')
    pg.on('dialog', lambda d: d.accept())
    pg.clock.install(time=T)
    pg.goto(URL, wait_until='networkidle')
    pg.wait_for_timeout(700)
    pg.click('#btnSettings')
    pg.wait_for_timeout(250)
    check(pg.locator('#settingsTabs button[data-stab="lock"]').count() == 1, '설정 탭에 🔒 잠금·보안 존재')
    pg.click('#settingsTabs button[data-stab="lock"]')
    pg.wait_for_timeout(250)
    check(pg.locator('#lockPanel').count() == 1 and pg.locator('#pinNew').count() == 1 and 'PIN' in pg.inner_text('#settingsBody'), '잠금·보안 패널 (PIN 미설정 안내 + 설정 폼)')
    pg.fill('#pinNew', '1234')
    pg.fill('#pinNew2', '1234')
    pg.click('[data-pin-set]')
    pg.wait_for_timeout(350)
    pin_raw = pg.evaluate("localStorage.getItem('fd_pin_v1')")
    pin_obj = json.loads(pin_raw) if pin_raw else {}
    check(bool(pin_obj.get('hash')) and len(pin_obj.get('hash', '')) == 64 and bool(pin_obj.get('salt')) and '1234' not in pin_raw,
          'PIN 저장: 평문 없음 · 솔트 + SHA-256 해시(64자)', 'algo=%s len=%d' % (pin_obj.get('algo'), len(pin_obj.get('hash', ''))))
    st_txt = pg.evaluate("localStorage.getItem('fd_state_v1')")
    check('1234' not in st_txt and pin_obj.get('hash', 'x') not in st_txt, 'PIN 해시는 동기화·백업 state 에 포함되지 않음 (기기 전용)')
    # 잠금·보안 패널: 새 연결 코드 후보 생성(라이브 방 코드는 안 건드림)
    pg.click('[data-regen-code]')
    pg.wait_for_timeout(250)
    new_room = pg.input_value('#newRoomOut')
    check(len(new_room) == 24 and pg.evaluate("localStorage.getItem('fd_sync_room_v1')") is None, '새 연결 코드 후보 24자 생성 (기존 연결 없음 · 자동 변경 안 함)', new_room[:8] + '…')
    pg.click('[data-regen-cancel]')
    pg.wait_for_timeout(200)
    pg.click('#settingsClose')
    pg.wait_for_timeout(200)
    # 새로고침 → 설정 열면 PIN 게이트
    pg.reload(wait_until='networkidle')
    pg.wait_for_timeout(700)
    pg.click('#btnSettings')
    pg.wait_for_timeout(300)
    check(pg.locator('[data-pingate]').count() == 1 and 'locked' in (pg.get_attribute('#settingsTabs', 'class') or ''), 'PIN 설정 후 부모 설정 열면 PIN 게이트')
    pg.screenshot(path=os.path.join(OUT, 'v14_pin_gate.png'))
    print('  saved v14_pin_gate.png')
    for k in ['0', '0', '0', '0']:
        pg.locator('[data-pin-key="%s"]' % k).click()
        pg.wait_for_timeout(90)
    pg.wait_for_timeout(250)
    check(pg.locator('[data-pingate]').count() == 1 and 'PIN' in pg.inner_text('#toast'), '틀린 PIN 0000 → 게이트 유지 + 안내 토스트', pg.inner_text('#toast')[:30])
    for k in ['1', '2', '3', '4']:
        pg.locator('[data-pin-key="%s"]' % k).click()
        pg.wait_for_timeout(90)
    pg.wait_for_timeout(350)
    check(pg.locator('[data-pingate]').count() == 0 and pg.locator('#settingsTabs.locked').count() == 0 and '아이 선택' in pg.inner_text('#settingsBody'), '올바른 PIN 1234 → 부모 설정 열림')
    # PIN 해제
    pg.click('#settingsTabs button[data-stab="lock"]')
    pg.wait_for_timeout(250)
    pg.click('[data-pin-remove]')
    pg.wait_for_timeout(350)
    check(pg.evaluate("localStorage.getItem('fd_pin_v1')") is None, 'PIN 잠금 해제 → 해시 삭제')
    pg.click('#settingsClose')
    pg.wait_for_timeout(200)
    pg.click('#btnSettings')
    pg.wait_for_timeout(300)
    check(pg.locator('[data-pingate]').count() == 0 and '아이 선택' in pg.inner_text('#settingsBody'), '해제 후에는 PIN 없이 부모 설정 바로 열림')
    ctx.close()

    # ---- 병합: 순수 mergeStates (LWW · tombstone · 날짜별 완료) ----
    ctx = new_ctx(browser, 1280, 800)
    pg = ctx.new_page()
    pg.goto(URL, wait_until='networkidle')
    pg.wait_for_timeout(600)
    mres = pg.evaluate("""() => {
      const FD = window.FDV14;
      const mk = () => JSON.parse(JSON.stringify(FD.mergeStates(JSON.parse(localStorage.getItem('fd_state_v1')), JSON.parse(localStorage.getItem('fd_state_v1')))));
      const a = mk(), b = mk();
      a.supplies.k1[0].mon = '로컬월'; a.supplies.k1[0].du = { mon: 200 }; a.supplies.k1[0].u = 200;
      b.supplies.k1[0].mon = '원격월'; b.supplies.k1[0].du = { mon: 100 }; b.supplies.k1[0].u = 100;
      b.supplies.k1[0].tue = '원격화'; b.supplies.k1[0].du.tue = 300; b.supplies.k1[0].u = 300;
      const m = FD.mergeStates(a, b);
      return {
        mon: m.supplies.k1[0].mon, tue: m.supplies.k1[0].tue,
        aMon: a.supplies.k1[0].mon, bTue: b.supplies.k1[0].tue
      };
    }""")
    check(mres['mon'] == '로컬월' and mres['tue'] == '원격화' and mres['aMon'] == '로컬월' and mres['bTue'] == '원격화',
          'LWW: 같은 칸은 최신 타임스탬프 우선 · 서로 다른 칸은 양쪽 다 보존', str(mres))
    mres2 = pg.evaluate("""() => {
      const FD = window.FDV14;
      const s0 = JSON.parse(localStorage.getItem('fd_state_v1'));
      const a = JSON.parse(JSON.stringify(s0)), b = JSON.parse(JSON.stringify(s0));
      // 서로 다른 항목: A는 k1 루틴 morning에 추가, B는 k2 저녁에 추가 + A는 k1 완료, B는 k2 완료
      a.kids[0].plan.morning.push(FD.newSourceItem({ id: 'ak1', time: '06:30', title: 'A가 추가', min: 10, category: '생활', u: 500 }));
      b.kids[1].plan.evening.push(FD.newSourceItem({ id: 'bk1', time: '20:30', title: 'B가 추가', min: 15, category: '생활', u: 500 }));
      a.kids[0].completionsByDate['2026-12-22'] = { k1r1: 100 };
      b.kids[1].completionsByDate['2026-12-22'] = { k2r1: 100 };
      // tombstone: A가 k1 숙제(요일, k1r2) 삭제 (u 900)
      b.tombstones['routine:day:mon:k1r2'] = 900;
      const m = FD.mergeStates(a, b);
      const titles = (arr) => arr.map(x => x.title);
      return {
        aIn: titles(m.kids[0].plan.morning).includes('A가 추가'),
        bIn: titles(m.kids[1].plan.evening).includes('B가 추가'),
        c1: !!m.kids[0].completionsByDate['2026-12-22'].k1r1,
        c2: !!m.kids[1].completionsByDate['2026-12-22'].k2r1,
        monGone: !m.kids[0].plan.days.mon.some(x => x.id === 'k1r2'),
        tueStill: m.kids[0].plan.days.tue.some(x => x.id === 'k1r2')
      };
    }""")
    check(all(mres2.values()), '병합: 양쪽 추가 항목·양쪽 완료 기록 보존 + 삭제 tombstone(월요일 숙제만) 적용 · 화요일은 유지', str(mres2))
    ctx.close()

    # ---- 병합: 두 기기 실제 동시 수정 (모의 Firebase REST) ----
    CLOUD = {'store': None, 'puts': []}

    def make_fb_route(block_ref):
        def _route(route):
            rq = route.request
            if block_ref['block']:
                route.abort()
                return
            if rq.method == 'OPTIONS':
                route.fulfill(status=204, headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS', 'Access-Control-Allow-Headers': 'content-type'})
            elif rq.method == 'PUT':
                try:
                    CLOUD['store'] = json.loads(rq.post_data or '{}')
                    CLOUD['puts'].append(CLOUD['store'])
                except Exception:
                    pass
                route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=rq.post_data or '{}')
            else:
                route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(CLOUD['store']))
        return _route

    ROOM = 'testroomv14merge01'
    init_room = """
      try {
        if (!localStorage.getItem('fd_sync_room_v1')) localStorage.setItem('fd_sync_room_v1', '%s');
      } catch (e) {}
    """ % ROOM
    block_ref = {'block': False}
    ctxA = new_ctx(browser, 1280, 800, init_js=init_room)
    ctxB = new_ctx(browser, 1024, 768, init_js=init_room)
    ctxA.route(re.compile(r'firebasedatabase\.app'), make_fb_route(block_ref))
    ctxB.route(re.compile(r'firebasedatabase\.app'), make_fb_route(block_ref))
    A = ctxA.new_page(); B = ctxB.new_page()
    attach(A, 'mergeA'); attach(B, 'mergeB')
    A.clock.install(time=T); B.clock.install(time=T)
    A.goto(URL, wait_until='networkidle'); A.wait_for_timeout(1200)
    B.goto(URL + 'ipad.html', wait_until='networkidle'); B.wait_for_timeout(1200)
    check(CLOUD['store'] is not None and CLOUD['store'].get('v') == 2, '모의 Firebase: 첫 연결 PUT (v2 페이로드)', CLOUD['store'].get('v') if CLOUD['store'] else None)
    # 네트워크 차단 상태에서 두 기기가 서로 다른 칸을 수정
    block_ref['block'] = True
    A.locator('.sup-row[data-kid="k1"][data-sid="k1sp2"] .sup-cell[data-day="tue"]').click()
    A.wait_for_timeout(200)
    A.locator('.sup-input').fill('A가 적은 물병')
    A.keyboard.press('Enter')
    A.wait_for_timeout(200)
    B.locator('.sup-row[data-kid="k1"][data-sid="k1sp2"] .sup-cell[data-day="wed"]').click()
    B.wait_for_timeout(200)
    B.locator('.sup-input').fill('B가 적은 줄넘기')
    B.keyboard.press('Enter')
    B.wait_for_timeout(200)
    stA = state_of(A); stB = state_of(B)
    check(stA['supplies']['k1'][1]['tue'] == 'A가 적은 물병' and stA['supplies']['k1'][1]['wed'] == '줄넘기'
          and stB['supplies']['k1'][1]['wed'] == 'B가 적은 줄넘기' and stB['supplies']['k1'][1]['tue'] == '',
          '동시 수정 직전: A는 화요일만 · B는 수요일만 바뀐 상태 (서로 다름)')
    # 네트워크 복구 → A 반영(폴링/탭복귀) → A 업로드 → B 반영 → B 업로드(머지) → A 반영
    block_ref['block'] = False
    B.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    B.wait_for_timeout(1700)
    A.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    A.wait_for_timeout(1700)
    B.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    B.wait_for_timeout(1700)
    A.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    A.wait_for_timeout(1700)
    srv = CLOUD['store']['data'] if CLOUD['store'] else {}
    sv_tue = srv.get('supplies', {}).get('k1', [{}, {}])[1].get('tue')
    sv_wed = srv.get('supplies', {}).get('k1', [{}, {}])[1].get('wed')
    check(sv_tue == 'A가 적은 물병' and sv_wed == 'B가 적은 줄넘기', '충돌 병합: 실서버에 양쪽 수정 모두 보존', 'tue=%s wed=%s' % (sv_tue, sv_wed))
    a_tue = A.locator('.sup-row[data-kid="k1"][data-sid="k1sp2"] .sup-cell[data-day="tue"]').inner_text().strip()
    a_wed = A.locator('.sup-row[data-kid="k1"][data-sid="k1sp2"] .sup-cell[data-day="wed"]').inner_text().strip()
    b_tue = B.locator('.sup-row[data-kid="k1"][data-sid="k1sp2"] .sup-cell[data-day="tue"]').inner_text().strip()
    b_wed = B.locator('.sup-row[data-kid="k1"][data-sid="k1sp2"] .sup-cell[data-day="wed"]').inner_text().strip()
    check(a_tue == 'A가 적은 물병' and a_wed == 'B가 적은 줄넘기' and b_tue == 'A가 적은 물병' and b_wed == 'B가 적은 줄넘기',
          '두 기기 모두 최종적으로 양쪽 수정을 보존 (A: %s/%s · B: %s/%s)' % (a_tue, a_wed, b_tue, b_wed))
    check(state_of(A)['kids'][0]['points'] == state_of(B)['kids'][0]['points'] == 0 and len(state_of(A)['kids']) == 2, '병합 후에도 다른 데이터(포인트·아이) 유실 없음')
    ctxA.close(); ctxB.close()

    # ---- 알림 중복 방지: notifiedKeys ----
    notify_state = {'v': 1, 'momItems': [
        {'id': 'mt1', 'time': '15:40', 'title': '알림 확인용 일정', 'category': '일정', 'remindBefore': 10, 'repeatDays': 'all', 'done': False, 'doneOn': None, 'note': ''}]}
    ctx = new_ctx(browser, 1280, 800, init_js=init_state_js(notify_state))
    pg = ctx.new_page()
    attach(pg, 'notify')
    pg.clock.install(time=datetime.datetime(2026, 12, 22, 15, 29, 50))
    pg.goto(URL, wait_until='networkidle')
    pg.wait_for_timeout(700)
    pg.clock.fast_forward(20000)   # 15:30:10 → 알림 시각(15:30)
    pg.wait_for_timeout(400)
    shown = pg.locator('#momAlert').is_visible()
    notified = state_of(pg).get('notified', {})
    nkeys = [k for k in notified if 'mt1' in k]
    check(shown and len(nkeys) == 1 and nkeys[0].startswith('2026-12-22|mt1|mom-'), '엄마 일정 알림 1회 표시 + notifiedKeys 기록', nkeys)
    pg.locator('#momAlertOk').click()
    pg.wait_for_timeout(250)
    # 새로고침(다른 기기와 같은 상태) → 같은 시각 다시 지나도 중복 알림 없음
    pg.reload(wait_until='networkidle')
    pg.wait_for_timeout(500)
    pg.clock.fast_forward(5000)
    pg.wait_for_timeout(400)
    check(pg.locator('#momAlert').is_hidden() and len([k for k in state_of(pg).get('notified', {}) if 'mt1' in k]) == 1, '새로고침·재개 후 같은 알림 중복 발송 차단')
    ctx.close()

    browser.close()

app_server.shutdown()

print('\n=== 콘솔 에러 ===')
print('console errors:', len(console_errors), console_errors[:10])
print('page errors:', len(page_errors), page_errors[:10])
check(len(console_errors) == 0 and len(page_errors) == 0, '콘솔·페이지 에러 0건')

passed = sum(1 for ok, _, _ in RESULTS if ok)
total = len(RESULTS)
print('\n================ V1.4 TEST: %d/%d PASS ================' % (passed, total))
if passed != total:
    print('\n'.join('  FAIL: ' + l + (' → ' + str(e) if e != '' else '') for ok, l, e in RESULTS if not ok))
    sys.exit(1)
