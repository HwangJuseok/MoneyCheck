# MoneyCheck 동기화·공통 규칙 계약서

iOS 앱(`MoneyCheck/`), 웹 앱(`web/`), Supabase(`supabase/`) 작업자는 모두 이 문서를 먼저 읽는다.
여기 적힌 이름·형식·규칙을 임의로 바꾸지 않는다. 바꿔야 하면 구현하지 말고 "결정 필요"로 보고한다.

공통 금지: git commit / push / 배포 금지. README.md, PROGRESS.md, DECISIONS.md는 메인 세션만 수정.

---

## 1. 사용자 결정 (확정)
- 내역마다 **결제수단**(신용카드/체크카드/현금 등, 사용자가 자유롭게 추가) 필드. 목록은 설정에서 사용자가 관리(추가/이름변경/색/삭제/순서).
- 메인 화면 **결제수단 다중 선택 칩**으로 달력에 표시할 결제수단 선택. 여러 개 켜면 합산 표시.
- 서버: **Supabase** (Postgres + Auth + Realtime). 로그인: **Google**. **가족이 같은 가계부 공유**(초대 코드).
- 웹: iOS와 같은 UI/UX, 모바일 웹 + 데스크탑 반응형. 배포: **Vercel**.
- 기존 사용자 정의 카테고리(CategoryDefinition)를 내역 입력/목록/그래프/검색에서 실제로 사용 가능하게 연결.
- **그룹**(2026-12-07, 상세 설계 `docs/GROUPS_PLAN.md`): 결제수단 칩 위에 "그룹"(가계부 공유). 결제수단은 화면에서 **"분류"**라 부르고 그룹 0~1개에 속한다. 내역은 `payment_source_id`만 가지며 그룹은 분류에서 유도한다.
- 메인 화면 칩 위에 탭 [전체][그룹…]. 그룹 탭을 고르면 달력 셀·대시보드·예산 막대·선택일 목록·칩이 그 그룹 기준.
- 그룹별 월 예산. 예산 기간 기준(월급날 기준 / 달력 한 달)은 설정에서 고르며 가계부 전체(전체 예산·그룹 예산 공통)에 적용.

## 2. 설계 결정
| 주제 | 결정 |
|---|---|
| 카테고리 키 | `categoryRawValue`(서버 `category text`)에 기본 카테고리는 CategoryType rawValue(`"식비"` 등 10종), 사용자 카테고리는 `"custom:<uuid 소문자>"`. 해석 실패(삭제된 사용자 카테고리 등) 시 "기타"로 표시. |
| enum 값 | iOS rawValue 문자열 그대로 사용: type `'수입'`,`'지출'`,`'고정 지출'` / category kind `'지출'`,`'수입'` / savings kind `'예금'`,`'적금'`,`'비상금'`,`'투자'` |
| 날짜 | 서버 `occurred_on date` = 기기 로컬 달력 날짜 `yyyy-MM-dd`(gregorian, POSIX). iOS는 pull 시 로컬 날짜가 같으면 기존 `date`(시각 포함) 유지, 다르면 그 날 정오(12:00)로 만든다. |
| 충돌 | 행마다 `client_updated_ms bigint`(수정 시각 epoch ms). 서버 트리거가 더 오래된 쓰기를 무시(LWW). |
| 삭제 | 서버는 `deleted boolean` 소프트 삭제(DELETE 권한 없음). **한 번 삭제된 행은 서버 트리거가 되살리지 않는다**(더 새로운 쓰기가 와도 deleted=true 유지, updated_at은 갱신되어 다음 pull에 삭제로 전달). iOS 로컬은 하드 삭제 + `PendingDeletion` 묘비 모델. |
| PK | 데이터 테이블 PK `(household_id, id)`. monthly_configs는 `(household_id, year_month)`, group_budgets는 `(household_id, group_id, year_month)`, household_settings는 `(household_id, key)`. |
| 반복 생성 | 클라이언트 생성 + 결정적 id: `uuidv5(name: "yyyy-MM", namespace: recurring_series_id)`. iOS·웹 동시 생성해도 같은 PK → upsert로 합쳐짐. |
| iOS 실시간 | WebSocket 미사용. 포그라운드 20초 폴링 + 로컬 변경 1.5초 디바운스 + 수동 버튼. |
| 사진 | v1은 기기 로컬 전용(영수증·카테고리 사진 동기화 안 함). 웹은 아이콘만 표시. |
| 가계부 수 | 사용자당 1개(`household_members.user_id` unique). |
| 기존 로컬 데이터 / 계정 전환 | **계정(가계부)마다 따로**(사용자 결정 2026-12-07). 이 기기가 한 번도 가계부에 연결된 적 없을 때(UserDefaults `mc.sync.everLinked` 없음)만 로컬 전체를 dirty로 표시해 처음 연결한 가계부에 병합 업로드. 이미 연결된 적이 있는 기기에서 로그아웃·가계부 나가기·다른 가계부로 전환할 때는: (가능하면 먼저 동기화해 올리지 못한 변경을 보내고) 기기의 동기화 대상 데이터(내역·카테고리·결제수단·월설정·저축·그룹·그룹 예산·가계부 설정·묘비)를 모두 지우고, 기기 로컬의 선택 탭(`mc.selectedGroupKey`)도 지우고 cursor 초기화 → 새 가계부는 pull(null)로 받기만 한다. 서버 데이터는 그대로. 기기 로컬 설정(테마 등)은 유지. 로그아웃 상태에서 새로 입력한 내역은 다음에 연결되는 가계부로 올라간다. 영수증 사진은 기기 전용이라 지울 때 함께 사라짐 → 확인 창에서 안내. |
| 로그인 중 백업 복원 | 전체 교체가 아니라 병합(id 기준 upsert, 삭제 없음; 카테고리·저축은 이름+종류 같으면 건너뜀). 로그인 안 했으면 기존처럼 전체 교체. |
| 필터 상태 | **숨긴** 결제수단 키 집합을 기기별 저장(iOS UserDefaults `mc.hiddenPaymentSourceKeys`, 웹 localStorage 같은 키). 기본 전부 표시. 숨김 집합은 기기당 하나이며 그룹 탭과 무관(탭은 "어떤 칩이 보이는가"만 정함). |
| 화면 용어 | 상위 "그룹", 하위 "분류"(화면의 "결제수단" 글자만 교체). 코드·DB·저장 키 이름(`payment_sources`, `PaymentSource`, `mc.hiddenPaymentSourceKeys` 등)은 그대로. |
| 그룹 소속 | `payment_sources.group_id`(nullable, FK 없음). null이거나 없는/삭제된 그룹 id면 "그룹 없음". 그룹 없는 분류와 미지정은 [전체] 탭에서만 보인다(가상 "기타" 그룹 없음). 그룹을 삭제해도 분류의 `group_id`는 고치지 않는다. |
| 탭 상태 | 기기별 `mc.selectedGroupKey`(iOS UserDefaults, 웹 localStorage). 값은 `"all"` 또는 소문자 그룹 uuid. 없는(삭제된) 그룹이면 `"all"`. 로그아웃·가계부 나가기 때 지운다. 탭 줄은 살아 있는 그룹이 1개 이상일 때만 표시(그룹을 안 쓰면 지금 화면과 같음). |
| 그룹 예산 | `payment_groups.default_budget`(0 = 미설정) + 달별 지정 `group_budgets.budget`(null = 그 달 지정 없음). 그 달 예산 = 달별 지정 ?? 기본. 달별 지정 해제는 행을 지우지 않고 `budget = null`(서버가 삭제 행을 되살리지 않으므로 group_budgets 행은 지우지 않는다). |
| 예산 기간 기준 | 가계부 공유 설정 `household_settings` key `budget_period_basis`, 값 `salary`(기본, 행이 없을 때도) / `calendar`. 전체 예산·그룹 예산에 공통 적용. |
| 그룹 없는 지출 예산 (2026-12-14) | 가계부 공유 설정 `household_settings` key `ungrouped_budget`, 값은 원 단위 정수 문자열(예 `"200000"`). 없거나 숫자가 아니거나 0 이하면 0. 그룹이 있을 때만 전체 예산 합에 더한다. |
| 배포 순서 | `0002_groups.sql` 마이그레이션을 먼저 실행한 뒤 웹·iOS 새 버전을 배포한다(새 클라이언트는 payment_sources upsert에 `group_id` 열을 항상 보낸다. 옛 클라이언트는 보내지 않으므로 기존 `group_id`가 유지된다). |
| 결제수단 기본값 | 자동 생성 안 함. 관리 화면에 "신용카드 / 체크카드 / 현금" 빠른 추가 버튼(그 밖의 이름은 + 버튼으로 직접 추가). |
| 웹 로그인 | 필수. iOS는 로그인 없이도 로컬로 동작(지금과 동일). |
| 웹 OCR | 제공(사용자 결정). tesseract.js + kor/eng 최고 정확도 데이터, 로그인 후 백그라운드 미리 받기, IndexedDB 캐시. |

## 3. Supabase 스키마 (`supabase/migrations/0001_init.sql` + `0002_groups.sql`)

`0002_groups.sql`은 0001을 실행한 DB에 추가로 실행한다(0001은 수정하지 않음). 둘 다 재실행 가능하며, 0001을 다시 실행했다면 `pull_changes`가 0001 본문으로 돌아가므로 반드시 0002도 다시 실행한다.

**데이터 테이블 8개 공통 열**(transactions, categories, payment_sources, monthly_configs, savings_accounts, payment_groups, group_budgets, household_settings):
`household_id uuid not null references households(id) on delete cascade`, `deleted boolean not null default false`, `client_updated_ms bigint not null default 0`, `created_at timestamptz not null default now()`, `updated_at timestamptz not null default now()`, `created_by uuid default auth.uid()`, `updated_by uuid`. 인덱스 `(household_id, updated_at)`.

| 테이블 | PK | 고유 열 |
|---|---|---|
| households | `id uuid default gen_random_uuid()` | `name text not null`, `invite_code text unique`, `invite_expires_at timestamptz`, `created_by uuid`, `created_at timestamptz default now()` |
| household_members | `(household_id, user_id)` + `unique(user_id)` | `user_id uuid references auth.users on delete cascade`, `role text check (role in ('owner','member'))`, `display_name text`, `email text`, `joined_at timestamptz default now()` |
| transactions | `(household_id, id uuid)` | `occurred_on date not null`, `type text check in ('수입','지출','고정 지출')`, `amount numeric(14,2) not null check (amount >= 0)`, `category text not null`, `memo text not null default ''`, `payment_source_id uuid null`, `is_recurring boolean not null default false`, `is_applied_recurring boolean not null default false`, `recurring_series_id uuid null`; 인덱스 `(household_id, occurred_on)` |
| categories | `(household_id, id)` | `name text not null`, `icon_name text not null`(SF Symbol 이름), `kind text check in ('지출','수입')`, `color_hex text null`, `sort_order int not null default 0` |
| payment_sources | `(household_id, id)` | `name text not null`, `color_hex text not null`, `sort_order int not null default 0`, `group_id uuid null`(0002, FK 없음) |
| monthly_configs | `(household_id, year_month)` | `year_month text check (year_month ~ '^\d{4}-\d{2}$')`, `salary_day int check 1..31`, `budget numeric(14,2) not null` |
| savings_accounts | `(household_id, id)` | `name text not null`, `kind text not null`, `amount numeric(14,2) not null` |
| payment_groups (0002) | `(household_id, id)` | `name text not null`, `color_hex text not null`, `sort_order int not null default 0`, `default_budget numeric(14,2) not null default 0 check (default_budget >= 0)` |
| group_budgets (0002) | `(household_id, group_id, year_month)` | `group_id uuid not null`(FK 없음), `year_month text check (year_month ~ '^\d{4}-\d{2}$')`, `budget numeric(14,2) null check (budget is null or budget >= 0)` |
| household_settings (0002) | `(household_id, key)` | `key text check (char_length(key) between 1 and 64)`, `value text not null default ''` |

**트리거** `mc_touch()` — 데이터 테이블 8개 `before insert or update`(0002는 0001의 함수를 재사용, 재정의하지 않음):
```sql
if tg_op = 'UPDATE' and new.client_updated_ms < old.client_updated_ms then return null; end if;
new.updated_at := now(); new.updated_by := auth.uid(); return new;
```
(upsert 시 오래된 쓰기는 조용히 무시된다.)

**RLS**: 전 테이블 enable. 헬퍼 `is_household_member(hid uuid) returns boolean` (security definer, stable, `set search_path = public`).
- 데이터 테이블: select / insert / update 모두 `is_household_member(household_id)` (using + with check). delete 정책 없음.
- households, household_members: 멤버에게 select만. 쓰기는 RPC로만.
- grant: `grant select, insert, update on <데이터 테이블 8개> to authenticated`(revoke all 후); `grant select on households, household_members to authenticated`. 함수는 `revoke all on function ... from public, anon` 후 `grant execute ... to authenticated`.

**RPC** (전부 `set search_path = public`):
| 함수 | 보안 | 동작 |
|---|---|---|
| `create_household(p_name text) returns json` | definer | 이미 멤버면 예외 `already_member`. 가계부 + owner 멤버 생성. display_name·email은 `auth.jwt()`의 `user_metadata.full_name`/`email`. 반환은 `my_household()`와 같은 형태. |
| `create_invite_code() returns text` | definer | 멤버만. `upper(substr(replace(gen_random_uuid()::text,'-',''),1,8))`, 만료 7일, 기존 코드 교체. |
| `join_household(p_code text) returns json` | definer | 코드 `upper(trim())`, 없으면 `invalid_code`, 만료면 `expired_code`. `household_members` insert `on conflict (user_id) do update set household_id = excluded.household_id, role='member'`. 반환은 `my_household()` 형태. 떠난 가계부 처리는 0004(§8). |
| `leave_household() returns void` | definer | 자기 멤버십 삭제. 빈 가계부 삭제·소유자 승계는 0004(§8). |
| `my_household() returns json` | definer | `{id, name, role, invite_code, invite_expires_at, members:[{user_id, display_name, email, role}]}` 또는 null. |
| `pull_changes(p_since_ms bigint default null) returns json` | invoker | 자기 가계부 기준 `{household_id, server_time_ms, transactions:[], categories:[], payment_sources:[], monthly_configs:[], savings_accounts:[], payment_groups:[], group_budgets:[], household_settings:[]}`(0002가 뒤 3개 배열과 payment_sources 행의 `group_id`를 추가, 기존 필드는 그대로). 각 행은 그 테이블의 열 전부(공통 열 포함). `p_since_ms` null → `deleted = false` 행만, 값 있으면 `updated_at > to_timestamp(p_since_ms/1000.0)` 행 전부(삭제 포함). 빈 배열은 `[]`. `occurred_on`은 `'yyyy-MM-dd'` 문자열, numeric은 JSON number. 가계부 없으면 null. |

**Realtime**: `alter publication supabase_realtime add table` 데이터 테이블 8개 + household_members(발행 테이블 9개).

**JSON 필드명**: 서버/REST/pull_changes 응답은 위 snake_case 열 이름 그대로.

**동기화 대상 / 기기 로컬**
- 동기화: 내역, 사용자 카테고리, 결제수단(분류, 그룹 소속 포함), 월별 예산·월급날, 저축 계좌, 그룹, 그룹 월 예산, 가계부 공통 설정(예산 기간 기준, 그룹 없는 지출 예산).
- 기기 로컬: 테마, 글꼴, 알림, 달력 시작 요일, 연간 합계 표시, 결제수단 필터, 선택한 그룹 탭(`mc.selectedGroupKey`), 사진.

## 4. 공통 규칙 (iOS·웹 동일 구현)
- **카테고리 키**: 위 §2. 사용자 카테고리 kind `'지출'`은 지출·고정 지출 내역에, `'수입'`은 수입 내역에 노출. 기본 카테고리 노출 규칙은 현행(수입: 월급·보너스·기타 / 지출: 식비·교통/차량·의료비·문화생활·마트/생필품·교육·구독비·기타). 사용자 카테고리는 기본 목록 뒤(sort_order, 이름순).
- **결제수단 미지정**: `payment_source_id`가 null이거나 존재하지 않는(삭제된) id. 필터 키 `"unassigned"`. 결제수단 필터 키는 소문자 uuid 문자열.
- **필터 적용 범위**: 달력 셀 금액, 대시보드(수입/지출/월간/연간/예산바), 메인 선택일 목록. 목록·그래프 화면은 전체 기준. 검색 화면에는 결제수단 조건을 추가.
- **칩 동작**: 결제수단이 1개 이상 있을 때만 칩 바 표시. "미지정" 칩은 미지정 내역이 있을 때만 표시. 칩을 눌러 표시/숨김 토글. 모든 칩이 숨김이어도 그대로 유지(마지막 칩을 따로 꺼도 같음): 달력 금액, 대시보드 합계, 예산 막대, 선택한 날짜 목록이 모두 비고, 목록 빈 문구는 "선택한 분류가 없어요". 맨 앞에 "전체" 칩: 숨긴 칩이 없으면 지금 칩 키(결제수단 전부 + 표시 중이면 "unassigned")를 모두 숨기고, 하나라도 숨겼으면(모두 숨김 포함) 숨김 집합을 비움. 숨긴 칩이 없을 때만 활성 표시. 결제수단이 하나도 없으면 숨김 집합은 무시(전부 표시). 지운 결제수단 키 정리는 더 이상 칩이 아닌 키만 지우며, 모두 숨김을 전부 표시로 바꾸지 않음. (그룹 탭이 있을 때의 일반 규칙은 아래 **그룹 탭**. [전체] 탭에서는 이 문단과 결과가 같다.)
- **새 내역 기본 결제수단**: 현재 탭의 필터에서 보이는 결제수단이 정확히 1개(미지정 제외)면 그것, 아니면 마지막 사용값(기기 로컬 `mc.lastPaymentSourceID`; 존재하고, 그룹 탭이면 그 탭 소속일 때만), 없으면 미지정.
- **용어**: 화면의 "결제수단"은 모두 "분류"로 쓴다. "미지정"은 그대로. 이 문서의 "결제수단"은 분류(`payment_sources`)를 뜻한다.
- **표시 순서**: 그룹은 (sort_order, 이름). 분류는 (소속 그룹 순서, sort_order, 이름)이고 그룹 없는 분류는 뒤. 그룹이 하나도 없으면 지금과 같다. 분류를 그룹에 넣거나 뺄 때 그 분류의 `sort_order = 전체 분류 최대 + 1`.
- **그룹 탭**
  - 칩 키: `allKeys` = 살아 있는 분류 전부 + (미지정 내역이 있으면) `"unassigned"`. `tabKeys` = 전체 탭이면 `allKeys`, 그룹 탭이면 그 그룹 분류의 키(`"unassigned"` 없음).
  - 숨김 집합 H는 기기에 하나. 정리(prune)는 `allKeys` 기준으로만. 탭에서 적용되는 숨김 = H ∩ tabKeys.
  - 화면 범위(달력 셀, 대시보드, 예산 막대, 선택일 목록): 전체 탭은 기존 규칙. 그룹 탭은 내역의 필터 키가 tabKeys에 있고 H에 없는 것. 목록·그래프·검색 화면은 탭과 무관(전체 기준).
  - 칩 토글: H에서 그 키만 넣고 뺀다(다른 탭 키 보존). "전체" 칩: H ∩ tabKeys가 비었으면 H ∪ tabKeys, 아니면 H − tabKeys. 활성 표시는 H ∩ tabKeys가 비었을 때.
  - 그룹 탭의 칩 바에는 그 그룹 분류만, "미지정" 칩은 전체 탭에서만.
  - 빈 문구: 그룹 탭에 분류 0개면 "이 그룹에 분류가 없어요", tabKeys가 모두 숨김이면 "선택한 분류가 없어요".
- **예산**: 기간은 예산 기간 기준이 `salary`면 기존 규칙(월급날 기준), `calendar`면 대상 날짜 달의 1일~말일. 예산액은 그룹 탭이면 그 그룹의 그 달 예산(달별 지정 ?? 기본, 0 = 미설정). 전체 탭이면 살아 있는 그룹이 있을 때 그 달 그룹별 예산 합 + `ungrouped_budget`, 그룹이 없을 때 monthly_configs.budget(없으면 1,000,000). 사용액은 화면 범위 내역 중 기간 안의 지출·고정 지출 합.
- **반복 생성 (`planRecurring`)**
  - 템플릿 = `isRecurring && !isAppliedRecurring && !deleted`. 시리즈 id = `recurring_series_id ?? 템플릿 id`(없으면 템플릿에 기록).
  - 앵커 일자 = 시리즈 첫 내역의 일(day). 시리즈 첫 내역 = 같은 시리즈 id를 가진 내역 중 가장 이른 날짜(없으면 템플릿). 이렇게 하면 31일 → 28일 → 다시 31일로 복귀.
  - 템플릿 달 다음 달부터 "오늘 기준 다음 달 말일"까지 매달: 회차 id = `uuidv5(name: "yyyy-MM", namespace: seriesId)`. 날짜 = min(앵커, 그 달 말일).
  - 같은 id 또는 같은 시리즈·같은 달 내역이 이미 있으면 새로 만들지 않고 그것을 다음 템플릿으로. 없으면 그 id로 복제(type, amount, category, memo, payment_source_id 복사, 사진 제외, `recurring_series_id` 승계, isRecurring=true, isAppliedRecurring=false).
  - 새 회차 값(type, amount, category, memo, payment_source_id)은 **현재 템플릿(가장 최근 회차)**에서 복사한다(나중 회차를 고치면 이후 회차에 이어짐).
  - 다음 회차 id가 이미 삭제된 상태(서버 deleted=true 또는 iOS 묘비)면 시리즈는 거기서 끝난다(되살리지 않음).
  - 이전 템플릿은 `isAppliedRecurring = true`. 결과는 dirty(동기화 대상).
  - 템플릿이 "반복 해제"(isRecurring=false)되면 시리즈 종료.
- **UUID v5 검증 벡터**(Node crypto로 확인 완료):
  - `uuidv5("python.org", 6ba7b810-9dad-11d1-80b4-00c04fd430c8)` = `886313e1-3b8a-5372-9b90-0c9aee199e5d`
  - `uuidv5("2026-12", 11111111-2222-3333-4444-555555555555)` = `3a5e1ac8-d4f8-53a2-99b8-6f1b98f96b17`
  - 출력은 소문자 문자열. iOS `UUID.uuidString`은 대문자이므로 서버 전송·키 생성 시 `.lowercased()`.
- **월별 설정**: 행이 없으면 기본값(예산 1,000,000 / 월급날 25일)을 읽기만. 기본값 행을 서버에 올리지 않는다(iOS `getMonthlyConfig`가 만든 행은 `needsSync = false`).
- **색 팔레트 24색**(결제수단·그룹·카테고리 공용, 순서 고정): `#FF6B6B`, `#FF9F43`, `#FECA57`, `#1DD1A1`, `#10B981`, `#48DBFB`, `#2E86DE`, `#5F27CD`, `#A55EEA`, `#FF6B8B`, `#8395A7`, `#576574`, `#C0392B`, `#E17055`, `#D4A017`, `#6AB04C`, `#00897B`, `#81ECEC`, `#74B9FF`, `#1E3799`, `#6C5CE7`, `#E84393`, `#8D6E63`, `#2D3436`. 새 항목 기본색은 (기존 개수 % 24)번째.
- **카테고리 아이콘 63종**: SF Symbol 이름으로 저장, 목록·순서는 iOS `CategoryEditorView.iconChoices`와 웹 `CATEGORY_ICON_CHOICES`가 같다(웹은 lucide 아이콘으로 대응, 모르는 이름은 원 모양).
- **금액 축약 표기**(달력 셀): iOS `CustomCalendarView.formatCompact`와 같은 출력(1,000 이상 `K`, 1,000,000 이상 `M`, 소수 1자리, 반올림 half-up, 불필요한 .0 제거).
- **백업 JSON**: iOS `BackupPayload` 필드명 그대로(camelCase, 날짜 ISO8601). 새 옵셔널 필드: transaction `paymentSourceID`, `recurringSeriesID`, `isAppliedRecurring`; category `id`, `colorHex`; savings account `id`; payload `paymentSources:[{id,name,colorHex,sortOrder}]`, `monthlyConfigs`. 웹·iOS가 서로의 백업 파일을 읽을 수 있어야 한다.
  - 그룹(새 옵셔널 필드): paymentSources 항목 `groupID`; payload `paymentGroups:[{id,name,colorHex,sortOrder,defaultBudget}]`, `groupBudgets:[{groupID,yearMonth,budget}]`(budget이 null인 행은 내보내지 않음), `householdSettings:[{key,value}]`.
  - 전체 교체: `paymentGroups` 키가 있을 때만 그룹·그룹 예산을 교체.
  - 병합: 그룹은 같은 id면 갱신, 같은 이름이면 기존 그룹 재사용(파일 안 id를 기존 id로 치환), 아니면 추가. 분류의 `groupID`는 파일에 `paymentGroups` 키가 있을 때만 적용(치환된 id). 그룹 예산은 (치환 groupID, yearMonth)로 upsert. householdSettings는 이미 있는 key면 건너뜀.

## 5. iOS 동기화 설계
- **메타데이터**: Transaction, CategoryDefinition, SavingsAccount, MonthlyConfig, PaymentSource, PaymentGroup, GroupBudget, HouseholdSetting에 `public var needsSync: Bool = true`, `public var modifiedMs: Int = 0` (선언부 리터럴 기본값 → 경량 마이그레이션, 기존 행은 자동 dirty).
- **그룹 모델(새 속성 이름은 이것만, 모든 속성 선언부 기본값)**: `PaymentSource.groupID: UUID? = nil`; `PaymentGroup { id, name, colorHex, sortOrder, defaultBudget: Double = 0, needsSync, modifiedMs }`; `GroupBudget { groupID: UUID, yearMonth: String, budget: Double? = nil, needsSync, modifiedMs }`; `HouseholdSetting { settingKey: String, settingValue: String, needsSync, modifiedMs }`.
- **그룹 동기화 키**: GroupBudget syncKey `"<group_id 소문자>|<year_month>"`, upsert `on_conflict=household_id,group_id,year_month`. HouseholdSetting은 `on_conflict=household_id,key`(syncKey = key). 묘비(PendingDeletion)는 payment_groups만(키 열 `id`). group_budgets·household_settings는 삭제하지 않는다.
- **적용·업로드 순서**: pull 적용과 push 모두 payment_groups → payment_sources → 기존 나머지 → group_budgets → household_settings.
- **스키마 올림**: UserDefaults `mc.sync.schemaVersion`(Int). 2 미만이고 가계부에 연결된 기기면 그 동기화 회차 맨 앞에서 `pull_changes(null)`을 한 번 더 받아 적용(cursor 유지). 로컬이 dirty라 덮어쓰지 않는 분류도 로컬 `groupID`가 nil이고 원격 `group_id`가 있으면 `groupID`만 채운다. 성공 시 2 기록. 연결 안 된 기기는 연결 시점에 2 기록.
- **dirty 표시**: VM의 변경 메서드에서만 명시적으로(`markDirty()` = `needsSync = true; modifiedMs = max(현재 epoch ms, modifiedMs + 1)` — 기기 시계가 늦어도 단조 증가). didSet 금지. SyncService가 원격 값을 적용할 때는 표시하지 않음.
- **자동 반복 생성의 수정 시각(iOS·웹 공통)**: 반복 처리가 템플릿을 적용 완료로 바꾸거나 시리즈 id를 기록할 때는 `이전 ms + 1`, 새로 만드는 회차는 `1`. 사람이 한 실제 수정(현재 시각)을 절대 이기지 않게 하기 위함. 묘비 시각도 `max(현재, 레코드 ms + 1)`.
- **연결된 아이폰의 반복 처리 시점**: 앱 시작 시 바로 하지 않고 동기화(pull) 뒤에 한다(오래된 로컬 사본으로 만들지 않기 위해). 업로드가 있었던 회차에는 같은 동기화 안에서 한 번 더 pull해 서버가 이긴 값을 받아온다.
- **삭제**: VM이 하드 삭제하며 `PendingDeletion(recordID: String, tableName: String, deletedMs: Int)` 삽입. 가계부가 연결된 적이 있을 때만(UserDefaults `mc.sync.householdID` 존재) 기록.
- **`syncNow()`** (동시 실행 1개):
  1. `rpc/pull_changes(cursor)` 적용.
     - 묘비 있는 id: 원격 deleted면 묘비 제거; `deletedMs >= 원격 ms`면 건너뜀; 아니면 묘비 버리고 원격 삽입.
     - 원격 deleted: 로컬 dirty이고 더 최신이면 유지, 아니면 묘비 없이 로컬 삭제.
     - 그 외: 로컬 없으면 삽입; `!needsSync || 원격 ms > modifiedMs`면 덮어씀(needsSync=false, modifiedMs=원격 ms).
  2. 묘비 push: `PATCH /rest/v1/<table>?household_id=eq.H&id=in.(…)` 본문 `{deleted: true, client_updated_ms}`. 성공 시 묘비 삭제.
  3. dirty upsert: `POST /rest/v1/<table>?on_conflict=household_id,id` (monthly_configs는 `household_id,year_month`, group_budgets는 `household_id,group_id,year_month`, household_settings는 `household_id,key`), 헤더 `Prefer: resolution=merge-duplicates,return=minimal`, 200건 단위. 성공 시 스냅샷 이후 `modifiedMs`가 그대로인 행만 `needsSync=false`.
  4. 저장 후 `cursor = server_time_ms - 10_000`(UserDefaults `mc.sync.cursor`), `viewModel.fetchData()`, `processRecurringTransactions()`. 새 dirty가 생기면 1회 더.
- **시점**: 실행 시, scenePhase `.active` 전환, active 동안 20초마다, `viewModel.onLocalChange` 후 1.5초, 계정 화면 "지금 동기화".
- **상태**: `idle / syncing / offline / error(String) / needsLogin / needsHousehold / notConfigured`. 오류 시 로컬은 그대로 동작, 다음 주기 재시도.
- **가계부 전환**: `mc.sync.householdID`가 현재와 다르면 cursor 삭제, 묘비 전부 삭제, 전 레코드 `needsSync=true` 후 pull(null) → push.
- **인증(PKCE)**: verifier 64자(URL-safe), challenge = base64url(SHA256(verifier)) 패딩 없음. `GET {url}/auth/v1/authorize?provider=google&redirect_to=moneycheck://auth-callback&code_challenge=…&code_challenge_method=s256` 를 ASWebAuthenticationSession(callbackURLScheme `moneycheck`)으로 열기. 콜백 `code`로 `POST /auth/v1/token?grant_type=pkce` 본문 `{"auth_code":…, "code_verifier":…}`. 갱신 `POST /auth/v1/token?grant_type=refresh_token` 본문 `{"refresh_token":…}`; 만료 60초 전 요청 직전 갱신, 진행 중 Task 하나 공유. 400/401이면 로그아웃 상태(로컬 데이터 유지). 모든 요청 헤더: `apikey: <키>`. 사용자 access token이 있을 때만 `Authorization: Bearer <access token>`을 붙이고, 없으면 `Authorization` 헤더를 **생략**한다(새 프로젝트의 `sb_publishable_…` 키는 JWT가 아니라 Bearer로 보내면 안 됨. 예전 anon 키도 이 방식으로 동작).
- `my_household()`의 `invite_expires_at`은 일반 JSON 날짜 문자열(예: `"2026-12-14T03:00:00.123+00:00"`)이다. iOS는 String으로 디코드해 표시용으로만 쓰고(필요하면 소수 초를 지원하는 ISO8601DateFormatter로 파싱), 실패해도 오류로 처리하지 않는다.
- **세션 저장**: Keychain generic password, 서비스 `com.juseok.Money-Check.auth`, JSON `{accessToken, refreshToken, expiresAt(epoch초), userID, email}`.
- **미설정**: `SupabaseConfig.isConfigured == false`면 동기화·로그인 UI는 "설정 필요" 안내만, 앱은 지금과 똑같이 로컬로 동작.

## 6. iOS 파일 구성 (루트 `MoneyCheck/`)
새 파일:
- `Models/PaymentSource.swift` — `@Model PaymentSource { id: UUID, name, colorHex, sortOrder: Int, needsSync, modifiedMs }`
- `Models/SyncSupport.swift` — `@Model PendingDeletion`, `protocol SyncTrackable { markDirty() }`, `enum SyncTable` 테이블 이름 상수
- `Models/ResolvedCategory.swift` — `struct ResolvedCategory { key, name, iconName, color, photoData, isBuiltIn }`, `static func customKey(_ id: UUID) -> String`
- `Helpers/ColorPalette.swift` — 24색 hex, `Color(hex:)`
- `Helpers/DeterministicUUID.swift` — `UUID.v5(name:namespace:)` (CryptoKit `Insecure.SHA1`)
- `Services/SupabaseConfig.swift`, `KeychainStore.swift`, `AuthService.swift`, `SupabaseREST.swift`, `SyncDTOs.swift`, `SyncService.swift`
- `Views/Main/PaymentSourceFilterBar.swift`, `Views/Detail/PaymentSourceManagementView.swift`, `Views/Detail/AccountSettingsView.swift`
- 그룹: `Models/PaymentGroup.swift`(PaymentGroup, GroupBudget, HouseholdSetting), `Views/Main/GroupTabBar.swift`, `Views/Detail/PaymentGroupManagementView.swift`. `MoneyCheckApp` 컨테이너에 새 @Model 3개(`PaymentGroup.self`, `GroupBudget.self`, `HouseholdSetting.self`) 추가.

기존 파일 수정 요지:
- `Transaction`: `paymentSourceID: UUID? = nil`, `recurringSeriesID: UUID? = nil`, 메타 2개, `public var categoryKey: String`(categoryRawValue get/set). init 끝에 `categoryKey: String? = nil, paymentSourceID: UUID? = nil, recurringSeriesID: UUID? = nil` (기존 호출부 그대로 컴파일).
- `CategoryDefinition`: `colorHex: String? = nil`, `sortOrder: Int = 0`, 메타; init 끝에 `id: UUID = UUID()`. `SavingsAccount`: 메타, init 끝에 `id: UUID = UUID()`. `MonthlyConfig`: 메타만(.unique 유지).
- `DateExtension`: `dayKeyString`(`yyyy-MM-dd`), `Date.fromDayKey(_:)`.
- `MoneyCheckApp`: 컨테이너에 `PaymentSource.self`, `PendingDeletion.self` 추가; AuthService/SyncService 생성·주입, scenePhase 연결.
- `BudgetViewModel`: `categories`, `paymentSources`, `savingsAccounts` 로드; `hiddenPaymentSourceKeys`; `hasUnassignedTransactions`; `toggleSourceVisibility(_:)`, `showAllSources()`; `resolvedCategory(forKey:)`, `availableCategories(for:)`, `paymentSource(for:)`; `enum TransactionScope { case all, filtered }`을 `transactions(for:)`, `transactions(on:)`, `dailyTotals(in:)`, `totalExpense`, `totalIncome`, `savings`, `cumulativeMonthlySum`, `yearlySum`, `budgetStatus`에 `scope: TransactionScope = .all`로 추가; 카테고리/결제수단/저축 CRUD(dirty·묘비·`onLocalChange?()`); 반복은 §4; 백업 필드 §4.

## 7. 위험 대응 (컴파일러 없이 쓰는 Swift)
1. SwiftData 마이그레이션 실패 = 실행 즉시 크래시. 새 속성은 옵셔널 또는 선언부 리터럴 기본값. 이름 변경·`.unique` 변경 금지. 새 @Model은 컨테이너 목록에 추가.
2. `isDeleted`, `id`(PersistentModel), `modelContext` 등 기본 멤버와 이름 충돌 금지. 새 속성 이름은 이 문서에 적힌 것만.
3. PostgREST 일괄 upsert는 모든 객체 키가 같아야 함 → DTO에 `encode(to:)` 직접 구현, nil은 `encodeNil`.
4. JSON 날짜: ms 정수와 `yyyy-MM-dd`만 사용. `convertFromSnakeCase` 대신 명시적 `CodingKeys`. numeric은 Double로 디코드.
5. `SWIFT_UPCOMING_FEATURE_MEMBER_IMPORT_VISIBILITY = YES`: 파일마다 쓰는 프레임워크를 직접 import (Foundation, SwiftUI, SwiftData, Observation, AuthenticationServices, CryptoKit, Security, UIKit).
6. `SWIFT_DEFAULT_ACTOR_ISOLATION = MainActor`: 서비스는 MainActor, `Task.detached`·`actor` 금지. ASWebAuthenticationSession 완료 핸들러에서는 continuation resume만. 세션 객체는 강한 참조 보관. presentation context provider는 별도 `NSObject` 클래스.
7. 기존 함수·init 시그니처는 기본값 인자만 추가. 바꾼 경우 모든 호출부 grep 대조.

## 8. AI 동의·계정 삭제 서버 계약 (`0004_account_consent.sql`, 2026-12-08)

0003까지 실행한 DB에 추가로 실행한다. 0004는 `ai_usage_reserve`(0003)와 `leave_household`·`join_household`(0001)를 같은 시그니처로 다시 정의하므로, 0001이나 0003을 다시 실행했다면 0004도 다시 실행한다.

**표** `user_consents(user_id uuid references auth.users on delete cascade, kind text check in ('ai_ocr'), version int, granted_at timestamptz, revoked_at timestamptz null, source text null, updated_at timestamptz)`, PK `(user_id, kind)`. RLS: 본인 행 select만. 쓰기는 RPC로만. Realtime 발행 없음.

**RPC**
| 함수 | 권한 | 동작 |
|---|---|---|
| `my_ai_consent() returns json` | authenticated | `{granted: bool, version: int\|null, granted_at: string\|null}`. granted = 행이 있고 `revoked_at`이 null. 철회 상태면 version·granted_at도 null. `granted_at`은 UTC ISO 8601(`'2026-12-08T03:00:00.000Z'`). |
| `set_ai_consent(p_granted boolean, p_version int, p_source text default null) returns json` | authenticated | 동의: version·granted_at 갱신, revoked_at = null. 철회: 행은 남기고 revoked_at = now(). 반환은 `my_ai_consent()` 형태. 예외: `not_authenticated`, `invalid_version`(1 미만), `invalid_source`(20자 초과). source는 웹 `'web'`, iOS `'ios'`. |
| `mc_delete_account_data(p_user_id, p_owner_deletes_household default false, p_delete_created_rows default false) returns jsonb` | service_role만 | 탈퇴 데이터 정리(멱등). `{household_id, household_deleted, members_remaining, owner_transferred_to, rows_deleted}`. |
| `mc_delete_household_if_empty(uuid)`, `mc_promote_owner_if_none(uuid)` | service_role만 | 내부용(빈 가계부 삭제 / 소유자가 없으면 승계). |

- **동의 버전**: 웹 `AI_CONSENT_VERSION`(`web/src/legal/consentText.ts`)과 iOS `AppConfig.aiConsentVersion`은 같은 값(현재 1). 동의 문구 뜻이 바뀌면 둘 다 올린다. 예전 동의를 더는 인정하지 않으려면 서버 `consentMinVersion`(`web/api/_lib/aiConfig.ts`, 기본 1)도 올린다.
- **가계부 떠나기**(`leave_household`, 다른 가계부로 옮기는 `join_household`, 탈퇴 공통): 떠난 가계부에 멤버가 없으면 가계부와 데이터 8개 표를 삭제(cascade). 멤버가 남고 떠난 사람이 owner였으면 가장 먼저 들어온 멤버(`joined_at`, 같으면 `user_id` 순)가 owner. 반환 형태는 0001과 같다.
- **탈퇴 정책**(`web/api/_lib/accountConfig.ts`): `OWNER_DELETES_HOUSEHOLD = false`, `DELETE_CREATED_ROWS = false` → 탈퇴한 사람만 빠지고 남은 가족의 가계부·내역은 그대로. `ai_usage`는 지우지 않고 `user_id`·`household_id`가 null이 된다(FK `on delete set null`).

**`POST /api/ocr` 동의 확인**: 서버 환경 변수 `AI_CONSENT_REQUIRED`(기본 켬, `off`면 끔)가 켜져 있으면 `ai_usage_reserve`에 `requireConsent: true`, `consentMinVersion`을 넘긴다. 유효한 동의가 없으면 Claude를 부르지 않고 **403** `{error: "AI 인식 동의가 필요해요.", code: "consent_required"}`. 클라이언트는 기기 안 인식으로 넘어가고 동의 상태를 고친다(웹은 미동의로 표시, iOS는 `my_ai_consent`를 다시 읽음). 다음 AI 인식 때 다시 묻는다.

**`POST /api/account-delete`** (헤더 `Authorization: Bearer <Supabase access token>`)
- 본문: `{confirm: "계정 삭제", apple: null | {client: "ios", authorizationCode} | {client: "web", refreshToken}}`. confirm은 앞뒤 공백을 무시하고 비교. apple은 Apple로 로그인한 계정일 때만 사용(웹은 Apple 재인증 후 `provider_refresh_token`, iOS는 Apple 확인 단계의 authorization code).
- 순서: 토큰 확인 → 확인 문구 → 사용자당 10분에 5회 → Apple 토큰 해지(실패해도 진행) → `mc_delete_account_data` → `auth.admin.deleteUser`.
- 성공 **200** `{ok: true, householdDeleted: bool, appleRevoke: "revoked" | "failed" | "skipped" | "not_applicable"}`. `skipped`는 서버에 `APPLE_*` 값이 없을 때, `revoked`가 아니면서 Apple 계정이면 클라이언트가 "Apple ID 설정에서 직접 연결 해제" 안내.
- 오류(본문 `{error: 한국어 문구, code}`):

| 상태 | code | 뜻 |
|---|---|---|
| 405 | `method_not_allowed` | POST 아님 |
| 401 | `unauthorized` | 토큰 없음·만료 |
| 400 | `bad_request` | 본문 JSON·apple 형식 오류 |
| 400 | `confirm_mismatch` | 확인 문구 다름 |
| 429 | `rate_limited` | 10분에 5회 초과 |
| 503 | `auth_unavailable` | 로그인 확인 서버 오류 |
| 503 | `delete_unavailable` | 서버에 `SUPABASE_SECRET_KEY` 없음 |
| 500 | `delete_failed` | 삭제 중 오류. `retryable: true`(데이터 정리가 멱등이라 다시 시도해도 안전) |

- 성공 후 클라이언트는 로그아웃하고, 가계부에 연결된 기기의 로컬 데이터(아이폰은 사진 포함)를 지운다. 연결된 적 없는 아이폰의 로컬 내역은 유일한 사본이라 남긴다.

## 9. 만 14세 미만 법정대리인 동의 계약 (`0005_child_consent.sql`, 2026-12-08)

0004까지 실행한 DB에 추가로 실행한다. 0005는 `ai_usage_reserve`·`set_ai_consent`(0004), `create_household`·`create_invite_code`(0001), `join_household`·`leave_household`(0004)를 같은 시그니처로 다시 정의하므로, 0001·0003·0004 중 하나라도 다시 실행했다면 0005도 다시 실행한다. 설계와 화면 문구는 `docs/CHILD_CONSENT_PLAN.md`.

**표** (모두 RLS 본인 select만, 쓰기는 RPC(security definer)·service_role만, Realtime 발행 없음)
- `user_age_checks(user_id pk → auth.users on delete cascade, is_14_plus bool, confirmed_at, source, updated_at)`. select: `user_id = auth.uid()`.
- `child_links(id, household_id, guardian_id, child_user_id unique null → auth.users on delete set null, status, ended_reason, child_birth_ym 'YYYY-MM', consent_version, guardian_declared, consented_at, source, confirm_token_hash unique, confirm_expires_at, confirmed_at, invite_code unique, invite_expires_at, claimed_at, ai_consent_version, ai_consent_at, ai_revoked_at, ended_at, created_at, updated_at)`. select: `guardian_id = auth.uid() or child_user_id = auth.uid()`.
  - status: `email_pending`(메일 확인 대기) → `confirmed`(초대 코드 발급) → `active`(자녀 가입) → `ended`(ended_reason `withdrawn` 철회 | `cancelled` 취소 | `graduated` 만 14세 도달).
  - "열린 자녀" = status in (`email_pending`, `confirmed`) 또는 (`active` and `child_user_id` not null). 보호자당 5명까지.
- `notification_log(id, kind in ('guardian_consent_confirm','guardian_consent_done','guardian_consent_withdrawn'), user_id → auth.users on delete cascade, link_id → child_links on delete set null, to_masked, provider in ('resend','none'), status in ('pending','sent','failed'), error_code, template_version, created_at)`. 가린 주소만 저장, 본문·전체 주소 없음. select: `user_id = auth.uid()`.

**authenticated RPC** (시각은 UTC ISO 8601 문자열)
| 함수 | 반환 | 예외 |
|---|---|---|
| `my_age_status() returns json` | `{status: 'unknown'\|'adult'\|'child', confirmed_at: string\|null, can_self_confirm: bool, child: null\|{ai_consent: bool}}`. can_self_confirm: unknown → true, adult → false, child → 생년월 기준 만 14세가 된 달의 다음 달 1일(KST)부터 true. child.ai_consent: active link에 보호자의 AI 동의가 있고 철회되지 않음 | — |
| `confirm_age_14_plus(p_source text default null) returns json` | `my_age_status()` 모양. 행 없음 → 14세 이상으로 기록, 이미 adult → 그대로, child → 위 날짜부터만 허용(link는 `ended`/`graduated`, 행은 true) | `not_authenticated`, `invalid_source`(20자 초과), `child_not_allowed`(날짜 전) |
| `my_children() returns json` | `[{link_id, status, child_birth_ym, child_name, child_email, ai_consent, invite_code, invite_expires_at, confirm_expires_at, notification_status, consented_at, confirmed_at, claimed_at, entry_count}]`(만든 순). invite_code·invite_expires_at은 confirmed(미사용)일 때만, confirm_expires_at은 email_pending일 때만. notification_status = 이 link의 최근 `guardian_consent_confirm` 기록 status, 없으면 null. entry_count = 자녀가 `created_by`인 미삭제 내역 수 | 로그인 안 함 → `[]` |
| `set_child_ai_consent(p_link_id uuid, p_granted boolean, p_version int) returns json` | `my_children()` 모양. 동의: ai_consent_version = p_version, ai_revoked_at = null. 철회: ai_revoked_at = now(). 웹은 p_version에 `AI_CONSENT_VERSION`을 넘김 | `not_found`(보호자 본인의 ended 아닌 link가 아님), `invalid_granted`, `invalid_version` |
| `reissue_child_invite(p_link_id uuid) returns json` | `my_children()` 모양. 새 코드, 7일 | `not_found`, `invalid_status`(confirmed·미사용이 아님) |

- **my_children의 `status: 'ended'` = 자녀 계정 삭제 대기.** ended link는 원래 빠지지만, 철회·취소(graduated 아님)인데 `child_user_id`가 남아 있고 그 계정이 14세 이상 확인이 아니면 `ended`로 보인다(자녀 계정 삭제가 끝나지 않음). 웹은 "삭제 마무리 필요"로 표시하고 `/api/child-consent {action:'end'}`를 다시 불러 마무리한다. active인데 `child_user_id`가 null(자녀가 직접 계정을 지움)이면 목록에서 뺀다.

**service_role 전용** (`mc_*`, anon·authenticated 실행 불가)
- `mc_child_consent_request(p_guardian_id, p_birth_ym, p_ai_consent, p_consent_version, p_token_hash, p_source)` → `{link_id}`. 예외 `age_check_required`, `not_member`, `invalid_birth_ym`, `not_under_14`, `too_many_children`.
- `mc_child_consent_retoken(p_guardian_id, p_link_id, p_token_hash)` → `{link_id}`. email_pending인 본인 link만, 아니면 `not_found`. 토큰 만료를 7일로 다시 잡는다.
- `mc_child_consent_confirm(p_token_hash)` → `{ok:true, link_id, guardian_id, already:bool}` | `{ok:false, code:'invalid_token'|'expired_token'}`. 처음 확정하면 confirmed + 초대 코드 발급. **토큰 해시는 확정 뒤에도 남겨** 같은 링크를 다시 누르면 `already:true`(코드는 다시 만들지 않음). 해시는 `mc_child_end`에서 지우고, ended link의 토큰은 `invalid_token`.
- `mc_child_invite_check(p_code)` → `{valid:bool}`(confirmed·미사용·만료 전).
- `mc_child_claim(p_user_id, p_code, p_email, p_display_name)` → `{ok:true, household_id, link_id}` | `{ok:false, code:'invalid_code'|'expired_code'|'already_adult'}`. 연령 행(false)·구성원 추가·link active를 한 트랜잭션으로. 다른 가계부에 있던 사용자는 옮기고(떠난 가계부가 비면 삭제, 남으면 owner 승계), 자녀 본인의 `user_consents`는 지운다. 같은 사용자·같은 코드로 다시 부르면 ok.
- `mc_child_end(p_guardian_id, p_link_id, p_reason 'withdrawn'|'cancelled')` → `{child_user_id: uuid|null}`. ended로 바꾸고 active였으면 자녀의 구성원 행을 지운다(내역은 남음). 14세 이상 확인 계정·graduated의 id는 돌려주지 않는다. 이미 ended면 상태는 두고 같은 규칙으로 id를 돌려준다(삭제 재시도).
- `mc_guardian_open_children(p_user_id)` → int. `mc_notification_log(p_kind, p_user_id, p_link_id, p_to_masked, p_provider, p_status, p_error_code, p_template_version)` → id.
- 내부 도우미 `mc_is_child`, `mc_is_adult`, `mc_iso_utc`, `mc_child_graduation_day`, `mc_child_new_invite_code`, `mc_child_normalize_code`, `mc_child_issue_invite`.

**재정의 함수의 추가 확인**
- `set_ai_consent`: 자녀면 `child_not_allowed`(자녀의 AI 동의는 `set_child_ai_consent`).
- `create_household`: 14세 이상 확인이 없으면 `age_check_required`. `create_invite_code`: 자녀면 `child_not_allowed`.
- `join_household`: 자녀면 `child_not_allowed`, 14세 이상 확인이 없으면 `age_check_required`, 다른 가계부로 옮기는데 열린 자녀가 있으면 `guardian_has_children`.
- `leave_household`: 자녀면 `child_not_allowed`(계정 삭제는 가능), 열린 자녀가 있으면 `guardian_has_children`.
- `ai_usage_reserve`: `p_limits.requireAgeCheck`가 true면 동의·한도 확인보다 먼저(행을 넣지 않고 `{ok:false, code, limit:null, used:null}`): 연령 행 없음 → `age_check_required`, 자녀인데 active link 없음 → `child_inactive`, 자녀는 `user_consents` 대신 link의 AI 동의(`ai_consent_version >= consentMinVersion`, 미철회)를 보고 없으면 `guardian_ai_consent_required`. 성인과 requireAgeCheck 없음·false는 0004와 같다.

**`POST /api/ocr`**: 환경 변수 `AGE_CHECK_REQUIRED`(기본 켬, `off`면 끔, `aiConfig.ageCheckRequired`)를 `requireAgeCheck`로 넘긴다. 위 세 코드는 **403** `{error, code}`: `age_check_required` "만 14세 이상인지 먼저 확인해 주세요." / `child_inactive` "보호자 동의가 끝나야 쓸 수 있어요." / `guardian_ai_consent_required` "AI 영수증 인식은 보호자가 허락해야 쓸 수 있어요." 클라이언트는 기기 안 인식으로 넘어간다.

**`POST /api/account-delete` 추가**: `mc_guardian_open_children > 0`이면 **409** `guardian_has_children`(함수가 없으면 확인을 건너뜀).

**자녀 동의 엔드포인트** (`web/api/child-*.ts`, 로직·테스트 `web/api/_lib/childConsent.ts`)

공통: 오류 본문 `{error: 한국어 문구, code}`. 405 `method_not_allowed`, 401 `unauthorized`, 400 `bad_request`, 429 `rate_limited`(10분 10회, 인증 없는 곳은 IP, 나머지는 사용자 기준, 인스턴스 메모리), 503 `auth_unavailable`. `SUPABASE_SECRET_KEY`가 없거나 RPC가 없으면 엔드포인트별 503, 그 밖의 오류는 500 + `retryable: true`.

| 엔드포인트 (maxDuration) | 요청 | 응답 |
|---|---|---|
| `POST /api/child-invite-check` (10, 인증 없음) | `{code}` | 200 `{valid: bool}`(형식이 틀려도 200 false) / 503 `check_unavailable` |
| `POST /api/child-claim` (30, Bearer) | `{code: string\|null, deleteIfInvalid?: bool, confirmDelete?: bool}`(둘 다 기본 false) | 200 `{ok:true, householdId}` / 409 `already_adult` / 400 `invalid_code`(만료면 `expired:true` 추가) / 409 `delete_confirm_required` / 403 `child_invite_required` + `accountDeleted:true` / 503 `claim_unavailable` / 500 `claim_failed` |
| `POST /api/child-consent` (30, Bearer) | `{action:'request', birthYm, isGuardian:true, aiConsent, consentVersion, source}` \| `{action:'resend', linkId}` \| `{action:'end', linkId, confirm:'자녀 계정 삭제'}` | request·resend 200 `{ok:true, linkId, notification:'sent'\|'pending'\|'failed'}` / end 200 `{ok:true, childDeleted: bool}` / 400 `bad_request`(생년월 형식·미래 포함)·`guardian_check_required`·`not_under_14`·`confirm_mismatch` / 403 `age_check_required`·`not_member` / 404 `not_found` / 409 `too_many_children` / 503 `consent_unavailable` / 500 `consent_failed` |
| `POST /api/child-consent-confirm` (30, 인증 없음) | `{token}` | 200 `{ok:true, already: bool}` / 400 `invalid_token` / 410 `expired_token` / 503 `confirm_unavailable` / 500 `confirm_failed` |

- **child-claim 순서**: 유효한 코드 → `mc_child_claim` → 200. 코드가 없거나 틀리거나 만료: `deleteIfInvalid` false → 400 `invalid_code`(계정 그대로). true → 연령 행 true면 409 `already_adult`(**14세 이상 확인 계정은 절대 삭제 안 함**), false(이미 자녀)면 400 `invalid_code`, 행 없음 + 가계부 구성원 + `confirmDelete` 아님 → **409 `delete_confirm_required`**(기존 구성원은 `confirmDelete:true` 없이 지우지 않음), 그 밖에는 `mc_delete_account_data` → `auth.admin.deleteUser` → 403 `child_invite_required` + `accountDeleted:true`. 클라이언트는 로그인 직후 자동 처리에서 `confirmDelete`를 보내지 않고, 연령 확인 화면의 "코드가 없어요"를 두 번 확인한 뒤에만 `confirmDelete:true`를 보낸다.
- **child-consent end 순서**: `mc_child_end` → `child_user_id`가 있고 14세 이상 확인이 아니면 계정 삭제(`childDeleted:true`) → `guardian_consent_withdrawn` 메일(실패해도 진행). 삭제가 실패하면 500이고, 다시 부르면 마무리된다.
- **child-consent-confirm**: 처음 확정(`already:false`)일 때만 `guardian_consent_done` 메일(실패해도 진행). 다시 누르면 `already:true`.
- **토큰과 코드**: 확인 토큰은 32바이트 base64url, DB에는 sha256 hex(64자)만. 링크 `{APP_BASE_URL}/guardian-confirm?token=…`(기본 `https://mnck.vercel.app`), 7일. 초대 코드는 10자(0·O·1·I를 뺀 대문자+숫자 32자), 7일, 1회용. 입력은 공백·하이픈을 빼고 대문자로 맞춘다.
- **메일**(`web/api/_lib/notifier.ts`): `RESEND_API_KEY`와 `NOTIFY_FROM_EMAIL`이 모두 있으면 Resend(`https://api.resend.com/emails`), 없으면 보내지 않고 `pending`/`none`. 시도마다 `mc_notification_log` 한 행(`error_code`는 `http_403`, `timeout`, `network` 같은 짧은 코드만).
- **동의 버전**: `GUARDIAN_CONSENT_VERSION = 1`(`web/src/legal/guardianConsentText.ts`). 뜻이 바뀌면 올린다.

**클라이언트 저장 키와 로그인 뒤 순서**
- 웹 localStorage `mc.ageGate` = `{answer: 'adult'|'child', code: string|null, at: ms}`. 로그인 화면에서 저장, 로그인 처리 뒤 삭제, **30분**(`AGE_GATE_TTL_MS`)이 지나면 무시. `mc.ageStatus` = `{userId, status, aiConsent}`(빠른 시작용 캐시), `mc.childIntroSeen.<userId>`(자녀 첫 안내).
- iOS UserDefaults `mc.ageGate.answer`('adult'|'child'), `mc.ageGate.code`, `mc.ageGate.at`(1970 기준 초, Double), **30분**(`ageGateAnswerMaxAgeSeconds`). `mc.childIntroShown`(Bool).
- 로그인 뒤(가계부 로드 전): `my_age_status` → adult/child면 끝 / unknown + 저장 adult → `confirm_age_14_plus` / unknown + 저장 child + 가계부 없음 → `child-claim {code, deleteIfInvalid:true}` / unknown + 저장 child + 이미 가계부 있음(또는 확인 실패) → 자동으로 옮기지 않고 코드를 채운 연령 확인 화면 / unknown + 저장 없음(기존 사용자)·30분 지남 → 연령 확인 화면 / RPC 실패 → 이번 실행은 통과.
- 로그인 화면은 만 14세 미만 + 코드면 로그인 전에 `child-invite-check`로 코드를 확인한다(틀리면 계정을 만들지 않음).
- iOS 보호자 메뉴는 웹 `/?open=children`(설정 → 자녀 계정)으로 연결한다(`AppConfig.childrenSettingsURL`).

## 10. 구독 요금제 계약 (`0006_subscriptions.sql`, 2026-12-08)

0005까지 실행한 DB에 추가로 실행한다(0005의 `mc_iso_utc`, 0001의 `is_household_member`를 씀). 0006은 기존 함수를 하나도 다시 정의하지 않는다(`ai_usage_reserve` 최신 정의는 0005 그대로). 설계는 `docs/SUBSCRIPTION_PLAN.md`, 결제 행정·켜는 순서는 `docs/payments-setup.md`. **실결제는 연결되지 않았다.**

**플래그** (모두 꺼짐이 기본, 꺼짐 = 오늘과 같은 코드 경로)
- 서버 `PAYMENTS_ENABLED`: `'1'` 또는 `'true'`일 때만 켜짐. 꺼짐이면 서버는 구독 RPC를 부르지 않으므로 0006 미적용 DB에서도 그대로 동작한다.
- 웹 `VITE_PAYMENTS_ENABLED=1`(빌드 시점). iOS `AppConfig.paymentsEnabled = false`(코드 상수).

**표** (세 표 모두 Realtime 발행·`pull_changes` 제외)
| 표 | 열 | 권한 |
|---|---|---|
| `household_subscriptions` | `household_id` pk → households on delete cascade, `plan` ('plus'만), `status` ('active','grace','past_due','canceled','expired'), `source` ('web_toss','ios_appstore','manual'), `billing_period` ('monthly','yearly'), `current_period_start`, `current_period_end`(> start), `cancel_at_period_end`, `purchaser_user_id` → auth.users on delete set null, `created_at`, `updated_at` | RLS select `is_household_member(household_id)`만. authenticated는 SELECT 권한만, 쓰기는 service_role |
| `subscription_provider_refs` | `household_id` pk cascade, `provider`, `customer_key`, `billing_key`(**실사용 전 암호화 TODO**, 지금은 쓰지 않음), `original_transaction_id`(App Store, 색인), `updated_at` | 정책·권한 없음, service_role만 |
| `payment_events` | `id`, `provider`, `provider_event_id`, unique(`provider`, `provider_event_id`), `event_type`, `household_id`·`user_id`(on delete set null), `amount_krw`, `status` ('received','applied','ignored','failed'), `error_code`, `payload` jsonb(비밀값·카드 정보 금지), `created_at`, `processed_at` | 정책·권한 없음, service_role만 |

- **이용 가능(entitled)** = `status in ('active','grace') and current_period_end > now()`. `past_due`는 무료. 저장된 status가 active/grace인데 기간이 끝났으면 RPC는 status를 `'expired'`로 돌려준다.
- 가계부가 지워지면 구독 행·결제사 연결은 지워지고, 결제 이벤트는 `household_id`·`user_id`만 null이 되어 남는다.

**RPC** (시각은 UTC ISO 8601 문자열)
| 함수 | 권한 | 반환·예외 |
|---|---|---|
| `my_subscription() returns json` | authenticated | `{plan:'free'\|'plus', status:'none'\|'active'\|'grace'\|'past_due'\|'canceled'\|'expired', entitled, billing_period:'monthly'\|'yearly'\|null, period_end:string\|null, cancel_at_period_end, source:'web_toss'\|'ios_appstore'\|'manual'\|null, is_purchaser}`. plan은 entitled일 때만 'plus'. 로그인 안 함·가계부 없음·행 없음 → `free`/`none` |
| `mc_subscription_for_user(p_user_id uuid) returns jsonb` | service_role | `{household_id: uuid\|null, plan, entitled, status, period_end}`(status 규칙은 위와 같음). 예외 `invalid_user` |
| `mc_subscription_apply(p_household_id, p_status, p_source, p_billing_period, p_period_start, p_period_end, p_cancel_at_period_end, p_purchaser_user_id) returns jsonb` | service_role | 행 upsert(plan 항상 'plus'), 바뀐 행 반환. `p_cancel_at_period_end` null → false, 없는 구매자 id → null, 기존 행이 있고 구매자 null → 기존 구매자 유지. 예외 `household_not_found`, `invalid_status`, `invalid_source`, `invalid_billing_period`, `invalid_period` |
| `mc_payment_event_record(p_provider, p_event_id, p_event_type, p_household_id, p_user_id, p_amount_krw, p_payload) returns jsonb` | service_role | `{id, duplicate}`(멱등). 같은 (provider, event_id)가 이미 있으면 새 행을 넣지 않는다: 기존 status가 `applied`·`ignored`면 기존 id + `duplicate:true`, `received`·`failed`면 결제사 재전송을 다시 처리하도록 기존 id + `duplicate:false`(status `received`, `processed_at`·`error_code` null로 되돌림, 나머지 열은 첫 기록 유지). 없는 가계부·사용자 id는 null로 저장. 예외 `invalid_event` |
| `mc_payment_event_finish(p_id, p_status 'applied'\|'ignored'\|'failed', p_error_code) returns void` | service_role | `error_code`는 100자까지. 예외 `invalid_status`, `event_not_found` |

**서버 AI 한도 병합** (`POST /api/ocr`)
- 꺼짐: `HandlerDeps.getPlan` 미주입. `ai_usage_reserve`에 넘기는 limits와 429 본문이 지금과 같다.
- 켜짐: `getPlan(userId)` → `mc_subscription_for_user`, `effectiveLimits = {...AI_LIMITS 기준값, ...planLimits[plan]}`. 기본 free `{householdMonthlyImages:30, userMonthlyImages:30}`, plus `{householdMonthlyImages:200, userMonthlyImages:200}`. 일일·시도·전역 비용 한도는 `AI_LIMITS` 그대로. `PLAN_AI_LIMITS`(`{"free":{…},"plus":{…}}`, 키는 `AI_LIMITS`와 같음)로 덮어쓴다. free에 `userMonthlyImages`를 두는 이유: 가계부 없는 사용자는 가계부 한도를 건너뛴다.
- 구독 조회 실패 → **503** `usage_unavailable`. 켜짐 + free + code `household_monthly`\|`user_monthly`인 429 본문에만 `plan:"free", upgrade:true`를 더한다(클라이언트는 `UPGRADE_NOTICE`와 "요금제 보기").

**결제사 인터페이스**: `web/api/_lib/payments/types.ts`(`PaymentProvider`: `createCheckout`, `verifyReceipt`, `handleWebhook`, `cancel`; `PaymentError` code `not_implemented`\|`invalid_signature`\|`invalid_receipt`\|`provider_error`). `toss.ts`(빌링 키), `appstore.ts`(StoreKit 2 JWS, Notifications v2)는 모든 메서드가 `not_implemented`. `mock.ts`는 테스트에서만 주입하고 엔트리·registry는 만들지 않는다. `PaymentEvent.raw`(→ `payload`)에서 비밀값을 빼는 것은 결제사 구현 책임.

**엔드포인트** (오류 본문 `{error: 한국어 문구, code}`)
- `POST /api/billing`(Bearer): `{action:'checkout', period:'monthly'|'yearly'}` / `{action:'confirm', provider, receipt}` / `{action:'cancel'}`.
- `POST /api/billing-webhook?provider=toss|appstore`(인증 없음, **서명 검증 필수**).
- 꺼짐: 토큰·본문을 읽기 전에 **404** `{error:"지원하지 않는 기능이에요.", code:"payments_disabled"}`.
- 켜짐: 405 `method_not_allowed` / 401 `unauthorized` / 400 `bad_request` / 403 `not_member`·`child_not_allowed`·`age_check_required` / 409 `already_subscribed` / 429 `rate_limited` / 501 `not_implemented` / 503 `billing_unavailable`. 웹훅은 400 `invalid_signature`, 성공 200 `{ok:true, applied, duplicates}`.
- 반영 순서: `mc_payment_event_record` → `duplicate`(이미 applied·ignored)면 건너뜀 → `mc_subscription_apply` → `mc_payment_event_finish`. received·failed로 남은 이벤트는 재전송 때 다시 반영한다(`mc_subscription_apply`는 같은 값 upsert).
- 구독·해지(checkout·confirm·cancel)는 나이 확인에서 만 14세 이상으로 확인된 구성원(`user_age_checks.is_14_plus = true`)만. 나이 확인 행 없음 → 403 `age_check_required`("만 14세 이상인지 먼저 확인해 주세요."), `is_14_plus = false` → 403 `child_not_allowed`. 데모·자녀·가계부 없음은 버튼을 숨긴다.

**클라이언트**
- 웹(`web/src/billing/plans.ts`, `web/src/data/payments.ts`): 플래그 켜짐일 때만 `my_subscription`을 부르고 **설정 → 요금제**(설정 딥링크 `'plan'`)를 보인다. 꺼짐이면 아무것도 보이지 않고 `'plan'` 딥링크는 설정 허브로 간다. 화면 문구는 `plans.ts`가 기준(`docs/SUBSCRIPTION_PLAN.md` §1-6).
- iOS: `AppConfig.paymentsEnabled`가 true일 때만 `SyncService`가 `my_subscription`을 부르고 **설정 → 계정 및 가족 공유**에 "요금제" Section으로 상태만 보인다. 꺼짐이면 네트워크·화면 변화 없음. **앱에 웹 결제 링크·버튼을 넣지 않는다**(가이드라인 3.1.1).
- 상태 문구: 이용 불가 → "무료 이용 중", entitled + 해지 예약 → "해지 예약됨 · YYYY.MM.DD까지 이용", entitled + grace → "결제 확인 중", entitled → "플러스 이용 중 · YYYY.MM.DD까지"(날짜는 KST 기준).

## 11. 나이 확인 7일 정지 계약 (`0007_age_suspension.sql`, 2026-12-09)

0006까지 실행한 DB에 추가로 실행한다(0005의 `user_age_checks`·`mc_iso_utc`, 0004의 `mc_delete_account_data`, 0002의 데이터 표를 씀). 설계는 `docs/AGE_SUSPENSION_PLAN.md`. 기존 계정이 나이 확인에서 '만 14세 미만'을 고르고 유효한 보호자 초대 코드가 없으면 바로 지우지 않고 **7일 정지**한다. 신규 가입자(가계부 소속·기록 없음)는 지금처럼 바로 지운다.

- 0005 함수는 다시 정의하지 않는다. **0007이 다시 정의하는 함수는 `is_household_member` 하나**이므로 0001을 다시 실행하면 0007도 다시 실행한다.
- 정지는 새 표에 둔다. `user_age_checks`에 행을 넣지 않으므로 옛 클라이언트는 `my_age_status = unknown`을 보고 나이 질문을 다시 띄운다(자녀로 보고 가계부를 불러오지 않음).

**표** `user_age_suspensions(user_id uuid pk → auth.users on delete cascade, suspended_at timestamptz not null, delete_after timestamptz not null, source text, created_at timestamptz default now())`. RLS 켬, 정책 없음, 직접 권한은 service_role만, Realtime 발행 제외.

**정의**
- **유효한 정지** = 정지 행 있음 AND (연령 행 없음 OR 연령 행이 `is_14_plus = false`이고 `source = 'suspend_expired'`).
  - 따라서 복구는 기존 함수로 된다: `confirm_age_14_plus`(연령 행이 없으면 true로 기록) 또는 자녀 코드 입력(`mc_child_claim`이 false 행을 넣음). 실제 자녀(false 행 + link)는 지금처럼 `child_not_allowed`.
- **기존 계정** = `household_members` 행 있음 OR `households.created_by = uid` OR 데이터 표 8개(0001의 transactions·categories·payment_sources·monthly_configs·savings_accounts + 0002의 3개) 중 `created_by = uid` 행 있음.

**RPC**
| 함수 | 권한 | 반환 |
|---|---|---|
| `mc_is_suspended(p_user_id uuid) returns boolean` | service_role(내부 호출용, security definer) | 유효한 정지 여부 |
| `is_household_member(hid uuid)` 재정의 | 0001과 같게(authenticated) | 0001 본문 + `and not mc_is_suspended(auth.uid())` → 정지 중에는 가계부 데이터 RLS가 모두 막힘 |
| `my_age_suspension() returns json` | authenticated | `{suspended, suspended_at, delete_after, days_left, expired}`. `days_left = greatest(0, ceil(남은 초/86400))`, 시각은 `mc_iso_utc` |
| `mc_age_suspend(p_user_id uuid, p_confirm boolean, p_source text default null, p_now timestamptz default now()) returns jsonb` | service_role | `{result, already, suspended_at, delete_after, days_left}` |
| `mc_suspended_due(p_now timestamptz default now(), p_limit int default 20) returns jsonb` | service_role | `{user_ids:[…]}` |
| `mc_suspended_purge(p_user_id uuid, p_owner_deletes_household boolean, p_delete_created_rows boolean, p_now timestamptz default now()) returns jsonb` | service_role | `{purged, reason}` |

- `mc_age_suspend`의 `result`(위에서부터 처음 맞는 것, 사용자 단위 `pg_advisory_xact_lock`): ① 연령 행 true → `already_adult` ② 연령 행 false(`suspend_expired` 아님) → `child` ③ 유효한 정지 있음 → 기한이 지났으면 `expired`, 아니면 `suspended` + `already:true`(기한을 늘리지 않음) ④ 기존 계정 아님 → `not_existing` ⑤ `p_confirm` 아님 → `confirm_required`(변경 없음) ⑥ 행 추가(`delete_after = p_now + 7일`) → `suspended`.
- `mc_suspended_due`: 연령 행이 생긴 무효 정지 행을 먼저 지우고, 기한이 지난 유효한 정지의 사용자 id를 돌려준다.
- `mc_suspended_purge`: ① 정지 행 `for update`(없으면 `not_suspended`, 기한 전이면 `not_due`) ② 연령 행 `(false, source 'suspend_expired')`를 `on conflict do nothing`으로 넣음 ③ 연령 행이 true면 `adult`, 다른 false면 `child`로 끝내고 정지 행 삭제 ④ `mc_delete_account_data` 실행 → `purged:true`. 같은 때의 14세 이상 확인과는 PK로 승부한다(성인으로 확인된 계정은 지우지 않음). 정지 행은 남겨 두어 `deleteUser`가 실패하면 다음 실행에서 다시 시도한다.

**서버**
- `POST /api/child-claim`(요청 형식은 §9 그대로). 유효한 코드가 없고 `deleteIfInvalid`가 true면 `mc_age_suspend(p_confirm = confirmDelete)`:

| result | 응답 |
|---|---|
| `already_adult` | 409 `already_adult` |
| `child` | 400 `invalid_code` |
| `confirm_required` | 409 `delete_confirm_required` |
| `suspended` | 409 `age_suspended` `{error, code, suspended:true, deleteAfter, daysLeft}`. 문구 "나이 확인이 필요해서 가계부를 7일 동안 멈췄어요. 그 안에 나이를 다시 고르거나 보호자 초대 코드를 넣어 주세요." |
| `expired` | `mc_suspended_purge` → `deleteUser` → 403 `child_invite_required` + `accountDeleted:true` + `reason:'suspend_expired'` |
| `not_existing` | 지금처럼 삭제 → 403 `child_invite_required` + `accountDeleted:true` |
| 함수 없음(PGRST202, 0007 미적용) | 503 `claim_unavailable`, **삭제하지 않음** |

  - 기존/신규 판정과 정지는 서버만 한다. authenticated용 정지 RPC는 없다. 옛 클라이언트가 보내는 `confirmDelete:true`도 기존 계정이면 자동으로 정지가 된다.
- `GET /api/cron/purge-suspended`(`web/api/cron/purge-suspended.ts`, 로직 `web/api/_lib/suspendPurge.ts`): `CRON_SECRET`이 없거나 16자 미만 → 503 `cron_unconfigured` / `Authorization: Bearer <CRON_SECRET>` 불일치(timing-safe 비교) → 401 / 0007 없음 → 503 `purge_unavailable` / 정상 → 200 `{ok:true, due, purged, skipped, failed}`(사용자 id는 본문·로그에 넣지 않음). 한 번에 20명, 45초가 지나면 새 사용자를 시작하지 않는다. 사용자마다 `mc_suspended_purge` → `purged`면 `auth.admin.deleteUser`.
- `web/vercel.json`: functions `"api/cron/purge-suspended.ts": {"maxDuration": 60}`, `"crons": [{"path": "/api/cron/purge-suspended", "schedule": "0 18 * * *"}]`(UTC 18시 = KST 03시). 새 서버 환경 변수 `CRON_SECRET`(Production).

**클라이언트**
- 새 저장 키 없음, 정지 상태는 캐시하지 않는다.
- 웹 `web/src/data/ageGate.ts`: phase `'suspended'`, 상태 `suspension: {deleteAfter, daysLeft} | null`. `my_age_status`가 `unknown`이면 `my_age_suspension`을 부른다(실패·함수 없음 → 미정지로 봄). 정지 + 저장된 답 adult → `confirm_age_14_plus`로 복구. 정지 + `expired` → `child-claim {code:null, deleteIfInvalid:true, confirmDelete:true}` → 삭제 안내. 그 밖의 정지 → `'suspended'`. `deleteWithoutCode`가 `age_suspended`를 받으면 `'suspended'`.
- 웹 `App.tsx`: phase `'ageSuspended'`와 `AgeSuspendedScreen.tsx`. `bootstrap.ts`: 정지에서 풀리면 가계부를 불러온다.
- iOS: `processAgeGate`에 같은 순서, `AgeConfirmationSheet`에 정지 단계(닫을 수 없음, 로그아웃 포함).

**화면 문구** (웹·iOS 같게)
| 위치 | 문구 |
|---|---|
| 선택 안내(`AgeQuestion`, 항상 보임) | 만 14세 미만을 고르면 보호자에게 받은 초대 코드가 있어야 쓸 수 있어요. |
| 기존 사용자 화면 안내 | 처음 한 번만 물어봐요. 만 14세 미만인데 보호자 초대 코드가 없으면 가계부를 7일 동안 멈춰요. 그 안에 풀지 않으면 계정을 지워요. |
| "코드가 없어요" 확인 창(1회) | 제목 "코드 없이 계속할까요?", 본문 "보호자 허락이 없으면 쓸 수 없어요. 쓰던 가계부는 7일 동안 멈춰 두고 지우지 않아요. 7일 안에 나이를 다시 고르거나 보호자 초대 코드를 넣으면 다시 쓸 수 있어요. 그대로 7일이 지나면 계정을 지워요. 방금 가입해서 쓰던 내용이 없는 계정은 바로 지워요.", 버튼 "확인했어요" |
| 정지 화면 | 제목 "나이 확인이 필요해요", 본문 "만 14세 미만이라고 답해서 가계부를 잠시 멈췄어요. 내역은 지우지 않고 그대로 두었어요. 멈춘 동안에는 가계부를 보거나 고칠 수 없어요." |
| 남은 날 | `N일 뒤 삭제돼요` / 0이면 `오늘 삭제돼요` |
| 정지 화면 버튼 | 잘못 눌렀어요, 만 14세 이상이에요 / 보호자 초대 코드 넣기 / 로그아웃 |
| 만료 삭제 뒤 로그인 안내 | 나이 확인 기간 7일이 지나서 계정을 지웠어요. |

**배포 순서**: ① 0007 실행(권장. 옛 코드와 호환: 아무도 정지되지 않고 `is_household_member` 결과가 같음) ② 코드 배포 ③ Vercel에 `CRON_SECRET`을 넣고 Redeploy. 코드가 먼저 나가도 안전하다(함수가 없으면 503·삭제 없음, 미정지로 봄, cron 503). 다만 그동안 "코드가 없어요"는 동작하지 않는다. cron을 설정하지 않으면 기한이 지난 계정은 사용자가 앱을 열 때만 지워진다(`SETUP.md` 13-10).

**남은 위험**
- (0008에서 해결, §12) 정지 중 직접 API 호출로 되던 `my_household`(읽기), `leave_household`, `create_invite_code`, `set_ai_consent`, AI 인식(`AGE_CHECK_REQUIRED` 꺼짐일 때).
- 옛 웹 탭은 정지되면 캐시를 비우고 온보딩으로 간다(복구하면 다시 받음).
- cron 삭제는 Apple 토큰을 해지하지 못한다. Vercel Hobby cron은 하루 1번이고 실행 시각이 정확하지 않다.

## 12. 정지 중 API 가드 계약 (`0008_suspension_guards.sql`, 2026-12-11)

설계: `docs/SUSPENSION_GUARDS_PLAN.md`. 0008은 아래 6개 함수를 최신 본문 그대로 다시 정의하고 `[0008 시작]`~`[0008 끝]` 블록만 더한다(시그니처·권한 불변).

| 함수 | 정지 중(`mc_is_suspended(auth.uid())`) |
|---|---|
| `my_household()` | 가계부가 있으면 `age_suspended`, 없으면 null(전과 같음) |
| `create_invite_code()` | `age_suspended` |
| `leave_household()` | 가계부가 없으면 아무 일 없이 끝남, 있으면 `age_suspended` |
| `set_ai_consent(...)` | `age_suspended`(동의·철회 모두) |
| `my_subscription()` | free / none(가계부가 없는 것처럼) |
| `my_age_suspension()` | 응답에 `membership`: 정지 중 `"none" \| "sole" \| "shared"`, 아니면 null |

- 오류: `raise exception 'age_suspended'` → SQLSTATE P0001, PostgREST HTTP 400 `{"code":"P0001","message":"age_suspended"}`. 문구(웹·iOS): "나이 확인이 끝날 때까지 가계부를 쓸 수 없어요. 앱을 다시 열어 확인해 주세요."
- `membership`: `none` = 가계부 구성원 행 없음, `sole` = 내 가계부 구성원 1명 이하, `shared` = 그 밖.
- 클라이언트 정지 화면(웹 `loadSuspendedMembership`, iOS `claimWithCodeWhileSuspended`): `membership` → 없으면 `my_household` → 그것도 실패하면 'unknown' 문구로 위험 표시 확인 창.
- 서버 `/api/ocr`: `AGE_CHECK_REQUIRED`가 꺼져 있으면 `usageStore.reserve`가 `mc_is_suspended`를 확인해 정지면 `age_check_required`(403). 함수가 없으면(PGRST202) 그대로 진행.
- 그대로 둔 것: `create_household`·`join_household`(이미 `age_check_required`), 보호자 함수(보호자는 정지될 수 없음), `my_age_status`·`confirm_age_14_plus`·`my_ai_consent`, 본인 행 직접 조회.
- 재실행: 0001·0004·0005·0006·0007 중 하나라도 다시 실행하면 마지막에 0008을 다시 실행한다. 뒤의 마이그레이션이 6개 함수를 다시 정의하면 가드 블록을 함께 옮긴다.
