import SwiftUI

// 첫 화면 구성 (디자인 시안 README "첫 화면 구성", "첫 화면 구성 2차" + 끌어서 순서 바꾸기).
// 기기에만 저장하는 개인 설정(동기화 안 함). 웹 Prefs와 같은 키 이름·값을 쓰고, 백업 settings에 같은 이름으로 넣는다.
// 연간 합계는 예전 설정(UserSettings.showYearlyTotal, 백업 settings.showYearlyTotal)을 그대로 쓴다.

/// 저장 키 (웹·백업과 같은 이름)
nonisolated enum HomeLayoutKeys {
    static let layout = "homeLayout"
    static let blockOrder = "homeBlockOrder"
    static let showIncome = "homeShowIncome"
    static let showExpense = "homeShowExpense"
    static let showMonthlyTotal = "homeShowMonthlyTotal"
    static let showBudgetBar = "homeShowBudgetBar"
    static let showSourceChips = "homeShowSourceChips"
    static let showDayAmounts = "homeShowDayAmounts"
    static let showSpendCircles = "homeShowSpendCircles"
    static let lastPreset = "homeLastPreset"

    /// Bool 스위치 키 (연간 합계 제외)
    static let toggleKeys = [showIncome, showExpense, showMonthlyTotal, showBudgetBar, showSourceChips, showDayAmounts, showSpendCircles]
}

/// 순서를 바꿀 수 있는 블록. 위쪽 막대와 그룹 캡슐은 늘 맨 위 색 판 안에 있다.
nonisolated enum HomeBlock: String, CaseIterable, Identifiable, Sendable {
    case summary
    /// 결제수단 칩 + 달력
    case calendar
    /// 선택한 날 목록
    case dayList

    var id: String { rawValue }

    var title: String {
        switch self {
        case .summary: return "요약"
        case .calendar: return "달력"
        case .dayList: return "선택한 날 목록"
        }
    }

    var detail: String {
        switch self {
        case .summary: return "수입·지출·합계와 남은 예산"
        case .calendar: return "결제수단 칩과 함께 움직여요"
        case .dayList: return "고른 날의 내역"
        }
    }

    static let defaultOrder: [HomeBlock] = [.summary, .calendar, .dayList]

    /// "summary,calendar,dayList" → 블록 순서. 세 블록이 한 번씩 다 있지 않으면 nil.
    static func parseOrder(_ raw: String?) -> [HomeBlock]? {
        guard let raw else { return nil }
        let blocks = raw.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }.compactMap(HomeBlock.init(rawValue:))
        guard blocks.count == allCases.count, Set(blocks).count == allCases.count else { return nil }
        return blocks
    }

    static func encode(_ order: [HomeBlock]) -> String {
        order.map(\.rawValue).joined(separator: ",")
    }
}

/// 화면 배치 템플릿. custom = 끌어서 직접 바꾼 순서(템플릿과 다름).
nonisolated enum HomeLayout: String, CaseIterable, Identifiable, Sendable {
    case summaryFirst
    case calendarFirst
    case weekly
    case custom

    static let defaultValue: HomeLayout = .summaryFirst
    /// 설정 화면의 템플릿 카드 (직접 배치는 카드가 아니다)
    static let templates: [HomeLayout] = [.summaryFirst, .calendarFirst, .weekly]

    var id: String { rawValue }

    /// 모르는 값이면 요약 먼저
    init(storedValue: String?) {
        self = storedValue.flatMap(HomeLayout.init(rawValue:)) ?? .defaultValue
    }

    var displayName: String {
        switch self {
        case .summaryFirst: return "요약 먼저"
        case .calendarFirst: return "달력 먼저"
        case .weekly: return "주간 달력"
        case .custom: return "직접 배치"
        }
    }

    var caption: String {
        switch self {
        case .summaryFirst: return "처음 설정"
        case .calendarFirst: return "달력이 위로"
        case .weekly: return "내역을 크게"
        case .custom: return "직접 바꾼 순서"
        }
    }

    /// 템플릿의 블록 순서 (custom은 nil)
    var templateOrder: [HomeBlock]? {
        switch self {
        case .summaryFirst, .weekly: return [.summary, .calendar, .dayList]
        case .calendarFirst: return [.calendar, .summary, .dayList]
        case .custom: return nil
        }
    }

    /// 달력을 고른 날이 있는 한 주로 접어 보이는지
    var isWeekly: Bool { self == .weekly }

    /// 직접 바꾼 순서에 맞는 배치: 지금 배치의 순서와 같으면 그대로, 다른 템플릿과 같으면 그 템플릿(주간 달력 제외), 아니면 직접 배치
    static func matching(order: [HomeBlock], current: HomeLayout) -> HomeLayout {
        if current.templateOrder == order { return current }
        if let match = [HomeLayout.summaryFirst, .calendarFirst].first(where: { $0.templateOrder == order }) {
            return match
        }
        return .custom
    }
}

/// 보이는 항목 프리셋 (저장하지 않고 스위치 값에서 계산한다)
nonisolated enum HomePreset: String, CaseIterable, Identifiable, Sendable {
    case simple
    case normal
    case detailed

    var id: String { rawValue }

    var displayName: String {
        switch self {
        case .simple: return "간단"
        case .normal: return "보통"
        case .detailed: return "자세히"
        }
    }

    var visibility: HomeVisibility {
        switch self {
        case .simple:
            return HomeVisibility(income: false, expense: true, monthlyTotal: false, yearlyTotal: false,
                                  budgetBar: true, sourceChips: false, dayAmounts: true, spendCircles: false)
        case .normal:
            return HomeVisibility(income: true, expense: true, monthlyTotal: true, yearlyTotal: false,
                                  budgetBar: true, sourceChips: true, dayAmounts: true, spendCircles: true)
        case .detailed:
            return .all
        }
    }
}

/// 첫 화면에 보이는 항목 8개
nonisolated struct HomeVisibility: Equatable, Sendable {
    var income: Bool
    var expense: Bool
    var monthlyTotal: Bool
    var yearlyTotal: Bool
    var budgetBar: Bool
    var sourceChips: Bool
    var dayAmounts: Bool
    var spendCircles: Bool

    static let all = HomeVisibility(income: true, expense: true, monthlyTotal: true, yearlyTotal: true,
                                    budgetBar: true, sourceChips: true, dayAmounts: true, spendCircles: true)

    func withYearly(_ on: Bool) -> HomeVisibility {
        var copy = self
        copy.yearlyTotal = on
        return copy
    }

    /// 요약 숫자가 모두 꺼져 있으면(직접 고친 값, 오래된 백업) 지출을 켠다
    var normalized: HomeVisibility {
        var copy = self
        if !income && !expense && !monthlyTotal && !yearlyTotal {
            copy.expense = true
        }
        return copy
    }

    var summaryCount: Int {
        [income, expense, monthlyTotal, yearlyTotal].filter { $0 }.count
    }

    /// 프리셋과 정확히 같으면 그 프리셋, 아니면 nil(직접 구성)
    var matchingPreset: HomePreset? {
        HomePreset.allCases.first { $0.visibility == self }
    }

    /// 다른 스위치 개수
    func differenceCount(from other: HomeVisibility) -> Int {
        let pairs: [(Bool, Bool)] = [
            (income, other.income), (expense, other.expense), (monthlyTotal, other.monthlyTotal), (yearlyTotal, other.yearlyTotal),
            (budgetBar, other.budgetBar), (sourceChips, other.sourceChips), (dayAmounts, other.dayAmounts), (spendCircles, other.spendCircles)
        ]
        return pairs.filter { $0.0 != $0.1 }.count
    }

    /// "직접 구성" 안내의 기준 프리셋: 마지막으로 누른 프리셋, 없으면 차이가 가장 적은 프리셋(같으면 자세히 → 보통 → 간단)
    func basePreset(lastChosen: HomePreset?) -> HomePreset {
        if let lastChosen { return lastChosen }
        return [HomePreset.detailed, .normal, .simple].min { differenceCount(from: $0.visibility) < differenceCount(from: $1.visibility) } ?? .detailed
    }
}

/// 첫 화면 구성 저장값 묶음 (뷰에서 @AppStorage로 읽고 쓴다). 연간 합계는 UserSettings에 있어 따로 넘긴다.
struct HomeLayoutPrefs: DynamicProperty {
    @AppStorage(HomeLayoutKeys.layout) var layoutRaw = HomeLayout.defaultValue.rawValue
    @AppStorage(HomeLayoutKeys.blockOrder) var blockOrderRaw = HomeBlock.encode(HomeBlock.defaultOrder)
    @AppStorage(HomeLayoutKeys.showIncome) var showIncome = true
    @AppStorage(HomeLayoutKeys.showExpense) var showExpense = true
    @AppStorage(HomeLayoutKeys.showMonthlyTotal) var showMonthlyTotal = true
    @AppStorage(HomeLayoutKeys.showBudgetBar) var showBudgetBar = true
    @AppStorage(HomeLayoutKeys.showSourceChips) var showSourceChips = true
    @AppStorage(HomeLayoutKeys.showDayAmounts) var showDayAmounts = true
    @AppStorage(HomeLayoutKeys.showSpendCircles) var showSpendCircles = true
    @AppStorage(HomeLayoutKeys.lastPreset) var lastPresetRaw = ""

    var layout: HomeLayout {
        HomeLayout(storedValue: layoutRaw)
    }

    /// 실제로 쓰는 블록 순서: 템플릿이면 템플릿 순서, 직접 배치면 저장한 순서(깨졌으면 처음 순서)
    var order: [HomeBlock] {
        layout.templateOrder ?? HomeBlock.parseOrder(blockOrderRaw) ?? HomeBlock.defaultOrder
    }

    var lastPreset: HomePreset? {
        HomePreset(rawValue: lastPresetRaw)
    }

    /// 저장한 스위치 그대로 (정리 전)
    func rawVisibility(yearlyTotal: Bool) -> HomeVisibility {
        HomeVisibility(income: showIncome, expense: showExpense, monthlyTotal: showMonthlyTotal, yearlyTotal: yearlyTotal,
                       budgetBar: showBudgetBar, sourceChips: showSourceChips, dayAmounts: showDayAmounts, spendCircles: showSpendCircles)
    }

    /// 화면에 쓰는 스위치 (요약 숫자가 다 꺼져 있으면 지출을 켠다)
    func visibility(yearlyTotal: Bool) -> HomeVisibility {
        rawVisibility(yearlyTotal: yearlyTotal).normalized
    }

    /// 연간 합계를 뺀 일곱 스위치를 한 번에 저장한다
    func store(_ visibility: HomeVisibility) {
        showIncome = visibility.income
        showExpense = visibility.expense
        showMonthlyTotal = visibility.monthlyTotal
        showBudgetBar = visibility.budgetBar
        showSourceChips = visibility.sourceChips
        showDayAmounts = visibility.dayAmounts
        showSpendCircles = visibility.spendCircles
    }

    /// 템플릿 고르기: 배치와 순서를 함께 저장
    func choose(layout newLayout: HomeLayout) {
        guard let order = newLayout.templateOrder else { return }
        layoutRaw = newLayout.rawValue
        blockOrderRaw = HomeBlock.encode(order)
    }

    /// 직접 바꾼 순서 저장 (맞는 템플릿이 있으면 그 배치, 아니면 직접 배치)
    func reorder(to newOrder: [HomeBlock]) {
        blockOrderRaw = HomeBlock.encode(newOrder)
        layoutRaw = HomeLayout.matching(order: newOrder, current: layout).rawValue
    }
}

/// 백업에서 첫 화면 구성·숫자 글꼴을 쓰고 읽는 도우미 (UserDefaults)
nonisolated enum HomeLayoutBackup {
    static func readBool(_ key: String) -> Bool {
        UserDefaults.standard.object(forKey: key) as? Bool ?? true
    }
}
