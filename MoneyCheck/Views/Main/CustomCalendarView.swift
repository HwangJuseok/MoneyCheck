import SwiftUI

public struct CustomCalendarView: View {
    @Bindable var viewModel: BudgetViewModel

    private let sundayFirstWeekdays = ["일", "월", "화", "수", "목", "금", "토"]
    let columns = Array(repeating: GridItem(.flexible(), spacing: 0), count: 7)

    // 주말 날짜 색 (현재 달 날짜에만 은은하게 적용)
    private static let sundayColor = Color(red: 0.90, green: 0.30, blue: 0.30)
    private static let saturdayColor = Color(red: 0.30, green: 0.50, blue: 0.90)

    public init(viewModel: BudgetViewModel) {
        self.viewModel = viewModel
    }

    public var body: some View {
        VStack(spacing: 6) {
            weekdayHeader
            calendarGrid
        }
        .padding(.vertical, 2)
        .padding(.horizontal, 12)
        .animation(.easeInOut(duration: 0.28), value: viewModel.currentDate)
    }

    private var startWeekday: Int {
        viewModel.userSettings?.calendarStartWeekday ?? 1
    }

    private var weekdayHeader: some View {
        HStack(spacing: 0) {
            ForEach(weekdays, id: \.self) { day in
                Text(day)
                    .font(.system(size: 12, weight: .medium))
                    .foregroundColor(headerColor(for: day))
                    .frame(maxWidth: .infinity)
            }
        }
        .padding(.top, 4)
        .padding(.bottom, 8)
        .padding(.horizontal, 8)
    }

    private var calendarGrid: some View {
        // 화면에 보이는 42일의 일별 합계를 한 번만 계산합니다. (결제수단 필터 적용)
        let dates = viewModel.currentDate.generateCalendarDates(startingWeekday: startWeekday)
        let totals = viewModel.dailyTotals(in: dates, scope: .filtered)

        return LazyVGrid(columns: columns, spacing: 0) {
            ForEach(dates, id: \.self) { date in
                calendarCell(for: date, total: totals[date.startOfDay])
                    .onTapGesture {
                        select(date)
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
        case "일": return Self.sundayColor.opacity(0.8)
        case "토": return Self.saturdayColor.opacity(0.8)
        default: return .appSecondary
        }
    }

    private func moveMonth(by value: Int) {
        guard let newMonth = Calendar.current.date(byAdding: .month, value: value, to: viewModel.currentDate) else { return }
        withAnimation(.easeInOut(duration: 0.28)) {
            viewModel.currentDate = newMonth
        }
    }

    private func select(_ date: Date) {
        viewModel.selectedDate = date
        // 이전/다음 달 날짜를 누르면 그 달로 이동합니다.
        if !Calendar.current.isDate(date, equalTo: viewModel.currentDate, toGranularity: .month) {
            withAnimation(.easeInOut(duration: 0.28)) {
                viewModel.currentDate = date
            }
        }
    }

    private func dayNumberColor(for date: Date, isCurrentMonth: Bool) -> Color {
        guard isCurrentMonth else { return Color.secondary.opacity(0.35) }
        switch Calendar.current.component(.weekday, from: date) {
        case 1: return Self.sundayColor
        case 7: return Self.saturdayColor
        default: return .primary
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

        VStack(spacing: 2) {
            ZStack {
                if isSelected {
                    RoundedRectangle(cornerRadius: 10)
                        .fill(Color.appSurface)
                        .frame(width: 36, height: 34)
                } else if isToday {
                    RoundedRectangle(cornerRadius: 10)
                        .stroke(Color.appSecondary, lineWidth: 1)
                        .frame(width: 36, height: 34)
                }

                Text("\(date.day)")
                    .font(.system(size: 16, weight: isSelected || isToday ? .semibold : .regular))
                    .foregroundColor(dayNumberColor(for: date, isCurrentMonth: isCurrentMonth))
            }
            .frame(height: 32)

            VStack(spacing: 2) {
                if incomeSum > 0 {
                    Text("+\(formatCompact(incomeSum))")
                        .font(.system(size: 10, weight: .semibold))
                        .foregroundColor(TransactionType.income.color.opacity(isCurrentMonth ? 1 : 0.4))
                        .lineLimit(1)
                } else {
                    Spacer().frame(height: 10)
                }

                if expenseSum > 0 {
                    Text("-\(formatCompact(expenseSum))")
                        .font(.system(size: 10, weight: .semibold))
                        .foregroundColor(TransactionType.expense.color.opacity(isCurrentMonth ? 1 : 0.4))
                        .lineLimit(1)
                } else {
                    Spacer().frame(height: 10)
                }
            }
            .frame(height: 18)
        }
        .frame(height: 52)
        .contentShape(Rectangle())
        .background(Color.clear)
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
