import SwiftUI
import UIKit
import CoreText

// 직접 만든 글꼴 (동글·뚱글·말랑·쓱싹·콩알, 2026-12 글꼴 합치기, docs/font-merge-plan.md).
// 글꼴 파일은 MoneyCheck/Fonts/에 있고(SIL OFL 1.1, OFL.txt), 앱 시작 때 이 앱 안에서만 쓰도록 등록한다.
// 한 벌에 한글 11,172자 + ASCII + 기호 + 호환 자모 + 고정폭 숫자가 있어 글자와 숫자를 모두 이 글꼴로 그린다.
// 없는 글자(이모지 등)는 시스템이 알아서 이어 그린다.

extension AppFontStyle {
    /// 아직 한글 전체판이 앱에 들어오지 않은 직접 만든 글꼴. 목록에서 숨기고(고른 상태면 안내와 함께 보임),
    /// 고른 상태여도 시스템 글꼴로 그린다. 전체판 TTF를 Fonts/에 넣으면 여기서 빼면 된다.
    static let pendingHandmade: Set<AppFontStyle> = []

    /// 직접 만든 글꼴인지 (앱에 들어 있는지와 상관없이)
    var isHandmade: Bool {
        FontMerge.isHandmade(rawValue)
    }

    /// 저장된 값(UserSettings.fontName)으로 만든다. 모르는 값·없음이면 기본 주아(웹 parseFontStyle과 같은 규칙,
    /// FontMerge.storedName). 직접 고른 "시스템 폰트"는 그대로 시스템 폰트다.
    init(storedValue: String?) {
        self = AppFontStyle(rawValue: FontMerge.storedName(storedValue)) ?? .defaultStyle
    }

    /// 화면에 보이는 이름 ("주아(기본)")
    var displayName: String {
        self == AppFontStyle.defaultStyle ? "\(rawValue)(기본)" : rawValue
    }

    /// 글꼴 목록에 보일 스타일: 준비 중인 직접 만든 글꼴은 지금 고른 것일 때만
    static func pickerCases(selected: AppFontStyle) -> [AppFontStyle] {
        allCases.filter { !pendingHandmade.contains($0) || $0 == selected }
    }

    /// 직접 만든 글꼴을 쓸 수 있으면 굵기에 맞는 PostScript 이름, 아니면 nil(그때는 시스템 글꼴로 그린다).
    /// 보통·굵게 두 벌뿐이라 semibold 이상은 굵게(Font.Weight.mcIsBold). 굵게 파일이 아직 없으면(뚱글) 보통을 쓴다.
    func handmadePostScriptName(bold: Bool) -> String? {
        guard let faces = BundledHandmadeFonts.faces(for: self) else { return nil }
        return bold ? faces.bold : faces.regular
    }

    /// 직접 만든 글꼴을 실제로 쓰는지 (준비 중이거나 파일이 없으면 false). 숫자 뒤 단위 글자(원 년 월 일…)를
    /// 숫자와 같은 글꼴로 그릴지 정할 때 쓴다(예전 NumberFontChoice.coversUnits).
    var usesHandmadeFont: Bool {
        handmadePostScriptName(bold: false) != nil
    }
}

/// 앱에 넣은 직접 만든 글꼴과 기본 글꼴 주아(MoneyCheckJua-Regular.ttf, 숫자 같은 폭 수정판) 등록 (이 앱 안에서만, .process). 앱 시작 때 한 번 부른다.
enum BundledHandmadeFonts {
    private static var didRegister = false
    /// 스타일별로 쓸 수 있는 글꼴 이름 (한 번 확인하면 기억한다)
    private static var resolved: [AppFontStyle: (regular: String, bold: String)?] = [:]
    /// 주아 패밀리 이름 확인 결과 (한 번 확인하면 기억한다)
    private static var juaResolved: String??

    static func registerAll() {
        guard !didRegister else { return }
        didRegister = true
        let urls = (Bundle.main.urls(forResourcesWithExtension: "ttf", subdirectory: nil) ?? [])
            + (Bundle.main.urls(forResourcesWithExtension: "ttf", subdirectory: "Fonts") ?? [])
        // MoneyCheck*.ttf: 직접 만든 글꼴 + 주아(MoneyCheckJua-Regular.ttf)
        for url in urls where url.lastPathComponent.hasPrefix("MoneyCheck") {
            var error: Unmanaged<CFError>?
            if !CTFontManagerRegisterFontsForURL(url as CFURL, .process, &error) {
                // 이미 등록된 경우(같은 프로세스에서 다시 부름)는 무시한다.
                error?.release()
            }
        }
    }

    /// 앱에 든 주아(숫자 같은 폭 수정판)의 패밀리·PostScript 이름 (tools/jua-tabular/build.py)
    static let juaFamilyName = "MoneyCheck Jua"
    static let juaPostScriptName = "MoneyCheckJua-Regular"

    /// 주아를 쓸 수 있으면 패밀리 이름("MoneyCheck Jua"), 파일이 없으면 nil(그때는 시스템 글꼴로 그린다).
    static var juaFamily: String? {
        if let cached = juaResolved { return cached }
        registerAll()
        // PostScript 이름으로 확인한다 (한 벌뿐)
        let family = UIFont(name: juaPostScriptName, size: 17) != nil ? juaFamilyName : nil
        juaResolved = .some(family)
        return family
    }

    /// 쓸 수 있는 보통·굵게 글꼴 이름. 준비 중이거나, 파일이 없거나, 한글이 없는 옛 숫자 전용 파일이면 nil.
    static func faces(for style: AppFontStyle) -> (regular: String, bold: String)? {
        if let cached = resolved[style] { return cached }
        let faces = lookUpFaces(for: style)
        resolved[style] = faces
        return faces
    }

    private static func lookUpFaces(for style: AppFontStyle) -> (regular: String, bold: String)? {
        guard style.isHandmade, !AppFontStyle.pendingHandmade.contains(style),
              let stem = style.handmadeStem else { return nil }
        registerAll()
        let regular = "\(stem)-Regular"
        guard let regularFont = UIFont(name: regular, size: 17), coversHangul(regularFont) else { return nil }
        let bold = "\(stem)-Bold"
        var hasBold = false
        if let boldFont = UIFont(name: bold, size: 17) {
            hasBold = coversHangul(boldFont)
        }
        return (regular, hasBold ? bold : regular)
    }

    /// 한글 전체판인지 ("가"와 "힣"이 있는지)
    private static func coversHangul(_ font: UIFont) -> Bool {
        var characters: [UniChar] = [0xAC00, 0xD7A3]
        var glyphs = [CGGlyph](repeating: 0, count: characters.count)
        return CTFontGetGlyphsForCharacters(font as CTFont, &characters, &glyphs, characters.count)
    }
}

private extension AppFontStyle {
    /// PostScript 이름 앞부분 (MoneyCheckDongle-Regular의 MoneyCheckDongle)
    var handmadeStem: String? {
        switch self {
        case .dongle: return "MoneyCheckDongle"
        case .ttunggle: return "MoneyCheckTtunggle"
        case .malang: return "MoneyCheckMalang"
        case .sseukssak: return "MoneyCheckSseukssak"
        case .kongal: return "MoneyCheckKongal"
        default: return nil
        }
    }
}

extension Font.Weight {
    /// 직접 만든 글꼴은 보통·굵게 두 벌뿐: semibold 이상은 굵게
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
