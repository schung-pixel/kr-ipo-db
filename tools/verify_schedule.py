"""진행 중 딜의 일정을 DART 원문(정정 후 기준)과 대조합니다.

사용: DART_API_KEY=... python3 tools/verify_schedule.py docs/data/deals.json
키는 환경변수로만 읽고 어디에도 저장하지 않습니다.
"""
from __future__ import annotations

import json
import os
import re
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from collector import doctext, pipeline, schedcheck  # noqa: E402
from collector.dart import DartClient  # noqa: E402


def _iso_from_raw(raw):
    ds = re.findall(r"(\d{4})\D+(\d{1,2})\D+(\d{1,2})", raw or "")
    return ["%04d-%02d-%02d" % tuple(map(int, d)) for d in ds]


def main(path: str) -> int:
    key = os.environ.get("DART_API_KEY", "").strip()
    if not key:
        sys.exit("환경변수 DART_API_KEY가 필요합니다.")
    client = DartClient(key)
    data = json.load(open(path, encoding="utf-8"))
    deals = [d for d in data["deals"] if schedcheck.in_scope(d) and d.get("status") in ("filed", "price_fixed")]
    bad = 0
    for d in deals:
        rcept = d.get("latest_rcept_no")
        try:
            sch = doctext.extract_schedule(pipeline.doc_text(client, rcept))
        except Exception as exc:  # noqa: BLE001
            print(f"[오류] {d['corp_name']} {rcept}: {exc}")
            continue
        sub = _iso_from_raw(d.get("subscription_raw"))
        pay = _iso_from_raw(d.get("payment_raw"))
        diffs = []
        if sch.get("demand_start") and (d.get("demand_start"), d.get("demand_end")) != (sch["demand_start"], sch.get("demand_end") or sch["demand_start"]):
            diffs.append(f"수요예측 앱 {d.get('demand_start')}~{d.get('demand_end')} / 원문 {sch['demand_start']}~{sch.get('demand_end')}")
        if sch.get("sub_start") and sub[:1] != [sch["sub_start"]]:
            diffs.append(f"청약 앱 {sub} / 원문 {sch['sub_start']}~{sch.get('sub_end')}")
        if sch.get("pay_dt") and pay[:1] != [sch["pay_dt"]]:
            diffs.append(f"납입 앱 {pay} / 원문 {sch['pay_dt']}")
        if diffs:
            bad += 1
            print(f"[불일치] {d['corp_name']} ({rcept}): " + "; ".join(diffs))
    print(f"점검 {len(deals)}건, 불일치 {bad}건")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else "docs/data/deals.json"))
