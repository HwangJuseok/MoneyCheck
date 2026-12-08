import Foundation
import Observation
import AuthenticationServices
import CryptoKit
import Security
import UIKit

/// 로그인 세션. Keychain에 JSON {accessToken, refreshToken, expiresAt(epoch초), userID, email, name, providers}으로 저장합니다.
nonisolated struct AuthSession: Codable, Equatable, Sendable {
    var accessToken: String
    var refreshToken: String
    /// access token 만료 시각 (epoch 초)
    var expiresAt: Int
    var userID: String
    var email: String?
    var name: String?
    /// 로그인 방식 목록 (app_metadata.providers, 예: ["google"], ["apple"]). 예전에 저장된 세션에는 없어서 옵셔널입니다.
    var providers: [String]? = nil
}

/// Supabase Auth + Google 로그인(PKCE) (docs/SYNC_CONTRACT.md §5 인증)
///
/// - `signInWithGoogle()`: ASWebAuthenticationSession으로 Google 로그인 → code 교환 → Keychain 저장
/// - `validAccessToken()`: 만료 60초 전이면 갱신(진행 중인 갱신 하나를 공유). 갱신이 400/401이면 로그아웃 상태.
/// - `signOut()`: Keychain 세션만 지웁니다. 기기 안의 가계부 데이터는 그대로입니다.
@Observable
final class AuthService {
    /// 현재 세션 (nil이면 로그아웃 상태)
    private(set) var session: AuthSession? = nil
    /// Google 로그인 진행 중
    private(set) var isSigningIn = false
    /// 마지막 로그인/갱신 오류 (화면 표시용 한국어)
    var lastError: String? = nil

    var isSignedIn: Bool {
        session != nil
    }

    var userEmail: String? {
        session?.email
    }

    /// 표시용 이름 (이름이 없으면 이메일)
    var userDisplayName: String? {
        if let name = session?.name, !name.isEmpty {
            return name
        }
        return session?.email
    }

    /// Apple로 로그인한 계정인지 (계정 삭제 때 Apple 연결 해제 단계에 씀)
    var isAppleUser: Bool {
        session?.providers?.contains("apple") ?? false
    }

    @ObservationIgnored private var refreshTask: Task<AuthSession, Error>? = nil
    @ObservationIgnored private var webAuthSession: ASWebAuthenticationSession? = nil
    @ObservationIgnored private var presentationProvider: WebAuthPresentationProvider? = nil
    /// Apple 로그인 요청에 넣은 nonce의 원문 (Apple에는 SHA256 값, Supabase에는 원문을 보냄)
    @ObservationIgnored private var appleRawNonce: String? = nil

    /// 갱신을 미리 하는 여유 시간 (초)
    private static let refreshLeewaySeconds = 60

    init() {
        session = Self.loadStoredSession()
    }

    // MARK: - 로그인 / 로그아웃

    /// Google 로그인. 실패하면 lastError에 한국어 메시지를 남깁니다. 사용자가 취소하면 메시지 없이 끝납니다.
    func signInWithGoogle() async {
        guard SupabaseConfig.isConfigured, let base = SupabaseConfig.baseURLString else {
            lastError = SupabaseError.notConfigured.errorDescription
            return
        }
        guard !isSigningIn else { return }
        isSigningIn = true
        lastError = nil
        defer { isSigningIn = false }

        let verifier = Self.makeCodeVerifier()
        let challenge = Self.codeChallenge(for: verifier)
        guard let authorizeURL = Self.authorizeURL(base: base, challenge: challenge) else {
            lastError = "로그인 주소를 만들 수 없어요. Supabase 주소를 확인해 주세요."
            return
        }

        do {
            let callbackURL = try await runWebAuthentication(url: authorizeURL)
            let code = try Self.authorizationCode(from: callbackURL)
            let newSession = try await exchangeCode(code, verifier: verifier)
            setSession(newSession)
        } catch let error as SupabaseError {
            if case .cancelled = error {
                return
            }
            lastError = error.errorDescription
        } catch {
            lastError = "로그인에 실패했어요: \(error.localizedDescription)"
        }
    }

    // MARK: - Apple 로그인

    /// SignInWithAppleButton의 onRequest에서 부릅니다. 이름·이메일을 요청하고 새 nonce를 만듭니다.
    func configureAppleRequest(_ request: ASAuthorizationAppleIDRequest) {
        let rawNonce = Self.makeRawNonce()
        appleRawNonce = rawNonce
        request.requestedScopes = [.fullName, .email]
        request.nonce = Self.sha256Hex(rawNonce)
    }

    /// SignInWithAppleButton의 onCompletion 결과로 Supabase에 로그인합니다.
    /// 실패하면 lastError에 한국어 메시지를 남깁니다. 사용자가 취소하면 메시지 없이 끝납니다.
    func completeAppleSignIn(_ result: Result<ASAuthorization, Error>) async {
        // await 전에 필요한 값을 모두 꺼내 둡니다.
        let rawNonce = appleRawNonce
        appleRawNonce = nil
        let idToken: String
        let fullName: String?
        switch result {
        case .failure(let error):
            if Self.isAppleCancellation(error) {
                return
            }
            lastError = "Apple 로그인에 실패했어요: \(error.localizedDescription)"
            return
        case .success(let authorization):
            guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
                  let tokenData = credential.identityToken,
                  let token = String(data: tokenData, encoding: .utf8),
                  !token.isEmpty else {
                lastError = "Apple 로그인 정보를 받지 못했어요. 다시 시도해 주세요."
                return
            }
            idToken = token
            fullName = Self.displayName(from: credential.fullName)
        }
        guard SupabaseConfig.isConfigured else {
            lastError = SupabaseError.notConfigured.errorDescription
            return
        }
        guard let rawNonce, !rawNonce.isEmpty else {
            lastError = "Apple 로그인 정보를 확인하지 못했어요. 다시 시도해 주세요."
            return
        }
        guard !isSigningIn else { return }
        isSigningIn = true
        lastError = nil
        defer { isSigningIn = false }

        do {
            let body = try JSONEncoder().encode(IDTokenBody(provider: "apple", idToken: idToken, nonce: rawNonce))
            let response = try await tokenRequest(grantType: "id_token", body: body)
            setSession(Self.makeSession(from: response, previous: nil))
        } catch let error as SupabaseError {
            if case .cancelled = error {
                return
            }
            lastError = error.errorDescription
            return
        } catch {
            lastError = "로그인에 실패했어요: \(error.localizedDescription)"
            return
        }

        // Apple은 이름을 처음 로그인할 때 한 번만 줍니다. 받았으면 서버 프로필에도 남겨 둡니다(실패는 무시).
        if let fullName {
            await updateUserFullName(fullName)
        }
    }

    /// Apple 인증 결과에서 authorizationCode(문자열)를 꺼냅니다. 계정 삭제 때 Apple 연결 해제에 씁니다.
    static func appleAuthorizationCode(from result: Result<ASAuthorization, Error>) -> String? {
        guard case .success(let authorization) = result,
              let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
              let codeData = credential.authorizationCode,
              let code = String(data: codeData, encoding: .utf8),
              !code.isEmpty else {
            return nil
        }
        return code
    }

    /// 사용자가 Apple 로그인 창을 닫았는지
    static func isAppleCancellation(_ error: Error) -> Bool {
        if let authError = error as? ASAuthorizationError, authError.code == .canceled {
            return true
        }
        return false
    }

    /// `PUT /auth/v1/user` {"data":{"full_name":...}}. 성공하면 세션의 이름도 채웁니다. 실패는 무시합니다.
    private func updateUserFullName(_ fullName: String) async {
        guard SupabaseConfig.isConfigured,
              let base = SupabaseConfig.baseURLString,
              let url = URL(string: base + "/auth/v1/user"),
              let token = session?.accessToken else {
            return
        }
        var request = URLRequest(url: url)
        request.httpMethod = "PUT"
        request.timeoutInterval = 30
        request.setValue(SupabaseConfig.apiKey, forHTTPHeaderField: "apikey")
        request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        guard let body = try? JSONEncoder().encode(UserMetadataUpdateBody(data: ["full_name": fullName])) else {
            return
        }
        request.httpBody = body
        do {
            let (_, http) = try await SupabaseREST.perform(request)
            guard (200..<300).contains(http.statusCode) else {
                print("Supabase user name update failed: \(http.statusCode)")
                return
            }
            if var current = session, (current.name ?? "").isEmpty {
                current.name = fullName
                setSession(current)
            }
        } catch {
            print("Supabase user name update failed: \(error)")
        }
    }

    /// 로그아웃: Keychain 세션만 지웁니다. (기기 데이터는 유지)
    func signOut() {
        refreshTask?.cancel()
        refreshTask = nil
        session = nil
        lastError = nil
        KeychainStore.delete()
    }

    // MARK: - 토큰

    /// 요청에 쓸 access token. 만료 60초 전이면 먼저 갱신합니다.
    /// - Throws: SupabaseError.notConfigured / .notSignedIn / .offline / .server
    func validAccessToken() async throws -> String {
        guard SupabaseConfig.isConfigured else { throw SupabaseError.notConfigured }
        guard let current = session else { throw SupabaseError.notSignedIn }
        let now = Int(Date().timeIntervalSince1970)
        if current.expiresAt - now > Self.refreshLeewaySeconds {
            return current.accessToken
        }
        return try await refreshSession().accessToken
    }

    /// 세션을 갱신합니다. 이미 진행 중인 갱신이 있으면 그 결과를 함께 기다립니다.
    /// 서버가 400/401로 거절하면 로그아웃 상태가 되고 SupabaseError.notSignedIn을 던집니다.
    @discardableResult
    func refreshSession() async throws -> AuthSession {
        if let running = refreshTask {
            return try await running.value
        }
        guard let current = session else { throw SupabaseError.notSignedIn }

        let task = Task<AuthSession, Error> {
            try await self.performRefresh(current)
        }
        refreshTask = task
        do {
            let refreshed = try await task.value
            refreshTask = nil
            return refreshed
        } catch {
            refreshTask = nil
            throw error
        }
    }

    private func performRefresh(_ current: AuthSession) async throws -> AuthSession {
        let body = try JSONEncoder().encode(RefreshTokenBody(refreshToken: current.refreshToken))
        do {
            let response = try await tokenRequest(grantType: "refresh_token", body: body)
            let refreshed = Self.makeSession(from: response, previous: current)
            // 갱신하는 동안 로그아웃했거나 다른 계정으로 로그인했으면 덮어쓰지 않습니다.
            guard let latest = session else { throw SupabaseError.notSignedIn }
            guard latest.refreshToken == current.refreshToken else { return latest }
            setSession(refreshed)
            return refreshed
        } catch let error as SupabaseError {
            if case .server(let status, _, _) = error, status == 400 || status == 401 {
                if session?.refreshToken == current.refreshToken {
                    session = nil
                    KeychainStore.delete()
                    lastError = "로그인이 만료됐어요. 다시 로그인해 주세요."
                }
                throw SupabaseError.notSignedIn
            }
            throw error
        }
    }

    // MARK: - 세션 저장

    private func setSession(_ newSession: AuthSession) {
        session = newSession
        if let data = try? JSONEncoder().encode(newSession) {
            KeychainStore.save(data)
        }
    }

    private static func loadStoredSession() -> AuthSession? {
        guard let data = KeychainStore.load() else { return nil }
        guard let stored = try? JSONDecoder().decode(AuthSession.self, from: data),
              !stored.accessToken.isEmpty,
              !stored.refreshToken.isEmpty else {
            KeychainStore.delete()
            return nil
        }
        return stored
    }

    // MARK: - Auth 서버 요청

    private func exchangeCode(_ code: String, verifier: String) async throws -> AuthSession {
        let body = try JSONEncoder().encode(PKCETokenBody(authCode: code, codeVerifier: verifier))
        let response = try await tokenRequest(grantType: "pkce", body: body)
        return Self.makeSession(from: response, previous: nil)
    }

    /// `POST {url}/auth/v1/token?grant_type=<grantType>` (apikey만, Authorization 없음)
    private func tokenRequest(grantType: String, body: Data) async throws -> TokenResponse {
        guard SupabaseConfig.isConfigured,
              let base = SupabaseConfig.baseURLString,
              let url = URL(string: base + "/auth/v1/token?grant_type=" + grantType) else {
            throw SupabaseError.notConfigured
        }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.timeoutInterval = 30
        request.setValue(SupabaseConfig.apiKey, forHTTPHeaderField: "apikey")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.httpBody = body

        let (data, http) = try await SupabaseREST.perform(request)
        guard (200..<300).contains(http.statusCode) else {
            let error = SupabaseREST.error(status: http.statusCode, data: data)
            print("Supabase auth \(grantType) failed: \(http.statusCode) \(error)")
            throw error
        }
        let decoded = try SupabaseREST.decode(TokenResponse.self, from: data)
        guard !decoded.accessToken.isEmpty, !decoded.refreshToken.isEmpty else {
            throw SupabaseError.invalidResponse
        }
        return decoded
    }

    private static func makeSession(from response: TokenResponse, previous: AuthSession?) -> AuthSession {
        let now = Int(Date().timeIntervalSince1970)
        let expiresAt: Int
        if let absolute = response.expiresAt, absolute > 0 {
            expiresAt = absolute
        } else {
            expiresAt = now + max(response.expiresIn ?? 3600, 0)
        }
        let metadataName = response.user?.fullName ?? response.user?.name
        return AuthSession(
            accessToken: response.accessToken,
            refreshToken: response.refreshToken,
            expiresAt: expiresAt,
            userID: response.user?.id ?? previous?.userID ?? "",
            email: response.user?.email ?? previous?.email,
            name: metadataName ?? previous?.name,
            providers: response.user?.providers ?? previous?.providers
        )
    }

    // MARK: - ASWebAuthenticationSession

    private func runWebAuthentication(url: URL) async throws -> URL {
        // 로그인 창을 띄울 창(scene)이 없으면 시작하지 않습니다. 로그인 버튼이 화면에 있는 동안에는 생기지 않는 경우입니다.
        guard let anchor = WebAuthPresentationProvider.currentAnchor() else {
            throw SupabaseError.authFailed("로그인 창을 열 수 없어요.")
        }
        let provider = WebAuthPresentationProvider(fallbackAnchor: anchor)
        presentationProvider = provider
        defer {
            webAuthSession = nil
            presentationProvider = nil
        }

        return try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<URL, Error>) in
            // continuation은 정확히 한 번만 resume 합니다. (start() 실패와 완료 핸들러가 겹쳐도 크래시하지 않도록)
            let resumeOnce = ResumeOnceFlag()
            // 완료 핸들러에서는 continuation resume만 합니다. (docs/SYNC_CONTRACT.md §7-6)
            let authSession = ASWebAuthenticationSession(
                url: url,
                callbackURLScheme: SupabaseConfig.callbackScheme
            ) { @Sendable callbackURL, error in
                guard resumeOnce.claim() else { return }
                if let callbackURL {
                    continuation.resume(returning: callbackURL)
                } else if let authError = error as? ASWebAuthenticationSessionError,
                          authError.code == .canceledLogin {
                    continuation.resume(throwing: SupabaseError.cancelled)
                } else if let error {
                    continuation.resume(throwing: SupabaseError.authFailed(error.localizedDescription))
                } else {
                    continuation.resume(throwing: SupabaseError.invalidResponse)
                }
            }
            authSession.presentationContextProvider = provider
            authSession.prefersEphemeralWebBrowserSession = false
            // 진행 중에는 강한 참조를 유지합니다.
            webAuthSession = authSession
            if !authSession.start() {
                webAuthSession = nil
                if resumeOnce.claim() {
                    continuation.resume(throwing: SupabaseError.authFailed("로그인 창을 열 수 없어요."))
                }
            }
        }
    }

    // MARK: - PKCE / URL 도우미

    /// 64자 URL-safe code verifier (48 랜덤 바이트의 base64url)
    static func makeCodeVerifier() -> String {
        var bytes = [UInt8](repeating: 0, count: 48)
        let status = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
        if status != errSecSuccess {
            var generator = SystemRandomNumberGenerator()
            for index in bytes.indices {
                bytes[index] = UInt8.random(in: UInt8.min...UInt8.max, using: &generator)
            }
        }
        return base64URLEncoded(Data(bytes))
    }

    /// Apple 로그인 nonce 원문 (32 랜덤 바이트의 base64url)
    static func makeRawNonce() -> String {
        var bytes = [UInt8](repeating: 0, count: 32)
        let status = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
        if status != errSecSuccess {
            var generator = SystemRandomNumberGenerator()
            for index in bytes.indices {
                bytes[index] = UInt8.random(in: UInt8.min...UInt8.max, using: &generator)
            }
        }
        return base64URLEncoded(Data(bytes))
    }

    /// SHA256(text)의 소문자 16진수 문자열 (Apple 요청의 nonce)
    static func sha256Hex(_ text: String) -> String {
        let digest = SHA256.hash(data: Data(text.utf8))
        return digest.map { String(format: "%02x", $0) }.joined()
    }

    /// Apple이 준 이름 → 표시용 문자열 (없거나 비었으면 nil)
    static func displayName(from components: PersonNameComponents?) -> String? {
        guard let components else { return nil }
        let formatted = PersonNameComponentsFormatter.localizedString(from: components, style: .default, options: [])
            .trimmingCharacters(in: .whitespacesAndNewlines)
        if !formatted.isEmpty {
            return formatted
        }
        let joined = [components.givenName, components.familyName]
            .compactMap { $0?.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
            .joined(separator: " ")
        return joined.isEmpty ? nil : joined
    }

    /// base64url(SHA256(verifier)), 패딩 없음
    static func codeChallenge(for verifier: String) -> String {
        let digest = SHA256.hash(data: Data(verifier.utf8))
        return base64URLEncoded(Data(digest))
    }

    static func base64URLEncoded(_ data: Data) -> String {
        data.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    /// `{url}/auth/v1/authorize?provider=google&redirect_to=<인코딩>&code_challenge=…&code_challenge_method=s256`
    static func authorizeURL(base: String, challenge: String) -> URL? {
        let redirect = percentEncoded(SupabaseConfig.redirectURL)
        let text = base
            + "/auth/v1/authorize?provider=google"
            + "&redirect_to=" + redirect
            + "&code_challenge=" + percentEncoded(challenge)
            + "&code_challenge_method=s256"
        return URL(string: text)
    }

    private static func percentEncoded(_ text: String) -> String {
        var allowed = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789")
        allowed.insert(charactersIn: "-._~")
        return text.addingPercentEncoding(withAllowedCharacters: allowed) ?? text
    }

    /// 콜백 URL(query 또는 fragment)에서 code를 꺼냅니다. 없으면 error_description으로 오류를 던집니다.
    static func authorizationCode(from url: URL) throws -> String {
        var values: [String: String] = [:]
        if let components = URLComponents(url: url, resolvingAgainstBaseURL: false) {
            for item in components.queryItems ?? [] {
                if let value = item.value {
                    values[item.name] = value
                }
            }
            if let fragment = components.fragment,
               !fragment.isEmpty,
               let fragmentComponents = URLComponents(string: "moneycheck://callback?" + fragment) {
                for item in fragmentComponents.queryItems ?? [] where values[item.name] == nil {
                    if let value = item.value {
                        values[item.name] = value
                    }
                }
            }
        }
        if let code = values["code"], !code.isEmpty {
            return code
        }
        let rawDescription = values["error_description"] ?? values["error"] ?? ""
        let description = rawDescription.replacingOccurrences(of: "+", with: " ")
        throw SupabaseError.authFailed(description)
    }
}

// MARK: - 요청/응답 본문

nonisolated private struct PKCETokenBody: Encodable {
    let authCode: String
    let codeVerifier: String

    enum CodingKeys: String, CodingKey {
        case authCode = "auth_code"
        case codeVerifier = "code_verifier"
    }
}

/// `grant_type=id_token` 본문 (Apple: nonce는 원문)
nonisolated private struct IDTokenBody: Encodable {
    let provider: String
    let idToken: String
    let nonce: String

    enum CodingKeys: String, CodingKey {
        case provider
        case idToken = "id_token"
        case nonce
    }
}

/// `PUT /auth/v1/user` 본문 {"data": {...}} (user_metadata 갱신)
nonisolated private struct UserMetadataUpdateBody: Encodable {
    let data: [String: String]

    enum CodingKeys: String, CodingKey {
        case data
    }
}

nonisolated private struct RefreshTokenBody: Encodable {
    let refreshToken: String

    enum CodingKeys: String, CodingKey {
        case refreshToken = "refresh_token"
    }
}

/// `/auth/v1/token` 응답 중 필요한 값만 읽습니다.
nonisolated private struct TokenResponse: Decodable {
    let accessToken: String
    let refreshToken: String
    let expiresIn: Int?
    let expiresAt: Int?
    let user: TokenUser?

    enum CodingKeys: String, CodingKey {
        case accessToken = "access_token"
        case refreshToken = "refresh_token"
        case expiresIn = "expires_in"
        case expiresAt = "expires_at"
        case user
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        accessToken = (try? container.decodeIfPresent(String.self, forKey: .accessToken)) ?? ""
        refreshToken = (try? container.decodeIfPresent(String.self, forKey: .refreshToken)) ?? ""
        expiresIn = container.flexibleInt(forKey: .expiresIn)
        expiresAt = container.flexibleInt(forKey: .expiresAt)
        user = try? container.decodeIfPresent(TokenUser.self, forKey: .user)
    }
}

nonisolated private struct TokenUser: Decodable {
    let id: String?
    let email: String?
    let fullName: String?
    let name: String?
    /// app_metadata.providers (없으면 app_metadata.provider 하나). 둘 다 없으면 nil
    let providers: [String]?

    enum CodingKeys: String, CodingKey {
        case id
        case email
        case userMetadata = "user_metadata"
        case appMetadata = "app_metadata"
    }

    enum MetadataKeys: String, CodingKey {
        case fullName = "full_name"
        case name
    }

    enum AppMetadataKeys: String, CodingKey {
        case provider
        case providers
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try? container.decodeIfPresent(String.self, forKey: .id)
        email = try? container.decodeIfPresent(String.self, forKey: .email)
        if let metadata = try? container.nestedContainer(keyedBy: MetadataKeys.self, forKey: .userMetadata) {
            fullName = try? metadata.decodeIfPresent(String.self, forKey: .fullName)
            name = try? metadata.decodeIfPresent(String.self, forKey: .name)
        } else {
            fullName = nil
            name = nil
        }
        if let appMetadata = try? container.nestedContainer(keyedBy: AppMetadataKeys.self, forKey: .appMetadata) {
            let list = (try? appMetadata.decodeIfPresent([String].self, forKey: .providers)) ?? nil
            let single = (try? appMetadata.decodeIfPresent(String.self, forKey: .provider)) ?? nil
            if let list, !list.isEmpty {
                providers = list
            } else if let single, !single.isEmpty {
                providers = [single]
            } else {
                providers = nil
            }
        } else {
            providers = nil
        }
    }
}

// MARK: - continuation 한 번만 resume

/// 여러 스레드에서 불려도 처음 한 번만 true를 돌려줍니다.
nonisolated private final class ResumeOnceFlag: @unchecked Sendable {
    private let lock = NSLock()
    private var claimed = false

    func claim() -> Bool {
        lock.lock()
        defer { lock.unlock() }
        if claimed { return false }
        claimed = true
        return true
    }
}

// MARK: - 로그인 창 표시 위치

/// ASWebAuthenticationSession이 로그인 창을 띄울 창을 알려 줍니다.
final class WebAuthPresentationProvider: NSObject, ASWebAuthenticationPresentationContextProviding {
    /// 로그인을 시작할 때 찾아 둔 창. 시스템이 물어볼 때 창을 못 찾으면 이것을 씁니다.
    /// (iOS 26에서 scene 없는 `ASPresentationAnchor()`/`UIWindow()`는 deprecated)
    private let fallbackAnchor: ASPresentationAnchor

    init(fallbackAnchor: ASPresentationAnchor) {
        self.fallbackAnchor = fallbackAnchor
        super.init()
    }

    nonisolated func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        // 시스템이 메인 스레드에서 호출합니다.
        MainActor.assumeIsolated {
            WebAuthPresentationProvider.currentAnchor() ?? fallbackAnchor
        }
    }

    /// 지금 화면에 있는 창. 연결된 UIWindowScene이 하나도 없으면 nil.
    static func currentAnchor() -> ASPresentationAnchor? {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        let scene = scenes.first(where: { $0.activationState == .foregroundActive }) ?? scenes.first
        if let scene {
            if let keyWindow = scene.keyWindow {
                return keyWindow
            }
            if let firstWindow = scene.windows.first {
                return firstWindow
            }
            return UIWindow(windowScene: scene)
        }
        return nil
    }
}
