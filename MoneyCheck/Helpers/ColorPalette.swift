import Foundation
import SwiftUI

/// 결제수단·카테고리 공용 24색 팔레트 (순서 고정, 웹과 동일). 앞 12색은 처음 팔레트 그대로, 뒤 12색은 추가분.
public enum ColorPalette {
    public static let hexes: [String] = [
        "#FF6B6B", "#FF9F43", "#FECA57", "#1DD1A1",
        "#10B981", "#48DBFB", "#2E86DE", "#5F27CD",
        "#A55EEA", "#FF6B8B", "#8395A7", "#576574",
        "#C0392B", "#E17055", "#D4A017", "#6AB04C",
        "#00897B", "#81ECEC", "#74B9FF", "#1E3799",
        "#6C5CE7", "#E84393", "#8D6E63", "#2D3436"
    ]

    /// 기존 항목 개수로 정하는 새 항목 기본색: (count % 팔레트 개수)번째
    public static func next(forCount count: Int) -> String {
        let total = hexes.count
        let index = ((count % total) + total) % total
        return hexes[index]
    }

    /// index번째 색 (범위를 넘으면 순환)
    public static func color(at index: Int) -> Color {
        Color(hex: next(forCount: index))
    }
}

public extension Color {
    /// "#RRGGBB" 또는 "RRGGBB" 문자열로 색을 만듭니다. 형식이 틀리면 팔레트 회색(#8395A7).
    init(hex: String) {
        var text = hex.trimmingCharacters(in: .whitespacesAndNewlines)
        if text.hasPrefix("#") {
            text.removeFirst()
        }
        var value: UInt64 = 0x8395A7
        if text.count == 6, text.allSatisfy({ $0.isHexDigit }), let parsed = UInt64(text, radix: 16) {
            value = parsed
        }
        let red = Double((value >> 16) & 0xFF) / 255.0
        let green = Double((value >> 8) & 0xFF) / 255.0
        let blue = Double(value & 0xFF) / 255.0
        self.init(red: red, green: green, blue: blue)
    }
}
