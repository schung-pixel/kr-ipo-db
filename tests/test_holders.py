import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from collector import holders, lockup  # noqa: E402
from test_lockup import KOSDAQ, KOSPI_STATUS  # noqa: E402

# 증권신고서 「당사 공모 후 지분율」 표(사용자 제공 화면). 구분 칸이 위 행과 병합돼 빠진 행, 소계(인원), 합계(인원) 포함
OWNERS = """[당사 공모 후 지분율] |
(단위 : 주, %) |
구분 | 성명 | 주식의 종류 | 소유주식수 | 공모전 지분율 | 공모후 지분율 |
최대주주등 | 윤승용 | 보통주 | 7,122,680 | 36.65 | 32.88 |
윤태관 | 보통주 | 22,880 | 0.12 | 0.11 |
윤현지 | 보통주 | 22,880 | 0.12 | 0.11 |
윤주희 | 보통주 | 11,440 | 0.06 | 0.05 |
이소영 | 보통주 | 5,720 | 0.03 | 0.03 |
이수현 | 보통주 | 5,720 | 0.03 | 0.03 |
손영수 | 보통주 | 13,000 | 0.07 | 0.06 |
소 계 (7인) | - | 7,204,320 | 37.07 | 33.26 |
5% 이상 소유주주 | 한국산업은행 | 보통주 | 2,482,655 | 12.77 | 11.46 |
유안타 케이바이오백신블록버스터 사모투자합자회사 | 보통주 | 1,490,903 | 7.67 | 6.88 |
스톤브릿지영프론티어투자조합 | 보통주 | 993,080 | 5.11 | 4.58 |
소 계 (3인) | - | 4,966,638 | 25.55 | 22.93 |
1% 이상 소유주주 | 스마일게이트혁신성장펀드 | 보통주 | 801,563 | 4.12 | 3.70 |
스톤브릿지DX사업재편투자조합 | 보통주 | 744,820 | 3.83 | 3.44 |
2019KIF-스톤브릿지혁신기술성장TCB투자조합 | 보통주 | 744,800 | 3.83 | 3.44 |
스톤브릿지신성장4.0투자조합 | 보통주 | 499,120 | 2.57 | 2.30 |
스틱청년일자리펀드 | 보통주 | 496,560 | 2.55 | 2.29 |
스틱이노베이션펀드 | 보통주 | 277,280 | 1.43 | 1.28 |
우리금융디지털투자조합1호 | 보통주 | 248,305 | 1.28 | 1.15 |
민트글로벌바이오텍창업벤처전문사모투자 합자회사 | 보통주 | 248,305 | 1.28 | 1.15 |
신영민트 헬스케어 혁신 신기술사업투자조합1호 | 보통주 | 221,840 | 1.14 | 1.02 |
김OO | 보통주 | 320,000 | 1.65 | 1.48 |
김OO | 보통주 | 280,000 | 1.44 | 1.29 |
소 계 (11인) | - | 4,882,593 | 25.12 | 22.54 |
소액주주 | 인터베스트WEB3투자조합 외 39인 | 보통주 | 2,049,550 | 10.55 | 9.46 |
삼성증권 주식회사 | 보통주 | 166,352 | 0.86 | 0.77 |
미래에셋증권 주식회사 | 보통주 | 55,480 | 0.29 | 0.26 |
중소기업은행 | 보통주 | 110,901 | 0.57 | 0.51 |
소 계 (43인) | - | 2,382,283 | 12.26 | 11.00 |
합계 (64인) | - | 19,435,834 | 100.00 | 89.73 |
주1) | 공모 후 지분율은 신주 공모분을 포함하지 않은 값입니다. |
"""


class OwnersTest(unittest.TestCase):
    def test_full_table(self):
        r = holders.extract_ownership(OWNERS)
        self.assertIsNotNone(r)
        self.assertEqual(len(r["rows"]), 25)
        self.assertEqual(r["total"], {"n": 64, "shares": 19435834, "pre": 100.0, "post": 89.73})
        self.assertEqual([s["group"] for s in r["subs"]],
                         ["최대주주등", "5% 이상 소유주주", "1% 이상 소유주주", "소액주주"])
        self.assertEqual([s["n"] for s in r["subs"]], [7, 3, 11, 43])
        self.assertTrue(r["n_ok"])
        first = r["rows"][0]
        self.assertEqual((first["group"], first["name"], first["cls"], first["shares"], first["pre"], first["post"]),
                         ("최대주주등", "윤승용", "보통주", 7122680, 36.65, 32.88))
        # 구분 칸이 빠진 행은 위 행의 구분을 이어받음, '외 39인'은 40명으로 셈
        self.assertEqual(r["rows"][1]["group"], "최대주주등")
        big = next(x for x in r["rows"] if x["name"].startswith("인터베스트"))
        self.assertEqual((big["group"], big["n"]), ("소액주주", 40))
        self.assertEqual(sum(1 for x in r["rows"] if x["name"] == "김OO"), 2)   # 원문에서 가려진 이름은 그대로

    def test_sums_must_match(self):
        # 숫자 하나가 틀리면 표 전체를 버립니다(구분별 합 = 소계, 소계 합 = 합계)
        bad = OWNERS.replace("윤태관 | 보통주 | 22,880", "윤태관 | 보통주 | 22,881")
        self.assertIsNone(holders.extract_ownership(bad))
        bad2 = OWNERS.replace("합계 (64인) | - | 19,435,834", "합계 (64인) | - | 19,435,000")
        self.assertIsNone(holders.extract_ownership(bad2))

    def test_group_without_subtotal(self):
        t = """구분 | 성명 | 소유주식수 | 공모전 지분율 | 공모후 지분율 |
최대주주 | 갑 | 600 | 60.00 | 50.00 |
소액주주 | 기타 | 400 | 40.00 | 33.33 |
합계 (2인) | 1,000 | 100.00 | 83.33 |
"""
        r = holders.extract_ownership(t)
        self.assertEqual([x["name"] for x in r["rows"]], ["갑", "기타"])
        self.assertIsNone(r["rows"][0]["cls"])

    def test_not_confused_with_lockup_table(self):
        self.assertIsNone(holders.extract_ownership(KOSDAQ))
        self.assertIsNone(holders.extract_ownership(KOSPI_STATUS))

    def test_extract_lockup_carries_owners(self):
        r = lockup.extract_lockup(OWNERS)
        self.assertEqual(r["owners"]["total"]["shares"], 19435834)
        self.assertIsNone(r["holders"])


class HolderRowsTest(unittest.TestCase):
    def test_names_in_lockup_table(self):
        r = lockup.extract_lockup(KOSDAQ)
        h = r["holders"]
        self.assertEqual([x["name"] for x in h],
                         ["박기철", "김경수", "엘리스파트너스 11호 벤처투자조합",
                          "엘리스파트너스 11호 벤처투자조합", "상장주선인 의무인수분"])
        self.assertEqual(h[0]["rel"], "대표이사")
        self.assertEqual((h[0]["after"], h[0]["free"]), (1330000, 0))
        self.assertEqual([x["months"] for x in h if x["name"].startswith("엘리스")], [2, 3])
        # 주주별 합 = 집계(groups)의 합
        self.assertEqual(sum(x["shares"] for x in h), sum(g["shares"] for g in r["groups"]))

    def test_status_column_table(self):
        h = lockup.extract_lockup(KOSPI_STATUS)["holders"]
        self.assertEqual([x["name"] for x in h], ["박동석", "강은숙", "우리사주조합", "상장주선인 의무인수분"])
        self.assertEqual(h[0]["cls"], "보통주")

    def test_merge_takes_owners_from_newest(self):
        a = {"owners": {"total": {"shares": 1}}, "status": "ok"}
        b = {"owners": {"total": {"shares": 2}}}
        m = lockup.merge(lockup.merge({}, a, "20240101000001"), b, "20240201000001")
        self.assertEqual(m["owners"]["total"]["shares"], 2)
        self.assertEqual(m["src_owners"], "20240201000001")
        m2 = lockup.merge(m, a, "20240101000001")
        self.assertEqual(m2["owners"]["total"]["shares"], 2)


class ExportViewTest(unittest.TestCase):
    def test_view_carries_holders_and_owners(self):
        from collector import webexport
        r = lockup.extract_lockup(KOSDAQ + "\n" + OWNERS)
        r["src_float"] = "20250101000001"
        r["src_owners"] = "20250101000001"
        v = webexport._lockup_view(r)
        self.assertEqual(len(v["holders"]), 5)
        self.assertEqual(v["owners"]["total"]["shares"], 19435834)
        self.assertEqual(v["src_owners"], "20250101000001")
        self.assertEqual(v["float0"]["shares"], 3551856)      # 기존 값은 그대로

    def test_owners_only_is_exported(self):
        from collector import webexport
        own = {"rows": [{"name": "갑"}], "total": {"shares": 1}}
        v = webexport._lockup_view({"status": "ok", "commit": {"ratio": 5.0, "total": 200000, "by": [1, 2, 3]},
                                    "owners": own, "src_owners": "20250101000001"})
        self.assertEqual(v["owners"], own)
        self.assertIsNone(v["holders"])
        # 내보낼 값이 하나도 없으면 기존처럼 내보내지 않음
        self.assertIsNone(webexport._lockup_view({"status": "ok", "listed": 1}))

    def test_rejects_partial_and_numeric_tables(self):
        # 최대주주 등만 담은 표(공모 전 합계가 100%가 아님)와 숫자만 있는 성명 칸은 전체 주주표로 인정하지 않음
        partial = """구분 | 성명 | 소유주식수 | 공모전 지분율 | 공모후 지분율 |
최대주주 | 갑 | 600 | 15.00 | 12.00 |
특수관계인 | 을 | 400 | 10.00 | 8.00 |
합계 (2인) | 1,000 | 25.00 | 20.00 |
"""
        self.assertIsNone(holders.extract_ownership(partial))
        numeric = """구분 | 성명 | 소유주식수 | 공모전 지분율 | 공모후 지분율 |
구분 | 108 | 600 | 60.00 | 50.00 |
구분 | 4,562 | 400 | 40.00 | 33.33 |
합계 | 1,000 | 100.00 | 83.33 |
"""
        self.assertIsNone(holders.extract_ownership(numeric))

    def test_merge_keeps_schedule_and_groups_from_older_doc(self):
        sched = [{"date": "2025-01-01", "shares": 10}]
        groups = [{"category": "최대주주등", "shares": 10}]
        old = {"listed": 100, "float0": {"shares": 30, "pct": 30.0, "evidence": "a"}, "schedule": sched,
               "groups": groups, "groups_full": True, "holders": [{"name": "갑"}]}
        newer = {"listed": 100, "float0": {"shares": 30, "pct": 30.0, "evidence": "b"}, "schedule": None,
                 "groups": None, "groups_full": False, "holders": None}
        a = lockup.merge(lockup.merge({}, old, "20250101000001"), newer, "20250201000001")
        self.assertEqual(a["schedule"], sched)
        self.assertEqual(a["groups"], groups)
        self.assertEqual(a["float0"]["evidence"], "b")          # 상장일 유통은 최근 원문 값
        self.assertEqual(a["src_float"], "20250201000001")
        # 읽는 순서가 반대(최근 원문 먼저)여도 같은 결과
        b = lockup.merge(lockup.merge({}, newer, "20250201000001"), old, "20250101000001")
        self.assertEqual((b["schedule"], b["groups"], b["float0"]["evidence"]), (sched, groups, "b"))
        # 상장주식수가 다르면 이전 원문의 일정을 섞지 않음
        diff = dict(newer, listed=120)
        c = lockup.merge(lockup.merge({}, old, "20250101000001"), diff, "20250201000001")
        self.assertIsNone(c["schedule"])


if __name__ == "__main__":
    unittest.main()
