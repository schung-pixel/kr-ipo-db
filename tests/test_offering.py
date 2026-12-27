import unittest

from collector import amend, offering

# 실제 신고서 원문(행 보존 텍스트) 형식을 줄여 만든 표본
FULL = """2. 공모방법
가. 공모주식의 배정내역
공모대상 | 주식수 | 배정비율 | 비고 |
우리사주조합 | 32,000주 | 1.6% | 우선배정 |
일반공모 | 1,968,000주 | 98.4% | - |
합계 | 2,000,000주 | 100.0% | - |
인수(주선)인 | 증권의 종류 | 인수수량 | 인수금액 | 인수대가 | 인수방법 |
대표 | 한국투자증권 | 보통주 | 2,000,000 | 32,000,000,000 | 1,648,000,000 | 총액인수 |
신주인수권에 관한 사항 |
행사대상증권 | 행사가격 | 행사기간 |
기명식 보통주 | 16,000 | - |
일반청약자 환매청구권 |
부여사유 | 행사가능 투자자 | 부여수량 | 행사기간 | 행사가격 |
- | - | - | - | - |
당사는 대표주관회사가 해당 신주인수권 200,000주에 관한 계약을 체결하였습니다.
상장주선인 한국투자증권㈜는 의무인수분 60,000주(10억원을 초과하는 경우 10억원에 해당하는 물량)를 인수합니다. 취득금액이 10억원을 초과하는 경우에는 10억원에 해당하는 수량
당사의 최대주주인 이병철 대표이사를 포함한 최대주주 등 지분율은 20.40%이며, IPO 공모 이후의 최대주주 등의 지분율은 17.16%로 예상됩니다.
나. 인수대가에 관한 사항
구분 | 대가수령자 | 금액 | 금액산정내역 | 대가수령시기 |
인수수수료 | 한국투자증권㈜ | 1,648,000,000원 | 인수금액의 5.0% | 주금납입기일로부터 5영업일 이내 |
한편, 인수수수료와는 별도로 대표주관회사에게 수요예측 결과 기여도 등을 감안하여 인수금액의 1.0% 이내에서 성과수수료를 지급할 수 있습니다.
"""
FIXED = """증권발행조건확정
4. 정정사유 : 공모가액 확정에 따른 기재사항 정정
(주1) 정정 후
인수인 | 증권의 종류 | 인수수량 | 인수금액 | 인수대가 | 인수방법 |
대표주관회사 | 한국투자증권 | 보통주 | 2,000,000 | 40,000,000,000 | 2,450,000,000 | 총액인수 |
한편, 발행회사는 인수금액의 1.0%에 해당하는 추가적인 성과수수료를 대표주관회사에게 지급합니다.
"""


class StructureTest(unittest.TestCase):
    def test_structure(self):
        st = offering.extract_structure(FULL, FIXED, offered=2_000_000, price=20_000, market="KOSDAQ")
        self.assertEqual(st["esop_ratio"], 1.6)
        self.assertEqual(st["putback"], {"granted": False, "reason": None})
        self.assertEqual(st["warrant"], {"granted": True, "shares": 200000, "ratio": 10.0})
        self.assertEqual(st["mandatory_acq"]["shares"], 50000)          # 확정가 2만원이면 10억원 상한으로 5만주
        self.assertEqual(st["mandatory_acq"]["amt"], 1_000_000_000)
        self.assertEqual(st["major_holder"]["before"], 20.4)
        self.assertEqual(st["major_holder"]["after"], 17.16)
        self.assertEqual(st["major_holder"]["type"], "개인")
        self.assertFalse(st["konex"])

    def test_fee(self):
        fee = offering.extract_fee(FULL, FIXED)
        self.assertEqual(fee["base_rate"], 5.0)
        self.assertEqual(fee["incentive_rate"], 1.0)
        self.assertEqual(fee["incentive_cond"], "지급")
        self.assertEqual(fee["total_consideration"], 2_450_000_000)
        eff = offering.effective_rate(fee, 40_000_000_000, 1_000_000_000, None)
        self.assertAlmostEqual(eff, 5.976, places=3)

    def test_fee_joint_share_is_not_rate(self):
        # 태석광학(20261215000287): 산정내역의 70%, 30%는 공동주관사별 인수비율이고 수수료율은 본문의 2.0%
        t = ("인수대가는 총 조달금액(공모금액 및 상장주선인의 의무인수금액을 합산한 금액)의 2.0%에 해당하는 금액입니다.\n"
             "인수수수료 | 신한투자증권㈜ | 558,998,811 | (인수수수료 887,299,700원 - 행정주관수수료 88,729,970원) × 70% = 558,998,811 | 3영업일 이내 | 인수비율 70% |\n"
             "인수수수료 | 대신증권㈜ | 239,570,919 | (인수수수료 887,299,700원 - 행정주관수수료 88,729,970원) × 30% = 239,570,919 | 3영업일 이내 | 인수비율 30% |\n")
        self.assertEqual(offering.extract_fee(t)["base_rate"], 2.0)

    def test_esop_none_and_mand_table(self):
        t = ("주2) | 우리사주조합에게 공모주식의 100분의 20의 범위에서 우선적으로 배정할 수 있으나, 금번 공모에서는 우리사주조합에 대한 우선배정을 진행하지 않습니다. |\n"
             "취득자 | 증권의 종류 | 취득수량 | 취득금액 | 비 고 |\n"
             "대신증권㈜ | 기명식보통주 | 20,000주 | 246,000,000원 | 코스닥시장 상장규정에 따른 상장주선인의 의무인수분 |\n"
             "삼성증권㈜ | 기명식보통주 | 10,000주 | 123,000,000원 |\n"
             "합계 | 30,000주 | 369,000,000원 | - |\n")
        st = offering.extract_structure(t, None, offered=1_000_000)
        self.assertEqual(st["esop_ratio"], 0.0)
        self.assertEqual(st["mandatory_acq"]["shares"], 30000)

    def test_holder_type(self):
        self.assertEqual(offering.holder_type("한앤코시멘트홀딩스 사모투자합자회사"), "PEF")
        self.assertEqual(offering.holder_type("케이비디지털플랫폼투자조합"), "FI")
        self.assertEqual(offering.holder_type("비씨카드㈜"), "법인")
        self.assertIsNone(offering.holder_type(None))


AMEND = """정 정 신 고 (보고)
3. 정정사항 |
항 목 | 정 정 전 | 정 정 후 |
수요예측일 | 2026년 11월 03일(화) ~ 2026년 11월 09일(월) | 2026년 11월 20일(금) ~ 2026년 11월 26일(목) |
항 목 | 정정요구ㆍ명령 관련 여부 | 정정사유 | 정 정 전 | 정 정 후 |
제1부 모집 또는 매출에 관한 사항 |
III. 투자위험요소 |
2. 회사위험 - 차. 상장 후 경영권 확보 위험 | 예 | 기재사항 정정 | (주1) | (주1) |
I. 모집 또는 매출에 관한 일반사항 |
1. 공모개요 | 아니오 | 정정요구에 따른 정정 | (주2) | (주2) |
(주1) 정정 전
최대주주등의 지분율은 43.45%입니다. 공동목적보유확약은 없습니다.
(주1) 정정 후
최대주주등의 지분율은 43.45%입니다. 에이티넘과 공동목적보유확약을 체결하였습니다.
(주2) 정정 전
희망공모가액은 20,000원 ~ 24,000원입니다.
(주2) 정정 후
희망공모가액은 18,000원 ~ 22,000원입니다.
【 대표이사 등의 확인 】
"""


class AmendTest(unittest.TestCase):
    def test_table(self):
        g = amend.analyze(AMEND)
        self.assertEqual(g["method"], "table")
        tags = [i["tag"] for i in g["items"]]
        self.assertEqual(tags, ["일정", "투자위험", "밴드"])
        self.assertEqual(g["items"][1]["field"], "상장 후 경영권 확보 위험")
        self.assertTrue(g["items"][1]["ordered"])
        self.assertIn("공동목적보유확약을 체결", g["items"][1]["after"])
        self.assertEqual(g["band_before"], [20000, 24000])
        self.assertEqual(g["band_after"], [18000, 22000])

    def test_diff_fallback(self):
        prev = "1. 공모개요\n희망공모가액 20,000원 ~ 24,000원\nV. 자금의 사용목적\n운영자금 10억원\n"
        cur = "1. 공모개요\n희망공모가액 18,000원 ~ 22,000원\nV. 자금의 사용목적\n운영자금 12억원\n"
        g = amend.analyze(cur, prev)
        self.assertEqual(g["method"], "diff")
        self.assertEqual(sorted(g["tags"]), sorted(["밴드", "자금사용"]))


if __name__ == "__main__":
    unittest.main()
