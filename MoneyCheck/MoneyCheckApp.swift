import SwiftUI
import SwiftData
import Observation

@main
struct MoneyCheckApp: App {
    private let modelContainer: ModelContainer
    @State private var viewModel: BudgetViewModel
    @StateObject private var themeManager: ThemeManager
    /// Supabase 로그인 / 동기화 (서버 설정이 없으면 notConfigured 상태로 아무 요청도 하지 않음)
    @State private var authService: AuthService
    @State private var syncService: SyncService
    @Environment(\.scenePhase) private var scenePhase

    init() {
        do {
            let container = try ModelContainer(for:
                Transaction.self,
                MonthlyConfig.self,
                UserSettings.self,
                CategoryDefinition.self,
                SavingsAccount.self,
                PaymentSource.self,
                PendingDeletion.self,
                PaymentGroup.self,
                GroupBudget.self,
                HouseholdSetting.self
            )
            modelContainer = container
            let initialViewModel = BudgetViewModel(modelContext: container.mainContext)
            // 글자 스타일 + 숫자 글꼴 → '글꼴' 하나로 (한 번만, ThemeManager를 만들기 전에)
            initialViewModel.migrateMergedFontIfNeeded()
            let auth = AuthService()
            let sync = SyncService(viewModel: initialViewModel, auth: auth)
            initialViewModel.onLocalChange = { [weak sync] in
                sync?.scheduleSyncSoon()
            }
            _viewModel = State(initialValue: initialViewModel)
            _authService = State(initialValue: auth)
            _syncService = State(initialValue: sync)
            _themeManager = StateObject(wrappedValue: ThemeManager(theme: initialViewModel.theme, fontName: initialViewModel.userSettings?.fontName ?? AppFontStyle.defaultStyle.rawValue))
        } catch {
            fatalError("SwiftData 컨테이너를 생성할 수 없습니다: \(error)")
        }
    }

    var body: some Scene {
        WindowGroup {
            MainView(viewModel: viewModel)
                .preferredColorScheme(viewModel.resolvedColorScheme)
                .font(viewModel.appFont)
                .environmentObject(themeManager)
                .environment(authService)
                .environment(syncService)
                .onChange(of: scenePhase, initial: true) { _, phase in
                    syncService.scenePhaseChanged(phase)
                }
        }
        .modelContainer(modelContainer)
    }
}
