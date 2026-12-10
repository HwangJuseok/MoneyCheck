import Foundation

/// Supabase(PostgREST / Auth) 요청 오류. 설명은 화면에 그대로 보여 줄 수 있는 한국어입니다.
nonisolated enum SupabaseError: LocalizedError, Equatable {
    /// SupabaseConfig에 url/키가 없음
    case notConfigured
    /// 로그인하지 않았거나 세션이 만료되어 로그아웃됨
    case notSignedIn
    /// 네트워크 연결 없음 (URLError)
    case offline
    /// 사용자가 취소했거나 요청이 취소됨
    case cancelled
    /// Google 로그인 실패 (콜백의 error_description 등)
    case authFailed(String)
    /// 서버가 2xx가 아닌 응답을 줌. PostgREST 오류 JSON {message, code, details, hint}의 message/code.
    case server(status: Int, code: String?, message: String)
    /// HTTP 응답이 아님
    case invalidResponse
    /// 응답 JSON 해석 실패
    case decoding(String)

    var errorDescription: String? {
        switch self {
        case .notConfigured:
            return "Supabase 설정이 필요해요. SupabaseConfig.swift에 주소와 키를 넣어 주세요."
        case .notSignedIn:
            return "로그인이 필요해요."
        case .offline:
            return "인터넷에 연결되어 있지 않아요."
        case .cancelled:
            return "취소했어요."
        case .authFailed(let detail):
            let trimmed = detail.trimmingCharacters(in: .whitespacesAndNewlines)
            return trimmed.isEmpty ? "로그인에 실패했어요." : "로그인에 실패했어요: \(trimmed)"
        case .server(let status, let code, let message):
            if let known = SupabaseError.knownMessage(message) {
                return known
            }
            if let code, let known = SupabaseError.knownMessage(code) {
                return known
            }
            if let code, ["PGRST202", "PGRST205", "42883", "42P01"].contains(code) {
                return "서버에 MoneyCheck 테이블이나 함수가 없어요. SETUP 문서의 SQL을 실행했는지 확인해 주세요."
            }
            if status == 401 {
                return "로그인이 만료됐어요. 다시 로그인해 주세요."
            }
            if status == 403 {
                return "권한이 없어요. 가계부에 참여했는지 확인해 주세요."
            }
            let detail = message.trimmingCharacters(in: .whitespacesAndNewlines)
            return detail.isEmpty ? "서버 오류(\(status))가 났어요." : "서버 오류(\(status)): \(detail)"
        case .invalidResponse:
            return "서버 응답을 이해할 수 없어요."
        case .decoding:
            return "서버 데이터를 읽지 못했어요."
        }
    }

    /// RPC가 raise 하는 오류 이름 → 한국어
    static func knownMessage(_ text: String) -> String? {
        let value = text.lowercased()
        if value.contains("invalid_code") { return "초대 코드가 올바르지 않아요." }
        if value.contains("expired_code") { return "초대 코드가 만료됐어요." }
        if value.contains("already_member") { return "이미 가계부에 참여하고 있어요. 다른 가계부로 옮기려면 초대 코드로 참여하세요." }
        if value.contains("not_member") { return "아직 가계부에 참여하지 않았어요." }
        if value.contains("not_authenticated") { return "로그인이 필요해요." }
        if value.contains("jwt expired") { return "로그인이 만료됐어요. 다시 로그인해 주세요." }
        if value.contains("age_suspended") { return "나이 확인이 끝날 때까지 가계부를 쓸 수 없어요. 앱을 다시 열어 확인해 주세요." }
        return nil
    }
}

/// PostgREST 요청 도우미. 모든 요청은 `apikey` 헤더 + 사용자 access token(Bearer)으로 보냅니다.
/// (공개 키를 Bearer로 보내지 않습니다 — docs/SYNC_CONTRACT.md §5)
final class SupabaseREST {
    private let auth: AuthService

    init(auth: AuthService) {
        self.auth = auth
    }

    // MARK: - 공개 API

    /// `POST /rest/v1/rpc/<name>` 후 응답 JSON을 T로 디코드합니다.
    func rpc<T: Decodable>(_ name: String, params: (any Encodable)? = nil) async throws -> T {
        let data = try await rpcRaw(name, params: params)
        return try Self.decode(T.self, from: data)
    }

    /// `POST /rest/v1/rpc/<name>` 후 응답 본문을 그대로 돌려줍니다. (json/null/void 반환 함수용)
    func rpcRaw(_ name: String, params: (any Encodable)? = nil) async throws -> Data {
        let body: Data
        if let params {
            body = try JSONEncoder().encode(params)
        } else {
            body = Data("{}".utf8)
        }
        return try await send(method: "POST", path: "rpc/\(name)", query: [], body: body, headers: [:])
    }

    /// `POST /rest/v1/<table>?on_conflict=...` 일괄 upsert. rows는 JSON 배열(모든 객체 키가 같아야 함).
    func upsert(table: String, rows: Data, onConflict: String) async throws {
        _ = try await send(
            method: "POST",
            path: table,
            query: [URLQueryItem(name: "on_conflict", value: onConflict)],
            body: rows,
            headers: ["Prefer": "resolution=merge-duplicates,return=minimal"]
        )
    }

    /// `PATCH /rest/v1/<table>?<query>` (예: household_id=eq.H&id=in.(a,b))
    func patch(table: String, query: [URLQueryItem], body: Data) async throws {
        _ = try await send(
            method: "PATCH",
            path: table,
            query: query,
            body: body,
            headers: ["Prefer": "return=minimal"]
        )
    }

    // MARK: - 공용 도우미 (AuthService도 사용)

    /// URLSession 요청. URLError는 .offline(취소는 .cancelled)으로 바꿉니다.
    static func perform(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        do {
            let (data, response) = try await URLSession.shared.data(for: request)
            guard let http = response as? HTTPURLResponse else {
                throw SupabaseError.invalidResponse
            }
            return (data, http)
        } catch let urlError as URLError {
            if urlError.code == .cancelled {
                throw SupabaseError.cancelled
            }
            throw SupabaseError.offline
        } catch is CancellationError {
            throw SupabaseError.cancelled
        }
    }

    /// 2xx가 아닌 응답 본문(PostgREST {message, code, details, hint} 또는 Auth {msg, error_code, error_description})을 오류로 바꿉니다.
    static func error(status: Int, data: Data) -> SupabaseError {
        var message = ""
        var code: String? = nil
        if let object = (try? JSONSerialization.jsonObject(with: data, options: [])) as? [String: Any] {
            if let text = object["message"] as? String {
                message = text
            } else if let text = object["msg"] as? String {
                message = text
            } else if let text = object["error_description"] as? String {
                message = text
            } else if let text = object["error"] as? String {
                message = text
            }
            if let text = object["code"] as? String {
                code = text
            } else if let text = object["error_code"] as? String {
                code = text
            }
        } else if let text = String(data: data, encoding: .utf8) {
            message = String(text.prefix(200))
        }
        return .server(status: status, code: code, message: message)
    }

    /// 응답이 비었거나 JSON null 인지
    static func isNullJSON(_ data: Data) -> Bool {
        guard let text = String(data: data, encoding: .utf8) else { return data.isEmpty }
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty || trimmed == "null"
    }

    /// JSON 디코드. 실패하면 SupabaseError.decoding.
    static func decode<T: Decodable>(_ type: T.Type, from data: Data) throws -> T {
        do {
            return try JSONDecoder().decode(type, from: data)
        } catch {
            print("Supabase decode failed (\(T.self)): \(error)")
            throw SupabaseError.decoding(String(describing: error))
        }
    }

    // MARK: - 내부

    private func send(
        method: String,
        path: String,
        query: [URLQueryItem],
        body: Data?,
        headers: [String: String],
        allowRetry: Bool = true
    ) async throws -> Data {
        let token = try await auth.validAccessToken()
        let request = try makeRequest(method: method, path: path, query: query, body: body, headers: headers, token: token)
        let (data, http) = try await Self.perform(request)

        if http.statusCode == 401 && allowRetry {
            // 토큰이 서버에서 먼저 만료된 경우: 한 번만 갱신 후 재시도
            _ = try await auth.refreshSession()
            return try await send(method: method, path: path, query: query, body: body, headers: headers, allowRetry: false)
        }
        guard (200..<300).contains(http.statusCode) else {
            let error = Self.error(status: http.statusCode, data: data)
            print("Supabase \(method) \(path) failed: \(http.statusCode) \(error)")
            throw error
        }
        return data
    }

    private func makeRequest(
        method: String,
        path: String,
        query: [URLQueryItem],
        body: Data?,
        headers: [String: String],
        token: String
    ) throws -> URLRequest {
        guard SupabaseConfig.isConfigured,
              let base = SupabaseConfig.baseURLString,
              var components = URLComponents(string: base + "/rest/v1/" + path) else {
            throw SupabaseError.notConfigured
        }
        if !query.isEmpty {
            components.queryItems = query
        }
        guard let url = components.url else {
            throw SupabaseError.notConfigured
        }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.timeoutInterval = 30
        request.setValue(SupabaseConfig.apiKey, forHTTPHeaderField: "apikey")
        request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        for (name, value) in headers {
            request.setValue(value, forHTTPHeaderField: name)
        }
        request.httpBody = body
        return request
    }
}
