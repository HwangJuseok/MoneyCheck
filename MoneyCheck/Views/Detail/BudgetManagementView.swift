import SwiftUI
import SwiftData

/// 예산 관리 (docs/GROUPS_PLAN.md §4, 웹 SettingsBudgetPage와 같은 규칙·문구).
/// - 예산 기간 기준(가계부 공유, 고르면 바로 저장) + 보고 있는 달의 월급날("설정 저장").
/// - 그룹이 없으면: 전체 월 예산 하나 (월별 설정 예산, 지금과 같음).
/// - 그룹이 있으면: 그룹별 예산(기본 월 예산 + "{M}월만" 지정), '그룹 없는 지출' 예산, 읽기 전용 전체 예산(그 합).
///   그룹별 입력칸은 다른 칸으로 옮기거나 키보드를 닫을 때 저장합니다.
struct BudgetManagementView: View {
    @Bindable var viewModel: BudgetViewModel

    /// 입력칸 (포커스가 떠날 때 그 칸을 저장)
    private enum Field: Hashable {
        case total
        case groupDefault(UUID)
        case groupOverride(UUID)
        case ungrouped
    }

    @FocusState private var focusedField: Field?
    @State private var budgetAmount = 0.0
    @State private var salaryDayDate = Date()
    @State private var showingSaved = false
    /// 그룹 기본 월 예산 입력값 (쉼표 표시 문자열, 빈칸 = 0 = 예산 없음)
    @State private var defaultTexts: [UUID: String] = [:]
    /// 그룹의 보고 있는 달 지정 입력값 (빈칸 = 지정 없음 → 기본 월 예산 사용)
    @State private var overrideTexts: [UUID: String] = [:]
    /// "{M}월만" 칸을 펼친 그룹
    @State private var overrideShown: Set<UUID> = []
    @State private var ungroupedText = ""

    private var date: Date { viewModel.currentDate }
    private var month: Int { date.month }
    private var yearMonth: String { date.yearMonthString }
    private var hasGroups: Bool { !viewModel.paymentGroups.isEmpty }
    private var isCalendarBasis: Bool { viewModel.budgetPeriodBasis == .calendar }

    var body: some View {
        List {
            periodSection
            if hasGroups {
                groupBudgetSection
            }
        }
        .screenSettingsStyle(title: "예산 관리")
        .toolbar {
            ToolbarItemGroup(placement: .keyboard) {
                Spacer()
                Button("완료") { focusedField = nil }
            }
        }
        .onAppear(perform: load)
        .onChange(of: focusedField) { oldValue, _ in
            if let oldValue { commit(oldValue) }
        }
        .onDisappear {
            if let focusedField { commit(focusedField) }
        }
        .alert("설정 저장 완료", isPresented: $showingSaved) { Button("확인", role: .cancel) {} }
    }

    // MARK: - 예산 기간 기준 · 월급날 (· 전체 월 예산)

    private var periodSection: some View {
        Section {
            VStack(alignment: .leading, spacing: 6) {
                Text("예산 기간 기준")
                    .mcFont(.body)
                    .foregroundStyle(Theme.text)
                MCSegmentedPicker("예산 기간 기준", selection: basisBinding) { $0.label }
                Text("가족 모두에게 적용돼요")
                    .mcFont(.caption)
                    .foregroundStyle(Theme.textSecondary)
            }
            .padding(.vertical, 4)
            .listRowBackground(Theme.surface)

            if !hasGroups {
                HStack {
                    Text("전체 월 예산")
                        .mcFont(.body)
                        .foregroundStyle(Theme.text)
                    Spacer()
                    TextField("금액", value: $budgetAmount, format: .number)
                        .keyboardType(.numberPad)
                        .multilineTextAlignment(.trailing)
                        .monospacedDigit()
                        .mcFont(.body)
                        .foregroundStyle(Theme.text)
                        .frame(width: 120)
                        .focused($focusedField, equals: .total)
                    Text("원")
                        .mcFont(.body)
                        .foregroundStyle(Theme.textSecondary)
                }
                .listRowBackground(Theme.surface)
            }

            VStack(alignment: .leading, spacing: 4) {
                DatePicker("기준 월급날", selection: $salaryDayDate, displayedComponents: .date)
                    .environment(\.locale, Locale(identifier: "ko_KR"))
                    .mcFont(.body)
                    .foregroundStyle(Theme.text)
                    .disabled(isCalendarBasis)
                if isCalendarBasis {
                    Text("달력 한 달 기준에서는 월급날을 예산 기간에 쓰지 않아요.")
                        .mcFont(.caption)
                        .foregroundStyle(Theme.textSecondary)
                }
            }
            .listRowBackground(Theme.surface)

            Button {
                saveMonthlyConfig()
            } label: {
                Text("설정 저장")
                    .mcFont(.bodyStrong)
                    .foregroundStyle(Theme.accent)
                    .frame(maxWidth: .infinity, minHeight: MCSpace.minTap)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .listRowBackground(Theme.surface)
        } header: {
            Text(hasGroups ? "\(month)월 예산 기간" : "\(month)월 재정 목표")
        } footer: {
            Text(periodFooter)
        }
    }

    private var periodFooter: String {
        switch (hasGroups, isCalendarBasis) {
        case (true, true): return "예산 기간은 그 달 1일부터 말일까지예요."
        case (true, false): return "월급날은 달마다 따로 저장돼요. 예산 기간은 월급날부터 다음 월급날 전날까지예요."
        case (false, true): return "예산은 달마다 따로 저장돼요. 예산 기간은 그 달 1일부터 말일까지예요."
        case (false, false): return "예산과 월급날은 달마다 따로 저장돼요. 예산 기간은 월급날부터 다음 월급날 전날까지예요."
        }
    }

    /// 예산 기간 기준 (가계부 공유 설정, 고르면 바로 저장)
    private var basisBinding: Binding<BudgetPeriodBasis> {
        Binding(
            get: { viewModel.budgetPeriodBasis },
            set: { newValue in viewModel.setBudgetPeriodBasis(newValue) }
        )
    }

    // MARK: - 그룹별 예산

    private var groupBudgetSection: some View {
        Section {
            ForEach(viewModel.paymentGroups) { group in
                groupRow(group)
                    .listRowBackground(Theme.surface)
            }
            ungroupedRow
                .listRowBackground(Theme.surface)
            totalRow
                .listRowBackground(Theme.surface)
        } header: {
            Text("\(month)월 그룹별 예산")
        } footer: {
            Text("0원이면 예산 없음으로 봐요.")
        }
    }

    private func groupRow(_ group: PaymentGroup) -> some View {
        let groupID = group.id
        let effective = viewModel.groupMonthBudget(groupID: groupID, yearMonth: yearMonth)
        return VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                Circle()
                    .fill(group.color)
                    .frame(width: 12, height: 12)
                Text(group.name)
                    .mcFont(.bodyStrong)
                    .foregroundStyle(Theme.text)
                    .lineLimit(1)
                Spacer(minLength: MCSpace.xs)
                Text(effective > 0 ? "\(month)월 \(Int(effective).formatted())원" : "\(month)월 예산 없음")
                    .monospacedDigit()
                    .mcFont(.label)
                    .foregroundStyle(Theme.textSecondary)
            }
            amountField(
                label: "기본 월 예산",
                placeholder: "예산 없음",
                text: textBinding(for: $defaultTexts, groupID),
                field: .groupDefault(groupID),
                accessibilityLabel: "\(group.name) 기본 월 예산"
            )
            if overrideShown.contains(groupID) {
                amountField(
                    label: "\(month)월만",
                    placeholder: group.defaultBudget > 0 ? Int(group.defaultBudget).formatted() : "예산 없음",
                    text: textBinding(for: $overrideTexts, groupID),
                    field: .groupOverride(groupID),
                    accessibilityLabel: "\(group.name) \(month)월 예산"
                )
                HStack {
                    Text("\(month)월에만 적용돼요")
                        .mcFont(.caption)
                        .foregroundStyle(Theme.textSecondary)
                    Spacer()
                    Button("기본값 사용") {
                        resetToDefault(groupID)
                    }
                    .mcFont(.label)
                    .foregroundStyle(Theme.accent)
                    .buttonStyle(.borderless)
                    .frame(minHeight: MCSpace.minTap)
                }
            } else {
                Button("\(month)월만 다르게 정하기") {
                    overrideShown.insert(groupID)
                    focusedField = .groupOverride(groupID)
                }
                .mcFont(.label)
                .foregroundStyle(Theme.accent)
                .buttonStyle(.borderless)
                .frame(minHeight: MCSpace.minTap)
            }
        }
        .padding(.vertical, 4)
    }

    private var ungroupedRow: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                Circle()
                    .fill(Theme.faded)
                    .frame(width: 12, height: 12)
                Text("그룹 없는 지출")
                    .mcFont(.bodyStrong)
                    .foregroundStyle(Theme.text)
            }
            amountField(
                label: "월 예산",
                placeholder: "예산 없음",
                text: $ungroupedText,
                field: .ungrouped,
                accessibilityLabel: "그룹 없는 지출 월 예산"
            )
            Text("그룹에 넣지 않은 분류와 미지정 내역이에요.")
                .mcFont(.caption)
                .foregroundStyle(Theme.textSecondary)
        }
        .padding(.vertical, 4)
    }

    private var totalRow: some View {
        let total = viewModel.totalGroupBudget(yearMonth: yearMonth) ?? 0
        return VStack(alignment: .leading, spacing: 4) {
            HStack {
                Text("\(month)월 전체 예산")
                    .mcFont(.bodyStrong)
                    .foregroundStyle(Theme.text)
                Spacer()
                Text(total > 0 ? "\(Int(total).formatted())원" : "예산 없음")
                    .monospacedDigit()
                    .mcFont(.bodyStrong)
                    .foregroundStyle(Theme.text)
            }
            Text("전체 예산은 그룹별 예산을 더한 값이에요.")
                .mcFont(.caption)
                .foregroundStyle(Theme.textSecondary)
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
    }

    private func amountField(
        label: String,
        placeholder: String,
        text: Binding<String>,
        field: Field,
        accessibilityLabel: String
    ) -> some View {
        HStack(spacing: 8) {
            Text(label)
                .mcFont(.body)
                .foregroundStyle(Theme.textSecondary)
                .frame(minWidth: 84, alignment: .leading)
            TextField(placeholder, text: text)
                .keyboardType(.numberPad)
                .multilineTextAlignment(.trailing)
                .monospacedDigit()
                .mcFont(.body)
                .foregroundStyle(Theme.text)
                .focused($focusedField, equals: field)
                .accessibilityLabel(accessibilityLabel)
            Text("원")
                .mcFont(.body)
                .foregroundStyle(Theme.textSecondary)
        }
        .frame(minHeight: MCSpace.minTap)
    }

    /// 숫자만 남기고 쉼표로 묶어 보여 주는 입력 바인딩
    private func textBinding(for texts: Binding<[UUID: String]>, _ groupID: UUID) -> Binding<String> {
        Binding(
            get: { texts.wrappedValue[groupID] ?? "" },
            set: { newValue in texts.wrappedValue[groupID] = Self.formatted(newValue) }
        )
    }

    private static func formatted(_ text: String) -> String {
        let digits = text.filter(\.isNumber)
        return Int(digits).map { $0.formatted() } ?? ""
    }

    private static func amount(_ text: String) -> Double? {
        let digits = text.filter(\.isNumber)
        return digits.isEmpty ? nil : Double(digits)
    }

    // MARK: - Actions

    private func load() {
        let config = viewModel.getMonthlyConfig(for: date)
        budgetAmount = config.budget
        salaryDayDate = config.salaryDay
        var defaults: [UUID: String] = [:]
        var overrides: [UUID: String] = [:]
        var shown: Set<UUID> = []
        for group in viewModel.paymentGroups {
            if group.defaultBudget > 0 {
                defaults[group.id] = Int(group.defaultBudget).formatted()
            }
            if let value = viewModel.groupBudgetOverride(groupID: group.id, yearMonth: yearMonth) {
                overrides[group.id] = Int(value).formatted()
                shown.insert(group.id)
            }
        }
        defaultTexts = defaults
        overrideTexts = overrides
        overrideShown = shown
        let ungrouped = viewModel.ungroupedBudget
        ungroupedText = ungrouped > 0 ? Int(ungrouped).formatted() : ""
    }

    /// 포커스가 떠난 칸을 저장합니다.
    private func commit(_ field: Field) {
        switch field {
        case .total:
            break // 전체 월 예산은 "설정 저장"으로 저장 (지금과 같음)
        case .groupDefault(let groupID):
            guard let group = liveGroup(groupID) else { return }
            viewModel.setGroupDefaultBudget(group, budget: Self.amount(defaultTexts[groupID] ?? "") ?? 0)
        case .groupOverride(let groupID):
            guard liveGroup(groupID) != nil else { return }
            if let value = Self.amount(overrideTexts[groupID] ?? "") {
                viewModel.setGroupBudget(groupID: groupID, yearMonth: yearMonth, budget: value)
            } else {
                // 빈칸이면 기본 월 예산으로 돌아갑니다.
                resetToDefault(groupID)
            }
        case .ungrouped:
            viewModel.setUngroupedBudget(Self.amount(ungroupedText) ?? 0)
        }
    }

    /// "기본값 사용": 그 달 지정을 해제합니다 (행은 지우지 않고 budget = nil).
    private func resetToDefault(_ groupID: UUID) {
        overrideTexts[groupID] = nil
        overrideShown.remove(groupID)
        if focusedField == .groupOverride(groupID) {
            focusedField = nil
        }
        guard liveGroup(groupID) != nil else { return }
        viewModel.setGroupBudget(groupID: groupID, yearMonth: yearMonth, budget: nil)
    }

    /// 동기화로 지워진 그룹에는 쓰지 않습니다. (삭제된 모델에 쓰면 크래시)
    private func liveGroup(_ groupID: UUID) -> PaymentGroup? {
        viewModel.paymentGroups.first { $0.id == groupID && !$0.isDeleted && $0.modelContext != nil }
    }

    private func saveMonthlyConfig() {
        focusedField = nil
        // 그룹이 있으면 전체 월 예산은 화면에 없으므로 저장된 값을 그대로 둡니다(월급날만 바뀜).
        let budget = hasGroups ? viewModel.getMonthlyConfig(for: date).budget : budgetAmount
        viewModel.updateMonthlyConfig(yearMonth: yearMonth, budget: budget, salaryDay: salaryDayDate)
        showingSaved = true
    }
}
