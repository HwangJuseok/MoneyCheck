import Foundation

/// Supabase 연결 설정 (docs/SYNC_CONTRACT.md §5, SETUP.md §9)
///
/// 값 넣는 방법:
/// 1. Supabase 대시보드 → Project Settings → API (또는 Data API) 화면을 엽니다.
/// 2. `url`에 Project URL(`https://<project-ref>.supabase.co`)을 붙여넣습니다. 끝의 `/`는 있어도 됩니다.
/// 3. `anonKey`에 공개 키(anon 키 또는 `sb_publishable_...` 키, 웹과 같은 값)를 붙여넣습니다.
///    service_role / secret 키는 절대 넣지 마세요.
///
/// 값을 넣지 않으면(자리표시자 그대로) 로그인·동기화 화면에는 "설정 필요"만 나오고,
/// 앱은 지금처럼 기기 안에서만 동작합니다.
/// 키를 넣은 채로 공개 저장소(GitHub 등)에 올리지 않도록 주의하세요.
enum SupabaseConfig {
    /// 여기에 Project URL을 붙여넣으세요. 예: "https://abcdefghijklmnop.supabase.co"
    static let url = "https://YOUR-PROJECT-REF.supabase.co"

    /// 여기에 공개 키(anon 또는 publishable)를 붙여넣으세요.
    static let anonKey = "YOUR-ANON-OR-PUBLISHABLE-KEY"

    /// Google 로그인 후 앱으로 돌아올 때 쓰는 URL 스킴 (Info.plist URL Types와 Supabase Redirect URLs에 등록)
    static let callbackScheme = "moneycheck"

    /// Supabase Auth → URL Configuration → Redirect URLs 에 이 값을 그대로 추가해야 합니다.
    static let redirectURL = "moneycheck://auth-callback"

    /// url과 키가 모두 실제 값으로 채워졌는지
    static var isConfigured: Bool {
        baseURLString != nil && !apiKey.isEmpty && !apiKey.contains("YOUR-")
    }

    /// 끝의 "/"를 뗀 기본 주소. 자리표시자이거나 형식이 틀리면 nil.
    static var baseURLString: String? {
        var trimmed = url.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, !trimmed.contains("YOUR-") else { return nil }
        while trimmed.hasSuffix("/") {
            trimmed.removeLast()
        }
        guard let components = URLComponents(string: trimmed),
              let scheme = components.scheme?.lowercased(),
              scheme == "https" || scheme == "http",
              let host = components.host,
              !host.isEmpty else {
            return nil
        }
        return trimmed
    }

    /// 앞뒤 공백을 뗀 공개 키
    static var apiKey: String {
        anonKey.trimmingCharacters(in: .whitespacesAndNewlines)
    }
}
