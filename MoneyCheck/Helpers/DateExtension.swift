import Foundation

/// DateFormatter 생성 비용이 크므로 한 번만 만들어 재사용합니다. (UI 스레드에서만 사용)
private enum CachedDateFormatters {
    /// DB 키("yyyy-MM")용: 사용자의 달력/지역 설정과 무관하게 항상 같은 문자열을 만듭니다.
    static let yearMonthKey: DateFormatter = {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM"
        return formatter
    }()

    static let koreanYearMonth: DateFormatter = korean("yyyy년 MM월")
    static let koreanDateAndWeekday: DateFormatter = korean("yyyy년 MM월 dd일 eeee")
    static let koreanMonthDay: DateFormatter = korean("M월 d일")
    static let koreanDayHeader: DateFormatter = korean("M월 d일 (E)")
    static let shortMonthDay: DateFormatter = korean("M/d")
    static let dottedDateWithWeekday: DateFormatter = korean("yyyy.MM.dd EEEE")

    private static func korean(_ format: String) -> DateFormatter {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "ko_KR")
        formatter.dateFormat = format
        return formatter
    }
}

extension Date {
    public var year: Int {
        Calendar.current.component(.year, from: self)
    }

    public var month: Int {
        Calendar.current.component(.month, from: self)
    }

    public var day: Int {
        Calendar.current.component(.day, from: self)
    }

    /// DB 키로 사용하는 "yyyy-MM" 문자열 (예: "2026-09")
    public var yearMonthString: String {
        CachedDateFormatters.yearMonthKey.string(from: self)
    }

    /// 서버 동기화용 로컬 달력 날짜 "yyyy-MM-dd" (gregorian, 현재 시간대)
    nonisolated public var dayKeyString: String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.locale = Locale(identifier: "en_US_POSIX")
        calendar.timeZone = TimeZone.current
        let components = calendar.dateComponents([.year, .month, .day], from: self)
        return Self.zeroPadded(components.year ?? 0, width: 4)
            + "-" + Self.zeroPadded(components.month ?? 0, width: 2)
            + "-" + Self.zeroPadded(components.day ?? 0, width: 2)
    }

    /// "yyyy-MM-dd" 문자열을 그 날 로컬 정오(12:00)로 바꿉니다. 형식이 틀리거나 없는 날짜면 nil.
    nonisolated public static func fromDayKey(_ key: String) -> Date? {
        let parts = key.trimmingCharacters(in: .whitespacesAndNewlines).split(separator: "-", omittingEmptySubsequences: false)
        guard parts.count == 3,
              parts[0].count == 4, parts[1].count == 2, parts[2].count == 2,
              let year = Int(parts[0]), let month = Int(parts[1]), let day = Int(parts[2]),
              (1...12).contains(month), (1...31).contains(day) else {
            return nil
        }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone.current
        var components = DateComponents()
        components.year = year
        components.month = month
        components.day = day
        components.hour = 12
        guard let date = calendar.date(from: components) else { return nil }
        // 2월 31일처럼 없는 날짜는 다음 달로 넘어가므로 거부합니다.
        let check = calendar.dateComponents([.year, .month, .day], from: date)
        guard check.year == year, check.month == month, check.day == day else { return nil }
        return date
    }

    nonisolated private static func zeroPadded(_ value: Int, width: Int) -> String {
        let text = String(value)
        return text.count >= width ? text : String(repeating: "0", count: width - text.count) + text
    }

    /// "2026년 09월"
    public var koreanYearMonthString: String {
        CachedDateFormatters.koreanYearMonth.string(from: self)
    }

    /// "2026년 09월 17일 목요일"
    public var koreanDateAndWeekdayString: String {
        CachedDateFormatters.koreanDateAndWeekday.string(from: self)
    }

    /// "9월 17일"
    public var koreanMonthDayString: String {
        CachedDateFormatters.koreanMonthDay.string(from: self)
    }

    /// "9월 17일 (목)"
    public var koreanDayHeaderString: String {
        CachedDateFormatters.koreanDayHeader.string(from: self)
    }

    /// "9/17"
    public var shortMonthDayString: String {
        CachedDateFormatters.shortMonthDay.string(from: self)
    }

    /// "2026.09.17 목요일"
    public var dottedDateWithWeekdayString: String {
        CachedDateFormatters.dottedDateWithWeekday.string(from: self)
    }

    public var startOfMonth: Date {
        Calendar.current.date(from: Calendar.current.dateComponents([.year, .month], from: Calendar.current.startOfDay(for: self)))!
    }

    public var endOfMonth: Date {
        Calendar.current.date(byAdding: DateComponents(month: 1, day: -1), to: self.startOfMonth)!
    }

    public var startOfDay: Date {
        Calendar.current.startOfDay(for: self)
    }

    public var endOfDay: Date {
        var components = DateComponents()
        components.day = 1
        components.second = -1
        return Calendar.current.date(byAdding: components, to: self.startOfDay)!
    }

    // 캘린더 화면용 그리드 날짜들 생성 (일~토 그리드)
    public func generateCalendarDates(startingWeekday: Int = 1) -> [Date] {
        let calendar = Calendar.current
        let start = self.startOfMonth

        let monthWeekday = calendar.component(.weekday, from: start)
        let daysToSubtract = (monthWeekday - startingWeekday + 7) % 7

        guard let calendarStart = calendar.date(byAdding: .day, value: -daysToSubtract, to: start) else { return [] }

        var dates: [Date] = []
        var currentDate = calendarStart

        // 6주 분량(42일)을 표시하여 캘린더 크기를 항상 일정하게 유지
        for _ in 0..<42 {
            dates.append(currentDate)
            if let nextDate = calendar.date(byAdding: .day, value: 1, to: currentDate) {
                currentDate = nextDate
            } else {
                break
            }
        }
        return dates
    }

    // 월급날(일자) 기준으로 해당 날짜가 속한 정산 기간(Start, End)을 반환합니다.
    // 예: 월급날이 25일이고 타겟 날짜가 9월 16일이면, 기간은 8월 25일 ~ 9월 24일입니다.
    // 월급날이 25일이고 타겟 날짜가 9월 28일이면, 기간은 9월 25일 ~ 10월 24일입니다.
    // 월급날이 해당 월에 없으면(예: 31일인데 2월) 그 달의 마지막 날을 월급날로 봅니다.
    public static func budgetPeriod(for targetDate: Date, salaryDayNumber: Int) -> (start: Date, end: Date) {
        let calendar = Calendar.current
        let components = calendar.dateComponents([.year, .month, .day], from: targetDate)

        guard let year = components.year,
              let month = components.month,
              let targetDay = components.day,
              let thisMonthSalary = clampedSalaryDate(year: year, month: month, monthOffset: 0, salaryDay: salaryDayNumber, calendar: calendar) else {
            return (targetDate.startOfMonth.startOfDay, targetDate.endOfMonth.endOfDay)
        }

        let thisMonthSalaryDay = calendar.component(.day, from: thisMonthSalary)

        let start: Date
        let nextSalary: Date?
        if targetDay >= thisMonthSalaryDay {
            // 이번 달 월급날 이후 -> 이번 달 월급날 ~ 다음 달 월급날 전날
            start = thisMonthSalary
            nextSalary = clampedSalaryDate(year: year, month: month, monthOffset: 1, salaryDay: salaryDayNumber, calendar: calendar)
        } else {
            // 이번 달 월급날 이전 -> 지난 달 월급날 ~ 이번 달 월급날 전날
            start = clampedSalaryDate(year: year, month: month, monthOffset: -1, salaryDay: salaryDayNumber, calendar: calendar) ?? targetDate.startOfMonth
            nextSalary = thisMonthSalary
        }

        let end: Date
        if let nextSalary, let dayBefore = calendar.date(byAdding: .day, value: -1, to: nextSalary) {
            end = dayBefore
        } else {
            end = targetDate.endOfMonth
        }

        return (start.startOfDay, end.endOfDay)
    }

    /// (year, month)에서 monthOffset만큼 이동한 달의 월급날. 그 달에 없는 일자면 마지막 날로 보정합니다.
    private static func clampedSalaryDate(year: Int, month: Int, monthOffset: Int, salaryDay: Int, calendar: Calendar) -> Date? {
        guard let firstOfMonth = calendar.date(from: DateComponents(year: year, month: month, day: 1)),
              let shiftedMonth = calendar.date(byAdding: .month, value: monthOffset, to: firstOfMonth),
              let dayRange = calendar.range(of: .day, in: .month, for: shiftedMonth) else {
            return nil
        }
        var components = calendar.dateComponents([.year, .month], from: shiftedMonth)
        components.day = min(max(salaryDay, 1), dayRange.count)
        return calendar.date(from: components)
    }
}
