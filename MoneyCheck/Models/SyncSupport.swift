import Foundation
import SwiftData

/// 서버에 아직 알리지 못한 로컬 삭제 기록(묘비).
/// 로컬에서는 레코드를 바로 지우고, 동기화 때 서버에 `deleted = true`로 보낸 뒤 이 기록을 지웁니다.
@Model
public final class PendingDeletion {
    /// 지운 레코드의 id (소문자 uuid 문자열)
    public var recordID: String = ""
    /// 서버 테이블 이름 (SyncTable 상수)
    public var tableName: String = ""
    /// 지운 시각 (epoch ms)
    public var deletedMs: Int = 0

    public init(recordID: String, tableName: String, deletedMs: Int) {
        self.recordID = recordID
        self.tableName = tableName
        self.deletedMs = deletedMs
    }
}

/// 동기화 대상 모델 공통 메타데이터.
/// 변경 표시는 VM의 변경 메서드에서만 markDirty()로 합니다. (didSet 사용 금지)
/// 모든 사용처가 MainActor(VM, SyncService)이므로 명시적으로 MainActor로 둡니다.
/// (기본 격리 추론에 따라 '격리된 conformance'로 바뀌어 제네릭 사용이 막히는 경우를 피함)
@MainActor
public protocol SyncTrackable: AnyObject {
    var needsSync: Bool { get set }
    var modifiedMs: Int { get set }
}

public extension SyncTrackable {
    /// 서버에 올려야 하는 상태로 표시하고 수정 시각을 지금으로 바꿉니다.
    /// 기기 시계가 서버(다른 기기)보다 늦어도 내 수정이 이전 값보다 오래된 것으로 취급되지 않도록
    /// 수정 시각은 항상 이전 값보다 커지게 합니다(LWW 단조 증가).
    func markDirty() {
        needsSync = true
        modifiedMs = max(SyncClock.nowMs(), modifiedMs + 1)
    }
}

/// 동기화용 시각 도우미
public enum SyncClock {
    /// 현재 epoch 밀리초
    nonisolated public static func nowMs() -> Int {
        Int(Date().timeIntervalSince1970 * 1000)
    }
}

/// 서버 데이터 테이블 이름
public enum SyncTable {
    public static let transactions = "transactions"
    public static let categories = "categories"
    public static let paymentSources = "payment_sources"
    public static let monthlyConfigs = "monthly_configs"
    public static let savingsAccounts = "savings_accounts"
    public static let paymentGroups = "payment_groups"
    public static let groupBudgets = "group_budgets"
    public static let householdSettings = "household_settings"
}
