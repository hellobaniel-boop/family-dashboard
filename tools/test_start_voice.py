# -*- coding: utf-8 -*-
"""우리집 가족 대시보드 · 게임 미션 톤 음성(TTS) 검증 스크립트
실행:
  LD_LIBRARY_PATH=/workspace/.chromedeps/usr/lib/x86_64-linux-gnu python3 work/family-tablet-dashboard/tools/test_start_voice.py
검증 항목:
  1) ▶ 시작 클릭 즉시(동기) speechSynthesis.cancel() → speak() · 게임 미션 톤 4종 랜덤(직전과 안 겹침) + 3음 스타트 효과음
  2) ■ 그만 → 다시 시작(재개) 멘트 "숙제 미션 다시 출발! 레츠고!"
  3) 소리 OFF / TTS OFF → speak 미호출
  4) 30분 루틴 4단계: ① 시작 → ② 5분 경과 응원 → ③ 1분 남음 스퍼트 → ④ 종료 클리어 (각 1회 · 중복 없음)
  5) 완료 칭찬(남은 미션 있음 3종 랜덤) · 완료 취소는 말하지 않음 · 오늘 전부 클리어 멘트 · 1점 적립
  6) 6분 루틴: 5분 경과·1분 남음이 같은 틱에 겹치면 1분 남음 우선 / 5분·1분 루틴 경계
  7) 세로 모바일 390×844에서도 동일 동작 · 콘솔 에러 0건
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

SPY = r"""
(() => {
  window.__ttsCalls = [];
  window.__oscHz = [];
  const fakeSynth = {
    speaking: false, pending: false, paused: false, onvoiceschanged: null,
    speak(u) {
      window.__ttsCalls.push({
        type: 'speak', text: u.text, lang: u.lang, rate: u.rate, pitch: u.pitch,
        voice: u.voice ? (u.voice.name || '') : '', voiceLang: u.voice ? (u.voice.lang || '') : '',
        t: performance.now()
      });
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
  } catch (e) {}
})();
"""


def start_re(minutes='30'):
    return re.compile(r'^첫째야, 숙제 (미션 시작! %s분 레츠고!|챌린지 스타트! 준비, 출발!|미션 오픈! 클리어하러 가자!|타임! %s분 화이팅, 레츠고!)$' % (minutes, minutes))


CHEER5_RE = re.compile(r'^첫째야, (조금만 더 힘내! \d+분 남았어!|시간이 얼마 안 남았어! 허리업!|멋지게 달리고 있어! 끝까지 화이팅!)$')
SPRINT1_RE = re.compile(r'^첫째야, (1분 남았어! 마지막 스퍼트, 허리업!|시간이 얼마 안 남았어! 거의 다 왔어!)$')
DONE_NEXT_RE = re.compile(r'^첫째야, (잘했어! (\d+)점 획득! 다음 미션도 도전해 봐!|우와 미션 클리어! (\d+)점 획득! 다음 미션도 레츠고!|최고야! (\d+)점 획득! 이제 다음 미션 가보자!)$')
DONE_ALL_RE = re.compile(r'^첫째야, 대박! (\d+)점 획득! 오늘 미션 전부 클리어! 완전 멋져!$')
CLEAR_RE = re.compile(r'^첫째야, 숙제 미션 클리어! 완전 잘했어!$')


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

T0 = datetime.datetime(2026, 12, 22, 10, 35, 20)

console_errors = []
page_errors = []


def attach(page, tag):
    page.on('console', lambda m: console_errors.append((tag, m.text)) if m.type == 'error' else None)
    page.on('pageerror', lambda e: page_errors.append((tag, str(e))))


def clear_spy(page):
    page.evaluate("() => { window.__ttsCalls.length = 0; window.__oscHz.length = 0; }")


def spy(page):
    return page.evaluate("() => ({ calls: window.__ttsCalls.slice(), hz: window.__oscHz.map(o => Math.round(o.frequency.value)) })")


def speaks_of(page):
    return [c['text'] for c in spy(page)['calls'] if c.get('type') == 'speak']


def start_click(page, kid='k1', rid='k1r2'):
    page.locator('.kidcol[data-kid="%s"] .rt[data-rid="%s"] .rt-start' % (kid, rid)).click()


def done_click(page, kid='k1', rid='k1r2'):
    page.locator('.kidcol[data-kid="%s"] .rt[data-rid="%s"] .rt-done' % (kid, rid)).click()


def reset_row_clean(page, kid='k1', rid='k1r2'):
    """진행/일시정지를 지우고 완료 표시 원복(완료 → 다시 완료 취소)."""
    done_click(page, kid, rid)
    page.wait_for_timeout(90)
    done_click(page, kid, rid)
    page.wait_for_timeout(90)


def set_routine_min(page, rid, mins):
    page.click('#btnSettings'); page.wait_for_timeout(250)
    inp = page.locator('input[data-rf="min"][data-rid="%s"]' % rid)
    inp.fill(str(mins))
    inp.dispatch_event('change')
    page.wait_for_timeout(200)
    page.click('#settingsClose'); page.wait_for_timeout(200)


def set_points_per_done(page, n):
    page.click('#btnSettings'); page.wait_for_timeout(250)
    page.click('#settingsTabs button[data-stab="family"]'); page.wait_for_timeout(250)
    inp = page.locator('input[data-set="pointsPerDone"]')
    check(inp.get_attribute('min') == '1', '포인트 단위 입력 min="1" (1점 입력 가능)', inp.get_attribute('min'))
    inp.fill(str(n))
    inp.dispatch_event('change')
    page.wait_for_timeout(200)
    page.click('#settingsClose'); page.wait_for_timeout(200)


def new_page(browser, w=1280, h=800, **kw):
    ctx = browser.new_context(viewport={'width': w, 'height': h}, locale='ko-KR', timezone_id='Asia/Seoul', **kw)
    ctx.add_init_script(SPY)
    page = ctx.new_page()
    attach(page, 'p%d' % (len(RESULTS) % 97))
    page.clock.install(time=T0)
    page.goto(URL, wait_until='networkidle')
    page.wait_for_timeout(800)
    return ctx, page


with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, args=['--no-sandbox', '--disable-dev-shm-usage'])

    # ================================================================ 1) 시작 멘트 · 즉시 재생
    print('\n=== 1) ▶ 시작 클릭 즉시 음성 안내 ===')
    ctx, page = new_page(browser)
    row = page.locator('.kidcol[data-kid="k1"] .rt[data-rid="k1r2"]')
    clear_spy(page)
    start_click(page)  # 대기 없이 클릭 직후 바로 확인 → 동기 호출 증명
    s = spy(page)
    speaks = [c for c in s['calls'] if c.get('type') == 'speak']
    check(len(speaks) == 1, '▶ 시작 클릭 직후(대기 0) speak 1회 동기 호출', [(c.get('type'), c.get('text', '')) for c in s['calls']])
    t = speaks[0] if speaks else {}
    check(bool(start_re('30').match(t.get('text', ''))), '게임 미션 톤 시작 멘트(4종 중 1개) 정확', t.get('text', ''))
    check(t.get('lang') == 'ko-KR' and t.get('voiceLang') == 'ko-KR', '한국어 설정(ko-KR) + 한국어 보이스 우선 선택', '%s / %s (%s)' % (t.get('lang'), t.get('voiceLang'), t.get('voice')))
    order = [c.get('type') for c in s['calls']]
    check(order == ['cancel', 'speak'], 'speechSynthesis.cancel() → speak() 동기 순서', order)
    check(s['hz'] == [659, 880, 1319], '게임 스타트 상승 3음 효과음(659·880·1319Hz)', s['hz'])
    check('▶ 첫째 숙제 시작! 30분' in page.inner_text('#toast'), '시작 토스트', page.inner_text('#toast'))
    page.screenshot(path=os.path.join(OUT, 'start_voice_1280.png'))

    tm0 = row.locator('.rt-timer').inner_text()
    page.clock.fast_forward(5000)
    page.wait_for_timeout(300)
    tm1 = row.locator('.rt-timer').inner_text()
    check('running' in (row.get_attribute('class') or '') and tm1 != tm0, '타이머 카운트다운 감소', '%s → %s' % (tm0, tm1))

    # ================================================================ 2) 멈춤 → 재개 멘트
    print('\n=== 2) ■ 그만 → 다시 시작(재개) 멘트 ===')
    clear_spy(page)
    start_click(page)  # 그만
    page.wait_for_timeout(200)
    s_stop = spy(page)
    check('running' not in (row.get_attribute('class') or ''), '다시 누르면 타이머 멈춤', row.get_attribute('class'))
    check(not [c for c in s_stop['calls'] if c.get('type') == 'speak'], '멈출 때는 시작 멘트를 읽지 않음', [c.get('type') for c in s_stop['calls']])
    clear_spy(page)
    start_click(page)  # 재개
    s_res = spy(page)
    speaks_r = [c for c in s_res['calls'] if c.get('type') == 'speak']
    check(len(speaks_r) == 1 and speaks_r[0].get('text') == '숙제 미션 다시 출발! 레츠고!', '재개 멘트 "숙제 미션 다시 출발! 레츠고!"', speaks_r[0].get('text') if speaks_r else str(s_res['calls']))
    check(s_res['hz'] == [659, 880, 1319], '재개 때도 게임 스타트 효과음', s_res['hz'])

    # ================================================================ 3) 랜덤 순환(직전과 안 겹침)
    print('\n=== 3) 시작 멘트 랜덤 순환(직전과 겹치지 않음) ===')
    texts = []
    for i in range(8):
        reset_row_clean(page)
        clear_spy(page)
        start_click(page)
        sp = speaks_of(page)
        texts.append(sp[0] if sp else '')
    check(all(start_re('30').match(x) for x in texts), '8회 모두 4종 템플릿에 맞음', texts[:3])
    check(all(texts[i] != texts[i - 1] for i in range(1, len(texts))), '직전 시작 멘트와 절대 겹치지 않음', texts)
    check(len(set(texts)) >= 3, '여러 멘트가 고르게 순환', 'distinct=%d' % len(set(texts)))

    # ================================================================ 4) 소리/TTS OFF
    print('\n=== 4) 소리 OFF · TTS OFF ===')
    reset_row_clean(page)
    page.click('#btnSound')
    page.wait_for_timeout(150)
    clear_spy(page)
    start_click(page)
    s_off = spy(page)
    check(not [c for c in s_off['calls'] if c.get('type') == 'speak'] and s_off['hz'] == [], '소리 OFF → 효과음·TTS 모두 재생 안 함', '%s / hz=%s' % ([c.get('type') for c in s_off['calls']], s_off['hz']))
    page.click('#btnSound')
    page.wait_for_timeout(150)
    reset_row_clean(page)
    page.click('#btnSettings'); page.wait_for_timeout(250)
    page.click('#settingsTabs button[data-stab="display"]'); page.wait_for_timeout(250)
    check('미션 클리어' in page.inner_text('#settingsBody'), '설정 안내 예시 문구가 게임 톤으로 갱신', '미션 클리어' in page.inner_text('#settingsBody'))
    page.locator('input[data-set="tts"]').click(); page.wait_for_timeout(200)
    page.click('#settingsClose'); page.wait_for_timeout(200)
    clear_spy(page)
    start_click(page)
    s_ttsoff = spy(page)
    check(not [c for c in s_ttsoff['calls'] if c.get('type') == 'speak'] and len(s_ttsoff['hz']) == 3, 'TTS OFF → 효과음은 나고 음성만 생략', 'hz=%s speak=%d' % (s_ttsoff['hz'], len([c for c in s_ttsoff['calls'] if c.get('type') == 'speak'])))
    page.click('#btnSettings'); page.wait_for_timeout(200)
    page.click('#settingsTabs button[data-stab="display"]'); page.wait_for_timeout(200)
    page.locator('input[data-set="tts"]').click(); page.wait_for_timeout(150)
    page.click('#settingsClose'); page.wait_for_timeout(200)

    # ================================================================ 5) 30분 루틴 4단계 라이프사이클
    print('\n=== 5) 30분 루틴: ① 시작 → ② 5분 경과 → ③ 1분 남음 → ④ 종료 클리어 ===')
    reset_row_clean(page)
    clear_spy(page)
    page.evaluate("() => { window.__origRandom = Math.random; Math.random = () => 0; }")
    start_click(page)
    page.wait_for_timeout(300)
    st0 = speaks_of(page)
    check(len(st0) == 1 and bool(start_re('30').match(st0[0])), '① 시작 멘트', st0)

    # ② 5분 경과 (5:00 경과 → 25분 남음)
    clear_spy(page)
    page.clock.fast_forward(5 * 60 * 1000)
    page.wait_for_timeout(300)
    s5 = spy(page)
    sp5 = [c['text'] for c in s5['calls'] if c.get('type') == 'speak']
    check(len(sp5) == 1 and bool(CHEER5_RE.match(sp5[0])), '② 5분 경과 응원 멘트 1회', sp5)
    check(sp5 == ['첫째야, 조금만 더 힘내! 25분 남았어!'], '5분 경과 시 남은 분 계산(25분 남았어)', sp5)
    check(s5['hz'] == [880, 1175], '5분 경과 응원 딩동 효과음(880·1175Hz)', s5['hz'])
    check('🔥' in page.inner_text('#calloutText') and bool(CHEER5_RE.match(page.inner_text('#calloutText').replace('🔥 ', ''))), '상단 배너에 응원 문구 표시', page.inner_text('#calloutText'))
    check('🔥' in page.inner_text('#toast'), '카드 토스트에 응원 문구 표시', page.inner_text('#toast'))
    page.screenshot(path=os.path.join(OUT, 'cheer5_banner_1280.png'))
    # 5분 응원 중복 방지
    clear_spy(page)
    page.clock.fast_forward(30 * 1000)
    page.wait_for_timeout(200)
    check(len(speaks_of(page)) == 0, '5분 경과 응원은 루틴당 딱 1회(중복 없음)', speaks_of(page))

    # ③ 1분 남음 (경과 29:00까지 → 23분 30초 더)
    clear_spy(page)
    page.clock.fast_forward(23 * 60 * 1000 + 30 * 1000)
    page.wait_for_timeout(300)
    s1 = spy(page)
    sp1 = [c['text'] for c in s1['calls'] if c.get('type') == 'speak']
    check(len(sp1) == 1 and bool(SPRINT1_RE.match(sp1[0])), '③ 1분 남음 마지막 스퍼트 멘트 1회', sp1)
    check(sp1 == ['첫째야, 1분 남았어! 마지막 스퍼트, 허리업!'], '스퍼트 멘트 정확 일치', sp1)
    check(s1['hz'] == [1047, 1319, 1568], '1분 남음 스퍼트 효과음(딩동딩)', s1['hz'])
    check('🏁' in page.inner_text('#calloutText'), '상단 배너에 스퍼트 문구', page.inner_text('#calloutText'))
    # 스퍼트 중복 방지
    clear_spy(page)
    page.clock.fast_forward(20 * 1000)
    page.wait_for_timeout(200)
    check(len(speaks_of(page)) == 0, '1분 스퍼트는 루틴당 딱 1회(중복 없음)', speaks_of(page))

    # ④ 종료 → 클리어 TTS
    clear_spy(page)
    page.clock.fast_forward(40 * 1000)
    page.wait_for_timeout(400)
    s_end = spy(page)
    sp_end = [c['text'] for c in s_end['calls'] if c.get('type') == 'speak']
    check(len(sp_end) == 1 and bool(CLEAR_RE.match(sp_end[0])), '④ 종료 TTS "첫째야, 숙제 미션 클리어! 완전 잘했어!"', sp_end)
    check('timeup' in (row.get_attribute('class') or ''), '종료 → 완료 버튼 timeup 펄스', row.get_attribute('class'))
    check('시간 끝' in page.inner_text('#calloutText'), '종료 배너', page.inner_text('#calloutText'))
    page.screenshot(path=os.path.join(OUT, 'start_voice_timer_end_1280.png'))

    # ================================================================ 6) 완료 칭찬 TTS
    print('\n=== 6) 완료 칭찬 TTS(남은 미션 있음 / 취소 / 전체 클리어) ===')
    clear_spy(page)
    done_click(page)
    page.wait_for_timeout(300)
    s_done = spy(page)
    sp_done = [c['text'] for c in s_done['calls'] if c.get('type') == 'speak']
    check(len(sp_done) == 1 and bool(DONE_NEXT_RE.match(sp_done[0])), '완료(남은 미션 있음) → 칭찬 3종 랜덤 + 10점', sp_done)
    check('10점 획득' in (sp_done[0] if sp_done else ''), '실제 설정 점수(10점) 반영', sp_done[0] if sp_done else '')
    kp = page.locator('.kidcol[data-kid="k1"] .kpoints').inner_text().replace('\n', ' ')
    check('10 P' in kp and page.locator('.kidcol[data-kid="k1"] [data-kdone]').inner_text() == '1/4 완료', '완료 → ⭐ 10 P · 1/4 완료', kp)
    # 완료 취소 → 말하지 않음
    clear_spy(page)
    done_click(page)
    page.wait_for_timeout(300)
    s_undo = spy(page)
    check(not [c for c in s_undo['calls'] if c.get('type') == 'speak'], '완료 취소(원복) 때는 말하지 않음', [c.get('type') for c in s_undo['calls']])
    # 다시 완료 (다음 대화와 겹치지 않게 다른 문구인지)
    clear_spy(page)
    done_click(page)
    page.wait_for_timeout(250)
    sp_done2 = speaks_of(page)
    check(len(sp_done2) == 1 and bool(DONE_NEXT_RE.match(sp_done2[0])) and sp_done2[0] != sp_done[0], '연속 완료 칭찬 문구가 직전과 다름', sp_done2)
    page.evaluate("() => { Math.random = window.__origRandom; }")
    ctx.close()

    # ================================================================ 7) 오늘 전부 클리어 · 1점 적립
    print('\n=== 7) 오늘 미션 전부 클리어 · 1점 적립 ===')
    ctx2, p2 = new_page(browser)
    set_points_per_done(p2, 1)
    # 첫째 루틴 4개 중 3개 완료
    for rid in ['k1r1', 'k1r2', 'k1r3']:
        clear_spy(p2)
        done_click(p2, 'k1', rid)
        p2.wait_for_timeout(200)
        spx = speaks_of(p2)
        check(len(spx) == 1 and bool(DONE_NEXT_RE.match(spx[0])) and '1점 획득' in spx[0], '완료(%s) → 1점 획득 칭찬' % rid, spx)
    kp2 = p2.locator('.kidcol[data-kid="k1"] .kpoints').inner_text().replace('\n', ' ')
    check('3 P' in kp2, '1점 설정 → 완료 3개 = 3 P 적립', kp2)
    # 마지막 4번째 완료 → 전체 클리어 멘트
    clear_spy(p2)
    done_click(p2, 'k1', 'k1r4')
    p2.wait_for_timeout(300)
    sp_all = speaks_of(p2)
    check(len(sp_all) == 1 and bool(DONE_ALL_RE.match(sp_all[0])) and sp_all[0] == '첫째야, 대박! 1점 획득! 오늘 미션 전부 클리어! 완전 멋져!', '오늘 미션 전부 클리어 → 대박 멘트(1점)', sp_all)
    check(p2.locator('.kidcol[data-kid="k1"] [data-kdone]').inner_text() == '4/4 완료' and '4 P' in p2.locator('.kidcol[data-kid="k1"] .kpoints').inner_text().replace('\n', ' '), '4/4 완료 · ⭐ 4 P', p2.locator('.kidcol[data-kid="k1"] [data-kdone]').inner_text())
    p2.screenshot(path=os.path.join(OUT, 'all_clear_1280.png'))
    ctx2.close()

    # ================================================================ 8) 경계값: 6분(충돌 우선) · 5분 · 1분
    print('\n=== 8) 경계값: 6분 루틴(같은 틱 충돌 → 1분 남음 우선) ===')
    ctx3, p3 = new_page(browser)
    set_routine_min(p3, 'k1r2', 6)
    clear_spy(p3)
    start_click(p3)
    p3.wait_for_timeout(200)
    check(len(speaks_of(p3)) == 1 and bool(start_re('6').match(speaks_of(p3)[0])), '6분 루틴 시작 멘트(6분)', speaks_of(p3))
    clear_spy(p3)
    p3.clock.fast_forward(5 * 60 * 1000)
    p3.wait_for_timeout(300)
    sp6 = speaks_of(p3)
    check(sp6 == ['첫째야, 1분 남았어! 마지막 스퍼트, 허리업!'] or (len(sp6) == 1 and bool(SPRINT1_RE.match(sp6[0]))), '5분 경과·1분 남음 같은 틱 → 1분 남음만 재생(우선)', sp6)
    check(not [x for x in sp6 if CHEER5_RE.match(x)], '같은 틱에서 5분 응원 멘트는 생략', sp6)
    clear_spy(p3)
    p3.clock.fast_forward(65 * 1000)
    p3.wait_for_timeout(300)
    sp6_end = speaks_of(p3)
    check(sp6_end == ['첫째야, 숙제 미션 클리어! 완전 잘했어!'], '6분 경과 → 종료 클리어(중복·지연 응원 없음)', sp6_end)
    ctx3.close()

    print('\n=== 9) 경계값: 5분 루틴(5분 응원 없음) · 1분 루틴(스퍼트 없음) ===')
    ctx4, p4 = new_page(browser)
    set_routine_min(p4, 'k1r2', 5)
    clear_spy(p4)
    start_click(p4)
    p4.wait_for_timeout(200)
    clear_spy(p4)
    p4.clock.fast_forward(4 * 60 * 1000)
    p4.wait_for_timeout(300)
    sp5m = speaks_of(p4)
    check(len(sp5m) == 1 and bool(SPRINT1_RE.match(sp5m[0])), '5분 루틴: 4분 경과(1분 남음)에 스퍼트만', sp5m)
    clear_spy(p4)
    p4.clock.fast_forward(60 * 1000)
    p4.wait_for_timeout(300)
    check(speaks_of(p4) == ['첫째야, 숙제 미션 클리어! 완전 잘했어!'], '5분 루틴 종료 클리어', speaks_of(p4))
    ctx4.close()

    ctx5, p5 = new_page(browser)
    set_routine_min(p5, 'k1r2', 1)
    clear_spy(p5)
    start_click(p5)
    p5.wait_for_timeout(200)
    clear_spy(p5)
    p5.clock.fast_forward(60 * 1000)
    p5.wait_for_timeout(300)
    sp1m = speaks_of(p5)
    check(sp1m == ['첫째야, 숙제 미션 클리어! 완전 잘했어!'], '1분 루틴: 2분 미만이라 스퍼트·응원 없이 종료만', sp1m)
    ctx5.close()

    # ================================================================ 10) 세로 모바일 390×844
    print('\n=== 10) 세로 모바일 390×844 ===')
    ctx6, mp = new_page(browser, 390, 844, device_scale_factor=2, is_mobile=True, has_touch=True)
    clear_spy(mp)
    mp.locator('.kidcol.active .rt[data-rid="k1r2"] .rt-start').click()
    sm = spy(mp)
    sp_m = [c for c in sm['calls'] if c.get('type') == 'speak']
    check(len(sp_m) == 1 and bool(start_re('30').match(sp_m[0].get('text', ''))) and sp_m[0].get('voiceLang') == 'ko-KR',
          '모바일 390: 클릭 즉시 한국어 시작 멘트', sp_m[0].get('text', '') if sp_m else sm['calls'])
    check([c.get('type') for c in sm['calls']] == ['cancel', 'speak'] and sm['hz'] == [659, 880, 1319], '모바일 390: cancel→speak 순서 + 상승 3음', '%s / %s' % ([c.get('type') for c in sm['calls']], sm['hz']))
    clear_spy(mp)
    mp.clock.fast_forward(5 * 60 * 1000)
    mp.wait_for_timeout(300)
    spm5 = speaks_of(mp)
    check(len(spm5) == 1 and bool(CHEER5_RE.match(spm5[0])), '모바일 390: 5분 경과 응원 멘트', spm5)
    ctx6.close()

    browser.close()

app_server.shutdown()

print('\nconsole errors:', len(console_errors), console_errors[:5])
print('page errors:', len(page_errors), page_errors[:5])
check(len(console_errors) == 0 and len(page_errors) == 0, '콘솔 에러 0건 (console.error + pageerror)', str(console_errors[:3]) + str(page_errors[:3]))

passed = sum(1 for r in RESULTS if r[0])
failed = [r for r in RESULTS if not r[0]]
print('\n================ START VOICE RESULT: %d/%d PASS ================' % (passed, len(RESULTS)))
for ok, label, extra in failed:
    print('  FAIL:', label, '→', extra)

with open(os.path.join(OUT, 'start_voice_report.txt'), 'w', encoding='utf-8') as f:
    f.write('우리집 가족 대시보드 · 게임 미션 톤 음성 검증 (Playwright)\n통과 %d / %d\n\n' % (passed, len(RESULTS)))
    for ok, label, extra in RESULTS:
        f.write(('PASS  ' if ok else 'FAIL  ') + label + (('  → ' + str(extra)) if extra else '') + '\n')
    f.write('\nconsole errors: %d\npage errors: %d\n' % (len(console_errors), len(page_errors)))

sys.exit(0 if not failed else 1)
