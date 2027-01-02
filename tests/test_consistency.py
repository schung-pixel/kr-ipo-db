import json
import tempfile
import unittest
from datetime import date

from collector import consistency, doctext, offering, webexport

T = date(2027, 1, 2)


def deal(**kw):
    d = {"deal_id": "1_1", "status": "completed", "is_ipo_candidate": 1, "first_filing_dt": "2026-08-01",
         "latest_filing_dt": "2026-09-20", "listing_dt": "2026-10-01", "demand_start": "2026-09-10", "demand_end": "2026-09-16",
         "subscription_raw": "2026년 09월 21일 ~ 2026년 09월 22일", "payment_raw": "2026년 09월 24일",
         "final_price": 10000, "shares_offered": 1000, "offer_amount": 10000000, "offer_price_low": 8000, "offer_price_high": 10000}
    d.update(kw)
    return d


def codes(**kw):
    return [c for c, _ in consistency.check_deal(deal(**kw), T, kw.pop("kd", None))]


class DealCheck(unittest.TestCase):
    def test_clean(self):
        self.assertEqual(codes(), [])

    def test_each_rule(self):
        self.assertEqual(codes(subscription_raw="2026년 09월 14일 ~ 2026년 09월 15일"), ["seq_demand_sub"])
        self.assertEqual(codes(listing_dt=None), ["no_listing"])
        self.assertEqual(codes(offer_amount=8000000), ["amount"])
        self.assertEqual(codes(val={"value": 30000, "disc_low": 20.0}), ["valuation"])
        self.assertEqual(codes(fee={"effective_rate": 4.95, "base_rate": 2.0, "incentive_rate": 1.0}), ["fee_rate"])
        self.assertEqual(codes(fee={"effective_rate": 4.95, "base_rate": 2.0, "admin_rate": 2.0, "incentive_rate": 1.0}), [])
        self.assertEqual(codes(structure={"mandatory_acq": {"shares": 57142, "amt": 17500}}), ["mandatory_acq"])
        self.assertEqual(codes(d1_close=45000), ["d1_close"])
        self.assertEqual([c for c, _ in consistency.check_deal(deal(), T, "2026-10-02")], ["listing_kind"])


class Corrections(unittest.TestCase):
    def test_apply(self):
        with tempfile.NamedTemporaryFile("w", suffix=".json") as f:
            json.dump({"items": [{"deal_id": "1_1", "field": "d1_close", "old": 14500, "value": 18220, "src": "기사"},
                                 {"deal_id": "1_1", "field": "final_price", "old": 9, "value": 1, "src": "기사"},
                                 {"deal_id": "1_1", "field": "status", "old": "completed", "value": "withdrawn"}]}, f)
            f.flush()
            d = deal(d1_close=14500)
            self.assertEqual(webexport.apply_corrections([d], f.name), 1)   # old가 다르거나 출처가 없으면 적용하지 않음
        self.assertEqual((d["d1_close"], d["final_price"], d["status"]), (18220, 10000, "completed"))


class Extract(unittest.TestCase):
    def test_amend_formats(self):
        for a, b in (("<주1> 정정 전", "<주1> 정정 후"), ("(주 1)\n<정정 전>", "(주 1)\n<정정 후>"), ("[정정 전]", "[정정 후]"), ("■ 정정 전", "■ 정정 후")):
            t = doctext.strip_before_amendment(f"{a}\n옛 일정\n{b}\n새 일정\n")
            self.assertNotIn("옛 일정", t)
            self.assertIn("새 일정", t)

    def test_short_end_date(self):
        t = "청약기일 |\n납입기일 |\n청약공고일 |\n2026.08.26(수)~08.27(목) |\n2026.08.31(월) |\n2026.08.26(수) |"
        r = doctext.extract_offer_dates(t)
        self.assertEqual((r["sub_start"], r["sub_end"], r["pay_dt"]), ("2026-08-26", "2026-08-27", "2026-08-31"))

    def test_outdated_offer_table(self):
        h = "청약기일 |\n납입기일 |\n청약공고일 |\n"
        t = ("수요예측 접수기간 | 2023년 3월 15일(수) ~ 2023년 3월 16일(목) |\n" + h + "2023년 3월 15일 ~ 2023년 3월 16일 | 2023년 3월 24일 | 2023년 3월 15일 |\n" + "가" * 400
             + h + "2023년 3월 21일 ~ 2023년 3월 22일 | 2023년 3월 24일 | 2023년 3월 21일 |\n")
        r = doctext.extract_schedule(t)
        self.assertEqual((r["demand_end"], r["sub_start"], r["sub_end"]), ("2023-03-16", "2023-03-21", "2023-03-22"))

    def test_listing(self):
        self.assertEqual(doctext.extract_result("3. 상장일(매매개시일): 2020년 06월 2 5일")["listing_dt"], "2020-06-25")
        self.assertEqual(doctext.extract_result("3. 상장일(매매개시일)\n- 2016년 11월 28일 (예정)")["listing_dt"], "2016-11-28")

    def test_band_range_still_read(self):
        r = doctext.extract_prices("희망공모가액 밴드 |\n19,500원 ~ 23,500원 |")
        self.assertEqual((r["band_low"], r["band_high"]), (19500, 23500))

    def test_reconcile(self):
        t = ("주당 평가가액 | 72,214원 | 할인율 | 16.91% ~ 3.07% |\n주당 평가가액 | 83,069원 | 할인율 | 27.77% ~ 15.73% |\n"
             "주당 평가가액 83,069원에 할인율 27.77% ~ 15.73%를 적용")
        v = doctext.reconcile_valuation(t, {"value": 72214, "disc_low": 15.73, "disc_high": 27.77}, 60000, 70000)
        self.assertEqual((v["value"], v["disc_low"]), (83069, 15.73))
        same = {"value": 50000, "disc_low": 10.0, "disc_high": 20.0}
        self.assertEqual(doctext.reconcile_valuation("없음", same, 60000, 70000), same)

    def test_admin_fee(self):
        for s, n in (("총 조달금액의 2.0%에 해당하는 행정주관수수료를 지급합니다.", 2.0), ("행정주관수수료로서 공모금액의 0.8%에 해당하는 금액을 지급", 0.8), ("인수수수료 3.0%", None)):
            self.assertEqual(offering.extract_fee(s, None)["admin_rate"], n)


if __name__ == "__main__":
    unittest.main()
