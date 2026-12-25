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
  /* V1.6 (sw v23): 화면 배지 표기 단순화 — '평일' / '주말' / '방학' (모드·자동 생략) */
  var MODE_KO = { auto: '자동', weekday: '평일', weekend: '주말', vacation: '방학' };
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

  /* V1.6 (sw v24): 방학 기간 · 공휴일/휴교일 자동 모드 helpers (날짜 키는 'YYYY-MM-DD' 문자열 비교) */
  function validDateKey(k) { return /^\d{4}-\d{2}-\d{2}$/.test(String(k || '')); }
  function vacationRangeOn(dateKey, family) {
    var rs = (family && Array.isArray(family.vacationRanges)) ? family.vacationRanges : [];
    for (var i = 0; i < rs.length; i++) {
      var r = rs[i] || {};
      if (validDateKey(r.start) && validDateKey(r.end) && dateKey >= r.start && dateKey <= r.end) return r;
    }
    return null;
  }
  function holidayOn(dateKey, family) {
    var hs = (family && Array.isArray(family.holidays)) ? family.holidays : [];
    for (var i = 0; i < hs.length; i++) {
      var h = hs[i] || {};
      if (h.date === dateKey) return h;
    }
    return null;
  }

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
  /* ---------------- V1.5.16 (sw v37): 미션 요일 배열 days ----------------
     - days = ['tue','thu'] (DAY_KEYS 순서) · 없거나 7일 전부면 '매일' (기존 저장분 = days 없음 → 매일)
     - 0개/잘못된 값은 매일로 본다. 정규화 결과는 DAY_KEYS 순서의 중복 없는 배열 또는 undefined(매일) */
  function normDays(days) {
    if (!days || Object.prototype.toString.call(days) !== '[object Array]') return undefined;
    var picked = [], i, j;
    for (i = 0; i < days.length; i++) {
      var k = String(days[i] == null ? '' : days[i]);
      if (DAY_KEYS.indexOf(k) >= 0 && picked.indexOf(k) < 0) picked.push(k);
    }
    if (!picked.length) return undefined;
    var out = [];
    for (j = 0; j < DAY_KEYS.length; j++) { if (picked.indexOf(DAY_KEYS[j]) >= 0) out.push(DAY_KEYS[j]); }
    return out;
  }
  function itemDays(it) { return normDays(it && it.days); }
  function itemOnWeekday(it, dayKey) {
    var d = itemDays(it);
    return !d || d.indexOf(dayKey) >= 0;
  }
  function daysLabel(days) {
    var d = normDays(days);
    if (!d || d.length >= 7) return '매일';
    var s = d.join(',');
    if (s === 'mon,tue,wed,thu,fri') return '평일';
    if (s === 'sat,sun') return '주말';
    var ko = [];
    for (var i = 0; i < d.length; i++) ko.push(DAY_KO[d[i]]);
    return ko.join('·');
  }
  function setItemDays(it, days) {
    if (!it) return undefined;
    var d = normDays(days);
    if (d) it.days = d; else { try { delete it.days; } catch (e) { it.days = undefined; } }
    return d;
  }

  function newSourceItem(over) {
    over = over || {};
    var title = String(over.title == null ? '새 루틴' : over.title).slice(0, 40);
    var out = {
      id: over.id || randId('r'),
      time: normTime(over.time || '09:00'),
      title: title,
      min: clampNum(over.min == null ? 10 : over.min, 1, 600),
      category: normCategory(over.category, title),
      linkedSupplyId: String(over.linkedSupplyId || ''),
      note: String(over.note || '').slice(0, 300),
      u: +over.u || Date.now()
    };
    var dd = normDays(over.days);
    if (dd) out.days = dd;
    return out;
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
      note: String(x.note || '').slice(0, 300),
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
    /* V1.6: 아빠 일정(오늘의 짧은 일정 목록) — 없/있으면 정규화 */
    if (!st.family || typeof st.family !== 'object') st.family = {};
    var dsch = Array.isArray(st.family.dadSchedule) ? st.family.dadSchedule : [];
    var dschOut = [];
    for (var di = 0; di < dsch.length && dschOut.length < 6; di++) {
      var dtx = String((dsch[di] && dsch[di].text) || '').replace(/^\s+|\s+$/g, '').slice(0, 24);
      if (dtx) dschOut.push({ id: (dsch[di] && dsch[di].id) || ('dad' + di), text: dtx });
    }
    st.family.dadSchedule = dschOut;
    st.family.dadScheduleU = +st.family.dadScheduleU || 0;
    /* V1.6 (sw v24): 주간 일정 7칸(요일 key 0=일..6=토) · 방학 기간 · 공휴일/휴교일 */
    var whSrc = (st.family.weeklyHighlights && typeof st.family.weeklyHighlights === 'object') ? st.family.weeklyHighlights : {};
    var whOut = {};
    for (var wi = 0; wi < 7; wi++) {
      var wv = whSrc[String(wi)];
      whOut[String(wi)] = trimStr(String(wv == null ? '' : wv)).slice(0, 16);
    }
    st.family.weeklyHighlights = whOut;
    st.family.weeklyHighlightsU = +st.family.weeklyHighlightsU || 0;
    var vrSrc = Array.isArray(st.family.vacationRanges) ? st.family.vacationRanges : [];
    var vrOut = [];
    for (var vi = 0; vi < vrSrc.length && vrOut.length < 10; vi++) {
      var v0 = vrSrc[vi] || {};
      var vs = String(v0.start || '').slice(0, 10), ve = String(v0.end || '').slice(0, 10);
      if (!validDateKey(vs) || !validDateKey(ve)) continue;
      if (vs > ve) { var vtmp = vs; vs = ve; ve = vtmp; }
      vrOut.push({ id: v0.id || randId('vr'), start: vs, end: ve, label: trimStr(String(v0.label == null ? '' : v0.label)).slice(0, 12) || '방학' });
    }
    st.family.vacationRanges = vrOut;
    st.family.vacationRangesU = +st.family.vacationRangesU || 0;
    var holSrc = Array.isArray(st.family.holidays) ? st.family.holidays : [];
    var holOut = [];
    for (var hi = 0; hi < holSrc.length && holOut.length < 40; hi++) {
      var h0 = holSrc[hi] || {};
      var hd = String(h0.date || '').slice(0, 10);
      if (!validDateKey(hd)) continue;
      holOut.push({ id: h0.id || randId('hol'), date: hd, label: trimStr(String(h0.label == null ? '' : h0.label)).slice(0, 16) });
    }
    st.family.holidays = holOut;
    st.family.holidaysU = +st.family.holidaysU || 0;
    if (MODES.indexOf(st.settings && st.settings.scheduleMode) < 0) {
      if (st.settings) st.settings.scheduleMode = 'auto';
    }
    if (st.settings && !('pin' in st.settings)) st.settings.pin = null;
    return st;
  }

  /* ---------------- 모드 · 하루 합성 ---------------- */
  function resolveMode(dateKey, modeSetting, family) {
    var d = dateFromKey(dateKey);
    var isWeekend = (d.getDay() === 0 || d.getDay() === 6);
    var setting = MODES.indexOf(modeSetting) >= 0 ? modeSetting : 'auto';
    if (setting === 'auto') {
      /* V1.6 (sw v24): 공휴일·휴교일 → 휴일(주말 루틴) / 방학 기간 → 방학 모드 자동 적용 */
      var hol = holidayOn(dateKey, family);
      if (hol) {
        return { setting: 'auto', mode: 'weekend', auto: true, isWeekend: isWeekend, label: '휴일', autoWhy: 'holiday', holidayLabel: String(hol.label || '공휴일') };
      }
      var vac = vacationRangeOn(dateKey, family);
      if (vac) {
        return { setting: 'auto', mode: 'vacation', auto: true, isWeekend: isWeekend, label: '방학', autoWhy: 'vacation', vacationLabel: String(vac.label || '방학') };
      }
      return { setting: 'auto', mode: isWeekend ? 'weekend' : 'weekday', auto: true, isWeekend: isWeekend, label: (isWeekend ? '주말' : '평일'), autoWhy: '' };
    }
    return { setting: setting, mode: setting, auto: false, isWeekend: isWeekend, label: MODE_KO[setting], autoWhy: '' };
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
  function synthesize(kid, dateKey, modeSetting, family) {
    var d = dateFromKey(dateKey);
    var actualKey = DAY_BY_INDEX[d.getDay()];
    var rm = resolveMode(dateKey, modeSetting, family);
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
    /* V1.5.16 (sw v37): days 가 있는 요일 루틴은 저장된 요일 칸과 상관없이 그 요일(실제 요일)에 함께 보여준다 */
    if (rm.mode !== 'vacation') {
      var unionList = dayList.slice(0);
      for (var bk = 0; bk < DAY_KEYS.length; bk++) {
        var bKey = DAY_KEYS[bk];
        if (bKey === dayKey) continue;
        var bList = plan.days[bKey] || [];
        for (var bj = 0; bj < bList.length; bj++) {
          var bit = bList[bj];
          if (bit && normDays(bit.days) && itemOnWeekday(bit, actualKey)) unionList.push(bit);
        }
      }
      dayList = unionList;
    }
    var exAll = plan.exceptions && plan.exceptions[dayKey] ? plan.exceptions[dayKey] : {};
    var items = [];
    var seen = {};
    function pushItem(src, source, ex) {
      if (!src || !src.id) return;
      if (seen[src.id]) return; // 이중 표시 방지
      if (!itemOnWeekday(src, actualKey)) return;   /* V1.5.16 (sw v37): 이 요일에 해당하지 않는 반복 미션 제외 (days 없음 = 매일) */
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
        linkedSupplyId: String(src.linkedSupplyId || ''), note: String(src.note || '').slice(0, 300),
        source: source, sourceLabel: source === 'day' ? (SOURCE_KO.day + ' · ' + DAY_KO[dayKey]) : SOURCE_KO[source],
        dayKey: dayKey, dateKey: dateKey, done: done, doneOn: done ? dateKey : null,
        adjusted: !!ex,
        /* V1.5.16 (sw v37): 요일별 반복(days) · 날짜만(source==='temp' → date) 구분 배지용 */
        days: (source === 'temp') ? null : (itemDays(src) || null),
        date: (source === 'temp') ? String(src.date || dateKey) : null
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
    return { items: items, mode: rm.mode, setting: rm.setting, auto: rm.auto, label: rm.label, autoWhy: rm.autoWhy || '', holidayLabel: rm.holidayLabel || '', vacationLabel: rm.vacationLabel || '', dayKey: dayKey, actualDayKey: actualKey, isWeekend: rm.isWeekend };
  }

  /* kid.routines 를 오늘의 합성 목록으로 교체 (기존 routineState · 타이머 · DOM 흐름 그대로 재사용) */
  function rebuildKid(kid, dateKey, modeSetting, family) {
    var res = synthesize(kid, dateKey, modeSetting, family);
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
  /* V1.5.16 (sw v37): 루틴 저장 슬롯(섹션별 1·2·3) — 키별 LWW (각 키에 u 타임스탬프) */
  function mergeSlotMap(a, b) {
    var out = {}, k;
    a = a || {}; b = b || {};
    for (k in a) if (Object.prototype.hasOwnProperty.call(a, k)) out[k] = clone(a[k]);
    for (k in b) if (Object.prototype.hasOwnProperty.call(b, k)) {
      if (!out[k] || (+b[k].u || 0) >= (+out[k].u || 0)) out[k] = clone(b[k]);
    }
    return out;
  }

  /* V1.5: 날짜별 · 항목별 { u, n, v } 맵 LWW 병합 (AR·1프로연산 개수 / 영어영상·토도원 O·X) */
  function mergeDatedMap(a, b) {
    var out = {}, d, k;
    a = a || {}; b = b || {};
    var dates = {};
    for (d in a) if (Object.prototype.hasOwnProperty.call(a, d)) dates[d] = 1;
    for (d in b) if (Object.prototype.hasOwnProperty.call(b, d)) dates[d] = 1;
    for (d in dates) {
      if (!Object.prototype.hasOwnProperty.call(dates, d)) continue;
      var A = a[d] || {}, B = b[d] || {}, t = {}, ids = {};
      for (k in A) if (Object.prototype.hasOwnProperty.call(A, k)) ids[k] = 1;
      for (k in B) if (Object.prototype.hasOwnProperty.call(B, k)) ids[k] = 1;
      for (k in ids) {
        if (!Object.prototype.hasOwnProperty.call(ids, k)) continue;
        var pick = newer(null, A[k] || null, B[k] || null, null);
        if (pick) t[k] = clone(pick);
      }
      if (Object.keys(t).length) out[d] = t;
    }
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
    out.learn = mergeDatedMap(ka.learn, kb.learn);
    out.toggles = mergeDatedMap(ka.toggles, kb.toggles);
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

    /* V1.5.16 (sw v37): 루틴 저장 슬롯 (아이별·섹션별 1·2·3) — 키별 LWW */
    out.routineSlots = mergeSlotMap(a.routineSlots, b.routineSlots);

    /* family */
    var fa = a.family || {}, fb = b.family || {};
    var fam = clone(tsOf(fb) >= tsOf(fa) ? fb : fa);
    if ((+fb.memoU || 0) >= (+fa.memoU || 0)) fam.memo = fb.memo;
    else fam.memo = fa.memo;
    if ((+fb.cheerU || 0) >= (+fa.cheerU || 0)) fam.cheer = fb.cheer || '';
    else fam.cheer = fa.cheer || '';
    fam.cheerU = Math.max(+fa.cheerU || 0, +fb.cheerU || 0);
    /* V1.6: 아빠 일정도 최신 저장 우선(LWW) — 기기끼리 동기화 */
    if ((+fb.dadScheduleU || 0) >= (+fa.dadScheduleU || 0)) fam.dadSchedule = clone(Array.isArray(fb.dadSchedule) ? fb.dadSchedule : []);
    else fam.dadSchedule = clone(Array.isArray(fa.dadSchedule) ? fa.dadSchedule : []);
    fam.dadScheduleU = Math.max(+fa.dadScheduleU || 0, +fb.dadScheduleU || 0);
    /* V1.6 (sw v24): 주간 일정 · 방학 기간 · 공휴일 — 최신 저장 우선(LWW) */
    if ((+fb.weeklyHighlightsU || 0) >= (+fa.weeklyHighlightsU || 0)) fam.weeklyHighlights = clone(fb.weeklyHighlights || {});
    else fam.weeklyHighlights = clone(fa.weeklyHighlights || {});
    fam.weeklyHighlightsU = Math.max(+fa.weeklyHighlightsU || 0, +fb.weeklyHighlightsU || 0);
    if ((+fb.vacationRangesU || 0) >= (+fa.vacationRangesU || 0)) fam.vacationRanges = clone(Array.isArray(fb.vacationRanges) ? fb.vacationRanges : []);
    else fam.vacationRanges = clone(Array.isArray(fa.vacationRanges) ? fa.vacationRanges : []);
    fam.vacationRangesU = Math.max(+fa.vacationRangesU || 0, +fb.vacationRangesU || 0);
    if ((+fb.holidaysU || 0) >= (+fa.holidaysU || 0)) fam.holidays = clone(Array.isArray(fb.holidays) ? fb.holidays : []);
    else fam.holidays = clone(Array.isArray(fa.holidays) ? fa.holidays : []);
    fam.holidaysU = Math.max(+fa.holidaysU || 0, +fb.holidaysU || 0);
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
    /* V1.5: AR·1프로연산 개수 / 영어영상·토도원 O·X 주간 집계 */
    var learn = { ar: 0, calc: 0 }, toggles = { video: 0, todo: 0 }, dt, dv, lnDay, tgDay;
    var lnAll = kid.learn || {}, tgAll = kid.toggles || {};
    for (dt in lnAll) if (Object.prototype.hasOwnProperty.call(lnAll, dt) && dt >= days[0].date && dt <= days[6].date) {
      lnDay = lnAll[dt] || {};
      if (lnDay.ar && +lnDay.ar.n) learn.ar += Math.max(0, Math.floor(+lnDay.ar.n));
      if (lnDay.calc && +lnDay.calc.n) learn.calc += Math.max(0, Math.floor(+lnDay.calc.n));
    }
    for (dt in tgAll) if (Object.prototype.hasOwnProperty.call(tgAll, dt) && dt >= days[0].date && dt <= days[6].date) {
      tgDay = tgAll[dt] || {};
      dv = tgDay.video || {}; if (dv.v) toggles.video++;
      dv = tgDay.todo || {}; if (dv.v) toggles.todo++;
    }
    return {start:days[0].date,end:days[6].date,days:days,counts:counts,minutes:mins,books:books,routines:routines,habits:habits,logs:logs,praise:g.praise[days[0].date]||'',learn:learn,toggles:toggles};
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
  FD.vacationRangeOn = vacationRangeOn;
  FD.holidayOn = holidayOn;
  FD.validDateKey = validDateKey;
  FD.inferCategory = inferCategory;
  FD.normCategory = normCategory;
  FD.newSourceItem = newSourceItem;
  FD.normSourceItem = normSourceItem;
  FD.normDays = normDays;
  FD.itemDays = itemDays;
  FD.itemOnWeekday = itemOnWeekday;
  FD.daysLabel = daysLabel;
  FD.setItemDays = setItemDays;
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

  /* ============================================================
     투아이 아이콘 (GIPHY twoaimom 스타일 · 모노라인 + 파스텔 포인트)
     - 딥그린 모노라인(#1E3D2E) + 버터/피치/민트/라벤더/스카이/핑크/크림 · AI 음영/그라데이션 없음
     - FD.icon(name, size) → 인라인 SVG 문자열 (ES5 · iOS 9.3.2 호환)
     - FD.iconFromEmoji('🐰', 18) → 저장된 아바타·이모지 문자를 같은 스타일 SVG 로 (데이터는 그대로 유지)
     - FD.mountIcons(root) → <span data-ico="home" data-isize="18"></span> 채우기
     ============================================================ */
  var TI_ICON_BODY = {
    home: '<path d="M5.2 20V10.4h13.6V20z" fill="#FCF6E8"/><path d="M2.8 11.6 12 4l9.2 7.6-1.7 2.1L12 7.5l-7.5 6.2z" fill="#F6DA7F"/><path d="M10.2 20v-4.3a1.8 1.8 0 0 1 3.6 0V20z" fill="#F2B8A6"/>',
    baby: '<circle cx="12" cy="13.4" r="7.4" fill="#FCF6E8"/><path d="M12.4 6.2c.2-1.7 1.9-2.5 3.1-1.5" stroke-width="1.27"/><circle cx="9.4" cy="13.2" r="1.05" fill="#1E3D2E" stroke="none"/><circle cx="14.6" cy="13.2" r="1.05" fill="#1E3D2E" stroke="none"/><path d="M10.1 16c1.1 1.2 2.7 1.2 3.8 0" stroke-width="1.13"/><circle cx="7.5" cy="15.4" r="1.35" fill="#FAD0DC" stroke="none"/><circle cx="16.5" cy="15.4" r="1.35" fill="#FAD0DC" stroke="none"/>',
    /* V1.5.5 (sw v26): 가족 4명 사람 얼굴 통일 — 같은 얼굴 원(r7.8)·눈·미소·볼터치 비율, stroke 1.4 */
    mom: '<circle cx="12" cy="4.2" r="2.9" fill="#FCE2EC"/><circle cx="12" cy="13.4" r="7.8" fill="#FCF6E8"/><circle cx="9.5" cy="13.9" r="1.05" fill="#1E3D2E" stroke="none"/><circle cx="14.5" cy="13.9" r="1.05" fill="#1E3D2E" stroke="none"/><path d="M10.3 16.5c.9 1 2.5 1 3.4 0"/><circle cx="7.5" cy="16.3" r="1.35" fill="#FAD0DC" stroke="none"/><circle cx="16.5" cy="16.3" r="1.35" fill="#FAD0DC" stroke="none"/><path d="M4.2 13.4a7.8 7.8 0 0 1 15.6 0c-2-2.1-4.6-3.3-7.8-3.3s-5.8 1.2-7.8 3.3z" fill="#FCE2EC"/>',
    /* 아빠: 안경 없음 — 깔끔한 짧은 머리(소프트 블루 #DCEBFF) + 사람 얼굴 */
    dad: '<circle cx="12" cy="13.4" r="7.8" fill="#FCF6E8"/><circle cx="9.5" cy="13.9" r="1.05" fill="#1E3D2E" stroke="none"/><circle cx="14.5" cy="13.9" r="1.05" fill="#1E3D2E" stroke="none"/><path d="M10.3 16.5c.9 1 2.5 1 3.4 0"/><circle cx="7.5" cy="16.3" r="1.35" fill="#FAD0DC" stroke="none"/><circle cx="16.5" cy="16.3" r="1.35" fill="#FAD0DC" stroke="none"/><path d="M4.1 12.9a7.9 7.9 0 0 1 15.8 0c-1.5-3.1-4.5-4.8-7.9-4.8s-6.4 1.7-7.9 4.8z" fill="#DCEBFF"/>',
    kid: '<ellipse cx="4.0" cy="17.8" rx="1.9" ry="2.9" transform="rotate(24 4.0 17.8)" fill="#F8CFC2"/><ellipse cx="20.0" cy="17.8" rx="1.9" ry="2.9" transform="rotate(-24 20.0 17.8)" fill="#F8CFC2"/><circle cx="12" cy="13.4" r="7.8" fill="#FCF6E8"/><circle cx="9.5" cy="13.9" r="1.05" fill="#1E3D2E" stroke="none"/><circle cx="14.5" cy="13.9" r="1.05" fill="#1E3D2E" stroke="none"/><path d="M10.3 16.5c.9 1 2.5 1 3.4 0"/><circle cx="7.5" cy="16.3" r="1.35" fill="#FAD0DC" stroke="none"/><circle cx="16.5" cy="16.3" r="1.35" fill="#FAD0DC" stroke="none"/><path d="M4.2 13.4a7.8 7.8 0 0 1 15.6 0c-2-2.1-4.6-3.3-7.8-3.3s-5.8 1.2-7.8 3.3z" fill="#F8CFC2"/><circle cx="5.0" cy="15.3" r="1.1" fill="#F6DA7F" stroke="none"/><circle cx="19.0" cy="15.3" r="1.1" fill="#F6DA7F" stroke="none"/>',
    /* V1.5.6 (sw v27) 하율(🐰) — 엄마·아빠와 같은 둥근 앞머리 헤어캡(#F8CFC2) + 아래·바깥으로 처지는 물방울 양갈래 + 노란 리본 */

    kid1: '<ellipse cx="4.0" cy="17.8" rx="1.9" ry="2.9" transform="rotate(24 4.0 17.8)" fill="#F8CFC2"/><ellipse cx="20.0" cy="17.8" rx="1.9" ry="2.9" transform="rotate(-24 20.0 17.8)" fill="#F8CFC2"/><circle cx="12" cy="13.4" r="7.8" fill="#FCF6E8"/><circle cx="9.5" cy="13.9" r="1.05" fill="#1E3D2E" stroke="none"/><circle cx="14.5" cy="13.9" r="1.05" fill="#1E3D2E" stroke="none"/><path d="M10.3 16.5c.9 1 2.5 1 3.4 0"/><circle cx="7.5" cy="16.3" r="1.35" fill="#FAD0DC" stroke="none"/><circle cx="16.5" cy="16.3" r="1.35" fill="#FAD0DC" stroke="none"/><path d="M4.2 13.4a7.8 7.8 0 0 1 15.6 0c-2-2.1-4.6-3.3-7.8-3.3s-5.8 1.2-7.8 3.3z" fill="#F8CFC2"/><circle cx="5.0" cy="15.3" r="1.1" fill="#F6DA7F" stroke="none"/><circle cx="19.0" cy="15.3" r="1.1" fill="#F6DA7F" stroke="none"/>',
    /* V1.5.6 (sw v27) 찬율(🐻) — 남자아이 바가지머리(#C9E8DC) + 꼬마 머리카락 · 앞머리선을 1.5칸 위로 올려 눈과 시원하게 분리 */

    kid2: '<circle cx="12" cy="13.4" r="7.8" fill="#FCF6E8"/><circle cx="9.5" cy="13.9" r="1.05" fill="#1E3D2E" stroke="none"/><circle cx="14.5" cy="13.9" r="1.05" fill="#1E3D2E" stroke="none"/><path d="M10.3 16.5c.9 1 2.5 1 3.4 0"/><circle cx="7.5" cy="16.3" r="1.35" fill="#FAD0DC" stroke="none"/><circle cx="16.5" cy="16.3" r="1.35" fill="#FAD0DC" stroke="none"/><path d="M4.0 12.2c0-4.7 3.3-8 8-8s8 3.3 8 8c-2.3-.9-5-1.5-8-1.5s-5.7.6-8 1.5z" fill="#C9E8DC"/><path d="M12 4.3c.4-.8 1.2-1.2 2.1-1"/>',
    moon: '<path d="M14.2 3.9a8.4 8.4 0 1 0 5.9 14.2A9.3 9.3 0 0 1 14.2 3.9z" fill="#F6DA7F"/><path d="M18.2 5.2l.5 1.3 1.3.5-1.3.5-.5 1.3-.5-1.3-1.3-.5 1.3-.5z" fill="#FCF6E8" stroke-width="1"/>',
    sun: '<circle cx="12" cy="12" r="4.5" fill="#F6DA7F"/><path d="M12 2.6v2M12 19.4v2M2.6 12h2M19.4 12h2M5.4 5.4l1.4 1.4M17.2 17.2l1.4 1.4M18.6 5.4l-1.4 1.4M6.8 17.2l-1.4 1.4"/>',
    partly: '<circle cx="8.6" cy="8.8" r="3.4" fill="#F6DA7F"/><path d="M8.6 2.8v1.5M2.6 8.8h1.5M4.3 4.5l1.1 1.1M12.9 4.5l-1.1 1.1"/><path d="M7.4 19.4h9.4a3.5 3.5 0 0 0 .5-7 4.9 4.9 0 0 0-9.4-1.2 3.9 3.9 0 0 0-.5 7.9z" fill="#FCF6E8"/>',
    cloud: '<path d="M6.4 19h11.2a4 4 0 0 0 .6-7.9 5.6 5.6 0 0 0-10.8-1.4A4.6 4.6 0 0 0 6.4 19z" fill="#FCF6E8"/>',
    rain: '<path d="M6.4 15.4h11.2a4 4 0 0 0 .6-7.9 5.6 5.6 0 0 0-10.8-1.4 4.6 4.6 0 0 0-1 9.3z" fill="#FCF6E8"/><path d="M8.4 18.2l-.9 2.6M12.2 18.2l-.9 2.6M16 18.2l-.9 2.6" stroke="#1E3D2E" stroke-width="1.27"/>',
    drizzle: '<path d="M6.4 14.6h11.2a4 4 0 0 0 .6-7.9 5.6 5.6 0 0 0-10.8-1.4 4.6 4.6 0 0 0-1 9.3z" fill="#FCF6E8"/><path d="M9 17.6l-.7 2M13 17.6l-.7 2M17 17.6l-.7 2" stroke="#1E3D2E" stroke-width="1.13"/>',
    snow: '<path d="M6.4 15h11.2a4 4 0 0 0 .6-7.9 5.6 5.6 0 0 0-10.8-1.4A4.6 4.6 0 0 0 6.4 15z" fill="#FCF6E8"/><circle cx="8.4" cy="18.6" r="1" fill="#1E3D2E" stroke="none"/><circle cx="12" cy="20.2" r="1" fill="#1E3D2E" stroke="none"/><circle cx="15.6" cy="18.6" r="1" fill="#1E3D2E" stroke="none"/>',
    storm: '<path d="M6.4 14.8h11.2a4 4 0 0 0 .6-7.9 5.6 5.6 0 0 0-10.8-1.4 4.6 4.6 0 0 0-1 9.3z" fill="#FCF6E8"/><path d="M12.7 16.4h2.8l-2 2.7h1.9l-3.8 3.3 1-2.7h-1.6z" fill="#F6DA7F" stroke-width="1.07"/>',
    fog: '<path d="M6.4 13.8h11.2a4 4 0 0 0 .6-7.9 5.6 5.6 0 0 0-10.8-1.4 4.6 4.6 0 0 0-1 9.3z" fill="#FCF6E8"/><path d="M6.6 17.4h10.8M8.6 20.2h7.4" stroke-width="1.2"/>',
    thermo: '<path d="M10.2 14.1V5.8a1.8 1.8 0 0 1 3.6 0v8.3a3.9 3.9 0 1 1-3.6 0z" fill="#FCF6E8"/><circle cx="12" cy="16.9" r="2.1" fill="#F2B8A6" stroke="none"/><path d="M12 15.4V7.2" stroke="#F2B8A6" stroke-width="1"/><path d="M15.8 7.4h1.8M15.8 10.4h1.8M15.8 13.4h1.8" stroke-width="1"/>',
    gear: '<path d="M10.4 3.2h3.2l.5 2.5c.6.2 1.1.4 1.6.7l2.3-1.1 2.3 2.3-1.1 2.3c.3.5.5 1 .7 1.6l2.5.5v3.2l-2.5.5c-.2.6-.4 1.1-.7 1.6l1.1 2.3-2.3 2.3-2.3-1.1c-.5.3-1 .5-1.6.7l-.5 2.5h-3.2l-.5-2.5c-.6-.2-1.1-.4-1.6-.7l-2.3 1.1-2.3-2.3 1.1-2.3c-.3-.5-.5-1-.7-1.6l-2.5-.5v-3.2l2.5-.5c.2-.6.4-1.1.7-1.6L3.1 7.6 5.4 5.3l2.3 1.1c.5-.3 1-.5 1.6-.7z" fill="#F6DA7F"/><circle cx="12" cy="12" r="3" fill="#FCF6E8"/>',
    soundOn: '<path d="M4 9.5h3.3L12 5.3v13.4l-4.7-4.2H4z" fill="#C6E2FA"/><path d="M15 9.2a4.3 4.3 0 0 1 0 5.6M17.6 6.8a7.6 7.6 0 0 1 0 10.4"/>',
    soundOff: '<path d="M4 9.5h3.3L12 5.3v13.4l-4.7-4.2H4z" fill="#FCF6E8"/><path d="M15.2 9.4l4.6 5.2M19.8 9.4l-4.6 5.2"/>',
    megaphone: '<path d="M4.6 10.2v3.6l2.8.8 9.2 4.3V5.1L7.4 9.4z" fill="#F6DA7F"/><path d="M7.4 14.6l1.4 3.4a1.4 1.4 0 0 0 2.6-1l-.8-1.9"/><path d="M19 9.4l1.6-1.4M19.6 12H21.4M19 14.6l1.6 1.4" stroke-width="1.13"/>',
    eyes: '<ellipse cx="7.3" cy="12" rx="3.7" ry="4.5" fill="#FCF6E8"/><ellipse cx="16.7" cy="12" rx="3.7" ry="4.5" fill="#FCF6E8"/><circle cx="8.1" cy="12" r="1.7" fill="#1E3D2E" stroke="none"/><circle cx="15.9" cy="12" r="1.7" fill="#1E3D2E" stroke="none"/>',
    backpack: '<path d="M9.4 6.8V5.5a2.6 2.6 0 0 1 5.2 0v1.3"/><path d="M6.2 10.4a5.8 5.8 0 0 1 11.6 0v8.2a1.8 1.8 0 0 1-1.8 1.8H8a1.8 1.8 0 0 1-1.8-1.8z" fill="#F2B8A6"/><path d="M6.4 11.2c3.6-1.6 7.6-1.6 11.2 0" stroke-width="1"/><rect x="8.4" y="14.2" width="7.2" height="4.4" rx="1.7" fill="#F6DA7F"/><path d="M12 15.4v2" stroke-width="1"/>',
    calendar: '<rect x="3.8" y="5.4" width="16.4" height="15.2" rx="2.7" fill="#FCF6E8"/><path d="M3.8 8.4a3 3 0 0 1 3-3h10.4a3 3 0 0 1 3 3v1.9H3.8z" fill="#F6DA7F"/><path d="M8.2 3.4v3.6M15.8 3.4v3.6"/><circle cx="8.2" cy="13.6" r="1.1" fill="#AED5C4" stroke="none"/><circle cx="12" cy="13.6" r="1.1" fill="#AED5C4" stroke="none"/><circle cx="15.8" cy="13.6" r="1.1" fill="#AED5C4" stroke="none"/><circle cx="8.2" cy="17.2" r="1.1" fill="#AED5C4" stroke="none"/><circle cx="12" cy="17.2" r="1.1" fill="#AED5C4" stroke="none"/>',
    bell: '<path d="M12 4.2a5.7 5.7 0 0 1 5.7 5.7c0 3.6 1.1 5 1.7 5.7.4.5 0 1.3-.7 1.3H5.3c-.7 0-1.1-.8-.7-1.3.6-.7 1.7-2.1 1.7-5.7A5.7 5.7 0 0 1 12 4.2z" fill="#F6DA7F"/><path d="M9.6 19.3a2.5 2.5 0 0 0 4.8 0"/><path d="M12 4.1V2.8" stroke-width="1.2"/>',
    bellOff: '<path d="M8.4 8.1a5.7 5.7 0 0 1 9.3 4.5c0 2 .4 3.3.9 4.1M15.6 19.3H5.3c-.7 0-1.1-.8-.7-1.3.6-.7 1.7-2.1 1.7-5.7 0-.9.2-1.8.5-2.5" fill="#FCF6E8"/><path d="M9.6 19.5a2.5 2.5 0 0 0 4.8 0"/><path d="M4.4 4.4l15.2 15.2" stroke-width="1.27"/>',
    pencil: '<path d="M4.4 19.8l1-4 10.9-11a1.9 1.9 0 0 1 2.7 0l.3.3a1.9 1.9 0 0 1 0 2.7L8.4 18.7z" fill="#F6DA7F"/><path d="M4.4 19.8l1-4 3 3z" fill="#F2B8A6"/><path d="M14.4 6.8l2.9 2.9"/>',
    plus: '<circle cx="12" cy="12" r="8.8" fill="#F6DA7F"/><path d="M12 8.2v7.6M8.2 12h7.6" stroke-width="1.4"/>',
    rabbit: '<ellipse cx="9" cy="5.9" rx="2.2" ry="4.5" fill="#FCF6E8"/><ellipse cx="15" cy="5.9" rx="2.2" ry="4.5" fill="#FCF6E8"/><ellipse cx="9" cy="6.2" rx="0.9" ry="2.5" fill="#FAD0DC" stroke="none"/><ellipse cx="15" cy="6.2" rx="0.9" ry="2.5" fill="#FAD0DC" stroke="none"/><circle cx="12" cy="15.2" r="6.2" fill="#FCF6E8"/><circle cx="9.7" cy="14.4" r="1" fill="#1E3D2E" stroke="none"/><circle cx="14.3" cy="14.4" r="1" fill="#1E3D2E" stroke="none"/><path d="M11.1 16.5h1.8l-.9 1.1z" fill="#FAD0DC" stroke-width="1"/><path d="M12 17.6v1M10.7 18.6c.8.7 1.8.7 2.6 0" stroke-width="1"/><circle cx="7.9" cy="16.6" r="1.2" fill="#FAD0DC" stroke="none"/><circle cx="16.1" cy="16.6" r="1.2" fill="#FAD0DC" stroke="none"/>',
    bear: '<circle cx="6.9" cy="7.3" r="2.6" fill="#F2B8A6"/><circle cx="17.1" cy="7.3" r="2.6" fill="#F2B8A6"/><circle cx="12" cy="13.5" r="6.6" fill="#F2B8A6"/><ellipse cx="12" cy="15.8" rx="3.3" ry="2.6" fill="#FCF6E8" stroke-width="1"/><circle cx="9.4" cy="12.6" r="1" fill="#1E3D2E" stroke="none"/><circle cx="14.6" cy="12.6" r="1" fill="#1E3D2E" stroke="none"/><ellipse cx="12" cy="14.6" rx="1" ry="0.8" fill="#1E3D2E" stroke="none"/><path d="M12 15.4v1.1M10.8 16.9c.8.6 1.6.6 2.4 0" stroke-width="1"/>',
    fox: '<path d="M4.4 10.2 5.9 3.6l4.5 3.3z" fill="#F2B8A6"/><path d="M19.6 10.2 18.1 3.6l-4.5 3.3z" fill="#F2B8A6"/><path d="M4.1 10.2c2-2.5 4.9-3.8 7.9-3.8s5.9 1.3 7.9 3.8c0 5.3-3.4 9-7.9 9s-7.9-3.7-7.9-9z" fill="#F2B8A6"/><path d="M12 13.8c2 0 3.7 1.5 3.7 3.1-1.2 1.4-2.4 2.1-3.7 2.1s-2.5-.7-3.7-2.1c0-1.6 1.7-3.1 3.7-3.1z" fill="#FCF6E8" stroke-width="1"/><circle cx="8.8" cy="12" r="1" fill="#1E3D2E" stroke="none"/><circle cx="15.2" cy="12" r="1" fill="#1E3D2E" stroke="none"/><ellipse cx="12" cy="14.5" rx="1.1" ry="0.9" fill="#1E3D2E" stroke="none"/>',
    cat: '<path d="M5.6 9.8 6.6 4.2l4 2.9z" fill="#F6DA7F"/><path d="M18.4 9.8 17.4 4.2l-4 2.9z" fill="#F6DA7F"/><circle cx="12" cy="13.6" r="6.4" fill="#F6DA7F"/><circle cx="9.4" cy="12.8" r="1" fill="#1E3D2E" stroke="none"/><circle cx="14.6" cy="12.8" r="1" fill="#1E3D2E" stroke="none"/><path d="M11.1 14.8h1.8L12 16z" fill="#FAD0DC" stroke-width="1"/><path d="M12 16v1M10.8 17.2c.8.7 1.6.7 2.4 0" stroke-width="1"/><path d="M4.4 13.6h2.8M4.7 16.4l2.9-.6M19.6 13.6h-2.8M19.3 16.4l-2.9-.6" stroke-width="1"/>',
    panda: '<circle cx="6.8" cy="7.2" r="2.7" fill="#1E3D2E"/><circle cx="17.2" cy="7.2" r="2.7" fill="#1E3D2E"/><circle cx="12" cy="13.4" r="6.6" fill="#FCF6E8"/><ellipse cx="9.2" cy="12.7" rx="1.9" ry="2.3" transform="rotate(-18 9.2 12.7)" fill="#1E3D2E" stroke="none"/><ellipse cx="14.8" cy="12.7" rx="1.9" ry="2.3" transform="rotate(18 14.8 12.7)" fill="#1E3D2E" stroke="none"/><circle cx="9.6" cy="12.3" r="0.6" fill="#FCF6E8" stroke="none"/><circle cx="14.4" cy="12.3" r="0.6" fill="#FCF6E8" stroke="none"/><ellipse cx="12" cy="15.2" rx="1.1" ry="0.8" fill="#1E3D2E" stroke="none"/><path d="M10.4 17.2c1 .9 2.2.9 3.2 0" stroke-width="1"/>',
    chick: '<path d="M12.2 6.8c.1-1.5 1.2-2.4 2.4-2.2M12 6.6c-.5-1.2-1.6-1.6-2.5-1.1"/><circle cx="12" cy="13.6" r="6.6" fill="#F6DA7F"/><path d="M5.6 13.2c-1.5.6-1.7 2.4-.4 3.2" stroke-width="1.07"/><circle cx="9.6" cy="12.6" r="1.05" fill="#1E3D2E" stroke="none"/><circle cx="14.4" cy="12.6" r="1.05" fill="#1E3D2E" stroke="none"/><path d="M10.7 14.4h2.6L12 16.4z" fill="#F2B8A6" stroke-width="1"/><circle cx="7.9" cy="15" r="1.2" fill="#FAD0DC" stroke="none"/><circle cx="16.1" cy="15" r="1.2" fill="#FAD0DC" stroke="none"/>',
    lion: '<circle cx="12" cy="12.2" r="8.6" fill="#F6DA7F"/><circle cx="12" cy="12.2" r="5.4" fill="#FCF6E8"/><circle cx="9.8" cy="11.4" r="1" fill="#1E3D2E" stroke="none"/><circle cx="14.2" cy="11.4" r="1" fill="#1E3D2E" stroke="none"/><path d="M11 13.5h2l-1 1.2z" fill="#1E3D2E" stroke="none"/><path d="M12 14.7v1.1M10.8 16.2c.8.6 1.6.6 2.4 0" stroke-width="1"/>',
    koala: '<circle cx="6.5" cy="9.5" r="3.1" fill="#C5B9E4"/><circle cx="17.5" cy="9.5" r="3.1" fill="#C5B9E4"/><circle cx="12" cy="13.6" r="6.3" fill="#C5B9E4"/><circle cx="9.4" cy="12.6" r="1" fill="#1E3D2E" stroke="none"/><circle cx="14.6" cy="12.6" r="1" fill="#1E3D2E" stroke="none"/><ellipse cx="12" cy="15.3" rx="2.7" ry="2.2" fill="#FCF6E8" stroke-width="1"/><ellipse cx="12" cy="14.6" rx="1.3" ry="1.5" fill="#1E3D2E" stroke="none"/>',
    star: '<path d="M12 3.1l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 17l-5.4 2.9 1.1-6.1L3.2 9.5l6.1-.8z" fill="#F6DA7F"/>',
    sparkle: '<path d="M12 3.2c.8 4.8 2.4 6.4 8.6 8.8-6.2 2.4-7.8 4-8.6 8.8-.8-4.8-2.4-6.4-8.6-8.8 6.2-2.4 7.8-4 8.6-8.8z" fill="#F6DA7F"/>',
    heart: '<path d="M12 19.8S4.4 15.4 4.4 10a4.3 4.3 0 0 1 7.6-2.8A4.3 4.3 0 0 1 19.6 10c0 5.4-7.6 9.8-7.6 9.8z" fill="#FAD0DC"/>',
    bookKo: '<rect x="5" y="3.8" width="14.6" height="16.4" rx="2.5" fill="#F2B8A6"/><path d="M8.6 3.8v16.4"/><rect x="10.7" y="7.6" width="6" height="3.7" rx="1.2" fill="#FCF6E8" stroke-width="1"/>',
    bookEn: '<rect x="5" y="3.8" width="14.6" height="16.4" rx="2.5" fill="#C6E2FA"/><path d="M8.6 3.8v16.4"/><rect x="10.7" y="7.6" width="6" height="3.7" rx="1.2" fill="#FCF6E8" stroke-width="1"/>',
    gift: '<rect x="4.4" y="10.1" width="15.2" height="9.9" rx="2" fill="#F6DA7F"/><rect x="3.2" y="6.9" width="17.6" height="3.5" rx="1.5" fill="#F2B8A6"/><path d="M12 7v13"/><path d="M12 6.8c-1.5-2.8-4.7-2.8-4.7-.9 0 1.4 2.3 1.4 4.7.9zM12 6.8c1.5-2.8 4.7-2.8 4.7-.9 0 1.4-2.3 1.4-4.7.9z" fill="#FAD0DC"/>',
    sprout: '<path d="M12 20.2v-8.6"/><path d="M12 13.8c-3.5.4-5.5-1.4-5.9-4.3 3.3-.4 5.5 1.3 5.9 4.3z" fill="#AED5C4"/><path d="M12 11.4c.4-3 2.6-4.7 5.9-4.3-.4 2.9-2.4 4.7-5.9 4.3z" fill="#AED5C4"/><path d="M8.2 20.4h7.6"/>',
    play: '<path d="M8.4 5.6l10.2 6.4-10.2 6.4z" fill="#F6DA7F"/>',
    stop: '<rect x="6.2" y="6.2" width="11.6" height="11.6" rx="2.6" fill="#F2B8A6"/>',
    note: '<path d="M6 3.8h8.8l4 4v12.4a1.7 1.7 0 0 1-1.7 1.7H6a1.7 1.7 0 0 1-1.7-1.7V5.5A1.7 1.7 0 0 1 6 3.8z" fill="#FCF6E8"/><path d="M14.8 3.8v4h4" fill="#C6E2FA"/><path d="M7.8 11.6h8.4M7.8 14.8h8.4M7.8 17.6h5.4" stroke-width="1"/>',
    pin: '<circle cx="12" cy="8.4" r="3.8" fill="#F2B8A6"/><circle cx="10.6" cy="7.2" r="0.9" fill="#FCF6E8" stroke="none"/><path d="M12 12.2v8.4"/>',
    hourglass: '<path d="M6 3.8h12M6 20.2h12"/><path d="M7.6 3.8v2.6c0 2 4.4 4.1 4.4 5.6s-4.4 3.6-4.4 5.6v2.6M16.4 3.8v2.6c0 2-4.4 4.1-4.4 5.6s4.4 3.6 4.4 5.6v2.6"/><path d="M9.2 6.6h5.6c-.5 1.5-2 2.7-2.8 3.6-.8-.9-2.3-2.1-2.8-3.6zM9.5 18.4c.4-1.4 1.7-2.4 2.5-3.2.8.8 2.1 1.8 2.5 3.2z" fill="#F6DA7F" stroke-width="1"/>',
    basket: '<path d="M4.2 10.4h15.6l-1.6 8a1.7 1.7 0 0 1-1.7 1.4H7.5a1.7 1.7 0 0 1-1.7-1.4z" fill="#F6DA7F"/><path d="M8.4 10.4a3.6 3.6 0 0 1 7.2 0"/><path d="M8.2 13.6l.6 4.4M12 13.6v4.4M15.8 13.6l-.6 4.4" stroke-width="1"/>',
    lock: '<rect x="5.3" y="10.4" width="13.4" height="9.6" rx="2.5" fill="#F6DA7F"/><path d="M8.4 10.4V8a3.6 3.6 0 0 1 7.2 0v2.4"/><circle cx="12" cy="14.6" r="1.2" fill="#1E3D2E" stroke="none"/><path d="M12 15.6v2" stroke-width="1.13"/>',
    key: '<circle cx="7.8" cy="12" r="3.7" fill="#F6DA7F"/><circle cx="7.8" cy="12" r="1.3" fill="#FCF6E8" stroke-width="1"/><path d="M11.4 12h8.6M16.8 12v3M19.4 12v2.2"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.5.5l2.6-2.6a5 5 0 0 0-7-7l-1.5 1.5"/><path d="M14 11a5 5 0 0 0-7.5-.5l-2.6 2.6a5 5 0 0 0 7 7l1.5-1.5"/>',
    phone: '<rect x="7" y="3" width="10" height="18" rx="2.2" fill="#C6E2FA"/><path d="M10.6 6.2h2.8" stroke-width="1"/><circle cx="12" cy="17.6" r="1" fill="#1E3D2E" stroke="none"/>',
    save: '<path d="M4.4 5.6a1.2 1.2 0 0 1 1.2-1.2h10.8l3.2 3.2v10.8a1.2 1.2 0 0 1-1.2 1.2H5.6a1.2 1.2 0 0 1-1.2-1.2z" fill="#C6E2FA"/><rect x="8" y="4.4" width="7" height="4.4" rx="0.8" fill="#FCF6E8" stroke-width="1"/><rect x="7.4" y="12.6" width="9.2" height="6.2" rx="1" fill="#FCF6E8" stroke-width="1"/>',
    folder: '<path d="M3.4 7.2a1.6 1.6 0 0 1 1.6-1.6h4.4l2 2.2h7.6a1.6 1.6 0 0 1 1.6 1.6v8a1.6 1.6 0 0 1-1.6 1.6H5a1.6 1.6 0 0 1-1.6-1.6z" fill="#F6DA7F"/>',
    inbox: '<path d="M4 13.2l2.6-6.6a1.6 1.6 0 0 1 1.5-1h7.8a1.6 1.6 0 0 1 1.5 1L20 13.2v4.6a1.4 1.4 0 0 1-1.4 1.4H5.4A1.4 1.4 0 0 1 4 17.8z" fill="#AED5C4"/><path d="M12 6.8v5.4M9.6 10l2.4 2.4L14.4 10" stroke-width="1.13"/>',
    broom: '<path d="M18.6 4.2l-6.8 7.4"/><path d="M10.4 10.8l5.2 4.8-4.6 3.8-5-4.6z" fill="#F6DA7F"/><path d="M8.4 14.4l3.6 3.2M10.6 12.4l3.4 3" stroke-width="1"/>',
    bulb: '<path d="M8.5 13.4a5.5 5.5 0 1 1 7 0c-.8.8-1.1 1.5-1.1 2.5H9.6c0-1-.3-1.7-1.1-2.5z" fill="#F6DA7F"/><path d="M9.8 18.3h4.4M10.5 20.5h3"/>',
    info: '<circle cx="12" cy="12" r="8.6" fill="#C6E2FA"/><path d="M12 11v5.2" stroke-width="1.27"/><circle cx="12" cy="7.9" r="1.1" fill="#1E3D2E" stroke="none"/>',
    palette: '<path d="M12 3.8a8.2 8.2 0 0 0 0 16.4c1.4 0 2-.9 2-1.9 0-1.6 1-2.2 2.2-2.2h1.6a2.8 2.8 0 0 0 2.8-2.8c0-5-4-9.5-8.6-9.5z" fill="#FCF6E8"/><circle cx="8" cy="10.8" r="1.5" fill="#F6DA7F" stroke="none"/><circle cx="11.4" cy="7.6" r="1.5" fill="#F2B8A6" stroke="none"/><circle cx="15.4" cy="8.8" r="1.5" fill="#AED5C4" stroke="none"/><circle cx="16.6" cy="12.6" r="1.5" fill="#C5B9E4" stroke="none"/>',
    sync: '<path d="M19.2 11.2a7.3 7.3 0 0 0-12.8-4M4.8 12.8a7.3 7.3 0 0 0 12.8 4"/><path d="M6.3 3.9v3.4h3.4M17.7 20.1v-3.4h-3.4" stroke-width="1.2"/>',
    reload: '<circle cx="12" cy="12" r="8.4" fill="#F6DA7F"/><path d="M18.1 9.6A6.6 6.6 0 1 0 18.3 14.2"/><path d="M18.4 5.9v4.2h-4.2"/>',
    alarm: '<circle cx="12" cy="13" r="6.6" fill="#FCF6E8"/><path d="M5.4 7.8 4 5.5a3.4 3.4 0 0 1 4.4-1.5M18.6 7.8 20 5.5a3.4 3.4 0 0 0-4.4-1.5" fill="#F6DA7F"/><path d="M12 9.4v3.8l2.4 1.4"/><path d="M8.6 19.2l-1.3 1.6M15.4 19.2l1.3 1.6" stroke-width="1.13"/>',
    tree: '<path d="M12 3.4 6.4 10h2.4L5 15.4h3.2L4.6 20h14.8l-3.6-4.6H19L15.2 10h2.4z" fill="#AED5C4"/><path d="M12 20v1.4"/>',
    warn: '<path d="M12 4.2 21 19.2H3z" fill="#F6DA7F"/><path d="M12 10v4.2"/><circle cx="12" cy="16.7" r="1.05" fill="#1E3D2E" stroke="none"/>',
    fullscreen: '<path d="M4.4 9V5.6a1.2 1.2 0 0 1 1.2-1.2H9M15 4.4h3.4a1.2 1.2 0 0 1 1.2 1.2V9M19.6 15v3.4a1.2 1.2 0 0 1-1.2 1.2H15M9 19.6H5.6a1.2 1.2 0 0 1-1.2-1.2V15"/>',
    bookOpen: '<path d="M12 6.4C10.2 5 7.6 4.4 4.2 4.8v12.6c3.4-.4 6 .2 7.8 1.6 1.8-1.4 4.4-2 7.8-1.6V4.8c-3.4-.4-6 .2-7.8 1.6z" fill="#FCF6E8"/><path d="M12 6.4v12.6"/><path d="M6.6 8.4c1.2 0 2.4.2 3.4.6M6.6 11.4c1.2 0 2.4.2 3.4.6M17.4 8.4c-1.2 0-2.4.2-3.4.6M17.4 11.4c-1.2 0-2.4.2-3.4.6" stroke-width="1"/>',
    abc: '<rect x="4" y="4.4" width="16" height="15.2" rx="2.6" fill="#C6E2FA"/><path d="M8.8 15.8 11.4 8.6h1.2l2.6 7.2M9.9 13.4h4.2"/>',
    puzzle: '<path d="M9.8 4.4a2 2 0 0 1 4 0c0 .7-.4 1.1-.4 1.5h4v4c.4 0 .8-.4 1.5-.4a2 2 0 0 1 0 4c-.7 0-1.1-.4-1.5-.4v3.8h-4.2c0-.4.4-.8.4-1.5a2 2 0 0 0-4 0c0 .7.4 1.1.4 1.5H6v-3.8c.4 0 .8.4 1.5.4a2 2 0 0 0 0-4c-.7 0-1.1.4-1.5.4v-4h4c0-.4-.4-.8-.2-1.5z" fill="#C5B9E4"/>',
    check: '<circle cx="12" cy="12" r="8.6" fill="#AED5C4"/><path d="M8 12.4l2.8 2.8 5.4-5.8" stroke-width="1.4"/>',
    block: '<circle cx="12" cy="12" r="8.6" fill="#F2B8A6"/><path d="M6.2 6.2l11.6 11.6" stroke-width="1.4"/>',
    bus: '<rect x="4.2" y="5" width="15.6" height="12.4" rx="2.6" fill="#F6DA7F"/><path d="M4.2 10.4h15.6M8 5v5.4M16 5v5.4"/><circle cx="8" cy="17.4" r="1.9" fill="#FCF6E8"/><circle cx="16" cy="17.4" r="1.9" fill="#FCF6E8"/>',
    cabinet: '<rect x="4.4" y="4" width="15.2" height="16" rx="2.2" fill="#C6E2FA"/><path d="M12 4v16"/><path d="M8.8 12h.6M14.6 12h.6" stroke-width="1.33"/>',
    clipboard: '<rect x="5.4" y="5" width="13.2" height="15.6" rx="2.2" fill="#F6DA7F"/><rect x="8.6" y="3.2" width="6.8" height="3.4" rx="1.2" fill="#FCF6E8"/><path d="M8.4 10.4h7.2M8.4 13.6h7.2M8.4 16.8h4.6" stroke-width="1"/>',
    mail: '<rect x="3.4" y="5.6" width="17.2" height="12.8" rx="2.4" fill="#FCF6E8"/><path d="M4.6 7.4 12 13l7.4-5.6" stroke-width="1.2"/><path d="M4.8 17.4 9.4 12.8M19.2 17.4l-4.6-4.6" stroke-width="1"/><path d="M12 16.2c-1.5-1.1-2.6-2-2.6-3.1a1.3 1.3 0 0 1 2.6-.5 1.3 1.3 0 0 1 2.6.5c0 1.1-1.1 2-2.6 3.1z" fill="#FAD0DC" stroke-width="1"/>',
    layout: '<rect x="3.4" y="4.4" width="17.2" height="15.2" rx="2.4" fill="#FCF6E8"/><rect x="5.6" y="6.8" width="4" height="10.4" rx="1" fill="#F6DA7F" stroke-width="1"/><rect x="10.4" y="6.8" width="4" height="10.4" rx="1" fill="#F2B8A6" stroke-width="1"/><rect x="15.2" y="6.8" width="3.6" height="10.4" rx="1" fill="#AED5C4" stroke-width="1"/>',
    ar: '<rect x="3.8" y="4.4" width="12.6" height="15.2" rx="2.4" fill="#FCF6E8"/><path d="M6.8 8.8h6.8M6.8 12h4.8M6.8 15.2h5.8" stroke-width="1"/><path d="M17.4 9.4a3.4 3.4 0 0 1 0 5M19.8 7.2a6.6 6.6 0 0 1 0 9.4" stroke-width="1.13"/>',
    calc: '<rect x="5" y="3.6" width="14" height="16.8" rx="2.4" fill="#C6E2FA"/><rect x="7.2" y="5.8" width="9.6" height="3.2" rx="0.9" fill="#FCF6E8" stroke-width="1"/><circle cx="8.8" cy="12.2" r="1.05" fill="#F2B8A6" stroke="none"/><circle cx="12" cy="12.2" r="1.05" fill="#F6DA7F" stroke="none"/><circle cx="15.2" cy="12.2" r="1.05" fill="#AED5C4" stroke="none"/><circle cx="8.8" cy="15.4" r="1.05" fill="#AED5C4" stroke="none"/><circle cx="12" cy="15.4" r="1.05" fill="#F2B8A6" stroke="none"/><circle cx="15.2" cy="15.4" r="1.05" fill="#F6DA7F" stroke="none"/>',
    video: '<rect x="3.4" y="4.8" width="17.2" height="12.6" rx="2.4" fill="#FCF6E8"/><path d="M10.2 8.4 15 11.1l-4.8 2.7z" fill="#F2B8A6"/><path d="M8.4 20.2h7.2" stroke-width="1.2"/>',
    todo: '<rect x="5" y="3.6" width="14" height="16.8" rx="2.6" fill="#FCF6E8"/><circle cx="12" cy="7.6" r="1.1" fill="#F6DA7F" stroke-width="1"/><path d="M9.2 12.8l2 2 3.8-4.4" stroke-width="1.27"/>',
    _end: ''
  };

  /* 저장된 이모지 문자 → 투아이 아이콘 이름 (U+FE0F 변형 선택자는 tiNormEmoji 에서 제거) */
  var TI_EMOJI_ICON = {
    '🏠': 'home',
    '👶': 'baby',
    '👩': 'mom',
    '👧': 'kid',
    '🌙': 'moon',
    '☀': 'sun',
    '🌤': 'partly',
    '⛅': 'partly',
    '🌥': 'partly',
    '☁': 'cloud',
    '🌧': 'rain',
    '🌦': 'drizzle',
    '🌨': 'snow',
    '❄': 'snow',
    '🌩': 'storm',
    '⛈': 'storm',
    '🌫': 'fog',
    '🌡': 'thermo',
    '⚙': 'gear',
    '🔊': 'soundOn',
    '🔇': 'soundOff',
    '📣': 'megaphone',
    '👀': 'eyes',
    '🎒': 'backpack',
    '📅': 'calendar',
    '📆': 'calendar',
    '🗓': 'calendar',
    '🔔': 'bell',
    '🔕': 'bellOff',
    '✏': 'pencil',
    '✎': 'pencil',
    '＋': 'plus',
    '🐰': 'kid1',
    '🐻': 'kid2',
    '🦊': 'fox',
    '🐱': 'cat',
    '🐼': 'panda',
    '🐥': 'chick',
    '🦁': 'lion',
    '🐨': 'koala',
    '⭐': 'star',
    '🌟': 'star',
    '✨': 'sparkle',
    '💛': 'heart',
    '📕': 'bookKo',
    '📘': 'bookEn',
    '🎁': 'gift',
    '🌱': 'sprout',
    '▶': 'play',
    '■': 'stop',
    '📝': 'note',
    '📌': 'pin',
    '⏳': 'hourglass',
    '🧺': 'basket',
    '🔒': 'lock',
    '🔑': 'key',
    '🔗': 'link',
    '📱': 'phone',
    '💾': 'save',
    '📂': 'folder',
    '📥': 'inbox',
    '🧹': 'broom',
    '💡': 'bulb',
    'ℹ': 'info',
    '🎨': 'palette',
    '🔄': 'sync',
    '⏰': 'alarm',
    '🎄': 'tree',
    '⚠': 'warn',
    '⛶': 'fullscreen',
    '📚': 'bookOpen',
    '🔤': 'abc',
    '🧩': 'puzzle',
    '✅': 'check',
    '🚫': 'block',
    '🚌': 'bus',
    '🗄': 'cabinet',
    '📋': 'clipboard'
  };

  function tiNormEmoji(e) {
    return String(e == null ? '' : e).replace(/\uFE0F/g, '').replace(/\u200D/g, '').replace(/^\s+|\s+$/g, '');
  }
  function tiIcon(name, size) {
    var body = TI_ICON_BODY[name];
    if (!body) return '';
    var s = Math.round(Number(size) || 18);
    if (s < 8) s = 8;
    return '<svg class="ti ti-' + name + '" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false" style="vertical-align:middle">' +
      '<g fill="none" stroke="#1E3D2E" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">' + body + '</g></svg>';
  }
  function tiIconFromEmoji(emoji, size) {
    var raw = String(emoji == null ? '' : emoji);
    var name = TI_EMOJI_ICON[tiNormEmoji(raw)] || TI_EMOJI_ICON[raw] || '';
    if (name) return tiIcon(name, size || 18);
    return esc(raw);
  }
  function tiMountIcons(root) {
    var scope = root || document;
    var els = scope.querySelectorAll ? scope.querySelectorAll('[data-ico]') : [];
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      var nm = el.getAttribute('data-ico');
      var sz = parseInt(el.getAttribute('data-isize'), 10) || 18;
      if (nm && TI_ICON_BODY[nm]) el.innerHTML = tiIcon(nm, sz);
    }
  }
  FD.icon = tiIcon;
  FD.iconFromEmoji = tiIconFromEmoji;
  FD.mountIcons = tiMountIcons;
  FD.iconNames = function () { var out = []; for (var k in TI_ICON_BODY) { if (Object.prototype.hasOwnProperty.call(TI_ICON_BODY, k) && k !== '_end') out.push(k); } return out; };
  FD.emojiIcon = TI_EMOJI_ICON;

  global.FDV14 = FD;
})(typeof window !== 'undefined' ? window : this);
