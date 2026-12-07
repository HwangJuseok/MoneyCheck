import Foundation
import SwiftData

@Model
public final class MonthlyConfig {
    @Attribute(.unique) public var yearMonth: String // Format: "yyyy-MM" (e.g. "2026-09")
    public var salaryDay: Date
    public var budget: Double

    // 동기화 메타데이터
    public var needsSync: Bool = true
    public var modifiedMs: Int = 0

    public init(yearMonth: String, salaryDay: Date, budget: Double) {
        self.yearMonth = yearMonth
        self.salaryDay = salaryDay
        self.budget = budget
    }
}

extension MonthlyConfig: SyncTrackable {}
