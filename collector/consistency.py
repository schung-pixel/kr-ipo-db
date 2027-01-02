"""딜 데이터 정합성 점검: 진행 중인 딜과 상장을 마친 딜 전체를 매 수집 뒤 다시 확인합니다.

항목끼리 계산이 맞는지, 다른 출처와 같은지를 봅니다. 원문을 확인해 문제가 없거나 고칠 수 없는 건은
data/quality_ack.json에 "deal_id|코드": "사유"로 적어 두면 다시 알리지 않습니다.
"""
from __future__ import annotations

import json
import re
from datetime import date
from pathlib import Path

from . import schedcheck

ACK_PATH = "data/quality_ack.json"


def _f(v):
    return v if isinstance(v, (int, float)) else None


def check_deal(d: dict, today: date, kind_listed: str | None = None) -> list:
    """딜 한 건의 [(코드, 설명)]. 스팩과 IPO가 아닌 딜은 부르는 쪽에서 뺍니다."""
    out = []
    if d.get("status") != "withdrawn":
        out += [(c, schedcheck.MESSAGES[c]) for c in schedcheck.check(d)]
    fp, lst = d.get("final_price"), d.get("listing_dt")

    if d.get("status") == "completed" and not lst:
        pay = re.search(r"(\d{4})\D+(\d{1,2})\D+(\d{1,2})", d.get("payment_raw") or "")
        ref = date(*map(int, pay.groups())) if pay else date.fromisoformat(d["latest_filing_dt"])
        if (today - ref).days > 30:
            out.append(("no_listing", "납입 30일이 지났는데 상장일이 없음"))
    if lst and kind_listed and kind_listed != lst:
        out.append(("listing_kind", f"상장일이 KIND 상장법인 목록과 다름(앱 {lst}, KIND {kind_listed})"))

    sh, amt = d.get("shares_offered"), d.get("offer_amount")
    if d.get("status") == "completed" and fp and sh and amt and abs(fp * sh - amt) > amt * 0.01:
        out.append(("amount", f"확정가 × 주식수가 공모금액과 다름({fp * sh:,} / {amt:,})"))

    v, lo, hi = d.get("val") or {}, d.get("offer_price_low"), d.get("offer_price_high")
    if v.get("value") and hi and v.get("disc_low") is not None and abs(v["value"] * (1 - v["disc_low"] / 100) - hi) > hi * 0.05:
        out.append(("valuation", f"평가가액 {v['value']:,}원과 할인율 {v['disc_low']}%가 밴드 상단 {hi:,}원과 맞지 않음"))

    fee = d.get("fee") or {}
    eff, base = _f(fee.get("effective_rate")), _f(fee.get("base_rate"))
    if eff is not None and base is not None:
        inc = fee.get("incentive_rate")
        top = base + (fee.get("admin_rate") or 0) + (inc if inc is not None else 1.5)   # 성과 요율을 못 읽었으면 1.5%p까지 허용
        if eff < base - 0.1 or eff > top + 0.1:
            out.append(("fee_rate", f"실효 수수료율 {eff}%가 기본 {base}%와 부가 수수료로 설명되지 않음"))

    s = d.get("structure") or {}
    for k, nm in (("mandatory_acq", "의무취득"), ("contingent_acq", "조건부취득")):
        a = s.get(k) or {}
        ref = fp or lo
        if a.get("shares") and a.get("amt") and (a["amt"] / a["shares"] < 100 or (ref and not 0.4 < a["amt"] / a["shares"] / ref < 2.5)):
            out.append((k, f"{nm} 금액 {a['amt']:,}원이 주식수 {a['shares']:,}주와 맞지 않음"))

    if fp and lst and lst >= "2023-06-26":   # 상장일 가격제한폭 공모가의 60~400%
        for k, nm in (("d1_open", "시초가"), ("d1_close", "종가")):
            if d.get(k) and not fp * 0.595 <= d[k] <= fp * 4.01:
                out.append((k, f"상장일 {nm} {d[k]:,}원이 공모가 {fp:,}원의 60~400% 밖"))
    return out


def run(conn, deals: list, today: date, ack_path: str | None = None) -> dict:
    """{"new": [새 이상], "acked": 확인을 마친 건수, "stale_ack": [더는 해당 없는 확인 기록]}"""
    p = Path(ack_path or ACK_PATH)
    ack = json.loads(p.read_text(encoding="utf-8")).get("items", {}) if p.exists() else {}
    kc = {}
    for r in conn.execute("SELECT stock_code, listed_dt FROM kind_corp WHERE stock_code IS NOT NULL AND listed_dt IS NOT NULL"):
        kc[str(r["stock_code"]).strip().zfill(6)] = r["listed_dt"]
    new, seen = [], set()
    for d in deals:
        if d.get("is_ipo_candidate") != 1 or d.get("is_spac"):
            continue
        kd = kc.get((d.get("stock_code") or "").strip())
        if kd and kd < (d.get("first_filing_dt") or ""):
            kd = None   # 코넥스 등 이전 시장의 상장일
        for code, msg in check_deal(d, today, kd):
            key = f"{d['deal_id']}|{code}"
            seen.add(key)
            if key not in ack:
                new.append({"key": key, "name": d.get("corp_name"), "msg": msg})
    return {"new": new, "acked": len(seen & set(ack)), "stale_ack": sorted(set(ack) - seen)}
