import SwiftUI
import UIKit
import Combine

public final class ThemeManager: ObservableObject {
    @Published public private(set) var theme: AppTheme
    /// '글꼴' (UserSettings.fontName). 글자와 숫자를 모두 정한다 (2026-12 글꼴 합치기).
    @Published public private(set) var fontName: String

    public init(theme: AppTheme = .system, fontName: String = AppFontStyle.defaultStyle.rawValue) {
        self.theme = theme
        self.fontName = fontName
        Theme.activeTheme = theme
        BundledHandmadeFonts.registerAll()
        prepareDownloadedFont()
    }

    public func apply(theme: AppTheme) {
        self.theme = theme
        Theme.activeTheme = theme
    }

    public func apply(fontName: String) {
        self.fontName = fontName
        prepareDownloadedFont()
    }

    /// 내려받는 글자 스타일이면 기기에 받아 둔 파일을 바로 등록한다(앱 시작 때는 첫 화면 전).
    /// 파일이 없거나 깨졌으면 그동안 시스템 글꼴로 보이고, 다시 받은 뒤 화면을 새로 그린다
    /// (백업 복원이나 기기 정리로 파일이 없어진 경우).
    private func prepareDownloadedFont() {
        guard let style = AppFontStyle(rawValue: fontName), style.downloadSpec != nil,
              !FontDownloadManager.registerFromDisk(style) else { return }
        Task { [weak self] in
            guard await FontDownloadManager.shared.ensureAvailable(style), let self, self.fontName == style.rawValue else { return }
            self.objectWillChange.send()
        }
    }
}

public enum AppFontStyle: String, CaseIterable, Identifiable {
    // 목록 순서 = 선언 순서(allCases, 웹 FONT_STYLES와 같음): 기본 주아 → 나머지 무료 글꼴(처음 고를 때 내려받기) →
    // 시스템 스타일(시스템 폰트·명조체·둥근 고딕·고정폭 폰트·얇은 캡션) → 직접 만든 글꼴 5종(맨 끝).
    // 화면 순서만 바꿨다(2026-12-13). 저장 값(rawValue)·백업 형식은 그대로다. rawValue는 웹 FONT_STYLE_LABELS와 같다.
    // 주아(Jua, SIL OFL 1.1): 기본 글꼴. 직접 만든 글꼴처럼 앱에 포함(Fonts/MoneyCheckJua-Regular.ttf, 사용권
    // Fonts/Jua-OFL.txt)하고 앱 시작 때 등록한다(BundledHandmadeFonts.registerAll). 한 벌(보통)뿐이다.
    // 원래 주아는 숫자 폭이 제각각이라 숫자 0~9를 같은 폭으로 맞춘 수정판 "MoneyCheck Jua"를 쓴다
    // (tools/jua-tabular/build.py, 설치된 원래 주아와 이름이 겹치지 않게 이름을 바꿈).
    case jua = "주아"
    // 무료 글꼴: 처음 고를 때 글꼴 파일을 내려받는다 (Services/FontDownloadManager.swift, 명조체 = 고운바탕도 같음).
    // 이 값을 모르는 이전 버전은 시스템 폰트로 읽는다.
    case pretendard = "Pretendard"
    case gaegu = "개구"
    case gowunDodum = "고운돋움"
    // 무료 글꼴 6종 추가(2026-12-13, Google Fonts 공식 저장소, SIL OFL 1.1).
    case doHyeon = "도현"
    case gamjaFlower = "감자꽃"
    // "나눔펜"은 OFL 예약 이름(Nanum)이라 고친 글꼴의 표시 이름으로 못 씀. 옛 값은 FontMerge.renamedNames
    case nanumPen = "펜 손글씨"
    case hiMelody = "하이멜로디"
    case sunflower = "해바라기"
    case bagel = "베이글"
    // 시스템 스타일 (명조체는 고운바탕을 내려받는다)
    case system = "시스템 폰트"
    case serif = "명조체"
    case rounded = "둥근 고딕"
    case monospaced = "고정폭 폰트"
    case caption = "얇은 캡션"
    // 직접 만든 글꼴 5종 (앱에 포함, Fonts/MoneyCheck*-Regular|Bold.ttf). 글자·숫자 모두 이 글꼴로 그린다.
    // 웹·백업 키(dongle 등)는 FontMerge.handmade.
    case dongle = "동글"
    case ttunggle = "뚱글"
    case malang = "말랑"
    case sseukssak = "쓱싹"
    case kongal = "콩알"

    /// 새 설치·고른 적 없는 사용자의 글꼴: 주아 (SwiftData 기본값은 그대로 두고 코드에서 정한다)
    public static let defaultStyle: AppFontStyle = .jua

    public var id: String { rawValue }

    /// 앱 루트에 거는 기본 글꼴(본문). 명시한 글꼴이 없는 TextField·Picker·Toggle 등이 이 글꼴을 쓴다.
    /// .body 텍스트 스타일 기준이라 Dynamic Type을 따른다(MCTextRole.body와 같은 글꼴).
    public var font: Font {
        MCTextRole.body.font(style: self)
    }

    /// 이 스타일의 글꼴 이름. 시스템 폰트이거나 기기에 없으면 nil (시스템 글꼴 + systemDesign 사용).
    public var family: String? {
        switch self {
        case .system: return nil
        // 명조체: iOS에는 기본 설치된 한글 명조가 없어 처음 고를 때 고운바탕을 내려받는다(downloadSpec).
        // 받기 전에는 시스템 세리프(New York, systemDesign .serif)로 보인다(한글은 Apple SD Gothic Neo로 이어 그림).
        case .dongle, .ttunggle, .malang, .sseukssak, .kongal: return nil
        case .rounded: return "Avenir Next"
        case .monospaced: return "Menlo"
        case .caption: return "Helvetica Neue"
        // 앱에 든 MoneyCheckJua-Regular.ttf의 패밀리 이름 (PostScript 이름 MoneyCheckJua-Regular)
        case .jua: return BundledHandmadeFonts.juaFamilyName
        case .serif, .pretendard, .gaegu, .gowunDodum,
             .doHyeon, .gamjaFlower, .nanumPen, .hiMelody, .sunflower, .bagel:
            return downloadSpec?.familyName
        }
    }

    /// 기기에 실제로 있는 글꼴만 (없으면 nil). 내려받는 스타일은 받아서 등록을 마쳤을 때만.
    /// 앱에 든 주아는 등록이 됐을 때만(BundledHandmadeFonts.juaFamily).
    /// 직접 만든 글꼴은 패밀리가 아니라 PostScript 이름으로 고른다(handmadePostScriptName).
    var registeredFamily: String? {
        if downloadSpec != nil { return FontDownloadManager.registeredFamilies[self] }
        if self == .jua { return BundledHandmadeFonts.juaFamily }
        guard let family, UIFont.familyNames.contains(family) else { return nil }
        return family
    }

    /// 글자 크기 보정 배율. 손글씨 글꼴(개구·감자꽃·펜 손글씨·하이멜로디)은 같은 pt에서 글자를 em 상자 안에
    /// 작게 그려(한글 잉크 높이가 주아의 약 0.79~0.87배, 숫자는 0.68~0.80배) 주아만큼 보이도록 키운다.
    /// 그 글꼴을 실제로 쓸 때만 곱한다(받기 전 시스템 글꼴로 그릴 때는 1). 나머지 글꼴은 주아와 10% 안쪽이라 1.
    /// 웹 data/prefs.ts FONT_SIZE_SCALE, styles/themes.css --font-scale과 같은 값.
    var sizeScale: CGFloat {
        switch self {
        case .gaegu: return 1.2
        case .gamjaFlower: return 1.25
        case .nanumPen: return 1.3
        case .hiMelody: return 1.25
        default: return 1
        }
    }

    /// 글꼴이 없을 때 대신 쓰는 시스템 글꼴 모양
    var systemDesign: Font.Design {
        switch self {
        case .jua, .system, .caption, .pretendard, .gaegu, .gowunDodum: return .default
        case .doHyeon, .gamjaFlower, .nanumPen, .hiMelody, .sunflower, .bagel: return .default
        case .dongle, .ttunggle, .malang, .sseukssak, .kongal: return .default
        case .serif: return .serif
        case .rounded: return .rounded
        case .monospaced: return .monospaced
        }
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
    /// 달력 씀씀이 원 (글자로 쓰지 않는다)
    public static var spendMark: Color { color(\.spendMark) }
    /// 동작 채움: 고른 날 원, 내역 추가 버튼
    public static var actionFill: Color { color(\.actionFill) }
    public static var onActionFill: Color { color(\.onActionFill) }
    /// 떠 있는 보조 버튼의 1pt 고리 (BlackPink만, 나머지는 투명)
    public static var floatingEdge: Color { color(\.floatingEdge) }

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
        AppFontStyle(storedValue: userSettings?.fontName).font
    }
}
