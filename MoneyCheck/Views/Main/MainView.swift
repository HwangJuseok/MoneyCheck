import SwiftUI
import Observation

public struct MainView: View {
    @Bindable private var viewModel: BudgetViewModel
    @EnvironmentObject private var themeManager: ThemeManager
    @Environment(AuthService.self) private var auth
    @Environment(SyncService.self) private var sync

    @State private var isShowingAddTransaction = false
    @State private var isShowingOCRImport = false
    @State private var isShowingList = false
    @State private var isShowingGraph = false
    @State private var isShowingSearch = false
    @State private var isShowingSettings = false
    @State private var isShowingGroupManagement = false
    @State private var isShowingMonthPicker = false
    @State private var transactionToEdit: Transaction?

    public init(viewModel: BudgetViewModel) {
        self.viewModel = viewModel
    }

    public var body: some View {
        NavigationStack {
            ZStack(alignment: .bottomTrailing) {
                Color.appBackground
                    .ignoresSafeArea()

                // 화면 전체가 스크롤됩니다. 작은 아이폰(SE 등)에서 달력 아래 내역 목록이 높이 0으로 눌려
                // 보이지 않던 문제를 막습니다. 내용이 화면에 다 들어가면 스크롤(바운스)하지 않습니다.
                ScrollView(.vertical) {
                    VStack(spacing: 8) {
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
                        selectedDateTransactions
                    }
                    .frame(maxWidth: .infinity, alignment: .top)
                    // 떠 있는 버튼(높이 58 + 아래 여백 14)이 마지막 내역을 가리지 않게 합니다.
                    .padding(.bottom, 88)
                }
                .scrollBounceBehavior(.basedOnSize)

                floatingActions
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

    private var topAppBar: some View {
        HStack {
            HStack(spacing: 10) {
                navigationButton(systemImage: "list.bullet") {
                    isShowingList = true
                }
                navigationButton(systemImage: "chart.bar.xaxis") {
                    isShowingGraph = true
                }
            }

            Spacer()

            HStack(spacing: 8) {
                Button {
                    changeMonth(by: -1)
                } label: {
                    Image(systemName: "chevron.left")
                        .font(.system(size: 12, weight: .bold))
                        .foregroundStyle(.secondary)
                }
                .accessibilityLabel("이전 달")

                Button {
                    isShowingMonthPicker = true
                } label: {
                    Text(monthTitle)
                        .font(.system(size: 18, weight: .semibold))
                        .foregroundStyle(.primary)
                        .frame(minWidth: 42)
                }
                .buttonStyle(.plain)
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
                    Image(systemName: "chevron.right")
                        .font(.system(size: 12, weight: .bold))
                        .foregroundStyle(.secondary)
                }
                .accessibilityLabel("다음 달")
            }

            Spacer()

            HStack(spacing: 10) {
                navigationButton(systemImage: "magnifyingglass") {
                    isShowingSearch = true
                }
                navigationButton(systemImage: "gearshape") {
                    isShowingSettings = true
                }
                .overlay(alignment: .bottomTrailing) {
                    syncIndicator
                        .offset(x: 3, y: 3)
                        .allowsHitTesting(false)
                }
            }
        }
        .padding(.horizontal, 16)
        .padding(.top, 10)
        .padding(.bottom, 8)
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
                    .background(Circle().fill(Color.appBackground))
                    .accessibilityLabel("동기화 중")
            case .offline, .error:
                Image(systemName: "exclamationmark.icloud.fill")
                    .font(.system(size: 10, weight: .semibold))
                    .foregroundStyle(.secondary)
                    .frame(width: 16, height: 16)
                    .background(Circle().fill(Color.appBackground))
                    .accessibilityLabel("동기화 안 됨")
            default:
                EmptyView()
            }
        }
    }

    private var selectedDateTransactions: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text("선택한 날짜")
                        .font(.caption)
                        .foregroundColor(.gray)
                    Text(viewModel.selectedDate.koreanDateAndWeekdayString)
                        .font(.headline)
                }

                Spacer()

                Text("\(selectedTransactions.count)건")
                    .font(.subheadline)
                    .fontWeight(.semibold)
                    .foregroundColor(.gray)
            }

            if selectedTransactions.isEmpty {
                Text(emptyMessage)
                    .font(.subheadline)
                    .foregroundColor(.gray)
                    .frame(maxWidth: .infinity, minHeight: 72)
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
                            Divider().background(Color.appDivider)
                        }
                    }
                }
            }
        }
        .padding(.horizontal, 16)
        .padding(.top, 12)
        .frame(maxWidth: .infinity, alignment: .topLeading)
    }

    private var floatingActions: some View {
        HStack(alignment: .bottom, spacing: 12) {
            Button {
                isShowingOCRImport = true
            } label: {
                Image(systemName: "doc.text.viewfinder")
                    .font(.system(size: 22, weight: .bold))
                    .foregroundColor(.white)
                    .frame(width: 56, height: 56)
                    .background(Theme.accentColor)
                    .clipShape(Circle())
                    .shadow(color: .black.opacity(0.3), radius: 8, y: 4)
            }
            .accessibilityLabel("영수증 OCR 가져오기")

            Button {
                isShowingAddTransaction = true
            } label: {
                Image(systemName: "pencil")
                    .font(.system(size: 21, weight: .semibold))
                    .foregroundColor(Theme.primaryTextColor)
                    .frame(width: 58, height: 58)
                    .background(Color.appSurface)
                    .clipShape(Circle())
                    .shadow(color: .black.opacity(0.3), radius: 8, y: 4)
            }
            .accessibilityLabel("내역 추가")
        }
        .padding(.trailing, 16)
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
        return "등록된 내역이 없습니다."
    }

    /// 선택한 날짜의 내역 (지금 탭의 분류 필터 적용)
    private var selectedTransactions: [Transaction] {
        viewModel.transactions(on: viewModel.selectedDate, scope: .filtered)
            .sorted { $0.date < $1.date }
    }

    private func navigationButton(systemImage: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: systemImage)
                .font(.system(size: 15, weight: .semibold))
                .foregroundColor(.primary)
                .frame(width: 38, height: 38)
                .background(Color.appSurface)
                .clipShape(Circle())
        }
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
        withAnimation(.easeInOut(duration: 0.28)) {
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
            withAnimation(.easeInOut(duration: 0.28)) {
                viewModel.currentDate = newDate
            }
        }
    }
}