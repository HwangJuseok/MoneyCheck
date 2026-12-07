import SwiftUI
import SwiftData

/// 결제수단 관리 (추가 / 이름·색 변경 / 삭제 / 순서 변경)
/// 설정 화면에서는 NavigationLink로, 내역 입력 화면에서는 NavigationStack으로 감싼 시트로 엽니다.
struct PaymentSourceManagementView: View {
    @Environment(\.dismiss) private var dismiss
    var viewModel: BudgetViewModel
    /// 시트로 띄웠을 때 왼쪽 위 "닫기" 버튼 표시
    var showsCloseButton: Bool

    @State private var showingAdd = false
    @State private var editingSource: PaymentSource?
    @State private var sourcePendingDelete: PaymentSource?
    @State private var editMode: EditMode = .inactive

    /// 빠른 추가 버튼 이름 (docs/SYNC_CONTRACT.md §2 결제수단 기본값)
    static let quickAddNames: [String] = ["신용카드", "체크카드", "현금"]

    init(viewModel: BudgetViewModel, showsCloseButton: Bool = false) {
        self.viewModel = viewModel
        self.showsCloseButton = showsCloseButton
    }

    /// 아직 없는 빠른 추가 이름
    private var missingQuickAddNames: [String] {
        let existing = Set(viewModel.paymentSources.map { $0.name.trimmingCharacters(in: .whitespacesAndNewlines) })
        return Self.quickAddNames.filter { !existing.contains($0) }
    }

    var body: some View {
        List {
            if viewModel.paymentSources.isEmpty {
                emptyStateSection
            } else {
                sourceListSection
            }

            if !missingQuickAddNames.isEmpty {
                quickAddSection
            }
        }
        .environment(\.editMode, $editMode)
        .scrollContentBackground(.hidden)
        .background(Theme.backgroundColor.ignoresSafeArea())
        .listStyle(.insetGrouped)
        .navigationTitle("결제수단 관리")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(Theme.backgroundColor, for: .navigationBar)
        .toolbar { toolbarContent }
        .sheet(isPresented: $showingAdd) {
            PaymentSourceEditorView(viewModel: viewModel, source: nil)
        }
        .sheet(item: $editingSource) { source in
            PaymentSourceEditorView(viewModel: viewModel, source: source)
        }
        .alert("결제수단을 삭제할까요?", isPresented: deleteAlertBinding, presenting: sourcePendingDelete) { source in
            Button("삭제", role: .destructive) {
                viewModel.deletePaymentSource(source)
                sourcePendingDelete = nil
            }
            Button("취소", role: .cancel) {
                sourcePendingDelete = nil
            }
        } message: { _ in
            Text("이 결제수단을 삭제하면 해당 내역은 '미지정'으로 표시됩니다")
        }
        .onChange(of: viewModel.paymentSources.isEmpty) { _, isEmpty in
            if isEmpty {
                editMode = .inactive
            }
        }
    }

    @ToolbarContentBuilder
    private var toolbarContent: some ToolbarContent {
        if showsCloseButton {
            ToolbarItem(placement: .cancellationAction) {
                Button("닫기") { dismiss() }
            }
        }
        ToolbarItemGroup(placement: .navigationBarTrailing) {
            if !viewModel.paymentSources.isEmpty {
                Button(editMode.isEditing ? "완료" : "편집") {
                    withAnimation {
                        editMode = editMode.isEditing ? .inactive : .active
                    }
                }
            }
            Button {
                showingAdd = true
            } label: {
                Image(systemName: "plus")
            }
            .accessibilityLabel("결제수단 추가")
        }
    }

    private var deleteAlertBinding: Binding<Bool> {
        Binding(
            get: { sourcePendingDelete != nil },
            set: { isPresented in
                if !isPresented {
                    sourcePendingDelete = nil
                }
            }
        )
    }

    // MARK: - Sections

    private var sourceListSection: some View {
        Section {
            ForEach(viewModel.paymentSources) { source in
                sourceRow(source)
            }
            .onDelete { offsets in
                // 확인 후 삭제합니다. (한 번에 하나)
                let sources = viewModel.paymentSources
                if let index = offsets.first, index < sources.count {
                    sourcePendingDelete = sources[index]
                }
            }
            .onMove { source, destination in
                viewModel.movePaymentSources(fromOffsets: source, toOffset: destination)
            }
        } footer: {
            Text("누르면 이름과 색을 바꿀 수 있어요. '편집'에서 순서를 바꿀 수 있습니다.")
        }
    }

    private func sourceRow(_ source: PaymentSource) -> some View {
        Button {
            editingSource = source
        } label: {
            HStack(spacing: 14) {
                Circle()
                    .fill(source.color)
                    .frame(width: 14, height: 14)
                Text(source.name)
                    .foregroundColor(.primary)
                Spacer()
                Text("\(usageCount(of: source))건")
                    .font(.caption)
                    .foregroundColor(Theme.secondaryTextColor)
                Image(systemName: "chevron.right")
                    .font(.caption.weight(.semibold))
                    .foregroundColor(Theme.secondaryTextColor)
            }
            .padding(.vertical, 4)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .listRowBackground(Theme.cardBackgroundColor)
    }

    private func usageCount(of source: PaymentSource) -> Int {
        let id = source.id
        return viewModel.transactions.filter { $0.paymentSourceID == id }.count
    }

    private var emptyStateSection: some View {
        Section {
            VStack(spacing: 10) {
                Image(systemName: "creditcard")
                    .font(.system(size: 40))
                    .foregroundColor(Theme.secondaryTextColor)
                Text("등록된 결제수단이 없어요")
                    .font(.headline)
                    .foregroundColor(.primary)
                Text("아래 버튼으로 빠르게 추가하거나\n오른쪽 위 + 버튼으로 직접 추가해 보세요.")
                    .font(.caption)
                    .foregroundColor(Theme.secondaryTextColor)
                    .multilineTextAlignment(.center)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 24)
            .listRowBackground(Theme.backgroundColor)
        }
    }

    private var quickAddSection: some View {
        Section("빠른 추가") {
            ForEach(missingQuickAddNames, id: \.self) { name in
                Button {
                    withAnimation {
                        _ = viewModel.addPaymentSource(name: name, colorHex: nil)
                    }
                } label: {
                    HStack(spacing: 12) {
                        Image(systemName: "plus.circle.fill")
                            .foregroundColor(Theme.accentColor)
                        Text(name)
                            .foregroundColor(.primary)
                        Spacer()
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .listRowBackground(Theme.cardBackgroundColor)
            }
        }
    }
}

/// 결제수단 추가/수정 시트
struct PaymentSourceEditorView: View {
    @Environment(\.dismiss) private var dismiss
    var viewModel: BudgetViewModel
    /// nil이면 새로 추가
    var source: PaymentSource?

    @State private var name: String
    @State private var colorHex: String
    @State private var showingDeleteConfirm = false

    init(viewModel: BudgetViewModel, source: PaymentSource?) {
        self.viewModel = viewModel
        self.source = source
        _name = State(initialValue: source?.name ?? "")
        _colorHex = State(initialValue: source?.colorHex ?? ColorPalette.next(forCount: viewModel.paymentSources.count))
    }

    private var trimmedName: String {
        name.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    HStack(spacing: 12) {
                        Circle()
                            .fill(Color(hex: colorHex))
                            .frame(width: 16, height: 16)
                        TextField("결제수단 이름 (예: 신용카드)", text: $name)
                    }
                }
                Section("색상") {
                    PaletteColorPicker(selectedHex: $colorHex)
                }
                if source != nil {
                    Section {
                        Button(role: .destructive) {
                            showingDeleteConfirm = true
                        } label: {
                            Text("결제수단 삭제")
                                .frame(maxWidth: .infinity)
                        }
                    }
                }
            }
            .navigationTitle(source == nil ? "결제수단 추가" : "결제수단 수정")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("취소") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("저장") { save() }
                        .disabled(trimmedName.isEmpty)
                }
            }
            .alert("결제수단을 삭제할까요?", isPresented: $showingDeleteConfirm) {
                Button("삭제", role: .destructive) { deleteSource() }
                Button("취소", role: .cancel) {}
            } message: {
                Text("이 결제수단을 삭제하면 해당 내역은 '미지정'으로 표시됩니다")
            }
        }
    }

    private func save() {
        let finalName = trimmedName
        guard !finalName.isEmpty else { return }
        if let source {
            // 편집 중 동기화로 지워졌으면 쓰지 않습니다. (삭제된 모델에 쓰면 크래시)
            if !source.isDeleted, source.modelContext != nil {
                viewModel.updatePaymentSource(source, name: finalName, colorHex: colorHex)
            }
        } else {
            _ = viewModel.addPaymentSource(name: finalName, colorHex: colorHex)
        }
        dismiss()
    }

    private func deleteSource() {
        guard let source else { return }
        dismiss()
        guard !source.isDeleted, source.modelContext != nil else { return }
        viewModel.deletePaymentSource(source)
    }
}

/// 24색 팔레트 선택 그리드 (결제수단·카테고리 공용, 한 줄에 6색)
struct PaletteColorPicker: View {
    @Binding var selectedHex: String

    private let columns = Array(repeating: GridItem(.flexible(), spacing: 10), count: 6)

    var body: some View {
        LazyVGrid(columns: columns, spacing: 12) {
            ForEach(ColorPalette.hexes, id: \.self) { hex in
                swatch(hex)
            }
        }
        .padding(.vertical, 6)
    }

    private func swatch(_ hex: String) -> some View {
        let isSelected = selectedHex.uppercased() == hex.uppercased()
        return Button {
            selectedHex = hex
        } label: {
            ZStack {
                Circle()
                    .fill(Color(hex: hex))
                    .frame(width: 34, height: 34)
                    // 아주 어둡거나(#2D3436) 밝은(#81ECEC) 색도 어떤 테마에서든 보이도록 얇은 테두리
                    .overlay(Circle().strokeBorder(Color.primary.opacity(0.18), lineWidth: 1))
                if isSelected {
                    Image(systemName: "checkmark")
                        .font(.system(size: 13, weight: .bold))
                        .foregroundColor(.white)
                }
            }
            .frame(width: 40, height: 40)
            .overlay(
                Circle()
                    .stroke(isSelected ? Color.primary.opacity(0.5) : Color.clear, lineWidth: 2)
            )
        }
        .buttonStyle(.plain)
        .accessibilityLabel("색상 \(hex)")
        .accessibilityValue(isSelected ? "선택됨" : "")
    }
}
