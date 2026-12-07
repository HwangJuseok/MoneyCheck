import Foundation
import SwiftUI

/// 내역의 카테고리 키(기본 카테고리 rawValue 또는 "custom:<uuid 소문자>")를 화면 표시용으로 해석한 결과
public struct ResolvedCategory: Identifiable, Hashable {
    /// 내역에 저장하는 키. 기본 카테고리는 CategoryType rawValue, 사용자 카테고리는 "custom:<uuid 소문자>"
    public let key: String
    public let name: String
    /// SF Symbol 이름
    public let iconName: String
    public let color: Color
    public let photoData: Data?
    public let isBuiltIn: Bool

    public var id: String { key }

    public init(key: String, name: String, iconName: String, color: Color, photoData: Data? = nil, isBuiltIn: Bool) {
        self.key = key
        self.name = name
        self.iconName = iconName
        self.color = color
        self.photoData = photoData
        self.isBuiltIn = isBuiltIn
    }

    /// 사용자 카테고리 키 접두어
    public static let customPrefix = "custom:"

    /// 사용자 카테고리 키: "custom:<uuid 소문자>"
    nonisolated public static func customKey(_ id: UUID) -> String {
        "custom:" + id.uuidString.lowercased()
    }

    /// "custom:<uuid>" 키에서 uuid를 꺼냅니다. 사용자 카테고리 키가 아니면 nil.
    nonisolated public static func customID(fromKey key: String) -> UUID? {
        let prefix = "custom:"
        guard key.hasPrefix(prefix) else { return nil }
        return UUID(uuidString: String(key.dropFirst(prefix.count)))
    }

    /// 기본 카테고리를 해석 결과로 만듭니다.
    public static func builtIn(_ category: CategoryType) -> ResolvedCategory {
        ResolvedCategory(
            key: category.rawValue,
            name: category.rawValue,
            iconName: category.iconName,
            color: category.color,
            photoData: nil,
            isBuiltIn: true
        )
    }

    /// 기본 카테고리이면 그 CategoryType, 사용자 카테고리이면 nil
    public var builtInType: CategoryType? {
        isBuiltIn ? CategoryType(rawValue: key) : nil
    }
}
