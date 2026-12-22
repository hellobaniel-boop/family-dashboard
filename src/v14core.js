/* ============================================================
   우리집 가족 대시보드 V1.4 · 공용 코어 (ES5 전용)
   - index.html(최신 기기)과 ipad.html(iPad 3 · iOS 9.3.2)가 함께 쓰는 순수 로직 모음
   - 루틴 3분류(아침/저녁/요일) + 요일 예외 + 방학 · 임시 일정 합성
   - 날짜별 완료 기록(completionsByDate) · 누적 포인트 유지
   - 12시간 동그리 교육용 시계 SVG (바깥 5분 숫자 · 1분 점 눈금 · 안쪽 1~12시 · 순수 아날로그 시침/분침)
   - PIN 해시(SHA-256 + 솔트) · 연결 코드 생성 · 항목 단위 LWW 상태 병합
   ============================================================ */
(function (global) {
  'use strict';
  var FD = {};

  var DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  var DAY_KO = { mon: '월', tue: '화', wed: '수', thu: '목', fri: '금', sat: '토', sun: '일' };
  var DAY_BY_INDEX = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  var MODES = ['auto', 'weekday', 'weekend', 'vacation'];
  var MODE_KO = { auto: '자동', weekday: '평일 모드', weekend: '주말 모드', vacation: '방학 모드' };
  var CATS = ['학교', '학원', '생활', '학습', '수면'];
  var CAT_COLORS = { '학교': '#C5B9E4', '학원': '#F2B8A6', '생활': '#F6DA7F', '학습': '#AED5C4', '수면': '#A6BBDD' };
  var CAT_DEEP = { '학교': '#5B4B99', '학원': '#9C4F38', '생활': '#8A6A1F', '학습': '#2F654F', '수면': '#3E5680' };
  var SOURCE_KO = { morning: '아침 루틴', evening: '저녁 루틴', day: '요일 루틴', vacation: '방학 루틴', temp: '임시 일정' };
  /* 바깥 5분 숫자 색 리듬 (딥톤 · 5색 순환) — 차분한 파스텔/딥톤 팔레트 */
  var MIN_COLORS = ['#1E3D2E', '#C2553B', '#2C7A5E', '#6B57AB', '#A9761A'];

  FD.DAY_KEYS = DAY_KEYS;
  FD.DAY_KO = DAY_KO;
  FD.MODES = MODES;
  FD.MODE_KO = MODE_KO;
  FD.CATS = CATS;
  FD.CAT_COLORS = CAT_COLORS;
  FD.CAT_DEEP = CAT_DEEP;
  FD.SOURCE_KO = SOURCE_KO;
  FD.MIN_COLORS = MIN_COLORS;

  /* ---------------- 기본 helpers ---------------- */
  function pad2(n) { n = Number(n) || 0; return n < 10 ? '0' + n : String(n); }
  function toMin(t) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(t || ''));
    if (!m) return 0;
    return Math.min(23, parseInt(m[1], 10)) * 60 + Math.min(59, parseInt(m[2], 10));
  }
  function normTime(t) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(t == null ? '' : t).replace(/^\s+|\s+$/g, ''));
    if (!m) return '09:00';
    return pad2(Math.min(23, parseInt(m[1], 10))) + ':' + pad2(Math.min(59, parseInt(m[2], 10)));
  }
  function clampNum(v, lo, hi) { v = Number(v); if (isNaN(v)) v = lo; if (v < lo) v = lo; if (v > hi) v = hi; return v; }
  function trimStr(s) { return String(s == null ? '' : s).replace(/^\s+|\s+$/g, ''); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function randId(p) { return p + Math.random().toString(36).slice(2, 8); }
  function todayKey(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function dateFromKey(k) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(k || ''));
    if (!m) return new Date();
    return new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
  }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function dayKeyOfDate(d) { return DAY_BY_INDEX[(d || new Date()).getDay()]; }
  function keyOfDay(kid, key) { return kid + '|' + key; }
  function shortMD(d) { return (d.getMonth() + 1) + '/' + d.getDate(); }

  /* 이번 주 월요일 시작 7일 (표: 월~일) */
  function weekDates(now) {
    now = now || new Date();
    var today = todayKey(now);
    var back = (now.getDay() + 6) % 7;
    var mon = addDays(now, -back);
    var out = [];
    for (var i = 0; i < 7; i++) {
      var d = addDays(mon, i);
      var k = todayKey(d);
      out.push({ dayKey: DAY_KEYS[i], ko: DAY_KO[DAY_KEYS[i]], dateKey: k, short: shortMD(d), dayNum: d.getDate(), isToday: k === today, date: d });
    }
    return out;
  }

  /* ---------------- 분류 추론 ---------------- */
  function inferCategory(title) {
    var t = String(title || '');
    if (/(수면|취침|낮잠|잠들|잘\s*자)/.test(t) || t === '자기') return '수면';
    if (/(숙제|공부|독서|그림책|책|읽|단어|문제집|복습|예습|학습|연산)/.test(t)) return '학습';
    if (/(학교|등교|등원|하교|하원|방과후)/.test(t)) return '학교';
    if (/(학원|수업|과외|영어|수학|피아노|태권도|미술|발레|체육)/.test(t)) return '학원';
    return '생활';
  }
  function normCategory(c, title) {
    if (CATS.indexOf(c) >= 0) return c;
    return inferCategory(title);
  }

  /* ---------------- 루틴 데이터 모델 (schemaVersion 2) ----------------
     kid.plan = {
       morning: [src], evening: [src], vacation: [src],
       days: { mon: [src], tue: [src], (…) sun: [src] },
       exceptions: { mon: { [sourceId]: { skip:true, time, title, min, u } }, (…다른 요일) }
     }
     src = { id, time, title, min, category, linkedSupplyId, u }
     - id(sourceId)는 요일 복제 시에도 같을 수 있음(완료는 날짜별 기록이라 충돌 없음)
     - linkedSupplyId: '하루일정&준비물' 준비물 줄과 연결 → 이중 표시·이중 완료 방지
     kid.tempItems = [ { id, date:'YYYY-MM-DD', time, title, min, category, u } ]
     kid.completionsByDate = { 'YYYY-MM-DD': { [sourceId]: ts } }
     kid.unchecksByDate = { 'YYYY-MM-DD': { [sourceId]: ts } }
  */
  function newSourceItem(over) {
    over = over || {};
    var title = String(over.title == null ? '새 루틴' : over.title).slice(0, 40);
    return {
      id: over.id || randId('r'),
      time: normTime(over.time || '09:00'),
      title: title,
      min: clampNum(over.min == null ? 10 : over.min, 1, 600),
      category: normCategory(over.category, title),
      linkedSupplyId: String(over.linkedSupplyId || ''),
      u: +over.u || Date.now()
    };
  }
  function normSourceItem(x) { return newSourceItem(x || {}); }

  function newPlan() {
    return { morning: [], evening: [], days: { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] }, vacation: [], exceptions: {} };
  }
  function normException(ex) {
    ex = ex || {};
    var o = {};
    if (ex.skip) o.skip = true;
    if (ex.cleared) o.cleared = true;
    if (ex.time !== undefined && ex.time !== '') o.time = normTime(ex.time);
    if (ex.title !== undefined) o.title = String(ex.title).slice(0, 40);
    if (ex.min !== undefined && ex.min !== '') o.min = clampNum(ex.min, 1, 600);
    o.u = +ex.u || 0;
    return o;
  }
  function normPlan(p) {
    var out = newPlan();
    p = p || {};
    var secs = ['morning', 'evening', 'vacation'];
    for (var s = 0; s < secs.length; s++) {
      var arr = p[secs[s]];
      if (Array.isArray(arr)) {
        for (var i = 0; i < arr.length; i++) out[secs[s]].push(normSourceItem(arr[i]));
      }
    }
    if (p.days && typeof p.days === 'object') {
      for (var d = 0; d < 7; d++) {
        var k = DAY_KEYS[d];
        var list = p.days[k];
        if (Array.isArray(list)) {
          for (var j = 0; j < list.length; j++) out.days[k].push(normSourceItem(list[j]));
        }
      }
    }
    if (p.exceptions && typeof p.exceptions === 'object') {
      for (var d2 = 0; d2 < 7; d2++) {
        var k2 = DAY_KEYS[d2];
        var ex = p.exceptions[k2];
        if (!ex || typeof ex !== 'object') continue;
        out.exceptions[k2] = {};
        for (var id in ex) {
          if (Object.prototype.hasOwnProperty.call(ex, id)) out.exceptions[k2][id] = normException(ex[id]);
        }
      }
    }
    return out;
  }

  function normTempItem(x) {
    x = x || {};
    var title = String(x.title == null ? '임시 일정' : x.title).slice(0, 40);
    return {
      id: x.id || randId('t'),
      date: String(x.date || todayKey()).slice(0, 10),
      time: normTime(x.time || '09:00'),
      title: title,
      min: clampNum(x.min == null ? 10 : x.min, 1, 600),
      category: normCategory(x.category, title),
      linkedSupplyId: String(x.linkedSupplyId || ''),
      u: +x.u || Date.now()
    };
  }
  function normCompletionsMap(m) {
    var out = {};
    if (!m || typeof m !== 'object') return out;
    for (var d in m) {
      if (!Object.prototype.hasOwnProperty.call(m, d)) continue;
      if (!m[d] || typeof m[d] !== 'object') continue;
      out[d] = {};
      for (var id in m[d]) {
        if (Object.prototype.hasOwnProperty.call(m[d], id) && m[d][id]) out[d][id] = +m[d][id] || 1;
      }
    }
    return out;
  }

  /* V1.3 kid (routines 배열) → V2 plan 자동 분류 (유실 0)
     ~10:59 아침 공통 · 17:30~ 저녁 공통 · 그 외는 월~일 요일 루틴에 복제(V1.3의 매일 적용 동작 유지) */
  function migrateKidPlan(kid) {
    if (kid.plan && typeof kid.plan === 'object') return normPlan(kid.plan);
    var plan = newPlan();
    var rs = Array.isArray(kid.routines) ? kid.routines : [];
    for (var i = 0; i < rs.length; i++) {
      var r = rs[i] || {};
      var t = toMin(r.time);
      var src = newSourceItem({
        id: r.id || randId('r'), time: r.time, title: r.title, min: r.min,
        category: r.category, linkedSupplyId: r.linkedSupplyId, u: 1
      });
      if (t < 11 * 60) {
        plan.morning.push(src);
      } else if (t >= 17 * 60 + 30) {
        plan.evening.push(src);
      } else {
        for (var d = 0; d < 7; d++) plan.days[DAY_KEYS[d]].push(newSourceItem(src));
      }
      if (r.doneOn) {
        if (!kid.completionsByDate) kid.completionsByDate = {};
        if (!kid.completionsByDate[r.doneOn]) kid.completionsByDate[r.doneOn] = {};
        kid.completionsByDate[r.doneOn][src.id] = 1;
      }
    }
    return plan;
  }

  /* 정규화된 state를 V2로 올린다 (여러 번 호출해도 안전 · 기존 데이터 유실 없음) */
  function upgradeState(st) {
    if (!st) return st;
    var kids = Array.isArray(st.kids) ? st.kids : [];
    for (var i = 0; i < kids.length; i++) {
      var kid = kids[i];
      kid.plan = migrateKidPlan(kid);
      kid.tempItems = (Array.isArray(kid.tempItems) ? kid.tempItems : []).map(normTempItem);
      kid.completionsByDate = normCompletionsMap(kid.completionsByDate);
      kid.unchecksByDate = normCompletionsMap(kid.unchecksByDate);
      kid.u = +kid.u || 0;
      kid.pointsU = +kid.pointsU || 0;
      var sc = Array.isArray(kid.schedule) ? kid.schedule : [];
      for (var j = 0; j < sc.length; j++) { sc[j].u = +sc[j].u || 0; }
      kid.schedule = sc;
    }
    st.schemaVersion = 2;
    if (!st.supChecks || typeof st.supChecks !== 'object') st.supChecks = {};
    if (!st.supUnchecks || typeof st.supUnchecks !== 'object') st.supUnchecks = {};
    if (!st.tombstones || typeof st.tombstones !== 'object') st.tombstones = {};
    if (!st.notified || typeof st.notified !== 'object') st.notified = {};
    if (!st.settingsU || typeof st.settingsU !== 'object') st.settingsU = {};
    if (MODES.indexOf(st.settings && st.settings.scheduleMode) < 0) {
      if (st.settings) st.settings.scheduleMode = 'auto';
    }
    if (st.settings && !('pin' in st.settings)) st.settings.pin = null;
    return st;
  }

  /* ---------------- 모드 · 하루 합성 ---------------- */
  function resolveMode(dateKey, modeSetting) {
    var d = dateFromKey(dateKey);
    var isWeekend = (d.getDay() === 0 || d.getDay() === 6);
    var setting = MODES.indexOf(modeSetting) >= 0 ? modeSetting : 'auto';
    if (setting === 'auto') {
      return { setting: 'auto', mode: isWeekend ? 'weekend' : 'weekday', auto: true, isWeekend: isWeekend, label: (isWeekend ? '주말 모드' : '평일 모드') + ' · 자동' };
    }
    return { setting: setting, mode: setting, auto: false, isWeekend: isWeekend, label: MODE_KO[setting] };
  }

  function isCompleted(kid, id, dateKey) {
    var c = kid.completionsByDate && kid.completionsByDate[dateKey] && kid.completionsByDate[dateKey][id];
    if (!c) return false;
    var u = kid.unchecksByDate && kid.unchecksByDate[dateKey] && kid.unchecksByDate[dateKey][id];
    return !(u && u > c);
  }

  /* 오늘의 하루 루틴 = 아침(예외 반영) + 요일 루틴 + 저녁(예외 반영) + 임시 일정
     - 주말 모드: 토·일은 그 요일 루틴, 평일에 수동 전환하면 토요일 루틴을 씀
     - 평일 모드: 주말에 수동 전환하면 금요일 루틴을 씀
     - 방학 모드: 방학 루틴(plan.vacation)을 씀
     - sourceId 중복은 한 번만 표시(이중 표시 방지) */
  function synthesize(kid, dateKey, modeSetting) {
    var d = dateFromKey(dateKey);
    var actualKey = DAY_BY_INDEX[d.getDay()];
    var rm = resolveMode(dateKey, modeSetting);
    var plan = kid.plan || newPlan();
    var dayKey = actualKey;
    var dayList = [];
    if (rm.mode === 'vacation') {
      dayList = plan.vacation || [];
    } else if (rm.mode === 'weekend') {
      dayKey = (actualKey === 'sat' || actualKey === 'sun') ? actualKey : 'sat';
      dayList = plan.days[dayKey] || [];
    } else if (rm.mode === 'weekday') {
      dayKey = (actualKey === 'sat' || actualKey === 'sun') ? 'fri' : actualKey;
      dayList = plan.days[dayKey] || [];
    }
    var exAll = plan.exceptions && plan.exceptions[dayKey] ? plan.exceptions[dayKey] : {};
    var items = [];
    var seen = {};
    function pushItem(src, source, ex) {
      if (!src || !src.id) return;
      if (seen[src.id]) return; // 이중 표시 방지
      seen[src.id] = true;
      var time = src.time, title = src.title, min = src.min;
      if (ex) {
        if (ex.time) time = ex.time;
        if (ex.title !== undefined && ex.title !== '') title = ex.title;
        if (ex.min) min = ex.min;
      }
      var done = isCompleted(kid, src.id, dateKey);
      items.push({
        id: src.id, sourceId: src.id, time: normTime(time), title: String(title).slice(0, 40),
        min: clampNum(min, 1, 600), category: normCategory(src.category, title),
        linkedSupplyId: String(src.linkedSupplyId || ''),
        source: source, sourceLabel: source === 'day' ? (SOURCE_KO.day + ' · ' + DAY_KO[dayKey]) : SOURCE_KO[source],
        dayKey: dayKey, dateKey: dateKey, done: done, doneOn: done ? dateKey : null,
        adjusted: !!ex
      });
    }
    var i;
    var common = [['morning', plan.morning || []], ['evening', plan.evening || []]];
    for (var c = 0; c < common.length; c++) {
      var sec = common[c][0], list = common[c][1];
      for (i = 0; i < list.length; i++) {
        var ex = exAll[list[i].id];
        if (ex && ex.cleared) ex = null;
        if (ex && ex.skip) continue;
        pushItem(list[i], sec, ex || null);
      }
    }
    var daySrc = rm.mode === 'vacation' ? 'vacation' : 'day';
    for (i = 0; i < dayList.length; i++) pushItem(dayList[i], daySrc, null);
    var temps = Array.isArray(kid.tempItems) ? kid.tempItems : [];
    for (i = 0; i < temps.length; i++) {
      if (temps[i] && temps[i].date === dateKey) pushItem(temps[i], 'temp', null);
    }
    items.sort(function (a, b) { return toMin(a.time) - toMin(b.time); });
    return { items: items, mode: rm.mode, setting: rm.setting, auto: rm.auto, label: rm.label, dayKey: dayKey, actualDayKey: actualKey, isWeekend: rm.isWeekend };
  }

  /* kid.routines 를 오늘의 합성 목록으로 교체 (기존 routineState · 타이머 · DOM 흐름 그대로 재사용) */
  function rebuildKid(kid, dateKey, modeSetting) {
    var res = synthesize(kid, dateKey, modeSetting);
    kid.routines = res.items;
    return res;
  }

  /* ---------------- 12시간 동그리 교육용 시계 SVG ----------------
     바깥: 5분 숫자 00·05·10…55 (굵고 큰 색 리듬) / 1분 점 눈금(5분마다 큰 점)
     안쪽: 1~12시 숫자 + 카테고리 색 활동 링(오전 안쪽 · 오후 바깥쪽)
     중앙: 흰 원 + 순수 아날로그 바늘(시침 data-needle · 분침 data-mneedle) + 중심 축
     디지털 시각은 시계 밖 '지금 할 일' 라벨 위 dialClockHTML 로 분리 */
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
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      if (c === '&') return '&amp;'; if (c === '<') return '&lt;'; if (c === '>') return '&gt;'; if (c === '"') return '&quot;'; return '&#39;';
    });
  }
  function catColor(c) { return CAT_COLORS[c] || CAT_COLORS['생활']; }

  function dialSVG(kid, items, now) {
    now = now || new Date();
    var cx = 120, cy = 120;
    var R_MIN_NUM = 102.5; /* 바깥 분 숫자 */
    var R_DOT = 89.5;      /* 1분 점 눈금 */
    var R_OUT = 86, R_IN = 65; /* 오전 안쪽 · 오후 바깥쪽 활동 링 */
    var R_HR = 54;         /* 안쪽 시 숫자 (1~12) */
    var curH = now.getHours(), curM = now.getMinutes();
    var s = '<svg viewBox="0 0 240 240" role="img" aria-label="12시간 동그리 시계 (시침·분침 바늘 · 분 숫자 바깥 · 시 숫자 안쪽 · 활동 오전 안쪽 오후 바깥쪽)">';
    s += '<circle cx="120" cy="120" r="117" fill="#FFFDF7" stroke="#F0E2C4" stroke-width="2"/>';

    /* 1) 바깥 링: 00, 05, …, 55 (분 눈금) */
    for (var i = 0; i < 12; i++) {
      var deg = i * 30 - 90;
      var p = polar(cx, cy, R_MIN_NUM, deg);
      var label = i === 0 ? '00' : pad2(i * 5);
      var col = '#54665A';
      s += '<text class="dial-minnum" data-minnum="' + (i * 5) + '" x="' + p[0].toFixed(1) + '" y="' + (p[1] + 5.4).toFixed(1) + '" text-anchor="middle" fill="' + col + '" style="font-size:15px;font-weight:800">' + label + '</text>';
    }

    /* 2) 중간 링: 1분 점 60개 (5분마다 큰 점 + 그 색) */
    for (var m = 0; m < 60; m++) {
      var a = m * 6 - 90;
      var major = (m % 5 === 0);
      var pp = polar(cx, cy, R_DOT, a);
      var dotCol = major ? MIN_COLORS[(m / 5) % MIN_COLORS.length] : '#C9B896';
      s += '<circle class="dial-dot' + (major ? ' major' : '') + '" data-min="' + m + '" cx="' + pp[0].toFixed(2) + '" cy="' + pp[1].toFixed(2) + '" r="' + (major ? 1.9 : 1.0) + '" fill="' + dotCol + '"/>';
    }

    /* 3) 활동 링: 12시간 눈금에 오전/오후를 분리해 하루 전체 일정을 보존 */
    var rs = (items || []).slice().sort(function (a, b) { return toMin(a.time) - toMin(b.time); });
    for (var half = 0; half < 2; half++) {
      var outer = half ? R_OUT : 74.5, inner = half ? 76 : R_IN;
      s += '<circle cx="120" cy="120" r="' + ((outer + inner) / 2) + '" fill="none" stroke="#F4E8CE" stroke-width="' + (outer - inner) + '"/>';
      var startHalf = half * 720, endHalf = startHalf + 720;
      for (var k = 0; k < rs.length; k++) {
        var r = rs[k], begin = toMin(r.time), end = Math.min(1440, begin + Math.max(1, +r.min || 1));
        var start = Math.max(begin, startHalf), stop = Math.min(end, endHalf);
        if (stop <= start) continue;
        var a0 = (start - startHalf) * 0.5 - 90, a1 = (stop - startHalf) * 0.5 - 90;
        if (a1 - a0 < 5) { var mid = (a0 + a1) / 2; a0 = Math.max(-90, mid - 2.5); a1 = Math.min(270, mid + 2.5); }
        s += '<path class="dial-slice" data-rid="' + esc(r.id) + '" data-cat="' + esc(r.category) + '" d="' + arcPath(cx, cy, outer, inner, a0, a1) + '" fill="' + catColor(r.category) + '"><title>' + esc(r.title) + ' · ' + esc(r.time) + ' (' + esc(r.category) + ')</title></path>';
      }
    }

    /* 4) 안쪽 링: 12, 1~11시 (12시는 맨 위) */
    s += '<circle cx="120" cy="120" r="' + R_HR + '" fill="none" stroke="#EAF3EE" stroke-width="18"/>';
    for (var h = 0; h < 12; h++) {
      var hd = h * 30 - 90;
      var hp = polar(cx, cy, R_HR, hd);
      s += '<text class="dial-hour' + (h === curH % 12 ? ' cur' : '') + '" data-hr="' + h + '" x="' + hp[0].toFixed(1) + '" y="' + (hp[1] + 5).toFixed(1) + '" text-anchor="middle">' + (h || 12) + '</text>';
    }

    /* 5) 중앙 흰 원 + 순수 아날로그 바늘(짧고 굵은 시침 · 길고 날렵한 분침) + 중심 축 */
    s += '<circle cx="120" cy="120" r="40" fill="#FFFDF7" stroke="#E3EADF" stroke-width="1.4"/>';
    var degHour = (((curH % 12) * 60 + curM) * 0.5).toFixed(2);
    var degMin = ((curM + now.getSeconds() / 60) * 6).toFixed(2);
    s += '<g class="dial-hand dial-hand-hour" data-needle transform="rotate(' + degHour + ' 120 120)" pointer-events="none">' +
      '<line x1="120" y1="128" x2="120" y2="80" stroke="#1E3D2E" stroke-width="9.5" stroke-linecap="round"/>' +
      '<path d="M120 66 L114.8 84 L125.2 84 Z" fill="#1E3D2E"/></g>';
    s += '<g class="dial-hand dial-hand-min" data-mneedle transform="rotate(' + degMin + ' 120 120)" pointer-events="none">' +
      '<line x1="120" y1="134" x2="120" y2="46" stroke="#C2553B" stroke-width="4.4" stroke-linecap="round"/>' +
      '<path d="M120 23 L116 49 L124 49 Z" fill="#C2553B"/></g>';
    s += '<circle class="dial-pivot" cx="120" cy="120" r="7" fill="#1E3D2E"/>';
    s += '<circle class="dial-pivot-in" cx="120" cy="120" r="2.8" fill="#FFFDF7"/>';
    s += '</svg>';
    return s;
  }

  /* 전자 시계 (지금 할 일 라벨 바로 위 · 오전/오후 + H:MM) — 양쪽 앱 공용 */
  function dialClockHTML() {
    return '<div class="kclock" aria-label="현재 시각"><span class="kclock-period" data-dialperiod>오전</span><span class="kclock-time" data-dialtime>--:--</span></div>';
  }
  /* 범례 (역할 구분: 바깥=분 · 안쪽=시 + 카테고리 색) */
  function dialLegendHTML() {
    var h = '<div class="dial-legend" aria-label="시계 범례">' +
      '<span class="dl-role"><b class="dl-min">분</b> 바깥 분</span>' +
      '<span class="dl-role"><b class="dl-hr">시</b> 안쪽 시 (1~12)</span>' +
      '<span class="dl-role">활동 띠: 오전 안쪽 · 오후 바깥쪽</span>';
    for (var i = 0; i < CATS.length; i++) {
      h += '<span class="dl-cat" data-cat="' + CATS[i] + '"><i style="background:' + CAT_COLORS[CATS[i]] + '"></i>' + CATS[i] + '</span>';
    }
    h += '</div>';
    return h;
  }

  /* ---------------- SHA-256 (순수 ES5 · iOS 9 호환) ---------------- */
  function sha256Hex(input) {
    var ascii = unescape(encodeURIComponent(String(input == null ? '' : input)));
    function rightRotate(value, amount) { return (value >>> amount) | (value << (32 - amount)); }
    var mathPow = Math.pow, maxWord = mathPow(2, 32), i, j, result = '', words = [], asciiBitLength = ascii.length * 8;
    var hash = sha256Hex._h = sha256Hex._h || [];
    var k = sha256Hex._k = sha256Hex._k || [];
    var primeCounter = k.length;
    var isComposite = {};
    for (var candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (mathPow(candidate, .5) * maxWord) | 0;
        k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
      }
    }
    ascii += '\x80';
    while (ascii.length % 64 - 56) ascii += '\x00';
    for (i = 0; i < ascii.length; i++) {
      j = ascii.charCodeAt(i);
      words[i >> 2] |= j << ((3 - i) % 4) * 8;
    }
    words[words.length] = ((asciiBitLength / maxWord) | 0);
    words[words.length] = asciiBitLength;
    for (j = 0; j < words.length;) {
      var w = words.slice(j, j += 16);
      var oldHash = hash;
      hash = hash.slice(0, 8);
      for (i = 0; i < 64; i++) {
        var w15 = w[i - 15], w2 = w[i - 2];
        var a = hash[0], e = hash[4];
        var temp1 = hash[7]
          + (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25))
          + ((e & hash[5]) ^ ((~e) & hash[6]))
          + k[i]
          + (w[i] = (i < 16) ? w[i] : (
            w[i - 16]
            + (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3))
            + w[i - 7]
            + (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))
          ) | 0);
        var temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22))
          + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash = [(temp1 + temp2) | 0].concat(hash);
        hash[4] = (hash[4] + temp1) | 0;
      }
      for (i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
    }
    for (i = 0; i < 8; i++) {
      for (j = 3; j + 1; j--) {
        var b = (hash[i] >> (j * 8)) & 255;
        result += ((b < 16) ? '0' : '') + b.toString(16);
      }
    }
    return result;
  }

  function randHex(n) {
    var s = '', chars = '0123456789abcdef';
    for (var i = 0; i < n; i++) s += chars.charAt(Math.floor(Math.random() * 16));
    return s;
  }
  /* PIN: 평문 저장 금지 · 솔트 + 반복 SHA-256 */
  function hashPin(pin, salt) {
    var h = String(salt) + ':' + String(pin) + ':family-dashboard-v14';
    for (var i = 0; i < 120; i++) h = sha256Hex(h + ':' + salt + ':' + i);
    return h;
  }
  function makePinRecord(pin) {
    var salt = randHex(16);
    return { algo: 'sha256-salt-120', salt: salt, hash: hashPin(pin, salt), setAt: Date.now(), len: 4 };
  }
  function verifyPin(pin, rec) {
    if (!rec || !rec.salt || !rec.hash) return false;
    return hashPin(pin, rec.salt) === rec.hash;
  }

  /* 새 가족 연결 코드 후보 (24자 · 영숫자, 혼동 문자 제외) */
  function newRoomCode() {
    var abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
    var seed = Date.now() + ':' + Math.random() + ':' + Math.random() + ':' + randHex(24);
    var h = sha256Hex(seed) + sha256Hex(seed.split('').reverse().join('') + randHex(12));
    var out = '';
    for (var i = 0; i < 24; i++) out += abc.charAt(parseInt(h.substr(i * 2, 2), 16) % abc.length);
    return out;
  }

  /* ---------------- 항목 단위 LWW 병합 (다기기 동시 수정 충돌 방지) ---------------- */
  function tsOf(o) { return (o && typeof o === 'object' && +o.u) ? +o.u : 0; }
  function tombOf(st, key) { return (st && st.tombstones && +st.tombstones[key]) || 0; }
  function newer(st, a, b, tombKey) {
    var ta = tsOf(a), tb = tsOf(b);
    var pick;
    if (!a) pick = b || null;
    else if (!b) pick = a;
    else pick = tb >= ta ? b : a;   /* 같은 시각이면 원격(b) 우선 — rev가 더 새로운 쪽이 보통 원격 */
    if (!pick) return null;
    if (tombKey && tombOf(st, tombKey) > tsOf(pick)) return null;
    return pick;
  }
  function mergeByKey(aList, bList, merged, tombPrefix, out) {
    var map = {}, order = [], i, it;
    aList = Array.isArray(aList) ? aList : [];
    bList = Array.isArray(bList) ? bList : [];
    for (i = 0; i < aList.length; i++) { it = aList[i]; if (!it || !it.id) continue; if (!map[it.id]) order.push(it.id); map[it.id] = { a: it }; }
    for (i = 0; i < bList.length; i++) { it = bList[i]; if (!it || !it.id) continue; if (!map[it.id]) { order.push(it.id); map[it.id] = {}; } map[it.id].b = it; }
    for (i = 0; i < order.length; i++) {
      var id = order[i], pair = map[id];
      var win = newer(merged, pair.a || null, pair.b || null, tombPrefix + id);
      if (win) out.push(clone(win));
    }
    return out;
  }
  function mergeExceptions(aEx, bEx, merged) {
    var out = {};
    var days = {};
    var d, id;
    aEx = aEx || {}; bEx = bEx || {};
    for (d in aEx) if (Object.prototype.hasOwnProperty.call(aEx, d)) days[d] = 1;
    for (d in bEx) if (Object.prototype.hasOwnProperty.call(bEx, d)) days[d] = 1;
    for (d in days) {
      var A = aEx[d] || {}, B = bEx[d] || {};
      var ids = {};
      for (id in A) if (Object.prototype.hasOwnProperty.call(A, id)) ids[id] = 1;
      for (id in B) if (Object.prototype.hasOwnProperty.call(B, id)) ids[id] = 1;
      var target = {};
      for (id in ids) {
        if (!Object.prototype.hasOwnProperty.call(ids, id)) continue;
        var pick = newer(merged, A[id] || null, B[id] || null, null);
        if (pick) target[id] = clone(pick);
      }
      if (Object.keys(target).length) out[d] = target;
    }
    return out;
  }
  function mergeNumberMap(a, b) {
    var out = {}, d, id, src, k;
    a = a || {}; b = b || {};
    var dates = {};
    for (d in a) if (Object.prototype.hasOwnProperty.call(a, d)) dates[d] = 1;
    for (d in b) if (Object.prototype.hasOwnProperty.call(b, d)) dates[d] = 1;
    for (d in dates) {
      if (!Object.prototype.hasOwnProperty.call(dates, d)) continue;
      var A = a[d] || {}, B = b[d] || {};
      var t = {};
      for (id in A) if (Object.prototype.hasOwnProperty.call(A, id) && A[id]) t[id] = +A[id] || 1;
      for (id in B) if (Object.prototype.hasOwnProperty.call(B, id) && B[id]) t[id] = Math.max(t[id] || 0, +B[id] || 1);
      if (Object.keys(t).length) out[d] = t;
    }
    return out;
  }
  function mergeFlatNumberMap(a, b) {
    var out = {}, k;
    a = a || {}; b = b || {};
    for (k in a) if (Object.prototype.hasOwnProperty.call(a, k)) out[k] = +a[k] || 0;
    for (k in b) if (Object.prototype.hasOwnProperty.call(b, k)) out[k] = Math.max(out[k] || 0, +b[k] || 0);
    return out;
  }

  function mergePlan(merged, a, b) {
    a = a || newPlan(); b = b || newPlan();
    var out = newPlan();
    var secs = ['morning', 'evening', 'vacation'];
    var s;
    for (s = 0; s < secs.length; s++) {
      out[secs[s]] = mergeByKey(a[secs[s]], b[secs[s]], merged, 'routine:' + secs[s] + ':-:', []);
    }
    for (var d = 0; d < 7; d++) {
      var dk = DAY_KEYS[d];
      out.days[dk] = mergeByKey(a.days && a.days[dk], b.days && b.days[dk], merged, 'routine:day:' + dk + ':', []);
    }
    out.exceptions = mergeExceptions(a.exceptions, b.exceptions, merged);
    return out;
  }

  function mergeKid(merged, ka, kb) {
    if (!ka) return clone(kb);
    if (!kb) return clone(ka);
    var out = {};
    var i, k;
    var bWins = tsOf(kb) >= tsOf(ka);
    var base = bWins ? kb : ka;
    var other = bWins ? ka : kb;
    for (k in base) if (Object.prototype.hasOwnProperty.call(base, k)) out[k] = clone(base[k]);
    for (k in other) if (Object.prototype.hasOwnProperty.call(other, k)) { if (!(k in out)) out[k] = clone(other[k]); }
    /* 포인트는 별도 타임스탬프 */
    var ptsBase = (+kb.pointsU >= +ka.pointsU) ? kb : ka;
    var ptsMerged = Math.max(0, Math.round(+ptsBase.points || 0));
    if (ka.growth || kb.growth) {
      var ga=ka.growth||{}, gb=kb.growth||{};
      out.growth={logs:mergeByKey(ga.logs,gb.logs,merged,'growth:',[]),praise:{}};
      var gp, gpa=ga.praise||{},gpb=gb.praise||{};
      for(gp in gpa) if(Object.prototype.hasOwnProperty.call(gpa,gp)) out.growth.praise[gp]=clone(gpa[gp]);
      for(gp in gpb) if(Object.prototype.hasOwnProperty.call(gpb,gp) && (!out.growth.praise[gp] || (+gpb[gp].u||0)>=(+out.growth.praise[gp].u||0))) out.growth.praise[gp]=clone(gpb[gp]);
    }
    /* 아이가 누른 책(+1P) 로그는 항목 단위로 합쳐진다. 기준 기기의 책 권수와 합친 권수 차이만큼 포인트를 맞춰
       두 기기에서 동시에 누른 책도 중복 없이·유실 없이 반영한다. */
    var mergedBookN = countBookLogs(out.growth ? out.growth.logs : []);
    var baseBookN = countBookLogs((ptsBase.growth && ptsBase.growth.logs) || []);
    if (mergedBookN !== baseBookN) ptsMerged = Math.max(0, ptsMerged + (mergedBookN - baseBookN));
    out.points = ptsMerged;
    out.plan = mergePlan(merged, ka.plan, kb.plan);
    out.tempItems = mergeByKey(ka.tempItems, kb.tempItems, merged, 'temp:', []);
    out.schedule = mergeByKey(ka.schedule, kb.schedule, merged, 'sched:', []);
    out.completionsByDate = mergeNumberMap(ka.completionsByDate, kb.completionsByDate);
    out.unchecksByDate = mergeNumberMap(ka.unchecksByDate, kb.unchecksByDate);
    return out;
  }

  function mergeSupplyRow(merged, a, b) {
    if (!a) return clone(b);
    if (!b) return clone(a);
    var base = tsOf(b) >= tsOf(a) ? b : a;
    var out = clone(base);
    var duA = a.du || {}, duB = b.du || {};
    var outDu = {};
    function pick(field, ta, tb) {
      if (tb >= ta) out[field] = b[field] || '';
      else out[field] = a[field] || '';
    }
    var hasA = duA && Object.keys(duA).length > 0, hasB = duB && Object.keys(duB).length > 0;
    var la = a.labelU ? +a.labelU : (hasA ? 0 : tsOf(a));
    var lb = b.labelU ? +b.labelU : (hasB ? 0 : tsOf(b));
    pick('label', la, lb);
    if (la || lb) out.labelU = Math.max(la, lb);
    for (var i = 0; i < DAY_KEYS.length; i++) {
      var d = DAY_KEYS[i];
      /* 칸별 du 가 있으면 그 칸을 안 고친 기기는 0(변경 없음), du 자체가 없는 옛 데이터는 행 u 로 대신 */
      var ua = duA[d] ? +duA[d] : (hasA ? 0 : tsOf(a));
      var ub = duB[d] ? +duB[d] : (hasB ? 0 : tsOf(b));
      pick(d, ua, ub);
      if (duA[d] || duB[d]) outDu[d] = Math.max(+duA[d] || 0, +duB[d] || 0);
    }
    out.du = outDu;
    out.u = Math.max(tsOf(a), tsOf(b));
    return out;
  }

  function mergeStates(a, b) {
    a = a || {}; b = b || {};
    var out = clone(a);
    var k, id, d, i;
    /* tombstones · notified union */
    out.tombstones = mergeFlatNumberMap(a.tombstones, b.tombstones);
    out.notified = mergeFlatNumberMap(a.notified, b.notified);
    out.supChecks = mergeNumberMap(a.supChecks, b.supChecks);
    out.supUnchecks = mergeNumberMap(a.supUnchecks, b.supUnchecks);

    /* kids */
    var kidsMap = {}, kidOrder = [];
    var ka = Array.isArray(a.kids) ? a.kids : [], kb = Array.isArray(b.kids) ? b.kids : [];
    for (i = 0; i < ka.length; i++) { if (!ka[i] || !ka[i].id) continue; kidsMap[ka[i].id] = { a: ka[i] }; kidOrder.push(ka[i].id); }
    for (i = 0; i < kb.length; i++) { if (!kb[i] || !kb[i].id) continue; if (!kidsMap[kb[i].id]) { kidsMap[kb[i].id] = {}; kidOrder.push(kb[i].id); } kidsMap[kb[i].id].b = kb[i]; }
    out.kids = [];
    for (i = 0; i < kidOrder.length; i++) {
      id = kidOrder[i];
      if (tombOf(out, 'kid:' + id) > Math.max(tsOf(kidsMap[id].a), tsOf(kidsMap[id].b))) continue;
      out.kids.push(mergeKid(out, kidsMap[id].a || null, kidsMap[id].b || null));
    }

    /* supplies */
    out.supplies = {};
    var supKeys = {};
    var sa = a.supplies || {}, sb = b.supplies || {};
    for (k in sa) if (Object.prototype.hasOwnProperty.call(sa, k)) supKeys[k] = 1;
    for (k in sb) if (Object.prototype.hasOwnProperty.call(sb, k)) supKeys[k] = 1;
    for (k in supKeys) {
      if (!Object.prototype.hasOwnProperty.call(supKeys, k)) continue;
      var ra = Array.isArray(sa[k]) ? sa[k] : [], rb = Array.isArray(sb[k]) ? sb[k] : [];
      var rm = {}, ro = [];
      for (i = 0; i < ra.length; i++) { if (!ra[i] || !ra[i].id) continue; rm[ra[i].id] = { a: ra[i] }; ro.push(ra[i].id); }
      for (i = 0; i < rb.length; i++) { if (!rb[i] || !rb[i].id) continue; if (!rm[rb[i].id]) { rm[rb[i].id] = {}; ro.push(rb[i].id); } rm[rb[i].id].b = rb[i]; }
      var rows = [];
      for (i = 0; i < ro.length; i++) {
        var rid = ro[i];
        if (tombOf(out, 'supply:' + rid) > Math.max(tsOf(rm[rid].a), tsOf(rm[rid].b))) continue;
        rows.push(mergeSupplyRow(out, rm[rid].a || null, rm[rid].b || null));
      }
      out.supplies[k] = rows;
    }
    /* 아이가 없어진 supplies 정리 */
    for (k in out.supplies) if (Object.prototype.hasOwnProperty.call(out.supplies, k)) {
      var exists = false;
      for (i = 0; i < out.kids.length; i++) if (out.kids[i].id === k) exists = true;
      if (!exists) delete out.supplies[k];
    }

    /* momItems */
    out.momItems = mergeByKey(a.momItems, b.momItems, out, 'mom:', []);

    /* family */
    var fa = a.family || {}, fb = b.family || {};
    var fam = clone(tsOf(fb) >= tsOf(fa) ? fb : fa);
    if ((+fb.memoU || 0) >= (+fa.memoU || 0)) fam.memo = fb.memo;
    else fam.memo = fa.memo;
    fam.ddays = mergeByKey(fa.ddays, fb.ddays, out, 'dday:', []);
    out.family = fam;

    /* settings: 키별 타임스탬프(settingsU) 로 선택 */
    var setA = a.settings || {}, setB = b.settings || {};
    var setU = mergeFlatNumberMap(a.settingsU, b.settingsU);
    var mergedSet = clone(setA);
    var keys = {};
    for (k in setA) if (Object.prototype.hasOwnProperty.call(setA, k)) keys[k] = 1;
    for (k in setB) if (Object.prototype.hasOwnProperty.call(setB, k)) keys[k] = 1;
    for (k in keys) {
      if (!Object.prototype.hasOwnProperty.call(keys, k)) continue;
      if (k === 'pin') {
        var pinA = setA.pin, pinB = setB.pin;
        if (pinA && pinB) mergedSet.pin = (+pinA.setAt || 0) >= (+pinB.setAt || 0) ? clone(pinA) : clone(pinB);
        else if (pinA === null && pinB) mergedSet.pin = ((+setU.pin || 0) >= (+pinB.setAt || 0)) ? null : clone(pinB);
        else if (pinB === null && pinA) mergedSet.pin = ((+setU.pin || 0) >= (+pinA.setAt || 0)) ? null : clone(pinA);
        else mergedSet.pin = pinA || pinB || null;
        continue;
      }
      var ua = +((a.settingsU || {})[k]) || 0, ub = +((b.settingsU || {})[k]) || 0;
      if (ub >= ua && (k in setB)) mergedSet[k] = clone(setB[k]);
      else if (!(k in mergedSet) && (k in setB)) mergedSet[k] = clone(setB[k]);
    }
    out.settings = mergedSet;
    out.settingsU = setU;
    out.schemaVersion = 2;
    return out;
  }

  /* V1.4.3: 제한 시간 보상 · 아이별 상점 · 부모 보너스. ES5. */
  function rewardData(kid) {
    if (!kid.reward || typeof kid.reward !== 'object') kid.reward = {};
    var d = kid.reward;
    if (!d.missions || typeof d.missions !== 'object') d.missions = {};
    var defaults = [{id:'boardgame',title:'가족 보드게임 고르기',price:100},{id:'play',title:'내가 원하는 놀이 고르기',price:150},{id:'store',title:'편의점 가기',price:200},{id:'gift',title:'특별한 선물',price:500}];
    if (!Array.isArray(d.catalog)) d.catalog = defaults;
    else if (!d.catalogVersion && d.catalog.length === 1 && d.catalog[0].id === 'store' && d.catalog[0].price === 200) d.catalog = defaults;
    else if (!d.catalogVersion) for (var i = 0; i < d.catalog.length; i++) {
      if (d.catalog[i].price === 200 && d.catalog[i].title === '가족 영화 고르기') d.catalog[i].title = '편의점 가기';
    }
    d.catalogVersion = 2;
    if (!Array.isArray(d.history)) d.history = [];
    return d;
  }
  function mission(kid, day, rid) {
    var d = rewardData(kid), key = day + '|' + rid;
    return d.missions[key] || (d.missions[key] = {deadline:0, credited:0, u:0});
  }
  function rewardStart(kid, day, rid, minutes, now) {
    var m = mission(kid, day, rid);
    if (!m.deadline) { m.deadline = now + Math.max(1, +minutes || 10) * 60000; m.u = now; }
    return m.deadline;
  }
  function rewardDone(kid, day, rid, now) {
    var m = mission(kid, day, rid);
    if (m.credited || !m.deadline || now > m.deadline) return 0;
    m.credited = 10; m.u = now; return 10;
  }
  function rewardUndo(kid, day, rid, now) {
    var m = mission(kid, day, rid), amt = +m.credited || 0;
    if (amt > (+kid.points || 0)) return -1;
    m.credited = 0; m.u = now; return amt;
  }
  function rewardPending(kid) {
    var a = rewardData(kid).history;
    for (var i = a.length - 1; i >= 0; i--) if (a[i].status === 'pending') return a[i];
    return null;
  }
  function rewardId(now) { return 'rw-' + now + '-' + Math.random().toString(36).slice(2,8); }
  function rewardRequest(kid, id, now) {
    var d = rewardData(kid);
    if (rewardPending(kid)) return false;
    for (var i = 0; i < d.catalog.length; i++) {
      var item = d.catalog[i], price = +item.price;
      if (item.id === id && price > 0 && price <= (+kid.points || 0)) {
        d.history.push({id:rewardId(now),title:item.title,price:price,status:'pending',u:now});
        kid.u = now; return true;
      }
    }
    return false;
  }
  function rewardResolve(kid, approve, now) {
    var r = rewardPending(kid);
    if (!r || (approve && (+kid.points || 0) < r.price)) return false;
    r.status = approve ? 'approved' : 'rejected'; r.u = now; kid.u = now;
    if (approve) { kid.points -= r.price; kid.pointsU = now; }
    return true;
  }
  function rewardBonus(kid, amount, now) {
    amount = +amount;
    if (!isFinite(amount) || amount < 1 || amount > 10000 || Math.floor(amount) !== amount) return false;
    kid.points = (+kid.points || 0) + amount; kid.pointsU = now; kid.u = now;
    rewardData(kid).history.push({id:rewardId(now),title:'보너스 포인트',price:amount,status:'bonus',u:now}); return true;
  }
  FD.rewardData = rewardData;
  FD.rewardStart = rewardStart;
  FD.rewardDone = rewardDone;
  FD.rewardUndo = rewardUndo;
  FD.rewardPending = rewardPending;
  FD.rewardRequest = rewardRequest;
  FD.rewardResolve = rewardResolve;
  FD.rewardBonus = rewardBonus;

  /* 아이가 직접 누르는 책 한 권 기록 (+1P) — 한글책/영어책 */
  var BOOK_TITLE_KO = '한글책 1권', BOOK_TITLE_EN = '영어책 1권';
  function isBookLog(r) {
    return !!(r && !r.deleted && r.type === 'reading' && (r.subType === 'ko' || r.subType === 'en') && +r.books >= 1);
  }
  function countBookLogs(logs) {
    var n = 0;
    if (!logs || !logs.length) return 0;
    for (var i = 0; i < logs.length; i++) if (isBookLog(logs[i])) n += Math.max(1, Math.floor(+logs[i].books || 1));
    return n;
  }
  function bookCounts(kid, dateKey) {
    var g = growthData(kid), out = { ko: 0, en: 0 };
    for (var i = 0; i < g.logs.length; i++) {
      var r = g.logs[i];
      if (!isBookLog(r) || r.date !== dateKey) continue;
      var n = Math.max(1, Math.floor(+r.books || 1));
      if (r.subType === 'en') out.en += n; else out.ko += n;
    }
    return out;
  }
  function bookAdd(kid, sub, now) {
    if (sub !== 'ko' && sub !== 'en') return null;
    now = +now || Date.now();
    var tk = todayKey(new Date(now));
    var logs = growthData(kid).logs;
    var logId = randId('book-') + '-' + now;
    var rwId = 'rw-' + logId;
    var log = { id: logId, date: tk, type: 'reading', subType: sub, title: (sub === 'en' ? BOOK_TITLE_EN : BOOK_TITLE_KO), minutes: 0, books: 1, rewardId: rwId, u: now };
    logs.push(log);
    rewardData(kid).history.push({ id: rwId, title: log.title, price: 1, status: 'bonus', u: now, logId: logId, kind: 'reading' });
    kid.points = (+kid.points || 0) + 1;
    kid.pointsU = now;
    kid.u = now;
    return log;
  }
  /* 책 기록 1건 취소 + 포인트 -1P. 성공 1 / 기록 없음·이미 취소 -1 / 이미 사용한 포인트라 취소 불가 -2 */
  function bookUndo(kid, logId, now) {
    now = +now || Date.now();
    var logs = growthData(kid).logs, target = null, i;
    if (logId) {
      for (i = logs.length - 1; i >= 0; i--) { if (logs[i] && logs[i].id === logId) { target = logs[i]; break; } }
    } else {
      for (i = logs.length - 1; i >= 0; i--) { if (isBookLog(logs[i])) { target = logs[i]; break; } }
    }
    if (!target || !isBookLog(target)) return -1;
    if ((+kid.points || 0) < 1) return -2;
    target.deleted = true; target.u = now;
    var d = rewardData(kid);
    for (i = d.history.length - 1; i >= 0; i--) {
      if (d.history[i] && d.history[i].id === target.rewardId) { d.history[i].status = 'undone'; d.history[i].u = now; break; }
    }
    kid.points = Math.max(0, (+kid.points || 0) - 1);
    kid.pointsU = now;
    kid.u = now;
    return 1;
  }

  /* 성장 기록과 주간 리포트 (월요일~일요일, 실제 완료 기록 기준) */
  function growthData(kid) {
    if (!kid.growth || typeof kid.growth !== 'object') kid.growth = {};
    if (!Array.isArray(kid.growth.logs)) kid.growth.logs = [];
    if (!kid.growth.praise || typeof kid.growth.praise !== 'object') kid.growth.praise = {};
    return kid.growth;
  }
  function growthAdd(kid, date, type, title, minutes, now) {
    if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date) || todayKey(dateFromKey(date)) !== date || date > todayKey(new Date(now))) return false;
    if (['reading','english','play'].indexOf(type) < 0 || !isFinite(minutes) || minutes < 0 || minutes > 600 || Math.floor(minutes) !== minutes) return false;
    growthData(kid).logs.push({id:randId('grow-') + '-' + now, date:date, type:type, title:trimStr(title).slice(0,80), minutes:minutes, u:now});
    kid.u = now; return true;
  }
  function growthWeek(kid, offset, now) {
    now = now || new Date();
    var start = addDays(now, -(now.getDay()+6)%7 + offset*7), days = [], counts = {reading:0,english:0,play:0}, mins={reading:0,english:0,play:0}, books={ko:0,en:0}, routines=0, habits=0, logs=[], g=growthData(kid);
    for (var i=0;i<7;i++) {
      var key=todayKey(addDays(start,i)), completed=kid.completionsByDate && kid.completionsByDate[key] || {};
      var n=0,h=0,items=synthesize(kid,key,'auto').items, habitsIds={};
      for(var j=0;j<items.length;j++) if(items[j].category==='생활' || items[j].category==='수면') habitsIds[items[j].sourceId || items[j].id]=true;
      for(var id in completed) if(Object.prototype.hasOwnProperty.call(completed,id) && isCompleted(kid,id,key)){n++;if(habitsIds[id])h++;}
      routines+=n;habits+=h;
      days.push({date:key,routines:n,habits:h,activities:0});
    }
    for(var k=0;k<g.logs.length;k++){
      var r=g.logs[k];
      if(r.date>=days[0].date && r.date<=days[6].date && Object.prototype.hasOwnProperty.call(counts,r.type) && !r.deleted){
        logs.push(r); counts[r.type]++; mins[r.type]+=+r.minutes||0;
        if (r.type === 'reading' && +r.books >= 1) {
          var bn = Math.max(1, Math.floor(+r.books || 1));
          if (r.subType === 'en') books.en += bn; else if (r.subType === 'ko') books.ko += bn;
        }
        for(var a=0;a<days.length;a++)if(days[a].date===r.date)days[a].activities++;
      }
    }
    logs.sort(function(a,b){return a.date===b.date ? (+b.u||0)-(+a.u||0) : a.date>b.date?-1:1;});
    return {start:days[0].date,end:days[6].date,days:days,counts:counts,minutes:mins,books:books,routines:routines,habits:habits,logs:logs,praise:g.praise[days[0].date]||''};
  }
  FD.growthData=growthData;
  FD.growthAdd=growthAdd;
  FD.growthWeek=growthWeek;
  FD.bookAdd=bookAdd;
  FD.bookUndo=bookUndo;
  FD.bookCounts=bookCounts;
  FD.isBookLog=isBookLog;

  FD.pad2 = pad2;
  FD.toMin = toMin;
  FD.normTime = normTime;
  FD.todayKey = todayKey;
  FD.dateFromKey = dateFromKey;
  FD.addDays = addDays;
  FD.dayKeyOfDate = dayKeyOfDate;
  FD.weekDates = weekDates;
  FD.inferCategory = inferCategory;
  FD.normCategory = normCategory;
  FD.newSourceItem = newSourceItem;
  FD.normSourceItem = normSourceItem;
  FD.newPlan = newPlan;
  FD.normPlan = normPlan;
  FD.normTempItem = normTempItem;
  FD.migrateKidPlan = migrateKidPlan;
  FD.upgradeState = upgradeState;
  FD.resolveMode = resolveMode;
  FD.isCompleted = isCompleted;
  FD.synthesize = synthesize;
  FD.rebuildKid = rebuildKid;
  FD.dialSVG = dialSVG;
  FD.dialClockHTML = dialClockHTML;
  FD.dialLegendHTML = dialLegendHTML;
  FD.catColor = catColor;
  FD.esc = esc;
  FD.sha256Hex = sha256Hex;
  FD.makePinRecord = makePinRecord;
  FD.verifyPin = verifyPin;
  FD.newRoomCode = newRoomCode;
  FD.mergeStates = mergeStates;
  FD.tombOf = tombOf;
  FD.tsOf = tsOf;

  global.FDV14 = FD;
})(typeof window !== 'undefined' ? window : this);
