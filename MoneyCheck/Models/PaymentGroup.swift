import Foundation
import SwiftData
import SwiftUI

// 그룹(상위 분류) 기능 모델 (docs/GROUPS_PLAN.md §5).
// 모든 저장 속성은 선언부 기본값을 가집니다(경량 마이그레이션). 이름을 바꾸지 마세요.

/// 그룹 (가계부 공유). 분류(PaymentSource)는 groupID로 0~1개 그룹에 속합니다.
@Model
public final class PaymentGroup {
    public var id: UUID = UUID()
    public var name: String = ""
    /// "#RRGGBB"
    public var colorHex: String = "#8395A7"
    public var sortOrder: Int = 0
    /// 그룹 기본 월 예산 (0 = 미설정)
    public var defaultBudget: Double = 0

    // 동기화 메타데이터
    public var needsSync: Bool = true
    public var modifiedMs: Int = 0

    public init(id: UUID = UUID(), name: String, colorHex: String, sortOrder: Int = 0, defaultBudget: Double = 0) {
        self.id = id
        self.name = name
        self.colorHex = colorHex
        self.sortOrder = sortOrder
        self.defaultBudget = defaultBudget
    }

    public var color: Color {
        Color(hex: colorHex)
    }
}

extension PaymentGroup: SyncTrackable {}

/// 그룹의 달별 예산 지정. 서버 PK (household_id, group_id, year_month).
/// 지정 해제는 행을 지우지 않고 budget = nil 로 둡니다(서버가 삭제 행을 되살리지 않으므로).
@Model
public final class GroupBudget {
    public var groupID: UUID = UUID()
    /// "yyyy-MM"
    public var yearMonth: String = ""
    /// nil = 그 달 지정 없음 (그룹 기본 월 예산 사용)
    public var budget: Double? = nil

    // 동기화 메타데이터
    public var needsSync: Bool = true
    public var modifiedMs: Int = 0

    public init(groupID: UUID, yearMonth: String, budget: Double? = nil) {
        self.groupID = groupID
        self.yearMonth = yearMonth
        self.budget = budget
    }
}

extension GroupBudget: SyncTrackable {}

/// 가계부 공유 설정 (key-value). 서버 PK (household_id, key).
/// 예: settingKey "budget_period_basis", settingValue "salary"(기본) / "calendar"
@Model
public final class HouseholdSetting {
    public var settingKey: String = ""
    public var settingValue: String = ""

    // 동기화 메타데이터
    public var needsSync: Bool = true
    public var modifiedMs: Int = 0

    public init(settingKey: String, settingValue: String) {
        self.settingKey = settingKey
        self.settingValue = settingValue
    }
}

extension HouseholdSetting: SyncTrackable {}
