import SwiftUI
import SwiftData

/// 그룹 관리 (추가 / 이름·색·기본 월 예산·소속 분류 변경 / 삭제 / 순서 변경). docs/GROUPS_PLAN.md §3·§4
/// 설정 화면에서는 NavigationLink로, 메인 화면에서는 NavigationStack으로 감싼 시트로 엽니다.
struct PaymentGroupManagementView: View {
    @Environment(\.dismiss) private var dismiss
    var viewModel: BudgetViewModel
    /// 시트로 띄웠을 때 왼쪽 위 "닫기" 버튼 표시
    var showsCloseButton: Bool

    @State private var showingAdd = false
    @State private var editingGroup: PaymentGroup?
    @State private var groupPendingDelete: PaymentGroup?
    @State private var editMode: EditMode = .inactive

    init(viewModel: BudgetViewModel, showsCloseButton: Bool = false) {
        self.viewModel = viewModel
        self.showsCloseButton = showsCloseButton
    }

    var body: some View {
        List {
            if viewModel.paymentGroups.isEmpty {
                emptyStateSection
            } else {
                groupListSection
            }
            addButtonSection
        }
        .environment(\.editMode, $editMode)
        .scrollContentBackground(.hidden)
        .background(Theme.background.ignoresSafeArea())
        .listStyle(.insetGrouped)
        .tint(Theme.accent)
        // 설정 목록과 같은 치수·묶음 제목 (행 56 이상)
        .settingsListMetrics()
        .settingsListHeaders()
        .navigationTitle("그룹 관리")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(Theme.background, for: .navigationBar)
        .toolbar { toolbarContent }
        .sheet(isPresented: $showingAdd) {
            PaymentGroupEditorView(viewModel: viewModel, group: nil)
        }
        .sheet(item: $editingGroup) { group in
            PaymentGroupEditorView(viewModel: viewModel, group: group)
        }
        .alert("그룹을 삭제할까요?", isPresented: deleteAlertBinding, presenting: groupPendingDelete) { group in
            Button("삭제", role: .destructive) {
                groupPendingDelete = nil
                guard !group.isDeleted, group.modelContext != nil else { return }
                viewModel.deletePaymentGroup(group)
            }
            Button("취소", role: .cancel) {
                groupPendingDelete = nil
            }
        } message: { _ in
            Text("그룹을 삭제해도 분류와 내역은 남아요")
        }
        .onChange(of: viewModel.paymentGroups.isEmpty) { _, isEmpty in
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
            if !viewModel.paymentGroups.isEmpty {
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
            .accessibilityLabel("그룹 추가")
        }
    }

    private var deleteAlertBinding: Binding<Bool> {
        Binding(
            get: { groupPendingDelete != nil },
            set: { isPresented in
                if !isPresented {
                    groupPendingDelete = nil
                }
            }
        )
    }

    // MARK: - Sections

    private var groupListSection: some View {
        Section {
            ForEach(viewModel.paymentGroups) { group in
                groupRow(group)
            }
            .onDelete { offsets in
                // 확인 후 삭제합니다. (한 번에 하나)
                let groups = viewModel.paymentGroups
                if let index = offsets.first, index < groups.count {
                    groupPendingDelete = groups[index]
                }
            }
            .onMove { source, destination in
                viewModel.movePaymentGroups(fromOffsets: source, toOffset: destination)
            }
        } footer: {
            Text("누르면 이름, 색, 예산, 소속 분류를 바꿀 수 있어요. '편집'에서 순서를 바꿀 수 있습니다.")
        }
    }

    private func groupRow(_ group: PaymentGroup) -> some View {
        Button {
            editingGroup = group
        } label: {
            HStack(spacing: MCSpace.sm) {
                Circle()
                    .fill(group.color)
                    .frame(width: 14, height: 14)
                VStack(alignment: .leading, spacing: 2) {
                    Text(group.name)
                        .mcFont(.body)
                        .foregroundStyle(Theme.text)
                    Text("분류 \(viewModel.paymentSources(inGroup: group.id).count)개 · \(budgetText(for: group))")
                        .monospacedDigit()
                        .mcFont(.caption)
                        .foregroundStyle(Theme.textSecondary)
                }
                Spacer()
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

    /// 보고 있는 달의 그룹 예산 (달별 지정 ?? 기본, 0 = 미설정)
    private func budgetText(for group: PaymentGroup) -> String {
        let date = viewModel.currentDate
        let value = viewModel.groupMonthBudget(groupID: group.id, yearMonth: date.yearMonthString)
        guard value > 0 else { return "\(date.month)월 예산 없음" }
        return "\(date.month)월 예산 \(Int(value).formatted())원"
    }

    private var emptyStateSection: some View {
        Section {
            // 빈 상태: 장식 아이콘(읽어 주지 않음) + 기존 문구, 최소 높이 96
            VStack(spacing: MCSpace.xs) {
                Image(systemName: "square.stack.3d.up")
                    .font(.title2)
                    .foregroundStyle(Theme.faded)
                    .accessibilityHidden(true)
                Text("만든 그룹이 없어요")
                    .mcFont(.heading)
                    .foregroundStyle(Theme.text)
                Text("분류를 그룹으로 묶으면 메인 화면에서\n그룹별 달력과 예산을 볼 수 있어요.")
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

    private var addButtonSection: some View {
        Section {
            Button {
                showingAdd = true
            } label: {
                Label("그룹 추가", systemImage: "plus")
                    .mcFont(.bodyStrong)
                    .frame(maxWidth: .infinity)
                    .foregroundStyle(Theme.accent)
            }
            .listRowBackground(Theme.surface)
        }
    }
}

/// 그룹 추가/수정 시트: 이름, 색, 기본 월 예산, 소속 분류(체크), 새 분류 추가, 삭제
struct PaymentGroupEditorView: View {
    @Environment(\.dismiss) private var dismiss
    var viewModel: BudgetViewModel
    /// nil이면 새로 추가
    var group: PaymentGroup?
    /// 수정 중인 그룹 id (그룹이 동기화로 지워진 뒤 다시 그려질 때 모델 속성을 읽지 않도록 init에서 보관)
    private let editingGroupID: UUID?

    @State private var name: String
    @State private var colorHex: String
    /// 기본 월 예산 (쉼표 표시 문자열, 빈칸 = 0 = 미설정)
    @State private var budgetText: String
    /// 이 그룹에 넣을 분류 id (저장할 때 반영)
    @State private var memberIDs: Set<UUID>
    @State private var newSourceName = ""
    /// 저장할 때 이 그룹에 새로 만들 분류 이름 (취소하면 버림)
    @State private var pendingSourceNames: [String] = []
    @State private var showingDeleteConfirm = false

    init(viewModel: BudgetViewModel, group: PaymentGroup?) {
        self.viewModel = viewModel
        self.group = group
        // 동기화로 지워진 그룹을 참조한 채 다시 그려질 때 속성을 읽지 않도록 확인합니다.
        let liveGroup: PaymentGroup?
        if let group, !group.isDeleted, group.modelContext != nil {
            liveGroup = group
        } else {
            liveGroup = nil
        }
        self.editingGroupID = liveGroup?.id
        _name = State(initialValue: liveGroup?.name ?? "")
        _colorHex = State(initialValue: liveGroup?.colorHex ?? ColorPalette.next(forCount: viewModel.paymentGroups.count))
        let budget = liveGroup?.defaultBudget ?? 0
        _budgetText = State(initialValue: budget > 0 ? Int(budget).formatted() : "")
        if let liveGroup {
            _memberIDs = State(initialValue: Set(viewModel.paymentSources(inGroup: liveGroup.id).map { $0.id }))
        } else {
            _memberIDs = State(initialValue: [])
        }
    }

    private var trimmedName: String {
        name.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private var trimmedNewSourceName: String {
        newSourceName.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private var budgetValue: Double {
        Double(budgetText.filter(\.isNumber)) ?? 0
    }

    var body: some View {
        NavigationStack {
            Form {
                Group {
                    nameSection
                    Section("색상") {
                        PaletteColorPicker(selectedHex: $colorHex)
                    }
                    budgetSection
                    memberSection
                    if group != nil {
                        deleteSection
                    }
                }
                // 편집 시트 행 바탕도 종이 카드색 (설정 목록과 같음)
                .listRowBackground(Theme.surface)
            }
            .settingsFormStyle()
            .navigationTitle(group == nil ? "그룹 추가" : "그룹 수정")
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
            .alert("그룹을 삭제할까요?", isPresented: $showingDeleteConfirm) {
                Button("삭제", role: .destructive) { deleteGroup() }
                Button("취소", role: .cancel) {}
            } message: {
                Text("그룹을 삭제해도 분류와 내역은 남아요")
            }
        }
    }

    // MARK: - Sections

    private var nameSection: some View {
        Section {
            HStack(spacing: 12) {
                Circle()
                    .fill(Color(hex: colorHex))
                    .frame(width: 16, height: 16)
                TextField("그룹 이름 (예: 데이트)", text: $name)
            }
        }
    }

    private var budgetSection: some View {
        Section {
            HStack {
                Text("기본 월 예산")
                Spacer()
                TextField("미설정", text: $budgetText)
                    .keyboardType(.numberPad)
                    .multilineTextAlignment(.trailing)
                    .onChange(of: budgetText) { _, newValue in
                        let digits = newValue.filter(\.isNumber)
                        let formatted = Int(digits).map { $0.formatted() } ?? ""
                        if formatted != newValue {
                            budgetText = formatted
                        }
                    }
                Text("원")
                    .foregroundStyle(Theme.textSecondary)
            }
        } footer: {
            Text("비워 두면 예산을 쓰지 않아요. 달마다 다른 예산은 설정의 재정 목표에서 정할 수 있어요.")
        }
    }

    private var memberSection: some View {
        Section {
            ForEach(viewModel.displayOrderedPaymentSources) { source in
                memberRow(source)
            }
            ForEach(Array(pendingSourceNames.enumerated()), id: \.offset) { index, pendingName in
                pendingSourceRow(index: index, name: pendingName)
            }
            newSourceRow
        } header: {
            Text("소속 분류")
        } footer: {
            Text("다른 그룹의 분류를 고르면 이 그룹으로 옮겨져요. 분류는 그룹 하나에만 들어갈 수 있어요.")
        }
    }

    private func memberRow(_ source: PaymentSource) -> some View {
        let isMember = memberIDs.contains(source.id)
        return Button {
            if isMember {
                memberIDs.remove(source.id)
            } else {
                memberIDs.insert(source.id)
            }
        } label: {
            HStack(spacing: 12) {
                Circle()
                    .fill(source.color)
                    .frame(width: 12, height: 12)
                Text(source.name)
                    .mcFont(.body)
                    .foregroundStyle(Theme.text)
                Spacer()
                if let otherName = otherGroupName(of: source), !isMember {
                    Text(otherName)
                        .mcFont(.caption)
                        .foregroundStyle(Theme.textSecondary)
                }
                Image(systemName: isMember ? "checkmark.circle.fill" : "circle")
                    .foregroundStyle(isMember ? Theme.accent : Theme.textSecondary)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityValue(isMember ? "선택됨" : "")
    }

    /// 분류가 지금 다른(살아 있는) 그룹에 속해 있으면 그 그룹 이름
    private func otherGroupName(of source: PaymentSource) -> String? {
        guard let groupID = viewModel.liveGroupID(for: source), groupID != editingGroupID else { return nil }
        return viewModel.paymentGroup(id: groupID)?.name
    }

    /// 저장하면 만들어질 새 분류. 누르면 목록에서 뺍니다.
    private func pendingSourceRow(index: Int, name pendingName: String) -> some View {
        Button {
            if index < pendingSourceNames.count {
                pendingSourceNames.remove(at: index)
            }
        } label: {
            HStack(spacing: 12) {
                Image(systemName: "plus.circle")
                    .foregroundStyle(Theme.accent)
                VStack(alignment: .leading, spacing: 2) {
                    Text(pendingName)
                        .mcFont(.body)
                        .foregroundStyle(Theme.text)
                    Text("새 분류 · 저장하면 만들어져요")
                        .mcFont(.caption)
                        .foregroundStyle(Theme.textSecondary)
                }
                Spacer()
                Image(systemName: "checkmark.circle.fill")
                    .foregroundStyle(Theme.accent)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("\(pendingName), 새 분류")
        .accessibilityHint("누르면 빼요")
    }

    private var newSourceRow: some View {
        HStack(spacing: 10) {
            TextField("새 분류 이름", text: $newSourceName)
            // 행 전체가 아니라 버튼만 눌리도록 (Form 행 안에 TextField와 함께 있음)
            Button("추가") { addSource() }
                .buttonStyle(.borderless)
                .disabled(trimmedNewSourceName.isEmpty)
        }
    }

    private var deleteSection: some View {
        Section {
            Button(role: .destructive) {
                showingDeleteConfirm = true
            } label: {
                Text("그룹 삭제")
                    .foregroundStyle(Theme.danger)
                    .frame(maxWidth: .infinity)
            }
        }
    }

    // MARK: - Actions

    /// 새 분류 이름을 목록에 넣어 둡니다. 실제로는 그룹을 저장할 때 이 그룹 소속으로 만듭니다(취소하면 버림).
    private func addSource() {
        let finalName = trimmedNewSourceName
        guard !finalName.isEmpty else { return }
        pendingSourceNames.append(finalName)
        newSourceName = ""
    }

    private func save() {
        let finalName = trimmedName
        guard !finalName.isEmpty else { return }
        let target: PaymentGroup
        if let group {
            // 편집 중 동기화로 지워졌으면 쓰지 않습니다. (삭제된 모델에 쓰면 크래시)
            guard !group.isDeleted, group.modelContext != nil else {
                dismiss()
                return
            }
            viewModel.updatePaymentGroup(group, name: finalName, colorHex: colorHex, defaultBudget: budgetValue)
            target = group
        } else {
            target = viewModel.addPaymentGroup(name: finalName, colorHex: colorHex, defaultBudget: budgetValue)
        }
        let targetID = target.id
        applyMembers(to: targetID)
        for pendingName in pendingSourceNames {
            _ = viewModel.addPaymentSource(name: pendingName, colorHex: nil, groupID: targetID)
        }
        dismiss()
    }

    /// 체크한 분류는 이 그룹으로, 체크를 푼 기존 소속 분류는 "그룹 없음"으로 옮깁니다.
    private func applyMembers(to groupID: UUID) {
        let sources = viewModel.paymentSources
        for source in sources where !source.isDeleted && source.modelContext != nil {
            let current = viewModel.liveGroupID(for: source)
            if memberIDs.contains(source.id) {
                if current != groupID {
                    viewModel.setGroup(groupID, for: source)
                }
            } else if current == groupID {
                viewModel.setGroup(nil, for: source)
            }
        }
    }

    private func deleteGroup() {
        guard let group else { return }
        dismiss()
        guard !group.isDeleted, group.modelContext != nil else { return }
        viewModel.deletePaymentGroup(group)
    }
}
