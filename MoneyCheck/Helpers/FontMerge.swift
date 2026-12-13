import Foundation

// 글꼴 합치기 (docs/font-merge-plan.md "merge", 2026-12-13).
// 예전에는 '글자 스타일'(UserSettings.fontName)과 '숫자 글꼴'(UserDefaults "numberFont")을 따로 골랐다.
// 이제 '글꼴' 하나(fontName)가 글자와 숫자를 모두 정한다. 이 파일은 문자열만 다루는 순수 규칙이라
// UIKit 없이 따로 컴파일해 확인할 수 있다(앱에 단위 테스트 대상이 없음).

/// 옛 숫자 글꼴 설정 값 (합치기 전). 앱 시작 때 1회 이전과 백업 복원에서만 읽는다.
/// 값은 웹 Prefs.numberFont, 백업 settings.numberFont와 같다.
nonisolated enum NumberFontChoice: String, CaseIterable, Sendable {
    case dongle
    case ttunggle
    case kongal
    case malang
    case sseukssak
    case futura
    /// 숫자도 글자 스타일을 따른다
    case followText

    /// UserDefaults 키 (웹 Prefs.numberFont, 백업 settings.numberFont와 같은 이름)
    static let storageKey = "numberFont"
}

nonisolated enum FontMerge {
    /// 직접 만든 글꼴: 웹·백업 키 ↔ 화면 이름(AppFontStyle rawValue). 목록 순서 그대로.
    static let handmade: [(key: String, name: String)] = [
        ("dongle", "동글"),
        ("ttunggle", "뚱글"),
        ("malang", "말랑"),
        ("sseukssak", "쓱싹"),
        ("kongal", "콩알"),
    ]

    /// 기본 글꼴 (새 설치, 고른 적 없거나 모르는 값): 주아. 직접 고른 값(동글 포함)은 그대로 둔다.
    static let defaultName = "주아"
    /// 시스템 폰트 (AppFontStyle.system.rawValue)
    static let systemName = "시스템 폰트"
    /// 합치기 전의 나머지 글자 스타일 (AppFontStyle rawValue). 이 값들은 그대로 둔다.
    /// (2026-12-13에 더한 무료 글꼴 6종도 여기에 둔다: 합치기 전에는 없던 값이라 이전 규칙에는 영향이 없다.)
    static let otherNames: Set<String> = [
        "명조체", "둥근 고딕", "고정폭 폰트", "얇은 캡션", "Pretendard", "주아", "개구", "고운돋움",
        "도현", "감자꽃", "펜 손글씨", "하이멜로디", "해바라기", "베이글",
    ]

    /// 이름이 바뀐 옛 값 → 새 값 (나눔펜 → 펜 손글씨, 2026-12-13 같은 날 바꿈: OFL 예약 이름 "Nanum")
    static let renamedNames: [String: String] = ["나눔펜": "펜 손글씨"]

    static func renamed(_ name: String) -> String {
        renamedNames[name] ?? name
    }

    /// 앱 시작 때 한 번만 이전했는지 표시하는 UserDefaults 키
    static let migrationFlagKey = "fontMergedV1"

    /// 백업 numberFont에 쓰는 값: 직접 만든 글꼴이 아니면 "글자 스타일 따라가기"(옛 클라이언트 호환)
    static let followTextKey = NumberFontChoice.followText.rawValue

    /// 이 규칙이 아는 모든 글꼴 이름 (AppFontStyle의 rawValue 전체와 같아야 한다, DEBUG에서 확인)
    static var knownNames: Set<String> {
        Set(handmade.map(\.name)).union(otherNames).union([systemName])
    }

    /// 저장된 '글꼴' 값 읽기 (웹 parseFontStyle과 같다): 아는 이름이면 그대로, 모르는 값·없음이면 기본 주아.
    /// "시스템 폰트"를 직접 고른 사용자는 그대로 시스템 폰트다. 1회 이전(merge)은 이 규칙을 거치지 않고 원래 문자열로 한다.
    static func storedName(_ value: String?) -> String {
        guard let value = value.map(renamed), knownNames.contains(value) else { return defaultName }
        return value
    }

    static func isHandmade(_ fontName: String?) -> Bool {
        handmade.contains { $0.name == fontName }
    }

    static func handmadeKey(forName name: String) -> String? {
        handmade.first { $0.name == name }?.key
    }

    static func handmadeName(forKey key: String) -> String? {
        handmade.first { $0.key == key }?.name
    }

    /// merge(글자 스타일, 숫자 글꼴) → 새 '글꼴' 값 (AppFontStyle rawValue)
    /// 1. 글자 스타일이 직접 만든 글꼴이면 그 값
    /// 2. 시스템이 아닌 알려진 스타일이면 그 값
    /// 3. 시스템(또는 모르는 값·없음)이면: 숫자 글꼴이 직접 만든 글꼴이면 그 글꼴, futura·followText면 시스템,
    ///    없거나 모르는 값이면 기본 주아(웹 mergeFontPrefs와 같다)
    static func merge(fontName: String?, numberFont: String?) -> String {
        let fontName = fontName.map(renamed)
        if let fontName, isHandmade(fontName) || otherNames.contains(fontName) {
            return fontName
        }
        guard let numberFont else { return defaultName }
        if let name = handmadeName(forKey: numberFont) {
            return name
        }
        switch NumberFontChoice(rawValue: numberFont) {
        case .futura, .followText: return systemName
        default: return defaultName
        }
    }

    /// 백업 내보내기의 numberFont: 직접 만든 글꼴이면 그 키, 아니면 followText
    static func backupNumberFont(fontName: String) -> String {
        handmadeKey(forName: fontName) ?? followTextKey
    }

    /// 앱 시작 때 1회 이전. 이미 했으면 nil, 아니면 새 fontName(바뀌지 않았어도 돌려준다).
    /// 표시(flag)는 호출한 쪽이 저장에 성공한 뒤 markMigrated로 남긴다.
    static func migratedFontName(current fontName: String?, defaults: UserDefaults) -> String? {
        guard !defaults.bool(forKey: migrationFlagKey) else { return nil }
        return merge(fontName: fontName, numberFont: defaults.string(forKey: NumberFontChoice.storageKey))
    }

    static func markMigrated(_ defaults: UserDefaults) {
        defaults.set(true, forKey: migrationFlagKey)
    }
}
