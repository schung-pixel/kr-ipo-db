import unittest

from collector import doctext, schedcheck

# 제논 기재정정 신고서(20261113001531) 앞머리를 줄인 표본: 정정 전 값이 먼저 나오고 정정 후 값이 뒤에 나옵니다.
ZENON = (
    "(주1) 정정 전\n1. 공모개요\n(전략)\n청약기일 |\n납입기일 |\n청약공고일 |\n"
    "2026년\n11월 24일~2026년\n11월 25일\n|\n2026년\n11월 27일\n|\n2026년\n11월 24일\n|\n"
    "[청약일]- 일반청약자 청약일: 2026년\n11월 24일(화) ~ 2026년\n11월 25일(수) (2일간)\n(후략)\n"
    "(주1) 정정 후\n1. 공모개요\n(전략)\n청약기일 |\n납입기일 |\n청약공고일 |\n"
    "2026년\n12월 14일~2026년\n12월 15일\n|\n2026년\n12월 17일\n|\n2026년\n12월 14일\n|\n"
    "[청약일]- 일반청약자 청약일: 2026년\n12월 14일(월) ~ 2026년\n12월 15일(화) (2일간)\n(후략)\n"
    "(주2) 정정 전\n3. 공모가격 결정방법\n수요예측 일시 |\n2026년\n11월 16일(월) ~ 2026년\n11월 20일(금)\n|\n(주3) |\n"
    "(주2) 정정 후\n3. 공모가격 결정방법\n수요예측 일시 |\n2026년\n12월 03일(목) ~ 2026년\n12월 09일(수)\n|\n(주3) |\n"
)


class AmendTest(unittest.TestCase):
    def test_strip_before(self):
        t = doctext.strip_before_amendment(ZENON)
        self.assertNotIn("11월 24일", t)
        self.assertIn("12월 14일", t)

    def test_schedule_uses_after_values(self):
        r = doctext.extract_schedule(ZENON)
        self.assertEqual((r["demand_start"], r["demand_end"]), ("2026-12-03", "2026-12-09"))
        self.assertEqual((r["sub_start"], r["sub_end"], r["pay_dt"]), ("2026-12-14", "2026-12-15", "2026-12-17"))

    def test_plain_document_unchanged(self):
        t = ("수요예측 일시 | 2026년 11월 30일(월) ~ 2026년 12월 4일(금) | (주3)\n"
             "일반청약자 청약일: 2026년 12월 09일(수) ~ 2026년 12월 10일(목) (2일간)\n주금납입기일(2026년 12월 14일)")
        r = doctext.extract_schedule(t)
        self.assertEqual((r["demand_start"], r["demand_end"]), ("2026-11-30", "2026-12-04"))
        self.assertEqual((r["sub_start"], r["sub_end"], r["pay_dt"]), ("2026-12-09", "2026-12-10", "2026-12-14"))


class CheckTest(unittest.TestCase):
    def base(self, **kw):
        d = {"demand_start": "2026-11-30", "demand_end": "2026-12-04",
             "subscription_raw": "2026년 12월 09일 ~ 2026년 12월 10일", "payment_raw": "2026년 12월 14일"}
        d.update(kw)
        return d

    def test_ok(self):
        self.assertEqual(schedcheck.check(self.base()), [])

    def test_dabeeo_gap(self):   # 수요예측이 11/3 하루로 잘못 저장된 경우
        self.assertIn("gap_demand_sub", schedcheck.check(self.base(demand_start="2026-11-03", demand_end="2026-11-03")))

    def test_zenon_order(self):  # 청약이 정정 전 값(11/24)인 경우
        f = schedcheck.check(self.base(demand_start="2026-12-03", demand_end="2026-12-09",
                                       subscription_raw="2026년 11월 24일 ~ 2026년 11월 25일",
                                       payment_raw="2026년 11월 27일"))
        self.assertIn("seq_demand_sub", f)

    def test_pay_before_sub(self):
        self.assertIn("seq_sub_pay", schedcheck.check(self.base(payment_raw="2026년 12월 08일")))

    def test_no_demand(self):
        self.assertIn("no_demand", schedcheck.check(self.base(demand_start=None, demand_end=None)))


if __name__ == "__main__":
    unittest.main()
