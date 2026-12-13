import SwiftUI
import Charts
import UIKit

public enum GraphPeriod: String, CaseIterable, Identifiable {
    case weekly = "주간"
    case monthly = "월간"
    case yearly = "년간"

    public var id: String { self.rawValue }
}

public struct GraphView: View {
    @Environment(\.dismiss) private var dismiss
    @Bindable var viewModel: BudgetViewModel

    @State private var selectedPeriod: GraphPeriod = .monthly
    @State private var isIncomeMode: Bool = false
    /// 2열 배치(iPad)의 오른쪽 패널 안에 넣을 때: 시트 틀(내비게이션·뒤로 버튼) 없이 패널 바탕(paper-fresh) 위에 그린다.
    private let isEmbedded: Bool

    public init(viewModel: BudgetViewModel, embedded: Bool = false) {
        self.viewModel = viewModel
        self.isEmbedded = embedded
    }

    /// 시트에서는 바탕(paper), 패널 안에서는 패널 면(paper-fresh)
    private var pageBackground: Color {
        isEmbedded ? Theme.surface : Theme.background
    }

    struct CategorySummary: Identifiable {
        let category: ResolvedCategory
        let amount: Double
        let percentage: Double

        /// 해석된 카테고리 키 (삭제된 사용자 카테고리는 "기타"로 합쳐집니다)
        var id: String { category.key }
    }

    /// 사용자의 캘린더 시작 요일(1=일요일, 2=월요일)을 반영한 달력. 주간 범위 계산에 사용합니다.
    private var weekCalendar: Calendar {
        var calendar = Calendar.current
        calendar.firstWeekday = viewModel.userSettings?.calendarStartWeekday ?? 1
        return calendar
    }

    private var chartData: [CategorySummary] {
        let calendar = Calendar.current
        let targetDate = viewModel.currentDate
        // 메인 화면에서 고른 그룹 탭의 내역 ([전체]면 전부). 결제수단 칩 숨김은 적용하지 않습니다.
        let scoped = viewModel.groupTabTransactions

        let filtered: [Transaction]
        switch selectedPeriod {
        case .weekly:
            guard let weekRange = weekCalendar.dateInterval(of: .weekOfYear, for: targetDate) else { return [] }
            filtered = scoped.filter {
                $0.date >= weekRange.start && $0.date < weekRange.end
            }
        case .monthly:
            filtered = scoped.filter {
                calendar.isDate($0.date, equalTo: targetDate, toGranularity: .month)
            }
        case .yearly:
            filtered = scoped.filter {
                calendar.isDate($0.date, equalTo: targetDate, toGranularity: .year)
            }
        }

        let typeFiltered = filtered.filter { transaction in
            if isIncomeMode {
                return transaction.type == .income
            } else {
                return transaction.type == .expense || transaction.type == .fixedExpense
            }
        }

        // 해석된 키로 묶습니다. 해석 실패(삭제된 사용자 카테고리 등)는 "기타"로 합쳐집니다.
        var amountsByKey: [String: Double] = [:]
        for transaction in typeFiltered {
            let key = viewModel.resolvedCategory(forKey: transaction.categoryKey).key
            amountsByKey[key, default: 0] += transaction.amount
        }
        let totalAmount = typeFiltered.reduce(0.0) { $0 + $1.amount }

        guard totalAmount > 0 else { return [] }

        let summaries: [CategorySummary] = amountsByKey.map { entry -> CategorySummary in
            CategorySummary(
                category: viewModel.resolvedCategory(forKey: entry.key),
                amount: entry.value,
                percentage: entry.value / totalAmount
            )
        }
        return summaries.sorted { $0.amount > $1.amount }
    }

    public var body: some View {
        if isEmbedded {
            VStack(spacing: 0) {
                embeddedControls
                periodNavigatorHeader

                ScrollView {
                    reportContent
                        .padding(.vertical)
                }
            }
        } else {
            NavigationStack {
                ZStack {
                    Theme.background.ignoresSafeArea()

                    VStack(spacing: 0) {
                        reportHeader
                        modePicker
                        periodNavigatorHeader

                        ScrollView {
                            reportContent
                                .padding(.vertical)
                        }
                    }
                }
            }
        }
    }

    @ViewBuilder
    private var reportContent: some View {
        let summaries = chartData

        if summaries.isEmpty {
            MCEmptyState(systemImage: "chart.pie", message: "작성된 내역이 없어요")
                .padding(.horizontal, MCSpace.screen)
                .padding(.top, 72)
        } else {
            VStack(spacing: MCSpace.xl) {
                donutChart(summaries)
                categoryList(summaries)
            }
        }
    }

    // MARK: - Donut Chart

    /// 도넛: 조각 사이 2pt 틈(양쪽 1pt씩 안으로 줄여 종이 바탕이 비쳐 보임),
    /// 가운데 caption + 합계(heading, 고정폭 숫자)
    private func donutChart(_ summaries: [CategorySummary]) -> some View {
        let total = summaries.reduce(0.0) { $0 + $1.amount }
        // 조각이 하나뿐이면 틈 없이 온전한 고리로 그린다.
        let gapInset: CGFloat = summaries.count > 1 ? 1 : 0

        return Chart(summaries) { summary in
            SectorMark(
                angle: .value("금액", summary.amount),
                innerRadius: .ratio(0.6),
                angularInset: gapInset
            )
            .foregroundStyle(summary.category.color)
        }
        .chartLegend(.hidden)
        .frame(height: 220)
        .overlay {
            donutCenterLabel(total: total)
        }
        .padding(.horizontal, MCSpace.sheet)
        .padding(.top, MCSpace.xs)
    }

    private func donutCenterLabel(total: Double) -> some View {
        VStack(spacing: MCSpace.xxs) {
            Text(isIncomeMode ? "총 수입" : "총 지출")
                .mcFont(.caption)
                .foregroundStyle(Theme.textSecondary)
            Text("\(Int(total).formatted())원")
                .monospacedDigit()
                .mcFont(.heading)
                .foregroundStyle(Theme.text)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
        }
        .frame(maxWidth: 120)
    }

    // MARK: - Category List

    /// 범례: 색 점 + 아이콘 + 이름 | 퍼센트 | 금액. 퍼센트·금액은 두 열로 오른쪽 정렬(고정폭 숫자).
    private func categoryList(_ summaries: [CategorySummary]) -> some View {
        VStack(alignment: .leading, spacing: MCSpace.xs) {
            Text("카테고리별 상세 비율")
                .mcFont(.heading)
                .foregroundStyle(Theme.text)

            Grid(alignment: .leading, horizontalSpacing: MCSpace.sm, verticalSpacing: 0) {
                ForEach(summaries) { summary in
                    categoryRow(summary)
                    if summary.id != summaries.last?.id {
                        Rectangle()
                            .fill(Theme.rule)
                            .frame(height: 1)
                            .gridCellUnsizedAxes(.horizontal)
                            .accessibilityHidden(true)
                    }
                }
            }
        }
        .padding(.horizontal, MCSpace.sheet)
    }

    private func categoryRow(_ summary: CategorySummary) -> some View {
        GridRow {
            HStack(spacing: MCSpace.sm) {
                Circle()
                    .fill(summary.category.color)
                    .frame(width: 10, height: 10)
                    .accessibilityHidden(true)

                categorySymbol(summary.category)
                    .accessibilityHidden(true)

                Text(summary.category.name)
                    .mcFont(.subhead)
                    .foregroundStyle(Theme.text)
                    .lineLimit(1)
            }
            .frame(maxWidth: .infinity, minHeight: MCSpace.minTap, alignment: .leading)

            Text("\(Int(summary.percentage * 100))%")
                .monospacedDigit()
                .mcFont(.subhead)
                .foregroundStyle(Theme.textSecondary)
                .lineLimit(1)
                .gridColumnAlignment(.trailing)

            Text("\(Int(summary.amount).formatted())원")
                .monospacedDigit()
                .mcFont(.bodyStrong)
                .foregroundStyle(Theme.text)
                .lineLimit(1)
                .gridColumnAlignment(.trailing)
        }
    }

    @ViewBuilder
    private func categorySymbol(_ category: ResolvedCategory) -> some View {
        if let data = category.photoData, let image = UIImage(data: data) {
            Image(uiImage: image)
                .resizable()
                .scaledToFill()
                .frame(width: 18, height: 18)
                .clipShape(Circle())
        } else {
            Image(systemName: category.iconName)
                .font(.footnote)
                .foregroundStyle(category.color)
                .frame(width: 18)
        }
    }

    // MARK: - Headers

    private var reportHeader: some View {
        HStack(spacing: 0) {
            CircularBackButton {
                dismiss()
            }

            Spacer()

            periodMenu
        }
        // 보이는 원의 왼쪽 끝이 화면 여백(16)에 오도록 눌림 영역 여유(2)만큼 줄인다.
        .padding(.leading, MCSpace.screen - (MCSpace.minTap - CircleIconLabel.visibleSize) / 2)
        .padding(.trailing, MCSpace.screen)
        .padding(.top, MCSpace.xs)
    }

    /// 패널 안(시트 틀 없음): 수입/지출 선택과 기간 메뉴를 한 줄에 (웹 GraphContent embedded와 같은 배치)
    private var embeddedControls: some View {
        HStack(spacing: MCSpace.sm) {
            incomeExpensePicker

            periodMenu
        }
        .padding(.horizontal, MCSpace.md)
        .padding(.top, MCSpace.xs)
    }

    /// 기간 메뉴 (주간·월간·년간)
    private var periodMenu: some View {
        Menu {
            Picker("기간 설정", selection: $selectedPeriod) {
                ForEach(GraphPeriod.allCases) { period in
                    Text(period.rawValue).tag(period)
                }
            }
        } label: {
            HStack(spacing: MCSpace.xxs) {
                Text(selectedPeriod.rawValue)
                    .mcFont(.label)
                Image(systemName: "chevron.down")
                    .font(.caption2.weight(.bold))
            }
            .foregroundStyle(Theme.text)
            .padding(.horizontal, MCSpace.sm)
            .frame(minHeight: 34)
            .background(Theme.control, in: Capsule())
            .frame(minHeight: MCSpace.minTap)
            .contentShape(Rectangle())
        }
    }

    /// 지출/수입 선택: 따뜻한 세그먼트(MCSegmentedPicker). false = 지출, true = 수입
    private var incomeExpensePicker: some View {
        MCSegmentedPicker("수입 지출 선택", selection: $isIncomeMode, options: [false, true]) { isIncome in
            isIncome ? "수입" : "지출"
        }
    }

    private var modePicker: some View {
        incomeExpensePicker
            .padding(.horizontal, MCSpace.sheet)
            .padding(.top, MCSpace.md)
    }

    private var periodNavigatorHeader: some View {
        HStack(spacing: 0) {
            periodArrow(systemImage: "chevron.left") {
                navigatePeriod(by: -1)
            }
            .accessibilityLabel(periodNavLabels.previous)

            Spacer(minLength: MCSpace.xs)

            VStack(spacing: 0) {
                Text(periodTitle)
                    .monospacedDigit()
                    .mcFont(.heading)
                    .foregroundStyle(Theme.text)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)

                // 그룹 탭을 골랐을 때만: 어느 그룹의 그래프인지 기간 제목 아래 작게 ([전체]면 표시 없음)
                if let group = viewModel.selectedPaymentGroup {
                    Text(group.name)
                        .mcFont(.caption)
                        .foregroundStyle(Theme.textSecondary)
                        .lineLimit(1)
                        .accessibilityLabel("\(group.name) 그룹")
                }
            }

            Spacer(minLength: MCSpace.xs)

            periodArrow(systemImage: "chevron.right") {
                navigatePeriod(by: 1)
            }
            .accessibilityLabel(periodNavLabels.next)
        }
        .padding(.horizontal, MCSpace.xs)
        .padding(.top, MCSpace.xs)
        .background(pageBackground)
    }

    /// 이전/다음 기간 화살표: 눌림 영역 44
    private func periodArrow(systemImage: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: systemImage)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(Theme.textSecondary)
                .frame(width: MCSpace.minTap, height: MCSpace.minTap)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    /// 이전/다음 기간 화살표의 읽어 주는 이름 (웹 GraphSheet의 PERIOD_NAV_LABELS와 같은 문구)
    private var periodNavLabels: (previous: String, next: String) {
        switch selectedPeriod {
        case .weekly: return ("이전 주", "다음 주")
        case .monthly: return ("이전 달", "다음 달")
        case .yearly: return ("이전 해", "다음 해")
        }
    }

    private var periodTitle: String {
        let date = viewModel.currentDate

        switch selectedPeriod {
        case .weekly:
            let calendar = weekCalendar
            guard let range = calendar.dateInterval(of: .weekOfYear, for: date) else { return "" }
            // range.end는 다음 주 첫날(포함되지 않음)이므로 하루를 빼서 이번 주 마지막 날을 표시합니다.
            let lastDay = calendar.date(byAdding: .day, value: -1, to: range.end) ?? range.end
            return "\(range.start.koreanMonthDayString) ~ \(lastDay.koreanMonthDayString)"
        case .monthly:
            return date.koreanYearMonthString
        case .yearly:
            return "\(date.year)년"
        }
    }

    private func navigatePeriod(by value: Int) {
        let current = viewModel.currentDate

        var dateComponent = DateComponents()
        switch selectedPeriod {
        case .weekly:
            dateComponent.weekOfYear = value
        case .monthly:
            dateComponent.month = value
        case .yearly:
            dateComponent.year = value
        }

        if let newDate = weekCalendar.date(byAdding: dateComponent, to: current) {
            withMCAnimation(.state) {
                viewModel.currentDate = newDate
            }
        }
    }
}
