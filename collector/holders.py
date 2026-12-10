"""공모 후 지분율 표(주주명 포함)를 증권신고서·투자설명서 원문에서 읽습니다.

표 양식 예: 구분 | 성명 | 주식의 종류 | 소유주식수 | 공모전 지분율 | 공모후 지분율
  최대주주등 | 윤승용 | 보통주 | 7,122,680 | 36.65 | 32.88 |
  윤태관 | 보통주 | 22,880 | 0.12 | 0.11 |          ← 구분 칸이 위 행과 병합돼 빠진 행
  소 계 (7인) | - | 7,204,320 | 37.07 | 33.26 |      ← 소계(인원 수 포함)
  합계 (64인) | - | 19,435,834 | 100.00 | 89.73 |

읽은 값끼리 맞춰 본 뒤(구분별 주식수 합 = 소계, 소계 합 = 합계) 맞지 않으면 표 전체를 버립니다.
확인되지 않은 값을 채워 넣지 않습니다. 개인 주주명은 원문 그대로 보존합니다.
"""
from __future__ import annotations

import re

from .lockup import _FLOW, _IS_PCT, _LOCKW, _STOP, _cells, _n

OWNERS_VERSION = 1

_NAME_HEAD = re.compile(r"성\s*명|주\s*주\s*명")
_SHARES_HEAD = re.compile(r"소\s*유\s*주\s*식\s*수|보\s*유\s*주\s*식\s*수")
_PRE_HEAD = re.compile(r"공\s*모\s*전")
_POST_HEAD = re.compile(r"공\s*모\s*후")
_CLS_HEAD = re.compile(r"주식\s*의?\s*종류")
_REL_HEAD = re.compile(r"관\s*계")
_CLS = re.compile(r"보통주|우선주|전환\s*우선주|상환\s*전환\s*우선주|종류\s*주식|기타\s*주식|-")
_SUB = re.compile(r"^소\s*계")
_TOTAL = re.compile(r"^(?:합\s*계|총\s*계)")
_COUNT = re.compile(r"\(\s*(\d[\d,]*)\s*(?:인|명|개사|개)\s*\)")
_EXTRA = re.compile(r"외\s*(\d[\d,]*)\s*(?:인|명|개사|개)")


def _num(c: str) -> int | None:
    """주식수 칸: 숫자 또는 '-'(없음=0). 그 밖은 None."""
    c = (c or "").strip()
    if c in ("-", ""):
        return 0
    return _n(c)


def _pct(c: str) -> float | None:
    """지분율 칸: 숫자(%) 또는 '-'(없음 = None 이 아니라 0.0). 그 밖은 형식 오류로 'bad'를 돌려줍니다."""
    c = (c or "").strip().rstrip("%").strip()
    if c in ("-", ""):
        return 0.0
    try:
        return float(c.replace(",", ""))
    except ValueError:
        return float("nan")


def _parse_row(cs: list[str], has_cls: bool, has_rel: bool):
    """오른쪽 세 칸(소유주식수, 공모전, 공모후)을 먼저 읽고 왼쪽 칸에서 구분·성명을 가려냅니다."""
    if len(cs) < 4:
        return None
    shares, pre, post = _num(cs[-3]), _pct(cs[-2]), _pct(cs[-1])
    if shares is None or pre != pre or post != post:        # nan 검사
        return None
    left = cs[:-3]
    cls = None
    if has_cls and left and _CLS.fullmatch(left[-1]):
        cls, left = left[-1], left[:-1]
    rel = None
    if has_rel and len(left) >= 2:
        rel, left = left[-1], left[:-1]
    if not left or len(left) > 2:
        return None
    return {"left": left, "cls": None if cls in (None, "-") else cls, "rel": rel,
            "shares": shares, "pre": pre, "post": post}


def _find_head(lines: list[str]) -> list[tuple[int, bool, bool]]:
    heads = []
    for i, l in enumerate(lines):
        if l.count("|") < 4:
            continue
        hb = " ".join(lines[i:i + 3])
        if not (_NAME_HEAD.search(l) and _SHARES_HEAD.search(hb) and _PRE_HEAD.search(hb) and _POST_HEAD.search(hb)):
            continue
        if _LOCKW.search(hb) and _FLOW.search(hb):          # 유통제한·유통가능 표는 따로 읽습니다
            continue
        heads.append((i, bool(_CLS_HEAD.search(hb)), bool(_REL_HEAD.search(l))))
    return heads


def _read_table(lines: list[str], h: int, has_cls: bool, has_rel: bool):
    parsed, group, started = [], "", False
    for l in lines[h + 1: h + 400]:
        if "|" not in l or _STOP.match(l.strip()):
            if started:
                break
            continue
        cs = _cells(l)
        r = _parse_row(cs, has_cls, has_rel)
        if r is None:
            if started:
                break
            continue                                        # 머리행 둘째 줄 등
        started = True
        left = r["left"]
        label = left[-1]
        is_total = bool(_TOTAL.match(label)) or (len(left) == 2 and bool(_TOTAL.match(left[0])))
        is_sub = bool(_SUB.match(label))
        cm = _COUNT.search(label if (is_sub or is_total) else "")
        if is_total:
            parsed.append(("total", dict(r, n=int(cm.group(1).replace(",", "")) if cm else None, group="", name=label)))
            break
        if len(left) == 2:
            group = left[0]
        if is_sub:
            parsed.append(("sub", dict(r, n=int(cm.group(1).replace(",", "")) if cm else None, group=group, name=label)))
            continue
        em = _EXTRA.search(label)
        parsed.append(("row", dict(r, n=1 + int(em.group(1).replace(",", "")) if em else 1, group=group, name=label)))
    return parsed


def _validate(parsed) -> dict | None:
    rows = [p for k, p in parsed if k == "row"]
    subs = [p for k, p in parsed if k == "sub"]
    tot = next((p for k, p in parsed if k == "total"), None)
    if not rows or not tot or len(rows) < 2:
        return None
    # 0) 전체 주주표인지 확인: 합계의 공모 전 지분율이 약 100%여야 하고(최대주주 등만 담은 표 제외),
    #    지분율은 100%를 넘을 수 없으며, 성명 칸이 숫자뿐이면(다른 표를 잘못 읽은 것) 버립니다
    if not (99.0 <= (tot["pre"] or 0) <= 101.0):
        return None
    for r in rows + subs + [tot]:
        if (r["pre"] or 0) > 100.5 or (r["post"] or 0) > 100.5:
            return None
    for r in rows:
        if not re.search(r"[^\d\s,.%\-()]", r["name"] or ""):
            return None
    # 1) 소계가 있으면 구분별 행의 합과 같아야 합니다
    by_group: dict[str, int] = {}
    for r in rows:
        by_group[r["group"]] = by_group.get(r["group"], 0) + r["shares"]
    if subs:
        for s in subs:
            if by_group.get(s["group"]) != s["shares"]:
                return None
        # 2) 소계의 합 + 소계가 없는 구분의 행 합 = 합계
        sub_groups = {s["group"] for s in subs}
        rest = sum(v for g, v in by_group.items() if g not in sub_groups)
        if sum(s["shares"] for s in subs) + rest != tot["shares"]:
            return None
    else:
        if sum(r["shares"] for r in rows) != tot["shares"]:
            return None
    # 인원 수는 참고 검증(공시 표기 '외 N인' 해석 차이가 있을 수 있어 불일치해도 버리지 않고 표시만 함)
    n_ok = True
    for s in subs:
        if s["n"] is not None and sum(r["n"] for r in rows if r["group"] == s["group"]) != s["n"]:
            n_ok = False
    if tot["n"] is not None and sum(r["n"] for r in rows) != tot["n"]:
        n_ok = False
    return {"n_ok": n_ok}


def extract_ownership(text: str) -> dict | None:
    """공모 후 지분율 표를 {rows, subs, total, n_ok}로 돌려줍니다. 읽지 못했거나 검산이 맞지 않으면 None."""
    lines = text.split("\n")
    best = None
    for h, has_cls, has_rel in _find_head(lines):
        parsed = _read_table(lines, h, has_cls, has_rel)
        chk = _validate(parsed)
        if chk is None:
            continue
        rows = [p for k, p in parsed if k == "row"]
        if best is None or len(rows) >= len(best["rows"]):
            subs = [p for k, p in parsed if k == "sub"]
            tot = next(p for k, p in parsed if k == "total")

            def _o(p, keys):
                return {k: p[k] for k in keys}
            best = {
                "rows": [dict(_o(r, ("group", "name", "shares", "pre", "post")), cls=r["cls"], n=r["n"],
                              **({"rel": r["rel"]} if r["rel"] else {})) for r in rows],
                "subs": [_o(s, ("group", "n", "shares", "pre", "post")) for s in subs],
                "total": _o(tot, ("n", "shares", "pre", "post")),
                "n_ok": chk["n_ok"],
            }
    return best
