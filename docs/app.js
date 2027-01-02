"use strict";
(function () {
  var DART_VIEW = "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=";
  var app = document.getElementById("app");
  var tip = document.getElementById("tip");
  var data = null;

  // 아티팩트(임베드) 모드: 데이터가 페이지에 들어 있고, 주소 대신 메모리로 화면을 바꿉니다.
  var embedEl = document.getElementById("embedded-data");
  var EMBED = !!embedEl;
  var memPath = "/news";
  // 첫 화면은 뉴스(2026-12-17, 그 전에는 일정): 주소에 화면이 없으면 뉴스로 엽니다
  if (!EMBED && (location.hash === "" || location.hash === "#")) { try { history.replaceState(history.state, "", "#/news"); } catch (e) {} }
  function curPath() { return EMBED ? memPath : (location.hash.replace(/^#/, "") || "/"); }
  // 화면 이동 기록: 휴대폰(갤럭시 등)의 뒤로 가기가 앱을 닫지 않고 앞 화면으로 돌아가게, 이동마다 기록을 쌓습니다.
  // 임베드(아티팩트)에서도 같은 방식(주소는 바꾸지 않고 기록만)으로 동작합니다.
  var hist = [curPath()], hi = 0, popSkip = 0, overlay = null, exitAt = 0;
  function pushH(st, url) {
    try { if (EMBED) history.pushState(st, ""); else history.pushState(st, "", url); return true; } catch (e) { return false; }
  }
  function replaceH(st, url) {
    try { if (EMBED) history.replaceState(st, ""); else history.replaceState(st, "", url); } catch (e) { /* 무시 */ }
  }
  function goPath(p, replace) {
    var cur = curPath();
    if (p === cur) { route(); return; }
    // 상세에서 다른 상세로(이전·다음) 넘어갈 때는 기록을 늘리지 않습니다
    if (replace == null) replace = /^\/deal\//.test(cur) && /^\/deal\//.test(p);
    if (replace) { hist[hi] = p; replaceH({ n: hi, p: p }, "#" + p); }
    else { hist = hist.slice(0, hi + 1); hist.push(p); hi++; if (!pushH({ n: hi, p: p }, "#" + p)) { hist.pop(); hi--; } }
    if (EMBED) memPath = p;
    route();
  }
  // 상세 닫기: 목록에서 연 상세면 기록 한 칸 뒤로(뒤로 가기와 같은 결과), 아니면 바탕 화면으로 바꿔 둡니다
  function closeTo(base) {
    if (hi > 0 && hist[hi - 1] === base) { try { history.back(); return; } catch (e) { /* 아래로 */ } }
    goPath(base, true);
  }
  // 팝업(필터·드롭다운 시트): 열 때 기록 한 칸을 쌓아 뒤로 가기로 닫히게 합니다
  function overlayOpen(close) {
    if (overlay) return;
    if (pushH({ n: hi, p: curPath(), ov: 1 }, "#" + curPath())) overlay = close;
  }
  function overlayDone() {
    if (!overlay) return;
    overlay = null; popSkip++;
    try { history.back(); } catch (e) { popSkip--; }
  }
  var toastTimer = null;
  function toast(msg) {
    var t = document.getElementById("toast");
    if (!t) { t = document.createElement("div"); t.id = "toast"; t.className = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
    t.textContent = msg; t.classList.add("on");
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove("on"); }, 1800);
  }
  window.addEventListener("popstate", function (e) {
    if (popSkip) { popSkip--; return; }
    var st = e.state || {};
    if (overlay && !st.ov) { var f = overlay; overlay = null; f(); return; }
    if (st.guard) {
      // 첫 화면에서 뒤로 가기: 한 번 더 누르면 종료(2초 안)
      if (Date.now() - exitAt < 2000) { popSkip = 0; try { history.back(); } catch (err) { /* 무시 */ } return; }
      exitAt = Date.now(); toast("뒤로 버튼을 한 번 더 누르면 종료합니다");
      pushH({ n: 0, p: hist[0] }, "#" + hist[0]); hi = 0;
      if (EMBED) memPath = hist[0];
      route(); return;
    }
    if (typeof st.n === "number") {
      hi = st.n; hist[hi] = st.p;
      if (EMBED) memPath = st.p;
      route();
    }
  });
  // 시작 시: 맨 앞에 '종료 확인' 칸을 두고 그 위에 현재 화면을 올립니다
  (function () {
    var p0 = curPath();
    replaceH({ guard: 1 }, EMBED ? undefined : "#/");
    pushH({ n: 0, p: p0 }, "#" + p0);
  })();

  var DEFAULTS = { status: "all", cand: "ipo", spac: false, year: "", board: "", sector: "", focus: "", cond: "", amend: "", q: "", sortKey: "date", sortDir: -1 };
  var state = Object.assign({}, DEFAULTS, { sYear: "", sPeriod: "5y", sUnit: "year", sWin: null, metric: "count", league: "count", fSeg: "all", fKey: "inst_demand_ratio", listScroll: 0, lSeg: "pre", sF: [], sTab: "ov", bKey: "inst", vBy: "method", uView: "perf" });
  try {
    var saved = JSON.parse(localStorage.getItem("ipo-db-view") || "null");
    if (saved) ["status", "spac", "year", "board", "sector", "focus", "cond", "amend", "sortKey", "sortDir", "sPeriod", "sUnit", "sWin", "metric", "league", "fSeg", "fKey", "lSeg", "sF", "sTab", "bKey", "vBy", "uView", "dView", "acTag", "vView", "feeBy", "shSec", "feeTk", "feeSc"].forEach(function (k) {
      if (k in saved) state[k] = saved[k];
    });
    if (saved && !saved.r5) { state.sPeriod = "5y"; state.sWin = null; state.sUnit = "year"; }   // 통계 개편(5번): 기본 기간을 최근 5년으로
  } catch (e) { /* 저장소를 쓸 수 없으면 기본값으로 시작 */ }
  function persist() {
    try {
      var o = {};
      ["status", "cand", "spac", "year", "board", "sector", "focus", "cond", "amend", "sortKey", "sortDir", "sPeriod", "sUnit", "sWin", "metric", "league", "fSeg", "fKey", "lSeg", "sF", "sTab", "bKey", "vBy", "uView", "dView", "acTag", "vView", "feeBy", "shSec", "feeTk", "feeSc"].forEach(function (k) { o[k] = state[k]; });
      o.r5 = 1;
      localStorage.setItem("ipo-db-view", JSON.stringify(o));
    } catch (e) { /* 무시 */ }
  }

  // ---------------------------------------------------------------- 공통 표기
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  // 숫자 서식기는 만들 때 비용이 커서 한 번만 만들어 둡니다(목록 860건을 그릴 때 수백 ms 차이).
  var NF = {};
  function nf(min, max) { var k = min + ":" + max; return NF[k] || (NF[k] = new Intl.NumberFormat("ko-KR", { minimumFractionDigits: min, maximumFractionDigits: max })); }
  function int(n) { return n == null ? "-" : nf(0, 3).format(Number(n)); }
  function eok(n) {
    if (n == null) return "-";
    var v = n / 1e8;
    return v >= 100 ? nf(0, 0).format(Math.round(v)) : nf(0, 1).format(v);
  }
  function pctText(v) { return (v > 0 ? "+" : "") + v.toFixed(1) + "%"; }
  var CORP_FORM = /\(주\)|㈜|\(유\)|\(재\)|\(사\)|주식회사|유한회사|유한책임회사/g;
  function name(d) {
    var n = (d.corp_name || "").replace(CORP_FORM, " ").replace(/\s+/g, " ").trim();
    return n || d.corp_name || d.corp_code;
  }
  var byCorp = {};
  function indexCorps() {
    byCorp = {};
    data.deals.forEach(function (d) { if (d.corp_code) (byCorp[d.corp_code] = byCorp[d.corp_code] || []).push(d); });
    Object.keys(byCorp).forEach(function (k) { byCorp[k].sort(function (a, b) { return a.first_rcept_no < b.first_rcept_no ? -1 : 1; }); });
  }
  function laterDeal(d) {
    return (byCorp[d.corp_code] || []).filter(function (x) { return x.first_rcept_no > d.first_rcept_no && x.is_ipo_candidate === 1; })[0] || null;
  }
  function earlierWithdrawn(d) {
    var xs = (byCorp[d.corp_code] || []).filter(function (x) { return x.first_rcept_no < d.first_rcept_no && x.status === "withdrawn" && x.is_ipo_candidate === 1; });
    return xs.length ? xs[xs.length - 1] : null;
  }
  function refileTag(d) {
    if (d.status === "withdrawn" && laterDeal(d)) return '<span class="tag b-etc" title="철회 후 다시 신고한 공모가 있습니다">재신고함</span>';
    if (earlierWithdrawn(d)) return '<span class="tag b-etc" title="이전 공모를 철회한 뒤 다시 신고한 공모입니다">재신고</span>';
    return "";
  }
  function isSpac(d) { return !!d.is_spac || /기업인수목적|스팩/.test(d.corp_name || ""); }
  // 상장 구분: KOSPI / KOSDAQ / KOSDAQ_TECH (원문의 상장 경로 서술, 시장은 KIND 예심 값 우선)
  var BOARDS = { KOSPI: "유가증권", KOSDAQ: "코스닥", KOSDAQ_TECH: "코스닥 기술특례" };
  var BOARD_SHORT = { KOSPI: "유가증권", KOSDAQ: "코스닥", KOSDAQ_TECH: "기술특례" };
  // 시장 필터: '코스닥'은 기술특례를 포함한 코스닥 전체, '코스닥 기술특례'는 그중 기술특례만
  function boardOk(d, b) {
    if (!b) return true;
    if (b === "KOSDAQ") return d.board === "KOSDAQ" || d.board === "KOSDAQ_TECH";
    if (d.tech_unknown && d.board === "KOSDAQ") return b === "KOSDAQ_TECH";
    return d.board === b;
  }
  // 배지: 시장(유가·코스닥)과 상장 경로(기술특례·성장성 특례·이익미실현)를 따로 붙입니다.
  // 기준 주관사(강조 대상): NH투자증권. 대표·공동·인수단 중 맡은 역할을 돌려줍니다(없으면 "")
  var FOCUS_NAME = "NH투자증권", FOCUS_SHORT = "NH";
  var SECTORS = ["바이오·제약", "의료기기", "반도체", "전자부품·디스플레이", "통신·전자기기", "기계·장비", "전기장비·2차전지",
    "자동차·운송장비", "화학·소재", "소비재·유통", "SW·IT서비스", "게임", "미디어·콘텐츠", "금융·지주", "서비스·기타"];
  function focusRole(d) {
    if (d._fr !== undefined) return d._fr;
    var r = "";
    if ((d.lead_underwriters || "").indexOf(FOCUS_NAME) >= 0) r = "대표";
    else if ((d.co_underwriters || "").indexOf(FOCUS_NAME) >= 0) r = "공동";
    else (d.underwriters || []).forEach(function (u) {
      if (!r && (u.actnmn || "").replace("엔에이치투자증권", FOCUS_NAME).indexOf(FOCUS_NAME) >= 0) r = u.actsen === "대표" ? "대표" : u.actsen === "공동" ? "공동" : "인수";
    });
    d._fr = r;
    return r;
  }
  // NH 강조: 칩 대신 주관사 글자에서 파란색. 공동·인수단이면 대표주관사 뒤에 "NH(공동)"을 덧붙임
  // 대표주관사가 여럿이고 그중 NH가 있으면 NH를 맨 앞에
  function nhFirst(a) { var i = a.findIndex(function (n) { return n.indexOf(FOCUS_NAME) >= 0; }); return i > 0 ? [a[i]].concat(a.slice(0, i), a.slice(i + 1)) : a; }
  function uwHtml(d, q, full) {
    var parts = nhFirst(splitNames(d.lead_underwriters)).map(function (n) {
      var t = full ? n : uwShort(n), h = q ? highlight(t, q) : esc(t);
      return n.indexOf(FOCUS_NAME) >= 0 ? '<b class="focus-t">' + h + "</b>" : h;
    });
    var r = focusRole(d);
    if (r && r !== "대표") parts.push('<b class="focus-t">' + (full ? FOCUS_NAME : FOCUS_SHORT) + "(" + r + ")</b>");
    return parts.length ? parts.join(", ") : "주관사 미확인";
  }
  function focusHi(s) { return nhFirst(splitNames(s)).map(function (n) { return n.indexOf(FOCUS_NAME) >= 0 ? '<b class="focus-t">' + esc(n) + "</b>" : esc(n); }).join(", "); }
  function boardTag(d, brief) {   // brief: 목록 카드용으로 기술평가 등급을 빼고 "기술"만
    var m = d.board === "KOSPI" ? '<span class="tag b-ks" title="유가증권시장">KS</span>'
      : (d.board === "KOSDAQ" || d.board === "KOSDAQ_TECH") ? '<span class="tag b-kq" title="코스닥">KQ</span>' : "";
    if (isSpac(d)) return m;
    var r = "";
    if (d.board === "KOSDAQ_TECH") {
      var growth = d.tech_track === "성장성 추천";
      var single = /^단수평가/.test(d.tech_mode || "");
      var gtxt = d.tech_grades && !growth && !brief ? (single ? "단수 " + bestGrade(d.tech_grades) : d.tech_grades.replace(/\s*,\s*/g, "·")) : "";
      r += '<span class="tag b-tech" title="코스닥 기술특례 · ' + esc(d.tech_track || "") + (d.tech_mode ? " · " + esc(d.tech_mode) : "") + (d.tech_agencies ? " · " + esc(d.tech_agencies) : "") + '">' +
        (growth ? "성장성 특례" : "기술") + (gtxt ? " " + esc(gtxt) : "") + "</span>";
    }
    if (d.alt_route) r += '<span class="tag b-route" title="이익미실현(테슬라) 요건 상장">' + esc(d.alt_route) + "</span>";
    return m + r;
  }
  var GRADE_ORDER = ["AAA", "AA", "A", "BBB", "BB", "B"];
  function bestGrade(gs) {
    return gs.split(/\s*,\s*/).sort(function (a, b) { return GRADE_ORDER.indexOf(a) - GRADE_ORDER.indexOf(b); })[0];
  }
  function modeText(d) {
    if (!d.tech_mode) return "";
    if (d.tech_mode === "재평가") return "재평가 등급";
    var basis = (d.tech_mode.match(/\((.+)\)/) || [])[1];
    return "단수평가" + (basis ? "(" + basis + ")" : "") + ": 1개 기관 A 이상으로 요건 충족";
  }
  function boardText(d) {
    if (!d.board) return "-";
    var t = BOARDS[d.board];
    if (d.board === "KOSDAQ_TECH" && d.tech_track) t += " (" + d.tech_track + (d.tech_grades ? " " + (/^단수평가/.test(d.tech_mode || "") ? "단수 " + bestGrade(d.tech_grades) : d.tech_grades.replace(/\s*,\s*/g, "·")) : "") + ")";
    if (d.board === "KOSDAQ" && d.alt_route) t += " (" + d.alt_route + " 요건)";
    if (d.tech_unknown && d.board === "KOSDAQ") t = "코스닥 (기술특례 여부 미확인)";
    return t;
  }
  // 검색: 일반 문자열 + 초성(자음) 검색. 'ㄷㅂ'는 '달바', 'ㅁㄹㅇㅅ'는 '미래에셋'에 맞습니다.
  var CHO = ["ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"];
  function isCho(c) { return CHO.indexOf(c) >= 0; }
  function choOf(c) {
    var code = c.charCodeAt(0) - 0xac00;
    return code >= 0 && code < 11172 ? CHO[Math.floor(code / 588)] : null;
  }
  function charMatch(tc, qc) { return tc === qc || (isCho(qc) && choOf(tc) === qc); }
  function findMatch(text, q) {
    if (!q) return -1;
    var t = text.toLowerCase(), k = q.toLowerCase().replace(/\s+/g, "");
    if (!k) return -1;
    var plain = t.indexOf(k);
    if (plain >= 0 && !/[ㄱ-ㅎ]/.test(k)) return { i: plain, n: k.length };
    // 공백을 건너뛰며 한 글자씩 비교 (초성 포함)
    for (var s0 = 0; s0 < t.length; s0++) {
      if (t[s0] === " ") continue;
      var i = s0, j = 0;
      while (i < t.length && j < k.length) {
        if (t[i] === " ") { i++; continue; }
        if (!charMatch(t[i], k[j])) break;
        i++; j++;
      }
      if (j === k.length) return { i: s0, n: i - s0 };
    }
    return -1;
  }
  // 비슷한 이름 찾기: 한글을 자음·모음으로 풀고(ㅐ=ㅔ, ㅒ=ㅖ, ㅙ=ㅞ=ㅚ), 자주 섞이는 영문 표기(LG=엘지 등)를
  // 맞춘 뒤, 검색어와 이름의 일부 구간이 자음·모음 1~2개 차이 안에 들면 비슷한 이름으로 봅니다.
  var JUNG = ["ㅏ", "ㅐ", "ㅑ", "ㅒ", "ㅓ", "ㅔ", "ㅕ", "ㅖ", "ㅗ", "ㅘ", "ㅙ", "ㅚ", "ㅛ", "ㅜ", "ㅝ", "ㅞ", "ㅟ", "ㅠ", "ㅡ", "ㅢ", "ㅣ"];
  var JONG = ["", "ㄱ", "ㄲ", "ㄳ", "ㄴ", "ㄵ", "ㄶ", "ㄷ", "ㄹ", "ㄺ", "ㄻ", "ㄼ", "ㄽ", "ㄾ", "ㄿ", "ㅀ", "ㅁ", "ㅂ", "ㅄ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"];
  var VOWEL_EQ = { "ㅐ": "ㅔ", "ㅒ": "ㅖ", "ㅙ": "ㅚ", "ㅞ": "ㅚ" };
  var LATIN_KO = [["에이치디", "hd"], ["엘지", "lg"], ["에스케이", "sk"], ["케이비", "kb"], ["엔에이치", "nh"], ["씨제이", "cj"], ["지에스", "gs"],
    ["케이티", "kt"], ["디비", "db"], ["아이비케이", "ibk"], ["비엔케이", "bnk"], ["에이아이", "ai"], ["아이엠", "im"], ["케이", "k"]];
  function latinize(t) {
    t = t.toLowerCase().replace(/\(주\)|㈜|주식회사|\s+/g, "");
    LATIN_KO.forEach(function (p) { t = t.split(p[0]).join(p[1]); });
    return t;
  }
  // 글자(음절) 단위로 쪼개고, 한글 음절은 자음·모음 배열로 둡니다(모음은 ㅐ=ㅔ 등으로 맞춤).
  function units(t) {
    var out = [];
    for (var i = 0; i < t.length; i++) {
      var c = t.charCodeAt(i) - 0xac00;
      if (c >= 0 && c < 11172) {
        var j = JUNG[Math.floor((c % 588) / 28)], jo = JONG[c % 28];
        out.push(jo ? [CHO[Math.floor(c / 588)], VOWEL_EQ[j] || j, jo] : [CHO[Math.floor(c / 588)], VOWEL_EQ[j] || j]);
      } else out.push([VOWEL_EQ[t[i]] || t[i]]);
    }
    return out;
  }
  var UNIT_CACHE = {};
  function unitsOf(t) { return UNIT_CACHE[t] || (UNIT_CACHE[t] = units(latinize(t))); }
  function jdist(x, y) {        // 음절 하나의 자음·모음 편집 거리(최대 3칸)
    if (x.length === y.length && x.join("") === y.join("")) return 0;
    var p = [], i, j;
    for (j = 0; j <= y.length; j++) p[j] = j;
    for (i = 1; i <= x.length; i++) {
      var c = [i];
      for (j = 1; j <= y.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
      p = c;
    }
    return p[y.length];
  }
  // 검색어와 같은 글자 수의 이름 구간을 하나씩 대 보며, 자음·모음 차이 합과 틀린 글자 수가 기준 안인 구간 중 가장 가까운 것
  function fzWin(a, b, lim) {
    var m = b.length, best = null;
    for (var s0 = 0; s0 + m <= a.length; s0++) {
      var tot = 0, diff = [];
      for (var k = 0; k < m && tot <= lim; k++) {
        var d = jdist(a[s0 + k], b[k]);
        if (d) { tot += d; diff.push(k); }
      }
      if (tot <= lim && diff.length <= lim && (!best || tot < best.tot)) { best = { s: s0, diff: diff, tot: tot }; if (!tot) break; }
    }
    return best;
  }
  // 영문 약칭 변환은 이름 중간 글자까지 바꿔 버릴 수 있어(에이엔에이치 → 에이nh), 변환 전 글자끼리도 한 번 더 비교합니다.
  var RAW_CACHE = {};
  function rawKey(t) { return t.toLowerCase().replace(/\(주\)|㈜|주식회사|\s+/g, ""); }
  function rawUnitsOf(t) { return RAW_CACHE[t] || (RAW_CACHE[t] = units(rawKey(t))); }
  function fuzzyHit(text, q, lim) { return !!(fzWin(unitsOf(text), units(latinize(q)), lim) || fzWin(rawUnitsOf(text), units(rawKey(q)), lim)); }
  // 허용 기준: 검색어 길이(영문 약칭 변환 후 글자 수) 2~5글자는 자음·모음 1개, 6글자 이상은 2개까지.
  // 한 글자, 초성 검색은 정확히 일치하는 것만 찾습니다.
  function fuzzyLimit(q) {
    var k = latinize(q.replace(/\s+/g, "")), syl = (k.match(/[가-힣]/g) || []).length;
    if (/[ㄱ-ㅎ]/.test(k)) return 0;
    if (k.length >= 6) return 2;
    if (syl >= 2 || k.length >= 3) return 1;
    return 0;
  }
  function fuzzyMatch(text, q) {
    var lim = fuzzyLimit(q);
    if (!lim || !text) return false;
    return fuzzyHit(text, q, lim);
  }
  function highlight(text, q) {
    var t = esc(text);
    var m = findMatch(text, q);
    if (m === -1) return t;
    return esc(text.slice(0, m.i)) + "<mark>" + esc(text.slice(m.i, m.i + m.n)) + "</mark>" + esc(text.slice(m.i + m.n));
  }  // 비슷한 이름으로만 걸린 경우: 다른 글자에 점선 밑줄을 긋습니다(영문 약칭 변환으로 맞은 경우는 밑줄 없이).
  function fuzzyMark(text, q) {
    var idx = [], ch = [];
    for (var i = 0; i < text.length; i++) if (!/\s/.test(text[i])) { idx.push(i); ch.push(text[i].toLowerCase()); }
    var qc = rawKey(q), w = fzWin(units(ch.join("")), units(qc), fuzzyLimit(q));
    if (!w) { qc = latinize(q); w = fzWin(units(ch.join("")), units(qc), fuzzyLimit(q)); }
    if (!w) return esc(text);
    var on = {};
    w.diff.forEach(function (k) { on[idx[w.s + k]] = 1; });
    // ㅐ/ㅔ처럼 같은 소리로 본 글자도 실제 글자가 다르면 밑줄
    for (var k = 0; k < qc.length && w.s + k < idx.length; k++) if (ch[w.s + k] !== qc[k]) on[idx[w.s + k]] = 1;
    var out = "";
    for (var j = 0; j < text.length; j++) out += on[j] ? "<u>" + esc(text[j]) + "</u>" : esc(text[j]);
    return out;
  }
  // 이름 표시: 정확히 맞으면 형광 표시, 비슷한 이름으로만 걸렸으면 점선 밑줄과 "비슷" 배지
  function hlName(text, q) {
    q = (q || "").trim();
    if (!q || findMatch(text, q) !== -1 || !fuzzyMatch(text, q)) return highlight(text, q);
    return fuzzyMark(text, q) + '<span class="fzb" title="검색어와 비슷한 이름">비슷</span>';
  }


  var STATUS = {
    review: { label: "예심 청구", tip: "상장예비심사를 청구했고 결과가 아직 나오지 않은 단계(한국거래소 KIND 기준)", icon: '<path d="M3.5 1.8h7M3.5 12.2h7M4.5 1.8c0 3 5 3.4 5 5.2s-5 2.2-5 5.2M9.5 1.8c0 3-5 3.4-5 5.2s5 2.2 5 5.2" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>' },
    approved: { label: "예심 승인", tip: "상장예비심사 승인을 받았고 증권신고서는 아직 내지 않은 단계", icon: '<path d="M7 1.6l1.5 1.2 1.9-.2.6 1.8 1.6 1-.6 1.8.6 1.8-1.6 1-.6 1.8-1.9-.2L7 12.4l-1.5-1.2-1.9.2-.6-1.8-1.6-1 .6-1.8-.6-1.8 1.6-1 .6-1.8 1.9.2z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M4.8 7.1l1.5 1.5 2.9-3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' },
    filed: { label: "신고서", tip: "증권신고서를 냈고 공모가는 아직 정해지지 않은 단계(수요예측 전·중)", icon: '<circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" stroke-width="1.8"/>' },
    price_fixed: { label: "가격 확정", tip: "발행조건확정 신고서로 공모가가 정해졌고 증권발행실적보고서는 아직인 단계(청약·납입)", icon: '<path d="M2.5 7.4l3 3 6-6.4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>' },
    completed: { label: "상장 완료", tip: "증권발행실적보고서 제출 후 상장일이 지난 공모", icon: '<path d="M3.5 12V2.5M3.5 3h7l-1.8 2.5L10.5 8h-7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/>' },
    withdrawn: { label: "철회", tip: "철회신고서를 낸 공모", icon: '<path d="M3 3l8 8M11 3l-8 8" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' }
  };
  function asOf() { return (data && data.last_list_date) || new Date().toISOString().slice(0, 10); }
  function statusLabel(d) {
    if (d.status === "completed") return upcoming(d) ? "상장 예정" : "상장 완료";
    return (STATUS[d.status] || STATUS.filed).label;
  }
  function upcoming(d) { return d.status === "completed" && d.listing_dt && d.listing_dt > asOf(); }
  // 필터용 진행 상태: 상장 완료(completed) 중 상장일이 아직 오지 않은 건은 "상장 예정"(upcoming)으로 따로 셉니다
  function stKey(d) { return upcoming(d) ? "upcoming" : d.status; }
  function chip(d) {
    var st = typeof d === "string" ? d : d.status;
    var s = STATUS[st] || STATUS.filed;
    var label = typeof d === "string" ? s.label : statusLabel(d);
    var up = typeof d !== "string" && upcoming(d);
    var tip = up ? "증권발행실적보고서를 냈고 상장일(" + d.listing_dt + ")이 아직 오지 않은 공모" : s.tip;
    return '<span class="chip ' + esc(st) + (up ? " upcoming" : "") + '" title="' + esc(tip || "") + '"><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">' + s.icon + "</svg>" + label + "</span>";
  }
  var NFR = {};   // 경쟁률: 천 단위 쉼표 없이(1234:1)
  function ratio(v, digits) {
    if (v == null) return null;
    var k = digits || 0;
    return (NFR[k] || (NFR[k] = new Intl.NumberFormat("ko-KR", { minimumFractionDigits: k, maximumFractionDigits: k, useGrouping: false }))).format(Number(v)) + ":1";
  }

  // 확정가가 희망 밴드의 어디에 놓였는지 (밴드가 없거나 단일 희망가면 판단하지 않음)
  var POS = ["초과", "상단", "밴드 내", "하단", "미달"];
  var POS_KEY = { "초과": "over", "상단": "top", "밴드 내": "in", "하단": "low", "미달": "under" };
  var POS_MARK = { "초과": "▲▲", "상단": "▲", "밴드 내": "●", "하단": "▼", "미달": "▼▼" };
  function position(d) {
    var lo = d.offer_price_low, hi = d.offer_price_high, f = d.final_price;
    if (!f || !lo || lo === hi) return null;
    if (f > hi) return "초과";
    if (f === hi) return "상단";
    if (f < lo) return "미달";
    if (f === lo) return "하단";
    return "밴드 내";
  }
  function pill(p) {
    return '<span class="pill p-' + POS_KEY[p] + '"><span class="m" aria-hidden="true">' + POS_MARK[p] + "</span>" + esc(p) + "</span>";
  }
  function vsTop(d) { return d.final_price && d.offer_price_high && d.offer_price_low !== d.offer_price_high ? (d.final_price / d.offer_price_high - 1) * 100 : null; }
  function bandText(d) {
    if (!d.offer_price_low) return "-";
    return d.offer_price_low === d.offer_price_high ? int(d.offer_price_low) : int(d.offer_price_low) + "~" + int(d.offer_price_high);
  }
  function srcMethod(d, field) {
    var s = (d.sources || []).filter(function (x) { return x.field_name === field; })[0];
    return s ? s.method : null;
  }
  // 수요예측 기일: short=true면 "10.28~11.03", 아니면 "2026-10-28 ~ 11-03"
  function demandText(d, short) {
    var a = d.demand_start, b = d.demand_end;
    if (!a) return "";
    if (short) return a.slice(5).replace("-", ".") + (b && b !== a ? "~" + b.slice(5).replace("-", ".") : "");
    return a + (b && b !== a ? " ~ " + (b.slice(0, 4) === a.slice(0, 4) ? b.slice(5) : b) : "");
  }
  function pricingDate(d) {
    var no = d.fixed_rcept_no;
    return no ? no.slice(0, 4) + "-" + no.slice(4, 6) + "-" + no.slice(6, 8) : null;
  }
  function candOk(d, cand) {
    if (cand === "all") return true;
    if (cand === "ipo") return d.is_ipo_candidate === 1 && d.doc_signal !== 0;
    if (cand === "check") return d.is_ipo_candidate === 1 && d.doc_signal === 0;
    return d.is_ipo_candidate !== 1;
  }

  // ---------------------------------------------------------------- 라우팅
  var view = null;          // 시트 아래에 깔린 화면: "list" | "stats"
  var sheet = document.getElementById("sheet"), shade = document.getElementById("shade"), sbody = document.getElementById("sbody");
  var sheetId = null;
  function placeInd(container) {
    if (!container) return;
    var ind = container.querySelector(".ind");
    var on = container.querySelector('[aria-current="true"], [aria-pressed="true"]');
    if (!ind) return;
    if (!on || !on.offsetWidth) { ind.style.opacity = 0; return; }
    ind.style.width = on.offsetWidth + "px";
    ind.style.transform = "translateX(" + on.offsetLeft + "px)";
    ind.style.opacity = 1;
  }
  // 휴대폰 하단 화면 탭: 선택 알약(.pind)이 눌린 탭 자리로 미끄러져 이동(2026-12-06). 처음 자리 잡을 때는 이동 없이 바로 놓음
  function placePager() {
    var nav = document.querySelector("nav.pager"); if (!nav) return;
    var on = nav.querySelector('a[aria-current="true"]'), ind = nav.querySelector(":scope > .pind");
    if (!on || !on.offsetWidth) { if (ind) ind.style.opacity = "0"; nav.classList.remove("sl"); return; }
    var first = !ind;
    if (!ind) { ind = document.createElement("i"); ind.className = "pind"; ind.setAttribute("aria-hidden", "true"); nav.insertBefore(ind, nav.firstChild); }
    if (first) nav.classList.add("nt");
    ind.style.setProperty("--x", (on.offsetLeft + 4) + "px"); ind.style.setProperty("--w", (on.offsetWidth - 8) + "px");
    ind.style.opacity = ""; nav.classList.add("sl");
    if (first) { void ind.offsetWidth; requestAnimationFrame(function () { nav.classList.remove("nt"); }); }
  }
  window.addEventListener("resize", placePager);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(placePager);
  function setTabs(tab) {
    document.querySelectorAll(".tabs [data-tab], .pager [data-tab], .side [data-tab]").forEach(function (a) {
      if (a.dataset.tab === tab) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current");
    });
    document.documentElement.setAttribute("data-view", tab);   // 왼쪽 메뉴 화면: 검색창이 없는 통계·바이오는 빈 상단 줄을 없앰(style.css 「왼쪽 메뉴」)
    document.querySelectorAll(".side .side-sub").forEach(function (u) { if (u.dataset.for !== tab) u.innerHTML = ""; });
    placeInd(document.querySelector(".tabs"));
    placePager();
  }
  // ---------------------------------------------------------------- PC 화면(720px 이상: 모니터 반쪽 창 포함)
  // 상단 한 줄(제목 · 탭 · 검색 · 테마), 목록 탭은 목록과 상세를 나란히(상세는 오른쪽에 고정)
  var mqDesk = window.matchMedia("(min-width: 720px)");
  function isDock(tab) { return mqDesk.matches && (tab || view) === "list"; }
  // PC 왼쪽 메뉴(2026-12-25): 860px부터 아이콘 메뉴(76px), 1280px부터 글자 메뉴(208px)이고 통계·바이오 목차가 메뉴 안에 펼쳐짐.
  // 720~859px와 휴대폰은 그대로(상단 메뉴, 아래 막대). 메뉴는 아래 막대(nav.pager)의 링크와 아이콘을 복사해 만듦
  var mqSide = window.matchMedia("(min-width: 860px)"), mqSideW = window.matchMedia("(min-width: 1280px)");
  // 넓은 PC 창 채우기(2026-12-25, v264): 뉴스는 1440px부터 목록 | 읽기 칸 | 일정, 목록은 1280px부터 창 높이를 채우고 1600px부터 딜 카드 | 예심 | 상세
  var mqL2 = mqSideW, mqL3 = window.matchMedia("(min-width: 1600px)"), mqN3 = window.matchMedia("(min-width: 1440px)");
  function tocW() { return window.innerWidth > 719 && !mqSideW.matches ? 236 : 0; }   // 본문 안 목차가 차지하는 폭
  function deskTop() { var t = document.querySelector("header.top"); return t ? t.offsetHeight : 0; }
  var side = document.createElement("nav");
  (function () {
    side.className = "side"; side.setAttribute("aria-label", "화면");
    var wm = document.querySelector("header.top .wm");
    if (wm) { wm = wm.cloneNode(true); var d = document.createElement("div"); d.className = "wm"; d.setAttribute("aria-hidden", "true"); d.innerHTML = wm.innerHTML.replace(/wm-g\b/g, "wm-gs").replace(/wm-ag\b/g, "wm-ags"); side.appendChild(d); }
    document.querySelectorAll("nav.pager a[data-tab]").forEach(function (a) {
      side.appendChild(a.cloneNode(true));
      if (a.dataset.tab === "stats" || a.dataset.tab === "bio") { var u = document.createElement("div"); u.className = "side-sub"; u.dataset.for = a.dataset.tab; side.appendChild(u); }
    });
    var ft = document.createElement("div"); ft.className = "side-ft"; ft.innerHTML = '<span class="side-upd"></span>'; side.appendChild(ft);
    document.body.insertBefore(side, document.body.firstChild);
  })();
  // 화면 모드 버튼은 하나만 두고 폭에 따라 상단 줄과 왼쪽 메뉴 아래 사이를 옮김
  function sideSync() {
    var ta = document.querySelector(".topacts"), to = mqSide.matches ? side.querySelector(".side-ft") : document.querySelector("header.top");
    if (ta && to && ta.parentNode !== to) to.appendChild(ta);
  }
  sideSync();
  // PC 상단바 아래 흐림 띠: 조금이라도 스크롤했을 때만 보이게
  (function () { var on = false; var f = function () { var v = window.scrollY > 2; if (v !== on) { on = v; document.documentElement.classList.toggle("scrolled", v); } };
    window.addEventListener("scroll", f, { passive: true }); f(); })();
  function syncDock(tab) { document.documentElement.classList.toggle("dock", isDock(tab)); }
  var dockQuiet = false;
  function openFirstDocked() {
    // 화면에 보이는 목록(고른 묶음)의 첫 건을 오른쪽 상세에 띄움
    var el = document.querySelector("#result .cards .card[data-id], #result table.deals tr[data-id]");
    var id = el ? el.dataset.id : (filtered()[0] || {}).deal_id;
    if (!id) return;
    dockQuiet = true; openSheet(id); dockQuiet = false;
  }
  // 검색창: PC에서는 상단 줄로 옮기고, 휴대폰 폭이 되면 본문 맨 위로 되돌림
  function freeSearch() {   // 화면을 다시 그리기 전, 상단 줄에 남은 이전 검색창의 id를 떼어 새 검색창에 동작이 붙게 함
    document.querySelectorAll("header.top .tsrch [id]").forEach(function (e) { e.removeAttribute("id"); });
  }
  function dockSearch() {
    var top = document.querySelector("header.top");
    if (!top) return;
    var slot = top.querySelector(".tsrch");
    if (!slot) { slot = document.createElement("div"); slot.className = "tsrch"; top.insertBefore(slot, top.querySelector(":scope > .topacts")); }
    var fresh = document.querySelector("#app .srow"), held = slot.querySelector(".srow");
    if (mqDesk.matches) {
      if (fresh && fresh !== held) { slot.innerHTML = ""; slot.appendChild(fresh); }
      else if (held && !fresh && (view === "stats" || view === "bio")) slot.innerHTML = "";   // 통계, 바이오에는 검색창을 두지 않음: 앞 화면 것이 남지 않게
    } else if (held) {
      var c = document.querySelector("#app .content");
      if (c && !c.querySelector(".srow")) c.insertBefore(held, c.firstChild);
      slot.innerHTML = "";
    }
  }
  var routeSeq = 0, navHold = 0, curVT = null, lastVT = 0;
  function route() {
    if (typeof setNavUp === "function") setNavUp(false);
    var h = curPath();
    var m = h.match(/^\/deal\/(.+)$/), mb = h.match(/^\/bio\/(.+)$/);
    var tab = h.indexOf("/stats") === 0 ? "stats" : h === "/news" ? "news" : h === "/cal" ? "cal" : mb || h === "/bio" ? "bio" : m ? (view || "list") : "list";
    setTabs(tab);
    hideTip();
    var switching = !!(view && view !== tab && !m && !mb);
    if (view !== tab && !m) { if (tab === "stats") state.sTab = "kp"; if (tab === "bio") bioState.tab = "kp"; }   // 통계, 바이오에 들어오면 늘 핵심 지표부터
    if (switching) navHold = Date.now() + 900;   // 화면을 바꾸는 동안 스크롤 위치가 잠깐 밀려도 아래 막대를 숨기지 않음
    if (!switching) syncDock(tab);   // 탭을 바꿀 때는 새 화면을 그리는 같은 프레임에서 바꿈(이전 화면이 잠깐 좁아지거나 넓어지는 현상 방지)
    if (!data) {   // 뉴스는 딜 자료(큰 파일)를 기다리지 않고 먼저 그림. 그 사이 다른 탭을 누르면 안내를 두고, 자료가 오면 그 화면을 그림
      if (tab === "news") { if (newsD && view !== "news") renderNews(); }
      else if (view) { view = null; app.innerHTML = '<p class="hint">불러오는 중…</p>'; }
      return;
    }
    if (m) {
      if (!view) renderList();
      openSheet(decodeURIComponent(m[1]));
      return;
    }
    if (mb) {
      if (view !== "bio") renderBio();
      openBioSheet(decodeURIComponent(mb[1]));
      return;
    }
    if (!switching && !(isDock(tab) && sheetId)) closeSheet();   // PC 목록: 상세는 오른쪽에 계속 펼쳐 둠
    var draw = function () {
      if (switching) { syncDock(tab); if (!(isDock(tab) && sheetId)) closeSheet(); }
      if (tab === "stats") { if (view !== "stats") { statEnter(); window.scrollTo(0, 0); } }
      else if (tab === "bio") { if (view !== "bio") { renderBio(); window.scrollTo(0, 0); } }
      else if (tab === "cal") { if (view !== "cal") { renderCal(); window.scrollTo(0, 0); } }
      else if (tab === "news") { if (view !== "news") { renderNews(); window.scrollTo(0, 0); } }
      else if (view !== "list") { renderList(); window.scrollTo(0, 0); }
      if (isDock(tab) && !sheetId) openFirstDocked();
    };
    // 탭을 바꿀 때는 표시 막대가 먼저 움직이기 시작한 뒤(두 프레임 뒤) 화면을 그립니다.
    // 목록처럼 무거운 화면을 바로 그리면 그동안 애니메이션이 멈췄다가 튀어 보입니다.
    var token = ++routeSeq;
    if (curVT && view !== tab) { try { curVT.skipTransition(); } catch (e) { /* 무시 */ } curVT = null; }
    // 휴대폰에서 화면을 바꿀 때 아래 검색창, 하위 탭 막대가 이어지듯 모양을 바꾸게 함(View Transitions, 지원 안 하면 바로 바뀜)
    // 빠르게 연달아 누르면 앞 전환의 그리기가 늦게 실행돼 중간 화면이 잠깐 보였음(깜빡임): 그리기 직전에 최신 요청인지 다시 확인하고, 진행 중인 전환은 끊음
    var vtDraw = function () {
      if (token !== routeSeq) return;
      var busy = !!curVT || Date.now() - lastVT < 600;   // 앞 전환이 진행 중이거나 막 끝났으면(연달아 누름) 이번은 애니메이션 없이 바로 바꿈
      if (curVT) { try { curVT.skipTransition(); } catch (e) { /* 무시 */ } curVT = null; }
      if (switching && !busy && document.startViewTransition && window.innerWidth <= 719 && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        try {
          document.documentElement.classList.add("vt-dock");   // 전환하는 동안만 막대에 전환 이름(평소에는 유리 흐림이 보이도록)
          var vt = document.startViewTransition(function () { if (token === routeSeq) draw(); });
          curVT = vt; lastVT = Date.now();
          var vtEnd = function () { if (curVT === vt) curVT = null; if (!curVT) document.documentElement.classList.remove("vt-dock"); };
          vt.finished.then(vtEnd, vtEnd);
          vt.ready.catch(function () {}); vt.updateCallbackDone.catch(function () {});   // 끊긴 전환의 거절은 정상 흐름
          return;
        } catch (e) { /* 아래에서 바로 그림 */ }
      }
      draw();
    };
    if (view && view !== tab) requestAnimationFrame(function () { requestAnimationFrame(function () { if (token === routeSeq) vtDraw(); }); });
    else draw();
    document.title = (tab === "stats" ? "통계" : tab === "bio" ? "기술특례 바이오" : tab === "cal" ? "일정" : tab === "news" ? "뉴스" : "목록") + " · IPO Tracker";
  }
  function baseView() { return view === "stats" ? "/stats" : view === "bio" ? "/bio" : view === "cal" ? "/cal" : view === "news" ? "/news" : "/"; }

  // ---------------------------------------------------------------- 목록
  // 예심 청구 건: 청구 후 경과일과 최근 1년 승인 건의 청구→승인 소요일 중앙값(진행 정도 비교용)
  var _rvMed = null;
  function rvMedDays() {
    if (_rvMed != null) return _rvMed;
    var y1 = addDays(asOf(), -365), xs = (data.reviews || []).filter(function (r) { return r.f && r.d && r.d >= y1 && rvIpo(r) && rvKind(r) === "approved"; })
      .map(function (r) { return daysBetween(r.f, r.d); });
    _rvMed = medInt(xs) || 0;
    return _rvMed;
  }
  function rvElapsed(d) { return d.first_filing_dt ? daysBetween(d.first_filing_dt, asOf()) : null; }
  function isPre(d) { return d.status === "review" || d.status === "approved"; }
  function baseRows(ignoreStatus) {
    var q = state.q.trim().toLowerCase();
    return data.deals.filter(function (d) {
      if (!candOk(d, state.cand)) return false;
      if (!state.spac && isSpac(d)) return false;
      var ss = multi("status"), ys = multi("year");
      if (!ignoreStatus && ss.length && ss.indexOf(stKey(d)) < 0) return false;
      if (ys.length && ys.indexOf(d.first_filing_dt.slice(0, 4)) < 0) return false;
      if (!boardOk(d, state.board)) return false;
      var secs = multi("sector");
      if (secs.length && secs.indexOf(d.sector || "") < 0) return false;
      if (state.focus && !focusRole(d)) return false;
      if (state.focus === "lead" && focusRole(d) !== "대표") return false;
      var cs = multi("cond");
      if (cs.length && !cs.every(function (k) { return condOk(d, k); })) return false;
      var as = multi("amend");
      if (as.length) { var at = amendTags(d); if (!as.some(function (t) { return at[t]; })) return false; }
      if (q && findMatch(name(d), q) === -1 && findMatch((d.lead_underwriters || "") + "," + uwSet(d).join(",") + "," + uwShortStr(d.lead_underwriters), q) === -1 && !fuzzyMatch(name(d), q)) return false;
      return true;
    });
  }
  var SORTERS = {
    // 상장일(확정) → 예정일(38커뮤니케이션·KIND) → 예상 상장일(납입일+N영업일) → 없으면 최초 신고일
    date: function (d) { return d.listing_dt || d.listing_sched || d.listing_est || d.first_filing_dt; },
    inst: function (d) { return d.inst_demand_ratio; },
    retail: function (d) { return d.retail_ratio; },
    name: function (d) { return name(d); },
    lead: function (d) { return d.lead_underwriters || null; },
    status: function (d) { return d.status; },
    band: function (d) { return d.offer_price_high; },
    final: function (d) { return d.final_price; },
    vs: function (d) { return vsTop(d); },
    amount: function (d) { return d.offer_amount; },
    amend: function (d) { return d.structure ? amendCount(d) : null; },
    eff: function (d) { return d.fee ? (d.fee.effective_rate != null ? d.fee.effective_rate : null) : null; }
  };
  function filtered() {
    var rows = baseRows(false);
    var f = SORTERS[state.sortKey] || SORTERS.date, dir = state.sortDir;
    rows.sort(function (a, b) {
      var x = f(a), y = f(b);
      if (x == null && y == null) return 0;
      if (x == null) return 1;            // 값 없는 건은 정렬 방향과 무관하게 뒤로
      if (y == null) return -1;
      if (x < y) return -dir;
      if (x > y) return dir;
      return a.first_filing_dt < b.first_filing_dt ? 1 : -1;
    });
    return rows;
  }
  function years() {
    var s = {};
    data.deals.forEach(function (d) { s[d.first_filing_dt.slice(0, 4)] = 1; });
    return Object.keys(s).sort().reverse();
  }
  function opt(v, label, cur) { return '<option value="' + esc(v) + '"' + (v === cur ? " selected" : "") + ">" + esc(label) + "</option>"; }

  // ---- 드롭다운: 기본 <select>는 값과 change 이벤트를 그대로 맡고, 화면에는 자체 버튼과 목록을 보입니다.
  //      PC는 버튼 아래 팝오버, 휴대폰(≤719px)은 아래에서 올라오는 시트로 엽니다.
  var ddOpen = null;
  var CHECK = '<svg class="ck" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function ddLabel(sel) { var o = sel.options[sel.selectedIndex]; return o ? o.textContent : ""; }
  function enhanceSelects(root) {
    root.querySelectorAll("select.sel:not(.dd-native)").forEach(function (sel) {
      sel.classList.add("dd-native"); sel.tabIndex = -1; sel.setAttribute("aria-hidden", "true");
      var b = document.createElement("button");
      b.type = "button"; b.className = "sel dd"; b.setAttribute("aria-haspopup", "listbox"); b.setAttribute("aria-expanded", "false");
      b.setAttribute("aria-label", (sel.getAttribute("aria-label") || "") + ": " + ddLabel(sel));
      var so = sel.options[sel.selectedIndex], short = so && so.dataset.s;
      b.innerHTML = '<span class="dd-t">' + (short ? '<span class="lf">' + esc(ddLabel(sel)) + '</span><span class="ls">' + esc(short) + "</span>" : esc(ddLabel(sel))) + "</span>";
      if (sel.dataset.def != null && sel.value !== sel.dataset.def) b.classList.add("on");
      sel.after(b);
      b.addEventListener("click", function (e) { e.preventDefault(); if (ddOpen && ddOpen.btn === b) ddClose(true); else ddShow(sel, b); });
      b.addEventListener("keydown", function (e) {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); ddShow(sel, b); }
      });
      var lab = sel.closest("label");
      if (lab) lab.addEventListener("click", function (e) { if (!e.target.closest(".dd")) { e.preventDefault(); b.click(); } });
    });
  }
  function ddShow(sel, btn) {
    if (ddOpen) ddClose(false);
    var mobile = window.matchMedia("(max-width: 719px)").matches;
    var title = sel.getAttribute("aria-label") || "";
    var lid = "dd-" + sel.id;
    var h = "";
    var item = function (o) {
      if (o.hidden || (o.dataset.m && !mobile)) return "";
      var on = o.dataset.on != null ? o.dataset.on === "1" : o.selected;
      return '<button type="button" role="option" class="dd-o" tabindex="-1" data-v="' + esc(o.value) + '" aria-selected="' + on + '"><span>' + esc(o.textContent) + "</span>" + CHECK + "</button>";
    };
    Array.prototype.forEach.call(sel.children, function (c) {
      if (c.tagName === "OPTGROUP") {
        var lbl = c.getAttribute("label"), its = Array.prototype.map.call(c.children, item).join("");
        if (!its) return;
        h += '<div class="dd-g' + (c.dataset.grid ? " grid" : "") + '" role="group"' + (lbl ? ' aria-label="' + esc(lbl) + '"' : "") + ">" +
          (lbl ? '<div class="dd-h" aria-hidden="true">' + esc(lbl) + "</div>" : '<div class="dd-sep" aria-hidden="true"></div>') +
          '<div class="dd-items">' + its + "</div></div>";
      } else h += item(c);
    });
    var wrap = document.createElement("div");
    wrap.className = "dd-layer" + (mobile ? " sheet-mode" : "");
    wrap.innerHTML = (mobile ? '<div class="dd-scrim"></div>' : "") +
      '<div class="dd-panel" id="' + lid + '" role="listbox" aria-label="' + esc(title) + '">' +
      (mobile ? '<div class="dd-top"><span class="grab" aria-hidden="true"></span><b>' + esc(title) + '</b></div>' : "") +
      '<div class="dd-body">' + h + "</div></div>";
    document.body.appendChild(wrap);
    var panel = wrap.querySelector(".dd-panel");
    btn.setAttribute("aria-expanded", "true"); btn.setAttribute("aria-controls", lid); btn.classList.add("open");
    if (!mobile) ddPlace(panel, btn);
    var opts = Array.prototype.slice.call(panel.querySelectorAll(".dd-o"));
    var cur = panel.querySelector('.dd-o[aria-selected="true"]') || opts[0];
    ddOpen = { sel: sel, btn: btn, wrap: wrap, panel: panel, mobile: mobile };
    if (mobile) overlayOpen(function () { ddClose(false); });
    if (cur) { cur.focus({ preventScroll: true }); cur.scrollIntoView({ block: "nearest" }); }
    opts.forEach(function (o) {
      o.addEventListener("click", function () { ddPick(o.dataset.v); });
    });
    panel.addEventListener("keydown", function (e) {
      var i = opts.indexOf(document.activeElement), k = e.key;
      if (k === "ArrowDown" || k === "ArrowRight") { e.preventDefault(); (opts[Math.min(opts.length - 1, i + 1)] || opts[0]).focus(); }
      else if (k === "ArrowUp" || k === "ArrowLeft") { e.preventDefault(); (opts[Math.max(0, i - 1)] || opts[0]).focus(); }
      else if (k === "Home") { e.preventDefault(); opts[0].focus(); }
      else if (k === "End") { e.preventDefault(); opts[opts.length - 1].focus(); }
      else if (k === "Escape") { e.preventDefault(); e.stopPropagation(); ddClose(true); }
      else if (k === "Tab") { e.preventDefault(); ddClose(true); }
    });
    var scrim = wrap.querySelector(".dd-scrim");
    if (scrim) scrim.addEventListener("click", function () { ddClose(true); });
  }
  function ddPlace(panel, btn) {
    var r = btn.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight;
    var grid = panel.querySelector(".dd-g.grid");
    var w = Math.max(r.width, grid ? 280 : 196);
    panel.style.minWidth = w + "px";
    var pw = panel.offsetWidth, ph = panel.offsetHeight;
    var left = Math.min(Math.max(8, r.left), vw - pw - 8);
    var below = vh - r.bottom - 8, above = r.top - 8;
    var up = ph > below && above > below;
    var room = (up ? above : below) - 6;
    panel.style.maxHeight = Math.max(160, Math.min(room, 420)) + "px";
    panel.style.left = left + "px";
    if (up) { panel.style.bottom = (vh - r.top + 6) + "px"; panel.classList.add("up"); }
    else panel.style.top = (r.bottom + 6) + "px";
  }
  function ddPick(v) {
    var o = ddOpen; if (!o) return;
    var changed = o.sel.value !== v;
    ddClose(true);
    if (!changed) return;
    o.sel.value = v;
    o.sel.dispatchEvent(new Event("change", { bubbles: true }));
    // 다시 그린 화면의 같은 버튼으로 초점을 옮깁니다.
    var nb = document.getElementById(o.sel.id);
    nb = nb && nb.nextElementSibling;
    if (nb && nb.classList.contains("dd")) nb.focus({ preventScroll: true });
  }
  // 닫을 때 0.15초 동안 투명해진 뒤 지움(시트·팝업·말풍선 공통). 모션 줄이기에서는 전환이 없어 바로 사라짐
  function fadeOut(el) { el.classList.add("out"); setTimeout(function () { el.remove(); }, 150); }
  function ddClose(refocus) {
    var o = ddOpen; if (!o) return;
    ddOpen = null;
    if (o.mobile) overlayDone();
    o.btn.setAttribute("aria-expanded", "false"); o.btn.classList.remove("open"); o.btn.removeAttribute("aria-controls");
    if (o.mobile) {
      o.wrap.classList.add("closing");
      setTimeout(function () { o.wrap.remove(); }, 150);
    } else fadeOut(o.wrap);
    if (refocus && document.contains(o.btn)) o.btn.focus({ preventScroll: true });
  }
  // 바깥을 눌러 닫을 때는 그 클릭이 뒤의 행·버튼까지 가지 않게 막습니다.
  var ddSwallow = 0;
  document.addEventListener("pointerdown", function (e) {
    if (ddOpen && !ddOpen.mobile && !e.target.closest(".dd-panel") && !(e.target.closest(".dd") === ddOpen.btn)) { ddClose(false); ddSwallow = Date.now(); }
  }, true);
  document.addEventListener("click", function (e) {
    if (ddSwallow && Date.now() - ddSwallow < 800) { e.preventDefault(); e.stopPropagation(); }
    ddSwallow = 0;
  }, true);
  window.addEventListener("resize", function () { if (ddOpen && !ddOpen.mobile) ddClose(false); });
  window.addEventListener("scroll", function (e) {
    if (ddOpen && !ddOpen.mobile && !(e.target.closest && e.target.closest(".dd-panel"))) ddClose(false);
  }, true);

  var ST_LABEL = { all: "전체", review: "예심 청구", approved: "예심 승인", filed: "신고서 제출", price_fixed: "가격 확정", upcoming: "상장 예정", completed: "상장 완료", withdrawn: "철회" };
  // 진행 상태·신고 연도는 여러 개를 고를 수 있습니다. 값은 "filed,price_fixed"처럼 쉼표로 이은 문자열("all"·""는 전체)
  var MULTI = { status: ["review", "approved", "filed", "price_fixed", "upcoming", "completed", "withdrawn"], sector: SECTORS, cond: ["putback", "warrant", "mand", "cont", "joint", "sec", "pef", "dual", "retry", "konex", "foreign"],
    amend: ["일정", "밴드", "확정가", "밸류", "투자위험", "수수료", "자금사용", "유통물량 및 락업", "확약", "기타"] };
  function multi(k) {
    var v = state[k];
    return !v || v === "all" ? [] : String(v).split(",").filter(Boolean);
  }
  function toggleMulti(k, v) {
    if (!v || v === "all") { state[k] = DEFAULTS[k]; return; }
    var cur = multi(k), i = cur.indexOf(v);
    if (i >= 0) cur.splice(i, 1); else cur.push(v);
    var order = MULTI[k];
    cur.sort(order ? function (a, b) { return order.indexOf(a) - order.indexOf(b); } : function (a, b) { return b.localeCompare(a); });
    state[k] = cur.length ? cur.join(",") : DEFAULTS[k];
  }
  function yearText(ys) {
    var n = ys.map(Number).sort(function (a, b) { return a - b; });
    if (n.length === 1) return n[0] + "년 신고";
    var run = n.every(function (y, i) { return !i || y === n[i - 1] + 1; });
    if (run) return n[0] + "~" + n[n.length - 1] + "년 신고";
    return n.length <= 3 ? n.join("·") + "년 신고" : n[0] + "년 외 " + (n.length - 1) + "개 연도 신고";
  }
  function activeFilters() {
    var a = [], ss = multi("status"), ys = multi("year");
    if (ss.length) a.push({ k: "status", t: ST_LABEL[ss[0]] + (ss.length > 1 ? " 외 " + (ss.length - 1) : "") });
    if (state.board) a.push({ k: "board", t: BOARDS[state.board] });
    if (ys.length) a.push({ k: "year", t: yearText(ys) });
    var secs = multi("sector");
    if (secs.length) a.push({ k: "sector", t: secs[0] + (secs.length > 1 ? " 외 " + (secs.length - 1) : "") });
    if (state.focus) a.push({ k: "focus", t: FOCUS_SHORT + (state.focus === "lead" ? " 대표주관" : " 참여") });
    if (state.spac !== DEFAULTS.spac) a.push({ k: "spac", t: state.spac ? "스팩 포함" : "스팩 제외" });
    multi("cond").forEach(function (c) { var x = CONDS.filter(function (y) { return y[0] === c; })[0]; if (x) a.push({ k: "cond", v: c, t: x[1] }); });
    var am = multi("amend");
    if (am.length) a.push({ k: "amend", t: "정정 " + am[0] + (am.length > 1 ? " 외 " + (am.length - 1) : "") });
    return a;
  }
  var FILTER_ICON = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h14M5.5 10h9M8 15h4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  function renderList() {
    freeSearch();
    view = "list";
    var act = activeFilters();
    app.innerHTML = '<div class="content">' +
      '<div class="srow" role="search"><div class="sbox">' +
      '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="9" cy="9" r="6" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M13.5 13.5L17 17" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>' +
      '<input class="search" id="f-q" type="search" autocomplete="off" placeholder="검색어 입력" aria-label="기업명·주관사 검색(초성 가능)" value="' + esc(state.q) + '">' +
      '<button type="button" class="sclear" id="f-clear" aria-label="검색어 지우기"' + (state.q ? "" : " hidden") + '><svg viewBox="0 0 16 16"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button></div>' +
      '<button type="button" class="fbtn' + (act.length ? " on" : "") + '" id="f-menu" aria-haspopup="dialog" aria-expanded="false" aria-label="필터' + (act.length ? " " + act.length + "개 적용" : "") + '">' + FILTER_ICON +
      (act.length ? '<span class="fb-n">' + act.length + "</span>" : "") + "</button>" + xBtns("xa", "목록") + "</div>" +
      (act.length ? '<div class="afilters" aria-label="적용된 필터">' + act.map(function (f) {
        return '<button type="button" class="af" data-k="' + f.k + '"' + (f.v ? ' data-v="' + esc(f.v) + '"' : "") + ' aria-label="' + esc(f.t) + ' 필터 해제">' + esc(f.t) + '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg></button>';
      }).join("") + '<button type="button" class="linkbtn" id="f-reset">모두 지우기</button></div>' : "") +
      '<section class="ledger" aria-label="IPO 딜 목록"><div id="result"></div></section>' +
      '<p class="note">희망 밴드·확정가·경쟁률·상장일은 공시 원문에서 규칙으로 추출한 값입니다. 스팩 등 단일 희망가는 밴드에 한 값으로 표시하고, 밴드가 없는 건의 * 값은 신고서 기재 기준가입니다. 공모액은 확정 건은 확정 금액, 그 외는 신고서 기재 금액입니다. 상장사 유상증자 등은 제외했습니다.' +
      (data.last_list_date ? " 자료 기준: DART " + esc(data.last_list_date) + (data.kind_as_of ? " · KIND " + esc(data.kind_as_of) : "") + "." : "") + "</p>" +
      "</div>";
    var qi = document.getElementById("f-q"), qc = document.getElementById("f-clear");
    qi.addEventListener("input", function (e) { state.q = e.target.value; qc.hidden = !state.q; renderRows(); });
    qc.addEventListener("click", function () { state.q = ""; qi.value = ""; qc.hidden = true; renderRows(); qi.focus(); });
    document.getElementById("f-menu").addEventListener("click", function () { if (fpOpen) fpClose(true); else fpShow(); });
    app.querySelectorAll(".af").forEach(function (b) {
      b.addEventListener("click", function () { if (b.dataset.v) toggleMulti(b.dataset.k, b.dataset.v); else state[b.dataset.k] = DEFAULTS[b.dataset.k]; persist(); renderList(); });
    });
    var rb = document.getElementById("f-reset");
    if (rb) rb.addEventListener("click", resetFilters);
    document.querySelectorAll(".xa .xb").forEach(function (b) { b.addEventListener("click", function () { exportList(b.dataset.x); }); });
    renderRows();
  }
  // ---- 필터 패널: PC는 버튼 아래 팝오버, 휴대폰은 아래에서 올라오는 시트
  var fpOpen = null;
  function fpBody() {
    var counts = { all: 0, review: 0, approved: 0, filed: 0, price_fixed: 0, upcoming: 0, completed: 0, withdrawn: 0 };
    baseRows(true).forEach(function (d) { var k = stKey(d); counts.all++; counts[k] = (counts[k] || 0) + 1; });
    var secCounts = {};
    data.deals.forEach(function (d) { if (candOk(d, state.cand) && (state.spac || !isSpac(d)) && d.sector) secCounts[d.sector] = (secCounts[d.sector] || 0) + 1; });
    var ccCounts = {};
    baseRows(true).forEach(function (d) { CONDS.forEach(function (c) { if (condOk(d, c[0])) ccCounts[c[0]] = (ccCounts[c[0]] || 0) + 1; }); });
    var amCounts = {};
    baseRows(true).forEach(function (d) { var at = amendTags(d); Object.keys(at).forEach(function (t) { amCounts[t] = (amCounts[t] || 0) + 1; }); });
    var opt2 = function (k, v, label, n) {
      var on = k === "status" || k === "year" || k === "sector" || k === "amend" || k === "cond" ? (multi(k).length ? multi(k).indexOf(String(v)) >= 0 : v === "all" || v === "") : String(state[k]) === String(v);
      return '<button type="button" class="fo" data-k="' + k + '" data-v="' + esc(v) + '" aria-pressed="' + on + '">' + esc(label) +
        (n != null ? '<span class="n">' + n + "</span>" : "") + "</button>";
    };
    var st = ["all", "review", "approved", "filed", "price_fixed", "upcoming", "completed", "withdrawn"].filter(function (k) { return (k !== "review" && k !== "approved" && k !== "upcoming") || counts[k] || multi("status").indexOf(k) >= 0; });
    return '<div class="fp-sec"><div class="fp-h">진행 상태<small>여러 개 선택</small></div><div class="fp-opts">' + st.map(function (k) { return opt2("status", k, ST_LABEL[k], counts[k]); }).join("") + "</div></div>" +
      '<div class="fp-sec"><div class="fp-h">상장 시장</div><div class="fp-opts">' + opt2("board", "", "전체") +
      Object.keys(BOARDS).map(function (k) { return opt2("board", k, BOARDS[k]); }).join("") + "</div></div>" +
      '<div class="fp-sec"><div class="fp-h">신고 연도<small>여러 개 선택</small></div><div class="fp-opts years" id="fp-years">' + opt2("year", "", "전체") +
      years().map(function (y) { return opt2("year", y, y); }).join("") + "</div></div>" +
      '<div class="fp-sec"><div class="fp-h">업종<small>여러 개 선택</small></div><div class="fp-opts">' + opt2("sector", "", "전체") +
      SECTORS.filter(function (k) { return secCounts[k]; }).map(function (k) { return opt2("sector", k, k, secCounts[k]); }).join("") + "</div></div>" +
      '<div class="fp-sec"><div class="fp-h">공모 조건<small>모두 해당, 2024년 이후 신고 딜</small></div><div class="fp-opts">' +
      CONDS.map(function (c) { return opt2("cond", c[0], c[1], ccCounts[c[0]] || 0); }).join("") + "</div></div>" +
      '<div class="fp-sec"><div class="fp-h">정정 영역<small>기재정정에서 바뀐 영역, 여러 개 선택(하나라도 해당)</small></div><div class="fp-opts">' + opt2("amend", "", "전체") +
      MULTI.amend.filter(function (t) { return amCounts[t] || multi("amend").indexOf(t) >= 0; }).map(function (t) { return opt2("amend", t, t, amCounts[t] || 0); }).join("") + "</div></div>" +
      '<div class="fp-sec"><div class="fp-h">' + FOCUS_NAME + '</div><div class="fp-opts">' + opt2("focus", "", "전체") + opt2("focus", "any", "참여 딜") + opt2("focus", "lead", "대표주관") + "</div></div>" +
      '<div class="fp-foot"><label class="switch"><input type="checkbox" id="fp-spac"' + (state.spac ? " checked" : "") + ">스팩 포함</label>" +
      '<span class="sp"></span><button type="button" class="linkbtn" id="fp-reset">초기화</button>' +
      '<button type="button" class="fp-done" id="fp-done">' + filtered().length.toLocaleString("ko-KR") + "건 보기</button></div>";
  }
  function fpBind() {
    var o = fpOpen; if (!o) return;
    o.body.querySelectorAll(".fo").forEach(function (b) {
      b.addEventListener("click", function () {
        var k = b.dataset.k;
        if (k === "status" || k === "year" || k === "sector" || k === "amend" || k === "cond") toggleMulti(k, b.dataset.v); else state[k] = b.dataset.v;
        persist(); fpRefresh();
      });
    });
    o.body.querySelector("#fp-spac").addEventListener("change", function (e) { state.spac = e.target.checked; persist(); fpRefresh(); });
    o.body.querySelector("#fp-reset").addEventListener("click", function () {
      ["status", "spac", "year", "board", "sector", "focus", "cond", "amend"].forEach(function (k) { state[k] = DEFAULTS[k]; }); persist(); fpRefresh();
    });
    o.body.querySelector("#fp-done").addEventListener("click", function () { fpClose(true); });
  }
  function fpRefresh() {
    var o = fpOpen; if (!o) return;
    var sc = o.body.scrollTop;
    renderList();
    var nb = document.getElementById("f-menu");
    if (nb) { nb.setAttribute("aria-expanded", "true"); nb.classList.add("open"); o.btn = nb; }
    o.body.innerHTML = fpBody(); o.body.scrollTop = sc; fpBind();
  }
  function fpShow() {
    if (ddOpen) ddClose(false);
    var btn = document.getElementById("f-menu");
    var mobile = window.matchMedia("(max-width: 719px)").matches;
    var wrap = document.createElement("div");
    wrap.className = "dd-layer fp-layer" + (mobile ? " sheet-mode" : "");
    wrap.innerHTML = (mobile ? '<div class="dd-scrim"></div>' : "") +
      '<div class="dd-panel fp-panel" role="dialog" aria-label="필터">' +
      (mobile ? '<div class="dd-top"><span class="grab" aria-hidden="true"></span><b>필터</b></div>' : "") +
      '<div class="dd-body fp-body"></div></div>';
    document.body.appendChild(wrap);
    var panel = wrap.querySelector(".dd-panel");
    fpOpen = { btn: btn, wrap: wrap, panel: panel, body: wrap.querySelector(".fp-body"), mobile: mobile };
    if (mobile) overlayOpen(function () { fpClose(false); });
    fpOpen.body.innerHTML = fpBody(); fpBind();
    btn.setAttribute("aria-expanded", "true"); btn.classList.add("open");
    if (!mobile) {
      var r = btn.getBoundingClientRect();
      panel.style.width = Math.min(372, window.innerWidth - 16) + "px";
      panel.style.top = (r.bottom + 6) + "px";
      panel.style.left = Math.max(8, Math.min(r.right - panel.offsetWidth, window.innerWidth - panel.offsetWidth - 8)) + "px";
      panel.style.maxHeight = Math.max(240, window.innerHeight - r.bottom - 20) + "px";
    }
    var first = panel.querySelector('.fo[aria-pressed="true"]') || panel.querySelector(".fo");
    if (first) first.focus({ preventScroll: true });
    panel.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fpClose(true); } });
    var scrim = wrap.querySelector(".dd-scrim");
    if (scrim) scrim.addEventListener("click", function () { fpClose(true); });
  }
  function fpClose(refocus) {
    var o = fpOpen; if (!o) return;
    fpOpen = null;
    if (o.mobile) overlayDone();
    var btn = document.getElementById("f-menu");
    if (btn) { btn.setAttribute("aria-expanded", "false"); btn.classList.remove("open"); }
    if (o.mobile) { o.wrap.classList.add("closing"); setTimeout(function () { o.wrap.remove(); }, 150); } else fadeOut(o.wrap);
    if (refocus && btn) btn.focus({ preventScroll: true });
  }
  document.addEventListener("pointerdown", function (e) {
    if (fpOpen && !fpOpen.mobile && !e.target.closest(".fp-panel") && !e.target.closest("#f-menu")) { fpClose(false); ddSwallow = Date.now(); }
  }, true);
  function boardSelect(id) {
    return '<select class="sel" id="' + id + '" aria-label="상장 시장" data-def="">' + opt("", "전체 시장", state.board) + '<optgroup label="">' +
      Object.keys(BOARDS).map(function (k) { return opt(k, BOARDS[k], state.board).replace("<option ", '<option data-s="' + BOARD_SHORT[k] + '" '); }).join("") + "</optgroup></select>";
  }
  function syncReset() {
    var changed = state.status !== DEFAULTS.status || state.spac !== DEFAULTS.spac || state.year || state.board || state.q;
    var rb = document.getElementById("f-reset"), box = document.querySelector(".fopts");
    if (changed && !rb && box) {
      rb = document.createElement("button"); rb.type = "button"; rb.className = "linkbtn"; rb.id = "f-reset"; rb.textContent = "초기화";
      rb.addEventListener("click", resetFilters); box.appendChild(rb);
    } else if (!changed && rb) rb.remove();
  }
  function resetFilters() {
    ["status", "spac", "year", "board", "sector", "focus", "cond", "amend", "q"].forEach(function (k) { state[k] = DEFAULTS[k]; });
    persist(); renderList();
  }

  var COLS = [
    { key: "date", label: "상장일 / 신고일", cls: "c-date", x: function (d) { return d.listing_dt || (d.demand_start && d.status !== "withdrawn" ? "수요예측 " + demandText(d) : (d.status === "approved" ? "승인 " : d.status === "review" ? "청구 " : "신고 ") + (d.first_filing_dt || "")); } },
    { key: "name", label: "기업", cls: "c-name", x: function (d) { return name(d); } },
    { key: "lead", label: "대표주관", cls: "c-lead", x: function (d) { return d.lead_underwriters || ""; } },
    { key: "status", label: "상태", cls: "c-status", x: function (d) { return statusLabel(d); } },
    { key: "band", label: "희망 밴드(원)", cls: "c-band n", x: function (d) { return d.offer_price_low ? (d.offer_price_low === d.offer_price_high ? d.offer_price_low : d.offer_price_low + "~" + d.offer_price_high) : d.filed_price ? d.filed_price + "*" : ""; } },
    { key: "final", label: "확정가(원)", cls: "c-final n", x: function (d) { return d.final_price || ""; } },
    { key: "inst", label: "수요예측", xl: "수요예측 경쟁률(대1)", cls: "c-inst n", x: function (d) { return d.inst_demand_ratio != null ? ratio(d.inst_demand_ratio) : ""; } },
    { key: "retail", label: "일반청약", xl: "일반청약 경쟁률(대1)", cls: "c-retail n", x: function (d) { return d.retail_ratio != null ? ratio(d.retail_ratio) : ""; } },
    { key: "amount", label: "공모액(억원)", cls: "c-amt n", x: function (d) { return d.offer_amount != null ? Math.round(d.offer_amount / 1e7) / 10 : ""; } },
    { key: "amend", label: "정정 영역", cls: "c-amend", x: function (d) { return d.structure ? amendTop(d, 10).join(", ") : ""; } },
    { key: "eff", label: "실효요율", xl: "실효요율(%)", cls: "c-eff n", x: function (d) { return d.fee ? (d.fee.effective_rate != null ? d.fee.effective_rate : d.fee.base_rate != null ? d.fee.base_rate + "(기본·확정 전)" : "") : ""; } }
  ];
  // ---- 공모구조 조건, 정정 영역, 실효요율(2024년 이후 최초 신고 딜과 진행 중인 딜. 그 밖은 –)
  var ATAGS = MULTI.amend;
  function atag(t, n) { return '<span class="atag t' + ATAGS.indexOf(t) + '">' + esc(t) + (n > 1 ? "<b>" + n + "</b>" : "") + "</span>"; }
  function amendDocs(d) { return (d.filings || []).filter(function (f) { return f.changes && /기재정정/.test(f.report_nm || ""); }); }
  function amendCount(d) { return amendDocs(d).length; }
  function amendTags(d) {   // 기재정정 신고서 기준 영역별 횟수
    var c = {};
    amendDocs(d).forEach(function (f) { (f.changes.tags || []).forEach(function (t) { c[t] = (c[t] || 0) + 1; }); });
    return c;
  }
  function amendTop(d, k) { var c = amendTags(d); return ATAGS.filter(function (t) { return c[t]; }).sort(function (a, b) { return c[b] - c[a]; }).slice(0, k || 3); }
  function pct2(v, dg) { return v == null ? "–" : Number(v).toLocaleString("ko-KR", { minimumFractionDigits: dg == null ? 1 : dg, maximumFractionDigits: dg == null ? 1 : dg }) + "%"; }
  function effHtml(d, brief) {
    var f = d.fee;
    if (!f) return '<span class="dim">–</span>';
    if (f.effective_rate != null) return "<b>" + pct2(f.effective_rate, 2) + "</b>";
    if (f.base_rate != null) return '<span class="dim" title="확정 전: 기본수수료율">' + pct2(f.base_rate) + (brief ? "" : " 확정 전") + "</span>";
    return '<span class="dim">–</span>';
  }
  var CONDS = [["putback", "환매청구권"], ["warrant", "주관사 신주인수권"], ["mand", "의무취득"], ["cont", "조건부취득 발생"], ["joint", "공동목적보유확약"],
    ["sec", "구주매출 있음"], ["pef", "최대주주 PEF·FI"], ["dual", "중복상장"], ["retry", "예심 재도전"], ["konex", "코넥스 이전"], ["foreign", "외국기업"]];
  function condOk(d, k) {
    var s = d.structure;
    if (!s) return false;
    if (k === "putback") return !!(s.putback && s.putback.granted);
    if (k === "warrant") return !!(s.warrant && s.warrant.granted);
    if (k === "mand") return !!(s.mandatory_acq && s.mandatory_acq.shares > 0);
    if (k === "cont") return !!(s.contingent_acq && s.contingent_acq.occurred === true);
    if (k === "joint") return s.joint_lockup === true;
    if (k === "sec") return s.secondary_ratio > 0;
    if (k === "pef") return !!(s.major_holder && (s.major_holder.type === "PEF" || s.major_holder.type === "FI"));
    return s[{ dual: "dual_listing", retry: "retry", konex: "konex", foreign: "foreign" }[k]] === true;
  }
  // ---- 표 복사(TSV)와 CSV 내보내기: 목록은 현재 필터, 묶음, 정렬과 열 그대로, 통계는 화면의 표 그대로
  var COPY_ICON = '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="6.5" y="6.5" width="9" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M4.5 13V5.5a2 2 0 0 1 2-2H12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
  var CSV_ICON = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3.5v9M6 9l4 4 4-4M4 15.5h12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var listOut = [];   // renderRows가 마지막으로 표에 그린 행
  // 휴대폰 통계·바이오 조건 시트: 하위 탭 막대 오른쪽 조건 버튼(.cfbtn)으로 엽니다.
  // 위쪽 조건 막대(.sfilters)는 휴대폰에서 숨기고, 시트의 칩은 그 막대의 원래 컨트롤을 대신 눌러 같은 경로로 적용합니다.
  var cfOpen = null;
  function cfClose(refocus) {
    var o = cfOpen; if (!o) return;
    cfOpen = null; cfPend = null; overlayDone();
    o.wrap.classList.add("closing"); setTimeout(function () { o.wrap.remove(); }, 150);
    var b = (o.btn && document.contains(o.btn)) ? o.btn : app.querySelector(o.list ? ".lsbtn" : '.pseg [data-sq="cust"]');
    if (b) { b.setAttribute("aria-expanded", "false"); if (refocus) b.focus({ preventScroll: true }); }
  }
  function cfDirty() {   // 기본값과 다르면 조건 버튼에 노란 점
    if (view === "stats") return !!state.sWin || state.sPeriod !== "5y" || state.sUnit !== autoUnit(state.sPeriod) || !!state.board || !!state.spac;
    if (view === "bio") { var R = bioLosRange(), YS = bioLosYears(); return bioLosQ(R, YS) !== "10"; }
    return false;
  }
  function cfMark() { /* 2026-12-10부터 조건 버튼 대신 아래 기간 세그먼트가 지금 기간을 직접 보여 줌 */ }
  function cfChips(name, items) {   // items: [[값, 이름, 눌림]]
    return '<div class="cfchips" role="group" aria-label="' + esc(name) + '">' + items.map(function (it) {
      return '<button type="button" data-v="' + esc(it[0]) + '" aria-pressed="' + !!it[2] + '">' + esc(it[1]) + "</button>";
    }).join("") + "</div>";
  }
  function cfBody() {
    if (cfOpen && cfOpen.list) return lsBody();
    if (view === "bio") {
      var R = bioLosRange(), YS = bioLosYears();
      return '<h4>상장 연도 범위<small>끌거나, 아래 연도를 차례로 누름</small></h4><div class="cf-rg">' + bioLosSlider(R, YS) + "</div>" + cfYearRow(YS, R) +
        '<p class="cfnote">' + (cfPend != null ? "끝 연도를 누르면 " + cfPend + "년부터 그 해까지로 바뀝니다." : "한 해는 한 번, 여러 해는 시작과 끝 연도를 차례로 누릅니다. 기간은 바이오 화면의 모든 카드와 명단에 적용됩니다.") + "</p>";
    }
    var pe = document.getElementById("s-period"), bs = document.getElementById("s-board");
    if (!pe || !statNow) return "";
    var years = [].slice.call(pe.querySelectorAll("option")).map(function (o) { return +o.value; }).filter(function (v) { return v > 1900; }).sort();
    var y0 = Math.floor(statNow.from / 12), y1 = Math.floor(statNow.to / 12);
    var pool = listedDeals().filter(sampleOk), cnt = years.map(function (y) { return pool.filter(function (d) { return +listDate(d).slice(0, 4) === y; }).length; });
    var h = '<h4>연도 범위<small>끌거나, 아래 연도를 차례로 누름</small></h4><div class="cf-rg">' + rgSlider([y0, y1], years, cnt, "건") + "</div>" + cfYearRow(years, [y0, y1]) +
      (cfPend != null ? '<p class="cfnote">끝 연도를 누르면 ' + cfPend + "년부터 그 해까지로 바뀝니다.</p>" : "") +
      '<h4>단위</h4>' + segBtns("data-cfu", [["year", "연"], ["quarter", "분기"], ["month", "월"]], state.sUnit);
    if (bs) h += '<h4>시장</h4>' + cfChips("시장", [].slice.call(bs.querySelectorAll("option")).filter(function (o) { return o.value !== "__spac"; })
      .map(function (o) { return [o.value, o.value ? o.textContent : "전체 시장", o.value === state.board]; })).replace(/data-v=/g, 'data-cf="b" data-v=') +
      '<label class="switch cfspac"><input type="checkbox" data-cf="spac"' + (state.spac ? " checked" : "") + ">스팩 포함</label>";
    return h;
  }
  // 연도 칩: 처음 누른 해는 그 한 해로 바로 적용, 이어서 다른 해를 누르면 두 해 사이 전체로(최근 3·5·10년, 전체와 같으면 그 이름으로)
  var cfPend = null;
  function cfYearRow(YS, R) {   // 가로로 미는 연도 칩 한 줄. 왼쪽부터 최근 연도 → 과거(2026-12-10)
    return '<div class="cfchips cfyrow" role="group" aria-label="연도 누르기">' + YS.slice().sort(function (a, b) { return b - a; }).map(function (y) {
      var on = cfPend != null ? y === cfPend : (y === R[0] || y === R[1]), mid = cfPend == null && y > R[0] && y < R[1];
      return '<button type="button" data-cf="y" data-v="' + y + '" aria-pressed="' + on + '"' + (mid ? ' class="in"' : "") + ">" + y + "</button>";
    }).join("") + "</div>";
  }
  function cfRange(a, b) {   // 슬라이더나 연도 칩으로 고른 [시작, 끝] 연도 적용
    if (view === "bio") { bioState.losY = [a, b]; bioLosRedraw(); return; }
    var ys = Array.from(new Set(data.deals.map(listDate).filter(Boolean).map(function (x) { return +x.slice(0, 4); }))).filter(function (x) { return x <= +asOf().slice(0, 4); }).sort();
    var first = ys[0], last = ys[ys.length - 1], pre = null;
    if (a !== b && b === last) pre = a <= first ? "all" : a === last - 2 ? "3y" : a === last - 4 ? "5y" : a === last - 9 ? "10y" : null;
    state.sWin = null;
    if (a === b) { state.sPeriod = String(a); state.sUnit = autoUnit(state.sPeriod); }
    else if (pre) { state.sPeriod = pre; state.sUnit = autoUnit(pre); }
    else { state.sWin = { from: a + "-01", to: b + "-12" }; state.sPeriod = "custom"; state.sUnit = b - a >= 3 ? "year" : "quarter"; }
    persist(); renderStats();
  }
  function cfYear(y) {
    var a, b;
    if (cfPend == null) { cfPend = y; a = b = y; } else { a = Math.min(cfPend, y); b = Math.max(cfPend, y); cfPend = null; }
    cfRange(a, b);
  }
  function cfFill() {
    if (!cfOpen) return;
    var body = cfOpen.wrap.querySelector(".dd-body");
    var ae = document.activeElement, fk = ae && cfOpen.wrap.contains(ae) && ae.dataset ? [ae.dataset.cf, ae.dataset.v, ae.dataset.cfu] : null;
    var st = body.scrollTop; body.innerHTML = cfBody(); body.scrollTop = st;
    var yr = body.querySelector(".cfyrow");
    if (yr) {   // 연도 줄: 처음 열 때는 왼쪽 끝(최근 연도), 다시 그릴 때는 보던 자리 그대로
      yr.scrollLeft = cfOpen.rowX == null ? 0 : cfOpen.rowX;
      yr.addEventListener("scroll", function () { if (cfOpen) cfOpen.rowX = yr.scrollLeft; }, { passive: true });
    }
    if (fk) {   // 다시 그린 뒤에도 누른 칩에 초점을 두어 Escape 등 키 조작이 시트에 그대로 닿게
      var nf = fk[2] ? body.querySelector('[data-cfu="' + fk[2] + '"]') : fk[0] ? body.querySelector('[data-cf="' + fk[0] + '"]' + (fk[1] != null ? '[data-v="' + fk[1] + '"]' : "")) : null;
      (nf || cfOpen.wrap.querySelector(".cf-done") || body).focus({ preventScroll: true });
    }
    body.querySelectorAll("[data-cf]").forEach(function (b) {
      var k = b.dataset.cf, v = b.dataset.v;
      if (k === "spac") { b.addEventListener("change", function () { state.spac = b.checked; persist(); renderStats(); cfFill(); }); return; }
      b.addEventListener("click", function () {
        if (k === "go") { cfClose(false); setTimeout(function () { goCard(v); }, 120); return; }   // 시트를 닫으며 기록을 한 칸 되돌린 뒤(스크롤 복원이 끝난 뒤) 이동
        if (k === "y") cfYear(+v);
        else if (k === "p") { var pe = document.getElementById("s-period"); pe.value = v; pe.dispatchEvent(new Event("change")); }
        else if (k === "b") { state.board = v; persist(); renderStats(); }
        else if (k === "los") {
          var nb = app.querySelector('.bfilt [data-losq="' + v + '"]');
          if (v === "cust") { cfClose(false); if (nb) losPopOpen(nb); return; }
          if (nb) nb.click();
        }
        cfFill();
      });
    });
    var rg = body.querySelector(".cf-rg .los-rg");
    if (rg) losRgBind(rg, function (y0, y1) {   // 손을 떼거나 막대를 누르면 바로 적용(시트는 그대로, 연도 줄 표시만 갱신)
      cfPend = null; cfRange(y0, y1); cfFill();
    });
    body.querySelectorAll("[data-cfu]").forEach(function (b) { b.addEventListener("click", function () { state.sUnit = b.dataset.cfu; persist(); renderStats(); cfFill(); }); });
    cfMark();
  }
  // list가 참이면 통계·바이오 목록 시트(분야별 카드 이름, 누르면 그 카드로 이동), 아니면 연도·조건 시트
  function cfShow(list) {
    list = list === true;
    if (cfOpen) { cfClose(true); return; }
    cfPend = null;
    var what = view === "bio" ? "바이오" : "통계";
    var title = list ? what + " 목록" : view === "bio" ? "상장 연도 범위" : "연도·조건";
    var wrap = document.createElement("div");
    wrap.className = "dd-layer sheet-mode cf-layer" + (list ? " ls-layer" : "");
    wrap.innerHTML = '<div class="dd-scrim"></div><div class="dd-panel cf-panel' + (list ? " ls-panel" : "") + '" role="dialog" aria-modal="true" aria-label="' + title + '">' +
      '<div class="dd-top"><span class="grab" aria-hidden="true"></span><b>' + title + '</b></div><div class="dd-body"></div>' +
      (list ? "" : '<div class="cffoot"><button type="button" class="cf-reset">기본값</button><button type="button" class="cf-done">완료</button></div>') + "</div>";
    document.body.appendChild(wrap);
    var b = app.querySelector(list ? ".lsbtn" : '.pseg [data-sq="cust"]');
    cfOpen = { wrap: wrap, list: list, btn: b };
    overlayOpen(function () { cfClose(false); });
    if (b) b.setAttribute("aria-expanded", "true");
    wrap.querySelector(".dd-scrim").addEventListener("click", function () { cfClose(true); });
    if (!list) wrap.querySelector(".cf-done").addEventListener("click", function () { cfClose(true); });
    if (!list) wrap.querySelector(".cf-reset").addEventListener("click", function () {
      if (view === "bio") { bioState.losY = null; bioLosRedraw(); }
      else { state.sWin = null; state.sPeriod = "5y"; state.sUnit = "year"; state.board = ""; state.spac = false; persist(); renderStats(); }
      cfPend = null; cfFill();
    });
    wrap.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cfClose(true); } });
    cfFill();
    var f = wrap.querySelector(list ? ".ls-it.on" : '[aria-pressed="true"]') || wrap.querySelector(list ? ".ls-it" : ".cf-done"); if (f) f.focus({ preventScroll: true });
    if (list && f && f.scrollIntoView) f.scrollIntoView({ block: "center" });
  }
  // ---- 휴대폰 통계·바이오 아래 막대(2026-12-10 변형 4): 기간 세그먼트(3년·5년·10년·전체·연도) + 「목록」 버튼, 맨 위 고정 표시(분야 | 기간)
  function psegHtml(items, cur, what) {   // items: [[값, 이름]], 값 "cust"는 연도·조건 시트를 엶
    return '<div class="stabs-w pseg-w"><div class="pseg" role="group" aria-label="' + what + ' 기간">' + items.map(function (q) {
      return '<button type="button" data-sq="' + q[0] + '" aria-pressed="' + (q[0] === cur) + '"' + (q[0] === "cust" ? ' aria-haspopup="dialog" aria-expanded="false"' : "") + ">" + q[1] + "</button>";
    }).join("") + "</div></div>";
  }
  function lsBtnHtml(what) {
    return '<button type="button" class="cfbtn lsbtn" aria-haspopup="dialog" aria-expanded="false" aria-label="' + what + ' 목록"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M5 12h14M5 17h9"/></svg><span>목록</span></button>';
  }
  function plabelHtml(sec, per, kp) {   // kp: 통계 핵심 지표 탭에서 보일 기준(기간 설정과 별개인 올해 누적 대 작년 동기)
    return '<div class="plabel" data-per="' + esc(per) + '"' + (kp ? ' data-kp="' + esc(kp) + '"' : "") + '><b class="pl-sec">' + esc(sec) + '</b><i aria-hidden="true"></i><span class="pl-per">' + esc(per) + "</span></div>";
  }
  function plabelSet(c, sec, kpOn) {
    var pl = c && c.querySelector(".plabel"); if (!pl) return;
    pl.querySelector(".pl-sec").textContent = sec;
    pl.querySelector(".pl-per").textContent = kpOn && pl.dataset.kp ? pl.dataset.kp : pl.dataset.per;
  }
  // ---- 통계·바이오 한 페이지 나열(2026-12-10): 카드는 중요도 순으로 세로(PC는 왼쪽 번호 목차 + 2열 대시보드), 목록 순서와 같음
  var STAT_ORDER = [["st-score", "핵심 지표"], ["st-trend", "연도별 상장 추이"], ["st-demand", "수요예측 결과 추이"], ["st-val", "공모가 산정 근거"], ["st-after", "상장 후 성과"],
    ["st-tech", "기술특례 분석"], ["st-uw", "주관사"], ["st-sched", "심사와 공모 일정"], ["st-sector", "업종별 현황"], ["st-share", "코스닥 섹터별 비중"], ["st-bucket", "구간별 상장일 성과"],
    ["st-float", "상장일 유통물량"], ["st-cond", "공모구조 조건 비율"], ["st-feedist", "수수료율 비교"], ["st-amend", "정정 영역과 항목"]];
  var STAT_WIDE = { "st-score": 1, "st-trend": 1, "st-demand": 1, "st-val": 1, "st-after": 1, "st-tech": 1, "st-uw": 1, "st-sched": 1, "st-share": 1 };   // 나머지 6개는 두 개씩 짝(빈칸 없게)   // PC 2열에서 두 칸을 다 쓰는 카드(가로 그래프, 넓은 표)
  var BIO_ORDER = [["bio-score", "핵심 지표"], ["bio-share", "코스닥 중 바이오 비중"], ["bio-uw", "주관사별 바이오 점유율"], ["bio-res", "예심 결과와 심사기간"], ["bio-val", "밸류에이션"], ["bio-los", "상장 당시 개발단계와 기술이전"],
    ["bio-grade", "기술평가 등급별 성과"], ["bio-cond", "청구 시점 조건과 통과율"], ["bio-list", "기술특례 신약개발사 명단"], ["bio-fails", "철회·미승인 명단"]];
  var BIO_WIDE = { "bio-score": 1, "bio-share": 1, "bio-uw": 1, "bio-res": 1, "bio-grade": 1, "bio-cond": 1, "bio-list": 1, "bio-fails": 1 };   // 밸류에이션과 개발단계만 짝
  // 넓은 PC(2026-12-25 세 줄 배치): 나란한 카드는 윗선과 아랫선을 맞춤. 배열 안의 배열은 한 칸에 위아래로 쌓음, 「*」는 두 칸
  var STAT_ROWS = { 3: [["st-trend", "st-demand", "st-val"], ["st-after", "st-tech", "st-uw"], ["st-sector", "st-share", ["st-bucket", "st-feedist"]], ["st-sched"], ["st-float", "st-cond", "st-amend"]],
    2: [["st-trend", "st-demand"], ["st-val", "st-bucket"], ["st-after", "st-tech"], ["st-uw", "st-sector"], ["st-share", ["st-cond", "st-float"]], [["st-sched", "st-feedist"], "st-amend"]] };
  var BIO_ROWS = { 3: [["bio-share", "bio-uw", "bio-res"], ["bio-val", "bio-los", "bio-grade"], ["bio-cond", "bio-list*"], ["bio-fails"]],
    2: [["bio-share", "bio-uw"], ["bio-res", "bio-val"], ["bio-los", "bio-grade"], ["bio-cond", "bio-fails"], ["bio-list"]] };
  function deskCols() { var w = app.clientWidth; return !mqSideW.matches ? 0 : w >= 1480 ? 3 : w >= 1150 ? 2 : 0; }   // 0: 이전 배치
  function deskColW(c) { return Math.floor((app.clientWidth - 16 * (c - 1)) / c) - 38; }   // 한 칸 카드 안 그래프 폭
  var curCard = null;
  function cardOrder() { return view === "bio" ? BIO_ORDER : STAT_ORDER; }
  // 렌더한 페이지(page)의 카드를 중요도 순 한 줄(.sgrid)로 모으고, PC용 번호 목차(.stoc)를 붙임. 빈 묶음 상자는 지움
  function cardsLayout(page, order, wide, what, rows) {
    if (!page) return;
    var cols = deskCols();
    var g = document.createElement("div"); g.className = "sgrid";
    order.forEach(function (o, i) {
      var e = page.querySelector("#" + o[0]); if (!e) return;
      e.classList.toggle("cw", !!wide[o[0]]); g.appendChild(e);
    });
    if (cols) order = rowsLayout(g, order, rows[cols], cols);
    var sr = page.querySelector(".stabs-row");
    var toc = document.createElement("nav"); toc.className = "stoc"; toc.setAttribute("aria-label", what + " 목록");
    toc.innerHTML = order.map(function (o, i) { return '<a href="#' + o[0] + '" data-go="' + o[0] + '"><b>' + (i + 1) + "</b><span>" + esc(o[1]) + "</span></a>"; }).join("");
    page.appendChild(toc);
    if (sr) page.appendChild(sr);
    page.appendChild(g);
    [].slice.call(page.querySelectorAll(".stack, .panels, .bio-cols")).forEach(function (x) { if (!x.querySelector("section.panel") && !x.querySelector(".stabs-row")) x.remove(); });
  }
  // 카드를 줄(.mrow)로 묶고, 화면에 놓인 순서대로 목차를 돌려줌
  function rowsLayout(g, order, rows, cols) {
    var seq = [order[0]], nm = {}, find = function (id) { return g.querySelector("#" + id); };
    order.forEach(function (o) { nm[o[0]] = o[1]; });
    g.classList.add("rows", "c" + cols);
    rows.forEach(function (row) {
      var w = document.createElement("div"), n = 0; w.className = "mrow";
      row.forEach(function (x) {
        var ids = [].concat(x), els = [], two = false;
        ids.forEach(function (id) { if (/\*$/.test(id)) { two = true; id = id.slice(0, -1); } var e = find(id); seq.push([id, nm[id]]); if (e) els.push(e); });
        if (!els.length) return;
        n += two ? 2 : 1;
        if (els.length > 1) { var k = document.createElement("div"); k.className = "mstack"; els.forEach(function (e) { k.appendChild(e); }); w.appendChild(k); }
        else { if (two) els[0].classList.add("s2"); w.appendChild(els[0]); }
      });
      if (n) { w.style.setProperty("--n", n); g.appendChild(w); }
    });
    if (cols === 3) {   // 한 줄을 다 쓰는 카드는 안에서 그래프 | 표 | 분포로 나눔
      splitBody(find("st-sched"), 3, function (c, i) { return c.matches("h3") ? 2 : c.matches(".scroll") && !i ? 1 : i; });
      splitBody(find("st-amend"), 2, function (c, i) { return c.matches("h3") ? 1 : i; });
    }
    var fk = g.querySelector("#st-float .fctl .seg:last-child"), fh = g.querySelector("#st-float .fgrid > div:last-child > .minih");   // 제목 줄은 한 줄로: 표에만 걸리는 전환은 표 제목 옆으로
    if (fk && fh) { var fr = document.createElement("div"); fr.className = "mhd"; fh.parentNode.insertBefore(fr, fh); fr.appendChild(fh); fr.appendChild(fk); }
    return seq;
  }
  function splitBody(panel, k, at) {
    var b = panel && panel.querySelector(".pbody"); if (!b) return;
    var w = document.createElement("div"), i = 0, j; w.className = "msplit"; w.style.setProperty("--n", k);
    for (j = 0; j < k; j++) { var d = document.createElement("div"); d.className = "mcol"; w.appendChild(d); }
    [].slice.call(b.children).forEach(function (c) { i = at(c, i); w.children[i].appendChild(c); });
    b.appendChild(w);
  }
  function goCard(id) {
    if (view === "stats" && statPartial) statFill();
    var el = document.getElementById(id); if (!el) return;
    var y = el.getBoundingClientRect().top + window.scrollY - (window.innerWidth > 719 ? deskTop() + 72 : 56);
    window.scrollTo({ top: Math.max(0, y), behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash");
    cardMark(id);
  }
  function cardMark(id) {   // 지금 보는 카드: PC 목차 강조, 휴대폰 맨 위 표시의 이름
    curCard = id;
    var page = app.querySelector(".stat-page, .bio-page"); if (!page) return;
    document.querySelectorAll(".stoc a, .side-sub a").forEach(function (a) { var on = a.dataset.go === id; a.classList.toggle("on", on); if (on) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current"); });
    var o = cardOrder().filter(function (x) { return x[0] === id; })[0];
    if (o) plabelSet(page, o[1], id === "st-score");
  }
  var spyRaf = 0;
  function cardSpy() {
    var page = app.querySelector(".stat-page, .bio-page"); if (!page) return;
    var line = window.innerWidth > 719 ? deskTop() + 92 : 72, best = null, bt = -Infinity;
    page.querySelectorAll(".sgrid section.panel").forEach(function (p) {
      var t = p.getBoundingClientRect().top;
      if (t <= line && t > bt + 1) { best = p; bt = t; }
    });
    if (!best) best = page.querySelector(".sgrid section.panel");
    if (best && best.id !== curCard) cardMark(best.id);
  }
  window.addEventListener("scroll", function () { if (spyRaf || (view !== "stats" && view !== "bio")) return; spyRaf = requestAnimationFrame(function () { spyRaf = 0; cardSpy(); }); }, { passive: true });
  function bindToc() {
    var toc = app.querySelector(".stoc"), sub = side.querySelector('.side-sub[data-for="' + (app.querySelector(".bio-page") ? "bio" : "stats") + '"]');
    if (toc && sub) sub.innerHTML = toc.innerHTML;   // 넓은 PC: 같은 목차를 왼쪽 메뉴 안에 펼침
    [app, side].forEach(function (box) { box.querySelectorAll(".stoc a[data-go], .side-sub a[data-go]").forEach(function (a) { a.addEventListener("click", function (e) { e.preventDefault(); goCard(a.dataset.go); }); }); });
    curCard = null; cardSpy();
  }
  function lsBody() {   // 번호 붙은 한 줄 목록(화면 나열 순서와 같음). 누르면 그 카드로 이동
    return '<div class="ls-list">' + cardOrder().map(function (o, i) {
      return '<button type="button" class="ls-it' + (o[0] === curCard ? " on" : "") + '" data-cf="go" data-v="' + o[0] + '"><b>' + (i + 1) + "</b><span>" + esc(o[1]) + "</span></button>";
    }).join("") + "</div>";
  }
  function xBtns(cls, what) {
    return '<span class="' + cls + '"><button type="button" class="xb" data-x="copy" title="표 복사" aria-label="' + what + ' 표 복사">' + COPY_ICON + "</button>" +
      '<button type="button" class="xb" data-x="csv" title="CSV 다운로드" aria-label="' + what + ' CSV 다운로드">' + CSV_ICON + "</button>" +
"</span>";
  }
  function ymd() { return asOf().replace(/-/g, "") || new Date().toISOString().slice(0, 10).replace(/-/g, ""); }
  function fileSafe(s) { return String(s).replace(/[·\s\/\\:*?"<>|()]+/g, "_").replace(/^_+|_+$/g, ""); }
  function cellText(c) {
    var k = c.cloneNode(true);
    k.querySelectorAll(".sr, svg, button").forEach(function (x) { x.remove(); });
    return k.textContent.replace(/\s+/g, " ").replace(/\s*›$/, "").trim();
  }
  function tableGrid(t) {   // 막대 칸(bar-cell)은 빼고 머리줄과 본문 행을 글자로
    var skip = [];
    return Array.prototype.map.call(t.querySelectorAll("tr:not(.fxd)"), function (tr) {
      var cs = Array.prototype.slice.call(tr.children);
      if (tr.parentNode.tagName === "THEAD" || !skip.length) cs.forEach(function (c, i) { if (c.classList.contains("bar-cell")) skip[i] = 1; });
      return cs.filter(function (c, i) { return !skip[i]; }).map(cellText);
    }).filter(function (r) { return r.some(function (v) { return v !== ""; }); });
  }
  function xVal(v) {   // 경쟁률 "934:1"은 엑셀이 시각으로 읽으므로 숫자만 남김
    v = v == null ? "" : String(v);
    var m = /^([\d.]+):1$/.exec(v);
    return m ? m[1] : v;
  }
  function toTsv(rows) { return rows.map(function (r) { return r.map(function (v) { return xVal(v).replace(/[\t\r\n]+/g, " "); }).join("\t"); }).join("\r\n"); }
  function toCsv(rows) {
    return "\ufeff" + rows.map(function (r) { return r.map(function (v) { v = xVal(v); return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(","); }).join("\r\n");
  }
  function copyText(text, n) {
    var done = function () { toast("표를 복사했습니다 (" + n + "행)"); };
    var legacy = function () {
      var ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0";
      document.body.appendChild(ta); ta.select();
      var ok = false; try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
      ta.remove();
      if (ok) done(); else showText(text, "표 복사", "자동 복사가 막혀 있습니다. 아래 내용이 선택되어 있으니 Ctrl+C(휴대폰은 길게 눌러 복사)로 복사하세요.");
    };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, legacy);
    else legacy();
  }
  var dlNs = null;   // 아티팩트 화면: 내려받기는 플랫폼 downloads 기능으로만 가능
  if (EMBED && window.claude && typeof window.claude.use === "function") {
    try { window.claude.use("downloads").then(function (n) { dlNs = n; }, function () {}); } catch (e) { dlNs = null; }
  }
  function saveCsv(text, fname) {
    var alt = function (msg) { showText(text, fname, msg); };
    if (EMBED) {
      if (!dlNs) { alt("이 화면에서는 내려받기를 할 수 없습니다. 아래 내용을 복사해 메모장에 붙여 넣고 .csv로 저장하세요."); return; }
      dlNs.save({ filename: fname, data: text }).then(function () { toast(fname + " 저장"); }, function (e) {
        if (e && e.code === "declined") toast("저장을 취소했습니다");
        else if (e && e.code === "rate_limited") toast("잠시 후 다시 눌러 주세요");
        else alt("내려받기를 할 수 없는 환경입니다. 아래 내용을 복사해 .csv로 저장하세요.");
      });
      return;
    }
    try {
      var url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
      var a = document.createElement("a");
      a.href = url; a.download = fname; a.rel = "noopener"; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      toast(fname + " 저장");
    } catch (e) { alt("내려받기를 할 수 없는 환경입니다. 아래 내용을 복사해 .csv로 저장하세요."); }
  }
  function showText(text, title, msg) {   // 클립보드와 내려받기가 모두 막힌 환경(아티팩트 iframe 등)의 대체 창
    var w = document.createElement("div");
    w.className = "xdlg"; w.setAttribute("role", "dialog"); w.setAttribute("aria-modal", "true"); w.setAttribute("aria-label", title);
    w.innerHTML = '<div class="xd-box"><div class="xd-h"><b>' + esc(title) + '</b><button type="button" class="xd-x" aria-label="닫기"><svg viewBox="0 0 16 16"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button></div><p>' + esc(msg) + "</p><textarea readonly></textarea></div>";
    document.body.appendChild(w);
    var ta = w.querySelector("textarea"); ta.value = text.replace(/^\ufeff/, ""); ta.focus(); ta.select();
    var close = function () { w.remove(); document.removeEventListener("keydown", esc0, true); };
    var esc0 = function (e) { if (e.key === "Escape") { e.preventDefault(); close(); } };
    document.addEventListener("keydown", esc0, true);
    w.addEventListener("click", function (e) { if (e.target === w || e.target.closest(".xd-x")) close(); });
  }
  function exportRows(kind, rows, fname) {
    if (rows.length < 2) { toast("내보낼 행이 없습니다"); return; }
    if (kind === "copy") copyText(toTsv(rows), rows.length - 1);
    else saveCsv(toCsv(rows), fname);
  }
  function exportList(kind) {
    var rows = [COLS.map(function (c) { return c.xl || c.label; })].concat(listOut.map(function (d) { return COLS.map(function (c) { return c.x(d); }); }));
    exportRows(kind, rows, "IPO_Tracker_목록_" + ymd() + ".csv");
  }
  function exportPanel(kind, panel) {
    var title = cellText(panel.querySelector("header h2") || panel), rows = [], head0 = null;
    panel.querySelectorAll(".pbody table").forEach(function (t) {
      var g = tableGrid(t);
      if (!g.length) return;
      if (head0 && g[0].join("\t") === head0) { rows = rows.concat(g.slice(1)); return; }   // 나눠 그린 같은 표(더 보기 등)는 이어 붙임
      if (rows.length) {
        rows.push([]);
        var sub = null, el = t.closest(".scroll") || t;
        while ((el = el.previousElementSibling)) { if (el.matches("h3, .minih, .lk-sub")) { sub = el; break; } }
        if (sub) rows.push([cellText(sub)]);
      }
      head0 = g[0].join("\t");
      rows = rows.concat(g);
    });
    exportRows(kind, rows, "IPO_Tracker_통계_" + fileSafe(title) + "_" + ymd() + ".csv");
  }
  function addStatX(root) {
    root.querySelectorAll("section.panel").forEach(function (p) {
      var h = p.querySelector(":scope > header");
      if (!h || h.querySelector(".xh") || !p.querySelector(".pbody table")) return;
      h.insertAdjacentHTML("beforeend", xBtns("xh", cellText(h.querySelector("h2") || h)));
    });
  }
  // ---- 카드 설명: 제목 아래 회색 설명(header의 p.psub)과 카드 아래 회색 주석(p.snote)을 화면에서 빼고,
  //      제목 줄 오른쪽 ⓘ 버튼을 누르면 말풍선으로 보여 줍니다. 새 카드도 p.psub, p.snote에 쓰면 자동으로 이렇게 됩니다.
  var INFO_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.6" fill="none" stroke="currentColor" stroke-width="1"/><path d="M8 7.2v4" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><circle cx="8" cy="4.9" r=".8" fill="currentColor"/></svg>';
  function infoize(root) {
    root.querySelectorAll("section.panel").forEach(function (sec) {
      var h = sec.querySelector(":scope > header");
      if (!h) return;
      var parts = [];
      sec.querySelectorAll(":scope > header > div:first-child > p.psub, :scope p.snote, :scope .legend .fnote").forEach(function (p) {
        var t = p.innerHTML.trim().replace(/\s*\n\s*/g, " ");
        if (p.textContent.trim()) parts.push(t);
        p.remove();
      });
      if (!parts.length) return;
      var old = h.querySelector(".pinfo");
      if (old) { old.dataset.info = old.dataset.info + "\n" + parts.join("\n"); return; }
      var t2 = h.querySelector("h2"), title = t2 ? Array.prototype.filter.call(t2.childNodes, function (n) { return n.nodeType === 3; }).map(function (n) { return n.textContent; }).join("").trim() : "";
      var b = '<button type="button" class="xb pinfo" title="설명" aria-label="' + esc(title) + ' 설명" aria-haspopup="dialog" aria-expanded="false" data-info="' + esc(parts.join("\n")) + '">' + INFO_ICON + "</button>";
      var xh = h.querySelector(":scope > .xh");
      if (xh) xh.insertAdjacentHTML("beforeend", b); else h.insertAdjacentHTML("beforeend", '<span class="xh xi">' + b + "</span>");
    });
  }
  function infoBtn(label, parts, cls) {
    return '<button type="button" class="pinfo' + (cls ? " " + cls : "") + '" title="설명" aria-label="' + esc(label) + ' 설명" aria-haspopup="dialog" aria-expanded="false" data-info="' + esc(parts.join("\n")) + '">' + INFO_ICON + "</button>";
  }
  // 상세 시트: 접는 블록(details.sec)의 회색 주석, 회사 개요의 출처 줄을 블록 제목 오른쪽 ⓘ로
  function sheetInfoize(root) {
    root.querySelectorAll("details.sec").forEach(function (d) {
      var sm = d.querySelector(":scope > summary"); if (!sm) return;
      var parts = [];
      d.querySelectorAll("p.snote").forEach(function (p) { if (p.closest("details.sec") !== d) return; if (p.textContent.trim()) parts.push(p.innerHTML.trim().replace(/\s*\n\s*/g, " ")); p.remove(); });
      if (!parts.length) return;
      var t = Array.prototype.filter.call(sm.childNodes, function (n) { return n.nodeType === 3; }).map(function (n) { return n.textContent; }).join("").trim();
      sm.insertAdjacentHTML("beforeend", infoBtn(t, parts, "sinfo"));
    });
    root.querySelectorAll("section.company").forEach(function (c) {
      var h = c.querySelector("h3"), parts = [];
      c.querySelectorAll("p.csrc").forEach(function (p) { if (p.textContent.trim()) parts.push(p.innerHTML.trim().replace(/\s*\n\s*/g, " ")); p.remove(); });
      if (h && parts.length) h.insertAdjacentHTML("beforeend", infoBtn(h.textContent.trim(), parts, "sinfo"));
    });
  }
  // 화면 맨 아래: 회색 문단(p.note)과 공통 면책 문구를 「자료 출처·유의사항 ⓘ」 한 줄로
  var footBase = null, footNotes = {};
  function footInfo() {
    var f = document.querySelector("footer.foot"); if (!f) return;
    if (footBase === null) { var fp = f.querySelector("p"); footBase = fp ? fp.innerHTML.trim().replace(/\s*\n\s*/g, " ") : ""; }
    var found = [];
    app.querySelectorAll("p.note").forEach(function (p) { var t = p.innerHTML.trim().replace(/\s*\n\s*/g, " "); if (p.textContent.trim() && found.indexOf(t) < 0) found.push(t); p.remove(); });
    if (found.length) footNotes[view] = found;   // 화면마다 따로 기억(다시 그릴 때 이미 빠진 문단 때문에 지워지지 않게)
    var parts = (footNotes[view] || []).slice();
    if (footBase && parts.indexOf(footBase) < 0) parts.push(footBase);
    var k = parts.join("\n");
    if (f.querySelector(".pinfo") && f.dataset.k === k) return;
    f.dataset.k = k;
    f.innerHTML = '<button type="button" class="pinfo finfo" aria-haspopup="dialog" aria-expanded="false" aria-label="자료 출처·유의사항" data-info="' + esc(k) + '">' + INFO_ICON + "<span>자료 출처·유의사항</span></button>";
  }
  var infoPop = null;
  function infoClose(refocus) {
    var o = infoPop; if (!o) return;
    infoPop = null;
    document.removeEventListener("pointerdown", o.out, true); document.removeEventListener("keydown", o.key, true);
    window.removeEventListener("resize", o.rs); window.removeEventListener("scroll", o.rs, true);
    o.btn.setAttribute("aria-expanded", "false"); o.btn.classList.remove("on");
    fadeOut(o.wrap);
    if (refocus && document.contains(o.btn)) o.btn.focus({ preventScroll: true });
  }
  function infoOpen(btn) {
    if (infoPop) { var same = infoPop.btn === btn; infoClose(false); if (same) return; }
    var wrap = document.createElement("div");
    wrap.className = "info-layer";
    wrap.innerHTML = '<div class="info-box" role="dialog" aria-label="' + esc(btn.getAttribute("aria-label")) + '"><div class="info-in">' + btn.dataset.info.split("\n").map(function (t) { return "<p>" + t + "</p>"; }).join("") + "</div></div>";
    document.body.appendChild(wrap);
    var box = wrap.querySelector(".info-box");
    var r = btn.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight, w = Math.min(340, vw - 16);
    box.style.width = w + "px";
    var left = Math.min(Math.max(8, r.right - w + 6), vw - w - 8);
    box.style.left = left + "px";
    box.style.setProperty("--ax", (r.left + r.width / 2 - left) + "px");
    var below = vh - r.bottom - 18, above = r.top - 18, up = box.offsetHeight > below && above > below;
    box.firstChild.style.maxHeight = Math.max(120, up ? above : below) - 22 + "px";
    if (up) { box.style.top = Math.max(8, r.top - 10 - box.offsetHeight) + "px"; box.classList.add("up"); } else box.style.top = (r.bottom + 10) + "px";
    btn.setAttribute("aria-expanded", "true"); btn.classList.add("on");
    var o = infoPop = { btn: btn, wrap: wrap };
    o.out = function (e) { if (!box.contains(e.target) && !btn.contains(e.target)) infoClose(false); };
    o.key = function (e) { if (e.key === "Escape") { e.preventDefault(); infoClose(true); } };
    o.rs = function (e) { if (!(e && e.target && e.target.nodeType === 1 && box.contains(e.target))) infoClose(false); };
    document.addEventListener("pointerdown", o.out, true); document.addEventListener("keydown", o.key, true);
    window.addEventListener("resize", o.rs); window.addEventListener("scroll", o.rs, true);
  }
  document.addEventListener("click", function (e) { var b = e.target.closest && e.target.closest(".pinfo"); if (b) { e.preventDefault(); infoOpen(b); } });
  // ⓘ와 복사, CSV 버튼 묶음(.xh)의 세로 위치를 제목 첫 줄 글자 중심에 맞춤(같은 줄에 칩이 있어 제목이 내려가는 카드 포함)
  function alignXh(root) {
    root.querySelectorAll("section.panel > header > .xh").forEach(function (x) {
      var h = x.parentNode, h2 = h.querySelector("h2");
      if (!h2 || !h.offsetParent) return;
      var rg = document.createRange(); rg.selectNodeContents(h2);
      var r = rg.getClientRects()[0]; if (!r) return;
      var c = (r.top + r.bottom) / 2 - h.getBoundingClientRect().top;
      x.style.top = Math.round((c - x.offsetHeight / 2) * 2) / 2 + "px";
    });
  }
  // 칩 막대(.seg): 칸 폭을 글자에 맞추고(남는 폭은 칸마다 똑같이) 선택 표시를 실제 칸 위치와 폭에 맞춤
  function segThumb(seg) {
    var on = seg.querySelector('button[aria-pressed="true"]'), first = !seg.classList.contains("sm");
    // 처음 자리를 잡을 때는 애니메이션 없이 바로 둠(화면을 그리자마자 카드마다 손잡이가 미끄러지면 휴대폰에서 아래 막대가 잠깐 빠짐)
    if (first) seg.classList.add("nt");
    seg.style.setProperty("--tl", (on ? on.offsetLeft : 3) + "px"); seg.style.setProperty("--tw", (on ? on.offsetWidth : 0) + "px");
    seg.classList.add("sm");
    if (first) { void getComputedStyle(seg, "::before").transform; requestAnimationFrame(function () { seg.classList.remove("nt"); }); }
  }
  // 여러 칩 막대를 한꺼번에: 위치를 모두 읽은 뒤 한 번에 써서 레이아웃을 한 번만 계산(읽기·쓰기 번갈아 하면 휴대폰에서 탭 전환이 버벅임)
  function segThumbs(root) {
    var ms = [];
    root.querySelectorAll(".seg").forEach(function (sg) {
      if (!sg.offsetParent) return;
      var on = sg.querySelector('button[aria-pressed="true"]');
      ms.push({ s: sg, l: (on ? on.offsetLeft : 3) + "px", w: (on ? on.offsetWidth : 0) + "px", first: !sg.classList.contains("sm") });
    });
    var firsts = [];
    ms.forEach(function (m) {
      if (m.first) { m.s.classList.add("nt"); firsts.push(m.s); }
      if (m.s.style.getPropertyValue("--tl") !== m.l) m.s.style.setProperty("--tl", m.l);
      if (m.s.style.getPropertyValue("--tw") !== m.w) m.s.style.setProperty("--tw", m.w);
      if (m.first) m.s.classList.add("sm");
    });
    if (firsts.length) { void getComputedStyle(firsts[0], "::before").transform; requestAnimationFrame(function () { firsts.forEach(function (x) { x.classList.remove("nt"); }); }); }
  }
  // 가로로 미는 탭 막대: 막대 배경은 그대로 두고 글자만 양 끝에서 흐리게(더 있는 쪽만)
  function stabsFade(t) {
    var l = t.scrollLeft > 2, r = t.scrollLeft + t.clientWidth < t.scrollWidth - 2;
    t.classList.toggle("fl", l); t.classList.toggle("fr", r);
  }
  function stabsFades(root) { root.querySelectorAll(".stabs-w > .stabs").forEach(stabsFade); }
  // 선택 표시 막대(통계·바이오 하위 탭 .stabs, 상세 시트 탭 .sh-tabs): 선택된 버튼 자리로 미끄러져 이동(2026-12-06).
  // 막대 안(가로로 밀리는 내용 속)에 두므로 탭 줄이 밀려도 같이 움직임. under=true면 밑줄형
  function slideInd(box, under, jump) {
    if (!box) return;
    var on = box.querySelector('button[aria-selected="true"]'), ind = box.querySelector(":scope > .sind");
    if (!on || !on.offsetWidth) { if (ind) { ind.style.opacity = "0"; delete ind.dataset.on; } box.classList.remove("sl"); return; }
    if (!ind) { ind = document.createElement("i"); ind.className = "sind"; ind.setAttribute("aria-hidden", "true"); box.insertBefore(ind, box.firstChild); }
    // 처음 자리 잡을 때와 창 크기·글꼴이 바뀌어 다시 맞출 때는 이동 없이 바로 놓음(0 크기에서 자라나는 모습 방지, 2026-12-06)
    var still = jump || !ind.dataset.on;
    if (still) ind.style.transition = "none";
    var h = under ? 2.5 : on.offsetHeight, y = under ? on.offsetTop + on.offsetHeight - h : on.offsetTop;
    ind.style.setProperty("--x", on.offsetLeft + "px"); ind.style.setProperty("--y", y + "px");
    ind.style.setProperty("--w", on.offsetWidth + "px"); ind.style.setProperty("--h", h + "px");
    ind.style.opacity = ""; box.classList.add("sl"); ind.dataset.on = "1";
    if (still) { void ind.offsetWidth; requestAnimationFrame(function () { ind.style.transition = ""; }); }
  }
  function stabsInds(root, jump) { root.querySelectorAll(".stabs").forEach(function (b) { slideInd(b, false, jump); }); }
  window.addEventListener("resize", function () { stabsInds(app, true); slideInd(document.getElementById("sheet-tabs"), true, true); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { stabsInds(app, true); slideInd(document.getElementById("sheet-tabs"), true, true); });
  document.addEventListener("scroll", function (e) { var t = e.target; if (t && t.classList && t.classList.contains("stabs")) stabsFade(t); }, true);
  var alignRaf = 0;
  function alignSoon() { if (alignRaf) return; alignRaf = requestAnimationFrame(function () { alignRaf = 0; segThumbs(document); alignXh(app); stabsFades(app); stabsInds(app); }); }
  new MutationObserver(function (ms) {
    if (infoPop && !document.contains(infoPop.btn)) infoClose(false);
    infoize(app); segThumbs(app); footInfo(); alignSoon();
  }).observe(app, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-st"] });
  (function () { var sb = document.getElementById("sheet"); if (sb) { new MutationObserver(function () { if (infoPop && !document.contains(infoPop.btn)) infoClose(false); sheetInfoize(sb); }).observe(sb, { childList: true, subtree: true }); sheetInfoize(sb); } })();
  window.addEventListener("resize", alignSoon);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(alignSoon);
  infoize(app); footInfo();
  // 최근 1개월 예심 철회·미승인(한국거래소 KIND 결정일 기준). 목록 탭 '예심 심사 중' 아래
  // 목록 위쪽 예심 카드(심사 중, 승인, 최근 철회)는 처음에 접어 두고, 펼친 카드는 다시 그려도 펼친 채로 둠
  var rvOpen = {}, lastSeg = "";
  document.addEventListener("toggle", function (e) { var d = e.target; if (d && d.classList && d.classList.contains("rvgrp") && d.dataset.k) rvOpen[d.dataset.k] = d.open; }, true);
  function rvIsOpen(k) { return mqL3.matches ? rvOpen[k] !== false : !!rvOpen[k]; }   // 세 칸 배치에서는 처음부터 펼쳐 둠
  function rvEndCard() {
    if (state.q.trim()) return "";
    var today = todayIso(), from = addDays(today, -30), byId = {};
    data.deals.forEach(function (d) { byId[d.deal_id] = d; });
    var xs = (data.reviews || []).filter(function (r) { return (r.r === "심사 철회" || r.r === "심사 미승인") && r.d && r.d >= from && r.d <= today && !/스팩|재상장/.test(r.t || ""); })
      .sort(function (a, b) { return a.d < b.d ? 1 : a.d > b.d ? -1 : (a.n < b.n ? -1 : 1); });
    if (!xs.length) return "";
    var chev = '<svg class="chev" viewBox="0 0 16 16"><path d="M4 6l4 4 4-4"/></svg>';
    var li = xs.map(function (r) {
      var rej = r.r === "심사 미승인", d = r.id ? byId[r.id] : null;
      var inner = '<span class="nm">' + esc(r.n) + '</span><span class="rk ' + (rej ? "n" : "w") + '">' + (rej ? "미승인" : "철회") + '</span><span class="rd mono" title="청구 ' + esc(r.f || "-") + ", 결정 " + esc(r.d) + '">' + r.d.slice(5).replace("-", ".") + '</span><span class="uw">' + spTextShort(r.s) + "</span>";
      return "<li" + ((r.s || "").indexOf(FOCUS_NAME) >= 0 ? ' class="focus"' : "") + ">" + (d ? '<a href="#/deal/' + encodeURIComponent(d.deal_id) + '">' + inner + "</a>" : '<span class="rx">' + inner + "</span>") + "</li>";
    }).join("");
    return '<details class="rvgrp rvend" data-k="rvend"' + (rvIsOpen("rvend") ? " open" : "") + '><summary><span class="t">최근 1개월 예심 철회·미승인</span><span class="cnt">' + xs.length + "</span>" + chev + "</summary>" +
      '<div class="rvsec"><ul class="rvx">' + li + "</ul></div></details>";
  }
  // 세 칸 배치의 딜 카드: 이름·주관사 | 가격·공모액·업종 | 일정(상장 전) 또는 결과(상장 완료)
  function dealCard(d, seg, tags, band, href, fc, p, q) {
    var c = calDates(d), pr = d.prelim || {}, rt = function (v) { return v != null ? ratio(v) : "-"; };
    var S = d.status === "review" || d.status === "approved" ? [["시장", esc(pr.market || d.market || "-")], ["청구", pr.filed_dt ? esc(pr.filed_dt.slice(2).replace(/-/g, ".")) : "-"], d.status === "review" ? ["심사", rvElapsed(d) + "일째"] : ["승인", esc((pr.decided_dt || pr.decided_est || d.first_filing_dt || "-").slice(2).replace(/-/g, "."))]]
      : seg === "done" ? [["상장", esc((d.listing_dt || "-").slice(2).replace(/-/g, "."))], ["수요예측", rt(d.inst_demand_ratio)], ["종가", sgnPct(d1Ret(d, "d1_close"))]]
      : seg === "wd" ? [["신고", esc((d.first_filing_dt || "-").slice(2).replace(/-/g, "."))], ["철회", d.withdrawn_dt ? esc(d.withdrawn_dt.slice(2).replace(/-/g, ".")) : "-"], ["수요예측", rt(d.inst_demand_ratio)]]
      : [["수요예측", d.inst_demand_ratio != null ? ratio(d.inst_demand_ratio) : rngS(c.ds, c.de)], ["청약", d.retail_ratio != null ? ratio(d.retail_ratio) : rngS(c.ss, c.se)], ["상장", c.lst ? md(c.lst) : "미정"]];
    var px = d.final_price ? "확정 " + int(d.final_price) + "원" + (p ? pill(p) : "") : band !== "-" ? band + "원" : "";
    return '<a class="card dcard' + fc + '" href="' + href + '" data-id="' + esc(d.deal_id) + '">' +
      '<div class="dr1"><span class="nm">' + hlName(name(d), q) + '</span><span class="tags">' + (seg === "pre" && stKey(d) !== "filed" ? chip(d) : "") + tags + '</span><span class="uw">' + (d.lead_underwriters || fc ? uwHtml(d, q) : "") + "</span></div>" +
      '<div class="dr2">' + [px, d.offer_amount ? "공모액 " + eok(d.offer_amount) + "억원" : "", d.sector ? esc(d.sector) : ""].filter(Boolean).map(function (t) { return "<span>" + t + "</span>"; }).join("") + "</div>" +
      '<div class="dr3">' + S.map(function (x) { return "<span>" + x[0] + "<b>" + x[1] + "</b></span>"; }).join("") + "</div></a>";
  }
  function renderRows() {
    // 예심 단계(청구·승인) 회사는 목록 위 묶음 표로 따로 보여 줍니다. 진행 상태 필터로 예심 단계를 직접 고르면 일반 카드로 보입니다.
    var rows = filtered(), rvGroup = [];
    var pick = multi("status"), preOnly = pick.indexOf("review") >= 0 || pick.indexOf("approved") >= 0;
    if (!preOnly) {
      rvGroup = rows.filter(isPre);
      rows = rows.filter(function (d) { return !isPre(d); });
    }
    var box = document.getElementById("result");
    listOut = [];
    if (!rows.length && !rvGroup.length) {
      box.innerHTML = '<div class="empty">조건에 맞는 공모 건이 없습니다. <button type="button" class="linkbtn" id="e-reset">필터 초기화</button></div>';
      document.getElementById("e-reset").addEventListener("click", resetFilters);
      return;
    }
    var q = state.q.trim();
    // 공모 건은 상장 전 / 상장 완료 / 철회 중 고른 묶음만 보여 줌(예심 단계만 고른 경우는 나누지 않음)
    var segBar = "", seg = "";
    if (!preOnly) {
      var SEGS = [["pre", "상장 전"], ["done", "상장 완료"], ["wd", "철회"]];
      var segOf = function (d) { return d.status === "withdrawn" ? "wd" : d.status === "completed" && !upcoming(d) ? "done" : "pre"; };
      var segN = { pre: 0, done: 0, wd: 0 }; rows.forEach(function (d) { segN[segOf(d)]++; });
      seg = segN[state.lSeg] != null ? state.lSeg : "pre";
      if (!segN[seg]) { var alt = SEGS.filter(function (x) { return segN[x[0]]; })[0]; if (alt && q) seg = alt[0]; }   // 검색 결과가 다른 묶음에만 있으면 그 묶음을 보여 줌
      rows = rows.filter(function (d) { return segOf(d) === seg; });
      // 상장 전: 기본 정렬(날짜)일 때는 상장에 가까운 단계부터. 상장 예정 → 가격 확정 → 수요예측 진행·종료 → 수요예측 예정 → 일정 미정
      if (seg === "pre" && state.sortKey === "date") {
        var today0 = asOf();
        var rk = function (d) {
          if (upcoming(d)) return [0, d.listing_dt];
          if (priceStage(d)) return [1, lstOf(d).dt || pricingDate(d) || "9999"];
          if (d.demand_start && d.demand_start <= today0) return [2, d.demand_end || d.demand_start];
          if (d.demand_start) return [3, d.demand_start];
          return [4, "9999", d.first_filing_dt || ""];
        };
        rows = rows.map(function (d) { return { d: d, k: rk(d) }; }).sort(function (a, b) {
          return a.k[0] - b.k[0] || (a.k[1] < b.k[1] ? -1 : a.k[1] > b.k[1] ? 1 : (b.k[2] || "") < (a.k[2] || "") ? -1 : (b.k[2] || "") > (a.k[2] || "") ? 1 : (name(a.d) < name(b.d) ? -1 : 1));
        }).map(function (x) { return x.d; });
      }
      segBar = '<div class="lhead"><div class="lseg" role="tablist"><i class="lind" aria-hidden="true"></i>' + SEGS.map(function (x) {
        return '<button type="button" role="tab" data-seg="' + x[0] + '" aria-selected="' + (x[0] === seg) + '"' + (x[0] === seg ? ' class="on"' : "") + ">" + x[1] + " <b>" + segN[x[0]] + "</b></button>";
      }).join("") + "</div></div>";   // .lhead: 목록 머리 띠(2026-12-10 시안 A)
    }
    listOut = rows;
    var html = '<div class="scroll"><table class="deals s-' + (seg || "all") + '"><thead><tr>' + COLS.map(function (c) {
      var on = state.sortKey === c.key;
      return "<th class=\"" + c.cls + '"' + (on ? ' aria-sort="' + (state.sortDir > 0 ? "ascending" : "descending") + '"' : "") +
        '><button type="button" class="sort" data-key="' + c.key + '">' + c.label + "</button></th>";
    }).join("") + "</tr></thead><tbody>";
    var cards = '<div class="cards">';
    rows.forEach(function (d) {
      var p = position(d);
      var tags = boardTag(d, true) + (isSpac(d) ? '<span class="tag b-spac">스팩</span>' : "") + refileTag(d);
      var bandCell = d.offer_price_low ? bandText(d) : (d.filed_price ? '<span class="dim" title="신고서 기재 기준가">' + int(d.filed_price) + "*</span>" : "-");
      var href = "#/deal/" + encodeURIComponent(d.deal_id);
      var fc = focusRole(d) ? " focus" : "";
      html += '<tr data-id="' + esc(d.deal_id) + '"' + (fc ? ' class="focus"' : "") + ">" +
        '<td class="c-date">' + (d.listing_dt ? esc(d.listing_dt) : d.demand_start && d.status !== "withdrawn" ? '<span class="dim">수요예측 </span>' + esc(demandText(d, true)) : '<span class="dim">' + (d.status === "approved" ? "승인 " : d.status === "review" ? "청구 " : "신고 ") + esc(d.first_filing_dt) + "</span>") + "</td>" +
        '<td class="c-name"><a class="nm" href="' + href + '">' + hlName(name(d), q) + "</a>" + tags + "</td>" +
        '<td class="c-lead" title="' + esc(d.lead_underwriters || "") + '">' + (d.lead_underwriters || fc ? uwHtml(d, q) : '<span class="dim">-</span>') + "</td>" +
        '<td class="c-status">' + chip(d) + "</td>" +
        '<td class="c-band n">' + (d.final_price ? '<span class="bd">' + bandCell + '</span><span class="bf"><small>확정</small> <b>' + int(d.final_price) + "</b></span>" : bandCell) + "</td>" +
        '<td class="c-final n">' + (d.final_price ? (p ? pill(p) : "") + "<b>" + int(d.final_price) + "</b>" : '<span class="dim">-</span>') + "</td>" +
        '<td class="c-inst n">' + (d.inst_demand_ratio != null ? ratio(d.inst_demand_ratio) : '<span class="dim">-</span>') + "</td>" +
        '<td class="c-retail n">' + (d.retail_ratio != null ? ratio(d.retail_ratio) : '<span class="dim">-</span>') + "</td>" +
        '<td class="c-amt n">' + eok(d.offer_amount) + "</td>" +
        '<td class="c-amend">' + (d.structure ? (amendTop(d, 3).map(function (t) { return atag(t); }).join("") || '<span class="dim">없음</span>') : '<span class="dim">–</span>') + "</td>" +
        '<td class="c-eff n">' + effHtml(d, true) + "</td></tr>";
      var el = d.status === "review" ? rvElapsed(d) : null;
      var price = d.status === "review"
        ? '<span class="lbl">시장</span><span class="b">' + esc((d.prelim && d.prelim.market) || d.market || "-") + '</span><span class="lbl">심사</span><span class="b">' + el + "일째</span>"
        : d.status === "approved"
        ? '<span class="lbl">시장</span><span class="b">' + esc((d.prelim && d.prelim.market) || d.market || "-") + '</span><span class="lbl">청구</span><span class="b">' + esc((d.prelim && d.prelim.filed_dt) || "-") + "</span>"
        : d.final_price
        ? '<span class="b">' + bandCell + '</span><span class="arrow" aria-label="확정">→</span><b>' + int(d.final_price) + "</b>" + (p ? pill(p) : "")
        : '<span class="lbl">밴드</span><span class="b">' + bandCell + "</span>";
      var hasRatio = d.inst_demand_ratio != null || d.retail_ratio != null;
      if (mqL3.matches) { cards += dealCard(d, seg, tags, bandCell, href, fc, p, q); return; }
      cards += '<a class="card' + fc + '" href="' + href + '" data-id="' + esc(d.deal_id) + '">' +
        '<div class="r1"><span class="nmw"><span class="nm">' + hlName(name(d), q) + '</span>' + (tags ? '<span class="tags">' + tags + "</span>" : "") + "</span>" + (seg === "done" || seg === "wd" ? "" : chip(d)) + "</div>" +   // 상장 완료, 철회 묶음은 모두 같은 상태라 칩 생략
        '<div class="r2">' + (d.listing_dt ? '상장 <span class="mono">' + esc(d.listing_dt) + "</span>" : d.demand_start && d.status !== "withdrawn" ? '수요예측 <span class="mono">' + esc(demandText(d, true)) + "</span>" : (d.status === "approved" ? "예심 승인 " : d.status === "review" ? "예심 청구 " : "신고 ") + '<span class="mono">' + esc(d.first_filing_dt) + "</span>") + " · " + uwHtml(d, q) + "</div>" +
        '<div class="r3"><span class="price">' + price + "</span>" + (!hasRatio && d.offer_amount != null ? '<span class="amt r3a">공모액<b>' + eok(d.offer_amount) + "억</b></span>" : "") + "</div>" +
        (hasRatio
          ? '<div class="r4">' + (d.inst_demand_ratio != null ? "<span>수요예측<b>" + ratio(d.inst_demand_ratio) + "</b></span>" : "") +
            (d.retail_ratio != null ? "<span>일반청약<b>" + ratio(d.retail_ratio) + "</b></span>" : "") +
            (d.offer_amount != null ? '<span class="amt">공모액<b>' + eok(d.offer_amount) + "억</b></span>" : "") + "</div>" : "") + "</a>";
    });
    cards += "</div>";
    var grp = "", l2 = mqL2.matches && isDock("list"), side2 = "";
    if (rvGroup.length) {
      var med = rvMedDays();
      var bar = function (pct, cls) { return '<span class="rvb' + (cls ? " " + cls : "") + '"><i style="width:' + Math.max(3, Math.min(100, Math.round(pct))) + '%"></i></span>'; };
      var md = function (iso) { return iso ? iso.slice(5).replace("-", ".") : "-"; };
      // 한 회사 한 줄: 회사명 | 경과(글자) | 막대 | 주관사. 구역(승인·심사 중)으로 나눠 '승인'·'청구' 단어는 줄마다 쓰지 않음
      var row = function (d) {
        var txt, b;
        if (d.status === "review") {
          var el = rvElapsed(d), over = med && el > med;
          txt = '<span class="rvt' + (over ? " over" : "") + '">' + el + "일</span>";
          b = med ? bar(el / med * 100, over ? "over" : "") : "";
        } else {
          var ad = (d.prelim || {}).decided_dt || d.first_filing_dt, since = ad ? daysBetween(ad, asOf()) : 0;
          txt = '<span class="rvt ok">' + since + "일</span>";   // 승인 후 경과, 막대는 효력 6개월 중 경과
          b = bar(since / 183 * 100, since > 150 ? "warn" : "ok");
        }
        return '<li class="' + d.status + '"><a href="#/deal/' + encodeURIComponent(d.deal_id) + '"><span class="nm">' + esc(name(d)) + "</span>" + (mqL2.matches && d.status === "review" ? '<span class="qd mono">' + md(d.first_filing_dt) + '<i> 청구</i></span>' : "") +
          txt + b + '<span class="uw">' + (d.lead_underwriters ? uwHtml(d) : "") + "</span></a></li>";
      };
      var ap = rvGroup.filter(function (d) { return d.status === "approved"; }),
        rv = rvGroup.filter(function (d) { return d.status === "review"; }).sort(function (a, b) { return a.first_filing_dt > b.first_filing_dt ? -1 : 1; });
      var SHOW = foldN(rv.length);   // 심사 중은 최근 청구 5건만(6건까지는 모두), 나머지는 「N개 모두 보기」로
      // 심사 중과 승인(신고서 대기)은 성격이 달라 카드를 나눔: 심사 중 → 승인 순
      var chev = '<svg class="chev" viewBox="0 0 16 16"><path d="M4 6l4 4 4-4"/></svg>';
      var card = function (t, n, inner) {
        return '<details class="rvgrp" data-k="' + esc(t) + '"' + (rvIsOpen(t) || (mqL2.matches && t === "예심 심사 중") ? " open" : "") + '><summary><span class="t">' + t + '</span><span class="cnt">' + n + "</span>" + chev + "</summary>" +
          '<div class="rvsec">' + inner + "</div></details>";
      };
      var apCard = ap.length ? card("예심 승인 · 신고서 대기", ap.length, "<ul>" + ap.map(row).join("") + "</ul>") : "";
      var moreBtn = rv.length > SHOW ? moreBtnHtml("li", rv.length) : "";
      var rvCard = rv.length ? card("예심 심사 중", rv.length,
        '<ul class="rvl mgrp">' + rv.map(function (d, i) { return i < SHOW ? row(d) : row(d).replace('<li class="', '<li class="rest '); }).join("") + moreBtn + "</ul>") : "";
      if (l2) { side2 = rvCard; grp = rvEndCard() + apCard; } else grp = rvCard + rvEndCard() + apCard;
    } else if (!preOnly) grp = rvEndCard();
    // 표 다시 그릴 때 전환 버튼 선택 표시가 이동 중이면 그 자리에서 이어서 움직이도록 현재 위치를 기억(0.45초 곡선이 0.22초 뒤 다시 그려져도 끊기지 않게)
    var carry = null, pInd = box.querySelector(".lseg .lind");
    if (pInd) { var pcs = getComputedStyle(pInd); try { carry = { x: new DOMMatrix(pcs.transform).m41, w: parseFloat(pcs.width) || 0 }; } catch (e) { carry = null; } }
    var main = segBar + (rows.length ? html + "</tbody></table></div>" + cards : '<div class="empty">이 묶음에 해당하는 공모 건이 없습니다.</div>');
    var oldList = box.querySelector(".l2 .cards"), keepY = oldList && lastSeg === seg + "|" + q ? oldList.scrollTop : 0; lastSeg = seg + "|" + q;
    box.innerHTML = l2 ? '<div class="l2' + (side2 ? "" : " one") + '"><div class="lc">' + main + (grp ? '<div class="lg">' + grp + "</div>" : "") + "</div>" + (side2 ? '<div class="lr">' + side2 + "</div>" : "") + "</div>" : grp + main;
    if (keepY) box.querySelector(".l2 .cards").scrollTop = keepY;
    // 전환 버튼: 선택 표시가 미끄러지듯 옮겨 가는 동안(0.45초 곡선) 0.22초 뒤에 목록을 바꿈
    var lsegEl = box.querySelector(".lseg");
    if (lsegEl) {
      var place = function (btn, anim, from) {
        var ind = lsegEl.querySelector(".lind"); if (!ind || !btn) return;
        var tx = btn.offsetLeft - 3, tw = btn.offsetWidth;   // .lseg 안여백 3px
        if (anim) ind.style.transition = "";
        else {
          ind.style.transition = "none";
          if (from && (Math.abs(from.x - tx) > 1 || Math.abs(from.w - tw) > 1)) { ind.style.width = from.w + "px"; ind.style.transform = "translateX(" + from.x + "px)"; }
          else { ind.style.width = tw + "px"; ind.style.transform = "translateX(" + tx + "px)"; }
          void ind.offsetWidth; ind.style.transition = from ? "transform .25s cubic-bezier(.2, .8, .3, 1), width .25s cubic-bezier(.2, .8, .3, 1)" : "";
        }
        ind.style.width = tw + "px"; ind.style.transform = "translateX(" + tx + "px)";
      };
      place(lsegEl.querySelector("button.on"), false, carry);
      lsegEl.querySelectorAll("[data-seg]").forEach(function (b) {
        b.addEventListener("click", function () {
          if (b.classList.contains("on")) return;
          lsegEl.querySelectorAll("button").forEach(function (x) { x.classList.toggle("on", x === b); x.setAttribute("aria-selected", x === b ? "true" : "false"); });
          place(b, true);
          state.lSeg = b.dataset.seg; persist();
          var res = document.getElementById("result"); if (res) res.classList.add("swap");
          setTimeout(function () { renderRows(); var r2 = document.getElementById("result"); if (r2) r2.classList.remove("swap"); if (isDock("list")) openFirstDocked(); }, 220);
        });
      });
    }
    if (!rows.length) return;
    box.querySelectorAll("th .sort").forEach(function (b) {
      b.addEventListener("click", function () {
        var k = b.dataset.key;
        if (state.sortKey === k) state.sortDir = -state.sortDir;
        else { state.sortKey = k; state.sortDir = (k === "name" || k === "status" || k === "lead") ? 1 : -1; }
        persist(); renderRows();
        var nb = document.querySelector('th .sort[data-key="' + k + '"]'); if (nb) nb.focus();
      });
    });
    box.querySelector("tbody").addEventListener("click", function (e) {
      if (e.target.closest("a")) return;
      var tr = e.target.closest("tr[data-id]");
      if (tr) openDeal(tr.dataset.id);
    });
  }
  // 시트를 열면 키보드로 연 경우에만 닫기 버튼에 초점(터치·마우스로 열면 시트 자체에 두어 초점 테두리를 띄우지 않음)
  var kbNav = false;
  document.addEventListener("keydown", function () { kbNav = true; }, true);
  document.addEventListener("pointerdown", function () { kbNav = false; }, true);
  function focusSheet() {
    if (kbNav) document.getElementById("s-close").focus({ preventScroll: true });
    else { sheet.setAttribute("tabindex", "-1"); sheet.focus({ preventScroll: true }); }
  }
  function openDeal(id) { goPath("/deal/" + encodeURIComponent(id)); }

  // ---------------------------------------------------------------- 상세
  function table(head, rows, numCols, cls) {
    if (!rows.length) return '<p class="muted">해당 정보가 없습니다.</p>';
    numCols = numCols || [];
    return '<div class="scroll"><table class="mini' + (cls ? " " + cls : "") + '"><thead><tr>' + head.map(function (h, i) {
      return "<th" + (numCols.indexOf(i) >= 0 ? ' class="num"' : "") + ">" + esc(h) + "</th>";
    }).join("") + "</tr></thead><tbody>" + rows.map(function (r) {
      return "<tr>" + r.map(function (c, i) { return "<td" + (numCols.indexOf(i) >= 0 ? ' class="num"' : "") + ">" + c + "</td>"; }).join("") + "</tr>";
    }).join("") + "</tbody></table></div>";
  }
  // 회사 개요: 요약문(신고서 '사업의 개요'를 바탕으로 작성) 또는 발췌, KIND 업종·주요제품
  function companyBlock(d) {
    var c = d.company;
    if (!c || isSpac(d)) return "";
    var text = c.summary || c.excerpt;
    var meta = [];
    if (c.industry) meta.push('<span><b>업종</b>' + esc(c.industry) + "</span>");
    if (c.products) meta.push('<span><b>주요제품</b>' + esc(c.products) + "</span>");
    if (!text && !meta.length) return "";
    var src = c.summary ? "증권신고서 '사업의 개요'를 바탕으로 요약" : c.excerpt ? "증권신고서 '사업의 개요' 발췌" : "";
    return '<section class="company" aria-label="회사 개요"><h3>회사 개요</h3>' +
      (text ? "<p>" + esc(text) + "</p>" : "") +
      (meta.length ? '<div class="cmeta">' + meta.join("") + "</div>" : "") +
      '<p class="csrc">' + [src && (c.source_rcept_no ? src + " · " + dartLink(c.source_rcept_no) : src), meta.length ? "업종·주요제품: KIND 상장법인 목록" : ""].filter(Boolean).join(" / ") + "</p></section>";
  }
  // 유통물량·보호예수: 투자설명서(없으면 신고서) 원문의 표에서 읽은 값
  function periodText(m) {
    if (m < 1) return Math.round(m * 30) + "일";
    var y = Math.floor(Math.round(m) / 12), r = Math.round(m) % 12;
    return y && r ? y + "년 " + r + "개월" : y ? y + "년" : r + "개월";
  }
  function addPeriod(iso, m) {
    if (!iso) return "";
    var t = new Date(iso + "T00:00:00");
    if (m < 1) t.setDate(t.getDate() + Math.round(m * 30));
    else t.setMonth(t.getMonth() + Math.round(m));
    return t.getFullYear() + "-" + String(t.getMonth() + 1).padStart(2, "0") + "-" + String(t.getDate()).padStart(2, "0");
  }
  function pct1(v) { return v == null ? "-" : (Math.round(v * 10) / 10).toFixed(1) + "%"; }
  // 보호예수 해제일 기준: 상장일(확정) → KIND 상장예정일 → 예상 상장일. q: ""(확정)·"예정"·"예상"
  function lkBase(d) { var l = lstOf(d); return { dt: l.dt, q: l.q }; }
  function lkDate(base, x) {
    // x: {months} 또는 {until}(날짜로 정해진 기간: 우리사주 예탁 등, 상장일과 무관)
    if (x.until) return { dt: x.until, q: "", fixed: true };
    if (x.months == null || !base.dt) return { dt: "", q: "" };
    return { dt: addPeriod(base.dt, x.months), q: base.q };
  }
  function dtShort(iso) { return iso ? iso.slice(2).replace(/-/g, ".") : ""; }
  function lkWhen(x) { return x.until ? dtShort(x.until) + " 이후" : x.mixed ? esc(x.label) : x.months === 0 ? "상장일" : periodText(x.months) + " 후"; }
  // 해제 시점 목록(누적): 상장일 + 해제 일정. 같은 비율이 이어지는 중간 시점은 뺍니다
  function lkPoints(d) {
    var L = d.lockup || {}, f0 = L.float0, base = lkBase(d);
    var pts = [{ months: 0, shares: f0 ? f0.shares : null, pct: f0 ? f0.pct : null }].concat((L.schedule || []).map(function (x) {
      return { months: x.months, until: x.until, shares: x.shares, pct: x.pct };
    }));
    pts = pts.filter(function (x, i) { return x.pct != null && (i === 0 || x.pct !== pts[i - 1].pct || i === pts.length - 1); });
    return pts.map(function (x, i) {
      var prev = i ? pts[i - 1].pct : 0;
      return { months: x.months, until: x.until, pct: x.pct, add: i ? x.pct - prev : x.pct, prev: prev, date: x.months === 0 ? { dt: base.dt, q: base.q } : lkDate(base, x) };
    });
  }
  function lkDateHtml(dd, short) {
    if (!dd || !dd.dt) return "";
    var t = short ? dtShort(dd.dt) : esc(dd.dt);
    return dd.q ? '<span class="lk-est" title="' + dd.q + ' 상장일 기준">' + t + "</span>" : t;
  }
  // 상단 요약(카드 첫 화면, 시안 A): 증권신고서 제출부터 상장 전까지만 보여 주고, 상장 후(상장일 당일 포함)와 철회 건은 숨깁니다
  function lkSummary(d) {
    var L = d.lockup;
    if (!L || !L.float0 || d.status === "withdrawn" || (d.listing_dt && d.listing_dt <= asOf())) return "";
    var pts = lkPoints(d), f0 = L.float0, rel = pts.slice(1), first = rel[0], base = lkBase(d);
    var top = (L.groups || []).filter(function (g) { return g.category === "최대주주등" && g.months != null; })
      .sort(function (a, b) { return b.months - a.months; })[0];
    var in6 = rel.filter(function (x) { return x.months != null && x.months <= 6; }).pop();
    var tile = function (k, val, sub) { return '<div><span class="k">' + k + '</span><span class="v">' + val + "</span>" + (sub ? '<span class="s">' + sub + "</span>" : "") + "</div>"; };
    return '<div class="lk-sum lk-a"><div class="lk-sum-hd">유통물량·보호예수 요약</div><div class="terms t3">' +
      tile("상장일 유통가능", pct1(f0.pct), int(f0.shares) + "주") +
      tile("첫 해제", first ? "+" + pct1(first.add) : '<span class="dim">-</span>', first ? lkWhen(first) + (first.date.dt ? " · " + lkDateHtml(first.date, true) : "") : "") +
      tile(top ? "최대주주 보호예수" : "6개월 내 누적", top ? periodText(top.months) : in6 ? pct1(in6.pct) : '<span class="dim">-</span>',
        top ? (base.dt ? "해제 " + lkDateHtml(lkDate(base, top), true) : pct1(top.pct) + " 보유") : in6 ? "상장일 대비 +" + pct1(in6.pct - f0.pct) : "") +
      "</div></div>";
  }
  // 상단 요약(가격 확정 단계): 확정 공모가가 나온 뒤 상장 전까지, 유통물량 요약 대신 공모 결과를 보여 줍니다
  function priceStage(d) { return !!d.final_price && d.status !== "withdrawn" && !(d.listing_dt && d.listing_dt <= asOf()); }
  function subDates(d) {
    var m = (d.subscription_raw || "").match(/(\d{1,2})월\s*(\d{1,2})일(?:[^~]*~[^0-9]*(?:\d{4}년\s*)?(\d{1,2})월\s*(\d{1,2})일)?/);
    if (!m) return "";
    var f = function (a, b) { return ("0" + a).slice(-2) + "." + ("0" + b).slice(-2); };
    return f(m[1], m[2]) + (m[3] ? "~" + f(m[3], m[4]) : "");
  }
  function priceSummary(d) {
    if (!priceStage(d)) return "";
    var p = position(d), vt = vsTop(d), c = d.lockup && d.lockup.commit, sd = subDates(d);
    // 배경색: 하단 이하 파랑, 밴드 내 초록, 상단 이상(및 단일가) 빨강
    var tone = p === "하단" || p === "미달" ? "t-blue" : p === "밴드 내" ? "t-green" : "t-red";
    var tile = function (k, val, sub) { return '<div><span class="k">' + k + '</span><span class="v">' + val + "</span>" + (sub ? '<span class="s">' + sub + "</span>" : "") + "</div>"; };
    var inst = d.inst_demand_ratio != null ? ratio(d.inst_demand_ratio) : '<span class="dim">집계 전</span>';
    var instS = [d.inst_demand_count ? int(d.inst_demand_count) + "건 참여" : "", c ? "확약 " + pct1(c.ratio) : ""].filter(Boolean).join(" · ");
    var subStarted = sd && asOf().slice(5).replace("-", ".") >= sd.slice(0, 5);
    var ret = d.retail_ratio != null ? ratio(d.retail_ratio) : '<span class="dim">' + (subStarted ? "집계 전" : "청약 전") + "</span>";
    var retS = d.retail_ratio != null ? retailNote(d) : (sd ? "청약 " + sd : "");
    var gap = p === "미달" || p === "하단" ? (d.final_price / d.offer_price_low - 1) * 100 : vt;
    var gapT = gap != null && p && p !== "상단" && p !== "하단" ? (p === "미달" ? "하단 " : "상단 ") + (gap > 0 ? "+" : "") + (Math.round(gap * 10) / 10).toFixed(1) + "%" : "";
    var posV = p ? pill(p) + (gapT ? " <small>" + gapT + "</small>" : "") : '<span class="pill">' + (d.offer_price_low && d.offer_price_low === d.offer_price_high ? "단일 희망가" : "밴드 정보 없음") + "</span>";
    return '<div class="ps ' + tone + '"><div class="ps-hd"><b>공모가 확정 요약</b><span>' + (pricingDate(d) ? esc(pricingDate(d).slice(5).replace("-", ".")) + " 확정" : "") + "</span></div>" +
      '<div class="ps-body"><div class="ps-hero"><span class="k">확정 공모가</span><span class="v">' + int(d.final_price) + "<small>원</small></span>" +
      '<span class="pp">' + posV + '</span><span class="s">' + (d.offer_price_low ? "희망 " + bandText(d) + "원" : "") + "</span></div>" +
      '<div class="ps-side">' + tile("수요예측 경쟁률", inst, instS) + tile("일반청약 경쟁률", ret, retS) + "</div></div></div>";
  }
  // 상장 첫날 수익률: 공모가 대비 시초가·종가(38커뮤니케이션 신규상장 표)
  function d1Pct(d, v) { return v && d.final_price ? (v / d.final_price - 1) * 100 : null; }
  function d1Sign(x) { return x == null ? '<b class="dim">-</b>' : '<b class="' + (x > 0 ? "up" : x < 0 ? "dn" : "") + '">' + (x > 0 ? "+" : "") + x.toFixed(1) + "%</b>"; }
  function d1Block(d) {
    if ((!d.d1_open && !d.d1_close) || !d.final_price) return "";
    var cell = function (k, v) { return "<div><span>" + k + "</span>" + d1Sign(d1Pct(d, v)) + "<small>" + (v ? int(v) + "원" : "-") + "</small></div>"; };
    return '<div class="d1"><div class="d1h">상장 첫날 수익률 <small>공모가 ' + int(d.final_price) + "원 대비 · 38커뮤니케이션</small></div>" +
      '<div class="d1g">' + cell("시초가", d.d1_open) + cell("종가", d.d1_close) + "</div></div>";
  }
  // 주주 현황(공모 후 지분율 표): 구분별 접기. 지분 막대 + 구분별 아코디언, 주주명은 원문 표기 그대로
  var OWN_COL = ["var(--accent)", "var(--eosin)", "var(--tag-rt)", "var(--neutral)", "var(--tag-tech)", "var(--tag-spac)"];
  function nameKey(n) { return String(n || "").replace(/주식회사|\(주\)|㈜|유한회사|\(유\)|\s|[()]/g, "").toLowerCase(); }
  function holdBadge(h) {
    if (!h) return "";
    var t = h.until ? dtShort(h.until) + " 까지" : h.mixed ? (h.label || "") : h.months != null ? periodText(h.months) : "";
    return t ? '<span class="lkb">보호예수 ' + esc(t) + "</span>" : "";
  }
  function ownersBlock(d) {
    var O = d.lockup && d.lockup.owners;
    if (!O || !O.rows || !O.rows.length || !O.total) return "";
    var groups = [], idx = {};
    O.rows.forEach(function (r) {
      var g = r.group || "기타";
      if (!(g in idx)) { idx[g] = groups.length; groups.push({ name: g, rows: [], sub: null }); }
      groups[idx[g]].rows.push(r);
    });
    (O.subs || []).forEach(function (sb) { if (sb.group in idx) groups[idx[sb.group]].sub = sb; });
    groups.forEach(function (g) {
      var sum = function (k) { return g.rows.reduce(function (a, r) { return a + (r[k] || 0); }, 0); };
      g.shares = g.sub ? g.sub.shares : sum("shares");
      g.post = g.sub ? g.sub.post : Math.round(sum("post") * 100) / 100;
      g.n = g.sub && g.sub.n != null ? g.sub.n : g.rows.reduce(function (a, r) { return a + (r.n || 1); }, 0);
    });
    var T = O.total, rest = Math.round((100 - T.post) * 100) / 100;
    var hmap = {};
    ((d.lockup && d.lockup.holders) || []).forEach(function (h) {
      var k = nameKey(h.name);
      if (k && (!hmap[k] || (h.months || 0) > (hmap[k].months || 0))) hmap[k] = h;
    });
    var seg = groups.map(function (g, i) {
      return '<i style="width:' + Math.max(0, g.post).toFixed(2) + "%;background:" + OWN_COL[i % OWN_COL.length] + '"></i>';
    }).join("") + (rest > 0.05 ? '<i class="rest" style="width:' + rest.toFixed(2) + '%"></i>' : "");
    var leg = groups.map(function (g, i) {
      return '<span><b style="background:' + OWN_COL[i % OWN_COL.length] + '"></b>' + esc(g.name) + " " + pct2(g.post) + "</span>";
    }).join("") + (rest > 0.05 ? '<span><b class="rest"></b>공모 신주 등 ' + pct2(rest) + "</span>" : "");
    var acc = groups.map(function (g, i) {
      var c = OWN_COL[i % OWN_COL.length];
      var items = g.rows.map(function (r) {
        var sub = [r.shares ? int(r.shares) + "주" : "주식수 -", "공모 전 " + (r.pre ? pct2(r.pre, 2) : "-")];
        return '<div class="hr"><div class="l"><div class="n">' + esc(r.name) + holdBadge(hmap[nameKey(r.name)]) + "</div>" +
          '<div class="s">' + (r.rel ? esc(r.rel) + " · " : "") + sub.join(" · ") + '</div></div><div class="r">' + pct2(r.post, 2) + "</div></div>";
      }).join("");
      return '<details class="og" style="--gc:' + c + '"' + (i < 2 ? " open" : "") + '><summary><span class="g-tag">' + esc(g.name) + "</span>" +
        '<span class="dim gn">' + int(g.n) + '인</span><span class="gs">' + pct2(g.post, 2) + "<small>" + int(g.shares) + "주</small></span></summary>" + items + "</details>";
    }).join("");
    var h = '<div class="stk" role="img" aria-label="구분별 공모 후 지분율">' + seg + '</div><div class="leg">' + leg + "</div>" + acc +
      '<div class="og-tot"><span>합계' + (T.n != null ? " " + int(T.n) + "인" : "") + "</span><span>" + int(T.shares) + "주 · 공모 전 " + pct2(T.pre, 2) + " → 공모 후 " + pct2(T.post, 2) + "</span></div>" +
      '<p class="snote">증권신고서 「공모 후 지분율」 표를 원문 그대로 옮긴 값입니다(개인 성명도 원문 표기, 일부는 원문에서 가려져 있음). 공모 후 지분율은 신주 공모분을 뺀 표 기준이라 합계가 100%보다 작을 수 있습니다. 구분별 합계와 전체 합계가 맞는 표만 싣습니다.' +
      (d.lockup.src_owners ? " 출처: " + dartLink(d.lockup.src_owners) : "") + "</p>";
    return section("주주 현황", h, true, T.n != null ? int(T.n) + "인" : O.rows.length + "행");
  }
  // 주주별 보호예수 표(주주명 포함): 유통물량 블록의 구분별 표 아래에 둡니다
  function holdersTable(d, base) {
    var H = d.lockup && d.lockup.holders;
    if (!H || !H.length) return "";
    var row = function (x) {
      var per = x.until ? "날짜 지정" : x.mixed ? esc(x.label || "") : x.months != null ? esc(periodText(x.months)) : "-";
      var dd = x.mixed ? null : lkDate(base, x);
      return ['<span class="hn">' + esc(x.name || "-") + "</span>" + (x.rel || x.category ? "<small>" + esc([x.category, x.rel].filter(Boolean).join(" · ")) + "</small>" : ""),
        '<span class="lk-per">' + per + (dd && dd.dt ? "<small>" + lkDateHtml(dd, true) + "</small>" : "") + "</span>",
        int(x.shares), x.pct != null ? pct1(x.pct) : "-"];
    };
    var head = ["주주명", "기간 · 해제일", "주식수", "상장주식 대비"], N = 30;
    var out = '<div class="lk-sub">주주별 보호예수 <span class="dim">(원문 표기 그대로)</span></div>' + table(head, H.slice(0, N).map(row), [2, 3], "hold");
    if (H.length > N) out += '<details class="hmore"><summary>나머지 ' + (H.length - N) + "행 보기</summary>" + table(head, H.slice(N).map(row), [2, 3], "hold") + "</details>";
    return out;
  }
  function lockupBlock(d) {
    var L = d.lockup;
    if (!L || (!L.float0 && !L.schedule && !L.commit)) return "";
    var listed = L.listed, f0 = L.float0, c = L.commit, base = lkBase(d);
    var tile = function (k, v, sub) { return '<div><span class="k">' + k + '</span><span class="v">' + v + "</span>" + (sub ? '<span class="s">' + sub + "</span>" : "") + "</div>"; };
    var h = '<div class="terms lk-terms">' +
      tile("상장일 유통가능", f0 ? pct1(f0.pct) : '<span class="dim">-</span>', f0 ? int(f0.shares) + "주" : "") +
      tile("기관 의무보유확약", c ? pct1(c.ratio) : '<span class="dim">-</span>', c ? "수요예측 신청수량 기준" : (d.status === "filed" ? "수요예측 결과가 나오면 표시" : "원문에서 찾지 못함")) +
      tile("상장예정주식수", listed ? int(listed) + "<small>주</small>" : '<span class="dim">-</span>') + "</div>";
    // 해제 일정(누적)
    var sch = L.schedule || [];
    if (f0 || sch.length) {
      var pts = lkPoints(d);
      h += '<div class="lk-sub">보호예수 해제 일정 <span class="dim">(누적 유통가능' + (base.q && base.dt ? " · 해제일은 " + base.q + " 상장일 " + esc(base.dt) + " 기준" : "") + ")</span></div><ol class=\"lk-sched\">" + pts.map(function (x, i) {
        return '<li><span class="w">' + lkWhen(x) + (x.date.dt ? "<small>" + lkDateHtml(x.date) + "</small>" : "") + '</span><span class="bar"><i class="base" style="width:' + Math.min(100, x.prev).toFixed(2) + '%"></i><i class="add" style="left:' + Math.min(100, x.prev).toFixed(2) + "%;width:" + Math.max(0, Math.min(100 - x.prev, x.add)).toFixed(2) + '%"></i></span>' +
          '<span class="p">' + pct1(x.pct) + (i ? '<small>+' + pct1(x.add) + "</small>" : "") + "</span></li>";
      }).join("") + "</ol>" + (sch.some(function (x) { return x.derived; }) ? '<p class="snote">해제 일정은 주주별 매각제한 내역으로 계산했습니다.</p>' : "") +
        (sch.some(function (x) { return x.until; }) ? '<p class="snote">날짜로 적힌 시점(우리사주 예탁 등)은 상장일과 무관하게 정해져 있어 다른 시점과 선후가 바뀔 수 있습니다.</p>' : "");
    }
    if (L.groups && L.groups.length) {
      h += '<div class="lk-sub">보호예수·의무보유 내역</div>' + table(["구분", "기간 · 해제일", "주식수", "상장주식 대비"],
        L.groups.map(function (g) {
          var per = g.until ? "날짜 지정" : g.mixed ? esc(g.label) : esc(periodText(g.months));
          var dd = g.mixed ? null : lkDate(base, g);
          return [esc(g.category), '<span class="lk-per">' + per + (dd && dd.dt ? "<small>" + lkDateHtml(dd, true) + "</small>" : "") + "</span>", int(g.shares), g.pct != null ? pct1(g.pct) : "-"];
        }), [2, 3]);
      h += holdersTable(d, base);
      if (L.groups_full === false) h += '<p class="snote">원문 표에 실린 주주 기준입니다. 표 밖의 물량(공모주 배정분 등)은 빠져 있을 수 있습니다.</p>';
    }
    if (c && c.by && c.by.length) {
      h += '<div class="lk-sub">기관 의무보유확약 기간별 <span class="dim">(신청수량)</span></div>' + table(["확약 기간", "해제일", "신청수량", c.total ? "참여수량 대비" : "확약 내 비중"],
        c.by.slice().sort(function (a, b) { return b.months - a.months; }).map(function (b) {
          var dd = lkDate(base, b);
          return [esc(periodText(b.months)), dd.dt ? lkDateHtml(dd, true) : '<span class="dim">-</span>', int(b.qty), pct1(b.qty / (c.total || c.committed) * 100)];
        }), [2, 3]);
    }
    var src = [];
    if (L.src_float) src.push("유통물량 " + dartLink(L.src_float));
    if (L.src_commit) src.push("확약 " + dartLink(L.src_commit));
    h += '<p class="snote">상장일 유통가능 물량은 공모주 배정분의 기관 의무보유확약을 반영하지 않은 증권신고서·투자설명서 기준입니다. 해제일은 상장일에 기간을 더한 날짜이며, 상장 전에는 예정·예상 상장일로 계산합니다. 원문의 표를 규칙으로 읽은 값이며, 검증이 맞지 않은 항목은 비워 둡니다.' +
      (src.length ? " 출처: " + src.join(" · ") : "") + "</p>";
    return section("유통물량·보호예수", h, true);
  }
  // 재무 요약: 증권신고서·투자설명서 '요약재무정보'(백만원 → 억원). 가장 최근 분·반기 1개 + 연간 최대 3개
  var FIN_ROWS = [["revenue", "매출액"], ["op_income", "영업이익"], ["net_income", "당기순이익"],
    ["assets", "자산총계"], ["liabilities", "부채총계"], ["equity", "자본총계"]];
  function finNum(v) {
    if (v == null) return '<span class="dim">-</span>';
    var e = v / 100, a = Math.abs(e);
    var t = a >= 100 || a === 0 ? Math.round(e).toLocaleString("ko-KR") : e.toLocaleString("ko-KR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    return e < 0 ? '<span class="neg">' + t + "</span>" : t;
  }
  function finBlock(d) {
    var F = d.fin;
    if (!F || !F.periods || !F.periods.length) return "";
    var idx = [], annual = 0;
    F.periods.forEach(function (p, i) {
      var part = F.q && F.q[i];
      if (part ? i === 0 : annual < 3) { idx.push(i); if (!part) annual++; }
    });
    var rows = FIN_ROWS.filter(function (r) { return F[r[0]]; }).map(function (r) {
      return [r[1]].concat(idx.map(function (i) { return finNum(F[r[0]][i]); }));
    });
    var head = ["억원"].concat(idx.map(function (i) { return esc(F.periods[i]); }));
    var nums = idx.map(function (_, j) { return j + 1; });
    var h = table(head, rows, nums, "fin") +
      '<p class="snote">' + esc(F.basis || "별도") + " 기준 · 증권신고서 요약재무정보" +
      (F.q && F.q[idx[0]] ? " · 분·반기는 해당 연도 누적" : "") +
      (F.src ? " · 출처 " + dartLink(F.src) : "") + "</p>";
    return section("재무 요약", h, true);
  }
  // 공모 후 시총: 상장예정주식수 × 가격(억원, 1조 이상은 조원). 밴드는 하단~상단
  function capText(n, lo, hi) {
    if (!n || !lo) return "";
    var x = n * lo, y = n * (hi || lo), jo = y >= 1e12;
    var f = function (v) { return jo ? (v / 1e12).toLocaleString("ko-KR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : eok(v); };
    var a = f(x), b = f(y);
    return "시총 " + (a === b ? a : a + "~" + b) + (jo ? "조원" : "억원");
  }
  function bandCap(d) {
    var single = d.offer_price_low && d.offer_price_low === d.offer_price_high;
    var c = capText(d.listed_shares, d.offer_price_low, d.offer_price_high);
    return [single ? "단일 희망가" : "", c].filter(Boolean).join(" · ");
  }
  function dartLink(no, text) {
    return '<a href="' + DART_VIEW + esc(no) + '" target="_blank" rel="noopener noreferrer">' + esc(text || no) + "</a>";
  }
  var FIELD = {
    filed_price: "신고서 기재 기준가(원)", offer_price_low: "희망 밴드 하단(원)", offer_price_high: "희망 밴드 상단(원)",
    final_price: "확정 공모가(원)", shares_offered: "모집·매출 주식수", offer_amount: "모집·매출 총액(원)",
    secondary_shares: "구주매출 주식수", lead_underwriters: "대표주관",
    inst_demand_ratio: "수요예측 경쟁률(:1)", retail_ratio: "일반청약 경쟁률(:1)", listing_dt: "상장일"
  };
  function fieldValue(v) {
    if (/^\d+$/.test(String(v))) return int(v);
    if (/^\d+\.\d+$/.test(String(v))) return Number(v).toLocaleString("ko-KR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return v;
  }
  // 공모 구조: 신주·구주 비중, 공모비율(공모주식수 ÷ 상장예정주식수), 인수수수료율(인수대가 ÷ 인수금액)
  function numOf(v) { if (v == null) return null; var n = Number(String(v).replace(/,/g, "")); return isFinite(n) && String(v).trim() !== "-" && String(v).trim() !== "" ? n : null; }
  function structInfo(d) {
    var so = d.shares_offered, sec = d.secondary_shares || 0, ls = d.listed_shares;
    var amt = 0, fee = 0;
    (d.underwriters || []).forEach(function (u) { var a = numOf(u.udtamt), f = numOf(u.udtprc); if (a && f != null) { amt += a; fee += f; } });
    var sellers = (d.sellers || []).filter(function (x) { return numOf(x.slstk); });
    return { so: so, neu: so != null ? so - sec : null, sec: sec, ls: ls, flt: so && ls ? so / ls * 100 : null,
      fee: amt ? fee / amt * 100 : null, feeAmt: amt ? fee : null, sellers: sellers };
  }
  function valTerms(d, V, term, pct) {
    var num = function (v, dg) { return v == null ? "-" : Number(v).toLocaleString("ko-KR", { maximumFractionDigits: dg == null ? 2 : dg }); };
    var disc = V.disc_low != null ? num(V.disc_low, 1) + "~" + num(V.disc_high, 1) + "<small>%</small>" : "-";
    var fd = V.final_disc != null ? (V.final_disc >= 0 ? num(V.final_disc, 1) + "<small>%</small>" : "할증 " + num(-V.final_disc, 1) + "<small>%</small>") : "-";
    return '<div class="terms t4 val">' +
      term("평가방법", esc(V.method || "-") + (V.multiple != null ? ' <span class="sl">·</span> ' + num(V.multiple) + "<small>배</small>" : ""), [V.basis, V.peers_n && !(V.peers && V.peers.length) ? "비교기업 " + V.peers_n + "곳" : ""].filter(Boolean).join(" · ") || (V.multiple != null ? "적용 배수" : "")) +
      term("주당 평가가액", V.value ? int(V.value) + "<small>원</small>" : "-", V.pv_rate != null ? "추정이익 현가 할인 연 " + num(V.pv_rate, 1) + "%" : "") +
      term("밴드 할인율", disc, d.offer_price_low ? "희망 밴드 " + bandText(d) + "원" : "") +
      term("확정가 할인율", fd, d.final_price ? "확정가 " + int(d.final_price) + "원 기준" : "공모가 미확정") +
      "</div>" + (V.peers && V.peers.length ? '<p class="peers"><span class="k">비교기업 ' + V.peers.length + "곳</span>" + V.peers.map(function (x) { return '<span class="chip-s">' + esc(x) + "</span>"; }).join("") + "</p>" : "");
  }
  function structBlock(d) {
    if (isSpac(d)) return "";
    var s = structInfo(d);
    var V = d.val;
    if (s.so == null && s.fee == null && !V) return "";
    var term = function (k, v, sub) { return '<div><span class="k">' + k + '</span><span class="v">' + v + "</span>" + (sub ? '<span class="s">' + sub + "</span>" : "") + "</div>"; };
    var pct = function (v) { return v == null ? "-" : v.toLocaleString("ko-KR", { maximumFractionDigits: 1 }) + "<small>%</small>"; };
    var top = s.sellers.slice().sort(function (a, b) { return numOf(b.slstk) - numOf(a.slstk); });
    var selTxt = top.length ? top.slice(0, 2).map(function (x) { return esc(x.hdr) + (x.rl_cmp && x.rl_cmp !== "-" ? "(" + esc(x.rl_cmp) + ")" : ""); }).join(", ") + (top.length > 2 ? " 외 " + (top.length - 2) + "명" : "") : "";
    return section(V ? "공모 구조 · 밸류에이션" : "공모 구조", '<div class="terms t4">' +
      term("신주 · 구주", s.so != null ? pct(s.so ? s.neu / s.so * 100 : null) + ' <span class="sl">/</span> ' + pct(s.so ? s.sec / s.so * 100 : null) : "-", s.sec ? "구주 " + int(s.sec) + "주" + (selTxt ? " · " + selTxt : "") : "전량 신주") +
      term("공모비율", pct(s.flt), s.ls ? "상장예정 " + int(s.ls) + "주" : "상장예정주식수 미확인") +
      term("인수수수료율", pct(s.fee), s.feeAmt != null ? "인수대가 " + eok(s.feeAmt) + "억원 · 신고서 기준" : "") +
      term("인수단", int((d.underwriters || []).length) + "<small>곳</small>", (d.underwriters || []).map(function (u) { return u.actsen; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).join("·")) +
      "</div>" + (V ? valTerms(d, V, term, pct) : "") +
      '<p class="snote">공모비율은 공모주식수 ÷ 상장예정주식수, 수수료율은 인수단 인수대가 합계 ÷ 인수금액 합계(증권신고서 주요정보, 밴드 하단 기준)입니다. 성과수수료는 포함하지 않습니다.' +
      (V ? " 공모가 산정 근거는 증권신고서 &lsquo;공모가격에 대한 의견&rsquo;에서 규칙으로 읽은 값입니다" + (V.src ? " (" + dartLink(V.src) + ")" : "") + "." + (V.check === false ? ' <b class="warn-t">할인율·평가가액이 희망 밴드와 맞지 않아 원문 확인이 필요합니다.</b>' : "") : "") + "</p>", true);
  }
  // 공모구조 조건(증권신고서 본문, 발행조건확정 신고서에서 읽은 값)
  function condBlock(d) {
    var s = d.structure, f = d.fee;
    if (!s) return "";
    var term = function (k, v, sub) { return '<div><span class="k">' + k + '</span><span class="v vt">' + v + "</span>" + (sub ? '<span class="s">' + sub + "</span>" : "") + "</div>"; };
    var yn = function (v, y, n) { return v === true ? y || "있음" : v === false ? n || "없음" : '<span class="dim">–</span>'; };
    var pb = s.putback, wr = s.warrant, m = s.mandatory_acq, c = s.contingent_acq, h = s.major_holder || {};
    var cTxt = !c ? '<span class="dim">–</span>' : c.occurred === true ? "발생" : c.occurred === false ? "미발생" : '<span class="dim">판단 불가</span>';
    var cSub = !c ? "" : c.occurred === true ? (c.amt ? eok(c.amt) + "억원" : "") + (c.shares ? (c.amt ? ", " : "") + int(c.shares) + "주" : "") + (c.basis ? ", " + esc(c.basis) : "")
      : c.occurred === false ? (c.basis ? esc(c.basis) : "") : c.shares ? "취득 예정 표 " + int(c.shares) + "주" : "";
    var html = '<div class="terms cond">' +
      term("환매청구권", pb ? (pb.granted ? "부여" : "미부여") : '<span class="dim">–</span>', pb && pb.granted ? esc(pb.reason || "") + (pb.shares ? (pb.reason ? ", " : "") + int(pb.shares) + "주" : "") : "") +
      term("주관사 신주인수권", wr ? (wr.granted ? (wr.shares ? int(wr.shares) + "<small>주</small>" : "부여") : "없음") : '<span class="dim">–</span>', wr && wr.ratio != null ? "공모주식의 " + pct2(wr.ratio) : "") +
      term("우리사주 배정", s.esop_ratio != null ? pct2(s.esop_ratio) : '<span class="dim">–</span>') +
      term("상장주선인 의무취득", !m ? '<span class="dim">–</span>' : m.na ? "해당 없음" : m.shares ? eok(m.amt) + "<small>억원</small>" : "없음", m && m.na ? "유가증권시장" : m && m.shares ? int(m.shares) + "주, " + pct2(m.ratio, 2) : "") +
      term("조건부취득(인수업무규정)", cTxt, cSub) +
      term("공동목적보유확약", yn(s.joint_lockup, "체결", "없음")) +
      term("구주매출 비중", s.secondary_ratio != null ? pct2(s.secondary_ratio) : '<span class="dim">–</span>', "공모주식 중 구주") +
      term("최대주주등 지분", h.before != null || h.after != null ? pct2(h.before) + " → " + pct2(h.after) : '<span class="dim">–</span>', [h.name ? esc(h.name) : "", h.type ? esc(h.type) : "", h.after_src ? "공모 후는 " + esc(h.after_src) : ""].filter(Boolean).join(", ")) +
      term("모회사 상장(중복상장)", yn(s.dual_listing)) +
      term("예심 재도전", yn(s.retry), s.retry ? "과거 철회·미승인 이력" : "") +
      term("코넥스 이전·외국기업", s.konex ? "코넥스 이전" : s.foreign ? "외국기업" : s.konex === false && s.foreign === false ? "해당 없음" : '<span class="dim">–</span>') +
      term("실효 인수수수료율", f ? (f.effective_rate != null ? pct2(f.effective_rate, 2) : f.base_rate != null ? pct2(f.base_rate) + '<small> 확정 전</small>' : '<span class="dim">–</span>') : '<span class="dim">–</span>',
        f ? (f.base_rate != null ? "기본 " + pct2(f.base_rate) : "") + (f.admin_rate ? ", 행정주관 " + pct2(f.admin_rate) : "") + (f.incentive_rate ? ", 성과 " + pct2(f.incentive_rate) + (f.incentive_cond ? " " + esc(f.incentive_cond) : "") : f.incentive_cond === "미지급" ? ", 성과수수료 없음" : "") : "") +
      "</div>";
    var src = [s.src ? "본문 " + dartLink(s.src) : "", s.src_fixed ? "확정본 " + dartLink(s.src_fixed) : ""].filter(Boolean).join(", ");
    html += '<p class="snote">실효요율은 확정본 총 인수대가 ÷ (확정 공모총액 + 상장규정 의무취득금액 + 인수업무규정 조건부취득금액)입니다. 확정가가 나오기 전에는 기본수수료율을 &lsquo;확정 전&rsquo;으로 표시합니다. ' +
      "조건부취득은 신고서의 취득 예정 표만으로는 발생 여부를 알 수 없어, 확정본 문장이나 총 인수대가 역산으로 판단합니다." +
      (f && f.incentive_text ? ' 성과수수료 원문: &ldquo;' + esc(f.incentive_text) + "&rdquo;" : "") + (src ? " 근거: " + src + "." : "") + "</p>";
    return section("공모구조 조건", html, true);
  }
  // 정정 이력 타임라인(증권신고서 최초본, 기재정정, 발행조건확정)
  function amendBlock(d) {
    var fs = (d.filings || []).filter(function (f) { return f.doc_kind === "reg_equity" && !/첨부정정/.test(f.report_nm || ""); });
    if (!fs.some(function (f) { return f.changes; })) return "";
    var won = function (v) { return v.toLocaleString("ko-KR"); };
    var band = function (b) { return !b ? "–" : b[0] === b[1] ? "확정 " + won(b[0]) : won(b[0]) + "~" + won(b[1]); };
    var li = fs.map(function (f, i) {
      var c = f.changes, kind = /발행조건확정/.test(f.report_nm) ? "확정본" : /기재정정/.test(f.report_nm) ? "기재정정" : i === 0 ? "최초 신고" : "신고서";
      var h = '<li class="' + (c ? "on" : "") + '"><div class="tl-h"><b class="mono">' + esc(f.rcept_dt) + "</b><span>" + kind + "</span>" +
        (c ? '<span class="dim">' + c.n + "개 항목</span>" : "") + (c && c.ordered ? '<span class="tag b-etc">정정요구 관련 ' + c.ordered + "</span>" : "") + dartLink(f.rcept_no, "원문") + "</div>";
      if (!c) return h + "</li>";
      h += '<div class="tl-t">' + (c.tags || []).map(function (t) { return atag(t, c.items && c.items[t] ? c.items[t].length : 0); }).join("") + "</div>";
      if (c.band && c.band[0]) h += '<div class="tl-k">희망 밴드 ' + band(c.band[0]) + " → " + band(c.band[1]) + "원</div>";
      else if (c.band) h += '<div class="tl-k">' + (c.band[1][0] === c.band[1][1] ? "공모가 " : "희망 밴드 ") + band(c.band[1]) + "원</div>";
      (c.key || []).filter(function (k) { return k[0] === "일정"; }).slice(0, 2).forEach(function (k) { h += '<div class="tl-k">' + esc(k[1]) + " " + esc(k[2]) + " → " + esc(k[3]) + "</div>"; });
      if (c.reason && !/^기재사항\s*정정$/.test(c.reason)) h += '<div class="tl-k dim">사유: ' + esc(c.reason) + "</div>";
      var keys = Object.keys(c.items || {});
      if (keys.length) h += '<details class="tl-d"><summary>세부 항목</summary>' + ATAGS.filter(function (t) { return c.items[t]; }).map(function (t) {
        return '<div class="tl-i">' + atag(t) + c.items[t].map(esc).join(", ") + "</div>"; }).join("") + "</details>";
      return h + "</li>";
    }).join("");
    return section("정정 이력", '<ol class="tl">' + li + "</ol>" +
      '<p class="snote">정정신고서 앞부분의 정정사항 표(정정 항목, 사유, 정정 전후)를 항목별로 읽어 영역을 붙였습니다. 표가 없으면 직전 신고서와 섹션별로 비교했습니다. 영역 옆 숫자는 해당 영역의 정정 항목 수입니다.</p>', true, fs.filter(function (f) { return f.changes; }).length);
  }
  function section(title, body, open, count) {
    return '<details class="sec"' + (open ? " open" : "") + "><summary>" + esc(title) +
      (count != null ? '<span class="cnt">' + count + "</span>" : "") + "</summary>" + body + "</details>";
  }

  // 희망 밴드 막대 위에 확정가를 표시합니다.
  function bandViz(d, width) {
    var lo = d.offer_price_low, hi = d.offer_price_high, f = d.final_price;
    if (!lo || lo === hi) return "";
    var p = position(d);
    var minV = Math.min(lo, f || lo), maxV = Math.max(hi, f || hi);
    var span = maxV - minV || hi;
    var a = minV - span * 0.18, b = maxV + span * 0.18;
    var W = Math.max(260, Math.round(width || 600)), H = 84, L = 14, R = 14, y = 46;
    var x = function (v) { return L + (v - a) / (b - a) * (W - L - R); };
    var svg = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="희망 밴드 ' + int(lo) + "~" + int(hi) + "원" + (f ? ", 확정가 " + int(f) + "원" : "") + '">' +
      '<line class="axis" x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '"/>' +
      '<rect class="band" x="' + x(lo) + '" y="' + (y - 9) + '" width="' + Math.max(2, x(hi) - x(lo)) + '" height="18" rx="4"/>' +
      '<line class="tick" x1="' + x(lo) + '" x2="' + x(lo) + '" y1="' + (y + 12) + '" y2="' + (y + 16) + '"/>' +
      '<line class="tick" x1="' + x(hi) + '" x2="' + x(hi) + '" y1="' + (y + 12) + '" y2="' + (y + 16) + '"/>' +
      '<text x="' + x(lo) + '" y="' + (y + 30) + '" text-anchor="middle">하단 ' + int(lo) + "</text>" +
      '<text x="' + x(hi) + '" y="' + (y + 30) + '" text-anchor="middle">상단 ' + int(hi) + "</text>";
    if (f) {
      var fx = x(f), col = "var(--pos-" + POS_KEY[p] + ")";
      var anchor = fx < 80 ? "start" : fx > W - 80 ? "end" : "middle";
      svg += '<line x1="' + fx + '" x2="' + fx + '" y1="' + (y - 18) + '" y2="' + (y + 9) + '" stroke="' + col + '" stroke-width="2.5"/>' +
        '<circle cx="' + fx + '" cy="' + y + '" r="7" fill="' + col + '" stroke="var(--surface)" stroke-width="2"/>' +
        '<text class="lbl" x="' + fx + '" y="' + (y - 24) + '" text-anchor="' + anchor + '">확정 ' + int(f) + "원</text>";
    }
    svg += "</svg>";
    var cap = f
      ? "확정가는 밴드 하단 대비 " + pctText((f / lo - 1) * 100) + ", 상단 대비 " + pctText((f / hi - 1) * 100) + "입니다."
      : "확정가가 아직 없습니다. 발행조건확정 신고서가 제출되면 표시됩니다.";
    return '<div class="bandviz"><div class="label">희망 밴드와 확정가</div>' + svg + '<p class="cap">' + cap + "</p></div>";
  }

  var sheetOutT = 0;
  function sheetOutDone() { clearTimeout(sheetOutT); sheetOutT = 0; sheet.classList.remove("out"); shade.classList.remove("out"); }
  function closeSheet() {
    if (sheet.hidden || sheet.classList.contains("out")) return;
    sheetId = null;
    document.documentElement.classList.remove("lock");
    if (document.documentElement.classList.contains("dock")) { sheet.hidden = true; shade.hidden = true; return; }
    sheet.classList.add("out"); shade.classList.add("out");   // 0.15초 페이드 뒤 숨김
    sheetOutT = setTimeout(function () { sheet.hidden = true; shade.hidden = true; sheetOutDone(); }, 150);
  }
  // nav: 바이오 명단에서 연 경우 {sid, idx, len, prev, next} — 같은 카드를 그리되 앞뒤 이동만 바이오 명단 기준
  var SHEET_TABS = [["sum", "요약"], ["st", "공모 구조"], ["fin", "재무·보호예수"], ["bio", "신약 개발"], ["dis", "공시·인수인"]], sheetTab = "sum";
  function sheetTabsDraw(tabs) {
    var el = document.getElementById("sheet-tabs");
    if (!el) return;
    if (!tabs) { el.hidden = true; el.innerHTML = ""; sheet.classList.remove("tabbed"); return; }
    el.innerHTML = tabs.map(function (t) {
      return '<button type="button" role="tab" data-t="' + t[0] + '" aria-controls="sp-' + t[0] + '"' + (t[0] === "bio" ? ' class="bio"' : "") + ">" + t[1] + "</button>";
    }).join("");
    el.hidden = false; sheet.classList.add("tabbed");
    if (sheetAll()) sheetTab = "sum";
    sheetTabSet(sheetTab, true);
  }
  function sheetAll() { return mqL3.matches && document.documentElement.classList.contains("dock"); }
  var spyHold = 0;
  document.addEventListener("scroll", function (e) {   // 이어 보기에서 지금 읽는 부분의 탭을 표시
    if (e.target !== sbody || !sbody.classList.contains("all") || Date.now() < spyHold) return;
    var top = sbody.getBoundingClientRect().top + 60, ps = [].slice.call(sbody.querySelectorAll(".sh-pane")), at = ps[0];
    if (!at) return;
    ps.forEach(function (x) { if (x.getBoundingClientRect().top <= top) at = x; });
    if (sbody.scrollTop + sbody.clientHeight >= sbody.scrollHeight - 2) at = ps[ps.length - 1];
    if (at.id !== "sp-" + sheetTab) sheetTabSet(at.id.slice(3), true);
  }, true);
  function sheetTabSet(t, quiet) {
    sheetTab = t;
    document.querySelectorAll("#sheet-tabs button").forEach(function (b) {
      var on = b.dataset.t === t; b.setAttribute("aria-selected", on ? "true" : "false"); b.tabIndex = on ? 0 : -1;
      if (on && b.scrollIntoView && !quiet) b.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
    slideInd(document.getElementById("sheet-tabs"), true);
    var all = sheetAll();
    sbody.classList.toggle("all", all);
    sbody.querySelectorAll(".sh-pane").forEach(function (x) { x.hidden = !all && x.id !== "sp-" + t; });
    if (all) { if (!quiet) { var pn = document.getElementById("sp-" + t); spyHold = Date.now() + 700; sbody.scrollTo({ top: t === "sum" ? 0 : sbody.scrollTop + pn.getBoundingClientRect().top - sbody.getBoundingClientRect().top, behavior: "smooth" }); } }
    else if (!quiet) sbody.scrollTop = 0;
  }
  (function () {
    var el = document.getElementById("sheet-tabs");
    if (!el) return;
    el.addEventListener("click", function (e) { var b = e.target.closest("button[data-t]"); if (b) sheetTabSet(b.dataset.t); });
    el.addEventListener("keydown", function (e) {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      var bs = [].slice.call(el.querySelectorAll("button")), i = bs.indexOf(document.activeElement);
      if (i < 0) return;
      var n = bs[(i + (e.key === "ArrowRight" ? 1 : bs.length - 1)) % bs.length];
      e.preventDefault(); n.focus(); sheetTabSet(n.dataset.t);
    });
  })();
  function openSheet(id, nav) {
    var d = data.deals.filter(function (x) { return x.deal_id === id; })[0];
    sheetOutDone();
    var wasOpen = !sheet.hidden;
    sheet.hidden = false; shade.hidden = false; sheetId = nav ? nav.sid : id;
    sheetTabsDraw(null);
    var docked = document.documentElement.classList.contains("dock");
    if (!docked) document.documentElement.classList.add("lock");
    document.querySelectorAll(".ledger .picked").forEach(function (x) { x.classList.remove("picked"); });
    document.querySelectorAll('.ledger [data-id="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]').forEach(function (x) {
      x.classList.add("picked"); if (docked && !dockQuiet && x.offsetParent) x.scrollIntoView({ block: "nearest" });
    });
    if (!wasOpen) { sheet.style.animation = "none"; void sheet.offsetWidth; sheet.style.animation = ""; }
    var titleEl = document.getElementById("sheet-title"), chipEl = document.getElementById("sheet-chip"), subEl = document.getElementById("sheet-sub");
    if (!d) {
      titleEl.textContent = "공모 건을 찾을 수 없습니다"; chipEl.innerHTML = ""; subEl.textContent = ""; document.getElementById("sheet-tl").hidden = true;
      sbody.innerHTML = '<p class="err">목록으로 돌아가 다시 선택해 주십시오.</p>';
      return;
    }
    document.title = name(d) + " · IPO Tracker";
    var bc = bioByDeal[d.deal_id] || null;
    var list = !nav && view === "list" ? filtered() : [], idx = -1;
    for (var i = 0; i < list.length; i++) if (list[i].deal_id === id) { idx = i; break; }
    var prev = idx > 0 ? list[idx - 1] : null, next = idx >= 0 && idx < list.length - 1 ? list[idx + 1] : null;
    titleEl.textContent = name(d);
    var listedDone = d.status === "completed" && !upcoming(d);   // 상장 완료 건: 상태 칩과 진행 단계 막대를 보이지 않음
    chipEl.innerHTML = (listedDone ? "" : chip(d)) + boardTag(d) + (isSpac(d) ? '<span class="tag b-spac">스팩</span>' : "") + refileTag(d) + (bc ? bioChips(bc) : "");
    var tlEl = document.getElementById("sheet-tl");
    if (d.status === "review") {
      subEl.textContent = "예심 청구 " + (d.first_filing_dt || "-") + (d.prelim && d.prelim.market ? " · " + d.prelim.market : "") + (d.lead_underwriters ? " · " + d.lead_underwriters : "");
      tlEl.hidden = true; tlEl.innerHTML = "";
    } else if (d.status === "approved") {
      subEl.textContent = "예심 승인 " + (d.first_filing_dt || "-") + (d.prelim && d.prelim.market ? " · " + d.prelim.market : "") + (d.lead_underwriters ? " · " + d.lead_underwriters : "");
      tlEl.hidden = true; tlEl.innerHTML = "";
    } else {
      // 신고 → 수요예측 → 가격 확정 → 상장(또는 철회) 4단계. 지난 단계는 채운 점, 남은 단계는 빈 점
      var md = function (x) { return x ? x.slice(5).replace("-", ".") : "-"; };
      var today = asOf(), wd = d.status === "withdrawn";
      var steps = [
        ["신고", d.first_filing_dt, md(d.first_filing_dt), d.first_filing_dt],
        ["수요예측", d.demand_start, d.demand_start ? demandText(d, true) : "-", demandText(d)],
        ["가격 확정", pricingDate(d), md(pricingDate(d)), pricingDate(d)],
        wd ? ["철회", "0000", "-", "철회신고서 제출"] : (function () {
          var l = lstOf(d);
          return [l.q ? "상장(" + l.q + ")" : "상장", d.listing_dt, md(l.dt), l.dt ? l.dt + (l.q ? " (" + lstNote(d) + ")" : "") : ""];
        })()
      ];
      tlEl.innerHTML = steps.map(function (t) {
        var done = !!t[1] && t[1].slice(0, 10) <= today;
        return '<li class="' + (done ? "done" : "up") + (wd && t[0] === "철회" ? " wd" : "") + (t[0].indexOf("(") > 0 ? " est" : "") + '"' + (t[3] ? ' title="' + esc(t[0] + " " + t[3]) + '"' : "") + "><b>" + esc(t[2]) + "</b><span>" + t[0] + "</span></li>";
      }).join("");
      tlEl.hidden = listedDone;
      if (listedDone) tlEl.innerHTML = "";
      subEl.textContent = (d.first_filing_dt || "").slice(0, 4) + "년 신고 · 정정 " + (d.amendment_count || 0) + "회" + (d.lead_underwriters ? " · " + d.lead_underwriters : "");
    }
    if (nav) setNav(nav.idx, nav.len, nav.prev, nav.next);
    else setNav(idx, list.length, prev && function () { goPath("/deal/" + encodeURIComponent(prev.deal_id)); }, next && function () { goPath("/deal/" + encodeURIComponent(next.deal_id)); });

    var html = "";
    if (d.status === "review") {
      var pr2 = d.prelim || {}, el2 = rvElapsed(d), md2 = rvMedDays();
      var tm2 = function (k, v, sub) { return '<div><span class="k">' + k + '</span><span class="v">' + v + "</span>" + (sub ? '<span class="s">' + sub + "</span>" : "") + "</div>"; };
      var txt = function (v, w) { return '<span style="font-family:var(--f-body);font-size:15px' + (w ? ";font-weight:600" : "") + '">' + esc(v || "-") + "</span>"; };
      sbody.innerHTML = '<p class="notice">상장예비심사를 청구했고 아직 결과가 나오지 않은 회사입니다. 승인되면 \'예심 승인\', 증권신고서를 내면 일반 공모 건으로 바뀝니다. 기술특례 여부는 증권신고서가 나와야 알 수 있습니다.</p>' +
        '<div class="terms">' + tm2("예심 청구일", esc(pr2.filed_dt || "-")) + tm2("심사 경과", el2 + "<small>일째</small>", md2 ? "최근 1년 승인 중앙값 " + md2 + "일" : "") +
        tm2("시장", txt(pr2.market)) + tm2("상장유형", txt(pr2.listing_type)) +
        tm2("상장주선인", txt(pr2.sponsor, true)) + tm2("승인 예상 시점(추정)", md2 ? esc(addDays(pr2.filed_dt, md2)) : "-", "청구일 + 중앙값") + "</div>" +
        '<p class="snote">출처: 한국거래소 KIND 상장예비심사 현황' + (data.kind_as_of ? " (" + esc(data.kind_as_of) + " 기준)" : "") + ". KRX의 사전 허락 없이 외부에 배포하지 마십시오.</p>";
      sbody.scrollTop = 0;
      if (!wasOpen) focusSheet();
      return;
    }
    if (d.status === "approved") {
      var pr = d.prelim || {}, exp = null;
      var dcd = pr.decided_dt || pr.decided_est;   // 결과확정일이 빈 동안은 추정 승인일
      if (dcd) { var t = new Date(dcd + "T00:00:00"); t.setDate(t.getDate() + 183); exp = t.toISOString().slice(0, 10); }
      var tm = function (k, v, sub) { return '<div><span class="k">' + k + '</span><span class="v">' + v + "</span>" + (sub ? '<span class="s">' + sub + "</span>" : "") + "</div>"; };
      sbody.innerHTML = '<p class="notice">상장예비심사 승인을 받았고 아직 증권신고서를 내지 않은 회사입니다. 증권신고서가 DART에 제출되면 일반 공모 건으로 바뀝니다.</p>' +
        '<div class="terms">' + tm("예심 청구일", esc(pr.filed_dt || "-")) + tm("승인일", esc(dcd || "-"), pr.decided_dt ? "결과 확정일" : pr.decided_est ? "추정(KIND 결과확정일 미기재, 승인 확인일)" : "결과 확정일") +
        tm("시장", '<span style="font-family:var(--f-body);font-size:15px">' + esc(pr.market || "-") + "</span>") +
        tm("상장유형", '<span style="font-family:var(--f-body);font-size:15px">' + esc(pr.listing_type || "-") + "</span>") +
        tm("상장주선인", '<span style="font-family:var(--f-body);font-size:15px;font-weight:600">' + esc(pr.sponsor || "-") + "</span>") +
        tm("승인 효력 만료(추정)", esc(exp || "-"), "승인 후 약 6개월") + "</div>" +
        '<p class="snote">출처: 한국거래소 KIND 상장예비심사 현황' + (data.kind_as_of ? " (" + esc(data.kind_as_of) + " 기준)" : "") + ". KRX의 사전 허락 없이 외부에 배포하지 마십시오.</p>";
      sbody.scrollTop = 0;
      if (!wasOpen) focusSheet();
      return;
    }
    if (d.status === "price_fixed" && !d.final_price) html += '<p class="notice warn">발행조건확정 신고서는 제출되었으나 확정가를 원문에서 자동으로 읽지 못했습니다. 공시 이력의 접수번호로 원문을 확인해 주십시오.</p>';
    if (d.correction_order) html += '<p class="notice warn">정정명령 또는 정정제출요구가 부과된 이력이 있습니다.</p>';
    var nx = d.status === "withdrawn" ? laterDeal(d) : null, pv = earlierWithdrawn(d);
    if (nx) html += '<p class="notice">이 공모는 철회되었습니다. 이후 ' + esc(nx.first_filing_dt) + "에 다시 신고한 공모가 있습니다" +
      (nx.status === "completed" && nx.listing_dt ? "(" + (nx.listing_dt > asOf() ? "상장 예정 " : "상장 ") + esc(nx.listing_dt) + ")" : "") +
      '. <a href="#/deal/' + encodeURIComponent(nx.deal_id) + '">재신고 공모 보기</a></p>';
    if (pv) html += '<p class="notice">이전 공모(최초 신고 ' + esc(pv.first_filing_dt) + ")를 철회한 뒤 다시 신고한 공모입니다. " +
      '<a href="#/deal/' + encodeURIComponent(pv.deal_id) + '">철회된 공모 보기</a></p>';

    var P = { sum: "", st: "", fin: "", bio: "", dis: "" };
    var p = position(d);
    html += priceStage(d) ? priceSummary(d) : lkSummary(d);
    html += companyBlock(d);
    var amtLabel = srcMethod(d, "offer_amount") === "DOC" ? "공모액 · 확정" : "공모액 · 신고서 기재";
    var shrLabel = srcMethod(d, "shares_offered") === "DOC" ? "공모주식수 · 확정" : "공모주식수 · 신고서 기재";
    var term = function (k, v, sub, cls) { return '<div><span class="k">' + k + '</span><span class="v' + (cls ? " " + cls : "") + '">' + v + "</span>" + (sub ? '<span class="s">' + sub + "</span>" : "") + "</div>"; };
    html += '<div class="terms">' +
      term("확정 공모가", d.final_price ? int(d.final_price) + "<small>원</small>" + (p ? pill(p) : "") : '<span class="dim">' + (d.status === "price_fixed" ? "확인 필요" : "미확정") + "</span>", d.final_price ? capText(d.listed_shares, d.final_price, d.final_price) : "", d.final_price ? "hl" : "") +
      term("희망 밴드", d.offer_price_low ? bandText(d) + "<small>원</small>" : "-", bandCap(d)) +
      term("수요예측 경쟁률", d.inst_demand_ratio != null ? ratio(d.inst_demand_ratio) : '<span class="dim">-</span>', [demandText(d, true), d.inst_demand_count ? int(d.inst_demand_count) + "건 참여" : ""].filter(Boolean).join(" · ")) +
      term("일반청약 경쟁률", d.retail_ratio != null ? ratio(d.retail_ratio) : '<span class="dim">-</span>', retailNote(d)) +
      term("상장일", d.listing_dt ? esc(d.listing_dt) : lstOf(d).dt ? esc(lstOf(d).dt) : '<span class="dim">-</span>',
        d.listing_dt ? (d.listing_dt > asOf() ? "예정" : "") : lstNote(d)) +
      term(amtLabel, d.offer_amount != null ? eok(d.offer_amount) + "<small>억원</small>" : "-") +
      term(shrLabel, d.shares_offered != null ? int(d.shares_offered) + "<small>주</small>" : "-", d.secondary_shares ? "구주 " + int(d.secondary_shares) + "주" : "") +
      term("대표주관", d.lead_underwriters ? focusHi(d.lead_underwriters) : "-", d.co_underwriters ? "공동 " + focusHi(d.co_underwriters) : focusRole(d) === "인수" ? '<b class="focus-t">' + FOCUS_NAME + " 인수단</b>" : "", "txt") +
      "</div>";
    html += d1Block(d);
    P.sum = html; html = "";
    P.st = '<div id="bandviz-slot"></div>' + structBlock(d) + condBlock(d) + amendBlock(d);
    P.fin = finBlock(d) + ownersBlock(d) + lockupBlock(d);
    if (bc) P.bio = bioDetail(bc, true, !!companyBlock(d));

    html += section("일정·기타", '<dl class="kv">' +
      (d.prelim ? "<dt>예심 청구일</dt><dd>" + esc(d.prelim.filed_dt || "-") + "</dd><dt>예심 승인일</dt><dd>" + esc(d.prelim.decided_dt || "-") + (d.prelim.result ? ' <span class="dim">(' + esc(d.prelim.result) + ")</span>" : "") + "</dd>" : "") +
      "<dt>상장 시장</dt><dd>" + esc(boardText(d)) + (d.market_src ? ' <span class="dim">(시장: ' + esc(d.market_src) + ")</span>" : "") + "</dd>" +
      (d.tech_grades ? "<dt>기술평가 등급</dt><dd>" + esc(d.tech_grades) + (d.tech_agencies ? ' <span class="dim">(' + esc(d.tech_agencies) + ")</span>" : "") +
        (d.tech_mode ? '<br><span class="dim">' + esc(modeText(d)) + "</span>" : "") + "</dd>" : "") +
      "<dt>수요예측 기일</dt><dd>" + esc(demandText(d) || "-") + "</dd>" +
      "<dt>청약기일</dt><dd>" + esc(d.subscription_raw || "-") + "</dd>" +
      "<dt>납입기일</dt><dd>" + esc(d.payment_raw || "-") + "</dd>" +
      "<dt>신고서 기재 기준가</dt><dd>" + (d.filed_price != null ? int(d.filed_price) + "원 <span class=\"dim\">(밴드 하단 기준)</span>" : "-") + "</dd>" +
      "<dt>구분 판별 근거</dt><dd>" + esc(d.ipo_basis || "-") + "</dd></dl>", true);
    html += section("공시 이력", table(["접수일", "보고서명", "접수번호"],
      d.filings.map(function (f) {
        return [esc(f.rcept_dt), esc(f.report_nm) + (f.rm ? ' <span class="dim">(' + esc(f.rm) + ")</span>" : ""), dartLink(f.rcept_no)];
      }), [], "filings"), true, d.filings.length);
    html += section("인수인", table(["구분", "인수인", "증권", "수량", "인수대가"],
      d.underwriters.map(function (u) { return [esc(u.actsen), esc(u.actnmn), esc(u.stksen), esc(u.udtcnt), esc(u.udtprc)]; }), [3, 4]), false, d.underwriters.length);
    var realSellers = d.sellers.filter(function (x) { return [x.hdr, x.slstk, x.bfsl_hdstk].some(function (v) { return v && v !== "-"; }); });
    if (realSellers.length) {
      html += section("구주매출 (매출인)", table(["보유자", "관계", "매출 전 보유", "매출 주식수", "매출 후 보유"],
        realSellers.map(function (s) { return [esc(s.hdr), esc(s.rl_cmp), esc(s.bfsl_hdstk), esc(s.slstk), esc(s.atsl_hdstk)]; }), [2, 3, 4]), false, realSellers.length);
    }
    if (d.use_of_proceeds.length) {
      html += section("자금의 사용목적", table(["구분", "금액(원)"], d.use_of_proceeds.map(function (u) { return [esc(u.se), esc(u.amt)]; }), [1]), false, d.use_of_proceeds.length);
    }
    if (d.sources.length) {
      html += section("값의 출처", table(["항목", "값", "근거", "접수번호"],
        d.sources.map(function (s) { return [esc(FIELD[s.field_name] || s.field_name), esc(fieldValue(s.value)), esc(s.section) + " · " + esc(s.evidence), dartLink(s.rcept_no)]; }), [], "src") +
        '<p class="snote">&lsquo;원문&rsquo; 근거는 공시 본문에서 규칙으로 읽은 문구입니다. 중요한 값은 접수번호의 원문과 대조해 주십시오.</p>', false, d.sources.length);
    }
    P.dis = html;
    var tabs = SHEET_TABS.filter(function (t) { return t[0] === "sum" || P[t[0]]; });
    if (nav && /^bio:/.test(nav.sid || "") && !wasOpen && P.bio) sheetTab = "bio";
    if (!tabs.some(function (t) { return t[0] === sheetTab; })) sheetTab = "sum";
    sbody.innerHTML = tabs.map(function (t) { return '<div class="sh-pane" role="tabpanel" id="sp-' + t[0] + '" aria-label="' + t[1] + '">' + P[t[0]] + "</div>"; }).join("");
    sbody.scrollTop = 0;
    var slot = document.getElementById("bandviz-slot");
    if (slot) { var viz = bandViz(d, sbody.clientWidth - 80); slot.outerHTML = viz || ""; }
    sheetTabsDraw(tabs);
    if (!wasOpen && !dockQuiet) focusSheet();
  }
  document.getElementById("s-close").addEventListener("click", function () { closeTo(baseView()); });
  shade.addEventListener("click", function () { closeTo(baseView()); });
  // 휴대폰: 시트 머리(손잡이 부분)를 잡아 아래로 끌면 닫힘. 충분히 내리거나 빠르게 튕기면 닫고, 아니면 제자리로
  (function () {
    var head = sheet.querySelector(".sheet-head"), y0 = null, t0 = 0, dy = 0, pid = null;
    function mobile() { return window.matchMedia("(max-width: 719px)").matches; }
    head.addEventListener("pointerdown", function (e) {
      if (!mobile() || e.button > 0 || e.target.closest("a, button")) return;
      y0 = e.clientY; t0 = Date.now(); dy = 0; pid = e.pointerId;
      sheet.style.transition = "none"; sheet.style.animation = "none";
      try { head.setPointerCapture(pid); } catch (err) { /* 무시 */ }
    });
    head.addEventListener("pointermove", function (e) {
      if (y0 == null || e.pointerId !== pid) return;
      dy = Math.max(0, e.clientY - y0);
      sheet.style.transform = "translateY(" + dy + "px)";
      shade.style.opacity = String(Math.max(0, 1 - dy / 400));
    });
    function end(e) {
      if (y0 == null || (e && e.pointerId !== pid)) return;
      var v = dy / Math.max(1, Date.now() - t0);
      y0 = null;
      sheet.style.transition = "transform .22s cubic-bezier(.2, .9, .3, 1)";
      if (dy > Math.min(140, sheet.offsetHeight * 0.25) || (dy > 30 && v > 0.6)) {
        sheet.style.transform = "translateY(100%)";
        setTimeout(function () {
          closeTo(baseView());
          sheet.style.transition = ""; sheet.style.transform = ""; shade.style.opacity = "";
        }, 200);
      } else {
        sheet.style.transform = "";
        shade.style.opacity = "";
        setTimeout(function () { sheet.style.transition = ""; }, 240);
      }
    }
    head.addEventListener("pointerup", end);
    head.addEventListener("pointercancel", end);
  })();

  // ---------------------------------------------------------------- 통계
  // 통계는 상장일 기준(상장 완료 건만). 상장일을 원문에서 못 읽은 일부 옛 건은 증권발행실적보고서 제출일로 추정합니다.
  function listDate(d) {
    if (d.status !== "completed") return null;
    if (d.listing_dt) return d.listing_dt;
    var no = d.result_rcept_no;
    return no ? no.slice(0, 4) + "-" + no.slice(4, 6) + "-" + no.slice(6, 8) : null;
  }
  function listedDeals() {
    var today = asOf();
    return data.deals.filter(function (d) {
      var ld = listDate(d);
      return ld && ld <= today && candOk(d, "ipo") && (state.spac || !isSpac(d)) && boardOk(d, state.board);
    });
  }
  function splitNames(s) { return (s || "").split(/\s*,\s*/).filter(Boolean); }
  // 순위 집계용: 사명 변경·합병 증권사를 현재 사명으로 묶습니다(목록·상세에는 공시 당시 사명을 그대로 표시).
  var UW_ALIAS = {
    "미래에셋대우": "미래에셋증권", "대우증권": "미래에셋증권",
    "KB투자증권": "KB증권", "현대증권": "KB증권",
    "하나금융투자": "하나증권", "신한금융투자": "신한투자증권", "DB금융투자": "DB증권",
    "이베스트투자증권": "LS증권", "하이투자증권": "iM증권"
  };
  function uwKey(n) { return UW_ALIAS[n] || n; }
  function uwSet(d) {
    return splitNames(d.lead_underwriters).map(uwKey).filter(function (n, i, arr) { return arr.indexOf(n) === i; });
  }
  // 좁은 목록용 증권사 약칭(한투, NH, 미래 …). 상세 화면과 주관사 순위표는 전체 사명을 씁니다.
  var UW_SHORT = { "한국투자증권": "한투", "NH투자증권": "NH", "미래에셋증권": "미래", "미래에셋대우": "미래", "대우증권": "대우",
    "KB투자증권": "KB", "하나금융투자": "하나", "신한금융투자": "신한", "DB금융투자": "DB", "유진투자증권": "유진",
    "현대차투자증권": "현대차", "이베스트투자증권": "이베스트", "골든브릿지투자증권": "골든브릿지", "케이프투자증권": "케이프" };
  function uwShort(n) { return UW_SHORT[n] || n.replace(/(금융투자|투자증권|증권)$/, "") || n; }
  function uwShortStr(s) { return splitNames(s).map(uwShort).join(", "); }
  function median(a) {
    a = a.filter(function (v) { return v != null && !isNaN(v); }).sort(function (x, y) { return x - y; });
    if (!a.length) return null;
    var m = a.length >> 1;
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }
  // "더 보기 / 접기" 버튼(예심 심사 중 카드, 딜별 공모 일정 공용): 묶음(.mgrp)에 open 클래스를 토글
  // 접는 기준(2026-12-20 재실측, 휴대폰 390px): 표 한 줄 25px, 「N개 모두 보기」 줄 32px. 6건(150px)은 5건+버튼(157px)보다 짧아 모두 보이고, 7건부터 앞 5건 + 버튼
  var FOLD_MAX = 6, FOLD_SHOW = 5;   // 6건까지 모두, 7건부터 앞 5건 + 「N개 모두 보기」(2026-12-20 실측)
  function foldN(n) { return n > FOLD_MAX ? FOLD_SHOW : n; }
  // 접힌 목록 버튼(2026-12-20, 신약 딜북 통계 카드 방식): 「N개 모두 보기」 / 「접기」 글자 한 줄
  function moreBtnHtml(tag, n) {
    return "<" + tag + ' class="more"><button type="button" class="rvm" aria-expanded="false"><span class="o">' + (n ? n + "개 모두 보기" : "모두 보기") + '</span><span class="c">접기</span></button></' + tag + ">";
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest(".rvm");
    if (!b) return;
    var g = b.closest(".mgrp"), open = !g.classList.contains("open");
    g.classList.toggle("open", open); b.setAttribute("aria-expanded", open ? "true" : "false");
    if (!open) { var card = b.closest(".rvgrp, .dgrp") || g; if (card.getBoundingClientRect().top < 0) card.scrollIntoView({ block: "start" }); }
  });
  // 막대 위 값 표시 배치: 큰 값부터 놓고, 이미 놓인 표시나 다른 막대와 겹치는 표시는 생략(최댓값은 항상 표시)
  function placeLabels(c, bw, maxI) {
    var bars = c.map(function (o) { return { l: o.bx, r: o.bx + bw, t: o.top }; });
    // 한 차트 안에서는 표기를 통일: 모두 단위까지 넣을 수 있으면 "6.8조", 하나라도 겹치면 전부 단위 없는 작은 글씨("6.8")
    var run = function (key, fs, cls, force) {
      var out = {}, boxes = [], clash = 0;
      c.slice().sort(function (a, b) { return b.v - a.v; }).forEach(function (o) {
        if (!(o.v > 0)) return;
        var w = lblW(o[key], fs), bx = { l: o.cx - w / 2 - 1, r: o.cx + w / 2 + 1, t: o.top - 6 - fs, b: o.top - 3 };
        var hit = boxes.some(function (q) { return bx.l < q.r && q.l < bx.r && bx.t < q.b && q.t < bx.b; }) ||
          bars.some(function (q, k) { return k !== o.i && bx.l < q.r && q.l < bx.r && bx.b > q.t; });
        if (hit) { clash++; if (!(force && o.i === maxI)) return; }
        boxes.push(bx);
        out[o.i] = '<text class="vlabel' + cls + '" x="' + o.cx + '" y="' + (o.top - 6) + '" text-anchor="middle">' + o[key] + "</text>";
      });
      return { out: out, clash: clash };
    };
    var full = run("full", 11, "", false);
    return full.clash ? run("short", 10, " sm", true).out : full.out;
  }
  // 차트 값 표시의 대략적 폭(px): 고정폭 숫자는 글자 크기의 약 0.6배, 한글은 1배
  function lblW(t, fs) { var w = 0; for (var k = 0; k < t.length; k++) w += /[\u3131-\uD79D]/.test(t[k]) ? fs : fs * 0.6; return w; }
  function jo(eokVal) {   // 억원 → "1.2조" / "8,500억"
    return eokVal >= 10000 ? (Math.round(eokVal / 1000) / 10).toLocaleString("ko-KR") + "조" : int(Math.round(eokVal)) + "억";
  }

  // 기간·단위
  var STAT_SERIES = [
    { key: "KOSPI", label: "유가증권", css: "var(--mk-ks)" },
    { key: "KOSDAQ", label: "코스닥 일반", css: "var(--mk-kq)" },
    { key: "KOSDAQ_TECH", label: "코스닥 기술특례", css: "var(--mk-tech)" },
    { key: "SPAC", label: "스팩", css: "var(--mk-spac)" }
  ];
  function seriesOf(d) {
    if (isSpac(d)) return "SPAC";
    if (d.board === "KOSPI") return "KOSPI";
    if (d.board === "KOSDAQ_TECH") return "KOSDAQ_TECH";
    return "KOSDAQ";   // 시장 판정이 없는 옛 건은 코스닥 일반으로 둡니다(대부분 코스닥).
  }
  function periodRange(ys) {
    var last = +ys[0], first = +ys[ys.length - 1], p = state.sPeriod;
    if (p === "10y") return [Math.max(first, last - 9), last];
    if (p === "5y") return [Math.max(first, last - 4), last];
    if (p === "3y") return [Math.max(first, last - 2), last];
    if (/^\d{4}$/.test(p)) return [+p, +p];
    return [first, last];
  }
  // ---- 통계 기간 창: 기간 선택 또는 핀치·드래그로 정한 [시작 월, 끝 월]
  function mIdx(k) { return +k.slice(0, 4) * 12 + (+k.slice(5, 7) - 1); }
  function mKey(i) { var y = Math.floor(i / 12), m = i % 12 + 1; return y + "-" + (m < 10 ? "0" : "") + m; }
  var statNow = null;   // 직전 렌더의 창·경계(제스처 계산용)
  function statBounds() {
    var ds = data.deals.map(listDate).filter(function (x) { return x && x <= asOf(); }).sort();
    return [mIdx(ds[0].slice(0, 7)), mIdx(asOf().slice(0, 7))];
  }
  function statWindow(ys, b) {
    var w = state.sWin;
    if (w && w.from && w.to) return [Math.max(b[0], mIdx(w.from)), Math.min(b[1], mIdx(w.to))];
    var rg = periodRange(ys);
    return [Math.max(b[0], rg[0] * 12), Math.min(b[1], rg[1] * 12 + 11)];
  }
  function pickUnit(span) { return span > 72 ? "year" : span > 24 ? "quarter" : "month"; }
  function snapWin(f, t, unit) {
    if (unit === "year") return [f - (f % 12), t + (11 - (t % 12))];
    if (unit === "quarter") return [f - (f % 3), t + (2 - (t % 3))];
    return [f, t];
  }
  function winText(f, t) {
    var a = mKey(f), b = mKey(t);
    var lastM = statNow ? statNow.b1 : -1;
    if (f % 12 === 0 && (t % 12 === 11 || t === lastM)) return a.slice(0, 4) === b.slice(0, 4) ? a.slice(0, 4) + "년" : a.slice(0, 4) + "~" + b.slice(0, 4) + "년";
    return a.replace("-", ".") + "~" + b.replace("-", ".");
  }
  function unitKey(dt, unit) {
    if (unit === "year") return dt.slice(0, 4);
    if (unit === "quarter") return dt.slice(0, 4) + "Q" + (Math.floor((+dt.slice(5, 7) - 1) / 3) + 1);
    return dt.slice(0, 7);
  }
  function unitKeys(y0, y1, unit, lastDt) {
    var out = [];
    for (var y = y0; y <= y1; y++) {
      if (unit === "year") out.push(String(y));
      else if (unit === "quarter") for (var q = 1; q <= 4; q++) out.push(y + "Q" + q);
      else for (var m = 1; m <= 12; m++) out.push(y + "-" + (m < 10 ? "0" : "") + m);
    }
    var lastKey = unitKey(lastDt, unit);   // 아직 오지 않은 분기·월은 그리지 않습니다
    return out.filter(function (k) { return k <= lastKey; });
  }
  function unitLabel(k, unit, many) {
    if (unit === "year") return many ? "'" + k.slice(2) : k;
    if (unit === "quarter") return k.slice(2, 4) + "Q" + k.slice(5);
    return k.slice(2, 4) + "." + k.slice(5);
  }
  function unitTitle(k, unit) {
    if (unit === "year") return k + "년";
    if (unit === "quarter") return k.slice(0, 4) + "년 " + k.slice(5) + "분기";
    return k.slice(0, 4) + "년 " + +k.slice(5) + "월";
  }
  function niceMax(v) {
    if (v <= 0) return 4;
    var p = Math.pow(10, Math.floor(Math.log10(v))), n = v / p;
    var f = n <= 1 ? 1 : n <= 2 ? 2 : n <= 4 ? 4 : n <= 5 ? 5 : n <= 8 ? 8 : 10;
    return f * p;
  }
  function niceCountMax(v) {
    var step = Math.max(1, Math.ceil(v / 4));
    var nice = [1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 25, 30, 40, 50, 75, 100, 150, 200, 250].filter(function (n) { return n >= step; })[0] || step;
    return nice * 4;
  }
  function barPath(x, y, w, h, r) {
    r = Math.min(r, w / 2, h);
    return "M" + x + "," + (y + h) + "V" + (y + r) + "Q" + x + "," + y + " " + (x + r) + "," + y +
      "H" + (x + w - r) + "Q" + (x + w) + "," + y + " " + (x + w) + "," + (y + r) + "V" + (y + h) + "Z";
  }
  // 축·격자·가로 눈금(겹치지 않게 건너뛰기)
  function frame(W, H, L, R, T, B, top, labels, fmtY, ticks) {
    var ih = H - T - B, svg = "", n = ticks || 4;
    for (var g = 0; g <= n; g++) {
      var gy = T + ih - (ih * g) / n;
      svg += '<line class="' + (g === 0 ? "axis" : "grid") + '" x1="' + L + '" x2="' + (W - R) + '" y1="' + gy + '" y2="' + gy + '"/>' +
        '<text x="' + (L - 6) + '" y="' + (gy + 4) + '" text-anchor="end">' + fmtY((top * g) / n) + "</text>";
    }
    var band = (W - L - R) / labels.length, widest = Math.max.apply(null, labels.map(function (s) { return s.length; }));
    var step = Math.max(1, Math.ceil((widest * 7 + 10) / band)), last = labels.length - 1;
    labels.forEach(function (s, i) {
      if (i % step === 0 || (i === last && last % step >= Math.ceil(step / 2) + (step === 1 ? 0 : 1))) {
        svg += '<text x="' + (L + band * i + band / 2) + '" y="' + (H - 10) + '" text-anchor="middle">' + s + "</text>";
      }
    });
    return svg;
  }
  // 가로 막대(2026-12-18: 통계의 막대 전용 그래프는 가로형. 선과 섞인 그래프는 세로 유지)
  // o: { W, labels, rows: [{ segs: [{ v, css | cls }], tip, aria, lbl }], top, fmt, aria }
  function barPathH(x, y, w, h, r) {
    r = Math.min(r, h / 2, w);
    return "M" + x + "," + y + "H" + (x + w - r) + "Q" + (x + w) + "," + y + " " + (x + w) + "," + (y + r) + "V" + (y + h - r) +
      "Q" + (x + w) + "," + (y + h) + " " + (x + w - r) + "," + (y + h) + "H" + x + "Z";
  }
  function hbarSvg(o) {
    var n = o.rows.length, W = o.W, ticks = o.ticks || 4;
    var rh = n <= 8 ? 30 : n <= 16 ? 24 : n <= 40 ? 17 : n <= 80 ? 13 : 9, bt = Math.max(5, Math.min(18, Math.round(rh * 0.64)));
    var step = Math.max(1, Math.ceil(13 / rh)), last = n - 1;
    var L = Math.max(34, Math.ceil(Math.max.apply(null, o.labels.map(function (s) { return lblW(String(s), 11); }).concat([0]))) + 14);
    var R = Math.max(12, Math.ceil(Math.max.apply(null, o.rows.map(function (r) { return r.lbl ? lblW(String(r.lbl), 11) : 0; }).concat([0]))) + 12);
    var T = 6, B = 24, ih = n * rh, H = T + ih + B, iw = W - L - R;
    var svg = '<svg class="hb" data-w="' + W + '" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(o.aria) + '">';
    for (var g = 0; g <= ticks; g++) {
      var gx = L + (iw * g) / ticks;
      svg += '<line class="' + (g === 0 ? "axis" : "grid") + '" x1="' + gx + '" x2="' + gx + '" y1="' + T + '" y2="' + (T + ih) + '"/>' +
        '<text x="' + gx + '" y="' + (H - 8) + '" text-anchor="' + (g === 0 ? "start" : g === ticks ? "end" : "middle") + '">' + o.fmt((o.top * g) / ticks) + "</text>";
    }
    o.rows.forEach(function (r, i) {
      var y = T + rh * i, by = y + (rh - bt) / 2, acc = 0, segs = "", shown = r.segs.filter(function (s) { return s.v > 0; });
      shown.forEach(function (s, j) {
        var w = (s.v / o.top) * iw, gap = j > 0 ? 2 : 0, x = L + acc + gap, sw = Math.max(0, w - gap), at = s.css ? ' fill="' + s.css + '"' : "", cl = s.cls || "seg-r";
        segs += j === shown.length - 1 ? '<path class="' + cl + '"' + at + ' d="' + barPathH(x, by, Math.max(1, sw), bt, Math.min(4, bt / 2)) + '"/>'
          : '<rect class="' + cl + '"' + at + ' x="' + x + '" y="' + by + '" width="' + sw + '" height="' + bt + '"/>';
        acc += w;
      });
      svg += '<g class="col" data-tip="' + esc(r.tip) + '"><rect class="hit" tabindex="0" x="0" y="' + y + '" width="' + W + '" height="' + rh + '" aria-label="' + esc(r.aria) + '"/>' + segs +
        (i % step === 0 || i === last ? '<text x="' + (L - 8) + '" y="' + (y + rh / 2 + 4) + '" text-anchor="end">' + o.labels[i] + "</text>" : "") +
        (r.lbl && rh >= 13 ? '<text class="vlabel' + (rh < 17 ? " sm" : "") + '" x="' + (L + acc + 5) + '" y="' + (y + rh / 2 + 4) + '">' + r.lbl + "</text>" : "") + "</g>";
    });
    return svg + "</svg>";
  }
  function colHit(x, T, w, ih, tipHtml, aria, extra) {
    return '<g class="col"' + (extra || "") + ' data-tip="' + esc(tipHtml) + '"><rect class="hit" tabindex="0" x="' + x + '" y="' + T + '" width="' + w + '" height="' + ih + '" aria-label="' + esc(aria) + '"/>';
  }
  function tipRow(color, label, value) {
    return '<div class="row"><span>' + (color ? '<i style="background:' + color + '"></i>' : "") + label + "</span><span>" + value + "</span></div>";
  }
  function segBtns(attr, opts, cur) {
    var i = Math.max(0, opts.map(function (o) { return o[0]; }).indexOf(cur));
    return '<div class="seg" role="group" style="--n:' + opts.length + ";--i:" + i + '">' + opts.map(function (o) {
      return '<button type="button" ' + attr + '="' + o[0] + '" aria-pressed="' + (o[0] === cur) + '">' + o[1] + "</button>";
    }).join("") + "</div>";
  }

  function quant(a, q) {
    a = a.filter(function (v) { return v != null; }).sort(function (x, y) { return x - y; });
    if (!a.length) return null;
    var p = (a.length - 1) * q, i = Math.floor(p);
    return a[i] + (a[Math.min(i + 1, a.length - 1)] - a[i]) * (p - i);
  }
  var FSEG = [["all", "전체"], ["KOSDAQ", "코스닥 일반"], ["KOSDAQ_TECH", "기술특례"]];
  var FBUCK = [[0, 25, "25% 미만"], [25, 30, "25~30%"], [30, 35, "30~35%"], [35, 40, "35~40%"], [40, 101, "40% 이상"]];
  // ---- 상장일 유통물량 통계(스팩 제외, 상장 완료 건): 연도별 유통가능 비율, 유통 구간별 경쟁률
  function floatPanel(deals, periodText, W, halfW, H) {
    var f0 = function (d) { return d.lockup && d.lockup.float0 ? d.lockup.float0.pct : null; };
    var ds = deals.filter(function (d) { return !isSpac(d) && f0(d) != null; });
    var seg = state.fSeg || "all", key = state.fKey === "retail_ratio" ? "retail_ratio" : "inst_demand_ratio", keyLabel = key === "retail_ratio" ? "일반청약" : "수요예측";
    var inSeg = function (d) { return seg === "all" || seriesOf(d) === seg; };
    var years = Array.from(new Set(ds.map(function (d) { return listDate(d).slice(0, 4); }))).sort();
    var byY = {}; ds.forEach(function (d) { var y = listDate(d).slice(0, 4); (byY[y] = byY[y] || []).push(d); });
    var boards = [["KOSPI", "유가", "var(--mk-ks)"], ["KOSDAQ", "코스닥 일반", "var(--mk-kq)"], ["KOSDAQ_TECH", "기술특례", "var(--mk-tech)"]];
    if (state.board) boards = boards.filter(function (b) { return b[0] === state.board; });
    var medOf = function (xs, b) { return median(xs.filter(function (d) { return !b || seriesOf(d) === b; }).map(f0)); };
    var all = ds.filter(inSeg);
    var ctrl = '<div class="fctl">' + segBtns("data-fs", FSEG, seg) + segBtns("data-fk", [["inst_demand_ratio", "수요예측"], ["retail_ratio", "일반청약"]], key) + "</div>";
    var hd = '<header><div><h2>상장일 유통물량</h2>' + "</div>" + ctrl + "</header>";
    var open = '<section class="panel fpanel sg g-ac wide" id="st-float">';
    if (!ds.length) return open + hd + '<div class="pbody"><div class="empty">유통물량을 읽은 상장 건이 없습니다.</div></div></section>';
    var kpi = '<div class="cmp f4">' +
      '<div><span class="k">상장일 유통가능 중앙값</span><span class="v">' + pct1(median(all.map(f0))) + '</span><span class="s">' + all.length + "건, 가운데 50% " + pct1(quant(all.map(f0), .25)) + "~" + pct1(quant(all.map(f0), .75)) + "</span></div></div>";
    var bk = FBUCK.map(function (b) {
      var xs = all.filter(function (d) { var x = f0(d); return x >= b[0] && x < b[1] && d[key] > 0; });
      return { label: b[2], n: xs.length, med: median(xs.map(function (d) { return d[key]; })) };
    });
    var bmax = Math.max.apply(null, bk.map(function (b) { return b.med || 0; }).concat([1]));
    var bucketTbl = '<table class="mini fbk"><thead><tr><th>상장일 유통가능</th><th class="num">건수</th><th class="num">' + keyLabel + ' 경쟁률 중앙값</th><th class="bar-cell"><span class="sr">막대</span></th></tr></thead><tbody>' +
      bk.map(function (b) { return "<tr><td>" + b.label + '</td><td class="num">' + b.n + '</td><td class="num">' + (b.med != null && b.n >= 3 ? ratio(b.med, 0) : "-") + '</td><td class="bar-cell"><div class="hbar" style="width:' + (b.n >= 3 && b.med ? b.med / bmax * 100 : 0).toFixed(1) + '%"></div></td></tr>'; }).join("") + "</tbody></table>";
    var yearTbl = '<table class="mini fyr"><thead><tr><th>연도</th><th class="num">건수</th><th class="num">유통가능 중앙값</th>' +
      boards.map(function (b) { return '<th class="num">' + b[1] + "</th>"; }).join("") + '<th class="num">가운데 50%</th></tr></thead><tbody>' +
      years.slice().reverse().map(function (y) {
        var xs = byY[y], sx = xs.filter(inSeg);
        return "<tr><td>" + y + '</td><td class="num">' + sx.length + '</td><td class="num"><b>' + pct1(median(sx.map(f0))) + "</b></td>" +
          boards.map(function (b) { var m = medOf(xs, b[0]); return '<td class="num">' + (m != null ? pct1(m) : "-") + "</td>"; }).join("") +
          '<td class="num">' + pct1(quant(sx.map(f0), .25)) + "~" + pct1(quant(sx.map(f0), .75)) + "</td></tr>";
      }).join("") + "</tbody></table>";
    var Lp = 44, Rp = 10, Tp = 20, Bp = 28;
    var lineChart = function (w, h) {
      var ih = h - Tp - Bp, band = (w - Lp - Rp) / years.length, top = Math.max(60, Math.ceil(Math.max.apply(null, years.map(function (y) { return Math.max(medOf(byY[y]) || 0, quant(byY[y].filter(inSeg).map(f0), .75) || 0, Math.max.apply(null, boards.map(function (b) { return medOf(byY[y], b[0]) || 0; }))); })) / 20) * 20);
      var svg = '<svg data-w="' + w + '" viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="연도별 상장일 유통가능 비율 중앙값">' + frame(w, h, Lp, Rp, Tp, Bp, top, years.map(function (y) { return years.length > 8 ? "'" + y.slice(2) : y; }), function (x) { return Math.round(x) + "%"; });
      var px = function (i) { return Lp + band * i + band / 2; }, py = function (x) { return Tp + ih - Math.min(x, top) / top * ih; };
      var q1 = years.map(function (y) { return quant(byY[y].filter(inSeg).map(f0), .25); }), q3 = years.map(function (y) { return quant(byY[y].filter(inSeg).map(f0), .75); });
      var runs = [], cur = [];
      years.forEach(function (y, i) { if (q1[i] != null && byY[y].filter(inSeg).length >= 3) cur.push(i); else if (cur.length) { runs.push(cur); cur = []; } });
      if (cur.length) runs.push(cur);
      runs.forEach(function (r) {
        if (r.length < 2) return;
        svg += '<path class="iqr" d="M' + r.map(function (i) { return px(i) + "," + py(q3[i]); }).join("L") + "L" + r.slice().reverse().map(function (i) { return px(i) + "," + py(q1[i]); }).join("L") + 'Z"/>';
      });
      boards.forEach(function (b) {
        var d = "", pen = false;
        years.forEach(function (y, i) { var m = medOf(byY[y], b[0]); if (m == null) { pen = false; return; } d += (pen ? "L" : "M") + px(i).toFixed(1) + "," + py(m).toFixed(1); pen = true; });
        svg += '<path class="ln" style="stroke:' + b[2] + '" d="' + d + '"/>';
      });
      years.forEach(function (y, i) {
        var tip = "<b>" + y + "년 상장일 유통가능 중앙값</b>" + boards.map(function (b) { var m = medOf(byY[y], b[0]); return tipRow(b[2], b[1], m != null ? pct1(m) : "-"); }).join("") + tipRow("", "가운데 50%", pct1(q1[i]) + "~" + pct1(q3[i]));
        svg += colHit(Lp + band * i, Tp, band, ih, tip, y + "년") + boards.map(function (b) { var m = medOf(byY[y], b[0]); return m == null ? "" : '<circle class="dot" style="fill:' + b[2] + '" cx="' + px(i) + '" cy="' + py(m) + '" r="3.5"/>'; }).join("") + "</g>";
      });
      return svg + "</svg>";
    };
    var legendB = '<div class="legend">' + boards.map(function (b) { return '<span><i class="ln-key" style="background:' + b[2] + '"></i>' + b[1] + "</span>"; }).join("") + '<span><i class="iqr-key"></i>가운데 50%(' + FSEG.filter(function (f) { return f[0] === seg; })[0][1] + ")</span></div>";
    var body = kpi + '<div class="fgrid"><div><h3 class="minih">연도별 유통가능 비율 중앙값</h3>' + legendB + '<div class="chart">' + lineChart(halfW, H - 30) + '</div></div>' +
      '<div><h3 class="minih">유통 구간별 ' + keyLabel + " 경쟁률</h3>" + bucketTbl + "</div></div>" +
      '<details class="tv"><summary>연도별 표로 보기</summary><div class="scroll">' + yearTbl + "</div></details>";
    return open + hd + '<div class="pbody">' + body + "</div></section>";
  }

  // ================================================================ 통계 공통
  // 표본 기준(공통): 5건 미만은 비우고, 5~9건은 흐리게(표본 n건) 표시합니다
  var MIN_N = 5, OK_N = 10, BIO_SECTOR = "바이오·제약";
  function lowN(n, html) { return n < MIN_N ? "-" : n < OK_N ? '<span class="lown" title="표본 ' + n + '건">' + html + "</span>" : html; }
  var STAT_TABS = [["kp", "핵심 지표"], ["ov", "시장 추이"], ["px", "수요·가격"], ["af", "상장 후 성과"], ["ac", "공모 구조"], ["sc", "심사·정정"], ["tc", "기술특례"], ["uw", "주관사"]];
  // 검색창 '통계로 이동' 항목: [이름, 탭, 패널 id, 찾는 말]
  var STAT_ITEMS = [
    ["핵심 지표", "", "st-score", "요약 올해 작년 동기 비교"],
    ["상장 추이", "ov", "st-trend", "건수 공모액 시장 연도별 분기별 월별"],
    ["업종별 현황", "ov", "st-sector", "업종 섹터 산업"],
    ["수요예측 결과 추이", "px", "st-demand", "수요예측 일반청약 경쟁률 밴드 상단 하단 초과 미달 확정가 확약 락업 의무보유"],
    ["공모가 산정 근거", "px", "st-val", "할인율 PER EV/EBITDA PSR 배수 밸류에이션 산정 근거 공모가 기준 연도 연할인율 비교기업 시가총액"],
    ["상장 후 성과", "af", "st-after", "시초가 종가 수익률 하회 상장일 주가 따상 2배"],
    ["구간별 상장일 성과", "af", "st-bucket", "경쟁률 구간 확약 구간 공모액 구간 유통물량 구주매출 수익률"],
    ["상장일 유통물량", "ac", "st-float", "유통 유통가능 물량 오버행"],
    ["수수료율 비교", "ac", "st-feedist", "수수료 실효요율 인수수수료 트랙 기술특례 업종 주관사 공모규모"],
    ["공모구조 조건 비율", "ac", "st-cond", "환매청구권 신주인수권 의무취득 조건부취득 공동목적보유확약 구주매출"],
    ["심사와 공모 일정", "sc", "st-sched", "예심 심사기간 승인율 기재정정 철회 소요일 신고서"],
    ["정정 영역과 항목", "sc", "st-amend", "정정 기재정정 영역 항목"],
    ["기술특례 분석", "tc", "st-tech", "기술특례 기술평가 등급 성장성 추천 트랙"],
    ["주관사별 실적과 조건", "uw", "st-uw", "주관사 순위 수수료 실효요율 예심 실적 승인율 리그테이블 하우스 바이오"]
  ];
  var GRADES = ["AAA", "AA", "A", "BBB", "BB", "B"];
  var SF_LABEL = { uw: "주관", sec: "업종", gr: "기술평가" };
  function sfList() { return Array.isArray(state.sF) ? state.sF : []; }
  // 표본 조건: 종류가 다르면 모두 만족(AND), 같은 종류끼리는 하나라도 만족(OR)
  function sfBy() { var by = {}; sfList().forEach(function (x) { (by[x.k] = by[x.k] || []).push(x.v); }); return by; }
  function sampleOk(d) {
    var by = sfBy();
    if (by.uw && !uwSet(d).some(function (n) { return by.uw.indexOf(n) >= 0; })) return false;
    if (by.sec && by.sec.indexOf(d.sector) < 0) return false;
    if (by.gr && !(d.tech_grades && splitNames(d.tech_grades).some(function (g) { return by.gr.indexOf(g) >= 0; }))) return false;
    return true;
  }
  // 예심 현황(KIND)은 업종, 등급을 모르므로 주관사 조건만 적용
  function rvSampleOk(r) {
    var u = sfBy().uw;
    return !u || splitNames(r.s).map(uwKey).some(function (n) { return u.indexOf(n) >= 0; });
  }
  function sfOnlyUw() { return sfList().every(function (x) { return x.k === "uw"; }); }
  function sfChips() {
    var f = sfList();
    if (!f.length) return '<div class="sfchips" hidden></div>';
    return '<div class="sfchips" role="group" aria-label="표본 조건"><span class="sfl">표본</span>' + f.map(function (x, i) {
      return '<button type="button" class="sfc" data-sfx="' + i + '" aria-label="' + esc(SF_LABEL[x.k] + " " + x.v) + ' 조건 빼기"><small>' + SF_LABEL[x.k] + "</small>" + esc(x.v) + '<span aria-hidden="true">×</span></button>';
    }).join("") + (f.length > 1 ? '<button type="button" class="linkbtn" id="sf-clear">모두 지우기</button>' : "") + "</div>";
  }
  function sfAdd(k, v) {
    var f = sfList().slice();
    if (!f.some(function (x) { return x.k === k && x.v === v; })) f.push({ k: k, v: v });
    state.sF = f; persist();
  }
  function statSearchHits(q) {
    q = q.trim();
    if (!q) return null;
    var lq = q.toLowerCase(), uw = {}, sec = {};
    data.deals.forEach(function (d) {
      if (!listDate(d) || isSpac(d)) return;
      uwSet(d).forEach(function (n) { uw[n] = (uw[n] || 0) + 1; });
      if (d.sector) sec[d.sector] = (sec[d.sector] || 0) + 1;
    });
    var on = function (k, v) { return sfList().some(function (x) { return x.k === k && x.v === v; }); };
    var hit = function (s) { return findMatch(s, lq) !== -1; };
    var add = [];
    Object.keys(uw).filter(function (n) { return !on("uw", n) && (hit(n) || hit(uwShort(n))); }).sort(function (a, b) { return uw[b] - uw[a]; }).slice(0, 5)
      .forEach(function (n) { add.push({ k: "uw", v: n, t: "대표주관 " + uw[n] + "건" }); });
    Object.keys(sec).filter(function (s) { return !on("sec", s) && hit(s); }).sort(function (a, b) { return sec[b] - sec[a]; }).slice(0, 4)
      .forEach(function (s) { add.push({ k: "sec", v: s, t: sec[s] + "건" }); });
    var g = q.toUpperCase().replace(/등급$/, "").trim();
    if (GRADES.indexOf(g) >= 0 && !on("gr", g)) add.push({ k: "gr", v: g, t: "평가 등급에 " + g + " 포함" });
    Object.keys(BOARD_SHORT).forEach(function (b) {
      if (state.board !== b && (hit(BOARD_SHORT[b]) || hit(BOARDS[b]) || (b === "KOSPI" && hit("유가")))) add.push({ k: "mk", v: b, t: "시장 조건(위 시장 선택과 같음)" });
    });
    var go = STAT_ITEMS.filter(function (it) { return hit(it[0]) || it[3].split(" ").some(function (w) { return w.toLowerCase().indexOf(lq) === 0 || hit(w); }); }).slice(0, 5);
    return { add: add, go: go };
  }
  function statSearchDraw(qi, dd) {
    var r = statSearchHits(qi.value);
    if (!r) { dd.hidden = true; qi.setAttribute("aria-expanded", "false"); return; }
    var lbl = function (x) { return x.k === "mk" ? BOARDS[x.v] : x.v; };
    dd.innerHTML = (r.add.length ? '<div class="gdh">표본 좁히기</div>' + r.add.map(function (x) {
      return '<button type="button" class="gri sfi" data-k="' + x.k + '" data-v="' + esc(x.v) + '"><span class="ktag">' + (x.k === "mk" ? "시장" : SF_LABEL[x.k]) + '</span><span class="nm">' + esc(lbl(x)) + '</span><span class="gst">' + esc(x.t) + "</span></button>";
    }).join("") : "") +
      (r.go.length ? '<div class="gdh">통계로 이동</div>' + r.go.map(function (it) {
        var tab = STAT_TABS.filter(function (t) { return t[0] === it[1]; })[0];
        return '<button type="button" class="gri sgo" data-tab="' + it[1] + '" data-id="' + it[2] + '"><span class="ktag go">이동</span><span class="nm">' + esc(it[0]) + '</span><span class="gst">' + (tab ? esc(tab[1]) : "맨 위") + "</span></button>";
      }).join("") : "") +
      (!r.add.length && !r.go.length ? '<div class="gdh">"' + esc(qi.value.trim()) + '"에 맞는 주관사·업종·등급·통계가 없습니다.</div>' : "");
    dd.hidden = false; qi.setAttribute("aria-expanded", "true");
  }
  function statGo(tab, id) { goCard(id); }

  // 하위 탭을 바꾼 뒤: 이미 탭 아래로 내려와 있으면 새 탭의 첫 카드가 보이게 올림.
  // 휴대폰은 하위 탭 막대가 화면 아래에 떠 있으므로 막대 대신 바로 뒤의 첫 카드를 기준으로 합니다.
  function stabsJump(page, gap) {
    if (!page) return;
    var w = page.querySelector(".stabs-w"); if (!w) return;
    var a = w, row = w.closest(".stabs-row") || w;
    if (getComputedStyle(row).position === "fixed") {
      for (a = row.nextElementSibling; a && !a.offsetParent; a = a.nextElementSibling) { /* 보이는 첫 카드 */ }
      if (!a) return;
      gap = 12;
    }
    var top = a.getBoundingClientRect().top;
    if (top < 0) window.scrollTo(0, top + window.scrollY - gap);
  }
  function setStatTab(t) {
    if (statPartial) { state.sTab = t; statFill(); }
    var c = app.querySelector(".stat-page");
    if (!c) return;
    state.sTab = t; c.dataset.st = t; persist();
    plabelSet(c, (STAT_TABS.filter(function (x) { return x[0] === t; })[0] || ["", ""])[1], t === "kp");
    c.querySelectorAll(".stabs button[data-st]").forEach(function (x) {
      var on = x.dataset.st === t;
      x.setAttribute("aria-selected", on ? "true" : "false");
      if (on && x.scrollIntoView && window.innerWidth <= 719) x.scrollIntoView({ block: "nearest", inline: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    });
    slideInd(c.querySelector(".stabs"), false);
  }
  function d1Ret(d, k) { return d[k] && d.final_price ? (d[k] / d.final_price - 1) * 100 : null; }
  function isNum(v) { return v != null && !isNaN(v); }
  function shareOf(xs, f) { return xs.length ? xs.filter(f).length / xs.length * 100 : null; }
  function upRate(ds) {
    var pd = ds.filter(function (d) { return position(d); });
    return pd.length ? pd.filter(function (d) { var p = position(d); return p === "상단" || p === "초과"; }).length / pd.length * 100 : null;
  }
  function commitOf(d) { return d.lockup && d.lockup.commit ? d.lockup.commit.ratio : null; }
  function sgnPct(v, dg) { return v == null ? "-" : (v > 0 ? "+" : "") + v.toFixed(dg == null ? 1 : dg) + "%"; }
  function pct0(v) { return v == null ? "-" : Math.round(v) + "%"; }
  function avgOf(xs) { xs = xs.filter(isNum); return xs.length ? xs.reduce(function (a, b) { return a + b; }, 0) / xs.length : null; }
  function f1(v, u) { return v == null ? "-" : v.toLocaleString("ko-KR", { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + (u || ""); }
  function discTxt(v) { return v == null ? "-" : v < 0 ? "할증 " + f1(-v, "%") : f1(v, "%"); }
  function decidedReviews() { return (data.reviews || []).filter(function (r) { return rvIpo(r) && rvKind(r) !== "pending" && rvKind(r) !== "other" && r.f && r.d && rvSampleOk(r); }); }
  function withdrawnDeals() {
    return data.deals.filter(function (d) { return d.status === "withdrawn" && d.is_ipo_candidate === 1 && d.withdrawn_dt && !isSpac(d) && boardOk(d, state.board) && sampleOk(d); });
  }

  // ---- 핵심 지표: 기준 기간과 1년 전 같은 기간 비교
  function scoreRanges() {
    var today = asOf(), y = today.slice(0, 4), p = state.sPeriod;
    var Y = !state.sWin && /^\d{4}$/.test(p) && p <= y ? p : y, cur = Y === y;
    var to = cur ? today : Y + "-12-31", py = String(+Y - 1);
    return { a: [Y + "-01-01", to], b: [py + "-01-01", py + to.slice(4)], cur: cur, Y: Y, PY: py, to: to };
  }
  function scoreMetrics(rg) {
    var inR = function (dt) { return dt && dt >= rg[0] && dt <= rg[1]; };
    var ds = listedDeals().filter(function (d) { return sampleOk(d) && inR(listDate(d)); });
    var ns = ds.filter(function (d) { return !isSpac(d); });
    var cl = ns.map(function (d) { return d1Ret(d, "d1_close"); }).filter(isNum);
    var kq = ns.filter(function (d) { return d.board === "KOSDAQ" || d.board === "KOSDAQ_TECH"; });
    var rva = decidedReviews().filter(function (r) { return inR(r.f); }), rv = rva.filter(function (r) { return rvKind(r) === "approved"; });
    var am = ns.filter(function (d) { return d.amendment_count != null; });
    return {
      n: ds.length, amt: ds.reduce(function (a, d) { return a + (d.offer_amount || 0); }, 0) / 1e8,
      amtMed: median(ns.map(function (d) { return d.offer_amount ? d.offer_amount / 1e8 : null; })),
      inst: median(ns.map(function (d) { return d.inst_demand_ratio; })), ret: median(ns.map(function (d) { return d.retail_ratio; })),
      up: upRate(ns), commit: median(ns.map(commitOf)),
      open: median(ns.map(function (d) { return d1Ret(d, "d1_open"); })), close: median(cl), below: shareOf(cl, function (v) { return v < 0; }),
      rvd: median(rv.map(function (r) { return daysBetween(r.f, r.d); })), rvok: rva.length >= MIN_N ? rv.length / rva.length * 100 : null,
      f2l: median(ns.map(function (d) { return d.first_filing_dt && listDate(d) ? daysBetween(d.first_filing_dt, listDate(d)) : null; })),
      amend2: shareOf(am, function (d) { return d.amendment_count >= 2; }),
      wd: withdrawnDeals().filter(function (d) { return inR(d.withdrawn_dt); }).length,
      techsh: shareOf(kq, function (d) { return d.board === "KOSDAQ_TECH"; })
    };
  }
  function scorePanel() {
    var rg = scoreRanges(), a = scoreMetrics(rg.a), b = scoreMetrics(rg.b);
    var dNum = function (u, dg) { return function (x, y) { var v = x - y, r = dg ? Math.round(v * 10) / 10 : Math.round(v); return (r > 0 ? "+" : "") + (dg ? r.toFixed(1) : int(r)) + u; }; };
    var dAmt = function (x, y) { var v = x - y; return (v > 0 ? "+" : v < 0 ? "-" : "") + jo(Math.abs(v)); };
    var cnt = function (u) { return function (v) { return int(v) + u; }; };
    var G = [
      ["공모 규모", [["상장 건수", "n", cnt("건"), dNum("건"), "ov", "st-trend"], ["공모액 합계", "amt", jo, dAmt, "ov", "st-trend"]]],
      ["수요와 가격", [["수요예측 경쟁률", "inst", function (v) { return ratio(v, 0); }, dNum(""), "px", "st-demand"], ["상단 이상 확정", "up", pct0, dNum("%p"), "px", "st-demand"], ["확약 비율", "commit", pct1, dNum("%p", 1), "px", "st-demand"]]],
      ["상장 후 성과", [["종가 수익률", "close", function (v) { return sgnPct(v); }, dNum("%p", 1), "af", "st-after"], ["종가 하회 비율", "below", pct0, dNum("%p"), "af", "st-after"]]],
      ["심사·기술특례", [["예심 승인율", "rvok", pct0, dNum("%p"), "sc", "st-sched"], ["예심 심사기간", "rvd", function (v) { return Math.round(v) + "일"; }, dNum("일"), "sc", "st-sched"], ["기술특례 비중", "techsh", pct0, dNum("%p"), "tc", "st-tech"]]]
    ];
    var ca = rg.Y, cb = rg.PY + (rg.cur ? " 동기" : "");
    var groups = G.map(function (g) {
      return '<table class="mini scg"><thead><tr><th>' + g[0] + '</th><th class="num">' + ca + '</th><th class="num">' + cb + '</th><th class="num">차이</th></tr></thead><tbody>' +
        g[1].map(function (r) {
          var x = a[r[1]], y = b[r[1]];
          var dv = isNum(x) && isNum(y) ? r[3](x, y) : "-", sg = isNum(x) && isNum(y) ? (x > y ? "up" : x < y ? "dn" : "") : "";
          return '<tr class="go" tabindex="0" data-go="' + r[4] + "|" + r[5] + '"><td>' + r[0] + ' <span class="gchev" aria-hidden="true">›</span></td><td class="num"><b>' + (isNum(x) ? r[2](x) : "-") + '</b></td><td class="num dim">' + (isNum(y) ? r[2](y) : "-") +
            '</td><td class="num dv ' + sg + '">' + dv + "</td></tr>";
        }).join("") + "</tbody></table>";
    }).join("");
    var sub = (rg.cur ? rg.Y + "년 1.1~" + md(rg.to) + ", " + rg.PY + "년 같은 기간과 비교" : rg.Y + "년, " + rg.PY + "년과 비교") + ". 비율과 중앙값은 스팩 제외";
    return '<section class="panel sg g-kp score wide" id="st-score"><header><div><h2>핵심 지표</h2><p class="psub">' + esc(sub) + "</p></div></header>" +
      '<div class="pbody"><div class="scgs">' + groups + '</div><p class="snote">기준: 상장 지표는 상장일, 예심 지표는 청구일(결과가 나온 건만). 행을 누르면 해당 통계로 이동합니다. 기간을 연도로 고르면 그 연도와 전년을 비교합니다. 예심 승인율은 결과가 나온 청구 건 중 승인 비율, 기술특례 비중은 코스닥 상장 중 비율입니다.' + (sfOnlyUw() ? "" : " 예심 지표는 주관사 조건만 적용됩니다.") + "</p></div></section>";
  }

  // ---- 음수가 있는 막대(종가 수익률 등): 0 기준선, 위아래 눈금
  function niceStep(v) { var p = Math.pow(10, Math.floor(Math.log10(v || 1))), n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; }
  function signedFrame(W, H, L, R, T, B, lo, hi, step, labels, fmtY) {
    var ih = H - T - B, y = function (v) { return T + (hi - v) / (hi - lo) * ih; }, svg = "";
    for (var v = lo; v <= hi + 1e-9; v += step) svg += '<line class="' + (Math.abs(v) < 1e-9 ? "axis" : "grid") + '" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text x="' + (L - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + fmtY(v) + "</text>";
    var band = (W - L - R) / labels.length, widest = Math.max.apply(null, labels.map(function (s) { return s.length; })), stp = Math.max(1, Math.ceil((widest * 7 + 10) / band));
    labels.forEach(function (s, i) { if (i % stp === 0) svg += '<text x="' + (L + band * i + band / 2) + '" y="' + (H - 10) + '" text-anchor="middle">' + s + "</text>"; });
    return { svg: svg, y: y };
  }

  // ---- 상장 후 성과: 공모가 대비 시초가, 종가(스팩 제외)
  function afterPanel(byK, keys, labels, unit, W, H) {
    var MIN = MIN_N, L = 48, R = 10, T = 24, B = 30, ih = H - T - B;
    var rows = byK.map(function (ds) {
      var xs = ds.filter(function (d) { return !isSpac(d) && isNum(d1Ret(d, "d1_close")); }), cl = xs.map(function (d) { return d1Ret(d, "d1_close"); });
      return { n: xs.length, base: ds.filter(function (d) { return !isSpac(d); }).length, open: xs.length >= MIN ? median(xs.map(function (d) { return d1Ret(d, "d1_open"); })) : null, close: xs.length >= MIN ? median(cl) : null,
        below: xs.length >= MIN ? shareOf(cl, function (v) { return v < 0; }) : null, dbl: xs.length >= MIN ? shareOf(cl, function (v) { return v >= 100; }) : null };
    });
    var allX = [].concat.apply([], byK).filter(function (d) { return !isSpac(d) && isNum(d1Ret(d, "d1_close")); }), allC = allX.map(function (d) { return d1Ret(d, "d1_close"); });
    var allBase = [].concat.apply([], byK).filter(function (d) { return !isSpac(d); }).length;
    var kpi = '<div class="cmp f4 af4">' + [
      ["시초가 수익률 중앙값", sgnPct(median(allX.map(function (d) { return d1Ret(d, "d1_open"); })))],
      ["종가 수익률 중앙값", sgnPct(median(allC))],
      ["종가 공모가 하회", pct0(shareOf(allC, function (v) { return v < 0; }))],
      ["종가 2배 이상", pct0(shareOf(allC, function (v) { return v >= 100; }))]
    ].map(function (k) { return '<div><span class="k">' + k[0] + '</span><span class="v">' + k[1] + "</span></div>"; }).join("") + "</div>";
    var vals = rows.map(function (r) { return r.close; }).concat(rows.map(function (r) { return r.open; })).filter(isNum);
    var mx = Math.max.apply(null, vals.concat([10])), mn = Math.min.apply(null, vals.concat([0]));
    var step = niceStep((mx - mn) / 4), hi = Math.ceil(mx / step) * step, lo = Math.floor(mn / step) * step;
    var fr = signedFrame(W, H, L, R, T, B, lo, hi, step, labels, function (v) { return Math.round(v) + "%"; });
    var band = (W - L - R) / keys.length, bw = Math.min(unit === "year" ? 34 : 18, band * 0.6);
    var svg = '<svg data-w="' + W + '" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="상장일 종가 수익률 중앙값 추이">' + fr.svg;
    var opath = "", pen = false;
    rows.forEach(function (r, i) {
      var x = L + band * i + (band - bw) / 2, cx = L + band * i + band / 2, y0 = fr.y(0);
      var tipH = "<b>" + unitTitle(keys[i], unit) + " 상장 (스팩 제외)</b>" + tipRow("var(--accent)", "종가 수익률 중앙값", sgnPct(r.close)) + tipRow("var(--ln-inst)", "시초가 수익률 중앙값", sgnPct(r.open)) +
        tipRow("", "종가 공모가 하회", pct0(r.below)) + tipRow("", "종가 2배 이상", pct0(r.dbl)) + tipRow("", "주가 확보", r.n + "/" + r.base + "건");
      var bar = "";
      if (r.close != null) {
        var yv = fr.y(r.close), h = Math.abs(yv - y0);
        bar = '<rect class="rbar' + (r.close < 0 ? " neg" : "") + (i === rows.length - 1 ? " last" : "") + '" x="' + x + '" y="' + Math.min(yv, y0) + '" width="' + bw + '" height="' + Math.max(1, h) + '" rx="3"/>';
        if (keys.length <= 14) bar += '<text class="vlabel" x="' + cx + '" y="' + (r.close >= 0 ? yv - 5 : yv + 12) + '" text-anchor="middle">' + Math.round(r.close) + "</text>";
      }
      if (r.open != null) { opath += (pen ? "L" : "M") + cx.toFixed(1) + "," + fr.y(r.open).toFixed(1); pen = true; } else pen = false;
      svg += colHit(L + band * i, T, band, ih, tipH, unitTitle(keys[i], unit) + " 종가 수익률 " + sgnPct(r.close)) + bar + (r.open != null ? '<circle class="dot" style="fill:var(--ln-inst)" cx="' + cx + '" cy="' + fr.y(r.open) + '" r="' + (keys.length > 30 ? 2.5 : 3.5) + '"/>' : "") + "</g>";
    });
    svg += '<path class="ln thin" style="stroke:var(--ln-inst)" d="' + opath + '"/></svg>';
    var legend = '<div class="legend"><span><i style="background:var(--accent)"></i>종가 수익률 중앙값</span><span><i class="ln-key" style="background:var(--ln-inst)"></i>시초가 수익률 중앙값</span>' +
      '<span class="fnote">공모가 대비. 주가를 확보한 건이 ' + MIN + "건 미만인 기간은 비움</span></div>";
    var tbl = table([unit === "year" ? "연도" : unit === "quarter" ? "분기" : "월", "건수", "시초가", "종가", "하회", "2배 이상"],
      keys.map(function (k, i) { var r = rows[i]; return [unitTitle(k, unit), r.n + "/" + r.base, sgnPct(r.open), sgnPct(r.close), pct0(r.below), pct0(r.dbl)]; }).reverse(), [1, 2, 3, 4, 5]);
    return '<section class="panel sg g-af wide" id="st-after"><header><div><h2>상장 후 성과</h2><p class="psub">상장일 시초가, 종가의 공모가 대비 수익률 (' + allX.length + "/" + allBase + "건)</p></div></header>" +
      '<div class="pbody chart">' + kpi + legend + svg + '<details class="tv"><summary>표로 보기</summary>' + tbl + "</details>" +
      '<p class="snote">2023년 6월 26일부터 상장일 가격제한폭이 공모가의 60~400%로 넓어져 그 전후 수익률은 직접 비교에 주의가 필요합니다.</p></div></section>';
  }
  var BKT = {
    inst: { label: "수요예측 경쟁률", get: function (d) { return d.inst_demand_ratio; }, b: [[0, 200, "200:1 미만"], [200, 500, "200~500:1"], [500, 1000, "500~1000:1"], [1000, 1500, "1000~1500:1"], [1500, 1e9, "1500:1 이상"]] },
    commit: { label: "의무보유확약 비율", get: commitOf, b: [[0, 5, "5% 미만"], [5, 10, "5~10%"], [10, 20, "10~20%"], [20, 101, "20% 이상"]] },
    amt: { label: "공모액", get: function (d) { return d.offer_amount ? d.offer_amount / 1e8 : null; }, b: [[0, 100, "100억 미만"], [100, 200, "100~200억"], [200, 500, "200~500억"], [500, 1000, "500~1000억"], [1000, 1e9, "1000억 이상"]] },
    flt: { label: "상장일 유통가능", get: function (d) { return d.lockup && d.lockup.float0 ? d.lockup.float0.pct : null; }, b: [[0, 25, "25% 미만"], [25, 30, "25~30%"], [30, 35, "30~35%"], [35, 40, "35~40%"], [40, 101, "40% 이상"]] },
    sec: { label: "구주매출 비중", get: secRatio, b: [[0, 1e-9, "구주매출 없음"], [1e-9, 20, "20% 미만"], [20, 40, "20~40%"], [40, 101, "40% 이상"]] },
    mk: { label: "시장", get: seriesOf, cat: [["KOSPI", "유가증권"], ["KOSDAQ", "코스닥 일반"], ["KOSDAQ_TECH", "기술특례"]] }
  };
  // 공모주식 중 구주매출 비중(%): 2024년 이후 딜은 공모구조 추출값, 그 전은 매출 주식수 ÷ 공모주식수
  function secRatio(d) {
    if (d.structure && d.structure.secondary_ratio != null) return d.structure.secondary_ratio;
    if (!d.shares_offered) return null;
    return d.secondary_shares ? d.secondary_shares / d.shares_offered * 100 : 0;
  }
  function bucketPanel(deals) {
    var key = BKT[state.bKey] ? state.bKey : "inst", B = BKT[key];
    var xs = deals.filter(function (d) { return !isSpac(d) && isNum(d1Ret(d, "d1_close")); });
    var groups = B.cat ? B.cat.filter(function (c) { return !state.board || c[0] === state.board || (state.board === "KOSDAQ" && c[0] === "KOSDAQ_TECH"); }).map(function (c) { return [c[1], xs.filter(function (d) { return B.get(d) === c[0]; })]; })
      : B.b.map(function (b) { return [b[2], xs.filter(function (d) { var v = B.get(d); return isNum(v) && v >= b[0] && v < b[1]; })]; });
    var meds = groups.map(function (g) { return g[1].length >= MIN_N ? median(g[1].map(function (d) { return d1Ret(d, "d1_close"); })) : null; });
    var mx = Math.max.apply(null, meds.filter(isNum).map(Math.abs).concat([1]));
    var rows = groups.map(function (g, i) {
      var c = g[1].map(function (d) { return d1Ret(d, "d1_close"); }), m = meds[i], n = g[1].length, ok = n >= MIN_N;
      return "<tr><td>" + g[0] + '</td><td class="num">' + n + '</td><td class="num">' + (ok ? lowN(n, sgnPct(median(g[1].map(function (d) { return d1Ret(d, "d1_open"); })))) : "-") + '</td><td class="num"><b>' + (ok ? lowN(n, sgnPct(m)) : "-") + '</b></td><td class="num">' + (ok ? lowN(n, pct0(shareOf(c, function (v) { return v < 0; }))) : "-") +
        '</td><td class="bar-cell"><div class="hbar' + (m < 0 ? " neg" : "") + '" style="width:' + (ok && m != null ? Math.abs(m) / mx * 100 : 0).toFixed(1) + '%"></div></td></tr>';
    }).join("");
    return '<section class="panel sg g-af" id="st-bucket"><header><div><h2>구간별 상장일 성과</h2></div>' +
      segBtns("data-bk", [["inst", "경쟁률"], ["commit", "확약"], ["flt", "유통"], ["sec", "구주"], ["amt", "공모액"], ["mk", "시장"]], key) + "</header>" +
      '<div class="pbody"><div class="scroll"><table class="mini sect bkt"><thead><tr><th>' + B.label + '</th><th class="num">건수</th><th class="num">시초가</th><th class="num">종가</th><th class="num">하회</th><th class="bar-cell"><span class="sr">종가 막대</span></th></tr></thead><tbody>' + rows + "</tbody></table></div>" +
      '<p class="snote">기준: 상장일. 공모가 대비 중앙값, 하회는 종가가 공모가보다 낮은 비율입니다. 5건 미만 구간은 비우고 5~9건은 흐리게 표시합니다. 유통은 상장일 유통가능 물량 비율, 구주는 공모주식 중 구주매출 비중입니다.</p></div></section>';
  }
  // ---- 의무보유확약 비율 추이(스팩 제외)
  function commitSvg(byK, keys, labels, unit, W) {
    var rows = byK.map(function (ds) { var v = ds.filter(function (d) { return !isSpac(d); }).map(commitOf).filter(isNum); return { n: v.length, m: v.length >= MIN_N ? median(v) : null, q3: v.length >= MIN_N ? quant(v, .75) : null }; });
    var top = Math.max(8, Math.ceil(Math.max.apply(null, rows.map(function (r) { return r.m || 0; }).concat([1])) / 4) * 4);
    return hbarSvg({ W: W, labels: labels, top: top, aria: "의무보유확약 비율 중앙값 추이", fmt: function (v) { return Math.round(v) + "%"; },
      rows: rows.map(function (r, i) {
        return { segs: [{ v: r.m != null ? Math.max(r.m, top / 400) : 0, cls: "rbar" + (i === rows.length - 1 ? " last" : "") }], aria: unitTitle(keys[i], unit), lbl: r.m != null ? String(Math.round(r.m * 10) / 10) : "",
          tip: "<b>" + unitTitle(keys[i], unit) + "</b>" + tipRow("var(--accent)", "확약 비율 중앙값", r.m != null ? pct1(r.m) : "-") + tipRow("", "상위 25%", r.q3 != null ? pct1(r.q3) : "-") + tipRow("", "확약 자료", r.n + "건") };
      }) });
  }
  // ---- 공모가 산정 근거: 기준을 바꿔 가며(방법, 시장, 업종, 주관사)
  // 산정 근거 분포(N1, N2): 구간별 건수를 전체와 기술특례로 나눠 봅니다
  function basisRel(d) { var m = d.val && d.val.basis && /(20\d\d)/.exec(d.val.basis), ld = listDate(d); return m && ld ? +m[1] - +ld.slice(0, 4) : null; }
  function mcapOf(d) { return d.final_price && d.listed_shares ? d.final_price * d.listed_shares / 1e8 : null; }
  var VDIST = {
    yr: { label: "추정 손익 기준 연도", sub: "적용 이익의 기준 연도(상장 연도 대비)", get: basisRel, b: [[-9, -1, "상장 전년 이전"], [0, 0, "상장 연도"], [1, 1, "1년 뒤"], [2, 2, "2년 뒤"], [3, 9, "3년 뒤 이후"]] },
    pv: { label: "연할인율", sub: "미래 추정이익을 현재가치로 할인한 연 할인율(미래 이익 적용 건)", get: function (d) { return d.val ? d.val.pv_rate : null; }, b: [[0, 14.99, "15% 미만"], [15, 19.99, "15~19%"], [20, 24.99, "20~24%"], [25, 29.99, "25~29%"], [30, 99, "30% 이상"]], fmt: function (v) { return f1(v, "%"); } },
    peer: { label: "비교기업 수", sub: "적용 배수 산정에 쓴 비교기업 수", get: function (d) { return d.val ? d.val.peers_n : null; }, b: [[1, 2, "1~2개"], [3, 3, "3개"], [4, 4, "4개"], [5, 5, "5개"], [6, 99, "6개 이상"]], fmt: function (v) { return f1(v, "개"); } },
    cap: { label: "상장 시 시가총액", sub: "확정 공모가 × 상장주식수", get: mcapOf, b: [[0, 999.99, "1,000억 미만"], [1000, 1999.99, "1,000~2,000억"], [2000, 4999.99, "2,000~5,000억"], [5000, 9999.99, "5,000억~1조"], [10000, 1e9, "1조 이상"]], fmt: function (v) { return eok(v * 1e8) + "억"; } }
  };
  function vdistTable(V, ds, one) {
    var xs = ds.filter(function (d) { return isNum(V.get(d)); }), tx = xs.filter(function (d) { return d.board === "KOSDAQ_TECH"; });
    var inB = function (b) { return function (d) { var v = V.get(d); return v >= b[0] && v <= b[1]; }; };
    var mx = Math.max.apply(null, [1].concat(V.b.map(function (b) { return xs.filter(inB(b)).length; })));
    var rows = V.b.map(function (b) {
      var n = xs.filter(inB(b)).length, t = tx.filter(inB(b)).length;
      return "<tr><td>" + b[2] + '</td><td class="num">' + n + '</td><td class="num">' + (xs.length ? pct0(n / xs.length * 100) : "-") + '</td><td class="num">' + t + '</td><td class="num">' + (tx.length ? pct0(t / tx.length * 100) : "-") +
        '</td><td class="bar-cell"><div class="hbar" style="width:' + (n / mx * 100).toFixed(1) + '%"></div></td></tr>';
    }).join("");
    var fm = V.fmt || function (v) { return f1(v, "년"); };
    var medRow = '<tr class="sum"><td>중앙값</td><td class="num" colspan="2">' + (xs.length >= MIN_N ? fm(median(xs.map(V.get))) : "-") + '</td><td class="num" colspan="2">' + (tx.length >= MIN_N ? fm(median(tx.map(V.get))) : "-") + '</td><td class="bar-cell"></td></tr>';
    if (one) {
      rows = V.b.map(function (b) { var n = xs.filter(inB(b)).length; return "<tr><td>" + b[2] + '</td><td class="num">' + n + '</td><td class="num">' + (xs.length ? pct0(n / xs.length * 100) : "-") + '</td><td class="bar-cell"><div class="hbar" style="width:' + (n / mx * 100).toFixed(1) + '%"></div></td></tr>'; }).join("");
      medRow = '<tr class="sum"><td>중앙값</td><td class="num" colspan="2">' + (xs.length >= MIN_N ? fm(median(xs.map(V.get))) : "-") + '</td><td class="bar-cell"></td></tr>';
      return '<div class="scroll"><table class="mini sect vdist one"><thead><tr><th>' + V.label + '</th><th class="num">회사</th><th class="num">비중</th><th class="bar-cell"><span class="sr">막대</span></th></tr></thead><tbody>' + rows + medRow + "</tbody></table></div>" +
        '<p class="snote">' + V.sub + ". 값을 확인한 " + xs.length + "개사 기준입니다.</p>";
    }
    return '<div class="scroll"><table class="mini sect vdist"><thead><tr><th>' + V.label + '</th><th class="num">전체</th><th class="num">비중</th><th class="num">기술특례</th><th class="num">비중</th><th class="bar-cell"><span class="sr">막대</span></th></tr></thead><tbody>' + rows + medRow + "</tbody></table></div>" +
      '<p class="snote">' + V.sub + ". 값을 확인한 상장 " + xs.length + "건(기술특례 " + tx.length + "건) 기준입니다.</p>";
  }
  function valPanel(deals) {
    var vv = ["disc", "yr", "pv", "peer", "cap"].indexOf(state.vView) >= 0 ? state.vView : "disc";
    var vds = deals.filter(function (d) { return !isSpac(d) && d.val && (d.val.disc_low != null || d.val.value); });
    var by = ["method", "board", "sector", "uw"].indexOf(state.vBy) >= 0 ? state.vBy : "method";
    var row = function (label, ds, showMul) {
      var lo = avgOf(ds.map(function (d) { return d.val.disc_low; })), hi = avgOf(ds.map(function (d) { return d.val.disc_high; }));
      var fd = median(ds.map(function (d) { return d.val.final_disc; })), mu = median(ds.map(function (d) { return d.val.multiple; }));
      return "<tr" + (label === FOCUS_NAME ? ' class="focus"' : "") + "><td>" + esc(label) + '</td><td class="num">' + ds.length + '</td><td class="num">' + (lo != null ? f1(lo) + "~" + f1(hi, "%") : "-") +
        '</td><td class="num">' + discTxt(fd) + '</td><td class="num">' + (showMul && mu != null ? f1(mu, "배") : "-") + "</td></tr>";
    };
    var VM = ["PER", "EV/EBITDA", "PSR"], rows = "", note = "";
    if (by === "method") rows = VM.map(function (m) { return [m, vds.filter(function (d) { return d.val.method === m; })]; }).concat([["기타", vds.filter(function (d) { return VM.indexOf(d.val.method) < 0; })]])
      .filter(function (r) { return r[1].length; }).map(function (r) { return row(r[0], r[1], r[0] !== "기타"); }).join("");
    else if (by === "board") rows = [["코스닥 기술특례", "KOSDAQ_TECH"], ["코스닥 일반", "KOSDAQ"], ["유가증권", "KOSPI"]].map(function (b) { return [b[0], vds.filter(function (d) { return d.board === b[1]; })]; })
      .filter(function (r) { return r[1].length; }).map(function (r) { return row(r[0], r[1], false); }).join("");
    else if (by === "sector") {
      var ps = {};
      vds.filter(function (d) { return d.val.method === "PER" && d.sector; }).forEach(function (d) { (ps[d.sector] = ps[d.sector] || []).push(d); });
      rows = Object.keys(ps).filter(function (k) { return ps[k].length >= 3; }).sort(function (a, b) { return ps[b].length - ps[a].length; }).map(function (k) { return row(k, ps[k], true); }).join("");
      note = "PER을 적용한 딜만, 3건 이상인 업종입니다.";
    } else {
      var ug = {};
      vds.forEach(function (d) { uwSet(d).forEach(function (n) { (ug[n] = ug[n] || []).push(d); }); });
      rows = Object.keys(ug).filter(function (k) { return ug[k].length >= 5; }).sort(function (a, b) { return ug[b].length - ug[a].length; }).map(function (k) { return row(k, ug[k], false); }).join("");
      note = "대표주관 5건 이상인 주관사입니다. 공동 대표주관은 각 주관사에 모두 셉니다.";
    }
    var head = '<section class="panel sg g-px wide" id="st-val"><header><div><h2>공모가 산정 근거</h2><p class="psub">기준: 상장일. ' + (vv === "disc" ? "밴드 할인율은 평균, 확정가 할인율과 적용 배수는 중앙값" : VDIST[vv].label + " 분포(스팩 제외)") + "</p></div>" +
      segBtns("data-vv", [["disc", "할인율"], ["yr", "기준 연도"], ["pv", "연할인율"], ["peer", "비교기업"], ["cap", "시총"]], vv) + "</header>";
    if (vv !== "disc") return head + '<div class="pbody">' + vdistTable(VDIST[vv], deals.filter(function (d) { return !isSpac(d); })) + "</div></section>";
    return head + '<div class="pbody"><div class="uwctl">' + segBtns("data-vb", [["method", "방법"], ["board", "시장"], ["sector", "업종"], ["uw", "주관사"]], by) + "</div>" + (rows ? '<div class="scroll"><table class="mini sect"><thead><tr><th>구분</th><th class="num">건수</th><th class="num">밴드 할인율</th><th class="num">확정가 할인율</th><th class="num">적용 배수</th></tr></thead><tbody>' + rows + "</tbody></table></div>" + (note ? '<p class="snote">' + note + "</p>" : "")
        : '<div class="empty">선택한 조건에 산정 근거를 읽은 상장 건이 없습니다.</div>') + "</div></section>";
  }
  // ---- 주관사: 실적, 공모 조건, 예심, 상장 후 성과를 한 표에서 바꿔 보기
  function uwPanel(deals, wf, wt) {
    var view0 = ["perf", "terms", "fee", "review", "after"].indexOf(state.uView) >= 0 ? state.uView : "perf";
    var head = "", rows = [], note = "", ctl2 = "";
    var focusTr = function (n, extra) { return "<tr" + (n.indexOf(FOCUS_NAME) >= 0 ? ' class="focus' + (extra ? " " + extra : "") + '"' : extra ? ' class="' + extra + '"' : ""); };
    if (view0 === "perf") {
      var lg = {};
      deals.forEach(function (d) {
        var names = uwSet(d);
        names.forEach(function (n) { var r = lg[n] = lg[n] || { name: n, count: 0, amount: 0, tech: 0, bio: 0 }; r.count++; if (d.offer_amount) r.amount += d.offer_amount / names.length; if (d.board === "KOSDAQ_TECH") r.tech++; if (d.sector === BIO_SECTOR) r.bio++; });
      });
      var lk = ["amount", "tech", "bio"].indexOf(state.league) >= 0 ? state.league : "count";
      // 같은 값이면 같은 순위(1, 1, 3 …), 동률 안에서는 NH투자증권을 맨 위에
      var L = Object.keys(lg).map(function (k) { return lg[k]; }).sort(function (a, b) {
        return b[lk] - a[lk] || (b.name === FOCUS_NAME) - (a.name === FOCUS_NAME) || b.count - a.count || a.name.localeCompare(b.name, "ko");
      });
      L.forEach(function (r, i) { r.rank = i && L[i - 1][lk] === r[lk] ? L[i - 1].rank : i + 1; });
      var mx = L.length ? Math.max(1, L[0][lk]) : 1;
      var bh = function (k) { return k === lk ? '<th class="bar-cell"><span class="sr">막대</span></th>' : ""; };   // 막대는 지금 순위 기준 열 바로 뒤
      head = '<th class="rank">순위</th><th>대표주관</th><th class="num">건수</th>' + bh("count") + '<th class="num">기술특례</th>' + bh("tech") + '<th class="num">바이오</th>' + bh("bio") + '<th class="num">공모액(억)</th>' + bh("amount");
      rows = L.map(function (r, i) {
        var bc = function (k) { return k === lk ? '<td class="bar-cell"><div class="hbar" style="width:' + (r[lk] / mx * 100).toFixed(1) + '%"></div></td>' : ""; };
        return '<tr class="go' + (r.name === FOCUS_NAME ? " focus" : "") + '" tabindex="0" data-uw="' + esc(r.name) + '"><td class="rank">' + r.rank + "</td><td>" + esc(r.name) + '</td><td class="num">' + r.count + "</td>" + bc("count") + '<td class="num">' + r.tech + "</td>" + bc("tech") + '<td class="num">' + r.bio + "</td>" + bc("bio") + '<td class="num">' + eok(r.amount) + "</td>" + bc("amount") + "</tr>";
      });
      ctl2 = segBtns("data-l", [["count", "건수순"], ["amount", "공모액순"], ["tech", "기술특례순"], ["bio", "바이오순"]], lk);
      note = "기준: 상장일. 공모액은 공동 대표주관이면 나눠서 셉니다. 바이오는 업종이 " + BIO_SECTOR + "인 상장 건입니다. 행을 누르면 해당 주관사의 상장 건 목록으로 이동합니다.";
    } else if (view0 === "fee") {
      var fx = feeDeals(wf, wt), fu = {};
      fx.forEach(function (d) { splitNames(d.lead_underwriters).map(uwKey).forEach(function (n) { (fu[n] = fu[n] || []).push(d); }); });
      head = '<th>대표주관</th><th class="num">건수</th><th class="num">평균 실효요율</th><th class="num">중앙값</th><th class="num">평균 기본수수료율</th><th class="num">성과수수료 반영</th>';
      rows = Object.keys(fu).sort(function (a, b) { return fu[b].length - fu[a].length || (a === FOCUS_NAME ? -1 : b === FOCUS_NAME ? 1 : a < b ? -1 : 1); }).map(function (n) {
        var a = fu[n], ef = a.map(function (d) { return d.fee.effective_rate; }), inc = a.filter(function (d) { return d.fee.base_rate != null && d.fee.effective_rate > d.fee.base_rate + 0.05; }).length;
        return focusTr(n) + "><td>" + esc(n) + '</td><td class="num">' + a.length + '</td><td class="num">' + lowN(a.length, pct2(avgOf(ef), 2)) + '</td><td class="num">' + lowN(a.length, pct2(median(ef), 2)) +
          '</td><td class="num">' + lowN(a.length, pct2(avgOf(a.map(function (d) { return d.fee.base_rate; })), 2)) + '</td><td class="num">' + inc + "건</td></tr>";
      });
      note = "기준: 상장일(미상장은 최초 신고일). 확정본 기준 " + fx.length + "건, 공동 대표주관은 각 주관사에 모두 셉니다. 실효요율 = 확정본 총 인수대가 ÷ (확정 공모총액 + 상장규정 의무취득금액 + 인수업무규정 조건부취득금액). 성과수수료 반영은 실효요율이 기본수수료율보다 0.05%p 넘게 높은 건수입니다. 최초 증권신고서 접수일이 2024년 이후인 딜만 있습니다.";
    } else if (view0 === "review") {
      var sp = {};
      decidedReviews().filter(function (r) { var m = mIdx(r.f.slice(0, 7)); return m >= wf && m <= wt; }).forEach(function (r) {
        splitNames(r.s || "미확인").map(uwKey).forEach(function (s) {
          var o = sp[s] = sp[s] || { s: s, n: 0, ok: 0, rej: 0, wd: 0, durs: [] }, k = rvKind(r);
          o.n++; if (k === "approved") { o.ok++; o.durs.push(daysBetween(r.f, r.d)); } else if (k === "rejected") o.rej++; else o.wd++;
        });
      });
      head = '<th>주관사</th><th class="num">결과</th><th class="num">승인</th><th class="num">철회</th><th class="num">미승인</th><th class="num">승인율</th><th class="num">심사기간</th>';
      rows = Object.keys(sp).map(function (k) { return sp[k]; }).sort(function (a, b) { return b.n - a.n || b.ok - a.ok; }).map(function (o) {
        return focusTr(o.s) + "><td>" + esc(o.s) + '</td><td class="num">' + o.n + '</td><td class="num">' + o.ok + '</td><td class="num">' + (o.wd || '<span class="dim">0</span>') + '</td><td class="num">' + (o.rej || '<span class="dim">0</span>') +
          '</td><td class="num"><b>' + Math.round(o.ok / o.n * 100) + '%</b></td><td class="num">' + (o.durs.length ? medInt(o.durs) + "일" : "-") + "</td></tr>";
      });
      note = "기준: 예심 청구일(결과가 나온 건만). 심사기간은 승인 건의 청구일부터 결과일까지 중앙값입니다. 출처: 한국거래소 KIND 상장예비심사 현황." + (sfOnlyUw() ? "" : " 업종, 등급 조건은 적용되지 않습니다.");
    } else {
      var ug = {};
      deals.filter(function (d) { return !isSpac(d); }).forEach(function (d) { uwSet(d).forEach(function (n) { (ug[n] = ug[n] || []).push(d); }); });
      var ks = Object.keys(ug).filter(function (k) { return ug[k].length >= 5; }).sort(function (a, b) { return ug[b].length - ug[a].length; });
      if (view0 === "terms") {
        head = '<th>대표주관</th><th class="num">건수</th><th class="num">밴드 할인율</th><th class="num">확정가 할인율</th><th class="num">상단 이상</th><th class="num">수요예측</th>';
        rows = ks.map(function (k) {
          var ds = ug[k], vs = ds.filter(function (d) { return d.val; });
          var lo = avgOf(vs.map(function (d) { return d.val.disc_low; })), hi = avgOf(vs.map(function (d) { return d.val.disc_high; }));
          return focusTr(k) + "><td>" + esc(k) + '</td><td class="num">' + ds.length + '</td><td class="num">' + (lo != null ? f1(lo) + "~" + f1(hi, "%") : "-") +
            '</td><td class="num">' + discTxt(median(vs.map(function (d) { return d.val.final_disc; }))) + '</td><td class="num">' + pct0(upRate(ds)) + '</td><td class="num">' + (median(ds.map(function (d) { return d.inst_demand_ratio; })) != null ? ratio(median(ds.map(function (d) { return d.inst_demand_ratio; })), 0) : "-") + "</td></tr>";
        });
        note = "기준: 상장일. 대표주관 5건 이상(스팩 제외). 할인율은 밴드 평균과 확정가 중앙값입니다. 수수료는 「수수료」 보기에서 봅니다.";
      } else {
        head = '<th>대표주관</th><th class="num">건수</th><th class="num">시초가</th><th class="num">종가</th><th class="num">하회</th><th class="num">2배 이상</th>';
        rows = ks.map(function (k) {
          var xs = ug[k].filter(function (d) { return isNum(d1Ret(d, "d1_close")); }), c = xs.map(function (d) { return d1Ret(d, "d1_close"); }), ok = xs.length >= 3;
          return focusTr(k) + "><td>" + esc(k) + '</td><td class="num">' + xs.length + '</td><td class="num">' + (ok ? sgnPct(median(xs.map(function (d) { return d1Ret(d, "d1_open"); }))) : "-") + '</td><td class="num"><b>' + (ok ? sgnPct(median(c)) : "-") +
            '</b></td><td class="num">' + (ok ? pct0(shareOf(c, function (v) { return v < 0; })) : "-") + '</td><td class="num">' + (ok ? pct0(shareOf(c, function (v) { return v >= 100; })) : "-") + "</td></tr>";
        });
        note = "대표주관 5건 이상(스팩 제외). 공모가 대비 상장일 수익률 중앙값입니다.";
      }
    }
    var TOP = deskCols() ? rows.length : 15, more = rows.length > TOP;
    var tb = function (rs) { return '<div class="scroll"><table class="mini sect uw' + (view0 === "perf" ? "" : " uwx") + '"><thead><tr>' + head + "</tr></thead><tbody>" + rs.join("") + "</tbody></table></div>"; };
    return '<section class="panel sg g-uw wide" id="st-uw"><header><div><h2>주관사</h2></div>' + segBtns("data-uv", [["perf", "실적"], ["terms", "공모 조건"], ["fee", "수수료"], ["review", "예심"], ["after", "상장 후"]], view0) + "</header>" +
      '<div class="pbody">' + (ctl2 ? '<div class="uwctl">' + ctl2 + "</div>" : "") + (rows.length ? tb(rows.slice(0, TOP)) + (more ? '<details class="tv"><summary>나머지 ' + (rows.length - TOP) + "개사 보기</summary>" + tb(rows.slice(TOP)) + "</details>" : "") : '<div class="empty">선택한 조건에 해당하는 주관사가 없습니다.</div>') +
      '<p class="snote">' + note + "</p></div></section>";
  }
  // ---- 심사와 공모 일정(연 단위): 예심 심사기간, 신고서 제출부터 상장, 기재정정, 공모 철회
  function schedPanel(wf, wt, W, H) {
    var y0 = +mKey(wf).slice(0, 4), y1 = +mKey(wt).slice(0, 4), years = [];
    for (var y = y0; y <= y1; y++) years.push(String(y));
    var RV = decidedReviews(), WD = withdrawnDeals();
    var LS = listedDeals().filter(function (d) { return !isSpac(d) && sampleOk(d); });
    var rows = years.map(function (y) {
      var rv = RV.filter(function (r) { return r.f.slice(0, 4) === y; }), ok = rv.filter(function (r) { return rvKind(r) === "approved"; });
      var ls = LS.filter(function (d) { return listDate(d).slice(0, 4) === y; }), am = ls.filter(function (d) { return d.amendment_count != null; });
      var wd = WD.filter(function (d) { return d.withdrawn_dt.slice(0, 4) === y; }).length;
      return { y: y, rvn: rv.length, okr: rv.length ? ok.length / rv.length * 100 : null, rvd: ok.length >= MIN_N ? median(ok.map(function (r) { return daysBetween(r.f, r.d); })) : null,
        f2l: ls.length >= MIN_N ? median(ls.map(function (d) { return d.first_filing_dt ? daysBetween(d.first_filing_dt, listDate(d)) : null; })) : null,
        am2: am.length >= MIN_N ? shareOf(am, function (d) { return d.amendment_count >= 2; }) : null, wd: wd, wdr: wd + ls.length ? wd / (wd + ls.length) * 100 : null, ls: ls.length };
    });
    var L = 44, R = 10, T = 24, B = 30, ih = H - T - B, labels = years.map(function (y) { return years.length > 8 ? "'" + y.slice(2) : y; });
    var top = niceMax(Math.max.apply(null, rows.map(function (r) { return Math.max(r.rvd || 0, r.f2l || 0); }).concat([10])));
    var band = (W - L - R) / years.length, bw = Math.min(30, band * 0.55);
    var svg = '<svg data-w="' + W + '" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="연도별 예심 심사기간과 신고서 제출부터 상장까지 일수">' + frame(W, H, L, R, T, B, top, labels, function (v) { return Math.round(v) + "일"; });
    var lp = "", pen = false, py = function (v) { return T + ih - v / top * ih; };
    rows.forEach(function (r, i) {
      var x = L + band * i + (band - bw) / 2, cx = L + band * i + band / 2;
      var tipH = "<b>" + r.y + "년</b>" + tipRow("var(--accent)", "예심 심사기간 중앙값", r.rvd != null ? Math.round(r.rvd) + "일" : "-") + tipRow("var(--ln-retail)", "신고서 제출부터 상장", r.f2l != null ? Math.round(r.f2l) + "일" : "-") +
        tipRow("", "예심 승인율", pct0(r.okr) + " (" + r.rvn + "건)") + tipRow("", "공모 철회", r.wd + "건");
      svg += colHit(L + band * i, T, band, ih, tipH, r.y + "년") + (r.rvd != null ? '<path class="rbar' + (i === rows.length - 1 ? " last" : "") + '" d="' + barPath(x, py(r.rvd), bw, Math.max(1, T + ih - py(r.rvd)), 3) + '"/>' +
        (years.length <= 14 ? '<text class="vlabel" x="' + cx + '" y="' + (py(r.rvd) - 5) + '" text-anchor="middle">' + Math.round(r.rvd) + "</text>" : "") : "") +
        (r.f2l != null ? '<circle class="dot" style="fill:var(--ln-retail)" cx="' + cx + '" cy="' + py(r.f2l) + '" r="3.5"/>' : "") + "</g>";
      if (r.f2l != null) { lp += (pen ? "L" : "M") + cx.toFixed(1) + "," + py(r.f2l).toFixed(1); pen = true; } else pen = false;
    });
    svg += '<path class="ln thin" style="stroke:var(--ln-retail)" d="' + lp + '"/></svg>';
    var legend = '<div class="legend"><span><i style="background:var(--accent)"></i>예심 심사기간 중앙값</span><span><i class="ln-key" style="background:var(--ln-retail)"></i>신고서 제출부터 상장까지 중앙값</span></div>';
    var tbl = '<div class="scroll"><table class="mini sect sch"><thead><tr><th>연도</th><th class="num">예심 결과</th><th class="num">승인율</th><th class="num">심사기간</th><th class="num">신고~상장</th><th class="num">기재정정 2회+</th><th class="num">공모 철회</th></tr></thead><tbody>' +
      rows.slice().reverse().map(function (r) {
        return "<tr><td>" + r.y + '</td><td class="num">' + r.rvn + '</td><td class="num">' + pct0(r.okr) + '</td><td class="num"><b>' + (r.rvd != null ? Math.round(r.rvd) + "일" : "-") + '</b></td><td class="num">' + (r.f2l != null ? Math.round(r.f2l) + "일" : "-") +
          '</td><td class="num">' + pct0(r.am2) + '</td><td class="num">' + r.wd + (r.wdr != null && r.wd ? ' <span class="dim">(' + Math.round(r.wdr) + "%)</span>" : "") + "</td></tr>";
      }).join("") + "</tbody></table></div>";
    // 심사기간 분포(N4-B): 청구 연도별 승인 건의 가운데 50%(막대)와 중앙값(선)
    var dRows = years.map(function (y) {
      var v = RV.filter(function (r) { return r.f.slice(0, 4) === y && rvKind(r) === "approved"; }).map(function (r) { return daysBetween(r.f, r.d); }).filter(isNum);
      return { y: y, n: v.length, q1: v.length >= MIN_N ? quant(v, .25) : null, m: v.length >= MIN_N ? median(v) : null, q3: v.length >= MIN_N ? quant(v, .75) : null };
    });
    var allD = [].concat.apply([], years.map(function (y) { return RV.filter(function (r) { return r.f.slice(0, 4) === y && rvKind(r) === "approved"; }).map(function (r) { return daysBetween(r.f, r.d); }); })).filter(isNum);
    var dMax = niceMax(Math.max.apply(null, dRows.map(function (r) { return r.q3 || 0; }).concat([60])) * 1.1), DL = 44, DR = 64, rowH = 26, dW = W, dH = dRows.length * rowH + 26;
    var dx = function (v) { return DL + v / dMax * (dW - DL - DR); };
    var dSvg = '<svg data-w="' + dW + '" viewBox="0 0 ' + dW + " " + dH + '" role="img" aria-label="청구 연도별 예심 심사기간 분포">' +
      [0, dMax / 2, dMax].map(function (v) { return '<line class="grid" x1="' + dx(v) + '" x2="' + dx(v) + '" y1="4" y2="' + (dH - 20) + '"/><text x="' + dx(v) + '" y="' + (dH - 6) + '" text-anchor="middle">' + Math.round(v) + "일</text>"; }).join("") +
      dRows.map(function (r, i) {
        var y = 6 + i * rowH;
        var tip = "<b>" + r.y + "년 청구, 승인 " + r.n + "건</b>" + (r.m != null ? tipRow("var(--accent)", "가운데 50%", Math.round(r.q1) + "~" + Math.round(r.q3) + "일") + tipRow("", "중앙값", Math.round(r.m) + "일") : "<div>승인 5건 미만</div>");
        return colHit(0, y - 2, dW, rowH, tip, r.y + "년") + '<text x="' + (DL - 8) + '" y="' + (y + 12) + '" text-anchor="end">' + (years.length > 8 ? "'" + r.y.slice(2) : r.y) + "</text>" +
          (r.m != null ? '<rect x="' + dx(r.q1) + '" y="' + y + '" width="' + Math.max(2, dx(r.q3) - dx(r.q1)) + '" height="16" rx="4" fill="var(--accent)" opacity="' + (r.n < OK_N ? ".18" : ".35") + '"/><line x1="' + dx(r.m) + '" x2="' + dx(r.m) + '" y1="' + (y - 2) + '" y2="' + (y + 18) + '" stroke="var(--accent)" stroke-width="2.5"/>' +
            '<text class="vlabel" x="' + (dx(r.q3) + 6) + '" y="' + (y + 12) + '">' + Math.round(r.m) + "일</text>" : '<text x="' + DL + '" y="' + (y + 12) + '" class="dim">-</text>') + "</g>";
      }).join("") + "</svg>";
    var dBlock = '<h3 class="minih">청구부터 승인까지 기간 분포</h3><p class="dsum">' + (allD.length >= MIN_N ? "기간 안 승인 " + allD.length + "건의 중앙값 <b>" + Math.round(median(allD)) + "일</b>, 가운데 50%는 " + Math.round(quant(allD, .25)) + "~" + Math.round(quant(allD, .75)) + "일" : "승인 건이 적어 분포를 표시하지 않습니다.") + "</p>" + dSvg;
    // 분기별 심사기간은 접어 둡니다
    var qs = {};
    RV.filter(function (r) { var m = mIdx(r.f.slice(0, 7)); return m >= wf && m <= wt; }).forEach(function (r) {
      var q = r.f.slice(0, 4) + " Q" + (Math.floor((+r.f.slice(5, 7) - 1) / 3) + 1), o = qs[q] = qs[q] || { q: q, n: 0, ok: 0, durs: [] };
      o.n++; if (rvKind(r) === "approved") { o.ok++; o.durs.push(daysBetween(r.f, r.d)); }
    });
    var qTbl = '<div class="scroll"><table class="mini rv q"><thead><tr><th>분기</th><th class="num">결과</th><th class="num">승인율</th><th class="num">심사기간</th></tr></thead><tbody>' +
      Object.keys(qs).sort().reverse().map(function (k) { var o = qs[k], m = medInt(o.durs); return "<tr><td>" + esc(o.q) + '</td><td class="num">' + o.n + '</td><td class="num">' + Math.round(o.ok / o.n * 100) + '%</td><td class="num">' + (m != null ? m + "일" : "-") + "</td></tr>"; }).join("") + "</tbody></table></div>";
    return '<section class="panel sg g-sc wide" id="st-sched"><header><div><h2>심사와 공모 일정</h2><p class="psub">기준: 예심은 청구일(결과가 나온 건만), 신고서~상장과 기재정정은 상장일, 공모 철회는 철회일. 연 단위, 스팩 제외</p></div></header>' +
      '<div class="pbody chart">' + legend + svg + tbl + dBlock + '<details class="tv"><summary>분기별 심사기간 보기</summary>' + qTbl + "</details>" +
      '<p class="snote">심사기간은 예심 청구일부터 승인일까지(KIND), 신고서 제출부터 상장은 첫 증권신고서 제출일부터 상장일까지입니다. 기재정정 2회 이상은 [기재정정] 증권신고서가 2번 이상 나온 상장 건의 비율, 공모 철회 괄호는 철회÷(상장+철회)입니다.' + (sfOnlyUw() ? "" : " 예심 수치에는 업종, 등급 조건이 적용되지 않습니다.") + "</p></div></section>";
  }

  // ---- 통계 「공모 구조」, 「심사·정정」 탭: 정정 영역과 항목, 수수료율 비교, 공모구조 조건 비율
  function condKnown(d, k) {
    var s = d.structure;
    if (k === "cont") return !!(s.contingent_acq && s.contingent_acq.occurred != null);
    if (k === "joint") return s.joint_lockup != null;
    return true;
  }
  function feeDeals(wf, wt) {
    return data.deals.filter(function (d) {
      var dt = listDate(d) || d.first_filing_dt, m = dt ? mIdx(dt.slice(0, 7)) : -1;
      return d.structure && d.fee && d.fee.effective_rate != null && m >= wf && m <= wt && candOk(d, "ipo") && (state.spac || !isSpac(d)) && boardOk(d, state.board) && sampleOk(d);
    });
  }
  // ---- 수수료율 비교(2026-12-30, 시안 「수치 중심 표」): 상장 트랙·업종·주관사·공모규모별 실효요율. 업종은 회사 사업 내용(주요 제품, 업종코드)으로 다시 나눔
  var FEE_SEC_FIX = { "엠비디(주)": "진단·분석", "뉴로핏 주식회사": "의료기기", "테라뷰홀딩스": "제조·소부장", "(주)세미파이브": "제조·소부장", "(주)덕양에너젠": "제조·소부장", "(주)케이쓰리아이": "IT·SW", "(주)아이스크림미디어": "소비재·콘텐츠", "(주)에스팀": "소비재·콘텐츠", "(주)달바글로벌": "소비재·콘텐츠",
    "주식회사 루닛": "의료기기", "주식회사 그래피": "의료기기", "주식회사 엔젤로보틱스": "의료기기", "주식회사 바이오비쥬": "의료기기", "(주)토모큐브": "진단·분석", "아이빔테크놀로지(주)": "진단·분석", "주식회사 큐리오시스": "진단·분석" };
  function feeTrack(d) { return isSpac(d) ? "spac" : d.board === "KOSPI" ? "ks" : d.board === "KOSDAQ_TECH" ? "tech" : d.alt_route ? "tesla" : "kq"; }
  function feeSec(d) {
    if (FEE_SEC_FIX[d.corp_name]) return FEE_SEC_FIX[d.corp_name];
    var s = d.sector || "", c = String(d.induty_code || ""), t = (d.company && d.company.products) || "";
    var bio = s === "바이오·제약" || /^701/.test(c);
    if ((bio || s === "의료기기" || s === "서비스·기타") && /NIPT|유전체|바이오마커|스크리닝|면역진단|체외진단|분자진단/.test(t)) return "진단·분석";
    if (bio) return "신약·바이오";
    if (s === "의료기기") return s;
    if (s === "SW·IT서비스" || s === "게임" || /^582/.test(c) || (s === "서비스·기타" && /소프트웨어|인공지능|AI/.test(t))) return "IT·SW";
    if (s === "자동차·운송장비") return "우주·모빌리티";
    if (s === "소비재·유통" || s === "미디어·콘텐츠") return "소비재·콘텐츠";
    if (s === "금융·지주" || s === "서비스·기타" || !s) return "금융·서비스";
    return "제조·소부장";
  }
  var FEE_BK = [["200억 미만", 0, 2e10], ["200~500억", 2e10, 5e10], ["500~1,000억", 5e10, 1e11], ["1,000억 이상", 1e11, Infinity]];
  var FEE_TRK = [["tech", "기술특례"], ["tesla", "이익미실현"], ["kq", "코스닥 일반"], ["ks", "유가증권"], ["spac", "스팩"]];
  var FEE_SECS = ["신약·바이오", "의료기기", "진단·분석", "IT·SW", "제조·소부장", "우주·모빌리티", "소비재·콘텐츠", "금융·서비스"];
  // 주관사가 받은 확정 인수대가(공동 주관은 확정 증권신고서의 인수인별 금액). 확인하지 못하면 null
  function feeShare(d, uw) {
    var by = d.fee.by, t = d.fee.total_consideration;
    if (!uw) return t;
    if (!by) return uwSet(d).length === 1 && (d.underwriters || []).length < 2 ? t : null;
    var m = by.filter(function (x) { return uwKey(x[0]) === uw; });
    return m.length ? m.reduce(function (a, x) { return a + x[1]; }, 0) : null;
  }
  function feePaid(d) { return d.status !== "withdrawn"; }   // 요율 확정 뒤 철회한 딜은 받은 금액에 넣지 않음
  function feeAmtSum(ds, uw) { return ds.filter(feePaid).reduce(function (a, d) { return a + (feeShare(d, uw) || 0); }, 0); }
  // 줄을 누르면 그 아래에 펼치는 딜 목록: 회사별 실효요율과 금액
  function feeDealsHtml(ds, uw) {
    var won = function (v) { return v == null ? "미확인" : eok(v) + "억"; };
    return '<div class="fxl"><p class="fxh"><span>딜 ' + ds.length + "건 · 상장일 · 공모액</span><span>요율</span><span>" + (uw ? "받은 금액" : "총 인수대가") + "</span></p>" +
      ds.slice().sort(function (a, b) { return (listDate(b) || b.first_filing_dt).localeCompare(listDate(a) || a.first_filing_dt); }).map(function (d) {
        var dt = listDate(d), n = (d.fee.by || []).length, sh = feeShare(d, uw);
        var sub = (dt ? dt.replace(/-/g, ".") : feePaid(d) ? "상장 전" : "철회") + " · " + eok(d.offer_amount) + "억";
        return '<a class="fxi" href="#/deal/' + encodeURIComponent(d.deal_id) + '"><span class="n"><b>' + esc(name(d)) + "</b><small>" + sub + "</small></span>" +
          '<span class="r">' + pct2(d.fee.effective_rate, 2) + '</span><span class="a"><b>' + (feePaid(d) ? won(sh) : "-") + "</b>" + (uw && n > 1 && sh != null ? "<small>딜 전체 " + won(d.fee.total_consideration) + "</small>" : "") + "</span></a>";
      }).join("") + "</div>";
  }
  var feeRows = {};   // 지금 표의 줄 이름 → [딜 목록, 주관사 이름]
  function feePanel(fx0, scope) {
    var by = ["track", "sec", "uw", "size"].indexOf(state.feeBy) >= 0 ? state.feeBy : "track";
    var canT = by !== "track" && (!state.board || state.board === "KOSDAQ"), tk = canT && ["kq", "tech"].indexOf(state.feeTk) >= 0 ? state.feeTk : "";   // 시장을 하나로 고르면 트랙 버튼을 두지 않음
    var canS = by !== "sec", sc = canS && FEE_SECS.indexOf(state.feeSc) >= 0 ? state.feeSc : "", uwv = by === "uw";
    var fx = fx0.filter(function (d) { return (!tk || feeTrack(d) === tk) && (!sc || feeSec(d) === sc); }), g = {};
    var add = function (k, d) { (g[k] = g[k] || []).push(d); };
    fx.forEach(function (d) {
      if (by === "track") { var t = feeTrack(d); add(FEE_TRK.filter(function (x) { return x[0] === t; })[0][1], d); }
      else if (uwv) uwSet(d).forEach(function (n) { add(n, d); });
      else if (by === "sec") add(feeSec(d), d);
      else { var b = FEE_BK.filter(function (k) { return d.offer_amount >= k[1] && d.offer_amount < k[2]; })[0]; if (b) add(b[0], d); }
    });
    var ord = by === "track" ? FEE_TRK.map(function (x) { return x[1]; }) : by === "size" ? FEE_BK.map(function (x) { return x[0]; }) : null;
    var ks = Object.keys(g).filter(function (k) { return ord || sc || g[k].length >= MIN_N; }), cut = Object.keys(g).length - ks.length;   // 업종을 고르면 건수가 적어도 모두 보임(줄을 눌러 딜을 확인)
    ks.sort(function (a, b) { return ord ? ord.indexOf(a) - ord.indexOf(b) : g[b].length - g[a].length || (b === FOCUS_NAME) - (a === FOCUS_NAME) || a.localeCompare(b, "ko"); });
    var stat = function (ds) {
      var v = ds.map(function (d) { return d.fee.effective_rate; });
      return { n: ds.length, med: median(v), q1: quant(v, .25), q3: quant(v, .75), base: median(ds.map(function (d) { return d.fee.base_rate; }).filter(isNum)) };
    };
    var S = ks.map(function (k) { return [k, stat(g[k])]; }).concat(fx.length ? [["전체", stat(fx)]] : []);
    var mx = Math.max.apply(null, [1].concat(S.map(function (r) { return r[1].n >= MIN_N ? r[1].med : 0; })));
    feeRows = {};
    var rows = S.map(function (r) {
      var o = r[1], ok = o.n >= MIN_N, all = r[0] === "전체", ds = all ? fx : g[r[0]];
      if (!all) feeRows[r[0]] = [ds, uwv ? r[0] : ""];
      return "<tr class=\"" + (all ? "" : "go") + (r[0] === FOCUS_NAME ? " focus" : "") + '"' + (all ? "" : ' tabindex="0" aria-expanded="false" data-fee="' + esc(r[0]) + '"') + "><td>" + esc(r[0]) + (all ? "" : ' <span class="gchev" aria-hidden="true">›</span>') +
        '</td><td class="num">' + o.n + '</td><td class="num"><b>' + lowN(o.n, pct2(o.med, 2)) + '</b></td><td class="bar-cell">' + (ok ? '<div class="hbar" style="width:' + (o.med / mx * 100).toFixed(1) + '%"></div>' : "") +
        '</td><td class="num' + (uwv ? " md" : "") + '">' + lowN(o.n, f1(o.q1) + "~" + f1(o.q3, "%")) + '</td><td class="num">' + lowN(o.n, pct2(o.base)) + "</td>" + (uwv ? '<td class="num">' + eok(feeAmtSum(ds, all ? "" : r[0])) + "억</td>" : "") + "</tr>";
    }).join("");
    var ctl = (canT ? segBtns("data-ftk", [["", "전체"], ["kq", "코스닥 일반"], ["tech", "기술특례"]], tk) : "") +
      (canS ? '<select class="sel" id="s-feesc" aria-label="업종" data-def="">' + opt("", "모든 업종", sc) + FEE_SECS.map(function (k) { return opt(k, k, sc); }).join("") + "</select>" : "");
    return '<section class="panel sg g-ac" id="st-feedist"><header><div><h2>수수료율 비교</h2><p class="psub">기준: 상장일(미상장은 최초 신고일). 실효요율과 기본수수료율은 중앙값, 중간 50%는 하위 25%~상위 25% 사이의 실효요율. 줄을 누르면 회사별 요율과 금액이 나옴</p></div>' +
      segBtns("data-fb", [["track", "트랙"], ["sec", "업종"], ["uw", "주관사"], ["size", "공모규모"]], by) + '</header><div class="pbody">' +
      '<div class="uwctl fxc">' + ctl + "</div>" +
      (fx.length ? '<div class="scroll"><table class="mini sect feex' + (uwv ? " uwv" : "") + '"><thead><tr><th>' + { track: "트랙", sec: "업종", uw: "대표주관", size: "공모규모" }[by] + '</th><th class="num">건수</th><th class="num">실효요율</th><th class="bar-cell"><span class="sr">막대</span></th><th class="num' + (uwv ? " md" : "") + '">중간 50%</th><th class="num">기본</th>' + (uwv ? '<th class="num">받은 금액</th>' : "") + "</tr></thead><tbody>" + rows + "</tbody></table></div>"
        : '<div class="empty">선택한 조건에 수수료를 확인한 딜이 없습니다.</div>') +
      '<p class="snote">실효요율 = 확정본 총 인수대가 ÷ (확정 공모총액 + 상장규정 의무취득금액 + 인수업무규정 조건부취득금액). 기본은 성과수수료를 뺀 기본수수료율입니다. ' + scope + " 중앙값은 5건 미만이면 비우고 10건 미만이면 흐리게 표시합니다." +
        (cut ? " 5건 미만인 " + cut + "개 항목은 표에서 뺐으며, " + (canS ? "업종을 고르면 모두 나옵니다." : "딜은 다른 보기에서 확인할 수 있습니다.") : "") +
        (uwv ? " 받은 금액은 확정 증권신고서의 인수인별 인수대가 합계로, 공동 주관이면 해당 주관사 몫만 셉니다(「전체」는 딜 전체 금액). 인수회사로만 참여한 딜은 들어 있지 않습니다. 확정 인수대가에 반영된 성과수수료는 들어 있고, 확정 이후 회사가 재량으로 더 지급한 금액은 신고서에 없어 빠집니다. 건수와 요율은 공동 대표주관이면 각 주관사에 모두 셉니다." : by === "size" ? " 공모규모는 확정 공모총액입니다." : "") +
        " 업종은 주요 제품과 업종코드로 다시 나눈 것이라 「업종별 현황」의 분류와 다릅니다.</p></div></section>";
  }
  function acPanels(wf, wt, unit) {
    var base = data.deals.filter(function (d) { return d.structure && candOk(d, "ipo") && (state.spac || !isSpac(d)) && boardOk(d, state.board) && sampleOk(d); });
    var inWin = function (dt) { if (!dt) return false; var m = mIdx(dt.slice(0, 7)); return m >= wf && m <= wt; };
    var scope = "최초 증권신고서 접수일이 2024년 1월 1일 이후인 딜과 진행 중인 딜만 집계합니다.";
    // 1) 정정 영역과 항목(영역 추세 + 영역별 상위 항목)
    var pu = unit === "month" ? "month" : "quarter";
    var per = {}, docs = 0, fld = {};
    base.forEach(function (d) { var seen = {}; amendDocs(d).forEach(function (f) {
      if (!inWin(f.rcept_dt)) return;
      var k = pu === "month" ? f.rcept_dt.slice(0, 7) : f.rcept_dt.slice(0, 4) + " " + (Math.floor((+f.rcept_dt.slice(5, 7) - 1) / 3) + 1) + "분기";
      var o = per[k] || (per[k] = { n: 0 }); o.n++; docs++;
      (f.changes.tags || []).forEach(function (t) { o[t] = (o[t] || 0) + 1; });
      Object.keys(f.changes.items || {}).forEach(function (t) { f.changes.items[t].forEach(function (x) {
        if (!x || !String(x).trim()) return;
        var key = t + "\u0001" + x, q = fld[key] || (fld[key] = { x: x, t: t, n: 0, d: 0 }); q.n++;
        if (!seen[key]) { seen[key] = 1; q.d++; }
      }); });
    }); });
    var ks = Object.keys(per).sort();
    var mx = Math.max.apply(null, [1].concat(ks.map(function (k) { return ATAGS.reduce(function (a, t) { return a + (per[k][t] || 0); }, 0); })));
    var bars = '<div class="acbars" role="img" aria-label="기간별 정정 영역 막대">' + ks.map(function (k) {
      var o = per[k];
      return '<div class="acb" title="' + esc(k) + " 기재정정 " + o.n + '건"><span class="acl">' + (pu === "month" ? esc(k.slice(2).replace("-", ".")) : esc(k.slice(2, 4)) + "Q" + esc(k.slice(5).replace("분기", ""))) + '</span><div class="acs">' + ATAGS.map(function (t, i) { return o[t] ? '<i class="t' + i + '" style="width:' + (o[t] / mx * 100) + '%"></i>' : ""; }).join("") +
        "</div></div>";
    }).join("") + "</div>";
    var tblT = table(["기간", "기재정정"].concat(ATAGS), ks.map(function (k) { return [esc(k), int(per[k].n)].concat(ATAGS.map(function (t) { return per[k][t] ? int(per[k][t]) : '<span class="dim">-</span>'; })); }),
      ATAGS.map(function (_, i) { return i + 2; }).concat([1]));
    var at = state.acTag && ATAGS.indexOf(state.acTag) >= 0 ? state.acTag : "";
    var items = Object.keys(fld).map(function (k) { return fld[k]; }).filter(function (q) { return at ? q.t === at : q.t !== "일정"; });
    var agg = {};   // 같은 항목 이름은 영역이 달라도 합칩니다(영역 지정 시는 그 영역만)
    items.forEach(function (q) { var o = agg[q.x] || (agg[q.x] = { x: q.x, n: 0, d: 0, t: {} }); o.n += q.n; o.d += q.d; o.t[q.t] = (o.t[q.t] || 0) + q.n; });
    var top = Object.keys(agg).map(function (k) { return agg[k]; }).sort(function (a, b) { return b.n - a.n || b.d - a.d; }).slice(0, 15);
    var chips = '<div class="acsel" role="group" aria-label="정정 영역 고르기"><button type="button" data-act="" aria-pressed="' + (!at) + '">일정 외 전체</button>' +
      ATAGS.map(function (t) { return '<button type="button" data-act="' + esc(t) + '" aria-pressed="' + (at === t) + '">' + esc(t) + "</button>"; }).join("") + "</div>";
    var p1 = '<section class="panel sg g-sc wide" id="st-amend"><header><div><h2>정정 영역과 항목</h2><p class="psub">기준: 정정 신고서 접수일. ' + (pu === "month" ? "월별" : "분기별") + " 기재정정 신고서 " + int(docs) + "건, 영역별 건수(한 신고서가 여러 영역에 걸치면 각각 셈)</p></div></header>" +
      '<div class="pbody">' + (ks.length ? '<div class="aclg">' + ATAGS.map(function (t) { return atag(t); }).join("") + "</div>" + bars + '<details class="tv"><summary>표로 보기</summary>' + tblT + "</details>" +
        '<h3 class="subh">많이 정정된 세부 항목</h3>' + chips +
        table(["순위", "세부 항목", "정정 횟수"], top.map(function (o, i) { return [int(i + 1), esc(o.x), int(o.n)]; }), [2], "actop")
        : '<p class="muted">기간 안에 기재정정 신고서가 없습니다.</p>') +
      '<p class="snote">' + scope + " 세부 항목은 정정사항 표의 항목 이름 기준이며, 기본 보기는 일정 영역(청약기일, 수요예측일 등)을 뺀 상위 15개입니다.</p></div></section>";
    // 2) 수수료율 비교(트랙·업종·주관사·공모규모별)
    var p4 = feePanel(feeDeals(wf, wt), scope);
    // 3) 공모구조 조건 비율(추출률이 낮은 항목은 확인된 건이 분모)
    var cw = base.filter(function (d) { return inWin(listDate(d) || d.first_filing_dt); });
    var p5 = '<section class="panel sg g-ac" id="st-cond"><header><div><h2>공모구조 조건 비율</h2><p class="psub">기준: 상장일(미상장은 최초 신고일). 기간 안 ' + int(cw.length) + "건(진행 중 딜 포함) 중 조건에 해당하는 딜</p></div></header><div class=\"pbody\">" +
      table(["조건", "건수", "확인", "비율"], CONDS.map(function (c) {
        var kn = cw.filter(function (d) { return condKnown(d, c[0]); }), n = kn.filter(function (d) { return condOk(d, c[0]); }).length;
        return [c[1], int(n), int(kn.length), kn.length >= MIN_N ? lowN(kn.length, pct2(n / kn.length * 100)) : "-"];
      }), [1, 2, 3], "accond") +
      '<p class="snote">비율의 분모는 그 조건을 확인한 건입니다. 조건부취득 발생과 공동목적보유확약은 신고서에서 확인되는 건이 일부라 확인 건수가 적습니다. 공동목적보유확약은 체결한 경우에만 적는 신고서가 많아 확인 건 기준 비율이 높게 나오므로, 전체 대비 비율(건수 ÷ 기간 안 딜)도 함께 보시기 바랍니다.</p></div></section>';
    return { amend: p1, fee: '<div class="panels even">' + p4 + p5 + "</div>" };
  }
  function renderStats() {
    if (!statFast) { statPartial = false; clearTimeout(statFillT); }
    document.title = "통계 · IPO Tracker";
    view = "stats";
    var all = listedDeals().filter(sampleOk);
    var ys = Array.from(new Set(data.deals.map(listDate).filter(Boolean).map(function (s) { return s.slice(0, 4); }))).sort().reverse();
    ys = ys.filter(function (y) { return y <= asOf().slice(0, 4); });
    var unit = state.sUnit || "year";
    var bnd = ys.length ? statBounds() : null, win = ys.length ? statWindow(ys, bnd) : null;
    if (win) statNow = { from: win[0], to: win[1], b0: bnd[0], b1: bnd[1] };
    var custom = !!(state.sWin && win);
    var spacSw = function (id) { return '<label class="switch"><input type="checkbox" class="s-spac" id="' + id + '"' + (state.spac ? " checked" : "") + ">스팩 포함</label>"; };
    var head = '<div class="sfilters glass" role="group" aria-label="통계 조건">' +
      (custom ? '<button type="button" class="wchip" id="s-win-reset" title="확대 해제">' + esc(winText(win[0], win[1])) + '<span aria-hidden="true">×</span><span class="sr">전체 기간으로</span></button>' : "") +
      '<label class="flabel"><span class="fl-t">기간</span><select class="sel" id="s-period" aria-label="기간" data-def="5y">' + (custom ? '<option value="custom" selected hidden data-s="' + esc(winText(win[0], win[1]).replace(/(^|~)20(\d\d)/g, "$1$2")) + '">' + esc(winText(win[0], win[1])) + "</option>" : "") +
      '<optgroup label="빠른 선택">' + opt("all", "전체 기간", custom ? "" : state.sPeriod) + opt("10y", "최근 10년", custom ? "" : state.sPeriod) + opt("5y", "최근 5년", custom ? "" : state.sPeriod) + opt("3y", "최근 3년", custom ? "" : state.sPeriod) + "</optgroup>" +
      '<optgroup label="연도별" data-grid="1">' + ys.map(function (y) { return opt(y, y + "년", custom ? "" : state.sPeriod); }).join("") + "</optgroup></select></label>" +
      (win ? '<b class="fl-rg">' + esc(winText(win[0], win[1])) + "</b>" : "") +
      '<div class="flabel"><span class="fl-t">단위</span>' + segBtns("data-u", [["year", "연"], ["quarter", "분기"], ["month", "월"]], unit) + "</div>" +
      boardSelect("s-board").replace("</select>", '<optgroup label="스팩"><option value="__spac" data-m="1" data-on="' + (state.spac ? 1 : 0) + '">스팩 포함</option></optgroup></select>')
        .replace(/(<option value=""[^>]*>)전체 시장</, "$1" + (state.spac ? "전체 시장+스팩" : "전체 시장") + "<") +
      '<span class="sw-d">' + spacSw("s-spac") + "</span></div>";
    var top = head + sfChips();
    if (!ys.length) { app.innerHTML = '<div class="content">' + top + '<div class="ledger"><div class="empty">상장 건이 없습니다.</div></div></div>'; bindStats(); return; }
    var wf = win[0], wt = win[1];
    statNow = { from: wf, to: wt, b0: bnd[0], b1: bnd[1] };
    var deals = all.filter(function (d) { var m = mIdx(listDate(d).slice(0, 7)); return m >= wf && m <= wt; });
    var keys = [];
    for (var mi = wf; mi <= wt; mi++) { var uk = unitKey(mKey(mi) + "-01", unit); if (keys[keys.length - 1] !== uk) keys.push(uk); }
    var many = keys.length > 8;
    var labels = keys.map(function (k) { return unitLabel(k, unit, many); });
    var idx = {};
    keys.forEach(function (k, i) { idx[k] = i; });
    var byK = keys.map(function () { return []; });
    deals.forEach(function (d) { var i = idx[unitKey(listDate(d), unit)]; if (i != null) byK[i].push(d); });
    var periodText = winText(wf, wt);

    var CW = app.clientWidth - tocW();   // 카드 영역 폭(PC는 왼쪽 목차 제외)
    var dc = deskCols(), W = dc ? deskColW(dc) : Math.max(300, Math.min(CW - 40, 1760)), H = W < 500 ? 240 : 280;
    var L = 48, R = 10, T = 24, B = 30, ih = H - T - B;
    var halfW = dc === 3 ? W : dc ? Math.floor((W - 24) / 2) : window.innerWidth >= 1300 ? Math.round((Math.min(CW, 1792) - 16) / 2) - 38 : W;

    // ---- 1) 시장별 상장 추이 (누적 막대)
    var isAmt = state.metric === "amount";
    var series = STAT_SERIES.filter(function (s) { return s.key !== "SPAC" || state.spac; });
    if (state.board) series = series.filter(function (s) { return s.key === state.board || (state.board === "KOSDAQ" && s.key === "KOSDAQ_TECH"); });   // 「코스닥」은 일반과 기술특례를 함께 봄
    var cell = byK.map(function (ds) {
      var o = {};
      series.forEach(function (s) { o[s.key] = 0; });
      ds.forEach(function (d) { var s = seriesOf(d); if (s in o) o[s] += isAmt ? (d.offer_amount || 0) / 1e8 : 1; });
      return o;
    });
    var tots = cell.map(function (o) { return series.reduce(function (a, s) { return a + o[s.key]; }, 0); });
    var top1 = isAmt ? niceMax(Math.max.apply(null, tots.concat([1]))) : niceCountMax(Math.max.apply(null, tots.concat([1])));
    var hLabels = keys.map(function (k) { return unitLabel(k, unit, false); });
    var svg1 = hbarSvg({ W: W, labels: hLabels, top: top1, aria: unitTitle(keys[0], unit) + "부터 시장별 상장 " + (isAmt ? "공모액" : "건수") + " 누적 가로 막대",
      fmt: function (v) { return isAmt ? jo(v) : int(Math.round(v)); },
      rows: cell.map(function (o, i) {
        return { segs: series.map(function (s) { return { v: o[s.key], css: s.css }; }), aria: unitTitle(keys[i], unit) + " " + byK[i].length + "건", lbl: tots[i] > 0 ? (isAmt ? jo(tots[i]) : int(tots[i])) : "",
          tip: "<b>" + unitTitle(keys[i], unit) + " 상장 " + byK[i].length + "건</b>" +
            series.slice().reverse().map(function (s) { return tipRow(s.css, s.label, isAmt ? jo(o[s.key]) + "원" : o[s.key] + "건"); }).join("") +
            (isAmt ? "" : tipRow("", "공모액", jo(byK[i].reduce(function (a, d) { return a + (d.offer_amount || 0); }, 0) / 1e8) + "원")) };
      }) });
    var legend1 = '<div class="legend">' + series.filter(function (s) { return !state.board || cell.some(function (o) { return o[s.key]; }); }).map(function (s) {
      var t = cell.reduce(function (a, o) { return a + o[s.key]; }, 0);
      return '<span><i style="background:' + s.css + '"></i>' + s.label + " " + (isAmt ? jo(t) + "원" : int(t) + "건") + "</span>";
    }).join("") + "</div>";
    // 시장 필터로 걸러져 0일 수밖에 없는 시장 열은 빼서, 해당 시장 상장이 없었던 것처럼 보이지 않게 합니다
    var mcols = !state.board ? [["KOSPI", "유가"], ["KOSDAQ", "코스닥 일반"], ["KOSDAQ_TECH", "기술특례"]] : state.board === "KOSDAQ" ? [["KOSDAQ", "코스닥 일반"], ["KOSDAQ_TECH", "기술특례"]] : [];
    var ncol1 = 1 + mcols.length + (state.spac ? 1 : 0) + 4;
    var tbl1 = table([unit === "year" ? "연도" : unit === "quarter" ? "분기" : "월", "상장"].concat(mcols.map(function (m) { return m[1]; })).concat(state.spac ? ["스팩"] : []).concat(["공모액", "수요예측 중앙값", "일반청약 중앙값", "상단 이상"]),
      keys.map(function (k, i) {
        var ds = byK[i], c = {};
        STAT_SERIES.forEach(function (s) { c[s.key] = 0; });
        ds.forEach(function (d) { c[seriesOf(d)]++; });
        var ns = ds.filter(function (d) { return !isSpac(d); });
        var im = median(ns.map(function (d) { return d.inst_demand_ratio; })), rm = median(ns.map(function (d) { return d.retail_ratio; }));
        return [unitTitle(k, unit), String(ds.length)].concat(mcols.map(function (m) { return String(c[m[0]]); })).concat(state.spac ? [String(c.SPAC)] : [])
          .concat([jo(ds.reduce(function (a, d) { return a + (d.offer_amount || 0); }, 0) / 1e8), im != null ? ratio(im, 0) : "-", rm != null ? ratio(rm, 0) : "-", pct0(upRate(ds))]);
      }).reverse(), Array.apply(null, Array(ncol1)).map(function (_, i) { return i + 1; }));

    // ---- 2) 경쟁률 중앙값 추이 (선)
    var LN = [{ key: "inst_demand_ratio", label: "수요예측", css: "var(--ln-inst)" }, { key: "retail_ratio", label: "일반청약", css: "var(--ln-retail)" }];
    var nOf = LN.map(function (s) { return byK.map(function (ds) { return ds.filter(function (d) { return !isSpac(d) && d[s.key] != null; }).length; }); });
    var baseN = byK.map(function (ds) { return ds.filter(function (d) { return !isSpac(d); }).length; });
    var enough = function (si, i) { return nOf[si][i] >= MIN_N && nOf[si][i] >= baseN[i] * 0.5; };   // 추출률 50% 미만이면 편향 우려
    var med = LN.map(function (s, si) { return byK.map(function (ds, i) { return enough(si, i) ? median(ds.filter(function (d) { return !isSpac(d); }).map(function (d) { return d[s.key]; })) : null; }); });
    var mx = Math.max.apply(null, med[0].concat(med[1]).filter(function (v) { return v != null; }).concat([1]));
    var top2 = niceMax(mx), W2 = W, H2 = H - 10, ih2 = H2 - T - B, band2 = (W2 - L - R) / keys.length;
    var svg2 = '<svg data-w="' + W2 + '" data-l="' + L + '" data-r="' + R + '" viewBox="0 0 ' + W2 + " " + H2 + '" role="img" aria-label="수요예측·일반청약 경쟁률 중앙값 추이">' +
      frame(W2, H2, L, R, T, B, top2, labels, function (v) { return int(Math.round(v)); });
    var px = function (i) { return L + band2 * i + band2 / 2; }, py = function (v) { return T + ih2 - (v / top2) * ih2; };
    LN.forEach(function (s, si) {
      var d = "", pen = false;
      med[si].forEach(function (v, i) {
        if (v == null) { pen = false; return; }
        d += (pen ? "L" : "M") + px(i).toFixed(1) + "," + py(v).toFixed(1); pen = true;
      });
      svg2 += '<path class="ln" style="stroke:' + s.css + '" d="' + d + '"/>';
    });
    keys.forEach(function (k, i) {
      var tipH = "<b>" + unitTitle(k, unit) + " 상장 (스팩 제외)</b>" + LN.map(function (s, si) { return tipRow(s.css, s.label + " 중앙값", (med[si][i] != null ? ratio(med[si][i], 0) : nOf[si][i] ? "표본 부족" : "-") + " (" + nOf[si][i] + "/" + baseN[i] + "건)"); }).join("");
      svg2 += colHit(L + band2 * i, T, band2, ih2, tipH, unitTitle(k, unit)) + '<line class="xh" x1="' + px(i) + '" x2="' + px(i) + '" y1="' + T + '" y2="' + (T + ih2) + '"/>' +
        LN.map(function (s, si) { var v = med[si][i]; return v == null ? "" : '<circle class="dot" style="fill:' + s.css + '" cx="' + px(i) + '" cy="' + py(v) + '" r="' + (keys.length > 30 ? 2.5 : 4) + '"/>'; }).join("") + "</g>";
    });
    LN.forEach(function (s, si) {
      for (var i = keys.length - 1; i >= 0; i--) if (med[si][i] != null) {
        svg2 += '<text class="vlabel" x="' + Math.min(px(i), W2 - R - 4) + '" y="' + (py(med[si][i]) + (dc && med[1 - si][i] != null && med[si][i] < med[1 - si][i] ? 18 : -9)) + '" text-anchor="end">' + s.label + " " + int(Math.round(med[si][i])) + "</text>";
        break;
      }
    });
    svg2 += "</svg>";
    var legend2 = '<div class="legend">' + LN.map(function (s) { return '<span><i class="ln-key" style="background:' + s.css + '"></i>' + s.label + " 경쟁률 중앙값</span>"; }).join("") + '<span class="fnote">값을 확보한 건이 ' + MIN_N + "건 미만이거나 상장 건의 절반 미만인 기간은 표시하지 않음</span></div>";

    // ---- 3) 밴드 대비 위치 비중 (100% 누적 막대)
    var pc = byK.map(function (ds) { var o = {}; POS.forEach(function (p) { o[p] = 0; }); ds.forEach(function (d) { var p = position(d); if (p) o[p]++; }); return o; });
    var svg3 = hbarSvg({ W: W, labels: hLabels, top: 100, aria: "밴드 대비 확정가 위치 비중", fmt: function (v) { return Math.round(v) + "%"; },
      rows: pc.map(function (o, i) {
        var n = POS.reduce(function (a, p) { return a + o[p]; }, 0);
        return { segs: POS.slice().reverse().map(function (p) { return { v: n ? o[p] / n * 100 : 0, css: "var(--pos-" + POS_KEY[p] + ")" }; }), aria: unitTitle(keys[i], unit) + " 확정 " + n + "건",
          tip: "<b>" + unitTitle(keys[i], unit) + " 확정 " + n + "건</b>" + (n ? POS.filter(function (p) { return o[p]; }).map(function (p) {
            return tipRow("var(--pos-" + POS_KEY[p] + ")", p, o[p] + "건 (" + Math.round(o[p] / n * 100) + "%)");
          }).join("") : "<div>밴드가 있는 확정 건 없음</div>") };
      }) });
    var posTot = {}; POS.forEach(function (p) { posTot[p] = pc.reduce(function (a, o) { return a + o[p]; }, 0); });
    var legend3 = '<div class="legend">' + POS.map(function (p) { return '<span><i style="background:var(--pos-' + POS_KEY[p] + ')"></i>' + p + " " + posTot[p] + "</span>"; }).join("") + "</div>";

    var dv = ["comp", "band", "commit"].indexOf(state.dView) >= 0 ? state.dView : "comp";
    var DSUB = { comp: "수요예측·일반청약 경쟁률 중앙값(스팩 제외)", band: "밴드가 있는 확정 건의 확정가 위치 비중", commit: "기관 배정 물량 중 의무보유확약 비율의 중앙값(스팩 제외)" };
    var demandPanel = '<section class="panel sg g-px wide" id="st-demand"><header><div><h2>수요예측 결과 추이</h2><p class="psub">기준: 상장일. ' + DSUB[dv] + "</p></div>" +
      segBtns("data-dv", [["comp", "경쟁률"], ["band", "밴드 위치"], ["commit", "확약"]], dv) + '</header><div class="pbody chart' + (dv === "comp" ? " zoomable" : "") + '">' +
      (dv === "comp" ? legend2 + svg2 : dv === "band" ? legend3 + svg3 : commitSvg(byK, keys, hLabels, unit, W)) + "</div></section>";
    var rest = "";
    if (!statFast) (function () {
    // ---- 기술특례 분석
    var tech = deals.filter(function (d) { return d.board === "KOSDAQ_TECH" && !isSpac(d); });
    var grp = {};
    tech.forEach(function (d) {
      var GR = { AAA: 0, AA: 1, A: 2, BBB: 3, BB: 4, B: 5 };
      var one = d.tech_grades && (/^단수평가/.test(d.tech_mode || "") || d.tech_grades.indexOf(",") < 0);   // 단수평가 표시 또는 등급 1개 → 모두 "단수"로 묶음
      var g = d.tech_grades ? (one ? "단수 " + bestGrade(d.tech_grades)
        : d.tech_grades.split(/\s*,\s*/).sort(function (a, b) { return (GR[a] || 9) - (GR[b] || 9); }).join("·")) : d.tech_track === "성장성 추천" ? "성장성 추천" : "등급 미확인";
      (grp[g] = grp[g] || []).push(d);
    });
    Object.keys(grp).forEach(function (g) {   // 1건뿐인 등급 조합은 묶어서 보여 줍니다
      if (grp[g].length < 2 && g.indexOf("·") > 0) { (grp["그 밖의 조합"] = grp["그 밖의 조합"] || []).push.apply(grp["그 밖의 조합"], grp[g]); delete grp[g]; }
    });
    var GRANK = { "AA·AA": 0, "AA·A": 1, "A·A": 2, "AA·BBB": 3, "A·BBB": 4 };
    var gradeRank = function (g) { return g in GRANK ? GRANK[g] : /단수/.test(g) ? 6 : g === "성장성 추천" ? 8 : g === "등급 미확인" ? 9 : g === "그 밖의 조합" ? 5.5 : 5; };
    gradeGroups = { grp: grp, period: periodText };
    var gkeys = Object.keys(grp).sort(function (a, b) { return gradeRank(a) - gradeRank(b) || grp[b].length - grp[a].length; });
    var gmax = Math.max.apply(null, gkeys.map(function (g) { return grp[g].length; }).concat([1]));
    var closeMed = function (ds) { var c = ds.map(function (d) { return d1Ret(d, "d1_close"); }).filter(isNum); return c.length >= MIN_N ? median(c) : null; };
    var closeN = function (ds) { return ds.map(function (d) { return d1Ret(d, "d1_close"); }).filter(isNum).length; };
    var gradeRows = gkeys.map(function (g) {
      var ds = grp[g], im = median(ds.map(function (d) { return d.inst_demand_ratio; }));
      return '<tr class="go" tabindex="0" data-grade="' + esc(g) + '"><td><span class="gtag">' + esc(g) + ' <span class="gchev" aria-hidden="true">›</span></span></td><td class="num">' + ds.length + '</td><td class="bar-cell"><div class="hbar t" style="width:' + (ds.length / gmax * 100).toFixed(1) + '%"></div></td><td class="num">' +
        lowN(ds.length, im != null ? ratio(im, 0) : "-") + '</td><td class="num">' + lowN(ds.length, pct0(upRate(ds))) + '</td><td class="num">' + lowN(closeN(ds), sgnPct(closeMed(ds))) + "</td></tr>";
    }).join("");
    var routes = {};
    tech.forEach(function (d) { var r = d.tech_track || "기타"; routes[r] = (routes[r] || 0) + 1; });
    var nonTechKq = deals.filter(function (d) { return d.board === "KOSDAQ" && !isSpac(d); });
    var cmp = [["기술특례", tech], ["코스닥 일반", nonTechKq]].map(function (r) {
      var ds = r[1], im = median(ds.map(function (d) { return d.inst_demand_ratio; })), am = median(ds.map(function (d) { return d.offer_amount; }));
      return '<div><span class="k">' + r[0] + '</span><span class="v">' + (im != null ? Math.round(im) + "<small>:1</small>" : "-") +
        '</span><span class="s">상단 이상 ' + pct0(upRate(ds)) + ", 종가 " + sgnPct(closeMed(ds)) + ", 공모액 중앙값 " + (am != null ? jo(am / 1e8) : "-") + "</span></div>";
    }).join("");
    var techPanel = '<section class="panel tech sg g-tc wide" id="st-tech"><header><div><h2>기술특례 분석</h2>' + "</div></header>" +
      '<div class="pbody">' + (tech.length ? '<div class="cmp">' + cmp + "</div>" +
        '<div class="routes">' + Object.keys(routes).sort(function (a, b) { return routes[b] - routes[a]; }).map(function (r) { return '<span class="chip-s">' + esc(r) + " <b>" + routes[r] + "</b></span>"; }).join("") + "</div>" +
        '<div class="scroll"><table class="mini grades"><thead><tr><th>평가 등급</th><th class="num">건수</th><th class="bar-cell"><span class="sr">건수 막대</span></th><th class="num">수요예측</th><th class="num">상단 이상</th><th class="num">종가</th></tr></thead><tbody>' + gradeRows + "</tbody></table></div>" +
        '<p class="snote">기준: 상장일. 경쟁률과 종가 수익률(공모가 대비)은 중앙값입니다. 5건 미만은 비우고 5~9건은 흐리게 표시합니다. 1건뿐인 등급 조합은 「그 밖의 조합」으로 묶었습니다. 등급을 누르면 해당 회사 목록이 열립니다.</p>'
        : '<div class="empty">선택한 조건에 기술특례 상장 건이 없습니다.</div>') + "</div></section>";

    // ---- 업종별 현황(스팩 제외)
    var sg = {};
    deals.forEach(function (d) { if (!isSpac(d) && d.sector) (sg[d.sector] = sg[d.sector] || []).push(d); });
    var skeys = Object.keys(sg).sort(function (a, b) { return sg[b].length - sg[a].length; });
    var smax = Math.max.apply(null, skeys.map(function (k) { return sg[k].length; }).concat([1]));
    var sectorRows = skeys.map(function (k) {
      var ds = sg[k], im = median(ds.map(function (d) { return d.inst_demand_ratio; }));
      var amt = ds.reduce(function (a, d) { return a + (d.offer_amount || 0); }, 0);
      return '<tr class="go" tabindex="0" data-sec="' + esc(k) + '"><td>' + esc(k) + '</td><td class="num">' + ds.length + '</td><td class="bar-cell"><div class="hbar" style="width:' + (ds.length / smax * 100).toFixed(1) + '%"></div></td><td class="num">' + eok(amt) +
        '</td><td class="num">' + lowN(ds.length, im != null ? ratio(im, 0) : "-") + '</td><td class="num">' + lowN(ds.length, pct0(upRate(ds))) + '</td><td class="num">' + lowN(closeN(ds), sgnPct(closeMed(ds))) + "</td></tr>";
    }).join("");
    var sectorPanel = '<section class="panel sectors sg g-ov" id="st-sector"><header><div><h2>업종별 현황</h2>' + "</div></header>" +
      '<div class="pbody">' + (skeys.length ? '<div class="scroll"><table class="mini sect"><thead><tr><th>업종</th><th class="num">건수</th><th class="bar-cell"><span class="sr">막대</span></th><th class="num">공모액(억)</th><th class="num">수요예측</th><th class="num">상단 이상</th><th class="num">종가</th></tr></thead><tbody>' + sectorRows + "</tbody></table></div>" +
        '<p class="snote">기준: 상장일. 업종을 누르면 그 업종으로 표본을 좁힙니다. 종가는 공모가 대비 상장일 종가 수익률 중앙값입니다. 5건 미만은 비우고 5~9건은 흐리게 표시합니다.</p>'
        : '<div class="empty">선택한 조건에 상장 건이 없습니다.</div>') + "</div></section>";
    var acp = acPanels(wf, wt, unit);
    rest = '<div class="stack">' + sectorPanel + shPanel(wf, wt) + valPanel(deals) +
      afterPanel(byK, keys, labels, unit, W, H) + bucketPanel(deals) + uwPanel(deals, wf, wt) + schedPanel(wf, wt, W, H) + acp.amend + techPanel + floatPanel(deals, periodText, W, halfW, H) + acp.fee + "</div>";
    })();
    if (state.sTab === "fl") state.sTab = "ac";
    var stab = STAT_TABS.some(function (t) { return t[0] === state.sTab; }) ? state.sTab : "kp";
    var stabs = '<div class="stabs" role="tablist" aria-label="통계 분류">' + STAT_TABS.map(function (t) {
      return '<button type="button" role="tab" data-st="' + t[0] + '" aria-selected="' + (t[0] === stab) + '">' + t[1] + "</button>"; }).join("") + "</div>";
    var sq = state.sWin ? "cust" : ["3y", "5y", "10y", "all"].indexOf(state.sPeriod) >= 0 ? state.sPeriod : "cust";
    var srg = scoreRanges(), kpTxt = srg.cur ? srg.Y + "년 누적 · 전년 동기 대비" : srg.Y + "년 · " + srg.PY + "년 대비";
    var perTxt = periodText + (state.board ? " · " + BOARD_SHORT[state.board] : "") + (state.spac ? " · 스팩 포함" : "");
    var tabName = "핵심 지표"; stab = "kp";
    setStatsHtml('<div class="content stat-page" data-st="' + stab + '">' + plabelHtml(tabName, perTxt, kpTxt).replace('<span class="pl-per">' + esc(perTxt), '<span class="pl-per">' + esc(stab === "kp" ? kpTxt : perTxt)) + top +
      '<div class="stabs-row"><div class="stabs-w st-tw">' + stabs + "</div>" + psegHtml([["3y", "3년"], ["5y", "5년"], ["10y", "10년"], ["all", "전체"], ["cust", "연도"]], sq, "통계") + lsBtnHtml("통계") + "</div>" + scorePanel() +
      '<section class="panel sg g-ov wide" id="st-trend"><header><div><h2>' + (unit === "year" ? "연도별" : unit === "quarter" ? "분기별" : "월별") + " 상장 추이</h2>" + "</div>" +
      segBtns("data-m", [["count", "건수"], ["amount", "공모액"]], isAmt ? "amount" : "count") + '</header><div class="pbody chart">' + legend1 + svg1 +
      '<details class="tv"><summary>표로 보기</summary>' + tbl1 + "</details></div></section>" +
      demandPanel +
      (statFast ? '<div class="keep"></div>' : rest) + "</div>");
    bindStats();
    bindChart();
  }
  // 제스처 중에는 그래프 상자(.zoomable)를 DOM에서 떼지 않고 안쪽만 바꿉니다(포인터 캡처 유지).
  function patchNode(o, n) {
    if (n.classList && n.classList.contains("keep")) return;   // 제스처 중에는 그대로 둠
    if (o.classList && o.classList.contains("zoomable")) { o.innerHTML = n.innerHTML; return; }
    if (!o.querySelector || !o.querySelector(".zoomable") || o.childNodes.length !== n.childNodes.length || o.tagName !== n.tagName) {
      o.replaceWith(n); return;
    }
    var oc = Array.prototype.slice.call(o.childNodes), nc = Array.prototype.slice.call(n.childNodes);
    for (var i = 0; i < oc.length; i++) patchNode(oc[i], nc[i]);
    if (n.attributes) Array.prototype.forEach.call(n.attributes, function (a) { o.setAttribute(a.name, a.value); });
  }
  function setStatsHtml(html) {
    var old = app.firstElementChild;
    var t = document.createElement("div");
    t.innerHTML = html;
    cardsLayout(t.firstElementChild, STAT_ORDER, STAT_WIDE, "통계", STAT_ROWS);
    if (statLive && old && old.querySelector(".zoomable")) patchNode(old, t.firstElementChild);
    else { app.innerHTML = ""; app.appendChild(t.firstElementChild); }
  }

  function autoUnit(p) {
    if (/^\d{4}$/.test(p)) return "month";
    if (p === "3y") return "quarter";
    return "year";
  }
  function bindStats() {
    addStatX(app);
    bindToc();
    app.querySelectorAll(".xh .xb[data-x]").forEach(function (b) { b.addEventListener("click", function () { exportPanel(b.dataset.x, b.closest("section.panel")); }); });
    if (!(document.activeElement && document.activeElement.id === "g-q")) bindGsearch();
    enhanceSelects(app);
    var pe = document.getElementById("s-period");
    if (pe) pe.addEventListener("change", function (e) {
      if (e.target.value === "custom") return;
      state.sWin = null; state.sPeriod = e.target.value; state.sUnit = autoUnit(state.sPeriod); persist(); renderStats();
    });
    var wr = document.getElementById("s-win-reset");
    if (wr) wr.addEventListener("click", resetWin);
    var bs = document.getElementById("s-board");
    if (bs) bs.addEventListener("change", function (e) {
      if (e.target.value === "__spac") state.spac = !state.spac;   // 휴대폰: 시장 목록 맨 아래 '스팩 포함' 켜고 끄기
      else state.board = e.target.value;
      persist(); renderStats();
    });
    app.querySelectorAll(".s-spac").forEach(function (sp) {
      sp.addEventListener("change", function (e) { state.spac = e.target.checked; persist(); renderStats(); });
    });
    app.querySelectorAll("[data-u]").forEach(function (b) {
      b.addEventListener("click", function () { state.sUnit = b.dataset.u; persist(); renderStats(); });
    });
    app.querySelectorAll("[data-m]").forEach(function (b) {
      b.addEventListener("click", function () { state.metric = b.dataset.m; persist(); renderStats(); });
    });
    // 탭, 핵심 지표 행, 표본 칩(제스처 중에도 새로 그려지므로 매번 묶음)
    app.querySelectorAll(".pseg [data-sq]").forEach(function (b) {
      b.addEventListener("click", function () {
        var q = b.dataset.sq;
        if (q === "cust") { cfShow(); return; }
        state.sWin = null; state.sPeriod = q; state.sUnit = autoUnit(q); persist(); renderStats();
      });
    });
    var lsb = app.querySelector(".lsbtn");
    if (lsb) lsb.addEventListener("click", function () { if (statPartial) statFill(); cfShow(true); });
    app.querySelectorAll(".stabs button[data-st]").forEach(function (b) {
      b.addEventListener("click", function () { setStatTab(b.dataset.st); stabsJump(app.querySelector(".stat-page"), 90); });
    });
    var onAct = function (el, fn) {
      el.addEventListener("click", fn);
      el.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fn(); } });
    };
    app.querySelectorAll("tr[data-go]").forEach(function (tr) { onAct(tr, function () { var g = tr.dataset.go.split("|"); statGo(g[0], g[1]); }); });
    app.querySelectorAll(".sfc").forEach(function (b) {
      b.addEventListener("click", function () { var f = sfList().slice(); f.splice(+b.dataset.sfx, 1); state.sF = f; persist(); renderStats(); });
    });
    var sfc = document.getElementById("sf-clear");
    if (sfc) sfc.addEventListener("click", function () { state.sF = []; persist(); renderStats(); });
    if (statFast) return;   // 아래 표들은 그대로 두었으므로 다시 묶지 않음
    app.querySelectorAll("[data-bk]").forEach(function (b) { b.addEventListener("click", function () { state.bKey = b.dataset.bk; persist(); renderStats(); }); });
    app.querySelectorAll("[data-act]").forEach(function (b) { b.addEventListener("click", function () { state.acTag = b.dataset.act; persist(); renderStats(); }); });
    app.querySelectorAll("[data-dv]").forEach(function (b) { b.addEventListener("click", function () { state.dView = b.dataset.dv; persist(); renderStats(); }); });
    app.querySelectorAll("[data-vv]").forEach(function (b) { b.addEventListener("click", function () { state.vView = b.dataset.vv; persist(); renderStats(); }); });
    app.querySelectorAll("[data-fb]").forEach(function (b) { b.addEventListener("click", function () { state.feeBy = b.dataset.fb; persist(); renderStats(); }); });
    shBind(onAct);
    var fsc = document.getElementById("s-feesc");
    if (fsc) fsc.addEventListener("change", function () { state.feeSc = fsc.value; persist(); renderStats(); });
    app.querySelectorAll("tr[data-fee]").forEach(function (tr) {
      onAct(tr, function () {
        var nx = tr.nextElementSibling, open = !(nx && nx.classList.contains("fxd")), r = feeRows[tr.dataset.fee];
        tr.setAttribute("aria-expanded", open ? "true" : "false");
        if (!open) nx.remove();
        else if (r) tr.insertAdjacentHTML("afterend", '<tr class="fxd"><td colspan="' + tr.children.length + '">' + feeDealsHtml(r[0], r[1]) + "</td></tr>");
      });
    });
    app.querySelectorAll("[data-ftk]").forEach(function (b) { b.addEventListener("click", function () { state.feeTk = b.dataset.ftk; persist(); renderStats(); }); });
    app.querySelectorAll("[data-vb]").forEach(function (b) { b.addEventListener("click", function () { state.vBy = b.dataset.vb; persist(); renderStats(); }); });
    app.querySelectorAll("[data-uv]").forEach(function (b) { b.addEventListener("click", function () { state.uView = b.dataset.uv; persist(); renderStats(); }); });
    app.querySelectorAll("tr[data-sec]").forEach(function (tr) { onAct(tr, function () { sfAdd("sec", tr.dataset.sec); renderStats(); window.scrollTo(0, 0); }); });
    app.querySelectorAll("[data-l]").forEach(function (b) {
      b.addEventListener("click", function () { state.league = b.dataset.l; persist(); renderStats(); });
    });
    app.querySelectorAll("[data-fs]").forEach(function (b) {
      b.addEventListener("click", function () { state.fSeg = b.dataset.fs; persist(); renderStats(); });
    });
    app.querySelectorAll("[data-fk]").forEach(function (b) {
      b.addEventListener("click", function () { state.fKey = b.dataset.fk; persist(); renderStats(); });
    });
    // 주관사 행 → 딜 목록(주관사 검색, 상장 건)
    app.querySelectorAll("tr[data-uw]").forEach(function (tr) {
      var go = function () {
        state.q = tr.dataset.uw; state.status = "completed"; state.year = ""; persist();
        view = null; goPath("/");
      };
      tr.addEventListener("click", go);
      tr.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
    });
  }

  // ---------------------------------------------------------------- 통계 핀치 확대·축소(실시간)
  var COARSE = !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
  var MIN_SPAN = 6;   // 최소 6개월
  var statLive = false, statFast = false, liveFrame = 0, statPartial = false, statFillT = 0;
  // 통계에 들어올 때는 핵심 지표 탭이므로, 보이는 윗부분만 먼저 그리고 다른 탭 카드는 잠시 뒤 쉬는 틈에 채움(탭 전환 버벅임 줄이기, 2026-12-07)
  function statEnter() {
    clearTimeout(statFillT);
    if (state.sTab !== "kp") { renderStats(); return; }
    statFast = true; statPartial = true;
    try { renderStats(); } finally { statFast = false; }
    statFillT = setTimeout(function () {
      var go = function () { statFill(); };
      if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 900 }); else go();
    }, 350);
  }
  function statFill() {
    clearTimeout(statFillT); statFillT = 0;
    if (!statPartial) return;
    statPartial = false;
    if (view === "stats" && app.querySelector(".stat-page")) { var y = window.scrollY; renderStats(); if (window.scrollY !== y) window.scrollTo(0, y); }
  }
  function resetWin() { state.sWin = null; state.sPeriod = "5y"; state.sUnit = "year"; persist(); hideTip(); statLive = false; renderStats(); }
  // 창 적용: final이면 단위 경계에 맞추고 저장, 아니면 다음 프레임에 그래프만 갱신
  function applyWin(f, t, final) {
    var n = statNow;
    if (!n) return;
    var full = n.b1 - n.b0 + 1, span = Math.max(MIN_SPAN, Math.min(full, Math.round(t - f + 1)));
    f = Math.round(f);
    f = Math.max(n.b0, Math.min(f, n.b1 - span + 1)); t = f + span - 1;
    var unit = pickUnit(span);
    if (final) { var sw = snapWin(f, t, unit); f = Math.max(n.b0, sw[0]); t = Math.min(n.b1, sw[1]); }
    if (span >= full || (f <= n.b0 && t >= n.b1)) { state.sWin = null; state.sPeriod = "all"; state.sUnit = "year"; }
    else { state.sWin = { from: mKey(f), to: mKey(t) }; state.sPeriod = "custom"; state.sUnit = unit; }
    if (final) {
      cancelAnimationFrame(liveFrame); liveFrame = 0;
      persist(); statLive = true; renderStats(); statLive = false;
      return;
    }
    if (!liveFrame) liveFrame = requestAnimationFrame(function () { liveFrame = 0; statLive = statFast = true; renderStats(); statLive = statFast = false; });
  }
  function plotGeom(z, clientX) {   // 화면 x → 플롯 안 비율(0~1), 플롯 폭(px)
    var svg = z.querySelector("svg"), r = svg.getBoundingClientRect();
    var W = +svg.dataset.w || r.width, L = +svg.dataset.l || 0, R = +svg.dataset.r || 0;
    var px = r.width * (W - L - R) / W, x0 = r.left + r.width * L / W;
    return { f: Math.max(0, Math.min(1, (clientX - x0) / px)), px: px };
  }
  (function () {
    var ptr = {}, g = null, lastTap = 0, lastX = 0;
    function zoneOf(e) { return e.target.closest ? e.target.closest(".zoomable") : null; }
    function pts() { return Object.keys(ptr).map(function (k) { return ptr[k]; }); }
    function startPinch(z, ids) {
      ids.forEach(function (id) { try { z.setPointerCapture(id); } catch (err) { /* 무시 */ } });
      var p = pts(), a = p[0], b = p[1], cx = (a.x + b.x) / 2, geo = plotGeom(z, cx), n = statNow;
      g = { mode: "pinch", z: z, from0: n.from, span0: n.to - n.from + 1, d0: Math.max(24, Math.abs(a.x - b.x)), c0: n.from + geo.f * (n.to - n.from + 1) };
      hideTip();
    }
    function startPan(z, x) {
      var n = statNow;
      g = { mode: "pan", z: z, from0: n.from, span0: n.to - n.from + 1, x0: x, px: plotGeom(z, x).px, moved: false };
    }
    app.addEventListener("pointerdown", function (e) {
      if (view !== "stats" || !statNow) return;
      var z = zoneOf(e);
      if (!z || (e.pointerType === "mouse" && e.button !== 0)) return;
      ptr[e.pointerId] = { x: e.clientX, y: e.clientY };
      var n = pts().length;
      if (n === 2) { startPinch(z, Object.keys(ptr).map(Number)); return; }
      if (n === 1) {
        var now = Date.now();
        if (now - lastTap < 320 && Math.abs(e.clientX - lastX) < 24 && state.sWin) { lastTap = 0; ptr = {}; g = null; resetWin(); return; }
        lastTap = now; lastX = e.clientX;
        if (state.sWin) { try { z.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ } startPan(z, e.clientX); }
      }
    });
    app.addEventListener("pointermove", function (e) {
      if (!ptr[e.pointerId]) return;
      ptr[e.pointerId].x = e.clientX; ptr[e.pointerId].y = e.clientY;
      if (!g) return;
      if (g.mode === "pinch" && pts().length >= 2) {
        var p = pts(), d = Math.max(8, Math.abs(p[0].x - p[1].x)), cx = (p[0].x + p[1].x) / 2;
        var span = Math.max(MIN_SPAN, g.span0 * g.d0 / d), f = plotGeom(g.z, cx).f;
        applyWin(g.c0 - f * span, g.c0 - f * span + span - 1, false);   // 손가락 사이 지점이 같은 날짜에 머물도록
      } else if (g.mode === "pan") {
        var dx = e.clientX - g.x0;
        if (!g.moved && Math.abs(dx) < 6) return;
        g.moved = true; lastTap = 0; hideTip();
        var shift = -dx / g.px * g.span0;
        applyWin(g.from0 + shift, g.from0 + shift + g.span0 - 1, false);
      }
    });
    function up(e) {
      if (!ptr[e.pointerId]) return;
      delete ptr[e.pointerId];
      if (!g) return;
      var left = pts().length;
      if (g.mode === "pinch" && left >= 2) return;
      var done = g; g = null;
      if (done.mode === "pinch" || done.moved) applyWin(statNow.from, statNow.to, true);
      if (done.mode === "pinch" && left === 1 && state.sWin) {   // 한 손가락이 남으면 이어서 이동
        var k = Object.keys(ptr)[0]; startPan(done.z, ptr[k].x);
      }
    }
    app.addEventListener("pointerup", up);
    app.addEventListener("pointercancel", up);
    // 컴퓨터: 트랙패드 핀치(ctrl+wheel)·Ctrl+스크롤 확대, 가로 스크롤 이동 — 즉시 반영, 멈추면 단위 경계에 맞춤
    var wheelTimer = 0;
    app.addEventListener("wheel", function (e) {
      if (view !== "stats" || !statNow) return;
      var z = zoneOf(e);
      if (!z) return;
      var n = statNow, span = n.to - n.from + 1;
      if (e.ctrlKey) {
        e.preventDefault();
        var geo = plotGeom(z, e.clientX), c = n.from + geo.f * span, ns = Math.max(MIN_SPAN, span * Math.exp(e.deltaY * 0.004));
        applyWin(c - geo.f * ns, c - geo.f * ns + ns - 1, false);
      } else if (state.sWin && Math.abs(e.deltaX) > Math.abs(e.deltaY) && Math.abs(e.deltaX) > 1) {
        e.preventDefault();
        var sh = e.deltaX / plotGeom(z, e.clientX).px * span;
        applyWin(n.from + sh, n.to + sh, false);
      } else return;
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(function () { applyWin(statNow.from, statNow.to, true); }, 220);
    }, { passive: false });
  })();

  // ---------------------------------------------------------------- 기술특례 바이오 (케이스 스터디)
  // data/biotech.json: 2005년 이후 기술특례 신약개발사 71개사(상장 예정 1곳 포함)의 상장 당시 증권신고서 정리와 상장예비심사 청구 건(승인·철회·미승인)
  var bio = null, bioByDeal = {}, bioByName = {};
  var bioState = { q: "", tab: "rv" };
  function bioIndex() {
    bioByDeal = {}; bioByName = {};
    if (!bio) return;
    bio.companies.forEach(function (c) {
      bioByName[c.n] = c;
      c.cdeals = (c.deals || []).filter(function (x) { return /L\/O|플랫폼|옵션|공동/.test(x.dir || ""); });   // 계약 = L/O + 공동연구·공동개발
      c.nco = c.cdeals.length;
    });
    bioLink();
    bio.companies.forEach(function (c) { (c.deal_ids || []).forEach(function (id) { bioByDeal[id] = c; }); });
  }
  // 바이오 자료에 공모 건이 연결되지 않은 회사는 법인명으로 딜을 찾아 잇습니다((주), 주식회사 표기와 띄어쓰기는 무시).
  function bioLink() {
    if (!data || !data.deals) return;
    var key = function (s) { return String(s || "").replace(/\(주\)|㈜|주식회사|\s/g, ""); };
    var have = {}, byNm = {};
    data.deals.forEach(function (d) { have[d.deal_id] = 1; var k = key(name(d)); (byNm[k] = byNm[k] || []).push(d); });
    bio.companies.forEach(function (c) {
      var ids = (c.deal_ids || []).filter(function (id) { return have[id]; });
      if (c.deal_id && have[c.deal_id] && ids.indexOf(c.deal_id) < 0) ids.unshift(c.deal_id);
      if (!ids.length) {
        var xs = (byNm[key(c.n)] || []).slice().sort(function (a, b) { return (a.first_filing_dt || "") < (b.first_filing_dt || "") ? 1 : -1; });
        var main = xs.filter(function (d) { return d.status === "completed"; })[0] || xs.filter(function (d) { return d.status !== "withdrawn"; })[0] || xs[0];
        if (main) ids = [main.deal_id].concat(xs.filter(function (d) { return d !== main; }).map(function (d) { return d.deal_id; }));
      }
      c.deal_ids = ids;
      if (!(c.deal_id && have[c.deal_id])) c.deal_id = ids[0] || null;
    });
  }
  var BIO_RES = [
    { key: "승인", css: "var(--bar)" },
    { key: "철회", css: "var(--mk-tech)" },
    { key: "미승인", css: "var(--pos-over)" }
  ];
  var BIO_GRP = [
    { key: "L/O 있음 · 2상 이상", css: "var(--mk-ks)" },
    { key: "L/O 있음 · 2상 미만", css: "var(--mk-kq)" },
    { key: "L/O 없음 · 2상 이상", css: "var(--mk-tech)" },
    { key: "L/O 없음 · 2상 미만", css: "var(--mk-spac)" },
    { key: "확인 못함", css: "var(--faint)" }
  ];
  var BIO_ERAS = [["2005–13", 2005, 2013], ["2014–16", 2014, 2016], ["2017–19", 2017, 2019], ["2020–21", 2020, 2021], ["2022–23", 2022, 2023], ["2024–26", 2024, 2026]];
  function bioYears() {
    var ys = bio.attempts.map(function (a) { return a.y; });
    var y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys), out = [];
    for (var y = y0; y <= y1; y++) out.push(y);
    return out;
  }
  function bioGroup(a) { return a.group || "확인 못함"; }
  function nameList(xs, fmt) {
    if (!xs.length) return "";
    var shown = xs.slice(0, 14).map(fmt || function (a) { return a.name; });
    return '<div class="tnames">' + esc(shown.join(", ")) + (xs.length > 14 ? " 외 " + (xs.length - 14) + "곳" : "") + "</div>";
  }
  // 연도별 누적 막대 (막대마다 회사 이름이 담긴 툴팁)
  function bioStack(o) {
    var years = o.years, W = o.W, H = o.H, L = 34, R = 8, T = 22, B = 30, ih = H - T - B;
    var cells = years.map(function (y) {
      var m = {};
      o.series.forEach(function (s) { m[s.key] = []; });
      o.items.forEach(function (it) { if (it.y === y && m[it.k]) m[it.k].push(it.x); });
      return m;
    });
    var tots = cells.map(function (m) { return o.series.reduce(function (a, s) { return a + m[s.key].length; }, 0); });
    var top = o.max || niceCountMax(Math.max.apply(null, tots.concat([1])));
    var band = (W - L - R) / years.length, bw = Math.min(28, band * 0.66);
    var svg = '<svg data-w="' + W + '" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(o.aria) + '">' +
      frame(W, H, L, R, T, B, top, years.map(String), function (v) { return int(Math.round(v)); });
    cells.forEach(function (m, i) {
      var x = L + band * i + (band - bw) / 2, acc = 0, segs = "", shown = o.series.filter(function (s) { return m[s.key].length; });
      shown.forEach(function (s, j) {
        var h = (m[s.key].length / top) * ih, y = T + ih - acc - h, gap = j > 0 ? 2 : 0;
        segs += j === shown.length - 1
          ? '<path class="seg-r" fill="' + s.css + '" d="' + barPath(x, y, bw, Math.max(0, h - gap), 3) + '"/>'
          : '<rect class="seg-r" fill="' + s.css + '" x="' + x + '" y="' + y + '" width="' + bw + '" height="' + Math.max(0, h - gap) + '"/>';
        acc += h;
      });
      var tipH = "<b>" + years[i] + "년 " + o.unit + " " + tots[i] + "건" + (o.extra ? o.extra(m, tots[i]) : "") + "</b>" +
        (tots[i] ? o.series.filter(function (s) { return m[s.key].length; }).map(function (s) {
          return tipRow(s.css, s.key, m[s.key].length + "건") + nameList(m[s.key], o.fmt);
        }).join("") : "<div>" + o.unit + " 건 없음</div>");
      var lbl = o.label && tots[i] && band >= 30 ? o.label(m, tots[i]) : "";
      svg += colHit(L + band * i, T, band, ih, tipH, years[i] + "년 " + tots[i] + "건") + segs +
        (lbl ? '<text class="vlabel" x="' + (x + bw / 2) + '" y="' + (T + ih - (tots[i] / top) * ih - 6) + '" text-anchor="middle">' + lbl + "</text>" : "") + "</g>";
    });
    return svg + "</svg>";
  }
  function bioLegend(series, items) {
    return '<div class="legend">' + series.map(function (s) {
      var n = items ? items.filter(function (it) { return it.k === s.key; }).length : null;
      return '<span><i style="background:' + s.css + '"></i>' + esc(s.key) + (n != null ? " " + n : "") + "</span>";
    }).join("") + "</div>";
  }
  // ---------------------------------------------------------------- 일정 (공모 일정 · 최근 공시 · 예심 현황)
  function isoOf(dt) { return dt.getFullYear() + "-" + ("0" + (dt.getMonth() + 1)).slice(-2) + "-" + ("0" + dt.getDate()).slice(-2); }
  function dOf(s) { var p = s.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(s, n) { var t = dOf(s); t.setDate(t.getDate() + n); return isoOf(t); }
  function addMonths(s, n) { var t = dOf(s); t.setMonth(t.getMonth() + n); return isoOf(t); }
  function daysBetween(a, b) { return Math.round((dOf(b) - dOf(a)) / 864e5); }
  function todayIso() { return isoOf(new Date()); }
  var WD = ["일", "월", "화", "수", "목", "금", "토"];
  function mdw(s) { var t = dOf(s); return (t.getMonth() + 1) + "." + t.getDate() + " (" + WD[t.getDay()] + ")"; }
  function md(s) { var t = dOf(s); return (t.getMonth() + 1) + "." + t.getDate(); }
  // "2026년 12월 14일 ~ 2026년 12월 15일", "2026.12.14 ~ 12.15" 같은 원문 기일을 ISO 날짜 배열로
  function kdates(raw) {
    if (!raw) return [];
    var out = [], y = null, m, re = /(?:(\d{4})\s*[년.\-]\s*)?(\d{1,2})\s*[월.\-]\s*(\d{1,2})\s*일?/g;
    while ((m = re.exec(raw))) {
      if (m[1]) y = +m[1];
      if (!y) continue;
      var mo = +m[2], da = +m[3];
      if (mo < 1 || mo > 12 || da < 1 || da > 31) continue;
      out.push(y + "-" + ("0" + mo).slice(-2) + "-" + ("0" + da).slice(-2));
    }
    return out;
  }
  function bizStart(today, n) {      // 오늘 포함 최근 n영업일(주말 제외)의 첫날
    var t = dOf(today), k = 0;
    while (true) { if (t.getDay() !== 0 && t.getDay() !== 6) { k++; if (k >= n) break; } t.setDate(t.getDate() - 1); }
    return isoOf(t);
  }
  var EV_ORDER = { "수요예측": 0, "청약": 1, "납입": 2, "상장": 3, "철회": 4 };
  // 상장일: 실적보고서 확정 > 예정일(38커뮤니케이션·KIND) > 납입일+N영업일 예상
  // 상장일 출처 설명: 예정(38커뮤니케이션·KIND) 또는 예상(납입일 + N영업일)
  function lstNote(d) {
    if (d.listing_sched) return (d.listing_src === "KIND" ? "KIND 공모기업 진행현황" : "38커뮤니케이션") + " 예정일";
    if (d.listing_est) return "예상 · 납입일 + " + (d.listing_est_days || 4) + "영업일";
    return "";
  }
  function retailNote(d) { return d.retail_src === "38" ? "38커뮤니케이션 집계" : (d.retail_count ? int(d.retail_count) + "건" : ""); }
  // 일정 화면에는 「예정」을 붙이지 않습니다(2026-12-11). 「예상」(납입일 + N영업일 계산)만 남깁니다
  function lqShow(q) { return q === "예정" ? "" : q; }
  function lstOf(d) {
    if (d.listing_dt) return { dt: d.listing_dt, q: "" };
    if (d.listing_sched) return { dt: d.listing_sched, q: "예정" };
    if (d.listing_est) return { dt: d.listing_est, q: "예상" };
    return { dt: null, q: "" };
  }
  function calEvents() {
    var ev = [];
    data.deals.forEach(function (d) {
      if (d.is_ipo_candidate !== 1) return;
      if (d.status === "withdrawn") { if (d.withdrawn_dt) ev.push({ k: "철회", a: d.withdrawn_dt, b: d.withdrawn_dt, d: d }); return; }   // 공모 철회: 철회신고서 제출일에 회색 점
      if (d.demand_start) ev.push({ k: "수요예측", a: d.demand_start, b: d.demand_end || d.demand_start, d: d });
      var s = kdates(d.subscription_raw);
      if (s.length) ev.push({ k: "청약", a: s[0], b: s[s.length - 1] >= s[0] ? s[s.length - 1] : s[0], d: d });
      var p = kdates(d.payment_raw);
      if (p.length) ev.push({ k: "납입", a: p[0], b: p[0], d: d });
      var lq = lstOf(d);
      if (lq.dt) ev.push({ k: "상장", a: lq.dt, b: lq.dt, d: d, q: lqShow(lq.q) });
    });
    return ev;
  }
  function rvApproved(r) { return /승인/.test(r.r || "") && !/미승인/.test(r.r || ""); }
  function rvKind(r) {
    var x = r.r || "";
    if (!r.d || /접수/.test(x)) return "pending";
    if (/미승인/.test(x)) return "rejected";
    if (/심사 철회/.test(x)) return "withdrawn";
    return rvApproved(r) || /공모 철회|상장 철회/.test(x) ? "approved" : "other";
  }
  function rvIpo(r) { return /신규상장/.test(r.t || "") && !/스팩/.test(r.n || ""); }
  function nmLink(id, nm) { return id ? '<a class="nm" href="#/deal/' + encodeURIComponent(id) + '">' + esc(nm) + "</a>" : '<span class="nm">' + esc(nm) + "</span>"; }
  function spText(s) {
    if (!s) return '<span class="dim">-</span>';
    return nhFirst(s.split(/\s*,\s*/)).map(function (x) { return x.indexOf(FOCUS_NAME) >= 0 ? '<b class="focus-t">' + esc(uwShort(x)) + "</b>" : esc(uwShort(x)); }).join(", ");
  }
  // 좁은 표용: 주관사가 3곳 이상이면 첫 곳만 쓰고 "외 N"
  function spTextShort(s) {
    var a = s ? nhFirst(s.split(/\s*,\s*/).filter(Boolean)) : [];
    return a.length >= 3 ? spText(a[0]) + ' <span class="dim">외 ' + (a.length - 1) + "</span>" : spText(s);
  }
  function medInt(xs) { var m = median(xs); return m == null ? null : Math.round(m); }
  // 일정 행: 날짜 | 종류·회사명·배지(줄바꿈 허용) / 주관사·가격(줄바꿈 허용). 휴대폰에서 좌우로 넘치지 않게 모두 접어 씁니다.
  function evRow(e, today) {
    var d = e.d, past = e.b < today, now = e.a <= today && e.b >= today;
    var sub = [uwHtml(d)];
    if (e.k === "수요예측" && d.offer_price_low) sub.push('<span class="mono">' + bandText(d) + "원</span>");
    if (e.k !== "수요예측" && d.final_price) sub.push('<span class="mono">' + int(d.final_price) + "원</span>");
    if (d.offer_amount && e.k !== "납입") sub.push('<span class="mono">' + eok(d.offer_amount) + "억</span>");
    return '<a class="ev' + (past ? " past" : "") + (now ? " now" : "") + (focusRole(d) ? " focus" : "") + '" href="#/deal/' + encodeURIComponent(d.deal_id) + '">' +
      '<span class="ed mono">' + (e.b !== e.a ? esc(md(e.a)) + "<br>~" + esc(md(e.b)) : esc(mdw(e.a))) + "</span>" +
      '<span class="em"><span class="ek k-' + EV_ORDER[e.k] + '">' + e.k + '</span><span class="nm">' + esc(name(d)) + "</span>" +
      boardTag(d, true) + (isSpac(d) ? '<span class="tag b-spac">스팩</span>' : "") + "</span>" +
      '<span class="eu">' + sub.join(" · ") + "</span></a>";
  }
  // 달력: 월 단위, 일요일 시작. 여러 날짜에 걸친 수요예측·청약은 평일에만 표시합니다.
  var calMonth = null, calDay = null;
  var deCache = null, deData = null;
  function dayEvents() {
    if (deCache && deData === data) return deCache;   // 데이터가 같으면 다시 계산하지 않음(일정 화면, 주 넘김마다 전체 딜을 돌던 부분)
    var m = {};
    calEvents().forEach(function (e) {
      if (e.k === "납입") return;          // 공모 캘린더에서는 납입을 보여주지 않습니다
      var t = e.a, guard = 0;
      while (t <= e.b && guard++ < 40) {
        var w = dOf(t).getDay();
        if (e.a === e.b || (w !== 0 && w !== 6)) (m[t] = m[t] || []).push(e);
        t = addDays(t, 1);
      }
    });
    Object.keys(m).forEach(function (k) { m[k].sort(function (x, y) { return EV_ORDER[x.k] - EV_ORDER[y.k] || (name(x.d) < name(y.d) ? -1 : 1); }); });
    deCache = m; deData = data;
    return m;
  }
  function calDates(d) {
    var sub = kdates(d.subscription_raw), pay = kdates(d.payment_raw);
    var lq = lstOf(d);
    return { ds: d.demand_start, de: d.demand_end || d.demand_start, ss: sub[0] || null, se: sub.length ? sub[sub.length - 1] : null, pay: pay[0] || null, lst: lq.dt, lq: lqShow(lq.q) };
  }
  function rngT(a, b) { return a ? md(a) + (b && b !== a ? "~" + md(b) : "") : "미정"; }
  function pxText(d) {
    var p = d.final_price ? int(d.final_price) + "원" : d.offer_price_low ? bandText(d) + "원" : "";
    return [p, d.offer_amount ? eok(d.offer_amount) + "억" : ""].filter(Boolean).join(" · ");
  }
  // 그날 일정: 종류별(수요예측·청약·상장·납입)로 묶은 목록
  // 수요예측·청약이 그날 며칠째인지(주말 제외 영업일 기준) [n, 전체 일수]
  function dayNth(e, day) {
    var n = 0, tot = 0, t = e.a, g = 0;
    while (t <= e.b && g++ < 40) { var w = dOf(t).getDay(); if (w !== 0 && w !== 6) { tot++; if (t <= day) n++; } t = addDays(t, 1); }
    return tot > 1 ? [n, tot] : null;
  }
  function dayNthHtml(e, day) {
    if (e.k !== "수요예측" && e.k !== "청약") return "";
    var x = dayNth(e, day);
    return x ? '<em class="dnth' + (x[0] === x[1] ? " last" : "") + '" data-n="' + x[0] + '" data-t="' + x[1] + '">' + x[0] + "일차" + (x[0] === x[1] ? " · 마감" : "") + "</em>" : "";
  }
  function dayList(evs, day) {
    if (!evs.length) return '<div class="empty">이날 확인된 공모 일정이 없습니다.</div>';
    return ["상장", "청약", "수요예측", "철회"].map(function (k) {
      var xs = evs.filter(function (e) { return e.k === k; });
      if (!xs.length) return "";
      return '<div class="dg g-' + EV_ORDER[k] + '"><h4>' + k + " · " + xs.length + "건</h4>" + xs.map(function (e) {
        var d = e.d;
        return '<a class="it' + (focusRole(d) ? " focus" : "") + '" href="#/deal/' + encodeURIComponent(d.deal_id) + '"><span class="l1"><span class="nm">' + esc(name(d)) + "</span>" +
          boardTag(d, true) + (isSpac(d) ? '<span class="tag b-spac">스팩</span>' : "") +
          (function () { var dn = dayNthHtml(e, day);   // 며칠차가 나오면 기간은 생략(기간은 툴팁으로)
            if (!dn && e.a === day && (!e.b || e.b === e.a)) return e.q ? '<span class="r mono"><em class="lq">' + e.q + "</em></span>" : "";   // 하루짜리 일정(상장 등)은 고른 날짜와 같아 생략
            return dn ? '<span class="r mono" title="' + esc(rngT(e.a, e.b)) + '">' + dn + "</span>" : '<span class="r mono">' + esc(rngT(e.a, e.b)) + (e.q ? ' <em class="lq">' + e.q + "</em>" : "") + "</span>"; })() + '</span><span class="u">' + uwHtml(d) + (pxText(d) ? " · " + '<span class="mono">' + pxText(d) + "</span>" : "") + "</span></a>";
      }).join("") + "</div>";
    }).join("");
  }
  // 공모 캘린더(S5): 점은 그날 진행 중인 일정 종류, 누른 날은 상장 → 청약 → 수요예측 순으로(납입 제외)
  // 휴대폰(719px 이하)은 한 주 한 줄로 시작(토요일엔 다음 주), 좌우로 쓸면 이전·다음 주, 아래로 쓸거나 손잡이를 누르면 월 달력으로 펼침
  var calOpen = false, calWeek = null;
  function calMobile() { return window.matchMedia("(max-width: 719px)").matches; }
  function weekStartOf(t) { return addDays(t, -dOf(t).getDay()); }
  function defaultWeek(today) { return dOf(today).getDay() === 6 ? addDays(today, 1) : weekStartOf(today); }
  function monthPanel(today) {
    if (!calWeek || !/^\d{4}-\d{2}-\d{2}$/.test(calWeek)) { calWeek = defaultWeek(today); if (!calDay && calWeek > today) calDay = addDays(calWeek, 1); }
    if (!calDay) calDay = today;
    if (!calMonth) calMonth = today.slice(0, 7);
    var mob = calMobile(), weekMode = mob && !calOpen;
    var DE = dayEvents();
    // PC 월 달력: 칸 안에 회사 이름(색은 일정 종류). NH 딜 먼저, 1280px부터 여덟 건(그 아래는 네 건)까지 모두, 넘으면 「외 n건」
    var names = function (es) {
      if (!es.length) return "";
      var xs = es.filter(function (e) { return focusRole(e.d); }).concat(es.filter(function (e) { return !focusRole(e.d); })), m = window.innerWidth >= 1280 ? 8 : 4, n = xs.length > m ? m - 1 : xs.length;
      return '<span class="evs">' + xs.slice(0, n).map(function (e) { return '<span class="en k-' + EV_ORDER[e.k] + (focusRole(e.d) ? " focus" : "") + '" title="' + esc(name(e.d) + " · " + e.k) + '">' + esc(name(e.d)) + "</span>"; }).join("") +
        (xs.length > n ? '<span class="em">외 ' + (xs.length - n) + "건</span>" : "") + "</span>";
    };
    var cellH = function (t, out) {
      var w = dOf(t).getDay(), ks = {}; (DE[t] || []).forEach(function (e) { ks[e.k] = 1; });
      var dots = ["수요예측", "청약", "상장", "철회"].filter(function (k) { return ks[k]; }).map(function (k) { return '<i class="k-' + EV_ORDER[k] + '"></i>'; }).join("");
      return '<button type="button" class="cd m1' + (out ? " out" : "") + (t === today ? " today" : "") + (t === calDay ? " sel" : "") + (w === 0 ? " sun" : w === 6 ? " sat" : "") +
        '" data-day="' + t + '" aria-label="' + esc(mdw(t)) + ((DE[t] || []).length ? " 일정 " + DE[t].length + "건" : "") + '"><span class="dn">' + dOf(t).getDate() + '</span><span class="mdots">' + dots + "</span>" + (mob ? "" : names(DE[t] || [])) + "</button>";
    };
    var head = '<div class="cgrid chead" aria-hidden="true">' + ["일", "월", "화", "수", "목", "금", "토"].map(function (x, i) { return '<span class="cw' + (i === 0 ? " sun" : i === 6 ? " sat" : "") + '">' + x + "</span>"; }).join("") + "</div>";
    var body, label, nav;
    if (weekMode) {
      var wk = function (ws) { var h = ""; for (var i = 0; i < 7; i++) h += cellH(addDays(ws, i), false); return '<div class="cgrid">' + h + "</div>"; };
      var we = addDays(calWeek, 6);
      label = md(calWeek) + "~" + (we.slice(0, 7) === calWeek.slice(0, 7) ? +we.slice(8) : md(we));
      nav = ["wk", "이전 주", "다음 주"];
      body = '<div class="cwrap wk">' + head + '<div class="cweeks">' + [-7, 0, 7].map(function (o) { return wk(addDays(calWeek, o)); }).join("") + "</div>" +
        '<button type="button" class="grab" data-grab="1" aria-label="월 달력 펼치기" aria-expanded="false"><i></i></button></div>';
    } else {
      var y = +calMonth.slice(0, 4), mo = +calMonth.slice(5, 7), first = new Date(y, mo - 1, 1), t = isoOf(new Date(y, mo - 1, 1 - first.getDay())), cells = "";
      for (var k = 0; k < 42; k++) { var inMon = t.slice(0, 7) === calMonth; if (k === 35 && !inMon) break; cells += cellH(t, !inMon); t = addDays(t, 1); }
      label = y + "." + ("0" + mo).slice(-2);
      nav = ["mon", "이전 달", "다음 달"];
      body = '<div class="cwrap mo">' + head + '<div class="cclip"><div class="cgrid">' + cells + "</div></div>" +
        (mob ? '<button type="button" class="grab up" data-grab="0" aria-label="한 주 보기로 접기" aria-expanded="true"><i></i></button>' : "") + "</div>";
    }
    var sel = DE[calDay] || [];
    return '<section class="panel calm"><header><div><h2>공모 캘린더</h2></div>' +
      '<div class="cnav"><button type="button" class="xbtn" data-' + nav[0] + '="-1" aria-label="' + nav[1] + '"><svg viewBox="0 0 16 16"><path d="M10 3L5 8l5 5"/></svg></button>' +
      '<b class="mono">' + label + '</b><button type="button" class="xbtn" data-' + nav[0] + '="1" aria-label="' + nav[2] + '"><svg viewBox="0 0 16 16"><path d="M6 3l5 5-5 5"/></svg></button>' +
      '<button type="button" class="linkbtn" data-mon="0">오늘</button></div></header>' +
      '<div class="pbody"><div class="legend cal-lg">' + ["수요예측", "청약", "상장", "철회"].map(function (k) { return '<span><i class="k-' + EV_ORDER[k] + '"></i>' + k + "</span>"; }).join("") + "</div>" + body +
      '<h3 class="cday">' + esc(mdw(calDay)) + ' <span class="dim">' + sel.length + "건</span></h3>" + '<div class="cdl">' + dayList(sel, calDay) + "</div></div></section>";
  }
  // 딜별 일정표(S1): 회사마다 수요예측·청약·상장 날짜를 나란히, 진행 중인 단계는 강조색
  function dealTable(today) {
    var rows = data.deals.filter(function (d) { return d.status !== "withdrawn" && d.is_ipo_candidate === 1; }).map(function (d) {
      var c = calDates(d), nxt = [c.ds, c.de, c.ss, c.se, c.pay, c.lst].filter(function (v) { return v && v >= today; }).sort()[0];
      return { d: d, c: c, nxt: nxt };
    }).filter(function (r) {
      var c = r.c;
      if (!r.nxt || r.nxt > addDays(today, 70)) return false;
      if (c.ds && c.de < addDays(today, -14) && !c.ss && !c.lst) return false;   // 일정이 멈춘 신고서
      return true;
    });
    var live = function (r) { var c = r.c; return (c.ds && c.ds <= today && c.de >= today) || (c.ss && c.ss <= today && c.se >= today) || c.lst === today; };
    var now = rows.filter(live).sort(function (a, b) { return a.nxt < b.nxt ? -1 : 1; });
    var lk = function (r) { return (r.c.lst || "9999-99-99") + "|" + r.nxt; };
    var next = rows.filter(function (r) { return !live(r); }).sort(function (a, b) { var x = lk(a), y = lk(b); return x < y ? -1 : x > y ? 1 : (name(a.d) < name(b.d) ? -1 : 1); });
    var cr = function (a, b) { if (!a) return "미정"; if (!b || b === a) return md(a); return md(a) + "~" + (a.slice(0, 7) === b.slice(0, 7) ? +b.slice(8) : md(b)); };
    var stt = function (a, b) { return !a ? "na" : a <= today && (b || a) >= today ? "on" : (b || a) < today ? "done" : ""; };
    var row = function (r) {
      var d = r.d, c = r.c, px = pxText(d);
      var cell = function (k, a, b, q) { return '<span class="cc k-' + k + " " + stt(a, b) + '"><b class="mono">' + esc(cr(a, b)) + "</b>" + (q ? "<small>" + q + "</small>" : "") + "</span>"; };
      return '<a class="xr' + (focusRole(d) ? " focus" : "") + '" href="#/deal/' + encodeURIComponent(d.deal_id) + '"><span class="c0"><span class="nm">' + esc(name(d)) + "</span>" +
        "</span>" +
        cell(0, c.ds, c.de) + cell(1, c.ss, c.se) + cell(3, c.lst, c.lst, c.lq) + "</a>";
    };
    var head = '<div class="bh"><span>회사</span><span>수요예측</span><span>청약</span><span>상장</span></div>';
    var lg = '<div class="legend cal-lg">' + ["수요예측", "청약", "상장"].map(function (k) { return '<span><i class="k-' + EV_ORDER[k] + '"></i>' + k + "</span>"; }).join("") + "</div>";
    // 헤더(2026-12-19 시안 B): 한 묶음만 있으면 그 이름과 건수를 헤더에 두고 소제목을 뺌, 둘 다 있으면 「진행 중·다가오는 일정」 + 소제목
    var solo = !!now.length !== !!next.length;
    var ttl = solo ? (now.length ? "진행 중" : "다가오는 일정") + ' <span class="cnt">' + (now.length || next.length) + "</span>" : now.length ? "진행 중·다가오는 일정" : "공모 일정";
    var sec = function (t, n) { return solo ? "" : '<h3 class="dsec">' + t + ' <span class="dcnt mono">' + n + "</span></h3>"; };
    return '<section class="panel dtable"><header><div><h2>' + ttl + "</h2></div></header>" +
      '<div class="pbody' + (solo ? " solo" : "") + '">' + (now.length ? '<div class="dgrp now">' + sec("진행 중", now.length) + head + now.map(row).join("") + "</div>" : "") +
      (next.length ? '<div class="dgrp nx mgrp">' + sec("다가오는 일정", next.length) + head +
        next.map(function (r, i) { var h = row(r); return i < foldN(next.length) ? h : h.replace('<a class="xr', '<a class="xr rest'); }).join("") +   // 가장 빠른 5건만(6건까지는 모두), 나머지는 모두 보기
        (next.length > FOLD_MAX ? moreBtnHtml("div", next.length) : "") + "</div>" : "") +
      (!now.length && !next.length ? '<div class="empty">확인된 공모 일정이 없습니다.</div>' : "") + "</div></section>";
  }
  function bindCal() {
    var p = app.querySelector(".calm");
    if (!p) return;
    var rr = function () {
      var y0 = window.scrollY, old = app.querySelector(".calm"), tmp = document.createElement("div");
      if (!old) return null;   // 주 넘김 타이머 등이 다른 화면으로 옮긴 뒤 늦게 불리는 경우
      tmp.innerHTML = monthPanel(todayIso());
      old.replaceWith(tmp.firstChild);
      bindCal();
      window.scrollTo(0, y0);
      return app.querySelector(".calm");
    };
    var EASE = "cubic-bezier(.2,.8,.2,1)", DUR = 320;
    // 월 달력의 몇째 줄이 ws 주인지(접힘 상태 위치 계산용)
    var rowOf = function (ws) { var y = +calMonth.slice(0, 4), mo = +calMonth.slice(5, 7), st = isoOf(new Date(y, mo - 1, 1 - new Date(y, mo - 1, 1).getDay())); return Math.max(0, Math.round((dOf(ws) - dOf(st)) / 864e5 / 7)); };
    var geo = function (q) { var g = q.querySelector(".cclip > .cgrid"), c = g.querySelector(".cd"), gap = parseFloat(getComputedStyle(g).rowGap) || 0; return { g: g, clip: q.querySelector(".cclip"), rh: c.offsetHeight, step: c.offsetHeight + gap, full: g.offsetHeight }; };
    // 접힘 정도 pr(0 = 한 주, 1 = 월 전체)에 맞춰 잘라 보이는 높이와 위치를 정함
    var setP = function (st, pr) {
      pr = Math.max(0, Math.min(1, pr)); st.pr = pr;
      st.o.clip.style.transition = "none"; st.o.g.style.transition = "none";
      st.o.clip.style.height = (st.o.rh + (st.o.full - st.o.rh) * pr) + "px";
      st.o.g.style.transform = "translateY(" + (-st.r * st.o.step * (1 - pr)) + "px)";
    };
    var anim = function (st, pr, cb) {
      var ms = Math.max(140, DUR * Math.abs(pr - (st.pr == null ? 1 - pr : st.pr)));
      st.o.clip.style.transition = "height " + ms + "ms " + EASE; st.o.g.style.transition = "transform " + ms + "ms " + EASE;
      st.o.clip.style.height = (st.o.rh + (st.o.full - st.o.rh) * pr) + "px";
      st.o.g.style.transform = "translateY(" + (-st.r * st.o.step * (1 - pr)) + "px)";
      setTimeout(cb, ms + 20);
    };
    var toMonth = function (keep) {   // 한 주 보기 → 같은 주 줄만 보이게 잘라 둔 월 달력
      calOpen = true; calMonth = addDays(calWeek, 3).slice(0, 7);
      var q = rr();
      if (keep) { keep.style.display = "none"; q.appendChild(keep); }   // 끌던 손가락의 터치 대상이 문서에 남아 있어야 끝까지 따라옴
      var st = { o: geo(q), r: rowOf(calWeek) }; setP(st, 0); void st.o.clip.offsetHeight; return st;
    };
    var fromMonth = function () {   // 월 보기 → 접힐 주(고른 날짜가 있는 주)를 정함
      calWeek = calDay.slice(0, 7) === calMonth ? weekStartOf(calDay) : weekStartOf(calMonth + "-01");
      var st = { o: geo(app.querySelector(".calm")), r: rowOf(calWeek) }; setP(st, 1); return st;
    };
    var finOpen = function (st) { anim(st, 1, function () { st.o.clip.style.cssText = ""; st.o.g.style.cssText = ""; }); };
    var finClose = function (st) { anim(st, 0, function () { calOpen = false; rr(); }); };
    var open = function () { finOpen(toMonth()); };
    var close = function () { finClose(fromMonth()); };
    p.addEventListener("click", function (ev) {
      var d = ev.target.closest("[data-day]"), m = ev.target.closest("[data-mon]"), w = ev.target.closest("[data-wk]"), gb = ev.target.closest("[data-grab]");
      if (gb) { if (gb.dataset.grab === "1") open(); else close(); return; }
      if (!d && !m && !w) return;
      if (d) { calDay = d.dataset.day; if (!calMobile() || calOpen) { if (calDay.slice(0, 7) !== calMonth) calMonth = calDay.slice(0, 7); } }
      else if (w) { calWeek = addDays(calWeek, 7 * +w.dataset.wk); }
      else {
        var n = +m.dataset.mon;
        if (!n) { calDay = todayIso(); calMonth = calDay.slice(0, 7); calWeek = weekStartOf(calDay); }
        else { var y = +calMonth.slice(0, 4), mo = +calMonth.slice(5, 7) - 1 + n; calMonth = isoOf(new Date(y, mo, 1)).slice(0, 7); }
      }
      rr();
    });
    // 한 주 보기: 가운데 주에 맞춰 두고, 좌우로 넘기면 스냅이 끝난 뒤 이전·다음 주로 바꿈
    var sc = p.querySelector(".cweeks");
    if (sc) {
      sc.scrollLeft = sc.clientWidth;
      var to = null;
      sc.addEventListener("scroll", function () {
        clearTimeout(to);
        to = setTimeout(function () {
          // 그 사이 화면이 다시 그려져 옛 캘린더가 사라졌으면(폭 0) 계산하지 않음: 0÷0으로 주 시작일이 NaN이 되던 문제(2026-12-21)
          if (!sc.isConnected || !sc.clientWidth) return;
          var i = Math.round(sc.scrollLeft / sc.clientWidth); if (isFinite(i) && i !== 1) { calWeek = addDays(calWeek, (i - 1) * 7); rr(); } }, 110);
      }, { passive: true });
    }
    // 손가락을 따라 펼치고 접음: 손잡이에서만(한 주 보기는 아래로, 월 보기는 위로). 놓았을 때 35% 넘게 움직였거나 빠르게 쓸었으면 끝까지, 아니면 되돌림
    var zone = p.querySelector(".cwrap .grab");
    if (zone) {
      zone.addEventListener("touchstart", function (e) {
        var x0 = e.touches[0].clientX, y0 = e.touches[0].clientY, closing = calOpen, st = null, lock = false, ly = y0, lt = Date.now(), v = 0;
        var mv = function (ev) {
          var t = ev.touches[0], dx = t.clientX - x0, dy = t.clientY - y0;
          if (!lock) {
            if (Math.abs(dy) < 8 && Math.abs(dx) < 8) return;
            if (Math.abs(dy) < Math.abs(dx) * 1.2 || (closing ? dy > 0 : dy < 0)) { end(); return; }   // 가로 넘김이나 반대 방향은 놔둠
            lock = true;
          }
          if (!st) st = closing ? fromMonth() : toMonth(zone);
          var span = st.o.full - st.o.rh || 1, now = Date.now();
          v = (t.clientY - ly) / Math.max(1, now - lt); ly = t.clientY; lt = now;
          setP(st, closing ? 1 + dy / span : dy / span);
        };
        var up = function () {
          end();
          if (!st) return;
          if (zone.parentNode && zone.style.display === "none") zone.remove();   // 끝까지 따라오도록 남겨 둔 옛 한 주 보기 정리
          var go = closing ? (st.pr < 0.65 || v < -0.45) && v < 0.45 : (st.pr > 0.35 || v > 0.45) && v > -0.45;
          if (closing) { if (go) finClose(st); else finOpen(st); } else { if (go) finOpen(st); else finClose(st); }
        };
        var end = function () { window.removeEventListener("touchmove", mv); window.removeEventListener("touchend", up); window.removeEventListener("touchcancel", up); };
        window.addEventListener("touchmove", mv, { passive: true });
        window.addEventListener("touchend", up); window.addEventListener("touchcancel", up);
      }, { passive: true });
    }
  }
  // ---------------------------------------------------------------- 어느 화면에서나 검색(G1): 그 자리에서 결과
  var SEARCH_ICON = '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="9" cy="9" r="6" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M13.5 13.5L17 17" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  function gsearchBox(mode) {
    var st = mode === "stat";
    return '<div class="srow gsr" role="search"><div class="sbox">' + SEARCH_ICON +
      (mode === "bio" ? '<input class="search" id="g-q" data-mode="bio" type="search" autocomplete="off" placeholder="회사·선두 단계·L/O·통계 찾기" aria-label="회사 찾기, 명단 좁히기 또는 통계 찾기" aria-controls="g-dd" aria-expanded="false">' : st ? '<input class="search" id="g-q" data-mode="stat" type="search" autocomplete="off" placeholder="주관사·업종·등급·통계 찾기" aria-label="주관사·업종·기술평가 등급으로 표본 좁히기 또는 통계 찾기" aria-controls="g-dd" aria-expanded="false">'
        : '<input class="search" id="g-q" type="search" autocomplete="off" placeholder="검색어 입력" aria-label="기업명·주관사 검색(초성 가능)" aria-controls="g-dd" aria-expanded="false">') +
      '<button type="button" class="sclear" id="g-clear" aria-label="검색어 지우기" hidden><svg viewBox="0 0 16 16"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>' +
      '</div><div class="gdd" id="g-dd" hidden></div></div>';
  }
  function gsearchHits(q) {
    q = q.trim().toLowerCase();
    if (!q) return [];
    var ex = [], fz = [];
    data.deals.forEach(function (d) {
      if (!candOk(d, "ipo")) return;
      if (findMatch(name(d), q) !== -1 || findMatch((d.lead_underwriters || "") + "," + uwSet(d).join(",") + "," + uwShortStr(d.lead_underwriters), q) !== -1) ex.push(d);
      else if (fuzzyMatch(name(d), q)) fz.push(d);
    });
    var f = SORTERS.date, by = function (a, b) { var x = f(a) || "", y = f(b) || ""; return x < y ? 1 : x > y ? -1 : 0; };
    ex.sort(by); fz.sort(by);
    // 정확히 맞는 것을 먼저 6건까지, 비슷한 이름은 그 뒤에 최대 3건
    var shown = ex.slice(0, 6).concat(fz.slice(0, Math.max(3, 6 - Math.min(ex.length, 6))));
    shown.total = ex.length + fz.length;
    return shown;
  }
  function gsearchWhen(d) {
    var l = lstOf(d);
    if (l.dt) return "상장 " + l.dt.slice(2).replace(/-/g, ".") + (lqShow(l.q) ? " " + lqShow(l.q) : "");
    if (d.demand_start && d.status !== "withdrawn") return "수요예측 " + demandText(d, true);
    return (d.status === "approved" ? "예심 승인 " : d.status === "withdrawn" ? "철회 · 신고 " : "신고 ") + (d.first_filing_dt || "-");
  }
  function bindGsearch() {
    var qi = document.getElementById("g-q"), dd = document.getElementById("g-dd"), qc = document.getElementById("g-clear");
    if (!qi || !dd || qi.dataset.mode === "bio") return;   // 바이오 탭은 bindBioSearch
    if (qi.dataset.mode === "stat") {   // 통계 탭: 표본 좁히기와 통계로 이동
      var sdraw = function () { qc.hidden = !qi.value; statSearchDraw(qi, dd); };
      var pick = function (el) {
        if (!el) return;
        if (el.classList.contains("sgo")) { qi.value = ""; sdraw(); qi.blur(); statGo(el.dataset.tab, el.dataset.id); return; }
        if (el.dataset.k === "mk") state.board = el.dataset.v; else sfAdd(el.dataset.k, el.dataset.v);
        persist(); renderStats();
      };
      qi.addEventListener("input", sdraw);
      qi.addEventListener("focus", function () { if (qi.value.trim()) sdraw(); });
      qi.addEventListener("keydown", function (e) {
        if (e.key === "Escape") { dd.hidden = true; qi.blur(); }
        if (e.key === "Enter") { e.preventDefault(); pick(dd.hidden ? null : dd.querySelector(".gri")); }
      });
      dd.addEventListener("click", function (e) { pick(e.target.closest(".gri")); });
      qc.addEventListener("click", function () { qi.value = ""; sdraw(); qi.focus(); });
      return;
    }
    var draw = function () {
      var q = qi.value, hits = gsearchHits(q);
      qc.hidden = !q;
      if (!q.trim()) { dd.hidden = true; qi.setAttribute("aria-expanded", "false"); return; }
      dd.innerHTML = (hits.length ? '<div class="gdh">기업 ' + hits.total + "</div>" + hits.map(function (d) {
        return '<a class="gri" href="#/deal/' + encodeURIComponent(d.deal_id) + '"><span class="nm">' + hlName(name(d), q.trim()) + "</span>" + boardTag(d) +
          (isSpac(d) ? '<span class="tag b-spac">스팩</span>' : "") + '<span class="gst">' + esc(statusLabel(d)) + "</span>" +
          '<span class="u">' + esc(gsearchWhen(d)) + " · " + uwHtml(d) + "</span></a>";
      }).join("") : '<div class="gdh">"' + esc(q.trim()) + '"에 맞는 공모가 없습니다.</div>') +
        (hits.length > 0 ? '<button type="button" class="gall" id="g-all">목록에서 전체 결과 보기' + (hits.total > hits.length ? " (" + hits.total + "건)" : "") + " ›</button>" : "");
      dd.hidden = false; qi.setAttribute("aria-expanded", "true");
      var all = document.getElementById("g-all");
      if (all) all.addEventListener("click", function () { state.q = q; persist(); goPath("/"); });
    };
    qi.addEventListener("input", draw);
    qi.addEventListener("focus", function () { if (qi.value.trim()) draw(); });
    qi.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { dd.hidden = true; qi.blur(); }
      if (e.key === "Enter") { var a = dd.querySelector(".gri"); if (a) { e.preventDefault(); goPath(a.getAttribute("href").slice(1)); } }
    });
    qc.addEventListener("click", function () { qi.value = ""; draw(); qi.focus(); });
  }
  // 검색 결과 밖을 누르면 닫습니다(화면마다 다시 그려지므로 리스너는 한 번만 둡니다).
  document.addEventListener("pointerdown", function (e) {
    var dd = document.getElementById("g-dd"), qi = document.getElementById("g-q");
    if (dd && !dd.hidden && !(e.target.closest && e.target.closest(".gsr"))) { dd.hidden = true; if (qi) qi.setAttribute("aria-expanded", "false"); }
  }, true);
  // 기술특례 평가 등급 행 → 포함 회사 시트
  var gradeGroups = { grp: {}, period: "" }, glayer = null;
  function gradeClose() { if (!glayer) return; var l = glayer; glayer = null; l.classList.add("closing"); setTimeout(function () { l.remove(); }, 150); document.documentElement.classList.remove("lock"); }
  function gradeOpen(g) {
    var ds = (gradeGroups.grp[g] || []).slice().sort(function (a, b) { var x = lstOf(a).dt || "", y = lstOf(b).dt || ""; return x < y ? 1 : x > y ? -1 : 0; });
    if (!ds.length) return;
    gradeClose();
    var items = ds.map(function (d) {
      var dt = lstOf(d).dt, p = position(d), im = ratio(d.inst_demand_ratio), rm = ratio(d.retail_ratio);
      return '<a class="gi" href="#/deal/' + encodeURIComponent(d.deal_id) + '"><span class="r1"><b>' + esc(name(d)) + '</b><small class="mono">' + (dt ? dt.slice(2).replace(/-/g, ".").replace(/\.0/g, ".") : "상장일 미정") + "</small></span>" +
        '<span class="r2 mono">' + (im ? "<span>수요 " + im + "</span>" : "") + (rm ? "<span>청약 " + rm + "</span>" : "") + (p ? pill(p) : "") + (!im && !rm && !p ? '<span class="dim">경쟁률 미확인</span>' : "") + "</span></a>";
    }).join("");
    var l = document.createElement("div");
    l.className = "dd-layer sheet-mode glist";
    l.innerHTML = '<div class="dd-scrim"></div><div class="dd-panel" role="dialog" aria-modal="true" aria-label="' + esc(g) + ' 포함 회사"><div class="dd-top"><span class="grab"></span>' +
      '<div class="gh"><b>' + esc(g) + '</b><span class="mono">' + ds.length + '개사</span><button class="gx" type="button" aria-label="닫기">✕</button></div><p class="gm">기술특례 · ' + esc(gradeGroups.period || "") + " · 상장일 최근 순</p></div>" +
      '<div class="dd-body">' + items + "</div></div>";
    document.body.appendChild(l); glayer = l;
    document.documentElement.classList.add("lock");
    l.addEventListener("click", function (e) {
      if (e.target.closest(".gx") || e.target.classList.contains("dd-scrim")) { gradeClose(); return; }
      if (e.target.closest("a.gi")) gradeClose();   // 딜 상세로 이동(전역 링크 처리)
    });
  }
  document.addEventListener("click", function (e) { var tr = e.target.closest && e.target.closest("tr[data-grade]"); if (tr) gradeOpen(tr.getAttribute("data-grade")); });
  document.addEventListener("keydown", function (e) {
    if (glayer && e.key === "Escape") { e.preventDefault(); gradeClose(); return; }
    var tr = e.target.closest && e.target.closest("tr[data-grade]"); if (tr && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); gradeOpen(tr.getAttribute("data-grade")); }
  });
  // 오늘의 공모 브리핑(검색창 아래): 오늘 상장·수요예측·청약을 두 줄로
  function briefing(today) {
    var evs = [], nx = null, cnt = { "상장": 0, "수요예측": 0, "청약": 0 };
    data.deals.forEach(function (d) {
      if (d.status === "withdrawn" || d.is_ipo_candidate !== 1) return;
      var c = calDates(d), lk = '<a href="#/deal/' + encodeURIComponent(d.deal_id) + '">' + esc(name(d)) + "</a>";
      var rng = function (k, a, b, o) {
        if (!a) return; b = b || a;
        if (a <= today && b >= today) {
          var x = dayNth({ a: a, b: b }, today), tx = a === today ? "시작" : b === today ? "마감" : x ? x[0] + "일차" : "진행";
          // 진행 점: 수요예측 5칸, 청약 2칸. 마감일이면 다 채움
          var tot = k === "청약" ? 2 : 5, n = b === today ? tot : a === today ? 1 : x ? Math.min(x[0], tot) : 1;
          evs.push({ o: o, h: lk + " " + k + " " + tx, k: k, lk: lk, tx: tx, d: d, n: n, tot: tot }); cnt[k]++;
        } else if (a > today && (!nx || a < nx.dt)) nx = { dt: a, h: lk + " " + k + " 시작" };
      };
      if (c.lst === today) { evs.push({ o: 0, h: lk + " 상장", k: "상장", lk: lk, tx: "", d: d }); cnt["상장"]++; }
      else if (c.lst && c.lst > today && (!nx || c.lst < nx.dt)) nx = { dt: c.lst, h: lk + " 상장" };
      rng("청약", c.ss, c.se, 1); rng("수요예측", c.ds, c.de, 2);
    });
    // 정렬: 상장 → 청약 → 수요예측, 같은 종류 안에서는 남은 날이 적은(마감 임박) 순, 같으면 공모액 큰 순
    evs.sort(function (a, b) {
      return a.o - b.o || ((a.tot || 0) - (a.n || 0)) - ((b.tot || 0) - (b.n || 0)) || (b.d.offer_amount || 0) - (a.d.offer_amount || 0) || (name(a.d) < name(b.d) ? -1 : 1);
    });
    // 왼쪽 큰 날짜, 오른쪽 일정 한 줄씩(점 색은 달력과 같음)
    var KC = { "상장": 3, "청약": 1, "수요예측": 0 }, dt = dOf(today);
    var SK = { "수요예측": "수요", "청약": "일반", "상장": "상장" };
    var dots = function (e) { var h = '<span class="pd" aria-label="' + e.tot + "일 중 " + e.n + '일차">'; for (var i = 1; i <= e.tot; i++) h += "<b" + (i <= e.n ? ' class="on"' : "") + "></b>"; return h + "</span>"; };
    var body = evs.length ? evs.map(function (e) { return '<div class="ln"><i class="k-' + KC[e.k] + '"></i>' + e.lk + ' <span class="kk k-' + KC[e.k] + '">' + SK[e.k] + (e.tot ? dots(e) : '<span class="pd"></span>') + "</span></div>"; }).join("")
      : '<div class="emp">오늘은 공모 일정이 없습니다</div>' + (nx ? '<div class="nx">다음 · ' + md(nx.dt) + " " + nx.h + "</div>" : "");
    return '<section class="brief" aria-label="오늘의 공모 브리핑"><div class="dt"><b class="mono">' + dt.getDate() + "</b><span>" + (dt.getMonth() + 1) + "월 " + WD[dt.getDay()] + '</span></div><div class="bd">' + body + "</div></section>";
  }
  // 예심 통계(주관사별 예심 실적·분기별 심사기간): 통계 화면에서 사용. KIND 수록 기간 전체 기준
  function renderCal() {
    freeSearch();
    document.title = "일정 · IPO Tracker";
    view = "cal";
    var today = todayIso(), dow = dOf(today).getDay();
    var wk0 = addDays(today, -((dow + 6) % 7));          // 이번 주 월요일
    var horizon = addDays(wk0, 7 * 9 - 1);
    var RV = data.reviews || [];
    var byId = {}; data.deals.forEach(function (d) { byId[d.deal_id] = d; });

    // 승인 후 아직 상장하지 않은 건: 효력 6개월. 상장을 마쳤거나 공모를 철회한 건은 빼고, 상장일이 남은 건은 「예정」으로 둠
    // KIND는 상장일 직전에 결과를 「상장 승인」으로 바꾸므로, 연결된 딜의 상장일이 아직 오지 않았으면(상장 예정) 함께 넣음
    var waiting = RV.filter(function (r) { return (r.r === "심사 승인" || (r.r === "상장 승인" && r.id && byId[r.id] && upcoming(byId[r.id]))) && r.d && !/스팩|재상장/.test(r.t || ""); }).map(function (r) {
      var exp = addMonths(r.d, 6), d = r.id ? byId[r.id] : null;
      return { r: r, exp: exp, left: daysBetween(today, exp), d: d };
    }).filter(function (x) { return x.left >= -30 && !(x.d && (x.d.status === "withdrawn" || stKey(x.d) === "completed")); })   // 이미 상장했거나 철회한 건은 제외
      .sort(function (a, b) { return a.exp < b.exp ? -1 : 1; });   // 효력 만료가 가까운(승인이 오래된) 순
    // T4: 진행 상태는 색 점 + 짧은 글자, 효력 만료 45일 이내는 승인일을 붉게(남은 기간 열 없음)
    var DOT = { filed: ["신고", "filed"], price_fixed: ["확정", "fixed"], completed: ["상장", "done"], upcoming: ["예정", "done"], withdrawn: ["철회", "off"] };
    var waitRows = waiting.map(function (x, wi) {
      var r = x.r, d = x.d, k = d && d.status !== "approved" ? stKey(d) : null, o = k ? (DOT[k] || DOT.filed) : x.left < 0 ? ["만료", "off"] : ["대기", "off"];
      var tip = (k ? statusLabel(d) : "신고서 제출 전") + " · 효력 만료 " + x.exp + (x.left >= 0 ? " (" + x.left + "일 남음)" : " (만료)");
      var trc = ((r.s || "").indexOf(FOCUS_NAME) >= 0 ? "focus" : "") + (wi >= foldN(waiting.length) ? " rest" : "");   // 앞 5건만(6건까지는 모두), 나머지는 더 보기
      if (r.de) tip = "추정 승인일(KIND 결과확정일 미기재, 승인 상태를 처음 확인한 날) · " + tip;
      return "<tr" + (trc.trim() ? ' class="' + trc.trim() + '"' : "") + "><td>" + nmLink(r.id, name({ corp_name: r.n })) + '</td><td title="' + esc(r.s || "") + '">' + spTextShort(r.s) + '</td><td class="num mono' + (x.left <= 45 ? " warn" : "") + '" title="' + esc(tip) + '">' + esc(r.d.slice(2).replace(/-/g, ".")) + (r.de ? '<span class="est">추정</span>' : "") +
        '</td><td><span class="sdot s-' + o[1] + '" title="' + esc(tip) + '"><i></i>' + o[0] + "</span></td></tr>";
    }).join("");
    var waitPanel = '<section class="panel"><header><div><h2>승인 후 상장 대기 <span class="cnt">' + waiting.length + "</span></h2></div></header>" +
      '<div class="pbody mgrp wgrp"><div class="scroll"><table class="mini rv wait"><colgroup><col class="w-n"><col class="w-u"><col class="w-d"><col class="w-s"></colgroup><thead><tr><th>회사</th><th>주관사</th><th class="num">승인일</th><th>진행</th></tr></thead><tbody>' + waitRows + "</tbody></table></div>" + (waiting.length > FOLD_MAX ? moreBtnHtml("div", waiting.length) : "") + "</div></section>";

    // 최근 1개월 공모 철회(철회신고서 제출일 기준, 최신순). 표는 승인 후 상장 대기와 같은 형식
    var wfrom = addDays(today, -30);
    var wds = data.deals.filter(function (d) { return d.status === "withdrawn" && d.is_ipo_candidate === 1 && d.withdrawn_dt && d.withdrawn_dt >= wfrom && d.withdrawn_dt <= today; })
      .sort(function (a, b) { return a.withdrawn_dt < b.withdrawn_dt ? 1 : a.withdrawn_dt > b.withdrawn_dt ? -1 : (name(a) < name(b) ? -1 : 1); });
    var wdRows = wds.map(function (d, wi) {
      var trc = (focusRole(d) ? "focus" : "") + (wi >= foldN(wds.length) ? " rest" : "");
      return "<tr" + (trc.trim() ? ' class="' + trc.trim() + '"' : "") + "><td>" + nmLink(d.deal_id, name(d)) + '</td><td title="' + esc(d.lead_underwriters || "") + '">' + spTextShort(d.lead_underwriters) +
        '</td><td class="num mono" title="철회신고서 제출 ' + esc(d.withdrawn_dt) + '">' + md(d.withdrawn_dt) + "</td></tr>";
    }).join("");
    var wdPanel = '<section class="panel"><header><div><h2>최근 1개월 공모 철회 <span class="cnt">' + wds.length + "</span></h2></div></header>" +
      (wds.length ? '<div class="pbody mgrp wgrp"><div class="scroll"><table class="mini rv wait wdt"><colgroup><col class="w-n"><col class="w-u"><col class="w-d"></colgroup><thead><tr><th>회사</th><th>주관사</th><th class="num">철회일</th></tr></thead><tbody>' + wdRows + "</tbody></table></div>" + (wds.length > FOLD_MAX ? moreBtnHtml("div", wds.length) : "") + "</div>"
        : '<div class="pbody"><div class="empty">최근 1개월 안에 공모를 철회한 회사가 없습니다.</div></div>') + "</section>";

    app.innerHTML = '<div class="content cal-page">' + gsearchBox() + briefing(today) + monthPanel(today) + dealTable(today) +
      '<div class="panels even">' + waitPanel + wdPanel + "</div></div>";   // 심사 중 표는 목록 탭의 '예심 심사 중' 카드와 겹쳐 삭제
    bindCal();
    bindGsearch();
  }
  // ================================================================ 바이오 탭(통계 탭과 같은 틀: 핵심 지표 표, 주제 탭, 맨 위 검색)
  var BIO_TABS = [["kp", "핵심 지표"], ["rv", "예심"], ["vl", "밸류에이션"], ["gr", "공모·성과"], ["ls", "명단"], ["fl", "철회·미승인"]];
  var BIO_ITEMS = [
    ["핵심 지표", "", "bio-score", "요약 통과율 비교 직전 기간"],
    ["예심 결과와 심사기간", "rv", "bio-res", "예심 결과 승인 철회 미승인 통과율 연도별 심사기간 소요일 기간"],
    ["청구 시점 조건과 통과율", "rv", "bio-cond", "L/O 기술이전 임상 단계 2상 통과율 조건 추이 해외"],
    ["밸류에이션", "vl", "bio-val", "공모가 할인율 흑자 전환 추정 손익 PER 기준 연도 연할인율 시가총액"],
    ["기술평가 등급별 성과", "gr", "bio-grade", "기술평가 등급 A BBB 성장성 추천 경쟁률 수익률"],
    ["기술특례 신약개발사 명단", "ls", "bio-list", "명단 회사 목록"],
    ["철회·미승인 명단", "fl", "bio-fails", "철회 미승인 탈락 사유"]
  ];
  var BIO_LO_OPTS = [["해외 L/O", "해외 상대방 L/O"], ["국내 L/O만", "국내 L/O만"], ["L/O 없음", "L/O 없음"]];
  var bioDealIdx = null;
  function bioDeal(c) {
    if (!bioDealIdx) { bioDealIdx = {}; data.deals.forEach(function (d) { bioDealIdx[d.deal_id] = d; }); }
    var ds = (c.deal_ids || []).map(function (id) { return bioDealIdx[id]; }).filter(function (d) { return d && listDate(d); });
    return ds.length ? ds[ds.length - 1] : null;
  }
  function bioGradeKey(c) {
    var g = (c.grade || "").replace(/\s*\+\s*/g, "·");
    if (/성장성/.test(c.route || "")) return "성장성 추천";
    if (/^A \(1개/.test(g)) return "A (1개)";
    if (/기재 없음/.test(g) || !g) return "등급 기재 없음";
    return g;
  }
  function bioBeYears(c) { return c.be_year && c.list_date ? c.be_year - +c.list_date.slice(0, 4) : null; }
  function bioSetTab(t) {
    var c = app.querySelector(".bio-page");
    if (!c) return;
    bioState.tab = t; c.dataset.st = t;
    plabelSet(c, (BIO_TABS.filter(function (x) { return x[0] === t; })[0] || ["", ""])[1]);
    c.querySelectorAll(".stabs button[data-st]").forEach(function (x) {
      var on = x.dataset.st === t;
      x.setAttribute("aria-selected", on ? "true" : "false");
      if (on && x.scrollIntoView && window.innerWidth <= 719) x.scrollIntoView({ block: "nearest", inline: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    });
    slideInd(c.querySelector(".stabs"), false);
  }
  function bioGo(tab, id) { goCard(id); }

  function bioSearchHits(q) {
    q = q.trim();
    if (!q) return null;
    var lq = q.toLowerCase(), hit = function (s) { return findMatch(s || "", lq) !== -1; };
    var cos = bio.companies.filter(function (c) { return hit(c.n) || fuzzyMatch(c.n, q); }).slice(0, 5);
    var add = [];
    BIO_STAGES.forEach(function (s) { if (hit(s) && bioSel("c", "top").indexOf(s) < 0) add.push({ k: "top", v: s, t: "선두 단계" }); });
    BIO_LO_OPTS.forEach(function (o) { if ((hit(o[0]) || hit(o[1])) && bioSel("c", "lo").indexOf(o[0]) < 0) add.push({ k: "lo", v: o[0], t: "기술이전(L/O)" }); });
    var routes = {}; bio.companies.forEach(function (c) { routes[c.route || "기타"] = 1; });
    Object.keys(routes).forEach(function (r) { if (hit(r) && bioSel("c", "route").indexOf(r) < 0) add.push({ k: "route", v: r, t: "상장 경로" }); });
    var go = BIO_ITEMS.filter(function (it) { return hit(it[0]) || it[3].split(" ").some(function (w) { return w.toLowerCase().indexOf(lq) === 0 || hit(w); }); }).slice(0, 4);
    return { cos: cos, add: add.slice(0, 4), go: go, q: q };
  }
  function bioSearchDraw(qi, dd) {
    var r = bioSearchHits(qi.value);
    if (!r) { dd.hidden = true; qi.setAttribute("aria-expanded", "false"); return; }
    dd.innerHTML = '<button type="button" class="gri bq" data-q="' + esc(r.q) + '"><span class="ktag">명단</span><span class="nm">"' + esc(r.q) + '" 들어간 회사만 명단에 보기</span></button>' +
      (r.cos.length ? '<div class="gdh">회사</div>' + r.cos.map(function (c) {
        return '<button type="button" class="gri bco" data-n="' + esc(c.n) + '"><span class="ktag go">상세</span><span class="nm">' + hlName(c.n, r.q) + '</span><span class="gst">' + esc(c.top || "") + "</span></button>";
      }).join("") : "") +
      (r.add.length ? '<div class="gdh">명단 좁히기</div>' + r.add.map(function (x) {
        return '<button type="button" class="gri bfi" data-k="' + x.k + '" data-v="' + esc(x.v) + '"><span class="ktag">' + esc(x.t) + '</span><span class="nm">' + esc(x.v) + "</span></button>";
      }).join("") : "") +
      (r.go.length ? '<div class="gdh">통계로 이동</div>' + r.go.map(function (it) {
        var tab = BIO_TABS.filter(function (t) { return t[0] === it[1]; })[0];
        return '<button type="button" class="gri sgo" data-tab="' + it[1] + '" data-id="' + it[2] + '"><span class="ktag go">이동</span><span class="nm">' + esc(it[0]) + '</span><span class="gst">' + (tab ? esc(tab[1]) : "맨 위") + "</span></button>";
      }).join("") : "");
    dd.hidden = false; qi.setAttribute("aria-expanded", "true");
  }
  function bindBioSearch() {
    var qi = document.getElementById("g-q"), dd = document.getElementById("g-dd"), qc = document.getElementById("g-clear");
    if (!qi || !dd) return;
    var draw = function () { qc.hidden = !qi.value; bioSearchDraw(qi, dd); };
    var showList = function () { bfRerender(); bioGo("ls", "bio-list"); };
    var pick = function (el) {
      if (!el) return;
      if (el.classList.contains("bco")) { goPath("/bio/" + encodeURIComponent(el.dataset.n)); return; }
      if (el.classList.contains("sgo")) { qi.value = ""; draw(); qi.blur(); bioGo(el.dataset.tab, el.dataset.id); return; }
      if (el.classList.contains("bq")) { bioState.q = el.dataset.q; showList(); return; }
      if (el.classList.contains("bfi")) { var s = bioSel("c", el.dataset.k).slice(); s.push(el.dataset.v); bioF.c[el.dataset.k] = s; showList(); }
    };
    qi.addEventListener("input", draw);
    qi.addEventListener("focus", function () { if (qi.value.trim()) draw(); });
    qi.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { dd.hidden = true; qi.blur(); }
      if (e.key === "Enter") { e.preventDefault(); if (qi.value.trim()) { bioState.q = qi.value.trim(); showList(); } }
    });
    dd.addEventListener("click", function (e) { pick(e.target.closest(".gri")); });
    qc.addEventListener("click", function () { qi.value = ""; draw(); qi.focus(); });
  }
  // ---- 핵심 지표: 선택 기간과 직전 같은 길이 기간 비교(예심은 청구 연도, 상장 지표는 상장 연도)
  function bioScorePanel() {
    var A = bio.attempts, CO = bio.companies, R = bioLosRange(), len = R[1] - R[0] + 1, P = [R[0] - len, R[0] - 1];
    var cols = [[bioLosText(R), R], ["직전 " + len + "년", P]];
    var M = cols.map(function (e) {
      var xs = A.filter(function (a) { return bioInR(a.y, e[1]); }), ok = xs.filter(function (a) { return a.outcome === "승인"; });
      var cs = CO.filter(function (c) { return bioCoIn(c, e[1]); });
      var dd = ok.map(function (a) { return a.days > 0 ? a.days : null; }).filter(isNum), dc = cs.map(function (c) { return c.disc; }).filter(isNum), be = cs.map(bioBeYears).filter(isNum);
      return {
        n: xs.length, rate: xs.length >= MIN_N ? ok.length / xs.length * 100 : null, days: dd.length >= MIN_N ? median(dd) : null,
        disc: dc.length >= MIN_N ? median(dc) : null, be: be.length >= MIN_N ? median(be) : null
      };
    });
    var dNum = function (u, dg) { return function (x, y) { var v = x - y, r = dg ? Math.round(v * 10) / 10 : Math.round(v); return (r > 0 ? "+" : "") + (dg ? r.toFixed(1) : int(r)) + u; }; };
    var G = [
      ["예심 결과", [["청구 건수", "n", function (v) { return int(v) + "건"; }, dNum("건"), "rv", "bio-res"], ["통과율", "rate", pct0, dNum("%p"), "rv", "bio-res"], ["심사기간(승인)", "days", function (v) { return Math.round(v) + "일"; }, dNum("일"), "rv", "bio-res"]]],
      ["밸류에이션", [["공모가 할인율", "disc", function (v) { return f1(v, "%"); }, dNum("%p", 1), "vl", "bio-val"], ["흑자 전환(상장 후)", "be", function (v) { return (Math.round(v * 10) / 10) + "년"; }, dNum("년", 1), "vl", "bio-val"]]]
    ];
    var groups = G.map(function (g) {
      return '<table class="mini scg bsc"><thead><tr><th>' + g[0] + "</th>" + cols.map(function (c) { return '<th class="num">' + c[0] + "</th>"; }).join("") + '<th class="num">차이</th></tr></thead><tbody>' +
        g[1].map(function (r) {
          var x = M[0][r[1]], y = M[1][r[1]], dv = isNum(x) && isNum(y) ? r[3](x, y) : "-", sg = isNum(x) && isNum(y) ? (x > y ? "up" : x < y ? "dn" : "") : "";
          return '<tr class="go" tabindex="0" data-go="' + r[4] + "|" + r[5] + '"><td>' + r[0] + ' <span class="gchev" aria-hidden="true">›</span></td><td class="num"><b>' + (isNum(x) ? r[2](x) : "-") + '</b></td><td class="num dim">' + (isNum(y) ? r[2](y) : "-") +
            '</td><td class="num dv ' + sg + '">' + dv + "</td></tr>";
        }).join("") + "</tbody></table>";
    }).join("");
    return '<section class="panel sg g-kp score" id="bio-score"><header><div><h2>핵심 지표</h2><p class="psub">' + bioLosText(R) + "과 직전 " + len + "년 비교. 예심은 청구 연도, 해외 L/O와 밸류에이션은 상장 연도 기준</p></div></header>" +
      '<div class="pbody"><div class="scgs bscgs">' + groups + '</div><p class="snote">행을 누르면 해당 통계로 이동합니다. 기간은 위의 기간 칩(3년, 5년, 10년, 전체, 직접입력)으로 바꾸며 바이오 화면의 모든 카드에 적용됩니다. 5건 미만인 값은 비웁니다. 흑자 전환은 증권신고서 추정 손익의 흑자 전환 연도에서 상장 연도를 뺀 값입니다.</p></div></section>';
  }
  // ---- 상장 당시 개발단계 × 기술이전(점은 회사). 상장 연도 기준, 상장 예정 회사는 최근 시기에 넣음
  // 연도 범위: 상장 연도 기준, 상장 예정 회사는 마지막 연도에 넣음
  function bioLosYears() {
    var ys = bio.companies.map(function (c) { return c.list_date ? +c.list_date.slice(0, 4) : 0; }).filter(Boolean);
    var y0 = Math.min.apply(null, ys), y1 = Math.max(Math.max.apply(null, ys), +asOf().slice(0, 4)), out = [];
    for (var y = y0; y <= y1; y++) out.push(y);
    return out;
  }
  function bioLosRange() {
    var ys = bioLosYears(), lo = ys[0], hi = ys[ys.length - 1], r = bioState.losY;
    if (!r) return [Math.max(lo, hi - 9), hi];   // 기본 10년(통계 개편 R1)
    return [Math.max(lo, Math.min(r[0], r[1])), Math.min(hi, Math.max(r[0], r[1]))];
  }
  function bioLosYearOf(c) { var ys = bioLosYears(); return c.list_date ? +c.list_date.slice(0, 4) : ys[ys.length - 1]; }
  function bioLosShort(r) { return r[0] === r[1] ? String(r[0]).slice(2) + "년" : String(r[0]).slice(2) + "~" + String(r[1]).slice(2); }
  function bioLosText(r) { return r[0] === r[1] ? r[0] + "년" : r[0] + "~" + String(r[1]).slice(2); }
  var BIO_LOS_STG = [["전임상", "전임상"], ["임상 1상", "임상 1상"], ["임상 2상", "임상 2상"], ["임상 3상·허가심사", "임상 3상·허가"], ["상용화", "상용화"]];
  var BIO_LOS_ROWS = [["해외 L/O", "해외 기술이전"], ["국내 L/O만", "국내 기술이전만"], ["L/O 없음", "기술이전 없음"]];
  function bioLosData(r) {
    var cs = bio.companies.filter(function (c) { var y = bioLosYearOf(c); return y >= r[0] && y <= r[1]; });
    var stg = function (c) { return c.comm ? "상용화" : c.top === "탐색·연구" ? "전임상" : c.top; };   // comm: 상장 당시 자체 개발 의약품 허가 보유(2026-12-10)
    var M = BIO_LOS_ROWS.map(function (r) {
      return BIO_LOS_STG.map(function (s) {
        return cs.filter(function (c) { return bioLoKey(c) === r[0] && stg(c) === s[0]; }).sort(function (a, b) { return (a.list_date || "9") < (b.list_date || "9") ? -1 : 1; });
      });
    });
    var inM = M.reduce(function (n, r) { return n + r.reduce(function (m, x) { return m + x.length; }, 0); }, 0);
    var nlo = cs.filter(function (c) { return c.nlo; }).length;
    var early = M[2][0].length + M[2][1].length;
    return { cs: cs, M: M, out: cs.length - inM, nlo: nlo, early: early };
  }
  var BIO_LOS_Q = [["3", "3년", 3], ["5", "5년", 5], ["10", "10년", 10], ["all", "전체", 0], ["cust", "직접입력", -1]];
  function bioLosQ(R, YS) {
    var lo = YS[0], hi = YS[YS.length - 1];
    if (R[1] === hi) for (var i = 0; i < 4; i++) { var q = BIO_LOS_Q[i]; if (q[2] ? R[0] === Math.max(lo, hi - q[2] + 1) : R[0] === lo) return q[0]; }
    return "cust";
  }
  function bioLosCtl(R, YS) {
    var cur = bioLosQ(R, YS);
    return '<div class="los-ctl">' + segBtns("data-losq", BIO_LOS_Q.map(function (q) { return [q[0], q[0] === "cust" && bioLosQ(R, YS) === "cust" ? bioLosShort(R) : q[1]]; }), cur) + "</div>";
  }
  // 직접 선택: 연도별 상장 회사 수 막대 + 이중 손잡이 슬라이더
  function bioLosSlider(R, YS) {
    return rgSlider(R, YS, YS.map(function (y) { return bio.companies.filter(function (c) { return bioLosYearOf(c) === y; }).length; }), "곳");
  }
  // 연도 범위 슬라이더(연도별 건수 막대 + 손잡이 두 개). 바이오 기간과 통계 「연도」 시트가 함께 씀
  function rgSlider(R, YS, cnt, unit) {
    var lo = YS[0], hi = YS[YS.length - 1], n = YS.length, mx = Math.max.apply(null, cnt.concat([1]));
    var pos = function (k) { return "calc(11px + (100% - 22px) * " + (k / (n - 1)).toFixed(4) + ")"; };
    return '<div class="los-rg" data-lo="' + lo + '" data-hi="' + hi + '" data-u="' + unit + '"><div class="rg-v"><b class="rg-t">' + bioLosText(R).replace("~", " ~ ") + '</b><span class="rg-n"></span></div>' +
      '<div class="rg-bars" aria-hidden="true">' + YS.map(function (y, k) { return '<i data-y="' + y + '" class="' + (y >= R[0] && y <= R[1] ? "on" : "") + '" style="left:' + pos(k) + ";width:calc((100% - 22px) / " + (n - 1) + " - 2px);--h:" + Math.max(4, cnt[k] / mx * 100).toFixed(0) + '%" title="' + y + "년 " + cnt[k] + unit + '" data-n="' + cnt[k] + '"></i>'; }).join("") + "</div>" +
      '<div class="rg"><i class="rg-tr"></i><i class="rg-on"></i>' +
      '<input type="range" class="rg-a" min="' + lo + '" max="' + hi + '" step="1" value="' + R[0] + '" aria-label="시작 연도"><input type="range" class="rg-b" min="' + lo + '" max="' + hi + '" step="1" value="' + R[1] + '" aria-label="끝 연도"></div>' +
      '<div class="rg-tk"><span>' + lo + "</span><span>" + Math.round((lo + hi) / 2) + "</span><span>" + hi + "</span></div></div>";
  }
  var losPop = null;
  function losPopClose(refocus) {
    var o = losPop; if (!o) return;
    losPop = null;
    overlayDone();
    o.btn.setAttribute("aria-expanded", "false");
    o.wrap.classList.add("closing"); setTimeout(function () { o.wrap.remove(); }, 150);
    if (refocus && document.contains(o.btn)) o.btn.focus({ preventScroll: true });
  }
  // 연도 범위 슬라이더(.los-rg) 동작: 손잡이, 막대 누르기, 칠하기. onCommit은 손을 뗐을 때(change)와 막대를 눌렀을 때 호출
  function losRgBind(rg, onCommit) {
    var a = rg.querySelector(".rg-a"), b2 = rg.querySelector(".rg-b"), lo = +rg.dataset.lo, hi = +rg.dataset.hi;
    var paint = function () {
      var y0 = +a.value, y1 = +b2.value, on = rg.querySelector(".rg-on");
      on.style.left = "calc(11px + (100% - 22px) * " + ((y0 - lo) / (hi - lo)).toFixed(4) + ")";
      on.style.right = "calc(11px + (100% - 22px) * " + ((hi - y1) / (hi - lo)).toFixed(4) + ")";
      rg.querySelectorAll(".rg-bars i").forEach(function (i) { var y = +i.dataset.y; i.classList.toggle("on", y >= y0 && y <= y1); });
      rg.querySelector(".rg-t").textContent = bioLosText([y0, y1]).replace("~", " ~ ");
      var nn = 0; rg.querySelectorAll(".rg-bars i").forEach(function (i) { var y = +i.dataset.y; if (y >= y0 && y <= y1) nn += +i.dataset.n || 0; });
      rg.querySelector(".rg-n").textContent = (rg.dataset.u === "곳" ? bioLosData([y0, y1]).cs.length : nn) + (rg.dataset.u || "곳");
    };
    var fix = function (e) {
      if (+a.value > +b2.value) { if (e.target === a) a.value = b2.value; else b2.value = a.value; }
      a.style.zIndex = +a.value > (lo + hi) / 2 ? 3 : "";   // 두 손잡이가 겹칠 때 오른쪽 끝에서도 시작 손잡이를 잡을 수 있게
      paint();
    };
    a.addEventListener("input", fix); b2.addEventListener("input", fix);
    rg.querySelectorAll(".rg-bars i").forEach(function (i) {   // 막대를 누르면 가까운 손잡이를 그 연도로 옮김
      i.addEventListener("click", function () {
        var y = +i.dataset.y, t = Math.abs(y - a.value) <= Math.abs(y - b2.value) && y <= +b2.value ? a : b2;
        if (t === b2 && y < +a.value) t = a;
        t.value = y; fix({ target: t }); if (onCommit) onCommit(+a.value, +b2.value);
      });
    });
    if (onCommit) { a.addEventListener("change", function () { onCommit(+a.value, +b2.value); }); b2.addEventListener("change", function () { onCommit(+a.value, +b2.value); }); }
    paint();
    return { a: a, b: b2, paint: paint };
  }
  function losPopOpen(btn) {
    if (losPop) { losPopClose(false); return; }
    var R = bioLosRange(), YS = bioLosYears();
    var wrap = document.createElement("div");   // 화면 가운데 대화상자(배경 어둡게)
    wrap.className = "dd-layer sheet-mode dlg los-layer";
    wrap.innerHTML = '<div class="dd-scrim"></div><div class="dd-panel los-pop" role="dialog" aria-modal="true" aria-label="상장 연도 범위"><div class="lp-title">상장 연도 범위</div>' + bioLosSlider(R, YS) +
      '<div class="lp-btns"><button type="button" class="lp-cancel">취소</button><button type="button" class="lp-ok">확인</button></div></div>';
    document.body.appendChild(wrap);
    var panel = wrap.querySelector(".dd-panel");
    btn.setAttribute("aria-expanded", "true");
    losPop = { btn: btn, wrap: wrap };
    overlayOpen(function () { losPopClose(false); });
    var scrim = wrap.querySelector(".dd-scrim");
    if (scrim) scrim.addEventListener("click", function () { losPopClose(true); });
    panel.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); losPopClose(true); } });
    var rg = panel.querySelector(".los-rg"), hs = losRgBind(rg), a = hs.a, b2 = hs.b;
    panel.querySelector(".lp-cancel").addEventListener("click", function () { losPopClose(true); });
    panel.querySelector(".lp-ok").addEventListener("click", function () {
      bioState.losY = [+a.value, +b2.value];
      losPopClose(false);
      bioLosRedraw();
      var nb = document.querySelector('.bfilt [data-losq="cust"]'); if (nb) nb.focus({ preventScroll: true });
    });
    hs.paint();
    a.focus({ preventScroll: true });
  }
  function bioLosRedraw() {
    if (!document.getElementById("bio-los")) return;
    var y = window.scrollY; renderBio(); window.scrollTo(0, y);   // 기간은 바이오 화면 모든 카드에 적용
  }
  function bindBioLos() {
    app.querySelectorAll("[data-losq]").forEach(function (b) {
      if (b.dataset.losq === "cust") { b.setAttribute("aria-haspopup", "dialog"); b.setAttribute("aria-expanded", "false"); }
      b.addEventListener("click", function () {
        var q = b.dataset.losq, YS = bioLosYears(), lo = YS[0], hi = YS[YS.length - 1];
        if (q === "cust") { losPopOpen(b); return; }
        b.focus({ preventScroll: true });
        var d = BIO_LOS_Q.filter(function (x) { return x[0] === q; })[0];
        bioState.losY = [d[2] ? Math.max(lo, hi - d[2] + 1) : lo, hi];
        bioLosRedraw();
      });
    });
  }
  function bioLosHead(R, YS, D) {
    return (R[0] === YS[0] && R[1] === YS[YS.length - 1] ? "전체 기간" : bioLosText(R)) + " 상장 신약개발사 " + D.cs.length + "곳 중 " + D.nlo + "곳이 기술이전 보유, " +
      (D.early ? "기술이전 없이 임상 1상 이하로 상장한 곳 " + D.early + "곳" : "기술이전 없이 임상 1상 이하로 상장한 곳은 없음");
  }
  function bioLosBody(D) {
    var M = D.M;
    var tipOf = function (r, s, xs) { return "<b>" + r[1] + ", " + s[1] + " " + xs.length + "곳</b>" + xs.map(function (c) { return "<div>" + esc(c.n) + ' <span class="dim">' + esc(c.list_date ? c.list_date.slice(0, 7) : "상장 예정") + (c.comm ? ", " + c.comm + ", 개발 선두 " + (c.top || "-") : "") + "</span></div>"; }).join(""); };
    var colTot = BIO_LOS_STG.map(function (s, j) { return M[0][j].length + M[1][j].length + M[2][j].length; });
    var rowTot = M.map(function (r) { return r.reduce(function (n, x) { return n + x.length; }, 0); });
    var body = '<div class="los-grid chart"><span class="lg-h"></span>' + BIO_LOS_STG.map(function (s) { return '<span class="lg-h"><span class="lf">' + s[1] + '</span><span class="ls">' + s[1].replace(/^임상 /, "") + "</span></span>"; }).join("") + '<span class="lg-h lg-t">계</span>' +
      M.map(function (r, i) {
        return '<span class="lg-r r' + i + '">' + BIO_LOS_ROWS[i][1] + "</span>" + r.map(function (xs, j) {
          if (!xs.length) return '<span class="lg-c r' + i + '"></span>';
          return '<span class="lg-c r' + i + ' col" data-tip="' + esc(tipOf(BIO_LOS_ROWS[i], BIO_LOS_STG[j], xs)) + '"><span class="hit" tabindex="0" aria-label="' + esc(BIO_LOS_ROWS[i][1] + " " + BIO_LOS_STG[j][1] + " " + xs.length + "곳") + '"></span>' +
            "<b>" + xs.length + '</b><span class="dots">' + xs.map(function (c) { return '<a class="dt" href="#/bio/' + encodeURIComponent(c.n) + '" title="' + esc(c.n) + '" aria-label="' + esc(c.n) + '"></a>'; }).join("") + "</span></span>";
        }).join("") + '<span class="lg-t r' + i + '">' + rowTot[i] + "</span>";
      }).join("") +
      '<span class="lg-f">계</span>' + colTot.map(function (n) { return '<span class="lg-f">' + n + "</span>"; }).join("") + '<span class="lg-f lg-t"><b>' + (D.cs.length - D.out) + "</b></span></div>";
    var legend = '<div class="legend"><span><i class="lo-key r0"></i>해외 기술이전</span><span><i class="lo-key r1"></i>국내 기술이전만</span><span><i class="lo-key r2"></i>기술이전 없음</span></div>';
    return legend + body +
      '<p class="snote">상장 연도 기준이며 상장 예정 회사는 마지막 연도에 넣습니다. 개발단계는 증권신고서 기준 선두 파이프라인 단계이며, 상장 당시 직접 개발한 의약품의 품목허가(조건부 포함)를 받아 판매하던 회사는 상용화로 분류합니다. 화장품, 시약, 원료, 동물약 판매는 상용화로 보지 않습니다. 기술이전 상대방은 상장 전 L/O 계약 기준입니다. 점을 누르면 회사 상세로 이동합니다.' + (D.out ? " 단계를 확인하지 못한 " + D.out + "곳은 빠집니다." : "") + "</p>";
  }
  function bioLosPanel() {
    var R = bioLosRange(), YS = bioLosYears(), D = bioLosData(R);
    return '<section class="panel bio-los" id="bio-los"><header><div><h2>상장 당시 개발단계와 기술이전</h2><p class="psub los-head">' + bioLosHead(R, YS, D) + "</p></div>" +
      '</header><div class="pbody">' + bioLosBody(D) + "</div></section>";
  }
  // ---- 청구 시점 조건과 통과율(T5): 선택 기간의 조건별 통과율 표, 또는 시기별 조건 추이
  function bioCondPanel(W, H) {
    var cv = bioState.cv === "trend" ? "trend" : "rate", R = bioLosRange();
    var head = '<section class="panel sg g-rv wide" id="bio-cond"><header><div><h2>청구 시점 조건과 통과율</h2><p class="psub">' +
      (cv === "rate" ? "기준: 청구 연도, " + bioLosText(R) + ". 청구 시점 L/O 유무와 선두 임상 단계별 예심 결과" : "기준: 청구 연도. 시기별 청구 회사의 조건 비율(전체 기간)") + "</p></div>" +
      segBtns("data-bcv", [["rate", "통과율"], ["trend", "추이"]], cv) + "</header>";
    if (cv === "trend") return head + bioTrendBody(W, H) + "</section>";
    var A = bio.attempts.filter(function (a) { return bioInR(a.y, R); });
    var rowsDef = [["전체", function () { return true; }]].concat(BIO_GRP.slice(0, 4).map(function (g) { return [g.key.replace(" · ", "·"), function (a) { return a.group === g.key; }, 1]; }))
      .concat([["해외 L/O 보유", function (a) { return a.lo && a.glo; }, 2], ["국내 L/O만", function (a) { return a.lo && !a.glo; }, 2], ["L/O 없음", function (a) { return a.lo === false; }, 2]]);
    var heat = function (xs) {
      var ok = xs.filter(function (a) { return a.outcome === "승인"; }).length;
      if (xs.length < MIN_N) return '<td class="hc dim">-</td>';
      var p = ok / xs.length * 100, al = Math.round(10 + p * 0.6);
      return '<td class="hc" style="--a:' + al + '%"' + (al >= 52 ? ' data-hi="1"' : "") + ">" + lowN(xs.length, "<b>" + Math.round(p) + "%</b>") + "</td>";
    };
    var cnt = function (xs, k) { var n = xs.filter(function (a) { return a.outcome === k; }).length; return n || '<span class="dim">0</span>'; };
    var rows = rowsDef.map(function (r, i) {
      var xs = A.filter(r[1]), dd = xs.filter(function (a) { return a.outcome === "승인" && a.days > 0; }).map(function (a) { return a.days; });
      return "<tr" + (i === 0 ? ' class="tot"' : r[2] === 2 && rowsDef[i - 1][2] === 1 ? ' class="sep"' : "") + "><td>" + esc(r[0]) + '</td><td class="num">' + xs.length + '</td><td class="num">' + cnt(xs, "승인") + '</td><td class="num">' + cnt(xs, "철회") + '</td><td class="num">' + cnt(xs, "미승인") +
        "</td>" + heat(xs) + '<td class="num">' + (dd.length >= MIN_N ? lowN(dd.length, Math.round(median(dd)) + "일") : "-") + "</td></tr>";
    }).join("");
    return head + '<div class="pbody"><div class="scroll"><table class="mini bio-heat bcond"><thead><tr><th>청구 시점 조건</th><th class="num">청구</th><th class="num">승인</th><th class="num">철회</th><th class="num">미승인</th><th class="num">통과율</th><th class="num">심사기간</th></tr></thead><tbody>' + rows + "</tbody></table></div>" +
      '<p class="snote">참고용 지표입니다. 승인 건은 증권신고서(청구 후 대개 3개월 안팎 뒤 제출) 기준으로 판정해 청구 이후 체결된 L/O나 진행된 임상이 섞일 수 있고, 철회·미승인 건은 언론과 공시 기준으로 판정해 근거의 정밀도가 다릅니다. 통과율은 승인 ÷ 청구, 심사기간은 승인 건의 청구부터 승인까지 중앙값입니다. 5건 미만은 비우고 5~9건은 흐리게 표시합니다. 색이 진할수록 통과율이 높습니다. L/O 유무 또는 단계를 확인하지 못한 ' + A.filter(function (a) { return !a.group; }).length + "건은 조건별 줄에서 빠집니다.</p></div></section>";
  }
  // ---- 청구 시점 조건 추이(시기별 선): L/O 보유, 임상 2상 이상(청구 건), 해외 L/O(상장사)
  function bioTrendBody(W, H) {
    var A = bio.attempts, CO = bio.companies, eras = BIO_ERAS;
    var S3 = [
      { label: "L/O 보유(청구)", css: "var(--ln-inst)", f: function (e) { var xs = A.filter(function (a) { return a.y >= e[1] && a.y <= e[2] && a.lo != null; }); return [shareOf(xs, function (a) { return a.lo; }), xs.length]; } },
      { label: "임상 2상 이상(청구)", css: "var(--mk-tech)", f: function (e) { var xs = A.filter(function (a) { return a.y >= e[1] && a.y <= e[2] && a.group; }); return [shareOf(xs, function (a) { return /2상 이상/.test(a.group); }), xs.length]; } },
      { label: "해외 L/O(상장사)", css: "var(--mk-ks)", f: function (e) { var xs = CO.filter(function (c) { var y = +(c.req || c.list_date || "0").slice(0, 4); return y >= e[1] && y <= e[2]; }); return [shareOf(xs, function (c) { return c.glo; }), xs.length]; } }
    ];
    var V = S3.map(function (s) { return eras.map(s.f); });
    var L = 40, R = 12, T = 22, B = 30, ih = H - T - B, band = (W - L - R) / eras.length;
    var px = function (i) { return L + band * i + band / 2; }, py = function (v) { return T + ih - v / 100 * ih; };
    var svg = '<svg data-w="' + W + '" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="시기별 청구 시점 조건 비율">' + frame(W, H, L, R, T, B, 100, eras.map(function (e) { return e[0]; }), function (v) { return Math.round(v) + "%"; });
    S3.forEach(function (s, si) {
      var d = "", pen = false;
      V[si].forEach(function (v, i) { if (v[0] == null || v[1] < MIN_N) { pen = false; return; } d += (pen ? "L" : "M") + px(i).toFixed(1) + "," + py(v[0]).toFixed(1); pen = true; });
      svg += '<path class="ln" style="stroke:' + s.css + '" d="' + d + '"/>';
    });
    eras.forEach(function (e, i) {
      var tip = "<b>" + e[0] + " 청구</b>" + S3.map(function (s, si) { var v = V[si][i]; return tipRow(s.css, s.label, (v[0] != null ? pct0(v[0]) : "-") + " (" + v[1] + "건)"); }).join("");
      svg += colHit(L + band * i, T, band, ih, tip, e[0]) + S3.map(function (s, si) { var v = V[si][i]; return v[0] == null || v[1] < MIN_N ? "" : '<circle class="dot" style="fill:' + s.css + '" cx="' + px(i) + '" cy="' + py(v[0]) + '" r="3.5"/>'; }).join("") + "</g>";
    });
    svg += "</svg>";
    return '<div class="pbody chart">' + '<div class="legend">' + S3.map(function (s) { return '<span><i class="ln-key" style="background:' + s.css + '"></i>' + s.label + "</span>"; }).join("") + "</div>" + svg +
      '<p class="snote">참고용 지표입니다. 승인 건은 증권신고서(청구 후 대개 3개월 안팎 뒤 제출) 기준으로 판정해 청구 이후 체결된 L/O나 진행된 임상이 섞일 수 있고, 철회·미승인 건은 언론과 공시 기준으로 판정해 근거의 정밀도가 다릅니다. 추이는 기간 칩과 관계없이 전체 시기를 보여 줍니다. 5건 미만인 시기는 비웁니다.</p></div>';
  }
  // ---- 밸류에이션: 공모가 할인율, 흑자 전환 추정 시점(신고서), 적용 PER, 기준 연도, 연할인율, 시가총액(딜 자료)
  var BIO_PER = { label: "적용 PER", sub: "PER을 적용한 딜의 적용 배수", get: function (d) { return d.val && d.val.method === "PER" ? d.val.multiple : null; }, b: [[0, 19.99, "20배 미만"], [20, 29.99, "20~30배"], [30, 39.99, "30~40배"], [40, 59.99, "40~60배"], [60, 1e9, "60배 이상"]], fmt: function (v) { return f1(v, "배"); } };
  function bioValPanel() {
    var R = bioLosRange(), CO = bio.companies.filter(function (c) { return bioCoIn(c, R); });
    var vv = ["disc", "per", "yr", "pv", "cap"].indexOf(bioState.vv) >= 0 ? bioState.vv : "disc";
    var head = '<section class="panel sg g-vl" id="bio-val"><header><div><h2>밸류에이션</h2><p class="psub">기준: 상장 연도, ' + bioLosText(R) + " 상장(예정) " + CO.length + "개사</p></div>" +
      segBtns("data-bvv", [["disc", "할인율"], ["per", "PER"], ["yr", "기준 연도"], ["pv", "연할인율"], ["cap", "시총"]], vv) + "</header>";
    if (vv !== "disc") {
      var ds = CO.map(bioDeal).filter(Boolean);
      return head + '<div class="pbody">' + vdistTable(vv === "per" ? BIO_PER : VDIST[vv], ds, true) + '<p class="snote">딜 자료(2016년 이후 상장)가 있는 ' + ds.length + "개사 기준입니다.</p></div></section>";
    }
    var dist = function (title, vals, bins, unitNote) {
      var n = vals.filter(isNum).length, cnt = bins.map(function (b) { return vals.filter(function (v) { return isNum(v) && v >= b[0] && v < b[1]; }).length; });
      var mx = Math.max.apply(null, cnt.concat([1]));
      return '<div><h3 class="minih">' + title + '</h3><table class="mini sect"><thead><tr><th>구간</th><th class="num">회사</th><th class="num">비중</th><th class="bar-cell"><span class="sr">막대</span></th></tr></thead><tbody>' +
        bins.map(function (b, i) { return "<tr><td>" + b[2] + '</td><td class="num">' + cnt[i] + '</td><td class="num">' + (n ? Math.round(cnt[i] / n * 100) + "%" : "-") + '</td><td class="bar-cell"><div class="hbar" style="width:' + (cnt[i] / mx * 100).toFixed(1) + '%"></div></td></tr>'; }).join("") +
        "</tbody></table>" + (unitNote ? '<p class="snote">' + unitNote + "</p>" : "") + "</div>";
    };
    var discs = CO.map(function (c) { return c.disc; }), bes = CO.map(bioBeYears);
    var dn = discs.filter(isNum), bn = bes.filter(isNum);
    return head + '<div class="pbody"><div class="fgrid">' +
      dist("공모가 할인율" + (dn.length >= MIN_N ? " (중앙값 " + f1(median(dn), "%") + ")" : ""), discs, [[0, 15, "15% 미만"], [15, 20, "15~20%"], [20, 25, "20~25%"], [25, 30, "25~30%"], [30, 101, "30% 이상"]], "할인율은 희망 공모가 하단 기준 등 신고서에 적힌 값입니다(" + dn.length + "개사).") +
      dist("흑자 전환 추정 시점" + (bn.length >= MIN_N ? " (중앙값 " + (Math.round(median(bn) * 10) / 10) + "년)" : ""), bes, [[-9, 1, "상장 연도 이전, 당해"], [1, 2, "1년 후"], [2, 3, "2년 후"], [3, 4, "3년 후"], [4, 99, "4년 이상 후"]], "추정 손익표의 영업이익 흑자 전환 연도 기준(" + bn.length + "개사)입니다.") +
      "</div></div></section>";
  }
  // ---- 기술평가 등급별 성과(상장사, 공모 성과는 딜 자료가 있는 회사만)
  function bioGradePanel() {
    var R = bioLosRange(), CO = bio.companies.filter(function (c) { return bioCoIn(c, R); }), gs = {};
    CO.forEach(function (c) { (gs[bioGradeKey(c)] = gs[bioGradeKey(c)] || []).push(c); });
    var order = ["AA·AA", "AA·A", "A·A", "AA·BBB", "A·BBB", "A (1개)", "성장성 추천", "등급 기재 없음"];
    var keys = Object.keys(gs).sort(function (a, b) { var x = order.indexOf(a), y = order.indexOf(b); return (x < 0 ? 9 : x) - (y < 0 ? 9 : y); });
    var rows = keys.map(function (k) {
      var cs = gs[k], ds = cs.map(bioDeal).filter(Boolean), xs = ds.filter(function (d) { return isNum(d1Ret(d, "d1_close")); }), ok = xs.length >= MIN_N, dc = cs.map(function (c) { return c.disc; }).filter(isNum);
      var im = median(ds.map(function (d) { return d.inst_demand_ratio; }));
      return "<tr><td>" + esc(k) + '</td><td class="num">' + cs.length + '</td><td class="num">' + ds.length + '</td><td class="num">' + (ds.length >= MIN_N && im != null ? lowN(ds.length, ratio(im, 0)) : "-") +
        '</td><td class="num">' + (ds.length >= MIN_N ? lowN(ds.length, pct0(upRate(ds))) : "-") + '</td><td class="num"><b>' + (ok ? lowN(xs.length, sgnPct(median(xs.map(function (d) { return d1Ret(d, "d1_close"); })))) : "-") + '</b></td><td class="num">' + (ok ? lowN(xs.length, pct0(shareOf(xs, function (d) { return d1Ret(d, "d1_close") < 0; }))) : "-") +
        '</td><td class="num">' + (dc.length >= MIN_N ? lowN(dc.length, f1(median(dc), "%")) : "-") + "</td></tr>";
    }).join("");
    var nd = CO.map(bioDeal).filter(Boolean).length;
    return '<section class="panel sg g-gr wide" id="bio-grade"><header><div><h2>기술평가 등급별 성과</h2><p class="psub">기준: 상장 연도, ' + bioLosText(R) + ". 상장(예정) " + CO.length + "개사, 공모 성과는 딜 자료가 있는 " + nd + "개사</p></div></header>" +
      '<div class="pbody"><div class="scroll"><table class="mini sect"><thead><tr><th>평가 등급</th><th class="num">회사</th><th class="num">공모 자료</th><th class="num">수요예측</th><th class="num">상단 이상</th><th class="num">종가</th><th class="num">하회</th><th class="num">할인율</th></tr></thead><tbody>' + rows + "</tbody></table></div>" +
      '<p class="snote">수요예측 경쟁률, 종가 수익률(공모가 대비 상장일), 할인율은 중앙값입니다. 5건 미만은 비우고 5~9건은 흐리게 표시합니다. 딜 자료는 2016년 이후 상장 건만 있습니다.</p></div></section>';
  }

  // ---- 코스닥 중 바이오 비중(2027-01): 연도별 코스닥 전체와 바이오·의료기기의 공모 규모, 인수 수수료. 상장 연도 기준, 스팩 제외, 수수료를 모두 확인한 2022년부터
  var BSH_Y0 = 2022, BSH_SECS = ["신약·바이오", "의료기기", "진단·분석"];
  function feeTotal(d) { return d.fee && d.fee.basis === "final" ? d.fee.total_consideration : d.fee_total ? d.fee_total.amt : null; }   // 확정 총 인수대가(없으면 data/fee_confirmed.json 보완분)
  function bioShareData(R) {
    var by = {}, T = { y: "합계", n: 0, a: 0, f: 0, bn: 0, ba: 0, bf: 0, miss: 0 };
    data.deals.forEach(function (d) {
      var dt = listDate(d), y = dt ? +dt.slice(0, 4) : 0;
      if (d.market !== "KOSDAQ" || y < BSH_Y0 || !bioInR(y, R) || isSpac(d) || !candOk(d, "ipo") || !d.offer_amount) return;
      var o = by[y] = by[y] || { y: y, n: 0, a: 0, f: 0, bn: 0, ba: 0, bf: 0, miss: 0 }, f = feeTotal(d), b = BSH_SECS.indexOf(feeSec(d)) >= 0;
      [o, T].forEach(function (x) { x.n++; x.a += d.offer_amount; x.f += f || 0; if (f == null) x.miss++; if (b) { x.bn++; x.ba += d.offer_amount; x.bf += f || 0; } });
    });
    return { rows: Object.keys(by).sort().map(function (k) { return by[k]; }), T: T };
  }
  // 통계 「코스닥 섹터별 비중」(2027-01-02): 8개 섹터. feeSec의 「제조·소부장」을 주요 제품으로 더 나눔(바이오 세 업종은 하나로)
  var SH_SECS = ["바이오·의료기기", "반도체·디스플레이", "이차전지·에너지", "기계·로봇·소재", "모빌리티·우주·방산", "IT·SW", "소비재·콘텐츠", "금융·서비스"];
  var SH_FIX = { "(주)동원파츠": "반도체·디스플레이", "멜콘 주식회사": "반도체·디스플레이", "테라뷰홀딩스": "반도체·디스플레이", "(주)도우인시스": "반도체·디스플레이", "에이치엔에스하이텍(주)": "반도체·디스플레이", "워트 주식회사": "반도체·디스플레이", "(주)아이엠티": "반도체·디스플레이", "(주)티에프이": "반도체·디스플레이", "주식회사 에이치피에스피": "반도체·디스플레이", "레이저쎌 주식회사": "반도체·디스플레이", "미래반도체(주)": "반도체·디스플레이", "오픈엣지테크놀로지 주식회사": "반도체·디스플레이", "코칩(주)": "이차전지·에너지", "엘에스머트리얼즈 주식회사": "이차전지·에너지", "(주)피아이이": "이차전지·에너지", "(주)새빗켐": "이차전지·에너지", "성일하이텍 주식회사": "이차전지·에너지", "(주)제이오": "이차전지·에너지", "(주)알멕": "이차전지·에너지", "(주)위너스일렉": "기계·로봇·소재", "(주)에이치티로보틱스": "기계·로봇·소재", "(주)옵토닉스": "모빌리티·우주·방산", "(주)그린광학": "모빌리티·우주·방산", "에스엔시스(주)": "모빌리티·우주·방산", "주식회사 퓨런티어": "모빌리티·우주·방산", "모티브링크(주)": "모빌리티·우주·방산", "주식회사 이지트로닉스": "모빌리티·우주·방산", "(주)진코스텍": "소비재·콘텐츠", "(주)폴레드": "소비재·콘텐츠", "(주)지에프씨생명과학": "소비재·콘텐츠", "(주)에이에스텍": "소비재·콘텐츠", "(주)이노진": "소비재·콘텐츠", "주식회사 큐에이드": "소비재·콘텐츠" };
  function shSec(d) {
    if (SH_FIX[d.corp_name]) return SH_FIX[d.corp_name];
    var k = feeSec(d), s = d.sector || "", t = (d.company && d.company.products) || "";
    if (BSH_SECS.indexOf(k) >= 0) return SH_SECS[0];
    if (k === "IT·SW" || k === "소비재·콘텐츠") return k;
    if (/화장품|뷰티/.test(t)) return "소비재·콘텐츠";
    if (/[이2]차전지|배터리|수소|태양광|신재생|연료전지|발전소|발전공사|전기차 ?충전|탄소배출권|\bESS\b/.test(t)) return "이차전지·에너지";
    if (s === "반도체" || /반도체|디스플레이|OLED|웨이퍼|노광|팹리스|[Ss]emicon/.test(t)) return "반도체·디스플레이";
    if (k === "우주·모빌리티" || /위성|항공|방산|방위|군용|발사체|자동차|전기차|차량|모빌리티|선박|조선|잠수함/.test(t)) return "모빌리티·우주·방산";
    if (k === "금융·서비스") return k;
    return "기계·로봇·소재";
  }
  var SH_BAR = 46, shAll = null, shWin = null;
  function shColor(k) { return "var(--sec" + (SH_SECS.indexOf(k) + 1) + ")"; }
  function shSel() { return SH_SECS.indexOf(state.shSec) >= 0 ? state.shSec : SH_SECS[0]; }
  function shSum(ok) {
    var o = { n: 0, a: 0, f: 0, miss: 0, s: {} };
    SH_SECS.forEach(function (k) { o.s[k] = { n: 0, a: 0, f: 0 }; });
    data.deals.forEach(function (d) {
      var dt = listDate(d);
      if (d.market !== "KOSDAQ" || !dt || +dt.slice(0, 4) < BSH_Y0 || dt > asOf() || isSpac(d) || !candOk(d, "ipo") || !d.offer_amount || !boardOk(d, state.board) || !ok(dt)) return;
      var f = feeTotal(d), z = o.s[shSec(d)];
      if (f == null) o.miss++;
      o.n++; o.a += d.offer_amount; o.f += f || 0; z.n++; z.a += d.offer_amount; z.f += f || 0;
    });
    return o;
  }
  function shP(o, k, m) { return o[m] ? o.s[k][m] / o[m] * 100 : 0; }
  // 도넛 하나: parts [{k: 이름, q: 비율 0~1, c: 색, on: 고른 조각}], 가운데에 cap과 mid
  function donutHtml(parts, cap, mid, what) {
    var a0 = -Math.PI / 2, out = "", P = function (r, a) { return (r * Math.cos(a)).toFixed(2) + " " + (r * Math.sin(a)).toFixed(2); };
    parts.forEach(function (x) {
      var q = Math.min(x.q, .9999), a1 = a0 + q * 2 * Math.PI, ro = x.on ? 50 : 47, ri = x.on ? 30 : 32, lg = q > .5 ? 1 : 0;
      if (!q) return;
      out += '<path data-shk="' + esc(x.k) + '" d="M' + P(ro, a0) + "A" + ro + " " + ro + " 0 " + lg + " 1 " + P(ro, a1) + "L" + P(ri, a1) + "A" + ri + " " + ri + " 0 " + lg + " 0 " + P(ri, a0) + 'Z" style="fill:' + x.c + '"><title>' + esc(x.k) + " " + f1(x.q * 100, "%") + "</title></path>";
      a0 = a1;
    });
    return '<div class="dn"><svg viewBox="-51 -51 102 102" role="img" aria-label="' + cap + " " + what + ". " + esc(parts.map(function (x) { return x.k + " " + f1(x.q * 100, "%"); }).join(", ")) + '">' + out + "</svg><div><small>" + cap + "</small><b>" + mid + "</b></div></div>";
  }
  function shDonut(o, ks, m, sel, cap) {
    return donutHtml(ks.map(function (k) { return { k: k, q: shP(o, k, m) / 100, c: shColor(k), on: k === sel }; }), cap, f1(shP(o, sel, m), "%"), "섹터 구성");
  }
  function shDonuts(ks, sel) { return shDonut(shWin, ks, "a", sel, "공모 규모") + shDonut(shWin, ks, "f", sel, "인수 수수료"); }
  function shYears(sel) {
    var mx = Math.max.apply(null, [1].concat(shAll.map(function (o) { return Math.max(shP(o, sel, "a"), shP(o, sel, "f")); })));
    var bar = function (o, m, what) {
      return '<div class="shb ' + m + '"><i style="width:' + (shP(o, sel, m) / mx * SH_BAR).toFixed(1) + '%"></i><b><span class="sr">' + what + " 비중 </span>" + f1(shP(o, sel, m), "%") + "</b><small>" + bshE(o.s[sel][m]) + " / " + bshE(o[m]) + "억</small></div>";
    };
    return '<div class="yh"><h3>' + esc(sel) + ' 연도별 비중</h3><div class="legend"><span><i class="k-a"></i>공모 규모</span><span><i class="k-f"></i>인수 수수료</span></div></div><div class="shl">' + shAll.map(function (o) {
      return '<div class="shy"><span>' + o.y + "</span><div>" + bar(o, "a", "공모 규모") + bar(o, "f", "인수 수수료") + "</div></div>";
    }).join("") + "</div>";
  }
  function shKeys() { return SH_SECS.slice().sort(function (a, b) { return shWin.s[b].a - shWin.s[a].a; }); }
  function shPanel(wf, wt) {
    var head = '<section class="panel sg g-ov" id="st-share"><header><div><h2>코스닥 섹터별 비중</h2><p class="psub">기준: 상장일, 코스닥, 스팩 제외. 도넛과 표는 화면에서 고른 기간, 아래 막대는 기간과 관계없이 2022년부터 연도별 비중. 섹터를 누르면 막대가 그 섹터로 바뀌며, 오른쪽 금액은 그 섹터 / 코스닥 전체</p></div></header><div class="pbody">';
    shWin = shSum(function (dt) { var m = mIdx(dt.slice(0, 7)); return m >= wf && m <= wt; });
    shAll = [];
    for (var y = BSH_Y0; y <= +asOf().slice(0, 4); y++) { var o = shSum(function (dt) { return +dt.slice(0, 4) === y; }); o.y = y; if (o.n) shAll.push(o); }
    var miss = shAll.reduce(function (a, o) { return a + o.miss; }, 0);
    var note = '<p class="snote">공모 규모는 확정 공모가 × 공모주식수, 인수 수수료는 확정 증권신고서(또는 투자설명서)의 총 인수대가입니다. 확정 인수대가에 반영된 성과수수료는 들어 있고, 확정 이후 회사가 재량으로 더 지급한 금액은 신고서에 없어 빠집니다. 수수료를 모두 확인한 2022년부터 집계합니다. 섹터는 주요 제품으로 나눈 것이라 「업종별 현황」과 「수수료율 비교」의 업종과 다르며, 시장 선택은 따르지만 업종·주관사 등 세부 조건은 적용하지 않습니다.' + (miss ? " 수수료를 아직 확인하지 못한 " + miss + "건은 수수료 합계에서 빠졌습니다." : "") + "</p></div></section>";
    if (!shWin.n) return head + '<div class="empty">' + (state.board === "KOSPI" ? "코스닥 상장 건만 집계합니다. 시장 선택을 바꿔 주십시오." : "고른 기간에 표시할 상장 건이 없습니다. 2022년 이후 상장 건만 집계합니다.") + "</div>" + note;
    var ks = shKeys(), sel = shSel();
    return head + '<div class="shx" style="--c:' + shColor(sel) + '"><div><div class="dc">' + shDonuts(ks, sel) + '</div><table class="mini sect sht"><thead><tr><th>섹터</th><th class="num">건수</th><th class="num">공모</th><th class="num">수수료</th></tr></thead><tbody>' + ks.map(function (k) {
      return '<tr class="go' + (k === sel ? " on" : "") + '" tabindex="0" aria-current="' + (k === sel) + '" data-shk="' + esc(k) + '"><td><i style="background:' + shColor(k) + '"></i>' + esc(k) + '</td><td class="num">' + shWin.s[k].n + '</td><td class="num">' + f1(shP(shWin, k, "a"), "%") + '</td><td class="num">' + f1(shP(shWin, k, "f"), "%") + "</td></tr>";
    }).join("") + '</tbody></table></div><div class="yw">' + shYears(sel) + "</div></div>" + note;
  }
  function shBind(onAct) {
    var box = app.querySelector("#st-share .shx");
    if (!box) return;
    var pick = function (k) {
      if (k === shSel()) return;
      state.shSec = k; persist();
      box.style.setProperty("--c", shColor(k));
      box.querySelectorAll("tr[data-shk]").forEach(function (tr) { var on = tr.dataset.shk === k; tr.classList.toggle("on", on); tr.setAttribute("aria-current", on); });
      box.querySelector(".dc").innerHTML = shDonuts(shKeys(), k);
      box.querySelector(".yw").innerHTML = shYears(k);
    };
    box.querySelectorAll("tr[data-shk]").forEach(function (tr) { onAct(tr, function () { pick(tr.dataset.shk); }); });
    box.querySelector(".dc").addEventListener("click", function (e) { var t = e.target.closest("[data-shk]"); if (t) pick(t.getAttribute("data-shk")); });
  }
  function bshE(v) { return int(Math.round(v / 1e8)); }   // 같은 칸의 자릿수를 맞추려고 100억 미만도 정수로
  function bioSharePanel() {
    var D = bioShareData(bioLosRange()), T = D.T, p = function (x, y) { return y ? x / y * 100 : 0; };
    var head = '<section class="panel sg g-sh" id="bio-share"><header><div><h2>코스닥 중 바이오 비중</h2><p class="psub">기준: 상장 연도, 스팩 제외. 바이오는 신약·바이오, 의료기기, 진단·분석 업종의 합계. 오른쪽 금액은 바이오 / 코스닥 전체</p></div></header><div class="pbody">';
    var note = '<p class="snote">공모 규모는 확정 공모가 × 공모주식수, 인수 수수료는 확정 증권신고서(또는 투자설명서)의 총 인수대가입니다. 확정 인수대가에 반영된 성과수수료는 들어 있고, 확정 이후 회사가 재량으로 더 지급한 금액은 신고서에 없어 빠집니다. 수수료를 모두 확인한 2022년부터 표시하며, 기술특례 신약개발사만 다루는 다른 카드와 달리 일반상장과 의료기기·진단 회사도 포함합니다.' + (T.miss ? " 수수료를 아직 확인하지 못한 " + T.miss + "건은 수수료 합계에서 빠졌습니다." : "") + "</p></div></section>";
    if (!T.n) return head + '<div class="empty">고른 기간에 표시할 상장 건이 없습니다. 2022년 이후 상장 건만 집계합니다.</div>' + note;
    var all = D.rows.concat(D.rows.length > 1 ? [T] : []);
    var mx = Math.max.apply(null, [1].concat(all.map(function (o) { return Math.max(p(o.ba, o.a), p(o.bf, o.f)); })));
    var bar = function (k, b, a, what) {
      return '<div class="shb ' + k + '"><i style="width:' + (p(b, a) / mx * 46).toFixed(1) + '%"></i><b><span class="sr">' + what + " 비중 </span>" + f1(p(b, a), "%") + "</b><small>" + bshE(b) + " / " + bshE(a) + "억</small></div>";
    };
    return head + '<div class="legend"><span><i class="k-a"></i>공모 규모 비중</span><span><i class="k-f"></i>인수 수수료 비중</span></div><div class="shl">' + all.map(function (o) {
      return '<div class="shy' + (o === T ? " tot" : "") + '"><span>' + o.y + "</span><div>" + bar("a", o.ba, o.a, "공모 규모") + bar("f", o.bf, o.f, "인수 수수료") + "</div></div>";
    }).join("") + "</div>" + note;
  }

  // 주관사별 바이오 점유율(2027-01-02): 공동 주관은 확정 증권신고서의 인수 수량과 인수대가로 나눔
  var BU_COLOR = { "NH투자증권": 1, "미래에셋증권": 2, "한국투자증권": 3, "키움증권": 4, "삼성증권": 5, "KB증권": 6, "대신증권": 7 }, buNow = null;
  function buColor(k) { return "var(--sec" + (BU_COLOR[k] || 8) + ")"; }
  function uwParts(d) {   // [{k: 증권사, a: 인수분 공모액, f: 인수대가}]. 인수대가를 나눈 자료가 없으면 수량 비율로
    var g = {}, l = [], tot = 0, F = feeTotal(d), by = d.fee && d.fee.basis === "final" ? d.fee.by : d.fee_total && d.fee_total.by;
    var at = function (n) { n = uwKey(n); if (!g[n]) l.push(g[n] = { k: n, c: 0, a: 0, f: null }); return g[n]; };
    (d.underwriters || []).forEach(function (u) { var c = +String(u.udtcnt || "").replace(/[^\d]/g, "") || 0; at(u.actnmn).c += c; tot += c; });
    if (!tot) { l = []; g = {}; uwSet(d).forEach(function (n) { at(n).c = 1; tot++; }); }
    if (by && by.every(function (x) { return g[uwKey(x[0])]; })) by.forEach(function (x) { var o = at(x[0]); o.f = (o.f || 0) + x[1]; });
    else by = null;
    l.forEach(function (o) { o.a = d.offer_amount * o.c / tot; if (F != null && !by) o.f = F * o.c / tot; });
    return l;
  }
  function buData(R) {
    var g = {}, T = { n: 0, a: 0, f: 0, miss: 0, l: [] };
    data.deals.forEach(function (d) {
      var dt = listDate(d), y = dt ? +dt.slice(0, 4) : 0;
      if (d.market !== "KOSDAQ" || y < BSH_Y0 || !bioInR(y, R) || isSpac(d) || !candOk(d, "ipo") || !d.offer_amount || BSH_SECS.indexOf(feeSec(d)) < 0) return;
      T.n++; T.y0 = Math.min(T.y0 || y, y); T.y1 = Math.max(T.y1 || y, y); if (feeTotal(d) == null) T.miss++;
      uwParts(d).forEach(function (x) {
        var o = g[x.k]; if (!o) T.l.push(o = g[x.k] = { k: x.k, n: 0, a: 0, f: 0, ds: [] });
        o.n++; o.a += x.a; o.f += x.f || 0; T.a += x.a; T.f += x.f || 0; o.ds.push([d, x]);
      });
    });
    T.l.sort(function (a, b) { return Math.round(b.a - a.a) || (b.k === FOCUS_NAME) - (a.k === FOCUS_NAME) || a.k.localeCompare(b.k, "ko"); });
    return T;
  }
  function buP(o, m) { return o && buNow[m] ? o[m] / buNow[m] * 100 : 0; }
  function buSel() {
    var has = function (k) { return buNow.l.some(function (o) { return o.k === k; }); };
    return has(bioState.bu) ? bioState.bu : has(FOCUS_NAME) ? FOCUS_NAME : buNow.l[0].k;
  }
  function buTop(sel) {
    var at = buNow.l.filter(function (o) { return o.k === sel; })[0];
    var main = buNow.l.filter(function (o) { return BU_COLOR[o.k] || o.k === sel; }), rest = buNow.l.filter(function (o) { return main.indexOf(o) < 0; });
    var dn = function (m, cap) {
      var r = rest.reduce(function (s, o) { return s + buP(o, m); }, 0);
      return donutHtml(main.map(function (o) { return { k: o.k, q: buP(o, m) / 100, c: buColor(o.k), on: o.k === sel }; }).concat(rest.length ? [{ k: "그 외 " + rest.length + "개사", q: r / 100, c: "var(--sec8)" }] : []), cap, f1(buP(at, m), "%"), "주관사 구성");
    };
    return '<div class="dc">' + dn("a", "공모 규모") + dn("f", "인수 수수료") + '</div><p class="bul"><b>' + esc(sel) + "</b> 점유율 · " + (buNow.y0 === buNow.y1 ? buNow.y0 : buNow.y0 + "~" + buNow.y1) + "년 상장 " + buNow.n + "건</p>";
  }
  function buDeals(o) {
    return '<tr class="fxd"><td colspan="6"><div class="fxl"><p class="fxh"><span>딜 ' + o.n + "건 · 상장일</span><span>공모</span><span>수수료</span></p>" + o.ds.slice().sort(function (a, b) { return listDate(b[0]).localeCompare(listDate(a[0])); }).map(function (x) {
      var d = x[0], co = (d.underwriters || []).length > 1;
      return '<a class="fxi" href="#/deal/' + encodeURIComponent(d.deal_id) + '"><span class="n"><b>' + esc(name(d)) + "</b><small>" + listDate(d).replace(/-/g, ".") + (co ? " · 딜 전체 " + bshE(d.offer_amount) + "억" : "") + '</small></span><span class="r">' + bshE(x[1].a) + '억</span><span class="a">' + (x[1].f == null ? "미확인" : f1(x[1].f / 1e8) + "억") + "</span></a>";
    }).join("") + "</div></td></tr>";
  }
  function bioUwPanel() {
    buNow = buData(bioLosRange());
    var head = '<section class="panel sg g-sh" id="bio-uw"><header><div><h2>주관사별 바이오 점유율</h2><p class="psub">기준: 상장 연도, 코스닥, 스팩 제외. 바이오는 신약·바이오, 의료기기, 진단·분석 업종. 화면 위에서 고른 기간을 따르며 2022년부터 집계. 주관사를 누르면 딜 목록이 나옴</p></div></header><div class="pbody mgrp">';
    var note = '<p class="snote">공동 주관 딜은 확정 증권신고서의 회사별 인수 수량과 인수대가로 나눴고, 인수회사로만 참여한 몫도 그 회사에 넣었습니다. 건수는 참여한 회사마다 1건씩 셉니다. 확정 인수대가에 반영된 성과수수료는 들어 있고, 확정 이후 회사가 재량으로 더 지급한 금액은 신고서에 없어 빠집니다. 합병 등으로 이름이 바뀐 증권사는 지금 이름으로 합쳤습니다.' + (buNow.miss ? " 수수료를 아직 확인하지 못한 " + buNow.miss + "건은 수수료 합계에서 빠졌습니다." : "") + "</p></div></section>";
    if (!buNow.n) return head + '<div class="empty">고른 기간에 표시할 상장 건이 없습니다. 2022년 이후 상장 건만 집계합니다.</div>' + note;
    var sel = buSel(), cut = foldN(buNow.l.length);
    return head + '<div class="shx"><div class="but">' + buTop(sel) + '</div><div><table class="mini sect sht bux"><thead><tr><th>주관사</th><th class="num">건수</th><th class="num">공모(억)</th><th class="num">점유율</th><th class="num">수수료(억)</th><th class="num">점유율</th></tr></thead><tbody>' + buNow.l.map(function (o, i) {
      return '<tr class="go' + (o.k === sel ? " on" : "") + (o.k === FOCUS_NAME ? " focus" : i >= cut ? " xtra" : "") + '" tabindex="0" aria-expanded="false" data-bu="' + esc(o.k) + '"><td><i style="background:' + buColor(o.k) + '"></i>' + esc(o.k) + '</td><td class="num">' + o.n + '</td><td class="num">' + bshE(o.a) + '</td><td class="num"><b>' + f1(buP(o, "a"), "%") + '</b></td><td class="num">' + bshE(o.f) + '</td><td class="num"><b>' + f1(buP(o, "f"), "%") + "</b></td></tr>";
    }).join("") + "</tbody></table>" + (buNow.l.length > cut ? moreBtnHtml("div", buNow.l.length) : "") + "</div></div>" + note;
  }
  function buBind() {
    var box = app.querySelector("#bio-uw .shx");
    if (!box) return;
    var pick = function (k, fold) {
      var tr = Array.prototype.filter.call(box.querySelectorAll("tr[data-bu]"), function (x) { return x.dataset.bu === k; })[0];
      if (!tr) return;
      var open = fold && tr.getAttribute("aria-expanded") !== "true", old = box.querySelector("tr.fxd");
      if (old) old.remove();
      bioState.bu = k;
      box.querySelectorAll("tr[data-bu]").forEach(function (x) { x.classList.toggle("on", x === tr); x.setAttribute("aria-expanded", x === tr && open ? "true" : "false"); });
      box.querySelector(".but").innerHTML = buTop(k);
      if (open) tr.insertAdjacentHTML("afterend", buDeals(buNow.l.filter(function (o) { return o.k === k; })[0]));
    };
    box.querySelectorAll("tr[data-bu]").forEach(function (tr) {
      tr.addEventListener("click", function () { pick(tr.dataset.bu, true); });
      tr.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(tr.dataset.bu, true); } });
    });
    box.querySelector(".but").addEventListener("click", function (e) { var t = e.target.closest("[data-shk]"); if (t) pick(t.getAttribute("data-shk"), false); });
  }

  function renderBio() {
    if (losPop) losPopClose(false);
    document.title = "기술특례 바이오 · IPO Tracker";
    view = "bio";
    if (!bio) {
      app.innerHTML = '<div class="content"><div class="ledger"><div class="empty">기술특례 바이오 자료를 불러오지 못했습니다. 네트워크 연결을 확인한 뒤 새로 고침해 주십시오.</div></div></div>';
      return;
    }
    var BR = bioLosRange(), A = bio.attempts.filter(function (a) { return bioInR(a.y, BR); }), years = bioYears().filter(function (y) { return bioInR(y, BR); });
    var wide = window.innerWidth > 1060;
    var dc = deskCols(), W = dc ? deskColW(dc) : Math.max(300, Math.min(app.clientWidth - tocW() - 40, 1220)), H = dc === 3 ? 360 : W < 500 ? 240 : 270;   // 예심 결과·청구 시점 조건 그래프는 두 칸을 다 쓰는 카드
    var tab = BIO_TABS.some(function (t) { return t[0] === bioState.tab; }) ? bioState.tab : "kp";
    if (wide && (tab === "ls" || tab === "fl")) tab = "rv";

    // 1) 연도별 예비심사 결과
    var resItems = A.map(function (a) { return { y: a.y, k: a.outcome, x: a }; });
    var svgRes = bioStack({ years: years, W: W, H: H, series: BIO_RES, items: resItems, unit: "청구", aria: "연도별 상장예비심사 결과",
      extra: function (m, n) { return n ? " · 통과율 " + Math.round(m["승인"].length / n * 100) + "%" : ""; },
      label: function (m, n) { return Math.round(m["승인"].length / n * 100) + "%"; } });
    // 2) 심사 소요일 (연도별 중앙값)
    var W4 = W, H4 = H - 10, L = 44, R = 10, T = 22, B = 30, ih4 = H4 - T - B, band4 = (W4 - L - R) / years.length;
    var dser = [{ key: "승인", css: "var(--bar)", f: function (a) { return a.outcome === "승인"; } }, { key: "철회·미승인", css: "var(--mk-tech)", f: function (a) { return a.outcome !== "승인"; } }];
    var rvv = bioState.rvv === "days" ? "days" : "res";
    var dm = dser.map(function (s) {
      return years.map(function (y) {
        var xs = A.filter(function (a) { return a.y === y && s.f(a) && a.days > 0; }).sort(function (a, b) { return a.days - b.days; });
        return { med: median(xs.map(function (a) { return a.days; })), xs: xs };
      });
    });
    var dmax = niceMax(Math.max.apply(null, dm[0].concat(dm[1]).map(function (c) { return c.med || 0; }).concat([60])));
    var px = function (i) { return L + band4 * i + band4 / 2; }, py = function (v) { return T + ih4 - (v / dmax) * ih4; };
    var svgD = '<svg data-w="' + W4 + '" viewBox="0 0 ' + W4 + " " + H4 + '" role="img" aria-label="연도별 청구부터 결과까지 일수 중앙값">' +
      frame(W4, H4, L, R, T, B, dmax, years.map(String), function (v) { return int(Math.round(v)) + "일"; });
    dser.forEach(function (s, si) {
      var d = "", pen = false;
      dm[si].forEach(function (c, i) { if (c.med == null) { pen = false; return; } d += (pen ? "L" : "M") + px(i).toFixed(1) + "," + py(c.med).toFixed(1); pen = true; });
      svgD += '<path class="ln" style="stroke:' + s.css + '" d="' + d + '"/>';
    });
    years.forEach(function (y, i) {
      var tipH = "<b>" + y + "년 청구 · 결과까지 일수</b>" + dser.map(function (s, si) {
        var c = dm[si][i];
        return c.med == null ? "" : tipRow(s.css, s.key + " 중앙값", int(Math.round(c.med)) + "일 (" + c.xs.length + "건)") + nameList(c.xs, function (a) { return a.name + " " + a.days + "일"; });
      }).join("");
      if (!dm[0][i].xs.length && !dm[1][i].xs.length) tipH += "<div>청구 건 없음</div>";
      svgD += colHit(L + band4 * i, T, band4, ih4, tipH, y + "년") + '<line class="xh" x1="' + px(i) + '" x2="' + px(i) + '" y1="' + T + '" y2="' + (T + ih4) + '"/>' +
        dser.map(function (s, si) { var c = dm[si][i]; return c.med == null ? "" : '<circle class="dot" style="fill:' + s.css + '" cx="' + px(i) + '" cy="' + py(c.med) + '" r="3.5"/>'; }).join("") + "</g>";
    });
    svgD += "</svg>";

    // 3) 명단
    var q = bioState.q.trim();
    var list = bioList();
    var coTxt = function (c) { return c.nco + '<span class="lo-n' + (c.nlo ? "" : " z") + '">(' + c.nlo + ")</span>"; };
    var rowsH = list.map(function (c) {
      return '<tr class="go" tabindex="0" data-bio="' + esc(c.n) + '"><td class="c-date">' + esc(bioLD(c)) + '</td><td><span class="nm">' + hlName(c.n, q) + "</span>" +
        (c.cat === "B" ? '<span class="tag b-etc" title="경계 분류: 개량신약·약물전달·세포치료 중심 개발사">경계</span>' : "") + (c.glo ? '<span class="tag b-tech" title="해외 상대방 L/O 포함">해외 L/O</span>' : "") + "</td>" +
        '<td class="hide-m">' + esc(c.desc || "") + '</td><td>' + esc(c.top || "-") + '</td><td class="num">' + coTxt(c) + '</td><td class="num hide-m">' + c.np + "</td></tr>";
    }).join("");
    var cardsH = list.map(function (c) {
      return '<a class="bcard" href="#/bio/' + encodeURIComponent(c.n) + '">' +
        '<div class="b1"><span class="nm">' + hlName(c.n, q) + "</span>" + (c.cat === "B" ? '<span class="tag b-etc">경계</span>' : "") +
        (c.glo ? '<span class="tag b-tech">해외 L/O</span>' : "") + '<span class="stg">' + esc(c.top || "-") + "</span></div>" +
        '<div class="b2"><span class="mono">' + esc(bioLD(c)) + "</span>" + (c.desc ? " · " + esc(c.desc) : "") + "</div>" +
        '<div class="b3"><span>계약(L/O)<b>' + coTxt(c) + "</b></span><span>파이프라인<b>" + c.np + "</b></span></div></a>";
    }).join("");
    var listPanel = '<section class="panel bio-list sg g-ls" id="bio-list"><header><div><h2>기술특례 신약개발사 명단 <span class="cnt">' + list.length + (list.length !== bio.companies.length ? " / " + bio.companies.length : "") + "</span></h2>" +
      "</div>" + bioFilterBtn("c") + "</header>" +
      '<div class="pbody">' + bioFChips("c") +
      '<div class="scroll bio-box"><table class="mini bio-t"><thead><tr><th>상장일</th><th>회사</th><th class="hide-m">사업</th><th>선두 단계</th><th class="num" title="기술이전(L/O)과 공동연구·공동개발 계약 수, 괄호는 L/O 수">계약(L/O)</th><th class="num hide-m">파이프라인</th></tr></thead><tbody id="bio-rows">' +
      (rowsH || '<tr><td colspan="6" class="muted">조건에 맞는 회사가 없습니다.</td></tr>') + "</tbody></table></div>" +
      '<div class="bcards">' + (cardsH || '<div class="empty">조건에 맞는 회사가 없습니다.</div>') + "</div></div></section>";
    // 4) 철회·미승인 명단
    var fails = bioFails();
    var nFailAll = bio.attempts.filter(function (a) { return a.outcome !== "승인"; }).length;
    var failPanel = '<section class="panel bio-failp sg g-fl" id="bio-fails"><header><div><h2>철회·미승인 명단 <span class="cnt">' + fails.length + (fails.length !== nFailAll ? " / " + nFailAll : "") + "</span></h2></div>" +
      bioFilterBtn("f") + "</header>" +
      '<div class="pbody bio-boxw">' + bioFChips("f") + (fails.length ? table(["청구일", "회사", "결과", "선두 단계", "L/O", "소요일", "보도된 사유"], fails.map(function (a) {
        var inList = bioByName[a.name];
        return [esc(a.req), inList ? '<a href="#/bio/' + encodeURIComponent(a.name) + '">' + esc(a.name) + "</a>" : esc(a.name), esc(a.outcome), esc(a.stage),
          a.lo == null ? '<span class="dim">확인 못함</span>' : a.lo ? "있음" : "없음", a.days ? int(a.days) + "일" : "-", esc(a.reason || "-")];
      }), [5], "bio-fail") : '<p class="muted">조건에 맞는 건이 없습니다.</p>') + '<div class="bcards fails">' + fails.map(function (a) {
        var inList = bioByName[a.name];
        var head = '<div class="b1"><span class="nm">' + esc(a.name) + '</span><span class="tag ' + (a.outcome === "미승인" ? "b-rej" : "b-etc") + '">' + esc(a.outcome) + '</span><span class="stg mono">' + esc(a.req) + "</span></div>" +
          '<div class="b3"><span>선두 단계<b class="t">' + esc(a.stage) + '</b></span><span>L/O<b class="t">' + (a.lo == null ? "확인 못함" : a.lo ? "있음" : "없음") + "</b></span>" + (a.days ? "<span>소요<b>" + int(a.days) + "일</b></span>" : "") + "</div>" +
          (a.reason ? '<div class="b4">' + esc(a.reason) + "</div>" : "");
        return inList ? '<a class="bcard" href="#/bio/' + encodeURIComponent(a.name) + '">' + head + "</a>" : '<div class="bcard">' + head + "</div>";
      }).join("") + "</div></div></section>";

    var stabs = '<div class="stabs" role="tablist" aria-label="바이오 통계 분류">' + BIO_TABS.map(function (t) {
      return '<button type="button" role="tab" data-st="' + t[0] + '" class="t-' + t[0] + '" aria-selected="' + (t[0] === tab) + '">' + t[1] + "</button>"; }).join("") + "</div>";
    var bR = bioLosRange(), bYS = bioLosYears(), bTxt = bR[0] === bR[1] ? bR[0] + "년" : bR[0] + "~" + bR[1] + "년";
    var bfilt = '<div class="sfilters glass bfilt" role="group" aria-label="바이오 기간"><span class="fl-t">기간</span>' + bioLosCtl(bR, bYS) + '<b class="fl-rg">' + bTxt + "</b></div>";
    var bTabName = "핵심 지표";
    app.innerHTML = '<div class="content bio-page" data-st="' + tab + '">' + plabelHtml(bTabName, bTxt) + bfilt +
      '<div class="bio-cols"><div class="bio-r">' + bioLosPanel() + '<div class="stabs-row"><div class="stabs-w st-tw">' + stabs + "</div>" +
      psegHtml(BIO_LOS_Q.map(function (q) { return [q[0], q[0] === "cust" ? "연도" : q[1]]; }), bioLosQ(bR, bYS), "바이오") + lsBtnHtml("바이오") + "</div>" + bioScorePanel() +
      '<section class="panel sg g-rv wide" id="bio-res"><header><div><h2>예심 결과와 심사기간</h2><p class="psub">기준: 청구 연도, ' + bioLosText(BR) + ". 청구 " + A.length + "건" +
      (rvv === "res" ? ", 연도별 결과와 통과율" : ", 청구부터 결과까지 일수의 연도별 중앙값(연도별 표본이 적어 흔들림에 주의)") + "</p></div>" +
      segBtns("data-brv", [["res", "결과"], ["days", "심사기간"]], rvv) + "</header>" +
      (rvv === "res" ? '<div class="pbody chart">' + bioLegend(BIO_RES, resItems) + svgRes + "</div>"
        : '<div class="pbody chart"><div class="legend">' + dser.map(function (s) { return '<span><i class="ln-key" style="background:' + s.css + '"></i>' + s.key + " 중앙값</span>"; }).join("") + "</div>" + svgD + "</div>") + "</section>" +
      bioSharePanel() + bioUwPanel() + bioCondPanel(W, H - 10) + bioValPanel() + bioGradePanel() +
      '</div><div class="bio-l">' + listPanel + failPanel + "</div></div>" +
      '<p class="note">' + esc(bio.note) + " 출처: " + esc(bio.sources) + ". 생성 " + esc(bio.generated) + ".</p></div>";
    bindChart();
    cardsLayout(app.querySelector(".bio-page"), BIO_ORDER, BIO_WIDE, "바이오", BIO_ROWS);
    bindBio(); bindBioSearch();
  }
  // ---- 바이오 명단·철회 명단 필터 (딜 목록과 같은 필터 버튼·패널)
  var BIO_STAGES = ["탐색·연구", "전임상", "임상 1상", "임상 2상", "임상 3상·허가심사", "상용화", "기재 불명확"];
  // 예비심사 승인 후 아직 상장 전인 회사는 상장일 대신 '상장 예정'
  function bioLD(c) { return c.list_date || "상장 예정"; }
  function bioEraOf(y) { for (var i = 0; i < BIO_ERAS.length; i++) if (y >= BIO_ERAS[i][1] && y <= BIO_ERAS[i][2]) return BIO_ERAS[i][0]; return ""; }
  function bioLoKey(c) { return c.nlo ? (c.glo ? "해외 L/O" : "국내 L/O만") : "L/O 없음"; }
  function bioFailStage(a) { return /확인/.test(a.stage || "") ? "확인 못함" : a.stage === "임상 3상" ? "임상 3상·허가심사" : a.stage; }
  // 각 필터: 키, 제목, 선택지 [값, 표시], 한 행이 어떤 값인지
  var BIO_FDEF = {
    c: [
      { k: "sort", t: "정렬", single: true, opts: [["-1", "상장일 최근순"], ["1", "상장일 오래된순"]] },
      { k: "cat", t: "분류", opts: [["A", "신약개발"], ["B", "경계(개량신약·약물전달·세포치료)"]], of: function (c) { return c.cat; } },
      { k: "era", t: "상장 연도", opts: BIO_ERAS.map(function (e) { return [e[0], e[0]]; }), of: function (c) { return bioEraOf(+(c.list_date || c.req || "").slice(0, 4)); } },
      { k: "top", t: "선두 단계", opts: BIO_STAGES.map(function (s) { return [s, s]; }), of: function (c) { return c.top; } },
      { k: "lo", t: "기술이전(L/O)", opts: [["해외 L/O", "해외 상대방 L/O"], ["국내 L/O만", "국내 L/O만"], ["L/O 없음", "L/O 없음"]], of: bioLoKey },
      { k: "route", t: "상장 경로", opts: null, of: function (c) { return c.route || "기타"; } },
      { k: "prior", t: "예심 이력", opts: [["재도전", "예심 탈락 후 재도전 상장"], ["첫 시도", "첫 청구에 상장"]], of: function (c) { return c.prior_fail ? "재도전" : "첫 시도"; } },
      { k: "proj", t: "추정 손익표", opts: [["있음", "있음"], ["없음", "없음"]], of: function (c) { return c.proj_yes ? "있음" : "없음"; } }
    ],
    f: [
      { k: "sort", t: "정렬", single: true, opts: [["-1", "청구일 최근순"], ["1", "청구일 오래된순"]] },
      { k: "res", t: "결과", opts: [["철회", "철회"], ["미승인", "미승인"]], of: function (a) { return a.outcome; } },
      { k: "era", t: "청구 연도", opts: BIO_ERAS.map(function (e) { return [e[0], e[0]]; }), of: function (a) { return bioEraOf(a.y); } },
      { k: "stage", t: "선두 단계", opts: ["전임상", "임상 1상", "임상 2상", "임상 3상·허가심사", "상용화", "탐색·연구", "확인 못함"].map(function (s) { return [s, s]; }), of: bioFailStage },
      { k: "lo", t: "청구 시점 L/O", opts: [["있음", "있음"], ["없음", "없음"], ["확인 못함", "확인 못함"]], of: function (a) { return a.lo == null ? "확인 못함" : a.lo ? "있음" : "없음"; } },
      { k: "later", t: "이후 상장", opts: [["상장", "이후 상장함"], ["미상장", "아직 미상장"]], of: function (a) { return bioByName[a.name] ? "상장" : "미상장"; } }
    ]
  };
  var bioF = { c: { sort: "-1" }, f: { sort: "-1" } };
  function bioFdefs(sc) {
    return BIO_FDEF[sc].map(function (d) {
      if (d.opts) return d;
      var seen = {};
      bio.companies.forEach(function (c) { seen[d.of(c)] = (seen[d.of(c)] || 0) + 1; });
      return Object.assign({}, d, { opts: Object.keys(seen).sort(function (a, b) { return seen[b] - seen[a]; }).map(function (v) { return [v, v]; }) });
    });
  }
  function bioSel(sc, k) { var v = bioF[sc][k]; return Array.isArray(v) ? v : []; }
  function bioPass(sc, x, skip) {
    return BIO_FDEF[sc].every(function (d) {
      if (d.single || d.k === skip) return true;
      var s = bioSel(sc, d.k);
      return !s.length || s.indexOf(d.of(x)) >= 0;
    });
  }
  function bioActive(sc) {
    var out = [];
    bioFdefs(sc).forEach(function (d) {
      if (d.single) { if (bioF[sc][d.k] !== "-1") out.push({ k: d.k, v: null, t: d.opts.filter(function (o) { return o[0] === bioF[sc][d.k]; })[0][1] }); return; }
      bioSel(sc, d.k).forEach(function (v) { var o = d.opts.filter(function (x) { return x[0] === v; })[0]; out.push({ k: d.k, v: v, t: (o ? o[1] : v) }); });
    });
    return out;
  }
  var FILTER_SVG = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h14M6 10h8M8.5 15h3" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>';
  function bioFilterBtn(sc) {
    var n = bioActive(sc).length;
    return '<button type="button" class="fbtn bfbtn' + (n ? " on" : "") + '" data-bf="' + sc + '" aria-haspopup="dialog" aria-expanded="false" aria-label="필터' + (n ? " " + n + "개 적용" : "") + '">' + FILTER_SVG +
      (n ? '<span class="fb-n">' + n + "</span>" : "") + "</button>";
  }
  function bioFChips(sc) {
    var act = bioActive(sc), qq = sc === "c" ? bioState.q.trim() : "";
    if (!act.length && !qq) return "";
    return '<div class="afilters" aria-label="적용된 필터">' + (qq ? '<button type="button" class="af" data-bqc="1" aria-label="검색어 ' + esc(qq) + ' 해제">"' + esc(qq) + '" 포함' +
      '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg></button>' : "") + act.map(function (f) {
      return '<button type="button" class="af" data-bsc="' + sc + '" data-bk="' + f.k + '" data-bv="' + esc(f.v == null ? "" : f.v) + '" aria-label="' + esc(f.t) + ' 필터 해제">' + esc(f.t) +
        '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg></button>';
    }).join("") + '<button type="button" class="linkbtn" data-breset="' + sc + '">모두 지우기</button></div>';
  }
  // 바이오 공통 기간: 회사는 상장 연도(예정은 마지막 연도), 예심 시도는 청구 연도
  function bioInR(y, R) { R = R || bioLosRange(); return y >= R[0] && y <= R[1]; }
  function bioCoIn(c, R) { return bioInR(bioLosYearOf(c), R); }
  function bioList() {
    var q = bioState.q.trim(), dir = +bioF.c.sort;
    return bio.companies.filter(function (c) {
      if (!bioCoIn(c) || !bioPass("c", c)) return false;
      if (q && findMatch(c.n, q) === -1 && findMatch((c.kind_name || "") + " " + (c.desc || ""), q) === -1 && !fuzzyMatch(c.n, q)) return false;
      return true;
    }).sort(function (a, b) { var x = a.list_date || "9999", y = b.list_date || "9999"; return (x < y ? -1 : x > y ? 1 : a.n < b.n ? -1 : 1) * dir; });
  }
  function bioFails() {
    var dir = +bioF.f.sort;
    return bio.attempts.filter(function (a) { return a.outcome !== "승인" && bioInR(a.y) && bioPass("f", a); })
      .sort(function (a, b) { return (a.req < b.req ? -1 : a.req > b.req ? 1 : 0) * dir; });
  }
  var bfOpen = null;
  function bfBody(sc) {
    var rows = sc === "c" ? bio.companies : bio.attempts.filter(function (a) { return a.outcome !== "승인"; });
    var h = bioFdefs(sc).map(function (d) {
      var cnt = {};
      if (!d.single) rows.forEach(function (x) { if (bioPass(sc, x, d.k)) { var v = d.of(x); cnt[v] = (cnt[v] || 0) + 1; } });
      var opts = d.opts.filter(function (o) { return d.single || cnt[o[0]] || bioSel(sc, d.k).indexOf(o[0]) >= 0; });
      return '<div class="fp-sec"><div class="fp-h">' + esc(d.t) + (d.single ? "" : "<small>여러 개 선택</small>") + '</div><div class="fp-opts">' + opts.map(function (o) {
        var on = d.single ? bioF[sc][d.k] === o[0] : bioSel(sc, d.k).indexOf(o[0]) >= 0;
        return '<button type="button" class="fo" data-k="' + d.k + '" data-v="' + esc(o[0]) + '" aria-pressed="' + on + '">' + esc(o[1]) + (d.single ? "" : '<span class="n">' + (cnt[o[0]] || 0) + "</span>") + "</button>";
      }).join("") + "</div></div>";
    }).join("");
    var n = sc === "c" ? bioList().length : bioFails().length;
    return h + '<div class="fp-foot"><span class="sp"></span><button type="button" class="linkbtn" id="bf-reset">초기화</button>' +
      '<button type="button" class="fp-done" id="bf-done">' + n + (sc === "c" ? "곳" : "건") + " 보기</button></div>";
  }
  function bfBind() {
    var o = bfOpen; if (!o) return;
    o.body.querySelectorAll(".fo").forEach(function (b) {
      b.addEventListener("click", function () {
        var d = BIO_FDEF[o.sc].filter(function (x) { return x.k === b.dataset.k; })[0];
        if (d.single) bioF[o.sc][d.k] = b.dataset.v;
        else {
          var s = bioSel(o.sc, d.k).slice(), i = s.indexOf(b.dataset.v);
          if (i >= 0) s.splice(i, 1); else s.push(b.dataset.v);
          bioF[o.sc][d.k] = s;
        }
        bfRefresh();
      });
    });
    o.body.querySelector("#bf-reset").addEventListener("click", function () { bioF[o.sc] = { sort: "-1" }; bfRefresh(); });
    o.body.querySelector("#bf-done").addEventListener("click", function () { bfClose(true); });
  }
  function bfRerender() { var y = window.scrollY; renderBio(); window.scrollTo(0, y); }
  function bfRefresh() {
    var o = bfOpen; if (!o) return;
    var sc = o.body.scrollTop;
    bfRerender();
    var nb = app.querySelector('[data-bf="' + o.sc + '"]');
    if (nb) { nb.setAttribute("aria-expanded", "true"); nb.classList.add("open"); o.btn = nb; }
    o.body.innerHTML = bfBody(o.sc); o.body.scrollTop = sc; bfBind();
  }
  function bfShow(sc, btn) {
    if (bfOpen) bfClose(false);
    var mobile = window.matchMedia("(max-width: 719px)").matches;
    var wrap = document.createElement("div");
    wrap.className = "dd-layer fp-layer" + (mobile ? " sheet-mode" : "");
    wrap.innerHTML = (mobile ? '<div class="dd-scrim"></div>' : "") +
      '<div class="dd-panel fp-panel" role="dialog" aria-label="' + (sc === "c" ? "명단 필터" : "철회·미승인 명단 필터") + '">' +
      (mobile ? '<div class="dd-top"><span class="grab" aria-hidden="true"></span><b>' + (sc === "c" ? "명단 필터" : "철회·미승인 명단 필터") + "</b></div>" : "") +
      '<div class="dd-body fp-body"></div></div>';
    document.body.appendChild(wrap);
    var panel = wrap.querySelector(".dd-panel");
    bfOpen = { sc: sc, btn: btn, wrap: wrap, panel: panel, body: wrap.querySelector(".fp-body"), mobile: mobile };
    if (mobile) overlayOpen(function () { bfClose(false); });
    bfOpen.body.innerHTML = bfBody(sc); bfBind();
    btn.setAttribute("aria-expanded", "true"); btn.classList.add("open");
    if (!mobile) {
      var r = btn.getBoundingClientRect();
      panel.style.width = Math.min(400, window.innerWidth - 16) + "px";
      panel.style.left = Math.max(8, Math.min(r.right - panel.offsetWidth, window.innerWidth - panel.offsetWidth - 8)) + "px";
      var below = window.innerHeight - r.bottom - 20, above = r.top - 20;
      if (below >= 320 || below >= above) { panel.style.top = (r.bottom + 6) + "px"; panel.style.maxHeight = Math.max(240, below) + "px"; }
      else { panel.classList.add("up"); panel.style.maxHeight = above + "px"; panel.style.top = Math.max(8, r.top - 6 - Math.min(panel.scrollHeight, above)) + "px"; }
    }
    var first = panel.querySelector('.fo[aria-pressed="true"]') || panel.querySelector(".fo");
    if (first) first.focus({ preventScroll: true });
    panel.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); bfClose(true); } });
    var scrim = wrap.querySelector(".dd-scrim");
    if (scrim) scrim.addEventListener("click", function () { bfClose(true); });
  }
  function bfClose(refocus) {
    var o = bfOpen; if (!o) return;
    bfOpen = null;
    if (o.mobile) overlayDone();
    var btn = app.querySelector('[data-bf="' + o.sc + '"]');
    if (btn) { btn.setAttribute("aria-expanded", "false"); btn.classList.remove("open"); }
    if (o.mobile) { o.wrap.classList.add("closing"); setTimeout(function () { o.wrap.remove(); }, 150); } else fadeOut(o.wrap);
    if (refocus && btn) btn.focus({ preventScroll: true });
  }
  document.addEventListener("pointerdown", function (e) {
    if (bfOpen && !bfOpen.mobile && !e.target.closest(".fp-panel") && !e.target.closest("[data-bf]")) bfClose(false);
  }, true);
  function bindBio() {
    bindToc();
    buBind();
    app.querySelectorAll(".pseg [data-sq]").forEach(function (b) {
      b.addEventListener("click", function () {
        if (b.dataset.sq === "cust") { cfShow(); return; }
        var nb = app.querySelector('.bfilt [data-losq="' + b.dataset.sq + '"]'); if (nb) nb.click();
      });
    });
    var lsb = app.querySelector(".lsbtn"); if (lsb) lsb.addEventListener("click", function () { cfShow(true); });
    [["data-brv", "rvv"], ["data-bcv", "cv"], ["data-bvv", "vv"]].forEach(function (x) {
      app.querySelectorAll("[" + x[0] + "]").forEach(function (b) { b.addEventListener("click", function () { bioState[x[1]] = b.getAttribute(x[0]); var y = window.scrollY; renderBio(); window.scrollTo(0, y); }); });
    });
    var qi = document.getElementById("bio-q");
    if (qi) qi.addEventListener("input", function () {
      bioState.q = qi.value;
      var keep = qi.selectionStart;
      bfRerender();
      var n = document.getElementById("bio-q"); if (n) { n.focus({ preventScroll: true }); try { n.setSelectionRange(keep, keep); } catch (e) { /* 무시 */ } }
    });
    app.querySelectorAll("[data-bf]").forEach(function (b) {
      b.addEventListener("click", function () { if (bfOpen && bfOpen.sc === b.dataset.bf) bfClose(true); else bfShow(b.dataset.bf, b); });
    });
    app.querySelectorAll(".af[data-bsc]").forEach(function (b) {
      b.addEventListener("click", function () {
        var sc = b.dataset.bsc, k = b.dataset.bk;
        if (k === "sort") bioF[sc].sort = "-1";
        else bioF[sc][k] = bioSel(sc, k).filter(function (v) { return v !== b.dataset.bv; });
        bfRerender();
      });
    });
    app.querySelectorAll("[data-breset]").forEach(function (b) {
      b.addEventListener("click", function () { bioF[b.dataset.breset] = { sort: "-1" }; if (b.dataset.breset === "c") bioState.q = ""; bfRerender(); });
    });
    var bqc = app.querySelector("[data-bqc]");
    if (bqc) bqc.addEventListener("click", function () { bioState.q = ""; bfRerender(); });
    bindBioLos();
    app.querySelectorAll(".bio-page .stabs button[data-st]").forEach(function (b) {
      b.addEventListener("click", function () { bioSetTab(b.dataset.st); stabsJump(app.querySelector(".bio-page"), 90); });
    });
    app.querySelectorAll(".bio-page tr[data-go]").forEach(function (tr) {
      var fn = function () { var g = tr.dataset.go.split("|"); bioGo(g[0], g[1]); };
      tr.addEventListener("click", fn);
      tr.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fn(); } });
    });
    app.querySelectorAll("tr[data-bio]").forEach(function (tr) {
      var go = function () { goPath("/bio/" + encodeURIComponent(tr.dataset.bio)); };
      tr.addEventListener("click", function (e) { if (!e.target.closest("a")) go(); });
      tr.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
    });
  }
  // 상세: 증권신고서 정리 섹션 (바이오 시트와 딜 시트가 함께 씀)
  function bioSections(c) {
    var h = "";
    var srcNote = c.basis + " 기준" + (c.rcp ? " · 최초 신고서 " + dartLink(c.rcp) : "") + " · 숫자 뒤 [줄]은 신고서 본문 줄번호(정리용 텍스트 기준)";
    if (c.lic_sum) h += section("기술이전·계약 요약", "<p>" + esc(c.lic_sum) + "</p>", true);
    var day = function (x) { return String(x || "").replace(/\s*[(（].*$/, "").replace(/\s*;.*$/, "") || "-"; };
    var dirCls = function (d) { return /L\/O|플랫폼|옵션/.test(d || "") ? "lo" : /L\/I/.test(d || "") ? "li" : "etc"; };
    var nz = function (v) { return v && !/^(기재 ?없음|비공개|해당 ?없음|미기재|-)/.test(v) ? v : ""; };
    var noEn = function (v) { return String(v || "").replace(/\s*\((?=[A-Za-z])[^)]*\)/g, "").trim(); };
    var noParen = function (v) { return String(v || "").replace(/\s*[(（][^)）]*[)）]/g, "").trim(); };
    var shortAmt = function (x) {
      var t = nz(x.total) || (nz(x.upfront) ? "선급금 " + nz(x.upfront) : "");
      var cut = t.replace(/\s*[(（;].*$/, "");
      return { full: t, short: cut.length > 34 ? cut.slice(0, 33) + "…" : cut };
    };
    var ym = function (x) { var m = String(x || "").match(/((?:19|20)\d{2})[.\-\/년\s]*(\d{1,2})?/); return m ? m[1] + (m[2] ? "." + ("0" + m[2]).slice(-2) : "") : "-"; };
    if (c.cdeals.length) {
      var cd = c.cdeals.slice().sort(function (a, b) { return ym(a.date) < ym(b.date) ? -1 : ym(a.date) > ym(b.date) ? 1 : 0; });
      var nLo = cd.filter(function (x) { return dirCls(x.dir) === "lo"; }).length;
      var sum = '<div class="tsum"><span>L/O <b>' + nLo + "</b></span><span>공동연구·공동개발 <b>" + (cd.length - nLo) + "</b></span>" + (c.glo ? '<span class="tag b-tech">해외 L/O 포함</span>' : "") + "</div>";
      h += section("기술이전·공동연구 계약", sum + '<div class="scroll"><table class="mini btbl"><thead><tr><th>체결</th><th>유형</th><th>대상 자산 · 상대방</th><th class="hide-m">규모</th><th class="num hide-m">줄</th></tr></thead><tbody>' +
        cd.map(function (x) {
          var a = shortAmt(x), co = noParen(nz(x.country));
          return '<tr><td class="c-ym">' + esc(ym(x.date)) + '</td><td><span class="ty ' + dirCls(x.dir) + '">' + esc(dirCls(x.dir) === "lo" ? (/플랫폼/.test(x.dir) ? "플랫폼" : /옵션/.test(x.dir) ? "옵션" : "L/O") : "공동") + "</span></td>" +
            '<td><b class="as">' + esc(x.asset || "-") + '</b><span class="pt">' + esc(x.partner || "-") + (co ? " · " + esc(co) : "") + "</span>" +
            (a.short ? '<span class="am show-m">' + esc(a.short) + "</span>" : "") + "</td>" +
            '<td class="hide-m c-am"' + (a.full ? ' title="' + esc(a.full) + '"' : "") + ">" + (a.short ? esc(a.short) : '<span class="dim">비공개·미기재</span>') + "</td>" +
            '<td class="num hide-m dim">' + esc(x.src || "") + "</td></tr>";
        }).join("") + "</tbody></table></div>" +
        '<p class="snote">' + srcNote + " 기술도입(L/I)·물질이전(MTA)·공급 계약 등은 뺐습니다.</p>", true, cd.length);
    }
    if (c.pipes.length) {
      var SR = { "상용화": 0, "임상 3상·허가심사": 1, "임상 2상": 2, "임상 1상": 3, "전임상": 4, "탐색·연구": 5, "플랫폼": 6, "기재 불명확": 7 };
      var pp = c.pipes.slice().sort(function (a, b) { return (SR[a.s] != null ? SR[a.s] : 8) - (SR[b.s] != null ? SR[b.s] : 8); });
      var sc = {}; pp.forEach(function (p) { sc[p.s || "기재 불명확"] = (sc[p.s || "기재 불명확"] || 0) + 1; });
      var psum = '<div class="tsum">' + Object.keys(sc).sort(function (a, b) { return (SR[a] != null ? SR[a] : 8) - (SR[b] != null ? SR[b] : 8); }).map(function (k) { return "<span>" + esc(k) + " <b>" + sc[k] + "</b></span>"; }).join("") + "</div>";
      h += section("파이프라인 (신고서 시점)", psum + '<div class="scroll"><table class="mini btbl"><thead><tr><th>자산</th><th class="hide-m">모달리티</th><th>적응증</th><th>단계</th></tr></thead><tbody>' +
        pp.map(function (p) {
          return '<tr><td><b class="as">' + esc(p.asset || "-") + '</b><span class="pt show-m">' + esc(noEn(p.modality)) + "</span></td>" +
            '<td class="hide-m">' + esc(noEn(p.modality) || "-") + "</td><td>" + (nz(p.ind) ? esc(p.ind) : '<span class="dim">-</span>') + "</td>" +
            '<td><span class="stg s' + (SR[p.s] != null ? SR[p.s] : 8) + '"' + (p.stage ? ' title="' + esc("신고서: " + p.stage) + '"' : "") + ">" + esc(p.s || "-") + "</span></td></tr>";
        }).join("") + "</tbody></table></div>" +
        '<p class="snote">앞선 단계 순. 단계는 신고서 문구를 구간으로 분류한 값입니다.</p>', true, pp.length);
    }
    if (c.proj) {
      var P = c.proj;
      h += section("추정 손익 (공모가 산정용)", table([P.unit || "단위"].concat(P.years.map(function (y, i) { return esc(y) + (P.ae[i] && /실적|A/.test(P.ae[i]) ? " 실적" : ""); })),
        P.rows.map(function (r) { return [esc(r.item)].concat(r.v.map(function (v) { return esc(v == null ? "-" : v); })); }), P.years.map(function (_, i) { return i + 1; }), "bio-proj") +
        '<p class="snote">' + esc(P.basis || "") + (P.src ? " · 줄 " + esc(P.src) : "") + "</p>", false, P.rows.length);
    } else h += section("추정 손익", '<p class="muted">신고서에 추정 손익표가 없습니다(2005~2010년 상장 구형 신고서 등).</p>', false);
    if (c.val) {
      var VL = { target_year: "추정 기준연도", discount_rate: "할인율", pv_net_income: "현가 순이익", per: "적용 PER", peer_companies: "비교기업", equity_value: "평가 시가총액", value_per_share: "주당 평가가액", ipo_discount: "공모가 할인율", notes: "비고" };
      h += section("공모가 산정", '<dl class="kv">' + Object.keys(VL).filter(function (k) { return c.val[k]; }).map(function (k) { return "<dt>" + VL[k] + "</dt><dd>" + esc(c.val[k]) + "</dd>"; }).join("") + "</dl>", false);
    }
    var att = bio.attempts.filter(function (a) { return a.name === c.n; });
    if (att.length) h += section("상장예비심사 이력", '<ul class="bitems">' + att.map(function (a) {
      return '<li><div class="i1"><span class="ty ' + (a.outcome === "승인" ? "lo" : a.outcome === "미승인" ? "rej" : "etc") + '">' + esc(a.outcome) + '</span><b class="mono">' + esc(a.req) + (a.res ? " → " + esc(a.res) : "") + "</b>" +
        (a.days ? '<span class="dt">' + int(a.days) + "일</span>" : "") + "</div>" +
        '<div class="i2">선두 ' + esc(a.stage) + " · L/O " + (a.lo == null ? "확인 못함" : a.lo ? "있음" : "없음") + "</div>" +
        (a.outcome !== "승인" && a.reason ? '<div class="i3">' + esc(a.reason) + "</div>" : "") + "</li>";
    }).join("") + "</ul>" +
      '<p class="snote">출처: KIND 상장예비심사 결과. 탈락 건 프로필은 언론·공시 조사.</p>', att.length > 1, att.length);
    if (c.caveats && c.caveats.length) h += section("확인이 필요한 점", "<ul class=\"bio-cav\">" + c.caveats.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul>", false, c.caveats.length);
    return h;
  }
  function setNav(idx, len, prevFn, nextFn) {
    document.getElementById("sheet-pos").textContent = idx >= 0 ? (idx + 1) + " / " + len : "";
    var pb = document.getElementById("s-prev"), nb = document.getElementById("s-next");
    pb.disabled = !prevFn; nb.disabled = !nextFn;
    pb.onclick = prevFn || null; nb.onclick = nextFn || null;
  }
  function bioChips(c) {
    return (c.cat === "B" ? '<span class="tag b-etc" title="경계 분류: 개량신약·약물전달·세포치료 중심 개발사">경계</span>' : "") +
      (c.prior_fail ? '<span class="tag b-etc" title="상장 전 예비심사 철회·미승인 이력">재도전 ' + c.prior_fail + "회</span>" : "");
  }
  // 신약 개발사 블록: 딜 카드와 바이오 카드가 같은 함수로 그립니다(같은 회사면 같은 내용).
  // withDeal이면 딜 카드에 이미 있는 상장일·희망 밴드는 빼고, hasCompany면 회사 개요도 뺍니다.
  function bioDetail(c, withDeal, hasCompany) {
    var tm = function (k, v, sub) { return '<div><span class="k">' + k + '</span><span class="v">' + v + "</span>" + (sub ? '<span class="s">' + sub + "</span>" : "") + "</div>"; };
    var txt = function (s) { return '<span style="font-family:var(--f-body);font-size:14.5px">' + esc(s || "-") + "</span>"; };
    var h = withDeal ? '<h3 class="bio-hd">신약 개발 · 상장 당시 증권신고서 정리<span>기술특례 신약개발사 케이스 스터디</span></h3>' : "";
    if (c.basis === "최초 증권신고서") h += '<p class="notice warn">최초 증권신고서 기준입니다. 이후 정정 신고서에서 공모가·추정치가 바뀌었을 수 있습니다.</p>';
    if (c.biz && !hasCompany) h += '<section class="company" aria-label="회사 개요"><h3>회사 개요</h3><p>' + esc(c.biz) + '</p><div class="cmeta"><span><b>분류</b>' + esc(c.desc || "-") + "</span>" + (c.kind_name ? "<span><b>현재 사명</b>" + esc(c.kind_name) + "</span>" : "") + '</div><p class="csrc">증권신고서 사업의 개요를 바탕으로 요약' + (c.rcp ? " · " + dartLink(c.rcp) : "") + "</p></section>";
    h += '<div class="terms' + (withDeal ? " t6" : "") + '">' + (withDeal ? "" : tm("상장일", esc(bioLD(c))) + tm("희망 밴드", txt(c.band))) +
      tm("기술평가", txt(c.grade && c.grade !== "기재 없음" ? c.grade.replace("+", "·") : "확인 못함"), esc(c.route || "")) +
      tm("심사 소요", c.rev_days ? int(c.rev_days) + "<small>일</small>" : "-", c.req ? "청구 " + esc(c.req) : "") +
      tm("계약(L/O)", int(c.nco) + "<small>(" + c.nlo + ")건</small>", "L/O·공동연구" + (c.glo ? " · 해외 L/O 포함" : "")) + tm("파이프라인", int(c.np) + "<small>개</small>") +
      tm("선두 단계", txt(c.top)) + tm("흑자전환 추정", c.be_year ? c.be_year + "<small>년</small>" : "-", c.disc ? "할인율 " + c.disc + "%" : "") + "</div>";
    return h + bioSections(c);
  }
  function openBioSheet(n) {
    var c = bio && bioByName[n];
    var list = view === "bio" ? bioList() : [], idx = -1;
    for (var i = 0; i < list.length; i++) if (list[i].n === n) { idx = i; break; }
    var prev = idx > 0 ? list[idx - 1] : null, next = idx >= 0 && idx < list.length - 1 ? list[idx + 1] : null;
    var nav = { sid: "bio:" + n, idx: idx, len: list.length,
      prev: prev && function () { goPath("/bio/" + encodeURIComponent(prev.n)); }, next: next && function () { goPath("/bio/" + encodeURIComponent(next.n)); } };
    // 공모 건과 연결된 회사는 딜 목록과 똑같은 카드를 엽니다
    if (c && c.deal_id && data.deals.some(function (x) { return x.deal_id === c.deal_id; })) { openSheet(c.deal_id, nav); return; }
    sheetOutDone();
    var wasOpen = !sheet.hidden;
    sheet.hidden = false; shade.hidden = false; sheetId = nav.sid;
    sheetTabsDraw(null);
    document.documentElement.classList.add("lock");
    if (!wasOpen) { sheet.style.animation = "none"; void sheet.offsetWidth; sheet.style.animation = ""; }
    var titleEl = document.getElementById("sheet-title"), chipEl = document.getElementById("sheet-chip"), subEl = document.getElementById("sheet-sub");
    document.getElementById("sheet-tl").hidden = true;
    if (!c) {
      titleEl.textContent = "회사를 찾을 수 없습니다"; chipEl.innerHTML = ""; subEl.textContent = ""; setNav(-1, 0);
      sbody.innerHTML = '<p class="err">목록으로 돌아가 다시 선택해 주십시오.</p>';
      return;
    }
    document.title = c.n + " · 기술특례 바이오 · IPO Tracker";
    titleEl.textContent = c.n;
    chipEl.innerHTML = '<span class="tag b-tech">' + esc(c.route || "기술특례") + "</span>" + bioChips(c);
    subEl.textContent = (c.list_date ? "상장 " + c.list_date : "상장 예정") + (c.lead ? " · " + c.lead.replace(/\s*\(.*$/, "") : "") + " · " + c.basis + " 기준";
    setNav(nav.idx, nav.len, nav.prev, nav.next);
    sbody.innerHTML = '<p class="notice">IPO Tracker 수집 범위 밖의 공모라 경쟁률·확정가·보호예수 정보는 없습니다. 상장 당시 증권신고서 정리만 보여 드립니다.</p>' + bioDetail(c, false, false);
    sbody.scrollTop = 0;
    if (!wasOpen) focusSheet();
  }

  // ---------------------------------------------------------------- 툴팁
  function showTip(g, x, y) {
    tip.innerHTML = g.getAttribute("data-tip");
    tip.hidden = false;
    var w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.min(Math.max(8, x - w / 2), window.innerWidth - w - 8) + "px";
    tip.style.top = (y - h - 12 < 8 ? y + 16 : y - h - 12) + "px";
  }
  function hideTip() { tip.hidden = true; document.querySelectorAll(".chart .col.on").forEach(function (g) { g.classList.remove("on"); }); }
  function bindChart(root) {
    (root || document).querySelectorAll(".chart .col").forEach(function (g) {
      var hit = g.querySelector(".hit");
      hit.addEventListener("pointermove", function (e) { g.classList.add("on"); showTip(g, e.clientX, e.clientY); });
      hit.addEventListener("pointerleave", hideTip);
      hit.addEventListener("focus", function () {
        var r = hit.getBoundingClientRect(); g.classList.add("on");
        showTip(g, r.left + r.width / 2, r.top + r.height / 3);
      });
      hit.addEventListener("blur", hideTip);
    });
  }

  // ---------------------------------------------------------------- 테마
  var root = document.documentElement, mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  var tgl = document.getElementById("tgl");
  function isDark() {
    var t = root.getAttribute("data-theme");
    return t ? t === "dark" : !!(mq && mq.matches);
  }
  function paintTheme() {
    var dark = isDark();
    tgl.setAttribute("data-on", dark ? "dark" : "light");
    var tb = tgl.querySelector("button");
    if (tb) { tb.setAttribute("aria-label", dark ? "라이트 모드로 전환" : "다크 모드로 전환"); tb.title = dark ? "다크 모드(누르면 라이트)" : "라이트 모드(누르면 다크)"; }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", dark ? "#0C1624" : "#EEF4FA");
  }
  try { var savedTheme = localStorage.getItem("ipo-db-theme"); if (savedTheme) root.setAttribute("data-theme", savedTheme); } catch (e) { /* 무시 */ }
  tgl.querySelectorAll("button").forEach(function (b) {
    b.addEventListener("click", function () {
      var t = isDark() ? "light" : "dark";
      root.setAttribute("data-theme", t);
      try { localStorage.setItem("ipo-db-theme", t); } catch (e) { /* 무시 */ }
      paintTheme();
    });
  });
  if (mq && mq.addEventListener) mq.addEventListener("change", paintTheme);
  new MutationObserver(paintTheme).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  paintTheme();

  // ---------------------------------------------------------------- 뉴스(2026-12-17 시안 A: 순위 + 시간순 목록)
  // data/news.json: tools/news_feed.py가 매체 공개 RSS에서 IPO 기사만 모음(제목, 앞부분 일부, 주소). 딜 자료(deals.json)보다 먼저 그려지고, 딜 자료가 오면 회사 진행 상태를 붙여 다시 그림
  var newsD = null, newsAt = 0, newsById = {}, newsHot = {}, dealById = null;
  var nwSt = { cat: "", q: "", n: 40, open: {} };
  var NW_CATS = [["", "전체"], ["공모", "공모"], ["준비", "상장 준비"], ["제도", "제도"], ["증권사", "증권사"], ["해외", "해외"]];
  var NW_CLS = { "공모": "deal", "준비": "prep", "제도": "rule", "증권사": "ib", "해외": "ovs" };
  function setNews(j) {
    if (!j || !Array.isArray(j.items)) return false;
    newsD = j; newsAt = Date.now(); newsById = {}; newsHot = {};
    newsD.items = j.items.filter(function (x) { return x && x.id && x.t && /^https?:\/\//.test(x.url || ""); });
    newsD.items.forEach(function (x) { newsById[x.id] = x; });
    newsD.hot = (j.hot || []).map(function (h) { return { n: h.n, ids: (h.ids || []).filter(function (i) { return newsById[i]; }) }; }).filter(function (h) { return h.ids.length > 1; });
    newsD.hot.forEach(function (h) { h.ids.forEach(function (i) { newsHot[i] = h; }); });
    return true;
  }
  function loadNews() {
    var el = document.getElementById("embedded-news");
    if (el) { try { return Promise.resolve(JSON.parse(el.textContent)); } catch (e) { return Promise.resolve(null); } }
    if (EMBED) return Promise.resolve(null);
    return fetch("data/news.json", { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }
  function newsDeal(id) {
    if (!data || !id) return null;
    if (!dealById) { dealById = {}; data.deals.forEach(function (d) { dealById[d.deal_id] = d; }); }
    return dealById[id] || null;
  }
  function newsStage(d) {   // 기사 속 회사의 지금 단계 한마디
    var today = todayIso(), l = lstOf(d);
    if (d.status === "withdrawn") return "철회" + (d.withdrawn_dt ? " " + md(d.withdrawn_dt) : "");
    if (d.listing_dt && d.listing_dt <= today) return "상장 " + md(d.listing_dt);
    if (d.demand_start && (d.demand_end || d.demand_start) >= today) return "수요예측 " + md(d.demand_start);
    if (l.dt && l.dt >= today) return "상장 " + (l.q === "예상" ? "예상 " : "예정 ") + md(l.dt);
    if (d.demand_start) return "수요예측 " + md(d.demand_start);
    return d.status === "approved" ? "예심 승인" : d.status === "review" ? "예심 중" : "신고";
  }
  // 제목 속 회사 이름을 딜 상세 링크로(2026-12-20 사용자 요청: 줄 끝 딜 링크 대신). 검색 중이면 링크 없는 부분에 강조
  function newsTitle(x, q) {
    var t = x.title, cut = [];
    (x.co || []).forEach(function (c) {
      var d = newsDeal(c[1]), i = d ? t.indexOf(c[0]) : -1;
      if (i < 0 || cut.some(function (u) { return i < u[1] && i + c[0].length > u[0]; })) return;
      cut.push([i, i + c[0].length, c[1], focusRole(d)]);
    });
    cut.sort(function (a, b) { return a[0] - b[0]; });
    var plain = function (str) { return q ? highlight(str, q) : esc(str); }, h = "", at = 0;
    cut.forEach(function (u) {
      h += plain(t.slice(at, u[0])) + '<a class="nw-tco' + (u[3] ? " focus" : "") + '" href="#/deal/' + encodeURIComponent(u[2]) + '">' + esc(t.slice(u[0], u[1])) + "</a>";
      at = u[1];
    });
    return h + plain(t.slice(at));
  }
  // 오늘 기사는 「n분 전」「n시간 전」, 그 밖은 시각
  function newsAgo(x) {
    var ms = Date.now() - new Date(x.t.length > 10 ? x.t : x.t + "T00:00:00").getTime();
    if (x.t.length > 10 && ms >= 0 && ms < 864e5 && x.t.slice(0, 10) === todayIso()) return ms < 36e5 ? Math.max(1, Math.floor(ms / 6e4)) + "분 전" : Math.floor(ms / 36e5) + "시간 전";
    return newsTime(x);
  }
  function newsTime(x, withDay) { var t = x.t.length > 10 ? x.t.slice(11, 16) : ""; return withDay ? md(x.t.slice(0, 10)) + (t ? " " + t : "") : t; }
  function newsLink(x, cls, html) { return '<a class="' + cls + '" href="' + esc(x.url) + '" target="_blank" rel="noopener noreferrer">' + html + "</a>"; }
  // 펼친 칸: 앞부분, 같은 소식을 다룬 매체별 기사, 원문·딜 상세 버튼
  // 읽기 칸(넓은 PC): 고른 기사 앞부분, 원문·딜 상세 버튼, 회사 공모 정보, 그 회사(없으면 같은 소식 · 같은 분류) 기사
  function newsFacts(d) {
    var pr = d.prelim || {}, c = calDates(d), rg = function (a, b) { return a ? rngS(a, b) : "-"; }, F;
    if (d.status === "review" || d.status === "approved") F = [["예심 청구일", esc(pr.filed_dt || "-")], ["진행", d.status === "review" ? "심사 " + rvElapsed(d) + "일째" : "승인 " + esc(pr.decided_dt || pr.decided_est || "")],
      ["시장", esc(pr.market || d.market || "-")], ["상장주선인", d.lead_underwriters ? uwHtml(d) : "-"]];
    else F = [[d.status === "withdrawn" ? "철회일" : c.lst && c.lst > todayIso() ? "상장 " + (c.lq || "예정") : "상장일", d.status === "withdrawn" ? md(d.withdrawn_dt) : c.lst ? md(c.lst) : "-"],
      ["희망 밴드", d.offer_price_low ? bandText(d) + "원" : "-"], ["확정가", d.final_price ? int(d.final_price) + "원" : "-"], ["공모액", d.offer_amount ? eok(d.offer_amount) + "억원" : "-"],
      ["수요예측", d.inst_demand_ratio != null ? ratio(d.inst_demand_ratio) : rg(c.ds, c.de)], ["일반청약", d.retail_ratio != null ? ratio(d.retail_ratio) : rg(c.ss, c.se)],
      ["상장일 종가", sgnPct(d1Ret(d, "d1_close"))], ["대표주관", d.lead_underwriters ? uwHtml(d) : "-"]];
    return '<dl class="nr-f">' + F.map(function (f) { return "<div><dt>" + f[0] + "</dt><dd>" + f[1] + "</dd></div>"; }).join("") + "</dl>";
  }
  function rngS(a, b) { return !a ? "미정" : !b || b === a ? md(a) : md(a) + "~" + (a.slice(0, 7) === b.slice(0, 7) ? +b.slice(8) : md(b)); }   // 같은 달이면 뒤 날짜는 일만
  function newsRead() {
    var x = newsById[nwSt.sel];
    if (!x) return '<p class="empty">고른 기사가 없습니다.</p>';
    var cos = (x.co || []).filter(function (c) { return newsDeal(c[1]); }).slice(0, 2), has = function (y, id) { return (y.co || []).some(function (c) { return c[1] === id; }); };
    var grp = function (t, ys) {
      return ys.length ? '<h3 class="minih">' + t + ' <span class="cnt">' + ys.length + '</span></h3><div class="nr-rel">' + ys.map(function (y) {
        return newsLink(y, "nr-a", "<b>" + esc(y.src) + "</b><span>" + esc(y.title) + "</span><time>" + newsTime(y, true) + "</time>");
      }).join("") + "</div>" : "";
    };
    var seen = {}, rel = cos.map(function (c) {
      var ys = newsD.items.filter(function (y) { return y.id !== x.id && !seen[y.id] && has(y, c[1]); }); ys.forEach(function (y) { seen[y.id] = 1; });
      return '<h3 class="minih">' + esc(c[0]) + " 공모 정보</h3>" + newsFacts(newsDeal(c[1])) + grp(esc(c[0]) + " 관련 기사", ys);
    }).join("");
    if (!cos.length) {
      var h = newsHot[x.id], ys = h ? h.ids.map(function (i) { return newsById[i]; }).filter(function (y) { return y.id !== x.id; }) : [];
      rel = grp("같은 소식을 다룬 기사", ys);
      if (!ys.length) rel = grp((x.cat === "준비" ? "상장 준비" : esc(x.cat)) + " 분류의 다른 기사", newsD.items.filter(function (y) { return y.id !== x.id && y.cat === x.cat; }).slice(0, 20));
    }
    return '<p class="nw-m"><span class="nw-cat c-' + (NW_CLS[x.cat] || "ovs") + '">' + esc(x.cat === "준비" ? "상장 준비" : x.cat) + '</span><span class="nw-src">' + esc(x.src) + '</span><time class="nw-tm">' + newsTime(x, true) + "</time></p>" +
      '<h2 class="nr-t">' + newsTitle(x, "") + "</h2>" + (x.d ? '<p class="nr-d">' + esc(x.d) + "</p>" : "") +
      '<p class="nw-acts">' + newsLink(x, "nw-go", "원문 보기") + cos.map(function (c) { return '<a class="nw-go sub" href="#/deal/' + encodeURIComponent(c[1]) + '">' + esc(c[0]) + " 딜 상세</a>"; }).join("") + "</p>" + rel;
  }
  function newsPick(id) {   // 읽기 칸에 띄울 기사 고르기. 목록의 고른 줄도 함께 표시
    nwSt.sel = id;
    var rd = app.querySelector(".nw-read"); if (!rd) return;
    rd.innerHTML = newsRead(); rd.scrollTop = 0;
    app.querySelectorAll(".nw").forEach(function (r) {
      var on = r.dataset.k.slice(1) === id; r.classList.toggle("nwsel", on);
      var t = r.querySelector(".nw-t"); if (on) t.setAttribute("aria-current", "true"); else t.removeAttribute("aria-current");
    });
  }
  function newsFirst() { var xs = newsHits(); return !xs.length ? "" : xs.some(function (x) { return x.id === nwSt.sel; }) ? nwSt.sel : xs[0].id; }
  function newsBody(x, hot) {
    var h = newsHot[x.id], rel = h ? h.ids.map(function (i) { return newsById[i]; }).filter(function (y) { return hot || y.id !== x.id; }) : [];
    var cos = (x.co || []).filter(function (c) { return newsDeal(c[1]); }).slice(0, 2);
    return (x.d ? '<p class="nw-d">' + esc(x.d) + "</p>" : "") +
      (rel.length ? '<div class="nw-rel">' + (hot ? "" : '<p class="nw-rh">같은 소식을 다룬 기사</p>') + rel.map(function (y) {
        return newsLink(y, "nw-ra", "<b>" + esc(y.src) + "</b><span>" + esc(y.title) + "</span><time>" + newsTime(y, true) + "</time>");
      }).join("") + "</div>" : "") +
      '<p class="nw-acts">' + (hot && rel.length ? "" : newsLink(x, "nw-go", "원문 보기")) + cos.map(function (c) {
        return '<a class="nw-go sub" href="#/deal/' + encodeURIComponent(c[1]) + '">' + esc(c[0]) + " 딜 상세</a>";
      }).join("") + "</p>";
  }
  function newsRow(x, hot, rank) {
    var k = (hot ? "h" : "l") + x.id, wide = mqN3.matches, on = !wide && !!nwSt.open[k], sel = wide && nwSt.sel === x.id, h = newsHot[x.id], q = nwSt.q.trim();
    var srcs = hot ? h.ids.map(function (i) { return newsById[i].src; }).filter(function (s, i, a) { return a.indexOf(s) === i; }) : null;
    return '<div class="nw' + (on ? " on" : "") + (sel ? " nwsel" : "") + (hot && rank > 3 ? " rest" : "") + '" data-k="' + esc(k) + '">' +
      (hot ? '<b class="nw-n">' + rank + "</b>" : "") +
      '<div class="nw-b"><p class="nw-t" role="button" tabindex="0"' + (wide ? sel ? ' aria-current="true"' : "" : ' aria-expanded="' + on + '"') + ">" + newsTitle(x, hot ? "" : q) + "</p>" +
      '<p class="nw-m">' + (hot ? '<b class="nw-c">' + h.n + "개 매체</b><span class=\"nw-ss\">" + esc(srcs.join(" · ")) + "</span>"
        : '<span class="nw-cat c-' + (NW_CLS[x.cat] || "ovs") + '">' + esc(x.cat === "준비" ? "상장 준비" : x.cat) + '</span><span class="nw-src">' + esc(x.src) + '</span><time class="nw-tm">' + newsAgo(x) + "</time>") + "</p>" +
      '<div class="nw-x"' + (on ? "" : " hidden") + ">" + (on ? newsBody(x, hot) : "") + "</div></div></div>";
  }
  function newsHits() {
    var q = nwSt.q.trim().toLowerCase();
    return newsD.items.filter(function (x) {
      if (nwSt.cat && x.cat !== nwSt.cat) return false;
      return !q || findMatch(x.title, q) !== -1 || findMatch(x.src, q) !== -1 || (x.co || []).some(function (c) { return findMatch(c[0], q) !== -1; }) || (x.d || "").toLowerCase().indexOf(q) >= 0;
    });
  }
  // 날짜 묶음마다 카드 하나, 머리는 카드 밖 「오늘 12월 20일 … n건」(2026-12-20, 신약 딜북 뉴스 방식)
  function newsList() {
    var xs = newsHits(), today = todayIso(), yest = addDays(today, -1), cnt = {}, h = "", day = "";
    if (!xs.length) return '<section class="panel nw-dg"><p class="empty">' + (nwSt.q.trim() ? "검색어에 맞는 기사가 없습니다." : "최근 30일 안에 해당하는 기사가 없습니다.") + "</p></section>";
    xs.forEach(function (x) { var dd = x.t.slice(0, 10); cnt[dd] = (cnt[dd] || 0) + 1; });
    xs.slice(0, nwSt.n).forEach(function (x) {
      var dd = x.t.slice(0, 10), t = dOf(dd);
      if (dd !== day) {
        if (day) h += "</div></section>";
        day = dd;
        h += '<section class="nw-dg"><h3 class="nw-day"><span>' + (dd === today ? "오늘 " : dd === yest ? "어제 " : "") + (t.getMonth() + 1) + "월 " + t.getDate() + "일 (" + WD[t.getDay()] + ')</span><span class="nw-dn">' + cnt[dd] + '건</span></h3><div class="panel nw-dl">';
      }
      h += newsRow(x, false);
    });
    h += "</div></section>";
    if (xs.length > nwSt.n) h += '<div class="more nw-mw"><button type="button" class="nw-more">이전 기사 더 보기</button></div>';
    return h;
  }
  function newsHotPanel() {
    var hs = newsD.hot;
    if (!hs.length) return "";
    return '<section class="panel nw-hot"' + (nwSt.q.trim() && !mqN3.matches ? " hidden" : "") + '><header><div><h2>많이 다뤄지는 기사</h2><p class="psub">기준: 최근 72시간 안에 두 곳 이상의 매체가 함께 다룬 소식을 매체 수 순으로 보여 드립니다. 누르면 매체별 기사가 펼쳐집니다.</p></div></header>' +
      '<div class="pbody mgrp nwg">' + hs.map(function (h, i) { return newsRow(newsById[h.ids[0]], true, i + 1); }).join("") + (hs.length > 3 ? moreBtnHtml("div", hs.length) : "") + "</div>" +
      '<p class="snote">기사는 매체가 공개한 RSS에서 IPO 관련 제목만 자동으로 골라 최근 30일분을 모읍니다(' + (newsD.sources || []).length + "개 매체). 분류와 회사 연결은 제목의 낱말로 판단하므로 일부 어긋날 수 있습니다.</p>" +
      '<p class="snote">마지막 새 기사 반영: ' + esc((newsD.updated || "").slice(0, 16).replace(/-/g, ".").replace("T", " ")) + "</p></section>";
  }
  function renderNews() {
    freeSearch();
    document.title = "뉴스 · IPO Tracker";
    view = "news";
    if (!newsD) { app.innerHTML = '<div class="content nw-page"><p class="empty">뉴스를 불러오지 못했습니다. 네트워크 연결을 확인한 뒤 다시 열어 주십시오.</p></div>'; return; }
    var wide = mqN3.matches;
    if (wide) nwSt.sel = newsFirst();
    app.innerHTML = '<div class="content nw-page' + (wide ? " n3" : "") + '">' +
      '<div class="srow" role="search"><div class="sbox">' + SEARCH_ICON + '<input class="search" id="nw-q" type="search" autocomplete="off" placeholder="검색어 입력" aria-label="뉴스 제목·회사·매체 검색(초성 가능)" value="' + esc(nwSt.q) + '">' +
      '<button type="button" class="sclear" id="nw-clear" aria-label="검색어 지우기"' + (nwSt.q ? "" : " hidden") + '><svg viewBox="0 0 16 16"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button></div></div>' +
      (wide ? '<div class="nw-rail">' + (data ? briefing(todayIso()) : "") + newsHotPanel() + (data ? dealTable(todayIso()) : "") + "</div>" : newsHotPanel()) +
      '<section class="nw-list"><div class="nw-bar"><div class="seg" role="group" aria-label="뉴스 분류">' + NW_CATS.map(function (c) {
        return '<button type="button" data-nc="' + c[0] + '" aria-pressed="' + (c[0] === nwSt.cat) + '">' + c[1] + "</button>";
      }).join("") + '</div></div><div id="nw-list">' + newsList() + "</div></section>" + (wide ? '<section class="panel nw-read" aria-label="기사 읽기" tabindex="-1">' + newsRead() + "</section>" : "") + "</div>";
    var qi = document.getElementById("nw-q"), qc = document.getElementById("nw-clear"), tm = null;
    var redraw = function () {
      var el = document.getElementById("nw-list"), hp = app.querySelector(".nw-hot");
      if (hp) hp.hidden = !!nwSt.q.trim() && !mqN3.matches;   // 넓은 화면은 오른쪽 칸에 그대로 둠
      nwSt.n = 40; if (el) { el.innerHTML = newsList(); el.scrollTop = 0; }
      if (mqN3.matches) newsPick(newsFirst());
    };
    qi.addEventListener("input", function () { nwSt.q = qi.value; qc.hidden = !qi.value; clearTimeout(tm); tm = setTimeout(function () { redraw(); window.scrollTo(0, 0); }, 120); });
    qi.addEventListener("keydown", function (e) { if (e.key === "Enter") qi.blur(); });
    qc.addEventListener("click", function () { qi.value = nwSt.q = ""; qc.hidden = true; redraw(); qi.focus(); });
    app.querySelectorAll(".nw-bar [data-nc]").forEach(function (b) {
      b.addEventListener("click", function () {
        nwSt.cat = b.dataset.nc;
        app.querySelectorAll(".nw-bar [data-nc]").forEach(function (o) { o.setAttribute("aria-pressed", o === b ? "true" : "false"); });
        segThumb(b.parentElement); redraw();
      });
    });
  }
  // 줄 누르기: 그 자리에서 펼침. 링크는 링크대로, 글자를 끌어 고르는 중이면 무시
  app.addEventListener("click", function (e) {
    if (view !== "news") return;
    if (e.target.closest(".nw-more")) { nwSt.n += 40; document.getElementById("nw-list").innerHTML = newsList(); return; }
    if (e.target.closest("a, .nw-x")) return;
    var r = e.target.closest(".nw"); if (!r) return;
    var k = r.dataset.k, on = !r.classList.contains("on"), x = newsById[k.slice(1)], bx = r.querySelector(".nw-x");
    if (mqN3.matches) { newsPick(x.id); return; }
    if (on) nwSt.open[k] = 1; else delete nwSt.open[k];
    if (on) bx.innerHTML = newsBody(x, k.charAt(0) === "h");
    r.classList.toggle("on", on); bx.hidden = !on; r.querySelector(".nw-t").setAttribute("aria-expanded", on ? "true" : "false");
  });
  app.addEventListener("keydown", function (e) {
    if (view === "news" && (e.key === "Enter" || e.key === " ") && e.target.classList && e.target.classList.contains("nw-t")) { e.preventDefault(); e.target.click(); }
  });
  // 앱을 다시 열었을 때 10분이 지났으면 새 기사를 받아 옴(검색 중이거나 아래로 내려 읽는 중이면 다음에)
  document.addEventListener("visibilitychange", function () {
    if (EMBED || document.visibilityState !== "visible" || Date.now() - newsAt < 6e5) return;
    var was = newsD && newsD.updated;
    loadNews().then(function (j) {
      if (!j) return;
      newsAt = Date.now();
      if (j.updated === was || (view === "news" && (nwSt.q || window.scrollY > 200 || (document.getElementById("nw-list") || {}).scrollTop > 200))) return;
      if (setNews(j) && view === "news" && !sheetId) renderNews();
    });
  });

  // ---------------------------------------------------------------- 시작
  function load() {
    if (EMBED) return Promise.resolve(JSON.parse(embedEl.textContent));
    return fetch("data/deals.json", { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    });
  }
  // 기술특례 바이오 자료: 따로 받으며, 실패해도 나머지 화면은 그대로 씁니다.
  function loadBio() {
    var el = document.getElementById("embedded-bio");
    if (el) { try { return Promise.resolve(JSON.parse(el.textContent)); } catch (e) { return Promise.resolve(null); } }
    if (EMBED) return Promise.resolve(null);
    return fetch("data/biotech.json", { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }
  var newsP = loadNews().then(function (j) {
    setNews(j);
    if (!data && curPath() === "/news") { if (newsD) route(); }
  });
  Promise.all([load(), loadBio(), newsP]).then(function (res) {
    bio = res[1]; bioIndex();
    return res[0];
  }).then(function (j) {
    data = j; bioIndex();
    var nIpo = (j.deals || []).length, nAp = (j.approvals || []).length;
    data.deals = (j.deals || []).concat(j.approvals || []);
    indexCorps();
    var upd = document.getElementById("upd"), ga = (j.generated_at || j.last_list_date || "").slice(0, 10);
    if (upd && ga) { upd.textContent = ga.replace(/-/g, ".") + " 기준"; side.querySelector(".side-upd").textContent = upd.textContent; upd.title = "DART 공시 " + (j.last_list_date || "-") + (j.kind_as_of ? " · KIND " + j.kind_as_of : "") + " 기준"; }
    if (document.getElementById("asof")) document.getElementById("asof").textContent = "DART 기준 " + (j.last_list_date || "-") + (j.kind_as_of ? " · KIND " + j.kind_as_of : "") + " · IPO " + nIpo + "건" + (nAp ? " · 예심 승인 " + nAp + "건" : "");
    if (view === "news") { var y0 = window.scrollY; renderNews(); window.scrollTo(0, y0); }   // 먼저 그린 뉴스에 회사 진행 상태를 붙임
    route();
  }).catch(function () {
    app.innerHTML = '<p class="err">데이터를 불러오지 못했습니다. 네트워크 연결을 확인한 뒤 새로 고침해 주십시오. 처음 접속한 기기에서는 오프라인 상태로 열 수 없습니다.</p>';
  });
  // 주소창에서 직접 바꾼 경우(드묾): 기록에 이어 붙이고 화면만 다시 그립니다
  window.addEventListener("hashchange", function () { var p = curPath(); if (hist[hi] !== p) { hist = hist.slice(0, hi + 1); hist.push(p); hi++; } route(); });
  // 링크 클릭: 임베드 모드에서는 메모리 경로로, 목록→상세 이동 시 위치를 기억합니다.
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#/"]');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    var to = a.getAttribute("href").slice(1);
    e.preventDefault(); goPath(to);
  });
  // 상단 고정(P5): 제목줄은 스크롤과 함께 올라가고 탭+검색창이 위에 붙습니다.
  // 아래로 내리면 탭은 숨고 검색창만 남으며, 조금이라도 올리면 탭이 다시 내려옵니다.
  var ROOT = document.documentElement;
  function syncTopH() {
    var t = document.querySelector("header.top"), nav = t && t.querySelector("nav.tabs");
    if (!t) return;
    ROOT.style.setProperty("--toph", t.offsetHeight + "px");
    if (!nav) return;
    var off = nav.offsetTop - 8;                       // 탭이 화면 위 8px에 붙도록 제목줄 높이만큼 위로
    ROOT.style.setProperty("--navoff", off + "px");
    ROOT.style.setProperty("--dock", (t.offsetHeight - off) + "px");
    var sr = document.querySelector("#app .srow");
    ROOT.style.setProperty("--srh", (sr ? sr.offsetHeight : 0) + "px");
  }
  // 토글(.seg 세그먼트, .switch 스위치)이 누른 뒤 화면을 다시 그리면서 새 요소로 바뀌어도
  // 순간이동하지 않도록, 누르기 직전 상태를 기억했다가 새 요소에서 이전 위치 → 새 위치로 움직입니다.
  (function () {
    function segKey(el) { return [].map.call(el.querySelectorAll("button"), function (b) { return b.textContent; }).join("|"); }
    function swKey(el) { return "sw:" + (el.closest("label") || el).textContent.trim() + "#" + (el.className || ""); }
    function findNth(sel, keyFn, key, n) {
      var hit = [].filter.call(document.querySelectorAll(sel), function (x) { return keyFn(x) === key; });
      return hit[n] || null;
    }
    function watch(sel, keyFn, orig, apply) {
      var key = keyFn(orig), n = [].filter.call(document.querySelectorAll(sel), function (x) { return keyFn(x) === key; }).indexOf(orig);
      // 다시 그려지는 순간(화면에 그리기 전)을 잡도록 DOM 변경 감시 + 몇 프레임 동안 확인
      var done = false, tries = 0, mo = null;
      var check = function () {
        if (done) return;
        var el = findNth(sel, keyFn, key, n);
        if (el && el !== orig) { done = true; if (mo) mo.disconnect(); apply(el); return; }
        if (++tries < 15) requestAnimationFrame(check); else if (mo) mo.disconnect();
      };
      if (window.MutationObserver) { mo = new MutationObserver(check); mo.observe(document.body, { childList: true, subtree: true }); }
      Promise.resolve().then(check);
    }
    document.addEventListener("click", function (e) {
      var t = e.target;
      var btn = t.closest && t.closest(".seg button");
      if (btn) {
        var seg = btn.parentElement, oldL = seg.style.getPropertyValue("--tl"), oldW = seg.style.getPropertyValue("--tw");
        watch(".seg", segKey, seg, function (el) {
          segThumb(el);
          var newL = el.style.getPropertyValue("--tl"), newW = el.style.getPropertyValue("--tw");
          if (!oldL || (newL === oldL && newW === oldW)) return;
          if (!el.animate) return;
          try {
            el.animate([{ left: oldL, width: oldW }, { left: newL, width: newW }],
              { duration: 450, easing: "cubic-bezier(.34, 1.4, .5, 1)", pseudoElement: "::before" });
          } catch (er) { /* 지원하지 않는 브라우저는 그대로 */ }
        });
        return;
      }
      var inp = t.closest && t.closest(".switch input");
      if (inp) {
        var was = !inp.checked;
        watch(".switch input", swKey, inp, function (el) {
          var now = el.checked;
          if (now === was) return;
          if (!el.animate) return;
          try {
            el.animate([{ transform: "translateX(" + (was ? 12 : 0) + "px)" }, { transform: "translateX(" + (now ? 12 : 0) + "px)" }],
              { duration: 300, easing: "cubic-bezier(.34, 1.3, .5, 1)", pseudoElement: "::after" });
          } catch (er) { /* 지원하지 않는 브라우저는 그대로 */ }
        });
      }
    }, true);
  })();
  // 목록 상자 안을 내리면 머리행 아래 그림자(L3)
  document.addEventListener("scroll", function (e) {
    var el = e.target;
    var tb = el && el.querySelector && el.querySelector(":scope > table");
    if (!tb || !tb.tHead) return;
    var on = el.scrollTop > 2;
    if (on) el.style.setProperty("--tw", tb.offsetWidth + "px");
    el.classList.toggle("is-scrolled", on);
  }, true);
  try { localStorage.removeItem("ipo-diag"); } catch (e) { /* 무시 */ }   // v220 점검 기록 정리(기능은 v229에서 뺌)
  var lastSY = window.scrollY || 0, stTick = false;
  function setNavUp(on) { on = false;   // 2026-12-07: 스크롤해도 아래 막대를 숨기지 않음
    if (ROOT.classList.contains("nav-up") !== on) ROOT.classList.toggle("nav-up", on); }
  window.addEventListener("scroll", function () {
    if (stTick) return;
    stTick = true;
    requestAnimationFrame(function () {
      stTick = false;
      var y = window.scrollY || 0, dy = y - lastSY, ae = document.activeElement;
      if (Date.now() < navHold) { setNavUp(false); lastSY = y; return; }
      var top = document.querySelector("header.top"), lim = top ? top.offsetHeight + 120 : 200;
      if (y < lim) setNavUp(false);
      else if (dy > 6 && !(ae && ae.classList && ae.classList.contains("search"))) setNavUp(true);
      else if (dy < -4) setNavUp(false);
      if (Math.abs(dy) > 4 || y < lim) lastSY = y;
    });
  }, { passive: true });
  syncTopH();
  window.addEventListener("resize", syncTopH);
  if (window.MutationObserver) new MutationObserver(function () { dockSearch(); requestAnimationFrame(syncTopH); }).observe(app, { childList: true });
  dockSearch();
  var onDeskChange = function () {
    dockSearch(); syncDock(); syncTopH(); placeInd(document.querySelector(".tabs"));
    if (isDock()) document.documentElement.classList.remove("lock");
    else if (sheetId && !sheet.hidden) document.documentElement.classList.add("lock");
    if (isDock() && data && !sheetId) openFirstDocked();
    if (!isDock() && view === "list" && sheetId && curPath().indexOf("/deal/") !== 0) closeSheet();
  };
  var onWide = function () {   // 칸 수가 바뀌는 폭을 지나면 다시 그림
    if (view === "news") { renderNews(); dockSearch(); }
    else if (view === "list" && data && document.getElementById("result")) { renderRows(); if (sheetId && isDock()) { var sid = sheetId; dockQuiet = true; openSheet(sid); dockQuiet = false; } }
  };
  [mqL2, mqN3, mqL3].forEach(function (m) { if (m.addEventListener) m.addEventListener("change", onWide); else if (m.addListener) m.addListener(onWide); });
  [mqSide, mqSideW].forEach(function (m) { var f = function () { sideSync(); syncTopH(); }; if (m.addEventListener) m.addEventListener("change", f); else if (m.addListener) m.addListener(f); });
  if (mqDesk.addEventListener) mqDesk.addEventListener("change", onDeskChange); else if (mqDesk.addListener) mqDesk.addListener(onDeskChange);
  var lastW = window.innerWidth, rt;
  window.addEventListener("resize", function () {
    clearTimeout(rt);
    rt = setTimeout(function () {
      if (window.innerWidth !== lastW && data) {
        var y0 = window.scrollY;
        if (view === "stats") { renderStats(); window.scrollTo(0, y0); }
        if (view === "bio") { renderBio(); window.scrollTo(0, y0); }
        if (view === "cal") { renderCal(); window.scrollTo(0, y0); }
        if (sheetId) { if (sheetId.indexOf("bio:") === 0) openBioSheet(sheetId.slice(4)); else openSheet(sheetId); }
      }
      placeInd(document.querySelector(".tabs"));
      lastW = window.innerWidth;
    }, 150);
  });
  document.addEventListener("keydown", function (e) {
    if (!sheetId || e.target.closest("input, select, textarea")) return;
    if (e.key === "ArrowLeft") { var b = document.getElementById("s-prev"); if (!b.disabled) b.click(); }
    if (e.key === "ArrowRight") { var n = document.getElementById("s-next"); if (!n.disabled) n.click(); }
    if (e.key === "Escape") closeTo(baseView());
  });

  // 지금 보고 있는 화면의 탭(위쪽 탭, 휴대폰 아래 막대)을 다시 누르면 맨 위로 올라갑니다.
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest(".tabs a[data-tab], .pager a[data-tab], .side a[data-tab]");
    if (!a || a.getAttribute("aria-current") !== "true" || e.metaKey || e.ctrlKey) return;
    if (sheetId && !isDock()) return;   // 상세 시트가 열려 있으면 기존대로 목록으로 돌아감
    e.preventDefault();
    setNavUp(false);
    window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  });
  // 휴대폰 키보드: 화면 아래 검색창을 키보드 바로 위로 올리고 탭 막대는 숨김
  if (window.visualViewport) (function () {
    var vv = window.visualViewport;
    var f = function () {
      var kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      var on = kb > 80 && document.activeElement && document.activeElement.matches && document.activeElement.matches("input, textarea");
      ROOT.style.setProperty("--kb", (on ? kb : 0) + "px");
      if (ROOT.classList.contains("kb") !== !!on) ROOT.classList.toggle("kb", !!on);
    };
    vv.addEventListener("resize", f); vv.addEventListener("scroll", f);
    document.addEventListener("focusout", function () { setTimeout(f, 60); });
  })();
  // 화면 전환은 상단 탭(휴대폰은 페이지 점)으로만 합니다. 좌우 끌기는 통계 그래프의 기간 이동에 씁니다.

  if (!EMBED && "serviceWorker" in navigator) {
    window.addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () {}); });
  }
})();
