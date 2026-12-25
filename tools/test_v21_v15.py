# -*- coding: utf-8 -*-
"""우리집 가족 대시보드 V1.5 (sw v22) · 손그림 와이어프레임 개편 검증 (sw v22)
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
  8) v29(sw v29): 미션 한 줄 슬림(68×34·간격 7px) · 아빠 헤더 밴드(달력·전체 보기) · 아이 헤더 21px 통일(3/4 완료 제거) · 포인트 알약 · 영어영상/토도원 O/X+분 · 활동 버튼 이름 변경 · 캘린더 아이콘 가운데
  9) v30(sw v30): 평일/주말/휴일/방학 모드 배지 — 아이 카드 헤더 2곳 제거 → 상단 헤더 '2026년 12월' 바로 옆 1곳 (자동 방학·휴일·주말 반영 · 1024×678·390 폰 · user-select none · v30_ipad_kid_mode_678.png)
  10) v31(sw v31): 아이들 '오늘의 미션' 시간 옆 작은 카테고리 동그라미(rt-cat) 삭제 — [시간] [제목]만 · 간격 7px · 엄마·아빠 일정 점(mt-cat) 유지 (v31_ipad_kid_mode_678.png)
  11) v31(sw v31): 미션 시간·제목 영역 탭 → 미션 상세 팝업(긴 제목 줄바꿈 전체·메모·상태·시작/완료/닫기·백드롭/ESC 닫기·시작/완료 버튼은 팝업 안 열림) (v31_ipad_mission_modal.png)
  12) v32(sw v32): 아이들 '오늘의 미션' 단일 진행 버튼 — START → 아이콘(진행 중) → CLEAR(첫째 핑크·둘째 민트 · disabled) · 팝업 분리 · 긴 제목 공간 확보 · 팝업 버튼 START / ✓ CLEAR / 완료 CLEAR 배지 (v32_ipad_kid_mode_678.png · v32_ipad_btn_states.png)
  13) v33(sw v33): 엄마 모드 복장&준비물 수정 버그 — 폰 세로에서 소프트 키보드가 올라올 때 resize → onOrient 가 renderSupplies 를 불러 인라인 입력칸을 지우던 문제(supWideLast 항상 true) 수정 · 7일 표 모달·카드 편집 유지 · 모달 칸 저장 뒤 ◯ 체크 버튼 유지 · 모달 표 가로 스크롤 (v33_supplies_edit.png · v33_supplies_saved.png)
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


OM_MOCK = json.dumps({'current': {'time': '2026-12-22T15:15', 'temperature_2m': 4.4, 'apparent_temperature': 2.0, 'weather_code': 2, 'relative_humidity_2m': 50}, 'daily': {'temperature_2m_max': [6.6], 'temperature_2m_min': [-3.3], 'precipitation_probability_max': [10]}})


# v37: 기본 엄마 일정이 '일정 없음'으로 바뀌어, 기존 테스트(엄마 체크리스트 4개 전제)는 저장분에 샘플 4개를 심어 둔다
MOM_SEED_JS = 'try { if (!localStorage.getItem(\'fd_state_v1\')) localStorage.setItem(\'fd_state_v1\', "{\\"v\\":1,\\"schemaVersion\\":2,\\"kids\\":[{\\"id\\":\\"k1\\",\\"name\\":\\"첫째\\",\\"call\\":\\"\\",\\"age\\":\\"8세\\",\\"avatar\\":\\"🐰\\",\\"color\\":\\"peach\\",\\"points\\":0,\\"reward\\":{},\\"growth\\":{},\\"pointsU\\":0,\\"u\\":0,\\"plan\\":{\\"morning\\":[{\\"id\\":\\"k1r1\\",\\"time\\":\\"07:30\\",\\"title\\":\\"기상 및 세수\\",\\"min\\":10,\\"category\\":\\"생활\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}],\\"evening\\":[{\\"id\\":\\"k1r3\\",\\"time\\":\\"18:30\\",\\"title\\":\\"저녁 먹기\\",\\"min\\":30,\\"category\\":\\"생활\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1},{\\"id\\":\\"k1r4\\",\\"time\\":\\"19:30\\",\\"title\\":\\"독서\\",\\"min\\":20,\\"category\\":\\"학습\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}],\\"days\\":{\\"mon\\":[{\\"id\\":\\"k1r2\\",\\"time\\":\\"16:00\\",\\"title\\":\\"숙제\\",\\"min\\":30,\\"category\\":\\"학습\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}],\\"tue\\":[{\\"id\\":\\"k1r2\\",\\"time\\":\\"16:00\\",\\"title\\":\\"숙제\\",\\"min\\":30,\\"category\\":\\"학습\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}],\\"wed\\":[{\\"id\\":\\"k1r2\\",\\"time\\":\\"16:00\\",\\"title\\":\\"숙제\\",\\"min\\":30,\\"category\\":\\"학습\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}],\\"thu\\":[{\\"id\\":\\"k1r2\\",\\"time\\":\\"16:00\\",\\"title\\":\\"숙제\\",\\"min\\":30,\\"category\\":\\"학습\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}],\\"fri\\":[{\\"id\\":\\"k1r2\\",\\"time\\":\\"16:00\\",\\"title\\":\\"숙제\\",\\"min\\":30,\\"category\\":\\"학습\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}],\\"sat\\":[{\\"id\\":\\"k1r2\\",\\"time\\":\\"16:00\\",\\"title\\":\\"숙제\\",\\"min\\":30,\\"category\\":\\"학습\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}],\\"sun\\":[{\\"id\\":\\"k1r2\\",\\"time\\":\\"16:00\\",\\"title\\":\\"숙제\\",\\"min\\":30,\\"category\\":\\"학습\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}]},\\"vacation\\":[],\\"exceptions\\":{}},\\"tempItems\\":[],\\"completionsByDate\\":{},\\"unchecksByDate\\":{},\\"learn\\":{},\\"toggles\\":{},\\"routines\\":[{\\"id\\":\\"k1r1\\",\\"sourceId\\":\\"k1r1\\",\\"time\\":\\"07:30\\",\\"title\\":\\"기상 및 세수\\",\\"min\\":10,\\"category\\":\\"생활\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"source\\":\\"morning\\",\\"sourceLabel\\":\\"아침 루틴\\",\\"dayKey\\":\\"tue\\",\\"dateKey\\":\\"2026-12-22\\",\\"done\\":false,\\"doneOn\\":null,\\"adjusted\\":false,\\"days\\":null,\\"date\\":null},{\\"id\\":\\"k1r2\\",\\"sourceId\\":\\"k1r2\\",\\"time\\":\\"16:00\\",\\"title\\":\\"숙제\\",\\"min\\":30,\\"category\\":\\"학습\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"source\\":\\"day\\",\\"sourceLabel\\":\\"요일 루틴 · 화\\",\\"dayKey\\":\\"tue\\",\\"dateKey\\":\\"2026-12-22\\",\\"done\\":false,\\"doneOn\\":null,\\"adjusted\\":false,\\"days\\":null,\\"date\\":null},{\\"id\\":\\"k1r3\\",\\"sourceId\\":\\"k1r3\\",\\"time\\":\\"18:30\\",\\"title\\":\\"저녁 먹기\\",\\"min\\":30,\\"category\\":\\"생활\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"source\\":\\"evening\\",\\"sourceLabel\\":\\"저녁 루틴\\",\\"dayKey\\":\\"tue\\",\\"dateKey\\":\\"2026-12-22\\",\\"done\\":false,\\"doneOn\\":null,\\"adjusted\\":false,\\"days\\":null,\\"date\\":null},{\\"id\\":\\"k1r4\\",\\"sourceId\\":\\"k1r4\\",\\"time\\":\\"19:30\\",\\"title\\":\\"독서\\",\\"min\\":20,\\"category\\":\\"학습\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"source\\":\\"evening\\",\\"sourceLabel\\":\\"저녁 루틴\\",\\"dayKey\\":\\"tue\\",\\"dateKey\\":\\"2026-12-22\\",\\"done\\":false,\\"doneOn\\":null,\\"adjusted\\":false,\\"days\\":null,\\"date\\":null}],\\"schedule\\":[{\\"id\\":\\"k1s1\\",\\"time\\":\\"08:30\\",\\"text\\":\\"등교\\",\\"u\\":0},{\\"id\\":\\"k1s2\\",\\"time\\":\\"14:00\\",\\"text\\":\\"하교\\",\\"u\\":0},{\\"id\\":\\"k1s3\\",\\"time\\":\\"15:00\\",\\"text\\":\\"방과후 수업\\",\\"u\\":0},{\\"id\\":\\"k1s4\\",\\"time\\":\\"16:30\\",\\"text\\":\\"귀가\\",\\"u\\":0}]},{\\"id\\":\\"k2\\",\\"name\\":\\"둘째\\",\\"call\\":\\"\\",\\"age\\":\\"29개월\\",\\"avatar\\":\\"🐻\\",\\"color\\":\\"mint\\",\\"points\\":0,\\"reward\\":{},\\"growth\\":{},\\"pointsU\\":0,\\"u\\":0,\\"plan\\":{\\"morning\\":[{\\"id\\":\\"k2r1\\",\\"time\\":\\"07:30\\",\\"title\\":\\"기상 및 세수\\",\\"min\\":10,\\"category\\":\\"생활\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1},{\\"id\\":\\"k2r2\\",\\"time\\":\\"10:30\\",\\"title\\":\\"책 읽어주기\\",\\"min\\":20,\\"category\\":\\"학습\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}],\\"evening\\":[{\\"id\\":\\"k2r4\\",\\"time\\":\\"19:30\\",\\"title\\":\\"그림책 보기\\",\\"min\\":15,\\"category\\":\\"학습\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}],\\"days\\":{\\"mon\\":[{\\"id\\":\\"k2r3\\",\\"time\\":\\"12:30\\",\\"title\\":\\"점심 먹기\\",\\"min\\":30,\\"category\\":\\"생활\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}],\\"tue\\":[{\\"id\\":\\"k2r3\\",\\"time\\":\\"12:30\\",\\"title\\":\\"점심 먹기\\",\\"min\\":30,\\"category\\":\\"생활\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}],\\"wed\\":[{\\"id\\":\\"k2r3\\",\\"time\\":\\"12:30\\",\\"title\\":\\"점심 먹기\\",\\"min\\":30,\\"category\\":\\"생활\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}],\\"thu\\":[{\\"id\\":\\"k2r3\\",\\"time\\":\\"12:30\\",\\"title\\":\\"점심 먹기\\",\\"min\\":30,\\"category\\":\\"생활\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}],\\"fri\\":[{\\"id\\":\\"k2r3\\",\\"time\\":\\"12:30\\",\\"title\\":\\"점심 먹기\\",\\"min\\":30,\\"category\\":\\"생활\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}],\\"sat\\":[{\\"id\\":\\"k2r3\\",\\"time\\":\\"12:30\\",\\"title\\":\\"점심 먹기\\",\\"min\\":30,\\"category\\":\\"생활\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}],\\"sun\\":[{\\"id\\":\\"k2r3\\",\\"time\\":\\"12:30\\",\\"title\\":\\"점심 먹기\\",\\"min\\":30,\\"category\\":\\"생활\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}]},\\"vacation\\":[],\\"exceptions\\":{}},\\"tempItems\\":[],\\"completionsByDate\\":{},\\"unchecksByDate\\":{},\\"learn\\":{},\\"toggles\\":{},\\"routines\\":[{\\"id\\":\\"k2r1\\",\\"sourceId\\":\\"k2r1\\",\\"time\\":\\"07:30\\",\\"title\\":\\"기상 및 세수\\",\\"min\\":10,\\"category\\":\\"생활\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"source\\":\\"morning\\",\\"sourceLabel\\":\\"아침 루틴\\",\\"dayKey\\":\\"tue\\",\\"dateKey\\":\\"2026-12-22\\",\\"done\\":false,\\"doneOn\\":null,\\"adjusted\\":false,\\"days\\":null,\\"date\\":null},{\\"id\\":\\"k2r2\\",\\"sourceId\\":\\"k2r2\\",\\"time\\":\\"10:30\\",\\"title\\":\\"책 읽어주기\\",\\"min\\":20,\\"category\\":\\"학습\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"source\\":\\"morning\\",\\"sourceLabel\\":\\"아침 루틴\\",\\"dayKey\\":\\"tue\\",\\"dateKey\\":\\"2026-12-22\\",\\"done\\":false,\\"doneOn\\":null,\\"adjusted\\":false,\\"days\\":null,\\"date\\":null},{\\"id\\":\\"k2r3\\",\\"sourceId\\":\\"k2r3\\",\\"time\\":\\"12:30\\",\\"title\\":\\"점심 먹기\\",\\"min\\":30,\\"category\\":\\"생활\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"source\\":\\"day\\",\\"sourceLabel\\":\\"요일 루틴 · 화\\",\\"dayKey\\":\\"tue\\",\\"dateKey\\":\\"2026-12-22\\",\\"done\\":false,\\"doneOn\\":null,\\"adjusted\\":false,\\"days\\":null,\\"date\\":null},{\\"id\\":\\"k2r4\\",\\"sourceId\\":\\"k2r4\\",\\"time\\":\\"19:30\\",\\"title\\":\\"그림책 보기\\",\\"min\\":15,\\"category\\":\\"학습\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"source\\":\\"evening\\",\\"sourceLabel\\":\\"저녁 루틴\\",\\"dayKey\\":\\"tue\\",\\"dateKey\\":\\"2026-12-22\\",\\"done\\":false,\\"doneOn\\":null,\\"adjusted\\":false,\\"days\\":null,\\"date\\":null}],\\"schedule\\":[{\\"id\\":\\"k2s1\\",\\"time\\":\\"09:00\\",\\"text\\":\\"등원\\",\\"u\\":0},{\\"id\\":\\"k2s2\\",\\"time\\":\\"15:30\\",\\"text\\":\\"하원\\",\\"u\\":0},{\\"id\\":\\"k2s3\\",\\"time\\":\\"16:00\\",\\"text\\":\\"간식\\",\\"u\\":0},{\\"id\\":\\"k2s4\\",\\"time\\":\\"17:00\\",\\"text\\":\\"귀가\\",\\"u\\":0}]}],\\"family\\":{\\"memo\\":\\"이번 주 준비물: 수요일 체육복 · 금요일 도서관 책 반납\\",\\"memoU\\":0,\\"cheer\\":\\"\\",\\"cheerU\\":0,\\"dadSchedule\\":[{\\"id\\":\\"dad1\\",\\"text\\":\\"출근 07:40\\"},{\\"id\\":\\"dad2\\",\\"text\\":\\"귀가 18:30\\"}],\\"dadScheduleU\\":0,\\"ddays\\":[{\\"id\\":\\"d1\\",\\"emoji\\":\\"🎄\\",\\"label\\":\\"크리스마스\\",\\"date\\":\\"2026-12-25\\"}],\\"weeklyHighlights\\":{\\"0\\":\\"\\",\\"1\\":\\"\\",\\"2\\":\\"\\",\\"3\\":\\"\\",\\"4\\":\\"\\",\\"5\\":\\"\\",\\"6\\":\\"\\"},\\"weeklyHighlightsU\\":0,\\"vacationRanges\\":[],\\"vacationRangesU\\":0,\\"holidays\\":[{\\"id\\":\\"hol-xmas\\",\\"date\\":\\"2026-12-25\\",\\"label\\":\\"성탄절\\"},{\\"id\\":\\"hol-newyear\\",\\"date\\":\\"2027-01-01\\",\\"label\\":\\"신정\\"}],\\"holidaysU\\":0},\\"supplies\\":{\\"k1\\":[{\\"id\\":\\"k1sp1\\",\\"label\\":\\"복장\\",\\"mon\\":\\"단정복\\",\\"tue\\":\\"\\",\\"wed\\":\\"체육복\\",\\"thu\\":\\"\\",\\"fri\\":\\"자유복\\",\\"sat\\":\\"\\",\\"sun\\":\\"\\",\\"u\\":0,\\"du\\":{},\\"labelU\\":0},{\\"id\\":\\"k1sp2\\",\\"label\\":\\"준비물\\",\\"mon\\":\\"실내화·물통\\",\\"tue\\":\\"\\",\\"wed\\":\\"줄넘기\\",\\"thu\\":\\"\\",\\"fri\\":\\"도서관 책\\",\\"sat\\":\\"\\",\\"sun\\":\\"\\",\\"u\\":0,\\"du\\":{},\\"labelU\\":0},{\\"id\\":\\"k1sp3\\",\\"label\\":\\"행사·메모\\",\\"mon\\":\\"\\",\\"tue\\":\\"\\",\\"wed\\":\\"\\",\\"thu\\":\\"방과후 공개수업\\",\\"fri\\":\\"\\",\\"sat\\":\\"\\",\\"sun\\":\\"\\",\\"u\\":0,\\"du\\":{},\\"labelU\\":0}],\\"k2\\":[{\\"id\\":\\"k2sp1\\",\\"label\\":\\"복장\\",\\"mon\\":\\"활동복\\",\\"tue\\":\\"\\",\\"wed\\":\\"\\",\\"thu\\":\\"여벌옷 확인\\",\\"fri\\":\\"\\",\\"sat\\":\\"\\",\\"sun\\":\\"\\",\\"u\\":0,\\"du\\":{},\\"labelU\\":0},{\\"id\\":\\"k2sp2\\",\\"label\\":\\"준비물\\",\\"mon\\":\\"낮잠이불\\",\\"tue\\":\\"\\",\\"wed\\":\\"\\",\\"thu\\":\\"\\",\\"fri\\":\\"낮잠이불 챙기기\\",\\"sat\\":\\"\\",\\"sun\\":\\"\\",\\"u\\":0,\\"du\\":{},\\"labelU\\":0},{\\"id\\":\\"k2sp3\\",\\"label\\":\\"행사·메모\\",\\"mon\\":\\"\\",\\"tue\\":\\"\\",\\"wed\\":\\"\\",\\"thu\\":\\"\\",\\"fri\\":\\"생일파티\\",\\"sat\\":\\"\\",\\"sun\\":\\"\\",\\"u\\":0,\\"du\\":{},\\"labelU\\":0}]},\\"settings\\":{\\"pointsPerDone\\":10,\\"resetDaily\\":true,\\"sound\\":true,\\"tts\\":true,\\"nightAuto\\":true,\\"nightStart\\":\\"22:00\\",\\"nightEnd\\":\\"07:00\\",\\"scheduleMode\\":\\"auto\\",\\"todayFrom\\":\\"04:00\\",\\"tomorrowFrom\\":\\"13:00\\",\\"pin\\":null},\\"running\\":{},\\"ui\\":{\\"activeTab\\":\\"k1\\",\\"lastTab\\":\\"k1\\",\\"nightOverride\\":null,\\"suppliesCollapsed\\":false,\\"mode\\":\\"kids\\"},\\"meta\\":{\\"updatedAt\\":1797920940206,\\"deviceId\\":\\"dev-8jom1jh8\\"},\\"momItems\\":[{\\"id\\":\\"m1\\",\\"time\\":\\"08:30\\",\\"title\\":\\"등원 준비\\",\\"category\\":\\"등원\\",\\"remindBefore\\":10,\\"repeatDays\\":\\"all\\",\\"date\\":\\"\\",\\"done\\":false,\\"doneOn\\":null,\\"note\\":\\"\\",\\"u\\":0},{\\"id\\":\\"m2\\",\\"time\\":\\"15:30\\",\\"title\\":\\"하원 시간\\",\\"category\\":\\"하원\\",\\"remindBefore\\":30,\\"repeatDays\\":\\"all\\",\\"date\\":\\"\\",\\"done\\":false,\\"doneOn\\":null,\\"note\\":\\"\\",\\"u\\":0},{\\"id\\":\\"m3\\",\\"time\\":\\"11:00\\",\\"title\\":\\"오늘의 집안일\\",\\"category\\":\\"살림\\",\\"remindBefore\\":0,\\"repeatDays\\":\\"all\\",\\"date\\":\\"\\",\\"done\\":false,\\"doneOn\\":null,\\"note\\":\\"\\",\\"u\\":0},{\\"id\\":\\"m4\\",\\"time\\":\\"17:00\\",\\"title\\":\\"저녁 준비\\",\\"category\\":\\"일정\\",\\"remindBefore\\":0,\\"repeatDays\\":\\"all\\",\\"date\\":\\"\\",\\"done\\":false,\\"doneOn\\":null,\\"note\\":\\"\\",\\"u\\":0}],\\"supChecks\\":{},\\"supUnchecks\\":{},\\"tombstones\\":{},\\"notified\\":{},\\"settingsU\\":{},\\"routineSlots\\":{\\"k1|morning\\":{\\"active\\":\\"1\\",\\"u\\":0,\\"s1\\":{\\"at\\":1797920940204,\\"items\\":[{\\"id\\":\\"k1r1\\",\\"time\\":\\"07:30\\",\\"title\\":\\"기상 및 세수\\",\\"min\\":10,\\"category\\":\\"생활\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}]},\\"s2\\":null,\\"s3\\":null},\\"k1|evening\\":{\\"active\\":\\"1\\",\\"u\\":0,\\"s1\\":{\\"at\\":1797920940206,\\"items\\":[{\\"id\\":\\"k1r3\\",\\"time\\":\\"18:30\\",\\"title\\":\\"저녁 먹기\\",\\"min\\":30,\\"category\\":\\"생활\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1},{\\"id\\":\\"k1r4\\",\\"time\\":\\"19:30\\",\\"title\\":\\"독서\\",\\"min\\":20,\\"category\\":\\"학습\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}]},\\"s2\\":null,\\"s3\\":null},\\"k1|vacation\\":{\\"active\\":\\"1\\",\\"u\\":0,\\"s1\\":{\\"at\\":1797920940206,\\"items\\":[]},\\"s2\\":null,\\"s3\\":null},\\"k1|day:mon\\":{\\"active\\":\\"1\\",\\"u\\":0,\\"s1\\":{\\"at\\":1797920940206,\\"items\\":[{\\"id\\":\\"k1r2\\",\\"time\\":\\"16:00\\",\\"title\\":\\"숙제\\",\\"min\\":30,\\"category\\":\\"학습\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}]},\\"s2\\":null,\\"s3\\":null},\\"k1|day:tue\\":{\\"active\\":\\"1\\",\\"u\\":0,\\"s1\\":{\\"at\\":1797920940206,\\"items\\":[{\\"id\\":\\"k1r2\\",\\"time\\":\\"16:00\\",\\"title\\":\\"숙제\\",\\"min\\":30,\\"category\\":\\"학습\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}]},\\"s2\\":null,\\"s3\\":null},\\"k1|day:wed\\":{\\"active\\":\\"1\\",\\"u\\":0,\\"s1\\":{\\"at\\":1797920940206,\\"items\\":[{\\"id\\":\\"k1r2\\",\\"time\\":\\"16:00\\",\\"title\\":\\"숙제\\",\\"min\\":30,\\"category\\":\\"학습\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}]},\\"s2\\":null,\\"s3\\":null},\\"k1|day:thu\\":{\\"active\\":\\"1\\",\\"u\\":0,\\"s1\\":{\\"at\\":1797920940206,\\"items\\":[{\\"id\\":\\"k1r2\\",\\"time\\":\\"16:00\\",\\"title\\":\\"숙제\\",\\"min\\":30,\\"category\\":\\"학습\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}]},\\"s2\\":null,\\"s3\\":null},\\"k1|day:fri\\":{\\"active\\":\\"1\\",\\"u\\":0,\\"s1\\":{\\"at\\":1797920940206,\\"items\\":[{\\"id\\":\\"k1r2\\",\\"time\\":\\"16:00\\",\\"title\\":\\"숙제\\",\\"min\\":30,\\"category\\":\\"학습\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}]},\\"s2\\":null,\\"s3\\":null},\\"k1|day:sat\\":{\\"active\\":\\"1\\",\\"u\\":0,\\"s1\\":{\\"at\\":1797920940206,\\"items\\":[{\\"id\\":\\"k1r2\\",\\"time\\":\\"16:00\\",\\"title\\":\\"숙제\\",\\"min\\":30,\\"category\\":\\"학습\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}]},\\"s2\\":null,\\"s3\\":null},\\"k1|day:sun\\":{\\"active\\":\\"1\\",\\"u\\":0,\\"s1\\":{\\"at\\":1797920940206,\\"items\\":[{\\"id\\":\\"k1r2\\",\\"time\\":\\"16:00\\",\\"title\\":\\"숙제\\",\\"min\\":30,\\"category\\":\\"학습\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}]},\\"s2\\":null,\\"s3\\":null},\\"k2|morning\\":{\\"active\\":\\"1\\",\\"u\\":0,\\"s1\\":{\\"at\\":1797920940206,\\"items\\":[{\\"id\\":\\"k2r1\\",\\"time\\":\\"07:30\\",\\"title\\":\\"기상 및 세수\\",\\"min\\":10,\\"category\\":\\"생활\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1},{\\"id\\":\\"k2r2\\",\\"time\\":\\"10:30\\",\\"title\\":\\"책 읽어주기\\",\\"min\\":20,\\"category\\":\\"학습\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}]},\\"s2\\":null,\\"s3\\":null},\\"k2|evening\\":{\\"active\\":\\"1\\",\\"u\\":0,\\"s1\\":{\\"at\\":1797920940206,\\"items\\":[{\\"id\\":\\"k2r4\\",\\"time\\":\\"19:30\\",\\"title\\":\\"그림책 보기\\",\\"min\\":15,\\"category\\":\\"학습\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}]},\\"s2\\":null,\\"s3\\":null},\\"k2|vacation\\":{\\"active\\":\\"1\\",\\"u\\":0,\\"s1\\":{\\"at\\":1797920940206,\\"items\\":[]},\\"s2\\":null,\\"s3\\":null},\\"k2|day:mon\\":{\\"active\\":\\"1\\",\\"u\\":0,\\"s1\\":{\\"at\\":1797920940206,\\"items\\":[{\\"id\\":\\"k2r3\\",\\"time\\":\\"12:30\\",\\"title\\":\\"점심 먹기\\",\\"min\\":30,\\"category\\":\\"생활\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}]},\\"s2\\":null,\\"s3\\":null},\\"k2|day:tue\\":{\\"active\\":\\"1\\",\\"u\\":0,\\"s1\\":{\\"at\\":1797920940206,\\"items\\":[{\\"id\\":\\"k2r3\\",\\"time\\":\\"12:30\\",\\"title\\":\\"점심 먹기\\",\\"min\\":30,\\"category\\":\\"생활\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}]},\\"s2\\":null,\\"s3\\":null},\\"k2|day:wed\\":{\\"active\\":\\"1\\",\\"u\\":0,\\"s1\\":{\\"at\\":1797920940206,\\"items\\":[{\\"id\\":\\"k2r3\\",\\"time\\":\\"12:30\\",\\"title\\":\\"점심 먹기\\",\\"min\\":30,\\"category\\":\\"생활\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}]},\\"s2\\":null,\\"s3\\":null},\\"k2|day:thu\\":{\\"active\\":\\"1\\",\\"u\\":0,\\"s1\\":{\\"at\\":1797920940206,\\"items\\":[{\\"id\\":\\"k2r3\\",\\"time\\":\\"12:30\\",\\"title\\":\\"점심 먹기\\",\\"min\\":30,\\"category\\":\\"생활\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}]},\\"s2\\":null,\\"s3\\":null},\\"k2|day:fri\\":{\\"active\\":\\"1\\",\\"u\\":0,\\"s1\\":{\\"at\\":1797920940206,\\"items\\":[{\\"id\\":\\"k2r3\\",\\"time\\":\\"12:30\\",\\"title\\":\\"점심 먹기\\",\\"min\\":30,\\"category\\":\\"생활\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}]},\\"s2\\":null,\\"s3\\":null},\\"k2|day:sat\\":{\\"active\\":\\"1\\",\\"u\\":0,\\"s1\\":{\\"at\\":1797920940206,\\"items\\":[{\\"id\\":\\"k2r3\\",\\"time\\":\\"12:30\\",\\"title\\":\\"점심 먹기\\",\\"min\\":30,\\"category\\":\\"생활\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}]},\\"s2\\":null,\\"s3\\":null},\\"k2|day:sun\\":{\\"active\\":\\"1\\",\\"u\\":0,\\"s1\\":{\\"at\\":1797920940206,\\"items\\":[{\\"id\\":\\"k2r3\\",\\"time\\":\\"12:30\\",\\"title\\":\\"점심 먹기\\",\\"min\\":30,\\"category\\":\\"생활\\",\\"linkedSupplyId\\":\\"\\",\\"note\\":\\"\\",\\"u\\":1}]},\\"s2\\":null,\\"s3\\":null}}}"); } catch (e) {}'


def new_page(browser, w=1024, h=678, when=datetime.datetime(2026, 12, 22, 15, 29, 0), file='index.html', mode='mom', mom_seed=True, **kw):
    ctx = browser.new_context(viewport={'width': w, 'height': h}, locale='ko-KR', timezone_id='Asia/Seoul', **kw)
    ctx.add_init_script(SPY)
    if mom_seed:
        ctx.add_init_script(MOM_SEED_JS)
    # 외부 날씨 API 는 테스트가 인터넷에 의존하지 않도록 즉시 응답 (각 테스트에서 다시 route 하면 그 쪽이 우선)
    try:
        ctx.route('https://api.open-meteo.com/**', lambda route: route.fulfill(status=200, content_type='application/json', body=OM_MOCK))
    except Exception:
        pass
    page = ctx.new_page()
    attach(page, '%s %dx%d' % (file, w, h))
    page.clock.install(time=when)
    page.goto(URL + file, wait_until='networkidle')
    page.wait_for_timeout(600)
    # V1.6: 기본은 아이 모드(편집 숨김) → 기존 편집 흐름 테스트는 엄마 모드로 전환해 진행
    if mode == 'mom':
        page.click('#btnMomMode')
        page.wait_for_timeout(200)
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

check("const VERSION = 'v37'" in sw_txt, 'sw.js 캐시 VERSION v33')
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
    check(all(k in src for k in ['복장 &amp; 준비물', '메모 · 편지 · 응원한줄', '엄마 체크리스트', '한글책', '권당 +1P', '클리어 +5P', '1프로연산', '토도원', '영어영상', '화면구성', 'openDadCalBtn', 'dadChecklistModal', 'data-act-label']), '%s: V1.5 라벨 문구 + v29 아빠 캘린더/전체보기/버튼 이름변경 존재' % fname)
    check(('supAutoTarget' in src) and ('learnOf' in src) and ('toggleKidFlag' in src) and ('openCheerModal' in src), '%s: V1.5 기능 함수 존재' % fname)

# ================================================================ v25 픽셀 정렬 측정 (1024×678 · getBoundingClientRect)
ALIGN_JS = r"""
() => {
  const R = (s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, r: r.x + r.width, b: r.y + r.height, w: r.width, h: r.height, cx: r.x + r.width / 2, cy: r.y + r.height / 2 }; };
  const centers = [];
  document.querySelectorAll('.hbtn, .hd-cal, .mt-cal, .dt-cal, .rt-start, .rt-done, .mt-done, .mt-all, .mt-add, .dt-add, .dt-all, .actbtn, .wb-cell, .mt-edit, .kedit').forEach((b) => {
    const r = b.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return;
    let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9, found = false;
    b.querySelectorAll('*').forEach(k => {
      const cs = getComputedStyle(k);
      if (cs.display === 'none' || cs.visibility === 'hidden') return;
      const kr = k.getBoundingClientRect();
      if (kr.width < 0.5 || kr.height < 0.5) return;
      minX = Math.min(minX, kr.x); minY = Math.min(minY, kr.y); maxX = Math.max(maxX, kr.x + kr.width); maxY = Math.max(maxY, kr.y + kr.height); found = true;
    });
    const tw = document.createTreeWalker(b, NodeFilter.SHOW_TEXT); let n;
    while ((n = tw.nextNode())) {
      if (!n.textContent.trim()) continue;
      const rg = document.createRange(); rg.selectNodeContents(n);
      const rr = rg.getBoundingClientRect();
      if (rr.width < 0.5 || rr.height < 0.5) continue;
      minX = Math.min(minX, rr.x); minY = Math.min(minY, rr.y); maxX = Math.max(maxX, rr.x + rr.width); maxY = Math.max(maxY, rr.y + rr.height); found = true;
    }
    if (!found) return;
    centers.push({ t: (b.innerText || '').trim().slice(0, 10).replace(/\n/g, ' '), dx: +(((minX + maxX) / 2) - (r.x + r.width / 2)).toFixed(2), dy: +(((minY + maxY) / 2) - (r.y + r.height / 2)).toFixed(2) });
  });
  const seps = [...document.querySelectorAll('.hd-left .hd-sep')].map(e => { const r = e.getBoundingClientRect(); return { cx: r.x + r.width / 2, cy: r.y + r.height / 2, h: r.height, w: r.width }; });
  return {
    docH: document.documentElement.scrollHeight, docW: document.documentElement.scrollWidth,
    leftCol: R('#leftCol'), supplies: R('#suppliesPanel'), dad: R('#dadPanel'), mom: R('#momTodayPanel'), stage: R('#stage'),
    k1: R('.kidcol[data-kid="k1"]'), k2: R('.kidcol[data-kid="k2"]'),
    k1head: R('.kidcol[data-kid="k1"] .khead'), k2head: R('.kidcol[data-kid="k2"] .khead'),
    k1sched: R('.kidcol[data-kid="k1"] .sched-sec'), k2sched: R('.kidcol[data-kid="k2"] .sched-sec'),
    k1rout: R('.kidcol[data-kid="k1"] .krout-sec'), k2rout: R('.kidcol[data-kid="k2"] .krout-sec'),
    k1act: R('.kidcol[data-kid="k1"] .actgrid'), k2act: R('.kidcol[data-kid="k2"] .actgrid'),
    k1r1: R('.kidcol[data-kid="k1"] .actgrid .actbtn:nth-child(1)'), k2r1: R('.kidcol[data-kid="k2"] .actgrid .actbtn:nth-child(1)'),
    k1r2: R('.kidcol[data-kid="k1"] .actgrid .actbtn:nth-child(3)'), k2r2: R('.kidcol[data-kid="k2"] .actgrid .actbtn:nth-child(3)'),
    k1r3: R('.kidcol[data-kid="k1"] .actgrid .actbtn:nth-child(5)'), k2r3: R('.kidcol[data-kid="k2"] .actgrid .actbtn:nth-child(5)'),
    weekBar: R('#weekBar'), callout: R('#calloutBar'), topbar: R('#topbar'),
    calBtn: R('#openFamilyCalBtn'), dateStrip: R('#dateStrip'), seps: seps, weather: R('#weatherBox'), clock: R('.hd-clock'),
    dadHead: R('#dadPanel .dt-head'), momHead: R('#momTodayPanel .mt-head'), mtCal: R('#openMomCalBtn'),
    centers: centers
  };
}
"""


def align_checks(page, tag):
    a = page.evaluate(ALIGN_JS)
    near = lambda x, y, tol=1.0: abs(x - y) <= tol
    f = lambda v: round(v, 1)
    check(a['docH'] == 678 and a['docW'] == 1024, '%s 1024×678: docH=678 · docW=1024 (스크롤 0 · 넘침 0)' % tag, (a['docH'], a['docW']))
    check(near(a['leftCol']['b'], a['k1']['b'], 0.5) and near(a['k1']['b'], a['k2']['b'], 0.5) and near(a['mom']['b'], a['k1']['b'], 0.5) and near(a['leftCol']['b'], a['stage']['b'], 0.5),
          '%s: 왼쪽 컬럼 3카드(복장&준비물·아빠·엄마) 하단 끝선 = 첫째·둘째 카드 하단 끝선 (%.1f)' % (tag, a['k1']['b']),
          (f(a['leftCol']['b']), f(a['mom']['b']), f(a['k1']['b']), f(a['k2']['b'])))
    gap1 = a['dad']['y'] - a['supplies']['b']; gap2 = a['mom']['y'] - a['dad']['b']
    check(near(a['supplies']['y'], a['k1']['y'], 0.5) and near(a['k1']['y'], a['k2']['y'], 0.5) and near(a['leftCol']['y'], a['k1']['y'], 0.5) and near(gap1, gap2, 0.5) and 5 <= gap1 <= 8,
          '%s: 왼쪽 컬럼 3카드·첫째·둘째 상단 끝선 일치 + 카드 간격 %.0fpx 일정' % (tag, gap1), (f(a['supplies']['y']), f(a['dad']['y']), f(a['mom']['y']), f(a['k1']['y'])))
    pairs = [('k1head', 'k2head', '헤더'), ('k1sched', 'k2sched', '일정 박스'), ('k1rout', 'k2rout', '오늘의 미션 박스'), ('k1act', 'k2act', '하단 액션 그리드')]
    ok = all(near(a[x]['y'], a[y]['y'], 1.0) and near(a[x]['b'], a[y]['b'], 1.0) for x, y, _ in pairs)
    check(ok, '%s: 첫째·둘째 헤더·일정 박스·미션 박스·하단 버튼 그리드 상하 끝선 가로 일직선 (±1px)' % tag, [(n, f(a[x]['y']), f(a[x]['b']), f(a[y]['y']), f(a[y]['b'])) for x, y, n in pairs])
    rows = [('k1r1', 'k2r1', '1행'), ('k1r2', 'k2r2', '2행'), ('k1r3', 'k2r3', '3행')]
    ok = all(near(a[x]['y'], a[y]['y'], 1.0) and near(a[x]['b'], a[y]['b'], 1.0) for x, y, _ in rows) and near(a['k1r1']['b'], a['k1r2']['y'], 4.5) and near(a['k1r2']['b'], a['k1r3']['y'], 4.5)
    check(ok, '%s: 하단 6개 버튼 3행 상하 끝선 첫째·둘째 일치 + 행 간격 4px 동일' % tag, [(n, f(a[x]['y']), f(a[x]['b']), f(a[y]['y'])) for x, y, n in rows])
    ok = (near(a['k1head']['x'], a['k1sched']['x'], 0.5) and near(a['k1sched']['x'], a['k1rout']['x'], 0.5) and near(a['k1rout']['x'], a['k1act']['x'], 0.5)
          and near(a['k1head']['r'], a['k1sched']['r'], 0.5) and near(a['k1sched']['r'], a['k1rout']['r'], 0.5) and near(a['k1rout']['r'], a['k1act']['r'], 0.5))
    check(ok, '%s: 카드 내부 헤더·일정·미션·버튼 그리드 좌우 끝선 일치 (%.1f~%.1f)' % (tag, a['k1act']['x'], a['k1act']['r']), (f(a['k1head']['x']), f(a['k1sched']['x']), f(a['k1rout']['x']), f(a['k1act']['x']), f(a['k1act']['r'])))
    ok = (near(a['weekBar']['x'], a['callout']['x'], 0.5) and near(a['weekBar']['r'], a['callout']['r'], 0.5) and near(a['callout']['x'], a['stage']['x'], 0.5) and near(a['callout']['r'], a['stage']['r'], 0.5)
          and near(a['weekBar']['b'] + 4, a['callout']['y'], 0.5) and near(a['callout']['b'] + 4, a['stage']['y'], 0.5))
    check(ok, '%s: #weekBar · #callout · 본문 좌우 끝선 일치 (%.0f~%.0f) · 세로 간격 4px 일정' % (tag, a['stage']['x'], a['stage']['r']), (f(a['weekBar']['x']), f(a['callout']['x']), f(a['stage']['x']), f(a['stage']['r'])))
    ds = a['dateStrip']; cb = a['calBtn']; w = a['weather']; ck = a['clock']
    zy = [cb['cy'], ds['cy'], w['cy'], ck['cy']] + [s['cy'] for s in a['seps']]
    check(len(a['seps']) == 2 and max(zy) - min(zy) <= 1.0, '%s: 상단 4구역(달력·날짜·날씨·시간) + 구분선 2개 세로 중심선 일치 (±1px)' % tag, [f(v) for v in zy])
    check(ds['x'] > cb['r'] and ds['x'] - cb['r'] <= 14, '%s: 달력 아이콘 버튼이 날짜 3칸 바로 앞 (간격 %.0fpx)' % (tag, ds['x'] - cb['r']), (f(cb['x']), f(cb['r']), f(ds['x'])))
    check(all(near(s['h'], cb['h'], 1.0) and near(s['h'], a['seps'][0]['h'], 0.5) for s in a['seps']), '%s: 구분선 2개 높이 = 달력 버튼 높이 (%.0fpx)' % (tag, cb['h']), [f(s['h']) for s in a['seps']])
    check(near(a['dadHead']['h'], a['momHead']['h'], 0.5) and near(a['dadHead']['h'], 36, 1.0) and near(a['dadHead']['x'], a['momHead']['x'], 0.5) and a['momHead']['x'] <= a['mtCal']['x'] <= a['momHead']['r'],
          '%s: 아빠·엄마 제목 밴드 높이 동일(%.0fpx · v28 36px) + 달력 아이콘 버튼 밴드 안에' % (tag, a['momHead']['h']), (f(a['dadHead']['h']), f(a['momHead']['h'])))
    mdx = max([abs(v['dx']) for v in a['centers']] + [0]); mdy = max([abs(v['dy']) for v in a['centers']] + [0])
    bad = [v for v in a['centers'] if abs(v['dx']) > 1.0 or abs(v['dy']) > 1.0]
    check(len(a['centers']) >= 30 and mdx <= 1.0 and mdy <= 1.0, '%s: 버튼 %d개 텍스트(아이콘+글자) 가로·세로 정중앙 오차 ≤ 1px (max dx %.2f · dy %.2f)' % (tag, len(a['centers']), mdx, mdy), bad[:5])
    return a


with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, args=['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'])

    # ================================================================ 2) index 1024×678 헤더 · 배너 · 레이아웃
    print('\n=== 2) index 1024×678 — 헤더 12시간 시계 1곳 · 2×3 버튼 · 메모 배너 ===')
    ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 15, 29, 0), 'index.html')
    d = dims(page)
    check(d['docH'] == 678 and d['docW'] == 1024, 'index 1024×678: 스크롤 0 (docH=678 · docW=1024)', d)
    hdr = page.evaluate("() => { const q = s => document.querySelector(s); const r = s => q(s).getBoundingClientRect(); const mid = rr => (rr.top + rr.bottom) / 2; const d = r('#dateStrip'), w = r('#weatherBox'), c = r('#clockHM'), g = r('.hd-grid'); return { date: q('#clockDate').textContent, arm: q('#dateStrip').getAttribute('aria-label'), y: q('#clockYest').textContent, t: q('#clockToday').textContent, tm: q('#clockTom').textContent, order: d.right <= w.left + 2 && w.right <= c.left + 2 && c.right <= g.left + 2, sameRow: Math.abs(mid(d) - mid(w)) < 14 && Math.abs(mid(w) - mid(c)) < 14, seps: document.querySelectorAll('.hd-left .hd-sep').length, todayBg: getComputedStyle(q('.mc-cell.today')).backgroundColor, yestBg: getComputedStyle(q('.mc-cell.yest')).backgroundColor, monthNowrap: getComputedStyle(q('#clockDate')).whiteSpace === 'nowrap' }; }")
    check(hdr['date'] == '2026년 12월 22일' and hdr['arm'] == '2026년 12월 22일 화요일' and hdr['y'] == '(21일)' and hdr['t'] == '(22일)' and hdr['tm'] == '(23일)' and hdr['monthNowrap'], '헤더 날짜 v34: 윗줄 2026년 12월 22일 · 아랫줄 어제(21일) | 오늘(22일) | 내일(23일)', hdr)
    check(hdr['order'] and hdr['sameRow'] and hdr['seps'] == 2 and hdr['todayBg'] == 'rgb(246, 218, 127)' and hdr['yestBg'] != hdr['todayBg'], '헤더 왼쪽 4구역 순서 [날짜 | 날씨 | 시간 | 설정 버튼] · 구분선 2개 · 오늘 칸만 버터 강조', hdr)
    pk0 = page.evaluate("() => { const am = document.querySelector('#clockAm'), pm = document.querySelector('#clockPm'); const a = am.getBoundingClientRect(), b = pm.getBoundingClientRect(); return { am: am.textContent, pm: pm.textContent, amOn: am.classList.contains('on'), pmOn: pm.classList.contains('on'), stacked: a.bottom <= b.top + 1 && Math.abs(a.left - b.left) < 2 }; }")
    check(page.inner_text('#clockHM') == '3:29' and pk0['am'] == '오전' and pk0['pm'] == '오후' and pk0['pmOn'] and not pk0['amOn'] and pk0['stacked'] and re.match(r'^\d\d$', page.inner_text('#clockSec')), '헤더 12시간제 시계 (3:29 + 오전 위/오후 아래 스택, 15:29 → 오후 강조 + 초는 콜론 없이 2자리 v35)', page.inner_text('#clockHM') + ' ' + str(pk0))
    check(page.locator('#board .kdial').count() == 0 and page.locator('#board .dial-slice').count() == 0 and page.locator('#board .kclock').count() == 0, '아이 카드 안 시계 0개 (동그리·전자 모두 제거)')
    check(page.locator('.clock-hm, .hd-time').count() <= 3 and page.locator('#clockHM').count() == 1, '화면 전체 시계 #clockHM 1곳뿐')
    hb = page.locator('.hd-grid .hbtn:visible')
    labels = [hb.nth(i).inner_text().strip() for i in range(hb.count())]
    check(hb.count() == 6 and labels[0].startswith('아이 모드') and labels[1] == '야간' and labels[2] == '설정' and labels[3].startswith('엄마 모드') and labels[4].startswith('화면구성') and labels[5] == '소리', '엄마 모드 2×3 버튼 순서 [아이 모드|야간|설정 / 엄마 모드|화면구성|소리] (새로고침은 아이 모드 전용)', labels)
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
    check(page.inner_text('#calloutBar .cb-label').strip() == '' and page.locator('#calloutBar .cb-label .ti-mail').count() == 1, 'v28 배너 라벨 — 글자 없이 mail 아이콘만')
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
    check(visible(page, '#layoutPop') and page.locator('#layoutPop .lp-item').count() == 6 and page.locator('#layoutPop [data-lay]').count() == 6 and page.locator('#layoutPop [data-lay="weekly"]').count() == 1, '화면구성 탭 → 6개 주제 체크박스 팝오버 (주간일정·복장&준비물·아빠·엄마·첫째·둘째)', page.locator('#layoutPop .lp-item').all_inner_texts())
    page.locator('#layoutPop [data-lay="k2"]').click(); page.wait_for_timeout(300)
    check('view-single' in (page.get_attribute('#board', 'class') or '') and visible(page, '.kidcol[data-kid="k1"]') and not visible(page, '.kidcol[data-kid="k2"]'), '팝오버 첫째 선택 → 단독 보기 (k2 숨김)')
    check(page.evaluate("() => localStorage.getItem('fd_view_mode_v1')") == 'k1', '기기별 localStorage.fd_view_mode_v1 = k1')
    check('5개' in page.inner_text('#btnLayout'), '화면구성 버튼 배지: 선택 5개 → 5개 표시', page.inner_text('#btnLayout'))
    d1 = dims(page)
    check(d1['docH'] == 678 and d1['docW'] == 1024, '1024×678 단독 보기: 스크롤 0·잘림 0', d1)
    page.screenshot(path=os.path.join(OUT, 'v23_index_single_1024x678.png'))
    page.reload(wait_until='networkidle'); page.wait_for_timeout(600)
    check('view-single' in (page.get_attribute('#board', 'class') or '') and visible(page, '.kidcol[data-kid="k1"]') and not visible(page, '.kidcol[data-kid="k2"]'), '단독 보기 리로드 후 유지 (기기별 저장)')
    page.click('#btnLayout'); page.wait_for_timeout(120)
    page.locator('#layoutPop [data-lay="k2"]').click(); page.wait_for_timeout(250)
    check(visible(page, '.kidcol[data-kid="k1"]') and visible(page, '.kidcol[data-kid="k2"]') and page.evaluate("() => localStorage.getItem('fd_view_mode_v1')") == 'all' and page.evaluate("() => localStorage.getItem('fd_layout_sections_v1')") is not None, '팝오버 둘째 다시 체크 → 두 아이 표시 · fd_layout_sections_v1 저장')
    page.keyboard.press('Escape')
    page.keyboard.press('Escape')

    # ================================================================ 3) 복장 & 준비물 자동 오늘/내일
    print('\n=== 3) 복장 & 준비물 — 04:00~12:59 오늘 / 13:00~03:59 내일 자동 전환 · 첫째/둘째 2칸 ===')
    sup_title = page.inner_text('#suppliesPanel .sup-title')
    check('복장&준비물' in sup_title, '왼쪽 상단 카드 제목 복장&준비물', sup_title)
    check(page.locator('#suppliesPanel [data-sup-open-table]').count() >= 2 and '7일 표' in page.inner_text('#suppliesPanel .sup-head'), '헤더 [7일 표] 버튼 + 평일 모드·자동 배지', page.inner_text('#suppliesPanel .sup-head'))
    check(page.inner_text('#suppliesPanel .mode-badge') == '평일' and '모드' not in page.inner_text('#suppliesPanel .mode-badge'), '모드 배지 단순화 표기 (평일 — 모드·자동 생략)', page.inner_text('#suppliesPanel .mode-badge'))
    hl = page.evaluate("() => { const q = s => document.querySelector(s).getBoundingClientRect(); const t = q('#suppliesPanel .sup-title'), d = q('#suppliesPanel [data-sup-daybadge]'), b = q('#suppliesPanel .sup-head .sup-toggle'); const mid = r => (r.top + r.bottom) / 2; return { sameRow: Math.abs(mid(t) - mid(d)) < 10 && Math.abs(mid(d) - mid(b)) < 10 && d.left > t.right - 1 && b.left > d.right - 1, dayrows: document.querySelectorAll('#suppliesPanel .sup-dayrow, #suppliesPanel .sup-switch-hint').length }; }")
    check(hl['sameRow'] and hl['dayrows'] == 0, '복장 & 준비물 헤더 한 줄 (제목 · 평일 · 날짜 배지 · 7일 표) · 둘째 줄 제거', hl)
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
    page.screenshot(path=os.path.join(OUT, 'v23_index_7day_1024x678.png'))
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
        c2, p2 = new_page(browser, 1024, 678, when, 'index.html', mode='kids')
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
    chkcnt = p3.locator('#suppliesPanel .sup-kcard[data-kid="k1"] .sup-chk').count()
    check(chkcnt == 0, '복장&준비물 카드 안 동그라미(◯) 체크 0개 — 글씨만', chkcnt)
    # V1.6: 동그라미 대신 글씨(칸) 탭 = 체크 토글 · 엄마 모드는 길게 누르면 인라인 편집
    p3.locator('#suppliesPanel .sup-kcard[data-kid="k1"] .sup-cell').first.click(); p3.wait_for_timeout(250)
    st = state_of(p3)
    ck = st.get('supChecks', {}).get('2026-12-22', {})
    cls_chk = p3.locator('#suppliesPanel .sup-kcard[data-kid="k1"] .sup-cell').first.get_attribute('class') or ''
    check(any(k.startswith('k1|') for k in ck.keys()) and 'checked' in cls_chk and p3.locator('#suppliesPanel .sup-cell.editing input').count() == 0, '엄마 모드: 글씨 탭 → 편집 대신 체크(취소선) · supChecks[2026-12-22] 저장', (list(ck.keys()), cls_chk))
    p3.locator('#suppliesPanel .sup-kcard[data-kid="k1"] .sup-cell').first.click(); p3.wait_for_timeout(250)
    st = state_of(p3)
    check(not st.get('supChecks', {}).get('2026-12-22', {}), '다시 탭 → 체크 해제', list(st.get('supChecks', {}).get('2026-12-22', {}).keys()))
    bb3 = box(p3, '#suppliesPanel .sup-kcard[data-kid="k1"] .sup-cell')
    p3.mouse.move(bb3['x'] + bb3['w'] / 2, bb3['y'] + bb3['h'] / 2)
    p3.mouse.down(); p3.wait_for_timeout(700); p3.mouse.up(); p3.wait_for_timeout(200)
    inpl = p3.locator('#suppliesPanel .sup-cell.editing input')
    check(inpl.count() == 1, '엄마 모드: 글씨를 길게 누르면 인라인 편집')
    p3.keyboard.press('Escape'); p3.wait_for_timeout(150)
    p3.locator('#suppliesPanel .sup-head [data-sup-open-table]').click(); p3.wait_for_timeout(250)
    mc = p3.locator('#supModal .sup-cell.today[data-kid="k1"] .sup-chk').first
    check(mc.count() == 1, '7일 표 모달에는 오늘 칸 ◯ 체크 유지', mc.count())
    mc.click(); p3.wait_for_timeout(250)
    st = state_of(p3)
    ck = st.get('supChecks', {}).get('2026-12-22', {})
    check(any(k.startswith('k1|') for k in ck.keys()), '7일 표 모달 ◯ 완료 체크 → supChecks[2026-12-22] 저장', list(ck.keys()))
    p3.locator('#supModal [data-sup-close-table]').click(); p3.wait_for_timeout(150)
    c3.close()

    # 복장&준비물 카드 표시 규칙: 학교일정·학원 숨김 · 복장(1줄) → 준비물(여러 줄) 고정 · 동그라미 없음 (저장 데이터는 보존)
    c4, p4 = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 9, 0, 0), 'index.html', mode='kids')
    p4.evaluate("() => { const st = JSON.parse(localStorage.getItem('fd_state_v1')); const mk = (id, label, val) => ({ id: id, label: label, mon: '', tue: val, wed: val, thu: '', fri: '', sat: '', sun: '', u: 0, du: {} }); st.supplies.k1 = [mk('sp_j', '준비물', '플룻, 독서책, 실내화, 물통, 필통'), mk('sp_s', '학교일정', '방학식'), mk('sp_h', '학원', '스코프'), mk('sp_b', '복장', '체육복')]; localStorage.setItem('fd_state_v1', JSON.stringify(st)); }")
    p4.reload(wait_until='networkidle'); p4.wait_for_timeout(600)
    sup4 = p4.evaluate("() => [...document.querySelectorAll('#suppliesPanel .sup-kcard[data-kid=\"k1\"] .sup-krow')].map(r => ({ label: r.querySelector('.sup-badge').textContent, cls: r.className, txt: r.querySelector('.sup-cell').textContent.trim(), chk: r.querySelectorAll('.sup-chk').length, cellH: Math.round(r.querySelector('.sup-cell').getBoundingClientRect().height), txtW: Math.round(r.querySelector('.sup-txt').getBoundingClientRect().width), wrap: getComputedStyle(r.querySelector('.sup-cell .sup-txt')).whiteSpace }))")
    st4 = state_of(p4)
    labels4 = [r['label'] for r in sup4]
    check(labels4 == ['복장', '준비물'], '복장&준비물 카드: 학교일정·학원 줄 숨김 · 순서는 복장 → 준비물 고정', labels4)
    check('bok' in sup4[0]['cls'] and 'jun' in sup4[1]['cls'] and sup4[0]['wrap'] == 'nowrap' and sup4[1]['wrap'] == 'normal' and sup4[1]['cellH'] > sup4[0]['cellH'] + 8 and sup4[0]['chk'] == 0 and sup4[1]['chk'] == 0, '복장=1줄 고정 / 준비물=여러 줄 줄바꿈 · 동그라미 0개', sup4)
    check(len(st4['supplies']['k1']) == 4 and any(r['label'] == '학교일정' for r in st4['supplies']['k1']) and any(r['label'] == '학원' for r in st4['supplies']['k1']), '숨긴 줄도 저장 데이터에는 그대로 보존 (4줄)', [r['label'] for r in st4['supplies']['k1']])
    p4.locator('#suppliesPanel .sup-kcard[data-kid="k1"] .sup-krow.sup-kr-jun .sup-cell').click(); p4.wait_for_timeout(250)
    st4b = state_of(p4)
    ck4 = st4b.get('supChecks', {}).get('2026-12-22', {})
    cls4 = p4.locator('#suppliesPanel .sup-kcard[data-kid="k1"] .sup-krow.sup-kr-jun .sup-cell').get_attribute('class') or ''
    check(any(k.startswith('k1|') for k in ck4.keys()) and 'checked' in cls4, '아이 모드: 준비물 글씨 탭 → 체크(취소선) · supChecks 저장', (list(ck4.keys()), cls4))
    c4.close()

    # ================================================================ 4) 엄마 체크리스트 + 모드 전환
    print('\n=== 4) 엄마 체크리스트 · 아이 모드 ↔ 엄마 모드 ===')
    check(page.inner_text('#momTodayPanel .mt-title').strip() == '엄마', '왼쪽 아래 카드 제목 엄마', page.inner_text('#momTodayPanel .mt-title'))
    check(page.locator('#momTodayPanel [data-mom-add]').count() == 1 and page.locator('#momTodayPanel [data-mt-all]').count() == 1, '[+ 추가] [전체보기] 버튼 존재')
    mb1 = box(page, '#suppliesPanel'); mb2 = box(page, '#momTodayPanel')
    check(mb2['y'] > mb1['y'] + mb1['h'] - 4 and abs(mb2['w'] - mb1['w']) < 4 and mb2['h'] > 100, '엄마 체크리스트가 준비물 아래 남은 세로 높이 사용', (round(mb1['h']), round(mb2['h'])))
    page.locator('#momTodayPanel [data-mt-all]').click(); page.wait_for_timeout(250)
    check(visible(page, '#momChecklistModal') and page.locator('#momChecklistModal .ml-row').count() == 4 and '엄마 체크리스트' in page.inner_text('#momListTitle'), '[전체보기] → 엄마 체크리스트 전체 보기 전용 모달 (오늘 4개)', page.locator('#momChecklistModal .ml-row').count())
    check(visible(page, '#board') and visible(page, '#leftCol') and not visible(page, '#momPanel'), '[전체보기] 모달: 아이 화면과 섞이지 않고 보드·왼쪽 컬럼 유지 (momPanel 안 열림)', page.get_attribute('#app', 'class'))
    check(page.locator('#momChecklistModal .ml-add').is_visible() and page.locator('#momChecklistModal .ml-edit').count() == 4, '엄마 모드 모달: [+ 추가] · 연필 편집 표시')
    page.locator('#momChecklistModal .ml-row [data-mom-done]').first.click(); page.wait_for_timeout(400)
    check('done' in (page.locator('#momChecklistModal .ml-row').first.get_attribute('class') or '') and '1/4' in page.inner_text('#momListSum'), '모달에서 완료 체크 → done · 오늘 1/4', page.inner_text('#momListSum'))
    page.locator('#momChecklistModal [data-ml-filter="all"]').click(); page.wait_for_timeout(200)
    check(page.locator('#momChecklistModal [data-ml-filter="all"]').get_attribute('class').find('on') >= 0, '모달 [전체] 탭 전환')
    page.keyboard.press('Escape'); page.wait_for_timeout(200)
    check(not visible(page, '#momChecklistModal'), 'Escape → 엄마 체크리스트 모달 닫힘')
    page.click('#btnKidsMode'); page.wait_for_timeout(250)
    check(visible(page, '#board') and visible(page, '#leftCol') and not visible(page, '#momPanel') and 'on' in (page.get_attribute('#btnKidsMode', 'class') or ''), '[아이 모드] → 3컬럼 아이 보드 복귀')
    ctx.close()

    # ================================================================ 5) 아이 카드 · 3×2 액션 · AR/1프로연산 · O/X
    print('\n=== 5) 아이 카드 — 오늘 일정 · 오늘 루틴 · 3×2 액션 · AR +1P/개 · 1프로연산 +5P/개 ===')
    ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 15, 29, 0), 'index.html')
    k1h = page.inner_text('.kidcol[data-kid="k1"] .khead')
    check('첫째' in k1h and '8세' not in k1h and '0' in k1h and 'P' in k1h and '평일' not in k1h and '완료' not in k1h and page.inner_text('#headerModeBadge') == '평일', '첫째 헤더 1줄 (이름 · ★ P · 모드 배지는 상단 날짜 옆으로 이동 · 3/4 완료 배지 없음 · 나이 숨김)', k1h.replace('\n', ' '))
    check(page.locator('.kidcol[data-kid="k1"] .kedit').count() == 1 and page.locator('.kidcol[data-kid="k2"] .kedit').count() == 1, '아이별 편집 연필 유지')
    check('일정' in page.inner_text('.kidcol[data-kid="k1"] .sched-sec .ksec-head') and page.locator('.kidcol[data-kid="k1"] .sched-sec .sl').count() == 4, '첫째 [버스] 일정 섹션 (등교·하교·방과후·귀가 4개)', page.locator('.kidcol[data-kid="k1"] .sched-sec .sl').all_inner_texts())
    check('오늘의 미션' in page.inner_text('.kidcol[data-kid="k1"] .krout-sec .ksec-head') and page.locator('.kidcol[data-kid="k1"] .krout-sec .rt').count() == 4, '첫째 [별] 오늘의 미션 4개')
    sh = box(page, '.kidcol[data-kid="k1"] .sched-sec'); rh = box(page, '.kidcol[data-kid="k1"] .krout-sec')
    check(rh['y'] > sh['y'] + sh['h'] - 2, '오늘 일정이 루틴보다 위 (상단 넉넉 배치)', (round(sh['h']), round(rh['h'])))
    rt_h = box(page, '.kidcol[data-kid="k1"] .krout-sec .rt')['h']
    check(rt_h >= 40, '시계 빠진 만큼 루틴 행 큼직 (≥40px)', round(rt_h, 1))

    t1 = page.locator('.kidcol[data-kid="k1"] .actbtn .act-title').all_inner_texts()
    t2 = page.locator('.kidcol[data-kid="k2"] .actbtn .act-title').all_inner_texts()
    check(t1 == ['한글책', '영어책', 'AR', '1프로연산', '보상상점', '성장기록'], '첫째 3×2 액션: 한글책/영어책/AR/1프로연산/보상상점/성장기록', t1)
    check(t2 == ['한글책', '영어책', '영어영상', '토도원', '보상상점', '성장기록'], '둘째 3×2 액션: 한글책/영어책/영어영상/토도원/보상상점/성장기록', t2)
    gb = [box(page, '.kidcol[data-kid="k1"] .actgrid .actbtn:nth-child(%d)' % (i + 1)) for i in range(6)]
    check(abs(gb[0]['y'] - gb[1]['y']) < 2 and abs(gb[2]['y'] - gb[3]['y']) < 2 and abs(gb[4]['y'] - gb[5]['y']) < 2 and gb[0]['y'] < gb[2]['y'] < gb[4]['y'], '액션 버튼 3행 × 2열 그리드', [(round(b['x']), round(b['y'])) for b in gb])
    g1 = box(page, '.kidcol[data-kid="k1"] .actgrid')
    check(g1['y'] + g1['h'] <= 678 and g1['y'] > rh['y'], '액션 그리드가 카드 하단에 모두 들어옴 (잘림 0)', (round(g1['y'] + g1['h']), ))
    subs1 = page.locator('.kidcol[data-kid="k1"] .actbtn .act-sub').all_inner_texts()
    check('오늘 0권 (권당 +1P)' in subs1[0] and '오늘 0권 (권당 +1P)' in subs1[1] and '오늘 0개 (권당 +1P)' in subs1[2] and '오늘 0개 (클리어 +5P)' in subs1[3], '액션 부제 v29 통일: 오늘 0권 (권당 +1P) · 오늘 0개 (권당 +1P) · 오늘 0개 (클리어 +5P)', subs1)
    subs2 = page.locator('.kidcol[data-kid="k2"] .actbtn .act-sub').all_inner_texts()
    check('오늘 총 0분' in subs2[2] and '오늘 총 0분' in subs2[3] and 'X' in page.inner_text('.kidcol[data-kid="k2"] [data-toggle="video"]'), '둘째 영어영상·토도원 초기 X 알약 · 오늘 총 0분', subs2)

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

    # 둘째 영어영상 / 토도원 O/X + 오늘 총 몇 분 (V1.5.8 sw v29: 탭 → 모달)
    clear_spy(page)
    page.locator('.kidcol[data-kid="k2"] [data-toggle="video"]').click(); page.wait_for_timeout(250)
    check(visible(page, '#learnModal') and '영어영상' in page.inner_text('#learnTitle') and page.locator('#learnBody [data-tg-add]').count() == 4 and page.locator('#learnBody [data-tg-reset]').count() == 1 and page.locator('#toggleMin').count() == 1,
          '둘째 영어영상 탭 → O/X · 오늘 총 몇 분 모달 (+10/+15/+20/+30분 · 0분 초기화 · 직접 입력)',
          page.inner_text('#learnBody').replace('\n', ' ')[:140])
    page.locator('#learnBody [data-learn-save]').click(); page.wait_for_timeout(300)
    k2s = state_of(page)['kids'][1]
    vb = page.locator('.kidcol[data-kid="k2"] [data-toggle="video"]')
    check(k2s['toggles'][tk]['video']['v'] is True and vb.get_attribute('aria-pressed') == 'true' and 'on' in (vb.get_attribute('class') or '') and k2s['points'] == 0, '둘째 영어영상 O 저장 → 하이라이트 · 포인트 0P', (k2s['toggles'], k2s['points']))
    check('영어영상 오늘 O' in page.inner_text('#toast') and 'done_good.mp3' in clips_of(page) and '오늘 총 0분' in vb.inner_text(), '영어영상 O 표시 · done_good.mp3 · 토스트', vb.inner_text().replace('\n', ' '))
    page.locator('.kidcol[data-kid="k2"] [data-toggle="video"]').click(); page.wait_for_timeout(200)
    page.locator('#learnBody [data-tg-add="20"]').click(); page.wait_for_timeout(120)
    check(page.input_value('#toggleMin') == '20' and '오늘 총 20분' in page.inner_text('#tgInfo'), '+20분 → 입력칸 20 · 오늘 총 20분 미리보기', page.input_value('#toggleMin'))
    page.locator('#learnBody [data-learn-save]').click(); page.wait_for_timeout(250)
    k2s = state_of(page)['kids'][1]
    check(k2s['toggles'][tk]['video']['m'] == 20 and '오늘 총 20분' in vb.inner_text(), '영어영상 +20분 저장 → 오늘 총 20분', (k2s['toggles'][tk].get('video'), vb.inner_text().replace('\n', ' ')))
    page.locator('.kidcol[data-kid="k2"] [data-toggle="video"]').click(); page.wait_for_timeout(200)
    page.locator('#learnBody [data-tg-add="10"]').click(); page.wait_for_timeout(120)
    page.locator('#learnBody [data-learn-save]').click(); page.wait_for_timeout(250)
    check(state_of(page)['kids'][1]['toggles'][tk]['video']['m'] == 30 and '오늘 총 30분' in vb.inner_text(), '다시 열어 +10분 → 누적 오늘 총 30분', vb.inner_text().replace('\n', ' '))
    page.locator('.kidcol[data-kid="k2"] [data-toggle="video"]').click(); page.wait_for_timeout(200)
    page.fill('#toggleMin', '5'); page.wait_for_timeout(100)
    page.locator('#learnBody [data-learn-save]').click(); page.wait_for_timeout(250)
    check(state_of(page)['kids'][1]['toggles'][tk]['video']['m'] == 5 and '오늘 총 5분' in vb.inner_text(), '직접 입력 5 → 오늘 총 5분 (덮어쓰기)', vb.inner_text().replace('\n', ' '))
    page.locator('.kidcol[data-kid="k2"] [data-toggle="video"]').click(); page.wait_for_timeout(200)
    page.locator('#learnBody [data-tg-reset]').click(); page.wait_for_timeout(120)
    page.locator('#learnBody [data-learn-save]').click(); page.wait_for_timeout(250)
    check(state_of(page)['kids'][1]['toggles'][tk]['video']['m'] == 0 and '오늘 총 0분' in vb.inner_text(), '0분 (초기화) → 오늘 총 0분', vb.inner_text().replace('\n', ' '))
    page.locator('.kidcol[data-kid="k2"] [data-toggle="todo"]').click(); page.wait_for_timeout(200)
    page.locator('#learnBody [data-tg-add="15"]').click(); page.wait_for_timeout(120)
    page.locator('#learnBody [data-learn-save]').click(); page.wait_for_timeout(300)
    k2s = state_of(page)['kids'][1]
    check(k2s['toggles'][tk]['todo']['v'] is True and k2s['toggles'][tk]['todo']['m'] == 15 and k2s['points'] == 0 and '오늘 총 15분' in page.inner_text('.kidcol[data-kid="k2"] [data-toggle="todo"]'), '둘째 토도원 O + 15분 → 오늘 총 15분 · 0P', (k2s['toggles'][tk].get('todo'), k2s['points']))

    # 리로드 보존
    page.reload(wait_until='networkidle'); page.wait_for_timeout(600)
    k1s = state_of(page)['kids'][0]
    k2s = state_of(page)['kids'][1]
    check(k1s['learn'][tk]['ar']['n'] == 4 and k1s['learn'][tk]['calc']['n'] == 5 and k1s['points'] == 29, '리로드 후 AR 4 · 1프로연산 5 · 29P 보존', (k1s['learn'][tk], k1s['points']))
    check('오늘 4개' in page.inner_text('.kidcol[data-kid="k1"] [data-learn="ar"]') and '오늘 5개' in page.inner_text('.kidcol[data-kid="k1"] [data-learn="calc"]'), '리로드 후 버튼 부제 오늘 N개 보존')
    check(page.locator('.kidcol[data-kid="k2"] [data-toggle="video"]').get_attribute('aria-pressed') == 'true' and page.locator('.kidcol[data-kid="k2"] [data-toggle="todo"]').get_attribute('aria-pressed') == 'true' and '오늘 총 15분' in page.inner_text('.kidcol[data-kid="k2"] [data-toggle="todo"]'), '리로드 후 영어영상 O(0분)·토도원 O(15분) 보존')
    # 모달에서 X 선택 → 취소
    page.locator('.kidcol[data-kid="k2"] [data-toggle="video"]').click(); page.wait_for_timeout(200)
    page.locator('#learnBody [data-tg-val="0"]').click(); page.wait_for_timeout(120)
    page.locator('#learnBody [data-learn-save]').click(); page.wait_for_timeout(250)
    vb = page.locator('.kidcol[data-kid="k2"] [data-toggle="video"]')
    check(state_of(page)['kids'][1]['toggles'][tk]['video']['v'] is False and vb.get_attribute('aria-pressed') == 'false' and 'X' in vb.inner_text() and state_of(page)['kids'][1]['points'] == 0, '영어영상 모달에서 X → 취소 · 0P 유지', vb.inner_text().replace('\n', ' '))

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

    # 루틴 타이머(+10P) 정상 동작 회귀 — v32 단일 버튼(.rt-act): START 탭 → 진행 중 아이콘 탭 = 완료
    page.locator('.kidcol[data-kid="k1"] .rt[data-rid="k1r1"] .rt-act').click(); page.wait_for_timeout(150)
    page.locator('.kidcol[data-kid="k1"] .rt[data-rid="k1r1"] .rt-act').click(); page.wait_for_timeout(250)
    k1s = state_of(page)['kids'][0]
    check(k1s['points'] == 39 and page.inner_text('.kidcol[data-kid="k1"] [data-rcount]') == '1/4' and page.locator('.kidcol[data-kid="k1"] [data-kdone]').count() == 0, '루틴 시작→완료 +10P · 미션 헤더 1/4 (기존 기능 유지 · 헤더 완료 배지 없음)', (k1s['points'], page.inner_text('.kidcol[data-kid="k1"] [data-rcount]')))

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
    page.screenshot(path=os.path.join(OUT, 'v23_index_3col_1280x800.png'))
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
    page.screenshot(path=os.path.join(OUT, 'v23_index_portrait_768x1024.png'))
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
    pk_i = page.evaluate("() => { const am = document.querySelector('#clockAm'), pm = document.querySelector('#clockPm'); const a = am.getBoundingClientRect(), b = pm.getBoundingClientRect(); return { amOn: am.classList.contains('on'), pmOn: pm.classList.contains('on'), stacked: a.bottom <= b.top + 1 && Math.abs(a.left - b.left) < 2 }; }")
    check(page.inner_text('#clockDate') == '2026년 12월 22일' and page.inner_text('#headerWeekday') == '화' and page.inner_text('#clockYest') == '(21일)' and page.inner_text('#clockToday') == '(22일)' and page.inner_text('#clockTom') == '(23일)' and page.get_attribute('#dateStrip', 'aria-label') == '2026년 12월 22일 화요일' and page.inner_text('#clockHM') == '3:29' and pk_i['pmOn'] and not pk_i['amOn'] and pk_i['stacked'], 'ipad 헤더 날짜 v34 (2026년 12월 22일 · [화|평일] · 어제(21일) | 오늘(22일) | 내일(23일)) + 12시간제 박스 시계 + 오전(위)/오후(아래) 세로 스택', page.inner_text('#clockDate') + ' | ' + page.inner_text('#clockHM') + ' | ' + str(pk_i))
    check(page.locator('#board .kdial').count() == 0 and page.locator('#board .dial-slice').count() == 0 and page.evaluate("() => document.querySelectorAll('#app svg.ti').length") >= 40, 'ipad: 아이 카드 시계 0개 · 투아이 SVG 아이콘 렌더', page.evaluate("() => document.querySelectorAll('#app svg.ti').length"))
    hb = page.locator('.hd-grid .hbtn:visible')
    check(hb.count() == 6, 'ipad: 엄마 모드 헤더 2×3 버튼 6개', [hb.nth(i).inner_text().strip() for i in range(6)])
    check('내일' in page.inner_text('#suppliesPanel [data-sup-daybadge]') and '수 12/23' in page.inner_text('#suppliesPanel [data-sup-daybadge]'), 'ipad: 15:29 → 내일 · 수 12/23 자동 배지', page.inner_text('#suppliesPanel [data-sup-daybadge]'))
    c1 = page.locator('#suppliesPanel .sup-kcard[data-kid="k1"] .sup-cell')
    check(c1.nth(0).inner_text().strip() == '체육복' and c1.nth(1).inner_text().strip() == '줄넘기', 'ipad: 첫째 내일(수) 복장 체육복 · 준비물 줄넘기', c1.nth(0).inner_text().strip())
    kc1 = box(page, '#suppliesPanel .sup-kcard[data-kid="k1"]'); kc2 = box(page, '#suppliesPanel .sup-kcard[data-kid="k2"]')
    check(kc1['x'] < kc2['x'] and abs(kc1['y'] - kc2['y']) < 4, 'ipad: 첫째·둘째 좌우 2칸', (round(kc1['x']), round(kc2['x'])))
    page.screenshot(path=os.path.join(OUT, 'v23_ipad_3col_678.png'))
    t1 = page.locator('.kidcol[data-kid="k1"] .actbtn .act-title').all_inner_texts()
    t2 = page.locator('.kidcol[data-kid="k2"] .actbtn .act-title').all_inner_texts()
    check(t1 == ['한글책', '영어책', 'AR', '1프로연산', '보상상점', '성장기록'] and t2 == ['한글책', '영어책', '영어영상', '토도원', '보상상점', '성장기록'], 'ipad: 액션 3×2 (첫째 AR/1프로연산 · 둘째 영어영상/토도원)', (t1, t2))
    gboxes = [box(page, '.kidcol[data-kid="k1"] .actgrid .actbtn:nth-child(%d)' % (i + 1)) for i in range(6)]
    check(abs(gboxes[0]['y'] - gboxes[1]['y']) < 2 and abs(gboxes[2]['y'] - gboxes[3]['y']) < 2 and gboxes[4]['y'] > gboxes[2]['y'], 'ipad: 액션 버튼 3행 × 2열', [(round(b['x']), round(b['y'])) for b in gboxes])

    # ipad AR 모달
    clear_spy(page)
    page.locator('.kidcol[data-kid="k1"] [data-learn="ar"]').click(); page.wait_for_timeout(250)
    check(visible(page, '#learnModal'), 'ipad: AR 탭 → 입력 모달')
    page.locator('#learnBody [data-learn-quick="2"]').click(); page.wait_for_timeout(120)
    page.screenshot(path=os.path.join(OUT, 'v23_ipad_ar_modal_678.png'))
    page.locator('#learnBody [data-learn-save]').click(); page.wait_for_timeout(350)
    k1s = state_of(page)['kids'][0]
    check(k1s['learn']['2026-12-22']['ar']['n'] == 2 and k1s['points'] == 2 and '오늘 2개' in page.inner_text('.kidcol[data-kid="k1"] [data-learn="ar"]'), 'ipad: AR 2개 → +2P · 오늘 2개', (k1s.get('learn'), k1s['points']))
    check('done_good.mp3' in clips_of(page), 'ipad: AR 저장 → Web Audio done_good.mp3 재생', clips_of(page))
    page.locator('.kidcol[data-kid="k1"] [data-learn="calc"]').click(); page.wait_for_timeout(200)
    page.locator('#learnBody [data-learn-quick="1"]').click(); page.wait_for_timeout(100)
    page.locator('#learnBody [data-learn-save]').click(); page.wait_for_timeout(300)
    k1s = state_of(page)['kids'][0]
    check(k1s['learn']['2026-12-22']['calc']['n'] == 1 and k1s['points'] == 7, 'ipad: 1프로연산 1개 → +5P (누적 7P)', (k1s['learn']['2026-12-22'].get('calc'), k1s['points']))
    # ipad 토글 (v29: 탭 → O/X · 오늘 총 몇 분 모달)
    page.locator('.kidcol[data-kid="k2"] [data-toggle="todo"]').click(); page.wait_for_timeout(300)
    check(visible(page, '#learnModal') and page.locator('#learnBody [data-tg-val]').count() == 2 and page.locator('#learnBody [data-tg-add]').count() == 4, 'ipad: 토도원 탭 → O/X · 몇 분 모달')
    page.locator('#learnBody [data-tg-add="15"]').click(); page.wait_for_timeout(120)
    page.locator('#learnBody [data-learn-save]').click(); page.wait_for_timeout(350)
    k2s = state_of(page)['kids'][1]
    check(k2s['toggles']['2026-12-22']['todo']['v'] is True and k2s['toggles']['2026-12-22']['todo']['m'] == 15 and k2s['points'] == 0 and page.locator('.kidcol[data-kid="k2"] [data-toggle="todo"]').get_attribute('aria-pressed') == 'true' and '오늘 총 15분' in page.inner_text('.kidcol[data-kid="k2"] [data-toggle="todo"]'), 'ipad: 둘째 토도원 O + 15분 → 오늘 총 15분 · 0P', k2s['toggles']['2026-12-22'].get('todo'))
    # ipad 메모 배너
    page.click('#calloutBar'); page.wait_for_timeout(200)
    page.fill('#cheerInput', '첫째 둘째 오늘도 화이팅!')
    page.locator('#cheerModal [data-cheer-save]').click(); page.wait_for_timeout(250)
    check(page.inner_text('#calloutText') == '첫째 둘째 오늘도 화이팅!' and state_of(page)['family']['cheer'] == '첫째 둘째 오늘도 화이팅!', 'ipad: 메모 배너 편집·저장', page.inner_text('#calloutText'))
    # ipad 화면구성 → 단독 보기
    page.click('#btnLayout'); page.wait_for_timeout(150)
    check(visible(page, '#layoutPop') and page.locator('#layoutPop .lp-item').count() == 6, 'ipad: 화면구성 6개 주제 체크박스 팝오버')
    page.locator('#layoutPop [data-lay="k2"]').click(); page.wait_for_timeout(350)
    check(visible(page, '.kidcol[data-kid="k1"]') and not visible(page, '.kidcol[data-kid="k2"]') and page.evaluate("() => localStorage.getItem('fd_view_mode_v1')") == 'k1', 'ipad: 화면구성 둘째 해제 → 첫째 단독 보기 · fd_view_mode_v1=k1')
    d1 = dims(page)
    check(d1['docH'] == 678 and d1['docW'] == 1024, 'ipad 단독 보기 1024×678: 스크롤 0', d1)
    page.screenshot(path=os.path.join(OUT, 'v23_ipad_single_678.png'))
    page.reload(wait_until='networkidle'); page.wait_for_timeout(700)
    check(visible(page, '.kidcol[data-kid="k1"]') and not visible(page, '.kidcol[data-kid="k2"]'), 'ipad: 단독 보기 리로드 유지')
    check(page.inner_text('#calloutText') == '첫째 둘째 오늘도 화이팅!' and state_of(page)['kids'][0]['points'] == 7 and state_of(page)['kids'][1]['toggles']['2026-12-22']['todo']['v'] is True, 'ipad: 리로드 후 메모·포인트·토글 보존')
    page.click('#btnLayout'); page.wait_for_timeout(120)
    page.locator('#layoutPop [data-lay="k2"]').click(); page.wait_for_timeout(250)
    check(visible(page, '.kidcol[data-kid="k1"]') and visible(page, '.kidcol[data-kid="k2"]'), 'ipad: 둘째 다시 체크 → 둘 다 복귀')
    page.keyboard.press('Escape'); page.wait_for_timeout(100)
    # ipad 7일 표 모달
    page.locator('#suppliesPanel .sup-head [data-sup-open-table]').click(); page.wait_for_timeout(250)
    check(visible(page, '#supModal') and page.locator('#supModal .sup-row').count() == 6, 'ipad: 7일 표 모달 6줄')
    bt = page.evaluate("() => { const e = document.querySelector('#supModal .sup-row.kid-sep td'); return e ? getComputedStyle(e).borderTopWidth + ' ' + getComputedStyle(e).borderTopColor : ''; }")
    check(bt == '3px rgb(181, 139, 79)', 'ipad: 7일 표 구분선 3px #B58B4F', bt)
    page.screenshot(path=os.path.join(OUT, 'v23_ipad_7day_modal_678.png'))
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
    page.screenshot(path=os.path.join(OUT, 'v23_ipad_portrait_768x1024.png'))
    ctx.close()

    # ipad 오늘 배지 화면 (09:00)
    ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 9, 0, 0), 'ipad.html')
    check('오늘' in page.inner_text('#suppliesPanel [data-sup-daybadge]') and '화 12/22' in page.inner_text('#suppliesPanel [data-sup-daybadge]') and page.get_attribute('#suppliesPanel', 'data-autotom') == '0', 'ipad 09:00 → 오늘 · 화 12/22 자동 배지', page.inner_text('#suppliesPanel [data-sup-daybadge]'))
    page.screenshot(path=os.path.join(OUT, 'v23_ipad_3col_678_today.png'))
    ctx.close()

    # ================================================================ 8) V1.6 (sw v22) — weather.json · 헤더 확대 · 아빠 일정 · 단독 보기 정렬 · 중앙 토스트
    print('\n=== 8) V1.6 (sw v22): weather.json · 헤더 확대 · 아빠 일정 · 단독 보기 2×3 · 중앙 토스트 ===')
    # 8-1) weather.json 파일 + 로컬 서버 HTTP 200 + sw v22 처리
    import urllib.request
    wj_path = os.path.join(ROOT, 'weather.json')
    wj = json.load(open(wj_path, encoding='utf-8')) if os.path.exists(wj_path) else {}
    check(wj.get('location') == '남양주 다산동' and wj.get('current', {}).get('temperature_2m') is not None and wj.get('max') is not None and wj.get('min') is not None and wj.get('pop') is not None and wj.get('code') is not None and wj.get('time') and 'generatedAt' in wj,
          'weather.json: 남양주 다산동 · 현재기온 · 최고/최저 · 강수확률 · 날씨코드 · 기준시각(KST)', {k: wj.get(k) for k in ('temp', 'max', 'min', 'pop', 'code', 'time', 'generatedAt')})
    try:
        rr = urllib.request.urlopen(URL + 'weather.json', timeout=5)
        wbody = rr.read().decode('utf-8')
        check(rr.status == 200 and '"temperature_2m"' in wbody and '"generatedAt"' in wbody, '로컬 서버 ./weather.json HTTP 200', rr.status)
    except Exception as ex:
        check(False, '로컬 서버 ./weather.json HTTP 200', str(ex))
    check("'./weather.json'" in sw_txt and 'weather\\.json' in sw_txt and "const VERSION = 'v37'" in sw_txt, 'sw.js v30: weather.json CORE 포함 + network-first 처리', '')
    check('weather.json' in src_ipad and "'./weather.json'" in src_app and "WEATHER_JSON_BUCKET" in src_ipad and "WEATHER_JSON_BUCKET" in src_app, 'index·ipad: weather.json 1순위 + 30분 버킷 요청 구현', '')
    wh = open(os.path.join(ROOT, '.github', 'workflows', 'update-weather.yml'), encoding='utf-8').read()
    check("cron: '*/30 * * * *'" in wh and 'workflow_dispatch' in wh and 'contents: write' in wh and 'tools/fetch_weather.py' in wh, 'update-weather.yml: 30분 크론 · 수동 실행 · contents: write', '')

    # 8-2) ipad: 같은 출처 weather.json 1순위 (외부 Open-Meteo 요청 0건)
    ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 15, 29, 0), 'ipad.html')
    wj_mock = json.dumps({'location': '남양주 다산동', 'current': {'time': '2026-12-22T15:15', 'temperature_2m': 7.7, 'apparent_temperature': 5.0, 'weather_code': 2, 'relative_humidity_2m': 55}, 'daily': {'temperature_2m_max': [9.9], 'temperature_2m_min': [-1.1], 'precipitation_probability_max': [20]}})
    wreq, ext = [], []
    page.route('**/weather.json*', lambda route: (wreq.append(route.request.url), route.fulfill(status=200, content_type='application/json', body=wj_mock))[1])
    page.route('**/api.open-meteo.com/**', lambda route: (ext.append(route.request.url), route.abort())[1])
    page.evaluate("() => { try { localStorage.removeItem('fd_weather_v1'); } catch (e) {} }")
    page.reload(wait_until='networkidle'); page.wait_for_timeout(700)
    wtxt = page.evaluate("() => document.querySelector('#weatherBox').textContent.replace(/\\s+/g, ' ')")
    check('7.7°' in wtxt and '구름 조금' in wtxt and '15:15 기준' in wtxt and '남양주 다산동' in wtxt, 'ipad: weather.json 1순위 로드 → 7.7° 구름 조금 · 15:15 기준', wtxt)
    check(any('weather.json?t=' in u for u in wreq) and len(ext) == 0, 'ipad: weather.json 만 요청 · Open-Meteo 외부 요청 0건', (wreq[:1], ext[:1]))
    page.unroute('**/weather.json*'); page.unroute('**/api.open-meteo.com/**')
    ctx.close()

    # 8-3) index: weather.json 실패(깨진 JSON) → Open-Meteo 폴백
    ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 15, 29, 0), 'index.html')
    om = []
    om_body = json.dumps({'current': {'time': '2026-12-22T15:15', 'temperature_2m': 3.3, 'apparent_temperature': 1.0, 'weather_code': 1, 'relative_humidity_2m': 40}, 'daily': {'temperature_2m_max': [5.5], 'temperature_2m_min': [-2.2], 'precipitation_probability_max': [10]}})
    page.route('**/weather.json*', lambda route: route.fulfill(status=200, content_type='application/json', body='not-json'))
    page.route('**/api.open-meteo.com/**', lambda route: (om.append(route.request.url), route.fulfill(status=200, content_type='application/json', body=om_body))[1])
    page.evaluate("() => { try { localStorage.removeItem('fd_weather_v1'); } catch (e) {} }")
    page.reload(wait_until='networkidle'); page.wait_for_timeout(800)
    wtxt2 = page.evaluate("() => document.querySelector('#weatherBox').textContent.replace(/\\s+/g, ' ')")
    check('3.3°' in wtxt2 and any('open-meteo.com' in u for u in om), 'index: weather.json 실패 → Open-Meteo 폴백으로 3.3° 표시', (wtxt2, len(om)))
    ctx.close()

    # 8-4) index·ipad 공통: 헤더 확대 · 아빠 일정 · 엄마 2줄 · 단독 보기 2×3 · 버튼 정중앙 · 중앙 토스트
    for file in ['index.html', 'ipad.html']:
        tag = 'index' if file == 'index.html' else 'ipad'
        ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 15, 29, 0), file)
        cs = page.evaluate("() => { const q = s => document.querySelector(s); const r = s => q(s).getBoundingClientRect(); const mid = rr => (rr.top + rr.bottom) / 2; const fh = r('#clockH'); const fcs = getComputedStyle(q('#clockH')); const d = r('#dateStrip'), w = r('#weatherBox'), c = r('#clockHM'), g = r('.hd-grid'); return { hm: parseFloat(getComputedStyle(q('#clockHM')).fontSize), cell: parseFloat(getComputedStyle(q('.mc-d')).fontSize), mon: parseFloat(getComputedStyle(q('.mc-month')).fontSize), ampm: parseFloat(getComputedStyle(q('.hd-time .ampm')).fontSize), monW: getComputedStyle(q('.mc-month')).fontWeight, flipBorder: fcs.borderTopWidth, flipBg: fcs.backgroundColor, flipShadow: fcs.boxShadow, flipPad: fcs.paddingTop, hbtn: Math.round(r('.hd-grid .hbtn').height), topbar: Math.round(r('.topbar').height), callout: Math.round(r('#calloutBar').height), boxH: Math.round(fh.height), boxW: Math.round(fh.width), order: d.right <= w.left + 2 && w.right <= c.left + 2 && c.right <= g.left + 2, sameRow: Math.abs(mid(d) - mid(w)) < 14 && Math.abs(mid(w) - mid(c)) < 14, seps: document.querySelectorAll('.hd-left .hd-sep').length, todayBg: getComputedStyle(q('.mc-cell.today')).backgroundColor, yestBg: getComputedStyle(q('.mc-cell.yest')).backgroundColor, monthVisible: r('.mc-month').width > 0 }; }")
        check(cs['hm'] >= 30 and cs['boxH'] >= 30 and cs['boxW'] >= 12 and cs['flipBorder'] == '0px' and cs['flipBg'] == 'rgba(0, 0, 0, 0)' and cs['flipShadow'] == 'none' and cs['flipPad'] == '0px' and cs['cell'] >= 10 and cs['hbtn'] >= 26 and cs['topbar'] >= 66 and cs['callout'] >= 30, '%s: 헤더 (박스 없는 숫자만 시계 · 날짜 3칸 · 버튼 26px+ · 헤더 66px+ · 배너 30px+)' % tag, cs)
        check(cs['mon'] >= 18 and cs['hm'] >= 44 and cs['ampm'] >= 13 and int(cs['monW']) >= 700, '%s v33 헤더 확대: 날짜 %.0fpx · 시계 %.0fpx · 오전/오후 %.0fpx · 굵기 %s' % (tag, cs['mon'], cs['hm'], cs['ampm'], cs['monW']), cs)
        check(cs['order'] and cs['sameRow'] and cs['seps'] == 2 and cs['todayBg'] == 'rgb(246, 218, 127)' and cs['yestBg'] != cs['todayBg'] and cs['monthVisible'], '%s: 헤더 왼쪽 4구역 [날짜 | 날씨 | 시간 | 설정 버튼] · 구분선 2 · 오늘 칸만 버터 강조' % tag, cs)
        dad = page.inner_text('#dadPanel').replace('\n', ' ')
        check('아빠' in dad and '07:40' in dad and '출근' in dad and '18:30' in dad and '귀가' in dad, '%s: 아빠 일정 칸 샘플 2개 표시 (시간 칸 07:40 출근 · 18:30 귀가)' % tag, dad)
        ds_chk = page.evaluate("() => { const q = s => document.querySelector(s); const dr = q('#dadPanel .dt-row'), tm = q('#momTodayPanel .mt-row'); const cs = (e, k) => k ? getComputedStyle(e)[k] : ''; const a = dr.querySelector('.mt-time').getBoundingClientRect(), b = tm.querySelector('.mt-time').getBoundingClientRect(); const h1 = q('#dadPanel .dt-head').getBoundingClientRect(), h2 = q('#momTodayPanel .mt-head').getBoundingClientRect(); const d = q('#dadPanel'), m = q('#momTodayPanel'); return { tw: Math.round(a.width), tw2: Math.round(b.width), tf: cs(dr.querySelector('.mt-time'), 'fontSize'), tf2: cs(tm.querySelector('.mt-time'), 'fontSize'), hh: Math.round(h1.height), hh2: Math.round(h2.height), bgSame: cs(d, 'backgroundColor') === cs(m, 'backgroundColor'), borderSame: cs(d, 'borderTopColor') === cs(m, 'borderTopColor'), dadHead: cs(q('#dadPanel .dt-head'), 'backgroundColor'), momHead: cs(q('#momTodayPanel .mt-head'), 'backgroundColor'), dadRows: document.querySelectorAll('#dadPanel .dt-row').length, dadH: Math.round(d.getBoundingClientRect().height) }; }")
        check(ds_chk['tw'] == ds_chk['tw2'] and ds_chk['tf'] == ds_chk['tf2'] and abs(ds_chk['hh'] - ds_chk['hh2']) <= 2 and ds_chk['bgSame'] and ds_chk['borderSame'] and ds_chk['dadRows'] == 2 and ds_chk['dadH'] <= 128, '%s: 아빠 일정 = 엄마 체크리스트 같은 구조 (시간 칸 폭·글자 · 헤더 높이 · 배경/테두리 통일 · 2줄 슬림)' % tag, ds_chk)
        check(ds_chk['dadHead'] == 'rgb(223, 236, 255)' and ds_chk['momHead'] == 'rgb(252, 226, 236)', '%s: 제목 헤더만 컬러 (아빠 파스텔 블루 / 엄마 파스텔 핑크)' % tag, (ds_chk['dadHead'], ds_chk['momHead']))
        sb = box(page, '#suppliesPanel'); dbx = box(page, '#dadPanel'); mb2 = box(page, '#momTodayPanel')
        check(sb['y'] < dbx['y'] < mb2['y'] and abs(dbx['h'] - sb['h']) < 50, '%s: 왼쪽 컬럼 [복장&준비물 → 아빠 일정 → 엄마 체크리스트] 순서 · 비슷한 높이' % tag, [(round(b['y']), round(b['h'])) for b in (sb, dbx, mb2)])
        ml = page.evaluate("() => { const l = document.querySelector('#momTodayList'); const lb = l.getBoundingClientRect(); const rows = [...document.querySelectorAll('#momTodayList .mt-row')]; const vis = rows.filter(r => { const b = r.getBoundingClientRect(); return b.top >= lb.top - 1 && b.bottom <= lb.bottom + 1; }).length; return { vis: vis, client: l.clientHeight, scroll: l.scrollHeight, more: (document.querySelector('.mt-more') || {}).textContent || '' }; }")
        check(ml['vis'] == 2 and ml['scroll'] > ml['client'] and '+2개 더' in ml['more'], '%s: 엄마 체크리스트 2줄 표시 + 스크롤 + "+2개 더 · 전체 보기"' % tag, ml)
        # 아빠 일정 편집 모달
        page.locator('#dadPanel [data-dad-open]').click(); page.wait_for_timeout(250)
        check(visible(page, '#dadModal') and '출근 07:40' in page.inner_text('#dadBody'), '%s: 아빠 일정 [편집] → 편집 모달' % tag)
        page.fill('#dadInput', '당직'); page.wait_for_timeout(80)
        page.locator('#dadBody [data-dad-item-add]').click(); page.wait_for_timeout(200)
        page.locator('#dadBody [data-dad-save]').click(); page.wait_for_timeout(400)
        st = state_of(page)
        ds = st.get('family', {}).get('dadSchedule', [])
        check(len(ds) == 3 and ds[2]['text'] == '당직' and st['family'].get('dadScheduleU', 0) > 0 and '당직' in page.inner_text('#dadPanel'), '%s: 아빠 일정 추가·저장 → family.dadSchedule 3개 · 패널 반영' % tag, [x.get('text') for x in ds])
        pg2 = page.reload(wait_until='networkidle'); page.wait_for_timeout(500)
        check('당직' in page.inner_text('#dadPanel') and len(state_of(page)['family']['dadSchedule']) == 3, '%s: 아빠 일정 리로드 후 유지' % tag)
        # 단독 보기 2행 × 3열 정렬
        page.click('#btnLayout'); page.wait_for_timeout(150)
        page.locator('#layoutPop [data-lay="k2"]').click(); page.wait_for_timeout(350)
        page.keyboard.press('Escape'); page.wait_for_timeout(100)
        ob = page.evaluate("() => [...document.querySelectorAll('.kidcol.view-on .actgrid .actbtn')].filter(e => e.getBoundingClientRect().height > 0).map(e => { const b = e.getBoundingClientRect(); return { t: e.querySelector('.act-title').textContent.trim(), x: Math.round(b.x), y: Math.round(b.y) }; })")
        order = [o['t'] for o in sorted(ob, key=lambda o: (round(o['y'] / 10.0), o['x']))]
        row_ys = sorted(set(round(o['y'] / 10.0) for o in ob))
        check(order == ['한글책', '영어책', '보상상점', 'AR', '1프로연산', '성장기록'] and len(row_ys) == 2, '%s: 단독 보기 2행×3열 — 한글책·영어책·보상상점 / AR·1프로연산·성장기록' % tag, (len(row_ys), order))
        ctr = page.evaluate("() => { const b = document.querySelector('.kidcol.view-on .act-reward'); const i = b.querySelector('.act-open-in'); const rb = b.getBoundingClientRect(), ri = i.getBoundingClientRect(); const g = document.querySelector('.kidcol.view-on .act-growth'); const gi = g.querySelector('.act-open-in'); const gb = g.getBoundingClientRect(), gri = gi.getBoundingClientRect(); const s = document.querySelector('.kidcol.view-on .rt-act'); const sl = s.querySelector('.rt-lbl'); const sb2 = s.getBoundingClientRect(), si = sl.getBoundingClientRect(); const c = (a, bb) => [Math.round(Math.abs((a.top + a.bottom) / 2 - (bb.top + bb.bottom) / 2)), Math.round(Math.abs((a.left + a.right) / 2 - (bb.left + bb.right) / 2))]; return { reward: c(ri, rb), growth: c(gri, gb), act: c(si, sb2) }; }")
        check(all(v[0] <= 2 and v[1] <= 2 for v in ctr.values()), '%s: 보상상점·성장기록·단일 진행 버튼(START) 내용 가로·세로 정중앙' % tag, ctr)
        # 중앙 대형 토스트 (+ ↩ 취소)
        page.locator('.kidcol.view-on .act-ko').click(); page.wait_for_timeout(500)
        tsel = '#toast .toast-in' if file == 'ipad.html' else '#toast'
        tb = box(page, tsel)
        tinfo = page.evaluate("(s) => { const e = document.querySelector(s); const cs = getComputedStyle(e); return { fs: parseFloat(cs.fontSize), pe: cs.pointerEvents, txt: e.innerText.replace(/\\n/g, ' ') }; }", tsel)
        check(tb is not None and abs(tb['x'] + tb['w'] / 2 - 512) <= 14 and abs(tb['y'] + tb['h'] / 2 - 339) <= 14 and tb['w'] >= 300 and tinfo['fs'] >= 22, '%s: 토스트 → 화면 정중앙 대형 팝업 (가로·세로 중앙 · 폭 300px+ · 글자 22px+)' % tag, {k: (round(v) if isinstance(v, float) else v) for k, v in tb.items()} if tb else None)
        check('↩ 취소' in tinfo['txt'], '%s: 중앙 토스트에 ↩ 취소 버튼 유지' % tag, tinfo['txt'][:50])
        ctx.close()

    # 8-5) ipad 1024×768 홈 화면 풀스크린(standalone): padding-top 24px · docH=768
    ctx, page = new_page(browser, 1024, 768, datetime.datetime(2026, 12, 22, 15, 29, 0), 'ipad.html')
    pt0 = page.evaluate("() => getComputedStyle(document.getElementById('app')).paddingTop")
    ctx.add_init_script("Object.defineProperty(navigator,'standalone',{get:function(){return true;}});")
    page.reload(wait_until='networkidle'); page.wait_for_timeout(600)
    ds768 = dims(page)
    pt1 = page.evaluate("() => getComputedStyle(document.getElementById('app')).paddingTop")
    check(pt0 == '6px' and pt1 == '24px' and ds768['docH'] == 768 and ds768['docW'] == 1024, 'ipad 768: 사파리 padding-top 6px / 풀스크린(standalone) 24px · docH=768 스크롤 0', (pt0, pt1, ds768))
    check(page.evaluate("() => document.querySelector('.topbar').getBoundingClientRect().top") >= 23, 'ipad 풀스크린: 상태바(≈20px) 아래로 헤더가 내려옴')
    page.screenshot(path=os.path.join(OUT, 'v23_ipad_3col_768_full.png'))
    ctx.close()
    # 8-6) 중앙 토스트 전용 스크린샷
    ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 15, 29, 0), 'ipad.html')
    page.locator('.kidcol[data-kid="k1"] .act-ko').click(); page.wait_for_timeout(600)
    page.screenshot(path=os.path.join(OUT, 'v23_ipad_toast_center_678.png'))
    ctx.close()

    # 8-7) 아이 모드 ↔ 엄마 모드 (편집 연필·추가·7일 표·설정 표시/숨김)
    for file in ['index.html', 'ipad.html']:
        tag = 'index' if file == 'index.html' else 'ipad'
        ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 15, 29, 0), file, mode='kids')
        kedit = page.evaluate("() => [...document.querySelectorAll('.kedit, .dt-add, .mt-add, .mt-edit, .cb-edit, .sup-edit-ico, .sup-open-table')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; }).length")
        check(kedit == 0 and 'kids-mode' in (page.get_attribute('#app', 'class') or '') and not visible(page, '#btnSettings'), '%s 아이 모드: 편집 연필·추가·7일 표 0개 · 설정 숨김' % tag, kedit)
        check(page.locator('#momTodayPanel [data-mt-all]').is_visible(), '%s 아이 모드: [전체 보기] 버튼은 보기 전용으로 유지' % tag)
        page.locator('#momTodayPanel [data-mt-all]').click(); page.wait_for_timeout(250)
        keditM = page.evaluate("() => [...document.querySelectorAll('#momChecklistModal .ml-add, #momChecklistModal .ml-edit')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; }).length")
        check(visible(page, '#momChecklistModal') and keditM == 0, '%s 아이 모드: 전체 보기 모달 — 편집 연필/+ 추가 숨김 · 보기/완료만' % tag, keditM)
        page.keyboard.press('Escape'); page.wait_for_timeout(150)
        check('on' in (page.get_attribute('#btnKidsMode', 'class') or '') and 'on' not in (page.get_attribute('#btnMomMode', 'class') or ''), '%s 아이 모드 버튼 활성' % tag)
        page.click('#calloutBar'); page.wait_for_timeout(150)
        check(not visible(page, '#cheerModal'), '%s 아이 모드: 배너 탭해도 편집 모달 안 열림' % tag)
        page.locator('#dadPanel').click(); page.wait_for_timeout(120)
        check(not visible(page, '#dadModal'), '%s 아이 모드: 아빠 일정 탭해도 편집 모달 안 열림' % tag)
        page.locator('#suppliesPanel .sup-kcard[data-kid="k1"] .sup-kcard-head').click(); page.wait_for_timeout(120)
        check(not visible(page, '#supModal'), '%s 아이 모드: 7일 표 안 열림' % tag)
        page.locator('#suppliesPanel .sup-kcard[data-kid="k1"] .sup-cell').first.click(); page.wait_for_timeout(120)
        check(page.locator('#suppliesPanel .sup-cell.editing input').count() == 0, '%s 아이 모드: 준비물 칸 인라인 편집 안 열림' % tag)
        # 아이 기능은 그대로 동작 (v32 단일 버튼: START 탭 → 진행 중 아이콘 탭 = 완료)
        page.locator('.kidcol[data-kid="k1"] .rt[data-rid="k1r1"] .rt-act').click(); page.wait_for_timeout(150)
        check(state_of(page).get('running', {}).get('k1') is not None, '%s 아이 모드: START 탭 → 타이머 시작 동작' % tag)
        page.locator('.kidcol[data-kid="k1"] .rt[data-rid="k1r1"] .rt-act').click(); page.wait_for_timeout(200)
        check(state_of(page)['kids'][0]['points'] == 10, '%s 아이 모드: 진행 중 아이콘 탭 → 완료 +10P 동작' % tag, state_of(page)['kids'][0].get('points'))
        page.locator('.kidcol[data-kid="k1"] .act-ko').click(); page.wait_for_timeout(250)
        check('한글책' in page.inner_text('#toast'), '%s 아이 모드: 한글책 +1 동작' % tag)
        # 엄마 모드 전환 → 연필·추가·설정 표시, 같은 3컬럼 화면 유지
        page.click('#btnMomMode'); page.wait_for_timeout(250)
        kedit2 = page.evaluate("() => [...document.querySelectorAll('.kedit, .dt-add, .mt-add, .mt-edit, .cb-edit, .sup-edit-ico')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; }).length")
        check(kedit2 >= 6 and visible(page, '#btnSettings') and 'mode-mom' in (page.evaluate("() => document.body.className") or ''), '%s 엄마 모드: 연필·추가·설정 표시' % tag, kedit2)
        check(visible(page, '#board') and visible(page, '#leftCol') and not visible(page, '#momPanel'), '%s 엄마 모드: 3컬럼 화면 그대로 (편집만 가능)' % tag)
        if file == 'ipad.html':
            page.evaluate("() => { const t = document.querySelector('#toast'); if (t) { t.classList.remove('on', 'has-action'); t.style.display = 'none'; } document.querySelectorAll('.star-fly').forEach(e => e.parentNode && e.parentNode.removeChild(e)); }")
            page.wait_for_timeout(150)
            page.screenshot(path=os.path.join(OUT, 'v23_ipad_mom_mode_678.png'))
        ctx.close()

    # 8-9) 아이 모드 6번째 버튼 [↻ 새로고침] (2×3 꽉 찬 대칭 · 데이터 보존)
    print('\n=== 8-9) 아이 모드 6번째 버튼 [↻ 새로고침] ===')
    for file in ['index.html', 'ipad.html']:
        tag = 'index' if file == 'index.html' else 'ipad'
        ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 15, 29, 0), file, mode='kids')
        vis = page.locator('.hd-grid .hbtn:visible')
        vl = [vis.nth(i).inner_text().strip() for i in range(vis.count())]
        check(vis.count() == 6 and vl[0].startswith('아이 모드') and vl[1] == '야간' and vl[2].startswith('엄마 모드') and vl[3].startswith('화면구성') and vl[4] == '소리' and vl[5] == '새로고침', '%s 아이 모드 2×3 꽉 찬 대칭 [아이 모드|야간|엄마 모드 / 화면구성|소리|새로고침]' % tag, vl)
        rb = page.evaluate("() => { const e = document.querySelector('#btnReload'); const b = e.getBoundingClientRect(); const s = document.querySelector('#btnSettings').getBoundingClientRect(); const sb = document.querySelector('#btnSound').getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height), settingsHidden: s.width === 0, icon: !!e.querySelector('svg.ti-reload'), sameRowAsSound: Math.abs(sb.y - b.y) < 2 && b.x > sb.x, kprog: document.querySelectorAll('.kidcol .kprog').length }; }")
        check(rb['w'] >= 60 and rb['h'] >= 23 and rb['settingsHidden'] and rb['icon'] and rb['sameRowAsSound'] and rb['kprog'] == 0, '%s 아이 모드: [↻ 새로고침] 버튼 (reload 아이콘 · 소리 오른쪽 6번째 칸) · 설정 숨김 · 헤더 아래 진행줄 0' % tag, rb)
        if file == 'index.html':
            ff = page.evaluate("() => ({ callout: getComputedStyle(document.querySelector('#calloutText')).fontFamily, kname: getComputedStyle(document.querySelector('.kname')).fontFamily, supname: getComputedStyle(document.querySelector('.sup-kname')).fontFamily, h3: getComputedStyle(document.querySelector('.ksec-head h3')).fontFamily, clock: getComputedStyle(document.querySelector('#clockHM')).fontFamily, modebadge: getComputedStyle(document.querySelector('.mode-badge')).fontFamily, btn: getComputedStyle(document.querySelector('.hbtn')).fontFamily })")
            check('OwnglyphBerry' in ff['callout'] and 'OwnglyphBerry' in ff['kname'] and 'OwnglyphBerry' in ff['supname'], 'index 서체: 한 줄 응원 메시지 · 아이 이름(아이카드+복장&준비물)만 온글잎 베리려원체', ff)
            check(all('Pretendard' in ff[k] and 'OwnglyphBerry' not in ff[k] for k in ('h3', 'clock', 'modebadge', 'btn')), 'index 서체: 제목·시계·배지·버튼 등 나머지는 Pretendard 통일', ff)
        if file == 'ipad.html':
            page.screenshot(path=os.path.join(OUT, 'v23_ipad_3col_678.png'))   # 아이 모드 3컬럼 (2×3 6칸 꽉 찬 대칭)
        page.locator('.kidcol[data-kid="k1"] .act-ko').click(); page.wait_for_timeout(300)
        before = page.evaluate("() => localStorage.getItem('fd_state_v1')")
        page.click('#btnReload')
        page.wait_for_timeout(1600)
        try:
            page.wait_for_load_state('networkidle', timeout=5000)
        except Exception:
            pass
        page.wait_for_timeout(500)
        after = page.evaluate("() => localStorage.getItem('fd_state_v1')")
        check(before is not None and before == after and page.locator('#btnReload').is_visible() and page.locator('#clockHM').inner_text() != '', '%s [↻ 새로고침] 클릭 → 페이지 새로고침 후 데이터(localStorage) 그대로 유지' % tag, 'same=%s' % (before == after))
        ctx.close()

    # 8-10) 타이머 실행 중 (첫째 1개 · 둘째 1개) — 줄·테두리·버튼이 끝까지 반듯 (iPad 3 실기기 수정 확인)
    print('\n=== 8-10) 타이머 실행 중 미션 행 (ipad 1024×678) ===')
    ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 15, 29, 0), 'ipad.html', mode='kids')
    page.locator('.kidcol[data-kid="k1"] .rt').nth(1).locator('.rt-act').click(); page.wait_for_timeout(250)
    page.locator('.kidcol[data-kid="k2"] .rt').nth(0).locator('.rt-act').click(); page.wait_for_timeout(3000)
    tr = page.evaluate("() => { const out = []; document.querySelectorAll('.kidcol .rt.running').forEach(li => { const card = li.closest('.kidcol').getBoundingClientRect(); const row = li.getBoundingClientRect(), act = li.querySelector('.rt-act').getBoundingClientRect(), timer = li.querySelector('.rt-timer').getBoundingClientRect(), bar = li.querySelector('.rt-bar').getBoundingClientRect(), barB = li.querySelector('.rt-bar b').getBoundingClientRect(); out.push({ rowW: Math.round(row.width), rowR: Math.round(row.right), cardR: Math.round(card.right), doneR: Math.round(act.right), actW: Math.round(act.width), actCls: li.querySelector('.rt-act').className, timerStartGap: Math.round(act.left - timer.right), barW: Math.round(bar.width), barR: Math.round(bar.right), barBW: Math.round(barB.width), txt: li.innerText.replace(/\\n/g, ' ') }); }); return { n: out.length, rows: out, kprog: document.querySelectorAll('.kprog').length, docH: document.documentElement.scrollHeight, docW: document.documentElement.scrollWidth }; }")
    okrow = tr['n'] == 2 and all(r['doneR'] <= r['cardR'] - 4 and r['timerStartGap'] >= 0 and abs(r['barR'] - r['rowR']) <= 2 and r['barW'] >= r['rowW'] - 2 and r['barBW'] >= 1 and 'rt-run' in r['actCls'] and 50 <= r['actW'] <= 62 for r in tr['rows'])
    check(okrow and tr['kprog'] == 0 and tr['docH'] == 678 and tr['docW'] == 1024, 'ipad 타이머 실행 중: 미션 행 폭 100% · 단일 아이콘 버튼(rt-run 56px) 카드 안 · 타이머↔버튼 겹침 0 · 진행 줄이 행 끝까지 · docH=678', tr)
    page.screenshot(path=os.path.join(OUT, 'v23_ipad_timer_678.png'))
    ctx.close()

    # 8-11) 엄마 모드 전용: 완료 미션 [↩ 취소] · [초기화] (포인트 차감 · 미션만 초기화)
    print('\n=== 8-11) 엄마 모드: 완료 미션 개별 취소 · 오늘의 미션 초기화 ===')
    for file in ['index.html', 'ipad.html']:
        tag = 'index' if file == 'index.html' else 'ipad'
        ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 15, 29, 0), file, mode='kids')
        dlgs = []
        page.on('dialog', lambda d: (dlgs.append(d.message), d.accept()))
        r0 = page.locator('.kidcol[data-kid="k1"] .rt').nth(0)
        r0.locator('.rt-act').click(); page.wait_for_timeout(120)
        r0.locator('.rt-act').click(); page.wait_for_timeout(240)
        st0 = state_of(page)
        check(st0['kids'][0]['points'] == 10, '%s 미션 완료(+10P) 준비' % tag, st0['kids'][0]['points'])
        hid = page.evaluate("() => ({ undo: getComputedStyle(document.querySelector('.kidcol[data-kid=\"k1\"] .rt.done .rt-undo')).display, reset: getComputedStyle(document.querySelector('.kidcol[data-kid=\"k1\"] .ksec-reset')).display })")
        check(hid['undo'] == 'none' and hid['reset'] == 'none', '%s 아이 모드: 완료 취소·초기화 버튼 숨김' % tag, hid)
        page.click('#btnMomMode'); page.wait_for_timeout(250)
        vis = page.evaluate("() => { const u = document.querySelector('.kidcol[data-kid=\"k1\"] .rt.done .rt-undo'); const b = u.getBoundingClientRect(); const cb = document.querySelector('.kidcol[data-kid=\"k1\"] .rt.done .rt-act'); return { disp: getComputedStyle(u).display, w: Math.round(b.width), txt: u.innerText.trim(), clearTxt: cb.innerText.replace(/\\s+/g, ' ').trim(), clearDis: cb.disabled, clearCls: cb.className, clearBg: getComputedStyle(cb).backgroundColor, reset: document.querySelector('.kidcol[data-kid=\"k1\"] .ksec-reset').innerText.trim(), resetDisp: getComputedStyle(document.querySelector('.kidcol[data-kid=\"k1\"] .ksec-reset')).display }; }")
        check(vis['disp'] != 'none' and vis['w'] >= 40 and '취소' in vis['txt'] and vis['clearTxt'] == 'CLEAR' and vis['clearDis'] is True and 'rt-clear' in vis['clearCls'] and vis['clearBg'] == 'rgb(242, 184, 166)' and vis['reset'] == '초기화' and vis['resetDisp'] != 'none', '%s 엄마 모드(v32): 완료 미션 [↩ 취소] + CLEAR 배지(첫째 핑크 #F2B8A6 · disabled) · 헤더 [초기화] 알약 표시' % tag, vis)
        # ① 개별 취소 → 미완료 + 정확히 -10P + 중앙 옐로우 팝업
        page.locator('.kidcol[data-kid="k1"] .rt').nth(0).locator('.rt-undo').click(); page.wait_for_timeout(300)
        st1 = state_of(page)
        cls0 = page.locator('.kidcol[data-kid="k1"] .rt').nth(0).get_attribute('class') or ''
        tl = page.inner_text('#toast')
        check(st1['kids'][0]['points'] == 0 and 'done' not in cls0 and '완료 취소' in tl and '-10P' in tl, '%s 미션 ↩ 취소 → 미완료 · 정확히 -10P · 토스트 "○○ 완료 취소 · -10P"' % tag, (st1['kids'][0]['points'], cls0, tl))
        # ② 2개 더 완료(+20P) + AR 2개(+2P) → [초기화] → 미션만 초기화 · 미션 포인트만 차감 · AR 기록 보존
        for i in (1, 2):
            rr = page.locator('.kidcol[data-kid="k1"] .rt').nth(i)
            rr.locator('.rt-act').click(); page.wait_for_timeout(110)
            rr.locator('.rt-act').click(); page.wait_for_timeout(200)
        page.locator('.kidcol[data-kid="k1"] [data-learn="ar"]').click(); page.wait_for_timeout(220)
        page.locator('#learnBody [data-learn-quick="2"]').click(); page.wait_for_timeout(100)
        page.locator('#learnBody [data-learn-save]').click(); page.wait_for_timeout(320)
        st2 = state_of(page)
        check(st2['kids'][0]['points'] == 22 and page.inner_text('.kidcol[data-kid="k1"] [data-rcount]') == '2/4', '%s 초기화 전: 미션 2개(+20P) + AR 2개(+2P) = 22P' % tag, (st2['kids'][0]['points'], page.inner_text('.kidcol[data-kid="k1"] [data-rcount]')))
        page.locator('.kidcol[data-kid="k1"] .ksec-reset').click(); page.wait_for_timeout(400)
        st3 = state_of(page)
        tl3 = page.inner_text('#toast')
        k1 = st3['kids'][0]
        tk3 = '2026-12-22'
        check(len(dlgs) == 1 and '초기화' in dlgs[0], '%s [초기화] → confirm 확인창 1회' % tag, dlgs[:1])
        check(k1['points'] == 2 and page.inner_text('.kidcol[data-kid="k1"] [data-rcount]') == '0/4' and page.locator('.kidcol[data-kid="k1"] .rt.done').count() == 0, '%s [초기화] → 0/4 · 미션 완료 0개 · 미션 포인트 -20P (남은 2P = AR 몫)' % tag, (k1['points'], page.inner_text('.kidcol[data-kid="k1"] [data-rcount]')))
        check('2개 초기화' in tl3 and '-20P' in tl3, '%s [초기화] 중앙 팝업 안내' % tag, tl3)
        check(k1['learn'][tk3]['ar']['n'] == 2 and '오늘 2개' in page.inner_text('.kidcol[data-kid="k1"] [data-learn="ar"]'), '%s [초기화]는 AR/책 기록을 건드리지 않음 (AR 2개 유지)' % tag, k1['learn'][tk3].get('ar'))
        ctx.close()

    # 8-8) 화면구성 5개 주제 체크박스 (기기별 fd_layout_sections_v1)
    ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 15, 29, 0), 'ipad.html', mode='kids')
    page.click('#btnLayout'); page.wait_for_timeout(200)
    page.screenshot(path=os.path.join(OUT, 'v23_ipad_layout_pop_678.png'))
    labels = page.locator('#layoutPop [data-lay]').all_inner_texts()
    check(len(labels) == 6 and all(any(k in t for t in labels) for k in ['주간일정', '복장', '아빠', '엄마', '첫째', '둘째']), 'ipad 화면구성 팝오버: 6개 체크박스 (주간일정·복장&준비물·아빠·엄마·첫째·둘째)', labels)
    check(all(page.get_attribute('#layoutPop [data-lay="%s"]' % k, 'aria-checked') == 'true' for k in ['weekly', 'supplies', 'dad', 'mom', 'k1', 'k2']), '처음엔 6개 모두 체크')
    w0 = box(page, '.kidcol[data-kid="k1"]')['w']
    for k in ['supplies', 'dad', 'mom']:
        page.locator('#layoutPop [data-lay="%s"]' % k).click(); page.wait_for_timeout(150)
    w1 = box(page, '.kidcol[data-kid="k1"]')['w']
    check(not visible(page, '#leftCol') and visible(page, '.kidcol[data-kid="k1"]') and visible(page, '.kidcol[data-kid="k2"]') and w1 > w0 + 80, '왼쪽 3주제 모두 해제 → 왼쪽 컬럼 숨김 · 아이 카드가 전체 폭으로 확장', (round(w0), round(w1)))
    stl = page.evaluate("() => JSON.parse(localStorage.getItem('fd_layout_sections_v1') || '{}')")
    check(stl.get('supplies') is False and stl.get('dad') is False and stl.get('mom') is False and stl.get('k1') is True and stl.get('k2') is True, 'localStorage.fd_layout_sections_v1 저장', stl)
    page.keyboard.press('Escape'); page.reload(wait_until='networkidle'); page.wait_for_timeout(600)
    check(not visible(page, '#leftCol') and visible(page, '.kidcol[data-kid="k1"]'), '리로드 후 화면구성 유지 (왼쪽 숨김)')
    page.click('#btnLayout'); page.wait_for_timeout(150)
    for k in ['supplies', 'dad', 'mom']:
        page.locator('#layoutPop [data-lay="%s"]' % k).click(); page.wait_for_timeout(120)
    check(visible(page, '#leftCol') and visible(page, '#suppliesPanel') and visible(page, '#dadPanel') and visible(page, '#momTodayPanel'), '복장&준비물·아빠·엄마 다시 체크 → 왼쪽 컬럼 복귀')
    page.locator('#layoutPop [data-lay="k2"]').click(); page.wait_for_timeout(250)
    check(visible(page, '.kidcol[data-kid="k1"]') and not visible(page, '.kidcol[data-kid="k2"]') and page.evaluate("() => localStorage.getItem('fd_view_mode_v1')") == 'k1', '둘째 해제 → 첫째 단독 보기 (기존 단독 보기 레이아웃)')
    page.locator('#layoutPop [data-lay="k2"]').click(); page.wait_for_timeout(200)
    # 마지막 1개는 해제 불가
    for k in ['weekly', 'supplies', 'dad', 'mom', 'k2']:
        page.locator('#layoutPop [data-lay="%s"]' % k).click(); page.wait_for_timeout(120)
    page.locator('#layoutPop [data-lay="k1"]').click(); page.wait_for_timeout(200)
    stl2 = page.evaluate("() => JSON.parse(localStorage.getItem('fd_layout_sections_v1') || '{}')")
    check(stl2.get('k1') is True and '최소 1개' in page.inner_text('#toast'), '마지막 1개 해제 시도 → 막고 안내 토스트', (stl2.get('k1'), page.inner_text('#toast')[:40]))
    ctx.close()


    # ================================================================ 9) V1.6 (sw v24) — 주간일정 바 · 방학/공휴일 · 루틴 [월~일] · 복장&준비물 7일 표 · 아빠 탭 · 엄마 모달 · 엄마 일정 날짜
    print('\n=== 9) V1.6 (sw v24): 주간일정 바 · 방학기간/공휴일 · 루틴 [월~일] 체크 · 복장&준비물 7일 표 · 아빠 탭 · 엄마 체크리스트 모달 · 엄마 일정 날짜 ===')
    for tag, hh in (('index', index_html), ('ipad', ipad_html)):
        check(all(('id="%s"' % i) in hh for i in ['weekBar', 'weekModal', 'momChecklistModal', 'momListBody', 'weekBody']), '%s: 주간일정 바 · 주간일정 편집 모달 · 엄마 체크리스트 전체 보기 모달 마크업' % tag)
        stabs = re.findall(r'data-stab="(\w+)"[^>]*>(?:<span[^>]*></span>)?([^<]+)</button>', hh[hh.index('id="settingsTabs"'):hh.index('</nav>')])
        check([t[0] for t in stabs] == ['kids', 'dad', 'mom', 'family', 'sync', 'lock', 'display'] and '아빠' in stabs[1][1], '%s: 부모 설정 탭 [아이 루틴 · 아빠 · 엄마 · 가족 · 동기화 · 잠금·보안 · 화면·소리]' % tag, stabs)
    for fname, src in (('app.js', src_app), ('ipad.app.js', src_ipad)):
        check(all(k in src for k in ['weeklyHighlights', 'vacationRanges', 'holidays', 'scheduleModePanelHTML', 'toggleExDay', 'settingsDadHTML', 'openMomChecklistModal', 'momDateLabel']), '%s: v24 함수·데이터 키 존재' % fname)

    # 9-1) index 1024×678 — 주간일정 7칸 바 위치·오늘 강조·아이 모드 읽기 전용
    ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 15, 29, 0), 'index.html', mode='kids')
    wb = page.evaluate("""() => { const q = s => document.querySelector(s); const r = s => q(s).getBoundingClientRect(); const w = r('#weekBar'), t = r('#topbar'), c = r('#calloutBar');
      const cells = [...document.querySelectorAll('#weekBar .wb-cell')]; return { docH: document.documentElement.scrollHeight, between: w.top >= t.bottom - 1 && w.bottom <= c.top + 1, h: Math.round(w.height), days: cells.map(e => e.querySelector('.wb-d').textContent), todayIdx: cells.findIndex(e => e.classList.contains('today')), todayTxt: (cells.find(e => e.classList.contains('today')) || {}).textContent || '', todayBg: getComputedStyle(cells.find(e => e.classList.contains('today'))).backgroundColor, otherBg: getComputedStyle(cells[0]).backgroundColor, label: q('#weekBar .wb-label').textContent.trim(), emptyDash: getComputedStyle(cells[0].querySelector('.wb-t'), '::before').content }; }""")
    check(wb['docH'] == 678 and wb['between'] and 22 <= wb['h'] <= 40, '주간일정 바: 헤더 아래 · 메모 배너 위 전체 폭 1줄 (높이 %dpx) · docH=678 스크롤 0' % wb['h'], wb)
    check(wb['days'] == ['월', '화', '수', '목', '금', '토', '일'] and wb['todayIdx'] == 1 and '화' in wb['todayTxt'] and wb['todayBg'] == 'rgb(251, 241, 207)' and wb['otherBg'] != wb['todayBg'], '주간일정 7칸 월~일 · 오늘(화) 버터 하이라이트(#FBF1CF)', (wb['days'], wb['todayTxt'], wb['todayBg']))
    check(wb['label'].startswith('주간일정') and wb['emptyDash'] in ('"—"', '—', '"—"'), '주간일정 라벨 + 빈 칸 은은한 — 표시', (wb['label'], wb['emptyDash']))
    page.locator('#weekBar .wb-cell').first.click(); page.wait_for_timeout(200)
    check(not visible(page, '#weekModal'), '아이 모드: 주간일정 칸 탭 → 읽기 전용 (편집 모달 안 열림)')
    # 화면구성: 주간일정 체크박스 끄고 켜기
    page.click('#btnLayout'); page.wait_for_timeout(150)
    page.locator('#layoutPop [data-lay="weekly"]').click(); page.wait_for_timeout(250)
    check(not visible(page, '#weekBar') and 'lay-no-week' in (page.get_attribute('#app', 'class') or ''), '화면구성에서 주간일정 해제 → 바 숨김')
    page.locator('#layoutPop [data-lay="weekly"]').click(); page.wait_for_timeout(250)
    check(visible(page, '#weekBar'), '화면구성에서 주간일정 다시 체크 → 바 표시')
    page.keyboard.press('Escape'); ctx.close()

    # 9-2) index 엄마 모드 — 주간일정 편집 모달 (7줄 한꺼번에 · 비우기 · 저장 · 동기화 필드)
    ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 15, 29, 0), 'index.html')
    page.locator('#weekBar .wb-cell[data-wb-day="1"]').click(); page.wait_for_timeout(250)
    check(visible(page, '#weekModal') and page.locator('#weekBody [data-wk-day]').count() == 7 and page.locator('#weekBody .wk-edit-day').all_inner_texts()[1].startswith('화'), '엄마 모드: 주간일정 칸 탭 → 월~일 7줄 편집 모달 (오늘 화 표시)')
    page.fill('#weekBody [data-wk-day="1"]', '방학식'); page.fill('#weekBody [data-wk-day="2"]', '소아과'); page.fill('#weekBody [data-wk-day="5"]', '캠핑')
    page.screenshot(path=os.path.join(OUT, 'v24_index_week_modal_1024.png'))
    page.locator('#weekBody [data-wk-save]').click(); page.wait_for_timeout(300)
    stw = state_of(page)['family']
    check(not visible(page, '#weekModal') and stw.get('weeklyHighlights', {}).get('1') == '방학식' and stw.get('weeklyHighlights', {}).get('5') == '캠핑' and stw.get('weeklyHighlightsU', 0) > 0, '주간일정 저장 → state.family.weeklyHighlights + weeklyHighlightsU (LWW 동기화 대상)', stw.get('weeklyHighlights'))
    check('방학식' in page.inner_text('#weekBar .wb-cell[data-wb-day="1"]') and '소아과' in page.inner_text('#weekBar .wb-cell[data-wb-day="2"]') and '캠핑' in page.inner_text('#weekBar .wb-cell[data-wb-day="5"]') and '오늘' not in page.inner_text('#weekBar'), '저장 즉시 주간일정 바 반영', page.inner_text('#weekBar').replace('\\n', '|'))
    page.reload(wait_until='networkidle'); page.wait_for_timeout(600)
    check('소아과' in page.inner_text('#weekBar'), '리로드 후 주간일정 유지')
    ctx.close()

    # 9-3) 방학 기간(날짜 범위) → 자동 방학 모드 / 종료 다음 날 평일 복귀
    ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 15, 29, 0), 'index.html')
    page.click('#btnSettings'); page.wait_for_timeout(300)
    page.locator('#settingsBody [data-panel="mode"] [data-add-vac]').click(); page.wait_for_timeout(350)
    check(page.locator('#settingsBody .vac-ed input[data-vf="start"]').count() == 1 and page.locator('#settingsBody .vac-ed input[data-vf="end"]').count() == 1, '부모 설정 일정 모드: 방학 기간(시작일~종료일) 입력 UI 추가')
    page.locator('#settingsBody .vac-ed input[data-vf="start"]').fill('2026-12-22'); page.wait_for_timeout(200)
    page.locator('#settingsBody .vac-ed input[data-vf="end"]').fill('2027-01-31'); page.wait_for_timeout(450)
    stv = state_of(page)['family']
    check(stv['vacationRanges'][0]['start'] == '2026-12-22' and stv['vacationRanges'][0]['end'] == '2027-01-31' and stv.get('vacationRangesU', 0) > 0, '방학 기간 state.family.vacationRanges 저장 (시작~종료 · LWW)', stv['vacationRanges'])
    check(page.inner_text('#suppliesPanel [data-mode-badge]') == '방학' and page.inner_text('#headerModeBadge') == '방학' and page.evaluate("() => document.querySelectorAll('.kidcol .kmode,.kidcol [data-kmode]').length") == 0, '오늘이 방학 기간에 포함 → 자동 방학 모드 (복장&준비물 배지 방학 · 상단 날짜 옆 배지 방학 · 아이 카드 0)', (page.inner_text('#suppliesPanel [data-mode-badge]'), page.inner_text('#headerModeBadge')))
    page.locator('#settingsBody .vac-ed input[data-vf="start"]').fill('2026-12-24'); page.wait_for_timeout(450)
    check(page.inner_text('#suppliesPanel [data-mode-badge]') == '평일' and page.inner_text('#headerModeBadge') == '평일', '방학 시작 전(12/24~) → 자동으로 평일 모드 복귀 (상단 배지 평일)', page.inner_text('#suppliesPanel [data-mode-badge]'))
    page.locator('#settingsBody [data-del-vac]').click(); page.wait_for_timeout(350)
    check(len(state_of(page)['family']['vacationRanges']) == 0, '방학 기간 삭제')
    ctx.close()

    # 9-4) 공휴일 · 휴교일 → 자동 휴일 모드(주말 루틴)
    ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 15, 29, 0), 'index.html')
    hs0 = state_of(page)['family']['holidays']
    check(any(h['date'] == '2026-12-25' for h in hs0) and any(h['date'] == '2027-01-01' for h in hs0), '기본 공휴일 2026-12-25 성탄절 · 2027-01-01 신정 안전 제공', hs0)
    page.evaluate("() => { const st = JSON.parse(localStorage.getItem('fd_state_v1')); st.family.holidays.push({ id: 'hol-test', date: '2026-12-22', label: '재량휴업일' }); localStorage.setItem('fd_state_v1', JSON.stringify(st)); }")
    page.reload(wait_until='networkidle'); page.wait_for_timeout(600)
    check(page.inner_text('#suppliesPanel [data-mode-badge]') == '휴일' and page.inner_text('#headerModeBadge') == '휴일' and '재량휴업일' in page.get_attribute('#suppliesPanel [data-mode-badge]', 'title') and '재량휴업일' in page.get_attribute('#headerModeBadge', 'title'), '오늘이 공휴일·휴교일 → 자동 휴일 모드 (배지 휴일 · 상단 배지 휴일 · 주말 루틴)', page.get_attribute('#suppliesPanel [data-mode-badge]', 'title'))
    page.click('#btnSettings'); page.wait_for_timeout(300)
    page.locator('#settingsTabs [data-stab="family"]').click(); page.wait_for_timeout(250)
    check(page.locator('#settingsBody [data-panel="mode"] [data-add-vac]').count() == 1 and page.locator('#settingsBody [data-panel="mode"] [data-add-hol]').count() == 1 and page.locator('#settingsBody .hol-ed').count() == 3, '가족 탭에도 가족 일정 모드(방학 기간 · 공휴일) 섹션', page.locator('#settingsBody .hol-ed').count())
    ctx.close()

    # 9-5) 아침·저녁 공통 루틴 [월~일] 토글 알약 · 기존 예외 데이터 호환
    ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 15, 29, 0), 'index.html')
    page.click('#btnSettings'); page.wait_for_timeout(300)
    cards = page.locator('#settingsBody .ex-card')
    pills0 = page.locator('#settingsBody .ex-card[data-exid="k1r1"] .ex-pill')
    check(cards.count() == 3 and pills0.count() == 7 and [pills0.nth(i).inner_text().strip() for i in range(7)] == ['월', '화', '수', '목', '금', '토', '일'], '아침·저녁 공통 루틴마다 [월~일] 요일 토글 알약 (7개씩)', cards.count())
    page.locator('#settingsBody .ex-card[data-exid="k1r1"] .ex-pill[data-exday="tue"]').click(); page.wait_for_timeout(450)
    ex1 = state_of(page)['kids'][0]['plan']['exceptions'].get('tue', {}).get('k1r1', {})
    check(ex1.get('skip') is True and 'off' in (page.locator('#settingsBody .ex-card[data-exid="k1r1"] .ex-pill[data-exday="tue"]').get_attribute('class') or ''), '화요일 알약 해제 → exceptions.tue.k1r1.skip=true (제외)', ex1)
    check('기상 및 세수' not in page.locator('.kidcol[data-kid="k1"] .krout-sec .rt-title').all_inner_texts(), '화요일 제외 즉시 오늘 보드 루틴에서 빠짐')
    page.locator('#settingsBody .ex-card[data-exid="k1r1"] .ex-pill[data-exday="tue"]').click(); page.wait_for_timeout(450)
    ex2 = state_of(page)['kids'][0]['plan']['exceptions'].get('tue', {}).get('k1r1', {})
    check(ex2.get('cleared') is True and 'on' in (page.locator('#settingsBody .ex-card[data-exid="k1r1"] .ex-pill[data-exday="tue"]').get_attribute('class') or '') and '기상 및 세수' in page.locator('.kidcol[data-kid="k1"] .krout-sec .rt-title').all_inner_texts(), '다시 탭 → cleared=true 로 복원 (기존 예외 데이터와 같은 형식 호환)', ex2)
    # 기존 예외(다른 요일 skip)가 있으면 알약이 꺼진 채로 표시
    page.evaluate("() => { const st = JSON.parse(localStorage.getItem('fd_state_v1')); st.kids[0].plan.exceptions.wed = { k1r1: { skip: true, u: Date.now() } }; localStorage.setItem('fd_state_v1', JSON.stringify(st)); }")
    page.reload(wait_until='networkidle'); page.wait_for_timeout(600); page.click('#btnMomMode'); page.wait_for_timeout(200); page.click('#btnSettings'); page.wait_for_timeout(300)
    check('off' in (page.locator('#settingsBody .ex-card[data-exid="k1r1"] .ex-pill[data-exday="wed"]').get_attribute('class') or '') and 'skip' not in (page.locator('#settingsBody .ex-card[data-exid="k1r1"] .ex-pill[data-exday="thu"]').get_attribute('class') or ''), '기존 예외 데이터(skip)도 수요일 알약 off 로 그대로 표시')
    ctx.close()

    # 9-6) 복장 & 준비물 — 부모 설정 주 7일 세로 표 개편 (+ 기존 다른 줄 보존)
    ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 15, 29, 0), 'index.html')
    page.click('#btnSettings'); page.wait_for_timeout(300)
    supPanel = page.locator('#settingsBody #settingsSupplies')
    check('복장 & 준비물' in supPanel.inner_text() and '하루일정&준비물 줄' not in supPanel.inner_text() and page.locator('#settingsBody .sup7-row').count() == 7, '부모 설정 제목 복장 & 준비물 · 월~일 7행 세로 표', page.locator('#settingsBody .sup7-row').count())
    rd0 = page.locator('#settingsBody .sup7-row[data-sup7-day="mon"]')
    check(rd0.locator('.sup7-day').inner_text() == '월' and rd0.locator('input.sup7-bok').count() == 1 and rd0.locator('textarea.sup7-jun').count() == 1 and page.locator('#settingsBody .sup7-row.today .sup7-day').inner_text() == '화', '각 요일 행: 요일 · 복장(1줄 input) · 준비물(여러 줄 textarea) / 오늘(화) 강조')
    page.locator('#settingsBody .sup7-row[data-sup7-day="wed"] .sup7-bok').fill('체육복')
    page.locator('#settingsBody .sup7-row[data-sup7-day="wed"] .sup7-jun').fill('줄넘기 · 물통')
    page.wait_for_timeout(200); page.locator('#settingsBody .sup7-row[data-sup7-day="wed"] .sup7-jun').blur(); page.wait_for_timeout(350)
    supw = state_of(page)['supplies']['k1']
    bokw = [r for r in supw if r['id'] == [x for x in supw if '복장' in x['label']][0]['id']][0]
    junw = [r for r in supw if r['id'] == [x for x in supw if '준비' in x['label']][0]['id']][0]
    check(bokw['wed'] == '체육복' and junw['wed'] == '줄넘기 · 물통', '7일 표 입력 → state.supplies 저장 (수요일 복장·준비물)', (bokw['wed'], junw['wed']))
    check('체육복' in page.inner_text('#suppliesPanel .sup-kcard[data-kid="k1"] .sup-krow.sup-kr-bok') and page.locator('#suppliesPanel .sup-kcard[data-kid="k1"] .sup-krow.sup-kr-jun .sup-cell').first.inner_text().strip() != '', '메인 보드 복장&준비물 카드에 바로 반영')
    check(page.locator('#settingsBody .sup7-extra').count() == 1 and '행사' in page.locator('#settingsBody .sup7-extra summary').inner_text() and any(r['label'] == '행사·메모' for r in supw), '다른 줄(행사·메모 등)은 삭제하지 않고 기타 줄 보존(접이식)에 그대로 유지', [r['label'] for r in supw])
    ctx.close()

    # 9-7) 부모 설정 아빠 탭 — 메인 카드 [편집] 모달과 같은 state.family.dadSchedule
    ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 15, 29, 0), 'index.html')
    page.click('#btnSettings'); page.wait_for_timeout(300)
    page.locator('#settingsTabs [data-stab="dad"]').click(); page.wait_for_timeout(300)
    check(page.locator('#settingsBody .dad-tab-row').count() == 2 and page.locator('#settingsBody .dad-tab-row input').first.input_value() == '출근 07:40', '부모 설정 아빠 탭: 기존 아빠 일정 목록 표시', page.evaluate("() => [...document.querySelectorAll('#settingsBody .dad-tab-row input')].map(e => e.value)"))
    chips = page.locator('#settingsBody [data-dad-tab-preset]').all_inner_texts()
    check([c.replace('+', '').strip() for c in chips] == ['출근', '귀가', '저녁 약속', '당직', '회식', '야근'], '빠른 칩 6종 (출근·귀가·저녁 약속·당직·회식·야근)', chips)
    page.locator('#settingsBody [data-dad-tab-preset="당직"]').click(); page.wait_for_timeout(300)
    page.locator('#settingsBody .dad-tab-row input[type=text]').first.fill('출근 07:10'); page.wait_for_timeout(200)
    page.locator('#settingsBody .dad-tab-row input[type=text]').first.blur(); page.wait_for_timeout(350)
    dsd = state_of(page)['family']['dadSchedule']
    check([x['text'] for x in dsd] == ['출근 07:10', '귀가 18:30', '당직'] and state_of(page)['family'].get('dadScheduleU', 0) > 0, '아빠 탭 추가·수정 → state.family.dadSchedule + dadScheduleU 저장', dsd)
    check('07:10' in page.inner_text('#dadPanel') and '당직' in page.inner_text('#dadPanel'), '메인 화면 아빠 일정 카드에 즉시 반영')
    page.click('#settingsClose'); page.wait_for_timeout(150)
    page.click('#dadPanel [data-dad-open]'); page.wait_for_timeout(250)
    check(page.locator('#dadBody .dad-edit-txt').all_inner_texts() == ['출근 07:10', '귀가 18:30', '당직'], '메인 카드 [편집] 모달과 100% 같은 데이터', page.locator('#dadBody .dad-edit-txt').all_inner_texts())
    page.click('#dadClose'); page.wait_for_timeout(150)
    page.click('#btnSettings'); page.wait_for_timeout(250)
    page.locator('#settingsTabs [data-stab="dad"]').click(); page.wait_for_timeout(250)
    page.locator('#settingsBody [data-dad-del]').first.click(); page.wait_for_timeout(300)
    check([x['text'] for x in state_of(page)['family']['dadSchedule']] == ['귀가 18:30', '당직'], '아빠 탭에서 삭제 → dadSchedule 반영')
    ctx.close()

    # 9-8) 엄마 체크리스트 전체 보기 모달 + 엄마 일정 날짜(1회) 선택
    ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 15, 29, 0), 'index.html')
    page.locator('#momTodayPanel [data-mt-all]').click(); page.wait_for_timeout(300)
    check(visible(page, '#momChecklistModal') and page.locator('#momChecklistModal .ml-row').count() == 4 and page.locator('#momChecklistModal .ml-edit').count() == 4 and page.locator('#momChecklistModal .ml-add').count() == 1, '엄마 체크리스트 [전체 보기] → 전용 모달 (오늘 4개 · 편집·추가 포함)')
    mbg = page.evaluate("() => getComputedStyle(document.querySelector('#momChecklistModal .momlist-head')).backgroundColor")
    check(mbg == 'rgb(252, 226, 236)', '모달 제목 밴드 파스텔 핑크(#FCE2EC)', mbg)
    page.locator('#momChecklistModal .ml-add').click(); page.wait_for_timeout(300)
    check(visible(page, '#momEditModal') and page.locator('#momEditBody [data-mf="date"]').count() == 1 and page.locator('#momEditBody [data-mom-dquick]').count() == 3, '엄마 일정 추가 모달: 날짜(선택 · 1회 일정) 필드 + 빠른 버튼 [오늘][내일][반복으로]')
    page.fill('#momEditBody [data-mf="title"]', '치과')
    page.locator('#momEditBody [data-mom-dquick="tom"]').click(); page.wait_for_timeout(120)
    check(page.input_value('#momEditBody [data-mf="date"]') == '2026-12-23' and '12/23(수) 1회' in page.inner_text('#momEditDesc'), '빠른 버튼 [내일] → 날짜 2026-12-23 · 알림 안내에 12/23(수) 1회 표시', page.inner_text('#momEditDesc'))
    page.screenshot(path=os.path.join(OUT, 'v24_index_mom_edit_date_1024.png'))
    page.locator('#momEditBody [data-mom-edit-save]').click(); page.wait_for_timeout(400)
    mnew = state_of(page)['momItems'][-1]
    check(mnew['title'] == '치과' and mnew.get('date') == '2026-12-23', '날짜 지정(2026-12-23) → momItems.date 저장 (그 날짜에만 표시 · Firebase 동기화 대상)', (mnew.get('title'), mnew.get('date')))
    check(page.locator('#momChecklistModal .ml-row').count() == 4, '오늘(12/22) 목록에는 12/23 1회 일정이 보이지 않음 (그 날짜에만)', page.locator('#momChecklistModal .ml-row').count())
    page.locator('#momChecklistModal [data-ml-filter="all"]').click(); page.wait_for_timeout(250)
    badges = page.locator('#momChecklistModal .mom-date-badge').all_inner_texts()
    check(page.locator('#momChecklistModal .ml-row').count() == 5 and any('12/23' in b and '1회' in b for b in badges), '전체 탭: 1회 일정에 날짜 배지(12/23 1회) 표시', badges)
    page.screenshot(path=os.path.join(OUT, 'v24_index_momlist_all_1024.png'))
    page.keyboard.press('Escape'); page.wait_for_timeout(200); ctx.close()

    # 9-9) ipad.html — 주간일정 바·모달·설정 아빠 탭·7일 표·요일 알약·모달 (ES5)
    ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 15, 29, 0), 'ipad.html', mode='kids')
    page.evaluate("""() => { const st = JSON.parse(localStorage.getItem('fd_state_v1')); st.family.weeklyHighlights = { 0: '', 1: '방학식', 2: '소아과', 3: '', 4: '', 5: '캠핑', 6: '' }; st.family.weeklyHighlightsU = Date.now(); st.family.cheer = '유정아 오늘도 고생 많았어! 사랑해'; st.family.cheerU = Date.now(); localStorage.setItem('fd_state_v1', JSON.stringify(st)); }""")
    page.reload(wait_until='networkidle'); page.wait_for_timeout(700)
    di = dims(page)
    check(di['docH'] == 678 and di['docW'] == 1024 and visible(page, '#weekBar') and page.locator('#weekBar .wb-cell').count() == 7, 'ipad 1024×678: 주간일정 7칸 바 포함 docH=678 스크롤 0', di)
    check('방학식' in page.inner_text('#weekBar') and '소아과' in page.inner_text('#weekBar .wb-cell.today') and '캠핑' in page.inner_text('#weekBar') and '유정아 오늘도 고생 많았어' in page.inner_text('#calloutText'), 'ipad: 주간일정 바(오늘 소아과) + 응원 메시지 배너 + 3컬럼', page.inner_text('#weekBar').replace('\\n', '|'))
    page.screenshot(path=os.path.join(OUT, 'v24_ipad_3col_678.png'))
    page.click('#btnMomMode'); page.wait_for_timeout(300)
    page.locator('#weekBar .wb-cell[data-wb-day="1"]').click(); page.wait_for_timeout(300)
    check(visible(page, '#weekModal') and page.locator('#weekBody [data-wk-day]').count() == 7 and page.input_value('#weekBody [data-wk-day="1"]') == '방학식', 'ipad: 주간일정 편집 모달 (7줄 · 기존 값 유지)')
    page.screenshot(path=os.path.join(OUT, 'v24_ipad_weekly_modal_678.png'))
    page.locator('#weekBody [data-wk-cancel]').click(); page.wait_for_timeout(200)
    page.click('#btnSettings'); page.wait_for_timeout(300)
    tabs_i = page.locator('#settingsTabs button').all_inner_texts()
    check(tabs_i[0] == '아이 루틴' and tabs_i[1] == '아빠' and tabs_i[2] == '엄마' and tabs_i[3] == '가족', 'ipad: 부모 설정 탭 아이 루틴 · 아빠 · 엄마 · 가족 …', tabs_i)
    page.locator('#settingsTabs [data-stab="dad"]').click(); page.wait_for_timeout(250)
    page.locator('#settingsBody [data-dad-tab-preset="야근"]').click(); page.wait_for_timeout(300)
    check(any(x['text'] == '야근' for x in state_of(page)['family']['dadSchedule']) and '야근' in page.inner_text('#dadPanel'), 'ipad: 아빠 탭 빠른 칩 → dadSchedule · 메인 카드 반영')
    page.locator('#settingsTabs [data-stab="kids"]').click(); page.wait_for_timeout(250)
    page.locator('#settingsBody [data-add-vac]').click(); page.wait_for_timeout(300)
    page.locator('#settingsBody .vac-ed input[data-vf="start"]').fill('2026-12-22'); page.wait_for_timeout(150)
    page.locator('#settingsBody .vac-ed input[data-vf="end"]').fill('2026-12-31'); page.wait_for_timeout(150)
    page.locator('#settingsBody .vac-ed input[data-vf="end"]').blur(); page.wait_for_timeout(400)
    check(state_of(page)['family']['vacationRanges'][0]['end'] == '2026-12-31' and page.inner_text('#suppliesPanel [data-mode-badge]') == '방학', 'ipad: 방학 기간 저장 → 자동 방학 모드', state_of(page)['family']['vacationRanges'])
    page.locator('#settingsBody .ex-card[data-exid="k1r1"] .ex-pill[data-exday="tue"]').click(); page.wait_for_timeout(450)
    check(state_of(page)['kids'][0]['plan']['exceptions'].get('tue', {}).get('k1r1', {}).get('skip') is True, 'ipad: [월~일] 알약 토글 → 예외 저장')
    check(page.locator('#settingsBody .sup7-row').count() == 7 and page.locator('#settingsBody .sup7-row[data-sup7-day="mon"] textarea').count() == 1 and '복장 & 준비물' in page.locator('#settingsBody #settingsSupplies').inner_text(), 'ipad: 복장 & 준비물 주 7일 세로 표 (복장 input + 준비물 textarea)')
    ctx.close()

    # 9-10) 폰 390×844 — 부모 설정 탭 · 시간칸 안 잘림 · 복장&준비물 7일 표 (+ v24_phone_settings_390.png)
    ctx, page = new_page(browser, 390, 844, datetime.datetime(2026, 12, 22, 15, 29, 0), 'index.html')
    dw = dims(page)
    check(dw['docW'] == 390, '390×844: 가로 넘침 0 (주간일정 바 2열 컴팩트)', dw)
    wbc = page.evaluate("() => [...document.querySelectorAll('#weekBar .wb-cell')].map(e => { const b = e.getBoundingClientRect(); return [Math.round(b.x), Math.round(b.y), Math.round(b.width)]; })")
    check(len(set(w[1] for w in wbc)) >= 4 and all(w[2] >= 150 for w in wbc), '폰 주간일정: 2열 컴팩트 리스트 (7칸 잘림 0)', wbc)
    page.click('#btnSettings'); page.wait_for_timeout(300)
    tr = page.evaluate("""() => [...document.querySelectorAll('#settingsTabs button')].map(b => { const r = b.getBoundingClientRect(); return { t: b.innerText.trim(), x: Math.round(r.x), w: Math.round(r.width), h: Math.round(r.height) }; })""")
    check(tr[0]['t'] == '아이 루틴' and tr[1]['t'] == '아빠' and tr[2]['t'] == '엄마' and tr[3]['t'] == '가족' and tr[1]['x'] + tr[1]['w'] <= 390 and tr[0]['h'] >= 28, '390 부모 설정 상단 탭: 아이 루틴 | 아빠 | 엄마 | 가족 … 깔끔하게 보임 (높이 %d)' % tr[0]['h'], [(t['t'], t['x']) for t in tr])
    tw = page.evaluate("""() => { const inp = document.querySelector('#settingsBody input[type=time]'); if (!inp) return null; const b = inp.getBoundingClientRect(); return { w: Math.round(b.width), cw: inp.clientWidth, sw: inp.scrollWidth }; }""")
    check(tw and tw['w'] >= 118 and tw['sw'] <= tw['cw'] + 1, '390 모바일: 시간 입력 칸 폭 %dpx — 오전 07:30 / 오후 06:30 안 잘림' % (tw['w'] if tw else 0), tw)
    check(page.locator('#settingsBody .sup7-row').count() == 7 and page.locator('#settingsBody .vac-ed').count() == 0, '390 설정: 방학/공휴일 UI · 복장&준비물 7일 표 표시')
    ctx.close()

    # v24_phone_settings_390.png — 폰(390) 세로 전체 설정(아이 루틴)이 한 장에 보이도록 긴 뷰포트 촬영
    ctx, page = new_page(browser, 390, 4400, datetime.datetime(2026, 12, 22, 15, 29, 0), 'index.html')
    page.evaluate("""() => { const st = JSON.parse(localStorage.getItem('fd_state_v1'));
      st.family.weeklyHighlights = { 0: '', 1: '방학식', 2: '소아과', 3: '', 4: '', 5: '캠핑', 6: '' }; st.family.weeklyHighlightsU = Date.now();
      st.family.vacationRanges = [{ id: 'vr-w', start: '2026-12-24', end: '2027-01-31', label: '겨울방학' }]; st.family.vacationRangesU = Date.now();
      st.kids[0].plan.exceptions = { thr: { k1r4: { skip: true, u: Date.now() } } };
      st.supplies.k1[0].wed = '체육복'; st.supplies.k1[1].wed = '줄넘기 · 물통';
      localStorage.setItem('fd_state_v1', JSON.stringify(st)); }""")
    page.reload(wait_until='networkidle'); page.wait_for_timeout(700); page.click('#btnMomMode'); page.wait_for_timeout(250)
    page.click('#btnSettings'); page.wait_for_timeout(400)
    page.screenshot(path=os.path.join(OUT, 'v24_phone_settings_390.png'))
    check(True, '스크린샷 v24_phone_settings_390.png 저장')
    ctx.close()

    # ================================================================ 10) V1.5.4 (sw v25) — 가족 월간 캘린더 · 아빠 얼굴 아이콘 · 아이 헤더 1줄 · 최종 픽셀 줄맞춤
    print('\n=== 10) V1.5.4 (sw v25): 가족 월간 캘린더(2진입·필터·상세·이날 추가) · 아빠 얼굴 아이콘 · 아이 헤더 1줄 · 픽셀 줄맞춤 ===')
    # 10-1) 정적 검사
    for tag, hh in (('index', index_html), ('ipad', ipad_html)):
        check(all(('id="%s"' % i) in hh for i in ['familyCalendarModal', 'openFamilyCalBtn', 'fcalGrid', 'fcalChips', 'fcalDetail', 'fcalMonthLabel', 'fcalPrev', 'fcalNext', 'fcalToday', 'fcalClose']),
              '%s: 월간 캘린더 모달(#familyCalendarModal) + 상단 달력 아이콘(#openFamilyCalBtn) + 월 이동·오늘·닫기·칩·그리드·상세 슬롯' % tag)
    check(index_html.index('id="openFamilyCalBtn"') < index_html.index('id="dateStrip"') and ipad_html.index('id="openFamilyCalBtn"') < ipad_html.index('id="dateStrip"'),
          '달력 아이콘 버튼 #openFamilyCalBtn 이 날짜 3칸(#dateStrip) 바로 앞 (index·ipad)')
    for fname, src in (('app.js', src_app), ('ipad.app.js', src_ipad)):
        check(all(k in src for k in ['familyCalendarModal', 'openFamilyCalendar', 'closeFamilyCalendar', 'fcalShiftMonth', 'fcalGoToday', 'fcalPickDate', 'fcalDayInfo', 'fcalDots', 'openMomCalBtn', 'data-mom-cal', 'data-fcal-add', 'data-fcal-cat', 'data-fcal-date']) and "APP_VERSION = '1.5.16" in src,
              '%s: v25 캘린더 함수·진입 2곳(openMomCalBtn/data-mom-cal)·이날 추가(data-fcal-add) · APP_VERSION 1.5.13' % fname)
        check(all(c in src for c in ["'mom', label: '엄마', color: '#E06B92'", "'dad', label: '아빠', color: '#4A80C4'", "'k1', label: '첫째', color: '#E59882'", "'k2', label: '둘째', color: '#62B094'", "'vac', label: '방학·휴일', color: '#D8B44B'"]),
              '%s: 필터 5종 라벨·컬러 (엄마 핑크 #E06B92 · 아빠 블루 #4A80C4 · 첫째 코랄 #E59882 · 둘째 민트 #62B094 · 방학·휴일 골드 #D8B44B)' % fname)
        kid_fn = src[src.index('function kidCardHTML'):src.index('function renderBoard')]
        check('kage' not in kid_fn and 'kstats' not in kid_fn and 'kid.age' not in kid_fn and 'kmeta' not in kid_fn,
              '%s: kidCardHTML 헤더 1줄 — 나이(kage)·kstats·kmeta 제거, kid.age 미표시' % fname)
    check("age: String(k.age || '').slice(0, 14)" in src_app and "age: String(k.age || '').slice(0, 14)" in src_ipad and "age: '8세'" in src_app and "age: '29개월'" in src_app,
          '나이 데이터(kid.age=8세/29개월)는 그대로 보존 (헤더에서만 숨김)')
    fam_icons = {k: re.search(r"\n    %s: '(.*?)',\n" % k, src_core).group(1) for k in ('mom', 'dad', 'kid1', 'kid2')}
    face_core = '<circle cx="12" cy="13.4" r="7.8" fill="#FCF6E8"/><circle cx="9.5" cy="13.9" r="1.05" fill="#1E3D2E" stroke="none"/><circle cx="14.5" cy="13.9" r="1.05" fill="#1E3D2E" stroke="none"/><path d="M10.3 16.5c.9 1 2.5 1 3.4 0"/><circle cx="7.5" cy="16.3" r="1.35" fill="#FAD0DC" stroke="none"/><circle cx="16.5" cy="16.3" r="1.35" fill="#FAD0DC" stroke="none"/>'
    check(all(face_core in fam_icons[k] for k in fam_icons) and '20.2' not in ''.join(fam_icons.values()),
          '가족 4명 사람 얼굴 통일: 동일한 얼굴 원(cx12 cy13.4 r7.8) · 눈 2 · 미소 · 볼터치 2 (엄마·아빠·하율·찬율)')
    check('FCE2EC' in fam_icons['mom'] and 'DCEBFF' in fam_icons['dad'] and 'fill="none"' not in fam_icons['dad'] and 'stroke-width="1.1"' not in fam_icons['dad'],
          '아빠 얼굴: 안경 없음 · 짧은 머리(#DCEBFF) / 엄마: 올림머리(#FCE2EC)')
    check('F8CFC2' in fam_icons['kid1'] and 'cx="4.0" cy="17.8" rx="1.9" ry="2.9"' in fam_icons['kid1'] and 'cx="20.0" cy="17.8" rx="1.9" ry="2.9"' in fam_icons['kid1'] and 'c-2-2.1-4.6-3.3-7.8-3.3s-5.8 1.2-7.8 3.3z' in fam_icons['kid1'] and 'cx="3.9"' not in fam_icons['kid1'] and 'C9E8DC' in fam_icons['kid2'] and 'M4.0 12.2c0-4.7 3.3-8 8-8' in fam_icons['kid2'],
          '하율(🐰): 엄마·아빠와 같은 둥근 앞머리 헤어캡 + 아래로 처지는 물방울 양갈래·노란 리본(#F8CFC2) / 찬율(🐻): 바가지머리(#C9E8DC) 앞머리선 위로')
    check("'🐰': 'kid1'" in src_core and "'🐻': 'kid2'" in src_core and "avatar: '🐰'" in src_app and "avatar: '🐻'" in src_app,
          '저장 아바타 🐰/🐻 데이터는 그대로, 렌더링 매핑만 kid1/kid2 사람 얼굴로 연결')
    check("const VERSION = 'v37'" in sw_txt, 'sw.js VERSION v33')

    # 10-2) index 1024×678 (아이 모드) — 정렬 · 헤더 1줄 · 아빠 얼굴 아이콘 · 캘린더
    ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 15, 29, 0), 'index.html', mode='kids')
    align_checks(page, 'index(아이 모드)')
    hk = page.evaluate(r"""() => { const h = document.querySelector('.kidcol[data-kid="k1"] .khead'); const r = (e) => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, r: b.right, b: b.bottom, cy: b.y + b.height / 2 }; };
      const av = r(h.querySelector('.kavatar')), name = r(h.querySelector('.kname')), pt = r(h.querySelector('.kpoints'));
      return { txt: h.innerText.replace(/\s+/g, ' ').trim(), oneRow: Math.abs(name.cy - pt.cy) <= 1.5 && av.x < name.x && name.x < pt.x, kmode: h.querySelectorAll('.kmode,[data-kmode]').length, kdone: h.querySelectorAll('.kdone,[data-kdone]').length, kage: h.querySelectorAll('.kage').length, kstats: h.querySelectorAll('.kstats').length, hh: h.getBoundingClientRect().height, age: JSON.parse(localStorage.getItem('fd_state_v1')).kids[0].age, nameW: name.r - name.x, ptR: pt.r, hR: h.getBoundingClientRect().right, cardW: document.querySelector('.kidcol[data-kid="k1"]').getBoundingClientRect().width }; }""")
    check('첫째' in hk['txt'] and '완료' not in hk['txt'] and '평일' not in hk['txt'] and 'P' in hk['txt'] and hk['oneRow'] and hk['kmode'] == 0 and hk['kdone'] == 0 and hk['kage'] == 0 and hk['kstats'] == 0 and '8세' not in hk['txt'] and hk['ptR'] <= hk['hR'] + 1,
          '아이 카드 헤더 1줄: [얼굴] 이름 · ⭐ P (v30: 모드 배지 제거 · 3/4 완료 배지 제거) · 나이(8세) 텍스트 없음', hk['txt'])
    # v30: 평일/주말/휴일/방학 배지는 상단 '2026년 12월' 바로 옆 1곳
    hbadge = page.evaluate("() => { const q = s => document.querySelector(s); const R = e => e.getBoundingClientRect(); const m = R(q('#clockDate')), b = R(q('#headerModeBadge')), w = R(q('#headerWeekday')), wr = R(q('#headerWkBadge')), s = R(q('#dateStrip')), c = R(q('.mc-cells')); return { txt: q('#headerModeBadge').textContent, wd: q('#headerWeekday').textContent, gap: +(wr.left - m.right).toFixed(2), bgap: +(b.left - w.right).toFixed(2), dy: +Math.abs((b.top + b.bottom) / 2 - (w.top + w.bottom) / 2).toFixed(2), inside: wr.left >= m.right - 0.5 && wr.right <= s.right + 1 && wr.bottom <= c.top + 1, n: document.querySelectorAll('.hd-date .mode-badge').length, kidN: document.querySelectorAll('.kidcol .kmode,.kidcol [data-kmode]').length }; }")
    check(hbadge['txt'] == '평일' and hbadge['wd'] == '화' and hbadge['n'] == 1 and hbadge['kidN'] == 0 and 4 <= hbadge['gap'] <= 16 and 4 <= hbadge['bgap'] <= 16 and hbadge['dy'] <= 1.0 and hbadge['inside'],
          'v30·v33: 모드 배지 [평일] 1곳이 날짜 오른쪽 둥근 [화 | 평일] 배지 안 · 세로 정중앙(%.2fpx) · 날짜 블록 안 (아이 카드 안 배지 0)' % hbadge['dy'], hbadge)
    check(hk['age'] == '8세' and hk['hh'] <= 36, '나이 데이터(kid.age=8세) 보존 · 헤더 높이 %dpx (기존 2줄 40.8px → 1줄)' % round(hk['hh']), (hk['age'], round(hk['hh'])))
    kdays_h = page.evaluate("() => document.querySelector('.kidcol[data-kid=\"k1\"] .kdays').getBoundingClientRect().height")
    check(kdays_h > 325, '1줄 헤더로 확보한 세로 공간을 [버스] 일정·[별] 오늘의 미션에 배분 (kdays 높이 %.0fpx)' % kdays_h, round(kdays_h, 1))
    dad_ic = page.evaluate(r"""() => { const e = document.querySelector('#dadPanel .dt-title .ti-dad'); if (!e) return null; const c = e.querySelectorAll('circle').length, p = e.querySelectorAll('path').length; const b = e.getBoundingClientRect(); return { c: c, p: p, w: b.width, h: b.height, html: e.innerHTML.slice(0, 120) }; }""")
    check(dad_ic and dad_ic['c'] == 5 and dad_ic['p'] == 2 and '20.2' not in dad_ic['html'] and dad_ic['html'].count('fill="none"') == 1 and 'stroke-width="1.1"' not in dad_ic['html'], '아빠 일정 제목 아이콘 = 사람 얼굴(원 5 · path 2 = 미소·머리) · 안경 없음 · 몸통 없음', dad_ic)
    icon_sz = page.evaluate(r"""() => { const q = s => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height)]; }; return { dad: q('#dadPanel .dt-title .ti-dad'), mom: q('#momTodayPanel .mt-title .ti-mom') }; }""")
    check(icon_sz['dad'] == icon_sz['mom'] and icon_sz['dad'][0] >= 20, '아빠 아이콘 크기 = 엄마 아이콘 크기 (확대 %s)' % (icon_sz['dad'],), icon_sz)

    # 10-3) 진입 버튼 2곳 (아이 모드에서도 보임 · 위치)
    pos = page.evaluate(r"""() => { const R = s => document.querySelector(s).getBoundingClientRect(); const c = R('#openFamilyCalBtn'), d = R('#dateStrip'), t = R('#momTodayPanel .mt-title'), m = R('#openMomCalBtn'), h = R('#momTodayPanel .mt-head'); return { before: c.right <= d.left + 1, momNext: m.left >= t.right - 1 && m.left - t.right <= 12, inHead: m.top >= h.top && m.bottom <= h.bottom, vis: c.width > 0 && m.width > 0 }; }""")
    check(pos['vis'] and pos['before'] and pos['momNext'] and pos['inHead'], '진입 버튼 2곳: 상단 헤더 달력 아이콘(날짜 3칸 바로 앞) + 엄마 체크리스트 제목 옆 달력 아이콘 (아이 모드에서도 보임)', pos)

    # 캘린더 테스트 데이터: 겨울방학 12/24~1/11 · 엄마 1회 일정 3개(12/24)
    page.evaluate(r"""() => { const st = JSON.parse(localStorage.getItem('fd_state_v1'));
      st.family.vacationRanges = [{ id: 'vr-w', start: '2026-12-24', end: '2027-01-11', label: '겨울방학' }]; st.family.vacationRangesU = Date.now();
      st.momItems.push({ id: 'mx1', time: '10:30', title: '치과', category: '일정', remindBefore: 10, repeatDays: 'all', date: '2026-12-24', done: false, doneOn: null, note: '스케일링', u: Date.now() });
      st.momItems.push({ id: 'mx2', time: '14:00', title: '이발', category: '일정', remindBefore: 0, repeatDays: 'all', date: '2026-12-24', done: false, doneOn: null, note: '', u: Date.now() });
      st.momItems.push({ id: 'mx3', time: '11:00', title: '친구 모임', category: '일정', remindBefore: 0, repeatDays: 'all', date: '2026-12-24', done: false, doneOn: null, note: '', u: Date.now() });
      localStorage.setItem('fd_state_v1', JSON.stringify(st)); }""")
    page.reload(wait_until='networkidle'); page.wait_for_timeout(700)

    # 상단 달력 아이콘 → 가족 전체 (5개 필터 모두 체크)
    page.click('#openFamilyCalBtn'); page.wait_for_timeout(350)
    fam = page.evaluate(r"""() => { const q = s => document.querySelector(s); const chips = [...document.querySelectorAll('#fcalChips .fcal-chip')];
      return { vis: !q('#familyCalendarModal').hidden, label: q('#fcalMonthLabel').textContent, chips: chips.map(c => ({ t: c.innerText.replace(/\s+/g, ' ').trim(), on: c.classList.contains('on'), dot: getComputedStyle(c.querySelector('.fcal-chip-dot')).backgroundColor })),
        wd: [...document.querySelectorAll('#fcalWeekHead .fcal-wd-c')].map(e => e.textContent), cells: document.querySelectorAll('#fcalGrid .fcal-cell').length,
        today: (() => { const c = q('#fcalGrid [data-fcal-date="2026-12-22"]'); return { cls: c.className, pressed: c.getAttribute('aria-pressed') }; })(),
        xmas: (() => { const c = q('#fcalGrid [data-fcal-date="2026-12-25"]'); return { cls: c.className, tag: c.querySelector('.fcal-tag') ? c.querySelector('.fcal-tag').textContent : '' }; })(),
        ddate: q('#fcalDetail .fcal-ddate').textContent.replace(/\s+/g, ' ').trim(), rows: document.querySelectorAll('#fcalDetail .fcal-row').length,
        momRows: document.querySelectorAll('#fcalDetail .fcal-row[data-fcal-rowcat="mom"]').length, dadRows: document.querySelectorAll('#fcalDetail .fcal-row[data-fcal-rowcat="dad"]').length,
        k1Rows: document.querySelectorAll('#fcalDetail .fcal-row[data-fcal-rowcat="k1"]').length, k2Rows: document.querySelectorAll('#fcalDetail .fcal-row[data-fcal-rowcat="k2"]').length,
        add: document.querySelectorAll('#fcalDetail .fcal-addbtn').length, kidsCls: q('#familyCalendarModal').classList.contains('kids-mode'),
        scroll: [q('#fcalGrid').scrollHeight, q('#fcalGrid').clientHeight, q('#fcalBody') ? 0 : 0], card: (() => { const b = q('.fcal-card').getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height)]; })(), docH: document.documentElement.scrollHeight }; }""")
    check(fam['vis'] and fam['label'] == '2026년 12월' and len(fam['chips']) == 5 and all(c['on'] for c in fam['chips']), '상단 달력 아이콘 → 가족 전체 월간 캘린더: 2026년 12월 · 필터 칩 5개 모두 체크', [c['t'] for c in fam['chips']])
    cols = [c['dot'] for c in fam['chips']]
    check(cols == ['rgb(224, 107, 146)', 'rgb(74, 128, 196)', 'rgb(229, 152, 130)', 'rgb(98, 176, 148)', 'rgb(216, 180, 75)'], '필터 칩 컬러: 엄마 핑크 · 아빠 블루 · 첫째 코랄 · 둘째 민트 · 방학·휴일 버터 골드', cols)
    check(fam['wd'] == ['일', '월', '화', '수', '목', '금', '토'] and fam['cells'] == 42, '7열 월간 그리드 (일~토 · 6주 42칸)', (fam['wd'], fam['cells']))
    check('today' in fam['today']['cls'] and fam['today']['pressed'] == 'true', '오늘(12/22) 날짜 강조 + 선택 상태', fam['today'])
    check('hol' in fam['xmas']['cls'] and fam['xmas']['tag'] == '성탄절', '공휴일 12/25: 휴일 강조 + 골드 라벨(성탄절)', fam['xmas'])
    check('12월 22일 화요일' in fam['ddate'] and fam['rows'] == 14 and fam['momRows'] == 4 and fam['dadRows'] == 2 and fam['k1Rows'] == 4 and fam['k2Rows'] == 4, '선택한 날 상세: 12월 22일 화요일 — 엄마 4 · 아빠 2 · 첫째 4 · 둘째 4 (시간순 14개)', fam['ddate'])
    check(fam['add'] == 0 and fam['kidsCls'], '아이 모드: 편집·추가 버튼 숨김 (fcal-addbtn 0 · kids-mode)')
    check(fam['scroll'][0] == fam['scroll'][1] and fam['docH'] == 678 and 880 <= fam['card'][0] <= 960 and 520 <= fam['card'][1] <= 640, '1024×678: 캘린더 모달이 화면 안에 꽉 차게 (그리드 넘침 0 · docH=678 · 카드 %dx%d)' % (fam['card'][0], fam['card'][1]), fam['card'])

    # 날짜 클릭 → 방학·휴일 배지 · 복장&준비물 · 도트 5개 + '+3'
    page.click('#fcalGrid [data-fcal-date="2026-12-24"]'); page.wait_for_timeout(300)
    d24 = page.evaluate(r"""() => { const q = s => document.querySelector(s); const c = q('#fcalGrid [data-fcal-date="2026-12-24"]');
      return { ddate: q('#fcalDetail .fcal-ddate').textContent.replace(/\s+/g, ' ').trim(), badges: [...document.querySelectorAll('#fcalDetail .fcal-badge')].map(e => e.textContent.trim()), rows: document.querySelectorAll('#fcalDetail .fcal-row').length,
        sups: [...document.querySelectorAll('#fcalDetail .fcal-sup')].map(e => e.innerText.replace(/\s+/g, ' ').trim()),
        cls: c.className, tag: c.querySelector('.fcal-tag') ? c.querySelector('.fcal-tag').textContent : '', dots: c.querySelectorAll('.fcal-dot').length, plus: c.querySelector('.fcal-plus') ? c.querySelector('.fcal-plus').textContent : '',
        titles: [...document.querySelectorAll('#fcalDetail .fcal-row-title')].map(e => e.textContent) }; }""")
    check('12월 24일 목요일' in d24['ddate'] and any('겨울방학' in b for b in d24['badges']) and 'vac' in d24['cls'] and d24['tag'] == '겨울방학', '날짜 클릭 → 12월 24일 목요일 · 방학 배지(겨울방학) + 셀 배경·라벨', (d24['badges'], d24['cls'], d24['tag']))
    check(d24['rows'] == 17 and '치과' in d24['titles'] and '친구 모임' in d24['titles'] and d24['titles'].count('치과') == 1, '상세 시간순 목록에 엄마 1회 일정(치과·이발·친구 모임) 포함 17개', d24['rows'])
    check(len(d24['sups']) == 2 and any('여벌옷 확인' in s for s in d24['sups']) and any('방과후 공개수업' in s for s in d24['sups']), '첫째·둘째 해당 요일 복장&준비물 표시 (목: 첫째 방과후 공개수업 · 둘째 여벌옷 확인)', d24['sups'])
    check(d24['dots'] == 5 and d24['plus'] == '+3', " 12/24 도트 최대 5개 + '+3' 표시 (엄마 반복 1 + 1회 3 + 아빠 + 첫째 + 둘째 + 방학 = 8)", (d24['dots'], d24['plus']))

    # 필터 칩: 체크한 항목만 점·상세 목록에 즉시 반영
    page.click('#fcalChips [data-fcal-cat="mom"]'); page.wait_for_timeout(250)
    f1 = page.evaluate(r"""() => { const c = document.querySelector('#fcalGrid [data-fcal-date="2026-12-24"]'); return { ddate: document.querySelector('#fcalDetail .fcal-ddate').textContent.replace(/\s+/g, ' ').trim(), rows: document.querySelectorAll('#fcalDetail .fcal-row').length, momRows: document.querySelectorAll('#fcalDetail .fcal-row[data-fcal-rowcat="mom"]').length, dots: c.querySelectorAll('.fcal-dot').length, plus: c.querySelector('.fcal-plus') ? c.querySelector('.fcal-plus').textContent : '', on: [...document.querySelectorAll('#fcalChips .fcal-chip.on')].map(e => e.getAttribute('data-fcal-cat')), badges: document.querySelectorAll('#fcalDetail .fcal-badge').length }; }""")
    check(f1['momRows'] == 0 and f1['rows'] == 10 and f1['dots'] == 4 and f1['plus'] == '' and f1['on'] == ['dad', 'k1', 'k2', 'vac'] and f1['ddate'].startswith('12월 24일'), '엄마 체크 해제 → 점·상세 목록에서 엄마만 즉시 빠짐 (4개 도트 · 상세 10개 · +N 사라짐)', (f1['rows'], f1['dots'], f1['plus'], f1['on']))
    page.click('#fcalChips [data-fcal-cat="vac"]'); page.wait_for_timeout(200)
    f2 = page.evaluate(r"""() => ({ badges: document.querySelectorAll('#fcalDetail .fcal-badge').length, on: [...document.querySelectorAll('#fcalChips .fcal-chip.on')].map(e => e.getAttribute('data-fcal-cat')) })""")
    check(f2['badges'] == 0 and 'vac' not in f2['on'], '방학·휴일 체크 해제 → 상세 방학 배지 숨김', f2)
    page.click('#fcalChips [data-fcal-cat="mom"]'); page.click('#fcalChips [data-fcal-cat="vac"]'); page.wait_for_timeout(250)
    f3 = page.evaluate("() => ({ rows: document.querySelectorAll('#fcalDetail .fcal-row').length, dots: document.querySelector('#fcalGrid [data-fcal-date=\"2026-12-24\"]').querySelectorAll('.fcal-dot').length, plus: (document.querySelector('#fcalGrid [data-fcal-date=\"2026-12-24\"] .fcal-plus') || {}).textContent || '' })")
    check(f3['rows'] == 17 and f3['dots'] == 5 and f3['plus'] == '+3', '다시 체크 → 즉시 원복 (17개 · 5도트 +3)', f3)

    # 월 이동 · 오늘
    page.click('#fcalNext'); page.wait_for_timeout(250)
    nm = (page.inner_text('#fcalMonthLabel'), page.inner_text('#fcalDetail .fcal-ddate'))
    check(nm[0] == '2027년 1월' and '1월 1일 금요일' in nm[1] and '신정' in page.inner_text('#fcalGrid [data-fcal-date="2027-01-01"]'), '› 다음 달 → 2027년 1월 · 신정 공휴일 라벨', nm)
    page.click('#fcalPrev'); page.click('#fcalPrev'); page.wait_for_timeout(250)
    check(page.inner_text('#fcalMonthLabel') == '2026년 11월' and '11월 1일 일요일' in page.inner_text('#fcalDetail .fcal-ddate'), '‹ 이전 달 → 2026년 11월')
    page.click('#fcalToday'); page.wait_for_timeout(250)
    check(page.inner_text('#fcalMonthLabel') == '2026년 12월' and '12월 22일 화요일' in page.inner_text('#fcalDetail .fcal-ddate') and '오늘' in page.inner_text('#fcalDetail .fcal-ddate'), '[오늘] → 이번 달 · 오늘 날짜 선택')
    page.keyboard.press('Escape'); page.wait_for_timeout(200)
    check(page.evaluate("() => document.getElementById('familyCalendarModal').hidden"), 'Escape → 캘린더 닫힘')

    # 엄마 체크리스트 옆 달력 아이콘 → [엄마]만 체크
    page.click('#openMomCalBtn'); page.wait_for_timeout(300)
    momcal = page.evaluate(r"""() => ({ vis: !document.querySelector('#familyCalendarModal').hidden, on: [...document.querySelectorAll('#fcalChips .fcal-chip.on')].map(e => e.getAttribute('data-fcal-cat')), off: document.querySelectorAll('#fcalChips .fcal-chip:not(.on)').length, rows: document.querySelectorAll('#fcalDetail .fcal-row').length, momRows: document.querySelectorAll('#fcalDetail .fcal-row[data-fcal-rowcat="mom"]').length, sups: document.querySelectorAll('#fcalDetail .fcal-sup').length, add: document.querySelectorAll('#fcalDetail .fcal-addbtn').length, dots24: document.querySelector('#fcalGrid [data-fcal-date="2026-12-24"]').querySelectorAll('.fcal-dot').length })""")
    check(momcal['vis'] and momcal['on'] == ['mom'] and momcal['off'] == 4 and momcal['rows'] == 4 and momcal['momRows'] == 4 and momcal['sups'] == 0 and momcal['dots24'] == 4, '엄마 체크리스트 달력 아이콘 → [엄마]만 체크된 상태로 열림 (상세 엄마 4개만 · 12/24 엄마 도트 4개)', momcal)
    check(momcal['add'] == 0, '아이 모드에서는 [이날 엄마 일정 추가] 버튼 숨김')
    page.click('#fcalClose'); page.wait_for_timeout(200)
    check(page.evaluate("() => document.getElementById('familyCalendarModal').hidden"), '✕ 닫기 → 닫힘')

    # 10-4) 엄마 모드: [+ 이날 엄마 일정 추가] → 기존 엄마 일정 모달에 날짜 자동 입력 → 저장 → 캘린더 즉시 반영
    page.click('#btnMomMode'); page.wait_for_timeout(250)
    align_checks(page, 'index(엄마 모드)')
    page.click('#openMomCalBtn'); page.wait_for_timeout(300)
    m1 = page.evaluate("() => ({ on: [...document.querySelectorAll('#fcalChips .fcal-chip.on')].map(e => e.getAttribute('data-fcal-cat')), add: document.querySelectorAll('#fcalDetail .fcal-addbtn').length })")
    check(m1['on'] == ['mom'] and m1['add'] == 1, '엄마 모드: [엄마]만 체크된 캘린더 + [+ 이날 엄마 일정 추가] 버튼 노출', m1)
    page.click('#fcalGrid [data-fcal-date="2026-12-26"]'); page.wait_for_timeout(250)
    page.click('#fcalDetail .fcal-addbtn'); page.wait_for_timeout(300)
    me = page.evaluate("() => ({ open: !document.getElementById('momEditModal').hidden, date: document.querySelector('#momEditBody [data-mf=\"date\"]').value, desc: document.getElementById('momEditDesc').textContent.replace(/\\s+/g, ' ').trim(), calOpen: !document.getElementById('familyCalendarModal').hidden })")
    check(me['open'] and me['date'] == '2026-12-26' and '12/26(토) 1회' in me['desc'] and me['calOpen'], '[+ 이날 엄마 일정 추가] → 기존 엄마 일정 추가 모달이 선택한 날짜(2026-12-26) 자동 입력된 채로 열림', me)
    page.fill('#momEditBody [data-mf="title"]', '은율 소아과'); page.fill('#momEditBody [data-mf="time"]', '11:30'); page.wait_for_timeout(120)
    page.click('#momEditBody [data-mom-edit-save]'); page.wait_for_timeout(450)
    sv = page.evaluate(r"""() => { const st = JSON.parse(localStorage.getItem('fd_state_v1')); const it = st.momItems[st.momItems.length - 1]; return { title: it.title, date: it.date, time: it.time, calOpen: !document.getElementById('familyCalendarModal').hidden, ddate: document.querySelector('#fcalDetail .fcal-ddate').textContent.replace(/\s+/g, ' ').trim(), titles: [...document.querySelectorAll('#fcalDetail .fcal-row-title')].map(e => e.textContent), d26: document.querySelector('#fcalGrid [data-fcal-date="2026-12-26"]').querySelectorAll('.fcal-dot').length }; }""")
    check(sv['title'] == '은율 소아과' and sv['date'] == '2026-12-26' and sv['time'] == '11:30' and sv['calOpen'] and '은율 소아과' in sv['titles'] and '12월 26일 토요일' in sv['ddate'] and sv['d26'] == 2, '저장 → momItems.date=2026-12-26 저장 · 캘린더 열린 채로 26일 상세·도트에 즉시 반영 (반복1+1회1=2도트)', (sv['title'], sv['date'], sv['ddate'], sv['d26']))
    page.keyboard.press('Escape'); page.wait_for_timeout(200)
    check(page.evaluate("() => document.getElementById('familyCalendarModal').hidden"), 'Escape → 캘린더 닫힘 (모달 닫힌 뒤)')
    ctx.close()

    # 10-5) ipad.html (ES5) 1024×678 — 정렬 · 헤더 1줄 · 캘린더 2진입 · 스크린샷 3종
    ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 15, 29, 0), 'ipad.html', mode='kids')
    align_checks(page, 'ipad(아이 모드)')
    hki = page.evaluate(r"""() => { const h = document.querySelector('.kidcol[data-kid="k2"] .khead'); return { txt: h.innerText.replace(/\s+/g, ' ').trim(), kmode: h.querySelectorAll('.kmode,[data-kmode]').length, kage: h.querySelectorAll('.kage').length, kstats: h.querySelectorAll('.kstats').length, hh: h.getBoundingClientRect().height, age: JSON.parse(localStorage.getItem('fd_state_v1')).kids[1].age }; }""")
    check('둘째' in hki['txt'] and '완료' not in hki['txt'] and '평일' not in hki['txt'] and '29개월' not in hki['txt'] and hki['kmode'] == 0 and hki['kage'] == 0 and hki['kstats'] == 0 and hki['hh'] <= 36 and hki['age'] == '29개월' and page.inner_text('#headerModeBadge') == '평일', 'ipad: 둘째 카드 헤더 1줄(v30 모드 배지 제거 · 3/4 완료 없음) · 29개월 표시 없음 · age 데이터 보존 · 헤더 %dpx · 상단 날짜 옆 배지 평일' % round(hki['hh']), hki['txt'])
    dad_ici = page.evaluate(r"""() => { const e = document.querySelector('#dadPanel .dt-title .ti-dad'); if (!e) return null; return { c: e.querySelectorAll('circle').length, p: e.querySelectorAll('path').length, html: e.innerHTML.slice(0, 120) }; }""")
    check(dad_ici and dad_ici['c'] == 5 and dad_ici['p'] == 2 and '20.2' not in dad_ici['html'] and dad_ici['html'].count('fill="none"') == 1 and 'stroke-width="1.1"' not in dad_ici['html'], 'ipad: 아빠 사람 얼굴 아이콘 (몸통 없음 · 안경 없음 · 원 5 · path 2)', dad_ici)
    # 테스트 데이터 + 리로드
    page.evaluate(r"""() => { const st = JSON.parse(localStorage.getItem('fd_state_v1'));
      st.family.vacationRanges = [{ id: 'vr-w', start: '2026-12-24', end: '2027-01-11', label: '겨울방학' }]; st.family.vacationRangesU = Date.now();
      st.momItems.push({ id: 'mx1', time: '10:30', title: '치과', category: '일정', remindBefore: 10, repeatDays: 'all', date: '2026-12-24', done: false, doneOn: null, note: '스케일링', u: Date.now() });
      localStorage.setItem('fd_state_v1', JSON.stringify(st)); }""")
    page.reload(wait_until='networkidle'); page.wait_for_timeout(700)
    page.screenshot(path=os.path.join(OUT, 'v25_ipad_3col_678.png'))
    check(True, '스크린샷 v25_ipad_3col_678.png 저장 (아이 모드 전체: 얼굴 아빠 아이콘 · 헤더 1줄 · 달력 아이콘 2곳 · 줄맞춤)')
    page.click('#openFamilyCalBtn'); page.wait_for_timeout(350)
    ci = page.evaluate(r"""() => { const q = s => document.querySelector(s); const chips = [...document.querySelectorAll('#fcalChips .fcal-chip.on')].map(e => e.getAttribute('data-fcal-cat'));
      return { vis: !q('#familyCalendarModal').hidden, label: q('#fcalMonthLabel').textContent, chips: chips, cells: document.querySelectorAll('#fcalGrid .fcal-cell').length, rows: document.querySelectorAll('#fcalDetail .fcal-row').length, add: document.querySelectorAll('#fcalDetail .fcal-addbtn').length,
        card: (() => { const b = q('.fcal-card').getBoundingClientRect(); return [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)]; })(), docH: document.documentElement.scrollHeight, gridOver: q('#fcalGrid').scrollHeight - q('#fcalGrid').clientHeight }; }""")
    check(ci['vis'] and ci['label'] == '2026년 12월' and ci['chips'] == ['mom', 'dad', 'k1', 'k2', 'vac'] and ci['cells'] == 42 and ci['rows'] == 14 and ci['add'] == 0, 'ipad: 상단 달력 아이콘 → 가족 전체 캘린더 (칩 5개 ON · 42칸 · 14개 상세 · 아이 모드 추가 버튼 0)', ci['chips'])
    check(ci['docH'] == 678 and ci['gridOver'] == 0 and ci['card'][1] >= 30 and ci['card'][1] + ci['card'][3] <= 640, 'ipad: 캘린더 모달이 1024×678 안에 들어옴 (그리드 넘침 0 · docH=678 · 카드 %dx%d)' % (ci['card'][2], ci['card'][3]), ci['card'])
    page.click('#fcalGrid [data-fcal-date="2026-12-24"]'); page.wait_for_timeout(300)
    c24 = page.evaluate(r"""() => { const c = document.querySelector('#fcalGrid [data-fcal-date="2026-12-24"]'); return { dots: c.querySelectorAll('.fcal-dot').length, tag: c.querySelector('.fcal-tag') ? c.querySelector('.fcal-tag').textContent : '', badges: [...document.querySelectorAll('#fcalDetail .fcal-badge')].map(e => e.textContent.trim()), sups: document.querySelectorAll('#fcalDetail .fcal-sup').length, rows: document.querySelectorAll('#fcalDetail .fcal-row').length }; }""")
    check(c24['dots'] == 5 and c24['tag'] == '겨울방학' and any('겨울방학' in b for b in c24['badges']) and c24['sups'] == 2 and c24['rows'] == 15, 'ipad: 12/24 방학 배지·복장&준비물 2개 · 도트 5개 (+N) · 상세 15개(1회 1개)', c24)
    page.screenshot(path=os.path.join(OUT, 'v25_ipad_cal_all_678.png'))
    check(True, '스크린샷 v25_ipad_cal_all_678.png 저장 (가족 전체 월간 캘린더 · 12/24 선택)')
    page.keyboard.press('Escape'); page.wait_for_timeout(200)
    page.click('#btnMomMode'); page.wait_for_timeout(250)
    align_checks(page, 'ipad(엄마 모드)')
    page.click('#openMomCalBtn'); page.wait_for_timeout(300)
    cm = page.evaluate(r"""() => ({ on: [...document.querySelectorAll('#fcalChips .fcal-chip.on')].map(e => e.getAttribute('data-fcal-cat')), rows: document.querySelectorAll('#fcalDetail .fcal-row').length, momRows: document.querySelectorAll('#fcalDetail .fcal-row[data-fcal-rowcat="mom"]').length, add: document.querySelectorAll('#fcalDetail .fcal-addbtn').length })""")
    check(cm['on'] == ['mom'] and cm['momRows'] == cm['rows'] and cm['rows'] == 4 and cm['add'] == 1, 'ipad: 엄마 체크리스트 달력 아이콘 → [엄마]만 체크 · 상세 엄마 4개만 · [+ 이날 엄마 일정 추가] 노출', cm)
    page.screenshot(path=os.path.join(OUT, 'v25_ipad_cal_mom_678.png'))
    check(True, '스크린샷 v25_ipad_cal_mom_678.png 저장 (엄마만 체크된 월간 캘린더)')
    # ipad: 이날 추가 → 모달 날짜 자동 입력 → 저장
    page.click('#fcalGrid [data-fcal-date="2026-12-27"]'); page.wait_for_timeout(250)
    page.click('#fcalDetail .fcal-addbtn'); page.wait_for_timeout(300)
    mei = page.evaluate("() => ({ open: !document.getElementById('momEditModal').hidden, date: document.querySelector('#momEditBody [data-mf=\"date\"]').value })")
    check(mei['open'] and mei['date'] == '2026-12-27', 'ipad: [+ 이날 엄마 일정 추가] → 날짜 2026-12-27 자동 입력', mei)
    page.fill('#momEditBody [data-mf="title"]', '가족 외식')
    page.click('#momEditBody [data-mom-edit-save]'); page.wait_for_timeout(450)
    svi = page.evaluate("() => { const st = JSON.parse(localStorage.getItem('fd_state_v1')); const it = st.momItems[st.momItems.length - 1]; return { title: it.title, date: it.date, titles: [...document.querySelectorAll('#fcalDetail .fcal-row-title')].map(e => e.textContent) }; }")
    check(svi['title'] == '가족 외식' and svi['date'] == '2026-12-27' and '가족 외식' in svi['titles'], 'ipad: 저장 → 2026-12-27 1회 일정으로 저장 · 캘린더 상세에 즉시 반영', (svi['title'], svi['date']))
    page.keyboard.press('Escape'); page.wait_for_timeout(200)
    ctx.close()

    # 10-6) 폰 390×844 — 월간 캘린더 세로 (그리드 위 · 상세 아래 스크롤 · 가로 넘침 0)
    ctx, page = new_page(browser, 390, 844, datetime.datetime(2026, 12, 22, 15, 29, 0), 'index.html', device_scale_factor=2, is_mobile=True, has_touch=True)
    page.click('#openFamilyCalBtn'); page.wait_for_timeout(350)
    ph = page.evaluate(r"""() => { const q = s => document.querySelector(s); const R = s => { const b = q(s).getBoundingClientRect(); return [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)]; };
      const g = R('#fcalGrid'), d = R('#fcalDetail'); return { docW: document.documentElement.scrollWidth, card: R('.fcal-card'), grid: g, detail: d, cells: document.querySelectorAll('#fcalGrid .fcal-cell').length, stacked: g[1] + g[3] <= d[1] + 2, bodyScroll: q('.fcal-body').scrollHeight > q('.fcal-body').clientHeight, gridW: q('#fcalGrid').scrollWidth <= q('#fcalGrid').clientWidth + 1 }; }""")
    check(ph['docW'] == 390 and ph['cells'] == 42 and ph['stacked'] and ph['gridW'] and ph['grid'][2] <= 370, '폰 390×844: 월간 캘린더 세로 배치 (그리드 위 → 상세 아래) · 가로 넘침 0 · 42칸', ph['card'])
    page.screenshot(path=os.path.join(OUT, 'v25_phone_cal_390.png'))
    check(True, '스크린샷 v25_phone_cal_390.png 저장 (폰 세로 월간 캘린더)')
    ctx.close()

    # ================================================================ 11) V1.5.5 (sw v26) — 주간일정 통합 카드(응원배너 정렬) · 시계 숫자만 · 동기화 배지 숨김 · 월 라벨 확대 · 가족 얼굴 아이콘 통일
    print('\n=== 11) V1.5.5 (sw v26): 주간일정 통합 둥근 카드(응원 배너와 한 쌍) · 시계 숫자만 · 평소 동기화 배지 숨김 · 월 라벨 확대 · 가족 얼굴 아이콘 ===')
    check("const VERSION = 'v37'" in sw_txt, 'sw.js VERSION v33')
    for fname, src in (('app.js', src_app), ('ipad.app.js', src_ipad)):
        check("APP_VERSION = '1.5.16" in src, '%s: APP_VERSION 1.5.13' % fname)
        check("sync.status === 'offline' || sync.status === 'error'" in src and "FD.icon('warn', 13)" in src,
              '%s: 동기화 배지 — 오프라인·오류일 때만 표시 (평소 정상 숨김) · 경고 아이콘' % fname)
    for tag, css_txt in (('index', open(os.path.join(ROOT, 'src', 'style.css'), encoding='utf-8').read()), ('ipad', open(os.path.join(ROOT, 'src', 'ipad.style.css'), encoding='utf-8').read())):
        wb_block = re.search(r'\.weekbar\s*\{([^}]*)\}', css_txt).group(1)
        wbn = wb_block.replace(' ', '')
        check('border-radius:12px' in wbn and 'rgba(201,154,46' in wbn and '#FBF4DF' in wbn and '#F8E7B8' in wbn and 'overflow:hidden' in wbn and 'gap:' not in wbn,
              '%s CSS: #weekBar 통합 카드 — 12px 라운드 · 골드 테두리 · 응원배너와 같은 크림→버터 그라디언트 · gap 없음 · overflow:hidden' % tag, wb_block[:120])
        check('background:#FFFDF7' not in wbn and 'border-radius:10px' not in wbn,
              '%s CSS: v25 개별 알약(개별 흰 배경·10px 라운드) 제거' % tag)
    for file in ['index.html', 'ipad.html']:
        tag = 'index' if file == 'index.html' else 'ipad'
        ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 15, 29, 0), file, mode='kids')
        page.evaluate("""() => { const st = JSON.parse(localStorage.getItem('fd_state_v1'));
          st.family.weeklyHighlights = { 0: '', 1: '방학식', 2: '소아과', 3: '', 4: '', 5: '캠핑', 6: '' }; st.family.weeklyHighlightsU = Date.now();
          localStorage.setItem('fd_state_v1', JSON.stringify(st)); }""")
        page.reload(wait_until='networkidle'); page.wait_for_timeout(700)
        v = page.evaluate(r"""() => { const w = document.querySelector('#weekBar'), c = document.querySelector('#calloutBar');
          const r = e => e.getBoundingClientRect(), ws = getComputedStyle(w), cs = getComputedStyle(c);
          const label = w.querySelector('.wb-label'), cells = [...w.querySelectorAll('.wb-cell')], first = cells[0], last = cells[cells.length - 1];
          const today = w.querySelector('.wb-cell.today');
          return { docH: document.documentElement.scrollHeight, docW: document.documentElement.scrollWidth,
            wx: Math.round(r(w).x), wr: Math.round(r(w).right), cx: Math.round(r(c).x), cr: Math.round(r(c).right),
            wh: +r(w).height.toFixed(1), ch: +r(c).height.toFixed(1), gap: Math.round((r(c).top - r(w).bottom) * 10) / 10,
            radius: ws.borderRadius, cRadius: cs.borderRadius, bw: ws.borderTopWidth, cbw: cs.borderTopWidth,
            bc: ws.borderTopColor, cbc: cs.borderTopColor, bg: ws.backgroundImage, cbg: cs.backgroundImage,
            overflow: ws.overflow, labelBg: getComputedStyle(label).backgroundColor, labelRight: +r(label).right.toFixed(1), firstX: +r(first).x.toFixed(1),
            gaps: cells.slice(1).map((e, i) => +(r(e).left - r(cells[i]).right).toFixed(2)), cells: cells.length,
            firstRadius: getComputedStyle(first).borderRadius, firstBorderL: getComputedStyle(first).borderLeftWidth,
            divBorder: getComputedStyle(cells[1]).borderLeftWidth + ' ' + getComputedStyle(cells[1]).borderLeftColor,
            todayBg: getComputedStyle(today).backgroundColor, todayBorder: getComputedStyle(today).borderTopWidth,
            lastR: Math.round(r(last).right), labelText: label.textContent.trim() }; }""")
        check(v['docH'] == 678 and v['docW'] == 1024, '%s 1024×678: 통합 주간일정 바 포함 docH=678 · 가로 넘침 0' % tag, (v['docH'], v['docW']))
        edge = 1014 if tag == 'index' else 1015
        check(v['wx'] == v['cx'] and v['wr'] == v['cr'] and v['wr'] == edge,
              '%s: #weekBar 좌우 끝선 = #callout 과 완전 일치 (%d~%d)' % (tag, v['wx'], v['wr']), (v['wx'], v['wr'], v['cx'], v['cr']))
        check(abs(v['wh'] - v['ch']) <= 1.0 and v['gap'] == 4.0, '%s: #weekBar 높이 %.1fpx = #callout %.1fpx (오차 ≤1px) · 세로 간격 4px' % (tag, v['wh'], v['ch']), (v['wh'], v['ch'], v['gap']))
        check(v['radius'] == v['cRadius'] == '12px' and v['bw'] == v['cbw'] == '1px' and v['bc'] == v['cbc'] and v['bg'] == v['cbg'] and v['overflow'] == 'hidden',
              '%s: 통합 카드 테두리·라운드·배경톤 = 응원 배너와 동일 (radius %s · border %s %s · 같은 그라디언트)' % (tag, v['radius'], v['bw'], v['bc']), (v['radius'], v['cRadius'], v['bc'], v['cbc'], v['bg'] == v['cbg']))
        check(v['labelBg'] == 'rgb(30, 61, 46)' and '주간일정' in v['labelText'] and abs(v['labelRight'] - v['firstX']) <= 0.5 and all(g == 0 for g in v['gaps']),
              '%s: 딥그린 [주간일정] 라벨 + 월~일 7칸 틈 0px 으로 이어짐 (라벨 끝 %.1f = 월 시작 %.1f · 칸 간격 %s)' % (tag, v['labelRight'], v['firstX'], v['gaps']), v['gaps'])
        check(v['cells'] == 7 and v['firstRadius'] == '0px' and v['firstBorderL'] == '0px' and v['divBorder'] == '1px rgba(30, 61, 46, 0.1)' and v['todayBg'] == 'rgb(251, 241, 207)' and v['todayBorder'] == '0px',
              '%s: 칸별 개별 테두리·라운드 제거 · 칸 사이 1px 세로 구분선 rgba(30,61,46,.10) · 오늘 칸 배경 #FBF1CF' % tag, (v['firstRadius'], v['divBorder'], v['todayBg'], v['todayBorder']))
        check(v['lastR'] == v['wr'] - 1, '%s: 일요일 칸이 카드 오른쪽 안쪽 끝까지 닿음 (마지막 칸 끝 %d · 카드 %d)' % (tag, v['lastR'], v['wr']), (v['lastR'], v['wr']))
        page.screenshot(path=os.path.join(OUT, 'v26_%s_3col_678.png' % tag))
        check(True, '스크린샷 v26_%s_3col_678.png 저장 (통합 주간일정 · 시계 숫자만 · 월 라벨 확대 · 가족 얼굴)' % tag)
        ck = page.evaluate(r"""() => { const q = s => document.querySelector(s); const f = q('#clockH'), m = q('#clockM');
          const cs = getComputedStyle(f), pm = getComputedStyle(q('.hd-time .ampm'));
          const am = q('#clockAm').getBoundingClientRect(), pmb = q('#clockPm').getBoundingClientRect();
          const R = e => { const b = e.getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height)]; };
          const k1 = q('.kidcol[data-kid="k1"] .kavatar svg'), k2 = q('.kidcol[data-kid="k2"] .kavatar svg');
          const sup1 = q('#suppliesPanel .sup-kcard[data-kid="k1"] .sup-av svg'), sup2 = q('#suppliesPanel .sup-kcard[data-kid="k2"] .sup-av svg');
          return { hm: q('#clockHM').textContent.trim(), sec: q('#clockSec').textContent.trim(), border: cs.borderTopWidth, bg: cs.backgroundColor, shadow: cs.boxShadow, pad: cs.paddingTop, radius: cs.borderRadius,
            mborder: getComputedStyle(m).borderTopWidth, mbg: getComputedStyle(m).backgroundColor,
            mon: parseFloat(getComputedStyle(q('.mc-month')).fontSize), ampm: parseFloat(pm.fontSize), monW: getComputedStyle(q('.mc-month')).fontWeight,
            stacked: am.bottom <= pmb.top + 1 && Math.abs(am.left - pmb.left) < 2, syncHidden: q('#syncBadge').hidden,
            k1cls: k1 ? k1.getAttribute('class') : '', k2cls: k2 ? k2.getAttribute('class') : '', k1sz: k1 ? R(k1) : null, k2sz: k2 ? R(k2) : null,
            sup1cls: sup1 ? sup1.getAttribute('class') : '', sup2cls: sup2 ? sup2.getAttribute('class') : '', sup1sz: sup1 ? R(sup1) : null, sup2sz: sup2 ? R(sup2) : null,
            dadSz: R(q('#dadPanel .dt-title .ti-dad')), momSz: R(q('#momTodayPanel .mt-title .ti-mom')),
            avatars: JSON.parse(localStorage.getItem('fd_state_v1')).kids.slice(0, 2).map(k => k.avatar) }; }""")
        check(ck['hm'] == '3:29' and re.match(r'^\d\d$', ck['sec']) and ck['border'] == '0px' and ck['bg'] == 'rgba(0, 0, 0, 0)' and ck['shadow'] == 'none' and ck['pad'] == '0px' and ck['radius'] == '0px' and ck['mborder'] == '0px' and ck['mbg'] == 'rgba(0, 0, 0, 0)',
              '%s: 상단 시계 — 시/분 흰 박스·테두리·그림자 제거하고 숫자만 (3:29 + 초 %s)' % (tag, ck['sec']), (ck['hm'], ck['border'], ck['bg'], ck['shadow'], ck['pad']))
        check(ck['stacked'], '%s: 오전 위 / 오후 아래 세로 스택 유지' % tag, ck)
        check(ck['mon'] >= 18 and ck['ampm'] >= 13 and int(ck['monW']) >= 700, '%s v33: 헤더 날짜 %.1fpx 크게(굵기 %s) · 오전/오후 %.1fpx' % (tag, ck['mon'], ck['monW'], ck['ampm']))
        check(ck['syncHidden'], '%s: 평소 정상 동기화 배지(#syncBadge) 화면에서 숨김' % tag)
        check(ck['avatars'] == ['🐰', '🐻'] and ck['k1cls'].endswith('ti-kid1') and ck['k2cls'].endswith('ti-kid2') and ck['sup1cls'].endswith('ti-kid1') and ck['sup2cls'].endswith('ti-kid2'),
              '%s: 저장 아바타 🐰/🐻 그대로 · 하율=양갈래 사람얼굴(kid1) · 찬율=바가지 사람얼굴(kid2) 렌더링 (카드·복장&준비물 공통)' % tag, (ck['avatars'], ck['k1cls'], ck['k2cls']))
        check(ck['k1sz'] == ck['k2sz'] and ck['k1sz'][0] >= 30 and ck['sup1sz'] == ck['sup2sz'] and ck['sup1sz'][0] >= 20 and ck['dadSz'] == ck['momSz'] and ck['dadSz'][0] == 24,
              '%s: 가족 아이콘 확대·동일 비율 (카드 헤더 %s · 복장&준비물 %s · 엄마/아빠 제목 %s)' % (tag, ck['k1sz'], ck['sup1sz'], ck['dadSz']), ck)
        # 부모 설정 > 보상 상점 · 보너스 — 100P/150P/200P/500P 우측 한 줄 칼정렬 (+ 아이 선택 칩도 사람 얼굴)
        page.click('#btnMomMode'); page.wait_for_timeout(200)
        page.click('#btnSettings'); page.wait_for_timeout(300)
        rw = page.evaluate(r"""() => { const pts = [...document.querySelectorAll('#settingsBody .ri-pts')];
          const rows = [...document.querySelectorAll('#settingsBody .reward-item')].filter(r => r.querySelector('.ri-pts'));
          return { pts: pts.map(e => { const r = e.getBoundingClientRect(); const c = getComputedStyle(e); return { t: e.textContent, x: Math.round(r.x), r: Math.round(r.right), w: Math.round(r.width), align: c.textAlign, ff: c.fontVariantNumeric }; }),
            rowRights: rows.map(r => Math.round(r.getBoundingClientRect().right)), rowGap: rows.map(r => Math.round(r.querySelector('button').getBoundingClientRect().left - r.querySelector('.ri-pts').getBoundingClientRect().right)),
            chipFaces: [...document.querySelectorAll('#settingsBody .kchip svg')].map(e => e.getAttribute('class')),
            docH: document.documentElement.scrollHeight, docW: document.documentElement.scrollWidth }; }""")
        check(len(rw['pts']) == 4 and [p['t'] for p in rw['pts']] == ['100P', '150P', '200P', '500P'] and len(set(p['x'] for p in rw['pts'])) == 1 and len(set(p['r'] for p in rw['pts'])) == 1 and all(p['w'] == 56 and p['align'] == 'right' and p['ff'] == 'tabular-nums' for p in rw['pts']),
              '%s: 보상 상점 100P·150P·200P·500P — 고정 우측 칼럼(56px) 오른쪽 정렬 · tabular 숫자 · x/right 완전 일치' % tag, rw['pts'])
        check(len(set(rw['rowRights'])) == 1 and all(g >= 6 for g in rw['rowGap']) and rw['docH'] == 678 and rw['docW'] == 1024,
              '%s: 보상 목록 각 행 오른쪽 끝선 일치 · 점수↔삭제 버튼 안 겹침 · 설정 모달 1024×678 넘침 0' % tag, (rw['rowRights'], rw['rowGap']))
        check('ti-kid1' in ' '.join(rw['chipFaces']) and 'ti-kid2' in ' '.join(rw['chipFaces']), '%s: 부모 설정 [아이 선택] 칩도 🐰/🐻 → 사람 얼굴(kid1/kid2) 렌더링' % tag, rw['chipFaces'])
        page.screenshot(path=os.path.join(OUT, 'v26_%s_reward_align.png' % tag))
        ctx.close()
    # 390 폰: 통합 카드 하나 안에서 2열 컴팩트
    ctx, page = new_page(browser, 390, 844, datetime.datetime(2026, 12, 22, 15, 29, 0), 'index.html')
    m = page.evaluate(r"""() => { const w = document.querySelector('#weekBar'), c = document.querySelector('#calloutBar');
      const r = e => e.getBoundingClientRect(), wr = r(w), cells = [...w.querySelectorAll('.wb-cell')], label = w.querySelector('.wb-label');
      return { docW: document.documentElement.scrollWidth, wx: Math.round(wr.x), wr: Math.round(wr.right), cx: Math.round(r(c).x), cr: Math.round(r(c).right),
        radius: getComputedStyle(w).borderRadius, bw: getComputedStyle(w).borderTopWidth, bg: getComputedStyle(w).backgroundImage,
        labelFull: Math.abs(r(label).width - (wr.width - 2)) < 1.2, labelBg: getComputedStyle(label).backgroundColor,
        widths: cells.map(e => Math.round(r(e).width)), ys: [...new Set(cells.map(e => Math.round(r(e).y)))].length,
        inside: cells.every(e => r(e).left >= wr.left - 0.5 && r(e).right <= wr.right + 0.5) }; }""")
    check(m['docW'] == 390 and m['wx'] == m['cx'] and m['wr'] == m['cr'] and m['radius'] == '12px' and m['bw'] == '1px' and m['labelFull'] and m['labelBg'] == 'rgb(30, 61, 46)',
          '폰 390: #weekBar 도 응원 배너와 같은 좌우 끝선·12px 라운드·1px 테두리 · 딥그린 라벨 상단 전체 폭', (m['wx'], m['wr'], m['cx'], m['cr']))
    check(len(m['widths']) == 7 and m['ys'] == 4 and all(x >= 150 for x in m['widths']) and m['inside'],
          '폰 390: 한 카드 안 2열 컴팩트 7칸 (잘림 0 · 4줄 · 칸 폭 %s)' % m['widths'], m['widths'])
    page.screenshot(path=os.path.join(OUT, 'v26_phone_390.png'))
    check(True, '스크린샷 v26_phone_390.png 저장')
    ctx.close()

    # ================================================================ 12) V1.5.6 (sw v27) — 하율·찬율 얼굴 수정 · 달력 아이콘 정렬 · 아이콘-글자 세로 중심 줄맞춤
    print('\n=== 12) V1.5.6 (sw v27): 하율 앞머리+물방울 양갈래 · 찬율 바가지머리 위로 · 달력 아이콘 정렬 · 아이콘-글자 세로 중심 ===')
    check("const VERSION = 'v37'" in sw_txt, 'sw.js VERSION v33')
    v27_k1 = re.search(r"\n    kid1: '(.*?)',\n", src_core).group(1)
    v27_k2 = re.search(r"\n    kid2: '(.*?)',\n", src_core).group(1)
    check('M4.2 13.4a7.8 7.8 0 0 1 15.6 0c-2-2.1-4.6-3.3-7.8-3.3s-5.8 1.2-7.8 3.3z' in v27_k1 and 'cx="4.0" cy="17.8" rx="1.9" ry="2.9"' in v27_k1 and 'rotate(24 4.0 17.8)' in v27_k1 and 'rotate(-24 20.0 17.8)' in v27_k1 and 'cx="3.9"' not in v27_k1,
          'v27 하율(🐰): 엄마·아빠와 같은 둥근 앞머리 헤어캡 + 아래·바깥으로 처지는 물방울 양갈래(노란 리본) — 귀 높이 원형 양갈래(원숭이) 제거')
    check('M4.0 12.2c0-4.7 3.3-8 8-8s8 3.3 8 8c-2.3-.9-5-1.5-8-1.5s-5.7.6-8 1.5z' in v27_k2 and 'M4.0 13.7' not in v27_k2 and 'M12 4.3c.4-.8 1.2-1.2 2.1-1' in v27_k2,
          'v27 찬율(🐻): 바가지머리 헤어캡·앞머리 라인을 1.5칸 위로 (앞머리 10.7 ↔ 눈 13.9) · 꼬마머리카락도 함께 위로')
    for tag, css_txt in (('index', open(os.path.join(ROOT, 'src', 'style.css'), encoding='utf-8').read()), ('ipad', open(os.path.join(ROOT, 'src', 'ipad.style.css'), encoding='utf-8').read())):
        check('V1.5.6 (sw v27)' in css_txt and '.dt-title .ti' in css_txt and '.act-open-in .act-ico' in css_txt and '-webkit-inline-flex' in css_txt and '.mt-cal, .mt-sum' in css_txt,
              '%s CSS: v27 아이콘-글자 광학 중심 보정 + 달력 아이콘·오늘 0/4·전체 보기 같은 중심선 + inline-flex(-webkit-)' % tag)

    import collections as _col
    from PIL import Image as _PILImage
    V27_PAIRS = [
        ('wb-label', '.wb-label', '.ti'), ('cb-label', '.cb-label', '.ti'), ('sup-title', '.sup-title', '.ti'),
        ('dt-title', '#dadPanel .dt-title', '.ti'), ('mt-title', '#momTodayPanel .mt-title', '.ti'),
        ('sup-av1', '#suppliesPanel .sup-kcard[data-kid="k1"] .sup-kcard-head', '.sup-av .ti'),
        ('sup-av2', '#suppliesPanel .sup-kcard[data-kid="k2"] .sup-kcard-head', '.sup-av .ti'),
        ('k1-sec1-h3', '.kidcol[data-kid="k1"] .kday-sec:nth-of-type(1) .ksec-head h3', '.ti'),
        ('k1-sec2-h3', '.kidcol[data-kid="k1"] .kday-sec:nth-of-type(2) .ksec-head h3', '.ti'),
        ('k1-points', '.kidcol[data-kid="k1"] .kpoints', '.ti'),
        ('hbtn-kids', '#btnKidsMode', '.ti'), ('hbtn-night', '#btnNight', '.ti'), ('hbtn-mom', '#btnMomMode', '.ti'),
        ('hbtn-layout', '#btnLayout', '.tb-ico'), ('hbtn-sound', '#btnSound', '.ti'), ('hbtn-reload', '#btnReload', '.ti'),
        ('k1-act1', '.kidcol[data-kid="k1"] .actbtn:nth-child(1)', '.act-ico svg'), ('k1-act2', '.kidcol[data-kid="k1"] .actbtn:nth-child(2)', '.act-ico svg'),
        ('k1-act3', '.kidcol[data-kid="k1"] .actbtn:nth-child(3)', '.act-ico svg'), ('k1-act4', '.kidcol[data-kid="k1"] .actbtn:nth-child(4)', '.act-ico svg'),
        ('k1-act5', '.kidcol[data-kid="k1"] .actbtn:nth-child(5)', '.act-ico svg'), ('k1-act6', '.kidcol[data-kid="k1"] .actbtn:nth-child(6)', '.act-ico svg'),
        ('rt-lbl', '.kidcol[data-kid="k1"] .rt-lbl', '.ti'), ('k1-rt-act', '.kidcol[data-kid="k1"] .rt-act', '.ti'),
        ('weather', '.weather', '.w-ico .ti'),
    ]
    V27_JS = r'''
    (pairs) => {
      const out = [];
      for (const [name, csel, isel] of pairs) {
        const c = document.querySelector(csel); if (!c) { out.push({ name, missing: true }); continue; }
        const cr = c.getBoundingClientRect(); if (cr.width < 1 || cr.height < 1) { out.push({ name, hidden: true }); continue; }
        const icEl = c.querySelector(isel); if (!icEl) { out.push({ name, noicon: true }); continue; }
        const ir = icEl.getBoundingClientRect();
        let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
        const tw = document.createTreeWalker(c, NodeFilter.SHOW_TEXT); let n;
        while ((n = tw.nextNode())) {
          if (!n.textContent.trim() || icEl.contains(n)) continue;
          const rg = document.createRange(); rg.selectNodeContents(n); const rr = rg.getBoundingClientRect();
          if (rr.width < 0.5 || rr.height < 0.5) continue;
          minX = Math.min(minX, rr.x); minY = Math.min(minY, rr.y); maxX = Math.max(maxX, rr.x + rr.width); maxY = Math.max(maxY, rr.y + rr.height);
        }
        if (minX > maxX) { out.push({ name, notext: true }); continue; }
        out.push({ name, ir: [ir.x, ir.y, ir.width, ir.height], tr: [minX, minY, maxX - minX, maxY - minY], cr: [cr.x, cr.y, cr.width, cr.height] });
      }
      return out;
    }'''

    def _v27_inkc(im, box):
        W, H = im.size; px = im.load()
        x, y, w, h = [v * 2 for v in box]
        crop = im.crop((int(x), int(y), int(x + w), int(y + h)))
        cols = crop.getcolors(maxcolors=max(1, crop.width * crop.height))
        bg = sorted(cols, reverse=True)[0][1]
        ys = []
        for yy in range(max(0, int(y) + 1), min(H, int(y + h) - 1)):
            for xx in range(max(0, int(x) + 1), min(W, int(x + w) - 1)):
                r, g, b = px[xx, yy]
                if abs(r - bg[0]) + abs(g - bg[1]) + abs(b - bg[2]) > 90: ys.append(yy)
        return (min(ys) + max(ys)) / 4.0 if ys else None

    def v27_ink(pg, shot):
        im = _PILImage.open(shot).convert('RGB')
        rows = []
        for r in pg.evaluate(V27_JS, V27_PAIRS):
            if 'ir' not in r or 'tr' not in r: continue
            ix, iy, iw, ih = r['ir']; tx, ty, tw, th = r['tr']; cx, cy, cw, ch = r['cr']
            # 컨테이너 안쪽(테두리 제외)에서 아이콘 x 범위·텍스트 x 범위의 잉크 세로 중심 비교
            ic = _v27_inkc(im, [ix, cy + 1, iw, ch - 2])
            tc = _v27_inkc(im, [tx, cy + 1, tw, ch - 2])
            if ic is None or tc is None: continue
            rows.append((r['name'], ic, tc, ic - tc))
        return rows

    for tag, file in (('index', 'index.html'), ('ipad', 'ipad.html')):
        ctx = browser.new_context(viewport={'width': 1024, 'height': 678}, device_scale_factor=2, locale='ko-KR', timezone_id='Asia/Seoul')
        ctx.route('https://api.open-meteo.com/**', lambda r: r.fulfill(status=200, content_type='application/json', body=OM_MOCK))
        pg = ctx.new_page(); attach(pg, 'v27 %s' % tag)
        pg.clock.install(time=datetime.datetime(2026, 12, 22, 15, 29, 0))
        pg.goto(URL + file, wait_until='networkidle'); pg.wait_for_timeout(600)
        shot2x = os.path.join(OUT, 'v27_%s_2x.png' % tag)
        pg.screenshot(path=shot2x)
        rows = v27_ink(pg, shot2x)
        worst = max((abs(d) for _, _, _, d in rows), default=99)
        bad = [(n, round(d, 2)) for n, _, _, d in rows if abs(d) > 1.0]
        check(len(rows) >= 20 and worst <= 1.0, '%s: 아이콘 잉크 중심 ↔ 글자 잉크 중심 세로 오차 ≤ 1.0px (%d쌍 · 최대 %.2fpx)' % (tag, len(rows), worst), bad[:6])
        im2x = _PILImage.open(shot2x).convert('RGB')
        momrow = pg.evaluate(r'''() => { const R = e => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; };
          const t = document.querySelector('#momTodayPanel .mt-title'); let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
          const tw = document.createTreeWalker(t, NodeFilter.SHOW_TEXT); let n;
          while ((n = tw.nextNode())) { if (!n.textContent.trim()) continue; const rg = document.createRange(); rg.selectNodeContents(n); const rr = rg.getBoundingClientRect(); minX = Math.min(minX, rr.x); minY = Math.min(minY, rr.y); maxX = Math.max(maxX, rr.right); maxY = Math.max(maxY, rr.bottom); }
          return { title: [minX, minY, maxX - minX, maxY - minY], cal: R(document.querySelector('.mt-cal .ti')), sum: R(document.querySelector('#momTodayPanel .mt-sum')), all: R(document.querySelector('#momTodayPanel .mt-all')) }; }''')
        tcy = _v27_inkc(im2x, momrow['title']); ccy = _v27_inkc(im2x, momrow['cal']); scy = _v27_inkc(im2x, momrow['sum']); acy = _v27_inkc(im2x, momrow['all'])
        dadr = abs((ccy or 0) - (tcy or 0)); dsum = abs((scy or 0) - (tcy or 0)); dall = abs((acy or 0) - (tcy or 0))
        check(dadr <= 1.0 and dsum <= 1.5 and dall <= 1.5,
              '%s: 엄마 체크리스트 헤더 — 달력 아이콘·제목 글씨·오늘 0/4·전체 보기 잉크 중심선 일치 (달력 %.2f · 배지 %.2f · 전체보기 %.2f)' % (tag, dadr, dsum, dall),
              [round(v, 2) if v else None for v in (tcy, ccy, scy, acy)])
        # 달력 아이콘 3곳 — 헤더 버튼 중심 / 엄마 체크리스트 헤더 중심선 / 월간 캘린더 모달 제목
        calrow = pg.evaluate(r'''() => { const R = s => { const e = document.querySelector(s); const r = e.getBoundingClientRect(); return { cy: r.y + r.height / 2, top: r.y, bottom: r.bottom, h: r.height }; };
          return { hd: R('#openFamilyCalBtn'), ds: R('#dateStrip'), hdIco: R('.hd-cal-ico'), momCal: R('#openMomCalBtn'), momTitle: R('#momTodayPanel .mt-title'), momSum: R('#momTodayPanel .mt-sum'), momAll: R('#momTodayPanel .mt-all'), momHead: R('#momTodayPanel .mt-head') }; }''')
        check(abs(calrow['hd']['cy'] - calrow['ds']['cy']) <= 0.5 and abs(calrow['hdIco']['cy'] - calrow['hd']['cy']) <= 0.5,
              '%s: 헤더 달력 아이콘(#openFamilyCalBtn) = 날짜 영역(2026년 12월 · 어제|오늘|내일) 정확한 세로 중앙 (버튼 %.1f ↔ 날짜 %.1f · svg 중심 %.1f)' % (tag, calrow['hd']['cy'], calrow['ds']['cy'], calrow['hdIco']['cy']))
        check(max(calrow['momCal']['cy'], calrow['momTitle']['cy'], calrow['momSum']['cy'], calrow['momAll']['cy']) - min(calrow['momCal']['cy'], calrow['momTitle']['cy'], calrow['momSum']['cy'], calrow['momAll']['cy']) <= 2.6,
              '%s: 엄마 체크리스트 헤더 한 줄 — 달력 아이콘·제목·오늘 0/4·전체 보기 중심선 일치 (±%.1fpx)' % (tag, max(calrow['momCal']['cy'], calrow['momTitle']['cy'], calrow['momSum']['cy'], calrow['momAll']['cy']) - min(calrow['momCal']['cy'], calrow['momTitle']['cy'], calrow['momSum']['cy'], calrow['momAll']['cy'])), {k: round(v['cy'], 1) for k, v in calrow.items()})
        pg.click('#openFamilyCalBtn'); pg.wait_for_timeout(400)
        shotm = os.path.join(OUT, 'v27_%s_cal_2x.png' % tag)
        pg.screenshot(path=shotm)
        calp = pg.evaluate(V27_JS, [['fcal-ico', '.fcal-title', '.fcal-ico .ti']])[0]
        im = _PILImage.open(shotm).convert('RGB'); px = im.load(); W2, H2 = im.size
        def _ink_in(box, bgd):
            x, y, w, h = [v * 2 for v in box]; ys = []
            for yy in range(int(y) + 1, int(y + h) - 1):
                for xx in range(int(x) + 1, int(x + w) - 1):
                    r, g, b = px[xx, yy]
                    if abs(r - bgd[0]) + abs(g - bgd[1]) + abs(b - bgd[2]) > 100: ys.append(yy)
            return (min(ys) + max(ys)) / 4.0 if ys else None
        ico_c = _ink_in(calp['ir'], (251, 241, 207)); lab_c = _ink_in(calp['tr'], (251, 241, 207))
        check(ico_c is not None and lab_c is not None and abs(ico_c - lab_c) <= 1.0,
              '%s: 월간 캘린더 모달 제목 달력 아이콘 ↔ %s 세로 중심 정렬 (오차 %.2fpx)' % (tag, '2026년 12월', abs((ico_c or 0) - (lab_c or 0))), (ico_c, lab_c))
        pg.evaluate("() => { const c = document.querySelector('#fcalClose'); if (c) c.click(); }"); pg.wait_for_timeout(200)
        if tag == 'ipad':
            pg.screenshot(path=os.path.join(OUT, 'v27_ipad_3col_678.png'))
            check(True, '스크린샷 v27_ipad_3col_678.png 저장 (1024×678 · 새 가족 얼굴 아이콘 · 달력 정렬 · 아이콘/글자 중앙)')
        ctx.close()

    # 확대 확인 컷: v27_ipad_icons_zoom.png (4명 얼굴 + 달력 + 아이콘/글자 중앙 정렬)
    zw = _PILImage.open(os.path.join(OUT, 'v27_ipad_2x.png'))
    crops = [(0, 0, 2048, 160), (0, 630, 640, 960), (660, 300, 2030, 412), (660, 1060, 1340, 1344), (0, 154, 2048, 306)]
    tiles = [zw.crop(c) for c in crops]
    Wz = max(t.width for t in tiles); Hz = sum(t.height for t in tiles) + 8 * (len(tiles) + 1)
    zoom = _PILImage.new('RGB', (Wz, Hz), (252, 246, 232))
    yy = 8
    for t in tiles:
        zoom.paste(t, (0, yy)); yy += t.height + 8
    zoom.save(os.path.join(OUT, 'v27_ipad_icons_zoom.png'))
    check(True, '스크린샷 v27_ipad_icons_zoom.png 저장 (헤더 달력 + 아빠·엄마 헤더 + 하율·찬율 얼굴 + 액션 버튼 + 주간일정 확대)')

    # ================================================================ 13) V1.5.8 (sw v29) — 미션 한 줄 슬림 · 아빠 밴드(달력·전체 보기) · 아이 헤더 21px 통일 · 포인트 알약 · 영어영상/토도원 O/X·분 · 활동 버튼 이름
    print('\n=== 13) V1.5.8 (sw v29): 미션 한 줄 슬림(68×34·간격 7px) · 아빠 헤더 밴드 · 아이 헤더 21px 통일 · 포인트 알약 · O/X+분 · 이름 변경 · 달력 아이콘 가운데 ===')
    check("const VERSION = 'v37'" in sw_txt, 'sw.js VERSION v33')
    for tag2, css_txt in (('index', open(os.path.join(ROOT, 'src', 'style.css'), encoding='utf-8').read()), ('ipad', open(os.path.join(ROOT, 'src', 'ipad.style.css'), encoding='utf-8').read())):
        check('V1.5.8 (sw v29)' in css_txt and '-webkit-user-select: none' in css_txt and '-webkit-touch-callout: none' in css_txt and '-webkit-overflow-scrolling: touch' in css_txt,
              '%s CSS: v29 복사/정의 차단(user-select/touch-callout) + 미션 목록 터치 스크롤' % tag2)
    V29_JS = r"""() => {
      const q = (s, r) => (r || document).querySelector(s);
      const qa = (s, r) => Array.from((r || document).querySelectorAll(s));
      const R = e => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, r: b.right, b: b.bottom, cy: b.y + b.height / 2 }; };
      const fs = e => parseFloat(getComputedStyle(e).fontSize);
      const out = { docH: document.documentElement.scrollHeight, docW: document.documentElement.scrollWidth };
      out.kids = ['k1', 'k2'].map(id => {
        const col = q('.kidcol[data-kid="' + id + '"]');
        const card = R(col);
        const rl = q('.krout-sec .rlist', col);
        const rlcs = getComputedStyle(rl);
        const rows = qa('.rt', col);
        const row = rows[0], st = q('.rt-act', row), ph = q('.rt-phase', row), tm = q('.rt-time', row), ti = q('.rt-title', row);
        const kh = q('.khead', col);
        const acts = qa('.actgrid .actbtn', col).map(b => {
          const hd = q('.act-head', b), sub = q('.act-sub', b), pts = q('.act-pts', b), title = q('.act-title', b), txt = q('.act-txt', b);
          return { cls: b.className, h: R(b).h, w: R(b).w,
            headOverflow: hd ? hd.scrollWidth - hd.clientWidth : 0, subOverflow: sub ? sub.scrollWidth - sub.clientWidth : 0, txtOverflow: txt.scrollWidth - txt.clientWidth,
            title: title ? title.innerText.trim() : '', sub: sub ? sub.innerText.trim() : '', pts: pts ? pts.innerText.trim() : '', ptsOn: pts ? pts.className.indexOf(' on') >= 0 : false,
            subH: sub ? R(sub).h : 0, subLines: sub ? Math.round(R(sub).h / (fs(sub) * 1.15)) : 0 };
        });
        return {
          cardB: card.b, cardR: card.r,
          rows: rows.map(r => Math.round(R(r).h)), rowH: Math.round(R(row).h),
          timeFS: fs(tm), titleFS: fs(ti), phaseDisp: getComputedStyle(ph).display,
          titles: rows.map(r => q('.rt-title', r).innerText.trim()),
          trunc: rows.map(r => q('.rt-title', r).scrollWidth > q('.rt-title', r).clientWidth + 1),
          actW: Math.round(R(st).w), actBtnH: Math.round(R(st).h), actFS: fs(st), actTxt: st.innerText.replace(/\s+/g, ' ').trim(), actCls: st.className,
          actBg: getComputedStyle(st).backgroundColor, actBd: getComputedStyle(st).borderTopColor,
          btnsVisible: qa('.rt-btns button', row).filter(x => x.getBoundingClientRect().width > 0 && getComputedStyle(x).display !== 'none').length,
          btnsInDom: qa('.rt-btns button', row).length,
          hasOldBtns: qa('.rt-start,.rt-done', row).length,
          rlH: Math.round(R(rl).h), rlClient: rl.clientHeight, rlScroll: rl.scrollHeight, rlOverflow: rlcs.overflowY, rlTouch: rlcs.webkitOverflowScrolling || rlcs.overflowScrolling || '',
          rowSingleLine: Math.abs((q('.rt-title', row) ? R(q('.rt-title', row)).cy : 0) - R(st).cy) <= 2 && Math.abs(R(tm).cy - R(st).cy) <= 2,
          actB: Math.round(R(q('.actgrid', col)).b), actH: Math.round(R(q('.actgrid', col)).h),
          acts: acts,
          khead: R(kh), kdone: kh.querySelectorAll('.kdone,[data-kdone]').length,
          knameFS: fs(q('.kname', col)), kpointsFS: fs(q('.kpoints', col)), kmodeN: qa('.kmode,[data-kmode]', col).length, kavatarW: Math.round(R(q('.kavatar', col)).w),
          ktxt: kh.innerText.replace(/\s+/g, ' ').trim(),
          kLastR: Math.max.apply(null, qa('.kname,.kpoints,.kedit', col).filter(e => getComputedStyle(e).display !== 'none').map(e => R(e).r)),
          knameR: R(q('.kname', col)).r, kpointsX: R(q('.kpoints', col)).x, kavatarR: R(q('.kavatar', col)).r,
          h3FS: fs(q('.ksec-head h3', col)), schFS: fs(q('.sch-row-t td', col)), schNFS: fs(q('.sch-row-n td', col)),
        };
      });
      const band = (root) => {
        const h = q(root); if (!h) return null;
        const kids = qa('h3, button, .mt-sum, .dt-sum', h).map(c => ({ cls: c.className, tag: c.tagName, ...R(c), fs: fs(c), disp: getComputedStyle(c).display, bg: getComputedStyle(c).backgroundColor, color: getComputedStyle(c).color, txt: (c.innerText || '').trim() }));
        return { head: R(h), h, bg: getComputedStyle(h).backgroundColor, kids: kids };
      };
      out.bands = { mom: band('#momTodayPanel .mt-head'), dad: band('#dadPanel .dt-head') };
      out.dadAllVis = (() => { const b = q('#dadPanel [data-dt-all]'); return !!b && b.getBoundingClientRect().width > 0; })();
      out.dadCalVis = (() => { const b = q('#openDadCalBtn'); return !!b && b.getBoundingClientRect().width > 0; })();
      out.dadAddDisp = (() => { const b = q('#dadPanel .dt-add'); return b ? getComputedStyle(b).display : null; })();
      out.cals = ['#openFamilyCalBtn', '#openMomCalBtn', '#openDadCalBtn'].map(s => {
        const b = q(s); if (!b) return { s: s, miss: true };
        const i = b.querySelector('svg'); if (!i) return { s: s, noSvg: true };
        const rb = b.getBoundingClientRect(), ri = i.getBoundingClientRect();
        return { s: s, bw: Math.round(rb.width), bh: Math.round(rb.height), iw: Math.round(ri.width), ih: Math.round(ri.height),
          dx: +((ri.x + ri.width / 2) - (rb.x + rb.width / 2)).toFixed(2), dy: +((ri.y + ri.height / 2) - (rb.y + rb.height / 2)).toFixed(2),
          svgDisp: getComputedStyle(i).display, btnDisp: getComputedStyle(b).display, pad: getComputedStyle(b).paddingTop };
      });
      const cs1 = getComputedStyle(q('.rt')); const cs2 = getComputedStyle(q('.rt-act')); const cs3 = getComputedStyle(q('.actbtn'));
      out.usel = [cs1.userSelect || cs1.webkitUserSelect, cs2.userSelect || cs2.webkitUserSelect, cs3.userSelect || cs3.webkitUserSelect];
      return out;
    }"""
    V29_TITLES = [['기상 및 세수', '숙제', '저녁 먹기', '독서'], ['기상 및 세수', '책 읽어주기', '점심 먹기', '그림책 보기']]
    for file in ['index.html', 'ipad.html']:
        tag = 'index' if file == 'index.html' else 'ipad'
        ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 15, 29, 0), file, mode='kids', device_scale_factor=2)
        v = page.evaluate(V29_JS)
        check(v['docH'] == 678 and v['docW'] == 1024, '%s v29 1024×678: docH=678 · docW=1024 (스크롤 0)' % tag, (v['docH'], v['docW']))
        okslim = all(44 <= k['rowH'] <= 48 and k['rowSingleLine'] and k['phaseDisp'] == 'none' and 12.5 <= k['timeFS'] <= 13.5 and 15 <= k['titleFS'] <= 16.5
                     and k['actW'] == 80 and 34 <= k['actBtnH'] <= 36 and k['actFS'] == 13 and k['actTxt'] == 'START' and k['btnsVisible'] == 1 and k['hasOldBtns'] == 0 for k in v['kids'])
        check(okslim, '%s v32: 미션 한 줄 슬림 — 행 46px · 제목 15.5px · 시간 13px · 단일 버튼 START 80×34 · 글자 13px · 보이는 버튼 1개(옛 시작/완료 버튼 0)' % tag,
              [(k['rowH'], k['titleFS'], k['timeFS'], k['actW'], k['actBtnH'], k['actTxt'], k['btnsVisible'], k['hasOldBtns']) for k in v['kids']])
        okt = all(not any(k['trunc']) and k['titles'] == V29_TITLES[i] for i, k in enumerate(v['kids']))
        check(okt, '%s v29·v32: 미션 제목 4개 모두 잘림·줄바꿈 없음 (기상 및 세수 · 책 읽어주기 · 그림책 보기 …)' % tag, [k['titles'] for k in v['kids']])
        okd = all(k['actBg'] == 'rgb(255, 253, 247)' and k['actBd'] == 'rgb(30, 61, 46)' for k in v['kids'])
        check(okd, '%s v32: START 버튼 = 기존 시작 버튼과 동일한 색 (흰 바탕 #FFFDF7 + 딥그린 #1E3D2E 2px 테두리)' % tag, [(k['actBg'], k['actBd']) for k in v['kids']])
        okvis = all(k['rlScroll'] <= k['rlClient'] + 1 and k['rowH'] * 4 <= k['rlH'] and k['actB'] <= k['cardB'] for k in v['kids'])
        check(okvis, '%s v29: 슬림해진 4줄 미션이 스크롤 없이 다 보이고 하단 3×2 버튼은 카드 아래 고정 (잘림 0)' % tag,
              [(k['rlH'], k['rlScroll'], k['rlClient'], k['actB'], k['cardB']) for k in v['kids']])
        okscroll = all(k['rlOverflow'] == 'auto' for k in v['kids'])
        check(okscroll, '%s v29: 미션이 4개 넘으면 카드 안 세로 스크롤 (overflow-y:auto + -webkit-overflow-scrolling:touch)' % tag, [(k['rlOverflow'], k['rlTouch']) for k in v['kids']])
        okkh = all(k['knameFS'] == 21 and k['kpointsFS'] == 21 and k['kmodeN'] == 0 and k['kdone'] == 0 and '완료' not in k['ktxt'] and '평일' not in k['ktxt'] and k['kavatarW'] == 36
                   and k['kLastR'] <= k['cardR'] + 1 and k['kpointsX'] >= k['knameR'] and k['khead']['h'] <= 36 for k in v['kids'])
        check(okkh, '%s v29·v30: 아이 카드 헤더 21px 통일 — 이름 · ⭐ P 모두 21px · 모드 배지(상단 날짜 옆으로 이동)·3/4 완료 배지 제거 · 한 줄 안 넘침' % tag,
              [(k['ktxt'], k['knameFS'], k['kpointsFS'], k['kmodeN'], k['khead']['h'], round(k['kLastR'] - k['cardR'], 1)) for k in v['kids']])
        # 활동 버튼 4개 알약 · 부제 · 넘침 없음 · 높이 통일
        okacts = all(all(a['headOverflow'] <= 0 and a['subOverflow'] <= 0 and a['txtOverflow'] <= 0 and a['subLines'] <= 1 for a in k['acts']) for k in v['kids'])
        check(okacts, '%s v29: 활동 버튼 6개 모두 줄바꿈·넘침 0 (제목줄 + 부제 1줄)' % tag, [[(a['cls'].split()[-1], a['headOverflow'], a['subOverflow']) for a in k['acts']] for k in v['kids'][:1]])
        eqh = [round(a['h'], 1) for a in v['kids'][0]['acts']]; eqh2 = [round(a['h'], 1) for a in v['kids'][1]['acts']]
        check(max(eqh) - min(eqh) <= 1 and max(eqh2) - min(eqh2) <= 1 and abs(eqh[0] - eqh2[0]) <= 1, '%s v29: 둘째 포함 활동 버튼 6개 높이 동일 (3×2 그리드 반듯)' % tag, (eqh, eqh2))
        p1 = v['kids'][0]['acts']; p2 = v['kids'][1]['acts']
        check(p1[0]['title'] == '한글책' and p1[1]['title'] == '영어책' and p1[2]['title'] == 'AR' and p1[3]['title'] == '1프로연산' and p1[0]['sub'] == '오늘 0권 (권당 +1P)' and p1[1]['sub'] == '오늘 0권 (권당 +1P)' and p1[2]['sub'] == '오늘 0개 (권당 +1P)' and p1[3]['sub'] == '오늘 0개 (클리어 +5P)',
              '%s v29: 첫째 점수 버튼 4개 부제 통일 — 오늘 0권 (권당 +1P) · 오늘 0개 (권당 +1P) · 오늘 0개 (클리어 +5P)' % tag, [(a['title'], a['sub']) for a in p1[:4]])
        check(all(p1[i]['pts'] == '+0P' and (not p1[i]['ptsOn']) for i in range(4)) and p2[2]['title'] == '영어영상' and p2[3]['title'] == '토도원' and p2[2]['sub'] == '오늘 총 0분' and p2[3]['sub'] == '오늘 총 0분' and p2[2]['pts'] == 'X' and p2[3]['pts'] == 'X' and not p2[2]['ptsOn'] and not p2[3]['ptsOn'],
              '%s v29: 점수 0이면 +0P 회색 알약 · 둘째 영어영상/토도원 X 알약 + 오늘 총 0분 (2줄 리듬 통일)' % tag, [(a['title'], a['pts'], a['sub']) for a in p1[:4] + p2[2:4]])
        # 아빠 헤더 밴드 = 엄마 밴드 미러 (달력 알약 + 전체 보기)
        dm = v['bands']['mom']; dd = v['bands']['dad']
        mc = [c['cls'].split()[0] for c in dm['kids'] if c['disp'] != 'none']; dc = [c['cls'].split()[0] for c in dd['kids'] if c['disp'] != 'none']
        check(dc == ['dt-title', 'dt-cal', 'dt-sum', 'dt-all'] and mc[0] == 'mt-title' and mc[1] == 'mt-cal' and mc[-1] == 'mt-all',
              '%s v29: 아빠 헤더 밴드 구성 = 엄마 밴드 미러 [아빠][달력][2개] … [전체 보기] (아이 모드에서 편집 숨김)' % tag, (mc, dc))
        check(v['dadCalVis'] and v['dadAllVis'] and v['dadAddDisp'] == 'none', '%s v29: 아이 모드에서도 아빠 달력 아이콘(#openDadCalBtn)·전체 보기 보이고 편집은 숨김' % tag, (v['dadCalVis'], v['dadAllVis'], v['dadAddDisp']))
        cm = dm['kids']; cd = dd['kids']
        mt = cm[0]; dc_t = cd[0]; mcal = [c for c in cm if 'mt-cal' in c['cls']][0]; dcal = [c for c in cd if 'dt-cal' in c['cls']][0]
        msum = [c for c in cm if 'mt-sum' in c['cls']][0]; dsum = [c for c in cd if 'dt-sum' in c['cls']][0]
        mall = [c for c in cm if 'mt-all' in c['cls']][0]; dall = [c for c in cd if 'dt-all' in c['cls']][0]
        same = (abs(dm['head']['h'] - dd['head']['h']) <= 0.5 and abs(dm['head']['w'] - dd['head']['w']) <= 0.5 and abs(mt['fs'] - dc_t['fs']) <= 0.1 and mt['fs'] == 21
                and abs(mcal['w'] - dcal['w']) <= 0.5 and abs(mcal['h'] - dcal['h']) <= 0.5 and abs(mcal['x'] - dcal['x']) <= 8 and abs(mcal['w'] - dcal['w']) <= 1
                and abs(mcal['h'] - dcal['h']) <= 1 and abs((mcal['x'] - mt['r']) - (dcal['x'] - dc_t['r'])) <= 1
                and abs(msum['fs'] - dsum['fs']) <= 0.1 and abs(mall['fs'] - dall['fs']) <= 0.1 and abs(mall['w'] - dall['w']) <= 2 and abs(mall['h'] - dall['h']) <= 0.5
                and abs(mall['r'] - dall['r']) <= 1 and abs(mall['x'] - dall['x']) <= 2 and dd['bg'] != dm['bg'])
        check(same, '%s v29: 아빠 밴드 = 엄마 밴드와 같은 배치·크기 (헤더 36px · 제목 21px · 달력 22×22 · 합계 11px · 전체 보기 11px 같은 자리) — 색만 블루' % tag,
              dict(mh=round(dm['head']['h'], 1), dh=round(dd['head']['h'], 1), mtfs=mt['fs'], dtfs=dc_t['fs'], mcal=(round(mcal['x'], 1), mcal['w'], mcal['h']), dcal=(round(dcal['x'], 1), dcal['w'], dcal['h']), mallx=round(mall['x'], 1), dallx=round(dall['x'], 1), dbg=dd['bg'], mbg=dm['bg']))
        okc = all(c.get('dx') is not None and abs(c['dx']) <= 0.5 and abs(c['dy']) <= 0.5 and c['svgDisp'] == 'block' and c['pad'] == '0px' for c in v['cals'])
        check(okc, '%s v29: 캘린더 아이콘 3곳(상단 가족 · 엄마 · 아빠) SVG가 버튼 정중앙에 (dx·dy ≤ 0.5px · display block · padding 0)' % tag, v['cals'])
        check(all(u == 'none' for u in v['usel']), '%s v29: 미션 행·버튼·액션 버튼 user-select:none (길게 눌러도 복사/정의 안 뜸)' % tag, v['usel'])
        # >4 미션일 때 카드 안 스크롤 동작 (DOM 에 5번째 줄 임시 추가)
        sc5 = page.evaluate("() => { const rl = document.querySelector('.kidcol[data-kid=\"k1\"] .rlist'); const first = rl.querySelector('.rt'); const c = first.cloneNode(true); c.setAttribute('data-rid', 'tmp5'); rl.appendChild(c); rl.scrollTop = 999; const r = { scrollH: rl.scrollHeight, clientH: rl.clientHeight, top: rl.scrollTop }; c.parentNode.removeChild(c); rl.scrollTop = 0; return r; }")
        check(sc5['scrollH'] > sc5['clientH'] and sc5['top'] > 0, '%s v29: 미션이 5개 이상이면 카드 안에서 부드럽게 스크롤 (scrollTop > 0)' % tag, sc5)
        # 아빠 달력 → [아빠]만 체크
        page.locator('#openDadCalBtn').click(); page.wait_for_timeout(350)
        fcal = page.evaluate("() => { const m = document.querySelector('#familyCalendarModal'); const on = Array.from(document.querySelectorAll('#fcalChips .fcal-chip.on')).map(b => b.dataset.fcalCat); const off = Array.from(document.querySelectorAll('#fcalChips .fcal-chip:not(.on)')).map(b => b.dataset.fcalCat); const rows = Array.from(document.querySelectorAll('#fcalDetail .fcal-row')).map(r => r.dataset.fcalRowcat); const txt = document.querySelector('#fcalDetail').innerText; return { open: m && !m.hidden, on: on, off: off, rows: rows, txt: txt.replace(/\\s+/g, ' ').slice(0, 160) }; }")
        check(fcal['open'] and fcal['on'] == ['dad'] and len(fcal['off']) == 4 and all(r == 'dad' for r in fcal['rows']) and len(fcal['rows']) == 2 and '출근' in fcal['txt'] and '귀가' in fcal['txt'],
              '%s v29: 아빠 달력 아이콘(#openDadCalBtn) → 월간 캘린더가 [아빠]만 체크된 상태로 열림 (다른 4개 해제 · 점·일정 모두 아빠만)' % tag, fcal)
        page.keyboard.press('Escape'); page.wait_for_timeout(200)
        # 아빠 전체 보기 모달
        page.locator('#dadPanel [data-dt-all]').click(); page.wait_for_timeout(350)
        dallm = page.evaluate("() => { const m = document.querySelector('#dadChecklistModal'); if (!m) return null; const rows = Array.from(m.querySelectorAll('.ml-row')).map(r => r.innerText.replace(/\\s+/g, ' ').trim()); const head = m.querySelector('.dadlist-head'); return { open: !m.hidden, rows: rows, txt: m.innerText.replace(/\\s+/g, ' ').trim(), bg: head ? getComputedStyle(head).backgroundColor : '', kids: m.className.indexOf('kids-mode') >= 0, addDisp: getComputedStyle(m.querySelector('.ml-add')).display, sum: (document.querySelector('#dadListSum') || {}).innerText }; }")
        check(dallm and dallm['open'] and len(dallm['rows']) == 2 and any('출근' in r and '07:40' in r for r in dallm['rows']) and any('귀가' in r and '18:30' in r for r in dallm['rows'])
              and '아빠 일정' in dallm['txt'] and '등원 준비' not in dallm['txt'] and '첫째' not in dallm['txt'] and '엄마' not in dallm['txt'].replace('아빠 일정', '') and dallm['kids'] and dallm['addDisp'] == 'none' and dallm['bg'] == 'rgb(223, 236, 255)',
              '%s v29: 아빠 [전체 보기] → 아빠 일정 전용 모달 (아빠 항목만 2개 · 파란 헤더 #DFECFF · 아이 모드에서 편집 숨김)' % tag, dallm)
        if file == 'ipad.html':
            page.screenshot(path=os.path.join(OUT, 'v29_ipad_dad_all_modal.png'))
        page.locator('#dadListClose').click(); page.wait_for_timeout(200)
        check(not visible(page, '#dadChecklistModal'), '%s v29: 아빠 일정 전체 보기 모달 닫기' % tag)
        # 제목·시간 글씨 클릭 → v31: 시작/완료는 실행되지 않고 미션 상세 팝업만 열림 (버튼만 동작)
        before = page.evaluate("() => JSON.stringify({ r: JSON.parse(localStorage.getItem('fd_state_v1') || '{}').running || {}, p: (JSON.parse(localStorage.getItem('fd_state_v1') || '{}').kids || [{}])[0].points })")
        page.locator('.kidcol[data-kid="k1"] .rt[data-rid="k1r1"] .rt-title').click(); page.wait_for_timeout(250)
        mmOpen1 = page.evaluate("() => !document.querySelector('#missionModal').hidden")
        page.keyboard.press('Escape'); page.wait_for_timeout(150)
        page.locator('.kidcol[data-kid="k1"] .rt[data-rid="k1r1"] .rt-time').click(); page.wait_for_timeout(250)
        mmOpen2 = page.evaluate("() => !document.querySelector('#missionModal').hidden")
        page.keyboard.press('Escape'); page.wait_for_timeout(150)
        after = page.evaluate("() => JSON.stringify({ r: JSON.parse(localStorage.getItem('fd_state_v1') || '{}').running || {}, p: (JSON.parse(localStorage.getItem('fd_state_v1') || '{}').kids || [{}])[0].points })")
        check(before == after and mmOpen1 and mmOpen2 and page.evaluate("() => document.querySelector('#missionModal').hidden"), '%s v29·v31: 제목·시간 글씨는 시작/완료를 실행하지 않고 미션 상세 팝업만 연다 (점·상태 변화 0)' % tag, (before, after, mmOpen1, mmOpen2))
        if file == 'ipad.html':
            page.screenshot(path=os.path.join(OUT, 'v29_ipad_kid_mode_678.png'))
            check(True, '스크린샷 v29_ipad_kid_mode_678.png 저장 (1024×678 · 아이 모드 · 슬림 미션 · 21px 헤더 · 포인트 알약)')
        # 아이 모드: 활동 버튼 이름 편집 UI 없음 (부모 설정 숨김)
        check(not visible(page, '#btnSettings') and page.locator('#settingsBody [data-act-label]').count() == 0, '%s v29: 아이 모드 — 활동 버튼 이름 편집 UI 숨김 (부모 설정 열 수 없음)' % tag)
        # 입력칸은 선택 가능 (복사/붙여넣기)
        page.click('#btnMomMode'); page.wait_for_timeout(300)
        page.click('#calloutBar'); page.wait_for_timeout(250)
        insel = page.evaluate("() => { const i = document.querySelector('#cheerInput'); const c = getComputedStyle(i); return { tag: i ? i.tagName : null, us: c.userSelect || c.webkitUserSelect, modal: !document.querySelector('#cheerModal').hidden }; }")
        check(insel['tag'] == 'TEXTAREA' and insel['us'] == 'text' and insel['modal'], '%s v29: 입력칸(textarea)은 user-select:text 유지 (입력·선택 가능)' % tag, insel)
        page.keyboard.press('Escape'); page.wait_for_timeout(150)
        # 엄마 모드: 아빠 밴드에 편집까지 (엄마 밴드와 같은 순서)
        momBand = page.evaluate("() => { const h = document.querySelector('#dadPanel .dt-head'); const vis = Array.from(h.children).filter(c => getComputedStyle(c).display !== 'none').map(c => ({ cls: c.className.split(' ')[0], txt: (c.innerText || '').trim(), w: Math.round(c.getBoundingClientRect().width), h: Math.round(c.getBoundingClientRect().height), x: Math.round(c.getBoundingClientRect().x) })); const mh = document.querySelector('#momTodayPanel .mt-head'); const mv = Array.from(mh.children).filter(c => getComputedStyle(c).display !== 'none').map(c => ({ cls: c.className.split(' ')[0], w: Math.round(c.getBoundingClientRect().width), h: Math.round(c.getBoundingClientRect().height), x: Math.round(c.getBoundingClientRect().x) })); return { dad: vis, mom: mv }; }")
        dcl = [c['cls'] for c in momBand['dad']]; mcl = [c['cls'] for c in momBand['mom']]
        check(dcl == ['dt-title', 'dt-cal', 'dt-sum', 'dt-add', 'dt-all'] and mcl == ['mt-title', 'mt-cal', 'mt-sum', 'mt-add', 'mt-all'] and abs(momBand['dad'][3]['h'] - momBand['mom'][3]['h']) <= 0.5 and abs(momBand['dad'][4]['x'] - momBand['mom'][4]['x']) <= 1 and abs(momBand['dad'][3]['h'] - 21) <= 1,
              '%s v29: 엄마 모드 아빠 밴드 = [아빠][달력][2개][편집][전체 보기] — 엄마 밴드와 같은 순서·버튼 높이·전체 보기 자리' % tag, momBand)
        # 엄마 모드: 활동 버튼 이름 변경 (부모 설정 > 아이 탭)
        page.click('#btnSettings'); page.wait_for_timeout(450)
        lab0 = page.evaluate("() => ({ open: !document.querySelector('#settingsModal').hidden, n: document.querySelectorAll('#settingsBody [data-act-label]').length, vals: Array.from(document.querySelectorAll('#settingsBody [data-act-label]')).map(i => i.dataset.actLabel + '=' + i.value) })")
        check(lab0['open'] and lab0['n'] == 6 and lab0['vals'] == ['ko=한글책', 'en=영어책', 'ar=AR', 'calc=1프로연산', 'video=영어영상', 'todo=토도원'], '%s v29: 부모 설정 > 아이 탭에 활동 버튼 이름 6개 입력칸 (기본값 한글책·영어책·AR·1프로연산·영어영상·토도원)' % tag, lab0)
        page.locator('#settingsBody [data-act-label="ar"]').fill('영어낭독'); page.wait_for_timeout(300)
        lab1 = page.evaluate("() => ({ title: document.querySelector('.kidcol[data-kid=\"k1\"] .act-ar .act-title').innerText.trim(), st: JSON.parse(localStorage.getItem('fd_state_v1')).kids[0].actLabels })")
        check(lab1['title'] == '영어낭독' and lab1['st'] and lab1['st'].get('ar') == '영어낭독', '%s v29: 활동 버튼 이름 변경(AR → 영어낭독) → 보드 버튼·kid.actLabels 저장' % tag, lab1)
        if file == 'ipad.html':
            page.screenshot(path=os.path.join(OUT, 'v29_ipad_act_labels_settings.png'))
        page.locator('#settingsBody [data-act-label-reset]').click(); page.wait_for_timeout(300)
        lab2 = page.evaluate("() => ({ title: document.querySelector('.kidcol[data-kid=\"k1\"] .act-ar .act-title').innerText.trim(), st: JSON.parse(localStorage.getItem('fd_state_v1')).kids[0].actLabels })")
        check(lab2['title'] == 'AR' and (not lab2['st'] or len(lab2['st']) == 0), '%s v29: [기본 이름으로] → AR 복원 · actLabels 비움' % tag, lab2)
        page.keyboard.press('Escape'); page.wait_for_timeout(150)
        # 엄마 모드: 완료 미션 [↩ 취소] 68×34 + v32 CLEAR 배지(첫째 핑크 · disabled)
        r0 = page.locator('.kidcol[data-kid="k1"] .rt').nth(0)
        r0.locator('.rt-act').click(); page.wait_for_timeout(150)
        r0.locator('.rt-act').click(); page.wait_for_timeout(300)
        dninfo = page.evaluate("() => { const li = document.querySelector('.kidcol[data-kid=\"k1\"] .rt.done'); const u = li.querySelector('.rt-undo'); const d = li.querySelector('.rt-act'); const rb = u.getBoundingClientRect(), db = d.getBoundingClientRect(); const uc = getComputedStyle(u), dc = getComputedStyle(d); return { undoDisp: uc.display, undoW: Math.round(rb.width), undoH: Math.round(rb.height), undoFS: parseFloat(uc.fontSize), clearTxt: d.innerText.replace(/\\s+/g, ' ').trim(), clearBg: dc.backgroundColor, clearBd: dc.borderTopColor, clearCls: d.className, clearDis: d.disabled, gap: Math.round(db.left - rb.right), oldBtns: li.querySelectorAll('.rt-start,.rt-done').length }; }")
        check(dninfo['undoDisp'] != 'none' and 66 <= dninfo['undoW'] <= 74 and 34 <= dninfo['undoH'] <= 36 and dninfo['undoFS'] == 13 and dninfo['clearTxt'] == 'CLEAR' and dninfo['clearBg'] == 'rgb(242, 184, 166)' and dninfo['clearCls'] == 'rt-act rt-clear' and dninfo['clearDis'] is True and 6 <= dninfo['gap'] <= 8 and dninfo['oldBtns'] == 0,
              '%s v32: 엄마 모드 완료 미션 → [↩ 취소] 68×34 · CLEAR 배지(첫째 핑크 #F2B8A6 · disabled) · 간격 7px' % tag, dninfo)
        if file == 'ipad.html':
            page.wait_for_timeout(3200)   # 완료 토스트가 사라진 뒤 ↩ 취소·✓ 완료 가 잘 보이게
            page.screenshot(path=os.path.join(OUT, 'v29_ipad_done_undo_mom.png'))
            check(True, '스크린샷 v29_ipad_done_undo_mom.png 저장 (1024×678 · 엄마 모드 · ↩ 취소 · ✓ 완료)')
        ctx.close()
    # 엄마 모드 3컬럼 스크린샷
    ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 15, 29, 0), 'ipad.html', mode='mom', device_scale_factor=2)
    page.screenshot(path=os.path.join(OUT, 'v29_ipad_3col_678.png'))
    check(True, '스크린샷 v29_ipad_3col_678.png 저장 (1024×678 · 엄마 모드 3컬럼)')
    ctx.close()
    # 폰 390
    ctx, page = new_page(browser, 390, 844, datetime.datetime(2026, 12, 22, 15, 29, 0), 'index.html', mode='kids', device_scale_factor=2, is_mobile=True, has_touch=True)
    ph = page.evaluate("() => { const d = document.documentElement; const ac = document.querySelector('.kidcol[data-kid=\"k1\"] .rt-act').getBoundingClientRect(); const rl = document.querySelector('.kidcol[data-kid=\"k1\"] .rlist'); const kp = document.querySelector('.kidcol[data-kid=\"k1\"] .kpoints'); const hb = document.querySelector('#headerModeBadge').getBoundingClientRect(); const mn = document.querySelector('#clockDate').getBoundingClientRect(); const ds = document.querySelector('#dateStrip').getBoundingClientRect(); const row = document.querySelector('.kidcol[data-kid=\"k1\"] .rt'); return { docW: d.scrollWidth, sh: Math.round(ac.height), sw: Math.round(ac.width), rlOverflow: getComputedStyle(rl).overflowY, kpFS: parseFloat(getComputedStyle(kp).fontSize), lastR: Math.round(kp.getBoundingClientRect().right), cardR: Math.round(document.querySelector('.kidcol[data-kid=\"k1\"]').getBoundingClientRect().right), kidKm: document.querySelectorAll('.kidcol .kmode,.kidcol [data-kmode]').length, hbTxt: document.querySelector('#headerModeBadge').textContent, hbGap: +(hb.left - mn.right).toFixed(2), hbDy: +Math.abs((hb.top + hb.bottom) / 2 - (mn.top + mn.bottom) / 2).toFixed(2), hbInside: hb.right <= ds.right + 1 && hb.left >= mn.right - 0.5, rowR: Math.round(row.getBoundingClientRect().right), actR: Math.round(ac.right) }; }")
    check(ph['docW'] == 390 and 34 <= ph['sh'] <= 36 and 78 <= ph['sw'] <= 82 and ph['actR'] <= ph['rowR'] + 1 and ph['kpFS'] == 21 and ph['lastR'] <= ph['cardR'] + 1 and ph['kidKm'] == 0 and ph['hbTxt'] == '평일' and ph['hbGap'] >= 3 and ph['hbDy'] <= 1.0 and ph['hbInside'], '폰 390 v32: 가로 넘침 0 · 단일 START 80×34 (행 안) · 헤더 21px 한 줄 · 모드 배지는 상단 날짜 옆 [평일]', ph)
    page.screenshot(path=os.path.join(OUT, 'v29_phone_390.png'))
    check(True, '스크린샷 v29_phone_390.png 저장')
    ctx.close()

    # ================================================================ 14) V1.5.9 (sw v30) — 모드 배지(평일/주말/휴일/방학) 상단 날짜 옆 1곳으로 이동
    print('\n=== 14) V1.5.9 (sw v30): 평일/주말/휴일/방학 배지 — 아이 카드 헤더에서 제거 · 2026년 12월 옆 1곳 ===')
    check("const VERSION = 'v37'" in sw_txt, 'sw.js VERSION v33')
    for fname2, src2, body2 in (('app.js', src_app, src_body), ('ipad.app.js', src_ipad, src_ibody)):
        kid_fn2 = src2[src2.index('function kidCardHTML'):src2.index('function renderBoard')]
        check('kmode' not in kid_fn2 and 'data-kmode' not in kid_fn2 and 'resolveMode' not in kid_fn2,
              '%s v30: kidCardHTML 헤더에서 모드 배지(kmode)·resolveMode 제거' % fname2)
        check('id="headerModeBadge"' in body2 and 'id="clockDate"' in body2 and body2.index('id="clockDate"') < body2.index('id="headerModeBadge"') < body2.index('class="mc-cells"'),
              '%s v30: body — 상단 날짜(#clockDate) 바로 옆 모드 배지(#headerModeBadge) 1곳 (날짜 3칸 위)' % fname2)
        check('paintHeaderMode' in src2 and "APP_VERSION = '1.5.16" in src2, '%s v30: paintHeaderMode + APP_VERSION 1.5.13' % fname2)
    V30_JS = r"""() => {
      const q = (s, r) => (r || document).querySelector(s);
      const qa = (s, r) => Array.from((r || document).querySelectorAll(s));
      const R = e => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, r: b.right, b: b.bottom, cy: b.y + b.height / 2 }; };
      const m = R(q('#clockDate')), bd = R(q('#headerModeBadge')), wd = R(q('#headerWeekday')), wr = R(q('#headerWkBadge')), st = R(q('#dateStrip')), cells = R(q('.mc-cells')), hb = q('#headerModeBadge');
      const cols = ['k1', 'k2'].map(id => { const col = q('.kidcol[data-kid="' + id + '"]'); const h = q('.khead', col); const kh = R(h); return { kid: id, txt: h.innerText.replace(/\s+/g, ' ').trim(), kmode: qa('.kmode,[data-kmode]', col).length, khH: kh.h, kpoints: q('.kpoints', col).innerText.replace(/\s+/g, ' ').trim() }; });
      return { docH: document.documentElement.scrollHeight, docW: document.documentElement.scrollWidth,
        badgeN: qa('#headerModeBadge').length, allBadges: qa('.hd-date .mode-badge').length,
        text: hb.textContent, cls: hb.className, title: hb.title, fs: parseFloat(getComputedStyle(hb).fontSize), fw: getComputedStyle(hb).fontWeight,
        month: m, badge: bd, strip: st, cells: cells, gap: +(wr.x - m.r).toFixed(2), bgap: +(bd.x - wd.r).toFixed(2), dy: +Math.abs(bd.cy - wd.cy).toFixed(2), wdTxt: q('#headerWeekday').textContent,
        inside: wr.x >= m.r - 0.5 && wr.r <= st.r + 1 && wr.b <= cells.y + 1 && wr.x >= st.x - 1 && wr.y >= st.y - 1,
        monthTxt: q('#clockDate').textContent, kids: cols,
        usel: getComputedStyle(hb).userSelect || getComputedStyle(hb).webkitUserSelect,
        topbarH: R(q('.topbar')).h, noClipped: hb.scrollWidth <= hb.clientWidth + 1 && hb.scrollHeight <= hb.clientHeight + 1 };
    }"""
    for file in ['index.html', 'ipad.html']:
        tag = 'index' if file == 'index.html' else 'ipad'
        ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 15, 29, 0), file, mode='kids', device_scale_factor=2)
        v3 = page.evaluate(V30_JS)
        check(v3['docH'] == 678 and v3['docW'] == 1024, '%s v30 1024×678: docH=678 · docW=1024 (헤더 높이 늘지 않음 · 스크롤 0)' % tag, (v3['docH'], v3['docW'], round(v3['topbarH'], 1)))
        check(v3['badgeN'] == 1 and v3['allBadges'] == 1 and v3['text'] == '평일' and v3['wdTxt'] == '화' and v3['monthTxt'] == '2026년 12월 22일' and v3['inside'] and 4 <= v3['gap'] <= 16 and 4 <= v3['bgap'] <= 16 and v3['dy'] <= 1.0,
              '%s v30·v33: 모드 배지 [평일] 1곳이 날짜 오른쪽 [화 | 평일] 배지 안 (날짜↔배지 %.1fpx · 요일↔모드 %.1fpx) · 세로 정중앙(%.2fpx) · 날짜 블록 안' % (tag, v3['gap'], v3['bgap'], v3['dy']),
              (v3['text'], round(v3['gap'], 1), round(v3['bgap'], 1), v3['badge'], v3['month']))
        check(v3['fs'] >= 11 and int(v3['fw']) >= 800 and v3['usel'] == 'none' and v3['noClipped'], '%s v30: 배지 또렷한 굵은 글씨(%.1fpx w%s) · user-select none(길게 눌러도 복사/정의 없음)' % (tag, v3['fs'], v3['fw']), (v3['fs'], v3['fw'], v3['usel']))
        check(all(k['kmode'] == 0 and '평일' not in k['txt'] and '주말' not in k['txt'] and '방학' not in k['txt'] and '휴일' not in k['txt'] and k['kpoints'].endswith('P') and k['khH'] <= 36 for k in v3['kids']),
              '%s v30: 아이 카드 헤더(하율·찬율)에서 모드 배지 제거 — [얼굴] 이름 … ⭐ P 만 · 헤더 36px' % tag, v3['kids'])
        if file == 'ipad.html':
            page.screenshot(path=os.path.join(OUT, 'v30_ipad_kid_mode_678.png'))
            check(True, '스크린샷 v30_ipad_kid_mode_678.png 저장 (1024×678 · ipad · 아이 모드 · 상단 2026년 12월 옆 [평일])')
        # 방학 기간 → 상단 배지 자동 '방학' (b-vac)
        page.evaluate("""() => { const st = JSON.parse(localStorage.getItem('fd_state_v1')); st.family.vacationRanges = [{ id: 'vr-30', start: '2026-12-22', end: '2026-12-31', label: '겨울방학' }]; st.family.vacationRangesU = Date.now(); localStorage.setItem('fd_state_v1', JSON.stringify(st)); }""")
        page.reload(wait_until='networkidle'); page.wait_for_timeout(600)
        vv = page.evaluate("() => ({ t: document.querySelector('#headerModeBadge').textContent, cls: document.querySelector('#headerModeBadge').className, title: document.querySelector('#headerModeBadge').title, sup: document.querySelector('#suppliesPanel [data-mode-badge]').textContent, kidMode: document.querySelectorAll('.kidcol .kmode,.kidcol [data-kmode]').length })")
        check(vv['t'] == '방학' and 'b-vac' in vv['cls'] and vv['sup'] == '방학' and vv['kidMode'] == 0 and '겨울방학' in vv['title'], '%s v30: 방학 기간 → 상단 배지 자동 방학(b-vac) · 복장&준비물 배지와 같은 값 · 아이 카드 배지 0' % tag, vv)
        ctx.close()
    # 공휴일(12/25 성탄절) → 상단 배지 '휴일' (b-hol)
    ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 25, 10, 0, 0), 'index.html', mode='kids', device_scale_factor=2)
    vh = page.evaluate("() => { const q = s => document.querySelector(s); const b = q('#headerModeBadge').getBoundingClientRect(), m = q('#clockDate').getBoundingClientRect(); return { t: q('#headerModeBadge').textContent, cls: q('#headerModeBadge').className, title: q('#headerModeBadge').title, ds: q('#dateStrip').getAttribute('aria-label'), beside: b.left >= m.right - 1, dy: Math.abs((b.top + b.bottom) / 2 - (m.top + m.bottom) / 2), n: document.querySelectorAll('.kidcol .kmode,.kidcol [data-kmode]').length }; }")
    check(vh['t'] == '휴일' and 'b-hol' in vh['cls'] and '성탄절' in vh['title'] and '12월 25일' in vh['ds'] and vh['beside'] and vh['dy'] <= 1.0 and vh['n'] == 0, 'index v30: 공휴일(12/25 성탄절) → 상단 배지 자동 휴일(b-hol · title 성탄절) · 날짜 옆 유지', (vh['t'], vh['cls'], vh['title']))
    ctx.close()
    # 토요일 → 상단 배지 '주말'
    ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 19, 10, 0, 0), 'index.html', mode='kids', device_scale_factor=2)
    vw = page.evaluate("() => ({ t: document.querySelector('#headerModeBadge').textContent, cls: document.querySelector('#headerModeBadge').className, ds: document.querySelector('#dateStrip').getAttribute('aria-label'), n: document.querySelectorAll('.kidcol .kmode,.kidcol [data-kmode]').length })")
    check(vw['t'] == '주말' and 'b-' not in vw['cls'] and '12월 19일' in vw['ds'] and vw['n'] == 0, 'index v30: 토요일 → 상단 배지 자동 주말', vw)
    ctx.close()
    # 폰 390 — 상단 헤더에 배지가 들어가도 가로 넘침 0
    for file in ['index.html', 'ipad.html']:
        tag = 'index' if file == 'index.html' else 'ipad'
        ctx, page = new_page(browser, 390, 844, datetime.datetime(2026, 12, 22, 15, 29, 0), file, mode='kids', device_scale_factor=2, is_mobile=True, has_touch=True)
        vp = page.evaluate(V30_JS)
        check(vp['docW'] == 390 and vp['badgeN'] == 1 and vp['text'] == '평일' and vp['wdTxt'] == '화' and vp['inside'] and vp['gap'] >= 3 and vp['dy'] <= 1.0 and all(k['kmode'] == 0 and '평일' not in k['txt'] for k in vp['kids']),
              '%s 폰 390 v30·v33: 날짜 옆 [화 | 평일] 배지 한 줄 · 가로 넘침 0 · 세로 정중앙(%.2fpx) · 아이 카드 배지 0' % (tag, vp['dy']),
              (round(vp['gap'], 2), vp['badge'], vp['strip'], vp['docW']))
        ctx.close()

    # ================================================================ 15) V1.5.10 (sw v31) — 미션 시간 옆 작은 동그라미(카테고리 점) 삭제
    print('\n=== 15) V1.5.10 (sw v31): 오늘의 미션 시간 옆 작은 동그라미 삭제 — [시간] [제목]만 · 엄마·아빠 점 유지 ===')
    check("const VERSION = 'v37'" in sw_txt, 'sw.js VERSION v33')
    for fname3, html3 in (('index.html', index_html), ('ipad.html', ipad_html)):
        check('<i class="rt-cat"' not in html3 and '.rt-cat {' not in html3 and '.rt-cat{' not in html3,
              '%s v31: 미션 행 카테고리 점(rt-cat) 마크업·CSS 규칙 삭제' % fname3)
    for fname3, src3 in (('app.js', src_app), ('ipad.app.js', src_ipad)):
        check('class="rt-cat"' not in src3 and "APP_VERSION = '1.5.16" in src3,
              '%s v31: routRowHTML 에서 rt-cat 제거 · APP_VERSION 1.5.13' % fname3)
    for tag3, css3 in (('index', open(os.path.join(ROOT, 'src', 'style.css'), encoding='utf-8').read()), ('ipad', open(os.path.join(ROOT, 'src', 'ipad.style.css'), encoding='utf-8').read())):
        check('.rt-cat' not in css3 and 'padding-left: 7px' in css3 and 'V1.5.10 (sw v31)' in css3,
              '%s CSS v31: .rt-cat 규칙 삭제 · rt-title padding-left 7px 로 시간↔제목 간격 유지' % tag3)
    V31_INJECT = """([title, note]) => {
      const st = JSON.parse(localStorage.getItem('fd_state_v1'));
      const k = st.kids[0];
      let found = 0;
      ['mon','tue','wed','thu','fri','sat','sun'].forEach(d => {
        (k.plan.days[d] || []).forEach(it => { if (it.id === 'k1r1') { it.title = title; it.note = note; found++; } });
      });
      ['morning','evening','vacation'].forEach(sec => {
        (k.plan[sec] || []).forEach(it => { if (it.id === 'k1r1') { it.title = title; it.note = note; found++; } });
      });
      localStorage.setItem('fd_state_v1', JSON.stringify(st));
      return found;
    }"""
    LONG31 = '스쿨버스타러 아파트 정문 앞 횡단보도까지 안전하게 걸어가기'
    NOTE31 = '물병 챙기고 엘리베이터에서 내려 정문 쪽으로 천천히 걸어요'
    V31_JS = r"""() => {
      const qa = (s, r) => Array.from((r || document).querySelectorAll(s));
      const R = e => e.getBoundingClientRect();
      const rows = qa('.kidcol .krout-sec .rt').map(r => {
        const tm = r.querySelector('.rt-time'), ti = r.querySelector('.rt-title');
        const tb = R(tm), ib = R(ti);
        return { time: tm.textContent, title: ti.innerText.trim(), catN: qa('i', ti).length,
          gap: +(ib.left - tb.right).toFixed(2), padL: parseFloat(getComputedStyle(ti).paddingLeft) || 0,
          trunc: ti.scrollWidth > ti.clientWidth + 1, sameRow: Math.abs((ib.top + ib.bottom) / 2 - (tb.top + tb.bottom) / 2) <= 2,
          leadText: ti.firstChild ? ti.firstChild.nodeType : -1 };
      });
      return { docH: document.documentElement.scrollHeight, docW: document.documentElement.scrollWidth, anyCat: qa('.rt-cat').length, rows,
        momCats: qa('#momTodayPanel .mt-cat').length, dadCats: qa('#dadPanel .mt-cat').length };
    }"""
    for file3 in ['index.html', 'ipad.html']:
        tag3 = 'index' if file3 == 'index.html' else 'ipad'
        ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 15, 29, 0), file3, mode='kids', device_scale_factor=2)
        v4 = page.evaluate(V31_JS)
        check(v4['docH'] == 678 and v4['docW'] == 1024, '%s v31 1024×678: docH=678 · docW=1024 (레이아웃 그대로)' % tag3, (v4['docH'], v4['docW']))
        check(v4['anyCat'] == 0 and len(v4['rows']) == 8 and all(r['catN'] == 0 and not r['trunc'] and r['sameRow'] and r['leadText'] == 3 and r['padL'] >= 6 and r['gap'] >= 0 for r in v4['rows']),
              '%s v31: 아이들 오늘의 미션 8행 — 시간 옆 동그라미 0 · 제목 텍스트가 바로 시작 · 간격 %.0fpx · 말줄임 0 · 한 줄' % (tag3, min(r['padL'] for r in v4['rows'])),
              [(r['time'], r['title'], r['catN'], r['padL'], r['trunc']) for r in v4['rows'][:4]])
        check(v4['momCats'] > 0 and v4['dadCats'] > 0, '%s v31: 엄마·아빠 일정 점(mt-cat)은 그대로 유지 (요청 범위 밖 미변경)' % tag3, (v4['momCats'], v4['dadCats']))
        if file3 == 'ipad.html':
            page.screenshot(path=os.path.join(OUT, 'v31_ipad_kid_mode_678.png'))
            check(True, '스크린샷 v31_ipad_kid_mode_678.png 저장 (1024×678 · ipad · 아이 모드 · 미션 시간 옆 동그라미 없음)')
        # ---- v31: 긴 미션 제목 탭 → 미션 상세 팝업 ----
        found31 = page.evaluate(V31_INJECT, [LONG31, NOTE31])
        page.reload(wait_until='networkidle'); page.wait_for_timeout(600)
        rowS = '.kidcol[data-kid="k1"] .rt[data-rid="k1r1"]'
        row31 = page.evaluate("(s) => { const r = document.querySelector(s), t = r.querySelector('.rt-title'), h = r.querySelector('.rt-head'); return { title: t.innerText.trim(), trunc: t.scrollWidth > t.clientWidth + 1, role: h.getAttribute('role'), tab: h.getAttribute('tabindex'), aria: h.getAttribute('aria-label'), cursor: getComputedStyle(h).cursor, mh: Math.round(h.getBoundingClientRect().height) }; }", rowS)
        check(found31 >= 1 and row31['title'] == LONG31 and row31['trunc'] and row31['role'] == 'button' and row31['tab'] == '0' and '전체 내용 보기' in row31['aria'] and row31['cursor'] == 'pointer' and row31['mh'] >= 36,
              '%s v31: 긴 미션 제목은 기본 화면에서 말줄임 · 시간·제목 영역은 넉넉한 높이(%.0fpx)의 탭 가능한 버튼(cursor pointer)' % (tag3, row31['mh']), row31)
        # ---- v32: 단일 진행 버튼 3단계 (START → 아이콘 → CLEAR) + 팝업 분리 ----
        def _btn_state(pg, sel):
            return pg.evaluate("(s) => { const li = document.querySelector(s); const b = li.querySelector('.rt-act'); return { hidden: document.querySelector('#missionModal').hidden, cls: li.className, bcls: b.className, act: b.getAttribute('data-act'), txt: b.innerText.replace(/\\s+/g, ' ').trim(), dis: b.disabled, run: !!JSON.parse(localStorage.getItem('fd_state_v1')).running.k1, done: li.classList.contains('done'), w: Math.round(b.getBoundingClientRect().width), h: Math.round(b.getBoundingClientRect().height), bg: getComputedStyle(b).backgroundColor, svgN: b.querySelectorAll('svg').length }; }", sel)
        st0 = _btn_state(page, rowS)
        check(st0['txt'] == 'START' and 'rt-todo' in st0['bcls'] and st0['act'] == 'start' and st0['dis'] is False and st0['svgN'] == 1,
              '%s v32: 대기 미션 단일 버튼 — START(rt-todo · data-act=start · play 아이콘 + 텍스트)' % tag3, st0)
        # 1) START 탭 → 진행 중(아이콘만) · 팝업 안 열림
        page.locator(rowS + ' .rt-act').click(); page.wait_for_timeout(350)
        st1 = _btn_state(page, rowS)
        check(st1['hidden'] and st1['run'] and st1['txt'] == '' and 'rt-run' in st1['bcls'] and st1['act'] == 'done' and st1['bg'] == 'rgb(30, 61, 46)' and 50 <= st1['w'] <= 62 and st1['h'] >= 34 and st1['svgN'] == 1,
              '%s v32: START 탭 → 진행 중 아이콘 버튼(글자 없이 체크 아이콘 1개 · 딥그린 #1E3D2E · data-act=done · %d×%d) · 팝업 안 열림 · 타이머 시작' % (tag3, st1['w'], st1['h']), st1)
        # 2) 진행 중 아이콘 탭 → 완료 CLEAR (첫째 핑크) · 팝업 안 열림
        page.locator(rowS + ' .rt-act').click(); page.wait_for_timeout(350)
        st2 = _btn_state(page, rowS)
        check(st2['hidden'] and st2['done'] and not st2['run'] and st2['txt'] == 'CLEAR' and 'rt-clear' in st2['bcls'] and st2['dis'] is True and st2['bg'] == 'rgb(242, 184, 166)',
              '%s v32: 진행 중 아이콘 탭 → CLEAR(첫째 핑크 #F2B8A6 · disabled 배지) · 완료 · 팝업 안 열림' % tag3, st2)
        # 3) 아이 모드: CLEAR 배지는 완료 상태 유지 — 눌러도 되돌아가지 않는다 (data-act 없음)
        page.evaluate("(s) => { const b = document.querySelector(s + ' .rt-act'); b.disabled = false; b.click(); }", rowS)
        page.wait_for_timeout(250)
        st2b = _btn_state(page, rowS)
        check(st2b['done'] is True and st2b['txt'] == 'CLEAR' and st2b['act'] is None, '%s v32: 아이 모드 완료는 CLEAR 배지 유지 — 탭해도 되돌아가지 않음 (되돌리기용 data-act 없음)' % tag3, st2b)
        # 4) 되돌리기는 엄마 모드 [↩ 취소] (기존 흐름 유지)
        page.click('#btnMomMode'); page.wait_for_timeout(300)
        undoD = page.evaluate("(s) => { const u = document.querySelector(s + ' .rt-undo'); return { disp: getComputedStyle(u).display, w: Math.round(u.getBoundingClientRect().width) }; }", rowS)
        check(undoD['disp'] != 'none' and undoD['w'] >= 60, '%s v32: 엄마 모드 완료 행 → [↩ 취소] 표시 (CLEAR 배지 옆)' % tag3, undoD)
        page.locator(rowS + ' .rt-undo').click(); page.wait_for_timeout(350)
        st3 = _btn_state(page, rowS)
        check(st3['done'] is False and st3['txt'] == 'START' and 'rt-todo' in st3['bcls'] and st3['dis'] is False, '%s v32: 엄마 모드 [↩ 취소] → 대기 START 복귀' % tag3, st3)
        page.click('#btnKidsMode'); page.wait_for_timeout(250)
        # 직전 [↩ 취소] 토스트를 치우고(화면 정중앙 팝업이 모달을 가리지 않게) 시간 영역 탭 → 팝업 (대기: [▶ START] [닫기])
        page.evaluate("() => { const t = document.querySelector('#toast'); if (t) { t.classList.remove('on'); t.style.display = 'none'; } }")
        page.locator(rowS + ' .rt-time').click(); page.wait_for_timeout(400)
        m31 = page.evaluate("""() => {
          const q = (s, r) => (r || document).querySelector(s);
          const m = q('#missionModal'), f = q('#missionFullTitle'), note = q('#missionNote');
          const cs = getComputedStyle(f);
          return { open: !m.hidden, who: q('.mission-who', m).innerText.replace(/\\s+/g, ' ').trim(), full: f.innerText, note: note ? note.innerText : null,
            trunc: f.scrollWidth > f.clientWidth + 1 || f.scrollHeight > f.clientHeight + 1, fs: parseFloat(cs.fontSize),
            us: cs.userSelect || cs.webkitUserSelect, wb: cs.wordBreak, ow: cs.overflowWrap, ws: cs.whiteSpace, to: cs.textOverflow,
            btns: Array.from(m.querySelectorAll('.mission-btns button')).map(x => x.innerText.replace(/\\s+/g, ' ').trim()),
            cardW: Math.round(m.querySelector('.mission-card').getBoundingClientRect().width), docW: document.documentElement.scrollWidth,
            titleTxt: q('#missionModalTitle').innerText.replace(/\\s+/g, ' ').trim(), status: q('.mission-status', m).innerText.trim() };
        }""")
        check(m31['open'] and '첫째' in m31['who'] and '07:30' in m31['who'] and m31['status'] == '미완료' and m31['full'] == LONG31 and not m31['trunc'] and m31['note'] == NOTE31 and m31['btns'] == ['START', '닫기'] and m31['fs'] >= 22 and m31['us'] == 'none' and m31['wb'] == 'break-word' and m31['ow'] == 'break-word' and m31['ws'] == 'normal' and m31['to'] == 'clip' and m31['docW'] == 1024 and m31['cardW'] <= 520,
              '%s v31·v32: 미션 시간·제목 탭 → 상세 팝업 — 아이 이름·07:30·미완료 · 33자 제목 말줄임 없이 전체(%.0fpx · 줄바꿈) · 메모 · 대기 버튼 [START][닫기] · user-select none' % (tag3, m31['fs']), m31)
        if file3 == 'ipad.html':
            page.screenshot(path=os.path.join(OUT, 'v31_ipad_mission_modal.png'))
            check(True, '스크린샷 v31_ipad_mission_modal.png 저장 (1024×678 · ipad · 긴 미션 제목 전체 팝업 · v32 버튼 START)')
        # 팝업에서 START → 팝업 닫힘 · 보드 타이머 시작 · 다시 열면 진행 중 (그만하기 · CLEAR)
        page.locator('#missionModal [data-mission-start]').click(); page.wait_for_timeout(450)
        st31a = page.evaluate("() => ({ hidden: document.querySelector('#missionModal').hidden, run: !!JSON.parse(localStorage.getItem('fd_state_v1')).running.k1 })")
        check(st31a['hidden'] and st31a['run'], '%s v32: 팝업 [START] → 팝업 닫힘 · 기존 타이머 시작' % tag3, st31a)
        page.locator(rowS + ' .rt-head').click(); page.wait_for_timeout(350)
        st31 = page.evaluate("() => ({ s: document.querySelector('#missionModal .mission-status').innerText.trim(), b: Array.from(document.querySelectorAll('#missionModal .mission-btns button')).map(x => x.innerText.replace(/\\s+/g, ' ').trim()) })")
        check(st31['s'] == '진행 중' and st31['b'] == ['그만하기', 'CLEAR', '닫기'], '%s v32: 진행 중인 미션 팝업 — 상태 진행 중 · 버튼 그만하기/✓ CLEAR/닫기' % tag3, st31)
        # 팝업에서 CLEAR → 팝업 닫힘 · 보드 완료 · 다시 열면 완료 상태 (CLEAR 배지 + 닫기)
        page.locator('#missionModal [data-mission-done]').click(); page.wait_for_timeout(450)
        st32a = page.evaluate("() => ({ hidden: document.querySelector('#missionModal').hidden, done: document.querySelector('.kidcol[data-kid=\"k1\"] .rt[data-rid=\"k1r1\"]').classList.contains('done'), run: !!JSON.parse(localStorage.getItem('fd_state_v1')).running.k1 })")
        check(st32a['hidden'] and st32a['done'] and not st32a['run'], '%s v32: 팝업 ✓ CLEAR → 팝업 닫힘 · 기존 완료 처리(보드 행 CLEAR · 타이머 종료)' % tag3, st32a)
        page.wait_for_timeout(2600)
        page.locator(rowS + ' .rt-head').click(); page.wait_for_timeout(350)
        st32 = page.evaluate("() => { const m = document.querySelector('#missionModal'); const bd = m.querySelector('.mission-clear-badge'); return { s: m.querySelector('.mission-status').innerText.trim(), b: Array.from(m.querySelectorAll('.mission-btns button')).map(x => x.innerText.replace(/\\s+/g, ' ').trim()), badge: bd ? bd.innerText.replace(/\\s+/g, ' ').trim() : null }; }")
        check(st32['s'] == '완료' and st32['b'] == ['닫기'] and st32['badge'] == 'CLEAR', '%s v32: 완료된 미션 팝업 — 상태 완료 · CLEAR 배지 · 아이 모드 버튼은 닫기만' % tag3, st32)
        page.locator('#missionModal [data-mission-close]').click(); page.wait_for_timeout(250)
        check(page.evaluate("() => document.querySelector('#missionModal').hidden"), '%s v31: 팝업 [닫기] 버튼으로 닫힘' % tag3)
        if file3 == 'index.html':
            # 엄마 모드: 완료 행 → 팝업에 CLEAR 배지 + [완료 취소] · 누르면 미완료 복귀
            page.click('#btnMomMode'); page.wait_for_timeout(350)
            page.locator(rowS + ' .rt-head').click(); page.wait_for_timeout(350)
            um = page.evaluate("() => { const m = document.querySelector('#missionModal'); const bd = m.querySelector('.mission-clear-badge'); return { open: !m.hidden, btns: Array.from(m.querySelectorAll('.mission-btns button')).map(x => x.innerText.replace(/\\s+/g, ' ').trim()), badge: bd ? bd.innerText.replace(/\\s+/g, ' ').trim() : null, s: m.querySelector('.mission-status').innerText.trim() }; }")
            check(um['open'] and um['s'] == '완료' and um['badge'] == 'CLEAR' and len(um['btns']) == 2 and '완료 취소' in um['btns'][0] and um['btns'][1] == '닫기',
                  'index v32: 엄마 모드 완료 행 → 팝업 CLEAR 배지 + [완료 취소] + [닫기] (기존 완료 취소 로직 연결)', um)
            page.locator('#missionModal [data-mission-undo]').click(); page.wait_for_timeout(400)
            um2 = page.evaluate("() => ({ hidden: document.querySelector('#missionModal').hidden, done: document.querySelector('.kidcol[data-kid=\"k1\"] .rt[data-rid=\"k1r1\"]').classList.contains('done') })")
            check(um2['hidden'] and not um2['done'], 'index v31: 팝업 [완료 취소] → 팝업 닫힘 · 기존 되돌리기 로직으로 미완료 복귀', um2)
            # 백드롭(바깥) 탭으로 닫기
            page.locator(rowS + ' .rt-head').click(); page.wait_for_timeout(350)
            page.mouse.click(6, 6); page.wait_for_timeout(300)
            check(page.evaluate("() => document.querySelector('#missionModal').hidden"), 'index v31: 백드롭(바깥) 탭으로 팝업 닫힘')
            # 헤더 ✕ 버튼
            page.locator(rowS + ' .rt-time').click(); page.wait_for_timeout(350)
            page.locator('#missionModalClose').click(); page.wait_for_timeout(250)
            check(page.evaluate("() => document.querySelector('#missionModal').hidden"), 'index v31: 헤더 ✕ 버튼으로 팝업 닫힘')
            # 키보드 Enter 로 열고 ESC 로 닫기
            page.locator(rowS + ' .rt-head').focus(); page.keyboard.press('Enter'); page.wait_for_timeout(300)
            kEnter = page.evaluate("() => !document.querySelector('#missionModal').hidden")
            page.keyboard.press('Escape'); page.wait_for_timeout(200)
            check(kEnter and page.evaluate("() => document.querySelector('#missionModal').hidden"), 'index v31: 키보드 Enter/ESC 로 팝업 열기·닫기')
            page.click('#btnKidsMode'); page.wait_for_timeout(250)
        ctx.close()
    # 폰 390 — 동그라미 없음 · 말줄임 0 · 가로 넘침 0
    for file3 in ['index.html', 'ipad.html']:
        tag3 = 'index' if file3 == 'index.html' else 'ipad'
        ctx, page = new_page(browser, 390, 844, datetime.datetime(2026, 12, 22, 15, 29, 0), file3, mode='kids', device_scale_factor=2, is_mobile=True, has_touch=True)
        v4p = page.evaluate(V31_JS)
        check(v4p['docW'] == 390 and v4p['anyCat'] == 0 and len(v4p['rows']) == 8 and all(r['catN'] == 0 and not r['trunc'] and r['padL'] >= 6 for r in v4p['rows']),
              '%s 폰 390 v31: 미션 8행 동그라미 0 · 말줄임 0 · 가로 넘침 0' % tag3, (v4p['docW'], [(r['title'], r['trunc']) for r in v4p['rows'][:4]]))
        # 폰 390 — 긴 미션 제목 탭 → 상세 팝업 (전체 제목 · 가로 넘침 0 · 큰 버튼)
        page.evaluate(V31_INJECT, [LONG31, NOTE31])
        page.reload(wait_until='networkidle'); page.wait_for_timeout(600)
        page.locator('.kidcol[data-kid="k1"] .rt[data-rid="k1r1"] .rt-title').click(); page.wait_for_timeout(400)
        v4m = page.evaluate("""() => { const m = document.querySelector('#missionModal'), f = document.querySelector('#missionFullTitle'); const cb = m.querySelector('.mission-card').getBoundingClientRect(); const btn = m.querySelector('.mission-btns button'); return { open: !m.hidden, full: f.innerText, trunc: f.scrollWidth > f.clientWidth + 1 || f.scrollHeight > f.clientHeight + 1, docW: document.documentElement.scrollWidth, docH: document.documentElement.scrollHeight, cardL: Math.round(cb.left), cardR: Math.round(cb.right), cardW: Math.round(cb.width), btnH: btn ? Math.round(btn.getBoundingClientRect().height) : 0, btns: Array.from(m.querySelectorAll('.mission-btns button')).map(x => x.innerText.replace(/\\s+/g, ' ').trim()) }; }""")
        check(v4m['open'] and v4m['full'] == LONG31 and not v4m['trunc'] and v4m['docW'] == 390 and v4m['cardL'] >= 0 and v4m['cardR'] <= 390 and v4m['btnH'] >= 46 and v4m['btns'] == ['START', '닫기'],
              '%s 폰 390 v32: 미션 탭 → 팝업 전체 제목 말줄임 0 · 가로 넘침 0 · 버튼 [START][닫기] 높이 %dpx' % (tag3, v4m['btnH']), v4m)
        page.locator('#missionModal [data-mission-close]').click(); page.wait_for_timeout(250)
        check(page.evaluate("() => document.querySelector('#missionModal').hidden"), '%s 폰 390 v31: 팝업 닫기' % tag3)
        ctx.close()

    # ================================================================ 16) V1.5.11 (sw v32) — 단일 진행 버튼 START ▶ 아이콘 ▶ CLEAR
    print('\n=== 16) V1.5.11 (sw v32): 오늘의 미션 단일 버튼 START → 아이콘 → CLEAR · 긴 제목 공간 확보 · 첫째 핑크/둘째 민트 CLEAR ===')
    check("const VERSION = 'v37'" in sw_txt, 'sw.js VERSION v33')
    for fname4, src4 in (('app.js', src_app), ('ipad.app.js', src_ipad)):
        check("APP_VERSION = '1.5.16" in src4 and "step === 'clear'" in src4 and 'rt-act rt-' in src4 and 'HURRY3_LINES' in src4 and 'hurryDue' in src4 and 'sprintDue' in src4,
              '%s v32: 단일 진행 버튼(.rt-act) 3단계 상태 · 3분 남음 허리업(hurryDue/HURRY3_LINES) · APP_VERSION 1.5.13' % fname4)
    for fname4, html4 in (('index.html', index_html), ('ipad.html', ipad_html)):
        check('class="rt-act rt-todo"' in html4 and 'class="rt-start"' not in html4 and 'class="rt-done"' not in html4 and 'mission-clear-badge' in html4,
              '%s v32: 미션 행은 단일 버튼(.rt-act) 하나만 — 옛 rt-start/rt-done 마크업 0 · 팝업 CLEAR 배지' % fname4)
    for tag4, css4 in (('index', open(os.path.join(ROOT, 'src', 'style.css'), encoding='utf-8').read()), ('ipad', open(os.path.join(ROOT, 'src', 'ipad.style.css'), encoding='utf-8').read())):
        check('V1.5.11 (sw v32)' in css4 and '.rt-act' in css4 and '.rt-act.rt-run' in css4 and '.rt-act.rt-clear' in css4 and 'kc-peach .rt-act.rt-clear' in css4 and 'kc-mint .rt-act.rt-clear' in css4 and 'mission-clear-badge' in css4,
              '%s CSS v32: 단일 버튼 3단계 스타일 · CLEAR 첫째 핑크(#F2B8A6)/둘째 민트(#AED5C4) · 팝업 CLEAR 배지' % tag4)
    V32_JS = r"""() => {
      const q = (s, r) => (r || document).querySelector(s);
      const qa = (s, r) => Array.from((r || document).querySelectorAll(s));
      const R = e => e.getBoundingClientRect();
      return {
        docH: document.documentElement.scrollHeight, docW: document.documentElement.scrollWidth,
        rows: qa('.kidcol .krout-sec .rt').length, oldBtns: qa('.rt-start,.rt-done').length, anyCat: qa('.rt-cat').length,
        momCats: qa('#momTodayPanel .mt-cat').length, dadCats: qa('#dadPanel .mt-cat').length,
        kids: qa('.kidcol').map(col => {
          const row = q('.krout-sec .rt', col), t = q('.rt-title', row), a = q('.rt-act', row), h = q('.rt-head', row);
          return { kid: col.dataset.kid, titleW: Math.round(R(t).width), headW: Math.round(R(h).width), actW: Math.round(R(a).width), actH: Math.round(R(a).height),
            actTxt: a.innerText.replace(/\s+/g, ' ').trim(), actCls: a.className, actAct: a.getAttribute('data-act'), actDis: a.disabled,
            btns: qa('.rt-btns button', row).filter(x => R(x).width > 0 && getComputedStyle(x).display !== 'none').length,
            trunc: t.scrollWidth > t.clientWidth + 1, us: getComputedStyle(a).userSelect || getComputedStyle(a).webkitUserSelect };
        })
      };
    }"""
    V32_ROW_JS = r"""(sel) => {
      const R = e => e.getBoundingClientRect();
      const li = document.querySelector(sel), b = li.querySelector('.rt-act'), tm = li.querySelector('.rt-timer'), bar = li.querySelector('.rt-bar b');
      const cs = getComputedStyle(b);
      return { modalHidden: document.querySelector('#missionModal').hidden, cls: li.className, bcls: b.className, act: b.getAttribute('data-act'),
        txt: b.innerText.replace(/\s+/g, ' ').trim(), svgN: b.querySelectorAll('svg').length, dis: b.disabled, aria: b.getAttribute('aria-label'),
        w: Math.round(R(b).width), h: Math.round(R(b).height), bg: cs.backgroundColor, color: cs.color, bd: cs.borderTopColor,
        timerHidden: tm.hidden, timerTxt: tm.textContent, timerR: Math.round(R(tm).right), actL: Math.round(R(b).left),
        run: !!JSON.parse(localStorage.getItem('fd_state_v1')).running.k1, done: li.classList.contains('done'),
        docH: document.documentElement.scrollHeight, docW: document.documentElement.scrollWidth };
    }"""
    for file4 in ['index.html', 'ipad.html']:
        tag4 = 'index' if file4 == 'index.html' else 'ipad'
        ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 15, 29, 0), file4, mode='kids', device_scale_factor=2)
        v6 = page.evaluate(V32_JS)
        check(v6['docH'] == 678 and v6['docW'] == 1024 and v6['rows'] == 8 and v6['oldBtns'] == 0 and v6['anyCat'] == 0 and v6['momCats'] > 0 and v6['dadCats'] > 0,
              '%s v32 1024×678: 미션 8행 · 옛 시작/완료 버튼 0 · 카테고리 점 0(v31 유지) · 엄마/아빠 일정 점 유지 · docH=678' % tag4, (v6['docH'], v6['docW'], v6['rows'], v6['oldBtns']))
        okk = all(k['actTxt'] == 'START' and 'rt-todo' in k['actCls'] and k['actAct'] == 'start' and k['actDis'] is False and k['btns'] == 1 and k['actW'] == 80 and 34 <= k['actH'] <= 36 and not k['trunc'] and k['us'] == 'none' for k in v6['kids'])
        check(okk, '%s v32: 모든 미션 대기 상태 — 단일 버튼 START 80×34 (보이는 버튼 1개 · user-select none) · 기본 제목 말줄임 0' % tag4, v6['kids'])
        check(all(k['titleW'] >= 165 and k['headW'] >= 205 for k in v6['kids']),
              '%s v32: 버튼 1개로 늘어난 가로 폭이 제목에 — 제목 영역 %.0fpx (기존 [시작][완료] 143px 두던 때보다 +60px↑)' % (tag4, min(k['titleW'] for k in v6['kids'])), [k['titleW'] for k in v6['kids']])
        if file4 == 'ipad.html':
            page.screenshot(path=os.path.join(OUT, 'v32_ipad_kid_mode_678.png'))
            check(True, '스크린샷 v32_ipad_kid_mode_678.png 저장 (1024×678 · ipad · 아이 모드 · 기본 대기 상태 START 단일 버튼)')
        # ---- 3단계: START → 아이콘(진행 중) → CLEAR(완료) ----
        row1 = '.kidcol[data-kid="k1"] .rt[data-rid="k1r1"]'
        s0 = page.evaluate(V32_ROW_JS, row1)
        check(s0['txt'] == 'START' and 'rt-todo' in s0['bcls'] and s0['act'] == 'start' and s0['dis'] is False and s0['bg'] == 'rgb(255, 253, 247)' and s0['bd'] == 'rgb(30, 61, 46)' and '시작' in (s0['aria'] or ''),
              '%s v32 1단계(대기): 버튼 START · 흰 바탕 #FFFDF7 + 딥그린 #1E3D2E 2px 테두리 · data-act=start' % tag4, s0)
        page.locator(row1 + ' .rt-act').click(); page.wait_for_timeout(350)
        s1 = page.evaluate(V32_ROW_JS, row1)
        check(s1['modalHidden'] and s1['run'] and s1['txt'] == '' and s1['svgN'] == 1 and 'rt-run' in s1['bcls'] and s1['act'] == 'done' and s1['dis'] is False and s1['bg'] == 'rgb(30, 61, 46)' and 50 <= s1['w'] <= 62 and 34 <= s1['h'] <= 36 and not s1['timerHidden'] and s1['timerR'] <= s1['actL'] + 1 and s1['docH'] == 678 and s1['docW'] == 1024,
              '%s v32 2단계(진행 중): START 탭 → 팝업 안 열림 · 아이콘만 있는 버튼(%d×%d · 딥그린 #1E3D2E · data-act=done) · 타이머 표시(%s) 겹침 0' % (tag4, s1['w'], s1['h'], s1['timerTxt']), s1)
        page.locator(row1 + ' .rt-act').click(); page.wait_for_timeout(350)
        s2 = page.evaluate(V32_ROW_JS, row1)
        check(s2['modalHidden'] and s2['done'] and not s2['run'] and s2['txt'] == 'CLEAR' and 'rt-clear' in s2['bcls'] and s2['act'] is None and s2['dis'] is True and s2['bg'] == 'rgb(242, 184, 166)' and s2['w'] == 80 and s2['docH'] == 678,
              '%s v32 3단계(완료): 아이콘 탭 → 팝업 안 열림 · CLEAR 배지(첫째 핑크 #F2B8A6 · disabled · data-act 없음 · 80×34)' % tag4, s2)
        # 둘째 CLEAR = 민트
        row2 = '.kidcol[data-kid="k2"] .rt[data-rid="k2r1"]'
        page.locator(row2 + ' .rt-act').click(); page.wait_for_timeout(250)
        page.locator(row2 + ' .rt-act').click(); page.wait_for_timeout(350)
        s2k2 = page.evaluate("() => { const li = document.querySelector('.kidcol[data-kid=\"k2\"] .rt[data-rid=\"k2r1\"]'); const b = li.querySelector('.rt-act'); return { txt: b.innerText.trim(), bg: getComputedStyle(b).backgroundColor, bd: getComputedStyle(b).borderTopColor, dis: b.disabled, cls: b.className }; }")
        check(s2k2['txt'] == 'CLEAR' and s2k2['bg'] == 'rgb(174, 213, 196)' and 'rt-clear' in s2k2['cls'] and s2k2['dis'] is True,
              '%s v32: 둘째 완료 CLEAR = 민트(#AED5C4) 배지 · disabled' % tag4, s2k2)
        # 진행 중 아이콘·완료 CLEAR 가 함께 보이는 상태 캡처 (ipad)
        if file4 == 'ipad.html':
            page.locator('.kidcol[data-kid="k1"] .rt[data-rid="k1r2"] .rt-act').click(); page.wait_for_timeout(200)
            page.locator('.kidcol[data-kid="k2"] .rt[data-rid="k2r2"] .rt-act').click(); page.wait_for_timeout(300)
            page.evaluate("() => { const t = document.querySelector('#toast'); if (t) t.classList.remove('on'); document.querySelectorAll('.star-fly').forEach(e => e.parentNode && e.parentNode.removeChild(e)); }")
            page.wait_for_timeout(400)
            page.screenshot(path=os.path.join(OUT, 'v32_ipad_btn_states.png'))
            check(True, '스크린샷 v32_ipad_btn_states.png 저장 (1024×678 · ipad · 진행 중 아이콘 2개 + 첫째 핑크 CLEAR + 둘째 민트 CLEAR + START)')
        # v31 유지: 시간·제목(.rt-head) 탭은 여전히 상세 팝업을 연다
        page.locator('.kidcol[data-kid="k1"] .rt[data-rid="k1r4"] .rt-head').click(); page.wait_for_timeout(350)
        check(page.evaluate("() => !document.querySelector('#missionModal').hidden"), '%s v32: .rt-head 탭 → 미션 상세 팝업 열림 유지 (v31 동작 보존)' % tag4)
        page.keyboard.press('Escape'); page.wait_for_timeout(200)
        ctx.close()

    # ================================================================ 17) V1.5.12 (sw v33) — 엄마 모드 복장&준비물 수정 버그(키보드 resize 로 입력칸이 지워지던 문제) 수정
    print('\n=== 17) V1.5.12 (sw v33): 엄마 모드 복장&준비물 수정 — 7일 표 모달·카드 인라인 편집이 키보드 resize 에도 유지 · 저장→보드 반영→새로고침 유지 ===')
    check("const VERSION = 'v37'" in sw_txt, 'sw.js VERSION v33')
    for fname5, src5 in (('app.js', src_app), ('ipad.app.js', src_ipad)):
        check("APP_VERSION = '1.5.16" in src5 and 'supWideLast = supLandscape()' in src5 and 'supWideLast = true' not in src5 and 'if (supEdit)' in src5,
              '%s v33: APP_VERSION 1.5.13 · supWideLast = 실제 3컬럼 여부(가로 900px+) · 다시 그리기 전 편집 중 칸 먼저 저장' % fname5)
    for tag5, css5 in (('index', open(os.path.join(ROOT, 'src', 'style.css'), encoding='utf-8').read()), ('ipad', open(os.path.join(ROOT, 'src', 'ipad.style.css'), encoding='utf-8').read())):
        check('V1.5.12 (sw v33)' in css5 and '.supmodal-body .sup-scroll' in css5 and 'overflow-x:auto' in css5.replace(' ', ''),
              '%s CSS v33: 7일 표 모달 .sup-scroll 가로 스크롤(폰에서 목~일 칸 잘림 없이 보이고 아이·구분 열 sticky 유지)' % tag5)
    V33_SUP_SID = """([kidId, label]) => {
      const st = JSON.parse(localStorage.getItem('fd_state_v1'));
      const r = (st.supplies[kidId] || []).find(x => x.label === label);
      return r ? r.id : null;
    }"""
    V33_MODAL_CELL_JS = """([kidId, sid, day]) => {
      const el = document.querySelector('#supModal .sup-cell[data-kid="' + kidId + '"][data-day="' + day + '"][data-sid="' + sid + '"]');
      if (!el) return null;
      const cs = getComputedStyle(el.closest('.sup-scroll'));
      const inp = el.querySelector('.sup-input');
      return { text: (el.querySelector('.sup-txt') || el).textContent.trim(), chk: el.querySelectorAll('.sup-chk').length,
        editing: !!inp, val: inp ? inp.value : null, scrollOX: cs.overflowX,
        scrollW: el.closest('.sup-scroll').scrollWidth, clientW: el.closest('.sup-scroll').clientWidth,
        docW: document.documentElement.scrollWidth };
    }"""
    V33_CARD_CELL_JS = """([kidId, sid]) => {
      const el = document.querySelector('#suppliesPanel .sup-kcard[data-kid="' + kidId + '"] .sup-krow[data-sid="' + sid + '"] .sup-cell');
      if (!el) return null;
      const inp = el.querySelector('.sup-input');
      return { text: (el.querySelector('.sup-txt') || el).textContent.trim(), editing: !!inp, val: inp ? inp.value : null,
        day: el.getAttribute('data-day'), date: el.getAttribute('data-date'), docW: document.documentElement.scrollWidth };
    }"""
    for file5 in ['index.html', 'ipad.html']:
        tag5 = 'index' if file5 == 'index.html' else 'ipad'
        # (a) 폰 390×844 세로 · 엄마 모드 — 사용자가 녹화 영상에서 누른 그 경로: [7일 표] → 칸 탭 → 키보드 올라옴(height 축소 resize) → 입력 → Enter
        ctx, page = new_page(browser, 390, 844, datetime.datetime(2026, 12, 22, 15, 29, 0), file5, mode='mom', device_scale_factor=2, is_mobile=True, has_touch=True)
        check('kids-mode' not in (page.get_attribute('#app', 'class') or '') and 'mode-mom' in (page.get_attribute('body', 'class') or ''),
              '%s v33: 폰 390 엄마 모드 진입 상태 (엄마 모드 버튼 활성)' % tag5, page.get_attribute('body', 'class'))
        sid5 = page.evaluate(V33_SUP_SID, ['k1', '복장'])
        sid5b = page.evaluate(V33_SUP_SID, ['k2', '복장'])
        page.locator('#suppliesPanel .sup-head [data-sup-open-table]').click(); page.wait_for_timeout(300)
        check(visible(page, '#supModal') and page.locator('#supModal .sup-row').count() == 6,
              '%s v33: 폰 390 엄마 모드 [7일 표] → 모달 열림 (2아이×3줄 = 6줄)' % tag5, page.locator('#supModal .sup-row').count())
        m0 = page.evaluate(V33_MODAL_CELL_JS, ['k1', sid5, 'wed'])
        check(m0 is not None and m0['text'] == '체육복' and m0['scrollOX'] == 'auto' and m0['scrollW'] > m0['clientW'] and m0['docW'] == 390,
              '%s v33: 폰 390 7일 표 — 내일(수) 첫째 복장 칸 "체육복" · 표 영역 안에서 가로 스크롤(overflow-x auto) · 화면 넘침 0' % tag5, m0)
        cell5 = page.locator('#supModal .sup-cell[data-kid="k1"][data-day="wed"][data-sid="%s"]' % sid5)
        cell5.scroll_into_view_if_needed(); page.wait_for_timeout(150)
        cell5.locator('.sup-txt').click(); page.wait_for_timeout(250)
        e0 = page.evaluate(V33_MODAL_CELL_JS, ['k1', sid5, 'wed'])
        check(e0['editing'] and e0['val'] == '체육복', '%s v33: 폰 390 엄마 모드 — 7일 표 칸 탭 → 인라인 입력칸(기존 값 선택)' % tag5, e0)
        # 안드로이드 소프트 키보드가 올라올 때처럼 창 높이가 줄어드는 resize
        page.set_viewport_size({'width': 390, 'height': 430}); page.wait_for_timeout(350)
        e1 = page.evaluate(V33_MODAL_CELL_JS, ['k1', sid5, 'wed'])
        check(e1['editing'] and e1['val'] == '체육복' and visible(page, '#supModal'),
              '%s v33: (버그 재현 조건) 키보드 올라와 창 높이 844→430 resize 가 나도 편집 입력칸이 지워지지 않고 유지' % tag5, e1)
        page.set_viewport_size({'width': 390, 'height': 844}); page.wait_for_timeout(300)
        e2 = page.evaluate(V33_MODAL_CELL_JS, ['k1', sid5, 'wed'])
        check(e2['editing'] and e2['val'] == '체육복', '%s v33: 키보드 닫혀 원래 높이로 돌아와도 입력칸 유지' % tag5, e2)
        inp5 = page.locator('#supModal .sup-cell.editing input')
        inp5.fill('체육복·수건')
        page.evaluate("() => { const el = document.querySelector('#supModal .sup-cell.editing'); if (el) el.scrollIntoView({ inline: 'center', block: 'nearest' }); }"); page.wait_for_timeout(150)
        if file5 == 'index.html':
            page.screenshot(path=os.path.join(OUT, 'v33_supplies_edit.png'))
            check(True, '스크린샷 v33_supplies_edit.png 저장 (폰 390 · 엄마 모드 · 7일 표 모달 칸 인라인 편집 화면)')
        inp5.press('Enter'); page.wait_for_timeout(350)
        st5 = state_of(page)
        row5 = [r for r in st5['supplies']['k1'] if r['id'] == sid5][0]
        m1 = page.evaluate(V33_MODAL_CELL_JS, ['k1', sid5, 'wed'])
        check(row5['wed'] == '체육복·수건' and m1['text'] == '체육복·수건' and not m1['editing'] and m1['chk'] == 1,
              '%s v33: Enter → 저장(localStorage supplies.k1 복장 wed="체육복·수건") · 모달 칸에 바로 반영 · ◯ 완료 체크 버튼 유지' % tag5, (row5.get('wed'), m1))
        page.locator('#supModal [data-sup-close-table]').click(); page.wait_for_timeout(250)
        c1 = page.evaluate(V33_CARD_CELL_JS, ['k1', sid5])
        check(not visible(page, '#supModal') and c1['text'] == '체육복·수건' and c1['day'] == 'wed' and c1['date'] == '2026-12-23',
              '%s v33: 모달 닫기 → 메인 보드 첫째 복장 카드(내일 수 12/23)에 "체육복·수건" 반영' % tag5, c1)
        if file5 == 'index.html':
            page.evaluate("() => { const t = document.querySelector('#toast'); if (t) t.classList.remove('on'); }")
            page.screenshot(path=os.path.join(OUT, 'v33_supplies_saved.png'))
            check(True, '스크린샷 v33_supplies_saved.png 저장 (폰 390 · 엄마 모드 · 저장 후 보드 반영 화면)')
        page.reload(wait_until='networkidle'); page.wait_for_timeout(600)
        c2 = page.evaluate(V33_CARD_CELL_JS, ['k1', sid5])
        st5r = state_of(page)
        row5r = [r for r in st5r['supplies']['k1'] if r['id'] == sid5][0]
        check(c2['text'] == '체육복·수건' and row5r['wed'] == '체육복·수건' and c2['docW'] == 390,
              '%s v33: 새로고침 후에도 "체육복·수건" 유지 (모달 안 친 글씨가 사라지지 않음)' % tag5, c2)
        # (b) 엄마 모드 카드 칸 길게 누르기 → 인라인 편집 → 키보드 resize 유지 → 저장 → 새로고침 유지
        bb5 = page.evaluate("() => { const e = document.querySelector('#suppliesPanel .sup-kcard[data-kid=\"k1\"] .sup-krow[data-sid=\"%s\"] .sup-cell'); const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }" % sid5)
        page.mouse.move(bb5['x'], bb5['y']); page.mouse.down(); page.wait_for_timeout(720); page.mouse.up(); page.wait_for_timeout(220)
        k0 = page.evaluate(V33_CARD_CELL_JS, ['k1', sid5])
        check(k0['editing'] and k0['val'] == '체육복·수건', '%s v33: 엄마 모드 카드 칸 길게 누르기(0.55초) → 인라인 편집 열림' % tag5, k0)
        page.set_viewport_size({'width': 390, 'height': 430}); page.wait_for_timeout(350)
        k1s = page.evaluate(V33_CARD_CELL_JS, ['k1', sid5])
        check(k1s['editing'] and k1s['val'] == '체육복·수건', '%s v33: 카드 인라인 편집 중 키보드 resize 가 나도 입력칸 유지' % tag5, k1s)
        page.set_viewport_size({'width': 390, 'height': 844}); page.wait_for_timeout(250)
        ci = page.locator('#suppliesPanel .sup-cell.editing input')
        ci.fill('체육복·수건·모자'); ci.press('Enter'); page.wait_for_timeout(350)
        st5b = state_of(page)
        row5b = [r for r in st5b['supplies']['k1'] if r['id'] == sid5][0]
        k2s = page.evaluate(V33_CARD_CELL_JS, ['k1', sid5])
        check(row5b['wed'] == '체육복·수건·모자' and k2s['text'] == '체육복·수건·모자' and not k2s['editing'],
              '%s v33: 카드 인라인 편집 Enter → 저장·카드 반영' % tag5, (row5b.get('wed'), k2s))
        page.reload(wait_until='networkidle'); page.wait_for_timeout(600)
        k3s = page.evaluate(V33_CARD_CELL_JS, ['k1', sid5])
        check(k3s['text'] == '체육복·수건·모자', '%s v33: 카드 수정도 새로고침 후 유지' % tag5, k3s)
        ctx.close()
        # (c) 가로 1024×678 (태블릿) 엄마 모드 — 7일 표 모달에서 둘째 복장 수정 → 저장 → 보드 반영 → 새로고침 유지
        ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 22, 15, 29, 0), file5, mode='mom', device_scale_factor=2)
        sid5c = page.evaluate(V33_SUP_SID, ['k2', '복장'])
        page.locator('#suppliesPanel .sup-head [data-sup-open-table]').click(); page.wait_for_timeout(300)
        mc5 = page.locator('#supModal .sup-cell[data-kid="k2"][data-day="wed"][data-sid="%s"]' % sid5c)
        mc5.scroll_into_view_if_needed(); mc5t = page.evaluate(V33_MODAL_CELL_JS, ['k2', sid5c, 'wed'])
        (mc5.locator('.sup-txt').click() if mc5t['text'] else mc5.click()); page.wait_for_timeout(250)
        inp5c = page.locator('#supModal .sup-cell.editing input')
        check(inp5c.count() == 1, '%s v33 1024×678: 7일 표 모달 칸 탭 → 입력칸' % tag5, inp5c.count())
        inp5c.fill('등원복'); inp5c.press('Enter'); page.wait_for_timeout(300)
        page.locator('#supModal [data-sup-close-table]').click(); page.wait_for_timeout(250)
        c5c = page.evaluate(V33_CARD_CELL_JS, ['k2', sid5c])
        check(c5c['text'] == '등원복' and state_of(page)['supplies']['k2'][0]['wed'] == '등원복', '%s v33 1024×678: 둘째 복장 수정 → 저장 → 보드 반영' % tag5, c5c)
        page.reload(wait_until='networkidle'); page.wait_for_timeout(600)
        c5r = page.evaluate(V33_CARD_CELL_JS, ['k2', sid5c])
        check(c5r['text'] == '등원복' and c5r['docW'] == 1024, '%s v33 1024×678: 새로고침 유지' % tag5, c5r)
        ctx.close()

    # ================================================================ 18) V1.5.12 (sw v33) — 상단 헤더 개편(손그림) + 첫째·둘째 카드 비율 통일
    print('\n=== 18) V1.5.12 (sw v33): 상단 헤더 개편(캘린더·2줄 날짜 날짜+[목|평일]·어제/오늘/내일·날씨·가운데 큰 시계) + 첫째·둘째 카드 수평 정렬 ===')
    V33_HDR_JS = r"""() => {
      const q = (s, r) => (r || document).querySelector(s);
      const R = e => { const b = e.getBoundingClientRect(); return { x: +b.left.toFixed(1), y: +b.top.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1), r: +b.right.toFixed(1), b: +b.bottom.toFixed(1) }; };
      const cal=R(q('.hd-cal')), date=R(q('#dateStrip')), sep=[...document.querySelectorAll('.hd-left .hd-sep')].map(R), wth=R(q('#weatherBox')), time=R(q('.hd-time')), clock=R(q('.hd-clock')), right=R(q('.hd-right')), left=R(q('.hd-left')), top=R(q('.topbar.v15'));
      const cells=[...document.querySelectorAll('.mc-cell')].map(c=>({k:(q('.mc-k',c)||{}).textContent||'', d:(q('.mc-d',c)||{}).textContent||'', bg:getComputedStyle(c).backgroundColor, R:R(c)}));
      const dt=R(q('#clockDate')), mc=R(q('.mc-cells')), wk=R(q('#headerWkBadge'));
      return { docW: document.documentElement.scrollWidth, docH: document.documentElement.scrollHeight,
        cal, date, sep, wth, time, clock, right, left, top, dt, mc, wk, cells,
        dateTxt: q('#clockDate').textContent, wd: q('#headerWeekday').textContent, mode: q('#headerModeBadge').textContent,
        y: q('#clockYest').textContent, t: q('#clockToday').textContent, tm: q('#clockTom').textContent,
        calEq: Math.abs(cal.h - right.h) <= 1.5, leftEq: Math.abs(left.h - right.h) <= 1.5, sepEq: sep.length === 2 && sep.every(s => Math.abs(s.h - cal.h) <= 1),
        order: cal.r <= date.x + 1 && date.r <= sep[0].x + 1 && sep[0].r <= wth.x + 1 && wth.r <= sep[1].x + 1 && sep[1].r <= time.x + 1 && time.r <= right.x + 0.5,
        clockCenter: +(((time.x + time.r)/2).toFixed(1)), between: +(((wth.r + right.x)/2).toFixed(1)),
        twoLines: mc.y >= dt.b - 1 && mc.b <= date.b + 1 && wk.x >= dt.r - 0.5 && wk.b <= mc.y + 1,
        noOverlapCells: cells.every((c,i)=> i===0 || c.R.x >= cells[i-1].R.r - 0.5),
        todayYellow: cells[1].bg === 'rgb(246, 218, 127)' && cells[0].bg !== cells[1].bg && cells[2].bg !== cells[1].bg && cells[1].k === '오늘' && cells[1].d === '(24일)',
        fits: cal.y >= top.y - 1 && cal.b <= top.b + 1 && right.y >= top.y - 1 && right.b <= top.b + 1,
        hmFs: parseFloat(getComputedStyle(q('.hd-time .clock-hm')).fontSize), dateFs: parseFloat(getComputedStyle(q('#clockDate')).fontSize), tempFs: parseFloat(getComputedStyle(q('.w-temp')).fontSize),
        wkGap: +(wk.x - dt.r).toFixed(1), wkInside: wk.r <= date.r + 1 && wk.x >= dt.r - 0.5
      };
    }"""
    V33_CARD_JS = r"""() => {
      const R = e => { if (!e) return null; const b = e.getBoundingClientRect(); return { y: +b.top.toFixed(1), b: +b.bottom.toFixed(1), h: +b.height.toFixed(1) }; };
      return [...document.querySelectorAll('.kidcol')].filter(c => getComputedStyle(c).display !== 'none').map(c => {
        const g = s => R(c.querySelector(s)); const rl = c.querySelector('.rlist');
        return { kid: c.dataset.kid, col: g('section') || R(c), head: g('.khead'), sched: g('.sched-sec'), schtbl: g('.schtbl'), krout: g('.krout-sec'), rlist: g('.rlist'),
          rows: c.querySelectorAll('.rlist .rt').length, rlScroll: [rl.scrollHeight, rl.clientHeight], rlOY: getComputedStyle(rl).overflowY,
          acts: g('.actgrid'), reward: g('.act-reward'), growth: g('.act-growth'),
          colBottom: R(c).b, vpH: window.innerHeight, lastBottom: R(c.querySelector('.act-growth')).b,
          clipped: R(c.querySelector('.act-reward')).b > R(c).b - 0.5 || R(c.querySelector('.act-growth')).b > window.innerHeight + 0.5 };
      });
    }"""
    V33_INJ = """([n]) => { const st = JSON.parse(localStorage.getItem('fd_state_v1')); const k = st.kids[0]; k.tempItems = k.tempItems || [];
      for (let i = 0; i < n; i++) k.tempItems.push({ id: 'v33t' + i, date: '2026-12-24', time: '17:1' + i, title: '추가 미션 ' + (i + 1), min: 15, u: Date.now() });
      k.schedule.push({ id: 'v33s1', time: '20:10', text: '저녁 산책', u: Date.now() });
      localStorage.setItem('fd_state_v1', JSON.stringify(st)); }"""
    for file6 in ['index.html', 'ipad.html']:
        tag6 = 'index' if file6 == 'index.html' else 'ipad'
        ctx, page = new_page(browser, 1024, 678, datetime.datetime(2026, 12, 24, 9, 19, 12), file6, mode='kids', device_scale_factor=2)
        h6 = page.evaluate(V33_HDR_JS)
        check(h6['docW'] == 1024 and h6['docH'] == 678 and h6['dateTxt'] == '2026년 12월 24일' and h6['wd'] == '목' and h6['mode'] == '평일' and h6['y'] == '(23일)' and h6['t'] == '(24일)' and h6['tm'] == '(25일)',
              '%s v34 헤더: 2026년 12월 24일 · [목 | 평일] · 어제(23일) | 오늘(24일) | 내일(25일) · 넘침 0 (1024×678)' % tag6, (h6['dateTxt'], h6['wd'], h6['mode'], h6['y'], h6['t'], h6['tm'], h6['docW'], h6['docH']))
        check(h6['calEq'] and h6['leftEq'] and h6['sepEq'] and h6['fits'] and h6['order'] and h6['twoLines'] and h6['wkInside'] and h6['noOverlapCells'],
              '%s v33 헤더 비율: 캘린더 %.0fpx = 우측 2줄 버튼 %.0fpx · 구분선 2개 %.0fpx · 좌→우 [📅|날짜|[요일|모드]·3칸|날씨|시계|버튼] 겹침·줄바꿈 0 · 2줄(date %.1fpx ↔ cells %.1fpx)' % (tag6, h6['cal']['h'], h6['right']['h'], h6['sep'][0]['h'], h6['dateFs'], h6['hmFs']),
              (h6['cal'], h6['right'], h6['sep'], h6['order'], h6['wk'] if 'wk' in h6 else None))
        check(abs(h6['clockCenter'] - h6['between']) <= 1.5 and h6['hmFs'] >= 46 and h6['tempFs'] >= 24 and h6['dateFs'] >= 20 and h6['todayYellow'],
              '%s v33 헤더: 시계가 날씨↔버튼 사이 정중앙(%.1f vs %.1f) · 시계 %.0fpx · 날짜 %.0fpx · 날씨 %.0fpx · 오늘 칸만 노랑' % (tag6, h6['clockCenter'], h6['between'], h6['hmFs'], h6['dateFs'], h6['tempFs']),
              (h6['clockCenter'], h6['between'], h6['hmFs'], h6['dateFs'], h6['tempFs']))
        c6 = page.evaluate(V33_CARD_JS)
        k1, k2 = c6[0], c6[1]
        keys6 = ['head', 'sched', 'schtbl', 'krout', 'rlist', 'acts', 'reward', 'growth']
        same6 = all(abs(k1[k]['y'] - k2[k]['y']) <= 0.5 and abs(k1[k]['b'] - k2[k]['b']) <= 0.5 for k in keys6) and abs(k1['colBottom'] - k2['colBottom']) <= 0.5
        check(same6 and not k1['clipped'] and not k2['clipped'] and k1['lastBottom'] <= k1['colBottom'] + 0.5 and k1['lastBottom'] <= k1['vpH'] + 0.5,
              '%s v33 카드: 첫째·둘째 헤더·일정·오늘의 미션 박스·하단 활동 버튼·보상상점/성장기록 y좌표 픽셀 일치(0px차) · 하단 잘림 0' % tag6,
              ([(k, k1[k]['y'], k2[k]['y']) for k in keys6], k1['lastBottom'], k1['colBottom']))
        check(k1['rlOY'] == 'auto' and k1['rows'] == 4 and k2['rows'] == 4, '%s v33 카드: 오늘의 미션 4개 · 목록 영역 overflow-y auto (많으면 안에서만 스크롤)' % tag6, (k1['rows'], k2['rows'], k1['rlOY']))
        if file6 == 'ipad.html':
            page.screenshot(path=os.path.join(OUT, 'v33_ipad_kid_mode_678.png'))
            check(True, '스크린샷 v33_ipad_kid_mode_678.png 저장 (1024×678 · ipad · 아이 모드 · 새 헤더 + 첫째·둘째 카드 수평 정렬)')
        # 미션이 4개보다 많을 때: 첫째만 +4개(총 8개) + 일정 1개 추가 → 미션 목록만 안에서 스크롤, 하단 버튼은 그대로 바닥·둘째와 같은 선
        page.evaluate(V33_INJ, [4]); page.reload(wait_until='networkidle'); page.wait_for_timeout(700)
        c7 = page.evaluate(V33_CARD_JS)
        a1, a2 = c7[0], c7[1]
        same7 = all(abs(a1[k]['y'] - a2[k]['y']) <= 0.5 and abs(a1[k]['b'] - a2[k]['b']) <= 0.5 for k in keys6)
        check(a1['rows'] == 8 and a2['rows'] == 4 and a1['rlScroll'][0] > a1['rlScroll'][1] and a2['rlScroll'][0] == a2['rlScroll'][1] and same7 and not a1['clipped'] and not a2['clipped'] and a1['lastBottom'] <= a1['vpH'] + 0.5,
              '%s v33 카드: 첫째 미션 8개(스크롤 %d/%d)여도 미션 목록 안에서만 스크롤 · 하단 버튼 고정 · 둘째와 수평선 일치 · 잘림 0' % (tag6, a1['rlScroll'][0], a1['rlScroll'][1]),
              (a1['rows'], a2['rows'], a1['rlScroll'], [(k, a1[k]['y'], a2[k]['y']) for k in ['krout', 'acts', 'reward']], a1['lastBottom'], a1['vpH']))
        ctx.close()

    # ================================================================ 19) V1.5.13 (sw v34) — 상단 헤더 정렬(겹침 0) + 미션 5분 전 알림용 v34
    print('\n=== 19) V1.5.13 (sw v34): 상단 헤더 정렬 — 캘린더 축소 · 어제(24일)|오늘(25일)|내일(26일) · 버튼 컴팩트 · 날씨↔시계 정렬 · 초 :SS 겹침 0 ===')
    V34_HDR_JS = r"""() => {
      const q = s => document.querySelector(s);
      const R = e => { const r = e.getBoundingClientRect(); return { x: r.x, r: r.right, y: r.y, b: r.bottom, w: r.width, h: r.height }; };
      const TR = e => { const rg = document.createRange(); rg.selectNodeContents(e); const r = rg.getBoundingClientRect(); return { x: r.x, r: r.right, y: r.y, b: r.bottom, w: r.width, h: r.height }; };
      const date = R(q('#dateStrip')), wth = R(q('#weatherBox')), grid = R(q('.hd-grid')), cal = R(q('#openFamilyCalBtn'));
      const htime = R(q('.hd-time')), hm = R(q('#clockHM')), sec = R(q('#clockSec')), secTxt = TR(q('#clockSec'));
      const cc = { x: Math.min(htime.x, sec.x), r: Math.max(htime.r, sec.r), y: Math.min(htime.y, sec.y), b: Math.max(htime.b, sec.b) };
      const ov = (a, b) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.x, b.x)) > 0.5 && Math.max(0, Math.min(a.b, b.b) - Math.max(a.y, b.y)) > 0.5;
      const mid = a => (a.y + a.b) / 2;
      const cells = [...document.querySelectorAll('.mc-cell')].map(c => ({ t: (c.textContent || '').replace(/\s+/g, '').trim(), bg: getComputedStyle(c).backgroundColor, visual: (() => { const k = c.querySelector('.mc-k'), d = c.querySelector('.mc-d'); if (!k || !d) return null; const a = document.createRange(); a.selectNodeContents(k); const b = document.createRange(); b.selectNodeContents(d); return +(b.getBoundingClientRect().left - a.getBoundingClientRect().right).toFixed(1); })() }));
      const btns = [...document.querySelectorAll('.hd-grid .hbtn')].filter(b => getComputedStyle(b).display !== 'none').map(b => R(b));
      return { docW: document.documentElement.scrollWidth, innerW: window.innerWidth,
        cells: cells.map(c => c.t), cellGaps: cells.map(c => c.visual), todayBg: cells[1].bg, yestBg: cells[0].bg,
        gap_date_weather: +(wth.x - date.r).toFixed(2), gap_weather_clock: +(cc.x - wth.r).toFixed(2), gap_clock_grid: +(grid.x - cc.r).toFixed(2),
        ov_dw: ov(date, wth), ov_wc: ov(wth, cc), ov_cg: ov(cc, grid), ov_sec_grid: ov(secTxt, grid),
        c_wth: +mid(wth).toFixed(2), c_time: +mid(htime).toFixed(2), c_hm: +mid(hm).toFixed(2),
        clock_center: +((cc.x + cc.r) / 2).toFixed(2), between: +((wth.r + grid.x) / 2).toFixed(2),
        cal_h: +cal.h.toFixed(1), grid_w: +grid.w.toFixed(1), grid_h: +grid.h.toFixed(1), btn_h: +btns[0].h.toFixed(1), btn_w_max: +Math.max(...btns.map(b => b.w)).toFixed(1),
        rows: new Set(btns.map(b => Math.round(b.y))).size, cols: new Set(btns.map(b => Math.round(b.x))).size,
        grid_r: +grid.r.toFixed(1), innerW2: window.innerWidth };
    }"""
    for file7 in ['index.html', 'ipad.html']:
        tag7 = 'index' if file7 == 'index.html' else 'ipad'
        for (w7, h7) in [(1024, 678), (1280, 800)]:
            for mode7 in ['kids', 'mom']:
                ctx, page = new_page(browser, w7, h7, datetime.datetime(2026, 12, 25, 10, 52, 7), file7, mode=mode7)
                v7 = page.evaluate(V34_HDR_JS)
                lab7 = '%s %dx%d %s' % (tag7, w7, h7, mode7)
                check(v7['docW'] == w7 and v7['cells'] == ['어제(24일)', '오늘(25일)', '내일(26일)'] and all(g is not None and abs(g) <= 0.6 for g in v7['cellGaps']) and v7['todayBg'] == 'rgb(246, 218, 127)' and v7['yestBg'] != v7['todayBg'],
                      '%s v34: 날짜 3칸 = 어제(24일) | 오늘(25일) | 내일(26일) (괄호 앞 공백 없음 · 글자 간격 %.1fpx) · 오늘만 노랑 · 가로 넘침 0' % (lab7, max(abs(g) for g in v7['cellGaps'] if g is not None)), (v7['cells'], v7['cellGaps']))
                check(not v7['ov_dw'] and not v7['ov_wc'] and not v7['ov_cg'] and not v7['ov_sec_grid'],
                      '%s v34: 날짜·날씨·시계(초 :SS 포함)·우측 버튼 겹침 0' % lab7, (v7['ov_dw'], v7['ov_wc'], v7['ov_cg'], v7['ov_sec_grid']))
                check(v7['gap_date_weather'] >= 16 and v7['gap_weather_clock'] >= 16 and v7['gap_clock_grid'] >= 16,
                      '%s v34: 간격 16px+ (날짜→날씨 %.1f · 날씨→시계 %.1f · 시계→버튼 %.1f)' % (lab7, v7['gap_date_weather'], v7['gap_weather_clock'], v7['gap_clock_grid']), v7)
                check(abs(v7['c_wth'] - v7['c_time']) <= 1.2 and abs(v7['c_wth'] - v7['c_hm']) <= 1.2,
                      '%s v34: 날씨·시계 같은 가로 중심선 (날씨 %.2f ↔ 시계 %.2f · 차 %.2fpx)' % (lab7, v7['c_wth'], v7['c_time'], abs(v7['c_wth'] - v7['c_time'])), '')
                check(abs(v7['clock_center'] - v7['between']) <= 1.5,
                      '%s v34: 시계가 날씨↔버튼 사이 정중앙 (%.1f vs %.1f)' % (lab7, v7['clock_center'], v7['between']), '')
                check(v7['btn_h'] <= (28 if w7 == 1024 else 31) and v7['grid_w'] <= (245 if w7 == 1024 else 255) and v7['cal_h'] <= (58.5 if w7 == 1024 else 64.5) and v7['rows'] == 2 and v7['cols'] == 3 and abs(v7['grid_r'] - (v7['innerW2'] - 10)) <= 6,
                      '%s v34: 컴팩트 — 캘린더 %.0fpx · 버튼 %.0f×%.0f · 그리드 %.0fpx (2줄×3열) · 오른쪽 끝 정렬' % (lab7, v7['cal_h'], v7['btn_w_max'], v7['btn_h'], v7['grid_w']), (v7['rows'], v7['cols'], v7['grid_r']))
                if file7 == 'ipad.html' and w7 == 1024 and mode7 == 'kids':
                    page.screenshot(path=os.path.join(OUT, 'v34_ipad_1024x678.png'))
                    check(True, '스크린샷 v34_ipad_1024x678.png 저장 (1024×678 · ipad · 아이 모드 · 헤더 정렬)')
                if file7 == 'index.html' and w7 == 1024 and mode7 == 'kids':
                    page.screenshot(path=os.path.join(OUT, 'v34_index_1024x678.png'))
                    check(True, '스크린샷 v34_index_1024x678.png 저장 (1024×678 · index · 아이 모드 · 헤더 정렬)')
                ctx.close()

    # ================================================================ 20) V1.5.14 (sw v35) — 시계 초 콜론 제거 · 달력 아이콘 확대 3곳 · 엄마/아빠 합계 '오늘' 제거
    print('\n=== 20) V1.5.14 (sw v35): 상단 시계 초 콜론 제거(10:52 09) · 헤더 캘린더·엄마/아빠 미니 캘린더 아이콘 확대 · 엄마/아빠 합계 오늘 문구 제거 ===')
    V35_JS = r"""() => {
      const q = s => document.querySelector(s);
      const R = e => { if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, r: r.right, y: r.y, b: r.bottom, w: r.width, h: r.height }; };
      const TR = e => { const rg = document.createRange(); rg.selectNodeContents(e); const r = rg.getBoundingClientRect(); return { x: r.x, r: r.right, y: r.y, b: r.bottom, w: r.width, h: r.height }; };
      const ink = e => { const bb = e.getBBox(); const r = e.getBoundingClientRect(); const s = r.width / 24; return { x: r.x + bb.x * s, y: r.y + bb.y * s, w: bb.width * s, h: bb.height * s, box: R(e) }; };
      const pad = (b, k) => ({ l: +(k.x - b.x).toFixed(1), r: +(b.r - (k.x + k.w)).toFixed(1), t: +(k.y - b.y).toFixed(1), b: +(b.b - (k.y + k.h)).toFixed(1) });
      const hd = R(q('#openFamilyCalBtn')), hdSvg = ink(q('#openFamilyCalBtn .ti'));
      const mc = R(q('#openMomCalBtn')), mcSvg = ink(q('#openMomCalBtn .ti'));
      const dc = R(q('#openDadCalBtn')), dcSvg = ink(q('#openDadCalBtn .ti'));
      const hm = R(q('#clockHM')), sec = TR(q('#clockSec'));
      const momSum = q('#momTodaySum'), dadSum = q('#dadPanelSum');
      return { sec: q('#clockSec').textContent, hmTxt: q('#clockHM').textContent, nightSec: q('#nightSec') ? q('#nightSec').textContent : '', nightHM: q('#nightHM') ? q('#nightHM').textContent : '',
        gap: +(sec.x - hm.r).toFixed(1), secY: +(sec.b - hm.b).toFixed(1),
        hd: { box: hd, svg: hdSvg.box, inkW: +hdSvg.w.toFixed(1), inkH: +hdSvg.h.toFixed(1), pad: pad(hd, hdSvg) },
        mom: { box: mc, svg: mcSvg.box, inkW: +mcSvg.w.toFixed(1), inkH: +mcSvg.h.toFixed(1), pad: pad(mc, mcSvg) },
        dad: { box: dc, svg: dcSvg.box, inkW: +dcSvg.w.toFixed(1), inkH: +dcSvg.h.toFixed(1), pad: pad(dc, dcSvg) },
        momSum: momSum ? momSum.textContent.trim() : '', dadSum: dadSum ? dadSum.textContent.trim() : '' };
    }"""
    for file8 in ['index.html', 'ipad.html']:
        tag8 = 'index' if file8 == 'index.html' else 'ipad'
        for (w8, h8) in [(1024, 678), (1280, 800)]:
            for mode8 in ['kids', 'mom']:
                ctx, page = new_page(browser, w8, h8, datetime.datetime(2026, 12, 25, 10, 52, 7), file8, mode=mode8)
                v8 = page.evaluate(V35_JS)
                lab8 = '%s %dx%d %s' % (tag8, w8, h8, mode8)
                big = w8 >= 1200
                hd_ok = (v8['hd']['box']['w'] == (64 if big else 58) and v8['hd']['box']['h'] == (64 if big else 58) and v8['hd']['svg']['w'] == (62 if big else 56)
                         and (41 <= v8['hd']['inkW'] <= 44 and 43 <= v8['hd']['inkH'] <= 46 if big else 37 <= v8['hd']['inkW'] <= 40 and 38.5 <= v8['hd']['inkH'] <= 42)
                         and abs(v8['hd']['pad']['l'] - v8['hd']['pad']['r']) <= 0.5 and abs(v8['hd']['pad']['t'] - v8['hd']['pad']['b']) <= 0.6)
                check(hd_ok, '%s v35: 헤더 캘린더 상자 %dx%d 그대로 · 아이콘 SVG %dpx → 보이는 달력 %.1fx%.1fpx · 좌우/상하 여백 %.1f/%.1f · %.1f/%.1fpx 정중앙' % (lab8, v8['hd']['box']['w'], v8['hd']['box']['h'], v8['hd']['svg']['w'], v8['hd']['inkW'], v8['hd']['inkH'], v8['hd']['pad']['l'], v8['hd']['pad']['r'], v8['hd']['pad']['t'], v8['hd']['pad']['b']), v8['hd'])
                # v36: 미니 캘린더 상자 24×24 · SVG 20px (상자 안 사방 2px 여백 → 잘림 0)
                mini_ok = all(abs(v8[k]['box']['w'] - 24) <= 0.5 and abs(v8[k]['box']['h'] - 24) <= 0.5 and v8[k]['svg']['w'] == 20 and 13 <= v8[k]['inkW'] <= 14.2 and 13.8 <= v8[k]['inkH'] <= 14.8
                              and abs(v8[k]['pad']['l'] - v8[k]['pad']['r']) <= 0.5 and abs(v8[k]['pad']['t'] - v8[k]['pad']['b']) <= 0.6 and min(v8[k]['pad']['l'], v8[k]['pad']['r'], v8[k]['pad']['t'], v8[k]['pad']['b']) >= 4.0
                              for k in ['mom', 'dad'])
                check(mini_ok, '%s v36: 엄마·아빠 미니 캘린더 24×24 상자에 SVG 20px → 보이는 달력 %.1fx%.1fpx · 여백 %.1f/%.1f · %.1f/%.1fpx 정중앙 (상자 안에 2px 안전 여백 · 잘림 0)' % (lab8, v8['mom']['inkW'], v8['mom']['inkH'], v8['mom']['pad']['l'], v8['mom']['pad']['r'], v8['mom']['pad']['t'], v8['mom']['pad']['b']), (v8['mom'], v8['dad']))
                check(re.match(r'^\d\d$', v8['sec']) is not None and 4 <= v8['gap'] <= 8 and v8['sec'][0] != ':' and (v8['nightSec'].startswith(':') and len(v8['nightSec']) == 3),
                      '%s v35: 상단 시계 초 = 콜론 없는 두 자리("%s %s") · 분↔초 간격 %.1fpx · 야간 수면 시계는 기존 :%s 유지' % (lab8, v8['hmTxt'], v8['sec'], v8['gap'], v8['nightSec']), v8)
                check(re.match(r'^\d+/\d+$', v8['momSum']) is not None and '오늘' not in v8['momSum'] and re.match(r'^\d+개$', v8['dadSum']) is not None and '오늘' not in v8['dadSum'],
                      '%s v35: 엄마 합계=[%s] · 아빠 합계=[%s] — 제목 옆 "오늘" 문구 제거' % (lab8, v8['momSum'], v8['dadSum']), (v8['momSum'], v8['dadSum']))
                ctx.close()

    # ================================================================ 21) V1.5.15 (sw v36) — 실기기 iPad 3 사진 반영 (아이콘 잘림·복장&준비물 제목·아이 이름줄)
    print('\n=== 21) V1.5.15 (sw v36): 미니 캘린더 아이콘 잘림 0 · 합계 간격 5px · 복장&준비물 헤더 여유 · 아이 이름줄 슬림 ===')
    V36_JS = r"""() => {
      const q = s => document.querySelector(s);
      const R = e => { const r = e.getBoundingClientRect(); return { x: r.x, r: r.right, y: r.y, b: r.bottom, w: r.width, h: r.height }; };
      const fs = e => parseFloat(getComputedStyle(e).fontSize);
      const cal = (b, s) => { const btn = R(q(b)), svg = R(q(b + ' .ti')), sum = R(q(s)); const c = getComputedStyle(q(b)); return { btn, svg, gap: +(sum.x - btn.r).toFixed(1),
        inside: svg.x >= btn.x - 0.01 && svg.r <= btn.r + 0.01 && svg.y >= btn.y - 0.01 && svg.b <= btn.b + 0.01, overflow: c.overflow }; };
      const t = q('#suppliesPanel .sup-title'), bd = q('#suppliesPanel [data-sup-daybadge]'), hd = q('#suppliesPanel .sup-head');
      const kh = q('#suppliesPanel .sup-kcard[data-kid="k1"] .sup-kcard-head'), kn = q('#suppliesPanel .sup-kcard[data-kid="k1"] .sup-kname'), av = q('#suppliesPanel .sup-kcard[data-kid="k1"] .sup-av svg');
      return { mom: cal('#openMomCalBtn', '#momTodaySum'), dad: cal('#openDadCalBtn', '#dadPanelSum'),
        supHeadH: +R(hd).h.toFixed(1), titleFS: fs(t), titleIco: +R(q('#suppliesPanel .sup-title .ti')).w.toFixed(1), gapTB: +(R(bd).x - R(t).r).toFixed(1),
        kHeadH: +R(kh).h.toFixed(1), kNameFS: fs(kn), kAvW: +R(av).w.toFixed(1), rows: [...document.querySelectorAll('#suppliesPanel .sup-kcard[data-kid="k1"] .sup-krow')].map(r => +R(r).h.toFixed(1)),
        docW: document.documentElement.scrollWidth, docH: document.documentElement.scrollHeight };
    }"""
    for file9 in ['index.html', 'ipad.html']:
        tag9 = 'index' if file9 == 'index.html' else 'ipad'
        for (w9, h9) in [(1024, 678), (1280, 800)]:
            ctx, page = new_page(browser, w9, h9, datetime.datetime(2026, 12, 25, 10, 52, 7), file9, mode='kids')
            v9 = page.evaluate(V36_JS)
            lab9 = '%s %dx%d kids' % (tag9, w9, h9)
            check(all(v9[k]['inside'] and v9[k]['btn']['w'] == 24 and v9[k]['btn']['h'] == 24 and v9[k]['svg']['w'] == 20 and v9[k]['gap'] >= 4.0
                      and (v9[k]['svg']['x'] - v9[k]['btn']['x']) >= 1.5 and (v9[k]['btn']['r'] - v9[k]['svg']['r']) >= 1.5 for k in ['mom', 'dad']),
                  '%s v36: 엄마·아빠 미니 캘린더 — 24×24 버튼 안에 20px SVG (svgRect ⊂ btnRect · 사방 여백 %.1fpx) + 합계("0/4"·"0개")와 간격 %.1fpx' % (lab9, v9['mom']['svg']['x'] - v9['mom']['btn']['x'], v9['mom']['gap']), (v9['mom'], v9['dad']))
            check(v9['titleFS'] == 19 and v9['titleIco'] == 21 and v9['supHeadH'] >= 29.5 and (9.5 <= v9['gapTB'] <= 12 if w9 == 1024 else v9['gapTB'] >= 9.5),
                  '%s v36: 복장&준비물 헤더 — 제목 19px(21→-2) · 배낭 21px · 헤더 높이 %.0fpx · 제목↔날짜 배지 %.1fpx 여유' % (lab9, v9['supHeadH'], v9['gapTB']), v9)
            check(v9['kNameFS'] == 14 and 20 <= v9['kAvW'] <= 21 and v9['kHeadH'] <= 24.5 and min(v9['rows']) >= 23.5,
                  '%s v36: 복장&준비물 아이 이름줄 슬림 — 이름 14px · 얼굴 %.1fpx · 이름줄 높이 %.1fpx · 복장/준비물 행 %.1fpx' % (lab9, v9['kAvW'], v9['kHeadH'], v9['rows'][0]), v9)
            check(v9['docW'] == w9 and v9['docH'] == h9, '%s v36: 화면 넘침 0 (문서 %sx%s)' % (lab9, v9['docW'], v9['docH']), '')
            if file9 == 'ipad.html' and w9 == 1024:
                page.screenshot(path=os.path.join(OUT, 'v36_ipad_1024x678.png'))
                page.locator('#leftCol').screenshot(path=os.path.join(OUT, 'v36_ipad_1024x678_leftcol.png'))
                check(True, '스크린샷 v36_ipad_1024x678.png · v36_ipad_1024x678_leftcol.png 저장 (1024×678 · ipad · 아이 모드)')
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

with open(os.path.join(OUT, 'v25_features_report.txt'), 'w', encoding='utf-8') as f:
    f.write('우리집 가족 대시보드 V1.5.12 (sw v33) · 엄마 모드 복장&준비물 수정 버그 수정 + 상단 헤더 개편 + 첫째·둘째 카드 비율 통일 (Playwright)\n통과 %d / %d\n\n' % (passed, len(RESULTS)))
    for ok, label, extra in RESULTS:
        f.write(('PASS  ' if ok else 'FAIL  ') + label + (('  → ' + str(extra)) if extra else '') + '\n')
    f.write('\nconsole errors: %d\npage errors: %d\n' % (len(console_errors), len(page_errors)))

import sys
sys.exit(0 if not failed else 1)
