import Foundation
import CoreGraphics
import SwiftData
import UIKit

/// 앱 공통 설정
enum AppConfig {
    /// 웹 버전(Vercel) 주소. 영수증 AI 인식(`/api/ocr`)도 여기에 있습니다.
    static let webBaseURL = "https://mnck.vercel.app"

    /// Apple로 로그인 버튼 표시 여부. 유료 Apple Developer 가입 + 권한 연결 후 true
    /// (MoneyCheck.entitlements를 타깃의 CODE_SIGN_ENTITLEMENTS에 연결해야 함)
    static let appleSignInEnabled = false

    /// 영수증 AI 인식 동의 문구 버전 (web/src/legal/consentText.ts AI_CONSENT_VERSION과 같아야 함)
    static let aiConsentVersion = 1

    /// 요금제(구독) 표시 여부. 결제 연결 전까지 false (docs/SUBSCRIPTION_PLAN.md T4).
    /// false면 my_subscription을 부르지 않고 설정 화면에도 요금제가 보이지 않습니다.
    static let paymentsEnabled = false

    /// 웹 주소 + path (끝의 "/" 정리). 만들 수 없으면 nil
    static func webURL(_ path: String) -> URL? {
        var base = webBaseURL.trimmingCharacters(in: .whitespacesAndNewlines)
        while base.hasSuffix("/") {
            base.removeLast()
        }
        return URL(string: base + path)
    }

    /// 이용약관 페이지
    static var termsURL: URL? {
        webURL("/terms")
    }

    /// 개인정보처리방침 페이지
    static var privacyURL: URL? {
        webURL("/privacy")
    }

    /// 도움말 및 문의 페이지(/support)
    static var supportURL: URL? {
        webURL("/support")
    }

    /// 계정 삭제 API
    static var accountDeleteURL: URL? {
        webURL("/api/account-delete")
    }

    /// 자녀 초대 코드 확인 API (로그인 없이)
    static var childInviteCheckURL: URL? {
        webURL("/api/child-invite-check")
    }

    /// 자녀 초대 코드로 가입 마치기 API (Bearer)
    static var childClaimURL: URL? {
        webURL("/api/child-claim")
    }

    /// 웹 설정의 자녀 계정 화면 (웹이 `?open=children`을 받아 설정 → 자녀 계정을 엶)
    static var childrenSettingsURL: URL? {
        webURL("/?open=children")
    }
}

// MARK: - 서버 JSON (web/api/_lib/ocrCore.ts와 같은 모양, camelCase)

nonisolated struct CloudOCRImageDTO: Encodable, Sendable {
    let mediaType: String
    /// base64 (data: 접두어 없음)
    let data: String

    enum CodingKeys: String, CodingKey {
        case mediaType
        case data
    }
}

nonisolated struct CloudOCRCategoryDTO: Encodable, Sendable {
    let key: String
    let name: String
    /// "지출" 또는 "수입"
    let kind: String

    enum CodingKeys: String, CodingKey {
        case key
        case name
        case kind
    }
}

nonisolated struct CloudOCRRequestDTO: Encodable, Sendable {
    let images: [CloudOCRImageDTO]
    /// "yyyy-MM-dd"
    let today: String
    /// "yyyy-MM-dd"
    let selectedDate: String
    let categories: [CloudOCRCategoryDTO]

    enum CodingKeys: String, CodingKey {
        case images
        case today
        case selectedDate
        case categories
    }
}

nonisolated struct CloudOCRTransactionDTO: Decodable, Sendable {
    let date: String
    let amount: Double
    /// "expense" 또는 "income"
    let type: String
    let merchant: String
    let categoryKey: String
    let paymentHint: String?
    let confidence: Double?

    enum CodingKeys: String, CodingKey {
        case date
        case amount
        case type
        case merchant
        case categoryKey
        case paymentHint
        case confidence
    }
}

nonisolated struct CloudOCRImageResultDTO: Decodable, Sendable {
    let imageIndex: Int
    let imageKind: String?
    let transactions: [CloudOCRTransactionDTO]

    enum CodingKeys: String, CodingKey {
        case imageIndex
        case imageKind
        case transactions
    }
}

nonisolated struct CloudOCRResponseDTO: Decodable, Sendable {
    let results: [CloudOCRImageResultDTO]
    let model: String?

    enum CodingKeys: String, CodingKey {
        case results
        case model
    }
}

nonisolated struct CloudOCRErrorDTO: Decodable, Sendable {
    let error: String?
    /// 서버 오류 코드 (예: "consent_required")
    let code: String?

    enum CodingKeys: String, CodingKey {
        case error
        case code
    }
}

nonisolated enum CloudOCRError: Error, Equatable {
    case notAvailable
    case encoding
    case network
    /// code: 서버 JSON의 code (예: 403 "consent_required")
    case server(status: Int, message: String?, code: String?)
    case decoding

    /// 서버가 AI 인식 동의가 없다고 거절했는지 (403 consent_required)
    var isConsentRequired: Bool {
        if case let .server(status, _, code) = self, status == 403, code == "consent_required" {
            return true
        }
        return false
    }

    /// 서버가 연령·자녀 제한으로 거절했는지 (403 age_check_required / child_inactive / guardian_ai_consent_required)
    var isAgeRestricted: Bool {
        if case let .server(status, _, code) = self, status == 403,
           ["age_check_required", "child_inactive", "guardian_ai_consent_required"].contains(code ?? "") {
            return true
        }
        return false
    }

    /// 연령·자녀 제한으로 기기 안에서 읽었을 때의 안내: "<서버 문장> 기기 안에서 인식했어요."
    /// 연령·자녀 제한이 아니거나 서버 문장이 없으면 nil
    var ageRestrictedNotice: String? {
        guard isAgeRestricted,
              case let .server(_, message, _) = self,
              let sentence = message?.trimmingCharacters(in: .whitespacesAndNewlines),
              !sentence.isEmpty
        else { return nil }
        let endsWithPunctuation = sentence.hasSuffix(".") || sentence.hasSuffix("!") || sentence.hasSuffix("?")
        return (endsWithPunctuation ? sentence : sentence + ".") + " 기기 안에서 인식했어요."
    }
}

// MARK: - 서비스

/// 영수증·카드 내역 사진을 서버(`/api/ocr` → Claude)로 읽습니다.
/// 실패하면 호출하는 쪽(OCRImportView)이 기기 안 인식(Vision + OCRParserService)으로 넘어갑니다.
/// API 키는 서버에만 있고 앱에는 없습니다.
final class CloudOCRService {
    static let maxLongSide: CGFloat = 1600
    static let jpegQuality: CGFloat = 0.82
    /// 서버 함수 제한 시간(60초)보다 조금 길게
    private static let timeout: TimeInterval = 70

    private let auth: AuthService

    init(auth: AuthService) {
        self.auth = auth
    }

    /// 서버 설정이 있고 로그인한 상태일 때만 AI 인식을 씁니다.
    static func isAvailable(auth: AuthService) -> Bool {
        SupabaseConfig.isConfigured && auth.isSignedIn && endpointURL != nil
    }

    static var endpointURL: URL? {
        var base = AppConfig.webBaseURL.trimmingCharacters(in: .whitespacesAndNewlines)
        while base.hasSuffix("/") {
            base.removeLast()
        }
        return URL(string: base + "/api/ocr")
    }

    /// 사진 한 장 → 인식된 내역. 사진마다 요청을 하나씩 보냅니다(서버 요청 크기 제한 4.5MB).
    func analyze(imageData: Data, viewModel: BudgetViewModel) async throws -> [OCRItem] {
        guard let url = Self.endpointURL else { throw CloudOCRError.notAvailable }
        let token: String
        do {
            token = try await auth.validAccessToken()
        } catch {
            throw CloudOCRError.notAvailable
        }
        guard let jpeg = Self.downscaledJPEG(from: imageData) else { throw CloudOCRError.encoding }

        let body = CloudOCRRequestDTO(
            images: [CloudOCRImageDTO(mediaType: "image/jpeg", data: jpeg.base64EncodedString())],
            today: Date().dayKeyString,
            selectedDate: viewModel.selectedDate.dayKeyString,
            categories: Self.categories(viewModel: viewModel)
        )

        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.timeoutInterval = Self.timeout
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        do {
            request.httpBody = try JSONEncoder().encode(body)
        } catch {
            throw CloudOCRError.encoding
        }

        let data: Data
        let http: HTTPURLResponse
        do {
            let (responseData, response) = try await URLSession.shared.data(for: request)
            guard let httpResponse = response as? HTTPURLResponse else { throw CloudOCRError.network }
            data = responseData
            http = httpResponse
        } catch let error as CloudOCRError {
            throw error
        } catch {
            throw CloudOCRError.network
        }

        guard (200...299).contains(http.statusCode) else {
            let errorBody = try? JSONDecoder().decode(CloudOCRErrorDTO.self, from: data)
            throw CloudOCRError.server(status: http.statusCode, message: errorBody?.error, code: errorBody?.code)
        }
        let decoded: CloudOCRResponseDTO
        do {
            decoded = try JSONDecoder().decode(CloudOCRResponseDTO.self, from: data)
        } catch {
            throw CloudOCRError.decoding
        }
        return Self.items(from: decoded, viewModel: viewModel)
    }

    // MARK: - 도우미

    /// 지출·수입 카테고리(기본 + 사용자)를 서버 형식으로
    static func categories(viewModel: BudgetViewModel) -> [CloudOCRCategoryDTO] {
        let expense = viewModel.availableCategories(for: .expense).map {
            CloudOCRCategoryDTO(key: $0.key, name: $0.name, kind: "지출")
        }
        let income = viewModel.availableCategories(for: .income).map {
            CloudOCRCategoryDTO(key: $0.key, name: $0.name, kind: "수입")
        }
        return expense + income
    }

    /// 긴 변 1600px 이하로 줄이고(확대는 안 함, 사진 방향 반영) JPEG 0.82로 압축합니다.
    static func downscaledJPEG(from data: Data) -> Data? {
        guard let image = UIImage(data: data) else { return nil }
        let size = image.size
        guard size.width > 0, size.height > 0 else { return nil }
        let longSide = max(size.width, size.height)
        let ratio = longSide > maxLongSide ? maxLongSide / longSide : 1
        let target = CGSize(
            width: max(1, (size.width * ratio).rounded()),
            height: max(1, (size.height * ratio).rounded())
        )
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        let renderer = UIGraphicsImageRenderer(size: target, format: format)
        let resized = renderer.image { context in
            UIColor.white.setFill()
            context.fill(CGRect(origin: .zero, size: target))
            image.draw(in: CGRect(origin: .zero, size: target))
        }
        guard let jpeg = resized.jpegData(compressionQuality: jpegQuality) else { return nil }
        // 서버 요청 크기 제한(4.5MB, base64로 1/3 늘어남) 아래로
        if jpeg.count > 3_000_000 {
            return resized.jpegData(compressionQuality: 0.6)
        }
        return jpeg
    }

    /// 서버 응답 → OCRItem. 카테고리·날짜·금액을 한 번 더 확인합니다.
    static func items(from response: CloudOCRResponseDTO, viewModel: BudgetViewModel) -> [OCRItem] {
        let expenseKeys = Set(viewModel.availableCategories(for: .expense).map(\.key))
        let incomeKeys = Set(viewModel.availableCategories(for: .income).map(\.key))
        let defaultSourceID = viewModel.defaultPaymentSourceID
        let fallbackDate = viewModel.selectedDate
        var items: [OCRItem] = []
        for result in response.results.sorted(by: { $0.imageIndex < $1.imageIndex }) {
            for transaction in result.transactions {
                guard transaction.amount.isFinite else { continue }
                let amount = transaction.amount.rounded()
                guard amount > 0 else { continue }
                let type: TransactionType = transaction.type == "income" ? .income : .expense
                let validKeys = type == .income ? incomeKeys : expenseKeys
                let key = validKeys.contains(transaction.categoryKey) ? transaction.categoryKey : CategoryType.etc.rawValue
                let builtIn = CategoryType(rawValue: key)
                let memo = String(transaction.merchant.trimmingCharacters(in: .whitespacesAndNewlines).prefix(80))
                items.append(OCRItem(
                    date: Date.fromDayKey(transaction.date) ?? fallbackDate,
                    type: type,
                    amount: amount,
                    category: builtIn ?? .etc,
                    memo: memo,
                    categoryKey: builtIn == nil ? key : nil,
                    paymentSourceID: matchPaymentSource(hint: transaction.paymentHint, sources: viewModel.paymentSources) ?? defaultSourceID
                ))
            }
        }
        return items
    }

    /// 결제수단 이름이 힌트와 맞으면(대소문자·공백 무시, 어느 쪽이든 포함) 그 id.
    /// 여러 개가 맞으면 힌트 안에 이름이 통째로 들어 있는 것, 그다음 가장 긴 이름. 동률이면 nil.
    static func matchPaymentSource(hint: String?, sources: [PaymentSource]) -> UUID? {
        let normalizedHint = normalize(hint ?? "")
        guard !normalizedHint.isEmpty else { return nil }
        let candidates: [(id: UUID, name: String)] = sources.compactMap { source in
            let name = normalize(source.name)
            guard !name.isEmpty, normalizedHint.contains(name) || name.contains(normalizedHint) else { return nil }
            return (id: source.id, name: name)
        }
        if candidates.count <= 1 {
            return candidates.first?.id
        }
        let inHint = candidates.filter { normalizedHint.contains($0.name) }
        let pool = inHint.isEmpty ? candidates : inHint
        let longest = pool.map { $0.name.count }.max() ?? 0
        let best = pool.filter { $0.name.count == longest }
        return best.count == 1 ? best[0].id : nil
    }

    private static func normalize(_ text: String) -> String {
        String(text.lowercased().filter { !$0.isWhitespace })
    }
}
