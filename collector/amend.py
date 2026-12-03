"""증권신고서 정정 내용 태깅.

기재정정, 발행조건확정 신고서의 앞부분 「정정신고(보고)」 정정사항 표(항목, 정정 사유, 정정 전후)를 읽어
무엇이 바뀌었는지를 항목별로 정리하고 태그를 붙입니다(1차, method "table"). 표가 없거나 항목을 하나도
읽지 못하면 직전 버전 원문과 섹션 단위로 본문을 비교합니다(2차, method "diff").

입력은 표의 행을 줄 단위로 보존한 원문 텍스트(lockup.rows_text 형식: 한 줄이 표의 한 행, 칸은 " | ")입니다.
"""
from __future__ import annotations

import difflib
import re

AMEND_VERSION = 1   # 추출 규칙이 바뀌면 올립니다(이전 버전 결과는 다시 읽음)

TAGS = ("일정", "밴드", "확정가", "밸류", "투자위험", "수수료", "자금사용", "유통물량 및 락업", "확약", "기타")

# 항목 이름(세부 항목 → 상위 섹션 순)으로 정하는 태그. 앞의 것이 우선
_LABEL_RULES = [
    ("확약", r"의무\s*보유\s*확약|확약\s*(?:기간|비율|우선\s*배정)"),
    ("유통물량 및 락업", r"유통\s*(?:가능|물량)|보호\s*예수|매각\s*제한|의무\s*보유|의무\s*인수|락업|lock"),
    ("자금사용", r"자금의\s*사용|공모\s*자금|자금\s*조달\s*내용"),
    ("수수료", r"인수\s*등에\s*관한|인수인의\s*인수|인수\s*대가|수수료"),
    ("밸류", r"공모\s*가격\s*결정|공모\s*가격에\s*대한\s*의견|희망\s*공모\s*가액의?\s*산출|평가\s*가액|인수인의\s*의견|"
             r"분석\s*기관|비교\s*(?:기업|회사|대상)|할인율|추정\s*(?:당기\s*순이익|매출|손익|실적)|평가의\s*개요|"
             r"상대\s*가치|기업\s*실사|IPO\)?\s*관련\s*평가"),
    ("일정", r"공모\s*일정|청약\s*기일|납입\s*기일|상장\s*예정일|수요\s*예측\s*일정"),
    ("투자위험", r"투자\s*위험|사업\s*위험|회사\s*위험|기타\s*위험|핵심\s*투자\s*위험"),
]
_PRICE_SEC = re.compile(r"공통\s*정정|공모\s*개요|공모\s*방법|모집\s*또는\s*매출\s*(?:절차|에\s*관한\s*일반)|요약\s*정보")

_BAND = re.compile(r"(?:희망\s*공모\s*가액|공모\s*희망\s*가액|모집\s*\(\s*매출\s*\)\s*(?:예정\s*)?가액\s*(?:\(\s*예정\s*\))?)"
                   r"[^\d]{0,30}?([\d,]{3,})\s*원?\s*[~∼～\-–]\s*([\d,]{3,})\s*원")
_FIXED = re.compile(r"(?:확정\s*공모\s*가액|모집\s*\(\s*매출\s*\)\s*확정\s*가액|모집\s*\(\s*매출\s*\)\s*가액\s*\(\s*확정\s*\))"
                    r"(?:\s*\([^)]{0,20}\))?\s*(?:은|는|이|:|：|인)?\s*(?:금\s*)?([\d,]{3,})\s*원(?!\s*[~∼～\-–])")
_DATE = re.compile(r"(?:20\d\d|\d\d)\s*[.년\-/]\s*\d{1,2}\s*[.월\-/]\s*\d{1,2}\s*일?")
_REF = re.compile(r"^\(?\s*주\s*(\d+)\s*\)?(?:\s*정정\s*[전후])?\s*$")
_BODY = re.compile(r"^\(\s*주\s*(\d+)\s*\)\s*(정정\s*전|정정\s*후)?\s*(.*)$")
_END = re.compile(r"대표이사\s*등의\s*확인|^증\s*권\s*신\s*고\s*서\s*\|?\s*$|^증권발행조건확정")


def _cells(line: str) -> list[str]:
    cs = [c.strip() for c in line.split("|")]
    while cs and not cs[-1]:
        cs.pop()
    return cs


def _key(s: str) -> str:
    return re.sub(r"[\s·ㆍ]+", "", s or "")


def _num(s):
    try:
        return int(str(s).replace(",", ""))
    except (TypeError, ValueError):
        return None


def _header(cs: list[str]):
    ks = [_key(c) for c in cs]
    if "정정전" not in ks or "정정후" not in ks:
        return None
    li = next((i for i, k in enumerate(ks) if k in ("항목", "정정항목", "구분", "정정대상")), 0)
    ri = next((i for i, k in enumerate(ks) if "정정사유" in k), None)
    oi = next((i for i, k in enumerate(ks) if "정정요구" in k or "명령" in k), None)
    return {"label": li, "before": ks.index("정정전"), "after": ks.index("정정후"), "reason": ri, "order": oi}


def doc_reason(text: str) -> str | None:
    """문서 머리의 '정정사유 : ...'(발행조건확정 등)"""
    m = re.search(r"정\s*정\s*사\s*유\s*[:：]\s*\|?\s*([^\n|]{2,200})", text[:20000])
    return m.group(1).strip() if m else None


def band_of(s: str):
    if not s:
        return None
    m = _FIXED.search(s)
    if m and _num(m.group(1)):
        v = _num(m.group(1))
        return [v, v]
    m = _BAND.search(s)
    if m and _num(m.group(1)) and _num(m.group(2)):
        return [_num(m.group(1)), _num(m.group(2))]
    return None


def _units(s: str) -> list[str]:
    parts = re.split(r"(?<=[다음함됨])\.\s+|\n|\s\|\s?", s or "")
    return [re.sub(r"\s+", " ", p).strip(" |") for p in parts if p and p.strip(" |")]


def summarize(before: str, after: str, limit: int = 140) -> tuple[str | None, str | None, bool]:
    """정정 전후 본문에서 바뀐 부분만 짧게 뽑습니다. (전 요약, 후 요약, 날짜가 바뀌었는지)"""
    a, b = _units(before), _units(after)
    sm = difflib.SequenceMatcher(a=a, b=b, autojunk=False)
    rem, add = [], []
    for op, i1, i2, j1, j2 in sm.get_opcodes():
        if op in ("replace", "delete"):
            rem.extend(a[i1:i2])
        if op in ("replace", "insert"):
            add.extend(b[j1:j2])
    da = set(_DATE.findall(" ".join(rem)))
    db = set(_DATE.findall(" ".join(add)))
    dates = bool(da or db) and da != db

    if not rem and not add:
        return None, None, dates
    # 첫 번째로 바뀐 묶음만, 앞뒤 공통부분을 덜어 내 차이가 보이게 합니다.
    op = next(o for o in sm.get_opcodes() if o[0] != "equal")
    x, y = " ".join(a[op[1]:op[2]]), " ".join(b[op[3]:op[4]])
    p = 0
    while p < min(len(x), len(y)) and x[p] == y[p]:
        p += 1
    q = 0
    while q < min(len(x), len(y)) - p and x[-1 - q] == y[-1 - q]:
        q += 1
    lo = max(0, p - 25)
    x2 = x[lo: len(x) - max(0, q - 25)]
    y2 = y[lo: len(y) - max(0, q - 25)]

    def clip(v, more):
        if not v:
            return None
        v = ("…" if lo else "") + v
        if len(v) > limit:
            v = v[: limit - 1] + "…"
        elif more:
            v += " …"
        return v
    more = sum(1 for o in sm.get_opcodes() if o[0] != "equal") > 1
    return clip(x2, more), clip(y2, more), dates


def field_name(label: str) -> str:
    """'2. 회사위험 - 거. 상장 후 경영권 확보 위험' → '상장 후 경영권 확보 위험' (Top 항목 집계용)"""
    s = (label or "").split(" - ")[-1]
    s = re.sub(r"^\s*(?:[IVXⅠ-Ⅹ]+|\d+|[가-하]|\(\d+\)|\([가-하]\)|[①-⑳])\s*[.)]\s*", "", s)
    s = re.sub(r"^\s*(?:\(\d+\)|[①-⑳])\s*", "", s)
    return re.sub(r"\s+", " ", s).strip()[:60]


def _dates_only(before: str, after: str) -> bool:
    """정정 전후가 날짜(와 요일)만 다른지"""
    f = lambda s: re.sub(r"\s+", "", _DATE.sub("D", re.sub(r"\((?:월|화|수|목|금|토|일)\)", "", s or "")))
    return bool(before or after) and before != after and f(before) == f(after)


def tag_item(label: str, section: str | None, before: str, after: str, reason: str | None, dates: bool) -> str:
    parts = [p for p in (label or "").split(" - ")]
    if _dates_only(before, after) or (dates and re.search(r"수요\s*예측|청약|납입|배정|일정", parts[-1])):
        lb0, la0 = band_of(before), band_of(after)
        if lb0 == la0:
            return "일정"
    chain = list(reversed(parts)) + [section or ""]
    lb, la = band_of(before), band_of(after)
    if la and lb != la:
        if la[0] == la[1] and (not lb or lb[0] != lb[1]):
            return "확정가"
        if _PRICE_SEC.search(label or "") or "공통" in (label or ""):
            return "밴드"
    for s in chain:
        for tag, pat in _LABEL_RULES:
            if re.search(pat, s):
                return tag
    if dates and _PRICE_SEC.search(label or ""):
        return "일정"
    if reason and re.search(r"공모\s*가액\s*확정|확정\s*공모\s*가액", reason) and _PRICE_SEC.search(label or ""):
        return "확정가"
    if dates:
        return "일정"
    return "기타"


def _bodies(lines: list[str], start: int) -> dict:
    """(주N) 정정 전 / (주N) 정정 후 본문. {N: {"before": str, "after": str}}"""
    out: dict = {}
    cur = None
    for ln in lines[start:]:
        if _END.search(ln):
            break
        m = _BODY.match(ln)
        if m and (m.group(2) or not m.group(3)):
            n = int(m.group(1))
            side = "after" if m.group(2) and "후" in m.group(2) else "before" if m.group(2) else None
            if side is None:   # '(주1)'만 있는 줄: 같은 번호가 이미 정정 전이면 정정 후
                side = "after" if n in out and out[n].get("before") is not None else "before"
            out.setdefault(n, {})[side] = []
            cur = out[n][side]
            if m.group(3):
                cur.append(m.group(3))
            continue
        if cur is not None:
            cur.append(ln)
    return {n: {k: "\n".join(v) for k, v in d.items()} for n, d in out.items()}


def parse_table(text: str) -> dict | None:
    """정정사항 표. 표가 없으면 None."""
    head = text[:600000]
    lines = head.split("\n")
    hi, cols = None, None
    for i, ln in enumerate(lines[:4000]):
        if "정" in ln and "|" in ln:
            c = _header(_cells(ln))
            if c:
                hi, cols = i, c
                break
    if hi is None:
        return None
    reason0 = doc_reason(head)
    items, part, sec, end = [], None, None, len(lines)
    for j in range(hi + 1, len(lines)):
        ln = lines[j]
        if _BODY.match(ln) or _END.search(ln):
            end = j
            break
        cs = _cells(ln)
        if not cs:
            continue
        nh = _header(cs) if "정" in ln else None
        if nh:   # 일정 변경표 뒤에 본 정정표가 이어지는 경우 등: 머리줄이 다시 나오면 열 위치를 바꿉니다
            cols, sec = nh, sec if sec else None
            continue
        if len(cs) == 1 or len(cs) <= cols["before"]:
            t = cs[0]
            if t.startswith("※") or len(t) > 120:
                continue
            if re.match(r"^제\s*\d\s*부", t):
                part, sec = t, None
            elif re.match(r"^(?:[IVXⅠ-Ⅹ]+)\s*\.", t):
                sec = t
            continue
        label = cs[cols["label"]] if cols["label"] < len(cs) else ""
        if label.startswith("※"):
            continue
        before = cs[cols["before"]] if cols["before"] < len(cs) else ""
        after = cs[cols["after"]] if cols["after"] < len(cs) else ""
        if not after and len(before) > 60:   # '요약정보 | 요약정보의 모든 정정사항은 …' 같은 안내 행
            continue
        rs = cs[cols["reason"]] if cols["reason"] is not None and cols["reason"] < len(cs) else None
        od = cs[cols["order"]] if cols["order"] is not None and cols["order"] < len(cs) else None
        items.append({"label": label, "section": sec or (None if part else "공모일정" if _DATE.search(before + after) else None), "part": part, "before": before, "after": after,
                      "reason": rs or None, "ordered": (od.strip() == "예") if od else None})
    if not items:
        return {"method": "table", "reason": reason0, "items": [], "tags": []}
    bodies = _bodies(lines, end)
    out_items, tags = [], []
    band_b = band_a = None
    for it in items:
        b, a = it["before"], it["after"]
        mb, ma = _REF.match(b or ""), _REF.match(a or "")
        if mb and ma:
            body = bodies.get(int(mb.group(1)), {})
            b_full, a_full = body.get("before", ""), body.get("after", "")
            if not a_full and int(ma.group(1)) in bodies:
                a_full = bodies[int(ma.group(1))].get("after", "")
        else:
            b_full, a_full = b, a
        if re.fullmatch(r"\s*(?:본문\s*참조|-)\s*", a_full or "") and re.fullmatch(r"\s*(?:본문\s*참조|-)\s*", b_full or ""):
            sb, sa, dates = None, None, False
        else:
            sb, sa, dates = summarize(b_full, a_full)
        reason = it["reason"] or reason0
        tag = tag_item(it["label"], it["section"], b_full, a_full, reason, dates)
        lb, la = band_of(b_full), band_of(a_full)
        if la and lb != la and band_a is None:
            band_b, band_a = lb, la
        tags.append(tag)
        out_items.append({"section": _sec_name(it["section"], it["part"], it["label"]), "field": field_name(it["label"]),
                          "label": it["label"][:120], "tag": tag, "reason": (reason or "")[:80] or None,
                          "before": sb, "after": sa, "ordered": it["ordered"]})
    return {"method": "table", "reason": reason0, "items": out_items,
            "tags": [t for t in TAGS if t in tags], "band_before": band_b, "band_after": band_a}


def _sec_name(sec, part, label):
    if sec:
        return re.sub(r"^(?:[IVXⅠ-Ⅹ]+)\s*\.\s*", "", sec).strip()[:40]
    if label and " - " in label:
        return re.sub(r"^\s*\d+\s*\.\s*", "", label.split(" - ")[0]).strip()[:40]
    return (part or "")[:40] or None


# ---------------------------------------------------------------- 2차: 섹션 단위 본문 비교
DIFF_SECTIONS = [   # (섹션 이름, 시작 제목 패턴, 태그)
    ("공모개요", r"^\d\s*\.\s*공모\s*개요", None),
    ("공모가격 결정방법", r"^\d\s*\.\s*공모\s*가격\s*결정\s*방법", "밸류"),
    ("모집 또는 매출절차", r"^\d\s*\.\s*모집\s*또는\s*매출\s*절차", None),
    ("인수 등에 관한 사항", r"^\d\s*\.\s*인수\s*등에\s*관한\s*사항", "수수료"),
    ("투자위험요소", r"^(?:[IVXⅠ-Ⅹ]+)\s*\.\s*투자\s*위험\s*요소", "투자위험"),
    ("인수인의 의견", r"^(?:[IVXⅠ-Ⅹ]+)\s*\.\s*인수인의\s*의견", "밸류"),
    ("자금의 사용목적", r"^(?:[IVXⅠ-Ⅹ]+)\s*\.\s*자금의\s*사용\s*목적", "자금사용"),
]
_NEXT = re.compile(r"^(?:[IVXⅠ-Ⅹ]+\s*\.|\d\s*\.\s*\S|제\s*\d\s*부)")


def sections(text: str) -> dict:
    lines = text.split("\n")
    starts = []
    for i, ln in enumerate(lines):
        for name, pat, _ in DIFF_SECTIONS:
            if re.match(pat, ln.strip()):
                starts.append((i, name))
    out = {}
    # 요약정보에 같은 제목이 먼저 나오므로 마지막(본문) 위치를 씁니다.
    last = {}
    for i, name in starts:
        last[name] = i
    for name, i in last.items():
        j = i + 1
        while j < len(lines) and not (_NEXT.match(lines[j].strip()) and j > i + 1 and len(lines[j]) < 80):
            j += 1
        out[name] = "\n".join(lines[i:j])
    # 유통물량, 보호예수와 의무보유확약은 위치가 일정하지 않아 문장 단위로 모읍니다.
    for name, pat in (("유통가능물량과 보호예수", r"유통\s*가능|보호\s*예수|매각\s*제한"), ("의무보유확약", r"의무\s*보유\s*확약")):
        got = [ln for ln in lines if re.search(pat, ln)]
        if got:
            out[name] = "\n".join(got)
    return out


def diff_versions(prev_text: str, cur_text: str) -> dict:
    a, b = sections(prev_text), sections(cur_text)
    items, tags = [], []
    tagmap = {n: t for n, _, t in DIFF_SECTIONS}
    tagmap.update({"유통가능물량과 보호예수": "유통물량 및 락업", "의무보유확약": "확약"})
    band_b = band_of(a.get("공모개요", "")) or band_of(prev_text[:200000])
    band_a = band_of(b.get("공모개요", "")) or band_of(cur_text[:200000])
    for name in list(dict.fromkeys(list(a) + list(b))):
        x, y = re.sub(r"\s+", " ", a.get(name, "")), re.sub(r"\s+", " ", b.get(name, ""))
        if x == y:
            continue
        sb, sa, dates = summarize(a.get(name, ""), b.get(name, ""))
        if not sb and not sa:
            continue
        tag = tagmap.get(name)
        if name == "공모개요" and band_b != band_a and band_a:
            tag = "확정가" if band_a[0] == band_a[1] and (not band_b or band_b[0] != band_b[1]) else "밴드"
        if not tag:
            tag = "일정" if dates else "기타"
        tags.append(tag)
        items.append({"section": name, "field": name, "label": name, "tag": tag, "reason": None,
                      "before": sb, "after": sa, "ordered": None})
    return {"method": "diff", "reason": doc_reason(cur_text), "items": items, "tags": [t for t in TAGS if t in tags],
            "band_before": band_b if band_b != band_a else None, "band_after": band_a if band_b != band_a else None}


def analyze(cur_text: str, prev_text: str | None = None) -> dict:
    """정정 문서 하나의 변경 내용. 표를 먼저 읽고, 표가 없거나 항목이 없으면 직전 버전과 비교합니다."""
    got = parse_table(cur_text)
    if got and got["items"]:
        return got
    if prev_text:
        d = diff_versions(prev_text, cur_text)
        if got and got.get("reason") and not d.get("reason"):
            d["reason"] = got["reason"]
        return d
    return got or {"method": "table", "reason": doc_reason(cur_text), "items": [], "tags": []}
