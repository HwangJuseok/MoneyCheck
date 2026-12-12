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
        .padding(.vertical, 2)
        .padding(.horizontal, MCSpace.sm)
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
                    .foregroundStyle(headerColor(for: day))
                    .frame(maxWidth: .infinity)
            }
        }
        .padding(.top, MCSpace.xxs)
        .padding(.bottom, MCSpace.xs)
    }

    private var calendarGrid: some View {
        // 화면에 보이는 42일의 일별 합계를 한 번만 계산합니다. (결제수단 필터 적용)
        let dates = viewModel.currentDate.generateCalendarDates(startingWeekday: startWeekday)
        let totals = viewModel.dailyTotals(in: dates, scope: .filtered)
        let weeks = stride(from: 0, to: dates.count, by: 7).map { start in
            Array(dates[start..<min(start + 7, dates.count)])
        }

        // 주(행) 사이에 1pt 선
        return VStack(spacing: 0) {
            ForEach(weeks.indices, id: \.self) { index in
                if index > 0 {
                    Rectangle()
                        .fill(Theme.rule)
                        .frame(height: 1)
                        .accessibilityHidden(true)
                }
                HStack(spacing: 0) {
                    ForEach(weeks[index], id: \.self) { date in
                        calendarCell(for: date, total: totals[date.startOfDay])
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

    private func dayNumberColor(for date: Date, isCurrentMonth: Bool, isSelected: Bool) -> Color {
        if isSelected { return Theme.background }
        guard isCurrentMonth else { return Theme.faded }
        switch Calendar.current.component(.weekday, from: date) {
        case 1: return Theme.sunday
        case 7: return Theme.saturday
        default: return Theme.text
        }
    }

    @ViewBuilder
    private func calendarCell(for date: Date, total: DailyTotal?) -> some View {
        let calendar = Calendar.current
        let isToday = calendar.isDateInToday(date)
        let isSelected = calendar.isDate(date, inSameDayAs: viewModel.selectedDate)
        let isCurrentMonth = calendar.isDate(date, equalTo: viewModel.currentDate, toGranularity: .month)
        let incomeSum = total?.income ?? 0
        let expenseSum = total?.expense ?? 0

        VStack(spacing: 1) {
            Text("\(date.day)")
                .fontWeight(isSelected || isToday ? .semibold : nil)
                .monospacedDigit()
                .mcFont(.body)
                .foregroundStyle(dayNumberColor(for: date, isCurrentMonth: isCurrentMonth, isSelected: isSelected))
                .frame(minWidth: 36, minHeight: 32)
                .background {
                    // 선택 = 먹색 채움 + 종이색 글자, 오늘 = 강조색 1.5pt 테두리
                    if isSelected {
                        RoundedRectangle(cornerRadius: MCRadius.sm)
                            .fill(Theme.text)
                    } else if isToday {
                        RoundedRectangle(cornerRadius: MCRadius.sm)
                            .strokeBorder(Theme.accent, lineWidth: 1.5)
                    }
                }

            // 금액은 날짜 바로 아래부터 위로 붙여 쌓고, 빈 줄은 아래에 둔다(웹과 같음).
            // 지출만 있는 날 금액이 칸 아래쪽에 떨어져 다음 주 것처럼 읽히던 문제를 막는다.
            let lines = amountLines(
                income: incomeSum,
                expense: expenseSum,
                isCurrentMonth: isCurrentMonth
            )
            ForEach(0..<2, id: \.self) { index in
                if index < lines.count {
                    amountLine(lines[index].text, color: lines[index].color)
                } else {
                    amountLine(nil, color: .clear)
                }
            }
        }
        .padding(.vertical, 3)
        .frame(maxWidth: .infinity)
        .contentShape(Rectangle())
    }

    /// 칸에 보일 금액 줄(수입 → 지출 순, 있는 것만)
    private func amountLines(income: Double, expense: Double, isCurrentMonth: Bool) -> [(text: String, color: Color)] {
        var lines: [(text: String, color: Color)] = []
        if income > 0 {
            lines.append(("+\(formatCompact(income))", isCurrentMonth ? Theme.income : Theme.faded))
        }
        if expense > 0 {
            lines.append(("-\(formatCompact(expense))", isCurrentMonth ? Theme.expense : Theme.faded))
        }
        return lines
    }

    /// 달력 칸 금액 한 줄. 금액이 없어도 같은 높이의 빈 줄을 두어 칸 높이가 고르게 한다.
    private func amountLine(_ text: String?, color: Color) -> some View {
        Text(text ?? " ")
            .mcFont(.micro)
            .foregroundStyle(color)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
            .opacity(text == nil ? 0 : 1)
            .accessibilityHidden(text == nil)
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
