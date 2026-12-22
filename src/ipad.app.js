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
  var APP_VERSION = 'iPad 1.0 (iOS 9)';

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
  var CHEER5_LINES = ['허리업!', '힘내!'];
  var SPRINT1_LINES = ['스퍼트!', '허리업!'];
  var DONE_NEXT_LINES = ['클리어!', '굿!', '최고!'];
  var DONE_ALL_LINES = ['퍼펙트!', '올클리어!'];
  var lastCheer5Idx = -1, lastSprint1Idx = -1, lastDoneNextIdx = -1, lastDoneAllIdx = -1, lastEndIdx = -1;

  /* ---------------- constants ---------------- */
  var KID_COLORS = {
    butter: { main: '#F6DA7F', deep: '#8A6A1F' },
    peach: { main: '#F4B79F', deep: '#A6553C' },
    mint: { main: '#A9D6BC', deep: '#3E7A61' },
    lilac: { main: '#C9BCEB', deep: '#6B58A8' }
  };
  var KID_COLOR_KEYS = ['butter', 'peach', 'mint', 'lilac'];
  var AVATARS = ['🐰', '🐻', '🦊', '🐱', '🐼', '🐥', '🦁', '🐨'];
  var SLICE_PALETTE = ['#F6DA7F', '#F3BBA1', '#A9D6BC', '#C9BCEB', '#F4D9A0', '#BFD3E8'];
  var MOM_CATEGORIES = ['등원', '하원', '일정', '살림'];
  var MOM_CAT_COLORS = { '등원': '#F6DA7F', '하원': '#F4B79F', '일정': '#C9BCEB', '살림': '#A9D6BC' };
  var MOM_DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];
  var MOM_DEFAULT_ITEMS = [
    { id: 'm1', time: '08:30', title: '등원 준비', category: '등원', remindBefore: 10, repeatDays: 'all', done: false, doneOn: null, note: '' },
    { id: 'm2', time: '15:30', title: '하원 시간', category: '하원', remindBefore: 30, repeatDays: 'all', done: false, doneOn: null, note: '' },
    { id: 'm3', time: '11:00', title: '오늘의 집안일', category: '살림', remindBefore: 0, repeatDays: 'all', done: false, doneOn: null, note: '' },
    { id: 'm4', time: '17:00', title: '저녁 준비', category: '일정', remindBefore: 0, repeatDays: 'all', done: false, doneOn: null, note: '' }
  ];

  /* ---------------- 🎒 요일별 준비물 ---------------- */
  var SUPPLY_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri'];
  var SUPPLY_DAY_KO = { mon: '월', tue: '화', wed: '수', thu: '목', fri: '금' };
  var SUPPLY_LABELS = ['복장', '준비물', '행사·메모'];
  var SUPPLY_MAX_ROWS = 8;

  function defaultSampleSupplies() {
    return {
      k1: [
        { id: 'k1sp1', label: '복장', mon: '단정복', tue: '', wed: '체육복', thu: '', fri: '자유복' },
        { id: 'k1sp2', label: '준비물', mon: '실내화·물통', tue: '', wed: '줄넘기', thu: '', fri: '도서관 책' },
        { id: 'k1sp3', label: '행사·메모', mon: '', tue: '', wed: '', thu: '방과후 공개수업', fri: '' }
      ],
      k2: [
        { id: 'k2sp1', label: '복장', mon: '활동복', tue: '', wed: '', thu: '여벌옷 확인', fri: '' },
        { id: 'k2sp2', label: '준비물', mon: '낮잠이불', tue: '', wed: '', thu: '', fri: '낮잠이불 챙기기' },
        { id: 'k2sp3', label: '행사·메모', mon: '', tue: '', wed: '', thu: '', fri: '생일파티' }
      ]
    };
  }
  function blankSupplyRows() {
    var out = [];
    for (var i = 0; i < SUPPLY_LABELS.length; i++) out.push({ id: uid('sp'), label: SUPPLY_LABELS[i], mon: '', tue: '', wed: '', thu: '', fri: '' });
    return out;
  }
  function normSupplyRow(r) {
    r = r || {};
    var o = { id: r.id || uid('sp'), label: String(r.label == null ? '' : r.label).trim().slice(0, 12) || '메모' };
    for (var i = 0; i < SUPPLY_DAYS.length; i++) { var d = SUPPLY_DAYS[i]; o[d] = String(r[d] == null ? '' : r[d]).trim().slice(0, 24); }
    return o;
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
      v: 1,
      kids: [
        {
          id: 'k1', name: '첫째', call: '', age: '8세', avatar: '🐰', color: 'butter', points: 0,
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
          id: 'k2', name: '둘째', call: '', age: '29개월', avatar: '🐻', color: 'peach', points: 0,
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
        ddays: [{ id: 'd1', emoji: '🎄', label: '크리스마스', date: '2026-12-25' }]
      },
      supplies: defaultSampleSupplies(),
      settings: {
        pointsPerDone: 10, resetDaily: true, sound: true, tts: true,
        nightAuto: true, nightStart: '22:00', nightEnd: '07:00'
      },
      running: {},
      ui: { activeTab: 'k1', lastTab: 'k1', nightOverride: null, suppliesCollapsed: false },
      meta: { updatedAt: 0, deviceId: '' },
      momItems: clone(MOM_DEFAULT_ITEMS)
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
      done: !!x.done,
      doneOn: x.doneOn || null,
      note: String(x.note || '').slice(0, 80)
    };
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
        min: Math.max(1, Math.min(600, Math.round(parseInt(r.min, 10) || 10))), doneOn: r.doneOn || null
      });
    }
    var arr2 = (Object.prototype.toString.call(k.schedule) === '[object Array]') ? k.schedule : [];
    for (var b = 0; b < arr2.length; b++) {
      var x = arr2[b] || {};
      ss.push({ id: x.id || uid('s'), time: normTime(x.time), text: String(x.text || '').slice(0, 40) });
    }
    return {
      id: k.id || uid('k'),
      name: String(k.name || '아이').slice(0, 20),
      call: String(k.call || '').slice(0, 10),
      age: String(k.age || '').slice(0, 14),
      avatar: String(k.avatar || '🐰').slice(0, 4),
      color: color,
      points: Math.max(0, Math.round(parseInt(k.points, 10) || 0)),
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
    out.family = extend(extend({}, d.family), s.family || {});
    out.family.memo = String(out.family.memo || '').slice(0, 300);
    var dd = (Object.prototype.toString.call(out.family.ddays) === '[object Array]') ? out.family.ddays : [];
    var dds = [];
    for (var i = 0; i < dd.length; i++) {
      var x = dd[i] || {};
      dds.push({ id: x.id || uid('d'), emoji: String(x.emoji || '📌').slice(0, 4), label: String(x.label || '기념일').slice(0, 24), date: String(x.date || '') });
    }
    out.family.ddays = dds;
    out.ui = extend(extend({}, d.ui), s.ui || {});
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
    }
    // 👩 엄마 일정 안전 마이그레이션
    if (Object.prototype.toString.call(s.momItems) === '[object Array]') {
      out.momItems = [];
      for (var m = 0; m < s.momItems.length; m++) out.momItems.push(normMomItem(s.momItems[m]));
    } else {
      out.momItems = clone(d.momItems);
    }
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
      if (it.done && state.settings.resetDaily && it.doneOn !== tk) { it.done = false; it.doneOn = null; changed = true; }
    }
    return changed;
  }

  var state = null;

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
      try { state = normalizeState(JSON.parse(raw)); } catch (e6) { state = makeDefaultState(); }
    } else {
      state = makeDefaultState();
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
    mom_alert: 'audio/mom_alert.mp3'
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
  var clipEls = {};
  var mediaUnlocked = false;

  function preloadVoiceClips() {
    for (var k in VOICE_CLIPS) {
      if (!Object.prototype.hasOwnProperty.call(VOICE_CLIPS, k)) continue;
      try {
        var a = new Audio();
        a.preload = 'auto';
        a.src = VOICE_CLIPS[k];
        try { a.load(); } catch (e12) {}
        clipEls[k] = a;
      } catch (e13) {}
    }
  }
  function unlockMediaOnce() {
    if (mediaUnlocked) return;
    mediaUnlocked = true;
    for (var k in clipEls) {
      if (!Object.prototype.hasOwnProperty.call(clipEls, k)) continue;
      try {
        var a = clipEls[k];
        a.volume = 0;
        var p = a.play();
        if (p && p.catch) p.catch(function () {});
        try { a.pause(); a.currentTime = 0; } catch (e14) {}
        a.volume = 1;
      } catch (e15) {}
    }
  }
  function playClip(key) {
    if (!state.settings.sound) return false;
    var a = clipEls[key];
    if (!a) return false;
    try {
      try { a.pause(); } catch (e16) {}
      try { if (a.readyState > 0) a.currentTime = 0; } catch (e17) {}
      a.muted = false;
      var p = a.play();
      if (p && p.catch) p.catch(function () {});
      return true;
    } catch (e18) { return false; }
  }
  function voiceLine(text) {
    if (!state.settings.sound || !state.settings.tts) return;
    var key = LINE_CLIPS[text];
    if (key && clipEls[key] && playClip(key)) return;
    speak(text);
  }

  /* ---------------- toast / stars ---------------- */
  var toastTimer = null;
  function toast(msg) {
    var t = id('toast');
    if (!t) return;
    t.innerHTML = '<span class="toast-in">' + esc(msg) + '</span>';
    addClass(t, 'on');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { removeClass(id('toast'), 'on'); }, 2400);
  }
  function starBurst(x, y) {
    var emo = ['⭐', '✨', '💛', '🌟'];
    for (var i = 0; i < 7; i++) {
      var s = document.createElement('span');
      s.className = 'star-fly';
      s.textContent = emo[i % 4];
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
    var cx = 100, cy = 100, R = 86, RIN = 56;
    var rs = sortRoutines(kid);
    var s = '<svg viewBox="0 0 200 200" role="img" aria-label="하루 동그리 24시간 시계">';
    s += '<circle cx="100" cy="100" r="' + ((R + RIN) / 2) + '" fill="none" stroke="#F4E6C8" stroke-width="' + (R - RIN) + '"/>';
    for (var h = 0; h < 24; h++) {
      var a = h * 15 - 90, big = h % 6 === 0, p1 = polar(cx, cy, R + 3, a), p2 = polar(cx, cy, big ? R + 9 : R + 6, a);
      s += '<line x1="' + p1[0].toFixed(1) + '" y1="' + p1[1].toFixed(1) + '" x2="' + p2[0].toFixed(1) + '" y2="' + p2[1].toFixed(1) + '" stroke="' + (big ? '#B79E78' : '#DDC9A6') + '" stroke-width="' + (big ? 2 : 1.2) + '" stroke-linecap="round"/>';
    }
    s += '<text x="100" y="12" text-anchor="middle" class="dial-hour">0</text>';
    s += '<text x="194" y="104" text-anchor="middle" class="dial-hour">6</text>';
    s += '<text x="100" y="199" text-anchor="middle" class="dial-hour">12</text>';
    s += '<text x="6" y="104" text-anchor="middle" class="dial-hour">18</text>';
    for (var i = 0; i < rs.length; i++) {
      var r = rs[i];
      var a0 = rStart(r) * 0.25 - 90, a1 = Math.min(1440, rEnd(r)) * 0.25 - 90;
      if (a1 - a0 < 5) { var mid = (a0 + a1) / 2; a0 = mid - 2.5; a1 = mid + 2.5; }
      var col = SLICE_PALETTE[i % SLICE_PALETTE.length];
      s += '<path class="dial-slice" data-rid="' + esc(r.id) + '" d="' + arcPath(cx, cy, R, RIN, a0, a1) + '" fill="' + col + '"><title>' + esc(r.title) + ' · ' + esc(r.time) + '</title></path>';
    }
    s += '<circle cx="100" cy="100" r="' + (RIN - 1.5) + '" fill="#FFFDF7" stroke="#F4E6C8" stroke-width="1"/>';
    s += '<text x="100" y="136" text-anchor="middle" class="dial-time" data-dialtime>--:--</text>';
    s += '<g class="dial-needle" data-needle transform="rotate(0 100 100)">' +
      '<line x1="100" y1="100" x2="100" y2="' + (100 - R + 8) + '" stroke="#3B2D1F" stroke-width="3.4" stroke-linecap="round"/>' +
      '<circle cx="100" cy="100" r="5.4" fill="#3B2D1F"/><circle cx="100" cy="100" r="2" fill="#F6DA7F"/></g>';
    s += '</svg>';
    return s;
  }

  /* ---------------- render: tabs / board / family ---------------- */
  function renderTabs() {
    var box = id('kidTabs');
    if (!box) return;
    if (state.ui.activeTab !== 'family' && state.ui.activeTab !== 'mom' && !kidById(state.ui.activeTab)) {
      state.ui.activeTab = state.kids[0] ? state.kids[0].id : 'family';
    }
    var h = '';
    for (var i = 0; i < state.kids.length; i++) {
      var k = state.kids[i];
      var c = KID_COLORS[k.color] || KID_COLORS.butter;
      var on = state.ui.activeTab === k.id;
      h += '<button type="button" class="tab' + (on ? ' on' : '') + '" data-tab="' + esc(k.id) + '"' + (on ? ' style="background-color:' + c.main + '"' : '') + '><span class="tab-av">' + esc(k.avatar) + '</span> ' + esc(k.name) + '</button>';
    }
    var onFam = state.ui.activeTab === 'family';
    h += '<button type="button" class="tab' + (onFam ? ' on' : '') + '" data-tab="family"' + (onFam ? ' style="background-color:#F6DA7F"' : '') + '><span class="tab-av">🏠</span> 가족</button>';
    box.innerHTML = h;
  }

  function routRowHTML(r) {
    return '<li class="rt" data-rid="' + esc(r.id) + '">' +
      '<span class="rt-time">' + esc(r.time) + '</span>' +
      '<span class="rt-title">' + esc(r.title) + '</span>' +
      '<span class="rt-meta"><span class="rt-min">' + (parseInt(r.min, 10) || 0) + '분</span><span class="rt-timer" hidden>00:00</span></span>' +
      '<span class="rt-btns">' +
        '<button class="rt-start" type="button" data-act="start" aria-label="' + esc(r.title) + ' 시작">▶ 시작</button>' +
        '<button class="rt-done" type="button" data-act="done" aria-label="' + esc(r.title) + ' 완료">완료</button>' +
      '</span>' +
      '<i class="rt-bar"><b></b></i>' +
      '</li>';
  }

  function kidCardHTML(kid) {
    var st = routineState(kid, new Date());
    var pct = st.total ? Math.round(st.doneCount / st.total * 100) : 0;
    var cls = 'kidcol kc-' + (KID_COLORS[kid.color] ? kid.color : 'butter') + (state.ui.activeTab === kid.id ? ' active' : '');
    var rows = '';
    for (var i = 0; i < st.sorted.length; i++) rows += routRowHTML(st.sorted[i]);
    var sch = (kid.schedule || []).slice(0);
    sch.sort(function (a, b) { return toMin(a.time) - toMin(b.time); });
    var schHtml = '';
    for (var j = 0; j < sch.length; j++) {
      schHtml += '<li class="sl" data-sid="' + esc(sch[j].id) + '"><span class="sl-time">' + esc(sch[j].time) + '</span><span class="sl-text">' + esc(sch[j].text) + '</span></li>';
    }
    return '<section class="' + cls + '" data-kid="' + esc(kid.id) + '">' +
      '<header class="khead">' +
        '<div class="kavatar" aria-hidden="true">' + esc(kid.avatar || '🐰') + '</div>' +
        '<div class="kmeta">' +
          '<h2 class="kname">' + esc(kid.name) + (kid.age ? ' <span class="kage">· ' + esc(kid.age) + '</span>' : '') + '</h2>' +
          '<div class="kstats"><span class="kpoints">⭐ <b>' + (kid.points || 0) + '</b> P</span><span class="kdone" data-kdone>' + st.doneCount + '/' + st.total + ' 완료</span></div>' +
        '</div>' +
        '<button class="kedit" type="button" data-edit-kid="' + esc(kid.id) + '" aria-label="' + esc(kid.name) + ' 편집" title="이 아이 편집">✏️</button>' +
      '</header>' +
      '<div class="kprog"><i data-kprog style="width:' + pct + '%"></i></div>' +
      '<div class="know">' +
        '<div class="kdial" data-kdial>' + dialSVG(kid) + '</div>' +
        '<div class="ktext">' +
          '<div class="know-eyebrow">지금 할 일</div>' +
          '<div class="know-title" data-nowtitle>—</div>' +
          '<div class="know-sub" data-nowsub></div>' +
        '</div>' +
      '</div>' +
      '<div class="klists">' +
        '<div class="ksec-head"><h3>오늘의 루틴</h3></div>' +
        '<ul class="rlist" data-rlist>' + rows + '</ul>' +
        '<div class="ksec-head"><h3>오늘 일정 · 동선</h3></div>' +
        '<ul class="slist" data-slist>' + schHtml + '</ul>' +
      '</div>' +
      '</section>';
  }

  function renderBoard() {
    var board = id('board');
    if (!board) return;
    var nk = Math.min(4, Math.max(1, state.kids.length));
    board.setAttribute('data-nk', String(nk));
    var h = '';
    for (var i = 0; i < state.kids.length; i++) h += kidCardHTML(state.kids[i]);
    board.innerHTML = h;
  }

  function renderFamilyBar() {
    var bar = id('familyBar');
    if (!bar) return;
    var memo = trimStr(state.family.memo || '');
    var days = state.family.ddays.slice(0);
    days.sort(function (a, b) { return String(a.date || '9999') < String(b.date || '9999') ? -1 : 1; });
    var h = '<button type="button" class="fb-mom" id="momPreview" data-open-mom title="엄마 다음 일정 · 눌러서 엄마 일정 보기" aria-label="엄마 다음 일정 보기"><span class="fb-mom-lbl">👩 다음 일정</span><span class="fb-mom-sep">·</span><span class="fb-mom-txt">' + esc(momPreviewText(new Date())) + '</span></button>' +
      '<div class="fb-days">';
    for (var i = 0; i < days.length; i++) {
      var info = ddayInfo(days[i].date);
      h += '<span class="dday ' + info.cls + '"><span>' + esc(days[i].emoji || '📌') + ' ' + esc(days[i].label) + '</span><b>' + info.txt + '</b></span>';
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
    var h = '<div class="fp-card"><h3>📌 이번 주 메모 · 준비물</h3><p class="fp-memo">' + esc(memo || '아직 메모가 없어요. ⚙️ 설정 > 가족에서 적어 주세요.') + '</p></div>' +
      '<div class="fp-card"><h3>⏳ D-day</h3>';
    if (days.length) {
      for (var i = 0; i < days.length; i++) {
        var inf = ddayInfo(days[i].date);
        h += '<div class="fp-dday ' + inf.cls + '"><span>' + esc(days[i].emoji || '📌') + ' ' + esc(days[i].label) + '</span><b>' + inf.txt + '</b></div>';
      }
    } else {
      h += '<p class="fp-memo">아직 D-day가 없어요.</p>';
    }
    h += '</div>' +
      '<button type="button" class="fp-btn" data-open-settings="family">⚙️ 가족 메모 · D-day 편집</button>' +
      '<p class="fp-tip">이 화면은 거실 태블릿에 띄워 두고 아이가 직접 루틴을 시작·완료해요.</p>';
    p.innerHTML = h;
  }

  /* ---------------- render: 🎒 요일별 준비물 표 ---------------- */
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
  function paintSupCell(el, kid, row, day) {
    var val = trimStr(row[day] || '');
    removeClass(el, 'editing');
    el.textContent = val;
    toggleClass(el, 'has-val', !!val);
    el.setAttribute('aria-label', supAria(kid, row, day, val));
  }
  function paintSupLabel(el, kidId, row) {
    removeClass(el, 'editing');
    el.innerHTML = supLabInnerHTML(kidId, row);
  }

  function renderSupplies() {
    var p = id('suppliesPanel');
    if (!p) return;
    supEdit = null;
    var now = new Date();
    var dow = now.getDay();
    var todayCol = (dow >= 1 && dow <= 5) ? SUPPLY_DAYS[dow - 1] : '';
    var todayKo = ['일', '월', '화', '수', '목', '금', '토'][dow];
    var tk = todayKey(now);
    p.setAttribute('data-daykey', tk);
    p.setAttribute('data-todaycol', todayCol);
    var collapsed = !!state.ui.suppliesCollapsed;
    toggleClass(p, 'collapsed', collapsed);

    var h = '<div class="sup-head">' +
      '<span class="sup-title">🎒 요일별 준비물</span>' +
      '<button type="button" class="sup-toggle" data-sup-toggle aria-expanded="' + (collapsed ? 'false' : 'true') + '" aria-label="' + (collapsed ? '준비물 표 펼치기' : '준비물 표 접기') + '">' + (collapsed ? '▸ 펼치기' : '▾ 접기') + '</button>' +
      '</div>';
    if (!collapsed) {
      h += '<div class="sup-scroll"><table class="sup-table">' +
        '<colgroup><col class="c-kid"><col class="c-lab">' + '<col class="c-day"><col class="c-day"><col class="c-day"><col class="c-day"><col class="c-day">' + '</colgroup>' +
        '<thead><tr>' +
          '<th class="sup-corner" colspan="2" scope="col" aria-label="아이 · 구분"></th>';
      for (var d = 0; d < SUPPLY_DAYS.length; d++) {
        h += '<th scope="col" class="sup-dayh' + (SUPPLY_DAYS[d] === todayCol ? ' today' : '') + '">' + SUPPLY_DAY_KO[SUPPLY_DAYS[d]] + '</th>';
      }
      h += '</tr></thead><tbody>';
      for (var ki = 0; ki < state.kids.length; ki++) {
        var kid = state.kids[ki];
        var rows = (state.supplies && state.supplies[kid.id]) || [];
        var span = Math.max(1, rows.length);
        var c = KID_COLORS[kid.color] || KID_COLORS.butter;
        for (var ri = 0; ri < rows.length; ri++) {
          var row = rows[ri];
          var kidSep = ki > 0 && ri === 0;
          h += '<tr class="sup-row' + (kidSep ? ' kid-sep' : '') + '" data-kid="' + esc(kid.id) + '" data-sid="' + esc(row.id) + '">';
          if (ri === 0) {
            h += '<th class="sup-kid" scope="rowgroup" rowspan="' + span + '" data-kid="' + esc(kid.id) + '" style="border-left-color:' + c.main + '">' +
              '<span class="sup-kid-in"><span class="sup-av" aria-hidden="true">' + esc(kid.avatar || '🐰') + '</span><span class="sup-kname">' + esc(kid.name) + '</span></span>' +
              '</th>';
          }
          h += '<th class="sup-lab" scope="row" data-kid="' + esc(kid.id) + '" data-sid="' + esc(row.id) + '">' + supLabInnerHTML(kid.id, row) + '</th>';
          for (var di = 0; di < SUPPLY_DAYS.length; di++) {
            var dd = SUPPLY_DAYS[di];
            var val = trimStr(row[dd] || '');
            h += '<td class="sup-cell' + (dd === todayCol ? ' today' : '') + (val ? ' has-val' : '') + '" data-kid="' + esc(kid.id) + '" data-sid="' + esc(row.id) + '" data-day="' + dd + '" tabindex="0" role="button" aria-label="' + esc(supAria(kid, row, dd, val)) + '">' + esc(val) + '</td>';
          }
          h += '</tr>';
        }
      }
      h += '</tbody></table></div>';
    }
    p.innerHTML = h;
  }

  function openSupEditor(el, kind, kidId, sid, day) {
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
      if (changed) { row.label = v; touch(); }
      paintSupLabel(ctx.el, ctx.kidId, row);
    } else {
      var v2 = raw.slice(0, 24);
      var changed2 = v2 !== String(row[ctx.day] || '');
      if (changed2) { row[ctx.day] = v2; touch(); }
      paintSupCell(ctx.el, kidById(ctx.kidId), row, ctx.day);
    }
  }
  function addSupplyRow(kidId) {
    var kid = kidById(kidId);
    if (!kid) return;
    if (!state.supplies[kidId]) state.supplies[kidId] = [];
    var rows = state.supplies[kidId];
    if (rows.length >= SUPPLY_MAX_ROWS) { toast('준비물 줄은 아이당 최대 ' + SUPPLY_MAX_ROWS + '개까지예요'); return; }
    rows.push({ id: uid('sp'), label: '메모', mon: '', tue: '', wed: '', thu: '', fri: '' });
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
    touch();
    renderSupplies();
    if (settingsUI.open && settingsUI.tab === 'kids') renderSettingsTab(true);
    toast('줄을 지웠어요');
  }

  function renderAll() {
    renderTabs();
    renderBoard();
    renderSupplies();
    renderFamilyBar();
    renderFamilyPanel();
    renderMomPanel();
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
    var text, i;
    if (kind === 'sprint') {
      i = pickIdx(SPRINT1_LINES.length, lastSprint1Idx);
      lastSprint1Idx = i;
      text = SPRINT1_LINES[i];
    } else {
      i = pickIdx(CHEER5_LINES.length, lastCheer5Idx);
      lastCheer5Idx = i;
      text = CHEER5_LINES[i];
    }
    chime(kind === 'sprint' ? 'sprint' : 'cheer');
    voiceLine(text);
    var mark = kind === 'sprint' ? '🏁 ' : '🔥 ';
    var bannerText = kind === 'sprint' ? (text + ' 1분 남았어!') : (text + ' ' + left + '분 남았어!');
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

  function updateBanner(now) {
    var el = id('calloutText');
    if (!el) return;
    var bar = id('calloutBar');
    var text = '';
    if (bannerFlash && bannerFlash.until > now.getTime()) text = bannerFlash.text;
    if (!text) {
      var runs = [];
      for (var i = 0; i < state.kids.length; i++) {
        var kid = state.kids[i];
        var run = state.running[kid.id];
        if (!run) continue;
        var rt = findById(kid.routines, run.rid);
        if (rt && run.endsAt > now.getTime()) runs.push({ kid: kid, rt: rt, rem: run.endsAt - now.getTime() });
      }
      if (runs.length) {
        runs.sort(function (a, b) { return a.rem - b.rem; });
        var pick = runs[Math.floor(now.getTime() / 8000) % runs.length];
        text = voc(pick.kid) + ', ' + pick.rt.title + ' 할 시간이야! ⏱ ' + fmtClockMs(pick.rem);
      } else {
        var curs = [];
        var all = true, doneCount = 0, totalCount = 0;
        for (var j = 0; j < state.kids.length; j++) {
          var st = routineState(state.kids[j], now);
          if (st.cur) curs.push({ kid: state.kids[j], rt: st.cur });
          totalCount += st.total;
          doneCount += st.doneCount;
        }
        if (curs.length) {
          var pk = curs[Math.floor(now.getTime() / 8000) % curs.length];
          text = voc(pk.kid) + ', ' + pk.rt.title + ' 할 시간이야!';
        } else if (totalCount > 0 && doneCount === totalCount) {
          text = '우리 가족, 오늘 루틴 모두 끝! 정말 멋져 ⭐';
        } else {
          var nx = null;
          for (var k = 0; k < state.kids.length; k++) {
            var st2 = routineState(state.kids[k], now);
            if (st2.next && (!nx || rStart(st2.next) < rStart(nx.rt))) nx = { kid: state.kids[k], rt: st2.next };
          }
          if (nx) {
            var diff = rStart(nx.rt) - (now.getHours() * 60 + now.getMinutes());
            text = diff <= 30
              ? '곧 ' + nx.rt.time + '! ' + voc(nx.kid) + ', ' + nx.rt.title + ' 준비하자!'
              : '다음은 ' + nx.rt.time + ' · ' + nx.kid.name + ' ' + nx.rt.title;
          } else {
            text = '오늘도 우리 가족 좋은 하루 보내자 💛';
          }
        }
      }
    }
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
      var st = routineState(kid, now);
      var run = state.running[kid.id] || null;
      var runRt = run ? findById(kid.routines, run.rid) : null;

      // 5분 경과 응원 · 1분 남음 스퍼트 (루틴 실행당 각 1회)
      if (run && runRt) {
        var elapsed = now.getTime() - (run.startedAt || now.getTime());
        var rem = run.endsAt - now.getTime();
        var total = run.totalMs || 0;
        var fiveDue = total >= 6 * 60000 && elapsed >= 5 * 60000 && !run.cheer5;
        var oneDue = total >= 2 * 60000 && rem <= 60000 && rem > 0 && !run.sprint1;
        if (oneDue || fiveDue) {
          if (oneDue) {
            run.sprint1 = true;
            if (fiveDue) run.cheer5 = true;
            runCheer('sprint', kid, runRt, rem);
          } else {
            run.cheer5 = true;
            runCheer('cheer5', kid, runRt, rem);
          }
          saveLocal();
        }
      }

      var needle = qs('[data-needle]', col);
      if (needle) {
        var deg = ((m + now.getSeconds() / 60) * 0.25 - 90).toFixed(2);
        needle.setAttribute('transform', 'rotate(' + deg + ' 100 100)');
      }
      var dt = qs('[data-dialtime]', col);
      if (dt) dt.textContent = pad2(now.getHours()) + ':' + pad2(now.getMinutes());
      var slices = qsa('.dial-slice', col);
      for (var s = 0; s < slices.length; s++) {
        var curSlice = !!st.cur && attr(slices[s], 'data-rid') === st.cur.id;
        if (curSlice) addClass(slices[s], 'cur'); else removeClass(slices[s], 'cur');
      }

      var title = '자유 시간', sub = '';
      if (runRt) {
        title = runRt.title;
        sub = '⏱ ' + fmtClockMs(Math.max(0, run.endsAt - now.getTime())) + ' 남았어!';
      } else if (st.cur) {
        title = st.cur.title;
        sub = st.next ? ('다음 · ' + st.next.time + ' ' + st.next.title) : '오늘 남은 루틴 끝!';
      } else if (st.total > 0 && st.doneCount === st.total) {
        title = '오늘 루틴 끝! 🎉';
        sub = '내일 또 만나';
      } else if (st.next) {
        title = '자유 시간';
        sub = '다음 · ' + st.next.time + ' ' + st.next.title;
      } else if (st.total > 0) {
        title = '자유 시간';
        sub = '오늘 일정 끝!';
      } else {
        title = '자유 시간';
        sub = '⚙️ 설정에서 루틴을 추가해요';
      }
      var tEl = qs('[data-nowtitle]', col), sEl = qs('[data-nowsub]', col);
      if (tEl && tEl.textContent !== title) tEl.textContent = title;
      if (sEl && sEl.textContent !== sub) sEl.textContent = sub;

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
        var sb = qs('.rt-start', li), db = qs('.rt-done', li);
        if (sb) {
          var sbTxt = isRun ? '■ 그만' : '▶ 시작';
          if (sb.textContent !== sbTxt) sb.textContent = sbTxt;
          toggleClass(sb, 'running', isRun);
        }
        if (db) {
          var dbTxt = done ? '✓ 완료' : '완료';
          if (db.textContent !== dbTxt) db.textContent = dbTxt;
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
      var sls = qsa('.sl', col);
      for (var y = 0; y < sls.length; y++) {
        var i2 = indexById(sch, attr(sls[y], 'data-sid'));
        if (i2 < 0) continue;
        toggleClass(sls[y], 'now', i2 === nowIdx);
        toggleClass(sls[y], 'next', nowIdx >= 0 ? i2 === nowIdx + 1 : i2 === pastIdx + 1);
        toggleClass(sls[y], 'past', i2 <= pastIdx && i2 !== nowIdx);
      }
    }

    updateBanner(now);
    checkMomAlerts(now);
  }

  /* ---------------- 👩 엄마 일정 ---------------- */
  function momActiveToday(it, now) {
    now = now || new Date();
    if (!it) return false;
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
        if (it && momActiveToday(it, now) && !isMomDone(it, tk)) fireMomAlert(it, { snooze: true, now: now });
      }
    }
    // 2) 오늘 알림 시각 도달 → 하루 1회
    for (var j = 0; j < state.momItems.length; j++) {
      var item = state.momItems[j];
      if (!momActiveToday(item, now) || isMomDone(item, tk)) continue;
      var am = momAlertMin(item);
      if (m < am || (m - am) > MOM_GRACE_MIN) continue;
      var key = item.id + '@' + am;
      if (st.fired[key]) continue;
      st.fired[key] = now.getTime();
      momStoreSave();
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
      badge.innerHTML = '🔔 엄마 일정 알림' +
        (opts.preview ? ' <span class="ma-prev">미리듣기</span>' : (opts.snooze ? ' <span class="ma-prev">5분 뒤 다시 알림</span>' : ''));
    }
    var cat = id('momAlertCat');
    if (cat) { cat.textContent = it.category || '일정'; cat.style.backgroundColor = MOM_CAT_COLORS[it.category] || '#F6DA7F'; }
    var ti = id('momAlertTitle'); if (ti) ti.textContent = it.title;
    var sub = id('momAlertSub'); if (sub) sub.textContent = momAlertCardSub(it);
    var note = id('momAlertNote');
    if (note) {
      if (it.note) { note.hidden = false; note.textContent = '📝 ' + it.note; }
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
    ensureAudio();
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
    ensureAudio();
    var tk = todayKey();
    if (isMomDone(it, tk)) {
      it.done = false; it.doneOn = null;
      chime('soft');
    } else {
      it.done = true; it.doneOn = tk;
      chime('soft');
      toast('✅ 엄마 ' + it.title + ' 완료!');
    }
    touch();
    renderMomPanel();
    renderFamilyBar();
    if (settingsUI.open && settingsUI.tab === 'mom') renderSettingsTab(true);
  }
  function deleteMomItem(mid) {
    var it = findById(state.momItems, mid);
    if (!it) return;
    if (!window.confirm('"' + it.title + '" 일정을 삭제할까요?')) return;
    var out = [];
    for (var i = 0; i < state.momItems.length; i++) { if (state.momItems[i].id !== mid) out.push(state.momItems[i]); }
    state.momItems = out;
    touch();
    renderMomPanel();
    renderFamilyBar();
    if (settingsUI.open && settingsUI.tab === 'mom') renderSettingsTab(true);
    toast('일정을 삭제했어요');
  }

  function renderModeBar() {
    var bar = id('modeBar');
    if (!bar) return;
    var mom = state.ui.activeTab === 'mom';
    var btns = qsa('.modebtn', bar);
    for (var i = 0; i < btns.length; i++) {
      var on = (attr(btns[i], 'data-mode') === 'mom') === mom;
      toggleClass(btns[i], 'on', on);
      btns[i].setAttribute('aria-selected', on ? 'true' : 'false');
    }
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
          (it.note ? '<span class="mr-note">📝 ' + esc(it.note) + '</span>' : '') +
          (it.repeatDays !== 'all' ? '<span class="mr-note">' + esc(momRepeatLabel(it.repeatDays)) + '</span>' : '') +
        '</span>' +
        '<span class="mr-remind">🔔 ' + (rb > 0 ? rb + '분 전' : '정시') + '</span>' +
        '<span class="mr-btns">' +
          '<button type="button" class="mr-done" data-mom-done="' + esc(it.id) + '">' + (done ? '✓ 완료' : '완료') + '</button>' +
          '<button type="button" class="mr-edit" data-mom-edit="' + esc(it.id) + '" aria-label="' + esc(it.title) + ' 편집" title="편집">✏️</button>' +
          '<button type="button" class="mr-del" data-mom-del="' + esc(it.id) + '" aria-label="' + esc(it.title) + ' 삭제" title="삭제">✕</button>' +
        '</span>' +
      '</li>';
    }
    p.innerHTML =
      '<div class="mom-head">' +
        '<div class="mom-headline">' +
          '<h2 class="mom-title">👩 엄마 일정</h2>' +
          '<span class="mom-sum" id="momSummary">오늘 완료 ' + doneCount + '/' + todays.length + '</span>' +
          '<span class="mom-date">' + esc(fmtDateShort(now)) + '</span>' +
        '</div>' +
        '<div class="mom-actions">' +
          '<button type="button" class="mbtn" data-mom-preview>🔔 알림 미리듣기</button>' +
          '<button type="button" class="mbtn primary" data-mom-add>＋ 일정 추가</button>' +
        '</div>' +
      '</div>' +
      '<div class="mom-card">' +
        (rows ? '<ul class="momlist" id="momList">' + rows + '</ul>' : '<p class="mom-empty">아직 엄마 일정이 없어요. <b>＋ 일정 추가</b>로 등원·하원·집안일을 넣어 보세요.</p>') +
        '<p class="mom-tip">🔔 알림 시각이 되면 <b>맑은 차임벨 + 한국어 음성 + 화면 팝업</b>으로 알려드려요. <b>5분 뒤 다시 알림</b>도 고를 수 있어요.</p>' +
      '</div>';
  }

  /* ---------------- 엄마 일정 추가·편집 모달 ---------------- */
  var momEdit = { id: null, days: [0, 1, 2, 3, 4, 5, 6] };
  function momEditDesc() {
    var body = id('momEditBody');
    var tmEl = body && qs('[data-mf="time"]', body);
    var rbEl = body && qs('[data-mf="remindBefore"]', body);
    var tm = normTime(tmEl ? tmEl.value : '09:00');
    var rb = Math.max(0, Math.min(180, parseInt((rbEl && rbEl.value) || '0', 10) || 0));
    var am = Math.max(0, toMin(tm) - rb);
    return '🔔 알림 시각: ' + minToHHMM(am) + ' (' + tm + ' 일정' + (rb > 0 ? ' · ' + rb + '분 전' : ' · 정시') + ')';
  }
  function openMomEdit(mid) {
    var it = mid ? findById(state.momItems, mid) : null;
    momEdit.id = it ? it.id : null;
    var src = it || { time: '09:00', title: '', category: '일정', remindBefore: 10, repeatDays: 'all', note: '' };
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
    if (ti) ti.textContent = momEdit.id ? '✏️ 엄마 일정 편집' : '👩 엄마 일정 추가';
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
      '<label class="fld"><span>메모 (선택)</span><input type="text" maxlength="80" data-mf="note" value="' + esc(src.note || '') + '" placeholder="예: 가방 챙기기 · 우산"></label>' +
      '<div class="fld"><span>반복 <small>요일을 눌러 켜고 끄세요</small></span><div class="chip-row mom-days">' + dh + '</div></div>' +
      '<p class="note mom-edit-desc" id="momEditDesc">🔔 알림 시각</p>' +
      '<div class="panel-foot">' +
        (momEdit.id ? '<button type="button" class="btn btn-sm btn-danger-soft" data-mom-edit-del>삭제</button>' : '') +
        '<button type="button" class="btn btn-soft" data-mom-edit-cancel>취소</button>' +
        '<button type="button" class="btn btn-primary" data-mom-edit-save>저장</button>' +
      '</div>';
    var desc = id('momEditDesc');
    if (desc) desc.textContent = momEditDesc();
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
    var note = String((qNote && qNote.value) || '').trim().slice(0, 80);
    var days = momEdit.days.slice(0);
    days.sort(function (a, b) { return a - b; });
    var repeatDays = days.length === 7 ? 'all' : days;
    var wasEdit = !!momEdit.id;
    if (wasEdit) {
      var it = findById(state.momItems, momEdit.id);
      if (it) { it.time = time; it.title = title; it.category = category; it.remindBefore = remindBefore; it.note = note; it.repeatDays = repeatDays; }
    } else {
      state.momItems.push({ id: uid('m'), time: time, title: title, category: category, remindBefore: remindBefore, repeatDays: repeatDays, done: false, doneOn: null, note: note });
    }
    closeMomEdit();
    touch();
    renderMomPanel();
    renderFamilyBar();
    if (settingsUI.open && settingsUI.tab === 'mom') renderSettingsTab(true);
    toast(wasEdit ? '✏️ 엄마 일정을 고쳤어요' : '＋ 엄마 일정을 추가했어요');
  }

  /* ---------------- weather (Open-Meteo · 남양주 다산동 · XHR) ---------------- */
  var WEATHER_URL = 'https://api.open-meteo.com/v1/forecast?latitude=37.6249&longitude=127.1520&current=temperature_2m,apparent_temperature,weather_code,relative_humidity_2m&daily=temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max&timezone=Asia%2FSeoul&forecast_days=1';
  /* iOS 9.3.2는 Let's Encrypt(ISRG Root X1, iOS 10+)를 신뢰하지 않아 Open-Meteo 직접 요청의 TLS 검증이 실패해요.
     → 실패하면 iOS 9가 신뢰하는 루트(GlobalSign 교차서명)를 쓰는 공개 프록시로 같은 Open-Meteo 응답을 1회 재시도 */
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
    var viaProxy = !!opts.viaProxy;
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
        fetchedAt: Date.now()
      };
    }
    function fail() {
      if (done) return;
      // 1차 실패(Open-Meteo 직접 요청) → iOS 9가 신뢰하는 루트(GlobalSign 교차서명)로 프록시 1회 재시도
      if (!viaProxy && !opts.noFallback) {
        done = true;
        wLoading = false;
        loadWeatherNow({ viaProxy: true, noFallback: true });
        return;
      }
      weather = extend(weather || {}, { ok: false, errAt: Date.now() });
      finish();
    }
    try {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', viaProxy ? (WEATHER_PROXY + encodeURIComponent(WEATHER_URL)) : WEATHER_URL, true);
      xhr.timeout = 15000;
      xhr.onreadystatechange = function () {
        if (xhr.readyState !== 4) return;
        if (xhr.status === 200) {
          try {
            var j = viaProxy ? JSON.parse(JSON.parse(xhr.responseText).contents) : JSON.parse(xhr.responseText);
            applyJson(j);
            finish();
            return;
          } catch (e25) {}
        }
        fail();
      };
      xhr.onerror = function () { fail(); };
      xhr.ontimeout = function () { fail(); };
      xhr.send(null);
    } catch (e26) {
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
        box.innerHTML = '<span class="w-ico">🌥️</span><div class="w-main"><span class="w-desc">날씨를 불러오지 못했어요 · 잠시 후 다시 시도</span></div>';
      } else {
        box.className = 'weather';
        box.innerHTML = '<span class="w-ico">🌤️</span><div class="w-main"><span class="w-desc">날씨 불러오는 중…</span></div>';
      }
      return;
    }
    var info = WMO[weather.code] || ['🌡️', '날씨'];
    var off = weather.ok === false;
    box.className = 'weather' + (off ? ' offline' : '');
    box.innerHTML = '<span class="w-ico">' + info[0] + '</span>' +
      '<div class="w-main"><span class="w-temp">' + weather.temp + '°</span><span class="w-desc">' + info[1] + (off ? ' · 오프라인' : '') + '</span></div>' +
      '<div class="w-sub"><span class="w-range">최고 ' + (weather.max == null ? '-' : weather.max) + '° · 최저 ' + (weather.min == null ? '-' : weather.min) + '°' + (weather.pop ? ' · 강수 ' + weather.pop + '%' : '') + '</span>' +
      '<span class="w-loc">남양주 다산동 · ' + (off ? '저장된 값' : ((weather.time || '') + ' 기준')) + '</span></div>';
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
      var label = on ? '밝게 보기' : '야간';
      if (attr(b, 'data-label') !== label) {
        b.setAttribute('data-label', label);
        b.innerHTML = '<span class="tb-ico">' + (on ? '☀️' : '🌙') + '</span><span class="tb-txt">' + label + '</span>';
        toggleClass(b, 'active', on);
        b.title = on ? '밝게 보기 (야간 모드 끄기)' : '야간 수면 시계 모드';
      }
    }
  }

  /* ---------------- actions ---------------- */
  function toggleDone(kidId, rid, btnEl) {
    var kid = kidById(kidId);
    if (!kid) return;
    var r = findById(kid.routines, rid);
    if (!r) return;
    var tk = todayKey();
    ensureAudio();
    var was = isDone(r, tk);
    if (was) {
      r.doneOn = null;
      kid.points = Math.max(0, (kid.points || 0) - pts());
      chime('soft');
    } else {
      r.doneOn = tk;
      var award = pts();
      kid.points = (kid.points || 0) + award;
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
      toast('⭐ ' + kid.name + ' ' + r.title + ' 완료! +' + award + ' P');
    }
    touch();
    updateDynamic(new Date());
    var cols = qsa('#board .kidcol');
    for (var c = 0; c < cols.length; c++) {
      if (attr(cols[c], 'data-kid') === kidId) {
        var kp = qs('.kpoints', cols[c]);
        if (kp) { removeClass(kp, 'bump'); kp.offsetWidth; addClass(kp, 'bump'); }
      }
    }
    if (settingsUI.open && settingsUI.tab === 'kids') renderSettingsTab(true);
  }

  function toggleStart(kidId, rid) {
    var kid = kidById(kidId);
    if (!kid) return;
    var r = findById(kid.routines, rid);
    if (!r) return;
    ensureAudio();
    var cur = state.running[kidId];
    var key = kidId + '|' + rid;
    if (cur && cur.rid === rid) {
      delete state.running[kidId];
      pausedAt[key] = Date.now();
      chime('soft');
      toast('⏸ ' + r.title + ' 타이머를 멈췄어');
    } else {
      var ms = Math.max(1, parseInt(r.min, 10) || 10) * 60000;
      state.running[kidId] = { rid: rid, endsAt: Date.now() + ms, totalMs: ms, startedAt: Date.now() };
      delete timeupKeys[key];
      chime('start');
      var paused = pausedAt[key];
      var resuming = !!(paused && (Date.now() - paused) < RESUME_WINDOW_MS);
      delete pausedAt[key];
      voiceLine(resuming ? resumeLine() : nextStartLine());
      toast('▶ ' + kid.name + ' ' + r.title + ' 시작! ' + (parseInt(r.min, 10) || 10) + '분');
    }
    touch();
    updateDynamic(new Date());
  }

  function resetTodayDone(kidId) {
    var kids = kidId ? [kidById(kidId)] : state.kids;
    for (var i = 0; i < kids.length; i++) {
      if (!kids[i]) continue;
      for (var j = 0; j < kids[i].routines.length; j++) kids[i].routines[j].doneOn = null;
    }
    for (var m = 0; m < state.momItems.length; m++) { state.momItems[m].done = false; state.momItems[m].doneOn = null; }
    clearMap(timeupKeys);
    clearMap(pausedAt);
    touch();
    renderBoard();
    renderMomPanel();
    renderFamilyBar();
    updateDynamic(new Date());
  }

  /* ---------------- settings ---------------- */
  var settingsUI = { open: false, tab: 'kids', kidId: null };
  var softTimer = null;

  function debouncedSoftRefresh() {
    if (softTimer) clearTimeout(softTimer);
    softTimer = setTimeout(function () { softRefresh(); }, 220);
  }
  function softRefresh() {
    renderTabs();
    renderBoard();
    renderSupplies();
    renderFamilyBar();
    renderFamilyPanel();
    renderMomPanel();
    updateSoundBtn();
    updateDynamic(new Date());
  }
  function openSettings(tab, kidId) {
    settingsUI.open = true;
    settingsUI.tab = tab || 'kids';
    if (kidId) settingsUI.kidId = kidId;
    id('settingsModal').hidden = false;
    renderSettingsTab();
  }
  function closeSettings() {
    settingsUI.open = false;
    id('settingsModal').hidden = true;
  }
  function renderSettingsTab(keepScroll) {
    var body = id('settingsBody');
    if (!body) return;
    var top = keepScroll ? body.scrollTop : 0;
    var tabs = qsa('#settingsTabs button');
    for (var i = 0; i < tabs.length; i++) toggleClass(tabs[i], 'on', attr(tabs[i], 'data-stab') === settingsUI.tab);
    if (settingsUI.tab === 'kids') body.innerHTML = settingsKidsHTML();
    else if (settingsUI.tab === 'mom') body.innerHTML = settingsMomHTML();
    else if (settingsUI.tab === 'family') body.innerHTML = settingsFamilyHTML();
    else if (settingsUI.tab === 'sync') body.innerHTML = settingsSyncHTML();
    else body.innerHTML = settingsDisplayHTML();
    body.scrollTop = top;
    syncUpdateBadge();
  }

  function settingsKidsHTML() {
    if (!settingsUI.kidId || !kidById(settingsUI.kidId)) settingsUI.kidId = state.kids[0] ? state.kids[0].id : null;
    var kid = kidById(settingsUI.kidId);
    var h = '<div class="panel"><h3>👧 아이 선택 <small>' + state.kids.length + ' / 4명</small></h3><div class="chip-row">';
    for (var i = 0; i < state.kids.length; i++) {
      var k = state.kids[i];
      var c = KID_COLORS[k.color] || KID_COLORS.butter;
      var on = k.id === settingsUI.kidId;
      h += '<button type="button" class="kchip' + (on ? ' on' : '') + '" data-sel-kid="' + esc(k.id) + '"' + (on ? ' style="background-color:' + c.main + ';border-color:' + c.main + '"' : '') + '><span>' + esc(k.avatar) + '</span> ' + esc(k.name) + '</button>';
    }
    if (state.kids.length < 4) h += '<button type="button" class="kchip add" data-add-kid>＋ 아이 추가</button>';
    else h += '<span class="hint">최대 4명까지예요</span>';
    h += '</div></div>';
    if (!kid) return h;

    var avatars = AVATARS.indexOf(kid.avatar) >= 0 ? AVATARS : [kid.avatar].concat(AVATARS);
    var avOpts = '';
    for (var a = 0; a < avatars.length; a++) avOpts += '<option value="' + esc(avatars[a]) + '"' + (avatars[a] === kid.avatar ? ' selected' : '') + '>' + esc(avatars[a]) + '</option>';
    var sw = '';
    for (var s = 0; s < KID_COLOR_KEYS.length; s++) {
      var key = KID_COLOR_KEYS[s];
      sw += '<button type="button" class="swatch' + (kid.color === key ? ' on' : '') + '" data-set-color="' + key + '" data-kid="' + esc(kid.id) + '" style="background-color:' + KID_COLORS[key].main + '" aria-label="' + key + '"></button>';
    }
    h += '<div class="panel"><h3>' + esc(kid.avatar) + ' ' + esc(kid.name) + ' 편집</h3>' +
      '<div class="grid2">' +
      '<label class="fld"><span>이름</span><input type="text" maxlength="12" value="' + esc(kid.name) + '" data-kf="name" data-kid="' + esc(kid.id) + '"></label>' +
      '<label class="fld"><span>나이 (표시용)</span><input type="text" maxlength="10" value="' + esc(kid.age) + '" placeholder="예: 8세 · 29개월" data-kf="age" data-kid="' + esc(kid.id) + '"></label>' +
      '<label class="fld"><span>호명 호칭 <small>비우면 이름으로 불러요</small></span><input type="text" maxlength="8" value="' + esc(kid.call) + '" placeholder="예: 둘째" data-kf="call" data-kid="' + esc(kid.id) + '"></label>' +
      '<label class="fld"><span>아바타</span><select data-kf="avatar" data-kid="' + esc(kid.id) + '">' + avOpts + '</select></label>' +
      '</div>' +
      '<div class="row"><span class="lbl">카드 색상</span><span class="swatches">' + sw + '</span>' +
      '<span class="grow"></span><span class="pts-big">⭐ ' + (kid.points || 0) + ' P</span><button type="button" class="btn btn-sm btn-soft" data-reset-points="' + esc(kid.id) + '">포인트 0으로</button></div>' +
      '</div>';

    var rot = '';
    for (var r = 0; r < kid.routines.length; r++) {
      var rr = kid.routines[r];
      rot += '<div class="ed-row" data-rid="' + esc(rr.id) + '">' +
        '<input type="text" class="ed-time" maxlength="5" value="' + esc(rr.time) + '" data-rf="time" data-kid="' + esc(kid.id) + '" data-rid="' + esc(rr.id) + '" aria-label="시간 HH:MM">' +
        '<input type="text" maxlength="24" value="' + esc(rr.title) + '" data-rf="title" data-kid="' + esc(kid.id) + '" data-rid="' + esc(rr.id) + '" placeholder="루틴 이름" aria-label="루틴 이름">' +
        '<label class="ed-min"><input type="number" min="1" max="240" value="' + (parseInt(rr.min, 10) || 10) + '" data-rf="min" data-kid="' + esc(kid.id) + '" data-rid="' + esc(rr.id) + '" aria-label="분">분</label>' +
        '<button type="button" class="ed-del" data-del-routine="' + esc(rr.id) + '" data-kid="' + esc(kid.id) + '" aria-label="루틴 삭제">✕</button>' +
      '</div>';
    }
    h += '<div class="panel"><h3>🎯 오늘의 루틴 <small>' + kid.routines.length + '개</small></h3>' + rot +
      '<div><button type="button" class="btn btn-soft btn-sm" data-add-routine>＋ 루틴 추가</button></div></div>';

    var sch = '';
    for (var x = 0; x < kid.schedule.length; x++) {
      var sx = kid.schedule[x];
      sch += '<div class="ed-row" data-sid="' + esc(sx.id) + '">' +
        '<input type="text" class="ed-time" maxlength="5" value="' + esc(sx.time) + '" data-sf="time" data-kid="' + esc(kid.id) + '" data-sid="' + esc(sx.id) + '" aria-label="시간 HH:MM">' +
        '<input type="text" maxlength="30" value="' + esc(sx.text) + '" data-sf="text" data-kid="' + esc(kid.id) + '" data-sid="' + esc(sx.id) + '" placeholder="예: 하원 · 도서관" aria-label="일정">' +
        '<button type="button" class="ed-del" data-del-sched="' + esc(sx.id) + '" data-kid="' + esc(kid.id) + '" aria-label="일정 삭제">✕</button>' +
      '</div>';
    }
    h += '<div class="panel"><h3>🚌 오늘 일정 · 동선 <small>' + kid.schedule.length + '개</small></h3>' + sch +
      '<div><button type="button" class="btn btn-soft btn-sm" data-add-sched>＋ 일정 추가</button></div>' +
      '<div class="panel-foot"><button type="button" class="btn btn-sm btn-danger-soft" data-del-kid="' + esc(kid.id) + '"' + (state.kids.length <= 1 ? ' disabled' : '') + '>이 아이 삭제</button></div></div>';

    var supRows = (state.supplies && state.supplies[kid.id]) || [];
    var sh = '';
    for (var q = 0; q < supRows.length; q++) {
      var row = supRows[q];
      var dayInputs = '';
      for (var d = 0; d < SUPPLY_DAYS.length; d++) {
        dayInputs += '<input type="text" maxlength="24" value="' + esc(row[SUPPLY_DAYS[d]] || '') + '" data-spf="' + SUPPLY_DAYS[d] + '" data-kid="' + esc(kid.id) + '" data-spid="' + esc(row.id) + '" placeholder="' + SUPPLY_DAY_KO[SUPPLY_DAYS[d]] + '" aria-label="' + SUPPLY_DAY_KO[SUPPLY_DAYS[d]] + '요일">';
      }
      sh += '<div class="ed-row sup-ed" data-spid="' + esc(row.id) + '">' +
        '<input type="text" class="sup-ed-label" maxlength="12" value="' + esc(row.label) + '" data-spf="label" data-kid="' + esc(kid.id) + '" data-spid="' + esc(row.id) + '" placeholder="줄 이름" aria-label="줄 이름">' +
        dayInputs +
        '<button type="button" class="ed-del" data-del-srow="' + esc(row.id) + '" data-kid="' + esc(kid.id) + '" aria-label="' + esc(row.label) + ' 줄 삭제"' + (supRows.length <= 1 ? ' disabled' : '') + '>✕</button>' +
      '</div>';
    }
    h += '<div class="panel" id="settingsSupplies"><h3>🎒 요일별 준비물 줄 <small>' + supRows.length + '개 · 줄 이름과 월~금 내용</small></h3>' + sh +
      '<div><button type="button" class="btn btn-soft btn-sm" data-add-srow>＋ 준비물 줄 추가</button></div>' +
      '<p class="note">아이들 보드 표에서도 아이 이름 아래 <b>＋ 줄</b>, 줄 이름 배지를 눌러 바로 추가·이름 변경을 할 수 있어요.</p></div>';
    return h;
  }

  function settingsMomHTML() {
    var h = '<div class="panel"><h3>👩 엄마 일정 <small>' + state.momItems.length + '개 · 알림 시각 = 시간 − 몇 분 전</small></h3>' +
      '<p class="note">등원·하원처럼 <b>미리 알림</b>이 필요한 엄마 일정이에요. <b>👩 엄마 일정</b> 탭에서 차임벨·음성·팝업으로 알려줘요.</p>';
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
    h += '<div><button type="button" class="btn btn-soft btn-sm" data-add-mom>＋ 엄마 일정 추가</button></div></div>';
    return h;
  }

  function settingsFamilyHTML() {
    var f = state.family;
    var h = '<div class="panel"><h3>🧺 이번 주 메모 · 준비물</h3>' +
      '<textarea rows="2" maxlength="200" data-ff="memo" placeholder="예: 수요일 체육복 · 금요일 도서관 책 반납">' + esc(f.memo || '') + '</textarea>' +
      '<p class="note">가로 화면 맨 아래 가족 바에, 세로 화면 「가족」 탭에 크게 보여요.</p></div>';
    h += '<div class="panel"><h3>⏳ D-day <small>' + f.ddays.length + '개</small></h3>';
    for (var i = 0; i < f.ddays.length; i++) {
      var d = f.ddays[i];
      h += '<div class="ed-row" data-did="' + esc(d.id) + '">' +
        '<input type="text" class="ed-emoji" maxlength="4" value="' + esc(d.emoji || '📌') + '" data-df="emoji" data-did="' + esc(d.id) + '" aria-label="아이콘">' +
        '<input type="text" maxlength="20" value="' + esc(d.label) + '" data-df="label" data-did="' + esc(d.id) + '" placeholder="예: 겨울방학" aria-label="이름">' +
        '<input type="text" class="ed-date" maxlength="10" value="' + esc(d.date) + '" data-df="date" data-did="' + esc(d.id) + '" placeholder="YYYY-MM-DD" aria-label="날짜">' +
        '<button type="button" class="ed-del" data-del-dday="' + esc(d.id) + '" aria-label="D-day 삭제">✕</button>' +
      '</div>';
    }
    h += '<div><button type="button" class="btn btn-soft btn-sm" data-add-dday>＋ D-day 추가</button></div></div>';
    h += '<div class="panel"><h3>⭐ 포인트 · 매일 리셋</h3>' +
      '<div class="row"><label class="fld inline"><span>완료할 때 적립</span><input type="number" min="1" max="100" value="' + (parseInt(state.settings.pointsPerDone, 10) || 10) + '" data-set="pointsPerDone" style="width:70px"> P</label></div>' +
      '<label class="check"><input type="checkbox" data-set="resetDaily"' + (state.settings.resetDaily ? ' checked' : '') + '><span>다음 날이 되면 완료 표시를 자동으로 새로 시작해요 <small>(⭐ 포인트는 그대로 쌓여요)</small></span></label>' +
      '<div class="panel-foot"><button type="button" class="btn btn-sm btn-soft" data-reset-today>오늘 완료 표시만 모두 지우기</button></div></div>';
    return h;
  }

  function settingsSyncHTML() {
    var room = sync.room || '';
    return '<div class="panel" id="syncPanel"><h3>☁️ 실시간 자동 동기화 <small>폰 ↔ 아이패드 · 6초마다 자동 확인</small></h3>' +
      '<p class="note">한 번 연결하면 폰에서 고치는 순간 아이패드에도 자동으로 뜨고, 아이패드에서 바꾼 내용도 폰에 자동으로 반영돼요. 방 코드는 이 기기의 브라우저에만 저장되고 공개 주소에는 올라가지 않아요.</p>' +
      '<div class="cloud-status" id="syncStatus">—</div>' +
      '<label class="fld"><span>방 코드 <small>16자 이상 비밀 코드 · 두 기기에 같은 값</small></span><input type="text" id="syncRoomInput" value="' + esc(room) + '" placeholder="비밀 방 코드를 붙여넣어 주세요" autocomplete="off" autocapitalize="off" spellcheck="false"></label>' +
      '<div class="chip-row"><button type="button" class="btn btn-primary" data-sync-connect>연결</button>' +
      '<button type="button" class="btn btn-soft" data-sync-now' + (room ? '' : ' disabled') + '>지금 동기화</button>' +
      '<button type="button" class="btn btn-soft" data-sync-copy-link' + (room ? '' : ' disabled') + '>🔗 연결 링크 복사</button>' +
      '<button type="button" class="btn btn-sm btn-danger-soft" data-sync-disconnect' + (room ? '' : ' disabled') + '>연결 해제</button></div>' +
      '<p class="note">처음 연결: 한 기기에서 방 코드를 넣고 [연결] → 다른 기기는 같은 코드를 넣거나 [🔗 연결 링크 복사]로 연 링크를 한 번 열면 끝! (원격에 데이터가 있으면 이 기기로 받고, 비어 있으면 이 기기 내용을 올려요)</p>' +
      '</div>' +
      '<div class="panel"><h3>🔄 백업 · 복원 (공유 코드 · JSON)</h3>' +
      '<p class="note">설정은 이 브라우저(localStorage)에만 저장돼요. 폰에서 고친 내용을 아이패드로 옮기려면 아래에서 <b>공유 코드</b>나 <b>JSON</b>을 복사해 붙여넣어요. (개인 정보는 공개 주소에 올라가지 않아요)</p>' +
      '<div class="chip-row">' +
      '<button type="button" class="btn btn-primary" data-share-copy>📋 공유 코드 만들기</button>' +
      '<button type="button" class="btn btn-soft" data-share-json>💾 JSON 보기</button>' +
      '<button type="button" class="btn btn-soft" data-share-file>💾 JSON 파일 저장</button>' +
      '</div>' +
      '<textarea id="shareCodeOut" rows="3" readonly placeholder="공유 코드(FD1.r.…)나 JSON이 여기에 나와요"></textarea>' +
      '</div>' +
      '<div class="panel"><h3>📥 다른 기기 설정 불러오기</h3>' +
      '<textarea id="shareCodeIn" rows="3" placeholder="공유 코드(FD1.r.…) · JSON · 링크를 붙여넣어 주세요"></textarea>' +
      '<div class="chip-row"><button type="button" class="btn btn-primary" data-import-code>불러오기</button>' +
      '<button type="button" class="btn btn-soft" data-import-file>📂 JSON 파일 선택</button>' +
      '<input type="file" id="importFileInput" accept=".json,application/json,text/plain" style="display:none"></div>' +
      '<p class="note">불러오면 이 기기의 지금 루틴·포인트가 입력한 내용으로 바뀌어요.</p></div>' +
      '<div class="panel"><h3>🧹 데이터</h3><div class="chip-row"><button type="button" class="btn btn-sm btn-danger-soft" data-reset-all>샘플(기본) 데이터로 되돌리기</button></div></div>';
  }

  function settingsDisplayHTML() {
    var s = state.settings;
    return '<div class="panel"><h3>🔊 소리 · 음성 안내</h3>' +
      '<label class="check"><input type="checkbox" data-set="sound"' + (s.sound ? ' checked' : '') + '><span>소리 켜기 (차임벨 · 완료 축하음 · 엄마 일정 알림음)</span></label>' +
      '<label class="check"><input type="checkbox" data-set="tts"' + (s.tts ? ' checked' : '') + '><span>짧은 게임 음성 안내 (예: "레츠고!", "클리어!", "허리업!")</span></label>' +
      '<p class="note">아이패드는 화면을 한 번 톡 누른 뒤부터 소리가 나요. 위쪽 🔊 버튼으로 언제든 한 번에 끌 수 있어요.</p></div>' +
      '<div class="panel"><h3>🌙 야간 수면 시계</h3>' +
      '<label class="check"><input type="checkbox" data-set="nightAuto"' + (s.nightAuto ? ' checked' : '') + '><span>정해진 시간에 자동으로 어두운 시계로 바뀌어요</span></label>' +
      '<div class="row"><label class="fld inline"><span>시작 (HH:MM)</span><input type="text" maxlength="5" value="' + esc(s.nightStart) + '" data-set="nightStart" style="width:64px"></label>' +
      '<label class="fld inline"><span>종료 (HH:MM)</span><input type="text" maxlength="5" value="' + esc(s.nightEnd) + '" data-set="nightEnd" style="width:64px"></label>' +
      '<button type="button" class="btn btn-soft btn-sm" data-night-toggle>' + (isNightNow() ? '☀️ 지금 밝게 보기' : '🌙 지금 야간 모드로 보기') + '</button></div>' +
      '<p class="note">밤에는 은은한 큰 시계만 보여요. 화면을 톡 누르면 30초 동안 밝아져요.</p></div>' +
      '<div class="panel"><h3>💡 아이패드를 거실 시계로 오래 쓰기</h3>' +
      '<ul class="tips wake-tips">' +
      '<li><b>설정 → 디스플레이 및 밝기 → 자동 잠금 → 안 함</b></li>' +
      '<li>충전기를 꽂고 <b>Safari에서 홈 화면에 추가</b>한 아이콘으로 열면 주소창 없이 풀화면으로 떠요.</li>' +
      '<li>iOS 9 Safari는 화면 켜짐 유지(Wake Lock)를 지원하지 않아요. 위 자동 잠금 설정을 꺼 주세요.</li>' +
      '</ul></div>' +
      '<div class="panel"><h3>ℹ️ 앱 정보</h3><p class="note">우리집 가족 대시보드 · ' + APP_VERSION + ' · @twoai_mom<br>모든 가족 정보는 이 기기 브라우저(localStorage)에만 저장돼요. 공개 주소에 개인 정보가 담기지 않아요.</p></div>';
  }

  function handleSettingValue(t) {
    var kf = attr(t, 'data-kf'), rf = attr(t, 'data-rf'), sf = attr(t, 'data-sf'), spf = attr(t, 'data-spf');
    var mf = attr(t, 'data-mf'), ff = attr(t, 'data-ff'), df = attr(t, 'data-df'), setk = attr(t, 'data-set');
    if (kf !== null) {
      var kid = kidById(attr(t, 'data-kid'));
      if (kid) { kid[kf] = String(t.value || '').slice(0, 20); return true; }
    } else if (rf !== null) {
      var kid2 = kidById(attr(t, 'data-kid'));
      var r = kid2 && findById(kid2.routines, attr(t, 'data-rid'));
      if (r) {
        if (rf === 'min') r.min = Math.max(1, Math.min(600, parseInt(t.value || '10', 10) || 10));
        else if (rf === 'time') r.time = normTime(t.value);
        else r[rf] = String(t.value || '').slice(0, 24);
        return true;
      }
    } else if (sf !== null) {
      var kid3 = kidById(attr(t, 'data-kid'));
      var x = kid3 && findById(kid3.schedule, attr(t, 'data-sid'));
      if (x) { x[sf] = sf === 'time' ? normTime(t.value) : String(t.value || '').slice(0, 30); return true; }
    } else if (spf !== null) {
      var row = supRowRef(attr(t, 'data-kid'), attr(t, 'data-spid'));
      if (row) {
        if (spf === 'label') row.label = String(t.value || '').trim().slice(0, 12) || '메모';
        else if (SUPPLY_DAYS.indexOf(spf) >= 0) row[spf] = String(t.value || '').trim().slice(0, 24);
        return true;
      }
    } else if (mf !== null) {
      var it = findById(state.momItems, attr(t, 'data-mid'));
      if (it) {
        if (mf === 'time') it.time = normTime(t.value);
        else if (mf === 'remindBefore') it.remindBefore = Math.max(0, Math.min(180, parseInt(t.value || '0', 10) || 0));
        else if (mf === 'category') { if (MOM_CATEGORIES.indexOf(t.value) >= 0) it.category = t.value; }
        else if (mf === 'note') it.note = String(t.value || '').slice(0, 80);
        else if (mf === 'title') it.title = String(t.value || '').slice(0, 30);
        return true;
      }
    } else if (ff !== null) {
      state.family[ff] = String(t.value || '').slice(0, 200); return true;
    } else if (df !== null) {
      var dd = findById(state.family.ddays, attr(t, 'data-did'));
      if (dd) { dd[df] = String(t.value || '').slice(0, 24); return true; }
    } else if (setk !== null) {
      if (t.type === 'checkbox') state.settings[setk] = !!t.checked;
      else if (setk === 'pointsPerDone') state.settings[setk] = Math.max(1, Math.min(100, parseInt(t.value || '10', 10) || 10));
      else if (setk === 'nightStart' || setk === 'nightEnd') state.settings[setk] = normTime(t.value);
      else state.settings[setk] = t.value;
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
    var kid = { id: uid('k'), name: '아이 ' + (state.kids.length + 1), call: '', age: '', avatar: av, color: color, points: 0, routines: [], schedule: [] };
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

  function packState() {
    var kids = [], sp = [];
    for (var i = 0; i < state.kids.length; i++) {
      var k = state.kids[i];
      var rr = [], ss = [];
      for (var r = 0; r < k.routines.length; r++) rr.push([k.routines[r].time, k.routines[r].title, parseInt(k.routines[r].min, 10) || 10, k.routines[r].doneOn || '']);
      for (var s = 0; s < (k.schedule || []).length; s++) ss.push([k.schedule[s].time, k.schedule[s].text]);
      kids.push({ n: k.name, c: k.call || '', g: k.age || '', av: k.avatar || '', co: k.color || 'butter', p: k.points || 0, r: rr, s: ss });
      var rows = (state.supplies && state.supplies[k.id]) || [];
      var spr = [];
      for (var q = 0; q < rows.length; q++) spr.push([rows[q].label, rows[q].mon || '', rows[q].tue || '', rows[q].wed || '', rows[q].thu || '', rows[q].fri || '']);
      sp.push(spr);
    }
    var mom = [];
    for (var m = 0; m < state.momItems.length; m++) {
      var it = state.momItems[m];
      var rd = it.repeatDays === 'all' ? 'a' : (Object.prototype.toString.call(it.repeatDays) === '[object Array]' ? it.repeatDays.join('') : 'a');
      mom.push([it.time, it.title, it.category, Math.max(0, Math.round(parseInt(it.remindBefore, 10) || 0)), rd, it.note || '', it.doneOn || '']);
    }
    var dd = [];
    for (var d = 0; d < state.family.ddays.length; d++) { var x = state.family.ddays[d]; dd.push([x.emoji || '📌', x.label, x.date]); }
    return {
      v: 1, u: state.meta.updatedAt || Date.now(),
      kids: kids,
      f: { m: state.family.memo || '', d: dd },
      mom: mom,
      sp: sp,
      st: {
        p: parseInt(state.settings.pointsPerDone, 10) || 10, r: state.settings.resetDaily ? 1 : 0,
        so: state.settings.sound ? 1 : 0, tt: state.settings.tts ? 1 : 0,
        na: state.settings.nightAuto ? 1 : 0, ns: state.settings.nightStart, ne: state.settings.nightEnd
      }
    };
  }

  function unpackState(o) {
    if (!o || Object.prototype.toString.call(o.kids) !== '[object Array]' || !o.kids.length) throw new Error('내용이 비어 있어요');
    var out = makeDefaultState();
    out.kids = [];
    var nk = Math.min(4, o.kids.length);
    for (var i = 0; i < nk; i++) {
      var k = o.kids[i] || {};
      var rs = [], ss = [];
      var kr = Object.prototype.toString.call(k.r) === '[object Array]' ? k.r : [];
      for (var a = 0; a < kr.length; a++) {
        var r = kr[a] || [];
        rs.push({ id: uid('r'), time: normTime(r[0]), title: String(r[1] || '루틴').slice(0, 40), min: Math.max(1, Math.min(600, Math.round(parseInt(r[2], 10) || 10))), doneOn: r[3] || null });
      }
      var ks = Object.prototype.toString.call(k.s) === '[object Array]' ? k.s : [];
      for (var b = 0; b < ks.length; b++) {
        var x = ks[b] || [];
        ss.push({ id: uid('s'), time: normTime(x[0]), text: String(x[1] || '').slice(0, 40) });
      }
      out.kids.push({
        id: uid('k'), name: String(k.n || '아이').slice(0, 20), call: String(k.c || '').slice(0, 10), age: String(k.g || '').slice(0, 14),
        avatar: String(k.av || '🐰').slice(0, 4), color: KID_COLORS[k.co] ? k.co : KID_COLOR_KEYS[i % 4],
        points: Math.max(0, Math.round(parseInt(k.p, 10) || 0)), routines: rs, schedule: ss
      });
    }
    out.family.memo = String((o.f && o.f.m) || '').slice(0, 300);
    out.family.ddays = [];
    var fd = (o.f && Object.prototype.toString.call(o.f.d) === '[object Array]') ? o.f.d : [];
    for (var d = 0; d < fd.length; d++) { var d0 = fd[d] || []; out.family.ddays.push({ id: uid('d'), emoji: String(d0[0] || '📌').slice(0, 4), label: String(d0[1] || '기념일').slice(0, 24), date: String(d0[2] || '') }); }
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
        out.momItems.push(normMomItem({ time: mm[0], title: mm[1], category: mm[2], remindBefore: mm[3], repeatDays: rd, note: mm[5], done: !!mm[6], doneOn: mm[6] || null }));
      }
    }
    out.supplies = {};
    var sampleSup = defaultSampleSupplies();
    for (var q = 0; q < out.kids.length; q++) {
      var kid = out.kids[q];
      var src = (o.sp && Object.prototype.toString.call(o.sp[q]) === '[object Array]') ? o.sp[q] : null;
      if (src && src.length) {
        var rows = [];
        for (var t = 0; t < Math.min(src.length, SUPPLY_MAX_ROWS); t++) {
          var row = src[t];
          if (Object.prototype.toString.call(row) === '[object Array]') rows.push(normSupplyRow({ label: row[0], mon: row[1], tue: row[2], wed: row[3], thu: row[4], fri: row[5] }));
          else rows.push(normSupplyRow(row));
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
      nightAuto: st.na !== 0, nightStart: normTime(st.ns || '22:00'), nightEnd: normTime(st.ne || '07:00')
    });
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
    if (s.charAt(0) === '{') return unpackState(JSON.parse(s));
    var m = /[#&?]s=([^&\s]+)/.exec(s);
    if (m && /https?:\/\//i.test(s)) s = m[1];
    try { s = decodeURIComponent(s); } catch (e28) {}
    return decodeShare(s);
  }
  function applyIncomingState(ns) {
    var dev = state.meta.deviceId;
    ns.meta.deviceId = dev;
    ns.meta.updatedAt = Math.max(Date.now(), (parseInt(ns.meta.updatedAt, 10) || 0) + 1);
    ns.running = {};
    ns.ui.nightOverride = state.ui.nightOverride;
    state = ns;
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
  var sync = { room: '', status: 'off', lastOk: 0, lastError: '', pushTimer: null, pollTimer: null, getting: false, pushing: false, queued: false, pending: null, needInitial: false };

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
    return JSON.stringify({ v: 1, rev: state.meta.updatedAt || Date.now(), by: state.meta.deviceId, data: data });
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
    return '⚠️ 동기화 오류';
  }
  function syncUpdateBadge() {
    var b = id('syncBadge');
    if (b) {
      if (!sync.room) b.hidden = true;
      else {
        b.hidden = false;
        removeClass(b, 'syncing'); removeClass(b, 'offline'); removeClass(b, 'error');
        if (sync.status === 'syncing' || sync.status === 'pending') addClass(b, 'syncing');
        else if (sync.status === 'offline') addClass(b, 'offline');
        else if (sync.status === 'error') addClass(b, 'error');
        var ico = qs('.sb-ico', b), txt = qs('.sb-txt', b);
        if (ico) ico.textContent = (sync.status === 'error') ? '⚠️' : '☁️';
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

  function syncApplyRemote(remote) {
    if (syncIsEditing()) { sync.pending = remote; sync.status = 'pending'; syncUpdateBadge(); return false; }
    try {
      if (!remote || !remote.data || typeof remote.data !== 'object') return false;
      var ns = normalizeState(JSON.parse(JSON.stringify(remote.data)));
      ns.meta.deviceId = state.meta.deviceId;
      ns.meta.updatedAt = Math.max(parseInt(remote.rev, 10) || 0, parseInt(state.meta.updatedAt, 10) || 0) || Date.now();
      ns.running = state.running || {};
      ns.ui.nightOverride = state.ui.nightOverride;
      ns.ui.suppliesCollapsed = state.ui.suppliesCollapsed;
      var keepTab = state.ui.activeTab;
      if (keepTab === 'mom' || keepTab === 'family' || findById(ns.kids, keepTab)) {
        ns.ui.activeTab = keepTab;
        ns.ui.lastTab = state.ui.lastTab || keepTab;
      }
      state = ns;
      clearMap(timeupKeys);
      clearMap(pausedAt);
      saveLocal();
      renderAll();
      if (settingsUI.open) renderSettingsTab(true);
      sync.pending = null;
      sync.status = 'ok'; sync.lastOk = Date.now(); sync.lastError = '';
      syncUpdateBadge();
      toast('☁️ 다른 기기에서 바뀐 내용을 받았어요!');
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
          if (initial) {
            if (!fromMe && rrev !== lrev) { syncApplyRemote(j); }
            else { sync.lastOk = Date.now(); sync.status = 'ok'; sync.lastError = ''; syncUpdateBadge(); }
          } else if (rrev > lrev && !fromMe) {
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
  function syncPush() {
    if (!sync.room) return;
    if (sync.pushTimer) { clearTimeout(sync.pushTimer); sync.pushTimer = null; }
    if (sync.pushing) { sync.queued = true; return; }
    sync.pushing = true;
    sync.status = 'syncing'; syncUpdateBadge();
    var xhr;
    try { xhr = new XMLHttpRequest(); } catch (eS8) { sync.pushing = false; sync.status = 'offline'; syncUpdateBadge(); return; }
    var done = false;
    function after(result) {
      if (done) return; done = true;
      if (result === 'ok') { sync.lastOk = Date.now(); sync.lastError = ''; sync.status = 'ok'; }
      else if (result === 'offline') { sync.status = 'offline'; }
      sync.pushing = false;
      syncUpdateBadge();
      if (sync.queued) { sync.queued = false; syncPush(); return; }
      syncFlushPending();
    }
    try {
      xhr.open('PUT', syncStateUrl(), true);
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.timeout = 12000;
      xhr.onreadystatechange = function () {
        if (xhr.readyState !== 4 || done) return;
        if (xhr.status >= 200 && xhr.status < 300) after('ok');
        else if (xhr.status === 0) after('offline');
        else {
          sync.lastError = (xhr.status === 401 || xhr.status === 403) ? ('권한 거부 (' + xhr.status + ') — Firebase 규칙을 확인해 주세요') : ('저장 실패 (' + xhr.status + ')');
          sync.status = 'error';
          after('err');
        }
      };
      xhr.onerror = function () { after('offline'); };
      xhr.ontimeout = function () { after('offline'); };
      xhr.send(syncPayloadJSON());
    } catch (eS9) { sync.pushing = false; sync.status = 'offline'; syncUpdateBadge(); }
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
    sync.status = 'off'; sync.pending = null; sync.lastError = '';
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

  /* ---------------- tick ---------------- */
  function tick(force) {
    var now = new Date();
    var tk = todayKey(now);
    var rerender = !!force;
    if (tk !== lastDayKey) {
      lastDayKey = tk;
      clearMap(timeupKeys);
      if (syncMomDoneDay(tk)) { saveLocal(); syncSchedulePush(); }
      rerender = true;
      renderFamilyBar();
    }
    var minKey = tk + ' ' + now.getHours() + ':' + now.getMinutes();
    if (minKey !== lastMinKey) { lastMinKey = minKey; rerender = true; }
    if (rerender) {
      renderBoard();
      renderFamilyPanel();
      renderMomPanel();
      renderFamilyBar();
      var spEl = id('suppliesPanel');
      if (spEl && attr(spEl, 'data-daykey') !== tk && !supEdit) renderSupplies();
    }

    var hm = pad2(now.getHours()) + ':' + pad2(now.getMinutes());
    var sc = ':' + pad2(now.getSeconds());
    var ehm = id('clockHM'), esec = id('clockSec'), edt = id('clockDate');
    if (ehm && ehm.textContent !== hm) ehm.textContent = hm;
    if (esec && esec.textContent !== sc) esec.textContent = sc;
    var dstr = fmtDate(now);
    if (edt && edt.textContent !== dstr) edt.textContent = dstr;
    var nhm = id('nightHM'), nsc = id('nightSec'), ndt = id('nightDate');
    if (nhm && nhm.textContent !== hm) nhm.textContent = hm;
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
    } else if (state.ui.activeTab === 'mom') {
      var back = (state.ui.lastTab && kidById(state.ui.lastTab)) ? state.ui.lastTab : (state.kids[0] ? state.kids[0].id : 'k1');
      state.ui.activeTab = back;
    }
    saveLocal();
    renderTabs();
    renderBoard();
    renderFamilyBar();
    renderFamilyPanel();
    renderMomPanel();
    updateDynamic(new Date());
  }

  function updateSoundBtn() {
    var b = id('btnSound');
    if (!b) return;
    var on = !!state.settings.sound;
    b.innerHTML = '<span class="tb-ico">' + (on ? '🔊' : '🔇') + '</span><span class="tb-txt">' + (on ? '소리' : '꺼짐') + '</span>';
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.setAttribute('aria-label', on ? '소리 끄기' : '소리 켜기');
    b.title = on ? '소리 끄기' : '소리 켜기';
    toggleClass(b, 'off', !on);
  }

  /* ---------------- events ---------------- */
  function onFirstTouch() {
    unlockMediaOnce();
    ensureAudio();
  }

  function bindEvents() {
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
    id('btnSound').addEventListener('click', function () {
      state.settings.sound = !state.settings.sound;
      saveLocal();
      updateSoundBtn();
      if (state.settings.sound) { ensureAudio(); chime('start'); }
      if (settingsUI.open && settingsUI.tab === 'display') renderSettingsTab(true);
    });

    id('nightOverlay').addEventListener('click', function () {
      nightPeekUntil = Date.now() + 30000;
      updateNight(new Date());
    });

    id('kidTabs').addEventListener('click', function (e) {
      var b = closestEl(e.target, 'button[data-tab]');
      if (!b) return;
      var tab = attr(b, 'data-tab');
      if (state.ui.activeTab !== 'mom' && state.ui.activeTab !== 'family') state.ui.lastTab = state.ui.activeTab;
      state.ui.activeTab = tab;
      saveLocal();
      renderTabs();
      renderBoard();
      renderFamilyPanel();
      renderMomPanel();
      renderFamilyBar();
      updateDynamic(new Date());
    });

    id('modeBar').addEventListener('click', function (e) {
      var b = closestEl(e.target, 'button[data-mode]');
      if (!b) return;
      setMode(attr(b, 'data-mode'));
    });

    id('familyBar').addEventListener('click', function (e) {
      var b = closestEl(e.target, '[data-open-mom]');
      if (!b) return;
      setMode('mom');
    });

    id('momPanel').addEventListener('click', function (e) {
      var btn = closestEl(e.target, 'button');
      if (!btn) return;
      if (hasAttr(btn, 'data-mom-preview')) { previewMomAlert(); return; }
      if (hasAttr(btn, 'data-mom-add')) { openMomEdit(null); return; }
      var doneId = attr(btn, 'data-mom-done'); if (doneId) { toggleMomDone(doneId); return; }
      var editId = attr(btn, 'data-mom-edit'); if (editId) { openMomEdit(editId); return; }
      var delId = attr(btn, 'data-mom-del'); if (delId) { deleteMomItem(delId); return; }
    });

    id('momAlertOk').addEventListener('click', hideMomAlertCard);
    id('momAlertSnooze').addEventListener('click', function () {
      if (momAlertCur) addMomSnooze(momAlertCur.id, MOM_SNOOZE_MIN);
      hideMomAlertCard();
      toast('⏰ 5분 뒤에 다시 알려드릴게요');
    });

    id('momEditClose').addEventListener('click', closeMomEdit);
    id('momEditModal').addEventListener('click', function (e) { if (e.target && e.target.id === 'momEditModal') closeMomEdit(); });
    var meb = id('momEditBody');
    meb.addEventListener('input', function (e) {
      var desc = id('momEditDesc');
      if (desc) desc.textContent = momEditDesc();
      var tg = e.target;
      if (tg && tg.getAttribute && attr(tg, 'data-mf') === 'remindBefore') {
        var v = Math.max(0, Math.min(180, parseInt(tg.value || '0', 10) || 0));
        var qb = qsa('.mom-quick [data-mom-quick]', meb);
        for (var i = 0; i < qb.length; i++) toggleClass(qb[i], 'on', parseInt(attr(qb[i], 'data-mom-quick'), 10) === v);
      }
    });
    meb.addEventListener('change', function () {
      var desc = id('momEditDesc');
      if (desc) desc.textContent = momEditDesc();
    });
    meb.addEventListener('click', function (e) {
      var b = closestEl(e.target, 'button');
      if (!b) return;
      var quick = attr(b, 'data-mom-quick');
      if (quick !== null) {
        var inp = qs('[data-mf="remindBefore"]', meb);
        if (inp) inp.value = quick;
        var qb = qsa('.mom-quick [data-mom-quick]', meb);
        for (var i = 0; i < qb.length; i++) toggleClass(qb[i], 'on', qb[i] === b);
        var desc = id('momEditDesc');
        if (desc) desc.textContent = momEditDesc();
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
      var editBtn = closestEl(e.target, '[data-edit-kid]');
      if (editBtn) { openSettings('kids', attr(editBtn, 'data-edit-kid')); return; }
      var btn = closestEl(e.target, 'button[data-act]');
      if (!btn) return;
      var col = closestEl(btn, '.kidcol'), li = closestEl(btn, '.rt');
      if (!col || !li) return;
      if (attr(btn, 'data-act') === 'done') toggleDone(attr(col, 'data-kid'), attr(li, 'data-rid'), btn);
      else if (attr(btn, 'data-act') === 'start') toggleStart(attr(col, 'data-kid'), attr(li, 'data-rid'));
    });

    id('familyPanel').addEventListener('click', function (e) {
      var b = closestEl(e.target, '[data-open-settings]');
      if (!b) return;
      openSettings(attr(b, 'data-open-settings'));
    });

    var sup = id('suppliesPanel');
    sup.addEventListener('click', function (e) {
      var tog = closestEl(e.target, '[data-sup-toggle]');
      if (tog) { state.ui.suppliesCollapsed = !state.ui.suppliesCollapsed; saveLocal(); renderSupplies(); return; }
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
    });
    sup.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ' && e.keyCode !== 13 && e.keyCode !== 32) return;
      var cell = closestEl(e.target, '.sup-cell');
      if (!cell || closestEl(e.target, '.sup-input')) return;
      if (e.preventDefault) e.preventDefault();
      openSupEditor(cell, 'cell', attr(cell, 'data-kid'), attr(cell, 'data-sid'), attr(cell, 'data-day'));
    });

    id('settingsClose').addEventListener('click', closeSettings);
    id('settingsModal').addEventListener('click', function (e) { if (e.target && e.target.id === 'settingsModal') closeSettings(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' || e.keyCode === 27) {
        if (!id('momEditModal').hidden) { closeMomEdit(); return; }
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
      if (!handleSettingValue(t)) return;
      touch();
      softRefresh();
      if (t.tagName === 'SELECT' || t.type === 'checkbox') renderSettingsTab(true);
    });

    body.addEventListener('click', function (e) {
      var btn = closestEl(e.target, 'button');
      if (!btn) return;
      var kidId = attr(btn, 'data-kid') || settingsUI.kidId;
      var selKid = attr(btn, 'data-sel-kid');
      if (selKid) { settingsUI.kidId = selKid; renderSettingsTab(); return; }
      if (hasAttr(btn, 'data-add-kid')) { addKid(); return; }
      var setColor = attr(btn, 'data-set-color');
      if (setColor) { var k0 = kidById(attr(btn, 'data-kid')); if (k0) { k0.color = setColor; touch(); softRefresh(); renderSettingsTab(true); } return; }
      var resetPoints = attr(btn, 'data-reset-points');
      if (resetPoints) { var k1 = kidById(resetPoints); if (k1) { k1.points = 0; touch(); softRefresh(); renderSettingsTab(true); } return; }
      if (hasAttr(btn, 'data-add-routine')) {
        var k2 = kidById(kidId); if (!k2) return;
        k2.routines.push({ id: uid('r'), time: '09:00', title: '새 루틴', min: 10, doneOn: null });
        touch(); softRefresh(); renderSettingsTab(true); return;
      }
      var delRoutine = attr(btn, 'data-del-routine');
      if (delRoutine) {
        var k3 = kidById(attr(btn, 'data-kid')); if (!k3) return;
        var outR = [];
        for (var i = 0; i < k3.routines.length; i++) { if (k3.routines[i].id !== delRoutine) outR.push(k3.routines[i]); }
        k3.routines = outR;
        if (state.running[k3.id] && state.running[k3.id].rid === delRoutine) delete state.running[k3.id];
        touch(); softRefresh(); renderSettingsTab(true); return;
      }
      if (hasAttr(btn, 'data-add-sched')) {
        var k4 = kidById(kidId); if (!k4) return;
        k4.schedule.push({ id: uid('s'), time: '09:00', text: '' });
        touch(); softRefresh(); renderSettingsTab(true); return;
      }
      var delSched = attr(btn, 'data-del-sched');
      if (delSched) {
        var k5 = kidById(attr(btn, 'data-kid')); if (!k5) return;
        var outS = [];
        for (var j = 0; j < k5.schedule.length; j++) { if (k5.schedule[j].id !== delSched) outS.push(k5.schedule[j]); }
        k5.schedule = outS;
        touch(); softRefresh(); renderSettingsTab(true); return;
      }
      if (hasAttr(btn, 'data-add-srow')) { addSupplyRow(kidId); return; }
      var delSrow = attr(btn, 'data-del-srow');
      if (delSrow) { deleteSupplyRow(attr(btn, 'data-kid'), delSrow); return; }
      if (hasAttr(btn, 'data-add-mom')) {
        state.momItems.push({ id: uid('m'), time: '09:00', title: '새 일정', category: '일정', remindBefore: 10, repeatDays: 'all', done: false, doneOn: null, note: '' });
        touch(); softRefresh(); renderSettingsTab(true); return;
      }
      var delMom = attr(btn, 'data-del-mom');
      if (delMom) {
        var outM = [];
        for (var m = 0; m < state.momItems.length; m++) { if (state.momItems[m].id !== delMom) outM.push(state.momItems[m]); }
        state.momItems = outM;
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
        delete state.running[delKid];
        if (state.supplies) delete state.supplies[delKid];
        if (state.ui.activeTab === delKid) state.ui.activeTab = state.kids[0].id;
        settingsUI.kidId = state.kids[0].id;
        touch(); renderAll(); renderSettingsTab(); return;
      }
      if (hasAttr(btn, 'data-add-dday')) {
        state.family.ddays.push({ id: uid('d'), emoji: '📌', label: '새 기념일', date: '' });
        touch(); softRefresh(); renderSettingsTab(true); return;
      }
      var delDday = attr(btn, 'data-del-dday');
      if (delDday) {
        var outD = [];
        for (var d2 = 0; d2 < state.family.ddays.length; d2++) { if (state.family.ddays[d2].id !== delDday) outD.push(state.family.ddays[d2]); }
        state.family.ddays = outD;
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
        state = makeDefaultState();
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
    document.addEventListener('mousedown', onFirstTouch, true);

    window.addEventListener('storage', function (e) {
      if (e.key === STORAGE_KEY && e.newValue) {
        try { state = normalizeState(JSON.parse(e.newValue)); renderAll(); } catch (err) {}
      }
    });
  }

  /* ---------------- init ---------------- */
  function init() {
    loadState();
    weather = loadWeatherCache();
    preloadVoiceClips();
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
