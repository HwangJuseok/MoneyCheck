import SwiftUI
import PhotosUI
import SwiftData
import UIKit

public struct TransactionFormView: View {
    @Environment(\.dismiss) private var dismiss
    var viewModel: BudgetViewModel
    var transactionToEdit: Transaction?
    private let ocrItem: OcrTempItem?
    /// OCR 편집 결과 콜백 (카테고리 키·분류(결제수단)는 OcrTempItem.categoryKey / paymentSourceID로 전달)
    private let onOCRSave: ((OcrTempItem) -> Void)?

    @State private var amount: Double = 0.0
    @State private var selectedType: TransactionType = .expense
    /// 카테고리 키: 기본 카테고리 rawValue 또는 "custom:<uuid 소문자>"
    @State private var selectedCategoryKey: String = CategoryType.food.rawValue
    /// 분류(결제수단) id (nil = 미지정)
    @State private var selectedPaymentSourceID: UUID? = nil
    @State private var memo: String = ""
    @State private var isRecurring: Bool = false
    @State private var photoData: Data? = nil

    @State private var isMultiDateEnabled: Bool = false
    @State private var singleDate: Date = Date()
    @State private var selectedDates: Set<DateComponents> = []

    @State private var isCalculatorPresented: Bool = false
    @State private var selectedPhotoItem: PhotosPickerItem? = nil
    @State private var showValidationError: Bool = false
    @State private var validationMessage: String = ""
    @State private var showingDeleteConfirm: Bool = false
    @State private var isShowingPaymentSourceManager: Bool = false

    private let categoryColumns = [
        GridItem(.flexible(), spacing: MCSpace.sm),
        GridItem(.flexible(), spacing: MCSpace.sm),
        GridItem(.flexible(), spacing: MCSpace.sm),
        GridItem(.flexible(), spacing: MCSpace.sm)
    ]

    public init(
        viewModel: BudgetViewModel,
        transactionToEdit: Transaction? = nil,
        ocrItem: OcrTempItem? = nil,
        onOCRSave: ((OcrTempItem) -> Void)? = nil
    ) {
        self.viewModel = viewModel
        self.transactionToEdit = transactionToEdit
        self.ocrItem = ocrItem
        self.onOCRSave = onOCRSave

        // 삭제된 내역을 참조한 채 다시 그려질 때 속성을 읽지 않도록 확인합니다.
        if let t = transactionToEdit, !t.isDeleted, t.modelContext != nil {
            _amount = State(initialValue: t.amount)
            _selectedType = State(initialValue: t.type)
            _selectedCategoryKey = State(initialValue: t.categoryKey)
            _selectedPaymentSourceID = State(initialValue: t.paymentSourceID)
            _memo = State(initialValue: t.memo)
            _isRecurring = State(initialValue: t.isRecurring)
            _photoData = State(initialValue: t.photoData)
            _singleDate = State(initialValue: t.date)
            _isMultiDateEnabled = State(initialValue: false)
            _selectedDates = State(initialValue: [])
        } else if let item = ocrItem {
            _amount = State(initialValue: item.amount)
            _selectedType = State(initialValue: item.type)
            _selectedCategoryKey = State(initialValue: item.categoryKey ?? item.category.rawValue)
            _selectedPaymentSourceID = State(initialValue: item.paymentSourceID)
            _memo = State(initialValue: item.memo)
            _isRecurring = State(initialValue: false)
            _photoData = State(initialValue: nil)
            _singleDate = State(initialValue: item.date)
            _isMultiDateEnabled = State(initialValue: false)
            _selectedDates = State(initialValue: [])
        } else {
            _amount = State(initialValue: 0.0)
            _selectedType = State(initialValue: .expense)
            _selectedCategoryKey = State(initialValue: CategoryType.food.rawValue)
            _selectedPaymentSourceID = State(initialValue: viewModel.defaultPaymentSourceID)
            _memo = State(initialValue: "")
            _isRecurring = State(initialValue: false)
            _photoData = State(initialValue: nil)
            _singleDate = State(initialValue: viewModel.selectedDate)
            _isMultiDateEnabled = State(initialValue: false)
            _selectedDates = State(initialValue: [])
        }
    }

    /// OCR 결과를 수정하는 모드 (여러 날짜/반복/사진은 저장되지 않으므로 숨깁니다)
    private var isOCRMode: Bool {
        ocrItem != nil
    }

    /// 이미 저장된 내역을 수정하는 모드
    private var isEditingSaved: Bool {
        transactionToEdit != nil && ocrItem == nil
    }

    /// 현재 종류에서 고를 수 있는 카테고리 (기본 카테고리 뒤에 사용자 카테고리)
    private var filteredCategories: [ResolvedCategory] {
        viewModel.availableCategories(for: selectedType)
    }

    /// 선택한 키가 기본 카테고리면 그것, 사용자 카테고리면 .etc (키는 categoryKey로 따로 저장합니다)
    private var selectedBuiltInCategory: CategoryType {
        CategoryType(rawValue: selectedCategoryKey) ?? .etc
    }

    /// 미지정 칩 선택 여부 (nil이거나 삭제된 분류 id)
    private var isUnassignedPaymentSourceSelected: Bool {
        viewModel.paymentSource(id: selectedPaymentSourceID) == nil
    }

    public var body: some View {
        NavigationStack {
            ZStack {
                Color.appBackground.ignoresSafeArea()

                ScrollView {
                    VStack(spacing: MCSpace.md) {
                        typeSelectorCard
                        amountCard
                        categoryGridCard
                        paymentSourceCard
                        datePickerCard
                        additionalInfoCard

                        if showValidationError {
                            Text(validationMessage)
                                .mcFont(.subhead)
                                .foregroundStyle(Theme.danger)
                                .padding(.horizontal, MCSpace.screen)
                                .transition(.opacity.combined(with: .move(edge: .bottom)))
                        }

                        // 저장된 내역 편집은 저장·삭제가 위쪽 툴바에 있습니다. 새 내역(과 OCR 항목)만 아래 버튼을 씁니다.
                        if !isEditingSaved {
                            saveButton
                        }
                    }
                    .padding(.vertical)
                }
            }
            .navigationTitle(ocrItem != nil || transactionToEdit != nil ? "내역 편집" : "내역 추가")
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(Color.appBackground, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    Button {
                        dismiss()
                    } label: {
                        HStack(spacing: MCSpace.xxs) {
                            Image(systemName: "chevron.left")
                            Text("취소")
                        }
                        .mcFont(.body)
                        .foregroundStyle(Theme.text)
                    }
                }

                if isEditingSaved {
                    ToolbarItem(placement: .topBarTrailing) {
                        Button(role: .destructive) {
                            showingDeleteConfirm = true
                        } label: {
                            Image(systemName: "trash")
                                .foregroundStyle(Theme.danger)
                        }
                        .accessibilityLabel("삭제")
                    }

                    ToolbarItem(placement: .confirmationAction) {
                        Button {
                            saveTransaction()
                        } label: {
                            Text("저장")
                                .fontWeight(.bold)
                        }
                        .disabled(amount <= 0)
                    }
                }
            }
            .sheet(isPresented: $isCalculatorPresented) {
                CalculatorPad(isPresented: $isCalculatorPresented, amount: $amount)
                    .presentationDetents([.fraction(0.55)])
                    .presentationDragIndicator(.visible)
            }
            .alert("이 내역을 삭제할까요?", isPresented: $showingDeleteConfirm) {
                Button("삭제", role: .destructive) {
                    deleteTransaction()
                }
                Button("취소", role: .cancel) {}
            } message: {
                Text("삭제한 내역은 되돌릴 수 없습니다.")
            }
            .sheet(isPresented: $isShowingPaymentSourceManager) {
                NavigationStack {
                    PaymentSourceManagementView(viewModel: viewModel, showsCloseButton: true)
                }
            }
            .onChange(of: selectedType) { _, newType in
                // 새 종류에서도 고를 수 있는 카테고리면 유지, 아니면 첫 번째 카테고리
                let keys = viewModel.availableCategories(for: newType).map { $0.key }
                if !keys.contains(selectedCategoryKey) {
                    selectedCategoryKey = keys.first ?? CategoryType.etc.rawValue
                }
            }
        }
    }

    /// 평평한 종이 카드 (paper-fresh + 1pt rule, 반경 12, 그림자 없음)
    private func cardStyle<Content: View>(@ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: MCSpace.sm) {
            content()
        }
        .padding(MCSpace.md)
        .frame(maxWidth: .infinity, alignment: .leading)
        .mcCard()
        .padding(.horizontal, MCSpace.screen)
    }

    /// 카드 안 1pt 구분선
    private var ruleLine: some View {
        Rectangle()
            .fill(Theme.rule)
            .frame(height: 1)
            .accessibilityHidden(true)
    }

    /// 카드 안 필드 라벨 (label, ink-soft)
    private func fieldLabel(_ title: String) -> some View {
        Text(title)
            .mcFont(.label)
            .foregroundStyle(Theme.textSecondary)
    }

    private var typeSelectorCard: some View {
        HStack(spacing: 0) {
            ForEach(TransactionType.allCases) { type in
                let isSelected = selectedType == type
                Button {
                    withMCAnimation(.state) {
                        selectedType = type
                    }
                } label: {
                    Text(type.rawValue)
                        .mcFont(.label)
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                        .frame(maxWidth: .infinity)
                        .frame(minHeight: 40)
                        .foregroundStyle(isSelected ? Theme.onAccent : Theme.textSecondary)
                        .background(
                            RoundedRectangle(cornerRadius: MCRadius.sm, style: .continuous)
                                .fill(isSelected ? type.color : Color.clear)
                        )
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(isSelected ? .isSelected : [])
            }
        }
        .padding(MCSpace.xxs)
        .background(Theme.control, in: RoundedRectangle(cornerRadius: MCRadius.md, style: .continuous))
        .padding(.horizontal, MCSpace.screen)
    }

    private var amountCard: some View {
        cardStyle {
            HStack(spacing: MCSpace.sm) {
                VStack(alignment: .leading, spacing: MCSpace.xxs) {
                    fieldLabel("금액")

                    Text("\(Int(amount).formatted())원")
                        .monospacedDigit()
                        .mcFont(.amountXL)
                        .foregroundStyle(selectedType.color)
                        .lineLimit(1)
                        .minimumScaleFactor(0.6)
                }

                Spacer(minLength: 0)

                Button {
                    isCalculatorPresented = true
                } label: {
                    // "calculator"는 SF Symbols에 없는 이름이라 빈 원으로 보였다. 계산기 기호(+/−)로 그린다.
                    Image(systemName: "plus.forwardslash.minus")
                        .font(.title3.weight(.semibold))
                        .foregroundStyle(Theme.onAccent)
                        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
                        .frame(width: MCSpace.minTap, height: MCSpace.minTap)
                        .background(selectedType.color, in: Circle())
                }
                // 웹 TransactionForm의 금액 버튼과 같은 문구
                .accessibilityLabel("금액 \(Int(amount).formatted())원, 계산기 열기")
            }
            .contentShape(Rectangle())
            .onTapGesture {
                isCalculatorPresented = true
            }
        }
    }

    private var categoryGridCard: some View {
        cardStyle {
            fieldLabel("카테고리 선택")
                .padding(.bottom, 2)

            LazyVGrid(columns: categoryColumns, spacing: MCSpace.md) {
                ForEach(filteredCategories) { category in
                    categoryButton(category)
                }
            }
        }
    }

    private func categoryButton(_ category: ResolvedCategory) -> some View {
        let isSelected = selectedCategoryKey == category.key

        return Button {
            withMCAnimation(.press) {
                selectedCategoryKey = category.key
            }
        } label: {
            VStack(spacing: MCSpace.xs) {
                ResolvedCategoryIcon(category: category, size: 50, isSelected: isSelected)
                    .scaleEffect(isSelected ? 1.05 : 1.0)

                Text(category.name)
                    .mcFont(.caption)
                    .foregroundStyle(isSelected ? Theme.text : Theme.textSecondary)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            .frame(maxWidth: .infinity)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isSelected ? .isSelected : [])
    }

    private var paymentSourceCard: some View {
        cardStyle {
            HStack {
                fieldLabel("분류")

                Spacer()

                Button {
                    isShowingPaymentSourceManager = true
                } label: {
                    Text("관리")
                        .mcFont(.label)
                        .foregroundStyle(Theme.accent)
                        .frame(minWidth: MCSpace.minTap, minHeight: MCSpace.minTap, alignment: .trailing)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
            // "관리" 눌림 영역(44)이 카드 위 여백을 밀어내지 않게
            .padding(.vertical, -(MCSpace.minTap - 20) / 2)

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: MCSpace.xs) {
                    ForEach(viewModel.displayOrderedPaymentSources) { source in
                        paymentSourceChip(
                            title: source.name,
                            dotColor: source.color,
                            activeColor: source.color,
                            isSelected: selectedPaymentSourceID == source.id
                        ) {
                            selectedPaymentSourceID = source.id
                        }
                    }

                    paymentSourceChip(
                        title: "미지정",
                        dotColor: nil,
                        activeColor: Theme.accent,
                        isSelected: isUnassignedPaymentSourceSelected
                    ) {
                        selectedPaymentSourceID = nil
                    }
                }
                .padding(.vertical, 2)
            }

            if viewModel.paymentSources.isEmpty {
                Text("'관리'에서 신용카드, 체크카드, 현금 같은 분류를 추가할 수 있어요.")
                    .mcFont(.caption)
                    .foregroundStyle(Theme.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private func paymentSourceChip(
        title: String,
        dotColor: Color?,
        activeColor: Color,
        isSelected: Bool,
        action: @escaping () -> Void
    ) -> some View {
        Button {
            withMCAnimation(.state) {
                action()
            }
        } label: {
            HStack(spacing: 6) {
                if let dotColor {
                    Circle()
                        .fill(isSelected ? Color.readableOn(activeColor) : dotColor)
                        .frame(width: 8, height: 8)
                }
                Text(title)
                    .mcFont(.label)
                    .lineLimit(1)
            }
            .padding(.horizontal, MCSpace.sm)
            .padding(.vertical, 6)
            .frame(minHeight: 34)
            .foregroundStyle(isSelected ? Color.readableOn(activeColor) : Theme.textSecondary)
            .background(
                Capsule()
                    .fill(isSelected ? activeColor : Theme.control)
            )
            .padding(.vertical, 5)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(title)
        .accessibilityValue(isSelected ? "선택됨" : "")
    }

    private var datePickerCard: some View {
        cardStyle {
            if transactionToEdit == nil && !isOCRMode {
                HStack {
                    Label {
                        Text("여러 날짜 한 번에 추가")
                            .mcFont(.body)
                            .foregroundStyle(Theme.text)
                    } icon: {
                        Image(systemName: "calendar.badge.plus")
                            .foregroundStyle(Theme.textSecondary)
                    }

                    Spacer()

                    Toggle("", isOn: $isMultiDateEnabled)
                        .labelsHidden()
                        .toggleStyle(SwitchToggleStyle(tint: Theme.accent))
                }

                ruleLine
            }

            if isMultiDateEnabled && transactionToEdit == nil && !isOCRMode {
                VStack(alignment: .leading, spacing: MCSpace.xs) {
                    fieldLabel("다중 날짜 선택")

                    MultiDatePicker("날짜 선택", selection: $selectedDates)
                        .environment(\.locale, Locale(identifier: "ko_KR"))
                        .tint(Theme.accent)

                    if !selectedDates.isEmpty {
                        Text("선택된 날짜 개수: \(selectedDates.count)일")
                            .monospacedDigit()
                            .mcFont(.label)
                            .foregroundStyle(Theme.accent)
                    }
                }
                .transition(.opacity.combined(with: .move(edge: .top)))
            } else {
                DatePicker(
                    "날짜 선택",
                    selection: $singleDate,
                    displayedComponents: .date
                )
                .environment(\.locale, Locale(identifier: "ko_KR"))
                .mcFont(.body)
                .foregroundStyle(Theme.text)
                .tint(Theme.accent)
            }
        }
        .mcAnimation(.state, value: isMultiDateEnabled)
    }

    private var additionalInfoCard: some View {
        cardStyle {
            fieldLabel("추가 정보")
                .padding(.bottom, 2)

            // 입력칸: 카드 안에서는 카드를 겹치지 않도록 paper 바탕 + 1pt rule (48)
            HStack(spacing: MCSpace.xs) {
                Image(systemName: "note.text")
                    .foregroundStyle(Theme.textSecondary)
                    .accessibilityHidden(true)
                TextField(
                    "메모를 입력하세요",
                    text: $memo,
                    prompt: Text("메모를 입력하세요").foregroundStyle(Theme.textSecondary)
                )
                .mcFont(.body)
                .foregroundStyle(Theme.text)
            }
            .padding(.horizontal, MCSpace.sm)
            .frame(minHeight: 48)
            .background(Theme.background, in: RoundedRectangle(cornerRadius: MCRadius.md, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: MCRadius.md, style: .continuous)
                    .strokeBorder(Theme.rule, lineWidth: 1)
            )

            if !isOCRMode {
                recurringAndPhotoSection
            }
        }
    }

    private var recurringAndPhotoSection: some View {
        VStack(alignment: .leading, spacing: MCSpace.sm) {
            ruleLine
                .padding(.vertical, MCSpace.xxs)

            Toggle(isOn: $isRecurring) {
                Label {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("매달 자동 반복 등록")
                            .mcFont(.body)
                            .foregroundStyle(Theme.text)
                        Text("매달 같은 일자에 이 내역을 자동으로 추가합니다.")
                            .mcFont(.caption)
                            .foregroundStyle(Theme.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                } icon: {
                    Image(systemName: "arrow.3.trianglepath")
                        .foregroundStyle(Theme.recurring)
                }
            }
            .toggleStyle(SwitchToggleStyle(tint: Theme.recurring))

            ruleLine
                .padding(.vertical, MCSpace.xxs)

            VStack(alignment: .leading, spacing: MCSpace.xs) {
                HStack {
                    Label {
                        Text("영수증 및 사진 첨부")
                            .mcFont(.body)
                            .foregroundStyle(Theme.text)
                    } icon: {
                        Image(systemName: "photo.on.rectangle")
                            .foregroundStyle(Theme.textSecondary)
                    }

                    Spacer()

                    PhotosPicker(selection: $selectedPhotoItem, matching: .images) {
                        Text(photoData == nil ? "사진 찾기" : "사진 변경")
                            .mcFont(.label)
                            .foregroundStyle(Theme.text)
                            .padding(.horizontal, MCSpace.sm)
                            .frame(minHeight: 34)
                            .background(Theme.control, in: Capsule())
                            .padding(.vertical, 5)
                            .contentShape(Rectangle())
                    }
                }

                if let photoData = photoData, let uiImage = UIImage(data: photoData) {
                    ZStack(alignment: .topTrailing) {
                        Image(uiImage: uiImage)
                            .resizable()
                            .scaledToFill()
                            .frame(width: 88, height: 88)
                            .clipShape(RoundedRectangle(cornerRadius: MCRadius.sm, style: .continuous))

                        Button {
                            self.photoData = nil
                            self.selectedPhotoItem = nil
                        } label: {
                            Image(systemName: "xmark.circle.fill")
                                .font(.title3)
                                .foregroundStyle(Theme.danger)
                                .background(Circle().fill(Theme.surface))
                                .frame(width: MCSpace.minTap, height: MCSpace.minTap)
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .offset(x: 16, y: -16)
                    }
                    .padding(.top, 4)
                }
            }
            .onChange(of: selectedPhotoItem) { _, newItem in
                Task {
                    if let data = try? await newItem?.loadTransferable(type: Data.self) {
                        await MainActor.run {
                            self.photoData = data
                        }
                    }
                }
            }
        }
    }

    private var saveButton: some View {
        Button {
            saveTransaction()
        } label: {
            Text(transactionToEdit == nil && ocrItem == nil ? "저장하기" : "수정 완료")
                .mcFont(.heading)
                .fontWeight(.bold)
                .foregroundStyle(Theme.onAccent)
                .frame(maxWidth: .infinity)
                .frame(minHeight: 48)
                // 주요 버튼: 강조색 채움 (웹 저장 버튼과 같음)
                .background(Theme.accent, in: RoundedRectangle(cornerRadius: MCRadius.md, style: .continuous))
                .opacity(amount > 0 ? 1 : 0.4)
        }
        .buttonStyle(.plain)
        .padding(.horizontal, MCSpace.screen)
        .padding(.top, MCSpace.xs)
        .disabled(amount <= 0)
    }

    private func deleteTransaction() {
        guard let target = transactionToEdit else { return }
        dismiss()
        // 편집 중 동기화로 이미 지워진 내역이면 다시 지우지 않습니다.
        guard !target.isDeleted, target.modelContext != nil else { return }
        viewModel.deleteTransaction(target)
    }

    private func saveTransaction() {
        guard amount > 0 else {
            showValidationError = true
            validationMessage = "금액은 0원보다 커야 합니다."
            return
        }

        if let ocrItem, let onOCRSave {
            // 사용자 카테고리는 category를 .etc로 두고 키는 categoryKey로 전달합니다.
            var updatedItem = OcrTempItem(
                id: ocrItem.id,
                date: singleDate,
                type: selectedType,
                amount: amount,
                category: selectedBuiltInCategory,
                memo: memo,
                categoryKey: selectedCategoryKey,
                paymentSourceID: selectedPaymentSourceID
            )
            updatedItem.isChecked = ocrItem.isChecked
            onOCRSave(updatedItem)
        } else if transactionToEdit == nil {
            if isMultiDateEnabled {
                guard !selectedDates.isEmpty else {
                    showValidationError = true
                    validationMessage = "추가할 날짜를 하나 이상 선택해 주세요."
                    return
                }

                let calendar = Calendar.current
                let dates = selectedDates.compactMap { calendar.date(from: $0) }.sorted()
                let drafts = dates.map { date in
                    TransactionDraft(
                        date: date,
                        type: selectedType,
                        amount: amount,
                        category: selectedBuiltInCategory,
                        memo: memo,
                        photoData: photoData,
                        isRecurring: isRecurring,
                        categoryKey: selectedCategoryKey,
                        paymentSourceID: selectedPaymentSourceID
                    )
                }
                viewModel.addTransactions(drafts)
            } else {
                viewModel.addTransaction(
                    date: singleDate,
                    type: selectedType,
                    amount: amount,
                    category: selectedBuiltInCategory,
                    memo: memo,
                    photoData: photoData,
                    isRecurring: isRecurring,
                    categoryKey: selectedCategoryKey,
                    paymentSourceID: selectedPaymentSourceID
                )
            }
        } else {
            guard let editItem = transactionToEdit else { return }
            // 편집 중 동기화로 지워진 내역이면 값을 쓰지 않고 닫습니다. (삭제된 모델에 쓰면 크래시)
            guard !editItem.isDeleted, editItem.modelContext != nil else {
                dismiss()
                return
            }
            editItem.amount = amount
            editItem.type = selectedType
            editItem.categoryKey = selectedCategoryKey
            editItem.paymentSourceID = selectedPaymentSourceID
            editItem.memo = memo
            editItem.date = singleDate
            editItem.isRecurring = isRecurring
            editItem.photoData = photoData

            if !isRecurring {
                editItem.isAppliedRecurring = false
            }

            viewModel.updateTransaction(editItem)
        }

        dismiss()
    }
}

