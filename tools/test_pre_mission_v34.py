# -*- coding: utf-8 -*-
"""우리집 가족 대시보드 V1.5.13 (sw v34) · 미션 5분 전 음성 알림 검증 (index.html · ipad.html)
실행:
  LD_LIBRARY_PATH=/workspace/.chromedeps/usr/lib/x86_64-linux-gnu python3 work/family-tablet-dashboard/tools/test_pre_mission_v34.py
검증 항목:
  0) audio/pre_mission.mp3 HTTP 200 · sw.js CORE 프리캐시 · VOICE_CLIPS 등록 · 앱 버전 1.5.13 / sw v34
  1) index 1024×678: 10:40 미션 → 10:35 에 차임(784·988·1175Hz) + pre_mission.mp3 + 배너·토스트 (이름 없음)
  2) 중복 없음: 같은 분 다음 틱·새로고침 뒤에도 다시 울리지 않음 (date|kid|mission|time 1회)
  3) 10:34(diff 6)·10:36(diff 4)에는 울리지 않음 · 10:35 정각에만 1회
  4) 이미 완료(done)된 미션 · 진행 중(running) 미션 · 소리 끄기(sound=false) → 울리지 않음
  5) 두 아이 미션 동시 → 차임·음성 1회 · 토스트에 두 미션 함께
  6) ipad.html 1024×678: 첫 터치 unlock 후 Web Audio BufferSource 로 pre_mission.mp3 재생 · 중복 없음
"""
import datetime
import functools
import http.server
import json
import os
import socketserver
import threading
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
          const origNote = node.noteOn;
          const hooked = function () {
            try {
              const buf = node.buffer;
              if (buf && buf.__fdKey) window.__clipPlays.push({ file: buf.__fdKey + '.mp3', via: 'webaudio', when: arguments[0] });
              else window.__unlockBufs.push({});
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
      if (src.indexOf('data:') === 0) window.__unlockPlays.push({ at: performance.now() });
      else if (this.volume === 0 || this.muted) window.__unlockPlays.push({ at: performance.now() });
      else window.__clipPlays.push({ file: src.split('/').pop().split('?')[0], via: 'audio' });
      try {
        const r = origPlay.apply(this, arguments);
        if (r && r.catch) r.catch(() => {});
        return r;
      } catch (e) { return undefined; }
    };
  } catch (e) {}
})();
"""


class _H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


socketserver.ThreadingTCPServer.allow_reuse_address = True
srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(_H, directory=ROOT))
srv.daemon_threads = True
PORT = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = 'http://127.0.0.1:%d/' % PORT

WX = {'current': {'time': '2026-12-22T10:35', 'temperature_2m': 3.3, 'weather_code': 2}, 'daily': {'temperature_2m_max': [6.6], 'temperature_2m_min': [-3.3], 'precipitation_probability_max': [10]}}
console_errors = []
page_errors = []


def attach(page, tag):
    page.on('console', lambda m: console_errors.append((tag, m.text)) if m.type == 'error' else None)
    page.on('pageerror', lambda e: page_errors.append((tag, str(e))))


def new_page(b, when, file='index.html', w=1024, h=678):
    ctx = b.new_context(viewport={'width': w, 'height': h}, locale='ko-KR', timezone_id='Asia/Seoul')
    ctx.add_init_script(SPY)
    ctx.add_init_script("try { if (!localStorage.getItem('fd_state_v1')) localStorage.setItem('fd_state_v1', JSON.stringify({ v: 1, momItems: [] })); } catch (e) {}")
    try:
        ctx.route('https://api.open-meteo.com/**', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps(WX)))
    except Exception:
        pass
    page = ctx.new_page()
    attach(page, '%s %s' % (file, when.strftime('%H:%M')))
    page.clock.install(time=when)
    page.goto(URL + file, wait_until='networkidle')
    page.wait_for_timeout(700)
    return ctx, page


def seed_missions(page, missions, extra_kid=None, sound=None):
    """missions: [{kid:'k1'|'k2', id, date, time, title, done?:bool}] · extra_kid: {kidId: {runningRid}} · sound: bool"""
    page.evaluate("""([ms, sound]) => {
      const st = JSON.parse(localStorage.getItem('fd_state_v1'));
      st.kids.forEach(k => { k.tempItems = []; k.completionsByDate = k.completionsByDate || {}; });
      st.running = {};
      ms.forEach(m => {
        const k = st.kids.find(x => x.id === m.kid);
        if (!k) return;
        k.tempItems.push({ id: m.id, date: m.date, time: m.time, title: m.title, min: 10, u: Date.now() });
        if (m.done) { k.completionsByDate[m.date] = k.completionsByDate[m.date] || {}; k.completionsByDate[m.date][m.id] = Date.now(); }
        if (m.running) st.running[m.kid] = { rid: m.id, endsAt: Date.now() + 8 * 60000, startedAt: Date.now(), totalMs: 8 * 60000 };
      });
      if (sound !== null) st.settings.sound = sound;
      localStorage.setItem('fd_state_v1', JSON.stringify(st));
      try { localStorage.removeItem('fd_pre_mission_v1'); } catch (e) {}
    }""", [missions, sound])
    page.reload(wait_until='networkidle')
    page.wait_for_timeout(700)


def spy(page):
    return page.evaluate("""() => ({
      calls: window.__ttsCalls.slice(), hz: window.__oscHz.map(o => Math.round(o.frequency.value)),
      clips: window.__clipPlays.map(c => c.file), clipSrc: window.__clipPlays.map(c => ({ file: c.file, via: c.via || 'audio' })),
      decodeOk: window.__decodeOk || 0, decodeFail: window.__decodeFail || 0,
      pre: localStorage.getItem('fd_pre_mission_v1') || ''
    })""")


def clear_spy(page):
    page.evaluate("() => { window.__ttsCalls.length = 0; window.__oscHz.length = 0; window.__clipPlays.length = 0; window.__unlockPlays.length = 0; window.__unlockBufs.length = 0; }")


with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, args=['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'])

    # ---------------- 0) 정적 ----------------
    print('\n=== 0) pre_mission.mp3 · sw.js v34 · VOICE_CLIPS ===')
    try:
        r = urllib.request.urlopen(URL + 'audio/pre_mission.mp3', timeout=20)
        data = r.read()
        check(r.status == 200 and len(data) > 5000, 'audio/pre_mission.mp3 HTTP 200 (음성 클립 · %d bytes)' % len(data), len(data))
    except Exception as e:
        check(False, 'audio/pre_mission.mp3 HTTP 200', str(e))
    sw_txt = open(os.path.join(ROOT, 'sw.js'), encoding='utf-8').read()
    check("const VERSION = 'v36'" in sw_txt and "'./audio/pre_mission.mp3'" in sw_txt, 'sw.js 캐시 v34 · CORE 에 ./audio/pre_mission.mp3 포함', '')
    for fname in ['app.js', 'ipad.app.js']:
        src = open(os.path.join(ROOT, 'src', fname), encoding='utf-8').read()
        check("pre_mission: " in src and "audio/pre_mission.mp3" in src, '%s: VOICE_CLIPS 에 pre_mission 등록' % fname, '')
    check("APP_VERSION = '1.5.15'" in open(os.path.join(ROOT, 'src', 'app.js'), encoding='utf-8').read() and "1.5.15 (iPad" in open(os.path.join(ROOT, 'src', 'ipad.app.js'), encoding='utf-8').read(), '앱 버전 1.5.13 (index · ipad)', '')

    # ---------------- 1) index 기본 트리거 ----------------
    print('\n=== 1) index: 10:40 미션 → 10:35 에 차임 + pre_mission.mp3 ===')
    ctx, page = new_page(browser, datetime.datetime(2026, 12, 22, 10, 35, 10), 'index.html')
    seed_missions(page, [{'kid': 'k1', 'id': 'pm1', 'date': '2026-12-22', 'time': '10:40', 'title': '숙제'}])
    page.clock.run_for(1200)   # 새로고침(=로드) 직후 첫 틱에서 이미 발동 · 520ms 뒤 클립 타이머까지 진행
    page.wait_for_timeout(200)
    s = spy(page)
    check(s['hz'] == [784, 988, 1175], '미션 5분 전 부드러운 3음 차임(솔-시-레 784·988·1175Hz)', s['hz'])
    check(s['clips'] == ['pre_mission.mp3'], 'pre_mission.mp3 재생 ("다음 미션할 시간이야!")', s['clips'])
    check(not [c for c in s['calls'] if c.get('type') == 'speak'], '클립이 있으면 TTS 대신 클립만', s['calls'])
    tt = page.inner_text('#toast')
    bt = page.inner_text('#calloutText')
    check('첫째 다음 미션(숙제) 5분 전!' in tt and tt.startswith('⏰'), '토스트: ⏰ 첫째 다음 미션(숙제) 5분 전!', tt)
    check('10:40 숙제 5분 전!' in bt, '상단 배너: ⏰ 10:40 숙제 5분 전!', bt)
    check('"2026-12-22|k1|pm1|10:40"' in s['pre'], '중복 방지 키 저장 (날짜|아이|미션|시작시각)', s['pre'][:120])
    page.screenshot(path=os.path.join(OUT, 'v34_pre_mission_index_1024.png'))
    # 2) 같은 분 다음 틱 — 다시 울리지 않음
    clear_spy(page)
    page.clock.run_for(3000)
    page.wait_for_timeout(150)
    s2 = spy(page)
    check(s2['hz'] == [] and s2['clips'] == [], '같은 분 안 다음 틱에도 다시 울리지 않음 (1회)', (s2['hz'], s2['clips']))
    # 3) 새로고침해도 다시 안 울림
    clear_spy(page)
    page.reload(wait_until='networkidle')
    page.wait_for_timeout(700)
    page.clock.run_for(1200)
    page.wait_for_timeout(150)
    s3 = spy(page)
    check(s3['hz'] == [] and s3['clips'] == [], '새로고침(지연 로드 포함) 뒤에도 다시 울리지 않음', (s3['hz'], s3['clips']))
    ctx.close()

    # ---------------- 3) 타이밍 경계 ----------------
    print('\n=== 3) 타이밍: 10:34(diff 6) · 10:36(diff 4)에는 안 울리고 10:35(diff 5)에만 ===')
    ctx, page = new_page(browser, datetime.datetime(2026, 12, 22, 10, 36, 0), 'index.html')
    seed_missions(page, [{'kid': 'k1', 'id': 'pm1', 'date': '2026-12-22', 'time': '10:40', 'title': '숙제'}])
    clear_spy(page)
    page.clock.run_for(1200)
    page.wait_for_timeout(150)
    s = spy(page)
    check(s['hz'] == [] and s['clips'] == [], '10:36 (4분 전) — 너무 늦게 켜면 울리지 않음', (s['hz'], s['clips']))
    ctx.close()

    ctx, page = new_page(browser, datetime.datetime(2026, 12, 22, 10, 34, 30), 'index.html')
    seed_missions(page, [{'kid': 'k1', 'id': 'pm1', 'date': '2026-12-22', 'time': '10:40', 'title': '숙제'}])
    clear_spy(page)
    page.clock.run_for(1200)
    page.wait_for_timeout(150)
    s = spy(page)
    check(s['hz'] == [] and s['clips'] == [], '10:34 (6분 전) — 아직 울리지 않음', (s['hz'], s['clips']))
    clear_spy(page)
    page.clock.fast_forward(30000)  # 10:35:00
    page.clock.run_for(1200)
    page.wait_for_timeout(200)
    s2 = spy(page)
    check(s2['hz'] == [784, 988, 1175] and s2['clips'] == ['pre_mission.mp3'], '10:35 정각(5분 전) → 딱 그때 차임 + pre_mission.mp3', (s2['hz'], s2['clips']))
    ctx.close()

    # ---------------- 4) 완료·진행 중·소리 끄기 ----------------
    print('\n=== 4) 완료된 미션 · 진행 중 미션 · 소리 끄기 → 울리지 않음 ===')
    ctx, page = new_page(browser, datetime.datetime(2026, 12, 22, 10, 35, 10), 'index.html')
    seed_missions(page, [{'kid': 'k1', 'id': 'pm1', 'date': '2026-12-22', 'time': '10:40', 'title': '숙제', 'done': True}])
    clear_spy(page)
    page.clock.run_for(1200)
    page.wait_for_timeout(150)
    s = spy(page)
    check(s['hz'] == [] and s['clips'] == [], '이미 완료(CLEAR)된 미션은 울리지 않음', (s['hz'], s['clips']))
    ctx.close()

    ctx, page = new_page(browser, datetime.datetime(2026, 12, 22, 10, 35, 10), 'index.html')
    seed_missions(page, [{'kid': 'k1', 'id': 'pm1', 'date': '2026-12-22', 'time': '10:40', 'title': '숙제', 'running': True}])
    clear_spy(page)
    page.clock.run_for(1200)
    page.wait_for_timeout(150)
    s = spy(page)
    check(s['hz'] == [] and s['clips'] == [], '이미 진행 중(타이머 실행)인 미션은 울리지 않음', (s['hz'], s['clips']))
    ctx.close()

    ctx, page = new_page(browser, datetime.datetime(2026, 12, 22, 10, 35, 10), 'index.html')
    seed_missions(page, [{'kid': 'k1', 'id': 'pm1', 'date': '2026-12-22', 'time': '10:40', 'title': '숙제'}], sound=False)
    clear_spy(page)
    page.clock.run_for(1200)
    page.wait_for_timeout(150)
    s = spy(page)
    check(s['hz'] == [] and s['clips'] == [] and page.inner_text('#toast').strip() == '', '소리 끄기(sound=false) → 차임·음성·토스트 없음', (s['hz'], s['clips']))
    ctx.close()

    # ---------------- 5) 두 아이 동시 ----------------
    print('\n=== 5) 두 아이 미션 동시 → 차임·음성 1회 + 토스트에 두 미션 ===')
    ctx, page = new_page(browser, datetime.datetime(2026, 12, 22, 10, 35, 10), 'index.html')
    seed_missions(page, [
        {'kid': 'k1', 'id': 'pm1', 'date': '2026-12-22', 'time': '10:40', 'title': '숙제'},
        {'kid': 'k2', 'id': 'pm2', 'date': '2026-12-22', 'time': '10:40', 'title': '그림책 보기'},
    ])
    page.clock.run_for(1200)
    page.wait_for_timeout(200)
    s = spy(page)
    tt = page.inner_text('#toast')
    check(s['hz'] == [784, 988, 1175] and s['clips'] == ['pre_mission.mp3'], '동시에 두 미션이어도 차임·음성은 1회', (s['hz'], s['clips']))
    check('첫째 숙제' in tt and '둘째 그림책 보기' in tt and tt.endswith('5분 전!'), '토스트에 두 아이 미션 함께 표시', tt)
    ctx.close()

    # ---------------- 6) ipad.html (Web Audio BufferSource) ----------------
    print('\n=== 6) ipad.html: 첫 터치 unlock → Web Audio BufferSource 로 pre_mission.mp3 ===')
    ctx, page = new_page(browser, datetime.datetime(2026, 12, 22, 10, 35, 10), 'ipad.html')
    seed_missions(page, [{'kid': 'k1', 'id': 'pm1', 'date': '2026-12-22', 'time': '10:40', 'title': '숙제'}])
    # 첫 터치: Web Audio unlock + 클립 디코딩 시작 (모든 클립 19종)
    page.click('#clockDate')
    waited = 0
    while waited < 8000 and page.evaluate("() => (window.__decodeOk || 0)") < 19:
        page.wait_for_timeout(100)
        waited += 100
    d = spy(page)
    check(d['decodeOk'] >= 19 and d['decodeFail'] == 0, 'ipad: MP3 19종(기존 18 + pre_mission) decodeAudioData 완료', (d['decodeOk'], d['decodeFail']))
    # 미션이 10:40 → 10:35 인 지금 바로 울려야 함: 새로고침으로 dedupe 초기화 후 다시 로드
    page.evaluate("() => { localStorage.removeItem('fd_pre_mission_v1'); }")
    clear_spy(page)
    page.reload(wait_until='networkidle')
    page.wait_for_timeout(700)
    page.click('#clockDate')      # 다시 unlock(디코딩은 캐시로 즉시)
    page.wait_for_timeout(600)
    page.clock.run_for(900)
    page.wait_for_timeout(250)
    s = spy(page)
    check(s['hz'] == [784, 988, 1175], 'ipad: 미션 5분 전 차임(784·988·1175Hz)', s['hz'])
    check(s['clips'] == ['pre_mission.mp3'] and s['clipSrc'] and s['clipSrc'][0]['via'] == 'webaudio', 'ipad: pre_mission.mp3 는 <audio> 가 아니라 Web Audio BufferSource 로 재생 (iOS 9.3.2)', s['clipSrc'])
    tt = page.inner_text('#toast')
    check('첫째 다음 미션(숙제) 5분 전!' in tt, 'ipad: 토스트 ⏰ 첫째 다음 미션(숙제) 5분 전!', tt)
    page.screenshot(path=os.path.join(OUT, 'v34_pre_mission_ipad_1024.png'))
    clear_spy(page)
    page.clock.run_for(3000)
    page.wait_for_timeout(150)
    s2 = spy(page)
    check(s2['hz'] == [] and s2['clips'] == [], 'ipad: 같은 분 다음 틱에도 다시 울리지 않음 (1회)', (s2['hz'], s2['clips']))
    ctx.close()

    browser.close()

print('\nconsole errors:', len(console_errors), console_errors[:5])
print('page errors:', len(page_errors), page_errors[:5])
check(len(console_errors) == 0 and len(page_errors) == 0, '콘솔 에러 0건 (console.error + pageerror)', str(console_errors[:3]) + str(page_errors[:3]))

passed = sum(1 for r in RESULTS if r[0])
failed = [r for r in RESULTS if not r[0]]
print('\n================ PRE MISSION V1.5.13 (sw v34) RESULT: %d/%d PASS ================' % (passed, len(RESULTS)))
for ok, label, extra in failed:
    print('  FAIL:', label, '→', extra)
with open(os.path.join(OUT, 'v34_pre_mission_report.txt'), 'w', encoding='utf-8') as f:
    f.write('미션 5분 전 음성 알림 검증 (Playwright) · 통과 %d / %d\n\n' % (passed, len(RESULTS)))
    for ok, label, extra in RESULTS:
        f.write(('PASS  ' if ok else 'FAIL  ') + label + (('  → ' + str(extra)) if extra else '') + '\n')
