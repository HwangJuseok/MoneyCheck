import SwiftUI

public struct CustomCalendarView: View {
    @Bindable var viewModel: BudgetViewModel

    private let sundayFirstWeekdays = ["일", "월", "화", "수", "목", "금", "토"]

    public init(viewModel: BudgetViewModel) {
        self.viewModel = viewModel
    }

    public var body: some View {
        VStack(spacing: 0) {
            weekdayHeader
            calendarGrid
        }
        .padding(.top, MCSpace.xxs)
        .padding(.horizontal, MCSpace.screen)
        // 칸 폭이 정해져 있어 아주 큰 글자에서는 달력만 이 크기에서 멈춘다.
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
        .mcAnimation(.state, value: viewModel.currentDate)
    }

    private var startWeekday: Int {
        viewModel.userSettings?.calendarStartWeekday ?? 1
    }

    private var weekdayHeader: some View {
        HStack(spacing: 0) {
            ForEach(weekdays, id: \.self) { day in
                Text(day)
                    .mcFont(.caption)
                    .fontWeight(.semibold)
                    .foregroundStyle(headerColor(for: day))
                    .frame(maxWidth: .infinity)
            }
        }
        .padding(.bottom, MCSpace.xxs)
    }

    private var calendarGrid: some View {
        // 화면에 보이는 42일의 일별 합계를 한 번만 계산합니다. (결제수단 필터 적용)
        let dates = viewModel.currentDate.generateCalendarDates(startingWeekday: startWeekday)
        let totals = viewModel.dailyTotals(in: dates, scope: .filtered)
        let weeks = stride(from: 0, to: dates.count, by: 7).map { start in
            Array(dates[start..<min(start + 7, dates.count)])
        }
        let dailyBudget = spendingScaleBase(dates: dates, totals: totals)

        // 칸 사이에 선을 긋지 않는다(시안 D). 칸 높이는 모두 같다.
        return VStack(spacing: 0) {
            ForEach(weeks.indices, id: \.self) { index in
                HStack(spacing: 0) {
                    ForEach(weeks[index], id: \.self) { date in
                        calendarCell(for: date, total: totals[date.startOfDay], dailyBudget: dailyBudget)
                            .frame(maxWidth: .infinity)
                            .onTapGesture {
                                select(date)
                            }
                    }
                }
            }
        }
        .id(viewModel.currentDate.yearMonthString)
        .transition(.opacity)
        .gesture(monthSwipeGesture)
    }

    /// 씀씀이 원의 기준 = 하루 예산 (월 예산 ÷ 그 달 일수). 예산이 없으면 그 달 지출이 있는 날들의 지출 중앙값.
    /// 월 예산은 대시보드와 같은 budgetStatus(.filtered)라 그룹 탭이면 그 그룹 예산이다(읽기 전용).
    private func spendingScaleBase(dates: [Date], totals: [Date: DailyTotal]) -> Double {
        let month = viewModel.currentDate
        let budget = viewModel.budgetStatus(for: month, scope: .filtered).budget
        let daysInMonth = Calendar.current.range(of: .day, in: .month, for: month)?.count ?? 30
        if budget > 0 {
            return budget / Double(daysInMonth)
        }
        let calendar = Calendar.current
        let spends = dates
            .filter { calendar.isDate($0, equalTo: month, toGranularity: .month) }
            .compactMap { totals[$0.startOfDay]?.expense }
            .filter { $0 > 0 }
            .sorted()
        guard !spends.isEmpty else { return 0 }
        let middle = spends.count / 2
        return spends.count.isMultiple(of: 2) ? (spends[middle - 1] + spends[middle]) / 2 : spends[middle]
    }

    private var monthSwipeGesture: some Gesture {
        // 좌우로 밀면 달이 바뀝니다(왼쪽 = 다음 달). 세로 드래그는 화면 스크롤에 양보합니다.
        DragGesture(minimumDistance: 24, coordinateSpace: .local)
            .onEnded { value in
                let dx = value.translation.width
                let dy = value.translation.height
                guard abs(dx) > abs(dy) * 1.2 else { return }
                if dx < -40 {
                    moveMonth(by: 1)
                } else if dx > 40 {
                    moveMonth(by: -1)
                }
            }
    }

    private var weekdays: [String] {
        let start = min(max(startWeekday, 1), 7)
        return Array(sundayFirstWeekdays[(start - 1)...]) + Array(sundayFirstWeekdays[..<(start - 1)])
    }

    private func headerColor(for weekdaySymbol: String) -> Color {
        switch weekdaySymbol {
        case "일": return Theme.sunday
        case "토": return Theme.saturday
        default: return Theme.textSecondary
        }
    }

    private func moveMonth(by value: Int) {
        guard let newMonth = Calendar.current.date(byAdding: .month, value: value, to: viewModel.currentDate) else { return }
        withMCAnimation(.state) {
            viewModel.currentDate = newMonth
        }
    }

    private func select(_ date: Date) {
        viewModel.selectedDate = date
        // 이전/다음 달 날짜를 누르면 그 달로 이동합니다.
        if !Calendar.current.isDate(date, equalTo: viewModel.currentDate, toGranularity: .month) {
            withMCAnimation(.state) {
                viewModel.currentDate = date
            }
        }
    }

    private func dayNumberColor(for date: Date, isSelected: Bool) -> Color {
        if isSelected { return Theme.onActionFill }
        switch Calendar.current.component(.weekday, from: date) {
        case 1: return Theme.sunday
        case 7: return Theme.saturday
        default: return Theme.text
        }
    }

    /// 칸 높이 (시안 68 + 테 두른 원이 아래 칸 날짜에 닿지 않을 여유 4). 글자 크기를 키우면 같이 커지고,
    /// 달력 전체가 xxLarge에서 멈춘다.
    @ScaledMetric(relativeTo: .caption2) private var cellHeight: CGFloat = 72
    /// 날짜 원 지름 (시안 24, 고른 날·오늘 표시가 붙는 자리)
    @ScaledMetric(relativeTo: .body) private var dateDiameter: CGFloat = 25

    /// 칸 하나: 날짜(고른 날 = 파란 원, 오늘 = 테두리) → 금액 글자(수입 파랑, 지출 빨강) → 씀씀이 원.
    /// 원은 글자 아래 남은 자리에만 그려 금액을 덮지 않는다. 다른 달 날짜는 칸 전체를 흐리게.
    @ViewBuilder
    private func calendarCell(for date: Date, total: DailyTotal?, dailyBudget: Double) -> some View {
        let calendar = Calendar.current
        let isToday = calendar.isDateInToday(date)
        let isSelected = calendar.isDate(date, inSameDayAs: viewModel.selectedDate)
        let isCurrentMonth = calendar.isDate(date, equalTo: viewModel.currentDate, toGranularity: .month)
        let incomeSum = total?.income ?? 0
        let expenseSum = total?.expense ?? 0

        VStack(spacing: 1) {
            Text("\(date.day)")
                .mcNumberFont(.body, size: 15, weight: isSelected || isToday ? .bold : .medium)
                .foregroundStyle(dayNumberColor(for: date, isSelected: isSelected))
                .lineLimit(1)
                .minimumScaleFactor(0.7)
                .frame(width: dateDiameter, height: dateDiameter)
                .background {
                    // 고른 날 = 동작 파랑 채움 + 흰 글자, 오늘 = 먹색 1.5pt 테두리
                    if isSelected {
                        Circle().fill(Theme.actionFill)
                    } else if isToday {
                        Circle().strokeBorder(Theme.text, lineWidth: 1.5)
                    }
                }
                .layoutPriority(2)

            // 금액은 날짜 바로 아래부터 위로 붙여 쌓는다(웹과 같음).
            let lines = amountLines(income: incomeSum, expense: expenseSum)
            VStack(spacing: 0) {
                ForEach(lines.indices, id: \.self) { index in
                    amountLine(lines[index].text, color: lines[index].color)
                }
            }
            // 금액 글자가 원보다 먼저 자리를 갖는다(원은 남은 높이에 맞춰 줄어든다).
            .fixedSize(horizontal: false, vertical: true)
            .layoutPriority(1)

            SpendingDisc(expense: expenseSum, dailyBudget: dailyBudget)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
                .padding(.top, 2)
                .accessibilityHidden(true)
        }
        .frame(maxWidth: .infinity)
        .frame(height: cellHeight, alignment: .top)
        .opacity(isCurrentMonth ? 1 : 0.45)
        .contentShape(Rectangle())
    }

    /// 칸에 보일 금액 줄(수입 → 지출 순, 있는 것만)
    private func amountLines(income: Double, expense: Double) -> [(text: String, color: Color)] {
        var lines: [(text: String, color: Color)] = []
        if income > 0 {
            lines.append(("+\(formatCompact(income))", Theme.income))
        }
        if expense > 0 {
            lines.append(("-\(formatCompact(expense))", Theme.expense))
        }
        return lines
    }

    /// 달력 칸 금액 한 줄 (숫자 글꼴, 칸이 좁으면 줄여서 한 줄에)
    private func amountLine(_ text: String, color: Color) -> some View {
        Text(text)
            .mcNumberFont(.micro, size: 11, weight: .medium)
            .foregroundStyle(color)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
    }

    // MARK: - Compact number formatting

    private static let millionFormatter: NumberFormatter = compactFormatter(suffix: "M")
    private static let thousandFormatter: NumberFormatter = compactFormatter(suffix: "K")
    private static let plainFormatter: NumberFormatter = {
        let formatter = NumberFormatter()
        formatter.numberStyle = .decimal
        formatter.maximumFractionDigits = 0
        formatter.minimumFractionDigits = 0
        return formatter
    }()

    private static func compactFormatter(suffix: String) -> NumberFormatter {
        let formatter = NumberFormatter()
        formatter.numberStyle = .decimal
        formatter.maximumFractionDigits = 1
        formatter.minimumFractionDigits = 0
        formatter.roundingMode = .halfUp
        formatter.positiveSuffix = suffix
        formatter.negativeSuffix = suffix
        return formatter
    }

    private func formatCompact(_ value: Double) -> String {
        let absValue = abs(value)

        if absValue >= 1_000_000 {
            return Self.millionFormatter.string(from: NSNumber(value: value / 1_000_000)) ?? "0"
        } else if absValue >= 1_000 {
            return Self.thousandFormatter.string(from: NSNumber(value: value / 1_000)) ?? "0"
        } else {
            return Self.plainFormatter.string(from: NSNumber(value: value)) ?? "0"
        }
    }
}

/// 씀씀이 원 (시안 D): 지름 = 6 + 9·√(그날 지출 ÷ 하루 예산), 최대 24.
/// 24에서 멈춘 날(하루 예산의 4배 초과)은 바깥에 1.5pt 테를 한 겹 두른다.
/// 칸에 남은 높이보다 크면 그 높이에 맞춰 줄여 아래 칸 날짜에 닿지 않게 한다. 수입은 원을 그리지 않는다.
struct SpendingDisc: View {
    let expense: Double
    let dailyBudget: Double

    static let minDiameter: CGFloat = 6
    static let scale: CGFloat = 9
    static let maxDiameter: CGFloat = 24
    /// 테 두께와 원과 테 사이 틈
    static let ringWidth: CGFloat = 1.5
    static let ringGap: CGFloat = 1.5

    /// (지름, 테를 두르는지). 지출이 없거나 기준이 없으면 nil
    static func size(expense: Double, dailyBudget: Double) -> (diameter: CGFloat, capped: Bool)? {
        guard expense > 0, dailyBudget > 0 else { return nil }
        let raw = minDiameter + scale * CGFloat((expense / dailyBudget).squareRoot())
        return (min(raw, maxDiameter), raw > maxDiameter)
    }

    var body: some View {
        GeometryReader { geometry in
            if let size = Self.size(expense: expense, dailyBudget: dailyBudget) {
                let ringExtra = size.capped ? (Self.ringWidth + Self.ringGap) * 2 : 0
                let available = max(geometry.size.height - ringExtra, 0)
                let diameter = min(size.diameter, max(available, Self.minDiameter))
                Circle()
                    .fill(Theme.spendMark)
                    .frame(width: diameter, height: diameter)
                    .overlay {
                        if size.capped {
                            Circle()
                                .stroke(Theme.spendMark, lineWidth: Self.ringWidth)
                                .padding(-(Self.ringGap + Self.ringWidth / 2))
                        }
                    }
                    .frame(width: geometry.size.width, height: diameter + ringExtra, alignment: .center)
            }
        }
    }
}
