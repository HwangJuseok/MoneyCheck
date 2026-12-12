import SwiftUI
import Observation

public struct MainView: View {
    @Bindable private var viewModel: BudgetViewModel
    @EnvironmentObject private var themeManager: ThemeManager
    @Environment(AuthService.self) private var auth
    @Environment(SyncService.self) private var sync
    /// iPad처럼 가로가 넓으면(.regular) 2열 배치. 기기 모델이 아니라 크기 등급으로만 고른다.
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @Environment(\.colorScheme) private var colorScheme
    /// 상단 색상 (기기 설정, 동기화 안 함). 모르는 값이면 기본.
    @AppStorage(HeaderColor.storageKey) private var headerColorRaw = HeaderColor.defaultValue.rawValue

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
                            selectedDateTransactions(inCard: true)
                        }
                        .frame(maxWidth: .infinity, alignment: .top)
                        // 떠 있는 버튼(높이 58 + 아래 여백 14)이 마지막 내역을 가리지 않게 합니다.
                        .padding(.bottom, 90)
                    }
                    .scrollBounceBehavior(.basedOnSize)
                    // 위 판 바탕이 상태 표시줄 밑까지 보이도록 잘라내지 않는다.
                    .scrollClipDisabled()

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
            // 상태 표시줄 글자색을 위 판에 맞춘다(진한 판 = 흰 글자). 바 바탕은 그리지 않는다.
            .toolbarBackground(.hidden, for: .navigationBar)
            // 2열(아이패드)에서는 판이 왼쪽 열에만 있고 상태 표시줄 밑으로 들어가지 않으므로 화면 모드를 그대로 따른다.
            .toolbarColorScheme(isRegularWidth ? nil : (panelStyle.isDarkPanel ? .dark : .light), for: .navigationBar)
        }
        .id(themeManager.theme)
    }

    /// 왼쪽(또는 한 열) 기둥: 위 판(상단 바·요약·예산 막대), 그룹 세그먼트, 분류 칩, 달력
    @ViewBuilder
    private var mainColumnContent: some View {
        headerPanel
            .padding(.bottom, 6)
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

    // MARK: - 위 판 (시안 D: 상단 색상으로 칠한 판 하나)

    private var headerColor: HeaderColor {
        HeaderColor(storedValue: headerColorRaw)
    }

    /// 지금 화면 모드(테마가 정함)에 맞는 상단 색상
    private var panelStyle: HeaderPanelStyle {
        HeaderPanelStyle(headerColor, scheme: colorScheme)
    }

    /// 상태 표시줄 아래부터 예산 막대까지 이어지는 색 판. 모서리를 둥글리지 않고 그림자도 없이 색으로만 아래와 나눈다
    /// (의뢰인 요청, 시안 D의 26pt 둥근 아래 모서리를 뺌).
    /// 바탕만 위쪽 안전 영역(상태 표시줄) 밑까지 칠한다. 위로 당겨도(바운스) 같은 색이 보이도록 넉넉히 위로 늘린다.
    /// 2열(아이패드)에서는 왼쪽 열 폭의 네모 판으로, 상태 표시줄 아래에서 시작한다(오른쪽 패널과 위를 맞춤).
    private var headerPanel: some View {
        VStack(spacing: 0) {
            topAppBar
            DashboardView(viewModel: viewModel)
                .padding(.horizontal, MCSpace.screen)
                .padding(.top, 10)
        }
        .padding(.bottom, MCSpace.lg)
        .environment(\.headerPanelStyle, panelStyle)
        .background(alignment: .bottom) {
            Rectangle()
                .fill(panelStyle.background)
                .padding(.top, isRegularWidth ? 0 : -Self.panelOverscroll)
                .accessibilityHidden(true)
        }
        .padding(.top, isRegularWidth ? 8 : 0)
    }

    /// 판 바탕을 위로 늘리는 길이 (상태 표시줄 + 당김 여유)
    private static let panelOverscroll: CGFloat = 800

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
        .padding(.leading, MCSpace.md)
        .padding(.trailing, MCSpace.xl)
        .frame(maxWidth: Self.regularMaxWidth)
        .frame(maxWidth: .infinity)
    }

    private static let leftColumnMinWidth: CGFloat = 320
    private static let leftColumnMaxWidth: CGFloat = 560
    private static let panelMinWidth: CGFloat = 300
    private static let regularMaxWidth: CGFloat = 1320

    /// 오른쪽 패널: surface, 반경 20, 그림자 없음. 위에 보기 전환(선택한 날 / 월 목록 / 그래프).
    private var sidePanel: some View {
        let shape = RoundedRectangle(cornerRadius: MCRadius.lg, style: .continuous)
        return VStack(spacing: 0) {
            MCSegmentedPicker("패널 보기", selection: $panelTab) { $0.title }
            .padding(.horizontal, MCSpace.md)
            .padding(.top, MCSpace.md)
            .padding(.bottom, MCSpace.xxs)

            panelContent
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        }
        .background(Theme.surface, in: shape)
        .clipShape(shape)
        .overlay(shape.strokeBorder(Theme.cardEdge, lineWidth: 1))
        .accessibilityElement(children: .contain)
        .accessibilityLabel("상세 패널")
    }

    @ViewBuilder
    private var panelContent: some View {
        switch panelTab {
        case .day:
            ScrollView(.vertical) {
                selectedDateTransactions(inCard: false)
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

    /// 패널 안 스크롤 끝 여백: 떠 있는 버튼(58 + 아래 14) + 여유
    private static let panelBottomInset: CGFloat = 90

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
                    HStack(spacing: 3) {
                        monthTitleLabel
                        // 누르면 연·월 팝업이 뜬다는 장식 표시 (읽어 주지 않음)
                        Image(systemName: "chevron.down")
                            .font(.footnote.weight(.bold))
                            .foregroundStyle(panelStyle.text)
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
                .font(.body.weight(.semibold))
                .foregroundStyle(panelStyle.label)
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
                    .background(Circle().fill(panelStyle.background))
                    .accessibilityLabel("동기화 중")
            case .offline, .error:
                Image(systemName: "exclamationmark.icloud.fill")
                    .font(.caption2.weight(.semibold))
                    .foregroundStyle(panelStyle.label)
                    .dynamicTypeSize(...DynamicTypeSize.large)
                    .frame(width: 16, height: 16)
                    .background(Circle().fill(panelStyle.background))
                    .accessibilityLabel("동기화 안 됨")
            default:
                EmptyView()
            }
        }
    }

    /// 선택한 날 목록. 한 열(아이폰)에서는 바탕 위 흰 묶음(반경 18)으로, 2열에서는 오른쪽 패널 안에 그대로 그린다.
    private func selectedDateTransactions(inCard: Bool) -> some View {
        VStack(alignment: .leading, spacing: MCSpace.xxs) {
            // 건수는 날짜 바로 뒤에 둔다(웹과 같음). 오른쪽 끝에 두면 아이폰에서 떠 있는 버튼에 가려진다.
            HStack(alignment: .firstTextBaseline, spacing: MCSpace.xs) {
                // "선택한 날짜" 머리말은 화면에서 빼고 VoiceOver 이름으로만 남긴다.
                MCNumberedText(viewModel.selectedDate.koreanDateAndWeekdayString, role: .heading)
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
            .padding(.horizontal, inCard ? MCSpace.xxs : 0)
            .padding(.top, inCard ? MCSpace.xs : 0)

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
        .padding(.horizontal, inCard ? 10 : MCSpace.screen)
        .padding(.top, inCard ? MCSpace.xxs : MCSpace.sm)
        .padding(.bottom, inCard ? MCSpace.xxs : 0)
        .frame(maxWidth: .infinity, alignment: .topLeading)
        .background {
            if inCard {
                RoundedRectangle(cornerRadius: MCRadius.list, style: .continuous)
                    .fill(Theme.surface)
                RoundedRectangle(cornerRadius: MCRadius.list, style: .continuous)
                    .strokeBorder(Theme.cardEdge, lineWidth: 1)
            }
        }
        .padding(.horizontal, inCard ? MCSpace.screen : 0)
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

    /// 떠 있는 버튼: "내역 추가"가 주 동작(동작 파랑 58), "영수증"은 보조(흰 면 48, 아이콘은 동작 파랑)
    private var floatingActions: some View {
        HStack(alignment: .center, spacing: MCSpace.sm) {
            Button {
                isShowingOCRImport = true
            } label: {
                Image(systemName: "doc.text.viewfinder")
                    .font(.title3.weight(.semibold))
                    .foregroundStyle(Theme.accent)
                    .dynamicTypeSize(...DynamicTypeSize.xxLarge)
                    .frame(width: 48, height: 48)
                    .background(Theme.surface, in: Circle())
                    .overlay(Circle().strokeBorder(Theme.cardEdge, lineWidth: 1))
                    .mcShadow(.floating, in: Circle())
                    .contentShape(Circle())
            }
            .accessibilityLabel("영수증 OCR 가져오기")

            Button {
                isShowingAddTransaction = true
            } label: {
                Image(systemName: "pencil")
                    .font(.title2.weight(.semibold))
                    .foregroundStyle(Theme.onActionFill)
                    .dynamicTypeSize(...DynamicTypeSize.xxLarge)
                    .frame(width: 58, height: 58)
                    .background(Theme.actionFill, in: Circle())
                    .shadow(color: colorScheme == .dark ? .black.opacity(0.45) : Theme.actionFill.opacity(0.35), radius: 8, y: 6)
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
    /// isActive: 2열 배치에서 오른쪽 패널이 이 버튼의 보기를 보여 주는 중 (판 글자색 채움 + 판 바탕색 아이콘)
    @ViewBuilder
    private func navigationButton(systemImage: String, isActive: Bool = false, action: @escaping () -> Void) -> some View {
        if isActive {
            Button(action: action) {
                Image(systemName: systemImage)
                    .font(.system(.body, weight: .semibold))
                    .foregroundStyle(panelStyle.background)
                    .dynamicTypeSize(...DynamicTypeSize.xxLarge)
                    .frame(width: CircleIconLabel.visibleSize, height: CircleIconLabel.visibleSize)
                    .background(panelStyle.text, in: Circle())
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
                    MCNumberedText("\(date.year)년", role: .caption)
                        .foregroundStyle(panelStyle.label)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                    monthTitleText("\(date.month)월")
                }
            }
        }
    }

    private func monthTitleText(_ title: String) -> some View {
        MCNumberedText(title, role: .title, numberSize: 22)
            .foregroundStyle(panelStyle.text)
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
