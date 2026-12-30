import unittest

from collector import offering, webexport


class FeeByTest(unittest.TestCase):
    def test_by_underwriter_sums_to_total(self):
        # 엘리스그룹(20261006000447) 확정본: 공동주관 딜의 인수인별 인수대가
        t = ("인수(주선)인 | 증권의종류 | 인수수량 | 인수금액 | 인수대가 | 인수방법 |\n"
             "대표주관회사 | 미래에셋증권㈜ | 기명식보통주 | 4,000,000 | 160,872,800,000 | 2,425,090,942 | 총액인수 |\n"
             "공동주관회사 | 삼성증권㈜ | 기명식보통주 | 1,000,000 | 40,218,200,000 | 606,273,075 | 총액인수 |\n")
        fee = offering.extract_fee("", t)
        self.assertEqual(fee["total_consideration"], 3031364017)
        self.assertEqual(webexport.fee_by(fee["by"]), [["미래에셋증권", 2425090942], ["삼성증권", 606273075]])

    def test_names_match_lead(self):
        self.assertEqual([n for n, _ in webexport.fee_by([["케이비증권", 1], ["엔에이치투자증권", 2], ["유진투자증권", 3], ["제이피모간증권회사", 4]])],
                         ["KB증권", "NH투자증권", "유진증권", "JP모건"])


if __name__ == "__main__":
    unittest.main()
