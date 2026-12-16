"""「뉴스」 탭: 매체가 공개한 RSS에서 IPO 기사만 골라 docs/data/news.json 으로 저장합니다(토큰 없음).

  python3 tools/news_feed.py

- 결과: {"updated": ISO(KST), "sources": [...], "hot": [...], "items": [...]}
- 항목: {"id", "src", "t": "YYYY-MM-DDTHH:MM"(KST, 시각을 안 주는 매체는 날짜만), "cat", "title", "url", "d": 앞부분 짧게, "co": [[회사명, deal_id]]}
- 최근 KEEP_DAYS일 보관. 이전 파일과 합쳐 피드에서 밀려난 기사도 남깁니다. 기사 본문은 저장하지 않습니다.
- hot: 최근 HOT_H시간에 서로 다른 매체 2곳 이상이 다룬 소식을 매체 수 순으로 묶은 것(많이 다뤄지는 기사).
- 새 기사나 묶음 변화가 없으면 파일을 바꾸지 않습니다(빈 커밋 방지).
- 구글 뉴스 검색은 자동 수집을 제한하므로 쓰지 않습니다. 매체 추가는 FEEDS에 한 줄.
- 표준 라이브러리만 씁니다(GitHub Actions에서 실행).
"""
import email.utils
import hashlib
import html
import json
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from collections import defaultdict
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

KST = ZoneInfo("Asia/Seoul")
DOCS = Path(__file__).resolve().parent.parent / "docs" / "data"
OUT = DOCS / "news.json"
KEEP_DAYS, MAX_ITEMS = 30, 600
HOT_H, HOT_SRC, HOT_MAX = 72, 2, 10
LEAD = 140  # 기사 앞부분 길이

# 순서는 대표 기사를 고를 때의 우선순위이기도 합니다(IPO 전문성 순).
FEEDS = [
    ("더스탁", "https://www.the-stock.kr/rss/allArticle.xml"),
    ("인베스트조선", "https://www.investchosun.com/rss"),
    ("IB토마토", "https://www.ibtomato.com/rss"),
    ("비즈워치", "https://news.bizwatch.co.kr/rss"),
    ("연합인포맥스", "https://news.einfomax.co.kr/rss/allArticle.xml"),
    ("한국경제", "https://www.hankyung.com/feed/finance"),
    ("서울경제", "https://www.sedaily.com/rss/finance"),
    ("이데일리", "http://rss.edaily.co.kr/stock_news.xml"),
    ("조선비즈", "https://biz.chosun.com/arc/outboundfeeds/rss/category/stock/?outputType=xml"),
    ("파이낸셜뉴스", "https://www.fnnews.com/rss/r20/fn_realnews_stock.xml"),
    ("아시아경제", "https://www.asiae.co.kr/rss/stock.htm"),
    ("헤럴드경제", "https://biz.heraldcorp.com/rss/google/finance"),
    ("이투데이", "https://rss.etoday.co.kr/eto/market_news.xml"),
    ("연합뉴스", "https://www.yna.co.kr/rss/market.xml"),
    ("뉴시스", "https://www.newsis.com/RSS/bank.xml"),
    ("뉴스핌", "http://rss.newspim.com/news/category/105"),
    ("시사저널e", "https://www.sisajournal-e.com/rss/allArticle.xml"),
    ("블로터", "https://www.bloter.net/rss/allArticle.xml"),
    ("벤처스퀘어", "https://www.venturesquare.net/feed"),
    ("더바이오", "https://www.thebionews.net/rss/allArticle.xml"),
    ("히트뉴스", "https://www.hitnews.co.kr/rss/allArticle.xml"),
    ("메디파나뉴스", "https://www.medipana.com/rss/allArticle.xml"),
    ("팜뉴스", "https://www.pharmnews.com/rss/allArticle.xml"),
    ("바이오타임즈", "https://www.biotimes.co.kr/rss/allArticle.xml"),
]
RANK = {s: i for i, (s, _) in enumerate(FEEDS)}

# 제목만으로 IPO 기사인 낱말
CORE = re.compile(
    r"(?<![A-Za-z])IPO(?![A-Za-z])|기업공개|공모주|공모가|공모 ?시장|수요예측|일반 ?청약|청약 ?(?:경쟁률|흥행|미달|증거금)|예비심사|예심|증권신고서"
    r"|(?<!자)스팩|\bSPAC\b|새내기주|따따블|따블|(?:코스닥|코스피|증시|유가증권시장|나스닥|뉴욕증시) ?(?:입성|데뷔|상장(?!사|기업|폐지|법인|지수|종목))"
    r"|상장 ?(?:추진|철회|첫날|도전|예정|주관|예비|심사|준비|채비|재도전|시동|착수|절차|문턱|앞둔|임박|초읽기|연기|잔혹사)|(?:재|신규 ?)상장(?!지수)"
    r"|기술특례|기술성 ?평가|의무보유|보호예수|오버행|(?:상장|대표|공동) ?주관|주관사|구주매출|환매청구권|실권주|중복 ?상장", re.I)
# 앞부분에만 나와도 되는 낱말(진행 중인 딜의 회사명이 제목에 있을 때)
SUB = re.compile(r"공모|청약|상장|몸값|기업가치", re.I)
SUB_D = re.compile(r"(?<![A-Za-z])IPO(?![A-Za-z])|기업공개|수요예측|공모가|예비심사|공모 ?(?:철회|절차|일정)|철회신고서", re.I)
# IPO와 무관한 상장, 청약: ETF, 폐지, 증자 신주, 아파트
DROP = re.compile(
    r"\bET[FN]\b|상장지수|상장 ?폐지|상폐|거래 ?정지|관리종목|변경상장|추가상장|유상증자 ?청약|무상증자|아파트|분양|특별공급|\[(?:인사|부고|포토|채용|표)\]|시가총액 모니터"
    r"|리츠 ?청약|공모펀드|공모채|회사채|후순위채|영구채|신종자본증권|유동화|코인|가상자산|업비트|빗썸|인적분할|공모전|공모 ?사업|국민공모|작품 ?공모|후보 ?공모|사장 ?공모", re.I)
DROP_KEEP = re.compile(r"(?<![A-Za-z])IPO(?![A-Za-z])|기업공개|수요예측.*공모가|공모주", re.I)

# 분류: 위에서부터 먼저 맞는 것
RULES = [
    ("해외", r"나스닥|뉴욕증시|뉴욕거래소|\bNYSE\b|홍콩 ?(?:증시|상장|IPO)|오픈AI|스페이스X|앤스로픽|앤트로픽|미국 ?(?:증시 ?)?(?:상장|IPO)|미 ?증시|美 ?(?:증시|상장|IPO)|글로벌 IPO|중국 IPO|日 ?IPO|도쿄증시"),
    ("제도", r"거래소|금융위|금감원|금융당국|당국|제도|규정|규제|개정|의무화|가이드라인|중복 ?상장|퇴출|정책|법안|국회|코너스톤|심사 ?기준|요건|간담회"),
    ("증권사", r"(?:증권사|하우스)(?:들|별)?|주관 ?(?:실적|순위|1위|경쟁|시장|수수료)|IPO ?(?:부문|본부|조직|인력|하우스|수수료|명가|강자)|IB ?(?:부문|본부|사업부|조직)|리그 ?테이블|증권 ?주관|(?:NH|한투|미래|KB|삼성|대신|신한) ?주관|의무 ?인수|인수분|평가손실"),
    ("공모", r"신규 ?상장|매매 ?(?:거래|개시)|거래 ?개시|수요예측|공모가|청약|공모주|첫날|새내기|입성|데뷔|따블|철회|증권신고서|스팩|의무보유|보호예수|오버행|공모 ?시장|구주매출|실권주|환매청구권|IPO클립|IPO ?(?:한파|시장|죽)|바이오 IPO"),
    ("준비", r"예비심사|예심|기술성 ?평가|기술특례|주관사|주관|프리 ?IPO|추진|준비|채비|시동|도전|착수|투자 ?유치|내년|목표|청구"),
]
RULES = [(c, re.compile(p, re.I)) for c, p in RULES]


def classify(title, has_co=False):
    for c, rx in RULES:
        if has_co and c in ("제도", "증권사"):
            continue  # 진행 중인 딜 기사에 「거래소」 같은 말이 섞여도 딜 소식으로 봄
        if rx.search(title):
            return c
    return "준비"


def norm(s):
    return re.sub(r"[^0-9a-z가-힣]+", "", (s or "").lower())


def deal_names(data, today):
    """진행 중이거나 최근 상장, 철회한 회사: {이름: deal_id 또는 ""}. 예심 청구 건은 딜이 없으면 ""."""
    cut = (today - timedelta(days=180)).strftime("%Y-%m-%d")
    old = (today - timedelta(days=540)).strftime("%Y-%m-%d")
    out = {}

    def add(n, i):
        n = re.sub(r"^(?:\(주\)|주식회사)\s*|\s*(?:\(주\)|주식회사)$", "", (n or "").strip())
        if len(norm(n)) >= 2 and not out.get(n):
            out[n] = i or ""
    for d in sorted(data.get("deals", []) + data.get("approvals", []), key=lambda d: d.get("first_filing_dt") or "", reverse=True):
        if d.get("is_ipo_candidate") == 0:
            continue
        last = max(d.get(k) or "" for k in ("listing_dt", "withdrawn_dt", "latest_filing_dt", "first_filing_dt"))
        if d.get("status") in ("filed", "price_fixed", "approved", "upcoming") or last >= cut:
            for n in {d.get("corp_name"), (d.get("company") or {}).get("name") if isinstance(d.get("company"), dict) else d.get("company")}:
                add(n, d.get("deal_id"))
    for r in data.get("reviews", []):
        if re.search(r"재상장|분할", r.get("t") or ""):
            continue
        if (not r.get("d") and (r.get("f") or "") >= old) or (r.get("d") or "") >= cut:
            add(r.get("n"), r.get("id") if str(r.get("id") or "").find("kind_") < 0 else "")
    return out


def find_cos(title, names):
    """제목에 나온 회사. 두 글자 이름은 앞뒤가 한글, 영문이 아닐 때(조사는 허용)만 봅니다."""
    hit = []
    for n, i in names.items():
        tail = r"(?=$|[^0-9A-Za-z가-힣]|은|는|이|가|을|를|의|도|와|과|에|로|,)" if len(norm(n)) <= 3 else ""
        m = re.search(r"(?<![0-9A-Za-z가-힣])" + re.escape(n) + tail, title, re.I)
        if m:
            hit.append((m.start(), -len(n), n, i))
    hit.sort()
    out = []
    for pos, ln, n, i in hit:  # 긴 이름 안에 든 짧은 이름은 뺌
        if not any(n != o and n in o for o, _ in out):
            out.append([n, i])
    return out[:3]


def link_cos(x, names):
    """기사에 연결할 회사: 제목에서 찾고, 없으면 앞부분 첫머리(40자)에 나온 한 곳만."""
    return find_cos(x["title"], names) or find_cos(x.get("d", "")[:40], names)[:1]


def text(el):
    if el is None:
        return ""
    s = "".join(el.itertext())
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", html.unescape(s)))).strip()


def parse_date(s, link=""):
    """→ (KST 시각, 시각이 있는지). 날짜가 없으면 기사 주소의 /연/월/일/ 을 봅니다."""
    s = (s or "").strip()
    d = None
    if s:
        try:
            d = email.utils.parsedate_to_datetime(re.sub(r"^(\w{3}),(?=\S)", r"\1, ", s))
        except (TypeError, ValueError):
            for f in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M", "%Y-%m-%dT%H:%M:%S%z"):
                try:
                    d = datetime.strptime(s, f)
                    break
                except ValueError:
                    continue
    if d:
        return (d if d.tzinfo else d.replace(tzinfo=KST)).astimezone(KST), True
    m = re.search(r"/(20\d\d)/(\d\d)/(\d\d)/", link)
    return (datetime(int(m[1]), int(m[2]), int(m[3]), tzinfo=KST), False) if m else (None, False)


def lead(s, title=""):
    s = re.sub(r"^(?:\[[^\]]{1,40}\]|\([^)]{1,30}=[^)]{1,30}\)|[가-힣]{2,4} ?기자 ?=)\s*", "", s or "")
    s = re.sub(r"([.!?])(?=[가-힣“\"‘])", r"\1 ", s)
    if norm(s) == norm(title) or len(s) < 20:
        return ""
    return s if len(s) <= LEAD else s[:LEAD].rsplit(" ", 1)[0].rstrip(" ,.·") + "…"


def pick(src, title, link, date_s, desc, names, now):
    """IPO 기사이면 항목을, 아니면 None을 돌려줍니다."""
    title = re.sub(r"\s+", " ", title).strip()
    if not title or not re.match(r"https?://", link) or not re.search(r"[가-힣]", title):
        return None
    if DROP.search(title) and not DROP_KEEP.search(title):
        return None
    if "청약" in title and re.search(r"아파트|분양|견본주택|모델하우스", desc[:300]) and not DROP_KEEP.search(title):
        return None
    cos = find_cos(title, names)
    if not CORE.search(title) and not (cos and (SUB.search(title) or SUB_D.search(desc[:200]))):
        return None
    d, timed = parse_date(date_s, link)
    if d is None or d < now - timedelta(days=KEEP_DAYS) or d > now + timedelta(hours=1):
        return None
    ds = lead(desc, title)
    cos = link_cos({"title": title, "d": ds}, names)
    return {"id": hashlib.sha1(link.encode()).hexdigest()[:10], "src": src, "t": d.strftime("%Y-%m-%dT%H:%M" if timed else "%Y-%m-%d"),
            "cat": classify(title, bool(cos)), "title": title[:200], "url": link, **({"d": ds} if ds else {}), **({"co": cos} if cos else {})}


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (IPO Tracker news feed; +https://schung-pixel.github.io/kr-ipo-db/)"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read()


def collect(src, url, names, now):
    root = ET.fromstring(fetch(url).strip())
    out = []
    for it in root.iter("item"):
        x = pick(src, text(it.find("title")), text(it.find("link")), text(it.find("pubDate")), text(it.find("description")), names, now)
        if x:
            out.append(x)
    return out


GEN = set("상장 공모 코스닥 코스피 청약 일반청약 수요예측 공모가 공모주 시장 증시 기업 기업공개 추진 첫날 경쟁률 기록 확정 예비심사 심사 증권사 투자 올해 내년 이번 국내 주관사 주관 증권 철회 입성 도전 예정 희망 밴드".split())


def tokens(title):
    out = set()
    for w in re.findall(r"[가-힣A-Za-z]{2,}", title):
        w = re.sub(r"(으로|에서|에게|까지|부터|이며|했다|한다|에도|은|는|이|가|을|를|의|에|와|과|도|로)$", "", w)
        if len(w) >= 2 and w not in GEN:
            out.add(w)
    return out | {"#" + n for n in re.findall(r"\d+(?:\.\d+)?", title) if len(n) >= 2}


def hot(items, now):
    """같은 소식끼리 묶음: 같은 회사를 다루거나(한 회사 기사), 제목의 고유한 낱말이 3개 이상 겹치는 기사."""
    since = (now - timedelta(hours=HOT_H)).strftime("%Y-%m-%dT%H:%M")
    xs = [x for x in items if x["t"] >= since[:len(x["t"])]]
    par = {x["id"]: x["id"] for x in xs}

    def find(a):
        while par[a] != a:
            a = par[a]
        return a
    tk = {x["id"]: tokens(x["title"]) for x in xs}
    for i, a in enumerate(xs):
        for b in xs[i + 1:]:
            ca, cb = a.get("co") or [], b.get("co") or []
            if (ca and cb and ca[0][0] == cb[0][0] and len(ca) == len(cb) == 1) or len(tk[a["id"]] & tk[b["id"]]) >= 3:
                par[find(b["id"])] = find(a["id"])
    g = defaultdict(list)
    for x in xs:
        g[find(x["id"])].append(x)
    out = []
    for v in g.values():
        srcs = {x["src"] for x in v}
        if len(srcs) < HOT_SRC:
            continue
        v.sort(key=lambda x: (RANK.get(x["src"], 99), x["t"]))
        out.append({"n": len(srcs), "t": max(x["t"] for x in v), "ids": [x["id"] for x in v]})
    out.sort(key=lambda h: (h["n"], len(h["ids"]), h["t"]), reverse=True)
    return out[:HOT_MAX]


def merge(old, new, names):
    """보관분과 새 기사를 합치고, 같은 매체의 같은 제목은 하나만 남깁니다. 보관분의 회사 연결과 분류는 다시 계산합니다."""
    by = {}
    for x in old + new:
        by[x["id"]] = x
    seen, out = set(), []
    for x in sorted(by.values(), key=lambda x: (x["t"], x["id"]), reverse=True):
        k = (x["src"], norm(x["title"]))
        if k in seen or (DROP.search(x["title"]) and not DROP_KEEP.search(x["title"])):
            continue
        seen.add(k)
        cos = link_cos(x, names)
        x.pop("co", None)
        if cos:
            x["co"] = cos
        x["cat"] = classify(x["title"], bool(cos))
        out.append(x)
    return out


def main():
    now = datetime.now(KST)
    names = deal_names(json.loads((DOCS / "deals.json").read_text(encoding="utf-8")), now)
    try:
        prev = json.loads(OUT.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        prev = {}
    cut = (now - timedelta(days=KEEP_DAYS)).strftime("%Y-%m-%d")
    new, srcs = [], []
    for src, url in FEEDS:
        try:
            got = collect(src, url, names, now)
            srcs.append({"src": src, "ok": True})
            new += got
            print(f"{src}: {len(got)}건")
        except Exception as e:  # 한 매체가 실패해도 나머지는 반영
            srcs.append({"src": src, "ok": False})
            print(f"{src}: 실패 {str(e)[:120]}", file=sys.stderr)
    if not any(s["ok"] for s in srcs):
        print("모든 매체 수집 실패, 파일을 바꾸지 않습니다.", file=sys.stderr)
        return 1
    items = merge([x for x in prev.get("items", []) if x["t"] >= cut], new, names)[:MAX_ITEMS]
    data = {"updated": now.strftime("%Y-%m-%dT%H:%M+09:00"), "sources": srcs, "hot": hot(items, now), "items": items}
    if prev and all(prev.get(k) == data[k] for k in ("items", "hot")):
        print("새 기사 없음")
        return 0
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"저장 {len(items)}건, 많이 다뤄지는 기사 {len(data['hot'])}묶음")
    return 0


if __name__ == "__main__":
    sys.exit(main())
