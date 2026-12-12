import SwiftUI

public struct CustomCalendarView: View {
    @Bindable var viewModel: BudgetViewModel
    /// 날짜별 금액 글자 (첫 화면 구성)
    private let showsAmounts: Bool
    /// 지출 원 (첫 화면 구성)
    private let showsSpendCircles: Bool
    /// 주간 달력 배치: 고른 날이 있는 한 주로 접고 "한 달 보기"로 펼친다
    private let isWeeklyLayout: Bool
    /// 주간 달력에서 한 달로 펼쳤는지 (저장하지 않음)
    @Binding private var isWeekExpanded: Bool

    private let sundayFirstWeekdays = ["일", "월", "화", "수", "목", "금", "토"]

    public init(viewModel: BudgetViewModel) {
        self.init(viewModel: viewModel, showsAmounts: true, showsSpendCircles: true, isWeeklyLayout: false, isWeekExpanded: .constant(true))
    }

    init(viewModel: BudgetViewModel, showsAmounts: Bool, showsSpendCircles: Bool, isWeeklyLayout: Bool, isWeekExpanded: Binding<Bool>) {
        self.viewModel = viewModel
        self.showsAmounts = showsAmounts
        self.showsSpendCircles = showsSpendCircles
        self.isWeeklyLayout = isWeeklyLayout
        self._isWeekExpanded = isWeekExpanded
    }

    /// 한 주만 보이는 중인지
    private var isShowingWeek: Bool {
        isWeeklyLayout && !isWeekExpanded
    }

    public var body: some View {
        VStack(spacing: 0) {
            if isWeeklyLayout {
                weekControls
            }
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
        let monthDates = viewModel.currentDate.generateCalendarDates(startingWeekday: startWeekday)
        let monthTotals = viewModel.dailyTotals(in: monthDates, scope: .filtered)
        // 원 크기 기준은 한 주만 보여도 그 달 전체로 정한다(펼쳐도 원 크기가 같게).
        let dailyBudget = spendingScaleBase(dates: monthDates, totals: monthTotals)
        let dates = isShowingWeek ? anchorWeekDates : monthDates
        let totals = isShowingWeek ? viewModel.dailyTotals(in: dates, scope: .filtered) : monthTotals
        let weeks = stride(from: 0, to: dates.count, by: 7).map { start in
            Array(dates[start..<min(start + 7, dates.count)])
        }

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
        .id(isShowingWeek ? "week-\(anchorWeekDates.first?.timeIntervalSince1970 ?? 0)" : viewModel.currentDate.yearMonthString)
        .transition(.opacity)
        .gesture(monthSwipeGesture)
    }

    // MARK: - 주간 달력

    /// 한 주의 기준 날: 고른 날이 보고 있는 달에 있으면 그날, 아니면 이번 달이면 오늘, 아니면 그 달 1일
    private var anchorDate: Date {
        let calendar = Calendar.current
        let month = viewModel.currentDate
        if calendar.isDate(viewModel.selectedDate, equalTo: month, toGranularity: .month) {
            return viewModel.selectedDate
        }
        if calendar.isDate(Date(), equalTo: month, toGranularity: .month) {
            return Date()
        }
        return calendar.date(from: calendar.dateComponents([.year, .month], from: month)) ?? month
    }

    /// 기준 날이 있는 한 주 (시작 요일 설정을 따름)
    private var anchorWeekDates: [Date] {
        let calendar = Calendar.current
        let anchor = anchorDate.startOfDay
        let weekday = calendar.component(.weekday, from: anchor)
        let offset = (weekday - min(max(startWeekday, 1), 7) + 7) % 7
        guard let start = calendar.date(byAdding: .day, value: -offset, to: anchor) else { return [anchor] }
        return (0..<7).compactMap { calendar.date(byAdding: .day, value: $0, to: start) }
    }

    /// 주간 달력 위 줄: ‹ 11월 29일 – 12월 5일 › ······ 한 달 보기 ⌄ (펼치면 "한 주 보기")
    private var weekControls: some View {
        HStack(spacing: 0) {
            if isShowingWeek {
                weekArrow(systemImage: "chevron.left") { moveWeek(by: -1) }
                    .accessibilityLabel("이전 주")
                MCNumberedText(weekRangeTitle, role: .label)
                    .foregroundStyle(Theme.text)
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
                weekArrow(systemImage: "chevron.right") { moveWeek(by: 1) }
                    .accessibilityLabel("다음 주")
            }
            Spacer(minLength: MCSpace.xs)
            Button {
                withMCAnimation(.state) {
                    isWeekExpanded.toggle()
                }
            } label: {
                HStack(spacing: MCSpace.xxs) {
                    Text(isWeekExpanded ? "한 주 보기" : "한 달 보기")
                        .mcFont(.label)
                    Image(systemName: isWeekExpanded ? "chevron.up" : "chevron.down")
                        .font(.footnote.weight(.semibold))
                        .accessibilityHidden(true)
                }
                .foregroundStyle(Theme.accent)
                .frame(minHeight: MCSpace.minTap)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        }
        .padding(.leading, isShowingWeek ? -MCSpace.sm : 0)
    }

    private func weekArrow(systemImage: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: systemImage)
                .font(.footnote.weight(.semibold))
                .foregroundStyle(Theme.textSecondary)
                .frame(width: MCSpace.minTap, height: MCSpace.minTap)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    /// "11월 29일 – 12월 5일"
    private var weekRangeTitle: String {
        let dates = anchorWeekDates
        guard let first = dates.first, let last = dates.last else { return "" }
        return "\(first.month)월 \(first.day)일 – \(last.month)월 \(last.day)일"
    }

    /// 한 주 앞뒤로: 고른 날을 7일 옮기고, 다른 달로 넘어가면 그 달을 보여 준다.
    private func moveWeek(by value: Int) {
        guard let newDate = Calendar.current.date(byAdding: .day, value: 7 * value, to: anchorDate) else { return }
        withMCAnimation(.state) {
            viewModel.selectedDate = newDate
            if !Calendar.current.isDate(newDate, equalTo: viewModel.currentDate, toGranularity: .month) {
                viewModel.currentDate = newDate
            }
        }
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
                // 한 주만 보일 때는 주를 넘긴다.
                if dx < -40 {
                    if isShowingWeek { moveWeek(by: 1) } else { moveMonth(by: 1) }
                } else if dx > 40 {
                    if isShowingWeek { moveWeek(by: -1) } else { moveMonth(by: -1) }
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

    /// 칸 높이 비율. 글자 크기를 키우면 같이 커지고, 달력 전체가 xxLarge에서 멈춘다.
    @ScaledMetric(relativeTo: .caption2) private var cellScale: CGFloat = 1

    /// 칸 높이 (시안: 금액 + 원 68, 금액만 52, 원만 54, 둘 다 끔 40).
    /// 원이 있으면 테 두른 원이 아래 칸 날짜에 닿지 않을 여유 4를 더한다.
    private var cellHeight: CGFloat {
        let base: CGFloat
        switch (showsAmounts, showsSpendCircles) {
        case (true, true): base = 72
        case (true, false): base = 52
        case (false, true): base = 58
        case (false, false): base = 40
        }
        return base * cellScale
    }
    /// 날짜 원 지름 (시안 24, 고른 날·오늘 표시가 붙는 자리)
    @ScaledMetric(relativeTo: .body) private var dateDiameter: CGFloat = 24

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
            if showsAmounts {
                let lines = amountLines(income: incomeSum, expense: expenseSum)
                VStack(spacing: 0) {
                    ForEach(lines.indices, id: \.self) { index in
                        amountLine(lines[index].text, color: lines[index].color)
                    }
                }
                // 금액 글자가 원보다 먼저 자리를 갖는다(원은 남은 높이에 맞춰 줄어든다).
                .fixedSize(horizontal: false, vertical: true)
                .layoutPriority(1)
            }

            if showsSpendCircles {
                SpendingDisc(expense: expenseSum, dailyBudget: dailyBudget)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
                    .padding(.top, 2)
                    .accessibilityHidden(true)
            }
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
