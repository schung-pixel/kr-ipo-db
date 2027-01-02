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

    def test_fee_total_fills_only_missing(self):
        # 확정 수수료가 있는 딜은 그대로 두고, 없는 딜에만 보완 금액을 붙임
        import json, os, tempfile
        with tempfile.TemporaryDirectory() as td:
            p = os.path.join(td, "f.json")
            with open(p, "w", encoding="utf-8") as f:
                json.dump({"deals": {"a": [100, "r1"], "b": [200, "r2"], "d": [300, "r3", [["케이비증권", 200], ["삼성증권㈜", 100]]]}}, f)
            ds = [{"deal_id": "a", "fee": None}, {"deal_id": "b", "fee": {"basis": "final"}}, {"deal_id": "c", "fee": None}, {"deal_id": "d", "fee": None}]
            webexport.attach_fee_total(ds, p)
        self.assertEqual([d.get("fee_total") for d in ds], [{"amt": 100, "src": "r1"}, None, None,
                         {"amt": 300, "src": "r3", "by": [["KB증권", 200], ["삼성증권", 100]]}])

    def test_fixed_prospectus(self):
        import sqlite3
        from collector import store
        c = sqlite3.connect(":memory:")
        c.execute("CREATE TABLE filing (rcept_no, corp_code, doc_kind, rcept_dt)")
        c.executemany("INSERT INTO filing VALUES (?,?,?,?)", [
            ("20261001000100", "1", "prospectus", "2026-10-01"), ("20261001000586", "1", "reg_equity", "2026-10-01"),
            ("20261001000594", "1", "prospectus", "2026-10-01"), ("20261001000600", "2", "prospectus", "2026-10-01")])
        self.assertEqual(store.fixed_prospectus(c, "1", "20261001000586"), "20261001000594")
        self.assertIsNone(store.fixed_prospectus(c, "2", "20261001000586x"))


if __name__ == "__main__":
    unittest.main()
