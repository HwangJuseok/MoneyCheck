import Foundation
import Observation
import SwiftData
import SwiftUI
import AuthenticationServices

// MARK: 연결 방법
//
// MoneyCheckApp에서 한 번만 만들고 환경으로 넘깁니다. (예시)
//
//     @State private var auth: AuthService
//     @State private var sync: SyncService
//     @Environment(\.scenePhase) private var scenePhase
//
//     init() {
//         ... (기존 컨테이너 / viewModel 생성)
//         let authService = AuthService()
//         let syncService = SyncService(viewModel: initialViewModel, auth: authService)
//         initialViewModel.onLocalChange = { [weak syncService] in syncService?.scheduleSyncSoon() }
//         _auth = State(initialValue: authService)
//         _sync = State(initialValue: syncService)
//     }
//
//     WindowGroup {
//         MainView(viewModel: viewModel)
//             .environment(auth)
//             .environment(sync)
//             .onChange(of: scenePhase, initial: true) { _, phase in
//                 sync.scenePhaseChanged(phase)
//             }
//     }
//
// - 화면에서는 `@Environment(SyncService.self) private var sync`, `@Environment(AuthService.self) private var auth`.
// - 로그인 버튼: `Task { await sync.signInWithGoogle() }` (로그인 후 가계부 확인 + 동기화까지 함)
// - 로그아웃: `let outcome = await sync.signOut()` (가계부에 연결된 기기면 먼저 동기화를 시도한 뒤 기기의 가계부 데이터를 지움.
//   올리지 못한 변경이 남으면 .pendingRemains → 사용자 확인 후 `await sync.signOut(force: true)`)
// - 가계부 나가기: `try await sync.leaveHousehold()` → LeaveOutcome (로그아웃과 같은 방식으로 .pendingRemains면 확인 후 force: true)
// - "지금 동기화": `Task { await sync.syncNow() }`
// - SupabaseConfig.isConfigured == false면 status가 .notConfigured이고 아무 요청도 하지 않습니다.
// - 만 14세 확인(docs/CHILD_CONSENT_PLAN.md §3): 로그인 버튼 전에 `sync.storeAgeGateAnswer(isAdult:code:)`.
//   로그인 직후와 앱이 켜질 때 my_age_status를 확인하고, 기존 사용자는 `showsAgeSheet`로 연령 확인 시트를 띄웁니다.

/// 동기화 상태 (docs/SYNC_CONTRACT.md §5 상태)
nonisolated enum SyncStatus: Equatable {
    case idle
    case syncing
    case offline
    case error(String)
    case needsLogin
    case needsHousehold
    case notConfigured

    /// 화면 표시용 한국어
    var label: String {
        switch self {
        case .idle: return "동기화됨"
        case .syncing: return "동기화 중…"
        case .offline: return "오프라인 (연결되면 다시 시도해요)"
        case .error(let message): return "오류: \(message)"
        case .needsLogin: return "로그인 필요"
        case .needsHousehold: return "가계부 연결 필요"
        case .notConfigured: return "설정 필요"
        }
    }
}

/// 로그아웃 결과
nonisolated enum SignOutOutcome: Equatable {
    /// 로그아웃함
    case signedOut
    /// 먼저 동기화해 봤지만 올리지 못한 변경이 남아 로그아웃하지 않음 (offline: 인터넷 연결 문제로 실패)
    case pendingRemains(count: Int, offline: Bool)
}

/// 가계부 나가기 결과
nonisolated enum LeaveOutcome: Equatable {
    /// 가계부에서 나감
    case left
    /// 먼저 동기화해 봤지만 올리지 못한 변경이 남아 나가지 않음 (offline: 인터넷 연결 문제로 실패)
    case pendingRemains(count: Int, offline: Bool)
}

/// 계정 삭제 결과 (`POST /api/account-delete` 200 응답)
nonisolated struct AccountDeletionResult: Equatable, Sendable {
    /// 마지막 구성원이라 가계부와 내역까지 지워졌는지
    let householdDeleted: Bool
    /// "revoked" | "failed" | "skipped" | "not_applicable" (모르면 nil)
    let appleRevoke: String?
}

/// 계정 삭제 오류. 설명은 화면에 그대로 보여 줄 수 있는 한국어입니다.
nonisolated enum AccountDeletionError: LocalizedError, Equatable {
    /// 서버가 2xx가 아닌 응답을 줌 (code: confirm_mismatch, unauthorized, rate_limited, delete_failed, delete_unavailable)
    case server(status: Int, code: String?, message: String?)
    /// 요청 주소를 만들 수 없음
    case unavailable

    var errorDescription: String? {
        switch self {
        case .unavailable:
            return "계정 삭제 주소를 만들 수 없어요."
        case .server(let status, let code, let message):
            switch code ?? "" {
            case "confirm_mismatch":
                return "확인 문구가 맞지 않아요. '계정 삭제'를 정확히 입력해 주세요."
            case "unauthorized":
                return "로그인이 만료됐어요. 다시 로그인한 뒤 시도해 주세요."
            case "rate_limited":
                return "요청이 너무 잦아요. 잠시 후 다시 시도해 주세요."
            case "delete_failed":
                return "계정을 삭제하지 못했어요. 잠시 후 다시 시도해 주세요."
            case "delete_unavailable":
                return "지금은 계정을 삭제할 수 없어요. 잠시 후 다시 시도해 주세요."
            case "guardian_has_children":
                return AgeGateText.guardianHasChildren
            default:
                if status == 401 {
                    return "로그인이 만료됐어요. 다시 로그인한 뒤 시도해 주세요."
                }
                let detail = (message ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
                return detail.isEmpty ? "계정을 삭제하지 못했어요. (오류 \(status))" : detail
            }
        }
    }
}

/// 업로드 대기 중인 한 행
private struct PendingUpload<Row> {
    let key: String
    let ms: Int
    let row: Row
}

/// PATCH 한 번에 보낼 묘비 묶음 (같은 테이블·같은 삭제 시각)
private struct TombstoneGroup {
    let table: String
    let column: String
    let ms: Int
    var ids: [String]
}

private func chunked<T>(_ items: [T], size: Int) -> [[T]] {
    guard size > 0, !items.isEmpty else { return items.isEmpty ? [] : [items] }
    var result: [[T]] = []
    var start = 0
    while start < items.count {
        let end = min(start + size, items.count)
        result.append(Array(items[start..<end]))
        start = end
    }
    return result
}

/// Supabase 동기화 (docs/SYNC_CONTRACT.md §5).
/// 원격 값을 적용할 때는 markDirty()를 부르지 않고 onLocalChange도 일으키지 않습니다.
@Observable
final class SyncService {
    // MARK: 상태 (화면에서 관찰)

    private(set) var status: SyncStatus = .idle
    /// 현재 가계부 (my_household). 없거나 아직 모르면 nil
    private(set) var household: HouseholdInfo? = nil
    /// 마지막으로 끝까지 성공한 동기화 시각
    private(set) var lastSyncedAt: Date? = nil
    /// 영수증 AI 인식 동의 (서버 my_ai_consent, 현재 문구 버전 기준). nil = 아직 모름(로그아웃·조회 실패 포함)
    private(set) var aiConsentGranted: Bool? = nil
    /// 이 기기에서 AI 인식을 거절했는지 (UserDefaults mc.aiConsentDeclined)
    private(set) var aiConsentDeclinedOnDevice = false

    /// AI 인식을 쓰지 않는지. true면 묻지 않고 기기 안에서만 읽습니다.
    /// 자녀 계정은 이 기기의 거절 표시 대신 보호자의 AI 동의(my_age_status.child.ai_consent)를 따릅니다.
    var aiConsentDeclined: Bool {
        if isChildAccount {
            return ageStatus?.child?.aiConsent != true
        }
        return aiConsentDeclinedOnDevice
    }

    // MARK: 만 14세 확인 (docs/CHILD_CONSENT_PLAN.md §3)

    /// 서버 연령 상태 (my_age_status). nil = 아직 모름(로그아웃·조회 실패 포함)
    private(set) var ageStatus: AgeStatusDTO? = nil
    /// 연령 확인 시트를 띄워야 함 (기존 사용자, 또는 로그인 때 코드가 맞지 않음). 시트가 finishAgeSheet()로 닫습니다.
    private(set) var isAgeSheetPresented = false
    /// 연령 확인 중 보호자 허락이 없어 계정이 지워짐 → 시트가 안내를 보여 준 뒤 닫습니다.
    private(set) var ageSheetAccountDeleted = false
    /// 자녀 첫 안내(1회)를 띄워야 함
    private(set) var showsChildIntro = false
    /// 로그인 화면 안내 (보호자 허락이 없어 가입하지 못했을 때). 다음 로그인 때 지웁니다.
    private(set) var ageGateNotice: String? = nil
    /// 연령 확인 시트를 자녀 초대 코드 단계로 열 때 미리 채울 코드 (로그인 때 확인한 코드). finishAgeSheet·로그아웃 때 지웁니다.
    private(set) var ageSheetPrefillCode: String? = nil
    /// 미리 채운 코드와 함께 보여 줄 안내 (예: 코드가 맞지 않아요). nil이면 안내 없음
    private(set) var ageSheetPrefillMessage: String? = nil
    /// 나이 확인 7일 정지 (docs/AGE_SUSPENSION_PLAN.md §2-3). nil = 정지 아님(또는 모름).
    /// 저장하지 않고 앱이 켜질 때·로그인 때 my_age_suspension으로 다시 읽습니다. 정지 중에는 동기화하지 않습니다.
    private(set) var ageSuspension: AgeSuspensionInfo? = nil

    // MARK: 요금제 (docs/SUBSCRIPTION_PLAN.md T4, AppConfig.paymentsEnabled일 때만)

    /// 가계부 구독 상태 (my_subscription). nil = 아직 모름(플래그 꺼짐·로그아웃·조회 실패 포함)
    private(set) var subscription: MySubscriptionDTO? = nil
    /// 마지막 my_subscription 조회가 실패했는지 (화면 안내용)
    private(set) var subscriptionLoadFailed = false

    /// 자녀 계정(만 14세 미만, 보호자 동의로 가입)인지
    var isChildAccount: Bool {
        ageStatus?.isChild == true
    }

    /// 만 14세 이상으로 확인된 계정인지
    var isAdultConfirmed: Bool {
        ageStatus?.isAdult == true
    }

    /// 연령 확인 시트를 지금 보여 줄지 (로그인돼 있거나, 계정이 지워져 안내를 보여 주는 중)
    var showsAgeSheet: Bool {
        isAgeSheetPresented && (auth.isSignedIn || ageSheetAccountDeleted)
    }

    /// 자녀 첫 안내를 이미 보여 줬는지 (이 기기 기준)
    var hasShownChildIntro: Bool {
        UserDefaults.standard.bool(forKey: Self.childIntroShownDefaultsKey)
    }

    /// 진행 중인지 (버튼 비활성화 등)
    var isSyncing: Bool {
        status == .syncing
    }

    /// 가계부에 합쳐질 이 기기의 레코드 수 ("이 기기의 N건이 합쳐집니다" 안내용)
    /// 내역 + 사용자 카테고리 + 분류 + 저축 계좌 + 사용자가 바꾼 월별 설정 + 그룹 + 그룹 달별 예산 + 가계부 설정
    var localRecordCount: Int {
        viewModel.transactions.count
            + viewModel.categories.count
            + viewModel.paymentSources.count
            + viewModel.savingsAccounts.count
            + viewModel.monthlyConfigs.filter { $0.needsSync || $0.modifiedMs > 0 }.count
            + viewModel.paymentGroups.count
            + viewModel.groupBudgets.count
            + viewModel.householdSettings.count
    }

    /// 이 기기의 내역 수
    var localTransactionCount: Int {
        viewModel.transactions.count
    }

    /// 아직 서버에 올리지 못한 변경 수 (dirty 레코드 + 삭제 묘비). 저장소에서 다시 세므로 화면 body에서는 부르지 마세요.
    var pendingUploadCount: Int {
        dirtyRecordCount() + tombstoneCount()
    }

    /// 영수증 사진이 있는 내역 수 (사진은 기기 전용이라 데이터를 지우면 함께 사라짐)
    var localPhotoCount: Int {
        viewModel.transactions.filter { $0.photoData != nil }.count
    }

    /// 이 기기가 한 번도 가계부에 연결된 적 없는지 (연결하면 기기 데이터 전체가 그 가계부에 합쳐짐)
    var isFirstLink: Bool {
        !UserDefaults.standard.bool(forKey: Self.everLinkedDefaultsKey) && storedHouseholdID == nil
    }

    /// 지금 이 기기가 가계부에 연결돼 있는지 (mc.sync.householdID가 기록돼 있음).
    /// true면 기기의 내역은 그 가계부 것이고, 로그아웃·나가기·다른 가계부로 전환할 때 기기에서 지워집니다.
    var isLinkedToHousehold: Bool {
        storedHouseholdID != nil
    }

    // MARK: 의존성

    let viewModel: BudgetViewModel
    let auth: AuthService
    private let rest: SupabaseREST

    // MARK: 내부 상태

    @ObservationIgnored private var loopTask: Task<Void, Never>? = nil
    @ObservationIgnored private var debounceTask: Task<Void, Never>? = nil
    @ObservationIgnored private var runningSync: Task<Void, Never>? = nil
    @ObservationIgnored private var rerunRequested = false
    /// 로그인 직후·앱 시작 때 연령 확인을 처리하는 중 (이 동안 동기화하지 않음)
    @ObservationIgnored private var ageGateRunning = false
    /// 이번 실행에서 연령 상태를 확인했는지 (RPC가 실패해도 true: 이번 실행은 통과, 다음 실행 때 다시)
    @ObservationIgnored private var ageCheckedThisLaunch = false

    /// UserDefaults: 마지막 pull 기준 시각 (epoch ms)
    static let cursorDefaultsKey = "mc.sync.cursor"
    /// UserDefaults: 이 기기가 가계부에 한 번이라도 연결된 적 있는지 (Bool). 로그아웃·나가기 뒤에도 true로 유지합니다.
    static let everLinkedDefaultsKey = "mc.sync.everLinked"
    /// UserDefaults: 이 기기가 받아 둔 서버 데이터 형식 버전 (Int). 없으면 0 (docs/GROUPS_PLAN.md §5 스키마 올림)
    static let schemaVersionDefaultsKey = "mc.sync.schemaVersion"
    /// 현재 형식 버전. 2 = 그룹(payment_groups, group_budgets, household_settings, payment_sources.group_id)
    static let currentSchemaVersion = 2
    /// 포그라운드 폴링 간격
    static let pollIntervalSeconds = 20
    /// 로컬 변경 후 디바운스 (ms)
    static let debounceMilliseconds = 1500
    /// 한 번에 올리는 행 수
    static let uploadBatchSize = 200
    /// 묘비 PATCH 한 번에 넣는 id 수
    static let tombstoneBatchSize = 100
    /// 서버 시각과 기기 시각 차이를 감안해 cursor를 당겨 둡니다.
    static let cursorSafetyMarginMs = 10_000
    /// UserDefaults: 이 기기에서 AI 인식을 거절함 (Bool)
    static let aiConsentDeclinedDefaultsKey = "mc.aiConsentDeclined"
    /// UserDefaults: 로그인 화면에서 고른 연령 ("adult" | "child"). 로그인 처리 뒤 지웁니다.
    static let ageGateAnswerDefaultsKey = "mc.ageGate.answer"
    /// UserDefaults: 로그인 화면에서 확인한 자녀 초대 코드 (10자리). 로그인 처리 뒤 지웁니다.
    static let ageGateCodeDefaultsKey = "mc.ageGate.code"
    /// UserDefaults: 로그인 화면에서 연령을 고른 시각 (Date().timeIntervalSince1970, Double). 로그인 처리 뒤 지웁니다.
    static let ageGateAtDefaultsKey = "mc.ageGate.at"
    /// 저장한 연령 선택을 믿는 시간 (초). 이보다 오래됐거나 시각이 없으면 버리고 연령 확인 시트로 다시 묻습니다.
    static let ageGateAnswerMaxAgeSeconds: TimeInterval = 30 * 60
    /// UserDefaults: 자녀 첫 안내를 보여 줬는지 (Bool)
    static let childIntroShownDefaultsKey = "mc.childIntroShown"

    init(viewModel: BudgetViewModel, auth: AuthService) {
        self.viewModel = viewModel
        self.auth = auth
        self.rest = SupabaseREST(auth: auth)
        aiConsentDeclinedOnDevice = UserDefaults.standard.bool(forKey: Self.aiConsentDeclinedDefaultsKey)
        if !SupabaseConfig.isConfigured {
            status = .notConfigured
        } else if !auth.isSignedIn {
            status = .needsLogin
        }
    }

    private var context: ModelContext {
        viewModel.context
    }

    private var storedCursor: Int? {
        get {
            UserDefaults.standard.object(forKey: Self.cursorDefaultsKey) as? Int
        }
        set {
            if let newValue {
                UserDefaults.standard.set(newValue, forKey: Self.cursorDefaultsKey)
            } else {
                UserDefaults.standard.removeObject(forKey: Self.cursorDefaultsKey)
            }
        }
    }

    /// 마지막으로 연결된 가계부 id (소문자). 없거나 비어 있으면 nil
    private var storedHouseholdID: String? {
        guard let value = UserDefaults.standard.string(forKey: BudgetViewModel.syncHouseholdIDDefaultsKey)?.lowercased(),
              !value.isEmpty else {
            return nil
        }
        return value
    }

    /// 기기가 받아 둔 서버 데이터 형식 버전 (없으면 0)
    private var storedSchemaVersion: Int {
        get {
            UserDefaults.standard.integer(forKey: Self.schemaVersionDefaultsKey)
        }
        set {
            UserDefaults.standard.set(newValue, forKey: Self.schemaVersionDefaultsKey)
        }
    }

    /// 가계부 연결 기록 저장. 한 번이라도 연결되면 everLinked = true.
    /// 연결 시점에는 pull(null)로 전체를 받으므로 형식 버전도 현재 값으로 기록합니다.
    private func recordLinkedHousehold(_ householdID: String) {
        UserDefaults.standard.set(householdID, forKey: BudgetViewModel.syncHouseholdIDDefaultsKey)
        UserDefaults.standard.set(true, forKey: Self.everLinkedDefaultsKey)
        storedSchemaVersion = Self.currentSchemaVersion
    }

    /// 기기의 동기화 대상 데이터와 연결 기록·cursor를 지웁니다. everLinked는 true로 남깁니다.
    private func wipeLocalHouseholdData() {
        viewModel.wipeSyncedData()
        storedCursor = nil
        UserDefaults.standard.removeObject(forKey: BudgetViewModel.syncHouseholdIDDefaultsKey)
        UserDefaults.standard.set(true, forKey: Self.everLinkedDefaultsKey)
        household = nil
        lastSyncedAt = nil
        clearSubscription()
    }

    /// 진행 중인 동기화가 있으면 끝날 때까지 기다립니다.
    private func waitForRunningSync() async {
        if let running = runningSync {
            await running.value
        }
    }

    // MARK: - 주기 실행

    /// active 동안 20초마다 동기화합니다. 이미 돌고 있으면 아무것도 하지 않습니다.
    func start() {
        guard SupabaseConfig.isConfigured else {
            status = .notConfigured
            return
        }
        guard loopTask == nil else { return }
        loopTask = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(SyncService.pollIntervalSeconds))
                if Task.isCancelled { return }
                guard let self else { return }
                await self.syncNow()
            }
        }
    }

    /// 주기 실행과 대기 중인 디바운스를 멈춥니다. (진행 중인 동기화 1회는 끝까지 갑니다)
    func stop() {
        loopTask?.cancel()
        loopTask = nil
        debounceTask?.cancel()
        debounceTask = nil
    }

    /// scenePhase 변화: active → 즉시 동기화 + 주기 실행, background → 멈춤
    func scenePhaseChanged(_ phase: ScenePhase) {
        switch phase {
        case .active:
            start()
            Task { [weak self] in
                // 이번 실행에서 처음이면 연령 상태부터 확인합니다(가계부를 받기 전).
                await self?.checkAgeStatusIfNeeded()
                await self?.syncNow()
            }
        case .background:
            stop()
        default:
            break
        }
    }

    /// 로컬 변경 후 1.5초 뒤 동기화 (그 사이 또 바뀌면 다시 1.5초). viewModel.onLocalChange에 연결합니다.
    func scheduleSyncSoon() {
        guard SupabaseConfig.isConfigured, auth.isSignedIn else { return }
        debounceTask?.cancel()
        debounceTask = Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(SyncService.debounceMilliseconds))
            if Task.isCancelled { return }
            guard let self else { return }
            await self.syncNow()
        }
    }

    // MARK: - 로그인 편의

    /// Google 로그인 → 연령 확인 → 가계부 확인 → 동기화
    func signInWithGoogle() async {
        // 로그인 직후 연령 확인을 마치기 전에는 주기 동기화가 가계부를 받지 않게 합니다.
        ageGateRunning = true
        await auth.signInWithGoogle()
        await continueAfterSignIn()
    }

    /// Apple 로그인(SignInWithAppleButton 결과) → 연령 확인 → 가계부 확인 → 동기화. Google 로그인 뒤와 같은 순서입니다.
    func completeAppleSignIn(_ result: Result<ASAuthorization, Error>) async {
        ageGateRunning = true
        await auth.completeAppleSignIn(result)
        await continueAfterSignIn()
    }

    /// 로그인 뒤 공통: 연령 확인(가계부 로드 전) → 가계부 확인 → 동기화 → AI 동의 확인
    private func continueAfterSignIn() async {
        guard auth.isSignedIn else {
            ageGateRunning = false
            return
        }
        ageGateNotice = nil
        isAgeSheetPresented = false
        ageSheetAccountDeleted = false
        ageSuspension = nil
        clearAgeSheetPrefill()
        let proceed = await processAgeGate(fromLaunch: false)
        ageGateRunning = false
        guard proceed, auth.isSignedIn else { return }
        await refreshHousehold()
        await syncNow()
        await refreshAIConsent()
    }

    /// 로그아웃 (docs/SYNC_CONTRACT.md §2 "기존 로컬 데이터 / 계정 전환").
    /// - 가계부에 연결된 기기: 올리지 못한 변경이 있으면 먼저 한 번 동기화를 시도합니다. 그래도 남아 있고 force == false면
    ///   로그아웃하지 않고 `.pendingRemains`를 돌려줍니다(화면에서 확인 후 force: true로 다시 호출).
    ///   로그아웃하면 기기의 동기화 대상 데이터를 지우고 연결 기록·cursor를 지웁니다(everLinked는 유지). 서버 데이터는 그대로입니다.
    /// - 가계부에 연결되지 않은 상태(로그인만 함): 어느 가계부에도 올라간 적 없는 데이터이므로 기기 데이터는 그대로 둡니다.
    func signOut(force: Bool = false) async -> SignOutOutcome {
        if !force, isLinkedToHousehold, SupabaseConfig.isConfigured, auth.isSignedIn, pendingUploadCount > 0 {
            await syncNow()
            let remaining = pendingUploadCount
            if remaining > 0 && isLinkedToHousehold {
                return .pendingRemains(count: remaining, offline: status == .offline)
            }
        }

        debounceTask?.cancel()
        debounceTask = nil
        auth.signOut()
        // 진행 중인 동기화가 끝난 뒤에 지웁니다. (먼저 지우면 그 동기화가 받아 온 내역을 다시 넣을 수 있음)
        await waitForRunningSync()
        if isLinkedToHousehold {
            wipeLocalHouseholdData()
        }
        // 선택 탭(mc.selectedGroupKey)은 로그아웃 때 지웁니다.
        viewModel.selectGroupTab(BudgetViewModel.allGroupKey)
        household = nil
        aiConsentGranted = nil
        ageStatus = nil
        ageSuspension = nil
        clearSubscription()
        showsChildIntro = false
        // 계정이 지워져 연령 확인 시트가 안내를 보여 주는 중이면 시트는 그대로 둡니다(시트가 닫음).
        if !ageSheetAccountDeleted {
            isAgeSheetPresented = false
        }
        clearAgeSheetPrefill()
        status = SupabaseConfig.isConfigured ? .needsLogin : .notConfigured
        return .signedOut
    }

    // MARK: - 계정 삭제

    /// 계정을 삭제합니다 (`POST {webBaseURL}/api/account-delete`).
    /// 성공하면 로그아웃(force)과 같은 방식으로 세션을 지우고, 가계부에 연결된 기기면 기기의 가계부 데이터(사진 포함)를 지웁니다.
    /// - Parameter appleAuthorizationCode: Apple 계정이면 방금 받은 authorizationCode (서버가 Apple 연결을 해제). 없으면 nil
    /// - Throws: AccountDeletionError(서버 code → 한국어), SupabaseError(.offline 등)
    @discardableResult
    func deleteAccount(appleAuthorizationCode: String?) async throws -> AccountDeletionResult {
        try ensureSignedIn()
        guard let url = AppConfig.accountDeleteURL else { throw AccountDeletionError.unavailable }
        let token = try await auth.validAccessToken()

        let apple = appleAuthorizationCode.map { AccountDeleteAppleDTO(client: "ios", authorizationCode: $0) }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.timeoutInterval = 60
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
        request.httpBody = try JSONEncoder().encode(AccountDeleteRequestDTO(confirm: "계정 삭제", apple: apple))

        let (data, http) = try await SupabaseREST.perform(request)
        guard (200..<300).contains(http.statusCode) else {
            let errorBody = try? JSONDecoder().decode(AccountDeleteErrorDTO.self, from: data)
            print("Account delete failed: \(http.statusCode) \(errorBody?.code ?? "-")")
            throw AccountDeletionError.server(status: http.statusCode, code: errorBody?.code, message: errorBody?.error)
        }
        let decoded = try? JSONDecoder().decode(AccountDeleteResponseDTO.self, from: data)
        let result = AccountDeletionResult(
            householdDeleted: decoded?.householdDeleted ?? false,
            appleRevoke: decoded?.appleRevoke
        )

        // 서버 계정은 이미 지워졌으므로 올리지 못한 변경이 있어도 확인 없이 로그아웃 처리합니다.
        _ = await signOut(force: true)
        return result
    }

    // MARK: - AI 인식 동의

    /// 서버의 AI 인식 동의(my_ai_consent)를 다시 읽어 aiConsentGranted에 담습니다.
    /// 로그인하지 않았거나 실패하면 aiConsentGranted = nil, false를 돌려줍니다(동의 안 함으로 취급).
    @discardableResult
    func refreshAIConsent() async -> Bool {
        guard SupabaseConfig.isConfigured, auth.isSignedIn else {
            aiConsentGranted = nil
            return false
        }
        if isChildAccount {
            // 자녀는 본인 동의 대신 보호자가 정한 AI 동의를 따릅니다(my_age_status.child.ai_consent).
            if let state = try? await fetchAgeStatus() {
                applyAgeStatus(state)
            }
            if isChildAccount {
                let granted = ageStatus?.child?.aiConsent == true
                aiConsentGranted = granted
                return granted
            }
        }
        do {
            let data = try await rest.rpcRaw("my_ai_consent")
            let granted = Self.isCurrentConsent(Self.decodeConsent(data))
            aiConsentGranted = granted
            return granted
        } catch {
            print("my_ai_consent failed: \(error)")
            aiConsentGranted = nil
            return false
        }
    }

    /// 서버에 AI 인식 동의/철회를 기록합니다 (set_ai_consent, 문구 버전 AppConfig.aiConsentVersion, source "ios").
    /// - Throws: SupabaseError
    func setAIConsent(_ granted: Bool) async throws {
        try ensureSignedIn()
        let params = AIConsentParams(granted: granted, version: AppConfig.aiConsentVersion, source: "ios")
        let data = try await rest.rpcRaw("set_ai_consent", params: params)
        if let state = Self.decodeConsent(data) {
            aiConsentGranted = Self.isCurrentConsent(state)
        } else {
            aiConsentGranted = granted
        }
    }

    /// 이 기기에서 AI 인식을 거절했는지 기록합니다 (true면 다시 묻지 않고 기기 안에서만 읽음).
    func setAIConsentDeclinedOnDevice(_ declined: Bool) {
        aiConsentDeclinedOnDevice = declined
        if declined {
            UserDefaults.standard.set(true, forKey: Self.aiConsentDeclinedDefaultsKey)
        } else {
            UserDefaults.standard.removeObject(forKey: Self.aiConsentDeclinedDefaultsKey)
        }
    }

    /// 응답 JSON(객체, 또는 한 행짜리 배열) → 동의 상태. 읽을 수 없으면 nil
    private static func decodeConsent(_ data: Data) -> AIConsentStateDTO? {
        if SupabaseREST.isNullJSON(data) {
            return nil
        }
        if let state = try? JSONDecoder().decode(AIConsentStateDTO.self, from: data) {
            return state
        }
        if let rows = try? JSONDecoder().decode([AIConsentStateDTO].self, from: data) {
            return rows.first
        }
        return nil
    }

    /// 동의했고, 동의한 문구 버전이 지금 버전 이상인지 (버전이 없으면 동의 여부만 봄)
    private static func isCurrentConsent(_ state: AIConsentStateDTO?) -> Bool {
        guard let state, state.granted else { return false }
        guard let version = state.version else { return true }
        return version >= AppConfig.aiConsentVersion
    }

    // MARK: - 만 14세 확인 (docs/CHILD_CONSENT_PLAN.md §3)

    /// 로그인 화면에서 고른 연령을 로그인 전에 저장합니다. (로그인 처리 뒤 processAgeGate가 지움)
    /// - Parameter code: 만 14세 미만이면 확인한 자녀 초대 코드, 아니면 nil
    func storeAgeGateAnswer(isAdult: Bool, code: String?) {
        let defaults = UserDefaults.standard
        defaults.set(isAdult ? "adult" : "child", forKey: Self.ageGateAnswerDefaultsKey)
        defaults.set(Date().timeIntervalSince1970, forKey: Self.ageGateAtDefaultsKey)
        if !isAdult, let code, !code.isEmpty {
            defaults.set(code, forKey: Self.ageGateCodeDefaultsKey)
        } else {
            defaults.removeObject(forKey: Self.ageGateCodeDefaultsKey)
        }
    }

    private func clearStoredAgeGate() {
        UserDefaults.standard.removeObject(forKey: Self.ageGateAnswerDefaultsKey)
        UserDefaults.standard.removeObject(forKey: Self.ageGateCodeDefaultsKey)
        UserDefaults.standard.removeObject(forKey: Self.ageGateAtDefaultsKey)
    }

    /// 저장한 연령 선택이 30분 안에 고른 것인지. 시각이 없거나(이전 버전) 오래됐거나 앞날이면 false
    private static func isStoredAgeGateFresh() -> Bool {
        guard let storedAt = UserDefaults.standard.object(forKey: ageGateAtDefaultsKey) as? Double else {
            return false
        }
        let elapsed = Date().timeIntervalSince1970 - storedAt
        // 기기 시각이 조금 흔들릴 수 있어 앞날은 1분까지만 봐줍니다.
        return elapsed >= -60 && elapsed <= ageGateAnswerMaxAgeSeconds
    }

    /// 연령 확인 시트를 자녀 초대 코드 단계로 열고 코드를 미리 채웁니다.
    private func presentAgeSheetWithCode(_ code: String, message: String?) {
        ageSheetPrefillCode = code
        ageSheetPrefillMessage = message
        isAgeSheetPresented = true
    }

    private func clearAgeSheetPrefill() {
        ageSheetPrefillCode = nil
        ageSheetPrefillMessage = nil
    }

    /// 앱이 켜질 때(active) 이번 실행에서 한 번: 로그인돼 있으면 연령 상태를 확인합니다.
    func checkAgeStatusIfNeeded() async {
        guard !ageCheckedThisLaunch, !ageGateRunning, SupabaseConfig.isConfigured, auth.isSignedIn else { return }
        ageGateRunning = true
        _ = await processAgeGate(fromLaunch: true)
        ageGateRunning = false
    }

    /// 연령 확인 (가계부 로드 전).
    /// - unknown + 저장 adult → confirm_age_14_plus
    /// - unknown + 저장 child + 가계부 없음 → child-claim {code, deleteIfInvalid: true} (계정이 지워지면 로그아웃·정리)
    /// - unknown + 저장 child + 가계부 있음(또는 확인 실패) → 자동으로 옮기지 않고 코드를 채운 연령 확인 시트
    /// - unknown + 저장 없음(기존 사용자) 또는 저장한 선택이 30분보다 오래됨 → 연령 확인 시트
    /// - unknown이면 먼저 my_age_suspension(7일 정지, docs/AGE_SUSPENSION_PLAN.md §2-3)을 봅니다. 정지면 handleSuspendedAgeGate.
    /// - my_age_status 실패 → 이번 실행은 통과(저장한 선택은 남겨 다음에 다시)
    /// - Returns: 가계부 확인·동기화를 이어가도 되는지
    private func processAgeGate(fromLaunch: Bool) async -> Bool {
        guard SupabaseConfig.isConfigured, auth.isSignedIn else { return false }
        ageCheckedThisLaunch = true

        let state: AgeStatusDTO
        do {
            state = try await fetchAgeStatus()
        } catch {
            print("my_age_status failed: \(error)")
            return true
        }
        applyAgeStatus(state)
        if state.isAdult {
            clearStoredAgeGate()
            ageSuspension = nil
            isAgeSheetPresented = false
            return true
        }
        if state.isChild {
            clearStoredAgeGate()
            ageSuspension = nil
            isAgeSheetPresented = false
            presentChildIntroIfNeeded()
            return true
        }

        var answer = UserDefaults.standard.string(forKey: Self.ageGateAnswerDefaultsKey)
        var storedCode = UserDefaults.standard.string(forKey: Self.ageGateCodeDefaultsKey)
        if answer != nil, !Self.isStoredAgeGateFresh() {
            // 30분보다 오래된 선택(또는 시각이 없는 선택)은 다른 사람이 고른 것일 수 있어 버리고 시트로 다시 묻습니다.
            clearStoredAgeGate()
            answer = nil
            storedCode = nil
        }

        // 7일 정지 확인 (연령 행이 없을 때만 정지일 수 있음). 확인하지 못하거나 함수가 없으면 정지 아님으로 봅니다.
        if let suspension = await fetchAgeSuspension(), suspension.suspended {
            return await handleSuspendedAgeGate(suspension, answer: answer, storedCode: storedCode, fromLaunch: fromLaunch)
        }
        ageSuspension = nil

        if answer == "adult" {
            do {
                try await confirmAge14Plus()
                clearStoredAgeGate()
            } catch {
                // 저장한 선택은 남겨 다음 실행 때 다시 시도합니다.
                print("confirm_age_14_plus failed: \(error)")
            }
            return true
        }

        if answer == "child" {
            guard let code = storedCode, !code.isEmpty else {
                // 코드 없이 계속하는 일(정지 또는 삭제)은 시트에서 확인한 뒤에만 합니다.
                clearStoredAgeGate()
                isAgeSheetPresented = true
                return false
            }
            // 이미 가계부가 있으면 자동으로 옮기지 않습니다(혼자 쓰던 가계부가 지워질 수 있음).
            // 시트에서 코드를 미리 채워 두고, 옮기기 전에 한 번 더 확인받습니다.
            // my_household를 읽지 못해도 가계부가 있는지 모르므로 같은 방식으로 시트를 엽니다.
            let existingHousehold: HouseholdInfo?
            do {
                existingHousehold = try await fetchHousehold()
            } catch {
                print("my_household before child-claim failed: \(error)")
                clearStoredAgeGate()
                presentAgeSheetWithCode(code, message: nil)
                return false
            }
            if let existingHousehold {
                household = existingHousehold
                clearStoredAgeGate()
                presentAgeSheetWithCode(code, message: nil)
                return false
            }
            do {
                let outcome = try await claimChildInvite(code: code, deleteIfInvalid: true, showNoticeInSheet: fromLaunch)
                clearStoredAgeGate()
                if outcome == .joined {
                    presentChildIntroIfNeeded()
                    return true
                }
                return false
            } catch let error as ChildClaimError {
                if error.isAgeSuspended {
                    // claimChildInvite가 정지 상태를 담고 시트를 열었습니다(정지 단계).
                    clearStoredAgeGate()
                    return false
                }
                if error.isInvalidCode {
                    // 계정은 지워지지 않음(delete_confirm_required 포함) → 시트에 코드를 채워 두고 다시 받습니다.
                    clearStoredAgeGate()
                    presentAgeSheetWithCode(code, message: AgeGateText.codeMismatch)
                    return false
                }
                if error.isAlreadyAdult {
                    clearStoredAgeGate()
                    if let fresh = try? await fetchAgeStatus() {
                        applyAgeStatus(fresh)
                    }
                    return true
                }
                // 서버 오류 등: 이번 실행은 통과, 저장한 코드로 다음 실행 때 다시
                print("child-claim failed: \(error)")
                return true
            } catch {
                print("child-claim failed: \(error)")
                return true
            }
        }

        // 저장된 선택 없음(기존 사용자) → 연령 확인 시트
        isAgeSheetPresented = true
        return false
    }

    /// 7일 정지 중인 계정 (docs/AGE_SUSPENSION_PLAN.md §2-3).
    /// - 저장한 선택이 만 14세 이상 → confirm_age_14_plus로 복구 (실패하면 정지 화면)
    /// - 기한이 지남 → child-claim {code: null, deleteIfInvalid: true, confirmDelete: true} → 서버가 지우면 로그아웃·정리 + 만료 안내
    /// - 그 밖 → 연령 확인 시트의 정지 단계 (닫을 수 없음). 저장한 자녀 코드가 있으면 코드 입력에 미리 채웁니다.
    /// - Returns: 가계부 확인·동기화를 이어가도 되는지 (복구됐을 때만 true)
    private func handleSuspendedAgeGate(_ suspension: AgeSuspensionDTO, answer: String?, storedCode: String?, fromLaunch: Bool) async -> Bool {
        let info = AgeSuspensionInfo(
            deleteAfter: suspension.deleteAfter,
            daysLeft: suspension.daysLeft ?? Self.daysUntil(suspension.deleteAfter),
            expired: suspension.expired,
            membership: suspension.membership
        )
        // 정지 상태를 먼저 담아 둡니다(그 사이 동기화하지 않고, 계정이 지워지면 만료 안내를 보여 줌).
        ageSuspension = info

        if answer == "adult" {
            do {
                try await confirmAge14Plus()
                clearStoredAgeGate()
                return true
            } catch {
                // 기록하지 못하면 지우지 않고 정지 화면을 보여 줍니다(화면에서 다시 고를 수 있음).
                print("confirm_age_14_plus (suspended) failed: \(error)")
                clearStoredAgeGate()
                presentSuspendedSheet(prefillCode: nil)
                return false
            }
        }

        let childCode = answer == "child" ? storedCode : nil
        clearStoredAgeGate()

        if suspension.expired {
            do {
                // 저장된 보호자 코드가 있으면 먼저 씁니다(유효하면 자녀 계정으로 복구, 아니면 서버가 삭제).
                let outcome = try await claimChildInvite(
                    code: childCode,
                    deleteIfInvalid: true,
                    confirmDelete: true,
                    showNoticeInSheet: fromLaunch
                )
                // .accountDeleted: 이미 로그아웃·정리하고 만료 안내를 남겼습니다.
                if outcome == .joined {
                    presentChildIntroIfNeeded()
                    return true
                }
                return false
            } catch let error as ChildClaimError {
                if error.isAgeSuspended {
                    // claimChildInvite가 정지 상태를 새로 담고 시트를 열었습니다.
                    return false
                }
                if error.isAlreadyAdult {
                    ageSuspension = nil
                    if let fresh = try? await fetchAgeStatus() {
                        applyAgeStatus(fresh)
                    }
                    return true
                }
                print("child-claim (suspend expired) failed: \(error)")
            } catch {
                // 오프라인·서버 오류: 지우지 못했으므로 정지 화면을 보여 줍니다(다음 실행 때 다시).
                print("child-claim (suspend expired) failed: \(error)")
            }
            guard auth.isSignedIn else { return false }
        }

        presentSuspendedSheet(prefillCode: childCode)
        return false
    }

    /// 연령 확인 시트를 정지 단계로 엽니다. prefillCode가 있으면 코드 입력에 미리 채웁니다(단계는 정지 그대로).
    private func presentSuspendedSheet(prefillCode: String?) {
        if let prefillCode, !prefillCode.isEmpty {
            ageSheetPrefillCode = prefillCode
            ageSheetPrefillMessage = nil
        } else {
            clearAgeSheetPrefill()
        }
        isAgeSheetPresented = true
    }

    /// my_age_suspension을 읽습니다. 실패하거나 함수가 없거나(0007 미적용) 읽을 수 없으면 nil(정지 아님으로 봄).
    private func fetchAgeSuspension() async -> AgeSuspensionDTO? {
        do {
            let data = try await rest.rpcRaw("my_age_suspension")
            return Self.decodeAgeSuspension(data)
        } catch {
            print("my_age_suspension failed: \(error)")
            return nil
        }
    }

    /// 정지 중인 사용자의 가계부 구성을 my_age_suspension에서 다시 읽습니다 (0008, docs/SUSPENSION_GUARDS_PLAN.md §4).
    /// 0008에서는 정지 중이고 가계부가 있으면 my_household가 age_suspended로 실패하므로 정지 화면은 이 값을 먼저 봅니다.
    /// - Returns: "none" | "sole" | "shared". 로그인 안 됨·조회 실패·정지 아님·옛 서버(키 없음)·모르는 값이면 nil
    func suspendedMembership() async -> String? {
        guard SupabaseConfig.isConfigured, auth.isSignedIn else { return nil }
        guard let suspension = await fetchAgeSuspension(), suspension.suspended else { return nil }
        return suspension.membership
    }

    /// 응답 JSON(객체, 또는 한 행짜리 배열) → 정지 상태. 읽을 수 없으면 nil
    private static func decodeAgeSuspension(_ data: Data) -> AgeSuspensionDTO? {
        if SupabaseREST.isNullJSON(data) {
            return nil
        }
        if let state = try? JSONDecoder().decode(AgeSuspensionDTO.self, from: data) {
            return state
        }
        if let rows = try? JSONDecoder().decode([AgeSuspensionDTO].self, from: data) {
            return rows.first
        }
        return nil
    }

    /// 삭제 예정 시각까지 남은 날 (올림, 0 이상). 시각을 읽지 못하면 nil
    private static func daysUntil(_ deleteAfter: String?) -> Int? {
        guard let date = HouseholdInfo.parseTimestamp(deleteAfter) else { return nil }
        let seconds = date.timeIntervalSinceNow
        guard seconds > 0 else { return 0 }
        return Int((seconds / 86_400).rounded(.up))
    }

    /// 연령 상태를 반영합니다. 자녀면 AI 인식 동의도 보호자 기준으로 맞춥니다.
    private func applyAgeStatus(_ state: AgeStatusDTO) {
        ageStatus = state
        if state.isChild {
            aiConsentGranted = state.child?.aiConsent == true
        }
    }

    private func fetchAgeStatus() async throws -> AgeStatusDTO {
        let data = try await rest.rpcRaw("my_age_status")
        guard let state = Self.decodeAgeStatus(data) else {
            throw SupabaseError.decoding("my_age_status")
        }
        return state
    }

    /// 응답 JSON(객체, 또는 한 행짜리 배열) → 연령 상태. 읽을 수 없거나 status가 알 수 없는 값이면 nil
    private static func decodeAgeStatus(_ data: Data) -> AgeStatusDTO? {
        if SupabaseREST.isNullJSON(data) {
            return nil
        }
        var parsed: AgeStatusDTO? = nil
        if let state = try? JSONDecoder().decode(AgeStatusDTO.self, from: data) {
            parsed = state
        } else if let rows = try? JSONDecoder().decode([AgeStatusDTO].self, from: data) {
            parsed = rows.first
        }
        guard let state = parsed, state.isKnownStatus else { return nil }
        return state
    }

    /// 연령 상태(my_age_status)를 다시 읽습니다. 실패하면 그대로 둡니다(던지지 않음).
    func refreshAgeStatus() async {
        guard SupabaseConfig.isConfigured, auth.isSignedIn else { return }
        do {
            let state = try await fetchAgeStatus()
            applyAgeStatus(state)
        } catch {
            print("my_age_status failed: \(error)")
        }
    }

    // MARK: - 요금제 (docs/SUBSCRIPTION_PLAN.md §1-1, T4)

    /// 구독 상태(my_subscription)를 다시 읽어 subscription에 담습니다. 실패하면 이전 값을 두고 subscriptionLoadFailed = true.
    /// AppConfig.paymentsEnabled가 false면 아무 요청도 하지 않습니다(0006 미적용 서버에서도 그대로 동작).
    func refreshSubscription() async {
        guard AppConfig.paymentsEnabled, SupabaseConfig.isConfigured, auth.isSignedIn else { return }
        do {
            let state = try await fetchMySubscription()
            subscription = state
            subscriptionLoadFailed = false
        } catch {
            // 화면이 바뀌어 작업이 취소된 경우는 실패로 표시하지 않습니다.
            if Task.isCancelled { return }
            print("my_subscription failed: \(error)")
            subscriptionLoadFailed = true
        }
    }

    private func fetchMySubscription() async throws -> MySubscriptionDTO {
        let data = try await rest.rpcRaw("my_subscription")
        guard let state = Self.decodeMySubscription(data) else {
            throw SupabaseError.decoding("my_subscription")
        }
        return state
    }

    /// 응답 JSON(객체, 또는 한 행짜리 배열) → 구독 상태. 읽을 수 없거나 plan이 알 수 없는 값이면 nil
    private static func decodeMySubscription(_ data: Data) -> MySubscriptionDTO? {
        if SupabaseREST.isNullJSON(data) {
            return nil
        }
        var parsed: MySubscriptionDTO? = nil
        if let state = try? JSONDecoder().decode(MySubscriptionDTO.self, from: data) {
            parsed = state
        } else if let rows = try? JSONDecoder().decode([MySubscriptionDTO].self, from: data) {
            parsed = rows.first
        }
        guard let state = parsed, state.isKnownPlan else { return nil }
        return state
    }

    /// 구독 상태를 지웁니다(로그아웃·가계부 정리). 값이 이미 비어 있으면 건드리지 않습니다.
    private func clearSubscription() {
        if subscription != nil {
            subscription = nil
        }
        if subscriptionLoadFailed {
            subscriptionLoadFailed = false
        }
    }

    /// my_household를 다시 읽어 household에 담고 돌려줍니다. 가계부가 없으면 nil.
    /// refreshHousehold와 달리 실패를 던져서, 화면이 "가계부가 없음"과 "확인하지 못함"을 구분할 수 있습니다.
    /// - Throws: SupabaseError(.offline 등)
    @discardableResult
    func reloadHousehold() async throws -> HouseholdInfo? {
        try ensureSignedIn()
        let info = try await fetchHousehold()
        household = info
        return info
    }

    /// 만 14세 이상 확인을 서버에 기록합니다 (confirm_age_14_plus, source "ios").
    /// - Throws: SupabaseError (자녀 계정이면 child_not_allowed)
    func confirmAge14Plus() async throws {
        try ensureSignedIn()
        let data = try await rest.rpcRaw("confirm_age_14_plus", params: ConfirmAgeParams(source: "ios"))
        // 만 14세 이상으로 기록되면 7일 정지도 풀립니다(서버: 연령 행이 생기면 정지가 무효).
        ageSuspension = nil
        if let state = Self.decodeAgeStatus(data) {
            applyAgeStatus(state)
        } else if let fresh = try? await fetchAgeStatus() {
            applyAgeStatus(fresh)
        }
    }

    /// 자녀 초대 코드가 쓸 수 있는 코드인지 확인합니다 (`POST /api/child-invite-check`, 로그인 없이).
    /// - Throws: ChildClaimError(서버 오류), SupabaseError(.offline 등)
    func checkChildInvite(code: String) async throws -> Bool {
        guard let url = AppConfig.childInviteCheckURL else { throw ChildClaimError.unavailable }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.timeoutInterval = 20
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.httpBody = try JSONEncoder().encode(ChildInviteCheckRequestDTO(code: code))

        let (data, http) = try await SupabaseREST.perform(request)
        guard (200..<300).contains(http.statusCode) else {
            let errorBody = try? JSONDecoder().decode(ChildClaimErrorDTO.self, from: data)
            throw ChildClaimError.server(status: http.statusCode, code: errorBody?.code, message: errorBody?.error)
        }
        guard let decoded = try? JSONDecoder().decode(ChildInviteCheckResponseDTO.self, from: data) else {
            throw SupabaseError.invalidResponse
        }
        return decoded.valid
    }

    /// 자녀 초대 코드로 가입을 마칩니다 (`POST /api/child-claim`, Bearer).
    /// 서버가 계정을 지웠으면(403 child_invite_required + accountDeleted) 로그아웃(force)과 같은 방식으로 정리하고
    /// 로그인 화면 안내(ageGateNotice)를 남긴 뒤 `.accountDeleted`를 돌려줍니다.
    /// - Parameters:
    ///   - code: 자녀 초대 코드. 코드가 없어요 → nil (deleteIfInvalid와 함께: 기존 계정은 7일 정지, 신규 계정은 삭제)
    ///   - confirmDelete: 코드가 없거나 맞지 않을 때 정말 계속할지. 시트에서 "코드가 없어요"를 확인했거나 정지 기한이 지난 경우에만 true.
    ///     false면 서버가 바꾸지 않고 409 delete_confirm_required를 돌려줍니다(isInvalidCode로 취급).
    ///     기존 계정이면 서버가 7일 정지하고 409 age_suspended {deleteAfter, daysLeft}를 돌려줍니다 → ageSuspension을 담고 시트를 정지 단계로 엶.
    ///   - showNoticeInSheet: 계정이 지워지면 연령 확인 시트에 안내를 보여 줄지
    /// - Throws: ChildClaimError(invalid_code, delete_confirm_required, age_suspended, already_adult 등), SupabaseError(.offline 등)
    @discardableResult
    func claimChildInvite(code: String?, deleteIfInvalid: Bool, confirmDelete: Bool = false, showNoticeInSheet: Bool = false) async throws -> ChildClaimOutcome {
        try ensureSignedIn()
        guard let url = AppConfig.childClaimURL else { throw ChildClaimError.unavailable }
        let token = try await auth.validAccessToken()

        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.timeoutInterval = 40
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
        request.httpBody = try JSONEncoder().encode(
            ChildClaimRequestDTO(code: code, deleteIfInvalid: deleteIfInvalid, confirmDelete: confirmDelete)
        )

        let (data, http) = try await SupabaseREST.perform(request)
        guard (200..<300).contains(http.statusCode) else {
            let errorBody = try? JSONDecoder().decode(ChildClaimErrorDTO.self, from: data)
            if errorBody?.accountDeleted == true {
                // 정지 기한이 지나 지워졌으면(reason suspend_expired, 또는 정지 중이던 계정) 만료 안내를 보여 줍니다.
                let expired = errorBody?.reason == "suspend_expired" || ageSuspension != nil
                await handleAccountDeletedByAgeGate(
                    showInSheet: showNoticeInSheet || isAgeSheetPresented,
                    notice: expired ? AgeGateText.suspendExpiredDeleted : AgeGateText.signupDenied
                )
                return .accountDeleted
            }
            if errorBody?.code == "age_suspended" {
                // 기존 계정이라 서버가 7일 정지함 → 시트를 정지 단계로 엽니다(시트가 ageSuspension을 보고 단계를 바꿈).
                let deleteAfter = errorBody?.deleteAfter
                ageSuspension = AgeSuspensionInfo(
                    deleteAfter: deleteAfter,
                    daysLeft: errorBody?.daysLeft ?? Self.daysUntil(deleteAfter),
                    expired: false,
                    membership: nil
                )
                clearAgeSheetPrefill()
                isAgeSheetPresented = true
            }
            print("child-claim failed: \(http.statusCode) \(errorBody?.code ?? "-")")
            throw ChildClaimError.server(status: http.statusCode, code: errorBody?.code, message: errorBody?.error)
        }
        // 자녀로 가입되면 연령 행이 생겨 7일 정지도 풀립니다.
        ageSuspension = nil
        if let fresh = try? await fetchAgeStatus() {
            applyAgeStatus(fresh)
        }
        return .joined
    }

    /// 보호자 허락이 없어(또는 정지 기한이 지나) 서버가 계정을 지운 뒤: 저장한 선택을 지우고 로그아웃(force)과 같은 정리를 합니다.
    /// - Parameter notice: 로그인 화면과 시트에 보여 줄 안내 (signupDenied 또는 suspendExpiredDeleted)
    private func handleAccountDeletedByAgeGate(showInSheet: Bool, notice: String) async {
        clearStoredAgeGate()
        // 시트가 안내를 바로 보여 주도록 로그아웃 전에 담습니다(signOut은 ageGateNotice를 지우지 않음).
        ageGateNotice = notice
        if showInSheet {
            // signOut 전에 표시해야 시트가 닫히지 않고 안내를 보여 줍니다.
            ageSheetAccountDeleted = true
            isAgeSheetPresented = true
        }
        // 서버 계정은 이미 지워졌으므로 올리지 못한 변경이 있어도 확인 없이 로그아웃합니다.
        _ = await signOut(force: true)
        ageGateNotice = notice
    }

    /// 연령 확인 시트를 닫고, 로그인돼 있으면 가계부 확인·동기화를 이어갑니다.
    func finishAgeSheet() async {
        isAgeSheetPresented = false
        ageSheetAccountDeleted = false
        clearAgeSheetPrefill()
        guard SupabaseConfig.isConfigured, auth.isSignedIn else { return }
        await refreshHousehold()
        await syncNow()
        await refreshAIConsent()
    }

    private func presentChildIntroIfNeeded() {
        if !hasShownChildIntro {
            showsChildIntro = true
        }
    }

    /// 자녀 첫 안내를 봤다고 기록합니다 (다시 띄우지 않음).
    func markChildIntroShown() {
        showsChildIntro = false
        UserDefaults.standard.set(true, forKey: Self.childIntroShownDefaultsKey)
    }

    // MARK: - 동기화

    /// 지금 동기화합니다. 이미 진행 중이면 한 번 더 돌도록 표시하고 그 끝을 기다립니다. (동시 실행 1개)
    func syncNow() async {
        if let running = runningSync {
            rerunRequested = true
            await running.value
            return
        }
        let task = Task<Void, Never> {
            await self.runSyncPasses()
        }
        runningSync = task
        await task.value
    }

    private func runSyncPasses() async {
        var pass = 0
        var again = true
        while again && pass < 3 {
            rerunRequested = false
            pass += 1
            let moreDirty = await performSync()
            // 적용 뒤 새 dirty(반복 생성 등)가 생겼으면 1회 더. 진행 중에 요청이 들어왔어도 1회 더.
            again = rerunRequested || (moreDirty && pass < 2)
        }
        // 대기 없이 바로 비워야 다음 syncNow()가 새로 시작합니다.
        runningSync = nil
    }

    /// 한 회차의 결과
    private enum PassResult {
        /// 끝까지 성공. skipped = 올릴 수 없어 dirty로 남긴 행 수
        case finished(skipped: Int)
        /// 그 사이 가계부가 바뀜 등으로 한 번 더 돌아야 함
        case retry
        /// 설정 없음·로그인 필요·가계부 없음·오류로 멈춤
        case stopped
    }

    /// 한 회차. 반환값: 아직 올릴 dirty 레코드가 남아 있는지
    /// 어떤 경로로 끝나든(설정 없음·로그인 필요·가계부 없음·오류·성공) 반복 처리를 정확히 한 번 합니다.
    /// 가계부에 연결된 기기는 BudgetViewModel.init에서 반복 처리를 건너뛰므로, 여기서 서버 내역을 받은 뒤에 하게 됩니다.
    private func performSync() async -> Bool {
        let result = await performSyncPass()
        viewModel.processRecurringTransactions()
        switch result {
        case .finished(let skipped):
            // 반복 처리로 새 dirty가 생겼으면 runSyncPasses가 1회 더 돌립니다.
            return dirtyRecordCount() > skipped
        case .retry:
            return true
        case .stopped:
            return false
        }
    }

    /// 한 회차의 본체 (반복 처리는 performSync가 끝에 한 번 합니다)
    private func performSyncPass() async -> PassResult {
        guard SupabaseConfig.isConfigured else {
            status = .notConfigured
            return .stopped
        }
        guard auth.isSignedIn else {
            household = nil
            status = .needsLogin
            return .stopped
        }
        // 연령 확인 중이거나 연령 확인 시트가 떠 있거나 7일 정지 중이면 가계부를 받지 않습니다
        // (docs/CHILD_CONSENT_PLAN.md §3, docs/AGE_SUSPENSION_PLAN.md §2-3).
        if ageGateRunning || isAgeSheetPresented || ageSuspension != nil {
            return .stopped
        }

        status = .syncing
        var appliedRemote = false
        do {
            // 0. 스키마 올림 (docs/GROUPS_PLAN.md §5): 이전 버전에서 이미 가계부에 연결된 기기는 그룹 데이터와
            //    분류의 group_id를 받은 적이 없으므로, 올리기 전에 pull(null)을 한 번 더 받아 적용합니다(cursor 유지).
            //    가계부가 없거나 바뀌었으면 건너뜁니다(아래 연결/전환 처리가 전체를 받고 버전을 기록함).
            if storedSchemaVersion < Self.currentSchemaVersion, let linkedID = storedHouseholdID {
                if let full = try await fetchPull(since: nil),
                   full.householdID.lowercased() == linkedID,
                   storedHouseholdID == linkedID {
                    try applyPull(full)
                    appliedRemote = true
                    try fillMissingGroupIDs(from: full.paymentSources)
                    storedSchemaVersion = Self.currentSchemaVersion
                }
            }

            // 1. pull_changes(cursor)
            let cursor = storedCursor
            guard var pull = try await fetchPull(since: cursor) else {
                household = nil
                status = .needsHousehold
                return .stopped
            }
            let householdID = pull.householdID.lowercased()
            guard UUID(uuidString: householdID) != nil else {
                throw SupabaseError.decoding("household_id")
            }

            // 가계부 연결/전환 (docs/SYNC_CONTRACT.md §2 "기존 로컬 데이터 / 계정 전환")
            // - 연결 기록 없음(처음 연결, 또는 로그아웃·나가기 뒤 입력한 내역만 남음): 기기 데이터 전부 dirty → 이 가계부에 병합 업로드
            // - 다른 가계부로 바뀜: 기기 데이터를 지우고 새 가계부를 pull(null)로 받기만 함 (이전 데이터는 올리지 않음)
            let previousID = storedHouseholdID
            if previousID != householdID {
                if previousID == nil {
                    try linkHousehold(householdID)
                } else {
                    switchHousehold(to: householdID)
                }
                if cursor != nil {
                    guard let fresh = try await fetchPull(since: nil) else {
                        household = nil
                        status = .needsHousehold
                        return .stopped
                    }
                    guard fresh.householdID.lowercased() == householdID else {
                        // 그 사이 또 바뀜 → 다음 회차에서 처리
                        status = .idle
                        return .retry
                    }
                    pull = fresh
                }
            } else if !UserDefaults.standard.bool(forKey: Self.everLinkedDefaultsKey) {
                // 이전 버전에서 연결된 기기: 연결 기록만 있고 everLinked가 없음
                UserDefaults.standard.set(true, forKey: Self.everLinkedDefaultsKey)
            }

            if household?.id.lowercased() != householdID {
                await loadHousehold()
            }

            try applyPull(pull)
            appliedRemote = true
            storedCursor = max(0, pull.serverTimeMs - Self.cursorSafetyMarginMs)
            viewModel.fetchData()

            // 2. 묘비 push
            let sentTombstones = try await pushTombstones(householdID: householdID)

            // 3. dirty upsert
            let pushResult = try await pushAllDirty(householdID: householdID)

            // 3-1. 올린 것이 있으면 한 번 더 받습니다. 서버 트리거(LWW)가 더 오래된 쓰기를 조용히 무시했다면
            //      (pull과 push 사이에 다른 기기가 고친 경우) 서버의 이긴 값이 여기서 돌아옵니다. 회차당 1번만.
            if sentTombstones > 0 || pushResult.sent > 0 {
                try await pullAgainAfterPush(householdID: householdID)
            }

            // 4. 다시 읽기 (반복 처리는 performSync가 이어서 함)
            viewModel.fetchData()
            lastSyncedAt = Date()
            status = .idle
            return .finished(skipped: pushResult.skipped)
        } catch {
            if appliedRemote {
                viewModel.fetchData()
            }
            status = mappedStatus(for: error)
            print("Sync failed: \(error)")
            return .stopped
        }
    }

    /// push 직후 한 번 더 pull(cursor)해서 적용합니다. 가계부가 없어졌거나 바뀌었으면 건너뜁니다(다음 회차에서 처리).
    private func pullAgainAfterPush(householdID: String) async throws {
        guard let again = try await fetchPull(since: storedCursor),
              again.householdID.lowercased() == householdID,
              storedHouseholdID == householdID else {
            return
        }
        try applyPull(again)
        storedCursor = max(0, again.serverTimeMs - Self.cursorSafetyMarginMs)
    }

    private func fetchPull(since cursor: Int?) async throws -> PullResponse? {
        let data = try await rest.rpcRaw("pull_changes", params: PullChangesParams(sinceMs: cursor))
        if SupabaseREST.isNullJSON(data) {
            return nil
        }
        return try SupabaseREST.decode(PullResponse.self, from: data)
    }

    /// 연결된 가계부가 없던 기기가 가계부에 연결됨: cursor·묘비 삭제, 기기 데이터 전부 dirty(병합 업로드), 연결 기록 저장
    private func linkHousehold(_ householdID: String) throws {
        storedCursor = nil
        let tombstones = try context.fetch(FetchDescriptor<PendingDeletion>())
        for tombstone in tombstones {
            context.delete(tombstone)
        }
        try context.save()
        viewModel.markAllDirty()
        recordLinkedHousehold(householdID)
    }

    /// 다른 가계부로 전환: 기기의 동기화 대상 데이터·묘비·cursor를 지우고 새 연결 기록 저장 (이전 가계부 데이터는 올리지 않음)
    private func switchHousehold(to householdID: String) {
        viewModel.wipeSyncedData()
        storedCursor = nil
        recordLinkedHousehold(householdID)
    }

    // MARK: 1. 원격 변경 적용

    /// 적용 순서: payment_groups → payment_sources → 기존 나머지 → group_budgets → household_settings
    private func applyPull(_ pull: PullResponse) throws {
        var tombstones = try tombstoneIndex()

        try mergeRows(
            pull.paymentGroups,
            table: SyncTable.paymentGroups,
            key: { (item: PaymentGroup) -> String in item.id.uuidString },
            tombstones: &tombstones,
            create: { SyncMapper.makePaymentGroup(from: $0) },
            update: { SyncMapper.applyPaymentGroup($0, to: $1) }
        )
        try mergeRows(
            pull.paymentSources,
            table: SyncTable.paymentSources,
            key: { (item: PaymentSource) -> String in item.id.uuidString },
            tombstones: &tombstones,
            create: { SyncMapper.makePaymentSource(from: $0) },
            update: { SyncMapper.applyPaymentSource($0, to: $1) }
        )
        try mergeRows(
            pull.categories,
            table: SyncTable.categories,
            key: { (item: CategoryDefinition) -> String in item.id.uuidString },
            tombstones: &tombstones,
            create: { SyncMapper.makeCategory(from: $0) },
            update: { SyncMapper.applyCategory($0, to: $1) }
        )
        try mergeRows(
            pull.monthlyConfigs,
            table: SyncTable.monthlyConfigs,
            key: { (item: MonthlyConfig) -> String in item.yearMonth },
            tombstones: &tombstones,
            create: { SyncMapper.makeMonthlyConfig(from: $0) },
            update: { SyncMapper.applyMonthlyConfig($0, to: $1) }
        )
        try mergeRows(
            pull.savingsAccounts,
            table: SyncTable.savingsAccounts,
            key: { (item: SavingsAccount) -> String in item.id.uuidString },
            tombstones: &tombstones,
            create: { SyncMapper.makeSavingsAccount(from: $0) },
            update: { SyncMapper.applySavingsAccount($0, to: $1) }
        )
        try mergeRows(
            pull.transactions,
            table: SyncTable.transactions,
            key: { (item: Transaction) -> String in item.id.uuidString },
            tombstones: &tombstones,
            create: { SyncMapper.makeTransaction(from: $0) },
            update: { SyncMapper.applyTransaction($0, to: $1) }
        )
        try mergeRows(
            pull.groupBudgets,
            table: SyncTable.groupBudgets,
            key: { (item: GroupBudget) -> String in item.groupID.uuidString.lowercased() + "|" + item.yearMonth },
            tombstones: &tombstones,
            create: { SyncMapper.makeGroupBudget(from: $0) },
            update: { SyncMapper.applyGroupBudget($0, to: $1) }
        )
        try mergeRows(
            pull.householdSettings,
            table: SyncTable.householdSettings,
            key: { (item: HouseholdSetting) -> String in item.settingKey },
            tombstones: &tombstones,
            create: { SyncMapper.makeHouseholdSetting(from: $0) },
            update: { SyncMapper.applyHouseholdSetting($0, to: $1) }
        )

        try context.save()
    }

    /// 스키마 올림 전용: 로컬이 dirty(더 최신)라 덮어쓰지 않은 분류도, 로컬 groupID가 nil이고
    /// 원격 group_id가 있으면 groupID만 채웁니다. (이전 버전은 group_id를 받은 적이 없어 nil로 올리면 소속이 지워짐)
    /// 변경 표시는 하지 않습니다(이미 dirty면 다음 upsert에 채운 값이 함께 올라감).
    private func fillMissingGroupIDs(from rows: [PaymentSourceDTO]) throws {
        var remoteGroupIDs: [String: UUID] = [:]
        for row in rows where !row.deleted {
            if let groupID = SyncMapper.uuid(row.groupID) {
                remoteGroupIDs[row.syncKey.lowercased()] = groupID
            }
        }
        guard !remoteGroupIDs.isEmpty else { return }
        let locals = try context.fetch(FetchDescriptor<PaymentSource>())
        var changed = false
        for item in locals where item.groupID == nil {
            if let groupID = remoteGroupIDs[item.id.uuidString.lowercased()] {
                item.groupID = groupID
                changed = true
            }
        }
        if changed {
            try context.save()
        }
    }

    /// "테이블|소문자 id" → 묘비들
    private func tombstoneIndex() throws -> [String: [PendingDeletion]] {
        let all = try context.fetch(FetchDescriptor<PendingDeletion>())
        var index: [String: [PendingDeletion]] = [:]
        for tombstone in all {
            let key = tombstone.tableName + "|" + tombstone.recordID.lowercased()
            index[key, default: []].append(tombstone)
        }
        return index
    }

    /// 한 테이블의 원격 행을 로컬에 적용합니다.
    /// - 묘비 있는 id: 원격 deleted면 묘비 제거 / 묘비가 원격보다 최신(같음 포함)이면 건너뜀 / 아니면 묘비 버리고 원격 적용
    /// - 원격 deleted: 로컬이 dirty이고 더 최신이면 유지, 아니면 묘비 없이 로컬 삭제
    /// - 그 외: 로컬 없으면 삽입, `!needsSync || 원격 ms > modifiedMs`면 덮어씀
    private func mergeRows<Model: PersistentModel & SyncTrackable, Row: SyncRowDTO>(
        _ rows: [Row],
        table: String,
        key: (Model) -> String,
        tombstones: inout [String: [PendingDeletion]],
        create: (Row) -> Model?,
        update: (Row, Model) -> Bool
    ) throws {
        guard !rows.isEmpty else { return }

        let locals = try context.fetch(FetchDescriptor<Model>())
        var byKey: [String: Model] = [:]
        for item in locals {
            let itemKey = key(item).lowercased()
            if byKey[itemKey] == nil {
                byKey[itemKey] = item
            }
        }

        for row in rows {
            let rowKey = row.syncKey.lowercased()
            if rowKey.isEmpty { continue }
            let tombstoneKey = table + "|" + rowKey

            if let marks = tombstones[tombstoneKey], !marks.isEmpty {
                if row.deleted {
                    // 서버도 이미 삭제됨 → 묘비 필요 없음
                    for mark in marks {
                        context.delete(mark)
                    }
                    tombstones[tombstoneKey] = nil
                    continue
                }
                let latestDeletion = marks.map { $0.deletedMs }.max() ?? 0
                if latestDeletion >= row.clientUpdatedMs {
                    // 로컬 삭제가 더 최신 → 2단계에서 서버에 삭제를 보냄
                    continue
                }
                // 원격 수정이 더 최신 → 묘비 버리고 원격 삽입
                var applied = false
                if let local = byKey[rowKey] {
                    applied = update(row, local)
                } else if let created = create(row) {
                    context.insert(created)
                    byKey[rowKey] = created
                    applied = true
                }
                if applied {
                    for mark in marks {
                        context.delete(mark)
                    }
                    tombstones[tombstoneKey] = nil
                }
                continue
            }

            if row.deleted {
                guard let local = byKey[rowKey] else { continue }
                if local.needsSync && local.modifiedMs > row.clientUpdatedMs {
                    // 로컬 수정이 더 최신 → 유지(3단계에서 다시 올라감)
                    continue
                }
                context.delete(local)
                byKey[rowKey] = nil
                continue
            }

            if let local = byKey[rowKey] {
                if !local.needsSync || row.clientUpdatedMs > local.modifiedMs {
                    _ = update(row, local)
                }
            } else if let created = create(row) {
                context.insert(created)
                byKey[rowKey] = created
            }
        }
    }

    // MARK: 2. 묘비 push

    private static func keyColumn(for table: String) -> String? {
        switch table {
        case SyncTable.transactions, SyncTable.categories, SyncTable.paymentSources, SyncTable.savingsAccounts,
             SyncTable.paymentGroups:
            // group_budgets / household_settings는 행을 지우지 않으므로 묘비가 없습니다.
            return "id"
        case SyncTable.monthlyConfigs:
            return "year_month"
        default:
            return nil
        }
    }

    /// `PATCH /rest/v1/<table>?household_id=eq.H&id=in.(…)` 본문 {deleted: true, client_updated_ms}. 성공한 묘비는 지웁니다.
    /// 반환값: 서버에 보낸 id 수
    @discardableResult
    private func pushTombstones(householdID: String) async throws -> Int {
        let all = try context.fetch(FetchDescriptor<PendingDeletion>())
        guard !all.isEmpty else { return 0 }

        var groups: [String: TombstoneGroup] = [:]
        var seen = Set<String>()
        var garbage: [PendingDeletion] = []
        for tombstone in all {
            guard let column = Self.keyColumn(for: tombstone.tableName) else {
                garbage.append(tombstone)
                continue
            }
            let recordID = tombstone.recordID.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            let isValid: Bool
            if tombstone.tableName == SyncTable.monthlyConfigs {
                isValid = SyncMapper.isValidYearMonth(recordID)
            } else {
                isValid = UUID(uuidString: recordID) != nil
            }
            guard isValid else {
                garbage.append(tombstone)
                continue
            }
            let groupKey = tombstone.tableName + "|" + String(tombstone.deletedMs)
            if seen.contains(groupKey + "|" + recordID) { continue }
            seen.insert(groupKey + "|" + recordID)
            if groups[groupKey] == nil {
                groups[groupKey] = TombstoneGroup(table: tombstone.tableName, column: column, ms: tombstone.deletedMs, ids: [])
            }
            groups[groupKey]?.ids.append(recordID)
        }

        // 보낼 수 없는(잘못된) 묘비는 지웁니다.
        if !garbage.isEmpty {
            for tombstone in garbage {
                context.delete(tombstone)
            }
            try context.save()
        }

        // 값만 복사해 두고 await 뒤에는 모델을 다시 읽습니다.
        let orderedGroups = groups.values.sorted { lhs, rhs in
            lhs.table == rhs.table ? lhs.ms < rhs.ms : lhs.table < rhs.table
        }
        let encoder = JSONEncoder()
        var sentCount = 0
        for group in orderedGroups {
            let body = try encoder.encode(TombstonePatchBody(clientUpdatedMs: group.ms))
            for idChunk in chunked(group.ids, size: Self.tombstoneBatchSize) {
                let query = [
                    URLQueryItem(name: "household_id", value: "eq." + householdID),
                    URLQueryItem(name: group.column, value: "in.(" + idChunk.joined(separator: ",") + ")")
                ]
                try await rest.patch(table: group.table, query: query, body: body)
                sentCount += idChunk.count

                let sent = Set(idChunk)
                let fresh = try context.fetch(FetchDescriptor<PendingDeletion>())
                for tombstone in fresh
                where tombstone.tableName == group.table
                    && tombstone.deletedMs == group.ms
                    && sent.contains(tombstone.recordID.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()) {
                    context.delete(tombstone)
                }
                try context.save()
            }
        }
        return sentCount
    }

    // MARK: 3. dirty upsert

    /// upsert 결과 집계
    private struct PushCount {
        /// 서버에 보낸 행 수
        var sent = 0
        /// 올릴 수 없어 dirty로 남긴 행 수
        var skipped = 0
    }

    /// 여덟 테이블의 dirty 행을 올립니다.
    /// 순서: payment_groups → payment_sources → 기존 나머지 → group_budgets → household_settings
    private func pushAllDirty(householdID: String) async throws -> PushCount {
        let groupsCount = try await pushDirty(
            table: SyncTable.paymentGroups,
            onConflict: "household_id,id",
            key: { (item: PaymentGroup) -> String in item.id.uuidString },
            makeRow: { SyncMapper.paymentGroupDTO(from: $0, householdID: householdID) }
        )
        let sourcesCount = try await pushDirty(
            table: SyncTable.paymentSources,
            onConflict: "household_id,id",
            key: { (item: PaymentSource) -> String in item.id.uuidString },
            makeRow: { SyncMapper.paymentSourceDTO(from: $0, householdID: householdID) }
        )
        let categoriesCount = try await pushDirty(
            table: SyncTable.categories,
            onConflict: "household_id,id",
            key: { (item: CategoryDefinition) -> String in item.id.uuidString },
            makeRow: { SyncMapper.categoryDTO(from: $0, householdID: householdID) }
        )
        let configsCount = try await pushDirty(
            table: SyncTable.monthlyConfigs,
            onConflict: "household_id,year_month",
            key: { (item: MonthlyConfig) -> String in item.yearMonth },
            makeRow: { SyncMapper.monthlyConfigDTO(from: $0, householdID: householdID) }
        )
        let accountsCount = try await pushDirty(
            table: SyncTable.savingsAccounts,
            onConflict: "household_id,id",
            key: { (item: SavingsAccount) -> String in item.id.uuidString },
            makeRow: { SyncMapper.savingsAccountDTO(from: $0, householdID: householdID) }
        )
        let transactionsCount = try await pushDirty(
            table: SyncTable.transactions,
            onConflict: "household_id,id",
            key: { (item: Transaction) -> String in item.id.uuidString },
            makeRow: { SyncMapper.transactionDTO(from: $0, householdID: householdID) }
        )
        let groupBudgetsCount = try await pushDirty(
            table: SyncTable.groupBudgets,
            onConflict: "household_id,group_id,year_month",
            key: { (item: GroupBudget) -> String in item.groupID.uuidString.lowercased() + "|" + item.yearMonth },
            makeRow: { SyncMapper.groupBudgetDTO(from: $0, householdID: householdID) }
        )
        let settingsCount = try await pushDirty(
            table: SyncTable.householdSettings,
            onConflict: "household_id,key",
            key: { (item: HouseholdSetting) -> String in item.settingKey },
            makeRow: { SyncMapper.householdSettingDTO(from: $0, householdID: householdID) }
        )
        let counts = [
            groupsCount, sourcesCount, categoriesCount, configsCount, accountsCount,
            transactionsCount, groupBudgetsCount, settingsCount
        ]
        return PushCount(
            sent: counts.reduce(0) { $0 + $1.sent },
            skipped: counts.reduce(0) { $0 + $1.skipped }
        )
    }

    /// 한 테이블의 dirty 행을 200건씩 upsert. 성공하면 스냅샷 이후 modifiedMs가 그대로인 행만 needsSync = false.
    /// 반환값: 보낸 행 수와 올릴 수 없어 dirty로 남긴 행 수
    private func pushDirty<Model: PersistentModel & SyncTrackable, Row: SyncRowDTO>(
        table: String,
        onConflict: String,
        key: (Model) -> String,
        makeRow: (Model) -> Row?
    ) async throws -> PushCount {
        let locals = try context.fetch(FetchDescriptor<Model>())
        var uploads: [String: PendingUpload<Row>] = [:]
        var order: [String] = []
        var skipped = 0
        for item in locals where item.needsSync {
            let itemKey = key(item).lowercased()
            guard let row = makeRow(item) else {
                skipped += 1
                continue
            }
            if let existing = uploads[itemKey] {
                // 같은 키가 로컬에 둘 이상이면(비정상) 최신 것만 올립니다. 한 요청에 같은 키가 두 번 있으면 서버 오류.
                if item.modifiedMs > existing.ms {
                    uploads[itemKey] = PendingUpload(key: itemKey, ms: item.modifiedMs, row: row)
                }
                skipped += 1
            } else {
                uploads[itemKey] = PendingUpload(key: itemKey, ms: item.modifiedMs, row: row)
                order.append(itemKey)
            }
        }
        guard !order.isEmpty else { return PushCount(sent: 0, skipped: skipped) }

        let encoder = JSONEncoder()
        var sent = 0
        for keyChunk in chunked(order, size: Self.uploadBatchSize) {
            let items = keyChunk.compactMap { uploads[$0] }
            if items.isEmpty { continue }
            let body = try encoder.encode(items.map { $0.row })
            try await rest.upsert(table: table, rows: body, onConflict: onConflict)
            sent += items.count

            // await 동안 사용자가 고쳤을 수 있으므로 다시 읽고, 수정 시각이 그대로인 행만 정리합니다.
            var snapshot: [String: Int] = [:]
            for item in items {
                snapshot[item.key] = item.ms
            }
            let fresh = try context.fetch(FetchDescriptor<Model>())
            for item in fresh where item.needsSync {
                if let sentMs = snapshot[key(item).lowercased()], sentMs == item.modifiedMs {
                    item.needsSync = false
                }
            }
            try context.save()
        }
        return PushCount(sent: sent, skipped: skipped)
    }

    // MARK: 4. dirty 개수

    private func dirtyRecordCount() -> Int {
        dirtyCount(Transaction.self)
            + dirtyCount(CategoryDefinition.self)
            + dirtyCount(PaymentSource.self)
            + dirtyCount(MonthlyConfig.self)
            + dirtyCount(SavingsAccount.self)
            + dirtyCount(PaymentGroup.self)
            + dirtyCount(GroupBudget.self)
            + dirtyCount(HouseholdSetting.self)
    }

    private func dirtyCount<Model: PersistentModel & SyncTrackable>(_ type: Model.Type) -> Int {
        let items = (try? context.fetch(FetchDescriptor<Model>())) ?? []
        return items.filter { $0.needsSync }.count
    }

    private func tombstoneCount() -> Int {
        (try? context.fetchCount(FetchDescriptor<PendingDeletion>())) ?? 0
    }

    // MARK: - 가계부

    /// my_household를 다시 읽습니다. 오류는 status에만 반영하고 던지지 않습니다.
    func refreshHousehold() async {
        guard SupabaseConfig.isConfigured else {
            status = .notConfigured
            return
        }
        guard auth.isSignedIn else {
            household = nil
            status = .needsLogin
            return
        }
        do {
            let info = try await fetchHousehold()
            household = info
            if status == .syncing { return }
            if info == nil {
                status = .needsHousehold
            } else if status == .needsHousehold || status == .needsLogin {
                status = .idle
            }
        } catch {
            if status != .syncing {
                status = mappedStatus(for: error)
            }
        }
    }

    /// 동기화 중 조용히 가계부 정보만 갱신 (오류 무시)
    private func loadHousehold() async {
        if let info = try? await fetchHousehold() {
            household = info
        }
    }

    private func fetchHousehold() async throws -> HouseholdInfo? {
        let data = try await rest.rpcRaw("my_household")
        if SupabaseREST.isNullJSON(data) {
            return nil
        }
        return try SupabaseREST.decode(HouseholdInfo.self, from: data)
    }

    /// 새 가계부를 만들고 동기화합니다. 연결 기록이 없으면 이 기기 데이터를 올리고,
    /// 다른 가계부에 연결돼 있었으면 기기 데이터를 지우고 새 가계부를 받습니다(performSync의 전환 처리).
    /// - Throws: SupabaseError (already_member 등은 한국어 설명)
    func createHousehold(name: String) async throws {
        try ensureSignedIn()
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        let data = try await rest.rpcRaw("create_household", params: CreateHouseholdParams(name: trimmed))
        if !SupabaseREST.isNullJSON(data) {
            household = try? SupabaseREST.decode(HouseholdInfo.self, from: data)
        }
        await syncNow()
        if household == nil {
            await refreshHousehold()
        }
    }

    /// 초대 코드 발급(7일, 이전 코드는 무효). 발급 뒤 가계부 정보도 갱신합니다.
    func createInviteCode() async throws -> String {
        try ensureSignedIn()
        let data = try await rest.rpcRaw("create_invite_code")
        var code = ""
        if let parsed = (try? JSONSerialization.jsonObject(with: data, options: [.fragmentsAllowed])) as? String {
            code = parsed
        } else if let text = String(data: data, encoding: .utf8) {
            code = text.trimmingCharacters(in: CharacterSet(charactersIn: "\" \n\r\t"))
        }
        guard !code.isEmpty, code != "null" else {
            throw SupabaseError.invalidResponse
        }
        await refreshHousehold()
        return code
    }

    /// 초대 코드로 참여하고 동기화합니다. 연결 기록이 없으면 이 기기 데이터를 합치고,
    /// 이미 다른 가계부에 연결돼 있었으면(서버가 소속을 옮김) 기기 데이터를 지우고 새 가계부를 받습니다.
    /// - Throws: SupabaseError (invalid_code → "초대 코드가 올바르지 않아요." 등)
    func joinHousehold(code: String) async throws {
        try ensureSignedIn()
        let normalized = code.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        guard !normalized.isEmpty else {
            throw SupabaseError.server(status: 400, code: nil, message: "invalid_code")
        }
        let data = try await rest.rpcRaw("join_household", params: JoinHouseholdParams(code: normalized))
        if !SupabaseREST.isNullJSON(data) {
            household = try? SupabaseREST.decode(HouseholdInfo.self, from: data)
        }
        await syncNow()
        if household == nil {
            await refreshHousehold()
        }
    }

    /// 가계부에서 나갑니다. (docs/SYNC_CONTRACT.md §2 계정 전환)
    /// 올리지 못한 변경이 있으면 먼저 한 번 동기화를 시도합니다. 그래도 남아 있고 force == false면
    /// 나가지 않고 `.pendingRemains`를 돌려줍니다(로그아웃과 같은 방식: 화면에서 확인 후 force: true로 다시 호출).
    /// 나간 뒤에는 기기의 동기화 대상 데이터·연결 기록·cursor를 지웁니다. 서버 데이터는 다른 구성원을 위해 그대로 남습니다.
    func leaveHousehold(force: Bool = false) async throws -> LeaveOutcome {
        try ensureSignedIn()
        if !force, isLinkedToHousehold, pendingUploadCount > 0 {
            await syncNow()
            let remaining = pendingUploadCount
            if remaining > 0 && isLinkedToHousehold {
                return .pendingRemains(count: remaining, offline: status == .offline)
            }
        }
        _ = try await rest.rpcRaw("leave_household")
        debounceTask?.cancel()
        debounceTask = nil
        // 진행 중인 동기화가 끝난 뒤에 지웁니다.
        await waitForRunningSync()
        if isLinkedToHousehold {
            wipeLocalHouseholdData()
        } else {
            // 이 기기는 아직 그 가계부와 동기화한 적이 없음 → 기기 데이터는 어디에도 올라가지 않았으므로 남깁니다.
            household = nil
            storedCursor = nil
        }
        // 선택 탭(mc.selectedGroupKey)은 나가기 때 지웁니다.
        viewModel.selectGroupTab(BudgetViewModel.allGroupKey)
        status = .needsHousehold
        return .left
    }

    private func ensureSignedIn() throws {
        guard SupabaseConfig.isConfigured else { throw SupabaseError.notConfigured }
        guard auth.isSignedIn else { throw SupabaseError.notSignedIn }
    }

    // MARK: - 오류 → 상태

    private func mappedStatus(for error: Error) -> SyncStatus {
        if let supabaseError = error as? SupabaseError {
            switch supabaseError {
            case .offline:
                return .offline
            case .notSignedIn:
                return .needsLogin
            case .notConfigured:
                return .notConfigured
            case .cancelled:
                return .idle
            default:
                return .error(supabaseError.errorDescription ?? "동기화 중 오류가 났어요.")
            }
        }
        return .error(error.localizedDescription)
    }
}

// MARK: - 계정 삭제 / AI 동의 요청·응답

/// `POST /api/account-delete` 본문 {"confirm": "계정 삭제", "apple": null | {...}} (apple은 nil이어도 null로 씀)
nonisolated struct AccountDeleteRequestDTO: Encodable {
    let confirm: String
    let apple: AccountDeleteAppleDTO?

    enum CodingKeys: String, CodingKey {
        case confirm
        case apple
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(confirm, forKey: .confirm)
        if let apple {
            try container.encode(apple, forKey: .apple)
        } else {
            try container.encodeNil(forKey: .apple)
        }
    }
}

nonisolated struct AccountDeleteAppleDTO: Encodable {
    let client: String
    let authorizationCode: String

    enum CodingKeys: String, CodingKey {
        case client
        case authorizationCode
    }
}

nonisolated struct AccountDeleteResponseDTO: Decodable {
    let ok: Bool?
    let householdDeleted: Bool?
    let appleRevoke: String?

    enum CodingKeys: String, CodingKey {
        case ok
        case householdDeleted
        case appleRevoke
    }
}

nonisolated struct AccountDeleteErrorDTO: Decodable {
    let error: String?
    let code: String?

    enum CodingKeys: String, CodingKey {
        case error
        case code
    }
}

/// set_ai_consent 인자 {p_granted, p_version, p_source}
nonisolated struct AIConsentParams: Encodable {
    let granted: Bool
    let version: Int
    let source: String

    enum CodingKeys: String, CodingKey {
        case granted = "p_granted"
        case version = "p_version"
        case source = "p_source"
    }
}

/// my_ai_consent / set_ai_consent 응답 {granted, version, granted_at}
nonisolated struct AIConsentStateDTO: Decodable {
    let granted: Bool
    let version: Int?
    let grantedAt: String?

    enum CodingKeys: String, CodingKey {
        case granted
        case version
        case grantedAt = "granted_at"
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        granted = ((try? container.decodeIfPresent(Bool.self, forKey: .granted)) ?? nil) ?? false
        version = container.flexibleInt(forKey: .version)
        grantedAt = (try? container.decodeIfPresent(String.self, forKey: .grantedAt)) ?? nil
    }
}

// MARK: - 만 14세 확인 / 자녀 초대 (docs/CHILD_CONSENT_PLAN.md §1~3)

/// 연령 확인·자녀 화면 문구 (docs/CHILD_CONSENT_PLAN.md §3, 웹과 같은 문구)
nonisolated enum AgeGateText {
    static let question = "만 14세 이상인가요?"
    static let adultChoice = "네, 만 14세 이상이에요"
    static let childChoice = "아니요, 만 14세 미만이에요"
    static let childGuideTitle = "보호자에게 초대를 요청하세요"
    static let childGuideBody = "엄마나 아빠 같은 보호자가 먼저 허락해야 쓸 수 있어요. 보호자에게 받은 자녀 초대 코드 10자리를 적어 주세요."
    static let codeMismatch = "코드가 맞지 않아요. 보호자에게 다시 물어봐 주세요."
    static let signupDenied = "보호자의 허락이 필요해서 가입하지 못했어요. 내 정보는 저장하지 않았어요."
    /// 연령 질문 아래 선택 안내 (로그인 화면·연령 확인 시트에 항상 보임, docs/AGE_SUSPENSION_PLAN.md §2-3)
    static let selectionHint = "만 14세 미만을 고르면 보호자에게 받은 초대 코드가 있어야 쓸 수 있어요."
    /// 기존 사용자 연령 확인 시트 안내
    static let existingUserIntro = "처음 한 번만 물어봐요. 만 14세 미만인데 보호자 초대 코드가 없으면 가계부를 7일 동안 멈춰요. 그 안에 풀지 않으면 계정을 지워요."
    /// "코드가 없어요" 확인 창 (1회 확인)
    static let noCodeConfirmTitle = "코드 없이 계속할까요?"
    static let noCodeConfirmBody = "보호자 허락이 없으면 쓸 수 없어요. 쓰던 가계부는 7일 동안 멈춰 두고 지우지 않아요. 7일 안에 나이를 다시 고르거나 보호자 초대 코드를 넣으면 다시 쓸 수 있어요. 그대로 7일이 지나면 계정을 지워요. 방금 가입해서 쓰던 내용이 없는 계정은 바로 지워요."
    static let noCodeConfirmButton = "확인했어요"
    /// 7일 정지 화면
    static let suspendedTitle = "나이 확인이 필요해요"
    static let suspendedBody = "만 14세 미만이라고 답해서 가계부를 잠시 멈췄어요. 내역은 지우지 않고 그대로 두었어요. 멈춘 동안에는 가계부를 보거나 고칠 수 없어요."
    static let suspendedAdultButton = "잘못 눌렀어요, 만 14세 이상이에요"
    static let suspendedCodeButton = "보호자 초대 코드 넣기"
    static let suspendedSignOutButton = "로그아웃"
    /// 서버 409 age_suspended 문구 (서버가 문구를 주지 않았을 때)
    static let suspendedServerMessage = "나이 확인이 필요해서 가계부를 7일 동안 멈췄어요. 그 안에 나이를 다시 고르거나 보호자 초대 코드를 넣어 주세요."
    /// 정지 기한이 지나 계정을 지운 뒤 로그인 화면 안내
    static let suspendExpiredDeleted = "나이 확인 기간 7일이 지나서 계정을 지웠어요."

    /// 정지 화면의 남은 날: 0이면 "오늘 삭제돼요"
    static func suspendedDaysLeft(_ days: Int) -> String {
        days <= 0 ? "오늘 삭제돼요" : "\(days)일 뒤 삭제돼요"
    }

    /// 가계부가 있는 사용자가 자녀 초대 코드로 보호자의 가계부로 옮기기 전 확인
    static let moveToGuardianTitle = "보호자의 가계부로 옮길까요?"
    static let moveToGuardianSole = "지금 가계부에 혼자라 보호자의 가계부로 옮기면 이 가계부와 모든 내역이 서버에서 삭제되고 되돌릴 수 없어요."
    static let moveToGuardianShared = "보호자의 가계부로 옮겨요. 지금 가계부와 내역은 남은 가족에게 그대로 남아요."
    /// 가계부 구성을 확인하지 못했을 때 (정지 중 my_household 실패 등, 웹 CLAIM_MOVE_UNKNOWN_MESSAGE와 같은 문구)
    static let moveToGuardianUnknown = "보호자의 가계부로 옮겨요. 지금 가계부에 혼자라면 이 가계부와 모든 내역이 서버에서 삭제되고 되돌릴 수 없어요."
    static let moveToGuardianButton = "옮기기"
    /// 이 기기의 내역(가계부에 연결되지 않음)이 보호자의 가계부에 합쳐짐
    static func localRecordsMergeIntoGuardian(_ count: Int) -> String {
        "이 기기의 내역 \(count)건이 보호자의 가계부에 합쳐져요."
    }
    /// 자녀 계정: 만 14세가 돼 직접 확인
    static let selfConfirmButton = "만 14세가 됐어요"
    static let selfConfirmFooter = "직접 확인하면 일반 계정으로 바뀌어요."
    static let selfConfirmTitle = "만 14세가 됐나요?"
    static let deleteMyAccount = "내 계정 지우기"
    static let childIntro = "보호자가 허락해서 가계부를 쓸 수 있어요. 내 이메일과 이름, 내가 적은 가계부 내용을 저장해요. 그만 쓰고 싶으면 보호자에게 말하거나 설정에서 계정을 지울 수 있어요."
    static let childAIByGuardian = "AI 영수증 인식은 보호자가 정해요"
    static let guardianChildrenFooter = "자녀 추가와 동의 관리는 웹에서 할 수 있어요."
    static let guardianHasChildren = "자녀 계정을 먼저 정리해 주세요. 웹의 설정 → 자녀 계정에서 할 수 있어요."
}

/// child-claim 결과
nonisolated enum ChildClaimOutcome: Equatable {
    /// 가계부 구성원으로 추가됨
    case joined
    /// 보호자 허락이 없어 서버가 계정을 지움 (이미 로그아웃·정리함)
    case accountDeleted
}

/// 자녀 초대 확인·가입 오류. 설명은 화면에 그대로 보여 줄 수 있는 한국어입니다.
nonisolated enum ChildClaimError: LocalizedError, Equatable {
    /// 서버가 2xx가 아닌 응답을 줌 (code: invalid_code, expired_code, already_adult, rate_limited, claim_unavailable, check_unavailable, claim_failed ...)
    case server(status: Int, code: String?, message: String?)
    /// 요청 주소를 만들 수 없음
    case unavailable

    var serverCode: String? {
        if case let .server(_, code, _) = self {
            return code
        }
        return nil
    }

    /// 코드가 맞지 않거나 만료됨, 또는 가계부 구성원이라 지우기 전 확인이 필요함(409 delete_confirm_required). 계정은 지워지지 않음
    var isInvalidCode: Bool {
        serverCode == "invalid_code" || serverCode == "expired_code" || serverCode == "delete_confirm_required"
    }

    /// 이미 만 14세 이상으로 확인된 계정
    var isAlreadyAdult: Bool {
        serverCode == "already_adult"
    }

    /// 기존 계정이라 서버가 7일 정지함(409 age_suspended). 계정은 지워지지 않음
    var isAgeSuspended: Bool {
        serverCode == "age_suspended"
    }

    var errorDescription: String? {
        switch self {
        case .unavailable:
            return "지금은 코드를 확인할 수 없어요. 잠시 후 다시 시도해 주세요."
        case .server(let status, let code, let message):
            switch code ?? "" {
            case "invalid_code", "expired_code", "delete_confirm_required":
                return AgeGateText.codeMismatch
            case "already_adult":
                let detail = (message ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
                return detail.isEmpty ? "만 14세 이상으로 확인된 계정이에요. 자녀 초대 코드는 쓸 수 없어요." : detail
            case "age_suspended":
                let detail = (message ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
                return detail.isEmpty ? AgeGateText.suspendedServerMessage : detail
            case "unauthorized":
                return "로그인이 만료됐어요. 다시 로그인한 뒤 시도해 주세요."
            case "rate_limited":
                return "요청이 너무 잦아요. 잠시 후 다시 시도해 주세요."
            case "check_unavailable", "claim_unavailable", "auth_unavailable":
                return "지금은 코드를 확인할 수 없어요. 잠시 후 다시 시도해 주세요."
            case "claim_failed":
                return "가입을 마치지 못했어요. 잠시 후 다시 시도해 주세요."
            default:
                if status == 401 {
                    return "로그인이 만료됐어요. 다시 로그인한 뒤 시도해 주세요."
                }
                let detail = (message ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
                return detail.isEmpty ? "코드를 확인하지 못했어요. (오류 \(status))" : detail
            }
        }
    }
}

/// my_age_status / confirm_age_14_plus 응답 {status, confirmed_at, can_self_confirm, child: null | {ai_consent}}
nonisolated struct AgeStatusDTO: Decodable, Equatable {
    /// "unknown" | "adult" | "child" (소문자로 정리)
    let status: String
    let confirmedAt: String?
    let canSelfConfirm: Bool
    let child: AgeStatusChildDTO?

    var isAdult: Bool {
        status == "adult"
    }

    var isChild: Bool {
        status == "child"
    }

    var isKnownStatus: Bool {
        status == "unknown" || status == "adult" || status == "child"
    }

    enum CodingKeys: String, CodingKey {
        case status
        case confirmedAt = "confirmed_at"
        case canSelfConfirm = "can_self_confirm"
        case child
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        let rawStatus = ((try? container.decodeIfPresent(String.self, forKey: .status)) ?? nil) ?? ""
        status = rawStatus.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        confirmedAt = (try? container.decodeIfPresent(String.self, forKey: .confirmedAt)) ?? nil
        canSelfConfirm = container.flexibleBool(forKey: .canSelfConfirm) ?? false
        child = (try? container.decodeIfPresent(AgeStatusChildDTO.self, forKey: .child)) ?? nil
    }
}

/// my_age_status의 child {ai_consent}
nonisolated struct AgeStatusChildDTO: Decodable, Equatable {
    /// 보호자가 자녀의 AI 영수증 인식에 동의했는지
    let aiConsent: Bool

    enum CodingKeys: String, CodingKey {
        case aiConsent = "ai_consent"
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        aiConsent = container.flexibleBool(forKey: .aiConsent) ?? false
    }
}

/// my_age_suspension 응답 {suspended, suspended_at, delete_after, days_left, expired} (docs/AGE_SUSPENSION_PLAN.md §2-1).
/// 빠지거나 읽을 수 없는 값은 정지 아님 쪽으로 읽습니다(suspended·expired → false, 나머지 → nil).
nonisolated struct AgeSuspensionDTO: Decodable, Equatable {
    let suspended: Bool
    /// UTC ISO 문자열 그대로
    let suspendedAt: String?
    /// 삭제 예정 시각 (UTC ISO 문자열 그대로)
    let deleteAfter: String?
    /// 남은 날 (서버가 올림, 0 이상)
    let daysLeft: Int?
    /// 기한이 지났는지
    let expired: Bool
    /// 정지 중일 때 가계부 구성 (0008, docs/SUSPENSION_GUARDS_PLAN.md §1): "none" | "sole" | "shared".
    /// 옛 서버가 키를 빼거나 모르는 값이면 nil(모름)
    let membership: String?

    enum CodingKeys: String, CodingKey {
        case suspended
        case suspendedAt = "suspended_at"
        case deleteAfter = "delete_after"
        case daysLeft = "days_left"
        case expired
        case membership
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        suspended = container.flexibleBool(forKey: .suspended) ?? false
        suspendedAt = container.optionalString(forKey: .suspendedAt)
        deleteAfter = container.optionalString(forKey: .deleteAfter)
        if let days = container.flexibleInt(forKey: .daysLeft) {
            daysLeft = max(0, days)
        } else {
            daysLeft = nil
        }
        expired = container.flexibleBool(forKey: .expired) ?? false
        membership = AgeSuspensionDTO.normalizedMembership(container.optionalString(forKey: .membership))
    }

    /// "none" | "sole" | "shared"만 받고 나머지는 nil
    static func normalizedMembership(_ raw: String?) -> String? {
        guard let raw else { return nil }
        let value = raw.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        switch value {
        case "none", "sole", "shared":
            return value
        default:
            return nil
        }
    }
}

/// 화면에 보여 줄 7일 정지 상태 (my_age_suspension 또는 child-claim 409 age_suspended에서 만듦)
nonisolated struct AgeSuspensionInfo: Equatable, Sendable {
    /// 삭제 예정 시각 (UTC ISO 문자열 그대로) | nil
    let deleteAfter: String?
    /// 남은 날 (0 이상) | nil = 모름
    let daysLeft: Int?
    /// 기한이 지났는지
    let expired: Bool
    /// 가계부 구성 "none" | "sole" | "shared" | nil = 모름 (만들 때의 값. 코드 입력 때는 suspendedMembership()으로 다시 읽음)
    let membership: String?

    /// "N일 뒤 삭제돼요" / "오늘 삭제돼요". 남은 날을 모르면 nil
    var daysLeftText: String? {
        guard let daysLeft else { return nil }
        return AgeGateText.suspendedDaysLeft(daysLeft)
    }
}

// MARK: - 요금제 (docs/SUBSCRIPTION_PLAN.md §1-1, §1-6)

/// 요금제 화면 문구 (docs/SUBSCRIPTION_PLAN.md §1-6, web/src/billing/plans.ts와 같은 문구)
nonisolated enum PlanText {
    static let statusFree = "무료 이용 중"
    static let statusPending = "결제 확인 중"
    /// 날짜를 읽지 못했을 때
    static let statusPlusNoDate = "플러스 이용 중"
    /// 날짜를 읽지 못했을 때
    static let statusCancelNoDate = "해지 예약됨"
    /// my_subscription 조회 실패 (iOS 전용 문구)
    static let loadFailed = "요금제를 확인하지 못했어요."

    static func statusPlus(_ date: String) -> String {
        "플러스 이용 중 · \(date)까지"
    }

    static func statusCancelScheduled(_ date: String) -> String {
        "해지 예약됨 · \(date)까지 이용"
    }
}

/// my_subscription 응답 {plan, status, entitled, billing_period, period_end, cancel_at_period_end, source, is_purchaser}.
/// 가계부나 구독 행이 없으면 서버가 free/none을 돌려줍니다.
nonisolated struct MySubscriptionDTO: Decodable, Equatable {
    /// "free" | "plus" (이용 중이 아니면 free로 정리)
    let plan: String
    /// "none" | "active" | "grace" | "past_due" | "canceled" | "expired" (모르는 값은 none)
    let status: String
    /// 지금 플러스를 쓸 수 있는지 (active·grace이고 기간이 남음)
    let entitled: Bool
    /// "monthly" | "yearly" | nil
    let billingPeriod: String?
    /// 이용 기간 끝 (UTC ISO 문자열 그대로) | nil
    let periodEnd: String?
    let cancelAtPeriodEnd: Bool
    let source: String?
    let isPurchaser: Bool
    /// 서버 plan이 free/plus 중 하나였는지 (아니면 응답을 버림)
    let isKnownPlan: Bool

    enum CodingKeys: String, CodingKey {
        case plan
        case status
        case entitled
        case billingPeriod = "billing_period"
        case periodEnd = "period_end"
        case cancelAtPeriodEnd = "cancel_at_period_end"
        case source
        case isPurchaser = "is_purchaser"
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        let rawPlan = (container.optionalString(forKey: .plan) ?? "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .lowercased()
        let rawStatus = (container.optionalString(forKey: .status) ?? "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .lowercased()
        let rawPeriod = container.optionalString(forKey: .billingPeriod)
        let rawEnd = container.optionalString(forKey: .periodEnd)
        let isEntitled = container.flexibleBool(forKey: .entitled) ?? false

        isKnownPlan = rawPlan == "free" || rawPlan == "plus"
        entitled = isEntitled
        plan = isEntitled ? rawPlan : "free"
        let knownStatuses = ["none", "active", "grace", "past_due", "canceled", "expired"]
        status = knownStatuses.contains(rawStatus) ? rawStatus : "none"
        billingPeriod = (rawPeriod == "monthly" || rawPeriod == "yearly") ? rawPeriod : nil
        if let rawEnd, !rawEnd.isEmpty {
            periodEnd = rawEnd
        } else {
            periodEnd = nil
        }
        cancelAtPeriodEnd = container.flexibleBool(forKey: .cancelAtPeriodEnd) ?? false
        source = container.optionalString(forKey: .source)
        isPurchaser = container.flexibleBool(forKey: .isPurchaser) ?? false
    }

    /// 상태 한 줄 (web planStatusText와 같은 규칙).
    /// 이용 중 아님 → 무료 이용 중 / 해지 예약 → 해지 예약됨 · 날짜까지 이용 / grace → 결제 확인 중 / 그 밖 → 플러스 이용 중 · 날짜까지
    var statusText: String {
        guard entitled else { return PlanText.statusFree }
        let date = Self.formatPeriodEnd(periodEnd)
        if cancelAtPeriodEnd {
            if let date {
                return PlanText.statusCancelScheduled(date)
            }
            return PlanText.statusCancelNoDate
        }
        if status == "grace" {
            return PlanText.statusPending
        }
        if let date {
            return PlanText.statusPlus(date)
        }
        return PlanText.statusPlusNoDate
    }

    /// UTC ISO 시각 → KST 기준 "YYYY.MM.DD"(웹과 같은 규칙). 읽지 못하면 nil
    static func formatPeriodEnd(_ value: String?) -> String? {
        guard let date = HouseholdInfo.parseTimestamp(value) else { return nil }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "Asia/Seoul") ?? .current
        let parts = calendar.dateComponents([.year, .month, .day], from: date)
        guard let year = parts.year, let month = parts.month, let day = parts.day else { return nil }
        let monthText = month < 10 ? "0\(month)" : "\(month)"
        let dayText = day < 10 ? "0\(day)" : "\(day)"
        return "\(year).\(monthText).\(dayText)"
    }
}

/// confirm_age_14_plus 인자 {p_source}
nonisolated struct ConfirmAgeParams: Encodable {
    let source: String

    enum CodingKeys: String, CodingKey {
        case source = "p_source"
    }
}

/// `POST /api/child-invite-check` 본문 {code}
nonisolated struct ChildInviteCheckRequestDTO: Encodable {
    let code: String

    enum CodingKeys: String, CodingKey {
        case code
    }
}

/// `POST /api/child-invite-check` 응답 {valid}
nonisolated struct ChildInviteCheckResponseDTO: Decodable {
    let valid: Bool

    enum CodingKeys: String, CodingKey {
        case valid
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        valid = container.flexibleBool(forKey: .valid) ?? false
    }
}

/// `POST /api/child-claim` 본문 {code: string | null, deleteIfInvalid, confirmDelete?} (code가 nil이어도 null로 씀)
/// confirmDelete는 true일 때만 씁니다("코드가 없어요"를 두 번 확인한 경우).
nonisolated struct ChildClaimRequestDTO: Encodable {
    let code: String?
    let deleteIfInvalid: Bool
    let confirmDelete: Bool

    init(code: String?, deleteIfInvalid: Bool, confirmDelete: Bool = false) {
        self.code = code
        self.deleteIfInvalid = deleteIfInvalid
        self.confirmDelete = confirmDelete
    }

    enum CodingKeys: String, CodingKey {
        case code
        case deleteIfInvalid
        case confirmDelete
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        if let code {
            try container.encode(code, forKey: .code)
        } else {
            try container.encodeNil(forKey: .code)
        }
        try container.encode(deleteIfInvalid, forKey: .deleteIfInvalid)
        if confirmDelete {
            try container.encode(true, forKey: .confirmDelete)
        }
    }
}

/// child-invite-check / child-claim 오류 본문 {error, code, accountDeleted?, retryable?, reason?, suspended?, deleteAfter?, daysLeft?}
/// (reason: 'suspend_expired' = 정지 기한이 지나 지움, suspended·deleteAfter·daysLeft: 409 age_suspended)
nonisolated struct ChildClaimErrorDTO: Decodable {
    let error: String?
    let code: String?
    let accountDeleted: Bool?
    let retryable: Bool?
    let reason: String?
    let suspended: Bool?
    let deleteAfter: String?
    let daysLeft: Int?

    enum CodingKeys: String, CodingKey {
        case error
        case code
        case accountDeleted
        case retryable
        case reason
        case suspended
        case deleteAfter
        case daysLeft
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        error = (try? container.decodeIfPresent(String.self, forKey: .error)) ?? nil
        code = (try? container.decodeIfPresent(String.self, forKey: .code)) ?? nil
        accountDeleted = container.flexibleBool(forKey: .accountDeleted)
        retryable = container.flexibleBool(forKey: .retryable)
        reason = container.optionalString(forKey: .reason)
        suspended = container.flexibleBool(forKey: .suspended)
        deleteAfter = container.optionalString(forKey: .deleteAfter)
        if let days = container.flexibleInt(forKey: .daysLeft) {
            daysLeft = max(0, days)
        } else {
            daysLeft = nil
        }
    }
}
