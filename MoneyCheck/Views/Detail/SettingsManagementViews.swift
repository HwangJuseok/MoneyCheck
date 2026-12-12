import SwiftUI
import SwiftData
import UniformTypeIdentifiers
import UserNotifications
import PhotosUI
import UIKit
import Observation

/// 설정 화면 색: 디자인 토큰(DesignTokens.swift)의 역할 색을 그대로 쓴다.
private enum SettingsTheme {
    /// 바탕 (paper)
    static var background: Color { Theme.background }
    /// 묶음 카드·목록 행 (paper-fresh)
    static var surface: Color { Theme.surface }
    static var text: Color { Theme.text }
    static var secondary: Color { Theme.textSecondary }
    static var accent: Color { Theme.accent }
    /// 카드 테두리·행 사이 1pt 선
    static var rule: Color { Theme.rule }
    /// 행 왼쪽 아이콘 칸 너비 (모든 설정 행에서 같은 크기·같은 시작선)
    static let iconColumn: CGFloat = 28
    /// 행 좌우 안쪽 여백
    static let rowPadding: CGFloat = MCSpace.md
    /// 행 최소 높이 (의뢰인 요청: 56 이상)
    static let rowMinHeight: CGFloat = 56
}

/// 테마 표시 이름 (웹 THEME_LABELS와 같음). 저장값(rawValue)은 그대로 두고 화면에만 쓴다.
private extension AppTheme {
    var displayName: String {
        switch self {
        case .system: return "시스템"
        case .light: return "라이트"
        case .dark: return "다크"
        case .pink: return "핑크"
        case .blackPink: return "블랙핑크"
        }
    }
}

struct SettingsHubView: View {
    @Bindable var viewModel: BudgetViewModel
    @Environment(\.dismiss) private var dismiss
    @State private var notificationsEnabled = true
    @State private var notificationTime = Date()
    @State private var budgetAmount = 0.0
    @State private var salaryDayDate = Date()
    @State private var showingBudgetSaved = false
    /// 그룹별 보고 있는 달 예산 입력값 (쉼표 표시 문자열, 빈칸 = 지정 없음 → 기본 월 예산 사용)
    @State private var groupBudgetTexts: [UUID: String] = [:]
    /// 숫자 글꼴·첫 화면 구성 (기기 설정) 행 값 표시용
    @AppStorage(NumberFontChoice.storageKey) private var numberFontRaw = NumberFontChoice.defaultValue.rawValue
    var homePrefs = HomeLayoutPrefs()

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: MCSpace.xl) {
                generalSection
                // 상단 색상: 테마·글자 스타일 아래 (docs/design-comps/S.html). 기기 설정, 동기화 안 함.
                HeaderColorSettingsSection(viewModel: viewModel)
                // 첫 화면 구성: 테마·글자 스타일·숫자 글꼴·상단 색상 아래. 기기 설정, 동기화 안 함.
                SettingsGroupStack {
                    NavigationLink { HomeLayoutSettingsView(viewModel: viewModel) } label: {
                        SettingsRow(title: "첫 화면 구성", icon: "rectangle.3.group", value: homeLayoutSummary)
                    }
                }
                managementSection
                budgetSection
                securitySection
                legalSection
            }
            .padding(.horizontal, MCSpace.screen)
            .padding(.top, MCSpace.md)
            .padding(.bottom, MCSpace.xxl)
        }
        .background(Theme.background.ignoresSafeArea())
        .tint(SettingsTheme.accent)
        .onAppear {
            notificationsEnabled = viewModel.userSettings?.notificationsEnabled ?? true
            notificationTime = viewModel.userSettings?.notificationTime ?? Date()
            let config = viewModel.getMonthlyConfig(for: viewModel.currentDate)
            budgetAmount = config.budget
            salaryDayDate = config.salaryDay
            loadGroupBudgetTexts()
            updateNotificationSchedule()
        }
        .onChange(of: notificationsEnabled) { _, value in
            viewModel.userSettings?.notificationsEnabled = value
            viewModel.saveUserSettings()
            updateNotificationSchedule()
        }
        .onChange(of: notificationTime) { _, value in
            viewModel.userSettings?.notificationTime = value
            viewModel.saveUserSettings()
            updateNotificationSchedule()
        }
        .alert("설정 저장 완료", isPresented: $showingBudgetSaved) { Button("확인", role: .cancel) {} }
    }

    @ViewBuilder
    private var generalSection: some View {
        SettingsGroupStack {
            ToggleRow(title: "알림", icon: "bell.fill", isOn: $notificationsEnabled)
            DatePickerRow(title: "알림 시간", icon: "clock.fill", date: $notificationTime)
            NavigationLink { ThemeSettingsView(viewModel: viewModel) } label: {
                SettingsRow(title: "테마 설정", icon: "circle.lefthalf.filled", value: (viewModel.userSettings?.theme ?? .system).displayName)
            }
            NavigationLink { FontSettingsView(viewModel: viewModel) } label: {
                SettingsRow(title: "글자 스타일", icon: "textformat", value: viewModel.userSettings?.fontName ?? AppFontStyle.system.rawValue)
            }
            NavigationLink { NumberFontSettingsView(viewModel: viewModel) } label: {
                SettingsRow(title: "숫자 글꼴", icon: "number", value: NumberFontChoice(storedValue: numberFontRaw).displayName)
            }
        }
    }

    /// "달력 먼저, 보통" / "직접 배치, 직접 구성"
    private var homeLayoutSummary: String {
        HomeLayoutSettingsView.summary(
            layout: homePrefs.layout,
            visibility: homePrefs.visibility(yearlyTotal: viewModel.userSettings?.showYearlyTotal ?? true)
        )
    }

    @ViewBuilder
    private var managementSection: some View {
        VStack(alignment: .leading, spacing: MCSpace.xs) {
            settingsSectionTitle("관리")
            SettingsGroupStack {
                NavigationLink { CategoryManagementView(viewModel: viewModel) } label: { SettingsRow(title: "카테고리 관리", icon: "square.grid.2x2.fill") }
                NavigationLink { PaymentGroupManagementView(viewModel: viewModel) } label: { SettingsRow(title: "그룹 관리", icon: "square.stack.3d.up.fill") }
                NavigationLink { PaymentSourceManagementView(viewModel: viewModel) } label: { SettingsRow(title: "분류 관리", icon: "creditcard.fill") }
                NavigationLink { RecurringManagementView(viewModel: viewModel) } label: { SettingsRow(title: "반복 관리", icon: "repeat") }
                NavigationLink { SavingsManagementView(viewModel: viewModel) } label: { SettingsRow(title: "저축 관리", icon: "banknote.fill") }
                NavigationLink { CalendarSettingsView(viewModel: viewModel) } label: { SettingsRow(title: "캘린더 설정", icon: "calendar") }
            }
        }
    }

    @ViewBuilder
    private var budgetSection: some View {
        VStack(alignment: .leading, spacing: MCSpace.xs) {
            settingsSectionTitle("\(viewModel.currentDate.month)월 재정 목표")
            VStack(spacing: MCSpace.sm) {
                HStack {
                    Text("목표 예산")
                        .mcFont(.body)
                        .foregroundStyle(SettingsTheme.text)
                    Spacer()
                    TextField("금액", value: $budgetAmount, format: .number)
                        .keyboardType(.numberPad)
                        .multilineTextAlignment(.trailing)
                        .monospacedDigit()
                        .mcFont(.body)
                        .foregroundStyle(SettingsTheme.text)
                        .frame(width: 120)
                    Text("원")
                        .mcFont(.body)
                        .foregroundStyle(SettingsTheme.secondary)
                }
                .frame(minHeight: MCSpace.minTap)
                DatePicker("기준 월급날", selection: $salaryDayDate, displayedComponents: .date)
                    .environment(\.locale, Locale(identifier: "ko_KR"))
                    .mcFont(.body)
                    .foregroundStyle(SettingsTheme.text)
                    .disabled(viewModel.budgetPeriodBasis == .calendar)
                budgetBasisPicker
                if !viewModel.paymentGroups.isEmpty {
                    groupBudgetRows
                }
                Button {
                    viewModel.updateMonthlyConfig(yearMonth: viewModel.currentDate.yearMonthString, budget: budgetAmount, salaryDay: salaryDayDate)
                    saveGroupBudgets()
                    showingBudgetSaved = true
                } label: {
                    Text("설정 저장")
                        .mcFont(.bodyStrong)
                        .foregroundStyle(SettingsTheme.accent)
                        .frame(maxWidth: .infinity, minHeight: MCSpace.minTap)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
            .padding(MCSpace.md)
            .mcCard()
        }
    }

    /// 예산 기간 기준 (가계부 공유 설정, 고르면 바로 저장)
    private var budgetBasisBinding: Binding<BudgetPeriodBasis> {
        Binding(
            get: { viewModel.budgetPeriodBasis },
            set: { newValue in viewModel.setBudgetPeriodBasis(newValue) }
        )
    }

    private var budgetBasisPicker: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("예산 기간 기준")
                .mcFont(.body)
                .foregroundStyle(SettingsTheme.text)
            MCSegmentedPicker("예산 기간 기준", selection: budgetBasisBinding) { $0.label }
            Text("가족 모두에게 적용돼요")
                .mcFont(.caption)
                .foregroundStyle(SettingsTheme.secondary)
        }
        .padding(.top, 4)
    }

    /// 그룹별 보고 있는 달 예산. 빈칸이면 그룹 기본 월 예산을 씁니다. ("설정 저장"으로 저장)
    private var groupBudgetRows: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("그룹 예산")
                .mcFont(.body)
                .foregroundStyle(SettingsTheme.text)
                .padding(.top, MCSpace.xxs)
            ForEach(viewModel.paymentGroups) { group in
                groupBudgetRow(group)
            }
            Text("빈칸이면 그룹의 기본 월 예산을 써요")
                .mcFont(.caption)
                .foregroundStyle(SettingsTheme.secondary)
        }
    }

    private func groupBudgetRow(_ group: PaymentGroup) -> some View {
        let groupID = group.id
        let hasOverride = !(groupBudgetTexts[groupID] ?? "").isEmpty
        return HStack(spacing: 8) {
            Circle()
                .fill(group.color)
                .frame(width: 10, height: 10)
            Text(group.name)
                .mcFont(.body)
                .foregroundStyle(SettingsTheme.text)
                .lineLimit(1)
            Spacer()
            TextField(defaultBudgetPlaceholder(group), text: groupBudgetBinding(groupID))
                .keyboardType(.numberPad)
                .multilineTextAlignment(.trailing)
                .monospacedDigit()
                .mcFont(.body)
                .foregroundStyle(SettingsTheme.text)
                .frame(width: 110)
            Text("원")
                .mcFont(.body)
                .foregroundStyle(SettingsTheme.secondary)
            if hasOverride {
                Button("기본값 사용") {
                    useDefaultGroupBudget(groupID)
                }
                .mcFont(.label)
                .foregroundStyle(SettingsTheme.accent)
                .buttonStyle(.plain)
                .frame(minHeight: MCSpace.minTap)
                .contentShape(Rectangle())
            }
        }
    }

    private func defaultBudgetPlaceholder(_ group: PaymentGroup) -> String {
        group.defaultBudget > 0 ? Int(group.defaultBudget).formatted() : "미설정"
    }

    private func groupBudgetBinding(_ groupID: UUID) -> Binding<String> {
        Binding(
            get: { groupBudgetTexts[groupID] ?? "" },
            set: { newValue in
                let digits = newValue.filter(\.isNumber)
                groupBudgetTexts[groupID] = Int(digits).map { $0.formatted() } ?? ""
            }
        )
    }

    /// 보고 있는 달의 그룹별 지정 예산을 입력칸에 채웁니다 (지정이 없으면 빈칸).
    private func loadGroupBudgetTexts() {
        let yearMonth = viewModel.currentDate.yearMonthString
        var texts: [UUID: String] = [:]
        for group in viewModel.paymentGroups {
            if let value = viewModel.groupBudgetOverride(groupID: group.id, yearMonth: yearMonth) {
                texts[group.id] = Int(value).formatted()
            }
        }
        groupBudgetTexts = texts
    }

    /// 입력칸 값을 그 달 그룹 예산으로 저장합니다. 빈칸이면 지정 해제(기본 월 예산 사용).
    private func saveGroupBudgets() {
        let yearMonth = viewModel.currentDate.yearMonthString
        for group in viewModel.paymentGroups where !group.isDeleted && group.modelContext != nil {
            let digits = (groupBudgetTexts[group.id] ?? "").filter(\.isNumber)
            let budget: Double? = digits.isEmpty ? nil : Double(digits)
            viewModel.setGroupBudget(groupID: group.id, yearMonth: yearMonth, budget: budget)
        }
    }

    /// "기본값 사용": 그 달 지정을 바로 해제합니다 (행은 지우지 않고 budget = nil).
    private func useDefaultGroupBudget(_ groupID: UUID) {
        groupBudgetTexts[groupID] = nil
        viewModel.setGroupBudget(groupID: groupID, yearMonth: viewModel.currentDate.yearMonthString, budget: nil)
    }

    @ViewBuilder
    private var securitySection: some View {
        VStack(alignment: .leading, spacing: MCSpace.xs) {
            settingsSectionTitle("보안 및 백업")
            SettingsGroupStack {
                NavigationLink { ScreenLockSettingsView(viewModel: viewModel) } label: { SettingsRow(title: "화면 잠금", icon: "lock.fill") }
                NavigationLink { AccountSettingsView(viewModel: viewModel) } label: { SettingsRow(title: "계정 및 가족 공유", icon: "person.2.fill") }
                NavigationLink { BackupRestoreView(viewModel: viewModel) } label: { SettingsRow(title: "수동 백업/복원", icon: "arrow.up.arrow.down") }
            }
        }
    }

    /// 이용약관 / 개인정보처리방침 / 도움말 및 문의 (웹 페이지로 열림)
    @ViewBuilder
    private var legalSection: some View {
        VStack(alignment: .leading, spacing: MCSpace.xs) {
            settingsSectionTitle("약관 및 정책")
            SettingsGroupStack {
                if let terms = AppConfig.termsURL {
                    Link(destination: terms) { SettingsRow(title: "이용약관", icon: "doc.text.fill", accessory: .external) }
                }
                if let privacy = AppConfig.privacyURL {
                    Link(destination: privacy) { SettingsRow(title: "개인정보처리방침", icon: "hand.raised.fill", accessory: .external) }
                }
                if let support = AppConfig.supportURL {
                    Link(destination: support) { SettingsRow(title: "도움말 및 문의", icon: "questionmark.circle.fill", accessory: .external) }
                }
            }
        }
    }

    /// 묶음 위 제목 (heading, 먹색). 카드 안 글자 시작선에 맞춘다.
    private func settingsSectionTitle(_ title: String) -> some View {
        Text(title)
            .mcFont(.heading)
            .foregroundStyle(SettingsTheme.text)
            .padding(.leading, SettingsTheme.rowPadding)
            .padding(.bottom, 2)
            .accessibilityAddTraits(.isHeader)
    }

    private func updateNotificationSchedule() {
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: ["moneycheck-daily-reminder"])
        guard notificationsEnabled else { return }

        center.requestAuthorization(options: [.alert, .sound]) { granted, _ in
            guard granted else { return }
            let components = Calendar.current.dateComponents([.hour, .minute], from: notificationTime)
            let trigger = UNCalendarNotificationTrigger(dateMatching: components, repeats: true)
            let content = UNMutableNotificationContent()
            content.title = "MoneyCheck"
            content.body = "오늘의 지출을 기록해보세요."
            content.sound = .default
            let request = UNNotificationRequest(identifier: "moneycheck-daily-reminder", content: content, trigger: trigger)
            center.add(request)
        }
    }
}

/// 설정 행 오른쪽 끝 표시
enum SettingsRowAccessory {
    /// 다음 화면으로 들어감 (›)
    case chevron
    /// 바깥 링크 (↗)
    case external
    case none
}

/// 설정 행: [아이콘] 제목 ········ 값 ›
/// 제목은 본문 먹색, 값은 보조 글자로 오른쪽 정렬, 끝 표시는 옅은 색(장식, 읽어 주지 않음).
struct SettingsRow: View {
    let title: String
    let icon: String
    var value: String? = nil
    var accessory: SettingsRowAccessory = .chevron

    var body: some View {
        HStack(spacing: MCSpace.sm) {
            SettingsRowIcon(systemName: icon)
            Text(title)
                .mcFont(.body)
                .foregroundStyle(SettingsTheme.text)
                .layoutPriority(1)
            Spacer(minLength: MCSpace.xs)
            if let value {
                Text(value)
                    .mcFont(.subhead)
                    .foregroundStyle(SettingsTheme.secondary)
                    .lineLimit(1)
                    .multilineTextAlignment(.trailing)
            }
            SettingsRowAccessoryView(accessory: accessory)
        }
        .settingsRowLayout()
    }
}

/// 행 끝 표시 (›, ↗). 장식이라 읽어 주지 않는다.
struct SettingsRowAccessoryView: View {
    let accessory: SettingsRowAccessory

    var body: some View {
        switch accessory {
        case .chevron:
            Image(systemName: "chevron.right")
                .font(.footnote.weight(.semibold))
                .foregroundStyle(Theme.faded)
                .accessibilityHidden(true)
        case .external:
            Image(systemName: "arrow.up.right")
                .font(.footnote.weight(.semibold))
                .foregroundStyle(Theme.faded)
                .accessibilityHidden(true)
        case .none:
            EmptyView()
        }
    }
}

struct ToggleRow: View {
    let title: String
    let icon: String
    @Binding var isOn: Bool
    var body: some View {
        HStack(spacing: MCSpace.sm) {
            SettingsRowIcon(systemName: icon)
            Text(title)
                .mcFont(.body)
                .foregroundStyle(SettingsTheme.text)
            Spacer()
            Toggle("", isOn: $isOn).labelsHidden().tint(SettingsTheme.accent)
        }
        .settingsRowLayout()
    }
}

struct DatePickerRow: View {
    let title: String
    let icon: String
    @Binding var date: Date
    var body: some View {
        HStack(spacing: MCSpace.sm) {
            SettingsRowIcon(systemName: icon)
            Text(title)
                .mcFont(.body)
                .foregroundStyle(SettingsTheme.text)
            Spacer()
            DatePicker("", selection: $date, displayedComponents: .hourAndMinute).labelsHidden().tint(SettingsTheme.accent)
        }
        .settingsRowLayout()
    }
}

/// 설정 행 왼쪽 아이콘 (동작 파랑, 장식). 모든 행에서 같은 크기·같은 칸 너비로 글자 시작선을 맞춘다.
struct SettingsRowIcon: View {
    let systemName: String
    var body: some View {
        Image(systemName: systemName)
            .font(.body.weight(.medium))
            .imageScale(.medium)
            .foregroundStyle(SettingsTheme.accent)
            .dynamicTypeSize(...DynamicTypeSize.xxLarge)
            .frame(width: SettingsTheme.iconColumn)
            .accessibilityHidden(true)
    }
}

/// 묶음 카드: 행 사이에 1pt rule(글자 시작선부터)을 넣는다. 조건으로 빠진 행은 선도 없다.
struct SettingsGroupStack<Content: View>: View {
    @ViewBuilder var content: Content

    var body: some View {
        VStack(spacing: 0) {
            Group(subviews: content) { rows in
                ForEach(rows) { row in
                    row
                    if row.id != rows.last?.id {
                        Rectangle()
                            .fill(SettingsTheme.rule)
                            .frame(height: 1)
                            .padding(.leading, SettingsTheme.rowPadding + SettingsTheme.iconColumn + MCSpace.sm)
                            .accessibilityHidden(true)
                    }
                }
            }
        }
        .settingsGroupCard()
    }
}

struct ThemeSettingsView: View {
    @Bindable var viewModel: BudgetViewModel
    @EnvironmentObject private var themeManager: ThemeManager
    var body: some View {
        List {
            ForEach(AppTheme.allCases) { theme in
                Button {
                    viewModel.updateTheme(theme)
                    themeManager.apply(theme: theme)
                } label: {
                    HStack {
                        Text(theme.displayName)
                            .mcFont(.body)
                            .foregroundStyle(SettingsTheme.text)
                        Spacer()
                        if viewModel.userSettings?.theme == theme { Image(systemName: "checkmark").foregroundStyle(SettingsTheme.accent) }
                    }
                    .contentShape(Rectangle())
                }
                .listRowBackground(SettingsTheme.surface)
            }
        }
        .screenSettingsStyle(title: "테마 설정")
    }
}

struct FontSettingsView: View {
    @Bindable var viewModel: BudgetViewModel
    @EnvironmentObject private var themeManager: ThemeManager
    @ObservedObject private var downloads = FontDownloadManager.shared
    /// 마지막으로 누른 스타일. 받는 동안 다른 스타일을 고르면 받은 글꼴은 적용하지 않는다.
    @State private var requestedFont: AppFontStyle?
    private let fonts = AppFontStyle.allCases
    var body: some View {
        List {
            Section {
                VStack(spacing: MCSpace.sm) {
                    Image(systemName: "face.smiling.fill")
                        .font(.largeTitle)
                        .imageScale(.large)
                        .foregroundStyle(SettingsTheme.accent)
                        .accessibilityHidden(true)
                    Text(Date().dottedDateWithWeekdayString)
                        .monospacedDigit()
                        .mcFont(.caption)
                        .foregroundStyle(SettingsTheme.secondary)
                    Text("꼬박꼬박 오늘의 지출을 기록해보세요.")
                        .mcFont(.body)
                        .foregroundStyle(SettingsTheme.text)
                        .multilineTextAlignment(.center)
                    Text("글꼴을 변경할 수 있어요!")
                        .mcFont(.subhead)
                        .foregroundStyle(SettingsTheme.secondary)
                }
                .frame(maxWidth: .infinity).padding(.vertical, MCSpace.lg).listRowBackground(SettingsTheme.surface)
            }
            Section {
                ForEach(fonts) { font in
                    Button {
                        select(font)
                    } label: {
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                // 행마다 그 글자 스타일로 보여 준다 (Dynamic Type을 따름)
                                Text(font.rawValue)
                                    .font(MCTextRole.body.font(style: font))
                                    .foregroundStyle(SettingsTheme.text)
                                if let spec = font.downloadSpec {
                                    downloadStatusLine(font, spec: spec)
                                }
                            }
                            Spacer()
                            if viewModel.userSettings?.fontName == font.rawValue { Image(systemName: "checkmark.circle.fill").foregroundStyle(SettingsTheme.accent) }
                        }
                    }.listRowBackground(SettingsTheme.surface)
                }
            } header: {
                Text("글꼴 선택")
            } footer: {
                Text("Pretendard, 주아, 개구, 고운돋움은 처음 고를 때 한 번만 내려받아요.")
            }
        }.screenSettingsStyle(title: "글자 스타일")
    }

    /// 내려받는 스타일 행의 둘째 줄: 설명·크기, 받는 중, 실패
    @ViewBuilder
    private func downloadStatusLine(_ font: AppFontStyle, spec: DownloadableFontSpec) -> some View {
        switch downloads.status(for: font) {
        case .downloading(let progress):
            HStack(spacing: MCSpace.xs) {
                ProgressView().controlSize(.mini)
                Text(progress.map { "내려받는 중이에요 \(Int(($0 * 100).rounded()))%" } ?? "내려받는 중이에요")
                    .mcFont(.caption)
                    .foregroundStyle(SettingsTheme.secondary)
                    .monospacedDigit()
            }
        case .failed:
            Text("글꼴을 받지 못했어요. 다시 눌러 주세요.")
                .mcFont(.caption)
                .foregroundStyle(Theme.danger)
        case .notDownloaded:
            Text("\(spec.summary) · 처음 고를 때 \(spec.sizeLabel)를 내려받아요")
                .mcFont(.caption)
                .foregroundStyle(SettingsTheme.secondary)
        case .ready:
            Text(spec.summary)
                .mcFont(.caption)
                .foregroundStyle(SettingsTheme.secondary)
        }
    }

    /// 기기에 있는 글꼴은 바로 바꾸고, 내려받는 글꼴은 받아서 등록한 뒤에 바꾼다(실패하면 지금 글꼴 그대로).
    private func select(_ font: AppFontStyle) {
        requestedFont = font
        guard font.downloadSpec != nil, downloads.status(for: font) != .ready else {
            apply(font)
            return
        }
        Task {
            guard await downloads.ensureAvailable(font), requestedFont == font else { return }
            apply(font)
        }
    }

    private func apply(_ font: AppFontStyle) {
        viewModel.userSettings?.fontName = font.rawValue
        themeManager.apply(fontName: font.rawValue)
        viewModel.saveUserSettings()
    }
}

struct CalendarSettingsView: View {
    @Bindable var viewModel: BudgetViewModel

    var body: some View {
        List {
            Section("캘린더 시작 요일") {
                weekdayButton("일요일", value: 1)
                weekdayButton("월요일", value: 2)
            }
        }
        .screenSettingsStyle(title: "캘린더 설정")
    }

    private func weekdayButton(_ title: String, value: Int) -> some View {
        Button {
            viewModel.userSettings?.calendarStartWeekday = value
            viewModel.saveUserSettings()
        } label: {
            HStack {
                Text(title)
                    .mcFont(.body)
                    .foregroundStyle(SettingsTheme.text)
                Spacer()
                if viewModel.userSettings?.calendarStartWeekday == value {
                    Image(systemName: "checkmark.circle.fill").foregroundStyle(SettingsTheme.accent)
                }
            }
        }
        .listRowBackground(SettingsTheme.surface)
    }
}

struct CategoryManagementView: View {
    var viewModel: BudgetViewModel
    @State private var kind: ManagedCategoryKind = .expense
    @State private var showingAdd = false
    @State private var editingCategory: CategoryDefinition?
    @State private var editMode: EditMode = .inactive

    /// 현재 종류의 사용자 카테고리 (sortOrder, 이름순)
    private var filteredCategories: [CategoryDefinition] {
        viewModel.categories.filter { $0.kind == kind }
    }

    var body: some View {
        List {
            MCSegmentedPicker("종류", selection: $kind) { $0.rawValue }
                .listRowBackground(SettingsTheme.background)

            customCategorySection
            builtInCategorySection
        }
        .environment(\.editMode, $editMode)
        .screenSettingsStyle(title: "카테고리 관리")
        .toolbar {
            ToolbarItemGroup(placement: .navigationBarTrailing) {
                Button(editMode.isEditing ? "완료" : "편집") {
                    withMCAnimation(.state) {
                        editMode = editMode.isEditing ? .inactive : .active
                    }
                }
                Button { showingAdd = true } label: { Image(systemName: "plus") }
                    .accessibilityLabel("카테고리 추가")
            }
        }
        .sheet(isPresented: $showingAdd) { CategoryEditorView(viewModel: viewModel, kind: kind) }
        .sheet(item: $editingCategory) { category in CategoryEditorView(viewModel: viewModel, category: category) }
    }

    @ViewBuilder
    private var customCategorySection: some View {
        let list = filteredCategories
        Section {
            if list.isEmpty {
                Text("추가한 카테고리가 없어요. 오른쪽 위 + 버튼으로 추가해 보세요.")
                    .mcFont(.subhead)
                    .foregroundStyle(SettingsTheme.secondary)
                    .padding(.vertical, MCSpace.xxs)
                    .listRowBackground(SettingsTheme.surface)
            } else {
                ForEach(list) { category in
                    categoryRow(category)
                }
                .onDelete { offsets in
                    let targets = offsets.map { list[$0] }
                    for category in targets {
                        viewModel.deleteCategory(category)
                    }
                }
                .onMove { source, destination in
                    viewModel.moveCategories(kind: kind, fromOffsets: source, toOffset: destination)
                }
            }
        } header: {
            Text("내 카테고리")
        } footer: {
            Text("'편집'에서 순서를 바꿀 수 있어요. 삭제한 카테고리를 쓰던 내역은 '기타'로 표시됩니다.")
        }
    }

    private func categoryRow(_ category: CategoryDefinition) -> some View {
        let resolved = viewModel.resolvedCategory(definition: category)
        return Button {
            editingCategory = category
        } label: {
            HStack(spacing: MCSpace.sm) {
                ResolvedCategoryIcon(category: resolved, size: 34)
                Text(category.name)
                    .mcFont(.body)
                    .foregroundStyle(SettingsTheme.text)
                Spacer()
                Image(systemName: "pencil").foregroundStyle(SettingsTheme.secondary)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .listRowBackground(SettingsTheme.surface)
    }

    private var builtInCategories: [CategoryType] {
        let type: TransactionType = kind == .income ? .income : .expense
        return BudgetViewModel.builtInCategories(for: type)
    }

    private var builtInCategorySection: some View {
        Section("기본 카테고리") {
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 62), spacing: MCSpace.sm)], spacing: MCSpace.sm) {
                ForEach(builtInCategories) { category in
                    VStack(spacing: 6) {
                        Image(systemName: category.iconName)
                            .font(.title3)
                            .foregroundStyle(category.color)
                        Text(category.rawValue)
                            .mcFont(.caption)
                            .foregroundStyle(SettingsTheme.secondary)
                            .lineLimit(1)
                            .minimumScaleFactor(0.8)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 10)
                    .padding(.horizontal, MCSpace.xxs)
                    .mcCard()
                }
            }
            .listRowBackground(SettingsTheme.background)
        }
    }
}

struct CategoryEditorView: View {
    @Environment(\.dismiss) private var dismiss
    var viewModel: BudgetViewModel
    var category: CategoryDefinition?
    @State private var name: String
    @State private var icon: String
    @State private var kind: ManagedCategoryKind
    @State private var colorHex: String
    @State private var selectedPhoto: PhotosPickerItem?
    @State private var photoData: Data?

    /// 고를 수 있는 아이콘 목록 (63개, 주제별로 한 줄 7개씩. 웹 CATEGORY_ICON_CHOICES와 같은 목록·순서)
    /// 모두 iOS 17 이상에 있는 SF Symbol 이름입니다.
    static let iconChoices: [String] = [
        // 식비·음료
        "fork.knife", "cup.and.saucer.fill", "takeoutbag.and.cup.and.straw.fill", "wineglass.fill",
        "birthday.cake.fill", "carrot.fill", "fish.fill",
        // 쇼핑·미용
        "cart.fill", "basket.fill", "bag.fill", "tshirt.fill",
        "gift.fill", "scissors", "sparkles",
        // 교통
        "car.fill", "bus.fill", "tram.fill", "bicycle",
        "fuelpump.fill", "parkingsign.circle.fill", "airplane",
        // 주거·공과금
        "house.fill", "bolt.fill", "drop.fill", "flame.fill",
        "wifi", "tv.fill", "lightbulb.fill",
        // 가구·수리·기기·통신
        "bed.double.fill", "sofa.fill", "wrench.and.screwdriver.fill", "phone.fill",
        "iphone", "laptopcomputer", "envelope.fill",
        // 건강·운동
        "heart.fill", "cross.case.fill", "pills.fill", "stethoscope",
        "dumbbell.fill", "figure.run", "leaf.fill",
        // 여가·교육
        "gamecontroller.fill", "film.fill", "music.note", "ticket.fill",
        "book.closed.fill", "graduationcap.fill", "pencil",
        // 가족·반려동물·기타
        "person.2.fill", "stroller.fill", "pawprint.fill", "cat.fill",
        "dog.fill", "camera.fill", "star.fill",
        // 금융
        "creditcard.fill", "wonsign.circle.fill", "banknote.fill", "building.columns.fill",
        "chart.line.uptrend.xyaxis", "percent", "shield.fill"
    ]

    /// 한 줄에 7개 (iPhone SE 폭에서도 들어가도록 버튼 36pt, 간격 6pt)
    private let iconColumns = Array(repeating: GridItem(.flexible(), spacing: 6), count: 7)

    init(viewModel: BudgetViewModel, category: CategoryDefinition? = nil, kind: ManagedCategoryKind = .expense) {
        self.viewModel = viewModel
        self.category = category
        let initialKind = category?.kind ?? kind
        _kind = State(initialValue: initialKind)
        _name = State(initialValue: category?.name ?? "")
        _icon = State(initialValue: category?.iconName ?? (initialKind == .income ? "wonsign.circle.fill" : "fork.knife"))
        _photoData = State(initialValue: category?.photoData)

        // 색이 저장되지 않은 기존 카테고리는 지금 표시되는 팔레트 색(목록 순서 기준)으로 시작합니다.
        let paletteIndex: Int
        if let category, let index = viewModel.categories.firstIndex(where: { $0.id == category.id }) {
            paletteIndex = index
        } else {
            paletteIndex = viewModel.categories.count
        }
        _colorHex = State(initialValue: category?.colorHex ?? ColorPalette.next(forCount: paletteIndex))
    }

    private var trimmedName: String {
        name.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private var selectedColor: Color {
        Color(hex: colorHex)
    }

    var body: some View {
        NavigationStack {
            Form {
                Group {
                    Section {
                        TextField("카테고리 이름", text: $name)
                        Picker("종류", selection: $kind) {
                            ForEach(ManagedCategoryKind.allCases) { Text($0.rawValue).tag($0) }
                        }
                    }
                    Section("색상") {
                        PaletteColorPicker(selectedHex: $colorHex)
                    }
                    Section("아이콘") {
                        iconGrid
                    }
                    Section {
                        photoPicker
                        if photoData != nil {
                            Button("사진 지우기", role: .destructive) {
                                photoData = nil
                                selectedPhoto = nil
                            }
                            .foregroundStyle(Theme.danger)
                        }
                    } footer: {
                        Text("사진을 넣으면 아이콘 대신 사진이 표시됩니다. 사진은 이 기기에만 저장됩니다.")
                    }
                }
                // 편집 시트 행 바탕도 종이 카드색 (설정 목록과 같음)
                .listRowBackground(Theme.surface)
            }
            .settingsFormStyle()
            .navigationTitle(category == nil ? "카테고리 추가" : "카테고리 수정")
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
            .onChange(of: selectedPhoto) { _, item in
                guard let item else { return }
                Task {
                    if let data = try? await item.loadTransferable(type: Data.self) {
                        photoData = data
                    }
                }
            }
        }
    }

    private var iconGrid: some View {
        LazyVGrid(columns: iconColumns, spacing: 10) {
            ForEach(Self.iconChoices, id: \.self) { symbol in
                iconButton(symbol)
            }
        }
        .padding(.vertical, 6)
    }

    private func iconButton(_ symbol: String) -> some View {
        let isSelected = icon == symbol
        let color = selectedColor
        return Button {
            icon = symbol
        } label: {
            Image(systemName: symbol)
                .font(.body)
                // 원 크기가 고정이라 아이콘이 원 밖으로 커지지 않게 막는다.
                .dynamicTypeSize(...DynamicTypeSize.xxLarge)
                .foregroundStyle(isSelected ? Color.readableOn(color) : color)
                .frame(width: 36, height: 36)
                .background(Circle().fill(isSelected ? color : color.opacity(0.12)))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(symbol)
    }

    private var photoPicker: some View {
        PhotosPicker(selection: $selectedPhoto, matching: .images) {
            HStack {
                Text("카테고리 사진")
                Spacer()
                if let photoData, let image = UIImage(data: photoData) {
                    Image(uiImage: image)
                        .resizable()
                        .scaledToFill()
                        .frame(width: 48, height: 48)
                        .clipShape(Circle())
                } else {
                    Image(systemName: "photo.circle").font(.title2)
                }
            }
        }
    }

    private func save() {
        let finalName = trimmedName
        guard !finalName.isEmpty else { return }
        if let category {
            // 편집 중 동기화로 지워졌으면 쓰지 않습니다. (삭제된 모델에 쓰면 크래시)
            guard !category.isDeleted, category.modelContext != nil else {
                dismiss()
                return
            }
            viewModel.updateCategory(
                category,
                name: finalName,
                iconName: icon,
                kind: kind,
                colorHex: colorHex,
                photoData: photoData
            )
        } else {
            _ = viewModel.addCategory(
                name: finalName,
                iconName: icon,
                kind: kind,
                colorHex: colorHex,
                photoData: photoData
            )
        }
        dismiss()
    }
}

struct SavingsManagementView: View {
    var viewModel: BudgetViewModel
    @State private var showingAdd = false
    @State private var editingAccount: SavingsAccount?

    private var accounts: [SavingsAccount] {
        viewModel.savingsAccounts
    }

    private var total: Double {
        accounts.reduce(0.0) { $0 + $1.amount }
    }

    var body: some View {
        List {
            // 장부처럼: 계좌 행들 → 합계 선(1.5pt) → "총 자산" 행을 한 카드 안에
            Section {
                ForEach(accounts) { account in
                    accountRow(account)
                        // 마지막 계좌 아래는 목록 구분선 대신 합계 선이 그 자리를 맡는다.
                        .listRowSeparator(account.id == accounts.last?.id ? .hidden : .automatic, edges: .bottom)
                }
                .onDelete { offsets in
                    let list = accounts
                    let targets = offsets.map { list[$0] }
                    for account in targets {
                        viewModel.deleteSavingsAccount(account)
                    }
                }
                totalRow
            } header: {
                Text("계좌 목록")
            } footer: {
                Text("계좌를 누르면 수정할 수 있어요.")
            }
            Button {
                showingAdd = true
            } label: {
                Label("계좌 추가", systemImage: "plus")
                    .mcFont(.bodyStrong)
                    .frame(maxWidth: .infinity)
                    .foregroundStyle(SettingsTheme.accent)
            }
            .listRowBackground(SettingsTheme.surface)
        }
        .screenSettingsStyle(title: "저축")
        .sheet(isPresented: $showingAdd) { SavingsEditorView(viewModel: viewModel) }
        .sheet(item: $editingAccount) { account in SavingsEditorView(viewModel: viewModel, account: account) }
    }

    /// 저축 합계 행: 계좌 행 아래 합계 선(rule-strong 1.5pt) + "총 자산" + 합계 금액(고정폭 숫자, 오른쪽 정렬).
    /// 계좌가 없으면 합계 선 위에 더할 행이 없으므로 선을 그리지 않는다.
    private var totalRow: some View {
        VStack(spacing: MCSpace.sm) {
            if !accounts.isEmpty {
                LedgerTotalRule()
            }
            HStack(alignment: .firstTextBaseline, spacing: MCSpace.sm) {
                Text("총 자산")
                    .mcFont(.heading)
                    .foregroundStyle(SettingsTheme.text)
                    .lineLimit(1)
                    .fixedSize()
                Spacer(minLength: 0)
                Text("\(Int(total).formatted())원")
                    .monospacedDigit()
                    .mcFont(.title)
                    .foregroundStyle(SettingsTheme.text)
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
            }
            .accessibilityElement(children: .combine)
        }
        .padding(.vertical, MCSpace.xxs)
        .listRowBackground(SettingsTheme.surface)
        // 합계 행 위에는 목록 구분선을 긋지 않는다(합계 선이 대신한다).
        .listRowSeparator(.hidden, edges: .top)
    }

    private func accountRow(_ account: SavingsAccount) -> some View {
        Button {
            editingAccount = account
        } label: {
            HStack(spacing: MCSpace.sm) {
                Image(systemName: account.kind.iconName)
                    .frame(width: 26)
                    .foregroundStyle(SettingsTheme.accent)
                VStack(alignment: .leading, spacing: 2) {
                    Text(account.kind.rawValue)
                        .mcFont(.body)
                        .foregroundStyle(SettingsTheme.text)
                    Text(account.name)
                        .mcFont(.caption)
                        .foregroundStyle(SettingsTheme.secondary)
                }
                Spacer(minLength: MCSpace.xs)
                Text("\(Int(account.amount).formatted())원")
                    .monospacedDigit()
                    .mcFont(.bodyStrong)
                    .foregroundStyle(SettingsTheme.text)
                    .lineLimit(1)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .listRowBackground(SettingsTheme.surface)
    }
}

struct SavingsEditorView: View {
    @Environment(\.dismiss) private var dismiss
    var viewModel: BudgetViewModel
    /// nil이면 새로 추가
    var account: SavingsAccount?
    @State private var name: String
    @State private var amount: String
    @State private var kind: SavingsAccountKind

    init(viewModel: BudgetViewModel, account: SavingsAccount? = nil) {
        self.viewModel = viewModel
        self.account = account
        _name = State(initialValue: account?.name ?? "")
        _amount = State(initialValue: account.map { Int($0.amount).formatted() } ?? "")
        _kind = State(initialValue: account?.kind ?? .deposit)
    }

    var body: some View {
        NavigationStack {
            Form {
                Group {
                    Picker("종류", selection: $kind) {
                        ForEach(SavingsAccountKind.allCases) { Text($0.rawValue).tag($0) }
                    }
                    TextField("계좌 이름", text: $name)
                    amountField
                }
                // 편집 시트 행 바탕도 종이 카드색 (설정 목록과 같음)
                .listRowBackground(Theme.surface)
            }
            .settingsFormStyle()
            .navigationTitle(account == nil ? "계좌 추가" : "계좌 수정")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("취소") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("저장") { save() }
                }
            }
        }
    }

    private var amountField: some View {
        HStack {
            TextField("금액", text: $amount)
                .keyboardType(.numberPad)
                .onChange(of: amount) { _, newValue in
                    let digits = newValue.filter(\.isNumber)
                    let formatted = Int(digits).map { $0.formatted() } ?? ""
                    if formatted != newValue {
                        amount = formatted
                    }
                }
            Text("원").foregroundStyle(SettingsTheme.secondary)
        }
    }

    private func save() {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        let finalName = trimmed.isEmpty ? kind.rawValue : trimmed
        let value = Double(amount.filter(\.isNumber)) ?? 0
        if let account {
            // 편집 중 동기화로 지워졌으면 쓰지 않습니다. (삭제된 모델에 쓰면 크래시)
            guard !account.isDeleted, account.modelContext != nil else {
                dismiss()
                return
            }
            viewModel.updateSavingsAccount(account, name: finalName, kind: kind, amount: value)
        } else {
            _ = viewModel.addSavingsAccount(name: finalName, kind: kind, amount: value)
        }
        dismiss()
    }
}

struct RecurringManagementView: View {
    var viewModel: BudgetViewModel
    @State private var showingAdd = false

    /// 현재 활성화된 반복 시리즈(아직 다음 회차가 만들어지지 않은 템플릿)만, 매월 일자 순으로
    private var recurring: [Transaction] {
        viewModel.transactions
            .filter { $0.isRecurring && !$0.isAppliedRecurring }
            .sorted { lhs, rhs in
                lhs.date.day == rhs.date.day ? lhs.date < rhs.date : lhs.date.day < rhs.date.day
            }
    }

    var body: some View {
        List {
            if recurring.isEmpty {
                MCEmptyState(systemImage: "repeat", message: "반복중인 데이터가 없습니다.")
                    .padding(.vertical, 48)
                    .listRowBackground(SettingsTheme.background)
            } else {
                Section {
                    ForEach(recurring) { transaction in
                        recurringRow(transaction)
                    }
                } footer: {
                    Text("왼쪽으로 밀어서 반복을 해제할 수 있어요. 이미 만들어진 내역은 그대로 남습니다.")
                }
            }
            Button { showingAdd = true } label: {
                Label("반복 내역 추가", systemImage: "plus")
                    .mcFont(.bodyStrong)
                    .foregroundStyle(SettingsTheme.accent)
            }
                .listRowBackground(SettingsTheme.surface)
        }
        .screenSettingsStyle(title: "반복 관리")
        .toolbar {
            ToolbarItem(placement: .navigationBarTrailing) {
                Button { showingAdd = true } label: { Image(systemName: "plus") }
            }
        }
        .sheet(isPresented: $showingAdd) { RecurringEditorView(viewModel: viewModel) }
    }

    private func recurringRow(_ transaction: Transaction) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("매월 \(transaction.date.day)일")
                .monospacedDigit()
                .mcFont(.label)
                .foregroundStyle(SettingsTheme.accent)
                .padding(.leading, TransactionListRow.horizontalPadding)
            TransactionListRow(transaction: transaction, viewModel: viewModel)
        }
        .padding(.vertical, 2)
        .listRowBackground(SettingsTheme.surface)
        .swipeActions(edge: .trailing, allowsFullSwipe: true) {
            Button {
                viewModel.setRecurring(transaction, enabled: false)
            } label: {
                Label("반복 해제", systemImage: "repeat")
            }
            // 스와이프 버튼 글자는 늘 흰색이라, 어떤 테마에서도 대비가 나오는 밝은 팔레트의 황토색을 쓴다.
            .tint(Color(uiColor: MCPalette.light.fixed))
        }
    }
}

struct RecurringEditorView: View {
    @Environment(\.dismiss) private var dismiss
    var viewModel: BudgetViewModel
    @State private var date = Date()
    @State private var amountText = ""
    @State private var memo = ""
    @State private var type: TransactionType = .expense
    /// 카테고리 키: 기본 카테고리 rawValue 또는 "custom:<uuid 소문자>"
    @State private var categoryKey: String = CategoryType.food.rawValue
    /// 분류(결제수단) id (nil = 미지정)
    @State private var paymentSourceID: UUID?

    init(viewModel: BudgetViewModel) {
        self.viewModel = viewModel
        _paymentSourceID = State(initialValue: viewModel.defaultPaymentSourceID)
    }

    private var availableCategories: [ResolvedCategory] {
        viewModel.availableCategories(for: type)
    }

    private var amountValue: Double {
        Double(amountText.filter(\.isNumber)) ?? 0
    }

    var body: some View {
        NavigationStack {
            Form {
                Group {
                    Section {
                        MCSegmentedPicker("종류", selection: $type) { $0.rawValue }
                    }
                    Section {
                        DatePicker("반복 시작일", selection: $date, displayedComponents: .date)
                            .environment(\.locale, Locale(identifier: "ko_KR"))
                        amountField
                        categoryPicker
                        if !viewModel.paymentSources.isEmpty {
                            paymentSourcePicker
                        }
                        TextField("메모", text: $memo)
                    } footer: {
                        Text("시작일과 같은 일자에 매달 자동으로 추가됩니다.")
                    }
                }
                // 편집 시트 행 바탕도 종이 카드색 (설정 목록과 같음)
                .listRowBackground(Theme.surface)
            }
            .settingsFormStyle()
            .navigationTitle("반복 내역 추가")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("취소") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("저장") { save() }
                        .disabled(amountValue <= 0)
                }
            }
            .onChange(of: type) { _, newType in
                // 새 종류에서도 고를 수 있는 카테고리면 유지, 아니면 첫 번째 카테고리
                let keys = viewModel.availableCategories(for: newType).map { $0.key }
                if !keys.contains(categoryKey) {
                    categoryKey = keys.first ?? CategoryType.etc.rawValue
                }
            }
        }
    }

    private var categoryPicker: some View {
        Picker("카테고리", selection: $categoryKey) {
            ForEach(availableCategories) { category in
                Text(category.name).tag(category.key)
            }
        }
    }

    private var paymentSourcePicker: some View {
        Picker("분류", selection: $paymentSourceID) {
            Text("미지정").tag(UUID?.none)
            ForEach(viewModel.displayOrderedPaymentSources) { source in
                Text(source.name).tag(Optional(source.id))
            }
        }
    }

    private var amountField: some View {
        HStack {
            Text("금액")
            Spacer()
            TextField("0", text: $amountText)
                .keyboardType(.numberPad)
                .multilineTextAlignment(.trailing)
                .onChange(of: amountText) { _, newValue in
                    let digits = newValue.filter(\.isNumber)
                    let formatted = Int(digits).map { $0.formatted() } ?? ""
                    if formatted != newValue {
                        amountText = formatted
                    }
                }
            Text("원").foregroundStyle(SettingsTheme.secondary)
        }
    }

    private func save() {
        let value = amountValue
        guard value > 0 else { return }
        let key = categoryKey
        viewModel.addTransaction(
            date: date,
            type: type,
            amount: value,
            category: CategoryType(rawValue: key) ?? .etc,
            memo: memo,
            isRecurring: true,
            categoryKey: key,
            paymentSourceID: paymentSourceID
        )
        dismiss()
    }
}

struct ScreenLockSettingsView: View {
    @Bindable var viewModel: BudgetViewModel
    @State private var showingUnavailable = false
    var body: some View {
        List {
            Text("비밀번호를 잃어버리면 찾을 수 없습니다. 비밀번호, 생체인증을 모두 활성화하면 생체인증을 우선합니다.")
                .mcFont(.caption).foregroundStyle(SettingsTheme.secondary).padding(.vertical, MCSpace.xs).listRowBackground(SettingsTheme.background)
            unavailableRow(title: "비밀번호", icon: "number.square.fill")
            unavailableRow(title: "생체인증", icon: "faceid")
        }
        .screenSettingsStyle(title: "화면 잠금")
        .alert("아직 구현 중입니다", isPresented: $showingUnavailable) { Button("확인", role: .cancel) {} }
    }

    private func unavailableRow(title: String, icon: String) -> some View {
        Button { showingUnavailable = true } label: {
            HStack(spacing: MCSpace.sm) {
                SettingsRowIcon(systemName: icon)
                Text(title).mcFont(.body).foregroundStyle(SettingsTheme.text)
                Spacer()
                Text("준비 중").mcFont(.subhead).foregroundStyle(SettingsTheme.secondary)
            }
        }
        .listRowBackground(SettingsTheme.surface)
    }
}

struct BackupRestoreView: View {
    @Bindable var viewModel: BudgetViewModel
    @EnvironmentObject private var themeManager: ThemeManager
    @Environment(AuthService.self) private var auth
    @Environment(SyncService.self) private var sync
    @State private var showingExporter = false
    @State private var showingImporter = false
    @State private var exportDocument = BackupDocument()
    @State private var showingUnavailable = false
    @State private var showingRestoreConfirm = false
    @State private var showingRestoreResult = false
    @State private var restoreResultMessage = ""

    var body: some View {
        List {
            Text("데이터를 파일로 백업하거나 복원할 수 있습니다. Google Drive 연동은 계정 인증 후 사용할 수 있습니다.")
                .mcFont(.caption).foregroundStyle(SettingsTheme.secondary).padding(.vertical, MCSpace.xs).listRowBackground(SettingsTheme.background)
            Button {
                exportDocument = BackupDocument(data: viewModel.makeBackupData())
                showingExporter = true
            } label: { SettingsRow(title: "데이터 백업", icon: "arrow.up.circle.fill", accessory: .none) }.listRowBackground(SettingsTheme.surface)
            Button { showingRestoreConfirm = true } label: { SettingsRow(title: "데이터 복원", icon: "arrow.down.circle.fill", accessory: .none) }.listRowBackground(SettingsTheme.surface)
            Button { showingUnavailable = true } label: {
                HStack(spacing: MCSpace.sm) {
                    SettingsRowIcon(systemName: "externaldrive.fill")
                    Text("Google Drive 연동").mcFont(.body).foregroundStyle(SettingsTheme.text)
                    Spacer()
                    Text("준비 중").mcFont(.subhead).foregroundStyle(SettingsTheme.secondary)
                }
            }.listRowBackground(SettingsTheme.surface)
        }
        .screenSettingsStyle(title: "수동 백업/복원")
        .fileExporter(isPresented: $showingExporter, document: exportDocument, contentType: .json, defaultFilename: "MoneyCheck-Backup.json") { _ in }
        .fileImporter(isPresented: $showingImporter, allowedContentTypes: [.json]) { result in
            handleImport(result)
        }
        .alert("데이터를 복원할까요?", isPresented: $showingRestoreConfirm) {
            Button("파일 선택", role: .destructive) { showingImporter = true }
            Button("취소", role: .cancel) {}
        } message: {
            Text(restoreConfirmMessage)
        }
        .alert("복원 결과", isPresented: $showingRestoreResult) {
            Button("확인", role: .cancel) {}
        } message: {
            Text(restoreResultMessage)
        }
        .alert("아직 구현 중입니다", isPresented: $showingUnavailable) { Button("확인", role: .cancel) {} }
    }

    /// 로그인 중이면 전체 교체 대신 병합 복원 (docs/SYNC_CONTRACT.md §2 "로그인 중 백업 복원")
    /// 가계부 정보(sync.household)는 아직 불러오기 전일 수 있으므로 조건에 넣지 않습니다.
    /// 로그인이 풀렸어도(토큰 만료 등) 이 기기가 가계부에 연결돼 있으면 기기 내역이 그 가계부 것이므로 병합합니다.
    private var restoresByMerging: Bool {
        auth.isSignedIn || sync.isLinkedToHousehold
    }

    private var restoreConfirmMessage: String {
        restoresByMerging
            ? "백업 파일의 내역을 현재 가계부에 합칩니다(기존 내역은 지워지지 않아요)"
            : "현재 데이터가 모두 백업 파일 내용으로 바뀝니다"
    }

    private func handleImport(_ result: Result<URL, Error>) {
        switch result {
        case .success(let url):
            // 파일 앱에서 고른 파일은 보안 범위 접근을 열어야 읽을 수 있습니다.
            let isAccessing = url.startAccessingSecurityScopedResource()
            defer {
                if isAccessing { url.stopAccessingSecurityScopedResource() }
            }
            let merge = restoresByMerging
            if let data = try? Data(contentsOf: url), viewModel.restoreBackup(from: data, merge: merge) {
                // 복원된 테마/글꼴을 화면에 바로 반영합니다.
                themeManager.apply(theme: viewModel.theme)
                themeManager.apply(fontName: viewModel.userSettings?.fontName ?? AppFontStyle.system.rawValue)
                if merge {
                    var message = "성공: 백업 파일의 내역을 현재 가계부에 합쳤습니다."
                    if sync.isLinkedToHousehold {
                        // 서버는 한 번 삭제된 행을 되살리지 않습니다(docs/SYNC_CONTRACT.md §2 삭제).
                        message += " 가계부에서 삭제된 내역은 다시 살아나지 않아요."
                    }
                    restoreResultMessage = message
                } else {
                    restoreResultMessage = "성공: 백업 파일로 데이터를 복원했습니다."
                }
            } else {
                restoreResultMessage = "실패: 올바른 백업 파일이 아닙니다."
            }
        case .failure:
            restoreResultMessage = "실패: 파일을 열 수 없습니다."
        }
        showingRestoreResult = true
    }
}

struct BackupDocument: FileDocument {
    static var readableContentTypes: [UTType] { [.json] }
    var data: Data
    init(configuration: ReadConfiguration) throws { data = configuration.file.regularFileContents ?? Data() }
    init(data: Data = Data()) { self.data = data }
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper { FileWrapper(regularFileWithContents: data) }
}

extension View {
    /// 설정 묶음 카드: surface, 반경 16 (시안 S.html). 행이 좌우 여백을 가진다.
    func settingsGroupCard() -> some View {
        self.mcCard(radius: 16)
    }

    /// 설정 행 공통 모양: 좌우 12, 최소 높이 52, 행 전체를 누를 수 있게
    fileprivate func settingsRowLayout() -> some View {
        self
            .padding(.horizontal, SettingsTheme.rowPadding)
            .padding(.vertical, MCSpace.xs)
            .frame(minHeight: SettingsTheme.rowMinHeight)
            .contentShape(Rectangle())
    }

    /// 설정 편집 시트(Form): 바탕 ground, 강조색 틴트, 행 높이 56 이상. 행 바탕은 Form 안에서 .listRowBackground(Theme.surface)
    func settingsFormStyle() -> some View {
        self.scrollContentBackground(.hidden).background(Theme.background.ignoresSafeArea()).tint(Theme.accent).toolbarBackground(Theme.background, for: .navigationBar)
            .settingsListMetrics()
    }

    /// 설정 목록 화면: .insetGrouped 목록, 바탕 ground, 강조색 틴트, 행 높이 56 이상, 묶음 제목을 크게
    func screenSettingsStyle(title: String) -> some View {
        self.scrollContentBackground(.hidden).background(Theme.background.ignoresSafeArea()).listStyle(.insetGrouped).tint(Theme.accent).navigationTitle(title).navigationBarTitleDisplayMode(.inline).toolbarBackground(Theme.background, for: .navigationBar)
            .settingsListMetrics()
            .settingsListHeaders()
    }

    /// 설정 목록·편집 폼 공통 치수 (의뢰인 요청: 읽기 쉬운 설정 목록).
    /// 행 최소 높이 56, 묶음 사이 24. 행 전체를 누를 수 있게 하는 것은 목록 행(Button·NavigationLink) 기본 동작.
    func settingsListMetrics() -> some View {
        self
            .environment(\.defaultMinListRowHeight, SettingsTheme.rowMinHeight)
            .listSectionSpacing(.custom(MCSpace.xl))
    }

    /// 설정 목록 화면의 묶음 제목을 먹색·굵게 (headerProminence .increased)
    func settingsListHeaders() -> some View {
        self.headerProminence(.increased)
    }
}
