# -*- coding: utf-8 -*-
"""우리집 가족 대시보드 · 👩 엄마 일정 · 음성/팝업 알림 · .ics 검증 스크립트
실행:
  LD_LIBRARY_PATH=/workspace/.chromedeps/usr/lib/x86_64-linux-gnu python3 work/family-tablet-dashboard/tools/test_mom_schedule.py
검증 항목:
  1) 가로 1280×800 / 1024×768: 모드 탭 [👶 아이들 보드]|[👩 엄마 일정], 엄마 탭 렌더·행 구성·넘침 0건,
     하단 가족 바 「엄마 다음 일정」 프리뷰 클릭 이동
  2) 세로 390×844 / 768×1024: 탭 4개(첫째·둘째·👩 엄마·가족), 엄마 탭 렌더·넘침 0건
  3) + 일정 추가 / 편집 / 삭제 / 부모 설정 「👩 엄마」 섹션
  4) 15:30 하원 시간(30분 전) → 15:00 정각 차임벨(523·659·784·1047Hz sine) + TTS + 인앱 팝업 + Notification 스파이 4종 동시 발동
     · 하루 1회 중복 방지 · [⏰ 5분 뒤 다시 알림] 스누즈 15:05 재발동 · 아이들 보드에서도 팝업 표시
  5) repeatDays: 오늘(화요일)이 아닌 Wednesday-only 일정은 알림 제외
  6) 🔔 팝업 알림 허용: default → 원탭 요청 → granted / denied / 미지원 정직 표시 · 🔔 알림 미리듣기 1탭 확인 · 소리 OFF
  7) [완료] 체크 → 오늘 완료 n/m 갱신 · 자정 자동 리셋
  8) 공유 코드 왕복(momItems 포함) · 예전 저장분(momItems 없음) 기본 샘플 마이그레이션
  9) 📅 캘린더(.ics) 다운로드: BEGIN:VCALENDAR · VEVENT×4 · VALARM · TRIGGER:-PT30M · TZID=Asia/Seoul
 10) 개인정보 grep 0건 · 콘솔 에러 0건
"""
import datetime
import functools
import http.server
import os
import re
import socketserver
import sys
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

# ---------------------------------------------------------------- spy (TTS · Web Audio osc · Notification)
SPY = r"""
(() => {
  window.__ttsCalls = [];
  window.__osc = [];
  window.__notifications = [];
  window.__clipPlays = [];
  window.__notifReqCount = 0;
  window.__notifPermission = 'granted';
  window.__notifGrantOnAsk = true;
  const fakeSynth = {
    speaking: false, pending: false, paused: false, onvoiceschanged: null,
    speak(u) {
      window.__ttsCalls.push({
        type: 'speak', text: u.text, lang: u.lang, rate: u.rate, pitch: u.pitch,
        voice: u.voice ? (u.voice.name || '') : '', voiceLang: u.voice ? (u.voice.lang || '') : '',
        at: Date.now()
      });
    },
    cancel() { window.__ttsCalls.push({ type: 'cancel', at: Date.now() }); },
    getVoices() {
      return [
        { name: 'Samantha', lang: 'en-US', default: true },
        { name: 'Yuna', lang: 'ko-KR', default: false },
        { name: 'Google 한국의', lang: 'ko-KR', default: false }
      ];
    },
    pause() {}, resume() {}, addEventListener() {}, removeEventListener() {}
  };
  try { Object.defineProperty(window, 'speechSynthesis', { configurable: true, get() { return fakeSynth; } }); } catch (e) {}
  window.SpeechSynthesisUtterance = function (text) { this.text = text; this.lang = ''; this.rate = 1; this.pitch = 1; this.voice = null; };
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC && AC.prototype && AC.prototype.createOscillator) {
      const orig = AC.prototype.createOscillator;
      AC.prototype.createOscillator = function () {
        const o = orig.call(this);
        window.__osc.push(o);
        return o;
      };
    }
  } catch (e) {}
  try {
    const origPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      const src = String(this.src || '');
      if (src.indexOf('data:') !== 0) {
        window.__clipPlays.push({ file: src.split('/').pop().split('?')[0], at: Date.now() });
      }
      try {
        const r = origPlay.apply(this, arguments);
        if (r && r.catch) r.catch(() => {});
        return r;
      } catch (e) { return undefined; }
    };
  } catch (e) {}
  class FakeNotification {
    constructor(title, opts) {
      opts = opts || {};
      window.__notifications.push({
        title: title, body: opts.body || '', tag: opts.tag || '', icon: opts.icon || '', at: Date.now()
      });
    }
    close() {}
    addEventListener() {}
    removeEventListener() {}
  }
  try {
    Object.defineProperty(FakeNotification, 'permission', { configurable: true, get() { return window.__notifPermission; } });
    FakeNotification.requestPermission = function (cb) {
      window.__notifReqCount++;
      const res = window.__notifGrantOnAsk ? 'granted' : 'denied';
      window.__notifPermission = res;
      if (cb) cb(res);
      return Promise.resolve(res);
    };
  } catch (e) {}
  try { Object.defineProperty(window, 'Notification', { configurable: true, writable: true, value: FakeNotification }); }
  catch (e) { window.Notification = FakeNotification; }
})();
"""

T_BASE = datetime.datetime(2026, 12, 22, 10, 35, 20)   # 화요일
T_ALERT = datetime.datetime(2026, 12, 22, 14, 55, 0)
T_LATE = datetime.datetime(2026, 12, 22, 14, 58, 0)
T_MIDNIGHT = datetime.datetime(2026, 12, 22, 23, 59, 40)
KST = datetime.timezone(datetime.timedelta(hours=9))

console_errors = []
page_errors = []


def attach(page, tag):
    page.on('console', lambda m: console_errors.append((tag, m.text)) if m.type == 'error' else None)
    page.on('pageerror', lambda e: page_errors.append((tag, str(e))))


def new_page(browser, w=1280, h=800, t=T_BASE, notif='granted', no_notif=False, no_tts=False, init_js='', **kw):
    ctx = browser.new_context(viewport={'width': w, 'height': h}, locale='ko-KR', timezone_id='Asia/Seoul', **kw)
    ctx.add_init_script(SPY)
    pre = "try { window.__notifPermission = '%s'; } catch (e) {}" % notif
    if no_notif:
        pre += " try { window.Notification = undefined; } catch (e) {}"
    if no_tts:
        pre += " try { Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: undefined }); } catch (e) {}"
    ctx.add_init_script(pre)
    if init_js:
        ctx.add_init_script(init_js)
    page = ctx.new_page()
    attach(page, 'mom-%d' % (len(RESULTS) % 89))
    page.clock.install(time=t)
    page.goto(URL, wait_until='networkidle')
    page.wait_for_timeout(700)
    return ctx, page


def spy(page):
    return page.evaluate("""() => ({
      tts: window.__ttsCalls.slice(),
      osc: window.__osc.map(o => ({ hz: Math.round(o.frequency.value), type: o.type })),
      notif: window.__notifications.slice(),
      clips: window.__clipPlays.slice(),
      nreq: window.__notifReqCount
    })""")


def clear_spy(page):
    page.evaluate("() => { window.__ttsCalls.length = 0; window.__osc.length = 0; window.__notifications.length = 0; window.__clipPlays.length = 0; }")


def speaks(page):
    return [c['text'] for c in spy(page)['tts'] if c.get('type') == 'speak']


def speak_calls(page):
    return [c for c in spy(page)['tts'] if c.get('type') == 'speak']


def fake_now(page):
    return page.evaluate("() => Date.now()")


def ts(d):
    return int(d.replace(tzinfo=KST).timestamp() * 1000)


def advance_to(page, target_ms, margin=800):
    """가짜 시계를 target_ms 직전(margin ms 전)까지 진행."""
    now = fake_now(page)
    delta = int(target_ms - now)
    if delta > margin:
        page.clock.fast_forward(delta - margin)
        page.wait_for_timeout(60)


def step_until(page, target_ms):
    """target_ms 를 확실히 넘기도록 조금 더 진행."""
    rem = int(target_ms - fake_now(page))
    page.clock.fast_forward(max(0, rem) + 120)
    page.wait_for_timeout(220)


def mom_row(page, title):
    return page.locator('#momList .mrow').filter(has_text=title).first


def state_js(page):
    return page.evaluate("() => JSON.parse(localStorage.getItem('fd_state_v1'))")


MOM_SINE = [523, 659, 784, 1047]


with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, args=['--no-sandbox', '--disable-dev-shm-usage'])

    # ================================================================ 1) 가로 1280×800
    print('\n=== 1) 가로 1280×800 · 모드 탭 · 엄마 일정 렌더 ===')
    ctx, page = new_page(browser, 1280, 800)
    check(page.locator('#modeBar').is_visible(), '가로: 모드 탭 바 표시')
    mb = page.inner_text('#modeBar').replace('\n', ' ')
    check('아이들 보드' in mb and '엄마 일정' in mb, '가로: [👶 아이들 보드] | [👩 엄마 일정] 모드 탭', mb)
    check(page.locator('#board').is_visible() and page.locator('#momPanel').is_hidden(), '가로: 처음엔 아이들 보드 (엄마 패널 숨김)')
    check(page.locator('.kidcol').count() == 2, '가로: 아이들 보드 컬럼 2개 유지')
    pv0 = page.inner_text('#momPreview').replace('\n', ' ')
    check('11:00' in pv0 and '오늘의 집안일' in pv0, '하단 가족 바 왼쪽 「엄마 다음 일정」 프리뷰(10:35 → 11:00 오늘의 집안일)', pv0)
    page.screenshot(path=os.path.join(OUT, 'landscape_1280_mompreview.png'))
    page.click('#momPreview')
    page.wait_for_timeout(300)
    check(page.locator('#momPanel').is_visible() and page.locator('#board').is_hidden() and page.locator('#familyBar').is_hidden(),
          '프리뷰 클릭 → 👩 엄마 일정으로 1탭 전환', 'panel=%s board=%s bar=%s' % (page.locator('#momPanel').is_visible(), page.locator('#board').is_visible(), page.locator('#familyBar').is_visible()))
    check('on' in (page.locator('.modebtn[data-mode="mom"]').get_attribute('class') or ''), '모드 탭 [👩 엄마 일정] 활성')
    check(page.inner_text('#momSummary') == '오늘 완료 0/4', '상단 요약: 오늘 완료 0/4', page.inner_text('#momSummary'))
    perm_txt = page.inner_text('#momPermBtn')
    check('팝업 알림 허용됨' in perm_txt and 'granted' in (page.locator('#momPermBtn').get_attribute('class') or ''),
          '🔔 팝업 알림 상태 배지(허용됨)', perm_txt)
    acts = page.locator('.mom-actions').inner_text().replace('\n', ' ')
    check('알림 미리듣기' in acts and '캘린더(.ics) 저장' in acts and '일정 추가' in acts, '상단 버튼: 미리듣기 · .ics 저장 · + 일정 추가', acts)
    rows = page.locator('#momList .mrow')
    check(rows.count() == 4, '기본 샘플 일정 4개', rows.count())
    txts = [rows.nth(i).inner_text().replace('\n', ' ') for i in range(rows.count())]
    check(all(rows.nth(i).locator('.mr-time').inner_text() == tm for i, tm in enumerate(['08:30', '11:00', '15:30', '17:00'])),
          '시간순 정렬: 08:30 · 11:00 · 15:30 · 17:00', [rows.nth(i).locator('.mr-time').inner_text() for i in range(rows.count())])
    t0 = txts[0]
    check(all(k in t0 for k in ['08:30', '등원', '등원 준비', '10분 전', '완료']), '행 구성 [시간][카테고리 칩][제목][🔔 10분 전][완료][편집/삭제]', t0)
    t2 = txts[2]
    check(all(k in t2 for k in ['15:30', '하원', '하원 시간', '🔔 30분 전']), '15:30 하원 시간 · 30분 전 배지', t2)
    check(rows.nth(0).locator('button').count() == 3 and rows.nth(0).locator('[data-mom-edit]').count() == 1 and rows.nth(0).locator('[data-mom-del]').count() == 1,
          '행마다 [완료] [편집] [삭제] 버튼 3개')
    check('past' in (rows.nth(0).get_attribute('class') or ''), '지난 일정(08:30) 흐림(past)')
    c1 = rows.nth(1).get_attribute('class') or ''
    check('next' in c1 and 'imminent' in c1, '다음·임박 일정(11:00, 25분 뒤) 강조', c1)
    check('next' not in (rows.nth(2).get_attribute('class') or ''), '15:30 일정은 아직 다음 강조 아님')
    check(page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), '1280: 가로 넘침 없음')
    check(page.evaluate('document.documentElement.scrollHeight <= innerHeight + 1'), '1280: 세로 넘침 없음')
    page.screenshot(path=os.path.join(OUT, 'mom_tab_1280.png'))
    print('  saved mom_tab_1280.png')
    page.click('.modebtn[data-mode="kids"]')
    page.wait_for_timeout(250)
    check(page.locator('#board').is_visible() and page.locator('#momPanel').is_hidden() and page.locator('#familyBar').is_visible(), '모드 탭 [아이들 보드] → 원래 보드로 복귀')
    ctx.close()

    # 1024×768
    ctx, page = new_page(browser, 1024, 768)
    page.click('.modebtn[data-mode="mom"]')
    page.wait_for_timeout(250)
    check(page.locator('#momList .mrow').count() == 4 and page.locator('#momPanel').is_visible(), '1024×768: 엄마 일정 탭 렌더')
    check(page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1') and page.evaluate('document.documentElement.scrollHeight <= innerHeight + 1'), '1024×768: 넘침 없음')
    page.screenshot(path=os.path.join(OUT, 'mom_tab_1024.png'))
    ctx.close()

    # ================================================================ 2) 세로 390×844 · 768×1024
    print('\n=== 2) 세로 390×844 · 768×1024 ===')
    ctx, page = new_page(browser, 390, 844, device_scale_factor=2, is_mobile=True, has_touch=True)
    tabs = page.locator('#kidTabs button')
    check(tabs.count() == 4, '세로: 탭 4개(첫째 · 둘째 · 👩 엄마 · 가족)', page.inner_text('#kidTabs').replace('\n', ' '))
    tn = [tabs.nth(i).inner_text().replace('\n', ' ') for i in range(tabs.count())]
    check(any('첫째' in x for x in tn) and any('둘째' in x for x in tn) and any('엄마' in x for x in tn) and any('가족' in x for x in tn) and '엄마' in tn[2],
          '세로: 탭 순서 첫째·둘째·👩 엄마·가족', tn)
    check(page.locator('#modeBar').is_hidden(), '세로: 가로용 모드 탭 숨김')
    page.click('#kidTabs button[data-tab="mom"]')
    page.wait_for_timeout(350)
    check(page.locator('#momPanel').is_visible() and page.locator('#board').is_hidden(), '세로: 👩 엄마 탭 → 엄마 일정 패널 표시')
    check(page.inner_text('#momSummary') == '오늘 완료 0/4', '세로: 상단 요약 오늘 완료 0/4')
    check(page.locator('#momList .mrow').count() == 4, '세로: 일정 행 4개')
    check(page.locator('#momPermBtn').is_visible() and page.locator('[data-mom-ics]').is_visible() and page.locator('[data-mom-add]').is_visible() and page.locator('[data-mom-preview]').is_visible(),
          '세로: 허용 배지 · 미리듣기 · .ics · + 일정 추가 버튼 보임')
    check(page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), '390: 가로 넘침 없음')
    check(page.evaluate('document.documentElement.scrollHeight <= innerHeight + 1'), '390: 세로 넘침 없음')
    page.screenshot(path=os.path.join(OUT, 'mom_tab_390.png'))
    print('  saved mom_tab_390.png')
    page.click('#kidTabs button[data-tab="k2"]')
    page.wait_for_timeout(300)
    check(page.locator('.kidcol.active').get_attribute('data-kid') == 'k2' and page.locator('#momPanel').is_hidden(), '세로: 둘째 탭으로 복귀')
    # 390에서 추가 모달도 넘침 없이 열림
    page.click('#kidTabs button[data-tab="mom"]')
    page.wait_for_timeout(250)
    page.click('[data-mom-add]')
    page.wait_for_timeout(300)
    check(page.locator('#momEditModal').is_visible() and page.locator('#settingsModal').is_hidden(), '세로: + 일정 추가 모달 열림')
    check(page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), '390: 추가 모달 가로 넘침 없음')
    page.screenshot(path=os.path.join(OUT, 'mom_edit_390.png'))
    page.click('#momEditClose')
    page.wait_for_timeout(200)
    ctx.close()

    ctx, page = new_page(browser, 768, 1024)
    page.click('#kidTabs button[data-tab="mom"]')
    page.wait_for_timeout(300)
    check(page.locator('#momPanel').is_visible() and page.locator('#momList .mrow').count() == 4, '768×1024 세로 태블릿: 엄마 일정 렌더')
    check(page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1') and page.evaluate('document.documentElement.scrollHeight <= innerHeight + 1'), '768×1024: 넘침 없음')
    page.screenshot(path=os.path.join(OUT, 'mom_tab_768.png'))
    ctx.close()

    # ================================================================ 3) 추가 · 편집 · 삭제 · 부모 설정
    print('\n=== 3) + 일정 추가 · 편집 · 삭제 · 부모 설정 👩 엄마 섹션 ===')
    ctx, page = new_page(browser, 1280, 800)
    page.on('dialog', lambda d: d.accept())
    page.click('.modebtn[data-mode="mom"]')
    page.wait_for_timeout(250)
    page.click('[data-mom-add]')
    page.wait_for_timeout(300)
    check(page.locator('#momEditModal').is_visible() and '추가' in page.inner_text('#momEditTitle'), '「+ 일정 추가」 모달 열림', page.inner_text('#momEditTitle'))
    check('08:50' in page.inner_text('#momEditDesc'), '추가 폼: 기본 09:00 · 10분 전 → 알림 08:50 미리보기', page.inner_text('#momEditDesc'))
    page.locator('#momEditBody [data-mf="title"]').fill('장보기')
    page.locator('#momEditBody [data-mf="time"]').fill('10:00')
    page.locator('#momEditBody [data-mf="category"]').select_option('살림')
    page.locator('#momEditBody [data-mf="remindBefore"]').fill('15')
    page.wait_for_timeout(150)
    page.locator('#momEditBody [data-mf="note"]').fill('마트 들르기')
    page.wait_for_timeout(150)
    desc = page.inner_text('#momEditDesc')
    check('09:45' in desc and '15분 전' in desc, '알림 시각 미리보기 갱신: 09:45 (10:00 일정 · 15분 전)', desc)
    page.click('#momEditBody [data-mom-day="0"]')   # 일요일 끔
    page.click('#momEditBody [data-mom-day="6"]')   # 토요일 끔
    page.wait_for_timeout(150)
    on_days = page.evaluate("() => Array.from(document.querySelectorAll('#momEditBody [data-mom-day].on')).map(b => b.dataset.momDay)")
    check(sorted(on_days) == ['1', '2', '3', '4', '5'], '반복 요일 선택: 월~금 (일·토 끔)', on_days)
    page.click('#momEditBody [data-mom-edit-save]')
    page.wait_for_timeout(300)
    check(page.locator('#momEditModal').is_hidden(), '저장 → 모달 닫힘')
    check(page.locator('#momList .mrow').count() == 5, '저장 → 일정 5개', page.locator('#momList .mrow').count())
    rj = mom_row(page, '장보기').inner_text().replace('\n', ' ')
    check(all(k in rj for k in ['10:00', '살림', '장보기', '🔔 15분 전', '📝 마트 들르기', '월·화·수·목·금요일']),
          '추가된 행: 시간·카테고리·제목·🔔 15분 전·메모·반복 표시', rj)
    stj = state_js(page)['momItems'][-1]
    check(stj['time'] == '10:00' and stj['title'] == '장보기' and stj['category'] == '살림' and stj['remindBefore'] == 15
          and stj['repeatDays'] == [1, 2, 3, 4, 5] and stj['note'] == '마트 들르기' and stj['done'] is False,
          'state.momItems 저장 스키마', stj)
    check(page.inner_text('#momSummary') == '오늘 완료 0/5', '오늘(화) 활성 일정 5개 → 오늘 완료 0/5', page.inner_text('#momSummary'))

    # 편집
    mom_row(page, '장보기').locator('[data-mom-edit]').click()
    page.wait_for_timeout(300)
    check('편집' in page.inner_text('#momEditTitle'), '행 ✏️ → 편집 모달', page.inner_text('#momEditTitle'))
    check(page.locator('#momEditBody [data-mf="title"]').input_value() == '장보기' and page.locator('#momEditBody [data-mf="remindBefore"]').input_value() == '15', '편집 폼에 기존 값 채워짐')
    page.locator('#momEditBody [data-mf="title"]').fill('장보기 (오전)')
    page.click('#momEditBody [data-mom-quick="30"]')
    page.wait_for_timeout(120)
    check(page.locator('#momEditBody [data-mf="remindBefore"]').input_value() == '30', '빠른 선택 [30분 전] → 값 30')
    page.click('#momEditBody [data-mom-edit-save]')
    page.wait_for_timeout(300)
    rj2 = mom_row(page, '장보기 (오전)').inner_text().replace('\n', ' ')
    check('🔔 30분 전' in rj2 and '월·화·수·목·금요일' in rj2, '편집 저장: 제목·🔔 30분 전 반영, 반복 유지', rj2)

    # .ics 에 요일 반복(RRULE) 확인 (월~금 일정 포함 상태)
    with page.expect_download() as dl_info:
        page.click('[data-mom-ics]')
    dl = dl_info.value
    ics_wd = open(dl.path(), encoding='utf-8', newline='').read()
    check('RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR' in ics_wd, '.ics: 월~금 일정 RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', [l for l in ics_wd.split('\r\n') if 'BYDAY' in l][:1])
    wd_events = [ev for ev in ics_wd.split('BEGIN:VEVENT') if 'BYDAY=MO,TU,WE,TH,FR' in ev]
    check(len(wd_events) == 1 and 'TRIGGER:-PT30M' in wd_events[0] and 'SUMMARY:장보기 (오전)' in wd_events[0], '.ics: 장보기 VEVENT 에 30분 전 VALARM(TRIGGER:-PT30M) 포함', wd_events[0].replace('\r\n', ' | ')[:180] if wd_events else 'none')

    # 삭제
    page.wait_for_timeout(200)
    mom_row(page, '장보기 (오전)').locator('[data-mom-del]').click()
    page.wait_for_timeout(350)
    check(page.locator('#momList .mrow').count() == 4 and '장보기' not in page.inner_text('#momList'), '행 ✕ → 확인 후 삭제 (4개로 복귀)')
    check(page.inner_text('#momSummary') == '오늘 완료 0/4', '삭제 후 오늘 완료 0/4')

    # 부모 설정 👩 엄마 섹션
    page.click('#btnSettings')
    page.wait_for_timeout(300)
    page.click('#settingsTabs button[data-stab="mom"]')
    page.wait_for_timeout(300)
    sb = page.inner_text('#settingsBody')
    check('👩 엄마 일정' in sb and page.locator('#settingsBody .mom-ed').count() == 4, '부모 설정 👩 엄마 섹션: 일정 4개 편집 행', page.locator('#settingsBody .mom-ed').count())
    inp = page.locator('#settingsBody input[data-mf="title"][data-mid="m2"]')
    check(inp.input_value() == '하원 시간', '설정 섹션: m2 제목 하원 시간 로드')
    inp.fill('하원 (수정)')
    inp.dispatch_event('change')
    page.wait_for_timeout(350)
    check(mom_row(page, '하원 (수정)').count() == 1, '설정에서 제목 수정 → 엄마 일정 탭 행 반영')
    page.click('#settingsBody [data-add-mom]')
    page.wait_for_timeout(300)
    check(state_js(page)['momItems'].__len__() == 5, '설정 섹션: + 엄마 일정 추가 → 5개')
    page.locator('#settingsBody [data-del-mom]').last.click()
    page.wait_for_timeout(300)
    check(state_js(page)['momItems'].__len__() == 4, '설정 섹션: ✕ 삭제 → 4개')
    page.screenshot(path=os.path.join(OUT, 'settings_mom_1280.png'))
    page.click('#settingsClose')
    page.wait_for_timeout(150)
    ctx.close()

    # ================================================================ 4) 15:00 정각 4종 알림 · 스누즈
    print('\n=== 4) 15:00 정각 알림: 차임벨 + TTS + 인앱 팝업 + Notification ===')
    ctx, page = new_page(browser, 1280, 800, t=T_ALERT)
    pv = page.inner_text('#momPreview').replace('\n', ' ')
    check('🔔 15:00 하원 시간 30분 전 알림' in pv, '14:55 프리뷰: 「🔔 15:00 하원 시간 30분 전 알림」', pv)
    page.click('.modebtn[data-mode="mom"]')
    page.wait_for_timeout(250)
    target = ts(datetime.datetime(2026, 12, 22, 15, 0, 0))
    clear_spy(page)
    advance_to(page, target, margin=900)
    page.wait_for_timeout(100)
    s0 = spy(page)
    check(page.locator('#momAlert').is_hidden() and len([c for c in s0['tts'] if c['type'] == 'speak']) == 0 and len(s0['osc']) == 0 and len(s0['notif']) == 0,
          '15:00 전(14:59대)에는 아직 알림이 발동하지 않음', 'hidden=%s tts=%d osc=%d notif=%d' % (page.locator('#momAlert').is_hidden(), len(s0['tts']), len(s0['osc']), len(s0['notif'])))
    step_until(page, target)
    page.wait_for_timeout(200)
    s = spy(page)
    checks = []
    # 1) 엄마 전용 차임벨
    osc = s['osc']
    checks.append(('차임벨 4음 523→659→784→1047Hz sine', [o['hz'] for o in osc] == MOM_SINE and all(o['type'] == 'sine' for o in osc)))
    # 2) 짧은 음성 클립(mom_pickup_30.mp3 = "하원 30분 전!")
    sp = [c for c in s['tts'] if c['type'] == 'speak']
    clips = s['clips']
    checks.append(('음성 클립 mom_pickup_30.mp3 재생 ("하원 30분 전!")', len(clips) == 1 and clips[0]['file'] == 'mom_pickup_30.mp3'))
    checks.append(('음성 클립 발동 시각 = 15:00 정각', bool(clips) and target <= clips[0]['at'] <= target + 2500))
    checks.append(('클립이 있으니 TTS(speak)는 호출 안 함', len(sp) == 0))
    # 3) 인앱 팝업
    check(page.locator('#momAlert').is_visible(), '인앱 팝업 카드 표시')
    checks.append(('팝업 제목 = 하원 시간', page.inner_text('#momAlertTitle') == '하원 시간'))
    checks.append(('팝업 부제 = 15:30 · 30분 전이에요!', '15:30' in page.inner_text('#momAlertSub') and '30분 전이에요' in page.inner_text('#momAlertSub')))
    checks.append(('팝업 카테고리 칩 = 하원', page.inner_text('#momAlertCat') == '하원'))
    checks.append(('팝업 버튼 [✅ 확인] · [⏰ 5분 뒤 다시 알림]', '확인' in page.inner_text('#momAlertOk') and '5분 뒤 다시 알림' in page.inner_text('#momAlertSnooze')))
    # 4) Notification 스파이
    nf = s['notif']
    checks.append(('Notification 1건 · 제목 「👩 엄마 일정 · 하원 시간 30분 전」', len(nf) == 1 and nf[0]['title'] == '👩 엄마 일정 · 하원 시간 30분 전'))
    checks.append(('Notification 본문 「15:30 · 30분 전 알림」', bool(nf) and nf[0]['body'] == '15:30 · 30분 전 알림'))
    checks.append(('Notification tag = mom-alert-m2', bool(nf) and nf[0]['tag'] == 'mom-alert-m2'))
    for label, ok in checks:
        check(ok, '4종 알림 · ' + label, '' if ok else s)
    check(len(osc) == 4 and len(clips) == 1 and len(nf) == 1 and page.locator('#momAlert').is_visible(),
          '4종 채널(차임벨·음성 클립·인앱 팝업·시스템 알림) 동시 발동', 'osc=%d clips=%d popup=%s notif=%d' % (len(osc), len(clips), page.locator('#momAlert').is_visible(), len(nf)))
    page.screenshot(path=os.path.join(OUT, 'mom_popup_1280.png'))
    print('  saved mom_popup_1280.png')

    # 하루 1회 중복 방지
    clear_spy(page)
    page.clock.fast_forward(3000)
    page.wait_for_timeout(250)
    sd = spy(page)
    check(not [c for c in sd['tts'] if c['type'] == 'speak'] and sd['clips'] == [] and len(sd['osc']) == 0 and len(sd['notif']) == 0 and page.locator('#momAlert').is_visible(),
          '같은 알림은 하루 1회만 (중복 발동 없음 · 팝업 유지)', 'tts=%d clips=%d osc=%d notif=%d' % (len(sd['tts']), len(sd['clips']), len(sd['osc']), len(sd['notif'])))

    # [⏰ 5분 뒤 다시 알림] 스누즈
    clear_spy(page)
    page.click('#momAlertSnooze')
    page.wait_for_timeout(250)
    check(page.locator('#momAlert').is_hidden(), '[⏰ 5분 뒤 다시 알림] 클릭 → 팝업 닫힘')
    check('5분 뒤' in page.inner_text('#toast'), '스누즈 토스트 안내', page.inner_text('#toast'))
    # 아이들 보드로 전환해도 스누즈 재발동 확인
    page.click('.modebtn[data-mode="kids"]')
    page.wait_for_timeout(200)
    clear_spy(page)
    page.clock.fast_forward(4 * 60 * 1000)
    page.wait_for_timeout(200)
    s_mid = spy(page)
    check(page.locator('#momAlert').is_hidden() and len([c for c in s_mid['tts'] if c['type'] == 'speak']) == 0 and s_mid['clips'] == [], '스누즈 4분 뒤에는 아직 재발동 안 함')
    page.clock.fast_forward(60 * 1000 + 3000)
    page.wait_for_timeout(300)
    s2 = spy(page)
    sp2 = [c for c in s2['tts'] if c['type'] == 'speak']
    cl2 = s2['clips']
    check(len(cl2) == 1 and cl2[0]['file'] == 'mom_pickup_30.mp3' and sp2 == [], '15:05 스누즈 재발동 — 음성 클립 mom_pickup_30.mp3', [c['file'] for c in cl2])
    at2 = datetime.datetime.fromtimestamp(cl2[0]['at'] / 1000, KST) if cl2 else None
    check(bool(at2) and at2.strftime('%H:%M') == '15:05' and at2.second <= 15, '스누즈 재발동 시각 = 15:05 (5분 뒤)', at2.strftime('%H:%M:%S') if at2 else '-')
    check([o['hz'] for o in s2['osc']] == MOM_SINE and all(o['type'] == 'sine' for o in s2['osc']), '15:05 스누즈 차임벨 재발동')
    check(page.locator('#momAlert').is_visible() and page.locator('#board').is_visible() and '5분 뒤 다시 알림' in page.inner_text('#momAlertBadge'),
          '15:05 스누즈 팝업 재표시 (아이들 보드 위에서도 표시)', page.inner_text('#momAlertBadge'))
    check(len(s2['notif']) == 1 and s2['notif'][0]['title'] == '👩 엄마 일정 · 하원 시간 30분 전', '15:05 스누즈 Notification 재발동', s2['notif'][:1])
    page.screenshot(path=os.path.join(OUT, 'mom_popup_kids_board_1280.png'))
    page.click('#momAlertOk')
    page.wait_for_timeout(200)
    check(page.locator('#momAlert').is_hidden(), '[✅ 확인] 클릭 → 팝업 닫힘')

    # 17:00 저녁 준비(remindBefore=0) — 클립 없는 기본 제목은 짧은 TTS 폴백 "저녁 준비!"
    clear_spy(page)
    target17 = ts(datetime.datetime(2026, 12, 22, 17, 0, 0))
    page.clock.fast_forward(int(target17 - fake_now(page)) + 1200)
    page.wait_for_timeout(300)
    s17 = spy(page)
    sp17 = [c for c in s17['tts'] if c['type'] == 'speak']
    check([c['text'] for c in sp17] == ['저녁 준비!'] and s17['clips'] == [], 'remindBefore=0 → 짧은 문구 "저녁 준비!" (TTS 폴백 · 클립 없음)', [c['text'] for c in sp17])
    check(bool(sp17) and 1.05 <= float(sp17[0]['rate']) <= 1.1 and sp17[0]['lang'] == 'ko-KR', 'TTS 폴백 rate 1.05~1.1 · ko-KR', sp17[0]['rate'] if sp17 else '-')
    check(page.locator('#momAlert').is_visible() and page.inner_text('#momAlertTitle') == '저녁 준비', '17:00 저녁 준비 팝업')
    ctx.close()

    # ================================================================ 5) repeatDays
    print('\n=== 5) repeatDays: 오늘(화)이 아닌 수요일 전용 일정은 알림 제외 ===')
    ctx, page = new_page(browser, 1280, 800, t=T_LATE)
    page.evaluate("""() => {
      const s = JSON.parse(localStorage.getItem('fd_state_v1'));
      s.momItems.push({ id: 'mw', time: '15:30', title: '수요일만', category: '일정', remindBefore: 30, repeatDays: [3], done: false, doneOn: null, note: '' });
      localStorage.setItem('fd_state_v1', JSON.stringify(s));
    }""")
    page.reload(wait_until='networkidle')
    page.wait_for_timeout(600)
    page.click('.modebtn[data-mode="mom"]')
    page.wait_for_timeout(250)
    mw = mom_row(page, '수요일만')
    check(mw.count() == 1 and 'offday' in (mw.get_attribute('class') or ''), '수요일 전용 일정은 오늘(화) 흐림(offday) 표시', mw.get_attribute('class'))
    check(page.inner_text('#momSummary') == '오늘 완료 0/4', '오늘 완료 n/m 에서 오늘 아닌 일정 제외(0/4)', page.inner_text('#momSummary'))
    clear_spy(page)
    target15 = ts(datetime.datetime(2026, 12, 22, 15, 0, 0))
    page.clock.fast_forward(int(target15 - fake_now(page)) + 1500)
    page.wait_for_timeout(300)
    s3 = spy(page)
    nf3 = s3['notif']
    sp3 = [c['text'] for c in s3['tts'] if c['type'] == 'speak']
    cl3 = [c['file'] for c in s3['clips']]
    check(sp3 == [] and cl3 == ['mom_pickup_30.mp3'] and len(nf3) == 1 and nf3[0]['title'].endswith('하원 시간 30분 전') and page.inner_text('#momAlertTitle') == '하원 시간',
          '15:00 알림은 오늘(화) 일정인 「하원 시간」만 발동 (수요일 전용 제외)', 'clips=%s notif=%s' % (cl3, [n['title'] for n in nf3]))
    ctx.close()

    # ================================================================ 5b) 커스텀 제목 → 짧은 TTS 폴백 / TTS 불가 → mom_alert.mp3
    print('\n=== 5b) 커스텀 엄마 일정 제목 → 짧은 TTS 폴백 · TTS 불가 시 mom_alert.mp3 ===')
    ctx, page = new_page(browser, 1280, 800, t=T_LATE)
    page.evaluate("""() => {
      const s = JSON.parse(localStorage.getItem('fd_state_v1'));
      s.momItems.push({ id: 'mc', time: '16:00', title: '치과 예약', category: '일정', remindBefore: 30, repeatDays: 'all', done: false, doneOn: null, note: '' });
      localStorage.setItem('fd_state_v1', JSON.stringify(s));
    }""")
    page.reload(wait_until='networkidle')
    page.wait_for_timeout(600)
    clear_spy(page)
    target1530 = ts(datetime.datetime(2026, 12, 22, 15, 30, 0))
    page.clock.fast_forward(int(target1530 - fake_now(page)) + 1500)
    page.wait_for_timeout(300)
    sc = spy(page)
    spc = [c for c in sc['tts'] if c['type'] == 'speak']
    check([c['text'] for c in spc] == ['치과 예약 30분 전!'] and sc['clips'] == [], '커스텀 제목 「치과 예약 30분 전!」 → 짧은 TTS 폴백 (엄마·호칭 없음)', [c['text'] for c in spc])
    check(bool(spc) and 1.05 <= float(spc[0]['rate']) <= 1.1 and spc[0]['lang'] == 'ko-KR', '커스텀 제목 TTS rate 1.05~1.1 · ko-KR', spc[0]['rate'] if spc else '-')
    check(len(sc['notif']) == 1 and sc['notif'][0]['title'] == '👩 엄마 일정 · 치과 예약 30분 전' and page.inner_text('#momAlertTitle') == '치과 예약', '커스텀 제목도 팝업·Notification 정상', sc['notif'][:1])
    ctx.close()

    # speechSynthesis 없는 환경 → mom_alert.mp3 폴백
    ctx, page = new_page(browser, 1280, 800, t=T_LATE, no_tts=True)
    page.evaluate("""() => {
      const s = JSON.parse(localStorage.getItem('fd_state_v1'));
      s.momItems.push({ id: 'mc', time: '16:00', title: '치과 예약', category: '일정', remindBefore: 30, repeatDays: 'all', done: false, doneOn: null, note: '' });
      localStorage.setItem('fd_state_v1', JSON.stringify(s));
    }""")
    page.reload(wait_until='networkidle')
    page.wait_for_timeout(600)
    clear_spy(page)
    page.clock.fast_forward(int(target1530 - fake_now(page)) + 1500)
    page.wait_for_timeout(300)
    sf = spy(page)
    check([c['file'] for c in sf['clips']] == ['mom_alert.mp3'] and [c for c in sf['tts'] if c['type'] == 'speak'] == [], 'TTS 불가 환경 → mom_alert.mp3 폴백 재생', [c['file'] for c in sf['clips']])
    check(page.locator('#momAlert').is_visible() and page.inner_text('#momAlertTitle') == '치과 예약', 'TTS 불가여도 인앱 팝업 정상')
    ctx.close()

    # ================================================================ 6) 알림 권한 · 미리듣기 · 소리 OFF
    print('\n=== 6) 🔔 팝업 알림 허용 요청 · 미리듣기 · 소리 OFF ===')
    ctx, page = new_page(browser, 1280, 800, notif='default')
    page.click('.modebtn[data-mode="mom"]')
    page.wait_for_timeout(250)
    check('팝업 알림 허용' in page.inner_text('#momPermBtn') and '허용됨' not in page.inner_text('#momPermBtn'), '권한 전: 「🔔 팝업 알림 허용」 버튼', page.inner_text('#momPermBtn'))
    page.click('#momPermBtn')
    page.wait_for_timeout(350)
    check('허용됨' in page.inner_text('#momPermBtn') and 'granted' in (page.locator('#momPermBtn').get_attribute('class') or ''), '원탭 요청 → 허용됨 표시', page.inner_text('#momPermBtn'))
    check(spy(page)['nreq'] == 1, 'Notification.requestPermission() 1회 호출', spy(page)['nreq'])
    check('허용했어요' in page.inner_text('#toast'), '허용 토스트', page.inner_text('#toast'))
    # 미리듣기 1탭: 차임벨 + 음성 + 팝업 + 알림
    clear_spy(page)
    page.click('[data-mom-preview]')
    page.wait_for_timeout(350)
    sm = spy(page)
    spm = [c for c in sm['tts'] if c['type'] == 'speak']
    check([c['file'] for c in sm['clips']] == ['mom_pickup_30.mp3'] and spm == [], '🔔 알림 미리듣기 → 음성 클립 mom_pickup_30.mp3 ("하원 30분 전!")', [c['file'] for c in sm['clips']])
    check([o['hz'] for o in sm['osc']] == MOM_SINE and all(o['type'] == 'sine' for o in sm['osc']), '미리듣기 → 엄마 전용 차임벨(523·659·784·1047 sine)')
    check(page.locator('#momAlert').is_visible() and '미리듣기' in page.inner_text('#momAlertBadge') and page.inner_text('#momAlertTitle') == '하원 시간', '미리듣기 → 인앱 팝업(미리듣기 배지)', page.inner_text('#momAlertBadge'))
    check(len(sm['notif']) == 1 and sm['notif'][0]['title'] == '👩 엄마 일정 · 하원 시간 30분 전', '미리듣기 → Notification 1건', sm['notif'][:1])
    page.screenshot(path=os.path.join(OUT, 'mom_preview_popup_1280.png'))
    page.click('#momAlertOk')
    page.wait_for_timeout(150)
    # 소리 OFF → 팝업·알림은 가고 소리(차임벨·음성 클립·TTS)만 생략
    page.click('#btnSound')
    page.wait_for_timeout(150)
    clear_spy(page)
    page.click('[data-mom-preview]')
    page.wait_for_timeout(300)
    so = spy(page)
    check(not [c for c in so['tts'] if c['type'] == 'speak'] and so['clips'] == [] and len(so['osc']) == 0 and page.locator('#momAlert').is_visible() and len(so['notif']) == 1,
          '소리 OFF → 차임벨·음성 클립·TTS 생략, 팝업·시스템 알림은 유지', 'tts=%d clips=%d osc=%d popup=%s notif=%d' % (len(so['tts']), len(so['clips']), len(so['osc']), page.locator('#momAlert').is_visible(), len(so['notif'])))
    page.click('#momAlertOk')
    page.click('#btnSound')
    ctx.close()

    # denied
    ctx, page = new_page(browser, 1280, 800, notif='denied')
    page.click('.modebtn[data-mode="mom"]')
    page.wait_for_timeout(250)
    check('차단됨' in page.inner_text('#momPermBtn') and 'denied' in (page.locator('#momPermBtn').get_attribute('class') or ''), '권한 차단됨: 「🚫 팝업 알림 차단됨」 정직 표시', page.inner_text('#momPermBtn'))
    clear_spy(page)
    page.click('[data-mom-preview]')
    page.wait_for_timeout(300)
    sd2 = spy(page)
    check(page.locator('#momAlert').is_visible() and [c['file'] for c in sd2['clips']] == ['mom_pickup_30.mp3'] and len(sd2['osc']) == 4 and len(sd2['notif']) == 0,
          '권한 없음 → 인앱 팝업+음성으로 안전 폴백 (Notification 발행 안 함)', 'clips=%s notif=%d popup=%s' % ([c['file'] for c in sd2['clips']], len(sd2['notif']), page.locator('#momAlert').is_visible()))
    page.click('#momAlertOk')
    ctx.close()

    # unsupported
    ctx, page = new_page(browser, 1280, 800, no_notif=True)
    page.click('.modebtn[data-mode="mom"]')
    page.wait_for_timeout(250)
    check('미지원' in page.inner_text('#momPermBtn') and 'unsupported' in (page.locator('#momPermBtn').get_attribute('class') or ''), 'Notification 미지원: 「🔕 팝업 알림 미지원」 정직 표시', page.inner_text('#momPermBtn'))
    clear_spy(page)
    page.click('[data-mom-preview]')
    page.wait_for_timeout(300)
    su = spy(page)
    check(page.locator('#momAlert').is_visible() and [c['file'] for c in su['clips']] == ['mom_pickup_30.mp3'] and len(su['osc']) == 4, '미지원 브라우저 → 인앱 팝업+음성 클립 정상 동작')
    ctx.close()

    # ================================================================ 7) 완료 체크 · n/m · 자정 리셋
    print('\n=== 7) [완료] 체크 → 오늘 완료 n/m · 자정 자동 리셋 ===')
    ctx, page = new_page(browser, 1280, 800, t=T_MIDNIGHT,
                         init_js="try { localStorage.setItem('fd_state_v1', JSON.stringify({ v: 1, settings: { nightAuto: false } })); } catch (e) {}")
    page.click('.modebtn[data-mode="mom"]')
    page.wait_for_timeout(250)
    check(page.inner_text('#momSummary') == '오늘 완료 0/4', '23:59 시작: 오늘 완료 0/4', page.inner_text('#momSummary'))
    mom_row(page, '등원 준비').locator('[data-mom-done]').click()
    page.wait_for_timeout(250)
    check(page.inner_text('#momSummary') == '오늘 완료 1/4', '완료 체크 → 오늘 완료 1/4', page.inner_text('#momSummary'))
    r1 = mom_row(page, '등원 준비')
    check('done' in (r1.get_attribute('class') or '') and '✓ 완료' in r1.locator('[data-mom-done]').inner_text(), '완료 행 done 스타일 · ✓ 완료 버튼', r1.locator('[data-mom-done]').inner_text())
    m1 = [x for x in state_js(page)['momItems'] if x['id'] == 'm1'][0]
    check(m1['done'] is True and m1['doneOn'] == '2026-12-22', 'state.momItems m1 done/doneOn 저장', m1)
    mom_row(page, '하원 시간').locator('[data-mom-done]').click()
    page.wait_for_timeout(250)
    check(page.inner_text('#momSummary') == '오늘 완료 2/4', '하원 시간 완료 → 2/4', page.inner_text('#momSummary'))
    mom_row(page, '등원 준비').locator('[data-mom-done]').click()
    page.wait_for_timeout(250)
    check(page.inner_text('#momSummary') == '오늘 완료 1/4' and 'done' not in (mom_row(page, '등원 준비').get_attribute('class') or ''), '완료 다시 누르면 취소 → 1/4', page.inner_text('#momSummary'))
    # 자정 경과
    page.clock.fast_forward(35000)
    page.wait_for_timeout(400)
    check(page.inner_text('#momSummary') == '오늘 완료 0/4', '자정 지나면 완료 자동 리셋 → 0/4', page.inner_text('#momSummary'))
    m2 = [x for x in state_js(page)['momItems'] if x['id'] == 'm2'][0]
    check(m2['done'] is False and m2['doneOn'] is None, '자정 리셋: state.momItems done 초기화', m2)
    check('12월 23일' in page.inner_text('.mom-date'), '날짜 표시도 12월 23일 수요일로 갱신', page.inner_text('.mom-date'))
    ctx.close()

    # ================================================================ 8) 공유 코드 왕복 · 마이그레이션
    print('\n=== 8) 공유 코드 왕복(momItems 포함) · 예전 저장분 마이그레이션 ===')
    ctxA, pa = new_page(browser, 1280, 800)
    pa.click('.modebtn[data-mode="mom"]')
    pa.wait_for_timeout(250)
    mom_row(pa, '등원 준비').locator('[data-mom-done]').click()
    pa.wait_for_timeout(200)
    pa.click('[data-mom-add]')
    pa.wait_for_timeout(300)
    pa.locator('#momEditBody [data-mf="title"]').fill('장보기')
    pa.locator('#momEditBody [data-mf="time"]').fill('10:00')
    pa.locator('#momEditBody [data-mf="category"]').select_option('살림')
    pa.locator('#momEditBody [data-mf="remindBefore"]').fill('15')
    pa.locator('#momEditBody [data-mf="note"]').fill('마트 들르기')
    pa.click('#momEditBody [data-mom-edit-save]')
    pa.wait_for_timeout(300)
    check(pa.inner_text('#momSummary') == '오늘 완료 1/5', 'A 기기: 완료 1 + 추가 1 → 오늘 완료 1/5', pa.inner_text('#momSummary'))
    pa.click('#btnSettings')
    pa.wait_for_timeout(250)
    pa.click('#settingsTabs button[data-stab="sync"]')
    pa.wait_for_timeout(250)
    pa.click('[data-share-copy]')
    pa.wait_for_timeout(600)
    code = pa.input_value('#shareCodeOut')
    check(code.startswith('FD1.') and len(code) < 3500, '공유 코드 생성(momItems 포함)', code[:24] + '… (' + str(len(code)) + '자)')
    ctxA.close()

    ctxB, pb = new_page(browser, 1280, 800)
    pb.on('dialog', lambda d: d.accept())
    pb.click('#btnSettings')
    pb.wait_for_timeout(250)
    pb.click('#settingsTabs button[data-stab="sync"]')
    pb.wait_for_timeout(250)
    pb.fill('#shareCodeIn', code)
    pb.click('[data-import-code]')
    pb.wait_for_timeout(900)
    pb.click('#settingsClose')
    pb.wait_for_timeout(200)
    pb.click('.modebtn[data-mode="mom"]')
    pb.wait_for_timeout(300)
    check(pb.locator('#momList .mrow').count() == 5, 'B 기기: 공유 코드 불러오기 → 엄마 일정 5개', pb.locator('#momList .mrow').count())
    rjb = mom_row(pb, '장보기').inner_text().replace('\n', ' ')
    check(all(k in rjb for k in ['10:00', '살림', '장보기', '🔔 15분 전', '📝 마트 들르기']), 'B 기기: 추가 일정 내용 유지(시간·카테고리·알림·메모)', rjb)
    check(pb.inner_text('#momSummary') == '오늘 완료 1/5', 'B 기기: 완료 상태(done)까지 유지 → 1/5', pb.inner_text('#momSummary'))
    stb = state_js(pb)['momItems']
    jb = [x for x in stb if x['title'] == '장보기'][0]
    check(jb['category'] == '살림' and jb['remindBefore'] == 15 and jb['note'] == '마트 들르기' and jb['repeatDays'] == 'all', 'B 기기: momItems 스키마 왕복 정확', jb)
    ctxB.close()

    # 예전 저장분(momItems 없음) → 기본 샘플 4개로 안전 마이그레이션
    ctx, page = new_page(browser, 1280, 800)
    page.evaluate("() => { const s = JSON.parse(localStorage.getItem('fd_state_v1')); delete s.momItems; localStorage.setItem('fd_state_v1', JSON.stringify(s)); }")
    page.reload(wait_until='networkidle')
    page.wait_for_timeout(600)
    mig = state_js(page).get('momItems') or []
    check([x['title'] for x in mig] == ['등원 준비', '하원 시간', '오늘의 집안일', '저녁 준비'],
          '예전 저장분(momItems 없음) → 기본 샘플 4개로 마이그레이션', [x.get('title') for x in mig])
    check(all(x['repeatDays'] == 'all' and x['done'] is False and x['note'] == '' for x in mig), '마이그레이션 기본값(repeatDays=all · done=false · note="") 정상')
    check(all(x['id'] in ('m1', 'm2', 'm3', 'm4') for x in mig), '기본 샘플 id m1~m4')
    ctx.close()

    # ================================================================ 9) .ics 다운로드
    print('\n=== 9) 📅 캘린더(.ics) 1탭 내보내기 ===')
    ctx, page = new_page(browser, 1280, 800)
    page.click('.modebtn[data-mode="mom"]')
    page.wait_for_timeout(250)
    with page.expect_download() as dl_info:
        page.click('[data-mom-ics]')
    dl = dl_info.value
    icspath = os.path.join(OUT, 'family-mom-schedule.ics')
    dl.save_as(icspath)
    ics = open(icspath, encoding='utf-8', newline='').read()
    check(dl.suggested_filename == 'family-mom-schedule.ics', '.ics 파일명 family-mom-schedule.ics', dl.suggested_filename)
    check(ics.startswith('BEGIN:VCALENDAR\r\n') and ics.rstrip().endswith('END:VCALENDAR') and '\r\n' in ics, 'BEGIN:VCALENDAR / END:VCALENDAR · CRLF 줄바꿈')
    check('VERSION:2.0' in ics and 'TZID:Asia/Seoul' in ics and 'X-WR-TIMEZONE:Asia/Seoul' in ics, 'RFC 5545 VERSION:2.0 · Asia/Seoul VTIMEZONE 포함')
    check(ics.count('BEGIN:VEVENT') == 4 and ics.count('END:VEVENT') == 4, '일정 4개 → VEVENT 4개', ics.count('BEGIN:VEVENT'))
    check(ics.count('BEGIN:VALARM') == 4 and ics.count('END:VALARM') == 4, 'VEVENT 마다 VALARM 포함(4개)', ics.count('BEGIN:VALARM'))
    check('TRIGGER:-PT30M' in ics and 'TRIGGER:-PT10M' in ics and 'TRIGGER:-PT0M' in ics, 'VALARM TRIGGER: -PT30M(하원) · -PT10M(등원) · -PT0M(정시)')
    check('SUMMARY:하원 시간' in ics and 'SUMMARY:등원 준비' in ics and 'SUMMARY:오늘의 집안일' in ics and 'SUMMARY:저녁 준비' in ics, 'SUMMARY 4개 일정 제목')
    check('DTSTART;TZID=Asia/Seoul:20261222T153000' in ics and 'DTEND;TZID=Asia/Seoul:20261222T160000' in ics, '하원 시간 DTSTART/DTEND (Asia/Seoul 15:30~16:00)', [l for l in ics.split('\r\n') if 'T153000' in l][:1])
    check('UID:mom-m2@family-dashboard' in ics and 'ACTION:DISPLAY' in ics, 'UID · ACTION:DISPLAY VALARM')
    check('RRULE:FREQ=DAILY' in ics and 'CATEGORIES:하원' in ics, '매일 반복 RRULE:FREQ:DAILY · CATEGORIES')
    ctx.close()

    # ================================================================ 9b) 음성 MP3 18종 HTTP 200 · SW 프리캐시
    print('\n=== 9b) 음성 MP3 18종 HTTP 200 · sw.js 프리캐시 ===')
    import urllib.request as _url
    AUDIO13 = ['start_letsgo.mp3', 'start_start.mp3', 'start_go.mp3', 'start_go2.mp3', 'start_restart.mp3',
               'cheer_hurry.mp3', 'cheer_fight.mp3', 'cheer_spurt.mp3',
               'end_timeup.mp3', 'end_finish.mp3',
               'done_clear.mp3', 'done_good.mp3', 'done_best.mp3', 'done_perfect.mp3', 'done_allclear.mp3',
               'mom_pickup_30.mp3', 'mom_drop_10.mp3', 'mom_alert.mp3']
    audio_status = []
    for f in AUDIO13:
        try:
            r = _url.urlopen(URL + 'audio/' + f, timeout=20)
            data = r.read()
            audio_status.append((f, r.status, len(data)))
        except Exception as e:
            audio_status.append((f, 0, str(e)))
    check(len(audio_status) == 18 and all(s[1] == 200 and isinstance(s[2], int) and s[2] > 800 for s in audio_status),
          'audio/*.mp3 18종 HTTP 200', [s for s in audio_status if s[1] != 200] or '%d개 · 총 %dKB' % (len(audio_status), sum(s[2] for s in audio_status) // 1024))
    sw_txt = open(os.path.join(ROOT, 'sw.js'), encoding='utf-8').read()
    check(all(('./audio/' + f) in sw_txt for f in AUDIO13), 'sw.js 오프라인 프리캐시 목록에 audio 18종 포함')

    browser.close()

app_server.shutdown()

# ---------------------------------------------------------------- 10) 개인정보 grep
print('\n=== 10) 개인정보 grep 검사 (공개 저장소 하드코딩 0건) ===')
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
            ctx = txt[max(0, m.start() - 14):m.end() + 14].replace('\n', ' ')
            hits.append((os.path.relpath(fp, ROOT), label, m.group(0), ctx))
check(len(hits) == 0, '개인정보 패턴 grep 0건 (저장소 %d개 파일)' % len(scan_files), hits[:6])

# 기본 샘플은 범용 문구만
sample = re.search(r'const MOM_DEFAULT_ITEMS = \[(.*?)\];', open(os.path.join(ROOT, 'src', 'app.js'), encoding='utf-8').read(), re.S)
sample_txt = sample.group(1) if sample else ''
want_titles = ['등원 준비', '하원 시간', '오늘의 집안일', '저녁 준비']
check(all(("'" + t + "'") in sample_txt for t in want_titles), '기본 샘플 제목 4개 모두 범용 문구', want_titles)
check(not re.search(r'[가-힣]*어린이집|[가-힣]*유치원|[가-힣]*초등학교|[가-힣]*학원', sample_txt), '기본 샘플에 실제 기관명 없음')
check("const VERSION = 'v16'" in open(os.path.join(ROOT, 'sw.js'), encoding='utf-8').read(), 'sw.js 캐시 VERSION v16')

# ---------------------------------------------------------------- summary
print('\n=== 콘솔 에러 ===')
print('console errors:', len(console_errors), console_errors[:10])
print('page errors:', len(page_errors), page_errors[:10])
check(len(console_errors) == 0 and len(page_errors) == 0, '콘솔 에러 0건 (console.error + pageerror)', str(console_errors[:3]) + str(page_errors[:3]))

passed = sum(1 for r in RESULTS if r[0])
failed = [r for r in RESULTS if not r[0]]
print('\n================ MOM SCHEDULE RESULT: %d/%d PASS ================' % (passed, len(RESULTS)))
for ok, label, extra in failed:
    print('  FAIL:', label, '→', extra)

with open(os.path.join(OUT, 'mom_schedule_report.txt'), 'w', encoding='utf-8') as f:
    f.write('우리집 가족 대시보드 · 👩 엄마 일정·음성/팝업 알림·.ics 검증 (Playwright)\n통과 %d / %d\n\n' % (passed, len(RESULTS)))
    for ok, label, extra in RESULTS:
        f.write(('PASS  ' if ok else 'FAIL  ') + label + (('  → ' + str(extra)) if extra else '') + '\n')
    f.write('\nconsole errors: %d\npage errors: %d\n' % (len(console_errors), len(page_errors)))

sys.exit(0 if not failed else 1)
