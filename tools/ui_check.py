#!/usr/bin/env python3
"""배포 전 화면 자동 점검.

모든 화면(일정, 목록, 통계, 바이오), 탭, 펼침(표로 보기), 상세 시트와 시트 탭을
휴대폰(360, 390px), PC(1100, 1500px), 다크 모드에서 돌며 아래를 검사합니다.

  overflow-page   페이지가 화면보다 옆으로 넓어짐
  overflow-box    카드나 상세 시트 안의 요소가 카드 밖으로 나감(가로 스크롤 상자 안은 제외)
  split-text      글자가 "20 / 26 / 년"처럼 세로로 한두 글자씩 쪼개짐
  overlap         카드 머리의 제목, 칩, 버튼이 서로 겹침
  info-align      ⓘ, 복사, CSV 버튼의 세로 중심이 제목 글자 중심과 1px 넘게 어긋남
  seg-edge        칩 막대 맨 왼쪽 글자와 맨 오른쪽 글자의 바깥 여백이 4px 넘게 다름
  clipped         버튼, 칩 글자가 잘림(말줄임 포함)
  gray-note       회색 설명, 주석 문단이 화면에 그대로 남음(ⓘ로 옮겨야 함)
  js-error        화면 스크립트 오류
  dock-cover      휴대폰 아래 막대(탭, 검색창, 하위 탭, 상세 시트 조작 막대)가 맨 아래 내용을 가리거나 서로 겹침
  row-height      한 줄에 놓인 컨트롤(검색 줄의 검색창, 필터, 내보내기 버튼 / 하위 탭 줄의 탭 막대, 조건 버튼)의 높이나 세로 중심이 1.5px 넘게 다름
  touch-target    휴대폰에서 ⓘ, 복사, CSV, 테마 토글의 터치 영역이 44px 미만(투명 확장 영역 포함, 맞닿은 이웃 컨트롤 쪽은 제외)
  motion          탭 막대(통계, 바이오 하위 탭, 상세 시트 탭, 목록 전환 버튼)의 선택 표시가 미끄러지지 않고 바로 바뀜(750ms 안에 5프레임 미만)
  size-scale      원형 버튼 지름이 44, 32가 아니거나 막대(목록 구분, 하위 탭, 화면 탭 44, 휴대폰 하단 화면 탭 56 / 칩 막대, 토글 32), 컨트롤(선택 상자, 필터 선택지, 조건 시트 칩, 하단 버튼) 높이가 표준과 1px 넘게 다름
  card-edge       PC에서 나란한 카드의 윗선이나 아랫선이 1.5px 넘게 다름
  th-scale        표 머리글(thead th)이 11.5px · 보통(500)이 아님(표 머리글 한 종 표준)
  spacing-scale   style.css 간격 기준선 아래에 새로 쓴 gap·padding·margin 값이 4px 배수(4·8·12·16·24…)가 아님(기준선 위의 기존 화면은 대상 아님, 줄 끝에 sp-ok를 적으면 예외)
  color-token     style.css에 #005BAC, #FDBA31을 직접 씀(var(--nh-blue), var(--nh-yellow)로 써야 함)

사용법: python3 tools/ui_check.py [--quick] [--json 결과.json]
  --quick  360, 1500px 밝은 화면만(빠른 확인용)
종료 코드: 문제가 없으면 0, 있으면 1
"""
import argparse, asyncio, json, os, socket, subprocess, sys, time
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOCS = os.path.join(ROOT, "docs")

CHECK_JS = r"""
(scope) => {
  const out = [];
  const vw = window.innerWidth;
  const vis = (e) => { if (!e || !e.isConnected) return false; const r = e.getBoundingClientRect(); if (r.width === 0 && r.height === 0) return false; const s = getComputedStyle(e); return s.visibility !== 'hidden' && s.display !== 'none' && e.closest('[hidden]') === null; };
  const label = (e) => { const sec = e.closest('section.panel, #sheet'); const h = sec && sec.querySelector('h2, #sheet-title'); const t = (e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 24); return (h ? '[' + h.textContent.trim().replace(/\s+/g, ' ').slice(0, 20) + '] ' : '') + e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : '') + (t ? ' "' + t + '"' : ''); };
  // 1) 페이지 가로 넘침
  // 휴대폰(isMobile)은 넘치면 innerWidth(배치 화면)까지 함께 넓어지므로 실제 보이는 폭(visualViewport)과도 비교(2026-12-24)
  const vvw = window.visualViewport ? Math.round(window.visualViewport.width * window.visualViewport.scale) : vw;
  if (vw > vvw + 1) out.push(['overflow-page', 'layout viewport ' + vw + ' > visible ' + vvw]);
  if (document.documentElement.scrollWidth > vw + 1) out.push(['overflow-page', 'scrollWidth ' + document.documentElement.scrollWidth + ' > ' + vw]);
  // 2) 카드, 상세 시트 밖으로 나가는 요소
  const boxes = [...document.querySelectorAll('section.panel')].filter(vis);
  const sh = document.getElementById('sheet'); if (sh && vis(sh)) boxes.push(sh);
  const clipX = (e, stop) => { for (let p = e.parentElement; p && p !== stop; p = p.parentElement) { const ox = getComputedStyle(p).overflowX; if (ox === 'auto' || ox === 'scroll' || ox === 'hidden' || ox === 'clip') return true; } return false; };
  for (const b of boxes) {
    const br = b.getBoundingClientRect(); let n = 0;
    for (const e of b.querySelectorAll('*')) {
      if (n >= 3) break;
      if (e.closest('svg') && e.tagName.toLowerCase() !== 'svg') continue;
      if (!vis(e)) continue;
      const r = e.getBoundingClientRect();
      if ((r.right > br.right + 1.5 || r.left < br.left - 1.5) && !clipX(e, b)) { out.push(['overflow-box', label(e) + ' ' + Math.round(r.left) + '~' + Math.round(r.right) + ' / 상자 ' + Math.round(br.left) + '~' + Math.round(br.right)]); n++; }
    }
  }
  // 2-2) PC에서 나란한 카드의 윗선·아랫선(2026-12-25 세 줄 배치)
  const even = (els, nm) => { const q = els.filter(vis).map(e => e.getBoundingClientRect()); if (q.length < 2) return; for (const k of ['top', 'bottom']) { const v = q.map(r => r[k]); if (Math.max(...v) - Math.min(...v) > 1.5) out.push(['card-edge', nm + ' ' + (k === 'top' ? '윗선' : '아랫선') + ' ' + v.map(x => Math.round(x)).join(', ')]); } };
  document.querySelectorAll('.mrow').forEach(r => even([...r.children], '카드 줄 ' + label(r.querySelector('h2') || r)));
  if (vw >= 1061) { const cm = document.querySelector('.cal-page > .calm'), cp = document.querySelector('.cal-page > .panels'); if (cm && cp && Math.abs(cm.getBoundingClientRect().bottom - cp.lastElementChild.getBoundingClientRect().bottom) > 1.5) out.push(['card-edge', '일정: 달력과 오른쪽 칸 아랫선이 다름']); }
  const pick = q => [...document.querySelectorAll(q)];   // 뉴스(1440px~)와 목록(1280px~)의 나란한 칸(2026-12-25, v264)
  if (pick('.n3').length) { even(pick('.nw-read, .nw-rail'), '뉴스 칸'); const b = [...pick('.n3 #nw-list'), ...pick('.nw-read'), ...pick('.nw-rail > *').filter(vis).slice(-1)].map(e => e.getBoundingClientRect().bottom); if (Math.max(...b) - Math.min(...b) > 1.5) out.push(['card-edge', '뉴스 칸 아랫선 ' + b.map(Math.round).join(', ')]); }
  if (vw >= 1280) { even(pick('html.dock .content, html.dock #sheet'), '목록 칸'); const L = pick('html.dock .l2')[0], C = pick('html.dock .content')[0]; if (L && Math.abs(L.getBoundingClientRect().bottom - C.getBoundingClientRect().bottom) > 1.5) out.push(['card-edge', '목록 칸 아랫선이 상세와 다름']); }
  if (vw >= 1600) even(pick('html.dock .lc, html.dock .lr'), '딜 카드·예심 칸');
  if (vw >= 1440 && pick('.n3, html.dock .l2').length && document.documentElement.scrollHeight > innerHeight + 1) out.push(['card-edge', '뉴스·목록 화면이 창보다 ' + (document.documentElement.scrollHeight - innerHeight) + 'px 김']);
  // 3) 글자 세로 쪼개짐
  const walker = document.createTreeWalker(document.getElementById('app').parentElement, NodeFilter.SHOW_TEXT);
  let tn, split = 0;
  while ((tn = walker.nextNode()) && split < 8) {
    const t = tn.textContent.trim(); if (t.length < 3) continue;
    const el = tn.parentElement; if (!el || !vis(el) || el.closest('svg, script, style, textarea')) continue;
    const rg = document.createRange(); rg.selectNodeContents(tn);
    const rs = [...rg.getClientRects()].filter(r => r.width > 0);
    if (rs.length < 3) continue;
    const fs = parseFloat(getComputedStyle(el).fontSize) || 12;
    if (rs.every(r => r.width <= fs * 2.3)) { out.push(['split-text', label(el) + ' ' + rs.length + '줄']); split++; }
  }
  // 4) 카드 머리 겹침, 5) ⓘ 정렬
  for (const b of boxes) {
    const h = b.querySelector(':scope > header'); if (!h || !vis(h)) continue;
    const h2 = h.querySelector('h2');
    const parts = [];
    if (h2) { const rg = document.createRange(); rg.selectNodeContents(h2); [...rg.getClientRects()].forEach(r => parts.push(['제목', r])); }
    h.querySelectorAll(':scope > *:not(div:first-child)').forEach(c => { if (vis(c)) parts.push([c.className || c.tagName, c.getBoundingClientRect()]); });
    for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
      const a = parts[i][1], c = parts[j][1];
      if (parts[i][0] === '제목' && parts[j][0] === '제목') continue;
      const ix = Math.min(a.right, c.right) - Math.max(a.left, c.left), iy = Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top);
      if (ix > 1 && iy > 1) out.push(['overlap', label(h2 || h) + ' ' + parts[i][0] + ' / ' + parts[j][0]]);
    }
    const xh = h.querySelector(':scope > .xh');
    if (h2 && xh && vis(xh)) {
      const rg = document.createRange(); rg.selectNodeContents(h2); const t = rg.getClientRects()[0];
      if (t) {
        const tc = (t.top + t.bottom) / 2;
        xh.querySelectorAll('.xb').forEach(x => { const s = (x.querySelector('svg') || x).getBoundingClientRect(); const d = (s.top + s.bottom) / 2 - tc; if (Math.abs(d) > 1) out.push(['info-align', label(h2) + ' ' + (x.dataset.x || 'ⓘ') + ' ' + d.toFixed(1) + 'px']); });
      }
    }
  }
  // 6) 칩 막대 양옆 여백
  document.querySelectorAll('.seg, .lseg, .stabs').forEach(s => {
    if (!vis(s)) return;
    const bs = [...s.querySelectorAll('button')].filter(vis); if (bs.length < 2) return;
    if (getComputedStyle(s).overflowX === 'auto' && s.scrollWidth > s.clientWidth + 1) return;   // 가로로 미는 탭 막대는 제외
    const sr = s.getBoundingClientRect();
    const tr = (b) => { const rg = document.createRange(); rg.selectNodeContents(b); return rg.getBoundingClientRect(); };
    const l = tr(bs[0]).left - sr.left, r = sr.right - tr(bs[bs.length - 1]).right;
    if (Math.abs(l - r) > 4) out.push(['seg-edge', label(s) + ' 왼쪽 ' + l.toFixed(0) + 'px, 오른쪽 ' + r.toFixed(0) + 'px']);
  });
  // 7) 버튼, 칩 글자 잘림
  document.querySelectorAll('button, .tag, .chip, .af, .seg button').forEach(e => {
    if (!vis(e) || e.closest('svg')) return;
    if (!(e.textContent || '').trim()) return;
    if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible') out.push(['clipped', label(e)]);
  });
  // 8) 회색 설명, 주석 문단 잔존(카드 설명 규칙)
  document.querySelectorAll('p.psub, p.snote, p.note, p.csrc, .legend .fnote, footer.foot > p').forEach(e => { if (vis(e)) out.push(['gray-note', label(e)]); });
  // 9) 같은 줄 컨트롤의 높이, 세로 중심(검색 줄, 하위 탭 줄)
  const rowChk = (row, name) => {
    if (!vis(row)) return;
    const its = [...row.children].filter(vis).map(c => c.classList.contains('sbox') ? (c.querySelector('.search') || c) : c).filter(c => vis(c) && c.getBoundingClientRect().height > 20);
    if (its.length < 2) return;
    const rs = its.map(c => c.getBoundingClientRect()), cs = rs.map(r => r.top + r.height / 2);
    if (Math.max(...rs.map(r => r.height)) - Math.min(...rs.map(r => r.height)) > 1.5) out.push(['row-height', name + ' 높이가 서로 다름(' + rs.map(r => Math.round(r.height)).join(', ') + 'px)']);
    else if (Math.max(...cs) - Math.min(...cs) > 1.5) out.push(['row-height', name + ' 세로 중심이 어긋남']);
  };
  document.querySelectorAll('.srow').forEach(r => rowChk(r, '검색 줄'));
  document.querySelectorAll('.stabs-row').forEach(r => rowChk(r, '하위 탭 줄'));
  // 10) 휴대폰 터치 영역 44px(투명 확장 포함). 가로는 맞닿은 이웃 쪽만 중간까지, 아래 막대에 가려진 지점은 제외
  if (vw < 720) {
    const fx = (e) => { for (let p = e; p; p = p.parentElement) if (getComputedStyle(p).position === 'fixed') return p; return null; };
    document.querySelectorAll('.xb, .pinfo.sinfo, .tgl button').forEach(e => {
      if (!vis(e)) return;
      const r = e.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      if (cy < 0 || cy > innerHeight) return;
      const near = (s) => s !== e && s.matches('button, a') && vis(s) && (() => { const q = s.getBoundingClientRect(); return Math.max(q.left - r.right, r.left - q.right) < 8 && Math.abs((q.top + q.height / 2) - cy) < 8; })();
      const nbL = [...e.parentElement.children].some(s => near(s) && s.getBoundingClientRect().left < r.left), nbR = [...e.parentElement.children].some(s => near(s) && s.getBoundingClientRect().left > r.left);
      let bad = 0;
      for (const dx of [nbL ? -10 : -21, 0, nbR ? 10 : 21]) for (const dy of [-21, 0, 21]) {
        const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
        const t = document.elementFromPoint(x, y);
        if (t && (t === e || e.contains(t))) continue;
        const f = t && fx(t); if (f && f !== fx(e)) continue;
        if (t && t.closest('.plabel')) continue;   // 맨 위에 붙어 다니는 분야·기간 표시(2026-12-10)가 잠시 덮는 자리는 제외
        if (t && t.closest('button, a, input, select, summary, [role=tab], [role=button]')) continue;   // 이웃 컨트롤 자체의 영역은 그 컨트롤 몫
        bad++;
      }
      if (bad) out.push(['touch-target', label(e) + ' ' + (e.className || e.tagName).toString().slice(0, 20) + ' 터치 영역 44px 미만(' + Math.round(r.width) + '×' + Math.round(r.height) + ')']);
    });
  }
  // 11) 치수 표준(2026-12-06 확정): 원형 버튼 지름 44 또는 32, 막대 높이 44 또는 32
  document.querySelectorAll('.fbtn, .cfbtn, .xa .xb, .sh-acts .xbtn, .cnav .xbtn, .bfbtn, .xh .xb, .pinfo.sinfo').forEach(e => {
    if (!vis(e) || e.closest('.sbox, .cf-panel') || e.matches('.lsbtn')) return;   // 「목록」 알약은 아래 막대 높이(44)로 점검
    const r = e.getBoundingClientRect(), d = [44, 32];
    if (!(d.some(x => Math.abs(r.width - x) <= 1) && Math.abs(r.width - r.height) <= 1)) out.push(['size-scale', label(e) + ' 원형 버튼 ' + (e.className || e.tagName).toString().slice(0, 20) + ' ' + r.width.toFixed(1) + '×' + r.height.toFixed(1) + '(44 또는 32여야 함)']);
  });
  document.querySelectorAll('.lseg, .stabs-w, .lsbtn, header.top nav.tabs, nav.pager, .seg, header.top .tgl:not(.one)').forEach(e => {
    if (!vis(e) || e.closest('.cf-panel, .cfchips')) return;
    const h = e.getBoundingClientRect().height, big = e.matches('.stabs-w, .lsbtn, header.top nav.tabs')   // .lseg는 2026-12-10부터 카드 머리의 .seg와 같은 32px;
    if (e.matches('nav.pager')) { if (Math.abs(h - 56) > 1) out.push(['size-scale', '휴대폰 하단 화면 탭 높이 ' + h.toFixed(1) + '(56이어야 함)']); return; }   // 2026-12-17 아이콘 위, 글자 아래
    if (Math.abs(h - (big ? 44 : 32)) > 1) out.push(['size-scale', label(e) + ' 막대 ' + (e.className || e.tagName).toString().slice(0, 20) + ' 높이 ' + h.toFixed(1) + '(' + (big ? 44 : 32) + '이어야 함)']);
  });
  // 컨트롤 높이(2026-12-06): 선택 상자, 필터 선택지, 조건 시트 칩·막대, 하단 버튼은 44 또는 32
  document.querySelectorAll('.fo, .sel:not(.cd), .af, .switch, .wchip, .linkbtn:not(.empty .linkbtn), .fp-done, .cfchips button, .cf-panel .seg, .cffoot button').forEach(e => {
    if (!vis(e) || e.closest('.sbox, .lseg, .stabs-w')) return;
    const h = e.getBoundingClientRect().height;
    if (h < 20) return;
    if (Math.abs(h - 44) > 1 && Math.abs(h - 32) > 1) out.push(['size-scale', label(e) + ' 컨트롤 ' + (e.className || e.tagName).toString().slice(0, 24) + ' 높이 ' + h.toFixed(1) + '(44 또는 32이어야 함)']);
  });
  // 12) 표 머리글 한 종(2026-12-06): 11.5px · 보통(500)
  document.querySelectorAll('thead th').forEach(e => {
    if (!vis(e)) return;
    const cs = getComputedStyle(e);
    if (Math.abs(parseFloat(cs.fontSize) - 11.5) > .05 || String(cs.fontWeight) !== '500') out.push(['th-scale', label(e) + ' 표 머리글 ' + cs.fontSize + ' / ' + cs.fontWeight + '(11.5px / 500이어야 함)']);
  });
  return out;
}
"""


MOTION_JS = r"""
async ([sel, indSel]) => {
  const bs = [...document.querySelectorAll(sel)].filter(b => b.offsetParent);
  if (bs.length < 2) return null;
  const isOn = (b) => b.getAttribute('aria-selected') === 'true' || b.getAttribute('aria-current') === 'true' || b.classList.contains('on');
  const tgt = bs[(Math.max(0, bs.findIndex(isOn)) + 1) % bs.length];
  const pos = () => { const i = document.querySelector(indSel); if (!i) return 'none'; const r = i.getBoundingClientRect(); return r.left.toFixed(1) + '|' + r.width.toFixed(1); };
  const seen = new Set([pos()]); const t0 = performance.now(); tgt.click();
  while (performance.now() - t0 < 750) { await new Promise(r => requestAnimationFrame(r)); seen.add(pos()); }
  return seen.size;
}
"""


STATE_JS = r"""(sel) => { const e = [...document.querySelectorAll(sel)].find(x => x.offsetParent && x.getBoundingClientRect().width > 8); if (!e) return null;
  e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, Math.min(Math.max(r.top + r.height / 2, 8), innerHeight - 8)]; }"""
STATE_SAMPLES = [("칩(.seg)", ".seg button:not([aria-pressed=true])"), ("하위 탭", ".stabs button:not([aria-selected=true])"), ("목록 구분", ".lseg button:not(.on)"),
                 ("아이콘 버튼", ".xh .xb:not(.pinfo)"), ("필터 버튼", ".fbtn:not(.on)"), ("선택 상자", ".sel.dd:not(.on)"), ("카드", ".card:not(.picked):not(.focus)"), ("NH 강조 카드", ".card.focus:not(.picked)"), ("상단 탭", "header.top nav.tabs .tab:not([aria-current=true])"), ("왼쪽 메뉴", ".side a[data-tab]:not([aria-current=true])")]
BG_JS = "(sel) => { const e = [...document.querySelectorAll(sel)].find(x => x.offsetParent && x.getBoundingClientRect().width > 8); if (!e) return null; const s = getComputedStyle(e); return [s.backgroundColor, s.color, s.outlineStyle, s.outlineWidth, s.boxShadow]; }"

DOCK_JS = r"""
() => {
  const out = [];
  const vis = (e) => { if (!e) return false; const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden' && e.closest('[hidden]') === null; };
  const sh = document.getElementById('sheet');
  if (sh && vis(sh)) {
    const bar = sh.querySelector('.sh-acts'), body = document.getElementById('sbody');
    if (!vis(bar) || getComputedStyle(bar).position !== 'fixed') return out;
    const last = [...body.children].filter(vis).pop();
    if (last && last.getBoundingClientRect().bottom > bar.getBoundingClientRect().top + 1) out.push(['dock-cover', '상세 시트 맨 아래 내용이 조작 막대에 가려짐']);
    return out;
  }
  const parts = [['탭 막대', document.querySelector('nav.pager')], ['검색창', document.querySelector('#app .srow')], ['하위 탭', document.querySelector('#app .stabs-row')]]
    .filter(([n, e]) => vis(e) && getComputedStyle(e).position === 'fixed').map(([n, e]) => [n, e.getBoundingClientRect()]);
  if (!parts.length) return out;
  for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
    const a = parts[i][1], c = parts[j][1];
    if (Math.min(a.right, c.right) - Math.max(a.left, c.left) > 1 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 1) out.push(['dock-cover', parts[i][0] + ' / ' + parts[j][0] + ' 겹침']);
  }
  const top = Math.min(...parts.map(p => p[1].top));
  const fixed = (e) => { for (let p = e; p; p = p.parentElement) if (getComputedStyle(p).position === 'fixed') return true; return false; };
  const items = [...document.querySelectorAll('#app section.panel, #app .card, #app tr, #app .calm, #app .ledger > *')].filter(e => vis(e) && !fixed(e));
  const bottom = Math.max(0, ...items.map(e => e.getBoundingClientRect().bottom));
  if (bottom > top + 1) out.push(['dock-cover', '맨 아래 내용이 아래 막대에 가려짐(' + Math.round(bottom - top) + 'px)']);
  return out;
}
"""


def free_port():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p


def pick_deals():
    d = json.load(open(os.path.join(DOCS, "data", "deals.json"), encoding="utf-8"))
    last = d.get("last_list_date") or ""
    ds = d["deals"]; out = {}
    def first(f):
        for x in sorted(ds, key=lambda x: x.get("first_filing_dt") or "", reverse=True):
            if f(x): return x["deal_id"]
    out["상장 완료"] = first(lambda x: x["status"] == "completed" and (x.get("listing_dt") or "") <= last and x.get("structure"))
    out["상장 예정"] = first(lambda x: x["status"] == "completed" and (x.get("listing_dt") or "") > last)
    out["신고서"] = first(lambda x: x["status"] in ("filed", "price_fixed"))
    # 주주 현황(공모 후 지분율 표)과 주주별 보호예수 표가 모두 있는 딜(2026-12-10): 행이 가장 많은 딜로 넘침, 접힘 점검
    cand = [x for x in ds if (x.get("lockup") or {}).get("owners") and (x["lockup"].get("holders") or [])]
    if cand:
        out["주주 현황"] = max(cand, key=lambda x: len(x["lockup"]["owners"]["rows"]) + len(x["lockup"]["holders"]))["deal_id"]
    out["철회"] = first(lambda x: x["status"] == "withdrawn")
    out["옛 딜"] = first(lambda x: x["status"] == "completed" and (x.get("first_filing_dt") or "9") < "2018")
    try:
        b = json.load(open(os.path.join(DOCS, "data", "biotech.json"), encoding="utf-8"))
        ids = set(i for c in b["companies"] for i in (c.get("deal_ids") or []))
        out["바이오 딜"] = first(lambda x: x["deal_id"] in ids and x["status"] == "completed")
        out["_bio"] = b["companies"][0]["n"]
    except Exception:
        pass
    return {k: v for k, v in out.items() if v}


async def run(widths, dark_widths, report):
    from playwright.async_api import async_playwright
    port = free_port()
    srv = subprocess.Popen([sys.executable, "-m", "http.server", str(port)], cwd=DOCS, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    base = "http://127.0.0.1:%d/" % port
    try:
        for _ in range(50):
            try: socket.create_connection(("127.0.0.1", port), 0.2).close(); break
            except OSError: time.sleep(0.1)
        deals = pick_deals()
        async with async_playwright() as p:
            br = await p.chromium.launch()
            for w, scheme in [(w, "light") for w in widths] + [(w, "dark") for w in dark_widths]:
                ctx = await br.new_context(viewport={"width": w, "height": 900}, service_workers="block", color_scheme=scheme, is_mobile=w < 720, has_touch=w < 720)
                pg = await ctx.new_page()
                errs = []
                pg.on("pageerror", lambda e: errs.append(str(e)))
                where = lambda s: "%dpx%s %s" % (w, " 다크" if scheme == "dark" else "", s)
                async def check(state):
                    await pg.wait_for_timeout(250)
                    for k, msg in await pg.evaluate(CHECK_JS):
                        report[(k, msg)].add(where(state))
                    while errs: report[("js-error", errs.pop(0))].add(where(state))
                async def dock(state):   # 휴대폰: 맨 아래까지 내린 뒤 아래 막대를 다시 보이게 하고 가림 여부 확인
                    if w >= 720: return
                    await pg.evaluate("()=>window.scrollTo(0, document.documentElement.scrollHeight)")
                    await pg.wait_for_timeout(200)
                    await pg.evaluate("()=>{document.documentElement.classList.remove('nav-up'); const b=document.getElementById('sbody'); if(b) b.scrollTop=b.scrollHeight;}")
                    await pg.wait_for_timeout(400)
                    for k, msg in await pg.evaluate(DOCK_JS):
                        report[(k, msg)].add(where(state))
                    await pg.evaluate("()=>window.scrollTo(0,0)"); await pg.wait_for_timeout(150)
                async def tabs(sel, name):
                    ind = {".stabs button": ".stabs > .sind", "#sheet-tabs button": "#sheet-tabs > .sind", ".lseg button": ".lseg .lind"}.get(sel)
                    if ind:   # 선택 표시가 미끄러져 이동하는지(바로 바뀌면 프레임 수가 1~2)
                        n = await pg.evaluate(MOTION_JS, [sel, ind])
                        if n is not None and n < 5: report[("motion", "%s 선택 표시가 미끄러지지 않고 바로 바뀜(움직임 %d프레임)" % (name, n))].add(where(name))
                        await pg.wait_for_timeout(300)
                    ks = await pg.evaluate("(s)=>[...document.querySelectorAll(s)].filter(b=>b.offsetParent).map(b=>b.dataset.st||b.dataset.seg||b.dataset.t)", sel)
                    for k in ks:
                        try:
                            await pg.click('%s[data-%s="%s"]' % (sel, "st" if "stabs" in sel else ("seg" if "seg" in sel else "t"), k), timeout=1500)
                        except Exception:
                            continue
                        await check("%s %s" % (name, k))
                        n = await pg.evaluate("()=>{let n=0; document.querySelectorAll('details.tv, details.sec, details.og, details.hmore').forEach(d=>{ if(d.offsetParent && !d.open){ d.open=true; n++; } }); return n}")
                        if n: await check("%s %s 펼침" % (name, k))
                async def tab_keys():   # 2026-12-10부터 통계, 바이오는 탭 없이 한 페이지에 모든 카드
                    return ["all"]
                async def go_tab(st):
                    await pg.evaluate("()=>window.scrollTo(0,0)"); await pg.wait_for_timeout(200)
                async def mtabs(name):
                    await check("%s 전체" % name)
                    n = await pg.evaluate("()=>{let n=0; document.querySelectorAll('details.tv, details.sec').forEach(d=>{ if(d.offsetParent && !d.open){ d.open=true; n++; } }); return n}")
                    if n: await check("%s 펼침" % name)
                    try:   # 목록(휴대폰 시트, PC 왼쪽 목차)에서 맨 아래 카드로 이동
                        if w < 720:
                            await pg.click(".lsbtn", timeout=1500); await pg.wait_for_timeout(400)
                            await pg.locator(".ls-it").last.click(timeout=1500)
                        else:
                            await pg.locator(".stoc a:visible, .side-sub a:visible").last.click(timeout=1500)
                        await pg.wait_for_timeout(1200); await check("%s 목록 이동" % name)
                        await pg.evaluate("()=>window.scrollTo(0,0)")
                    except Exception: report[("js-error", "%s 목록에서 카드로 이동할 수 없음" % name)].add(where(name))
                async def views(name, attrs):   # 통계, 바이오 카드 안 보기 전환(2026-12-05 개편)
                    sts = await tab_keys()
                    for st in sts:
                        try: await go_tab(st)
                        except Exception: continue
                        for at in attrs:
                            vs = await pg.evaluate("(a)=>[...document.querySelectorAll('['+a+']')].filter(b=>b.offsetParent).map(b=>b.getAttribute(a))", at)
                            for v in vs:
                                try: await pg.click('[%s="%s"]' % (at, v), timeout=1500)
                                except Exception: continue
                                await check("%s %s %s=%s" % (name, st, at, v))
                async def states():   # 호버, 눌림, 포커스 표준(2026-12-06): 호버·눌림은 배경이 바뀌고 포커스는 2px 링
                    for path in ("#/stats", "#/list"):
                        await pg.goto(base + path); await pg.wait_for_timeout(1000)
                        for name, sel in STATE_SAMPLES:
                            pos = await pg.evaluate(STATE_JS, sel)
                            if not pos: continue
                            await pg.mouse.move(2, 2); await pg.wait_for_timeout(250)
                            base_s = await pg.evaluate(BG_JS, sel)
                            await pg.mouse.move(pos[0], pos[1]); await pg.wait_for_timeout(300)
                            hov = await pg.evaluate(BG_JS, sel)
                            await pg.mouse.down(); await pg.wait_for_timeout(300)
                            prs = await pg.evaluate(BG_JS, sel)
                            await pg.mouse.up(); await pg.mouse.move(2, 2); await pg.wait_for_timeout(250)
                            if hov and base_s and hov[0] == base_s[0]: report[("state", "%s 호버에 배경 변화 없음" % name)].add(where(path))
                            if prs and hov and prs[0] == hov[0]: report[("state", "%s 눌림이 호버와 같음" % name)].add(where(path))
                            await pg.keyboard.press("Shift")
                            await pg.evaluate("(s)=>{const e=[...document.querySelectorAll(s)].find(x=>x.offsetParent&&x.getBoundingClientRect().width>8); e&&e.focus();}", sel)
                            await pg.wait_for_timeout(250)
                            foc = await pg.evaluate(BG_JS, sel)
                            ok = foc and ((foc[2] == "solid" and foc[3] in ("2px", "3px")) or "rgb(0, 91, 172)" in (foc[4] or "") or "rgb(77, 155, 230)" in (foc[4] or ""))
                            if foc and not ok: report[("state", "%s 포커스 링이 2px 파란 링이 아님(outline %s %s)" % (name, foc[2], foc[3]))].add(where(path))
                            await pg.evaluate("()=>document.activeElement&&document.activeElement.blur()")
                if w == 1500 and scheme == "light": await states()
                for path, name in (("#/news", "뉴스"), ("#/cal", "일정"), ("#/list", "목록"), ("#/stats", "통계"), ("#/bio", "바이오")):
                    await pg.goto(base + path); await pg.wait_for_timeout(1200)
                    await check(name)
                    await dock(name)
                    if w < 720 and name == "일정":   # 휴대폰 하단 화면 탭 선택 알약이 미끄러져 이동(2026-12-06)
                        n = await pg.evaluate(MOTION_JS, ["nav.pager a", "nav.pager > .pind"])
                        if n is not None and n < 5: report[("motion", "하단 화면 탭 선택 알약이 미끄러지지 않고 바로 바뀜(움직임 %d프레임)" % n)].add(where(name))
                        await pg.wait_for_timeout(300); await pg.goto(base + path); await pg.wait_for_timeout(900)
                    if name == "목록": await tabs(".lseg button", "목록")
                    if name == "목록":   # 검색, 결과 없음, 필터 하나(2026-12-25)
                        try:
                            await pg.fill("#f-q", "바이오"); await pg.wait_for_timeout(400); await check("목록 검색")
                            await pg.fill("#f-q", "ㅋㅋ없는말"); await pg.wait_for_timeout(400); await check("목록 검색 결과 없음")
                            if await pg.locator("#result [data-id]").count(): report[("js-error", "목록 검색이 동작하지 않음")].add(where(name))
                            await pg.fill("#f-q", ""); await pg.click("#f-menu", timeout=1500); await pg.wait_for_timeout(500); await check("목록 필터 칸")
                            await pg.locator(".fp-opts .fo").nth(2).click(timeout=1500); await pg.wait_for_timeout(300); await pg.click(".fp-done", timeout=1500); await pg.wait_for_timeout(500); await check("목록 필터 적용")
                            await pg.click("#f-reset", timeout=1500); await pg.wait_for_timeout(400)
                        except Exception as e: report[("js-error", "목록 검색·필터 조작 실패 " + str(e)[:80])].add(where(name))
                    if name == "뉴스":   # 분류 칩, 순위 기사와 목록 기사 펼침, 검색(2026-12-17)
                        try:
                            for c in ("공모", "준비", "제도", "증권사", "해외", ""):
                                await pg.click('.nw-bar [data-nc="%s"]' % c, timeout=1500); await pg.wait_for_timeout(500); await check("뉴스 분류 " + (c or "전체"))
                            for sel, nm in ((".nw-hot .nw-t", "순위 기사 펼침"), (".nw-list .nw:has(.nw-co) .nw-t", "목록 기사 펼침")):
                                if await pg.locator(sel).count(): await pg.locator(sel).first.click(timeout=1500); await pg.wait_for_timeout(300); await check("뉴스 " + nm)
                            await pg.fill("#nw-q", "상장"); await pg.wait_for_timeout(400); await check("뉴스 검색")
                            await pg.fill("#nw-q", "ㅋㅋ없는말"); await pg.wait_for_timeout(400); await check("뉴스 검색 결과 없음")
                            if await pg.locator("#nw-list .nw").count(): report[("js-error", "뉴스 검색이 동작하지 않음")].add(where(name))
                            await pg.fill("#nw-q", "")
                        except Exception as e: report[("js-error", "뉴스 조작 실패 " + str(e)[:80])].add(where(name))
                    if name == "일정":   # 휴대폰 공모 캘린더: 한 주 보기 → 월 달력 펼침
                        try:
                            await pg.click(".calm .grab", timeout=1500); await pg.wait_for_timeout(500); await check("일정 공모 캘린더 펼침")
                            await pg.click(".calm .grab", timeout=1500); await pg.wait_for_timeout(500)
                        except Exception: pass
                    if name in ("통계", "바이오") and w < 720:   # 휴대폰 아래 막대: 「목록」 시트, 기간 세그먼트의 「연도」 시트(2026-12-10)
                        for sel, nm in ((".lsbtn", "목록"), ('.pseg [data-sq="cust"]', "연도·조건")):
                            try:
                                await pg.click(sel, timeout=1500); await pg.wait_for_timeout(450); await check(name + " " + nm)
                                await pg.keyboard.press("Escape"); await pg.wait_for_timeout(300)
                                if await pg.locator(".cf-layer:not(.closing)").count(): report[("js-error", name + " " + nm + " 시트가 Escape로 닫히지 않음")].add(where(name))
                            except Exception: report[("js-error", name + " " + nm + " 버튼을 누를 수 없음")].add(where(name))
                        for q in (["10y", "3y", "5y"] if name == "통계" else ["3", "all", "10"]):
                            try: await pg.click('.pseg [data-sq="%s"]' % q, timeout=1500); await pg.wait_for_timeout(500); await check("%s 기간 %s" % (name, q))
                            except Exception: report[("js-error", "%s 기간 %s 버튼을 누를 수 없음" % (name, q))].add(where(name))
                    if name in ("통계", "바이오"): await mtabs(name)
                    if name == "통계": await views(name, ["data-dv", "data-vv", "data-uv", "data-bk", "data-fb", "data-ftk", "data-act"])
                    if name == "통계":   # 수수료율 비교: 업종을 고르고 주관사 줄을 펼친 상태
                        try:
                            await pg.evaluate("""() => { const q = (s) => document.querySelector(s); q('[data-fb="uw"]').click(); q('[data-ftk="tech"]').click();
                              const s = q('#s-feesc'); s.value = '신약·바이오'; s.dispatchEvent(new Event('change', { bubbles: true })); }""")
                            await pg.wait_for_timeout(300); await pg.evaluate("() => document.querySelectorAll('tr[data-fee]').forEach((t) => t.click())")
                            if not await pg.locator("tr.fxd .fxi").count(): raise ValueError
                            await check("통계 수수료율 딜 목록")
                        except Exception: report[("js-error", "통계 수수료율 딜 목록이 펼쳐지지 않음")].add(where(name))
                    if name == "바이오":
                        await views(name, ["data-brv", "data-bcv", "data-bvv"])
                        for q in ["3", "all", "10"]:
                            try: await pg.click('.bfilt [data-losq="%s"]' % q, timeout=1500); await check("바이오 기간 %s" % q)
                            except Exception: pass
                for label, did in deals.items():
                    if label == "_bio": continue
                    await pg.goto(base + "#/deal/" + did); await pg.wait_for_timeout(900)
                    await check("상세(%s)" % label)
                    await dock("상세(%s)" % label)
                    await tabs("#sheet-tabs button", "상세(%s)" % label)
                if deals.get("_bio"):
                    await pg.goto(base + "#/bio/" + deals["_bio"]); await pg.wait_for_timeout(900)
                    await check("바이오 상세")
                await ctx.close()
            await br.close()
    finally:
        srv.terminate()


def color_token_check(report):
    """style.css에 NH 색을 직접 쓴 곳(변수 정의, 폴백, 주석 제외)"""
    import re
    for i, line in enumerate(open(os.path.join(DOCS, "style.css"), encoding="utf-8").read().split("\n"), 1):
        t = re.sub(r"/\*.*?\*/", "", line)
        t = re.sub(r"var\(--nh-(?:blue|yellow),\s*#[0-9A-Fa-f]{6}\)", "", t)
        t = re.sub(r"--[\w-]+:\s*[^;]*;", "", t)
        for m in re.findall(r"#005BAC|#FDBA31", t, re.I):
            report[("color-token", "style.css %d행 %s → var(--nh-%s)" % (i, m.upper(), "blue" if m.upper() == "#005BAC" else "yellow"))].add("style.css")

def value_standard_check(report, text=None):
    """style.css 값 표준(2026-12-06): 겹침 5단(--z-*), 전환 3단(--t-*), 곡선 3종, 띄움 그림자 1종, 시트 모서리 20·작은 팝업 14"""
    import re
    css = text if text is not None else open(os.path.join(DOCS, "style.css"), encoding="utf-8").read()
    css_nc = re.sub(r"/\*.*?\*/", lambda m: "\n" * m.group(0).count("\n"), css, flags=re.S)
    lines = css_nc.split("\n")
    def add(i, msg): report[("value-standard", "style.css %d행 %s" % (i, msg))].add("style.css")
    for i, line in enumerate(lines, 1):
        for m in re.finditer(r"z-index:\s*(-?\d+)\s*[;}]", line):
            if abs(int(m.group(1))) > 2: add(i, "z-index %s → var(--z-bar|top|sheet|pop|float)" % m.group(1))
        for m in re.finditer(r"transition:[^;}]*", line):
            if re.search(r"(?<![\w.-])\.?\d*\.\d+s\b", m.group(0)): add(i, "transition 시간을 var(--t-fast|panel|spring)로: " + m.group(0)[:60])
        for m in re.finditer(r"animation:[^;}]*", line):
            if re.search(r"(?<![\w.-])\.\d+s\b", m.group(0)) and "stflash" not in m.group(0): add(i, "animation 시간을 var(--t-*)로: " + m.group(0)[:60])
        if "cubic-bezier" in line and not re.search(r"--(?:spring|stk-ease):", line): add(i, "곡선은 ease, var(--stk-ease), var(--spring) 중에서")
        if re.search(r"box-shadow:\s*0 10px 26px|box-shadow:\s*0 12px 32px -12px", line): add(i, "띄움 그림자는 var(--sh-float)")
    for m in re.finditer(r"([^{}]+)\{([^{}]*)\}", css_nc):
        sel, body = m.group(1).strip(), m.group(2)
        ln = css_nc[:m.start(2)].count("\n") + 1
        r = re.search(r"border-radius:\s*([^;]+);", body)
        if not r: continue
        v = r.group(1).strip()
        is_sheet = re.search(r"(^|[\s,])(\.sheet|\.sheet-mode \.dd-panel|html\.dock #sheet|\.glist \.dd-panel)\s*($|,)", sel)
        if is_sheet and "var(--r-sheet)" not in v:
            add(ln, "시트 모서리는 var(--r-sheet)(20px): %s { border-radius: %s }" % (sel[:40], v))
        if not is_sheet and re.search(r"(^|[\s,])(\.dd-panel|\.info-box|\.tip|\.gdd|\.dd-layer\.dlg \.dd-panel\.los-pop)\s*($|,)", sel) and "var(--r-pop)" not in v:
            add(ln, "작은 팝업 모서리는 var(--r-pop)(14px): %s { border-radius: %s }" % (sel[:40], v))


SPACING_BASE = "간격 4px 배수 기준선"   # style.css에 이 문구가 든 주석이 있으면 그 아래 규칙부터 점검


def spacing_scale_check(report, text=None):
    """간격 표준(2026-12-06): 기준선 주석 아래에 새로 쓴 gap·padding·margin의 px 값은 4의 배수(0 제외). 기존 화면은 손대지 않음. 줄 끝 /* sp-ok */로 예외"""
    import re
    css = text if text is not None else open(os.path.join(DOCS, "style.css"), encoding="utf-8").read()
    pos = css.find(SPACING_BASE)
    if pos < 0: return
    start = css.count("\n", 0, pos) + 1
    for i, line in enumerate(css.split("\n"), 1):
        if i <= start or "sp-ok" in line: continue
        body = re.sub(r"/\*.*?\*/", "", line)
        for m in re.finditer(r"(?<![\w-])(gap|row-gap|column-gap|padding(?:-(?:top|right|bottom|left))?|margin(?:-(?:top|right|bottom|left))?)\s*:\s*([^;}]+)", body):
            if "var(" in m.group(2) and "px" not in re.sub(r"var\([^)]*\)|calc\([^)]*\)|env\([^)]*\)", "", m.group(2)): continue
            val = re.sub(r"calc\([^)]*\)|env\([^)]*\)|var\([^)]*\)", " ", m.group(2))
            for n in re.findall(r"(-?\d*\.?\d+)px", val):
                v = abs(float(n))
                if v and v % 4: report[("spacing-scale", "style.css %d행 %s: %spx은 4px 배수가 아님(4, 8, 12, 16, 24 단계)" % (i, m.group(1), n))].add("style.css")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--quick", action="store_true")
    ap.add_argument("--json")
    ap.add_argument("--only", help="나눠 돌리기: 쉼표로 폭 지정, 다크 모드는 d를 붙임(예: 360,390,390d)")
    a = ap.parse_args()
    widths, dark = ([360, 1500], []) if a.quick else ([360, 390, 900, 1100, 1300, 1500, 1920], [390, 1500])
    if a.only: q = a.only.split(","); widths, dark = [int(x) for x in q if x[-1] != "d"], [int(x[:-1]) for x in q if x[-1] == "d"]
    report = defaultdict(set)
    color_token_check(report)
    value_standard_check(report)
    spacing_scale_check(report)
    asyncio.run(run(widths, dark, report))
    if a.json:
        json.dump([{"kind": k, "detail": m, "where": sorted(v)} for (k, m), v in sorted(report.items())], open(a.json, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    if not report:
        print("화면 점검: 문제 없음"); return 0
    by = defaultdict(list)
    for (k, m), v in report.items(): by[k].append((m, sorted(v)))
    print("화면 점검: %d건" % len(report))
    for k in sorted(by):
        print("\n## %s (%d)" % (k, len(by[k])))
        for m, v in sorted(by[k])[:40]:
            print("- %s  ← %s%s" % (m, ", ".join(v[:4]), " 외 %d곳" % (len(v) - 4) if len(v) > 4 else ""))
    return 1


if __name__ == "__main__":
    sys.exit(main())
