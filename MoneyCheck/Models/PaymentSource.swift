import Foundation
import SwiftData
import SwiftUI

/// 결제수단 (예: 신용카드, 체크카드, 현금). 설정에서 사용자가 관리합니다.
@Model
public final class PaymentSource {
    public var id: UUID = UUID()
    public var name: String = ""
    /// "#RRGGBB"
    public var colorHex: String = "#8395A7"
    public var sortOrder: Int = 0
    /// 소속 그룹 id. nil이거나 없는/삭제된 그룹 id면 "그룹 없음"
    public var groupID: UUID? = nil

    // 동기화 메타데이터
    public var needsSync: Bool = true
    public var modifiedMs: Int = 0

    public init(id: UUID = UUID(), name: String, colorHex: String, sortOrder: Int = 0, groupID: UUID? = nil) {
        self.id = id
        self.name = name
        self.colorHex = colorHex
        self.sortOrder = sortOrder
        self.groupID = groupID
    }

    /// 필터 키 (소문자 uuid 문자열)
    public var filterKey: String {
        id.uuidString.lowercased()
    }

    public var color: Color {
        Color(hex: colorHex)
    }
}

extension PaymentSource: SyncTrackable {}
