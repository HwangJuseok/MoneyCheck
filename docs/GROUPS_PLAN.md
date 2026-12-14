# 그룹(상위 분류) 기능 설계서 (2026-12-07 확정)

모든 작업자는 이 문서와 docs/SYNC_CONTRACT.md를 먼저 읽는다. 이 문서에 없는 이름을 만들지 않는다.

## 사용자 결정
- 결제수단 칩 위에 "그룹"(가계부 공유). 결제수단은 화면에서 "분류"라 부르고 그룹 0~1개에 속한다. 내역은 `payment_source_id`만 가지며 그룹은 분류에서 유도한다.
- 메인 화면 칩 위에 탭 [전체][그룹…]. 그룹 탭을 고르면 달력 셀·대시보드·예산 막대·선택일 목록·칩이 그 그룹 기준.
- 그룹별 월 예산. 예산 기간 기준(월급날 기준 / 달력 한 달)은 설정에서 고르며 가계부 전체(전체 예산·그룹 예산 공통)에 적용.
- (2026-12-14) 설정 '예산 관리' 화면에서 예산 기간 기준·월급날·예산을 모두 정한다. 그룹이 있으면 전체 예산 = 그룹별 예산 합 + '그룹 없는 지출' 예산(따로 정하는 전체 예산 없음). 그룹 추가·편집에는 예산 입력이 없다.

## 0. 설계 결정
| 주제 | 결정 |
|---|---|
| 화면 용어 | 상위 "그룹", 하위 "분류"("결제수단" 글자만 교체). 코드·DB·저장 키 이름은 그대로 |
| 그룹 없는 분류, 미지정 | [전체] 탭에서만 보인다. 가상 "기타" 그룹 없음 |
| 탭 줄 표시 | 살아 있는 그룹이 1개 이상일 때만(그룹을 안 쓰면 지금 화면과 같음) |
| 숨김 키 | 기기당 한 집합 유지. 탭은 "어떤 칩이 보이는가"만 정함 |
| 그룹 예산 | 그룹 기본 월 예산 + 달별 지정. 그 달 예산 = 달별 지정 ?? 기본. 0 = 미설정. 정하는 곳은 설정 '예산 관리'(그룹 편집에는 없음) |
| 전체 예산 (2026-12-14) | 그룹이 있으면 그 달 그룹별 예산 합 + '그룹 없는 지출' 예산(`household_settings` key `ungrouped_budget`, 원 단위 정수 문자열, 없거나 잘못된 값 = 0, 달별 지정 없음). 그룹이 없으면 `monthly_configs.budget`(없으면 1,000,000). 그룹이 있을 때 monthly_configs.budget은 지우지 않고 쓰지 않는다(월급날 저장에는 계속 씀). DB 변경 없음 |
| 달별 지정 해제 | 행을 지우지 않고 `budget = null`(서버가 삭제 행을 되살리지 않음) |
| 예산 기간 기준 | 가계부 공유, 새 key-value 테이블 `household_settings`(key `budget_period_basis`, 값 `salary`(기본)/`calendar`) |
| 그룹 삭제 | 분류의 `group_id`는 고치지 않는다. 없는/삭제된 그룹 id는 "그룹 없음"으로 해석 |
| group_budgets PK | `(household_id, group_id, year_month)` |

## 1. 계약서 반영 내용
§2 추가:
- 그룹 소속: `payment_sources.group_id`(nullable). null이거나 없는/삭제된 그룹 id면 "그룹 없음".
- 탭 상태: 기기별 `mc.selectedGroupKey`(`"all"` 또는 소문자 그룹 uuid). 없는 그룹이면 `"all"`. 로그아웃·나가기 때 지운다.
- 그룹 예산: `payment_groups.default_budget`(0 = 미설정) + `group_budgets.budget`(null = 그 달 지정 없음). group_budgets 행은 지우지 않는다.
- 배포 순서: 0002 마이그레이션을 먼저 실행한 뒤 웹·iOS 새 버전(새 클라이언트는 `group_id` 열을 항상 보냄).

§3: 데이터 테이블 5개 → 8개(공통 열, 인덱스 `(household_id, updated_at)`, `mc_touch` 트리거, RLS 3정책, grant select/insert/update, realtime 발행 동일). payment_sources에 `group_id uuid null`(FK 없음).
| 테이블 | PK | 고유 열 |
|---|---|---|
| payment_groups | `(household_id, id)` | `name text not null`, `color_hex text not null`, `sort_order int not null default 0`, `default_budget numeric(14,2) not null default 0 check (>= 0)` |
| group_budgets | `(household_id, group_id, year_month)` | `group_id uuid not null`, `year_month`(monthly_configs와 같은 check), `budget numeric(14,2) null check (null or >= 0)` |
| household_settings | `(household_id, key)` | `key text check (char_length 1..64)`, `value text not null default ''` |
- `pull_changes` 응답에 `payment_groups:[]`, `group_budgets:[]`, `household_settings:[]` 추가, `payment_sources` 행에 `group_id` 추가. 기존 필드 그대로.
- 기기 로컬에 선택 탭 추가.

§4:
- 용어: 화면의 "결제수단"은 모두 "분류". "미지정"은 그대로.
- 표시 순서: 그룹 (sort_order, 이름). 분류 (소속 그룹 순서, sort_order, 이름), 그룹 없는 분류는 뒤. 그룹이 하나도 없으면 지금과 같다.
- 칩 키: `allKeys` = 살아 있는 분류 전부 + (미지정 내역이 있으면) `"unassigned"`. `tabKeys` = 전체 탭이면 `allKeys`, 그룹 탭이면 그 그룹 분류의 키(`"unassigned"` 없음).
- 숨김 집합 H는 기기에 하나. 정리(prune)는 `allKeys` 기준으로만. 탭에서 적용되는 숨김 = H ∩ tabKeys.
- 화면 범위(달력 셀, 대시보드, 예산 막대, 선택일 목록): 전체 탭은 기존 규칙. 그룹 탭은 내역의 필터 키가 tabKeys에 있고 H에 없는 것. 목록·그래프·검색 화면은 탭과 무관(전체 기준).
- 칩 토글: H에서 그 키만 넣고 뺀다(다른 탭 키 보존). "전체" 칩: H ∩ tabKeys가 비었으면 H ∪ tabKeys, 아니면 H − tabKeys. 활성 표시는 H ∩ tabKeys가 비었을 때.
- 빈 문구: 그룹 탭에 분류 0개면 "이 그룹에 분류가 없어요", tabKeys가 모두 숨김이면 "선택한 분류가 없어요".
- 새 내역 기본 분류: 현재 탭에서 보이는 분류(미지정 제외)가 정확히 1개면 그것. 아니면 마지막 사용값(존재하고, 그룹 탭이면 그 탭 소속일 때만). 없으면 미지정.
- 예산: 기간은 `salary`면 기존 규칙, `calendar`면 대상 날짜 달의 1일~말일. 예산액은 그룹 탭이면 그 그룹의 그 달 예산. 전체 탭이면 그룹이 있을 때 그 달(보고 있는 달 'yyyy-MM') 살아 있는 그룹들의 예산 합 + `ungrouped_budget`, 그룹이 없을 때 monthly_configs.budget(없으면 1,000,000). 합이 0이면 "예산이 설정되지 않았어요". 사용액은 화면 범위 내역 중 기간 안의 지출·고정 지출 합(전체 탭은 그룹 없는 분류·미지정 포함 전부). 예: 그룹 예산 50만·100만, 사용 30만·80만 → 전체 예산 150만, 사용 110만(초과 아님).
- 분류를 그룹에 넣거나 뺄 때 `sort_order = 전체 최대 + 1`.
- 백업 JSON 새 옵셔널 필드: paymentSources 항목 `groupID`; payload `paymentGroups:[{id,name,colorHex,sortOrder,defaultBudget}]`, `groupBudgets:[{groupID,yearMonth,budget}]`(null 행은 내보내지 않음), `householdSettings:[{key,value}]`. 전체 교체: `paymentGroups` 키가 있을 때만 그룹·그룹 예산 교체. 병합: 그룹은 같은 id면 갱신, 같은 이름이면 재사용(id 치환), 아니면 추가. 분류의 `groupID`는 파일에 `paymentGroups` 키가 있을 때만 적용. 그룹 예산 (치환 groupID, yearMonth) upsert. householdSettings는 이미 있는 key면 건너뜀.

§5 (iOS):
- 새 속성 이름(이것만): `PaymentSource.groupID: UUID? = nil`; `PaymentGroup { id, name, colorHex, sortOrder, defaultBudget: Double = 0, needsSync, modifiedMs }`; `GroupBudget { groupID: UUID, yearMonth: String, budget: Double? = nil, needsSync, modifiedMs }`; `HouseholdSetting { settingKey: String, settingValue: String, needsSync, modifiedMs }`. 모든 속성 선언부 기본값.
- GroupBudget syncKey `"<group_id 소문자>|<year_month>"`, upsert `on_conflict=household_id,group_id,year_month`. HouseholdSetting은 `household_id,key`. 묘비는 payment_groups만(키 열 `id`).
- pull 적용·push 순서: payment_groups → payment_sources → 기존 나머지 → group_budgets → household_settings.
- 스키마 올림: UserDefaults `mc.sync.schemaVersion`(Int). 2 미만이고 가계부에 연결된 기기면 그 회차 맨 앞에서 `pull_changes(null)`을 한 번 더 받아 적용(cursor 유지). 로컬이 dirty라 덮어쓰지 않는 분류도 로컬 `groupID`가 nil이고 원격 `group_id`가 있으면 `groupID`만 채움. 성공 시 2 기록. 연결 안 된 기기는 연결 시점에 2 기록.

§6: 새 파일 `Models/PaymentGroup.swift`, `Views/Main/GroupTabBar.swift`, `Views/Detail/PaymentGroupManagementView.swift`. 컨테이너에 새 @Model 3개.

## 2. 서버 (`supabase/migrations/0002_groups.sql`, 0001 수정 금지)
1. 테이블 3개 `create table if not exists`, `alter table public.payment_sources add column if not exists group_id uuid null`.
2. 인덱스 3개. 3. 새 테이블에 mc_touch 트리거(drop if exists 후 create; 함수 재정의 금지). 4. RLS + 정책 3종(0001과 같은 do 블록), revoke 후 grant. 5. `create or replace function public.pull_changes(bigint)`: 0001 본문 + `group_id` + 새 배열 3개, 끝에 revoke/grant. 6. realtime 발행(가드 do 블록).
테스트: 0001→0002 실행 후 둘 다 재실행 무오류. 기존 기대값 갱신(발행 9개, RLS 10개, 빈 pull 새 배열, DELETE 거부 목록). 새 테스트: 격리, payment_groups LWW·삭제 고정, group_budgets/household_settings upsert 충돌 키(null budget 포함), check 위반, `group_id` 없이 payment_sources upsert 시 기존 group_id 유지, pull(null)/pull(since)에 새 배열과 group_id.

## 3. 웹 (web/src)
- domain/types.ts: `PaymentSource.groupId: string|null`; `PaymentGroup`, `GroupBudget`, `HouseholdSetting` 모델·Row·from/to. `paymentSourceToRow`는 `group_id` 항상 포함.
- domain/groups.ts(새): `ALL_GROUP_KEY`, `sortedGroups`, `effectiveGroupKey`, `displayOrderedSources`, `tabSources`, `tabChipKeys`, `tabEffectiveHiddenKeys`, `applyTabScope`, `toggleAllInTab`, `defaultPaymentSourceIdForTab`, `groupBudgetFor`, `budgetPeriodBasis`. 전체 탭이면 기존 totals.ts 결과와 같아야 함.
- domain/totals.ts: `budgetStatus`에 옵션 인자 `{ basis?, budget? }`(기본은 기존 동작). 다른 시그니처 그대로.
- domain/index.ts, testUtils.ts, backup.ts(§4 백업).
- data/repo.ts(DATA_TABLES·DataSnapshot·emptySnapshot·parsePullResult에 3개, IdTable에서 group_budgets/household_settings 제외, upsert 3종), memoryRepo.ts, merge.ts, realtime.ts(KEY_OF.groupBudgets = `groupId|yearMonth`, householdSettings = key), prefs.ts(`mc.selectedGroupKey`), store.ts(selectedGroupKey, selectGroupTab, 그룹 CRUD/reorder, setGroupMonthBudget(groupId, yearMonth, budget|null), setBudgetPeriodBasis, updatePaymentSource patch에 groupId, toggleSourceKey/toggleAllSources를 §4 규칙, CACHE_VERSION = 2, clearAccountData·leaveHousehold에서 탭 키 삭제, importRows 그룹 먼저, snapshot/캐시/applyPull/pending에 새 목록), selectors.ts(useSelectedGroupKey, usePaymentGroups, useTabSources, useBudgetBasis; useChipKeys·useEffectiveHiddenKeySet·useScopedTransactions·useAllSourcesHidden 탭 기준; usePaymentSources 표시 순서), demo.ts(데모 그룹 2개).
- components/GroupTabs.tsx(새, 그룹 0개면 렌더 안 함, 끝에 "그룹 관리" 버튼 → openSheet({kind:'settings', page:'groups'})), PaymentSourceChips.tsx(탭의 분류만, 미지정 칩은 전체 탭만, 분류 0개 안내), Dashboard.tsx(탭·기간 기준 budgetStatus), DayList.tsx(빈 문구 2종), screens/MainScreen.tsx(GroupTabs를 칩 위), TransactionForm.tsx·OcrImport.tsx(defaultPaymentSourceIdForTab, 글자), OcrImportEdit/SearchSheet/SettingsRecurringPage(글자).
- settings: settingsUtil(SETTINGS_PAGES에 'groups', 제목 "그룹 관리"/"분류 관리"), SettingsGroupsPage.tsx(새: 목록·순서·추가, 편집기: 이름·색·소속 분류 체크·새 분류 추가·삭제 "그룹을 삭제해도 분류와 내역은 남아요". 예산 입력 없음, 저장해도 기본 월 예산 유지), SettingsPaymentSourcesPage(글자, 그룹별 섹션 "그룹 없음" 포함, 편집기에 그룹 선택 + "새 그룹 만들기"), SettingsBudgetPage(설정 '예산 관리' 페이지 `budget`, 허브 '예산' 묶음의 한 줄: 예산 기간 기준 선택 "가족 모두에게 적용돼요", 달력 기준이면 월급날 비활성, 그룹이 없으면 전체 월 예산, 그룹이 있으면 그룹별 기본 월 예산 + "{M}월만 다르게 정하기"/"기본값 사용", '그룹 없는 지출' 예산, 읽기 전용 "{M}월 전체 예산" + "전체 예산은 그룹별 예산을 더한 값이에요."), SettingsHub/SettingsSheet("그룹 관리"), backupMerge·SettingsBackupGroup(§4).
- 글자 교체 표(웹·iOS 공통): 결제수단 관리→분류 관리 / 결제수단 추가·수정·삭제→분류 추가·수정·삭제 / 결제수단 이름(예: 신용카드)→분류 이름(예: 예주 데이트) / 등록된 결제수단이 없어요→등록된 분류가 없어요 / 결제수단을 삭제할까요?→분류를 삭제할까요? / 이 결제수단을 삭제하면…→이 분류를 삭제하면… / 선택한 결제수단이 없어요→선택한 분류가 없어요 / 결제수단(입력 화면)→분류 / 결제수단 선택·다중 선택·필터→분류 선택·다중 선택·필터.

## 4. iOS (MoneyCheck/)
- Models/PaymentGroup.swift(새: PaymentGroup, GroupBudget, HouseholdSetting, SyncTrackable), PaymentSource.swift(`groupID: UUID? = nil`, init 끝 인자), SyncSupport.swift(SyncTable 3개), MoneyCheckApp.swift(컨테이너 3개), SyncDTOs.swift(PaymentSourceDTO.groupID encodeOrNull, DTO 3종, PullResponse 배열 3개(없으면 빈 배열), SyncMapper), SyncService.swift(applyPull·pushAllDirty 순서, keyColumn, dirtyRecordCount·localRecordCount, 스키마 올림).
- BudgetViewModel: 상태 paymentGroups, groupBudgets, householdSettings, selectedGroupKey(UserDefaults `mc.selectedGroupKey`); fetchData·markAllDirty·wipeSyncedData 반영. 탭 반영: paymentSourceFilterKeys, effectiveHiddenPaymentSourceKeys, makeVisibilityFilter, isShowingAllSources, isHidingAllSources, toggleAllSources, defaultPaymentSourceID. 새 계산값 tabPaymentSources, displayOrderedPaymentSources, isSelectedGroupEmpty. budgetStatus(for:scope:)는 .filtered일 때 탭·기간 기준 반영(시그니처 그대로). CRUD: addPaymentGroup, updatePaymentGroup, deletePaymentGroup(묘비, 선택 탭이면 "all"), movePaymentGroups, setGroup(_:for:), movePaymentSources(inGroup:fromOffsets:toOffset:), setGroupBudget(groupID:yearMonth:budget:), budgetPeriodBasis / setBudgetPeriodBasis. addPaymentSource에 `groupID: UUID? = nil`. 백업(§4).
- Views: GroupTabBar.swift(새), PaymentSourceFilterBar(탭의 분류만, 미지정은 전체 탭만), MainView(그룹 있으면 탭 줄, 칩 바 조건, 빈 문구, 그룹 관리 시트), DashboardView(그대로), PaymentGroupManagementView.swift(새, showsCloseButton, 편집 시트에 예산 입력 없음), BudgetManagementView.swift(예산 관리, 웹 SettingsBudgetPage와 같은 규칙·문구), PaymentSourceManagementView(글자, 그룹별 Section, 그룹 Picker, 섹션 안 onMove), SettingsManagementViews(허브 "그룹 관리"/"분류 관리", '예산' 묶음의 "예산 관리" 줄, Recurring Picker 글자), TransactionFormView·SearchView·ListView·OCRImportView·AccountSettingsView·CustomCalendarView(글자, 칩 순서). `MoneyCheck/` 문자열 리터럴에 "결제수단"이 남지 않게.

## 5. 위험
1. 0002를 먼저 실행하지 않고 배포하면 분류 저장 실패. 2. 옛 클라이언트 upsert가 group_id를 지우지 않는지 실DB 확인. 3. iOS 스키마 올림 누락 시 소속 유실. 4. SwiftData: 새 @Model 컨테이너 누락·기본값 없는 속성은 크래시. 5. 숨김 키를 탭 기준으로 덮어쓰면 다른 탭 숨김 유실 → 테스트로 고정. 6. 웹 CACHE_VERSION 2. 7. group_budgets 행 삭제 금지.
