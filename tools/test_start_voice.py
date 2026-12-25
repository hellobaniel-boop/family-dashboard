# -*- coding: utf-8 -*-
"""우리집 가족 대시보드 · 게임 미션 톤 1단어 음성(MP3 클립 + 짧은 TTS 폴백) 검증 스크립트
실행:
  LD_LIBRARY_PATH=/workspace/.chromedeps/usr/lib/x86_64-linux-gnu python3 work/family-tablet-dashboard/tools/test_start_voice.py
검증 항목:
  0) audio/*.mp3 19종 HTTP 200 · sw.js 오프라인 프리캐시 포함 · 음성 멘트에 이름/호칭 없음(모두 짧은 1단어·초단문)
  1) ▶ 시작 클릭 즉시(동기) MP3 클립 재생(Audio.play) + 3음 스타트 효과음 · 이름/긴 문장 없음
  2) ■ 그만 → 다시 시작(재개): "다시 출발!" (클립 없음 → 짧은 TTS 폴백 · rate 1.05~1.1)
  3) 시작 멘트 4종 랜덤 순환(직전과 안 겹침): 레츠고!/스타트!/출발!/고!
  4) 소리 OFF / TTS OFF → 음성(클립·TTS) 재생 안 함 · 효과음만
  5) 30분 루틴 4단계 (v32 타이밍): ① 시작(레츠고! 클립) → ② 5분 경과 응원(힘내! cheer_fight) → ③ 3분 남음 독촉(허리업! cheer_hurry) → ④ 1분 남음 스퍼트(스퍼트! cheer_spurt) → ⑤ 종료(타임업!/끝!) (각 1회 · 중복 없음)
  6) 완료 칭찬: 남은 미션 있음 → 클리어!/굿!/최고! 랜덤 순환 · 완료 취소는 말하지 않음
  7) 오늘 전부 클리어 → 퍼펙트!/올클리어! · 1점 적립
  8) 경계값 (v32 가드): 12분 루틴 = 5분 응원 · 3분 허리업 · 1분 스퍼트 · 8분 루틴 = 5분 경과 시 응원 없이 허리업만 · 6분 루틴 = 3분 허리업 · 1분 스퍼트 · 4분 루틴 = 1분 허리업(진행 5분 경과 응원 없음) · 3분 루틴 = 허리업 없음 · 1분 루틴 = 종료만
  9) 세로 모바일 390×844에서도 동일 동작 · 콘솔 에러 0건
  10) V1.5.11 (sw v32) 단일 진행 버튼: .rt-act 대기 START → 진행 중 아이콘(탭=완료) → 완료 CLEAR(disabled) · 한 번의 버튼으로 시작→완료
"""
import datetime
import functools
import http.server
import json
import os
import socketserver
import sys
import threading
import urllib.request

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
WS = os.path.dirname(os.path.dirname(ROOT))
OUT = os.path.join(WS, 'downloads', 'family_dashboard')
os.makedirs(OUT, exist_ok=True)

RESULTS = []
VOICES_SEEN = []   # 모든 페이지에서 관찰한 음성(클립→문구 · TTS 문구)

AUDIO_FILES = [
    'start_letsgo.mp3', 'start_start.mp3', 'start_go.mp3', 'start_go2.mp3', 'start_restart.mp3',
    'cheer_hurry.mp3', 'cheer_fight.mp3', 'cheer_spurt.mp3',
    'end_timeup.mp3', 'end_finish.mp3',
    'done_clear.mp3', 'done_good.mp3', 'done_best.mp3', 'done_perfect.mp3', 'done_allclear.mp3',
    'mom_pickup_30.mp3', 'mom_drop_10.mp3', 'mom_alert.mp3',
    'pre_mission.mp3'
]
CLIP_TO_TEXT = {
    'start_letsgo.mp3': '레츠고!', 'start_start.mp3': '스타트!', 'start_go.mp3': '출발!', 'start_go2.mp3': '고!',
    'start_restart.mp3': '다시 출발!',
    'cheer_hurry.mp3': '허리업!', 'cheer_fight.mp3': '힘내!', 'cheer_spurt.mp3': '스퍼트!',
    'end_timeup.mp3': '타임업!', 'end_finish.mp3': '끝!',
    'done_clear.mp3': '클리어!', 'done_good.mp3': '굿!', 'done_best.mp3': '최고!', 'done_perfect.mp3': '퍼펙트!',
    'done_allclear.mp3': '올클리어!',
    'mom_pickup_30.mp3': '하원 30분 전!', 'mom_drop_10.mp3': '등원 10분 전!', 'mom_alert.mp3': '일정 시간!',
    'pre_mission.mp3': '다음 미션할 시간이야!'
}
START_TEXTS = ['레츠고!', '스타트!', '출발!', '고!']
CHEER5_TEXTS = ['힘내!']
HURRY3_TEXTS = ['허리업!']
SPRINT_TEXTS = ['스퍼트!']
END_TEXTS = ['타임업!', '끝!']
DONE_NEXT_TEXTS = ['클리어!', '굿!', '최고!']
DONE_ALL_TEXTS = ['퍼펙트!', '올클리어!']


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
    speak(u) {
      window.__ttsCalls.push({
        type: 'speak', text: u.text, lang: u.lang, rate: u.rate, pitch: u.pitch,
        voice: u.voice ? (u.voice.name || '') : '', voiceLang: u.voice ? (u.voice.lang || '') : '',
        t: performance.now()
      });
      window.__allVoices.push({ kind: 'tts', text: u.text });
    },
    cancel() { window.__ttsCalls.push({ type: 'cancel', t: performance.now() }); },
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
        window.__oscHz.push(o);
        return o;
      };
    }
    /* iPad ES5판: MP3 19종을 decodeAudioData → createBufferSource 로 재생 (iOS 9 HTMLAudio 차단 우회) */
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
                window.__clipPlays.push({ file: file, at: performance.now(), via: 'webaudio' });
                window.__allVoices.push({ kind: 'clip', file: file });
              } else {
                window.__unlockBufs.push({ at: performance.now() });
              }
            } catch (e) {}
            return origStart.apply(node, arguments);
          };
          node.start = hooked;
          if (origNote) {
            node.noteOn = function () { return hooked.apply(node, arguments); };
          }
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
      if (src.indexOf('data:') === 0) {
        window.__unlockPlays.push({ at: performance.now() });
      } else if (this.volume === 0 || this.muted) {
        /* iPad ES5판 unlockMediaOnce(): 첫 터치에서 19클립을 음량 0으로 미리 재생해 잠금 해제 → 음성 재생으로 치지 않음 */
        window.__unlockPlays.push({ at: performance.now(), file: src.split('/').pop().split('?')[0] });
      } else {
        const file = src.split('/').pop().split('?')[0];
        window.__clipPlays.push({ file: file, at: performance.now() });
        window.__allVoices.push({ kind: 'clip', file: file });
      }
      try {
        const r = origPlay.apply(this, arguments);
        if (r && r.catch) r.catch(() => {});
        return r;
      } catch (e) { return undefined; }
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
URL = 'http://127.0.0.1:%d/' % APP_PORT

T0 = datetime.datetime(2026, 12, 22, 10, 35, 20)

console_errors = []
page_errors = []


def attach(page, tag):
    page.on('console', lambda m: console_errors.append((tag, m.text)) if m.type == 'error' else None)
    page.on('pageerror', lambda e: page_errors.append((tag, str(e))))


def spy(page):
    s = page.evaluate("""() => ({
      calls: window.__ttsCalls.slice(),
      hz: window.__oscHz.map(o => Math.round(o.frequency.value)),
      clips: window.__clipPlays.map(c => c.file),
      clipSrc: window.__clipPlays.map(c => ({ file: c.file, via: c.via || 'audio' })),
      all: window.__allVoices.slice(),
      unlock: window.__unlockPlays.length,
      unlockBuf: window.__unlockBufs.length,
      decodeOk: window.__decodeOk || 0,
      decodeFail: window.__decodeFail || 0
    })""")
    for v in s['all']:
        VOICES_SEEN.append(v.get('text') if v.get('kind') == 'tts' else CLIP_TO_TEXT.get(v.get('file'), v.get('file')))
    return s


def wait_decoded(page, n=19, timeout_ms=8000):
    """iPad ES5판 Web Audio 디코딩 완료 카운트(__decodeOk) 대기."""
    waited = 0
    while waited < timeout_ms:
        ok = page.evaluate("() => (window.__decodeOk || 0)")
        if ok >= n:
            return ok
        page.wait_for_timeout(100)
        waited += 100
    return page.evaluate("() => (window.__decodeOk || 0)")


def clear_spy(page):
    page.evaluate("() => { window.__ttsCalls.length = 0; window.__oscHz.length = 0; window.__clipPlays.length = 0; window.__allVoices.length = 0; window.__unlockPlays.length = 0; window.__unlockBufs.length = 0; }")


def speaks_of(page):
    return [c['text'] for c in spy(page)['calls'] if c.get('type') == 'speak']


def voice_of(page):
    """한 동작에서 나온 음성 이벤트를 문구 목록으로 (클립→문구 매핑 · TTS 문구)."""
    s = page.evaluate("() => ({ calls: window.__ttsCalls.slice(), clips: window.__clipPlays.slice() })")
    out = [c['text'] for c in s['calls'] if c.get('type') == 'speak']
    out += [CLIP_TO_TEXT.get(c['file'], c['file']) for c in s['clips']]
    return out


def fix_random(page):
    page.evaluate("() => { window.__origRandom = Math.random; Math.random = () => 0; }")


def restore_random(page):
    page.evaluate("() => { Math.random = window.__origRandom || Math.random; }")


def row_sel(kid='k1', rid='k1r2'):
    return '.kidcol[data-kid="%s"] .rt[data-rid="%s"]' % (kid, rid)


def step_click(page, kid='k1', rid='k1r2'):
    """V1.5.11 (sw v32): 단일 진행 버튼(.rt-act) 클릭 — 대기면 시작, 진행 중이면 완료."""
    page.locator(row_sel(kid, rid) + ' .rt-act').click()


def start_click(page, kid='k1', rid='k1r2'):
    """대기(START) 상태의 단일 버튼을 누른다 (= 시작)."""
    page.locator(row_sel(kid, rid) + ' .rt-act').click()


def done_click(page, kid='k1', rid='k1r2'):
    """진행 중(아이콘) 상태의 단일 버튼을 누른다 (= 완료)."""
    page.locator(row_sel(kid, rid) + ' .rt-act').click()


def pause_click(page, kid='k1', rid='k1r2'):
    """진행 중 미션을 멈춘다 — v32 부터 행에는 그만 버튼이 없고 미션 상세 팝업의 [그만하기] 로 멈춘다."""
    page.locator(row_sel(kid, rid) + ' .rt-head').click()
    page.wait_for_timeout(150)
    page.locator('#missionModal [data-mission-start]').click()
    page.wait_for_timeout(150)


def reset_row_clean(page, kid='k1', rid='k1r2'):
    """진행 중이면 한 번 탭해 완료했다가, 완료면 엄마 모드 [↩ 취소] 로 대기(START) 상태로 되돌린다.
    v32: 완료(toggleDone)가 일시정지 '재개' 기록(pausedRuns)을 지우므로 다음 시작은 새 시작 멘트가 된다."""
    row = row_sel(kid, rid)
    for _ in range(4):
        cls = (page.locator(row).get_attribute('class') or '').split()
        if 'done' in cls:
            page.locator(row + ' .rt-undo').click()
            page.wait_for_timeout(160)
        elif 'running' in cls or 'timeup' in cls:
            page.locator(row + ' .rt-act').click()
            page.wait_for_timeout(160)
        else:
            break
    page.wait_for_timeout(80)


def set_routine_min(page, rid, mins):
    page.click('#btnSettings'); page.wait_for_timeout(250)
    inp = page.locator('input[data-pi="min"][data-pid="%s"]' % rid)
    inp.fill(str(mins))
    inp.dispatch_event('change')
    page.wait_for_timeout(200)
    page.click('#settingsClose'); page.wait_for_timeout(200)


def new_page(browser, w=1280, h=800, **kw):
    ctx = browser.new_context(viewport={'width': w, 'height': h}, locale='ko-KR', timezone_id='Asia/Seoul', **kw)
    ctx.add_init_script(SPY)
    # 이 테스트는 아이들 루틴 타이머 음성 전용 → 시간 점프 중 엄마 일정 알림이 섞이지 않게 샘플 일정을 비워 둠
    ctx.add_init_script("try { if (!localStorage.getItem('fd_state_v1')) localStorage.setItem('fd_state_v1', JSON.stringify({ v: 1, momItems: [], ui: { mode: 'mom' } })); } catch (e) {}")
    try:
        ctx.route('https://api.open-meteo.com/**', lambda route: route.fulfill(status=200, content_type='application/json', body=json.dumps({'current': {'time': '2026-12-22T15:15', 'temperature_2m': 4.4, 'weather_code': 2}, 'daily': {'temperature_2m_max': [6.6], 'temperature_2m_min': [-3.3], 'precipitation_probability_max': [10]}})))
    except Exception:
        pass
    page = ctx.new_page()
    attach(page, 'p%d' % (len(RESULTS) % 97))
    page.clock.install(time=T0)
    page.goto(URL, wait_until='networkidle')
    page.wait_for_timeout(700)
    fix_random(page)
    return ctx, page


with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, args=['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'])

    # ================================================================ 0) MP3 클립 19종 · SW 프리캐시
    print('\n=== 0) MP3 클립 19종 HTTP 200 · sw.js 프리캐시 ===')
    ok_files = []
    for f in AUDIO_FILES:
        try:
            r = urllib.request.urlopen(URL + 'audio/' + f, timeout=20)
            data = r.read()
            ok_files.append((f, r.status, len(data)))
        except Exception as e:
            ok_files.append((f, 0, str(e)))
    check(len(ok_files) == 19 and all(x[1] == 200 and isinstance(x[2], int) and x[2] > 800 for x in ok_files),
          'audio/*.mp3 19종 HTTP 200 (1단어 클립 + 미션 5분 전 문장 클립)', [(x[0], x[1], x[2]) for x in ok_files if x[1] != 200 or not isinstance(x[2], int) or x[2] <= 800] or 'total %dKB' % (sum(x[2] for x in ok_files) // 1024))
    sw_txt = open(os.path.join(ROOT, 'sw.js'), encoding='utf-8').read()
    check(all(("./audio/" + f) in sw_txt for f in AUDIO_FILES), 'sw.js CORE 프리캐시 목록에 audio 19종 포함')
    check("const VERSION = 'v37'" in sw_txt, 'sw.js 캐시 VERSION v33')

    # --- 모든 랜덤 멘트 풀이 실제 audio/*.mp3 클립에 1:1 매핑 (TTS 폴백 0건) ---
    import re as _re
    def clip_mapping(src_name):
        src = open(os.path.join(ROOT, 'src', src_name), encoding='utf-8').read()
        def arr(name):
            m = _re.search(name + r'\s*=\s*\[(.*?)\]', src, _re.S)
            return _re.findall(r"'([^']+)'", m.group(1)) if m else []
        pools = {
            'START_LINES': arr('START_LINES'), 'TIMER_END_LINES': arr('TIMER_END_LINES'),
            'CHEER5_LINES': arr('CHEER5_LINES'), 'HURRY3_LINES': arr('HURRY3_LINES'), 'SPRINT1_LINES': arr('SPRINT1_LINES'),
            'DONE_NEXT_LINES': arr('DONE_NEXT_LINES'), 'DONE_ALL_LINES': arr('DONE_ALL_LINES'),
            'RESUME': ['다시 출발!'],
        }
        lm = _re.search(r'LINE_CLIPS\s*=\s*\{(.*?)\};', src, _re.S)
        vm = _re.search(r'VOICE_CLIPS\s*=\s*\{(.*?)\};', src, _re.S)
        line_clips = dict(_re.findall(r"'([^']+)'\s*:\s*'([^']+)'", lm.group(1))) if lm else {}
        voice_clips = dict(_re.findall(r"(\w+)\s*:\s*'[^']*?(audio/\w+\.mp3)'", vm.group(1))) if vm else {}
        missing = []
        for pname, items in pools.items():
            for t in items:
                k = line_clips.get(t)
                fp = voice_clips.get(k) if k else None
                if not fp or not os.path.exists(os.path.join(ROOT, fp)):
                    missing.append((pname, t, k, fp))
        for k, fp in voice_clips.items():
            if not os.path.exists(os.path.join(ROOT, fp)):
                missing.append(('VOICE_CLIPS', k, k, fp))
        return pools, line_clips, missing
    for _src in ['app.js', 'ipad.app.js']:
        _pools, _lc, _miss = clip_mapping(_src)
        check(len(_miss) == 0, '%s: 모든 랜덤 멘트 풀(%d종) → 실제 audio/*.mp3 1:1 매핑 · 누락 0건' % (_src, sum(len(v) for v in _pools.values())), _miss[:5] or '%d개 LINE_CLIPS' % len(_lc))

    # ================================================================ 1) 시작 멘트 · 즉시 재생
    print('\n=== 1) ▶ 시작 클릭 즉시 1단어 음성(MP3 클립) ===')
    ctx, page = new_page(browser)
    row = page.locator('.kidcol[data-kid="k1"] .rt[data-rid="k1r2"]')
    clear_spy(page)
    start_click(page)  # 대기 없이 클릭 직후 바로 확인 → 동기 호출 증명
    s = spy(page)
    check(s['unlock'] >= 1, '첫 터치(pointerdown)에서 무음 오디오 unlockMediaOnce() 재생 — 모바일 자동재생 잠금 해제', s['unlock'])
    check(s['clips'] == ['start_letsgo.mp3'], '▶ 시작 클릭 직후(대기 0) MP3 클립 start_letsgo.mp3 재생 (레츠고!)', s['clips'])
    check(s['hz'] == [659, 880, 1319], '게임 스타트 상승 3음 효과음(659·880·1319Hz)', s['hz'])
    check([c['type'] for c in s['calls']] == [], '클립이 있을 땐 speechSynthesis(TTS) 호출 안 함', [c['type'] for c in s['calls']])
    check(voice_of(page) == ['레츠고!'], '음성 멘트 = "레츠고!" (이름·호칭·긴 문장 없음)', voice_of(page))
    check('▶ 첫째 숙제 시작! 30분' in page.inner_text('#toast'), '시작 토스트(화면 텍스트)', page.inner_text('#toast'))
    page.screenshot(path=os.path.join(OUT, 'start_voice_1280.png'))

    tm0 = row.locator('.rt-timer').inner_text()
    page.clock.fast_forward(5000)
    page.wait_for_timeout(300)
    tm1 = row.locator('.rt-timer').inner_text()
    check('running' in (row.get_attribute('class') or '') and tm1 != tm0, '타이머 카운트다운 감소', '%s → %s' % (tm0, tm1))

    # ================================================================ 2) 멈춤 → 재개 멘트
    print('\n=== 2) ■ 그만(팝업) → 다시 시작(재개): "다시 출발!" ===')
    clear_spy(page)
    pause_click(page)  # V1.5.11 (sw v32): 행에는 그만 버튼이 없어 미션 상세 팝업의 [그만하기] 로 멈춘다
    page.wait_for_timeout(200)
    s_stop = spy(page)
    check('running' not in (row.get_attribute('class') or ''), '팝업 [그만하기] → 타이머 멈춤', row.get_attribute('class'))
    check(not [c for c in s_stop['calls'] if c.get('type') == 'speak'] and s_stop['clips'] == [], '멈출 때는 음성을 읽지 않음', s_stop['clips'])
    restore_random(page)
    page.evaluate("() => { localStorage.removeItem('fd_start_line_v1'); }")
    clear_spy(page)
    start_click(page)  # 재개
    s_res = spy(page)
    sp_res = [c for c in s_res['calls'] if c.get('type') == 'speak']
    check(s_res['clips'] == ['start_restart.mp3'] and len(sp_res) == 0, '재개 멘트 "다시 출발!" → MP3 클립 start_restart.mp3 (TTS 폴백 없음)', s_res['clips'] + [c.get('text') for c in sp_res])
    check(voice_of(page) == ['다시 출발!'], '재개 음성 문구 = "다시 출발!"', voice_of(page))
    check(s_res['hz'] == [659, 880, 1319], '재개 때도 게임 스타트 효과음', s_res['hz'])
    fix_random(page)

    # ================================================================ 3) 랜덤 순환(직전과 안 겹침)
    print('\n=== 3) 시작 멘트 4종 랜덤 순환(직전과 겹치지 않음) ===')
    restore_random(page)
    page.evaluate("() => { localStorage.removeItem('fd_start_line_v1'); }")
    page.reload(wait_until='networkidle')
    page.wait_for_timeout(600)
    texts = []
    for i in range(12):
        reset_row_clean(page)
        clear_spy(page)
        start_click(page)
        page.wait_for_timeout(80)
        v = voice_of(page)
        texts.append(v[0] if v else '')
        # 다음 반복의 reset_row_clean 이 완료→취소로 정리한다 (v32: 일시정지 대신 완료·취소)
    check(all(x in START_TEXTS for x in texts), '12회 모두 시작 4종(레츠고!/스타트!/출발!/고!)에 맞음', texts[:4])
    check(all(texts[i] != texts[i - 1] for i in range(1, len(texts))), '직전 시작 멘트와 절대 겹치지 않음', texts)
    check(len(set(texts)) >= 3, '여러 멘트가 고르게 순환', 'distinct=%d' % len(set(texts)))
    fix_random(page)

    # ================================================================ 4) 소리/TTS OFF
    print('\n=== 4) 소리 OFF · TTS OFF ===')
    reset_row_clean(page)
    page.click('#btnSound')
    page.wait_for_timeout(150)
    clear_spy(page)
    start_click(page)
    s_off = spy(page)
    check(not [c for c in s_off['calls'] if c.get('type') == 'speak'] and s_off['hz'] == [] and s_off['clips'] == [],
          '소리 OFF → 효과음·음성 클립·TTS 모두 재생 안 함', 'hz=%s clips=%s tts=%s' % (s_off['hz'], s_off['clips'], [c['type'] for c in s_off['calls']]))
    reset_row_clean(page)  # 완료→취소로 대기 복귀 (v32: 재개 기록도 지워짐)
    page.click('#btnSound')
    page.wait_for_timeout(150)
    reset_row_clean(page)
    page.click('#btnSettings'); page.wait_for_timeout(250)
    page.click('#settingsTabs button[data-stab="display"]'); page.wait_for_timeout(250)
    check('레츠고' in page.inner_text('#settingsBody') and '이름을 불러' not in page.inner_text('#settingsBody'), '설정 안내 문구가 1단어 게임 톤으로 갱신', page.inner_text('#settingsBody').replace('\n', ' ')[:120])
    page.locator('input[data-set="tts"]').click(); page.wait_for_timeout(200)
    page.click('#settingsClose'); page.wait_for_timeout(200)
    clear_spy(page)
    start_click(page)
    s_ttsoff = spy(page)
    check(not [c for c in s_ttsoff['calls'] if c.get('type') == 'speak'] and len(s_ttsoff['hz']) == 3 and s_ttsoff['clips'] == [],
          'TTS OFF → 효과음은 나고 음성(클립·TTS)만 생략', 'hz=%s clips=%s speak=%d' % (s_ttsoff['hz'], s_ttsoff['clips'], len([c for c in s_ttsoff['calls'] if c.get('type') == 'speak'])))
    reset_row_clean(page)  # 완료→취소로 대기 복귀
    page.click('#btnSettings'); page.wait_for_timeout(200)
    page.click('#settingsTabs button[data-stab="display"]'); page.wait_for_timeout(200)
    page.locator('input[data-set="tts"]').click(); page.wait_for_timeout(150)
    page.click('#settingsClose'); page.wait_for_timeout(200)

    # ================================================================ 5) 30분 루틴 5단계 라이프사이클 (v32 타이밍)
    print('\n=== 5) 30분 루틴: ① 시작 → ② 5분 경과 응원 → ③ 3분 남음 허리업 → ④ 1분 남음 스퍼트 → ⑤ 종료 ===')
    reset_row_clean(page)
    clear_spy(page)
    start_click(page)
    page.wait_for_timeout(300)
    v0 = voice_of(page)
    check(len(v0) == 1 and v0[0] in START_TEXTS, '① 시작 1단어 멘트', v0)

    # ② 5분 경과 (5:00 경과 → 25분 남음) → 응원 '힘내!' (cheer_fight.mp3)
    clear_spy(page)
    page.clock.fast_forward(5 * 60 * 1000)
    page.wait_for_timeout(300)
    s5 = spy(page)
    v5 = voice_of(page)
    check(len(v5) == 1 and v5[0] in CHEER5_TEXTS, '② 5분 경과 응원 1단어 멘트 1회 (v32: 힘내!)', v5)
    check(s5['clips'] == ['cheer_fight.mp3'] and [c['text'] for c in s5['calls'] if c.get('type') == 'speak'] == [], '5분 경과 → 응원 MP3 클립 힘내!(cheer_fight.mp3) · 더 이상 허리업 아님', s5['clips'])
    check(s5['hz'] == [880, 1175], '5분 경과 응원 딩동 효과음(880·1175Hz)', s5['hz'])
    check('🔥' in page.inner_text('#calloutText') and '힘내!' in page.inner_text('#calloutText') and '25분' in page.inner_text('#calloutText'), '상단 배너에 응원 문구 표시 (🔥 힘내! 25분 남았어!)', page.inner_text('#calloutText'))
    check('🔥' in page.inner_text('#toast') and '힘내!' in page.inner_text('#toast'), '카드 토스트에 응원 문구 표시', page.inner_text('#toast'))
    page.screenshot(path=os.path.join(OUT, 'cheer5_banner_1280.png'))
    # 5분 응원 중복 방지
    clear_spy(page)
    page.clock.fast_forward(30 * 1000)
    page.wait_for_timeout(200)
    check(voice_of(page) == [] and spy(page)['clips'] == [], '5분 경과 응원은 루틴당 딱 1회(중복 없음)', voice_of(page))

    # ③ 3분 남음 (경과 27:00까지 → 21분 30초 더) → 독촉 '허리업!' (cheer_hurry.mp3)
    clear_spy(page)
    page.clock.fast_forward(21 * 60 * 1000 + 30 * 1000)
    page.wait_for_timeout(300)
    s3 = spy(page)
    v3 = voice_of(page)
    check(len(v3) == 1 and v3[0] in HURRY3_TEXTS, '③ 완료 3분 남음 독촉 1단어 멘트 1회 (v32: 허리업!)', (v3, page.inner_text('#calloutText')))
    check(s3['clips'] == ['cheer_hurry.mp3'], '3분 남음 → MP3 클립 허리업!(cheer_hurry.mp3)', s3['clips'])
    check(s3['hz'] == [988, 1319, 988, 1319], '3분 남음 독촉 두 번 울리는 효과음(988·1319 × 2)', s3['hz'])
    check('⏳' in page.inner_text('#calloutText') and '허리업!' in page.inner_text('#calloutText') and '3분' in page.inner_text('#calloutText'), '상단 배너에 독촉 문구 표시 (⏳ 허리업! 3분 남았어!)', page.inner_text('#calloutText'))
    check('⏳' in page.inner_text('#toast') and '허리업!' in page.inner_text('#toast'), '카드 토스트에 허리업 독촉 문구 표시', page.inner_text('#toast'))
    page.screenshot(path=os.path.join(OUT, 'v32_hurry3_banner_1280.png'))
    # 3분 허리업 중복 방지
    clear_spy(page)
    page.clock.fast_forward(20 * 1000)
    page.wait_for_timeout(200)
    check(voice_of(page) == [] and spy(page)['clips'] == [], '3분 남음 허리업은 루틴당 딱 1회(중복 없음)', voice_of(page))

    # ④ 1분 남음 (경과 29:00까지 → 1분 40초 더) → 마지막 스퍼트 '스퍼트!' (cheer_spurt.mp3)
    clear_spy(page)
    page.clock.fast_forward(60 * 1000 + 40 * 1000)
    page.wait_for_timeout(300)
    s1 = spy(page)
    v1 = voice_of(page)
    check(len(v1) == 1 and v1[0] in SPRINT_TEXTS, '④ 1분 남음 마지막 스퍼트 1단어 멘트 1회', v1)
    check(s1['clips'] == ['cheer_spurt.mp3'], '1분 남음 → MP3 클립 스퍼트!(cheer_spurt.mp3)', s1['clips'])
    check(s1['hz'] == [1047, 1319, 1568], '1분 남음 스퍼트 효과음(딩동딩)', s1['hz'])
    check('🏁' in page.inner_text('#calloutText') and '스퍼트!' in page.inner_text('#calloutText'), '상단 배너에 스퍼트 문구', page.inner_text('#calloutText'))
    # 스퍼트 중복 방지
    clear_spy(page)
    page.clock.fast_forward(20 * 1000)
    page.wait_for_timeout(200)
    check(voice_of(page) == [] and spy(page)['clips'] == [], '1분 스퍼트는 루틴당 딱 1회(중복 없음)', voice_of(page))

    # ⑤ 종료 → 타임업! 클립
    clear_spy(page)
    page.clock.fast_forward(40 * 1000)
    page.wait_for_timeout(400)
    s_end = spy(page)
    v_end = voice_of(page)
    check(len(v_end) == 1 and v_end[0] == '타임업!', '⑤ 종료 멘트 "타임업!" (1단어)', v_end)
    check(s_end['clips'] == ['end_timeup.mp3'], '⑤ 종료 → MP3 클립 end_timeup.mp3', s_end['clips'])
    check('timeup' in (row.get_attribute('class') or ''), '종료 → timeup 표시(단일 버튼 펄스 · 완료 대기)', row.get_attribute('class'))
    check('시간 끝' in page.inner_text('#calloutText'), '종료 배너', page.inner_text('#calloutText'))
    # 완료시간을 지난 뒤에는 어떤 응원·독촉도 다시 재생되지 않는다
    clear_spy(page)
    page.clock.fast_forward(3000)
    page.wait_for_timeout(200)
    check(voice_of(page) == [] and spy(page)['clips'] == [], '완료시간 초과 후 중복·지연 응원 없음', voice_of(page))
    page.screenshot(path=os.path.join(OUT, 'start_voice_timer_end_1280.png'))

    # ================================================================ 6) 완료 칭찬
    print('\n=== 6) 완료 칭찬(남은 미션 있음 / 취소 / 다음 문구) ===')
    clear_spy(page)
    done_click(page)   # timeup → 단일 버튼(아이콘) 탭 = 완료
    page.wait_for_timeout(300)
    s_done = spy(page)
    v_done = voice_of(page)
    check(len(v_done) == 1 and v_done[0] in DONE_NEXT_TEXTS, '완료(남은 미션 있음) → 1단어 칭찬(클리어!/굿!/최고!)', v_done)
    check(len(s_done['clips']) == 1 and CLIP_TO_TEXT.get(s_done['clips'][0]) == v_done[0], '완료 → MP3 클립 재생(문구와 일치)', s_done['clips'])
    kp = page.locator('.kidcol[data-kid="k1"] .kpoints').inner_text().replace('\n', ' ')
    check('0 P' in kp and page.locator('.kidcol[data-kid="k1"] [data-rcount]').inner_text() == '1/4', '30분 제한 시간 종료 후 완료 → 미션 헤더 1/4 · ⭐ 0 P (V1.4.5 규칙)', kp)
    check('제한 시간 보상은 0P' in page.inner_text('#toast'), '완료 토스트(화면 텍스트): 제한 시간 보상은 0P', page.inner_text('#toast'))
    # v32: 완료(CLEAR) 배지는 누를 수 없는 표시 — 엄마 모드의 [↩ 취소] 로 되돌린다
    clr = page.evaluate("() => { const li = document.querySelector('.kidcol[data-kid=\"k1\"] .rt[data-rid=\"k1r2\"]'); const b = li.querySelector('.rt-act'); return { txt: b.innerText.replace(/\\s+/g, ' ').trim(), dis: b.disabled, act: b.getAttribute('data-act'), cls: b.className, undoDisp: getComputedStyle(li.querySelector('.rt-undo')).display }; }")
    check(clr['txt'] == 'CLEAR' and clr['dis'] is True and clr['act'] is None and 'rt-clear' in clr['cls'] and clr['undoDisp'] != 'none', 'v32: 완료 → 단일 버튼 CLEAR(disabled) 배지 · 엄마 모드 [↩ 취소] 표시', clr)
    clear_spy(page)
    page.locator(row_sel() + ' .rt-undo').click()
    page.wait_for_timeout(300)
    s_undo = spy(page)
    check(not [c for c in s_undo['calls'] if c.get('type') == 'speak'] and s_undo['clips'] == [], '완료 취소(원복) 때는 말하지 않음', s_undo['clips'])
    # 다시 완료 (v32: 대기 START → 탭 → 진행 중 아이콘 → 탭 → 완료)
    clear_spy(page)
    start_click(page)
    page.wait_for_timeout(150)
    clear_spy(page)
    done_click(page)
    page.wait_for_timeout(250)
    v_done2 = voice_of(page)
    check(len(v_done2) == 1 and v_done2[0] in DONE_NEXT_TEXTS and v_done2[0] != v_done[0], '연속 완료 칭찬 문구가 직전과 다름', v_done2)
    check(len(spy(page)['clips']) == 1 and CLIP_TO_TEXT.get(spy(page)['clips'][0]) == v_done2[0], '두 번째 완료 → 문구와 일치하는 MP3 클립 재생', spy(page)['clips'])
    ctx.close()

    # ================================================================ 7) 오늘 전부 클리어 · 시간 안에 완료 +10P
    print('\n=== 7) 오늘 미션 전부 클리어 · 시간 안에 완료 +10P ===')
    ctx2, p2 = new_page(browser)
    # V1.4.5: 타이머(제한 시간) 안에 완료해야 +10P → 루틴마다 [▶ 시작] 직후 완료
    for rid in ['k1r1', 'k1r2', 'k1r3']:
        clear_spy(p2)
        start_click(p2, 'k1', rid)
        p2.wait_for_timeout(120)
        clear_spy(p2)
        done_click(p2, 'k1', rid)
        p2.wait_for_timeout(200)
        vx = voice_of(p2)
        check(len(vx) == 1 and vx[0] in DONE_NEXT_TEXTS and '+10P' in p2.inner_text('#toast'), '완료(%s) → 1단어 칭찬 + 시간 안에 완료 +10P 토스트' % rid, vx)
    kp2 = p2.locator('.kidcol[data-kid="k1"] .kpoints').inner_text().replace('\n', ' ')
    check('30 P' in kp2, '시간 안에 완료 3개 = 30 P 적립', kp2)
    # 마지막 4번째 완료 → 전체 클리어 멘트
    clear_spy(p2)
    start_click(p2, 'k1', 'k1r4')
    p2.wait_for_timeout(120)
    clear_spy(p2)
    done_click(p2, 'k1', 'k1r4')
    p2.wait_for_timeout(300)
    v_all = voice_of(p2)
    check(len(v_all) == 1 and v_all[0] in DONE_ALL_TEXTS, '오늘 미션 전부 클리어 → 1단어 멘트(퍼펙트!/올클리어!)', v_all)
    check(spy(p2)['clips'] == ['done_perfect.mp3'], '전부 클리어 → MP3 클립 퍼펙트!(done_perfect.mp3)', spy(p2)['clips'])
    check(p2.locator('.kidcol[data-kid="k1"] [data-rcount]').inner_text() == '4/4' and '40 P' in p2.locator('.kidcol[data-kid="k1"] .kpoints').inner_text().replace('\n', ' '), '미션 헤더 4/4 · ⭐ 40 P', p2.locator('.kidcol[data-kid="k1"] [data-rcount]').inner_text())
    p2.screenshot(path=os.path.join(OUT, 'all_clear_1280.png'))
    ctx2.close()

    # ================================================================ 8) 경계값 (v32 가드)
    print('\n=== 8) 경계값 v32: 12분(응원→허리업→스퍼트) · 8분(5분 경과 응원 없음) · 6분 · 4분 · 3분 · 1분 ===')
    # (a) 12분 루틴: 5분 경과 응원 → 9분(3분 남음) 허리업 → 11분(1분 남음) 스퍼트 → 12분 종료
    ctx3, p3 = new_page(browser)
    set_routine_min(p3, 'k1r2', 12)
    clear_spy(p3)
    start_click(p3)
    p3.wait_for_timeout(200)
    check(voice_of(p3) in (['레츠고!'], ['스타트!'], ['출발!'], ['고!']), '12분 루틴 시작 1단어 멘트', voice_of(p3))
    clear_spy(p3)
    p3.clock.fast_forward(5 * 60 * 1000)
    p3.wait_for_timeout(300)
    v12a = voice_of(p3)
    check(v12a == ['힘내!'] and spy(p3)['clips'] == ['cheer_fight.mp3'], '12분 루틴: 5분 경과(7분 남음) → 응원 힘내!', v12a)
    clear_spy(p3)
    p3.clock.fast_forward(4 * 60 * 1000)
    p3.wait_for_timeout(300)
    v12b = voice_of(p3)
    check(v12b == ['허리업!'] and spy(p3)['clips'] == ['cheer_hurry.mp3'], '12분 루틴: 9분 경과(3분 남음) → 허리업!', v12b)
    clear_spy(p3)
    p3.clock.fast_forward(2 * 60 * 1000)
    p3.wait_for_timeout(300)
    v12c = voice_of(p3)
    check(v12c == ['스퍼트!'] and spy(p3)['clips'] == ['cheer_spurt.mp3'], '12분 루틴: 11분 경과(1분 남음) → 스퍼트!', v12c)
    clear_spy(p3)
    p3.clock.fast_forward(60 * 1000)
    p3.wait_for_timeout(300)
    v12d = voice_of(p3)
    check(v12d == ['타임업!'] and spy(p3)['clips'] == ['end_timeup.mp3'], '12분 경과 → 종료 타임업!(중복·지연 응원 없음)', v12d)
    ctx3.close()

    # (b) 8분 루틴: 5분 경과 시점에 이미 3분 남음 → 응원 없이 허리업만 (응원은 총 시간 8분 초과 미션만)
    ctx3b, p3b = new_page(browser)
    set_routine_min(p3b, 'k1r2', 8)
    clear_spy(p3b)
    start_click(p3b)
    p3b.wait_for_timeout(200)
    clear_spy(p3b)
    p3b.clock.fast_forward(5 * 60 * 1000)
    p3b.wait_for_timeout(300)
    v8 = voice_of(p3b)
    check(v8 == ['허리업!'] and spy(p3b)['clips'] == ['cheer_hurry.mp3'] and not [x for x in v8 if x in CHEER5_TEXTS],
          '8분 루틴: 5분 경과 = 3분 남음 같은 틱 → 3분 남음(허리업!)만, 5분 경과 응원은 생략', v8)
    clear_spy(p3b)
    p3b.clock.fast_forward(2 * 60 * 1000)
    p3b.wait_for_timeout(300)
    v8b = voice_of(p3b)
    check(v8b == ['스퍼트!'] and spy(p3b)['clips'] == ['cheer_spurt.mp3'], '8분 루틴: 7분 경과(1분 남음) → 스퍼트!', v8b)
    ctx3b.close()

    # (c) 6분 루틴: 3분 경과(3분 남음) → 허리업, 5분 경과(1분 남음) → 스퍼트만 (5분 경과 응원 없음)
    ctx3c, p3c = new_page(browser)
    set_routine_min(p3c, 'k1r2', 6)
    clear_spy(p3c)
    start_click(p3c)
    p3c.wait_for_timeout(200)
    clear_spy(p3c)
    p3c.clock.fast_forward(3 * 60 * 1000)
    p3c.wait_for_timeout(300)
    v6a = voice_of(p3c)
    check(v6a == ['허리업!'] and spy(p3c)['clips'] == ['cheer_hurry.mp3'], '6분 루틴: 3분 경과(3분 남음) → 허리업!', v6a)
    clear_spy(p3c)
    p3c.clock.fast_forward(2 * 60 * 1000)
    p3c.wait_for_timeout(300)
    v6 = voice_of(p3c)
    check(v6 == ['스퍼트!'] and spy(p3c)['clips'] == ['cheer_spurt.mp3'], '6분 루틴: 5분 경과(1분 남음) → 1분 남음(스퍼트!)만 재생(우선)', v6)
    check(not [x for x in v6 if x in CHEER5_TEXTS], '6분 루틴: 5분 경과 응원 멘트는 생략', v6)
    clear_spy(p3c)
    p3c.clock.fast_forward(65 * 1000)
    p3c.wait_for_timeout(300)
    v6_end = voice_of(p3c)
    check(v6_end == ['타임업!'] and spy(p3c)['clips'] == ['end_timeup.mp3'], '6분 경과 → 종료 타임업!(중복·지연 응원 없음)', v6_end)
    ctx3c.close()

    # (d) 4분 루틴: 1분 경과(3분 남음) → 허리업, 3분 경과(1분 남음) → 스퍼트 (5분 경과 응원 없음)
    ctx4, p4 = new_page(browser)
    set_routine_min(p4, 'k1r2', 4)
    clear_spy(p4)
    start_click(p4)
    p4.wait_for_timeout(200)
    clear_spy(p4)
    p4.clock.fast_forward(60 * 1000)
    p4.wait_for_timeout(300)
    v4a = voice_of(p4)
    check(v4a == ['허리업!'] and spy(p4)['clips'] == ['cheer_hurry.mp3'], '4분 루틴: 1분 경과(3분 남음) → 허리업!', v4a)
    clear_spy(p4)
    p4.clock.fast_forward(2 * 60 * 1000)
    p4.wait_for_timeout(300)
    v4b = voice_of(p4)
    check(v4b == ['스퍼트!'] and spy(p4)['clips'] == ['cheer_spurt.mp3'], '4분 루틴: 3분 경과(1분 남음) → 스퍼트!', v4b)
    clear_spy(p4)
    p4.clock.fast_forward(60 * 1000)
    p4.wait_for_timeout(300)
    v4c = voice_of(p4)
    check(v4c == ['타임업!'] and spy(p4)['clips'] == ['end_timeup.mp3'], '4분 루틴 종료 타임업!', v4c)
    ctx4.close()

    # (e) 3분 루틴: 총 시간 4분 미만 → 허리업 없음 · 2분 경과(1분 남음) 스퍼트 → 종료
    ctx4b, p4b = new_page(browser)
    set_routine_min(p4b, 'k1r2', 3)
    clear_spy(p4b)
    start_click(p4b)
    p4b.wait_for_timeout(200)
    clear_spy(p4b)
    p4b.clock.fast_forward(60 * 1000)
    p4b.wait_for_timeout(300)
    v3a = voice_of(p4b)
    check(v3a == [], '3분 루틴: 1분 경과(2분 남음) → 허리업·응원 없음 (총 시간 4분 미만 가드)', v3a)
    clear_spy(p4b)
    p4b.clock.fast_forward(60 * 1000)
    p4b.wait_for_timeout(300)
    v3b = voice_of(p4b)
    check(v3b == ['스퍼트!'] and spy(p4b)['clips'] == ['cheer_spurt.mp3'], '3분 루틴: 2분 경과(1분 남음) → 스퍼트!', v3b)
    clear_spy(p4b)
    p4b.clock.fast_forward(60 * 1000)
    p4b.wait_for_timeout(300)
    v3c = voice_of(p4b)
    check(v3c == ['타임업!'] and spy(p4b)['clips'] == ['end_timeup.mp3'], '3분 루틴 종료 타임업!', v3c)
    ctx4b.close()

    ctx5, p5 = new_page(browser)
    set_routine_min(p5, 'k1r2', 1)
    clear_spy(p5)
    start_click(p5)
    p5.wait_for_timeout(200)
    clear_spy(p5)
    p5.clock.fast_forward(60 * 1000)
    p5.wait_for_timeout(300)
    v1m = voice_of(p5)
    check(v1m == ['타임업!'] and spy(p5)['clips'] == ['end_timeup.mp3'], '1분 루틴: 2분 미만이라 허리업·스퍼트·응원 없이 종료만', v1m)
    ctx5.close()

    # ================================================================ 10) 세로 모바일 390×844
    print('\n=== 10) 세로 모바일 390×844 ===')
    ctx6, mp = new_page(browser, 390, 844, device_scale_factor=2, is_mobile=True, has_touch=True)
    clear_spy(mp)
    mp.locator('.kidcol.active .rt[data-rid="k1r2"] .rt-act').click()
    sm = spy(mp)
    vm = voice_of(mp)
    check(sm['clips'] == ['start_letsgo.mp3'] and sm['hz'] == [659, 880, 1319], '모바일 390: 클릭 즉시 클립(레츠고!) + 상승 3음', '%s / %s' % (sm['clips'], sm['hz']))
    check(vm == ['레츠고!'], '모바일 390: 1단어 시작 멘트', vm)
    clear_spy(mp)
    mp.clock.fast_forward(5 * 60 * 1000)
    mp.wait_for_timeout(300)
    vm5 = voice_of(mp)
    check(vm5 == ['힘내!'] and spy(mp)['clips'] == ['cheer_fight.mp3'] and spy(mp)['hz'] == [880, 1175], '모바일 390: 5분 경과 응원 힘내! 클립 + 딩동 (v32)', '%s / %s' % (vm5, spy(mp)['hz']))
    clear_spy(mp)
    mp.clock.fast_forward(22 * 60 * 1000)
    mp.wait_for_timeout(300)
    vm3 = voice_of(mp)
    check(vm3 == ['허리업!'] and spy(mp)['clips'] == ['cheer_hurry.mp3'] and spy(mp)['hz'] == [988, 1319, 988, 1319], '모바일 390: 3분 남음 허리업! 클립 + 독촉 효과음 (v32)', '%s / %s' % (vm3, spy(mp)['hz']))
    ctx6.close()

    # ================================================================ 11) 보상 제한 시간 경과 후에도 시작 음성·효과음 재생 (V1.4.6 회귀 · V1.5 시계 제거 반영)
    print('\n=== 11) 보상 제한 시간이 지난 뒤 [▶ 시작] 음성/효과음 재생 (회귀) ===')
    ctx7, p7 = new_page(browser)
    # (a) V1.5: 아이 카드 안 동그리 시계(.kdial/.dial-slice)는 완전히 제거됐고, 12시간제 시계는 상단 헤더 1곳뿐
    check(p7.locator('#board .kdial').count() == 0 and p7.locator('#board .dial-slice').count() == 0, 'V1.5: 아이 카드 안 시계(.kdial/.dial-slice) 0개', p7.locator('#board .kdial').count())
    check(p7.locator('#board .kclock').count() == 0 and p7.locator('#board [data-dialtime]').count() == 0, 'V1.5: 아이 카드 안 전자시계 0개', p7.locator('#board .kclock').count())
    hh = p7.inner_text('#clockHM')
    pk7 = p7.evaluate("() => { const am = document.querySelector('#clockAm'), pm = document.querySelector('#clockPm'); return { am: am.textContent, pm: pm.textContent, on: (am.classList.contains('on') ? '오전' : (pm.classList.contains('on') ? '오후' : '')) }; }")
    check((':' in hh) and (not hh.startswith('0')) and int(hh.split(':')[0]) <= 12 and pk7['am'] == '오전' and pk7['pm'] == '오후' and pk7['on'] in ('오전', '오후'), 'V1.6: 헤더 시계는 12시간제 + 오전(위)/오후(아래) 세로 스택', hh + ' ' + str(pk7))

    # (b) 첫 시작 → 30분 제한 시간 종료(보상 마감) → 완료(0P) → [↩ 취소] → 다시 시작(v32: 단일 버튼)
    clear_spy(p7)
    start_click(p7, 'k1', 'k1r2')
    p7.wait_for_timeout(120)
    p7.clock.fast_forward(31 * 60 * 1000)
    p7.wait_for_timeout(300)
    dead = p7.evaluate("() => { const st = JSON.parse(localStorage.getItem('fd_state_v1')); const k = st.kids[0]; return Object.keys(k.reward.missions).length; }")
    check(dead >= 1, '보상 미션 제한 시간 기록 생성', dead)
    clear_spy(p7)
    done_click(p7, 'k1', 'k1r2')   # 시간 끝(timeup) → 단일 버튼(아이콘) 탭 = 완료 (보상 0P)
    p7.wait_for_timeout(250)
    v_done_re0 = voice_of(p7)
    check(len(v_done_re0) == 1 and v_done_re0[0] in DONE_NEXT_TEXTS, '제한 시간 종료 후 완료 → 칭찬 음성 1단어 재생', v_done_re0)
    check('제한 시간 보상은 0P' in p7.inner_text('#toast'), '완료 토스트: 제한 시간 보상은 0P', p7.inner_text('#toast'))
    p7.locator(row_sel('k1', 'k1r2') + ' .rt-undo').click()   # 엄마 모드 완료 취소 → 대기(START) 복귀
    p7.wait_for_timeout(200)
    clear_spy(p7)
    start_click(p7, 'k1', 'k1r2')
    p7.wait_for_timeout(120)
    s_re = spy(p7)
    v_re = voice_of(p7)
    check(len(s_re['clips']) == 1 and s_re['clips'][0] in ('start_letsgo.mp3', 'start_start.mp3', 'start_go.mp3', 'start_go2.mp3') and s_re['hz'] == [659, 880, 1319],
          '보상 제한 시간이 지난 뒤에도 [▶ START] → MP3 시작 클립 + 상승 3음 효과음 재생', '%s / %s' % (s_re['clips'], s_re['hz']))
    check(len(v_re) == 1 and v_re[0] in START_TEXTS, '보상 제한 시간이 지난 뒤에도 [▶ START] 1단어 시작 멘트', v_re)
    check('running' in (p7.locator('.kidcol[data-kid="k1"] .rt[data-rid="k1r2"]').get_attribute('class') or ''), '제한 시간 경과 후 [▶ START] → 타이머 시작(진행 중 아이콘 상태)')
    check('시작!' in p7.inner_text('#toast') and '오늘 보상은 이미 끝났어' in p7.inner_text('#toast'), '안내 토스트: 새 타이머 시작 + 오늘 보상은 끝남 안내', p7.inner_text('#toast'))
    tm_re0 = p7.locator('.kidcol[data-kid="k1"] .rt[data-rid="k1r2"] .rt-timer').inner_text()
    p7.clock.fast_forward(3000); p7.wait_for_timeout(300)
    tm_re1 = p7.locator('.kidcol[data-kid="k1"] .rt[data-rid="k1r2"] .rt-timer').inner_text()
    check(tm_re0 != tm_re1, '다시 시작한 타이머 카운트다운 진행', '%s → %s' % (tm_re0, tm_re1))
    # (c) 그 상태(진행 중 아이콘)에서 한 번 더 탭 → 완료: 칭찬 음성·클립 재생 (포인트만 0P)
    clear_spy(p7)
    done_click(p7, 'k1', 'k1r2')
    p7.wait_for_timeout(250)
    v_done_re = voice_of(p7)
    check(len(v_done_re) == 1 and v_done_re[0] in DONE_NEXT_TEXTS, '제한 시간 경과 후 완료도 칭찬 음성 1단어 재생', v_done_re)
    check('제한 시간 보상은 0P' in p7.inner_text('#toast'), '완료 토스트: 제한 시간 보상은 0P', p7.inner_text('#toast'))
    ctx7.close()

    # ================================================================ 12) iPad 3 ES5 호환판(ipad.html) 시작 음성·효과음 (회귀)
    print('\n=== 12) iPad 3 ES5 호환판(ipad.html): [▶ 시작]·[▶ 바로 시작]·[완료] 음성/효과음 ===')
    ctx8 = browser.new_context(viewport={'width': 1024, 'height': 768}, locale='ko-KR', timezone_id='Asia/Seoul')
    ctx8.add_init_script(SPY)
    ctx8.add_init_script("try { if (!localStorage.getItem('fd_state_v1')) localStorage.setItem('fd_state_v1', JSON.stringify({ v: 1, momItems: [], ui: { mode: 'mom' } })); } catch (e) {}")
    p8 = ctx8.new_page()
    attach(p8, 'ipad-audio')
    p8.clock.install(time=T0)
    p8.goto(URL + 'ipad.html', wait_until='networkidle')
    p8.wait_for_timeout(700)
    fix_random(p8)
    clear_spy(p8)
    # 첫 터치: 화면 아무 곳이나 톡 → Web Audio unlock(무음 1샘플 BufferSource) + MP3 19종 디코딩 시작
    p8.click('#clockDate')
    dec_ok = wait_decoded(p8, 19)
    s_un = p8.evaluate("() => ({ bufUnlock: window.__unlockBufs.length, decodeOk: window.__decodeOk || 0, decodeFail: window.__decodeFail || 0 })")
    check(s_un['bufUnlock'] >= 1, 'ipad.html: 첫 터치에서 Web Audio 무음 1샘플 BufferSource 재생(unlock)', s_un)
    check(s_un['decodeOk'] >= 19 and s_un['decodeFail'] == 0, 'ipad.html: MP3 19종 XHR arraybuffer → decodeAudioData(콜백) 디코딩 완료 19/19', s_un)
    clear_spy(p8)
    start_click(p8, 'k1', 'k1r2')
    s_ip = spy(p8)
    v_ip = voice_of(p8)
    check(s_ip['clips'] == ['start_letsgo.mp3'] and s_ip['hz'] == [659, 880, 1319], 'ipad.html: [▶ 시작] 클릭 즉시 MP3 클립(레츠고!) + 상승 3음 효과음', '%s / %s' % (s_ip['clips'], s_ip['hz']))
    check(s_ip['clipSrc'] and all(c['via'] == 'webaudio' for c in s_ip['clipSrc']), 'ipad.html: MP3 클립은 HTMLAudioElement 가 아니라 Web Audio BufferSource 로 재생', s_ip['clipSrc'])
    check(v_ip == ['레츠고!'], 'ipad.html: [▶ 시작] 1단어 시작 멘트', v_ip)
    check(s_ip['unlock'] == 0, 'ipad.html: HTMLAudioElement 잠금 해제(<audio>.play) 미사용', s_ip['unlock'])
    # 30분 제한 시간 종료(timeup) → 단일 버튼(아이콘) 탭 = 완료 (보상 0P) → 엄마 모드 [↩ 취소] → 다시 시작
    p8.clock.fast_forward(31 * 60 * 1000); p8.wait_for_timeout(300)
    clear_spy(p8)
    done_click(p8, 'k1', 'k1r2')
    p8.wait_for_timeout(250)
    v_ipd = voice_of(p8)
    check(len(v_ipd) == 1 and v_ipd[0] in DONE_NEXT_TEXTS, 'ipad.html: v32 단일 버튼 — 시간 끝 후 한 번 더 탭 = 완료 · 칭찬 1단어 멘트 재생', v_ipd)
    check('제한 시간 보상은 0P' in p8.inner_text('#toast'), 'ipad.html: 제한 시간 종료 후 완료 토스트(0P)', p8.inner_text('#toast'))
    p8.locator(row_sel('k1', 'k1r2') + ' .rt-undo').click()
    p8.wait_for_timeout(200)
    clear_spy(p8)
    start_click(p8, 'k1', 'k1r2')
    p8.wait_for_timeout(120)
    s_ip2 = spy(p8)
    v_ip2 = voice_of(p8)
    check(len(s_ip2['clips']) == 1 and s_ip2['clips'][0].startswith('start_') and s_ip2['hz'] == [659, 880, 1319], 'ipad.html: 보상 제한 시간이 지난 뒤에도 [▶ START] 시작 클립 + 상승 3음', '%s / %s' % (s_ip2['clips'], s_ip2['hz']))
    check(len(v_ip2) == 1 and v_ip2[0] in START_TEXTS, 'ipad.html: 제한 시간 경과 후 [▶ START] 1단어 시작 멘트', v_ip2)
    # 진행 중 아이콘 상태에서 한 번 더 탭 → 완료 칭찬 음성
    clear_spy(p8)
    done_click(p8, 'k1', 'k1r2')
    p8.wait_for_timeout(250)
    v_ipd2 = voice_of(p8)
    check(len(v_ipd2) == 1 and v_ipd2[0] in DONE_NEXT_TEXTS, 'ipad.html: 진행 중 아이콘 탭 = 완료 · 칭찬 1단어 멘트 재생', v_ipd2)
    # V1.5: ipad.html 도 아이 카드 안 시계 제거 · 헤더 12시간 시계 1곳
    check(p8.locator('#board .kdial').count() == 0 and p8.locator('#board .dial-slice').count() == 0, 'ipad.html V1.5: 아이 카드 안 시계 0개', p8.locator('#board .kdial').count())
    hh8 = p8.inner_text('#clockHM')
    pk8 = p8.evaluate("() => { const am = document.querySelector('#clockAm'), pm = document.querySelector('#clockPm'); return { am: am.textContent, pm: pm.textContent, on: (am.classList.contains('on') ? '오전' : (pm.classList.contains('on') ? '오후' : '')) }; }")
    check((':' in hh8) and (not hh8.startswith('0')) and int(hh8.split(':')[0]) <= 12 and pk8['am'] == '오전' and pk8['pm'] == '오후' and pk8['on'] in ('오전', '오후'), 'ipad.html V1.6: 헤더 시계는 12시간제 + 오전(위)/오후(아래) 세로 스택', hh8 + ' ' + str(pk8))
    ctx8.close()

    browser.close()

app_server.shutdown()

# ================================================================ 13) 음성 멘트 전수 검사(이름/호칭·긴 문장 제거)
print('\n=== 13) 음성 멘트 전수 검사 ===')
seen_unique = sorted(set(VOICES_SEEN))
bad_names = [x for x in seen_unique if x and any(k in x for k in ['첫째', '둘째', '엄마,', '님', '야,'])]
bad_long = [x for x in seen_unique if x and len(x) > 12]
check(len(seen_unique) >= 6, '관찰된 음성 멘트 종류', seen_unique)
check(len(bad_names) == 0, '모든 음성 멘트에 이름·호칭 없음 (첫째/둘째/엄마, 등 0건)', bad_names)
check(len(bad_long) == 0, '모든 음성 멘트가 짧은 1단어·초단문(12자 이하)', [x for x in seen_unique if x and len(x) > 12])
check(all(len(x) <= 10 for x in seen_unique if x), '음성 멘트 최대 길이 10자 이내', max(len(x) for x in seen_unique if x) if seen_unique else 0)
# 소스에 옛 긴 문장 멘트가 남아 있지 않은지
app_src = open(os.path.join(ROOT, 'src', 'app.js'), encoding='utf-8').read()
old_phrases = ['미션 시작!', '챌린지 스타트!', '미션 오픈!', '미션 클리어!', '완전 잘했어', '엄마, ']
leftover = [x for x in old_phrases if x in app_src]
check(leftover == [], 'app.js 에 옛 긴 TTS 문장 잔여 0건', leftover)

print('\nconsole errors:', len(console_errors), console_errors[:5])
print('page errors:', len(page_errors), page_errors[:5])
check(len(console_errors) == 0 and len(page_errors) == 0, '콘솔 에러 0건 (console.error + pageerror)', str(console_errors[:3]) + str(page_errors[:3]))

passed = sum(1 for r in RESULTS if r[0])
failed = [r for r in RESULTS if not r[0]]
print('\n================ START VOICE RESULT: %d/%d PASS ================' % (passed, len(RESULTS)))
for ok, label, extra in failed:
    print('  FAIL:', label, '→', extra)

with open(os.path.join(OUT, 'start_voice_report.txt'), 'w', encoding='utf-8') as f:
    f.write('우리집 가족 대시보드 · 게임 미션 톤 1단어 음성(MP3 클립) 검증 (Playwright)\n통과 %d / %d\n\n' % (passed, len(RESULTS)))
    for ok, label, extra in RESULTS:
        f.write(('PASS  ' if ok else 'FAIL  ') + label + (('  → ' + str(extra)) if extra else '') + '\n')
    f.write('\nconsole errors: %d\npage errors: %d\n' % (len(console_errors), len(page_errors)))

sys.exit(0 if not failed else 1)
