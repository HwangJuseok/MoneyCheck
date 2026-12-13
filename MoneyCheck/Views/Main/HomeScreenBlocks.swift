import SwiftUI

// 메인 화면 왼쪽(또는 한 열) 기둥을 블록으로 나눈 것. 메인 화면과 설정의 "첫 화면 구성" 미리보기가 같은 뷰를 쓴다.
// 블록: [색 판: 위쪽 막대, 그룹 캡슐, (요약이 맨 앞이면) 요약] → 순서대로 요약 / 결제수단 칩 + 달력 / 선택한 날 목록.
// 요약이 맨 앞이 아니면 그 자리에 상단 색상으로 칠한 요약 띠(직각, 화면 폭)가 놓인다(의뢰인 요청: 달력 먼저에서도 색 유지).

/// 메인 화면 기둥 (위 판 + 순서대로 놓은 블록)
struct HomeColumnView<TopBar: View>: View {
    var viewModel: BudgetViewModel
    let order: [HomeBlock]
    let visibility: HomeVisibility
    let isWeeklyLayout: Bool
    @Binding var isWeekExpanded: Bool
    let panelStyle: HeaderPanelStyle
    /// 판 바탕을 상태 표시줄 밑까지 위로 늘리는지 (한 열 메인 화면)
    let extendsPanelUpward: Bool
    /// 판 위 바깥 여백 (2열에서 오른쪽 패널과 위를 맞춤)
    let panelTopGap: CGFloat
    /// 선택한 날 목록을 이 기둥에 넣는지 (2열에서는 오른쪽 패널에 있으므로 false)
    let includesDayList: Bool
    let onManageGroups: () -> Void
    let onSelectTransaction: (Transaction) -> Void
    @ViewBuilder let topBar: () -> TopBar

    /// 판 바탕을 위로 늘리는 길이 (상태 표시줄 + 당김 여유)
    static var panelOverscroll: CGFloat { 800 }

    private var summaryInPanel: Bool {
        order.first == .summary
    }

    /// 위 판 뒤에 놓을 블록 (판 안에 들어간 요약, 다른 곳에 있는 목록은 뺀다)
    private var blocksAfterPanel: [HomeBlock] {
        order.filter { block in
            if block == .summary && summaryInPanel { return false }
            if block == .dayList && !includesDayList { return false }
            return true
        }
    }

    var body: some View {
        VStack(spacing: 8) {
            headerPanel
                .padding(.bottom, 6)
            ForEach(blocksAfterPanel) { block in
                blockView(block)
            }
        }
    }

    @ViewBuilder
    private func blockView(_ block: HomeBlock) -> some View {
        switch block {
        case .summary:
            summaryBand
        case .calendar:
            calendarBlock
        case .dayList:
            SelectedDayListView(viewModel: viewModel, inCard: true, onSelect: onSelectTransaction)
        }
    }

    // MARK: - 위 판 (시안 D: 상단 색상으로 칠한 판 하나)

    /// 상태 표시줄 아래부터 이어지는 색 판. 모서리를 둥글리지 않고 그림자도 없이 색으로만 아래와 나눈다
    /// (의뢰인 요청, 시안 D의 26pt 둥근 아래 모서리를 뺌).
    /// 바탕만 위쪽 안전 영역(상태 표시줄) 밑까지 칠한다. 위로 당겨도(바운스) 같은 색이 보이도록 넉넉히 위로 늘린다.
    /// 2열(아이패드)에서는 왼쪽 열 폭의 네모 판으로, 상태 표시줄 아래에서 시작한다(오른쪽 패널과 위를 맞춤).
    /// 그룹을 쓰면 상단 바 아래에 그룹 캡슐 스위치를 둔다(그룹 선택 변형 1안). 요약이 맨 앞이면 판이 요약까지 늘어난다.
    private var headerPanel: some View {
        VStack(spacing: 0) {
            topBar()
            if !viewModel.paymentGroups.isEmpty {
                GroupTabBar(viewModel: viewModel, onManageGroups: onManageGroups)
                    .padding(.top, 6)
            }
            if summaryInPanel {
                DashboardView(viewModel: viewModel, visibility: visibility, detached: false)
                    .padding(.horizontal, MCSpace.screen)
                    .padding(.top, viewModel.paymentGroups.isEmpty ? 10 : 12)
            }
        }
        .padding(.bottom, summaryInPanel ? MCSpace.lg : MCSpace.sm)
        .environment(\.headerPanelStyle, panelStyle)
        .background(alignment: .bottom) {
            Rectangle()
                .fill(panelStyle.background)
                .padding(.top, extendsPanelUpward ? -Self.panelOverscroll : 0)
                .accessibilityHidden(true)
        }
        .padding(.top, panelTopGap)
    }

    /// 맨 위가 아닌 자리의 요약: 위 판과 같은 상단 색상으로 칠한 직각 띠(화면 폭)
    private var summaryBand: some View {
        DashboardView(viewModel: viewModel, visibility: visibility, detached: true)
            .padding(.horizontal, MCSpace.screen)
            .padding(.top, MCSpace.md)
            .padding(.bottom, MCSpace.lg)
            .frame(maxWidth: .infinity, alignment: .leading)
            .environment(\.headerPanelStyle, panelStyle)
            .background {
                Rectangle()
                    .fill(panelStyle.background)
                    .accessibilityHidden(true)
            }
            .padding(.vertical, 4)
    }

    /// 결제수단 칩(켠 경우) + 달력. 칩은 늘 달력 바로 위에 붙어 다닌다.
    private var calendarBlock: some View {
        VStack(spacing: 8) {
            if showsFilterBar {
                PaymentSourceFilterBar(viewModel: viewModel)
            }
            CustomCalendarView(
                viewModel: viewModel,
                showsAmounts: visibility.dayAmounts,
                showsSpendCircles: visibility.spendCircles,
                isWeeklyLayout: isWeeklyLayout,
                isWeekExpanded: $isWeekExpanded
            )
        }
    }

    /// 분류 칩 바 표시: 첫 화면 구성에서 켰을 때만. [전체] 탭은 분류가 있을 때만, 그룹 탭은 항상(분류가 없으면 안내 문구)
    private var showsFilterBar: Bool {
        visibility.sourceChips && (viewModel.selectedPaymentGroup != nil || !viewModel.paymentSources.isEmpty)
    }
}

// MARK: - 선택한 날 목록

/// 선택한 날 목록. 한 열(아이폰)에서는 바탕 위 흰 묶음(반경 18)으로, 2열에서는 오른쪽 패널 안에 그대로 그린다.
struct SelectedDayListView: View {
    var viewModel: BudgetViewModel
    let inCard: Bool
    let onSelect: (Transaction) -> Void

    var body: some View {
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
            // 한 열(아이폰)에서는 떠 있는 버튼이 화면 오른쪽 아래에 있어, 목록이 화면 맨 아래에 걸리면 첫 내역의 금액을 가린다.
            // 머리줄이 큰 버튼 높이만큼 자리를 잡아, 스크롤하지 않은 상태에서 첫 내역이 버튼 아래에서 시작하게 한다.
            // 글자는 위쪽 왼쪽 그대로, 글자가 커져 이보다 높아지면 글자 높이를 따른다. 2열은 버튼이 패널 안에 따로 있어 그대로.
            .frame(minHeight: inCard ? FloatingActionMetrics.primarySize : nil, alignment: .topLeading)
            .padding(.horizontal, inCard ? MCSpace.xxs : 0)
            .padding(.top, inCard ? MCSpace.xs : 0)

            if selectedTransactions.isEmpty {
                emptyState
            } else {
                // 바깥 화면이 스크롤되므로 목록은 모든 행을 그대로 보여 줍니다.
                LazyVStack(spacing: 0) {
                    ForEach(selectedTransactions) { transaction in
                        Button {
                            onSelect(transaction)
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
}

// MARK: - 미리보기 (설정)

/// 설정 화면의 첫 화면 미리보기: 실제 메인 화면 블록을 아이폰 폭(390)으로 그려 줄인 것.
/// 지금 테마·화면 모드·상단 색상·글꼴·배치·스위치와 이번 달 실제 데이터를 그대로 쓰고, 눌리지 않는다.
/// cropHeight를 주면 위쪽만 잘라 보여 준다(상단 색상 화면). VoiceOver에는 한 줄 설명만 읽힌다.
struct HomeScreenPreview: View {
    var viewModel: BudgetViewModel
    /// nil이면 저장된 첫 화면 구성을 그대로 쓴다
    var order: [HomeBlock]? = nil
    var visibility: HomeVisibility? = nil
    var isWeeklyLayout: Bool? = nil
    /// 보여 줄 높이 (기준 폭 390 기준). 기본은 아이폰 한 화면.
    var cropHeight: CGFloat = 780
    /// 화면에 그릴 폭
    var displayWidth: CGFloat = 220
    /// 둥근 기기 모양 테두리를 그리는지
    var showsDeviceFrame = true
    var accessibilitySummary: String = "첫 화면 미리보기"

    private var prefs = HomeLayoutPrefs()
    @AppStorage(HeaderColor.storageKey) private var headerColorRaw = HeaderColor.defaultValue.rawValue
    @Environment(\.colorScheme) private var colorScheme

    init(viewModel: BudgetViewModel, order: [HomeBlock]? = nil, visibility: HomeVisibility? = nil, isWeeklyLayout: Bool? = nil,
         cropHeight: CGFloat = 780, displayWidth: CGFloat = 220, showsDeviceFrame: Bool = true,
         accessibilitySummary: String = "첫 화면 미리보기") {
        self.viewModel = viewModel
        self.order = order
        self.visibility = visibility
        self.isWeeklyLayout = isWeeklyLayout
        self.cropHeight = cropHeight
        self.displayWidth = displayWidth
        self.showsDeviceFrame = showsDeviceFrame
        self.accessibilitySummary = accessibilitySummary
    }

    /// 미리보기를 그리는 기준 폭 (아이폰 한 열)
    static let baseWidth: CGFloat = 390

    var body: some View {
        let scale = displayWidth / Self.baseWidth
        let resolvedVisibility = visibility ?? prefs.visibility(yearlyTotal: viewModel.userSettings?.showYearlyTotal ?? true)
        let radius: CGFloat = showsDeviceFrame ? 34 : 0
        ZStack(alignment: .top) {
            Theme.background
            HomeColumnView(
                viewModel: viewModel,
                order: order ?? prefs.order,
                visibility: resolvedVisibility,
                isWeeklyLayout: isWeeklyLayout ?? prefs.layout.isWeekly,
                isWeekExpanded: .constant(false),
                panelStyle: HeaderPanelStyle(HeaderColor(storedValue: headerColorRaw), scheme: colorScheme),
                extendsPanelUpward: false,
                panelTopGap: 0,
                includesDayList: true,
                onManageGroups: {},
                onSelectTransaction: { _ in },
                topBar: { HomePreviewTopBar(viewModel: viewModel) }
            )
            .frame(width: Self.baseWidth, alignment: .top)
            .fixedSize(horizontal: false, vertical: true)
        }
        .frame(width: Self.baseWidth, height: cropHeight, alignment: .top)
        // 미리보기는 기기 글자 크기와 무관하게 기본 크기로 그린다(줄인 그림이라 키워도 읽히지 않음).
        .environment(\.dynamicTypeSize, .large)
        .clipShape(RoundedRectangle(cornerRadius: radius, style: .continuous))
        .scaleEffect(scale, anchor: .topLeading)
        .frame(width: displayWidth, height: cropHeight * scale, alignment: .topLeading)
        .overlay {
            if showsDeviceFrame {
                RoundedRectangle(cornerRadius: radius * scale, style: .continuous)
                    .strokeBorder(Theme.ruleStrong.opacity(0.6), lineWidth: 1)
            }
        }
        .allowsHitTesting(false)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(accessibilitySummary)
    }
}

/// 미리보기용 위쪽 막대: 메인 화면 상단 바와 같은 모양(‹ 12월 ⌄ › / 검색·그래프·목록·설정), 눌리지 않음
struct HomePreviewTopBar: View {
    var viewModel: BudgetViewModel

    var body: some View {
        HStack(spacing: 0) {
            HStack(spacing: 0) {
                TopBarMonthArrow(systemImage: "chevron.left")
                TopBarMonthTitle(date: viewModel.currentDate)
                TopBarMonthArrow(systemImage: "chevron.right")
            }
            .layoutPriority(1)
            Spacer(minLength: TopBarMetrics.minGap)
            HStack(spacing: TopBarMetrics.iconSpacing) {
                TopBarIconLabel(systemImage: "magnifyingglass")
                TopBarIconLabel(systemImage: "chart.bar.xaxis")
                TopBarIconLabel(systemImage: "list.bullet")
                TopBarIconLabel(systemImage: "gearshape")
            }
            .fixedSize()
        }
        .padding(.leading, TopBarMetrics.leadingPadding)
        .padding(.trailing, TopBarMetrics.trailingPadding)
        // 상태 표시줄 자리
        .padding(.top, 18)
        .padding(.bottom, MCSpace.xxs)
    }
}

// MARK: - 상단 바 부품 (메인 화면과 첫 화면 구성 미리보기가 같이 쓴다)

/// 상단 바 1안 "아이콘만": 왼쪽에 ‹ 12월 ⌄ ›, 오른쪽에 동그라미 없는 아이콘 4개(검색·그래프·목록·설정).
enum TopBarMetrics {
    /// 이전/다음 달 화살표 눌림 폭 (높이는 44)
    static let arrowWidth: CGFloat = 32
    /// 오른쪽 아이콘 눌림 폭 (높이는 44)
    static let iconWidth: CGFloat = 40
    static let iconSpacing: CGFloat = 4
    /// 월 이동과 아이콘 묶음 사이 최소 간격
    static let minGap: CGFloat = MCSpace.xs
    /// 왼쪽 화살표 모양이 화면 여백(16) 근처에 오도록 눌림 영역 여유만큼 줄인다.
    static let leadingPadding: CGFloat = MCSpace.screen - 8
    /// 마지막 아이콘 모양이 화면 여백(16) 근처에 오도록 눌림 영역 여유만큼 줄인다.
    static let trailingPadding: CGFloat = MCSpace.screen - 4
}

/// 상단 바 오른쪽 아이콘: 동그라미 없이 판 글자색 아이콘(22) + 눌림 영역 40×44.
/// isActive(2열에서 오른쪽 패널이 이 보기를 보여 주는 중)면 뒤에 상단 버튼 색 캡슐을 옅게 깐다.
struct TopBarIconLabel: View {
    let systemImage: String
    var isActive: Bool = false
    @Environment(\.headerPanelStyle) private var panelStyle

    var body: some View {
        Image(systemName: systemImage)
            .font(.title2.weight(.medium))
            .foregroundStyle(panelStyle?.text ?? Theme.text)
            // 눌림 폭이 고정이라 아이콘이 밖으로 커지지 않게 막는다.
            .dynamicTypeSize(...DynamicTypeSize.xxLarge)
            .frame(width: TopBarMetrics.iconWidth, height: MCSpace.minTap)
            .background {
                if isActive {
                    Capsule()
                        .fill(panelStyle?.button ?? Theme.control)
                        .frame(height: 34)
                }
            }
            .contentShape(Rectangle())
    }
}

/// 이전/다음 달 작은 화살표 모양 (눌림 영역 32×44). 버튼은 쓰는 쪽에서 감싼다.
struct TopBarMonthArrow: View {
    let systemImage: String
    @Environment(\.headerPanelStyle) private var panelStyle

    var body: some View {
        Image(systemName: systemImage)
            .font(.body.weight(.semibold))
            .foregroundStyle(panelStyle?.label ?? Theme.textSecondary)
            .dynamicTypeSize(...DynamicTypeSize.xxLarge)
            .frame(width: TopBarMetrics.arrowWidth, height: MCSpace.minTap)
            .contentShape(Rectangle())
    }
}

/// 상단 월 제목 "12월 ⌄" (큰 글자 26, 아주 굵게, 숫자 글꼴). 버튼은 쓰는 쪽에서 감싼다.
/// 다른 해("2025년 12월")이거나 화면이 좁으면(아이폰 SE, 큰 글자, 아이패드 좁은 왼쪽 열) 차례로
/// 20으로 줄임 → (다른 해) 연도를 작은 글자로 월 위에 올림 → 장식 ⌄를 뺌. 줄여서 "20…"처럼 잘리지 않게 한다.
struct TopBarMonthTitle: View {
    let date: Date
    @Environment(\.headerPanelStyle) private var panelStyle

    static let largeSize: CGFloat = 26
    static let compactSize: CGFloat = 20

    /// 올해면 "M월", 다른 해면 "yyyy년 M월"
    static func title(for date: Date) -> String {
        date.year == Date().year ? "\(date.month)월" : "\(date.year)년 \(date.month)월"
    }

    var body: some View {
        let isOtherYear = date.year != Date().year
        let full = Self.title(for: date)
        Group {
            if isOtherYear {
                ViewThatFits(in: .horizontal) {
                    oneLine(full, size: Self.largeSize, showsChevron: true)
                    oneLine(full, size: Self.compactSize, showsChevron: true)
                    stacked(showsChevron: true)
                    stacked(showsChevron: false)
                }
            } else {
                ViewThatFits(in: .horizontal) {
                    oneLine(full, size: Self.largeSize, showsChevron: true)
                    oneLine(full, size: Self.compactSize, showsChevron: true)
                    oneLine(full, size: Self.compactSize, showsChevron: false)
                }
            }
        }
        // 상단 바는 시스템 내비게이션 바처럼 접근성 1단계까지만 커진다(좁은 화면에서 잘림 방지).
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
        .padding(.horizontal, 2)
        .frame(minWidth: 42, minHeight: MCSpace.minTap)
        .contentShape(Rectangle())
    }

    private func oneLine(_ title: String, size: CGFloat, showsChevron: Bool) -> some View {
        HStack(spacing: 3) {
            titleText(title, size: size)
            if showsChevron {
                chevron
            }
        }
    }

    private func stacked(showsChevron: Bool) -> some View {
        HStack(spacing: 3) {
            VStack(alignment: .leading, spacing: 0) {
                MCNumberedText("\(date.year)년", role: .caption)
                    .foregroundStyle(panelStyle?.label ?? Theme.textSecondary)
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
                titleText("\(date.month)월", size: 22)
            }
            if showsChevron {
                chevron
            }
        }
    }

    private func titleText(_ title: String, size: CGFloat) -> some View {
        MCNumberedText(title, role: .title, numberSize: size, numberWeight: .heavy, unitsWithNumber: true)
            .foregroundStyle(panelStyle?.text ?? Theme.text)
            .lineLimit(1)
            .minimumScaleFactor(0.6)
    }

    /// 누르면 연·월 팝업이 뜬다는 장식 표시 (읽어 주지 않음)
    private var chevron: some View {
        Image(systemName: "chevron.down")
            .font(.footnote.weight(.bold))
            .foregroundStyle(panelStyle?.text ?? Theme.text)
            // 장식이라 큰 글자에서 제목 자리를 뺏지 않게 키우는 한도를 둔다
            .dynamicTypeSize(...DynamicTypeSize.xxLarge)
            .accessibilityHidden(true)
    }
}
