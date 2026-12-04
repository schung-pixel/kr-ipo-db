import unittest
from collector import doctext


class RowValuesTest(unittest.TestCase):
    def test_multiline_cells(self):
        t = ("(가) 수요예측 참여내역\n구 분 |\n합 계 |\n건수 |\n488 |\n1,988 |\n수량 |\n1 |\n"
             "경쟁률 |\n586.97 |\n2,023.37 |\n주1) |\n설명 |")
        d = doctext.extract_demand(t)
        self.assertEqual(d["inst_ratio"], 2023.37)
        self.assertEqual(d["inst_count"], 1988)

    def test_single_line_stops_at_row_end(self):
        t = "수요예측 참여내역\n건수 | 10 | 20 |\n경쟁률 | 1.5 | 42.0 ; 1 |\n계 | 999 |"
        d = doctext.extract_demand(t)
        self.assertEqual(d["inst_ratio"], 42.0)
        self.assertEqual(d["inst_count"], 20)

    def test_retail_multiline(self):
        t = ("청약 및 배정현황\n일반투자자 |\n10,625,000 |\n25.0 |\n4,424,470 |\n760,710,960 |\n"
             "228,213,288,000,000 |\n96.0 |\n4,105,303 |\n10,970,482 |\n3,291,144,600,000 |\n25.8 |\n계 |\n1 |")
        r = doctext.extract_result(t)
        self.assertEqual(r["retail_ratio"], 69.34)    # 청약수량 ÷ 최종 배정수량(10,970,482)
        self.assertEqual(r["retail_count"], 4424470)

    def test_retail_final_allocation(self):
        # 우리사주 미청약분이 일반청약으로 넘어온 경우: 발표 경쟁률(1,305.46:1)은 최종 배정수량 기준
        t = ("청약 및 배정현황\n일반투자자 | 1,525,000 | 25.0 | 449,169 | 2,389,006,950 | 22,217,764,635,000 | 99.8 |"
             " 449,169 | 1,830,000 | 17,019,000,000 | 30.0 |\n계 | 6,100,000 |")
        self.assertEqual(doctext.extract_result(t)["retail_ratio"], 1305.47)


if __name__ == "__main__":
    unittest.main()


class ValuationTest(unittest.TestCase):
    def test_per_table(self):
        t = ("[PER에 의한 ㈜가나의 평가가치] | 구분 | 내용 | 적용 PER | (D) | 11.55배 | - | 주당 평가가액 | 4,470원 | - |\n"
             "주당 평가가액을 기초로 하여 31.00% ~ 20.00%의 할인율을 적용하여")
        v = doctext.extract_valuation(t)
        self.assertEqual((v["method"], v["multiple"], v["value"], v["disc_low"], v["disc_high"]), ("PER", 11.55, 4470, 20.0, 31.0))

    def test_ev_ebitda_mode(self):
        t = ("적용 EV/EBITDA 거래배수 | 51.4 | 자료 |\n적용 EV/EBITDA 거래배수 | 51.4 | 자료 |\n"
             "[참고] 적용 EV/EBITDA 거래배수 | 82.5 | 자료 |\n주당 평가가액 | (G) = (A) / (F) | 479,514원 |")
        v = doctext.extract_valuation(t)
        self.assertEqual((v["method"], v["multiple"], v["value"]), ("EV/EBITDA", 51.4, 479514))

    def test_future_earnings(self):
        t = ("2027년 추정 순이익 | 11,972백만원 | 연할인율 | 20.0% | B |\n적용 PER(배) | 평균 | 27.49 | 주1)")
        v = doctext.extract_valuation(t)
        self.assertEqual((v["basis"], v["pv_rate"], v["multiple"]), ("2027년 추정 순이익", 20.0, 27.49))


class PeersTest(unittest.TestCase):
    def test_table(self):
        t = "최종 비교대상회사 | 세진중공업, 현대힘스, 한라IMS | 대표주관회사인 한국투자증권㈜는 상기 선정기준을 충족하는 세진중공업, 현대힘스, 한라IMS 총 3개사를 최종 비교대상회사로 선정하였습니다."
        self.assertEqual(doctext.extract_peers(t), ["세진중공업", "현대힘스", "한라IMS"])

    def test_paren(self):
        t = "상기 기준에 따라, 2개사(CATL, 삼성SDI)를 최종 비교기업으로 선정하였습니다."
        self.assertEqual(doctext.extract_peers(t), ["CATL", "삼성SDI"])

    def test_sentence(self):
        t = "동사는 고려제강, KOBELCO WIRE CO LTD, NIPPON SEISEN CO LTD 총 3개사를 최종 비교기업으로 선정하였습니다."
        self.assertEqual(doctext.extract_peers(t), ["고려제강", "KOBELCO WIRE CO LTD", "NIPPON SEISEN CO LTD"])


class ScheduleTest(unittest.TestCase):
    def test_corrected_schedule(self):
        t = ("일정 변경에 따른 기재사항 정정 | 수요예측일 | 2026년 10월 16일(금) ~ 2026년 10월 22일(목) | 2026년 11월 02일(월) ~ 2026년 11월 06일(금) |\n"
             "수요예측 일시 | 2026년 11월 02일(월) ~ 2026년 11월 06일(금) |\n수요예측 기간 | 2026년 11월 02일 ~ 11월 06일 |")
        r = doctext.extract_schedule(t)
        self.assertEqual((r["demand_start"], r["demand_end"]), ("2026-11-02", "2026-11-06"))

    def test_stray_space_in_day(self):
        t = "수요예측 일시 | 2026년 11월 3 0일(월) ~ 2026년 12월 4일(금) | (주3)"
        r = doctext.extract_schedule(t)
        self.assertEqual((r["demand_start"], r["demand_end"]), ("2026-11-30", "2026-12-04"))

    def test_end_without_month(self):
        t = "수요예측 일시 | 2025년 11월 27일(목) ~ 28일(금) | 2일간 |"
        r = doctext.extract_schedule(t)
        self.assertEqual((r["demand_start"], r["demand_end"]), ("2025-11-27", "2025-11-28"))
        t2 = "수요예측 일시 | 2026년 01월 30일(금) ~ 02일(월) | 주1) |"
        r2 = doctext.extract_schedule(t2)
        self.assertEqual((r2["demand_start"], r2["demand_end"]), ("2026-01-30", "2026-02-02"))

    def test_stray_nbsp_newline_in_day(self):
        for gap in ("\u00a0", "\n", " \u200b"):
            t = "수요예측 일시 | 2026년 11월 3" + gap + "0일(월) ~ 2026년 12월 4일(금) | (주3)"
            r = doctext.extract_schedule(t)
            self.assertEqual((r["demand_start"], r["demand_end"]), ("2026-11-30", "2026-12-04"), repr(gap))
