import SwiftUI
import Observation

public struct MainView: View {
    @Bindable private var viewModel: BudgetViewModel
    @EnvironmentObject private var themeManager: ThemeManager
    @Environment(AuthService.self) private var auth
    @Environment(SyncService.self) private var sync
    /// iPad처럼 가로가 넓으면(.regular) 2열 배치. 기기 모델이 아니라 크기 등급으로만 고른다.
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass

    @State private var isShowingAddTransaction = false
    @State private var isShowingOCRImport = false
    @State private var isShowingList = false
    @State private var isShowingGraph = false
    @State private var isShowingSearch = false
    @State private var isShowingSettings = false
    @State private var isShowingGroupManagement = false
    @State private var isShowingMonthPicker = false
    @State private var transactionToEdit: Transaction?
    /// 2열 배치에서 오른쪽 패널이 보여 주는 것 (웹 RightPanel의 rightTab)
    @State private var panelTab: MainPanelTab = .day

    public init(viewModel: BudgetViewModel) {
        self.viewModel = viewModel
    }

    public var body: some View {
        NavigationStack {
            ZStack(alignment: .bottomTrailing) {
                Color.appBackground
                    .ignoresSafeArea()

                if isRegularWidth {
                    regularLayout
                } else {
                    // 화면 전체가 스크롤됩니다. 작은 아이폰(SE 등)에서 달력 아래 내역 목록이 높이 0으로 눌려
                    // 보이지 않던 문제를 막습니다. 내용이 화면에 다 들어가면 스크롤(바운스)하지 않습니다.
                    ScrollView(.vertical) {
                        VStack(spacing: 8) {
                            mainColumnContent
                            selectedDateTransactions
                        }
                        .frame(maxWidth: .infinity, alignment: .top)
                        // 떠 있는 버튼(높이 56 + 아래 여백 14)이 마지막 내역을 가리지 않게 합니다.
                        .padding(.bottom, 88)
                    }
                    .scrollBounceBehavior(.basedOnSize)

                    floatingActions
                }
            }
            .sheet(isPresented: $isShowingAddTransaction) {
                TransactionFormView(viewModel: viewModel)
            }
            .sheet(item: $transactionToEdit) { transaction in
                TransactionFormView(viewModel: viewModel, transactionToEdit: transaction)
            }
            .sheet(isPresented: $isShowingOCRImport) {
                OCRImportView(viewModel: viewModel)
            }
            .sheet(isPresented: $isShowingList) {
                ListView(viewModel: viewModel)
            }
            .sheet(isPresented: $isShowingGraph) {
                GraphView(viewModel: viewModel)
            }
            .sheet(isPresented: $isShowingSearch) {
                SearchView(viewModel: viewModel)
            }
            .sheet(isPresented: $isShowingSettings) {
                SettingView(viewModel: viewModel)
            }
            .sheet(isPresented: $isShowingGroupManagement) {
                NavigationStack {
                    PaymentGroupManagementView(viewModel: viewModel, showsCloseButton: true)
                }
            }
            // 만 14세 확인 시트(기존 사용자, 닫을 수 없음)와 자녀 첫 안내 (docs/CHILD_CONSENT_PLAN.md §3)
            .ageGatePresentations()
        }
        .id(themeManager.theme)
    }

    /// 왼쪽(또는 한 열) 기둥: 상단 바, 요약, 그룹 탭, 분류 칩, 달력
    @ViewBuilder
    private var mainColumnContent: some View {
        topAppBar
        DashboardView(viewModel: viewModel)
        if !viewModel.paymentGroups.isEmpty {
            GroupTabBar(viewModel: viewModel) {
                isShowingGroupManagement = true
            }
        }
        if showsFilterBar {
            PaymentSourceFilterBar(viewModel: viewModel)
        }
        CustomCalendarView(viewModel: viewModel)
    }

    private var isRegularWidth: Bool {
        horizontalSizeClass == .regular
    }

    // MARK: - 2열 배치 (가로 .regular, 웹 데스크톱 배치와 같은 구조)

    /// 왼쪽 열(최대 560, 따로 스크롤) + 오른쪽 패널(나머지 폭). 떠 있는 버튼은 패널 오른쪽 아래.
    private var regularLayout: some View {
        HStack(alignment: .top, spacing: MCSpace.md) {
            ScrollView(.vertical) {
                VStack(spacing: 8) {
                    mainColumnContent
                }
                .frame(maxWidth: .infinity, alignment: .top)
                .padding(.bottom, MCSpace.xl)
            }
            .scrollBounceBehavior(.basedOnSize)
            .frame(minWidth: Self.leftColumnMinWidth, maxWidth: Self.leftColumnMaxWidth)
            // 왼쪽 열이 먼저 폭을 가져가고(최대 560), 패널이 나머지를 채운다.
            .layoutPriority(1)

            sidePanel
                .frame(minWidth: Self.panelMinWidth, maxWidth: .infinity, maxHeight: .infinity)
                .overlay(alignment: .bottomTrailing) {
                    floatingActions
                }
                // 상단 바의 원(위 여백 6 + 눌림 영역 여유 2)과 패널 위쪽을 맞춘다.
                .padding(.top, 8)
                .padding(.bottom, MCSpace.md)
        }
        .padding(.leading, MCSpace.xs)
        .padding(.trailing, MCSpace.xl)
        .frame(maxWidth: Self.regularMaxWidth)
        .frame(maxWidth: .infinity)
    }

    private static let leftColumnMinWidth: CGFloat = 320
    private static let leftColumnMaxWidth: CGFloat = 560
    private static let panelMinWidth: CGFloat = 300
    private static let regularMaxWidth: CGFloat = 1320

    /// 오른쪽 패널: paper-fresh + 1pt rule, 반경 20, 그림자 없음. 위에 보기 전환(선택한 날 / 월 목록 / 그래프).
    private var sidePanel: some View {
        let shape = RoundedRectangle(cornerRadius: MCRadius.lg, style: .continuous)
        return VStack(spacing: 0) {
            PanelTabPicker(selection: $panelTab)
            .padding(.horizontal, MCSpace.md)
            .padding(.top, MCSpace.md)
            .padding(.bottom, MCSpace.xxs)

            panelContent
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        }
        .background(Theme.surface, in: shape)
        .clipShape(shape)
        .overlay(shape.strokeBorder(Theme.rule, lineWidth: 1))
        .accessibilityElement(children: .contain)
        .accessibilityLabel("상세 패널")
    }

    @ViewBuilder
    private var panelContent: some View {
        switch panelTab {
        case .day:
            ScrollView(.vertical) {
                selectedDateTransactions
                    // 떠 있는 버튼이 마지막 내역을 가리지 않게 합니다.
                    .padding(.bottom, Self.panelBottomInset)
            }
            .scrollBounceBehavior(.basedOnSize)
        case .month:
            ListView(viewModel: viewModel, embedded: true)
                .contentMargins(.bottom, Self.panelBottomInset, for: .scrollContent)
        case .graph:
            GraphView(viewModel: viewModel, embedded: true)
                .contentMargins(.bottom, Self.panelBottomInset, for: .scrollContent)
        }
    }

    /// 패널 안 스크롤 끝 여백: 떠 있는 버튼(56 + 아래 14) + 여유
    private static let panelBottomInset: CGFloat = 88

    // MARK: - 상단 바

    private var topAppBar: some View {
        HStack(spacing: 0) {
            HStack(spacing: MCSpace.xxs) {
                // 한 열(아이폰)에서는 시트, 2열에서는 오른쪽 패널 보기를 바꾼다(웹 TopBar의 listActive/graphActive).
                navigationButton(systemImage: "list.bullet", isActive: isRegularWidth && panelTab == .month) {
                    if isRegularWidth {
                        panelTab = .month
                    } else {
                        isShowingList = true
                    }
                }
                .accessibilityLabel("목록")
                navigationButton(systemImage: "chart.bar.xaxis", isActive: isRegularWidth && panelTab == .graph) {
                    if isRegularWidth {
                        panelTab = .graph
                    } else {
                        isShowingGraph = true
                    }
                }
                .accessibilityLabel("그래프")
            }

            Spacer(minLength: 0)

            HStack(spacing: 0) {
                monthArrow(systemImage: "chevron.left") {
                    changeMonth(by: -1)
                }
                .accessibilityLabel("이전 달")

                Button {
                    isShowingMonthPicker = true
                } label: {
                    HStack(spacing: MCSpace.xxs) {
                        monthTitleLabel
                        // 누르면 연·월 팝업이 뜬다는 장식 표시 (읽어 주지 않음)
                        Image(systemName: "chevron.down")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(Theme.textSecondary)
                            // 장식이라 큰 글자에서 제목 자리를 뺏지 않게 키우는 한도를 둔다
                            .dynamicTypeSize(...DynamicTypeSize.xxLarge)
                            .accessibilityHidden(true)
                    }
                    // 상단 바는 시스템 내비게이션 바처럼 접근성 1단계까지만 커진다(좁은 화면에서 잘림 방지).
                    .dynamicTypeSize(...DynamicTypeSize.accessibility1)
                    .frame(minWidth: 42, minHeight: MCSpace.minTap)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                // 좁은 화면에서 연도를 두 줄로 나눠 그려도 읽어 주는 이름은 한 줄 제목 그대로
                .accessibilityLabel(monthTitle)
                .accessibilityHint("연도와 월 선택")
                // 아이폰에서도 시트가 아닌 작은 팝오버로 띄웁니다. 바깥을 누르면 닫힙니다.
                .popover(isPresented: $isShowingMonthPicker) {
                    MonthYearPicker(
                        currentDate: viewModel.currentDate,
                        onPick: { year, month in
                            isShowingMonthPicker = false
                            moveToMonth(year: year, month: month)
                        },
                        onToday: {
                            isShowingMonthPicker = false
                            jumpToToday()
                        }
                    )
                    .presentationCompactAdaptation(.popover)
                }

                monthArrow(systemImage: "chevron.right") {
                    changeMonth(by: 1)
                }
                .accessibilityLabel("다음 달")
            }

            Spacer(minLength: 0)

            HStack(spacing: MCSpace.xxs) {
                navigationButton(systemImage: "magnifyingglass") {
                    isShowingSearch = true
                }
                .accessibilityLabel("검색")
                navigationButton(systemImage: "gearshape") {
                    isShowingSettings = true
                }
                .accessibilityLabel("설정")
                .overlay(alignment: .bottomTrailing) {
                    syncIndicator
                        .offset(x: 1, y: 1)
                        .allowsHitTesting(false)
                }
            }
        }
        // 보이는 원의 바깥 끝이 화면 여백(16)에 오도록 눌림 영역 여유(2)만큼 줄인다.
        .padding(.horizontal, MCSpace.screen - (MCSpace.minTap - CircleIconLabel.visibleSize) / 2)
        .padding(.top, 6)
        .padding(.bottom, MCSpace.xxs)
    }

    /// 이전/다음 달 화살표: 눌림 영역 44
    private func monthArrow(systemImage: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: systemImage)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(Theme.textSecondary)
                .dynamicTypeSize(...DynamicTypeSize.accessibility1)
                .frame(width: MCSpace.minTap, height: MCSpace.minTap)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    /// 동기화 상태 작은 표시 (설정 버튼 오른쪽 아래). 서버 설정 + 로그인 상태일 때만, 진행 중·오류일 때만 보입니다.
    @ViewBuilder
    private var syncIndicator: some View {
        if SupabaseConfig.isConfigured && auth.isSignedIn {
            switch sync.status {
            case .syncing:
                ProgressView()
                    .controlSize(.mini)
                    .frame(width: 14, height: 14)
                    .background(Circle().fill(Theme.background))
                    .accessibilityLabel("동기화 중")
            case .offline, .error:
                Image(systemName: "exclamationmark.icloud.fill")
                    .font(.caption2.weight(.semibold))
                    .foregroundStyle(Theme.textSecondary)
                    .dynamicTypeSize(...DynamicTypeSize.large)
                    .frame(width: 16, height: 16)
                    .background(Circle().fill(Theme.background))
                    .accessibilityLabel("동기화 안 됨")
            default:
                EmptyView()
            }
        }
    }

    private var selectedDateTransactions: some View {
        VStack(alignment: .leading, spacing: MCSpace.xs) {
            // 건수는 날짜 바로 뒤에 둔다(웹과 같음). 오른쪽 끝에 두면 아이폰에서 떠 있는 버튼에 가려진다.
            HStack(alignment: .firstTextBaseline, spacing: MCSpace.xs) {
                // "선택한 날짜" 머리말은 화면에서 빼고 VoiceOver 이름으로만 남긴다.
                Text(viewModel.selectedDate.koreanDateAndWeekdayString)
                    .mcFont(.heading)
                    .foregroundStyle(Theme.text)
                    .accessibilityLabel("선택한 날짜")
                    .accessibilityValue(viewModel.selectedDate.koreanDateAndWeekdayString)
                    .accessibilityAddTraits(.isHeader)

                Text("\(selectedTransactions.count)건")
                    .monospacedDigit()
                    .mcFont(.label)
                    .foregroundStyle(Theme.textSecondary)
                    .fixedSize()

                Spacer(minLength: 0)
            }

            if selectedTransactions.isEmpty {
                emptyState
            } else {
                // 바깥 화면이 스크롤되므로 목록은 모든 행을 그대로 보여 줍니다.
                LazyVStack(spacing: 0) {
                    ForEach(selectedTransactions) { transaction in
                        Button {
                            transactionToEdit = transaction
                        } label: {
                            TransactionListRow(transaction: transaction, viewModel: viewModel)
                        }
                        .buttonStyle(.plain)

                        if transaction.id != selectedTransactions.last?.id {
                            // 구분선은 제목 시작 위치부터
                            Rectangle()
                                .fill(Theme.rule)
                                .frame(height: 1)
                                .padding(.leading, TransactionListRow.separatorLeadingInset)
                                .accessibilityHidden(true)
                        }
                    }
                }
            }
        }
        .padding(.horizontal, MCSpace.screen)
        .padding(.top, MCSpace.sm)
        .frame(maxWidth: .infinity, alignment: .topLeading)
    }

    /// 선택한 날짜에 내역이 없을 때: 장식 아이콘 + 기존 문구
    private var emptyState: some View {
        VStack(spacing: MCSpace.xs) {
            Image(systemName: "tray")
                .font(.title2)
                .foregroundStyle(Theme.faded)
                .accessibilityHidden(true)
            Text(emptyMessage)
                .mcFont(.subhead)
                .foregroundStyle(Theme.textSecondary)
                .multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity, minHeight: 96)
    }

    /// 떠 있는 버튼: "내역 추가"가 주 동작(강조색 56), "영수증"은 보조(종이 + 1pt 선 48)
    private var floatingActions: some View {
        HStack(alignment: .center, spacing: MCSpace.sm) {
            Button {
                isShowingOCRImport = true
            } label: {
                Image(systemName: "doc.text.viewfinder")
                    .font(.title3.weight(.semibold))
                    .foregroundStyle(Theme.text)
                    .dynamicTypeSize(...DynamicTypeSize.xxLarge)
                    .frame(width: 48, height: 48)
                    .background(Theme.surface, in: Circle())
                    .overlay(Circle().strokeBorder(Theme.rule, lineWidth: 1))
                    .mcShadow(.floating, in: Circle())
                    .contentShape(Circle())
            }
            .accessibilityLabel("영수증 OCR 가져오기")

            Button {
                isShowingAddTransaction = true
            } label: {
                Image(systemName: "pencil")
                    .font(.title2.weight(.semibold))
                    .foregroundStyle(Theme.onAccent)
                    .dynamicTypeSize(...DynamicTypeSize.xxLarge)
                    .frame(width: 56, height: 56)
                    .background(Theme.accent, in: Circle())
                    .mcShadow(.floating, in: Circle())
                    .contentShape(Circle())
            }
            .accessibilityLabel("내역 추가")
        }
        .padding(.trailing, MCSpace.screen)
        .padding(.bottom, 14)
    }

    /// 분류 칩 바 표시: [전체] 탭은 분류가 있을 때만, 그룹 탭은 항상(분류가 없으면 안내 문구)
    private var showsFilterBar: Bool {
        viewModel.selectedPaymentGroup != nil || !viewModel.paymentSources.isEmpty
    }

    /// 선택한 날짜 목록이 비었을 때의 문구 (docs/SYNC_CONTRACT.md §4 그룹 탭 빈 문구)
    private var emptyMessage: String {
        if viewModel.isSelectedGroupEmpty {
            return "이 그룹에 분류가 없어요"
        }
        if viewModel.isHidingAllSources {
            return "선택한 분류가 없어요"
        }
        return "등록된 내역이 없어요."
    }

    /// 선택한 날짜의 내역 (지금 탭의 분류 필터 적용)
    private var selectedTransactions: [Transaction] {
        viewModel.transactions(on: viewModel.selectedDate, scope: .filtered)
            .sorted { $0.date < $1.date }
    }

    /// 상단 원형 버튼: 보이는 원 40 + 눌림 영역 44.
    /// isActive: 2열 배치에서 오른쪽 패널이 이 버튼의 보기를 보여 주는 중 (강조색 채움 + on-accent 아이콘)
    @ViewBuilder
    private func navigationButton(systemImage: String, isActive: Bool = false, action: @escaping () -> Void) -> some View {
        if isActive {
            Button(action: action) {
                Image(systemName: systemImage)
                    .font(.system(.body, weight: .semibold))
                    .foregroundStyle(Theme.onAccent)
                    .dynamicTypeSize(...DynamicTypeSize.xxLarge)
                    .frame(width: CircleIconLabel.visibleSize, height: CircleIconLabel.visibleSize)
                    .background(Theme.accent, in: Circle())
                    .frame(width: MCSpace.minTap, height: MCSpace.minTap)
                    .contentShape(Rectangle())
            }
            .accessibilityAddTraits(.isSelected)
        } else {
            Button(action: action) {
                CircleIconLabel(systemImage: systemImage)
            }
        }
    }

    /// 상단 월 제목. 다른 해인데 한 줄("yyyy년 M월")이 안 들어가는 좁은 화면(아이폰 SE 등, 큰 글자)에서는
    /// 연도를 작은 글자로 월 위에 올린다. 줄여서 "20…"처럼 잘리는 것을 막는다.
    @ViewBuilder
    private var monthTitleLabel: some View {
        let date = viewModel.currentDate
        if date.year == Date().year {
            monthTitleText(monthTitle)
        } else {
            ViewThatFits(in: .horizontal) {
                monthTitleText(monthTitle)
                VStack(spacing: 0) {
                    Text(verbatim: "\(date.year)년")
                        .monospacedDigit()
                        .mcFont(.caption)
                        .foregroundStyle(Theme.textSecondary)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                    monthTitleText("\(date.month)월")
                }
            }
        }
    }

    private func monthTitleText(_ title: String) -> some View {
        Text(title)
            .monospacedDigit()
            .mcFont(.title)
            .foregroundStyle(Theme.text)
            .lineLimit(1)
            .minimumScaleFactor(0.6)
    }

    /// 올해면 "M월", 다른 해면 "yyyy년 M월"
    private var monthTitle: String {
        let date = viewModel.currentDate
        if date.year == Date().year {
            return "\(date.month)월"
        }
        return "\(date.year)년 \(date.month)월"
    }

    private func jumpToToday() {
        let today = Date()
        withMCAnimation(.state) {
            viewModel.currentDate = today
            viewModel.selectedDate = today
        }
    }

    /// 연도·월 팝오버에서 고른 달로 이동합니다. 이전/다음 달 버튼과 같은 방식(선택한 날짜는 그대로)입니다.
    private func moveToMonth(year: Int, month: Int) {
        let current = viewModel.currentDate
        let delta = (year - current.year) * 12 + (month - current.month)
        guard delta != 0 else { return }
        changeMonth(by: delta)
    }

    private func changeMonth(by value: Int) {
        if let newDate = Calendar.current.date(byAdding: .month, value: value, to: viewModel.currentDate) {
            withMCAnimation(.state) {
                viewModel.currentDate = newDate
            }
        }
    }
}

/// 2열 배치 오른쪽 패널의 보기 (웹 RightPanel의 TABS와 같은 문구)
enum MainPanelTab: String, CaseIterable, Identifiable {
    case day
    case month
    case graph

    var id: String { rawValue }

    var title: String {
        switch self {
        case .day: return "선택한 날"
        case .month: return "월 목록"
        case .graph: return "그래프"
        }
    }
}

/// 2열 배치 오른쪽 패널의 보기 전환. 시스템 세그먼트의 선택 칸이 어둡게에서 차가운 회색이라
/// 웹 SegmentedControl(pill)과 같은 모양으로 그린다: 트랙 paper-pressed, 선택 칸 paper-fresh + 1pt rule.
private struct PanelTabPicker: View {
    @Binding var selection: MainPanelTab

    var body: some View {
        HStack(spacing: 2) {
            ForEach(MainPanelTab.allCases) { tab in
                segment(tab)
            }
        }
        .padding(3)
        .background(Theme.control, in: RoundedRectangle(cornerRadius: MCRadius.md, style: .continuous))
        .mcAnimation(.state, value: selection)
        .accessibilityElement(children: .contain)
        .accessibilityLabel("패널 보기")
    }

    private func segment(_ tab: MainPanelTab) -> some View {
        let isSelected = selection == tab
        let shape = RoundedRectangle(cornerRadius: MCRadius.sm, style: .continuous)
        return Button {
            selection = tab
        } label: {
            Text(tab.title)
                .mcFont(.label)
                .foregroundStyle(isSelected ? Theme.text : Theme.textSecondary)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
                .padding(.horizontal, MCSpace.xs)
                // 칸 38 + 트랙 위아래 3씩 = 눌림 영역 44
                .frame(maxWidth: .infinity, minHeight: MCSpace.minTap - 6)
                .background {
                    if isSelected {
                        shape.fill(Theme.surface)
                        shape.strokeBorder(Theme.rule, lineWidth: 1)
                    }
                }
                .contentShape(shape)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isSelected ? .isSelected : [])
    }
}
