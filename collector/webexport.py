"""PWA가 읽는 deals.json 생성.

DB를 직접 노출하지 않고 화면에 필요한 값만 내보냅니다. 내용이 같으면 파일을 다시 쓰지 않아
매일 실행해도 git 변경이 생기지 않습니다(생성 시각은 내용 비교에서 제외).
"""
from __future__ import annotations

import json
import re
from pathlib import Path

from . import store

SCHEMA_VERSION = 2   # 2: structure, fee, filings[].changes 추가(추가만, 기존 필드 유지)

DEAL_FIELDS = (
    "deal_id", "corp_code", "first_rcept_no", "first_filing_dt", "latest_rcept_no",
    "latest_filing_dt", "amendment_count", "status", "is_ipo_candidate", "ipo_basis",
    "listing_type", "market", "offer_price_low", "offer_price_high", "filed_price",
    "estk_rcept_no", "estk_before_fixing", "fixed_rcept_no", "doc_signal", "final_price", "shares_offered",
    "secondary_shares", "offer_amount", "lead_underwriters", "co_underwriters",
    "subscription_raw", "payment_raw", "listing_dt", "demand_start", "demand_end", "result_rcept_no", "inst_demand_ratio",
    "inst_demand_count", "retail_ratio", "retail_count", "tech_track", "tech_grades", "tech_agencies", "alt_route", "tech_mode",
    "sched_note",
)

_KIND_MARKET = {"코스닥": "KOSDAQ", "유가증권": "KOSPI", "코넥스": "KONEX"}


def board(market: str | None, tech_track: str | None) -> str | None:
    """앱 표시용 상장 구분: KOSPI / KOSDAQ / KOSDAQ_TECH."""
    if market == "KOSPI":
        return "KOSPI"
    if market == "KOSDAQ":
        return "KOSDAQ_TECH" if tech_track else "KOSDAQ"
    return None


def _rows(conn, sql, args=()):
    return [dict(r) for r in conn.execute(sql, args)]


# 증권사 영문 사명을 한글 음차로 적은 공시가 있어 앱에는 공식 표기로 보여 줍니다(사명 변경·합병은 바꾸지 않음).
UW_DISPLAY = {
    "케이비증권": "KB증권", "케이비투자증권": "KB투자증권", "엔에이치투자증권": "NH투자증권",
    "아이비케이투자증권": "IBK투자증권", "엘에스증권": "LS증권", "아이엠증권": "iM증권",
    "디비금융투자": "DB금융투자", "디비증권": "DB증권", "에스케이증권": "SK증권", "비엔케이투자증권": "BNK투자증권",
    "엘아이지투자증권": "LIG투자증권",
    # 외국계: 공시상 법인 명칭(서울지점·영업소 등) 대신 업계 통칭
    "유비에스증권리미티드(영업소)": "UBS", "유비에스증권": "UBS",
    "제이피모간증권회사 서울지점": "JP모건", "제이피모간증권": "JP모건",
    "골드만삭스증권회사 서울지점": "골드만삭스", "골드만삭스증권": "골드만삭스",
    "모간스탠리인터내셔날증권회사 서울지점": "모건스탠리", "모간스탠리증권": "모건스탠리",
    "크레디트스위스증권 서울지점": "CS", "크레디트스위스퍼스트보스톤증권 서울지점": "CS", "크레디트스위스증권": "CS",
    "홍콩상하이증권 서울지점": "HSBC", "홍콩상하이증권": "HSBC",
    "메릴린치증권 서울지점": "메릴린치", "메릴린치인터내셔날엘엘씨증권 서울지점": "메릴린치",
    "씨티그룹글로벌마켓증권": "씨티", "씨티그룹글로벌마켓증권 서울지점": "씨티",
    "노무라금융투자": "노무라", "다이와증권캐피탈마켓 서울지점": "다이와",
}


def fee_by(rows) -> list | None:
    """인수인별 확정 인수대가 [[증권사, 원]]: 대표주관사 표기와 같은 이름으로 맞춥니다."""
    out = []
    for n, amt in rows or []:
        n = re.sub(r"\s*(?:㈜|\(주\)|주식회사)\s*", "", str(n or "")).strip()
        n = {"유진투자증권": "유진증권", "유비에스증권리미티드 서울지점": "UBS", "제이피모간증권회사": "JP모건",
             "모간스탠리인터내셔날증권회사 서울지점": "모건스탠리"}.get(n, n)
        out.append([UW_DISPLAY.get(n, n), amt])
    return out or None


def uw_display(s):
    if not s:
        return s
    return ", ".join(UW_DISPLAY.get(n.strip(), n.strip()) for n in str(s).split(","))


# 업종 15개 대분류: DART 업종코드(KSIC)의 앞자리로 묶고, 코드가 없으면 KIND 업종명 낱말로 판단합니다
SECTORS = ("바이오·제약", "의료기기", "반도체", "전자부품·디스플레이", "통신·전자기기", "기계·장비", "전기장비·2차전지",
           "자동차·운송장비", "화학·소재", "소비재·유통", "SW·IT서비스", "게임", "미디어·콘텐츠", "금융·지주", "서비스·기타")
_KSIC = [  # (코드 앞자리, 업종) — 긴 접두어가 먼저
    ("5821", "게임"), ("5822", "SW·IT서비스"), ("581", "미디어·콘텐츠"), ("62", "SW·IT서비스"), ("63", "SW·IT서비스"),
    ("61", "SW·IT서비스"), ("59", "미디어·콘텐츠"), ("60", "미디어·콘텐츠"), ("90", "미디어·콘텐츠"), ("713", "미디어·콘텐츠"),
    ("7011", "바이오·제약"), ("213", "의료기기"), ("21", "바이오·제약"), ("271", "의료기기"),
    ("261", "반도체"), ("262", "전자부품·디스플레이"), ("263", "통신·전자기기"), ("264", "통신·전자기기"),
    ("265", "통신·전자기기"), ("266", "전자부품·디스플레이"), ("28", "전기장비·2차전지"),
    ("27", "기계·장비"), ("29", "기계·장비"), ("25", "기계·장비"), ("30", "자동차·운송장비"), ("31", "자동차·운송장비"),
    ("20", "화학·소재"), ("19", "화학·소재"), ("22", "화학·소재"), ("23", "화학·소재"), ("24", "화학·소재"),
    ("10", "소비재·유통"), ("11", "소비재·유통"), ("12", "소비재·유통"), ("13", "소비재·유통"), ("14", "소비재·유통"),
    ("15", "소비재·유통"), ("16", "소비재·유통"), ("17", "소비재·유통"), ("18", "소비재·유통"), ("32", "소비재·유통"),
    ("33", "소비재·유통"), ("45", "소비재·유통"), ("46", "소비재·유통"), ("47", "소비재·유통"), ("55", "소비재·유통"),
    ("56", "소비재·유통"), ("64", "금융·지주"), ("65", "금융·지주"), ("66", "금융·지주"), ("7150", "금융·지주"),
]
_SECTOR_WORDS = [
    ("게임", "게임"), ("의약|바이오|생물|신약|제약|의학", "바이오·제약"), ("의료", "의료기기"), ("반도체", "반도체"),
    ("디스플레이|전자부품|인쇄회로", "전자부품·디스플레이"), ("통신|방송장비|컴퓨터", "통신·전자기기"),
    ("전지|전기|전동기|변압기", "전기장비·2차전지"), ("자동차|선박|항공|철도", "자동차·운송장비"),
    ("소프트웨어|정보|포털|데이터", "SW·IT서비스"), ("영화|음악|출판|방송|광고|엔터|콘텐츠", "미디어·콘텐츠"),
    ("화학|플라스틱|고무|금속|소재|시멘트|유리", "화학·소재"), ("기계|장비", "기계·장비"),
    ("식품|음료|화장품|의복|섬유|가구|도매|소매|유통|가정용", "소비재·유통"), ("금융|투자|보험|지주|은행", "금융·지주"),
]


def sector_of(code, industry=None) -> str | None:
    c = re.sub(r"\D", "", str(code or ""))
    if c:
        for pre, sec in _KSIC:
            if c.startswith(pre):
                return sec
        return "서비스·기타"
    t = industry or ""
    for pat, sec in _SECTOR_WORDS:
        if re.search(pat, t):
            return sec
    return "서비스·기타" if t else None


FEE_CONFIRMED_PATH = Path(__file__).resolve().parent.parent / "data" / "fee_confirmed.json"
SUMMARY_PATH = Path(__file__).resolve().parent.parent / "data" / "biz_summary.json"


def load_summaries(path=None) -> dict:
    """회사 개요 요약문: {corp_code: {"summary", "source_rcept_no", "generated_at"}}. 없으면 빈 사전."""
    p = Path(path or SUMMARY_PATH)
    try:
        return json.loads(p.read_text(encoding="utf-8")).get("companies", {})
    except (OSError, ValueError):
        return {}


def _lockup_view(x: dict) -> dict | None:
    """앱에 내보낼 유통물량·보호예수 값(근거 문장은 빼고 출처 접수번호만)."""
    if not x or x.get("status") != "ok":
        return None
    f0 = x.get("float0")
    lst = x.get("listed")
    # 상장주식수와 비율이 맞지 않는 값, 100%를 넘는 해제 일정은 내보내지 않습니다(추출 오류로 봄)
    if f0 and lst and abs(f0["shares"] / lst * 100 - f0["pct"]) > 2:
        f0 = None
    sched = x.get("schedule")
    if sched and sched[-1].get("pct", 0) > 100.5:
        sched = None
    commit = x.get("commit")
    # 확약 표를 잘못 읽은 경우: 신청수량 합계가 너무 작으면(참여 건수 열을 읽음), 미확약 행 없이 100%면 버림
    if commit and ((commit.get("total") or 0) and commit["total"] < 100000
                   or commit.get("ratio") == 100 and len(commit.get("by") or []) <= 2):
        commit = None
    owners = x.get("owners")
    if not (f0 or sched or commit or owners):
        return None
    return {"listed": lst,
            "float0": {"shares": f0["shares"], "pct": f0["pct"]} if f0 else None,
            "schedule": sched, "groups": x.get("groups") if f0 or sched else None, "groups_full": x.get("groups_full"),
            "commit": commit,
            "holders": x.get("holders") if f0 or sched else None,       # 주주별 매각제한 내역(주주명 포함, 검산 통과분만)
            "owners": owners, "src_owners": x.get("src_owners") if owners else None,   # 공모 후 지분율 표(주주명 포함)
            "src_float": x.get("src_float"), "src_commit": x.get("src_commit")}


FIN_ITEMS = ("revenue", "op_income", "net_income", "assets", "liabilities", "equity")


def _fin_view(x: dict) -> dict | None:
    """앱에 내보낼 요약재무: 금액은 백만원 정수, 같은 기간 중복 열은 하나만. 자산=부채+자본이 맞지 않으면 내보내지 않음."""
    if not x or not x.get("periods") or x.get("check") is False:
        return None
    seen, idx = set(), []
    for i, p in enumerate(x["periods"]):
        if p not in seen and p != "?":
            seen.add(p)
            idx.append(i)
    out = {"basis": x.get("basis"), "periods": [x["periods"][i] for i in idx],
           "q": [x.get("q", [None] * len(x["periods"]))[i] for i in idx], "src": x.get("src")}
    n = 0
    for k in FIN_ITEMS:
        vs = x.get(k)
        if vs:
            out[k] = [None if vs[i] is None else round(vs[i] / 1e6) for i in idx]
            n += 1
    # 원문 '-'(해당 기간 미기재)는 0으로 읽히므로, 같은 기간의 손익(매출·영업이익·순이익)이 모두 0이면 미기재로 봅니다.
    pl = [k for k in ("revenue", "op_income", "net_income") if out.get(k)]
    for j in range(len(out["periods"])):
        if pl and all(out[k][j] == 0 for k in pl):
            for k in pl:
                out[k][j] = None
    # 모든 항목이 비거나 0인 기간 열은 뺍니다.
    keep = [j for j in range(len(out["periods"])) if any(out.get(k) and out[k][j] not in (None, 0) for k in FIN_ITEMS)]
    if len(keep) != len(out["periods"]):
        out["periods"] = [out["periods"][j] for j in keep]
        out["q"] = [out["q"][j] for j in keep]
        for k in FIN_ITEMS:
            if out.get(k):
                out[k] = [out[k][j] for j in keep]
    if out.get("assets") and max((v or 0) for v in out["assets"]) < 10:
        return None      # 자산총계가 1천만원 미만이면 단위·표 오독으로 봅니다
    return out if n >= 3 and out["periods"] else None


# 한국거래소 휴장일(주말 외). 예상 상장일 계산용이며, 해마다 KRX 공지로 보강합니다.
KRX_HOLIDAYS = {"2026-12-25", "2026-12-31", "2027-01-01", "2027-02-08", "2027-02-09", "2027-03-01", "2027-05-05",
                "2027-05-13", "2027-08-16", "2027-09-14", "2027-09-15", "2027-09-16", "2027-10-04", "2027-10-11",
                "2027-12-27", "2027-12-31"}


def _first_date(raw):
    m = re.search(r"(\d{4})\s*[년.\-]\s*(\d{1,2})\s*[월.\-]\s*(\d{1,2})", raw or "")
    return f"{int(m.group(1)):04d}-{int(m.group(2)):02d}-{int(m.group(3)):02d}" if m else None


def _add_bizdays(iso: str, n: int) -> str:
    from datetime import date as _d, timedelta as _td
    t = _d.fromisoformat(iso)
    while n > 0:
        t += _td(days=1)
        if t.weekday() < 5 and t.isoformat() not in KRX_HOLIDAYS:
            n -= 1
    return t.isoformat()


def _bizdays_between(a: str, b: str) -> int:
    from datetime import date as _d, timedelta as _td
    t, end, n = _d.fromisoformat(a), _d.fromisoformat(b), 0
    while t < end:
        t += _td(days=1)
        if t.weekday() < 5 and t.isoformat() not in KRX_HOLIDAYS:
            n += 1
    return n


def _listing_offset(deals: list, years: int = 2, default: int = 5) -> int:
    """납입일 → 상장일 영업일 수의 최근 최빈값(동률이면 큰 값). 상장 완료 건이 30건 미만이면 기본값."""
    from collections import Counter
    from datetime import date as _d
    since = f"{_d.today().year - years:04d}{_d.today().isoformat()[4:]}"
    c = Counter()
    for d in deals:
        p, l = _first_date(d.get("payment_raw")), d.get("listing_dt")
        if p and l and l > p and l >= since and d.get("status") == "completed":
            n = _bizdays_between(p, l)
            if 2 <= n <= 10:
                c[n] += 1
    if sum(c.values()) < 30:
        return default
    top = max(c.values())
    return max(n for n, v in c.items() if v == top)


def _val_view(v: dict, d: dict):
    """공모가 산정 근거: 할인율·평가가액이 희망 밴드와 맞는지(밴드 상단 ≈ 평가가액 × (1 − 최저 할인율)) 함께 표시합니다."""
    if not v or not (v.get("value") or v.get("disc_low") is not None):
        return None
    out = {k: v.get(k) for k in ("method", "multiple", "value", "disc_low", "disc_high", "basis", "pv_rate", "peers_n", "peers", "src")}
    if out.get("peers"):
        from .doctext import clean_peers
        out["peers"] = clean_peers(out["peers"])
        if out["peers"]:
            out["peers_n"] = len(out["peers"])
    hi, lo, val = d.get("offer_price_high"), d.get("offer_price_low"), v.get("value")
    out["check"] = None
    if val and hi and v.get("disc_low") is not None:
        implied = val * (1 - v["disc_low"] / 100)
        out["check"] = abs(implied - hi) / hi <= 0.05
    if val and d.get("final_price"):
        out["final_disc"] = round((1 - d["final_price"] / val) * 100, 1)   # 확정가의 평가가액 대비 할인율(음수면 할증)
    if out.get("multiple") is not None and not (0 < out["multiple"] < 300):
        out["multiple"] = None
    return out


def _change_view(c: dict) -> dict:
    """정정 내용(앱용 축약형). items는 [태그, 세부 항목] 목록, key는 일정, 밴드, 확정가 등 주요 변경의 전후 값."""
    items = c.get("items") or []
    key = []
    for it in items:
        if it.get("tag") in ("밴드", "확정가") or (it.get("tag") == "일정" and it.get("section") == "공모일정"):
            if it.get("before") or it.get("after"):
                key.append([it["tag"], it.get("field"), (it.get("before") or "")[:70], (it.get("after") or "")[:70]])
        if len(key) >= 4:
            break
    out = {"tags": c.get("tags") or [], "method": c.get("method"), "n": len(items),
           "items": {}, "key": key}
    for it in items[:40]:
        out["items"].setdefault(it.get("tag") or "기타", []).append((it.get("field") or "")[:40])
    if c.get("reason"):
        out["reason"] = c["reason"][:60]
    if c.get("band_after") and c.get("band_before") != c.get("band_after"):
        out["band"] = [c.get("band_before"), c.get("band_after")]
    if any(it.get("ordered") for it in items):
        out["ordered"] = sum(1 for it in items if it.get("ordered"))
    return out


CORRECTIONS_PATH = "data/corrections.json"


def apply_corrections(deals: list, path=None) -> int:
    """공시·기사로 확인한 정정값(data/corrections.json)을 덮어씁니다. 각 항목에 출처(src)가 있어야 합니다.
    old가 있으면 수집값이 그 값일 때만 바꿉니다(수집 쪽이 나중에 바로잡히면 정정은 저절로 빠짐)."""
    p = Path(path or CORRECTIONS_PATH)
    rows = json.loads(p.read_text(encoding="utf-8")).get("items", []) if p.exists() else []
    by, n = {d.get("deal_id"): d for d in deals}, 0
    for r in rows:
        d = by.get(r["deal_id"])
        if d is None or not r.get("src") or ("old" in r and d.get(r["field"]) != r["old"]):
            continue
        d[r["field"]] = r["value"]
        n += 1
    return n


def attach_fee_total(deals: list, path=None) -> None:
    """확정 수수료(fee.basis == "final")가 없는 딜에 data/fee_confirmed.json의 총 인수대가를 fee_total로 붙입니다."""
    p = Path(path or FEE_CONFIRMED_PATH)
    known = json.loads(p.read_text(encoding="utf-8")).get("deals", {}) if p.exists() else {}
    for d in deals:
        x = known.get(d.get("deal_id"))
        if x and (d.get("fee") or {}).get("basis") != "final":
            d["fee_total"] = {"amt": x[0], "src": x[1]}
            if len(x) > 2:   # 인수인별 인수대가(공동 주관)
                d["fee_total"]["by"] = fee_by(x[2])


def _struct_view(conn, deals: list) -> None:
    """공모구조 조건(structure), 인수수수료(fee), 정정 신고서별 변경 내용(filings[].changes)을 붙입니다.
    대상 밖(2024년 이전 최초 신고이고 진행 중이 아닌 딜)은 structure, fee를 None으로 둡니다."""
    from . import kind
    from .offering import effective_rate
    sd = {r["deal_id"]: json.loads(r["data"]) for r in conn.execute("SELECT deal_id, data FROM deal_struct") if r["data"]}
    ch = {r["rcept_no"]: json.loads(r["data"]) for r in conn.execute("SELECT rcept_no, data FROM filing_change") if r["data"]}
    listed = {r[0] for r in conn.execute("SELECT name_key FROM kind_corp")}
    kdr = {r[0] for r in conn.execute(
        "SELECT DISTINCT corp_code FROM filing WHERE doc_kind='reg_equity' AND report_nm LIKE '%증권예탁증권%'")}
    fails: dict = {}
    for r in conn.execute("SELECT name_key, filed_dt, decided_dt, result FROM kind_review"):
        if r["result"] and re.search(r"철회|미승인|부적격", r["result"]):
            fails.setdefault(r["name_key"], []).append(r["decided_dt"] or r["filed_dt"] or "")
    by_corp: dict = {}
    for d in deals:
        by_corp.setdefault(d.get("corp_code"), []).append(d)
    for d in deals:
        for f in d.get("filings") or []:
            c = ch.get(f["rcept_no"])
            if c is not None:
                f["changes"] = _change_view(c)
        x = sd.get(d["deal_id"])
        if not x:
            d["structure"] = d["fee"] = None
            continue
        st, fee, src = x.get("structure") or {}, x.get("fee") or {}, x.get("src") or {}
        price = d.get("final_price") or d.get("offer_price_low")
        mand = dict(st.get("mandatory_acq") or {}) or None
        if mand and mand.get("shares") is not None and price and not mand.get("na"):
            if mand.get("cap"):   # 확정가 기준 취득금액 상한(예: 10억원)
                mand["shares"] = min(mand["shares"], mand["cap"] // price)
            mand["amt"] = mand["shares"] * price
            if d.get("shares_offered"):
                mand["ratio"] = round(mand["shares"] / d["shares_offered"] * 100, 2)
        cont = dict(st.get("contingent_acq") or {}) or None
        if cont and cont.get("shares") and d.get("final_price"):
            cont["amt"] = cont["shares"] * d["final_price"]
        mh = dict(st.get("major_holder") or {})
        if mh.get("after") is None:   # 유통물량 표의 최대주주등 상장 후 지분율로 보완
            g = [x for x in ((d.get("lockup") or {}).get("groups") or []) if x.get("category") == "최대주주등"]
            if g and all(x.get("pct") is not None for x in g):
                mh["after"], mh["after_src"] = round(sum(x["pct"] for x in g), 2), "유통물량 표"
        name = mh.get("name")
        dual = None
        if name and mh.get("type") == "법인":
            dual = kind.name_key(name) in listed
        elif mh.get("type") in ("개인", "PEF", "FI"):
            dual = False
        sec = d.get("secondary_shares")
        nk = kind.name_key(d.get("corp_name") or "")
        f0 = (d.get("prelim") or {}).get("filed_dt") or d.get("first_filing_dt") or ""
        retry = any(x and x < f0 for x in fails.get(nk, [])) or any(
            o is not d and o.get("status") == "withdrawn" and (o.get("first_filing_dt") or "") < (d.get("first_filing_dt") or "")
            for o in by_corp.get(d.get("corp_code"), []))
        stk = " ".join(str(s.get("stksen") or "") for s in d.get("securities") or [])
        d["structure"] = {
            "putback": st.get("putback"), "warrant": st.get("warrant"), "esop_ratio": st.get("esop_ratio"),
            "mandatory_acq": {k: mand.get(k) for k in ("shares", "amt", "ratio", "na") if k in mand} if mand else None,
            "contingent_acq": cont, "joint_lockup": st.get("joint_lockup"),
            "secondary_ratio": round(sec / d["shares_offered"] * 100, 1) if sec and d.get("shares_offered") else (0.0 if d.get("shares_offered") else None),
            "major_holder": {k: mh.get(k) for k in ("before", "after", "name", "type", "after_src") if mh.get(k) is not None} or None,
            "dual_listing": dual, "retry": bool(retry), "konex": st.get("konex"),
            "foreign": d.get("corp_code") in kdr or "증권예탁증권" in stk,
            "src": src.get("full"), "src_fixed": src.get("fixed"),
        }
        final_total = (d.get("offer_amount") or fee.get("uw_amount")) if d.get("final_price") else None
        tot = fee.get("total_consideration")
        if cont and cont.get("occurred") is None and tot and final_total and cont.get("amt"):
            # 확정본 총 인수대가를 역산해 조건부취득분이 수수료 산정 기준에 들어갔는지(발생했는지) 판단합니다.
            r1 = tot / (final_total + ((mand or {}).get("amt") or 0)) * 100
            r2 = tot / (final_total + ((mand or {}).get("amt") or 0) + cont["amt"]) * 100
            rnd = lambda r: abs(r * 20 - round(r * 20)) < 0.004   # 0.05%p 단위로 떨어지는지
            if rnd(r2) and not rnd(r1):
                cont["occurred"], cont["basis"] = True, "인수대가 역산"
            elif rnd(r1) and not rnd(r2):
                cont["occurred"], cont["basis"] = False, "인수대가 역산"
        eff = effective_rate(fee, final_total, (mand or {}).get("amt"), cont["amt"] if cont and cont.get("occurred") else None)
        if eff is not None and not (0.05 <= eff <= 15):   # 표를 잘못 읽은 경우(확인 불가)는 비움
            eff = None
        d["fee"] = {
            "base_rate": fee.get("base_rate"), "admin_rate": fee.get("admin_rate"), "incentive_text": (fee.get("incentive_text") or "")[:180] or None, "incentive_rate": fee.get("incentive_rate"),
            "incentive_cond": fee.get("incentive_cond"), "total_consideration": fee.get("total_consideration"),
            "by": fee_by(fee.get("by")) if eff is not None else None,
            "effective_rate": eff, "basis": "final" if eff is not None else "base",
            "src": src.get("fixed") if eff is not None else src.get("full"),
        }


def build_payload(conn) -> dict:
    deals = _rows(conn, f"SELECT {','.join('d.' + f for f in DEAL_FIELDS)}, "
                        "COALESCE(c.corp_name, f.corp_name) AS corp_name, c.corp_cls, c.stock_code, "
                        "c.induty_code, c.est_dt "
                        "FROM ipo_deal d LEFT JOIN company c USING (corp_code) "
                        "LEFT JOIN filing f ON f.rcept_no = d.first_rcept_no "
                        # IPO만 내보냅니다: 후보로 판별되고 원문에서 공모희망가액·확정공모가액 문구가 확인된 건
                        # (원문 미조회 건은 포함). 상장사 유상증자 등은 DB에만 남깁니다.
                        "WHERE d.is_ipo_candidate = 1 AND COALESCE(d.doc_signal, 1) != 0 "
                        "ORDER BY d.first_filing_dt DESC, d.deal_id")
    review = {r["deal_id"]: r for r in _rows(conn, "SELECT * FROM review")}

    filings_by_corp: dict[str, list] = {}
    for f in _rows(conn, "SELECT rcept_no, corp_code, report_nm, rcept_dt, rm, doc_kind, tags "
                         "FROM filing WHERE doc_kind IN ('reg_equity','prospectus','result') "
                         "ORDER BY corp_code, rcept_no"):
        filings_by_corp.setdefault(f["corp_code"], []).append(f)

    # 철회신고서 접수일(공모 달력과 최근 철회 목록에 씀)
    wd_by_corp: dict[str, list] = {}
    for f in _rows(conn, "SELECT rcept_no, corp_code, rcept_dt FROM filing "
                         "WHERE report_nm LIKE '%철회신고서%' ORDER BY corp_code, rcept_no"):
        wd_by_corp.setdefault(f["corp_code"], []).append(f)

    # 같은 기업의 딜은 최초 접수번호 순으로 구간을 나눠 공시를 배정합니다(접수번호는 날짜 순).
    starts: dict[str, list] = {}
    for d in deals:
        starts.setdefault(d["corp_code"], []).append(d["first_rcept_no"])
    for v in starts.values():
        v.sort()

    apply_corrections(deals)   # 상태 등 아래 계산에 쓰이는 값
    for d in deals:
        corp_starts = starts[d["corp_code"]]
        i = corp_starts.index(d["first_rcept_no"])
        hi = corp_starts[i + 1] if i + 1 < len(corp_starts) else "~"
        d["filings"] = [
            {"rcept_no": f["rcept_no"], "report_nm": f["report_nm"], "rcept_dt": f["rcept_dt"],
             "doc_kind": f["doc_kind"], "tags": f["tags"], "rm": f["rm"]}
            for f in filings_by_corp.get(d["corp_code"], [])
            if d["first_rcept_no"] <= f["rcept_no"] < hi]
        # 철회일: 구간 안 첫 철회신고서 접수일, 없으면(철회 간주) 마지막 신고서 접수일
        d["withdrawn_dt"] = None
        if d.get("status") == "withdrawn":
            w = [f["rcept_dt"] for f in wd_by_corp.get(d["corp_code"], []) if d["first_rcept_no"] <= f["rcept_no"] < hi]
            d["withdrawn_dt"] = w[0] if w else d.get("latest_filing_dt")

        estk = d["estk_rcept_no"] if d["is_ipo_candidate"] == 1 else None
        d["underwriters"] = _rows(
            conn, "SELECT actsen, actnmn, stksen, udtcnt, udtamt, udtprc, udtmth FROM underwriter "
                  "WHERE rcept_no=? ORDER BY row_no", (estk,)) if estk else []
        for u in d["underwriters"]:
            u["actnmn"] = uw_display(u.get("actnmn"))
        d["lead_underwriters"] = uw_display(d.get("lead_underwriters"))
        d["co_underwriters"] = uw_display(d.get("co_underwriters"))
        d["securities"] = _rows(
            conn, "SELECT stksen, stkcnt, fv, slprc, slta, slmthn FROM estk_security "
                  "WHERE rcept_no=? ORDER BY row_no", (estk,)) if estk else []
        d["use_of_proceeds"] = _rows(
            conn, "SELECT se, amt FROM use_of_proceeds WHERE rcept_no=? ORDER BY row_no",
            (estk,)) if estk else []
        d["sellers"] = _rows(
            conn, "SELECT hdr, rl_cmp, bfsl_hdstk, slstk, atsl_hdstk FROM seller "
                  "WHERE rcept_no=? ORDER BY row_no", (estk,)) if estk else []
        d["sources"] = _rows(
            conn, "SELECT field_name, value, rcept_no, section, evidence, method, review_status "
                  "FROM field_source WHERE deal_id=? ORDER BY field_name", (d["deal_id"],)) \
            if d["is_ipo_candidate"] == 1 else []
        rv = review.get(d["deal_id"])
        d["correction_order"] = bool(rv and rv["correction_order"])
        lk = conn.execute("SELECT data FROM deal_lockup WHERE deal_id=?", (d["deal_id"],)).fetchone()
        lkd = json.loads(lk["data"]) if lk and lk["data"] else {}
        d["lockup"] = _lockup_view(lkd) if lkd else None
        d["listed_shares"] = lkd.get("listed") or lkd.get("listed_any")   # 상장예정주식수(밴드 기준 시가총액용)
        if d["listed_shares"] and d.get("shares_offered") and d["listed_shares"] < d["shares_offered"]:
            d["listed_shares"] = None      # 공모주식수보다 적으면 추출 오류로 봄
        fn = conn.execute("SELECT data FROM deal_fin WHERE deal_id=?", (d["deal_id"],)).fetchone()
        d["fin"] = _fin_view(json.loads(fn["data"])) if fn and fn["data"] else None
        vl = conn.execute("SELECT data FROM deal_val WHERE deal_id=?", (d["deal_id"],)).fetchone()
        vd = json.loads(vl["data"]) if vl and vl["data"] else {}
        if vd.get("band") and not d.get("offer_price_low"):
            d["offer_price_low"], d["offer_price_high"] = vd["band"]
        d["val"] = _val_view(vd, d) if vd else None

    # KIND 예비심사: DART 딜에 예심 청구·승인일을 붙이고, 승인 후 아직 신고서가 없는 회사를 따로 담습니다.
    from datetime import date as _date
    from . import kind, src38
    summaries = load_summaries()
    stock_codes = {r["corp_code"]: (r["stock_code"] or "").strip() for r in conn.execute("SELECT corp_code, stock_code FROM company")}
    for d in deals:
        rv = kind.review_for(conn, d.get("corp_name") or "", d["first_filing_dt"], d.get("status") == "completed")
        d["prelim"] = {k: rv.get(k) for k in ("filed_dt", "decided_dt", "result", "market", "listing_type", "sponsor")} if rv else None
        if d["prelim"]:
            d["prelim"]["sponsor"] = uw_display(d["prelim"]["sponsor"])
        # 회사 개요: 요약문(data/biz_summary.json) > 신고서 '사업의 개요' 발췌, KIND 업종·주요제품
        regs = [f["rcept_no"] for f in d.get("filings", []) if f.get("doc_kind") == "reg_equity"]
        biz = None
        if regs:
            marks = ",".join("?" for _ in regs)
            biz = conn.execute(f"SELECT rcept_no, biz_excerpt, biz_text FROM doc_schedule WHERE rcept_no IN ({marks}) "
                               "AND biz_excerpt IS NOT NULL ORDER BY rcept_no DESC LIMIT 1", regs).fetchone()
        # 스팩 합병 뒤 사명이 바뀐 스팩 공모: 회사명에는 '스팩'이 없지만 신고서 사업 개요가 기업인수목적회사
        d["is_spac"] = bool(re.search(r"기업인수목적|스팩", d.get("corp_name") or "")) or bool(
            biz and re.search(r"기업\s*인수\s*목적\s*회사|SPAC", biz["biz_text"] or "")) or (
            # 합병 뒤 사명이 바뀐 스팩: 공모가가 밴드 없이 2,000원(일부 10,000원) 단일가
            d.get("offer_price_low") in (2000, 10000) and d.get("offer_price_low") == d.get("offer_price_high"))
        if d["is_spac"]:
            d["fin"] = None     # 스팩의 설립일·제출 전일 재무는 의미가 없어 싣지 않습니다
        if d["is_spac"]:
            biz = None
        ci = kind.corp_info(conn, d.get("corp_name") or "", stock_codes.get(d.get("corp_code")))
        sm = None if d["is_spac"] else summaries.get(d.get("corp_code") or "")
        d["company"] = {
            "summary": sm.get("summary") if sm else None,
            "excerpt": biz["biz_excerpt"] if biz else None,
            "source_rcept_no": (sm or {}).get("source_rcept_no") or (biz["rcept_no"] if biz else None),
            "industry": ci.get("industry") if ci else None, "products": ci.get("products") if ci else None,
        } if (biz or ci or sm) else None
        d["sector"] = None if d["is_spac"] else sector_of(d.get("induty_code"), ci.get("industry") if ci else None)
        km = _KIND_MARKET.get((rv or {}).get("market") or "")
        if km:   # KIND 예심 시장 구분이 있으면 원문 판정보다 우선
            d["market_src"] = "KIND" if d.get("market") in (None, km) else "KIND(원문 판정 " + str(d.get("market")) + "와 다름)"
            d["market"] = km
        elif d.get("market"):
            d["market_src"] = "원문"
        d["board"] = board(d.get("market"), d.get("tech_track"))
    asof = store.get_meta(conn, "last_list_date") or _date.today().isoformat()
    approvals = []
    rows = [("approved", r) for r in kind.pending_approvals(conn, deals, _date.fromisoformat(asof))] + \
           [("review", r) for r in kind.pending_reviews(conn, deals, _date.fromisoformat(asof))]
    for st, r in rows:
        approvals.append({
            "deal_id": f"kind_{r['review_key']}", "corp_code": None, "corp_name": r["corp_name"],
            "status": st, "is_ipo_candidate": 1, "doc_signal": None,
            "first_filing_dt": ((r.get("decided_dt") or r.get("decided_est")) if st == "approved" else None) or r.get("filed_dt"), "first_rcept_no": "",
            "lead_underwriters": uw_display(r.get("sponsor")), "market": _KIND_MARKET.get(r.get("market") or "", r.get("market")),
            "board": board(_KIND_MARKET.get(r.get("market") or ""), None), "tech_unknown": True,
            "listing_type": r.get("listing_type"),
            "prelim": {k: (uw_display(r.get(k)) if k == "sponsor" else r.get(k))
                       for k in ("filed_dt", "decided_dt", "result", "market", "listing_type", "sponsor", "decided_est")},
            "filings": [], "underwriters": [], "securities": [], "use_of_proceeds": [], "sellers": [], "sources": [],
        })

    # 상장일이 공시되기 전(증권발행실적보고서 전): 38커뮤니케이션 신규상장일 → KIND 공모기업 진행현황 상장일
    # → 둘 다 없으면 납입일 + N영업일(listing_est, 예상). N은 최근 2년 실제 상장 건의 최빈값입니다.
    # 일반청약 경쟁률도 실적보고서 전에는 38커뮤니케이션 청약경쟁률(청약 시작일이 같은 건만)로 채웁니다.
    off = _listing_offset(deals)
    for d in deals:
        if d.get("status") == "withdrawn" or d.get("is_ipo_candidate") != 1:
            continue
        f0 = d.get("first_filing_dt") or ""
        lim = (_date.fromisoformat(f0) + __import__("datetime").timedelta(days=300)).isoformat() if f0 else "9999"

        def near(tbl, col):   # 별칭·접두 매칭은 신고 후 300일 안의 날짜가 있는 행만(동명이사 오연결 방지)
            return lambda k: bool(conn.execute(f"SELECT 1 FROM {tbl} WHERE name_key=? AND {col} >= ? AND {col} <= ?",
                                               (k, f0, lim)).fetchone())
        s38 = None
        try:
            k38 = kind.find_key(kind._keys(conn, "src38"), d.get("corp_name") or "", near("src38", "COALESCE(listing_dt, sub_start)"))
            s38 = src38.lookup(conn, [k38], _first_date(d.get("subscription_raw")), f0, lim) if k38 else None
        except Exception:
            s38 = None
        sub0 = _first_date(d.get("subscription_raw"))
        # 실적보고서 값이 1:1 안팎인데 38 집계가 크게 다르면(실권 재배정 행을 읽은 경우 등) 38 값을 씁니다.
        if s38 and s38["retail_ratio"] and sub0 and s38["sub_start"] == sub0 and d.get("retail_ratio") is not None \
                and d["retail_ratio"] < 1.5 and s38["retail_ratio"] > 5:
            d["retail_ratio"] = None
        if d.get("retail_ratio") is None and s38 and s38["retail_ratio"] and sub0 and s38["sub_start"] == sub0:
            d["retail_ratio"], d["retail_count"], d["retail_src"] = s38["retail_ratio"], None, "38"
        # 상장일 시초가·종가(38커뮤니케이션 신규상장 표): 상장일이 같은 행만
        if s38 and d.get("listing_dt") and s38["listing_dt"] == d["listing_dt"] and (s38["open_price"] or s38["close_d1"]):
            d["d1_open"], d["d1_close"] = s38["open_price"], s38["close_d1"]
        if d.get("listing_dt"):
            continue
        floor = max(d.get("first_filing_dt") or "", _first_date(d.get("payment_raw")) or "")
        if s38 and s38["listing_dt"] and s38["listing_dt"] >= floor:
            if d.get("status") == "completed" and s38["listing_dt"] <= _date.today().isoformat():
                d["listing_dt"], d["listing_src"] = s38["listing_dt"], "38"   # 실적보고서에서 못 읽은 과거 상장일
            else:
                d["listing_sched"], d["listing_src"] = s38["listing_dt"], "38"
            continue
        ks = None
        try:
            kk = kind.find_key(kind._keys(conn, "kind_listing"), d.get("corp_name") or "", near("kind_listing", "listing_dt"))
            ks = conn.execute("SELECT listing_dt FROM kind_listing WHERE name_key=?", (kk,)).fetchone() if kk else None
        except Exception:
            ks = None
        if ks and ks["listing_dt"] and ks["listing_dt"] >= floor:
            d["listing_sched"], d["listing_src"] = ks["listing_dt"], "KIND"
            continue
        pay = _first_date(d.get("payment_raw"))
        if pay and pay >= (_date.today() - __import__("datetime").timedelta(days=14)).isoformat():
            d["listing_est"], d["listing_est_days"] = _add_bizdays(pay, off), off

    apply_corrections(deals)   # 위에서 새로 붙은 값(상장일 종가 등)
    from . import schedcheck
    schedcheck.annotate(deals)   # 일정 모순(sched_flags)은 값이 틀려도 눈에 띄게 하는 마지막 안전장치

    _struct_view(conn, deals)
    attach_fee_total(deals)

    # 예심 이력(KIND): 청구·승인·철회 전체. 같은 회사의 이후 DART 딜이 있으면 연결합니다.
    by_key = {}
    for d in deals + approvals:
        by_key.setdefault(kind.name_key(d.get("corp_name") or ""), []).append(d)
    reviews = []
    for r in conn.execute("SELECT * FROM kind_review ORDER BY filed_dt DESC, corp_name"):
        r = dict(r)
        f = r.get("filed_dt") or ""
        # 이름이 글자 그대로 맞지 않으면 영문 약칭 읽기(KTE ↔ 케이티이) 등으로 한 번 더 찾음
        k = r["name_key"] if r["name_key"] in by_key else kind.find_key(
            list(by_key), r["corp_name"],
            accept=lambda k: any((d.get("first_filing_dt") or "") >= f for d in by_key[k]), prefix=False)
        later = sorted((d for d in by_key.get(k, []) if (d.get("first_filing_dt") or "") >= f),
                       key=lambda d: d.get("first_filing_dt") or "")
        est = None if r.get("decided_dt") else r.get("decided_est")
        reviews.append({
            "n": r["corp_name"], "f": r.get("filed_dt"), "d": r.get("decided_dt") or est, "r": r.get("result"),
            "m": r.get("market"), "t": r.get("listing_type"), "s": uw_display(r.get("sponsor")),
            "id": later[0]["deal_id"] if later else None,
            **({"de": 1} if est else {}),   # d가 추정 승인일(KIND 결과확정일 빈 칸)
        })

    return {
        "schema_version": SCHEMA_VERSION,
        "kind_as_of": store.get_meta(conn, "kind_as_of"),
        "approvals": approvals,
        "reviews": reviews,
        "last_list_date": store.get_meta(conn, "last_list_date"),
        "attribution": "금융감독원 전자공시시스템(DART) 공시 기반",
        "deals": deals,
    }


def export_json(conn, path: str, now: str) -> bool:
    """내용이 바뀐 경우에만 쓰고, 썼는지 여부를 돌려줍니다."""
    payload = build_payload(conn)
    p = Path(path)
    if p.exists():
        try:
            old = json.loads(p.read_text(encoding="utf-8"))
            old.pop("generated_at", None)
            if old == payload:
                return False
        except (ValueError, OSError):
            pass
    # 딜 하나를 한 줄로 써서 git diff가 딜 단위로 보이게 합니다.
    dump = lambda o: json.dumps(o, ensure_ascii=False, sort_keys=True)
    head = {k: v for k, v in payload.items() if k != "deals"}
    head["generated_at"] = now
    lines = ["{", *[f'{dump(k)}: {dump(v)},' for k, v in sorted(head.items())],
             '"deals": [', ",\n".join(dump(d) for d in payload["deals"]), "]", "}"]
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return True
