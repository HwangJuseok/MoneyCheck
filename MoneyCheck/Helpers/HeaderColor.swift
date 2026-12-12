import SwiftUI
import UIKit

// 상단 색상 (docs/design-comps/README.md "D. 혼합", panels.js).
// 메인 화면 위 판(상단 바·요약·예산 막대)의 색 묶음. 앱 테마와 따로 고르고, 테마도 이 값을 바꾸지 않는다.
// 기기에만 저장하는 보기 취향이라 동기화하지 않는다: @AppStorage(HeaderColor.storageKey), 기본값 basic.
// 웹과 같은 키 이름(headerColor)과 같은 값(basic/sky/cobalt/navy/green/pink), 같은 hex를 쓴다.

/// 위 판 색 한 벌 (panels.js의 bg/fg/sec/btn/cap/track/fill/warn)
nonisolated struct HeaderPanelColors: Sendable {
    /// 판 바탕
    let background: UIColor
    /// 숫자·제목
    let text: UIColor
    /// 라벨·보조 글자
    let label: UIColor
    /// 원형 아이콘 버튼 바탕
    let button: UIColor
    /// 그룹 캡슐 스위치 트랙 바탕 (panels.js cap, 없으면 btn과 같음)
    let cap: UIColor
    /// 예산 막대 바탕
    let track: UIColor
    /// 예산 막대 채움
    let fill: UIColor
    /// 예산 초과 (아이콘·빗금)
    let warn: UIColor
    /// 판이 어두워 흰 글자를 쓰는지 (상태 표시줄 글자색)
    let isDarkPanel: Bool
}

nonisolated enum HeaderColor: String, CaseIterable, Identifiable, Sendable {
    case basic, sky, cobalt, navy, green, pink

    /// UserDefaults 키 (웹 Prefs.headerColor, 백업 settings.headerColor와 같은 이름)
    static let storageKey = "headerColor"
    static let defaultValue: HeaderColor = .basic

    var id: String { rawValue }

    /// 모르는 값이면 basic
    init(storedValue: String?) {
        self = storedValue.flatMap(HeaderColor.init(rawValue:)) ?? .basic
    }

    /// 화면에 보이는 이름 (VoiceOver 이름도 같음)
    var displayName: String {
        switch self {
        case .basic: return "기본"
        case .sky: return "하늘"
        case .cobalt: return "코발트"
        case .navy: return "남색"
        case .green: return "초록"
        case .pink: return "분홍"
        }
    }

    /// 밝은 판이라 견본에 옅은 테두리가 필요한지 (기본, 하늘)
    var isLightSwatch: Bool {
        self == .basic || self == .sky
    }

    func colors(for scheme: ColorScheme) -> HeaderPanelColors {
        scheme == .dark ? dark : light
    }

    private static let yellow: UInt32 = 0xFFD25E

    private static func white(_ alpha: CGFloat) -> UIColor {
        UIColor(white: 1, alpha: alpha)
    }

    private static func black(_ alpha: CGFloat) -> UIColor {
        UIColor(white: 0, alpha: alpha)
    }

    var light: HeaderPanelColors {
        switch self {
        case .basic:
            return HeaderPanelColors(
                background: UIColor(mcHex: 0xFFFFFF), text: UIColor(mcHex: 0x1E2229), label: UIColor(mcHex: 0x5D6472),
                button: UIColor(mcHex: 0xF1F2F4), cap: UIColor(mcHex: 0xF1F2F4),
                track: UIColor(mcHex: 0xE6E8EC), fill: UIColor(mcHex: 0x1E2229),
                warn: UIColor(mcHex: 0xD63A43), isDarkPanel: false)
        case .sky:
            return HeaderPanelColors(
                background: UIColor(mcHex: 0xDCEAFE), text: UIColor(mcHex: 0x0F2347), label: UIColor(mcHex: 0x3E4F6E),
                button: Self.white(0.7), cap: Self.white(0.7),
                track: UIColor(mcHex: 0xBFD3F2), fill: UIColor(mcHex: 0x0F2347),
                warn: UIColor(mcHex: 0xC0263A), isDarkPanel: false)
        case .cobalt:
            return HeaderPanelColors(
                background: UIColor(mcHex: 0x1360E2), text: UIColor(mcHex: 0xFFFFFF), label: UIColor(mcHex: 0xE8EFFD),
                button: Self.white(0.14), cap: Self.black(0.16),
                track: Self.white(0.26), fill: UIColor(mcHex: 0xFFFFFF),
                warn: UIColor(mcHex: Self.yellow), isDarkPanel: true)
        case .navy:
            return HeaderPanelColors(
                background: UIColor(mcHex: 0x1F2D52), text: UIColor(mcHex: 0xFFFFFF), label: UIColor(mcHex: 0xC9D3EA),
                button: Self.white(0.12), cap: Self.black(0.16),
                track: Self.white(0.2), fill: UIColor(mcHex: 0xFFFFFF),
                warn: UIColor(mcHex: Self.yellow), isDarkPanel: true)
        case .green:
            return HeaderPanelColors(
                background: UIColor(mcHex: 0x1F6B50), text: UIColor(mcHex: 0xFFFFFF), label: UIColor(mcHex: 0xD5EDE3),
                button: Self.white(0.14), cap: Self.black(0.16),
                track: Self.white(0.24), fill: UIColor(mcHex: 0xFFFFFF),
                warn: UIColor(mcHex: Self.yellow), isDarkPanel: true)
        case .pink:
            return HeaderPanelColors(
                background: UIColor(mcHex: 0xB83A67), text: UIColor(mcHex: 0xFFFFFF), label: UIColor(mcHex: 0xFFEBF2),
                button: Self.white(0.14), cap: Self.black(0.16),
                track: Self.white(0.26), fill: UIColor(mcHex: 0xFFFFFF),
                warn: UIColor(mcHex: Self.yellow), isDarkPanel: true)
        }
    }

    var dark: HeaderPanelColors {
        switch self {
        case .basic:
            return HeaderPanelColors(
                background: UIColor(mcHex: 0x282C33), text: UIColor(mcHex: 0xECEEF2), label: UIColor(mcHex: 0xA4ABB7),
                button: UIColor(mcHex: 0x353A42), cap: UIColor(mcHex: 0x353A42),
                track: UIColor(mcHex: 0x3A3F48), fill: UIColor(mcHex: 0xC9CED8),
                warn: UIColor(mcHex: 0xFF6B70), isDarkPanel: true)
        case .sky:
            return HeaderPanelColors(
                background: UIColor(mcHex: 0x22344F), text: UIColor(mcHex: 0xE7EFFD), label: UIColor(mcHex: 0xAFC1DF),
                button: Self.white(0.10), cap: Self.white(0.10),
                track: Self.white(0.16), fill: UIColor(mcHex: 0xE7EFFD),
                warn: UIColor(mcHex: Self.yellow), isDarkPanel: true)
        case .cobalt:
            return HeaderPanelColors(
                background: UIColor(mcHex: 0x0F3C93), text: UIColor(mcHex: 0xFFFFFF), label: UIColor(mcHex: 0xD6E2FA),
                button: Self.white(0.12), cap: Self.white(0.12),
                track: Self.white(0.2), fill: UIColor(mcHex: 0xFFFFFF),
                warn: UIColor(mcHex: Self.yellow), isDarkPanel: true)
        case .navy:
            return HeaderPanelColors(
                background: UIColor(mcHex: 0x141C33), text: UIColor(mcHex: 0xFFFFFF), label: UIColor(mcHex: 0xB4C0DC),
                button: Self.white(0.10), cap: Self.white(0.10),
                track: Self.white(0.18), fill: UIColor(mcHex: 0xFFFFFF),
                warn: UIColor(mcHex: Self.yellow), isDarkPanel: true)
        case .green:
            return HeaderPanelColors(
                background: UIColor(mcHex: 0x154634), text: UIColor(mcHex: 0xFFFFFF), label: UIColor(mcHex: 0xBFDCCF),
                button: Self.white(0.10), cap: Self.white(0.10),
                track: Self.white(0.18), fill: UIColor(mcHex: 0xFFFFFF),
                warn: UIColor(mcHex: Self.yellow), isDarkPanel: true)
        case .pink:
            return HeaderPanelColors(
                background: UIColor(mcHex: 0x6E2440), text: UIColor(mcHex: 0xFFFFFF), label: UIColor(mcHex: 0xF5C9D8),
                button: Self.white(0.10), cap: Self.white(0.10),
                track: Self.white(0.2), fill: UIColor(mcHex: 0xFFFFFF),
                warn: UIColor(mcHex: Self.yellow), isDarkPanel: true)
        }
    }
}

/// 위 판 색 (SwiftUI Color). 뷰에서 colorScheme으로 골라 쓴다.
nonisolated struct HeaderPanelStyle: Sendable {
    let background: Color
    let text: Color
    let label: Color
    let button: Color
    /// 그룹 캡슐 스위치 트랙
    let cap: Color
    let track: Color
    let fill: Color
    let warn: Color
    let isDarkPanel: Bool

    init(_ colors: HeaderPanelColors) {
        background = Color(uiColor: colors.background)
        text = Color(uiColor: colors.text)
        label = Color(uiColor: colors.label)
        button = Color(uiColor: colors.button)
        cap = Color(uiColor: colors.cap)
        track = Color(uiColor: colors.track)
        fill = Color(uiColor: colors.fill)
        warn = Color(uiColor: colors.warn)
        isDarkPanel = colors.isDarkPanel
    }

    init(_ headerColor: HeaderColor, scheme: ColorScheme) {
        self.init(headerColor.colors(for: scheme))
    }
}

extension EnvironmentValues {
    /// 위 판 안에서만 설정된다. nil이면 판 밖(일반 화면 색).
    @Entry var headerPanelStyle: HeaderPanelStyle? = nil
}
