import SwiftUI

// 설정 > 첫 화면 구성 (디자인 시안 README "첫 화면 구성 2차" + 끌어서 순서 바꾸기)
// 위에서 아래로: 미리보기 → 화면 배치 카드 3장 → 순서(끌어서 바꾸기) → 보이는 항목(간단/보통/자세히 + 스위치 8개) → 처음 상태로 되돌리기.
// 기기에만 저장(@AppStorage), 동기화하지 않는다. 연간 합계는 예전 설정(UserSettings.showYearlyTotal)을 그대로 쓴다.

struct HomeLayoutSettingsView: View {
    @Bindable var viewModel: BudgetViewModel
    private var prefs = HomeLayoutPrefs()

    init(viewModel: BudgetViewModel) {
        self.viewModel = viewModel
    }

    private var yearlyTotal: Bool {
        viewModel.userSettings?.showYearlyTotal ?? true
    }

    /// 화면에 쓰는 스위치 값 (요약 숫자가 다 꺼져 있으면 지출을 켠 값)
    private var visibility: HomeVisibility {
        prefs.visibility(yearlyTotal: yearlyTotal)
    }

    var body: some View {
        List {
            previewSection
            layoutSection
            orderSection
            presetSection
            summaryTogglesSection
            budgetToggleSection
            calendarTogglesSection
            resetSection
        }
        .screenSettingsStyle(title: "첫 화면 구성")
        // 순서 묶음에 끌기 손잡이를 늘 보인다. 다른 행의 버튼·스위치는 그대로 눌린다(.plain 버튼).
        .environment(\.editMode, .constant(.active))
    }

    // MARK: - 미리보기

    private var previewSection: some View {
        Section {
            VStack(spacing: MCSpace.md) {
                Text("배치와 보이는 항목을 고르면 미리보기에 바로 보여요.")
                    .mcFont(.subhead)
                    .foregroundStyle(Theme.textSecondary)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .fixedSize(horizontal: false, vertical: true)
                HomeScreenPreview(viewModel: viewModel, displayWidth: 210, accessibilitySummary: "첫 화면 미리보기, \(summaryText)")
                    .frame(maxWidth: .infinity)
            }
            .padding(.vertical, MCSpace.sm)
            .listRowBackground(Theme.surface)
        }
    }

    /// "달력 먼저, 보통"
    private var summaryText: String {
        Self.summary(layout: prefs.layout, visibility: visibility)
    }

    static func summary(layout: HomeLayout, visibility: HomeVisibility) -> String {
        "\(layout.displayName), \(visibility.matchingPreset?.displayName ?? "직접 구성")"
    }

    // MARK: - 화면 배치

    private var layoutSection: some View {
        Section {
            VStack(alignment: .leading, spacing: MCSpace.sm) {
                HStack(alignment: .top, spacing: MCSpace.xs) {
                    ForEach(HomeLayout.templates) { layout in
                        layoutCard(layout)
                    }
                }
                if prefs.layout == .custom {
                    Text("직접 배치: 아래 순서를 직접 바꿨어요. 카드를 고르면 그 배치로 돌아가요.")
                        .mcFont(.caption)
                        .foregroundStyle(Theme.accent)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .padding(.vertical, MCSpace.xs)
            .listRowBackground(Theme.surface)
        } header: {
            Text("화면 배치")
        } footer: {
            Text("그룹 고르기는 늘 맨 위 색 판 안에, 결제수단 칩은 늘 달력 바로 위에 있어요.")
        }
    }

    private func layoutCard(_ layout: HomeLayout) -> some View {
        let isSelected = prefs.layout == layout
        return Button {
            withMCAnimation(.state) {
                prefs.choose(layout: layout)
            }
        } label: {
            VStack(spacing: MCSpace.xs) {
                LayoutSchematic(layout: layout)
                    .frame(width: 58, height: 72)
                    .accessibilityHidden(true)
                VStack(spacing: 1) {
                    Text(layout.displayName)
                        .mcFont(.label)
                        .foregroundStyle(Theme.text)
                    Text(layout.caption)
                        .mcFont(.caption)
                        .foregroundStyle(Theme.textSecondary)
                }
                .lineLimit(1)
                .minimumScaleFactor(0.7)
            }
            .padding(.vertical, MCSpace.sm)
            .padding(.horizontal, MCSpace.xxs)
            .frame(maxWidth: .infinity)
            .background(Theme.background, in: RoundedRectangle(cornerRadius: MCRadius.md, style: .continuous))
            .overlay {
                RoundedRectangle(cornerRadius: MCRadius.md, style: .continuous)
                    .strokeBorder(isSelected ? Theme.actionFill : Theme.rule, lineWidth: isSelected ? 2.5 : 1)
            }
            .overlay(alignment: .topTrailing) {
                if isSelected {
                    Image(systemName: "checkmark.circle.fill")
                        .font(.body)
                        .foregroundStyle(Theme.actionFill)
                        .background(Circle().fill(Theme.surface))
                        .padding(5)
                        .accessibilityHidden(true)
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(layout.displayName)
        .accessibilityHint(layout.caption)
        .accessibilityAddTraits(isSelected ? .isSelected : [])
    }

    // MARK: - 순서

    private var orderSection: some View {
        let order = prefs.order
        return Section {
            ForEach(order) { block in
                orderRow(block, order: order)
            }
            .onMove { source, destination in
                var newOrder = order
                newOrder.move(fromOffsets: source, toOffset: destination)
                withMCAnimation(.state) {
                    prefs.reorder(to: newOrder)
                }
            }
        } header: {
            Text("순서")
        } footer: {
            Text("오른쪽 손잡이를 끌어 순서를 바꿔요. 요약이 맨 위면 색 판 안에 들어가고, 다른 자리면 같은 색 띠로 보여요.")
        }
    }

    private func orderRow(_ block: HomeBlock, order: [HomeBlock]) -> some View {
        let index = order.firstIndex(of: block) ?? 0
        return HStack(spacing: MCSpace.sm) {
            Text("\(index + 1)")
                .mcNumberFont(.label, size: 15, weight: .bold)
                .foregroundStyle(Theme.textSecondary)
                .frame(width: 20)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(block.title)
                    .mcFont(.body)
                    .foregroundStyle(Theme.text)
                Text(block.detail)
                    .mcFont(.caption)
                    .foregroundStyle(Theme.textSecondary)
            }
            Spacer(minLength: 0)
        }
        .padding(.vertical, 2)
        .listRowBackground(Theme.surface)
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(index + 1)번째, \(block.title)")
        .accessibilityHint(block.detail)
        .accessibilityActions {
            if index > 0 {
                Button("위로 옮기기") { move(block, by: -1, in: order) }
            }
            if index < order.count - 1 {
                Button("아래로 옮기기") { move(block, by: 1, in: order) }
            }
        }
    }

    /// VoiceOver "위로/아래로 옮기기"
    private func move(_ block: HomeBlock, by offset: Int, in order: [HomeBlock]) {
        guard let index = order.firstIndex(of: block) else { return }
        let target = index + offset
        guard order.indices.contains(target) else { return }
        var newOrder = order
        newOrder.swapAt(index, target)
        prefs.reorder(to: newOrder)
        UIAccessibility.post(notification: .announcement, argument: "\(block.title), \(target + 1)번째로 옮겼어요")
    }

    // MARK: - 보이는 항목

    private var presetSection: some View {
        let current = visibility
        let matched = current.matchingPreset
        return Section {
            VStack(alignment: .leading, spacing: MCSpace.sm) {
                presetPicker(selected: matched)
                if matched == nil {
                    let base = current.basePreset(lastChosen: prefs.lastPreset)
                    let changed = current.differenceCount(from: base.visibility)
                    HStack(alignment: .firstTextBaseline, spacing: MCSpace.xs) {
                        Text("직접 구성: \(base.displayName)에서 \(changed)개를 바꿨어요")
                            .mcFont(.caption)
                            .foregroundStyle(Theme.text)
                            .fixedSize(horizontal: false, vertical: true)
                        Spacer(minLength: MCSpace.xxs)
                        Button("\(base.displayName)으로 되돌리기") {
                            choose(preset: base)
                        }
                        .buttonStyle(.plain)
                        .mcFont(.label)
                        .foregroundStyle(Theme.accent)
                        .frame(minHeight: MCSpace.minTap)
                        .contentShape(Rectangle())
                    }
                    .padding(.horizontal, MCSpace.sm)
                    .background(Theme.accent.opacity(0.1), in: RoundedRectangle(cornerRadius: MCRadius.sm, style: .continuous))
                }
            }
            .padding(.vertical, MCSpace.xs)
            .listRowBackground(Theme.surface)
        } header: {
            Text("보이는 항목")
        } footer: {
            Text("간단: 지출, 남은 예산, 날짜별 금액. 보통: 연간 합계만 빼고 모두. 자세히: 모두 보여요.")
        }
    }

    /// 간단 / 보통 / 자세히 캡슐 (직접 구성이면 아무것도 고르지 않은 상태)
    private func presetPicker(selected: HomePreset?) -> some View {
        HStack(spacing: 2) {
            ForEach(HomePreset.allCases) { preset in
                let isSelected = preset == selected
                Button {
                    choose(preset: preset)
                } label: {
                    Text(preset.displayName)
                        .mcFont(.label)
                        .foregroundStyle(isSelected ? Theme.background : Theme.text)
                        .frame(maxWidth: .infinity, minHeight: 38)
                        .background {
                            if isSelected {
                                RoundedRectangle(cornerRadius: MCSegmentedPicker<HomePreset>.segmentRadius, style: .continuous)
                                    .fill(Theme.text)
                            }
                        }
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(isSelected ? .isSelected : [])
            }
        }
        .padding(3)
        .background(Theme.control, in: RoundedRectangle(cornerRadius: MCSegmentedPicker<HomePreset>.trackRadius, style: .continuous))
        .accessibilityElement(children: .contain)
        .accessibilityLabel("보이는 항목 프리셋")
        .mcAnimation(.state, value: selected)
    }

    private var summaryTogglesSection: some View {
        let current = visibility
        let lastOne = current.summaryCount <= 1
        return Section {
            toggleRow("수입", isOn: binding(\.income), disabled: lastOne && current.income)
            toggleRow("지출", isOn: binding(\.expense), disabled: lastOne && current.expense)
            toggleRow("월간 합계", isOn: binding(\.monthlyTotal), disabled: lastOne && current.monthlyTotal)
            toggleRow("연간 합계", isOn: binding(\.yearlyTotal), disabled: lastOne && current.yearlyTotal)
        } footer: {
            Text("요약 숫자는 하나 이상 켜 두어야 해요.")
        }
    }

    private var budgetToggleSection: some View {
        Section {
            toggleRow("남은 예산 막대", detail: "예산을 정하지 않은 달에는 안내 문구만 보여요", isOn: binding(\.budgetBar))
        }
    }

    private var calendarTogglesSection: some View {
        Section {
            toggleRow("결제수단 칩", detail: "끄면 모든 결제수단을 함께 보여 줘요", isOn: binding(\.sourceChips))
            toggleRow("날짜별 금액", isOn: binding(\.dayAmounts))
            toggleRow("지출 원", detail: "그날 쓴 돈만큼 커지는 원", isOn: binding(\.spendCircles))
        }
    }

    private func toggleRow(_ title: String, detail: String? = nil, isOn: Binding<Bool>, disabled: Bool = false) -> some View {
        Toggle(isOn: isOn) {
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .mcFont(.body)
                    .foregroundStyle(Theme.text)
                if let detail {
                    Text(detail)
                        .mcFont(.caption)
                        .foregroundStyle(Theme.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
        .tint(Theme.accent)
        .disabled(disabled)
        .listRowBackground(Theme.surface)
    }

    private var resetSection: some View {
        Section {
            Button {
                withMCAnimation(.state) {
                    prefs.choose(layout: .summaryFirst)
                    apply(.all)
                    prefs.lastPresetRaw = ""
                }
            } label: {
                Text("처음 상태로 되돌리기")
                    .mcFont(.body)
                    .fontWeight(.semibold)
                    .foregroundStyle(Theme.accent)
                    .frame(maxWidth: .infinity, minHeight: MCSpace.minTap)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .listRowBackground(Theme.surface)
        } footer: {
            Text("요약 먼저, 자세히로 돌아가요.")
        }
    }

    // MARK: - 저장

    private func binding(_ keyPath: WritableKeyPath<HomeVisibility, Bool>) -> Binding<Bool> {
        Binding(
            get: { visibility[keyPath: keyPath] },
            set: { newValue in
                var updated = visibility
                updated[keyPath: keyPath] = newValue
                withMCAnimation(.state) {
                    apply(updated)
                }
            }
        )
    }

    private func choose(preset: HomePreset) {
        withMCAnimation(.state) {
            apply(preset.visibility)
            prefs.lastPresetRaw = preset.rawValue
        }
    }

    /// 스위치 8개 저장. 연간 합계는 UserSettings에, 결제수단 칩을 끄면 숨은 필터를 "전체"로 되돌린다.
    private func apply(_ newVisibility: HomeVisibility) {
        let normalized = newVisibility.normalized
        prefs.store(normalized)
        if let settings = viewModel.userSettings, settings.showYearlyTotal != normalized.yearlyTotal {
            settings.showYearlyTotal = normalized.yearlyTotal
            viewModel.saveUserSettings()
        }
        if !normalized.sourceChips {
            viewModel.clearPaymentSourceFilter()
        }
    }
}

/// 배치 카드의 작은 그림 (장식): 색 판 줄, 달력 점, 내역 카드
private struct LayoutSchematic: View {
    let layout: HomeLayout

    var body: some View {
        VStack(spacing: 3) {
            switch layout {
            case .summaryFirst, .custom:
                summaryLines
                dots(rows: 3)
                listCard(lines: 1)
            case .calendarFirst:
                lineBar(width: 0.5)
                dots(rows: 3)
                summaryLines
                listCard(lines: 1)
            case .weekly:
                summaryLines
                dots(rows: 1)
                listCard(lines: 3)
            }
            Spacer(minLength: 0)
        }
        .padding(5)
        .background(Theme.control.opacity(0.6), in: RoundedRectangle(cornerRadius: 7, style: .continuous))
    }

    private var summaryLines: some View {
        VStack(alignment: .leading, spacing: 2) {
            lineBar(width: 0.9)
            lineBar(width: 0.6)
        }
    }

    private func lineBar(width: CGFloat) -> some View {
        GeometryReader { geometry in
            Capsule().fill(Theme.text)
                .frame(width: geometry.size.width * width, height: 3)
        }
        .frame(height: 3)
    }

    private func dots(rows: Int) -> some View {
        VStack(spacing: 2) {
            ForEach(0..<rows, id: \.self) { row in
                HStack(spacing: 2) {
                    ForEach(0..<7, id: \.self) { column in
                        Circle()
                            .fill((row + column) % 3 == 0 ? Theme.spendMark : Theme.faded)
                            .frame(width: 4, height: 4)
                    }
                }
            }
        }
    }

    private func listCard(lines: Int) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            ForEach(0..<lines, id: \.self) { index in
                Capsule().fill(Theme.textSecondary)
                    .frame(width: index.isMultiple(of: 2) ? 30 : 22, height: 2.5)
            }
        }
        .padding(4)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Theme.surface, in: RoundedRectangle(cornerRadius: 3, style: .continuous))
    }
}

// MARK: - 숫자 글꼴

/// 설정 > 숫자 글꼴: 미리보기(첫 화면 위쪽) + 글꼴 목록(행마다 그 글꼴로 그린 견본). 고르면 바로 적용, 기기에만 저장.
struct NumberFontSettingsView: View {
    @Bindable var viewModel: BudgetViewModel
    @EnvironmentObject private var themeManager: ThemeManager
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @AppStorage(NumberFontChoice.storageKey) private var numberFontRaw = NumberFontChoice.defaultValue.rawValue

    /// 견본 문구
    private static let sample = "3,250,000원 · \u{2212}93.5K · 12월 2일"

    private var selection: NumberFontChoice {
        NumberFontChoice(storedValue: numberFontRaw)
    }

    var body: some View {
        List {
            Section {
                HomeScreenPreview(viewModel: viewModel, cropHeight: 420, displayWidth: 260, accessibilitySummary: "첫 화면 위쪽 미리보기, \(selection.displayName)")
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, MCSpace.sm)
                    .listRowBackground(Theme.surface)
            }
            Section {
                ForEach(NumberFontChoice.allCases) { choice in
                    Button {
                        numberFontRaw = choice.rawValue
                    } label: {
                        HStack(spacing: MCSpace.sm) {
                            VStack(alignment: .leading, spacing: 4) {
                                Text(choice.displayName)
                                    .mcFont(.subhead)
                                    .foregroundStyle(Theme.textSecondary)
                                Text(verbatim: Self.sample)
                                    .font(MCNumberFont.font(.body, style: themeManager.fontStyle, numeral: choice, size: 20,
                                                            weight: .regular, dynamicTypeSize: dynamicTypeSize))
                                    .foregroundStyle(Theme.text)
                                    .lineLimit(1)
                                    .minimumScaleFactor(0.6)
                                    .accessibilityHidden(true)
                            }
                            Spacer(minLength: 0)
                            if choice == selection {
                                Image(systemName: "checkmark.circle.fill")
                                    .foregroundStyle(Theme.accent)
                                    .accessibilityHidden(true)
                            }
                        }
                        .padding(.vertical, 4)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(choice.displayName)
                    .accessibilityAddTraits(choice == selection ? .isSelected : [])
                    .listRowBackground(Theme.surface)
                }
            } header: {
                Text("글꼴 선택")
            } footer: {
                Text("금액과 날짜의 숫자에만 쓰여요. 숫자 글꼴에 없는 글자는 고른 글자 스타일로 보여요.")
            }
        }
        .screenSettingsStyle(title: "숫자 글꼴")
    }
}
