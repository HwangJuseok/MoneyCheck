import SwiftUI

public struct SearchView: View {
    @Environment(\.dismiss) private var dismiss
    var viewModel: BudgetViewModel

    @State private var searchQuery: String = ""
    @State private var isCustomDateEnabled: Bool = false
    @State private var startDate: Date = Date().startOfMonth
    @State private var endDate: Date = Date()
    @State private var minAmount: String = ""
    @State private var maxAmount: String = ""
    /// 선택한 카테고리 키 (기본 카테고리 rawValue 또는 "custom:<uuid 소문자>")
    @State private var selectedCategoryKeys: Set<String> = []
    /// 선택한 분류(결제수단) 필터 키 (소문자 uuid 또는 "unassigned")
    @State private var selectedSourceKeys: Set<String> = []

    @State private var searchResults: [Transaction] = []
    @State private var hasSearched: Bool = false
    @State private var transactionToEdit: Transaction?

    public init(viewModel: BudgetViewModel) {
        self.viewModel = viewModel
    }

    public var body: some View {
        NavigationStack {
            ZStack(alignment: .bottom) {
                Theme.background.ignoresSafeArea()

                ScrollView {
                    VStack(spacing: MCSpace.lg) {
                        memoSection
                        dateSection
                        amountSection
                        categorySection
                        if !viewModel.paymentSources.isEmpty {
                            paymentSourceSection
                        }

                        ruleLine
                            .padding(.horizontal, MCSpace.screen)

                        resultsSection

                        Spacer().frame(height: 80)
                    }
                    .padding(.vertical)
                }

                searchButtonBar
            }
            .safeAreaInset(edge: .top, spacing: 0) {
                DetailHeader(title: "필터 및 검색") { dismiss() }
            }
            .sheet(item: $transactionToEdit, onDismiss: { refreshSearchIfNeeded() }) { transaction in
                TransactionFormView(viewModel: viewModel, transactionToEdit: transaction)
            }
            .onChange(of: viewModel.transactions.count) { _, _ in
                // 내역이 추가/삭제되면 지워진 내역을 계속 들고 있지 않도록 결과를 다시 계산합니다.
                refreshSearchIfNeeded()
            }
        }
    }

    // MARK: - Sections

    private func sectionTitle(_ title: String) -> some View {
        Text(title)
            .mcFont(.label)
            .foregroundStyle(Theme.textSecondary)
    }

    /// 1pt 구분선
    private var ruleLine: some View {
        Rectangle()
            .fill(Theme.rule)
            .frame(height: 1)
            .accessibilityHidden(true)
    }

    private var memoSection: some View {
        VStack(alignment: .leading, spacing: MCSpace.xs) {
            sectionTitle("메모 검색")

            HStack(spacing: MCSpace.xs) {
                Image(systemName: "magnifyingglass")
                    .foregroundStyle(Theme.textSecondary)
                    .accessibilityHidden(true)
                TextField(
                    "검색어를 입력하세요(예: 점심, 월급)",
                    text: $searchQuery,
                    prompt: Text("검색어를 입력하세요(예: 점심, 월급)").foregroundStyle(Theme.textSecondary)
                )
                .autocorrectionDisabled()
                .textInputAutocapitalization(.none)
                .mcFont(.body)
                .foregroundStyle(Theme.text)
            }
            .padding(.horizontal, MCSpace.sm)
            .frame(minHeight: 48)
            .mcCard()
        }
        .padding(.horizontal, MCSpace.screen)
    }

    private var dateSection: some View {
        VStack(alignment: .leading, spacing: MCSpace.xs) {
            HStack {
                sectionTitle("날짜 선택")
                Spacer()
                Toggle("", isOn: $isCustomDateEnabled)
                    .labelsHidden()
                    .toggleStyle(SwitchToggleStyle(tint: Theme.accent))
            }

            if isCustomDateEnabled {
                VStack(spacing: MCSpace.sm) {
                    DatePicker("시작일", selection: $startDate, displayedComponents: .date)
                        .environment(\.locale, Locale(identifier: "ko_KR"))
                        .tint(Theme.accent)
                    DatePicker("종료일", selection: $endDate, displayedComponents: .date)
                        .environment(\.locale, Locale(identifier: "ko_KR"))
                        .tint(Theme.accent)
                }
                .mcFont(.body)
                .foregroundStyle(Theme.text)
                .padding(MCSpace.md)
                .mcCard()
                .transition(.opacity.combined(with: .move(edge: .top)))
            } else {
                Text("전체 기간 대상 검색")
                    .mcFont(.caption)
                    .foregroundStyle(Theme.textSecondary)
                    .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading)
                    .padding(.horizontal, MCSpace.md)
                    .mcCard()
            }
        }
        .padding(.horizontal, MCSpace.screen)
        .mcAnimation(.state, value: isCustomDateEnabled)
    }

    private var amountSection: some View {
        VStack(alignment: .leading, spacing: MCSpace.xs) {
            sectionTitle("금액 범위 설정")

            HStack(spacing: MCSpace.xs) {
                amountField(placeholder: "최소 금액", text: $minAmount)
                Text("~")
                    .mcFont(.body)
                    .foregroundStyle(Theme.textSecondary)
                amountField(placeholder: "최대 금액", text: $maxAmount)
            }
        }
        .padding(.horizontal, MCSpace.screen)
    }

    /// 검색에 쓸 카테고리: 기본 카테고리 전체 + 사용자 카테고리(지출·수입 모두)
    private var searchCategories: [ResolvedCategory] {
        let builtIns = CategoryType.allCases.map { ResolvedCategory.builtIn($0) }
        let customs = viewModel.categories.map { viewModel.resolvedCategory(definition: $0) }
        return builtIns + customs
    }

    private var categorySection: some View {
        VStack(alignment: .leading, spacing: MCSpace.xxs) {
            sectionTitle("카테고리 다중 선택")
                .padding(.horizontal, MCSpace.screen)

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: MCSpace.xs) {
                    ForEach(searchCategories) { category in
                        categoryChip(category)
                    }
                }
                .padding(.horizontal, MCSpace.screen)
            }
        }
    }

    private func categoryChip(_ category: ResolvedCategory) -> some View {
        let isSelected = selectedCategoryKeys.contains(category.key)
        return Button {
            if isSelected {
                selectedCategoryKeys.remove(category.key)
            } else {
                selectedCategoryKeys.insert(category.key)
            }
        } label: {
            HStack(spacing: 6) {
                Image(systemName: category.iconName)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(isSelected ? Color.readableOn(category.color) : category.color)
                Text(category.name)
                    .mcFont(.label)
                    .lineLimit(1)
            }
            .padding(.horizontal, MCSpace.sm)
            .padding(.vertical, 6)
            .frame(minHeight: 34)
            .foregroundStyle(isSelected ? Color.readableOn(category.color) : Theme.textSecondary)
            .background(Capsule().fill(isSelected ? category.color : Theme.control))
            .padding(.vertical, 5)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isSelected ? .isSelected : [])
    }

    private var paymentSourceSection: some View {
        VStack(alignment: .leading, spacing: MCSpace.xxs) {
            sectionTitle("분류 다중 선택")
                .padding(.horizontal, MCSpace.screen)

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: MCSpace.xs) {
                    ForEach(viewModel.displayOrderedPaymentSources) { source in
                        sourceChip(
                            title: source.name,
                            key: source.filterKey,
                            dotColor: source.color,
                            activeColor: source.color
                        )
                    }
                    sourceChip(
                        title: "미지정",
                        key: BudgetViewModel.unassignedPaymentSourceKey,
                        dotColor: nil,
                        activeColor: Theme.accent
                    )
                }
                .padding(.horizontal, MCSpace.screen)
            }
        }
    }

    private func sourceChip(title: String, key: String, dotColor: Color?, activeColor: Color) -> some View {
        let isSelected = selectedSourceKeys.contains(key)
        return Button {
            if isSelected {
                selectedSourceKeys.remove(key)
            } else {
                selectedSourceKeys.insert(key)
            }
        } label: {
            HStack(spacing: 6) {
                if let dotColor {
                    Circle()
                        .fill(isSelected ? Color.readableOn(activeColor) : dotColor)
                        .frame(width: 7, height: 7)
                }
                Text(title)
                    .mcFont(.label)
                    .lineLimit(1)
            }
            .padding(.horizontal, MCSpace.sm)
            .padding(.vertical, 6)
            .frame(minHeight: 34)
            .foregroundStyle(isSelected ? Color.readableOn(activeColor) : Theme.textSecondary)
            .background(Capsule().fill(isSelected ? activeColor : Theme.control))
            .padding(.vertical, 5)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isSelected ? .isSelected : [])
    }

    private var searchButtonBar: some View {
        VStack(spacing: 0) {
            ruleLine
            // 주요 버튼: 강조색 채움 48
            Button {
                performSearch()
            } label: {
                HStack(spacing: MCSpace.xs) {
                    Image(systemName: "magnifyingglass")
                        .font(.body.weight(.semibold))
                    Text("조건으로 검색하기")
                        .mcFont(.heading)
                        .fontWeight(.bold)
                }
                .foregroundStyle(Theme.onAccent)
                .frame(maxWidth: .infinity)
                .frame(minHeight: 48)
                .background(Theme.accent, in: RoundedRectangle(cornerRadius: MCRadius.md, style: .continuous))
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .padding(.horizontal, MCSpace.screen)
            .padding(.vertical, MCSpace.sm)
            .background(Theme.background)
        }
    }

    private var resultsSection: some View {
        VStack(alignment: .leading, spacing: MCSpace.xs) {
            Text("검색 결과 (\(searchResults.count)건)")
                .monospacedDigit()
                .mcFont(.heading)
                .foregroundStyle(Theme.text)
                .padding(.horizontal, MCSpace.screen)

            if searchResults.isEmpty {
                MCEmptyState(
                    systemImage: "magnifyingglass",
                    message: hasSearched ? "일치하는 결과가 없습니다." : "원하는 조건으로 검색해 보세요."
                )
                .padding(.horizontal, MCSpace.screen)
                .padding(.vertical, MCSpace.md)
            } else {
                LazyVStack(spacing: 0) {
                    ForEach(searchResults) { transaction in
                        Button {
                            transactionToEdit = transaction
                        } label: {
                            TransactionListRow(transaction: transaction, viewModel: viewModel)
                        }
                        .buttonStyle(.plain)

                        if transaction.id != searchResults.last?.id {
                            // 구분선은 제목 시작 위치부터
                            ruleLine
                                .padding(.leading, TransactionListRow.separatorLeadingInset)
                        }
                    }
                }
                // 메인 화면 내역 목록과 같은 여백
                .padding(.horizontal, MCSpace.screen)
            }
        }
    }

    // MARK: - Search

    private func refreshSearchIfNeeded() {
        guard hasSearched else { return }
        performSearch()
    }

    private func performSearch() {
        hasSearched = true

        let minimum = parsedAmount(minAmount)
        let maximum = parsedAmount(maxAmount)
        let lowercasedQuery = searchQuery.lowercased()
        let categoryKeys = selectedCategoryKeys
        let sourceKeys = selectedSourceKeys

        let filtered = viewModel.transactions.filter { tx in
            // 해석 실패(삭제된 사용자 카테고리 등)는 "기타"로 취급합니다.
            let category = viewModel.resolvedCategory(for: tx)

            if !lowercasedQuery.isEmpty {
                let matchMemo = tx.memo.lowercased().contains(lowercasedQuery)
                let matchCat = category.name.lowercased().contains(lowercasedQuery)
                if !matchMemo && !matchCat {
                    return false
                }
            }

            if isCustomDateEnabled {
                let startOfDay = startDate.startOfDay
                let endOfDay = endDate.endOfDay
                if tx.date < startOfDay || tx.date > endOfDay {
                    return false
                }
            }

            if !categoryKeys.isEmpty && !categoryKeys.contains(category.key) {
                return false
            }

            if !sourceKeys.isEmpty && !sourceKeys.contains(viewModel.paymentSourceKey(for: tx)) {
                return false
            }

            if let minimum, tx.amount < minimum {
                return false
            }

            if let maximum, tx.amount > maximum {
                return false
            }

            return true
        }

        self.searchResults = filtered
    }

    private func amountField(placeholder: String, text: Binding<String>) -> some View {
        TextField(
            placeholder,
            text: text,
            prompt: Text(placeholder).foregroundStyle(Theme.textSecondary)
        )
            .keyboardType(.numberPad)
            .monospacedDigit()
            .mcFont(.body)
            .foregroundStyle(Theme.text)
            .padding(.leading, MCSpace.sm)
            .padding(.trailing, 32)
            .frame(minHeight: 48)
            .mcCard()
            .onChange(of: text.wrappedValue) { _, newValue in
                let digits = newValue.filter(\.isNumber)
                let formatted = Int(digits).map { $0.formatted() } ?? ""
                if formatted != newValue {
                    text.wrappedValue = formatted
                }
            }
            .overlay(alignment: .trailing) {
                Text("원")
                    .mcFont(.caption)
                    .foregroundStyle(Theme.textSecondary)
                    .padding(.trailing, MCSpace.sm)
            }
    }

    private func parsedAmount(_ value: String) -> Double? {
        let digits = value.filter(\.isNumber)
        guard !digits.isEmpty else { return nil }
        return Double(digits)
    }
}
