# IPO Tracker (kr-ipo-db) 작업 규칙

- 앱의 원본은 이 저장소입니다. 아티팩트(https://claude.ai/artifact/9ocG9cDFeSR28AeUR2hwYw)는 `python3 tools/build_artifact.py <출력.html>`로 저장소 코드와 데이터를 묶은 사본입니다.
- 앱 코드(docs/index.html, docs/style.css, docs/app.js 등)를 고치면 아티팩트를 게시하기 전에 반드시 commit하고 push합니다. 저장소에 없는 수정은 평일 새벽 2시 자동 재게시 때 사라집니다.
- push 순서: `git pull -q --rebase` → 수정 → docs/sw.js의 VERSION 올리기 → 테스트(`set -o pipefail; python3 -m unittest discover -s tests | tail -1`) → 화면 점검(`python3 tools/ui_check.py`, 약 3분, "문제 없음"이어야 함) → commit → `(git pull -q --rebase -X theirs || true) && git push -q` → 빌드 → 아티팩트 게시.
- 게시가 "newer version" 충돌로 거절되면, 먼저 그 게시본을 저장해 `python3 tools/check_live.py <저장본.html>`로 확인합니다. 종료 코드 2(UNPUSHED)면 다른 대화의 미반영 수정이 있다는 뜻이므로 덮어쓰지 말고 사용자에게 알립니다.
- DART API 키 등 비밀값은 파일·커밋에 넣지 않습니다(환경변수 DART_API_KEY로만 사용). 커밋 전 저장소에 키 문자열이 없는지 grep으로 확인합니다.
- 디자인·UI 변경은 시안 4개 이상을 먼저 보여 주고 사용자가 고른 뒤 반영합니다. 단, 화면 결함(카드나 페이지 넘침, 겹침, 글자 쪼개짐, 정렬 어긋남, 칩 막대 양옆 여백 불균형, 스크립트 오류)은 시안 없이 바로 고칩니다.
- 화면을 고칠 때는 바꾼 부분만 보지 말고 `tools/ui_check.py`로 모든 화면, 탭, 펼침, 상세 시트를 360, 390, 1100, 1500px와 다크 모드에서 점검합니다. 사용자가 결함을 직접 찾게 하지 않는 것이 목표입니다. 새 화면이나 상태를 만들면 점검 경로도 ui_check.py에 추가합니다.

## 빠른 안내(새 세션은 이것부터 보고, 파일 전체를 읽지 말 것)
- 저장소 위치: /home/claude/kr-ipo-db (없으면 add_repo schung-pixel/kr-ipo-db, access push 후 clone). 화면 코드는 docs/app.js 하나(약 4천 줄)와 docs/style.css 하나. 필요한 함수만 `grep -n "function 이름"`으로 찾아 그 부분만 Read 합니다.
- 화면별 진입 함수(app.js): 일정 `renderCal`/`bindCal`/`calEvents`(공모 캘린더 `monthPanel`: 휴대폰은 한 주 보기 `calWeek`, 펼침 `calOpen`, 토요일엔 다음 주), 목록 `renderList`/`renderRows`, 상세 시트 `openSheet`, 통계 `renderStats`/`bindStats`(핵심 지표 `scorePanel`, 탭 `STAT_TABS`, 주관사 `uwPanel`, 상장 후 `afterPanel`, 일정 `schedPanel`), 바이오 `renderBio`/`bindBio`(탭 `BIO_TABS`, 핵심 지표 `bioScorePanel`, 회사 상세 `bioDetail`), 테마는 헤더의 단일 원형 버튼 `#tgl.one .thb`(누르면 라이트, 다크 전환, 지금 모드 아이콘), 날짜 표기 「YYYY.MM.DD 기준」, 맨 위 검색 `gsearchBox(mode)`/`bindGsearch`(일정 화면에만 씀. 통계, 바이오 화면은 검색창을 두지 않기로 함, 문구는 "검색어 입력"), 선택 상자 `enhanceSelects`, 공모구조 조건 `condBlock`/정정 이력 `amendBlock`/목록 조건 칩 `condChips`, `condOk`/통계 정정 카드와 공모 구조 카드 `acPanels`(반환 {amend, fee}), 수요예측 결과 추이 `demandPanel`(renderStats 안), 산정 근거 분포 `VDIST`/`vdistTable`, 표 복사, CSV `exportList`/`exportPanel`, 차트 공통 `frame`/`colHit`/`tipRow`/`bindChart`, 주관사 표기 `uwHtml`.
- style.css: 맨 위 :root 색 토큰(NH 블루 #005BAC, 노랑 #FDBA31), 아래로 갈수록 나중 규칙이 덮어씀. 새 규칙은 파일 끝에 추가. 화면 폭 기준: 휴대폰 ≤719px, PC 720px~, 좁은 PC 720~1060px, 통계 3열 1400px~, 바이오 2단 1061px~.
- 휴대폰 하단 막대(2026-12-05, 시안 B 플로팅 알약형): 화면 탭은 index.html의 `nav.pager`(아래 떠 있는 알약), 그 위에 검색창 `#app .srow` 또는 통계, 바이오 하위 탭 `.stabs-w`를 position: fixed로 띄움(style.css 끝 「휴대폰 하단 막대」 블록). 스크롤해도 숨기지 않음(2026-12-07, `setNavUp`은 항상 false), 키보드가 뜨면 `.kb`와 `--kb`로 검색창만 키보드 위. 목록 필터 버튼(`#f-menu` .fbtn)은 검색창 밖 오른쪽에 따로(휴대폰은 원형·NH 블루 아이콘. 2026-12-08부터 떠 있는 조작 막대 전체가 리퀴드 글래스: style.css 「리퀴드 글래스」 블록, 토큰 --glass-*, --lens-*, 선택 표시는 유리 렌즈. 화면 전환 이름(view-transition-name)은 html.vt-dock일 때만 붙임, 이름이 붙으면 뒤 흐림이 안 먹기 때문), 휴대폰 목록에는 표 복사, CSV를 두지 않음(2026-12-06). 하위 탭 전환 후 위치 `stabsJump`. 현재 탭 다시 누르면 맨 위로. 상세 시트는 휴대폰에서 `.sh-acts`(이전, 위치, 다음, 닫기)가 아래 막대. ui_check.py의 `dock-cover`가 아래 막대의 가림, 겹침을 점검. 통계, 바이오의 위쪽 조건 막대(.sfilters)는 휴대폰에서 숨김. 2026-12-10(변형 4)부터 휴대폰 아래 막대(.stabs-row)는 하위 탭 대신 기간 세그먼트 `psegHtml`(.pseg-w .pseg, 3년·5년·10년·전체·연도, data-sq. 통계 3y/5y/10y/all, 바이오는 BIO_LOS_Q 값)과 「목록」 알약 `.cfbtn.lsbtn`. 하위 탭 막대(.stabs-w.st-tw)는 휴대폰에서 숨김(PC는 그대로). 「목록」은 `cfShow(true)` → 분야별 카드 이름 시트 `lsBody`(누르면 statGo/bioGo), 「연도」는 `cfShow()` → 통계와 바이오 모두 연도 범위 슬라이더(`rgSlider`, `losRgBind`, 연도별 건수 막대 + 손잡이 두 개) 바로 아래 가로로 미는 연도 칩 한 줄 `cfYearRow`(열면 오른쪽 끝 최근 연도부터, 한 번=한 해, 두 번째 누름=범위 `cfYear`, 적용은 `cfRange`), 통계는 그 아래 단위·시장(2026-12-10 시안 D). 맨 위에 분야와 적용 기간을 붙여 두는 표시 `.plabel`(`plabelHtml`/`plabelSet`, 통계 핵심 지표 탭은 「올해 누적 · 전년 동기 대비」 기준을 보임). PC 조건 막대에는 적용 기간 글자 `.fl-rg`. ui_check는 휴대폰에서 목록 시트로 탭을 옮겨 다니며 점검(`tab_keys`/`go_tab`).
- 데이터: docs/data/deals.json(딜, 예심 reviews, schema_version 2부터 structure, fee, filings[].changes: 2024년 이후 최초 신고 딜과 진행 중인 딜만, collector/offering.py, amend.py), docs/data/biotech.json(바이오 companies, attempts). 수집은 GitHub Actions(.github/workflows/collect.yml)가 하므로 데이터 수정은 collector/ 쪽에서.
- 미리보기: `cd docs && python3 -m http.server 8768`(백그라운드) 후 Playwright로 `http://localhost:8768/#/stats` 등 확인. Playwright 페이지는 `serviceWorkers: "block"`. 확인 폭은 360, 390, 1100, 1500px, 다크 모드는 `colorScheme: "dark"`.
- 시안: 실제 페이지에 CSS를 주입해 스크린샷을 찍고 PIL로 나란히 붙여 SendUserFile로 보낸 뒤 AskUserQuestion으로 고르게 합니다. 사용자가 "시안 없이"라고 하면 바로 고칩니다.
- 아이콘을 바꾸면 docs/icons의 PNG 파일 이름 버전(-v5 등)을 올리고 index.html, manifest.webmanifest, sw.js의 참조를 함께 바꿉니다.
- 게시 충돌(newer version) 때 check_live 종료 코드 0이면, 저장본 첫 몇 줄을 Read한 뒤 같은 파일을 다시 두 번 게시하면 통과합니다(02:00 자동 재게시와의 충돌이 대부분).
- 카드 설명 규칙: 카드 제목 아래나 카드 아래에 회색 설명을 화면에 직접 두지 않습니다. 설명은 header의 `<p class="psub">`, 주석은 `<p class="snote">`로 쓰면 `infoize`(app.js)가 화면에서 빼고 제목 줄 오른쪽 작은 ⓘ 버튼(누르면 말풍선)으로 옮깁니다. 새 카드도 이 방식을 따릅니다.
- 사용자 표기 원칙: 한국어 경어체, 결론 먼저, 결정은 선택 버튼, 화면의 단어 나열(제목, 탭, 라벨, 칩, 안내 문구)은 쉼표보다 가운뎃점(·)을 권장(2026-12-05 변경, 예: 「시장·공모규모별 실효요율」, 「철회·미승인」. 설명 문장 속 쉼표는 그대로 둠), 경쟁률은 천 단위 쉼표 없이, NH투자증권은 동률이나 공동 주관에서 맨 앞.

## 통계, 바이오 구성(2026-12-05 개편, 프로젝트 문서 claude/개편안_통계_바이오.md)
- 통계 탭: 핵심 지표(kp, 2026-12-07 추가, 통계와 바이오에 들어오면 항상 이 탭부터), 시장 추이(ov), 수요·가격(px), 상장 후 성과(af), 공모 구조(ac), 심사·정정(sc), 기술특례(tc), 주관사(uw). 기본 기간은 최근 5년(state.sPeriod "5y").
- 바이오 탭: 핵심 지표(kp), 예심(rv), 밸류에이션(vl), 공모·성과(gr), 명단(ls), 철회·미승인(fl). 화면 맨 위 기간 막대(.bfilt, `bioLosRange`, 기본 10년)가 바이오 모든 카드와 명단에 적용됨.
- 바이오 「청구 시점 조건」(L/O 보유, 임상 2상 이상, 해외 L/O)은 핵심 지표에서 제외하고 예심 탭 카드에만 참고용으로 둠(2026-12-06). 승인 건은 증권신고서, 철회·미승인 건은 언론·공시로 판정해 청구일 기준이 아니고 근거 정밀도도 다르기 때문. 청구일 기준 재판정은 미착수.
- 표본 기준은 공통 상수 `MIN_N`(5건 미만 비움)과 `OK_N`(10건 미만 흐리게), 표시는 `lowN(n, html)`. 새 카드도 이 기준을 씀.
- 기준일: 상장 통계는 상장일, 예심 통계는 청구일(결과가 나온 건만), 정정은 정정 신고서 접수일, 공모 구조와 수수료는 상장일(미상장은 최초 신고일). 카드 ⓘ 첫 줄에 「기준: …」을 적음.
- 데이터 출처: DART 원문, KIND, KRX 정보데이터시스템(2026-12-05 허용, 상장 후 중장기 주가 수집용).
