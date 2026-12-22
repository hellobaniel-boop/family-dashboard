# -*- coding: utf-8 -*-
"""실서버 Firebase Realtime Database 양방향 동기화 검증 (index.html ↔ ipad.html)
  LD_LIBRARY_PATH=/workspace/.chromedeps/usr/lib/x86_64-linux-gnu python3 work/family-tablet-dashboard/tools/test_sync_firebase.py

  - 실제 Firebase REST(asia-southeast1)에 임시 테스트 방(test_verify_<20랜덤>)을 만들어 검증하고 반드시 DELETE 로 정리
  - 검증: 보안 규칙(루트 401 · 16자 미만 401 · 16자 이상 허용), 폰(index.html) → 아이패드(ipad.html) 자동 반영,
          아이패드 → 폰 자동 반영, 6초 자동 폴링, 편집 중 보류 후 blur 반영, 설정 입력 연결/해제, iOS 9 리다이렉트
"""
import datetime
import functools
import http.server
import json
import os
import random
import socketserver
import string
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
WS = os.path.dirname(os.path.dirname(ROOT))
OUT = os.path.join(WS, 'downloads', 'family_dashboard')
os.makedirs(OUT, exist_ok=True)

BASE = 'https://family-dashboard-af579-default-rtdb.asia-southeast1.firebasedatabase.app'
ROOM = 'test_verify_' + ''.join(random.choice(string.ascii_letters + string.digits) for _ in range(20))
STATE_URL = BASE + '/rooms/' + ROOM + '/state.json'
ROOM_URL = BASE + '/rooms/' + ROOM + '.json'

RES = []


def check(cond, label, extra=''):
    RES.append((bool(cond), label, extra))
    print(('PASS ' if cond else 'FAIL ') + label + (('  → ' + str(extra)) if extra else ''))
    return bool(cond)


def req_http(method, url, obj=None):
    data = json.dumps(obj, ensure_ascii=False).encode('utf-8') if obj is not None else None
    headers = {'Content-Type': 'application/json'} if data is not None else {}
    req = urllib.request.Request(url, data=data, method=method, headers=headers)
    try:
        r = urllib.request.urlopen(req, timeout=30)
        body = r.read().decode('utf-8')
        try:
            j = json.loads(body) if body.strip() else None
        except Exception:
            j = body
        return r.status, j
    except urllib.error.HTTPError as e:
        body = e.read().decode('utf-8')
        try:
            j = json.loads(body)
        except Exception:
            j = body
        return e.code, j


def get_state():
    st, j = req_http('GET', STATE_URL)
    return j if (st == 200 and isinstance(j, dict)) else None


def wait_remote(pred, timeout=8.0, interval=0.35):
    t0 = time.time()
    last = None
    while time.time() - t0 < timeout:
        j = get_state()
        last = j
        try:
            if j is not None and pred(j):
                return j, time.time() - t0
        except Exception:
            pass
        time.sleep(interval)
    return last, time.time() - t0


print('임시 테스트 방: %s (len=%d)' % (ROOM, len(ROOM)))

# ---------------------------------------------------------------- 1) 보안 규칙 (실서버)
print('\n=== 1) 실서버 보안 규칙 확인 ===')
st, _ = req_http('GET', BASE + '/.json')
check(st == 401, '루트(/.json) GET 차단 (401) · 목록 조회 불가', st)
st, _ = req_http('GET', BASE + '/rooms/short123/state.json')
check(st in (401, 403), '16자 미만 짧은 방 GET 차단 (401)', st)
st, _ = req_http('PUT', BASE + '/rooms/short123/state.json', {'v': 1})
check(st in (401, 403), '16자 미만 짧은 방 PUT 차단 (401)', st)

# 깨끗한 시작
req_http('DELETE', ROOM_URL)
st, j = req_http('PUT', STATE_URL, {'v': 1, 'rev': 1, 'by': 'probe', 'data': {'probe': True}})
check(st == 200 and isinstance(j, dict) and j.get('data', {}).get('probe') is True, '16자 이상 임시 방 PUT 200', st)
st, j = req_http('GET', STATE_URL)
check(st == 200 and isinstance(j, dict) and j.get('rev') == 1 and j.get('by') == 'probe', '임시 방 GET 200 · 같은 값', j)
st, _ = req_http('DELETE', ROOM_URL)
check(st == 200, '임시 방 DELETE 200', st)
st, j = req_http('GET', STATE_URL)
check((st == 200 and j is None) or st == 404, 'DELETE 후 GET → null (깨끗히 삭제됨)', '%s %s' % (st, j))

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

console_errors = []
page_errors = []


def attach(page, tag):
    page.on('console', lambda m: console_errors.append((tag, m.text)) if m.type == 'error' else None)
    page.on('pageerror', lambda e: page_errors.append((tag, str(e))))


def state_of(page):
    return page.evaluate("JSON.parse(localStorage.getItem('fd_state_v1'))")


with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, args=['--no-sandbox', '--disable-dev-shm-usage'])

    # ============================================================ 2) 폰(index.html 390×844) #room 링크 → 첫 업로드 → 수정 PUT
    print('\n=== 2) 폰(index.html 390×844) #room 첫 연결 → 준비물 수정 → 실서버 PUT ===')
    ctxA = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='ko-KR', timezone_id='Asia/Seoul')
    A = ctxA.new_page()
    attach(A, 'phone-index')
    reqA = []
    A.on('request', lambda r: reqA.append(r.method + ' ' + r.url.split('/rooms/')[0].split('/')[-1] + '/rooms/' + (r.url.split('/rooms/')[1][:18] if '/rooms/' in r.url else '')) if 'firebasedatabase.app' in r.url else None)
    t_goto = time.time()
    A.goto(URL + '#room=' + ROOM, wait_until='domcontentloaded')
    A.wait_for_timeout(3500)
    check(A.evaluate("localStorage.getItem('fd_sync_room_v1')") == ROOM, '폰: #room 링크 → 방 코드를 localStorage(fd_sync_room_v1)에 저장')
    check('#room=' in A.url, '폰: #room 해시 유지 (홈 화면 바로가기·재방문 호환)', A.url[-46:])
    check(any(x.startswith('GET') for x in reqA) and any(x.startswith('PUT') for x in reqA), '폰: 방 코드 진입 → 실서버 GET(초기 확인) + PUT(로컬 업로드) 요청', len(reqA))
    rem = get_state()
    ok = rem is not None and rem.get('v') == 2 and isinstance(rem.get('rev'), int) and rem.get('by') and isinstance(rem.get('data'), dict)
    check(ok, '폰 첫 연결(원격 비어 있음) → 로컬 state 를 실서버에 PUT 업로드 (v·rev·by·data)', ('by=%s rev=%s' % (rem.get('by'), rem.get('rev'))) if rem else 'None')
    devA = A.evaluate("localStorage.getItem('fd_device_v1')")
    if ok:
        d = rem['data']
        check(d['kids'][0]['name'] == '첫째' and len(d['momItems']) == 4 and d['supplies']['k1'][0]['mon'] == '단정복' and 'cloud' not in d,
              '페이로드 data = 전체 state (kids·momItems·supplies·settings, cloud 설정 없음)', 'kids=%d mom=%d' % (len(d['kids']), len(d['momItems'])))
        check(rem.get('by') == devA, 'by = 폰 기기 ID', devA)
    badge_title = A.get_attribute('#syncBadge', 'title') or ''
    check(A.locator('#syncBadge').is_visible() and '연결됨' in badge_title, '폰: 상단 동기화 배지 표시 · 연결됨', badge_title[:52])
    rev0 = rem['rev'] if rem else 0
    cell = A.locator('.sup-row[data-kid="k1"]').nth(0).locator('.sup-cell[data-day="wed"]')
    cell.click()
    A.wait_for_timeout(150)
    A.locator('.sup-input').fill('체육복(폰수정)')
    A.keyboard.press('Enter')
    A.wait_for_timeout(250)
    check(A.locator('.sup-row[data-kid="k1"]').nth(0).locator('.sup-cell[data-day="wed"]').inner_text() == '체육복(폰수정)', '폰: 준비물 칸 인라인 수정 저장')
    rem, el = wait_remote(lambda j: j['data']['supplies']['k1'][0].get('wed') == '체육복(폰수정)' and j.get('rev', 0) > rev0, timeout=6)
    check(rem is not None and rem['data']['supplies']['k1'][0].get('wed') == '체육복(폰수정)' and rem['rev'] > rev0 and rem.get('by') == devA,
          '폰 수정 → 0.8초 디바운스 PUT → 실서버 state.json 반영', '%.1fs · rev %s→%s' % (el, rev0, rem.get('rev') if rem else None))
    A.screenshot(path=os.path.join(OUT, 'sync_phone_390.png'))
    print('  saved sync_phone_390.png')

    # ============================================================ 3) 아이패드 3 (ipad.html 1024×768) #room → 첫 GET 반영
    print('\n=== 3) 아이패드 3(ipad.html 1024×768) #room 첫 연결 → 폰 수정 자동 반영 → 아이패드 수정 PUT ===')
    ctxB = browser.new_context(viewport={'width': 1024, 'height': 768}, locale='ko-KR', timezone_id='Asia/Seoul')
    B = ctxB.new_page()
    attach(B, 'ipad-1024')
    t_goto = time.time()
    B.goto(URL + 'ipad.html#room=' + ROOM, wait_until='domcontentloaded')
    B.wait_for_timeout(3500)
    check('ipad.html#room=' in B.url, '아이패드: ipad.html#room 링크 진입', B.url[-48:])
    check(B.evaluate("localStorage.getItem('fd_sync_room_v1')") == ROOM, '아이패드: 방 코드 저장 (fd_sync_room_v1)')
    devB = B.evaluate("localStorage.getItem('fd_device_v1')")
    check(bool(devB) and devB != devA, '아이패드: 다른 기기 ID', devB)
    btxt = B.inner_text('#syncBadge').replace('\n', ' ')
    check('동기화됨' in btxt, '아이패드: 상단 배지 ☁️ 동기화됨 HH:MM', btxt)
    first_sec = B.locator('.sup-row[data-kid="k1"]').nth(0).locator('.sup-cell[data-day="wed"]').inner_text()
    check(first_sec == '체육복(폰수정)', '아이패드: 첫 연결 GET → 폰이 수정한 준비물 자동 반영', first_sec)
    stB = state_of(B)
    check(stB['supplies']['k1'][0]['wed'] == '체육복(폰수정)' and stB['supplies']['k1'][0]['mon'] == '단정복' and len(stB['momItems']) == 4,
          '아이패드: localStorage state 도 동일 (준비물·엄마 일정 4개·포인트)', 'mom=%d' % len(stB['momItems']))
    B.screenshot(path=os.path.join(OUT, 'sync_ipad_1024.png'))
    print('  saved sync_ipad_1024.png')

    # 아이패드에서 준비물 수정 + 엄마 일정 완료 토글
    c2 = B.locator('.sup-row[data-kid="k1"]').nth(0).locator('.sup-cell[data-day="tue"]')
    c2.click()
    B.wait_for_timeout(150)
    B.locator('.sup-input').fill('아이패드수정')
    B.keyboard.press('Enter')
    B.wait_for_timeout(250)
    B.click('#modeBar .modebtn[data-mode="mom"]')
    B.wait_for_timeout(400)
    B.locator('[data-mom-done]').first.click()
    B.wait_for_timeout(350)
    check(B.locator('.mrow.done').count() >= 1 and '1/4' in B.inner_text('#momSummary'), '아이패드: 엄마 일정 완료 토글 (오늘 완료 1/4)', B.inner_text('#momSummary'))
    rev_before_b = get_state()['rev']
    rem, el = wait_remote(lambda j: j['data']['supplies']['k1'][0].get('tue') == '아이패드수정' and any(m.get('done') for m in j['data'].get('momItems', [])) and j.get('rev', 0) != rev_before_b, timeout=6)
    check(rem is not None and rem.get('by') == devB and rem['data']['supplies']['k1'][0].get('tue') == '아이패드수정' and any(m.get('done') for m in rem['data']['momItems']),
          '아이패드 수정(준비물 + 엄마 일정 완료) → 실서버 PUT 반영 (by=아이패드)', '%.1fs · by=%s' % (el, rem.get('by') if rem else None))

    # 폰: 탭 복귀(visibilitychange) → 즉시 GET → 반영
    A.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    A.wait_for_timeout(1400)
    check(A.locator('.sup-row[data-kid="k1"]').nth(0).locator('.sup-cell[data-day="tue"]').inner_text() == '아이패드수정', '폰: 아이패드 준비물 수정 자동 반영', A.locator('.sup-row[data-kid="k1"]').nth(0).locator('.sup-cell[data-day="tue"]').inner_text())
    A.click('#kidTabs button[data-tab="mom"]')
    A.wait_for_timeout(450)
    check('1/4' in A.inner_text('#momSummary'), '폰: 아이패드 엄마 일정 완료 상태 자동 반영 (1/4)', A.inner_text('#momSummary'))
    stA = state_of(A)
    check(stA['momItems'][0]['done'] is True and stA['supplies']['k1'][0]['tue'] == '아이패드수정', '폰: localStorage state 일치 (엄마 일정 done·준비물)')
    check('받았어요' in A.inner_text('#toast'), '폰: 다른 기기 변경 수신 토스트', A.inner_text('#toast')[:40])

    # ============================================================ 4) 폰 → 아이패드 (반대 방향)
    print('\n=== 4) 폰 수정(엄마 일정 완료) → 아이패드 자동 반영 (반대 방향) ===')
    rev_before = get_state()['rev']
    A.locator('.mrow:not(.done) [data-mom-done]').first.click()
    A.wait_for_timeout(400)
    check('2/4' in A.inner_text('#momSummary'), '폰: 엄마 일정 하나 더 완료 (2/4)', A.inner_text('#momSummary'))
    rem, el = wait_remote(lambda j: sum(1 for m in j['data'].get('momItems', []) if m.get('done')) == 2 and j.get('rev', 0) > rev_before and j.get('by') == devA, timeout=6)
    check(rem is not None and rem.get('by') == devA and sum(1 for m in rem['data']['momItems'] if m.get('done')) == 2, '폰 수정 → 실서버 PUT 반영 (by=폰 · 완료 2개)', '%.1fs' % el)
    B.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    B.wait_for_timeout(1400)
    check('2/4' in B.inner_text('#momSummary'), '아이패드: 폰 변경 자동 반영 (오늘 완료 2/4)', B.inner_text('#momSummary'))
    check(sum(1 for m in state_of(B)['momItems'] if m.get('done')) == 2, '아이패드: localStorage state 일치 (완료 2개)')

    # ============================================================ 5) 6초 자동 폴링 (탭 복귀 이벤트 없이, 외부 PUT)
    print('\n=== 5) 6초 자동 폴링 (외부에서 PUT → 이벤트 없이 자동 반영) ===')
    cur = get_state()
    ext = json.loads(json.dumps(cur))
    ext['data']['family']['memo'] = '자동폴링확인(6초)'
    ext['rev'] = cur['rev'] + 500
    ext['by'] = 'dev-external'
    st, _ = req_http('PUT', STATE_URL, ext)
    check(st == 200, '외부 기기 상태 PUT 200', st)
    t0 = time.time()
    got = None
    while time.time() - t0 < 10.5:
        if A.evaluate("JSON.parse(localStorage.getItem('fd_state_v1')).family.memo") == '자동폴링확인(6초)':
            got = time.time() - t0
            break
        A.wait_for_timeout(250)
    check(got is not None and 1.0 <= got <= 9.5, '외부 변경 → 6초 자동 폴링으로 폰에 반영 (탭 복귀 없이)', ('%.1fs' % got) if got is not None else 'timeout')

    # ============================================================ 6) 편집 중이면 덮어쓰지 않고 보류 → blur 후 반영 (아이패드)
    print('\n=== 6) 인라인 편집 중 원격 변경 → 보류 → blur 후 반영 (아이패드) ===')
    B.click('#modeBar .modebtn[data-mode="kids"]')
    B.wait_for_timeout(400)
    B.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    B.wait_for_timeout(1200)
    B.locator('.sup-row[data-kid="k1"]').nth(0).locator('.sup-cell[data-day="mon"]').click()
    B.wait_for_timeout(200)
    B.locator('.sup-input').fill('편집중입력')
    B.wait_for_timeout(100)
    cur = get_state()
    ext2 = json.loads(json.dumps(cur))
    ext2['data']['supplies']['k1'][0]['mon'] = '원격에서바뀜'
    ext2['data']['family']['memo'] = '병합메모6'
    ext2['rev'] = cur['rev'] + 500
    ext2['by'] = 'dev-external'
    req_http('PUT', STATE_URL, ext2)
    B.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    B.wait_for_timeout(900)
    still_edit = B.locator('.sup-input').count() == 1 and B.locator('.sup-input').input_value() == '편집중입력'
    local_before = state_of(B)['supplies']['k1'][0]['mon']
    check(still_edit and local_before != '원격에서바뀜', '편집 중(포커스) 원격 변경 → 덮어쓰지 않고 보류', '입력창 유지=%s · 로컬값=%s' % (still_edit, local_before))
    ttl = B.get_attribute('#syncBadge', 'title') or ''
    check('동기화 중' in ttl or '연결됨' in ttl, '보류 중 배지 상태 표시', ttl[:40])
    B.evaluate("document.activeElement && document.activeElement.blur()")
    B.wait_for_timeout(1600)
    mon_after = B.locator('.sup-row[data-kid="k1"]').nth(0).locator('.sup-cell[data-day="mon"]').inner_text()
    # V1.4 항목 단위 LWW: 같은 칸은 blur로 커밋된 이 기기 수정(더 최신)이 남고, 다른 칸(가족 메모)의 원격 변경은 함께 병합돼요
    check(mon_after == '편집중입력' and state_of(B)['supplies']['k1'][0]['mon'] == '편집중입력' and state_of(B)['family']['memo'] == '병합메모6', 'blur 후 병합 (편집 칸은 최신 로컬 유지 · 다른 칸 원격 변경은 반영)', '%s / memo=%s' % (mon_after, state_of(B)['family']['memo']))
    rem, el = wait_remote(lambda j: j['data']['supplies']['k1'][0].get('mon') == '편집중입력' and j['data']['family'].get('memo') == '병합메모6', timeout=4)
    check(rem is not None and rem['data']['supplies']['k1'][0].get('mon') == '편집중입력' and rem['data']['family'].get('memo') == '병합메모6', '실서버 최종값 = 로컬 편집 + 원격 메모 병합', (rem['data']['supplies']['k1'][0].get('mon') + ' / ' + rem['data']['family'].get('memo')) if rem else None)

    # ============================================================ 7) 방 코드 없는 공개 방문자(요청 0건) + 설정 입력 연결/지금 동기화/해제
    print('\n=== 7) 방 코드 없는 공개 방문자 = 클라우드 요청 0건 · 설정에서 방 코드 입력 연결/해제 ===')
    ctxC = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='ko-KR', timezone_id='Asia/Seoul')
    C = ctxC.new_page()
    attach(C, 'phone-settings')
    reqC = []
    C.on('request', lambda r: reqC.append(r.url) if 'firebasedatabase.app' in r.url else None)
    C.goto(URL, wait_until='domcontentloaded')
    C.wait_for_timeout(1800)
    check(len(reqC) == 0 and C.locator('#syncBadge').is_hidden(), '방 코드 없는 공개 방문자 → 클라우드 요청 0건 · 배지 숨김', 'requests=%d' % len(reqC))
    C.click('#btnSettings')
    C.wait_for_timeout(250)
    C.click('#settingsTabs button[data-stab="sync"]')
    C.wait_for_timeout(250)
    check('꺼짐' in C.inner_text('#syncStatus'), '설정 > 동기화 패널: 꺼짐 상태', C.inner_text('#syncStatus')[:36])
    C.fill('#syncRoomInput', 'short123')
    C.click('[data-sync-connect]')
    C.wait_for_timeout(400)
    check(C.evaluate("localStorage.getItem('fd_sync_room_v1')") is None and '16자' in C.inner_text('#toast'), '16자 미만 방 코드는 연결 거부 (토스트 안내)', C.inner_text('#toast')[:40])
    C.fill('#syncRoomInput', ROOM)
    C.click('[data-sync-connect]')
    C.wait_for_timeout(3200)
    check(C.evaluate("localStorage.getItem('fd_sync_room_v1')") == ROOM and len(reqC) >= 1, '설정에서 방 코드 입력 + [연결] → 실서버 GET 요청(원격 있음 → 덮어쓰기)', 'requests=%d' % len(reqC))
    check('연결됨' in C.inner_text('#syncStatus') and C.input_value('#syncRoomInput') == ROOM, '연결 후 상태 "연결됨" · 입력칸 유지', C.inner_text('#syncStatus')[:48])
    stC = state_of(C)
    check(stC['supplies']['k1'][0]['mon'] == '편집중입력' and stC['family']['memo'] == '병합메모6' and sum(1 for m in stC['momItems'] if m.get('done')) == 2,
          '설정 연결 첫 GET → 원격 데이터로 덮어쓰기 (준비물·메모·엄마 일정)', 'mon=%s memo=%s' % (stC['supplies']['k1'][0]['mon'], stC['family']['memo']))
    C.click('[data-sync-now]')
    C.wait_for_timeout(1600)
    check('동기화했어요' in C.inner_text('#toast') or '동기화하는 중' in C.inner_text('#toast'), '[지금 동기화] 버튼 동작', C.inner_text('#toast')[:40])
    C.click('[data-sync-copy-link]')
    C.wait_for_timeout(500)
    tcopy = C.inner_text('#toast')
    check(('연결 링크' in tcopy) or ('복사' in tcopy), '[🔗 연결 링크 복사] 버튼 동작', tcopy[:52])
    C.click('[data-sync-disconnect]')
    C.wait_for_timeout(700)
    check('꺼짐' in C.inner_text('#syncStatus') and C.evaluate("localStorage.getItem('fd_sync_room_v1')") is None and C.locator('#syncBadge').is_hidden(),
          '[연결 해제] → 꺼짐 · 방 코드 삭제 · 배지 숨김', C.inner_text('#syncStatus')[:36])
    C.click('#settingsClose')
    C.wait_for_timeout(200)
    rem_before_off = get_state()
    cc = C.locator('.sup-row[data-kid="k1"]').nth(0).locator('.sup-cell[data-day="fri"]')
    cc.click()
    C.wait_for_timeout(150)
    C.locator('.sup-input').fill('해제후로컬수정')
    C.keyboard.press('Enter')
    C.wait_for_timeout(1700)
    rem_after_off = get_state()
    check(rem_after_off['rev'] == rem_before_off['rev'] and rem_after_off['data']['supplies']['k1'][0].get('fri') != '해제후로컬수정', '해제 후에는 PUT 없음 (실서버 변화 없음)', rem_after_off['rev'])
    check(state_of(C)['supplies']['k1'][0]['fri'] == '해제후로컬수정', '해제 후 수정은 이 기기 로컬에만 저장')
    ctxC.close()

    # ============================================================ 8) iPad 3 iOS 9 UA → ipad.html 자동 이동 + #room 유지 + 연결
    print('\n=== 8) iPad 3 (iOS 9.3.2 UA) 자동 이동 + #room 해시 유지 ===')
    UA_IPAD3 = 'Mozilla/5.0 (iPad; CPU OS 9_3_2 like Mac OS X) AppleWebKit/601.1.46 (KHTML, like Gecko) Version/9.0 Mobile/15E148 Safari/601.1'
    ctxD = browser.new_context(viewport={'width': 1024, 'height': 768}, locale='ko-KR', timezone_id='Asia/Seoul', user_agent=UA_IPAD3)
    D = ctxD.new_page()
    attach(D, 'ios9-redirect')
    D.goto(URL + '#room=' + ROOM, wait_until='domcontentloaded')
    try:
        D.wait_for_url('**/ipad.html*', timeout=10000)
    except Exception:
        pass
    D.wait_for_timeout(2800)
    check('ipad.html#room=' + ROOM in D.url, 'iOS 9 UA + #room 링크 → ipad.html 자동 이동 · 해시 유지', D.url[-58:])
    check(D.locator('#syncBadge').is_visible() and D.evaluate("localStorage.getItem('fd_sync_room_v1')") == ROOM, '자동 이동 후에도 방 코드로 바로 연결', (D.get_attribute('#syncBadge', 'title') or '')[:44])
    check(state_of(D)['supplies']['k1'][0]['mon'] == '편집중입력', 'iOS 9 호환판 첫 연결 GET → 원격 데이터 반영')
    ctxD.close()

    ctxA.close()
    ctxB.close()
    browser.close()

app_server.shutdown()

# ---------------------------------------------------------------- 9) 정리: 임시 테스트 방 DELETE
print('\n=== 9) 정리: 임시 테스트 방 DELETE → null 확인 ===')
st, _ = req_http('DELETE', ROOM_URL)
check(st == 200, '임시 테스트 방 DELETE 200', st)
st, j = req_http('GET', STATE_URL)
check((st == 200 and j is None) or st == 404, '삭제 후 GET → null (임시 방 없음)', '%s %s' % (st, j))
st, _ = req_http('GET', BASE + '/.json')
check(st == 401, '정리 후에도 루트는 401 차단', st)

# ---------------------------------------------------------------- 10) 저장소에 임시 roomId 0건
g = subprocess.run(['git', 'grep', '-l', '-F', ROOM], cwd=ROOT, capture_output=True, text=True)
check(g.returncode != 0 and not (g.stdout or '').strip(), '생성한 테스트 roomId 가 저장소 파일에 0건', (g.stdout or '').strip())

print('\nconsole errors:', len(console_errors), console_errors[:5])
print('page errors:', len(page_errors), page_errors[:5])
check(len(console_errors) == 0 and len(page_errors) == 0, '콘솔·페이지 에러 0건', str(console_errors[:2]) + str(page_errors[:2]))

passed = sum(1 for r in RES if r[0])
failed = [r for r in RES if not r[0]]
print('\n================ REAL FIREBASE SYNC RESULT: %d/%d PASS ================' % (passed, len(RES)))
for ok, label, extra in failed:
    print('  FAIL:', label, '→', extra)

with open(os.path.join(OUT, 'sync_firebase_report.txt'), 'w', encoding='utf-8') as f:
    f.write('실서버 Firebase 양방향 동기화 검증 · %s\n통과 %d / %d\n\n' % (BASE, passed, len(RES)))
    for ok, label, extra in RES:
        f.write(('PASS  ' if ok else 'FAIL  ') + label + (('  → ' + str(extra)) if extra else '') + '\n')
    f.write('\nconsole errors: %d / page errors: %d\n' % (len(console_errors), len(page_errors)))
sys.exit(0 if passed == len(RES) else 1)
