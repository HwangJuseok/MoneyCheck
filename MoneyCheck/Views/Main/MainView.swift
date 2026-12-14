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
    /// 첫 화면 구성 (기기 설정, 동기화 안 함)
    private var homePrefs = HomeLayoutPrefs()
    /// 주간 달력에서 한 달로 펼쳤는지. 저장하지 않아 앱을 다시 열면 한 주로 돌아간다.
    @State private var isWeekExpanded = false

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
                        homeColumn(includesDayList: true)
                        .frame(maxWidth: .infinity, alignment: .top)
                        // 떠 있는 버튼(높이 58 + 아래 여백 14)이 마지막 내역을 가리지 않게 합니다.
                        .padding(.bottom, 90)
                    }
                    .scrollBounceBehavior(.basedOnSize)
                    // 위 판 바탕이 상태 표시줄 밑까지 보이도록 잘라내지 않는다.
                    .scrollClipDisabled()

                    statusBarBacking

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
        // 결제수단 칩을 끄면 숨은 필터가 숫자를 바꾸지 않게 "전체"로 되돌린다(백업 복원 등으로 꺼진 경우 포함).
        .onChange(of: homePrefs.showSourceChips, initial: true) { _, isOn in
            if !isOn {
                viewModel.clearPaymentSourceFilter()
            }
        }
    }

    /// 왼쪽(또는 한 열) 기둥: 위 판(상단 바·그룹 캡슐·요약이 맨 앞이면 요약) + 첫 화면 구성 순서대로 블록.
    /// 2열에서는 선택한 날 목록이 오른쪽 패널에 있어 includesDayList가 false.
    private func homeColumn(includesDayList: Bool) -> some View {
        HomeColumnView(
            viewModel: viewModel,
            order: homePrefs.order,
            visibility: homePrefs.visibility(yearlyTotal: viewModel.userSettings?.showYearlyTotal ?? true),
            isWeeklyLayout: homePrefs.layout.isWeekly,
            isWeekExpanded: $isWeekExpanded,
            panelStyle: panelStyle,
            extendsPanelUpward: !isRegularWidth,
            panelTopGap: isRegularWidth ? 8 : 0,
            includesDayList: includesDayList,
            onManageGroups: { isShowingGroupManagement = true },
            onSelectTransaction: { transactionToEdit = $0 },
            topBar: { topAppBar }
        )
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

    /// 상태 표시줄 받침 (한 열): 위쪽 안전 영역만큼의 불투명한 상단 색상 띠.
    /// 화면을 내리면 달력·목록이 이 띠 밑으로 사라져 시계·배터리와 겹치지 않는다(웹 MainScreen의 statusBar와 같음).
    /// 흐림(material)은 쓰지 않는다. 멈춰 있을 때는 판 바탕이 이미 같은 색으로 이 자리를 칠하고 있어 달라 보이지 않는다.
    private var statusBarBacking: some View {
        // 높이 0인 뷰를 안전 영역 맨 위에 두고, 그 바탕만 위쪽 안전 영역으로 늘려 상태 표시줄 높이만큼 칠한다.
        VStack(spacing: 0) {
            Color.clear
                .frame(height: 0)
                .background(alignment: .top) {
                    Rectangle()
                        .fill(panelStyle.background)
                        .ignoresSafeArea(edges: .top)
                }
            Spacer(minLength: 0)
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    // MARK: - 2열 배치 (가로 .regular, 웹 데스크톱 배치와 같은 구조)

    /// 왼쪽 열(최대 560, 따로 스크롤) + 오른쪽 패널(나머지 폭). 떠 있는 버튼은 패널 오른쪽 아래.
    private var regularLayout: some View {
        HStack(alignment: .top, spacing: MCSpace.md) {
            ScrollView(.vertical) {
                homeColumn(includesDayList: false)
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
        .accessibilityElement(children: .contain)
        .accessibilityLabel("상세 패널")
    }

    @ViewBuilder
    private var panelContent: some View {
        switch panelTab {
        case .day:
            ScrollView(.vertical) {
                SelectedDayListView(viewModel: viewModel, inCard: false) { transactionToEdit = $0 }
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

    // MARK: - 상단 바 (1안 "아이콘만")

    /// 왼쪽: ‹ 12월 ⌄ › (제목을 누르면 연·월 팝업). 오른쪽: 동그라미 없는 아이콘 검색·그래프·목록·설정.
    private var topAppBar: some View {
        HStack(spacing: 0) {
            HStack(spacing: 0) {
                Button {
                    changeMonth(by: -1)
                } label: {
                    TopBarMonthArrow(systemImage: "chevron.left")
                }
                .buttonStyle(.plain)
                .accessibilityLabel("이전 달")

                Button {
                    isShowingMonthPicker = true
                } label: {
                    TopBarMonthTitle(date: viewModel.currentDate)
                }
                .buttonStyle(.plain)
                // 좁은 화면에서 연도를 두 줄로 나눠 그려도 읽어 주는 이름은 한 줄 제목 그대로
                .accessibilityLabel(TopBarMonthTitle.title(for: viewModel.currentDate))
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

                Button {
                    changeMonth(by: 1)
                } label: {
                    TopBarMonthArrow(systemImage: "chevron.right")
                }
                .buttonStyle(.plain)
                .accessibilityLabel("다음 달")
            }
            // 월 제목이 먼저 자리를 받고, 남는 폭을 간격이 채운다(제목이 줄어들 단계를 고를 수 있게).
            .layoutPriority(1)

            Spacer(minLength: TopBarMetrics.minGap)

            HStack(spacing: TopBarMetrics.iconSpacing) {
                navigationButton(systemImage: "magnifyingglass") {
                    isShowingSearch = true
                }
                .accessibilityLabel("검색")
                // 한 열(아이폰)에서는 시트, 2열에서는 오른쪽 패널 보기를 바꾼다(웹 TopBar의 listActive/graphActive).
                navigationButton(systemImage: "chart.bar.xaxis", isActive: isRegularWidth && panelTab == .graph) {
                    if isRegularWidth {
                        panelTab = .graph
                    } else {
                        isShowingGraph = true
                    }
                }
                .accessibilityLabel("그래프")
                navigationButton(systemImage: "list.bullet", isActive: isRegularWidth && panelTab == .month) {
                    if isRegularWidth {
                        panelTab = .month
                    } else {
                        isShowingList = true
                    }
                }
                .accessibilityLabel("목록")
                navigationButton(systemImage: "gearshape") {
                    isShowingSettings = true
                }
                .accessibilityLabel("설정")
                .overlay(alignment: .bottomTrailing) {
                    syncIndicator
                        // 동그라미가 없어 아이콘 오른쪽 아래에 붙도록 안으로 당긴다.
                        .offset(x: -3, y: -5)
                        .allowsHitTesting(false)
                }
            }
            .fixedSize()
        }
        .padding(.leading, TopBarMetrics.leadingPadding)
        .padding(.trailing, TopBarMetrics.trailingPadding)
        .padding(.top, 6)
        .padding(.bottom, MCSpace.xxs)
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
                    .frame(width: FloatingActionMetrics.secondarySize, height: FloatingActionMetrics.secondarySize)
                    .background(Theme.surface, in: Circle())
                    .overlay(Circle().strokeBorder(Theme.floatingEdge, lineWidth: 1))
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
                    .frame(width: FloatingActionMetrics.primarySize, height: FloatingActionMetrics.primarySize)
                    .background(Theme.actionFill, in: Circle())
                    .shadow(color: colorScheme == .dark ? .black.opacity(0.45) : Theme.actionFill.opacity(0.35), radius: 8, y: 6)
                    .contentShape(Circle())
            }
            .accessibilityLabel("내역 추가")
        }
        .padding(.trailing, MCSpace.screen)
        .padding(.bottom, FloatingActionMetrics.bottomPadding)
    }

    /// 상단 아이콘 버튼: 동그라미 없는 아이콘 + 눌림 영역 40×44.
    /// isActive: 2열 배치에서 오른쪽 패널이 이 버튼의 보기를 보여 주는 중 (뒤에 상단 버튼 색 캡슐)
    private func navigationButton(systemImage: String, isActive: Bool = false, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            TopBarIconLabel(systemImage: systemImage, isActive: isActive)
        }
        .accessibilityAddTraits(isActive ? .isSelected : [])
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

/// 떠 있는 버튼 크기. 한 열(아이폰)에서 선택한 날 목록 머리줄이 버튼 높이만큼 자리를 잡는 데도 쓴다.
/// 버튼은 글자 크기(Dynamic Type)와 글꼴 설정에 따라 커지지 않는 고정 크기다.
enum FloatingActionMetrics {
    /// 주 동작 "내역 추가" 원 지름
    static let primarySize: CGFloat = 58
    /// 보조 동작 "영수증" 원 지름
    static let secondarySize: CGFloat = 48
    /// 화면(또는 패널) 아래 끝과 버튼 사이
    static let bottomPadding: CGFloat = 14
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
