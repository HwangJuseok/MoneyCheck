import SwiftUI
import UIKit

// 디자인 토큰 (docs/design-redesign-plan.md 2-1·2-2).
// 색 hex는 이 파일에만 둔다. 화면 코드는 Theme의 역할 색, MCSpace·MCRadius·mcFont를 쓴다.

// MARK: - 색

/// 역할 색 한 벌. 테마마다 하나씩 있고, System 테마는 밝게/어둡게 두 벌을 묶은 동적 색이다.
/// 2026-12 재개편(시안 D. 혼합): 크림 종이·장부선 대신 무채색 바탕에 색은 데이터와 동작 파랑만 갖는다.
/// 메인 화면 위 판의 색은 여기가 아니라 HeaderColor(상단 색상)가 정한다.
nonisolated struct MCPalette: Sendable {
    /// 바탕 (ground)
    let paper: UIColor
    /// 카드·목록 묶음·팝오버·입력칸·칩 (surface)
    let surface: UIColor
    /// 세그먼트 트랙·키패드·채운 컨트롤 (control)
    let control: UIColor
    /// 본문 글자 (ink)
    let text: UIColor
    /// 보조 글자
    let textSecondary: UIColor
    /// 비활성·다른 달 날짜 전용 (faint). 본문 글자로 쓰지 않는다.
    let faded: UIColor
    /// 1pt 구분선
    let rule: UIColor
    /// 진한 구분선·중립 점 (미지정 분류 점 등)
    let ruleStrong: UIColor
    /// 링크·글자로 쓰는 동작 색 (act-text)
    let accent: UIColor
    /// accent로 채운 면 위 글자
    let onAccent: UIColor
    let income: UIColor
    let expense: UIColor
    let fixed: UIColor
    /// "반복" 표시
    let recurring: UIColor
    let danger: UIColor
    let sunday: UIColor
    let saturday: UIColor
    /// 달력 씀씀이 원 (지출 원). 글자로 쓰지 않는다.
    let spendMark: UIColor
    /// 동작 채움 (고른 날 원, 내역 추가 버튼) (act)
    let actionFill: UIColor
    /// actionFill 위 글자·아이콘
    let onActionFill: UIColor
    /// 떠 있는 보조 버튼(영수증)의 1pt 고리. 웹 --shadow-2가 BlackPink에서만 `0 0 0 1px var(--rule)` 고리를 갖는 것과 같다.
    /// 카드·칩·패널에는 테두리를 두지 않는다(웹과 같이 모든 테마에서 없음).
    let floatingEdge: UIColor

    /// Light 테마, System 테마(밝게). 시안 D 밝은 화면 (C의 무채색 바탕)
    static let light = MCPalette(
        paper: UIColor(mcHex: 0xF1F2F4),
        surface: UIColor(mcHex: 0xFFFFFF),
        control: UIColor(mcHex: 0xE1E4E9),
        text: UIColor(mcHex: 0x1E2229),
        textSecondary: UIColor(mcHex: 0x5D6472),
        faded: UIColor(mcHex: 0xA8AEB9),
        rule: UIColor(mcHex: 0xE6E8EC),
        ruleStrong: UIColor(mcHex: 0x8A919D),
        accent: UIColor(mcHex: 0x1F62E0),
        onAccent: UIColor(mcHex: 0xFFFFFF),
        income: UIColor(mcHex: 0x1F62E0),
        expense: UIColor(mcHex: 0xB3222C),
        fixed: UIColor(mcHex: 0x8F5A0A),
        recurring: UIColor(mcHex: 0x1F7A55),
        danger: UIColor(mcHex: 0xB3222C),
        sunday: UIColor(mcHex: 0xB3222C),
        saturday: UIColor(mcHex: 0x1F62E0),
        spendMark: UIColor(mcHex: 0xF0525A),
        actionFill: UIColor(mcHex: 0x1F62E0),
        onActionFill: UIColor(mcHex: 0xFFFFFF),
        floatingEdge: .clear
    )

    /// Dark 테마, System 테마(어둡게). 시안 D 어두운 화면.
    /// 채움 파랑(#2F6BDB, 흰 글자 4.9:1)과 글자 파랑(#76A6FF)을 나눈다.
    static let dark = MCPalette(
        paper: UIColor(mcHex: 0x1D2025),
        surface: UIColor(mcHex: 0x282C33),
        control: UIColor(mcHex: 0x353A42),
        text: UIColor(mcHex: 0xECEEF2),
        textSecondary: UIColor(mcHex: 0xA4ABB7),
        faded: UIColor(mcHex: 0x5A616D),
        rule: UIColor(mcHex: 0x353A42),
        ruleStrong: UIColor(mcHex: 0x7A828F),
        accent: UIColor(mcHex: 0x76A6FF),
        onAccent: UIColor(mcHex: 0x1D2025),
        income: UIColor(mcHex: 0x7FB0FF),
        expense: UIColor(mcHex: 0xFF9DA0),
        fixed: UIColor(mcHex: 0xE2B15B),
        recurring: UIColor(mcHex: 0x7FC8A4),
        danger: UIColor(mcHex: 0xFF9DA0),
        sunday: UIColor(mcHex: 0xFF9DA0),
        saturday: UIColor(mcHex: 0x7FB0FF),
        spendMark: UIColor(mcHex: 0xFF6B70),
        actionFill: UIColor(mcHex: 0x2F6BDB),
        onActionFill: UIColor(mcHex: 0xFFFFFF),
        floatingEdge: .clear
    )

    /// Pink 테마. 분홍 계열은 유지하고 글자로 쓰는 색만 4.5:1 이상으로 짙게 했다.
    /// 웹 web/src/styles/themes.css의 Pink 값과 같다. (paper 기준: 보조 글자 5.2, 강조 5.0, 지출 5.2, 수입 6.4, 고정 지출 5.0)
    static let pink = MCPalette(
        paper: UIColor(mcHex: 0xFCEDF2),
        surface: UIColor(mcHex: 0xFFFFFF),
        control: UIColor(mcHex: 0xF6DDE6),
        text: UIColor(mcHex: 0x2C1A2C),
        textSecondary: UIColor(mcHex: 0x6F5F71),
        faded: UIColor(mcHex: 0xB09CAA),
        rule: UIColor(mcHex: 0xF0DDE3),
        ruleStrong: UIColor(mcHex: 0x9E8A98),
        accent: UIColor(mcHex: 0xC2255A),
        onAccent: UIColor(mcHex: 0xFFFFFF),
        income: UIColor(mcHex: 0x8E3570),
        expense: UIColor(mcHex: 0xB8322F),
        fixed: UIColor(mcHex: 0xA34A63),
        recurring: UIColor(mcHex: 0x2A7354),
        danger: UIColor(mcHex: 0xB8322F),
        sunday: UIColor(mcHex: 0xB8322F),
        saturday: UIColor(mcHex: 0x3A66C4),
        spendMark: UIColor(mcHex: 0xF0587E),
        actionFill: UIColor(mcHex: 0xC2255A),
        onActionFill: UIColor(mcHex: 0xFFFFFF),
        floatingEdge: .clear
    )

    /// BlackPink 테마. 검정 바탕 유지, 강조만 분홍. 수입·지출·고정 지출은 예전처럼 청·적·주황 계열.
    /// 웹 web/src/styles/themes.css의 BlackPink 값과 같다. 강조색 위 글자는 검정(흰색은 3.7:1).
    static let blackPink = MCPalette(
        paper: UIColor(mcHex: 0x000000),
        surface: UIColor(mcHex: 0x18181C),
        control: UIColor(mcHex: 0x27242B),
        text: UIColor(mcHex: 0xFFFFFF),
        textSecondary: UIColor(mcHex: 0xA8979F),
        faded: UIColor(mcHex: 0x6B5E67),
        rule: UIColor(mcHex: 0x2C282E),
        ruleStrong: UIColor(mcHex: 0x8A7A86),
        accent: UIColor(mcHex: 0xFF2A85),
        onAccent: UIColor(mcHex: 0x000000),
        income: UIColor(mcHex: 0x5CA4FF),
        expense: UIColor(mcHex: 0xFF7A72),
        fixed: UIColor(mcHex: 0xFF9500),
        recurring: UIColor(mcHex: 0x10B981),
        danger: UIColor(mcHex: 0xFF7A72),
        sunday: UIColor(mcHex: 0xFF7A72),
        saturday: UIColor(mcHex: 0x5CA4FF),
        spendMark: UIColor(mcHex: 0xFF453A),
        actionFill: UIColor(mcHex: 0xFF2A85),
        onActionFill: UIColor(mcHex: 0x000000),
        floatingEdge: UIColor(mcHex: 0x2C282E)
    )

    /// System 테마: 칸마다 기기 화면 모드(trait)에 따라 light/dark 값을 고르는 동적 색.
    /// SwiftUI는 Color(uiColor:)를 그릴 때 그 뷰의 colorScheme으로 이 색을 풀기 때문에,
    /// 앱 실행 중 기기 모드를 바꿔도 다시 만들 필요 없이 바로 따라간다.
    static let system = MCPalette.dynamic(light: .light, dark: .dark)

    static func dynamic(light: MCPalette, dark: MCPalette) -> MCPalette {
        func pick(_ key: KeyPath<MCPalette, UIColor>) -> UIColor {
            let lightColor = light[keyPath: key]
            let darkColor = dark[keyPath: key]
            return UIColor { traits in
                traits.userInterfaceStyle == .dark ? darkColor : lightColor
            }
        }
        return MCPalette(
            paper: pick(\.paper),
            surface: pick(\.surface),
            control: pick(\.control),
            text: pick(\.text),
            textSecondary: pick(\.textSecondary),
            faded: pick(\.faded),
            rule: pick(\.rule),
            ruleStrong: pick(\.ruleStrong),
            accent: pick(\.accent),
            onAccent: pick(\.onAccent),
            income: pick(\.income),
            expense: pick(\.expense),
            fixed: pick(\.fixed),
            recurring: pick(\.recurring),
            danger: pick(\.danger),
            sunday: pick(\.sunday),
            saturday: pick(\.saturday),
            spendMark: pick(\.spendMark),
            actionFill: pick(\.actionFill),
            onActionFill: pick(\.onActionFill),
            floatingEdge: pick(\.floatingEdge)
        )
    }
}

nonisolated extension UIColor {
    /// 토큰 정의용 (0xRRGGBB). 화면 코드에서는 쓰지 않는다.
    convenience init(mcHex hex: UInt32, alpha: CGFloat = 1) {
        self.init(
            red: CGFloat((hex >> 16) & 0xFF) / 255,
            green: CGFloat((hex >> 8) & 0xFF) / 255,
            blue: CGFloat(hex & 0xFF) / 255,
            alpha: alpha
        )
    }

    /// WCAG 상대 휘도 (0 = 검정, 1 = 흰색). 동적 색은 주어진 trait로 먼저 푼다.
    func mcRelativeLuminance(in traits: UITraitCollection = UITraitCollection(userInterfaceStyle: .light)) -> CGFloat {
        let resolved = resolvedColor(with: traits)
        var red: CGFloat = 0, green: CGFloat = 0, blue: CGFloat = 0, alpha: CGFloat = 0
        guard resolved.getRed(&red, green: &green, blue: &blue, alpha: &alpha) else { return 0 }
        func linear(_ c: CGFloat) -> CGFloat {
            let v = min(max(c, 0), 1)
            return v <= 0.03928 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4)
        }
        return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue)
    }

    static func mcContrastRatio(_ a: CGFloat, _ b: CGFloat) -> CGFloat {
        (max(a, b) + 0.05) / (min(a, b) + 0.05)
    }
}

public extension Color {
    /// 사용자 색(분류·카테고리 24색 등)을 채운 면 위에 놓을 글자색.
    /// 짙은 먹(ink)과 밝은 종이(on-accent) 중 대비가 높은 쪽을 고른다. 테마와 무관하게 같은 두 색을 쓴다.
    /// 강조색처럼 밝게/어둡게 값이 다른 동적 색도 맞게 고르도록, 결과도 동적 색이다:
    /// 그려지는 순간의 화면 모드로 바탕색을 풀어서 비교한다.
    static func readableOn(_ background: Color) -> Color {
        let bgColor = UIColor(background)
        let ink = MCPalette.light.text
        let paper = MCPalette.light.onAccent
        let inkLuminance = ink.mcRelativeLuminance()
        let paperLuminance = paper.mcRelativeLuminance()
        return Color(uiColor: UIColor { traits in
            let bg = bgColor.mcRelativeLuminance(in: traits)
            let inkContrast = UIColor.mcContrastRatio(bg, inkLuminance)
            let paperContrast = UIColor.mcContrastRatio(bg, paperLuminance)
            return inkContrast >= paperContrast ? ink : paper
        })
    }
}

// MARK: - 간격·반경

/// 4pt 기반 간격.
public enum MCSpace {
    public static let xxs: CGFloat = 4
    public static let xs: CGFloat = 8
    public static let sm: CGFloat = 12
    public static let md: CGFloat = 16
    public static let lg: CGFloat = 20
    public static let xl: CGFloat = 24
    public static let xxl: CGFloat = 32
    /// 화면 좌우 여백
    public static let screen: CGFloat = 16
    /// 시트 본문 좌우 여백
    public static let sheet: CGFloat = 20
    /// 눌림 영역 최소 크기
    public static let minTap: CGFloat = 44
}

public enum MCRadius {
    /// 배지
    public static let xs: CGFloat = 4
    /// 달력 날짜 표시·작은 버튼
    public static let sm: CGFloat = 8
    /// 카드·버튼·입력칸·키패드
    public static let md: CGFloat = 12
    /// 시트·대화상자·설정 묶음
    public static let lg: CGFloat = 20
    /// 메인 화면 선택한 날 목록 묶음 (시안 D 18)
    public static let list: CGFloat = 18
}

// MARK: - 글자

/// 글자 역할. 크기는 iOS 텍스트 스타일을 따라 Dynamic Type으로 커진다.
public enum MCTextRole: CaseIterable {
    /// 입력 금액, 계산기 값 (.title, 700)
    case amountXL
    /// 상단 월 제목, 로그인 제목 (.title3, 700)
    case title
    /// 시트 제목, 선택한 날짜, 섹션 제목 (.headline, 600)
    case heading
    /// 설정 행, 입력칸 (.body, 400)
    case body
    /// 목록 행 본문 (.subheadline, 400)
    case subhead
    /// 행 제목·행 금액·합계 (.subheadline, 600, 고정폭 숫자)
    case bodyStrong
    /// 칩·탭·작은 버튼·필드 라벨 (.footnote, 600)
    case label
    /// 메모·보조 설명·예산 문구 (.caption, 500)
    case caption
    /// 달력 칸 금액·배지·행 날짜 (.caption2, 600, 고정폭 숫자). 11pt 미만으로 줄이지 않는다.
    case micro

    var textStyle: Font.TextStyle {
        switch self {
        case .amountXL: return .title
        case .title: return .title3
        case .heading: return .headline
        case .body: return .body
        case .subhead, .bodyStrong: return .subheadline
        case .label: return .footnote
        case .caption: return .caption
        case .micro: return .caption2
        }
    }

    /// 기본 글자 크기에서의 pt (Font.custom의 기준 크기)
    var baseSize: CGFloat {
        switch self {
        case .amountXL: return 28
        case .title: return 20
        case .heading: return 17
        case .body: return 17
        case .subhead, .bodyStrong: return 15
        case .label: return 13
        case .caption: return 12
        case .micro: return 11
        }
    }

    var baseWeight: Font.Weight {
        switch self {
        case .amountXL, .title: return .bold
        case .heading, .bodyStrong, .label, .micro: return .semibold
        case .caption: return .medium
        case .body, .subhead: return .regular
        }
    }

    /// 금액·날짜가 들어가는 역할은 고정폭 숫자
    var usesTabularDigits: Bool {
        switch self {
        case .amountXL, .bodyStrong, .micro: return true
        default: return false
        }
    }

    /// 17pt 이상에서만 살짝 좁힌다 (-0.01~-0.02em)
    var tracking: CGFloat {
        switch self {
        case .amountXL: return -0.4
        case .title: return -0.2
        default: return 0
        }
    }

    /// 글자 스타일별 굵기. "얇은 캡션"은 본문을 가늘게, caption·micro는 400으로 둔다(400 미만 금지).
    func weight(for style: AppFontStyle) -> Font.Weight {
        guard style == .caption else { return baseWeight }
        switch self {
        case .body, .subhead: return .light
        case .caption, .micro: return .regular
        default: return baseWeight
        }
    }

    /// 사용자가 고른 글꼴로 만든 글꼴.
    /// 직접 만든 글꼴은 PostScript 이름으로 보통·굵게 파일을 바로 고른다(semibold 이상은 굵게, 숫자는 원래 고정폭).
    public func font(style: AppFontStyle) -> Font {
        let weight = weight(for: style)
        if let postScriptName = style.handmadePostScriptName(bold: weight.mcIsBold) {
            return .custom(postScriptName, size: baseSize, relativeTo: textStyle)
        }
        var font: Font
        if let family = style.registeredFamily {
            font = .custom(family, size: baseSize * style.sizeScale, relativeTo: textStyle).weight(weight)
        } else {
            font = .system(textStyle, design: style.systemDesign, weight: weight)
        }
        if usesTabularDigits {
            font = font.monospacedDigit()
        }
        return font
    }
}

private struct MCFontModifier: ViewModifier {
    @EnvironmentObject private var themeManager: ThemeManager
    let role: MCTextRole

    func body(content: Content) -> some View {
        content
            .font(role.font(style: themeManager.fontStyle))
            .tracking(role.tracking)
    }
}

public extension View {
    /// 글자 역할을 적용한다. 설정의 글꼴(ThemeManager.fontName)을 따른다.
    /// ThemeManager가 environmentObject로 있어야 한다(앱 루트에서 넣고 있음).
    func mcFont(_ role: MCTextRole) -> some View {
        modifier(MCFontModifier(role: role))
    }
}

// MARK: - 숫자 글자

/// 숫자 글꼴. 2026-12 글꼴 합치기 뒤로는 설정의 '글꼴' 하나가 숫자도 정한다.
/// 직접 만든 글꼴(동글 등)은 그 글꼴의 숫자(원래 고정폭), 나머지 글꼴은 그 글꼴의 숫자 + 고정폭 숫자(monospacedDigit).
/// size를 주면 그 크기를 기준으로 role의 텍스트 스타일에 맞춰 Dynamic Type으로 커진다.
public enum MCNumberFont {
    public static func font(
        _ role: MCTextRole,
        style: AppFontStyle,
        size: CGFloat? = nil,
        weight: Font.Weight? = nil,
        dynamicTypeSize: DynamicTypeSize = .large
    ) -> Font {
        let baseSize = size ?? role.baseSize
        let resolvedWeight = weight ?? role.weight(for: style)
        if let postScriptName = style.handmadePostScriptName(bold: resolvedWeight.mcIsBold) {
            return Font.custom(postScriptName, size: baseSize, relativeTo: role.textStyle)
        }
        if let family = style.registeredFamily {
            return Font.custom(family, size: baseSize * style.sizeScale, relativeTo: role.textStyle)
                .weight(resolvedWeight).monospacedDigit()
        }
        if size == nil {
            return Font.system(role.textStyle, design: style.systemDesign, weight: resolvedWeight).monospacedDigit()
        }
        // 크기를 정한 시스템 글꼴도 Dynamic Type을 따르도록 같은 이름의 시스템 글꼴 대신 비율로 키운다.
        let traits = UITraitCollection(preferredContentSizeCategory: UIContentSizeCategory(dynamicTypeSize))
        let scaled = UIFontMetrics(forTextStyle: role.uiTextStyle).scaledValue(for: baseSize, compatibleWith: traits)
        return Font.system(size: scaled, weight: resolvedWeight, design: style.systemDesign).monospacedDigit()
    }

    /// 금액 뒤 "원" 글자. 글꼴과 상관없이 숫자의 0.76배, 600 (웹 WonAmount `.won` 0.76em / 600과 같다).
    /// 직접 만든 글꼴은 보통·굵게 두 벌뿐이라 600은 굵게로 그린다. Dynamic Type은 role의 텍스트 스타일을 따른다.
    public static func unitFont(
        _ role: MCTextRole,
        style: AppFontStyle,
        size: CGFloat? = nil,
        weight: Font.Weight? = nil,
        dynamicTypeSize: DynamicTypeSize = .large
    ) -> Font {
        let baseSize = (size ?? role.baseSize) * 0.76
        if let postScriptName = style.handmadePostScriptName(bold: Font.Weight.semibold.mcIsBold) {
            return Font.custom(postScriptName, size: baseSize, relativeTo: role.textStyle)
        }
        if let family = style.registeredFamily {
            return Font.custom(family, size: baseSize * style.sizeScale, relativeTo: role.textStyle).weight(.semibold)
        }
        let traits = UITraitCollection(preferredContentSizeCategory: UIContentSizeCategory(dynamicTypeSize))
        let scaled = UIFontMetrics(forTextStyle: role.uiTextStyle).scaledValue(for: baseSize, compatibleWith: traits)
        return Font.system(size: scaled, weight: .semibold, design: style.systemDesign)
    }
}

extension MCTextRole {
    /// UIFontMetrics용 텍스트 스타일
    var uiTextStyle: UIFont.TextStyle {
        switch textStyle {
        case .largeTitle: return .largeTitle
        case .title: return .title1
        case .title2: return .title2
        case .title3: return .title3
        case .headline: return .headline
        case .subheadline: return .subheadline
        case .callout: return .callout
        case .footnote: return .footnote
        case .caption: return .caption1
        case .caption2: return .caption2
        default: return .body
        }
    }
}

extension ThemeManager {
    /// 지금 글꼴 (모르는 값이면 기본 주아)
    var fontStyle: AppFontStyle {
        AppFontStyle(storedValue: fontName)
    }

    /// 문장 속 숫자 등 직접 Font가 필요한 곳에서 쓴다. dynamicTypeSize는 그 뷰의 환경 값.
    func numberFont(_ role: MCTextRole, size: CGFloat? = nil, weight: Font.Weight? = nil, dynamicTypeSize: DynamicTypeSize) -> Font {
        MCNumberFont.font(role, style: fontStyle, size: size, weight: weight, dynamicTypeSize: dynamicTypeSize)
    }
}

private struct MCNumberFontModifier: ViewModifier {
    @EnvironmentObject private var themeManager: ThemeManager
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    let role: MCTextRole
    let size: CGFloat?
    let weight: Font.Weight?

    func body(content: Content) -> some View {
        content.font(themeManager.numberFont(role, size: size, weight: weight, dynamicTypeSize: dynamicTypeSize))
    }
}

public extension View {
    /// 숫자(금액·날짜) 글꼴. 설정의 글꼴(기본 주아), 직접 만든 글꼴이 아니면 고정폭 숫자.
    func mcNumberFont(_ role: MCTextRole, size: CGFloat? = nil, weight: Font.Weight? = nil) -> some View {
        modifier(MCNumberFontModifier(role: role, size: size, weight: weight))
    }
}

/// 금액 글자: 숫자는 숫자 글꼴, 뒤 "원"은 글꼴과 상관없이 0.76배 / 600 (시안의 .won, 웹 WonAmount).
/// VoiceOver는 "3,250,000원" 그대로 읽는다.
public struct MCMoneyText: View {
    @EnvironmentObject private var themeManager: ThemeManager
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    private let number: String
    private let unit: String
    private let role: MCTextRole
    private let size: CGFloat?
    private let weight: Font.Weight?

    public init(_ number: String, unit: String = "원", role: MCTextRole, size: CGFloat? = nil, weight: Font.Weight? = nil) {
        self.number = number
        self.unit = unit
        self.role = role
        self.size = size
        self.weight = weight
    }

    public var body: some View {
        let style = themeManager.fontStyle
        let numberText = Text(verbatim: number)
            .font(MCNumberFont.font(role, style: style, size: size, weight: weight, dynamicTypeSize: dynamicTypeSize))
        let unitText = Text(verbatim: unit)
            .font(MCNumberFont.unitFont(role, style: style, size: size, weight: weight, dynamicTypeSize: dynamicTypeSize))
        Text("\(numberText)\(unitText)")
            .accessibilityLabel(Text(verbatim: number + unit))
    }
}

/// 숫자와 한글이 섞인 글자 ("12월", "2026년 12월 02일 수요일"): 숫자 묶음만 숫자 글꼴로 그린다.
/// 직접 만든 글꼴이면 숫자 바로 뒤에 붙은 단위 글자(원 년 월 일 건 만 억)도 숫자 묶음에 넣는다("12월", "02일").
/// 나머지 한글은 role의 글꼴(mcFont와 같은 굵기). VoiceOver는 원래 문자열 그대로 읽는다.
public struct MCNumberedText: View {
    @EnvironmentObject private var themeManager: ThemeManager
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    private let text: String
    private let role: MCTextRole
    private let numberSize: CGFloat?
    private let numberWeight: Font.Weight?
    private let unitsWithNumber: Bool

    /// unitsWithNumber: 글꼴과 상관없이 숫자 바로 뒤 단위 글자를 숫자와 같은 크기·굵기로 그린다(맨 위 "12월").
    public init(_ text: String, role: MCTextRole, numberSize: CGFloat? = nil, numberWeight: Font.Weight? = nil,
                unitsWithNumber: Bool = false) {
        self.text = text
        self.role = role
        self.numberSize = numberSize
        self.numberWeight = numberWeight
        self.unitsWithNumber = unitsWithNumber
    }

    public var body: some View {
        let style = themeManager.fontStyle
        let numberFont = MCNumberFont.font(role, style: style, size: numberSize, weight: numberWeight, dynamicTypeSize: dynamicTypeSize)
        var result = Text(verbatim: "")
        for run in Self.runs(of: text, includeUnits: style.usesHandmadeFont || unitsWithNumber) {
            let piece = Text(verbatim: run.text)
            let styled = run.isNumber ? piece.font(numberFont) : piece
            result = Text("\(result)\(styled)")
        }
        return result
            .font(role.font(style: style))
            .tracking(role.tracking)
            .accessibilityLabel(Text(verbatim: text))
    }

    /// 숫자 바로 뒤에 붙으면 숫자와 같은 글꼴로 그리는 단위 글자
    static let unitCharacters: Set<Character> = ["원", "년", "월", "일", "건", "만", "억"]

    /// 숫자 묶음(숫자·쉼표·마침표·%·+·-·−·/·:, includeUnits면 숫자 바로 뒤 단위 글자)과 나머지로 나눈다
    static func runs(of text: String, includeUnits: Bool = false) -> [(text: String, isNumber: Bool)] {
        var runs: [(text: String, isNumber: Bool)] = []
        for character in text {
            var isNumber = (character.isASCII && (character.isNumber || ",.%+-/:".contains(character))) || character == "\u{2212}"
            if !isNumber, includeUnits, unitCharacters.contains(character), runs.last?.isNumber == true {
                isNumber = true
            }
            if let last = runs.last, last.isNumber == isNumber {
                runs[runs.count - 1].text.append(character)
            } else {
                runs.append((String(character), isNumber))
            }
        }
        return runs
    }
}

// MARK: - 합계 선

/// 합계 행 위의 선: rule-strong 1.5pt 한 줄 (웹 저축 "총 자산" 위 1.5px 선과 같다).
/// 저축 합계 행에만 쓴다.
public struct LedgerTotalRule: View {
    public init() {}

    public var body: some View {
        Rectangle()
            .fill(Theme.ruleStrong)
            .frame(maxWidth: .infinity)
            .frame(height: 1.5)
            .accessibilityHidden(true)
    }
}

// MARK: - 빈 상태

/// 빈 상태: 장식 아이콘(ink-faded, 읽어 주지 않음) + 문구(ink-soft), 최소 높이 96.
/// 메인 화면의 선택한 날짜 빈 상태와 같은 모양이다.
public struct MCEmptyState: View {
    private let systemImage: String
    private let message: String

    public init(systemImage: String, message: String) {
        self.systemImage = systemImage
        self.message = message
    }

    public var body: some View {
        VStack(spacing: MCSpace.xs) {
            Image(systemName: systemImage)
                .font(.title2)
                .foregroundStyle(Theme.faded)
                .accessibilityHidden(true)
            Text(message)
                .mcFont(.subhead)
                .foregroundStyle(Theme.textSecondary)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, minHeight: 96)
    }
}

// MARK: - 카드

public extension View {
    /// 평평한 면 카드: surface 바탕, 반경 12, 그림자·테두리 없음 (웹과 같이 모든 테마에서).
    /// 카드 안에 카드를 넣지 않는다.
    func mcCard(radius: CGFloat = MCRadius.md) -> some View {
        background(Theme.surface, in: RoundedRectangle(cornerRadius: radius, style: .continuous))
    }
}

// MARK: - 그림자

/// 떠 있는 것에만 쓰는 그림자 (카드에는 쓰지 않는다).
/// 밝게: 먹색(#1E2229) 그림자 두 겹 (CSS blur의 절반이 SwiftUI radius).
/// 어둡게: 검정 45% 한 겹. 팝오버·시트는 어두운 바탕에서 윤곽이 안 보여 1pt rule 테두리를 더한다.
public enum MCShadow: Sendable {
    /// 팝오버·토스트
    case popover
    /// 떠 있는 버튼: 0 4px 12px rgba(30,34,41,.16)
    case floating
    /// 시트·대화상자
    case sheet

    struct Layer {
        let color: UIColor
        let radius: CGFloat
        let y: CGFloat
    }

    private static let ink: UInt32 = 0x1E2229

    /// 밝게: 가까운 그림자 (없으면 nil)
    var lightNear: Layer? {
        switch self {
        case .popover: return Layer(color: UIColor(mcHex: Self.ink, alpha: 0.08), radius: 3, y: 2)
        case .floating: return Layer(color: UIColor(mcHex: Self.ink, alpha: 0.06), radius: 1.5, y: 1)
        case .sheet: return nil
        }
    }

    /// 밝게: 먼 그림자
    var lightFar: Layer {
        switch self {
        case .popover: return Layer(color: UIColor(mcHex: Self.ink, alpha: 0.12), radius: 12, y: 8)
        case .floating: return Layer(color: UIColor(mcHex: Self.ink, alpha: 0.16), radius: 6, y: 4)
        case .sheet: return Layer(color: UIColor(mcHex: Self.ink, alpha: 0.22), radius: 24, y: 16)
        }
    }

    /// 어둡게: 검정 45%, 먼 그림자와 같은 거리
    var dark: Layer {
        Layer(color: UIColor(white: 0, alpha: 0.45), radius: lightFar.radius, y: lightFar.y)
    }

    /// 어둡게에서 1pt 테두리를 더하는지
    var outlinesInDark: Bool {
        self != .floating
    }
}

private struct MCShadowModifier<S: InsettableShape>: ViewModifier {
    @Environment(\.colorScheme) private var colorScheme
    let level: MCShadow
    let shape: S

    func body(content: Content) -> some View {
        let isDark = colorScheme == .dark
        let near = isDark ? nil : level.lightNear
        let far = isDark ? level.dark : level.lightFar
        content
            .overlay {
                if isDark && level.outlinesInDark {
                    shape.strokeBorder(Theme.rule, lineWidth: 1)
                }
            }
            .shadow(color: near.map { Color(uiColor: $0.color) } ?? .clear, radius: near?.radius ?? 0, y: near?.y ?? 0)
            .shadow(color: Color(uiColor: far.color), radius: far.radius, y: far.y)
    }
}

public extension View {
    /// 떠 있는 것의 그림자. shape는 어두운 화면에서 1pt rule 테두리를 그릴 모양(보통 그 요소의 바탕 모양).
    func mcShadow<S: InsettableShape>(_ level: MCShadow, in shape: S) -> some View {
        modifier(MCShadowModifier(level: level, shape: shape))
    }
}

// MARK: - 움직임

/// 움직임 길이와 곡선. 움직임 줄이기가 켜져 있으면 즉시 바뀐다(애니메이션 없음).
public enum MCMotion {
    case press
    case state
    case sheet

    public var duration: Double {
        switch self {
        case .press: return 0.12
        case .state: return 0.18
        case .sheet: return 0.24
        }
    }

    /// cubic-bezier(0.22, 1, 0.36, 1)
    public var animation: Animation {
        .timingCurve(0.22, 1, 0.36, 1, duration: duration)
    }

    /// 움직임 줄이기면 nil (즉시)
    public func animation(reduceMotion: Bool) -> Animation? {
        reduceMotion ? nil : animation
    }
}

/// withAnimation 대신 쓴다. 움직임 줄이기가 켜져 있으면 애니메이션 없이 바로 바꾼다.
@discardableResult
public func withMCAnimation<Result>(_ motion: MCMotion = .state, _ body: () throws -> Result) rethrows -> Result {
    try withAnimation(motion.animation(reduceMotion: UIAccessibility.isReduceMotionEnabled), body)
}

private struct MCAnimationModifier<Value: Equatable>: ViewModifier {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    let motion: MCMotion
    let value: Value

    func body(content: Content) -> some View {
        content.animation(motion.animation(reduceMotion: reduceMotion), value: value)
    }
}

public extension View {
    /// .animation(_:value:) 대신 쓴다. 움직임 줄이기를 따른다.
    func mcAnimation<Value: Equatable>(_ motion: MCMotion = .state, value: Value) -> some View {
        modifier(MCAnimationModifier(motion: motion, value: value))
    }
}
