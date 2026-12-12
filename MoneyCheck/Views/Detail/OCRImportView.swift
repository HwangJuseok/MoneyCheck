import SwiftUI
import PhotosUI
import UIKit

public struct OCRItem: Identifiable {
    public let id: UUID
    public var date: Date
    public var type: TransactionType
    public var amount: Double
    public var category: CategoryType
    public var memo: String
    public var isSelected: Bool
    /// 사용자 카테고리 등 카테고리 키 (nil이면 category의 rawValue)
    public var categoryKey: String?
    /// 결제수단 id (nil = 미지정)
    public var paymentSourceID: UUID?

    public init(
        id: UUID = UUID(),
        date: Date,
        type: TransactionType = .expense,
        amount: Double,
        category: CategoryType = .etc,
        memo: String,
        isSelected: Bool = true,
        categoryKey: String? = nil,
        paymentSourceID: UUID? = nil
    ) {
        self.id = id
        self.date = date
        self.type = type
        self.amount = amount
        self.category = category
        self.memo = memo
        self.isSelected = isSelected
        self.categoryKey = categoryKey
        self.paymentSourceID = paymentSourceID
    }

    fileprivate init(result: ParsedOCRResult, paymentSourceID: UUID?) {
        self.init(
            date: result.date,
            type: result.type,
            amount: result.amount,
            category: result.category,
            memo: result.merchant,
            paymentSourceID: paymentSourceID
        )
    }
}

public struct OCRImportView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(AuthService.self) private var auth
    @Environment(SyncService.self) private var sync
    var viewModel: BudgetViewModel
    @State private var selectedPhotoItems: [PhotosPickerItem] = []
    @State private var imageData: [Data] = []
    @State private var ocrItems: [OCRItem] = []
    @State private var editingItem: OCRItem?
    @State private var isProcessing = false
    @State private var errorMessage: String?
    @State private var progressText = "선택한 사진을 분석하고 있습니다..."
    /// AI 인식이 실패해 기기 안 인식으로 바꿨을 때 보여 주는 짧은 안내
    @State private var notice: String?
    /// AI 인식 동의 시트
    @State private var showingAIConsent = false
    /// 동의 답을 기다리는 사진
    @State private var pendingConsentItems: [PhotosPickerItem] = []
    private let ocrService = OCRService()
    private let parser = OCRParserService()

    public init(viewModel: BudgetViewModel) { self.viewModel = viewModel }

    public var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                thumbnailStrip
                if let notice, !isProcessing {
                    Text(notice)
                        .mcFont(.caption)
                        .foregroundStyle(Theme.textSecondary)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.horizontal, MCSpace.screen)
                        .padding(.bottom, MCSpace.xxs)
                }
                if isProcessing {
                    ProgressView {
                        Text(progressText)
                            .monospacedDigit()
                            .mcFont(.subhead)
                            .foregroundStyle(Theme.textSecondary)
                    }
                    .tint(Theme.textSecondary)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else if ocrItems.isEmpty {
                    emptyState
                } else {
                    resultList
                }
                if !ocrItems.isEmpty { saveButton }
            }
            .background(Theme.background.ignoresSafeArea())
            .navigationTitle("영수증 가져오기")
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(Theme.background, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) { Button("닫기") { dismiss() } }
            }
            .onChange(of: selectedPhotoItems) { _, items in
                guard !items.isEmpty else { return }
                Task { await startProcessing(Array(items.prefix(5))) }
            }
            .sheet(item: $editingItem) { item in
                TransactionFormView(
                    viewModel: viewModel,
                    ocrItem: toLegacy(item),
                    onOCRSave: { updated in
                        applyEdit(updated, to: item)
                    }
                )
            }
            .alert("OCR 안내", isPresented: errorAlertBinding) {
                Button("확인", role: .cancel) { errorMessage = nil }
            } message: { Text(errorMessage ?? "인식된 거래가 없습니다.") }
        }
        .sheet(isPresented: $showingAIConsent) {
            AIConsentSheet(
                onAgree: { agreeToAIConsent() },
                onDecline: { declineAIConsent() }
            )
            .interactiveDismissDisabled()
        }
    }

    private var thumbnailStrip: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: MCSpace.xs) {
                PhotosPicker(selection: $selectedPhotoItems, maxSelectionCount: 5, matching: .images) {
                    Image(systemName: "plus")
                        .font(.title3.weight(.semibold))
                        .foregroundStyle(Theme.text)
                        .frame(width: 64, height: 64)
                        .background(Theme.control, in: RoundedRectangle(cornerRadius: MCRadius.md, style: .continuous))
                }
                ForEach(Array(imageData.enumerated()), id: \.offset) { _, data in
                    if let image = UIImage(data: data) {
                        Image(uiImage: image)
                            .resizable()
                            .scaledToFill()
                            .frame(width: 64, height: 64)
                            .clipShape(RoundedRectangle(cornerRadius: MCRadius.md, style: .continuous))
                            .overlay(
                                RoundedRectangle(cornerRadius: MCRadius.md, style: .continuous)
                                    .strokeBorder(Theme.rule, lineWidth: 1)
                            )
                    }
                }
            }
            .padding(.horizontal, MCSpace.screen)
            .padding(.vertical, MCSpace.sm)
        }
    }

    private var emptyState: some View {
        VStack(spacing: MCSpace.md) {
            // 장식 아이콘 (읽어 주지 않음)
            Image(systemName: "doc.text.viewfinder")
                .font(.largeTitle)
                .foregroundStyle(Theme.faded)
                .accessibilityHidden(true)
            Text("영수증 또는 카드 내역 사진을 최대 5장 선택해 주세요")
                .mcFont(.heading)
                .foregroundStyle(Theme.text)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
            // 주요 버튼: 강조색 채움 48
            PhotosPicker(selection: $selectedPhotoItems, maxSelectionCount: 5, matching: .images) {
                Label("사진 선택", systemImage: "photo.on.rectangle.angled")
                    .mcFont(.heading)
                    .foregroundStyle(Theme.onAccent)
                    .padding(.horizontal, MCSpace.lg)
                    .frame(minHeight: 48)
                    .background(Theme.accent, in: RoundedRectangle(cornerRadius: MCRadius.md, style: .continuous))
            }
            Text(privacyCaption)
                .mcFont(.caption)
                .foregroundStyle(Theme.textSecondary)
                .multilineTextAlignment(.center)
        }
        .padding(MCSpace.xl)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private var resultList: some View {
        List {
            Section {
                ForEach($ocrItems) { $item in
                    HStack(spacing: MCSpace.sm) {
                        Button { item.isSelected.toggle() } label: {
                            Image(systemName: item.isSelected ? "checkmark.square.fill" : "square")
                                .font(.title3)
                                .foregroundStyle(item.isSelected ? Theme.accent : Theme.textSecondary)
                                .frame(width: MCSpace.minTap, height: MCSpace.minTap)
                                .contentShape(Rectangle())
                        }.buttonStyle(.plain)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(item.memo.isEmpty ? "인식된 거래" : item.memo)
                                .mcFont(.bodyStrong)
                                .foregroundStyle(Theme.text)
                                .lineLimit(1)
                            Text(item.date.koreanDateAndWeekdayString)
                                .monospacedDigit()
                                .mcFont(.caption)
                                .foregroundStyle(Theme.textSecondary)
                        }
                        Spacer(minLength: MCSpace.xs)
                        Text("\(item.type == .income ? "+" : "-")\(Int(item.amount).formatted())원")
                            .monospacedDigit()
                            .mcFont(.bodyStrong)
                            .foregroundStyle(item.type.color)
                            .lineLimit(1)
                        Button("수정") { editingItem = item }
                            .mcFont(.label)
                            .foregroundStyle(Theme.accent)
                    }
                    .listRowBackground(Theme.surface)
                    .listRowSeparatorTint(Theme.rule)
                }
            } header: {
                Text("인식된 내역")
                    .foregroundStyle(Theme.textSecondary)
            } footer: {
                Text(privacyCaption)
                    .foregroundStyle(Theme.textSecondary)
            }
        }
        .scrollContentBackground(.hidden)
        .background(Theme.background)
        .listStyle(.insetGrouped)
    }

    private var saveButton: some View {
        Button {
            let drafts = ocrItems.filter(\.isSelected).map { item in
                TransactionDraft(
                    date: item.date,
                    type: item.type,
                    amount: item.amount,
                    category: item.category,
                    memo: item.memo,
                    categoryKey: item.categoryKey,
                    paymentSourceID: item.paymentSourceID
                )
            }
            viewModel.addTransactions(drafts)
            dismiss()
        } label: {
            Text("\(selectedCount)개 내역 선택하여 추가하기")
                .monospacedDigit()
                .mcFont(.heading)
                .fontWeight(.bold)
                .foregroundStyle(Theme.onAccent)
                .frame(maxWidth: .infinity)
                .frame(minHeight: 48)
                .background(Theme.accent, in: RoundedRectangle(cornerRadius: MCRadius.md, style: .continuous))
                .opacity(selectedCount > 0 ? 1 : 0.4)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .padding(.horizontal, MCSpace.screen)
        .padding(.vertical, MCSpace.sm)
        .disabled(selectedCount == 0)
    }

    private var selectedCount: Int { ocrItems.filter(\.isSelected).count }
    /// 로그인했으면 서버 AI로 읽고, 아니면 기기 안에서만 읽습니다.
    private var privacyCaption: String {
        cloudAllowedOnDevice ? "사진은 내역 인식에만 쓰이고 저장되지 않아요" : "사진은 이 기기 안에서만 분석돼요"
    }
    /// 서버 AI를 쓸 수 있고 이 기기에서 거절하지 않았는지
    private var cloudAllowedOnDevice: Bool {
        CloudOCRService.isAvailable(auth: auth) && !sync.aiConsentDeclined
    }
    private var errorAlertBinding: Binding<Bool> { Binding(get: { errorMessage != nil && !isProcessing }, set: { if !$0 { errorMessage = nil } }) }

    /// 사진을 고른 뒤: AI 인식을 쓸 수 있으면 동의를 확인하고(없으면 동의 시트), 아니면 기기 안에서 읽습니다.
    private func startProcessing(_ items: [PhotosPickerItem]) async {
        guard cloudAllowedOnDevice else {
            await process(items: items, allowCloud: false)
            return
        }
        var granted = sync.aiConsentGranted == true
        if !granted {
            isProcessing = true
            progressText = "잠시만 기다려 주세요..."
            granted = await sync.refreshAIConsent()
            isProcessing = false
        }
        if granted {
            await process(items: items, allowCloud: true)
        } else {
            pendingConsentItems = items
            showingAIConsent = true
        }
    }

    /// 동의: 서버에 기록한 뒤 AI로 읽습니다. 기록에 실패하면 기기 안에서 읽습니다.
    private func agreeToAIConsent() {
        showingAIConsent = false
        let items = pendingConsentItems
        pendingConsentItems = []
        Task {
            var saved = true
            do {
                try await sync.setAIConsent(true)
                sync.setAIConsentDeclinedOnDevice(false)
            } catch {
                saved = false
            }
            await process(items: items, allowCloud: saved)
            if !saved {
                notice = Self.consentSaveFailedNotice
            }
        }
    }

    /// 거절: 이 기기에서는 다시 묻지 않고 기기 안에서만 읽습니다. (설정에서 다시 켤 수 있음)
    private func declineAIConsent() {
        showingAIConsent = false
        let items = pendingConsentItems
        pendingConsentItems = []
        sync.setAIConsentDeclinedOnDevice(true)
        Task { await process(items: items, allowCloud: false) }
    }

    private func process(items: [PhotosPickerItem], allowCloud: Bool) async {
        await MainActor.run {
            isProcessing = true
            errorMessage = nil
            notice = nil
            ocrItems = []
            imageData = []
            progressText = "선택한 사진을 분석하고 있습니다..."
        }
        // 새 내역 기본 결제수단 (docs/SYNC_CONTRACT.md §4)
        let defaultSourceID = viewModel.defaultPaymentSourceID
        // 로그인했으면 서버 AI(/api/ocr)로 먼저 읽고, 한 번이라도 실패하면 그 사진과 남은 사진은 기기 안에서 읽습니다.
        let cloud = CloudOCRService(auth: auth)
        var useCloud = allowCloud && CloudOCRService.isAvailable(auth: auth)
        var fellBack = false
        var fallbackMessage = Self.cloudFallbackNotice
        var parsed: [OCRItem] = []
        var loadedData: [Data] = []
        let total = items.count
        for (index, item) in items.enumerated() {
            guard let data = try? await item.loadTransferable(type: Data.self) else { continue }
            if useCloud {
                await MainActor.run { progressText = "AI가 사진을 읽는 중 (\(index + 1)/\(total))" }
                do {
                    let results = try await cloud.analyze(imageData: data, viewModel: viewModel)
                    parsed.append(contentsOf: results)
                    loadedData.append(data)
                    continue
                } catch {
                    useCloud = false
                    fellBack = true
                    fallbackMessage = Self.fallbackNotice(for: error)
                    if let cloudError = error as? CloudOCRError, cloudError.isConsentRequired {
                        // 서버에 동의가 없음(다른 기기에서 철회 등) → 동의 상태를 다시 읽어 다음에 묻도록 합니다.
                        await sync.refreshAIConsent()
                    }
                }
            }
            await MainActor.run { progressText = "사진 분석 중 (\(index + 1)/\(total))" }
            do {
                let lines = try await ocrService.recognize(data: data)
                let results = parser.parse(lines: lines, defaultDate: viewModel.selectedDate)
                parsed.append(contentsOf: results.map { OCRItem(result: $0, paymentSourceID: defaultSourceID) })
                loadedData.append(data)
            } catch {
                continue
            }
        }
        await MainActor.run {
            imageData = loadedData
            ocrItems = parsed
            isProcessing = false
            if fellBack { notice = fallbackMessage }
            if parsed.isEmpty { errorMessage = "날짜나 금액을 인식하지 못했습니다. 더 선명한 사진을 선택해 주세요." }
        }
    }

    private static let cloudFallbackNotice = "AI 인식에 실패해 기기 안에서 인식했어요"
    private static let consentRequiredNotice = "AI 인식 동의가 필요해요. 기기 안에서 인식했어요."
    private static let consentSaveFailedNotice = "AI 인식 동의를 저장하지 못해 기기 안에서 인식했어요."

    /// AI 인식이 실패해 기기 안에서 읽었을 때의 안내.
    /// 사용량 한도(HTTP 429)면 서버 문장(예: "오늘 쓸 수 있는 AI 인식 20장을 다 썼어요.") 뒤에 "기기 안에서 인식했어요."를 붙입니다.
    private static func fallbackNotice(for error: Error) -> String {
        if let cloudError = error as? CloudOCRError, cloudError.isConsentRequired {
            return consentRequiredNotice
        }
        // 연령 확인·보호자 동의 관련 403(age_check_required / child_inactive / guardian_ai_consent_required)
        if let cloudError = error as? CloudOCRError, let restricted = cloudError.ageRestrictedNotice {
            return restricted
        }
        guard let cloudError = error as? CloudOCRError,
              case let .server(status, message, _) = cloudError,
              status == 429,
              let sentence = message?.trimmingCharacters(in: .whitespacesAndNewlines),
              !sentence.isEmpty
        else { return cloudFallbackNotice }
        let endsWithPunctuation = sentence.hasSuffix(".") || sentence.hasSuffix("!") || sentence.hasSuffix("?")
        return (endsWithPunctuation ? sentence : sentence + ".") + " 기기 안에서 인식했어요."
    }

    /// 내역 편집 화면에서 고친 값을 OCR 목록에 반영합니다.
    private func applyEdit(_ updated: OcrTempItem, to item: OCRItem) {
        guard let index = ocrItems.firstIndex(where: { $0.id == item.id }) else { return }
        ocrItems[index] = OCRItem(
            id: item.id,
            date: updated.date,
            type: updated.type,
            amount: updated.amount,
            category: updated.category,
            memo: updated.memo,
            isSelected: item.isSelected,
            categoryKey: updated.categoryKey,
            paymentSourceID: updated.paymentSourceID
        )
        editingItem = nil
    }

    private func toLegacy(_ item: OCRItem) -> OcrTempItem {
        var legacy = OcrTempItem(
            id: item.id,
            date: item.date,
            type: item.type,
            amount: item.amount,
            category: item.category,
            memo: item.memo,
            categoryKey: item.categoryKey ?? item.category.rawValue,
            paymentSourceID: item.paymentSourceID
        )
        legacy.isChecked = item.isSelected
        return legacy
    }
}

// MARK: - AI 인식 동의 시트 (문구는 web/src/legal/consentText.ts와 같음, 버전 AppConfig.aiConsentVersion)

enum AIConsentText {
    static let title = "AI로 영수증을 읽을까요?"
    static let points: [String] = [
        "고른 사진과 분류 목록, 오늘 날짜를 Anthropic(미국)의 Claude AI로 보내 내역을 읽어요.",
        "Anthropic은 이 데이터를 AI 학습에 쓰지 않고, 안전 점검을 위해 최대 30일 보관한 뒤 지워요.",
        "MoneyCheck 서버는 사진을 저장하지 않아요. 사용량(시각·장수·비용)만 기록해요.",
        "동의하지 않아도 사진은 이 기기 안에서 읽을 수 있어요. 설정에서 언제든 바꿀 수 있어요."
    ]
    static let agree = "동의하고 AI로 읽기"
    static let decline = "기기 안에서만 읽기"
}

struct AIConsentSheet: View {
    let onAgree: () -> Void
    let onDecline: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: MCSpace.md) {
            Text(AIConsentText.title)
                .mcFont(.title)
                .foregroundStyle(Theme.text)
                .padding(.top, MCSpace.xs)
            ScrollView {
                VStack(alignment: .leading, spacing: MCSpace.sm) {
                    ForEach(AIConsentText.points, id: \.self) { point in
                        HStack(alignment: .firstTextBaseline, spacing: MCSpace.xs) {
                            Text("•")
                            Text(point)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        .mcFont(.subhead)
                        .foregroundStyle(Theme.text)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            VStack(spacing: MCSpace.xs) {
                Button {
                    onAgree()
                } label: {
                    Text(AIConsentText.agree)
                        .mcFont(.heading)
                        .fontWeight(.bold)
                        .foregroundStyle(Theme.onAccent)
                        .frame(maxWidth: .infinity)
                        .frame(minHeight: 48)
                        .background(Theme.accent, in: RoundedRectangle(cornerRadius: MCRadius.md, style: .continuous))
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                Button {
                    onDecline()
                } label: {
                    Text(AIConsentText.decline)
                        .mcFont(.subhead)
                        .fontWeight(.semibold)
                        .foregroundStyle(Theme.accent)
                        .frame(maxWidth: .infinity)
                        .frame(minHeight: MCSpace.minTap)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
        .padding(MCSpace.xl)
        .background(Theme.background.ignoresSafeArea())
        .presentationDetents([.medium, .large])
    }
}
