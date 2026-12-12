import SwiftUI
import UIKit
import CoreText

// 숫자 글꼴 (앱 전용 글꼴 4종 + Futura + 글자 스타일 따라가기).
// 글꼴 파일은 MoneyCheck/Fonts/에 있고(SIL OFL 1.1, OFL.txt), 앱 시작 때 이 앱 안에서만 쓰도록 등록한다.
// 앱 전용 글꼴에는 숫자, , . : + % / 공백 K M, 빼기(U+2212, U+002D), 한글 원 년 월 일 건 만 억만 있다.
// 그 밖의 글자는 고른 글자 스타일의 글꼴로 이어 그린다(UIFontDescriptor.cascadeList).
// 기기에만 저장하는 보기 취향이라 동기화하지 않는다: @AppStorage(NumberFontChoice.storageKey). 백업 settings.numberFont.

/// 숫자 글꼴 선택. 값은 웹 Prefs.numberFont와 같다.
nonisolated public enum NumberFontChoice: String, CaseIterable, Identifiable, Sendable {
    case dongle
    case kongal
    case malang
    case sseukssak
    case futura
    /// 숫자도 고른 글자 스타일을 따른다
    case followText

    /// UserDefaults 키 (웹 Prefs.numberFont, 백업 settings.numberFont와 같은 이름)
    public static let storageKey = "numberFont"
    public static let defaultValue: NumberFontChoice = .dongle

    public var id: String { rawValue }

    /// 모르는 값이면 기본(동글)
    public init(storedValue: String?) {
        self = storedValue.flatMap(NumberFontChoice.init(rawValue:)) ?? .defaultValue
    }

    /// 화면에 보이는 이름
    public var displayName: String {
        switch self {
        case .dongle: return "동글(기본)"
        case .kongal: return "콩알"
        case .malang: return "말랑"
        case .sseukssak: return "쓱싹"
        case .futura: return "Futura"
        case .followText: return "글자 스타일 따라가기"
        }
    }

    /// 앱에 넣은 글꼴의 패밀리 이름 (Futura·따라가기는 nil)
    var bundledFamily: String? {
        switch self {
        case .dongle: return "MoneyCheck Dongle"
        case .kongal: return "MoneyCheck Kongal"
        case .malang: return "MoneyCheck Malang"
        case .sseukssak: return "MoneyCheck Sseukssak"
        case .futura, .followText: return nil
        }
    }

    /// 굵기에 맞는 글꼴 PostScript 이름. 따라가기는 nil.
    func postScriptName(bold: Bool) -> String? {
        switch self {
        case .dongle: return bold ? "MoneyCheckDongle-Bold" : "MoneyCheckDongle-Regular"
        case .kongal: return bold ? "MoneyCheckKongal-Bold" : "MoneyCheckKongal-Regular"
        case .malang: return bold ? "MoneyCheckMalang-Bold" : "MoneyCheckMalang-Regular"
        case .sseukssak: return bold ? "MoneyCheckSseukssak-Bold" : "MoneyCheckSseukssak-Regular"
        // Futura는 Medium(500)과 Bold(700)만 있다.
        case .futura: return bold ? "Futura-Bold" : "Futura-Medium"
        case .followText: return nil
        }
    }

    /// 금액 뒤 "원"·날짜 뒤 "년 월 일" 같은 단위 글자까지 이 글꼴에 있는지 (앱 전용 글꼴만)
    var coversUnits: Bool {
        bundledFamily != nil
    }

    /// 앱 전용 글꼴에 들어 있는 한글 단위 글자
    static let coveredHangul: Set<Character> = ["원", "년", "월", "일", "건", "만", "억"]
}

/// 앱에 넣은 숫자 글꼴 등록 (이 앱 안에서만, .process). 앱 시작 때 한 번 부른다.
enum BundledNumberFonts {
    private static var didRegister = false

    static func registerAll() {
        guard !didRegister else { return }
        didRegister = true
        let urls = (Bundle.main.urls(forResourcesWithExtension: "ttf", subdirectory: nil) ?? [])
            + (Bundle.main.urls(forResourcesWithExtension: "ttf", subdirectory: "Fonts") ?? [])
        for url in urls where url.lastPathComponent.hasPrefix("MoneyCheck") {
            var error: Unmanaged<CFError>?
            if !CTFontManagerRegisterFontsForURL(url as CFURL, .process, &error) {
                // 이미 등록된 경우(같은 프로세스에서 다시 부름)는 무시한다.
                error?.release()
            }
        }
    }
}

extension Font.Weight {
    /// 숫자 글꼴은 보통·굵게 두 벌뿐: semibold 이상은 굵게
    var mcIsBold: Bool {
        [.semibold, .bold, .heavy, .black].contains(self)
    }

    var mcUIWeight: UIFont.Weight {
        switch self {
        case .ultraLight: return .ultraLight
        case .thin: return .thin
        case .light: return .light
        case .medium: return .medium
        case .semibold: return .semibold
        case .bold: return .bold
        case .heavy: return .heavy
        case .black: return .black
        default: return .regular
        }
    }
}

extension Font.Design {
    var mcUIDesign: UIFontDescriptor.SystemDesign {
        switch self {
        case .serif: return .serif
        case .rounded: return .rounded
        case .monospaced: return .monospaced
        default: return .default
        }
    }
}

/// 숫자 글꼴 + 글자 스타일 이어 그리기(cascade) UIFont 만들기.
/// 크기는 Dynamic Type을 따른다: 기준 크기를 role의 텍스트 스타일 비율(UIFontMetrics)로, 뷰의 dynamicTypeSize에 맞춰 키운다.
enum NumberFontCascade {
    private static var cache: [String: UIFont] = [:]

    /// 숫자 글꼴이 맨 앞, 그다음 글자 스타일의 글꼴, 마지막에 한글 시스템 글꼴(Apple SD Gothic Neo).
    /// 숫자 글꼴이 없으면(따라가기, 등록 실패) nil.
    static func font(
        numeral: NumberFontChoice,
        style: AppFontStyle,
        role: MCTextRole,
        baseSize: CGFloat,
        weight: Font.Weight,
        dynamicTypeSize: DynamicTypeSize
    ) -> UIFont? {
        guard let primaryName = numeral.postScriptName(bold: weight.mcIsBold) else { return nil }
        let traits = UITraitCollection(preferredContentSizeCategory: UIContentSizeCategory(dynamicTypeSize))
        let size = UIFontMetrics(forTextStyle: role.uiTextStyle).scaledValue(for: baseSize, compatibleWith: traits)
        let key = "\(primaryName)|\(style.rawValue)|\(weight.mcUIWeight.rawValue)|\(size)"
        if let cached = cache[key] { return cached }
        guard let primary = UIFont(name: primaryName, size: size) else { return nil }
        let cascade = fallbackDescriptors(style: style, weight: weight, size: size)
        let descriptor = primary.fontDescriptor.addingAttributes([.cascadeList: cascade])
        let font = UIFont(descriptor: descriptor, size: size)
        cache[key] = font
        return font
    }

    /// 숫자 글꼴에 없는 글자를 이어 그릴 글꼴: 글자 스타일 → 한글 시스템 글꼴
    private static func fallbackDescriptors(style: AppFontStyle, weight: Font.Weight, size: CGFloat) -> [UIFontDescriptor] {
        let uiWeight = weight.mcUIWeight
        var descriptors: [UIFontDescriptor] = []
        if let family = style.registeredFamily {
            descriptors.append(UIFontDescriptor(fontAttributes: [
                .family: family,
                .traits: [UIFontDescriptor.TraitKey.weight: uiWeight]
            ]))
        } else {
            let system = UIFont.systemFont(ofSize: size, weight: uiWeight).fontDescriptor
            descriptors.append(system.withDesign(style.systemDesign.mcUIDesign) ?? system)
        }
        descriptors.append(UIFontDescriptor(fontAttributes: [
            .family: "Apple SD Gothic Neo",
            .traits: [UIFontDescriptor.TraitKey.weight: uiWeight]
        ]))
        return descriptors
    }
}
