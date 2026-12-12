import SwiftUI
import SwiftData

/// 분류(결제수단) 관리 (추가 / 이름·색·그룹 변경 / 삭제 / 그룹 안 순서 변경)
/// 그룹이 있으면 그룹별 섹션(+ "그룹 없음")으로 보여 줍니다. (docs/GROUPS_PLAN.md §4)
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
            } else if viewModel.paymentGroups.isEmpty {
                sourceSection(groupID: nil, title: nil, color: nil, showsFooter: true)
            } else {
                groupedSections
            }

            if !missingQuickAddNames.isEmpty {
                quickAddSection
            }
        }
        .environment(\.editMode, $editMode)
        .scrollContentBackground(.hidden)
        .background(Theme.background.ignoresSafeArea())
        .listStyle(.insetGrouped)
        .tint(Theme.accent)
        // 설정 목록과 같은 치수·묶음 제목 (행 56 이상)
        .settingsListMetrics()
        .settingsListHeaders()
        .navigationTitle("분류 관리")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(Theme.background, for: .navigationBar)
        .toolbar { toolbarContent }
        .sheet(isPresented: $showingAdd) {
            PaymentSourceEditorView(viewModel: viewModel, source: nil)
        }
        .sheet(item: $editingSource) { source in
            PaymentSourceEditorView(viewModel: viewModel, source: source)
        }
        .alert("분류를 삭제할까요?", isPresented: deleteAlertBinding, presenting: sourcePendingDelete) { source in
            Button("삭제", role: .destructive) {
                sourcePendingDelete = nil
                guard !source.isDeleted, source.modelContext != nil else { return }
                viewModel.deletePaymentSource(source)
            }
            Button("취소", role: .cancel) {
                sourcePendingDelete = nil
            }
        } message: { _ in
            Text("이 분류를 삭제하면 해당 내역은 '미지정'으로 표시됩니다")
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
                    withMCAnimation(.state) {
                        editMode = editMode.isEditing ? .inactive : .active
                    }
                }
            }
            Button {
                showingAdd = true
            } label: {
                Image(systemName: "plus")
            }
            .accessibilityLabel("분류 추가")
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

    /// 그룹마다 한 섹션(분류가 없어도 표시) + 그룹 없는 분류가 있으면 "그룹 없음" 섹션.
    /// 안내 footer는 맨 마지막 섹션에만 붙입니다.
    @ViewBuilder
    private var groupedSections: some View {
        let hasUngrouped = !viewModel.paymentSources(inGroup: nil).isEmpty
        let lastGroupID = viewModel.paymentGroups.last?.id
        ForEach(viewModel.paymentGroups) { group in
            sourceSection(
                groupID: group.id,
                title: group.name,
                color: group.color,
                showsFooter: !hasUngrouped && group.id == lastGroupID
            )
        }
        if hasUngrouped {
            sourceSection(groupID: nil, title: "그룹 없음", color: nil, showsFooter: true)
        }
    }

    /// 한 그룹(nil = 그룹 없음)의 분류 섹션. 순서 변경은 섹션 안에서만 합니다.
    private func sourceSection(groupID: UUID?, title: String?, color: Color?, showsFooter: Bool) -> some View {
        let sources = viewModel.paymentSources(inGroup: groupID)
        return Section {
            if sources.isEmpty {
                Text("이 그룹에 분류가 없어요")
                    .mcFont(.subhead)
                    .foregroundStyle(Theme.textSecondary)
                    .listRowBackground(Theme.surface)
            } else {
                ForEach(sources) { source in
                    sourceRow(source)
                }
                .onDelete { offsets in
                    // 확인 후 삭제합니다. (한 번에 하나)
                    if let index = offsets.first, index < sources.count {
                        sourcePendingDelete = sources[index]
                    }
                }
                .onMove { source, destination in
                    viewModel.movePaymentSources(inGroup: groupID, fromOffsets: source, toOffset: destination)
                }
            }
        } header: {
            if let title {
                sectionHeader(title: title, color: color)
            }
        } footer: {
            if showsFooter {
                Text("누르면 이름, 색, 그룹을 바꿀 수 있어요. '편집'에서 그룹 안 순서를 바꿀 수 있습니다.")
            }
        }
    }

    private func sectionHeader(title: String, color: Color?) -> some View {
        HStack(spacing: 6) {
            if let color {
                Circle()
                    .fill(color)
                    .frame(width: 8, height: 8)
            }
            Text(title)
        }
    }

    private func sourceRow(_ source: PaymentSource) -> some View {
        Button {
            editingSource = source
        } label: {
            HStack(spacing: MCSpace.sm) {
                Circle()
                    .fill(source.color)
                    .frame(width: 14, height: 14)
                Text(source.name)
                    .mcFont(.body)
                    .foregroundStyle(Theme.text)
                Spacer()
                Text("\(usageCount(of: source))건")
                    .monospacedDigit()
                    .mcFont(.caption)
                    .foregroundStyle(Theme.textSecondary)
                Image(systemName: "chevron.right")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(Theme.textSecondary)
            }
            .padding(.vertical, 4)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .listRowBackground(Theme.surface)
    }

    private func usageCount(of source: PaymentSource) -> Int {
        let id = source.id
        return viewModel.transactions.filter { $0.paymentSourceID == id }.count
    }

    private var emptyStateSection: some View {
        Section {
            // 빈 상태: 장식 아이콘(읽어 주지 않음) + 기존 문구, 최소 높이 96
            VStack(spacing: MCSpace.xs) {
                Image(systemName: "tag")
                    .font(.title2)
                    .foregroundStyle(Theme.faded)
                    .accessibilityHidden(true)
                Text("등록된 분류가 없어요")
                    .mcFont(.heading)
                    .foregroundStyle(Theme.text)
                Text("아래 버튼으로 빠르게 추가하거나\n오른쪽 위 + 버튼으로 직접 추가해 보세요.")
                    .mcFont(.subhead)
                    .foregroundStyle(Theme.textSecondary)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, minHeight: 96)
            .padding(.vertical, MCSpace.md)
            .listRowBackground(Theme.background)
        }
    }

    private var quickAddSection: some View {
        Section("빠른 추가") {
            ForEach(missingQuickAddNames, id: \.self) { name in
                Button {
                    withMCAnimation(.state) {
                        _ = viewModel.addPaymentSource(name: name, colorHex: nil)
                    }
                } label: {
                    HStack(spacing: MCSpace.sm) {
                        Image(systemName: "plus.circle.fill")
                            .foregroundStyle(Theme.accent)
                        Text(name)
                            .mcFont(.body)
                            .foregroundStyle(Theme.text)
                        Spacer()
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .listRowBackground(Theme.surface)
            }
        }
    }
}

/// 분류 추가/수정 시트 (이름, 색, 그룹)
struct PaymentSourceEditorView: View {
    @Environment(\.dismiss) private var dismiss
    var viewModel: BudgetViewModel
    /// nil이면 새로 추가
    var source: PaymentSource?

    @State private var name: String
    @State private var colorHex: String
    /// 소속 그룹 id (nil = 그룹 없음)
    @State private var groupID: UUID?
    @State private var showingDeleteConfirm = false
    @State private var showingNewGroup = false
    @State private var newGroupName = ""

    init(viewModel: BudgetViewModel, source: PaymentSource?, initialGroupID: UUID? = nil) {
        self.viewModel = viewModel
        self.source = source
        _name = State(initialValue: source?.name ?? "")
        _colorHex = State(initialValue: source?.colorHex ?? ColorPalette.next(forCount: viewModel.paymentSources.count))
        if let source, !source.isDeleted, source.modelContext != nil {
            _groupID = State(initialValue: viewModel.liveGroupID(for: source))
        } else {
            _groupID = State(initialValue: initialGroupID)
        }
    }

    private var trimmedName: String {
        name.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    var body: some View {
        NavigationStack {
            Form {
                Group {
                    Section {
                        HStack(spacing: 12) {
                            Circle()
                                .fill(Color(hex: colorHex))
                                .frame(width: 16, height: 16)
                            TextField("분류 이름 (예: 공용 카드)", text: $name)
                        }
                    }
                    groupSection
                    Section("색상") {
                        PaletteColorPicker(selectedHex: $colorHex)
                    }
                    if source != nil {
                        Section {
                            Button(role: .destructive) {
                                showingDeleteConfirm = true
                            } label: {
                                Text("분류 삭제")
                                    .foregroundStyle(Theme.danger)
                                    .frame(maxWidth: .infinity)
                            }
                        }
                    }
                }
                // 편집 시트 행 바탕도 종이 카드색 (설정 목록과 같음)
                .listRowBackground(Theme.surface)
            }
            .settingsFormStyle()
            .navigationTitle(source == nil ? "분류 추가" : "분류 수정")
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
            .alert("분류를 삭제할까요?", isPresented: $showingDeleteConfirm) {
                Button("삭제", role: .destructive) { deleteSource() }
                Button("취소", role: .cancel) {}
            } message: {
                Text("이 분류를 삭제하면 해당 내역은 '미지정'으로 표시됩니다")
            }
            .alert("새 그룹 만들기", isPresented: $showingNewGroup) {
                TextField("그룹 이름", text: $newGroupName)
                Button("만들기") { createGroup() }
                Button("취소", role: .cancel) {
                    newGroupName = ""
                }
            } message: {
                Text("만든 그룹에 이 분류를 넣어요")
            }
        }
    }

    private var groupSection: some View {
        Section {
            Picker("그룹", selection: $groupID) {
                Text("그룹 없음").tag(UUID?.none)
                ForEach(viewModel.paymentGroups) { group in
                    Text(group.name).tag(Optional(group.id))
                }
            }
            Button {
                newGroupName = ""
                showingNewGroup = true
            } label: {
                Label("새 그룹 만들기", systemImage: "plus")
            }
        }
    }

    private func createGroup() {
        let finalName = newGroupName.trimmingCharacters(in: .whitespacesAndNewlines)
        newGroupName = ""
        guard !finalName.isEmpty else { return }
        let group = viewModel.addPaymentGroup(name: finalName)
        groupID = group.id
    }

    private func save() {
        let finalName = trimmedName
        guard !finalName.isEmpty else { return }
        // 고른 그룹이 그사이 지워졌으면 "그룹 없음"
        let targetGroupID = viewModel.paymentGroup(id: groupID)?.id
        if let source {
            // 편집 중 동기화로 지워졌으면 쓰지 않습니다. (삭제된 모델에 쓰면 크래시)
            if !source.isDeleted, source.modelContext != nil {
                viewModel.updatePaymentSource(source, name: finalName, colorHex: colorHex)
                if viewModel.liveGroupID(for: source) != targetGroupID {
                    viewModel.setGroup(targetGroupID, for: source)
                }
            }
        } else {
            _ = viewModel.addPaymentSource(name: finalName, colorHex: colorHex, groupID: targetGroupID)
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

/// 24색 팔레트 선택 그리드 (분류·그룹·카테고리 공용, 한 줄에 6색)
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
        let swatchColor = Color(hex: hex)
        return Button {
            selectedHex = hex
        } label: {
            ZStack {
                Circle()
                    .fill(swatchColor)
                    .frame(width: 34, height: 34)
                    // 아주 어둡거나(#2D3436) 밝은(#81ECEC) 색도 어떤 테마에서든 보이도록 얇은 테두리
                    .overlay(Circle().strokeBorder(Theme.text.opacity(0.18), lineWidth: 1))
                if isSelected {
                    Image(systemName: "checkmark")
                        .font(.footnote.weight(.bold))
                        // 원 크기가 고정이라 체크 표시가 원 밖으로 커지지 않게 막는다.
                        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
                        .foregroundStyle(Color.readableOn(swatchColor))
                }
            }
            .frame(width: 40, height: 40)
            .overlay(
                Circle()
                    .stroke(isSelected ? Theme.text.opacity(0.5) : Color.clear, lineWidth: 2)
            )
        }
        .buttonStyle(.plain)
        .accessibilityLabel("색상 \(hex)")
        .accessibilityValue(isSelected ? "선택됨" : "")
    }
}
