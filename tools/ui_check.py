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
  motion          탭 막대(통계, 바이오 하위 탭, 상세 시트 탭, 목록 전환 버튼)의 선택 표시가 미끄러지지 않고 바로 바뀜(750ms 안에 8프레임 미만)
  size-scale      원형 버튼 지름이 44, 32가 아니거나 막대(목록 구분, 하위 탭, 화면 탭 44 / 칩 막대, 토글 32) 높이가 표준과 1px 넘게 다름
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
        if (t && t.closest('button, a, input, select, summary, [role=tab], [role=button]')) continue;   // 이웃 컨트롤 자체의 영역은 그 컨트롤 몫
        bad++;
      }
      if (bad) out.push(['touch-target', label(e) + ' ' + (e.className || e.tagName).toString().slice(0, 20) + ' 터치 영역 44px 미만(' + Math.round(r.width) + '×' + Math.round(r.height) + ')']);
    });
  }
  // 11) 치수 표준(2026-12-06 확정): 원형 버튼 지름 44 또는 32, 막대 높이 44 또는 32
  document.querySelectorAll('.fbtn, .cfbtn, .xa .xb, .sh-acts .xbtn, .cnav .xbtn, .bfbtn, .xh .xb, .pinfo.sinfo').forEach(e => {
    if (!vis(e) || e.closest('.sbox, .cf-panel')) return;
    const r = e.getBoundingClientRect(), d = [44, 32];
    if (!(d.some(x => Math.abs(r.width - x) <= 1) && Math.abs(r.width - r.height) <= 1)) out.push(['size-scale', label(e) + ' 원형 버튼 ' + (e.className || e.tagName).toString().slice(0, 20) + ' ' + r.width.toFixed(1) + '×' + r.height.toFixed(1) + '(44 또는 32여야 함)']);
  });
  document.querySelectorAll('.lseg, .stabs-w, header.top nav.tabs, .seg, header.top .tgl').forEach(e => {
    if (!vis(e) || e.closest('.cf-panel, .cfchips')) return;
    const h = e.getBoundingClientRect().height, big = e.matches('.lseg, .stabs-w, header.top nav.tabs');
    if (Math.abs(h - (big ? 44 : 32)) > 1) out.push(['size-scale', label(e) + ' 막대 ' + (e.className || e.tagName).toString().slice(0, 20) + ' 높이 ' + h.toFixed(1) + '(' + (big ? 44 : 32) + '이어야 함)']);
  });
  return out;
}
"""


MOTION_JS = r"""
async ([sel, indSel]) => {
  const bs = [...document.querySelectorAll(sel)].filter(b => b.offsetParent);
  if (bs.length < 2) return null;
  const isOn = (b) => b.getAttribute('aria-selected') === 'true' || b.classList.contains('on');
  const tgt = bs[(Math.max(0, bs.findIndex(isOn)) + 1) % bs.length];
  const pos = () => { const i = document.querySelector(indSel); if (!i) return 'none'; const r = i.getBoundingClientRect(); return r.left.toFixed(1) + '|' + r.width.toFixed(1); };
  const seen = new Set([pos()]); const t0 = performance.now(); tgt.click();
  while (performance.now() - t0 < 750) { await new Promise(r => requestAnimationFrame(r)); seen.add(pos()); }
  return seen.size;
}
"""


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
                        if n is not None and n < 8: report[("motion", "%s 선택 표시가 미끄러지지 않고 바로 바뀜(움직임 %d프레임)" % (name, n))].add(where(name))
                        await pg.wait_for_timeout(300)
                    ks = await pg.evaluate("(s)=>[...document.querySelectorAll(s)].filter(b=>b.offsetParent).map(b=>b.dataset.st||b.dataset.seg||b.dataset.t)", sel)
                    for k in ks:
                        try:
                            await pg.click('%s[data-%s="%s"]' % (sel, "st" if "stabs" in sel else ("seg" if "seg" in sel else "t"), k), timeout=1500)
                        except Exception:
                            continue
                        await check("%s %s" % (name, k))
                        n = await pg.evaluate("()=>{let n=0; document.querySelectorAll('details.tv, details.sec').forEach(d=>{ if(d.offsetParent && !d.open){ d.open=true; n++; } }); return n}")
                        if n: await check("%s %s 펼침" % (name, k))
                async def views(name, attrs):   # 통계, 바이오 카드 안 보기 전환(2026-12-05 개편)
                    sts = await pg.evaluate("()=>[...document.querySelectorAll('.stabs button')].filter(b=>b.offsetParent).map(b=>b.dataset.st)")
                    for st in sts:
                        try: await pg.click('.stabs button[data-st="%s"]' % st, timeout=1500)
                        except Exception: continue
                        for at in attrs:
                            vs = await pg.evaluate("(a)=>[...document.querySelectorAll('['+a+']')].filter(b=>b.offsetParent).map(b=>b.getAttribute(a))", at)
                            for v in vs:
                                try: await pg.click('[%s="%s"]' % (at, v), timeout=1500)
                                except Exception: continue
                                await check("%s %s %s=%s" % (name, st, at, v))
                for path, name in (("#/cal", "일정"), ("#/list", "목록"), ("#/stats", "통계"), ("#/bio", "바이오")):
                    await pg.goto(base + path); await pg.wait_for_timeout(1200)
                    await check(name)
                    await dock(name)
                    if name == "목록": await tabs(".lseg button", "목록")
                    if name == "일정":   # 휴대폰 공모 캘린더: 한 주 보기 → 월 달력 펼침
                        try:
                            await pg.click(".calm .grab", timeout=1500); await pg.wait_for_timeout(500); await check("일정 공모 캘린더 펼침")
                            await pg.click(".calm .grab", timeout=1500); await pg.wait_for_timeout(500)
                        except Exception: pass
                    if name in ("통계", "바이오") and w < 720:   # 휴대폰 조건 시트(하위 탭 막대 오른쪽 조건 버튼)
                        try:
                            await pg.click(".cfbtn", timeout=1500); await pg.wait_for_timeout(450); await check(name + " 조건")
                            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(300)
                        except Exception: report[("js-error", name + " 조건 버튼을 누를 수 없음")].add(where(name))
                    if name in ("통계", "바이오"): await tabs(".stabs button", name)
                    if name == "통계": await views(name, ["data-dv", "data-vv", "data-uv", "data-bk", "data-act"])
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


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--quick", action="store_true")
    ap.add_argument("--json")
    a = ap.parse_args()
    widths, dark = ([360, 1500], []) if a.quick else ([360, 390, 1100, 1500], [390, 1500])
    report = defaultdict(set)
    color_token_check(report)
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
