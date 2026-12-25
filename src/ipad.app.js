/* ============================================================
   우리집 가족 대시보드 · iPad 3 (iOS 9.3.2) 호환판
   - ES5 전용: var / function(){ } / XMLHttpRequest / Audio
   - CSS 변수·그리드 없음, 시스템 폰트, localStorage 키는 최신판과 동일(fd_state_v1)
   - 개인정보 하드코딩 없음 (기본 샘플은 범용 문구)
   ============================================================ */
(function () {
  'use strict';

  /* ---------------- helpers ---------------- */
  var STORAGE_KEY = 'fd_state_v1';
  var WEATHER_KEY = 'fd_weather_v1';
  var DEVICE_KEY = 'fd_device_v1';
  var MOM_ALERT_KEY = 'fd_mom_alerts_v1';
  var MOM_GRACE_MIN = 10;
  var MOM_SNOOZE_MIN = 5;
  var APP_VERSION = '1.5.16 (iPad · iOS 9)';
  var FD = window.FDV14;
  var PIN_KEY = 'fd_pin_v1';
  var VIEW_KEY = 'fd_view_mode_v1';   /* 기기별 보기 모드(둘 다='all' | 아이 id) — Firebase·백업에 올리지 않음 */

  function id(x) { return document.getElementById(x); }
  function qs(sel, root) { return (root || document).querySelector(sel); }
  function qsa(sel, root) { return (root || document).querySelectorAll(sel); }
  function attr(el, name) { return el ? el.getAttribute(name) : null; }
  function hasAttr(el, name) { return !!(el && el.getAttribute(name) !== null); }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      if (c === '&') return '&amp;';
      if (c === '<') return '&lt;';
      if (c === '>') return '&gt;';
      if (c === '"') return '&quot;';
      return '&#39;';
    });
  }
  function uid(p) { return p + Math.random().toString(36).slice(2, 8); }
  function pad2(n) { n = Number(n) || 0; return n < 10 ? '0' + n : String(n); }
  function trimStr(s) { return String(s == null ? '' : s).replace(/^\s+|\s+$/g, ''); }
  function toMin(t) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(t || ''));
    if (!m) return 0;
    return Math.min(23, parseInt(m[1], 10)) * 60 + Math.min(59, parseInt(m[2], 10));
  }
  function normTime(t) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(trimStr(t));
    if (!m) return '09:00';
    return pad2(Math.min(23, parseInt(m[1], 10))) + ':' + pad2(Math.min(59, parseInt(m[2], 10)));
  }
  function todayKey(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function fmtDate(d) {
    var w = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
    return d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + w + '요일';
  }
  function fmtDateShort(d) {
    var w = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + w + '요일';
  }
  /* V1.5: 12시간제 시계 (예: 3:29 + 오전/오후 배지 + 초) */
  function fmtTime12(d) {
    var h = d.getHours(), h12 = (h % 12) || 12;
    return h12 + ':' + pad2(d.getMinutes());
  }
  function periodOf(d) { return d.getHours() < 12 ? '오전' : '오후'; }
  function ddayInfo(dateStr) {
    if (!dateStr) return { txt: '', cls: '' };
    var t = new Date(dateStr + 'T00:00:00');
    if (isNaN(t.getTime())) return { txt: '', cls: '' };
    var now = new Date();
    var t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var diff = Math.round((t.getTime() - t0.getTime()) / 86400000);
    if (diff === 0) return { txt: 'D-DAY', cls: 'today' };
    if (diff > 0) return { txt: 'D-' + diff, cls: '' };
    return { txt: 'D+' + (-diff), cls: 'past' };
  }
  function josa(name) {
    var s = trimStr(name);
    if (!s) return '야';
    var c = s.charCodeAt(s.length - 1);
    if (c < 0xAC00 || c > 0xD7A3) return '야';
    return ((c - 0xAC00) % 28) ? '아' : '야';
  }
  function voc(kid) {
    var n = trimStr(kid.call || kid.name || '얘');
    return n + josa(n);
  }
  /* 앞머리 이모지(🔔·⏰·👩 등)를 투아이 아이콘으로 바꿔 HTML 로 — 문구 문자열은 그대로 두고 렌더링만 */
  function iconLeadHTML(txt) {
    var s = String(txt == null ? '' : txt);
    if (!s) return '';
    var cp = s.charAt(0);
    if (cp >= '\uD800' && cp <= '\uDBFF' && s.length > 1) cp += s.charAt(1);
    var ic = FD.iconFromEmoji(cp, 13);
    if (ic.indexOf('<svg') === 0) {
      var rest = s.slice(cp.length);
      if (/^\uFE0F/.test(rest)) rest = rest.slice(1);
      return ic + ' ' + esc(rest.replace(/^\s+/, ''));
    }
    return esc(s);
  }
  function extend(target, src) {
    if (src) { for (var k in src) { if (Object.prototype.hasOwnProperty.call(src, k)) target[k] = src[k]; } }
    return target;
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function findById(arr, k) {
    if (!arr) return null;
    for (var i = 0; i < arr.length; i++) { if (arr[i].id === k) return arr[i]; }
    return null;
  }
  function indexById(arr, k) {
    if (!arr) return -1;
    for (var i = 0; i < arr.length; i++) { if (arr[i].id === k) return i; }
    return -1;
  }
  function hasClass(el, c) { return (' ' + (el.getAttribute('class') || '') + ' ').indexOf(' ' + c + ' ') >= 0; }
  function addClass(el, c) { if (el && !hasClass(el, c)) { el.setAttribute('class', trimStr((el.getAttribute('class') || '') + ' ' + c)); } }
  function removeClass(el, c) {
    if (!el) return;
    var s = (' ' + (el.getAttribute('class') || '') + ' ').replace(' ' + c + ' ', ' ');
    el.setAttribute('class', trimStr(s));
  }
  function toggleClass(el, c, on) { if (on) addClass(el, c); else removeClass(el, c); }
  function matchesSel(el, sel) {
    var fn = el.matches || el.webkitMatchesSelector || el.msMatchesSelector;
    if (!fn) return false;
    try { return fn.call(el, sel); } catch (e) { return false; }
  }
  function closestEl(el, sel) {
    if (el && el.nodeType === 3) el = el.parentNode;
    while (el && el.nodeType === 1) {
      if (matchesSel(el, sel)) return el;
      el = el.parentNode;
    }
    return null;
  }
  function hexToRgba(hex, a) {
    var h = String(hex || '#F6DA7F').replace('#', '');
    var n = parseInt(h, 16) || 0;
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  function fmtClockMs(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000));
    var mm = Math.floor(s / 60), ss = s % 60;
    if (mm >= 60) { var h = Math.floor(mm / 60); return h + ':' + pad2(mm % 60) + ':' + pad2(ss); }
    return pad2(mm) + ':' + pad2(ss);
  }

  /* 게임 미션 톤 1단어 음성 멘트 (짧게 · 직전과 겹치지 않게 랜덤 순환) */
  var START_LINES = ['레츠고!', '스타트!', '출발!', '고!'];
  var START_LINE_KEY = 'fd_start_line_v1';
  var lastStartLineIdx = -1;
  try {
    var stv = parseInt(localStorage.getItem(START_LINE_KEY), 10);
    if (stv >= 0 && stv < START_LINES.length) lastStartLineIdx = stv;
  } catch (e0) {}
  function pickIdx(len, last) {
    if (len <= 1) return 0;
    var pool = [];
    for (var i = 0; i < len; i++) { if (i !== last) pool.push(i); }
    return pool[Math.floor(Math.random() * pool.length)];
  }
  function nextStartLine() {
    var idx = pickIdx(START_LINES.length, lastStartLineIdx);
    lastStartLineIdx = idx;
    try { localStorage.setItem(START_LINE_KEY, String(idx)); } catch (e1) {}
    return START_LINES[idx];
  }
  function resumeLine() { return '다시 출발!'; }
  var TIMER_END_LINES = ['타임업!', '끝!'];
  /* V1.5.11 (sw v32): 5분 경과 응원 '힘내!' · 3분 남음 독촉 '허리업!' · 1분 남음 마지막 스퍼트 '스퍼트!' */
  var CHEER5_LINES = ['힘내!'];
  var HURRY3_LINES = ['허리업!'];
  var SPRINT1_LINES = ['스퍼트!'];
  var DONE_NEXT_LINES = ['클리어!', '굿!', '최고!'];
  var DONE_ALL_LINES = ['퍼펙트!', '올클리어!'];
  var lastCheer5Idx = -1, lastHurry3Idx = -1, lastSprint1Idx = -1, lastDoneNextIdx = -1, lastDoneAllIdx = -1, lastEndIdx = -1;

  /* ---------------- constants ---------------- */
  var KID_COLORS = {
    butter: { main: '#F6DA7F', deep: '#8A6A1F' },
    peach: { main: '#F2B8A6', deep: '#9C4F38' },
    mint: { main: '#AED5C4', deep: '#2F654F' },
    lilac: { main: '#C5B9E4', deep: '#5B4B99' }
  };
  var KID_COLOR_KEYS = ['butter', 'peach', 'mint', 'lilac'];
  var AVATARS = ['🐰', '🐻', '🦊', '🐱', '🐼', '🐥', '🦁', '🐨'];
  var SLICE_PALETTE = ['#C5B9E4', '#F2B8A6', '#AED5C4', '#F6DA7F', '#A6BBDD', '#E7DCC6'];
  var MOM_CATEGORIES = ['등원', '하원', '일정', '살림'];
  var MOM_CAT_COLORS = { '등원': '#F6DA7F', '하원': '#F4B79F', '일정': '#C9BCEB', '살림': '#A9D6BC' };
  var MOM_DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];
  /* V1.5.16 (sw v37): 기본 엄마 일정 = 없음(빈 배열). 예전 샘플 4개는 repeatDays:'all' 이라 매일 4개가 자동으로 보였고,
     삭제해도 새 기기·예전 저장분마다 다시 생겼어요. */
  var MOM_DEFAULT_ITEMS = [];
  var RSLOT_SECS = ['morning', 'evening', 'vacation'];

  /* ---------------- 🎒 하루일정&준비물 (월~일 7일 · V1.4) ---------------- */
  var SUPPLY_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  var SUPPLY_DAY_KO = { mon: '월', tue: '화', wed: '수', thu: '목', fri: '금', sat: '토', sun: '일' };
  var SUPPLY_LABELS = ['복장', '준비물', '행사·메모'];
  var SUPPLY_MAX_ROWS = 8;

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
    var out = [];
    for (var i = 0; i < SUPPLY_LABELS.length; i++) out.push({ id: uid('sp'), label: SUPPLY_LABELS[i], mon: '', tue: '', wed: '', thu: '', fri: '', sat: '', sun: '', u: 0, du: {} });
    return out;
  }
  function normSupplyRow(r) {
    r = r || {};
    var o = { id: r.id || uid('sp'), label: String(r.label == null ? '' : r.label).trim().slice(0, 12) || '메모' };
    for (var i = 0; i < SUPPLY_DAYS.length; i++) { var d = SUPPLY_DAYS[i]; o[d] = String(r[d] == null ? '' : r[d]).trim().slice(0, 80); }
    o.u = parseInt(r.u, 10) || 0;
    o.du = (r.du && typeof r.du === 'object') ? r.du : {};
    o.labelU = parseInt(r.labelU, 10) || 0;
    return o;
  }
  /* V1.6 (sw v24): 부모 설정 '복장 & 준비물' 7일 표의 두 핵심 줄(복장·준비물) 보장 · 다른 줄은 그대로 보존 */
  function supMatchKind(row, kind) {
    var l = String((row && row.label) || '').replace(/\s+/g, '');
    if (kind === 'bok') return /복장|옷/.test(l);
    return /준비/.test(l);
  }
  function ensureCoreSupRows(rows, kidId) {
    if (Object.prototype.toString.call(rows) !== '[object Array]') return rows;
    var bok = null, jun = null, i;
    for (i = 0; i < rows.length; i++) { if (!bok && supMatchKind(rows[i], 'bok')) bok = rows[i]; if (!jun && supMatchKind(rows[i], 'jun')) jun = rows[i]; }
    if (!bok) {
      bok = normSupplyRow({ id: 'spc-' + kidId + '-bok', label: '복장', u: Date.now() });
      rows.unshift(bok);
    }
    if (!jun) {
      jun = normSupplyRow({ id: 'spc-' + kidId + '-jun', label: '준비물', u: Date.now() });
      var bi = rows.indexOf(bok);
      rows.splice(bi + 1, 0, jun);
    }
    return rows;
  }
  function supCoreRow(kidId, kind) {
    var rows = (state.supplies && state.supplies[kidId]) || [];
    for (var i = 0; i < rows.length; i++) { if (supMatchKind(rows[i], kind)) return rows[i]; }
    return null;
  }
  function supLabelTone(label) {
    var s = String(label || '');
    if (s.indexOf('복장') >= 0 || s.indexOf('옷') >= 0) return 'lilac';
    if (s.indexOf('준비') >= 0) return 'mint';
    if (s.indexOf('행사') >= 0 || s.indexOf('메모') >= 0) return 'peach';
    return 'butter';
  }

  /* ---------------- state ---------------- */
  function makeDefaultState() {
    return {
      v: 1, schemaVersion: 2,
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
      momItems: clone(MOM_DEFAULT_ITEMS),
      supChecks: {}, supUnchecks: {}, tombstones: {}, notified: {}, settingsU: {}
    };
  }

  function normMomItem(x) {
    x = x || {};
    var cat = MOM_CATEGORIES.indexOf(x.category) >= 0 ? x.category : '일정';
    var days = x.repeatDays;
    if (days !== 'all') {
      var picked = [];
      if (Object.prototype.toString.call(days) === '[object Array]') {
        for (var i = 0; i < days.length; i++) { var n0 = parseInt(days[i], 10); if (n0 >= 0 && n0 <= 6) picked.push(n0); }
      }
      var out = [];
      for (var d = 0; d <= 6; d++) { if (picked.indexOf(d) >= 0) out.push(d); }
      days = out.length === 7 ? 'all' : out;
    }
    return {
      id: x.id || uid('m'),
      time: normTime(x.time),
      title: String(x.title || '일정').slice(0, 30),
      category: cat,
      remindBefore: Math.max(0, Math.min(180, Math.round(parseInt(x.remindBefore, 10) || 0))),
      repeatDays: days,
      date: /^\d{4}-\d{2}-\d{2}$/.test(String(x.date || '')) ? String(x.date).slice(0, 10) : '',
      done: !!x.done,
      doneOn: x.doneOn || null,
      note: String(x.note || '').slice(0, 80),
      u: parseInt(x.u, 10) || 0
    };
  }

  /* ---------------- V1.5.16 (sw v37): 루틴 저장 슬롯 [1][2][3] (아이별 · 루틴 블록별 독립) ----------------
     state.routineSlots = { 'k1|morning': { active:'1', u, s1:{ at, items:[] }, s2:null, s3:null }, 'k1|evening': …, 'k1|vacation': …, 'k1|day:mon': … } */
  function rslotKeysFor(kidId) {
    var keys = [kidId + '|morning', kidId + '|evening', kidId + '|vacation'];
    for (var i = 0; i < FD.DAY_KEYS.length; i++) keys.push(kidId + '|day:' + FD.DAY_KEYS[i]);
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
    if (!raw || typeof raw !== 'object' || Object.prototype.toString.call(raw.items) !== '[object Array]') return null;
    var items = [];
    for (var i = 0; i < raw.items.length; i++) items.push(FD.newSourceItem(raw.items[i] || {}));
    return { at: parseInt(raw.at, 10) || 0, items: items };
  }
  function normRslotEntry(raw, list) {
    var out = { active: '1', u: 0, s1: null, s2: null, s3: null };
    if (raw && typeof raw === 'object' && (raw.s1 || raw.s2 || raw.s3 || raw.active || raw.u)) {
      out.active = (raw.active === '2' || raw.active === '3') ? raw.active : '1';
      out.u = parseInt(raw.u, 10) || 0;
      out.s1 = normRslotSnap(raw.s1); out.s2 = normRslotSnap(raw.s2); out.s3 = normRslotSnap(raw.s3);
      return out;
    }
    out.s1 = rslotSnap(list);
    return out;
  }
  function normRoutineSlotsAll(outState, raw) {
    var src = (raw && typeof raw === 'object') ? raw : {};
    var res = {}, i, j;
    for (i = 0; i < (outState.kids || []).length; i++) {
      var k = outState.kids[i];
      for (j = 0; j < RSLOT_SECS.length; j++) {
        var sec = RSLOT_SECS[j], key = k.id + '|' + sec;
        res[key] = normRslotEntry(src[key], (k.plan && k.plan[sec]) || []);
      }
      for (j = 0; j < FD.DAY_KEYS.length; j++) {
        var d = FD.DAY_KEYS[j], dkey = k.id + '|day:' + d;
        res[dkey] = normRslotEntry(src[dkey], (k.plan && k.plan.days && k.plan.days[d]) || []);
      }
    }
    return res;
  }
  function rslotEntry(kidId, sec, dayKey) {
    if (!state.routineSlots) state.routineSlots = {};
    var key = kidId + '|' + rslotSecKey(sec, dayKey);
    if (!state.routineSlots[key]) {
      var kid = kidById(kidId);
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
    var d = new Date(ts || Date.now());
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  /* V1.5.16: V1.3 마이그레이션은 요일 루틴을 7일 칸에 같은 id 로 복제했다 — 같은 id 복제본 정리 + tombstone */
  function dedupeDayCopies(kid, id, keepBucket, now) {
    if (!kid || !kid.plan || !kid.plan.days) return;
    if (!state.tombstones || typeof state.tombstones !== 'object') state.tombstones = {};
    var rev = (state.meta && +state.meta.updatedAt) || 0, i, j;
    for (i = 0; i < FD.DAY_KEYS.length; i++) {
      var dk = FD.DAY_KEYS[i];
      if (dk === keepBucket) continue;
      var list = kid.plan.days[dk] || [], has = false, out = [];
      for (j = 0; j < list.length; j++) { if (list[j].id === id) has = true; else out.push(list[j]); }
      if (!has) continue;
      kid.plan.days[dk] = out;
      state.tombstones['routine:day:' + dk + ':' + id] = Math.max(now, rev + 1);
    }
  }
  function routineSlotBarHTML(kid, sec, dayKey) {
    var en = rslotEntry(kid.id, sec, dayKey);
    var saving = settingsUI.rSaveKey === (kid.id + '|' + rslotSecKey(sec, dayKey));
    var h = '<span class="rslot' + (saving ? ' saving' : '') + '" data-rslot-bar="' + esc(kid.id + '|' + sec + '|' + (dayKey || '')) + '">' +
      '<span class="rslot-lb">' + (saving ? '저장할 번호' : '루틴 저장') + '</span>';
    for (var i = 1; i <= 3; i++) {
      var sl = en['s' + i], act = String(i) === en.active;
      h += '<button type="button" class="rslot-pill' + (sl ? ' has' : ' empty') + (act ? ' on' : '') + '" data-rslot="' + i + '" data-rslot-kid="' + esc(kid.id) + '" data-rslot-sec="' + esc(sec) + '" data-rslot-day="' + esc(dayKey || '') + '" aria-pressed="' + (act ? 'true' : 'false') + '" title="' + esc(sl ? (i + '번 · ' + sl.items.length + '개 · ' + rslotTimeLabel(sl.at) + ' 저장') : (i + '번 · 비어 있음')) + '" aria-label="' + esc(rslotLabel(sec, dayKey) + ' ' + i + '번 슬롯' + (sl ? '' : ' 비어 있음')) + '">' + i + '</button>';
    }
    h += '<button type="button" class="rslot-save' + (saving ? ' on' : '') + '" data-rslot-save="' + esc(kid.id + '|' + rslotSecKey(sec, dayKey)) + '" aria-pressed="' + (saving ? 'true' : 'false') + '">' + (saving ? '취소' : '현재 저장') + '</button></span>';
    return h;
  }
  function saveRoutineSlot(kidId, sec, dayKey, n) {
    var kid = kidById(kidId), list = routineListOf(kid, sec, dayKey);
    if (!kid || !list) return;
    var en = rslotEntry(kidId, sec, dayKey), key = 's' + n;
    if (en[key] && !window.confirm(en[key].items.length + '개가 저장된 ' + n + '번 슬롯을 지금 ' + list.length + '개 루틴으로 덮어쓸까요?')) return;
    en[key] = rslotSnap(list);
    en.active = String(n);
    en.u = Date.now();
    settingsUI.rSaveKey = '';
    touch(); renderSettingsTab(true);
    toast('💾 ' + rslotLabel(sec, dayKey) + ' ' + n + '번에 저장했어요 (' + list.length + '개)');
  }
  function applyRoutineSlot(kidId, sec, dayKey, n) {
    var kid = kidById(kidId), list = routineListOf(kid, sec, dayKey);
    if (!kid || !list) return;
    var en = rslotEntry(kidId, sec, dayKey), snap = en['s' + n];
    if (!snap) {
      if (!window.confirm('현재 루틴을 ' + n + '번에 저장할까요? (' + list.length + '개)')) return;
      saveRoutineSlot(kidId, sec, dayKey, n);
      return;
    }
    var now = Date.now(), next = [], i;
    for (i = 0; i < snap.items.length; i++) {
      var x = {}, k;
      for (k in snap.items[i]) { if (Object.prototype.hasOwnProperty.call(snap.items[i], k)) x[k] = snap.items[i][k]; }
      x.u = now;
      next.push(FD.newSourceItem(x));
    }
    list.length = 0;
    for (i = 0; i < next.length; i++) list.push(next[i]);
    en.active = String(n);
    en.u = now;
    kid.u = now;
    if (state.running[kid.id]) {
      var keepRun = false;
      for (i = 0; i < next.length; i++) { if (next[i].id === state.running[kid.id].rid) keepRun = true; }
      if (!keepRun) delete state.running[kid.id];
    }
    touch(); softRefresh(); renderSettingsTab(true);
    toast('🗂️ ' + rslotLabel(sec, dayKey) + ' ' + n + '번 루틴을 적용했어요 (' + next.length + '개)');
  }

  function normKid(k, i) {
    k = k || {};
    var color = KID_COLORS[k.color] ? k.color : KID_COLOR_KEYS[i % KID_COLOR_KEYS.length];
    var rs = [], ss = [];
    var arr = (Object.prototype.toString.call(k.routines) === '[object Array]') ? k.routines : [];
    for (var a = 0; a < arr.length; a++) {
      var r = arr[a] || {};
      rs.push({
        id: r.id || uid('r'), time: normTime(r.time), title: String(r.title || '루틴').slice(0, 40),
        min: Math.max(1, Math.min(600, Math.round(parseInt(r.min, 10) || 10))), doneOn: r.doneOn || null,
        category: r.category || '', linkedSupplyId: r.linkedSupplyId || '', u: parseInt(r.u, 10) || 0
      });
    }
    var arr2 = (Object.prototype.toString.call(k.schedule) === '[object Array]') ? k.schedule : [];
    for (var b = 0; b < arr2.length; b++) {
      var x = arr2[b] || {};
      ss.push({ id: x.id || uid('s'), time: normTime(x.time), text: String(x.text || '').slice(0, 40), u: parseInt(x.u, 10) || 0 });
    }
    var plan = (k.plan && typeof k.plan === 'object') ? FD.normPlan(k.plan) : undefined;
    var temps = [];
    var tpArr = (Object.prototype.toString.call(k.tempItems) === '[object Array]') ? k.tempItems : [];
    for (var t0 = 0; t0 < tpArr.length; t0++) temps.push(FD.normTempItem(tpArr[t0]));
    return {
      id: k.id || uid('k'),
      name: String(k.name || '아이').slice(0, 20),
      call: String(k.call || '').slice(0, 10),
      age: String(k.age || '').slice(0, 14),
      avatar: String(k.avatar || '🐰').slice(0, 4),
      color: color,
      points: Math.max(0, Math.round(parseInt(k.points, 10) || 0)),
      reward: k.reward || {}, growth: k.growth || {},
      pointsU: parseInt(k.pointsU, 10) || 0,
      u: parseInt(k.u, 10) || 0,
      plan: plan,
      tempItems: temps,
      completionsByDate: (k.completionsByDate && typeof k.completionsByDate === 'object') ? k.completionsByDate : {},
      unchecksByDate: (k.unchecksByDate && typeof k.unchecksByDate === 'object') ? k.unchecksByDate : {},
      learn: (k.learn && typeof k.learn === 'object') ? k.learn : {},
      toggles: (k.toggles && typeof k.toggles === 'object') ? k.toggles : {},
      routines: rs,
      schedule: ss
    };
  }

  function normalizeState(s) {
    var d = makeDefaultState();
    s = s || {};
    var out = extend({}, d);
    out.settings = extend(extend({}, d.settings), s.settings || {});
    out.settings.pointsPerDone = Math.max(1, Math.min(100, Math.round(parseInt(out.settings.pointsPerDone, 10) || 10)));
    out.settings.resetDaily = out.settings.resetDaily !== false;
    out.settings.sound = out.settings.sound !== false;
    out.settings.tts = out.settings.tts !== false;
    out.settings.nightAuto = out.settings.nightAuto !== false;
    out.settings.nightStart = normTime(out.settings.nightStart || '22:00');
    out.settings.nightEnd = normTime(out.settings.nightEnd || '07:00');
    out.settings.todayFrom = normTime(out.settings.todayFrom || '04:00');
    out.settings.tomorrowFrom = normTime(out.settings.tomorrowFrom || '13:00');
    out.family = extend(extend({}, d.family), s.family || {});
    out.family.memo = String(out.family.memo || '').slice(0, 300);
    out.family.cheer = String(out.family.cheer || '').slice(0, 160);
    out.family.memoU = parseInt(out.family.memoU, 10) || 0;
    out.family.cheerU = parseInt(out.family.cheerU, 10) || 0;
    var dd = (Object.prototype.toString.call(out.family.ddays) === '[object Array]') ? out.family.ddays : [];
    var dds = [];
    for (var i = 0; i < dd.length; i++) {
      var x = dd[i] || {};
      dds.push({ id: x.id || uid('d'), emoji: String(x.emoji || '📌').slice(0, 4), label: String(x.label || '기념일').slice(0, 24), date: String(x.date || ''), u: parseInt(x.u, 10) || 0 });
    }
    out.family.ddays = dds;
    out.ui = extend(extend({}, d.ui), s.ui || {});
    out.ui.mode = (out.ui.mode === 'mom') ? 'mom' : 'kids';
    out.meta = extend(extend({}, d.meta), s.meta || {});
    out.running = (s.running && typeof s.running === 'object') ? s.running : {};
    var kids = (Object.prototype.toString.call(s.kids) === '[object Array]' && s.kids.length) ? s.kids.slice(0, 4) : d.kids;
    out.kids = [];
    for (var k = 0; k < kids.length; k++) out.kids.push(normKid(kids[k], k));
    // 🎒 요일별 준비물 안전 마이그레이션
    var defSup = d.supplies;
    out.supplies = {};
    for (var kk = 0; kk < out.kids.length; kk++) {
      var kid = out.kids[kk];
      var src = (s.supplies && typeof s.supplies === 'object' && Object.prototype.toString.call(s.supplies[kid.id]) === '[object Array]' && s.supplies[kid.id].length) ? s.supplies[kid.id] : null;
      if (src) {
        var rows = [];
        for (var r0 = 0; r0 < Math.min(src.length, SUPPLY_MAX_ROWS); r0++) rows.push(normSupplyRow(src[r0]));
        out.supplies[kid.id] = rows;
      } else if (defSup[kid.id]) {
        out.supplies[kid.id] = clone(defSup[kid.id]);
      } else {
        out.supplies[kid.id] = blankSupplyRows();
      }
      ensureCoreSupRows(out.supplies[kid.id], kid.id);
    }
    // 👩 엄마 일정: V1.5.16 (sw v37) 기본은 '일정 없음' — 저장분에 momItems 가 없으면 빈 목록으로 시작
    if (Object.prototype.toString.call(s.momItems) === '[object Array]') {
      out.momItems = [];
      for (var m = 0; m < s.momItems.length; m++) out.momItems.push(normMomItem(s.momItems[m]));
    } else {
      out.momItems = [];
    }
    out.settings.scheduleMode = FD.MODES.indexOf(out.settings.scheduleMode) >= 0 ? out.settings.scheduleMode : 'auto';
    try { delete out.settings.pin; } catch (eP0) {}
    out.supChecks = (s.supChecks && typeof s.supChecks === 'object') ? s.supChecks : {};
    out.supUnchecks = (s.supUnchecks && typeof s.supUnchecks === 'object') ? s.supUnchecks : {};
    out.tombstones = (s.tombstones && typeof s.tombstones === 'object') ? s.tombstones : {};
    /* 삭제(tombstone)된 엄마 일정은 로드 때도 걸러 내 새로고침 뒤 되살아나지 않게 한다 */
    (function () {
      var kept = [];
      for (var tm = 0; tm < out.momItems.length; tm++) {
        var mt = out.momItems[tm];
        if (+out.tombstones['mom:' + mt.id] > (+mt.u || 0)) continue;
        kept.push(mt);
      }
      out.momItems = kept;
    })();
    out.notified = (s.notified && typeof s.notified === 'object') ? s.notified : {};
    out.settingsU = (s.settingsU && typeof s.settingsU === 'object') ? s.settingsU : {};
    out.schemaVersion = 2;
    out.family.memoU = parseInt(out.family.memoU, 10) || 0;
    out.family.u = parseInt(out.family.u, 10) || 0;
    // V1.3 routines → 아침/저녁/요일 3분류 자동 분류 + 오늘의 하루 루틴 합성 (유실 0)
    FD.upgradeState(out);
    out.settings.scheduleMode = FD.MODES.indexOf(out.settings.scheduleMode) >= 0 ? out.settings.scheduleMode : 'auto';
    var tk0 = todayKey();
    for (var rb = 0; rb < out.kids.length; rb++) FD.rebuildKid(out.kids[rb], tk0, out.settings.scheduleMode, out.family);
    // V1.5.16 (sw v37): 루틴 저장 슬롯 [1][2][3] — 기존 루틴은 각 블록 1번 슬롯으로 자동 마이그레이션
    out.routineSlots = normRoutineSlotsAll(out, s.routineSlots);
    var keepFrom = todayKey(new Date(Date.now() - 4 * 86400000));
    for (var nk in out.notified) { if (Object.prototype.hasOwnProperty.call(out.notified, nk)) { if (String(nk).slice(0, 10) < keepFrom) { try { delete out.notified[nk]; } catch (eN0) {} } } }
    var hasActive = false;
    if (out.ui.activeTab !== 'family' && out.ui.activeTab !== 'mom') {
      for (var a2 = 0; a2 < out.kids.length; a2++) { if (out.kids[a2].id === out.ui.activeTab) hasActive = true; }
      if (!hasActive) out.ui.activeTab = out.kids[0].id;
    }
    if (out.ui.activeTab !== 'mom' && out.ui.activeTab !== 'family') out.ui.lastTab = out.ui.activeTab;
    return out;
  }

  function syncMomDoneDay(tk) {
    tk = tk || todayKey();
    var changed = false;
    for (var i = 0; i < state.momItems.length; i++) {
      var it = state.momItems[i];
      if (it.done && !it.doneOn) { it.doneOn = tk; changed = true; }
      if (it.done && state.settings.resetDaily && it.doneOn !== tk) { it.done = false; it.doneOn = null; it.u = Date.now(); changed = true; }
    }
    return changed;
  }

  var state = null;
  var viewMode = 'all';   /* 이 기기에서만 쓰는 보기 모드 (localStorage.fd_view_mode_v1) */
  var supModalOpen = false;   /* 가로 3컬럼: ① 하루일정&준비물 '7일 표' 모달 열림 여부 */
  var supWideLast = null;
  /* 가로 900px+ = 3컬럼 레이아웃 ([①하루일정&준비물 + ②엄마 일정 | ③ | ④])
     이 때 7일 표는 왼쪽 컬럼 요약 + [📅 7일 표] 모달로 열고, 세로·폰은 기존 인라인 표/접기 그대로 */
  function supLandscape() {
    return window.innerWidth >= 900 && window.innerWidth > window.innerHeight;
  }
  function loadViewMode() {
    var v = '';
    try { v = localStorage.getItem(VIEW_KEY) || ''; } catch (eV0) {}
    viewMode = (v && v !== 'all') ? v : 'all';
  }
  function saveViewMode() { try { localStorage.setItem(VIEW_KEY, viewMode || 'all'); } catch (eV1) {} }
  function viewModeValid(m) {
    if (m === 'all') return true;
    for (var i = 0; i < state.kids.length; i++) { if (state.kids[i].id === m) return true; }
    return false;
  }

  /* ============================================================
     V1.5 · 와이어프레임 개편 전용 도우미 (ES5)
     - 복장&준비물 자동 오늘/내일 전환 (기본 04:00~12:59 오늘 · 13:00~03:59 내일)
     - AR · 1프로연산 개수 기록 (+1P/개 · +5P/개) / 영어영상 · 토도원 O·X
     - 메모·편지·응원한줄 배너 / 화면구성 팝오버
     ============================================================ */
  function supAutoTarget(now) {
    now = now || new Date();
    var m = now.getHours() * 60 + now.getMinutes();
    var from = toMin(state.settings.todayFrom || '04:00');
    var to = toMin(state.settings.tomorrowFrom || '13:00');
    var todayWin = from <= to ? (m >= from && m < to) : (m >= from || m < to);
    var d = todayWin ? new Date(now.getFullYear(), now.getMonth(), now.getDate()) : FD.addDays(now, 1);
    var w = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
    return { tom: !todayWin, date: d, dateKey: todayKey(d), dayKey: FD.dayKeyOfDate(d), wd: w, md: (d.getMonth() + 1) + '/' + d.getDate() };
  }

  var LEARN_KINDS = {
    ar: { label: 'AR', per: 1, icon: 'ar' },
    calc: { label: '1프로연산', per: 5, icon: 'calc' }
  };
  var TOGGLE_KINDS = {
    video: { label: '영어영상', icon: 'video' },
    todo: { label: '토도원', icon: 'todo' }
  };
  /* V1.5.8 (sw v29): 오늘의 미션 아래 활동 버튼 이름 — 엄마 모드 > 부모 설정 > 아이 탭에서 바꾸기 (kid.actLabels · 없으면 기본값) */
  var ACT_LABEL_DEFS = [
    { key: 'ko', name: '한글책 버튼', def: '한글책' },
    { key: 'en', name: '영어책 버튼', def: '영어책' },
    { key: 'ar', name: 'AR 버튼', def: 'AR' },
    { key: 'calc', name: '1프로연산 버튼', def: '1프로연산' },
    { key: 'video', name: '영어영상 버튼', def: '영어영상' },
    { key: 'todo', name: '토도원 버튼', def: '토도원' }
  ];
  function actLabelsOf(kid) {
    var out = {}, src = (kid && kid.actLabels && typeof kid.actLabels === 'object') ? kid.actLabels : {}, i, d, v;
    for (i = 0; i < ACT_LABEL_DEFS.length; i++) {
      d = ACT_LABEL_DEFS[i];
      v = String(src[d.key] == null ? '' : src[d.key]).replace(/^\s+|\s+$/g, '').slice(0, 10);
      out[d.key] = v || d.def;
    }
    return out;
  }
  function learnOf(kid, dateKey, kind) {
    var d = (kid && kid.learn && kid.learn[dateKey]) || {};
    var e = d[kind] || null;
    return e ? Math.max(0, Math.floor(parseInt(e.n, 10) || 0)) : 0;
  }
  function toggleOn(kid, dateKey, key) {
    var d = (kid && kid.toggles && kid.toggles[dateKey]) || {};
    return !!(d[key] && d[key].v);
  }
  /* V1.5.8 (sw v29): 영어영상·토도원 오늘 몇 분 했는지 (toggle.m · 없으면 0) */
  function toggleMinOf(kid, dateKey, key) {
    var d = (kid && kid.toggles && kid.toggles[dateKey]) || {};
    var e = d[key] || null;
    return e && e.m ? Math.max(0, Math.min(999, Math.floor(parseInt(e.m, 10) || 0))) : 0;
  }
  function addLearn(kidId, kind, n) {
    var kid = kidById(kidId);
    if (!kid) return;
    var spec = LEARN_KINDS[kind];
    if (!spec) return;
    n = Math.max(1, Math.min(99, Math.floor(Number(n) || 1)));
    var tk = todayKey(), now = Date.now();
    if (!kid.learn || typeof kid.learn !== 'object') kid.learn = {};
    if (!kid.learn[tk]) kid.learn[tk] = {};
    var day = kid.learn[tk];
    var prev = learnOf(kid, tk, kind);
    day[kind] = { n: prev + n, u: now };
    kid.points = (parseInt(kid.points, 10) || 0) + n * spec.per;
    kid.pointsU = now;
    kid.u = now;
    unlockMediaOnce();
    chime('done');
    voiceLine('굿!');
    touch();
    renderBoard();
    updateDynamic(new Date());
    var total = prev + n, gain = n * spec.per, entryN = n;
    var cols = qsa('#board .kidcol');
    for (var ci = 0; ci < cols.length; ci++) {
      if (attr(cols[ci], 'data-kid') === kidId) {
        var kp = qs('.kpoints', cols[ci]);
        if (kp) { removeClass(kp, 'bump'); kp.offsetWidth; addClass(kp, 'bump'); }
      }
    }
    toast(kid.name + ' ' + spec.label + ' ' + n + '개 기록! +' + gain + 'P (오늘 ' + total + '개)', {
      actionLabel: '↩ 취소', duration: 6000,
      onAction: function () {
        var k = kidById(kidId);
        if (!k) return;
        var dk = (k.learn && k.learn[todayKey()]) || {};
        var cur = dk[kind];
        if (!cur || !cur.n) { toast('이미 취소된 기록이에요'); return; }
        if ((parseInt(k.points, 10) || 0) < gain) { toast('이미 사용한 포인트는 부모님에게 문의해 주세요'); return; }
        var now2 = Date.now();
        dk[kind] = { n: Math.max(0, Math.floor(parseInt(cur.n, 10) || 0) - entryN), u: now2 };
        k.points = Math.max(0, (parseInt(k.points, 10) || 0) - gain);
        k.pointsU = now2;
        k.u = now2;
        chime('soft');
        touch();
        renderBoard();
        updateDynamic(new Date());
        toast('↩ ' + k.name + ' ' + spec.label + ' ' + entryN + '개 기록을 취소했어요 (-' + gain + 'P)');
      }
    });
  }
  /* V1.5.8 (sw v29): 영어영상·토도원 O/X + 오늘 몇 분(선택) 저장 — 0P · Firebase 동기화는 기존 kid.toggles 그대로 */
  function toggleKidFlag(kidId, key, on, min) {
    var kid = kidById(kidId);
    if (!kid) return;
    var spec = TOGGLE_KINDS[key];
    if (!spec) return;
    var tk = todayKey(), now = Date.now();
    if (!kid.toggles || typeof kid.toggles !== 'object') kid.toggles = {};
    if (!kid.toggles[tk]) kid.toggles[tk] = {};
    var day = kid.toggles[tk];
    var wasOn = !!(day[key] && day[key].v);
    var m = Math.max(0, Math.min(999, Math.floor(Number(min) || 0)));
    var v = !!on || m > 0;   /* V1.5.8: 분이 있으면 자동으로 O */
    if (!v) m = 0;
    day[key] = { v: v, m: m, u: now };
    kid.u = now;
    unlockMediaOnce();
    if (v && !wasOn) { chime('done'); voiceLine('굿!'); } else { chime('soft'); }
    touch();
    renderBoard();
    updateDynamic(new Date());
    if (v && !wasOn) {
      var btns = qsa('#board .act-toggle');
      for (var i = 0; i < btns.length; i++) {
        if (attr(btns[i], 'data-kid') === kidId && attr(btns[i], 'data-toggle') === key) {
          var rc = btns[i].getBoundingClientRect();
          starBurst(rc.left + rc.width / 2, rc.top + rc.height / 2);
        }
      }
    }
    toast(kid.name + ' ' + spec.label + (v ? (' 오늘 O' + (m > 0 ? ' · ' + m + '분' : '') + '!') : ' 오늘 X · 취소했어요'));
  }

  /* AR · 1프로연산 개수 입력 모달 (+ V1.5.8 sw v29: 영어영상·토도원 O/X · 몇 분 입력 모달) */
  var learnUI = { kidId: '', kind: 'ar', value: 1, mode: 'learn', on: true, min: 0 };
  function toggleInfoHTML(on, min) {
    return '오늘 총 <b>' + min + '분</b> · ' + (on ? '<b>O</b> 했어요' : '<b>X</b> 안 했어요') + ' · 0P (노출 확인)';
  }
  function renderToggleModal() {
    var kid = kidById(learnUI.kidId), spec = TOGGLE_KINDS[learnUI.kind], body = id('learnBody');
    if (!kid || !spec || !body) return;
    var on = !!learnUI.on, min = Math.max(0, Math.min(999, Math.floor(parseInt(learnUI.min, 10) || 0)));
    var quick = '', mins = [10, 15, 20, 30], qi;
    for (qi = 0; qi < mins.length; qi++) quick += '<button type="button" class="kchip lq" data-tg-add="' + mins[qi] + '">+' + mins[qi] + '분</button>';
    id('learnTitle').innerHTML = FD.iconFromEmoji(kid.avatar || '🐰', 20) + ' ' + esc(kid.name) + ' ' + esc(actLabelsOf(kid)[learnUI.kind] || spec.label) + ' 기록';
    body.innerHTML =
      '<p class="learn-info" id="tgInfo">' + toggleInfoHTML(on, min) + '</p>' +
      '<div class="chip-row learn-quick tg-ox">' +
        '<button type="button" class="kchip lq' + (on ? ' on' : '') + '" data-tg-val="1" aria-pressed="' + (on ? 'true' : 'false') + '">O 했어요</button>' +
        '<button type="button" class="kchip lq' + (!on ? ' on' : '') + '" data-tg-val="0" aria-pressed="' + (!on ? 'true' : 'false') + '">X 안 했어요</button>' +
      '</div>' +
      '<div class="chip-row learn-quick tg-add">' + quick + '</div>' +
      '<label class="fld learn-num"><span>오늘 총 몇 분? (직접 고치기)</span><input id="toggleMin" type="number" min="0" max="999" step="1" inputmode="numeric" value="' + min + '" placeholder="0"></label>' +
      '<div class="chip-row tg-tools"><button type="button" class="kchip lq" data-tg-reset="1">0분 (초기화)</button><span class="tg-tip">여러 번 보면 +10분씩 더해 기록해요</span></div>' +
      '<div class="panel-foot"><button type="button" class="btn btn-soft" data-learn-cancel>취소</button><button type="button" class="btn btn-primary" data-learn-save>' + FD.icon('check', 14) + ' 저장</button></div>';
  }
  function openToggleModal(kidId, key) {
    if (!kidById(kidId) || !TOGGLE_KINDS[key]) return;
    learnUI.mode = 'toggle'; learnUI.kidId = kidId; learnUI.kind = key;
    learnUI.on = true; learnUI.min = toggleMinOf(kidById(kidId), todayKey(), key);
    renderToggleModal();
    var m = id('learnModal');
    if (m) m.hidden = false;
  }
  function renderLearnModal() {
    if (learnUI.mode === 'toggle') { renderToggleModal(); return; }
    var kid = kidById(learnUI.kidId), spec = LEARN_KINDS[learnUI.kind], body = id('learnBody');
    if (!kid || !spec || !body) return;
    var tk = todayKey(), today = learnOf(kid, tk, learnUI.kind);
    var val = Math.max(1, Math.min(99, Math.floor(parseInt(learnUI.value, 10) || 1)));
    id('learnTitle').innerHTML = FD.iconFromEmoji(kid.avatar || '🐰', 20) + ' ' + esc(kid.name) + ' ' + esc(actLabelsOf(kid)[learnUI.kind] || spec.label) + ' 기록';
    body.innerHTML =
      '<p class="learn-info">오늘 <b data-learn-today>' + today + '</b>개 · 개당 <b>+' + spec.per + 'P</b> · 지금까지 <b>' + (parseInt(kid.points, 10) || 0) + 'P</b></p>' +
      '<div class="chip-row learn-quick"><button type="button" class="kchip lq" data-learn-quick="1">+1</button><button type="button" class="kchip lq" data-learn-quick="2">+2</button><button type="button" class="kchip lq" data-learn-quick="3">+3</button></div>' +
      '<label class="fld learn-num"><span>직접 입력 (개)</span><input id="learnNum" type="number" min="1" max="99" step="1" value="' + val + '"></label>' +
      '<p class="learn-preview" id="learnPreview">' + val + '개 저장 → +' + (val * spec.per) + 'P 적립</p>' +
      '<div class="panel-foot"><button type="button" class="btn btn-soft" data-learn-cancel>취소</button><button type="button" class="btn btn-primary" data-learn-save>' + FD.icon('check', 14) + ' 저장</button></div>';
  }
  function openLearnModal(kidId, kind) {
    if (!kidById(kidId) || !LEARN_KINDS[kind]) return;
    learnUI.mode = 'learn'; learnUI.kidId = kidId; learnUI.kind = kind; learnUI.value = 1;
    renderLearnModal();
    var m = id('learnModal');
    if (m) m.hidden = false;
    setTimeout(function () { var i = id('learnNum'); if (i) { try { i.focus(); i.select(); } catch (eL2) {} } }, 30);
  }
  function closeLearnModal() {
    var m = id('learnModal');
    if (m) m.hidden = true;
    learnUI.kidId = ''; learnUI.mode = 'learn';
  }
  function saveLearnModal() {
    if (learnUI.mode === 'toggle') {
      var tinp = id('toggleMin');
      var min = Math.max(0, Math.min(999, parseInt((tinp && tinp.value) || '0', 10) || 0));
      var tid = learnUI.kidId, tkey = learnUI.kind;
      var ton = (min > 0) ? true : !!learnUI.on;   /* 분이 1분 이상이면 자동 O */
      closeLearnModal();
      toggleKidFlag(tid, tkey, ton, ton ? min : 0);
      return;
    }
    var inp = id('learnNum');
    var n = Math.max(1, Math.min(99, parseInt((inp && inp.value) || '1', 10) || 1));
    var kidId = learnUI.kidId, kind = learnUI.kind;
    closeLearnModal();
    addLearn(kidId, kind, n);
  }
  function syncToggleOxBtns() {
    var qb = qsa('#learnBody [data-tg-val]'), i2, isOn;
    for (i2 = 0; i2 < qb.length; i2++) {
      isOn = attr(qb[i2], 'data-tg-val') === '1' ? !!learnUI.on : !learnUI.on;
      toggleClass(qb[i2], 'on', isOn);
      qb[i2].setAttribute('aria-pressed', isOn ? 'true' : 'false');
    }
  }
  function refreshToggleMin() {
    var inp = id('toggleMin');
    if (!inp) return;
    var m = Math.max(0, Math.min(999, parseInt(inp.value || '0', 10) || 0));
    learnUI.min = m;
    if (m > 0 && !learnUI.on) { learnUI.on = true; syncToggleOxBtns(); }   /* 분을 넣으면 자동으로 O */
    var inf = id('tgInfo');
    if (inf) inf.innerHTML = toggleInfoHTML(learnUI.on, m);
  }
  function refreshLearnPreview() {
    var inp = id('learnNum'), prev = id('learnPreview');
    if (!inp) return;
    var spec = LEARN_KINDS[learnUI.kind];
    if (!spec) return;
    var n = Math.max(1, Math.min(99, parseInt(inp.value || '1', 10) || 1));
    learnUI.value = n;
    if (prev) prev.textContent = n + '개 저장 → +' + (n * spec.per) + 'P 적립';
    var qb = qsa('#learnBody [data-learn-quick]');
    for (var i = 0; i < qb.length; i++) toggleClass(qb[i], 'on', parseInt(attr(qb[i], 'data-learn-quick'), 10) === n);
  }

  /* 메모 · 편지 · 응원한줄 배너 */
  var CHEER_SAMPLE = '오늘도 우리 가족 화이팅! 하고 싶은 말이나 응원 한 줄을 남겨 보세요';
  function cheerText() {
    var v = String((state.family && state.family.cheer) || '');
    v = trimStr(v);
    return v || CHEER_SAMPLE;
  }
  function openCheerModal() {
    if (!isMomMode()) return;
    var body = id('cheerBody');
    if (!body) return;
    var cur = String((state.family && state.family.cheer) || '');
    body.innerHTML = '<p class="note">' + FD.icon('mail', 14) + ' 거실 화면 위 배너에 바로 보여요. 가족에게 남기고 싶은 메모·편지·응원 한 줄을 적어 주세요.</p>' +
      '<textarea id="cheerInput" class="cheer-input" maxlength="160" rows="3" placeholder="' + esc(CHEER_SAMPLE) + '">' + esc(cur) + '</textarea>' +
      '<div class="panel-foot"><button type="button" class="btn btn-soft" data-cheer-clear>비우기</button><span class="grow"></span><button type="button" class="btn btn-soft" data-cheer-cancel>취소</button><button type="button" class="btn btn-primary" data-cheer-save>' + FD.icon('check', 14) + ' 저장</button></div>';
    var m = id('cheerModal');
    if (m) m.hidden = false;
    setTimeout(function () { var ta = id('cheerInput'); if (ta) { try { ta.focus(); } catch (eL3) {} } }, 30);
  }
  function closeCheerModal() { var m = id('cheerModal'); if (m) m.hidden = true; }
  function saveCheer(text) {
    state.family.cheer = String(text || '').replace(/^\s+|\s+$/g, '').slice(0, 160);
    state.family.cheerU = Date.now();
    state.family.u = state.family.cheerU;
    closeCheerModal();
    touch();
    lastBannerText = '';
    updateBanner(new Date());
    toast(state.family.cheer ? '메모 · 편지 · 응원한줄을 배너에 올렸어요' : '배너를 예시 문구로 되돌렸어요');
  }

  /* V1.6 (sw v24) · 주간 일정 가로 7칸 바 (월~일) + 엄마 모드 편집 모달 */
  var WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
  var WEEK_KO = ['일', '월', '화', '수', '목', '금', '토'];
  function weeklyHighlights() {
    if (!state.family.weeklyHighlights || typeof state.family.weeklyHighlights !== 'object') {
      state.family.weeklyHighlights = { 0: '', 1: '', 2: '', 3: '', 4: '', 5: '', 6: '' };
    }
    return state.family.weeklyHighlights;
  }
  function renderWeekBar() {
    var el = id('weekBar');
    if (!el) return;
    var hl = weeklyHighlights();
    var today = new Date().getDay();
    var h = '<span class="wb-label">' + FD.icon('calendar', 14) + ' <b>주간일정</b></span><div class="wb-days">';
    for (var i = 0; i < WEEK_ORDER.length; i++) {
      var d = WEEK_ORDER[i];
      var v = trimStr(hl[d] == null ? '' : hl[d]);
      var on = d === today;
      h += '<button type="button" class="wb-cell' + (on ? ' today' : '') + (v ? ' has' : '') + '" data-wb-day="' + d + '"' + (on ? ' aria-current="date"' : '') + ' title="' + esc(WEEK_KO[d] + '요일 주간일정' + (v ? ' · ' + v : '')) + '" aria-label="' + esc(WEEK_KO[d] + '요일 주간일정 ' + (v || '비어 있음')) + '">' +
        '<span class="wb-d">' + WEEK_KO[d] + '</span><span class="wb-t">' + esc(v) + '</span></button>';
    }
    h += '</div>';
    el.innerHTML = h;
    el.setAttribute('data-week-ready', '1');
  }
  function renderWeekModal() {
    var body = id('weekBody');
    if (!body) return;
    var hl = weeklyHighlights();
    var today = new Date().getDay();
    var ph = { 1: '예: 방학식', 2: '예: 소아과', 5: '예: 캠핑' };
    var h = '<p class="note">' + FD.icon('info', 13) + ' 이번 주 월~일 한 줄씩 적어 두면 화면 위 <b>주간일정</b> 바에 바로 보여요. 비워 둔 칸은 은은하게 비어 있어요.</p><div class="wk-edit-list">';
    for (var i = 0; i < WEEK_ORDER.length; i++) {
      var d = WEEK_ORDER[i];
      h += '<label class="wk-edit-row' + (d === today ? ' today' : '') + '"><span class="wk-edit-day">' + WEEK_KO[d] + (d === today ? ' <small>오늘</small>' : '') + '</span>' +
        '<input type="text" data-wk-day="' + d + '" maxlength="16" value="' + esc(hl[d] || '') + '" placeholder="' + esc(ph[d] || '한 줄 메모') + '" aria-label="' + WEEK_KO[d] + '요일 주간일정"></label>';
    }
    h += '</div><div class="panel-foot"><button type="button" class="btn btn-soft" data-wk-clear>비우기</button><span class="grow"></span><button type="button" class="btn btn-soft" data-wk-cancel>취소</button><button type="button" class="btn btn-primary" data-wk-save>' + FD.icon('check', 14) + ' 저장</button></div>';
    body.innerHTML = h;
    var m = id('weekModal');
    if (m) m.hidden = false;
    setTimeout(function () { var ii = qs('#weekBody [data-wk-day="' + today + '"]') || qs('#weekBody [data-wk-day]'); if (ii) { try { ii.focus(); } catch (eW1) {} } }, 30);
  }
  function openWeekModal() { if (!isMomMode()) return; renderWeekModal(); }
  function closeWeekModal() { var m = id('weekModal'); if (m) m.hidden = true; }
  function saveWeekModal() {
    var nx = { 0: '', 1: '', 2: '', 3: '', 4: '', 5: '', 6: '' };
    var ups = qsa('#weekBody [data-wk-day]'), filled = 0;
    for (var i = 0; i < ups.length; i++) {
      var v = trimStr(ups[i].value || '').slice(0, 16);
      nx[attr(ups[i], 'data-wk-day')] = v;
      if (v) filled++;
    }
    var ts = Date.now();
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
  var LAYOUT_KEY = 'fd_layout_sections_v1';
  var LAYOUT_KEYS = ['weekly', 'supplies', 'dad', 'mom', 'k1', 'k2'];
  var layoutSections = { weekly: true, supplies: true, dad: true, mom: true, k1: true, k2: true };
  function loadLayoutSections() {
    try {
      var j = JSON.parse(localStorage.getItem(LAYOUT_KEY) || 'null');
      if (j && typeof j === 'object') {
        layoutSections = {
          weekly: j.weekly !== false,
          supplies: j.supplies !== false, dad: j.dad !== false, mom: j.mom !== false,
          k1: j.k1 !== false, k2: j.k2 !== false
        };
      }
    } catch (eLY1) {}
  }
  function saveLayoutSections() { try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(layoutSections)); } catch (eLY2) {} }
  function sectionOn(key) { return layoutSections[key] !== false; }
  function layoutOnCount() {
    var n = 0;
    for (var i = 0; i < LAYOUT_KEYS.length; i++) if (sectionOn(LAYOUT_KEYS[i])) n++;
    return n;
  }
  function viewLabel() {
    var on = [], i;
    for (i = 0; i < LAYOUT_KEYS.length; i++) if (sectionOn(LAYOUT_KEYS[i])) on.push(LAYOUT_KEYS[i]);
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
    var appEl = id('app');
    var leftOn = sectionOn('supplies') || sectionOn('dad') || sectionOn('mom');
    if (appEl) {
      toggleClass(appEl, 'lay-no-week', !sectionOn('weekly'));
      toggleClass(appEl, 'lay-no-sup', !sectionOn('supplies'));
      toggleClass(appEl, 'lay-no-dad', !sectionOn('dad'));
      toggleClass(appEl, 'lay-no-mom', !sectionOn('mom'));
      toggleClass(appEl, 'lay-no-left', !leftOn);
      toggleClass(appEl, 'lay-no-k1', !sectionOn('k1'));
      toggleClass(appEl, 'lay-no-k2', !sectionOn('k2'));
      toggleClass(appEl, 'lay-no-kids', !(sectionOn('k1') || sectionOn('k2')));
    }
    var k1on = sectionOn('k1') && !!kidById('k1'), k2on = sectionOn('k2') && !!kidById('k2');
    var want = (k1on && k2on) ? 'all' : (k1on ? 'k1' : (k2on ? 'k2' : 'all'));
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
    var pop = id('layoutPop');
    if (!pop) return;
    var h = '<div class="lp-title">화면구성 <span class="lp-hint">볼 주제를 체크</span></div>';
    h += '<button type="button" class="lp-item lp-check' + (sectionOn('weekly') ? ' on' : '') + '" data-lay="weekly" role="menuitemcheckbox" aria-checked="' + (sectionOn('weekly') ? 'true' : 'false') + '"><span class="lp-box" aria-hidden="true">' + (sectionOn('weekly') ? FD.icon('check', 12) : '') + '</span>' + FD.icon('calendar', 15) + ' 주간일정</button>';
    h += '<button type="button" class="lp-item lp-check' + (sectionOn('supplies') ? ' on' : '') + '" data-lay="supplies" role="menuitemcheckbox" aria-checked="' + (sectionOn('supplies') ? 'true' : 'false') + '"><span class="lp-box" aria-hidden="true">' + (sectionOn('supplies') ? FD.icon('check', 12) : '') + '</span>' + FD.icon('backpack', 15) + ' 복장&amp;준비물</button>';
    h += '<button type="button" class="lp-item lp-check' + (sectionOn('dad') ? ' on' : '') + '" data-lay="dad" role="menuitemcheckbox" aria-checked="' + (sectionOn('dad') ? 'true' : 'false') + '"><span class="lp-box" aria-hidden="true">' + (sectionOn('dad') ? FD.icon('check', 12) : '') + '</span>' + FD.icon('dad', 15) + ' 아빠</button>';
    h += '<button type="button" class="lp-item lp-check' + (sectionOn('mom') ? ' on' : '') + '" data-lay="mom" role="menuitemcheckbox" aria-checked="' + (sectionOn('mom') ? 'true' : 'false') + '"><span class="lp-box" aria-hidden="true">' + (sectionOn('mom') ? FD.icon('check', 12) : '') + '</span>' + FD.icon('mom', 15) + ' 엄마</button>';
    for (var i = 0; i < state.kids.length && i < 2; i++) {
      var k = state.kids[i], kk = k.id, kon = sectionOn(kk);
      h += '<button type="button" class="lp-item lp-check' + (kon ? ' on' : '') + '" data-lay="' + esc(kk) + '" role="menuitemcheckbox" aria-checked="' + (kon ? 'true' : 'false') + '"><span class="lp-box" aria-hidden="true">' + (kon ? FD.icon('check', 12) : '') + '</span>' + FD.iconFromEmoji(k.avatar || '🐰', 15) + ' ' + esc(k.name) + '</button>';
    }
    pop.innerHTML = h;
  }
  function updateLayoutBtn() {
    var b = id('btnLayout');
    if (!b) return;
    var pop = id('layoutPop');
    b.innerHTML = '<span class="tb-ico">' + FD.icon('layout', 15) + '</span><span class="tb-txt">화면구성</span><span class="hbtn-sub" data-layout-cur>' + esc(viewLabel()) + '</span>';
    b.setAttribute('aria-expanded', (pop && !pop.hidden) ? 'true' : 'false');
  }
  function setLayoutPop(open) {
    var pop = id('layoutPop');
    if (!pop) return;
    if (open) renderLayoutPop();
    pop.hidden = !open;
    updateLayoutBtn();
  }

  function getDeviceId() {
    var dev = '';
    try { dev = localStorage.getItem(DEVICE_KEY) || ''; } catch (e2) {}
    if (!dev) {
      dev = 'dev-' + Math.random().toString(36).slice(2, 10);
      try { localStorage.setItem(DEVICE_KEY, dev); } catch (e3) {}
    }
    return dev;
  }

  function saveLocal() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e4) {}
  }
  function loadState() {
    var raw = null;
    try { raw = localStorage.getItem(STORAGE_KEY); } catch (e5) {}
    if (raw) {
      try { state = normalizeState(JSON.parse(raw)); } catch (e6) { state = normalizeState(makeDefaultState()); }
    } else {
      state = normalizeState(makeDefaultState());
    }
    state.meta.deviceId = getDeviceId();
    syncMomDoneDay();
    saveLocal();
  }
  function touch() {
    state.meta.updatedAt = Math.max(Date.now(), (parseInt(state.meta.updatedAt, 10) || 0) + 1);
    saveLocal();
    syncSchedulePush();
  }
  function pts() { return Math.max(1, Math.round(parseInt(state.settings.pointsPerDone, 10) || 10)); }
  function kidById(k) { return findById(state.kids, k); }

  var lastSynthKey = '';
  function ensureDayMode(now, force) {
    now = now || new Date();
    var tk = todayKey(now);
    var mi0 = FD.resolveMode(tk, state.settings.scheduleMode, state.family);
    var key = tk + '|' + state.settings.scheduleMode + '|' + mi0.mode + '|' + mi0.label + '|' + (mi0.autoWhy || '');
    if (!force && key === lastSynthKey) return false;
    lastSynthKey = key;
    for (var i = 0; i < state.kids.length; i++) {
      var kid = state.kids[i];
      FD.rebuildKid(kid, tk, state.settings.scheduleMode, state.family);
      var run = state.running[kid.id];
      if (run && !findById(kid.routines, run.rid)) delete state.running[kid.id];
    }
    return true;
  }

  /* ---------------- routine helpers ---------------- */
  function rStart(r) { return toMin(r.time); }
  function rEnd(r) { return Math.min(1440, rStart(r) + Math.max(1, parseInt(r.min, 10) || 1)); }
  function isDone(r, tk) { return state.settings.resetDaily ? (r.doneOn === tk) : !!r.doneOn; }

  function sortRoutines(kid) {
    var rs = kid.routines.slice(0);
    rs.sort(function (a, b) { return rStart(a) - rStart(b); });
    return rs;
  }

  function routineState(kid, now) {
    var tk = todayKey(now);
    var m = now.getHours() * 60 + now.getMinutes();
    var rs = sortRoutines(kid);
    var run = state.running[kid.id] || null;
    var running = null;
    if (run) running = findById(rs, run.rid);
    var cur = null, next = null, doneCount = 0;
    for (var i = 0; i < rs.length; i++) {
      var r = rs[i];
      if (isDone(r, tk)) { doneCount++; continue; }
      if (m >= rStart(r) && m < rEnd(r)) cur = r;
    }
    for (var j = 0; j < rs.length; j++) {
      if (!isDone(rs[j], tk) && rStart(rs[j]) > m) { next = rs[j]; break; }
    }
    return { sorted: rs, cur: cur, next: next, running: running, doneCount: doneCount, total: rs.length };
  }

  /* ---------------- sound ---------------- */
  var ac = null;
  function ensureAudio() {
    if (!state.settings.sound) return null;
    try {
      if (!ac) {
        var Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return null;
        ac = new Ctx();
      }
      if (ac.state === 'suspended' && ac.resume) { try { ac.resume(); } catch (e7) {} }
    } catch (e8) { return null; }
    return ac;
  }
  function aNote(ctx, freq, t0, dur, vol, type) {
    try {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type || 'sine';
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g);
      g.connect(ctx.destination);
      if (o.start) o.start(t0); else if (o.noteOn) o.noteOn(t0);
      if (o.stop) o.stop(t0 + dur + 0.05); else if (o.noteOff) o.noteOff(t0 + dur + 0.05);
    } catch (e9) {}
  }
  function chime(kind) {
    var ctx = ensureAudio();
    if (!ctx) return;
    var t = (ctx.currentTime || 0) + 0.03;
    var i;
    if (kind === 'start') {
      var s1 = [659.25, 880, 1318.51];
      for (i = 0; i < s1.length; i++) aNote(ctx, s1[i], t + i * 0.075, 0.18 + i * 0.08, 0.11, 'triangle');
    } else if (kind === 'cheer') {
      aNote(ctx, 880, t, 0.16, 0.11, 'sine');
      aNote(ctx, 1174.66, t + 0.13, 0.28, 0.11, 'sine');
    } else if (kind === 'hurry') {
      /* 3분 남음 독촉(허리업!): 또박또박 두 번 울리는 알림 (라-미) */
      aNote(ctx, 987.77, t, 0.15, 0.12, 'triangle');
      aNote(ctx, 1318.51, t + 0.14, 0.2, 0.12, 'triangle');
      aNote(ctx, 987.77, t + 0.4, 0.15, 0.12, 'triangle');
      aNote(ctx, 1318.51, t + 0.54, 0.3, 0.12, 'triangle');
    } else if (kind === 'sprint') {
      aNote(ctx, 1046.5, t, 0.13, 0.12, 'triangle');
      aNote(ctx, 1318.51, t + 0.11, 0.13, 0.12, 'triangle');
      aNote(ctx, 1567.98, t + 0.22, 0.26, 0.11, 'triangle');
    } else if (kind === 'done') {
      var s2 = [523.25, 659.25, 783.99, 1046.5];
      for (i = 0; i < s2.length; i++) aNote(ctx, s2[i], t + i * 0.085, 0.5, 0.12, 'triangle');
      aNote(ctx, 1318.5, t + 0.4, 0.7, 0.07, 'triangle');
    } else if (kind === 'timer') {
      aNote(ctx, 880, t, 0.9, 0.16);
      aNote(ctx, 1318.5, t, 0.55, 0.07);
      aNote(ctx, 880, t + 0.55, 0.9, 0.16);
      aNote(ctx, 1318.5, t + 0.55, 0.55, 0.07);
    } else if (kind === 'mom') {
      var s3 = [523.25, 659.25, 783.99, 1046.5];
      for (i = 0; i < s3.length; i++) aNote(ctx, s3[i], t + i * 0.17, 1.0 + i * 0.16, 0.12, 'sine');
    } else if (kind === 'premission') {
      /* V1.5.13 (sw v34): 미션 5분 전 알림 — 부드러운 3음 딩동딩 (솔-시-높은레 · sine) → 뒤이어 pre_mission.mp3 */
      var s4 = [783.99, 987.77, 1174.66];
      for (i = 0; i < s4.length; i++) aNote(ctx, s4[i], t + i * 0.1, 0.24, 0.1, 'sine');
    } else if (kind === 'soft') {
      aNote(ctx, 440, t, 0.16, 0.07);
    }
  }
  function pickKoVoice() {
    try {
      var synth = window.speechSynthesis;
      var vs = (synth && synth.getVoices) ? synth.getVoices() : null;
      if (!vs || !vs.length) return null;
      var i;
      for (i = 0; i < vs.length; i++) { if (/^ko([-_]KR)?$/i.test(String(vs[i].lang || ''))) return vs[i]; }
      for (i = 0; i < vs.length; i++) { if (/^ko/i.test(String(vs[i].lang || ''))) return vs[i]; }
      return null;
    } catch (e10) { return null; }
  }
  function speak(text) {
    if (!state.settings.sound || !state.settings.tts) return false;
    try {
      if (!window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') return false;
      var synth = window.speechSynthesis;
      var u = new SpeechSynthesisUtterance(text);
      u.lang = 'ko-KR';
      u.rate = 1.05;
      u.pitch = 1.05;
      var kv = pickKoVoice();
      if (kv) u.voice = kv;
      synth.cancel();
      synth.speak(u);
      return true;
    } catch (e11) { return false; }
  }

  /* ---------------- 게임 톤 음성 클립 (audio/*.mp3) ---------------- */
  var VOICE_CLIPS = {
    start_letsgo: 'audio/start_letsgo.mp3',
    start_start: 'audio/start_start.mp3',
    start_go: 'audio/start_go.mp3',
    start_go2: 'audio/start_go2.mp3',
    start_restart: 'audio/start_restart.mp3',
    cheer_hurry: 'audio/cheer_hurry.mp3',
    cheer_fight: 'audio/cheer_fight.mp3',
    cheer_spurt: 'audio/cheer_spurt.mp3',
    end_timeup: 'audio/end_timeup.mp3',
    end_finish: 'audio/end_finish.mp3',
    done_clear: 'audio/done_clear.mp3',
    done_good: 'audio/done_good.mp3',
    done_best: 'audio/done_best.mp3',
    done_perfect: 'audio/done_perfect.mp3',
    done_allclear: 'audio/done_allclear.mp3',
    mom_pickup_30: 'audio/mom_pickup_30.mp3',
    mom_drop_10: 'audio/mom_drop_10.mp3',
    mom_alert: 'audio/mom_alert.mp3',
    pre_mission: 'audio/pre_mission.mp3'
  };
  /* 모든 랜덤 멘트 풀이 실제 MP3 클립에 1:1로 연결 (TTS 폴백으로 가는 문구 0건) */
  var LINE_CLIPS = {
    '레츠고!': 'start_letsgo', '스타트!': 'start_start', '출발!': 'start_go', '고!': 'start_go2',
    '다시 출발!': 'start_restart',
    '허리업!': 'cheer_hurry', '힘내!': 'cheer_fight', '스퍼트!': 'cheer_spurt',
    '타임업!': 'end_timeup', '끝!': 'end_finish',
    '클리어!': 'done_clear', '굿!': 'done_good', '최고!': 'done_best',
    '퍼펙트!': 'done_perfect', '올클리어!': 'done_allclear'
  };
  /* iOS 9.3.2 Safari 는 HTMLAudioElement.play() 가 첫 제스처 뒤에도 막히므로,
     MP3 19종을 XHR(responseType=arraybuffer) → decodeAudioData(콜백 2인자) →
     createBufferSource() 로 차임벨(chime)과 같은 AudioContext 에서 재생한다. */
  var clipEls = {};
  var decodedClips = {};   /* key → AudioBuffer */
  var clipArrays = {};     /* key → ArrayBuffer (XHR 원본) */
  var clipState = {};      /* '' | 'get' | 'array' | 'decode' | 'ok' */
  var clipTries = {};
  var pendingQueue = [];   /* [{ key:'done_good', at:ms }] — 디코딩 끝나는 즉시 재생 대기 (4초) */
  var audioDiag = { errors: 0, lastErr: '', unlocks: 0, warned: false };
  var silentBuf = null;
  var activeSources = [];
  var audioUnlocked = false;

  function preloadVoiceClips() {
    var k;
    for (k in VOICE_CLIPS) {
      if (!Object.prototype.hasOwnProperty.call(VOICE_CLIPS, k)) continue;
      try {
        var a = new Audio();
        a.preload = 'auto';
        a.src = VOICE_CLIPS[k];
        try { a.load(); } catch (e12) {}
        clipEls[k] = a;
      } catch (e13) {}
      getClipArray(k);
    }
  }
  function getClipArray(key) {
    var st = clipState[key];
    if (st === 'get' || st === 'array' || st === 'decode' || st === 'ok') return;
    if ((clipTries[key] || 0) >= 3) return;
    clipTries[key] = (clipTries[key] || 0) + 1;
    clipState[key] = 'get';
    try {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', VOICE_CLIPS[key], true);
      xhr.responseType = 'arraybuffer';
      xhr.onreadystatechange = function () {
        if (xhr.readyState !== 4) return;
        try {
          if (xhr.status === 200 || xhr.status === 0) {
            var ab = xhr.response;
            if (ab && ab.byteLength) {
              clipArrays[key] = ab;
              if (ac) tryDecodeClip(key);
              else clipState[key] = 'array';
              return;
            }
          }
          clipState[key] = '';
        } catch (e14) { clipState[key] = ''; }
      };
      xhr.send(null);
    } catch (e15) { clipState[key] = ''; }
  }
  function tryDecodeClip(key) {
    var ab = clipArrays[key];
    var ctx = ac;
    if (!ab || !ctx || !ctx.decodeAudioData) return;
    var st = clipState[key];
    if (st === 'decode' || st === 'ok') return;
    clipState[key] = 'decode';
    var onOk = function (decoded) {
      if (!decoded) { clipState[key] = ''; return; }
      try { decoded.__fdKey = key; } catch (e16) {}
      decodedClips[key] = decoded;
      clipState[key] = 'ok';
      clipTries[key] = 0;
      /* 디코딩 완료 즉시 — 이 클립을 기다리던 재생 요청(4초 이내)이 있으면 바로 재생 (iOS 9 첫 탭 대응) */
      var nowMs = Date.now(), wasPending = false, keep = [], pi, pqd = 0;
      for (pi = 0; pi < pendingQueue.length; pi++) {
        var pq = pendingQueue[pi];
        if (nowMs - pq.at >= 4000) continue;
        if (pq.key === key) { wasPending = true; pqd = pq.d || 0; }
        else keep.push(pq);
      }
      pendingQueue = keep;
      if (wasPending) playDecodedClip(key, pqd);
    };
    var onErr = function () {
      clipState[key] = '';
      audioDiag.errors += 1;
      audioDiag.lastErr = key;
      /* Safari 9 는 실패한 버퍼를 재사용하지 못하므로 원본을 비우고 다음 제스처에 다시 받는다 */
      delete clipArrays[key];
    };
    try {
      /* iOS 9 은 콜백 2인자 형식만 지원 */
      ctx.decodeAudioData(ab, onOk, onErr);
    } catch (e17) {
      clipState[key] = '';
      audioDiag.errors += 1;
      audioDiag.lastErr = key;
      delete clipArrays[key];
    }
  }
  function decodeAllPending() {
    if (!ac) return;
    var k;
    for (k in VOICE_CLIPS) {
      if (!Object.prototype.hasOwnProperty.call(VOICE_CLIPS, k)) continue;
      if (clipState[k] === 'ok' || clipState[k] === 'decode') continue;
      if (clipArrays[k]) tryDecodeClip(k);
      else getClipArray(k);
    }
  }
  function clipStatus() {
    var ok = 0, total = 0, k;
    for (k in VOICE_CLIPS) {
      if (!Object.prototype.hasOwnProperty.call(VOICE_CLIPS, k)) continue;
      total++;
      if (decodedClips[k]) ok++;
    }
    return ok + '/' + total;
  }
  /* 소리 테스트·토글 토스트에 보여 주는 오디오 진단 한 줄 (iOS 9.3.2 디버깅용) */
  function audioDiagText() {
    var st = 'none';
    try { st = ac ? String(ac.state || 'running') : 'none'; } catch (eAG) {}
    return '음성 클립 ' + clipStatus() + (audioDiag.errors ? ' · 실패 ' + audioDiag.errors : '') + ' · 오디오 ' + st + (audioUnlocked ? ' · 잠금해제' : ' · 잠금');
  }
  function playDecodedClip(key, delaySec) {
    var buf = decodedClips[key];
    var ctx = ensureAudio();
    if (!buf || !ctx) return false;
    try {
      var src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      /* V1.5.13 (sw v34): delaySec — 차임이 먼저 울린 뒤 이어서 재생 (AudioContext 시간 기준 · setTimeout 없음) */
      var when = delaySec > 0 ? ((ctx.currentTime || 0) + delaySec) : 0;
      if (src.start) src.start(when); else if (src.noteOn) src.noteOn(when);
      activeSources.push(src);
      if (activeSources.length > 24) activeSources.shift();
      return true;
    } catch (e18) { return false; }
  }
  function unlockMediaOnce() {
    var ctx = ensureAudio();
    if (!ctx) return;
    var wasSuspended = false;
    try { wasSuspended = (ctx.state === 'suspended' || ctx.state === 'interrupted'); } catch (e19) {}
    try { if (wasSuspended && ctx.resume) ctx.resume(); } catch (e20) {}
    if (!audioUnlocked || wasSuspended) {
      try {
        if (!silentBuf) silentBuf = ctx.createBuffer(1, 1, 22050);
        var s = ctx.createBufferSource();
        s.buffer = silentBuf;
        s.connect(ctx.destination);
        if (s.start) s.start(0); else if (s.noteOn) s.noteOn(0);
        audioUnlocked = true;
        audioDiag.unlocks = (audioDiag.unlocks || 0) + 1;
      } catch (e21) {}
    }
    decodeAllPending();
    /* 디코딩 오류가 있으면 첫 1회만 조용한 토스트로 알림 (오디오 진단) */
    if (audioDiag.errors > 0 && !audioDiag.warned) {
      audioDiag.warned = true;
      toast('🔇 음성 클립 일부를 못 읽었어요 · ' + audioDiagText());
    }
  }
  function playClip(key, delayMs) {
    if (!state.settings.sound) return false;
    var delaySec = (delayMs > 0 ? delayMs : 0) / 1000;
    if (decodedClips[key]) return playDecodedClip(key, delaySec);
    var ctx = ensureAudio();
    if (ctx) {
      if ((clipTries[key] || 0) >= 5) return false; /* 디코딩 5회 실패 → TTS 폴백 */
      /* 아직 디코딩 중이면 끝나는 즉시 재생 (첫 터치 직후 첫 클릭 대비) */
      pendingQueue.push({ key: key, at: Date.now(), d: delaySec });
      if (pendingQueue.length > 12) pendingQueue.shift();
      decodeAllPending();
      if (decodedClips[key]) return playDecodedClip(key, delaySec);
      return true;
    }
    /* Web Audio 자체를 못 쓰는 브라우저만 기존 <audio> 폴백 */
    var a = clipEls[key];
    if (!a) return false;
    try {
      if (delayMs > 0) {
        setTimeout(function () { try { a.pause(); var p0 = a.play(); if (p0 && p0.catch) p0.catch(function () {}); } catch (e0) {} }, delayMs);
        return true;
      }
      try { a.pause(); } catch (e22) {}
      try { if (a.readyState > 0) a.currentTime = 0; } catch (e23) {}
      a.muted = false;
      var p = a.play();
      if (p && p.catch) p.catch(function () {});
      return true;
    } catch (e24) { return false; }
  }
  function voiceLine(text) {
    if (!state.settings.sound || !state.settings.tts) return;
    var key = LINE_CLIPS[text];
    if (key && (decodedClips[key] || clipEls[key])) {
      if (playClip(key)) return;
    }
    speak(text);
  }

  /* ---------------- toast / stars ---------------- */
  var toastTimer = null;
  var toastActionFn = null;
  function toast(msg, opts) {
    var t = id('toast');
    if (!t) return;
    if (toastTimer) clearTimeout(toastTimer);
    opts = opts || {};
    if (opts.actionLabel && typeof opts.onAction === 'function') {
      toastActionFn = opts.onAction;
      t.innerHTML = '<span class="toast-in"><span class="toast-msg">' + esc(msg) + '</span><button type="button" class="toast-act" id="toastAct">' + esc(opts.actionLabel) + '</button></span>';
      addClass(t, 'on'); addClass(t, 'has-action');
      toastTimer = setTimeout(function () { removeClass(id('toast'), 'on'); removeClass(id('toast'), 'has-action'); toastActionFn = null; }, opts.duration || 6000);
    } else {
      toastActionFn = null;
      t.innerHTML = '<span class="toast-in">' + esc(msg) + '</span>';
      addClass(t, 'on'); removeClass(t, 'has-action');
      toastTimer = setTimeout(function () { removeClass(id('toast'), 'on'); }, opts.duration || 2400);
    }
  }
  function starBurst(x, y) {
    var ico = ['star', 'sparkle', 'heart', 'star'];
    for (var i = 0; i < 7; i++) {
      var s = document.createElement('span');
      s.className = 'star-fly';
      s.innerHTML = FD.icon(ico[i % 4], 22);
      s.style.left = (x + (Math.random() * 70 - 35)) + 'px';
      s.style.top = (y + (Math.random() * 14 - 7)) + 'px';
      s.style.animationDelay = (i * 45) + 'ms';
      document.body.appendChild(s);
      (function (node) { setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 1400); })(s);
    }
  }

  /* ---------------- dial SVG (24h 하루 동그리 시계) ---------------- */
  function polar(cx, cy, r, deg) {
    var a = deg * Math.PI / 180;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  }
  function arcPath(cx, cy, R, RIN, a0, a1) {
    var span = a1 - a0;
    if (span <= 0.05) return '';
    if (span >= 359.5) {
      return 'M ' + cx + ' ' + (cy - R) + ' A ' + R + ' ' + R + ' 0 1 1 ' + (cx - 0.01) + ' ' + (cy - R) +
        ' L ' + (cx - 0.01) + ' ' + (cy - RIN) + ' A ' + RIN + ' ' + RIN + ' 0 1 0 ' + cx + ' ' + (cy - RIN) + ' Z';
    }
    var b0 = a0 + 0.7, b1 = a1 - 0.7;
    if (b1 <= b0) { b0 = a0; b1 = a1; }
    var p0 = polar(cx, cy, R, b0), p1 = polar(cx, cy, R, b1), p2 = polar(cx, cy, RIN, b1), p3 = polar(cx, cy, RIN, b0);
    var large = (b1 - b0) > 180 ? 1 : 0;
    return 'M ' + p0[0].toFixed(2) + ' ' + p0[1].toFixed(2) + ' A ' + R + ' ' + R + ' 0 ' + large + ' 1 ' + p1[0].toFixed(2) + ' ' + p1[1].toFixed(2) +
      ' L ' + p2[0].toFixed(2) + ' ' + p2[1].toFixed(2) + ' A ' + RIN + ' ' + RIN + ' 0 ' + large + ' 0 ' + p3[0].toFixed(2) + ' ' + p3[1].toFixed(2) + ' Z';
  }
  function dialSVG(kid) {
    return FD.dialSVG(kid, kid.routines, new Date());
  }

  /* ---------------- render: tabs / board / family ---------------- */
  /* 보기 토글 [둘 다 | 첫째 | 둘째] — 기기별 저장 · 한 아이만 골라 크게 보기 */
  function renderViewBar() {
    var bar = id('viewBar');
    if (!bar) { updateLayoutBtn(); return; }
    if (!viewModeValid(viewMode)) { viewMode = 'all'; saveViewMode(); }
    if (state.kids.length < 2) { bar.innerHTML = ''; bar.style.display = 'none'; return; }
    bar.style.display = '';
    var momOn = state.ui.activeTab === 'mom';
    var famOn = state.ui.activeTab === 'family';
    var allOn = viewMode === 'all' && !momOn && !famOn;
    var h = '<span class="vb-lbl">' + FD.icon('eyes', 15) + ' 보기</span><span class="vb-seg" role="tablist" aria-label="아이 보기 선택">';
    h += '<button type="button" class="vbbtn vb-all' + (allOn ? ' on' : '') + '" data-view="all" role="tab" aria-selected="' + (allOn ? 'true' : 'false') + '">' + (state.kids.length === 2 ? '둘 다' : '전체') + '</button>';
    for (var i = 0; i < state.kids.length; i++) {
      var k = state.kids[i], on = viewMode === k.id && !momOn && !famOn;
      h += '<button type="button" class="vbbtn vb-kid' + (on ? ' on' : '') + '" data-view="' + esc(k.id) + '" role="tab" aria-selected="' + (on ? 'true' : 'false') + '"><span class="vb-av" aria-hidden="true">' + FD.iconFromEmoji(k.avatar || '', 15) + '</span>' + esc(k.name) + '</button>';
    }
    /* 세로·폰 전용 통합 탭 (가로에선 CSS로 숨김): 가족·엄마 탭을 이 한 줄에 합쳐 중복 탭 제거 */
    h += '<button type="button" class="vbbtn vb-mom' + (momOn ? ' on' : '') + '" data-view="mom" role="tab" aria-selected="' + (momOn ? 'true' : 'false') + '"><span class="vb-av" aria-hidden="true">' + FD.icon('mom', 15) + '</span>엄마</button>';
    h += '<button type="button" class="vbbtn vb-fam' + (famOn ? ' on' : '') + '" data-view="family" role="tab" aria-selected="' + (famOn ? 'true' : 'false') + '"><span class="vb-av" aria-hidden="true">' + FD.icon('home', 15) + '</span>가족</button>';
    h += '</span>';
    bar.innerHTML = h;
  }
  function applyViewMode() {
    var board = id('board');
    if (!board) return;
    var single = viewMode !== 'all' && viewModeValid(viewMode);
    toggleClass(board, 'view-single', single);
    if (document.body) toggleClass(document.body, 'view-single-on', single);
    board.setAttribute('data-view', single ? viewMode : 'all');
    var cols = qsa('#board .kidcol');
    for (var i = 0; i < cols.length; i++) toggleClass(cols[i], 'view-on', single && attr(cols[i], 'data-kid') === viewMode);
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
      var back = (state.ui.lastTab && kidById(state.ui.lastTab)) ? state.ui.lastTab : (state.kids[0] ? state.kids[0].id : 'k1');
      state.ui.activeTab = back;
    }
    saveLocal();
    renderTabs(); renderBoard(); renderSupplies(); renderFamilyPanel(); renderMomPanel(); renderFamilyBar(); updateDynamic(new Date());
  }

  function renderTabs() {
    var box = id('kidTabs');
    if (!box) { updateLayoutBtn(); return; }
    if (state.ui.activeTab !== 'family' && state.ui.activeTab !== 'mom' && !kidById(state.ui.activeTab)) {
      state.ui.activeTab = state.kids[0] ? state.kids[0].id : 'family';
    }
    var h = '';
    for (var i = 0; i < state.kids.length; i++) {
      var k = state.kids[i];
      var c = KID_COLORS[k.color] || KID_COLORS.butter;
      var on = state.ui.activeTab === k.id;
      h += '<button type="button" class="tab' + (on ? ' on' : '') + '" data-tab="' + esc(k.id) + '"' + (on ? ' style="background-color:' + c.main + '"' : '') + '><span class="tab-av">' + FD.iconFromEmoji(k.avatar, 17) + '</span> ' + esc(k.name) + '</button>';
    }
    var onFam = state.ui.activeTab === 'family';
    h += '<button type="button" class="tab' + (onFam ? ' on' : '') + '" data-tab="family"' + (onFam ? ' style="background-color:#F6DA7F"' : '') + '><span class="tab-av">' + FD.icon('home', 17) + '</span> 가족</button>';
    box.innerHTML = h;
    renderViewBar();
  }

  function routRowHTML(r) {
    var cat = r.category || FD.inferCategory(r.title);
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
        '<span class="rt-meta"><span class="rt-min">' + (parseInt(r.min, 10) || 0) + '분</span><span class="rt-timer" hidden>00:00</span></span>' +
        '<span class="rt-btns">' +
          '<button class="rt-undo" type="button" data-act="undo" aria-label="' + esc(r.title) + ' 완료 취소" title="완료 취소 (포인트도 차감)"><span class="rt-lbl">↩ 취소</span></button>' +
          '<button class="rt-act rt-todo" type="button" data-act="start" aria-label="' + esc(r.title) + ' 시작"><span class="rt-lbl">' + FD.icon('play', 13) + ' START</span></button>' +
        '</span>' +
      '</div>' +
      '<i class="rt-bar"><b></b></i>' +
      '</li>';
  }

  function actGridHTML(kid, kidIdx) {
    var tk = todayKey();
    var tb = FD.bookCounts(kid, tk);
    var al = actLabelsOf(kid);
    var isFirst = (kidIdx || 0) === 0;
    var row2 = '';
    if (isFirst) {
      var arN = learnOf(kid, tk, 'ar'), calcN = learnOf(kid, tk, 'calc');
      row2 = '<button type="button" class="actbtn act-learn act-ar" data-learn="ar" data-kid="' + esc(kid.id) + '" aria-label="' + esc(kid.name + ' ' + al.ar + ' 개수 기록') + '">' +
          '<span class="act-ico" aria-hidden="true">' + FD.icon('ar', 24) + '</span>' +
          '<span class="act-txt"><span class="act-head"><b class="act-title">' + esc(al.ar) + '</b><span class="act-pts' + (arN > 0 ? ' on' : '') + '" data-learn-earn="ar">+' + (arN * 1) + 'P</span></span><span class="act-sub">오늘 <b data-learn-today="ar">' + arN + '</b>개 (권당 +1P)</span></span>' +
        '</button>' +
        '<button type="button" class="actbtn act-learn act-calc" data-learn="calc" data-kid="' + esc(kid.id) + '" aria-label="' + esc(kid.name + ' ' + al.calc + ' 개수 기록') + '">' +
          '<span class="act-ico" aria-hidden="true">' + FD.icon('calc', 24) + '</span>' +
          '<span class="act-txt"><span class="act-head"><b class="act-title">' + esc(al.calc) + '</b><span class="act-pts' + (calcN > 0 ? ' on' : '') + '" data-learn-earn="calc">+' + (calcN * 5) + 'P</span></span><span class="act-sub">오늘 <b data-learn-today="calc">' + calcN + '</b>개 (클리어 +5P)</span></span>' +
        '</button>';
    } else {
      var tks = ['video', 'todo'];
      for (var k = 0; k < tks.length; k++) {
        var key = tks[k], spec = TOGGLE_KINDS[key], on = toggleOn(kid, tk, key), tgm = toggleMinOf(kid, tk, key);
        row2 += '<button type="button" class="actbtn act-toggle act-' + key + (on ? ' on' : '') + '" data-toggle="' + key + '" data-kid="' + esc(kid.id) + '" data-toggle-open="1" aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + esc(kid.name + ' ' + (al[key] || spec.label) + ' 오늘 O/X · 오늘 총 몇 분 기록') + '">' +
          '<span class="act-ico" aria-hidden="true">' + FD.icon(spec.icon, 24) + '</span>' +
          '<span class="act-txt"><span class="act-head"><b class="act-title">' + esc(al[key] || spec.label) + '</b><span class="act-pts act-ox' + (on ? ' on' : '') + '" data-toggle-pill="' + key + '" aria-hidden="true">' + (on ? 'O' : 'X') + '</span></span><span class="act-sub">오늘 총 <b data-toggle-total="' + key + '">' + tgm + '</b>분</span></span>' +
        '</button>';
      }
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
    var st = routineState(kid, new Date());
    var pct = st.total ? Math.round(st.doneCount / st.total * 100) : 0;
    var cls = 'kidcol kc-' + (KID_COLORS[kid.color] ? kid.color : 'butter') + (state.ui.activeTab === kid.id ? ' active' : '');
    var rows = '';
    for (var i = 0; i < st.sorted.length; i++) rows += routRowHTML(st.sorted[i]);
    var sch = (kid.schedule || []).slice(0);
    sch.sort(function (a, b) { return toMin(a.time) - toMin(b.time); });
    /* V1.6: 2행 시간표 — 1행 시간 / 2행 일정 이름 (한 일정 = 한 열, 세로 얇은 선 구분) */
    var schHtml = '';
    if (sch.length) {
      var trT = '', trN = '';
      for (var j = 0; j < sch.length; j++) {
        trT += '<td class="sch-c sch-t" data-sid="' + esc(sch[j].id) + '">' + esc(sch[j].time) + '</td>';
        trN += '<td class="sch-c sch-n sl" data-sid="' + esc(sch[j].id) + '">' + esc(sch[j].text) + '</td>';
      }
      schHtml = '<table class="schtbl" data-slist><tbody><tr class="sch-row-t">' + trT + '</tr><tr class="sch-row-n">' + trN + '</tr></tbody></table>';
    }
    return '<section class="' + cls + '" data-kid="' + esc(kid.id) + '">' +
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
          '<ul class="rlist" data-rlist>' + (rows || '<li class="routine-empty">오늘 등록된 루틴이 없어요. 부모 설정에서 추가해 주세요.</li>') + '</ul>' +
        '</div>' +
      '</div>' +
      actGridHTML(kid, kidIdx || 0) +
      '</section>';
  }

  function renderBoard() {
    var board = id('board');
    if (!board) return;
    var nk = Math.min(4, Math.max(1, state.kids.length));
    board.setAttribute('data-nk', String(nk));
    var h = '';
    for (var i = 0; i < state.kids.length; i++) h += kidCardHTML(state.kids[i], i);
    board.innerHTML = h;
    applyViewMode();
    paintHeaderMode(todayKey());
  }

  function renderFamilyBar() {
    var bar = id('familyBar');
    if (!bar) return;
    var memo = trimStr(state.family.memo || '');
    var days = state.family.ddays.slice(0);
    days.sort(function (a, b) { return String(a.date || '9999') < String(b.date || '9999') ? -1 : 1; });
    var h = '<button type="button" class="fb-mom" id="momPreview" data-open-mom title="엄마 다음 일정 · 눌러서 엄마 일정 보기" aria-label="엄마 다음 일정 보기"><span class="fb-mom-lbl">' + FD.icon('mom', 14) + ' 다음 일정</span><span class="fb-mom-sep">·</span><span class="fb-mom-txt">' + iconLeadHTML(momPreviewText(new Date())) + '</span></button>' +
      '<div class="fb-days">';
    for (var i = 0; i < days.length; i++) {
      var info = ddayInfo(days[i].date);
      h += '<span class="dday ' + info.cls + '"><span>' + FD.iconFromEmoji(days[i].emoji || '📌', 14) + ' ' + esc(days[i].label) + '</span><b>' + info.txt + '</b></span>';
    }
    h += '</div>';
    bar.innerHTML = h;
  }

  function renderFamilyPanel() {
    var p = id('familyPanel');
    if (!p) return;
    var isFam = state.ui.activeTab === 'family';
    toggleClass(p, 'show', isFam);
    p.hidden = !isFam;
    var appEl = id('app');
    if (appEl) toggleClass(appEl, 'fam-active', isFam);
    if (!isFam) return;
    var memo = trimStr(state.family.memo || '');
    var days = state.family.ddays.slice(0);
    days.sort(function (a, b) { return String(a.date || '9999') < String(b.date || '9999') ? -1 : 1; });
    var h = '<div class="fp-card"><h3>' + FD.icon('pin', 18) + ' 이번 주 메모 · 준비물</h3><p class="fp-memo">' + esc(memo || '아직 메모가 없어요. 설정 > 가족에서 적어 주세요.') + '</p></div>' +
      '<div class="fp-card"><h3>' + FD.icon('hourglass', 18) + ' D-day</h3>';
    if (days.length) {
      for (var i = 0; i < days.length; i++) {
        var inf = ddayInfo(days[i].date);
        h += '<div class="fp-dday ' + inf.cls + '"><span>' + FD.iconFromEmoji(days[i].emoji || '📌', 14) + ' ' + esc(days[i].label) + '</span><b>' + inf.txt + '</b></div>';
      }
    } else {
      h += '<p class="fp-memo">아직 D-day가 없어요.</p>';
    }
    h += '</div>' +
      '<button type="button" class="fp-btn" data-open-settings="family">' + FD.icon('gear', 15) + ' 가족 메모 · D-day 편집</button>' +
      '<p class="fp-tip">이 화면은 거실 태블릿에 띄워 두고 아이가 직접 루틴을 시작·완료해요.</p>';
    p.innerHTML = h;
  }

  /* ---------------- render: 🎒 하루일정&준비물 표 (월~일 7일) ---------------- */
  var supEdit = null;

  function supRowRef(kidId, sid) {
    var rows = (state.supplies && state.supplies[kidId]) || [];
    return findById(rows, sid);
  }
  function supLabInnerHTML(kidId, row) {
    return '<button type="button" class="sup-badge sup-b-' + supLabelTone(row.label) + '" data-sup-label aria-label="' + esc(row.label) + ' 줄 이름 바꾸기" title="눌러서 줄 이름 바꾸기">' + esc(row.label) + '</button>';
  }
  function supAria(kid, row, day, val) {
    return (kid ? kid.name : '') + ' ' + row.label + ' ' + SUPPLY_DAY_KO[day] + '요일 ' + (val ? val + ' · 눌러서 수정' : '비어 있음 · 눌러서 입력');
  }
  function supWeek() { return FD.weekDates(new Date()); }
  function supLinkedRoutine(kid, rowId) {
    if (!kid || Object.prototype.toString.call(kid.routines) !== '[object Array]') return null;
    for (var i = 0; i < kid.routines.length; i++) {
      if (kid.routines[i].linkedSupplyId && kid.routines[i].linkedSupplyId === rowId) return kid.routines[i];
    }
    return null;
  }
  function supCheckState(kid, row, day, week, dateKeyOpt) {
    var linked = supLinkedRoutine(kid, row.id);
    if (linked) return { checked: isDone(linked, todayKey()), linked: linked, dateKey: todayKey(), key: '' };
    var w = week || supWeek(), ent = null, i;
    for (i = 0; i < w.length; i++) { if (w[i].dayKey === day) ent = w[i]; }
    var dateKey = dateKeyOpt || (ent ? ent.dateKey : todayKey());
    var key = kid.id + '|' + row.id + '|' + day;
    var c = state.supChecks[dateKey] && state.supChecks[dateKey][key];
    var u = state.supUnchecks[dateKey] && state.supUnchecks[dateKey][key];
    return { checked: !!(c && !(u && u > c)), linked: null, dateKey: dateKey, key: key };
  }
  function toggleSupCheck(kidId, sid, day, dateKeyOpt) {
    var kid = kidById(kidId);
    if (!kid) return;
    var row = supRowRef(kidId, sid);
    if (!row) return;
    var linked = supLinkedRoutine(kid, row.id);
    if (linked) { toggleDone(kidId, linked.id, null); return; }
    var week = supWeek(), ent = null, i;
    for (i = 0; i < week.length; i++) { if (week[i].dayKey === day) ent = week[i]; }
    var dateKey = dateKeyOpt || (ent ? ent.dateKey : todayKey());
    var key = kidId + '|' + sid + '|' + day;
    var stt = supCheckState(kid, row, day, week, dateKey);
    if (!state.supChecks[dateKey]) state.supChecks[dateKey] = {};
    if (!state.supUnchecks[dateKey]) state.supUnchecks[dateKey] = {};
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
    var val = trimStr(row[day] || '');
    var stt = supCheckState(kid, row, day, supWeek(), attr(el, 'data-date') || '');
    removeClass(el, 'editing');
    toggleClass(el, 'has-val', !!val);
    toggleClass(el, 'checked', !!stt.checked);
    toggleClass(el, 'linked', !!stt.linked);
    el.setAttribute('aria-label', supAria(kid, row, day, val) + (stt.checked ? ' · 완료됨' : ''));
    el.setAttribute('aria-checked', stt.checked ? 'true' : 'false');
    /* V1.5.12 (sw v33): 7일 표 모달 칸은 수정 저장 뒤에도 ◯ 완료 체크 버튼을 다시 그려 둔다 */
    var inModalSup = !!(el && el.parentNode && closestEl(el, '#supModal'));
    var chkSup = (inModalSup && (val || stt.linked))
      ? '<button type="button" class="sup-chk' + (stt.checked ? ' on' : '') + '" data-sup-chk="1" aria-pressed="' + (stt.checked ? 'true' : 'false') + '" aria-label="' + esc(row.label + ' ' + SUPPLY_DAY_KO[day] + ' 완료 체크') + '">' + (stt.checked ? '✓' : '') + '</button>'
      : '';
    el.innerHTML = chkSup + '<span class="sup-txt">' + esc(val) + '</span>';
  }
  function paintSupLabel(el, kidId, row) {
    removeClass(el, 'editing');
    el.innerHTML = supLabInnerHTML(kidId, row);
  }

  function supSummaryHTML(week) {
    var now = new Date();
    var tk = todayKey(now);
    var tom = todayKey(FD.addDays(now, 1));
    function block(dateKey, isTom) {
      var d = FD.dateFromKey(dateKey);
      var dk = FD.dayKeyOfDate(d);
      var kidsHTML = '';
      for (var i = 0; i < state.kids.length; i++) {
        var kid = state.kids[i];
        var syn = FD.synthesize(kid, dateKey, state.settings.scheduleMode, state.family);
        var total = syn.items.length, doneN = 0, j;
        for (j = 0; j < syn.items.length; j++) { if (isDone(syn.items[j], dateKey)) doneN++; }
        var sup = [];
        var rows = (state.supplies && state.supplies[kid.id]) || [];
        for (j = 0; j < rows.length; j++) { var v = trimStr(rows[j][dk] || ''); if (v) sup.push((rows[j].label || '준비물') + ': ' + v); }
        kidsHTML += '<span class="ss-kid" data-ss-kid="' + esc(kid.id) + '"><span class="ss-av">' + FD.iconFromEmoji(kid.avatar || '🐰', 14) + '</span><b class="ss-name">' + esc(kid.name) + '</b> ' +
          '<span class="ss-r">루틴 ' + total + ' <small>(남음 ' + (total - doneN) + ')</small></span>' +
          (sup.length ? '<span class="ss-sup">' + esc(sup.join(' · ')) + '</span>' : '<span class="ss-sup none">등록된 일정·준비물 없음</span>') + '</span>';
      }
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
    var h = '<div class="sup-scroll"><table class="sup-table">' +
      '<colgroup><col class="c-kid"><col class="c-lab">' + '<col class="c-day"><col class="c-day"><col class="c-day"><col class="c-day"><col class="c-day"><col class="c-day"><col class="c-day">' + '</colgroup>' +
      '<thead><tr>' +
        '<th class="sup-corner" colspan="2" scope="col" aria-label="아이 · 구분"></th>';
    for (var i = 0; i < week.length; i++) {
      var wd = week[i];
      h += '<th scope="col" class="sup-dayh' + (wd.isToday ? ' today' : '') + '" data-day="' + wd.dayKey + '">' + wd.ko + '</th>';
    }
    h += '</tr></thead><tbody>';
    for (var ki = 0; ki < state.kids.length; ki++) {
      var kid = state.kids[ki];
      var rows = supDisplayRows(kid);
      var span = Math.max(1, rows.length);
      var c = KID_COLORS[kid.color] || KID_COLORS.butter;
      for (var ri = 0; ri < rows.length; ri++) {
        var row = rows[ri];
        var kidSep = ki > 0 && ri === 0;
        h += '<tr class="sup-row' + (kidSep ? ' kid-sep' : '') + '" data-kid="' + esc(kid.id) + '" data-sid="' + esc(row.id) + '">';
        if (ri === 0) {
          h += '<th class="sup-kid" scope="rowgroup" rowspan="' + span + '" data-kid="' + esc(kid.id) + '" style="border-left-color:' + c.main + '">' +
            '<span class="sup-kid-in"><span class="sup-av" aria-hidden="true">' + FD.iconFromEmoji(kid.avatar || '🐰', 16) + '</span><span class="sup-kname">' + esc(kid.name) + '</span></span>' +
            '</th>';
        }
        h += '<th class="sup-lab" scope="row" data-kid="' + esc(kid.id) + '" data-sid="' + esc(row.id) + '">' + supLabInnerHTML(kid.id, row) + '</th>';
        for (var di = 0; di < SUPPLY_DAYS.length; di++) {
          var dd = SUPPLY_DAYS[di];
          var val = trimStr(row[dd] || '');
          var stt = supCheckState(kid, row, dd, week);
          var entD = null;
          for (var wei = 0; wei < week.length; wei++) { if (week[wei].dayKey === dd) entD = week[wei]; }
          h += '<td class="sup-cell' + (dd === todayCol ? ' today' : '') + (val ? ' has-val' : '') + (stt.checked ? ' checked' : '') + (stt.linked ? ' linked' : '') + '" data-kid="' + esc(kid.id) + '" data-sid="' + esc(row.id) + '" data-day="' + dd + '" data-date="' + esc(entD ? entD.dateKey : '') + '" data-checked="' + (stt.checked ? '1' : '0') + '"' + (stt.linked ? ' data-linked="' + esc(stt.linked.id) + '"' : '') + ' tabindex="0" role="button" aria-checked="' + (stt.checked ? 'true' : 'false') + '" aria-label="' + esc(supAria(kid, row, dd, val)) + '">' +
            ((val || stt.linked) ? '<button type="button" class="sup-chk' + (stt.checked ? ' on' : '') + '" data-sup-chk="1" aria-pressed="' + (stt.checked ? 'true' : 'false') + '" aria-label="' + esc(row.label + ' ' + SUPPLY_DAY_KO[dd] + ' 완료 체크') + '">' + (stt.checked ? '✓' : '') + '</button>' : '') +
            '<span class="sup-txt">' + esc(val) + '</span>' +
            '</td>';
        }
        h += '</tr>';
      }
    }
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
    var l = String((row && row.label) || '').replace(/\s+/g, '');
    return l === '학교일정' || l === '학원';
  }
  function supDisplayRows(kid) {
    var rows = (state.supplies && state.supplies[kid.id]) || [];
    var a = null, b = null, rest = [], out = [], i;
    for (i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (!r || supRowHidden(r)) continue;
      var l = String(r.label || '').replace(/\s+/g, '');
      if (l === '복장' && !a) { a = r; continue; }
      if (l === '준비물' && !b) { b = r; continue; }
      rest.push(r);
    }
    if (a) out.push(a);
    if (b) out.push(b);
    for (i = 0; i < rest.length; i++) out.push(rest[i]);
    return out;
  }
  function supKidCardHTML(kid, t, week) {
    var c = KID_COLORS[kid.color] || KID_COLORS.butter;
    var rows = supDisplayRows(kid);
    var h = '<div class="sup-kcard" data-kid="' + esc(kid.id) + '" data-sup-kcard style="border-top-color:' + c.main + '">' +
      '<button type="button" class="sup-kcard-head" data-sup-open-table aria-label="' + esc(kid.name) + ' 복장·준비물 7일 표 열기">' +
        '<span class="sup-av" aria-hidden="true">' + FD.iconFromEmoji(kid.avatar || '🐰', 16) + '</span><b class="sup-kname">' + esc(kid.name) + '</b>' +
        '<span class="sup-edit-ico" aria-hidden="true">' + FD.icon('pencil', 11) + '</span>' +
      '</button><div class="sup-krows">';
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var val = trimStr(row[t.dayKey] || '');
      var stt = supCheckState(kid, row, t.dayKey, week, t.dateKey);
      var lblKey = String(row.label || '').replace(/\s+/g, '');
      var rkind = lblKey === '복장' ? 'bok' : (lblKey === '준비물' ? 'jun' : 'etc');
      h += '<div class="sup-krow sup-kr-' + rkind + '" data-sid="' + esc(row.id) + '">' +
        '<span class="sup-badge sup-b-' + supLabelTone(row.label) + '" title="' + esc(row.label) + '">' + esc(row.label) + '</span>' +
        '<div class="sup-cell' + (val ? ' has-val' : '') + (stt.checked ? ' checked' : '') + (stt.linked ? ' linked' : '') + '" data-kid="' + esc(kid.id) + '" data-sid="' + esc(row.id) + '" data-day="' + esc(t.dayKey) + '" data-date="' + esc(t.dateKey) + '" data-checked="' + (stt.checked ? '1' : '0') + '"' + (stt.linked ? ' data-linked="' + esc(stt.linked.id) + '"' : '') + ' tabindex="0" role="button" aria-checked="' + (stt.checked ? 'true' : 'false') + '" aria-label="' + esc(supAria(kid, row, t.dayKey, val)) + '">' +
          /* V1.6 (sw v23): 동그라미 체크(◯) 없이 글씨만 — 가로폭 넓게 */
          '<span class="sup-txt">' + esc(val) + '</span>' +
        '</div></div>';
    }
    return h + '</div></div>';
  }

  function renderSupplies() {
    var p = id('suppliesPanel');
    if (!p) return;
    /* V1.5.12 (sw v33): 다시 그리기 전에 편집 중인 칸이 있으면 버리지 않고 먼저 저장 */
    if (supEdit) { var pendingSup = supEdit; supEdit = null; commitSupEdit(pendingSup); }
    var now = new Date();
    var tk = todayKey(now);
    var week = supWeek();
    var todayCol = FD.dayKeyOfDate(now), i;
    for (i = 0; i < week.length; i++) { if (week[i].isToday) todayCol = week[i].dayKey; }
    var modeInfo = FD.resolveMode(tk, state.settings.scheduleMode, state.family);
    var t = supAutoTarget(now);
    p.setAttribute('data-daykey', tk);
    p.setAttribute('data-todaycol', todayCol);
    p.setAttribute('data-schedule-mode', state.settings.scheduleMode);
    p.setAttribute('data-mode-label', modeInfo.label);
    p.setAttribute('data-autoday', t.dateKey);
    p.setAttribute('data-autotom', t.tom ? '1' : '0');
    /* V1.5.12 (sw v33): 실제 3컬럼(가로 900px+) 여부를 기록 — 예전엔 항상 true라서
       폰(세로)에서 키보드가 올라와 resize 가 나면 onOrient 가 renderSupplies 를 불러
       인라인 입력칸을 통째로 지웠다(수정 즉시 사라짐 버그) */
    supWideLast = supLandscape();
    removeClass(p, 'collapsed');
    addClass(p, 'sup-wide');
    var cards = '';
    for (i = 0; i < state.kids.length && i < 4; i++) cards += supKidCardHTML(state.kids[i], t, week);
    /* V1.6 (sw v23): 헤더 한 줄 — [복장 & 준비물] + [오늘/내일 수 12/23 배지] + [7일 표]
       모드·전환 시각 안내는 날짜 배지 툴팁으로 (둘째 줄 제거) */
    var supTip = modeInfo.label + ' · ' + (state.settings.tomorrowFrom || '13:00') + '부터 내일';
    var h = '<div class="sup-head">' +
      '<span class="sup-title">' + FD.icon('backpack', 16) + ' 복장&amp;준비물</span>' +
      '<span class="mode-badge' + (modeInfo.autoWhy === 'holiday' ? ' b-hol' : (modeInfo.autoWhy === 'vacation' ? ' b-vac' : '')) + '" data-mode-badge title="' + esc('오늘의 일정 모드' + (modeInfo.autoWhy === 'holiday' ? ' · ' + (modeInfo.holidayLabel || '공휴일') : (modeInfo.autoWhy === 'vacation' ? ' · ' + (modeInfo.vacationLabel || '방학') + ' 기간' : ''))) + '">' + esc(modeInfo.label) + '</span>' +
      '<span class="sup-daywrap" title="' + esc(supTip) + '">' + supDayBadgeHTML(t) + '</span>' +
      '<button type="button" class="sup-toggle sup-open-table" data-sup-open-table aria-label="복장&amp;준비물 7일 표 열기" aria-haspopup="dialog">' + FD.icon('calendar', 13) + ' 7일 표</button>' +
      '</div>' +
      '<div class="sup-kcards">' + cards + '</div>';
    p.innerHTML = h;
    var mm = id('supModal'), mb = id('supModalBody');
    if (mm && mb) {
      mb.innerHTML = supTableHTML(week, todayCol);
      mm.hidden = !supModalOpen;
    }
  }

  function openSupEditor(el, kind, kidId, sid, day) {
    if (!isMomMode()) return;
    if (supEdit) { var prev = supEdit; supEdit = null; commitSupEdit(prev); }
    var row = supRowRef(kidId, sid);
    if (!row) return;
    var orig = kind === 'label' ? String(row.label || '') : String(row[day] || '');
    var input = document.createElement('input');
    input.type = 'text';
    input.className = 'sup-input' + (kind === 'label' ? ' sup-input-lab' : '');
    input.maxLength = kind === 'label' ? 12 : 24;
    input.value = orig;
    input.setAttribute('aria-label', kind === 'label' ? '줄 이름' : (SUPPLY_DAY_KO[day] + '요일 준비물'));
    el.innerHTML = '';
    el.appendChild(input);
    addClass(el, 'editing');
    supEdit = { el: el, kind: kind, kidId: kidId, sid: sid, day: day, input: input };
    input.focus();
    try { input.select(); } catch (e19) {}
    input.addEventListener('keydown', function (ev) {
      ev.stopPropagation();
      if (ev.key === 'Enter' || ev.keyCode === 13) {
        if (ev.preventDefault) ev.preventDefault();
        commitSupEdit();
        try { input.blur(); } catch (e20) {}
        setTimeout(syncFlushPending, 40);
      } else if (ev.key === 'Escape' || ev.keyCode === 27) {
        if (ev.preventDefault) ev.preventDefault();
        cancelSupEdit();
        setTimeout(syncFlushPending, 40);
      }
    });
    input.addEventListener('blur', function () { if (supEdit && supEdit.input === input) commitSupEdit(); setTimeout(syncFlushPending, 40); });
    input.addEventListener('click', function (ev) { ev.stopPropagation(); });
  }
  function cancelSupEdit() {
    if (!supEdit) return;
    var ctx = supEdit;
    supEdit = null;
    var row = supRowRef(ctx.kidId, ctx.sid);
    if (!row) { renderSupplies(); return; }
    if (ctx.kind === 'label') paintSupLabel(ctx.el, ctx.kidId, row);
    else paintSupCell(ctx.el, kidById(ctx.kidId), row, ctx.day);
  }
  function commitSupEdit(ctx) {
    ctx = ctx || supEdit;
    if (!ctx) return;
    if (ctx === supEdit) supEdit = null;
    var row = supRowRef(ctx.kidId, ctx.sid);
    if (!row) { renderSupplies(); return; }
    var raw = trimStr(ctx.input.value || '');
    if (ctx.kind === 'label') {
      var v = raw.slice(0, 12) || '메모';
      var changed = v !== row.label;
      if (changed) { row.label = v; row.labelU = Date.now(); row.u = row.labelU; touch(); }
      paintSupLabel(ctx.el, ctx.kidId, row);
    } else {
      var v2 = raw.slice(0, 24);
      var changed2 = v2 !== String(row[ctx.day] || '');
      if (changed2) {
        row[ctx.day] = v2;
        if (!row.du) row.du = {};
        row.du[ctx.day] = Date.now();
        row.u = row.du[ctx.day];
        touch();
      }
      paintSupCell(ctx.el, kidById(ctx.kidId), row, ctx.day);
    }
    refreshSupSummary();
  }
  function addSupplyRow(kidId) {
    var kid = kidById(kidId);
    if (!kid) return;
    if (!state.supplies[kidId]) state.supplies[kidId] = [];
    var rows = state.supplies[kidId];
    if (rows.length >= SUPPLY_MAX_ROWS) { toast('준비물 줄은 아이당 최대 ' + SUPPLY_MAX_ROWS + '개까지예요'); return; }
    rows.push({ id: uid('sp'), label: '메모', mon: '', tue: '', wed: '', thu: '', fri: '', sat: '', sun: '', u: Date.now(), du: {} });
    touch();
    renderSupplies();
    if (settingsUI.open && settingsUI.tab === 'kids') renderSettingsTab(true);
    toast('＋ ' + kid.name + ' 줄을 추가했어요. 줄 이름을 눌러 바꿀 수 있어요');
  }
  function deleteSupplyRow(kidId, sid) {
    var rows = state.supplies && state.supplies[kidId];
    if (!rows) return;
    if (rows.length <= 1) { toast('줄은 최소 1개는 남겨 주세요'); return; }
    var row = findById(rows, sid);
    if (!row) return;
    var filled = false;
    for (var i = 0; i < SUPPLY_DAYS.length; i++) { if (trimStr(row[SUPPLY_DAYS[i]] || '')) filled = true; }
    if (filled && !window.confirm('"' + row.label + '" 줄을 지울까요? 적어 둔 내용도 함께 지워져요.')) return;
    var out = [];
    for (var j = 0; j < rows.length; j++) { if (rows[j].id !== sid) out.push(rows[j]); }
    state.supplies[kidId] = out;
    state.tombstones['supply:' + sid] = Date.now();
    for (var ki = 0; ki < state.kids.length; ki++) {
      var kk = state.kids[ki];
      if (!kk.plan) continue;
      var secs = ['morning', 'evening', 'vacation'], si, ii, dk;
      for (si = 0; si < secs.length; si++) { for (ii = 0; ii < kk.plan[secs[si]].length; ii++) { if (kk.plan[secs[si]][ii].linkedSupplyId === sid) { kk.plan[secs[si]][ii].linkedSupplyId = ''; kk.plan[secs[si]][ii].u = Date.now(); } } }
      for (var dk_i = 0; dk_i < FD.DAY_KEYS.length; dk_i++) { dk = FD.DAY_KEYS[dk_i]; for (ii = 0; ii < kk.plan.days[dk].length; ii++) { if (kk.plan.days[dk][ii].linkedSupplyId === sid) { kk.plan.days[dk][ii].linkedSupplyId = ''; kk.plan.days[dk][ii].u = Date.now(); } } }
      for (ii = 0; ii < (kk.tempItems || []).length; ii++) { if (kk.tempItems[ii].linkedSupplyId === sid) { kk.tempItems[ii].linkedSupplyId = ''; kk.tempItems[ii].u = Date.now(); } }
    }
    touch();
    renderSupplies();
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
  var lastMinKey = '';
  var lastDayKey = '';
  var bannerFlash = null;
  var lastBannerText = '';
  var timeupKeys = {};   // "kidId|rid"
  var pausedAt = {};     // "kidId|rid" -> 멈춘 시각
  var RESUME_WINDOW_MS = 60 * 60 * 1000;

  function clearMap(o) { for (var k in o) { if (Object.prototype.hasOwnProperty.call(o, k)) delete o[k]; } }

  function runCheer(kind, kid, r, remMs) {
    var left = Math.max(1, Math.ceil(remMs / 60000));
    var text, i, mark, bannerText, chimeKind;
    if (kind === 'sprint') {
      i = pickIdx(SPRINT1_LINES.length, lastSprint1Idx);
      lastSprint1Idx = i;
      text = SPRINT1_LINES[i];
      mark = '🏁 '; bannerText = text + ' 1분 남았어!'; chimeKind = 'sprint';
    } else if (kind === 'hurry') {
      i = pickIdx(HURRY3_LINES.length, lastHurry3Idx);
      lastHurry3Idx = i;
      text = HURRY3_LINES[i];
      mark = '⏳ '; bannerText = text + ' ' + left + '분 남았어!'; chimeKind = 'hurry';
    } else {
      i = pickIdx(CHEER5_LINES.length, lastCheer5Idx);
      lastCheer5Idx = i;
      text = CHEER5_LINES[i];
      mark = '🔥 '; bannerText = text + ' ' + left + '분 남았어!'; chimeKind = 'cheer';
    }
    chime(chimeKind);
    voiceLine(text);
    bannerFlash = { text: mark + bannerText, until: Date.now() + 12000 };
    toast(mark + bannerText);
  }
  function nextEndLine() {
    var i = pickIdx(TIMER_END_LINES.length, lastEndIdx);
    lastEndIdx = i;
    return TIMER_END_LINES[i];
  }
  function donePraise(allDone) {
    if (allDone) {
      var i = pickIdx(DONE_ALL_LINES.length, lastDoneAllIdx);
      lastDoneAllIdx = i;
      return DONE_ALL_LINES[i];
    }
    var j = pickIdx(DONE_NEXT_LINES.length, lastDoneNextIdx);
    lastDoneNextIdx = j;
    return DONE_NEXT_LINES[j];
  }

  function timerFinish(kidId, rid) {
    var kid = kidById(kidId);
    if (!kid) return;
    var rt = findById(kid.routines, rid);
    delete state.running[kidId];
    if (rt && !isDone(rt, todayKey())) timeupKeys[kidId + '|' + rid] = true;
    chime('timer');
    if (rt) {
      voiceLine(nextEndLine());
      bannerFlash = { text: '⏰ ' + voc(kid) + ', ' + rt.title + ' 시간 끝! 완료를 눌러줘 ⭐', until: Date.now() + 20000 };
      toast('⏰ ' + rt.title + ' 시간이 끝났어! 완료를 눌러 ⭐');
    }
    saveLocal();
  }

  /* ---------------- V1.5.13 (sw v34) · 미션 5분 전 음성 알림 (iPad 3 · ES5) --------------
     - 오늘 미션 중 시작 시각 HH:MM 기준 정확히 5분 전 그 분 안(missionMin - nowMin === 5)에
       아직 완료되지 않았고 진행 중이 아닌 미션마다: 고운 차임 + pre_mission.mp3("다음 미션할 시간이야!") + 배너·토스트
     - 같은 날 · 아이 · 미션 · 시작시각은 localStorage(fd_pre_mission_v1) 로 딱 1회 (새로고침해도 다시 안 울림)
     - 소리 끄기(state.settings.sound === false)면 재생하지 않음
     - ⚠ iPad 3 · iOS 9.3.2 에서는 <audio> 가 막힐 수 있어 재생은 playClip → Web Audio BufferSource 로 한다. */
  var PRE_ALERT_KEY = 'fd_pre_mission_v1';
  var PRE_ALERT_DELAY = 520;
  var preAlerted = null;
  function loadPreAlerted() {
    if (preAlerted) return preAlerted;
    try { preAlerted = JSON.parse(localStorage.getItem(PRE_ALERT_KEY) || '{}') || {}; } catch (ePA) { preAlerted = {}; }
    return preAlerted;
  }
  function savePreAlerted(tk) {
    var m = loadPreAlerted(), k;
    for (k in m) { if (Object.prototype.hasOwnProperty.call(m, k) && k.indexOf(tk + '|') !== 0) delete m[k]; }
    try { localStorage.setItem(PRE_ALERT_KEY, JSON.stringify(m)); } catch (ePB) {}
  }
  function checkPreMissionAlerts(now, tk) {
    if (!state.settings.sound) return;
    var m = now.getHours() * 60 + now.getMinutes();
    var fired = loadPreAlerted();
    var due = [], i, j;
    for (i = 0; i < state.kids.length; i++) {
      var kid = state.kids[i];
      var run = state.running[kid.id] || null;
      var rs = kid.routines || [];
      for (j = 0; j < rs.length; j++) {
        var r = rs[j];
        if (!/^\d{1,2}:\d{2}$/.test(String(r.time || ''))) continue;
        var tm = toMin(r.time);
        if (tm - m !== 5) continue;
        if (isDone(r, tk)) continue;
        if (run && run.rid === r.id) continue;
        var key = tk + '|' + kid.id + '|' + (r.sourceId || r.id) + '|' + r.time;
        if (fired[key]) continue;
        due.push({ kid: kid, r: r, key: key });
      }
    }
    if (!due.length) return;
    for (i = 0; i < due.length; i++) fired[due[i].key] = now.getTime();
    savePreAlerted(tk);
    chime('premission');
    if (!playClip('pre_mission', PRE_ALERT_DELAY) && state.settings.tts) {
      setTimeout(function () { speak('다음 미션할 시간이야!'); }, PRE_ALERT_DELAY);
    }
    var lines = [], tline = [];
    for (i = 0; i < due.length; i++) {
      var nm = trimStr(due[i].kid.call || due[i].kid.name || '아이');
      lines.push(due.length === 1 ? (nm + ' 다음 미션(' + due[i].r.title + ') 5분 전!') : (nm + ' ' + due[i].r.title));
      tline.push(due[i].r.time + ' ' + due[i].r.title);
    }
    var msg = due.length === 1 ? lines[0] : (lines.join(' · ') + ' 5분 전!');
    bannerFlash = { text: '⏰ ' + tline.join(' · ') + ' 5분 전!', until: Date.now() + 12000 };
    toast('⏰ ' + msg, { duration: 6000 });
  }

  function updateBanner(now) {
    var el = id('calloutText');
    if (!el) return;
    var bar = id('calloutBar');
    var hasMemo = !!trimStr((state.family && state.family.cheer) || '');
    if (bar) toggleClass(bar, 'has-memo', hasMemo);
    var text = '';
    if (bannerFlash && bannerFlash.until > now.getTime()) text = bannerFlash.text;
    if (!text) text = cheerText();
    if (text !== lastBannerText) {
      lastBannerText = text;
      el.textContent = text;
      if (bar) {
        removeClass(bar, 'flash');
        bar.offsetWidth;
        addClass(bar, 'flash');
      }
    }
  }

  function updateDynamic(now) {
    now = now || new Date();
    var tk = todayKey(now);
    var m = now.getHours() * 60 + now.getMinutes();

    // 1) 만료된 타이머 마무리
    var expired = [];
    for (var rk in state.running) {
      if (!Object.prototype.hasOwnProperty.call(state.running, rk)) continue;
      var run0 = state.running[rk];
      if (run0 && run0.endsAt <= now.getTime()) expired.push([rk, run0.rid]);
    }
    for (var e = 0; e < expired.length; e++) timerFinish(expired[e][0], expired[e][1]);

    // 2) 아이별 DOM
    var cols = qsa('#board .kidcol');
    for (var ci = 0; ci < cols.length; ci++) {
      var col = cols[ci];
      var kidId = attr(col, 'data-kid');
      var kid = kidById(kidId);
      if (!kid) continue;
      if (rewardShopKidId === kid.id) refreshRewardShop();
      var st = routineState(kid, now);
      var run = state.running[kid.id] || null;
      var runRt = run ? findById(kid.routines, run.rid) : null;

      // V1.5.11 (sw v32): 타이머 응원·독촉 타이밍 — 루틴 실행당 각 1회, 겹치면 더 급한 것(1분 > 3분 > 5분 경과) 하나만
      if (run && runRt) {
        var elapsed = now.getTime() - (run.startedAt || now.getTime());
        var rem = run.endsAt - now.getTime();
        var total = run.totalMs || 0;
        var sprintDue = total >= 2 * 60000 && rem <= 60000 && rem > 0 && !run.sprint1;
        var hurryDue = total >= 4 * 60000 && rem <= 3 * 60000 && rem > 60000 && !run.hurry3;
        var fiveDue = total > 8 * 60000 && elapsed >= 5 * 60000 && rem > 3 * 60000 && !run.cheer5;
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

      var count = qs('[data-rcount]', col);
      if (count) count.textContent = st.doneCount + '/' + st.total;
      var needle = qs('[data-needle]', col);
      if (needle) {
        var deg = (((m % 720) + now.getSeconds() / 60) * 0.5).toFixed(2);
        needle.setAttribute('transform', 'rotate(' + deg + ' 120 120)');
      }
      var mneedle = qs('[data-mneedle]', col);
      if (mneedle) {
        var mdeg = ((now.getMinutes() + now.getSeconds() / 60) * 6).toFixed(2);
        mneedle.setAttribute('transform', 'rotate(' + mdeg + ' 120 120)');
      }
      var dt = qs('[data-dialtime]', col);
      if (dt) dt.textContent = (now.getHours() % 12 || 12) + ':' + pad2(now.getMinutes());
      var dp = qs('[data-dialperiod]', col);
      if (dp) dp.textContent = now.getHours() < 12 ? '오전' : '오후';
      var slices = qsa('.dial-slice', col);
      for (var s = 0; s < slices.length; s++) {
        var curSlice = !!st.cur && attr(slices[s], 'data-rid') === st.cur.id;
        if (curSlice) addClass(slices[s], 'cur'); else removeClass(slices[s], 'cur');
      }
      var hrEls = qsa('[data-hr]', col), hhNow = now.getHours(), mmNow = now.getMinutes(), hi;
      for (hi = 0; hi < hrEls.length; hi++) toggleClass(hrEls[hi], 'cur', parseInt(attr(hrEls[hi], 'data-hr'), 10) === hhNow % 12);
      var dotEls = qsa('.dial-dot', col);
      for (hi = 0; hi < dotEls.length; hi++) toggleClass(dotEls[hi], 'curmin', parseInt(attr(dotEls[hi], 'data-min'), 10) === mmNow);

      var title = '자유 시간', sub = '', nextTxt = '';
      if (runRt) {
        title = runRt.title;
        sub = '⏱ ' + fmtClockMs(Math.max(0, run.endsAt - now.getTime())) + ' 남았어!';
        nextTxt = st.next ? ('다음 · ' + st.next.time + ' ' + st.next.title + ' · ' + (rStart(st.next) - m > 0 ? (rStart(st.next) - m) + '분 후' : '곧 시작')) : '';
      } else if (st.cur) {
        title = st.cur.title;
        sub = st.cur.time + '~' + minToHHMM(rEnd(st.cur)) + ' · ' + (st.cur.category || '생활') + ' · ' + (st.cur.sourceLabel || '');
        nextTxt = st.next ? ('다음 · ' + st.next.time + ' ' + st.next.title + ' · ' + (rStart(st.next) - m > 0 ? (rStart(st.next) - m) + '분 후' : '곧 시작')) : '오늘 남은 루틴 끝!';
      } else if (st.total > 0 && st.doneCount === st.total) {
        title = '오늘 루틴 끝!';
        sub = '오늘 할 일을 모두 마쳤어!';
        nextTxt = '내일 또 만나';
      } else if (st.next) {
        title = '자유 시간';
        sub = '다음 · ' + st.next.time + ' ' + st.next.title + ' · ' + (rStart(st.next) - m > 0 ? (rStart(st.next) - m) + '분 후' : '곧 시작');
      } else if (st.total > 0) {
        title = '자유 시간';
        sub = '오늘 일정 끝!';
      } else {
        title = '자유 시간';
        sub = '설정에서 루틴을 추가해요';
      }
      var tEl = qs('[data-nowtitle]', col), sEl = qs('[data-nowsub]', col), nEl = qs('[data-nownext]', col);
      if (tEl && tEl.textContent !== title) tEl.textContent = title;
      if (sEl && sEl.textContent !== sub) sEl.textContent = sub;
      if (nEl && nEl.textContent !== nextTxt) nEl.textContent = nextTxt;

      var kb = qs('.kpoints b', col);
      if (kb && kb.textContent !== String(kid.points || 0)) kb.textContent = String(kid.points || 0);
      var doneEl = qs('[data-kdone]', col);
      var dtxt = st.doneCount + '/' + st.total + ' 완료';
      if (doneEl && doneEl.textContent !== dtxt) doneEl.textContent = dtxt;
      var pr = qs('[data-kprog]', col);
      if (pr) pr.style.width = (st.total ? Math.round(st.doneCount / st.total * 100) : 0) + '%';

      var rts = qsa('.rt', col);
      for (var ri = 0; ri < rts.length; ri++) {
        var li = rts[ri];
        var rid = attr(li, 'data-rid');
        var r = findById(st.sorted, rid);
        if (!r) continue;
        var done = isDone(r, tk);
        var isCur = !!st.cur && st.cur.id === r.id;
        var isRun = !!run && run.rid === r.id;
        var isNext = !!st.next && st.next.id === r.id;
        toggleClass(li, 'done', done);
        toggleClass(li, 'cur', isCur);
        toggleClass(li, 'running', isRun);
        toggleClass(li, 'next', isNext);
        toggleClass(li, 'timeup', !!timeupKeys[kid.id + '|' + r.id]);
        /* V1.5.11 (sw v32): 단일 진행 버튼 3단계 — 대기 START ▶ 진행 중 아이콘 ▶ 완료 CLEAR */
        var ab = qs('.rt-act', li);
        if (ab) {
          var isTimeup2 = !!timeupKeys[kid.id + '|' + r.id];
          var step = done ? 'clear' : ((isRun || isTimeup2) ? 'run' : 'todo');
          var aHtml = step === 'todo'
            ? ('<span class="rt-lbl">' + FD.icon('play', 13) + ' START</span>')
            : (step === 'run'
              ? ('<span class="rt-lbl">' + FD.icon('check', 20) + '</span>')
              : ('<span class="rt-lbl">' + FD.icon('check', 14) + ' CLEAR</span>'));
          if (ab._fdh !== aHtml) { ab._fdh = aHtml; ab.innerHTML = aHtml; }
          var aCls = 'rt-act rt-' + step;
          if (ab._fdcls !== aCls) { ab._fdcls = aCls; ab.setAttribute('class', aCls); }
          var aAct = step === 'todo' ? 'start' : (step === 'run' ? 'done' : '');
          if (aAct) { if (attr(ab, 'data-act') !== aAct) ab.setAttribute('data-act', aAct); }
          else if (hasAttr(ab, 'data-act')) ab.removeAttribute('data-act');
          var aAria = r.title + (step === 'todo' ? ' 시작' : (step === 'run' ? ' 완료' : ' 완료됨'));
          if (attr(ab, 'aria-label') !== aAria) ab.setAttribute('aria-label', aAria);
          /* 완료(CLEAR) 배지는 누를 수 없는 표시 — 아이 모드는 완료 유지, 엄마 모드는 옆의 [↩ 취소] 로 되돌린다 */
          if (step === 'clear') {
            if (!ab.disabled) ab.disabled = true;
            if (attr(ab, 'aria-disabled') !== 'true') ab.setAttribute('aria-disabled', 'true');
          } else {
            if (ab.disabled) ab.disabled = false;
            if (hasAttr(ab, 'aria-disabled')) ab.removeAttribute('aria-disabled');
          }
        }
        var tm = qs('.rt-timer', li), bar = qs('.rt-bar b', li), mn = qs('.rt-min', li);
        if (isRun) {
          var rem2 = Math.max(0, run.endsAt - now.getTime());
          tm.hidden = false;
          tm.textContent = fmtClockMs(rem2);
          if (mn) mn.hidden = true;
          if (bar) bar.style.width = Math.max(0, Math.min(100, rem2 / (run.totalMs || 1) * 100)).toFixed(1) + '%';
        } else {
          if (!tm.hidden) { tm.hidden = true; tm.textContent = ''; }
          if (mn) mn.hidden = false;
          if (bar && bar.style.width !== '0%') bar.style.width = '0%';
        }
      }

      // 오늘 일정 · 동선 칩
      var sch = (kid.schedule || []).slice(0);
      sch.sort(function (a, b) { return toMin(a.time) - toMin(b.time); });
      var pastIdx = -1, nowIdx = -1;
      for (var x = 0; x < sch.length; x++) {
        var tmn = toMin(sch[x].time);
        if (tmn <= m) { pastIdx = x; if (m - tmn <= 90) nowIdx = x; }
      }
      var sls = qsa('.sch-c', col);
      for (var y = 0; y < sls.length; y++) {
        var i2 = indexById(sch, attr(sls[y], 'data-sid'));
        if (i2 < 0) continue;
        toggleClass(sls[y], 'now', i2 === nowIdx);
        toggleClass(sls[y], 'next', nowIdx >= 0 ? i2 === nowIdx + 1 : i2 === pastIdx + 1);
        toggleClass(sls[y], 'past', i2 <= pastIdx && i2 !== nowIdx);
      }
    }

    checkPreMissionAlerts(now, tk);
    updateBanner(now);
    checkMomAlerts(now);
  }

  /* ---------------- 👩 엄마 일정 ---------------- */
  function momActiveToday(it, now) {
    now = now || new Date();
    if (!it) return false;
    /* V1.6 (sw v24): 날짜(date)가 있으면 그 날짜 하루에만 적용 (1회 일정) */
    if (it.date) return it.date === todayKey(now);
    if (it.repeatDays === 'all') return true;
    if (Object.prototype.toString.call(it.repeatDays) === '[object Array]') {
      if (!it.repeatDays.length) return true;
      return it.repeatDays.indexOf(now.getDay()) >= 0;
    }
    return true;
  }
  function momActiveDays(it) {
    if (it && Object.prototype.toString.call(it.repeatDays) === '[object Array]') {
      return it.repeatDays.length ? it.repeatDays.slice(0) : [0, 1, 2, 3, 4, 5, 6];
    }
    return [0, 1, 2, 3, 4, 5, 6];
  }
  function momAlertMin(it) {
    return Math.max(0, toMin(it.time) - Math.max(0, Math.round(parseInt(it.remindBefore, 10) || 0)));
  }
  function minToHHMM(m) {
    m = ((Math.round(m) % 1440) + 1440) % 1440;
    return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);
  }
  function momSorted() {
    var arr = state.momItems.slice(0);
    arr.sort(function (a, b) {
      var d = toMin(a.time) - toMin(b.time);
      if (d !== 0) return d;
      return String(a.title) < String(b.title) ? -1 : 1;
    });
    return arr;
  }
  function isMomDone(it, tk) {
    if (!it || !it.done) return false;
    if (!state.settings.resetDaily) return true;
    return it.doneOn === tk;
  }
  function momDateLabel(it) {
    var s0 = String((it && it.date) || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s0)) return '';
    return parseInt(s0.slice(5, 7), 10) + '/' + parseInt(s0.slice(8, 10), 10);
  }
  function momRepeatLabel(days) {
    if (days === 'all') return '매일';
    if (Object.prototype.toString.call(days) === '[object Array]') {
      if (days.length === 7) return '매일';
      if (!days.length) return '오늘만';
      var a = days.slice(0);
      a.sort(function (x, y) { return x - y; });
      var names = [];
      for (var i = 0; i < a.length; i++) names.push(MOM_DAY_NAMES[a[i]]);
      return names.join('·') + '요일';
    }
    return '매일';
  }
  function momSpeechText(it) {
    var rb = Math.max(0, Math.round(parseInt(it.remindBefore, 10) || 0));
    var title = trimStr(it.title || '일정');
    return rb > 0 ? (title + ' ' + rb + '분 전!') : (title + '!');
  }
  function momClipKey(it) {
    var rb = Math.max(0, Math.round(parseInt(it.remindBefore, 10) || 0));
    var t = String(it.title || '');
    if (rb === 30 && /하원/.test(t)) return 'mom_pickup_30';
    if (rb === 10 && /등원/.test(t)) return 'mom_drop_10';
    return '';
  }
  function voiceMomAlert(it) {
    if (!state.settings.sound || !state.settings.tts) return;
    var key = momClipKey(it);
    if (key && clipEls[key] && playClip(key)) return;
    // 커스텀 제목: 한국어 TTS 음성이 있을 때만 speak, 없으면(미지원) mom_alert.mp3 재생 보장
    if (pickKoVoice() && speak(momSpeechText(it))) return;
    playClip('mom_alert');
  }
  function momAlertCardSub(it) {
    var rb = Math.max(0, Math.round(parseInt(it.remindBefore, 10) || 0));
    return it.time + ' · ' + (rb > 0 ? rb + '분 전이에요! 슬슬 준비해 볼까요?' : '지금 시간이에요!');
  }

  var momAlertStore = null;
  var momAlertStoreDay = '';
  function momStore() {
    var tk = todayKey();
    if (!momAlertStore || momAlertStoreDay !== tk) {
      var o = null;
      try { o = JSON.parse(localStorage.getItem(MOM_ALERT_KEY) || 'null'); } catch (e21) {}
      if (!o || typeof o !== 'object') o = {};
      var sz = [];
      if (Object.prototype.toString.call(o.snooze) === '[object Array]') {
        for (var i = 0; i < o.snooze.length; i++) { var ss = o.snooze[i]; if (ss && ss.itemId && parseInt(ss.dueAt, 10)) sz.push(ss); }
      }
      if (o.day === tk && o.fired && typeof o.fired === 'object') {
        momAlertStore = { day: tk, fired: o.fired, snooze: sz };
      } else {
        momAlertStore = { day: tk, fired: {}, snooze: sz };
      }
      momAlertStoreDay = tk;
    }
    return momAlertStore;
  }
  function momStoreSave() {
    try { localStorage.setItem(MOM_ALERT_KEY, JSON.stringify(momStore())); } catch (e22) {}
  }

  function notifiedKey(tk, iid, kind) { return tk + '|' + iid + '|' + kind; }
  function isNotified(key) { return !!(state.notified && state.notified[key]); }
  function markNotified(key) { if (!state.notified) state.notified = {}; state.notified[key] = Date.now(); saveLocal(); syncSchedulePush(); }
  function checkMomAlerts(now) {
    now = now || new Date();
    var st = momStore();
    var tk = todayKey(now);
    var m = now.getHours() * 60 + now.getMinutes();
    // 1) 스누즈(5분 뒤 다시 알림)
    for (var i = st.snooze.length - 1; i >= 0; i--) {
      var s = st.snooze[i];
      if (s && now.getTime() >= parseInt(s.dueAt, 10)) {
        st.snooze.splice(i, 1);
        momStoreSave();
        var it = findById(state.momItems, s.itemId);
        if (it && momActiveToday(it, now) && !isMomDone(it, tk)) {
          var nkey = notifiedKey(tk, s.itemId, 'snooze-' + Math.floor(parseInt(s.dueAt, 10) / 60000));
          if (!isNotified(nkey)) { markNotified(nkey); fireMomAlert(it, { snooze: true, now: now }); }
        }
      }
    }
    // 2) 오늘 알림 시각 도달 → 하루 1회 (기기·새로고침이 달라도 notifiedKeys 로 중복 방지)
    for (var j = 0; j < state.momItems.length; j++) {
      var item = state.momItems[j];
      if (!momActiveToday(item, now) || isMomDone(item, tk)) continue;
      var am = momAlertMin(item);
      if (m < am || (m - am) > MOM_GRACE_MIN) continue;
      var key = item.id + '@' + am;
      if (st.fired[key]) continue;
      st.fired[key] = now.getTime();
      momStoreSave();
      var nkey2 = notifiedKey(tk, item.id, 'mom-' + am);
      if (isNotified(nkey2)) continue;
      markNotified(nkey2);
      fireMomAlert(item, { now: now });
    }
  }

  var momAlertCur = null;
  function fireMomAlert(it, opts) {
    opts = opts || {};
    chime('mom');
    voiceMomAlert(it);
    showMomAlertCard(it, opts);
  }
  function showMomAlertCard(it, opts) {
    var box = id('momAlert');
    if (!box) return;
    var badge = id('momAlertBadge');
    if (badge) {
      badge.innerHTML = FD.icon('bell', 12) + ' 엄마 일정 알림' +
        (opts.preview ? ' <span class="ma-prev">미리듣기</span>' : (opts.snooze ? ' <span class="ma-prev">5분 뒤 다시 알림</span>' : ''));
    }
    var cat = id('momAlertCat');
    if (cat) { cat.textContent = it.category || '일정'; cat.style.backgroundColor = MOM_CAT_COLORS[it.category] || '#F6DA7F'; }
    var ti = id('momAlertTitle'); if (ti) ti.textContent = it.title;
    var sub = id('momAlertSub'); if (sub) sub.textContent = momAlertCardSub(it);
    var note = id('momAlertNote');
    if (note) {
      if (it.note) { note.hidden = false; note.innerHTML = FD.icon('note', 12) + ' ' + esc(it.note); }
      else { note.hidden = true; note.textContent = ''; }
    }
    momAlertCur = { id: it.id, preview: !!opts.preview };
    box.hidden = true;
    box.hidden = false;
  }
  function hideMomAlertCard() {
    var box = id('momAlert');
    if (box) box.hidden = true;
    momAlertCur = null;
  }
  function addMomSnooze(itemId, minutes) {
    var st = momStore();
    var out = [];
    for (var i = 0; i < st.snooze.length; i++) { if (st.snooze[i] && st.snooze[i].itemId !== itemId) out.push(st.snooze[i]); }
    st.snooze = out;
    st.snooze.push({ itemId: itemId, dueAt: Date.now() + Math.max(1, Math.round(minutes || MOM_SNOOZE_MIN)) * 60000 });
    momStoreSave();
  }
  function previewMomAlert() {
    unlockMediaOnce();
    var now = new Date();
    var tk = todayKey(now);
    var m = now.getHours() * 60 + now.getMinutes();
    var cand = [], i;
    var sorted = momSorted();
    for (i = 0; i < sorted.length; i++) { if (momActiveToday(sorted[i], now)) cand.push(sorted[i]); }
    var upcoming = [];
    for (i = 0; i < cand.length; i++) { if (toMin(cand[i].time) >= m && !isMomDone(cand[i], tk)) upcoming.push(cand[i]); }
    var pick = null;
    for (i = 0; i < upcoming.length; i++) { if ((parseInt(upcoming[i].remindBefore, 10) || 0) > 0) { pick = upcoming[i]; break; } }
    if (!pick && upcoming.length) pick = upcoming[0];
    if (!pick) { for (i = 0; i < cand.length; i++) { if ((parseInt(cand[i].remindBefore, 10) || 0) > 0) { pick = cand[i]; break; } } }
    if (!pick && cand.length) pick = cand[0];
    if (!pick) pick = { id: 'preview', time: '15:30', title: '하원 시간', category: '하원', remindBefore: 30, note: '' };
    fireMomAlert(pick, { preview: true, now: now });
  }
  function momPreviewText(now) {
    now = now || new Date();
    var tk = todayKey(now);
    var m = now.getHours() * 60 + now.getMinutes();
    var sorted = momSorted();
    var act = [], i, anyToday = false;
    for (i = 0; i < sorted.length; i++) {
      if (momActiveToday(sorted[i], now)) {
        anyToday = true;
        if (!isMomDone(sorted[i], tk)) act.push(sorted[i]);
      }
    }
    var best = null;
    for (i = 0; i < act.length; i++) {
      var am = momAlertMin(act[i]);
      if (am > m && (!best || am < best.am)) best = { it: act[i], am: am };
    }
    if (best) {
      var rb = Math.max(0, Math.round(parseInt(best.it.remindBefore, 10) || 0));
      return '🔔 ' + minToHHMM(best.am) + ' ' + best.it.title + (rb > 0 ? ' ' + rb + '분 전 알림' : '');
    }
    for (i = 0; i < act.length; i++) {
      if (toMin(act[i].time) > m) return '⏰ ' + act[i].time + ' ' + act[i].title;
    }
    if (!act.length && anyToday) return '👩 오늘 엄마 일정 모두 완료!';
    return '👩 엄마 일정 보기';
  }

  function toggleMomDone(mid) {
    var it = findById(state.momItems, mid);
    if (!it) return;
    unlockMediaOnce();
    var tk = todayKey();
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
    renderMomPanel();
    renderFamilyBar();
    if (momListOpen) renderMomChecklistModal();
    if (settingsUI.open && settingsUI.tab === 'mom') renderSettingsTab(true);
  }
  /* 엄마 일정 삭제 — V1.5.16 (sw v37): tombstone('mom:<id>') 을 남긴다.
     tombstone 이 없으면 다른 기기(폰·아이패드)의 옛 사본과 Firebase LWW 병합 때 되살아났어요. */
  function tombstoneMomItem(mid, u) {
    if (!state.tombstones || typeof state.tombstones !== 'object') state.tombstones = {};
    var prevRev = (state.meta && +state.meta.updatedAt) || 0;
    state.tombstones['mom:' + mid] = Math.max(Date.now(), prevRev + 1, (+u || 0) + 1);
  }
  function deleteMomItem(mid) {
    var it = findById(state.momItems, mid);
    if (!it) return;
    if (!window.confirm('"' + it.title + '" 일정을 삭제할까요?')) return;
    var out = [];
    for (var i = 0; i < state.momItems.length; i++) { if (state.momItems[i].id !== mid) out.push(state.momItems[i]); }
    state.momItems = out;
    tombstoneMomItem(mid, it.u);
    touch();
    renderMomPanel();
    renderFamilyBar();
    if (momListOpen) renderMomChecklistModal();
    if (fcalOpen) renderFamilyCalendar();
    if (settingsUI.open && settingsUI.tab === 'mom') renderSettingsTab(true);
    toast('일정을 삭제했어요');
  }

  /* V1.6: 아이 모드 / 엄마 모드 = 편집(연필·추가·7일 표·설정) 가능 여부.
     두 모드 모두 같은 3컬럼 화면을 쓰고, 엄마 전체 일정 화면은 엄마 체크리스트 [전체 보기]로 연다. */
  function isMomMode() { return !!(state.ui && state.ui.mode === 'mom'); }
  function applyEditMode() {
    var appEl = id('app');
    if (appEl) toggleClass(appEl, 'kids-mode', !isMomMode());
    if (document.body) { toggleClass(document.body, 'mode-mom', isMomMode()); toggleClass(document.body, 'mode-kids', !isMomMode()); }
    var kb = id('btnKidsMode'), mb = id('btnMomMode');
    if (kb) { toggleClass(kb, 'on', !isMomMode()); kb.setAttribute('aria-pressed', !isMomMode() ? 'true' : 'false'); }
    if (mb) { toggleClass(mb, 'on', isMomMode()); mb.setAttribute('aria-pressed', isMomMode() ? 'true' : 'false'); }
  }
  function setEditMode(mode) {
    state.ui.mode = (mode === 'mom') ? 'mom' : 'kids';
    if (!isMomMode() && (state.ui.activeTab === 'mom' || state.ui.activeTab === 'family')) {
      var back = (state.ui.lastTab && kidById(state.ui.lastTab)) ? state.ui.lastTab : (state.kids[0] ? state.kids[0].id : 'k1');
      state.ui.activeTab = back;
    }
    saveLocal();
    renderAll();
    updateDynamic(new Date());
  }
  function renderModeBar() {
    var bar = id('modeBar'), i;
    var mom = state.ui.activeTab === 'mom';
    if (bar) {
      var btns = qsa('.modebtn', bar);
      for (i = 0; i < btns.length; i++) {
        var on = (attr(btns[i], 'data-mode') === 'mom') === mom;
        toggleClass(btns[i], 'on', on);
        btns[i].setAttribute('aria-selected', on ? 'true' : 'false');
      }
    }
    applyEditMode();
  }

  /* ② 가로 3컬럼 왼쪽 가운데: 오늘 아빠 일정 (복장&준비물과 비슷한 컴팩트 높이 · 탭하면 편집 모달) */
  var DAD_PRESETS = ['출근', '귀가', '저녁 약속', '당직', '회식', '야근'];
  var dadDraft = null;
  function dadList() {
    var f = state.family || {};
    var arr = (Object.prototype.toString.call(f.dadSchedule) === '[object Array]') ? f.dadSchedule : [];
    var out = [], i;
    for (i = 0; i < arr.length; i++) {
      var t = String((arr[i] && arr[i].text) || '').replace(/^\s+|\s+$/g, '');
      if (t) out.push({ id: (arr[i] && arr[i].id) || ('dad' + i), text: t });
    }
    return out;
  }
  /* 아빠 일정 글("출근 07:40" / "07:40 출근" / "당직") → { time, name } (저장 형식은 그대로 문자열) */
  function dadParse(text) {
    var raw = String(text == null ? '' : text).replace(/^\s+|\s+$/g, '');
    var m = raw.match(/(?:^|\s)(\d{1,2}):(\d{2})(?=\s|$)/);
    if (!m) return { time: '', name: raw };
    var hh = m[1].length < 2 ? ('0' + m[1]) : m[1];
    var name = raw.replace(m[0], ' ').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
    if (!name) return { time: '', name: raw };
    return { time: hh + ':' + m[2], name: name };
  }
  function renderDadPanel() {
    var p = id('dadPanel');
    if (!p) return;
    p.hidden = false;
    var list = dadList(), i, dd;
    /* V1.5.8 (sw v29): 아빠 헤더 밴드 = 엄마 밴드와 같은 배치 — [아빠][달력][2개][편집] ·· [전체 보기] */
    var h = '<div class="dt-head">' +
      '<h3 class="dt-title">' + FD.icon('dad', 16) + ' 아빠</h3>' +
      '<button type="button" class="dt-cal" id="openDadCalBtn" data-dad-cal aria-label="아빠 일정만 월간 캘린더로 보기" title="아빠 일정만 월간 캘린더">' + FD.icon('calendar', 14) + '</button>' +
      '<span class="dt-sum" id="dadPanelSum">' + list.length + '개</span>' +
      '<button type="button" class="dt-add" data-dad-open aria-label="아빠 일정 편집">' + FD.icon('pencil', 12) + ' 편집</button>' +
      '<button type="button" class="dt-all" data-dt-all aria-label="아빠 일정 전체 보기">전체 보기</button>' +
      '</div>';
    if (list.length) {
      /* V1.6 (sw v23): 엄마 체크리스트와 같은 행 구조 (왼쪽 시간 칼럼 + 점 + 이름) */
      h += '<ul class="dt-list">';
      for (i = 0; i < list.length; i++) {
        dd = dadParse(list[i].text);
        h += '<li class="mt-row dt-row">' +
          '<span class="mt-time' + (dd.time ? '' : ' none') + '">' + esc(dd.time || '—') + '</span>' +
          '<span class="mt-main"><span class="mt-name"><i class="mt-cat dt-cat"></i>' + esc(dd.name) + '</span></span>' +
          '</li>';
      }
      h += '</ul>';
    } else {
      h += '<p class="dt-empty">오늘 아빠 일정이 없어요.<br>[편집]으로 출근·귀가·당직을 넣어 보세요.</p>';
    }
    p.innerHTML = h;
  }
  function renderDadModal() {
    var body = id('dadBody');
    if (!body) return;
    var h = '<p class="note">' + FD.icon('info', 13) + ' 오늘 아빠 일정을 짧게 적어 두면 왼쪽 [아빠 일정] 칸에 바로 보여요. (예: 출근 07:40 · 귀가 18:30 · 당직)</p>';
    h += '<ul class="dad-edit-list">';
    if (!dadDraft || !dadDraft.length) h += '<li class="dad-edit-empty">아직 일정이 없어요. 아래에 적거나 빠른 칩을 눌러 추가해 보세요.</li>';
    for (var i = 0; dadDraft && i < dadDraft.length; i++) {
      h += '<li class="dad-edit-row"><span class="dad-edit-txt">' + esc(dadDraft[i].text) + '</span>' +
        '<button type="button" class="dad-edit-del" data-dad-del="' + esc(dadDraft[i].id) + '" aria-label="' + esc(dadDraft[i].text) + ' 삭제">✕</button></li>';
    }
    h += '</ul>';
    h += '<div class="dad-add-row"><input id="dadInput" type="text" maxlength="24" placeholder="예: 출근 07:40"><button type="button" class="btn btn-soft btn-sm" data-dad-item-add>' + FD.icon('plus', 12) + ' 추가</button></div>';
    h += '<div class="dad-presets">';
    for (var j = 0; j < DAD_PRESETS.length; j++) h += '<button type="button" class="dad-chip" data-dad-preset="' + esc(DAD_PRESETS[j]) + '">+ ' + esc(DAD_PRESETS[j]) + '</button>';
    h += '</div>';
    h += '<div class="panel-foot"><button type="button" class="btn btn-soft" data-dad-clear>비우기</button><span class="grow"></span><button type="button" class="btn btn-soft" data-dad-cancel>취소</button><button type="button" class="btn btn-primary" data-dad-save>' + FD.icon('check', 14) + ' 저장</button></div>';
    body.innerHTML = h;
  }
  function openDadModal() {
    if (!isMomMode()) return;
    var list = dadList(), i;
    dadDraft = [];
    for (i = 0; i < list.length; i++) dadDraft.push({ id: list[i].id, text: list[i].text });
    renderDadModal();
    var m = id('dadModal');
    if (m) m.hidden = false;
  }
  function closeDadModal() { var m = id('dadModal'); if (m) m.hidden = true; dadDraft = null; }
  function dadDraftAdd(text) {
    text = String(text || '').replace(/^\s+|\s+$/g, '').slice(0, 24);
    if (!dadDraft) dadDraft = [];
    if (!text) return false;
    if (dadDraft.length >= 6) { toast('아빠 일정은 최대 6개까지 넣을 수 있어요'); return false; }
    dadDraft.push({ id: uid('dad'), text: text });
    renderDadModal();
    return true;
  }
  function saveDadModal() {
    var list = [], i, now = Date.now();
    for (i = 0; dadDraft && i < dadDraft.length; i++) list.push({ id: dadDraft[i].id, text: String(dadDraft[i].text).slice(0, 24) });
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

  /* ② 가로 3컬럼 왼쪽 아래: 오늘의 엄마 체크리스트 (+ 추가 · 전체 보기) */
  function renderMomToday() {
    var p = id('momTodayPanel');
    if (!p) return;
    p.hidden = false;
    var now = new Date();
    var tk = todayKey(now);
    var m = now.getHours() * 60 + now.getMinutes();
    var all = momSorted(), todays = [], i;
    for (i = 0; i < all.length; i++) { if (momActiveToday(all[i], now)) todays.push(all[i]); }
    var doneCount = 0;
    var nextId = '', nextMin = 100000;
    for (i = 0; i < todays.length; i++) {
      if (isMomDone(todays[i], tk)) { doneCount++; continue; }
      var tm0 = toMin(todays[i].time);
      if (tm0 >= m && tm0 < nextMin) { nextMin = tm0; nextId = todays[i].id; }
    }
    var rows = '';
    for (i = 0; i < todays.length; i++) {
      var it = todays[i];
      var done = isMomDone(it, tk);
      var tm = toMin(it.time);
      var rb = Math.max(0, Math.round(parseInt(it.remindBefore, 10) || 0));
      var cc = MOM_CAT_COLORS[it.category] || '#F6DA7F';
      var cls = 'mt-row';
      if (done) cls += ' done'; else if (tm < m) cls += ' past';
      if (!done && it.id === nextId) cls += ' next';
      rows += '<li class="' + cls + '" data-mid="' + esc(it.id) + '">' +
        '<span class="mt-time">' + esc(it.time) + '</span>' +
        '<span class="mt-main"><span class="mt-name"><i class="mt-cat" style="background-color:' + cc + '"></i>' + esc(it.title) + '</span>' +
          '<span class="mt-note">' + (it.note ? FD.icon('note', 11) + ' ' + esc(it.note) + ' · ' : '') + FD.icon('bell', 11) + ' ' + (rb > 0 ? rb + '분 전' : '정시') + (it.date ? ' · <span class="mom-date-badge">' + esc(momDateLabel(it)) + ' 1회</span>' : (it.repeatDays !== 'all' ? ' · ' + esc(momRepeatLabel(it.repeatDays)) : '')) + '</span></span>' +
        '<button type="button" class="mt-done" data-mom-done="' + esc(it.id) + '" aria-label="' + esc(it.title) + ' 완료">' + (done ? '✓' : '완료') + '</button>' +
        '<button type="button" class="mt-edit" data-mom-edit="' + esc(it.id) + '" aria-label="' + esc(it.title) + ' 편집" title="편집">' + FD.icon('pencil', 12) + '</button>' +
        '</li>';
    }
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

  /* V1.6 (sw v24) · 엄마 체크리스트 전체 보기 전용 모달 — 아이 화면과 섞지 않고 엄마 항목만 */
  var momListOpen = false;
  var momListFilter = 'today';
  function momCheckRowHTML(it, now, tk, m, nextId) {
    var act = momActiveToday(it, now);
    var done = isMomDone(it, tk);
    var tm = toMin(it.time);
    var rb = Math.max(0, Math.round(parseInt(it.remindBefore, 10) || 0));
    var cc = MOM_CAT_COLORS[it.category] || '#F6DA7F';
    var cls = 'ml-row';
    if (!act) cls += ' offday'; else if (done) cls += ' done'; else if (tm < m) cls += ' past';
    if (act && !done && it.id === nextId) cls += ' next';
    return '<li class="' + cls + '" data-mid="' + esc(it.id) + '">' +
      '<span class="ml-time">' + esc(it.time) + '</span>' +
      '<span class="ml-main"><span class="ml-name"><i class="mt-cat" style="background-color:' + cc + '"></i>' + esc(it.title) + '</span>' +
        '<span class="ml-sub">' + (it.note ? FD.icon('note', 11) + ' ' + esc(it.note) + ' · ' : '') + FD.icon('bell', 11) + ' ' + (rb > 0 ? rb + '분 전' : '정시') + ' · ' + esc(it.category) +
          (it.date ? ' · <span class="mom-date-badge">' + esc(momDateLabel(it)) + ' 1회</span>' : (it.repeatDays !== 'all' ? ' · ' + esc(momRepeatLabel(it.repeatDays)) : ' · 매일')) + '</span></span>' +
      '<button type="button" class="ml-done' + (done ? ' on' : '') + '" data-mom-done="' + esc(it.id) + '" aria-pressed="' + (done ? 'true' : 'false') + '" aria-label="' + esc(it.title) + (done ? ' 완료 취소' : ' 완료') + '">' + (done ? '✓ 완료' : '완료') + '</button>' +
      '<button type="button" class="ml-edit" data-mom-edit="' + esc(it.id) + '" aria-label="' + esc(it.title) + ' 편집" title="편집">' + FD.icon('pencil', 13) + '</button>' +
      '<button type="button" class="ml-del" data-mom-del="' + esc(it.id) + '" aria-label="' + esc(it.title) + ' 삭제" title="삭제">✕</button>' +
      '</li>';
  }
  function renderMomChecklistModal() {
    var mod = id('momChecklistModal'), body = id('momListBody');
    if (!mod || !body) return;
    var now = new Date(), tk = todayKey(now);
    var m = now.getHours() * 60 + now.getMinutes();
    var all = momSorted(), todays = [], i;
    for (i = 0; i < all.length; i++) { if (momActiveToday(all[i], now)) todays.push(all[i]); }
    var doneCount = 0, nextId = '', nextMin = 100000;
    for (i = 0; i < todays.length; i++) {
      if (isMomDone(todays[i], tk)) { doneCount++; continue; }
      var tm0 = toMin(todays[i].time);
      if (tm0 >= m && tm0 < nextMin) { nextMin = tm0; nextId = todays[i].id; }
    }
    var list = momListFilter === 'all' ? all : todays;
    var h = '<div class="ml-top"><div class="ml-tabs" role="tablist" aria-label="엄마 체크리스트 범위">' +
      '<button type="button" class="ml-tab' + (momListFilter === 'today' ? ' on' : '') + '" data-ml-filter="today" role="tab" aria-selected="' + (momListFilter === 'today' ? 'true' : 'false') + '">오늘 ' + todays.length + '</button>' +
      '<button type="button" class="ml-tab' + (momListFilter === 'all' ? ' on' : '') + '" data-ml-filter="all" role="tab" aria-selected="' + (momListFilter === 'all' ? 'true' : 'false') + '">전체 ' + all.length + '</button>' +
      '</div><button type="button" class="ml-add" data-mom-add>' + FD.icon('plus', 12) + ' 추가</button></div>' +
      '<p class="ml-sum">오늘 완료 <b>' + doneCount + '/' + todays.length + '</b> · ' + esc(fmtDateShort(now)) + '</p>';
    if (list.length) {
      h += '<ul class="ml-list">';
      for (i = 0; i < list.length; i++) h += momCheckRowHTML(list[i], now, tk, m, nextId);
      h += '</ul>';
    } else {
      h += '<p class="ml-empty">' + (momListFilter === 'all' ? '아직 엄마 일정이 없어요. <b>＋ 추가</b>로 등원·하원·집안일을 넣어 보세요.' : '오늘 등록된 엄마 일정이 없어요.<br><b>전체</b>에서 다른 요일·날짜 일정을 볼 수 있어요.') + '</p>';
    }
    body.innerHTML = h;
    var sum = id('momListSum'); if (sum) sum.textContent = '오늘 ' + doneCount + '/' + todays.length;
    toggleClass(mod, 'kids-mode', !isMomMode());
    mod.hidden = false;
  }
  function openMomChecklistModal(filter) {
    momListFilter = filter === 'all' ? 'all' : 'today';
    momListOpen = true;
    renderMomChecklistModal();
  }
  function closeMomChecklistModal() {
    momListOpen = false;
    var m = id('momChecklistModal'); if (m) m.hidden = true;
  }

  /* V1.5.8 (sw v29) · 아빠 일정 전체 보기 전용 모달 — 아빠 일정만 깔끔하게 (아이·엄마 일정과 섞지 않음) */
  var dadListOpen = false;
  function dadCheckRowHTML(it) {
    var d = dadParse(it.text);
    return '<li class="ml-row" data-dlid="' + esc(it.id) + '">' +
      '<span class="ml-time' + (d.time ? '' : ' none') + '">' + esc(d.time || '—') + '</span>' +
      '<span class="ml-main"><span class="ml-name"><i class="mt-cat dt-cat"></i>' + esc(d.name) + '</span>' +
        '<span class="ml-sub">' + FD.icon('bell', 11) + ' 매일 · 아빠 일정</span></span>' +
      '</li>';
  }
  function renderDadChecklistModal() {
    var mod = id('dadChecklistModal'), body = id('dadListBody');
    if (!mod || !body) return;
    var src = dadList(), list = [], i, dd;
    for (i = 0; i < src.length; i++) { dd = dadParse(src[i].text); list.push({ id: src[i].id, text: src[i].text, time: dd.time, name: dd.name }); }
    list.sort(function (a, b) { return fcalTimeVal(a.time) - fcalTimeVal(b.time) || String(a.name).localeCompare(String(b.name)); });
    var h = '<div class="ml-top"><p class="ml-sum">오늘 아빠 일정 <b>' + list.length + '개</b> · 매일 반복</p>' +
      '<button type="button" class="ml-add" data-dad-open>' + FD.icon('pencil', 12) + ' 편집</button></div>';
    if (list.length) {
      h += '<ul class="ml-list">';
      for (i = 0; i < list.length; i++) h += dadCheckRowHTML(list[i]);
      h += '</ul>';
    } else {
      h += '<p class="ml-empty">아직 아빠 일정이 없어요.<br>엄마 모드에서 <b>편집</b>으로 출근·귀가·당직을 넣어 보세요.</p>';
    }
    body.innerHTML = h;
    var sum = id('dadListSum'); if (sum) sum.textContent = list.length + '개';
    toggleClass(mod, 'kids-mode', !isMomMode());
    mod.hidden = false;
  }
  function openDadChecklistModal() {
    dadListOpen = true;
    renderDadChecklistModal();
  }
  function closeDadChecklistModal() {
    dadListOpen = false;
    var m = id('dadChecklistModal'); if (m) m.hidden = true;
  }

  /* V1.5.4 (sw v25) · 📅 가족 월간 캘린더 모달 (ES5 · iOS 9.3.2)
     - 상단 헤더 날짜 앞 달력 아이콘(#openFamilyCalBtn) → 가족 전체 (5개 필터 모두 체크)
     - 엄마 체크리스트 제목 옆 달력 아이콘(#openMomCalBtn) → [엄마]만 체크된 상태로 열림
     - 체크한 필터만 달력 점(컬러 도트)과 날짜 상세 목록에 즉시 반영 */
  var FCAL_CATS = [
    { key: 'mom', label: '엄마', color: '#E06B92' },
    { key: 'dad', label: '아빠', color: '#4A80C4' },
    { key: 'k1', label: '첫째', color: '#E59882' },
    { key: 'k2', label: '둘째', color: '#62B094' },
    { key: 'vac', label: '방학·휴일', color: '#D8B44B' }
  ];
  var FCAL_CAT_BY_KEY = {};
  for (var fci = 0; fci < FCAL_CATS.length; fci++) FCAL_CAT_BY_KEY[FCAL_CATS[fci].key] = FCAL_CATS[fci];
  var FCAL_WD_KO = ['일', '월', '화', '수', '목', '금', '토'];
  var fcalOpen = false;
  var fcalYear = 0, fcalMonth = 0;
  var fcalSel = '';
  var fcalFilter = { mom: true, dad: true, k1: true, k2: true, vac: true };

  function fcalMomOn(it, dateKey) {
    if (!it) return false;
    if (it.date) return it.date === dateKey;
    var dow = FD.dateFromKey(dateKey).getDay();
    if (it.repeatDays === 'all') return true;
    if (Object.prototype.toString.call(it.repeatDays) === '[object Array]') return !it.repeatDays.length || it.repeatDays.indexOf(dow) >= 0;
    return true;
  }
  function fcalTimeVal(t) { return /^\d{1,2}:\d{2}$/.test(String(t || '')) ? toMin(t) : 9999; }
  function fcalDayInfo(dateKey) {
    var d = FD.dateFromKey(dateKey);
    var dow = d.getDay();
    var hol = FD.holidayOn(dateKey, state.family);
    var vac = FD.vacationRangeOn(dateKey, state.family);
    var mom = [], dad = [], kids = [], i;
    for (i = 0; i < state.momItems.length; i++) { if (fcalMomOn(state.momItems[i], dateKey)) mom.push(state.momItems[i]); }
    mom.sort(function (a, b) { return fcalTimeVal(a.time) - fcalTimeVal(b.time) || String(a.title).localeCompare(String(b.title)); });
    var dl = dadList();
    for (i = 0; i < dl.length; i++) { var dp = dadParse(dl[i].text); dad.push({ time: dp.time || '', title: dp.name || dl[i].text }); }
    dad.sort(function (a, b) { return fcalTimeVal(a.time) - fcalTimeVal(b.time); });
    var nk = Math.min(2, state.kids.length);
    for (i = 0; i < nk; i++) {
      var kid = state.kids[i];
      var sc = (kid.schedule || []).slice(0);
      sc.sort(function (a, b) { return toMin(a.time) - toMin(b.time); });
      kids.push({ kid: kid, sched: sc });
    }
    return { dateKey: dateKey, dow: dow, dayKey: FD.dayKeyOfDate(d), hol: hol, vac: vac, mom: mom, dad: dad, kids: kids };
  }
  function fcalDots(info) {
    var out = [], i;
    if (fcalFilter.mom && info.mom.length) {
      var rep = false, ones = 0;
      for (i = 0; i < info.mom.length; i++) { if (info.mom[i].date) ones++; else rep = true; }
      if (rep) out.push('mom');
      for (i = 0; i < ones; i++) out.push('mom');
    }
    if (fcalFilter.dad && info.dad.length) out.push('dad');
    if (fcalFilter.k1 && info.kids[0] && info.kids[0].sched.length) out.push('k1');
    if (fcalFilter.k2 && info.kids[1] && info.kids[1].sched.length) out.push('k2');
    if (fcalFilter.vac && (info.vac || info.hol)) out.push('vac');
    return out;
  }
  function renderFamilyCalendarDetail() {
    var panel = id('fcalDetail');
    if (!panel) return;
    var dk = fcalSel || todayKey();
    var info = fcalDayInfo(dk);
    var d = FD.dateFromKey(dk);
    var tk = todayKey();
    var h = '<div class="fcal-dstate"><div class="fcal-ddate">' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + FCAL_WD_KO[d.getDay()] + '요일' + (dk === tk ? ' <span class="fcal-todayb">오늘</span>' : '') + '</div>';
    var badges = '';
    if (fcalFilter.vac) {
      if (info.hol) badges += '<span class="fcal-badge hol">' + FD.icon('star', 11) + ' ' + esc(info.hol.label || '공휴일') + '</span>';
      if (info.vac) badges += '<span class="fcal-badge vac">' + esc(info.vac.label || '방학') + ' · ' + esc(String(info.vac.start || '').slice(5).replace('-', '/')) + '~' + esc(String(info.vac.end || '').slice(5).replace('-', '/')) + '</span>';
    }
    if (badges) h += '<div class="fcal-badges">' + badges + '</div>';
    h += '</div>';
    var rows = [], i;
    if (fcalFilter.mom) {
      for (i = 0; i < info.mom.length; i++) {
        var it = info.mom[i];
        rows.push({ cat: 'mom', time: it.time, title: it.title, meta: (it.date ? '1회' : momRepeatLabel(it.repeatDays)) + ' · ' + (it.category || '일정'), note: it.note || '' });
      }
    }
    if (fcalFilter.dad) {
      for (i = 0; i < info.dad.length; i++) rows.push({ cat: 'dad', time: info.dad[i].time, title: info.dad[i].title, meta: '매일' });
    }
    if (fcalFilter.k1 && info.kids[0]) {
      for (i = 0; i < info.kids[0].sched.length; i++) rows.push({ cat: 'k1', time: info.kids[0].sched[i].time, title: info.kids[0].sched[i].text, meta: info.kids[0].kid.name });
    }
    if (fcalFilter.k2 && info.kids[1]) {
      for (i = 0; i < info.kids[1].sched.length; i++) rows.push({ cat: 'k2', time: info.kids[1].sched[i].time, title: info.kids[1].sched[i].text, meta: info.kids[1].kid.name });
    }
    rows.sort(function (a, b) { return fcalTimeVal(a.time) - fcalTimeVal(b.time); });
    if (rows.length) {
      h += '<ul class="fcal-list">';
      for (i = 0; i < rows.length; i++) {
        var r = rows[i], c = FCAL_CAT_BY_KEY[r.cat];
        h += '<li class="fcal-row" data-fcal-rowcat="' + r.cat + '">' +
          '<i class="fcal-row-dot" style="background-color:' + c.color + '"></i>' +
          '<span class="fcal-row-time">' + esc(r.time || '—') + '</span>' +
          '<span class="fcal-row-main"><b class="fcal-row-title">' + esc(r.title) + '</b>' +
            (r.note ? '<span class="fcal-row-note">' + FD.icon('note', 10) + ' ' + esc(r.note) + '</span>' : '') +
          '</span>' +
          '<span class="fcal-row-meta">' + esc(r.meta) + '</span></li>';
      }
      h += '</ul>';
    } else {
      h += '<p class="fcal-empty">이 날은 표시할 일정이 없어요.</p>';
    }
    var sups = [];
    var supPairs = [['k1', 0], ['k2', 1]];
    for (i = 0; i < supPairs.length; i++) {
      if (!fcalFilter[supPairs[i][0]]) continue;
      var kd = info.kids[supPairs[i][1]];
      if (!kd) continue;
      var rowsS = (state.supplies && state.supplies[kd.kid.id]) || [];
      var lines = [], j;
      for (j = 0; j < rowsS.length; j++) {
        if (supRowHidden(rowsS[j])) continue;
        var v = String(rowsS[j][info.dayKey] || '').replace(/^\s+|\s+$/g, '');
        if (v) lines.push('<span class="fcal-sup-line"><b>' + esc(rowsS[j].label) + '</b> ' + esc(v) + '</span>');
      }
      if (lines.length) sups.push('<div class="fcal-sup" data-fcal-supcat="' + supPairs[i][0] + '"><div class="fcal-sup-head"><i class="fcal-row-dot" style="background-color:' + FCAL_CAT_BY_KEY[supPairs[i][0]].color + '"></i>' + esc(kd.kid.name) + ' · ' + FCAL_WD_KO[info.dow] + '요일 복장·준비물</div>' + lines.join('') + '</div>');
    }
    if (sups.length) h += '<div class="fcal-sups">' + sups.join('') + '</div>';
    /* V1.5.16 (sw v37): 아이별 미션 — 이 날짜의 요일별 반복 + 그 날짜만(일별) 일정 합산 · 엄마 모드에서 추가·편집·삭제 */
    var kmPairs = [['k1', 0], ['k2', 1]];
    for (var kpi = 0; kpi < kmPairs.length; kpi++) {
      if (!fcalFilter[kmPairs[kpi][0]]) continue;
      var kkd0 = info.kids[kmPairs[kpi][1]];
      if (!kkd0) continue;
      var kkid = kkd0.kid;
      var ksyn = FD.synthesize(kkid, dk, state.settings.scheduleMode, state.family);
      var kitems = (ksyn.items || []).slice(0);
      kitems.sort(function (a, b) { return toMin(a.time) - toMin(b.time); });
      h += '<div class="fcal-km" data-fcal-km="' + esc(kkid.id) + '">' +
        '<div class="fcal-km-head"><i class="fcal-row-dot" style="background-color:' + FCAL_CAT_BY_KEY[kmPairs[kpi][0]].color + '"></i>' +
          '<span class="fcal-km-title">' + esc(kkid.name) + ' · ' + (d.getMonth() + 1) + '/' + d.getDate() + ' ' + FCAL_WD_KO[d.getDay()] + '요일 미션</span>' +
          '<span class="fcal-km-n">' + kitems.length + '개</span>' +
          (isMomMode() ? '<button type="button" class="fcal-km-add" data-km-add="' + esc(kkid.id) + '">' + FD.icon('plus', 12) + ' 미션 추가</button>' : '') +
        '</div>';
      if (kitems.length) {
        h += '<ul class="fcal-km-list">';
        for (var kri = 0; kri < kitems.length; kri++) {
          var kit = kitems[kri];
          var kIsT = kit.source === 'temp';
          var kBadge = kIsT ? (String(kit.date || dk).slice(5).replace('-', '/') + ' · 이 날짜만') : (kit.days ? FD.daysLabel(kit.days) : '매일');
          var kBcls = kIsT ? 'date' : (kit.days ? 'days' : 'daily');
          h += '<li class="fcal-km-row' + (kit.done ? ' done' : '') + '" data-km-id="' + esc(kit.id) + '">' +
            '<span class="fcal-km-time">' + esc(kit.time) + '</span>' +
            '<span class="fcal-km-main"><b class="fcal-km-name">' + esc(kit.title) + '</b><span class="km-badge ' + kBcls + '">' + esc(kBadge) + '</span></span>' +
            (isMomMode() ? '<button type="button" class="km-btn" data-km-edit="' + esc(kkid.id + '|' + kit.id) + '" aria-label="' + esc(kit.title) + ' 편집" title="편집">' + FD.icon('pencil', 12) + '</button>' +
              '<button type="button" class="km-btn del" data-km-del="' + esc(kkid.id + '|' + kit.id) + '" aria-label="' + esc(kit.title) + ' 삭제" title="삭제">✕</button>' : '') +
            '</li>';
        }
        h += '</ul>';
      } else {
        h += '<p class="fcal-km-empty">이 날은 미션이 없어요.</p>';
      }
      h += '</div>';
    }
    if (isMomMode()) h += '<button type="button" class="fcal-addbtn" data-fcal-add="' + esc(dk) + '">' + FD.icon('plus', 14) + ' 이날 엄마 일정 추가</button>';
    panel.innerHTML = h;
  }
  function renderFamilyCalendar() {
    var mod = id('familyCalendarModal');
    if (!mod) return;
    var label = id('fcalMonthLabel');
    if (label) label.textContent = fcalYear + '년 ' + (fcalMonth + 1) + '월';
    var chips = id('fcalChips'), i, j;
    if (chips) {
      var ch = '';
      for (i = 0; i < FCAL_CATS.length; i++) {
        var c = FCAL_CATS[i], on = !!fcalFilter[c.key];
        ch += '<button type="button" class="fcal-chip' + (on ? ' on' : '') + '" data-fcal-cat="' + c.key + '" aria-pressed="' + (on ? 'true' : 'false') + '"><span class="fcal-chip-box" style="border-color:' + c.color + (on ? ';background-color:' + c.color : '') + '">' + (on ? '✓' : '') + '</span><i class="fcal-chip-dot" style="background-color:' + c.color + '"></i>' + c.label + '</button>';
      }
      chips.innerHTML = ch;
    }
    var wk = id('fcalWeekHead');
    if (wk) {
      var wh = '';
      for (i = 0; i < FCAL_WD_KO.length; i++) wh += '<span class="fcal-wd-c' + (i === 0 ? ' sun' : (i === 6 ? ' sat' : '')) + '">' + FCAL_WD_KO[i] + '</span>';
      wk.innerHTML = wh;
    }
    var tk = todayKey();
    var first = new Date(fcalYear, fcalMonth, 1);
    var start = FD.addDays(first, -first.getDay());
    var h = '';
    for (i = 0; i < 42; i++) {
      var d = FD.addDays(start, i);
      var dk = todayKey(d);
      var inMonth = d.getMonth() === fcalMonth;
      var info = fcalDayInfo(dk);
      var dots = fcalDots(info);
      var cls = 'fcal-cell';
      if (!inMonth) cls += ' out';
      if (dk === tk) cls += ' today';
      if (dk === fcalSel) cls += ' sel';
      if (info.vac) cls += ' vac';
      if (info.hol) cls += ' hol';
      var inner = '<span class="fcal-num">' + d.getDate() + '</span>';
      if (info.hol) inner += '<span class="fcal-tag hol">' + esc(info.hol.label || '공휴일') + '</span>';
      else if (info.vac) inner += '<span class="fcal-tag vac">' + esc(info.vac.label || '방학') + '</span>';
      inner += '<span class="fcal-dots">';
      var maxD = Math.min(5, dots.length);
      for (j = 0; j < maxD; j++) { var dc = FCAL_CAT_BY_KEY[dots[j]]; inner += '<i class="fcal-dot" style="background-color:' + dc.color + '" title="' + dc.label + '"></i>'; }
      if (dots.length > 5) inner += '<b class="fcal-plus">+' + (dots.length - 5) + '</b>';
      inner += '</span>';
      h += '<button type="button" class="' + cls + '" data-fcal-date="' + dk + '" aria-label="' + esc((d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + FCAL_WD_KO[d.getDay()] + '요일') + '" aria-pressed="' + (dk === fcalSel ? 'true' : 'false') + '">' + inner + '</button>';
    }
    var grid = id('fcalGrid');
    if (grid) grid.innerHTML = h;
    renderFamilyCalendarDetail();
    toggleClass(mod, 'kids-mode', !isMomMode());
    mod.hidden = false;
    fcalOpen = true;
  }
  function openFamilyCalendar(scope) {
    var now = new Date();
    fcalYear = now.getFullYear(); fcalMonth = now.getMonth(); fcalSel = todayKey(now);
    /* V1.5.8 (sw v29): scope 'mom' = 엄마만 · 'dad' = 아빠만 · 그 외 = 가족 전체 */
    if (scope === 'mom') fcalFilter = { mom: true, dad: false, k1: false, k2: false, vac: false };
    else if (scope === 'dad') fcalFilter = { mom: false, dad: true, k1: false, k2: false, vac: false };
    else fcalFilter = { mom: true, dad: true, k1: true, k2: true, vac: true };
    renderFamilyCalendar();
  }
  function closeFamilyCalendar() {
    fcalOpen = false;
    var m = id('familyCalendarModal');
    if (m) m.hidden = true;
  }
  function fcalShiftMonth(delta) {
    var d = new Date(fcalYear, fcalMonth + delta, 1);
    fcalYear = d.getFullYear(); fcalMonth = d.getMonth();
    var td = new Date();
    fcalSel = (td.getFullYear() === fcalYear && td.getMonth() === fcalMonth) ? todayKey(td) : (fcalYear + '-' + pad2(fcalMonth + 1) + '-01');
    renderFamilyCalendar();
  }
  function fcalGoToday() {
    var now = new Date();
    fcalYear = now.getFullYear(); fcalMonth = now.getMonth(); fcalSel = todayKey(now);
    renderFamilyCalendar();
  }
  function fcalPickDate(dk) {
    if (!FD.validDateKey(dk)) return;
    fcalSel = dk;
    var d = FD.dateFromKey(dk);
    fcalYear = d.getFullYear(); fcalMonth = d.getMonth();
    renderFamilyCalendar();
  }

  function renderMomPanel() {
    var p = id('momPanel');
    if (!p) return;
    var isMom = state.ui.activeTab === 'mom';
    toggleClass(p, 'show', isMom);
    p.hidden = !isMom;
    var appEl = id('app');
    if (appEl) toggleClass(appEl, 'mom-active', isMom);
    renderModeBar();
    renderDadPanel();
    renderMomToday();
    if (momListOpen) renderMomChecklistModal();
    if (dadListOpen) renderDadChecklistModal();
    if (fcalOpen) renderFamilyCalendar();
    if (!isMom) return;
    var now = new Date();
    var tk = todayKey(now);
    var m = now.getHours() * 60 + now.getMinutes();
    var items = momSorted();
    var todays = [], i;
    for (i = 0; i < items.length; i++) { if (momActiveToday(items[i], now)) todays.push(items[i]); }
    var doneCount = 0;
    var nextId = '', nextMin = 100000;
    for (i = 0; i < todays.length; i++) {
      if (isMomDone(todays[i], tk)) { doneCount++; continue; }
      var tm0 = toMin(todays[i].time);
      if (tm0 >= m && tm0 < nextMin) { nextMin = tm0; nextId = todays[i].id; }
    }
    var rows = '';
    for (i = 0; i < items.length; i++) {
      var it = items[i];
      var act = momActiveToday(it, now);
      var done = isMomDone(it, tk);
      var tm = toMin(it.time);
      var rb = Math.max(0, Math.round(parseInt(it.remindBefore, 10) || 0));
      var cls = 'mrow';
      if (!act) cls += ' offday';
      else if (done) cls += ' done';
      else if (tm < m) cls += ' past';
      if (act && !done && it.id === nextId) {
        cls += ' next';
        if (tm - m <= 30 || momAlertMin(it) <= m) cls += ' imminent';
      }
      var cc = MOM_CAT_COLORS[it.category] || '#F6DA7F';
      rows += '<li class="' + cls + '" data-mid="' + esc(it.id) + '">' +
        '<span class="mr-time">' + esc(it.time) + '</span>' +
        '<span class="mr-cat" style="background-color:' + cc + '">' + esc(it.category) + '</span>' +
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
    }
    p.innerHTML =
      '<div class="mom-head">' +
        '<div class="mom-headline">' +
          '<h2 class="mom-title">' + FD.icon('mom', 21) + ' 엄마 일정</h2>' +
          '<span class="mom-sum" id="momSummary">오늘 완료 ' + doneCount + '/' + todays.length + '</span>' +
          '<span class="mom-date">' + esc(fmtDateShort(now)) + '</span>' +
        '</div>' +
        '<div class="mom-actions">' +
          '<button type="button" class="mbtn" data-mom-preview>' + FD.icon('bell', 13) + ' 알림 미리듣기</button>' +
          '<button type="button" class="mbtn primary" data-mom-add>' + FD.icon('plus', 13) + ' 일정 추가</button>' +
        '</div>' +
      '</div>' +
      '<div class="mom-card">' +
        (rows ? '<ul class="momlist" id="momList">' + rows + '</ul>' : '<p class="mom-empty">아직 엄마 일정이 없어요. <b>＋ 일정 추가</b>로 등원·하원·집안일을 넣어 보세요.</p>') +
        '<p class="mom-tip">' + FD.icon('bell', 12) + ' 알림 시각이 되면 <b>맑은 차임벨 + 한국어 음성 + 화면 팝업</b>으로 알려드려요. <b>5분 뒤 다시 알림</b>도 고를 수 있어요.</p>' +
      '</div>';
  }

  /* ---------------- 엄마 일정 추가·편집 모달 ---------------- */
  var momEdit = { id: null, days: [0, 1, 2, 3, 4, 5, 6] };
  function momEditDesc() {
    var body = id('momEditBody');
    var tmEl = body && qs('[data-mf="time"]', body);
    var rbEl = body && qs('[data-mf="remindBefore"]', body);
    var dtEl = body && qs('[data-mf="date"]', body);
    var tm = normTime(tmEl ? tmEl.value : '09:00');
    var rb = Math.max(0, Math.min(180, parseInt((rbEl && rbEl.value) || '0', 10) || 0));
    var am = Math.max(0, toMin(tm) - rb);
    var dtxt = '';
    var dv = dtEl ? String(dtEl.value || '').slice(0, 10) : '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(dv)) {
      var d0 = FD.dateFromKey(dv);
      dtxt = ' · ' + (d0.getMonth() + 1) + '/' + d0.getDate() + '(' + ['일', '월', '화', '수', '목', '금', '토'][d0.getDay()] + ') 1회';
    }
    return '알림 시각: ' + minToHHMM(am) + ' (' + tm + ' 일정' + (rb > 0 ? ' · ' + rb + '분 전' : ' · 정시') + dtxt + ')';
  }
  function openMomEdit(mid, presetDate) {
    if (!isMomMode()) return;
    var it = mid ? findById(state.momItems, mid) : null;
    momEdit.id = it ? it.id : null;
    var preset = (!it && /^\d{4}-\d{2}-\d{2}$/.test(String(presetDate || ''))) ? String(presetDate) : '';
    var src = it || { time: '09:00', title: '', category: '일정', remindBefore: 10, repeatDays: 'all', note: '', date: preset };
    momEdit.days = src.repeatDays === 'all'
      ? [0, 1, 2, 3, 4, 5, 6]
      : (Object.prototype.toString.call(src.repeatDays) === '[object Array]' && src.repeatDays.length ? src.repeatDays.slice(0) : [0, 1, 2, 3, 4, 5, 6]);
    renderMomEdit(src);
    id('momEditModal').hidden = false;
  }
  function closeMomEdit() {
    var mEl = id('momEditModal');
    if (mEl) mEl.hidden = true;
    momEdit.id = null;
  }
  function renderMomEdit(src) {
    var body = id('momEditBody');
    if (!body) return;
    var ti = id('momEditTitle');
    if (ti) ti.innerHTML = momEdit.id ? FD.icon('pencil', 18) + ' 엄마 일정 편집' : FD.icon('mom', 18) + ' 엄마 일정 추가';
    var all = momEdit.days.length === 7;
    var rb0 = Math.max(0, Math.round(parseInt(src.remindBefore, 10) || 0));
    var catOpts = '';
    for (var i = 0; i < MOM_CATEGORIES.length; i++) {
      catOpts += '<option value="' + MOM_CATEGORIES[i] + '"' + (MOM_CATEGORIES[i] === src.category ? ' selected' : '') + '>' + MOM_CATEGORIES[i] + '</option>';
    }
    var quick = [0, 10, 30, 60], qh = '';
    for (var q = 0; q < quick.length; q++) qh += '<button type="button" class="kchip' + (rb0 === quick[q] ? ' on' : '') + '" data-mom-quick="' + quick[q] + '">' + (quick[q] === 0 ? '정시' : quick[q] + '분 전') + '</button>';
    var dh = '<button type="button" class="kchip' + (all ? ' on' : '') + '" data-mom-day="all">매일</button>';
    for (var d = 0; d < 7; d++) dh += '<button type="button" class="kchip mday' + (momEdit.days.indexOf(d) >= 0 ? ' on' : '') + '" data-mom-day="' + d + '">' + MOM_DAY_NAMES[d] + '</button>';
    body.innerHTML =
      '<div class="grid2">' +
        '<label class="fld"><span>시간 (HH:MM)</span><input type="text" maxlength="5" data-mf="time" value="' + esc(normTime(src.time)) + '" placeholder="15:30"></label>' +
        '<label class="fld"><span>제목</span><input type="text" maxlength="30" data-mf="title" value="' + esc(src.title || '') + '" placeholder="예: 하원 시간"></label>' +
        '<label class="fld"><span>카테고리</span><select data-mf="category">' + catOpts + '</select></label>' +
        '<label class="fld"><span>몇 분 전에 알릴까요?</span><input type="number" min="0" max="180" step="5" data-mf="remindBefore" value="' + rb0 + '"></label>' +
      '</div>' +
      '<div class="chip-row mom-quick">' + qh + '</div>' +
      '<div class="fld mom-date-fld"><span>날짜 <small>선택 · 1회 일정 (비우면 아래 반복 요일대로 반복)</small></span>' +
        '<input type="text" class="ed-date" maxlength="10" data-mf="date" value="' + esc(src.date || '') + '" placeholder="YYYY-MM-DD" aria-label="엄마 일정 날짜 (선택)">' +
        '<div class="chip-row mom-date-quick">' +
          '<button type="button" class="kchip" data-mom-dquick="today">오늘</button>' +
          '<button type="button" class="kchip" data-mom-dquick="tom">내일</button>' +
          '<button type="button" class="kchip" data-mom-dquick="clear">반복으로</button>' +
        '</div></div>' +
      '<label class="fld"><span>메모 (선택)</span><input type="text" maxlength="80" data-mf="note" value="' + esc(src.note || '') + '" placeholder="예: 가방 챙기기 · 우산"></label>' +
      '<div class="fld"><span>반복 <small>요일을 눌러 켜고 끄세요</small></span><div class="chip-row mom-days">' + dh + '</div></div>' +
      '<p class="note mom-edit-desc" id="momEditDesc"></p>' +
      '<div class="panel-foot">' +
        (momEdit.id ? '<button type="button" class="btn btn-sm btn-danger-soft" data-mom-edit-del>삭제</button>' : '') +
        '<button type="button" class="btn btn-soft" data-mom-edit-cancel>취소</button>' +
        '<button type="button" class="btn btn-primary" data-mom-edit-save>저장</button>' +
      '</div>';
    var desc = id('momEditDesc');
    if (desc) desc.innerHTML = FD.icon('bell', 12) + ' ' + esc(momEditDesc());
  }
  function refreshMomDayChips() {
    var body = id('momEditBody');
    if (!body) return;
    var all = momEdit.days.length === 7;
    var btns = qsa('[data-mom-day]', body);
    for (var i = 0; i < btns.length; i++) {
      var v = attr(btns[i], 'data-mom-day');
      toggleClass(btns[i], 'on', v === 'all' ? all : momEdit.days.indexOf(parseInt(v, 10)) >= 0);
    }
  }
  function saveMomEdit() {
    var body = id('momEditBody');
    if (!body) return;
    var qTime = qs('[data-mf="time"]', body), qTitle = qs('[data-mf="title"]', body), qCat = qs('[data-mf="category"]', body);
    var qRb = qs('[data-mf="remindBefore"]', body), qNote = qs('[data-mf="note"]', body);
    var time = normTime(qTime ? qTime.value : '09:00');
    var title = String((qTitle && qTitle.value) || '').trim().slice(0, 30);
    if (!title) { toast('제목을 적어 주세요 (예: 하원 시간)'); if (qTitle) qTitle.focus(); return; }
    var category = (qCat && MOM_CATEGORIES.indexOf(qCat.value) >= 0) ? qCat.value : '일정';
    var remindBefore = Math.max(0, Math.min(180, parseInt((qRb && qRb.value) || '0', 10) || 0));
    var qDate = qs('[data-mf="date"]', body);
    var dateV = qDate ? String(qDate.value || '').slice(0, 10) : '';
    var dateV2 = /^\d{4}-\d{2}-\d{2}$/.test(dateV) ? dateV : '';
    var note = String((qNote && qNote.value) || '').trim().slice(0, 80);
    var days = momEdit.days.slice(0);
    days.sort(function (a, b) { return a - b; });
    var repeatDays = days.length === 7 ? 'all' : days;
    var wasEdit = !!momEdit.id;
    if (wasEdit) {
      var it = findById(state.momItems, momEdit.id);
      if (it) { it.time = time; it.title = title; it.category = category; it.remindBefore = remindBefore; it.note = note; it.repeatDays = repeatDays; it.date = dateV2; it.u = Date.now(); }
    } else {
      state.momItems.push({ id: uid('m'), time: time, title: title, category: category, remindBefore: remindBefore, repeatDays: repeatDays, date: dateV2, done: false, doneOn: null, note: note, u: Date.now() });
    }
    closeMomEdit();
    touch();
    renderMomPanel();
    renderFamilyBar();
    if (momListOpen) renderMomChecklistModal();
    if (fcalOpen) renderFamilyCalendar();
    if (settingsUI.open && settingsUI.tab === 'mom') renderSettingsTab(true);
    toast(wasEdit ? '✏️ 엄마 일정을 고쳤어요' : (dateV2 ? '＋ ' + momDateLabel({ date: dateV2 }) + ' 1회 엄마 일정을 추가했어요' : '＋ 엄마 일정을 추가했어요'));
  }

  /* ---------------- V1.5.16 (sw v37): 아이 미션 추가/편집 모달 (요일별 반복 ↔ 이 날짜만) ---------------- */
  function findKidMission(kid, mid) {
    if (!kid) return null;
    var i, j;
    var tp = kid.tempItems || [];
    for (i = 0; i < tp.length; i++) { if (tp[i].id === mid) return { kind: 'temp', id: mid, item: tp[i] }; }
    var pl = kid.plan || {}, secs = ['morning', 'evening', 'vacation'];
    for (i = 0; i < secs.length; i++) {
      var arr = pl[secs[i]] || [];
      for (j = 0; j < arr.length; j++) { if (arr[j].id === mid) return { kind: 'repeat', id: mid, sec: secs[i], bucket: '', item: arr[j] }; }
    }
    for (i = 0; i < FD.DAY_KEYS.length; i++) {
      var dk = FD.DAY_KEYS[i], dl = (pl.days && pl.days[dk]) || [];
      for (j = 0; j < dl.length; j++) { if (dl[j].id === mid) return { kind: 'repeat', id: mid, sec: 'day', bucket: dk, item: dl[j] }; }
    }
    return null;
  }
  function deleteKidMission(kid, found) {
    if (!kid || !found) return false;
    var it = found.item, title = it.title || '미션';
    var msg = found.kind === 'temp' ? ('“' + title + '” 미션을 삭제할까요? (이 날짜 하루 일정)')
      : ('“' + title + '” 미션을 삭제할까요?' + (it.days ? ' (' + FD.daysLabel(it.days) + ' 반복 미션 — 그 요일들에서 모두 사라져요)' : ' (매일 반복 미션)'));
    if (!window.confirm(msg)) return false;
    var now = Date.now();
    if (!state.tombstones || typeof state.tombstones !== 'object') state.tombstones = {};
    var prevRev = (state.meta && +state.meta.updatedAt) || 0;
    var tombVal = Math.max(now, prevRev + 1, (+it.u || 0) + 1);
    var i, out;
    if (found.kind === 'temp') {
      out = [];
      for (i = 0; i < (kid.tempItems || []).length; i++) { if (kid.tempItems[i].id !== found.id) out.push(kid.tempItems[i]); }
      kid.tempItems = out;
      state.tombstones['temp:' + found.id] = tombVal;
    } else if (found.sec === 'day') {
      out = [];
      var dl = kid.plan.days[found.bucket] || [];
      for (i = 0; i < dl.length; i++) { if (dl[i].id !== found.id) out.push(dl[i]); }
      kid.plan.days[found.bucket] = out;
      state.tombstones['routine:day:' + found.bucket + ':' + found.id] = tombVal;
      dedupeDayCopies(kid, found.id, found.bucket, now);
    } else {
      out = [];
      var sl = kid.plan[found.sec] || [];
      for (i = 0; i < sl.length; i++) { if (sl[i].id !== found.id) out.push(sl[i]); }
      kid.plan[found.sec] = out;
      state.tombstones['routine:' + found.sec + ':-:' + found.id] = tombVal;
    }
    if (state.running[kid.id] && state.running[kid.id].rid === found.id) delete state.running[kid.id];
    kid.u = now;
    touch(); softRefresh();
    if (fcalOpen) renderFamilyCalendar();
    if (settingsUI.open && settingsUI.tab === 'kids') renderSettingsTab(true);
    toast('미션을 삭제했어요');
    return true;
  }
  var kmEdit = { kidId: null, kind: null, id: null, mode: 'date', date: '', days: FD.DAY_KEYS.slice(0), sec: '', bucket: '' };
  function kmWeekdayOf(dateStr) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
    if (!m) return FD.dayKeyOfDate(new Date());
    return FD.dayKeyOfDate(new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10)));
  }
  function openKidMissionModal(kidId, presetDate, editId) {
    if (!isMomMode()) return;
    var kid = kidById(kidId);
    if (!kid) return;
    var date0 = /^\d{4}-\d{2}-\d{2}$/.test(String(presetDate || '')) ? presetDate : (fcalSel || todayKey());
    kmEdit.kidId = kidId; kmEdit.kind = null; kmEdit.id = null; kmEdit.mode = 'date'; kmEdit.date = date0; kmEdit.days = [kmWeekdayOf(date0)]; kmEdit.sec = ''; kmEdit.bucket = '';
    if (editId) {
      var f = findKidMission(kid, editId);
      if (f) {
        kmEdit.kind = f.kind; kmEdit.id = editId;
        if (f.kind === 'temp') { kmEdit.mode = 'date'; kmEdit.date = f.item.date || date0; }
        else {
          kmEdit.mode = 'repeat';
          kmEdit.days = FD.normDays(f.item.days) || (f.sec === 'day' && f.bucket ? [f.bucket] : FD.DAY_KEYS.slice(0));
          kmEdit.sec = f.sec; kmEdit.bucket = f.bucket;
        }
      }
    }
    renderKidMissionModal();
    id('kidMissionModal').hidden = false;
  }
  function closeKidMissionModal() {
    var m = id('kidMissionModal');
    if (m) m.hidden = true;
    kmEdit.kidId = null; kmEdit.id = null; kmEdit.kind = null;
  }
  function renderKidMissionModal() {
    var body = id('kidMissionBody');
    if (!body) return;
    var kid = kidById(kmEdit.kidId);
    if (!kid) return;
    var f = (kmEdit.id) ? findKidMission(kid, kmEdit.id) : null;
    var src = f ? f.item : { time: '09:00', title: '', min: 10, category: '생활', note: '' };
    var title = id('kidMissionTitle');
    if (title) title.innerHTML = FD.icon('star', 18) + ' ' + esc(kid.name) + (kmEdit.id ? ' 미션 편집' : ' 미션 추가');
    var isDate = kmEdit.mode === 'date';
    var days = FD.normDays(kmEdit.days) || [];
    var all = days.length === 7;
    var wkd = days.join(',') === 'mon,tue,wed,thu,fri';
    var wke = days.join(',') === 'sat,sun';
    var dayPills = '', i;
    for (i = 0; i < FD.DAY_KEYS.length; i++) {
      var d = FD.DAY_KEYS[i], on = days.indexOf(d) >= 0;
      dayPills += '<button type="button" class="rp-pill' + (on ? ' on' : '') + '" data-km-day="' + d + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + FD.DAY_KO[d] + '</button>';
    }
    var catOpts = '';
    for (i = 0; i < FD.CATS.length; i++) catOpts += '<option value="' + FD.CATS[i] + '"' + (FD.CATS[i] === (src.category || '생활') ? ' selected' : '') + '>' + FD.CATS[i] + '</option>';
    body.innerHTML =
      '<div class="chip-row km-modes" role="tablist" aria-label="반복 방식">' +
        '<button type="button" class="kchip' + (isDate ? ' on' : '') + '" data-km-mode="date" role="tab" aria-selected="' + (isDate ? 'true' : 'false') + '">이 날짜만</button>' +
        '<button type="button" class="kchip' + (!isDate ? ' on' : '') + '" data-km-mode="repeat" role="tab" aria-selected="' + (!isDate ? 'true' : 'false') + '">요일별 반복</button>' +
      '</div>' +
      '<div class="grid2">' +
        '<label class="fld"><span>시간 (HH:MM)</span><input type="text" class="ed-time" maxlength="5" data-kmf="time" value="' + esc(normTime(src.time)) + '" placeholder="09:00"></label>' +
        '<label class="fld"><span>제목</span><input type="text" maxlength="30" data-kmf="title" value="' + esc(src.title || '') + '" placeholder="예: 수영 · 피아노"></label>' +
        '<label class="fld"><span>분</span><input type="number" min="1" max="240" data-kmf="min" value="' + (parseInt(src.min, 10) || 10) + '"></label>' +
        '<label class="fld"><span>분류</span><select data-kmf="category">' + catOpts + '</select></label>' +
      '</div>' +
      '<label class="fld"><span>메모 (선택)</span><input type="text" maxlength="80" data-kmf="note" value="' + esc(src.note || '') + '" placeholder="예: 물놀이 가방"></label>' +
      '<div class="km-mode-box km-date' + (isDate ? ' on' : '') + '" data-km-datebox>' +
        '<label class="fld"><span>날짜 (YYYY-MM-DD) <small>이 날짜 하루만 보여요</small></span><input type="text" class="ed-date" maxlength="10" data-kmf="date" value="' + esc(kmEdit.date || '') + '" aria-label="미션 날짜"></label>' +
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
    var body = id('kidMissionBody');
    if (!body) return;
    var isDate = kmEdit.mode === 'date';
    var kmBtns = qsa('[data-km-mode]', body), i;
    for (i = 0; i < kmBtns.length; i++) { var onm = (attr(kmBtns[i], 'data-km-mode') === 'date') === isDate; toggleClass(kmBtns[i], 'on', onm); kmBtns[i].setAttribute('aria-selected', onm ? 'true' : 'false'); }
    var db = qs('[data-km-datebox]', body); if (db) toggleClass(db, 'on', isDate);
    var rb = qs('[data-km-repbox]', body); if (rb) toggleClass(rb, 'on', !isDate);
    var days = FD.normDays(kmEdit.days) || [];
    var all = days.length === 7;
    var dp = qsa('[data-km-day]', body);
    for (i = 0; i < dp.length; i++) { var ond = days.indexOf(attr(dp[i], 'data-km-day')) >= 0; toggleClass(dp[i], 'on', ond); dp[i].setAttribute('aria-pressed', ond ? 'true' : 'false'); }
    var qb = qsa('[data-km-quick]', body);
    for (i = 0; i < qb.length; i++) {
      var qk = attr(qb[i], 'data-km-quick');
      var onq = qk === 'all' ? all : (qk === 'weekday' ? days.join(',') === 'mon,tue,wed,thu,fri' : days.join(',') === 'sat,sun');
      toggleClass(qb[i], 'on', onq);
    }
    var bd = qs('[data-km-daysbadge]', body); if (bd) bd.textContent = days.length ? FD.daysLabel(days) : '요일 선택';
  }
  function saveKidMission() {
    var body = id('kidMissionBody');
    if (!body) return;
    var kid = kidById(kmEdit.kidId);
    if (!kid) return;
    var qTime = qs('[data-kmf="time"]', body), qTitle = qs('[data-kmf="title"]', body), qMin = qs('[data-kmf="min"]', body), qCat = qs('[data-kmf="category"]', body), qNote = qs('[data-kmf="note"]', body), qDate = qs('[data-kmf="date"]', body);
    var time = normTime(qTime ? qTime.value : '09:00');
    var title = String((qTitle && qTitle.value) || '').replace(/^\s+|\s+$/g, '').slice(0, 30);
    if (!title) { toast('제목을 적어 주세요 (예: 수영)'); if (qTitle) qTitle.focus(); return; }
    var min = Math.max(1, Math.min(600, parseInt((qMin && qMin.value) || '10', 10) || 10));
    var category = (qCat && FD.CATS.indexOf(qCat.value) >= 0) ? qCat.value : '생활';
    var note = String((qNote && qNote.value) || '').replace(/^\s+|\s+$/g, '').slice(0, 80);
    var now = Date.now(), i, out;
    if (kmEdit.mode === 'date') {
      var dv = qDate ? String(qDate.value || '').slice(0, 10) : '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dv)) { toast('날짜를 YYYY-MM-DD 형식으로 적어 주세요'); return; }
      if (kmEdit.kind === 'temp' && kmEdit.id) {
        var tit = (kid.tempItems || []).filter(function (x) { return x.id === kmEdit.id; })[0];
        if (tit) { tit.date = dv; tit.time = time; tit.title = title; tit.min = min; tit.category = category; tit.note = note; tit.u = now; }
      } else {
        if (kmEdit.kind === 'repeat' && kmEdit.id) {
          var f = findKidMission(kid, kmEdit.id);
          if (f && f.kind === 'repeat') {
            if (!state.tombstones) state.tombstones = {};
            if (f.sec === 'day') { out = []; var dl0 = kid.plan.days[f.bucket] || []; for (i = 0; i < dl0.length; i++) { if (dl0[i].id !== f.id) out.push(dl0[i]); } kid.plan.days[f.bucket] = out; state.tombstones['routine:day:' + f.bucket + ':' + f.id] = now; }
            else { out = []; var sl0 = kid.plan[f.sec] || []; for (i = 0; i < sl0.length; i++) { if (sl0[i].id !== f.id) out.push(sl0[i]); } kid.plan[f.sec] = out; state.tombstones['routine:' + f.sec + ':-:' + f.id] = now; }
          }
        }
        kid.tempItems = kid.tempItems || [];
        var dup = false;
        for (i = 0; i < kid.tempItems.length; i++) { if (kid.tempItems[i].date === dv && kid.tempItems[i].time === time && kid.tempItems[i].title === title) dup = true; }
        if (dup) { toast('같은 날짜·시간에 같은 미션이 이미 있어요'); return; }
        kid.tempItems.push({ id: uid('t'), date: dv, time: time, title: title, min: min, category: category, linkedSupplyId: '', note: note, u: now });
      }
      kid.u = now;
    } else {
      var days = FD.normDays(kmEdit.days);
      if (!days || !days.length) { toast('요일을 하나 이상 골라 주세요'); return; }
      if (kmEdit.kind === 'repeat' && kmEdit.id) {
        var f2 = findKidMission(kid, kmEdit.id);
        if (f2 && f2.kind === 'repeat') {
          f2.item.time = time; f2.item.title = title; f2.item.min = min; f2.item.category = category; f2.item.note = note; f2.item.u = now;
          FD.setItemDays(f2.item, days);
          if (f2.sec === 'day' && f2.bucket) dedupeDayCopies(kid, f2.id, f2.bucket, now);
        }
      } else {
        if (kmEdit.kind === 'temp' && kmEdit.id) {
          if (!state.tombstones) state.tombstones = {};
          out = [];
          for (i = 0; i < (kid.tempItems || []).length; i++) { if (kid.tempItems[i].id !== kmEdit.id) out.push(kid.tempItems[i]); }
          kid.tempItems = out;
          state.tombstones['temp:' + kmEdit.id] = now;
        }
        var bucket = days[0];
        var nt = FD.newSourceItem({ id: uid('r'), time: time, title: title, min: min, category: category, note: note, u: now, days: days });
        var list = kid.plan.days[bucket];
        var dup2 = false;
        for (i = 0; i < list.length; i++) { if (list[i].title === nt.title && list[i].time === nt.time) dup2 = true; }
        if (dup2) { toast('같은 시간에 같은 미션이 이미 있어요'); return; }
        list.push(nt);
      }
      kid.u = now;
    }
    var wasKEdit = !!kmEdit.kind, kMode = kmEdit.mode, kDate = kmEdit.date;
    closeKidMissionModal();
    touch(); softRefresh();
    if (fcalOpen) renderFamilyCalendar();
    if (settingsUI.open && settingsUI.tab === 'kids') renderSettingsTab(true);
    toast(wasKEdit ? '✏️ 미션을 고쳤어요' : (kMode === 'date' ? '＋ ' + String(kDate || '이 날짜').slice(5).replace('-', '/') + ' 이 날짜만 미션을 추가했어요' : '＋ 미션을 추가했어요'));
  }

  /* ---------------- weather (같은 출처 weather.json 1순위 → Open-Meteo → 프록시 폴백 · 남양주 다산동 · XHR) ---------------- */
  var WEATHER_PLACE = '남양주 다산동';
  var WEATHER_LAT = 37.6249, WEATHER_LON = 127.1520;
  var WEATHER_URL = 'https://api.open-meteo.com/v1/forecast?latitude=37.6249&longitude=127.1520&current=temperature_2m,apparent_temperature,weather_code,relative_humidity_2m&daily=temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max&timezone=Asia%2FSeoul&forecast_days=1';
  /* iOS 9.3.2는 Let's Encrypt(ISRG Root X1, iOS 10+)를 신뢰하지 않아 Open-Meteo 직접 요청의 TLS 검증이 실패해요.
     → 1순위: GitHub Actions가 30분마다 갱신하는 같은 출처 ./weather.json (외부 TLS/CORS 문제 0%)
     → 실패하면 기존 Open-Meteo 직접 요청 → iOS 9가 신뢰하는 루트(GlobalSign 교차서명) 공개 프록시 1회 재시도 */
  var WEATHER_JSON = './weather.json';
  var WEATHER_JSON_BUCKET = 30 * 60 * 1000;
  var WEATHER_PROXY = 'https://api.allorigins.win/get?url=';
  var WMO = {
    0: ['☀️', '맑음'], 1: ['🌤️', '대체로 맑음'], 2: ['⛅', '구름 조금'], 3: ['☁️', '흐림'],
    45: ['🌫️', '안개'], 48: ['🌫️', '서리 안개'],
    51: ['🌦️', '약한 이슬비'], 53: ['🌦️', '이슬비'], 55: ['🌦️', '짙은 이슬비'], 56: ['🌧️', '어는 이슬비'], 57: ['🌧️', '어는 이슬비'],
    61: ['🌧️', '약한 비'], 63: ['🌧️', '비'], 65: ['🌧️', '강한 비'], 66: ['🌧️', '어는 비'], 67: ['🌧️', '어는 비'],
    71: ['🌨️', '약한 눈'], 73: ['🌨️', '눈'], 75: ['🌨️', '강한 눈'], 77: ['🌨️', '눈알'],
    80: ['🌦️', '약한 소나기'], 81: ['🌧️', '소나기'], 82: ['⛈️', '강한 소나기'], 85: ['🌨️', '눈 소나기'], 86: ['🌨️', '강한 눈 소나기'],
    95: ['⛈️', '뇌우'], 96: ['⛈️', '우박 뇌우'], 99: ['⛈️', '강한 우박 뇌우']
  };
  var weather = null;
  var wLoading = false;

  /* 설정에 다른 지역 좌표(weatherLat/weatherLon)가 있으면 내장 weather.json 대신 그 좌표로 직접 조회 */
  function weatherLocOverride() {
    try {
      var s = (state && state.settings) ? state.settings : {};
      var lat = parseFloat(s.weatherLat), lon = parseFloat(s.weatherLon);
      if (!isNaN(lat) && !isNaN(lon) && (Math.abs(lat - WEATHER_LAT) > 0.0001 || Math.abs(lon - WEATHER_LON) > 0.0001)) {
        return { lat: lat, lon: lon, place: s.weatherPlace || '내 지역' };
      }
    } catch (eW0) {}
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
    try {
      var j = JSON.parse(localStorage.getItem(WEATHER_KEY) || 'null');
      return (j && typeof j === 'object') ? j : null;
    } catch (e23) { return null; }
  }
  function saveWeatherCache() {
    try { localStorage.setItem(WEATHER_KEY, JSON.stringify(weather)); } catch (e24) {}
  }

  function loadWeatherNow(opts) {
    if (wLoading) return;
    opts = opts || {};
    var loc = weatherLocOverride();
    /* 1순위 local(같은 출처 ./weather.json) → 2순위 direct(Open-Meteo) → 3순위 proxy(allorigins) */
    var source = opts.source || (loc ? 'direct' : 'local');
    if (source === 'local' && loc) source = 'direct';
    wLoading = true;
    var done = false;
    function finish() {
      if (done) return;
      done = true;
      wLoading = false;
      saveWeatherCache();
      renderWeather();
    }
    function applyJson(j) {
      var cur = j.current || {}, daily = j.daily || {};
      if (cur.temperature_2m === undefined || cur.temperature_2m === null) throw new Error('no data');
      /* weather.json 이 어제 파일이면(자동 갱신 중단) 실패로 보고 다음 소스로 폴백 */
      if (source === 'local') {
        var dstr = String(cur.time || '').slice(0, 10);
        if (dstr && dstr !== todayKey()) throw new Error('stale');
      }
      weather = {
        ok: true,
        temp: Math.round(cur.temperature_2m * 10) / 10,
        feels: cur.apparent_temperature,
        code: cur.weather_code,
        hum: cur.relative_humidity_2m,
        max: (daily.temperature_2m_max && daily.temperature_2m_max.length) ? Math.round(daily.temperature_2m_max[0] * 10) / 10 : null,
        min: (daily.temperature_2m_min && daily.temperature_2m_min.length) ? Math.round(daily.temperature_2m_min[0] * 10) / 10 : null,
        pop: (daily.precipitation_probability_max && daily.precipitation_probability_max.length) ? daily.precipitation_probability_max[0] : null,
        time: String(cur.time || '').slice(11, 16),
        place: j.location || (loc ? loc.place : WEATHER_PLACE),
        src: source,
        fetchedAt: Date.now()
      };
    }
    function fail() {
      if (done) return;
      // weather.json 실패 → Open-Meteo 직접 요청 → iOS 9가 신뢰하는 루트(GlobalSign 교차서명)로 프록시 1회 재시도
      if (source === 'local' && !opts.noFallback) {
        done = true;
        wLoading = false;
        loadWeatherNow({ source: 'direct' });
        return;
      }
      if (source === 'direct' && !opts.noFallback) {
        done = true;
        wLoading = false;
        loadWeatherNow({ source: 'proxy', noFallback: true });
        return;
      }
      weather = extend(weather || {}, { ok: false, errAt: Date.now() });
      finish();
    }
    try {
      var xhr = new XMLHttpRequest();
      var url;
      if (source === 'local') url = weatherJsonUrl();
      else if (source === 'proxy') url = WEATHER_PROXY + encodeURIComponent(weatherApiUrl(loc));
      else url = weatherApiUrl(loc);
      xhr.open('GET', url, true);
      if (source === 'local') { try { xhr.setRequestHeader('Cache-Control', 'no-cache'); } catch (eW1) {} }
      xhr.timeout = 15000;
      xhr.onreadystatechange = function () {
        if (xhr.readyState !== 4) return;
        if (xhr.status === 200 || (xhr.status === 0 && source === 'local' && xhr.responseText)) {
          try {
            var j = source === 'proxy' ? JSON.parse(JSON.parse(xhr.responseText).contents) : JSON.parse(xhr.responseText);
            applyJson(j);
            finish();
            return;
          } catch (eW2) {}
        }
        fail();
      };
      xhr.onerror = function () { fail(); };
      xhr.ontimeout = function () { fail(); };
      xhr.send(null);
    } catch (eW3) {
      fail();
    }
  }

  function weatherMaybeRefresh() {
    if (wLoading) return;
    var now = Date.now();
    var stale = !weather || !weather.fetchedAt || (now - weather.fetchedAt > 30 * 60 * 1000);
    // 실패 후 1분마다 자동 재시도 (직접 → 프록시 순)
    var errRecent = weather && weather.ok === false && weather.errAt && (now - weather.errAt < 60 * 1000);
    if (stale && !errRecent) loadWeatherNow();
  }

  function renderWeather() {
    var box = id('weatherBox');
    if (!box) return;
    if (!weather || weather.temp === undefined) {
      if (weather && weather.ok === false) {
        box.className = 'weather offline';
        box.innerHTML = '<span class="w-ico">' + FD.icon('partly', 24) + '</span><div class="w-main"><span class="w-desc">날씨를 불러오지 못했어요 · 잠시 후 다시 시도</span></div>';
      } else {
        box.className = 'weather';
        box.innerHTML = '<span class="w-ico">' + FD.icon('partly', 24) + '</span><div class="w-main"><span class="w-desc">날씨 불러오는 중…</span></div>';
      }
      return;
    }
    var info = WMO[weather.code] || ['🌡️', '날씨'];
    var off = weather.ok === false;
    box.className = 'weather' + (off ? ' offline' : '');
    box.innerHTML = '<span class="w-ico">' + FD.iconFromEmoji(info[0], 24) + '</span>' +
      '<div class="w-main"><span class="w-temp">' + weather.temp + '°</span><span class="w-desc">' + info[1] + (off ? ' · 오프라인' : '') + '</span></div>' +
      '<div class="w-sub"><span class="w-range">최고 ' + (weather.max == null ? '-' : weather.max) + '° · 최저 ' + (weather.min == null ? '-' : weather.min) + '°' + (weather.pop ? ' · 강수 ' + weather.pop + '%' : '') + '</span>' +
      '<span class="w-loc">' + esc(weather.place || WEATHER_PLACE) + ' · ' + (off ? '저장된 값' : ((weather.time || '') + ' 기준')) + '</span></div>';
  }

  /* ---------------- night mode ---------------- */
  var nightPeekUntil = 0;
  function inNightWindow(now) {
    var s = toMin(state.settings.nightStart), e = toMin(state.settings.nightEnd);
    var m = now.getHours() * 60 + now.getMinutes();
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
    var on = isNightNow(now);
    var ov = id('nightOverlay');
    if (!ov) return;
    var peek = on && nightPeekUntil > now.getTime();
    if (on) { ov.hidden = false; toggleClass(ov, 'peek', peek); }
    else { ov.hidden = true; removeClass(ov, 'peek'); }
    var b = id('btnNight');
    if (b) {
      var label = on ? '밝게' : '야간';
      if (attr(b, 'data-label') !== label) {
        b.setAttribute('data-label', label);
        b.innerHTML = '<span class="tb-ico">' + FD.icon(on ? 'sun' : 'moon', 15) + '</span><span class="tb-txt">' + label + '</span>';
        toggleClass(b, 'active', on);
        b.title = on ? '밝게 보기 (야간 모드 끄기)' : '야간 수면 시계 모드';
      }
    }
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
    var kid = kidById(kidId);
    if (!kid) return;
    if (sub !== 'ko' && sub !== 'en') return;
    unlockMediaOnce();
    var log = FD.bookAdd(kid, sub, Date.now());
    if (!log) { toast('책 기록을 저장하지 못했어요'); return; }
    var counts = FD.bookCounts(kid, todayKey());
    var n = sub === 'en' ? counts.en : counts.ko;
    var label = sub === 'en' ? '📘 영어책' : '📕 한글책';
    chime('done');
    voiceLine('굿!');
    if (btnEl) { var rc = btnEl.getBoundingClientRect(); starBurst(rc.left + rc.width / 2, rc.top + Math.min(rc.height / 2, 28)); }
    touch();
    renderBoard();
    updateDynamic(new Date());
    var logId = log.id;
    toast(label + ' 오늘 ' + n + '권째! +1P', {
      actionLabel: '↩ 취소', duration: 6000,
      onAction: function () {
        var k = kidById(kidId); if (!k) return;
        var r = FD.bookUndo(k, logId, Date.now());
        if (r < 0) { toast(r === -2 ? '이미 사용한 포인트는 부모님에게 문의해 주세요' : '이미 취소된 기록이에요'); return; }
        chime('soft');
        touch(); renderBoard(); updateDynamic(new Date());
        toast('↩ ' + label + ' 기록을 취소했어요 (-1P)');
      }
    });
  }

  function toggleDone(kidId, rid, btnEl) {
    var kid = kidById(kidId);
    if (!kid) return;
    var r = findById(kid.routines, rid);
    if (!r) return;
    var tk = todayKey();
    unlockMediaOnce();
    var sid = r.sourceId || r.id;
    if (!kid.completionsByDate) kid.completionsByDate = {};
    if (!kid.unchecksByDate) kid.unchecksByDate = {};
    if (!kid.completionsByDate[tk]) kid.completionsByDate[tk] = {};
    if (!kid.unchecksByDate[tk]) kid.unchecksByDate[tk] = {};
    var was = isDone(r, tk);
    var nowTs = Date.now();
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
      var award = FD.rewardDone(kid, tk, sid, nowTs);
      kid.points = (kid.points || 0) + award;
      kid.pointsU = nowTs;
      kid.u = nowTs;
      if (state.running[kidId] && state.running[kidId].rid === rid) delete state.running[kidId];
      delete timeupKeys[kidId + '|' + rid];
      delete pausedAt[kidId + '|' + rid];
      var doneAll = kid.routines.length > 0;
      for (var i = 0; i < kid.routines.length; i++) { if (!isDone(kid.routines[i], tk)) doneAll = false; }
      chime('done');
      voiceLine(donePraise(doneAll));
      if (btnEl) {
        var rc = btnEl.getBoundingClientRect();
        starBurst(rc.left + rc.width / 2, rc.top + rc.height / 2);
      }
      toast(award ? '⭐ ' + kid.name + ' ' + r.title + ' 완료! +10P' : '완료했어! 제한 시간 보상은 0P');
    }
    touch();
    updateDynamic(new Date());
    // 준비물과 연결된 루틴이면 준비물 체크 표시도 같이 갱신(이중 완료 방지)
    var hasLink = false, li2;
    for (li2 = 0; li2 < kid.routines.length; li2++) { if (kid.routines[li2].linkedSupplyId) hasLink = true; }
    for (li2 = 0; li2 < (kid.tempItems || []).length; li2++) { if (kid.tempItems[li2].linkedSupplyId) hasLink = true; }
    if (!supEdit && hasLink) renderSupplies();
    else refreshSupSummary();
    var cols = qsa('#board .kidcol');
    for (var c = 0; c < cols.length; c++) {
      if (attr(cols[c], 'data-kid') === kidId) {
        var kp = qs('.kpoints', cols[c]);
        if (kp) { removeClass(kp, 'bump'); kp.offsetWidth; addClass(kp, 'bump'); }
      }
    }
    if (settingsUI.open && settingsUI.tab === 'kids') renderSettingsTab(true);
  }

  /* V1.6 (sw v23): 엄마 모드 전용 — 오늘의 미션 완료 취소 / 전체 초기화
     완료 당시 실제 지급된 포인트(reward.missions[tk|sid].credited)를 차감(최저 0P 클램프) · 기록 없으면 기본 보상치 */
  function missionSid(r) { return r.sourceId || r.id; }
  function missionAwarded(kid, tk, sid) {
    var d = FD.rewardData(kid);
    var m = d.missions[tk + '|' + sid];
    if (m && typeof m.credited === 'number') return Math.max(0, +m.credited || 0);
    return pts();
  }
  function undoMissionOne(kid, tk, r, nowTs) {
    var sid = missionSid(r);
    var before = Math.max(0, +kid.points || 0);
    var award = missionAwarded(kid, tk, sid);
    var deduct = Math.min(before, award);
    var d = FD.rewardData(kid);
    var m = d.missions[tk + '|' + sid];
    if (m) { m.credited = 0; m.u = nowTs; }
    kid.points = Math.max(0, before - award);
    kid.pointsU = nowTs;
    r.doneOn = null;
    if (!kid.completionsByDate) kid.completionsByDate = {};
    if (!kid.unchecksByDate) kid.unchecksByDate = {};
    if (!kid.completionsByDate[tk]) kid.completionsByDate[tk] = {};
    if (!kid.unchecksByDate[tk]) kid.unchecksByDate[tk] = {};
    delete kid.completionsByDate[tk][sid];
    kid.unchecksByDate[tk][sid] = nowTs;
    kid.u = nowTs;
    return deduct;
  }
  function undoMissionByRid(kidId, rid) {
    if (!isMomMode()) return;
    var kid = kidById(kidId);
    if (!kid) return;
    var r = null, arr = kid.routines || [];
    for (var i = 0; i < arr.length; i++) { if (arr[i].id === rid) { r = arr[i]; break; } }
    if (!r) return;
    var tk = todayKey();
    if (!isDone(r, tk)) return;
    var nowTs = Date.now();
    var deduct = undoMissionOne(kid, tk, r, nowTs);
    if (state.running[kidId] && state.running[kidId].rid === rid) delete state.running[kidId];
    delete timeupKeys[kidId + '|' + rid];   /* V1.5.11 (sw v32): 되돌리면 단일 버튼도 대기(START)로 복귀 */
    chime('soft');
    touch();
    updateDynamic(new Date());
    var hasLink = false;
    for (var l = 0; l < arr.length; l++) { if (arr[l].linkedSupplyId) hasLink = true; }
    if (!supEdit && hasLink) renderSupplies(); else refreshSupSummary();
    var col = qs('.kidcol[data-kid="' + kidId + '"]');
    if (col) { var kp = qs('.kpoints', col); if (kp) { removeClass(kp, 'bump'); kp.offsetWidth; addClass(kp, 'bump'); } }
    if (settingsUI.open && settingsUI.tab === 'kids') renderSettingsTab(true);
    toast('↩ ' + r.title + ' 완료 취소 · -' + deduct + 'P');
  }
  function resetKidMissions(kidId) {
    if (!isMomMode()) return;
    var kid = kidById(kidId);
    if (!kid) return;
    var tk = todayKey();
    var arr = kid.routines || [];
    var doneRs = [], i;
    for (i = 0; i < arr.length; i++) { if (isDone(arr[i], tk)) doneRs.push(arr[i]); }
    if (!doneRs.length) { toast('오늘 완료된 미션이 없어요'); return; }
    if (!window.confirm(kid.name + ' 오늘의 미션 ' + doneRs.length + '개를 초기화할까요?\n완료 표시와 오늘 미션 포인트가 차감돼요. (한글책·영어책·AR·1프로연산 기록은 그대로)')) return;
    var nowTs = Date.now();
    var deduct = 0, n = 0, seen = {};
    for (i = 0; i < doneRs.length; i++) {
      var r = doneRs[i], sid = missionSid(r);
      if (seen[sid]) continue;
      seen[sid] = 1;
      deduct += undoMissionOne(kid, tk, r, nowTs);
      n++;
      if (state.running[kidId] && state.running[kidId].rid === r.id) delete state.running[kidId];
    }
    chime('soft');
    touch();
    renderBoard();
    updateDynamic(new Date());
    var hasLink = false;
    for (i = 0; i < arr.length; i++) { if (arr[i].linkedSupplyId) hasLink = true; }
    if (!supEdit && hasLink) renderSupplies(); else refreshSupSummary();
    if (settingsUI.open && settingsUI.tab === 'kids') renderSettingsTab(true);
    toast('↩ ' + kid.name + ' 오늘의 미션 ' + n + '개 초기화 · -' + deduct + 'P');
  }

  function toggleStart(kidId, rid) {
    var kid = kidById(kidId);
    if (!kid) return;
    var r = findById(kid.routines, rid);
    if (!r) return;
    unlockMediaOnce();
    var cur = state.running[kidId];
    var key = kidId + '|' + rid;
    if (cur && cur.rid === rid) {
      delete state.running[kidId];
      pausedAt[key] = Date.now();
      chime('soft');
      toast('⏸ ' + r.title + ' 타이머를 멈췄어');
    } else {
      var ms = Math.max(1, parseInt(r.min, 10) || 10) * 60000;
      var startNow = Date.now(), deadline = FD.rewardStart(kid, todayKey(), r.sourceId || rid, r.min, startNow);
      kid.u = startNow;
      /* 보상 제한 시간이 지났어도 [▶ 시작]·[▶ 바로 시작]은 기존(V1.3)처럼 항상 타이머를 시작하고
         게임 스타트 효과음 + 1단어 MP3 멘트를 즉시 재생한다. (보상 포인트만 FD.rewardDone 이 0P 처리) */
      var expiredReward = deadline <= startNow;
      var endsAt = expiredReward ? startNow + ms : deadline;
      state.running[kidId] = { rid: rid, endsAt: endsAt, totalMs: ms, startedAt: endsAt - ms };
      delete timeupKeys[key];
      chime('start');
      var paused = pausedAt[key];
      var resuming = !!(paused && (Date.now() - paused) < RESUME_WINDOW_MS);
      delete pausedAt[key];
      voiceLine(resuming ? resumeLine() : nextStartLine());
      toast('▶ ' + kid.name + ' ' + r.title + ' 시작! ' + (parseInt(r.min, 10) || 10) + '분' + (expiredReward ? ' (오늘 보상은 이미 끝났어)' : ''));
    }
    touch();
    updateDynamic(new Date());
  }

  function resetTodayDone(kidId) {
    var kids = kidId ? [kidById(kidId)] : state.kids;
    var tk = todayKey();
    for (var i = 0; i < kids.length; i++) {
      if (!kids[i]) continue;
      for (var j = 0; j < kids[i].routines.length; j++) kids[i].routines[j].doneOn = null;
      if (!kids[i].completionsByDate) kids[i].completionsByDate = {};
      delete kids[i].completionsByDate[tk];
      if (!kids[i].unchecksByDate) kids[i].unchecksByDate = {};
      delete kids[i].unchecksByDate[tk];
    }
    for (var m = 0; m < state.momItems.length; m++) { state.momItems[m].done = false; state.momItems[m].doneOn = null; state.momItems[m].u = Date.now(); }
    clearMap(timeupKeys);
    clearMap(pausedAt);
    touch();
    renderBoard();
    renderSupplies();
    renderMomPanel();
    renderFamilyBar();
    updateDynamic(new Date());
  }

  /* ---------------- 24h 동그리 시계 활동 상세 팝오버 ---------------- */
  var dialPopCtx = null;
  function openDialDetail(kidId, rid) {
    var kid = kidById(kidId);
    if (!kid) return;
    var r = findById(kid.routines, rid);
    if (!r) return;
    dialPopCtx = { kidId: kidId, rid: rid };
    var tk = todayKey();
    var done = isDone(r, tk);
    var cat = r.category || FD.inferCategory(r.title);
    var end = minToHHMM(rEnd(r));
    var card = id('dialPopCard');
    if (!card) return;
    var running = state.running[kidId] && state.running[kidId].rid === rid;
    card.innerHTML = '<div class="dp-head"><span class="dp-av">' + FD.iconFromEmoji(kid.avatar || '🐰', 21) + '</span><span class="dp-kid">' + esc(kid.name) + '</span>' +
      '<span class="dp-cat" style="background-color:' + (FD.CAT_COLORS[cat] || '#F6DA7F') + ';color:' + (FD.CAT_DEEP[cat] || '#1E3D2E') + '">' + esc(cat) + '</span>' +
      '<button type="button" class="dp-close" data-pop-close aria-label="닫기">✕</button></div>' +
      '<div class="dp-title">' + esc(r.title) + '</div>' +
      '<div class="dp-rows">' +
        '<div><span>시간</span><b>' + esc(r.time) + ' ~ ' + end + ' (' + (parseInt(r.min, 10) || 0) + '분)</b></div>' +
        '<div><span>출처</span><b>' + esc(r.sourceLabel || FD.SOURCE_KO[r.source] || '루틴') + (r.adjusted ? ' · 요일 예외' : '') + '</b></div>' +
        '<div><span>분류</span><b>' + esc(cat) + '</b></div>' +
        '<div><span>완료</span><b data-pop-donestate>' + (done ? '✓ 완료했어요 (' + esc(tk.slice(5)) + ')' : '아직 안 했어요') + '</b></div>' +
        (r.linkedSupplyId ? '<div><span>연결</span><b>' + FD.icon('backpack', 13) + ' 준비물 줄과 연결됨 (완료를 함께 써요)</b></div>' : '') +
      '</div>' +
      '<div class="dp-btns"><button type="button" class="btn btn-primary" data-pop-start>' + (running ? FD.icon('stop', 13) + ' 그만하기' : FD.icon('play', 13) + ' 바로 시작') + '</button>' +
      '<button type="button" class="btn btn-soft" data-pop-done>' + (done ? '완료 취소' : '✓ 완료') + '</button>' +
      '<button type="button" class="btn btn-sm" data-pop-close>닫기</button></div>';
    var pop = id('dialPop');
    if (pop) pop.hidden = false;
  }
  function closeDialDetail() {
    var pop = id('dialPop');
    if (pop) pop.hidden = true;
    dialPopCtx = null;
  }

  /* ---------------- V1.5.10 (sw v31): 미션 상세 팝업 (ES5) ----------------
     아이들 '오늘의 미션'의 시간·제목 영역을 누르면 긴 미션 제목·메모·상태를 말줄임 없이 전체로 보여 준다. */
  var missionModalCtx = null;
  function missionStatusInfo(kid, r, tk) {
    var done = isDone(r, tk);
    var running = !!(state.running[kid.id] && state.running[kid.id].rid === r.id);
    var timeup = !done && !running && !!timeupKeys[kid.id + '|' + r.id];
    return { done: done, running: running, timeup: timeup, active: running || timeup,
      cls: done ? 'done' : ((running || timeup) ? 'running' : 'todo'),
      label: done ? '완료' : (running ? '진행 중' : (timeup ? '시간 끝' : '미완료')) };
  }
  function renderMissionModal() {
    var ctx = missionModalCtx; if (!ctx) return;
    var kid = kidById(ctx.kidId); if (!kid) return;
    var r = findById(kid.routines || [], ctx.rid); if (!r) return;
    var body = id('missionModalBody'); if (!body) return;
    var tk = todayKey();
    var st = missionStatusInfo(kid, r, tk);
    var cat = r.category || FD.inferCategory(r.title);
    var mins = parseInt(r.min, 10) || 0;
    var noteHtml = r.note ? '<div class="mission-note"><span class="mission-note-lb">' + FD.icon('note', 14) + ' 메모</span><p id="missionNote">' + esc(r.note) + '</p></div>' : '';
    /* V1.5.11 (sw v32): 팝업 버튼도 보드와 같은 흐름 — 대기 [▶ START] · 진행 중 [■ 그만하기][✓ CLEAR] · 완료 [✓ CLEAR 배지](+엄마 모드 [완료 취소]) */
    var btns = '';
    if (st.done) {
      btns += '<span class="mission-clear-badge">' + FD.icon('check', 14) + ' CLEAR</span>';
      if (isMomMode()) btns += '<button type="button" class="btn btn-soft mission-btn" data-mission-undo>' + FD.icon('reload', 14) + ' 완료 취소</button>';
    } else if (st.active) {
      if (st.running) btns += '<button type="button" class="btn btn-soft mission-btn running" data-mission-start>' + FD.icon('stop', 14) + ' 그만하기</button>';
      btns += '<button type="button" class="btn btn-primary mission-btn mission-clear-btn" data-mission-done>' + FD.icon('check', 16) + ' CLEAR</button>';
    } else {
      btns += '<button type="button" class="btn btn-primary mission-btn mission-start-btn" data-mission-start>' + FD.icon('play', 14) + ' START</button>';
    }
    btns += '<button type="button" class="btn mission-btn mission-close-btn" data-mission-close>닫기</button>';
    body.innerHTML =
      '<div class="mission-who">' +
        '<span class="mission-avatar" aria-hidden="true">' + FD.iconFromEmoji(kid.avatar || '🐰', 30) + '</span>' +
        '<span class="mission-kid">' + esc(kid.name) + '</span>' +
        (r.time ? '<span class="mission-time">' + esc(r.time) + '</span>' : '') +
        '<span class="mission-status ' + st.cls + '">' + st.label + '</span>' +
      '</div>' +
      '<p class="mission-full" id="missionFullTitle">' + esc(r.title) + '</p>' +
      noteHtml +
      '<p class="mission-sub">' + (mins ? mins + '분 · ' : '') + esc(cat) + ' · ' + esc(r.sourceLabel || '오늘의 루틴') + (r.adjusted ? ' · 오늘 예외 적용' : '') +
        (r.source === 'temp' ? ' · ' + esc(String(r.date || r.dateKey || '').slice(5).replace('-', '/')) + ' 이 날짜만' : (r.days ? ' · ' + esc(FD.daysLabel(r.days)) + ' 반복' : '')) + '</p>' +
      '<div class="mission-btns">' + btns + '</div>';
  }
  function openMissionModal(kidId, rid) {
    var kid = kidById(kidId); if (!kid) return;
    var r = findById(kid.routines || [], rid); if (!r) return;
    missionModalCtx = { kidId: kidId, rid: rid };
    renderMissionModal();
    var m = id('missionModal'); if (m) m.hidden = false;
  }
  function closeMissionModal() {
    var m = id('missionModal'); if (m) m.hidden = true;
    missionModalCtx = null;
  }

  /* ---------------- settings ---------------- */
  var settingsUI = { open: false, tab: 'kids', kidId: null, dayKey: FD.dayKeyOfDate(new Date()), tempDate: FD.todayKey(new Date()), rSaveKey: '' };
  var pinUI = { unlocked: false, entry: '', help: false, newPin: false };
  var lockUI = { newRoom: '' };
  var pinRec = null;
  function loadPin() {
    try { pinRec = JSON.parse(localStorage.getItem(PIN_KEY) || 'null'); } catch (eP1) { pinRec = null; }
    if (!pinRec || !pinRec.hash || !pinRec.salt) pinRec = null;
  }
  function savePin(rec) {
    pinRec = rec || null;
    try { if (pinRec) localStorage.setItem(PIN_KEY, JSON.stringify(pinRec)); else localStorage.removeItem(PIN_KEY); } catch (eP2) {}
  }
  var softTimer = null;

  function debouncedSoftRefresh() {
    if (softTimer) clearTimeout(softTimer);
    softTimer = setTimeout(function () { softRefresh(); }, 220);
  }
  function softRefresh() {
    ensureDayMode(new Date(), true);
    renderTabs();
    renderBoard();
    renderWeekBar();
    renderSupplies();
    renderFamilyBar();
    renderFamilyPanel();
    renderMomPanel();
    updateSoundBtn();
    updateDynamic(new Date());
  }
  function openSettings(tab, kidId) {
    if (!isMomMode()) return;
    settingsUI.open = true;
    settingsUI.tab = tab || 'kids';
    if (kidId) settingsUI.kidId = kidId;
    id('settingsModal').hidden = false;
    renderSettingsTab();
  }
  function closeSettings() {
    settingsUI.open = false;
    pinUI.unlocked = false; pinUI.entry = ''; pinUI.help = false; pinUI.newPin = false;
    id('settingsModal').hidden = true;
  }
  function renderSettingsTab(keepScroll) {
    var body = id('settingsBody');
    if (!body) return;
    var tabsEl = id('settingsTabs');
    var top = keepScroll ? body.scrollTop : 0;
    if (pinRec && !pinUI.unlocked) {
      if (tabsEl) addClass(tabsEl, 'locked');
      body.innerHTML = pinGateHTML();
      body.scrollTop = 0;
      return;
    }
    if (tabsEl) removeClass(tabsEl, 'locked');
    var tabs = qsa('#settingsTabs button');
    for (var i = 0; i < tabs.length; i++) toggleClass(tabs[i], 'on', attr(tabs[i], 'data-stab') === settingsUI.tab);
    if (settingsUI.tab === 'kids') body.innerHTML = settingsKidsHTML();
    else if (settingsUI.tab === 'dad') body.innerHTML = settingsDadHTML();
    else if (settingsUI.tab === 'mom') body.innerHTML = settingsMomHTML();
    else if (settingsUI.tab === 'family') body.innerHTML = settingsFamilyHTML();
    else if (settingsUI.tab === 'sync') body.innerHTML = settingsSyncHTML();
    else if (settingsUI.tab === 'lock') body.innerHTML = settingsLockHTML();
    else body.innerHTML = settingsDisplayHTML();
    body.scrollTop = top;
    syncUpdateBadge();
  }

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
    var dots = '', i, keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '지움'], pad = '';
    for (i = 0; i < 4; i++) dots += '<i class="' + (i < pinUI.entry.length ? 'on' : '') + '"></i>';
    for (i = 0; i < keys.length; i++) {
      if (keys[i] === '⌫') pad += '<button type="button" class="pin-key fn" data-pin-key="back" aria-label="한 글자 지우기">⌫</button>';
      else if (keys[i] === '지움') pad += '<button type="button" class="pin-key fn" data-pin-key="clear" aria-label="지우기">지움</button>';
      else pad += '<button type="button" class="pin-key" data-pin-key="' + keys[i] + '">' + keys[i] + '</button>';
    }
    return '<div class="pin-gate" data-pingate>' +
      '<div class="pin-ico" aria-hidden="true">' + FD.icon('lock', 42) + '</div>' +
      '<h3 class="pin-title">부모 설정은 PIN으로 잠겨 있어요</h3>' +
      '<div class="pin-dots" data-pindots aria-label="PIN ' + pinUI.entry.length + '/4 입력됨">' + dots + '</div>' +
      '<div class="pin-pad">' + pad + '</div>' +
      '<button type="button" class="pin-help-btn" data-pin-help>' + (pinUI.help ? '도움말 닫기' : 'PIN이 기억나지 않아요') + '</button>' +
      (pinUI.help ? '<p class="pin-help">PIN은 해시(솔트 + SHA-256)로만 저장되어 찾아낼 수 없어요. 이 기기 브라우저의 데이터를 지우면 초기화되고, 부모 설정 &gt; 동기화의 JSON 백업이나 가족 연결 코드로 다시 불러올 수 있어요.</p>' : '') +
      '<p class="pin-note">이 잠금은 이 기기를 쓰는 사람이 부모 설정을 건드리지 못하게 하는 잠금이에요.</p>' +
      '</div>';
  }
  function pinFormHTML() {
    return '<div class="pin-form">' +
      '<label class="fld"><span>새 PIN (숫자 4자리)</span><input type="password" inputmode="numeric" maxlength="4" id="pinNew" value="" autocomplete="off"></label>' +
      '<label class="fld"><span>새 PIN 한 번 더</span><input type="password" inputmode="numeric" maxlength="4" id="pinNew2" value="" autocomplete="off"></label>' +
      '<div class="chip-row"><button type="button" class="btn btn-primary btn-sm" data-pin-set>PIN 설정</button>' +
      (pinUI.newPin ? '<button type="button" class="btn btn-sm" data-pin-change-cancel>취소</button>' : '') + '</div></div>';
  }
  function settingsLockHTML() {
    var h = '<div class="panel" id="lockPanel"><h3>' + FD.icon('lock', 18) + ' 부모 설정 PIN 잠금</h3>';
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

  /* V1.5.16 (sw v37): 미션(루틴) 요일별 반복 — 항목 days 배열([월~일]) 편집 · 배지 */
  function routineEffectiveDays(it, sec, bucket) {
    var dd = FD.normDays(it && it.days);
    if (dd) return dd;
    if (sec === 'day') return bucket ? [bucket] : FD.DAY_KEYS.slice(0);
    return FD.DAY_KEYS.slice(0);
  }
  function routineDaysBadge(it, sec, bucket) {
    var dd = FD.normDays(it && it.days);
    if (dd) return FD.daysLabel(dd);
    if (sec === 'day' && bucket) return FD.DAY_KO[bucket];
    return '매일';
  }
  function routineDaysLineHTML(kid, it, sec, dayKey) {
    var eff = routineEffectiveDays(it, sec, dayKey);
    var all = eff.length === 7;
    var wkd = eff.join(',') === 'mon,tue,wed,thu,fri';
    var wke = eff.join(',') === 'sat,sun';
    var base = ' data-rp-kid="' + esc(kid.id) + '" data-rp-sec="' + esc(sec) + '" data-rp-bucket="' + esc(dayKey || '') + '" data-rp-id="' + esc(it.id) + '"';
    var q = function (k, label, on) { return '<button type="button" class="rp-q' + (on ? ' on' : '') + '" data-rp-quick="' + k + '"' + base + ' aria-pressed="' + (on ? 'true' : 'false') + '">' + label + '</button>'; };
    var pills = '', i;
    for (i = 0; i < FD.DAY_KEYS.length; i++) {
      var d = FD.DAY_KEYS[i];
      var on = eff.indexOf(d) >= 0;
      pills += '<button type="button" class="rp-pill' + (on ? ' on' : '') + '" data-rp-day="' + d + '"' + base + ' aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + FD.DAY_KO[d] + '요일">' + FD.DAY_KO[d] + '</button>';
    }
    return '<div class="rp-line" data-rp-row="' + esc(it.id) + '">' +
      '<span class="rp-quick">' + q('all', '매일', all) + q('weekday', '평일', wkd) + q('weekend', '주말', wke) + '</span>' +
      '<span class="rp-days">' + pills + '</span>' +
      '<span class="rp-badge" data-rp-badge>' + esc(routineDaysBadge(it, sec, dayKey)) + '</span>' +
      '</div>';
  }
  function planItemRowHTML(kid, it, sec, dayKey) {
    var dayAttr = dayKey ? ' data-day="' + esc(dayKey) + '"' : '';
    var cat = it.category || FD.inferCategory(it.title);
    var rows = state.supplies[kid.id] || [];
    var ids = ' data-kid="' + esc(kid.id) + '" data-sec="' + sec + '" data-pid="' + esc(it.id) + '"' + dayAttr;
    var catOpts = '', linkOpts = '', i;
    for (i = 0; i < FD.CATS.length; i++) catOpts += '<option value="' + FD.CATS[i] + '"' + (FD.CATS[i] === cat ? ' selected' : '') + '>' + FD.CATS[i] + '</option>';
    for (i = 0; i < rows.length; i++) linkOpts += '<option value="' + esc(rows[i].id) + '"' + (rows[i].id === it.linkedSupplyId ? ' selected' : '') + '>🎒 ' + esc(rows[i].label) + '</option>';
    return '<div class="rp-wrap" data-rpwrap="' + esc(it.id) + '">' +
      '<div class="ed-row plan-ed" data-pid="' + esc(it.id) + '" data-sec="' + sec + '"' + dayAttr + ' data-kid="' + esc(kid.id) + '">' +
      '<input type="text" class="ed-time" maxlength="5" value="' + esc(it.time) + '" data-pi="time"' + ids + ' aria-label="시간 HH:MM">' +
      '<input type="text" maxlength="24" value="' + esc(it.title) + '" data-pi="title"' + ids + ' placeholder="루틴 이름" aria-label="루틴 이름">' +
      '<label class="ed-min"><input type="number" min="1" max="240" value="' + (parseInt(it.min, 10) || 10) + '" data-pi="min"' + ids + ' aria-label="분">분</label>' +
      '<select data-pi="category"' + ids + ' aria-label="분류">' + catOpts + '</select>' +
      '<select class="pi-link" data-pi="linkedSupplyId"' + ids + ' aria-label="준비물 연결"><option value="">연결 없음</option>' + linkOpts + '</select>' +
      '<button type="button" class="ed-del" data-del-routine="' + esc(it.id) + '" data-kid="' + esc(kid.id) + '" data-sec="' + sec + '"' + dayAttr + ' aria-label="루틴 삭제">✕</button>' +
      '</div>' + routineDaysLineHTML(kid, it, sec, dayKey) + '</div>';
  }
  function exRowHTML(kid, it, dayKey) {
    var ex = (kid.plan.exceptions[dayKey] && kid.plan.exceptions[dayKey][it.id]) || {};
    var at = ' data-kid="' + esc(kid.id) + '" data-exid="' + esc(it.id) + '" data-day="' + esc(dayKey) + '"';
    return '<div class="ed-row ex-ed' + (ex.skip ? ' skipped' : '') + '" data-exid="' + esc(it.id) + '" data-day="' + esc(dayKey) + '" data-kid="' + esc(kid.id) + '">' +
      '<label class="ex-skip"><input type="checkbox" data-exf="skip"' + at + (ex.skip ? ' checked' : '') + '><span>제외</span></label>' +
      '<span class="ex-name">' + esc(it.title) + '</span>' +
      '<input type="text" class="ed-time" maxlength="5" value="' + esc(ex.time || it.time) + '" data-exf="time"' + at + ' aria-label="이 요일 시간 HH:MM">' +
      '<input type="text" maxlength="24" value="' + esc(ex.title !== undefined ? ex.title : it.title) + '" data-exf="title"' + at + ' aria-label="이 요일 제목">' +
      '<label class="ed-min"><input type="number" min="1" max="240" value="' + ((ex.min || it.min) || 10) + '" data-exf="min"' + at + ' aria-label="이 요일 분">분</label>' +
      '<button type="button" class="ed-del ex-clear" data-ex-clear="' + esc(it.id) + '" data-kid="' + esc(kid.id) + '" data-day="' + esc(dayKey) + '" aria-label="이 요일 예외 지우기" title="이 요일 예외 지우기">↺</button>' +
      '</div>';
  }
  function tempRowHTML(kid, it) {
    var cat = it.category || FD.inferCategory(it.title);
    var at = ' data-kid="' + esc(kid.id) + '" data-tid="' + esc(it.id) + '"';
    var catOpts = '', i;
    for (i = 0; i < FD.CATS.length; i++) catOpts += '<option value="' + FD.CATS[i] + '"' + (FD.CATS[i] === cat ? ' selected' : '') + '>' + FD.CATS[i] + '</option>';
    return '<div class="ed-row plan-ed temp-ed" data-tid="' + esc(it.id) + '" data-kid="' + esc(kid.id) + '">' +
      '<input type="text" class="ed-time" maxlength="5" value="' + esc(it.time) + '" data-tf="time"' + at + ' aria-label="시간 HH:MM">' +
      '<input type="text" maxlength="24" value="' + esc(it.title) + '" data-tf="title"' + at + ' placeholder="임시 일정 이름" aria-label="임시 일정 이름">' +
      '<label class="ed-min"><input type="number" min="1" max="240" value="' + (parseInt(it.min, 10) || 10) + '" data-tf="min"' + at + ' aria-label="분">분</label>' +
      '<select data-tf="category"' + at + ' aria-label="분류">' + catOpts + '</select>' +
      '<button type="button" class="ed-del" data-del-routine="' + esc(it.id) + '" data-kid="' + esc(kid.id) + '" data-sec="temp" aria-label="임시 일정 삭제">✕</button>' +
      '</div>';
  }

  /* V1.6 (sw v24) · 가족 일정 모드 패널 — 모드 칩 + 방학 기간(날짜 범위) + 공휴일·휴교일 (iPad 는 date 대신 text YYYY-MM-DD) */
  function scheduleModePanelHTML(sub) {
    var modeInfo = FD.resolveMode(todayKey(), state.settings.scheduleMode, state.family);
    var f = state.family;
    var vr = Object.prototype.toString.call(f.vacationRanges) === '[object Array]' ? f.vacationRanges : [];
    var hol = Object.prototype.toString.call(f.holidays) === '[object Array]' ? f.holidays.slice(0) : [];
    hol.sort(function (a, b) { return String(a.date) < String(b.date) ? -1 : 1; });
    var tk = todayKey(), i;
    var why = '';
    if (modeInfo.autoWhy === 'holiday') why = ' · ' + (modeInfo.holidayLabel || '공휴일') + ' (공휴일)';
    else if (modeInfo.autoWhy === 'vacation') why = ' · ' + (modeInfo.vacationLabel || '방학') + ' 기간';
    var modeChips = '';
    for (i = 0; i < FD.MODES.length; i++) {
      var mm = FD.MODES[i];
      modeChips += '<button type="button" class="kchip mode-chip' + (state.settings.scheduleMode === mm ? ' on' : '') + '" data-set-mode="' + mm + '">' + (mm === 'auto' ? '자동 (요일대로)' : FD.MODE_KO[mm]) + '</button>';
    }
    var h = '<div class="panel" data-panel="mode"><h3>' + FD.icon('calendar', 18) + ' ' + (sub === 'family' ? '가족 일정 모드 · 방학 · 공휴일' : '일정 모드') + ' <small>토·일은 자동으로 주말 모드</small></h3><div class="chip-row">' + modeChips + '</div>' +
      '<p class="note">오늘 적용: <b>' + esc(modeInfo.label) + '</b>' + esc(why) + '<br>오늘의 하루 루틴 = 아침(요일 예외 반영) + 요일 루틴 + 저녁(요일 예외 반영) + 그 날짜 임시 일정</p>';

    h += '<div class="subsec" data-sub="vacation"><h4 class="sub-h">' + FD.icon('sun', 15) + ' 방학 기간 <small>등록한 기간엔 자동으로 방학 모드 · 끝나면 평일/주말로 복귀</small></h4><div class="ed-list vac-list">';
    for (i = 0; i < vr.length; i++) {
      var r = vr[i];
      var on = tk >= r.start && tk <= r.end;
      h += '<div class="ed-row vac-ed' + (on ? ' on' : '') + '" data-vid="' + esc(r.id) + '">' +
        '<label class="fld inline vac-d"><span>시작일</span><input type="text" class="ed-date" maxlength="10" value="' + esc(r.start) + '" data-vf="start" data-vid="' + esc(r.id) + '" placeholder="YYYY-MM-DD" aria-label="방학 시작일"></label>' +
        '<span class="vac-tilde">~</span>' +
        '<label class="fld inline vac-d"><span>종료일</span><input type="text" class="ed-date" maxlength="10" value="' + esc(r.end) + '" data-vf="end" data-vid="' + esc(r.id) + '" placeholder="YYYY-MM-DD" aria-label="방학 종료일"></label>' +
        '<input type="text" class="vac-label" maxlength="12" value="' + esc(r.label || '') + '" placeholder="이름 (예: 겨울방학)" data-vf="label" data-vid="' + esc(r.id) + '" aria-label="방학 이름">' +
        '<button type="button" class="ed-del" data-del-vac="' + esc(r.id) + '" aria-label="방학 기간 삭제">✕</button></div>';
    }
    h += '</div><div><button type="button" class="btn btn-soft btn-sm" data-add-vac>' + FD.icon('plus', 13) + ' 방학 기간 추가</button></div></div>';

    h += '<div class="subsec" data-sub="holidays"><h4 class="sub-h">' + FD.icon('star', 15) + ' 공휴일 · 휴교일 <small>그 날은 자동으로 휴일 모드(주말 루틴)</small></h4><div class="ed-list hol-list">';
    for (i = 0; i < hol.length; i++) {
      var x = hol[i];
      var hon = x.date === tk;
      h += '<div class="ed-row hol-ed' + (hon ? ' on' : '') + '" data-hid="' + esc(x.id) + '">' +
        '<input type="text" class="ed-date" maxlength="10" value="' + esc(x.date) + '" data-hf="date" data-hid="' + esc(x.id) + '" placeholder="YYYY-MM-DD" aria-label="공휴일 날짜">' +
        '<input type="text" maxlength="16" value="' + esc(x.label || '') + '" placeholder="예: 성탄절 · 재량휴업일" data-hf="label" data-hid="' + esc(x.id) + '" aria-label="공휴일 이름">' +
        '<button type="button" class="ed-del" data-del-hol="' + esc(x.id) + '" aria-label="공휴일 삭제">✕</button></div>';
    }
    h += '</div><div><button type="button" class="btn btn-soft btn-sm" data-add-hol>' + FD.icon('plus', 13) + ' 공휴일 · 휴교일 추가</button></div></div></div>';
    return h;
  }

  /* V1.6 (sw v24) · 아침·저녁 공통 루틴 — [월~일] 요일 알약으로 적용/제외 토글 */
  function exSkipped(kid, exId, dayKey) {
    var ex = (kid.plan && kid.plan.exceptions && kid.plan.exceptions[dayKey]) ? kid.plan.exceptions[dayKey][exId] : null;
    return !!(ex && !ex.cleared && ex.skip);
  }
  function findExSource(kid, exId) {
    var pl = kid && kid.plan;
    if (!pl) return null;
    var all = (pl.morning || []).concat(pl.evening || []);
    for (var i = 0; i < all.length; i++) { if (all[i].id === exId) return all[i]; }
    return null;
  }
  function toggleExDay(kidId, exId, dayKey) {
    var kid = kidById(kidId);
    if (!kid || !kid.plan) return;
    var src0 = findExSource(kid, exId), dd = FD.normDays(src0 && src0.days);
    if (src0 && dd) {
      var has = dd.indexOf(dayKey) >= 0;
      if (has && dd.length <= 1) { toast('최소 하루는 골라 주세요'); return; }
      var next = [];
      for (var i0 = 0; i0 < dd.length; i0++) { if (dd[i0] !== dayKey) next.push(dd[i0]); }
      if (!has) next.push(dayKey);
      FD.setItemDays(src0, next);
      src0.u = Date.now(); kid.u = src0.u;
      if (state.running[kid.id] && state.running[kid.id].rid === exId) delete state.running[kid.id];
      touch(); softRefresh(); renderSettingsTab(true);
      toast(FD.DAY_KO[dayKey] + '요일 · ' + (has ? '공통 루틴을 제외했어요' : '공통 루틴을 다시 적용해요'));
      return;
    }
    if (!kid.plan.exceptions[dayKey]) kid.plan.exceptions[dayKey] = {};
    var prev = kid.plan.exceptions[dayKey][exId] || {}, k;
    var wasSkipped = !!(prev.skip && !prev.cleared);
    var nx = {};
    for (k in prev) { if (Object.prototype.hasOwnProperty.call(prev, k)) nx[k] = prev[k]; }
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
    var pills = '', i;
    for (i = 0; i < FD.DAY_KEYS.length; i++) {
      var d = FD.DAY_KEYS[i];
      var off = exSkipped(kid, it.id, d) || !FD.itemOnWeekday(it, d);
      pills += '<button type="button" class="ex-pill' + (off ? ' off' : ' on') + '" data-exday="' + d + '" data-ex-toggle="' + esc(it.id) + '" data-kid="' + esc(kid.id) + '" aria-pressed="' + (off ? 'false' : 'true') + '" aria-label="' + FD.DAY_KO[d] + '요일 ' + esc(it.title) + (off ? ' 제외됨' : ' 적용') + '" title="' + FD.DAY_KO[d] + '요일 · 누르면 적용/제외">' + FD.DAY_KO[d] + '</button>';
    }
    var exd = settingsUI.exDay || settingsUI.dayKey || FD.dayKeyOfDate(new Date());
    var dayChips = '';
    for (i = 0; i < FD.DAY_KEYS.length; i++) {
      var dd = FD.DAY_KEYS[i];
      dayChips += '<button type="button" class="kchip mday ex-dchip' + (dd === exd ? ' on' : '') + '" data-ex-setday="' + dd + '">' + FD.DAY_KO[dd] + '</button>';
    }
    return '<div class="ex-card" data-exid="' + esc(it.id) + '" data-kid="' + esc(kid.id) + '" data-sec="' + sec + '">' +
      '<div class="ex-chead"><span class="ex-tag ' + (sec === 'morning' ? 'mor' : 'eve') + '">' + (sec === 'morning' ? '아침' : '저녁') + '</span><b class="ex-ctitle">' + esc(it.title) + '</b><span class="ex-cmeta">' + esc(it.time) + ' · ' + (parseInt(it.min, 10) || 0) + '분</span></div>' +
      '<div class="ex-pills" role="group" aria-label="' + esc(it.title) + ' 요일별 적용/제외">' + pills + '</div>' +
      '<details class="ex-detail"><summary>그 요일만 시간·제목 바꾸기</summary><div class="ex-detail-in">' +
        '<div class="chip-row day-chips">' + dayChips + '</div>' +
        exRowHTML(kid, it, exd) +
      '</div></details></div>';
  }

  /* V1.6 (sw v24) · 부모 설정 '아빠' 탭 — 메인 카드 [편집] 모달과 같은 state.family.dadSchedule */
  function settingsDadHTML() {
    var list = dadList(), h, i;
    h = '<div class="panel" data-panel="dad"><h3>' + FD.icon('dad', 18) + ' 아빠 일정 <small>' + list.length + ' / 6개 · 메인 보드 [아빠 일정] 카드와 같은 데이터</small></h3>' +
      '<p class="note">오늘 아빠 일정을 짧게 적어 두면 왼쪽 <b>아빠 일정</b> 칸에 바로 보여요. (예: <b>출근 07:40</b> · <b>귀가 18:30</b> · <b>당직</b>)</p>';
    h += '<div class="ed-list dad-tab-list">';
    if (list.length) {
      for (i = 0; i < list.length; i++) {
        h += '<div class="ed-row dad-tab-row" data-dadid="' + esc(list[i].id) + '">' +
          '<input type="text" maxlength="24" value="' + esc(list[i].text) + '" data-dadf="text" data-dadid="' + esc(list[i].id) + '" placeholder="예: 출근 07:40" aria-label="아빠 일정">' +
          '<button type="button" class="ed-del" data-dad-del="' + esc(list[i].id) + '" aria-label="' + esc(list[i].text) + ' 삭제">✕</button></div>';
      }
    } else {
      h += '<p class="note">아직 일정이 없어요. 아래에 적거나 빠른 칩을 눌러 추가해 보세요.</p>';
    }
    h += '</div><div class="dad-add-row"><input id="dadTabInput" type="text" maxlength="24" placeholder="예: 출근 07:40"><button type="button" class="btn btn-soft btn-sm" data-dad-tab-add>' + FD.icon('plus', 12) + ' 추가</button></div>';
    h += '<div class="dad-presets">';
    for (i = 0; i < DAD_PRESETS.length; i++) h += '<button type="button" class="dad-chip" data-dad-tab-preset="' + esc(DAD_PRESETS[i]) + '">+ ' + esc(DAD_PRESETS[i]) + '</button>';
    h += '</div><p class="note">메인 화면 <b>아빠 일정 [편집]</b> 모달과 같은 내용이에요. 한쪽에서 고치면 다른 쪽에도 바로 보여요.</p></div>';
    return h;
  }
  function saveDadTab(list) {
    var now = Date.now(), out = [], i;
    list = list || [];
    for (i = 0; i < list.length; i++) out.push({ id: list[i].id, text: String(list[i].text).slice(0, 24) });
    state.family.dadSchedule = out;
    state.family.dadScheduleU = now;
    state.family.u = now;
    touch(); renderDadPanel(); renderSettingsTab(true);
  }
  function addDadTabText(text) {
    var list = dadList(), i;
    var v = trimStr(text).slice(0, 24);
    if (!v) return false;
    if (list.length >= 6) { toast('아빠 일정은 최대 6개까지 넣을 수 있어요'); return false; }
    list.push({ id: uid('dad'), text: v });
    saveDadTab(list);
    return true;
  }

  function settingsKidsHTML() {
    if (!settingsUI.kidId || !kidById(settingsUI.kidId)) settingsUI.kidId = state.kids[0] ? state.kids[0].id : null;
    var kid = kidById(settingsUI.kidId);
    var h = '<div class="panel"><h3>' + FD.icon('kid', 18) + ' 아이 선택 <small>' + state.kids.length + ' / 4명</small></h3><div class="chip-row">';
    for (var i = 0; i < state.kids.length; i++) {
      var k = state.kids[i];
      var c = KID_COLORS[k.color] || KID_COLORS.butter;
      var on = k.id === settingsUI.kidId;
      h += '<button type="button" class="kchip' + (on ? ' on' : '') + '" data-sel-kid="' + esc(k.id) + '"' + (on ? ' style="background-color:' + c.main + ';border-color:' + c.main + '"' : '') + '><span>' + FD.iconFromEmoji(k.avatar, 13) + '</span> ' + esc(k.name) + '</button>';
    }
    if (state.kids.length < 4) h += '<button type="button" class="kchip add" data-add-kid>' + FD.icon('plus', 13) + ' 아이 추가</button>';
    else h += '<span class="hint">최대 4명까지예요</span>';
    h += '</div></div>';
    if (!kid) return h;

    h += rewardSettingsHTML(kid);
    var avatars = AVATARS.indexOf(kid.avatar) >= 0 ? AVATARS : [kid.avatar].concat(AVATARS);
    var avOpts = '';
    for (var a = 0; a < avatars.length; a++) avOpts += '<option value="' + esc(avatars[a]) + '"' + (avatars[a] === kid.avatar ? ' selected' : '') + '>' + esc(avatars[a]) + '</option>';
    var sw = '';
    for (var s = 0; s < KID_COLOR_KEYS.length; s++) {
      var key = KID_COLOR_KEYS[s];
      sw += '<button type="button" class="swatch' + (kid.color === key ? ' on' : '') + '" data-set-color="' + key + '" data-kid="' + esc(kid.id) + '" style="background-color:' + KID_COLORS[key].main + '" aria-label="' + key + '"></button>';
    }
    h += '<div class="panel"><h3>' + FD.iconFromEmoji(kid.avatar, 18) + ' ' + esc(kid.name) + ' 편집</h3>' +
      '<div class="grid2">' +
      '<label class="fld"><span>이름</span><input type="text" maxlength="12" value="' + esc(kid.name) + '" data-kf="name" data-kid="' + esc(kid.id) + '"></label>' +
      '<label class="fld"><span>나이 (표시용)</span><input type="text" maxlength="10" value="' + esc(kid.age) + '" placeholder="예: 8세 · 29개월" data-kf="age" data-kid="' + esc(kid.id) + '"></label>' +
      '<label class="fld"><span>호명 호칭 <small>비우면 이름으로 불러요</small></span><input type="text" maxlength="8" value="' + esc(kid.call) + '" placeholder="예: 둘째" data-kf="call" data-kid="' + esc(kid.id) + '"></label>' +
      '<label class="fld"><span>아바타</span><select data-kf="avatar" data-kid="' + esc(kid.id) + '">' + avOpts + '</select></label>' +
      '</div>' +
      '<div class="row"><span class="lbl">카드 색상</span><span class="swatches">' + sw + '</span>' +
      '<span class="grow"></span><span class="pts-big">' + FD.icon('star', 14) + ' ' + (kid.points || 0) + ' P</span><button type="button" class="btn btn-sm btn-soft" data-reset-points="' + esc(kid.id) + '">포인트 0으로</button></div>' +
      '</div>';

    // ✎ V1.5.8 (sw v29): 활동 버튼 이름 바꾸기 — 엄마 모드(부모 설정)에서만 · 아이 모드 버튼에는 편집 표시 없음
    var albl = actLabelsOf(kid), alHtml = '', ai, ad;
    for (ai = 0; ai < ACT_LABEL_DEFS.length; ai++) {
      ad = ACT_LABEL_DEFS[ai];
      alHtml += '<label class="fld"><span>' + esc(ad.name) + '</span><input type="text" maxlength="10" value="' + esc(albl[ad.key]) + '" placeholder="' + esc(ad.def) + '" data-act-label="' + ad.key + '" data-kid="' + esc(kid.id) + '"></label>';
    }
    h += '<div class="panel" data-panel="act-labels"><h3>' + FD.icon('pencil', 18) + ' 활동 버튼 이름 <small>오늘의 미션 아래 버튼 · 엄마 모드 전용</small></h3>' +
      '<div class="grid2">' + alHtml + '</div>' +
      '<div class="row"><span class="hint">다른 이름으로 바꿔도 숫자·포인트 기록은 그대로예요. 비우면 기본 이름으로 돌아가요.</span><span class="grow"></span><button type="button" class="btn btn-sm btn-soft" data-act-label-reset="' + esc(kid.id) + '">기본 이름으로</button></div></div>';

    var plan = kid.plan || FD.newPlan();
    // 🗓️ 가족 일정 모드 + 방학 기간 · 공휴일·휴교일
    h += scheduleModePanelHTML('kids');

    // ① 아침 · ② 저녁
    var secs = ['morning', 'evening'], si, li;
    for (si = 0; si < secs.length; si++) {
      var sec = secs[si], list = plan[sec] || [], rowsHtml = '';
      for (li = 0; li < list.length; li++) rowsHtml += planItemRowHTML(kid, list[li], sec, '');
      h += '<div class="panel" data-sec-panel="' + sec + '"><h3><span class="h3-t">' + (sec === 'morning' ? '① 아침 루틴' : '② 저녁 루틴') + ' <small>매일 공통 · ' + list.length + '개</small></span>' + routineSlotBarHTML(kid, sec, '') + '</h3>' +
        '<div class="ed-list">' + rowsHtml + '</div>' +
        '<div><button type="button" class="btn btn-soft btn-sm" data-add-routine="' + sec + '">＋ ' + (sec === 'morning' ? '아침' : '저녁') + ' 루틴 추가</button></div></div>';
    }

    // ③ 요일 루틴
    var dk = settingsUI.dayKey || FD.dayKeyOfDate(new Date());
    var dayList = plan.days[dk] || [], dayChips = '', dayRows = '';
    for (var di = 0; di < FD.DAY_KEYS.length; di++) {
      var dkk = FD.DAY_KEYS[di];
      dayChips += '<button type="button" class="kchip mday' + (dkk === dk ? ' on' : '') + '" data-set-day="' + dkk + '">' + FD.DAY_KO[dkk] + '</button>';
    }
    for (li = 0; li < dayList.length; li++) dayRows += planItemRowHTML(kid, dayList[li], 'day', dk);
    h += '<div class="panel" data-sec-panel="day"><h3><span class="h3-t">③ 요일 루틴 <small>' + FD.DAY_KO[dk] + '요일 · ' + dayList.length + '개</small></span>' + routineSlotBarHTML(kid, 'day', dk) + '</h3>' +
      '<div class="chip-row day-chips">' + dayChips + '</div>' +
      '<div class="ed-list">' + dayRows + '</div>' +
      '<div><button type="button" class="btn btn-soft btn-sm" data-add-routine="day" data-day="' + dk + '">' + FD.icon('plus', 13) + ' ' + FD.DAY_KO[dk] + '요일 루틴 추가</button></div></div>';

    // ✎ 아침·저녁 공통 루틴 — [월~일] 요일 알약으로 적용/제외 체크 (기존 예외 데이터 호환)
    var exCards = '';
    for (li = 0; li < (plan.morning || []).length; li++) exCards += exCardHTML(kid, plan.morning[li], 'morning');
    for (li = 0; li < (plan.evening || []).length; li++) exCards += exCardHTML(kid, plan.evening[li], 'evening');
    var hasCommon = ((plan.morning || []).length + (plan.evening || []).length) > 0;
    h += '<div class="panel" data-panel="exceptions"><h3>' + FD.icon('pencil', 18) + ' 아침·저녁 공통 루틴 요일 체크 <small>요일 알약을 눌러 적용 / 제외</small></h3>' +
      (hasCommon ? '<div class="ex-cards">' + exCards + '</div>' : '<p class="note">아침·저녁 공통 루틴을 먼저 추가하면, 각 루틴이 어느 요일에 적용/제외되는지 요일 알약으로 한눈에 켜고 끌 수 있어요.</p>') +
      '<p class="note">초록 알약 = 그 요일 적용, 빈 알약 = 제외. 요일 알약을 누르면 그 요일만 빼거나 다시 켜요. <b>그 요일만 시간·제목 바꾸기</b>를 펼치면 시간·제목·분을 그 요일만 바꿀 수 있어요.</p></div>';

    // ④ 방학 루틴
    var vac = plan.vacation || [], vacRows = '';
    for (li = 0; li < vac.length; li++) vacRows += planItemRowHTML(kid, vac[li], 'vacation', '');
    h += '<div class="panel" data-sec-panel="vacation"><h3><span class="h3-t">④ 방학 루틴 <small>방학 모드에서 사용 · ' + vac.length + '개</small></span>' + routineSlotBarHTML(kid, 'vacation', '') + '</h3>' +
      '<div class="ed-list">' + vacRows + '</div>' +
      '<div><button type="button" class="btn btn-soft btn-sm" data-add-routine="vacation">' + FD.icon('plus', 13) + ' 방학 루틴 추가</button></div></div>';

    // ⑤ 특정 날짜 일별 일정 (이 날짜만)
    var td = settingsUI.tempDate || todayKey(), temps = (kid.tempItems || []).filter(function (t) { return t.date === td; }), tempRows = '';
    for (li = 0; li < temps.length; li++) tempRows += tempRowHTML(kid, temps[li]);
    h += '<div class="panel" data-sec-panel="temp"><h3>⑤ 이 날짜만 일정 <small>특정 날짜 하루만 · ' + esc(td) + ' · ' + temps.length + '개</small></h3>' +
      '<div class="row"><label class="fld inline"><span>날짜 (YYYY-MM-DD)</span><input type="text" class="ed-date" maxlength="10" value="' + esc(td) + '" data-temp-date aria-label="임시 일정 날짜"></label></div>' +
      '<div class="ed-list">' + tempRows + '</div>' +
      '<div><button type="button" class="btn btn-soft btn-sm" data-add-routine="temp" data-date="' + esc(td) + '">' + FD.icon('plus', 13) + ' ' + esc(td.slice(5)) + ' 이 날짜만 일정 추가</button></div>' +
      '<p class="note">그 날짜 하루에만 요일별 반복 미션과 함께 시간순으로 보여요.</p></div>';

    var sch = '';
    for (var x = 0; x < kid.schedule.length; x++) {
      var sx = kid.schedule[x];
      sch += '<div class="ed-row" data-sid="' + esc(sx.id) + '">' +
        '<input type="text" class="ed-time" maxlength="5" value="' + esc(sx.time) + '" data-sf="time" data-kid="' + esc(kid.id) + '" data-sid="' + esc(sx.id) + '" aria-label="시간 HH:MM">' +
        '<input type="text" maxlength="30" value="' + esc(sx.text) + '" data-sf="text" data-kid="' + esc(kid.id) + '" data-sid="' + esc(sx.id) + '" placeholder="예: 하원 · 도서관" aria-label="일정">' +
        '<button type="button" class="ed-del" data-del-sched="' + esc(sx.id) + '" data-kid="' + esc(kid.id) + '" aria-label="일정 삭제">✕</button>' +
      '</div>';
    }
    h += '<div class="panel"><h3>' + FD.icon('bus', 18) + ' 오늘 일정 · 동선 <small>' + kid.schedule.length + '개</small></h3>' + sch +
      '<div><button type="button" class="btn btn-soft btn-sm" data-add-sched>' + FD.icon('plus', 13) + ' 일정 추가</button></div>' +
      '<div class="panel-foot"><button type="button" class="btn btn-sm btn-danger-soft" data-del-kid="' + esc(kid.id) + '"' + (state.kids.length <= 1 ? ' disabled' : '') + '>이 아이 삭제</button></div></div>';

    var supRows = (state.supplies && state.supplies[kid.id]) || [];
    var bokRow = null, junRow = null, extras = [], q2;
    for (q2 = 0; q2 < supRows.length; q2++) {
      if (!bokRow && supMatchKind(supRows[q2], 'bok')) { bokRow = supRows[q2]; continue; }
      if (!junRow && supMatchKind(supRows[q2], 'jun')) { junRow = supRows[q2]; continue; }
      extras.push(supRows[q2]);
    }
    var todayDk = FD.dayKeyOfDate(new Date());
    h += '<div class="panel" id="settingsSupplies"><h3>' + FD.icon('backpack', 18) + ' 복장 &amp; 준비물 <small>월~일 7일 세로 표 · 복장 1줄 · 준비물 여러 줄</small></h3>';
    if (bokRow || junRow) {
      h += '<div class="sup7" data-kid="' + esc(kid.id) + '"><div class="sup7-head"><span class="sup7-dayh">요일</span><span class="sup7-bokh">복장</span><span class="sup7-junh">준비물</span></div>';
      for (var d7 = 0; d7 < SUPPLY_DAYS.length; d7++) {
        var dk7 = SUPPLY_DAYS[d7];
        h += '<div class="sup7-row' + (dk7 === todayDk ? ' today' : '') + '" data-sup7-day="' + dk7 + '">' +
          '<span class="sup7-day">' + SUPPLY_DAY_KO[dk7] + '</span>' +
          (bokRow ? '<input type="text" class="sup7-bok" maxlength="24" value="' + esc(bokRow[dk7] || '') + '" placeholder="예: 체육복" data-spf="' + dk7 + '" data-kid="' + esc(kid.id) + '" data-spid="' + esc(bokRow.id) + '" aria-label="' + SUPPLY_DAY_KO[dk7] + '요일 복장">' : '<span class="sup7-miss">복장 줄 없음</span>') +
          (junRow ? '<textarea class="sup7-jun" rows="2" maxlength="80" placeholder="예: 줄넘기 · 물통" data-spf="' + dk7 + '" data-kid="' + esc(kid.id) + '" data-spid="' + esc(junRow.id) + '" aria-label="' + SUPPLY_DAY_KO[dk7] + '요일 준비물">' + esc(junRow[dk7] || '') + '</textarea>' : '<span class="sup7-miss">준비물 줄 없음</span>') +
          '</div>';
      }
      h += '</div>';
    } else {
      h += '<p class="note">복장·준비물 줄이 아직 없어요.</p>';
    }
    if (extras.length) {
      var exNames = [];
      for (q2 = 0; q2 < extras.length; q2++) exNames.push(extras[q2].label);
      h += '<details class="sup7-extra"><summary>기타 줄 보존 <small>' + extras.length + '개 · ' + esc(exNames.join(' · ')) + '</small></summary><div class="ed-list">';
      for (q2 = 0; q2 < extras.length; q2++) {
        var rowX = extras[q2], dayInputsX = '';
        for (var d8 = 0; d8 < SUPPLY_DAYS.length; d8++) {
          dayInputsX += '<input type="text" maxlength="24" value="' + esc(rowX[SUPPLY_DAYS[d8]] || '') + '" data-spf="' + SUPPLY_DAYS[d8] + '" data-kid="' + esc(kid.id) + '" data-spid="' + esc(rowX.id) + '" placeholder="' + SUPPLY_DAY_KO[SUPPLY_DAYS[d8]] + '" aria-label="' + SUPPLY_DAY_KO[SUPPLY_DAYS[d8]] + '요일">';
        }
        h += '<div class="ed-row sup-ed" data-spid="' + esc(rowX.id) + '">' +
          '<input type="text" class="sup-ed-label" maxlength="12" value="' + esc(rowX.label) + '" data-spf="label" data-kid="' + esc(kid.id) + '" data-spid="' + esc(rowX.id) + '" placeholder="줄 이름" aria-label="줄 이름">' + dayInputsX +
          '<button type="button" class="ed-del" data-del-srow="' + esc(rowX.id) + '" data-kid="' + esc(kid.id) + '" aria-label="' + esc(rowX.label) + ' 줄 삭제">✕</button></div>';
      }
      h += '</div></details>';
    }
    h += '<div><button type="button" class="btn btn-soft btn-sm" data-add-srow>' + FD.icon('plus', 13) + ' 준비물 줄 추가</button></div>' +
      '<p class="note">월~일 세로 7행에서 복장(1줄)과 준비물(여러 줄)을 바로 적어요. 메인 보드 카드·7일 표에 그대로 반영되고, 학교일정·학원처럼 다른 줄은 지우지 않고 위 <b>기타 줄 보존</b>에 그대로 남아 있어요.</p></div>';
    return h;
  }

  function settingsMomHTML() {
    var h = '<div class="panel"><h3>' + FD.icon('mom', 18) + ' 엄마 일정 <small>' + state.momItems.length + '개 · 알림 시각 = 시간 − 몇 분 전</small></h3>' +
      '<p class="note">등원·하원처럼 <b>미리 알림</b>이 필요한 엄마 일정이에요. <b>엄마 일정</b> 탭에서 차임벨·음성·팝업으로 알려줘요.</p>';
    for (var i = 0; i < state.momItems.length; i++) {
      var it = state.momItems[i];
      var opts = '';
      for (var c = 0; c < MOM_CATEGORIES.length; c++) opts += '<option value="' + MOM_CATEGORIES[c] + '"' + (MOM_CATEGORIES[c] === it.category ? ' selected' : '') + '>' + MOM_CATEGORIES[c] + '</option>';
      h += '<div class="ed-row" data-mid="' + esc(it.id) + '">' +
        '<input type="text" class="ed-time" maxlength="5" value="' + esc(it.time) + '" data-mf="time" data-mid="' + esc(it.id) + '" aria-label="시간 HH:MM">' +
        '<input type="text" maxlength="30" value="' + esc(it.title) + '" data-mf="title" data-mid="' + esc(it.id) + '" placeholder="일정 이름 (예: 하원 시간)" aria-label="일정 이름">' +
        '<select data-mf="category" data-mid="' + esc(it.id) + '" aria-label="카테고리">' + opts + '</select>' +
        '<label class="ed-min"><input type="number" min="0" max="180" value="' + Math.max(0, Math.round(parseInt(it.remindBefore, 10) || 0)) + '" data-mf="remindBefore" data-mid="' + esc(it.id) + '" aria-label="몇 분 전">분 전</label>' +
        '<button type="button" class="ed-del" data-del-mom="' + esc(it.id) + '" aria-label="일정 삭제">✕</button>' +
      '</div>';
    }
    h += '<div><button type="button" class="btn btn-soft btn-sm" data-add-mom>' + FD.icon('plus', 13) + ' 엄마 일정 추가</button></div></div>';
    return h;
  }

  function settingsFamilyHTML() {
    var f = state.family;
    var h = scheduleModePanelHTML('family');
    h += '<div class="panel"><h3>' + FD.icon('basket', 18) + ' 이번 주 메모 · 준비물</h3>' +
      '<textarea rows="2" maxlength="200" data-ff="memo" placeholder="예: 수요일 체육복 · 금요일 도서관 책 반납">' + esc(f.memo || '') + '</textarea>' +
      '<p class="note">가로 화면 맨 아래 가족 바에, 세로 화면 「가족」 탭에 크게 보여요.</p></div>';
    h += '<div class="panel"><h3>' + FD.icon('hourglass', 18) + ' D-day <small>' + f.ddays.length + '개</small></h3>';
    for (var i = 0; i < f.ddays.length; i++) {
      var d = f.ddays[i];
      h += '<div class="ed-row" data-did="' + esc(d.id) + '">' +
        '<input type="text" class="ed-emoji" maxlength="4" value="' + esc(d.emoji || '📌') + '" data-df="emoji" data-did="' + esc(d.id) + '" aria-label="아이콘">' +
        '<input type="text" maxlength="20" value="' + esc(d.label) + '" data-df="label" data-did="' + esc(d.id) + '" placeholder="예: 겨울방학" aria-label="이름">' +
        '<input type="text" class="ed-date" maxlength="10" value="' + esc(d.date) + '" data-df="date" data-did="' + esc(d.id) + '" placeholder="YYYY-MM-DD" aria-label="날짜">' +
        '<button type="button" class="ed-del" data-del-dday="' + esc(d.id) + '" aria-label="D-day 삭제">✕</button>' +
      '</div>';
    }
    h += '<div><button type="button" class="btn btn-soft btn-sm" data-add-dday>' + FD.icon('plus', 13) + ' D-day 추가</button></div></div>';
    h += '<div class="panel"><h3>' + FD.icon('star', 18) + ' 포인트 · 매일 리셋</h3>' +
      '<p class="note">제한 시간 안에 완료하면 10P 적립 · 시간 초과 0P</p>' +
      '<label class="check"><input type="checkbox" data-set="resetDaily"' + (state.settings.resetDaily ? ' checked' : '') + '><span>다음 날이 되면 완료 표시를 자동으로 새로 시작해요 <small>(포인트는 그대로 쌓여요)</small></span></label>' +
      '<div class="panel-foot"><button type="button" class="btn btn-sm btn-soft" data-reset-today>오늘 완료 표시만 모두 지우기</button></div></div>';
    return h;
  }

  function settingsSyncHTML() {
    var room = sync.room || '';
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
      '<div class="panel"><h3>' + FD.icon('sync', 18) + ' 백업 · 복원 (공유 코드 · JSON)</h3>' +
      '<p class="note">설정은 이 브라우저(localStorage)에만 저장돼요. 폰에서 고친 내용을 아이패드로 옮기려면 아래에서 <b>공유 코드</b>나 <b>JSON</b>을 복사해 붙여넣어요. (개인 정보는 공개 주소에 올라가지 않아요)</p>' +
      '<div class="chip-row">' +
      '<button type="button" class="btn btn-primary" data-share-copy>' + FD.icon('clipboard', 13) + ' 공유 코드 만들기</button>' +
      '<button type="button" class="btn btn-soft" data-share-json>' + FD.icon('save', 13) + ' JSON 보기</button>' +
      '<button type="button" class="btn btn-soft" data-share-file>' + FD.icon('save', 13) + ' JSON 파일 저장</button>' +
      '</div>' +
      '<textarea id="shareCodeOut" rows="3" readonly placeholder="공유 코드(FD1.r.…)나 JSON이 여기에 나와요"></textarea>' +
      '</div>' +
      '<div class="panel"><h3>' + FD.icon('inbox', 18) + ' 다른 기기 설정 불러오기</h3>' +
      '<textarea id="shareCodeIn" rows="3" placeholder="공유 코드(FD1.r.…) · JSON · 링크를 붙여넣어 주세요"></textarea>' +
      '<div class="chip-row"><button type="button" class="btn btn-primary" data-import-code>불러오기</button>' +
      '<button type="button" class="btn btn-soft" data-import-file>' + FD.icon('folder', 13) + ' JSON 파일 선택</button>' +
      '<input type="file" id="importFileInput" accept=".json,application/json,text/plain" style="display:none"></div>' +
      '<p class="note">불러오면 이 기기의 지금 루틴·포인트가 입력한 내용으로 바뀌어요.</p></div>' +
      '<div class="panel"><h3>' + FD.icon('broom', 18) + ' 데이터</h3><div class="chip-row"><button type="button" class="btn btn-sm btn-danger-soft" data-reset-all>샘플(기본) 데이터로 되돌리기</button></div></div>';
  }

  function settingsDisplayHTML() {
    var s = state.settings;
    return '<div class="panel"><h3>' + FD.icon('soundOn', 18) + ' 소리 · 음성 안내</h3>' +
      '<label class="check"><input type="checkbox" data-set="sound"' + (s.sound ? ' checked' : '') + '><span>소리 켜기 (차임벨 · 완료 축하음 · 엄마 일정 알림음)</span></label>' +
      '<label class="check"><input type="checkbox" data-set="tts"' + (s.tts ? ' checked' : '') + '><span>짧은 게임 음성 안내 (예: "레츠고!", "클리어!", "허리업!")</span></label>' +
      '<div class="chip-row"><button type="button" class="btn btn-soft btn-sm" data-sound-test>' + FD.icon('soundOn', 13) + ' 소리 테스트</button></div>' +
      '<p class="note">아이패드는 화면을 한 번 톡 누른 뒤부터 소리가 나요. 「소리 테스트」로 차임벨과 게임 음성(디코딩된 클립 수)을 바로 확인할 수 있어요. 위쪽 소리 버튼으로 언제든 한 번에 끌 수 있어요.</p>' +
      '<p class="note" id="audioDiag">' + esc(audioDiagText()) + '</p></div>' +
      '<div class="panel" data-panel="supAuto"><h3>' + FD.icon('backpack', 18) + ' 복장 &amp; 준비물 자동 전환 시각</h3>' +
      '<div class="row"><label class="fld inline"><span>오늘로 바뀌는 시각</span><input type="text" maxlength="5" value="' + esc(s.todayFrom || '04:00') + '" data-set="todayFrom" style="width:64px"></label>' +
      '<label class="fld inline"><span>내일로 바뀌는 시각</span><input type="text" maxlength="5" value="' + esc(s.tomorrowFrom || '13:00') + '" data-set="tomorrowFrom" style="width:64px"></label></div>' +
      '<p class="note">기본값: 04:00 ~ 12:59에는 <b>오늘</b>, 13:00 ~ 03:59에는 <b>내일</b> 준비물을 자동으로 보여줘요. 방학 때는 시각을 바꿔 쓰세요.</p></div>' +
      '<div class="panel"><h3>' + FD.icon('moon', 18) + ' 야간 수면 시계</h3>' +
      '<label class="check"><input type="checkbox" data-set="nightAuto"' + (s.nightAuto ? ' checked' : '') + '><span>정해진 시간에 자동으로 어두운 시계로 바뀌어요</span></label>' +
      '<div class="row"><label class="fld inline"><span>시작 (HH:MM)</span><input type="text" maxlength="5" value="' + esc(s.nightStart) + '" data-set="nightStart" style="width:64px"></label>' +
      '<label class="fld inline"><span>종료 (HH:MM)</span><input type="text" maxlength="5" value="' + esc(s.nightEnd) + '" data-set="nightEnd" style="width:64px"></label>' +
      '<button type="button" class="btn btn-soft btn-sm" data-night-toggle>' + (isNightNow() ? FD.icon('sun', 14) + ' 지금 밝게 보기' : FD.icon('moon', 14) + ' 지금 야간 모드로 보기') + '</button></div>' +
      '<p class="note">밤에는 은은한 큰 시계만 보여요. 화면을 톡 누르면 30초 동안 밝아져요.</p></div>' +
      '<div class="panel"><h3>' + FD.icon('bulb', 18) + ' 아이패드를 거실 시계로 오래 쓰기</h3>' +
      '<ul class="tips wake-tips">' +
      '<li><b>설정 → 디스플레이 및 밝기 → 자동 잠금 → 안 함</b></li>' +
      '<li>충전기를 꽂고 <b>Safari에서 홈 화면에 추가</b>한 아이콘으로 열면 주소창 없이 풀화면으로 떠요.</li>' +
      '<li>iOS 9 Safari는 화면 켜짐 유지(Wake Lock)를 지원하지 않아요. 위 자동 잠금 설정을 꺼 주세요.</li>' +
      '</ul></div>' +
      '<div class="panel"><h3>' + FD.icon('info', 18) + ' 앱 정보</h3><p class="note">우리집 가족 대시보드 · ' + APP_VERSION + ' · @twoai_mom<br>모든 가족 정보는 이 기기 브라우저(localStorage)에만 저장돼요. 공개 주소에 개인 정보가 담기지 않아요.</p></div>';
  }

  function planItemRef(kid, sec, day, pid) {
    if (!kid || !kid.plan) return null;
    if (sec === 'morning' || sec === 'evening' || sec === 'vacation') return findById(kid.plan[sec], pid);
    if (sec === 'day') return findById((kid.plan.days && kid.plan.days[day]) || [], pid);
    if (sec === 'temp') return findById(kid.tempItems || [], pid);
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
    var kf = attr(t, 'data-kf'), pi = attr(t, 'data-pi'), exf = attr(t, 'data-exf'), tf = attr(t, 'data-tf');
    var sf = attr(t, 'data-sf'), spf = attr(t, 'data-spf');
    var mf = attr(t, 'data-mf'), ff = attr(t, 'data-ff'), df = attr(t, 'data-df'), setk = attr(t, 'data-set');
    var nowTs = Date.now();
    if (kf !== null) {
      var kid = kidById(attr(t, 'data-kid'));
      if (kid) { kid[kf] = String(t.value || '').slice(0, 20); kid.u = nowTs; return true; }
    } else if (attr(t, 'data-act-label') !== null) {
      /* V1.5.8 (sw v29): 활동 버튼 이름 (kid.actLabels · 비우거나 기본값이면 삭제 → 기본 이름) */
      var alkid = kidById(attr(t, 'data-kid')); if (!alkid) return false;
      var alkey = attr(t, 'data-act-label'), aldef = null, adi;
      for (adi = 0; adi < ACT_LABEL_DEFS.length; adi++) { if (ACT_LABEL_DEFS[adi].key === alkey) { aldef = ACT_LABEL_DEFS[adi]; break; } }
      if (!aldef) return false;
      var alv = String(t.value || '').replace(/^\s+|\s+$/g, '').slice(0, 10);
      if (!alkid.actLabels || typeof alkid.actLabels !== 'object') alkid.actLabels = {};
      if (!alv || alv === aldef.def) { delete alkid.actLabels[alkey]; } else { alkid.actLabels[alkey] = alv; }
      alkid.actLabelsU = nowTs; alkid.u = nowTs;
      return true;
    } else if (pi !== null) {
      var kidP = kidById(attr(t, 'data-kid'));
      var pit = planItemRef(kidP, attr(t, 'data-sec'), attr(t, 'data-day'), attr(t, 'data-pid'));
      if (pit) { applyPlanField(pit, pi, t.value); return true; }
    } else if (exf !== null) {
      var kidE = kidById(attr(t, 'data-kid'));
      if (!kidE || !kidE.plan) return false;
      var eday = attr(t, 'data-day'), exid = attr(t, 'data-exid');
      if (!kidE.plan.exceptions[eday]) kidE.plan.exceptions[eday] = {};
      if (!kidE.plan.exceptions[eday][exid]) kidE.plan.exceptions[eday][exid] = { u: 0 };
      var ex = kidE.plan.exceptions[eday][exid];
      if (exf === 'skip') ex.skip = !!t.checked;
      else if (exf === 'time') ex.time = normTime(t.value);
      else if (exf === 'min') ex.min = Math.max(1, Math.min(240, parseInt(t.value || '10', 10) || 10));
      else if (exf === 'title') ex.title = String(t.value || '').slice(0, 24);
      ex.u = nowTs;
      return true;
    } else if (tf !== null) {
      var kidT = kidById(attr(t, 'data-kid'));
      if (!kidT) return false;
      var tit = findById(kidT.tempItems || [], attr(t, 'data-tid'));
      if (tit) { applyPlanField(tit, tf, t.value); return true; }
    } else if (sf !== null) {
      var kid3 = kidById(attr(t, 'data-kid'));
      var x = kid3 && findById(kid3.schedule, attr(t, 'data-sid'));
      if (x) { x[sf] = sf === 'time' ? normTime(t.value) : String(t.value || '').slice(0, 30); x.u = nowTs; return true; }
    } else if (spf !== null) {
      var row = supRowRef(attr(t, 'data-kid'), attr(t, 'data-spid'));
      if (row) {
        if (spf === 'label') { row.label = String(t.value || '').trim().slice(0, 12) || '메모'; row.labelU = nowTs; row.u = nowTs; }
        else if (SUPPLY_DAYS.indexOf(spf) >= 0) { row[spf] = String(t.value || '').trim().slice(0, 80); if (!row.du) row.du = {}; row.du[spf] = nowTs; row.u = nowTs; }
        return true;
      }
    } else if (attr(t, 'data-vf') !== null) {
      var vf = attr(t, 'data-vf'), vid = attr(t, 'data-vid');
      if (Object.prototype.toString.call(state.family.vacationRanges) !== '[object Array]') state.family.vacationRanges = [];
      var vrs = state.family.vacationRanges, vr0 = null, vi;
      for (vi = 0; vi < vrs.length; vi++) { if (vrs[vi].id === vid) vr0 = vrs[vi]; }
      if (!vr0) return false;
      if (vf === 'label') vr0.label = trimStr(t.value).slice(0, 12) || '방학';
      else if (vf === 'start' || vf === 'end') {
        var vv = String(t.value || '').slice(0, 10);
        if (!FD.validDateKey(vv)) return false;
        vr0[vf] = vv;
        if (vr0.start && vr0.end && vr0.start > vr0.end) { var vtmp = vr0.start; vr0.start = vr0.end; vr0.end = vtmp; }
      }
      state.family.vacationRangesU = nowTs; state.family.u = nowTs;
      return true;
    } else if (attr(t, 'data-hf') !== null) {
      var hf = attr(t, 'data-hf'), hid = attr(t, 'data-hid');
      if (Object.prototype.toString.call(state.family.holidays) !== '[object Array]') state.family.holidays = [];
      var hhs = state.family.holidays, hx = null, hi;
      for (hi = 0; hi < hhs.length; hi++) { if (hhs[hi].id === hid) hx = hhs[hi]; }
      if (!hx) return false;
      if (hf === 'date') { var hv = String(t.value || '').slice(0, 10); if (!FD.validDateKey(hv)) return false; hx.date = hv; }
      else if (hf === 'label') hx.label = trimStr(t.value).slice(0, 16);
      state.family.holidaysU = nowTs; state.family.u = nowTs;
      return true;
    } else if (attr(t, 'data-dadf') !== null) {
      var dadId = attr(t, 'data-dadid'), darr = state.family.dadSchedule || [], dr = null, dj;
      for (dj = 0; dj < darr.length; dj++) { if (darr[dj].id === dadId) dr = darr[dj]; }
      if (!dr) return false;
      dr.text = trimStr(t.value).slice(0, 24);
      state.family.dadScheduleU = nowTs; state.family.u = nowTs;
      return true;
    } else if (mf !== null) {
      var it = findById(state.momItems, attr(t, 'data-mid'));
      if (it) {
        if (mf === 'time') it.time = normTime(t.value);
        else if (mf === 'remindBefore') it.remindBefore = Math.max(0, Math.min(180, parseInt(t.value || '0', 10) || 0));
        else if (mf === 'category') { if (MOM_CATEGORIES.indexOf(t.value) >= 0) it.category = t.value; }
        else if (mf === 'note') it.note = String(t.value || '').slice(0, 80);
        else if (mf === 'title') it.title = String(t.value || '').slice(0, 30);
        it.u = nowTs;
        return true;
      }
    } else if (ff !== null) {
      state.family[ff] = String(t.value || '').slice(0, 200); state.family.memoU = nowTs; state.family.u = nowTs; return true;
    } else if (df !== null) {
      var dd = findById(state.family.ddays, attr(t, 'data-did'));
      if (dd) { dd[df] = String(t.value || '').slice(0, 24); dd.u = nowTs; return true; }
    } else if (setk !== null) {
      if (t.type === 'checkbox') state.settings[setk] = !!t.checked;
      else if (setk === 'pointsPerDone') state.settings[setk] = Math.max(1, Math.min(100, parseInt(t.value || '10', 10) || 10));
      else if (setk === 'nightStart' || setk === 'nightEnd') state.settings[setk] = normTime(t.value);
      else if (setk === 'todayFrom' || setk === 'tomorrowFrom') state.settings[setk] = normTime(t.value);
      else state.settings[setk] = t.value;
      state.settingsU[setk] = nowTs;
      return true;
    }
    return false;
  }

  function addKid() {
    if (state.kids.length >= 4) { toast('아이는 최대 4명까지예요'); return; }
    var used = [], i;
    for (i = 0; i < state.kids.length; i++) used.push(state.kids[i].color);
    var color = KID_COLOR_KEYS[state.kids.length % 4];
    for (i = 0; i < KID_COLOR_KEYS.length; i++) { if (used.indexOf(KID_COLOR_KEYS[i]) < 0) { color = KID_COLOR_KEYS[i]; break; } }
    var av = AVATARS[state.kids.length % AVATARS.length];
    var kid = { id: uid('k'), name: '아이 ' + (state.kids.length + 1), call: '', age: '', avatar: av, color: color, points: 0, pointsU: 0, u: Date.now(), plan: FD.newPlan(), tempItems: [], completionsByDate: {}, unchecksByDate: {}, learn: {}, toggles: {}, routines: [], schedule: [] };
    state.kids.push(kid);
    if (!state.supplies) state.supplies = {};
    state.supplies[kid.id] = blankSupplyRows();
    settingsUI.kidId = kid.id;
    touch();
    renderAll();
    renderSettingsTab();
  }

  /* ---------------- share code / backup (FD1 비압축 · JSON) ---------------- */
  function b64urlEncode(str) {
    var utf8 = unescape(encodeURIComponent(str));
    return btoa(utf8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function b64urlDecode(s) {
    var b64 = String(s).replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    var utf8 = atob(b64);
    try { return decodeURIComponent(escape(utf8)); } catch (e27) { return utf8; }
  }

  function packSrcItem(it) { return [it.id, it.time, it.title, parseInt(it.min, 10) || 10, it.category || '', it.linkedSupplyId || '', parseInt(it.u, 10) || 0, (it.days && it.days.length) ? it.days.join(',') : '']; }
  function packState() {
    var kids = [], sp = [], i, j, d;
    for (i = 0; i < state.kids.length; i++) {
      var k = state.kids[i];
      var pl = k.plan || FD.newPlan();
      var ex = {};
      for (d = 0; d < FD.DAY_KEYS.length; d++) {
        var dk = FD.DAY_KEYS[d];
        var e = pl.exceptions && pl.exceptions[dk];
        if (e && Object.keys(e).length) {
          ex[dk] = {};
          for (var id in e) { if (Object.prototype.hasOwnProperty.call(e, id)) { var x = e[id] || {}; ex[dk][id] = [x.skip ? 1 : 0, x.time || '', x.title === undefined ? '' : x.title, x.min || '', parseInt(x.u, 10) || 0, x.cleared ? 1 : 0]; } }
        }
      }
      var mo = [], ev = [], va = [], dy = {};
      for (j = 0; j < pl.morning.length; j++) mo.push(packSrcItem(pl.morning[j]));
      for (j = 0; j < pl.evening.length; j++) ev.push(packSrcItem(pl.evening[j]));
      for (j = 0; j < pl.vacation.length; j++) va.push(packSrcItem(pl.vacation[j]));
      for (d = 0; d < FD.DAY_KEYS.length; d++) { var dk2 = FD.DAY_KEYS[d], arr = []; for (j = 0; j < pl.days[dk2].length; j++) arr.push(packSrcItem(pl.days[dk2][j])); dy[dk2] = arr; }
      var tp = [];
      for (j = 0; j < (k.tempItems || []).length; j++) { var t = k.tempItems[j]; tp.push([t.id, t.date, t.time, t.title, parseInt(t.min, 10) || 10, t.category || '', t.linkedSupplyId || '', parseInt(t.u, 10) || 0]); }
      var sc = [], rr = [], ss = [];
      for (j = 0; j < (k.schedule || []).length; j++) { sc.push([k.schedule[j].id, k.schedule[j].time, k.schedule[j].text, parseInt(k.schedule[j].u, 10) || 0]); ss.push([k.schedule[j].time, k.schedule[j].text]); }
      for (j = 0; j < k.routines.length; j++) rr.push([k.routines[j].time, k.routines[j].title, parseInt(k.routines[j].min, 10) || 10, k.routines[j].doneOn || '']);
      kids.push({ n: k.name, c: k.call || '', g: k.age || '', av: k.avatar || '', co: k.color || 'butter', p: k.points || 0, pu: parseInt(k.pointsU, 10) || 0, u: parseInt(k.u, 10) || 0, pl: { mo: mo, ev: ev, va: va, dy: dy, ex: ex }, tp: tp, cb: k.completionsByDate || {}, ub: k.unchecksByDate || {}, rw: k.reward || {}, gr: k.growth || {}, ln: k.learn || {}, tg: k.toggles || {}, sc: sc, r: rr, s: ss });
      var rows = (state.supplies && state.supplies[k.id]) || [];
      var spr = [];
      for (var q = 0; q < rows.length; q++) spr.push([rows[q].id, rows[q].label, rows[q].mon || '', rows[q].tue || '', rows[q].wed || '', rows[q].thu || '', rows[q].fri || '', rows[q].sat || '', rows[q].sun || '', parseInt(rows[q].u, 10) || 0, rows[q].du || 0, parseInt(rows[q].labelU, 10) || 0]);
      sp.push(spr);
    }
    var mom = [];
    for (var m = 0; m < state.momItems.length; m++) {
      var it = state.momItems[m];
      var rd = it.repeatDays === 'all' ? 'a' : (Object.prototype.toString.call(it.repeatDays) === '[object Array]' ? it.repeatDays.join('') : 'a');
      mom.push([it.time, it.title, it.category, Math.max(0, Math.round(parseInt(it.remindBefore, 10) || 0)), rd, it.note || '', it.doneOn || '', parseInt(it.u, 10) || 0, it.date || '']);
    }
    var dd = [];
    for (var d2 = 0; d2 < state.family.ddays.length; d2++) { var x2 = state.family.ddays[d2]; dd.push([x2.emoji || '📌', x2.label, x2.date, parseInt(x2.u, 10) || 0]); }
    return {
      v: 2, u: state.meta.updatedAt || Date.now(),
      kids: kids,
      f: { m: state.family.memo || '', mu: parseInt(state.family.memoU, 10) || 0, cm: state.family.cheer || '', cu: parseInt(state.family.cheerU, 10) || 0, d: dd,
        wh: [0, 1, 2, 3, 4, 5, 6].map(function (i) { return String((state.family.weeklyHighlights || {})[i] || ''); }), whu: parseInt(state.family.weeklyHighlightsU, 10) || 0,
        vr: (state.family.vacationRanges || []).map(function (x) { return [x.start, x.end, x.label || '']; }), vru: parseInt(state.family.vacationRangesU, 10) || 0,
        hd: (state.family.holidays || []).map(function (x) { return [x.date, x.label || '']; }), hdu: parseInt(state.family.holidaysU, 10) || 0 },
      mom: mom,
      sp: sp,
      st: {
        p: parseInt(state.settings.pointsPerDone, 10) || 10, r: state.settings.resetDaily ? 1 : 0,
        so: state.settings.sound ? 1 : 0, tt: state.settings.tts ? 1 : 0,
        na: state.settings.nightAuto ? 1 : 0, ns: state.settings.nightStart, ne: state.settings.nightEnd,
        sm: state.settings.scheduleMode || 'auto',
        tf: state.settings.todayFrom || '04:00', tm: state.settings.tomorrowFrom || '13:00'
      },
      sx: { sc: state.supChecks || {}, su: state.supUnchecks || {}, tb: state.tombstones || {}, nt: state.notified || {}, st: state.settingsU || {} }
    };
  }

  function unpackSrcList(arr) {
    var out = [];
    if (Object.prototype.toString.call(arr) !== '[object Array]') return out;
    for (var i = 0; i < arr.length; i++) {
      var x = arr[i];
      if (Object.prototype.toString.call(x) === '[object Array]') out.push(FD.newSourceItem({ id: x[0], time: x[1], title: x[2], min: x[3], category: x[4], linkedSupplyId: x[5], u: x[6], days: x[7] ? String(x[7]).split(',') : undefined }));
      else out.push(FD.newSourceItem(x));
    }
    return out;
  }

  function unpackState(o) {
    if (!o || Object.prototype.toString.call(o.kids) !== '[object Array]' || !o.kids.length) throw new Error('내용이 비어 있어요');
    var out = makeDefaultState(), i, j, d;
    out.kids = [];
    var nk = Math.min(4, o.kids.length);
    var isV2 = parseInt(o.v, 10) >= 2;
    for (i = 0; i < nk; i++) {
      var k = o.kids[i] || {};
      if (isV2) {
        var pl = k.pl || {}, ex = {}, exSrc = pl.ex || k.ex || {};
        for (d = 0; d < FD.DAY_KEYS.length; d++) {
          var dk = FD.DAY_KEYS[d], e = exSrc[dk];
          if (!e || typeof e !== 'object') continue;
          ex[dk] = {};
          for (var id in e) {
            if (!Object.prototype.hasOwnProperty.call(e, id)) continue;
            var x = e[id] || [];
            ex[dk][id] = { skip: !!x[0], time: x[1] || '', title: x[2] === undefined ? '' : x[2], min: parseInt(x[3], 10) || 0, u: parseInt(x[4], 10) || 0, cleared: !!x[5] };
          }
        }
        var days = {};
        for (d = 0; d < FD.DAY_KEYS.length; d++) days[FD.DAY_KEYS[d]] = unpackSrcList((pl.dy && pl.dy[FD.DAY_KEYS[d]]) || []);
        var temps = [], tpArr = Object.prototype.toString.call(k.tp) === '[object Array]' ? k.tp : [];
        for (j = 0; j < tpArr.length; j++) {
          var t = tpArr[j];
          if (Object.prototype.toString.call(t) === '[object Array]') temps.push(FD.normTempItem({ id: t[0], date: t[1], time: t[2], title: t[3], min: t[4], category: t[5], linkedSupplyId: t[6], u: t[7] }));
          else temps.push(FD.normTempItem(t));
        }
        var scArr = Object.prototype.toString.call(k.sc) === '[object Array]' ? k.sc : (Object.prototype.toString.call(k.s) === '[object Array]' ? k.s : []), scOut = [];
        for (j = 0; j < scArr.length; j++) {
          var sx = scArr[j];
          if (Object.prototype.toString.call(sx) === '[object Array]') scOut.push({ id: sx[0] || uid('s'), time: normTime(sx[1]), text: String(sx[2] || '').slice(0, 40), u: parseInt(sx[3], 10) || 0 });
          else scOut.push({ id: sx.id || uid('s'), time: normTime(sx.time), text: String(sx.text || '').slice(0, 40), u: parseInt(sx.u, 10) || 0 });
        }
        out.kids.push({
          id: uid('k'), name: String(k.n || '아이').slice(0, 20), call: String(k.c || '').slice(0, 10), age: String(k.g || '').slice(0, 14),
          avatar: String(k.av || '🐰').slice(0, 4), color: KID_COLORS[k.co] ? k.co : KID_COLOR_KEYS[i % 4],
          points: Math.max(0, Math.round(parseInt(k.p, 10) || 0)), pointsU: parseInt(k.pu, 10) || 0, u: parseInt(k.u, 10) || 0,
          plan: FD.normPlan({ morning: unpackSrcList(pl.mo), evening: unpackSrcList(pl.ev), vacation: unpackSrcList(pl.va), days: days, exceptions: ex }),
          tempItems: temps, completionsByDate: k.cb || {}, unchecksByDate: k.ub || {}, reward: k.rw || {}, growth: k.gr || {}, learn: k.ln || {}, toggles: k.tg || {}, routines: [], schedule: scOut
        });
      } else {
        var rs = [], ss = [];
        var kr = Object.prototype.toString.call(k.r) === '[object Array]' ? k.r : [];
        for (var a = 0; a < kr.length; a++) {
          var r = kr[a] || [];
          rs.push({ id: uid('r'), time: normTime(r[0]), title: String(r[1] || '루틴').slice(0, 40), min: Math.max(1, Math.min(600, Math.round(parseInt(r[2], 10) || 10))), doneOn: r[3] || null });
        }
        var ks = Object.prototype.toString.call(k.s) === '[object Array]' ? k.s : [];
        for (var b = 0; b < ks.length; b++) {
          var xs = ks[b] || [];
          ss.push({ id: uid('s'), time: normTime(xs[0]), text: String(xs[1] || '').slice(0, 40) });
        }
        out.kids.push({
          id: uid('k'), name: String(k.n || '아이').slice(0, 20), call: String(k.c || '').slice(0, 10), age: String(k.g || '').slice(0, 14),
          avatar: String(k.av || '🐰').slice(0, 4), color: KID_COLORS[k.co] ? k.co : KID_COLOR_KEYS[i % 4],
          points: Math.max(0, Math.round(parseInt(k.p, 10) || 0)), routines: rs, schedule: ss
        });
      }
    }
    out.family.memo = String((o.f && o.f.m) || '').slice(0, 300);
    out.family.memoU = parseInt(o.f && o.f.mu, 10) || 0;
    out.family.cheer = String((o.f && o.f.cm) || '').slice(0, 160);
    out.family.cheerU = parseInt(o.f && o.f.cu, 10) || 0;
    out.family.ddays = [];
    var fd = (o.f && Object.prototype.toString.call(o.f.d) === '[object Array]') ? o.f.d : [];
    for (d = 0; d < fd.length; d++) { var d0 = fd[d] || []; out.family.ddays.push({ id: uid('d'), emoji: String(d0[0] || '📌').slice(0, 4), label: String(d0[1] || '기념일').slice(0, 24), date: String(d0[2] || ''), u: parseInt(d0[3], 10) || 0 }); }
    if (o.f && Object.prototype.toString.call(o.f.wh) === '[object Array]') {
      out.family.weeklyHighlights = { 0: '', 1: '', 2: '', 3: '', 4: '', 5: '', 6: '' };
      for (d = 0; d < 7; d++) out.family.weeklyHighlights[d] = String(o.f.wh[d] || '').slice(0, 16);
      out.family.weeklyHighlightsU = parseInt(o.f.whu, 10) || 0;
    }
    if (o.f && Object.prototype.toString.call(o.f.vr) === '[object Array]') {
      out.family.vacationRanges = [];
      for (d = 0; d < o.f.vr.length; d++) { var v0 = o.f.vr[d] || []; out.family.vacationRanges.push({ id: uid('vr'), start: String(v0[0] || ''), end: String(v0[1] || ''), label: String(v0[2] || '방학') }); }
      out.family.vacationRangesU = parseInt(o.f.vru, 10) || 0;
    }
    if (o.f && Object.prototype.toString.call(o.f.hd) === '[object Array]') {
      out.family.holidays = [];
      for (d = 0; d < o.f.hd.length; d++) { var h0 = o.f.hd[d] || []; out.family.holidays.push({ id: uid('hol'), date: String(h0[0] || ''), label: String(h0[1] || '') }); }
      out.family.holidaysU = parseInt(o.f.hdu, 10) || 0;
    }
    if (Object.prototype.toString.call(o.mom) === '[object Array]') {
      out.momItems = [];
      for (var m = 0; m < o.mom.length; m++) {
        var mm = o.mom[m] || [];
        var rd;
        if (mm[4] === 'a' || mm[4] === undefined || mm[4] === null) rd = 'all';
        else {
          rd = [];
          var rsStr = String(mm[4]);
          for (var c = 0; c < rsStr.length; c++) { var n = parseInt(rsStr.charAt(c), 10); if (n >= 0 && n <= 6) rd.push(n); }
        }
        out.momItems.push(normMomItem({ time: mm[0], title: mm[1], category: mm[2], remindBefore: mm[3], repeatDays: rd, note: mm[5], done: !!mm[6], doneOn: mm[6] || null, u: mm[7], date: mm[8] || '' }));
      }
    } else {
      out.momItems = [];   /* V1.5.16 (sw v37): 기본은 일정 없음 */
    }
    out.supplies = {};
    var sampleSup = defaultSampleSupplies();
    for (var q = 0; q < out.kids.length; q++) {
      var kid = out.kids[q];
      var src = (o.sp && Object.prototype.toString.call(o.sp[q]) === '[object Array]') ? o.sp[q] : null;
      if (src && src.length) {
        var rows = [];
        for (var t2 = 0; t2 < Math.min(src.length, SUPPLY_MAX_ROWS); t2++) {
          var row = src[t2];
          if (Object.prototype.toString.call(row) === '[object Array]') {
            if (row.length >= 12) rows.push(normSupplyRow({ id: row[0], label: row[1], mon: row[2], tue: row[3], wed: row[4], thu: row[5], fri: row[6], sat: row[7], sun: row[8], u: row[9], du: row[10] || {}, labelU: row[11] || 0 }));
            else rows.push(normSupplyRow({ label: row[0], mon: row[1], tue: row[2], wed: row[3], thu: row[4], fri: row[5] }));
          } else rows.push(normSupplyRow(row));
        }
        out.supplies[kid.id] = rows;
      } else if (sampleSup['k' + (q + 1)]) {
        out.supplies[kid.id] = clone(sampleSup['k' + (q + 1)]);
      } else {
        out.supplies[kid.id] = blankSupplyRows();
      }
    }
    var st = o.st || {};
    out.settings = extend(out.settings, {
      pointsPerDone: Math.max(1, parseInt(st.p, 10) || 10), resetDaily: st.r !== 0, sound: st.so !== 0, tts: st.tt !== 0,
      nightAuto: st.na !== 0, nightStart: normTime(st.ns || '22:00'), nightEnd: normTime(st.ne || '07:00'),
      scheduleMode: FD.MODES.indexOf(st.sm) >= 0 ? st.sm : 'auto',
      todayFrom: normTime(st.tf || '04:00'), tomorrowFrom: normTime(st.tm || '13:00')
    });
    if (o.sx && typeof o.sx === 'object') {
      out.supChecks = o.sx.sc || {}; out.supUnchecks = o.sx.su || {};
      out.tombstones = o.sx.tb || {}; out.notified = o.sx.nt || {}; out.settingsU = o.sx.st || {};
    }
    (function () {
      var kept = [];
      for (var um = 0; um < out.momItems.length; um++) {
        var umi = out.momItems[um];
        if (+out.tombstones['mom:' + umi.id] > (+umi.u || 0)) continue;
        kept.push(umi);
      }
      out.momItems = kept;
    })();
    out.meta.updatedAt = parseInt(o.u, 10) || Date.now();
    out.ui.activeTab = out.kids[0].id;
    out.ui.lastTab = out.kids[0].id;
    return out;
  }

  function encodeShare() {
    return 'FD1.r.' + b64urlEncode(JSON.stringify(packState()));
  }
  function decodeShare(code) {
    var parts = String(code || '').trim().split('.');
    if (parts.length !== 3 || parts[0] !== 'FD1') throw new Error('공유 코드 형식이 아니에요');
    if (parts[1] === 'z') throw new Error('압축 공유 코드는 이 기기에서 풀 수 없어요. JSON이나 비압축 코드를 써 주세요');
    if (parts[1] !== 'r') throw new Error('공유 코드 형식이 아니에요');
    var json = b64urlDecode(parts[2]);
    return unpackState(JSON.parse(json));
  }
  function decodeIncoming(text) {
    var s = trimStr(text);
    if (!s) throw new Error('빈 코드예요');
    if (s.charAt(0) === '{') {
      var j = JSON.parse(s);
      if (Object.prototype.toString.call(j.kids) === '[object Array]' && j.kids[0] && j.kids[0].name !== undefined && (j.kids[0].routines || j.kids[0].plan || j.schemaVersion)) return normalizeState(j);
      return unpackState(j);
    }
    var m = /[#&?]s=([^&\s]+)/.exec(s);
    if (m && /https?:\/\//i.test(s)) s = m[1];
    try { s = decodeURIComponent(s); } catch (e28) {}
    return decodeShare(s);
  }
  function applyIncomingState(ns) {
    var dev = state.meta.deviceId;
    ns = normalizeState(ns);
    ns.meta.deviceId = dev;
    ns.meta.updatedAt = Math.max(Date.now(), (parseInt(ns.meta.updatedAt, 10) || 0) + 1);
    ns.running = {};
    ns.ui.nightOverride = state.ui.nightOverride;
    state = ns;
    lastSynthKey = '';
    clearMap(timeupKeys);
    clearMap(pausedAt);
    saveLocal();
    syncSchedulePush();
    renderAll();
    if (settingsUI.open) renderSettingsTab(true);
  }
  function applyIncomingText(text, askFirst) {
    var ns;
    try { ns = decodeIncoming(text); }
    catch (e29) { toast('앗, 코드를 읽지 못했어요 (' + (e29.message || '오류') + ')'); return false; }
    if (askFirst) {
      var rcount = 0;
      for (var i = 0; i < ns.kids.length; i++) rcount += ns.kids[i].routines.length;
      var ok = window.confirm('이 기기의 설정을 붙여넣은 내용으로 바꿀까요?\n(아이 ' + ns.kids.length + '명 · 루틴 ' + rcount + '개)');
      if (!ok) return false;
    }
    applyIncomingState(ns);
    toast('설정을 불러왔어요!');
    return true;
  }
  function copyText(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { ta.setSelectionRange(0, text.length); } catch (e30) {}
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return !!ok;
    } catch (e31) { return false; }
  }
  function downloadJSON() {
    try {
      var blob = new Blob([JSON.stringify(packState(), null, 1)], { type: 'application/json' });
      var a = document.createElement('a');
      var d = new Date();
      a.href = URL.createObjectURL(blob);
      a.download = 'family-dashboard-' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { try { URL.revokeObjectURL(a.href); } catch (e32) {} }, 2000);
      toast('💾 JSON 파일로 저장했어요');
    } catch (e33) {
      var out = id('shareCodeOut');
      if (out) out.value = JSON.stringify(packState());
      toast('파일 저장 대신 아래 칸에 JSON을 준비했어요');
    }
  }

  /* ---------------- 실시간 자동 동기화 (Firebase RTDB REST · rooms/{roomId}/state.json) ----------------
     - 최신판(index.html)과 같은 JSON 페이로드를 XMLHttpRequest 로 주고받아요(ES5 · iOS 9 호환).
         { v: 1, rev: <ms>, by: <deviceId>, data: { state 전체 } }
     - 로컬 변경 → state.meta.updatedAt(=rev) 갱신 → 0.8초 디바운스 후 PUT
     - 6초마다(+ 화면으로 돌아오면 즉시) GET → 원격 rev > 로컬 rev 이고 by !== 내 기기일 때만 반영
     - 방 코드(fd_sync_room_v1)는 이 브라우저 localStorage 에만 저장하고, 없으면 요청 자체를 보내지 않음 */
  var SYNC_BASE = 'https://family-dashboard-af579-default-rtdb.asia-southeast1.firebasedatabase.app';
  var SYNC_ROOM_KEY = 'fd_sync_room_v1';
  var SYNC_POLL_MS = 6000;
  var SYNC_PUSH_MS = 800;
  var sync = { room: '', status: 'off', lastOk: 0, lastError: '', pushTimer: null, pollTimer: null, getting: false, pushing: false, queued: false, pending: null, needInitial: false, lastRemoteRev: 0 };

  function syncLoadRoom() {
    var r = '';
    try { r = localStorage.getItem(SYNC_ROOM_KEY) || ''; } catch (eS1) {}
    return String(r || '').replace(/[^\w-]/g, '');
  }
  function syncSaveRoom(r) {
    try { if (r) localStorage.setItem(SYNC_ROOM_KEY, r); else localStorage.removeItem(SYNC_ROOM_KEY); } catch (eS2) {}
  }
  function syncStateUrl() {
    return SYNC_BASE + '/rooms/' + encodeURIComponent(sync.room) + '/state.json';
  }
  function syncPayloadJSON() {
    var data = JSON.parse(JSON.stringify(state));
    if (data.cloud) { try { delete data.cloud; } catch (eS3) {} }
    return JSON.stringify({ v: 2, rev: state.meta.updatedAt || Date.now(), by: state.meta.deviceId, data: data });
  }
  function syncIsEditing() {
    if (supEdit) return true;
    var ae = document.activeElement;
    if (!ae) return false;
    var tag = String(ae.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    return !!ae.isContentEditable;
  }
  function syncFmtHM(t) {
    var d = new Date(t || Date.now());
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function syncFmtHMS(t) {
    var d = new Date(t || Date.now());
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
    var b = id('syncBadge');
    if (b) {
      /* V1.5.5 (sw v26): 평소 정상 동기화는 상단에서 숨기고, 오프라인·오류일 때만 작게 경고 */
      var showBadge = !!sync.room && (sync.status === 'offline' || sync.status === 'error');
      if (!showBadge) b.hidden = true;
      else {
        b.hidden = false;
        removeClass(b, 'syncing'); removeClass(b, 'offline'); removeClass(b, 'error');
        if (sync.status === 'offline') addClass(b, 'offline');
        else if (sync.status === 'error') addClass(b, 'error');
        var ico = qs('.sb-ico', b), txt = qs('.sb-txt', b);
        if (ico) ico.innerHTML = FD.icon('warn', 13);
        if (txt) txt.textContent = syncBadgeText();
        b.setAttribute('title', syncStatusText());
      }
    }
    var s = id('syncStatus');
    if (s) {
      removeClass(s, 'on'); removeClass(s, 'error'); removeClass(s, 'connecting');
      if (sync.room && sync.status === 'ok') addClass(s, 'on');
      else if (sync.room && (sync.status === 'syncing' || sync.status === 'pending')) addClass(s, 'connecting');
      else if (sync.room && sync.status === 'error') addClass(s, 'error');
      s.textContent = syncStatusText();
    }
    var hasRoom = !!sync.room;
    var btns = qsa('[data-sync-now],[data-sync-copy-link],[data-sync-disconnect]');
    for (var i = 0; i < btns.length; i++) btns[i].disabled = !hasRoom;
  }

  function stateContentKey(s) {
    var kids = [], i, d;
    for (i = 0; i < s.kids.length; i++) {
      var k = s.kids[i];
      kids.push({ id: k.id, name: k.name, call: k.call, age: k.age, avatar: k.avatar, color: k.color, points: k.points, pointsU: k.pointsU, reward: k.reward || {}, growth: k.growth || {}, u: k.u, plan: k.plan, tempItems: k.tempItems, completionsByDate: k.completionsByDate, unchecksByDate: k.unchecksByDate, schedule: k.schedule });
    }
    var mom = [];
    for (i = 0; i < (s.momItems || []).length; i++) { var m = s.momItems[i]; mom.push({ id: m.id, time: m.time, title: m.title, category: m.category, remindBefore: m.remindBefore, repeatDays: m.repeatDays, done: m.done, doneOn: m.doneOn, note: m.note, u: m.u }); }
    return JSON.stringify({ kids: kids, supplies: s.supplies, momItems: mom, family: s.family, settings: s.settings, supChecks: s.supChecks, supUnchecks: s.supUnchecks, tombstones: s.tombstones, notified: s.notified, routineSlots: s.routineSlots || {} });
  }
  /* 원격 데이터를 이 기기 상태와 항목 단위 LWW 병합 — 서로 다른 항목을 고친 경우 양쪽 다 보존 */
  function syncMergeIntoState(remoteData, remoteRev) {
    var localData = JSON.parse(JSON.stringify(state));
    var merged = normalizeState(FD.mergeStates(localData, JSON.parse(JSON.stringify(remoteData))));
    merged.meta.deviceId = state.meta.deviceId;
    merged.meta.updatedAt = Math.max(parseInt(remoteRev, 10) || 0, parseInt(state.meta.updatedAt, 10) || 0) || Date.now();
    merged.running = state.running || {};
    merged.ui.nightOverride = state.ui.nightOverride;
    merged.ui.suppliesCollapsed = state.ui.suppliesCollapsed;
    var keepTab = state.ui.activeTab;
    if (keepTab === 'mom' || keepTab === 'family' || findById(merged.kids, keepTab)) {
      merged.ui.activeTab = keepTab;
      merged.ui.lastTab = state.ui.lastTab || keepTab;
    }
    var changed = stateContentKey(merged) !== stateContentKey(state);
    if (changed) {
      state = merged; lastSynthKey = '';
      clearMap(timeupKeys);
      clearMap(pausedAt);
      saveLocal();
      renderAll();
      if (settingsUI.open) renderSettingsTab(true);
    }
    return changed;
  }
  function syncApplyRemote(remote) {
    if (syncIsEditing()) { sync.pending = remote; sync.status = 'pending'; syncUpdateBadge(); return false; }
    try {
      if (!remote || !remote.data || typeof remote.data !== 'object') return false;
      var changed = syncMergeIntoState(remote.data, remote.rev);
      sync.pending = null;
      sync.status = 'ok'; sync.lastOk = Date.now(); sync.lastError = '';
      syncUpdateBadge();
      try {
        var remoteNorm = normalizeState(JSON.parse(JSON.stringify(remote.data)));
        if (stateContentKey(state) !== stateContentKey(remoteNorm)) syncSchedulePush();
      } catch (e2) {}
      if (changed) toast('☁️ 다른 기기에서 바뀐 내용을 받았어요!');
      return true;
    } catch (eS4) {
      sync.status = 'error'; sync.lastError = '받은 데이터 오류: ' + (eS4.message || eS4);
      syncUpdateBadge();
      return false;
    }
  }
  function syncFlushPending() {
    if (!sync.pending || syncIsEditing()) return;
    var p = sync.pending;
    sync.pending = null;
    syncApplyRemote(p);
  }

  function syncPull(initial) {
    if (!sync.room || sync.getting) return;
    sync.getting = true;
    var xhr;
    try { xhr = new XMLHttpRequest(); } catch (eS5) { sync.getting = false; return; }
    var done = false;
    function syncMaybeAgain() {
      if (sync.needInitial) { sync.needInitial = false; setTimeout(function () { syncPull(true); }, 0); }
    }
    function finishOffline() {
      if (done) return; done = true; sync.getting = false;
      sync.status = 'offline'; syncUpdateBadge();
      syncMaybeAgain();
    }
    try {
      xhr.open('GET', syncStateUrl(), true);
      xhr.timeout = 12000;
      xhr.onreadystatechange = function () {
        if (xhr.readyState !== 4 || done) return;
        done = true; sync.getting = false;
        if (xhr.status === 0) { sync.status = 'offline'; syncUpdateBadge(); syncMaybeAgain(); return; }
        if (xhr.status === 401 || xhr.status === 403) { sync.status = 'error'; sync.lastError = '권한 거부 (' + xhr.status + ') — Firebase 규칙을 확인해 주세요'; syncUpdateBadge(); syncMaybeAgain(); return; }
        if (xhr.status !== 200 && xhr.status !== 404) { sync.status = 'error'; sync.lastError = '불러오기 실패 (' + xhr.status + ')'; syncUpdateBadge(); syncMaybeAgain(); return; }
        var j = null;
        try { j = xhr.responseText ? JSON.parse(xhr.responseText) : null; } catch (eS6) {}
        if (j && typeof j === 'object' && j.data && j.rev) {
          var rrev = parseInt(j.rev, 10) || 0;
          var lrev = parseInt(state.meta.updatedAt, 10) || 0;
          var fromMe = j.by === state.meta.deviceId;
          if (fromMe) {
            sync.lastOk = Date.now();
            if (sync.status !== 'ok' && sync.status !== 'pending') { sync.status = 'ok'; sync.lastError = ''; }
            syncUpdateBadge();
          } else if (initial || rrev !== lrev || sync.lastRemoteRev !== rrev) {
            sync.lastRemoteRev = rrev;
            syncApplyRemote(j);
          } else {
            sync.lastOk = Date.now();
            if (sync.status !== 'ok' && sync.status !== 'pending') { sync.status = 'ok'; sync.lastError = ''; }
            syncUpdateBadge();
          }
        } else if (initial) {
          sync.status = 'syncing'; syncUpdateBadge();
          syncPush();
        } else {
          sync.lastOk = Date.now();
          if (sync.status !== 'ok' && sync.status !== 'pending') { sync.status = 'ok'; sync.lastError = ''; }
          syncUpdateBadge();
        }
        syncMaybeAgain();
      };
      xhr.onerror = finishOffline;
      xhr.ontimeout = finishOffline;
      xhr.send(null);
    } catch (eS7) { finishOffline(); }
  }

  function syncSchedulePush() {
    if (!sync.room) return;
    if (sync.pushTimer) clearTimeout(sync.pushTimer);
    sync.pushTimer = setTimeout(function () { sync.pushTimer = null; syncPush(); }, SYNC_PUSH_MS);
  }
  function syncXhr(method, url, body, cb) {
    var xhr;
    try { xhr = new XMLHttpRequest(); } catch (eSX0) { cb(0, ''); return; }
    try {
      xhr.open(method, url, true);
      if (body !== null) xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.timeout = 12000;
      var fin = false;
      /* iOS 9.3.2 JavaScriptCore(strict)는 블록(try) 안 function 선언을 SyntaxError로 거부하므로 함수식으로 선언 */
      var end = function (st, txt) { if (fin) return; fin = true; cb(st, txt || ''); };
      xhr.onreadystatechange = function () { if (xhr.readyState !== 4) return; end(xhr.status, xhr.responseText || ''); };
      xhr.onerror = function () { end(0, ''); };
      xhr.ontimeout = function () { end(0, ''); };
      xhr.send(body);
    } catch (eSX1) { cb(0, ''); }
  }
  function syncPush() {
    if (!sync.room) return;
    if (sync.pushTimer) { clearTimeout(sync.pushTimer); sync.pushTimer = null; }
    if (sync.pushing) { sync.queued = true; return; }
    sync.pushing = true;
    sync.status = 'syncing'; syncUpdateBadge();
    var finished = false;
    function finish(kind, errMsg) {
      if (finished) return; finished = true;
      if (kind === 'ok') { sync.lastOk = Date.now(); sync.lastError = ''; sync.status = 'ok'; }
      else if (kind === 'offline') { sync.status = 'offline'; }
      else { sync.status = 'error'; sync.lastError = errMsg || sync.lastError || '저장 실패'; }
      sync.pushing = false;
      syncUpdateBadge();
      if (sync.queued) { sync.queued = false; syncPush(); return; }
      syncFlushPending();
    }
    function doPut(retried) {
      syncXhr('PUT', syncStateUrl(), syncPayloadJSON(), function (st) {
        if (st >= 200 && st < 300) { finish('ok'); return; }
        if (st === 0) { finish('offline'); return; }
        if (st === 412 && !retried) {
          syncXhr('GET', syncStateUrl(), null, function (st2, txt2) {
            var j = null; try { j = txt2 ? JSON.parse(txt2) : null; } catch (eSX2) {}
            if (j && j.data) syncMergeIntoState(j.data, j.rev);
            doPut(true);
          });
          return;
        }
        var msg = (st === 401 || st === 403) ? ('권한 거부 (' + st + ') — Firebase 규칙을 확인해 주세요') : ('저장 실패 (' + st + ')');
        finish('err', msg);
      });
    }
    if (!syncIsEditing()) {
      // 낙관적 체크: 올리기 직전 원격을 읽어 다른 기기의 최신 변경과 항목 단위로 합칩니다
      syncXhr('GET', syncStateUrl(), null, function (st, txt) {
        if (st >= 200 && st < 300) {
          var j = null; try { j = txt ? JSON.parse(txt) : null; } catch (eSX3) {}
          if (j && j.data && j.by !== state.meta.deviceId) syncMergeIntoState(j.data, j.rev);
        }
        doPut(false);
      });
    } else doPut(false);
  }

  function syncStartPolling() {
    if (sync.pollTimer) clearInterval(sync.pollTimer);
    sync.pollTimer = setInterval(function () {
      if (document.visibilityState === 'hidden') return;
      syncPull(false);
    }, SYNC_POLL_MS);
  }
  function syncConnectRoom(room) {
    room = trimStr(room).replace(/[^\w-]/g, '');
    if (room.length < 16) { toast('방 코드는 16자 이상이어야 해요'); return false; }
    var changed = room !== sync.room;
    sync.room = room; syncSaveRoom(room);
    sync.pending = null; sync.lastError = '';
    sync.status = 'syncing';
    syncUpdateBadge();
    syncStartPolling();
    if (changed || !sync.lastOk) { if (sync.getting) sync.needInitial = true; else syncPull(true); }
    if (settingsUI.open && settingsUI.tab === 'sync') renderSettingsTab(true);
    return true;
  }
  function syncDisconnect() {
    sync.room = ''; syncSaveRoom('');
    if (sync.pushTimer) { clearTimeout(sync.pushTimer); sync.pushTimer = null; }
    if (sync.pollTimer) { clearInterval(sync.pollTimer); sync.pollTimer = null; }
    sync.status = 'off'; sync.pending = null; sync.lastError = ''; sync.lastRemoteRev = 0;
    syncUpdateBadge();
    if (settingsUI.open) renderSettingsTab(true);
    toast('☁️ 실시간 동기화 연결을 해제했어요 (이 기기 데이터는 그대로)');
  }
  function syncNow() {
    if (!sync.room) { toast('먼저 방 코드를 넣고 연결해 주세요'); return; }
    toast('☁️ 지금 동기화하는 중…');
    syncPull(false);
    setTimeout(function () { syncPush(); }, 900);
  }
  function syncCopyLink() {
    if (!sync.room) return;
    var link = location.href.split('#')[0] + '#room=' + sync.room;
    var ok = copyText(link);
    toast(ok ? '🔗 이 기기의 연결 링크를 복사했어요!' : '연결 링크: ' + link);
  }
  function syncAdoptHashRoom() {
    var m = /[#&]room=([A-Za-z0-9_-]{16,})/.exec(location.hash || '');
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
  var pendingHashCode = '';
  function clearHash() {
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e34) { location.hash = ''; }
  }
  function checkHashImport() {
    var m = /[#&]s=([^&\s]+)/.exec(location.hash || '');
    if (!m) return;
    pendingHashCode = m[1];
    var sheet = id('importSheet'), pv = id('importPreview');
    if (sheet) sheet.hidden = false;
    if (pv) pv.textContent = '코드를 읽고 있어요…';
    try {
      var ns = decodeIncoming(pendingHashCode);
      var names = [], rcount = 0;
      for (var i = 0; i < ns.kids.length; i++) { names.push(ns.kids[i].name); rcount += ns.kids[i].routines.length; }
      if (pv) pv.textContent = '아이 ' + names.join(' · ') + ' / 루틴 ' + rcount + '개가 들어 있어요. 지금 이 기기 설정은 이 내용으로 바뀌어요.';
    } catch (e35) {
      if (pv) pv.textContent = '앗, 이 링크의 코드를 읽지 못했어요. (' + (e35.message || '형식 오류') + ')';
      var ap = id('importApply');
      if (ap) ap.disabled = true;
    }
  }

  /* V1.5.9 (sw v30): 상단 헤더 '2026년 12월' 옆 모드 배지 1곳 — 오늘의 실제 모드(평일/주말/휴일/방학 · 공휴일·방학 자동 규칙 반영) */
  function paintHeaderMode(tk) {
    var hmb = id('headerModeBadge'); if (!hmb) return;
    var mi = FD.resolveMode(tk, state.settings.scheduleMode, state.family);
    if (hmb.textContent !== mi.label) hmb.textContent = mi.label;
    var cls = 'mode-badge hd-mode' + (mi.autoWhy === 'holiday' ? ' b-hol' : (mi.autoWhy === 'vacation' ? ' b-vac' : ''));
    if (hmb.className !== cls) hmb.className = cls;
    var tip = '오늘의 일정 모드' + (mi.autoWhy === 'holiday' ? ' · ' + (mi.holidayLabel || '공휴일') : (mi.autoWhy === 'vacation' ? ' · ' + (mi.vacationLabel || '방학') + ' 기간' : ''));
    if (hmb.title !== tip) hmb.title = tip;
  }

  /* ---------------- tick ---------------- */
  function tick(force) {
    var now = new Date();
    var tk = todayKey(now);
    var rerender = !!force;
    if (tk !== lastDayKey) {
      lastDayKey = tk;
      clearMap(timeupKeys);
      if (syncMomDoneDay(tk)) { saveLocal(); syncSchedulePush(); }
      closeDialDetail();
      rerender = true;
      renderFamilyBar();
    }
    // 자정 날짜 변경 · 모드 변경 시 해당 요일 루틴을 자동 적용하고 동그리 시계를 다시 그려요
    if (ensureDayMode(now, false)) rerender = true;
    var minKey = tk + ' ' + now.getHours() + ':' + now.getMinutes();
    if (minKey !== lastMinKey) { lastMinKey = minKey; rerender = true; }
    if (rerender) {
      renderBoard();
      renderWeekBar();
      renderFamilyPanel();
      renderMomPanel();
      renderFamilyBar();
      var spEl = id('suppliesPanel');
      if (spEl && !supEdit) {
        var autoKey = supAutoTarget(now).dateKey;
        var miNowSp = FD.resolveMode(tk, state.settings.scheduleMode, state.family);
        if (attr(spEl, 'data-daykey') !== tk || attr(spEl, 'data-schedule-mode') !== state.settings.scheduleMode || attr(spEl, 'data-mode-label') !== miNowSp.label || attr(spEl, 'data-autoday') !== autoKey) renderSupplies();
      }
    }

    /* V1.6 (sw v23): 헤더 왼쪽 = 날짜 3칸(어제·오늘·내일) | 날씨 | 오전/오후 + 박스형 시계 */
    /* V1.5.14 (sw v35): 상단 헤더 시계 초는 콜론 없이 두 자리(10:52 09) · 야간 수면 시계는 기존 ':SS' 유지 */
    var secTxt = pad2(now.getSeconds());
    var sc = ':' + secTxt;
    var h12 = (now.getHours() % 12) || 12;
    var mmTxt = pad2(now.getMinutes());
    var eh = id('clockH'), em = id('clockM'), esec = id('clockSec'), edt = id('clockDate'), eper = id('clockPeriod');
    if (eh && eh.textContent !== String(h12)) eh.textContent = String(h12);
    if (em && em.textContent !== mmTxt) em.textContent = mmTxt;
    if (esec && esec.textContent !== secTxt) esec.textContent = secTxt;
    /* 오전(위)·오후(아래) 세로 스택 — 지금 해당하는 쪽만 알약 강조 */
    var isPm = now.getHours() >= 12;
    var eam = id('clockAm'), epm = id('clockPm');
    if (eam && epm && hasClass(eam, 'on') === isPm) {
      toggleClass(eam, 'on', !isPm);
      toggleClass(epm, 'on', isPm);
    }
    if (eper) {
      var pLabel = isPm ? '오후' : '오전';
      if (eper.getAttribute('aria-label') !== pLabel) eper.setAttribute('aria-label', pLabel);
    }
    var dstr = fmtDate(now);
    var strip = id('dateStrip');
    if (strip && strip.getAttribute('aria-label') !== dstr) strip.setAttribute('aria-label', dstr);
    var mstr = now.getFullYear() + '년 ' + (now.getMonth() + 1) + '월 ' + now.getDate() + '일';
    if (edt && edt.textContent !== mstr) edt.textContent = mstr;
    var WD = ['일', '월', '화', '수', '목', '금', '토'];
    /* V1.5.13 (sw v34): 윗줄 [목 | 평일] 배지의 요일 · 아랫줄은 어제(24일) | 오늘(25일) | 내일(26일) — 세 칸 모두 날짜 */
    var ewd = id('headerWeekday');
    if (ewd && ewd.textContent !== WD[now.getDay()]) ewd.textContent = WD[now.getDay()];
    paintHeaderMode(tk);
    var mcLab = function (off) { var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + off); return '(' + d.getDate() + '일)'; };
    var eyd = id('clockYest'), etd = id('clockToday'), etm = id('clockTom');
    var yLab = mcLab(-1), tdLab = mcLab(0), tmlab = mcLab(1);
    if (eyd && eyd.textContent !== yLab) eyd.textContent = yLab;
    if (etd && etd.textContent !== tdLab) etd.textContent = tdLab;
    if (etm && etm.textContent !== tmlab) etm.textContent = tmlab;
    /* 야간 수면 시계는 기존처럼 24시간제 */
    var nh24 = pad2(now.getHours()) + ':' + pad2(now.getMinutes());
    var nhm = id('nightHM'), nsc = id('nightSec'), ndt = id('nightDate');
    if (nhm && nhm.textContent !== nh24) nhm.textContent = nh24;
    if (nsc && nsc.textContent !== sc) nsc.textContent = sc;
    var nds = fmtDateShort(now);
    if (ndt && ndt.textContent !== nds) ndt.textContent = nds;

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
      var back = (state.ui.lastTab && kidById(state.ui.lastTab)) ? state.ui.lastTab : (state.kids[0] ? state.kids[0].id : 'k1');
      state.ui.activeTab = back;
    }
    saveLocal();
    renderTabs();
    renderBoard();
    renderSupplies();
    renderFamilyBar();
    renderFamilyPanel();
    renderMomPanel();
    updateDynamic(new Date());
  }

  function updateSoundBtn() {
    var b = id('btnSound');
    if (!b) return;
    var on = !!state.settings.sound;
    b.innerHTML = '<span class="tb-ico">' + FD.icon(on ? 'soundOn' : 'soundOff', 15) + '</span><span class="tb-txt">' + (on ? '소리' : '꺼짐') + '</span>';
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.setAttribute('aria-label', on ? '소리 끄기' : '소리 켜기');
    b.title = on ? '소리 끄기' : '소리 켜기';
    toggleClass(b, 'off', !on);
  }

  /* ---------------- events ---------------- */
  function onFirstTouch() {
    unlockMediaOnce();
  }

  function bindEvents() {
    bindRewardShop();
    bindGrowth();
    // 날씨를 밸꾹 누르면 즉시 다시 불러오기 (실패 안내 상태에서도 재시도)
    var wbox = id('weatherBox');
    if (wbox) {
      wbox.style.cursor = 'pointer';
      wbox.title = '날씨 다시 불러오기';
      wbox.addEventListener('click', function () {
        if (wLoading) return;
        if (weather && weather.ok !== false && weather.fetchedAt && (Date.now() - weather.fetchedAt < 60 * 1000)) return;
        loadWeatherNow();
      });
    }
    id('btnNight').addEventListener('click', function () {
      if (isNightNow()) { state.ui.nightOverride = 'off'; nightPeekUntil = 0; }
      else { state.ui.nightOverride = 'on'; }
      saveLocal();
      updateNight(new Date());
      if (settingsUI.open && settingsUI.tab === 'display') renderSettingsTab(true);
    });
    id('btnSettings').addEventListener('click', function () { openSettings('kids'); });
    /* V1.5 헤더 2×3 버튼: 아이 모드 · 엄마 모드 · 화면구성 팝오버 */
    var bKids = id('btnKidsMode');
    if (bKids) bKids.addEventListener('click', function () { setLayoutPop(false); setEditMode('kids'); });
    var bMom = id('btnMomMode');
    if (bMom) bMom.addEventListener('click', function () { setLayoutPop(false); setEditMode('mom'); });
    var bLay = id('btnLayout');
    if (bLay) bLay.addEventListener('click', function (e) {
      if (e.stopPropagation) e.stopPropagation();
      var pop = id('layoutPop');
      setLayoutPop(pop ? pop.hidden : true);
    });
    var lp = id('layoutPop');
    if (lp) lp.addEventListener('click', function (e) {
      if (e.stopPropagation) e.stopPropagation();
      var b = closestEl(e.target, 'button[data-lay]');
      if (!b) return;
      toggleLayoutSection(attr(b, 'data-lay'));
    });
    document.addEventListener('click', function (e) {
      var pop = id('layoutPop');
      if (!pop || pop.hidden) return;
      if (closestEl(e.target, '#layoutPop') || closestEl(e.target, '#btnLayout')) return;
      setLayoutPop(false);
    });
    /* V1.5.4 (sw v25): 📅 가족 월간 캘린더 — 상단 달력 아이콘(가족 전체) · 엄마 체크리스트 달력 아이콘(엄마만) · 필터 칩 · 월 이동 · 날짜 선택 · 이날 엄마 일정 추가 */
    var fcalOpenBtn = id('openFamilyCalBtn');
    if (fcalOpenBtn) fcalOpenBtn.addEventListener('click', function () { openFamilyCalendar('all'); });
    var fcalModal = id('familyCalendarModal');
    if (fcalModal) fcalModal.addEventListener('click', function (e) {
      if (e.target === fcalModal || (e.target && e.target.id === 'fcalClose')) { closeFamilyCalendar(); return; }
      var fb0 = closestEl(e.target, 'button');
      if (!fb0) return;
      if (fb0.id === 'fcalPrev') { fcalShiftMonth(-1); return; }
      if (fb0.id === 'fcalNext') { fcalShiftMonth(1); return; }
      if (fb0.id === 'fcalToday') { fcalGoToday(); return; }
      var cat0 = attr(fb0, 'data-fcal-cat');
      if (cat0) { fcalFilter[cat0] = !fcalFilter[cat0]; renderFamilyCalendar(); return; }
      var date0 = attr(fb0, 'data-fcal-date');
      if (date0) { fcalPickDate(date0); return; }
      var add0 = attr(fb0, 'data-fcal-add');
      if (add0) { openMomEdit(null, add0); return; }
      var kmAdd0 = attr(fb0, 'data-km-add');
      if (kmAdd0) { openKidMissionModal(kmAdd0, fcalSel || todayKey()); return; }
      var kmEdit0 = attr(fb0, 'data-km-edit');
      if (kmEdit0) { var kmp = kmEdit0.split('|'); openKidMissionModal(kmp[0], fcalSel || todayKey(), kmp[1]); return; }
      var kmDel0 = attr(fb0, 'data-km-del');
      if (kmDel0) { var kmd = kmDel0.split('|'); var kkd = kidById(kmd[0]); var kff = findKidMission(kkd, kmd[1]); if (kff) deleteKidMission(kkd, kff); return; }
    });
    /* V1.6 (sw v24): 주간 일정 7칸 바 — 아이 모드 읽기 전용(탭 무시) · 엄마 모드 탭 → 편집 모달 */
    var wbar = id('weekBar');
    if (wbar) wbar.addEventListener('click', function (e) {
      if (!isMomMode()) return;
      var c = closestEl(e.target, '[data-wb-day]');
      if (!c) return;
      openWeekModal();
    });
    var weekM = id('weekModal');
    if (weekM) {
      weekM.addEventListener('click', function (e) {
        if (e.target === weekM || (e.target && e.target.id === 'weekClose')) { closeWeekModal(); return; }
        var b = closestEl(e.target, 'button');
        if (!b) return;
        if (hasAttr(b, 'data-wk-cancel')) { closeWeekModal(); return; }
        if (hasAttr(b, 'data-wk-clear')) {
          var wis = qsa('#weekBody [data-wk-day]');
          for (var wi = 0; wi < wis.length; wi++) wis[wi].value = '';
          if (wis.length) { try { wis[0].focus(); } catch (eW2) {} }
          return;
        }
        if (hasAttr(b, 'data-wk-save')) { saveWeekModal(); return; }
      });
      weekM.addEventListener('keydown', function (e) {
        if ((e.key === 'Enter' || e.keyCode === 13) && e.target && hasAttr(e.target, 'data-wk-day')) {
          if (e.preventDefault) e.preventDefault();
          saveWeekModal();
        }
      });
    }
    /* 메모·편지·응원한줄 배너 → 입력 모달 */
    var cbar = id('calloutBar');
    if (cbar) cbar.addEventListener('click', function () { openCheerModal(); });
    var cheerM = id('cheerModal');
    if (cheerM) cheerM.addEventListener('click', function (e) {
      if (e.target === cheerM || (e.target && e.target.id === 'cheerClose')) { closeCheerModal(); return; }
      var b = closestEl(e.target, 'button');
      if (!b) return;
      if (hasAttr(b, 'data-cheer-cancel')) { closeCheerModal(); return; }
      if (hasAttr(b, 'data-cheer-clear')) { var ta = id('cheerInput'); if (ta) { ta.value = ''; ta.focus(); } return; }
      if (hasAttr(b, 'data-cheer-save')) { var ta2 = id('cheerInput'); saveCheer(ta2 ? ta2.value : ''); return; }
    });
    /* 아빠 일정: 왼쪽 [편집] → 편집 모달 (추가·칩·삭제·저장) */
    var dadP = id('dadPanel');
    if (dadP) dadP.addEventListener('click', function (e) {
      /* V1.5.8 (sw v29): 아빠 헤더 달력 아이콘 → [아빠]만 체크된 월간 캘린더 · 전체 보기 → 아빠 일정 전체 보기 모달 */
      var dcal = closestEl(e.target, '[data-dad-cal]');
      if (dcal) { openFamilyCalendar('dad'); return; }
      var dall = closestEl(e.target, '[data-dt-all]');
      if (dall) { openDadChecklistModal(); return; }
      var ob = closestEl(e.target, '[data-dad-open]');
      if (ob) openDadModal();
    });
    var dadListM = id('dadChecklistModal');
    if (dadListM) dadListM.addEventListener('click', function (e) {
      if (e.target === dadListM || (e.target && e.target.id === 'dadListClose')) { closeDadChecklistModal(); return; }
      var db = closestEl(e.target, '[data-dad-open]');
      if (db) { closeDadChecklistModal(); openDadModal(); return; }
    });
    var dadM = id('dadModal');
    if (dadM) {
      dadM.addEventListener('click', function (e) {
        if (e.target === dadM || (e.target && e.target.id === 'dadClose')) { closeDadModal(); return; }
        var b = closestEl(e.target, 'button');
        if (!b) return;
        if (hasAttr(b, 'data-dad-cancel')) { closeDadModal(); return; }
        if (hasAttr(b, 'data-dad-save')) { saveDadModal(); return; }
        if (hasAttr(b, 'data-dad-clear')) { dadDraft = []; renderDadModal(); return; }
        if (hasAttr(b, 'data-dad-item-add')) { var dinp = id('dadInput'); if (dinp && dadDraftAdd(dinp.value)) { dinp.value = ''; } return; }
        if (hasAttr(b, 'data-dad-preset')) { dadDraftAdd(attr(b, 'data-dad-preset')); return; }
        if (hasAttr(b, 'data-dad-del')) {
          var did = attr(b, 'data-dad-del');
          for (var di = 0; dadDraft && di < dadDraft.length; di++) { if (dadDraft[di].id === did) { dadDraft.splice(di, 1); break; } }
          renderDadModal();
          return;
        }
      });
      dadM.addEventListener('keydown', function (e) {
        if ((e.key === 'Enter' || e.keyCode === 13) && e.target && e.target.id === 'dadInput') {
          if (e.preventDefault) e.preventDefault();
          var dinp2 = id('dadInput');
          if (dinp2 && dadDraftAdd(dinp2.value)) { dinp2.value = ''; try { dinp2.focus(); } catch (eD1) {} }
        }
      });
    }
    /* AR · 1프로연산 개수 입력 모달 */
    var learnM = id('learnModal');
    if (learnM) {
      learnM.addEventListener('click', function (e) {
        if (e.target === learnM || (e.target && e.target.id === 'learnClose')) { closeLearnModal(); return; }
        var b = closestEl(e.target, 'button');
        if (!b) return;
        if (hasAttr(b, 'data-learn-cancel')) { closeLearnModal(); return; }
        if (hasAttr(b, 'data-learn-save')) { saveLearnModal(); return; }
        if (hasAttr(b, 'data-learn-quick')) { var i2 = id('learnNum'); if (i2) i2.value = attr(b, 'data-learn-quick'); refreshLearnPreview(); if (i2) { try { i2.focus(); } catch (eL4) {} } return; }
        if (hasAttr(b, 'data-tg-val')) { learnUI.on = attr(b, 'data-tg-val') === '1'; if (!learnUI.on) learnUI.min = 0; renderToggleModal(); return; }
        if (hasAttr(b, 'data-tg-add')) { learnUI.min = Math.max(0, Math.min(999, (parseInt(learnUI.min, 10) || 0) + (parseInt(attr(b, 'data-tg-add'), 10) || 0))); learnUI.on = true; renderToggleModal(); return; }
        if (hasAttr(b, 'data-tg-reset')) { learnUI.min = 0; renderToggleModal(); return; }
      });
      learnM.addEventListener('input', function (e) { if (e.target && e.target.id === 'learnNum') refreshLearnPreview(); if (e.target && e.target.id === 'toggleMin') refreshToggleMin(); });
      learnM.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.keyCode === 13) && e.target && (e.target.id === 'learnNum' || e.target.id === 'toggleMin')) { if (e.preventDefault) e.preventDefault(); saveLearnModal(); } });
    }
    /* V1.5.10 (sw v31) · 미션 상세 팝업 (시간·제목 영역 탭 → 전체 제목·메모·상태 + 시작/완료/닫기) */
    var missionM = id('missionModal');
    if (missionM) {
      missionM.addEventListener('click', function (e) {
        if (e.target === missionM || (e.target && e.target.id === 'missionModalClose')) { closeMissionModal(); return; }
        var bM = closestEl(e.target, 'button');
        if (!bM) return;
        if (hasAttr(bM, 'data-mission-close')) { closeMissionModal(); return; }
        var ctxM = missionModalCtx; if (!ctxM) return;
        /* v31: 시작/완료/되돌리기는 기존 로직 실행 후 팝업을 닫아 보드에 결과를 보여 준다 (토스트가 팝업을 가리지 않게) */
        if (hasAttr(bM, 'data-mission-start')) { closeMissionModal(); toggleStart(ctxM.kidId, ctxM.rid); return; }
        if (hasAttr(bM, 'data-mission-done')) { closeMissionModal(); toggleDone(ctxM.kidId, ctxM.rid, null); return; }
        if (hasAttr(bM, 'data-mission-undo')) { closeMissionModal(); undoMissionByRid(ctxM.kidId, ctxM.rid); return; }
      });
    }
    id('btnSound').addEventListener('click', function () {
      state.settings.sound = !state.settings.sound;
      saveLocal();
      updateSoundBtn();
      if (state.settings.sound) {
        unlockMediaOnce();
        chime('start');
        /* 확인용 인사 음성 클립(레츠고!)도 바로 재생 — 소리 테스트 */
        try { playClip('start_letsgo'); } catch (eSW) {}
        toast('🔊 소리 켜짐 · ' + audioDiagText());
      } else {
        toast('🔇 소리 꺼짐');
      }
      if (settingsUI.open && settingsUI.tab === 'display') renderSettingsTab(true);
    });

    /* V1.6 (sw v23): [↻ 새로고침] (아이 모드 6번째 칸) — localStorage·#room 데이터는 그대로 두고 페이지를 새로고침 */
    var bReload = id('btnReload');
    if (bReload) bReload.addEventListener('click', function () {
      bReload.disabled = true;
      try { location.reload(true); } catch (eRL) { try { location.reload(); } catch (eRL2) {} }
    });

    id('nightOverlay').addEventListener('click', function () {
      nightPeekUntil = Date.now() + 30000;
      updateNight(new Date());
    });

    var kidTabsEl = id('kidTabs');
    if (kidTabsEl) kidTabsEl.addEventListener('click', function (e) {
      var b = closestEl(e.target, 'button[data-tab]');
      if (!b) return;
      var tab = attr(b, 'data-tab');
      if (state.ui.activeTab !== 'mom' && state.ui.activeTab !== 'family') state.ui.lastTab = state.ui.activeTab;
      state.ui.activeTab = tab;
      if (tab !== 'family' && tab !== 'mom') { viewMode = tab; saveViewMode(); }   /* 세로 탭 = 그 아이만 크게 */
      saveLocal();
      renderTabs();
      renderBoard();
      renderFamilyPanel();
      renderMomPanel();
      renderFamilyBar();
      updateDynamic(new Date());
    });

    /* 보기 토글 [둘 다 | 첫째 | 둘째 | 엄마 | 가족] — 가로=보기 · 세로=통합 탭 · 기기별 저장 */
    var vbar = id('viewBar');
    if (vbar) vbar.addEventListener('click', function (e) {
      var b = closestEl(e.target, 'button[data-view]');
      if (!b) return;
      var v = attr(b, 'data-view');
      if (v === 'family') { setFamilyTab(); return; }
      if (v === 'mom') { setMode('mom'); return; }
      setViewMode(v);
    });

    /* 토스트의 ↩ 취소 버튼 */
    var toastEl = id('toast');
    if (toastEl) toastEl.addEventListener('click', function (e) {
      if (!closestEl(e.target, '#toastAct') || !toastActionFn) return;
      var fn = toastActionFn; toastActionFn = null;
      fn();
    });

    var modeBarEl0 = id('modeBar');
    if (modeBarEl0) modeBarEl0.addEventListener('click', function (e) {
      var b = closestEl(e.target, 'button[data-mode]');
      if (!b) return;
      setMode(attr(b, 'data-mode'));
    });

    id('familyBar').addEventListener('click', function (e) {
      var b = closestEl(e.target, '[data-open-mom]');
      if (!b) return;
      setMode('mom');
    });

    var momClick = function (e) {
      var btn = closestEl(e.target, 'button');
      if (!btn) return;
      if (hasAttr(btn, 'data-mom-preview')) { previewMomAlert(); return; }
      if (hasAttr(btn, 'data-mom-add')) { openMomEdit(null); return; }
      var doneId = attr(btn, 'data-mom-done'); if (doneId) { toggleMomDone(doneId); return; }
      var editId = attr(btn, 'data-mom-edit'); if (editId) { openMomEdit(editId); return; }
      var delId = attr(btn, 'data-mom-del'); if (delId) { deleteMomItem(delId); return; }
    };
    id('momPanel').addEventListener('click', momClick);
    var momTodayEl0 = id('momTodayPanel');
    if (momTodayEl0) momTodayEl0.addEventListener('click', function (e) {
      /* V1.5.4 (sw v25): 엄마 체크리스트 옆 달력 아이콘 → [엄마]만 체크된 월간 캘린더 */
      var calB0 = closestEl(e.target, '[data-mom-cal]');
      if (calB0) { openFamilyCalendar('mom'); return; }
      /* V1.6 (sw v24): 전체 보기 → 아이 화면과 섞지 않고 엄마 체크리스트 전체 모달만 연다 */
      var allB = closestEl(e.target, '[data-mt-all]');
      if (allB) { openMomChecklistModal('today'); return; }
      var moreB = closestEl(e.target, '[data-mt-more]');
      if (moreB) { openMomChecklistModal('today'); return; }
      momClick(e);
    });
    var mcModalEl = id('momChecklistModal');
    if (mcModalEl) mcModalEl.addEventListener('click', function (e) {
      if (e.target === mcModalEl || (e.target && e.target.id === 'momListClose')) { closeMomChecklistModal(); return; }
      var fb = closestEl(e.target, '[data-ml-filter]');
      if (fb) { momListFilter = attr(fb, 'data-ml-filter') === 'all' ? 'all' : 'today'; renderMomChecklistModal(); return; }
      var mb = closestEl(e.target, 'button');
      if (!mb) return;
      var doneId = attr(mb, 'data-mom-done'); if (doneId) { toggleMomDone(doneId); return; }
      var editId = attr(mb, 'data-mom-edit'); if (editId) { openMomEdit(editId); return; }
      var delMomId = attr(mb, 'data-mom-del'); if (delMomId) { deleteMomItem(delMomId); return; }
      if (hasAttr(mb, 'data-mom-add')) { openMomEdit(null); return; }
    });

    id('momAlertOk').addEventListener('click', hideMomAlertCard);
    id('momAlertSnooze').addEventListener('click', function () {
      if (momAlertCur) addMomSnooze(momAlertCur.id, MOM_SNOOZE_MIN);
      hideMomAlertCard();
      toast('⏰ 5분 뒤에 다시 알려드릴게요');
    });

    /* V1.5.16 (sw v37): 아이 미션 추가/편집 모달 */
    id('kidMissionClose').addEventListener('click', closeKidMissionModal);
    id('kidMissionModal').addEventListener('click', function (e) { if (e.target && e.target.id === 'kidMissionModal') closeKidMissionModal(); });
    var kmBodyEl = id('kidMissionBody');
    kmBodyEl.addEventListener('click', function (e) {
      var b = closestEl(e.target, 'button');
      if (!b) return;
      var md0 = attr(b, 'data-km-mode'); if (md0) { kmEdit.mode = md0 === 'repeat' ? 'repeat' : 'date'; syncKmUI(); return; }
      var kmd0 = attr(b, 'data-km-day');
      if (kmd0) {
        var cur = FD.normDays(kmEdit.days) || [];
        var has = cur.indexOf(kmd0) >= 0;
        if (has && cur.length <= 1) { toast('최소 하루는 골라 주세요'); return; }
        var next = [];
        for (var ki = 0; ki < cur.length; ki++) { if (!(has && cur[ki] === kmd0)) next.push(cur[ki]); }
        if (!has) next.push(kmd0);
        kmEdit.days = next; syncKmUI(); return;
      }
      var kmq0 = attr(b, 'data-km-quick');
      if (kmq0) {
        if (kmq0 === 'all') kmEdit.days = FD.DAY_KEYS.slice(0);
        else if (kmq0 === 'weekday') kmEdit.days = ['mon', 'tue', 'wed', 'thu', 'fri'];
        else kmEdit.days = ['sat', 'sun'];
        syncKmUI(); return;
      }
      if (hasAttr(b, 'data-km-cancel')) { closeKidMissionModal(); return; }
      if (hasAttr(b, 'data-km-save')) { saveKidMission(); return; }
      if (hasAttr(b, 'data-km-del-edit')) {
        var kk0 = kidById(kmEdit.kidId), ff0 = kk0 ? findKidMission(kk0, kmEdit.id) : null;
        if (ff0 && deleteKidMission(kk0, ff0)) closeKidMissionModal();
        return;
      }
    });
    kmBodyEl.addEventListener('change', function (e) {
      var t = e.target;
      if (t && attr(t, 'data-kmf') === 'date' && t.value) {
        kmEdit.date = String(t.value).slice(0, 10);
        if (!kmEdit.id) { kmEdit.days = [kmWeekdayOf(kmEdit.date)]; syncKmUI(); }
      }
    });
    id('momEditClose').addEventListener('click', closeMomEdit);
    id('momEditModal').addEventListener('click', function (e) { if (e.target && e.target.id === 'momEditModal') closeMomEdit(); });
    var meb = id('momEditBody');
    meb.addEventListener('input', function (e) {
      var desc = id('momEditDesc');
      if (desc) desc.innerHTML = FD.icon('bell', 12) + ' ' + esc(momEditDesc());
      var tg = e.target;
      if (tg && tg.getAttribute && attr(tg, 'data-mf') === 'remindBefore') {
        var v = Math.max(0, Math.min(180, parseInt(tg.value || '0', 10) || 0));
        var qb = qsa('.mom-quick [data-mom-quick]', meb);
        for (var i = 0; i < qb.length; i++) toggleClass(qb[i], 'on', parseInt(attr(qb[i], 'data-mom-quick'), 10) === v);
      }
    });
    meb.addEventListener('change', function () {
      var desc = id('momEditDesc');
      if (desc) desc.innerHTML = FD.icon('bell', 12) + ' ' + esc(momEditDesc());
    });
    meb.addEventListener('click', function (e) {
      var b = closestEl(e.target, 'button');
      if (!b) return;
      var dquick = attr(b, 'data-mom-dquick');
      if (dquick !== null) {
        var dinp = qs('[data-mf="date"]', meb);
        if (dinp) {
          var nowD = new Date();
          if (dquick === 'today') dinp.value = todayKey(nowD);
          else if (dquick === 'tom') dinp.value = todayKey(FD.addDays(nowD, 1));
          else dinp.value = '';
        }
        var dqb = qsa('.mom-date-quick [data-mom-dquick]', meb);
        for (var dqi = 0; dqi < dqb.length; dqi++) toggleClass(dqb[dqi], 'on', dqb[dqi] === b && dquick !== 'clear');
        var ddesc = id('momEditDesc');
        if (ddesc) ddesc.innerHTML = FD.icon('bell', 12) + ' ' + esc(momEditDesc());
        return;
      }
      var quick = attr(b, 'data-mom-quick');
      if (quick !== null) {
        var inp = qs('[data-mf="remindBefore"]', meb);
        if (inp) inp.value = quick;
        var qb = qsa('.mom-quick [data-mom-quick]', meb);
        for (var i = 0; i < qb.length; i++) toggleClass(qb[i], 'on', qb[i] === b);
        var desc = id('momEditDesc');
        if (desc) desc.innerHTML = FD.icon('bell', 12) + ' ' + esc(momEditDesc());
        return;
      }
      var day = attr(b, 'data-mom-day');
      if (day !== null) {
        if (day === 'all') {
          momEdit.days = [0, 1, 2, 3, 4, 5, 6];
        } else {
          var n = parseInt(day, 10);
          var has = momEdit.days.indexOf(n) >= 0;
          if (has && momEdit.days.length <= 1) { toast('최소 하루는 골라 주세요'); return; }
          if (has) {
            var out = [];
            for (var j = 0; j < momEdit.days.length; j++) { if (momEdit.days[j] !== n) out.push(momEdit.days[j]); }
            momEdit.days = out;
          } else {
            momEdit.days = momEdit.days.concat([n]);
            momEdit.days.sort(function (x, y) { return x - y; });
          }
        }
        refreshMomDayChips();
        return;
      }
      if (hasAttr(b, 'data-mom-edit-cancel')) { closeMomEdit(); return; }
      if (hasAttr(b, 'data-mom-edit-save')) { saveMomEdit(); return; }
      if (hasAttr(b, 'data-mom-edit-del')) {
        var mid = momEdit.id;
        closeMomEdit();
        if (mid) deleteMomItem(mid);
        return;
      }
    });

    id('board').addEventListener('click', function (e) {
      var learnBtn = closestEl(e.target, '[data-learn]');
      if (learnBtn) { openLearnModal(attr(learnBtn, 'data-kid'), attr(learnBtn, 'data-learn')); return; }
      var togBtn = closestEl(e.target, '[data-toggle]');
      if (togBtn) { openToggleModal(attr(togBtn, 'data-kid'), attr(togBtn, 'data-toggle')); return; }
      var sl = closestEl(e.target, '.dial-slice');
      if (sl) { var colS = closestEl(sl, '.kidcol'); if (colS) openDialDetail(attr(colS, 'data-kid'), attr(sl, 'data-rid')); return; }
      var bookBtn = closestEl(e.target, '[data-book-add]');
      if (bookBtn) { var colB = closestEl(bookBtn, '.kidcol'); if (colB) addBookReading(attr(colB, 'data-kid'), attr(bookBtn, 'data-book-add'), bookBtn); return; }
      var growBtn = closestEl(e.target, '[data-growth-open]');
      if (growBtn) { openGrowth(attr(growBtn,'data-growth-open')); return; }
      var rewardBtn = closestEl(e.target, '[data-reward-open]');
      if (rewardBtn) { openRewardShop(attr(rewardBtn,'data-reward-open')); return; }
      var editBtn = closestEl(e.target, '[data-edit-kid]');
      if (editBtn) { openSettings('kids', attr(editBtn, 'data-edit-kid')); return; }
      var resetBtn = closestEl(e.target, '[data-reset-missions]');
      if (resetBtn) { resetKidMissions(attr(resetBtn, 'data-reset-missions')); return; }
      var stepBtn = closestEl(e.target, '.rt-act');
      if (stepBtn) {
        /* V1.5.11 (sw v32): 단일 진행 버튼 — 팝업(.rt-head)으로 번지지 않게 분리 (stopPropagation) */
        if (e.stopPropagation) e.stopPropagation();
        var colA = closestEl(stepBtn, '.kidcol'), liA = closestEl(stepBtn, '.rt');
        var actA = attr(stepBtn, 'data-act');
        if (!colA || !liA || !actA) return;
        if (actA === 'done') toggleDone(attr(colA, 'data-kid'), attr(liA, 'data-rid'), stepBtn);
        else if (actA === 'start') toggleStart(attr(colA, 'data-kid'), attr(liA, 'data-rid'));
        return;
      }
      var btn = closestEl(e.target, 'button[data-act]');
      if (btn) {
        /* V1.5.10 (sw v31): 시작/완료 버튼은 기존 동작만 — 미션 상세 팝업으로 번지지 않게 분리 */
        if (e.stopPropagation) e.stopPropagation();
        var col = closestEl(btn, '.kidcol'), li = closestEl(btn, '.rt');
        if (!col || !li) return;
        if (attr(btn, 'data-act') === 'done') toggleDone(attr(col, 'data-kid'), attr(li, 'data-rid'), btn);
        else if (attr(btn, 'data-act') === 'start') toggleStart(attr(col, 'data-kid'), attr(li, 'data-rid'));
        else if (attr(btn, 'data-act') === 'undo') undoMissionByRid(attr(col, 'data-kid'), attr(li, 'data-rid'));
        return;
      }
      /* V1.5.10 (sw v31): 시간·제목 영역(.rt-head) 탭 → 미션 상세 팝업 */
      var rtHead = closestEl(e.target, '.rt-head');
      if (rtHead) {
        if (e.stopPropagation) e.stopPropagation();
        var colH = closestEl(rtHead, '.kidcol'), liH = closestEl(rtHead, '.rt');
        if (colH && liH) openMissionModal(attr(colH, 'data-kid'), attr(liH, 'data-rid'));
      }
    });
    id('board').addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ' && e.keyCode !== 13 && e.keyCode !== 32) return;
      var rtHeadK = closestEl(e.target, '.rt-head');
      if (!rtHeadK) return;
      if (e.preventDefault) e.preventDefault();
      var colK = closestEl(rtHeadK, '.kidcol'), liK = closestEl(rtHeadK, '.rt');
      if (colK && liK) openMissionModal(attr(colK, 'data-kid'), attr(liK, 'data-rid'));
    });

    var dialPopEl = id('dialPop');
    if (dialPopEl) dialPopEl.addEventListener('click', function (e) {
      if (e.target === dialPopEl) { closeDialDetail(); return; }
      var b = closestEl(e.target, 'button');
      if (!b) return;
      if (hasAttr(b, 'data-pop-close')) { closeDialDetail(); return; }
      if (!dialPopCtx) return;
      if (hasAttr(b, 'data-pop-start')) { toggleStart(dialPopCtx.kidId, dialPopCtx.rid); openDialDetail(dialPopCtx.kidId, dialPopCtx.rid); return; }
      if (hasAttr(b, 'data-pop-done')) { toggleDone(dialPopCtx.kidId, dialPopCtx.rid, null); openDialDetail(dialPopCtx.kidId, dialPopCtx.rid); return; }
    });

    id('familyPanel').addEventListener('click', function (e) {
      var b = closestEl(e.target, '[data-open-settings]');
      if (!b) return;
      openSettings(attr(b, 'data-open-settings'));
    });

    var sup = id('suppliesPanel');
    var supModalEl = id('supModal');
    var supPressTimer = null, supPressCell = null, supSuppressClick = 0;
    var supClick = function (e) {
      /* V1.6 (sw v23): 카드에서는 동그라미 없이 글씨(칸) 탭 = 완료 체크 토글 (아이·엄마 모드 공통)
         엄마 모드에서 칸 값 편집은 '길게 누르기' 또는 [7일 표] 모달에서 */
      var chk0 = closestEl(e.target, '[data-sup-chk]');
      if (chk0) { var cellC0 = closestEl(chk0, '.sup-cell'); if (cellC0) { if (e.stopPropagation) e.stopPropagation(); toggleSupCheck(attr(cellC0, 'data-kid'), attr(cellC0, 'data-sid'), attr(cellC0, 'data-day'), attr(cellC0, 'data-date') || ''); } return; }
      var inModal = !!closestEl(e.target, '#supModal');
      var cardCell = (!inModal) ? closestEl(e.target, '.sup-krow .sup-cell') : null;
      if (cardCell && !qs('.sup-input', cardCell)) {
        if (supSuppressClick && Date.now() < supSuppressClick) return;
        var tx = qs('.sup-txt', cardCell);
        var hasVal = (tx && String(tx.textContent || '').replace(/^\s+|\s+$/g, '') !== '') || !!attr(cardCell, 'data-linked');
        if (hasVal) { if (e.stopPropagation) e.stopPropagation(); toggleSupCheck(attr(cardCell, 'data-kid'), attr(cardCell, 'data-sid'), attr(cardCell, 'data-day'), attr(cardCell, 'data-date') || ''); return; }
        if (isMomMode()) { if (e.stopPropagation) e.stopPropagation(); openSupEditor(cardCell, 'cell', attr(cardCell, 'data-kid'), attr(cardCell, 'data-sid'), attr(cardCell, 'data-day')); return; }
        return;
      }
      if (!isMomMode()) return;
      var openBtn = closestEl(e.target, '[data-sup-open-table]');
      if (openBtn) { supModalOpen = true; renderSupplies(); return; }
      var closeBtn = closestEl(e.target, '[data-sup-close-table]');
      if (closeBtn) { supModalOpen = false; renderSupplies(); return; }
      var tog = closestEl(e.target, '[data-sup-toggle]');
      if (tog) { state.ui.suppliesCollapsed = !state.ui.suppliesCollapsed; saveLocal(); renderSupplies(); return; }
      var chk = closestEl(e.target, '[data-sup-chk]');
      if (chk) { var cellC = closestEl(chk, '.sup-cell'); if (cellC) { if (e.stopPropagation) e.stopPropagation(); toggleSupCheck(attr(cellC, 'data-kid'), attr(cellC, 'data-sid'), attr(cellC, 'data-day'), attr(cellC, 'data-date') || ''); } return; }
      var addBtn = closestEl(e.target, '[data-sup-add-kid]');
      if (addBtn) { addSupplyRow(attr(addBtn, 'data-sup-add-kid')); return; }
      var delBtn = closestEl(e.target, '[data-sup-del]');
      if (delBtn) { deleteSupplyRow(attr(delBtn, 'data-kid'), attr(delBtn, 'data-sup-del')); return; }
      var labBtn = closestEl(e.target, '[data-sup-label]');
      if (labBtn) {
        var th = closestEl(labBtn, '.sup-lab');
        if (th && !qs('.sup-input', th)) openSupEditor(th, 'label', attr(th, 'data-kid'), attr(th, 'data-sid'), '');
        return;
      }
      var cell = closestEl(e.target, '.sup-cell');
      if (cell && !qs('.sup-input', cell)) openSupEditor(cell, 'cell', attr(cell, 'data-kid'), attr(cell, 'data-sid'), attr(cell, 'data-day'));
    };
    var supKey = function (e) {
      if (e.key !== 'Enter' && e.key !== ' ' && e.keyCode !== 13 && e.keyCode !== 32) return;
      var cell = closestEl(e.target, '.sup-cell');
      if (!cell || closestEl(e.target, '.sup-input')) return;
      if (e.preventDefault) e.preventDefault();
      var inModalK = !!closestEl(cell, '#supModal');
      var txK = qs('.sup-txt', cell);
      if (!inModalK && ((txK && String(txK.textContent || '').replace(/^\s+|\s+$/g, '') !== '') || attr(cell, 'data-linked'))) { toggleSupCheck(attr(cell, 'data-kid'), attr(cell, 'data-sid'), attr(cell, 'data-day'), attr(cell, 'data-date') || ''); return; }
      if (!inModalK && !isMomMode()) return;
      openSupEditor(cell, 'cell', attr(cell, 'data-kid'), attr(cell, 'data-sid'), attr(cell, 'data-day'));
    };
    sup.addEventListener('click', supClick);
    sup.addEventListener('keydown', supKey);
    /* V1.6 (sw v23): 엄마 모드 — 카드 칸을 길게(0.55초) 누르면 인라인 편집 (짧은 탭은 체크 토글) */
    var supCancelPress = function () { if (supPressTimer) { clearTimeout(supPressTimer); supPressTimer = null; } supPressCell = null; };
    var supStartPress = function (target) {
      if (!isMomMode() || !target) return;
      if (closestEl(target, '#supModal')) return;
      var cell = closestEl(target, '.sup-krow .sup-cell');
      if (!cell || qs('.sup-input', cell)) return;
      supPressCell = cell;
      supPressTimer = setTimeout(function () {
        supPressTimer = null;
        if (supPressCell === cell && isMomMode()) {
          supSuppressClick = Date.now() + 600;
          openSupEditor(cell, 'cell', attr(cell, 'data-kid'), attr(cell, 'data-sid'), attr(cell, 'data-day'));
        }
      }, 550);
    };
    sup.addEventListener('mousedown', function (e) { supStartPress(e.target); });
    sup.addEventListener('mouseup', supCancelPress);
    sup.addEventListener('mouseleave', supCancelPress);
    sup.addEventListener('touchstart', function (e) { supStartPress(e.target); }, false);
    sup.addEventListener('touchend', supCancelPress);
    sup.addEventListener('touchmove', supCancelPress, false);
    sup.addEventListener('touchcancel', supCancelPress);
    if (supModalEl) {
      supModalEl.addEventListener('click', function (e) { if (e.target === supModalEl) { supModalOpen = false; renderSupplies(); return; } supClick(e); });
      supModalEl.addEventListener('keydown', supKey);
    }
    /* 가로↔세로 전환 시 3컬럼/요약 구조 다시 그리기 */
    var onOrient = function () { var wide = supLandscape(); if (wide !== supWideLast) { supWideLast = wide; renderSupplies(); renderMomPanel(); } };
    window.addEventListener('resize', onOrient);
    window.addEventListener('orientationchange', function () { setTimeout(onOrient, 120); });

    id('settingsClose').addEventListener('click', closeSettings);
    id('settingsModal').addEventListener('click', function (e) { if (e.target && e.target.id === 'settingsModal') closeSettings(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' || e.keyCode === 27) {
        if (supModalOpen) { supModalOpen = false; renderSupplies(); return; }
        var wmEsc = id('weekModal'); if (wmEsc && !wmEsc.hidden) { closeWeekModal(); return; }
        var mcmEsc = id('momChecklistModal'); if (mcmEsc && !mcmEsc.hidden) { closeMomChecklistModal(); return; }
        var lm2 = id('learnModal'); if (lm2 && !lm2.hidden) { closeLearnModal(); return; }
        var dm2 = id('dadModal'); if (dm2 && !dm2.hidden) { closeDadModal(); return; }
        var cm2 = id('cheerModal'); if (cm2 && !cm2.hidden) { closeCheerModal(); return; }
        var lpop = id('layoutPop'); if (lpop && !lpop.hidden) { setLayoutPop(false); return; }
        var dpe = id('dialPop'); if (dpe && !dpe.hidden) { closeDialDetail(); return; }
        var mmEsc = id('missionModal'); if (mmEsc && !mmEsc.hidden) { closeMissionModal(); return; }
        if (!id('momEditModal').hidden) { closeMomEdit(); return; }
        var dlmEsc = id('dadChecklistModal'); if (dlmEsc && !dlmEsc.hidden) { closeDadChecklistModal(); return; }
        var fcmEsc = id('familyCalendarModal'); if (fcmEsc && !fcmEsc.hidden) { closeFamilyCalendar(); return; }
        if (!id('settingsModal').hidden) closeSettings();
        if (!id('importSheet').hidden) { id('importSheet').hidden = true; clearHash(); }
      }
    });
    id('settingsTabs').addEventListener('click', function (e) {
      var b = closestEl(e.target, 'button[data-stab]');
      if (!b) return;
      settingsUI.tab = attr(b, 'data-stab');
      renderSettingsTab();
    });

    var body = id('settingsBody');
    body.addEventListener('input', function (e) {
      var t = e.target;
      if (!t || t.type === 'checkbox') return;
      if (attr(t, 'data-temp-date') !== null) { var tv = trimStr(t.value); if (tv.length === 10) settingsUI.tempDate = tv; return; }
      if (handleSettingValue(t)) { saveLocal(); debouncedSoftRefresh(); }
    });
    body.addEventListener('change', function (e) {
      var t = e.target;
      if (!t) return;
      if (t.id === 'importFileInput') {
        var f = t.files && t.files[0];
        if (f) {
          try {
            var reader = new FileReader();
            reader.onload = function () { applyIncomingText(String(reader.result || ''), true); };
            reader.readAsText(f);
          } catch (e36) { toast('파일을 읽지 못했어요'); }
        }
        t.value = '';
        return;
      }
      if (attr(t, 'data-temp-date') !== null) { var tv2 = trimStr(t.value); settingsUI.tempDate = (tv2.length === 10 ? tv2 : todayKey()); renderSettingsTab(true); return; }
      if (attr(t, 'data-dadf') !== null) {
        if (!handleSettingValue(t)) return;
        var dkeep = [], darr2 = state.family.dadSchedule || [], di2;
        for (di2 = 0; di2 < darr2.length; di2++) { if (trimStr(darr2[di2].text || '')) dkeep.push(darr2[di2]); }
        state.family.dadSchedule = dkeep;
        state.family.dadScheduleU = Date.now();
        touch(); renderDadPanel(); renderSettingsTab(true);
        return;
      }
      if (!handleSettingValue(t)) return;
      touch();
      softRefresh();
      var tType = t.type || '';
      var tCls = attr(t, 'class') || '';
      if (t.tagName === 'SELECT' || t.type === 'checkbox' || tType === 'date' || /\bed-date\b/.test(tCls)) renderSettingsTab(true);
    });

    body.addEventListener('click', function (e) {
      var btn = closestEl(e.target, 'button');
      if (!btn) return;
      var kidId = attr(btn, 'data-kid') || settingsUI.kidId;
      if (hasAttr(btn,'data-reward-approve') || hasAttr(btn,'data-reward-reject') || hasAttr(btn,'data-reward-bonus') || hasAttr(btn,'data-reward-add') || hasAttr(btn,'data-reward-remove')) { rewardAdmin(kidById(kidId),hasAttr(btn,'data-reward-approve')?'approve':hasAttr(btn,'data-reward-reject')?'reject':hasAttr(btn,'data-reward-bonus')?'bonus':hasAttr(btn,'data-reward-add')?'add':'remove',attr(btn,'data-reward-remove')); return; }
      var pk = attr(btn, 'data-pin-key');
      if (pk !== null) { handlePinKey(pk); return; }
      if (hasAttr(btn, 'data-pin-help')) { pinUI.help = !pinUI.help; renderSettingsTab(true); return; }
      if (hasAttr(btn, 'data-pin-set')) {
        var pn1 = id('pinNew') ? id('pinNew').value : '', pn2 = id('pinNew2') ? id('pinNew2').value : '';
        if (!/^\d{4}$/.test(pn1)) { toast('PIN은 숫자 4자리로 정해 주세요'); return; }
        if (pn1 !== pn2) { toast('두 번 입력한 PIN이 서로 달라요'); return; }
        savePin(FD.makePinRecord(pn1));
        pinUI.unlocked = true; pinUI.newPin = false;
        renderSettingsTab(true); toast('🔒 PIN 잠금을 설정했어요');
        return;
      }
      if (hasAttr(btn, 'data-pin-remove')) {
        if (!window.confirm('PIN 잠금을 해제할까요?')) return;
        savePin(null); pinUI.newPin = false; renderSettingsTab(true); toast('🔓 PIN 잠금을 해제했어요'); return;
      }
      if (hasAttr(btn, 'data-pin-change')) { pinUI.newPin = true; renderSettingsTab(true); return; }
      if (hasAttr(btn, 'data-pin-change-cancel')) { pinUI.newPin = false; renderSettingsTab(true); return; }
      if (hasAttr(btn, 'data-regen-code')) { lockUI.newRoom = FD.newRoomCode(); renderSettingsTab(true); return; }
      if (hasAttr(btn, 'data-regen-copy')) { var okc = copyText(lockUI.newRoom); toast(okc ? '📋 새 연결 코드를 복사했어요' : '새 코드: ' + lockUI.newRoom); return; }
      if (hasAttr(btn, 'data-regen-connect')) {
        var ncode = lockUI.newRoom; if (!ncode) return;
        if (!window.confirm('이 기기를 새 연결 코드로 연결할까요? 폰·아이패드도 새 코드로 다시 연결해야 해요.')) return;
        lockUI.newRoom = '';
        var okcc = syncConnectRoom(ncode);
        if (okcc) { toast('🔑 새 연결 코드로 연결했어요! 다른 기기도 새 코드로 연결해 주세요'); renderSettingsTab(true); }
        return;
      }
      if (hasAttr(btn, 'data-regen-cancel')) { lockUI.newRoom = ''; renderSettingsTab(true); return; }
      var selKid = attr(btn, 'data-sel-kid');
      if (selKid) { settingsUI.kidId = selKid; renderSettingsTab(); return; }
      if (hasAttr(btn, 'data-add-kid')) { addKid(); return; }
      var setColor = attr(btn, 'data-set-color');
      if (setColor) { var k0 = kidById(attr(btn, 'data-kid')); if (k0) { k0.color = setColor; k0.u = Date.now(); touch(); softRefresh(); renderSettingsTab(true); } return; }
      var resetPoints = attr(btn, 'data-reset-points');
      if (resetPoints) { var k1 = kidById(resetPoints); if (k1) { k1.points = 0; k1.pointsU = Date.now(); k1.u = Date.now(); touch(); softRefresh(); renderSettingsTab(true); } return; }
      var actLblReset = attr(btn, 'data-act-label-reset');
      if (actLblReset) { var kAL = kidById(actLblReset); if (kAL) { kAL.actLabels = {}; kAL.actLabelsU = Date.now(); kAL.u = Date.now(); touch(); softRefresh(); renderSettingsTab(true); toast('활동 버튼 이름을 기본값으로 돌렸어요'); } return; }
      var setDay = attr(btn, 'data-set-day');
      if (setDay) { settingsUI.dayKey = setDay; renderSettingsTab(true); return; }
      var rslotSaveKey = attr(btn, 'data-rslot-save');
      if (rslotSaveKey !== null) {
        settingsUI.rSaveKey = settingsUI.rSaveKey === rslotSaveKey ? '' : rslotSaveKey;
        renderSettingsTab(true);
        if (settingsUI.rSaveKey) toast('저장할 번호 [1] [2] [3] 중 하나를 누르세요');
        return;
      }
      var rslotN = attr(btn, 'data-rslot');
      if (rslotN) {
        var rsSec = attr(btn, 'data-rslot-sec') || 'morning';
        var rsDay = attr(btn, 'data-rslot-day') || '';
        var rsKid = attr(btn, 'data-rslot-kid');
        var rsKey = rsKid + '|' + rslotSecKey(rsSec, rsDay);
        var rsNum = parseInt(rslotN, 10) || 1;
        if (settingsUI.rSaveKey === rsKey) { settingsUI.rSaveKey = ''; saveRoutineSlot(rsKid, rsSec, rsDay, rsNum); }
        else applyRoutineSlot(rsKid, rsSec, rsDay, rsNum);
        return;
      }
      var rpQ = attr(btn, 'data-rp-quick');
      var rpD = attr(btn, 'data-rp-day');
      if (rpQ !== null || rpD !== null) {
        var rpK = kidById(attr(btn, 'data-rp-kid'));
        if (!rpK || !rpK.plan) return;
        var rpSec = attr(btn, 'data-rp-sec') || 'day';
        var rpBucket = attr(btn, 'data-rp-bucket') || settingsUI.dayKey;
        var rpList = routineListOf(rpK, rpSec, rpSec === 'day' ? rpBucket : '');
        var rpIt = null, rpi;
        for (rpi = 0; rpi < (rpList || []).length; rpi++) { if (rpList[rpi].id === attr(btn, 'data-rp-id')) rpIt = rpList[rpi]; }
        if (!rpIt) return;
        var rpCur = routineEffectiveDays(rpIt, rpSec, rpSec === 'day' ? rpBucket : '');
        var rpNext;
        if (rpQ !== null) {
          if (rpQ === 'all') rpNext = FD.DAY_KEYS.slice(0);
          else if (rpQ === 'weekday') rpNext = ['mon', 'tue', 'wed', 'thu', 'fri'];
          else rpNext = ['sat', 'sun'];
        } else {
          var rpHas = rpCur.indexOf(rpD) >= 0;
          if (rpHas && rpCur.length <= 1) { toast('최소 하루는 골라 주세요'); return; }
          rpNext = [];
          for (rpi = 0; rpi < rpCur.length; rpi++) { if (!(rpHas && rpCur[rpi] === rpD)) rpNext.push(rpCur[rpi]); }
          if (!rpHas) rpNext.push(rpD);
        }
        FD.setItemDays(rpIt, rpNext);
        if (rpSec === 'day') dedupeDayCopies(rpK, rpIt.id, rpBucket, Date.now());
        rpIt.u = Date.now(); rpK.u = rpIt.u;
        touch(); softRefresh(); renderSettingsTab(true);
        var rpLbl = FD.normDays(rpIt.days) ? FD.daysLabel(rpIt.days) : (rpSec === 'day' ? FD.DAY_KO[rpBucket] : '매일');
        toast('🗓️ ' + rpIt.title + ' · ' + rpLbl);
        return;
      }
      var exClear = attr(btn, 'data-ex-clear');
      if (exClear) {
        var kEx = kidById(attr(btn, 'data-kid')); if (!kEx) return;
        var dkE = attr(btn, 'data-day') || settingsUI.dayKey;
        if (kEx.plan.exceptions[dkE]) kEx.plan.exceptions[dkE][exClear] = { cleared: true, u: Date.now() };
        touch(); softRefresh(); renderSettingsTab(true); toast('이 요일 예외를 지웠어요'); return;
      }
      if (hasAttr(btn, 'data-add-vac')) {
        if (Object.prototype.toString.call(state.family.vacationRanges) !== '[object Array]') state.family.vacationRanges = [];
        var vrsA = state.family.vacationRanges;
        if (vrsA.length >= 10) { toast('방학 기간은 최대 10개까지예요'); return; }
        var n0v = new Date();
        vrsA.push({ id: uid('vr'), start: todayKey(n0v), end: todayKey(FD.addDays(n0v, 14)), label: '방학' });
        state.family.vacationRangesU = Date.now(); state.family.u = Date.now();
        touch(); softRefresh(); renderSettingsTab(true); toast('방학 기간을 추가했어요. 시작일·종료일을 정해 주세요'); return;
      }
      var delVac = attr(btn, 'data-del-vac');
      if (delVac) {
        var vout = [], vrin = state.family.vacationRanges || [], vdi;
        for (vdi = 0; vdi < vrin.length; vdi++) { if (vrin[vdi].id !== delVac) vout.push(vrin[vdi]); }
        state.family.vacationRanges = vout;
        state.family.vacationRangesU = Date.now(); state.family.u = Date.now();
        touch(); softRefresh(); renderSettingsTab(true); toast('방학 기간을 지웠어요'); return;
      }
      if (hasAttr(btn, 'data-add-hol')) {
        if (Object.prototype.toString.call(state.family.holidays) !== '[object Array]') state.family.holidays = [];
        var hhsA = state.family.holidays;
        if (hhsA.length >= 40) { toast('공휴일은 최대 40개까지예요'); return; }
        hhsA.push({ id: uid('hol'), date: todayKey(FD.addDays(new Date(), 1)), label: '공휴일' });
        state.family.holidaysU = Date.now(); state.family.u = Date.now();
        touch(); softRefresh(); renderSettingsTab(true); toast('공휴일 · 휴교일을 추가했어요. 날짜와 이름을 정해 주세요'); return;
      }
      var delHol = attr(btn, 'data-del-hol');
      if (delHol) {
        var hout = [], hhin = state.family.holidays || [], hdi;
        for (hdi = 0; hdi < hhin.length; hdi++) { if (hhin[hdi].id !== delHol) hout.push(hhin[hdi]); }
        state.family.holidays = hout;
        state.family.holidaysU = Date.now(); state.family.u = Date.now();
        touch(); softRefresh(); renderSettingsTab(true); toast('공휴일을 지웠어요'); return;
      }
      var exToggle = attr(btn, 'data-ex-toggle');
      if (exToggle) { toggleExDay(attr(btn, 'data-kid'), exToggle, attr(btn, 'data-exday')); return; }
      var exSetday = attr(btn, 'data-ex-setday');
      if (exSetday) { settingsUI.exDay = exSetday; renderSettingsTab(true); return; }
      var dadDel = attr(btn, 'data-dad-del');
      if (dadDel) {
        var dl = dadList(), dlo = [], ddj;
        for (ddj = 0; ddj < dl.length; ddj++) { if (dl[ddj].id !== dadDel) dlo.push(dl[ddj]); }
        saveDadTab(dlo); toast('아빠 일정을 삭제했어요'); return;
      }
      if (hasAttr(btn, 'data-dad-tab-add')) {
        var dti = id('dadTabInput');
        if (dti && addDadTabText(dti.value)) dti.value = '';
        return;
      }
      var dadPreset = attr(btn, 'data-dad-tab-preset');
      if (dadPreset !== null) { addDadTabText(dadPreset); return; }
      var setModeV = attr(btn, 'data-set-mode');
      if (setModeV !== null) {
        if (FD.MODES.indexOf(setModeV) < 0) return;
        state.settings.scheduleMode = setModeV;
        state.settingsU.scheduleMode = Date.now();
        ensureDayMode(new Date(), true);
        touch(); softRefresh(); renderSettingsTab(true);
        toast('🗓️ ' + (setModeV === 'auto' ? '자동 모드' : FD.MODE_KO[setModeV]) + '로 바꿨어요');
        return;
      }
      if (hasAttr(btn, 'data-add-routine')) {
        var k2 = kidById(kidId); if (!k2) return;
        var secA = attr(btn, 'data-add-routine') || 'day';
        if (secA === 'temp') {
          var dateA = attr(btn, 'data-date') || settingsUI.tempDate || todayKey();
          var ntT = { id: uid('t'), date: dateA, time: '09:00', title: '임시 일정', min: 10, category: '생활', linkedSupplyId: '', u: Date.now() };
          var dupT = false, qi;
          for (qi = 0; qi < (k2.tempItems || []).length; qi++) { if (k2.tempItems[qi].date === dateA && k2.tempItems[qi].time === ntT.time && k2.tempItems[qi].title === ntT.title) dupT = true; }
          if (dupT) { toast('같은 임시 일정이 이미 있어요'); return; }
          if (!k2.tempItems) k2.tempItems = [];
          k2.tempItems.push(ntT);
        } else {
          var dayA = attr(btn, 'data-day') || settingsUI.dayKey, listA;
          if (secA === 'morning' || secA === 'evening' || secA === 'vacation') listA = k2.plan[secA];
          else listA = k2.plan.days[dayA];
          if (!listA) return;
          var ntR = FD.newSourceItem({ id: uid('r'), time: '09:00', title: '새 루틴', min: 10, category: '생활' });
          var dupR = false, qj;
          for (qj = 0; qj < listA.length; qj++) { if (listA[qj].time === ntR.time && listA[qj].title === ntR.title) dupR = true; }
          if (dupR) { toast('같은 시간에 같은 루틴이 이미 있어요 (중복 등록 방지)'); return; }
          listA.push(ntR);
        }
        k2.u = Date.now();
        touch(); softRefresh(); renderSettingsTab(true); return;
      }
      var delRoutine = attr(btn, 'data-del-routine');
      if (delRoutine) {
        var k3 = kidById(attr(btn, 'data-kid')); if (!k3) return;
        var secD = attr(btn, 'data-sec') || '', di2, outR = [];
        if (secD === 'temp') {
          for (di2 = 0; di2 < (k3.tempItems || []).length; di2++) { if (k3.tempItems[di2].id !== delRoutine) outR.push(k3.tempItems[di2]); }
          k3.tempItems = outR;
          state.tombstones['temp:' + delRoutine] = Date.now();
        } else if (secD === 'day') {
          var dkD = attr(btn, 'data-day') || settingsUI.dayKey;
          outR = [];
          for (di2 = 0; di2 < (k3.plan.days[dkD] || []).length; di2++) { if (k3.plan.days[dkD][di2].id !== delRoutine) outR.push(k3.plan.days[dkD][di2]); }
          k3.plan.days[dkD] = outR;
          state.tombstones['routine:day:' + dkD + ':' + delRoutine] = Date.now();
          dedupeDayCopies(k3, delRoutine, dkD, Date.now());
        } else if (secD === 'morning' || secD === 'evening' || secD === 'vacation') {
          outR = [];
          for (di2 = 0; di2 < (k3.plan[secD] || []).length; di2++) { if (k3.plan[secD][di2].id !== delRoutine) outR.push(k3.plan[secD][di2]); }
          k3.plan[secD] = outR;
          state.tombstones['routine:' + secD + ':-:' + delRoutine] = Date.now();
        }
        if (state.running[k3.id] && state.running[k3.id].rid === delRoutine) delete state.running[k3.id];
        k3.u = Date.now();
        touch(); softRefresh(); renderSettingsTab(true); return;
      }
      if (hasAttr(btn, 'data-add-sched')) {
        var k4 = kidById(kidId); if (!k4) return;
        k4.schedule.push({ id: uid('s'), time: '09:00', text: '', u: Date.now() });
        k4.u = Date.now();
        touch(); softRefresh(); renderSettingsTab(true); return;
      }
      var delSched = attr(btn, 'data-del-sched');
      if (delSched) {
        var k5 = kidById(attr(btn, 'data-kid')); if (!k5) return;
        var outS = [];
        for (var j = 0; j < k5.schedule.length; j++) { if (k5.schedule[j].id !== delSched) outS.push(k5.schedule[j]); }
        k5.schedule = outS;
        state.tombstones['sched:' + delSched] = Date.now();
        k5.u = Date.now();
        touch(); softRefresh(); renderSettingsTab(true); return;
      }
      if (hasAttr(btn, 'data-add-srow')) { addSupplyRow(kidId); return; }
      var delSrow = attr(btn, 'data-del-srow');
      if (delSrow) { deleteSupplyRow(attr(btn, 'data-kid'), delSrow); return; }
      if (hasAttr(btn, 'data-add-mom')) {
        state.momItems.push({ id: uid('m'), time: '09:00', title: '새 일정', category: '일정', remindBefore: 10, repeatDays: 'all', done: false, doneOn: null, note: '', u: Date.now() });
        touch(); softRefresh(); renderSettingsTab(true); return;
      }
      var delMom = attr(btn, 'data-del-mom');
      if (delMom) {
        var outM = [];
        for (var m = 0; m < state.momItems.length; m++) { if (state.momItems[m].id !== delMom) outM.push(state.momItems[m]); }
        state.momItems = outM;
        state.tombstones['mom:' + delMom] = Date.now();
        touch(); softRefresh(); renderSettingsTab(true); return;
      }
      var delKid = attr(btn, 'data-del-kid');
      if (delKid) {
        if (state.kids.length <= 1) return;
        var k6 = kidById(delKid); if (!k6) return;
        if (!window.confirm('"' + k6.name + '"을(를) 삭제할까요? 이 아이의 루틴과 포인트가 함께 지워져요.')) return;
        var outK = [];
        for (var q = 0; q < state.kids.length; q++) { if (state.kids[q].id !== delKid) outK.push(state.kids[q]); }
        state.kids = outK;
        state.tombstones['kid:' + delKid] = Date.now();
        delete state.running[delKid];
        if (state.supplies) delete state.supplies[delKid];
        if (state.ui.activeTab === delKid) state.ui.activeTab = state.kids[0].id;
        settingsUI.kidId = state.kids[0].id;
        touch(); renderAll(); renderSettingsTab(); return;
      }
      if (hasAttr(btn, 'data-add-dday')) {
        state.family.ddays.push({ id: uid('d'), emoji: '📌', label: '새 기념일', date: '', u: Date.now() });
        state.family.u = Date.now();
        touch(); softRefresh(); renderSettingsTab(true); return;
      }
      var delDday = attr(btn, 'data-del-dday');
      if (delDday) {
        var outD = [];
        for (var d2 = 0; d2 < state.family.ddays.length; d2++) { if (state.family.ddays[d2].id !== delDday) outD.push(state.family.ddays[d2]); }
        state.family.ddays = outD;
        state.tombstones['dday:' + delDday] = Date.now();
        state.family.u = Date.now();
        touch(); softRefresh(); renderSettingsTab(true); return;
      }
      if (hasAttr(btn, 'data-reset-today')) {
        if (!window.confirm('오늘의 완료 표시를 모두 지울까요? (⭐ 포인트는 그대로 남아요)')) return;
        resetTodayDone();
        renderSettingsTab(true); toast('오늘 완료 표시를 지웠어요'); return;
      }
      if (hasAttr(btn, 'data-reset-all')) {
        if (!window.confirm('모든 내용을 샘플(기본) 데이터로 되돌릴까요? 지금 적은 내용은 사라져요.')) return;
        var dev = state.meta.deviceId;
        state = normalizeState(makeDefaultState());
        state.meta.deviceId = dev;
        state.meta.updatedAt = Date.now();
        clearMap(timeupKeys);
        saveLocal(); syncSchedulePush(); renderAll(); renderSettingsTab(); toast('샘플 데이터로 되돌렸어요'); return;
      }
      if (hasAttr(btn, 'data-share-copy')) {
        var code = encodeShare();
        var out1 = id('shareCodeOut'); if (out1) out1.value = code;
        var ok1 = copyText(code);
        toast(ok1 ? '📋 공유 코드를 복사했어요! 다른 기기 「백업」에 붙여넣어 주세요' : '공유 코드를 만들었어요. 아래 칸의 코드를 복사해 주세요');
        return;
      }
      if (hasAttr(btn, 'data-share-json')) {
        var json = JSON.stringify(packState());
        var out2 = id('shareCodeOut'); if (out2) out2.value = json;
        var ok2 = copyText(json);
        toast(ok2 ? '💾 JSON을 복사했어요!' : 'JSON을 아래 칸에 준비했어요');
        return;
      }
      if (hasAttr(btn, 'data-share-file')) { downloadJSON(); return; }
      if (hasAttr(btn, 'data-import-code')) {
        var inp = id('shareCodeIn');
        applyIncomingText(inp ? inp.value : '', true);
        return;
      }
      if (hasAttr(btn, 'data-import-file')) {
        var f2 = id('importFileInput'); if (f2) f2.click();
        return;
      }
      if (hasAttr(btn, 'data-sync-connect')) {
        var sinp = id('syncRoomInput');
        var sok = syncConnectRoom(sinp ? sinp.value : '');
        if (sok) toast('☁️ 실시간 동기화를 연결했어요!');
        return;
      }
      if (hasAttr(btn, 'data-sync-disconnect')) { syncDisconnect(); return; }
      if (hasAttr(btn, 'data-sync-now')) { syncNow(); return; }
      if (hasAttr(btn, 'data-sync-copy-link')) { syncCopyLink(); return; }
      if (hasAttr(btn, 'data-sound-test')) {
        state.settings.sound = true;
        saveLocal();
        updateSoundBtn();
        unlockMediaOnce();
        chime('start');
        var stPlayed = playClip('start_letsgo');
        toast('🔊 소리 테스트 · ' + audioDiagText() + (stPlayed ? ' · 재생' : ' · 준비 중'));
        if (settingsUI.open && settingsUI.tab === 'display') renderSettingsTab(true);
        return;
      }
      if (hasAttr(btn, 'data-night-toggle')) {
        if (isNightNow()) { state.ui.nightOverride = 'off'; nightPeekUntil = 0; }
        else { state.ui.nightOverride = 'on'; }
        saveLocal(); updateNight(new Date()); renderSettingsTab(true); return;
      }
    });

    body.addEventListener('keydown', function (e) {
      var t = e.target;
      if ((e.key === 'Enter' || e.keyCode === 13) && t && t.id === 'syncRoomInput') {
        if (e.preventDefault) e.preventDefault();
        syncConnectRoom(t.value);
      }
      if ((e.key === 'Enter' || e.keyCode === 13) && t && t.id === 'dadTabInput') {
        if (e.preventDefault) e.preventDefault();
        if (addDadTabText(t.value)) t.value = '';
      }
    });
    document.addEventListener('focusout', function () { setTimeout(syncFlushPending, 60); });
    window.addEventListener('online', function () { if (sync.room) syncPull(false); });

    id('importCancel').addEventListener('click', function () {
      id('importSheet').hidden = true; clearHash(); pendingHashCode = '';
      var ap = id('importApply'); if (ap) ap.disabled = false;
    });
    id('importApply').addEventListener('click', function () {
      var ok = applyIncomingText(pendingHashCode, false);
      id('importSheet').hidden = true; clearHash(); pendingHashCode = '';
      if (ok) toast('설정을 불러왔어요! 이제 이 기기에서 써요');
    });

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') { tick(true); if (sync.room) syncPull(false); }
    });
    document.addEventListener('touchstart', onFirstTouch, true);
    document.addEventListener('touchend', onFirstTouch, true);
    document.addEventListener('mousedown', onFirstTouch, true);
    document.addEventListener('click', onFirstTouch, true);

    window.addEventListener('storage', function (e) {
      if (e.key === STORAGE_KEY && e.newValue) {
        try { state = normalizeState(JSON.parse(e.newValue)); renderAll(); } catch (err) {}
      }
    });
  }

  /* ---------------- init ---------------- */
  /* V1.5.7 (sw v28): 길게 눌러도 복사/정의 메뉴 차단 (입력칸은 예외) */
  function guardNoCallout() {
    var isField = function (t) {
      if (!t || !t.tagName) return false;
      var n = t.tagName;
      return n === 'INPUT' || n === 'TEXTAREA' || n === 'SELECT' || t.isContentEditable === true;
    };
    document.addEventListener('contextmenu', function (e) { if (!isField(e.target) && e.preventDefault) e.preventDefault(); }, false);
    document.addEventListener('selectstart', function (e) { if (!isField(e.target) && e.preventDefault) e.preventDefault(); }, false);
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
    renderWeather();
    renderAll();
    checkHashImport();
    syncInit();
    weatherMaybeRefresh();
    setInterval(function () { tick(); }, 1000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
