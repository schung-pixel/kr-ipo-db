"""공모구조 조건 플래그와 인수수수료 추출.

전문이 실린 최신 증권신고서(본문)와 발행조건확정 신고서(확정본, 정정 후 부분)에서 읽습니다.
입력은 표의 행을 줄 단위로 보존한 원문 텍스트(lockup.rows_text 형식)입니다. 확인되지 않은 값은 추정하지 않고
None으로 둡니다.
"""
from __future__ import annotations

import re

STRUCT_VERSION = 5   # 5: 행정주관수수료 / 추출 규칙이 바뀌면 올립니다(이전 버전 결과는 다시 읽음)

_N = r"([\d,]{2,})"


def _num(s):
    try:
        v = int(re.sub(r"[,\s원주]", "", str(s)))
        return v
    except (TypeError, ValueError):
        return None


def _f(s):
    try:
        return float(str(s).replace(",", "").strip())
    except (TypeError, ValueError):
        return None


def _cells(line: str) -> list[str]:
    cs = [c.strip() for c in line.split("|")]
    while cs and not cs[-1]:
        cs.pop()
    return cs


def _blank(v: str) -> bool:
    return re.fullmatch(r"\s*(?:-|－|―|해당\s*(?:사항\s*)?없음|없음|N/?A)?\s*", v or "") is not None


def _sentence(text: str, i: int, j: int, limit: int = 320) -> str:
    a = max(text.rfind(". ", 0, i), text.rfind("\n", 0, i), text.rfind("|", 0, i)) + 1
    b_cands = [x for x in (text.find(". ", j), text.find("\n", j), text.find(" |", j)) if x >= 0]
    b = min(b_cands) + 1 if b_cands else len(text)
    s = re.sub(r"\s+", " ", text[a:b]).strip(" |")
    return s if len(s) <= limit else s[: limit - 1] + "…"


# ---------------------------------------------------------------- 표 읽기 도우미
def _table_after(lines: list[str], head_pat: str, last: bool = False, rows: int = 12):
    """머리줄(head_pat)을 찾아 그 아래 행 목록을 돌려줍니다. last=True면 마지막(확정본의 정정 후) 표."""
    idx = [i for i, ln in enumerate(lines) if re.search(head_pat, re.sub(r"\s+", "", ln))]
    if not idx:
        return None, None
    i = idx[-1] if last else idx[0]
    return _cells(lines[i]), [_cells(x) for x in lines[i + 1: i + 1 + rows]]


def underwriting_table(text: str, last: bool = False):
    """공모개요의 인수인 표: [{name, role, shares, amount, consideration, method}]"""
    lines = text.split("\n")
    head, rows = _table_after(lines, r"인수\(?주?선?\)?인\|증권의종류\|인수수량\|인수금액\|인수대가", last=last, rows=40)
    if not head:
        return None
    hk = [re.sub(r"\s+", "", h) for h in head]
    try:
        ci = {k: hk.index(k) for k in ("인수수량", "인수금액", "인수대가")}
    except ValueError:
        return None
    off = len(hk) - 1 - hk.index("인수대가")
    out = []
    for cs in rows:
        if len(cs) < 5:
            break
        # 행은 머리줄보다 칸이 하나 많습니다(구분 | 인수인 | 증권 | …). 오른쪽 끝 기준으로 맞춥니다.
        n = len(cs)
        cons = _num(cs[n - 1 - off]) if n - 1 - off >= 0 else None
        amt = _num(cs[n - 2 - off]) if n - 2 - off >= 0 else None
        shs = _num(cs[n - 3 - off]) if n - 3 - off >= 0 else None
        if amt is None and cons is None:
            break
        role = cs[0] if n > len(hk) else None
        name = cs[1] if n > len(hk) else cs[0]
        out.append({"role": role, "name": name, "shares": shs, "amount": amt, "consideration": cons,
                    "method": cs[-1] if not _num(cs[-1]) else None})
    return out or None


# ---------------------------------------------------------------- 공모구조
def _putback(text: str) -> dict | None:
    lines = text.split("\n")
    for i, ln in enumerate(lines):
        if re.search(r"일반\s*청약자\s*환매\s*청구권\s*\|?\s*$", ln.strip()) and i + 2 < len(lines):
            head = re.sub(r"\s+", "", lines[i + 1])
            if "부여사유" in head:
                vals = _cells(lines[i + 2])
                if vals and all(_blank(v) for v in vals):
                    return {"granted": False, "reason": None}
                if vals:
                    r = _norm_reason(vals[0])
                    if r in (None, "") or not re.search(r"미실현|성장성|초과|기술", r):
                        ctx = " ".join(text[max(0, m.start() - 250): m.end() + 250]
                                       for m in re.finditer(r"환매\s*청구권", text))
                        r2 = _norm_reason(re.sub(r"코스닥시장상장|일반청약자", "", ctx)) if ctx else None
                        if r2 and re.search(r"미실현|성장성|초과|기술", r2):
                            r = r2
                    return {"granted": True, "reason": r, "shares": _num(vals[2]) if len(vals) > 2 else None}
    if re.search(r"환매\s*청구권[^.]{0,30}(?:부여(?:되지|하지)\s*않|미부여|해당\s*(?:사항이\s*)?없)", text):
        neg = True
    else:
        neg = False
    m = re.search(r"환매\s*청구권[^.]{0,80}?(?:부여(?:합니다|하였습니다|됩니다|되었습니다|할\s*예정))", text)
    if m and not re.search(r"않|미부여", m.group(0)):
        ctx = text[max(0, m.start() - 300): m.end() + 100]
        return {"granted": True, "reason": _norm_reason(ctx)}
    return {"granted": False, "reason": None} if neg else None


def _norm_reason(s: str) -> str | None:
    if not s:
        return None
    if re.search(r"이익\s*미실현", s):
        return "이익미실현"
    if re.search(r"성장성\s*(?:추천|특례)|상장주선인\s*추천", s):
        return "성장성 추천"
    if re.search(r"공모\s*가격[^.]{0,20}(?:고평가|상단\s*초과)|희망\s*공모\s*가액\s*상단을\s*초과", s):
        return "공모가 밴드 상단 초과"
    if re.search(r"제\s*10\s*조의\s*3[^.]{0,30}제\s*1\s*항\s*제\s*1\s*호", s):
        return "이익미실현"
    if re.search(r"제\s*10\s*조의\s*3[^.]{0,30}제\s*1\s*항\s*제\s*2\s*호", s):
        return "성장성 추천"
    s = re.sub(r"\s+", " ", s).strip()
    return s[:40] if len(s) < 40 else None


def _warrant(text: str, offered: int | None) -> dict | None:
    lines = text.split("\n")
    shares = None
    m = re.search(r"신주인수권\s*" + _N + r"\s*주(?:에\s*관한|를|의|\s*\()", text) or \
        re.search(r"(?:대표\s*주관\s*회사|주관\s*회사|인수인)[^.]{0,80}?신주인수권[^.]{0,80}?" + _N + r"\s*주", text)
    if m:
        shares = _num(m.group(1))
    tbl = None
    for i, ln in enumerate(lines):
        if re.match(r"^\s*신주인수권에\s*관한\s*사항\s*\|?\s*$", ln) and i + 2 < len(lines):
            vals = _cells(lines[i + 2])
            tbl = not all(_blank(v) for v in vals) if vals else None
            break
    neg = re.search(r"신주인수권[^.]{0,40}(?:부여(?:되지|하지)\s*않|미부여|해당\s*(?:사항이\s*)?없)", text) and not shares
    if shares or tbl:
        pct = None
        mp = re.search(r"신주인수권[^.]{0,120}?공모\s*주식\s*(?:수|총수)?의\s*([\d.]+)\s*%", text)
        if mp:
            pct = _f(mp.group(1))
        elif shares and offered:
            pct = round(shares / offered * 100, 2)
        return {"granted": True, "shares": shares, "ratio": pct}
    if tbl is False or neg:
        return {"granted": False, "shares": None, "ratio": None}
    return None


def _esop(text: str) -> float | None:
    for ln in text.split("\n"):
        cs = _cells(ln)
        if len(cs) >= 3 and re.sub(r"\s+", "", cs[0]) == "우리사주조합":
            for c in cs[1:4]:
                m = re.fullmatch(r"\s*([\d.]+)\s*%\s*", c)
                if m:
                    return _f(m.group(1))
            m = re.search(r"\(\s*([\d.]+)\s*%\s*\)", " ".join(cs[1:3]))
            if m:
                return _f(m.group(1))
    lines = text.split("\n")
    for i, ln in enumerate(lines):
        k = re.sub(r"\s+", "", ln)
        if re.match(r"^(?:공모대상|구분)\|주식수\|(?:배정)?비율", k):
            body = [re.sub(r"\s+", "", x).split("|")[0] for x in lines[i + 1: i + 8]]
            if "일반공모" in body or "합계" in body or "일반청약자" in body:
                if "우리사주조합" not in body:
                    return 0.0
                break
    m = re.search(r"우리사주조합\s*배정\s*(?:비율|분)[^\d%]{0,30}?(?:[\d,]+\s*주\s*)?\(?\s*([\d.]+)\s*%", text)
    if m:
        return _f(m.group(1))
    if re.search(r"우리사주조합[^.]{0,80}?(?:배정하지\s*않|배정\s*(?:물량|주식)이?\s*없|우선\s*배정을?\s*(?:진행|실시)하지\s*않|"
                 r"(?:금번|이번)\s*공모\s*(?:시|에서는|는|에는)\s*해당\s*사항이\s*없)", text):
        return 0.0
    return None


def _acq_rows(text: str, note_pat: str):
    """취득 내역 표에서 비고가 note_pat인 행의 (취득수량 합계, 취득금액 합계). 공동주관이면 주관사별로 행이 나뉘므로 더합니다."""
    sh = amt = 0
    hit = False
    for ln in text.split("\n"):
        cs = _cells(ln)
        cont = hit and len(cs) >= 4 and _num(cs[2]) and not re.match(r"\s*(?:합\s*계|총\s*계|계)\s*$", cs[0])   # 비고 칸이 병합된 다음 주관사 행
        if (len(cs) >= 4 and re.search(note_pat, cs[-1]) and _num(cs[2])) or cont:
            sh += _num(cs[2])
            amt += _num(cs[3]) or 0
            hit = True
        elif hit:
            break   # 첫 표의 연속된 행만(요약정보와 본문에 같은 표가 반복됨)
    return (sh, amt or None) if hit else None


def _mandatory(text: str, offered: int | None, price: int | None, last: bool = False) -> dict | None:
    """상장규정상 상장주선인 의무인수(취득). 주식수, 금액(가격 × 주식수, 원문 금액이 있으면 원문), 공모주식 대비 비율"""
    pats = [r"상장\s*주선인\s*(?:의\s*)?의무\s*(?:인수|취득)\s*(?:분|물량|주식\s*수|수량)?\s*(?:은|는|:)?\s*" + _N + r"\s*주",
            r"의무\s*인수\s*분\s*" + _N + r"\s*주",
            r"상장\s*주선인[^.]{0,60}?(?:사모의\s*방식으로\s*)?(?:인수|취득)하는\s*" + _N + r"\s*주"]
    shares = None
    got = _acq_rows(text, r"상장\s*주선인[^|]{0,20}의무\s*(?:인수|취득)")   # 취득자 | 증권의 종류 | 취득수량 | 취득금액 | 비고 표
    if got:
        shares = got[0]
    for p in ([] if shares else pats):
        ms = [m for m in re.finditer(p, text) if _num(m.group(1))]
        if ms:
            shares = _num((ms[-1] if last else ms[0]).group(1))
            break
    if not shares:
        if re.search(r"상장\s*주선인[^.]{0,40}의무\s*(?:인수|취득)[^.]{0,40}(?:해당\s*(?:사항이\s*)?없|적용되지\s*않|대상이\s*아니)", text):
            return {"shares": 0, "amt": 0, "ratio": 0.0}
        return None
    amt = None
    m = re.search(r"의무\s*(?:인수|취득)\s*(?:금액|분)[^\d]{0,30}?(?:금\s*)?([\d,]{6,})\s*원", text)
    cap = re.search(r"취득\s*금액이\s*(\d+)\s*억\s*원을?\s*초과", text)
    cap_won = int(cap.group(1)) * 100_000_000 if cap else None
    if cap_won and price:   # 확정가 기준 상한(예: 10억원) 적용
        shares = min(shares, cap_won // price)
    if price:
        amt = shares * price
    elif m:
        amt = _num(m.group(1))
        if amt and amt < shares * 100:   # 총액이 아니라 주당 가격을 읽은 경우
            amt *= shares
    return {"shares": shares, "amt": amt, "ratio": round(shares / offered * 100, 2) if offered else None, "cap": cap_won}


def _contingent(full: str, fixed: str | None, price: int | None = None) -> dict | None:
    """인수업무규정상 조건부취득(의무보유확약 우선배정 물량이 잠재 배정 물량의 40%에 미달하면 대표주관회사가
    공모주식 1%, 최대 30억원 취득). 신고서의 취득 예정 표는 발생 여부와 관계없이 실리므로 표만으로는 발생으로 보지
    않습니다. 확정본에 미달, 충족이 문장으로 적힌 경우에만 occurred를 정하고, 나머지는 내보낼 때 인수대가 역산으로 판단합니다."""
    planned = None
    for doc in (fixed, full):
        if not doc:
            continue
        got = _acq_rows(doc, r"의무\s*배정\s*수량\s*미달|의무\s*보유\s*확약[^|]{0,40}미달")
        if got:
            planned = {"shares": got[0], "amt": got[1]}
        if planned:
            break
    rule = planned is not None or re.search(r"잠재\s*배정\s*물량의\s*40\s*%|확약[^.]{0,60}40\s*%[^.]{0,40}미달", full or "")
    if not rule:
        return None
    occ = None
    src = (fixed or "").split("정정 후", 1)[-1] if fixed else ""
    if re.search(r"40\s*%[^.]{0,40}미달(?:하여|함에\s*따라|하였으므로|하였기에|하였습니다)", src):
        occ = True
    elif re.search(r"40\s*%\s*(?:이상|를\s*초과)[^.]{0,80}(?:충족|배정하였|배정되었)|추가\s*(?:로\s*)?취득(?:하여야\s*)?(?:하는|할)\s*(?:의무\s*)?(?:물량|주식|수량)이\s*없", src):
        occ = False
    out = {"occurred": occ, "shares": (planned or {}).get("shares"), "amt": (planned or {}).get("amt")}
    return out


def _joint_lockup(text: str) -> bool | None:
    if re.search(r"공동\s*목적\s*보유\s*확약", text):
        neg = re.search(r"공동\s*목적\s*보유\s*확약[^.]{0,30}(?:체결하지\s*않|해당\s*(?:사항이\s*)?없|체결한\s*사실이\s*없|체결된\s*바\s*없)", text)
        pos = [m for m in re.finditer(r"공동\s*목적\s*보유\s*확약", text)
               if not re.match(r"[^.]{0,30}(?:체결하지\s*않|해당\s*(?:사항이\s*)?없|체결한\s*사실이\s*없|체결된\s*바\s*없)", text[m.end(): m.end() + 40])]
        return bool(pos) if not neg else bool(re.search(r"공동\s*목적\s*보유\s*확약을?\s*체결(?:하였|했|함)", text))
    return None


_HOLDER_PAT = [
    r"최대\s*주주(?:인|는|은)\s*(?:「)?([^\s,(「」]{2,40}(?:\s*\([^)]{0,30}\))?)",
    r"최대\s*주주\s*(?:명|:)\s*([^\s,|]{2,40})",
]


def _holder_pct(text: str) -> dict:
    out = {"before": None, "after": None}
    pats = [
        r"최대\s*주주\s*등[^%]{0,60}?(?:지분율|발행\s*주식\s*수의)[^%\d]{0,20}?(\d{1,2}\.\d+)\s*%[^\n|]{0,300}?"
        r"최대\s*주주\s*등의?\s*(?:합산\s*)?(?:지분율|지분)\s*(?:은|는|이)?\s*(?:약\s*)?(\d{1,2}\.\d+)\s*%",
        r"최대\s*주주\s*등?\s*(?:의\s*)?(?:지분율|지분|보유\s*지분율)\s*(?:은|는|이)?\s*(?:약\s*)?(\d{1,2}(?:\.\d+)?)\s*%[^%]{0,220}?"
        r"(?:이후|공모\s*후|상장\s*후|상장\s*시)[^%]{0,60}?(?:지분율|지분)\s*(?:은|는|이)?\s*(?:약\s*)?(\d{1,2}(?:\.\d+)?)\s*%",
        r"특수\s*관계인[^%|\n]{0,80}?지분율\s*(\d{1,2}\.\d+)\s*%[^\n|]{0,300}?최대\s*주주\s*등의?\s*지분율은\s*(\d{1,2}\.\d+)\s*%",
        r"공모\s*전\s*(?:약\s*)?(\d{1,2}(?:\.\d+)?)\s*%\s*에서\s*공모\s*후\s*(?:약\s*)?(\d{1,2}(?:\.\d+)?)\s*%",
        r"최대\s*주주\s*등?\s*(?:의\s*)?지분율[^%]{0,40}?공모\s*전\s*(\d{1,2}(?:\.\d+)?)\s*%[^%]{0,40}?공모\s*후\s*(\d{1,2}(?:\.\d+)?)\s*%",
    ]
    for p in pats:
        m = re.search(p, text)
        if m:
            a, b = _f(m.group(1)), _f(m.group(2))
            if a is not None and b is not None and 0 < a <= 100 and 0 < b <= 100 and b <= a + 0.01:
                out["before"], out["after"] = a, b
                return out
    m = re.search(r"최대\s*주주\s*등?\s*(?:의\s*)?(?:지분율|지분)[^%|\n]{0,60}?(?:공모\s*후|상장\s*후|이후)[^%|\n]{0,30}?(\d{1,2}(?:\.\d+)?)\s*%|"
                  r"최대\s*주주\s*등?\s*(?:의\s*)?지분율은\s*(\d{1,2}(?:\.\d+)?)\s*%\s*로\s*변경될\s*예정", text)
    if m:
        out["after"] = _f(m.group(1) or m.group(2))
    return out


def holder_name(text: str) -> str | None:
    for p in _HOLDER_PAT:
      for m in re.finditer(p, text[:800000]):
            n = m.group(1).strip(" .,'\"」")
            n = re.sub(r"(?:이며|으로|로서|이고|의|와|과|가|를|을|는|은|이|로)$", "", n)
            if 2 <= len(n) <= 40 and re.search(r"[가-힣A-Za-z]", n) and not re.search(r"지분|변경|등의|및|현재|대표|%|\d{2,}|당사|동사|특수", n):
                return n
    return None


_PEF = re.compile(r"사모\s*투자|투자\s*합자\s*회사|사모\s*펀드|PEF|Private\s*Equity|프라이빗\s*에쿼티|파트너스\s*유한|(?<![A-Za-z])PE(?![A-Za-z])|"
                  r"L\.?P\.?$|엘피$|유한책임회사\s*\(PE")
_FI = re.compile(r"투자\s*조합|창업\s*투자|벤처\s*(?:투자|캐피탈)|신기술\s*사업|캐피탈|자산\s*운용|투자\s*신탁|증권(?!\s*거래)|은행|보험|"
                 r"인베스트먼트|Investment|Ventures?|Capital|펀드")
_CORP = re.compile(r"주식\s*회사|㈜|\(\s*주\s*\)|유한\s*회사|Co\.|Corp|Inc|Ltd|LLC|홀딩스|지주")


def holder_type(name: str | None) -> str | None:
    if not name:
        return None
    if _PEF.search(name):
        return "PEF"
    if _FI.search(name):
        return "FI"
    if re.fullmatch(r"[가-힣]{2,4}", name) and not re.search(r"회사|그룹|산업|전자|제약|바이오|홀딩", name):
        return "개인"
    if _CORP.search(name):
        return "법인"
    return None


def extract_structure(full: str, fixed: str | None = None, offered: int | None = None, price: int | None = None,
                      market: str | None = None) -> dict:
    """full: 전문이 실린 최신 신고서, fixed: 발행조건확정 신고서(있으면)."""
    src = full or ""
    fx = fixed or ""
    # 확정본의 정정 후 값을 먼저 보고, 없으면 본문
    esop = _esop(fx.split("정정 후", 1)[-1]) if fx else None
    if esop is None:
        esop = _esop(src)
    mand = _mandatory(src, offered, price) or (_mandatory(fx, offered, price) if fx else None)
    if mand is None and market == "KOSPI":
        mand = {"shares": 0, "amt": 0, "ratio": 0.0, "na": True}   # 유가증권시장은 상장주선인 의무인수 제도가 없음
    hp = _holder_pct(src)
    name = holder_name(src)
    return {
        "putback": _putback(src),
        "warrant": _warrant(src, offered),
        "esop_ratio": esop,
        "mandatory_acq": mand,
        "contingent_acq": _contingent(src, fixed, price),
        "joint_lockup": _joint_lockup(src),
        "major_holder": {"before": hp["before"], "after": hp["after"], "name": name, "type": holder_type(name)},
        "konex": bool(re.search(r"(?:당사|동사|회사)[^.]{0,40}코넥스\s*시장에\s*(?:주권을\s*)?상장(?:되어|하여|한|된)|"
                                r"코넥스\s*시장\s*상장\s*(?:법인|기업)인\s*(?:당사|동사)|코넥스\s*시장\s*(?:에서|으로부터)\s*(?:코스닥|유가증권)\s*시장(?:으로|에)\s*이전|"
                                r"이전\s*상장\s*(?:을\s*위한\s*)?공모", src[:600000])) if src else None,
    }


# ---------------------------------------------------------------- 인수수수료
FEE_RATE_MAX = 15.0


def extract_fee(full: str, fixed: str | None = None) -> dict:
    src = full or ""
    base = None
    for ln in src.split("\n"):
        cs = _cells(ln)
        if len(cs) >= 4 and re.sub(r"\s+", "", cs[0]) in ("인수수수료", "기본수수료", "인수수수료(기본)", "기본인수수수료"):
            cell = " ".join(cs[2:6])
            m = re.search(r"기본\s*(?:인수\s*)?수수료\s*(?:율\s*)?([\d.]+)\s*%", cell) or \
                re.search(r"(?:총\s*)?공모\s*(?:총?\s*금액|총액)의\s*([\d.]+)\s*%를?\s*[^.]{0,40}기본", cell) or re.search(r"([\d.]+)\s*%", cell)
            if m:
                # 15%를 넘으면 수수료율이 아니라 공동주관사별 인수비율("인수수수료 … × 70%")이므로 표 대신 본문 문장에서 읽습니다.
                v = _f(m.group(1))
                base = v if v is not None and v <= FEE_RATE_MAX else None
                break
    if base is None:
        m = re.search(r"(?:인수\s*수수료|인수\s*대가|기본\s*수수료)[^.%]{0,160}?(?:공모\s*(?:총?\s*금액|총액)|인수\s*금액|조달\s*금액|발행\s*금액)[^.%]{0,60}?의\s*([\d.]+)\s*%", src)
        if m:
            base = _f(m.group(1))
    inc_text = inc_rate = inc_cond = None
    for doc in ([fixed.split("정정 후", 1)[-1]] if fixed else []) + [src]:
        m = None
        for m0 in re.finditer(r"성과\s*수수료|추가\s*(?:적인\s*)?수수료|인센티브\s*수수료|성공\s*보수", doc):
            t0 = _sentence(doc, m0.start(), m0.end())
            if len(t0) >= 30 and re.search(r"(?:지급|가산|산정|포함)", t0):
                m, inc_text = m0, t0
                break
        if not m:
            continue
        mr = re.search(r"(?:금액|금|총액|대가)의?\s*([\d.]+)\s*%\s*(?:이내|이하|범위|에\s*해당|를|의|까지)", inc_text) or \
            re.search(r"(?:성과|추가|인센티브)\s*수수료[^.]{0,80}?([\d.]+)\s*%", inc_text)
        if mr and 0 < (_f(mr.group(1)) or 0) < 10:
            inc_rate = _f(mr.group(1))
        if re.search(r"지급하지\s*않|해당\s*(?:사항이\s*)?없|미지급", inc_text):
            inc_cond, inc_rate = "미지급", 0.0
        elif re.search(r"지급합니다|지급하였|가산하여|지급하기로\s*(?:한|하였)|지급\s*예정입니다|포함되어\s*있|포함하여\s*산정", inc_text):
            inc_cond = "지급"
        elif re.search(r"지급할\s*수\s*있|범위\s*내|이내에서|이하의\s*범위", inc_text):
            inc_cond = "재량"
        break
    # 기본 인수수수료와 따로 대표주관회사에만 주는 행정(업무)주관수수료: "공모금액의 0.8%에 해당하는 금액"
    admin = None
    for doc in (fixed, src):
        m = re.search(r"행정\s*(?:업무\s*)?주관\s*(?:업무\s*)?수수료(?:로서|로|는|은)\s*[^%\n]{0,40}?(?:금액|총액)의\s*([\d.]+)\s*%", doc or "") or \
            re.search(r"(?:금액|총액)의\s*([\d.]+)\s*%에\s*해당하는\s*(?:금액을\s*)?행정\s*(?:업무\s*)?주관\s*수수료", doc or "")
        if m and 0 < (_f(m.group(1)) or 0) <= FEE_RATE_MAX:
            admin = _f(m.group(1))
            break
    total = uw_amt = by = None
    if fixed:
        rows = underwriting_table(fixed, last=True)
        if rows and all(r["consideration"] is not None for r in rows):
            total = sum(r["consideration"] for r in rows)
            uw_amt = sum(r["amount"] or 0 for r in rows) or None
            by = [[r["name"], r["consideration"]] for r in rows]   # 인수인별 확정 인수대가(합계는 total)
    rows0 = underwriting_table(src, last=True)
    base_total = sum(r["consideration"] or 0 for r in rows0) if rows0 else None
    return {"base_rate": base, "admin_rate": admin, "incentive_text": inc_text, "incentive_rate": inc_rate, "incentive_cond": inc_cond,
            "total_consideration": total, "by": by, "uw_amount": uw_amt, "base_consideration": base_total or None}


def effective_rate(fee: dict, offer_total: int | None, mand_amt: int | None, cont_amt: int | None) -> float | None:
    """확정본 총 인수대가 ÷ (확정 공모총액 + 상장규정 의무취득금액 + 인수업무규정 조건부취득금액), %"""
    tot = fee.get("total_consideration")
    if not tot or not offer_total:
        return None
    den = offer_total + (mand_amt or 0) + (cont_amt or 0)
    return round(tot / den * 100, 3) if den else None
