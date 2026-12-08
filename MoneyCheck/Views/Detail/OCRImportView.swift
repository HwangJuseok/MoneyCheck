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
    private let ocrService = OCRService()
    private let parser = OCRParserService()

    public init(viewModel: BudgetViewModel) { self.viewModel = viewModel }

    public var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                thumbnailStrip
                if let notice, !isProcessing {
                    Text(notice)
                        .font(.caption)
                        .foregroundColor(.appSecondary)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.horizontal, 16)
                        .padding(.bottom, 4)
                }
                if isProcessing {
                    ProgressView(progressText)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else if ocrItems.isEmpty {
                    emptyState
                } else {
                    resultList
                }
                if !ocrItems.isEmpty { saveButton }
            }
            .navigationTitle("영수증 가져오기")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) { Button("닫기") { dismiss() } }
            }
            .onChange(of: selectedPhotoItems) { _, items in
                guard !items.isEmpty else { return }
                Task { await process(items: Array(items.prefix(5))) }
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
    }

    private var thumbnailStrip: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 10) {
                PhotosPicker(selection: $selectedPhotoItems, maxSelectionCount: 5, matching: .images) {
                    Image(systemName: "plus")
                        .font(.title3.weight(.semibold))
                        .frame(width: 64, height: 64)
                        .background(Color.appSurface)
                        .clipShape(RoundedRectangle(cornerRadius: 12))
                }
                ForEach(Array(imageData.enumerated()), id: \.offset) { _, data in
                    if let image = UIImage(data: data) {
                        Image(uiImage: image).resizable().scaledToFill().frame(width: 64, height: 64).clipShape(RoundedRectangle(cornerRadius: 12))
                    }
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
        }
    }

    private var emptyState: some View {
        VStack(spacing: 16) {
            Image(systemName: "doc.text.viewfinder").font(.system(size: 52)).foregroundColor(.appSecondary)
            Text("영수증 또는 카드 내역 사진을 최대 5장 선택해 주세요").font(.headline).multilineTextAlignment(.center)
            PhotosPicker(selection: $selectedPhotoItems, maxSelectionCount: 5, matching: .images) {
                Label("사진 선택", systemImage: "photo.on.rectangle.angled")
                    .foregroundColor(.primary).padding(.horizontal, 20).frame(height: 48)
                    .background(Color.appSurface).clipShape(Capsule())
            }
            Text(privacyCaption).font(.caption).foregroundColor(.appSecondary).multilineTextAlignment(.center)
        }
        .padding(24).frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private var resultList: some View {
        List {
            Section {
                ForEach($ocrItems) { $item in
                    HStack(spacing: 10) {
                        Button { item.isSelected.toggle() } label: {
                            Image(systemName: item.isSelected ? "checkmark.square.fill" : "square")
                                .foregroundColor(item.isSelected ? .blue : .appSecondary)
                        }.buttonStyle(.plain)
                        VStack(alignment: .leading, spacing: 3) {
                            Text(item.memo.isEmpty ? "인식된 거래" : item.memo).font(.subheadline.weight(.semibold)).lineLimit(1)
                            Text(item.date.koreanDateAndWeekdayString).font(.caption).foregroundColor(.appSecondary)
                        }
                        Spacer()
                        Text("\(item.type == .income ? "+" : "-")\(Int(item.amount).formatted())원")
                            .font(.subheadline.weight(.bold)).foregroundColor(item.type.color)
                        Button("수정") { editingItem = item }.font(.caption.weight(.semibold))
                    }
                    .padding(.vertical, 5)
                }
            } header: {
                Text("인식된 내역")
            } footer: {
                Text(privacyCaption)
            }
        }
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
                .font(.headline.weight(.bold)).foregroundColor(.primary)
                .frame(maxWidth: .infinity).frame(height: 52)
                .background(selectedCount > 0 ? Color.appSurface : Color.appSecondary)
                .clipShape(RoundedRectangle(cornerRadius: 14)).padding()
        }
        .disabled(selectedCount == 0)
    }

    private var selectedCount: Int { ocrItems.filter(\.isSelected).count }
    /// 로그인했으면 서버 AI로 읽고, 아니면 기기 안에서만 읽습니다.
    private var privacyCaption: String {
        CloudOCRService.isAvailable(auth: auth) ? "사진은 내역 인식에만 쓰이고 저장되지 않아요" : "사진은 이 기기 안에서만 분석돼요"
    }
    private var errorAlertBinding: Binding<Bool> { Binding(get: { errorMessage != nil && !isProcessing }, set: { if !$0 { errorMessage = nil } }) }

    private func process(items: [PhotosPickerItem]) async {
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
        var useCloud = CloudOCRService.isAvailable(auth: auth)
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

    /// AI 인식이 실패해 기기 안에서 읽었을 때의 안내.
    /// 사용량 한도(HTTP 429)면 서버 문장(예: "오늘 쓸 수 있는 AI 인식 20장을 다 썼어요.") 뒤에 "기기 안에서 인식했어요."를 붙입니다.
    private static func fallbackNotice(for error: Error) -> String {
        guard let cloudError = error as? CloudOCRError,
              case let .server(status, message) = cloudError,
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
