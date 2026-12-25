/* ============================================================
   우리집 가족 대시보드 · @twoai_mom
   - 아이별 하루 동그리 시계 · 루틴 타이머/완료(⭐ P) · 동선 · 날씨
   - 가로 태블릿(1280×800 · 1024×768) / 세로 폰(390×844) 반응형
   - 개인정보는 이 기기(localStorage)에만. 공개 코드에 실제 이름 없음(기본 샘플)
   ============================================================ */
(function () {
  'use strict';

  /* ---------------- helpers ---------------- */
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const FD = window.FDV14;
  const STORAGE_KEY = 'fd_state_v1';
  const WEATHER_KEY = 'fd_weather_v1';
  const DEVICE_KEY = 'fd_device_v1';
  const MOM_ALERT_KEY = 'fd_mom_alerts_v1';
  const PIN_KEY = 'fd_pin_v1';
  const VIEW_KEY = 'fd_view_mode_v1';   // 기기별 보기 모드(둘 다='all' | 아이 id) — Firebase·백업에 올리지 않음
  const MOM_GRACE_MIN = 10;   // 알림 시각이 지나도 이 시간(분) 안이면 발동
  const MOM_SNOOZE_MIN = 5;   // '5분 뒤 다시 알림'
  const APP_VERSION = '1.5.16';

  /* ☁️ 실시간 자동 동기화 (Firebase Realtime Database · REST)
     - 경로: {SYNC_BASE}/rooms/{roomId}/state.json (공개 저장소에는 roomId 를 절대 쓰지 않음)
     - 방 코드(roomId)는 이 기기의 localStorage(fd_sync_room_v1)에만 보관
     - 공개 방문자는 방 코드가 없으므로 클라우드 요청을 보내지 않고 로컬에서만 동작 */
  const SYNC_BASE = 'https://family-dashboard-af579-default-rtdb.asia-southeast1.firebasedatabase.app';
  const SYNC_ROOM_KEY = 'fd_sync_room_v1';
  const SYNC_POLL_MS = 6000;        // 6초마다 원격 확인 (+ 탭으로 돌아오면 즉시)
  const SYNC_PUSH_DEBOUNCE_MS = 800; // 로컬 변경 후 0.8초 디바운스 PUT

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function uid(p) { return p + Math.random().toString(36).slice(2, 8); }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function toMin(t) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || ''));
    if (!m) return 0;
    return Math.min(23, +m[1]) * 60 + Math.min(59, +m[2]);
  }
  function normTime(t) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(t == null ? '' : t).trim());
    if (!m) return '09:00';
    return pad2(Math.min(23, +m[1])) + ':' + pad2(Math.min(59, +m[2]));
  }
  function todayKey(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function fmtDate(d) {
    const w = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
    return d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + w + '요일';
  }
  function fmtDateShort(d) {
    const w = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + w + '요일';
  }
  /* V1.5: 12시간제 시계 (예: 3:29 + 오전/오후 배지 + 초) */
  function fmtTime12(d) {
    const h = d.getHours(), h12 = (h % 12) || 12;
    return h12 + ':' + pad2(d.getMinutes());
  }
  function periodOf(d) { return d.getHours() < 12 ? '오전' : '오후'; }
  function hexToRgba(hex, a) {
    const h = String(hex || '#F6DA7F').replace('#', '');
    const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
    const n = parseInt(full, 16) || 0;
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  function ddayInfo(dateStr) {
    if (!dateStr) return { txt: '', cls: '' };
    const t = new Date(dateStr + 'T00:00:00');
    if (isNaN(t.getTime())) return { txt: '', cls: '' };
    const now = new Date();
    const t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diff = Math.round((t.getTime() - t0.getTime()) / 86400000);
    if (diff === 0) return { txt: 'D-DAY', cls: 'today' };
    if (diff > 0) return { txt: 'D-' + diff, cls: '' };
    return { txt: 'D+' + (-diff), cls: 'past' };
  }
  function josa(name) {
    const s = String(name || '').trim();
    if (!s) return '야';
    const c = s.charCodeAt(s.length - 1);
    if (c < 0xAC00 || c > 0xD7A3) return '야';
    return ((c - 0xAC00) % 28) ? '아' : '야';
  }
  function voc(kid) {
    const n = String((kid.call || kid.name || '얘')).trim();
    return n + josa(n);
  }
  /* 앞머리 이모지(🔔·⏰·👩 등)를 투아이 아이콘으로 바꿔 HTML 로 — 문구 문자열은 그대로 두고 렌더링만 */
  function iconLeadHTML(txt) {
    const s = String(txt == null ? '' : txt);
    if (!s) return '';
    let cp = s.charAt(0);
    if (cp >= '\uD800' && cp <= '\uDBFF' && s.length > 1) cp += s.charAt(1);
    const ic = FD.iconFromEmoji(cp, 13);
    if (ic.indexOf('<svg') === 0) {
      let rest = s.slice(cp.length);
      if (/^\uFE0F/.test(rest)) rest = rest.slice(1);
      return ic + ' ' + esc(rest.replace(/^\s+/, ''));
    }
    return esc(s);
  }

  /* 게임 미션 톤 1단어 음성 멘트 (이름·호칭 없이 짧게 · 직전과 겹치지 않게 랜덤 순환) */
  const START_LINES = ['레츠고!', '스타트!', '출발!', '고!'];
  const START_LINE_KEY = 'fd_start_line_v1';
  let lastStartLineIdx = -1;
  try {
    const v = parseInt(localStorage.getItem(START_LINE_KEY), 10);
    if (v >= 0 && v < START_LINES.length) lastStartLineIdx = v;
  } catch (e) {}
  function nextStartLine() {
    const pool = [];
    for (let i = 0; i < START_LINES.length; i++) if (i !== lastStartLineIdx) pool.push(i);
    const idx = pool[Math.floor(Math.random() * pool.length)];
    lastStartLineIdx = idx;
    try { localStorage.setItem(START_LINE_KEY, String(idx)); } catch (e) {}
    return START_LINES[idx];
  }
  function resumeLine() {
    return '다시 출발!';
  }
  /* 종료 · 5분 경과 응원 · 3분 남음 허리업 독촉 · 1분 남음 마지막 스퍼트
     V1.5.11 (sw v32): 같은 틱에 겹치면 더 급한 순서(1분 남음 > 3분 남음 > 5분 경과) 하나만 1회 재생 */
  const TIMER_END_LINES = ['타임업!', '끝!'];
  const CHEER5_LINES = ['힘내!'];       /* 완료시간 5분 경과 → 응원 (cheer_fight.mp3) */
  const HURRY3_LINES = ['허리업!'];    /* 완료시간 3분 남음 → 독촉 (cheer_hurry.mp3) */
  const SPRINT1_LINES = ['스퍼트!'];    /* 완료시간 1분 남음 → 마지막 스퍼트 (cheer_spurt.mp3) */
  /* 완료 칭찬 (남은 미션이 있으면 3종, 오늘 전부 클리어하면 2종) */
  const DONE_NEXT_LINES = ['클리어!', '굿!', '최고!'];
  const DONE_ALL_LINES = ['퍼펙트!', '올클리어!'];
  let lastCheer5Idx = -1;
  let lastHurry3Idx = -1;
  let lastSprint1Idx = -1;
  let lastDoneNextIdx = -1;
  let lastDoneAllIdx = -1;
  let lastEndIdx = -1;
  function pickIdx(len, last) {
    if (len <= 1) return 0;
    const pool = [];
    for (let i = 0; i < len; i++) if (i !== last) pool.push(i);
    return pool[Math.floor(Math.random() * pool.length)];
  }
  function runCheer(kind, kid, r, remMs) {
    const left = Math.max(1, Math.ceil(remMs / 60000));
    let text, mark, bannerText, chimeKind;
    if (kind === 'sprint') {
      const i = pickIdx(SPRINT1_LINES.length, lastSprint1Idx); lastSprint1Idx = i;
      text = SPRINT1_LINES[i];
      mark = '🏁 '; bannerText = text + ' 1분 남았어!'; chimeKind = 'sprint';
    } else if (kind === 'hurry') {
      const i = pickIdx(HURRY3_LINES.length, lastHurry3Idx); lastHurry3Idx = i;
      text = HURRY3_LINES[i];
      mark = '⏳ '; bannerText = text + ' ' + left + '분 남았어!'; chimeKind = 'hurry';
    } else {
      const i = pickIdx(CHEER5_LINES.length, lastCheer5Idx); lastCheer5Idx = i;
      text = CHEER5_LINES[i];
      mark = '🔥 '; bannerText = text + ' ' + left + '분 남았어!'; chimeKind = 'cheer';
    }
    chime(chimeKind);
    voiceLine(text);
    bannerFlash = { text: mark + bannerText, until: Date.now() + 12000 };
    toast(mark + bannerText);
  }
  function nextEndLine() {
    const i = pickIdx(TIMER_END_LINES.length, lastEndIdx); lastEndIdx = i;
    return TIMER_END_LINES[i];
  }
  function donePraise(allDone) {
    if (allDone) {
      const i = pickIdx(DONE_ALL_LINES.length, lastDoneAllIdx); lastDoneAllIdx = i;
      return DONE_ALL_LINES[i];
    }
    const i = pickIdx(DONE_NEXT_LINES.length, lastDoneNextIdx); lastDoneNextIdx = i;
    return DONE_NEXT_LINES[i];
  }
  function fmtClockMs(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    const mm = Math.floor(s / 60), ss = s % 60;
    if (mm >= 60) { const h = Math.floor(mm / 60); return h + ':' + pad2(mm % 60) + ':' + pad2(ss); }
    return pad2(mm) + ':' + pad2(ss);
  }

  /* ---------------- constants ---------------- */
  const KID_COLORS = {
    butter: { main: '#F6DA7F', deep: '#8A6A1F' },
    peach: { main: '#F2B8A6', deep: '#9C4F38' },
    mint: { main: '#AED5C4', deep: '#2F654F' },
    lilac: { main: '#C5B9E4', deep: '#5B4B99' }
  };
  const KID_COLOR_KEYS = Object.keys(KID_COLORS);
  const AVATARS = ['🐰', '🐻', '🦊', '🐱', '🐼', '🐥', '🦁', '🐨'];
  const SLICE_PALETTE = ['#C5B9E4', '#F2B8A6', '#AED5C4', '#F6DA7F', '#A6BBDD', '#E7DCC6'];
  const MOM_CATEGORIES = ['등원', '하원', '일정', '살림'];
  const MOM_CAT_COLORS = { '등원': '#F6DA7F', '하원': '#F4B79F', '일정': '#C9BCEB', '살림': '#A9D6BC' };
  const MOM_DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];
  /* V1.5.16 (sw v37): 기본 엄마 일정 = 없음(빈 배열).
     예전 샘플 4개(등원 준비·하원 시간·오늘의 집안일·저녁 준비)는 repeatDays:'all' 이라
     모든 날짜에 매일 4개가 자동으로 보였고, 삭제해도 새 기기·예전 저장분마다 다시 생겼어요. */
  const MOM_DEFAULT_ITEMS = [];

  /* ---------------- 🎒 하루일정&준비물 (아이별 줄 배열 · 월~일 7일) ----------------
     state.supplies = { [kidId]: [ { id, label, mon, tue, wed, thu, fri, sat, sun, u, du:{}, labelU }, ... ] }
     완료 체크: state.supChecks[YYYY-MM-DD][kidId|rowId|dayKey] = ts (날짜별 저장)
     루틴에 linkedSupplyId 로 연결되면 그 루틴의 완료 상태를 그대로 쓴다(이중 완료 방지) */
  const SUPPLY_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  const SUPPLY_DAY_KO = { mon: '월', tue: '화', wed: '수', thu: '목', fri: '금', sat: '토', sun: '일' };
  const SUPPLY_LABELS = ['복장', '준비물', '행사·메모'];
  const SUPPLY_MAX_ROWS = 8;

  function defaultSampleSupplies() {
    return {
      k1: [
        { id: 'k1sp1', label: '복장', mon: '단정복', tue: '', wed: '체육복', thu: '', fri: '자유복', sat: '', sun: '' },
        { id: 'k1sp2', label: '준비물', mon: '실내화·물통', tue: '', wed: '줄넘기', thu: '', fri: '도서관 책', sat: '', sun: '' },
        { id: 'k1sp3', label: '행사·메모', mon: '', tue: '', wed: '', thu: '방과후 공개수업', fri: '', sat: '', sun: '' }
      ],
      k2: [
        { id: 'k2sp1', label: '복장', mon: '활동복', tue: '', wed: '', thu: '여벌옷 확인', fri: '', sat: '', sun: '' },
        { id: 'k2sp2', label: '준비물', mon: '낮잠이불', tue: '', wed: '', thu: '', fri: '낮잠이불 챙기기', sat: '', sun: '' },
        { id: 'k2sp3', label: '행사·메모', mon: '', tue: '', wed: '', thu: '', fri: '생일파티', sat: '', sun: '' }
      ]
    };
  }
  function blankSupplyRows() {
    return SUPPLY_LABELS.map(l => ({ id: uid('sp'), label: l, mon: '', tue: '', wed: '', thu: '', fri: '', sat: '', sun: '', u: 0, du: {} }));
  }
  function normSupplyRow(r) {
    r = r || {};
    const o = { id: r.id || uid('sp'), label: String(r.label == null ? '' : r.label).trim().slice(0, 12) || '메모' };
    SUPPLY_DAYS.forEach(d => { o[d] = String(r[d] == null ? '' : r[d]).trim().slice(0, 80); });
    o.u = +r.u || 0;
    o.du = (r.du && typeof r.du === 'object') ? r.du : {};
    o.labelU = +r.labelU || 0;
    return o;
  }
  /* V1.6 (sw v24): 부모 설정 '복장 & 준비물' 7일 표의 두 핵심 줄(복장·준비물) 보장 · 기존 다른 줄은 그대로 보존 */
  function supMatchKind(row, kind) {
    const l = String((row && row.label) || '').replace(/\s+/g, '');
    if (kind === 'bok') return /복장|옷/.test(l);
    return /준비/.test(l);
  }
  function ensureCoreSupRows(rows, kidId) {
    if (!Array.isArray(rows)) return rows;
    let bok = rows.find(r => supMatchKind(r, 'bok')) || null;
    let jun = rows.find(r => supMatchKind(r, 'jun')) || null;
    if (!bok) {
      bok = normSupplyRow({ id: 'spc-' + kidId + '-bok', label: '복장', u: Date.now() });
      rows.unshift(bok);
    }
    if (!jun) {
      jun = normSupplyRow({ id: 'spc-' + kidId + '-jun', label: '준비물', u: Date.now() });
      const bi = rows.indexOf(bok);
      rows.splice(bi + 1, 0, jun);
    }
    return rows;
  }
  function supCoreRow(kidId, kind) {
    const rows = (state.supplies && state.supplies[kidId]) || [];
    return rows.find(r => supMatchKind(r, kind)) || null;
  }
  function supLabelTone(label) {
    const s = String(label || '');
    if (s.indexOf('복장') >= 0 || s.indexOf('옷') >= 0) return 'lilac';
    if (s.indexOf('준비') >= 0) return 'mint';
    if (s.indexOf('행사') >= 0 || s.indexOf('메모') >= 0) return 'peach';
    return 'butter';
  }

  /* ---------------- state ---------------- */
  function makeDefaultState() {
    return {
      v: 1,
      schemaVersion: 2,
      kids: [
        {
          id: 'k1', name: '첫째', call: '', age: '8세', avatar: '🐰', color: 'peach', points: 0,
          routines: [
            { id: 'k1r1', time: '07:30', title: '기상 및 세수', min: 10, doneOn: null },
            { id: 'k1r2', time: '16:00', title: '숙제', min: 30, doneOn: null },
            { id: 'k1r3', time: '18:30', title: '저녁 먹기', min: 30, doneOn: null },
            { id: 'k1r4', time: '19:30', title: '독서', min: 20, doneOn: null }
          ],
          schedule: [
            { id: 'k1s1', time: '08:30', text: '등교' },
            { id: 'k1s2', time: '14:00', text: '하교' },
            { id: 'k1s3', time: '15:00', text: '방과후 수업' },
            { id: 'k1s4', time: '16:30', text: '귀가' }
          ]
        },
        {
          id: 'k2', name: '둘째', call: '', age: '29개월', avatar: '🐻', color: 'mint', points: 0,
          routines: [
            { id: 'k2r1', time: '07:30', title: '기상 및 세수', min: 10, doneOn: null },
            { id: 'k2r2', time: '10:30', title: '책 읽어주기', min: 20, doneOn: null },
            { id: 'k2r3', time: '12:30', title: '점심 먹기', min: 30, doneOn: null },
            { id: 'k2r4', time: '19:30', title: '그림책 보기', min: 15, doneOn: null }
          ],
          schedule: [
            { id: 'k2s1', time: '09:00', text: '등원' },
            { id: 'k2s2', time: '15:30', text: '하원' },
            { id: 'k2s3', time: '16:00', text: '간식' },
            { id: 'k2s4', time: '17:00', text: '귀가' }
          ]
        }
      ],
      family: {
        memo: '이번 주 준비물: 수요일 체육복 · 금요일 도서관 책 반납',
        memoU: 0, cheer: '', cheerU: 0,
        dadSchedule: [{ id: 'dad1', text: '출근 07:40' }, { id: 'dad2', text: '귀가 18:30' }], dadScheduleU: 0,
        ddays: [{ id: 'd1', emoji: '🎄', label: '크리스마스', date: '2026-12-25' }],
        /* V1.6 (sw v24): 주간 일정 7칸(0=일..6=토) · 방학 기간 · 공휴일/휴교일 */
        weeklyHighlights: { 0: '', 1: '', 2: '', 3: '', 4: '', 5: '', 6: '' }, weeklyHighlightsU: 0,
        vacationRanges: [], vacationRangesU: 0,
        holidays: [{ id: 'hol-xmas', date: '2026-12-25', label: '성탄절' }, { id: 'hol-newyear', date: '2027-01-01', label: '신정' }], holidaysU: 0
      },
      supplies: defaultSampleSupplies(),
      settings: {
        pointsPerDone: 10, resetDaily: true, sound: true, tts: true,
        nightAuto: true, nightStart: '22:00', nightEnd: '07:00', scheduleMode: 'auto',
        todayFrom: '04:00', tomorrowFrom: '13:00'
      },
      running: {},
      ui: { activeTab: 'k1', lastTab: 'k1', nightOverride: null, suppliesCollapsed: false, mode: 'kids' },
      meta: { updatedAt: 0, deviceId: '' },
      momItems: MOM_DEFAULT_ITEMS.map(x => Object.assign({}, x)),
      supChecks: {}, supUnchecks: {}, tombstones: {}, notified: {}, settingsU: {}
    };
  }

  function normMomItem(x) {
    x = x || {};
    const cat = MOM_CATEGORIES.indexOf(x.category) >= 0 ? x.category : '일정';
    let days = x.repeatDays;
    if (days !== 'all') {
      let picked = [];
      if (Array.isArray(days)) picked = days.map(d => parseInt(d, 10)).filter(d => d >= 0 && d <= 6);
      const out = [];
      for (let d = 0; d <= 6; d++) if (picked.indexOf(d) >= 0) out.push(d);
      days = out.length === 7 ? 'all' : out;
    }
    return {
      id: x.id || uid('m'),
      time: normTime(x.time),
      title: String(x.title || '일정').slice(0, 30),
      category: cat,
      remindBefore: Math.max(0, Math.min(180, Math.round(+x.remindBefore || 0))),
      repeatDays: days,
      date: /^\d{4}-\d{2}-\d{2}$/.test(String(x.date || '')) ? String(x.date).slice(0, 10) : '',
      done: !!x.done,
      doneOn: x.doneOn || null,
      note: String(x.note || '').slice(0, 80),
      u: +x.u || 0
    };
  }

  /* ---------------- V1.5.16 (sw v37): 루틴 저장 슬롯 [1][2][3] (아이별 · 루틴 블록별 독립)
     state.routineSlots = { 'k1|morning': { active:'1', u, s1:{ at, items:[...] }, s2:null, s3:null }, 'k1|evening': …, 'k1|vacation': …, 'k1|day:mon': … }
     - 기존 루틴은 각 블록의 1번 슬롯에 자동 저장되어 있고 2·3번은 비어 있음
     - 1·2·3 알약: 해당 슬롯 루틴으로 즉시 적용(빈 슬롯이면 현재 루틴 저장 확인) · [현재 저장] → 저장할 번호 선택 */
  const RSLOT_SECS = ['morning', 'evening', 'vacation'];
  function rslotKeysFor(kidId) {
    const keys = [kidId + '|morning', kidId + '|evening', kidId + '|vacation'];
    FD.DAY_KEYS.forEach(d => keys.push(kidId + '|day:' + d));
    return keys;
  }
  function routineListOf(kid, sec, dayKey) {
    if (!kid || !kid.plan) return null;
    if (sec === 'morning' || sec === 'evening' || sec === 'vacation') return kid.plan[sec] || null;
    if (sec === 'day') return (kid.plan.days && dayKey) ? (kid.plan.days[dayKey] || null) : null;
    return null;
  }
  function rslotSecKey(sec, dayKey) { return sec === 'day' ? ('day:' + dayKey) : sec; }
  function rslotSnap(list) {
    return { at: Date.now(), items: JSON.parse(JSON.stringify(list || [])) };
  }
  function normRslotSnap(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.items)) return null;
    return { at: +raw.at || 0, items: raw.items.map(normSourceItemSafe) };
  }
  function normSourceItemSafe(x) { return FD.newSourceItem(x || {}); }
  function normRslotEntry(raw, list) {
    const out = { active: '1', u: 0, s1: null, s2: null, s3: null };
    if (raw && typeof raw === 'object' && (raw.s1 || raw.s2 || raw.s3 || raw.active || raw.u)) {
      out.active = (raw.active === '2' || raw.active === '3') ? raw.active : '1';
      out.u = +raw.u || 0;
      out.s1 = normRslotSnap(raw.s1); out.s2 = normRslotSnap(raw.s2); out.s3 = normRslotSnap(raw.s3);
      return out;
    }
    /* 최초 마이그레이션: 지금 루틴을 1번 슬롯에 자동 저장 */
    out.s1 = rslotSnap(list);
    return out;
  }
  function normRoutineSlotsAll(outState, raw) {
    const src = (raw && typeof raw === 'object') ? raw : {};
    const res = {};
    (outState.kids || []).forEach(k => {
      RSLOT_SECS.forEach(sec => {
        const key = k.id + '|' + sec;
        res[key] = normRslotEntry(src[key], (k.plan && k.plan[sec]) || []);
      });
      FD.DAY_KEYS.forEach(d => {
        const key = k.id + '|day:' + d;
        res[key] = normRslotEntry(src[key], (k.plan && k.plan.days && k.plan.days[d]) || []);
      });
    });
    return res;
  }
  function rslotEntry(kidId, sec, dayKey) {
    if (!state.routineSlots) state.routineSlots = {};
    const key = kidId + '|' + rslotSecKey(sec, dayKey);
    if (!state.routineSlots[key]) {
      const kid = kidById(kidId);
      state.routineSlots[key] = normRslotEntry(null, routineListOf(kid, sec, dayKey) || []);
    }
    return state.routineSlots[key];
  }
  function rslotLabel(sec, dayKey) {
    if (sec === 'morning') return '아침 루틴';
    if (sec === 'evening') return '저녁 루틴';
    if (sec === 'vacation') return '방학 루틴';
    return FD.DAY_KO[dayKey] + '요일 루틴';
  }
  function rslotTimeLabel(ts) {
    const d = new Date(ts || Date.now());
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  /* V1.5.16: 예전 V1.3 마이그레이션은 요일 루틴을 7일 칸에 같은 id 로 복제해 두었다.
     한 요일 루틴에 days 를 설정/삭제할 때 다른 요일 칸의 같은 id 복제본을 정리하고 tombstone 을 남긴다. */
  function dedupeDayCopies(kid, id, keepBucket, now) {
    if (!kid || !kid.plan || !kid.plan.days) return;
    if (!state.tombstones || typeof state.tombstones !== 'object') state.tombstones = {};
    const rev = (state.meta && +state.meta.updatedAt) || 0;
    FD.DAY_KEYS.forEach(dk => {
      if (dk === keepBucket) return;
      const list = kid.plan.days[dk] || [];
      if (!list.some(x => x.id === id)) return;
      kid.plan.days[dk] = list.filter(x => x.id !== id);
      state.tombstones['routine:day:' + dk + ':' + id] = Math.max(now, rev + 1);
    });
  }
  function routineSlotBarHTML(kid, sec, dayKey) {
    const en = rslotEntry(kid.id, sec, dayKey);
    const saving = settingsUI.rSaveKey === (kid.id + '|' + rslotSecKey(sec, dayKey));
    let h = '<span class="rslot' + (saving ? ' saving' : '') + '" data-rslot-bar="' + esc(kid.id + '|' + sec + '|' + (dayKey || '')) + '">' +
      '<span class="rslot-lb">' + (saving ? '저장할 번호' : '루틴 저장') + '</span>';
    [1, 2, 3].forEach(n => {
      const sl = en['s' + n];
      const act = String(n) === en.active;
      h += '<button type="button" class="rslot-pill' + (sl ? ' has' : ' empty') + (act ? ' on' : '') + '" data-rslot="' + n + '" data-rslot-kid="' + esc(kid.id) + '" data-rslot-sec="' + esc(sec) + '" data-rslot-day="' + esc(dayKey || '') + '" aria-pressed="' + (act ? 'true' : 'false') + '" title="' + esc(sl ? (n + '번 · ' + sl.items.length + '개 · ' + rslotTimeLabel(sl.at) + ' 저장') : (n + '번 · 비어 있음')) + '" aria-label="' + esc(rslotLabel(sec, dayKey) + ' ' + n + '번 슬롯' + (sl ? '' : ' 비어 있음')) + '">' + n + '</button>';
    });
    h += '<button type="button" class="rslot-save' + (saving ? ' on' : '') + '" data-rslot-save="' + esc(kid.id + '|' + rslotSecKey(sec, dayKey)) + '" aria-pressed="' + (saving ? 'true' : 'false') + '">' + (saving ? '취소' : '현재 저장') + '</button></span>';
    return h;
  }
  function saveRoutineSlot(kidId, sec, dayKey, n) {
    const kid = kidById(kidId); const list = routineListOf(kid, sec, dayKey); if (!kid || !list) return;
    const en = rslotEntry(kidId, sec, dayKey);
    const key = 's' + n;
    if (en[key] && !window.confirm(en[ 's' + n].items.length + '개가 저장된 ' + n + '번 슬롯을 지금 ' + list.length + '개 루틴으로 덮어쓸까요?')) return;
    en[key] = rslotSnap(list);
    en.active = String(n);
    en.u = Date.now();
    settingsUI.rSaveKey = '';
    touch(); renderSettingsTab(true);
    toast('💾 ' + rslotLabel(sec, dayKey) + ' ' + n + '번에 저장했어요 (' + list.length + '개)');
  }
  function applyRoutineSlot(kidId, sec, dayKey, n) {
    const kid = kidById(kidId); const list = routineListOf(kid, sec, dayKey); if (!kid || !list) return;
    const en = rslotEntry(kidId, sec, dayKey);
    const snap = en['s' + n];
    if (!snap) {
      if (!window.confirm('현재 루틴을 ' + n + '번에 저장할까요? (' + list.length + '개)')) return;
      saveRoutineSlot(kidId, sec, dayKey, n);
      return;
    }
    const now = Date.now();
    const next = snap.items.map(x => FD.newSourceItem(Object.assign({}, x, { u: now })));
    list.length = 0;
    next.forEach(x => list.push(x));
    en.active = String(n);
    en.u = now;
    kid.u = now;
    if (state.running[kid.id] && !next.some(x => x.id === state.running[kid.id].rid)) delete state.running[kid.id];
    touch(); softRefresh(); renderSettingsTab(true);
    toast('🗂️ ' + rslotLabel(sec, dayKey) + ' ' + n + '번 루틴을 적용했어요 (' + next.length + '개)');
  }

  function normKid(k, i) {
    const color = KID_COLORS[k.color] ? k.color : KID_COLOR_KEYS[i % KID_COLOR_KEYS.length];
    return {
      id: k.id || uid('k'),
      name: String(k.name || '아이').slice(0, 20),
      call: String(k.call || '').slice(0, 10),
      age: String(k.age || '').slice(0, 14),
      avatar: String(k.avatar || '🐰').slice(0, 4),
      color: color,
      points: Math.max(0, Math.round(+k.points || 0)),
      reward: k.reward || {}, growth: k.growth || {},
      pointsU: +k.pointsU || 0,
      u: +k.u || 0,
      plan: (k.plan && typeof k.plan === 'object') ? FD.normPlan(k.plan) : undefined,
      tempItems: (Array.isArray(k.tempItems) ? k.tempItems : []).map(FD.normTempItem),
      completionsByDate: (k.completionsByDate && typeof k.completionsByDate === 'object') ? k.completionsByDate : {},
      unchecksByDate: (k.unchecksByDate && typeof k.unchecksByDate === 'object') ? k.unchecksByDate : {},
      learn: (k.learn && typeof k.learn === 'object') ? k.learn : {},
      toggles: (k.toggles && typeof k.toggles === 'object') ? k.toggles : {},
      routines: (Array.isArray(k.routines) ? k.routines : []).map(r => ({
        id: r.id || uid('r'), time: normTime(r.time), title: String(r.title || '루틴').slice(0, 40),
        min: Math.max(1, Math.min(600, Math.round(+r.min || 10))), doneOn: r.doneOn || null,
        category: r.category || '', linkedSupplyId: r.linkedSupplyId || '', u: +r.u || 0
      })),
      schedule: (Array.isArray(k.schedule) ? k.schedule : []).map(x => ({
        id: x.id || uid('s'), time: normTime(x.time), text: String(x.text || '').slice(0, 40), u: +x.u || 0
      }))
    };
  }

  function normalizeState(s) {
    const d = makeDefaultState();
    s = s || {};
    const out = Object.assign({}, d, s);
    out.settings = Object.assign({}, d.settings, s.settings || {});
    out.settings.pointsPerDone = Math.max(1, Math.min(100, Math.round(+out.settings.pointsPerDone || 10)));
    out.settings.resetDaily = out.settings.resetDaily !== false;
    out.settings.sound = out.settings.sound !== false;
    out.settings.tts = out.settings.tts !== false;
    out.settings.nightAuto = out.settings.nightAuto !== false;
    out.settings.nightStart = normTime(out.settings.nightStart || '22:00');
    out.settings.nightEnd = normTime(out.settings.nightEnd || '07:00');
    out.settings.todayFrom = normTime(out.settings.todayFrom || '04:00');
    out.settings.tomorrowFrom = normTime(out.settings.tomorrowFrom || '13:00');
    out.family = Object.assign({}, d.family, s.family || {});
    out.family.memo = String(out.family.memo || '').slice(0, 300);
    out.family.cheer = String(out.family.cheer || '').slice(0, 160);
    out.family.memoU = +out.family.memoU || 0;
    out.family.cheerU = +out.family.cheerU || 0;
    out.family.ddays = (Array.isArray(out.family.ddays) ? out.family.ddays : []).map(x => ({
      id: x.id || uid('d'), emoji: String(x.emoji || '📌').slice(0, 4), label: String(x.label || '기념일').slice(0, 24), date: String(x.date || '')
    }));
    out.ui = Object.assign({}, d.ui, s.ui || {});
    out.ui.mode = (out.ui.mode === 'mom') ? 'mom' : 'kids';
    delete out.cloud;   // 예전 클라우드 설정은 더 이상 쓰지 않음(방 코드는 localStorage 별도 키에만 보관)
    out.meta = Object.assign({}, d.meta, s.meta || {});
    out.running = (s.running && typeof s.running === 'object') ? s.running : {};
    out.kids = (Array.isArray(s.kids) && s.kids.length) ? s.kids.slice(0, 4).map(normKid) : d.kids;
    // 🎒 요일별 준비물: 기존 저장분에 supplies가 없으면 기본 샘플로 안전 마이그레이션 · 삭제한 아이 정리
    const defSup = d.supplies;
    out.supplies = {};
    out.kids.forEach(k => {
      const src = (s.supplies && typeof s.supplies === 'object' && Array.isArray(s.supplies[k.id]) && s.supplies[k.id].length) ? s.supplies[k.id] : null;
      if (src) out.supplies[k.id] = src.slice(0, SUPPLY_MAX_ROWS).map(normSupplyRow);
      else if (defSup[k.id]) out.supplies[k.id] = defSup[k.id].map(x => Object.assign({}, x));
      else out.supplies[k.id] = blankSupplyRows();
      ensureCoreSupRows(out.supplies[k.id], k.id);
    });
    // 👩 엄마 일정: V1.5.16 (sw v37) 기본은 '일정 없음' — 저장분에 momItems 가 없으면 빈 목록으로 시작
    out.momItems = Array.isArray(s.momItems) ? s.momItems.map(normMomItem) : [];
    // ---- V1.4 (schemaVersion 2): 모드 · 체크 · 병합용 메타 ----
    out.settings.scheduleMode = FD.MODES.indexOf(out.settings.scheduleMode) >= 0 ? out.settings.scheduleMode : 'auto';
    delete out.settings.pin;   // PIN 은 기기별 localStorage(fd_pin_v1)에만 보관 — 동기화·백업에 실리지 않음
    out.supChecks = (s.supChecks && typeof s.supChecks === 'object') ? s.supChecks : {};
    out.supUnchecks = (s.supUnchecks && typeof s.supUnchecks === 'object') ? s.supUnchecks : {};
    out.tombstones = (s.tombstones && typeof s.tombstones === 'object') ? s.tombstones : {};
    // 삭제(tombstone)된 엄마 일정은 로드 때도 걸러 내 새로고침 뒤 되살아나지 않게 한다
    out.momItems = out.momItems.filter(it => !(+out.tombstones['mom:' + it.id] > (+it.u || 0)));
    out.notified = (s.notified && typeof s.notified === 'object') ? s.notified : {};
    out.settingsU = (s.settingsU && typeof s.settingsU === 'object') ? s.settingsU : {};
    out.schemaVersion = 2;
    // V1.3 routines → 아침/저녁/요일 3분류로 유실 없이 자동 분류 + 오늘의 하루 루틴 합성
    FD.upgradeState(out);
    out.settings.scheduleMode = FD.MODES.indexOf(out.settings.scheduleMode) >= 0 ? out.settings.scheduleMode : 'auto';
    const tk0 = todayKey();
    out.kids.forEach(k => FD.rebuildKid(k, tk0, out.settings.scheduleMode, out.family));
    // V1.5.16 (sw v37): 루틴 저장 슬롯 [1][2][3] — 기존 루틴은 각 블록 1번 슬롯으로 자동 마이그레이션
    out.routineSlots = normRoutineSlotsAll(out, s.routineSlots);
    // 알림 중복 방지 기록은 최근 4일만 유지
    const keepFrom = todayKey(new Date(Date.now() - 4 * 86400000));
    Object.keys(out.notified).forEach(k => { if (String(k).slice(0, 10) < keepFrom) delete out.notified[k]; });
    if (!out.kids.some(k => k.id === out.ui.activeTab) && out.ui.activeTab !== 'family' && out.ui.activeTab !== 'mom') out.ui.activeTab = out.kids[0].id;
    if (out.ui.activeTab !== 'mom' && out.ui.activeTab !== 'family') out.ui.lastTab = out.ui.activeTab;
    return out;
  }

  /* 자정이 지나면 엄마 일정 done 초기화 (resetDaily가 켜져 있을 때) */
  function syncMomDoneDay(tk) {
    tk = tk || todayKey();
    let changed = false;
    state.momItems.forEach(it => {
      if (it.done && !it.doneOn) { it.doneOn = tk; changed = true; }
      if (it.done && state.settings.resetDaily && it.doneOn !== tk) { it.done = false; it.doneOn = null; it.u = Date.now(); changed = true; }
    });
    return changed;
  }

  let state = null;
  let viewMode = 'all';   // 이 기기에서만 쓰는 보기 모드 (localStorage.fd_view_mode_v1)
  let supModalOpen = false;   // 가로 3컬럼: ① 하루일정&준비물 '7일 표' 모달 열림 여부
  let supWideLast = null;
  /* 가로 900px+ = 3컬럼 레이아웃 ([①하루일정&준비물 + ②엄마 일정 | ③ | ④])
     이 때 7일 표는 왼쪽 컬럼 요약 + [📅 7일 표] 모달로 열고, 세로·폰은 기존 인라인 표/접기 그대로 */
  function supLandscape() {
    return window.innerWidth >= 900 && window.innerWidth > window.innerHeight;
  }
  function loadViewMode() {
    try { const v = localStorage.getItem(VIEW_KEY) || ''; viewMode = (v && v !== 'all') ? v : 'all'; } catch (e) { viewMode = 'all'; }
  }
  function saveViewMode() { try { localStorage.setItem(VIEW_KEY, viewMode || 'all'); } catch (e) {} }
  function viewModeValid(m) { return m === 'all' || state.kids.some(k => k.id === m); }

  /* ============================================================
     V1.5 · 와이어프레임 개편 전용 도우미
     - 복장&준비물 자동 오늘/내일 전환 (기본 04:00~12:59 오늘 · 13:00~03:59 내일)
     - AR · 1프로연산 개수 기록 (+1P/개 · +5P/개) / 영어영상 · 토도원 O·X
     - 메모·편지·응원한줄 배너 / 화면구성 팝오버
     ============================================================ */
  function supAutoTarget(now) {
    now = now || new Date();
    const m = now.getHours() * 60 + now.getMinutes();
    const from = toMin(state.settings.todayFrom || '04:00');
    const to = toMin(state.settings.tomorrowFrom || '13:00');
    const todayWin = from <= to ? (m >= from && m < to) : (m >= from || m < to);
    const d = todayWin ? new Date(now.getFullYear(), now.getMonth(), now.getDate()) : FD.addDays(now, 1);
    const w = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
    return { tom: !todayWin, date: d, dateKey: todayKey(d), dayKey: FD.dayKeyOfDate(d), wd: w, md: (d.getMonth() + 1) + '/' + d.getDate() };
  }

  const LEARN_KINDS = {
    ar: { label: 'AR', per: 1, icon: 'ar' },
    calc: { label: '1프로연산', per: 5, icon: 'calc' }
  };
  const TOGGLE_KINDS = {
    video: { label: '영어영상', icon: 'video' },
    todo: { label: '토도원', icon: 'todo' }
  };
  /* V1.5.8 (sw v29): 오늘의 미션 아래 활동 버튼 이름 — 엄마 모드 > 부모 설정 > 아이 탭에서 바꾸기 (kid.actLabels · 없으면 기본값) */
  const ACT_LABEL_DEFS = [
    { key: 'ko', name: '한글책 버튼', def: '한글책' },
    { key: 'en', name: '영어책 버튼', def: '영어책' },
    { key: 'ar', name: 'AR 버튼', def: 'AR' },
    { key: 'calc', name: '1프로연산 버튼', def: '1프로연산' },
    { key: 'video', name: '영어영상 버튼', def: '영어영상' },
    { key: 'todo', name: '토도원 버튼', def: '토도원' }
  ];
  function actLabelsOf(kid) {
    const out = {}, src = (kid && kid.actLabels && typeof kid.actLabels === 'object') ? kid.actLabels : {};
    ACT_LABEL_DEFS.forEach(d => { const v = String(src[d.key] == null ? '' : src[d.key]).replace(/^\s+|\s+$/g, '').slice(0, 10); out[d.key] = v || d.def; });
    return out;
  }
  function learnOf(kid, dateKey, kind) {
    const d = (kid && kid.learn && kid.learn[dateKey]) || {};
    const e = d[kind] || null;
    return e ? Math.max(0, Math.floor(+e.n || 0)) : 0;
  }
  function toggleOn(kid, dateKey, key) {
    const d = (kid && kid.toggles && kid.toggles[dateKey]) || {};
    return !!(d[key] && d[key].v);
  }
  /* V1.5.8 (sw v29): 영어영상·토도원 오늘 몇 분 했는지 (toggle.minutes · 없으면 0) */
  function toggleMinOf(kid, dateKey, key) {
    const d = (kid && kid.toggles && kid.toggles[dateKey]) || {};
    const e = d[key] || null;
    return e && e.m ? Math.max(0, Math.min(999, Math.floor(+e.m || 0))) : 0;
  }
  function addLearn(kidId, kind, n) {
    const kid = kidById(kidId); if (!kid) return;
    const spec = LEARN_KINDS[kind]; if (!spec) return;
    n = Math.max(1, Math.min(99, Math.floor(+n || 1)));
    const tk = todayKey(), now = Date.now();
    if (!kid.learn || typeof kid.learn !== 'object') kid.learn = {};
    const day = kid.learn[tk] || (kid.learn[tk] = {});
    const prev = learnOf(kid, tk, kind);
    day[kind] = { n: prev + n, u: now };
    kid.points = (+kid.points || 0) + n * spec.per;
    kid.pointsU = now; kid.u = now;
    ensureAudio();
    chime('done');
    try { playClip('done_good'); } catch (e) {}
    touch();
    renderBoard(); updateDynamic(new Date());
    const total = prev + n, gain = n * spec.per, entry = { n: n };
    const col = $$('#board .kidcol').find(c => c.dataset.kid === kidId);
    if (col) { const kp = col.querySelector('.kpoints'); if (kp) { kp.classList.remove('bump'); void kp.offsetWidth; kp.classList.add('bump'); } }
    toast(kid.name + ' ' + spec.label + ' ' + n + '개 기록! +' + gain + 'P (오늘 ' + total + '개)', {
      actionLabel: '↩ 취소', duration: 6000,
      onAction: () => {
        const k = kidById(kidId); if (!k) return;
        const dk = (k.learn && k.learn[todayKey()]) || {}; const cur = dk[kind];
        if (!cur || !cur.n) { toast('이미 취소된 기록이에요'); return; }
        if ((+k.points || 0) < gain) { toast('이미 사용한 포인트는 부모님에게 문의해 주세요'); return; }
        const now2 = Date.now();
        dk[kind] = { n: Math.max(0, Math.floor(+cur.n || 0) - entry.n), u: now2 };
        k.points = Math.max(0, (+k.points || 0) - gain);
        k.pointsU = now2; k.u = now2;
        chime('soft');
        touch(); renderBoard(); updateDynamic(new Date());
        toast('↩ ' + k.name + ' ' + spec.label + ' ' + entry.n + '개 기록을 취소했어요 (-' + gain + 'P)');
      }
    });
  }
  /* V1.5.8 (sw v29): 영어영상·토도원 O/X + 오늘 몇 분(선택) 저장 — 0P · Firebase 동기화는 기존 kid.toggles 그대로 */
  function toggleKidFlag(kidId, key, on, min) {
    const kid = kidById(kidId); if (!kid) return;
    const spec = TOGGLE_KINDS[key]; if (!spec) return;
    const tk = todayKey(), now = Date.now();
    if (!kid.toggles || typeof kid.toggles !== 'object') kid.toggles = {};
    const day = kid.toggles[tk] || (kid.toggles[tk] = {});
    const wasOn = !!(day[key] && day[key].v);
    let m = Math.max(0, Math.min(999, Math.floor(+min || 0)));
    const v = !!on || m > 0;   /* V1.5.8: 분이 있으면 자동으로 O */
    if (!v) m = 0;
    day[key] = { v: v, m: m, u: now };
    kid.u = now;
    ensureAudio();
    if (v && !wasOn) { chime('done'); try { playClip('done_good'); } catch (e) {} } else { chime('soft'); }
    touch();
    renderBoard(); updateDynamic(new Date());
    if (v && !wasOn) {
      const b = $$('#board .act-toggle').find(x => x.dataset.kid === kidId && x.dataset.toggle === key);
      if (b) { const rc = b.getBoundingClientRect(); starBurst(rc.left + rc.width / 2, rc.top + rc.height / 2); }
    }
    toast(kid.name + ' ' + spec.label + (v ? (' 오늘 O' + (m > 0 ? ' · ' + m + '분' : '') + '!') : ' 오늘 X · 취소했어요'));
  }

  /* AR · 1프로연산 개수 입력 모달 (+ V1.5.8 sw v29: 영어영상·토도원 O/X · 몇 분 입력 모달) */
  const learnUI = { kidId: '', kind: 'ar', value: 1, mode: 'learn', on: true, min: 0 };
  function toggleInfoHTML(on, min) {
    return '오늘 총 <b>' + min + '분</b> · ' + (on ? '<b>O</b> 했어요' : '<b>X</b> 안 했어요') + ' · 0P (노출 확인)';
  }
  function renderToggleModal() {
    const kid = kidById(learnUI.kidId), spec = TOGGLE_KINDS[learnUI.kind], body = $('#learnBody');
    if (!kid || !spec || !body) return;
    const on = !!learnUI.on, min = Math.max(0, Math.min(999, Math.floor(+learnUI.min || 0)));
    $('#learnTitle').innerHTML = FD.iconFromEmoji(kid.avatar || '🐰', 20) + ' ' + esc(kid.name) + ' ' + esc(actLabelsOf(kid)[learnUI.kind] || spec.label) + ' 기록';
    body.innerHTML =
      '<p class="learn-info" id="tgInfo">' + toggleInfoHTML(on, min) + '</p>' +
      '<div class="chip-row learn-quick tg-ox">' +
        '<button type="button" class="kchip lq' + (on ? ' on' : '') + '" data-tg-val="1" aria-pressed="' + (on ? 'true' : 'false') + '">O 했어요</button>' +
        '<button type="button" class="kchip lq' + (!on ? ' on' : '') + '" data-tg-val="0" aria-pressed="' + (!on ? 'true' : 'false') + '">X 안 했어요</button>' +
      '</div>' +
      '<div class="chip-row learn-quick tg-add">' +
        [10, 15, 20, 30].map(m => '<button type="button" class="kchip lq" data-tg-add="' + m + '">+' + m + '분</button>').join('') +
      '</div>' +
      '<label class="fld learn-num"><span>오늘 총 몇 분? (직접 고치기)</span><input id="toggleMin" type="number" min="0" max="999" step="1" inputmode="numeric" value="' + min + '" placeholder="0"></label>' +
      '<div class="chip-row tg-tools"><button type="button" class="kchip lq" data-tg-reset="1">0분 (초기화)</button><span class="tg-tip">여러 번 보면 +10분씩 더해 기록해요</span></div>' +
      '<div class="panel-foot"><button type="button" class="btn btn-soft" data-learn-cancel>취소</button><button type="button" class="btn btn-primary" data-learn-save>' + FD.icon('check', 14) + ' 저장</button></div>';
  }
  function openToggleModal(kidId, key) {
    if (!kidById(kidId) || !TOGGLE_KINDS[key]) return;
    learnUI.mode = 'toggle'; learnUI.kidId = kidId; learnUI.kind = key;
    learnUI.on = true; learnUI.min = toggleMinOf(kidById(kidId), todayKey(), key);
    renderToggleModal();
    const m = $('#learnModal'); if (m) m.hidden = false;
  }
  function renderLearnModal() {
    if (learnUI.mode === 'toggle') { renderToggleModal(); return; }
    const kid = kidById(learnUI.kidId), spec = LEARN_KINDS[learnUI.kind], body = $('#learnBody');
    if (!kid || !spec || !body) return;
    const tk = todayKey(), today = learnOf(kid, tk, learnUI.kind);
    const val = Math.max(1, Math.min(99, Math.floor(+learnUI.value || 1)));
    $('#learnTitle').innerHTML = FD.iconFromEmoji(kid.avatar || '🐰', 20) + ' ' + esc(kid.name) + ' ' + esc(actLabelsOf(kid)[learnUI.kind] || spec.label) + ' 기록';
    body.innerHTML =
      '<p class="learn-info">오늘 <b data-learn-today>' + today + '</b>개 · 개당 <b>+' + spec.per + 'P</b> · 지금까지 <b>' + (kid.points || 0) + 'P</b></p>' +
      '<div class="chip-row learn-quick"><button type="button" class="kchip lq" data-learn-quick="1">+1</button><button type="button" class="kchip lq" data-learn-quick="2">+2</button><button type="button" class="kchip lq" data-learn-quick="3">+3</button></div>' +
      '<label class="fld learn-num"><span>직접 입력 (개)</span><input id="learnNum" type="number" min="1" max="99" step="1" value="' + val + '"></label>' +
      '<p class="learn-preview" id="learnPreview">' + val + '개 저장 → +' + (val * spec.per) + 'P 적립</p>' +
      '<div class="panel-foot"><button type="button" class="btn btn-soft" data-learn-cancel>취소</button><button type="button" class="btn btn-primary" data-learn-save>' + FD.icon('check', 14) + ' 저장</button></div>';
  }
  function openLearnModal(kidId, kind) {
    if (!kidById(kidId) || !LEARN_KINDS[kind]) return;
    learnUI.mode = 'learn'; learnUI.kidId = kidId; learnUI.kind = kind; learnUI.value = 1;
    renderLearnModal();
    const m = $('#learnModal'); if (m) m.hidden = false;
    setTimeout(() => { const i = $('#learnNum'); if (i) { try { i.focus(); i.select(); } catch (e) {} } }, 30);
  }
  function closeLearnModal() {
    const m = $('#learnModal'); if (m) m.hidden = true;
    learnUI.kidId = ''; learnUI.mode = 'learn';
  }
  function saveLearnModal() {
    if (learnUI.mode === 'toggle') {
      const tinp = $('#toggleMin');
      const min = Math.max(0, Math.min(999, parseInt((tinp && tinp.value) || '0', 10) || 0));
      const tid = learnUI.kidId, tkey = learnUI.kind;
      const ton = (min > 0) ? true : !!learnUI.on;   /* 분이 1분 이상이면 자동 O */
      closeLearnModal();
      toggleKidFlag(tid, tkey, ton, ton ? min : 0);
      return;
    }
    const inp = $('#learnNum');
    const n = Math.max(1, Math.min(99, parseInt((inp && inp.value) || '1', 10) || 1));
    const kidId = learnUI.kidId, kind = learnUI.kind;
    closeLearnModal();
    addLearn(kidId, kind, n);
  }
  function refreshToggleMin() {
    const inp = $('#toggleMin'); if (!inp) return;
    const m = Math.max(0, Math.min(999, parseInt(inp.value || '0', 10) || 0));
    learnUI.min = m;
    if (m > 0 && !learnUI.on) { learnUI.on = true; syncToggleOxBtns(); }   /* 분을 넣으면 자동으로 O */
    const inf = $('#tgInfo'); if (inf) inf.innerHTML = toggleInfoHTML(learnUI.on, m);
  }
  function syncToggleOxBtns() {
    $$('#learnBody [data-tg-val]').forEach(b => {
      const on = b.dataset.tgVal === '1' ? !!learnUI.on : !learnUI.on;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function refreshLearnPreview() {
    const inp = $('#learnNum'), prev = $('#learnPreview'); if (!inp) return;
    const spec = LEARN_KINDS[learnUI.kind]; if (!spec) return;
    const n = Math.max(1, Math.min(99, parseInt(inp.value || '1', 10) || 1));
    learnUI.value = n;
    if (prev) prev.textContent = n + '개 저장 → +' + (n * spec.per) + 'P 적립';
    $$('#learnBody [data-learn-quick]').forEach(b => b.classList.toggle('on', +b.dataset.learnQuick === n));
  }

  /* 메모 · 편지 · 응원한줄 배너 */
  const CHEER_SAMPLE = '오늘도 우리 가족 화이팅! 하고 싶은 말이나 응원 한 줄을 남겨 보세요';
  function cheerText() {
    const s = String((state.family && state.family.cheer) || '').trim();
    return s || CHEER_SAMPLE;
  }
  function openCheerModal() {
    if (!isMomMode()) return;
    const body = $('#cheerBody'); if (!body) return;
    const cur = String((state.family && state.family.cheer) || '');
    body.innerHTML = '<p class="note">' + FD.icon('mail', 14) + ' 거실 화면 위 배너에 바로 보여요. 가족에게 남기고 싶은 메모·편지·응원 한 줄을 적어 주세요.</p>' +
      '<textarea id="cheerInput" class="cheer-input" maxlength="160" rows="3" placeholder="' + esc(CHEER_SAMPLE) + '">' + esc(cur) + '</textarea>' +
      '<div class="panel-foot"><button type="button" class="btn btn-soft" data-cheer-clear>비우기</button><span class="grow"></span><button type="button" class="btn btn-soft" data-cheer-cancel>취소</button><button type="button" class="btn btn-primary" data-cheer-save>' + FD.icon('check', 14) + ' 저장</button></div>';
    const m = $('#cheerModal'); if (m) m.hidden = false;
    setTimeout(() => { const ta = $('#cheerInput'); if (ta) { try { ta.focus(); } catch (e) {} } }, 30);
  }
  function closeCheerModal() { const m = $('#cheerModal'); if (m) m.hidden = true; }
  function saveCheer(text) {
    state.family.cheer = String(text || '').trim().slice(0, 160);
    state.family.cheerU = Date.now();
    state.family.u = state.family.cheerU;
    closeCheerModal();
    touch();
    lastBannerText = '';
    updateBanner(new Date());
    toast(state.family.cheer ? '메모 · 편지 · 응원한줄을 배너에 올렸어요' : '배너를 예시 문구로 되돌렸어요');
  }

  /* V1.6 (sw v24) · 주간 일정 가로 7칸 바 (월~일) + 엄마 모드 편집 모달 */
  const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];   // 표시 순서: 월~일 (key 는 0=일..6=토)
  const WEEK_KO = ['일', '월', '화', '수', '목', '금', '토'];
  function weeklyHighlights() {
    if (!state.family.weeklyHighlights || typeof state.family.weeklyHighlights !== 'object') {
      state.family.weeklyHighlights = { 0: '', 1: '', 2: '', 3: '', 4: '', 5: '', 6: '' };
    }
    return state.family.weeklyHighlights;
  }
  function renderWeekBar() {
    const el = $('#weekBar'); if (!el) return;
    const hl = weeklyHighlights();
    const today = new Date().getDay();
    let h = '<span class="wb-label">' + FD.icon('calendar', 14) + ' <b>주간일정</b></span><div class="wb-days">';
    WEEK_ORDER.forEach(d => {
      const v = String(hl[d] == null ? '' : hl[d]).trim();
      const on = d === today;
      h += '<button type="button" class="wb-cell' + (on ? ' today' : '') + (v ? ' has' : '') + '" data-wb-day="' + d + '"' + (on ? ' aria-current="date"' : '') + ' title="' + esc(WEEK_KO[d] + '요일 주간일정' + (v ? ' · ' + v : '')) + '" aria-label="' + esc(WEEK_KO[d] + '요일 주간일정 ' + (v || '비어 있음')) + '">' +
        '<span class="wb-d">' + WEEK_KO[d] + '</span><span class="wb-t">' + esc(v) + '</span></button>';
    });
    h += '</div>';
    el.innerHTML = h;
    el.setAttribute('data-week-ready', '1');
  }
  function renderWeekModal() {
    const body = $('#weekBody'); if (!body) return;
    const hl = weeklyHighlights();
    const today = new Date().getDay();
    const ph = { 1: '예: 방학식', 2: '예: 소아과', 3: '', 4: '', 5: '예: 캠핑', 6: '', 0: '' };
    let h = '<p class="note">' + FD.icon('info', 13) + ' 이번 주 월~일 한 줄씩 적어 두면 화면 위 <b>주간일정</b> 바에 바로 보여요. 비워 둔 칸은 은은하게 비어 있어요.</p><div class="wk-edit-list">';
    WEEK_ORDER.forEach(d => {
      h += '<label class="wk-edit-row' + (d === today ? ' today' : '') + '"><span class="wk-edit-day">' + WEEK_KO[d] + (d === today ? ' <small>오늘</small>' : '') + '</span>' +
        '<input type="text" data-wk-day="' + d + '" maxlength="16" value="' + esc(hl[d] || '') + '" placeholder="' + esc(ph[d] || '한 줄 메모') + '" aria-label="' + WEEK_KO[d] + '요일 주간일정"></label>';
    });
    h += '</div><div class="panel-foot"><button type="button" class="btn btn-soft" data-wk-clear>비우기</button><span class="grow"></span><button type="button" class="btn btn-soft" data-wk-cancel>취소</button><button type="button" class="btn btn-primary" data-wk-save>' + FD.icon('check', 14) + ' 저장</button></div>';
    body.innerHTML = h;
    const m = $('#weekModal'); if (m) m.hidden = false;
    setTimeout(() => { const i = $('#weekBody [data-wk-day="' + today + '"]') || $('#weekBody [data-wk-day]'); if (i) { try { i.focus(); } catch (e) {} } }, 30);
  }
  function openWeekModal() {
    if (!isMomMode()) return;
    renderWeekModal();
  }
  function closeWeekModal() { const m = $('#weekModal'); if (m) m.hidden = true; }
  function saveWeekModal() {
    const nx = { 0: '', 1: '', 2: '', 3: '', 4: '', 5: '', 6: '' };
    let filled = 0;
    $$('#weekBody [data-wk-day]').forEach(inp => {
      const v = String(inp.value || '').trim().slice(0, 16);
      nx[inp.dataset.wkDay] = v;
      if (v) filled++;
    });
    const ts = Date.now();
    state.family.weeklyHighlights = nx;
    state.family.weeklyHighlightsU = ts;
    state.family.u = ts;
    closeWeekModal();
    touch();
    renderWeekBar();
    toast(filled ? '주간 일정을 저장했어요 (' + filled + '개)' : '주간 일정을 비웠어요');
  }

  /* 화면구성 팝오버 [둘 다 | 첫째 | 둘째] */
  /* V1.6: 화면구성 = 주제 체크박스 (주간일정 · 복장&준비물 · 아빠 · 엄마 · 첫째 · 둘째) — 기기별 localStorage.fd_layout_sections_v1 */
  const LAYOUT_KEY = 'fd_layout_sections_v1';
  const LAYOUT_KEYS = ['weekly', 'supplies', 'dad', 'mom', 'k1', 'k2'];
  let layoutSections = { weekly: true, supplies: true, dad: true, mom: true, k1: true, k2: true };
  function loadLayoutSections() {
    try {
      const j = JSON.parse(localStorage.getItem(LAYOUT_KEY) || 'null');
      if (j && typeof j === 'object') {
        layoutSections = { weekly: j.weekly !== false, supplies: j.supplies !== false, dad: j.dad !== false, mom: j.mom !== false, k1: j.k1 !== false, k2: j.k2 !== false };
      }
    } catch (e) {}
  }
  function saveLayoutSections() { try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(layoutSections)); } catch (e) {} }
  function sectionOn(key) { return layoutSections[key] !== false; }
  function layoutOnCount() { return LAYOUT_KEYS.filter(sectionOn).length; }
  function viewLabel() {
    const on = LAYOUT_KEYS.filter(sectionOn);
    if (on.length >= LAYOUT_KEYS.length) return '전체';
    if (on.length === 1) {
      if (on[0] === 'weekly') return '주간일정';
      if (on[0] === 'supplies') return '준비물';
      if (on[0] === 'dad') return '아빠';
      if (on[0] === 'mom') return '엄마';
      if (on[0] === 'k1') return (state.kids[0] && state.kids[0].name) || '첫째';
      return (state.kids[1] && state.kids[1].name) || '둘째';
    }
    return on.length + '개';
  }
  function applyLayoutSections() {
    const appEl = $('#app');
    const leftOn = sectionOn('supplies') || sectionOn('dad') || sectionOn('mom');
    if (appEl) {
      appEl.classList.toggle('lay-no-week', !sectionOn('weekly'));
      appEl.classList.toggle('lay-no-sup', !sectionOn('supplies'));
      appEl.classList.toggle('lay-no-dad', !sectionOn('dad'));
      appEl.classList.toggle('lay-no-mom', !sectionOn('mom'));
      appEl.classList.toggle('lay-no-left', !leftOn);
      appEl.classList.toggle('lay-no-k1', !sectionOn('k1'));
      appEl.classList.toggle('lay-no-k2', !sectionOn('k2'));
      appEl.classList.toggle('lay-no-kids', !(sectionOn('k1') || sectionOn('k2')));
    }
    const k1on = sectionOn('k1') && !!kidById('k1'), k2on = sectionOn('k2') && !!kidById('k2');
    const want = (k1on && k2on) ? 'all' : (k1on ? 'k1' : (k2on ? 'k2' : 'all'));
    if (want !== viewMode) { viewMode = want; saveViewMode(); }
    applyViewMode();
    updateLayoutBtn();
  }
  function toggleLayoutSection(key) {
    if (!layoutSections.hasOwnProperty(key)) return;
    if (sectionOn(key) && layoutOnCount() <= 1) { toast('화면구성은 최소 1개는 켜 둬야 해요'); return; }
    layoutSections[key] = !sectionOn(key);
    saveLayoutSections();
    applyLayoutSections();
    renderLayoutPop();
  }
  function renderLayoutPop() {
    const pop = $('#layoutPop'); if (!pop) return;
    const chk = k => '<span class="lp-box" aria-hidden="true">' + (sectionOn(k) ? FD.icon('check', 12) : '') + '</span>';
    const item = (k, ic, label) => '<button type="button" class="lp-item lp-check' + (sectionOn(k) ? ' on' : '') + '" data-lay="' + esc(k) + '" role="menuitemcheckbox" aria-checked="' + (sectionOn(k) ? 'true' : 'false') + '">' + chk(k) + ic + ' ' + label + '</button>';
    let h = '<div class="lp-title">화면구성 <span class="lp-hint">볼 주제를 체크</span></div>';
    h += item('weekly', FD.icon('calendar', 15), '주간일정');
    h += item('supplies', FD.icon('backpack', 15), '복장&amp;준비물');
    h += item('dad', FD.icon('dad', 15), '아빠');
    h += item('mom', FD.icon('mom', 15), '엄마');
    state.kids.slice(0, 2).forEach(k => { h += item(k.id, FD.iconFromEmoji(k.avatar || '🐰', 15), esc(k.name)); });
    pop.innerHTML = h;
  }
  function updateLayoutBtn() {
    const b = $('#btnLayout'); if (!b) return;
    const pop = $('#layoutPop');
    b.innerHTML = '<span class="tb-ico">' + FD.icon('layout', 15) + '</span><span class="tb-txt">화면구성</span><span class="hbtn-sub" data-layout-cur>' + esc(viewLabel()) + '</span>';
    b.setAttribute('aria-expanded', (pop && !pop.hidden) ? 'true' : 'false');
  }
  function setLayoutPop(open) {
    const pop = $('#layoutPop'); if (!pop) return;
    if (open) renderLayoutPop();
    pop.hidden = !open;
    updateLayoutBtn();
  }

  function getDeviceId() {
    let id = '';
    try { id = localStorage.getItem(DEVICE_KEY) || ''; } catch (e) {}
    if (!id) { id = 'dev-' + Math.random().toString(36).slice(2, 10); try { localStorage.setItem(DEVICE_KEY, id); } catch (e) {} }
    return id;
  }

  function loadState() {
    let raw = null;
    try { raw = localStorage.getItem(STORAGE_KEY); } catch (e) {}
    if (raw) {
      try { state = normalizeState(JSON.parse(raw)); } catch (e) { state = normalizeState(makeDefaultState()); }
    } else {
      state = normalizeState(makeDefaultState());
      state.meta.updatedAt = Date.now();
    }
    state.meta.deviceId = getDeviceId();
    syncMomDoneDay();
    saveLocal();
  }

  function saveLocal() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
  }
  function touch() {
    // rev 는 항상 이전 값보다 커지게(다른 기기 시계가 조금 늦어도 최신 변경이 이기도록)
    state.meta.updatedAt = Math.max(Date.now(), (state.meta.updatedAt || 0) + 1);
    saveLocal();
    syncSchedulePush();
  }
  function pts() { return Math.max(1, Math.round(+state.settings.pointsPerDone || 10)); }
  function kidById(id) { return state.kids.find(k => k.id === id) || null; }

  /* 날짜 변경(자정) · 모드 변경 · 루틴 편집 때 오늘의 하루 루틴을 다시 합성 */
  let lastSynthKey = '';
  function ensureDayMode(now, force) {
    now = now || new Date();
    const tk = todayKey(now);
    const mi = FD.resolveMode(tk, state.settings.scheduleMode, state.family);
    const key = tk + '|' + state.settings.scheduleMode + '|' + mi.mode + '|' + mi.label + '|' + (mi.autoWhy || '');
    if (!force && key === lastSynthKey) return false;
    lastSynthKey = key;
    state.kids.forEach(kid => {
      FD.rebuildKid(kid, tk, state.settings.scheduleMode, state.family);
      const run = state.running[kid.id];
      if (run && !kid.routines.some(r => r.id === run.rid)) delete state.running[kid.id];
    });
    return true;
  }

  /* ---------------- routine helpers ---------------- */
  function rStart(r) { return toMin(r.time); }
  function rEnd(r) { return Math.min(1440, rStart(r) + Math.max(1, +r.min || 1)); }
  function isDone(r, tk) { return state.settings.resetDaily ? (r.doneOn === tk) : !!r.doneOn; }

  function routineState(kid, now) {
    const tk = todayKey(now);
    const m = now.getHours() * 60 + now.getMinutes();
    const rs = kid.routines.slice().sort((a, b) => rStart(a) - rStart(b));
    const run = state.running[kid.id] || null;
    const running = run ? (rs.find(r => r.id === run.rid) || null) : null;
    let cur = null;
    rs.forEach(r => { if (!isDone(r, tk) && m >= rStart(r) && m < rEnd(r)) cur = r; });
    let next = null;
    for (let i = 0; i < rs.length; i++) { if (!isDone(rs[i], tk) && rStart(rs[i]) > m) { next = rs[i]; break; } }
    const doneCount = rs.filter(r => isDone(r, tk)).length;
    return { sorted: rs, cur: cur, next: next, running: running, doneCount: doneCount, total: rs.length };
  }

  /* ---------------- sound ---------------- */
  let ac = null;
  function ensureAudio() {
    if (!state.settings.sound) return null;
    try {
      if (!ac) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return null;
        ac = new Ctx();
      }
      if (ac.state === 'suspended') ac.resume().catch(() => {});
    } catch (e) { return null; }
    return ac;
  }
  function aNote(ctx, freq, t0, dur, vol, type) {
    try {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type || 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(ctx.destination);
      o.start(t0); o.stop(t0 + dur + 0.05);
    } catch (e) {}
  }
  function chime(kind) {
    const ctx = ensureAudio(); if (!ctx) return;
    const t = ctx.currentTime + 0.03;
    if (kind === 'start') {
      // 게임 스타트: 짧고 경쾌한 상승 3음 아르페지오 (미-라-미)
      [659.25, 880, 1318.51].forEach((f, i) => aNote(ctx, f, t + i * 0.075, 0.18 + i * 0.08, 0.11, 'triangle'));
    }
    else if (kind === 'cheer') {
      // 5분 경과 응원: 부드러운 게임 딩동
      aNote(ctx, 880, t, 0.16, 0.11, 'sine');
      aNote(ctx, 1174.66, t + 0.13, 0.28, 0.11, 'sine');
    } else if (kind === 'hurry') {
      // 3분 남음 독촉(허리업!): 또박또박 두 번 울리는 알림 (라-미)
      aNote(ctx, 987.77, t, 0.15, 0.12, 'triangle');
      aNote(ctx, 1318.51, t + 0.14, 0.2, 0.12, 'triangle');
      aNote(ctx, 987.77, t + 0.4, 0.15, 0.12, 'triangle');
      aNote(ctx, 1318.51, t + 0.54, 0.3, 0.12, 'triangle');
    } else if (kind === 'sprint') {
      // 1분 남음 마지막 스퍼트: 빠른 딩동딩
      aNote(ctx, 1046.5, t, 0.13, 0.12, 'triangle');
      aNote(ctx, 1318.51, t + 0.11, 0.13, 0.12, 'triangle');
      aNote(ctx, 1567.98, t + 0.22, 0.26, 0.11, 'triangle');
    }
    else if (kind === 'done') {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => aNote(ctx, f, t + i * 0.085, 0.5, 0.12, 'triangle'));
      aNote(ctx, 1318.5, t + 0.4, 0.7, 0.07, 'triangle');
    } else if (kind === 'timer') {
      [0, 0.55].forEach(k => { aNote(ctx, 880, t + k, 0.9, 0.16); aNote(ctx, 1318.5, t + k, 0.55, 0.07); });
    } else if (kind === 'mom') {
      // 엄마 일정 전용 맑은 차임벨: 따뜻한 감쇠 벨톤 (도-미-솔-높은도 · sine, 아이들 triangle 게임음과 구분)
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => aNote(ctx, f, t + i * 0.17, 1.0 + i * 0.16, 0.12, 'sine'));
    } else if (kind === 'premission') {
      // V1.5.13 (sw v34): 미션 5분 전 알림 — 부드러운 3음 딩동딩 (솔-시-높은레 · sine) → 뒤이어 pre_mission.mp3
      [783.99, 987.77, 1174.66].forEach((f, i) => aNote(ctx, f, t + i * 0.1, 0.24, 0.1, 'sine'));
    } else if (kind === 'soft') { aNote(ctx, 440, t, 0.16, 0.07); }
  }
  function pickKoVoice() {
    try {
      const synth = window.speechSynthesis;
      const vs = (synth && synth.getVoices) ? synth.getVoices() : null;
      if (!vs || !vs.length) return null;
      let ko = null;
      for (let i = 0; i < vs.length; i++) { if (/^ko([-_]KR)?$/i.test(String(vs[i].lang || ''))) { ko = vs[i]; break; } }
      if (!ko) { for (let i = 0; i < vs.length; i++) { if (/^ko/i.test(String(vs[i].lang || ''))) { ko = vs[i]; break; } } }
      return ko || null;
    } catch (e) { return null; }
  }
  function speak(text) {
    if (!state.settings.sound || !state.settings.tts) return false;
    try {
      if (!('speechSynthesis' in window) || !window.speechSynthesis) return false;
      const synth = window.speechSynthesis;
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'ko-KR'; u.rate = 1.08; u.pitch = 1.05;
      const kv = pickKoVoice();
      if (kv) u.voice = kv;
      // 모바일·태블릿 정책상 사용자 클릭 핸들러 안에서 동기적으로 cancel → speak
      synth.cancel();
      synth.speak(u);
      return true;
    } catch (e) { return false; }
  }

  /* ---------------- 게임 톤 음성 클립 (speech CLI 음성 · audio/*.mp3) ---------------- */
  const VOICE_CLIPS = {
    start_letsgo: './audio/start_letsgo.mp3',
    start_start: './audio/start_start.mp3',
    start_go: './audio/start_go.mp3',
    start_go2: './audio/start_go2.mp3',
    start_restart: './audio/start_restart.mp3',
    cheer_hurry: './audio/cheer_hurry.mp3',
    cheer_fight: './audio/cheer_fight.mp3',
    cheer_spurt: './audio/cheer_spurt.mp3',
    end_timeup: './audio/end_timeup.mp3',
    end_finish: './audio/end_finish.mp3',
    done_clear: './audio/done_clear.mp3',
    done_good: './audio/done_good.mp3',
    done_best: './audio/done_best.mp3',
    done_perfect: './audio/done_perfect.mp3',
    done_allclear: './audio/done_allclear.mp3',
    mom_pickup_30: './audio/mom_pickup_30.mp3',
    mom_drop_10: './audio/mom_drop_10.mp3',
    mom_alert: './audio/mom_alert.mp3',
    pre_mission: './audio/pre_mission.mp3'
  };
  /* 모든 랜덤 멘트 풀이 실제 MP3 클립에 1:1로 연결 (TTS 폴백으로 가는 문구 0건) */
  const LINE_CLIPS = {
    '레츠고!': 'start_letsgo', '스타트!': 'start_start', '출발!': 'start_go', '고!': 'start_go2',
    '다시 출발!': 'start_restart',
    '허리업!': 'cheer_hurry', '힘내!': 'cheer_fight', '스퍼트!': 'cheer_spurt',
    '타임업!': 'end_timeup', '끝!': 'end_finish',
    '클리어!': 'done_clear', '굿!': 'done_good', '최고!': 'done_best',
    '퍼펙트!': 'done_perfect', '올클리어!': 'done_allclear'
  };
  const clipEls = {};
  let mediaUnlocked = false;
  function preloadVoiceClips() {
    Object.keys(VOICE_CLIPS).forEach(k => {
      try {
        const a = new Audio();
        a.preload = 'auto';
        a.src = VOICE_CLIPS[k];
        try { a.load(); } catch (e) {}
        clipEls[k] = a;
      } catch (e) {}
    });
  }
  function unlockMediaOnce() {
    if (mediaUnlocked) return;
    mediaUnlocked = true;
    try {
      // 첫 터치에서 무음 짧은 오디오를 재생해 모바일 자동 재생 잠금을 풀어 둠 (이후 타이머 발동 때도 소리 재생 가능)
      const a = new Audio('data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAgD4AAAB9AAACABAAZGF0YQAAAAA=');
      a.muted = true;
      const p = a.play(); if (p && p.catch) p.catch(() => {});
    } catch (e) {}
  }
  function playClip(key, delayMs) {
    if (!state.settings.sound) return false;
    const a = clipEls[key]; if (!a) return false;
    const go = () => {
      try {
        try { a.pause(); } catch (e) {}
        try { if (a.readyState > 0) a.currentTime = 0; } catch (e) {}
        a.muted = false;
        const p = a.play();
        if (p && p.catch) p.catch(() => {});
      } catch (e) {}
    };
    /* V1.5.13 (sw v34): delayMs — 차임이 먼저 울린 뒤 이어서 재생 (미션 5분 전 알림) */
    if (delayMs > 0) { setTimeout(go, delayMs); return true; }
    go();
    return true;
  }
  /* 짧은 게임 톤 음성 한 줄: MP3 클립이 있으면 클립, 없으면 짧은 TTS 폴백 */
  function voiceLine(text) {
    if (!state.settings.sound || !state.settings.tts) return;
    const key = LINE_CLIPS[text];
    if (key && clipEls[key] && playClip(key)) return;
    speak(text);
  }

  /* ---------------- toast / stars ---------------- */
  let toastTimer = null;
  let toastActionFn = null;
  function toast(msg, opts) {
    const t = $('#toast'); if (!t) return;
    clearTimeout(toastTimer);
    opts = opts || {};
    if (opts.actionLabel && typeof opts.onAction === 'function') {
      toastActionFn = opts.onAction;
      t.innerHTML = '<span class="toast-msg">' + esc(msg) + '</span><button type="button" class="toast-act" id="toastAct">' + esc(opts.actionLabel) + '</button>';
      t.classList.add('on', 'has-action');
      toastTimer = setTimeout(() => { t.classList.remove('on', 'has-action'); toastActionFn = null; }, opts.duration || 6000);
    } else {
      toastActionFn = null;
      t.innerHTML = '<span class="toast-msg">' + esc(msg) + '</span>';
      t.classList.add('on'); t.classList.remove('has-action');
      toastTimer = setTimeout(() => t.classList.remove('on'), 2400);
    }
  }
  function starBurst(x, y) {
    const ico = ['star', 'sparkle', 'heart', 'star'];
    for (let i = 0; i < 7; i++) {
      const s = document.createElement('span');
      s.className = 'star-fly'; s.innerHTML = FD.icon(ico[i % 4], 22);
      s.style.left = (x + (Math.random() * 70 - 35)) + 'px';
      s.style.top = (y + (Math.random() * 14 - 7)) + 'px';
      s.style.animationDelay = (i * 45) + 'ms';
      document.body.appendChild(s);
      setTimeout(() => s.remove(), 1500);
    }
  }

  /* ---------------- dial SVG ---------------- */
  function polar(cx, cy, r, deg) { const a = deg * Math.PI / 180; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; }
  function arcPath(cx, cy, R, RIN, a0, a1) {
    const span = a1 - a0;
    if (span <= 0.05) return '';
    if (span >= 359.5) {
      return 'M ' + cx + ' ' + (cy - R) + ' A ' + R + ' ' + R + ' 0 1 1 ' + (cx - 0.01) + ' ' + (cy - R) +
        ' L ' + (cx - 0.01) + ' ' + (cy - RIN) + ' A ' + RIN + ' ' + RIN + ' 0 1 0 ' + cx + ' ' + (cy - RIN) + ' Z';
    }
    let b0 = a0 + 0.7, b1 = a1 - 0.7;
    if (b1 <= b0) { b0 = a0; b1 = a1; }
    const p0 = polar(cx, cy, R, b0), p1 = polar(cx, cy, R, b1), p2 = polar(cx, cy, RIN, b1), p3 = polar(cx, cy, RIN, b0);
    const large = (b1 - b0) > 180 ? 1 : 0;
    return 'M ' + p0[0].toFixed(2) + ' ' + p0[1].toFixed(2) + ' A ' + R + ' ' + R + ' 0 ' + large + ' 1 ' + p1[0].toFixed(2) + ' ' + p1[1].toFixed(2) +
      ' L ' + p2[0].toFixed(2) + ' ' + p2[1].toFixed(2) + ' A ' + RIN + ' ' + RIN + ' 0 ' + large + ' 0 ' + p3[0].toFixed(2) + ' ' + p3[1].toFixed(2) + ' Z';
  }
  function dialSVG(kid) {
    return FD.dialSVG(kid, kid.routines, new Date());
  }

  /* ---------------- render: tabs / board ---------------- */
  /* 보기 토글 [둘 다 | 첫째 | 둘째] — 기기별 저장 · 한 아이만 골라 크게 보기 */
  function renderViewBar() {
    const bar = $('#viewBar');
    if (!bar) { updateLayoutBtn(); return; }
    if (!viewModeValid(viewMode)) { viewMode = 'all'; saveViewMode(); }
    if (state.kids.length < 2) { bar.innerHTML = ''; bar.hidden = true; return; }
    bar.hidden = false;
    const momOn = state.ui.activeTab === 'mom';
    const famOn = state.ui.activeTab === 'family';
    const allOn = viewMode === 'all' && !momOn && !famOn;
    let h = '<span class="vb-lbl">' + FD.icon('eyes', 15) + ' 보기</span><div class="vb-seg" role="tablist" aria-label="아이 보기 선택">';
    h += '<button type="button" class="vbbtn vb-all' + (allOn ? ' on' : '') + '" data-view="all" role="tab" aria-selected="' + (allOn ? 'true' : 'false') + '">' + (state.kids.length === 2 ? '둘 다' : '전체') + '</button>';
    state.kids.forEach(k => {
      const on = viewMode === k.id && !momOn && !famOn;
      h += '<button type="button" class="vbbtn vb-kid' + (on ? ' on' : '') + '" data-view="' + esc(k.id) + '" role="tab" aria-selected="' + (on ? 'true' : 'false') + '"><span class="vb-av" aria-hidden="true">' + FD.iconFromEmoji(k.avatar || '', 15) + '</span>' + esc(k.name) + '</button>';
    });
    /* 세로·폰 전용 통합 탭 (가로에선 CSS로 숨김): 가족·엄마 탭을 이 한 줄에 합쳐 중복 탭 제거 */
    h += '<button type="button" class="vbbtn vb-mom' + (momOn ? ' on' : '') + '" data-view="mom" role="tab" aria-selected="' + (momOn ? 'true' : 'false') + '"><span class="vb-av" aria-hidden="true">' + FD.icon('mom', 15) + '</span>엄마</button>';
    h += '<button type="button" class="vbbtn vb-fam' + (famOn ? ' on' : '') + '" data-view="family" role="tab" aria-selected="' + (famOn ? 'true' : 'false') + '"><span class="vb-av" aria-hidden="true">' + FD.icon('home', 15) + '</span>가족</button>';
    h += '</div>';
    bar.innerHTML = h;
  }
  function applyViewMode() {
    const board = $('#board'); if (!board) return;
    const single = viewMode !== 'all' && viewModeValid(viewMode);
    board.classList.toggle('view-single', single);
    document.body.classList.toggle('view-single-on', single);
    board.dataset.view = single ? viewMode : 'all';
    $$('#board .kidcol').forEach(col => col.classList.toggle('view-on', single && col.dataset.kid === viewMode));
    updateLayoutBtn();
  }
  function setFamilyTab() {
    if (state.ui.activeTab !== 'family' && state.ui.activeTab !== 'mom') state.ui.lastTab = state.ui.activeTab;
    state.ui.activeTab = 'family';
    saveLocal();
    renderTabs(); renderBoard(); renderSupplies(); renderFamilyPanel(); renderMomPanel(); renderFamilyBar(); updateDynamic(new Date());
  }
  function setViewMode(mode) {
    if (!viewModeValid(mode)) mode = 'all';
    viewMode = mode;
    saveViewMode();
    if (mode !== 'all') {
      state.ui.activeTab = mode;
      state.ui.lastTab = mode;
    } else if (state.ui.activeTab === 'family' || state.ui.activeTab === 'mom') {
      state.ui.activeTab = (state.ui.lastTab && state.kids.some(k => k.id === state.ui.lastTab)) ? state.ui.lastTab : (state.kids[0] ? state.kids[0].id : 'k1');
    }
    saveLocal();
    renderTabs(); renderBoard(); renderSupplies(); renderFamilyPanel(); renderMomPanel(); renderFamilyBar(); updateDynamic(new Date());
  }

  function renderTabs() {
    const box = $('#kidTabs'); if (!box) { updateLayoutBtn(); return; }
    if (state.ui.activeTab !== 'family' && state.ui.activeTab !== 'mom' && !state.kids.some(k => k.id === state.ui.activeTab)) {
      state.ui.activeTab = state.kids[0] ? state.kids[0].id : 'family';
    }
    let h = '';
    state.kids.forEach(k => {
      const c = KID_COLORS[k.color] || KID_COLORS.butter;
      const on = state.ui.activeTab === k.id && viewMode === k.id;   // 가로 단독 보기·둘 다와 중복 강조 방지
      h += '<button type="button" class="tab' + (on ? ' on' : '') + '" data-tab="' + esc(k.id) + '" style="--kc:' + c.main + '"><span class="tab-av">' + FD.iconFromEmoji(k.avatar, 17) + '</span><span>' + esc(k.name) + '</span></button>';
    });
    h += '<button type="button" class="tab' + (state.ui.activeTab === 'mom' ? ' on' : '') + '" data-tab="mom" style="--kc:#F4B79F"><span class="tab-av">' + FD.icon('mom', 17) + '</span><span>엄마</span></button>';
    h += '<button type="button" class="tab' + (state.ui.activeTab === 'family' ? ' on' : '') + '" data-tab="family" style="--kc:#F6DA7F"><span class="tab-av">' + FD.icon('home', 17) + '</span><span>가족</span></button>';
    box.innerHTML = h;
    renderViewBar();
  }

  function routRowHTML(r) {
    const cat = r.category || FD.inferCategory(r.title);
    /* V1.5.10 (sw v31): 시간 옆 작은 카테고리 점(rt-cat) 삭제 — [시간] [제목]만 */
    /* V1.5.11 (sw v32): 시작·완료 두 버튼 → 단일 진행 버튼(.rt-act) 하나 — START → 아이콘 → CLEAR (상태는 updateDynamic 이 바꾼다) */
    return '<li class="rt" data-rid="' + esc(r.id) + '" data-cat="' + esc(cat) + '" data-source="' + esc(r.source || '') + '">' +
      /* V1.5.10 (sw v31): 시간·제목 영역(.rt-head)을 누르면 미션 상세 팝업 — 단일 버튼과 분리 */
      '<div class="rt-head" data-mission-open="1" role="button" tabindex="0" aria-label="' + esc(r.title) + ' 전체 내용 보기">' +
        '<span class="rt-time">' + esc(r.time) + '</span>' +
        '<span class="rt-phase" data-phase="' + esc(r.source || 'day') + '" title="' + esc(r.sourceLabel || '요일 루틴') + '">' + esc(({morning:'아침',day:'요일',evening:'저녁',vacation:'방학',temp:'임시'})[r.source] || '요일') + '</span>' +
        '<span class="rt-title">' + esc(r.title) +
          (r.linkedSupplyId ? '<span class="rt-link" title="준비물과 연결됨">' + FD.icon('backpack', 12) + '</span>' : '') +
          (r.adjusted ? '<span class="rt-ex" title="이 요일 예외 적용됨">' + FD.icon('pencil', 11) + '</span>' : '') +
          (r.source === 'temp' ? '<span class="rt-temp" title="임시 일정">' + FD.icon('pin', 11) + '</span>' : '') +
        '</span>' +
      '</div>' +
      '<div class="rt-foot">' +
        '<span class="rt-meta"><span class="rt-min">' + (+r.min || 0) + '분</span><span class="rt-timer" hidden>00:00</span></span>' +
        '<span class="rt-btns">' +
          '<button class="rt-undo" type="button" data-act="undo" aria-label="' + esc(r.title) + ' 완료 취소" title="완료 취소 (포인트도 차감)"><span class="rt-lbl">↩ 취소</span></button>' +
          '<button class="rt-act rt-todo" type="button" data-act="start" aria-label="' + esc(r.title) + ' 시작"><span class="rt-lbl">' + FD.icon('play', 13) + ' START</span></button>' +
        '</span>' +
      '</div>' +
      '<i class="rt-bar"><b></b></i>' +
      '</li>';
  }

  function actGridHTML(kid, kidIdx) {
    const tk = todayKey();
    const tb = FD.bookCounts(kid, tk);
    const al = actLabelsOf(kid);
    const isFirst = kidIdx === 0;
    let row2 = '';
    if (isFirst) {
      const arN = learnOf(kid, tk, 'ar'), calcN = learnOf(kid, tk, 'calc');
      row2 = '<button type="button" class="actbtn act-learn act-ar" data-learn="ar" data-kid="' + esc(kid.id) + '" aria-label="' + esc(kid.name + ' ' + al.ar + ' 개수 기록') + '">' +
          '<span class="act-ico" aria-hidden="true">' + FD.icon('ar', 24) + '</span>' +
          '<span class="act-txt"><span class="act-head"><b class="act-title">' + esc(al.ar) + '</b><span class="act-pts' + (arN > 0 ? ' on' : '') + '" data-learn-earn="ar">+' + (arN * 1) + 'P</span></span><span class="act-sub">오늘 <b data-learn-today="ar">' + arN + '</b>개 (권당 +1P)</span></span>' +
        '</button>' +
        '<button type="button" class="actbtn act-learn act-calc" data-learn="calc" data-kid="' + esc(kid.id) + '" aria-label="' + esc(kid.name + ' ' + al.calc + ' 개수 기록') + '">' +
          '<span class="act-ico" aria-hidden="true">' + FD.icon('calc', 24) + '</span>' +
          '<span class="act-txt"><span class="act-head"><b class="act-title">' + esc(al.calc) + '</b><span class="act-pts' + (calcN > 0 ? ' on' : '') + '" data-learn-earn="calc">+' + (calcN * 5) + 'P</span></span><span class="act-sub">오늘 <b data-learn-today="calc">' + calcN + '</b>개 (클리어 +5P)</span></span>' +
        '</button>';
    } else {
      ['video', 'todo'].forEach(k => {
        const spec = TOGGLE_KINDS[k], on = toggleOn(kid, tk, k), tgm = toggleMinOf(kid, tk, k);
        row2 += '<button type="button" class="actbtn act-toggle act-' + k + (on ? ' on' : '') + '" data-toggle="' + k + '" data-kid="' + esc(kid.id) + '" data-toggle-open="1" aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + esc(kid.name + ' ' + (al[k] || spec.label) + ' 오늘 O/X · 오늘 총 몇 분 기록') + '">' +
          '<span class="act-ico" aria-hidden="true">' + FD.icon(spec.icon, 24) + '</span>' +
          '<span class="act-txt"><span class="act-head"><b class="act-title">' + esc(al[k] || spec.label) + '</b><span class="act-pts act-ox' + (on ? ' on' : '') + '" data-toggle-pill="' + k + '" aria-hidden="true">' + (on ? 'O' : 'X') + '</span></span><span class="act-sub">오늘 총 <b data-toggle-total="' + k + '">' + tgm + '</b>분</span></span>' +
        '</button>';
      });
    }
    return '<div class="actgrid" role="group" aria-label="' + esc(kid.name) + ' 기록 버튼">' +
      '<button type="button" class="actbtn act-book act-ko" data-book-add="ko" aria-label="' + esc(kid.name + ' ' + al.ko + ' 1권 추가 (+1P)') + '">' +
        '<span class="act-ico" aria-hidden="true">' + FD.icon('bookKo', 24) + '</span>' +
        '<span class="act-txt"><span class="act-head"><b class="act-title">' + esc(al.ko) + '</b><span class="act-pts' + (tb.ko > 0 ? ' on' : '') + '" data-book-earn="ko">+' + tb.ko + 'P</span></span><span class="act-sub">오늘 <b data-book-today="ko">' + tb.ko + '</b>권 (권당 +1P)</span></span>' +
      '</button>' +
      '<button type="button" class="actbtn act-book act-en" data-book-add="en" aria-label="' + esc(kid.name + ' ' + al.en + ' 1권 추가 (+1P)') + '">' +
        '<span class="act-ico" aria-hidden="true">' + FD.icon('bookEn', 24) + '</span>' +
        '<span class="act-txt"><span class="act-head"><b class="act-title">' + esc(al.en) + '</b><span class="act-pts' + (tb.en > 0 ? ' on' : '') + '" data-book-earn="en">+' + tb.en + 'P</span></span><span class="act-sub">오늘 <b data-book-today="en">' + tb.en + '</b>권 (권당 +1P)</span></span>' +
      '</button>' +
      row2 +
      '<button type="button" class="actbtn act-open act-reward" data-reward-open="' + esc(kid.id) + '">' +
        '<span class="act-open-in"><span class="act-ico" aria-hidden="true">' + FD.icon('gift', 22) + '</span><span class="act-txt"><b class="act-title">보상상점</b></span></span>' +
      '</button>' +
      '<button type="button" class="actbtn act-open act-growth" data-growth-open="' + esc(kid.id) + '">' +
        '<span class="act-open-in"><span class="act-ico" aria-hidden="true">' + FD.icon('sprout', 22) + '</span><span class="act-txt"><b class="act-title">성장기록</b></span></span>' +
      '</button>' +
    '</div>';
  }

  function kidCardHTML(kid, kidIdx) {
    const c = KID_COLORS[kid.color] || KID_COLORS.butter;
    const st = routineState(kid, new Date());
    const pct = st.total ? Math.round(st.doneCount / st.total * 100) : 0;
    const cls = 'kidcol kc-' + (KID_COLORS[kid.color] ? kid.color : 'butter') + (state.ui.activeTab === kid.id ? ' active' : '');   /* V1.5.11 (sw v32): CLEAR 색을 아이 테마(첫째 핑크·둘째 민트)로 — kc-* 클래스 */
    const sch = (kid.schedule || []).slice().sort((a, b) => toMin(a.time) - toMin(b.time));
    const schHtml = sch.length ? ('<table class="schtbl" data-slist><tbody><tr class="sch-row-t">' + sch.map(x => '<td class="sch-c sch-t" data-sid="' + esc(x.id) + '">' + esc(x.time) + '</td>').join('') + '</tr><tr class="sch-row-n">' + sch.map(x => '<td class="sch-c sch-n sl" data-sid="' + esc(x.id) + '">' + esc(x.text) + '</td>').join('') + '</tr></tbody></table>') : '';
    return '<section class="' + cls + '" data-kid="' + esc(kid.id) + '" style="--kc:' + c.main + ';--kc-deep:' + c.deep + ';--kc-soft1:' + hexToRgba(c.main, 0.13) + ';--kc-soft2:' + hexToRgba(c.main, 0.34) + ';--kc-line:' + hexToRgba(c.main, 0.7) + '">' +
      /* V1.5.9 (sw v30): 헤더 1줄 — [얼굴] 이름 … ⭐0P (연필) · 평일/주말/휴일/방학 배지는 상단 2026년 12월 옆 1곳으로 이동(아이마다 중복 제거) · 나이(age)는 데이터만 보존하고 화면에서 숨김 */
      '<header class="khead">' +
        '<div class="kavatar" aria-hidden="true">' + FD.iconFromEmoji(kid.avatar || '🐰', 30) + '</div>' +
        '<h2 class="kname" title="' + esc(kid.name) + '">' + esc(kid.name) + '</h2>' +
        '<span class="kpoints">' + FD.icon('star', 14) + ' <b>' + (kid.points || 0) + '</b> P</span>' +
        /* V1.5.8 (sw v29): 3/4 완료 배지 제거 — 미션 개수는 [오늘의 미션] 박스 헤더에만 표시 */
        '<button class="kedit" type="button" data-edit-kid="' + esc(kid.id) + '" aria-label="' + esc(kid.name) + ' 편집" title="이 아이 편집">' + FD.icon('pencil', 14) + '</button>' +
      '</header>' +
      /* V1.6 (sw v23): 헤더 아래 핑크/회색 진행줄(kprog) 제거 — 헤더에서 바로 일정 박스로 */
      '<div class="kdays">' +
        '<div class="kday-sec sched-sec">' +
          '<div class="ksec-head"><h3>' + FD.icon('bus', 15) + ' 일정</h3><span class="ksec-count" data-scount>' + sch.length + '개</span></div>' +
          (schHtml || '<p class="sch-empty">등록된 일정이 없어요</p>') +
        '</div>' +
        '<div class="kday-sec krout-sec">' +
          '<div class="ksec-head"><h3>' + FD.icon('star', 15) + ' 오늘의 미션</h3><span class="ksec-count" data-rcount>' + st.doneCount + '/' + st.total + '</span>' +
            '<button class="ksec-reset" type="button" data-reset-missions="' + esc(kid.id) + '" aria-label="' + esc(kid.name) + ' 오늘의 미션 초기화" title="오늘 미션 완료·포인트 초기화">초기화</button></div>' +
          '<ul class="rlist" data-rlist>' + (st.sorted.length ? st.sorted.map(routRowHTML).join('') : '<li class="routine-empty">오늘 등록된 루틴이 없어요. 부모 설정에서 추가해 주세요.</li>') + '</ul>' +
        '</div>' +
      '</div>' +
      actGridHTML(kid, kidIdx || 0) +
      '</section>';
  }

  function renderBoard() {
    const board = $('#board'); if (!board) return;
    const nk = Math.min(4, Math.max(1, state.kids.length));
    board.dataset.nk = String(nk);
    board.style.setProperty('--nk', String(nk));
    board.innerHTML = state.kids.map(kidCardHTML).join('');
    applyViewMode();
    paintHeaderMode(todayKey());
  }

  function renderFamilyBar() {
    const bar = $('#familyBar'); if (!bar) return;
    const memo = String(state.family.memo || '').trim();
    const days = state.family.ddays.slice().sort((a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999')));
    bar.innerHTML = '<button type="button" class="fb-mom" id="momPreview" data-open-mom title="엄마 다음 일정 · 눌러서 엄마 일정 보기" aria-label="엄마 다음 일정 보기"><span class="fb-mom-lbl">' + FD.icon('mom', 14) + ' 다음 일정</span><span class="fb-mom-sep">·</span><span class="fb-mom-txt">' + iconLeadHTML(momPreviewText(new Date())) + '</span></button>' +
      '<div class="fb-days">' + days.map(d => {
        const info = ddayInfo(d.date);
        return '<span class="dday ' + info.cls + '"><span>' + FD.iconFromEmoji(d.emoji || '📌', 14) + ' ' + esc(d.label) + '</span><b>' + info.txt + '</b></span>';
      }).join('') + '</div>';
  }

  function renderFamilyPanel() {
    const p = $('#familyPanel'); if (!p) return;
    const isFam = state.ui.activeTab === 'family';
    p.classList.toggle('show', isFam);
    p.hidden = !isFam;
    const appEl = $('#app'); if (appEl) appEl.classList.toggle('fam-active', isFam);
    if (!isFam) return;
    const memo = String(state.family.memo || '').trim();
    const days = state.family.ddays.slice().sort((a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999')));
    p.innerHTML =
      '<div class="fp-card"><h3>' + FD.icon('pin', 18) + ' 이번 주 메모 · 준비물</h3><p class="fp-memo">' + esc(memo || '아직 메모가 없어요. 부모 설정 > 가족에서 적어 주세요.') + '</p></div>' +
      '<div class="fp-card"><h3>' + FD.icon('hourglass', 18) + ' D-day</h3><div class="fp-ddays">' +
      (days.length ? days.map(d => { const i = ddayInfo(d.date); return '<div class="fp-dday ' + i.cls + '"><span>' + FD.iconFromEmoji(d.emoji || '📌', 14) + ' ' + esc(d.label) + '</span><b>' + i.txt + '</b></div>'; }).join('') : '<p class="fp-memo">아직 D-day가 없어요.</p>') +
      '</div></div>' +
      '<button type="button" class="fp-btn" data-open-settings="family">' + FD.icon('gear', 15) + ' 가족 메모 · D-day 편집</button>' +
      '<p class="fp-tip">이 화면은 거실 태블릿에 띄워 두고 아이가 직접 루틴을 시작·완료해요.</p>';
  }

  /* ---------------- render: 🎒 하루일정&준비물 표 (월~일 7일) ---------------- */
  let supEdit = null;   // 인라인 편집 중인 칸 { el, kind, kidId, sid, day, input }

  function supRowRef(kidId, sid) {
    const rows = (state.supplies && state.supplies[kidId]) || [];
    return rows.find(r => r.id === sid) || null;
  }
  function supLabInnerHTML(kidId, row) {
    return '<button type="button" class="sup-badge sup-b-' + supLabelTone(row.label) + '" data-sup-label aria-label="' + esc(row.label) + ' 줄 이름 바꾸기" title="눌러서 줄 이름 바꾸기">' + esc(row.label) + '</button>';
  }
  function supAria(kid, row, day, val) {
    return (kid ? kid.name : '') + ' ' + row.label + ' ' + SUPPLY_DAY_KO[day] + '요일 ' + (val ? val + ' · 눌러서 수정' : '비어 있음 · 눌러서 입력');
  }
  function supWeek() { return FD.weekDates(new Date()); }
  /* 이 아이의 오늘 합성 루틴 중 이 준비물 줄에 연결된 루틴 (이중 완료 방지: 완료 상태를 공유) */
  function supLinkedRoutine(kid, rowId) {
    if (!kid || !Array.isArray(kid.routines)) return null;
    return kid.routines.find(r => r.linkedSupplyId && r.linkedSupplyId === rowId) || null;
  }
  function supCheckState(kid, row, day, week, dateKeyOpt) {
    const linked = supLinkedRoutine(kid, row.id);
    if (linked) return { checked: isDone(linked, todayKey()), linked: linked, dateKey: todayKey(), key: '' };
    const ent = (week || supWeek()).find(w => w.dayKey === day);
    const dateKey = dateKeyOpt || (ent ? ent.dateKey : todayKey());
    const key = kid.id + '|' + row.id + '|' + day;
    const c = state.supChecks[dateKey] && state.supChecks[dateKey][key];
    const u = state.supUnchecks[dateKey] && state.supUnchecks[dateKey][key];
    return { checked: !!(c && !(u && u > c)), linked: null, dateKey: dateKey, key: key };
  }
  function toggleSupCheck(kidId, sid, day, dateKeyOpt) {
    const kid = kidById(kidId); if (!kid) return;
    const row = supRowRef(kidId, sid); if (!row) return;
    const linked = supLinkedRoutine(kid, row.id);
    if (linked) { toggleDone(kidId, linked.id, null); return; }   // 같은 완료 상태를 함께 토글
    const week = supWeek();
    const ent = week.find(w => w.dayKey === day);
    const dateKey = dateKeyOpt || (ent ? ent.dateKey : todayKey());
    const key = kidId + '|' + sid + '|' + day;
    const stt = supCheckState(kid, row, day, week, dateKey);
    state.supChecks[dateKey] = state.supChecks[dateKey] || {};
    state.supUnchecks[dateKey] = state.supUnchecks[dateKey] || {};
    if (stt.checked) {
      delete state.supChecks[dateKey][key];
      state.supUnchecks[dateKey][key] = Date.now();
      chime('soft');
    } else {
      state.supChecks[dateKey][key] = Date.now();
      delete state.supUnchecks[dateKey][key];
      chime('soft');
      toast('🎒 ' + kid.name + ' ' + row.label + ' (' + SUPPLY_DAY_KO[day] + ') 체크!');
    }
    touch();
    renderSupplies();
  }
  function paintSupCell(el, kid, row, day) {
    const val = String(row[day] || '').trim();
    const stt = supCheckState(kid, row, day, supWeek(), el.getAttribute('data-date') || '');
    el.classList.remove('editing');
    el.classList.toggle('has-val', !!val);
    el.classList.toggle('checked', !!stt.checked);
    el.classList.toggle('linked', !!stt.linked);
    el.setAttribute('aria-label', supAria(kid, row, day, val) + (stt.checked ? ' · 완료됨' : ''));
    el.setAttribute('aria-checked', stt.checked ? 'true' : 'false');
    /* V1.5.12 (sw v33): 7일 표 모달 칸은 수정 저장 뒤에도 ◯ 완료 체크 버튼을 다시 그려 둔다 */
    const inModal = !!(el.closest && el.closest('#supModal'));
    const chkHTML = (inModal && (val || stt.linked))
      ? '<button type="button" class="sup-chk' + (stt.checked ? ' on' : '') + '" data-sup-chk="1" aria-pressed="' + (stt.checked ? 'true' : 'false') + '" aria-label="' + esc(row.label + ' ' + SUPPLY_DAY_KO[day] + ' 완료 체크') + '">' + (stt.checked ? '✓' : '') + '</button>'
      : '';
    el.innerHTML = chkHTML + '<span class="sup-txt">' + esc(val) + '</span>';
  }
  function paintSupLabel(el, kidId, row) {
    el.classList.remove('editing');
    el.innerHTML = supLabInnerHTML(kidId, row);
  }

  function supSummaryHTML(week) {
    const now = new Date();
    const tk = todayKey(now);
    const tom = todayKey(FD.addDays(now, 1));
    function block(dateKey, isTom) {
      const d = FD.dateFromKey(dateKey);
      const dk = FD.dayKeyOfDate(d);
      let kidsHTML = '';
      state.kids.forEach(kid => {
        const syn = FD.synthesize(kid, dateKey, state.settings.scheduleMode, state.family);
        const total = syn.items.length;
        const doneN = syn.items.filter(it => isDone(it, dateKey)).length;
        const sup = ((state.supplies && state.supplies[kid.id]) || []).filter(r => String(r[dk] || '').trim()).map(r => (r.label || '준비물') + ': ' + String(r[dk]).trim());
        kidsHTML += '<span class="ss-kid" data-ss-kid="' + esc(kid.id) + '"><span class="ss-av">' + FD.iconFromEmoji(kid.avatar || '🐰', 14) + '</span><b class="ss-name">' + esc(kid.name) + '</b> ' +
          '<span class="ss-r">루틴 ' + total + ' <small>(남음 ' + (total - doneN) + ')</small></span>' +
          (sup.length ? '<span class="ss-sup">' + esc(sup.join(' · ')) + '</span>' : '<span class="ss-sup none">등록된 일정·준비물 없음</span>') + '</span>';
      });
      return '<div class="ss-item ' + (isTom ? 'tom' : 'today') + '" data-ss="' + (isTom ? 'tom' : 'today') + '" data-date="' + dateKey + '">' +
        '<span class="ss-date"><b>' + (isTom ? '내일' : '오늘') + '</b> ' + FD.DAY_KO[dk] + ' ' + (d.getMonth() + 1) + '/' + d.getDate() + '</span>' +
        '<span class="ss-kids">' + kidsHTML + '</span></div>';
    }
    return '<div class="sup-summary" aria-label="오늘·내일 일정 및 준비물 요약">' + block(tk, false) + block(tom, true) + '</div>';
  }

  function refreshSupSummary() {
    var el = document.querySelector('#suppliesPanel .sup-summary');
    if (el) el.outerHTML = supSummaryHTML(supWeek());
  }

  function supTableHTML(week, todayCol) {
    let h = '<div class="sup-scroll"><table class="sup-table">' +
      '<colgroup><col class="c-kid"><col class="c-lab">' + SUPPLY_DAYS.map(() => '<col class="c-day">').join('') + '</colgroup>' +
      '<thead><tr>' +
        '<th class="sup-corner" colspan="2" scope="col" aria-label="아이 · 구분"></th>' +
        week.map(wd => '<th scope="col" class="sup-dayh' + (wd.isToday ? ' today' : '') + '" data-day="' + wd.dayKey + '">' + wd.ko + '</th>').join('') +
      '</tr></thead><tbody>';
    state.kids.forEach((kid, ki) => {
      const rows = supDisplayRows(kid);
      const span = Math.max(1, rows.length);
      const c = KID_COLORS[kid.color] || KID_COLORS.butter;
      rows.forEach((row, ri) => {
        // 첫째↔둘째, 2↔3, 3↔4 아이 블록 사이에 굵은 구분선을 그릴 행
        const kidSep = ki > 0 && ri === 0;
        h += '<tr class="sup-row' + (kidSep ? ' kid-sep' : '') + '" data-kid="' + esc(kid.id) + '" data-sid="' + esc(row.id) + '">';
        if (ri === 0) {
          h += '<th class="sup-kid" scope="rowgroup" rowspan="' + span + '" data-kid="' + esc(kid.id) + '" style="--s-kc:' + c.main + '">' +
            '<span class="sup-kid-in"><span class="sup-av" aria-hidden="true">' + FD.iconFromEmoji(kid.avatar || '🐰', 16) + '</span><span class="sup-kname">' + esc(kid.name) + '</span></span>' +
            '</th>';
        }
        h += '<th class="sup-lab" scope="row" data-kid="' + esc(kid.id) + '" data-sid="' + esc(row.id) + '">' + supLabInnerHTML(kid.id, row) + '</th>';
        SUPPLY_DAYS.forEach(d => {
          const val = String(row[d] || '').trim();
          const stt = supCheckState(kid, row, d, week);
          const entD = week.find(w => w.dayKey === d);
          h += '<td class="sup-cell' + (d === todayCol ? ' today' : '') + (val ? ' has-val' : '') + (stt.checked ? ' checked' : '') + (stt.linked ? ' linked' : '') + '" data-kid="' + esc(kid.id) + '" data-sid="' + esc(row.id) + '" data-day="' + d + '" data-date="' + esc(entD ? entD.dateKey : '') + '" data-checked="' + (stt.checked ? '1' : '0') + '"' + (stt.linked ? ' data-linked="' + esc(stt.linked.id) + '"' : '') + ' tabindex="0" role="button" aria-checked="' + (stt.checked ? 'true' : 'false') + '" aria-label="' + esc(supAria(kid, row, d, val)) + '">' +
            ((val || stt.linked) ? '<button type="button" class="sup-chk' + (stt.checked ? ' on' : '') + '" data-sup-chk="1" aria-pressed="' + (stt.checked ? 'true' : 'false') + '" aria-label="' + esc(row.label + ' ' + SUPPLY_DAY_KO[d] + ' 완료 체크') + '">' + (stt.checked ? '✓' : '') + '</button>' : '') +
            '<span class="sup-txt">' + esc(val) + '</span>' +
            '</td>';
        });
        h += '</tr>';
      });
    });
    h += '</tbody></table></div>';
    return h;
  }

  /* V1.5: 복장&준비물 — 자동 오늘/내일 전환 + 첫째·둘째 좌우 2칸 카드 (+ 7일 표 모달) */
  function supDayBadgeHTML(t) {
    return '<span class="sup-daybadge' + (t.tom ? ' tom' : '') + '" data-sup-daybadge data-sup-tom="' + (t.tom ? '1' : '0') + '">' +
      (t.tom ? FD.icon('moon', 13) : FD.icon('sun', 13)) + ' <b>' + (t.tom ? '내일' : '오늘') + '</b> ' + t.wd + ' ' + t.md + '</span>';
  }
  /* V1.6 (sw v23): 복장&준비물 카드 표시 규칙
     - 학교일정 · 학원 줄은 화면에 표시하지 않음 (저장 데이터는 그대로 보존)
     - 표시 순서는 항상 복장 → 준비물 → 나머지(입력 순서와 무관) */
  function supRowHidden(row) {
    const l = String((row && row.label) || '').replace(/\s+/g, '');
    return l === '학교일정' || l === '학원';
  }
  function supDisplayRows(kid) {
    const rows = (state.supplies && state.supplies[kid.id]) || [];
    let a = null, b = null; const rest = [];
    rows.forEach(r => {
      if (!r || supRowHidden(r)) return;
      const l = String(r.label || '').replace(/\s+/g, '');
      if (l === '복장' && !a) { a = r; return; }
      if (l === '준비물' && !b) { b = r; return; }
      rest.push(r);
    });
    const out = [];
    if (a) out.push(a);
    if (b) out.push(b);
    return out.concat(rest);
  }
  function supKidCardHTML(kid, t, week) {
    const c = KID_COLORS[kid.color] || KID_COLORS.butter;
    const rows = supDisplayRows(kid);
    let h = '<div class="sup-kcard" data-kid="' + esc(kid.id) + '" data-sup-kcard style="border-top-color:' + c.main + '">' +
      '<button type="button" class="sup-kcard-head" data-sup-open-table aria-label="' + esc(kid.name) + ' 복장·준비물 7일 표 열기">' +
        '<span class="sup-av" aria-hidden="true">' + FD.iconFromEmoji(kid.avatar || '🐰', 16) + '</span><b class="sup-kname">' + esc(kid.name) + '</b>' +
        '<span class="sup-edit-ico" aria-hidden="true">' + FD.icon('pencil', 11) + '</span>' +
      '</button><div class="sup-krows">';
    rows.forEach(row => {
      const val = String(row[t.dayKey] || '').trim();
      const stt = supCheckState(kid, row, t.dayKey, week, t.dateKey);
      const lblKey = String(row.label || '').replace(/\s+/g, '');
      const rkind = lblKey === '복장' ? 'bok' : (lblKey === '준비물' ? 'jun' : 'etc');
      h += '<div class="sup-krow sup-kr-' + rkind + '" data-sid="' + esc(row.id) + '">' +
        '<span class="sup-badge sup-b-' + supLabelTone(row.label) + '" title="' + esc(row.label) + '">' + esc(row.label) + '</span>' +
        '<div class="sup-cell' + (val ? ' has-val' : '') + (stt.checked ? ' checked' : '') + (stt.linked ? ' linked' : '') + '" data-kid="' + esc(kid.id) + '" data-sid="' + esc(row.id) + '" data-day="' + esc(t.dayKey) + '" data-date="' + esc(t.dateKey) + '" data-checked="' + (stt.checked ? '1' : '0') + '"' + (stt.linked ? ' data-linked="' + esc(stt.linked.id) + '"' : '') + ' tabindex="0" role="button" aria-checked="' + (stt.checked ? 'true' : 'false') + '" aria-label="' + esc(supAria(kid, row, t.dayKey, val)) + '">' +
          /* V1.6 (sw v23): 동그라미 체크(◯) 없이 글씨만 — 가로폭 넓게 */
          '<span class="sup-txt">' + esc(val) + '</span>' +
        '</div></div>';
    });
    return h + '</div></div>';
  }

  function renderSupplies() {
    const p = $('#suppliesPanel'); if (!p) return;
    /* V1.5.12 (sw v33): 다시 그리기 전에 편집 중인 칸이 있으면 버리지 않고 먼저 저장 */
    if (supEdit) { const pending = supEdit; supEdit = null; commitSupEdit(pending); }
    const now = new Date();
    const tk = todayKey(now);
    const week = supWeek();
    const todayWd = week.find(w => w.isToday);
    const todayCol = todayWd ? todayWd.dayKey : FD.dayKeyOfDate(now);
    const modeInfo = FD.resolveMode(tk, state.settings.scheduleMode, state.family);
    const t = supAutoTarget(now);
    p.dataset.daykey = tk;
    p.dataset.todaycol = todayCol;
    p.dataset.scheduleMode = state.settings.scheduleMode;
    p.dataset.modeLabel = modeInfo.label;
    p.dataset.autoday = t.dateKey;
    p.dataset.autotom = t.tom ? '1' : '0';
    /* V1.5.12 (sw v33): 실제 3컬럼(가로 900px+) 여부를 기록 — 예전엔 항상 true라서
       폰(세로)에서 키보드가 올라와 resize 가 나면 onOrient 가 renderSupplies 를 불러
       인라인 입력칸을 통째로 지웠다(수정 즉시 사라짐 버그) */
    supWideLast = supLandscape();
    p.classList.remove('collapsed');
    p.classList.add('sup-wide');
    /* V1.6 (sw v23): 헤더 한 줄 — [복장 & 준비물] + [오늘/내일 수 12/23 배지] + [7일 표]
       모드·전환 시각 안내는 날짜 배지 툴팁으로 (둘째 줄 제거) */
    const supTip = modeInfo.label + ' · ' + (state.settings.tomorrowFrom || '13:00') + '부터 내일';
    let h = '<div class="sup-head">' +
      '<span class="sup-title">' + FD.icon('backpack', 16) + ' 복장&amp;준비물</span>' +
      '<span class="mode-badge' + (modeInfo.autoWhy === 'holiday' ? ' b-hol' : (modeInfo.autoWhy === 'vacation' ? ' b-vac' : '')) + '" data-mode-badge title="' + esc('오늘의 일정 모드' + (modeInfo.autoWhy === 'holiday' ? ' · ' + (modeInfo.holidayLabel || '공휴일') : (modeInfo.autoWhy === 'vacation' ? ' · ' + (modeInfo.vacationLabel || '방학') + ' 기간' : ''))) + '">' + esc(modeInfo.label) + '</span>' +
      '<span class="sup-daywrap" title="' + esc(supTip) + '">' + supDayBadgeHTML(t) + '</span>' +
      '<button type="button" class="sup-toggle sup-open-table" data-sup-open-table aria-label="복장&amp;준비물 7일 표 열기" aria-haspopup="dialog">' + FD.icon('calendar', 13) + ' 7일 표</button>' +
      '</div>' +
      '<div class="sup-kcards">' + state.kids.slice(0, 4).map(k => supKidCardHTML(k, t, week)).join('') + '</div>';
    p.innerHTML = h;
    const mm = $('#supModal'); const mb = $('#supModalBody');
    if (mm && mb) {
      mb.innerHTML = supTableHTML(week, todayCol);
      mm.hidden = !supModalOpen;
    }
  }

  function openSupEditor(el, kind, kidId, sid, day) {
    if (!isMomMode()) return;
    if (supEdit) { const prev = supEdit; supEdit = null; commitSupEdit(prev); }   // 다른 칸 편집 먼저 저장
    const row = supRowRef(kidId, sid); if (!row) return;
    const orig = kind === 'label' ? String(row.label || '') : String(row[day] || '');
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'sup-input' + (kind === 'label' ? ' sup-input-lab' : '');
    input.maxLength = kind === 'label' ? 12 : 24;
    input.value = orig;
    input.setAttribute('aria-label', kind === 'label' ? '줄 이름' : (SUPPLY_DAY_KO[day] + '요일 준비물'));
    el.innerHTML = '';
    el.appendChild(input);
    el.classList.add('editing');
    supEdit = { el: el, kind: kind, kidId: kidId, sid: sid, day: day, input: input };
    input.focus();
    try { input.select(); } catch (e) {}
    input.addEventListener('keydown', (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Enter') { ev.preventDefault(); commitSupEdit(); try { input.blur(); } catch (e) {} setTimeout(syncFlushPending, 40); }
      else if (ev.key === 'Escape') { ev.preventDefault(); cancelSupEdit(); setTimeout(syncFlushPending, 40); }
    });
    input.addEventListener('blur', () => { if (supEdit && supEdit.input === input) commitSupEdit(); setTimeout(syncFlushPending, 40); });
    input.addEventListener('click', (ev) => ev.stopPropagation());
  }

  function cancelSupEdit() {
    if (!supEdit) return;
    const ctx = supEdit; supEdit = null;
    const row = supRowRef(ctx.kidId, ctx.sid);
    if (!row) { renderSupplies(); return; }
    if (ctx.kind === 'label') paintSupLabel(ctx.el, ctx.kidId, row);
    else paintSupCell(ctx.el, kidById(ctx.kidId), row, ctx.day);
  }

  function commitSupEdit(ctx) {
    ctx = ctx || supEdit;
    if (!ctx) return;
    if (ctx === supEdit) supEdit = null;
    const row = supRowRef(ctx.kidId, ctx.sid);
    if (!row) { renderSupplies(); return; }
    const raw = String(ctx.input.value || '').trim();
    if (ctx.kind === 'label') {
      const v = raw.slice(0, 12) || '메모';
      const changed = v !== row.label;
      if (changed) { row.label = v; row.labelU = Date.now(); row.u = row.labelU; touch(); }
      paintSupLabel(ctx.el, ctx.kidId, row);
    } else {
      const v = raw.slice(0, 24);
      const changed = v !== String(row[ctx.day] || '');
      if (changed) {
        row[ctx.day] = v;
        row.du = row.du || {};
        row.du[ctx.day] = Date.now();
        row.u = row.du[ctx.day];
        touch();
      }
      paintSupCell(ctx.el, kidById(ctx.kidId), row, ctx.day);
    }
    refreshSupSummary();
  }

  function addSupplyRow(kidId) {
    const kid = kidById(kidId); if (!kid) return;
    if (!state.supplies[kidId]) state.supplies[kidId] = [];
    const rows = state.supplies[kidId];
    if (rows.length >= SUPPLY_MAX_ROWS) { toast('준비물 줄은 아이당 최대 ' + SUPPLY_MAX_ROWS + '개까지예요'); return; }
    rows.push({ id: uid('sp'), label: '메모', mon: '', tue: '', wed: '', thu: '', fri: '', sat: '', sun: '', u: Date.now(), du: {} });
    touch(); renderSupplies();
    if (settingsUI.open && settingsUI.tab === 'kids') renderSettingsTab(true);
    toast('＋ ' + kid.name + ' 줄을 추가했어요. 줄 이름을 눌러 바꿀 수 있어요');
  }

  function deleteSupplyRow(kidId, sid) {
    const rows = state.supplies && state.supplies[kidId]; if (!rows) return;
    if (rows.length <= 1) { toast('줄은 최소 1개는 남겨 주세요'); return; }
    const row = rows.find(r => r.id === sid); if (!row) return;
    const filled = SUPPLY_DAYS.some(d => String(row[d] || '').trim());
    if (filled && !window.confirm('"' + row.label + '" 줄을 지울까요? 적어 둔 내용도 함께 지워져요.')) return;
    state.supplies[kidId] = rows.filter(r => r.id !== sid);
    state.tombstones['supply:' + sid] = Date.now();
    state.kids.forEach(k => { if (k.plan) ['morning', 'evening', 'vacation'].forEach(sec => (k.plan[sec] || []).forEach(it => { if (it.linkedSupplyId === sid) { it.linkedSupplyId = ''; it.u = Date.now(); } })); FD.DAY_KEYS.forEach(dk => ((k.plan.days && k.plan.days[dk]) || []).forEach(it => { if (it.linkedSupplyId === sid) { it.linkedSupplyId = ''; it.u = Date.now(); } })); (k.tempItems || []).forEach(it => { if (it.linkedSupplyId === sid) { it.linkedSupplyId = ''; it.u = Date.now(); } }); });
    touch(); renderSupplies();
    if (settingsUI.open && settingsUI.tab === 'kids') renderSettingsTab(true);
    toast('줄을 지웠어요');
  }

  function renderAll() {
    ensureDayMode(new Date(), true);
    renderTabs();
    renderBoard();
    renderWeekBar();
    renderSupplies();
    renderFamilyBar();
    renderFamilyPanel();
    renderMomPanel();
    applyLayoutSections();
    updateSoundBtn();
    tick(true);
  }

  /* ---------------- dynamic tick ---------------- */
  let lastMinKey = '';
  let lastDayKey = '';
  let bannerFlash = null;
  let lastBannerText = '';
  const timeupSet = new Set(); // "kidId|rid" — timer ended, waiting for 완료

  function timerFinish(kidId, rid) {
    const kid = kidById(kidId); if (!kid) return;
    const rt = kid.routines.find(r => r.id === rid);
    delete state.running[kidId];
    if (rt && !isDone(rt, todayKey())) timeupSet.add(kidId + '|' + rid);
    chime('timer');
    if (rt) {
      voiceLine(nextEndLine());
      bannerFlash = { text: '⏰ ' + voc(kid) + ', ' + rt.title + ' 시간 끝! 완료를 눌러줘 ⭐', until: Date.now() + 20000 };
      toast('⏰ ' + rt.title + ' 시간이 끝났어! 완료를 눌러 ⭐');
    }
    saveLocal();
  }

  /* ---------------- V1.5.13 (sw v34) · 미션 5분 전 음성 알림 --------------
     - 오늘 미션 중 시작 시각 HH:MM 기준 정확히 5분 전 그 분 안(missionMin - nowMin === 5)에
       아직 완료되지 않았고 진행 중이 아닌 미션마다: 고운 차임 + pre_mission.mp3("다음 미션할 시간이야!") + 배너·토스트
     - 같은 날 · 아이 · 미션 · 시작시각은 localStorage(fd_pre_mission_v1) 로 딱 1회 (새로고침해도 다시 안 울림)
     - 소리 끄기(state.settings.sound === false)면 재생하지 않음 */
  const PRE_ALERT_KEY = 'fd_pre_mission_v1';
  const PRE_ALERT_DELAY = 520;
  let preAlerted = null;
  function loadPreAlerted() {
    if (preAlerted) return preAlerted;
    try { preAlerted = JSON.parse(localStorage.getItem(PRE_ALERT_KEY) || '{}') || {}; } catch (e) { preAlerted = {}; }
    return preAlerted;
  }
  function savePreAlerted(tk) {
    const m = loadPreAlerted();
    Object.keys(m).forEach(k => { if (k.indexOf(tk + '|') !== 0) delete m[k]; });
    try { localStorage.setItem(PRE_ALERT_KEY, JSON.stringify(m)); } catch (e) {}
  }
  function checkPreMissionAlerts(now, tk) {
    if (!state.settings.sound) return;
    const m = now.getHours() * 60 + now.getMinutes();
    const fired = loadPreAlerted();
    const due = [];
    state.kids.forEach(kid => {
      const run = state.running[kid.id] || null;
      (kid.routines || []).forEach(r => {
        if (!/^\d{1,2}:\d{2}$/.test(String(r.time || ''))) return;
        const tm = toMin(r.time);
        if (tm - m !== 5) return;
        if (isDone(r, tk)) return;
        if (run && run.rid === r.id) return;
        const key = tk + '|' + kid.id + '|' + (r.sourceId || r.id) + '|' + r.time;
        if (fired[key]) return;
        due.push({ kid: kid, r: r, key: key });
      });
    });
    if (!due.length) return;
    due.forEach(d => { fired[d.key] = now.getTime(); });
    savePreAlerted(tk);
    chime('premission');
    if (!playClip('pre_mission', PRE_ALERT_DELAY) && state.settings.tts) {
      setTimeout(() => speak('다음 미션할 시간이야!'), PRE_ALERT_DELAY);
    }
    const tline = due.map(d => d.r.time + ' ' + d.r.title);
    const msg = due.length === 1
      ? (String((due[0].kid.call || due[0].kid.name || '아이')).trim() + ' 다음 미션(' + due[0].r.title + ') 5분 전!')
      : (due.map(d => String((d.kid.call || d.kid.name || '아이')).trim() + ' ' + d.r.title).join(' · ') + ' 5분 전!');
    bannerFlash = { text: '⏰ ' + tline.join(' · ') + ' 5분 전!', until: Date.now() + 12000 };
    toast('⏰ ' + msg, { duration: 6000 });
  }

  function updateBanner(now) {
    const el = $('#calloutText'); if (!el) return;
    const bar = $('#calloutBar');
    const hasMemo = !!String((state.family && state.family.cheer) || '').trim();
    if (bar) bar.classList.toggle('has-memo', hasMemo);
    let text = '';
    if (bannerFlash && bannerFlash.until > now.getTime()) text = bannerFlash.text;
    if (!text) text = cheerText();
    if (text !== lastBannerText) {
      lastBannerText = text;
      el.textContent = text;
      if (bar && !(bar.classList.contains('flash') && bannerFlash && bannerFlash.until > now.getTime())) {
        bar.classList.remove('flash'); void bar.offsetWidth; bar.classList.add('flash');
      }
    }
  }

  function updateDynamic(now) {
    now = now || new Date();
    const tk = todayKey(now);
    const m = now.getHours() * 60 + now.getMinutes();

    // 1) expire running timers
    const expired = [];
    Object.keys(state.running || {}).forEach(kidId => {
      const run = state.running[kidId];
      if (run && run.endsAt <= now.getTime()) expired.push([kidId, run.rid]);
    });
    expired.forEach(pair => timerFinish(pair[0], pair[1]));

    // 2) per-kid DOM
    const cols = $$('#board .kidcol');
    state.kids.forEach(kid => {
      const col = cols.find(c => c.dataset.kid === kid.id);
      if (!col) return;
      if (rewardShopKidId === kid.id) refreshRewardShop();
      const st = routineState(kid, now);
      const run = state.running[kid.id] || null;
      const runRt = run ? (kid.routines.find(r => r.id === run.rid) || null) : null;

      // V1.5.11 (sw v32): 타이머 응원·독촉 타이밍 — 루틴 실행당 각 1회
      //   · 완료 1분 전(rem ≤ 1분)      → 마지막 스퍼트 '스퍼트!' (sprint)
      //   · 완료 3분 전(rem ≤ 3분)      → 독촉 '허리업!' (hurry) — 총 시간 4분 이상 미션만
      //   · 진행 5분 경과(elapsed ≥ 5분) → 응원 '힘내!' (cheer5) — 총 시간 8분 초과(5분 지나도 3분 넘게 남는) 미션만
      //   같은 틱에 겹치면 더 급한 것 하나만 재생하고, 소비된 플래그는 모두 세워 중복·지연 재생을 막는다.
      //   (완료시간이 지나면 1) 단계에서 타이머가 종료되며 run 자체가 사라지므로 초과 후 재생 없음)
      if (run && runRt) {
        const elapsed = now.getTime() - (run.startedAt || now.getTime());
        const rem = run.endsAt - now.getTime();
        const total = run.totalMs || 0;
        const sprintDue = total >= 2 * 60000 && rem <= 60000 && rem > 0 && !run.sprint1;
        const hurryDue = total >= 4 * 60000 && rem <= 3 * 60000 && rem > 60000 && !run.hurry3;
        const fiveDue = total > 8 * 60000 && elapsed >= 5 * 60000 && rem > 3 * 60000 && !run.cheer5;
        if (sprintDue) {
          run.sprint1 = true;
          if (hurryDue) run.hurry3 = true;
          if (fiveDue) run.cheer5 = true;
          runCheer('sprint', kid, runRt, rem);
          saveLocal();
        } else if (hurryDue) {
          run.hurry3 = true;
          if (fiveDue) run.cheer5 = true;
          runCheer('hurry', kid, runRt, rem);
          saveLocal();
        } else if (fiveDue) {
          run.cheer5 = true;
          runCheer('cheer5', kid, runRt, rem);
          saveLocal();
        }
      }

      const count = col.querySelector('[data-rcount]');
      if (count) count.textContent = st.doneCount + '/' + st.total;
      const needle = col.querySelector('[data-needle]');
      if (needle) {
        const deg = (((m % 720) + now.getSeconds() / 60) * 0.5).toFixed(2);
        needle.setAttribute('transform', 'rotate(' + deg + ' 120 120)');
      }
      const mneedle = col.querySelector('[data-mneedle]');
      if (mneedle) {
        const mdeg = ((now.getMinutes() + now.getSeconds() / 60) * 6).toFixed(2);
        mneedle.setAttribute('transform', 'rotate(' + mdeg + ' 120 120)');
      }
      const dt = col.querySelector('[data-dialtime]');
      if (dt) dt.textContent = (now.getHours() % 12 || 12) + ':' + pad2(now.getMinutes());
      const dp = col.querySelector('[data-dialperiod]');
      if (dp) dp.textContent = now.getHours() < 12 ? '오전' : '오후';
      col.querySelectorAll('.dial-slice').forEach(p => p.classList.toggle('cur', !!st.cur && p.dataset.rid === st.cur.id));
      const hhNow = now.getHours(), mmNow = now.getMinutes();
      col.querySelectorAll('[data-hr]').forEach(t => t.classList.toggle('cur', +t.getAttribute('data-hr') === hhNow % 12));
      col.querySelectorAll('.dial-dot').forEach(t => t.classList.toggle('curmin', +t.getAttribute('data-min') === mmNow));

      const fmtNext = (nx) => {
        const diff = rStart(nx) - m;
        return '다음 · ' + nx.time + ' ' + nx.title + ' · ' + (diff > 0 ? diff + '분 후' : '곧 시작');
      };
      let title = '자유 시간', sub = '', nextTxt = '';
      if (runRt) {
        title = runRt.title;
        sub = '⏱ ' + fmtClockMs(Math.max(0, run.endsAt - now.getTime())) + ' 남았어!';
        nextTxt = st.next ? fmtNext(st.next) : '';
      } else if (st.cur) {
        title = st.cur.title;
        sub = st.cur.time + '~' + minToHHMM(rEnd(st.cur)) + ' · ' + (st.cur.category || '생활') + ' · ' + (st.cur.sourceLabel || '');
        nextTxt = st.next ? fmtNext(st.next) : '오늘 남은 루틴 끝!';
      } else if (st.total > 0 && st.doneCount === st.total) {
        title = '오늘 루틴 끝!'; sub = '오늘 할 일을 모두 마쳤어!'; nextTxt = '내일 또 만나';
      } else if (st.next) {
        title = '자유 시간'; sub = fmtNext(st.next); nextTxt = '';
      } else if (st.total > 0) {
        title = '자유 시간'; sub = '오늘 일정 끝!'; nextTxt = '';
      } else {
        title = '자유 시간'; sub = '부모 설정에서 루틴을 추가해요'; nextTxt = '';
      }
      const tEl = col.querySelector('[data-nowtitle]'), sEl = col.querySelector('[data-nowsub]'), nEl = col.querySelector('[data-nownext]');
      if (tEl && tEl.textContent !== title) tEl.textContent = title;
      if (sEl && sEl.textContent !== sub) sEl.textContent = sub;
      if (nEl && nEl.textContent !== nextTxt) nEl.textContent = nextTxt;

      const kb = col.querySelector('.kpoints b');
      if (kb && kb.textContent !== String(kid.points || 0)) kb.textContent = String(kid.points || 0);
      const doneEl = col.querySelector('[data-kdone]');
      const dtxt = st.doneCount + '/' + st.total + ' 완료';
      if (doneEl && doneEl.textContent !== dtxt) doneEl.textContent = dtxt;
      const pr = col.querySelector('[data-kprog]');
      if (pr) pr.style.width = (st.total ? Math.round(st.doneCount / st.total * 100) : 0) + '%';

      col.querySelectorAll('.rt').forEach(li => {
        const r = st.sorted.find(x => x.id === li.dataset.rid); if (!r) return;
        const done = isDone(r, tk);
        const isCur = !!st.cur && st.cur.id === r.id;
        const isRun = !!run && run.rid === r.id;
        const isNext = !!st.next && st.next.id === r.id;
        li.classList.toggle('done', done);
        li.classList.toggle('cur', isCur);
        li.classList.toggle('running', isRun);
        li.classList.toggle('next', isNext);
        li.classList.toggle('timeup', timeupSet.has(kid.id + '|' + r.id));
        /* V1.5.11 (sw v32): 단일 진행 버튼 3단계 — 대기 START ▶ 진행 중 아이콘 ▶ 완료 CLEAR */
        const ab = li.querySelector('.rt-act');
        if (ab) {
          const isTimeup = timeupSet.has(kid.id + '|' + r.id);
          const step = done ? 'clear' : ((isRun || isTimeup) ? 'run' : 'todo');
          const aHtml = step === 'todo'
            ? ('<span class="rt-lbl">' + FD.icon('play', 13) + ' START</span>')
            : step === 'run'
              ? ('<span class="rt-lbl">' + FD.icon('check', 20) + '</span>')
              : ('<span class="rt-lbl">' + FD.icon('check', 14) + ' CLEAR</span>');
          if (ab._fdh !== aHtml) { ab._fdh = aHtml; ab.innerHTML = aHtml; }
          const aCls = 'rt-act rt-' + step;
          if (ab._fdcls !== aCls) { ab._fdcls = aCls; ab.className = aCls; }
          const aAct = step === 'todo' ? 'start' : (step === 'run' ? 'done' : '');
          if (aAct) { if (ab.getAttribute('data-act') !== aAct) ab.setAttribute('data-act', aAct); }
          else if (ab.hasAttribute('data-act')) ab.removeAttribute('data-act');
          const aAria = r.title + (step === 'todo' ? ' 시작' : (step === 'run' ? ' 완료' : ' 완료됨'));
          if (ab.getAttribute('aria-label') !== aAria) ab.setAttribute('aria-label', aAria);
          /* 완료(CLEAR) 상태 배지는 누를 수 없는 표시 — 아이 모드에서는 완료 유지, 엄마 모드는 옆의 [↩ 취소] 로 되돌린다 */
          if (step === 'clear') {
            if (!ab.disabled) ab.disabled = true;
            if (ab.getAttribute('aria-disabled') !== 'true') ab.setAttribute('aria-disabled', 'true');
          } else {
            if (ab.disabled) ab.disabled = false;
            if (ab.hasAttribute('aria-disabled')) ab.removeAttribute('aria-disabled');
          }
        }
        const tm = li.querySelector('.rt-timer'), bar = li.querySelector('.rt-bar b'), mn = li.querySelector('.rt-min');
        if (isRun) {
          const rem = Math.max(0, run.endsAt - now.getTime());
          tm.hidden = false; tm.textContent = fmtClockMs(rem);
          if (mn) mn.hidden = true;
          if (bar) bar.style.width = Math.max(0, Math.min(100, rem / (run.totalMs || 1) * 100)).toFixed(1) + '%';
        } else {
          if (!tm.hidden) { tm.hidden = true; tm.textContent = ''; }
          if (mn) mn.hidden = false;
          if (bar && bar.style.width !== '0%') bar.style.width = '0%';
        }
      });

      // schedule chips: 지금(최근 90분 안에 시작) / 다음 / 지나감
      const sch = (kid.schedule || []).slice().sort((a, b) => toMin(a.time) - toMin(b.time));
      let pastIdx = -1, nowIdx = -1;
      sch.forEach((x, i) => { const tm = toMin(x.time); if (tm <= m) { pastIdx = i; if (m - tm <= 90) nowIdx = i; } });
      col.querySelectorAll('.sch-c').forEach(li => {
        const i = sch.findIndex(x => x.id === li.dataset.sid);
        if (i < 0) return;
        li.classList.toggle('now', i === nowIdx);
        li.classList.toggle('next', nowIdx >= 0 ? i === nowIdx + 1 : i === pastIdx + 1);
        li.classList.toggle('past', i <= pastIdx && i !== nowIdx);
      });
    });

    checkPreMissionAlerts(now, tk);
    updateBanner(now);
    checkMomAlerts(now);
  }

  /* ---------------- 👩 엄마 일정 (momItems) ---------------- */
  function momActiveToday(it, now) {
    now = now || new Date();
    if (!it) return false;
    /* V1.6 (sw v24): 날짜(date)가 있으면 그 날짜 하루에만 적용 (1회 일정) */
    if (it.date) return it.date === todayKey(now);
    if (it.repeatDays === 'all') return true;
    if (Array.isArray(it.repeatDays)) {
      if (!it.repeatDays.length) return true; // 오늘만
      return it.repeatDays.indexOf(now.getDay()) >= 0;
    }
    return true;
  }
  function momActiveDays(it) {
    if (it && Array.isArray(it.repeatDays)) return it.repeatDays.length ? it.repeatDays.slice() : [0, 1, 2, 3, 4, 5, 6];
    return [0, 1, 2, 3, 4, 5, 6];
  }
  function momAlertMin(it) {
    return Math.max(0, toMin(it.time) - Math.max(0, Math.round(+it.remindBefore || 0)));
  }
  function minToHHMM(m) {
    m = ((Math.round(m) % 1440) + 1440) % 1440;
    return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);
  }
  function momSorted() {
    return state.momItems.slice().sort((a, b) => toMin(a.time) - toMin(b.time) || String(a.title).localeCompare(String(b.title)));
  }
  function isMomDone(it, tk) {
    if (!it || !it.done) return false;
    if (!state.settings.resetDaily) return true;
    return it.doneOn === tk;
  }
  function momDateLabel(it) {
    const s = String((it && it.date) || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
    return parseInt(s.slice(5, 7), 10) + '/' + parseInt(s.slice(8, 10), 10);
  }
  function momRepeatLabel(days) {
    if (days === 'all') return '매일';
    if (Array.isArray(days)) {
      if (days.length === 7) return '매일';
      if (!days.length) return '오늘만';
      return days.slice().sort((a, b) => a - b).map(d => MOM_DAY_NAMES[d]).join('·') + '요일';
    }
    return '매일';
  }
  function momSpeechText(it) {
    const rb = Math.max(0, Math.round(+it.remindBefore || 0));
    const title = String(it.title || '일정').trim();
    return rb > 0 ? (title + ' ' + rb + '분 전!') : (title + '!');
  }
  function momClipKey(it) {
    const rb = Math.max(0, Math.round(+it.remindBefore || 0));
    const t = String(it.title || '');
    if (rb === 30 && /하원/.test(t)) return 'mom_pickup_30';
    if (rb === 10 && /등원/.test(t)) return 'mom_drop_10';
    return '';
  }
  /* 엄마 일정 음성: 기본 제목은 따뜻한 MP3 클립 · 커스텀 제목은 짧은 TTS 폴백(없으면 mom_alert.mp3) */
  function voiceMomAlert(it) {
    if (!state.settings.sound || !state.settings.tts) return;
    const key = momClipKey(it);
    if (key && clipEls[key] && playClip(key)) return;
    if (!speak(momSpeechText(it))) playClip('mom_alert');
  }
  function momAlertCardSub(it) {
    const rb = Math.max(0, Math.round(+it.remindBefore || 0));
    return it.time + ' · ' + (rb > 0 ? rb + '분 전이에요! 슬슬 준비해 볼까요?' : '지금 시간이에요!');
  }
  function momNotifTitle(it) {
    const rb = Math.max(0, Math.round(+it.remindBefore || 0));
    return '👩 엄마 일정 · ' + it.title + (rb > 0 ? ' ' + rb + '분 전' : ' 시간');
  }
  function momNotifBody(it) {
    const rb = Math.max(0, Math.round(+it.remindBefore || 0));
    if (it.note) return it.time + ' · ' + it.note;
    return it.time + ' · ' + (rb > 0 ? rb + '분 전 알림' : '지금 시간이에요');
  }

  /* 알림 발동 기록(로컬스토리지 · 날짜별 하루 1회) + 스누즈 */
  let momAlertStore = null;
  let momAlertStoreDay = '';
  function momStore() {
    const tk = todayKey();
    if (!momAlertStore || momAlertStoreDay !== tk) {
      let o = null;
      try { o = JSON.parse(localStorage.getItem(MOM_ALERT_KEY) || 'null'); } catch (e) {}
      if (!o || typeof o !== 'object') o = {};
      const snooze = Array.isArray(o.snooze) ? o.snooze.filter(s => s && s.itemId && +s.dueAt) : [];
      momAlertStore = (o.day === tk && o.fired && typeof o.fired === 'object')
        ? { day: tk, fired: o.fired, snooze: snooze }
        : { day: tk, fired: {}, snooze: snooze };
      momAlertStoreDay = tk;
    }
    return momAlertStore;
  }
  function momStoreSave() {
    saveMomAlertsNow(momStore());
  }
  function saveMomAlertsNow(st) {
    try { localStorage.setItem(MOM_ALERT_KEY, JSON.stringify(st)); } catch (e) {}
  }

  function notifiedKey(tk, id, kind) { return tk + '|' + id + '|' + kind; }
  function isNotified(key) { return !!(state.notified && state.notified[key]); }
  function markNotified(key) { state.notified = state.notified || {}; state.notified[key] = Date.now(); saveLocal(); syncSchedulePush(); }

  function checkMomAlerts(now) {
    now = now || new Date();
    const st = momStore();
    const tk = todayKey(now);
    const m = now.getHours() * 60 + now.getMinutes();
    // 1) 스누즈(5분 뒤 다시 알림) 도래
    for (let i = st.snooze.length - 1; i >= 0; i--) {
      const s = st.snooze[i];
      if (s && now.getTime() >= +s.dueAt) {
        st.snooze.splice(i, 1);
        momStoreSave();
        const it = state.momItems.find(x => x.id === s.itemId);
        if (it && momActiveToday(it, now) && !isMomDone(it, tk)) {
          const nkey = notifiedKey(tk, s.itemId, 'snooze-' + Math.floor(+s.dueAt / 60000));
          if (!isNotified(nkey)) { markNotified(nkey); fireMomAlert(it, { snooze: true, now: now }); }
        }
      }
    }
    // 2) 오늘 알림 시각 도달 → 하루 1회 (기기·새로고침이 달라도 notifiedKeys 로 중복 방지)
    state.momItems.forEach(it => {
      if (!momActiveToday(it, now) || isMomDone(it, tk)) return;
      const am = momAlertMin(it);
      if (m < am || (m - am) > MOM_GRACE_MIN) return;
      const key = it.id + '@' + am;
      if (st.fired[key]) return;
      st.fired[key] = now.getTime();
      momStoreSave();
      const nkey = notifiedKey(tk, it.id, 'mom-' + am);
      if (isNotified(nkey)) return;   // 다른 기기·이전 폴링에서 이미 알림을 냄
      markNotified(nkey);
      fireMomAlert(it, { now: now });
    });
  }

  let momAlertCur = null;
  function fireMomAlert(it, opts) {
    opts = opts || {};
    chime('mom');                 // 1) 엄마 전용 맑은 차임벨
    voiceMomAlert(it);            // 2) 짧은 한국어 음성(MP3 클립 · 커스텀 제목은 TTS 폴백)
    showMomAlertCard(it, opts);   // 3) 인앱 팝업 카드
    notifyMom(it, opts);          // 4) 브라우저 시스템 팝업 (권한 granted일 때만)
  }
  function showMomAlertCard(it, opts) {
    const box = $('#momAlert'); if (!box) return;
    const badge = $('#momAlertBadge');
    if (badge) {
      badge.innerHTML = FD.icon('bell', 12) + ' 엄마 일정 알림' +
        (opts.preview ? ' <span class="ma-prev">미리듣기</span>' : (opts.snooze ? ' <span class="ma-prev">5분 뒤 다시 알림</span>' : ''));
    }
    const cat = $('#momAlertCat');
    if (cat) { cat.textContent = it.category || '일정'; cat.style.background = MOM_CAT_COLORS[it.category] || '#F6DA7F'; }
    const ti = $('#momAlertTitle'); if (ti) ti.textContent = it.title;
    const sub = $('#momAlertSub'); if (sub) sub.textContent = momAlertCardSub(it);
    const note = $('#momAlertNote');
    if (note) {
      if (it.note) { note.hidden = false; note.innerHTML = FD.icon('note', 12) + ' ' + esc(it.note); }
      else { note.hidden = true; note.textContent = ''; }
    }
    momAlertCur = { id: it.id, preview: !!opts.preview };
    box.hidden = true; void box.offsetWidth; box.hidden = false; // 다시 떠도 슬라이드 애니메이션 재생
  }
  function hideMomAlertCard() {
    const box = $('#momAlert'); if (box) box.hidden = true;
    momAlertCur = null;
  }
  function notifyMom(it) {
    try {
      if (typeof Notification === 'undefined' || !Notification) return false;
      if (Notification.permission !== 'granted') return false;
      const title = momNotifTitle(it);
      const opt = { body: momNotifBody(it), tag: 'mom-alert-' + it.id, icon: './icon-192.png', badge: './icon-192.png', lang: 'ko-KR' };
      try {
        const n = new Notification(title, opt);
        try {
          if (n && n.addEventListener) n.addEventListener('click', () => { try { window.focus(); n.close(); } catch (e) {} });
        } catch (e) {}
        return true;
      } catch (e1) {
        // 모바일 크롬은 new Notification 생성자가 막혀 있어요 → 서비스 워커 알림으로 폴백
        try {
          if (navigator.serviceWorker && navigator.serviceWorker.ready) {
            navigator.serviceWorker.ready.then(reg => { try { reg.showNotification(title, opt); } catch (e2) {} }).catch(() => {});
            return true;
          }
        } catch (e2) {}
        return false;
      }
    } catch (e) { return false; }
  }
  function addMomSnooze(id, minutes) {
    const st = momStore();
    st.snooze = st.snooze.filter(s => s && s.itemId !== id);
    st.snooze.push({ itemId: id, dueAt: Date.now() + Math.max(1, Math.round(minutes || MOM_SNOOZE_MIN)) * 60000 });
    momStoreSave();
  }
  function momPermState() {
    try {
      if (typeof Notification === 'undefined' || !Notification) return 'unsupported';
      const p = Notification.permission;
      if (p === 'granted') return 'granted';
      if (p === 'denied') return 'denied';
      return 'default';
    } catch (e) { return 'unsupported'; }
  }
  function momPermLabel(st) {
    if (st === 'granted') return '팝업 알림 허용됨';
    if (st === 'denied') return '팝업 알림 차단됨';
    if (st === 'unsupported') return '팝업 알림 미지원';
    return '팝업 알림 허용';
  }
  function momPermIcon(st) {
    if (st === 'denied') return 'block';
    if (st === 'unsupported') return 'bellOff';
    return 'bell';
  }
  function requestMomPermission() {
    const st = momPermState();
    if (st === 'granted') { toast('🔔 팝업 알림이 이미 허용돼 있어요'); return; }
    if (st === 'denied') { toast('브라우저 주소창 옆 🔒 설정에서 알림을 허용으로 바꿔 주세요'); return; }
    if (st === 'unsupported') { toast('이 브라우저는 팝업 알림을 지원하지 않아요. 화면 팝업·음성으로 알려드릴게요'); return; }
    let done = false;
    const finish = (res) => {
      if (done) return; done = true;
      renderMomPanel();
      const nowSt = momPermState();
      if (res === 'granted' || nowSt === 'granted') toast('🔔 팝업 알림을 허용했어요! 이제 브라우저 알림으로도 떠요');
      else if (res === 'denied' || nowSt === 'denied') toast('팝업 알림이 차단됐어요. 화면 팝업·음성으로는 계속 알려드릴게요');
      else toast('팝업 알림 권한을 아직 허용하지 않았어요. 화면 팝업·음성으로 알려드릴게요');
    };
    try {
      const p = Notification.requestPermission(function (res) { finish(res); });
      if (p && typeof p.then === 'function') p.then(res => finish(res)).catch(() => finish(null));
    } catch (e) { finish(null); }
  }
  function previewMomAlert() {
    ensureAudio();
    const now = new Date();
    const tk = todayKey(now);
    const m = now.getHours() * 60 + now.getMinutes();
    const cand = momSorted().filter(it => momActiveToday(it, now));
    const upcoming = cand.filter(it => toMin(it.time) >= m && !isMomDone(it, tk));
    const it = upcoming.find(it => (+it.remindBefore || 0) > 0) || upcoming[0] ||
      cand.find(it => (+it.remindBefore || 0) > 0) || cand[0] ||
      { id: 'preview', time: '15:30', title: '하원 시간', category: '하원', remindBefore: 30, note: '' };
    fireMomAlert(it, { preview: true, now: now });
  }
  function momPreviewText(now) {
    now = now || new Date();
    const tk = todayKey(now);
    const m = now.getHours() * 60 + now.getMinutes();
    const act = momSorted().filter(it => momActiveToday(it, now) && !isMomDone(it, tk));
    let best = null;
    act.forEach(it => {
      const am = momAlertMin(it);
      if (am > m && (!best || am < best.am)) best = { it: it, am: am };
    });
    if (best) {
      const rb = Math.max(0, Math.round(+best.it.remindBefore || 0));
      return '🔔 ' + minToHHMM(best.am) + ' ' + best.it.title + (rb > 0 ? ' ' + rb + '분 전 알림' : '');
    }
    const upcoming = act.find(it => toMin(it.time) > m);
    if (upcoming) return '⏰ ' + upcoming.time + ' ' + upcoming.title;
    if (!act.length && state.momItems.some(it => momActiveToday(it, now))) return '👩 오늘 엄마 일정 모두 완료!';
    return '👩 엄마 일정 보기';
  }

  function toggleMomDone(id) {
    const it = state.momItems.find(x => x.id === id); if (!it) return;
    ensureAudio();
    const tk = todayKey();
    if (isMomDone(it, tk)) {
      it.done = false; it.doneOn = null;
      chime('soft');
    } else {
      it.done = true; it.doneOn = tk;
      chime('soft');
      toast('✅ 엄마 ' + it.title + ' 완료!');
    }
    it.u = Date.now();
    touch();
    renderMomPanel(); renderFamilyBar();
    if (momListOpen) renderMomChecklistModal();
    if (settingsUI.open && settingsUI.tab === 'mom') renderSettingsTab(true);
  }
  /* 엄마 일정 삭제 — V1.5.16 (sw v37): tombstone('mom:<id>') 을 남긴다.
     tombstone 이 없으면 다른 기기(폰·아이패드)의 옛 사본과 Firebase LWW 병합 때 되살아났어요. */
  function tombstoneMomItem(id, u) {
    if (!state.tombstones || typeof state.tombstones !== 'object') state.tombstones = {};
    const prevRev = (state.meta && +state.meta.updatedAt) || 0;
    state.tombstones['mom:' + id] = Math.max(Date.now(), prevRev + 1, (+u || 0) + 1);
  }
  function deleteMomItem(id) {
    const it = state.momItems.find(x => x.id === id); if (!it) return;
    if (!window.confirm('"' + it.title + '" 일정을 삭제할까요?')) return;
    state.momItems = state.momItems.filter(x => x.id !== id);
    tombstoneMomItem(id, it.u);
    touch();
    renderMomPanel(); renderFamilyBar();
    if (momListOpen) renderMomChecklistModal();
    if (fcalOpen) renderFamilyCalendar();
    if (settingsUI.open && settingsUI.tab === 'mom') renderSettingsTab(true);
    toast('일정을 삭제했어요');
  }

  /* V1.6: 아이 모드 / 엄마 모드 = 편집(연필·추가·7일 표·설정) 가능 여부.
     두 모드 모두 같은 3컬럼 화면을 쓰고, 엄마 전체 일정 화면은 엄마 체크리스트 [전체 보기]로 연다. */
  function isMomMode() { return !!(state.ui && state.ui.mode === 'mom'); }
  function applyEditMode() {
    const appEl = $('#app');
    if (appEl) appEl.classList.toggle('kids-mode', !isMomMode());
    document.body.classList.toggle('mode-mom', isMomMode());
    document.body.classList.toggle('mode-kids', !isMomMode());
    const kb = $('#btnKidsMode'), mb = $('#btnMomMode');
    if (kb) { kb.classList.toggle('on', !isMomMode()); kb.setAttribute('aria-pressed', !isMomMode() ? 'true' : 'false'); }
    if (mb) { mb.classList.toggle('on', isMomMode()); mb.setAttribute('aria-pressed', isMomMode() ? 'true' : 'false'); }
  }
  function setEditMode(mode) {
    state.ui.mode = (mode === 'mom') ? 'mom' : 'kids';
    if (!isMomMode() && (state.ui.activeTab === 'mom' || state.ui.activeTab === 'family')) {
      state.ui.activeTab = (state.ui.lastTab && state.kids.some(k => k.id === state.ui.lastTab)) ? state.ui.lastTab : (state.kids[0] ? state.kids[0].id : 'k1');
    }
    saveLocal();
    renderAll();
    updateDynamic(new Date());
  }
  function renderModeBar() {
    const bar = $('#modeBar');
    if (bar) {
      const mom = state.ui.activeTab === 'mom';
      $$('.modebtn', bar).forEach(b => {
        const on = (b.dataset.mode === 'mom') === mom;
        b.classList.toggle('on', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
    }
    applyEditMode();
  }

  /* ② 가로 3컬럼 왼쪽 아래: 오늘의 엄마 체크리스트 (+ 추가 · 전체 보기) */
  function renderMomToday() {
    const p = $('#momTodayPanel'); if (!p) return;
    p.hidden = false;
    const now = new Date();
    const tk = todayKey(now);
    const m = now.getHours() * 60 + now.getMinutes();
    const todays = momSorted().filter(it => momActiveToday(it, now));
    const doneCount = todays.filter(it => isMomDone(it, tk)).length;
    let nextId = '', nextMin = 1e9;
    todays.forEach(it => {
      if (isMomDone(it, tk)) return;
      const tm = toMin(it.time);
      if (tm >= m && tm < nextMin) { nextMin = tm; nextId = it.id; }
    });
    let rows = '';
    todays.forEach(it => {
      const done = isMomDone(it, tk);
      const tm = toMin(it.time);
      const rb = Math.max(0, Math.round(+it.remindBefore || 0));
      const cc = MOM_CAT_COLORS[it.category] || '#F6DA7F';
      let cls = 'mt-row';
      if (done) cls += ' done'; else if (tm < m) cls += ' past';
      if (!done && it.id === nextId) cls += ' next';
      rows += '<li class="' + cls + '" data-mid="' + esc(it.id) + '">' +
        '<span class="mt-time">' + esc(it.time) + '</span>' +
        '<span class="mt-main"><span class="mt-name"><i class="mt-cat" style="background:' + cc + '"></i>' + esc(it.title) + '</span>' +
          '<span class="mt-note">' + (it.note ? FD.icon('note', 11) + ' ' + esc(it.note) + ' · ' : '') + FD.icon('bell', 11) + ' ' + (rb > 0 ? rb + '분 전' : '정시') + (it.date ? ' · <span class="mom-date-badge">' + esc(momDateLabel(it)) + ' 1회</span>' : (it.repeatDays !== 'all' ? ' · ' + esc(momRepeatLabel(it.repeatDays)) : '')) + '</span></span>' +
        '<button type="button" class="mt-done" data-mom-done="' + esc(it.id) + '" aria-label="' + esc(it.title) + ' 완료">' + (done ? '✓' : '완료') + '</button>' +
        '<button type="button" class="mt-edit" data-mom-edit="' + esc(it.id) + '" aria-label="' + esc(it.title) + ' 편집" title="편집">' + FD.icon('pencil', 12) + '</button>' +
        '</li>';
    });
    p.innerHTML =
      '<div class="mt-head">' +
        '<h3 class="mt-title">' + FD.icon('mom', 15) + ' 엄마</h3>' +
        '<button type="button" class="mt-cal" id="openMomCalBtn" data-mom-cal aria-label="엄마 일정만 월간 캘린더로 보기" title="엄마 일정만 월간 캘린더">' + FD.icon('calendar', 14) + '</button>' +
        '<span class="mt-sum" id="momTodaySum">' + doneCount + '/' + todays.length + '</span>' +
        '<button type="button" class="mt-add" data-mom-add aria-label="엄마 일정 추가">' + FD.icon('plus', 12) + ' 추가</button>' +
        '<button type="button" class="mt-all" data-mt-all aria-label="엄마 일정 전체 보기">전체 보기</button>' +
      '</div>' +
      (rows ? '<ul class="mt-list" id="momTodayList">' + rows + '</ul>' : '<p class="mt-empty">오늘 등록된 엄마 일정이 없어요.<br>＋ 추가로 등원·하원·집안일을 넣어 보세요.</p>') +
      (todays.length > 2 ? '<button type="button" class="mt-more" data-mt-more>+' + (todays.length - 2) + '개 더 · 전체 보기</button>' : '');
  }

  /* V1.6 (sw v24) · 엄마 체크리스트 전체 보기 전용 모달 — 아이 화면과 섞지 않고 엄마 항목만 (오늘/전체 · 완료/취소 · 편집 · 추가) */
  let momListOpen = false;
  let momListFilter = 'today';
  function momCheckRowHTML(it, now, tk, m, nextId) {
    const act = momActiveToday(it, now);
    const done = isMomDone(it, tk);
    const tm = toMin(it.time);
    const rb = Math.max(0, Math.round(+it.remindBefore || 0));
    const cc = MOM_CAT_COLORS[it.category] || '#F6DA7F';
    let cls = 'ml-row';
    if (!act) cls += ' offday'; else if (done) cls += ' done'; else if (tm < m) cls += ' past';
    if (act && !done && it.id === nextId) cls += ' next';
    return '<li class="' + cls + '" data-mid="' + esc(it.id) + '">' +
      '<span class="ml-time">' + esc(it.time) + '</span>' +
      '<span class="ml-main"><span class="ml-name"><i class="mt-cat" style="background:' + cc + '"></i>' + esc(it.title) + '</span>' +
        '<span class="ml-sub">' + (it.note ? FD.icon('note', 11) + ' ' + esc(it.note) + ' · ' : '') + FD.icon('bell', 11) + ' ' + (rb > 0 ? rb + '분 전' : '정시') + ' · ' + esc(it.category) +
          (it.date ? ' · <span class="mom-date-badge">' + esc(momDateLabel(it)) + ' 1회</span>' : (it.repeatDays !== 'all' ? ' · ' + esc(momRepeatLabel(it.repeatDays)) : ' · 매일')) + '</span></span>' +
      '<button type="button" class="ml-done' + (done ? ' on' : '') + '" data-mom-done="' + esc(it.id) + '" aria-pressed="' + (done ? 'true' : 'false') + '" aria-label="' + esc(it.title) + (done ? ' 완료 취소' : ' 완료') + '">' + (done ? '✓ 완료' : '완료') + '</button>' +
      '<button type="button" class="ml-edit" data-mom-edit="' + esc(it.id) + '" aria-label="' + esc(it.title) + ' 편집" title="편집">' + FD.icon('pencil', 13) + '</button>' +
      '<button type="button" class="ml-del" data-mom-del="' + esc(it.id) + '" aria-label="' + esc(it.title) + ' 삭제" title="삭제">✕</button>' +
      '</li>';
  }
  function renderMomChecklistModal() {
    const mod = $('#momChecklistModal'); const body = $('#momListBody'); if (!mod || !body) return;
    const now = new Date(); const tk = todayKey(now);
    const m = now.getHours() * 60 + now.getMinutes();
    const all = momSorted();
    const todays = all.filter(it => momActiveToday(it, now));
    let nextId = '', nextMin = 1e9;
    todays.forEach(it => { if (isMomDone(it, tk)) return; const tm = toMin(it.time); if (tm >= m && tm < nextMin) { nextMin = tm; nextId = it.id; } });
    const doneCount = todays.filter(it => isMomDone(it, tk)).length;
    const list = momListFilter === 'all' ? all : todays;
    let h = '<div class="ml-top"><div class="ml-tabs" role="tablist" aria-label="엄마 체크리스트 범위">' +
      '<button type="button" class="ml-tab' + (momListFilter === 'today' ? ' on' : '') + '" data-ml-filter="today" role="tab" aria-selected="' + (momListFilter === 'today' ? 'true' : 'false') + '">오늘 ' + todays.length + '</button>' +
      '<button type="button" class="ml-tab' + (momListFilter === 'all' ? ' on' : '') + '" data-ml-filter="all" role="tab" aria-selected="' + (momListFilter === 'all' ? 'true' : 'false') + '">전체 ' + all.length + '</button>' +
      '</div>' +
      '<button type="button" class="ml-add" data-mom-add>' + FD.icon('plus', 12) + ' 추가</button></div>' +
      '<p class="ml-sum">오늘 완료 <b>' + doneCount + '/' + todays.length + '</b> · ' + esc(fmtDateShort(now)) + '</p>';
    if (list.length) {
      h += '<ul class="ml-list">' + list.map(it => momCheckRowHTML(it, now, tk, m, nextId)).join('') + '</ul>';
    } else {
      h += '<p class="ml-empty">' + (momListFilter === 'all' ? '아직 엄마 일정이 없어요. <b>＋ 추가</b>로 등원·하원·집안일을 넣어 보세요.' : '오늘 등록된 엄마 일정이 없어요.<br><b>전체</b>에서 다른 요일·날짜 일정을 볼 수 있어요.') + '</p>';
    }
    body.innerHTML = h;
    const sum = $('#momListSum'); if (sum) sum.textContent = '오늘 ' + doneCount + '/' + todays.length;
    mod.classList.toggle('kids-mode', !isMomMode());
    mod.hidden = false;
  }
  function openMomChecklistModal(filter) {
    momListFilter = filter === 'all' ? 'all' : 'today';
    momListOpen = true;
    renderMomChecklistModal();
  }
  function closeMomChecklistModal() {
    momListOpen = false;
    const m = $('#momChecklistModal'); if (m) m.hidden = true;
  }

  /* V1.5.8 (sw v29) · 아빠 일정 전체 보기 전용 모달 — 아빠 일정만 깔끔하게 (아이·엄마 일정과 섞지 않음) */
  let dadListOpen = false;
  function dadCheckRowHTML(it) {
    const d = dadParse(it.text);
    return '<li class="ml-row" data-dlid="' + esc(it.id) + '">' +
      '<span class="ml-time' + (d.time ? '' : ' none') + '">' + esc(d.time || '—') + '</span>' +
      '<span class="ml-main"><span class="ml-name"><i class="mt-cat dt-cat"></i>' + esc(d.name) + '</span>' +
        '<span class="ml-sub">' + FD.icon('bell', 11) + ' 매일 · 아빠 일정</span></span>' +
      '</li>';
  }
  function renderDadChecklistModal() {
    const mod = $('#dadChecklistModal'); const body = $('#dadListBody'); if (!mod || !body) return;
    const list = dadList().map(it => { const d = dadParse(it.text); return { id: it.id, text: it.text, time: d.time, name: d.name }; });
    list.sort((a, b) => fcalTimeVal(a.time) - fcalTimeVal(b.time) || String(a.name).localeCompare(String(b.name)));
    let h = '<div class="ml-top"><p class="ml-sum">오늘 아빠 일정 <b>' + list.length + '개</b> · 매일 반복</p>' +
      '<button type="button" class="ml-add" data-dad-open>' + FD.icon('pencil', 12) + ' 편집</button></div>';
    if (list.length) h += '<ul class="ml-list">' + list.map(dadCheckRowHTML).join('') + '</ul>';
    else h += '<p class="ml-empty">아직 아빠 일정이 없어요.<br>엄마 모드에서 <b>편집</b>으로 출근·귀가·당직을 넣어 보세요.</p>';
    body.innerHTML = h;
    const sum = $('#dadListSum'); if (sum) sum.textContent = list.length + '개';
    mod.classList.toggle('kids-mode', !isMomMode());
    mod.hidden = false;
  }
  function openDadChecklistModal() {
    dadListOpen = true;
    renderDadChecklistModal();
  }
  function closeDadChecklistModal() {
    dadListOpen = false;
    const m = $('#dadChecklistModal'); if (m) m.hidden = true;
  }

  /* V1.5.4 (sw v25) · 📅 가족 월간 캘린더 모달
     - 상단 헤더 날짜 앞 달력 아이콘(#openFamilyCalBtn) → 가족 전체 (5개 필터 모두 체크)
     - 엄마 체크리스트 제목 옆 달력 아이콘(#openMomCalBtn) → [엄마]만 체크된 상태로 열림
     - 체크한 필터만 달력 점(컬러 도트)과 날짜 상세 목록에 즉시 반영 */
  const FCAL_CATS = [
    { key: 'mom', label: '엄마', color: '#E06B92' },
    { key: 'dad', label: '아빠', color: '#4A80C4' },
    { key: 'k1', label: '첫째', color: '#E59882' },
    { key: 'k2', label: '둘째', color: '#62B094' },
    { key: 'vac', label: '방학·휴일', color: '#D8B44B' }
  ];
  const FCAL_CAT_BY_KEY = {};
  FCAL_CATS.forEach(c => { FCAL_CAT_BY_KEY[c.key] = c; });
  const FCAL_WD_KO = ['일', '월', '화', '수', '목', '금', '토'];
  let fcalOpen = false;
  let fcalYear = 0, fcalMonth = 0;
  let fcalSel = '';
  let fcalFilter = { mom: true, dad: true, k1: true, k2: true, vac: true };

  /* 임의의 날짜(dateKey)에 적용되는 엄마 일정인지 (1회 date 우선 · 아니면 repeatDays 요일) */
  function fcalMomOn(it, dateKey) {
    if (!it) return false;
    if (it.date) return it.date === dateKey;
    const dow = FD.dateFromKey(dateKey).getDay();
    if (it.repeatDays === 'all') return true;
    if (Array.isArray(it.repeatDays)) return !it.repeatDays.length || it.repeatDays.indexOf(dow) >= 0;
    return true;
  }
  function fcalTimeVal(t) { return /^\d{1,2}:\d{2}$/.test(String(t || '')) ? toMin(t) : 9999; }
  function fcalDayInfo(dateKey) {
    const d = FD.dateFromKey(dateKey);
    const dow = d.getDay();
    const hol = FD.holidayOn(dateKey, state.family);
    const vac = FD.vacationRangeOn(dateKey, state.family);
    const mom = state.momItems.filter(it => fcalMomOn(it, dateKey)).slice().sort((a, b) => fcalTimeVal(a.time) - fcalTimeVal(b.time) || String(a.title).localeCompare(String(b.title)));
    const dad = dadList().map(it => { const p = dadParse(it.text); return { time: p.time || '', title: p.name || it.text }; }).sort((a, b) => fcalTimeVal(a.time) - fcalTimeVal(b.time));
    const kids = state.kids.slice(0, 2).map(kid => ({ kid: kid, sched: (kid.schedule || []).slice().sort((a, b) => toMin(a.time) - toMin(b.time)) }));
    return { dateKey: dateKey, dow: dow, dayKey: FD.dayKeyOfDate(d), hol: hol, vac: vac, mom: mom, dad: dad, kids: kids };
  }
  /* 달력 점 목록 — 체크한 필터만 · 엄마 반복 일정은 1점, 1회 일정은 각각 1점, 아빠·첫째·둘째 일정은 각 1점, 방학/휴일 1점 */
  function fcalDots(info) {
    const out = [];
    if (fcalFilter.mom && info.mom.length) {
      const rep = info.mom.some(it => !it.date);
      const ones = info.mom.filter(it => !!it.date).length;
      if (rep) out.push('mom');
      for (let i = 0; i < ones; i++) out.push('mom');
    }
    if (fcalFilter.dad && info.dad.length) out.push('dad');
    if (fcalFilter.k1 && info.kids[0] && info.kids[0].sched.length) out.push('k1');
    if (fcalFilter.k2 && info.kids[1] && info.kids[1].sched.length) out.push('k2');
    if (fcalFilter.vac && (info.vac || info.hol)) out.push('vac');
    return out;
  }
  function renderFamilyCalendarDetail() {
    const panel = $('#fcalDetail'); if (!panel) return;
    const dk = fcalSel || todayKey();
    const info = fcalDayInfo(dk);
    const d = FD.dateFromKey(dk);
    const tk = todayKey();
    let h = '<div class="fcal-dstate"><div class="fcal-ddate">' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + FCAL_WD_KO[d.getDay()] + '요일' + (dk === tk ? ' <span class="fcal-todayb">오늘</span>' : '') + '</div>';
    let badges = '';
    if (fcalFilter.vac) {
      if (info.hol) badges += '<span class="fcal-badge hol">' + FD.icon('star', 11) + ' ' + esc(info.hol.label || '공휴일') + '</span>';
      if (info.vac) badges += '<span class="fcal-badge vac">' + esc(info.vac.label || '방학') + ' · ' + esc(String(info.vac.start || '').slice(5).replace('-', '/')) + '~' + esc(String(info.vac.end || '').slice(5).replace('-', '/')) + '</span>';
    }
    if (badges) h += '<div class="fcal-badges">' + badges + '</div>';
    h += '</div>';
    const rows = [];
    if (fcalFilter.mom) info.mom.forEach(it => rows.push({ cat: 'mom', time: it.time, title: it.title, meta: (it.date ? '1회' : momRepeatLabel(it.repeatDays)) + ' · ' + (it.category || '일정'), note: it.note || '' }));
    if (fcalFilter.dad) info.dad.forEach(it => rows.push({ cat: 'dad', time: it.time, title: it.title, meta: '매일' }));
    if (fcalFilter.k1 && info.kids[0]) info.kids[0].sched.forEach(s => rows.push({ cat: 'k1', time: s.time, title: s.text, meta: info.kids[0].kid.name }));
    if (fcalFilter.k2 && info.kids[1]) info.kids[1].sched.forEach(s => rows.push({ cat: 'k2', time: s.time, title: s.text, meta: info.kids[1].kid.name }));
    rows.sort((a, b) => fcalTimeVal(a.time) - fcalTimeVal(b.time));
    if (rows.length) {
      h += '<ul class="fcal-list">' + rows.map(r => {
        const c = FCAL_CAT_BY_KEY[r.cat];
        return '<li class="fcal-row" data-fcal-rowcat="' + r.cat + '">' +
          '<i class="fcal-row-dot" style="background:' + c.color + '"></i>' +
          '<span class="fcal-row-time">' + esc(r.time || '—') + '</span>' +
          '<span class="fcal-row-main"><b class="fcal-row-title">' + esc(r.title) + '</b>' +
            (r.note ? '<span class="fcal-row-note">' + FD.icon('note', 10) + ' ' + esc(r.note) + '</span>' : '') +
          '</span>' +
          '<span class="fcal-row-meta">' + esc(r.meta) + '</span></li>';
      }).join('') + '</ul>';
    } else {
      h += '<p class="fcal-empty">이 날은 표시할 일정이 없어요.</p>';
    }
    const sups = [];
    [['k1', 0], ['k2', 1]].forEach(pair => {
      if (!fcalFilter[pair[0]]) return;
      const kd = info.kids[pair[1]]; if (!kd) return;
      const rowsS = (state.supplies && state.supplies[kd.kid.id]) || [];
      const lines = [];
      rowsS.forEach(r => { if (supRowHidden(r)) return; const v = String(r[info.dayKey] || '').trim(); if (v) lines.push('<span class="fcal-sup-line"><b>' + esc(r.label) + '</b> ' + esc(v) + '</span>'); });
      if (lines.length) sups.push('<div class="fcal-sup" data-fcal-supcat="' + pair[0] + '"><div class="fcal-sup-head"><i class="fcal-row-dot" style="background:' + FCAL_CAT_BY_KEY[pair[0]].color + '"></i>' + esc(kd.kid.name) + ' · ' + FCAL_WD_KO[info.dow] + '요일 복장·준비물</div>' + lines.join('') + '</div>');
    });
    if (sups.length) h += '<div class="fcal-sups">' + sups.join('') + '</div>';
    /* V1.5.16 (sw v37): 아이별 미션 — 이 날짜의 요일별 반복 + 그 날짜만(일별) 일정을 합쳐서 보여주고, 엄마 모드에서 추가·편집·삭제 */
    [['k1', 0], ['k2', 1]].forEach(pair => {
      if (!fcalFilter[pair[0]]) return;
      const kd = info.kids[pair[1]]; if (!kd) return;
      const kid = kd.kid;
      const syn = FD.synthesize(kid, dk, state.settings.scheduleMode, state.family);
      const items = (syn.items || []).slice().sort((a, b) => toMin(a.time) - toMin(b.time));
      h += '<div class="fcal-km" data-fcal-km="' + esc(kid.id) + '">' +
        '<div class="fcal-km-head"><i class="fcal-row-dot" style="background:' + FCAL_CAT_BY_KEY[pair[0]].color + '"></i>' +
          '<span class="fcal-km-title">' + esc(kid.name) + ' · ' + (d.getMonth() + 1) + '/' + d.getDate() + ' ' + FCAL_WD_KO[d.getDay()] + '요일 미션</span>' +
          '<span class="fcal-km-n">' + items.length + '개</span>' +
          (isMomMode() ? '<button type="button" class="fcal-km-add" data-km-add="' + esc(kid.id) + '">' + FD.icon('plus', 12) + ' 미션 추가</button>' : '') +
        '</div>';
      if (items.length) {
        h += '<ul class="fcal-km-list">' + items.map(it => {
          const isT = it.source === 'temp';
          const badge = isT ? (String(it.date || dk).slice(5).replace('-', '/') + ' · 이 날짜만') : (it.days ? FD.daysLabel(it.days) : '매일');
          const bcls = isT ? 'date' : (it.days ? 'days' : 'daily');
          return '<li class="fcal-km-row' + (it.done ? ' done' : '') + '" data-km-id="' + esc(it.id) + '">' +
            '<span class="fcal-km-time">' + esc(it.time) + '</span>' +
            '<span class="fcal-km-main"><b class="fcal-km-name">' + esc(it.title) + '</b><span class="km-badge ' + bcls + '">' + esc(badge) + '</span></span>' +
            (isMomMode() ? '<button type="button" class="km-btn" data-km-edit="' + esc(kid.id + '|' + it.id) + '" aria-label="' + esc(it.title) + ' 편집" title="편집">' + FD.icon('pencil', 12) + '</button>' +
              '<button type="button" class="km-btn del" data-km-del="' + esc(kid.id + '|' + it.id) + '" aria-label="' + esc(it.title) + ' 삭제" title="삭제">✕</button>' : '') +
            '</li>';
        }).join('') + '</ul>';
      } else {
        h += '<p class="fcal-km-empty">이 날은 미션이 없어요.</p>';
      }
      h += '</div>';
    });
    if (isMomMode()) h += '<button type="button" class="fcal-addbtn" data-fcal-add="' + esc(dk) + '">' + FD.icon('plus', 14) + ' 이날 엄마 일정 추가</button>';
    panel.innerHTML = h;
  }
  function renderFamilyCalendar() {
    const mod = $('#familyCalendarModal'); if (!mod) return;
    const label = $('#fcalMonthLabel'); if (label) label.textContent = fcalYear + '년 ' + (fcalMonth + 1) + '월';
    const chips = $('#fcalChips');
    if (chips) {
      chips.innerHTML = FCAL_CATS.map(c => '<button type="button" class="fcal-chip' + (fcalFilter[c.key] ? ' on' : '') + '" data-fcal-cat="' + c.key + '" aria-pressed="' + (fcalFilter[c.key] ? 'true' : 'false') + '"><span class="fcal-chip-box" style="border-color:' + c.color + (fcalFilter[c.key] ? ';background:' + c.color : '') + '">' + (fcalFilter[c.key] ? '✓' : '') + '</span><i class="fcal-chip-dot" style="background:' + c.color + '"></i>' + c.label + '</button>').join('');
    }
    const wk = $('#fcalWeekHead'); if (wk) wk.innerHTML = FCAL_WD_KO.map((k, i) => '<span class="fcal-wd-c' + (i === 0 ? ' sun' : (i === 6 ? ' sat' : '')) + '">' + k + '</span>').join('');
    const tk = todayKey();
    const first = new Date(fcalYear, fcalMonth, 1);
    const start = FD.addDays(first, -first.getDay());
    let h = '';
    for (let i = 0; i < 42; i++) {
      const d = FD.addDays(start, i);
      const dk = todayKey(d);
      const inMonth = d.getMonth() === fcalMonth;
      const info = fcalDayInfo(dk);
      const dots = fcalDots(info);
      let cls = 'fcal-cell';
      if (!inMonth) cls += ' out';
      if (dk === tk) cls += ' today';
      if (dk === fcalSel) cls += ' sel';
      if (info.vac) cls += ' vac';
      if (info.hol) cls += ' hol';
      let inner = '<span class="fcal-num">' + d.getDate() + '</span>';
      if (info.hol) inner += '<span class="fcal-tag hol">' + esc(info.hol.label || '공휴일') + '</span>';
      else if (info.vac) inner += '<span class="fcal-tag vac">' + esc(info.vac.label || '방학') + '</span>';
      inner += '<span class="fcal-dots">';
      dots.slice(0, 5).forEach(k => { const c = FCAL_CAT_BY_KEY[k]; inner += '<i class="fcal-dot" style="background:' + c.color + '" title="' + c.label + '"></i>'; });
      if (dots.length > 5) inner += '<b class="fcal-plus">+' + (dots.length - 5) + '</b>';
      inner += '</span>';
      h += '<button type="button" class="' + cls + '" data-fcal-date="' + dk + '" aria-label="' + esc((d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + FCAL_WD_KO[d.getDay()] + '요일') + '" aria-pressed="' + (dk === fcalSel ? 'true' : 'false') + '">' + inner + '</button>';
    }
    const grid = $('#fcalGrid'); if (grid) grid.innerHTML = h;
    renderFamilyCalendarDetail();
    mod.classList.toggle('kids-mode', !isMomMode());
    mod.hidden = false;
    fcalOpen = true;
  }
  function openFamilyCalendar(scope) {
    const now = new Date();
    const tk = todayKey(now);
    fcalYear = now.getFullYear(); fcalMonth = now.getMonth(); fcalSel = tk;
    /* V1.5.8 (sw v29): scope 'mom' = 엄마만 · 'dad' = 아빠만 · 그 외 = 가족 전체 */
    if (scope === 'mom') fcalFilter = { mom: true, dad: false, k1: false, k2: false, vac: false };
    else if (scope === 'dad') fcalFilter = { mom: false, dad: true, k1: false, k2: false, vac: false };
    else fcalFilter = { mom: true, dad: true, k1: true, k2: true, vac: true };
    renderFamilyCalendar();
  }
  function closeFamilyCalendar() {
    fcalOpen = false;
    const m = $('#familyCalendarModal'); if (m) m.hidden = true;
  }
  function fcalShiftMonth(delta) {
    const d = new Date(fcalYear, fcalMonth + delta, 1);
    fcalYear = d.getFullYear(); fcalMonth = d.getMonth();
    const tk = todayKey();
    const td = new Date();
    fcalSel = (td.getFullYear() === fcalYear && td.getMonth() === fcalMonth) ? tk : (fcalYear + '-' + pad2(fcalMonth + 1) + '-01');
    renderFamilyCalendar();
  }
  function fcalGoToday() {
    const now = new Date();
    fcalYear = now.getFullYear(); fcalMonth = now.getMonth(); fcalSel = todayKey(now);
    renderFamilyCalendar();
  }
  function fcalPickDate(dk) {
    if (!FD.validDateKey(dk)) return;
    fcalSel = dk;
    const d = FD.dateFromKey(dk);
    fcalYear = d.getFullYear(); fcalMonth = d.getMonth();
    renderFamilyCalendar();
  }

  /* ② 왼쪽 컬럼 가운데: 오늘 아빠 일정 (복장&준비물과 비슷한 컴팩트 높이 · 탭하면 편집 모달) */
  const DAD_PRESETS = ['출근', '귀가', '저녁 약속', '당직', '회식', '야근'];
  let dadDraft = null;
  function dadList() {
    const f = state.family || {};
    const arr = Array.isArray(f.dadSchedule) ? f.dadSchedule : [];
    const out = [];
    arr.forEach((x, i) => {
      const t = String((x && x.text) || '').trim();
      if (t) out.push({ id: (x && x.id) || ('dad' + i), text: t });
    });
    return out;
  }
  /* 아빠 일정 글("출근 07:40" / "07:40 출근" / "당직") → { time, name } (저장 형식은 그대로 문자열) */
  function dadParse(text) {
    const raw = String(text == null ? '' : text).replace(/^\s+|\s+$/g, '');
    const m = raw.match(/(?:^|\s)(\d{1,2}):(\d{2})(?=\s|$)/);
    if (!m) return { time: '', name: raw };
    const hh = m[1].length < 2 ? ('0' + m[1]) : m[1];
    const name = raw.replace(m[0], ' ').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
    if (!name) return { time: '', name: raw };
    return { time: hh + ':' + m[2], name: name };
  }
  function renderDadPanel() {
    const p = $('#dadPanel'); if (!p) return;
    p.hidden = false;
    const list = dadList();
    /* V1.5.8 (sw v29): 아빠 헤더 밴드 = 엄마 밴드와 같은 배치 — [아빠][달력][2개][편집] ·· [전체 보기] */
    let h = '<div class="dt-head">' +
      '<h3 class="dt-title">' + FD.icon('dad', 16) + ' 아빠</h3>' +
      '<button type="button" class="dt-cal" id="openDadCalBtn" data-dad-cal aria-label="아빠 일정만 월간 캘린더로 보기" title="아빠 일정만 월간 캘린더">' + FD.icon('calendar', 14) + '</button>' +
      '<span class="dt-sum" id="dadPanelSum">' + list.length + '개</span>' +
      '<button type="button" class="dt-add" data-dad-open aria-label="아빠 일정 편집">' + FD.icon('pencil', 12) + ' 편집</button>' +
      '<button type="button" class="dt-all" data-dt-all aria-label="아빠 일정 전체 보기">전체 보기</button>' +
      '</div>';
    if (list.length) {
      /* V1.6 (sw v23): 엄마 체크리스트와 같은 행 구조 (왼쪽 시간 칼럼 + 점 + 이름) */
      h += '<ul class="dt-list">' + list.map(it => {
        const d = dadParse(it.text);
        return '<li class="mt-row dt-row">' +
          '<span class="mt-time' + (d.time ? '' : ' none') + '">' + esc(d.time || '—') + '</span>' +
          '<span class="mt-main"><span class="mt-name"><i class="mt-cat dt-cat"></i>' + esc(d.name) + '</span></span>' +
          '</li>';
      }).join('') + '</ul>';
    } else {
      h += '<p class="dt-empty">오늘 아빠 일정이 없어요.<br>[편집]으로 출근·귀가·당직을 넣어 보세요.</p>';
    }
    p.innerHTML = h;
  }
  function renderDadModal() {
    const body = $('#dadBody'); if (!body) return;
    let h = '<p class="note">' + FD.icon('info', 13) + ' 오늘 아빠 일정을 짧게 적어 두면 왼쪽 [아빠 일정] 칸에 바로 보여요. (예: 출근 07:40 · 귀가 18:30 · 당직)</p>';
    h += '<ul class="dad-edit-list">';
    if (!dadDraft || !dadDraft.length) h += '<li class="dad-edit-empty">아직 일정이 없어요. 아래에 적거나 빠른 칩을 눌러 추가해 보세요.</li>';
    (dadDraft || []).forEach(it => {
      h += '<li class="dad-edit-row"><span class="dad-edit-txt">' + esc(it.text) + '</span>' +
        '<button type="button" class="dad-edit-del" data-dad-del="' + esc(it.id) + '" aria-label="' + esc(it.text) + ' 삭제">✕</button></li>';
    });
    h += '</ul>';
    h += '<div class="dad-add-row"><input id="dadInput" type="text" maxlength="24" placeholder="예: 출근 07:40"><button type="button" class="btn btn-soft btn-sm" data-dad-item-add>' + FD.icon('plus', 12) + ' 추가</button></div>';
    h += '<div class="dad-presets">' + DAD_PRESETS.map(t => '<button type="button" class="dad-chip" data-dad-preset="' + esc(t) + '">+ ' + esc(t) + '</button>').join('') + '</div>';
    h += '<div class="panel-foot"><button type="button" class="btn btn-soft" data-dad-clear>비우기</button><span class="grow"></span><button type="button" class="btn btn-soft" data-dad-cancel>취소</button><button type="button" class="btn btn-primary" data-dad-save>' + FD.icon('check', 14) + ' 저장</button></div>';
    body.innerHTML = h;
  }
  function openDadModal() {
    if (!isMomMode()) return;
    dadDraft = dadList().map(it => ({ id: it.id, text: it.text }));
    renderDadModal();
    const m = $('#dadModal'); if (m) m.hidden = false;
  }
  function closeDadModal() { const m = $('#dadModal'); if (m) m.hidden = true; dadDraft = null; }
  function dadDraftAdd(text) {
    text = String(text || '').trim().slice(0, 24);
    if (!dadDraft) dadDraft = [];
    if (!text) return false;
    if (dadDraft.length >= 6) { toast('아빠 일정은 최대 6개까지 넣을 수 있어요'); return false; }
    dadDraft.push({ id: uid('dad'), text: text });
    renderDadModal();
    return true;
  }
  function saveDadModal() {
    const now = Date.now();
    const list = (dadDraft || []).map(it => ({ id: it.id, text: String(it.text).slice(0, 24) }));
    if (!state.family) state.family = {};
    state.family.dadSchedule = list;
    state.family.dadScheduleU = now;
    state.family.u = now;
    closeDadModal();
    touch();
    renderDadPanel();
    if (dadListOpen) renderDadChecklistModal();
    toast(list.length ? '아빠 일정을 저장했어요 (' + list.length + '개)' : '아빠 일정을 비웠어요');
  }

  function renderMomPanel() {
    const p = $('#momPanel'); if (!p) return;
    const isMom = state.ui.activeTab === 'mom';
    p.classList.toggle('show', isMom);
    p.hidden = !isMom;
    const appEl = $('#app'); if (appEl) appEl.classList.toggle('mom-active', isMom);
    renderModeBar();
    renderDadPanel();
    renderMomToday();
    if (momListOpen) renderMomChecklistModal();
    if (dadListOpen) renderDadChecklistModal();
    if (fcalOpen) renderFamilyCalendar();
    if (!isMom) return;
    const now = new Date();
    const tk = todayKey(now);
    const m = now.getHours() * 60 + now.getMinutes();
    const items = momSorted();
    const todays = items.filter(it => momActiveToday(it, now));
    const doneCount = todays.filter(it => isMomDone(it, tk)).length;
    const perm = momPermState();
    let nextId = '', nextMin = 1e9;
    todays.forEach(it => {
      if (isMomDone(it, tk)) return;
      const tm = toMin(it.time);
      if (tm >= m && tm < nextMin) { nextMin = tm; nextId = it.id; }
    });
    const rows = items.map(it => {
      const act = momActiveToday(it, now);
      const done = isMomDone(it, tk);
      const tm = toMin(it.time);
      const rb = Math.max(0, Math.round(+it.remindBefore || 0));
      let cls = 'mrow';
      if (!act) cls += ' offday';
      else if (done) cls += ' done';
      else if (tm < m) cls += ' past';
      if (act && !done && it.id === nextId) {
        cls += ' next';
        if (tm - m <= 30 || momAlertMin(it) <= m) cls += ' imminent';
      }
      const cc = MOM_CAT_COLORS[it.category] || '#F6DA7F';
      return '<li class="' + cls + '" data-mid="' + esc(it.id) + '">' +
        '<span class="mr-time">' + esc(it.time) + '</span>' +
        '<span class="mr-cat" style="background:' + cc + '">' + esc(it.category) + '</span>' +
        '<span class="mr-main"><span class="mr-title">' + esc(it.title) + '</span>' +
          (it.note ? '<span class="mr-note">' + FD.icon('note', 11) + ' ' + esc(it.note) + '</span>' : '') +
          (it.date ? '<span class="mr-note"><span class="mom-date-badge">' + esc(momDateLabel(it)) + ' 1회</span></span>' : (it.repeatDays !== 'all' ? '<span class="mr-note">' + esc(momRepeatLabel(it.repeatDays)) + '</span>' : '')) +
        '</span>' +
        '<span class="mr-remind">' + FD.icon('bell', 11) + ' ' + (rb > 0 ? rb + '분 전' : '정시') + '</span>' +
        '<span class="mr-btns">' +
          '<button type="button" class="mr-done" data-mom-done="' + esc(it.id) + '">' + (done ? '✓ 완료' : '완료') + '</button>' +
          '<button type="button" class="mr-edit" data-mom-edit="' + esc(it.id) + '" aria-label="' + esc(it.title) + ' 편집" title="편집">' + FD.icon('pencil', 12) + '</button>' +
          '<button type="button" class="mr-del" data-mom-del="' + esc(it.id) + '" aria-label="' + esc(it.title) + ' 삭제" title="삭제">✕</button>' +
        '</span>' +
      '</li>';
    }).join('');
    p.innerHTML =
      '<div class="mom-head">' +
        '<div class="mom-headline">' +
          '<h2 class="mom-title">' + FD.icon('mom', 22) + ' 엄마 일정</h2>' +
          '<span class="mom-sum" id="momSummary">오늘 완료 ' + doneCount + '/' + todays.length + '</span>' +
          '<span class="mom-date">' + esc(fmtDateShort(now)) + '</span>' +
        '</div>' +
        '<div class="mom-actions">' +
          '<button type="button" class="mbtn mperm ' + perm + '" id="momPermBtn" data-mom-perm>' + FD.icon(momPermIcon(perm), 13) + ' ' + esc(momPermLabel(perm)) + '</button>' +
          '<button type="button" class="mbtn" data-mom-preview>' + FD.icon('bell', 13) + ' 알림 미리듣기</button>' +
          '<button type="button" class="mbtn" data-mom-ics>' + FD.icon('calendar', 13) + ' 캘린더(.ics) 저장</button>' +
          '<button type="button" class="mbtn primary" data-mom-add>' + FD.icon('plus', 13) + ' 일정 추가</button>' +
        '</div>' +
      '</div>' +
      '<div class="mom-card">' +
        (rows ? '<ul class="momlist" id="momList">' + rows + '</ul>' : '<p class="mom-empty">아직 엄마 일정이 없어요. <b>＋ 일정 추가</b>로 등원·하원·집안일을 넣어 보세요.</p>') +
        '<p class="mom-tip">' + FD.icon('bell', 12) + ' 알림 시각이 되면 <b>맑은 차임벨 + 한국어 음성 + 화면 팝업</b>으로 알려드려요. <b>팝업 알림을 허용</b>하면 휴대폰 알림으로도 떠요.</p>' +
      '</div>';
  }

  /* ---------------- 엄마 일정 추가/편집 모달 ---------------- */
  const momEdit = { id: null, days: [0, 1, 2, 3, 4, 5, 6] };
  function momEditDesc() {
    const body = $('#momEditBody');
    const tmEl = body && body.querySelector('[data-mf="time"]');
    const rbEl = body && body.querySelector('[data-mf="remindBefore"]');
    const dtEl = body && body.querySelector('[data-mf="date"]');
    const tm = normTime(tmEl ? tmEl.value : '09:00');
    const rb = Math.max(0, Math.min(180, parseInt((rbEl && rbEl.value) || '0', 10) || 0));
    const am = Math.max(0, toMin(tm) - rb);
    let dtxt = '';
    const dv = dtEl ? String(dtEl.value || '').slice(0, 10) : '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(dv)) {
      const d = FD.dateFromKey(dv);
      dtxt = ' · ' + (d.getMonth() + 1) + '/' + d.getDate() + '(' + ['일', '월', '화', '수', '목', '금', '토'][d.getDay()] + ') 1회';
    }
    return '알림 시각: ' + minToHHMM(am) + ' (' + tm + ' 일정' + (rb > 0 ? ' · ' + rb + '분 전' : ' · 정시') + dtxt + ')';
  }
  function openMomEdit(id, presetDate) {
    if (!isMomMode()) return;
    const it = id ? state.momItems.find(x => x.id === id) : null;
    momEdit.id = it ? it.id : null;
    const preset = (!it && /^\d{4}-\d{2}-\d{2}$/.test(String(presetDate || ''))) ? String(presetDate) : '';
    const src = it || { time: '09:00', title: '', category: '일정', remindBefore: 10, repeatDays: 'all', note: '', date: preset };
    momEdit.days = src.repeatDays === 'all'
      ? [0, 1, 2, 3, 4, 5, 6]
      : (Array.isArray(src.repeatDays) && src.repeatDays.length ? src.repeatDays.slice() : [0, 1, 2, 3, 4, 5, 6]);
    renderMomEdit(src);
    $('#momEditModal').hidden = false;
  }
  function closeMomEdit() {
    const mEl = $('#momEditModal'); if (mEl) mEl.hidden = true;
    momEdit.id = null;
  }
  function renderMomEdit(src) {
    const body = $('#momEditBody'); if (!body) return;
    const ti = $('#momEditTitle'); if (ti) ti.innerHTML = momEdit.id ? FD.icon('pencil', 18) + ' 엄마 일정 편집' : FD.icon('mom', 18) + ' 엄마 일정 추가';
    const all = momEdit.days.length === 7;
    const rb0 = Math.max(0, Math.round(+src.remindBefore || 0));
    body.innerHTML =
      '<div class="grid2">' +
        '<label class="fld"><span>시간</span><input type="time" data-mf="time" value="' + esc(normTime(src.time)) + '"></label>' +
        '<label class="fld"><span>제목</span><input type="text" maxlength="30" data-mf="title" value="' + esc(src.title || '') + '" placeholder="예: 하원 시간"></label>' +
        '<label class="fld"><span>카테고리</span><select data-mf="category">' + MOM_CATEGORIES.map(c => '<option value="' + c + '"' + (c === src.category ? ' selected' : '') + '>' + c + '</option>').join('') + '</select></label>' +
        '<label class="fld"><span>몇 분 전에 알릴까요?</span><input type="number" min="0" max="180" step="5" data-mf="remindBefore" value="' + rb0 + '"></label>' +
      '</div>' +
      '<div class="fld mom-date-fld"><span>날짜 <small>선택 · 1회 일정 (비우면 아래 반복 요일대로 반복)</small></span>' +
        '<input type="date" data-mf="date" value="' + esc(src.date || '') + '" aria-label="엄마 일정 날짜 (선택)">' +
        '<div class="chip-row mom-date-quick">' +
          '<button type="button" class="kchip" data-mom-dquick="today">오늘</button>' +
          '<button type="button" class="kchip" data-mom-dquick="tom">내일</button>' +
          '<button type="button" class="kchip" data-mom-dquick="clear">반복으로</button>' +
        '</div></div>' +
      '<div class="chip-row mom-quick">' + [0, 10, 30, 60].map(n => '<button type="button" class="kchip' + (rb0 === n ? ' on' : '') + '" data-mom-quick="' + n + '">' + (n === 0 ? '정시' : n + '분 전') + '</button>').join('') + '</div>' +
      '<label class="fld"><span>메모 (선택)</span><input type="text" maxlength="80" data-mf="note" value="' + esc(src.note || '') + '" placeholder="예: 가방 챙기기 · 우산"></label>' +
      '<div class="fld"><span>반복 <small>요일을 눌러 켜고 끄세요</small></span><div class="chip-row mom-days">' +
        '<button type="button" class="kchip' + (all ? ' on' : '') + '" data-mom-day="all">매일</button>' +
        MOM_DAY_NAMES.map((nm, i) => '<button type="button" class="kchip mday' + (momEdit.days.indexOf(i) >= 0 ? ' on' : '') + '" data-mom-day="' + i + '">' + nm + '</button>').join('') +
      '</div></div>' +
      '<p class="note mom-edit-desc" id="momEditDesc"></p>' +
      '<div class="panel-foot">' +
        (momEdit.id ? '<button type="button" class="btn btn-sm btn-danger-soft" data-mom-edit-del>삭제</button><span class="grow"></span>' : '') +
        '<button type="button" class="btn btn-soft" data-mom-edit-cancel>취소</button>' +
        '<button type="button" class="btn btn-primary" data-mom-edit-save>저장</button>' +
      '</div>';
    const desc = $('#momEditDesc'); if (desc) desc.innerHTML = FD.icon('bell', 12) + ' ' + esc(momEditDesc());
  }
  function refreshMomDayChips() {
    const body = $('#momEditBody'); if (!body) return;
    const all = momEdit.days.length === 7;
    $$('[data-mom-day]', body).forEach(b => {
      const v = b.dataset.momDay;
      b.classList.toggle('on', v === 'all' ? all : momEdit.days.indexOf(+v) >= 0);
    });
  }
  function saveMomEdit() {
    const body = $('#momEditBody'); if (!body) return;
    const q = (k) => body.querySelector('[data-mf="' + k + '"]');
    const time = normTime(q('time') ? q('time').value : '09:00');
    const title = String((q('title') && q('title').value) || '').trim().slice(0, 30);
    if (!title) { toast('제목을 적어 주세요 (예: 하원 시간)'); if (q('title')) q('title').focus(); return; }
    const category = MOM_CATEGORIES.indexOf(q('category').value) >= 0 ? q('category').value : '일정';
    const remindBefore = Math.max(0, Math.min(180, parseInt((q('remindBefore') && q('remindBefore').value) || '0', 10) || 0));
    const note = String((q('note') && q('note').value) || '').trim().slice(0, 80);
    const dateV = q('date') ? String(q('date').value || '').slice(0, 10) : '';
    const date = /^\d{4}-\d{2}-\d{2}$/.test(dateV) ? dateV : '';
    const days = momEdit.days.slice().sort((a, b) => a - b);
    const repeatDays = days.length === 7 ? 'all' : days;
    const wasEdit = !!momEdit.id;
    if (wasEdit) {
      const it = state.momItems.find(x => x.id === momEdit.id);
      if (it) Object.assign(it, { time: time, title: title, category: category, remindBefore: remindBefore, note: note, repeatDays: repeatDays, date: date, u: Date.now() });
    } else {
      state.momItems.push({ id: uid('m'), time: time, title: title, category: category, remindBefore: remindBefore, repeatDays: repeatDays, date: date, done: false, doneOn: null, note: note, u: Date.now() });
    }
    closeMomEdit();
    touch();
    renderMomPanel(); renderFamilyBar();
    if (momListOpen) renderMomChecklistModal();
    if (fcalOpen) renderFamilyCalendar();
    if (settingsUI.open && settingsUI.tab === 'mom') renderSettingsTab(true);
    toast(wasEdit ? '✏️ 엄마 일정을 고쳤어요' : (date ? '＋ ' + momDateLabel({ date: date }) + ' 1회 엄마 일정을 추가했어요' : '＋ 엄마 일정을 추가했어요'));
  }

  /* ---------------- V1.5.16 (sw v37): 아이 미션 추가/편집 모달 (요일별 반복 ↔ 이 날짜만) ----------------
     - 캘린더 날짜 상세 → [미션 추가] / 편집 / 삭제에서 사용
     - 반복 모드: days([월~일]) → kid.plan.days[첫 요일]에 저장 · 날짜 모드: kid.tempItems에 저장 */
  function findKidMission(kid, id) {
    if (!kid) return null;
    const tp = (kid.tempItems || []).find(x => x.id === id);
    if (tp) return { kind: 'temp', id: id, item: tp };
    const pl = kid.plan || {};
    const secs = ['morning', 'evening', 'vacation'];
    for (let i = 0; i < secs.length; i++) {
      const s = secs[i]; const it = (pl[s] || []).find(x => x.id === id);
      if (it) return { kind: 'repeat', id: id, sec: s, bucket: '', item: it };
    }
    for (let i = 0; i < FD.DAY_KEYS.length; i++) {
      const dk = FD.DAY_KEYS[i]; const it = ((pl.days && pl.days[dk]) || []).find(x => x.id === id);
      if (it) return { kind: 'repeat', id: id, sec: 'day', bucket: dk, item: it };
    }
    return null;
  }
  function deleteKidMission(kid, found) {
    if (!kid || !found) return false;
    const it = found.item; const title = it.title || '미션';
    const msg = found.kind === 'temp'
      ? '“' + title + '” 미션을 삭제할까요? (이 날짜 하루 일정)'
      : '“' + title + '” 미션을 삭제할까요?' + (it.days ? ' (' + FD.daysLabel(it.days) + ' 반복 미션 — 그 요일들에서 모두 사라져요)' : ' (매일 반복 미션)');
    if (!window.confirm(msg)) return false;
    const now = Date.now();
    if (!state.tombstones || typeof state.tombstones !== 'object') state.tombstones = {};
    if (found.kind === 'temp') {
      kid.tempItems = (kid.tempItems || []).filter(x => x.id !== found.id);
      state.tombstones['temp:' + found.id] = Math.max(now, (state.meta && +state.meta.updatedAt || 0) + 1, (+it.u || 0) + 1);
    } else if (found.sec === 'day') {
      kid.plan.days[found.bucket] = (kid.plan.days[found.bucket] || []).filter(x => x.id !== found.id);
      state.tombstones['routine:day:' + found.bucket + ':' + found.id] = Math.max(now, (state.meta && +state.meta.updatedAt || 0) + 1, (+it.u || 0) + 1);
      dedupeDayCopies(kid, found.id, found.bucket, now);
    } else {
      kid.plan[found.sec] = (kid.plan[found.sec] || []).filter(x => x.id !== found.id);
      state.tombstones['routine:' + found.sec + ':-:' + found.id] = Math.max(now, (state.meta && +state.meta.updatedAt || 0) + 1, (+it.u || 0) + 1);
    }
    if (state.running[kid.id] && state.running[kid.id].rid === found.id) delete state.running[kid.id];
    kid.u = now;
    touch(); softRefresh();
    if (fcalOpen) renderFamilyCalendar();
    if (settingsUI.open && settingsUI.tab === 'kids') renderSettingsTab(true);
    toast('미션을 삭제했어요');
    return true;
  }
  const kmEdit = { kidId: null, kind: null, id: null, mode: 'date', date: '', days: FD.DAY_KEYS.slice() };
  function kmWeekdayOf(dateStr) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
    if (!m) return FD.dayKeyOfDate(new Date());
    return FD.dayKeyOfDate(new Date(+m[1], +m[2] - 1, +m[3]));
  }
  function openKidMissionModal(kidId, presetDate, editId) {
    if (!isMomMode()) return;
    const kid = kidById(kidId); if (!kid) return;
    const date0 = /^\d{4}-\d{2}-\d{2}$/.test(String(presetDate || '')) ? presetDate : (fcalSel || todayKey());
    kmEdit.kidId = kidId; kmEdit.kind = null; kmEdit.id = null; kmEdit.mode = 'date'; kmEdit.date = date0; kmEdit.days = [kmWeekdayOf(date0)];
    if (editId) {
      const f = findKidMission(kid, editId);
      if (f) {
        kmEdit.kind = f.kind; kmEdit.id = editId;
        if (f.kind === 'temp') { kmEdit.mode = 'date'; kmEdit.date = f.item.date || date0; }
        else {
          kmEdit.mode = 'repeat';
          kmEdit.days = FD.normDays(f.item.days) || (f.sec === 'day' && f.bucket ? [f.bucket] : FD.DAY_KEYS.slice());
          kmEdit.sec = f.sec; kmEdit.bucket = f.bucket;
        }
      }
    }
    renderKidMissionModal();
    const m = $('#kidMissionModal'); if (m) m.hidden = false;
  }
  function closeKidMissionModal() {
    const m = $('#kidMissionModal'); if (m) m.hidden = true;
    kmEdit.kidId = null; kmEdit.id = null; kmEdit.kind = null;
  }
  function renderKidMissionModal() {
    const body = $('#kidMissionBody'); if (!body) return;
    const kid = kidById(kmEdit.kidId); if (!kid) return;
    const f = (kmEdit.id) ? findKidMission(kid, kmEdit.id) : null;
    const src = f ? f.item : { time: '09:00', title: '', min: 10, category: '생활', note: '' };
    const title = $('#kidMissionTitle');
    if (title) title.innerHTML = FD.icon('star', 18) + ' ' + esc(kid.name) + (kmEdit.id ? ' 미션 편집' : ' 미션 추가');
    const isDate = kmEdit.mode === 'date';
    const days = FD.normDays(kmEdit.days) || [];
    const all = days.length === 7;
    const wkd = days.join(',') === 'mon,tue,wed,thu,fri';
    const wke = days.join(',') === 'sat,sun';
    const dayPills = FD.DAY_KEYS.map(d => '<button type="button" class="rp-pill' + (days.indexOf(d) >= 0 ? ' on' : '') + '" data-km-day="' + d + '" aria-pressed="' + (days.indexOf(d) >= 0 ? 'true' : 'false') + '">' + FD.DAY_KO[d] + '</button>').join('');
    body.innerHTML =
      '<div class="chip-row km-modes" role="tablist" aria-label="반복 방식">' +
        '<button type="button" class="kchip' + (isDate ? ' on' : '') + '" data-km-mode="date" role="tab" aria-selected="' + (isDate ? 'true' : 'false') + '">이 날짜만</button>' +
        '<button type="button" class="kchip' + (!isDate ? ' on' : '') + '" data-km-mode="repeat" role="tab" aria-selected="' + (!isDate ? 'true' : 'false') + '">요일별 반복</button>' +
      '</div>' +
      '<div class="grid2">' +
        '<label class="fld"><span>시간</span><input type="time" data-kmf="time" value="' + esc(normTime(src.time)) + '"></label>' +
        '<label class="fld"><span>제목</span><input type="text" maxlength="30" data-kmf="title" value="' + esc(src.title || '') + '" placeholder="예: 수영 · 피아노"></label>' +
        '<label class="fld"><span>분</span><input type="number" min="1" max="240" data-kmf="min" value="' + (+src.min || 10) + '"></label>' +
        '<label class="fld"><span>분류</span><select data-kmf="category">' + FD.CATS.map(c => '<option value="' + c + '"' + (c === (src.category || '생활') ? ' selected' : '') + '>' + c + '</option>').join('') + '</select></label>' +
      '</div>' +
      '<label class="fld"><span>메모 (선택)</span><input type="text" maxlength="80" data-kmf="note" value="' + esc(src.note || '') + '" placeholder="예: 물놀이 가방"></label>' +
      '<div class="km-mode-box km-date' + (isDate ? ' on' : '') + '" data-km-datebox>' +
        '<label class="fld"><span>날짜 <small>이 날짜 하루만 보여요</small></span><input type="date" data-kmf="date" value="' + esc(kmEdit.date || '') + '" aria-label="미션 날짜"></label>' +
      '</div>' +
      '<div class="km-mode-box km-repeat' + (!isDate ? ' on' : '') + '" data-km-repbox>' +
        '<div class="rp-line"><span class="rp-quick">' +
          '<button type="button" class="rp-q' + (all ? ' on' : '') + '" data-km-quick="all">매일</button>' +
          '<button type="button" class="rp-q' + (wkd ? ' on' : '') + '" data-km-quick="weekday">평일</button>' +
          '<button type="button" class="rp-q' + (wke ? ' on' : '') + '" data-km-quick="weekend">주말</button>' +
        '</span><span class="rp-days">' + dayPills + '</span><span class="rp-badge" data-km-daysbadge>' + esc(days.length ? FD.daysLabel(days) : '요일 선택') + '</span></div>' +
      '</div>' +
      '<div class="panel-foot">' +
        (kmEdit.id ? '<button type="button" class="btn btn-sm btn-danger-soft" data-km-del-edit>삭제</button><span class="grow"></span>' : '') +
        '<button type="button" class="btn btn-soft" data-km-cancel>취소</button>' +
        '<button type="button" class="btn btn-primary" data-km-save>저장</button>' +
      '</div>';
  }
  function syncKmUI() {
    const body = $('#kidMissionBody'); if (!body) return;
    const isDate = kmEdit.mode === 'date';
    $$('[data-km-mode]', body).forEach(b => { const on = (b.dataset.kmMode === 'date') === isDate; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
    const db = body.querySelector('[data-km-datebox]'); if (db) db.classList.toggle('on', isDate);
    const rb = body.querySelector('[data-km-repbox]'); if (rb) rb.classList.toggle('on', !isDate);
    const days = FD.normDays(kmEdit.days) || [];
    const all = days.length === 7;
    $$('[data-km-day]', body).forEach(b => { const on = days.indexOf(b.dataset.kmDay) >= 0; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    $$('[data-km-quick]', body).forEach(b => { const q = b.dataset.kmQuick; const on = q === 'all' ? all : (q === 'weekday' ? days.join(',') === 'mon,tue,wed,thu,fri' : days.join(',') === 'sat,sun'); b.classList.toggle('on', on); });
    const bd = body.querySelector('[data-km-daysbadge]'); if (bd) bd.textContent = days.length ? FD.daysLabel(days) : '요일 선택';
  }
  function saveKidMission() {
    const body = $('#kidMissionBody'); if (!body) return;
    const kid = kidById(kmEdit.kidId); if (!kid) return;
    const q = (k) => body.querySelector('[data-kmf="' + k + '"]');
    const time = normTime(q('time') ? q('time').value : '09:00');
    const title = String((q('title') && q('title').value) || '').trim().slice(0, 30);
    if (!title) { toast('제목을 적어 주세요 (예: 수영)'); if (q('title')) q('title').focus(); return; }
    const min = Math.max(1, Math.min(600, parseInt((q('min') && q('min').value) || '10', 10) || 10));
    const category = FD.CATS.indexOf(q('category').value) >= 0 ? q('category').value : '생활';
    const note = String((q('note') && q('note').value) || '').trim().slice(0, 80);
    const now = Date.now();
    if (kmEdit.mode === 'date') {
      const dv = q('date') ? String(q('date').value || '').slice(0, 10) : '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dv)) { toast('날짜를 골라 주세요'); return; }
      if (kmEdit.kind === 'temp' && kmEdit.id) {
        const it = (kid.tempItems || []).find(x => x.id === kmEdit.id);
        if (it) Object.assign(it, { date: dv, time: time, title: title, min: min, category: category, note: note, u: now });
      } else if (kmEdit.kind === 'repeat' && kmEdit.id) {
        /* 반복 미션을 이 날짜만으로 바꿈 → 반복 목록에서 빼고 이 날짜 일정으로 이동 */
        const f = findKidMission(kid, kmEdit.id);
        if (f && f.kind === 'repeat') {
          if (!state.tombstones) state.tombstones = {};
          if (f.sec === 'day') { kid.plan.days[f.bucket] = (kid.plan.days[f.bucket] || []).filter(x => x.id !== f.id); state.tombstones['routine:day:' + f.bucket + ':' + f.id] = now; }
          else { kid.plan[f.sec] = (kid.plan[f.sec] || []).filter(x => x.id !== f.id); state.tombstones['routine:' + f.sec + ':-:' + f.id] = now; }
        }
        kid.tempItems = kid.tempItems || [];
        kid.tempItems.push({ id: uid('t'), date: dv, time: time, title: title, min: min, category: category, linkedSupplyId: '', note: note, u: now });
      } else {
        kid.tempItems = kid.tempItems || [];
        const nt = { id: uid('t'), date: dv, time: time, title: title, min: min, category: category, linkedSupplyId: '', note: note, u: now };
        if (kid.tempItems.some(x => x.date === dv && x.time === nt.time && x.title === nt.title)) { toast('같은 날짜·시간에 같은 미션이 이미 있어요'); return; }
        kid.tempItems.push(nt);
      }
      kid.u = now;
    } else {
      const days = FD.normDays(kmEdit.days);
      if (!days || !days.length) { toast('요일을 하나 이상 골라 주세요'); return; }
      if (kmEdit.kind === 'repeat' && kmEdit.id) {
        const f = findKidMission(kid, kmEdit.id);
        if (f && f.kind === 'repeat') {
          Object.assign(f.item, { time: time, title: title, min: min, category: category, note: note, u: now });
          FD.setItemDays(f.item, days);
          if (f.sec === 'day' && f.bucket) dedupeDayCopies(kid, f.id, f.bucket, now);
        }
      } else {
        if (kmEdit.kind === 'temp' && kmEdit.id) {
          if (!state.tombstones) state.tombstones = {};
          kid.tempItems = (kid.tempItems || []).filter(x => x.id !== kmEdit.id);
          state.tombstones['temp:' + kmEdit.id] = now;
        }
        const bucket = days[0];
        const nt = FD.newSourceItem({ id: uid('r'), time: time, title: title, min: min, category: category, note: note, u: now, days: days });
        const list = kid.plan.days[bucket];
        if (list.some(x => x.title === nt.title && x.time === nt.time)) { toast('같은 시간에 같은 미션이 이미 있어요'); return; }
        list.push(nt);
      }
      kid.u = now;
    }
    closeKidMissionModal();
    const wasKEdit = !!kmEdit.kind; const kMode = kmEdit.mode; const kDate = kmEdit.date;
    touch(); softRefresh();
    if (fcalOpen) renderFamilyCalendar();
    if (settingsUI.open && settingsUI.tab === 'kids') renderSettingsTab(true);
    toast(wasKEdit ? '✏️ 미션을 고쳤어요' : (kMode === 'date' ? '＋ ' + String(kDate || '이 날짜').slice(5).replace('-', '/') + ' 이 날짜만 미션을 추가했어요' : '＋ 미션을 추가했어요'));
  }

  /* ---------------- .ics 캘린더 내보내기 (RFC 5545 · Asia/Seoul · VALARM) ---------------- */
  const ICS_DAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  function icsEscape(s) {
    return String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  }
  function icsFold(line) {
    try {
      const enc = new TextEncoder();
      if (enc.encode(line).length <= 75) return line;
      const out = []; let cur = '', curLen = 0;
      for (const ch of line) {
        const bl = enc.encode(ch).length;
        if (cur && curLen + bl > 75) { out.push(cur); cur = ' ' + ch; curLen = 1 + bl; }
        else { cur += ch; curLen += bl; }
      }
      if (cur) out.push(cur);
      return out.join('\r\n');
    } catch (e) { return line; }
  }
  function icsDate(d) { return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()); }
  function icsLocalDT(d) { return icsDate(d) + 'T' + pad2(d.getHours()) + pad2(d.getMinutes()) + '00'; }
  function icsUtcStamp(d) {
    return d.getUTCFullYear() + pad2(d.getUTCMonth() + 1) + pad2(d.getUTCDate()) + 'T' + pad2(d.getUTCHours()) + pad2(d.getUTCMinutes()) + pad2(d.getUTCSeconds()) + 'Z';
  }
  function buildMomICS(now) {
    now = now || new Date();
    const L = [];
    L.push('BEGIN:VCALENDAR');
    L.push('VERSION:2.0');
    L.push('PRODID:-//twoai_mom//family-dashboard//KO');
    L.push('CALSCALE:GREGORIAN');
    L.push('METHOD:PUBLISH');
    L.push('X-WR-CALNAME:엄마 일정');
    L.push('X-WR-TIMEZONE:Asia/Seoul');
    L.push('BEGIN:VTIMEZONE');
    L.push('TZID:Asia/Seoul');
    L.push('BEGIN:STANDARD');
    L.push('DTSTART:19700101T000000');
    L.push('TZOFFSETFROM:+0900');
    L.push('TZOFFSETTO:+0900');
    L.push('TZNAME:KST');
    L.push('END:STANDARD');
    L.push('END:VTIMEZONE');
    const stamp = icsUtcStamp(now);
    const today0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    momSorted().forEach(it => {
      const days = momActiveDays(it);
      let d = new Date(today0.getTime());
      if (days.indexOf(d.getDay()) < 0) {
        for (let k = 1; k <= 7; k++) {
          const t = new Date(today0.getTime() + k * 86400000);
          if (days.indexOf(t.getDay()) >= 0) { d = t; break; }
        }
      }
      const tm = toMin(it.time);
      const start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(tm / 60), tm % 60, 0);
      const end = new Date(start.getTime() + 30 * 60000);
      const rb = Math.max(0, Math.round(+it.remindBefore || 0));
      const uidSafe = String(it.id).replace(/[^A-Za-z0-9_-]/g, '') || 'item';
      L.push('BEGIN:VEVENT');
      L.push('UID:mom-' + uidSafe + '@family-dashboard');
      L.push('DTSTAMP:' + stamp);
      L.push('DTSTART;TZID=Asia/Seoul:' + icsLocalDT(start));
      L.push('DTEND;TZID=Asia/Seoul:' + icsLocalDT(end));
      if (days.length === 7) L.push('RRULE:FREQ=DAILY');
      else if (days.length > 0) L.push('RRULE:FREQ=WEEKLY;BYDAY=' + days.slice().sort((a, b) => a - b).map(x => ICS_DAY[x]).join(','));
      L.push('SUMMARY:' + icsEscape(it.title));
      L.push('CATEGORIES:' + icsEscape(it.category || '일정'));
      if (it.note) L.push('DESCRIPTION:' + icsEscape(it.note));
      L.push('BEGIN:VALARM');
      L.push('ACTION:DISPLAY');
      L.push('DESCRIPTION:' + icsEscape(it.title + ' 알림'));
      L.push('TRIGGER:-PT' + rb + 'M');
      L.push('END:VALARM');
      L.push('END:VEVENT');
    });
    L.push('END:VCALENDAR');
    return L.map(icsFold).join('\r\n') + '\r\n';
  }
  function downloadMomICS() {
    const ics = buildMomICS(new Date());
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'family-mom-schedule.ics';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast('📅 엄마 일정 캘린더(.ics) 파일을 저장했어요');
  }

  /* ---------------- weather (같은 출처 weather.json 1순위 → Open-Meteo 폴백 · 남양주 다산동) ---------------- */
  const WEATHER_PLACE = '남양주 다산동';
  const WEATHER_LAT = 37.6249, WEATHER_LON = 127.1520;
  const WEATHER_URL = 'https://api.open-meteo.com/v1/forecast?latitude=37.6249&longitude=127.1520&current=temperature_2m,apparent_temperature,weather_code,relative_humidity_2m&daily=temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max&timezone=Asia%2FSeoul&forecast_days=1';
  /* GitHub Actions가 30분마다 갱신하는 같은 출처 ./weather.json (외부 TLS/CORS 없이 항상 최신) */
  const WEATHER_JSON = './weather.json';
  const WEATHER_JSON_BUCKET = 30 * 60 * 1000;
  const WMO = {
    0: ['☀️', '맑음'], 1: ['🌤️', '대체로 맑음'], 2: ['⛅', '구름 조금'], 3: ['☁️', '흐림'],
    45: ['🌫️', '안개'], 48: ['🌫️', '서리 안개'],
    51: ['🌦️', '약한 이슬비'], 53: ['🌦️', '이슬비'], 55: ['🌦️', '짙은 이슬비'], 56: ['🌧️', '어는 이슬비'], 57: ['🌧️', '어는 이슬비'],
    61: ['🌧️', '약한 비'], 63: ['🌧️', '비'], 65: ['🌧️', '강한 비'], 66: ['🌧️', '어는 비'], 67: ['🌧️', '어는 비'],
    71: ['🌨️', '약한 눈'], 73: ['🌨️', '눈'], 75: ['🌨️', '강한 눈'], 77: ['🌨️', '눈알'],
    80: ['🌦️', '약한 소나기'], 81: ['🌧️', '소나기'], 82: ['⛈️', '강한 소나기'], 85: ['🌨️', '눈 소나기'], 86: ['🌨️', '강한 눈 소나기'],
    95: ['⛈️', '뇌우'], 96: ['⛈️', '우박 뇌우'], 99: ['⛈️', '강한 우박 뇌우']
  };
  let weather = null;
  let wFetching = false;

  /* 설정에 다른 지역 좌표(weatherLat/weatherLon)가 있으면 내장 weather.json 대신 그 좌표로 직접 조회 */
  function weatherLocOverride() {
    try {
      const s = (state && state.settings) ? state.settings : {};
      const lat = parseFloat(s.weatherLat), lon = parseFloat(s.weatherLon);
      if (!isNaN(lat) && !isNaN(lon) && (Math.abs(lat - WEATHER_LAT) > 0.0001 || Math.abs(lon - WEATHER_LON) > 0.0001)) {
        return { lat: lat, lon: lon, place: s.weatherPlace || '내 지역' };
      }
    } catch (e) {}
    return null;
  }
  function weatherApiUrl(loc) {
    if (!loc) return WEATHER_URL;
    return 'https://api.open-meteo.com/v1/forecast?latitude=' + loc.lat + '&longitude=' + loc.lon + '&current=temperature_2m,apparent_temperature,weather_code,relative_humidity_2m&daily=temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max&timezone=Asia%2FSeoul&forecast_days=1';
  }
  function weatherJsonUrl() {
    return WEATHER_JSON + '?t=' + Math.floor(Date.now() / WEATHER_JSON_BUCKET);
  }

  function loadWeatherCache() {
    try { const j = JSON.parse(localStorage.getItem(WEATHER_KEY) || 'null'); return (j && typeof j === 'object') ? j : null; } catch (e) { return null; }
  }
  function saveWeatherCache() { try { localStorage.setItem(WEATHER_KEY, JSON.stringify(weather)); } catch (e) {} }

  async function fetchWeather() {
    const loc = weatherLocOverride();
    const sources = loc ? ['direct'] : ['local', 'direct'];
    let loaded = false;
    for (const source of sources) {
      try {
        const url = source === 'local' ? weatherJsonUrl() : weatherApiUrl(loc);
        const r = await fetch(url, { cache: 'no-store' });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const j = await r.json();
        const cur = j.current || {}, daily = j.daily || {};
        if (cur.temperature_2m === undefined || cur.temperature_2m === null) throw new Error('no data');
        if (source === 'local') {
          const dstr = String(cur.time || '').slice(0, 10);
          if (dstr && dstr !== todayKey()) throw new Error('stale');
        }
        weather = {
          ok: true,
          temp: Math.round(cur.temperature_2m * 10) / 10,
          feels: cur.apparent_temperature,
          code: cur.weather_code,
          hum: cur.relative_humidity_2m,
          max: daily.temperature_2m_max ? Math.round(daily.temperature_2m_max[0] * 10) / 10 : null,
          min: daily.temperature_2m_min ? Math.round(daily.temperature_2m_min[0] * 10) / 10 : null,
          pop: daily.precipitation_probability_max ? daily.precipitation_probability_max[0] : null,
          time: String(cur.time || '').slice(11, 16),
          place: j.location || (loc ? loc.place : WEATHER_PLACE),
          src: source,
          fetchedAt: Date.now()
        };
        loaded = true;
        break;
      } catch (e) { /* weather.json 실패 → Open-Meteo 직접 요청으로 폴백 */ }
    }
    if (!loaded) weather = Object.assign({}, weather || {}, { ok: false, errAt: Date.now() });
    saveWeatherCache();
    renderWeather();
  }

  function weatherMaybeRefresh() {
    if (wFetching) return;
    const now = Date.now();
    const stale = !weather || !weather.fetchedAt || (now - weather.fetchedAt > 30 * 60 * 1000);
    const errRecent = weather && weather.ok === false && weather.errAt && (now - weather.errAt < 60 * 1000);
    if (stale && !errRecent) {
      wFetching = true;
      fetchWeather().then(() => { wFetching = false; }).catch(() => { wFetching = false; });
    }
  }

  function renderWeather() {
    const box = $('#weatherBox'); if (!box) return;
    if (!weather || weather.temp === undefined) {
      if (weather && weather.ok === false) {
        box.innerHTML = '<span class="w-ico">' + FD.icon('partly', 24) + '</span><div class="w-main"><span class="w-desc">날씨를 불러오지 못했어요 · 잠시 후 다시 시도</span></div>';
        box.classList.add('offline');
      } else {
        box.innerHTML = '<span class="w-ico">' + FD.icon('partly', 24) + '</span><div class="w-main"><span class="w-desc">날씨 불러오는 중…</span></div>';
        box.classList.remove('offline');
      }
      return;
    }
    const info = WMO[weather.code] || ['🌡️', '날씨'];
    const off = weather.ok === false;
    box.classList.toggle('offline', off);
    box.innerHTML = '<span class="w-ico">' + FD.iconFromEmoji(info[0], 24) + '</span>' +
      '<div class="w-main"><span class="w-temp">' + weather.temp + '°</span><span class="w-desc">' + info[1] + (off ? ' · 오프라인' : '') + '</span></div>' +
      '<div class="w-sub"><span class="w-range">최고 ' + (weather.max == null ? '-' : weather.max) + '° · 최저 ' + (weather.min == null ? '-' : weather.min) + '°' + (weather.pop ? ' · 강수 ' + weather.pop + '%' : '') + '</span>' +
      '<span class="w-loc">' + esc(weather.place || WEATHER_PLACE) + ' · ' + (off ? '저장된 값' : ((weather.time || '') + ' 기준')) + '</span></div>';
  }

  /* ---------------- night mode ---------------- */
  let nightPeekUntil = 0;
  function inNightWindow(now) {
    const s = toMin(state.settings.nightStart), e = toMin(state.settings.nightEnd);
    const m = now.getHours() * 60 + now.getMinutes();
    if (s === e) return false;
    return s < e ? (m >= s && m < e) : (m >= s || m < e);
  }
  function isNightNow(now) {
    now = now || new Date();
    if (state.ui.nightOverride === 'on') return true;
    if (state.ui.nightOverride === 'off') return false;
    return !!(state.settings.nightAuto && inNightWindow(now));
  }
  function updateNight(now) {
    now = now || new Date();
    const on = isNightNow(now);
    const ov = $('#nightOverlay'); if (!ov) return;
    const peek = on && nightPeekUntil > now.getTime();
    if (on) { ov.hidden = false; ov.classList.toggle('peek', peek); }
    else { ov.hidden = true; ov.classList.remove('peek'); }
    const b = $('#btnNight');
    if (b) {
      const label = on ? '밝게' : '야간';
      if (b.dataset.label !== label) {
        b.dataset.label = label;
        b.innerHTML = '<span class="tb-ico">' + FD.icon(on ? 'sun' : 'moon', 15) + '</span><span class="tb-txt">' + label + '</span>';
        b.classList.toggle('active', on);
        b.title = on ? '밝게 보기 (야간 모드 끄기)' : '야간 수면 시계 모드';
      }
    }
  }

  /* ---------------- wake lock ---------------- */
  let wakeLock = null;
  let wakeStatus = 'idle';
  let lastWakeTry = 0;
  function acquireWakeLock(force) {
    const now = Date.now();
    if (!force && wakeStatus === 'on') return;
    if (!force && now - lastWakeTry < 4000) return;
    lastWakeTry = now;
    if (!('wakeLock' in navigator)) { wakeStatus = 'unsupported'; updateWakeStatus(); return; }
    try {
      if (wakeLock && !wakeLock.released) { wakeStatus = 'on'; updateWakeStatus(); return; }
      navigator.wakeLock.request('screen').then(l => {
        wakeLock = l; wakeStatus = 'on'; updateWakeStatus();
        l.addEventListener('release', () => {
          wakeLock = null;
          if (document.visibilityState === 'visible') wakeStatus = 'idle';
          updateWakeStatus();
        });
      }).catch(() => { wakeStatus = 'denied'; updateWakeStatus(); });
    } catch (e) { wakeStatus = 'denied'; updateWakeStatus(); }
  }
  function updateWakeStatus() {
    const el = $('#wakeStatus'); if (!el) return;
    const map = {
      on: '🟢 작동 중 — 화면이 저절로 꺼지지 않아요',
      idle: '⚪ 대기 중 — 화면을 한 번 톡 누르면 켜져요',
      unsupported: '🟡 이 브라우저는 화면 켜짐 유지를 지원하지 않아요. 아래 기기 설정을 꺼 주세요.',
      denied: '🔴 화면 켜짐 유지가 거절됐어요. 화면을 톡 누르면 다시 시도해요.'
    };
    el.textContent = map[wakeStatus] || map.idle;
  }

  /* ---------------- actions ---------------- */
  /* 아이별 보상 상점 / 부모 설정 */
  /* 활동 기록 및 주간 성장 리포트 */
  var growthKidId='', growthOffset=0;
  var growthLabels={reading:'독서',english:'영어 노출',play:'발달놀이'};
  var growthIcons={reading:'bookOpen',english:'abc',play:'puzzle'};
  function growthLogIcon(a) {
    if (a && a.type === 'reading' && a.subType === 'en') return 'bookEn';
    if (a && a.type === 'reading' && a.subType === 'ko') return 'bookKo';
    return growthIcons[a && a.type] || 'note';
  }
  function growthLogLabel(a) {
    if (a && a.type === 'reading' && a.subType === 'en') return '영어책';
    if (a && a.type === 'reading' && a.subType === 'ko') return '한글책';
    return growthLabels[a && a.type] || '활동';
  }
  function growthHTML(kid) {
    var w=FD.growthWeek(kid,growthOffset,new Date()), h='', day=['월','화','수','목','금','토','일'];
    var tb=FD.bookCounts(kid,todayKey()), wkLbl=(growthOffset===0?'이번 주':'그 주');
    var lToday=(kid.learn&&kid.learn[todayKey()])||{}, tToday=(kid.toggles&&kid.toggles[todayKey()])||{};
    var arT=Math.max(0,Math.floor(+(((lToday.ar||{}).n))||0)), calcT=Math.max(0,Math.floor(+(((lToday.calc||{}).n))||0));
    var vidT=!!(tToday.video&&tToday.video.v), todT=!!(tToday.todo&&tToday.todo.v);
    var lw=w.learn||{ar:0,calc:0}, tw=w.toggles||{video:0,todo:0};
    h+='<section class="growth-panel"><h3>책육아·엄마표 영어 기록</h3><div class="growth-form"><label>날짜<input id="growDate" type="date" value="'+todayKey()+'" max="'+todayKey()+'"></label><label>활동<select id="growType"><option value="reading">독서</option><option value="english">영어 노출</option><option value="play">발달놀이</option></select></label><label>활동 내용<input id="growNote" type="text" maxlength="80" placeholder="책 제목, 영상, 놀이 (선택)"></label><label>활동 시간 (분)<input id="growMinutes" type="number" min="0" max="600" value="0" placeholder="선택"></label></div><button class="growth-primary" type="button" data-growth-action="add">'+FD.icon('plus', 14)+' 활동 기록하기</button></section>';
    h+='<section class="growth-panel"><h3>주간 성장 리포트</h3><div class="growth-week"><button type="button" data-growth-action="prev">이전 주</button><b>'+w.start.slice(5)+' ~ '+w.end.slice(5)+'</b><button type="button" data-growth-action="next"'+(growthOffset===0?' disabled':'')+'>다음 주</button></div>';
    h+='<div class="growth-books" aria-label="책 읽은 권수">'+
      '<div class="gb gb-ko"><small>'+FD.icon('bookKo', 13)+' 오늘 한글책</small><strong>'+tb.ko+'권</strong></div>'+
      '<div class="gb gb-en"><small>'+FD.icon('bookEn', 13)+' 오늘 영어책</small><strong>'+tb.en+'권</strong></div>'+
      '<div class="gb gb-ko"><small>'+FD.icon('bookKo', 13)+' '+wkLbl+' 한글책</small><strong>'+w.books.ko+'권</strong></div>'+
      '<div class="gb gb-en"><small>'+FD.icon('bookEn', 13)+' '+wkLbl+' 영어책</small><strong>'+w.books.en+'권</strong></div>'+
      '</div>'+
      '<div class="growth-books growth-learn" aria-label="오늘 학습 기록">'+
      '<div class="gb gb-ar"><small>'+FD.icon('ar', 13)+' 오늘 AR</small><strong>'+arT+'개</strong></div>'+
      '<div class="gb gb-calc"><small>'+FD.icon('calc', 13)+' 오늘 1프로연산</small><strong>'+calcT+'개</strong></div>'+
      '<div class="gb gb-video"><small>'+FD.icon('video', 13)+' 오늘 영어영상</small><strong>'+(vidT?'O':'X')+'</strong></div>'+
      '<div class="gb gb-todo"><small>'+FD.icon('todo', 13)+' 오늘 토도원</small><strong>'+(todT?'O':'X')+'</strong></div>'+
      '</div>';
    h+='<div class="growth-stats"><div><small>루틴 완료</small><strong>'+w.routines+'개</strong></div><div><small>생활습관·수면</small><strong>'+w.habits+'개</strong></div><div><small>독서</small><strong>'+w.counts.reading+'회</strong><span>'+w.minutes.reading+'분</span></div><div><small>영어 노출</small><strong>'+w.counts.english+'회</strong><span>'+w.minutes.english+'분</span></div><div><small>발달놀이</small><strong>'+w.counts.play+'회</strong><span>'+w.minutes.play+'분</span></div><div><small>AR ('+wkLbl+')</small><strong>'+lw.ar+'개</strong></div><div><small>1프로연산 ('+wkLbl+')</small><strong>'+lw.calc+'개</strong></div><div><small>영어영상 ('+wkLbl+')</small><strong>'+tw.video+'일</strong></div><div><small>토도원 ('+wkLbl+')</small><strong>'+tw.todo+'일</strong></div></div>';
    h+='<div class="growth-days">';
    for(var i=0;i<w.days.length;i++){var d=w.days[i];h+='<div><b>'+day[i]+'</b><small>'+d.date.slice(8)+'일</small><span>'+d.routines+'개</span><small>활동 '+d.activities+'회</small></div>';}
    h+='</div><p class="growth-hint">루틴 완료 기록과 별도로 입력한 독서·영어·놀이를 집계해요. 생활습관은 현재 루틴 분류 기준이에요. 한글책·영어책 버튼으로 누른 책도 독서와 책 권수에 함께 들어가요. 아이 카드의 AR·1프로연산 개수와 영어영상·토도원 O/X도 날짜별로 함께 집계돼요.</p>';
    h+='<label class="growth-praise">이번 주 칭찬 한마디<textarea id="growthPraise" maxlength="240" rows="3" placeholder="스스로 해낸 일을 칭찬해 주세요">'+esc(typeof w.praise==='object'?w.praise.text:w.praise)+'</textarea></label><button class="growth-primary" type="button" data-growth-action="praise">칭찬 저장</button></section>';
    h+='<section class="growth-panel"><h3>이번 주 활동 기록</h3>';
    if(!w.logs.length)h+='<p class="growth-hint">아직 기록이 없어요. 작은 활동부터 한 번 기록해 보세요.</p>';
    for(var j=0;j<w.logs.length;j++){var a=w.logs[j];h+='<div class="growth-log"><span><b>'+FD.icon(growthLogIcon(a), 13)+' '+esc(growthLogLabel(a))+'</b><small>'+a.date.slice(5)+(a.books?' · '+a.books+'권':(a.minutes?' · '+a.minutes+'분':''))+'</small><span>'+esc(a.title||'활동 완료')+'</span></span><button type="button" class="btn btn-sm" data-growth-delete="'+esc(a.id)+'">삭제</button></div>';}
    return h+'</section>';
  }
  function renderGrowth(){var kid=kidById(growthKidId);if(!kid)return;document.getElementById('growthTitle').innerHTML=FD.icon('sprout', 20)+' '+esc(kid.name)+' 독서·영어·놀이';document.getElementById('growthBody').innerHTML=growthHTML(kid);}
  function openGrowth(kidId){growthKidId=kidId;growthOffset=0;renderGrowth();document.getElementById('growthModal').hidden=false;}
  function closeGrowth(){growthKidId='';document.getElementById('growthModal').hidden=true;}
  function bindGrowth(){
    var modal=document.getElementById('growthModal'); if(!modal)return;
    document.getElementById('growthClose').addEventListener('click',closeGrowth);
    modal.addEventListener('click',function(e){
      if(e.target===modal){closeGrowth();return;}
      var b=e.target,kid=kidById(growthKidId);if(!kid)return;
      while(b && b!==modal && !b.hasAttribute('data-growth-action') && !b.hasAttribute('data-growth-delete'))b=b.parentNode;
      if(!b||b===modal||b.disabled)return;
      var act=b.getAttribute('data-growth-action'), now=Date.now(), d=FD.growthData(kid), del=b.getAttribute('data-growth-delete');
      if(act==='prev'){growthOffset--;renderGrowth();return;}
      if(act==='next'){growthOffset=Math.min(0,growthOffset+1);renderGrowth();return;}
      if(act==='add'){
        if(!FD.growthAdd(kid,document.getElementById('growDate').value,document.getElementById('growType').value,document.getElementById('growNote').value,+(document.getElementById('growMinutes').value||0),now)){toast('날짜와 활동 시간을 확인해 주세요');return;}
        var date=FD.dateFromKey(document.getElementById('growDate').value), today=new Date();
        var mon=FD.addDays(today,-((today.getDay()+6)%7)); growthOffset=Math.min(0,Math.floor((Date.UTC(date.getFullYear(),date.getMonth(),date.getDate())-Date.UTC(mon.getFullYear(),mon.getMonth(),mon.getDate()))/604800000));
      }else if(act==='praise'){
        var w=FD.growthWeek(kid,growthOffset,new Date());d.praise[w.start]={text:String(document.getElementById('growthPraise').value||'').slice(0,240),u:now};
      }else if(del){if(!window.confirm('이 활동 기록을 삭제할까요?'))return;for(var i=0;i<d.logs.length;i++)if(d.logs[i].id===del){if(FD.isBookLog(d.logs[i])){if(FD.bookUndo(kid,del,now)<0){toast('이미 사용한 포인트는 부모님에게 문의해 주세요');return;}}else{d.logs[i].deleted=true;d.logs[i].u=now;}break;}}
      else return;
      kid.u=now;touch();renderGrowth();renderBoard();updateDynamic(new Date());toast('성장 기록을 저장했어요');
    });
    document.addEventListener('keydown',function(e){if(e.keyCode===27&&growthKidId)closeGrowth();});
  }
  var rewardShopKidId = '';
  function refreshRewardShop() {
    var kid = kidById(rewardShopKidId), body = document.getElementById('rewardBody');
    if (!kid || !body) return;
    var html = rewardHTML(kid);
    if (body._rewardHTML !== html) { body.innerHTML = html; body._rewardHTML = html; }
    document.getElementById('rewardTitle').innerHTML = FD.icon('gift', 20) + ' ' + esc(kid.name) + ' 보상 상점';
  }
  function openRewardShop(kidId) {
    rewardShopKidId = kidId; refreshRewardShop();
    document.getElementById('rewardModal').hidden = false;
  }
  function closeRewardShop() {
    rewardShopKidId = ''; document.getElementById('rewardModal').hidden = true;
  }
  function bindRewardShop() {
    var modal = document.getElementById('rewardModal');
    if (!modal) return;
    document.getElementById('rewardClose').addEventListener('click', closeRewardShop);
    modal.addEventListener('click', function(e) {
      if (e.target === modal) { closeRewardShop(); return; }
      var button = e.target;
      while (button && button !== modal && !button.hasAttribute('data-reward-request')) button = button.parentNode;
      if (button && button !== modal && !button.disabled) { requestReward(kidById(rewardShopKidId),button.getAttribute('data-reward-request')); refreshRewardShop(); }
    });
    document.addEventListener('keydown', function(e) { if (e.keyCode === 27 && rewardShopKidId) closeRewardShop(); });
  }
  function rewardHTML(kid) {
    var d = FD.rewardData(kid), pending = FD.rewardPending(kid), h = '<div class="reward-head"><b>' + FD.icon('star', 13) + ' 보유 ' + (kid.points || 0) + 'P</b><span>시간 안에 완료 +10P</span></div>';
    for (var i = 0; i < d.catalog.length; i++) {
      var item = d.catalog[i], remain = Math.max(0, item.price - (+kid.points || 0));
      h += '<div class="reward-item"><span><b>' + esc(item.title) + '</b><small>' + item.price + 'P · ' + (remain ? remain + 'P 더 모으기' : '교환 가능') + '</small></span><button type="button" class="reward-btn" data-reward-request="' + esc(item.id) + '" data-kid="' + esc(kid.id) + '"' + (remain || pending ? ' disabled' : '') + '>' + (pending && pending.title === item.title ? '승인 대기' : '교환') + '</button></div>';
    }
    return h;
  }
  function rewardSettingsHTML(kid) {
    var d = FD.rewardData(kid), pending = FD.rewardPending(kid), h = '<div class="panel"><h3>' + FD.icon('gift', 18) + ' 보상 상점 · 보너스</h3><p class="note">제한 시간 안에 미션 완료 +10P / 시간 초과 또는 타이머 없이 완료 0P. 부모가 교환을 승인하면 상품의 포인트만큼 차감돼요.</p>';
    if (pending) h += '<div class="reward-item"><span><b>' + esc(pending.title) + '</b><small>' + pending.price + 'P 교환 신청</small></span><button type="button" class="btn" data-reward-approve>교환 승인</button><button type="button" class="btn" data-reward-reject>거절</button></div>';
    else h += '<p class="note">대기 중인 교환 신청 없음</p>';
    h += '<div class="row"><label class="fld inline"><span>보너스 포인트</span><input id="bonusAmount" type="number" min="1" max="10000" step="1" value="10" style="width:80px"></label><button type="button" class="btn btn-soft" data-reward-bonus>' + FD.icon('star', 14) + ' 보너스 지급</button></div>';
    h += '<div class="row"><label class="fld"><span>보상 이름</span><input id="rewardName" type="text" maxlength="30" placeholder="보상 이름"></label><label class="fld"><span>필요 포인트</span><input id="rewardPrice" type="number" min="1" max="10000" value="200"></label><button type="button" class="btn" data-reward-add>' + FD.icon('plus', 14) + ' 추가</button></div>';
    for (var i = 0; i < d.catalog.length; i++) h += '<div class="reward-item"><b class="ri-name">' + esc(d.catalog[i].title) + '</b><span class="ri-pts">' + d.catalog[i].price + 'P</span><button type="button" class="btn btn-sm" data-reward-remove="' + esc(d.catalog[i].id) + '">삭제</button></div>';
    h += '<h3>최근 교환·보너스 기록</h3>';
    for (var j = d.history.length - 1; j >= 0 && j >= d.history.length - 10; j--) {
      var r = d.history[j];
      h += '<div class="reward-item"><span>' + esc(r.title) + '</span><b>' + (r.status === 'bonus' ? '+' + r.price + 'P' : r.status === 'approved' ? '-' + r.price + 'P' : r.status === 'pending' ? '승인 대기' : r.status === 'undone' ? '취소' : '거절') + '</b></div>';
    }
    return h + '</div>';
  }
  function rewardAdmin(kid, action, value) {
    if (!kid || (pinRec && !pinUI.unlocked)) return;
    var now = Date.now(), d = FD.rewardData(kid), ok = false;
    if (action === 'approve' || action === 'reject') ok = FD.rewardResolve(kid, action === 'approve', now);
    else if (action === 'bonus') ok = FD.rewardBonus(kid, +(document.getElementById('bonusAmount').value), now);
    else if (action === 'add') {
      var title = String(document.getElementById('rewardName').value || '').trim(), price = +document.getElementById('rewardPrice').value;
      if (title && price > 0 && price <= 10000 && Math.floor(price) === price) { d.catalog.push({id:uid('reward'),title:title,price:price}); ok = true; }
    } else if (action === 'remove') {
      for (var i = 0; i < d.catalog.length; i++) if (d.catalog[i].id === value) { d.catalog.splice(i,1); ok = true; break; }
    }
    if (!ok) { toast('포인트 또는 입력값을 확인해 주세요'); return; }
    kid.u = now; touch(); softRefresh(); renderSettingsTab(true); toast('저장했어요');
  }
  function requestReward(kid, rewardId) {
    if (!kid || !FD.rewardRequest(kid, rewardId, Date.now())) { toast('포인트 또는 교환 신청을 확인해 주세요'); return; }
    touch(); softRefresh(); toast('🎁 부모님에게 교환을 신청했어요!');
  }

  /* 아이가 직접 누르는 📕 한글책 +1권 / 📘 영어책 +1권 — 기록 1건 + 포인트 +1P + ↩ 취소 토스트 */
  function addBookReading(kidId, sub, btnEl) {
    const kid = kidById(kidId); if (!kid) return;
    if (sub !== 'ko' && sub !== 'en') return;
    ensureAudio();
    const log = FD.bookAdd(kid, sub, Date.now());
    if (!log) { toast('책 기록을 저장하지 못했어요'); return; }
    const counts = FD.bookCounts(kid, todayKey());
    const n = sub === 'en' ? counts.en : counts.ko;
    const label = sub === 'en' ? '📘 영어책' : '📕 한글책';
    chime('done');
    try { playClip('done_good'); } catch (e) {}
    if (btnEl) { const rc = btnEl.getBoundingClientRect(); starBurst(rc.left + rc.width / 2, rc.top + Math.min(rc.height / 2, 28)); }
    touch();
    renderBoard();
    updateDynamic(new Date());
    const logId = log.id;
    toast(label + ' 오늘 ' + n + '권째! +1P', {
      actionLabel: '↩ 취소', duration: 6000,
      onAction: () => {
        const k = kidById(kidId); if (!k) return;
        const r = FD.bookUndo(k, logId, Date.now());
        if (r < 0) { toast(r === -2 ? '이미 사용한 포인트는 부모님에게 문의해 주세요' : '이미 취소된 기록이에요'); return; }
        chime('soft');
        touch(); renderBoard(); updateDynamic(new Date());
        toast('↩ ' + label + ' 기록을 취소했어요 (-1P)');
      }
    });
  }

  function toggleDone(kidId, rid, btnEl) {
    const kid = kidById(kidId); if (!kid) return;
    const r = kid.routines.find(x => x.id === rid); if (!r) return;
    const tk = todayKey();
    ensureAudio();
    const sid = r.sourceId || r.id;
    kid.completionsByDate = kid.completionsByDate || {};
    kid.unchecksByDate = kid.unchecksByDate || {};
    kid.completionsByDate[tk] = kid.completionsByDate[tk] || {};
    kid.unchecksByDate[tk] = kid.unchecksByDate[tk] || {};
    const was = isDone(r, tk);
    const nowTs = Date.now();
    if (was) {
      var undone = FD.rewardUndo(kid, tk, sid, nowTs);
      if (undone < 0) { toast("이미 사용한 포인트는 부모님에게 문의해 주세요"); return; }
      r.doneOn = null;
      delete kid.completionsByDate[tk][sid];
      kid.unchecksByDate[tk][sid] = nowTs;
      kid.points = Math.max(0, (kid.points || 0) - undone);
      kid.pointsU = nowTs;
      kid.u = nowTs;
      chime('soft');
    } else {
      r.doneOn = tk;
      kid.completionsByDate[tk][sid] = nowTs;
      delete kid.unchecksByDate[tk][sid];
      const award = FD.rewardDone(kid, tk, sid, nowTs);
      kid.points = (kid.points || 0) + award;
      kid.pointsU = nowTs;
      kid.u = nowTs;
      if (state.running[kidId] && state.running[kidId].rid === rid) delete state.running[kidId];
      timeupSet.delete(kidId + '|' + rid);
      pausedRuns.delete(kidId + '|' + rid);
      const doneAll = kid.routines.length > 0 && kid.routines.every(x => isDone(x, tk));
      chime('done');
      voiceLine(donePraise(doneAll));
      if (btnEl) { const rc = btnEl.getBoundingClientRect(); starBurst(rc.left + rc.width / 2, rc.top + rc.height / 2); }
      toast(award ? '⭐ ' + kid.name + ' ' + r.title + ' 완료! +10P' : '완료했어! 제한 시간 보상은 0P');
    }
    touch();
    updateDynamic(new Date());
    // 준비물과 연결된 루틴이면 준비물 체크 표시도 같이 갱신(이중 완료 방지)
    if (!supEdit && (kid.routines.some(x => x.linkedSupplyId) || (kid.tempItems || []).some(x => x.linkedSupplyId))) renderSupplies();
    else refreshSupSummary();
    // point bump
    const col = $$('#board .kidcol').find(c => c.dataset.kid === kidId);
    if (col) { const kp = col.querySelector('.kpoints'); if (kp) { kp.classList.remove('bump'); void kp.offsetWidth; kp.classList.add('bump'); } }
    if (settingsUI.open && settingsUI.tab === 'kids') renderSettingsTab(true);
  }

  /* V1.6 (sw v23): 엄마 모드 전용 — 오늘의 미션 완료 취소 / 전체 초기화
     완료 당시 실제 지급된 포인트(reward.missions[tk|sid].credited)를 차감(최저 0P 클램프) · 기록 없으면 기본 보상치 */
  function missionSid(r) { return r.sourceId || r.id; }
  function missionAwarded(kid, tk, sid) {
    const d = FD.rewardData(kid);
    const m = d.missions[tk + '|' + sid];
    if (m && typeof m.credited === 'number') return Math.max(0, +m.credited || 0);
    return pts();
  }
  function undoMissionOne(kid, tk, r, nowTs) {
    const sid = missionSid(r);
    const before = Math.max(0, +kid.points || 0);
    const award = missionAwarded(kid, tk, sid);
    const deduct = Math.min(before, award);
    const d = FD.rewardData(kid);
    const m = d.missions[tk + '|' + sid];
    if (m) { m.credited = 0; m.u = nowTs; }
    kid.points = Math.max(0, before - award);
    kid.pointsU = nowTs;
    r.doneOn = null;
    kid.completionsByDate = kid.completionsByDate || {};
    kid.unchecksByDate = kid.unchecksByDate || {};
    kid.completionsByDate[tk] = kid.completionsByDate[tk] || {};
    kid.unchecksByDate[tk] = kid.unchecksByDate[tk] || {};
    delete kid.completionsByDate[tk][sid];
    kid.unchecksByDate[tk][sid] = nowTs;
    kid.u = nowTs;
    return deduct;
  }
  function undoMissionByRid(kidId, rid) {
    if (!isMomMode()) return;
    const kid = kidById(kidId); if (!kid) return;
    const r = (kid.routines || []).find(x => x.id === rid); if (!r) return;
    const tk = todayKey();
    if (!isDone(r, tk)) return;
    const nowTs = Date.now();
    const deduct = undoMissionOne(kid, tk, r, nowTs);
    if (state.running[kidId] && state.running[kidId].rid === rid) delete state.running[kidId];
    timeupSet.delete(kidId + '|' + rid);   /* V1.5.11 (sw v32): 되돌리면 단일 버튼도 대기(START)로 복귀 */
    chime('soft');
    touch();
    updateDynamic(new Date());
    if (!supEdit && (kid.routines || []).some(x => x.linkedSupplyId)) renderSupplies(); else refreshSupSummary();
    const kp = document.querySelector('.kidcol[data-kid="' + kidId + '"] .kpoints');
    if (kp) { kp.classList.remove('bump'); void kp.offsetWidth; kp.classList.add('bump'); }
    if (settingsUI.open && settingsUI.tab === 'kids') renderSettingsTab(true);
    toast('↩ ' + r.title + ' 완료 취소 · -' + deduct + 'P');
  }
  function resetKidMissions(kidId) {
    if (!isMomMode()) return;
    const kid = kidById(kidId); if (!kid) return;
    const tk = todayKey();
    const doneRs = (kid.routines || []).filter(r => isDone(r, tk));
    if (!doneRs.length) { toast('오늘 완료된 미션이 없어요'); return; }
    if (!window.confirm(kid.name + ' 오늘의 미션 ' + doneRs.length + '개를 초기화할까요?\n완료 표시와 오늘 미션 포인트가 차감돼요. (한글책·영어책·AR·1프로연산 기록은 그대로)')) return;
    const nowTs = Date.now();
    let deduct = 0, n = 0;
    const seen = {};
    doneRs.forEach(r => {
      const sid = missionSid(r);
      if (seen[sid]) return;
      seen[sid] = 1;
      deduct += undoMissionOne(kid, tk, r, nowTs);
      n++;
      if (state.running[kidId] && state.running[kidId].rid === r.id) delete state.running[kidId];
    });
    chime('soft');
    touch();
    renderBoard();
    updateDynamic(new Date());
    if (!supEdit && (kid.routines || []).some(x => x.linkedSupplyId)) renderSupplies(); else refreshSupSummary();
    if (settingsUI.open && settingsUI.tab === 'kids') renderSettingsTab(true);
    toast('↩ ' + kid.name + ' 오늘의 미션 ' + n + '개 초기화 · -' + deduct + 'P');
  }

  const pausedRuns = new Map(); // "kidId|rid" → 멈춘 시각 (곧바로 다시 시작하면 '재개' 멘트)
  const RESUME_WINDOW_MS = 60 * 60 * 1000;

  function toggleStart(kidId, rid) {
    const kid = kidById(kidId); if (!kid) return;
    const r = kid.routines.find(x => x.id === rid); if (!r) return;
    ensureAudio();
    const cur = state.running[kidId];
    const key = kidId + '|' + rid;
    if (cur && cur.rid === rid) {
      delete state.running[kidId];
      pausedRuns.set(key, Date.now());
      chime('soft');
      toast('⏸ ' + r.title + ' 타이머를 멈췄어');
    } else {
      const ms = Math.max(1, +r.min || 10) * 60000;
      var startNow = Date.now(), deadline = FD.rewardStart(kid, todayKey(), r.sourceId || rid, r.min, startNow);
      kid.u = startNow;
      // 보상 제한 시간이 지났어도 [▶ 시작]·[▶ 바로 시작]은 기존(V1.3)처럼 항상 타이머를 시작하고
      // 게임 스타트 효과음 + 1단어 MP3 멘트를 즉시 재생한다. (보상 포인트만 FD.rewardDone 이 0P 처리)
      const expiredReward = deadline <= startNow;
      const endsAt = expiredReward ? startNow + ms : deadline;
      state.running[kidId] = { rid: rid, endsAt: endsAt, totalMs: ms, startedAt: endsAt - ms };
      timeupSet.delete(key);
      // 사용자 클릭 핸들러 안에서 동기적으로 효과음 + TTS 재생 (모바일·태블릿 즉시 재생)
      chime('start');
      const pausedAt = pausedRuns.get(key);
      const resuming = !!(pausedAt && (Date.now() - pausedAt) < RESUME_WINDOW_MS);
      pausedRuns.delete(key);
      voiceLine(resuming ? resumeLine() : nextStartLine());
      toast('▶ ' + kid.name + ' ' + r.title + ' 시작! ' + (+r.min || 10) + '분' + (expiredReward ? ' (오늘 보상은 이미 끝났어)' : ''));
    }
    touch();
    updateDynamic(new Date());
  }

  function resetTodayDone(kidId) {
    const kids = kidId ? [kidById(kidId)].filter(Boolean) : state.kids;
    const tk = todayKey();
    kids.forEach(k => {
      k.routines.forEach(r => { r.doneOn = null; });
      k.completionsByDate = k.completionsByDate || {};
      delete k.completionsByDate[tk];
      k.unchecksByDate = k.unchecksByDate || {};
      delete k.unchecksByDate[tk];
    });
    state.momItems.forEach(it => { it.done = false; it.doneOn = null; it.u = Date.now(); });
    timeupSet.clear();
    pausedRuns.clear();
    touch(); renderBoard(); renderSupplies(); renderMomPanel(); renderFamilyBar(); updateDynamic(new Date());
  }

  /* ---------------- 24h 동그리 시계 활동 상세 팝오버 ---------------- */
  let dialPopCtx = null;
  function openDialDetail(kidId, rid) {
    const kid = kidById(kidId); if (!kid) return;
    const r = kid.routines.find(x => x.id === rid); if (!r) return;
    dialPopCtx = { kidId: kidId, rid: rid };
    const tk = todayKey();
    const done = isDone(r, tk);
    const cat = r.category || FD.inferCategory(r.title);
    const end = minToHHMM(rEnd(r));
    const card = $('#dialPopCard'); if (!card) return;
    const running = state.running[kidId] && state.running[kidId].rid === rid;
    card.innerHTML = '<div class="dp-head"><span class="dp-av">' + FD.iconFromEmoji(kid.avatar || '🐰', 21) + '</span><span class="dp-kid">' + esc(kid.name) + '</span>' +
      '<span class="dp-cat" style="background:' + (FD.CAT_COLORS[cat] || '#F6DA7F') + ';color:' + (FD.CAT_DEEP[cat] || '#3B2D1F') + '">' + esc(cat) + '</span>' +
      '<button type="button" class="dp-close" data-pop-close aria-label="닫기">✕</button></div>' +
      '<div class="dp-title">' + esc(r.title) + '</div>' +
      '<div class="dp-rows">' +
        '<div><span>시간</span><b>' + esc(r.time) + ' ~ ' + end + ' (' + (+r.min || 0) + '분)</b></div>' +
        '<div><span>출처</span><b>' + esc(r.sourceLabel || FD.SOURCE_KO[r.source] || '루틴') + (r.adjusted ? ' · 요일 예외' : '') + '</b></div>' +
        '<div><span>분류</span><b>' + esc(cat) + '</b></div>' +
        '<div><span>완료</span><b data-pop-donestate>' + (done ? '✓ 완료했어요 (' + esc(tk.slice(5)) + ')' : '아직 안 했어요') + '</b></div>' +
        (r.linkedSupplyId ? '<div><span>연결</span><b>' + FD.icon('backpack', 13) + ' 준비물 줄과 연결됨 (완료를 함께 써요)</b></div>' : '') +
      '</div>' +
      '<div class="dp-btns"><button type="button" class="btn btn-primary" data-pop-start>' + (running ? FD.icon('stop', 13) + ' 그만하기' : FD.icon('play', 13) + ' 바로 시작') + '</button>' +
      '<button type="button" class="btn btn-soft" data-pop-done>' + (done ? '완료 취소' : '✓ 완료') + '</button>' +
      '<button type="button" class="btn btn-sm" data-pop-close>닫기</button></div>';
    const pop = $('#dialPop'); if (pop) pop.hidden = false;
  }
  function closeDialDetail() {
    const pop = $('#dialPop'); if (pop) pop.hidden = true;
    dialPopCtx = null;
  }

  /* ---------------- V1.5.10 (sw v31): 미션 상세 팝업 ----------------
     아이들 '오늘의 미션'의 시간·제목 영역을 누르면 긴 미션 제목·메모·상태를 말줄임 없이 전체로 보여 준다. */
  let missionModalCtx = null;
  function missionStatusInfo(kid, r, tk) {
    const done = isDone(r, tk);
    const running = !!(state.running[kid.id] && state.running[kid.id].rid === r.id);
    const timeup = !done && !running && timeupSet.has(kid.id + '|' + r.id);
    return { done: done, running: running, timeup: timeup, active: running || timeup,
      cls: done ? 'done' : ((running || timeup) ? 'running' : 'todo'),
      label: done ? '완료' : (running ? '진행 중' : (timeup ? '시간 끝' : '미완료')) };
  }
  function renderMissionModal() {
    const ctx = missionModalCtx; if (!ctx) return;
    const kid = kidById(ctx.kidId); if (!kid) return;
    const r = (kid.routines || []).find(x => x.id === ctx.rid); if (!r) return;
    const body = $('#missionModalBody'); if (!body) return;
    const tk = todayKey();
    const st = missionStatusInfo(kid, r, tk);
    const cat = r.category || FD.inferCategory(r.title);
    const mins = parseInt(r.min, 10) || 0;
    /* V1.5.11 (sw v32): 팝업 버튼도 보드와 같은 흐름 — 대기 [▶ START] · 진행 중 [■ 그만하기][✓ CLEAR] · 완료 [✓ CLEAR 배지](+엄마 모드 [완료 취소]) */
    let mBtns = '';
    if (st.done) {
      mBtns += '<span class="mission-clear-badge">' + FD.icon('check', 14) + ' CLEAR</span>';
      if (isMomMode()) mBtns += '<button type="button" class="btn btn-soft mission-btn" data-mission-undo>' + FD.icon('reload', 14) + ' 완료 취소</button>';
    } else if (st.active) {
      if (st.running) mBtns += '<button type="button" class="btn btn-soft mission-btn running" data-mission-start>' + FD.icon('stop', 14) + ' 그만하기</button>';
      mBtns += '<button type="button" class="btn btn-primary mission-btn mission-clear-btn" data-mission-done>' + FD.icon('check', 16) + ' CLEAR</button>';
    } else {
      mBtns += '<button type="button" class="btn btn-primary mission-btn mission-start-btn" data-mission-start>' + FD.icon('play', 14) + ' START</button>';
    }
    body.innerHTML =
      '<div class="mission-who">' +
        '<span class="mission-avatar" aria-hidden="true">' + FD.iconFromEmoji(kid.avatar || '🐰', 30) + '</span>' +
        '<span class="mission-kid">' + esc(kid.name) + '</span>' +
        (r.time ? '<span class="mission-time">' + esc(r.time) + '</span>' : '') +
        '<span class="mission-status ' + st.cls + '">' + st.label + '</span>' +
      '</div>' +
      '<p class="mission-full" id="missionFullTitle">' + esc(r.title) + '</p>' +
      (r.note ? '<div class="mission-note"><span class="mission-note-lb">' + FD.icon('note', 14) + ' 메모</span><p id="missionNote">' + esc(r.note) + '</p></div>' : '') +
      '<p class="mission-sub">' + (mins ? mins + '분 · ' : '') + esc(cat) + ' · ' + esc(r.sourceLabel || '오늘의 루틴') + (r.adjusted ? ' · 오늘 예외 적용' : '') +
        (r.source === 'temp' ? ' · ' + esc(String(r.date || r.dateKey || '').slice(5).replace('-', '/')) + ' 이 날짜만' : (r.days ? ' · ' + esc(FD.daysLabel(r.days)) + ' 반복' : '')) + '</p>' +
      '<div class="mission-btns">' +
        mBtns +
        '<button type="button" class="btn mission-btn mission-close-btn" data-mission-close>닫기</button>' +
      '</div>';
  }
  function openMissionModal(kidId, rid) {
    const kid = kidById(kidId); if (!kid) return;
    const r = (kid.routines || []).find(x => x.id === rid); if (!r) return;
    missionModalCtx = { kidId: kidId, rid: rid };
    renderMissionModal();
    const m = $('#missionModal'); if (m) m.hidden = false;
  }
  function closeMissionModal() {
    const m = $('#missionModal'); if (m) m.hidden = true;
    missionModalCtx = null;
  }

  /* ---------------- settings ---------------- */
  const settingsUI = { open: false, tab: 'kids', kidId: null, dayKey: FD.dayKeyOfDate(new Date()), tempDate: FD.todayKey(new Date()), rSaveKey: '' };
  const pinUI = { unlocked: false, entry: '', help: false, newPin: false };
  const lockUI = { newRoom: '' };
  let pinRec = null;
  function loadPin() {
    try { pinRec = JSON.parse(localStorage.getItem(PIN_KEY) || 'null'); } catch (e) { pinRec = null; }
    if (!pinRec || !pinRec.hash || !pinRec.salt) pinRec = null;
  }
  function savePin(rec) {
    pinRec = rec || null;
    try { if (pinRec) localStorage.setItem(PIN_KEY, JSON.stringify(pinRec)); else localStorage.removeItem(PIN_KEY); } catch (e) {}
  }
  let qrVisible = false;
  let qrText = '';
  let softTimer = null;

  function debouncedSoftRefresh() {
    clearTimeout(softTimer);
    softTimer = setTimeout(() => { softRefresh(); }, 220);
  }
  function softRefresh() {
    ensureDayMode(new Date(), true);
    renderTabs(); renderBoard(); renderWeekBar(); renderSupplies(); renderFamilyBar(); renderFamilyPanel(); renderMomPanel(); updateSoundBtn();
    updateDynamic(new Date());
  }

  function openSettings(tab, kidId) {
    if (!isMomMode()) return;
    settingsUI.open = true;
    settingsUI.tab = tab || 'kids';
    if (kidId) settingsUI.kidId = kidId;
    $('#settingsModal').hidden = false;
    renderSettingsTab();
  }
  function closeSettings() {
    settingsUI.open = false;
    pinUI.unlocked = false; pinUI.entry = ''; pinUI.help = false; pinUI.newPin = false;
    $('#settingsModal').hidden = true;
  }

  function renderSettingsTab(keepScroll) {
    const body = $('#settingsBody'); if (!body) return;
    const tabsEl = $('#settingsTabs');
    const top = keepScroll ? body.scrollTop : 0;
    if (pinRec && !pinUI.unlocked) {
      if (tabsEl) tabsEl.classList.add('locked');
      body.innerHTML = pinGateHTML();
      body.scrollTop = 0;
      return;
    }
    if (tabsEl) tabsEl.classList.remove('locked');
    $$('#settingsTabs button').forEach(b => b.classList.toggle('on', b.dataset.stab === settingsUI.tab));
    if (settingsUI.tab === 'kids') body.innerHTML = settingsKidsHTML();
    else if (settingsUI.tab === 'dad') body.innerHTML = settingsDadHTML();
    else if (settingsUI.tab === 'mom') body.innerHTML = settingsMomHTML();
    else if (settingsUI.tab === 'family') body.innerHTML = settingsFamilyHTML();
    else if (settingsUI.tab === 'sync') body.innerHTML = settingsSyncHTML();
    else if (settingsUI.tab === 'lock') body.innerHTML = settingsLockHTML();
    else body.innerHTML = settingsDisplayHTML();
    body.scrollTop = top;
    updateWakeStatus();
    syncUpdateBadge();
    if (settingsUI.tab === 'sync' && qrVisible && qrText) drawQR(qrText);
  }

  /* ---------------- 🔒 PIN 잠금 게이트 · 보안 탭 ---------------- */
  function handlePinKey(k) {
    if (k === 'back') pinUI.entry = pinUI.entry.slice(0, -1);
    else if (k === 'clear') pinUI.entry = '';
    else if (/^\d$/.test(k) && pinUI.entry.length < 4) pinUI.entry += k;
    if (pinUI.entry.length === 4) {
      if (FD.verifyPin(pinUI.entry, pinRec)) {
        pinUI.unlocked = true; pinUI.entry = '';
        renderSettingsTab();
        toast('🔓 부모 설정 잠금을 열었어요');
        return;
      }
      pinUI.entry = '';
      toast('앗, PIN이 맞지 않아요');
    }
    renderSettingsTab(true);
  }
  function pinGateHTML() {
    const dots = [0, 1, 2, 3].map(i => '<i class=' + (i < pinUI.entry.length ? '"on"' : '""') + '></i>').join('');
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '지움'];
    return '<div class="pin-gate" data-pingate>' +
      '<div class="pin-ico" aria-hidden="true">' + FD.icon('lock', 42) + '</div>' +
      '<h3 class="pin-title">부모 설정은 PIN으로 잠겨 있어요</h3>' +
      '<div class="pin-dots" data-pindots aria-label="PIN ' + pinUI.entry.length + '/4 입력됨">' + dots + '</div>' +
      '<div class="pin-pad">' + keys.map(k => {
        if (k === '⌫') return '<button type="button" class="pin-key fn" data-pin-key="back" aria-label="한 글자 지우기">⌫</button>';
        if (k === '지움') return '<button type="button" class="pin-key fn" data-pin-key="clear" aria-label="지우기">지움</button>';
        return '<button type="button" class="pin-key" data-pin-key="' + k + '">' + k + '</button>';
      }).join('') + '</div>' +
      '<button type="button" class="pin-help-btn" data-pin-help>' + (pinUI.help ? '도움말 닫기' : 'PIN이 기억나지 않아요') + '</button>' +
      (pinUI.help ? '<p class="pin-help">PIN은 해시(솔트 + SHA-256)로만 저장되어 찾아낼 수 없어요. 이 기기 브라우저의 데이터를 지우면 초기화되고, 부모 설정 &gt; 동기화의 JSON 백업이나 가족 연결 코드로 다시 불러올 수 있어요.</p>' : '') +
      '<p class="pin-note">이 잠금은 이 기기를 쓰는 사람이 부모 설정을 건드리지 못하게 하는 잠금이에요.</p>' +
      '</div>';
  }
  function pinFormHTML() {
    return '<div class="pin-form">' +
      '<label class="fld"><span>새 PIN (숫자 4자리)</span><input type="password" inputmode="numeric" pattern="\\d*" maxlength="4" id="pinNew" value="" autocomplete="off"></label>' +
      '<label class="fld"><span>새 PIN 한 번 더</span><input type="password" inputmode="numeric" pattern="\\d*" maxlength="4" id="pinNew2" value="" autocomplete="off"></label>' +
      '<div class="chip-row"><button type="button" class="btn btn-primary btn-sm" data-pin-set>PIN 설정</button>' +
      (pinUI.newPin ? '<button type="button" class="btn btn-sm" data-pin-change-cancel>취소</button>' : '') + '</div></div>';
  }
  function settingsLockHTML() {
    let h = '<div class="panel" id="lockPanel"><h3>' + FD.icon('lock', 18) + ' 부모 설정 PIN 잠금</h3>';
    if (pinRec) {
      h += '<p class="note">PIN 잠금이 켜져 있어요. 부모 설정을 열 때마다 4자리 PIN을 입력해요.</p>' +
        '<div class="chip-row"><button type="button" class="btn btn-soft btn-sm" data-pin-change>PIN 변경</button><button type="button" class="btn btn-danger-soft btn-sm" data-pin-remove>PIN 잠금 해제</button></div>';
      if (pinUI.newPin) h += pinFormHTML();
    } else {
      h += '<p class="note">4자리 숫자 PIN을 설정하면 부모 설정을 열 때 PIN을 먼저 물어봐요. PIN은 평문이 아니라 <b>솔트 + SHA-256 해시</b>로만 이 기기에 저장돼요.</p>' + pinFormHTML();
    }
    h += '<p class="note">PIN을 잊으면 찾을 수 없어요(해시만 저장). 이 기기 브라우저 데이터를 지우고 JSON 백업이나 가족 연결 코드로 복원해 주세요.</p></div>';
    h += '<div class="panel" id="codePanel"><h3>' + FD.icon('key', 18) + ' 가족 연결 코드 재발급</h3>' +
      '<p class="note">지금 연결 상태: <b>' + (sync.room ? esc(sync.room.slice(0, 6)) + '…' : '연결 안 됨') + '</b></p>' +
      '<p class="note">새 코드는 <b>이 기기에서만</b> 만들어져요. [이 기기를 새 코드로 연결]을 누르기 전까지 지금 가족 연결은 그대로 유지되고, 기존 라이브 방 코드는 건드리지 않아요.</p>';
    if (lockUI.newRoom) {
      h += '<label class="fld"><span>새 연결 코드 (이 기기에서만 표시)</span><input type="text" id="newRoomOut" readonly value="' + esc(lockUI.newRoom) + '"></label>' +
        '<div class="chip-row"><button type="button" class="btn btn-primary btn-sm" data-regen-copy>' + FD.icon('clipboard', 13) + ' 코드 복사</button>' +
        '<button type="button" class="btn btn-soft btn-sm" data-regen-connect>이 기기를 새 코드로 연결</button>' +
        '<button type="button" class="btn btn-sm" data-regen-cancel>취소</button></div>' +
        '<p class="note">폰·아이패드에서 새 코드를 넣거나 새 연결 링크를 열면 새 방으로 연결되고, 이 기기 내용이 새 방으로 함께 올라가요.</p>';
    } else {
      h += '<div class="chip-row"><button type="button" class="btn btn-soft btn-sm" data-regen-code>' + FD.icon('key', 13) + ' 새 연결 코드 발급</button></div>';
    }
    h += '<details class="howto"><summary>기존 연결 코드 폐기는 어디까지 되나요?</summary>' +
      '<p>이 앱은 정적 사이트 + Firebase Realtime Database 구조라서 앱 안에서 옛 방을 지우거나 옛 코드를 막을 수는 없어요. 새 코드로 옮겨도 <b>옛 코드로는 예전 데이터를 계속 읽고 쓸 수 있어요.</b> 옛 코드를 완전히 못 쓰게 하려면 Firebase 콘솔에서 그 방을 지우거나 보안 규칙으로 막아야 해요.</p></details></div>';
    h += '<div class="panel"><h3>' + FD.icon('cabinet', 18) + ' 데이터 저장 방식</h3><ul class="tips">' +
      '<li>이 기기 브라우저 <b>localStorage</b>에만: PIN 해시, 가족 연결 코드(방 코드), 화면 설정</li>' +
      '<li>가족 연결 시: <b>Firebase Realtime Database</b> <code>/rooms/{방 코드}/state.json</code> 경로에 가족 일정 데이터</li>' +
      '<li>공개 저장소·공개 주소에는 아이 실명·학원·주소·방 코드가 들어가지 않아요.</li></ul></div>';
    return h;
  }

  /* V1.5.16 (sw v37): 미션(루틴) 요일별 반복 — 항목 days 배열([월~일]) 편집 · 배지
     - sec 'day'(요일 루틴): days 가 없으면 그 요일칸(bucket) 하루만 = 기존 그대로 · days 가 있으면 그 요일들에 표시
     - sec morning/evening/vacation: days 가 없으면 매일(기존 그대로) */
  function routineEffectiveDays(it, sec, bucket) {
    const dd = FD.normDays(it && it.days);
    if (dd) return dd;
    if (sec === 'day') return bucket ? [bucket] : FD.DAY_KEYS.slice();
    return FD.DAY_KEYS.slice();
  }
  function routineDaysBadge(it, sec, bucket) {
    const dd = FD.normDays(it && it.days);
    if (dd) return FD.daysLabel(dd);
    if (sec === 'day' && bucket) return FD.DAY_KO[bucket];
    return '매일';
  }
  function routineDaysLineHTML(kid, it, sec, dayKey) {
    const eff = routineEffectiveDays(it, sec, dayKey);
    const all = eff.length === 7;
    const wkd = eff.join(',') === 'mon,tue,wed,thu,fri';
    const wke = eff.join(',') === 'sat,sun';
    const base = ' data-rp-kid="' + esc(kid.id) + '" data-rp-sec="' + esc(sec) + '" data-rp-bucket="' + esc(dayKey || '') + '" data-rp-id="' + esc(it.id) + '"';
    const q = (k, label, on) => '<button type="button" class="rp-q' + (on ? ' on' : '') + '" data-rp-quick="' + k + '"' + base + ' aria-pressed="' + (on ? 'true' : 'false') + '">' + label + '</button>';
    const pills = FD.DAY_KEYS.map(d => '<button type="button" class="rp-pill' + (eff.indexOf(d) >= 0 ? ' on' : '') + '" data-rp-day="' + d + '"' + base + ' aria-pressed="' + (eff.indexOf(d) >= 0 ? 'true' : 'false') + '" aria-label="' + FD.DAY_KO[d] + '요일">' + FD.DAY_KO[d] + '</button>').join('');
    return '<div class="rp-line" data-rp-row="' + esc(it.id) + '">' +
      '<span class="rp-quick">' + q('all', '매일', all) + q('weekday', '평일', wkd) + q('weekend', '주말', wke) + '</span>' +
      '<span class="rp-days">' + pills + '</span>' +
      '<span class="rp-badge" data-rp-badge>' + esc(routineDaysBadge(it, sec, dayKey)) + '</span>' +
      '</div>';
  }
  function planItemRowHTML(kid, it, sec, dayKey) {
    const dayAttr = dayKey ? ' data-day="' + esc(dayKey) + '"' : '';
    const cat = it.category || FD.inferCategory(it.title);
    const rows = state.supplies[kid.id] || [];
    const ids = ' data-kid="' + esc(kid.id) + '" data-sec="' + esc(sec) + '" data-pid="' + esc(it.id) + '"' + dayAttr;
    return '<div class="rp-wrap" data-rpwrap="' + esc(it.id) + '">' +
      '<div class="ed-row plan-ed" data-pid="' + esc(it.id) + '" data-sec="' + esc(sec) + '"' + dayAttr + ' data-kid="' + esc(kid.id) + '">' +
      '<input type="time" value="' + esc(it.time) + '" data-pi="time"' + ids + ' aria-label="시간">' +
      '<input type="text" maxlength="24" value="' + esc(it.title) + '" data-pi="title"' + ids + ' placeholder="루틴 이름" aria-label="루틴 이름">' +
      '<label class="ed-min"><input type="number" min="1" max="240" value="' + (+it.min || 10) + '" data-pi="min"' + ids + ' aria-label="분">분</label>' +
      '<select data-pi="category"' + ids + ' aria-label="분류">' + FD.CATS.map(c => '<option value="' + c + '"' + (c === cat ? ' selected' : '') + '>' + c + '</option>').join('') + '</select>' +
      '<select class="pi-link" data-pi="linkedSupplyId"' + ids + ' aria-label="준비물 연결"><option value="">연결 없음</option>' + rows.map(r => '<option value="' + esc(r.id) + '"' + (r.id === it.linkedSupplyId ? ' selected' : '') + '>🎒 ' + esc(r.label) + '</option>').join('') + '</select>' +
      '<button type="button" class="ed-del" data-del-routine="' + esc(it.id) + '" data-kid="' + esc(kid.id) + '" data-sec="' + sec + '"' + dayAttr + ' aria-label="루틴 삭제">✕</button>' +
      '</div>' + routineDaysLineHTML(kid, it, sec, dayKey) + '</div>';
  }
  function exRowHTML(kid, it, dayKey) {
    const ex = (kid.plan.exceptions[dayKey] || {})[it.id] || {};
    const at = ' data-kid="' + esc(kid.id) + '" data-exid="' + esc(it.id) + '" data-day="' + esc(dayKey) + '"';
    return '<div class="ed-row ex-ed' + (ex.skip ? ' skipped' : '') + '" data-exid="' + esc(it.id) + '" data-day="' + esc(dayKey) + '" data-kid="' + esc(kid.id) + '">' +
      '<label class="ex-skip"><input type="checkbox" data-exf="skip"' + at + (ex.skip ? ' checked' : '') + '><span>제외</span></label>' +
      '<span class="ex-name">' + esc(it.title) + '</span>' +
      '<input type="time" value="' + esc(ex.time || it.time) + '" data-exf="time"' + at + ' aria-label="이 요일 시간">' +
      '<input type="text" maxlength="24" value="' + esc(ex.title !== undefined ? ex.title : it.title) + '" data-exf="title"' + at + ' aria-label="이 요일 제목">' +
      '<label class="ed-min"><input type="number" min="1" max="240" value="' + ((ex.min || it.min) || 10) + '" data-exf="min"' + at + ' aria-label="이 요일 분">분</label>' +
      '<button type="button" class="ed-del ex-clear" data-ex-clear="' + esc(it.id) + '" data-kid="' + esc(kid.id) + '" data-day="' + esc(dayKey) + '" aria-label="이 요일 예외 지우기" title="이 요일 예외 지우기">↺</button>' +
      '</div>';
  }
  function tempRowHTML(kid, it) {
    const cat = it.category || FD.inferCategory(it.title);
    const at = ' data-kid="' + esc(kid.id) + '" data-tid="' + esc(it.id) + '"';
    return '<div class="ed-row plan-ed temp-ed" data-tid="' + esc(it.id) + '" data-kid="' + esc(kid.id) + '">' +
      '<input type="time" value="' + esc(it.time) + '" data-tf="time"' + at + ' aria-label="시간">' +
      '<input type="text" maxlength="24" value="' + esc(it.title) + '" data-tf="title"' + at + ' placeholder="임시 일정 이름" aria-label="임시 일정 이름">' +
      '<label class="ed-min"><input type="number" min="1" max="240" value="' + (+it.min || 10) + '" data-tf="min"' + at + ' aria-label="분">분</label>' +
      '<select data-tf="category"' + at + ' aria-label="분류">' + FD.CATS.map(c => '<option value="' + c + '"' + (c === cat ? ' selected' : '') + '>' + c + '</option>').join('') + '</select>' +
      '<button type="button" class="ed-del" data-del-routine="' + esc(it.id) + '" data-kid="' + esc(kid.id) + '" data-sec="temp" aria-label="임시 일정 삭제">✕</button>' +
      '</div>';
  }

  /* V1.6 (sw v24) · 가족 일정 모드 패널 — 모드 칩 + 방학 기간(날짜 범위) + 공휴일·휴교일 */
  function scheduleModePanelHTML(sub) {
    const modeInfo = FD.resolveMode(todayKey(), state.settings.scheduleMode, state.family);
    const f = state.family;
    const vr = Array.isArray(f.vacationRanges) ? f.vacationRanges : [];
    const hol = Array.isArray(f.holidays) ? f.holidays.slice().sort((a, b) => String(a.date).localeCompare(String(b.date))) : [];
    const tk = todayKey();
    let why = '';
    if (modeInfo.autoWhy === 'holiday') why = ' · ' + (modeInfo.holidayLabel || '공휴일') + ' (공휴일)';
    else if (modeInfo.autoWhy === 'vacation') why = ' · ' + (modeInfo.vacationLabel || '방학') + ' 기간';
    let h = '<div class="panel" data-panel="mode"><h3>' + FD.icon('calendar', 18) + ' ' + (sub === 'family' ? '가족 일정 모드 · 방학 · 공휴일' : '일정 모드') + ' <small>토·일은 자동으로 주말 모드</small></h3><div class="chip-row">' +
      FD.MODES.map(m => '<button type="button" class="kchip mode-chip' + (state.settings.scheduleMode === m ? ' on' : '') + '" data-set-mode="' + m + '">' + (m === 'auto' ? '자동 (요일대로)' : FD.MODE_KO[m]) + '</button>').join('') +
      '</div><p class="note">오늘 적용: <b>' + esc(modeInfo.label) + '</b>' + esc(why) + '<br>오늘의 하루 루틴 = 아침(요일 예외 반영) + 요일 루틴 + 저녁(요일 예외 반영) + 그 날짜 임시 일정</p>';

    h += '<div class="subsec" data-sub="vacation"><h4 class="sub-h">' + FD.icon('sun', 15) + ' 방학 기간 <small>등록한 기간엔 자동으로 방학 모드 · 끝나면 평일/주말로 복귀</small></h4>';
    h += '<div class="ed-list vac-list">' + vr.map(r => {
      const on = tk >= r.start && tk <= r.end;
      return '<div class="ed-row vac-ed' + (on ? ' on' : '') + '" data-vid="' + esc(r.id) + '">' +
        '<label class="fld inline vac-d"><span>시작일</span><input type="date" value="' + esc(r.start) + '" data-vf="start" data-vid="' + esc(r.id) + '" aria-label="방학 시작일"></label>' +
        '<span class="vac-tilde">~</span>' +
        '<label class="fld inline vac-d"><span>종료일</span><input type="date" value="' + esc(r.end) + '" data-vf="end" data-vid="' + esc(r.id) + '" aria-label="방학 종료일"></label>' +
        '<input type="text" class="vac-label" maxlength="12" value="' + esc(r.label || '') + '" placeholder="이름 (예: 겨울방학)" data-vf="label" data-vid="' + esc(r.id) + '" aria-label="방학 이름">' +
        '<button type="button" class="ed-del" data-del-vac="' + esc(r.id) + '" aria-label="방학 기간 삭제">✕</button>' +
        '</div>';
    }).join('') + '</div>' +
      '<div><button type="button" class="btn btn-soft btn-sm" data-add-vac>' + FD.icon('plus', 13) + ' 방학 기간 추가</button></div></div>';

    h += '<div class="subsec" data-sub="holidays"><h4 class="sub-h">' + FD.icon('star', 15) + ' 공휴일 · 휴교일 <small>그 날은 자동으로 휴일 모드(주말 루틴)</small></h4>';
    h += '<div class="ed-list hol-list">' + hol.map(x => {
      const on = x.date === tk;
      return '<div class="ed-row hol-ed' + (on ? ' on' : '') + '" data-hid="' + esc(x.id) + '">' +
        '<input type="date" value="' + esc(x.date) + '" data-hf="date" data-hid="' + esc(x.id) + '" aria-label="공휴일 날짜">' +
        '<input type="text" maxlength="16" value="' + esc(x.label || '') + '" placeholder="예: 성탄절 · 재량휴업일" data-hf="label" data-hid="' + esc(x.id) + '" aria-label="공휴일 이름">' +
        '<button type="button" class="ed-del" data-del-hol="' + esc(x.id) + '" aria-label="공휴일 삭제">✕</button>' +
        '</div>';
    }).join('') + '</div>' +
      '<div><button type="button" class="btn btn-soft btn-sm" data-add-hol>' + FD.icon('plus', 13) + ' 공휴일 · 휴교일 추가</button></div></div>';
    h += '</div>';
    return h;
  }

  /* V1.6 (sw v24) · 아침·저녁 공통 루틴 — [월~일] 요일 알약으로 적용/제외 토글 */
  function exSkipped(kid, exId, dayKey) {
    const ex = (kid.plan && kid.plan.exceptions && kid.plan.exceptions[dayKey]) ? kid.plan.exceptions[dayKey][exId] : null;
    return !!(ex && !ex.cleared && ex.skip);
  }
  function findExSource(kid, exId) {
    const pl = kid && kid.plan; if (!pl) return null;
    const all = (pl.morning || []).concat(pl.evening || []);
    return all.find(x => x.id === exId) || null;
  }
  function toggleExDay(kidId, exId, dayKey) {
    const kid = kidById(kidId); if (!kid || !kid.plan) return;
    /* V1.5.16 (sw v37): days 요일 배열이 있는 미션은 요일 알약도 days 를 토글해 메인 행 알약과 같은 값을 유지 */
    const src = findExSource(kid, exId);
    const dd = FD.normDays(src && src.days);
    if (src && dd) {
      const has = dd.indexOf(dayKey) >= 0;
      if (has && dd.length <= 1) { toast('최소 하루는 골라 주세요'); return; }
      const next = has ? dd.filter(x => x !== dayKey) : dd.concat([dayKey]);
      FD.setItemDays(src, next);
      src.u = Date.now(); kid.u = src.u;
      if (state.running[kid.id] && state.running[kid.id].rid === exId) delete state.running[kid.id];
      touch(); softRefresh(); renderSettingsTab(true);
      toast(FD.DAY_KO[dayKey] + '요일 · ' + (has ? '공통 루틴을 제외했어요' : '공통 루틴을 다시 적용해요'));
      return;
    }
    kid.plan.exceptions[dayKey] = kid.plan.exceptions[dayKey] || {};
    const prev = kid.plan.exceptions[dayKey][exId] || {};
    const wasSkipped = !!(prev.skip && !prev.cleared);
    const nx = Object.assign({}, prev);
    nx.u = Date.now();
    if (wasSkipped) {
      delete nx.skip; delete nx.cleared;
      if (nx.time === undefined && nx.title === undefined && nx.min === undefined) nx.cleared = true;
    } else {
      nx.skip = true; delete nx.cleared;
    }
    kid.plan.exceptions[dayKey][exId] = nx;
    kid.u = nx.u;
    if (state.running[kid.id] && state.running[kid.id].rid === exId) delete state.running[kid.id];
    touch(); softRefresh(); renderSettingsTab(true);
    toast(FD.DAY_KO[dayKey] + '요일 · ' + (wasSkipped ? '공통 루틴을 다시 적용해요' : '공통 루틴을 제외했어요'));
  }
  function exCardHTML(kid, it, sec) {
    const pills = FD.DAY_KEYS.map(d => {
      const off = exSkipped(kid, it.id, d) || !FD.itemOnWeekday(it, d);
      return '<button type="button" class="ex-pill' + (off ? ' off' : ' on') + '" data-exday="' + d + '" data-ex-toggle="' + esc(it.id) + '" data-kid="' + esc(kid.id) + '" aria-pressed="' + (off ? 'false' : 'true') + '" aria-label="' + FD.DAY_KO[d] + '요일 ' + esc(it.title) + (off ? ' 제외됨' : ' 적용') + '" title="' + FD.DAY_KO[d] + '요일 · 누르면 적용/제외">' + FD.DAY_KO[d] + '</button>';
    }).join('');
    const exd = settingsUI.exDay || settingsUI.dayKey || FD.dayKeyOfDate(new Date());
    const dayChips = FD.DAY_KEYS.map(d => '<button type="button" class="kchip mday ex-dchip' + (d === exd ? ' on' : '') + '" data-ex-setday="' + d + '">' + FD.DAY_KO[d] + '</button>').join('');
    return '<div class="ex-card" data-exid="' + esc(it.id) + '" data-kid="' + esc(kid.id) + '" data-sec="' + sec + '">' +
      '<div class="ex-chead"><span class="ex-tag ' + (sec === 'morning' ? 'mor' : 'eve') + '">' + (sec === 'morning' ? '아침' : '저녁') + '</span><b class="ex-ctitle">' + esc(it.title) + '</b><span class="ex-cmeta">' + esc(it.time) + ' · ' + (+it.min || 0) + '분</span></div>' +
      '<div class="ex-pills" role="group" aria-label="' + esc(it.title) + ' 요일별 적용/제외">' + pills + '</div>' +
      '<details class="ex-detail"><summary>그 요일만 시간·제목 바꾸기</summary><div class="ex-detail-in">' +
        '<div class="chip-row day-chips">' + dayChips + '</div>' +
        exRowHTML(kid, it, exd) +
      '</div></details>' +
      '</div>';
  }

  /* V1.6 (sw v24) · 부모 설정 '아빠' 탭 — 메인 카드 [편집] 모달과 같은 state.family.dadSchedule */
  function settingsDadHTML() {
    const list = dadList();
    let h = '<div class="panel" data-panel="dad"><h3>' + FD.icon('dad', 18) + ' 아빠 일정 <small>' + list.length + ' / 6개 · 메인 보드 [아빠 일정] 카드와 같은 데이터</small></h3>' +
      '<p class="note">오늘 아빠 일정을 짧게 적어 두면 왼쪽 <b>아빠 일정</b> 칸에 바로 보여요. (예: <b>출근 07:40</b> · <b>귀가 18:30</b> · <b>당직</b>)</p>';
    h += '<div class="ed-list dad-tab-list">' + (list.length ? list.map(it => '<div class="ed-row dad-tab-row" data-dadid="' + esc(it.id) + '">' +
      '<input type="text" maxlength="24" value="' + esc(it.text) + '" data-dadf="text" data-dadid="' + esc(it.id) + '" placeholder="예: 출근 07:40" aria-label="아빠 일정">' +
      '<button type="button" class="ed-del" data-dad-del="' + esc(it.id) + '" aria-label="' + esc(it.text) + ' 삭제">✕</button></div>').join('')
      : '<p class="note">아직 일정이 없어요. 아래에 적거나 빠른 칩을 눌러 추가해 보세요.</p>') + '</div>';
    h += '<div class="dad-add-row"><input id="dadTabInput" type="text" maxlength="24" placeholder="예: 출근 07:40"><button type="button" class="btn btn-soft btn-sm" data-dad-tab-add>' + FD.icon('plus', 12) + ' 추가</button></div>';
    h += '<div class="dad-presets">' + DAD_PRESETS.map(t => '<button type="button" class="dad-chip" data-dad-tab-preset="' + esc(t) + '">+ ' + esc(t) + '</button>').join('') + '</div>';
    h += '<p class="note">메인 화면 <b>아빠 일정 [편집]</b> 모달과 같은 내용이에요. 한쪽에서 고치면 다른 쪽에도 바로 보여요.</p></div>';
    return h;
  }
  function saveDadTab(list) {
    const now = Date.now();
    state.family.dadSchedule = (list || []).map(it => ({ id: it.id, text: String(it.text).slice(0, 24) }));
    state.family.dadScheduleU = now;
    state.family.u = now;
    touch(); renderDadPanel(); renderSettingsTab(true);
  }
  function addDadTabText(text) {
    const list = dadList();
    const v = String(text || '').trim().slice(0, 24);
    if (!v) return false;
    if (list.length >= 6) { toast('아빠 일정은 최대 6개까지 넣을 수 있어요'); return false; }
    list.push({ id: uid('dad'), text: v });
    saveDadTab(list);
    return true;
  }

  function settingsKidsHTML() {
    if (!settingsUI.kidId || !state.kids.some(k => k.id === settingsUI.kidId)) settingsUI.kidId = state.kids[0] ? state.kids[0].id : null;
    const kid = kidById(settingsUI.kidId);
    let h = '<div class="panel"><h3>' + FD.icon('kid', 18) + ' 아이 선택 <small>' + state.kids.length + ' / 4명</small></h3><div class="chip-row">';
    state.kids.forEach(k => {
      const c = KID_COLORS[k.color] || KID_COLORS.butter;
      h += '<button type="button" class="kchip' + (k.id === settingsUI.kidId ? ' on' : '') + '" data-sel-kid="' + esc(k.id) + '" style="--kc:' + c.main + '"><span>' + FD.iconFromEmoji(k.avatar, 14) + '</span> ' + esc(k.name) + '</button>';
    });
    if (state.kids.length < 4) h += '<button type="button" class="kchip add" data-add-kid>' + FD.icon('plus', 13) + ' 아이 추가</button>';
    else h += '<span class="hint">최대 4명까지예요</span>';
    h += '</div></div>';
    if (!kid) return h;

    h += rewardSettingsHTML(kid);
    const avatars = AVATARS.indexOf(kid.avatar) >= 0 ? AVATARS : [kid.avatar].concat(AVATARS);
    h += '<div class="panel"><h3>' + FD.iconFromEmoji(kid.avatar, 18) + ' ' + esc(kid.name) + ' 편집</h3>' +
      '<div class="grid2">' +
      '<label class="fld"><span>이름</span><input type="text" maxlength="12" value="' + esc(kid.name) + '" data-kf="name" data-kid="' + esc(kid.id) + '"></label>' +
      '<label class="fld"><span>나이 (표시용)</span><input type="text" maxlength="10" value="' + esc(kid.age) + '" placeholder="예: 8세 · 29개월" data-kf="age" data-kid="' + esc(kid.id) + '"></label>' +
      '<label class="fld"><span>호명 호칭 <small>배너에 "○○야!"로 불려요 · 비우면 이름</small></span><input type="text" maxlength="8" value="' + esc(kid.call) + '" placeholder="예: 둘째" data-kf="call" data-kid="' + esc(kid.id) + '"></label>' +
      '<label class="fld"><span>아바타</span><select data-kf="avatar" data-kid="' + esc(kid.id) + '">' + avatars.map(a => '<option value="' + esc(a) + '"' + (a === kid.avatar ? ' selected' : '') + '>' + esc(a) + '</option>').join('') + '</select></label>' +
      '</div>' +
      '<div class="row"><span class="lbl">카드 색상</span><span class="swatches">' + KID_COLOR_KEYS.map(key => '<button type="button" class="swatch' + (kid.color === key ? ' on' : '') + '" data-set-color="' + key + '" data-kid="' + esc(kid.id) + '" style="background:' + KID_COLORS[key].main + '" aria-label="' + key + '"></button>').join('') + '</span>' +
      '<span class="grow"></span><span class="pts-big">' + FD.icon('star', 14) + ' ' + (kid.points || 0) + ' P</span><button type="button" class="btn btn-sm btn-soft" data-reset-points="' + esc(kid.id) + '">포인트 0으로</button></div>' +
      '</div>';

    // ✎ V1.5.8 (sw v29): 활동 버튼 이름 바꾸기 — 엄마 모드(부모 설정)에서만 · 아이 모드 버튼에는 편집 표시 없음
    const albl = actLabelsOf(kid);
    h += '<div class="panel" data-panel="act-labels"><h3>' + FD.icon('pencil', 18) + ' 활동 버튼 이름 <small>오늘의 미션 아래 버튼 · 엄마 모드 전용</small></h3>' +
      '<div class="grid2">' +
      ACT_LABEL_DEFS.map(d => '<label class="fld"><span>' + esc(d.name) + '</span><input type="text" maxlength="10" value="' + esc(albl[d.key]) + '" placeholder="' + esc(d.def) + '" data-act-label="' + d.key + '" data-kid="' + esc(kid.id) + '"></label>').join('') +
      '</div>' +
      '<div class="row"><span class="hint">다른 이름으로 바꿔도 숫자·포인트 기록은 그대로예요. 비우면 기본 이름으로 돌아가요.</span><span class="grow"></span><button type="button" class="btn btn-sm btn-soft" data-act-label-reset="' + esc(kid.id) + '">기본 이름으로</button></div></div>';

    const plan = kid.plan || FD.newPlan();
    const modeInfo = FD.resolveMode(todayKey(), state.settings.scheduleMode, state.family);

    // 🗓️ 가족 일정 모드 (자동 · 평일 · 주말 · 방학) + 방학 기간 · 공휴일·휴교일
    h += scheduleModePanelHTML('kids');

    // ① 아침 루틴 · ② 저녁 루틴 (매일 공통)
    ['morning', 'evening'].forEach(sec => {
      const list = plan[sec] || [];
      h += '<div class="panel" data-sec-panel="' + sec + '"><h3><span class="h3-t">' + (sec === 'morning' ? '① 아침 루틴' : '② 저녁 루틴') + ' <small>매일 공통 · ' + list.length + '개</small></span>' + routineSlotBarHTML(kid, sec, '') + '</h3>' +
        '<div class="ed-list">' + list.map(it => planItemRowHTML(kid, it, sec, '')).join('') + '</div>' +
        '<div><button type="button" class="btn btn-soft btn-sm" data-add-routine="' + sec + '">' + FD.icon('plus', 13) + ' ' + (sec === 'morning' ? '아침' : '저녁') + ' 루틴 추가</button></div></div>';
    });

    // ③ 요일 루틴 (월~일 개별)
    const dk = settingsUI.dayKey || FD.dayKeyOfDate(new Date());
    const dayList = plan.days[dk] || [];
    const dayChips = FD.DAY_KEYS.map(d => '<button type="button" class="kchip mday' + (d === dk ? ' on' : '') + '" data-set-day="' + d + '">' + FD.DAY_KO[d] + '</button>').join('');
    h += '<div class="panel" data-sec-panel="day"><h3><span class="h3-t">③ 요일 루틴 <small>' + FD.DAY_KO[dk] + '요일 · ' + dayList.length + '개</small></span>' + routineSlotBarHTML(kid, 'day', dk) + '</h3>' +
      '<div class="chip-row day-chips">' + dayChips + '</div>' +
      '<div class="ed-list">' + dayList.map(it => planItemRowHTML(kid, it, 'day', dk)).join('') + '</div>' +
      '<div><button type="button" class="btn btn-soft btn-sm" data-add-routine="day" data-day="' + dk + '">' + FD.icon('plus', 13) + ' ' + FD.DAY_KO[dk] + '요일 루틴 추가</button></div></div>';

    // ✎ 아침·저녁 공통 루틴 — [월~일] 요일 알약으로 적용/제외 체크 (기존 예외 데이터 호환)
    const common = (plan.morning || []).map(it => ({ it: it, sec: 'morning' })).concat((plan.evening || []).map(it => ({ it: it, sec: 'evening' })));
    h += '<div class="panel" data-panel="exceptions"><h3>' + FD.icon('pencil', 18) + ' 아침·저녁 공통 루틴 요일 체크 <small>요일 알약을 눌러 적용 / 제외</small></h3>' +
      (common.length ? '<div class="ex-cards">' + common.map(o => exCardHTML(kid, o.it, o.sec)).join('') + '</div>'
        : '<p class="note">아침·저녁 공통 루틴을 먼저 추가하면, 각 루틴이 어느 요일에 적용/제외되는지 요일 알약으로 한눈에 켜고 끌 수 있어요.</p>') +
      '<p class="note">초록 알약 = 그 요일 적용, 빈 알약 = 제외. 요일 알약을 누르면 그 요일만 빼거나 다시 켜요. <b>그 요일만 시간·제목 바꾸기</b>를 펼치면 시간·제목·분을 그 요일만 바꿀 수 있어요.</p></div>';

    // ④ 방학 루틴
    const vac = plan.vacation || [];
    h += '<div class="panel" data-sec-panel="vacation"><h3><span class="h3-t">④ 방학 루틴 <small>방학 모드에서 사용 · ' + vac.length + '개</small></span>' + routineSlotBarHTML(kid, 'vacation', '') + '</h3>' +
      '<div class="ed-list">' + vac.map(it => planItemRowHTML(kid, it, 'vacation', '')).join('') + '</div>' +
      '<div><button type="button" class="btn btn-soft btn-sm" data-add-routine="vacation">' + FD.icon('plus', 13) + ' 방학 루틴 추가</button></div></div>';

    // ⑤ 특정 날짜 일별 일정 (이 날짜만)
    const td = settingsUI.tempDate || todayKey();
    const temps = (kid.tempItems || []).filter(t => t.date === td);
    h += '<div class="panel" data-sec-panel="temp"><h3>⑤ 이 날짜만 일정 <small>특정 날짜 하루만 · ' + esc(td) + ' · ' + temps.length + '개</small></h3>' +
      '<div class="row"><label class="fld inline"><span>날짜</span><input type="date" value="' + esc(td) + '" data-temp-date aria-label="임시 일정 날짜"></label></div>' +
      '<div class="ed-list">' + temps.map(it => tempRowHTML(kid, it)).join('') + '</div>' +
      '<div><button type="button" class="btn btn-soft btn-sm" data-add-routine="temp" data-date="' + esc(td) + '">' + FD.icon('plus', 13) + ' ' + esc(td.slice(5)) + ' 이 날짜만 일정 추가</button></div>' +
      '<p class="note">그 날짜 하루에만 요일별 반복 미션과 함께 시간순으로 보여요.</p></div>';

    h += '<div class="panel"><h3>' + FD.icon('bus', 18) + ' 오늘 일정 · 동선 <small>' + kid.schedule.length + '개</small></h3><div class="ed-list">' +
      kid.schedule.map(x => '<div class="ed-row" data-sid="' + esc(x.id) + '">' +
        '<input type="time" value="' + esc(x.time) + '" data-sf="time" data-kid="' + esc(kid.id) + '" data-sid="' + esc(x.id) + '" aria-label="시간">' +
        '<input type="text" maxlength="30" value="' + esc(x.text) + '" data-sf="text" data-kid="' + esc(kid.id) + '" data-sid="' + esc(x.id) + '" placeholder="예: 하원 · 도서관" aria-label="일정">' +
        '<button type="button" class="ed-del" data-del-sched="' + esc(x.id) + '" data-kid="' + esc(kid.id) + '" aria-label="일정 삭제">✕</button>' +
      '</div>').join('') +
      '</div><div><button type="button" class="btn btn-soft btn-sm" data-add-sched>' + FD.icon('plus', 13) + ' 일정 추가</button></div>' +
      '<div class="panel-foot"><button type="button" class="btn btn-sm btn-danger-soft" data-del-kid="' + esc(kid.id) + '"' + (state.kids.length <= 1 ? ' disabled' : '') + '>이 아이 삭제</button></div></div>';

    const supRows = (state.supplies && state.supplies[kid.id]) || [];
    const bokRow = supRows.find(r => supMatchKind(r, 'bok')) || null;
    const junRow = supRows.find(r => supMatchKind(r, 'jun') && r !== bokRow) || null;
    const extraRows = supRows.filter(r => r !== bokRow && r !== junRow);
    const todayDk = FD.dayKeyOfDate(new Date());
    h += '<div class="panel" id="settingsSupplies"><h3>' + FD.icon('backpack', 18) + ' 복장 &amp; 준비물 <small>월~일 7일 세로 표 · 복장 1줄 · 준비물 여러 줄</small></h3>';
    if (bokRow || junRow) {
      h += '<div class="sup7" data-kid="' + esc(kid.id) + '"><div class="sup7-head"><span class="sup7-dayh">요일</span><span class="sup7-bokh">복장</span><span class="sup7-junh">준비물</span></div>';
      SUPPLY_DAYS.forEach(d => {
        h += '<div class="sup7-row' + (d === todayDk ? ' today' : '') + '" data-sup7-day="' + d + '">' +
          '<span class="sup7-day">' + SUPPLY_DAY_KO[d] + '</span>' +
          (bokRow ? '<input type="text" class="sup7-bok" maxlength="24" value="' + esc(bokRow[d] || '') + '" placeholder="예: 체육복" data-spf="' + d + '" data-kid="' + esc(kid.id) + '" data-spid="' + esc(bokRow.id) + '" aria-label="' + SUPPLY_DAY_KO[d] + '요일 복장">' : '<span class="sup7-miss">복장 줄 없음</span>') +
          (junRow ? '<textarea class="sup7-jun" rows="2" maxlength="80" placeholder="예: 줄넘기 · 물통" data-spf="' + d + '" data-kid="' + esc(kid.id) + '" data-spid="' + esc(junRow.id) + '" aria-label="' + SUPPLY_DAY_KO[d] + '요일 준비물">' + esc(junRow[d] || '') + '</textarea>' : '<span class="sup7-miss">준비물 줄 없음</span>') +
          '</div>';
      });
      h += '</div>';
    } else {
      h += '<p class="note">복장·준비물 줄이 아직 없어요.</p>';
    }
    if (extraRows.length) {
      h += '<details class="sup7-extra"><summary>기타 줄 보존 <small>' + extraRows.length + '개 · ' + esc(extraRows.map(r => r.label).join(' · ')) + '</small></summary><div class="ed-list">' +
        extraRows.map(r => '<div class="ed-row sup-ed" data-spid="' + esc(r.id) + '">' +
          '<input type="text" maxlength="12" value="' + esc(r.label) + '" data-spf="label" data-kid="' + esc(kid.id) + '" data-spid="' + esc(r.id) + '" placeholder="줄 이름" aria-label="줄 이름">' +
          SUPPLY_DAYS.map(d => '<input type="text" maxlength="24" value="' + esc(r[d] || '') + '" data-spf="' + d + '" data-kid="' + esc(kid.id) + '" data-spid="' + esc(r.id) + '" placeholder="' + SUPPLY_DAY_KO[d] + '" aria-label="' + SUPPLY_DAY_KO[d] + '요일">').join('') +
          '<button type="button" class="ed-del" data-del-srow="' + esc(r.id) + '" data-kid="' + esc(kid.id) + '" aria-label="' + esc(r.label) + ' 줄 삭제">✕</button>' +
        '</div>').join('') + '</div></details>';
    }
    h += '<div><button type="button" class="btn btn-soft btn-sm" data-add-srow>' + FD.icon('plus', 13) + ' 준비물 줄 추가</button></div>' +
      '<p class="note">월~일 세로 7행에서 복장(1줄)과 준비물(여러 줄)을 바로 적어요. 메인 보드 카드·7일 표에 그대로 반영되고, 학교일정·학원처럼 다른 줄은 지우지 않고 위 <b>기타 줄 보존</b>에 그대로 남아 있어요.</p></div>';
    return h;
  }

  function settingsMomHTML() {
    let h = '<div class="panel"><h3>' + FD.icon('mom', 18) + ' 엄마 일정 <small>' + state.momItems.length + '개 · 알림 시각 = 시간 − 몇 분 전</small></h3>' +
      '<p class="note">등원·하원처럼 <b>미리 알림</b>이 필요한 엄마 일정이에요. 아이들 루틴과 따로 저장되고, <b>엄마 일정</b> 탭에서 차임벨·음성·팝업으로 알려줘요.</p><div class="ed-list">';
    state.momItems.forEach(it => {
      h += '<div class="ed-row mom-ed" data-mid="' + esc(it.id) + '">' +
        '<input type="time" value="' + esc(it.time) + '" data-mf="time" data-mid="' + esc(it.id) + '" aria-label="시간">' +
        '<input type="text" maxlength="30" value="' + esc(it.title) + '" data-mf="title" data-mid="' + esc(it.id) + '" placeholder="일정 이름 (예: 하원 시간)" aria-label="일정 이름">' +
        '<select data-mf="category" data-mid="' + esc(it.id) + '" aria-label="카테고리">' + MOM_CATEGORIES.map(c => '<option value="' + c + '"' + (c === it.category ? ' selected' : '') + '>' + c + '</option>').join('') + '</select>' +
        '<label class="ed-min"><input type="number" min="0" max="180" value="' + Math.max(0, Math.round(+it.remindBefore || 0)) + '" data-mf="remindBefore" data-mid="' + esc(it.id) + '" aria-label="몇 분 전">분 전</label>' +
        '<button type="button" class="ed-del" data-del-mom="' + esc(it.id) + '" aria-label="일정 삭제">✕</button>' +
        '<input type="text" class="mom-ed-note" maxlength="80" value="' + esc(it.note || '') + '" data-mf="note" data-mid="' + esc(it.id) + '" placeholder="메모 (선택)" aria-label="메모">' +
        '</div>';
    });
    h += '</div><div><button type="button" class="btn btn-soft btn-sm" data-add-mom>' + FD.icon('plus', 13) + ' 엄마 일정 추가</button></div></div>';
    return h;
  }

  function settingsFamilyHTML() {
    const f = state.family;
    let h = scheduleModePanelHTML('family');
    h += '<div class="panel"><h3>' + FD.icon('basket', 18) + ' 이번 주 메모 · 준비물</h3>' +
      '<textarea rows="2" maxlength="200" data-ff="memo" placeholder="예: 수요일 체육복 · 금요일 도서관 책 반납">' + esc(f.memo || '') + '</textarea>' +
      '<p class="note">가로 화면 맨 아래 가족 바에, 세로 화면 「가족」 탭에 크게 보여요.</p></div>';
    h += '<div class="panel"><h3>' + FD.icon('hourglass', 18) + ' D-day <small>' + f.ddays.length + '개</small></h3><div class="ed-list">' +
      f.ddays.map(d => '<div class="ed-row" data-did="' + esc(d.id) + '">' +
        '<input type="text" class="ed-emoji" maxlength="4" value="' + esc(d.emoji || '📌') + '" data-df="emoji" data-did="' + esc(d.id) + '" aria-label="아이콘">' +
        '<input type="text" maxlength="20" value="' + esc(d.label) + '" data-df="label" data-did="' + esc(d.id) + '" placeholder="예: 겨울방학" aria-label="이름">' +
        '<input type="date" value="' + esc(d.date) + '" data-df="date" data-did="' + esc(d.id) + '" aria-label="날짜">' +
        '<button type="button" class="ed-del" data-del-dday="' + esc(d.id) + '" aria-label="D-day 삭제">✕</button>' +
      '</div>').join('') +
      '</div><div><button type="button" class="btn btn-soft btn-sm" data-add-dday>' + FD.icon('plus', 13) + ' D-day 추가</button></div></div>';
    h += '<div class="panel"><h3>' + FD.icon('star', 18) + ' 포인트 · 매일 리셋</h3>' +
      '<p class="note">제한 시간 안에 완료하면 10P 적립 · 시간 초과 0P</p>' +
      '<label class="check"><input type="checkbox" data-set="resetDaily"' + (state.settings.resetDaily ? ' checked' : '') + '><span>다음 날이 되면 완료 표시를 자동으로 새로 시작해요 <small>(포인트는 그대로 쌓여요)</small></span></label>' +
      '<div class="panel-foot"><button type="button" class="btn btn-sm btn-soft" data-reset-today>오늘 완료 표시만 모두 지우기</button></div></div>';
    return h;
  }

  function settingsSyncHTML() {
    const room = sync.room || '';
    return '<div class="panel" id="syncPanel"><h3>' + FD.icon('cloud', 18) + ' 실시간 자동 동기화 <small>폰 ↔ 아이패드 · 6초마다 자동 확인</small></h3>' +
      '<p class="note">한 번 연결하면 폰에서 고치는 순간 아이패드에도 자동으로 뜨고, 아이패드에서 바꾼 내용도 폰에 자동으로 반영돼요. 방 코드는 이 기기의 브라우저에만 저장되고 공개 주소에는 올라가지 않아요.</p>' +
      '<div class="cloud-status" id="syncStatus">—</div>' +
      '<label class="fld"><span>방 코드 <small>16자 이상 비밀 코드 · 두 기기에 같은 값</small></span><input type="text" id="syncRoomInput" value="' + esc(room) + '" placeholder="비밀 방 코드를 붙여넣어 주세요" autocomplete="off" autocapitalize="off" spellcheck="false"></label>' +
      '<div class="chip-row"><button type="button" class="btn btn-primary" data-sync-connect>연결</button>' +
      '<button type="button" class="btn btn-soft" data-sync-now' + (room ? '' : ' disabled') + '>지금 동기화</button>' +
      '<button type="button" class="btn btn-soft" data-sync-copy-link' + (room ? '' : ' disabled') + '>' + FD.icon('link', 13) + ' 연결 링크 복사</button>' +
      '<button type="button" class="btn btn-sm btn-danger-soft" data-sync-disconnect' + (room ? '' : ' disabled') + '>연결 해제</button></div>' +
      '<p class="note">처음 연결: 한 기기에서 방 코드를 넣고 [연결] → 다른 기기는 같은 코드를 넣거나 [연결 링크 복사]로 연 링크를 한 번 열면 끝! (원격에 데이터가 있으면 이 기기로 받고, 비어 있으면 이 기기 내용을 올려요)</p>' +
      '</div>' +
      '<div class="panel"><h3>' + FD.icon('sync', 18) + ' 기기끼리 한 번에 옮기기 (공유 코드 · QR · 파일)</h3>' +
      '<p class="note">설정은 이 브라우저에만 저장돼요. 폰에서 고친 내용을 태블릿에 보내려면 아래에서 코드·QR·파일을 만들어 옮겨요. (개인 정보는 공개 주소에 올라가지 않아요)</p>' +
      '<div class="chip-row">' +
      '<button type="button" class="btn btn-primary" data-share-copy>' + FD.icon('clipboard', 13) + ' 공유 코드 복사</button>' +
      '<button type="button" class="btn btn-soft" data-share-link>' + FD.icon('link', 13) + ' 링크 복사</button>' +
      '<button type="button" class="btn btn-soft" data-share-qr>' + FD.icon('phone', 13) + ' QR 코드 보기</button>' +
      '<button type="button" class="btn btn-soft" data-share-file>' + FD.icon('save', 13) + ' JSON 파일 저장</button>' +
      '</div>' +
      '<textarea id="shareCodeOut" rows="2" readonly placeholder="공유 코드가 여기에 나와요"></textarea>' +
      '<div id="qrBox" class="qrbox" hidden><canvas id="qrCanvas" width="220" height="220"></canvas><p class="note">다른 기기 카메라로 찍으면 이 설정이 열려요!</p></div>' +
      '</div>' +
      '<div class="panel"><h3>' + FD.icon('inbox', 18) + ' 다른 기기 설정 불러오기</h3>' +
      '<textarea id="shareCodeIn" rows="2" placeholder="공유 코드나 링크를 붙여넣어 주세요"></textarea>' +
      '<div class="chip-row"><button type="button" class="btn btn-primary" data-import-code>불러오기</button>' +
      '<button type="button" class="btn btn-soft" data-import-file>' + FD.icon('folder', 13) + ' JSON 파일 선택</button>' +
      '<input type="file" id="importFileInput" accept=".json,application/json,text/plain" hidden></div>' +
      '<p class="note">불러오면 이 기기의 지금 루틴·포인트가 입력한 내용으로 바뀌어요.</p></div>' +
      '<div class="panel"><h3>' + FD.icon('broom', 18) + ' 데이터</h3><div class="chip-row"><button type="button" class="btn btn-sm btn-danger-soft" data-reset-all>샘플(기본) 데이터로 되돌리기</button></div></div>';
  }

  function settingsDisplayHTML() {
    const s = state.settings;
    return '<div class="panel"><h3>' + FD.icon('soundOn', 18) + ' 소리 · 음성 안내</h3>' +
      '<label class="check"><input type="checkbox" data-set="sound"' + (s.sound ? ' checked' : '') + '><span>소리 켜기 (차임벨 · 완료 축하음 · 엄마 일정 알림음)</span></label>' +
      '<label class="check"><input type="checkbox" data-set="tts"' + (s.tts ? ' checked' : '') + '><span>짧은 게임 음성 안내 (예: "레츠고!", "클리어!", "허리업!")</span></label>' +
      '<p class="note">브라우저 정책상 화면을 한 번 톡 누른 뒤부터 소리가 나요. 위쪽 소리 버튼으로 언제든 한 번에 끌 수 있어요.</p></div>' +
      '<div class="panel" data-panel="supAuto"><h3>' + FD.icon('backpack', 18) + ' 복장 &amp; 준비물 자동 전환 시각</h3>' +
      '<div class="row"><label class="fld inline"><span>오늘로 바뀌는 시각</span><input type="time" value="' + esc(s.todayFrom || '04:00') + '" data-set="todayFrom"></label>' +
      '<label class="fld inline"><span>내일로 바뀌는 시각</span><input type="time" value="' + esc(s.tomorrowFrom || '13:00') + '" data-set="tomorrowFrom"></label></div>' +
      '<p class="note">기본값: 04:00 ~ 12:59에는 <b>오늘</b>, 13:00 ~ 03:59에는 <b>내일</b> 준비물을 자동으로 보여줘요. 방학 때는 시각을 바꿔 쓰세요.</p></div>' +
      '<div class="panel"><h3>' + FD.icon('moon', 18) + ' 야간 수면 시계</h3>' +
      '<label class="check"><input type="checkbox" data-set="nightAuto"' + (s.nightAuto ? ' checked' : '') + '><span>정해진 시간에 자동으로 어두운 시계로 바뀌어요</span></label>' +
      '<div class="row"><label class="fld inline"><span>시작</span><input type="time" value="' + esc(s.nightStart) + '" data-set="nightStart"></label>' +
      '<label class="fld inline"><span>종료</span><input type="time" value="' + esc(s.nightEnd) + '" data-set="nightEnd"></label>' +
      '<button type="button" class="btn btn-soft btn-sm" data-night-toggle>' + (isNightNow() ? FD.icon('sun', 14) + ' 지금 밝게 보기' : FD.icon('moon', 14) + ' 지금 야간 모드로 보기') + '</button></div>' +
      '<p class="note">밤에는 은은한 큰 시계만 보여요. 화면을 톡 누르면 30초 동안 밝아져요.</p></div>' +
      '<div class="panel"><h3>' + FD.icon('bulb', 18) + ' 화면이 저절로 꺼지지 않게</h3>' +
      '<p class="wake-status" id="wakeStatus">—</p>' +
      '<div><button type="button" class="btn btn-soft btn-sm" data-wake-retry>화면 켜짐 유지 다시 시도</button></div>' +
      '<ul class="tips wake-tips">' +
      '<li><b>아이패드</b> · 설정 → 디스플레이 및 밝기 → 자동 잠금 → <b>안 함</b></li>' +
      '<li><b>갤럭시탭</b> · 설정 → 디스플레이 → 화면 자동 꺼짐 시간 → <b>사용 안 함</b></li>' +
      '<li><b>공통</b> · 충전기를 꽂고, 브라우저가 아니라 <b>홈 화면에 추가</b>한 앱으로 여세요.</li>' +
      '</ul></div>' +
      '<div class="panel"><h3>' + FD.icon('info', 18) + ' 앱 정보</h3><p class="note">우리집 가족 대시보드 v' + APP_VERSION + ' · @twoai_mom<br>모든 가족 정보는 이 기기 브라우저(localStorage)에만 저장돼요. 공개 주소에 개인 정보가 담기지 않아요.</p></div>';
  }

  function planItemRef(kid, sec, day, pid) {
    if (!kid || !kid.plan) return null;
    if (sec === 'morning' || sec === 'evening' || sec === 'vacation') return (kid.plan[sec] || []).find(x => x.id === pid) || null;
    if (sec === 'day') return ((kid.plan.days && kid.plan.days[day]) || []).find(x => x.id === pid) || null;
    if (sec === 'temp') return (kid.tempItems || []).find(x => x.id === pid) || null;
    return null;
  }
  function applyPlanField(it, f, val) {
    if (f === 'time') it.time = normTime(val);
    else if (f === 'title') it.title = String(val || '').slice(0, 24) || '루틴';
    else if (f === 'min') it.min = Math.max(1, Math.min(240, parseInt(val || '10', 10) || 10));
    else if (f === 'category') { if (FD.CATS.indexOf(val) >= 0) it.category = val; }
    else if (f === 'linkedSupplyId') it.linkedSupplyId = String(val || '');
    else it[f] = val;
    it.u = Date.now();
  }
  function handleSettingValue(t) {
    const d = t.dataset;
    const nowTs = Date.now();
    if (d.kf !== undefined) {
      const kid = kidById(d.kid); if (kid) { kid[d.kf] = String(t.value || '').slice(0, 20); kid.u = nowTs; return true; }
    } else if (d.actLabel !== undefined) {
      /* V1.5.8 (sw v29): 활동 버튼 이름 (kid.actLabels · 비우거나 기본값이면 삭제 → 기본 이름) */
      const kid = kidById(d.kid); if (!kid) return false;
      const def = ACT_LABEL_DEFS.find(x => x.key === d.actLabel); if (!def) return false;
      const v = String(t.value || '').replace(/^\s+|\s+$/g, '').slice(0, 10);
      if (!kid.actLabels || typeof kid.actLabels !== 'object') kid.actLabels = {};
      if (!v || v === def.def) delete kid.actLabels[d.actLabel]; else kid.actLabels[d.actLabel] = v;
      kid.actLabelsU = nowTs; kid.u = nowTs;
      return true;
    } else if (d.pi !== undefined) {
      const kid = kidById(d.kid);
      const it = planItemRef(kid, d.sec, d.day, d.pid);
      if (it) { applyPlanField(it, d.pi, t.value); return true; }
    } else if (d.exf !== undefined) {
      const kid = kidById(d.kid); if (!kid || !kid.plan) return false;
      kid.plan.exceptions[d.day] = kid.plan.exceptions[d.day] || {};
      if (!(d.exid in kid.plan.exceptions[d.day])) kid.plan.exceptions[d.day][d.exid] = { u: 0 };
      const ex = kid.plan.exceptions[d.day][d.exid];
      if (d.exf === 'skip') ex.skip = !!t.checked;
      else if (d.exf === 'time') ex.time = normTime(t.value);
      else if (d.exf === 'min') ex.min = Math.max(1, Math.min(240, parseInt(t.value || '10', 10) || 10));
      else if (d.exf === 'title') ex.title = String(t.value || '').slice(0, 24);
      ex.u = nowTs;
      return true;
    } else if (d.tf !== undefined) {
      const kid = kidById(d.kid); if (!kid) return false;
      const it = (kid.tempItems || []).find(x => x.id === d.tid);
      if (it) { applyPlanField(it, d.tf, t.value); return true; }
    } else if (d.sf !== undefined) {
      const kid = kidById(d.kid); const x = kid && kid.schedule.find(y => y.id === d.sid);
      if (x) { x[d.sf] = d.sf === 'time' ? normTime(t.value) : String(t.value || '').slice(0, 30); x.u = nowTs; return true; }
    } else if (d.spf !== undefined) {
      const row = supRowRef(d.kid, d.spid);
      if (row) {
        if (d.spf === 'label') { row.label = String(t.value || '').trim().slice(0, 12) || '메모'; row.labelU = nowTs; row.u = nowTs; }
        else if (SUPPLY_DAYS.indexOf(d.spf) >= 0) { row[d.spf] = String(t.value || '').trim().slice(0, 80); row.du = row.du || {}; row.du[d.spf] = nowTs; row.u = nowTs; }
        return true;
      }
    } else if (d.vf !== undefined) {
      const rs = Array.isArray(state.family.vacationRanges) ? state.family.vacationRanges : (state.family.vacationRanges = []);
      const r = rs.find(x => x.id === d.vid); if (!r) return false;
      if (d.vf === 'label') r.label = String(t.value || '').trim().slice(0, 12) || '방학';
      else if (d.vf === 'start' || d.vf === 'end') {
        const v = String(t.value || '').slice(0, 10);
        if (!FD.validDateKey(v)) return false;
        r[d.vf] = v;
        if (r.start && r.end && r.start > r.end) { const tmp = r.start; r.start = r.end; r.end = tmp; }
      }
      state.family.vacationRangesU = nowTs; state.family.u = nowTs;
      return true;
    } else if (d.hf !== undefined) {
      const hs = Array.isArray(state.family.holidays) ? state.family.holidays : (state.family.holidays = []);
      const x = hs.find(y => y.id === d.hid); if (!x) return false;
      if (d.hf === 'date') { const v = String(t.value || '').slice(0, 10); if (!FD.validDateKey(v)) return false; x.date = v; }
      else if (d.hf === 'label') x.label = String(t.value || '').trim().slice(0, 16);
      state.family.holidaysU = nowTs; state.family.u = nowTs;
      return true;
    } else if (d.dadf !== undefined) {
      const arr = state.family.dadSchedule || [];
      const raw = arr.find(x => x.id === d.dadid); if (!raw) return false;
      raw.text = String(t.value || '').trim().slice(0, 24);
      state.family.dadScheduleU = nowTs; state.family.u = nowTs;
      return true;
    } else if (d.mf !== undefined) {
      const it = state.momItems.find(y => y.id === d.mid);
      if (it) {
        if (d.mf === 'time') it.time = normTime(t.value);
        else if (d.mf === 'remindBefore') it.remindBefore = Math.max(0, Math.min(180, parseInt(t.value || '0', 10) || 0));
        else if (d.mf === 'category') { if (MOM_CATEGORIES.indexOf(t.value) >= 0) it.category = t.value; }
        else if (d.mf === 'note') it.note = String(t.value || '').slice(0, 80);
        else if (d.mf === 'title') it.title = String(t.value || '').slice(0, 30);
        it.u = nowTs;
        return true;
      }
    } else if (d.ff !== undefined) {
      state.family[d.ff] = String(t.value || '').slice(0, 200); state.family.memoU = nowTs; state.family.u = nowTs; return true;
    } else if (d.df !== undefined) {
      const dd = state.family.ddays.find(y => y.id === d.did);
      if (dd) { dd[d.df] = String(t.value || '').slice(0, 24); dd.u = nowTs; return true; }
    } else if (d.set !== undefined) {
      const k = d.set;
      if (t.type === 'checkbox') state.settings[k] = !!t.checked;
      else if (k === 'pointsPerDone') state.settings[k] = Math.max(1, Math.min(100, parseInt(t.value || '10', 10) || 10));
      else if (k === 'nightStart' || k === 'nightEnd') state.settings[k] = normTime(t.value);
      else if (k === 'todayFrom' || k === 'tomorrowFrom') state.settings[k] = normTime(t.value);
      else state.settings[k] = t.value;
      state.settingsU[k] = nowTs;
      return true;
    }
    return false;
  }

  function addKid() {
    if (state.kids.length >= 4) { toast('아이는 최대 4명까지예요'); return; }
    const used = state.kids.map(k => k.color);
    const color = KID_COLOR_KEYS.find(c => used.indexOf(c) < 0) || KID_COLOR_KEYS[state.kids.length % 4];
    const av = AVATARS[state.kids.length % AVATARS.length];
    const kid = { id: uid('k'), name: '아이 ' + (state.kids.length + 1), call: '', age: '', avatar: av, color: color, points: 0, pointsU: 0, u: Date.now(), plan: FD.newPlan(), tempItems: [], completionsByDate: {}, unchecksByDate: {}, learn: {}, toggles: {}, routines: [], schedule: [] };
    state.kids.push(kid);
    if (!state.supplies) state.supplies = {};
    state.supplies[kid.id] = blankSupplyRows();   // 새 아이도 기본 3줄(복장·준비물·행사·메모) 자동 생성
    settingsUI.kidId = kid.id;
    touch(); renderAll(); renderSettingsTab();
  }

  /* ---------------- share code / backup / QR ---------------- */
  function b64url(bytes) {
    let bin = ''; const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function unb64url(str) {
    const pad = (4 - str.length % 4) % 4;
    const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(pad);
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  /* V2 백업/공유 코드 (v:2) — 루틴 3분류·예외·임시·완료기록·7일 준비물 포함.
     V1.3 공유 코드/JSON(v:1)도 그대로 읽을 수 있고 normalizeState 가 V2로 마이그레이션한다. */
  function packSrcItem(it) { return [it.id, it.time, it.title, +it.min || 10, it.category || '', it.linkedSupplyId || '', +it.u || 0, (it.days && it.days.length) ? it.days.join(',') : '']; }
  function packState() {
    const f = state.family || {};
    return {
      v: 2, u: state.meta.updatedAt || Date.now(),
      kids: state.kids.map(k => {
        const pl = k.plan || FD.newPlan();
        const ex = {};
        FD.DAY_KEYS.forEach(dk => {
          const e = pl.exceptions && pl.exceptions[dk];
          if (e && Object.keys(e).length) {
            ex[dk] = {};
            Object.keys(e).forEach(id => { const x = e[id] || {}; ex[dk][id] = [x.skip ? 1 : 0, x.time || '', x.title === undefined ? '' : x.title, x.min || '', +x.u || 0, x.cleared ? 1 : 0]; });
          }
        });
        return {
          n: k.name, c: k.call || '', g: k.age || '', av: k.avatar || '', co: k.color || 'butter', p: k.points || 0,
          pu: +k.pointsU || 0, u: +k.u || 0,
          pl: {
            mo: (pl.morning || []).map(packSrcItem), ev: (pl.evening || []).map(packSrcItem), va: (pl.vacation || []).map(packSrcItem),
            dy: FD.DAY_KEYS.reduce((acc, dk) => { acc[dk] = ((pl.days && pl.days[dk]) || []).map(packSrcItem); return acc; }, {}),
            ex: ex
          },
          tp: (k.tempItems || []).map(t => [t.id, t.date, t.time, t.title, +t.min || 10, t.category || '', t.linkedSupplyId || '', +t.u || 0]),
          cb: k.completionsByDate || {}, ub: k.unchecksByDate || {}, rw: k.reward || {}, gr: k.growth || {},
          ln: k.learn || {}, tg: k.toggles || {},
          sc: (k.schedule || []).map(x => [x.id, x.time, x.text, +x.u || 0]),
          /* V1.3 호환용 요약 (옛 버전에서 읽을 때를 대비) */
          r: (k.routines || []).map(r => [r.time, r.title, +r.min || 10, r.doneOn || '']),
          s: (k.schedule || []).map(x => [x.time, x.text])
        };
      }),
      f: { m: f.memo || '', mu: +f.memoU || 0, cm: f.cheer || '', cu: +f.cheerU || 0, d: (f.ddays || []).map(x => [x.emoji || '📌', x.label, x.date, +x.u || 0]),
        wh: [0, 1, 2, 3, 4, 5, 6].map(i => String((f.weeklyHighlights || {})[i] || '')), whu: +f.weeklyHighlightsU || 0,
        vr: (f.vacationRanges || []).map(x => [x.start, x.end, x.label || '']), vru: +f.vacationRangesU || 0,
        hd: (f.holidays || []).map(x => [x.date, x.label || '']), hdu: +f.holidaysU || 0 },
      mom: state.momItems.map(x => [
        x.time, x.title, x.category, Math.max(0, Math.round(+x.remindBefore || 0)),
        x.repeatDays === 'all' ? 'a' : (Array.isArray(x.repeatDays) ? x.repeatDays.join('') : 'a'),
        x.note || '', x.doneOn || '', +x.u || 0, x.date || ''
      ]),
      sp: state.kids.map(k => (state.supplies[k.id] || []).map(r => [r.id, r.label, r.mon || '', r.tue || '', r.wed || '', r.thu || '', r.fri || '', r.sat || '', r.sun || '', +r.u || 0, r.du || 0, +r.labelU || 0])),
      st: {
        p: +state.settings.pointsPerDone || 10, r: state.settings.resetDaily ? 1 : 0,
        so: state.settings.sound ? 1 : 0, tt: state.settings.tts ? 1 : 0,
        na: state.settings.nightAuto ? 1 : 0, ns: state.settings.nightStart, ne: state.settings.nightEnd,
        sm: state.settings.scheduleMode || 'auto',
        tf: state.settings.todayFrom || '04:00', tm: state.settings.tomorrowFrom || '13:00'
      },
      sx: { sc: state.supChecks || {}, su: state.supUnchecks || {}, tb: state.tombstones || {}, nt: state.notified || {}, st: state.settingsU || {} }
    };
  }

  function unpackSrcList(arr) {
    if (!Array.isArray(arr)) return [];
    return arr.map(x => {
      if (Array.isArray(x)) return FD.newSourceItem({ id: x[0], time: x[1], title: x[2], min: x[3], category: x[4], linkedSupplyId: x[5], u: x[6], days: x[7] ? String(x[7]).split(',') : undefined });
      return FD.newSourceItem(x);
    });
  }

  function unpackState(o) {
    if (!o || !Array.isArray(o.kids) || !o.kids.length) throw new Error('내용이 비어 있어요');
    const out = makeDefaultState();
    if (+o.v >= 2) {
      out.kids = o.kids.slice(0, 4).map((k, i) => {
        const pl = k.pl || {};
        const ex = {};
        const exSrc = pl.ex || k.ex || {};
        FD.DAY_KEYS.forEach(dk => {
          const e = exSrc[dk]; if (!e || typeof e !== 'object') return;
          ex[dk] = {};
          Object.keys(e).forEach(id => {
            const x = e[id] || [];
            ex[dk][id] = { skip: !!x[0], time: x[1] || '', title: x[2] === undefined ? '' : x[2], min: +x[3] || 0, u: +x[4] || 0, cleared: !!x[5] };
          });
        });
        const days = {};
        FD.DAY_KEYS.forEach(dk => { days[dk] = unpackSrcList((pl.dy && pl.dy[dk]) || []); });
        return {
          id: uid('k'),
          name: String(k.n || '아이').slice(0, 20),
          call: String(k.c || '').slice(0, 10),
          age: String(k.g || '').slice(0, 14),
          avatar: String(k.av || '🐰').slice(0, 4),
          color: KID_COLORS[k.co] ? k.co : KID_COLOR_KEYS[i % 4],
          points: Math.max(0, Math.round(+k.p || 0)), pointsU: +k.pu || 0, u: +k.u || 0,
          plan: FD.normPlan({ morning: unpackSrcList(pl.mo), evening: unpackSrcList(pl.ev), vacation: unpackSrcList(pl.va), days: days, exceptions: ex }),
          tempItems: (Array.isArray(k.tp) ? k.tp : []).map(t => Array.isArray(t)
            ? FD.normTempItem({ id: t[0], date: t[1], time: t[2], title: t[3], min: t[4], category: t[5], linkedSupplyId: t[6], u: t[7] })
            : FD.normTempItem(t)),
          completionsByDate: k.cb || {}, unchecksByDate: k.ub || {}, reward: k.rw || {}, growth: k.gr || {},
          learn: k.ln || {}, toggles: k.tg || {},
          routines: [],
          schedule: (Array.isArray(k.sc) ? k.sc : (Array.isArray(k.s) ? k.s : [])).map(x => Array.isArray(x)
            ? { id: x[0] || uid('s'), time: normTime(x[1]), text: String(x[2] || '').slice(0, 40), u: +x[3] || 0 }
            : { id: x.id || uid('s'), time: normTime(x.time), text: String(x.text || '').slice(0, 40), u: +x.u || 0 })
        };
      });
    } else {
      out.kids = o.kids.slice(0, 4).map((k, i) => ({
        id: uid('k'),
        name: String(k.n || '아이').slice(0, 20),
        call: String(k.c || '').slice(0, 10),
        age: String(k.g || '').slice(0, 14),
        avatar: String(k.av || '🐰').slice(0, 4),
        color: KID_COLORS[k.co] ? k.co : KID_COLOR_KEYS[i % 4],
        points: Math.max(0, Math.round(+k.p || 0)),
        routines: (Array.isArray(k.r) ? k.r : []).map(r => ({
          id: uid('r'), time: normTime(r[0]), title: String(r[1] || '루틴').slice(0, 40),
          min: Math.max(1, Math.min(600, Math.round(+r[2] || 10))), doneOn: r[3] || null
        })),
        schedule: (Array.isArray(k.s) ? k.s : []).map(x => ({ id: uid('s'), time: normTime(x[0]), text: String(x[1] || '').slice(0, 40) }))
      }));
    }
    out.family.memo = String((o.f && o.f.m) || '').slice(0, 300);
    out.family.memoU = +((o.f && o.f.mu) || 0);
    out.family.cheer = String((o.f && o.f.cm) || '').slice(0, 160);
    out.family.cheerU = +((o.f && o.f.cu) || 0);
    out.family.u = +((o.f && o.f.u) || 0);
    out.family.ddays = ((o.f && o.f.d) || []).map(x => ({ id: uid('d'), emoji: String(x[0] || '📌').slice(0, 4), label: String(x[1] || '기념일').slice(0, 24), date: String(x[2] || ''), u: +x[3] || 0 }));
    if (o.f && Array.isArray(o.f.wh)) {
      out.family.weeklyHighlights = { 0: '', 1: '', 2: '', 3: '', 4: '', 5: '', 6: '' };
      for (let i = 0; i < 7; i++) out.family.weeklyHighlights[i] = String(o.f.wh[i] || '').slice(0, 16);
      out.family.weeklyHighlightsU = +o.f.whu || 0;
    }
    if (o.f && Array.isArray(o.f.vr)) {
      out.family.vacationRanges = o.f.vr.map(x => ({ id: uid('vr'), start: String(x[0] || ''), end: String(x[1] || ''), label: String(x[2] || '방학') }));
      out.family.vacationRangesU = +o.f.vru || 0;
    }
    if (o.f && Array.isArray(o.f.hd)) {
      out.family.holidays = o.f.hd.map(x => ({ id: uid('hol'), date: String(x[0] || ''), label: String(x[1] || '') }));
      out.family.holidaysU = +o.f.hdu || 0;
    }
    // 👩 엄마 일정
    if (Array.isArray(o.mom)) {
      out.momItems = o.mom.map(x => {
        const rd = (x[4] === 'a' || x[4] === undefined || x[4] === null) ? 'all' : String(x[4]).split('').map(Number).filter(n => n >= 0 && n <= 6);
        return normMomItem({ time: x[0], title: x[1], category: x[2], remindBefore: x[3], repeatDays: rd, note: x[5], done: !!x[6], doneOn: x[6] || null, u: +x[7] || 0, date: x[8] || '' });
      });
    } else {
      out.momItems = [];   // V1.5.16 (sw v37): 기본은 일정 없음
    }
    // 🎒 하루일정&준비물 (월~일 7일 · v2 는 id·u 포함)
    out.supplies = {};
    const sampleSup = defaultSampleSupplies();
    out.kids.forEach((k, i) => {
      const src = (o.sp && Array.isArray(o.sp[i])) ? o.sp[i] : null;
      if (src && src.length) {
        out.supplies[k.id] = src.slice(0, SUPPLY_MAX_ROWS).map(r => {
          if (Array.isArray(r)) {
            if (r.length >= 12) return normSupplyRow({ id: r[0], label: r[1], mon: r[2], tue: r[3], wed: r[4], thu: r[5], fri: r[6], sat: r[7], sun: r[8], u: r[9], du: r[10] || {}, labelU: r[11] || 0 });
            return normSupplyRow({ label: r[0], mon: r[1], tue: r[2], wed: r[3], thu: r[4], fri: r[5] });
          }
          return normSupplyRow(r);
        });
      } else {
        const def = sampleSup['k' + (i + 1)];
        out.supplies[k.id] = def ? def.map(x => Object.assign({}, x)) : blankSupplyRows();
      }
    });
    const st = o.st || {};
    out.settings = Object.assign(out.settings, {
      pointsPerDone: Math.max(1, +st.p || 10), resetDaily: st.r !== 0, sound: st.so !== 0, tts: st.tt !== 0,
      nightAuto: st.na !== 0, nightStart: normTime(st.ns || '22:00'), nightEnd: normTime(st.ne || '07:00'),
      scheduleMode: FD.MODES.indexOf(st.sm) >= 0 ? st.sm : 'auto',
      todayFrom: normTime(st.tf || '04:00'), tomorrowFrom: normTime(st.tm || '13:00')
    });
    if (o.sx && typeof o.sx === 'object') {
      out.supChecks = o.sx.sc || {}; out.supUnchecks = o.sx.su || {};
      out.tombstones = o.sx.tb || {}; out.notified = o.sx.nt || {}; out.settingsU = o.sx.st || {};
    }
    out.momItems = out.momItems.filter(it => !(+out.tombstones['mom:' + it.id] > (+it.u || 0)));
    out.meta.updatedAt = +o.u || Date.now();
    out.ui.activeTab = out.kids[0].id;
    return out;
  }

  async function encodeShare() {
    const json = JSON.stringify(packState());
    const bytes = new TextEncoder().encode(json);
    if (typeof CompressionStream === 'function') {
      try {
        const cs = new CompressionStream('deflate-raw');
        const buf = await new Response(new Blob([bytes]).stream().pipeThrough(cs)).arrayBuffer();
        return 'FD1.z.' + b64url(new Uint8Array(buf));
      } catch (e) {}
    }
    return 'FD1.r.' + b64url(bytes);
  }

  async function decodeShare(code) {
    const parts = String(code || '').trim().split('.');
    if (parts.length !== 3 || parts[0] !== 'FD1') throw new Error('공유 코드 형식이 아니에요');
    const bytes = unb64url(parts[2]);
    let json;
    if (parts[1] === 'z') {
      if (typeof DecompressionStream !== 'function') throw new Error('이 브라우저는 압축 해제를 지원하지 않아요');
      const ds = new DecompressionStream('deflate-raw');
      const buf = await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer();
      json = new TextDecoder().decode(buf);
    } else if (parts[1] === 'r') {
      json = new TextDecoder().decode(bytes);
    } else throw new Error('공유 코드 형식이 아니에요');
    return unpackState(JSON.parse(json));
  }

  async function decodeIncoming(text) {
    let s = String(text || '').trim();
    if (!s) throw new Error('빈 코드예요');
    if (s.charAt(0) === '{') {
      const j = JSON.parse(s);
      /* 전체 state JSON(내보내기·클라우드 백업)은 normalizeState 로 V2 마이그레이션까지 거칩니다 */
      if (Array.isArray(j.kids) && j.kids[0] && j.kids[0].name !== undefined && (j.kids[0].routines || j.kids[0].plan || j.schemaVersion)) return normalizeState(j);
      return unpackState(j);
    }
    const m = /[#&?]s=([^&\s]+)/.exec(s);
    if (m && /https?:\/\//i.test(s)) s = m[1];
    try { s = decodeURIComponent(s); } catch (e) {}
    return await decodeShare(s);
  }

  function applyIncomingState(ns) {
    const dev = state.meta.deviceId;
    ns = normalizeState(ns);
    ns.meta.deviceId = dev;
    ns.meta.updatedAt = Math.max(Date.now(), (+ns.meta.updatedAt || 0) + 1);
    ns.running = {};
    ns.ui.nightOverride = state.ui.nightOverride;
    state = ns;
    lastSynthKey = '';
    timeupSet.clear();
    pausedRuns.clear();
    saveLocal();
    syncSchedulePush();
    renderAll();
    if (settingsUI.open) renderSettingsTab(true);
  }

  async function applyIncomingText(text, askFirst) {
    let ns;
    try { ns = await decodeIncoming(text); }
    catch (e) { toast('앗, 코드를 읽지 못했어요 (' + (e.message || '오류') + ')'); return false; }
    if (askFirst) {
      const ok = window.confirm('이 기기의 설정을 붙여넣은 내용으로 바꿀까요?\n(아이 ' + ns.kids.length + '명 · 루틴 ' + ns.kids.reduce((a, k) => a + k.routines.length, 0) + '개)');
      if (!ok) return false;
    }
    applyIncomingState(ns);
    toast('설정을 불러왔어요!');
    return true;
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); return true; }
    } catch (e) {}
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
      return true;
    } catch (e) { return false; }
  }

  function drawQR(text) {
    const box = $('#qrBox'), cv = $('#qrCanvas'); if (!box || !cv) return;
    box.hidden = false;
    try {
      const qr = qrcode(0, 'L');
      qr.addData(text);
      qr.make();
      const n = qr.getModuleCount(), quiet = 4, total = n + quiet * 2;
      const px = Math.max(2, Math.floor(220 / total));
      cv.width = total * px; cv.height = total * px;
      cv.style.display = 'block'; cv.style.width = '220px'; cv.style.height = '220px';
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#FFFDF7'; ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.fillStyle = '#3B2D1F';
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) ctx.fillRect((c + quiet) * px, (r + quiet) * px, px, px);
      box.querySelector('p').textContent = '다른 기기 카메라로 찍으면 이 설정이 열려요!';
    } catch (e) {
      cv.style.display = 'none';
      box.querySelector('p').textContent = '코드가 너무 길어 QR로는 안 돼요. "링크 복사"나 "JSON 파일 저장"을 써 주세요.';
    }
  }

  function downloadJSON() {
    const blob = new Blob([JSON.stringify(packState(), null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    const d = new Date();
    a.href = URL.createObjectURL(blob);
    a.download = 'family-dashboard-' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast('💾 JSON 파일로 저장했어요');
  }

  /* ---------------- 실시간 자동 동기화 (Firebase RTDB REST · rooms/{roomId}/state.json) ----------------
     - 모든 기기(최신 index.html · iPad 3 ES5 ipad.html)가 같은 JSON 페이로드를 주고받아요.
         { v: 1, rev: <ms>, by: <deviceId>, data: { ...state } }
     - 로컬 변경 → state.meta.updatedAt(=rev) 갱신 → 0.8초 디바운스 후 PUT
     - 6초마다(+ 탭으로 돌아오면 즉시) GET → 원격 rev > 로컬 rev 이고 by !== 내 기기일 때만 반영
     - 인라인 입력창·설정 입력칸을 편집 중이면 반영을 보류하고 blur 후에 적용
     - 방 코드(fd_sync_room_v1)는 이 브라우저 localStorage 에만 저장하고, 없으면 클라우드 요청 자체를 보내지 않음 */
  const sync = {
    room: '', status: 'off', lastOk: 0, lastError: '',
    pushTimer: null, pollTimer: null, getting: false, pushing: false, queued: false,
    pendingRemote: null, needInitial: false, lastRemoteRev: 0
  };

  function syncLoadRoom() {
    let r = '';
    try { r = localStorage.getItem(SYNC_ROOM_KEY) || ''; } catch (e) {}
    return String(r || '').replace(/[^\w-]/g, '');
  }
  function syncSaveRoom(r) {
    try { if (r) localStorage.setItem(SYNC_ROOM_KEY, r); else localStorage.removeItem(SYNC_ROOM_KEY); } catch (e) {}
  }
  function syncStateUrl() {
    return SYNC_BASE + '/rooms/' + encodeURIComponent(sync.room) + '/state.json';
  }
  function syncPayload() {
    const data = JSON.parse(JSON.stringify(state));
    try { delete data.cloud; } catch (e) {}
    return { v: 2, rev: state.meta.updatedAt || Date.now(), by: state.meta.deviceId, data: data };
  }
  function syncIsEditing() {
    if (supEdit) return true;
    const ae = document.activeElement;
    if (!ae) return false;
    const tag = String(ae.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    return !!ae.isContentEditable;
  }
  function syncFmtHM(t) {
    const d = new Date(t || Date.now());
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function syncFmtHMS(t) {
    const d = new Date(t || Date.now());
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
  }
  function syncStatusText() {
    if (!sync.room) return '⚪ 꺼짐 · 이 기기에서만 저장하는 중 (아래에 방 코드를 넣으면 자동 동기화)';
    if (sync.status === 'syncing' || sync.status === 'pending') return '🟡 동기화 중…';
    if (sync.status === 'ok') return '🟢 연결됨 · 방 코드 ' + sync.room.slice(0, 6) + '… · 마지막 동기화 ' + syncFmtHMS(sync.lastOk);
    if (sync.status === 'offline') return '🔴 오프라인 · 저장됨 (연결되면 자동으로 올려요)';
    return '🔴 연결 오류: ' + (sync.lastError || '알 수 없는 오류');
  }
  function syncBadgeText() {
    if (!sync.room) return '';
    if (sync.status === 'syncing' || sync.status === 'pending') return '동기화 중';
    if (sync.status === 'ok') return '동기화됨 ' + syncFmtHM(sync.lastOk || Date.now());
    if (sync.status === 'offline') return '오프라인 · 저장됨';
    return '동기화 오류';
  }
  function syncUpdateBadge() {
    const b = $('#syncBadge');
    if (b) {
      /* V1.5.5 (sw v26): 평소 정상 동기화는 상단에서 숨기고, 오프라인·오류일 때만 작게 경고 */
      const showBadge = !!sync.room && (sync.status === 'offline' || sync.status === 'error');
      if (!showBadge) b.hidden = true;
      else {
        b.hidden = false;
        b.classList.remove('syncing', 'offline', 'error');
        if (sync.status === 'offline') b.classList.add('offline');
        else if (sync.status === 'error') b.classList.add('error');
        const ico = b.querySelector('.sb-ico'), txt = b.querySelector('.sb-txt');
        if (ico) ico.innerHTML = FD.icon('warn', 13);
        if (txt) txt.textContent = syncBadgeText();
        b.title = syncStatusText();
      }
    }
    const s = $('#syncStatus');
    if (s) {
      s.classList.remove('on', 'error', 'connecting');
      if (sync.room && sync.status === 'ok') s.classList.add('on');
      else if (sync.room && (sync.status === 'syncing' || sync.status === 'pending')) s.classList.add('connecting');
      else if (sync.room && sync.status === 'error') s.classList.add('error');
      s.textContent = syncStatusText();
    }
    const hasRoom = !!sync.room;
    $$('[data-sync-now],[data-sync-copy-link],[data-sync-disconnect]').forEach(el => { el.disabled = !hasRoom; });
  }

  function stateContentKey(s) {
    return JSON.stringify({
      kids: s.kids.map(k => ({ id: k.id, name: k.name, call: k.call, age: k.age, avatar: k.avatar, color: k.color, points: k.points, pointsU: k.pointsU, reward: k.reward || {}, growth: k.growth || {}, u: k.u, plan: k.plan, tempItems: k.tempItems, completionsByDate: k.completionsByDate, unchecksByDate: k.unchecksByDate, schedule: k.schedule })),
      supplies: s.supplies,
      momItems: (s.momItems || []).map(x => ({ id: x.id, time: x.time, title: x.title, category: x.category, remindBefore: x.remindBefore, repeatDays: x.repeatDays, done: x.done, doneOn: x.doneOn, note: x.note, u: x.u })),
      family: s.family, settings: s.settings, supChecks: s.supChecks, supUnchecks: s.supUnchecks, tombstones: s.tombstones, notified: s.notified, routineSlots: s.routineSlots || {}
    });
  }
  /* 원격 데이터를 이 기기 상태와 항목 단위 LWW 병합 — 서로 다른 항목을 고친 경우 양쪽 다 보존 */
  function syncMergeIntoState(remoteData, remoteRev) {
    const localData = JSON.parse(JSON.stringify(state));
    const merged = normalizeState(FD.mergeStates(localData, JSON.parse(JSON.stringify(remoteData))));
    merged.meta.deviceId = state.meta.deviceId;
    merged.meta.updatedAt = Math.max(+remoteRev || 0, +state.meta.updatedAt || 0) || Date.now();
    merged.running = state.running || {};
    merged.ui = Object.assign({}, merged.ui, { activeTab: state.ui.activeTab, lastTab: state.ui.lastTab, nightOverride: state.ui.nightOverride, suppliesCollapsed: state.ui.suppliesCollapsed });
    if (merged.ui.activeTab !== 'mom' && merged.ui.activeTab !== 'family' && !merged.kids.some(k => k.id === merged.ui.activeTab)) merged.ui.activeTab = merged.kids[0] ? merged.kids[0].id : 'k1';
    const changed = stateContentKey(merged) !== stateContentKey(state);
    if (changed) {
      state = merged; lastSynthKey = '';
      timeupSet.clear(); pausedRuns.clear();
      saveLocal(); renderAll();
      if (settingsUI.open) renderSettingsTab(true);
    }
    return changed;
  }

  function syncApplyRemote(remote, opts) {
    opts = opts || {};
    if (syncIsEditing()) { sync.pendingRemote = remote; sync.status = 'pending'; syncUpdateBadge(); return false; }
    try {
      if (!remote || !remote.data || typeof remote.data !== 'object') return false;
      const changed = syncMergeIntoState(remote.data, remote.rev);
      sync.pendingRemote = null;
      sync.status = 'ok'; sync.lastOk = Date.now(); sync.lastError = '';
      syncUpdateBadge();
      // 병합 결과가 원격보다 새로우면(내 최신 변경이 원격에 아직 없으면) 다시 올려요
      try {
        const remoteNorm = normalizeState(JSON.parse(JSON.stringify(remote.data)));
        if (stateContentKey(state) !== stateContentKey(remoteNorm)) syncSchedulePush();
      } catch (e2) {}
      if (changed) toast('☁️ 다른 기기에서 바뀐 내용을 받았어요!');
      return true;
    } catch (e) {
      sync.status = 'error'; sync.lastError = '받은 데이터 오류: ' + (e.message || e);
      syncUpdateBadge();
      return false;
    }
  }
  function syncFlushPending() {
    if (!sync.pendingRemote || syncIsEditing()) return;
    const p = sync.pendingRemote;
    sync.pendingRemote = null;
    syncApplyRemote(p);
  }

  async function syncPull(initial) {
    if (!sync.room || sync.getting) return;
    sync.getting = true;
    try {
      const r = await fetch(syncStateUrl(), { method: 'GET', cache: 'no-store' });
      if (r.status === 401 || r.status === 403) throw new Error('권한 거부 (' + r.status + ') — Firebase 규칙을 확인해 주세요');
      if (!r.ok && r.status !== 404) throw new Error('불러오기 실패 (' + r.status + ')');
      let j = null;
      const txt = await r.text();
      try { j = txt ? JSON.parse(txt) : null; } catch (e) {}
      if (j && typeof j === 'object' && j.data && j.rev) {
        const rrev = +j.rev || 0;
        const lrev = +state.meta.updatedAt || 0;
        const fromMe = j.by === state.meta.deviceId;
        if (fromMe) {
          sync.lastOk = Date.now();
          if (sync.status !== 'ok' && sync.status !== 'pending') { sync.status = 'ok'; sync.lastError = ''; }
          syncUpdateBadge();
        } else if (initial || rrev !== lrev || sync.lastRemoteRev !== rrev) {
          // 첫 연결이거나 원격이 바뀐 경우 → 항목 단위 병합(서로 다른 항목 수정은 양쪽 다 보존)
          sync.lastRemoteRev = rrev;
          syncApplyRemote(j, { initial: !!initial });
        } else {
          sync.lastOk = Date.now();
          if (sync.status !== 'ok' && sync.status !== 'pending') { sync.status = 'ok'; sync.lastError = ''; }
          syncUpdateBadge();
        }
      } else if (initial) {
        // 첫 연결인데 원격이 비어 있음 → 이 기기의 지금 내용을 올려요
        sync.status = 'syncing'; syncUpdateBadge();
        await syncPush();
      } else {
        sync.lastOk = Date.now();
        if (sync.status !== 'ok' && sync.status !== 'pending') { sync.status = 'ok'; sync.lastError = ''; }
        syncUpdateBadge();
      }
    } catch (e) {
      const msg = String((e && e.message) || e);
      if (/Failed to fetch|NetworkError|Load failed|network/i.test(msg)) {
        sync.status = 'offline';
      } else {
        sync.status = 'error'; sync.lastError = msg;
      }
      syncUpdateBadge();
    }
    sync.getting = false;
    if (sync.needInitial) { sync.needInitial = false; syncPull(true); }
  }

  function syncSchedulePush() {
    if (!sync.room) return;
    clearTimeout(sync.pushTimer);
    sync.pushTimer = setTimeout(() => { sync.pushTimer = null; syncPush(); }, SYNC_PUSH_DEBOUNCE_MS);
  }
  async function syncPush() {
    if (!sync.room) return;
    clearTimeout(sync.pushTimer); sync.pushTimer = null;
    if (sync.pushing) { sync.queued = true; return; }
    sync.pushing = true;
    sync.status = 'syncing'; syncUpdateBadge();
    try {
      // 1) 낙관적 체크: 올리기 직전 원격을 읽어 다른 기기의 최신 변경과 항목 단위로 합칩니다
      if (!syncIsEditing()) {
        try {
          const gr = await fetch(syncStateUrl(), { method: 'GET', cache: 'no-store' });
          if (gr.ok) {
            const txt = await gr.text();
            let gj = null; try { gj = txt ? JSON.parse(txt) : null; } catch (e) {}
            if (gj && gj.data && gj.by !== state.meta.deviceId) syncMergeIntoState(gj.data, gj.rev);
          }
        } catch (e0) {}
      }
      // 2) PUT — 충돌(412)이면 다시 읽어 병합 후 한 번만 재시도
      const putOnce = () => fetch(syncStateUrl(), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(syncPayload()) });
      let r = await putOnce();
      if (r.status === 412) {
        try {
          const gr2 = await fetch(syncStateUrl(), { method: 'GET', cache: 'no-store' });
          if (gr2.ok) { const txt = await gr2.text(); let gj2 = null; try { gj2 = txt ? JSON.parse(txt) : null; } catch (e) {} if (gj2 && gj2.data) syncMergeIntoState(gj2.data, gj2.rev); }
        } catch (e1) {}
        r = await putOnce();
      }
      if (!r.ok) {
        const msg = (r.status === 401 || r.status === 403) ? '권한 거부 (' + r.status + ') — Firebase 규칙을 확인해 주세요' : '저장 실패 (' + r.status + ')';
        throw new Error(msg);
      }
      sync.lastOk = Date.now(); sync.lastError = ''; sync.status = 'ok';
    } catch (e) {
      const msg = String((e && e.message) || e);
      if (/Failed to fetch|NetworkError|Load failed|network/i.test(msg)) sync.status = 'offline';
      else { sync.status = 'error'; sync.lastError = msg; }
    }
    sync.pushing = false;
    syncUpdateBadge();
    if (sync.queued) { sync.queued = false; syncPush(); return; }
    syncFlushPending();
  }

  function syncStartPolling() {
    clearInterval(sync.pollTimer);
    sync.pollTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      syncPull(false);
    }, SYNC_POLL_MS);
  }
  function syncConnectRoom(room) {
    room = String(room || '').trim().replace(/[^\w-]/g, '');
    if (room.length < 16) { toast('방 코드는 16자 이상이어야 해요'); return false; }
    const changed = room !== sync.room;
    sync.room = room; syncSaveRoom(room);
    sync.pendingRemote = null; sync.lastError = '';
    sync.status = 'syncing';
    syncUpdateBadge();
    syncStartPolling();
    if (changed || !sync.lastOk) { if (sync.getting) sync.needInitial = true; else syncPull(true); }
    if (settingsUI.open && settingsUI.tab === 'sync') renderSettingsTab(true);
    return true;
  }
  function syncDisconnect() {
    sync.room = ''; syncSaveRoom('');
    clearTimeout(sync.pushTimer); clearInterval(sync.pollTimer);
    sync.pushTimer = null; sync.pollTimer = null;
    sync.status = 'off'; sync.pendingRemote = null; sync.lastError = ''; sync.lastRemoteRev = 0;
    syncUpdateBadge();
    if (settingsUI.open) renderSettingsTab(true);
    toast('☁️ 실시간 동기화 연결을 해제했어요 (이 기기 데이터는 그대로)');
  }
  async function syncNow() {
    if (!sync.room) { toast('먼저 방 코드를 넣고 연결해 주세요'); return; }
    toast('☁️ 지금 동기화하는 중…');
    for (let i = 0; i < 30 && sync.getting; i++) await new Promise(res => setTimeout(res, 100));
    await syncPull(false);
    if (sync.pendingRemote) { toast('편집을 마친 뒤 받아올게요'); return; }
    await syncPush();
    if (sync.status === 'ok') toast('☁️ 지금 동기화했어요');
  }
  async function syncCopyLink() {
    if (!sync.room) return;
    const base = location.href.split('#')[0];
    const link = base + '#room=' + sync.room;
    const ok = await copyText(link);
    toast(ok ? '🔗 이 기기의 연결 링크를 복사했어요!' : '연결 링크: ' + link);
  }
  function syncAdoptHashRoom() {
    const m = /[#&]room=([A-Za-z0-9_-]{16,})/.exec(location.hash || '');
    if (!m) return false;
    return syncConnectRoom(m[1]);
  }
  function syncInit() {
    sync.room = syncLoadRoom();
    syncUpdateBadge();
    if (sync.room) {
      sync.status = 'syncing';
      syncUpdateBadge();
      syncStartPolling();
      syncPull(true);
    }
    syncAdoptHashRoom();
  }

  /* ---------------- URL hash import sheet ---------------- */
  let pendingHashCode = '';
  function clearHash() {
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; }
  }
  async function checkHashImport() {
    const m = /[#&]s=([^&\s]+)/.exec(location.hash || '');
    if (!m) return;
    pendingHashCode = m[1];
    const sheet = $('#importSheet'); const pv = $('#importPreview');
    sheet.hidden = false;
    pv.textContent = '코드를 읽고 있어요…';
    try {
      const ns = await decodeIncoming(pendingHashCode);
      const rcount = ns.kids.reduce((a, k) => a + k.routines.length, 0);
      pv.textContent = '아이 ' + ns.kids.map(k => k.name).join(' · ') + ' / 루틴 ' + rcount + '개가 들어 있어요. 지금 이 기기 설정은 이 내용으로 바뀌어요.';
    } catch (e) {
      pv.textContent = '앗, 이 링크의 코드를 읽지 못했어요. (' + (e.message || '형식 오류') + ')';
      $('#importApply').disabled = true;
    }
  }

  /* ---------------- fullscreen ---------------- */
  function updateFullBtn() {
    const b = $('#btnFull'); if (!b) return;
    const on = !!document.fullscreenElement;
    b.innerHTML = '<span class="tb-ico">' + FD.icon('fullscreen', 15) + '</span><span class="tb-txt">' + (on ? '나가기' : '전체화면') + '</span>';
    b.title = on ? '전체화면 나가기' : '전체화면';
  }
  function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        const el = document.documentElement;
        const fn = el.requestFullscreen || el.webkitRequestFullscreen;
        if (fn) { const p = fn.call(el); if (p && p.catch) p.catch(() => {}); }
      } else {
        const fn = document.exitFullscreen || document.webkitExitFullscreen;
        if (fn) document.exitFullscreen ? document.exitFullscreen().catch(() => {}) : fn.call(document);
      }
    } catch (e) {}
  }

  /* V1.5.9 (sw v30): 상단 헤더 '2026년 12월' 옆 모드 배지 1곳 — 오늘의 실제 모드(평일/주말/휴일/방학 · 공휴일·방학 자동 규칙 반영) */
  function paintHeaderMode(tk) {
    const hmb = $('#headerModeBadge'); if (!hmb) return;
    const mi = FD.resolveMode(tk, state.settings.scheduleMode, state.family);
    if (hmb.textContent !== mi.label) hmb.textContent = mi.label;
    const cls = 'mode-badge hd-mode' + (mi.autoWhy === 'holiday' ? ' b-hol' : (mi.autoWhy === 'vacation' ? ' b-vac' : ''));
    if (hmb.className !== cls) hmb.className = cls;
    const tip = '오늘의 일정 모드' + (mi.autoWhy === 'holiday' ? ' · ' + (mi.holidayLabel || '공휴일') : (mi.autoWhy === 'vacation' ? ' · ' + (mi.vacationLabel || '방학') + ' 기간' : ''));
    if (hmb.title !== tip) hmb.title = tip;
  }

  /* ---------------- tick ---------------- */
  function tick(force) {
    const now = new Date();
    const tk = todayKey(now);
    let rerender = !!force;
    if (tk !== lastDayKey) {
      lastDayKey = tk;
      timeupSet.clear();
      if (syncMomDoneDay(tk)) { saveLocal(); syncSchedulePush(); }
      closeDialDetail();
      rerender = true;
      renderFamilyBar();
    }
    // 자정 날짜 변경 · 모드 변경 시 해당 요일 루틴을 자동 적용하고 동그리 시계를 다시 그려요
    if (ensureDayMode(now, false)) rerender = true;
    const minKey = tk + ' ' + now.getHours() + ':' + now.getMinutes();
    if (minKey !== lastMinKey) { lastMinKey = minKey; rerender = true; }
    if (rerender) {
      renderBoard(); renderWeekBar(); renderFamilyPanel(); renderMomPanel(); renderFamilyBar();
      const spEl = $('#suppliesPanel');
      if (spEl && !supEdit) {
        const autoKey = supAutoTarget(now).dateKey;
        const miNow = FD.resolveMode(tk, state.settings.scheduleMode, state.family);
        if (spEl.dataset.daykey !== tk || spEl.dataset.scheduleMode !== state.settings.scheduleMode || spEl.dataset.modeLabel !== miNow.label || spEl.dataset.autoday !== autoKey) renderSupplies();
      }
    }

    // clocks (V1.6 sw v23: 헤더 왼쪽 = 날짜 3칸(어제·오늘·내일) | 날씨 | 오전/오후 + 박스형 시계)
    /* V1.5.14 (sw v35): 상단 헤더 시계 초는 콜론 없이 두 자리(10:52 09) · 야간 수면 시계는 기존 ':SS' 유지 */
    const secTxt = pad2(now.getSeconds());
    const sc = ':' + secTxt;
    const h12 = (now.getHours() % 12) || 12;
    const mmTxt = pad2(now.getMinutes());
    const eh = $('#clockH'), em = $('#clockM'), esc2 = $('#clockSec'), edt = $('#clockDate'), eper = $('#clockPeriod');
    if (eh && eh.textContent !== String(h12)) eh.textContent = String(h12);
    if (em && em.textContent !== mmTxt) em.textContent = mmTxt;
    if (esc2 && esc2.textContent !== secTxt) esc2.textContent = secTxt;
    /* 오전(위)·오후(아래) 세로 스택 — 지금 해당하는 쪽만 알약 강조 */
    const isPm = now.getHours() >= 12;
    const eam = $('#clockAm'), epm = $('#clockPm');
    if (eam && epm && eam.classList.contains('on') === isPm) {
      eam.classList.toggle('on', !isPm);
      epm.classList.toggle('on', isPm);
    }
    if (eper) {
      const pLabel = isPm ? '오후' : '오전';
      if (eper.getAttribute('aria-label') !== pLabel) eper.setAttribute('aria-label', pLabel);
    }
    const dstr = fmtDate(now);
    const strip = $('#dateStrip');
    if (strip && strip.getAttribute('aria-label') !== dstr) strip.setAttribute('aria-label', dstr);
    const mstr = now.getFullYear() + '년 ' + (now.getMonth() + 1) + '월 ' + now.getDate() + '일';
    if (edt && edt.textContent !== mstr) edt.textContent = mstr;
    const WD = ['일', '월', '화', '수', '목', '금', '토'];
    /* V1.5.13 (sw v34): 윗줄 [목 | 평일] 배지의 요일 · 아랫줄은 어제(24일) | 오늘(25일) | 내일(26일) — 세 칸 모두 날짜 */
    const ewd = $('#headerWeekday');
    if (ewd && ewd.textContent !== WD[now.getDay()]) ewd.textContent = WD[now.getDay()];
    paintHeaderMode(tk);
    const mcLab = off => { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + off); return '(' + d.getDate() + '일)'; };
    const eyd = $('#clockYest'), etd = $('#clockToday'), etm = $('#clockTom');
    const yLab = mcLab(-1), tdLab = mcLab(0), tmlab = mcLab(1);
    if (eyd && eyd.textContent !== yLab) eyd.textContent = yLab;
    if (etd && etd.textContent !== tdLab) etd.textContent = tdLab;
    if (etm && etm.textContent !== tmlab) etm.textContent = tmlab;
    // 야간 수면 시계는 기존처럼 24시간제
    const nh24 = pad2(now.getHours()) + ':' + pad2(now.getMinutes());
    const nhm = $('#nightHM'), nsc = $('#nightSec'), ndt = $('#nightDate');
    if (nhm && nhm.textContent !== nh24) nhm.textContent = nh24;
    if (nsc && nsc.textContent !== sc) nsc.textContent = sc;
    if (ndt && ndt.textContent !== fmtDateShort(now)) ndt.textContent = fmtDateShort(now);

    updateDynamic(now);
    updateNight(now);
    weatherMaybeRefresh();
  }

  /* ---------------- mode switch (아이들 보드 ↔ 엄마 일정) ---------------- */
  function setMode(mode) {
    if (mode === 'mom') {
      if (state.ui.activeTab !== 'mom' && state.ui.activeTab !== 'family') state.ui.lastTab = state.ui.activeTab;
      state.ui.activeTab = 'mom';
    } else if (state.ui.activeTab === 'mom' || state.ui.activeTab === 'family') {
      const back = (state.ui.lastTab && state.kids.some(k => k.id === state.ui.lastTab)) ? state.ui.lastTab : (state.kids[0] ? state.kids[0].id : 'k1');
      state.ui.activeTab = back;
    }
    saveLocal();
    renderTabs(); renderBoard(); renderSupplies(); renderFamilyBar(); renderFamilyPanel(); renderMomPanel(); updateDynamic(new Date());
  }

  /* ---------------- events ---------------- */
  function bindEvents() {
    bindRewardShop();
    bindGrowth();
    // header buttons
    const wbox = $('#weatherBox');
    if (wbox) {
      wbox.style.cursor = 'pointer';
      wbox.title = '날씨 다시 불러오기';
      wbox.addEventListener('click', () => {
        if (wFetching) return;
        if (weather && weather.ok !== false && weather.fetchedAt && (Date.now() - weather.fetchedAt < 60 * 1000)) return;
        wFetching = true;
        fetchWeather().then(() => { wFetching = false; }).catch(() => { wFetching = false; });
      });
    }
    $('#btnNight').addEventListener('click', () => {
      if (isNightNow()) { state.ui.nightOverride = 'off'; nightPeekUntil = 0; }
      else { state.ui.nightOverride = 'on'; }
      saveLocal();
      updateNight(new Date());
      if (settingsUI.open && settingsUI.tab === 'display') renderSettingsTab(true);
    });
    $('#btnSettings').addEventListener('click', () => openSettings('kids'));
    document.addEventListener('fullscreenchange', updateFullBtn);
    // V1.5 헤더 2×3 버튼: 아이 모드 · 엄마 모드 · 화면구성 팝오버
    const bKids = $('#btnKidsMode');
    if (bKids) bKids.addEventListener('click', () => { setLayoutPop(false); setEditMode('kids'); });
    const bMom = $('#btnMomMode');
    if (bMom) bMom.addEventListener('click', () => { setLayoutPop(false); setEditMode('mom'); });
    const bLay = $('#btnLayout');
    if (bLay) bLay.addEventListener('click', (e) => {
      e.stopPropagation();
      const pop = $('#layoutPop');
      setLayoutPop(pop ? pop.hidden : true);
    });
    const lp = $('#layoutPop');
    if (lp) lp.addEventListener('click', (e) => {
      e.stopPropagation();
      const b = e.target.closest('button[data-lay]'); if (!b) return;
      toggleLayoutSection(b.dataset.lay);
    });
    document.addEventListener('click', (e) => {
      const pop = $('#layoutPop'); if (!pop || pop.hidden) return;
      if (e.target && e.target.closest && (e.target.closest('#layoutPop') || e.target.closest('#btnLayout'))) return;
      setLayoutPop(false);
    });
    // V1.5.4 (sw v25): 📅 가족 월간 캘린더 — 상단 달력 아이콘(가족 전체) · 엄마 체크리스트 달력 아이콘(엄마만) · 필터 칩 · 월 이동 · 날짜 선택 · 이날 엄마 일정 추가
    const fcalOpenBtn = $('#openFamilyCalBtn');
    if (fcalOpenBtn) fcalOpenBtn.addEventListener('click', () => openFamilyCalendar('all'));
    const fcalModal = $('#familyCalendarModal');
    if (fcalModal) fcalModal.addEventListener('click', (e) => {
      if (e.target === fcalModal || (e.target && e.target.id === 'fcalClose')) { closeFamilyCalendar(); return; }
      const b = e.target && e.target.closest ? e.target.closest('button') : null;
      if (!b) return;
      if (b.id === 'fcalPrev') { fcalShiftMonth(-1); return; }
      if (b.id === 'fcalNext') { fcalShiftMonth(1); return; }
      if (b.id === 'fcalToday') { fcalGoToday(); return; }
      if (b.dataset.fcalCat) { fcalFilter[b.dataset.fcalCat] = !fcalFilter[b.dataset.fcalCat]; renderFamilyCalendar(); return; }
      if (b.dataset.fcalDate) { fcalPickDate(b.dataset.fcalDate); return; }
      if (b.dataset.fcalAdd) { openMomEdit(null, b.dataset.fcalAdd); return; }
      if (b.dataset.kmAdd) { openKidMissionModal(b.dataset.kmAdd, fcalSel || todayKey()); return; }
      if (b.dataset.kmEdit) { const p = b.dataset.kmEdit.split('|'); openKidMissionModal(p[0], fcalSel || todayKey(), p[1]); return; }
      if (b.dataset.kmDel) { const p = b.dataset.kmDel.split('|'); const kk = kidById(p[0]); const ff = findKidMission(kk, p[1]); if (ff) deleteKidMission(kk, ff); return; }
    });
    // V1.6 (sw v24): 주간 일정 7칸 바 — 아이 모드 읽기 전용(탭 무시) · 엄마 모드 탭 → 편집 모달
    const wbar = $('#weekBar');
    if (wbar) wbar.addEventListener('click', (e) => {
      if (!isMomMode()) return;
      const c = e.target.closest ? e.target.closest('[data-wb-day]') : null;
      if (!c) return;
      openWeekModal();
    });
    const weekM = $('#weekModal');
    if (weekM) {
      weekM.addEventListener('click', (e) => {
        if (e.target === weekM || (e.target && e.target.id === 'weekClose')) { closeWeekModal(); return; }
        const b = e.target.closest ? e.target.closest('button') : null; if (!b) return;
        if (b.dataset.wkCancel !== undefined) { closeWeekModal(); return; }
        if (b.dataset.wkClear !== undefined) { $$('#weekBody [data-wk-day]').forEach(i => { i.value = ''; }); const f = $('#weekBody [data-wk-day]'); if (f) { try { f.focus(); } catch (er) {} } return; }
        if (b.dataset.wkSave !== undefined) { saveWeekModal(); return; }
      });
      weekM.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && e.target && e.target.dataset && e.target.dataset.wkDay !== undefined) { e.preventDefault(); saveWeekModal(); }
      });
    }

    // 메모·편지·응원한줄 배너 → 입력 모달
    const cbar = $('#calloutBar');
    if (cbar) cbar.addEventListener('click', () => openCheerModal());
    const cheerM = $('#cheerModal');
    if (cheerM) {
      cheerM.addEventListener('click', (e) => {
        if (e.target === cheerM || (e.target && e.target.id === 'cheerClose')) { closeCheerModal(); return; }
        const b = e.target.closest ? e.target.closest('button') : null; if (!b) return;
        if (b.dataset.cheerCancel !== undefined) { closeCheerModal(); return; }
        if (b.dataset.cheerClear !== undefined) { const ta = $('#cheerInput'); if (ta) { ta.value = ''; ta.focus(); } return; }
        if (b.dataset.cheerSave !== undefined) { const ta = $('#cheerInput'); saveCheer(ta ? ta.value : ''); return; }
      });
    }
    // 아빠 일정: 왼쪽 [편집] → 편집 모달
    const dadP = $('#dadPanel');
    if (dadP) dadP.addEventListener('click', (e) => {
      /* V1.5.8 (sw v29): 아빠 헤더 달력 아이콘 → [아빠]만 체크된 월간 캘린더 · 전체 보기 → 아빠 일정 전체 보기 모달 */
      const dcal = e.target.closest ? e.target.closest('[data-dad-cal]') : null;
      if (dcal) { openFamilyCalendar('dad'); return; }
      const dall = e.target.closest ? e.target.closest('[data-dt-all]') : null;
      if (dall) { openDadChecklistModal(); return; }
      const ob = e.target.closest ? e.target.closest('[data-dad-open]') : null;
      if (ob) openDadModal();
    });
    const dadListM = $('#dadChecklistModal');
    if (dadListM) dadListM.addEventListener('click', (e) => {
      if (e.target === dadListM || (e.target && e.target.id === 'dadListClose')) { closeDadChecklistModal(); return; }
      const db = e.target.closest ? e.target.closest('[data-dad-open]') : null;
      if (db) { closeDadChecklistModal(); openDadModal(); return; }
    });
    const dadM = $('#dadModal');
    if (dadM) {
      dadM.addEventListener('click', (e) => {
        if (e.target === dadM || (e.target && e.target.id === 'dadClose')) { closeDadModal(); return; }
        const b = e.target.closest ? e.target.closest('button') : null;
        if (!b) return;
        if (b.dataset.dadCancel !== undefined) { closeDadModal(); return; }
        if (b.dataset.dadSave !== undefined) { saveDadModal(); return; }
        if (b.dataset.dadClear !== undefined) { dadDraft = []; renderDadModal(); return; }
        if (b.dataset.dadItemAdd !== undefined) { const inp = $('#dadInput'); if (inp && dadDraftAdd(inp.value)) { inp.value = ''; } return; }
        if (b.dataset.dadPreset !== undefined) { dadDraftAdd(b.dataset.dadPreset); return; }
        if (b.dataset.dadDel !== undefined) {
          const did = b.dataset.dadDel;
          if (dadDraft) { const k = dadDraft.findIndex(x => x.id === did); if (k >= 0) dadDraft.splice(k, 1); }
          renderDadModal();
          return;
        }
      });
      dadM.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && e.target && e.target.id === 'dadInput') {
          e.preventDefault();
          const inp2 = $('#dadInput');
          if (inp2 && dadDraftAdd(inp2.value)) { inp2.value = ''; try { inp2.focus(); } catch (err) {} }
        }
      });
    }
    // AR · 1프로연산 개수 입력 모달
    const learnM = $('#learnModal');
    if (learnM) {
      learnM.addEventListener('click', (e) => {
        if (e.target === learnM || (e.target && e.target.id === 'learnClose')) { closeLearnModal(); return; }
        const b = e.target.closest ? e.target.closest('button') : null;
        if (b) {
          if (b.dataset.learnCancel !== undefined) { closeLearnModal(); return; }
          if (b.dataset.learnSave !== undefined) { saveLearnModal(); return; }
          if (b.dataset.learnQuick !== undefined) { const i = $('#learnNum'); if (i) i.value = b.dataset.learnQuick; refreshLearnPreview(); if (i) { try { i.focus(); } catch (err) {} } return; }
          if (b.dataset.tgVal !== undefined) { learnUI.on = b.dataset.tgVal === '1'; if (!learnUI.on) learnUI.min = 0; renderToggleModal(); return; }
          if (b.dataset.tgAdd !== undefined) { learnUI.min = Math.max(0, Math.min(999, (+learnUI.min || 0) + (+b.dataset.tgAdd || 0))); learnUI.on = true; renderToggleModal(); return; }
          if (b.dataset.tgReset !== undefined) { learnUI.min = 0; renderToggleModal(); return; }
        }
      });
      learnM.addEventListener('input', (e) => { if (e.target && e.target.id === 'learnNum') refreshLearnPreview(); if (e.target && e.target.id === 'toggleMin') refreshToggleMin(); });
      learnM.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target && (e.target.id === 'learnNum' || e.target.id === 'toggleMin')) { e.preventDefault(); saveLearnModal(); } });
    }
    // V1.5.10 (sw v31) · 미션 상세 팝업 (아이들 오늘의 미션 시간·제목 영역 탭 → 전체 제목·메모·상태 + 시작/완료/닫기)
    const missionM = $('#missionModal');
    if (missionM) {
      missionM.addEventListener('click', (e) => {
        if (e.target === missionM || (e.target && e.target.id === 'missionModalClose')) { closeMissionModal(); return; }
        const b = e.target.closest ? e.target.closest('button') : null;
        if (!b) return;
        if (b.dataset.missionClose !== undefined) { closeMissionModal(); return; }
        const ctx = missionModalCtx; if (!ctx) return;
        /* v31: 시작/완료/되돌리기는 기존 로직 실행 후 팝업을 닫아 보드에 결과를 보여 준다 (토스트가 팝업을 가리지 않게) */
        if (b.dataset.missionStart !== undefined) { closeMissionModal(); toggleStart(ctx.kidId, ctx.rid); return; }
        if (b.dataset.missionDone !== undefined) { closeMissionModal(); toggleDone(ctx.kidId, ctx.rid, null); return; }
        if (b.dataset.missionUndo !== undefined) { closeMissionModal(); undoMissionByRid(ctx.kidId, ctx.rid); return; }
      });
    }
    $('#btnSound').addEventListener('click', () => {
      state.settings.sound = !state.settings.sound;
      saveLocal();
      updateSoundBtn();
      if (state.settings.sound) { ensureAudio(); chime('start'); try { playClip('start_letsgo'); } catch (eSW) {} }
      if (settingsUI.open && settingsUI.tab === 'display') renderSettingsTab(true);
    });
    /* V1.6 (sw v23): [↻ 새로고침] (아이 모드 6번째 칸) — localStorage·#room 데이터는 절대 지우지 않고
       Service Worker 업데이트(가능하면) 후 페이지를 깔끔하게 다시 불러옴 */
    const bReload = $('#btnReload');
    if (bReload) bReload.addEventListener('click', () => {
      bReload.disabled = true;
      let reloaded = false;
      const doReload = () => { if (reloaded) return; reloaded = true; try { location.reload(); } catch (e) {} };
      try {
        if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) {
          navigator.serviceWorker.getRegistration().then(reg => {
            if (reg && reg.update) { try { reg.update().then(doReload, doReload); } catch (e) { doReload(); } }
            else doReload();
          }, doReload);
        } else doReload();
      } catch (e) { doReload(); }
      setTimeout(doReload, 1500);
    });

    // night overlay tap → peek 30s
    $('#nightOverlay').addEventListener('click', () => { nightPeekUntil = Date.now() + 30000; updateNight(new Date()); });

    // tabs (V1.5: 통합 탭 바 제거 — 옛요소가 있으면 호환 유지)
    const kidTabsEl = $('#kidTabs');
    if (kidTabsEl) kidTabsEl.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-tab]'); if (!b) return;
      if (b.dataset.tab === 'mom') { setMode('mom'); return; }
      if (state.ui.activeTab !== 'mom' && state.ui.activeTab !== 'family') state.ui.lastTab = state.ui.activeTab;
      state.ui.activeTab = b.dataset.tab;
      if (b.dataset.tab !== 'family' && b.dataset.tab !== 'mom') { viewMode = b.dataset.tab; saveViewMode(); }
      saveLocal();
      renderTabs(); renderBoard(); renderSupplies(); renderFamilyPanel(); renderMomPanel(); renderFamilyBar(); updateDynamic(new Date());
    });

    // 보기 토글 (옛 요소 호환 — V1.5에서는 헤더 [화면구성] 팝오버가 대신함)
    const vb = $('#viewBar');
    if (vb) vb.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-view]'); if (!b) return;
      const v = b.dataset.view;
      if (v === 'family') { setFamilyTab(); return; }
      if (v === 'mom') { setMode('mom'); return; }
      setViewMode(v);
    });

    // 토스트의 ↩ 취소 버튼
    const toastEl = $('#toast');
    if (toastEl) toastEl.addEventListener('click', (e) => {
      if (!e.target.closest('#toastAct') || !toastActionFn) return;
      const fn = toastActionFn; toastActionFn = null;
      fn();
    });

    // landscape mode bar (옛 요소 호환)
    const modeBarEl = $('#modeBar');
    if (modeBarEl) modeBarEl.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-mode]'); if (!b) return;
      setMode(b.dataset.mode);
    });

    // family bar: 엄마 다음 일정 프리뷰 → 엄마 일정으로 이동
    $('#familyBar').addEventListener('click', (e) => {
      const b = e.target.closest('[data-open-mom]'); if (!b) return;
      setMode('mom');
    });

    // mom panel actions (엄마 일정 전체 탭 + 가로 3컬럼 ② 오늘의 엄마 일정 카드가 같은 핸들러 공유)
    const momClick = (e) => {
      const btn = e.target.closest('button'); if (!btn) return;
      const d = btn.dataset;
      if (d.momPerm !== undefined) { requestMomPermission(); return; }
      if (d.momPreview !== undefined) { previewMomAlert(); return; }
      if (d.momIcs !== undefined) { downloadMomICS(); return; }
      if (d.momAdd !== undefined) { openMomEdit(null); return; }
      if (d.momDone) { toggleMomDone(d.momDone); return; }
      if (d.momEdit) { openMomEdit(d.momEdit); return; }
      if (d.momDel) { deleteMomItem(d.momDel); return; }
    };
    $('#momPanel').addEventListener('click', momClick);
    const momTodayEl = $('#momTodayPanel');
    if (momTodayEl) momTodayEl.addEventListener('click', (e) => {
      /* V1.5.4 (sw v25): 엄마 체크리스트 옆 달력 아이콘 → [엄마]만 체크된 월간 캘린더 */
      const calB = e.target.closest('[data-mom-cal]');
      if (calB) { openFamilyCalendar('mom'); return; }
      /* V1.6 (sw v24): 전체 보기 → 아이 화면과 섞지 않고 엄마 체크리스트 전체 모달만 연다 */
      const allB = e.target.closest('[data-mt-all]');
      if (allB) { openMomChecklistModal('today'); return; }
      const moreB = e.target.closest('[data-mt-more]');
      if (moreB) { openMomChecklistModal('today'); return; }
      momClick(e);
    });
    const mcModalEl = $('#momChecklistModal');
    if (mcModalEl) mcModalEl.addEventListener('click', (e) => {
      if (e.target === mcModalEl || (e.target && e.target.id === 'momListClose')) { closeMomChecklistModal(); return; }
      const fb = e.target.closest ? e.target.closest('[data-ml-filter]') : null;
      if (fb) { momListFilter = fb.dataset.mlFilter === 'all' ? 'all' : 'today'; renderMomChecklistModal(); return; }
      const mb = e.target.closest ? e.target.closest('button') : null;
      if (!mb) return;
      const md = mb.dataset;
      if (md.momDone) { toggleMomDone(md.momDone); return; }
      if (md.momEdit) { openMomEdit(md.momEdit); return; }
      if (md.momDel) { deleteMomItem(md.momDel); return; }
      if (md.momAdd !== undefined) { openMomEdit(null); return; }
    });

    // 24h 동그리 시계 상세 팝오버
    const dialPopEl = $('#dialPop');
    if (dialPopEl) dialPopEl.addEventListener('click', (e) => {
      if (e.target === dialPopEl) { closeDialDetail(); return; }
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.popClose !== undefined) { closeDialDetail(); return; }
      if (!dialPopCtx) return;
      if (b.dataset.popStart !== undefined) { toggleStart(dialPopCtx.kidId, dialPopCtx.rid); openDialDetail(dialPopCtx.kidId, dialPopCtx.rid); return; }
      if (b.dataset.popDone !== undefined) { toggleDone(dialPopCtx.kidId, dialPopCtx.rid, null); openDialDetail(dialPopCtx.kidId, dialPopCtx.rid); return; }
    });

    // mom alert popup card buttons
    $('#momAlertOk').addEventListener('click', hideMomAlertCard);
    $('#momAlertSnooze').addEventListener('click', () => {
      if (momAlertCur) addMomSnooze(momAlertCur.id, MOM_SNOOZE_MIN);
      hideMomAlertCard();
      toast('⏰ 5분 뒤에 다시 알려드릴게요');
    });

    // V1.5.10 (sw v31) · 미션 상세 팝업 (아이들 오늘의 미션 시간·제목 영역 탭 → 전체 제목·메모·상태 + 시작/완료/닫기)
    // V1.5.16 (sw v37): 아이 미션 추가/편집 모달 (요일별 반복 ↔ 이 날짜만)
    const kmCloseEl = $('#kidMissionClose'); if (kmCloseEl) kmCloseEl.addEventListener('click', closeKidMissionModal);
    const kmModalEl = $('#kidMissionModal'); if (kmModalEl) kmModalEl.addEventListener('click', (e) => { if (e.target === kmModalEl) closeKidMissionModal(); });
    const kmBodyEl = $('#kidMissionBody');
    if (kmBodyEl) {
      kmBodyEl.addEventListener('click', (e) => {
        const b = e.target.closest ? e.target.closest('button') : null; if (!b) return;
        const kd = b.dataset;
        if (kd.kmMode) { kmEdit.mode = kd.kmMode === 'repeat' ? 'repeat' : 'date'; syncKmUI(); return; }
        if (kd.kmDay !== undefined) {
          const cur = FD.normDays(kmEdit.days) || [];
          const has = cur.indexOf(kd.kmDay) >= 0;
          if (has && cur.length <= 1) { toast('최소 하루는 골라 주세요'); return; }
          kmEdit.days = has ? cur.filter(x => x !== kd.kmDay) : cur.concat([kd.kmDay]);
          syncKmUI(); return;
        }
        if (kd.kmQuick !== undefined) {
          if (kd.kmQuick === 'all') kmEdit.days = FD.DAY_KEYS.slice();
          else if (kd.kmQuick === 'weekday') kmEdit.days = ['mon', 'tue', 'wed', 'thu', 'fri'];
          else kmEdit.days = ['sat', 'sun'];
          syncKmUI(); return;
        }
        if (kd.kmCancel !== undefined) { closeKidMissionModal(); return; }
        if (kd.kmSave !== undefined) { saveKidMission(); return; }
        if (kd.kmDelEdit !== undefined) {
          const kid = kidById(kmEdit.kidId); const f = kid ? findKidMission(kid, kmEdit.id) : null;
          if (f && deleteKidMission(kid, f)) closeKidMissionModal();
          return;
        }
      });
      kmBodyEl.addEventListener('change', (e) => {
        const t = e.target;
        if (t && t.dataset && t.dataset.kmf === 'date' && t.value) {
          kmEdit.date = t.value;
          if (!kmEdit.id) { kmEdit.days = [kmWeekdayOf(t.value)]; syncKmUI(); }
        }
      });
    }

    // mom edit modal
    $('#momEditClose').addEventListener('click', closeMomEdit);
    $('#momEditModal').addEventListener('click', (e) => { if (e.target.id === 'momEditModal') closeMomEdit(); });
    const meb = $('#momEditBody');
    meb.addEventListener('input', (e) => {
      const desc = $('#momEditDesc'); if (desc) desc.innerHTML = FD.icon('bell', 12) + ' ' + esc(momEditDesc());
      if (e.target && e.target.dataset && e.target.dataset.mf === 'remindBefore') {
        const v = Math.max(0, Math.min(180, parseInt(e.target.value || '0', 10) || 0));
        $$('.mom-quick [data-mom-quick]', meb).forEach(b => b.classList.toggle('on', +b.dataset.momQuick === v));
      }
    });
    meb.addEventListener('change', (e) => {
      const desc = $('#momEditDesc'); if (desc) desc.innerHTML = FD.icon('bell', 12) + ' ' + esc(momEditDesc());
    });
    meb.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const d = b.dataset;
      if (d.momDquick !== undefined) {
        const dinp = meb.querySelector('[data-mf="date"]');
        if (dinp) {
          const nowD = new Date();
          if (d.momDquick === 'today') dinp.value = todayKey(nowD);
          else if (d.momDquick === 'tom') dinp.value = todayKey(FD.addDays(nowD, 1));
          else dinp.value = '';
        }
        $$('.mom-date-quick [data-mom-dquick]', meb).forEach(x => x.classList.toggle('on', x === b && d.momDquick !== 'clear'));
        const desc = $('#momEditDesc'); if (desc) desc.innerHTML = FD.icon('bell', 12) + ' ' + esc(momEditDesc());
        return;
      }
      if (d.momQuick !== undefined) {
        const inp = meb.querySelector('[data-mf="remindBefore"]');
        if (inp) inp.value = d.momQuick;
        $$('.mom-quick [data-mom-quick]', meb).forEach(x => x.classList.toggle('on', x === b));
        const desc = $('#momEditDesc'); if (desc) desc.innerHTML = FD.icon('bell', 12) + ' ' + esc(momEditDesc());
        return;
      }
      if (d.momDay !== undefined) {
        if (d.momDay === 'all') {
          momEdit.days = [0, 1, 2, 3, 4, 5, 6];
        } else {
          const n = +d.momDay;
          const has = momEdit.days.indexOf(n) >= 0;
          if (has && momEdit.days.length <= 1) { toast('최소 하루는 골라 주세요'); return; }
          momEdit.days = has ? momEdit.days.filter(x => x !== n) : momEdit.days.concat([n]).sort((x, y) => x - y);
        }
        refreshMomDayChips();
        return;
      }
      if (d.momEditCancel !== undefined) { closeMomEdit(); return; }
      if (d.momEditSave !== undefined) { saveMomEdit(); return; }
      if (d.momEditDel !== undefined) {
        const id = momEdit.id;
        closeMomEdit();
        if (id) deleteMomItem(id);
        return;
      }
    });

    // board actions (delegation)
    $('#board').addEventListener('click', (e) => {
      const learnBtn = e.target.closest('[data-learn]');
      if (learnBtn) { openLearnModal(learnBtn.dataset.kid, learnBtn.dataset.learn); return; }
      const togBtn = e.target.closest('[data-toggle]');
      if (togBtn) { openToggleModal(togBtn.dataset.kid, togBtn.dataset.toggle); return; }
      const sl = e.target.closest('.dial-slice');
      if (sl) { const col = sl.closest('.kidcol'); if (col) openDialDetail(col.dataset.kid, sl.getAttribute('data-rid')); return; }
      const bookBtn = e.target.closest('[data-book-add]');
      if (bookBtn) { const col = bookBtn.closest('.kidcol'); if (col) addBookReading(col.dataset.kid, bookBtn.dataset.bookAdd, bookBtn); return; }
      const growBtn = e.target.closest('[data-growth-open]');
      if (growBtn) { openGrowth(growBtn.dataset.growthOpen); return; }
      const rewardBtn = e.target.closest('[data-reward-open]');
      if (rewardBtn) { openRewardShop(rewardBtn.dataset.rewardOpen); return; }
      const editBtn = e.target.closest('[data-edit-kid]');
      if (editBtn) { openSettings('kids', editBtn.dataset.editKid); return; }
      const resetBtn = e.target.closest('[data-reset-missions]');
      if (resetBtn) { resetKidMissions(resetBtn.dataset.resetMissions); return; }
      const stepBtn = e.target.closest('.rt-act');
      if (stepBtn) {
        /* V1.5.11 (sw v32): 단일 진행 버튼 — 팝업(.rt-head)으로 번지지 않게 분리 (stopPropagation) */
        e.stopPropagation();
        const colA = stepBtn.closest('.kidcol'), liA = stepBtn.closest('.rt');
        const actA = stepBtn.getAttribute('data-act');
        if (!colA || !liA || !actA) return;
        if (actA === 'done') toggleDone(colA.dataset.kid, liA.dataset.rid, stepBtn);
        else if (actA === 'start') toggleStart(colA.dataset.kid, liA.dataset.rid);
        return;
      }
      const btn = e.target.closest('button[data-act]');
      if (btn) {
        /* V1.5.10 (sw v31): 시작/완료 버튼은 기존 동작만 — 미션 상세 팝업으로 번지지 않게 분리 */
        e.stopPropagation();
        const col = btn.closest('.kidcol'), li = btn.closest('.rt');
        if (!col || !li) return;
        if (btn.dataset.act === 'done') toggleDone(col.dataset.kid, li.dataset.rid, btn);
        else if (btn.dataset.act === 'start') toggleStart(col.dataset.kid, li.dataset.rid);
        else if (btn.dataset.act === 'undo') undoMissionByRid(col.dataset.kid, li.dataset.rid);
        return;
      }
      /* V1.5.10 (sw v31): 시간·제목 영역(.rt-head) 탭 → 미션 상세 팝업 */
      const rtHead = e.target.closest('.rt-head');
      if (rtHead) {
        e.stopPropagation();
        const colH = rtHead.closest('.kidcol'), liH = rtHead.closest('.rt');
        if (colH && liH) openMissionModal(colH.dataset.kid, liH.dataset.rid);
      }
    });
    $('#board').addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const rtHead = e.target.closest ? e.target.closest('.rt-head') : null;
      if (!rtHead) return;
      e.preventDefault();
      const colH = rtHead.closest('.kidcol'), liH = rtHead.closest('.rt');
      if (colH && liH) openMissionModal(colH.dataset.kid, liH.dataset.rid);
    });

    // family panel → settings
    $('#familyPanel').addEventListener('click', (e) => {
      const b = e.target.closest('[data-open-settings]'); if (!b) return;
      openSettings(b.dataset.openSettings);
    });

    // 🎒 하루일정&준비물 표: 인라인 편집 · 완료 체크 · 줄 추가/삭제 · 접기 · [📅 7일 표] 모달 (가로 3컬럼)
    const sup = $('#suppliesPanel');
    const supModalEl = $('#supModal');
    let supPressTimer = null, supPressCell = null, supSuppressClick = 0;
    const supClick = (e) => {
      /* V1.6 (sw v23): 카드에서는 동그라미 없이 글씨(칸) 탭 = 완료 체크 토글 (아이·엄마 모드 공통)
         엄마 모드에서 칸 값 편집은 '길게 누르기' 또는 [7일 표] 모달에서 */
      const chk0 = e.target.closest('[data-sup-chk]');
      if (chk0) { const cell0 = chk0.closest('.sup-cell'); if (cell0) { e.stopPropagation(); toggleSupCheck(cell0.dataset.kid, cell0.dataset.sid, cell0.dataset.day, cell0.dataset.date || ''); } return; }
      const inModal = !!(e.target.closest && e.target.closest('#supModal'));
      const cardCell = (!inModal && e.target.closest) ? e.target.closest('.sup-krow .sup-cell') : null;
      if (cardCell && !cardCell.querySelector('.sup-input')) {
        if (supSuppressClick && Date.now() < supSuppressClick) return;
        const tx = cardCell.querySelector('.sup-txt');
        const hasVal = (tx && tx.textContent.trim() !== '') || !!cardCell.getAttribute('data-linked');
        if (hasVal) { e.stopPropagation(); toggleSupCheck(cardCell.dataset.kid, cardCell.dataset.sid, cardCell.dataset.day, cardCell.dataset.date || ''); return; }
        if (isMomMode()) { e.stopPropagation(); openSupEditor(cardCell, 'cell', cardCell.dataset.kid, cardCell.dataset.sid, cardCell.dataset.day); return; }
        return;
      }
      if (!isMomMode()) return;
      const openBtn = e.target.closest('[data-sup-open-table]');
      if (openBtn) { supModalOpen = true; renderSupplies(); return; }
      const closeBtn = e.target.closest('[data-sup-close-table]');
      if (closeBtn) { supModalOpen = false; renderSupplies(); return; }
      const tog = e.target.closest('[data-sup-toggle]');
      if (tog) { state.ui.suppliesCollapsed = !state.ui.suppliesCollapsed; saveLocal(); renderSupplies(); return; }
      const chk = e.target.closest('[data-sup-chk]');
      if (chk) { const cell = chk.closest('.sup-cell'); if (cell) { e.stopPropagation(); toggleSupCheck(cell.dataset.kid, cell.dataset.sid, cell.dataset.day, cell.dataset.date || ''); } return; }
      const addBtn = e.target.closest('[data-sup-add-kid]');
      if (addBtn) { addSupplyRow(addBtn.dataset.supAddKid); return; }
      const delBtn = e.target.closest('[data-sup-del]');
      if (delBtn) { deleteSupplyRow(delBtn.dataset.kid, delBtn.dataset.supDel); return; }
      const labBtn = e.target.closest('[data-sup-label]');
      if (labBtn) {
        const th = labBtn.closest('.sup-lab');
        if (th && !th.querySelector('.sup-input')) openSupEditor(th, 'label', th.dataset.kid, th.dataset.sid, '');
        return;
      }
      const cell = e.target.closest('.sup-cell');
      if (cell && !cell.querySelector('.sup-input')) openSupEditor(cell, 'cell', cell.dataset.kid, cell.dataset.sid, cell.dataset.day);
    };
    const supKey = (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const cell = e.target.closest('.sup-cell');
      if (!cell || e.target.closest('.sup-input')) return;
      e.preventDefault();
      const inModalK = !!(cell.closest && cell.closest('#supModal'));
      const txK = cell.querySelector('.sup-txt');
      if (!inModalK && ((txK && txK.textContent.trim() !== '') || cell.getAttribute('data-linked'))) { toggleSupCheck(cell.dataset.kid, cell.dataset.sid, cell.dataset.day, cell.dataset.date || ''); return; }
      if (!inModalK && !isMomMode()) return;
      openSupEditor(cell, 'cell', cell.dataset.kid, cell.dataset.sid, cell.dataset.day);
    };
    sup.addEventListener('click', supClick);
    sup.addEventListener('keydown', supKey);
    /* V1.6 (sw v23): 엄마 모드 — 카드 칸을 길게(0.55초) 누르면 인라인 편집 (짧은 탭은 체크 토글) */
    const supCancelPress = () => { if (supPressTimer) { clearTimeout(supPressTimer); supPressTimer = null; } supPressCell = null; };
    const supStartPress = (target) => {
      if (!isMomMode() || !target || !target.closest) return;
      if (target.closest('#supModal')) return;
      const cell = target.closest('.sup-krow .sup-cell');
      if (!cell || cell.querySelector('.sup-input')) return;
      supPressCell = cell;
      supPressTimer = setTimeout(() => {
        supPressTimer = null;
        if (supPressCell === cell && isMomMode()) {
          supSuppressClick = Date.now() + 600;
          openSupEditor(cell, 'cell', cell.dataset.kid, cell.dataset.sid, cell.dataset.day);
        }
      }, 550);
    };
    sup.addEventListener('mousedown', (e) => supStartPress(e.target));
    sup.addEventListener('mouseup', supCancelPress);
    sup.addEventListener('mouseleave', supCancelPress);
    sup.addEventListener('touchstart', (e) => supStartPress(e.target), { passive: true });
    sup.addEventListener('touchend', supCancelPress);
    sup.addEventListener('touchmove', supCancelPress, { passive: true });
    sup.addEventListener('touchcancel', supCancelPress);
    if (supModalEl) {
      supModalEl.addEventListener('click', (e) => { if (e.target === supModalEl) { supModalOpen = false; renderSupplies(); return; } supClick(e); });
      supModalEl.addEventListener('keydown', supKey);
    }
    // 가로↔세로 전환 시 3컬럼/요약 구조 다시 그리기
    const onOrient = () => { const wide = supLandscape(); if (wide !== supWideLast) { supWideLast = wide; renderSupplies(); renderMomPanel(); } };
    window.addEventListener('resize', onOrient);
    window.addEventListener('orientationchange', () => setTimeout(onOrient, 120));

    // settings modal
    $('#settingsClose').addEventListener('click', closeSettings);
    $('#settingsModal').addEventListener('click', (e) => { if (e.target.id === 'settingsModal') closeSettings(); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (supModalOpen) { supModalOpen = false; renderSupplies(); return; }
        const wmEsc = $('#weekModal'); if (wmEsc && !wmEsc.hidden) { closeWeekModal(); return; }
        const mcmEsc = $('#momChecklistModal'); if (mcmEsc && !mcmEsc.hidden) { closeMomChecklistModal(); return; }
        const lm = $('#learnModal'); if (lm && !lm.hidden) { closeLearnModal(); return; }
        const dm = $('#dadModal'); if (dm && !dm.hidden) { closeDadModal(); return; }
        const cm = $('#cheerModal'); if (cm && !cm.hidden) { closeCheerModal(); return; }
        const lpop = $('#layoutPop'); if (lpop && !lpop.hidden) { setLayoutPop(false); return; }
        const dpe = $('#dialPop'); if (dpe && !dpe.hidden) { closeDialDetail(); return; }
        const mmEsc = $('#missionModal'); if (mmEsc && !mmEsc.hidden) { closeMissionModal(); return; }
        if (!$('#momEditModal').hidden) { closeMomEdit(); return; }
        const dlmEsc = $('#dadChecklistModal'); if (dlmEsc && !dlmEsc.hidden) { closeDadChecklistModal(); return; }
        const fcmEsc = $('#familyCalendarModal'); if (fcmEsc && !fcmEsc.hidden) { closeFamilyCalendar(); return; }
        if (!$('#settingsModal').hidden) closeSettings();
        if (!$('#importSheet').hidden) { $('#importSheet').hidden = true; clearHash(); }
      }
    });
    $('#settingsTabs').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-stab]'); if (!b) return;
      settingsUI.tab = b.dataset.stab;
      qrVisible = false;
      renderSettingsTab();
    });

    const body = $('#settingsBody');
    body.addEventListener('input', (e) => {
      const t = e.target;
      if (t.type === 'checkbox') return; // handled on change
      if (t.dataset && t.dataset.tempDate !== undefined) { settingsUI.tempDate = t.value || todayKey(); return; }
      if (handleSettingValue(t)) { saveLocal(); debouncedSoftRefresh(); }
    });
    body.addEventListener('change', async (e) => {
      const t = e.target;
      if (t.id === 'importFileInput') {
        const f = t.files && t.files[0];
        if (f) { const txt = await f.text(); await applyIncomingText(txt, true); }
        t.value = '';
        return;
      }
      if (t.dataset && t.dataset.tempDate !== undefined) { settingsUI.tempDate = t.value || todayKey(); renderSettingsTab(true); return; }
      if (t.dataset && t.dataset.dadf === 'text') {
        if (!handleSettingValue(t)) return;
        state.family.dadSchedule = (state.family.dadSchedule || []).filter(x => String(x.text || '').trim());
        state.family.dadScheduleU = Date.now();
        touch(); renderDadPanel(); renderSettingsTab(true);
        return;
      }
      if (!handleSettingValue(t)) return;
      touch();
      softRefresh();
      if (t.tagName === 'SELECT' || t.type === 'checkbox' || t.type === 'date') renderSettingsTab(true);
    });

    body.addEventListener('click', async (e) => {
      const btn = e.target.closest('button'); if (!btn) return;
      const d = btn.dataset;
      const kidId = d.kid || settingsUI.kidId;

      if (d.rewardApprove !== undefined || d.rewardReject !== undefined || d.rewardBonus !== undefined || d.rewardAdd !== undefined || d.rewardRemove !== undefined) { rewardAdmin(kidById(kidId), d.rewardApprove !== undefined ? 'approve' : d.rewardReject !== undefined ? 'reject' : d.rewardBonus !== undefined ? 'bonus' : d.rewardAdd !== undefined ? 'add' : 'remove', d.rewardRemove); return; }
      if (d.pinKey !== undefined) { handlePinKey(d.pinKey); return; }
      if (d.pinHelp !== undefined) { pinUI.help = !pinUI.help; renderSettingsTab(true); return; }
      if (d.pinSet !== undefined) {
        const p1 = ($('#pinNew') || {}).value || ''; const p2 = ($('#pinNew2') || {}).value || '';
        if (!/^\d{4}$/.test(p1)) { toast('PIN은 숫자 4자리로 정해 주세요'); return; }
        if (p1 !== p2) { toast('두 번 입력한 PIN이 서로 달라요'); return; }
        savePin(FD.makePinRecord(p1));
        pinUI.unlocked = true; pinUI.newPin = false;
        renderSettingsTab(true); toast('🔒 PIN 잠금을 설정했어요');
        return;
      }
      if (d.pinRemove !== undefined) {
        if (!window.confirm('PIN 잠금을 해제할까요?')) return;
        savePin(null); pinUI.newPin = false; renderSettingsTab(true); toast('🔓 PIN 잠금을 해제했어요'); return;
      }
      if (d.pinChange !== undefined) { pinUI.newPin = true; renderSettingsTab(true); return; }
      if (d.pinChangeCancel !== undefined) { pinUI.newPin = false; renderSettingsTab(true); return; }
      if (d.regenCode !== undefined) { lockUI.newRoom = FD.newRoomCode(); renderSettingsTab(true); return; }
      if (d.regenCopy !== undefined) { const okc = await copyText(lockUI.newRoom); toast(okc ? '📋 새 연결 코드를 복사했어요' : '새 코드: ' + lockUI.newRoom); return; }
      if (d.regenConnect !== undefined) {
        const code = lockUI.newRoom; if (!code) return;
        if (!window.confirm('이 기기를 새 연결 코드로 연결할까요? 폰·아이패드도 새 코드로 다시 연결해야 해요.')) return;
        lockUI.newRoom = '';
        const okc = syncConnectRoom(code);
        if (okc) { toast('🔑 새 연결 코드로 연결했어요! 다른 기기도 새 코드로 연결해 주세요'); renderSettingsTab(true); }
        return;
      }
      if (d.regenCancel !== undefined) { lockUI.newRoom = ''; renderSettingsTab(true); return; }

      if (d.selKid) { settingsUI.kidId = d.selKid; qrVisible = false; renderSettingsTab(); return; }
      if (d.addKid !== undefined) { addKid(); return; }
      if (d.setColor) { const k = kidById(d.kid); if (k) { k.color = d.setColor; k.u = Date.now(); touch(); softRefresh(); renderSettingsTab(true); } return; }
      if (d.resetPoints) { const k = kidById(d.resetPoints); if (k) { k.points = 0; k.pointsU = Date.now(); k.u = Date.now(); touch(); softRefresh(); renderSettingsTab(true); } return; }
      if (d.actLabelReset) { const k = kidById(d.actLabelReset); if (k) { k.actLabels = {}; k.actLabelsU = Date.now(); k.u = Date.now(); touch(); softRefresh(); renderSettingsTab(true); toast('활동 버튼 이름을 기본값으로 돌렸어요'); } return; }
      if (d.setDay) { settingsUI.dayKey = d.setDay; renderSettingsTab(true); return; }
      if (d.rslotSave !== undefined) {
        settingsUI.rSaveKey = settingsUI.rSaveKey === d.rslotSave ? '' : d.rslotSave;
        renderSettingsTab(true);
        if (settingsUI.rSaveKey) toast('저장할 번호 [1] [2] [3] 중 하나를 누르세요');
        return;
      }
      if (d.rslot) {
        const sec = d.rslotSec || 'morning'; const dayK = d.rslotDay || '';
        const rkey = d.rslotKid + '|' + rslotSecKey(sec, dayK);
        const n = parseInt(d.rslot, 10) || 1;
        if (settingsUI.rSaveKey === rkey) { settingsUI.rSaveKey = ''; saveRoutineSlot(d.rslotKid, sec, dayK, n); }
        else applyRoutineSlot(d.rslotKid, sec, dayK, n);
        return;
      }
      if (d.rpQuick !== undefined || d.rpDay !== undefined) {
        const k = kidById(d.rpKid); if (!k || !k.plan) return;
        const sec = d.rpSec || 'day';
        const bucket = d.rpBucket || settingsUI.dayKey;
        const list = routineListOf(k, sec, sec === 'day' ? bucket : '');
        const it = list ? list.find(x => x.id === d.rpId) : null; if (!it) return;
        const cur = routineEffectiveDays(it, sec, sec === 'day' ? bucket : '');
        let next;
        if (d.rpQuick !== undefined) {
          if (d.rpQuick === 'all') next = FD.DAY_KEYS.slice();
          else if (d.rpQuick === 'weekday') next = ['mon', 'tue', 'wed', 'thu', 'fri'];
          else next = ['sat', 'sun'];
        } else {
          const has = cur.indexOf(d.rpDay) >= 0;
          if (has && cur.length <= 1) { toast('최소 하루는 골라 주세요'); return; }
          next = has ? cur.filter(x => x !== d.rpDay) : cur.concat([d.rpDay]);
        }
        FD.setItemDays(it, next);
        if (sec === 'day') dedupeDayCopies(k, it.id, bucket, Date.now());
        it.u = Date.now(); k.u = it.u;
        touch(); softRefresh(); renderSettingsTab(true);
        const lbl = FD.normDays(it.days) ? FD.daysLabel(it.days) : (sec === 'day' ? FD.DAY_KO[bucket] : '매일');
        toast('🗓️ ' + it.title + ' · ' + lbl);
        return;
      }
      if (d.exClear) {
        const k = kidById(d.kid); if (!k) return;
        const dk2 = d.day || settingsUI.dayKey;
        if (k.plan.exceptions[dk2]) {
          k.plan.exceptions[dk2][d.exClear] = { cleared: true, u: Date.now() };
        }
        touch(); softRefresh(); renderSettingsTab(true); toast('이 요일 예외를 지웠어요'); return;
      }
      if (d.setMode) {
        if (FD.MODES.indexOf(d.setMode) < 0) return;
        state.settings.scheduleMode = d.setMode;
        state.settingsU.scheduleMode = Date.now();
        ensureDayMode(new Date(), true);
        touch(); softRefresh(); renderSettingsTab(true);
        toast('🗓️ ' + (d.setMode === 'auto' ? '자동 모드' : FD.MODE_KO[d.setMode]) + '로 바꿨어요');
        return;
      }
      if (d.addVac !== undefined) {
        const rs = Array.isArray(state.family.vacationRanges) ? state.family.vacationRanges : (state.family.vacationRanges = []);
        if (rs.length >= 10) { toast('방학 기간은 최대 10개까지예요'); return; }
        const n0 = new Date();
        rs.push({ id: uid('vr'), start: todayKey(n0), end: todayKey(FD.addDays(n0, 14)), label: '방학' });
        state.family.vacationRangesU = Date.now(); state.family.u = Date.now();
        touch(); softRefresh(); renderSettingsTab(true); toast('방학 기간을 추가했어요. 시작일·종료일을 정해 주세요'); return;
      }
      if (d.delVac) {
        state.family.vacationRanges = (state.family.vacationRanges || []).filter(x => x.id !== d.delVac);
        state.family.vacationRangesU = Date.now(); state.family.u = Date.now();
        touch(); softRefresh(); renderSettingsTab(true); toast('방학 기간을 지웠어요'); return;
      }
      if (d.addHol !== undefined) {
        const hs = Array.isArray(state.family.holidays) ? state.family.holidays : (state.family.holidays = []);
        if (hs.length >= 40) { toast('공휴일은 최대 40개까지예요'); return; }
        hs.push({ id: uid('hol'), date: todayKey(FD.addDays(new Date(), 1)), label: '공휴일' });
        state.family.holidaysU = Date.now(); state.family.u = Date.now();
        touch(); softRefresh(); renderSettingsTab(true); toast('공휴일 · 휴교일을 추가했어요. 날짜와 이름을 정해 주세요'); return;
      }
      if (d.delHol) {
        state.family.holidays = (state.family.holidays || []).filter(x => x.id !== d.delHol);
        state.family.holidaysU = Date.now(); state.family.u = Date.now();
        touch(); softRefresh(); renderSettingsTab(true); toast('공휴일을 지웠어요'); return;
      }
      if (d.exToggle) { toggleExDay(d.kid, d.exToggle, d.exday); return; }
      if (d.exSetday) { settingsUI.exDay = d.exSetday; renderSettingsTab(true); return; }
      if (d.dadDel) {
        const arr = (state.family.dadSchedule || []).filter(x => x.id !== d.dadDel);
        saveDadTab(arr); toast('아빠 일정을 삭제했어요'); return;
      }
      if (d.dadTabAdd !== undefined) {
        const inp = $('#dadTabInput');
        if (inp && addDadTabText(inp.value)) inp.value = '';
        return;
      }
      if (d.dadTabPreset !== undefined) { addDadTabText(d.dadTabPreset); return; }
      if (d.addRoutine !== undefined) {
        const k = kidById(kidId); if (!k) return;
        const sec = d.addRoutine || 'day';
        if (sec === 'temp') {
          const date = d.date || settingsUI.tempDate || todayKey();
          const nt = { id: uid('t'), date: date, time: '09:00', title: '임시 일정', min: 10, category: '생활', linkedSupplyId: '', u: Date.now() };
          if ((k.tempItems || []).some(x => x.date === date && x.time === nt.time && x.title === nt.title)) { toast('같은 임시 일정이 이미 있어요'); return; }
          k.tempItems = k.tempItems || []; k.tempItems.push(nt);
        } else {
          let list;
          const day = d.day || settingsUI.dayKey;
          if (sec === 'morning' || sec === 'evening' || sec === 'vacation') list = k.plan[sec];
          else list = k.plan.days[day];
          if (!list) return;
          const nt = FD.newSourceItem({ id: uid('r'), time: '09:00', title: '새 루틴', min: 10, category: '생활' });
          if (list.some(x => x.time === nt.time && x.title === nt.title)) { toast('같은 시간에 같은 루틴이 이미 있어요 (중복 등록 방지)'); return; }
          list.push(nt);
        }
        k.u = Date.now();
        touch(); softRefresh(); renderSettingsTab(true); return;
      }
      if (d.delRoutine) {
        const k = kidById(d.kid); if (!k) return;
        const sec = d.sec || '';
        const id = d.delRoutine;
        if (sec === 'temp') {
          k.tempItems = (k.tempItems || []).filter(x => x.id !== id);
          state.tombstones['temp:' + id] = Date.now();
        } else if (sec === 'day') {
          const dk2 = d.day || settingsUI.dayKey;
          k.plan.days[dk2] = (k.plan.days[dk2] || []).filter(x => x.id !== id);
          state.tombstones['routine:day:' + dk2 + ':' + id] = Date.now();
          dedupeDayCopies(k, id, dk2, Date.now());
        } else if (sec === 'morning' || sec === 'evening' || sec === 'vacation') {
          k.plan[sec] = (k.plan[sec] || []).filter(x => x.id !== id);
          state.tombstones['routine:' + sec + ':-:' + id] = Date.now();
        }
        if (state.running[k.id] && state.running[k.id].rid === id) delete state.running[k.id];
        k.u = Date.now();
        touch(); softRefresh(); renderSettingsTab(true); return;
      }
      if (d.addSched !== undefined) {
        const k = kidById(kidId); if (!k) return;
        k.schedule.push({ id: uid('s'), time: '09:00', text: '', u: Date.now() });
        k.u = Date.now();
        touch(); softRefresh(); renderSettingsTab(true); return;
      }
      if (d.delSched) {
        const k = kidById(d.kid); if (!k) return;
        k.schedule = k.schedule.filter(x => x.id !== d.delSched);
        state.tombstones['sched:' + d.delSched] = Date.now();
        k.u = Date.now();
        touch(); softRefresh(); renderSettingsTab(true); return;
      }
      if (d.addSrow !== undefined) { addSupplyRow(kidId); return; }
      if (d.delSrow) { deleteSupplyRow(d.kid, d.delSrow); return; }
      if (d.addMom !== undefined) {
        state.momItems.push({ id: uid('m'), time: '09:00', title: '새 일정', category: '일정', remindBefore: 10, repeatDays: 'all', done: false, doneOn: null, note: '', u: Date.now() });
        touch(); softRefresh(); renderSettingsTab(true); return;
      }
      if (d.delMom) {
        state.momItems = state.momItems.filter(x => x.id !== d.delMom);
        state.tombstones['mom:' + d.delMom] = Date.now();
        touch(); softRefresh(); renderSettingsTab(true); return;
      }
      if (d.delKid) {
        if (state.kids.length <= 1) return;
        const k = kidById(d.delKid); if (!k) return;
        if (!window.confirm('"' + k.name + '"을(를) 삭제할까요? 이 아이의 루틴과 포인트가 함께 지워져요.')) return;
        state.kids = state.kids.filter(x => x.id !== d.delKid);
        state.tombstones['kid:' + d.delKid] = Date.now();
        delete state.running[d.delKid];
        if (state.supplies) delete state.supplies[d.delKid];
        if (state.ui.activeTab === d.delKid) state.ui.activeTab = state.kids[0].id;
        settingsUI.kidId = state.kids[0].id;
        touch(); renderAll(); renderSettingsTab(); return;
      }
      if (d.addDday !== undefined) {
        state.family.ddays.push({ id: uid('d'), emoji: '📌', label: '새 기념일', date: '', u: Date.now() });
        state.family.u = Date.now();
        touch(); softRefresh(); renderSettingsTab(true); return;
      }
      if (d.delDday) {
        state.family.ddays = state.family.ddays.filter(x => x.id !== d.delDday);
        state.tombstones['dday:' + d.delDday] = Date.now();
        state.family.u = Date.now();
        touch(); softRefresh(); renderSettingsTab(true); return;
      }
      if (d.resetToday !== undefined) {
        if (!window.confirm('오늘의 완료 표시를 모두 지울까요? (⭐ 포인트는 그대로 남아요)')) return;
        resetTodayDone();
        renderSettingsTab(true); toast('오늘 완료 표시를 지웠어요'); return;
      }
      if (d.resetAll !== undefined) {
        if (!window.confirm('모든 내용을 샘플(기본) 데이터로 되돌릴까요? 지금 적은 내용은 사라져요.')) return;
        const dev = state.meta.deviceId;
        state = normalizeState(makeDefaultState()); state.meta.deviceId = dev; state.meta.updatedAt = Date.now();
        timeupSet.clear(); saveLocal(); syncSchedulePush(); renderAll(); renderSettingsTab(); toast('샘플 데이터로 되돌렸어요'); return;
      }
      if (d.shareCopy !== undefined) {
        const code = await encodeShare();
        qrText = code; qrVisible = false;
        const out = $('#shareCodeOut'); if (out) out.value = code;
        const ok = await copyText(code);
        toast(ok ? '📋 공유 코드를 복사했어요! 다른 기기 「동기화」에 붙여넣어 주세요' : '공유 코드를 만들었어요. 아래 칸의 코드를 복사해 주세요');
        return;
      }
      if (d.shareLink !== undefined) {
        const code = await encodeShare();
        qrText = code;
        const link = location.href.split('#')[0] + '#s=' + code;
        const out = $('#shareCodeOut'); if (out) out.value = link;
        const ok = await copyText(link);
        toast(ok ? '🔗 링크를 복사했어요! 다른 기기에서 열면 설정을 불러올 수 있어요' : '링크를 만들었어요(아래 칸)');
        return;
      }
      if (d.shareQr !== undefined) {
        const code = await encodeShare();
        qrText = code;
        const out = $('#shareCodeOut'); if (out) out.value = code;
        qrVisible = !qrVisible;
        const box = $('#qrBox');
        if (qrVisible) drawQR(location.href.split('#')[0] + '#s=' + code);
        else if (box) box.hidden = true;
        return;
      }
      if (d.shareFile !== undefined) { downloadJSON(); return; }
      if (d.importCode !== undefined) {
        const inp = $('#shareCodeIn');
        await applyIncomingText(inp ? inp.value : '', true);
        return;
      }
      if (d.importFile !== undefined) { const f = $('#importFileInput'); if (f) f.click(); return; }
      if (d.syncConnect !== undefined) {
        const el = $('#syncRoomInput');
        const ok = syncConnectRoom(el ? el.value : '');
        if (ok) toast('☁️ 실시간 동기화를 연결했어요!');
        return;
      }
      if (d.syncDisconnect !== undefined) { syncDisconnect(); return; }
      if (d.syncNow !== undefined) { await syncNow(); return; }
      if (d.syncCopyLink !== undefined) { await syncCopyLink(); return; }
      if (d.nightToggle !== undefined) {
        if (isNightNow()) { state.ui.nightOverride = 'off'; nightPeekUntil = 0; }
        else state.ui.nightOverride = 'on';
        saveLocal(); updateNight(new Date()); renderSettingsTab(true); return;
      }
      if (d.wakeRetry !== undefined) { acquireWakeLock(true); return; }
    });

    // import sheet
    $('#importCancel').addEventListener('click', () => { $('#importSheet').hidden = true; clearHash(); pendingHashCode = ''; });
    $('#importApply').addEventListener('click', async () => {
      const ok = await applyIncomingText(pendingHashCode, false);
      $('#importSheet').hidden = true; clearHash(); pendingHashCode = '';
      if (ok) toast('설정을 불러왔어요! 이제 이 기기에서 써요');
    });

    // 설정 > 방 코드 입력칸에서 Enter → 연결
    body.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target && e.target.id === 'syncRoomInput') { e.preventDefault(); syncConnectRoom(e.target.value); }
      if (e.key === 'Enter' && e.target && e.target.id === 'dadTabInput') { e.preventDefault(); if (addDadTabText(e.target.value)) e.target.value = ''; }
    });

    // 입력칸 편집을 마치면 보류해 둔 원격 변경을 반영
    document.addEventListener('focusout', () => { setTimeout(syncFlushPending, 60); });
    window.addEventListener('online', () => { if (sync.room) syncPull(false); });

    // wake lock re-acquire + 탭으로 돌아오면 즉시 동기화 확인
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') { acquireWakeLock(); tick(true); if (sync.room) syncPull(false); }
    });
    window.addEventListener('pointerdown', () => {
      unlockMediaOnce();
      ensureAudio();
      if (wakeStatus !== 'on') acquireWakeLock();
    }, true);

    // other tabs on the same device keep in sync
    window.addEventListener('storage', (e) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try { state = normalizeState(JSON.parse(e.newValue)); renderAll(); } catch (err) {}
      }
    });
  }

  function updateSoundBtn() {
    const b = $('#btnSound'); if (!b) return;
    const on = !!state.settings.sound;
    b.innerHTML = '<span class="tb-ico">' + FD.icon(on ? 'soundOn' : 'soundOff', 15) + '</span><span class="tb-txt">' + (on ? '소리' : '소리 꺼짐') + '</span>';
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.setAttribute('aria-label', on ? '소리 끄기' : '소리 켜기');
    b.title = on ? '소리 끄기' : '소리 켜기';
    b.classList.toggle('off', !on);
  }

  /* ---------------- init ---------------- */
  /* V1.5.7 (sw v28): 아이가 버튼·글자를 길게 눌러도 복사/정의 메뉴가 뜨지 않게 (입력칸은 예외) */
  function guardNoCallout() {
    const isField = (t) => {
      if (!t || !t.tagName) return false;
      const n = t.tagName;
      return n === 'INPUT' || n === 'TEXTAREA' || n === 'SELECT' || t.isContentEditable === true;
    };
    document.addEventListener('contextmenu', (e) => { if (!isField(e.target)) e.preventDefault(); }, false);
    document.addEventListener('selectstart', (e) => { if (!isField(e.target)) e.preventDefault(); }, false);
  }
  function init() {
    guardNoCallout();
    loadPin();
    loadState();
    loadLayoutSections();
    loadViewMode();
    weather = loadWeatherCache();
    preloadVoiceClips();
    FD.mountIcons(document);
    bindEvents();
    updateFullBtn();
    renderWeather();
    renderAll();
    acquireWakeLock();
    checkHashImport();
    syncInit();
    setInterval(tick, 1000);
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
