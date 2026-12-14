import Foundation
import SwiftData
import SwiftUI
import Observation

private struct BackupTransaction: Codable {
    let id: UUID
    let date: Date
    let type: String
    let amount: Double
    /// 카테고리 키: 기본 카테고리 rawValue 또는 "custom:<uuid 소문자>"
    let category: String
    let memo: String
    let isRecurring: Bool
    // 이전 버전 백업 파일에는 없을 수 있으므로 Optional
    let isAppliedRecurring: Bool?
    let paymentSourceID: UUID?
    let recurringSeriesID: UUID?
}

private struct BackupCategory: Codable {
    let name: String
    let iconName: String
    let kind: String
    // 이전 버전 백업 파일에는 없을 수 있으므로 Optional
    let id: UUID?
    let colorHex: String?
}

private struct BackupSavingsAccount: Codable {
    let name: String
    let kind: String
    let amount: Double
    // 이전 버전 백업 파일에는 없을 수 있으므로 Optional
    let id: UUID?
}

private struct BackupPaymentSource: Codable {
    let id: UUID
    let name: String
    let colorHex: String?
    let sortOrder: Int?
    // 이전 버전 백업 파일에는 없을 수 있으므로 Optional. 파일에 paymentGroups 키가 있을 때만 적용합니다.
    let groupID: UUID?
}

private struct BackupPaymentGroup: Codable {
    let id: UUID
    let name: String
    let colorHex: String?
    let sortOrder: Int?
    let defaultBudget: Double?
}

private struct BackupGroupBudget: Codable {
    let groupID: UUID
    let yearMonth: String
    /// 내보낼 때는 null 행을 쓰지 않습니다. 읽을 때 null이면 건너뜁니다.
    let budget: Double?
}

private struct BackupHouseholdSetting: Codable {
    let key: String
    let value: String
}

private struct BackupSettings: Codable {
    let theme: String
    let notificationsEnabled: Bool
    let notificationTime: Date
    let fontName: String
    let calendarStartWeekday: Int
    let showYearlyTotal: Bool
    /// 상단 색상 (기기 설정). 이전 백업에는 없을 수 있어 Optional. 웹 백업도 같은 키·값을 쓴다.
    /// 모르는 값은 복원할 때 basic으로 되돌린다.
    var headerColor: String? = nil
    /// 옛 숫자 글꼴 (웹과 같은 키·값). 2026-12 글꼴 합치기 뒤로는 fontName 하나가 글자·숫자를 정하고,
    /// 내보낼 때는 옛 클라이언트용으로 직접 만든 글꼴이면 그 키(dongle 등), 아니면 followText를 쓴다.
    /// 복원할 때는 FontMerge.merge(fontName, numberFont)로 새 글꼴을 정한다.
    var numberFont: String? = nil
    /// 첫 화면 구성 (기기 설정, 웹과 같은 키·값). 이전 백업에는 없다. 모르거나 깨진 값은 처음 값으로 되돌린다.
    var homeLayout: String? = nil
    var homeBlockOrder: String? = nil
    var homeShowIncome: Bool? = nil
    var homeShowExpense: Bool? = nil
    var homeShowMonthlyTotal: Bool? = nil
    var homeShowBudgetBar: Bool? = nil
    var homeShowSourceChips: Bool? = nil
    var homeShowDayAmounts: Bool? = nil
    var homeShowSpendCircles: Bool? = nil
    var homeLastPreset: String? = nil
}

private struct BackupMonthlyConfig: Codable {
    let yearMonth: String
    let salaryDay: Date
    let budget: Double
}

private struct BackupPayload: Codable {
    let transactions: [BackupTransaction]
    let categories: [BackupCategory]
    let savingsAccounts: [BackupSavingsAccount]
    let settings: BackupSettings?
    // 이전 버전 백업 파일에는 없을 수 있으므로 Optional
    let monthlyConfigs: [BackupMonthlyConfig]?
    let paymentSources: [BackupPaymentSource]?
    let paymentGroups: [BackupPaymentGroup]?
    let groupBudgets: [BackupGroupBudget]?
    let householdSettings: [BackupHouseholdSetting]?
}

/// 여러 건을 한 번에 저장할 때 사용하는 입력값
public struct TransactionDraft {
    public var date: Date
    public var type: TransactionType
    public var amount: Double
    public var category: CategoryType
    public var memo: String
    public var photoData: Data?
    public var isRecurring: Bool
    /// 사용자 카테고리 등 카테고리 키를 직접 지정할 때 (nil이면 category의 rawValue)
    public var categoryKey: String?
    public var paymentSourceID: UUID?

    public init(
        date: Date,
        type: TransactionType,
        amount: Double,
        category: CategoryType,
        memo: String,
        photoData: Data? = nil,
        isRecurring: Bool = false,
        categoryKey: String? = nil,
        paymentSourceID: UUID? = nil
    ) {
        self.date = date
        self.type = type
        self.amount = amount
        self.category = category
        self.memo = memo
        self.photoData = photoData
        self.isRecurring = isRecurring
        self.categoryKey = categoryKey
        self.paymentSourceID = paymentSourceID
    }
}

/// 저장된 월별 설정(없으면 기본값)을 DB에 쓰지 않고 읽기만 한 결과
public struct MonthlyBudgetInfo {
    public let budget: Double
    public let salaryDayNumber: Int
}

/// 정산 기간 기준 예산 사용 현황
public struct BudgetStatus {
    public let budget: Double
    public let spent: Double

    /// 0.0 = 0%, 1.0 = 100% (예산이 0 이하이면 0)
    public var progress: Double {
        budget > 0 ? spent / budget : 0
    }

    public var remaining: Double {
        budget - spent
    }
}

/// 하루 단위 수입/지출 합계
public struct DailyTotal {
    public var income: Double = 0
    public var expense: Double = 0
}

/// 계산 대상 내역 범위.
/// - all: 모든 내역 (목록·그래프 화면)
/// - filtered: 결제수단 필터에서 숨기지 않은 내역만 (달력 셀, 대시보드, 메인 선택일 목록)
public enum TransactionScope {
    case all
    case filtered
}

/// 예산 기간 기준 (가계부 공유 설정 `budget_period_basis`). 전체 예산·그룹 예산 공통.
/// - salary: 월급날 기준 정산 기간 (기본)
/// - calendar: 대상 날짜 달의 1일 ~ 말일
nonisolated public enum BudgetPeriodBasis: String, CaseIterable, Identifiable {
    case salary
    case calendar

    public var id: String { rawValue }

    /// 화면 표시용
    public var label: String {
        switch self {
        case .salary: return "월급날 기준"
        case .calendar: return "달력 한 달"
        }
    }
}

@Observable
public final class BudgetViewModel {
    private var modelContext: ModelContext

    // 월별 설정이 없을 때 사용하는 기본값
    public static let defaultBudget: Double = 1_000_000
    public static let defaultSalaryDay: Int = 25
    // 반복 내역 따라잡기 안전 한도 (무한 루프 방지)
    private static let maxRecurringCatchUpMonths = 600

    // UserDefaults 키 (기기 로컬)
    public static let hiddenPaymentSourceKeysDefaultsKey = "mc.hiddenPaymentSourceKeys"
    public static let lastPaymentSourceIDDefaultsKey = "mc.lastPaymentSourceID"
    public static let syncHouseholdIDDefaultsKey = "mc.sync.householdID"
    /// 결제수단 미지정 필터 키
    public static let unassignedPaymentSourceKey = "unassigned"
    /// 기기별 선택 탭 ("all" 또는 소문자 그룹 uuid)
    public static let selectedGroupKeyDefaultsKey = "mc.selectedGroupKey"
    /// [전체] 탭 키
    public static let allGroupKey = "all"
    /// 가계부 공유 설정 키: 예산 기간 기준
    public static let budgetPeriodBasisSettingKey = "budget_period_basis"
    /// 가계부 공유 설정 키: '그룹 없는 지출' 월 예산 (원 단위 정수 문자열, 없거나 잘못된 값 = 0)
    public static let ungroupedBudgetSettingKey = "ungrouped_budget"

    // InMemory or Real database sync properties
    public var transactions: [Transaction] = []
    public var monthlyConfigs: [MonthlyConfig] = []
    /// 사용자 카테고리 (sortOrder, 이름순)
    public var categories: [CategoryDefinition] = []
    /// 결제수단(분류) (sortOrder, 이름순). 화면 표시 순서는 displayOrderedPaymentSources
    public var paymentSources: [PaymentSource] = []
    public var savingsAccounts: [SavingsAccount] = []
    public var userSettings: UserSettings?
    /// 그룹 (sortOrder, 이름순)
    public var paymentGroups: [PaymentGroup] = []
    /// 그룹 달별 예산 지정 (budget == nil이면 지정 없음)
    public var groupBudgets: [GroupBudget] = []
    /// 가계부 공유 설정 (key-value)
    public var householdSettings: [HouseholdSetting] = []

    /// 결제수단 필터에서 숨긴 키 집합 (소문자 uuid 또는 "unassigned"). 비어 있으면 전부 표시.
    /// 기기에 하나만 있으며 탭과 무관합니다(탭은 어떤 칩이 보이는지만 정함).
    public private(set) var hiddenPaymentSourceKeys: Set<String> = []

    /// 저장된 선택 탭 값 그대로 (없는 그룹일 수 있음). 화면에서는 selectedGroupKey를 쓰세요.
    private var storedSelectedGroupKey: String = "all"

    /// 로컬 데이터가 VM을 통해 바뀐 뒤 호출됩니다. (SyncService가 디바운스 동기화에 사용)
    @ObservationIgnored public var onLocalChange: (() -> Void)?

    /// SyncService가 원격 변경을 적용할 때 사용하는 컨텍스트
    public var context: ModelContext {
        modelContext
    }

    public var resolvedColorScheme: ColorScheme? {
        userSettings?.theme.colorScheme
    }

    public var theme: AppTheme {
        userSettings?.theme ?? .system
    }

    // UI Selected States
    public var currentDate: Date = Date()
    public var selectedDate: Date = Date()

    public init(modelContext: ModelContext) {
        self.modelContext = modelContext
        self.hiddenPaymentSourceKeys = Set(UserDefaults.standard.stringArray(forKey: Self.hiddenPaymentSourceKeysDefaultsKey) ?? [])
        self.storedSelectedGroupKey = UserDefaults.standard.string(forKey: Self.selectedGroupKeyDefaultsKey)?.lowercased() ?? Self.allGroupKey
        #if DEBUG
        UUID.v5SelfCheck()
        #endif
        fetchData()
        Theme.activeTheme = userSettings?.theme ?? .system
        // 가계부에 연결된 기기는 서버의 최신 내역을 받은 뒤(SyncService.performSync 끝) 반복 처리를 합니다.
        // 받기 전에 오래된 로컬 데이터로 반복 회차를 만들면 웹에서 고친 내용과 어긋날 수 있기 때문입니다.
        if UserDefaults.standard.object(forKey: Self.syncHouseholdIDDefaultsKey) == nil {
            processRecurringTransactions()
        }
    }

    // MARK: - Data Fetching & Sync
    public func fetchData() {
        do {
            // Fetch Transactions
            let transactionDescriptor = FetchDescriptor<Transaction>(sortBy: [SortDescriptor(\.date, order: .reverse)])
            self.transactions = try modelContext.fetch(transactionDescriptor)

            // Fetch Monthly Configs
            let configDescriptor = FetchDescriptor<MonthlyConfig>()
            self.monthlyConfigs = try modelContext.fetch(configDescriptor)

            // Fetch Categories / Payment Sources / Savings
            self.categories = try modelContext.fetch(FetchDescriptor<CategoryDefinition>()).sorted { Self.categoryOrder($0, $1) }
            self.paymentSources = try modelContext.fetch(FetchDescriptor<PaymentSource>()).sorted { Self.paymentSourceOrder($0, $1) }
            self.savingsAccounts = try modelContext.fetch(FetchDescriptor<SavingsAccount>())
                .sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }

            // Fetch Groups / Group Budgets / Household Settings
            self.paymentGroups = try modelContext.fetch(FetchDescriptor<PaymentGroup>()).sorted { Self.paymentGroupOrder($0, $1) }
            self.groupBudgets = try modelContext.fetch(FetchDescriptor<GroupBudget>())
            self.householdSettings = try modelContext.fetch(FetchDescriptor<HouseholdSetting>())

            // 어느 탭의 칩에도 없는(지운 결제수단, 미지정 칩이 사라진 경우 등) 숨김 키를 정리합니다.
            pruneHiddenPaymentSourceKeys()

            // Fetch User Settings
            let settingsDescriptor = FetchDescriptor<UserSettings>()
            let settings = try modelContext.fetch(settingsDescriptor)
            if let existingSettings = settings.first {
                self.userSettings = existingSettings
                Theme.activeTheme = existingSettings.theme
            } else {
                let defaultSettings = UserSettings(theme: .system)
                // 새 설정의 글꼴은 기본 주아. SwiftData 저장 속성의 기본값(시스템 폰트)은 바꾸지 않고 여기서 정한다.
                defaultSettings.fontName = AppFontStyle.defaultStyle.rawValue
                modelContext.insert(defaultSettings)
                try modelContext.save()
                self.userSettings = defaultSettings
            }
        } catch {
            print("Failed to fetch data from SwiftData: \(error.localizedDescription)")
        }
    }

    private static func categoryOrder(_ lhs: CategoryDefinition, _ rhs: CategoryDefinition) -> Bool {
        if lhs.sortOrder != rhs.sortOrder {
            return lhs.sortOrder < rhs.sortOrder
        }
        return lhs.name.localizedStandardCompare(rhs.name) == .orderedAscending
    }

    private static func paymentSourceOrder(_ lhs: PaymentSource, _ rhs: PaymentSource) -> Bool {
        if lhs.sortOrder != rhs.sortOrder {
            return lhs.sortOrder < rhs.sortOrder
        }
        return lhs.name.localizedStandardCompare(rhs.name) == .orderedAscending
    }

    private static func paymentGroupOrder(_ lhs: PaymentGroup, _ rhs: PaymentGroup) -> Bool {
        if lhs.sortOrder != rhs.sortOrder {
            return lhs.sortOrder < rhs.sortOrder
        }
        return lhs.name.localizedStandardCompare(rhs.name) == .orderedAscending
    }

    /// 모든 동기화 대상 레코드를 서버에 올려야 하는 상태로 표시합니다.
    /// (연결된 가계부가 없던 기기가 가계부에 연결될 때 SyncService가 사용. 다른 가계부로 전환할 때는 wipeSyncedData())
    /// modifiedMs는 바꾸지 않습니다. 자동으로 만들어진 기본 월별 설정(needsSync == false, modifiedMs == 0)은 제외합니다.
    public func markAllDirty() {
        let allTransactions = (try? modelContext.fetch(FetchDescriptor<Transaction>())) ?? []
        for item in allTransactions { item.needsSync = true }
        let allCategories = (try? modelContext.fetch(FetchDescriptor<CategoryDefinition>())) ?? []
        for item in allCategories { item.needsSync = true }
        let allSources = (try? modelContext.fetch(FetchDescriptor<PaymentSource>())) ?? []
        for item in allSources { item.needsSync = true }
        let allAccounts = (try? modelContext.fetch(FetchDescriptor<SavingsAccount>())) ?? []
        for item in allAccounts { item.needsSync = true }
        let allConfigs = (try? modelContext.fetch(FetchDescriptor<MonthlyConfig>())) ?? []
        for item in allConfigs where item.needsSync || item.modifiedMs > 0 {
            item.needsSync = true
        }
        let allGroups = (try? modelContext.fetch(FetchDescriptor<PaymentGroup>())) ?? []
        for item in allGroups { item.needsSync = true }
        let allGroupBudgets = (try? modelContext.fetch(FetchDescriptor<GroupBudget>())) ?? []
        for item in allGroupBudgets { item.needsSync = true }
        let allHouseholdSettings = (try? modelContext.fetch(FetchDescriptor<HouseholdSetting>())) ?? []
        for item in allHouseholdSettings { item.needsSync = true }
        do {
            try modelContext.save()
        } catch {
            print("Error marking all records dirty: \(error)")
        }
    }

    /// 이 기기의 동기화 대상 데이터(내역·카테고리·결제수단·월별 설정·저축·그룹·그룹 예산·가계부 설정·묘비)를 모두 지웁니다.
    /// 선택 탭(mc.selectedGroupKey)도 지웁니다.
    /// 로그아웃·가계부 나가기·다른 가계부로 전환할 때 SyncService가 사용합니다. (docs/SYNC_CONTRACT.md §2 계정 전환)
    /// 서버에는 아무것도 알리지 않습니다: 묘비를 남기지 않고 onLocalChange도 부르지 않습니다.
    /// 기기 설정(UserSettings: 테마 등)은 그대로 둡니다.
    public func wipeSyncedData() {
        deleteAllRecords(of: Transaction.self)
        deleteAllRecords(of: CategoryDefinition.self)
        deleteAllRecords(of: PaymentSource.self)
        deleteAllRecords(of: MonthlyConfig.self)
        deleteAllRecords(of: SavingsAccount.self)
        deleteAllRecords(of: PaymentGroup.self)
        deleteAllRecords(of: GroupBudget.self)
        deleteAllRecords(of: HouseholdSetting.self)
        deleteAllRecords(of: PendingDeletion.self)
        do {
            try modelContext.save()
        } catch {
            print("Error wiping synced data: \(error)")
        }
        // 지운 결제수단·그룹을 가리키는 기기 로컬 값도 정리합니다.
        setHiddenPaymentSourceKeys([])
        UserDefaults.standard.removeObject(forKey: Self.lastPaymentSourceIDDefaultsKey)
        selectGroupTab(Self.allGroupKey)
        fetchData()
    }

    private func deleteAllRecords<Model: PersistentModel>(of type: Model.Type) {
        let items = (try? modelContext.fetch(FetchDescriptor<Model>())) ?? []
        for item in items {
            modelContext.delete(item)
        }
    }

    // MARK: - Local Change Helpers

    /// 저장 → 다시 읽기 → (필요하면) 반복 처리 → onLocalChange 알림
    @discardableResult
    private func commitLocalChange(_ label: String, processRecurring: Bool = false) -> Bool {
        do {
            try modelContext.save()
        } catch {
            print("Error \(label): \(error)")
            return false
        }
        fetchData()
        if processRecurring {
            processRecurringTransactions()
        }
        onLocalChange?()
        return true
    }

    /// 가계부가 연결된 적이 있을 때만 삭제 묘비를 남깁니다.
    /// 삭제 시각은 지운 레코드의 수정 시각보다 항상 크게 합니다(기기 시계가 늦어도 삭제가 이기도록).
    private func recordDeletion(of id: UUID, table: String, modifiedMs: Int) {
        guard UserDefaults.standard.object(forKey: Self.syncHouseholdIDDefaultsKey) != nil else { return }
        let deletedMs = max(SyncClock.nowMs(), modifiedMs + 1)
        modelContext.insert(
            PendingDeletion(recordID: id.uuidString.lowercased(), tableName: table, deletedMs: deletedMs)
        )
    }

    // MARK: - Transaction Operations
    public func addTransaction(
        date: Date,
        type: TransactionType,
        amount: Double,
        category: CategoryType,
        memo: String,
        photoData: Data? = nil,
        isRecurring: Bool = false,
        categoryKey: String? = nil,
        paymentSourceID: UUID? = nil
    ) {
        addTransactions([
            TransactionDraft(
                date: date,
                type: type,
                amount: amount,
                category: category,
                memo: memo,
                photoData: photoData,
                isRecurring: isRecurring,
                categoryKey: categoryKey,
                paymentSourceID: paymentSourceID
            )
        ])
    }

    /// 여러 건을 한 번에 추가합니다. 저장/다시 읽기/반복 처리는 마지막에 한 번만 수행합니다.
    public func addTransactions(_ drafts: [TransactionDraft]) {
        guard let lastDraft = drafts.last else { return }

        for draft in drafts {
            let newTransaction = Transaction(
                date: draft.date,
                type: draft.type,
                amount: draft.amount,
                category: draft.category,
                memo: draft.memo,
                photoData: draft.photoData,
                isRecurring: draft.isRecurring,
                categoryKey: draft.categoryKey,
                paymentSourceID: draft.paymentSourceID
            )
            newTransaction.markDirty()
            modelContext.insert(newTransaction)
        }

        rememberLastPaymentSource(lastDraft.paymentSourceID)
        // 새로운 내역이 추가되었을 때 즉시 반복 처리 여부 체크
        commitLocalChange("saving transactions", processRecurring: true)
    }

    /// 화면에서 내역의 값을 바꾼 뒤 호출합니다. 변경 표시 후 저장합니다.
    public func updateTransaction(_ transaction: Transaction) {
        transaction.markDirty()
        commitLocalChange("updating transaction", processRecurring: true)
    }

    public func deleteTransaction(_ transaction: Transaction) {
        recordDeletion(of: transaction.id, table: SyncTable.transactions, modifiedMs: transaction.modifiedMs)
        modelContext.delete(transaction)
        commitLocalChange("deleting transaction")
    }

    /// 반복 설정을 켜거나 끕니다. 끄면 시리즈가 종료됩니다(이미 만들어진 내역은 그대로).
    public func setRecurring(_ transaction: Transaction, enabled: Bool) {
        transaction.isRecurring = enabled
        // 켜면 이 내역이 시리즈의 현재 템플릿이 되고, 끄면 적용 표시도 지웁니다.
        transaction.isAppliedRecurring = false
        transaction.markDirty()
        commitLocalChange("updating recurring", processRecurring: true)
    }

    // MARK: - Payment Source Filter

    /// 내역의 결제수단 필터 키: 존재하는 결제수단이면 소문자 uuid, 아니면 "unassigned"
    public func paymentSourceKey(for transaction: Transaction) -> String {
        guard let id = transaction.paymentSourceID,
              paymentSources.contains(where: { $0.id == id }) else {
            return Self.unassignedPaymentSourceKey
        }
        return id.uuidString.lowercased()
    }

    /// 결제수단이 없거나(삭제 포함) 지정되지 않은 내역이 있는지
    public var hasUnassignedTransactions: Bool {
        let existingIDs = Set(paymentSources.map { $0.id })
        return transactions.contains { transaction in
            guard let id = transaction.paymentSourceID else { return true }
            return !existingIDs.contains(id)
        }
    }

    /// 모든 탭의 칩 키 (allKeys): 살아 있는 결제수단 전부(표시 순서) + 미지정 내역이 있으면 "unassigned".
    /// 숨김 키 정리(prune)는 이 집합 기준으로만 합니다.
    private var allPaymentSourceFilterKeys: [String] {
        var keys = displayOrderedPaymentSources.map { $0.filterKey }
        if hasUnassignedTransactions {
            keys.append(Self.unassignedPaymentSourceKey)
        }
        return keys
    }

    /// 지금 탭의 칩 키 (tabKeys).
    /// - [전체] 탭: 결제수단 전부(표시 순서) + 미지정 내역이 있으면 "unassigned"
    /// - 그룹 탭: 그 그룹 분류의 키만 ("unassigned" 없음)
    public var paymentSourceFilterKeys: [String] {
        guard selectedPaymentGroup != nil else { return allPaymentSourceFilterKeys }
        return tabPaymentSources.map { $0.filterKey }
    }

    /// 지금 탭에서 실제로 적용하는 숨김 키 집합 (H ∩ tabKeys).
    /// - 결제수단이 하나도 없으면(칩 바가 없음) 아무것도 숨기지 않습니다.
    /// - 지금 탭의 칩에 없는 키(다른 탭의 키, 지운 결제수단 등)는 무시합니다(집합에서는 지우지 않음).
    /// - 지금 탭의 칩이 모두 숨김이면 모두 숨김 그대로입니다 (아무 내역도 보이지 않음).
    public var effectiveHiddenPaymentSourceKeys: Set<String> {
        guard !hiddenPaymentSourceKeys.isEmpty, !paymentSources.isEmpty else { return [] }
        return hiddenPaymentSourceKeys.intersection(paymentSourceFilterKeys)
    }

    /// 어느 탭의 칩에도 없는(allKeys 밖) 숨김 키만 지웁니다. 모두 숨김 상태는 그대로 둡니다. (fetchData에서 호출)
    private func pruneHiddenPaymentSourceKeys() {
        guard !hiddenPaymentSourceKeys.isEmpty else { return }
        let pruned = hiddenPaymentSourceKeys.intersection(allPaymentSourceFilterKeys)
        if pruned != hiddenPaymentSourceKeys {
            setHiddenPaymentSourceKeys(pruned)
        }
    }

    public func isSourceVisible(_ key: String) -> Bool {
        !effectiveHiddenPaymentSourceKeys.contains(key)
    }

    /// 지금 탭의 칩 키 중 숨긴 것이 없는지 ("전체" 칩 활성 표시용, H ∩ tabKeys가 비었을 때).
    public var isShowingAllSources: Bool {
        effectiveHiddenPaymentSourceKeys.isEmpty
    }

    /// 지금 탭에 칩이 있고 그 칩이 모두 숨김인지 ("전체" 끔). 이때 달력, 대시보드, 선택한 날짜 목록에 아무것도 보이지 않습니다.
    /// 그룹 탭에 분류가 하나도 없으면 false (그때는 isSelectedGroupEmpty).
    public var isHidingAllSources: Bool {
        let chipKeys = paymentSourceFilterKeys
        guard !paymentSources.isEmpty, !chipKeys.isEmpty else { return false }
        let hidden = effectiveHiddenPaymentSourceKeys
        return chipKeys.allSatisfy { hidden.contains($0) }
    }

    /// 칩 토글: 숨김 집합에서 그 키만 넣거나 뺍니다(다른 탭의 키는 그대로). 마지막으로 보이던 칩을 꺼도 모두 숨김 그대로 둡니다.
    public func toggleSourceVisibility(_ key: String) {
        var hidden = hiddenPaymentSourceKeys.intersection(allPaymentSourceFilterKeys)
        if hidden.contains(key) {
            hidden.remove(key)
        } else {
            hidden.insert(key)
        }
        setHiddenPaymentSourceKeys(hidden)
    }

    /// "전체" 칩: H ∩ tabKeys가 비었으면 H ∪ tabKeys(지금 탭 칩 모두 숨김), 아니면 H − tabKeys(지금 탭 칩 모두 표시).
    /// 다른 탭의 숨김 키는 그대로 둡니다. [전체] 탭에서는 기존 동작과 같습니다.
    public func toggleAllSources() {
        let tabKeys = Set(paymentSourceFilterKeys)
        let hidden = hiddenPaymentSourceKeys.intersection(allPaymentSourceFilterKeys)
        if hidden.isDisjoint(with: tabKeys) {
            setHiddenPaymentSourceKeys(hidden.union(tabKeys))
        } else {
            setHiddenPaymentSourceKeys(hidden.subtracting(tabKeys))
        }
    }

    /// 지금 탭의 칩을 모두 표시합니다 (H − tabKeys). [전체] 탭에서는 숨김 집합을 비웁니다.
    public func showAllSources() {
        let tabKeys = Set(paymentSourceFilterKeys)
        setHiddenPaymentSourceKeys(hiddenPaymentSourceKeys.intersection(allPaymentSourceFilterKeys).subtracting(tabKeys))
    }

    /// 결제수단 필터를 모든 탭에서 "전체"로 되돌립니다 (첫 화면 구성에서 결제수단 칩을 끌 때).
    public func clearPaymentSourceFilter() {
        guard !hiddenPaymentSourceKeys.isEmpty else { return }
        setHiddenPaymentSourceKeys([])
    }

    private func setHiddenPaymentSourceKeys(_ keys: Set<String>) {
        hiddenPaymentSourceKeys = keys
        if keys.isEmpty {
            UserDefaults.standard.removeObject(forKey: Self.hiddenPaymentSourceKeysDefaultsKey)
        } else {
            UserDefaults.standard.set(Array(keys).sorted(), forKey: Self.hiddenPaymentSourceKeysDefaultsKey)
        }
    }

    /// 결제수단 필터에서 보이는 내역인지
    public func isTransactionVisible(_ transaction: Transaction) -> Bool {
        guard let isVisible = makeVisibilityFilter() else { return true }
        return isVisible(transaction)
    }

    /// 화면 범위 필터. nil이면 전부 표시.
    /// - [전체] 탭: 숨긴 키가 없으면 nil. 실제 적용 집합(effectiveHiddenPaymentSourceKeys)을 씁니다.
    /// - 그룹 탭: 내역의 필터 키가 그 탭의 칩 키(그룹 분류)에 있고 숨김 집합에 없는 것만 (미지정 내역은 보이지 않음).
    private func makeVisibilityFilter() -> ((Transaction) -> Bool)? {
        let hidden = effectiveHiddenPaymentSourceKeys
        if let tabSourceIDs = groupTabSourceIDs {
            return { transaction in
                guard Self.isInGroupTab(transaction, tabSourceIDs: tabSourceIDs),
                      let id = transaction.paymentSourceID else {
                    return false
                }
                return !hidden.contains(id.uuidString.lowercased())
            }
        }
        guard !hidden.isEmpty else { return nil }
        let existingIDs = Set(paymentSources.map { $0.id })
        let unassignedHidden = hidden.contains(Self.unassignedPaymentSourceKey)
        return { transaction in
            guard let id = transaction.paymentSourceID, existingIDs.contains(id) else {
                return !unassignedHidden
            }
            return !hidden.contains(id.uuidString.lowercased())
        }
    }

    /// 그룹 탭의 분류 id들. [전체] 탭이면 nil
    private var groupTabSourceIDs: Set<UUID>? {
        guard selectedPaymentGroup != nil else { return nil }
        return Set(tabPaymentSources.map { $0.id })
    }

    /// 그룹 탭 범위에 드는 내역인지: 결제수단이 그 탭의 분류 중 하나 (미지정 내역은 들지 않음)
    static func isInGroupTab(_ transaction: Transaction, tabSourceIDs: Set<UUID>) -> Bool {
        guard let id = transaction.paymentSourceID else { return false }
        return tabSourceIDs.contains(id)
    }

    /// 그룹 탭 범위만 적용한 내역 (결제수단 칩 숨김은 적용하지 않음).
    /// tabSourceIDs가 nil([전체] 탭)이면 전부, 아니면 그 분류의 내역만. 메인 화면 그룹 필터와 같은 기준입니다.
    static func transactionsInGroupTab(_ transactions: [Transaction], tabSourceIDs: Set<UUID>?) -> [Transaction] {
        guard let tabSourceIDs else { return transactions }
        return transactions.filter { isInGroupTab($0, tabSourceIDs: tabSourceIDs) }
    }

    /// 지금 고른 그룹 탭의 내역 (그래프용). [전체] 탭이면 모든 내역, 칩 숨김은 무시합니다.
    public var groupTabTransactions: [Transaction] {
        Self.transactionsInGroupTab(transactions, tabSourceIDs: groupTabSourceIDs)
    }

    private func scopedTransactions(_ scope: TransactionScope) -> [Transaction] {
        guard scope == .filtered, let isVisible = makeVisibilityFilter() else { return transactions }
        return transactions.filter(isVisible)
    }

    /// 새 내역의 기본 결제수단: 지금 탭에서 보이는 결제수단이 정확히 1개(미지정 제외)면 그것,
    /// 아니면 마지막 사용값(존재하고, 그룹 탭이면 그 탭 소속일 때만), 없으면 미지정(nil)
    public var defaultPaymentSourceID: UUID? {
        let candidates = tabPaymentSources
        let visibleSources = candidates.filter { isSourceVisible($0.filterKey) }
        if visibleSources.count == 1 {
            return visibleSources[0].id
        }
        if let stored = UserDefaults.standard.string(forKey: Self.lastPaymentSourceIDDefaultsKey),
           let id = UUID(uuidString: stored),
           candidates.contains(where: { $0.id == id }) {
            return id
        }
        return nil
    }

    /// 마지막으로 사용한 결제수단을 기기에 기억합니다. nil이면 지웁니다(미지정).
    public func rememberLastPaymentSource(_ id: UUID?) {
        if let id {
            UserDefaults.standard.set(id.uuidString.lowercased(), forKey: Self.lastPaymentSourceIDDefaultsKey)
        } else {
            UserDefaults.standard.removeObject(forKey: Self.lastPaymentSourceIDDefaultsKey)
        }
    }

    public func paymentSource(id: UUID?) -> PaymentSource? {
        guard let id else { return nil }
        return paymentSources.first { $0.id == id }
    }

    /// 내역의 결제수단. 미지정이거나 삭제된 결제수단이면 nil
    public func paymentSource(for transaction: Transaction) -> PaymentSource? {
        paymentSource(id: transaction.paymentSourceID)
    }

    // MARK: - Groups & Tabs (docs/GROUPS_PLAN.md §4)

    /// 그룹 키 (소문자 uuid)
    public static func groupKey(for id: UUID) -> String {
        id.uuidString.lowercased()
    }

    /// 선택 탭: "all" 또는 살아 있는 그룹의 소문자 uuid. 저장된 그룹이 없어졌으면 "all".
    public var selectedGroupKey: String {
        selectedPaymentGroup.map { Self.groupKey(for: $0.id) } ?? Self.allGroupKey
    }

    /// 선택한 그룹 탭의 그룹. [전체] 탭이거나 저장된 그룹이 없어졌으면 nil
    public var selectedPaymentGroup: PaymentGroup? {
        let key = storedSelectedGroupKey
        guard key != Self.allGroupKey else { return nil }
        return paymentGroups.first { Self.groupKey(for: $0.id) == key }
    }

    /// 탭을 고릅니다. "all"이거나 없는 그룹이면 [전체] 탭(저장 값 삭제). 기기 로컬(mc.selectedGroupKey)에만 저장합니다.
    public func selectGroupTab(_ key: String) {
        let normalized = key.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if normalized != Self.allGroupKey,
           paymentGroups.contains(where: { Self.groupKey(for: $0.id) == normalized }) {
            storedSelectedGroupKey = normalized
            UserDefaults.standard.set(normalized, forKey: Self.selectedGroupKeyDefaultsKey)
        } else {
            storedSelectedGroupKey = Self.allGroupKey
            UserDefaults.standard.removeObject(forKey: Self.selectedGroupKeyDefaultsKey)
        }
    }

    public func paymentGroup(id: UUID?) -> PaymentGroup? {
        guard let id else { return nil }
        return paymentGroups.first { $0.id == id }
    }

    /// 분류의 소속 그룹 id. 그룹이 없거나 없는/삭제된 그룹 id면 nil ("그룹 없음")
    public func liveGroupID(for source: PaymentSource) -> UUID? {
        guard let id = source.groupID, paymentGroups.contains(where: { $0.id == id }) else { return nil }
        return id
    }

    /// 분류 표시 순서: (소속 그룹 순서, sortOrder, 이름), 그룹 없는 분류는 뒤. 그룹이 하나도 없으면 paymentSources 그대로.
    public var displayOrderedPaymentSources: [PaymentSource] {
        guard !paymentGroups.isEmpty else { return paymentSources }
        var rank: [UUID: Int] = [:]
        for (index, group) in paymentGroups.enumerated() where rank[group.id] == nil {
            rank[group.id] = index
        }
        let noGroupRank = paymentGroups.count
        // paymentSources는 이미 (sortOrder, 이름)순이므로 같은 그룹 안에서는 원래 위치로 안정 정렬합니다.
        var ranked: [(rank: Int, offset: Int, source: PaymentSource)] = []
        ranked.reserveCapacity(paymentSources.count)
        for (offset, source) in paymentSources.enumerated() {
            let groupRank = source.groupID.flatMap { rank[$0] } ?? noGroupRank
            ranked.append((rank: groupRank, offset: offset, source: source))
        }
        return ranked.sorted { lhs, rhs in
            lhs.rank != rhs.rank ? lhs.rank < rhs.rank : lhs.offset < rhs.offset
        }.map { $0.source }
    }

    /// 한 그룹에 속한 분류 (표시 순서). groupID == nil이면 "그룹 없음" 분류(없는/삭제된 그룹 id 포함)
    public func paymentSources(inGroup groupID: UUID?) -> [PaymentSource] {
        displayOrderedPaymentSources.filter { liveGroupID(for: $0) == groupID }
    }

    /// 지금 탭의 분류: [전체] 탭이면 전부(표시 순서), 그룹 탭이면 그 그룹 분류
    public var tabPaymentSources: [PaymentSource] {
        guard let group = selectedPaymentGroup else { return displayOrderedPaymentSources }
        return paymentSources(inGroup: group.id)
    }

    /// 그룹 탭을 골랐는데 그 그룹에 분류가 하나도 없는지 ("이 그룹에 분류가 없어요")
    public var isSelectedGroupEmpty: Bool {
        selectedPaymentGroup != nil && tabPaymentSources.isEmpty
    }

    /// 그룹의 그 달 예산 지정값 (지정 없음이면 nil)
    public func groupBudgetOverride(groupID: UUID, yearMonth: String) -> Double? {
        groupBudgets.first(where: { $0.groupID == groupID && $0.yearMonth == yearMonth && $0.budget != nil })?.budget
    }

    /// 그룹의 그 달 예산 = 달별 지정 ?? 기본 월 예산 (0 = 미설정)
    public func groupMonthBudget(groupID: UUID, yearMonth: String) -> Double {
        if let value = groupBudgetOverride(groupID: groupID, yearMonth: yearMonth) {
            return value
        }
        return paymentGroup(id: groupID)?.defaultBudget ?? 0
    }

    /// '그룹 없는 지출' 월 예산 (그룹이 없는 분류·미지정 내역용, 달별 지정 없음). 없거나 잘못된 값이면 0.
    public var ungroupedBudget: Double {
        let text = householdSettings.first(where: { $0.settingKey == Self.ungroupedBudgetSettingKey })?.settingValue
            .trimmingCharacters(in: .whitespaces) ?? ""
        guard let value = Double(text), value.isFinite, value > 0 else { return 0 }
        return value
    }

    /// 그룹이 있을 때 [전체] 탭 예산 = 그 달 그룹별 예산 합 + '그룹 없는 지출' 예산. 그룹이 없으면 nil(월별 설정 예산을 씀).
    public func totalGroupBudget(yearMonth: String) -> Double? {
        guard !paymentGroups.isEmpty else { return nil }
        return paymentGroups.reduce(ungroupedBudget) { $0 + groupMonthBudget(groupID: $1.id, yearMonth: yearMonth) }
    }

    /// 예산 기간 기준 (가계부 공유). 설정이 없거나 모르는 값이면 월급날 기준.
    public var budgetPeriodBasis: BudgetPeriodBasis {
        let value = householdSettings.first(where: { $0.settingKey == Self.budgetPeriodBasisSettingKey })?.settingValue
        return value == BudgetPeriodBasis.calendar.rawValue ? .calendar : .salary
    }

    // MARK: - Category Resolution

    /// 내역 입력 화면에서 보여줄 기본 카테고리 (현행 규칙)
    public static func builtInCategories(for type: TransactionType) -> [CategoryType] {
        switch type {
        case .income:
            return [.salary, .bonus, .etc]
        case .expense, .fixedExpense:
            return [.food, .transport, .medical, .culture, .mart, .education, .subscription, .etc]
        }
    }

    /// 카테고리 키를 해석합니다. 해석 실패(삭제된 사용자 카테고리 등)면 "기타"
    public func resolvedCategory(forKey key: String) -> ResolvedCategory {
        if let builtIn = CategoryType(rawValue: key) {
            return .builtIn(builtIn)
        }
        if let id = ResolvedCategory.customID(fromKey: key),
           let index = categories.firstIndex(where: { $0.id == id }) {
            return makeResolvedCategory(categories[index], paletteIndex: index)
        }
        return .builtIn(.etc)
    }

    public func resolvedCategory(for transaction: Transaction) -> ResolvedCategory {
        resolvedCategory(forKey: transaction.categoryKey)
    }

    /// 사용자 카테고리 하나를 해석 결과로 만듭니다.
    public func resolvedCategory(definition: CategoryDefinition) -> ResolvedCategory {
        let index = categories.firstIndex(where: { $0.id == definition.id }) ?? categories.count
        return makeResolvedCategory(definition, paletteIndex: index)
    }

    /// 내역 종류별로 고를 수 있는 카테고리: 기본 카테고리 뒤에 사용자 카테고리(sortOrder, 이름순)
    /// 사용자 카테고리 kind "지출"은 지출·고정 지출에, "수입"은 수입에 노출합니다.
    public func availableCategories(for type: TransactionType) -> [ResolvedCategory] {
        let kind: ManagedCategoryKind = type == .income ? .income : .expense
        var result = Self.builtInCategories(for: type).map { ResolvedCategory.builtIn($0) }
        for (index, definition) in categories.enumerated() where definition.kind == kind {
            result.append(makeResolvedCategory(definition, paletteIndex: index))
        }
        return result
    }

    private func makeResolvedCategory(_ definition: CategoryDefinition, paletteIndex: Int) -> ResolvedCategory {
        let color: Color
        if let hex = definition.colorHex {
            color = Color(hex: hex)
        } else {
            color = ColorPalette.color(at: paletteIndex)
        }
        return ResolvedCategory(
            key: definition.categoryKey,
            name: definition.name,
            iconName: definition.iconName,
            color: color,
            photoData: definition.photoData,
            isBuiltIn: false
        )
    }

    // MARK: - Category CRUD

    @discardableResult
    public func addCategory(
        name: String,
        iconName: String,
        kind: ManagedCategoryKind,
        colorHex: String? = nil,
        photoData: Data? = nil
    ) -> CategoryDefinition {
        let nextOrder = (categories.map { $0.sortOrder }.max() ?? -1) + 1
        let category = CategoryDefinition(
            name: name,
            iconName: iconName,
            kind: kind,
            photoData: photoData,
            colorHex: colorHex ?? ColorPalette.next(forCount: categories.count),
            sortOrder: nextOrder
        )
        category.markDirty()
        modelContext.insert(category)
        commitLocalChange("adding category")
        return category
    }

    public func updateCategory(
        _ category: CategoryDefinition,
        name: String,
        iconName: String,
        kind: ManagedCategoryKind,
        colorHex: String?,
        photoData: Data?
    ) {
        category.name = name
        category.iconName = iconName
        category.kind = kind
        category.colorHex = colorHex
        category.photoData = photoData
        category.markDirty()
        commitLocalChange("updating category")
    }

    /// 사용자 카테고리를 지웁니다. 이 카테고리를 쓰던 내역은 키를 그대로 두며 "기타"로 표시됩니다.
    public func deleteCategory(_ category: CategoryDefinition) {
        recordDeletion(of: category.id, table: SyncTable.categories, modifiedMs: category.modifiedMs)
        modelContext.delete(category)
        commitLocalChange("deleting category")
    }

    /// 같은 종류(kind)의 사용자 카테고리 목록 안에서 순서를 바꿉니다.
    public func moveCategories(kind: ManagedCategoryKind, fromOffsets source: IndexSet, toOffset destination: Int) {
        var list = categories.filter { $0.kind == kind }
        list.move(fromOffsets: source, toOffset: destination)
        for (index, category) in list.enumerated() where category.sortOrder != index {
            category.sortOrder = index
            category.markDirty()
        }
        commitLocalChange("reordering categories")
    }

    // MARK: - Payment Source CRUD

    @discardableResult
    public func addPaymentSource(name: String, colorHex: String? = nil, groupID: UUID? = nil) -> PaymentSource {
        let nextOrder = (paymentSources.map { $0.sortOrder }.max() ?? -1) + 1
        let source = PaymentSource(
            name: name,
            colorHex: colorHex ?? ColorPalette.next(forCount: paymentSources.count),
            sortOrder: nextOrder,
            groupID: groupID
        )
        source.markDirty()
        modelContext.insert(source)
        commitLocalChange("adding payment source")
        return source
    }

    public func updatePaymentSource(_ source: PaymentSource, name: String, colorHex: String) {
        source.name = name
        source.colorHex = colorHex
        source.markDirty()
        commitLocalChange("updating payment source")
    }

    /// 결제수단을 지웁니다. 내역은 id를 그대로 가지며 "미지정"으로 취급됩니다.
    public func deletePaymentSource(_ source: PaymentSource) {
        let key = source.filterKey
        recordDeletion(of: source.id, table: SyncTable.paymentSources, modifiedMs: source.modifiedMs)
        modelContext.delete(source)
        commitLocalChange("deleting payment source")

        // 지운 결제수단의 숨김 키만 정리합니다. 모두 숨김 상태는 그대로 둡니다.
        var hidden = hiddenPaymentSourceKeys
        hidden.remove(key)
        if hidden != hiddenPaymentSourceKeys {
            setHiddenPaymentSourceKeys(hidden)
        }
    }

    public func movePaymentSources(fromOffsets source: IndexSet, toOffset destination: Int) {
        var list = paymentSources
        list.move(fromOffsets: source, toOffset: destination)
        for (index, item) in list.enumerated() where item.sortOrder != index {
            item.sortOrder = index
            item.markDirty()
        }
        commitLocalChange("reordering payment sources")
    }

    /// 한 그룹(nil = 그룹 없음) 안의 분류 순서를 바꿉니다. 오프셋은 paymentSources(inGroup:) 목록 기준입니다.
    /// 표시 순서는 (그룹 순서, sortOrder, 이름)이라 다른 그룹 분류와 sortOrder가 겹쳐도 됩니다.
    public func movePaymentSources(inGroup groupID: UUID?, fromOffsets source: IndexSet, toOffset destination: Int) {
        var list = paymentSources(inGroup: groupID)
        list.move(fromOffsets: source, toOffset: destination)
        var changed = false
        for (index, item) in list.enumerated() where item.sortOrder != index {
            item.sortOrder = index
            item.markDirty()
            changed = true
        }
        guard changed else { return }
        commitLocalChange("reordering payment sources in group")
    }

    /// 분류를 그룹에 넣거나(groupID) 뺍니다(nil). 바뀌면 sortOrder = 전체 최대 + 1 (그 그룹의 맨 뒤).
    public func setGroup(_ groupID: UUID?, for source: PaymentSource) {
        guard source.groupID != groupID else { return }
        let nextOrder = (paymentSources.map { $0.sortOrder }.max() ?? -1) + 1
        source.groupID = groupID
        source.sortOrder = nextOrder
        source.markDirty()
        commitLocalChange("updating payment source group")
    }

    // MARK: - Payment Group CRUD

    @discardableResult
    public func addPaymentGroup(name: String, colorHex: String? = nil, defaultBudget: Double = 0) -> PaymentGroup {
        let nextOrder = (paymentGroups.map { $0.sortOrder }.max() ?? -1) + 1
        let group = PaymentGroup(
            name: name,
            colorHex: colorHex ?? ColorPalette.next(forCount: paymentGroups.count),
            sortOrder: nextOrder,
            defaultBudget: Self.sanitizedBudget(defaultBudget)
        )
        group.markDirty()
        modelContext.insert(group)
        commitLocalChange("adding payment group")
        return group
    }

    /// 그룹 이름·색을 바꿉니다. defaultBudget이 nil이면 기본 월 예산은 그대로 둡니다(그룹 편집 화면은 예산을 바꾸지 않음).
    public func updatePaymentGroup(_ group: PaymentGroup, name: String, colorHex: String, defaultBudget: Double? = nil) {
        group.name = name
        group.colorHex = colorHex
        if let defaultBudget {
            group.defaultBudget = Self.sanitizedBudget(defaultBudget)
        }
        group.markDirty()
        commitLocalChange("updating payment group")
    }

    /// 그룹의 기본 월 예산을 바꿉니다 (예산 관리). 같은 값이면 아무것도 하지 않습니다.
    public func setGroupDefaultBudget(_ group: PaymentGroup, budget: Double) {
        let value = Self.sanitizedBudget(budget)
        guard group.defaultBudget != value else { return }
        group.defaultBudget = value
        group.markDirty()
        commitLocalChange("updating group default budget")
    }

    /// 그룹을 지웁니다(묘비). 분류의 groupID와 그룹 달별 예산 행은 고치지 않으며 분류는 "그룹 없음"으로 해석됩니다.
    /// 지금 선택한 탭이면 [전체] 탭으로 돌아갑니다.
    public func deletePaymentGroup(_ group: PaymentGroup) {
        let wasSelected = storedSelectedGroupKey == Self.groupKey(for: group.id)
        recordDeletion(of: group.id, table: SyncTable.paymentGroups, modifiedMs: group.modifiedMs)
        modelContext.delete(group)
        if wasSelected {
            selectGroupTab(Self.allGroupKey)
        }
        commitLocalChange("deleting payment group")
    }

    public func movePaymentGroups(fromOffsets source: IndexSet, toOffset destination: Int) {
        var list = paymentGroups
        list.move(fromOffsets: source, toOffset: destination)
        for (index, item) in list.enumerated() where item.sortOrder != index {
            item.sortOrder = index
            item.markDirty()
        }
        commitLocalChange("reordering payment groups")
    }

    /// 그룹의 달별 예산을 지정합니다. budget == nil이면 지정 해제(행은 지우지 않고 budget = nil).
    /// 음수·무한대 값이나 잘못된 연월("yyyy-MM" 아님)은 무시합니다.
    public func setGroupBudget(groupID: UUID, yearMonth: String, budget: Double?) {
        guard SyncMapper.isValidYearMonth(yearMonth) else { return }
        if let budget, !SyncMapper.isValidAmount(budget, allowNegative: false) {
            return
        }
        let matches = groupBudgets.filter { $0.groupID == groupID && $0.yearMonth == yearMonth }
        if matches.isEmpty {
            // 지정 해제인데 행이 없으면 할 일이 없습니다.
            guard let budget else { return }
            let row = GroupBudget(groupID: groupID, yearMonth: yearMonth, budget: budget)
            row.markDirty()
            modelContext.insert(row)
        } else {
            var changed = false
            for row in matches where row.budget != budget {
                row.budget = budget
                row.markDirty()
                changed = true
            }
            guard changed else { return }
        }
        commitLocalChange("updating group budget")
    }

    /// 예산 기간 기준을 바꿉니다 (가계부 공유 설정, 모든 구성원에게 적용).
    public func setBudgetPeriodBasis(_ basis: BudgetPeriodBasis) {
        let matches = householdSettings.filter { $0.settingKey == Self.budgetPeriodBasisSettingKey }
        if matches.isEmpty {
            let setting = HouseholdSetting(settingKey: Self.budgetPeriodBasisSettingKey, settingValue: basis.rawValue)
            setting.markDirty()
            modelContext.insert(setting)
        } else {
            var changed = false
            for setting in matches where setting.settingValue != basis.rawValue {
                setting.settingValue = basis.rawValue
                setting.markDirty()
                changed = true
            }
            guard changed else { return }
        }
        commitLocalChange("updating budget period basis")
    }

    /// '그룹 없는 지출' 월 예산을 바꿉니다 (가계부 공유 설정, 원 단위 정수 문자열로 저장).
    public func setUngroupedBudget(_ budget: Double) {
        let value = String(Int(Self.sanitizedBudget(budget).rounded()))
        let matches = householdSettings.filter { $0.settingKey == Self.ungroupedBudgetSettingKey }
        if matches.isEmpty {
            let setting = HouseholdSetting(settingKey: Self.ungroupedBudgetSettingKey, settingValue: value)
            setting.markDirty()
            modelContext.insert(setting)
        } else {
            var changed = false
            for setting in matches where setting.settingValue != value {
                setting.settingValue = value
                setting.markDirty()
                changed = true
            }
            guard changed else { return }
        }
        commitLocalChange("updating ungrouped budget")
    }

    /// 예산 금액 정리: 음수·무한대·범위 밖이면 0(미설정)
    private static func sanitizedBudget(_ value: Double) -> Double {
        SyncMapper.isValidAmount(value, allowNegative: false) ? value : 0
    }

    // MARK: - Savings Account CRUD

    @discardableResult
    public func addSavingsAccount(name: String, kind: SavingsAccountKind, amount: Double) -> SavingsAccount {
        let account = SavingsAccount(name: name, kind: kind, amount: amount)
        account.markDirty()
        modelContext.insert(account)
        commitLocalChange("adding savings account")
        return account
    }

    public func updateSavingsAccount(_ account: SavingsAccount, name: String, kind: SavingsAccountKind, amount: Double) {
        account.name = name
        account.kind = kind
        account.amount = amount
        account.markDirty()
        commitLocalChange("updating savings account")
    }

    public func deleteSavingsAccount(_ account: SavingsAccount) {
        recordDeletion(of: account.id, table: SyncTable.savingsAccounts, modifiedMs: account.modifiedMs)
        modelContext.delete(account)
        commitLocalChange("deleting savings account")
    }

    // MARK: - Recurring System Logic
    /// 반복 내역 처리 (docs/SYNC_CONTRACT.md §4 planRecurring).
    /// - 템플릿 = isRecurring && !isAppliedRecurring. 시리즈 id = recurringSeriesID ?? 템플릿 id (없으면 템플릿에 기록).
    /// - 앵커 일자 = 같은 시리즈 id를 가진 내역 중 가장 이른 날짜의 일(day).
    /// - 템플릿 달 다음 달부터 "오늘 기준 다음 달 말일"까지 매달 회차 id = UUID.v5("yyyy-MM", 시리즈 id).
    /// - 같은 id 또는 같은 시리즈·같은 달 내역이 있으면 그것을 다음 템플릿으로, 없으면 그 id로 복제합니다.
    /// - 이전 템플릿은 isAppliedRecurring = true. 만들거나 바꾼 내역은 dirty로 표시합니다.
    /// - 이전 버전에서 만든(시리즈 id 없는) 복제본은 같은 날·금액·카테고리·종류·메모로 찾아 중복 생성을 막습니다.
    public func processRecurringTransactions() {
        let calendar = Calendar.current
        guard let nextMonthStart = calendar.date(byAdding: .month, value: 1, to: Date().startOfMonth) else { return }
        let generationLimit = nextMonthStart.endOfMonth.endOfDay

        var knownTransactions = transactions
        var transactionsByID: [UUID: Transaction] = [:]
        for item in knownTransactions where transactionsByID[item.id] == nil {
            transactionsByID[item.id] = item
        }
        var changesMade = false

        // 사용자가 지운 내역의 묘비(아직 서버에 보내지 않은 것). 같은 id의 회차는 다시 만들지 않습니다.
        let pendingDeletions = (try? modelContext.fetch(FetchDescriptor<PendingDeletion>())) ?? []
        var deletedTransactionIDs = Set<String>()
        for tombstone in pendingDeletions where tombstone.tableName == SyncTable.transactions {
            deletedTransactionIDs.insert(tombstone.recordID.lowercased())
        }

        // 반복 처리로 생긴 변경은 사용자가 직접 고친 내용(웹·다른 기기 포함)을 LWW에서 이기면 안 됩니다.
        // 그래서 markDirty()(지금 시각) 대신 수정 시각을 1만 올립니다. 서버에 더 새로운 행이 있으면 서버 값이 이깁니다.
        func markRecurringDirty(_ item: Transaction) {
            item.needsSync = true
            item.modifiedMs = item.modifiedMs + 1
        }

        func markApplied(_ template: Transaction) {
            if !template.isAppliedRecurring {
                template.isAppliedRecurring = true
                markRecurringDirty(template)
                changesMade = true
            }
        }

        // 반복 체크되어 있고, 아직 다음 회차를 만들지 않은 템플릿
        let templates = knownTransactions.filter { $0.isRecurring && !$0.isAppliedRecurring }

        for seriesStart in templates {
            // 앞선 시리즈를 처리하는 동안 적용 완료로 바뀐 항목은 건너뜁니다.
            guard seriesStart.isRecurring && !seriesStart.isAppliedRecurring else { continue }

            // 시리즈 id (기존 데이터는 템플릿 자신의 id를 시리즈 id로 기록)
            let seriesID: UUID
            if let existingSeriesID = seriesStart.recurringSeriesID {
                seriesID = existingSeriesID
            } else {
                seriesID = seriesStart.id
                seriesStart.recurringSeriesID = seriesID
                markRecurringDirty(seriesStart)
                changesMade = true
            }

            // 앵커 일자: 시리즈 첫 내역(가장 이른 날짜)의 일
            var firstOfSeries = seriesStart
            for item in knownTransactions where item.recurringSeriesID == seriesID && item.date < firstOfSeries.date {
                firstOfSeries = item
            }
            let anchorDay = calendar.component(.day, from: firstOfSeries.date)

            var activeTemplate = seriesStart
            var monthOffset = 1

            while monthOffset <= Self.maxRecurringCatchUpMonths {
                guard let targetDate = recurringDate(from: seriesStart.date, monthOffset: monthOffset, anchorDay: anchorDay, calendar: calendar) else { break }
                if targetDate > generationLimit { break }
                monthOffset += 1

                let occurrenceID = UUID.v5(name: targetDate.yearMonthString, namespace: seriesID)
                let currentTemplate = activeTemplate

                // 1) 같은 id  2) 같은 시리즈·같은 달
                var existing: Transaction? = nil
                if let sameID = transactionsByID[occurrenceID], sameID !== currentTemplate {
                    existing = sameID
                }
                if existing == nil {
                    existing = knownTransactions.first { item in
                        item !== currentTemplate
                            && item.recurringSeriesID == seriesID
                            && calendar.isDate(item.date, equalTo: targetDate, toGranularity: .month)
                    }
                }
                if let existing {
                    markApplied(currentTemplate)
                    // 반복 해제된 회차가 있으면 시리즈는 거기서 끝납니다.
                    guard existing.isRecurring else { break }
                    activeTemplate = existing
                    continue
                }

                // 3) 이전 버전 호환: 시리즈 id 없이 만들어진 같은 회차(같은 날·금액·카테고리·종류·메모)
                let legacy = knownTransactions.first { item in
                    item !== currentTemplate
                        && (item.recurringSeriesID == nil || item.recurringSeriesID == seriesID)
                        && isSameRecurringOccurrence(item, as: seriesStart, on: targetDate, calendar: calendar)
                }
                if let legacy {
                    // 반복이 아닌(사용자가 직접 입력한) 동일 내역이면 새로 만들지만 않고 시리즈는 이어갑니다.
                    guard legacy.isRecurring else { continue }
                    if legacy.recurringSeriesID == nil {
                        legacy.recurringSeriesID = seriesID
                        markRecurringDirty(legacy)
                        changesMade = true
                    }
                    markApplied(currentTemplate)
                    activeTemplate = legacy
                    continue
                }

                // 4) 사용자가 지운 회차(묘비 있음)면 시리즈는 그 달에서 끝납니다. 다시 만들지 않습니다.
                //    묘비가 서버로 보내져 지워진 뒤에도 되살아나지 않도록 현재 템플릿을 적용 완료로 표시합니다.
                if deletedTransactionIDs.contains(occurrenceID.uuidString.lowercased()) {
                    markApplied(currentTemplate)
                    break
                }

                // 5) 새 회차 생성 (사진 제외)
                let clone = Transaction(
                    id: occurrenceID,
                    date: targetDate,
                    type: currentTemplate.type,
                    amount: currentTemplate.amount,
                    category: currentTemplate.category,
                    memo: currentTemplate.memo,
                    photoData: nil,
                    isRecurring: true,
                    isAppliedRecurring: false,
                    categoryKey: currentTemplate.categoryKey,
                    paymentSourceID: currentTemplate.paymentSourceID,
                    recurringSeriesID: seriesID
                )
                // 결정적 id라 같은 회차가 서버에 이미 있으면(실제 수정 시각을 가진 행) 서버 값이 이기도록 가장 낮은 시각을 씁니다.
                clone.needsSync = true
                clone.modifiedMs = 1
                modelContext.insert(clone)
                knownTransactions.append(clone)
                transactionsByID[occurrenceID] = clone
                markApplied(currentTemplate)
                activeTemplate = clone
                changesMade = true
            }
        }

        if changesMade {
            do {
                try modelContext.save()
                // 리스트 갱신
                let transactionDescriptor = FetchDescriptor<Transaction>(sortBy: [SortDescriptor(\.date, order: .reverse)])
                self.transactions = try modelContext.fetch(transactionDescriptor)
            } catch {
                print("Error saving recurring transactions: \(error)")
            }
        }
    }

    /// 시작일에서 monthOffset개월 뒤의 같은 일자. 그 달에 없는 일자면(예: 31일) 그 달 마지막 날로 보정합니다.
    private func recurringDate(from startDate: Date, monthOffset: Int, anchorDay: Int, calendar: Calendar) -> Date? {
        guard let shiftedMonth = calendar.date(byAdding: .month, value: monthOffset, to: startDate.startOfMonth),
              let dayRange = calendar.range(of: .day, in: .month, for: shiftedMonth) else {
            return nil
        }
        let timeComponents = calendar.dateComponents([.hour, .minute, .second], from: startDate)
        var components = calendar.dateComponents([.year, .month], from: shiftedMonth)
        components.day = min(anchorDay, dayRange.count)
        components.hour = timeComponents.hour
        components.minute = timeComponents.minute
        components.second = timeComponents.second
        return calendar.date(from: components)
    }

    private func isSameRecurringOccurrence(_ item: Transaction, as source: Transaction, on targetDate: Date, calendar: Calendar) -> Bool {
        guard calendar.isDate(item.date, inSameDayAs: targetDate),
              item.amount == source.amount,
              item.categoryKey == source.categoryKey,
              item.type == source.type else {
            return false
        }
        // 이전 버전에서 "[반복] " 접두어를 붙여 만든 내역도 같은 회차로 봅니다.
        let legacyPrefix = "[반복] "
        return item.memo == source.memo
            || item.memo == legacyPrefix + source.memo
            || legacyPrefix + item.memo == source.memo
    }

    // MARK: - Budget & SalaryDay Operations
    /// 해당 월의 설정을 반환합니다. 없으면 기본 설정을 만들어 저장합니다(쓰기 발생).
    /// 자동으로 만든 기본값 행은 서버에 올리지 않습니다(needsSync = false).
    /// 뷰의 body 안에서는 호출하지 말고 existingMonthlyConfig(for:)를 사용하세요.
    public func getMonthlyConfig(for date: Date) -> MonthlyConfig {
        let key = date.yearMonthString
        if let config = monthlyConfigs.first(where: { $0.yearMonth == key }) {
            return config
        }

        // 없다면 디폴트 설정 생성 (예산: 1,000,000원, 월급날: 매월 25일 기준)
        let newConfig = MonthlyConfig(yearMonth: key, salaryDay: defaultSalaryDate(for: date), budget: Self.defaultBudget)
        newConfig.needsSync = false
        modelContext.insert(newConfig)
        do {
            try modelContext.save()
        } catch {
            print("Error creating monthly config: \(error)")
        }
        monthlyConfigs.append(newConfig)
        return newConfig
    }

    /// 저장된 월별 설정을 읽기만 합니다. 없으면 기본값을 돌려주며 DB에는 아무것도 쓰지 않습니다.
    public func existingMonthlyConfig(for date: Date) -> MonthlyBudgetInfo {
        let key = date.yearMonthString
        if let config = monthlyConfigs.first(where: { $0.yearMonth == key }) {
            return MonthlyBudgetInfo(
                budget: config.budget,
                salaryDayNumber: Calendar.current.component(.day, from: config.salaryDay)
            )
        }
        return MonthlyBudgetInfo(budget: Self.defaultBudget, salaryDayNumber: Self.defaultSalaryDay)
    }

    private func defaultSalaryDate(for date: Date) -> Date {
        let calendar = Calendar.current
        var salaryDayComponents = calendar.dateComponents([.year, .month], from: date)
        salaryDayComponents.day = Self.defaultSalaryDay
        return calendar.date(from: salaryDayComponents) ?? date
    }

    public func updateMonthlyConfig(yearMonth: String, budget: Double, salaryDay: Date) {
        if let config = monthlyConfigs.first(where: { $0.yearMonth == yearMonth }) {
            config.budget = budget
            config.salaryDay = salaryDay
            config.markDirty()
        } else {
            let newConfig = MonthlyConfig(yearMonth: yearMonth, salaryDay: salaryDay, budget: budget)
            newConfig.markDirty()
            modelContext.insert(newConfig)
        }

        commitLocalChange("updating monthly config")
    }

    public func updateTheme(_ theme: AppTheme) {
        Theme.activeTheme = theme
        if let settings = userSettings {
            settings.theme = theme
        } else {
            let settings = UserSettings(theme: theme)
            settings.fontName = AppFontStyle.defaultStyle.rawValue
            modelContext.insert(settings)
            self.userSettings = settings
        }

        do {
            try modelContext.save()
            fetchData()
        } catch {
            print("Error updating theme: \(error)")
        }
    }

    /// 글꼴 합치기 1회 이전 (앱 시작 때, 첫 화면 전). 예전 '글자 스타일' + '숫자 글꼴'(UserDefaults numberFont)을
    /// 새 '글꼴' 하나로 합친다(FontMerge.merge). 저장에 성공하면 fontMergedV1 표시를 남겨 다시 하지 않는다.
    public func migrateMergedFontIfNeeded(defaults: UserDefaults = .standard) {
        #if DEBUG
        assert(Set(AppFontStyle.allCases.map(\.rawValue)) == FontMerge.knownNames, "FontMerge 이름 표가 AppFontStyle과 다릅니다")
        #endif
        guard let settings = userSettings,
              let merged = FontMerge.migratedFontName(current: settings.fontName, defaults: defaults) else { return }
        if settings.fontName != merged {
            settings.fontName = merged
            do {
                try modelContext.save()
            } catch {
                print("Error migrating font setting: \(error)")
                modelContext.rollback()
                return
            }
        }
        FontMerge.markMigrated(defaults)
    }

    public func saveUserSettings() {
        do {
            try modelContext.save()
        } catch {
            print("Error saving user settings: \(error)")
        }
    }

    // MARK: - Backup & Restore
    public func makeBackupData() -> Data {
        // 화면에서 직접 바꾼 내용도 빠지지 않도록 저장소에서 다시 읽습니다.
        let savedCategories = ((try? modelContext.fetch(FetchDescriptor<CategoryDefinition>())) ?? []).sorted { Self.categoryOrder($0, $1) }
        let savedAccounts = (try? modelContext.fetch(FetchDescriptor<SavingsAccount>())) ?? []
        let savedSources = ((try? modelContext.fetch(FetchDescriptor<PaymentSource>())) ?? []).sorted { Self.paymentSourceOrder($0, $1) }
        let savedGroups = ((try? modelContext.fetch(FetchDescriptor<PaymentGroup>())) ?? []).sorted { Self.paymentGroupOrder($0, $1) }
        let savedGroupBudgets = (try? modelContext.fetch(FetchDescriptor<GroupBudget>())) ?? []
        let savedHouseholdSettings = (try? modelContext.fetch(FetchDescriptor<HouseholdSetting>())) ?? []
        // 그룹 달별 예산은 지정 없음(null) 행을 내보내지 않습니다.
        var exportedGroupBudgets: [BackupGroupBudget] = []
        for row in savedGroupBudgets {
            guard let budget = row.budget else { continue }
            exportedGroupBudgets.append(BackupGroupBudget(groupID: row.groupID, yearMonth: row.yearMonth, budget: budget))
        }
        let payload = BackupPayload(
            transactions: transactions.map {
                BackupTransaction(
                    id: $0.id,
                    date: $0.date,
                    type: $0.type.rawValue,
                    amount: $0.amount,
                    category: $0.categoryKey,
                    memo: $0.memo,
                    isRecurring: $0.isRecurring,
                    isAppliedRecurring: $0.isAppliedRecurring,
                    paymentSourceID: $0.paymentSourceID,
                    recurringSeriesID: $0.recurringSeriesID
                )
            },
            categories: savedCategories.map {
                BackupCategory(name: $0.name, iconName: $0.iconName, kind: $0.kind.rawValue, id: $0.id, colorHex: $0.colorHex)
            },
            savingsAccounts: savedAccounts.map {
                BackupSavingsAccount(name: $0.name, kind: $0.kind.rawValue, amount: $0.amount, id: $0.id)
            },
            settings: userSettings.map {
                BackupSettings(theme: $0.theme.rawValue, notificationsEnabled: $0.notificationsEnabled, notificationTime: $0.notificationTime, fontName: $0.fontName, calendarStartWeekday: $0.calendarStartWeekday, showYearlyTotal: $0.showYearlyTotal, headerColor: HeaderColor(storedValue: UserDefaults.standard.string(forKey: HeaderColor.storageKey)).rawValue,
                                numberFont: FontMerge.backupNumberFont(fontName: $0.fontName),
                                homeLayout: HomeLayout(storedValue: UserDefaults.standard.string(forKey: HomeLayoutKeys.layout)).rawValue,
                                homeBlockOrder: HomeBlock.encode(HomeBlock.parseOrder(UserDefaults.standard.string(forKey: HomeLayoutKeys.blockOrder)) ?? HomeBlock.defaultOrder),
                                homeShowIncome: HomeLayoutBackup.readBool(HomeLayoutKeys.showIncome),
                                homeShowExpense: HomeLayoutBackup.readBool(HomeLayoutKeys.showExpense),
                                homeShowMonthlyTotal: HomeLayoutBackup.readBool(HomeLayoutKeys.showMonthlyTotal),
                                homeShowBudgetBar: HomeLayoutBackup.readBool(HomeLayoutKeys.showBudgetBar),
                                homeShowSourceChips: HomeLayoutBackup.readBool(HomeLayoutKeys.showSourceChips),
                                homeShowDayAmounts: HomeLayoutBackup.readBool(HomeLayoutKeys.showDayAmounts),
                                homeShowSpendCircles: HomeLayoutBackup.readBool(HomeLayoutKeys.showSpendCircles),
                                homeLastPreset: HomePreset(rawValue: UserDefaults.standard.string(forKey: HomeLayoutKeys.lastPreset) ?? "")?.rawValue)
            },
            monthlyConfigs: monthlyConfigs.map {
                BackupMonthlyConfig(yearMonth: $0.yearMonth, salaryDay: $0.salaryDay, budget: $0.budget)
            },
            paymentSources: savedSources.map {
                BackupPaymentSource(id: $0.id, name: $0.name, colorHex: $0.colorHex, sortOrder: $0.sortOrder, groupID: $0.groupID)
            },
            paymentGroups: savedGroups.map {
                BackupPaymentGroup(id: $0.id, name: $0.name, colorHex: $0.colorHex, sortOrder: $0.sortOrder, defaultBudget: $0.defaultBudget)
            },
            groupBudgets: exportedGroupBudgets,
            householdSettings: savedHouseholdSettings.map {
                BackupHouseholdSetting(key: $0.settingKey, value: $0.settingValue)
            }
        )
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        return (try? encoder.encode(payload)) ?? Data()
    }

    /// 백업 데이터를 복원합니다. 올바른 백업 파일이 아니거나 저장에 실패하면 false를 돌려주고 아무것도 바꾸지 않습니다.
    /// - merge == false: 현재 데이터를 백업 내용으로 전부 바꿉니다(로그인하지 않은 경우).
    /// - merge == true: 지우지 않고 id 기준으로 합칩니다(로그인 중). 카테고리·저축은 이름+종류가 같으면 건너뜁니다.
    /// 새로 넣거나 바뀐 레코드는 모두 동기화 대상(dirty)으로 표시합니다.
    @discardableResult
    public func restoreBackup(from data: Data, merge: Bool = false) -> Bool {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        guard let payload = try? decoder.decode(BackupPayload.self, from: data) else { return false }

        if merge {
            mergeBackup(payload)
        } else {
            replaceWithBackup(payload)
        }

        if let backupSettings = payload.settings, let settings = userSettings {
            settings.theme = AppTheme(rawValue: backupSettings.theme) ?? .system
            settings.notificationsEnabled = backupSettings.notificationsEnabled
            settings.notificationTime = backupSettings.notificationTime
            settings.fontName = FontMerge.merge(fontName: backupSettings.fontName, numberFont: backupSettings.numberFont)
            settings.calendarStartWeekday = backupSettings.calendarStartWeekday
            settings.showYearlyTotal = backupSettings.showYearlyTotal
        }
        do {
            try modelContext.save()
        } catch {
            print("Error restoring backup: \(error)")
            modelContext.rollback()
            fetchData()
            return false
        }
        // 상단 색상은 SwiftData가 아니라 기기 설정(UserDefaults)에 둔다. 백업에 없으면 지금 값을 그대로 둔다.
        if let headerColor = payload.settings?.headerColor {
            UserDefaults.standard.set(HeaderColor(storedValue: headerColor).rawValue, forKey: HeaderColor.storageKey)
        }
        if let backupSettings = payload.settings {
            restoreDeviceDisplaySettings(backupSettings)
        }
        // 가계부에 연결된 기기에서 전체 교체가 일어났으면(로그아웃 상태 등) 기존 가계부 내역을 기기에서 지운 셈이므로
        // 다음 동기화가 처음부터(pull(null)) 다시 받도록 cursor를 지웁니다.
        if !merge && UserDefaults.standard.object(forKey: Self.syncHouseholdIDDefaultsKey) != nil {
            UserDefaults.standard.removeObject(forKey: SyncService.cursorDefaultsKey)
        }
        fetchData()
        processRecurringTransactions()
        onLocalChange?()
        return true
    }

    /// 첫 화면 구성(기기 설정)을 백업에서 되살립니다. 백업에 없는 항목은 지금 값을 그대로 둡니다.
    /// (숫자 글꼴은 글꼴로 합쳐져 restoreBackup에서 fontName과 함께 정한다.)
    private func restoreDeviceDisplaySettings(_ backup: BackupSettings) {
        let defaults = UserDefaults.standard
        if let layout = backup.homeLayout {
            defaults.set(HomeLayout(storedValue: layout).rawValue, forKey: HomeLayoutKeys.layout)
        }
        if let order = backup.homeBlockOrder {
            defaults.set(HomeBlock.encode(HomeBlock.parseOrder(order) ?? HomeBlock.defaultOrder), forKey: HomeLayoutKeys.blockOrder)
        }
        let toggles: [(String, Bool?)] = [
            (HomeLayoutKeys.showIncome, backup.homeShowIncome),
            (HomeLayoutKeys.showExpense, backup.homeShowExpense),
            (HomeLayoutKeys.showMonthlyTotal, backup.homeShowMonthlyTotal),
            (HomeLayoutKeys.showBudgetBar, backup.homeShowBudgetBar),
            (HomeLayoutKeys.showSourceChips, backup.homeShowSourceChips),
            (HomeLayoutKeys.showDayAmounts, backup.homeShowDayAmounts),
            (HomeLayoutKeys.showSpendCircles, backup.homeShowSpendCircles)
        ]
        for (key, value) in toggles {
            if let value { defaults.set(value, forKey: key) }
        }
        if let lastPreset = backup.homeLastPreset {
            if let preset = HomePreset(rawValue: lastPreset) {
                defaults.set(preset.rawValue, forKey: HomeLayoutKeys.lastPreset)
            } else {
                defaults.removeObject(forKey: HomeLayoutKeys.lastPreset)
            }
        }
        // 결제수단 칩을 끈 백업이면 숨은 필터를 비운다.
        if backup.homeShowSourceChips == false {
            clearPaymentSourceFilter()
        }
    }

    /// 백업의 카테고리 키를 정리합니다. 기본 카테고리는 그대로, 사용자 카테고리는 (필요하면 id를 바꿔) 소문자 키로,
    /// 알 수 없는 값은 "기타"로 바꿉니다.
    private static func restoredCategoryKey(_ raw: String, remap: [UUID: UUID]) -> String {
        if CategoryType(rawValue: raw) != nil {
            return raw
        }
        if let id = ResolvedCategory.customID(fromKey: raw) {
            return ResolvedCategory.customKey(remap[id] ?? id)
        }
        return CategoryType.etc.rawValue
    }

    /// 전체 교체 복원 (삭제 묘비는 남기지 않습니다)
    private func replaceWithBackup(_ payload: BackupPayload) {
        let savedTransactions = (try? modelContext.fetch(FetchDescriptor<Transaction>())) ?? []
        for transaction in savedTransactions { modelContext.delete(transaction) }
        let savedCategories = (try? modelContext.fetch(FetchDescriptor<CategoryDefinition>())) ?? []
        for category in savedCategories { modelContext.delete(category) }
        let savedAccounts = (try? modelContext.fetch(FetchDescriptor<SavingsAccount>())) ?? []
        for account in savedAccounts { modelContext.delete(account) }

        // 그룹·그룹 달별 예산은 백업에 paymentGroups 키가 있을 때만 교체합니다(이전 버전 백업이면 기존 그룹 유지).
        let hasGroupsInBackup = payload.paymentGroups != nil
        if let backupGroups = payload.paymentGroups {
            let savedGroups = (try? modelContext.fetch(FetchDescriptor<PaymentGroup>())) ?? []
            for group in savedGroups { modelContext.delete(group) }
            let savedGroupBudgets = (try? modelContext.fetch(FetchDescriptor<GroupBudget>())) ?? []
            for row in savedGroupBudgets { modelContext.delete(row) }

            var insertedGroupIDs = Set<UUID>()
            for (index, backup) in backupGroups.enumerated() {
                guard !insertedGroupIDs.contains(backup.id) else { continue }
                insertedGroupIDs.insert(backup.id)
                let group = PaymentGroup(
                    id: backup.id,
                    name: backup.name,
                    colorHex: backup.colorHex ?? ColorPalette.next(forCount: index),
                    sortOrder: backup.sortOrder ?? index,
                    defaultBudget: Self.sanitizedBudget(backup.defaultBudget ?? 0)
                )
                group.markDirty()
                modelContext.insert(group)
            }

            var insertedBudgetKeys = Set<String>()
            for backup in payload.groupBudgets ?? [] {
                guard let budget = backup.budget,
                      SyncMapper.isValidAmount(budget, allowNegative: false),
                      SyncMapper.isValidYearMonth(backup.yearMonth) else {
                    continue
                }
                let key = Self.groupKey(for: backup.groupID) + "|" + backup.yearMonth
                guard !insertedBudgetKeys.contains(key) else { continue }
                insertedBudgetKeys.insert(key)
                let row = GroupBudget(groupID: backup.groupID, yearMonth: backup.yearMonth, budget: budget)
                row.markDirty()
                modelContext.insert(row)
            }
        }

        // 결제수단은 백업에 목록이 있을 때만 교체합니다(이전 버전 백업이면 기존 결제수단 유지).
        // 분류의 groupID는 백업에 paymentGroups 키가 있을 때만 적용하고, 없으면 같은 id 분류의 기존 소속을 유지합니다.
        if let backupSources = payload.paymentSources {
            let savedSources = (try? modelContext.fetch(FetchDescriptor<PaymentSource>())) ?? []
            var previousGroupIDs: [UUID: UUID] = [:]
            for source in savedSources {
                if let groupID = source.groupID {
                    previousGroupIDs[source.id] = groupID
                }
                modelContext.delete(source)
            }
            for (index, backup) in backupSources.enumerated() {
                let source = PaymentSource(
                    id: backup.id,
                    name: backup.name,
                    colorHex: backup.colorHex ?? ColorPalette.next(forCount: index),
                    sortOrder: backup.sortOrder ?? index,
                    groupID: hasGroupsInBackup ? backup.groupID : previousGroupIDs[backup.id]
                )
                source.markDirty()
                modelContext.insert(source)
            }
        }

        if let backupSettings = payload.householdSettings {
            restoreHouseholdSettings(backupSettings)
        }

        for (index, backup) in payload.categories.enumerated() {
            guard let kind = ManagedCategoryKind(rawValue: backup.kind) else { continue }
            let category = CategoryDefinition(
                name: backup.name,
                iconName: backup.iconName,
                kind: kind,
                colorHex: backup.colorHex,
                sortOrder: index,
                id: backup.id ?? UUID()
            )
            category.markDirty()
            modelContext.insert(category)
        }
        for backup in payload.savingsAccounts {
            guard let kind = SavingsAccountKind(rawValue: backup.kind) else { continue }
            let account = SavingsAccount(name: backup.name, kind: kind, amount: backup.amount, id: backup.id ?? UUID())
            account.markDirty()
            modelContext.insert(account)
        }
        for backup in payload.transactions {
            guard let type = TransactionType(rawValue: backup.type) else { continue }
            let transaction = Transaction(
                id: backup.id,
                date: backup.date,
                type: type,
                amount: backup.amount,
                category: .etc,
                memo: backup.memo,
                isRecurring: backup.isRecurring,
                isAppliedRecurring: backup.isAppliedRecurring ?? false,
                categoryKey: Self.restoredCategoryKey(backup.category, remap: [:]),
                paymentSourceID: backup.paymentSourceID,
                recurringSeriesID: backup.recurringSeriesID
            )
            transaction.markDirty()
            modelContext.insert(transaction)
        }
        if let backupConfigs = payload.monthlyConfigs {
            restoreMonthlyConfigs(backupConfigs, merge: false)
        }
    }

    /// 병합 복원: 삭제 없이 id 기준 upsert. 카테고리·저축·결제수단은 이름(+종류)이 같은 항목이 있으면 건너뜁니다.
    private func mergeBackup(_ payload: BackupPayload) {
        // 그룹: 같은 id면 갱신, 같은 이름이면 재사용(id 치환), 아니면 추가
        var groupRemap: [UUID: UUID] = [:]
        var knownGroups = (try? modelContext.fetch(FetchDescriptor<PaymentGroup>())) ?? []
        var groupCount = knownGroups.count
        var nextGroupOrder = (knownGroups.map { $0.sortOrder }.max() ?? -1) + 1
        for backup in payload.paymentGroups ?? [] {
            if let sameID = knownGroups.first(where: { $0.id == backup.id }) {
                sameID.name = backup.name
                if let hex = backup.colorHex { sameID.colorHex = hex }
                if let order = backup.sortOrder { sameID.sortOrder = order }
                if let budget = backup.defaultBudget { sameID.defaultBudget = Self.sanitizedBudget(budget) }
                sameID.markDirty()
            } else if let sameName = knownGroups.first(where: { $0.name == backup.name }) {
                groupRemap[backup.id] = sameName.id
            } else {
                let group = PaymentGroup(
                    id: backup.id,
                    name: backup.name,
                    colorHex: backup.colorHex ?? ColorPalette.next(forCount: groupCount),
                    sortOrder: nextGroupOrder,
                    defaultBudget: Self.sanitizedBudget(backup.defaultBudget ?? 0)
                )
                group.markDirty()
                modelContext.insert(group)
                knownGroups.append(group)
                groupCount += 1
                nextGroupOrder += 1
            }
        }
        // 분류의 groupID는 파일에 paymentGroups 키가 있을 때만 적용합니다.
        let hasGroupsInBackup = payload.paymentGroups != nil
        func restoredGroupID(_ id: UUID?) -> UUID? {
            id.map { groupRemap[$0] ?? $0 }
        }

        // 결제수단
        var paymentSourceRemap: [UUID: UUID] = [:]
        let localSources = (try? modelContext.fetch(FetchDescriptor<PaymentSource>())) ?? []
        var sourceCount = localSources.count
        var nextSourceOrder = (localSources.map { $0.sortOrder }.max() ?? -1) + 1
        for backup in payload.paymentSources ?? [] {
            if let sameID = localSources.first(where: { $0.id == backup.id }) {
                sameID.name = backup.name
                if let hex = backup.colorHex { sameID.colorHex = hex }
                if let order = backup.sortOrder { sameID.sortOrder = order }
                if hasGroupsInBackup { sameID.groupID = restoredGroupID(backup.groupID) }
                sameID.markDirty()
            } else if let sameName = localSources.first(where: { $0.name == backup.name }) {
                paymentSourceRemap[backup.id] = sameName.id
            } else {
                let source = PaymentSource(
                    id: backup.id,
                    name: backup.name,
                    colorHex: backup.colorHex ?? ColorPalette.next(forCount: sourceCount),
                    sortOrder: nextSourceOrder,
                    groupID: hasGroupsInBackup ? restoredGroupID(backup.groupID) : nil
                )
                source.markDirty()
                modelContext.insert(source)
                sourceCount += 1
                nextSourceOrder += 1
            }
        }

        // 사용자 카테고리
        var categoryRemap: [UUID: UUID] = [:]
        let localCategories = (try? modelContext.fetch(FetchDescriptor<CategoryDefinition>())) ?? []
        var nextCategoryOrder = (localCategories.map { $0.sortOrder }.max() ?? -1) + 1
        for backup in payload.categories {
            guard let kind = ManagedCategoryKind(rawValue: backup.kind) else { continue }
            if let sameName = localCategories.first(where: { $0.name == backup.name && $0.kind == kind }) {
                if let backupID = backup.id, backupID != sameName.id {
                    categoryRemap[backupID] = sameName.id
                }
                continue
            }
            if let backupID = backup.id, let sameID = localCategories.first(where: { $0.id == backupID }) {
                sameID.name = backup.name
                sameID.iconName = backup.iconName
                sameID.kind = kind
                if let hex = backup.colorHex { sameID.colorHex = hex }
                sameID.markDirty()
                continue
            }
            let category = CategoryDefinition(
                name: backup.name,
                iconName: backup.iconName,
                kind: kind,
                colorHex: backup.colorHex,
                sortOrder: nextCategoryOrder,
                id: backup.id ?? UUID()
            )
            category.markDirty()
            modelContext.insert(category)
            nextCategoryOrder += 1
        }

        // 저축 계좌
        let localAccounts = (try? modelContext.fetch(FetchDescriptor<SavingsAccount>())) ?? []
        for backup in payload.savingsAccounts {
            guard let kind = SavingsAccountKind(rawValue: backup.kind) else { continue }
            if localAccounts.contains(where: { $0.name == backup.name && $0.kind == kind }) {
                continue
            }
            if let backupID = backup.id, let sameID = localAccounts.first(where: { $0.id == backupID }) {
                sameID.name = backup.name
                sameID.kind = kind
                sameID.amount = backup.amount
                sameID.markDirty()
                continue
            }
            let account = SavingsAccount(name: backup.name, kind: kind, amount: backup.amount, id: backup.id ?? UUID())
            account.markDirty()
            modelContext.insert(account)
        }

        // 내역: id 기준 upsert (사진은 유지)
        let localTransactions = (try? modelContext.fetch(FetchDescriptor<Transaction>())) ?? []
        var transactionsByID: [UUID: Transaction] = [:]
        for item in localTransactions where transactionsByID[item.id] == nil {
            transactionsByID[item.id] = item
        }
        for backup in payload.transactions {
            guard let type = TransactionType(rawValue: backup.type) else { continue }
            let key = Self.restoredCategoryKey(backup.category, remap: categoryRemap)
            let sourceID = backup.paymentSourceID.map { paymentSourceRemap[$0] ?? $0 }
            if let local = transactionsByID[backup.id] {
                local.date = backup.date
                local.type = type
                local.amount = backup.amount
                local.categoryKey = key
                local.memo = backup.memo
                local.isRecurring = backup.isRecurring
                if let applied = backup.isAppliedRecurring { local.isAppliedRecurring = applied }
                local.paymentSourceID = sourceID
                if let seriesID = backup.recurringSeriesID { local.recurringSeriesID = seriesID }
                local.markDirty()
            } else {
                let transaction = Transaction(
                    id: backup.id,
                    date: backup.date,
                    type: type,
                    amount: backup.amount,
                    category: .etc,
                    memo: backup.memo,
                    isRecurring: backup.isRecurring,
                    isAppliedRecurring: backup.isAppliedRecurring ?? false,
                    categoryKey: key,
                    paymentSourceID: sourceID,
                    recurringSeriesID: backup.recurringSeriesID
                )
                transaction.markDirty()
                modelContext.insert(transaction)
                transactionsByID[backup.id] = transaction
            }
        }

        if let backupConfigs = payload.monthlyConfigs {
            restoreMonthlyConfigs(backupConfigs, merge: true)
        }

        // 그룹 달별 예산: (치환한 groupID, yearMonth) 기준 upsert. null 값은 건너뜁니다.
        let localGroupBudgets = (try? modelContext.fetch(FetchDescriptor<GroupBudget>())) ?? []
        var groupBudgetsByKey: [String: GroupBudget] = [:]
        for row in localGroupBudgets {
            let key = Self.groupKey(for: row.groupID) + "|" + row.yearMonth
            if groupBudgetsByKey[key] == nil {
                groupBudgetsByKey[key] = row
            }
        }
        for backup in payload.groupBudgets ?? [] {
            guard let budget = backup.budget,
                  SyncMapper.isValidAmount(budget, allowNegative: false),
                  SyncMapper.isValidYearMonth(backup.yearMonth) else {
                continue
            }
            let groupID = groupRemap[backup.groupID] ?? backup.groupID
            let key = Self.groupKey(for: groupID) + "|" + backup.yearMonth
            if let local = groupBudgetsByKey[key] {
                if local.budget != budget {
                    local.budget = budget
                    local.markDirty()
                }
            } else {
                let row = GroupBudget(groupID: groupID, yearMonth: backup.yearMonth, budget: budget)
                row.markDirty()
                modelContext.insert(row)
                groupBudgetsByKey[key] = row
            }
        }

        if let backupSettings = payload.householdSettings {
            restoreHouseholdSettings(backupSettings)
        }
    }

    /// 가계부 설정 복원: 이미 있는 key는 건너뛰고 없는 key만 추가합니다.
    private func restoreHouseholdSettings(_ backupSettings: [BackupHouseholdSetting]) {
        let localSettings = (try? modelContext.fetch(FetchDescriptor<HouseholdSetting>())) ?? []
        var existingKeys = Set(localSettings.map { $0.settingKey })
        for backup in backupSettings {
            guard SyncMapper.isValidSettingKey(backup.key), !existingKeys.contains(backup.key) else { continue }
            existingKeys.insert(backup.key)
            let setting = HouseholdSetting(settingKey: backup.key, settingValue: backup.value)
            setting.markDirty()
            modelContext.insert(setting)
        }
    }

    /// 월별 설정 복원. yearMonth가 unique라서 같은 키는 지우고 새로 넣는 대신 값을 덮어씁니다.
    /// merge == false면 백업에 없는 기존 설정은 삭제합니다(결과적으로 기존 설정은 모두 백업 내용으로 바뀝니다).
    /// merge == true면 아무것도 지우지 않습니다.
    private func restoreMonthlyConfigs(_ backupConfigs: [BackupMonthlyConfig], merge: Bool) {
        var pending: [String: BackupMonthlyConfig] = [:]
        for config in backupConfigs {
            pending[config.yearMonth] = config
        }

        let existingConfigs = (try? modelContext.fetch(FetchDescriptor<MonthlyConfig>())) ?? []
        for config in existingConfigs {
            if let backup = pending[config.yearMonth] {
                config.salaryDay = backup.salaryDay
                config.budget = backup.budget
                config.markDirty()
                pending[config.yearMonth] = nil
            } else if !merge {
                modelContext.delete(config)
            }
        }
        for backup in pending.values {
            let config = MonthlyConfig(yearMonth: backup.yearMonth, salaryDay: backup.salaryDay, budget: backup.budget)
            config.markDirty()
            modelContext.insert(config)
        }
    }

    // MARK: - Financial Calculations (for the target date's month)

    // 지정된 달의 트랜잭션 필터
    public func transactions(for date: Date, scope: TransactionScope = .all) -> [Transaction] {
        let calendar = Calendar.current
        return scopedTransactions(scope).filter { calendar.isDate($0.date, equalTo: date, toGranularity: .month) }
    }

    // 특정 날짜의 트랜잭션 필터
    public func transactions(on date: Date, scope: TransactionScope = .all) -> [Transaction] {
        let calendar = Calendar.current
        return scopedTransactions(scope).filter { calendar.isDate($0.date, inSameDayAs: date) }
    }

    /// 주어진 날짜들(예: 캘린더에 보이는 42일)의 일별 수입/지출 합계.
    /// 키는 각 날짜의 startOfDay이며, 내역이 없는 날은 딕셔너리에 없습니다.
    public func dailyTotals(in dates: [Date], scope: TransactionScope = .all) -> [Date: DailyTotal] {
        guard let firstDate = dates.min(), let lastDate = dates.max() else { return [:] }
        let calendar = Calendar.current
        let rangeStart = firstDate.startOfDay
        let rangeEnd = lastDate.endOfDay

        var totals: [Date: DailyTotal] = [:]
        for transaction in scopedTransactions(scope) where transaction.date >= rangeStart && transaction.date <= rangeEnd {
            let key = calendar.startOfDay(for: transaction.date)
            var total = totals[key] ?? DailyTotal()
            if transaction.type == .income {
                total.income += transaction.amount
            } else {
                total.expense += transaction.amount
            }
            totals[key] = total
        }
        return totals
    }

    // 이번 달 지출 총액 (고정 지출 포함한 모든 지출)
    public func totalExpense(for date: Date, scope: TransactionScope = .all) -> Double {
        transactions(for: date, scope: scope)
            .filter { $0.type == .expense || $0.type == .fixedExpense }
            .reduce(0) { $0 + $1.amount }
    }

    // 이번 달 수입 총액
    public func totalIncome(for date: Date, scope: TransactionScope = .all) -> Double {
        transactions(for: date, scope: scope)
            .filter { $0.type == .income }
            .reduce(0) { $0 + $1.amount }
    }

    // 고정 지출 내역 합계
    public func totalFixedExpense(for date: Date, scope: TransactionScope = .all) -> Double {
        transactions(for: date, scope: scope)
            .filter { $0.type == .fixedExpense }
            .reduce(0) { $0 + $1.amount }
    }

    // 이번 달 저축액 (수입 총액 - 지출 총액)
    public func savings(for date: Date, scope: TransactionScope = .all) -> Double {
        totalIncome(for: date, scope: scope) - totalExpense(for: date, scope: scope)
    }

    // 월간 누적 합계 (순자산 증감 수입 - 지출)
    public func cumulativeMonthlySum(for date: Date, scope: TransactionScope = .all) -> Double {
        return savings(for: date, scope: scope)
    }

    // 연간 합계 (해당 년도의 모든 수입 - 지출)
    public func yearlySum(for date: Date, scope: TransactionScope = .all) -> Double {
        let calendar = Calendar.current
        let targetYear = calendar.component(.year, from: date)
        let yearTransactions = scopedTransactions(scope).filter { calendar.component(.year, from: $0.date) == targetYear }
        let income = yearTransactions.filter { $0.type == .income }.reduce(0) { $0 + $1.amount }
        let expense = yearTransactions.filter { $0.type == .expense || $0.type == .fixedExpense }.reduce(0) { $0 + $1.amount }
        return income - expense
    }

    /// 예산 사용 현황.
    /// - 기간: 예산 기간 기준(budgetPeriodBasis, 가계부 공유)이 월급날 기준이면 정산 주기(예: 8/25 ~ 9/24),
    ///   달력 한 달이면 대상 날짜 달의 1일 ~ 말일.
    /// - 예산액: scope == .filtered이고 그룹 탭이면 그 그룹의 그 달 예산(달별 지정 ?? 기본, 0 = 미설정).
    ///   그 밖에는 그룹이 있으면 그 달 그룹별 예산 합 + '그룹 없는 지출' 예산(totalGroupBudget),
    ///   그룹이 없으면 월별 설정 예산(없으면 1,000,000).
    /// - 사용액: 범위(scope, 그룹 탭 포함) 내역 중 기간 안의 지출·고정 지출 합.
    /// 읽기 전용이므로 뷰의 body에서 호출해도 됩니다.
    public func budgetStatus(for date: Date, scope: TransactionScope = .all) -> BudgetStatus {
        let info = existingMonthlyConfig(for: date)
        let period: (start: Date, end: Date)
        switch budgetPeriodBasis {
        case .salary:
            period = Date.budgetPeriod(for: date, salaryDayNumber: info.salaryDayNumber)
        case .calendar:
            period = (start: date.startOfMonth.startOfDay, end: date.endOfMonth.endOfDay)
        }

        let yearMonth = date.yearMonthString
        var budget = totalGroupBudget(yearMonth: yearMonth) ?? info.budget
        if scope == .filtered, let group = selectedPaymentGroup {
            budget = groupMonthBudget(groupID: group.id, yearMonth: yearMonth)
        }

        let spent = scopedTransactions(scope).filter {
            $0.date >= period.start && $0.date <= period.end && ($0.type == .expense || $0.type == .fixedExpense)
        }.reduce(0) { $0 + $1.amount }

        return BudgetStatus(budget: budget, spent: spent)
    }

    // 예산 대비 현재 지출률 (읽기 전용)
    public func budgetProgress(for date: Date, scope: TransactionScope = .all) -> Double {
        budgetStatus(for: date, scope: scope).progress
    }

    // 정산 주기 내 발생한 실제 지출 총합 (읽기 전용)
    public func periodExpenseSum(for date: Date, scope: TransactionScope = .all) -> Double {
        budgetStatus(for: date, scope: scope).spent
    }
}

// OCR 일시 저장용 아이템 구조체
public struct OcrTempItem: Identifiable, Equatable {
    public let id: UUID
    public var isChecked: Bool = true
    public var date: Date
    public var type: TransactionType
    public var amount: Double
    public var category: CategoryType
    public var memo: String
    /// 카테고리 키 (기본 카테고리 rawValue 또는 "custom:<uuid 소문자>"). nil이면 category의 rawValue
    public var categoryKey: String?
    /// 결제수단 id (nil = 미지정)
    public var paymentSourceID: UUID?

    public init(
        id: UUID = UUID(),
        date: Date,
        type: TransactionType,
        amount: Double,
        category: CategoryType,
        memo: String,
        categoryKey: String? = nil,
        paymentSourceID: UUID? = nil
    ) {
        self.id = id
        self.date = date
        self.type = type
        self.amount = amount
        self.category = category
        self.memo = memo
        self.categoryKey = categoryKey
        self.paymentSourceID = paymentSourceID
    }
}
