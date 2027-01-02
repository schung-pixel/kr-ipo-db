"""공시 원문(document.xml)에서 희망공모가 밴드와 확정공모가를 읽습니다.

DART API의 구조화 필드(estkRs)에는 밴드와 확정가가 없어 원문 문구를 규칙으로 추출합니다.
실제 공시로 확인한 문구는 다음과 같습니다.
  희망 밴드  "공모희망가액인 54,500원~66,300원 중 최저가액인 54,500원 기준입니다"
  단일 희망가(스팩) "공모희망가액인 2,000원 기준입니다"
  확정가     "확정공모가액 66,300원 기준입니다", "확정공모가액인13,000원", "확정공모가액을 13,000원으로 최종 결정"
한 문서 안에서 같은 값이 여러 번 반복되므로 가장 많이 나온 값을 채택하고, 서로 다른 값이 섞이면
n_values로 남겨 검수 대상으로 표시합니다.
"""
from __future__ import annotations

import io
import re
import zipfile
from collections import Counter

_BAND_WORDS = r"(?:공모\s*희망\s*가액|희망\s*공모\s*가액|공모\s*희망\s*가격|희망\s*공모\s*가격|희망\s*공모\s*밴드)"
_RANGE = re.compile(_BAND_WORDS + r"[^\d]{0,40}?([\d,]{3,})\s*원?\s*[~∼～\-–]\s*([\d,]{3,})\s*원")
_SINGLE = re.compile(_BAND_WORDS + r"\s*(?:은|는|이|인|:)?\s*(?:(?:금|약)\s*)?([\d,]{3,})\s*원(?!\s*[~∼～\-–]\s*\d)")
_HDR_AMOUNT = re.compile(r"모집\s*또는\s*매출\s*금액\s*:\s*(?:금\s*)?([\d,]{6,})\s*원")
_HDR_SHARES = re.compile(r"모집\s*또는\s*매출\s*증권의\s*종류\s*:[^\d]{0,40}?([\d,]{3,})\s*주")
_FIXED = re.compile(r"확정\s*공모\s*(?:가액|가격)\s*(?:은|는|이|을|를|:|인)?\s*(?:(?:금|약)\s*)?([\d,]{3,})\s*원")


def _decode(b: bytes) -> str:
    """원문 인코딩 판별. 2020~2022년 무렵 원문은 XML 선언이 utf-8이어도 실제로는 EUC-KR(cp949)인 경우가 있습니다."""
    try:
        return b.decode("utf-8")
    except UnicodeDecodeError:
        pass
    try:
        return b.decode("cp949")
    except UnicodeDecodeError:
        u, c = b.decode("utf-8", errors="replace"), b.decode("cp949", errors="replace")
        return u if u.count("\ufffd") <= c.count("\ufffd") else c


def to_text(zip_bytes: bytes) -> str:
    """document.xml 응답(zip)을 태그를 걷어낸 줄 단위 텍스트로 바꿉니다."""
    with zipfile.ZipFile(io.BytesIO(zip_bytes)) as z:
        raw = "\n".join(_decode(z.read(n))
                        for n in z.namelist() if n.lower().endswith((".xml", ".html", ".htm")))
    return _clean(raw)


def html_to_text(html: str) -> str:
    """DART 공시 뷰어(report/viewer.do) HTML을 같은 형식의 텍스트로 바꿉니다. 2019년 이전 원문은
    OpenDART document.xml이 '014 파일이 존재하지 않습니다'로 응답하므로 뷰어 화면으로 대신 받습니다."""
    html = re.sub(r"<(?:script|style)[^>]*>.*?</(?:script|style)>", " ", html, flags=re.I | re.S)
    return _clean(html)


def _clean(raw: str) -> str:
    raw = re.sub(r"<(?:TR|P|BR|TABLE)[^>]*>", "\n", raw, flags=re.I)
    raw = re.sub(r"</(?:TD|TH|TE|TU)>", " | ", raw, flags=re.I)
    raw = re.sub(r"<[^>]+>", "", raw)
    raw = raw.replace("&cr;", " ").replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&").replace("&nbsp;", " ")
    raw = re.sub(r"[ \t ]+", " ", raw)
    return re.sub(r"\s*\n\s*", "\n", raw)


def _num(s: str) -> int | None:
    digits = re.sub(r"\D", "", s)
    return int(digits) if digits else None


def _evidence(text: str, m: re.Match) -> str:
    a, b = max(0, m.start() - 24), min(len(text), m.end() + 30)
    snip = re.sub(r"\s+", " ", text[a:b]).strip()
    if a > 0 and " " in snip[:14]:      # 단어 중간에서 시작하면 첫 토막을 버립니다
        snip = snip.split(" ", 1)[1]
    return snip


def extract_prices(text: str) -> dict:
    """{band_low, band_high, final_price, header_amount, header_shares, *_evidence, n_values, status}.

    band는 범위 문구가 있으면 그 값을, 없으면 단일 희망가(스팩 등)를 low=high로 둡니다.
    """
    out = {"band_low": None, "band_high": None, "final_price": None,
           "band_evidence": None, "final_evidence": None, "n_values": 0}
    n_values = 0

    ranges = [(m, (_num(m.group(1)), _num(m.group(2)))) for m in _RANGE.finditer(text)]
    ranges = [(m, v) for m, v in ranges if v[0] and v[1] and v[0] <= v[1]]
    if ranges:
        best, _ = Counter(v for _, v in ranges).most_common(1)[0]
        out["band_low"], out["band_high"] = best
        out["band_evidence"] = _evidence(text, next(m for m, v in ranges if v == best))
        n_values = max(n_values, len({v for _, v in ranges}))
    else:
        singles = [(m, _num(m.group(1))) for m in _SINGLE.finditer(text)]
        singles = [(m, v) for m, v in singles if v]
        if singles:
            best, _ = Counter(v for _, v in singles).most_common(1)[0]
            out["band_low"] = out["band_high"] = best
            out["band_evidence"] = _evidence(text, next(m for m, v in singles if v == best))
            n_values = max(n_values, len({v for _, v in singles}))

    fixed = [(m, _num(m.group(1))) for m in _FIXED.finditer(text)]
    fixed = [(m, v) for m, v in fixed if v]
    if fixed:
        best, _ = Counter(v for _, v in fixed).most_common(1)[0]
        out["final_price"] = best
        out["final_evidence"] = _evidence(text, next(m for m, v in fixed if v == best))
        n_values = max(n_values, len({v for _, v in fixed}))

    # 정정신고서 첫머리의 "모집 또는 매출금액", 증권 종류 옆 주식수. 발행조건확정 건에서는 확정 값입니다.
    am = _HDR_AMOUNT.search(text)
    sh = _HDR_SHARES.search(text)
    out["header_amount"] = _num(am.group(1)) if am else None
    out["header_shares"] = _num(sh.group(1)) if sh else None
    out["header_evidence"] = _evidence(text, am) if am else None

    out["n_values"] = n_values
    out["status"] = "ok" if (out["band_low"] or out["final_price"]) else "no_match"
    return out


# ---------------------------------------------------------------- 2차 추출: 수요예측·청약·상장일
PARSER_VERSION = 4   # 추출 규칙이 바뀌면 올립니다. 이전 버전으로 추출한 원문은 다시 받습니다.

_NUM = re.compile(r"^[\d,]+(?:\.\d+)?$")


def _row_values(text: str, start: int, limit: int = 40) -> list:
    """'라벨 | a | b | ... |' 형태의 표 행에서 라벨 뒤 칸 값을 숫자로 읽습니다(‘-’는 None)."""
    vals = []
    chunk = text[start:start + 1200]
    line = chunk.split("\n", 1)[0]
    if any(c.strip() for c in line.split("|")[1:]):
        chunk = line                                           # 한 줄에 칸이 이어지는 표는 그 행(줄)만 봅니다
    # 칸마다 줄을 바꾼 표('|\n값 |\n값 |')는 다음 행 머리(숫자가 아닌 칸)에서 멈춥니다.
    for cell in chunk.split("|")[1:limit + 1]:
        c = re.sub(r"\s+", "", cell)
        if c in ("-", "—", ""):
            vals.append(None)                                  # 빈 칸은 건너뛰고 같은 행의 다음 칸을 계속 읽음
            continue
        c = re.sub(r"[:;]1$", "", c)                           # '42.0 ; 1' 같은 오기
        c = re.sub(r"^1[:;](?=[\d,]+(?:\.\d+)?$)", "", c)        # '1 : 1,102.89'(앞뒤가 바뀐 표기)
        if re.fullmatch(r"\d{1,3},\d{2}", c):                   # '148,39'(소수점을 쉼표로 쓴 오기)
            c = c.replace(",", ".")
        if not _NUM.match(c):
            break
        vals.append(float(c.replace(",", "")))
    while vals and vals[-1] is None:
        vals.pop()
    return vals


def extract_demand(text: str) -> dict:
    """발행조건확정 신고서의 '수요예측 참여내역' 표에서 합계 참여 건수와 경쟁률을 읽습니다."""
    out = {"inst_ratio": None, "inst_count": None, "inst_evidence": None}
    for anchor in ("수요예측 참여내역", "수요예측 결과"):
        i = text.find(anchor)
        while i >= 0:
            seg_end = i + 4000
            # 머리 칸에 각주가 붙는 서식이 있습니다: "경쟁률 주2)", "경쟁률(주2)", "경쟁률주2)"
            m_ratio = re.search(r"\n\s*경쟁률\s*(?:\(?\s*주\s*\d+\s*\)|\([^)]*\))?\s*\|", text[i:seg_end])
            if m_ratio:
                vals = [v for v in _row_values(text, i + m_ratio.end() - 1) if v is not None]
                if vals:
                    out["inst_ratio"] = round(vals[-1], 2)
                    m_cnt = re.search(r"\n\s*(?:참여\s*)?건수\s*(?:\(?\s*주\s*\d+\s*\))?\s*\|", text[i:i + m_ratio.start()])
                    if m_cnt:
                        cnt = [v for v in _row_values(text, i + m_cnt.end() - 1) if v is not None]
                        out["inst_count"] = int(cnt[-1]) if cnt else None
                    a = i + m_ratio.start()
                    out["inst_evidence"] = re.sub(r"\s+", " ", text[a:a + 120]).strip()
                    return out
            i = text.find(anchor, i + len(anchor))
    # 표가 없으면 본문 문구("경쟁률 1,145.40 : 1", "1,145.40대 1")
    m = re.search(r"수요예측[^\n]{0,60}?경쟁률[^\d\n]{0,20}([\d,]+(?:\.\d+)?)\s*(?::\s*1|대\s*1)", text)
    if m:
        out["inst_ratio"] = round(float(m.group(1).replace(",", "")), 2)
        out["inst_evidence"] = _evidence(text, m)
    return out


_LISTING = re.compile(r"상장일\s*(?:\(\s*매매\s*개시일\s*\))?\s*[:：\-]?\s*(\d{4})\s*[년.\-]\s*(\d{1,2})\s*[월.\-]\s*(\d{1,2})")


def extract_result(text: str) -> dict:
    """증권발행실적보고서: 상장(매매개시)일, 일반청약 경쟁률(청약수량 ÷ 최종 배정수량), 청약 건수."""
    out = {"listing_dt": None, "listing_evidence": None, "retail_ratio": None,
           "retail_count": None, "retail_evidence": None}
    text = _join_day(text)
    m = _LISTING.search(text)
    if m:
        out["listing_dt"] = f"{int(m.group(1)):04d}-{int(m.group(2)):02d}-{int(m.group(3)):02d}"
        out["listing_evidence"] = _evidence(text, m)
    i = text.find("청약 및 배정현황")
    if i < 0:
        i = text.find("청약 및 배정 현황")
    if i >= 0:
        m2 = re.search(r"\n\s*일반\s*(?:투자자|청약자)\s*\|", text[i:i + 6000])
        if m2:
            vals = _row_values(text, i + m2.end() - 1)
            # 칸 순서: 최초배정 수량·비율, 청약 건수·수량·금액·비율, 최종배정 건수·수량·금액·비율
            a = i + m2.start()
            out["retail_evidence"] = re.sub(r"\s+", " ", text[a:a + 140]).strip()
            v = vals + [None] * (11 - len(vals))
            alloc, cnt, qty, amt, f_qty, f_amt = v[0], v[2], v[3], v[4], v[7], v[8]
            price = f_amt / f_qty if f_amt and f_qty else None

            def unit_ok(q):       # 청약금액 ÷ 수량이 확정가 또는 증거금(확정가의 50%)과 맞는지
                if not (q and amt and price):
                    return price is None and bool(q)
                u = amt / q
                return any(abs(u - p) <= p * 0.01 for p in (price, price / 2))
            # 경쟁률 분모: 최종 배정수량(우리사주 미청약분 등이 넘어온 뒤의 일반청약 배정분). 주관사·언론 발표치와 같은
            # 기준입니다. 최종 배정수량이 없거나 최초보다 작으면(표 오기) 최초 배정수량을 씁니다.
            base = f_qty if f_qty and f_qty >= alloc else alloc
            if alloc and unit_ok(qty):
                out["retail_ratio"] = round(qty / base, 2)
                out["retail_count"] = int(cnt) if cnt else None
            elif alloc and unit_ok(cnt):
                # 건수·수량 칸이 서로 바뀌어 기재된 공시: 금액으로 확인되는 칸을 청약수량으로 씁니다.
                out["retail_ratio"] = round(cnt / alloc, 2)   # 칸이 바뀐 서식은 최종 배정 칸도 믿기 어려워 최초 배정 기준
                out["retail_count"] = int(v[6]) if v[6] else None
                out["retail_evidence"] += " (건수·수량 칸 바뀜, 금액으로 확인)"
            else:
                out["retail_evidence"] += " (청약수량이 금액과 맞지 않아 비움)"
    return out


# ---------------------------------------------------------------- 수요예측 기일
# 증권신고서(정정 포함) '공모일정' 표: "수요예측 일시 | [국내 |] 2025년 04월 17일(목) ~ [2025년] 04월 23일(수)".
# [발행조건확정] 신고서에는 이 표가 없으므로 확정 직전의 신고서에서 읽습니다.
SCHEDULE_VERSION = 10   # 10: 정정 전 구간 제외, 청약기일 납입기일 추출 / 9: 일자 공백에 줄바꿈·NBSP 포함 / 8: 수요예측 종료일 월 생략·일자 공백 / 7: 단수평가·재평가 / 6: 사업의 개요 / 5: 원문 인코딩(cp949)·공시 뷰어 대체 / 2: 상장 시장·기술특례 구분 / 3: 기술평가 등급·평가기관 / 4: 이익미실현 경로
_DATE = r"(\d{4})\s*(?:년|[.\-/])\s*(\d{1,2})\s*(?:월|[.\-/])\s*(\d{1,2})\s*일?"
_DEMAND = re.compile(
    r"수요\s*예측\s*(?:접수\s*)?(?:실시|일시|일자|기간|기일|일정|일)\s*(?:\([^)]{0,10}\))?\s*\|(?:\s*국내\s*\|)?\s*" + _DATE +
    r"(?:\s*\([^)]{0,4}\))?(?:\s*[~∼～\-–]\s*(?:(\d{4})\s*(?:년|[.\-/])\s*)?(?:(\d{1,2})\s*(?:월|[.\-/])\s*)?(\d{1,2})\s*일?)?")


_AMEND_BEFORE = re.compile(r"\(\s*주\s*\d+\s*\)\s*정정\s*전.*?(?=\(\s*주\s*\d+\s*\)\s*정정\s*후)", re.S)


# 표지가 한 줄을 차지하는 다른 서식: "<주1> 정정 전", "(주 1)\n<정정 전>", "(주1)\n■ 정정 전", "[정정 전]"
_AMEND_MARK = r"^[ \t]*(?:[(<\[]?\s*주\s*\d+\s*[)>\]]?[ \t]*)?[■□●◆▶\-<\[(〈【 \t]*정정\s*%s[ \t]*[>\])〉】]*[ \t]*$"
_AMEND_BEFORE_LINE = re.compile("(?ms)" + _AMEND_MARK % "전" + ".*?(?=" + _AMEND_MARK % "후" + ")")


def strip_before_amendment(text: str) -> str:
    """정정신고서 앞머리의 '(주N) 정정 전 ... (주N) 정정 후' 쌍에서 정정 전 구간을 뺍니다.
    같은 항목(청약기일, 수요예측 일시 등)이 정정 전, 정정 후, 본문에 되풀이되므로 정정 전 값이 먼저 읽히는 일을 막습니다."""
    return _AMEND_BEFORE_LINE.sub("", _AMEND_BEFORE.sub("", text))


def _iso(y, mo, d):
    from datetime import date
    try:
        return date(int(y), int(mo), int(d)).isoformat()
    except ValueError:
        return None


# 종료일의 연·월은 생략되기도 합니다: "2026.08.26(수)~08.27(목)", "2016.09.21 ~ 22"
_DATE_END = r"(?:(\d{4})\s*(?:년|[.\-/])\s*)?(?:(\d{1,2})\s*(?:월|[.\-/])\s*)?(\d{1,2})(?!\d)\s*일?"
_SUB_RETAIL = re.compile(r"일반\s*청약자\s*청약일\s*[:：]\s*" + _DATE + r"[^~\d]{0,12}~\s*" + _DATE_END)
_DATE_RANGE = re.compile(_DATE + r"(?:[^~∼～\d]{0,12}[~∼～]\s*" + _DATE_END + r")?")
_SUB_TABLE = re.compile(r"청약\s*기일\s*\|\s*납입\s*기일\s*\|")
_PAY_SENT = re.compile(r"(?:주금\s*)?납입\s*(?:기일|일)\s*\(?\s*[:：]?\s*" + _DATE)


def _join_day(text: str) -> str:
    """"11월 3 0일"처럼 일자 숫자 사이에 낀 공백을 붙입니다."""
    return re.sub(r"(월\s*[1-3])[\s\u200b\ufeff]+(?=\d\s*일)", r"\1", text)


def _end_iso(y, mo, y2, mo2, d2):
    mo2 = mo2 or mo
    return _iso(y2 or (int(y) + 1 if int(mo2) < int(mo) else y), mo2, d2)


def _table_dates(chunk: str) -> list:
    """청약기일 표 다음 칸들의 날짜를 차례로. 기간 표기는 시작·종료 두 날짜로 풉니다."""
    out = []
    for x in _DATE_RANGE.finditer(chunk):
        out.append(_iso(x.group(1), x.group(2), x.group(3)))
        if x.group(6):
            out.append(_end_iso(x.group(1), x.group(2), x.group(4), x.group(5), x.group(6)))
    return [d for d in out if d]


def offer_dates_after(text: str, demand_end: str) -> dict | None:
    """수요예측 종료 뒤 21일 안에 시작하는 첫 청약 일정. 본문 표 일부에 옛 일정이 남은 신고서에서 씁니다."""
    from datetime import date
    end = date.fromisoformat(demand_end)
    for m in _SUB_TABLE.finditer(text):
        ds = _table_dates(text[m.end():m.end() + 400])
        if len(ds) >= 3 and 0 < (date.fromisoformat(ds[0]) - end).days <= 21 and ds[0] <= ds[1] <= ds[2]:
            return {"sub_start": ds[0], "sub_end": ds[1], "pay_dt": ds[2]}
    return None


def extract_offer_dates(text: str) -> dict:
    """청약기일(일반청약자)과 납입기일을 원문에서 읽습니다. 정정 전 구간은 이미 뺀 텍스트를 받습니다."""
    out = {"sub_start": None, "sub_end": None, "pay_dt": None}
    m = _SUB_RETAIL.search(text)
    if m:
        out["sub_start"] = _iso(m.group(1), m.group(2), m.group(3))
        out["sub_end"] = _end_iso(m.group(1), m.group(2), m.group(4), m.group(5), m.group(6))
    t = _SUB_TABLE.search(text)
    if t:  # 표 머리 '청약기일 | 납입기일 | ...' 다음 칸 순서: 청약기간, 납입기일
        dates = _table_dates(text[t.end():t.end() + 400])
        if len(dates) >= 3:
            if not out["sub_start"]:
                out["sub_start"], out["sub_end"] = dates[0], dates[1]
            out["pay_dt"] = dates[2]
        elif len(dates) == 2 and not out["sub_start"]:
            out["sub_start"], out["sub_end"] = dates[0], dates[0]
            out["pay_dt"] = dates[1]
    if not out["pay_dt"]:
        m2 = _PAY_SENT.search(text)
        if m2:
            out["pay_dt"] = _iso(m2.group(1), m2.group(2), m2.group(3))
    return out


def extract_schedule(text: str) -> dict:
    """수요예측 시작·종료일. 못 찾으면 None 값과 status=no_match."""
    from datetime import date
    found = []
    # 원문 표에 "11월 3 0일"처럼 일자 숫자 사이에 공백이 끼는 경우가 있어 붙여 읽습니다
    text = re.sub(r"(?<!\d)([1-3])[\s\u200b\ufeff]+(?=\d\s*일)", r"\1", text)
    full = text
    text = strip_before_amendment(text)   # 정정 전 값이 먼저 읽히지 않게 정정 후와 본문만 남깁니다
    offer = extract_offer_dates(text)
    for m in _DEMAND.finditer(text):
        y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
        try:
            start = date(y, mo, d)
            if m.group(6):
                # 종료일에 월이 없으면("~ 28일") 시작월, 일자가 시작일보다 작으면 다음 달로 봅니다
                em = int(m.group(5)) if m.group(5) else (mo if int(m.group(6)) >= d else mo % 12 + 1)
                ey = int(m.group(4)) if m.group(4) and int(m.group(4)) >= y else (y + 1 if em < mo else y)   # 연말연초 오기("2024.1.8 ~ 2023.1.12") 보정
                end = date(ey, em, int(m.group(6)))
            else:
                end = start
        except ValueError:
            continue
        if not (0 <= (end - start).days <= 31):
            continue
        found.append((start, end, m))
    if not found:
        return {"demand_start": None, "demand_end": None, "demand_evidence": None, "status": "no_match", **offer}
    # 일정 변경 정정신고서는 '정정 전 | 정정 후' 표에 옛 일정이 먼저 나옵니다. 본문에 되풀이되는
    # (가장 자주 나온) 일정을 쓰고, 같으면 더 늦은 일정(정정 후)을 씁니다.
    freq = {}
    for st, en, _ in found:
        freq[(st, en)] = freq.get((st, en), 0) + 1
    st, en = max(freq, key=lambda k: (freq[k], k[0]))
    m = [x for x in found if (x[0], x[1]) == (st, en)][-1][2]
    if offer["sub_start"] and offer["sub_start"] <= en.isoformat():   # 청약이 수요예측보다 앞서면 옛 일정을 읽은 것
        offer = offer_dates_after(text, en.isoformat()) or offer_dates_after(full, en.isoformat()) or offer
    return {"demand_start": st.isoformat(), "demand_end": en.isoformat(),
            "demand_evidence": _evidence(text, m), "status": "ok", **offer}


# ---------------------------------------------------------------- 상장 시장·기술특례 구분
# 신고서에는 「코스닥시장 상장규정」 인용(기술성장기업 의무보유 1년 등)이 거의 모든 건에 들어 있으므로,
# '기술성장기업' 단어 자체가 아니라 회사가 자신의 상장 경로를 밝힌 문장만 근거로 삼습니다.
_MKT_KQ = re.compile(r"코스닥\s*시장")
_MKT_KS = re.compile(r"유가증권\s*시장")
_TECH_RULES = [   # (경로, 패턴) — 앞의 것이 우선
    ("성장성 추천", re.compile(r"(?:상장\s*주선인|대표\s*주관\s*회사|주관\s*회사)(?:의|가|으로부터|로부터)?\s*[^|.]{0,30}?성장성\s*추천[^|.]{0,40}?(?:받|통해|적용|활용|이용)"
                               r"|성장성\s*추천\s*(?:특례|제도|요건)?\s*(?:을|를|에\s*의해|에\s*따라)?\s*(?:적용|받아|받은|통해|활용|이용)\s*[^|.]{0,40}?상장")),
    ("기술평가", re.compile(r"기술\s*성장\s*기업\s*(?:에\s*대한\s*|의\s*)?(?:상장\s*)?특례\s*(?:를|을)?\s*(?:적용|활용|이용)"
                            r"|기술\s*성장\s*특례\s*(?:를|을)?\s*(?:적용|활용|이용)"
                            r"|전문\s*평가\s*기관[^|]{0,250}?(?:AA|A|BBB)\s*등급"
                            r"|당사(?:는|가)\s*[^.|]{0,40}?기술\s*특례")),
]
_TECH_WEAK = re.compile(r"기술\s*특례\s*상장\s*기업[^|]{0,40}?(?:평가액|할인율|공모가)|특례\s*상장\s*기업\s*\(\s*기술\s*특례")
_TECH_NEG = re.compile(r"일반\s*상장\s*법인의?\s*(?:희망\s*공모가\s*)?(?:평가액|공모가)\s*대비\s*할인율")
# 이익미실현(테슬라) 요건: 기술특례가 아니므로 코스닥 일반으로 두고 경로만 따로 기록합니다.
_UNPROFIT = re.compile(r"이익\s*미실현\s*기업\s*(?:의\s*)?(?:상장\s*)?(?:요건|특례)[^.|]{0,40}?(?:적용|받)"
                       r"|당사는\s*(?:[^.|]{0,20})?이익\s*미실현\s*기업으로서"
                       r"|\(\s*이익\s*미실현\s*기업의\s*상장\s*\)\s*에\s*관한\s*요건을\s*적용")
_BIZMODEL = re.compile(r"사업\s*모델\s*(?:특례|평가)")


_GRADE = r"(AAA|AA|A|BBB|BB|B)(?![A-Za-z])"
_ANCHOR = re.compile(r"전문\s*평가|기술\s*평가|평가\s*기관")
_ORG = r"(?:\d\s*개\s*)?(?:사|기관)"
_RATING_PATS = [   # (형태, 패턴) — 두 기관 등급을 먼저, 한 등급(단수평가 등)은 마지막에
    ("pair", re.compile(_GRADE + r"\s*등급\s*(?:을|를)?\s*,?\s*(?:다른|나머지)\s*" + _ORG + r"\s*(?:에게|에|으로부터|로부터)?\s*" + _GRADE + r"\s*등급")),
    ("pair", re.compile(r"(?:각각\s*)?" + _GRADE + r"\s*(?:등급)?\s*(?:,|및|과|와|/)\s*" + _GRADE + r"\s*등급")),
    ("both", re.compile(r"(?:2\s*개\s*(?:사|기관)\s*(?:모두)?\s*(?:에게|으로부터|로부터)?\s*(?:모두\s*)?|모두\s*(?:로부터\s*)?)" + _GRADE + r"\s*등급")),
    ("single", re.compile(_GRADE + r"\s*등급\s*(?:을|를|의)")),
]
_RATING = _RATING_PATS[1][1]   # 하위 호환용


_AGENCIES = ("기술보증기금", "나이스디앤비", "NICE디앤비", "한국기술신용평가", "한국평가데이터", "한국기업데이터", "이크레더블",
             "한국산업기술기획평가원", "한국과학기술정보연구원", "한국보건산업진흥원", "한국발명진흥회", "정보통신산업진흥원",
             "한국생명공학연구원", "농업기술실용화재단", "한국농업기술진흥원", "해양수산과학기술진흥원", "한국에너지기술평가원",
             "연구개발특구진흥재단", "한국환경산업기술원", "한국방송통신전파진흥원", "SCI평가정보", "나이스평가정보",
             "한국건설기술연구원", "한국식품연구원", "정보통신기획평가원", "한국콘텐츠진흥원", "한국로봇산업진흥원",
             "NICE평가정보", "한국산업기술진흥원", "정보통신정책연구원", "한국인터넷진흥원", "한국과학기술연구원")


# 단수평가(1개 기관 A 이상으로 요건 충족: 코넥스 상장법인·시장평가 우수기업·소부장 전문기업 등)와 재평가
_SINGLE_EVAL = [
    re.compile(r"(?:1\s*개|한\s*개|1\s*곳|한\s*곳)\s*(?:의)?\s*(?:전문\s*)?평가\s*기관[^.。|]{0,60}?" + _GRADE +
               r"\s*등급\s*(?:을|를)?\s*(?:받|획득|통보)"),
    re.compile(r"(?:전문\s*)?평가\s*기관\s*(?:1\s*곳|1\s*개(?:\s*기관)?|한\s*곳)[^.。|]{0,60}?" + _GRADE +
               r"\s*등급\s*(?:을|를)?\s*(?:받|획득|통보)"),
    re.compile(r"단수\s*(?:기술\s*)?평가[^.。|]{0,80}?" + _GRADE + r"\s*등급\s*(?:을|를)?\s*(?:받|획득|통보)"),
]
_REEVAL = re.compile(r"재\s*평가[^.。|]{0,150}?" + _GRADE + r"\s*(?:등급)?\s*(?:,|및|과|와|/)\s*" + _GRADE +
                     r"\s*등급\s*(?:을|를)?\s*(?:획득|받|통보)")
_SINGLE_BASIS = (("코넥스", r"코넥스"), ("시장평가 우수기업", r"시장\s*평가\s*우수"),
                 ("소부장 전문기업", r"소재\s*[·ㆍ,]?\s*부품\s*[·ㆍ,]?\s*장비|소부장"))


def _tech_mode(text: str):
    """(방식, 등급, 위치): 단수평가면 ('단수평가(근거)', 'A', pos), 재평가면 ('재평가', 'A, A', pos)."""
    m = _REEVAL.search(text)
    if m:
        return "재평가", f"{m.group(1)}, {m.group(2)}", m.start()
    for p in _SINGLE_EVAL:
        m = p.search(text)
        if m:
            win = text[max(0, m.start() - 400): m.end() + 200]
            basis = next((k for k, pat in _SINGLE_BASIS if re.search(pat, win)), None)
            return ("단수평가(" + basis + ")" if basis else "단수평가"), m.group(1), m.start()
    return None, None, None


def extract_rating(text: str) -> dict:
    """기술평가 특례: 전문평가기관 등급(예: 'A, BBB', 단수평가는 'A')과 평가기관. 신용평가 등급은 제외합니다.
    재평가를 받은 경우 재평가 등급을, 단수평가로 요건을 채운 경우 그 방식(tech_mode)을 함께 돌려줍니다."""
    mode, mgrades, mpos = _tech_mode(text)
    base = _extract_rating(text)
    if mode == "재평가":
        out = _rating_out(text, mpos, mpos + 200, mgrades)
        out["tech_mode"] = "재평가"
        return out
    if mode:
        g = [x.strip() for x in (base["tech_grades"] or "").split(",") if x.strip()]
        two_orgs = len([x for x in (base.get("tech_agencies") or "").split(",") if x.strip()]) >= 2
        # 두 기관(기관명 둘)이 매긴 등급에 단수평가 등급이 들어 있을 때만 둘 다 둡니다(예: A·BB 중 A로 충족)
        if mgrades not in g or len(g) < 2 or not two_orgs:
            base = _rating_out(text, mpos, mpos + 200, mgrades)
        base["tech_mode"] = mode
        return base
    base["tech_mode"] = None
    return base


def _extract_rating(text: str) -> dict:
    single = None
    for a in _ANCHOR.finditer(text):
        win = text[a.start():a.start() + 360]
        flat = win.replace(" ", "")
        if "신용평가등급" in flat or "신용등급" in flat or "채무불이행" in flat:
            continue
        for kind, pat in _RATING_PATS:
            m = pat.search(win)
            if not m:
                continue
            g = [x for x in m.groups() if x]
            if re.match(r"\s*(?:이상|이상의|이상을)", win[m.end():m.end() + 6]) or (
                    kind == "both" and "이상" in win[m.end():m.end() + 22]):
                continue          # 'A등급 및 BBB등급 이상' 같은 요건 설명은 받은 등급이 아님
            if kind == "single":
                if single is None:
                    single = (a.start() + m.start(), a.start() + m.end(), g[0], a.start())
                continue
            grades = [g[0], g[0]] if kind == "both" else g[:2]
            return _rating_out(text, a.start(), a.start() + m.end(), ", ".join(grades))
    if single:
        return _rating_out(text, single[3], single[1], single[2])
    return {"tech_grades": None, "tech_agencies": None, "rating_evidence": None}


def _rating_out(text: str, start: int, end: int, grades: str) -> dict:
    ctx = text[max(0, start - 200):end]
    found = sorted((ctx.find(a), a) for a in _AGENCIES if a in ctx)
    names = []
    for _, a in found:
        if a not in names:
            names.append(a)
    ev = re.sub(r"\s+", " ", text[start:end]).strip()
    return {"tech_grades": grades, "tech_agencies": ", ".join(names[:2]) or None, "rating_evidence": ev[:300]}


def extract_profile(text: str) -> dict:
    """상장 시장(KOSDAQ/KOSPI)과 코스닥 기술특례(기술성장기업) 여부를 근거 문구와 함께 돌려줍니다."""
    kq, ks = len(_MKT_KQ.findall(text)), len(_MKT_KS.findall(text))
    market = None
    if kq or ks:
        market = "KOSPI" if ks > kq else "KOSDAQ"
    hints = {k: len(re.findall(v, text)) for k, v in (
        ("기술성장기업", r"기술\s*성장\s*기업"), ("기술특례", r"기술\s*특례"), ("성장성추천", r"성장성\s*추천"),
        ("전문평가기관", r"전문\s*평가\s*기관"), ("특례상장기업", r"특례\s*상장\s*기업"), ("일반상장법인", r"일반\s*상장\s*법인"),
        ("이익미실현", r"이익\s*미실현"))}
    out = {"market": market, "market_evidence": f"'코스닥시장' {kq}회, '유가증권시장' {ks}회" if market else None,
           "tech_track": None, "tech_evidence": None, "tech_grades": None, "tech_agencies": None, "tech_mode": None,
           "alt_route": None,
           "tech_hints": ", ".join(f"{k} {v}" for k, v in hints.items() if v) or None}
    if market != "KOSDAQ" or re.search(r"기업\s*인수\s*목적", text[:3000]):
        return out
    rating = extract_rating(text)
    out.update(tech_grades=rating["tech_grades"], tech_agencies=rating["tech_agencies"], tech_mode=rating.get("tech_mode"))
    for track, pat in _TECH_RULES:
        m = pat.search(text)
        if m:
            if track == "기술평가" and _BIZMODEL.search(text[max(0, m.start() - 300):m.end() + 300]):
                track = "사업모델"
            out.update(tech_track=track, tech_evidence=_evidence(text, m))
            return out
    if rating["tech_grades"]:   # 경로 서술은 못 찾았지만 전문평가기관 등급이 있으면 기술평가 특례
        out.update(tech_track="기술평가", tech_evidence=rating["rating_evidence"])
        return out
    m = _UNPROFIT.search(text)
    if m:
        out.update(alt_route="이익미실현", tech_evidence=_evidence(text, m))
        return out
    m = _TECH_WEAK.search(text)
    if m and not _TECH_NEG.search(text):
        out.update(tech_track="기술특례(추정)", tech_evidence=_evidence(text, m) + " [공모가 할인율 비교군 기준]")
    return out


# ---------------------------------------------------------------- 사업의 개요
# '제2부 발행인에 관한 사항 - II. 사업의 내용 - 1. 사업의 개요'의 서술 문단을 읽습니다. 목차·참조 문구와
# 용어 해설 표(셀 구분자 '|')는 건너뛰고, 요약용 원문(최대 1,500자)과 화면용 발췌(2~3문장)를 돌려줍니다.
_BIZ_HEAD = re.compile(r"(?:\d\s*\.\s*)?사업의\s*개요|(?:[ⅡII]+\s*\.\s*)?사업의\s*내용|회사의\s*현황")
_SENT_END = re.compile(r"(?<=니다)\.\s*|(?<=[다음함됨])\.(?=\s|$)")
_SUBJ = re.compile(r"(?:당\s?사|동사|본사|㈜\s?[^\s은는]{1,20}|\(주\)\s?[^\s은는]{1,20}|[가-힣A-Za-z0-9]{2,20}\s?주식회사)(?:는|은)\s")
_INTRO = re.compile(r"설립|기업입니다|회사입니다|업체입니다|영위|전문|개발|생산|제조|공급|제공|판매")


def _narrative(seg: str, limit: int) -> str:
    """서술 문장만: 표 칸(|)·용어 해설(종결어미 없는 줄)·각주는 버립니다."""
    out = []
    for line in seg.split("\n"):
        line = line.strip()
        if not line or line.count("|") >= 2 or "니다" not in line:
            continue
        if re.match(r"^\(?\s*(?:주\s*\d|단위|출처|※)", line):
            continue
        out.append(line.replace(" |", "").strip())
        if sum(len(x) for x in out) >= limit:
            break
    return " ".join(out)[:limit]


def extract_business(text: str) -> dict:
    """'사업의 개요' 서술에서 요약용 원문(최대 1,500자)과 화면용 발췌(2~3문장)."""
    cands = []
    for m in _BIZ_HEAD.finditer(text):
        body = _narrative(text[m.end():m.end() + 8000], 1800)
        if len(re.findall(r"[가-힣]{2,}", body)) < 12:
            continue
        sm = _SUBJ.search(body)
        # 회사가 주어인 소개 문장('당사는 … 설립/영위/개발…')으로 시작하는 문단을 우선합니다.
        good = sm is not None and sm.start() < 500 and _INTRO.search(body[sm.start():sm.start() + 200]) is not None
        numbered = text[max(0, m.start() - 3):m.start() + 2].strip()[:1].isdigit() or bool(re.match(r"\d", m.group(0)))
        cands.append(((0 if good else 1, 0 if numbered else 1, -len(body)), body, sm.start() if good else 0))
    if not cands:
        return {"biz_text": None, "biz_excerpt": None}
    cands.sort(key=lambda c: c[0])
    _, body, start = cands[0]
    body = body[start:][:1500]
    sents = [x.strip() for x in _SENT_END.split(body) if x and x.strip()]
    excerpt = ""
    for x in sents:
        x = x.rstrip(".") + "."
        if excerpt and len(excerpt) + len(x) > 330:
            break
        excerpt += x + " "
        if excerpt.count(". ") >= 3:
            break
    return {"biz_text": body, "biz_excerpt": excerpt.strip() or None}


def extract_listing_info(text: str) -> dict:
    """확정 전 신고서 한 건에서 읽는 값: 수요예측 기일 + 상장 시장·기술특례 + 사업의 개요."""
    return {**extract_schedule(text), **extract_profile(text), **extract_business(text)}


# ---------------------------------------------------------------- 공모가 산정(밸류에이션)
VAL_VERSION = 4
_VAL_METHODS = ("EV/EBITDA", "EV/Sales", "PER", "PSR", "PBR", "DCF")
_VM = r"(EV\s*/\s*EBITDA|EV\s*/\s*Sales|PER|PSR|PBR|P/E|DCF)"


def _flat(text: str) -> str:
    return re.sub(r"\s*\n\s*", " ", text)


def _method_norm(m: str) -> str:
    m = re.sub(r"\s+", "", m)
    return {"P/E": "PER"}.get(m, m)


def extract_valuation(text: str) -> dict:
    """증권신고서 '공모가격에 대한 의견'에서 평가방법·적용 배수·주당 평가가액·할인율·이익 기준을 읽습니다.

    정정 신고서는 '정정 전/정정 후'가 이어 나오므로 같은 항목은 마지막(정정 후) 값을 씁니다.
    """
    t = _flat(text)
    out = {"method": None, "multiple": None, "value": None, "disc_low": None, "disc_high": None,
           "basis": None, "pv_rate": None, "peers_n": None, "evidence": None}
    ev = []
    m = list(re.finditer(r"\[\s*" + _VM + r"\s*(?:배수)?\s*에\s*의한", t))
    if m:
        out["method"] = _method_norm(m[-1].group(1))
    mm = list(re.finditer(r"적용\s*" + _VM + r"\s*(?:\(\s*배\s*\))?\s*(?:거래\s*)?(?:배수|멀티플)?\s*(?:\(\s*배\s*\))?\s*\|\s*"
                          r"(?:(?:\(?[A-Z]\)?|평균|적용|산술평균)\s*\|\s*)?([\d,]+(?:\.\d+)?)\s*(?:배|[xX])?\s*\|", t))
    if not mm:   # '평균 PER(배) (B) | 21.70', '평균 EV/EBITDA Multiple | 11.64', '평균 PER(26.68배)'
        mm = list(re.finditer(r"평균\s*" + _VM + r"\s*(?:Multiple|멀티플|배수)?\s*(?:\(\s*배\s*\))?\s*(?:\(?[A-Z]\)?|\(?주\s*\d\)?)?\s*"
                              r"(?:\|\s*|\(\s*)([\d,]+(?:\.\d+)?)\s*(?:배|[xX])?\s*[|)]", t))
    if mm:
        # 참고용(조정 실적·연환산 등) 배수가 뒤에 붙는 서식이 있어 가장 자주 나온 값을 씁니다(같으면 앞의 것).
        vals = []
        for x in mm:
            try:
                v = float(x.group(2).replace(",", ""))
            except ValueError:
                continue
            if 0 < v < 1000:
                vals.append((v, x))
        if vals:
            freq = {}
            for v, _ in vals:
                freq[v] = freq.get(v, 0) + 1
            top = max(freq.values())
            v, x = [vx for vx in vals if freq[vx[0]] == top][0]
            out["multiple"] = round(v, 2)
            out["method"] = out["method"] or _method_norm(x.group(1))
            ev.append(re.sub(r"\s+", " ", x.group(0))[:80])
    if not out["method"]:
        cnt = {k: len(re.findall(r"(?<![A-Za-z])" + re.escape(k) + r"(?![A-Za-z])", t)) for k in _VAL_METHODS}
        best = max(cnt, key=cnt.get)
        if cnt[best] >= 3:
            out["method"] = best
    vv = list(re.finditer(r"주당\s*평가\s*가액\s*(?:\([^)|]{0,20}\))?\s*\|\s*(?:\(?[A-Z]\)?\s*=?[^|]{0,30}\|\s*)?([\d,]{3,})\s*(?:원\s*)?(?=\||$)", t))
    if vv:
        out["value"] = int(vv[-1].group(1).replace(",", ""))
        ev.append(re.sub(r"\s+", " ", vv[-1].group(0))[:80])
    dd = list(re.finditer(r"([\d.]+)\s*%\s*~\s*([\d.]+)\s*%\s*의\s*할인율", t))
    if not dd:
        dd = list(re.finditer(r"평가액\s*대비\s*할인율\s*\|\s*([\d.]+)\s*%\s*~\s*([\d.]+)\s*%", t))
    if dd:
        a, b = float(dd[-1].group(1)), float(dd[-1].group(2))
        if 0 <= a < 100 and 0 <= b < 100:
            out["disc_low"], out["disc_high"] = min(a, b), max(a, b)
            ev.append(re.sub(r"\s+", " ", dd[-1].group(0))[:80])
    fb = re.search(r"(20\d\d)\s*년\s*(?:예상|추정)\s*(당기순이익|순이익|EBITDA|영업이익|매출액)", t)
    if fb:
        out["basis"] = f"{fb.group(1)}년 추정 {fb.group(2)}"
        pr = re.search(r"연\s*할인율\s*\|\s*([\d.]+)\s*%", t) or \
            re.search(r"(?<![~\d.])\s([\d.]+)\s*%\s*의\s*(?:연\s*)?현가\s*할인율", t) or \
            re.search(r"연\s*([\d.]+)\s*%\s*(?:의\s*)?(?:할인율|할인률)", t)
        if pr:
            try:
                out["pv_rate"] = float(pr.group(1))
            except ValueError:
                pass
    else:
        lb = re.search(r"(20\d\d)\s*년\s*(\d분기|반기|[1-4]Q)?\s*(?:말)?\s*(?:기준)?\s*(?:직전\s*12개월|최근\s*4개\s*분기)?\s*\(?(LTM)\)?", t)
        if lb:
            out["basis"] = (lb.group(1) + "년 " + (lb.group(2) or "") + " LTM").replace("  ", " ")
        else:
            ab = re.search(r"적용\s*(당기순이익|순이익|EBITDA|매출액)[^|]{0,20}?(20\d\d)\s*년", t)
            if ab:
                out["basis"] = f"{ab.group(2)}년 {ab.group(1)}"
    pn = re.search(r"최종\s*(?:선정된\s*)?(?:비교\s*기업|비교\s*대상\s*회사|비교\s*회사|유사\s*회사|유사\s*기업)\s*[-:]?\s*(?:총\s*)?(\d{1,2})\s*개\s*사", t) or \
        re.search(r"최종\s*(?:선정된\s*)?(\d{1,2})\s*개\s*(?:비교\s*기업|비교\s*회사|유사\s*회사|유사\s*기업)", t)
    if pn:
        out["peers_n"] = int(pn.group(1))
    out["peers"] = extract_peers(t)
    if out["peers"]:
        out["peers_n"] = len(out["peers"])
    out["evidence"] = " | ".join(ev) or None
    return out


def reconcile_valuation(text: str, v: dict, low: int | None, high: int | None) -> dict:
    """평가가액 × (1 − 할인율)이 희망 밴드와 5% 넘게 어긋나면, 원문의 다른 평가가액·할인율 후보 중 밴드 양 끝과
    1.5% 안에서 맞는 조합으로 바꿉니다(총액, 다른 회사, 참고용 재산정 값을 읽은 경우). 평가가액 뒤 600자 안에 그 할인율이
    적힌 조합만 보고, 여러 개면 원문에 더 자주 나온 쪽을 씁니다. 맞는 조합이 없으면 그대로 둡니다."""
    val, dl = v.get("value"), v.get("disc_low")
    if not (low and high and val) or (dl is not None and abs(val * (1 - dl / 100) - high) <= high * 0.05):
        return v
    t, vals, discs = _flat(text), {}, {}
    for m in re.finditer(r"(\d{1,2}(?:\.\d+)?)\s*%\s*[~∼～]\s*(\d{1,2}(?:\.\d+)?)\s*%", t):
        k = tuple(sorted((float(m.group(1)), float(m.group(2)))))
        if k[0] < k[1]:
            discs.setdefault(k, []).append(m.start())
    for m in re.finditer(r"(?<![\d.,])\d{1,3}(?:,\d{3})+(?![\d,]|\.\d)", t):
        x = int(m.group().replace(",", ""))
        if high < x < high * 6:
            vals.setdefault(x, []).append(m.start())
    fit = [(len(discs[d]) + len(vals[x]), x == val, d[0] == dl, x, d) for d in discs for x in vals
           if abs(x * (1 - d[0] / 100) - high) <= high * 0.015 and abs(x * (1 - d[1] / 100) - low) <= low * 0.015
           and any(0 < j - i <= 600 for i in vals[x] for j in discs[d])]
    if not fit:
        return v
    *_, x, d = max(fit)
    return {**v, "value": x, "disc_low": d[0], "disc_high": d[1],
            "evidence": f"주당 평가가액 {x:,} | 할인율 {d[0]}%~{d[1]}% (희망 밴드로 확인)"}


_PEER_KIND = r"(?:비교\s*대상\s*회사|비교\s*기업|비교\s*회사|유사\s*기업|유사\s*회사)"
_PEER_BAD = re.compile(r"선정|기준|당사|동사|모집단|제외|평가|산업분류|사업내용|사업의|업종|이상|이하|요건|해당|\d+\s*개|^(?:기업|회사|업체)들?$")


_CORP_SUFFIX = re.compile(r"(?i)(?:inc|ltd|co|corp|corporation|llc|plc|s\.?a|n\.?v|ag|limited|co\.?\s*ltd|l\.?p)\.?")


def merge_corp_suffix(parts: list) -> list:
    """'Thermo Fisher Scientific, Inc.'처럼 쉼표 뒤 법인 형태 표기를 앞 이름에 붙입니다."""
    out = []
    for x in parts:
        if out and _CORP_SUFFIX.fullmatch(x.strip()):
            out[-1] = out[-1] + ", " + x.strip()
        else:
            out.append(x)
    return out


def clean_peers(names: list | None) -> list | None:
    """문장에서 함께 잡힌 앞말('…를 통해', '…바탕으로')·조사('의')를 떼고, 그래도 문장 조각이면 명단 전체를 버립니다."""
    if not names:
        return names
    out = []
    for x in merge_corp_suffix(list(names)):
        x = re.sub(r"^.*(?:통해|고려하여|바탕으로|경우|결과|적으로|기업인|회사인)\s+", "", x).strip()
        x = re.sub(r"(?<=[A-Za-z.)])\s*의$", "", x).strip()
        if not x or re.search(r"유사성|최종|고려하|\s및\s|^\d\)|선정|기준", x) or len(x) > 45:
            return None
        out.append(x)
    return out


def _peer_names(seg: str, n: int | None = None, trim_first: bool = False, and_split: bool = False) -> list | None:
    seg = re.sub(r"\[?\s*총\s*\d+\s*개\s*사\s*\]?", "", seg)
    sep = r"\s*,\s*|\s*、\s*" + (r"|\s+및\s+" if and_split else "")
    parts = merge_corp_suffix([x.strip(" ·\t") for x in re.split(sep, seg) if x.strip()])
    if n:
        parts = parts[-n:]
    if trim_first and parts:
        # 문장 속 나열('...충족하는 대웅제약, ...')의 첫 항목에서 앞 문장을 떼어냅니다.
        parts[0] = re.sub(r"^.*(?:는|은|을|를|한|된|인|여|서|며|해|과|및|결과|통해)\s+", "", parts[0])
    out = []
    for x in parts:
        x = re.sub(r"\(주\)|㈜|주식회사|\(\s*주\s*\)", "", x).strip(" ()")
        x = re.sub(r"\s*(?:를|을)?\s*포함\s*(?:하여|한|해)?$|\s*(?:등|를|을)$", "", x).strip()
        if re.fullmatch(r"[가-힣 ]+", x):
            x = x.replace(" ", "")
        if not x or len(x) > 40 or _PEER_BAD.search(x):
            return None
        out.append(x)
    if not out or (n and len(out) != n):
        return None
    return out


def extract_peers(t: str) -> list | None:
    """최종 비교기업(유사회사) 명단. 표('최종 비교대상회사 | A, B, C |'), 괄호('총 6개사(A, B, …)를 최종'),
    문장('A, B, C 총 3개사를 최종 비교기업으로') 서식을 읽고, 정정 전·후가 함께 있으면 가장 자주(같으면 뒤에) 나온 명단을 씁니다."""
    found = []
    for m in re.finditer(r"최종\s*" + _PEER_KIND + r"\s*(?:선정\s*결과)?\s*(?:-\s*총\s*(\d+)\s*개\s*사)?\s*\|\s*([^|]{2,500}?)\s*\|", t):
        nm = _peer_names(m.group(2), int(m.group(1)) if m.group(1) else None)
        if nm and (len(nm) > 1 or m.group(1)):
            found.append((m.start(), nm))
    # 선정 요약표의 최종 단계 행: '최종 유사기업 | 재무적 유사성 | … | 제주항공, 진에어, 티웨이항공[총 3개사] |'
    for m in re.finditer(r"최종\s*" + _PEER_KIND + r"\s*\|[^\[]{0,800}?\|\s*([^|\[]{2,300}?)\s*\[\s*총\s*(\d+)\s*개\s*사\s*\]", t):
        nm = _peer_names(m.group(1), int(m.group(2)))
        if nm:
            found.append((m.start(), nm))
    # 수를 밝히지 않은 문장: '충족하는 유비쿼스 및 코위버를 최종 비교기업으로', '최종적으로 화성산업, 동원개발, 서한 및 신원종합개발을 유사회사로 선정'
    for m in re.finditer(r"(?:충족하는|최종적으로)\s+([^.|]{2,300}?)\s*(?:을|를)\s*(?:최종\s*)?(?:비교|유사)\s*(?:기업|회사|대상\s*회사)(?:으로|로)\s*선정", t):
        nm = _peer_names(m.group(1), None, and_split=True)
        if nm and len(nm) >= 2 and not re.search(r"\d+\s*개", m.group(1)):
            found.append((m.start(), nm))
    for m in re.finditer(r"(\d{1,2})\s*개\s*(?:사|기업|회사)\s*\(\s*([^)]{2,500})\)\s*(?:를|을)?\s*(?:당사의\s*|동사의\s*)?최종", t):
        nm = _peer_names(m.group(2), int(m.group(1)))
        if nm:
            found.append((m.start(), nm))
    for m in re.finditer(r"((?:[^.|:]|\.(?=\s*,|\s*(?:총|등)?\s*\d{1,2}\s*개)){2,600}?)\s*(?:총|등)?\s*(\d{1,2})\s*개\s*(?:회)?\s*사\s*(?:를|을)?\s*(?:[^.|]{0,40}?)최종\s*(?:적으로\s*)?(?:선정된\s*)?" + _PEER_KIND, t):
        nm = _peer_names(m.group(1), int(m.group(2)), trim_first=True)
        if nm:
            found.append((m.start(), nm))
    if not found:
        return None
    freq = {}
    for _, nm in found:
        freq[tuple(nm)] = freq.get(tuple(nm), 0) + 1
    top = max(freq.values())
    best = [nm for _, nm in sorted(found) if freq[tuple(nm)] == top][-1]
    return clean_peers(best)
