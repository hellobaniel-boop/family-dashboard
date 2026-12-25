# -*- coding: utf-8 -*-
"""우리집 가족 대시보드 V1.5.16 (sw v37) 검증
  - 엄마 일정 기본 없음([]) · 삭제 tombstone(되살아남 0) · 예전 저장분/공유코드 기본 없음
  - 아이 미션 요일별 반복(days) · 이 날짜만(date) · 캘린더에서 아이별 추가/편집/삭제
  - 루틴 저장 슬롯 [1][2][3] (아이별 · 루틴 블록별 독립)
  - Firebase LWW 병합(mergeStates) 호환 · iPad ES5 동등 동작
실행:
  LD_LIBRARY_PATH=/workspace/.chromedeps/usr/lib/x86_64-linux-gnu python3 work/family-tablet-dashboard/tools/test_v37_mom_kid_slots.py
"""
import datetime
import functools
import http.server
import json
import os
import re
import socketserver
import threading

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


class _StaticHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


socketserver.ThreadingTCPServer.allow_reuse_address = True
app_server = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(_StaticHandler, directory=ROOT))
app_server.daemon_threads = True
APP_PORT = app_server.server_address[1]
threading.Thread(target=app_server.serve_forever, daemon=True).start()
URL = 'http://127.0.0.1:%d/' % APP_PORT

console_errors = []
page_errors = []


def attach(page, tag):
    page.on('console', lambda m: console_errors.append((tag, m.text)) if m.type == 'error' else None)
    page.on('pageerror', lambda e: page_errors.append((tag, str(e))))


OM_MOCK = json.dumps({'current': {'time': '2026-12-22T15:15', 'temperature_2m': 4.4, 'apparent_temperature': 2.0, 'weather_code': 2, 'relative_humidity_2m': 50}, 'daily': {'temperature_2m_max': [6.6], 'temperature_2m_min': [-3.3], 'precipitation_probability_max': [10]}})
WJ_BASE = json.load(open(os.path.join(ROOT, 'weather.json'), encoding='utf-8'))


def wj_for(when):
    w = json.loads(json.dumps(WJ_BASE))
    dk = when.strftime('%Y-%m-%d')
    w['date'] = dk
    w['time'] = when.strftime('%H:%M')
    w['generatedAt'] = when.strftime('%Y-%m-%dT%H:%M:00+09:00')
    w['generatedAtKst'] = when.strftime('%Y-%m-%d %H:%M KST')
    cur = w.get('current', {})
    cur['time'] = when.strftime('%Y-%m-%dT%H:%M')
    w['current'] = cur
    dl = w.get('daily', {})
    dl['time'] = [dk] * len(dl.get('time', [dk]))
    w['daily'] = dl
    return json.dumps(w, ensure_ascii=False)


def fresh_page(browser, file, when, mode='kids', seed=None, w=1024, h=678, dlg=None):
    ctx = browser.new_context(viewport={'width': w, 'height': h}, locale='ko-KR', timezone_id='Asia/Seoul')
    ctx.route('https://api.open-meteo.com/**', lambda route: route.fulfill(status=200, content_type='application/json', body=OM_MOCK))
    ctx.route('**/weather.json*', lambda route: route.fulfill(status=200, content_type='application/json', body=wj_for(when)))
    if seed is not None:
        js = "try { if (!localStorage.getItem('fd_state_v1')) localStorage.setItem('fd_state_v1', %s); } catch (e) {}" % json.dumps(json.dumps(seed, ensure_ascii=False))
        ctx.add_init_script(js)
    page = ctx.new_page()
    attach(page, '%s %dx%d %s' % (file, w, h, mode))
    if dlg is not None:
        def on_dialog(d):
            dlg.append(d.message)
            d.accept()
        page.on('dialog', on_dialog)
    page.clock.install(time=when)
    page.goto(URL + file, wait_until='networkidle')
    page.wait_for_timeout(600)
    if mode == 'mom':
        page.click('#btnMomMode')
        page.wait_for_timeout(250)
    return ctx, page


def state_of(page):
    return page.evaluate("() => JSON.parse(localStorage.getItem('fd_state_v1') || '{}')")


def titles_sel(page, sel):
    return [t.strip() for t in page.locator(sel).all_inner_texts()]


T_1222 = datetime.datetime(2026, 12, 22, 15, 29, 0)   # 화요일
T_1225 = datetime.datetime(2026, 12, 25, 17, 50, 0)   # 금요일(성탄절)

# ================================================================ 1) 정적 검사
print('\n=== 1) 정적 검사 — 버전 · 기본 없음 · tombstone · days · routineSlots · 개인정보 ===')
src_app = open(os.path.join(ROOT, 'src', 'app.js'), encoding='utf-8').read()
src_ipad = open(os.path.join(ROOT, 'src', 'ipad.app.js'), encoding='utf-8').read()
src_core = open(os.path.join(ROOT, 'src', 'v14core.js'), encoding='utf-8').read()
sw_txt = open(os.path.join(ROOT, 'sw.js'), encoding='utf-8').read()
index_html = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
ipad_html = open(os.path.join(ROOT, 'ipad.html'), encoding='utf-8').read()

check("APP_VERSION = '1.5.16'" in src_app and "APP_VERSION = '1.5.16 (iPad · iOS 9)'" in src_ipad, '버전 1.5.16 (index · ipad)')
check("const VERSION = 'v37'" in sw_txt, 'sw.js VERSION v37')
for nm, s in (('app.js', src_app), ('ipad.app.js', src_ipad)):
    check('MOM_DEFAULT_ITEMS = [];' in s, '%s: 기본 엄마 일정 MOM_DEFAULT_ITEMS = []' % nm)
    check('tombstoneMomItem' in s and "state.tombstones['mom:' + " in s, '%s: 엄마 일정 삭제 시 tombstone 기록' % nm)
    check("out.momItems = out.momItems.filter(it => !(+out.tombstones['mom:' + it.id] > (+it.u || 0)))" in s or "if (+out.tombstones['mom:' + mt.id] > (+mt.u || 0)) continue;" in s,
          '%s: 로드 때 tombstone 된 엄마 일정 제거' % nm)
    check(all(k in s for k in ['routineSlots', 'routineSlotBarHTML', 'saveRoutineSlot', 'applyRoutineSlot', 'data-rslot', 'data-rp-day', 'data-rp-quick', 'openKidMissionModal', 'deleteKidMission', 'data-km-add']),
          '%s: 요일 pills · 루틴 슬롯 · 아이 미션 캘린더/모달 코드 존재' % nm)
check(all(k in src_core for k in ['function normDays', 'function itemOnWeekday', 'function daysLabel', 'function setItemDays', 'function mergeSlotMap', 'FD.itemOnWeekday', 'FD.daysLabel', 'FD.setItemDays']),
      'v14core: days 모델 · 사이클 합성 필터 · 합계 라벨 · 루틴 슬롯 병합(mergeSlotMap)')
check("mergeSlotMap(a.routineSlots, b.routineSlots)" in src_core, 'v14core mergeStates: routineSlots 키별 LWW 병합')
check("routineSlots: s.routineSlots || {}" in src_app and "routineSlots: s.routineSlots || {}" in src_ipad, 'stateContentKey: routineSlots 포함 (동기화 비교)')
check('id="kidMissionModal"' in index_html and 'id="kidMissionModal"' in ipad_html, 'index · ipad: kidMissionModal 마크업')
# 개인정보/방 코드 0건
room_code = os.environ.get('FAMILY_ROOM_CODE', '')
check(all(re.search(r'firebasedatabase\.app/rooms/[A-Za-z0-9_-]{16,}', x) is None for x in (index_html, ipad_html, sw_txt, src_app, src_ipad, src_core))
      and (not room_code or all(room_code not in x for x in (index_html, ipad_html, sw_txt, src_app, src_ipad, src_core))),
      '공개 산출물에 실제 방 코드/방 URL 0건')
check(all(x not in index_html.replace('하원 시간', '') for x in ['은율', '스코프', '다산초']), '공개 index.html 에 실제 이름·학원명 0건')

_pw = sync_playwright().start()
browser = _pw.chromium.launch(headless=True, args=['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'])

# ================================================================ 2) 기본 엄마 일정 = 없음
print('\n=== 2) 기본 엄마 일정 없음([]) — 새 기기 · 예전 저장분 · 모든 날짜 0개 ===')
for file in ['index.html', 'ipad.html']:
    tag = 'index' if file == 'index.html' else 'ipad'
    ctx, page = fresh_page(browser, file, T_1225, mode='kids')
    st = state_of(page)
    check(st.get('momItems') == [], '%s 새 기기: state.momItems == [] (기본 4개 없음)' % tag, st.get('momItems'))
    check(page.inner_text('#momTodaySum').strip() == '0/0', '%s 좌측 엄마 합계 0/0' % tag, page.inner_text('#momTodaySum'))
    check(page.locator('#momTodayList .mt-row').count() == 0 and page.locator('#momTodayPanel .mt-empty').count() == 1 and '오늘 등록된 엄마 일정이 없어요' in page.inner_text('#momTodayPanel .mt-empty'),
          '%s: 엄마 카드 빈 목록 안내(일정 없음)' % tag, page.inner_text('#momTodayPanel').replace('\n', ' ')[:80])
    body_txt = page.inner_text('body')
    check(not any(t in body_txt for t in ['등원 준비', '하원 시간', '오늘의 집안일', '저녁 준비']), '%s: 예전 샘플 4개가 화면에 0개' % tag)
    # 달력 — 어떤 날짜도 엄마 일정 0개
    page.click('#openFamilyCalBtn'); page.wait_for_timeout(350)
    mom_rows = {}
    for dk in ['2026-12-20', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-31']:
        page.click('#fcalGrid [data-fcal-date="%s"]' % dk); page.wait_for_timeout(180)
        mom_rows[dk] = page.locator('#fcalDetail .fcal-row[data-fcal-rowcat="mom"]').count()
    check(all(v == 0 for v in mom_rows.values()), '%s: 달력 모든 날짜(5일) 엄마 일정 0개' % tag, mom_rows)
    page.keyboard.press('Escape'); page.wait_for_timeout(200)
    # 엄마 일정 탭 패널 — 빈 안내 (ui.activeTab = mom 으로 열어 확인)
    page.evaluate("() => { const s = JSON.parse(localStorage.getItem('fd_state_v1')); s.ui.activeTab = 'mom'; localStorage.setItem('fd_state_v1', JSON.stringify(s)); }")
    page.reload(wait_until='networkidle'); page.wait_for_timeout(650)
    if page.locator('#momPanel .mom-empty').count():
        check('아직 엄마 일정이 없어요' in page.inner_text('#momPanel .mom-empty') and '0/0' in page.inner_text('#momSummary') and page.locator('#momList .mrow').count() == 0,
              '%s: 엄마 일정 탭 — 빈 안내 · 오늘 완료 0/0 · 목록 0' % tag, page.inner_text('#momSummary'))
    else:
        check(False, '%s: 엄마 일정 탭 빈 안내 없음' % tag)
    page.click('#btnKidsMode'); page.wait_for_timeout(200)
    page.evaluate("() => { const s = JSON.parse(localStorage.getItem('fd_state_v1')); s.ui.activeTab = s.kids[0].id; localStorage.setItem('fd_state_v1', JSON.stringify(s)); }")
    page.reload(wait_until='networkidle'); page.wait_for_timeout(500)
    # 예전 저장분(momItems 없음) → 기본 4개 재주입 없이 빈 목록
    page.evaluate("() => { const s = JSON.parse(localStorage.getItem('fd_state_v1')); delete s.momItems; localStorage.setItem('fd_state_v1', JSON.stringify(s)); }")
    page.reload(wait_until='networkidle'); page.wait_for_timeout(600)
    st2 = state_of(page)
    check(st2.get('momItems') == [], '%s 예전 저장분(momItems 없음) → 빈 목록으로 마이그레이션(샘플 재주입 0)' % tag, st2.get('momItems'))
    # 빈 배열도 그대로 유지
    page.reload(wait_until='networkidle'); page.wait_for_timeout(500)
    check(state_of(page).get('momItems') == [] and page.inner_text('#momTodaySum').strip() == '0/0', '%s 새로고침 후에도 0개 유지' % tag)
    ctx.close()

# ================================================================ 3) 엄마 일정 삭제 — tombstone · 되살아남 0
print('\n=== 3) 엄마 일정 삭제 — 즉시 삭제 · 새로고침 유지 · Firebase LWW 병합에도 되살아남 0 ===')
for file in ['index.html', 'ipad.html']:
    tag = 'index' if file == 'index.html' else 'ipad'
    # 기준 상태(기본) 를 먼저 읽어 샘플 엄마 일정 4개를 심은 저장분 만들기
    c0, p0 = fresh_page(browser, file, T_1222, mode='kids')
    base = state_of(p0); c0.close()
    base['momItems'] = [
        {"id": "m1", "time": "08:30", "title": "등원 준비", "category": "등원", "remindBefore": 10, "repeatDays": "all", "date": "", "done": False, "doneOn": None, "note": "", "u": 0},
        {"id": "m2", "time": "15:30", "title": "하원 시간", "category": "하원", "remindBefore": 30, "repeatDays": "all", "date": "", "done": False, "doneOn": None, "note": "", "u": 0},
        {"id": "m3", "time": "11:00", "title": "오늘의 집안일", "category": "살림", "remindBefore": 0, "repeatDays": "all", "date": "", "done": False, "doneOn": None, "note": "", "u": 0},
        {"id": "m4", "time": "17:00", "title": "저녁 준비", "category": "일정", "remindBefore": 0, "repeatDays": "all", "date": "", "done": False, "doneOn": None, "note": "", "u": 0},
    ]
    dlg = []
    ctx, page = fresh_page(browser, file, T_1222, mode='mom', seed=base, dlg=dlg)
    check(page.inner_text('#momTodaySum').strip() == '0/4', '%s 삭제 전: 엄마 일정 4개 (0/4)' % tag, page.inner_text('#momTodaySum'))
    page.locator('#momTodayPanel [data-mt-all]').click(); page.wait_for_timeout(300)
    check(page.locator('#momChecklistModal .ml-row').count() == 4 and page.locator('#momChecklistModal .ml-del').count() == 4,
          '%s 전체 보기 모달: 일정 4개 · 각 행 삭제(✕) 버튼' % tag)
    # 3-1 직접 삭제(✕) — tombstone 기록
    page.locator('#momChecklistModal .ml-row[data-mid="m1"] .ml-del').click(); page.wait_for_timeout(450)
    st = state_of(page)
    check(len(dlg) == 1 and '등원 준비' in dlg[0] and '삭제할까요' in dlg[0], '%s 삭제 확인창 문구' % tag, dlg)
    check([x['title'] for x in st['momItems']] == ['하원 시간', '오늘의 집안일', '저녁 준비'] and st.get('tombstones', {}).get('mom:m1', 0) > 0,
          '%s 삭제 즉시: state.momItems 3개 · tombstones[mom:m1] 기록' % tag, (st.get('tombstones', {}).get('mom:m1'), len(st['momItems'])))
    check(page.locator('#momChecklistModal .ml-row').count() == 3 and page.inner_text('#momTodaySum').strip() == '0/3', '%s 모달·합계 즉시 3개' % tag)
    # 3-2 새로고침 뒤에도 그대로
    page.keyboard.press('Escape'); page.wait_for_timeout(200)
    page.reload(wait_until='networkidle'); page.wait_for_timeout(650)
    st = state_of(page)
    check([x['id'] for x in st['momItems']] == ['m2', 'm3', 'm4'] and page.inner_text('#momTodaySum').strip() == '0/3',
          '%s 새로고침 후에도 삭제 유지(m1 없음)' % tag, [x['id'] for x in st['momItems']])
    # 3-3 Firebase LWW 병합 — 옛 사본(4개, u=0)과 합쳐도 m1 이 되살아나지 않음
    mg = page.evaluate("""() => {
      const local = JSON.parse(localStorage.getItem('fd_state_v1'));
      const remote = JSON.parse(JSON.stringify(local));
      remote.momItems = [
        { id: 'm1', time: '08:30', title: '등원 준비', category: '등원', remindBefore: 10, repeatDays: 'all', date: '', done: false, doneOn: null, note: '', u: 0 },
        { id: 'm2', time: '15:30', title: '하원 시간', category: '하원', remindBefore: 30, repeatDays: 'all', date: '', done: false, doneOn: null, note: '', u: 0 },
        { id: 'm3', time: '11:00', title: '오늘의 집안일', category: '살림', remindBefore: 0, repeatDays: 'all', date: '', done: false, doneOn: null, note: '', u: 0 },
        { id: 'm4', time: '17:00', title: '저녁 준비', category: '일정', remindBefore: 0, repeatDays: 'all', date: '', done: false, doneOn: null, note: '', u: 0 },
      ];
      remote.tombstones = {};
      const merged = window.FDV14.mergeStates(JSON.parse(JSON.stringify(local)), remote);
      return { ids: merged.momItems.map(x => x.id), tb: merged.tombstones['mom:m1'] || 0 };
    }""")
    check(mg['ids'] == ['m2', 'm3', 'm4'] and mg['tb'] > 0, '%s FD.mergeStates: 옛 사본과 병합해도 삭제한 m1 되살아남 0' % tag, mg)
    # 3-4 편집 모달의 [삭제] 버튼으로 삭제 (m2)
    page.locator('#momTodayPanel [data-mt-all]').click(); page.wait_for_timeout(250)
    page.locator('#momChecklistModal .ml-row[data-mid="m2"] .ml-edit').click(); page.wait_for_timeout(300)
    check(page.locator('#momEditModal').is_visible() and page.locator('#momEditBody [data-mom-edit-del]').count() == 1, '%s 편집 모달 열림 · 삭제 버튼 존재' % tag)
    page.click('#momEditBody [data-mom-edit-del]'); page.wait_for_timeout(400)
    st = state_of(page)
    check([x['id'] for x in st['momItems']] == ['m3', 'm4'] and st['tombstones'].get('mom:m2', 0) > 0, '%s 편집 모달 [삭제] → m2 삭제 · tombstone 기록' % tag, st['tombstones'].get('mom:m2'))
    # 3-5 엄마 일정 탭 행의 ✕ 로 삭제 (m3)
    page.keyboard.press('Escape'); page.wait_for_timeout(200)
    page.evaluate("() => { const s = JSON.parse(localStorage.getItem('fd_state_v1')); s.ui.activeTab = 'mom'; localStorage.setItem('fd_state_v1', JSON.stringify(s)); }")
    page.reload(wait_until='networkidle'); page.wait_for_timeout(650)
    if page.locator('#momPanel .mrow[data-mid="m3"] .mr-del').count():
        page.locator('#momPanel .mrow[data-mid="m3"] .mr-del').click(); page.wait_for_timeout(400)
    st = state_of(page)
    check([x['id'] for x in st['momItems']] == ['m4'] and st['tombstones'].get('mom:m3', 0) > 0, '%s 엄마 일정 탭 ✕ → m3 삭제 · tombstone 기록' % tag, [x['id'] for x in st['momItems']])
    page.click('#btnKidsMode'); page.wait_for_timeout(200)
    page.evaluate("() => { const s = JSON.parse(localStorage.getItem('fd_state_v1')); s.ui.activeTab = s.kids[0].id; localStorage.setItem('fd_state_v1', JSON.stringify(s)); }")
    page.reload(wait_until='networkidle'); page.wait_for_timeout(650)
    st = state_of(page)
    check([x['id'] for x in st['momItems']] == ['m4'] and page.inner_text('#momTodaySum').strip() == '0/1', '%s 새로고침 후 삭제 3건 모두 유지' % tag, page.inner_text('#momTodaySum'))
    ctx.close()

# ================================================================ 4) 아이 미션 요일별 반복(days)
print('\n=== 4) 아이 미션 요일별 반복 — days 저장 · 오늘의 미션 필터 · 다른 날짜 합성 ===')
for file in ['index.html', 'ipad.html']:
    tag = 'index' if file == 'index.html' else 'ipad'
    ctx, page = fresh_page(browser, file, T_1222, mode='kids')
    check(titles_sel(page, '.kidcol[data-kid="k1"] .rt-title') == ['기상 및 세수', '숙제', '저녁 먹기', '독서'], '%s 화요일 기본 미션 4개' % tag, titles_sel(page, '.kidcol[data-kid="k1"] .rt-title'))
    page.click('#btnMomMode'); page.wait_for_timeout(250)
    page.click('#btnSettings'); page.wait_for_timeout(400)
    check(page.locator('#settingsBody [data-rpwrap="k1r1"] .rp-pill').count() == 7 and page.inner_text('#settingsBody [data-rpwrap="k1r1"] .rp-badge') == '매일',
          '%s 설정: 아침 루틴 행에 [월~일] 7개 알약 + 배지 "매일"' % tag)
    # 월요일 제외 → 화요일 오늘은 그대로
    page.click('#settingsBody [data-rpwrap="k1r1"] [data-rp-day="mon"]'); page.wait_for_timeout(450)
    k1 = state_of(page)['kids'][0]
    check(k1['plan']['morning'][0].get('days') == ['tue', 'wed', 'thu', 'fri', 'sat', 'sun'] and page.inner_text('#settingsBody [data-rpwrap="k1r1"] .rp-badge') == '화·수·목·금·토·일',
          '%s 월요일 알약 해제 → days 저장(화~일) · 배지 "화·수·목·금·토·일"' % tag, k1['plan']['morning'][0].get('days'))
    check('기상 및 세수' in titles_sel(page, '.kidcol[data-kid="k1"] .rt-title'), '%s 오늘(화)은 아직 기상 및 세수 표시' % tag)
    # 화요일도 해제 → 오늘 보드에서 빠짐
    page.click('#settingsBody [data-rpwrap="k1r1"] [data-rp-day="tue"]'); page.wait_for_timeout(450)
    k1 = state_of(page)['kids'][0]
    tt = titles_sel(page, '.kidcol[data-kid="k1"] .rt-title')
    check(k1['plan']['morning'][0].get('days') == ['wed', 'thu', 'fri', 'sat', 'sun'] and tt == ['숙제', '저녁 먹기', '독서'],
          '%s 화요일도 해제 → 오늘의 미션에서 기상 및 세수 제외(3개)' % tag, tt)
    # 빠른 선택 [평일]
    page.click('#settingsBody [data-rpwrap="k1r1"] [data-rp-quick="weekday"]'); page.wait_for_timeout(450)
    k1 = state_of(page)['kids'][0]
    check(k1['plan']['morning'][0].get('days') == ['mon', 'tue', 'wed', 'thu', 'fri'] and page.inner_text('#settingsBody [data-rpwrap="k1r1"] .rp-badge') == '평일',
          '%s [평일] 빠른 선택 → days 월~금 · 배지 "평일"' % tag, k1['plan']['morning'][0].get('days'))
    check(titles_sel(page, '.kidcol[data-kid="k1"] .rt-title') == ['기상 및 세수', '숙제', '저녁 먹기', '독서'], '%s 오늘(화) 다시 4개 미션' % tag)
    # 공통 루틴 요일 체크(예외 알약)도 같은 days 를 반영
    ex_sat = page.get_attribute('#settingsBody .ex-card[data-exid="k1r1"] .ex-pill[data-exday="sat"]', 'class') or ''
    ex_tue = page.get_attribute('#settingsBody .ex-card[data-exid="k1r1"] .ex-pill[data-exday="tue"]', 'class') or ''
    check('off' in ex_sat and 'on' in ex_tue, '%s 요일 체크 카드 알약도 days 와 일치 (토 off · 화 on)' % tag, (ex_sat, ex_tue))
    # 날짜별 합성: 토 12/26 은 제외, 수 12/23 은 포함
    syn = page.evaluate("""() => { const st = JSON.parse(localStorage.getItem('fd_state_v1')); const k = st.kids[0];
      const f = (dk) => window.FDV14.synthesize(k, dk, 'auto', st.family).items.map(x => x.title);
      return { sat: f('2026-12-26'), wed: f('2026-12-23'), mon: f('2026-12-21') }; }""")
    check('기상 및 세수' not in syn['sat'] and '기상 및 세수' in syn['wed'] and '기상 및 세수' in syn['mon'],
          '%s FD.synthesize 날짜별: 토(12/26) 제외 · 수(12/23)·월(12/21) 포함' % tag, syn)
    # ③ 요일 루틴(숙제 k1r2) — 버킷 요일은 화, 목요일 추가
    check(page.inner_text('#settingsBody [data-rpwrap="k1r2"] .rp-badge') == '화' and page.locator('#settingsBody [data-rpwrap="k1r2"] .rp-pill.on').count() == 1,
          '%s 요일 루틴(숙제) 기본 배지 "화" · 알약 1개' % tag, page.inner_text('#settingsBody [data-rpwrap="k1r2"] .rp-badge') if page.locator('#settingsBody [data-rpwrap="k1r2"]').count() else 'missing')
    page.click('#settingsBody [data-rpwrap="k1r2"] [data-rp-day="thu"]'); page.wait_for_timeout(450)
    k1 = state_of(page)['kids'][0]
    check(k1['plan']['days']['tue'][0].get('days') == ['tue', 'thu'] and page.inner_text('#settingsBody [data-rpwrap="k1r2"] .rp-badge') == '화·목',
          '%s 숙제(화 요일 루틴)에 목요일 추가 → days ["tue","thu"] · 배지 "화·목"' % tag, k1['plan']['days']['tue'][0].get('days'))
    syn2 = page.evaluate("""() => { const st = JSON.parse(localStorage.getItem('fd_state_v1')); const k = st.kids[0];
      const f = (dk) => window.FDV14.synthesize(k, dk, 'auto', st.family).items.map(x => x.title);
      return { tue: f('2026-12-22'), thu: f('2026-12-24'), wed: f('2026-12-23') }; }""")
    check('숙제' in syn2['tue'] and '숙제' in syn2['thu'] and '숙제' not in syn2['wed'], '%s 숙제(화·목) — 화·목 포함 · 수 제외' % tag, syn2)
    page.click('#settingsClose'); page.wait_for_timeout(200)
    page.reload(wait_until='networkidle'); page.wait_for_timeout(650)
    k1 = state_of(page)['kids'][0]
    check(k1['plan']['morning'][0].get('days') == ['mon', 'tue', 'wed', 'thu', 'fri'] and k1['plan']['days']['tue'][0].get('days') == ['tue', 'thu']
          and titles_sel(page, '.kidcol[data-kid="k1"] .rt-title') == ['기상 및 세수', '숙제', '저녁 먹기', '독서'],
          '%s 새로고침 후에도 days 유지 · 오늘(화) 미션 4개' % tag)
    ctx.close()

# ================================================================ 5) 아이별 캘린더 — 요일 반복 + 이 날짜만
print('\n=== 5) 아이별 캘린더 미션 관리 — 이 날짜만 · 요일별 반복 추가/편집/삭제 ===')
for file in ['index.html', 'ipad.html']:
    tag = 'index' if file == 'index.html' else 'ipad'
    dlg = []
    ctx, page = fresh_page(browser, file, T_1222, mode='mom', dlg=dlg)
    page.click('#openFamilyCalBtn'); page.wait_for_timeout(400)
    km1 = page.locator('#fcalDetail .fcal-km[data-fcal-km="k1"]')
    check(km1.locator('.fcal-km-row').count() == 4 and km1.locator('.km-badge').all_inner_texts() == ['매일', '매일', '매일', '매일'] and km1.locator('.fcal-km-add').count() == 1,
          '%s 12/22 캘린더 — 첫째 미션 4개(요일별 반복) + 미션 추가 버튼 · 배지 매일' % tag, km1.locator('.km-badge').all_inner_texts())
    check(page.locator('#fcalDetail .fcal-km[data-fcal-km="k2"] .fcal-km-row').count() == 4, '%s 12/22 캘린더 — 둘째 미션 4개' % tag)
    # 5-1 이 날짜만 추가
    km1.locator('.fcal-km-add').click(); page.wait_for_timeout(300)
    check(page.locator('#kidMissionModal').is_visible() and 'on' in (page.get_attribute('#kidMissionBody [data-km-mode="date"]', 'class') or '') and page.input_value('#kidMissionBody [data-kmf="date"]') == '2026-12-22',
          '%s [미션 추가] 모달 — 기본 "이 날짜만" · 날짜 2026-12-22 자동 입력' % tag)
    page.fill('#kidMissionBody [data-kmf="title"]', '수영')
    page.fill('#kidMissionBody [data-kmf="time"]', '16:30')
    page.click('#kidMissionBody [data-km-save]'); page.wait_for_timeout(500)
    st = state_of(page)
    tp = st['kids'][0].get('tempItems', [])
    check(len(tp) == 1 and tp[0]['title'] == '수영' and tp[0]['date'] == '2026-12-22' and tp[0]['time'] == '16:30',
          '%s 이 날짜만 저장 → kid.tempItems(수영 · 2026-12-22 16:30)' % tag, tp)
    rows = page.locator('#fcalDetail .fcal-km[data-fcal-km="k1"] .fcal-km-row')
    txts = [' '.join(t.split()) for t in rows.all_inner_texts()]
    check(len(txts) == 5 and any('수영' in t and '12/22 · 이 날짜만' in t for t in txts), '%s 저장 즉시 캘린더에 수영(12/22 · 이 날짜만) 표시 · 5개' % tag, txts)
    check('수영' in titles_sel(page, '.kidcol[data-kid="k1"] .rt-title'), '%s 오늘의 미션에도 수영 반영' % tag, titles_sel(page, '.kidcol[data-kid="k1"] .rt-title'))
    # 다른 날짜에는 안 보임
    page.click('#fcalGrid [data-fcal-date="2026-12-23"]'); page.wait_for_timeout(250)
    t23 = page.locator('#fcalDetail .fcal-km[data-fcal-km="k1"] .fcal-km-row').all_inner_texts()
    check(len(t23) == 4 and not any('수영' in t for t in t23), '%s 12/23 에는 이 날짜만 미션(수영) 미표시' % tag, len(t23))
    page.click('#fcalGrid [data-fcal-date="2026-12-22"]'); page.wait_for_timeout(250)
    # 5-2 이 날짜만 편집
    page.locator('#fcalDetail .fcal-km-row', has_text='수영').locator('[data-km-edit]').click(); page.wait_for_timeout(300)
    page.fill('#kidMissionBody [data-kmf="title"]', '수영 가기')
    page.click('#kidMissionBody [data-km-save]'); page.wait_for_timeout(450)
    tp = state_of(page)['kids'][0]['tempItems']
    check(len(tp) == 1 and tp[0]['title'] == '수영 가기' and any('수영 가기' in t for t in page.locator('#fcalDetail .fcal-km[data-fcal-km="k1"] .fcal-km-row').all_inner_texts()),
          '%s 이 날짜만 미션 편집 → 제목 "수영 가기" · tempItems 1개 유지' % tag, tp)
    # 5-3 요일별 반복 추가 — 월·수·금
    page.locator('#fcalDetail .fcal-km[data-fcal-km="k1"] .fcal-km-add').click(); page.wait_for_timeout(300)
    page.click('#kidMissionBody [data-km-mode="repeat"]'); page.wait_for_timeout(150)
    page.click('#kidMissionBody [data-km-quick="weekday"]'); page.wait_for_timeout(120)
    page.click('#kidMissionBody [data-km-day="tue"]'); page.wait_for_timeout(120)
    page.click('#kidMissionBody [data-km-day="thu"]'); page.wait_for_timeout(120)
    badge = page.inner_text('#kidMissionBody [data-km-daysbadge]')
    page.fill('#kidMissionBody [data-kmf="title"]', '피아노')
    page.fill('#kidMissionBody [data-kmf="time"]', '17:30')
    page.click('#kidMissionBody [data-km-save]'); page.wait_for_timeout(500)
    st = state_of(page)
    piano = None
    for dk, lst in st['kids'][0]['plan']['days'].items():
        for it in lst:
            if it['title'] == '피아노':
                piano = (dk, it)
    check(badge == '월·수·금' and piano is not None and piano[1].get('days') == ['mon', 'wed', 'fri'] and piano[1]['time'] == '17:30',
          '%s 요일별 반복(월·수·금) 저장 → days ["mon","wed","fri"] · 배지 "월·수·금"' % tag, (badge, piano[0] if piano else None, piano[1].get('days') if piano else None))
    # 날짜별 표시: 12/22(화) 없음 · 12/23(수) 있음 · 12/21(월) 있음
    tue_t = page.locator('#fcalDetail .fcal-km[data-fcal-km="k1"] .fcal-km-row').all_inner_texts()
    page.click('#fcalGrid [data-fcal-date="2026-12-23"]'); page.wait_for_timeout(250)
    wed_rows = [' '.join(t.split()) for t in page.locator('#fcalDetail .fcal-km[data-fcal-km="k1"] .fcal-km-row').all_inner_texts()]
    page.click('#fcalGrid [data-fcal-date="2026-12-21"]'); page.wait_for_timeout(250)
    mon_t = page.locator('#fcalDetail .fcal-km[data-fcal-km="k1"] .fcal-km-row').all_inner_texts()
    check(not any('피아노' in t for t in tue_t) and any('피아노' in t and '월·수·금' in t for t in wed_rows) and any('피아노' in t for t in mon_t),
          '%s 피아노(월·수·금) — 화 미표시 · 수/월 표시 + 배지 "월·수·금"' % tag, (len(tue_t), wed_rows[-1] if wed_rows else '', len(mon_t)))
    # 5-4 반복 미션 삭제 → tombstone · 병합에도 되살아남 0
    page.click('#fcalGrid [data-fcal-date="2026-12-23"]'); page.wait_for_timeout(250)
    old_ids = page.evaluate("() => { const st = JSON.parse(localStorage.getItem('fd_state_v1')); const out=[]; Object.keys(st.kids[0].plan.days).forEach(d => st.kids[0].plan.days[d].forEach(it => { if (it.title === '피아노') out.push(it.id); })); return out; }")
    old_state = page.evaluate("() => JSON.parse(localStorage.getItem('fd_state_v1'))")
    page.locator('#fcalDetail .fcal-km-row', has_text='피아노').locator('[data-km-del]').click(); page.wait_for_timeout(500)
    st = state_of(page)
    left = []
    for dk, lst in st['kids'][0]['plan']['days'].items():
        for it in lst:
            if it['title'] == '피아노':
                left.append(it['id'])
    tb_keys = [k for k in st.get('tombstones', {}) if k.startswith('routine:day:') and k.endswith(old_ids[0])] if old_ids else []
    check(len(dlg) >= 1 and '피아노' in dlg[-1] and not left and len(tb_keys) == 1,
          '%s 반복 미션 삭제 → 계획에서 제거 · tombstone(routine:day:…) 기록' % tag, (dlg[-1] if dlg else '', left, tb_keys))
    check(not any('피아노' in t for t in page.locator('#fcalDetail .fcal-km[data-fcal-km="k1"] .fcal-km-row').all_inner_texts()), '%s 캘린더에서도 즉시 사라짐' % tag)
    mg = page.evaluate("""(old) => { const local = JSON.parse(localStorage.getItem('fd_state_v1'));
      const merged = window.FDV14.mergeStates(JSON.parse(JSON.stringify(local)), old);
      const out = []; Object.keys(merged.kids[0].plan.days).forEach(d => merged.kids[0].plan.days[d].forEach(it => { if (it.title === '피아노') out.push(it.id); }));
      return out; }""", old_state)
    check(mg == [], '%s FD.mergeStates: 삭제 전 사본과 병합해도 피아노 되살아남 0' % tag, mg)
    page.keyboard.press('Escape'); page.wait_for_timeout(200)
    # 5-5 새로고침 유지 (수영 가기만 남음)
    page.reload(wait_until='networkidle'); page.wait_for_timeout(650)
    st = state_of(page)
    check(len(st['kids'][0]['tempItems']) == 1 and st['kids'][0]['tempItems'][0]['title'] == '수영 가기', '%s 새로고침 후: 이 날짜만 미션(수영 가기) 유지 · 반복(피아노) 없음' % tag)
    ctx.close()

# ================================================================ 6) 루틴 저장 슬롯 [1][2][3] (섹션별 독립)
print('\n=== 6) 루틴 저장 슬롯 [1][2][3] — 아이별 · 루틴 블록별 독립 저장/불러오기/덮어쓰기 방지 ===')
for file in ['index.html', 'ipad.html']:
    tag = 'index' if file == 'index.html' else 'ipad'
    dlg = []
    ctx, page = fresh_page(browser, file, T_1222, mode='mom', dlg=dlg)
    page.click('#btnSettings'); page.wait_for_timeout(400)
    st = state_of(page)
    rs = st.get('routineSlots', {})
    m1 = rs.get('k1|morning', {})
    ev = rs.get('k1|evening', {})
    dt = rs.get('k1|day:tue', {})
    check(m1.get('active') == '1' and m1.get('s1') and [x['title'] for x in m1['s1']['items']] == ['기상 및 세수'] and m1.get('s2') is None and m1.get('s3') is None,
          '%s 마이그레이션: k1 아침 루틴 → 1번 슬롯 자동 저장 · 2·3번 빈 슬롯' % tag, m1.get('s1') and [x['title'] for x in m1['s1']['items']])
    check(ev.get('s1') and [x['title'] for x in ev['s1']['items']] == ['저녁 먹기', '독서'] and ev.get('s2') is None, '%s 저녁 루틴도 독립 슬롯(1번에 2개 · 2번 빈 슬롯)' % tag)
    check(dt.get('s1') and [x['title'] for x in dt['s1']['items']] == ['숙제'] and dt.get('s2') is None, '%s 화요일 루틴도 독립 슬롯(1번에 숙제)' % tag)
    pills = page.locator('#settingsBody [data-sec-panel="morning"] .rslot-pill')
    check(pills.count() == 3 and 'has' in (pills.nth(0).get_attribute('class') or '') and 'on' in (pills.nth(0).get_attribute('class') or '')
          and 'empty' in (pills.nth(1).get_attribute('class') or '') and 'empty' in (pills.nth(2).get_attribute('class') or '')
          and page.locator('#settingsBody [data-sec-panel="morning"] .rslot-save').count() == 1,
          '%s 아침 루틴 제목 옆 [1][2][3] 알약 — 1번 사용 중 · 2·3번 빈 슬롯 · [현재 저장]' % tag)
    check(page.locator('#settingsBody [data-sec-panel="evening"] .rslot-pill').count() == 3 and page.locator('#settingsBody [data-sec-panel="day"] .rslot-pill').count() == 3 and page.locator('#settingsBody [data-sec-panel="vacation"] .rslot-pill').count() == 3,
          '%s 저녁·요일·방학 루틴 블록에도 각각 독립 [1][2][3] 알약' % tag)
    # 현재 루틴 편집 → [현재 저장] → 2번에 저장
    page.fill('#settingsBody [data-rpwrap="k1r1"] input[data-pi="title"]', '기상!'); page.wait_for_timeout(300)
    page.click('#settingsBody [data-add-routine="morning"]'); page.wait_for_timeout(400)
    cur = [x['title'] for x in state_of(page)['kids'][0]['plan']['morning']]
    check(cur == ['기상!', '새 루틴'], '%s 아침 루틴 편집(기상! · 새 루틴 추가)' % tag, cur)
    page.click('#settingsBody [data-sec-panel="morning"] [data-rslot-save]'); page.wait_for_timeout(300)
    check(page.locator('#settingsBody [data-sec-panel="morning"] .rslot.saving').count() == 1 and page.locator('#settingsBody [data-sec-panel="morning"] .rslot-save').inner_text().strip() == '취소',
          '%s [현재 저장] 누르면 저장 모드(저장할 번호 선택)' % tag)
    page.click('#settingsBody [data-sec-panel="morning"] [data-rslot="2"]'); page.wait_for_timeout(450)
    st = state_of(page)
    s2 = st['routineSlots']['k1|morning'].get('s2')
    check(s2 is not None and [x['title'] for x in s2['items']] == ['기상!', '새 루틴'] and st['routineSlots']['k1|morning'].get('active') == '2' and len(dlg) == 0,
          '%s 2번 슬롯 저장 → 현재 아침 루틴 스냅샷(2개) · active 2 · 확인창 없음(빈 슬롯)' % tag, s2 and [x['title'] for x in s2['items']])
    # 다른 섹션 슬롯은 그대로
    check([x['title'] for x in st['routineSlots']['k1|evening']['s1']['items']] == ['저녁 먹기', '독서'] and st['routineSlots']['k1|evening'].get('s2') is None,
          '%s 2번 저장은 아침 블록만 — 저녁 슬롯은 그대로' % tag)
    # 루틴을 또 바꾼 뒤 1번 알약 → 즉시 적용
    page.fill('#settingsBody [data-rpwrap="k1r1"] input[data-pi="title"]', '변경'); page.wait_for_timeout(300)
    page.locator('#settingsBody [data-sec-panel="morning"] .rp-wrap').nth(1).locator('.ed-del').click(); page.wait_for_timeout(400)
    cur2 = [x['title'] for x in state_of(page)['kids'][0]['plan']['morning']]
    page.click('#settingsBody [data-sec-panel="morning"] [data-rslot="1"]'); page.wait_for_timeout(500)
    st = state_of(page)
    cur3 = [x['title'] for x in st['kids'][0]['plan']['morning']]
    check(cur2 == ['변경'] and cur3 == ['기상 및 세수'] and st['routineSlots']['k1|morning'].get('active') == '1' and len(dlg) == 0,
          '%s 1번 알약 탭 → 저장된 루틴으로 즉시 적용(기상 및 세수) · active 1' % tag, (cur2, cur3))
    check('기상 및 세수' in titles_sel(page, '.kidcol[data-kid="k1"] .rt-title'), '%s 적용 즉시 오늘의 미션에도 반영' % tag)
    # 덮어쓰기 방지: [현재 저장] → 2번(이미 있음) → 확인창 → 승인
    page.click('#settingsBody [data-sec-panel="morning"] [data-rslot-save]'); page.wait_for_timeout(250)
    page.click('#settingsBody [data-sec-panel="morning"] [data-rslot="2"]'); page.wait_for_timeout(500)
    st = state_of(page)
    check(len(dlg) == 1 and '덮어쓸까요' in dlg[-1] and [x['title'] for x in st['routineSlots']['k1|morning']['s2']['items']] == ['기상 및 세수'],
          '%s 이미 저장된 2번 덮어쓰기 → 확인창("…덮어쓸까요?") 후 저장' % tag, dlg[-1] if dlg else '')
    # 빈 3번 알약 탭 → 현재 루틴을 3번에 저장할까요? 확인 → 저장
    page.click('#settingsBody [data-sec-panel="morning"] [data-rslot="3"]'); page.wait_for_timeout(500)
    st = state_of(page)
    check(len(dlg) == 2 and '현재 루틴을 3번에 저장할까요' in dlg[-1] and st['routineSlots']['k1|morning'].get('s3') is not None
          and [x['title'] for x in st['routineSlots']['k1|morning']['s3']['items']] == ['기상 및 세수'] and st['routineSlots']['k1|morning'].get('active') == '3',
          '%s 빈 3번 알약 탭 → "현재 루틴을 3번에 저장할까요?" 확인 후 저장 · active 3' % tag, dlg[-1] if dlg else '')
    # 새로고침 유지
    page.click('#settingsClose'); page.wait_for_timeout(200)
    page.reload(wait_until='networkidle'); page.wait_for_timeout(650)
    st = state_of(page)
    check(st['routineSlots']['k1|morning'].get('active') == '3' and st['routineSlots']['k1|morning'].get('s2') is not None and st['routineSlots']['k1|morning'].get('s3') is not None,
          '%s 새로고침 후에도 슬롯 2·3 저장분과 active 유지' % tag)
    # mergeStates LWW: 원격에서 더 최근(u 큼)에 저장한 슬롯이 이김
    mg = page.evaluate("""() => {
      const local = JSON.parse(localStorage.getItem('fd_state_v1'));
      const remote = JSON.parse(JSON.stringify(local));
      remote.routineSlots['k1|morning'] = { active: '2', u: (local.routineSlots['k1|morning'].u || 0) + 5000,
        s1: { at: 1, items: [{ id: 'rx', time: '06:00', title: '원격루틴', min: 5, category: '생활', linkedSupplyId: '', note: '', u: 1 }] }, s2: null, s3: null };
      const merged = window.FDV14.mergeStates(JSON.parse(JSON.stringify(local)), remote);
      return { s1: merged.routineSlots['k1|morning'].s1.items.map(x => x.title), active: merged.routineSlots['k1|morning'].active, ev: merged.routineSlots['k1|evening'].s1.items.map(x => x.title) };
    }""")
    check(mg['s1'] == ['원격루틴'] and mg['active'] == '2' and mg['ev'] == ['저녁 먹기', '독서'],
          '%s FD.mergeStates: 더 최신 remote 슬롯이 이김 · 다른 섹션 슬롯은 유지' % tag, mg)
    ctx.close()

# ================================================================ 7) 스크린샷 · 콘솔 에러 0
print('\n=== 7) 스크린샷 v37_ipad_mom_empty.png (1024×678) ===')
ctx, page = fresh_page(browser, 'ipad.html', T_1225, mode='kids')
page.screenshot(path=os.path.join(OUT, 'v37_ipad_mom_empty.png'))
check(True, '스크린샷 v37_ipad_mom_empty.png 저장 (1024×678 · ipad · 엄마 일정 없음 기본)')
check(page.inner_text('#momTodaySum').strip() == '0/0' and page.locator('#momTodayPanel .mt-empty').count() == 1, '스크린샷 시점: 엄마 0/0 · 빈 안내')
page.evaluate("() => { const s = JSON.parse(localStorage.getItem('fd_state_v1')); s.ui.activeTab = 'mom'; localStorage.setItem('fd_state_v1', JSON.stringify(s)); }")
page.reload(wait_until='networkidle'); page.wait_for_timeout(650)
page.screenshot(path=os.path.join(OUT, 'v37_ipad_mom_empty_mom.png'))
check(True, '스크린샷 v37_ipad_mom_empty_mom.png 저장 (엄마 일정 탭 · 빈 목록)')
ctx.close()

browser.close()
_pw.stop()
app_server.shutdown()

print('\nconsole errors:', len(console_errors), console_errors[:5])
print('page errors:', len(page_errors), page_errors[:5])
check(len(console_errors) == 0 and len(page_errors) == 0, '콘솔 에러 0건 (console.error + pageerror)', str(console_errors[:3]) + str(page_errors[:3]))

passed = sum(1 for r in RESULTS if r[0])
failed = [r for r in RESULTS if not r[0]]
print('\n================ V37 (V1.5.16 · sw v37) RESULT: %d/%d PASS ================' % (passed, len(RESULTS)))
for ok, label, extra in failed:
    print('  FAIL:', label, '→', extra)

with open(os.path.join(OUT, 'v37_report.txt'), 'w', encoding='utf-8') as f:
    f.write('우리집 가족 대시보드 V1.5.16 (sw v37) — 엄마 일정 기본 없음·삭제 tombstone · 아이 미션 요일별/날짜별 캘린더 · 루틴 저장 슬롯 [1][2][3] (Playwright)\n통과 %d / %d\n\n' % (passed, len(RESULTS)))
    for ok, label, extra in RESULTS:
        f.write(('PASS  ' if ok else 'FAIL  ') + label + (('  → ' + str(extra)) if extra else '') + '\n')
    f.write('\nconsole errors: %d\npage errors: %d\n' % (len(console_errors), len(page_errors)))

import sys
sys.exit(0 if not failed else 1)
