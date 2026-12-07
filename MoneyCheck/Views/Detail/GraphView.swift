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

    public init(viewModel: BudgetViewModel) {
        self.viewModel = viewModel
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

        let filtered: [Transaction]
        switch selectedPeriod {
        case .weekly:
            guard let weekRange = weekCalendar.dateInterval(of: .weekOfYear, for: targetDate) else { return [] }
            filtered = viewModel.transactions.filter {
                $0.date >= weekRange.start && $0.date < weekRange.end
            }
        case .monthly:
            filtered = viewModel.transactions.filter {
                calendar.isDate($0.date, equalTo: targetDate, toGranularity: .month)
            }
        case .yearly:
            filtered = viewModel.transactions.filter {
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
        NavigationStack {
            ZStack {
                Color.appBackground.ignoresSafeArea()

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

    @ViewBuilder
    private var reportContent: some View {
        let summaries = chartData

        if summaries.isEmpty {
            Text("작성된 내역이 없어요")
                .font(.subheadline)
                .foregroundColor(.appSecondary)
                .frame(maxWidth: .infinity)
                .padding(.top, 100)
        } else {
            VStack(spacing: 24) {
                donutChart(summaries)
                categoryList(summaries)
            }
        }
    }

    // MARK: - Donut Chart

    private func donutChart(_ summaries: [CategorySummary]) -> some View {
        let total = summaries.reduce(0.0) { $0 + $1.amount }

        return Chart(summaries) { summary in
            SectorMark(
                angle: .value("금액", summary.amount),
                innerRadius: .ratio(0.6),
                angularInset: 1.5
            )
            .cornerRadius(3)
            .foregroundStyle(summary.category.color)
        }
        .chartLegend(.hidden)
        .frame(height: 220)
        .overlay {
            donutCenterLabel(total: total)
        }
        .padding(.horizontal, 20)
        .padding(.top, 8)
    }

    private func donutCenterLabel(total: Double) -> some View {
        VStack(spacing: 4) {
            Text(isIncomeMode ? "총 수입" : "총 지출")
                .font(.caption)
                .foregroundColor(.appSecondary)
            Text("\(Int(total).formatted())원")
                .font(.system(size: 17, weight: .bold, design: .rounded))
                .foregroundColor(.primary)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
        }
        .frame(maxWidth: 120)
    }

    // MARK: - Category List

    private func categoryList(_ summaries: [CategorySummary]) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("카테고리별 상세 비율")
                .font(.headline)
                .fontWeight(.bold)
                .foregroundColor(.primary)
                .padding(.leading, 4)

            ForEach(summaries) { summary in
                categoryRow(summary)
                Divider().background(Color.appDivider)
            }
        }
        .padding(.horizontal, 20)
    }

    private func categoryRow(_ summary: CategorySummary) -> some View {
        HStack(spacing: 12) {
            Circle()
                .fill(summary.category.color)
                .frame(width: 12, height: 12)

            categorySymbol(summary.category)

            Text(summary.category.name)
                .font(.subheadline)
                .fontWeight(.medium)
                .foregroundColor(.primary)

            Spacer()

            Text("\(Int(summary.percentage * 100))%")
                .font(.subheadline)
                .fontWeight(.bold)
                .foregroundColor(.gray)

            Text("\(Int(summary.amount).formatted())원")
                .font(.subheadline)
                .fontWeight(.semibold)
                .foregroundColor(.primary)
                .frame(width: 90, alignment: .trailing)
        }
        .padding(.vertical, 4)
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
                .foregroundColor(category.color)
        }
    }

    // MARK: - Headers

    private var reportHeader: some View {
        HStack {
            CircularBackButton {
                dismiss()
            }

            Spacer()

            Menu {
                Picker("기간 설정", selection: $selectedPeriod) {
                    ForEach(GraphPeriod.allCases) { period in
                        Text(period.rawValue).tag(period)
                    }
                }
            } label: {
                HStack(spacing: 5) {
                    Text(selectedPeriod.rawValue)
                    Image(systemName: "chevron.down")
                        .font(.system(size: 10, weight: .bold))
                }
                .font(.system(size: 13, weight: .medium))
                .foregroundColor(.primary)
            }
        }
        .padding(.horizontal, 16)
        .padding(.top, 12)
    }

    private var modePicker: some View {
        Picker("수입 지출 선택", selection: $isIncomeMode) {
            Text("지출").tag(false)
            Text("수입").tag(true)
        }
        .pickerStyle(.segmented)
        .tint(Color(red: 0.92, green: 0.45, blue: 0.38))
        .padding(.horizontal, 20)
        .padding(.top, 18)
    }

    private var periodNavigatorHeader: some View {
        HStack {
            Button {
                navigatePeriod(by: -1)
            } label: {
                Image(systemName: "chevron.left")
                    .padding()
                    .fontWeight(.bold)
                    .foregroundColor(.primary)
            }

            Spacer()

            Text(periodTitle)
                .font(.headline)
                .fontWeight(.bold)
                .foregroundColor(.primary)

            Spacer()

            Button {
                navigatePeriod(by: 1)
            } label: {
                Image(systemName: "chevron.right")
                    .padding()
                    .fontWeight(.bold)
                    .foregroundColor(.primary)
            }
        }
        .padding(.horizontal)
        .padding(.top, 12)
        .background(Color.appBackground)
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
            viewModel.currentDate = newDate
        }
    }
}
