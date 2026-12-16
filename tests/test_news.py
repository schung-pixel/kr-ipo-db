"""뉴스 수집: 기사 선별, 분류, 회사 연결, 날짜 해석, 묶음."""
import sys
import unittest
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "tools"))

import news_feed as nf  # noqa: E402

NOW = datetime(2026, 12, 17, 9, 0, tzinfo=nf.KST)
NAMES = {"제논": "D1", "다비오": "D2", "피지티": "D3", "무신사": "R1", "다비오랩스": "D4"}


def pick(title, desc="", date="Wed, 16 Dec 2026 10:00:00 +0900", link="https://a.kr/1", src="더스탁"):
    return nf.pick(src, title, link, date, desc, NAMES, NOW)


class NewsTest(unittest.TestCase):
    def test_pick(self):
        for t in ("제논, 일반청약 경쟁률 123.88대 1", "코스닥 예심 청구 임박, 남은 변수는 몸값", "IPO 한파에도 조직 키운 증권사들", "오픈AI, 내년 봄 상장 추진설"):
            self.assertIsNotNone(pick(t), t)
        for t in ("업비트·빗썸 '신규상장' 코인, 한달새 하락", "흥국화재, 후순위채 수요예측 미달", "KODEX 반도체 ETF 신규 상장", "OO기업 상장폐지 결정",
                  "삼성전자 주가 급등", "무신사의 '無신사' 마케팅"):
            self.assertIsNone(pick(t), t)

    def test_category(self):
        for t, c in (("제논, 공모가 8000원 확정", "공모"), ("원프레딕트, 기술성평가 통과", "준비"), ("거래소, 기술특례 심사 기준 개정", "제도"),
                     ("IPO 명가, 증권사 주관 경쟁", "증권사"), ("오픈AI, 내년 봄 상장 추진설", "해외"), ("다비오, 코스닥 신규 상장…18일부터 매매거래", "공모")):
            self.assertEqual(nf.classify(t), c, t)

    def test_company(self):
        self.assertEqual(nf.find_cos("제논, 일반청약", NAMES), [["제논", "D1"]])
        self.assertEqual(nf.find_cos("제논은 상장한다", NAMES), [["제논", "D1"]])
        self.assertEqual(nf.find_cos("크제논 상장", NAMES), [])
        self.assertEqual(nf.find_cos("다비오랩스 상장", NAMES), [["다비오랩스", "D4"]])
        self.assertEqual(pick("철회 대신 수요예측 다시", "소재 전문기업 피지티(PGT)가 공모 일정을 미뤘다. 회사는")["co"], [["피지티", "D3"]])

    def test_date(self):
        self.assertEqual(nf.parse_date("Wed,16 Dec 2026 19:50:37 +0900")[0].strftime("%m-%d %H:%M"), "12-16 19:50")
        self.assertEqual(nf.parse_date("Tue, 15 Dec 2026 09:15:19 GMT")[0].strftime("%m-%d %H:%M"), "12-15 18:15")
        d, timed = nf.parse_date("", "https://n.kr/article/market/2026/12/04/0021/")
        self.assertEqual((d.strftime("%Y-%m-%d"), timed), ("2026-12-04", False))
        self.assertIsNone(pick("제논 IPO", date="Wed, 01 Jul 2026 10:00:00 +0900"))
        self.assertIsNone(pick("제논 IPO", link="javascript:alert(1)"))

    def test_hot_and_merge(self):
        a = pick("제논, 일반청약 경쟁률 123대 1", link="https://a.kr/1")
        b = pick("제논, 공모가 8000원", link="https://b.kr/1", src="IB토마토")
        c = pick("다비오, 코스닥 입성", link="https://c.kr/1", src="이데일리")
        h = nf.hot([a, b, c], NOW)
        self.assertEqual([x["n"] for x in h], [2])
        self.assertEqual(set(h[0]["ids"]), {a["id"], b["id"]})
        dup = dict(a, id="other", url="https://a.kr/2")
        self.assertEqual(len(nf.merge([a, dup], [b], NAMES)), 2)


if __name__ == "__main__":
    unittest.main()
