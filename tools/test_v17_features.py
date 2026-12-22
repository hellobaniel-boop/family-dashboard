# -*- coding: utf-8 -*-
"""우리집 가족 대시보드 V1.4.9(v20) · 투아이 아이콘 일괄 교체 · 가로 3컬럼 · 루틴 아래 독서 버튼 · 통합 탭 + 동그리 시계 확대/아날로그 바늘/전자시계 분리 검증
실행:
  LD_LIBRARY_PATH=/workspace/.chromedeps/usr/lib/x86_64-linux-gnu python3 work/family-tablet-dashboard/tools/test_v17_features.py
검증 항목:
  1) 정적 검사: 3컬럼 배치 · kbody/kleft/kright · 독서 버튼(rlist 아래) · 기기별 localStorage 키 · 동적 이름 · sw v20 · 투아이 아이콘 · 아날로그 바늘/전자시계 분리
  2) index 1280×800: 3컬럼 [①+② | ③ | ④] · 보기 토글 3단(기기별 저장) · 단독 2단 · 책 버튼(+1P · 오늘 N권) ·
     토스트 ↩ 취소 1탭 원복 · 성장 리포트(오늘·이번 주 권수 · 기존 집계 유지) · 수동 기록/삭제
  3) iPad 1024×678(실 가시 높이) · 1024×768(ipad.html): 3컬럼 잘림 0 · 7일 표 모달 편집·체크 · ② 엄마 일정(완료·추가·전체보기) ·
     Web Audio BufferSource 로 done_good.mp3 + chime('done')
  4) iPad 세로 768×1024 · 모바일 390×844: [둘 다 | 첫째 | 둘째 | 엄마 | 가족] 통합 탭 한 줄 · 가로 넘침 없음 · 터치 영역 48px+
  5) 다기기 병합(FD.mergeStates): 동시에 누른 책 권수·+1P 정산(중복·유실 없음 · idempotent)
  6) V1.4.8 시계: 3컬럼 1280·1024×678 확대(190/160px) · 단독 260/236px · 중앙 디지털 0 · 순수 아날로그 시침/분침 ·
     전자시계(오전/오후 + H:MM)가 지금 할 일 라벨 바로 위 · 1분 경과 시 시침·분침·숫자 실시간 갱신
"""
import datetime
import functools
import http.server
import json
import os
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
  window.__allVoices = [];
  window.__unlockPlays = [];
  window.__unlockBufs = [];
  window.__decodeOk = 0;
  window.__decodeFail = 0;
  const fakeSynth = {
    speaking: false, pending: false, paused: false, onvoiceschanged: null,
    speak(u) { window.__ttsCalls.push({ type: 'speak', text: u.text }); window.__allVoices.push({ kind: 'tts', text: u.text }); },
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
      AC.prototype.createOscillator = function () {
        const o = orig.call(this);
        window.__oscHz.push(o);
        return o;
      };
    }
    if (AC && AC.prototype && AC.prototype.createBufferSource) {
      const origBS = AC.prototype.createBufferSource;
      AC.prototype.createBufferSource = function () {
        const node = origBS.call(this);
        try {
          const origStart = node.start;
          const origNote = node.noteOn;
          const hooked = function () {
            try {
              const buf = node.buffer;
              if (buf && buf.__fdKey) {
                const file = buf.__fdKey + '.mp3';
                window.__clipPlays.push({ file: file, via: 'webaudio' });
                window.__allVoices.push({ kind: 'clip', file: file });
              } else {
                window.__unlockBufs.push({});
              }
            } catch (e) {}
            return origStart.apply(node, arguments);
          };
          node.start = hooked;
          if (origNote) node.noteOn = function () { return hooked.apply(node, arguments); };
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
      else {
        const file = src.split('/').pop().split('?')[0];
        window.__clipPlays.push({ file: file, via: 'audio' });
        window.__allVoices.push({ kind: 'clip', file: file });
      }
      try { const r = origPlay.apply(this, arguments); if (r && r.catch) r.catch(() => {}); return r; } catch (e) { return undefined; }
    };
  } catch (e) {}
})();
"""


class _StaticHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


socketserver.ThreadingTCPServer.allow_reuse_address = True
app_server = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(_StaticHandler, directory=ROOT))
app_server.daemon_threads = True
APP_PORT = app_server.server_address[1]
threading.Thread(target=app_server.serve_forever, daemon=True).start()
BASE = 'http://127.0.0.1:%d/' % APP_PORT

T0 = datetime.datetime(2026, 12, 22, 15, 29, 20)

console_errors = []
page_errors = []


def attach(page, tag):
    page.on('console', lambda m: console_errors.append((tag, m.text)) if m.type == 'error' else None)
    page.on('pageerror', lambda e: page_errors.append((tag, str(e))))


def spy(page):
    return page.evaluate("""() => ({
      calls: window.__ttsCalls.slice(),
      hz: window.__oscHz.map(o => Math.round(o.frequency.value)),
      clips: window.__clipPlays.slice(),
      decodeOk: window.__decodeOk || 0,
      decodeFail: window.__decodeFail || 0
    })""")


def clear_spy(page):
    page.evaluate("() => { window.__ttsCalls.length = 0; window.__oscHz.length = 0; window.__clipPlays.length = 0; window.__allVoices.length = 0; window.__unlockPlays.length = 0; window.__unlockBufs.length = 0; }")


def wait_decoded(page, n=18, timeout_ms=8000):
    waited = 0
    while waited < timeout_ms:
        ok = page.evaluate("() => (window.__decodeOk || 0)")
        if ok >= n:
            return ok
        page.wait_for_timeout(100)
        waited += 100
    return page.evaluate("() => (window.__decodeOk || 0)")


def new_page(browser, file_name='index.html', w=1280, h=800, mobile=False, init_state=None, no_mom=False):
    kw = dict(viewport={'width': w, 'height': h}, locale='ko-KR', timezone_id='Asia/Seoul')
    if mobile:
        kw['is_mobile'] = True
        kw['has_touch'] = True
    ctx = browser.new_context(**kw)
    ctx.add_init_script(SPY)
    if init_state is not None:
        ctx.add_init_script("try { if (!localStorage.getItem('fd_state_v1')) localStorage.setItem('fd_state_v1', %s); } catch (e) {}" % json.dumps(json.dumps(init_state)))
    elif no_mom:
        ctx.add_init_script("try { if (!localStorage.getItem('fd_state_v1')) localStorage.setItem('fd_state_v1', JSON.stringify({ v: 1, momItems: [] })); } catch (e) {}")
    page = ctx.new_page()
    attach(page, file_name)
    page.clock.install(time=T0)
    # 날씨 API 는 네트워크 없이 고정 응답
    page.route('**/api.open-meteo.com/**', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps({
        'current': {'time': '2026-12-22T15:00', 'temperature_2m': 4.2, 'apparent_temperature': 1.6, 'weather_code': 1, 'relative_humidity_2m': 42},
        'daily': {'temperature_2m_max': [5.8], 'temperature_2m_min': [-3.1], 'weather_code': [1], 'precipitation_probability_max': [10]}
    })))
    page.route('**/api.allorigins.win/**', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps({'contents': json.dumps({})})))
    page.goto(BASE + file_name, wait_until='networkidle')
    page.wait_for_timeout(800)
    return ctx, page


def state_of(page):
    return page.evaluate("() => JSON.parse(localStorage.getItem('fd_state_v1') || '{}')")


def kid_state(page, kid_id='k1'):
    st = state_of(page)
    for k in st.get('kids', []):
        if k.get('id') == kid_id:
            return k
    return None


def active_books(kid, sub=None):
    out = []
    for l in (kid.get('growth') or {}).get('logs', []):
        if l.get('type') == 'reading' and not l.get('deleted') and l.get('books'):
            if sub is None or l.get('subType') == sub:
                out.append(l)
    return out


def vis_kids(page):
    return page.evaluate("""() => Array.prototype.filter.call(document.querySelectorAll('.kidcol'), e => getComputedStyle(e).display !== 'none').map(e => e.getAttribute('data-kid'))""")


CLK_JS = """() => {
  const col = document.querySelector('.kidcol[data-kid="k1"]') || document.querySelector('.kidcol.view-on');
  const kc = col.querySelector('.ktext .kclock');
  const d = new Date();
  const hh = d.getHours() % 12 || 12;
  const mm = ('0' + d.getMinutes()).slice(-2);
  const kt = col.querySelector('[data-dialtime]');
  const kp = col.querySelector('[data-dialperiod]');
  const hour = col.querySelector('.kdial [data-needle]');
  const min = col.querySelector('.kdial [data-mneedle]');
  const hr = col.querySelector('.know-eyebrow').getBoundingClientRect();
  const kr = kc ? kc.getBoundingClientRect() : null;
  const dial = col.querySelector('.kdial').getBoundingClientRect();
  return {
    inKtext: !!(kc && kc.closest('.ktext')),
    aboveEyebrow: !!(kr && kr.bottom <= hr.top + 1),
    period: kp ? kp.textContent : '', time: kt ? kt.textContent : '',
    expectPeriod: d.getHours() < 12 ? '오전' : '오후', expectTime: hh + ':' + mm,
    dialCenterCount: col.querySelectorAll('.kdial .dial-center').length,
    hourHands: col.querySelectorAll('.kdial [data-needle]').length,
    minHands: col.querySelectorAll('.kdial [data-mneedle]').length,
    hourTr: hour ? hour.getAttribute('transform') : '', minTr: min ? min.getAttribute('transform') : '',
    dialW: Math.round(dial.width), dialH: Math.round(dial.height),
    clockFont: kt ? parseFloat(getComputedStyle(kt).fontSize) : 0
  };
}"""


def kpts(page, sel):
    return page.locator(sel + ' .kpoints').inner_text().replace('\n', ' ')


def toast_msg(page):
    loc = page.locator('#toast .toast-msg')
    return loc.first.inner_text() if loc.count() else ''


with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, args=['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'])

    # ================================================================ 1) 정적 검사
    print('\n=== 1) 정적 검사 ===')
    idx = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
    ipad = open(os.path.join(ROOT, 'ipad.html'), encoding='utf-8').read()
    appjs = open(os.path.join(ROOT, 'src', 'app.js'), encoding='utf-8').read()
    ipadjs = open(os.path.join(ROOT, 'src', 'ipad.app.js'), encoding='utf-8').read()
    css = open(os.path.join(ROOT, 'src', 'style.css'), encoding='utf-8').read()
    icss = open(os.path.join(ROOT, 'src', 'ipad.style.css'), encoding='utf-8').read()
    sw = open(os.path.join(ROOT, 'sw.js'), encoding='utf-8').read()
    for label, html in (('index.html', idx), ('ipad.html', ipad)):
        a, b, c, d, e = html.find('id="kidNav"'), html.find('id="viewBar"'), html.find('id="suppliesPanel"'), html.find('id="momTodayPanel"'), html.find('id="board"')
        check(0 < a < b < c < d < e, label + ': 통합 탭(kidNav) → 3컬럼 왼쪽(① 하루일정&준비물 → ② 엄마 일정) → 아이들 보드 배치', '%d < %d < %d < %d < %d' % (a, b, c, d, e))
        check('id="supModal"' in html and 'id="supModalBody"' in html and 'id="stage"' in html and 'id="leftCol"' in html, label + ': 3컬럼 stage·leftCol · 7일 표 모달 마크업', '')
    check("VIEW_KEY = 'fd_view_mode_v1'" in appjs and "VIEW_KEY = 'fd_view_mode_v1'" in ipadjs, '기기별 보기 모드 localStorage 키 fd_view_mode_v1 (index·ipad)', '')
    rvb = appjs[appjs.find('function renderViewBar'):appjs.find('function renderViewBar') + 1900]
    rvb_i = ipadjs[ipadjs.find('function renderViewBar'):ipadjs.find('function renderViewBar') + 1900]
    check('첫째' not in rvb and '둘째' not in rvb and '첫째' not in rvb_i and '둘째' not in rvb_i, '보기 토글 이름은 아이 이름 동적 사용 (하드코딩 첫째/둘째 없음)', '')
    check('bookbtn-ko' in appjs and 'bookbtn-en' in appjs and 'data-book-add' in appjs and 'bookbtn-ko' in ipadjs and 'bookbtn-en' in ipadjs and 'data-book-add' in ipadjs, '한글책/영어책 버튼 마크업 (index·ipad)', '')
    check('한글책 +1권' in appjs and '영어책 +1권' in appjs and '한글책 +1권' in ipadjs and '영어책 +1권' in ipadjs, '버튼 문구 한글책 +1권 / 영어책 +1권', '')
    check("FD.icon('sprout', 15) + ' 독서·영어·놀이</button>" in appjs and "FD.icon('sprout', 15) + ' 독서·영어·놀이</button>" in ipadjs and '🌱 성장 기록' not in appjs and '🌱 성장 기록' not in ipadjs, '성장 기록 → 투아이 새싹 아이콘 + 독서·영어·놀이', '')
    check("const VERSION = 'v20'" in sw, 'sw.js VERSION v20', '')
    for tok in ('.viewbar', '.bookbtn-ko', '.bookbtn-en', '.view-single', '.toast-act', '.growth-books', '.kidnav', '.stage', '.leftcol', '.momtoday', '.supmodal', '.kbody', '.vb-fam'):
        check(tok in css and tok in icss, 'CSS 규칙 존재 ' + tok + ' (index·ipad)', '')
    check('.vbbtn' in icss and '-webkit-flex' in icss and 'display: -webkit-flex; display: flex;' in icss, 'ipad CSS -webkit-flex 동반', '')
    # V1.4.7 독서 버튼은 오늘의 루틴(rlist) 아래 · 보조 액션(kid-actions) 바로 위
    for label, src in (('index', appjs), ('ipad', ipadjs)):
        kb = src.find('function kidCardHTML')
        seg = src[kb:kb + 6500]
        i_rt, i_book, i_act = seg.find('data-rlist'), seg.find('class=\"bookbar\"'), seg.find('class=\"kid-actions\"')
        check(0 < i_rt < i_book < i_act, label + ': 카드 DOM 순서 = 오늘의 루틴 → 📕📘 독서 버튼 → 보조 액션 줄', '%d < %d < %d' % (i_rt, i_book, i_act))
        check('class="kbody"' in seg and 'class="kleft"' in seg and 'class="kright"' in seg, label + ': 카드 kbody/kleft/kright 2단 래퍼', '')
    check('supLandscape' in appjs and 'supLandscape' in ipadjs and 'renderMomToday' in appjs and 'renderMomToday' in ipadjs, '가로 3컬럼(landscape) · ② 엄마 일정 오늘 카드 렌더', '')

    # V1.4.8: 동그리 시계 = 순수 아날로그 바늘 · 전자시계는 지금 할 일 위 kclock
    core = open(os.path.join(ROOT, 'src', 'v14core.js'), encoding='utf-8').read()
    check('dialClockHTML' in core and 'data-mneedle' in core and 'dial-hand-hour' in core and 'dial-hand-min' in core and 'dial-pivot' in core and 'dialCenterHTML' not in core,
          'V1.4.8 코어: 순수 아날로그 시침(data-needle)·분침(data-mneedle)·중심 축 + dialClockHTML (중앙 디지털 제거)', '')
    check('FD.dialClockHTML()' in appjs and 'FD.dialClockHTML()' in ipadjs and 'dialCenterHTML' not in appjs and 'dialCenterHTML' not in ipadjs,
          'index·ipad 카드: 전자시계를 지금 할 일 라벨 위 kclock으로 분리', '')
    check("querySelector('[data-mneedle]')" in appjs and "qs('[data-mneedle]', col)" in ipadjs,
          '매초 tick: 분침(data-mneedle) 각도 갱신 (index·ipad)', '')

    # V1.4.9: 투아이 아이콘 (GIPHY twoaimom 모노라인 + 파스텔 포인트) 인라인 SVG
    check('TI_ICON_BODY' in core and 'function tiIcon(' in core and 'function tiIconFromEmoji(' in core and 'function tiMountIcons(' in core and 'FD.icon = tiIcon' in core and 'FD.iconFromEmoji = tiIconFromEmoji' in core and 'FD.mountIcons = tiMountIcons' in core,
          'V1.4.9 코어: FD.icon / FD.iconFromEmoji / FD.mountIcons (인라인 SVG · ES5)', '')
    check('viewBox=\"0 0 24 24\"' in core and 'stroke=\"#1E3D2E\"' in core and 'aria-hidden=\"true\"' in core and 'vertical-align:middle' in core and 'stroke-linecap=\"round\"' in core,
          '투아이 아이콘 스타일: 24 viewBox · 딥그린 모노라인 #1E3D2E · 둥근 선 끝 · aria-hidden · vertical-align:middle', '')
    check('.ti{' in css and '.ti {' in icss, '투아이 아이콘 CSS .ti (1em 스케일) index·ipad', '')
    check('data-ico=\"baby\"' in idx and 'data-ico=\"gear\"' in idx and 'data-ico=\"baby\"' in ipad and 'data-ico=\"gear\"' in ipad and 'data-ico=\"home\"' in idx and 'data-ico=\"home\"' in ipad,
          '상단 바·탭 정적 아이콘 슬롯(data-ico) index·ipad', '')
    check('FD.mountIcons(document)' in appjs and 'FD.mountIcons(document)' in ipadjs, '부팅 시 정적 아이콘 마운트 FD.mountIcons(document) (index·ipad)', '')
    for tok in ('.kclock', '.kclock-time', '.kclock-period', '.dial-hand'):
        check(tok in css and tok in icss, 'V1.4.8 CSS 규칙 존재 ' + tok + ' (index·ipad)', '')

    # ================================================================ 2) index 1280×800
    print('\n=== 2) index 1280×800: 보기 토글 · 책 버튼 · 성장 리포트 ===')
    ctx, pg = new_page(browser, 'index.html', 1280, 800, no_mom=True)

    # 2-1) 보기 토글 (둘 다) — 가로 3컬럼
    vbtns = pg.locator('#viewBar .vbbtn:visible')
    vtxt = [x.replace('\n', ' ').strip() for x in vbtns.all_inner_texts()]
    check(vbtns.count() == 3 and vtxt[0] == '둘 다' and '첫째' in vtxt[1] and '둘째' in vtxt[2], '보기 토글 3단 [둘 다 | 첫째 | 둘째]', vtxt)
    check(pg.locator('#viewBar').is_visible() and vis_kids(pg) == ['k1', 'k2'] and pg.locator('#board.view-single').count() == 0, '기본(둘 다): 두 아이 카드 나란히', vis_kids(pg))
    geo3 = pg.evaluate("""() => {
      const r = s => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return {l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom), w: Math.round(b.width)}; };
      const rts = [...document.querySelectorAll('.kidcol[data-kid="k1"] .rt')];
      return { left: r('.leftcol'), sup: r('#suppliesPanel'), mom: r('#momTodayPanel'), k1: r('.kidcol[data-kid="k1"]'), k2: r('.kidcol[data-kid="k2"]'),
        lastRt: rts.length ? Math.round(rts[rts.length - 1].getBoundingClientRect().bottom) : 0, book: r('.kidcol[data-kid="k1"] .bookbar'),
        innerH: innerHeight, innerW: innerWidth, docH: document.documentElement.scrollHeight, docW: document.documentElement.scrollWidth };
    }""")
    check(geo3['left']['r'] <= geo3['k1']['l'] and geo3['k1']['r'] <= geo3['k2']['l'], '1280×800 3컬럼: [①+②] | ③ 첫째 | ④ 둘째 가로 배치', geo3['left'])
    check(geo3['sup']['b'] <= geo3['mom']['t'] + 1 and geo3['sup']['t'] == geo3['left']['t'], '왼쪽 컬럼 = ① 하루일정&준비물(위) + ② 엄마 일정(아래)', [geo3['sup'], geo3['mom']])
    check(geo3['book']['t'] >= geo3['lastRt'] - 1, '독서 버튼이 오늘의 루틴 아래쪽에 배치 (1280)', 'rt bottom=%s / bookbar top=%s' % (geo3['lastRt'], geo3['book']['t']))
    check(geo3['docH'] <= geo3['innerH'] + 1 and geo3['k1']['b'] <= geo3['innerH'] + 1 and geo3['book']['b'] <= geo3['innerH'] + 1, '1280×800 한 화면: 3컬럼 카드와 독서 버튼까지 잘림 없음', [geo3['docH'], geo3['k1']['b'], geo3['book']['b']])
    ratio3 = geo3['left']['w'] / geo3['innerW']
    check(0.26 <= ratio3 <= 0.31, '왼쪽 컬럼 폭 약 28~30%', round(ratio3, 3))
    pg.screenshot(path=os.path.join(OUT, 'v20_index_3col_1280x800.png'))
    # V1.4.9 투아이 아이콘 검증 (메인 화면)
    ic = pg.evaluate("""() => {
      const FD = window.FDV14;
      const cnt = s => document.querySelectorAll(s).length;
      const k1 = '.kidcol[data-kid=\"k1\"]', k2 = '.kidcol[data-kid=\"k2\"]';
      const star = FD.icon('star', 16);
      return {
        api: (typeof FD.icon === 'function') && (typeof FD.iconFromEmoji === 'function') && (typeof FD.mountIcons === 'function'),
        apiSvg: star.indexOf('<svg') === 0 && star.indexOf('viewBox=\"0 0 24 24\"') > 0 && star.indexOf('width=\"16\"') > 0 && star.indexOf('height=\"16\"') > 0 && star.indexOf('aria-hidden=\"true\"') > 0 && star.indexOf('vertical-align:middle') > 0,
        map: FD.iconFromEmoji('🐰', 16).indexOf('ti-rabbit') > 0 && FD.iconFromEmoji('🐻', 16).indexOf('ti-bear') > 0 && FD.iconFromEmoji('🦊', 16).indexOf('ti-fox') > 0 && FD.iconFromEmoji('🐥', 16).indexOf('ti-chick') > 0 && FD.iconFromEmoji('⭐', 16).indexOf('ti-star') > 0 && FD.iconFromEmoji('◆', 16) === '◆',
        names: FD.iconNames().length,
        top: cnt('.brand-icon svg.ti-home') === 1 && cnt('.modebtn[data-mode=\"kids\"] svg.ti-baby') === 1 && cnt('.modebtn[data-mode=\"mom\"] svg.ti-mom') === 1 && cnt('#btnNight svg.ti-moon') === 1 && cnt('#btnSettings svg.ti-gear') === 1 && cnt('#btnSound svg.ti-soundOn') === 1 && cnt('#btnFull svg.ti-fullscreen') === 1 && cnt('.callout-ico svg.ti-megaphone') === 1 && cnt('#weatherBox .w-ico svg.ti-partly') === 1,
        view: cnt('#viewBar .vb-lbl svg.ti-eyes') === 1 && cnt('#viewBar .vb-kid .vb-av svg.ti-rabbit') === 1 && cnt('#viewBar .vb-kid .vb-av svg.ti-bear') === 1 && cnt('#viewBar .vb-mom .vb-av svg.ti-mom') === 1 && cnt('#viewBar .vb-fam .vb-av svg.ti-home') === 1,
        sup: cnt('#suppliesPanel .sup-title svg.ti-backpack') === 1 && cnt('#suppliesPanel .sup-open-table svg.ti-calendar') === 1 && cnt('#suppliesPanel .ss-av svg.ti-rabbit') >= 1 && cnt('#suppliesPanel .ss-av svg.ti-bear') >= 1,
        mom: cnt('#momTodayPanel .mt-title svg.ti-mom') === 1 && cnt('#momTodayPanel [data-mom-add] svg.ti-plus') === 1,
        card: cnt(k1 + ' .kavatar svg.ti-rabbit') === 1 && cnt(k2 + ' .kavatar svg.ti-bear') === 1 && cnt(k1 + ' .kpoints svg.ti-star') === 1 && cnt(k1 + ' .kedit svg.ti-pencil') === 1 && cnt(k1 + ' .bookbtn-ko .bb-ico svg.ti-bookKo') === 1 && cnt(k1 + ' .bookbtn-en .bb-ico svg.ti-bookEn') === 1 && cnt(k1 + ' .reward-open svg.ti-gift') === 1 && cnt(k1 + ' .growth-open svg.ti-sprout') === 1 && cnt(k1 + ' .rt-start svg.ti-play') === 4,
        emojiLeft: ((document.getElementById('app').innerText || '').match(/[🐰🐻⭐📕📘🎁🌱👩🏠👀🎒📅🔔✏]/g) || []).length
      };
    }""")
    check(ic['api'] and ic['apiSvg'] and ic['names'] >= 50, 'FD.icon / FD.iconFromEmoji / FD.mountIcons · 인라인 SVG(width·height·viewBox 24·aria-hidden·vertical-align:middle)', ic['names'])
    check(ic['map'], 'FD.iconFromEmoji: 저장된 아바타 문자(🐰🐻🦊🐥⭐) → 투아이 SVG · 모르는 문자는 그대로', '')
    check(ic['top'] and ic['view'] and ic['sup'] and ic['mom'] and ic['card'], '메인 화면 투아이 아이콘: 상단·보기·준비물·엄마 일정·아이 카드(아바타·별·연필·책·보상·성장·시작)', [ic['top'], ic['view'], ic['sup'], ic['mom'], ic['card']])
    check(ic['emojiLeft'] == 0, '메인 화면(#app)에 시스템 이모지 0개 (모두 투아이 아이콘으로 교체)', ic['emojiLeft'])
    check(kid_state(pg, 'k1').get('avatar') == '🐰' and kid_state(pg, 'k2').get('avatar') == '🐻', '저장 데이터(state.kids[].avatar)는 🐰/🐻 문자열 그대로 유지 (렌더링에서만 변환)', [kid_state(pg, 'k1').get('avatar'), kid_state(pg, 'k2').get('avatar')])
    dial_both = pg.evaluate("Math.round(document.querySelector('.kidcol[data-kid=\"k1\"] .kdial').getBoundingClientRect().width)")
    ck_both = pg.evaluate(CLK_JS)
    check(170 <= dial_both <= 210 and ck_both['dialW'] == dial_both and ck_both['dialH'] == dial_both, 'V1.4.8 3컬럼(1280×800): 동그란 시계 확대 (기존 126px → %dpx)' % dial_both, ck_both['dialW'])
    check(ck_both['inKtext'] and ck_both['aboveEyebrow'] and ck_both['period'] == ck_both['expectPeriod'] and ck_both['time'] == ck_both['expectTime'], 'V1.4.8 전자시계(오전/오후 + H:MM)가 지금 할 일 라벨 바로 위에 표시', '%s %s / 기대 %s %s' % (ck_both['period'], ck_both['time'], ck_both['expectPeriod'], ck_both['expectTime']))
    check(ck_both['dialCenterCount'] == 0 and ck_both['hourHands'] == 1 and ck_both['minHands'] == 1, 'V1.4.8 동그리 시계 내부 = 디지털 0 · 시침(data-needle) 1 · 분침(data-mneedle) 1', [ck_both['dialCenterCount'], ck_both['hourHands'], ck_both['minHands']])
    title_both = pg.evaluate("parseFloat(getComputedStyle(document.querySelector('.kidcol[data-kid=\"k1\"] .know-title')).fontSize)")
    rt_both = pg.evaluate("parseFloat(getComputedStyle(document.querySelector('.kidcol[data-kid=\"k1\"] .rt-title')).fontSize)")

    # 책 버튼 (기본 모드)
    k1 = pg.locator('.kidcol[data-kid="k1"]')
    check(k1.locator('.bookbtn-ko').count() == 1 and k1.locator('.bookbtn-en').count() == 1, '각 아이 카드에 📕 한글책 / 📘 영어책 버튼 2개', k1.locator('.bookbar').inner_text().replace('\n', ' '))
    txt_ko = k1.locator('.bookbtn-ko').inner_text().replace('\n', ' ')
    txt_en = k1.locator('.bookbtn-en').inner_text().replace('\n', ' ')
    check('한글책 +1권' in txt_ko and '+1P' in txt_ko and '오늘 0권' in txt_ko, '📕 한글책 +1권 · +1P · 오늘 0권 배지', txt_ko)
    check('영어책 +1권' in txt_en and '+1P' in txt_en and '오늘 0권' in txt_en, '📘 영어책 +1권 · +1P · 오늘 0권 배지', txt_en)
    hb = pg.evaluate("Array.prototype.map.call(document.querySelectorAll('.bookbtn'), e => Math.round(e.getBoundingClientRect().height))")
    check(all(h >= 48 for h in hb), '책 버튼 터치 영역 48px 이상 (둘 다 모드)', hb)

    # 2-2) 첫째 단독 보기 (전체 가로 폭 · 확대 · 기기별 저장)
    pg.locator('#viewBar button[data-view="k1"]').click()
    pg.wait_for_timeout(350)
    check(vis_kids(pg) == ['k1'] and pg.locator('#board.view-single').count() == 1 and pg.get_attribute('#board', 'data-view') == 'k1', '첫째 보기: 첫째 카드만 표시 (view-single)', vis_kids(pg))
    w_card = pg.evaluate("Math.round(document.querySelector('.kidcol.view-on').getBoundingClientRect().width)")
    w_board = pg.evaluate("Math.round(document.getElementById('board').getBoundingClientRect().width)")
    check(w_card >= w_board - 2, '단독 모드: 카드가 보드 전체 가로 폭으로 큼직하게', '%d / %d' % (w_card, w_board))
    gs = pg.evaluate("""() => { const r = s => { const e = document.querySelector(s); const b = e.getBoundingClientRect(); return {l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom)}; }; const rts = [...document.querySelectorAll('.kidcol.view-on .rt')]; return { left: r('.leftcol'), card: r('.kidcol.view-on'), book: r('.kidcol.view-on .bookbar'), lastRt: rts.length ? Math.round(rts[rts.length - 1].getBoundingClientRect().bottom) : 0, innerH: innerHeight, docH: document.documentElement.scrollHeight }; }""")
    check(pg.evaluate("getComputedStyle(document.querySelector('.leftcol')).display") != 'none' and gs['left']['r'] <= gs['card']['l'], '단독 보기: 왼쪽 ①+② 컬럼 유지 + 오른쪽 선택 아이 카드 넓게', gs['left'])
    check(gs['book']['t'] >= gs['lastRt'] - 1 and gs['book']['b'] <= gs['innerH'] + 1 and gs['docH'] <= gs['innerH'] + 1, '단독 보기(1280×800): 루틴 아래 독서 버튼까지 첫 화면에', [gs['lastRt'], gs['book']])
    dial_single = pg.evaluate("Math.round(document.querySelector('.kidcol.view-on .kdial').getBoundingClientRect().width)")
    title_single = pg.evaluate("parseFloat(getComputedStyle(document.querySelector('.kidcol.view-on .know-title')).fontSize)")
    rt_single = pg.evaluate("parseFloat(getComputedStyle(document.querySelector('.kidcol.view-on .rt-title')).fontSize)")
    check(dial_single > dial_both and title_single > title_both and rt_single > rt_both, '단독 모드: 시계·글씨·루틴 확대', 'dial %d→%d / title %s→%s / rt %s→%s' % (dial_both, dial_single, title_both, title_single, rt_both, rt_single))
    ck_single = pg.evaluate(CLK_JS)
    check(240 <= dial_single <= 280 and ck_single['inKtext'] and ck_single['aboveEyebrow'] and ck_single['period'] == ck_single['expectPeriod'] and ck_single['time'] == ck_single['expectTime'], 'V1.4.8 단독 보기(1280×800): 시계 %dpx 확대 · 전자시계는 지금 할 일 위 유지' % dial_single, '%s %s / font %s' % (ck_single['period'], ck_single['time'], ck_single['clockFont']))
    tr_h0, tr_m0, t0_txt = ck_single['hourTr'], ck_single['minTr'], ck_single['time']
    pg.clock.fast_forward(60000); pg.wait_for_timeout(300)
    ck_after = pg.evaluate(CLK_JS)
    check(ck_after['hourTr'] != tr_h0 and ck_after['minTr'] != tr_m0 and ck_after['time'] == ck_after['expectTime'] and ck_after['time'] != t0_txt, 'V1.4.8 1분 경과: 시침·분침 각도 + 전자시계 숫자 모두 실시간 갱신', '%s→%s / %s→%s / %s→%s' % (tr_h0, ck_after['hourTr'], tr_m0, ck_after['minTr'], t0_txt, ck_after['time']))
    hb_s = pg.evaluate("Math.round(document.querySelector('.kidcol.view-on .bookbtn').getBoundingClientRect().height)")
    check(hb_s >= 48 and hb_s > hb[0], '단독 모드: 책 버튼 더 큼직 (48px+)', '%d → %d' % (hb[0], hb_s))
    check(pg.evaluate("localStorage.getItem('fd_view_mode_v1')") == 'k1', '보기 모드 localStorage fd_view_mode_v1 = k1', pg.evaluate("localStorage.getItem('fd_view_mode_v1')"))
    raw = pg.evaluate("localStorage.getItem('fd_state_v1')")
    check('fd_view_mode_v1' not in raw and '"viewMode"' not in raw and 'view-single' not in raw, '보기 모드는 동기화 state(fd_state_v1)에 올리지 않음 (기기 전용)', '')
    pg.screenshot(path=os.path.join(OUT, 'v17_index_single_k1_1280x800.png'))
    pg.reload(wait_until='networkidle'); pg.wait_for_timeout(700)
    check(vis_kids(pg) == ['k1'] and pg.locator('#viewBar button[data-view="k1"].on').count() == 1, '새로고침 후에도 첫째 단독 보기 유지 (기기별 저장)', vis_kids(pg))
    pg.locator('#viewBar button[data-view="all"]').click(); pg.wait_for_timeout(350)
    check(vis_kids(pg) == ['k1', 'k2'] and pg.evaluate("localStorage.getItem('fd_view_mode_v1')") == 'all', '둘 다 로 복귀', vis_kids(pg))
    pg.screenshot(path=os.path.join(OUT, 'v17_index_both_1280x800.png'))

    # 2-3) 책 버튼: 한글책 2권 + 영어책 1권, +1P, 토스트, 소리, 별
    clear_spy(pg)
    pg.locator('.kidcol[data-kid="k1"] .bookbtn-ko').click()
    pg.wait_for_timeout(250)
    msg = toast_msg(pg)
    check(msg == '📕 한글책 오늘 1권째! +1P', '한글책 1권: 토스트 "📕 한글책 오늘 1권째! +1P"', msg)
    check(pg.locator('#toastAct').count() == 1 and '취소' in pg.locator('#toastAct').inner_text() and 'has-action' in (pg.get_attribute('#toast', 'class') or ''), '토스트에 ↩ 취소 버튼 (6초 유지)', pg.locator('#toastAct').inner_text() if pg.locator('#toastAct').count() else '')
    check('1 P' in kpts(pg, '.kidcol[data-kid="k1"]'), '한글책 1권 → 포인트 +1P (⭐ 1 P)', kpts(pg, '.kidcol[data-kid="k1"]'))
    check(pg.locator('.kidcol[data-kid="k1"] [data-book-today="ko"]').inner_text() == '1', '오늘 한글책 배지 0→1권', pg.locator('.kidcol[data-kid="k1"] [data-book-today="ko"]').inner_text())
    s = spy(pg)
    check(s['hz'] == [523, 659, 784, 1047, 1319], '완료 차임벨 chime(done) 4음+하모니', s['hz'])
    check(any(c['file'] == 'done_good.mp3' for c in s['clips']), 'done_good.mp3 클립 재생', s['clips'])
    check(pg.locator('.star-fly').count() >= 1, '별(burst) 효과', pg.locator('.star-fly').count())
    k = kid_state(pg, 'k1')
    logs = (k.get('growth') or {}).get('logs', [])
    bl = active_books(k, 'ko')
    check(len(logs) == 1 and len(bl) == 1, 'growth.logs 에 기록 1건 추가', len(logs))
    l0 = bl[0] if bl else {}
    check(l0.get('type') == 'reading' and l0.get('subType') == 'ko' and l0.get('title') == '한글책 1권' and l0.get('minutes') == 0 and l0.get('books') == 1 and l0.get('date') == '2026-12-22' and bool(l0.get('id')) and bool(l0.get('rewardId')), '로그 필드: type reading · subType ko · title 한글책 1권 · minutes 0 · books 1 · id · rewardId', {kk: l0.get(kk) for kk in ('type', 'subType', 'title', 'minutes', 'books', 'date')})
    hist = (k.get('reward') or {}).get('history', [])
    check(len(hist) >= 1 and hist[-1].get('price') == 1 and hist[-1].get('status') == 'bonus' and hist[-1].get('kind') == 'reading' and hist[-1].get('title') == '한글책 1권', '보상 이력에 +1P 보너스 기록 (reward.history bonus · kind reading)', hist[-1] if hist else None)
    check(k.get('points') == 1 and +k.get('pointsU', 0) > 0, 'kid.points +1 · pointsU 갱신', (k.get('points'), k.get('pointsU')))

    pg.locator('.kidcol[data-kid="k1"] .bookbtn-ko').click(); pg.wait_for_timeout(200)
    msg2 = toast_msg(pg)
    check(msg2 == '📕 한글책 오늘 2권째! +1P' and '2 P' in kpts(pg, '.kidcol[data-kid="k1"]') and pg.locator('.kidcol[data-kid="k1"] [data-book-today="ko"]').inner_text() == '2', '한글책 두 번째: 오늘 2권째! +1P · 배지 2권', msg2)
    pg.locator('.kidcol[data-kid="k1"] .bookbtn-en').click(); pg.wait_for_timeout(200)
    msg3 = toast_msg(pg)
    check(msg3 == '📘 영어책 오늘 1권째! +1P' and '3 P' in kpts(pg, '.kidcol[data-kid="k1"]') and pg.locator('.kidcol[data-kid="k1"] [data-book-today="en"]').inner_text() == '1', '영어책: 오늘 1권째! +1P · 영어책 배지 1권', msg3)
    pg.screenshot(path=os.path.join(OUT, 'v17_index_book_toast_1280x800.png'))

    # 2-4) ↩ 취소 (1탭 원복: 기록 삭제 + 포인트 -1P)
    pg.locator('#toastAct').click()
    pg.wait_for_timeout(300)
    k = kid_state(pg, 'k1')
    check(toast_msg(pg).startswith('↩ 📘 영어책 기록을 취소했어요'), '↩ 취소 토스트 안내', toast_msg(pg))
    check('2 P' in kpts(pg, '.kidcol[data-kid="k1"]') and pg.locator('.kidcol[data-kid="k1"] [data-book-today="en"]').inner_text() == '0', '↩ 취소: 포인트 3→2P · 영어책 배지 1→0권', kpts(pg, '.kidcol[data-kid="k1"]'))
    en_logs = [l for l in k['growth']['logs'] if l.get('subType') == 'en']
    check(len(en_logs) == 1 and en_logs[0].get('deleted') is True and len(active_books(k, 'en')) == 0, '↩ 취소: 기록 삭제(deleted) · 활성 영어책 0권', en_logs[0].get('deleted') if en_logs else None)
    check(len(active_books(k, 'ko')) == 2 and k.get('points') == 2, '다른 기록(한글책 2권)은 그대로 유지', len(active_books(k, 'ko')))
    en_hist = [h for h in k['reward']['history'] if h.get('title') == '영어책 1권']
    check(len(en_hist) == 1 and en_hist[0].get('status') == 'undone', '보상 이력 상태 undone (취소)', en_hist[-1].get('status') if en_hist else None)
    check(pg.locator('#toastAct').count() == 0 and 'has-action' not in (pg.get_attribute('#toast', 'class') or ''), '취소 후 토스트 버튼 정리', '')
    # 두 번 연달아 누른 뒤 ↩ 취소 1번 → 마지막 1건만 원복
    pg.locator('.kidcol[data-kid="k1"] .bookbtn-ko').click(); pg.wait_for_timeout(120)
    pg.locator('.kidcol[data-kid="k1"] .bookbtn-ko').click(); pg.wait_for_timeout(120)
    check(pg.locator('.kidcol[data-kid="k1"] [data-book-today="ko"]').inner_text() == '4' and '4 P' in kpts(pg, '.kidcol[data-kid="k1"]'), '빠르게 두 번 누름 → 오늘 4권 · 4P (2탭 모두 기록)', kpts(pg, '.kidcol[data-kid="k1"]'))
    pg.locator('#toastAct').click(); pg.wait_for_timeout(250)
    k = kid_state(pg, 'k1')
    check(pg.locator('.kidcol[data-kid="k1"] [data-book-today="ko"]').inner_text() == '3' and '3 P' in kpts(pg, '.kidcol[data-kid="k1"]') and len(active_books(k, 'ko')) == 3, '↩ 취소 1탭 → 마지막 1건만 원복 (4→3권 · 4→3P)', len(active_books(k, 'ko')))

    # 2-5) 성장 리포트
    pg.locator('.kidcol[data-kid="k1"] [data-growth-open]').click()
    pg.wait_for_timeout(350)
    check(pg.locator('#growthModal').is_visible() and pg.inner_text('#growthTitle').strip() == '첫째 독서·영어·놀이' and pg.locator('#growthTitle svg.ti-sprout').count() == 1, '새싹 아이콘 + 독서·영어·놀이 버튼 → 성장 리포트 팝업 열림', pg.inner_text('#growthTitle'))
    gb = pg.inner_text('.growth-books').replace('\n', ' ')
    check('오늘 한글책 3권' in gb and '오늘 영어책 0권' in gb and '이번 주 한글책 3권' in gb and '이번 주 영어책 0권' in gb and pg.locator('.growth-books .gb small svg.ti-bookKo').count() == 2 and pg.locator('.growth-books .gb small svg.ti-bookEn').count() == 2, '주간 리포트: 오늘·이번 주 한글책/영어책 권수 한눈에 (+ 투아이 책 아이콘)', gb)
    gs = pg.inner_text('.growth-stats').replace('\n', ' ')
    check(all(x in gs for x in ['루틴 완료', '생활습관·수면', '독서', '영어 노출', '발달놀이']) and '독서 3회' in gs and '0분' in gs, '기존 독서·영어 노출·발달놀이·루틴 집계 유지 (책 버튼 기록도 독서 3회)', gs)
    glogs = pg.locator('.growth-log').all_inner_texts()
    check(len(glogs) == 3 and all('한글책' in x and '1권' in x for x in glogs) and pg.locator('.growth-log b svg.ti-bookKo').count() == 3, '활동 기록 목록에 한글책 아이콘 · 1권 표시', [x.replace('\n', ' ')[:32] for x in glogs])
    pg.screenshot(path=os.path.join(OUT, 'v17_index_growth_1280x800.png'))
    # 수동 활동 기록(기존 기능)
    pg.select_option('#growType', 'english')
    pg.fill('#growNote', '영어 영상')
    pg.fill('#growMinutes', '15')
    pg.locator('[data-growth-action="add"]').click()
    pg.wait_for_timeout(350)
    gs2 = pg.inner_text('.growth-stats').replace('\n', ' ')
    gb2 = pg.inner_text('.growth-books').replace('\n', ' ')
    check('영어 노출 1회' in gs2 and '15분' in gs2 and '오늘 한글책 3권' in gb2 and '오늘 영어책 0권' in gb2, '수동 활동 기록 추가(영어 노출 1회 15분) · 책 권수에는 안 섞임', gs2)
    # 성장 리포트에서 책 기록 삭제 → 포인트 -1P
    pg.once('dialog', lambda d: d.accept())
    pg.locator('.growth-log:has-text("한글책 1권") [data-growth-delete]').first.click()
    pg.wait_for_timeout(350)
    gb3 = pg.inner_text('.growth-books').replace('\n', ' ')
    k = kid_state(pg, 'k1')
    check('오늘 한글책 2권' in gb3 and '이번 주 한글책 2권' in gb3 and len(active_books(k, 'ko')) == 2 and k.get('points') == 2, '리포트에서 책 기록 삭제 → 권수 3→2권 · 포인트 3→2P', gb3)
    # 이전 주
    pg.locator('[data-growth-action="prev"]').click(); pg.wait_for_timeout(250)
    gb4 = pg.inner_text('.growth-books').replace('\n', ' ')
    check('오늘 한글책 2권' in gb4 and '그 주 한글책 0권' in gb4 and '그 주 영어책 0권' in gb4, '이전 주 보기: 그 주 책 권수 0권 (오늘은 그대로 2권)', gb4)
    pg.locator('#growthClose').click(); pg.wait_for_timeout(200)
    check('2 P' in kpts(pg, '.kidcol[data-kid="k1"]'), '보드 포인트에도 2P 반영', kpts(pg, '.kidcol[data-kid="k1"]'))

    # 2-6) 포인트 0원일 때 취소 불가 (FD 단위 검증)
    r_unit = pg.evaluate("""() => {
      const FD = window.FDV14;
      const kid = { id: 'x', points: 0, pointsU: 1, u: 1, growth: { logs: [], praise: {} }, reward: {} };
      FD.bookAdd(kid, 'ko', 1000);
      kid.points = 0; kid.pointsU = 2000;
      const id = kid.growth.logs[0].id;
      const r = FD.bookUndo(kid, id, 3000);
      return { r: r, deleted: !!kid.growth.logs[0].deleted, points: kid.points };
    }""")
    check(r_unit['r'] == -2 and r_unit['deleted'] is False and r_unit['points'] == 0, '포인트를 이미 다 쓴 상태에선 ↩ 취소 거부 (-2 · 기록 유지)', r_unit)
    ctx.close()

    # ================================================================ 2-7) 기기별 저장 (서로 다른 두 기기)
    print('\n=== 2-7) 기기별 보기 모드 저장 (폰A ↔ 폰B 독립) ===')
    ctxA, pa = new_page(browser, 'index.html', 1280, 800, no_mom=True)
    ctxB, pb = new_page(browser, 'index.html', 1280, 800, no_mom=True)
    pa.locator('#viewBar button[data-view="k1"]').click(); pa.wait_for_timeout(250)
    pb.locator('#viewBar button[data-view="k2"]').click(); pb.wait_for_timeout(250)
    pa.reload(wait_until='networkidle'); pa.wait_for_timeout(600)
    pb.reload(wait_until='networkidle'); pb.wait_for_timeout(600)
    check(vis_kids(pa) == ['k1'] and pa.evaluate("localStorage.getItem('fd_view_mode_v1')") == 'k1', 'A 기기: 첫째 단독 보기 유지', vis_kids(pa))
    check(vis_kids(pb) == ['k2'] and pb.evaluate("localStorage.getItem('fd_view_mode_v1')") == 'k2', 'B 기기: 둘째 단독 보기 유지 (서로 영향 없음)', vis_kids(pb))
    ctxA.close(); ctxB.close()

    # ================================================================ 2-8) 아이 이름 동적 (하드코딩 없음)
    print('\n=== 2-8) 보기 토글 이름 동적 반영 ===')
    custom = {'v': 1, 'schemaVersion': 2, 'kids': [
        {'id': 'ka', 'name': '하늘', 'avatar': '🦊', 'color': 'butter', 'points': 0, 'routines': []},
        {'id': 'kb', 'name': '바다', 'avatar': '🐥', 'color': 'mint', 'points': 0, 'routines': []}
    ]}
    ctxN, pn = new_page(browser, 'index.html', 1280, 800, init_state=custom)
    vn = [x.replace('\n', ' ').strip() for x in pn.locator('#viewBar .vbbtn:visible').all_inner_texts()]
    check(len(vn) == 3 and vn[0] == '둘 다' and '하늘' in vn[1] and '바다' in vn[2] and '첫째' not in ' '.join(vn), '아이 이름이 하늘/바다면 토글도 하늘/바다 (동적)', vn)
    pn.locator('#viewBar button[data-view="kb"]').click(); pn.wait_for_timeout(300)
    check(vis_kids(pn) == ['kb'], '바다 보기 → 바다 카드만', vis_kids(pn))
    ctxN.close()

    # ================================================================ 3-1) iPad 1024×678 실 가시 높이 (iPad 3 Safari 주소창 포함)
    print('\n=== 3-1) iPad 1024×678 (ipad.html): 3컬럼 잘림 없음 · 7일 표 모달 · ② 엄마 일정 ===')
    ctxC, pc = new_page(browser, 'ipad.html', 1024, 678)   # 기본 샘플(엄마 일정 4개) 포함
    vbc = [x.replace('\n', ' ').strip() for x in pc.locator('#viewBar .vbbtn:visible').all_inner_texts()]
    check(pc.locator('#viewBar .vbbtn:visible').count() == 3 and vbc[0] == '둘 다' and '첫째' in vbc[1] and '둘째' in vbc[2], 'ipad 678: 보기 토글 [둘 다 | 첫째 | 둘째]', vbc)
    g678 = pc.evaluate("""() => {
      const r = s => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return {l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height)}; };
      const rts = [...document.querySelectorAll('.kidcol[data-kid="k1"] .rt')];
      return { left: r('.leftcol'), sup: r('#suppliesPanel'), mom: r('#momTodayPanel'), k1: r('.kidcol[data-kid="k1"]'), k2: r('.kidcol[data-kid="k2"]'), book: r('.kidcol[data-kid="k1"] .bookbar'), lastRt: rts.length ? Math.round(rts[rts.length - 1].getBoundingClientRect().bottom) : 0, topbar: r('.topbar'), callout: r('.callout'), kidnav: r('.kidnav'), innerH: innerHeight, innerW: innerWidth, docH: document.documentElement.scrollHeight, docW: document.documentElement.scrollWidth };
    }""")
    check(g678['docH'] <= g678['innerH'] + 1 and g678['docW'] <= g678['innerW'] + 1, 'ipad 1024×678: 스크롤 없이 한 화면 (문서 넘침 0)', [g678['docH'], g678['docW']])
    check(g678['left']['r'] <= g678['k1']['l'] and g678['k1']['r'] <= g678['k2']['l'], 'ipad 678 3컬럼: [①+②] | ③ 첫째 | ④ 둘째 가로 배치', [g678['left']['r'], g678['k1']['l'], g678['k2']['l']])
    check(g678['sup']['b'] <= g678['mom']['t'] + 1 and g678['mom']['b'] <= g678['innerH'] + 1, 'ipad 678: ① 하루일정&준비물(위) + ② 엄마 일정(아래) 모두 화면 안', [g678['sup'], g678['mom']])
    check(g678['k1']['b'] <= g678['innerH'] + 1 and g678['k2']['b'] <= g678['innerH'] + 1, 'ipad 678: 두 아이 카드 풀하이트 · 화면 안', [g678['k1']['b'], g678['k2']['b']])
    check(g678['book']['t'] >= g678['lastRt'] - 1 and g678['book']['b'] <= g678['innerH'] + 1, 'ipad 678: 독서 버튼이 오늘의 루틴 아래 · 잘림 없이 첫 화면에', [g678['lastRt'], g678['book']])
    check(pc.locator('#kidTabs').is_hidden() and pc.locator('.familybar').is_hidden(), 'ipad 가로: 중복 아이 탭·하단 가족바 숨김', '')
    # ② 엄마 일정 오늘 카드
    check(pc.locator('#momTodayPanel').is_visible() and pc.locator('#momTodayPanel .mt-row').count() == 4, '② 엄마 일정: 오늘 일정 4개 리스트', pc.locator('#momTodayPanel .mt-row').count())
    mt_txt = pc.inner_text('#momTodayPanel').replace('\n', ' ')
    check('하원 시간' in mt_txt and '추가' in mt_txt and '전체 보기' in mt_txt and pc.locator('#momTodayPanel [data-mom-add] svg.ti-plus').count() == 1, '② 엄마 일정: 오늘 목록 + [＋ 추가] + [전체 보기] (플러스 아이콘)', mt_txt[:90])
    check(pc.locator('.modebtn[data-mode=\"kids\"] svg.ti-baby').count() == 1 and pc.locator('.modebtn[data-mode=\"mom\"] svg.ti-mom').count() == 1 and pc.locator('#btnNight svg.ti-moon').count() == 1 and pc.locator('#btnSettings svg.ti-gear').count() == 1 and pc.locator('#btnSound svg.ti-soundOn').count() == 1 and pc.locator('#suppliesPanel .sup-title svg.ti-backpack').count() == 1 and pc.locator('#suppliesPanel [data-sup-open-table] svg.ti-calendar').count() == 1 and pc.locator('.kidcol[data-kid=\"k1\"] .kavatar svg.ti-rabbit').count() == 1 and pc.locator('.kidcol[data-kid=\"k2\"] .kavatar svg.ti-bear').count() == 1 and pc.locator('.kidcol[data-kid=\"k1\"] .bookbtn-ko svg.ti-bookKo').count() == 1 and pc.locator('.kidcol[data-kid=\"k1\"] .bookbtn-en svg.ti-bookEn').count() == 1 and pc.locator('#momTodayPanel .mt-title svg.ti-mom').count() == 1 and pc.locator('#momTodayPanel .mt-edit svg.ti-pencil').count() == 4 and pc.locator('#momTodayPanel .mt-note svg.ti-bell').count() == 4, 'ipad 678: 투아이 아이콘 (상단·탭·준비물·아바타·책·엄마 일정·연필·종) 렌더', pc.locator('#momTodayPanel .mt-edit svg.ti-pencil').count())
    check(((pc.evaluate("document.getElementById('app').innerText")) or '').count('🐰') == 0 and ((pc.evaluate("document.getElementById('app').innerText")) or '').count('🎒') == 0, 'ipad 678: 메인 화면 시스템 이모지 0개', '')
    pc.locator('#momTodayPanel .mt-done').first.click(); pc.wait_for_timeout(300)
    check('1/4' in pc.inner_text('#momTodaySum'), '② 엄마 일정: 완료 버튼 → 오늘 완료 1/4', pc.inner_text('#momTodaySum'))
    pc.locator('#momTodayPanel [data-mom-add]').click(); pc.wait_for_timeout(300)
    check(pc.locator('#momEditModal').is_visible(), '② [+ 추가] → 기존 엄마 일정 추가 모달', '')
    pc.locator('[data-mom-edit-cancel]').click(); pc.wait_for_timeout(200)
    pc.locator('[data-mt-all]').click(); pc.wait_for_timeout(350)
    check(pc.evaluate("document.getElementById('app').classList.contains('mom-active')") and pc.locator('#momPanel').is_visible(), '② [전체 보기] → 기존 엄마 일정 화면', '')
    pc.locator('.modebtn[data-mode="kids"]').click(); pc.wait_for_timeout(350)
    check(vis_kids(pc) == ['k1', 'k2'], '엄마 일정 → 아이들 보드 복귀', vis_kids(pc))
    # ① 하루일정&준비물: [📅 7일 표] 모달 열기 · 편집 · 체크 · 닫기
    check(pc.locator('#suppliesPanel .sup-table').count() == 0 and pc.locator('[data-sup-open-table]').count() == 1, '① 가로: 인라인 7일 표 대신 [📅 7일 표] 버튼', '')
    ck678 = pc.evaluate(CLK_JS)
    check(150 <= ck678['dialW'] <= 168 and ck678['dialW'] == ck678['dialH'], 'V1.4.8 ipad 1024×678 3컬럼: 동그란 시계 확대 (기존 112px → %dpx)' % ck678['dialW'], ck678['dialW'])
    check(ck678['inKtext'] and ck678['aboveEyebrow'] and ck678['period'] == ck678['expectPeriod'] and ck678['time'] == ck678['expectTime'], 'V1.4.8 ipad 678: 전자시계가 지금 할 일 라벨 바로 위 (오전/오후 + H:MM)', '%s %s / 기대 %s %s' % (ck678['period'], ck678['time'], ck678['expectPeriod'], ck678['expectTime']))
    check(ck678['dialCenterCount'] == 0 and ck678['hourHands'] == 1 and ck678['minHands'] == 1, 'V1.4.8 ipad 678: 시계 중앙 디지털 0 · 시침/분침 바늘만', [ck678['dialCenterCount'], ck678['hourHands'], ck678['minHands']])
    pc.screenshot(path=os.path.join(OUT, 'v20_ipad_3col_678.png'))
    pc.locator('[data-sup-open-table]').click(); pc.wait_for_timeout(300)
    check(pc.locator('#supModal').is_visible() and pc.locator('#supModal .sup-row').count() == 6 and pc.locator('#supModal .sup-cell').count() == 42, '📅 7일 표 모달: 6줄 · 42칸 전체 표', pc.locator('#supModal .sup-row').count())
    c678 = pc.locator('#supModal .sup-cell[data-kid="k1"][data-day="mon"]').first
    c678.click(); pc.wait_for_timeout(180)
    pc.keyboard.type('체육복'); pc.keyboard.press('Enter'); pc.wait_for_timeout(280)
    st678 = state_of(pc)
    check(st678['supplies']['k1'][0]['mon'] == '체육복' and '체육복' in pc.locator('#supModal .sup-cell[data-kid="k1"][data-day="mon"]').first.inner_text(), '모달 안에서 7일 표 칸 편집 → 저장·반영', st678['supplies']['k1'][0]['mon'])
    chk678 = pc.locator('#supModal .sup-cell[data-kid="k1"][data-day="mon"] [data-sup-chk]').first
    chk678.click(); pc.wait_for_timeout(280)
    check(pc.locator('#supModal').is_visible() and pc.evaluate("document.querySelector('#supModal .sup-cell[data-kid=\"k1\"][data-day=\"mon\"]').getAttribute('data-checked')") == '1', '모달 안에서 완료 체크 → 모달 유지·체크 반영', '')
    pc.screenshot(path=os.path.join(OUT, 'v20_ipad_7day_modal_678.png'))
    check(pc.locator('#supModalTitle svg.ti-backpack').count() == 1 and '하루일정&준비물 · 7일 표' in pc.inner_text('#supModalTitle'), '7일 표 모달 제목: 책가방 아이콘 + 하루일정&준비물 · 7일 표', pc.inner_text('#supModalTitle'))
    pc.locator('[data-sup-close-table]').click(); pc.wait_for_timeout(220)
    check(pc.locator('#supModal').is_hidden(), '📅 7일 표 모달 닫기', '')
    # 단독 보기 1024×678
    pc.locator('#viewBar button[data-view="k1"]').click(); pc.wait_for_timeout(350)
    s678 = pc.evaluate("""() => {
      const r = s => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return {l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom), w: Math.round(b.width)}; };
      const rts = [...document.querySelectorAll('.kidcol.view-on .rt')];
      return { left: r('.leftcol'), card: r('.kidcol.view-on'), dial: r('.kidcol.view-on .kdial'), ktext: r('.kidcol.view-on .ktext'), right: r('.kidcol.view-on .kright'), book: r('.kidcol.view-on .bookbar'), lastRt: rts.length ? Math.round(rts[rts.length - 1].getBoundingClientRect().bottom) : 0, innerH: innerHeight, docH: document.documentElement.scrollHeight };
    }""")
    check(vis_kids(pc) == ['k1'] and s678['left']['r'] <= s678['card']['l'] and pc.locator('#momTodayPanel').is_visible(), 'ipad 678 단독: 왼쪽 ①+② 컬럼 유지 + 오른쪽 첫째 카드', [s678['left'], s678['card']])
    check(s678['ktext']['r'] <= s678['right']['l'] + 1, 'ipad 678 단독: 카드 좌우 2단 — 왼쪽 시계+지금 할 일 / 오른쪽 루틴+독서 버튼', [s678['ktext']['r'], s678['right']['l']])
    check(s678['book']['t'] >= s678['lastRt'] - 1 and s678['book']['b'] <= s678['innerH'] + 1 and s678['docH'] <= s678['innerH'] + 1, 'ipad 678 단독: 시계·지금 할 일·루틴·독서 버튼 모두 잘림 없이 첫 화면에', [s678['lastRt'], s678['book'], s678['docH']])
    pc.screenshot(path=os.path.join(OUT, 'v20_ipad_single_678.png'))
    ck678s = pc.evaluate(CLK_JS)
    check(220 <= ck678s['dialW'] <= 250 and ck678s['inKtext'] and ck678s['aboveEyebrow'] and ck678s['time'] == ck678s['expectTime'] and ck678s['period'] == ck678s['expectPeriod'], 'V1.4.8 ipad 678 단독: 시계 %dpx 확대 · 전자시계는 지금 할 일 위' % ck678s['dialW'], '%s %s' % (ck678s['period'], ck678s['time']))
    tr_h0, tr_m0, t0_txt = ck678s['hourTr'], ck678s['minTr'], ck678s['time']
    pc.clock.fast_forward(60000); pc.wait_for_timeout(300)
    ck678a = pc.evaluate(CLK_JS)
    check(ck678a['hourTr'] != tr_h0 and ck678a['minTr'] != tr_m0 and ck678a['time'] == ck678a['expectTime'] and ck678a['time'] != t0_txt, 'V1.4.8 ipad 678: 1분 경과 시 시침·분침·전자시계 실시간 갱신', '%s→%s / %s→%s / %s→%s' % (tr_h0, ck678a['hourTr'], tr_m0, ck678a['minTr'], t0_txt, ck678a['time']))
    ang_ok = pc.evaluate("""() => { const col = document.querySelector('.kidcol.view-on'); const d = new Date(); const ang = e => { const m = /rotate\\(([-0-9.]+)/.exec(e.getAttribute('transform') || ''); return m ? parseFloat(m[1]) : NaN; }; const diff = (a, b) => { let x = Math.abs(a - b) % 360; return x > 180 ? 360 - x : x; }; const h = ang(col.querySelector('.kdial [data-needle]')); const mi = ang(col.querySelector('.kdial [data-mneedle]')); const eh = (((d.getHours() % 12) * 60 + d.getMinutes() + d.getSeconds() / 60) * 0.5) % 360; const em = ((d.getMinutes() + d.getSeconds() / 60) * 6) % 360; return { h: h, mi: mi, eh: Math.round(eh * 100) / 100, em: Math.round(em * 100) / 100, dh: Math.round(diff(h, eh) * 100) / 100, dm: Math.round(diff(mi, em) * 100) / 100 }; }""")
    check(ang_ok['dh'] <= 2 and ang_ok['dm'] <= 2, 'V1.4.8 바늘 각도가 실제 시각과 일치 (시침 0.5°/분 · 분침 6°/분, 오차 2° 이내)', ang_ok)
    pc.locator('#viewBar button[data-view="all"]').click(); pc.wait_for_timeout(300)
    ctxC.close()

    # ================================================================ 3) iPad 1024×768 (ipad.html)
    print('\n=== 3) iPad 1024×768 (ipad.html): 보기 토글 · 책 버튼 · Web Audio ===')
    ctxI, pi = new_page(browser, 'ipad.html', 1024, 768, no_mom=True)
    vbi = [x.replace('\n', ' ').strip() for x in pi.locator('#viewBar .vbbtn:visible').all_inner_texts()]
    check(pi.locator('#viewBar .vbbtn:visible').count() == 3 and vbi[0] == '둘 다' and '첫째' in vbi[1] and '둘째' in vbi[2], 'ipad: 보기 토글 3단 [둘 다 | 첫째 | 둘째]', vbi)
    check(vis_kids(pi) == ['k1', 'k2'], 'ipad 기본(둘 다): 두 카드 나란히', vis_kids(pi))
    dial_b = pi.evaluate("Math.round(document.querySelector('.kidcol[data-kid=\"k1\"] .kdial').getBoundingClientRect().width)")
    hbi = pi.evaluate("Array.prototype.map.call(document.querySelectorAll('.bookbtn'), e => Math.round(e.getBoundingClientRect().height))")
    check(len(hbi) == 4 and all(h >= 48 for h in hbi), 'ipad: 책 버튼 4개 · 터치 영역 48px 이상', hbi)
    check('한글책 +1권' in pi.locator('.kidcol[data-kid="k1"] .bookbtn-ko').inner_text().replace('\n', ' ') and '+1P' in pi.locator('.kidcol[data-kid="k1"] .bookbtn-ko').inner_text().replace('\n', ' '), 'ipad: 📕 한글책 +1권 (+1P · 오늘 N권)', pi.locator('.kidcol[data-kid="k1"] .bookbtn-ko').inner_text().replace('\n', ' '))
    pi.screenshot(path=os.path.join(OUT, 'v17_ipad_both_1024x768.png'))

    pi.locator('#viewBar button[data-view="k2"]').click(); pi.wait_for_timeout(350)
    check(vis_kids(pi) == ['k2'] and pi.locator('#board.view-single').count() == 1, 'ipad: 둘째 단독 보기', vis_kids(pi))
    wc = pi.evaluate("Math.round(document.querySelector('.kidcol.view-on').getBoundingClientRect().width)")
    wb = pi.evaluate("Math.round(document.getElementById('board').getBoundingClientRect().width)")
    dial_s = pi.evaluate("Math.round(document.querySelector('.kidcol.view-on .kdial').getBoundingClientRect().width)")
    hbs = pi.evaluate("Math.round(document.querySelector('.kidcol.view-on .bookbtn').getBoundingClientRect().height)")
    check(wc >= wb - 2 and dial_s > dial_b and hbs >= 48, 'ipad 단독: 전체 가로 폭 · 시계 확대 · 버튼 확대', 'card %d/%d · dial %d→%d · btn %d→%d' % (wc, wb, dial_b, dial_s, hbi[0], hbs))
    bb = pi.evaluate("Math.round(document.querySelector('.kidcol.view-on .bookbar').getBoundingClientRect().bottom)")
    check(bb <= 768, 'ipad 단독 1024×768 첫 화면에 책 버튼까지 보임', bb)
    check(pi.evaluate("localStorage.getItem('fd_view_mode_v1')") == 'k2', 'ipad: 보기 모드 localStorage 저장 (k2)', pi.evaluate("localStorage.getItem('fd_view_mode_v1')"))
    pi.screenshot(path=os.path.join(OUT, 'v17_ipad_single_k2_1024x768.png'))

    # Web Audio: 첫 터치 unlock → 디코딩 완료 후 책 버튼
    pi.click('#clockDate'); wait_decoded(pi, 18)
    clear_spy(pi)
    pi.locator('.kidcol.view-on .bookbtn-ko').click(); pi.wait_for_timeout(300)
    msg = toast_msg(pi)
    check(msg == '📕 한글책 오늘 1권째! +1P', 'ipad: 한글책 1권 토스트', msg)
    pi.screenshot(path=os.path.join(OUT, 'v17_ipad_book_toast_1024x768.png'))
    check('1 P' in kpts(pi, '.kidcol.view-on') and pi.locator('.kidcol.view-on [data-book-today="ko"]').inner_text() == '1', 'ipad: +1P · 오늘 한글책 1권 배지', kpts(pi, '.kidcol.view-on'))
    si = spy(pi)
    check(si['hz'] == [523, 659, 784, 1047, 1319], 'ipad: Web Audio chime(done) 4음+하모니', si['hz'])
    check(any(c['file'] == 'done_good.mp3' and c['via'] == 'webaudio' for c in si['clips']), 'ipad: done_good.mp3 를 Web Audio BufferSource 로 재생', si['clips'])
    check(pi.locator('#toastAct').count() == 1 and pi.locator('.star-fly').count() >= 1, 'ipad: ↩ 취소 버튼 + 별 효과', '')
    ki = kid_state(pi, 'k2')
    check(len(active_books(ki, 'ko')) == 1 and ki.get('points') == 1, 'ipad: growth.logs 기록 + points 1', (len(active_books(ki, 'ko')), ki.get('points')))
    pi.locator('.kidcol.view-on .bookbtn-en').click(); pi.wait_for_timeout(200)
    check(toast_msg(pi) == '📘 영어책 오늘 1권째! +1P' and '2 P' in kpts(pi, '.kidcol.view-on'), 'ipad: 영어책 1권 → 2P', toast_msg(pi))
    pi.locator('#toastAct').click(); pi.wait_for_timeout(300)
    ki = kid_state(pi, 'k2')
    check('1 P' in kpts(pi, '.kidcol.view-on') and pi.locator('.kidcol.view-on [data-book-today="en"]').inner_text() == '0' and len(active_books(ki, 'en')) == 0 and len(active_books(ki, 'ko')) == 1, 'ipad: ↩ 취소 → 영어책 원복 · 한글책 1권 유지 (1P)', kpts(pi, '.kidcol.view-on'))
    pi.reload(wait_until='networkidle'); pi.wait_for_timeout(700)
    check(vis_kids(pi) == ['k2'] and pi.locator('.kidcol.view-on [data-book-today="ko"]').inner_text() == '1' and '1 P' in kpts(pi, '.kidcol.view-on'), 'ipad 새로고침 후: 단독 보기 k2 · 한글책 1권 · 1P 유지', vis_kids(pi))
    pi.locator('.kidcol.view-on [data-growth-open]').click(); pi.wait_for_timeout(350)
    gbi = pi.inner_text('.growth-books').replace('\n', ' ')
    check(pi.inner_text('#growthTitle').strip() == '둘째 독서·영어·놀이' and pi.locator('#growthTitle svg.ti-sprout').count() == 1 and '오늘 한글책 1권' in gbi and '오늘 영어책 0권' in gbi and '이번 주 한글책 1권' in gbi, 'ipad: 성장 리포트에 한글책/영어책 권수', gbi)
    pi.screenshot(path=os.path.join(OUT, 'v17_ipad_growth_1024x768.png'))
    pi.locator('#growthClose').click(); pi.wait_for_timeout(200)
    pi.locator('#viewBar button[data-view="all"]').click(); pi.wait_for_timeout(300)
    check(vis_kids(pi) == ['k1', 'k2'], 'ipad: 둘 다 로 복귀', vis_kids(pi))
    ctxI.close()

    # ================================================================ 3-2) iPad 세로 768×1024
    print('\n=== 3-2) iPad 세로 768×1024: 통합 탭 한 줄 ===')
    ctxIP, pip = new_page(browser, 'ipad.html', 768, 1024, no_mom=True)
    check(pip.locator('#viewBar').is_visible() and pip.locator('#kidTabs').is_hidden(), 'ipad 세로: 중복 아이 탭(#kidTabs) 숨김 · 통합 탭(#viewBar)만 표시', '')
    vbp = [x.replace('\n', ' ').strip() for x in pip.locator('#viewBar .vbbtn').all_inner_texts()]
    check(len(vbp) == 5 and vbp[0] == '둘 다' and any('첫째' in x for x in vbp) and any('둘째' in x for x in vbp) and any('엄마' in x for x in vbp) and any('가족' in x for x in vbp), 'ipad 세로 통합 탭: [둘 다 | 첫째 | 둘째 | 엄마 | 가족]', vbp)
    ptops = pip.evaluate("Array.prototype.map.call(document.querySelectorAll('#viewBar .vbbtn'), e => Math.round(e.getBoundingClientRect().top))")
    check(max(ptops) - min(ptops) <= 2, 'ipad 세로: 통합 탭 5개가 한 줄에', ptops)
    check(vis_kids(pip) == ['k1', 'k2'], 'ipad 세로 기본(둘 다): 두 카드 표시', vis_kids(pip))
    pip.locator('#viewBar button[data-view="k2"]').click(); pip.wait_for_timeout(350)
    check(vis_kids(pip) == ['k2'] and pip.evaluate("localStorage.getItem('fd_view_mode_v1')") == 'k2', 'ipad 세로: 둘째 탭 → 둘째만 크게 (기기 저장 k2)', vis_kids(pip))
    check(pip.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'ipad 세로 768: 가로 넘침 없음', pip.evaluate('document.documentElement.scrollWidth'))
    pip.screenshot(path=os.path.join(OUT, 'v20_ipad_portrait_768x1024.png'))
    pip.locator('#viewBar button[data-view="family"]').click(); pip.wait_for_timeout(300)
    check(pip.locator('#familyPanel').is_visible() and pip.locator('#viewBar').is_visible(), 'ipad 세로: 가족 탭 → 가족 패널 · 통합 탭 유지(복귀 가능)', '')
    pip.locator('#viewBar button[data-view="all"]').click(); pip.wait_for_timeout(300)
    check(vis_kids(pip) == ['k1', 'k2'], 'ipad 세로: 둘 다 → 두 카드 복귀', vis_kids(pip))
    ctxIP.close()

    # ================================================================ 4) 모바일 390×844 (index)
    print('\n=== 4) 모바일 390×844: 통합 탭 한 줄 + 보기 ===')
    ctxM, pm = new_page(browser, 'index.html', 390, 844, mobile=True, no_mom=True)
    vbm = [x.replace('\n', ' ').strip() for x in pm.locator('#viewBar .vbbtn').all_inner_texts()]
    check(pm.locator('#viewBar').is_visible() and pm.locator('#kidTabs').is_hidden() and len(vbm) == 5 and any('엄마' in x for x in vbm) and any('가족' in x for x in vbm), '모바일: 중복 탭 대신 통합 탭 한 줄 [둘 다 | 첫째 | 둘째 | 엄마 | 가족]', vbm)
    mtops = pm.evaluate("Array.prototype.map.call(document.querySelectorAll('#viewBar .vbbtn'), e => Math.round(e.getBoundingClientRect().top))")
    check(max(mtops) - min(mtops) <= 2, '모바일: 통합 탭 5개가 한 줄에', mtops)
    check(vis_kids(pm) == ['k1', 'k2'] and pm.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), '모바일 기본(둘 다): 두 아이 나란히 · 가로 넘침 없음', vis_kids(pm))
    hbm = pm.evaluate("Array.prototype.map.call(document.querySelectorAll('.bookbtn'), e => Math.round(e.getBoundingClientRect().height))")
    check(len(hbm) == 4 and all(h >= 48 for h in hbm), '모바일 2컬럼: 책 버튼 48px 이상', hbm)
    pm.screenshot(path=os.path.join(OUT, 'v17_mobile_both_390x844.png'))
    pm.locator('#viewBar button[data-view="k2"]').click(); pm.wait_for_timeout(400)
    check(vis_kids(pm) == ['k2'] and pm.evaluate("localStorage.getItem('fd_view_mode_v1')") == 'k2' and pm.locator('.kidcol.view-on .kdial').bounding_box()['width'] >= 180, '모바일: 둘째 탭 → 둘째만 전체 폭으로 크게', vis_kids(pm))
    check(pm.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), '모바일 단독 보기: 가로 넘침 없음', pm.evaluate('document.documentElement.scrollWidth'))
    hbm2 = pm.evaluate("Math.round(document.querySelector('.kidcol.view-on .bookbtn').getBoundingClientRect().height)")
    check(hbm2 >= 48, '모바일 단독 보기: 책 버튼 48px 이상', hbm2)
    pm.screenshot(path=os.path.join(OUT, 'v17_mobile_single_k2_390x844.png'))
    # 모바일에서도 책 버튼 탭 → +1P · ↩ 취소
    pm.locator('.kidcol.view-on .bookbtn-ko').click(); pm.wait_for_timeout(300)
    check(toast_msg(pm) == '📕 한글책 오늘 1권째! +1P' and '1 P' in kpts(pm, '.kidcol.view-on'), '모바일: 책 버튼 탭 → +1P 토스트', toast_msg(pm))
    pm.locator('#toastAct').click(); pm.wait_for_timeout(250)
    check('0 P' in kpts(pm, '.kidcol.view-on'), '모바일: ↩ 취소 → 0P 원복', kpts(pm, '.kidcol.view-on'))
    pm.locator('#viewBar button[data-view="all"]').click(); pm.wait_for_timeout(300)
    check(vis_kids(pm) == ['k1', 'k2'], '모바일: 둘 다 → 2컬럼 복귀', vis_kids(pm))
    pm.locator('#viewBar button[data-view="mom"]').click(); pm.wait_for_timeout(350)
    check(pm.locator('#momPanel').is_visible() and pm.locator('#viewBar').is_visible(), '모바일: 엄마 탭 → 엄마 일정 · 통합 탭 유지(복귀 가능)', '')
    pm.locator('#viewBar button[data-view="all"]').click(); pm.wait_for_timeout(350)
    check(vis_kids(pm) == ['k1', 'k2'], '모바일: 엄마 화면 → 통합 탭 [둘 다]로 복귀', vis_kids(pm))
    pm.locator('#viewBar button[data-view="family"]').click(); pm.wait_for_timeout(350)
    check(pm.locator('#familyPanel').is_visible() and pm.locator('#viewBar').is_visible(), '모바일: 가족 탭 → 가족 패널 · 통합 탭 유지(복귀 가능)', '')
    pm.locator('#viewBar button[data-view="k1"]').click(); pm.wait_for_timeout(350)
    check(vis_kids(pm) == ['k1'] and pm.locator('#familyPanel').is_hidden(), '모바일: 가족 화면 → 첫째 탭 복귀 → 첫째만 크게', vis_kids(pm))
    ctxM.close()

    # ================================================================ 5) 다기기 병합 정산 (FD.mergeStates)
    print('\n=== 5) 다기기 병합: 책 +1P 중복·유실 없음 ===')
    ctxU, pu = new_page(browser, 'index.html', 1280, 800, no_mom=True)
    merge_res = pu.evaluate("""() => {
      const FD = window.FDV14;
      const mk = () => ({ id: 'k1', name: '아이', points: 0, pointsU: 0, u: 0, growth: { logs: [], praise: {} }, reward: {}, completionsByDate: {}, unchecksByDate: {} });
      const st = k => ({ schemaVersion: 2, kids: [k], supplies: {}, momItems: [], family: { ddays: [] }, settings: {}, settingsU: {}, supChecks: {}, supUnchecks: {}, tombstones: {}, notified: {} });
      const act = k => k.growth.logs.filter(l => l.type === 'reading' && !l.deleted && l.books).length;

      // (1) A: 한글책 2권 · B: 영어책 1권 동시에 (같은 시작 상태에서)
      const a = mk(), b = mk();
      FD.bookAdd(a, 'ko', 1000); FD.bookAdd(a, 'ko', 2000);
      FD.bookAdd(b, 'en', 3000);
      const m1 = FD.mergeStates(st(a), st(b)).kids[0];
      const m1b = FD.mergeStates(st(b), st(a)).kids[0];
      const m1again = FD.mergeStates(FD.mergeStates(st(a), st(b)), st(b)).kids[0];

      // (2) 같은 책 1권을 양쪽에 이미 동기화된 뒤 다시 병합 → 중복 적립 없음
      const c = mk(); FD.bookAdd(c, 'ko', 1000);
      const d = JSON.parse(JSON.stringify(c));
      const m2 = FD.mergeStates(st(c), st(d)).kids[0];

      // (3) A가 1권 취소(-1P) · B는 다른 책 1권 추가 → 활성 2권, 포인트 2
      const e = mk(), f = mk();
      const lg = FD.bookAdd(e, 'ko', 1000);        // e: 1권, 1P
      const f2 = JSON.parse(JSON.stringify(e));     // f 도 같은 1권, 1P 동기화 상태
      FD.bookUndo(e, lg.id, 2000);                  // e: 0권, 0P (같은 책 취소)
      FD.bookAdd(f2, 'en', 3000);                   // f: 2권(ko+en), 2P (다른 책 추가)
      const m3 = FD.mergeStates(st(e), st(f2)).kids[0];

      // (4) 포인트를 이미 쓴 기기와 병합 → 책 권수 변화 없으면 포인트 그대로
      const g = mk(); FD.bookAdd(g, 'ko', 1000); FD.bookAdd(g, 'en', 1500); // 2권 2P
      const h = JSON.parse(JSON.stringify(g));
      g.points = 0; g.pointsU = 4000; g.u = 4000;   // 2P 사용
      const m4 = FD.mergeStates(st(g), st(h)).kids[0];

      // (5) 수동 독서 기록(type reading, books 없음)은 포인트에 영향 없음
      const q = mk(); const r = mk();
      FD.growthAdd(q, '2026-12-22', 'reading', '도서관 책', 20, 1000);
      const m5 = FD.mergeStates(st(q), st(r)).kids[0];

      return {
        m1: { pts: m1.points, act: act(m1) }, m1b: { pts: m1b.points, act: act(m1b) }, m1again: { pts: m1again.points, act: act(m1again) },
        m2: { pts: m2.points, act: act(m2) },
        m3: { pts: m3.points, act: act(m3), ko: m3.growth.logs.filter(l => l.subType === 'ko' && !l.deleted).length, en: m3.growth.logs.filter(l => l.subType === 'en' && !l.deleted).length },
        m4: { pts: m4.points, act: act(m4) },
        m5: { pts: m5.points, act: act(m5) }
      };
    }""")
    check(merge_res['m1'] == {'pts': 3, 'act': 3} and merge_res['m1b'] == {'pts': 3, 'act': 3}, '동시에 누른 책: A 2권 + B 1권 → 합친 뒤 3권 · 3P (유실 없음)', merge_res['m1'])
    check(merge_res['m1again'] == {'pts': 3, 'act': 3}, '같은 상태를 다시 병합해도 3P (중복 적립 없음 · idempotent)', merge_res['m1again'])
    check(merge_res['m2'] == {'pts': 1, 'act': 1}, '양쪽에 이미 있는 같은 책 1권 → 병합 후에도 1권 · 1P (중복 없음)', merge_res['m2'])
    check(merge_res['m3'] == {'pts': 1, 'act': 1, 'ko': 0, 'en': 1}, 'A가 취소한 책 + B가 새로 누른 책 병합 → 취소 반영(한글 0) · 영어 1권 · 1P', merge_res['m3'])
    check(merge_res['m4'] == {'pts': 0, 'act': 2}, '포인트를 쓴 기기와 병합 → 책 권수 그대로면 포인트 0 유지', merge_res['m4'])
    check(merge_res['m5'] == {'pts': 0, 'act': 0}, '수동 독서 기록은 책 권수·포인트(+1P)에 영향 없음', merge_res['m5'])
    ctxU.close()

    browser.close()

app_server.shutdown()

print('\nconsole errors:', len(console_errors), console_errors[:5])
print('page errors:', len(page_errors), page_errors[:5])
check(len(console_errors) == 0 and len(page_errors) == 0, '콘솔 에러 0건 (console.error + pageerror)', str(console_errors[:3]) + str(page_errors[:3]))

passed = sum(1 for r in RESULTS if r[0])
failed = [r for r in RESULTS if not r[0]]
print('\n================ V1.4.9 (v20) TWOAI ICONS + LAYOUT + BOOKS + CLOCK RESULT: %d/%d PASS ================' % (passed, len(RESULTS)))
for ok, label, extra in failed:
    print('  FAIL:', label, '→', extra)

with open(os.path.join(OUT, 'v20_features_report.txt'), 'w', encoding='utf-8') as f:
    f.write('우리집 가족 대시보드 · V1.4.9(v20) 투아이 아이콘 일괄 교체 · 가로 3컬럼 · 독서 버튼 하단 · 통합 탭 · 동그리 시계 검증 (Playwright)\n통과 %d / %d\n\n' % (passed, len(RESULTS)))
    for ok, label, extra in RESULTS:
        f.write(('PASS  ' if ok else 'FAIL  ') + label + (('  → ' + str(extra)) if extra else '') + '\n')
    f.write('\nconsole errors: %d\npage errors: %d\n' % (len(console_errors), len(page_errors)))

raise SystemExit(0 if not failed else 1)
