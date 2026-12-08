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
- 동기화: 내역, 사용자 카테고리, 결제수단(분류, 그룹 소속 포함), 월별 예산·월급날, 저축 계좌, 그룹, 그룹 월 예산, 가계부 공통 설정(예산 기간 기준).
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
- **예산**: 기간은 예산 기간 기준이 `salary`면 기존 규칙(월급날 기준), `calendar`면 대상 날짜 달의 1일~말일. 예산액은 전체 탭이면 monthly_configs.budget(없으면 1,000,000), 그룹 탭이면 그 그룹의 그 달 예산(달별 지정 ?? 기본, 0 = 미설정). 사용액은 화면 범위 내역 중 기간 안의 지출·고정 지출 합.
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
