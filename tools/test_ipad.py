# -*- coding: utf-8 -*-
"""아이패드 3 (iOS 9.3.2) 호환판 ipad.html Playwright 검증
실행:
  LD_LIBRARY_PATH=/workspace/.chromedeps/usr/lib/x86_64-linux-gnu python3 work/family-tablet-dashboard/tools/test_ipad.py
검증:
  1) 가로 1024×768: 시계 · Open-Meteo XMLHttpRequest · 준비물 6줄/오늘강조/아이 구분선 · 아이 카드 2컬럼 스크롤 없음
     · 동그리 시계 바늘 · ▶ 시작 카운트다운/5분 응원/1분 스퍼트/종료 MP3 · 완료 ⭐ 적립/취소
  2) 👩 엄마 일정 탭: 기본 4개 · 미리듣기 팝업 · 추가/편집/완료/삭제 · 알림 발동(15:00 하원 30분 전)·스누즈(5분 뒤)
     · 08:20 등원 10분 전 · 커스텀 알림 mom_alert 폴백
  3) 야간 수면 시계 22:30 자동 · 터치 30초 밝아짐 · 수동 토글 · 06:59:55→07:00 자동 해제
  4) 세로 768×1024: 탭 전환 · 한 아이 카드 · 가족 탭 · 엄마 일정 탭 · 넘침 없음
  5) 설정: 이름 수정·루틴 추가/삭제·포인트 단위 20P·공유 코드 FD1.r/JSON 백업·다른 기기 복원
  6) 날씨 실패 시 깔끔 안내
  7) index.html iOS 9 UA 자동 리다이렉트 · 최신 UA 통과 · 준비물표 구분선(3px #B58B4F) 확인
  8) 콘솔/페이지 에러 0건
"""
import base64
import datetime
import functools
import http.server
import json
import os
import re
import socketserver
import threading
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
WS = os.path.dirname(os.path.dirname(ROOT))
OUT = os.path.join(WS, 'downloads', 'family_dashboard')
os.makedirs(OUT, exist_ok=True)

RES = []


def check(cond, label, extra=''):
    RES.append((bool(cond), label, extra))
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
BASE = 'http://127.0.0.1:%d/' % APP_PORT
URL = BASE + 'ipad.html'
INDEX_URL = BASE + 'index.html'

SPY = r"""
window.__plays = [];
window.__waPlays = [];
window.__speaks = [];
window.__xhr = [];
(function () {
  try {
    var origOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (m, u) { try { window.__xhr.push(String(u)); } catch (e) {} return origOpen.apply(this, arguments); };
  } catch (e) {}
  try {
    var origPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      try { window.__plays.push(String(this.src || '')); } catch (e) {}
      try {
        var p = origPlay.apply(this, arguments);
        if (p && p.catch) p.catch(function () {});
        return p;
      } catch (e) { return undefined; }
    };
  } catch (e) {}
  /* iPad ES5판은 MP3 18종을 Web Audio BufferSource 로 재생 (iOS 9 HTMLAudio 차단 우회) */
  try {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (AC && AC.prototype && AC.prototype.createBufferSource) {
      var origBS = AC.prototype.createBufferSource;
      AC.prototype.createBufferSource = function () {
        var node = origBS.call(this);
        try {
          var origStart = node.start;
          var origNote = node.noteOn;
          var hooked = function () {
            try {
              var buf = node.buffer;
              if (buf && buf.__fdKey) window.__waPlays.push('audio/' + buf.__fdKey + '.mp3');
            } catch (e) {}
            return origStart.apply(node, arguments);
          };
          node.start = hooked;
          if (origNote) node.noteOn = function () { return hooked.apply(node, arguments); };
        } catch (e) {}
        return node;
      };
    }
  } catch (e) {}
  try {
    if (window.speechSynthesis && window.speechSynthesis.speak) {
      var os = window.speechSynthesis.speak;
      window.speechSynthesis.speak = function (u) {
        try { window.__speaks.push(String((u && u.text) || '')); } catch (e) {}
        try { return os.apply(window.speechSynthesis, arguments); } catch (e) { return undefined; }
      };
    }
  } catch (e) {}
})();
"""

NO_SPEECH = r"""
try {
  Object.defineProperty(window, 'speechSynthesis', { get: function () { return undefined; }, configurable: true });
} catch (e) {}
"""

console_errors = []
page_errors = []


def attach(page, tag):
    page.on('console', lambda m: console_errors.append((tag, m.text)) if m.type == 'error' else None)
    page.on('pageerror', lambda e: page_errors.append((tag, str(e))))


def new_ctx(browser, w, h, ua=None, no_speech=False):
    kw = dict(viewport={'width': w, 'height': h}, locale='ko-KR', timezone_id='Asia/Seoul')
    if ua:
        kw['user_agent'] = ua
    ctx = browser.new_context(**kw)
    ctx.add_init_script(SPY)
    if no_speech:
        ctx.add_init_script(NO_SPEECH)
    return ctx


def plays(page):
    return page.evaluate('(window.__plays || []).concat(window.__waPlays || [])')


def clear_plays(page):
    page.evaluate('window.__plays = []; window.__waPlays = [];')


SAMPLE_OK = {
    'lat': 37.6249, 'lon': 127.152,
}


with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, args=['--no-sandbox', '--disable-dev-shm-usage'])

    # =================================================================== 1. 가로 1024×768
    print('\n=== 1) 가로 1024×768 (iPad 3 실제 해상도) ===')
    ctx = new_ctx(browser, 1024, 768)
    page = ctx.new_page()
    attach(page, 'land-1024')
    page.clock.install(time=datetime.datetime(2026, 12, 22, 10, 35, 20))
    wx = []
    page.on('response', lambda r: wx.append((r.status, r.url)) if 'open-meteo.com' in r.url else None)
    page.goto(URL, wait_until='networkidle')
    page.wait_for_timeout(1800)

    check(page.title().startswith('우리집 가족 대시보드'), 'ipad.html 제목', page.title())
    check(page.inner_text('#clockHM') == '10:35' and re.match(r'^\d{2}$', page.inner_text('#clockSec')) is not None, '상단 실시간 시계 HH:MM SS (v35 콜론 없음)', page.inner_text('#clockHM') + ' ' + page.inner_text('#clockSec'))
    check(page.inner_text('#clockDate') == '2026년 12월 22일 화요일', '날짜·요일', page.inner_text('#clockDate'))
    xhrs = page.evaluate('window.__xhr || []')
    check(any('api.open-meteo.com' in u for u in xhrs), '날씨 XMLHttpRequest 요청 확인(fetch 아님)', xhrs[:2])
    check(len(wx) >= 1 and wx[-1][0] == 200, 'Open-Meteo 실수신 200', wx[:1])
    wbox = page.inner_text('#weatherBox').replace('\n', ' ')
    check('°' in wbox and '최고' in wbox and '최저' in wbox and '남양주 다산동' in wbox, '날씨 표시(현재·최고·최저·강수·지역)', wbox)
    check(page.inner_text('#calloutText') == '둘째야, 책 읽어주기 할 시간이야!', '실시간 호명 배너 (10:35 둘째 책 읽어주기)', page.inner_text('#calloutText'))

    # 🎒 준비물 표
    check(page.locator('#suppliesPanel').is_visible() and page.locator('.sup-row').count() == 6, '🎒 요일별 준비물 6줄', page.locator('.sup-row').count())
    check(page.locator('.sup-cell.today').count() == 6 and page.locator('.sup-dayh.today').inner_text() == '화', '오늘(화) 열 강조 6칸', page.locator('.sup-cell.today').count())
    check(page.inner_text('.sup-title') == '🎒 하루일정&준비물' and page.locator('.sup-hint').count() == 0 and '접기' in page.inner_text('[data-sup-toggle]'), '하루일정&준비물 제목 + 잔글씨 안내 제거(간결한 헤더)', page.inner_text('[data-sup-toggle]'))
    check(page.locator('.sup-x').count() == 0 and page.locator('.sup-addrow').count() == 0, '메인 보드에서 ✕·＋줄 버튼 제거(설정>준비물에서만 편집)', '')
    check(page.locator('.sup-row.kid-sep').count() == 1 and page.evaluate("document.querySelectorAll('.sup-row')[3].className.indexOf('kid-sep') >= 0"), '첫째↔둘째 블록 경계 행에 kid-sep', page.locator('.sup-row.kid-sep').count())
    sep = page.evaluate("""(function () {
      var r = document.querySelector('.sup-row.kid-sep');
      var td = r.querySelector('.sup-cell');
      var th = r.querySelector('.sup-kid');
      var first = document.querySelectorAll('.sup-row')[0].querySelector('.sup-cell');
      var cs = getComputedStyle(td), cs2 = getComputedStyle(th), cf = getComputedStyle(first);
      return [cs.borderTopWidth, cs.borderTopColor, cs2.borderTopWidth, cf.borderTopWidth];
    })()""")
    check(sep[0] == '3px' and sep[1] == 'rgb(181, 139, 79)' and sep[2] == '3px' and sep[3] != '3px', '아이 블록 구분선 3px 따뜻한 브라운(#B58B4F) · 첫 줄은 아님', str(sep))
    check(page.locator('.sup-row[data-kid="k1"] .sup-badge').count() == 3 and page.locator('.sup-row[data-kid="k1"] .sup-badge').nth(2).inner_text() == '행사·메모', '첫째 3줄(복장·준비물·행사·메모)', '')
    # 준비물 인라인 편집
    cell = page.locator('.sup-row[data-kid="k2"]').nth(1).locator('.sup-cell[data-day="tue"]')
    cell.click()
    page.wait_for_timeout(150)
    has_input = page.locator('.sup-input').count() == 1
    page.keyboard.type('여벌옷')
    page.keyboard.press('Enter')
    page.wait_for_timeout(250)
    check(has_input and cell.inner_text() == '여벌옷', '준비물 칸 탭 → 인라인 편집 저장', cell.inner_text())

    # 아이 카드 2컬럼
    cols = page.locator('.kidcol')
    check(cols.count() == 2, '아이별 2컬럼', cols.count())
    boxes = page.evaluate("Array.prototype.map.call(document.querySelectorAll('.kidcol'), function (e) { var r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; })")
    check(len(boxes) == 2 and boxes[0][2] <= boxes[1][0] and boxes[0][1] == boxes[1][1], '두 카드 가로 나란히(2컬럼)', str(boxes))
    k1 = page.locator('.kidcol[data-kid="k1"]')
    k2 = page.locator('.kidcol[data-kid="k2"]')
    check('첫째' in k1.locator('.kname').inner_text() and '8세' in k1.locator('.kname').inner_text(), '카드 헤더 첫째 · 8세', k1.locator('.kname').inner_text())
    check('둘째' in k2.locator('.kname').inner_text() and '29개월' in k2.locator('.kname').inner_text(), '카드 헤더 둘째 · 29개월', k2.locator('.kname').inner_text())
    check('0 P' in k1.locator('.kpoints').inner_text().replace('\n', ' ') and k1.locator('[data-kdone]').inner_text() == '0/4 완료', '⭐ 0 P · 0/4 완료 배지', k1.locator('.kpoints').inner_text().replace('\n', ' ') + ' / ' + k1.locator('[data-kdone]').inner_text())
    check(page.locator('.kdial svg').count() == 2 and page.locator('.dial-slice').count() == 8, '원형 24h 동그리 미니 시계 2개(SVG)', page.locator('.dial-slice').count())
    check(k2.locator('[data-nowtitle]').inner_text() == '책 읽어주기', '지금 할 일 크게 표시', k2.locator('[data-nowtitle]').inner_text())
    check(page.locator('.rt').count() == 8, '루틴 행 8개(2명×4)', page.locator('.rt').count())
    rowtxt = k1.locator('.rt').first.inner_text().replace('\n', ' ')
    check(all(x in rowtxt for x in ['07:30', '기상 및 세수', '10분', '시작', '완료']), '루틴 행 구성 [시간][루틴명][분][▶ 시작][완료]', rowtxt)
    check(page.evaluate('document.documentElement.scrollHeight <= innerHeight + 1 && document.documentElement.scrollWidth <= innerWidth + 1'), '1024×768 문서 넘침 없음')
    check(page.evaluate("document.querySelector('#board').getBoundingClientRect().bottom <= innerHeight + 1"), '보드가 화면 안에 들어옴')
    kl = page.evaluate("Array.prototype.map.call(document.querySelectorAll('.klists'), function (e) { return [e.scrollHeight, e.clientHeight]; })")
    check(all(a <= b + 1 for a, b in kl), '아이 카드 내부 스크롤 없이 깔끔', str(kl))
    fb = page.inner_text('#familyBar').replace('\n', ' ')
    check('11:00' in fb and '크리스마스' in fb and 'D-3' in fb and '다음 일정' in fb and '수요일 체육복' not in fb, '하단 가족 바: 엄마 다음 일정 + D-day (중복 메모 제거)', fb[:110])
    page.screenshot(path=os.path.join(OUT, 'ipad3_1024x768.png'))
    print('  saved ipad3_1024x768.png')

    # 동그리 시계 바늘 회전
    tr0 = k1.locator('[data-needle]').get_attribute('transform')
    page.clock.fast_forward(60000)
    page.wait_for_timeout(300)
    tr1 = k1.locator('[data-needle]').get_attribute('transform')
    check(tr0 != tr1, '동그리 시계 바늘 회전(1분 경과)', tr0 + ' → ' + tr1)

    # ---- 완료 ⭐ 적립 + MP3 play ----
    page.evaluate('Math.random = function () { return 0; }')
    page.click('#clockDate')  # 첫 터치(오디오 언락) 소비
    page.wait_for_timeout(150)
    clear_plays(page)
    k1.locator('.rt').first.locator('.rt-done').click()
    page.wait_for_timeout(400)
    p1 = plays(page)
    check('10 P' in k1.locator('.kpoints').inner_text().replace('\n', ' ') and k1.locator('[data-kdone]').inner_text() == '1/4 완료', '완료 → ⭐ 10 P · 1/4 완료', k1.locator('.kpoints').inner_text().replace('\n', ' ') + ' / ' + k1.locator('[data-kdone]').inner_text())
    check('done' in (k1.locator('.rt').first.get_attribute('class') or '') and '+10 P' in page.inner_text('#toast'), '완료 행 done + 토스트', page.inner_text('#toast'))
    check(any('done_clear.mp3' in s for s in p1), '완료 → done_clear.mp3 재생 호출', str([os.path.basename(s) for s in p1]))
    k1.locator('.rt').first.locator('.rt-done').click()
    page.wait_for_timeout(250)
    check('0 P' in k1.locator('.kpoints').inner_text().replace('\n', ' ') and k1.locator('[data-kdone]').inner_text() == '0/4 완료', '완료 취소 → 포인트/완료 되돌림', k1.locator('.kpoints').inner_text().replace('\n', ' '))
    k1.locator('.rt').first.locator('.rt-done').click()
    page.wait_for_timeout(250)

    # ---- ▶ 시작 타이머: 카운트다운 → 5분 응원 → 1분 스퍼트 → 종료 ----
    hw = k1.locator('.rt').nth(1)  # 16:00 숙제 30분
    clear_plays(page)
    hw.locator('.rt-start').click()
    page.wait_for_timeout(450)
    pstart = plays(page)
    tm0 = hw.locator('.rt-timer').inner_text()
    check('running' in (hw.get_attribute('class') or '') and (tm0.startswith('30:') or tm0.startswith('29:')), '▶ 시작 → 실시간 카운트다운', tm0 + ' / ' + (hw.get_attribute('class') or ''))
    check('숙제' in k1.locator('[data-nowtitle]').inner_text() and '숙제 할 시간이야!' in page.inner_text('#calloutText') and '⏱' in page.inner_text('#calloutText'), '지금 할 일·배너에 타이머 표시', page.inner_text('#calloutText'))
    check(any('start_letsgo.mp3' in s for s in pstart), '시작 → start_letsgo.mp3 재생 호출', str([os.path.basename(s) for s in pstart]))
    page.clock.fast_forward(5000)
    page.wait_for_timeout(300)
    tm1 = hw.locator('.rt-timer').inner_text()
    check(tm1 != tm0, '카운트다운 감소', tm0 + ' → ' + tm1)
    clear_plays(page)
    page.clock.fast_forward(5 * 60 * 1000)
    page.wait_for_timeout(400)
    pcheer = plays(page)
    check(any('cheer_hurry.mp3' in s for s in pcheer) and ('허리업' in page.inner_text('#calloutText') or '🔥' in page.inner_text('#calloutText')), '5분 경과 → cheer_hurry.mp3 + 배너 응원', page.inner_text('#calloutText') + ' / ' + str([os.path.basename(s) for s in pcheer]))
    clear_plays(page)
    page.clock.fast_forward(24 * 60 * 1000)
    page.wait_for_timeout(400)
    psprint = plays(page)
    check(any('cheer_spurt.mp3' in s for s in psprint) and ('스퍼트' in page.inner_text('#calloutText') or '🏁' in page.inner_text('#calloutText')), '1분 남음 → cheer_spurt.mp3 + 스퍼트 배너', page.inner_text('#calloutText') + ' / ' + str([os.path.basename(s) for s in psprint]))
    clear_plays(page)
    page.clock.fast_forward(2 * 60 * 1000)
    page.wait_for_timeout(500)
    pend = plays(page)
    check('timeup' in (hw.get_attribute('class') or ''), '타이머 종료 → 완료 버튼 timeup 펄스', hw.get_attribute('class') or '')
    check(any('end_timeup.mp3' in s for s in pend) and '시간 끝' in page.inner_text('#calloutText') and '숙제' in page.inner_text('#calloutText'), '종료 → end_timeup.mp3 + 종료 배너', page.inner_text('#calloutText') + ' / ' + str([os.path.basename(s) for s in pend]))
    clear_plays(page)
    hw.locator('.rt-done').click()
    page.wait_for_timeout(400)
    pdone = plays(page)
    check('done' in (hw.get_attribute('class') or '') and 'timeup' not in (hw.get_attribute('class') or ''), '종료 후 완료 → done · timeup 해제', hw.get_attribute('class') or '')
    check('20 P' in k1.locator('.kpoints').inner_text().replace('\n', ' ') and k1.locator('[data-kdone]').inner_text() == '2/4 완료', '두 번째 완료 → ⭐ 20 P · 2/4', k1.locator('.kpoints').inner_text().replace('\n', ' '))
    check(any('done_clear.mp3' in s for s in pdone), '완료 칭찬 클립 재생', str([os.path.basename(s) for s in pdone]))
    # 시작 → 그만 토글
    rb = k1.locator('.rt').nth(1)
    rb.locator('.rt-start').click()
    page.wait_for_timeout(200)
    rb.locator('.rt-start').click()
    page.wait_for_timeout(200)
    check('running' not in (rb.get_attribute('class') or ''), '시작 → 그만 토글 해제', rb.get_attribute('class') or '')
    ctx.close()

    # =================================================================== 2. 👩 엄마 일정 탭
    print('\n=== 2) 👩 엄마 일정 탭 · 추가/편집/완료/삭제 · 미리듣기 ===')
    ctx = new_ctx(browser, 1024, 768)
    page = ctx.new_page()
    attach(page, 'mom-tab')
    page.clock.install(time=datetime.datetime(2026, 12, 22, 10, 35, 20))
    page.goto(URL, wait_until='networkidle')
    page.wait_for_timeout(1300)
    page.click('#momPreview')  # 하단 가족 바 프리뷰 클릭 → 엄마 일정 탭
    page.wait_for_timeout(400)
    check(page.locator('#momPanel').is_visible() and not page.locator('#board').is_visible() and 'on' in (page.locator('.modebtn[data-mode="mom"]').get_attribute('class') or ''), '하단 프리뷰 클릭 → 👩 엄마 일정 탭 전환', '')
    check(page.locator('#momList .mrow').count() == 4 and page.inner_text('#momSummary') == '오늘 완료 0/4', '기본 엄마 일정 4개 · 오늘 완료 0/4', page.inner_text('#momSummary'))
    mtxt = page.inner_text('#momList')
    check(all(x in mtxt for x in ['등원 준비', '오늘의 집안일', '하원 시간', '저녁 준비', '10분 전', '30분 전']), '기본 4개(등원 준비 10분 전·하원 시간 30분 전·집안일·저녁 준비)', mtxt.replace('\n', ' ')[:120])
    check(page.evaluate('document.documentElement.scrollHeight <= innerHeight + 1'), '엄마 일정 탭 넘침 없음')
    page.screenshot(path=os.path.join(OUT, 'ipad3_mom_1024x768.png'))
    print('  saved ipad3_mom_1024x768.png')

    page.click('#clockDate')
    page.wait_for_timeout(150)
    clear_plays(page)
    page.click('#momPanel [data-mom-preview]')
    page.wait_for_timeout(450)
    mall = plays(page)
    check(page.locator('#momAlert').is_visible() and page.inner_text('#momAlertTitle') == '하원 시간' and '미리듣기' in page.inner_text('#momAlertBadge') and '30분 전' in page.inner_text('#momAlertSub'), '🔔 알림 미리듣기 → 팝업 카드(하원 시간 30분 전)', page.inner_text('#momAlertBadge') + ' / ' + page.inner_text('#momAlertSub'))
    check(any('mom_pickup_30.mp3' in s for s in mall), '미리듣기 → mom_pickup_30.mp3 재생', str([os.path.basename(s) for s in mall]))
    page.screenshot(path=os.path.join(OUT, 'ipad3_mom_popup_1024x768.png'))
    page.click('#momAlertOk')
    page.wait_for_timeout(200)
    check(not page.locator('#momAlert').is_visible(), '[✅ 확인] → 팝업 닫힘')

    # 추가
    page.click('#momPanel [data-mom-add]')
    page.wait_for_timeout(250)
    check(page.locator('#momEditModal').is_visible() and page.locator('#momEditBody [data-mf="time"]').count() == 1, '＋ 일정 추가 모달', '')
    page.fill('#momEditBody [data-mf="time"]', '14:00')
    page.fill('#momEditBody [data-mf="title"]', '유치원 상담')
    page.click('#momEditBody [data-mom-quick="10"]')
    page.select_option('#momEditBody [data-mf="category"]', '일정')
    page.fill('#momEditBody [data-mf="note"]', '원복 챙기기')
    page.wait_for_timeout(150)
    desc = page.inner_text('#momEditDesc')
    check('13:50' in desc and '10분 전' in desc, '알림 시각 실시간 안내(14:00 − 10분 = 13:50)', desc)
    page.click('#momEditBody [data-mom-edit-save]')
    page.wait_for_timeout(400)
    check(page.locator('#momList .mrow').count() == 5 and '유치원 상담' in page.inner_text('#momList') and '13:50' in page.inner_text('#momList') or '10분 전' in page.inner_text('#momList'), '일정 추가 저장 → 5개', page.locator('#momList .mrow').count())
    # 완료 토글
    newrow = page.locator('#momList .mrow', has_text='유치원 상담')
    newrow.locator('[data-mom-done]').click()
    page.wait_for_timeout(300)
    check('done' in (newrow.get_attribute('class') or '') and page.inner_text('#momSummary') == '오늘 완료 1/5', '완료 체크 → done · 1/5', page.inner_text('#momSummary'))
    # 편집
    newrow.locator('[data-mom-edit]').click()
    page.wait_for_timeout(300)
    page.fill('#momEditBody [data-mf="title"]', '유치원 상담(수정)')
    page.click('#momEditBody [data-mom-edit-save]')
    page.wait_for_timeout(350)
    check('유치원 상담(수정)' in page.inner_text('#momList') and page.locator('#momList .mrow').count() == 5, '일정 편집 저장', '')
    # 삭제
    page.once('dialog', lambda d: d.accept())
    page.locator('#momList .mrow', has_text='유치원 상담(수정)').locator('[data-mom-del]').click()
    page.wait_for_timeout(350)
    check(page.locator('#momList .mrow').count() == 4 and '유치원 상담(수정)' not in page.inner_text('#momList'), '일정 삭제 → 4개 복귀', page.locator('#momList .mrow').count())
    ctx.close()

    # ---- 엄마 일정 알림 발동(15:00 하원 30분 전) + 5분 스누즈 ----
    print('\n=== 2-2) 알림 발동 · 5분 뒤 다시 알림 ===')
    ctx = new_ctx(browser, 1024, 768)
    page = ctx.new_page()
    attach(page, 'mom-fire')
    page.clock.install(time=datetime.datetime(2026, 12, 22, 14, 59, 55))
    page.goto(URL, wait_until='networkidle')
    page.wait_for_timeout(900)
    page.click('#clockDate')
    page.wait_for_timeout(120)
    clear_plays(page)
    page.clock.fast_forward(10000)  # 15:00:05
    page.wait_for_timeout(500)
    pfire = plays(page)
    check(page.locator('#momAlert').is_visible() and page.inner_text('#momAlertTitle') == '하원 시간' and '미리듣기' not in page.inner_text('#momAlertBadge'), '15:00 → 하원 시간 알림 자동 발동(인앱 팝업)', page.inner_text('#momAlertTitle') + ' / ' + page.inner_text('#momAlertBadge'))
    check('30분 전' in page.inner_text('#momAlertSub') and any('mom_pickup_30.mp3' in s for s in pfire), '하원 30분 전 차임벨·mom_pickup_30.mp3·팝업', str([os.path.basename(s) for s in pfire]))
    page.click('#momAlertSnooze')
    page.wait_for_timeout(300)
    st = page.evaluate("JSON.parse(localStorage.getItem('fd_mom_alerts_v1') || '{}')")
    check(not page.locator('#momAlert').is_visible() and '5분 뒤' in page.inner_text('#toast') and len(st.get('snooze', [])) == 1, '[⏰ 5분 뒤 다시 알림] → 닫힘 · 스누즈 저장', str(st.get('snooze')))
    page.clock.fast_forward(5 * 60 * 1000 + 2000)
    page.wait_for_timeout(500)
    check(page.locator('#momAlert').is_visible() and page.inner_text('#momAlertTitle') == '하원 시간' and '5분 뒤 다시 알림' in page.inner_text('#momAlertBadge'), '5분 뒤 → 같은 일정 다시 알림', page.inner_text('#momAlertBadge'))
    page.click('#momAlertOk')
    page.wait_for_timeout(200)
    check(not page.locator('#momAlert').is_visible(), '[✅ 확인] → 다시 닫힘')
    ctx.close()

    # ---- 08:20 등원 10분 전 = mom_drop_10.mp3 ----
    print('\n=== 2-3) 등원 10분 전(mom_drop_10) · 커스텀 알림(mom_alert 폴백) ===')
    ctx = new_ctx(browser, 1024, 768)
    page = ctx.new_page()
    attach(page, 'mom-drop')
    page.clock.install(time=datetime.datetime(2026, 12, 22, 8, 19, 55))
    page.goto(URL, wait_until='networkidle')
    page.wait_for_timeout(800)
    page.click('#clockDate')
    clear_plays(page)
    page.clock.fast_forward(10000)  # 08:20:05
    page.wait_for_timeout(500)
    pd = plays(page)
    check(page.locator('#momAlert').is_visible() and page.inner_text('#momAlertTitle') == '등원 준비' and any('mom_drop_10.mp3' in s for s in pd), '08:20 → 등원 준비 알림 · mom_drop_10.mp3', page.inner_text('#momAlertTitle') + ' / ' + str([os.path.basename(s) for s in pd]))
    ctx.close()

    # 커스텀 일정 알림: TTS 불가 환경에서 mom_alert.mp3 폴백
    ctx = new_ctx(browser, 1024, 768, no_speech=True)
    ctx.add_init_script("try { localStorage.setItem('fd_state_v1', JSON.stringify({ v: 1, momItems: [{ id: 'mx', time: '10:00', title: '약 먹기', category: '일정', remindBefore: 0, repeatDays: 'all', done: false, doneOn: null, note: '' }] })); } catch (e) {}")
    page = ctx.new_page()
    attach(page, 'mom-custom')
    page.clock.install(time=datetime.datetime(2026, 12, 22, 9, 59, 55))
    page.goto(URL, wait_until='networkidle')
    page.wait_for_timeout(800)
    page.click('#clockDate')
    clear_plays(page)
    page.clock.fast_forward(10000)  # 10:00:05
    page.wait_for_timeout(500)
    pc = plays(page)
    check(page.locator('#momAlert').is_visible() and page.inner_text('#momAlertTitle') == '약 먹기' and any('mom_alert.mp3' in s for s in pc), '커스텀 일정(10:00 정시) → 팝업 · TTS 불가 시 mom_alert.mp3 폴백', page.inner_text('#momAlertTitle') + ' / ' + str([os.path.basename(s) for s in pc]))
    ctx.close()

    # =================================================================== 3. 야간 수면 시계
    print('\n=== 3) 야간 수면 시계 (22:30 자동 · 터치 30초 · 수동 토글 · 07:00 해제) ===')
    ctx = new_ctx(browser, 1024, 768)
    page = ctx.new_page()
    attach(page, 'night')
    page.clock.install(time=datetime.datetime(2026, 12, 22, 22, 30, 0))
    page.goto(URL, wait_until='networkidle')
    page.wait_for_timeout(900)
    check(page.locator('#nightOverlay').is_visible() and page.inner_text('#nightHM') == '22:30' and page.inner_text('#nightSec').startswith(':'), '22:30 → 야간 수면 시계 자동 표시', page.inner_text('#nightHM') + page.inner_text('#nightSec'))
    page.screenshot(path=os.path.join(OUT, 'ipad3_night_1024x768.png'))
    print('  saved ipad3_night_1024x768.png')
    page.click('#nightOverlay')
    page.wait_for_timeout(250)
    check('peek' in (page.locator('#nightOverlay').get_attribute('class') or ''), '야간 화면 터치 → 30초 밝아짐(peek)')
    page.clock.fast_forward(31000)
    page.wait_for_timeout(400)
    check('peek' not in (page.locator('#nightOverlay').get_attribute('class') or '') and page.locator('#nightOverlay').is_visible(), '30초 뒤 다시 어두운 시계로')
    page.click('#nightOverlay')
    page.wait_for_timeout(200)
    page.click('#btnNight')  # 밝게 보기
    page.wait_for_timeout(300)
    check(not page.locator('#nightOverlay').is_visible(), '수동 토글 [밝게 보기] → 낮 화면')
    page.click('#btnNight')  # 다시 야간
    page.wait_for_timeout(200)
    check(page.locator('#nightOverlay').is_visible(), '수동 토글 [야간] → 다시 어두운 시계')
    ctx.close()

    ctx = new_ctx(browser, 1024, 768)
    page = ctx.new_page()
    attach(page, 'dawn')
    page.clock.install(time=datetime.datetime(2026, 12, 22, 6, 59, 55))
    page.goto(URL, wait_until='networkidle')
    page.wait_for_timeout(500)
    before = page.locator('#nightOverlay').is_visible()
    page.clock.fast_forward(8000)
    page.wait_for_timeout(400)
    after = page.locator('#nightOverlay').is_visible()
    check(before and not after, '06:59:55 → 07:00 야간 모드 자동 종료', str(before) + ' → ' + str(after))
    ctx.close()

    # =================================================================== 4. 세로 768×1024
    print('\n=== 4) 세로 768×1024 ===')
    ctx = new_ctx(browser, 768, 1024)
    page = ctx.new_page()
    attach(page, 'portrait-768')
    page.clock.install(time=datetime.datetime(2026, 12, 22, 10, 35, 20))
    page.goto(URL, wait_until='networkidle')
    page.wait_for_timeout(1500)
    check(page.inner_text('#clockHM') == '10:35' and page.inner_text('#clockDate') == '2026년 12월 22일 화요일', '세로: 시계·날짜', page.inner_text('#clockHM') + ' ' + page.inner_text('#clockDate'))
    wboxp = page.inner_text('#weatherBox').replace('\n', ' ')
    check('°' in wboxp and '최고' in wboxp and '최저' in wboxp, '세로: 날씨 표시', wboxp)
    check(page.inner_text('#calloutText') == '둘째야, 책 읽어주기 할 시간이야!', '세로: 호명 배너', page.inner_text('#calloutText'))
    check(page.evaluate('document.documentElement.scrollHeight <= innerHeight + 1 && document.documentElement.scrollWidth <= innerWidth + 1'), '세로: 문서 넘침 없음(768×1024)')
    check(page.locator('#kidTabs button').count() == 3 and '첫째' in page.inner_text('#kidTabs') and '둘째' in page.inner_text('#kidTabs') and '가족' in page.inner_text('#kidTabs'), '세로: 아이 선택 탭(첫째·둘째·가족)', page.inner_text('#kidTabs').replace('\n', ' '))
    vis = page.evaluate("Array.prototype.filter.call(document.querySelectorAll('.kidcol'), function (e) { return getComputedStyle(e).display !== 'none'; }).map(function (e) { var r = e.getBoundingClientRect(); return [e.getAttribute('data-kid'), Math.round(r.top), Math.round(r.bottom)]; })")
    check(len(vis) == 1 and vis[0][0] == 'k1' and vis[0][2] <= 1024, '세로: 한 아이 카드만 크게(첫째) · 화면 안에', str(vis))
    check(page.locator('.sup-row').count() == 6 and page.locator('.sup-cell.today').count() == 6 and page.locator('.sup-row.kid-sep').count() == 1, '세로: 준비물 6줄 · 오늘 강조 · 블록 구분선', page.locator('.sup-cell.today').count())
    page.screenshot(path=os.path.join(OUT, 'ipad3_portrait_768x1024.png'))
    print('  saved ipad3_portrait_768x1024.png')
    page.click('#kidTabs button[data-tab="k2"]')
    page.wait_for_timeout(350)
    vis2 = page.evaluate("Array.prototype.filter.call(document.querySelectorAll('.kidcol'), function (e) { return getComputedStyle(e).display !== 'none'; }).map(function (e) { return e.getAttribute('data-kid'); })")
    check(vis2 == ['k2'] and page.locator('.kidcol[data-kid="k2"] [data-nowtitle]').inner_text() == '책 읽어주기', '세로: 둘째 탭 → 둘째 카드 전환', str(vis2))
    page.click('#kidTabs button[data-tab="family"]')
    page.wait_for_timeout(300)
    check(page.locator('#familyPanel').is_visible() and '수요일 체육복' in page.inner_text('#familyPanel') and '크리스마스' in page.inner_text('#familyPanel'), '세로: 가족 탭(메모·D-day)', '')
    page.click('#modeBar .modebtn[data-mode="mom"]')
    page.wait_for_timeout(350)
    check(page.locator('#momPanel').is_visible() and page.locator('#momList .mrow').count() == 4, '세로: 엄마 일정 탭 4개', page.locator('#momList .mrow').count())
    check(page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), '세로: 엄마 일정 탭 가로 넘침 없음')
    page.click('#modeBar .modebtn[data-mode="kids"]')
    page.wait_for_timeout(250)
    check(page.locator('#kidTabs').is_visible(), '세로: 아이들 보드로 복귀', '')
    ctx.close()

    # =================================================================== 5. 설정 · 백업/복원
    print('\n=== 5) 설정(이름·루틴·포인트 단위) · 공유 코드 FD1.r · JSON 복원 ===')
    ctx = new_ctx(browser, 1024, 768)
    page = ctx.new_page()
    attach(page, 'settings')
    page.clock.install(time=datetime.datetime(2026, 12, 22, 10, 35, 20))
    page.goto(URL, wait_until='networkidle')
    page.wait_for_timeout(1200)
    page.click('#btnSettings')
    page.wait_for_timeout(300)
    check(page.locator('#settingsModal').is_visible() and page.locator('#settingsTabs button').count() == 6, '⚙️ 설정 모달 · 탭 6개(잠금·보안 포함)', page.locator('#settingsTabs button').count())
    page.fill('#settingsBody [data-kf="name"]', '첫째A')
    page.wait_for_timeout(400)
    check('첫째A' in page.locator('.kidcol[data-kid="k1"] .kname').inner_text(), '아이 이름 수정 → 보드 반영', page.locator('.kidcol[data-kid="k1"] .kname').inner_text())
    n_routine = page.locator('#settingsBody .plan-ed[data-sec="day"]').count()
    page.click('#settingsBody [data-add-routine="day"]')
    page.wait_for_timeout(300)
    n_routine2 = page.locator('#settingsBody .plan-ed[data-sec="day"]').count()
    page.locator('#settingsBody .plan-ed[data-sec="day"]').last.locator('[data-del-routine]').click()
    page.wait_for_timeout(300)
    n_routine3 = page.locator('#settingsBody .plan-ed[data-sec="day"]').count()
    check(n_routine2 == n_routine + 1 and n_routine3 == n_routine and page.locator('.kidcol[data-kid="k1"] .rt').count() == 4, '루틴 추가 → 삭제 (보드 루틴 4개 유지)', '%d → %d → %d' % (n_routine, n_routine2, n_routine3))

    page.click('#settingsTabs [data-stab="family"]')
    page.wait_for_timeout(250)
    page.fill('#settingsBody [data-set="pointsPerDone"]', '20')
    page.locator('#settingsBody [data-set="pointsPerDone"]').dispatch_event('change')
    page.wait_for_timeout(350)
    stp = page.evaluate("JSON.parse(localStorage.getItem('fd_state_v1')).settings.pointsPerDone")
    check(str(stp) == '20', '완료 포인트 단위 20 P 저장', stp)

    page.click('#settingsTabs [data-stab="sync"]')
    page.wait_for_timeout(250)
    page.click('#settingsBody [data-share-copy]')
    page.wait_for_timeout(300)
    code = page.input_value('#shareCodeOut')
    check(code.startswith('FD1.r.') and len(code) > 100, '공유 코드 FD1.r.(비압축) 생성', code[:36] + '…')
    try:
        pad = (4 - len(code.split('.')[2]) % 4) % 4
        raw = base64.urlsafe_b64decode(code.split('.')[2] + '=' * pad).decode('utf-8')
        packed = json.loads(raw)
        ok_pack = packed.get('v') == 2 and len(packed.get('kids', [])) == 2 and len(packed.get('mom', [])) == 4 and len(packed.get('sp', [])) == 2 and 'pl' in packed['kids'][0]
    except Exception as e:
        packed = {}
        ok_pack = False
    check(ok_pack and packed['kids'][0]['n'] == '첫째A', 'FD1.r 코드 디코드 → kids 2 · mom 4 · supplies 2 · 이름 첫째A', str(packed.get('kids', [{}])[0].get('n')))
    page.click('#settingsBody [data-share-json]')
    page.wait_for_timeout(250)
    jout = page.input_value('#shareCodeOut')
    try:
        jp = json.loads(jout)
        ok_json = isinstance(jp, dict) and len(jp.get('kids', [])) == 2 and 'mom' in jp and 'sp' in jp
    except Exception:
        ok_json = False
    check(ok_json, 'JSON 보기 → kids·mom·sp 포함 JSON', jout[:40] + '…')
    ctx.close()

    # 다른 기기에서 복원 (공유 코드)
    ctx = new_ctx(browser, 1024, 768)
    page = ctx.new_page()
    attach(page, 'restore')
    page.clock.install(time=datetime.datetime(2026, 12, 22, 10, 35, 20))
    page.goto(URL, wait_until='networkidle')
    page.wait_for_timeout(1000)
    page.click('#btnSettings')
    page.click('#settingsTabs [data-stab="sync"]')
    page.wait_for_timeout(250)
    page.fill('#shareCodeIn', code)
    page.once('dialog', lambda d: d.accept())
    page.click('#settingsBody [data-import-code]')
    page.wait_for_timeout(600)
    check('불러왔어요' in page.inner_text('#toast'), '다른 기기: 공유 코드 붙여넣기 → 불러오기 완료', page.inner_text('#toast'))
    page.click('#settingsClose')
    page.wait_for_timeout(300)
    st2 = page.evaluate("JSON.parse(localStorage.getItem('fd_state_v1'))")
    kname_after = page.locator('.kidcol').first.locator('.kname').inner_text()
    check('첫째A' in kname_after and st2['settings']['pointsPerDone'] == 20, '복원 후 보드 이름 첫째A · 포인트 단위 20 유지', kname_after)
    # JSON 붙여넣기 복원도 확인
    page.click('#btnSettings')
    page.click('#settingsTabs [data-stab="sync"]')
    page.wait_for_timeout(250)
    page.fill('#shareCodeIn', jout)
    page.once('dialog', lambda d: d.accept())
    page.click('#settingsBody [data-import-code]')
    page.wait_for_timeout(500)
    check('불러왔어요' in page.inner_text('#toast'), '다른 기기: JSON 붙여넣기 → 복원 완료', page.inner_text('#toast'))
    ctx.close()

    # =================================================================== 6. 날씨 실패 깔끔 안내
    print('\n=== 6) 날씨 실패 시 깔끔 안내 ===')
    # 6a) iOS 9 인증서 문제 대안: 직접 요청(Open-Meteo) 실패 → iOS 9가 신뢰하는 루트(GlobalSign 교차서명)의 프록시로 1회 자동 재시도 → 성공
    ctx = new_ctx(browser, 1024, 768)
    ctx.route('**/api.open-meteo.com/**', lambda route: route.abort())
    px = []
    ctx.route('**/api.allorigins.win/**', lambda route: (px.append(route.request.url), route.fulfill(status=200, content_type='application/json', body=json.dumps({'contents': json.dumps({'current': {'time': '2026-12-22T15:00', 'temperature_2m': 4.2, 'weather_code': 1}, 'daily': {'temperature_2m_max': [5.8], 'temperature_2m_min': [-3.1], 'precipitation_probability_max': [10]}})})), None)[2])
    page = ctx.new_page()
    attach(page, 'weather-proxy')
    page.clock.install(time=datetime.datetime(2026, 12, 22, 10, 35, 20))
    page.goto(URL, wait_until='domcontentloaded')
    page.wait_for_timeout(1800)
    wpx = page.inner_text('#weatherBox').replace('\n', ' ')
    check(len(px) >= 1 and 'allorigins' in px[0] and '4.2°' in wpx and '최고' in wpx, 'iOS 9 대책: 직접 실패 → 프록시 1회 자동 재시도로 날씨 표시', wpx + ' / ' + str(len(px)))
    ctx.close()

    # 6b) 직접·프록시 모두 실패 → 깔끔한 안내(점선 offline)
    ctx = new_ctx(browser, 1024, 768)
    ctx.route('**/api.open-meteo.com/**', lambda route: route.abort())
    ctx.route('**/api.allorigins.win/**', lambda route: route.abort())
    page = ctx.new_page()
    attach(page, 'weather-fail')
    page.clock.install(time=datetime.datetime(2026, 12, 22, 10, 35, 20))
    page.goto(URL, wait_until='domcontentloaded')
    page.wait_for_timeout(2600)
    wfail = page.inner_text('#weatherBox').replace('\n', ' ')
    check('불러오지 못했어요' in wfail, '날씨 실패 → 깔끔한 안내 문구', wfail)
    check('offline' in (page.locator('#weatherBox').get_attribute('class') or ''), '날씨 실패 표시(점선 offline)', '')
    ctx.close()

    # =================================================================== 7. index.html 리다이렉트 · 구분선
    print('\n=== 7) index.html iOS 9 자동 리다이렉트 · 최신 UA 통과 · 준비물 구분선 ===')
    UA_IPAD3 = 'Mozilla/5.0 (iPad; CPU OS 9_3_2 like Mac OS X) AppleWebKit/601.1.46 (KHTML, like Gecko) Version/9.0 Mobile/15E148 Safari/601.1'
    ctx = new_ctx(browser, 1024, 768, ua=UA_IPAD3)
    page = ctx.new_page()
    attach(page, 'redirect-ios9')
    page.clock.install(time=datetime.datetime(2026, 12, 22, 10, 35, 20))
    page.goto(BASE, wait_until='domcontentloaded')
    try:
        page.wait_for_url('**/ipad.html*', timeout=8000)
    except Exception:
        pass
    page.wait_for_timeout(1500)
    check('ipad.html' in page.url, 'iPad iOS 9.3.2 UA → index.html 열면 ipad.html로 자동 이동', page.url)
    check(page.title() == '우리집 가족 대시보드 · 아이패드' and page.inner_text('#clockHM') == '10:35', '리다이렉트 후 ipad.html 정상 동작(시계 10:35)', page.title() + ' / ' + page.inner_text('#clockHM'))
    # 해시 유지
    page.goto(BASE + '#s=FD1.r.TEST', wait_until='domcontentloaded')
    page.wait_for_timeout(1200)
    check('ipad.html#s=FD1.r.TEST' in page.url, '자동 이동 시 해시(#s=…) 유지', page.url)
    ctx.close()

    ctx = new_ctx(browser, 1024, 768)  # 최신 Chromium UA
    page = ctx.new_page()
    attach(page, 'redirect-modern')
    page.clock.install(time=datetime.datetime(2026, 12, 22, 10, 35, 20))
    page.goto(BASE, wait_until='networkidle')
    page.wait_for_timeout(1500)
    check('ipad.html' not in page.url and page.title().startswith('우리집 가족 대시보드') and page.title() != '우리집 가족 대시보드 · 아이패드', '최신 브라우저 UA → index.html 그대로(리다이렉트 없음)', page.url + ' / ' + page.title())
    check(page.locator('.kidcol').count() == 2 and page.locator('.sup-row').count() == 6, '최신 index.html 정상 렌더(2컬럼·준비물 6줄)', '')
    idx_sep = page.evaluate("""(function () {
      var rows = document.querySelectorAll('.sup-row');
      var sep = document.querySelectorAll('.sup-row.kid-sep');
      if (!sep.length) return ['no-kid-sep'];
      var td = sep[0].querySelector('.sup-cell');
      var th = sep[0].querySelector('.sup-kid');
      var first = rows[0].querySelector('.sup-cell');
      var cs = getComputedStyle(td), cs2 = getComputedStyle(th), cf = getComputedStyle(first);
      return [sep.length, rows.length, cs.borderTopWidth, cs.borderTopColor, cs2.borderTopWidth, cf.borderTopWidth, rows[3] === sep[0]];
    })()""")
    check(idx_sep[0] == 1 and idx_sep[1] == 6 and idx_sep[2] == '3px' and idx_sep[3] == 'rgb(181, 139, 79)' and idx_sep[4] == '3px' and idx_sep[5] != '3px' and idx_sep[6] is True, 'index.html 준비물표 첫째↔둘째 구분선 3px #B58B4F · 첫 줄 아님', str(idx_sep))
    page.screenshot(path=os.path.join(OUT, 'index_supplies_divider_1024.png'))
    ctx.close()

    # 아이 4명일 때 2↔3, 3↔4 블록 사이도 구분선 3개인지 확인 (index · ipad)
    print('\n=== 7-2) 아이 4명 준비물 블록 구분선 3개 (index · ipad) ===')
    four_kids = {
        'v': 1,
        'kids': [
            {'id': 'a1', 'name': '첫째', 'color': 'butter', 'routines': [], 'schedule': []},
            {'id': 'a2', 'name': '둘째', 'color': 'peach', 'routines': [], 'schedule': []},
            {'id': 'a3', 'name': '셋째', 'color': 'mint', 'routines': [], 'schedule': []},
            {'id': 'a4', 'name': '넷째', 'color': 'lilac', 'routines': [], 'schedule': []}
        ]
    }
    for label, url in [('index', BASE), ('ipad', URL)]:
        ctx = new_ctx(browser, 1024, 768)
        ctx.add_init_script("try { localStorage.setItem('fd_state_v1', JSON.stringify(%s)); } catch (e) {}" % json.dumps(four_kids, ensure_ascii=False))
        page = ctx.new_page()
        attach(page, '4kids-' + label)
        page.clock.install(time=datetime.datetime(2026, 12, 22, 10, 35, 20))
        page.goto(url, wait_until='networkidle')
        page.wait_for_timeout(900)
        rows = page.locator('.sup-row')
        seps = page.locator('.sup-row.kid-sep')
        sep_ok = page.evaluate("Array.prototype.every.call(document.querySelectorAll('.sup-row.kid-sep .sup-cell'), function (e) { return getComputedStyle(e).borderTopWidth === '3px'; })")
        check(rows.count() == 12 and seps.count() == 3 and sep_ok, label + ': 아이 4명 → 12줄 · 블록 구분선 3개(3px)', 'rows=%d seps=%d' % (rows.count(), seps.count()))
        ctx.close()

    browser.close()

print('\nconsole errors:', len(console_errors), console_errors[:5])
print('page errors:', len(page_errors), page_errors[:5])
# 날씨 실패 테스트에서 의도적으로 차단한 XHR의 브라우저 네트워크 로그(ERR_FAILED)는 제외
real_console_errors = [e for e in console_errors if not (e[0] in ('weather-fail', 'weather-proxy') and 'ERR_FAILED' in e[1])]
check(len(real_console_errors) == 0 and len(page_errors) == 0, '콘솔/페이지 에러 0건 (의도적 날씨 차단 ERR_FAILED 제외)', str(real_console_errors[:3]))

passed = sum(1 for r in RES if r[0])
failed = [r for r in RES if not r[0]]
print('\n================ IPAD TEST: %d/%d PASS ================' % (passed, len(RES)))
for ok, label, extra in failed:
    print('  FAIL:', label, '→', extra)
with open(os.path.join(OUT, 'ipad_report.txt'), 'w', encoding='utf-8') as f:
    f.write('아이패드 3 (iOS 9.3.2) 호환판 검증: %s\n통과 %d / %d\n\n' % (URL, passed, len(RES)))
    for ok, label, extra in RES:
        f.write(('PASS  ' if ok else 'FAIL  ') + label + (('  → ' + str(extra)) if extra else '') + '\n')
    f.write('\nconsole errors: %d / page errors: %d\n' % (len(console_errors), len(page_errors)))
import sys
sys.exit(0 if not failed else 1)
