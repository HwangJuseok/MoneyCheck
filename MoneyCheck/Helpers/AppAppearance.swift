import SwiftUI
import UIKit
import Combine

public final class ThemeManager: ObservableObject {
    @Published public private(set) var theme: AppTheme
    @Published public private(set) var fontName: String

    public init(theme: AppTheme = .system, fontName: String = AppFontStyle.system.rawValue) {
        self.theme = theme
        self.fontName = fontName
        Theme.activeTheme = theme
    }

    public func apply(theme: AppTheme) {
        self.theme = theme
        Theme.activeTheme = theme
    }

    public func apply(fontName: String) {
        self.fontName = fontName
    }
}

public enum AppFontStyle: String, CaseIterable, Identifiable {
    case system = "시스템 폰트"
    case serif = "명조체"
    case rounded = "둥근 고딕"
    case monospaced = "고정폭 폰트"
    case caption = "얇은 캡션"

    public var id: String { rawValue }

    public var font: Font {
        switch self {
        case .system: return .body
        case .serif: return registeredFont(family: "Georgia", fallback: .system(.body, design: .serif))
        case .rounded: return registeredFont(family: "Avenir Next", fallback: .system(.body, design: .rounded))
        case .monospaced: return registeredFont(family: "Menlo", fallback: .system(.body, design: .monospaced))
        case .caption: return registeredFont(family: "Helvetica Neue", fallback: .system(.body, weight: .light))
        }
    }

    /// 이 스타일의 글꼴 이름. 시스템 폰트이거나 기기에 없으면 nil (시스템 글꼴 + systemDesign 사용).
    public var family: String? {
        switch self {
        case .system: return nil
        case .serif: return "Georgia"
        case .rounded: return "Avenir Next"
        case .monospaced: return "Menlo"
        case .caption: return "Helvetica Neue"
        }
    }

    /// 기기에 실제로 있는 글꼴만 (없으면 nil)
    var registeredFamily: String? {
        guard let family, UIFont.familyNames.contains(family) else { return nil }
        return family
    }

    /// 글꼴이 없을 때 대신 쓰는 시스템 글꼴 모양
    var systemDesign: Font.Design {
        switch self {
        case .system, .caption: return .default
        case .serif: return .serif
        case .rounded: return .rounded
        case .monospaced: return .monospaced
        }
    }

    private func registeredFont(family: String, fallback: Font) -> Font {
        UIFont.familyNames.contains(family) ? .custom(family, size: 17) : fallback
    }
}

public extension Color {
    static var appBackground: Color {
        Theme.backgroundColor
    }

    static var appSurface: Color {
        Theme.cardBackgroundColor
    }

    static var appPrimary: Color { Theme.primaryTextColor }
    static var appSecondary: Color { Theme.secondaryTextColor }
    static var appDivider: Color { Theme.rule }
}

/// 테마별 역할 색. 값은 DesignTokens.swift의 MCPalette.
/// System 테마는 기기 화면 모드를 따르는 동적 색(밝게 = Light 팔레트, 어둡게 = Dark 팔레트)이라
/// 테마를 바꿀 때만 MainView의 .id(themeManager.theme)로 다시 그리고, 기기 모드 전환은 SwiftUI가 바로 반영한다.
public enum Theme {
    public static var activeTheme: AppTheme = .system

    static var palette: MCPalette {
        switch activeTheme {
        case .system: return .system
        case .light: return .light
        case .dark: return .dark
        case .pink: return .pink
        case .blackPink: return .blackPink
        }
    }

    private static func color(_ key: KeyPath<MCPalette, UIColor>) -> Color {
        Color(uiColor: palette[keyPath: key])
    }

    // MARK: 역할 색 (2-1 토큰)

    /// 바탕 (paper)
    public static var background: Color { color(\.paper) }
    /// 카드·팝오버·입력칸 (paper-fresh)
    public static var surface: Color { color(\.surface) }
    /// 칩·원형 버튼·세그먼트 트랙·키패드 (paper-pressed)
    public static var control: Color { color(\.control) }
    public static var text: Color { color(\.text) }
    public static var textSecondary: Color { color(\.textSecondary) }
    /// 비활성·다른 달 날짜 전용
    public static var faded: Color { color(\.faded) }
    public static var rule: Color { color(\.rule) }
    public static var ruleStrong: Color { color(\.ruleStrong) }
    public static var accent: Color { color(\.accent) }
    public static var onAccent: Color { color(\.onAccent) }
    public static var income: Color { color(\.income) }
    public static var expense: Color { color(\.expense) }
    public static var fixed: Color { color(\.fixed) }
    public static var recurring: Color { color(\.recurring) }
    public static var danger: Color { color(\.danger) }
    public static var sunday: Color { color(\.sunday) }
    public static var saturday: Color { color(\.saturday) }

    // MARK: 기존 이름 (새 역할 색으로 연결)

    public static var backgroundColor: Color { background }
    public static var cardBackgroundColor: Color { surface }
    public static var primaryTextColor: Color { text }
    public static var secondaryTextColor: Color { textSecondary }
    public static var accentColor: Color { accent }

    /// 옅은 보조 강조. Pink 계열에서는 카테고리 색(CategoryType)으로도 쓰여 기존 연분홍을 유지한다.
    public static var secondaryAccentColor: Color {
        switch activeTheme {
        case .pink: return Color(uiColor: UIColor(mcHex: 0xFFB7C5))
        case .blackPink: return Color(uiColor: UIColor(mcHex: 0xFF85B3))
        case .system, .light, .dark: return accent.opacity(0.7)
        }
    }
}

public extension BudgetViewModel {
    var appFont: Font {
        AppFontStyle(rawValue: userSettings?.fontName ?? AppFontStyle.system.rawValue)?.font ?? AppFontStyle.system.font
    }
}
