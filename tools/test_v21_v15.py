# -*- coding: utf-8 -*-
"""우리집 가족 대시보드 V1.5 (sw v21) · 손그림 와이어프레임 개편 검증
실행:
  LD_LIBRARY_PATH=/workspace/.chromedeps/usr/lib/x86_64-linux-gnu python3 work/family-tablet-dashboard/tools/test_v21_v15.py
검증 항목:
  1) 정적: 헤더 12시간 시계 1곳 · 2×3 버튼 · 메모 배너 · 3컬럼 · 신규 투아이 아이콘 · sw v21 · 옛 보기 토글/시계 제거
  2) index 1024×678: 헤더 · 배너 편집/저장 · 복장&준비물 04:00~12:59 오늘 / 13:00~03:59 내일 자동 전환 · 첫째/둘째 2칸 · 7일 표 모달 · 엄마 체크리스트
  3) 아이 카드: 오늘 일정 · 오늘 루틴 · 3×2 액션(한글책+1/영어책+1/AR/1프로연산/보상상점/성장기록 · 둘째 영어영상/토도원 O·X)
  4) AR +1P/개 · 1프로연산 +5P/개 누적 · ↩취소 · 리로드 보존 · chime+done_good.mp3 · 성장기록 연결 · Firebase LWW 병합 호환
  5) 둘째 영어영상/토도원 O/X (0P · 리로드 보존) · 화면구성 팝오버(단독 보기 · localStorage.fd_view_mode_v1)
  6) 1024×678 docH=678 · 1280×800 docH=800 · 단독 보기 · 세로 768×1024 · 모바일 390×844 · 콘솔/페이지 에러 0
  7) ipad.html(iOS 9.3.2 ES5) 동일 기능 + 스크린샷 (downloads/family_dashboard/v21_*.png)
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


SPY = r"""
(() => {
  window.__ttsCalls = [];
  window.__oscHz = [];
  window.__clipPlays = [];
  window.__unlockPlays = [];
  window.__unlockBufs = [];
  window.__decodeOk = 0;
  window.__decodeFail = 0;
  const fakeSynth = {
    speaking: false, pending: false, paused: false, onvoiceschanged: null,
    speak(u) { window.__ttsCalls.push({ type: 'speak', text: u.text }); },
    cancel() { window.__ttsCalls.push({ type: 'cancel' }); },
    getVoices() { return [{ name: 'Yuna', lang: 'ko-KR', default: false }]; },
    pause() {}, resume() {}, addEventListener() {}, removeEventListener() {}
  };
  try { Object.defineProperty(window, 'speechSynthesis', { configurable: true, get() { return fakeSynth; } }); } catch (e) {}
  window.SpeechSynthesisUtterance = function (text) { this.text = text; this.lang = ''; this.rate = 1; this.pitch = 1; this.voice = null; };
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC && AC.prototype && AC.prototype.createOscillator) {
      const orig = AC.prototype.createOscillator;
      AC.prototype.createOscillator = function () { const o = orig.call(this); window.__oscHz.push(o); return o; };
    }
    if (AC && AC.prototype && AC.prototype.createBufferSource) {
      const origBS = AC.prototype.createBufferSource;
      AC.prototype.createBufferSource = function () {
        const node = origBS.call(this);
        try {
          const origStart = node.start;
          const hooked = function () {
            try {
              const buf = node.buffer;
              if (buf && buf.__fdKey) window.__clipPlays.push({ file: buf.__fdKey + '.mp3', via: 'webaudio' });
              else window.__unlockBufs.push({});
            } catch (e) {}
            return origStart.apply(node, arguments);
          };
          node.start = hooked;
          if (node.noteOn) node.noteOn = function () { return hooked.apply(node, arguments); };
        } catch (e) {}
        return node;
      };
    }
    if (AC && AC.prototype && AC.prototype.decodeAudioData) {
      const origDec = AC.prototype.decodeAudioData;
      AC.prototype.decodeAudioData = function (ab, ok, err) {
        const wrapOk = function (buf) { window.__decodeOk = (window.__decodeOk || 0) + 1; try { return ok && ok(buf); } catch (e) {} };
        const wrapErr = function (e) { window.__decodeFail = (window.__decodeFail || 0) + 1; try { return err && err(e); } catch (x) {} };
        try { return origDec.call(this, ab, wrapOk, wrapErr); } catch (e) { return origDec.call(this, ab); }
      };
    }
  } catch (e) {}
  try {
    const origPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      const src = String(this.src || '');
      if (src.indexOf('data:') === 0) window.__unlockPlays.push({});
      else window.__clipPlays.push({ file: src.split('/').pop().split('?')[0], via: 'audio' });
      try { const r = origPlay.apply(this, arguments); if (r && r.catch) r.catch(() => {}); return r; } catch (e) { return undefined; }
    };
  } catch (e) {}
})();
"""


class _StaticHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):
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


def new_page(browser, w=1024, h=678, when=datetime.datetime(2026, 12, 22, 15, 29, 0), file='index.html', **kw):
    ctx = browser.new_context(viewport={'width': w, 'height': h}, locale='ko-KR', timezone_id='Asia/Seoul', **kw)
    ctx.add_init_script(SPY)
    page = ctx.new_page()
    attach(page, '%s %dx%d' % (file, w, h))
    page.clock.install(time=when)
    page.goto(URL + file, wait_until='networkidle')
    page.wait_for_timeout(600)
    return ctx, page


def state_of(page):
    return page.evaluate("() => JSON.parse(localStorage.getItem('fd_state_v1') || '{}')")


def clips_of(page):
    return page.evaluate("() => window.__clipPlays.map(c => c.file)")


def clear_spy(page):
    page.evaluate("() => { window.__ttsCalls.length = 0; window.__oscHz.length = 0; window.__clipPlays.length = 0; window.__unlockPlays.length = 0; window.__unlockBufs.length = 0; }")


def dims(page):
    return page.evaluate("() => ({docH: document.documentElement.scrollHeight, docW: document.documentElement.scrollWidth, innerW: window.innerWidth, innerH: window.innerHeight})")


def visible(page, sel):
    return page.evaluate("(s) => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden'; }", sel)


def box(page, sel):
    return page.evaluate("(s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return {x: r.x, y: r.y, w: r.width, h: r.height}; }", sel)


# ================================================================ 1) 정적 검사
print('\n=== 1) 정적 검사 ===')
src_app = open(os.path.join(ROOT, 'src', 'app.js'), encoding='utf-8').read()
src_ipad = open(os.path.join(ROOT, 'src', 'ipad.app.js'), encoding='utf-8').read()
src_core = open(os.path.join(ROOT, 'src', 'v14core.js'), encoding='utf-8').read()
src_body = open(os.path.join(ROOT, 'src', 'body.html'), encoding='utf-8').read()
src_ibody = open(os.path.join(ROOT, 'src', 'ipad.body.html'), encoding='utf-8').read()
sw_txt = open(os.path.join(ROOT, 'sw.js'), encoding='utf-8').read()
index_html = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
ipad_html = open(os.path.join(ROOT, 'ipad.html'), encoding='utf-8').read()

check("const VERSION = 'v21'" in sw_txt, 'sw.js 캐시 VERSION v21')
check("todayFrom: '04:00', tomorrowFrom: '13:00'" in src_app and "todayFrom: '04:00', tomorrowFrom: '13:00'" in src_ipad, '기본 전환 시각 04:00 / 13:00 저장 구조 (index·ipad)')
for ln in ['ar', 'calc', 'video', 'todo', 'mail', 'layout']:
    check(("%s: '<" % ln) in src_core, '투아이 신규 아이콘 %s 존재' % ln)
icon_names = re.findall(r"^\s{4}'?([A-Za-z0-9_]+)'?:\s*'<", src_core[src_core.index('var TI_ICON_BODY'):src_core.index('var TI_EMOJI_ICON')], re.M)
check(len(icon_names) >= 76, '투아이 아이콘 76종+ (기존 70 + 신규 6)', len(icon_names))
for tag, hh in (('index', index_html), ('ipad', ipad_html)):
    check(('id="clockHM"' in hh) and ('id="clockPeriod"' in hh) and ('id="clockDate"' in hh), '%s: 헤더 날짜+12시간 시계 슬롯' % tag)
    check(all(('id="%s"' % i) in hh for i in ['btnKidsMode', 'btnNight', 'btnSettings', 'btnMomMode', 'btnLayout', 'btnSound']), '%s: 헤더 2×3 버튼 6개' % tag)
    check(('id="layoutPop"' in hh) and ('id="cheerModal"' in hh) and ('id="learnModal"' in hh), '%s: 화면구성 팝오버 · 메모 모달 · AR 모달' % tag)
    check(('id="viewBar"' not in hh) and ('id="kidTabs"' not in hh) and ('id="btnFull"' not in hh), '%s: 옛 보기 토글 바 · 통합 탭 · 전체화면 버튼 제거' % tag)
for fname, src in (('app.js', src_app), ('ipad.app.js', src_ipad)):
    kid_fn = src[src.index('function kidCardHTML'):src.index('function renderBoard')]
    check('kdial' not in kid_fn and 'dialClockHTML' not in kid_fn and 'kclock' not in kid_fn, '%s: kidCardHTML 안 시계 0개' % fname)
    check(all(k in src for k in ['복장 &amp; 준비물', '메모 · 편지 · 응원한줄', '엄마 체크리스트', '한글책 +1', '1프로연산', '토도원', '영어영상', '화면구성']), '%s: V1.5 라벨 문구 존재' % fname)
    check(('supAutoTarget' in src) and ('learnOf' in src) and ('toggleKidFlag' in src) and ('openCheerModal' in src), '%s: V1.5 기능 함수 존재' % fname)

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, args=['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'])

    # ================================================================ 2) index 1024×678 헤더 · 배너 · 레이아웃
    print('\n=== 2) index 1024×678 — 헤더 12시간 시계 1곳 · 2×3 버튼 · 메모 배너 ===')
    ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 15, 29, 0), 'index.html')
    d = dims(page)
    check(d['docH'] == 678 and d['docW'] == 1024, 'index 1024×678: 스크롤 0 (docH=678 · docW=1024)', d)
    check(page.inner_text('#clockDate') == '2026년 12월 22일 화요일', '헤더 날짜 형식', page.inner_text('#clockDate'))
    check(page.inner_text('#clockHM') == '3:29' and page.inner_text('#clockPeriod') == '오후' and re.match(r'^:\d\d$', page.inner_text('#clockSec')), '헤더 12시간제 시계 (3:29 + 오후 + 초)', page.inner_text('#clockHM') + ' ' + page.inner_text('#clockPeriod') + page.inner_text('#clockSec'))
    check(page.locator('#board .kdial').count() == 0 and page.locator('#board .dial-slice').count() == 0 and page.locator('#board .kclock').count() == 0, '아이 카드 안 시계 0개 (동그리·전자 모두 제거)')
    check(page.locator('.clock-hm, .hd-time').count() <= 3 and page.locator('#clockHM').count() == 1, '화면 전체 시계 #clockHM 1곳뿐')
    hb = page.locator('.hd-grid .hbtn')
    labels = [hb.nth(i).inner_text().strip() for i in range(hb.count())]
    check(hb.count() == 6 and labels[0].startswith('아이 모드') and labels[1] == '야간' and labels[2] == '설정' and labels[3].startswith('엄마 모드') and labels[4].startswith('화면구성') and labels[5] == '소리', '헤더 2×3 버튼 순서 [아이 모드|야간|설정 / 엄마 모드|화면구성|소리]', labels)
    boxes = [box(page, '.hd-grid .hbtn:nth-child(%d)' % (i + 1)) for i in range(6)]
    same_row1 = abs(boxes[0]['y'] - boxes[1]['y']) < 2 and abs(boxes[1]['y'] - boxes[2]['y']) < 2 and boxes[0]['x'] < boxes[1]['x'] < boxes[2]['x']
    same_row2 = abs(boxes[3]['y'] - boxes[4]['y']) < 2 and abs(boxes[4]['y'] - boxes[5]['y']) < 2 and boxes[3]['x'] < boxes[4]['x'] < boxes[5]['x'] and boxes[3]['y'] > boxes[0]['y']
    check(same_row1 and same_row2, '헤더 버튼이 2행 × 3열 그리드', [(round(b['x']), round(b['y'])) for b in boxes])
    wb = box(page, '#weatherBox')
    gx = box(page, '.hd-grid')['x']
    check(wb and wb['x'] > 100 and wb['x'] + wb['w'] < gx and gx > 600, '날씨 박스가 왼쪽(시계 옆) · 버튼 그리드는 오른쪽', (round(wb['x']), round(gx)))

    # 배너
    btxt = page.inner_text('#calloutText')
    check('오늘도 우리 가족 화이팅' in btxt and '응원 한 줄' in btxt, '배너 기본 예시 문구', btxt)
    check('메모 · 편지 · 응원한줄' in page.inner_text('#calloutBar'), '배너 라벨 메모 · 편지 · 응원한줄')
    check(page.locator('#calloutBar .cb-label .ti-mail').count() == 1, '배너 투아이 mail 아이콘')
    page.click('#calloutBar'); page.wait_for_timeout(200)
    check(visible(page, '#cheerModal'), '배너 탭 → 입력 모달 열림')
    page.fill('#cheerInput', '유정아 오늘도 고생 많았어! 사랑해')
    page.locator('#cheerModal [data-cheer-save]').click(); page.wait_for_timeout(250)
    check(page.inner_text('#calloutText') == '유정아 오늘도 고생 많았어! 사랑해' and not visible(page, '#cheerModal'), '메모 저장 → 배너 문구 반영', page.inner_text('#calloutText'))
    st = state_of(page)
    check(st['family']['cheer'] == '유정아 오늘도 고생 많았어! 사랑해' and st['family']['cheerU'] > 0, 'Firebase 동기화 대상 state.family.cheer + cheerU 저장', (st['family'].get('cheer'), st['family'].get('cheerU')))
    check('has-memo' in (page.get_attribute('#calloutBar', 'class') or ''), '메모 있으면 배너 has-memo 강조')
    page.reload(wait_until='networkidle'); page.wait_for_timeout(600)
    check(page.inner_text('#calloutText') == '유정아 오늘도 고생 많았어! 사랑해', '리로드 후 메모 배너 유지')
    # 비우기 → 예시 문구 복귀
    page.click('#calloutBar'); page.wait_for_timeout(150)
    page.locator('#cheerModal [data-cheer-clear]').click(); page.wait_for_timeout(80)
    check(page.input_value('#cheerInput') == '', '비우기 버튼 → 입력칸 비움')
    page.locator('#cheerModal [data-cheer-save]').click(); page.wait_for_timeout(200)
    check('오늘도 우리 가족 화이팅' in page.inner_text('#calloutText') and state_of(page)['family']['cheer'] == '', '비우고 저장 → 예시 문구로 복귀')

    # 화면구성 팝오버
    check(not visible(page, '#layoutPop'), '화면구성 팝오버 처음엔 닫힘')
    page.click('#btnLayout'); page.wait_for_timeout(150)
    check(visible(page, '#layoutPop') and page.locator('#layoutPop .lp-item').count() == 3, '화면구성 탭 → [둘 다 | 첫째 | 둘째] 팝오버', page.locator('#layoutPop .lp-item').all_inner_texts())
    page.locator('#layoutPop [data-view="k1"]').click(); page.wait_for_timeout(250)
    check('view-single' in (page.get_attribute('#board', 'class') or '') and visible(page, '.kidcol[data-kid="k1"]') and not visible(page, '.kidcol[data-kid="k2"]'), '팝오버 첫째 선택 → 단독 보기 (k2 숨김)')
    check(page.evaluate("() => localStorage.getItem('fd_view_mode_v1')") == 'k1', '기기별 localStorage.fd_view_mode_v1 = k1')
    check('첫째' in page.inner_text('#btnLayout'), '화면구성 버튼에 현재 보기(첫째) 표시', page.inner_text('#btnLayout'))
    d1 = dims(page)
    check(d1['docH'] == 678 and d1['docW'] == 1024, '1024×678 단독 보기: 스크롤 0·잘림 0', d1)
    page.screenshot(path=os.path.join(OUT, 'v21_index_single_1024x678.png'))
    page.reload(wait_until='networkidle'); page.wait_for_timeout(600)
    check('view-single' in (page.get_attribute('#board', 'class') or '') and visible(page, '.kidcol[data-kid="k1"]') and not visible(page, '.kidcol[data-kid="k2"]'), '단독 보기 리로드 후 유지 (기기별 저장)')
    page.click('#btnLayout'); page.wait_for_timeout(120)
    page.locator('#layoutPop [data-view="all"]').click(); page.wait_for_timeout(200)
    check(visible(page, '.kidcol[data-kid="k1"]') and visible(page, '.kidcol[data-kid="k2"]') and page.evaluate("() => localStorage.getItem('fd_view_mode_v1')") == 'all', '팝오버 둘 다 → 두 아이 다시 표시')
    page.keyboard.press('Escape')

    # ================================================================ 3) 복장 & 준비물 자동 오늘/내일
    print('\n=== 3) 복장 & 준비물 — 04:00~12:59 오늘 / 13:00~03:59 내일 자동 전환 · 첫째/둘째 2칸 ===')
    sup_title = page.inner_text('#suppliesPanel .sup-title')
    check('복장 & 준비물' in sup_title, '왼쪽 상단 카드 제목 복장 & 준비물', sup_title)
    check(page.locator('#suppliesPanel [data-sup-open-table]').count() >= 2 and '7일 표' in page.inner_text('#suppliesPanel .sup-head'), '헤더 [7일 표] 버튼 + 평일 모드·자동 배지', page.inner_text('#suppliesPanel .sup-head'))
    check('자동' in page.inner_text('#suppliesPanel .mode-badge'), '모드 배지 자동 표시', page.inner_text('#suppliesPanel .mode-badge'))
    b15 = page.inner_text('#suppliesPanel [data-sup-daybadge]')
    check('내일' in b15 and '수 12/23' in b15, '15:29 → 자동 내일 · 수 12/23 배지', b15)
    kc1 = box(page, '#suppliesPanel .sup-kcard[data-kid="k1"]')
    kc2 = box(page, '#suppliesPanel .sup-kcard[data-kid="k2"]')
    check(kc1 and kc2 and kc1['x'] < kc2['x'] and abs(kc1['y'] - kc2['y']) < 4 and abs(kc1['w'] - kc2['w']) < 4, '첫째·둘째 좌우 2칸 나란히', ((round(kc1['x']), round(kc1['y']), round(kc1['w'])), (round(kc2['x']), round(kc2['y']), round(kc2['w']))))
    badges1 = page.locator('#suppliesPanel .sup-kcard[data-kid="k1"] .sup-badge').all_inner_texts()
    check(badges1[:3] == ['복장', '준비물', '행사·메모'], '각 칸에 복장 · 준비물 · 행사·메모 줄', badges1)
    cells1 = page.locator('#suppliesPanel .sup-kcard[data-kid="k1"] .sup-cell')
    vals1 = [cells1.nth(i).inner_text().strip() for i in range(cells1.count())]
    days1 = [cells1.nth(i).get_attribute('data-day') for i in range(cells1.count())]
    check(all(x == 'wed' for x in days1) and vals1[0] == '체육복' and vals1[1] == '줄넘기', '내일(수) 기준: 첫째 복장 체육복 · 준비물 줄넘기', vals1)
    cells2 = page.locator('#suppliesPanel .sup-kcard[data-kid="k2"] .sup-cell')
    check(cells2.nth(0).get_attribute('data-day') == 'wed' and cells2.nth(0).inner_text().strip() == '', '둘째 칸도 같은 날짜(수) 기준 (빈 칸은 — 표시)', cells2.nth(0).get_attribute('data-day'))

    # 7일 표 모달
    page.locator('#suppliesPanel .sup-head [data-sup-open-table]').click(); page.wait_for_timeout(200)
    check(visible(page, '#supModal'), '7일 표 버튼 → 모달 열림')
    check(page.locator('#supModal .sup-row').count() == 6, '7일 표 모달: 월~일 6줄 (2아이×3줄)', page.locator('#supModal .sup-row').count())
    bt = page.evaluate("() => { const e = document.querySelector('#supModal .sup-row.kid-sep td'); return e ? getComputedStyle(e).borderTopWidth + ' ' + getComputedStyle(e).borderTopColor : ''; }")
    check(bt == '3px rgb(181, 139, 79)', '아이 블록 구분선 3px solid #B58B4F', bt)
    dm = dims(page)
    check(dm['docH'] == 678 and dm['docW'] == 1024, '7일 표 모달 열어도 1024×678 스크롤 0', dm)
    page.screenshot(path=os.path.join(OUT, 'v21_index_7day_1024x678.png'))
    page.locator('#supModal [data-sup-close-table]').click(); page.wait_for_timeout(150)
    check(not visible(page, '#supModal'), '7일 표 닫기')

    # 설정 > 화면·소리: 전환 시각 저장 구조
    st = state_of(page)
    check(st['settings'].get('todayFrom') == '04:00' and st['settings'].get('tomorrowFrom') == '13:00', 'settings.todayFrom=04:00 · tomorrowFrom=13:00 저장', (st['settings'].get('todayFrom'), st['settings'].get('tomorrowFrom')))
    page.click('#btnSettings'); page.wait_for_timeout(200)
    page.locator('#settingsTabs [data-stab="display"]').click(); page.wait_for_timeout(150)
    check(page.locator('#settingsBody [data-set="todayFrom"]').count() == 1 and page.input_value('#settingsBody [data-set="todayFrom"]') == '04:00' and page.input_value('#settingsBody [data-set="tomorrowFrom"]') == '13:00', '부모 설정 > 화면·소리: 오늘/내일 전환 시각 입력칸(04:00/13:00)')
    page.click('#settingsClose'); page.wait_for_timeout(120)

    # 시간대별 자동 전환 (시각 mock)
    scenarios = [
        (datetime.datetime(2026, 12, 22, 4, 0, 0), '오늘', '화 12/22', 'tue', '0'),
        (datetime.datetime(2026, 12, 22, 12, 59, 0), '오늘', '화 12/22', 'tue', '0'),
        (datetime.datetime(2026, 12, 22, 13, 0, 0), '내일', '수 12/23', 'wed', '1'),
        (datetime.datetime(2026, 12, 22, 3, 59, 0), '내일', '수 12/23', 'wed', '1'),
        (datetime.datetime(2026, 12, 22, 0, 30, 0), '내일', '수 12/23', 'wed', '1'),
    ]
    for when, word, md, dk, tom in scenarios:
        c2, p2 = new_page(browser, 1024, 678, when, 'index.html')
        bd = p2.inner_text('#suppliesPanel [data-sup-daybadge]')
        dd = p2.evaluate("() => { const e = document.querySelector('#suppliesPanel .sup-kcard[data-kid=\"k1\"] .sup-cell'); return e.getAttribute('data-day') + '|' + e.getAttribute('data-date'); }")
        check(word in bd and md in bd and p2.get_attribute('#suppliesPanel', 'data-autotom') == tom and dd == dk + '|2026-12-2%d' % (2 if dk == 'tue' else 3),
              '%s → %s · %s (%s)' % (when.strftime('%H:%M'), word, md, dd), bd)
        c2.close()

    # 인라인 칸 수정 + 체크 (오늘 = 화)
    c3, p3 = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 9, 0, 0), 'index.html')
    cell = p3.locator('#suppliesPanel .sup-kcard[data-kid="k1"] .sup-cell').first
    cell.click(); p3.wait_for_timeout(120)
    inp = p3.locator('#suppliesPanel .sup-cell.editing input')
    check(inp.count() == 1, '준비물 칸 탭 → 인라인 입력칸')
    inp.fill('체육복'); inp.press('Enter'); p3.wait_for_timeout(200)
    st = state_of(p3)
    check(st['supplies']['k1'][0]['tue'] == '체육복' and p3.locator('#suppliesPanel .sup-kcard[data-kid="k1"] .sup-cell').first.inner_text().strip() == '체육복', '칸 수정 → 오늘(화) 칸 저장 · 표시', st['supplies']['k1'][0]['tue'])
    p3.locator('#suppliesPanel .sup-kcard[data-kid="k1"] .sup-chk').first.click(); p3.wait_for_timeout(200)
    st = state_of(p3)
    ck = st.get('supChecks', {}).get('2026-12-22', {})
    check(any(k.startswith('k1|') for k in ck.keys()), '준비물 ◯ 완료 체크 → supChecks[2026-12-22] 저장', list(ck.keys()))
    c3.close()

    # ================================================================ 4) 엄마 체크리스트 + 모드 전환
    print('\n=== 4) 엄마 체크리스트 · 아이 모드 ↔ 엄마 모드 ===')
    check('엄마 체크리스트' in page.inner_text('#momTodayPanel .mt-title'), '왼쪽 아래 카드 제목 엄마 체크리스트', page.inner_text('#momTodayPanel .mt-title'))
    check(page.locator('#momTodayPanel [data-mom-add]').count() == 1 and page.locator('#momTodayPanel [data-mt-all]').count() == 1, '[+ 추가] [전체보기] 버튼 존재')
    mb1 = box(page, '#suppliesPanel'); mb2 = box(page, '#momTodayPanel')
    check(mb2['y'] > mb1['y'] + mb1['h'] - 4 and abs(mb2['w'] - mb1['w']) < 4 and mb2['h'] > 100, '엄마 체크리스트가 준비물 아래 남은 세로 높이 사용', (round(mb1['h']), round(mb2['h'])))
    page.locator('#momTodayPanel [data-mt-all]').click(); page.wait_for_timeout(250)
    check(visible(page, '#momPanel') and not visible(page, '#board') and not visible(page, '#leftCol'), '[전체보기] → 엄마 일정 전체 화면', page.get_attribute('#app', 'class'))
    check('on' in (page.get_attribute('#btnMomMode', 'class') or '') and 'on' not in (page.get_attribute('#btnKidsMode', 'class') or ''), '엄마 모드 버튼 활성 표시')
    page.click('#btnKidsMode'); page.wait_for_timeout(250)
    check(visible(page, '#board') and visible(page, '#leftCol') and not visible(page, '#momPanel') and 'on' in (page.get_attribute('#btnKidsMode', 'class') or ''), '[아이 모드] → 3컬럼 아이 보드 복귀')
    ctx.close()

    # ================================================================ 5) 아이 카드 · 3×2 액션 · AR/1프로연산 · O/X
    print('\n=== 5) 아이 카드 — 오늘 일정 · 오늘 루틴 · 3×2 액션 · AR +1P/개 · 1프로연산 +5P/개 ===')
    ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 15, 29, 0), 'index.html')
    k1h = page.inner_text('.kidcol[data-kid="k1"] .khead')
    check('첫째' in k1h and '8세' in k1h and '0' in k1h and '0/4 완료' in k1h, '첫째 헤더 (이름·나이 · ★ P · 0/4 완료)', k1h.replace('\n', ' '))
    check(page.locator('.kidcol[data-kid="k1"] .kedit').count() == 1 and page.locator('.kidcol[data-kid="k2"] .kedit').count() == 1, '아이별 편집 연필 유지')
    check('오늘 일정' in page.inner_text('.kidcol[data-kid="k1"] .sched-sec .ksec-head') and page.locator('.kidcol[data-kid="k1"] .sched-sec .sl').count() == 4, '첫째 오늘 일정 섹션 (등교·하교·방과후·귀가 4개)', page.locator('.kidcol[data-kid="k1"] .sched-sec .sl').all_inner_texts())
    check('오늘 루틴' in page.inner_text('.kidcol[data-kid="k1"] .krout-sec .ksec-head') and page.locator('.kidcol[data-kid="k1"] .krout-sec .rt').count() == 4, '첫째 오늘 루틴 4개')
    sh = box(page, '.kidcol[data-kid="k1"] .sched-sec'); rh = box(page, '.kidcol[data-kid="k1"] .krout-sec')
    check(rh['y'] > sh['y'] + sh['h'] - 2, '오늘 일정이 루틴보다 위 (상단 넉넉 배치)', (round(sh['h']), round(rh['h'])))
    rt_h = box(page, '.kidcol[data-kid="k1"] .krout-sec .rt')['h']
    check(rt_h >= 40, '시계 빠진 만큼 루틴 행 큼직 (≥40px)', round(rt_h, 1))

    t1 = page.locator('.kidcol[data-kid="k1"] .actbtn .act-title').all_inner_texts()
    t2 = page.locator('.kidcol[data-kid="k2"] .actbtn .act-title').all_inner_texts()
    check(t1 == ['한글책 +1', '영어책 +1', 'AR', '1프로연산', '보상상점', '성장기록'], '첫째 3×2 액션: 한글책+1/영어책+1/AR/1프로연산/보상상점/성장기록', t1)
    check(t2 == ['한글책 +1', '영어책 +1', '영어영상', '토도원', '보상상점', '성장기록'], '둘째 3×2 액션: 한글책+1/영어책+1/영어영상/토도원/보상상점/성장기록', t2)
    gb = [box(page, '.kidcol[data-kid="k1"] .actgrid .actbtn:nth-child(%d)' % (i + 1)) for i in range(6)]
    check(abs(gb[0]['y'] - gb[1]['y']) < 2 and abs(gb[2]['y'] - gb[3]['y']) < 2 and abs(gb[4]['y'] - gb[5]['y']) < 2 and gb[0]['y'] < gb[2]['y'] < gb[4]['y'], '액션 버튼 3행 × 2열 그리드', [(round(b['x']), round(b['y'])) for b in gb])
    g1 = box(page, '.kidcol[data-kid="k1"] .actgrid')
    check(g1['y'] + g1['h'] <= 678 and g1['y'] > rh['y'], '액션 그리드가 카드 하단에 모두 들어옴 (잘림 0)', (round(g1['y'] + g1['h']), ))
    subs1 = page.locator('.kidcol[data-kid="k1"] .actbtn .act-sub').all_inner_texts()
    check('+1P · 오늘 0권' in subs1[0] and '+1P · 오늘 0권' in subs1[1] and '오늘 0개 · +1P/개' in subs1[2] and '오늘 0개 · +5P/개' in subs1[3], '액션 부제(+1P/오늘 N권 · +1P/개 · +5P/개)', subs1)
    subs2 = page.locator('.kidcol[data-kid="k2"] .actbtn .act-sub').all_inner_texts()
    check('오늘 X' in subs2[2] and '오늘 X' in subs2[3], '둘째 영어영상·토도원 초기 O/X = X', subs2)

    # AR +1P/개
    clear_spy(page)
    page.locator('.kidcol[data-kid="k1"] [data-learn="ar"]').click(); page.wait_for_timeout(200)
    check(visible(page, '#learnModal') and 'AR' in page.inner_text('#learnTitle') and '첫째' in page.inner_text('#learnTitle'), 'AR 탭 → 개수 입력 모달', page.inner_text('#learnTitle'))
    check(page.locator('#learnBody [data-learn-quick]').count() == 3 and page.locator('#learnNum').count() == 1, '빠른 버튼 +1/+2/+3 + 직접 숫자 입력')
    page.locator('#learnBody [data-learn-quick="2"]').click(); page.wait_for_timeout(100)
    check(page.input_value('#learnNum') == '2' and '+2P' in page.inner_text('#learnPreview'), '빠른 버튼 +2 → 입력 2 · 미리보기 +2P', page.inner_text('#learnPreview'))
    page.locator('#learnBody [data-learn-save]').click(); page.wait_for_timeout(300)
    st = state_of(page)
    tk = '2026-12-22'
    k1s = st['kids'][0]
    check((not visible(page, '#learnModal')) and k1s['learn'][tk]['ar']['n'] == 2 and k1s['points'] == 2, 'AR 2개 저장 → learn[2026-12-22].ar.n=2 · +2P', (k1s.get('learn'), k1s['points']))
    check('오늘 2개' in page.inner_text('.kidcol[data-kid="k1"] [data-learn="ar"]') and '2 P' in ' '.join(page.inner_text('.kidcol[data-kid="k1"] .kpoints').split()), 'AR 버튼 오늘 2개 · 헤더 2 P 갱신', page.inner_text('.kidcol[data-kid="k1"] .kpoints'))
    clips = clips_of(page)
    hz = page.evaluate("() => window.__oscHz.length")
    check('done_good.mp3' in clips and hz >= 1, 'AR 저장 → chime(done) + done_good.mp3 재생', (clips, hz))
    check('AR 2개 기록' in page.inner_text('#toast') and page.locator('#toastAct').count() == 1, '토스트 + ↩ 취소 버튼', page.inner_text('#toast'))
    page.click('#toastAct'); page.wait_for_timeout(250)
    k1s = state_of(page)['kids'][0]
    check(k1s['learn'][tk]['ar']['n'] == 0 and k1s['points'] == 0 and '오늘 0개' in page.inner_text('.kidcol[data-kid="k1"] [data-learn="ar"]'), '↩ 취소 → AR 0개 · 0P 원복', (k1s['learn'][tk]['ar']['n'], k1s['points']))
    # 직접 입력 누적
    page.locator('.kidcol[data-kid="k1"] [data-learn="ar"]').click(); page.wait_for_timeout(150)
    page.fill('#learnNum', '3'); page.wait_for_timeout(80)
    check('+3P' in page.inner_text('#learnPreview'), '직접 입력 3 → 미리보기 +3P')
    page.locator('#learnBody [data-learn-save]').click(); page.wait_for_timeout(250)
    page.locator('.kidcol[data-kid="k1"] [data-learn="ar"]').click(); page.wait_for_timeout(150)
    page.locator('#learnBody [data-learn-quick="1"]').click(); page.wait_for_timeout(80)
    page.locator('#learnBody [data-learn-save]').click(); page.wait_for_timeout(250)
    k1s = state_of(page)['kids'][0]
    check(k1s['learn'][tk]['ar']['n'] == 4 and k1s['points'] == 4 and '오늘 4개' in page.inner_text('.kidcol[data-kid="k1"] [data-learn="ar"]'), 'AR 3+1 누적 → 오늘 4개 · 4P', (k1s['learn'][tk]['ar']['n'], k1s['points']))

    # 1프로연산 +5P/개
    clear_spy(page)
    page.locator('.kidcol[data-kid="k1"] [data-learn="calc"]').click(); page.wait_for_timeout(150)
    check('1프로연산' in page.inner_text('#learnTitle'), '1프로연산 탭 → 입력 모달', page.inner_text('#learnTitle'))
    page.locator('#learnBody [data-learn-quick="3"]').click(); page.wait_for_timeout(80)
    check('+15P' in page.inner_text('#learnPreview'), '+3 → 미리보기 +15P (개당 +5P)', page.inner_text('#learnPreview'))
    page.locator('#learnBody [data-learn-save]').click(); page.wait_for_timeout(250)
    k1s = state_of(page)['kids'][0]
    check(k1s['learn'][tk]['calc']['n'] == 3 and k1s['points'] == 19 and 'done_good.mp3' in clips_of(page), '1프로연산 3개 → +15P (누적 19P) · done_good.mp3', (k1s['learn'][tk]['calc']['n'], k1s['points'], clips_of(page)))
    page.locator('.kidcol[data-kid="k1"] [data-learn="calc"]').click(); page.wait_for_timeout(150)
    page.fill('#learnNum', '2'); page.locator('#learnBody [data-learn-save]').click(); page.wait_for_timeout(250)
    k1s = state_of(page)['kids'][0]
    check(k1s['learn'][tk]['calc']['n'] == 5 and k1s['points'] == 29 and '오늘 5개' in page.inner_text('.kidcol[data-kid="k1"] [data-learn="calc"]'), '1프로연산 2개 더 → 오늘 5개 · 29P', (k1s['learn'][tk]['calc']['n'], k1s['points']))

    # 둘째 영어영상 / 토도원 O/X
    clear_spy(page)
    page.locator('.kidcol[data-kid="k2"] [data-toggle="video"]').click(); page.wait_for_timeout(250)
    k2s = state_of(page)['kids'][1]
    vb = page.locator('.kidcol[data-kid="k2"] [data-toggle="video"]')
    check(k2s['toggles'][tk]['video']['v'] is True and vb.get_attribute('aria-pressed') == 'true' and 'on' in (vb.get_attribute('class') or '') and k2s['points'] == 0, '둘째 영어영상 O → 하이라이트 + check · 포인트 0P', (k2s['toggles'], k2s['points']))
    check('오늘 O' in vb.inner_text() and 'done_good.mp3' in clips_of(page) and '영어영상 오늘 O' in page.inner_text('#toast'), '영어영상 O 표시 · done_good.mp3 · 토스트', vb.inner_text().replace('\n', ' '))
    page.locator('.kidcol[data-kid="k2"] [data-toggle="todo"]').click(); page.wait_for_timeout(250)
    k2s = state_of(page)['kids'][1]
    check(k2s['toggles'][tk]['todo']['v'] is True and k2s['points'] == 0, '둘째 토도원 O · 0P', (k2s['toggles'][tk].get('todo'), k2s['points']))

    # 리로드 보존
    page.reload(wait_until='networkidle'); page.wait_for_timeout(600)
    k1s = state_of(page)['kids'][0]
    k2s = state_of(page)['kids'][1]
    check(k1s['learn'][tk]['ar']['n'] == 4 and k1s['learn'][tk]['calc']['n'] == 5 and k1s['points'] == 29, '리로드 후 AR 4 · 1프로연산 5 · 29P 보존', (k1s['learn'][tk], k1s['points']))
    check('오늘 4개' in page.inner_text('.kidcol[data-kid="k1"] [data-learn="ar"]') and '오늘 5개' in page.inner_text('.kidcol[data-kid="k1"] [data-learn="calc"]'), '리로드 후 버튼 부제 오늘 N개 보존')
    check(page.locator('.kidcol[data-kid="k2"] [data-toggle="video"]').get_attribute('aria-pressed') == 'true' and page.locator('.kidcol[data-kid="k2"] [data-toggle="todo"]').get_attribute('aria-pressed') == 'true', '리로드 후 영어영상·토도원 O 보존')
    # 토글 다시 눌러 취소
    page.locator('.kidcol[data-kid="k2"] [data-toggle="video"]').click(); page.wait_for_timeout(250)
    vb = page.locator('.kidcol[data-kid="k2"] [data-toggle="video"]')
    check(state_of(page)['kids'][1]['toggles'][tk]['video']['v'] is False and vb.get_attribute('aria-pressed') == 'false' and '오늘 X' in vb.inner_text() and state_of(page)['kids'][1]['points'] == 0, '영어영상 다시 누르면 X 취소 · 0P 유지', vb.inner_text().replace('\n', ' '))

    # 성장기록 연결
    page.locator('.kidcol[data-kid="k1"] [data-growth-open]').click(); page.wait_for_timeout(250)
    gt = page.inner_text('#growthBody')
    check(visible(page, '#growthModal') and '오늘 AR' in gt and '4개' in gt and '오늘 1프로연산' in gt and '5개' in gt, '성장기록: 오늘 AR 4개 · 1프로연산 5개 표시', gt[:200].replace('\n', ' '))
    check("AR (" in gt and "1프로연산 (" in gt and "영어영상 (" in gt and "토도원 (" in gt, '주간 성장 리포트에 AR·1프로연산·영어영상·토도원 주간 집계 타일')
    page.click('#growthClose'); page.wait_for_timeout(150)
    page.locator('.kidcol[data-kid="k2"] [data-growth-open]').click(); page.wait_for_timeout(250)
    gt2 = page.inner_text('#growthBody')
    check('오늘 영어영상' in gt2 and '오늘 토도원' in gt2, '둘째 성장기록: 영어영상·토도원 오늘 O/X 표시', gt2[:160].replace('\n', ' '))
    page.click('#growthClose'); page.wait_for_timeout(120)

    # 보상상점 버튼 연결
    page.locator('.kidcol[data-kid="k1"] [data-reward-open]').click(); page.wait_for_timeout(200)
    check(visible(page, '#rewardModal') and '보상 상점' in page.inner_text('#rewardTitle'), '보상상점 버튼 → 보상 상점 모달 정상 연결', page.inner_text('#rewardTitle'))
    page.click('#rewardClose'); page.wait_for_timeout(120)

    # 루틴 타이머(+10P) 정상 동작 회귀
    page.locator('.kidcol[data-kid="k1"] .rt[data-rid="k1r1"] .rt-start').click(); page.wait_for_timeout(150)
    page.locator('.kidcol[data-kid="k1"] .rt[data-rid="k1r1"] .rt-done').click(); page.wait_for_timeout(250)
    k1s = state_of(page)['kids'][0]
    check(k1s['points'] == 39 and page.inner_text('.kidcol[data-kid="k1"] [data-kdone]') == '1/4 완료', '루틴 시작→완료 +10P · 1/4 완료 (기존 기능 유지)', (k1s['points'], page.inner_text('.kidcol[data-kid="k1"] [data-kdone]')))

    # Firebase LWW 병합 호환
    mg = page.evaluate("""() => {
      const st = JSON.parse(localStorage.getItem('fd_state_v1'));
      const a = JSON.parse(JSON.stringify(st)), b = JSON.parse(JSON.stringify(st));
      a.kids[0].learn['2026-12-22'].ar = { n: 1, u: 100 }; b.kids[0].learn['2026-12-22'].ar = { n: 7, u: 200 };
      a.kids[1].toggles['2026-12-22'].video = { v: false, u: 100 }; b.kids[1].toggles['2026-12-22'].video = { v: true, u: 300 };
      a.family.cheer = 'old'; a.family.cheerU = 100; b.family.cheer = 'new'; b.family.cheerU = 200;
      const m = window.FDV14.mergeStates(a, b);
      return { ar: m.kids[0].learn['2026-12-22'].ar.n, calc: m.kids[0].learn['2026-12-22'].calc.n, vid: m.kids[1].toggles['2026-12-22'].video.v, cheer: m.family.cheer };
    }""")
    check(mg['ar'] == 7 and mg['calc'] == 5 and mg['vid'] is True and mg['cheer'] == 'new', 'FD.mergeStates LWW 병합: learn/toggles/cheer 최신 우선', mg)
    ctx.close()

    # ================================================================ 6) 1280×800 · 세로 768×1024 · 모바일 390×844
    print('\n=== 6) 1280×800 · 세로 768×1024 · 모바일 390×844 ===')
    ctx, page = new_page(browser, 1280, 800, datetime.datetime(2026, 12, 22, 15, 29, 0), 'index.html')
    d = dims(page)
    check(d['docH'] == 800 and d['docW'] == 1280, 'index 1280×800: docH=800 · 스크롤 0', d)
    ttl = page.locator('.kidcol[data-kid="k1"] .rt-title').all_inner_texts()
    check(ttl == ['기상 및 세수', '숙제', '저녁 먹기', '독서'], '1280 루틴 제목 잘림 없음', ttl)
    page.screenshot(path=os.path.join(OUT, 'v21_index_3col_1280x800.png'))
    # 1024 루틴 제목
    ctx.close()
    ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 15, 29, 0), 'index.html')
    ttl1024 = page.locator('.kidcol[data-kid="k1"] .rt-title').all_inner_texts()
    check('기상 및 세수' in ttl1024[0] and '저녁 먹기' in ttl1024[2], '1024×678 루틴 제목 잘림 최소 (기상 및 세수 · 저녁 먹기)', ttl1024)
    ctx.close()
    ctx, page = new_page(browser, 768, 1024, datetime.datetime(2026, 12, 22, 15, 29, 0), 'index.html')
    d = dims(page)
    check(d['docW'] == 768, '세로 768×1024: 가로 넘침 0 (docW=768)', d)
    sbox = box(page, '#suppliesPanel'); mbox = box(page, '#momTodayPanel'); b1 = box(page, '.kidcol[data-kid="k1"]'); b2 = box(page, '.kidcol[data-kid="k2"]')
    check(sbox['y'] < mbox['y'] < b1['y'] < b2['y'] and abs(sbox['w'] - b1['w']) < 6, '세로: 복장&준비물 → 엄마 체크리스트 → 첫째 → 둘째 순서로 세로 배치', [(round(b['y']), round(b['w'])) for b in (sbox, mbox, b1, b2)])
    check(visible(page, '.kidcol[data-kid="k1"] .actgrid') and visible(page, '.kidcol[data-kid="k2"] .actgrid'), '세로: 두 아이 액션 그리드 모두 표시')
    page.screenshot(path=os.path.join(OUT, 'v21_index_portrait_768x1024.png'))
    ctx.close()
    ctx, page = new_page(browser, 390, 844, datetime.datetime(2026, 12, 22, 15, 29, 0), 'index.html', device_scale_factor=2, is_mobile=True, has_touch=True)
    d = dims(page)
    check(d['docW'] == 390, '모바일 390×844: 가로 넘침 0', d)
    hboxes = [box(page, '.hd-grid .hbtn:nth-child(%d)' % (i + 1)) for i in range(6)]
    check(abs(hboxes[0]['y'] - hboxes[1]['y']) < 2 and hboxes[3]['y'] > hboxes[0]['y'], '모바일: 헤더 버튼 2×3 유지', [(round(b['x']), round(b['y'])) for b in hboxes])
    actb = box(page, '.kidcol[data-kid="k1"] .actbtn')
    check(actb['h'] >= 44, '모바일: 액션 버튼 터치 높이 44px+', round(actb['h']))
    ctx.close()

    # ================================================================ 7) ipad.html (iOS 9.3.2 ES5)
    print('\n=== 7) ipad.html (iPad 3 · ES5) — 1024×678 ===')
    ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 15, 29, 0), 'ipad.html')
    check(not page.evaluate("() => !!document.getElementById('bootErrorBanner')"), 'ipad.html: 부팅 오류 배너 없음')
    d = dims(page)
    check(d['docH'] == 678 and d['docW'] == 1024, 'ipad.html 1024×678: 스크롤 0·잘림 0 (docH=678)', d)
    check(page.inner_text('#clockDate') == '2026년 12월 22일 화요일' and page.inner_text('#clockHM') == '3:29' and page.inner_text('#clockPeriod') == '오후', 'ipad 헤더 12시간제 시계 1곳', page.inner_text('#clockDate') + ' ' + page.inner_text('#clockHM'))
    check(page.locator('#board .kdial').count() == 0 and page.locator('#board .dial-slice').count() == 0 and page.evaluate("() => document.querySelectorAll('#app svg.ti').length") >= 40, 'ipad: 아이 카드 시계 0개 · 투아이 SVG 아이콘 렌더', page.evaluate("() => document.querySelectorAll('#app svg.ti').length"))
    hb = page.locator('.hd-grid .hbtn')
    check(hb.count() == 6, 'ipad: 헤더 2×3 버튼 6개', [hb.nth(i).inner_text().strip() for i in range(6)])
    check('내일' in page.inner_text('#suppliesPanel [data-sup-daybadge]') and '수 12/23' in page.inner_text('#suppliesPanel [data-sup-daybadge]'), 'ipad: 15:29 → 내일 · 수 12/23 자동 배지', page.inner_text('#suppliesPanel [data-sup-daybadge]'))
    c1 = page.locator('#suppliesPanel .sup-kcard[data-kid="k1"] .sup-cell')
    check(c1.nth(0).inner_text().strip() == '체육복' and c1.nth(1).inner_text().strip() == '줄넘기', 'ipad: 첫째 내일(수) 복장 체육복 · 준비물 줄넘기', c1.nth(0).inner_text().strip())
    kc1 = box(page, '#suppliesPanel .sup-kcard[data-kid="k1"]'); kc2 = box(page, '#suppliesPanel .sup-kcard[data-kid="k2"]')
    check(kc1['x'] < kc2['x'] and abs(kc1['y'] - kc2['y']) < 4, 'ipad: 첫째·둘째 좌우 2칸', (round(kc1['x']), round(kc2['x'])))
    page.screenshot(path=os.path.join(OUT, 'v21_ipad_3col_678.png'))
    t1 = page.locator('.kidcol[data-kid="k1"] .actbtn .act-title').all_inner_texts()
    t2 = page.locator('.kidcol[data-kid="k2"] .actbtn .act-title').all_inner_texts()
    check(t1 == ['한글책 +1', '영어책 +1', 'AR', '1프로연산', '보상상점', '성장기록'] and t2 == ['한글책 +1', '영어책 +1', '영어영상', '토도원', '보상상점', '성장기록'], 'ipad: 액션 3×2 (첫째 AR/1프로연산 · 둘째 영어영상/토도원)', (t1, t2))
    gboxes = [box(page, '.kidcol[data-kid="k1"] .actgrid .actbtn:nth-child(%d)' % (i + 1)) for i in range(6)]
    check(abs(gboxes[0]['y'] - gboxes[1]['y']) < 2 and abs(gboxes[2]['y'] - gboxes[3]['y']) < 2 and gboxes[4]['y'] > gboxes[2]['y'], 'ipad: 액션 버튼 3행 × 2열', [(round(b['x']), round(b['y'])) for b in gboxes])

    # ipad AR 모달
    clear_spy(page)
    page.locator('.kidcol[data-kid="k1"] [data-learn="ar"]').click(); page.wait_for_timeout(250)
    check(visible(page, '#learnModal'), 'ipad: AR 탭 → 입력 모달')
    page.locator('#learnBody [data-learn-quick="2"]').click(); page.wait_for_timeout(120)
    page.screenshot(path=os.path.join(OUT, 'v21_ipad_ar_modal_678.png'))
    page.locator('#learnBody [data-learn-save]').click(); page.wait_for_timeout(350)
    k1s = state_of(page)['kids'][0]
    check(k1s['learn']['2026-12-22']['ar']['n'] == 2 and k1s['points'] == 2 and '오늘 2개' in page.inner_text('.kidcol[data-kid="k1"] [data-learn="ar"]'), 'ipad: AR 2개 → +2P · 오늘 2개', (k1s.get('learn'), k1s['points']))
    check('done_good.mp3' in clips_of(page), 'ipad: AR 저장 → Web Audio done_good.mp3 재생', clips_of(page))
    page.locator('.kidcol[data-kid="k1"] [data-learn="calc"]').click(); page.wait_for_timeout(200)
    page.locator('#learnBody [data-learn-quick="1"]').click(); page.wait_for_timeout(100)
    page.locator('#learnBody [data-learn-save]').click(); page.wait_for_timeout(300)
    k1s = state_of(page)['kids'][0]
    check(k1s['learn']['2026-12-22']['calc']['n'] == 1 and k1s['points'] == 7, 'ipad: 1프로연산 1개 → +5P (누적 7P)', (k1s['learn']['2026-12-22'].get('calc'), k1s['points']))
    # ipad 토글
    page.locator('.kidcol[data-kid="k2"] [data-toggle="todo"]').click(); page.wait_for_timeout(300)
    k2s = state_of(page)['kids'][1]
    check(k2s['toggles']['2026-12-22']['todo']['v'] is True and k2s['points'] == 0 and page.locator('.kidcol[data-kid="k2"] [data-toggle="todo"]').get_attribute('aria-pressed') == 'true', 'ipad: 둘째 토도원 O 토글 · 0P', k2s['toggles']['2026-12-22'].get('todo'))
    # ipad 메모 배너
    page.click('#calloutBar'); page.wait_for_timeout(200)
    page.fill('#cheerInput', '첫째 둘째 오늘도 화이팅!')
    page.locator('#cheerModal [data-cheer-save]').click(); page.wait_for_timeout(250)
    check(page.inner_text('#calloutText') == '첫째 둘째 오늘도 화이팅!' and state_of(page)['family']['cheer'] == '첫째 둘째 오늘도 화이팅!', 'ipad: 메모 배너 편집·저장', page.inner_text('#calloutText'))
    # ipad 화면구성 → 단독 보기
    page.click('#btnLayout'); page.wait_for_timeout(150)
    check(visible(page, '#layoutPop') and page.locator('#layoutPop .lp-item').count() == 3, 'ipad: 화면구성 팝오버 [둘 다|첫째|둘째]')
    page.locator('#layoutPop [data-view="k1"]').click(); page.wait_for_timeout(300)
    check(visible(page, '.kidcol[data-kid="k1"]') and not visible(page, '.kidcol[data-kid="k2"]') and page.evaluate("() => localStorage.getItem('fd_view_mode_v1')") == 'k1', 'ipad: 화면구성 첫째 → 단독 보기 · fd_view_mode_v1=k1')
    d1 = dims(page)
    check(d1['docH'] == 678 and d1['docW'] == 1024, 'ipad 단독 보기 1024×678: 스크롤 0', d1)
    page.screenshot(path=os.path.join(OUT, 'v21_ipad_single_678.png'))
    page.reload(wait_until='networkidle'); page.wait_for_timeout(700)
    check(visible(page, '.kidcol[data-kid="k1"]') and not visible(page, '.kidcol[data-kid="k2"]'), 'ipad: 단독 보기 리로드 유지')
    check(page.inner_text('#calloutText') == '첫째 둘째 오늘도 화이팅!' and state_of(page)['kids'][0]['points'] == 7 and state_of(page)['kids'][1]['toggles']['2026-12-22']['todo']['v'] is True, 'ipad: 리로드 후 메모·포인트·토글 보존')
    page.click('#btnLayout'); page.wait_for_timeout(120)
    page.locator('#layoutPop [data-view="all"]').click(); page.wait_for_timeout(250)
    check(visible(page, '.kidcol[data-kid="k1"]') and visible(page, '.kidcol[data-kid="k2"]'), 'ipad: 둘 다 복귀')
    # ipad 7일 표 모달
    page.locator('#suppliesPanel .sup-head [data-sup-open-table]').click(); page.wait_for_timeout(250)
    check(visible(page, '#supModal') and page.locator('#supModal .sup-row').count() == 6, 'ipad: 7일 표 모달 6줄')
    bt = page.evaluate("() => { const e = document.querySelector('#supModal .sup-row.kid-sep td'); return e ? getComputedStyle(e).borderTopWidth + ' ' + getComputedStyle(e).borderTopColor : ''; }")
    check(bt == '3px rgb(181, 139, 79)', 'ipad: 7일 표 구분선 3px #B58B4F', bt)
    page.screenshot(path=os.path.join(OUT, 'v21_ipad_7day_modal_678.png'))
    page.locator('#supModal [data-sup-close-table]').click(); page.wait_for_timeout(200)
    # ipad 성장기록
    page.locator('.kidcol[data-kid="k1"] [data-growth-open]').click(); page.wait_for_timeout(300)
    gt = page.inner_text('#growthBody')
    check('오늘 AR' in gt and '2개' in gt and '오늘 1프로연산' in gt and '1개' in gt, 'ipad: 성장기록에 오늘 AR 2개 · 1프로연산 1개', gt[:160].replace('\n', ' '))
    page.click('#growthClose'); page.wait_for_timeout(150)
    ctx.close()

    # ipad 세로 768×1024
    ctx, page = new_page(browser, 768, 1024, datetime.datetime(2026, 12, 22, 15, 29, 0), 'ipad.html')
    d = dims(page)
    check(d['docW'] == 768, 'ipad 세로 768×1024: 가로 넘침 0', d)
    sb = box(page, '#suppliesPanel'); mb = box(page, '#momTodayPanel'); kb = box(page, '.kidcol[data-kid="k1"]'); kb2 = box(page, '.kidcol[data-kid="k2"]')
    check(sb['y'] < mb['y'] < kb['y'] < kb2['y'], 'ipad 세로: 복장&준비물 → 엄마 체크리스트 → 첫째 → 둘째 순서', [(round(b['y']), round(b['h'])) for b in (sb, mb, kb, kb2)])
    page.screenshot(path=os.path.join(OUT, 'v21_ipad_portrait_768x1024.png'))
    ctx.close()

    # ipad 오늘 배지 화면 (09:00)
    ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 9, 0, 0), 'ipad.html')
    check('오늘' in page.inner_text('#suppliesPanel [data-sup-daybadge]') and '화 12/22' in page.inner_text('#suppliesPanel [data-sup-daybadge]') and page.get_attribute('#suppliesPanel', 'data-autotom') == '0', 'ipad 09:00 → 오늘 · 화 12/22 자동 배지', page.inner_text('#suppliesPanel [data-sup-daybadge]'))
    page.screenshot(path=os.path.join(OUT, 'v21_ipad_3col_678_today.png'))
    ctx.close()

    browser.close()

app_server.shutdown()

print('\nconsole errors:', len(console_errors), console_errors[:5])
print('page errors:', len(page_errors), page_errors[:5])
check(len(console_errors) == 0 and len(page_errors) == 0, '콘솔 에러 0건 (console.error + pageerror)', str(console_errors[:3]) + str(page_errors[:3]))

passed = sum(1 for r in RESULTS if r[0])
failed = [r for r in RESULTS if not r[0]]
print('\n================ V21 V1.5 RESULT: %d/%d PASS ================' % (passed, len(RESULTS)))
for ok, label, extra in failed:
    print('  FAIL:', label, '→', extra)

with open(os.path.join(OUT, 'v21_features_report.txt'), 'w', encoding='utf-8') as f:
    f.write('우리집 가족 대시보드 V1.5 (sw v21) · 손그림 와이어프레임 개편 검증 (Playwright)\n통과 %d / %d\n\n' % (passed, len(RESULTS)))
    for ok, label, extra in RESULTS:
        f.write(('PASS  ' if ok else 'FAIL  ') + label + (('  → ' + str(extra)) if extra else '') + '\n')
    f.write('\nconsole errors: %d\npage errors: %d\n' % (len(console_errors), len(page_errors)))

import sys
sys.exit(0 if not failed else 1)
