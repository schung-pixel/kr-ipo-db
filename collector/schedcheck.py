"""공모 일정 일관성 검사.

수집한 수요예측, 청약, 납입 일정이 서로 맞는지 확인해 이상 징후를 코드로 돌려줍니다.
원문 서식이 다양하고 정정신고서에 정정 전, 정정 후 값이 섞여 있어 파서가 틀릴 수 있으므로,
값이 틀려도 눈에 띄게 하는 마지막 안전장치입니다. (수요예측 11/3, 청약 12/9처럼 간격이 비정상이면 바로 잡힙니다.)
"""
import json
import re
import sys
from datetime import date

MESSAGES = {
    "demand_range": "수요예측 시작일이 종료일보다 늦음",
    "no_demand": "청약 일정은 있으나 수요예측 일정이 없음",
    "seq_demand_sub": "청약 시작이 수요예측 종료보다 빠르거나 같음",
    "gap_demand_sub": "수요예측 종료와 청약 시작의 간격이 14일 초과",
    "sub_range": "청약 기간이 비정상(종료가 시작보다 빠르거나 4일 초과)",
    "seq_sub_pay": "납입일이 청약 종료보다 빠름",
    "gap_sub_pay": "청약 종료와 납입일의 간격이 10일 초과",
}


def _dates(raw):
    out = []
    for m in re.finditer(r"(\d{4})\D{1,3}(\d{1,2})\D{1,3}(\d{1,2})", raw or ""):
        try:
            out.append(date(int(m.group(1)), int(m.group(2)), int(m.group(3))))
        except ValueError:
            pass
    return out


def _iso(v):
    try:
        return date.fromisoformat(v) if v else None
    except ValueError:
        return None


def check(d: dict) -> list:
    """딜 한 건의 이상 코드 목록. 정상이면 빈 목록."""
    flags = []
    ds, de = _iso(d.get("demand_start")), _iso(d.get("demand_end"))
    subs = _dates(d.get("subscription_raw"))
    pays = _dates(d.get("payment_raw"))
    s0 = subs[0] if subs else None
    s1 = subs[-1] if subs else None
    p0 = pays[0] if pays else None
    if ds and de and ds > de:
        flags.append("demand_range")
    if s0 and not de:
        flags.append("no_demand")
    if s0 and de:
        if s0 <= de:
            flags.append("seq_demand_sub")
        elif (s0 - de).days > 14:
            flags.append("gap_demand_sub")
    if s0 and s1 and (s1 < s0 or (s1 - s0).days > 3):
        flags.append("sub_range")
    if s1 and p0:
        if p0 < s1:
            flags.append("seq_sub_pay")
        elif (p0 - s1).days > 10:
            flags.append("gap_sub_pay")
    return flags


def in_scope(d: dict) -> bool:
    """검사 대상: 2024년 이후 최초 신고 딜(그 이전 서식은 대상 아님)."""
    return (d.get("first_filing_dt") or "") >= "2024-01-01" and bool(d.get("is_ipo_candidate", 1))


def annotate(deals: list) -> int:
    """deals[].sched_flags를 채웁니다(이상 있는 딜만). 이상 건수를 돌려줍니다."""
    n = 0
    for d in deals:
        d.pop("sched_flags", None)
        if not in_scope(d):
            continue
        f = check(d)
        if f:
            d["sched_flags"] = f
            n += 1
    return n


def report(deals: list, only_open: bool = True) -> list:
    rows = []
    for d in deals:
        f = d.get("sched_flags") or []
        if not f or (only_open and d.get("status") not in ("filed", "price_fixed")):
            continue
        rows.append((d.get("corp_name"), d.get("status"), d.get("demand_start"), d.get("demand_end"),
                     d.get("subscription_raw"), d.get("payment_raw"), [MESSAGES[x] for x in f]))
    return rows


def main(argv):
    path = argv[1] if len(argv) > 1 else "docs/data/deals.json"
    deals = json.load(open(path, encoding="utf-8"))["deals"]
    annotate(deals)
    rows = report(deals)
    lines = [f"일정 이상 징후(진행 중 딜): {len(rows)}건"]
    for r in rows:
        lines.append(f"- {r[0]} [{r[1]}] 수요예측 {r[2]}~{r[3]}, 청약 {r[4]}, 납입 {r[5]}: {', '.join(r[6])}")
    text = "\n".join(lines)
    print(text)
    import os
    summ = os.environ.get("GITHUB_STEP_SUMMARY")
    if summ:
        with open(summ, "a", encoding="utf-8") as fh:
            fh.write("### 공모 일정 일관성 검사\n" + text + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
