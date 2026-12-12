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
                Color.appBackground.ignoresSafeArea()

                ScrollView {
                    VStack(spacing: 20) {
                        memoSection
                        dateSection
                        amountSection
                        categorySection
                        if !viewModel.paymentSources.isEmpty {
                            paymentSourceSection
                        }

                        Divider().background(Color.appDivider).padding(.horizontal)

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
            .font(.caption)
            .fontWeight(.bold)
            .foregroundColor(.gray)
    }

    private var memoSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            sectionTitle("메모 검색")

            HStack {
                Image(systemName: "magnifyingglass")
                    .foregroundColor(.gray)
                TextField("검색어를 입력하세요(예: 점심, 월급)", text: $searchQuery)
                    .autocorrectionDisabled()
                    .textInputAutocapitalization(.none)
                    .foregroundColor(.primary)
            }
            .padding()
            .background(Color.appSurface)
            .cornerRadius(12)
        }
        .padding(.horizontal)
    }

    private var dateSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                sectionTitle("날짜 선택")
                Spacer()
                Toggle("", isOn: $isCustomDateEnabled)
                    .labelsHidden()
                    .toggleStyle(SwitchToggleStyle(tint: .blue))
            }

            if isCustomDateEnabled {
                VStack(spacing: 12) {
                    DatePicker("시작일", selection: $startDate, displayedComponents: .date)
                        .environment(\.locale, Locale(identifier: "ko_KR"))
                        .tint(.blue)
                    DatePicker("종료일", selection: $endDate, displayedComponents: .date)
                        .environment(\.locale, Locale(identifier: "ko_KR"))
                        .tint(.blue)
                }
                .padding()
                .background(Color.appSurface)
                .cornerRadius(12)
                .transition(.opacity.combined(with: .move(edge: .top)))
            } else {
                Text("전체 기간 대상 검색")
                    .font(.caption)
                    .foregroundColor(.gray)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding()
                    .background(Color.appSurface)
                    .cornerRadius(12)
            }
        }
        .padding(.horizontal)
        .animation(.easeInOut, value: isCustomDateEnabled)
    }

    private var amountSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            sectionTitle("금액 범위 설정")

            HStack(spacing: 10) {
                amountField(placeholder: "최소 금액", text: $minAmount)
                Text("~")
                    .foregroundColor(.gray)
                amountField(placeholder: "최대 금액", text: $maxAmount)
            }
        }
        .padding(.horizontal)
    }

    /// 검색에 쓸 카테고리: 기본 카테고리 전체 + 사용자 카테고리(지출·수입 모두)
    private var searchCategories: [ResolvedCategory] {
        let builtIns = CategoryType.allCases.map { ResolvedCategory.builtIn($0) }
        let customs = viewModel.categories.map { viewModel.resolvedCategory(definition: $0) }
        return builtIns + customs
    }

    private var categorySection: some View {
        VStack(alignment: .leading, spacing: 8) {
            sectionTitle("카테고리 다중 선택")

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(searchCategories) { category in
                        categoryChip(category)
                    }
                }
                .padding(.horizontal, 4)
            }
        }
        .padding(.horizontal)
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
            HStack(spacing: 4) {
                Image(systemName: category.iconName)
                Text(category.name)
                    .lineLimit(1)
            }
            .font(.caption)
            .fontWeight(.semibold)
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .background(isSelected ? category.color : Color.appSurface)
            .foregroundColor(isSelected ? Color.readableOn(category.color) : .primary)
            .cornerRadius(20)
        }
    }

    private var paymentSourceSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            sectionTitle("분류 다중 선택")

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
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
                        activeColor: Color.gray
                    )
                }
                .padding(.horizontal, 4)
            }
        }
        .padding(.horizontal)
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
            HStack(spacing: 5) {
                if let dotColor {
                    Circle()
                        .fill(isSelected ? Color.readableOn(activeColor) : dotColor)
                        .frame(width: 7, height: 7)
                }
                Text(title)
                    .lineLimit(1)
            }
            .font(.caption)
            .fontWeight(.semibold)
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .background(isSelected ? activeColor : Color.appSurface)
            .foregroundColor(isSelected ? Color.readableOn(activeColor) : .primary)
            .cornerRadius(20)
        }
    }

    private var searchButtonBar: some View {
        VStack(spacing: 0) {
            Divider().background(Color.appDivider)
            Button {
                performSearch()
            } label: {
                HStack {
                    Image(systemName: "magnifyingglass")
                    Text("조건으로 검색하기")
                        .fontWeight(.bold)
                }
                .font(.headline)
                .foregroundColor(.primary)
                .frame(maxWidth: .infinity)
                .frame(height: 52)
                .background(Color.appSurface)
                .cornerRadius(12)
                .padding()
            }
            .background(Color.appBackground)
        }
    }

    private var resultsSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("검색 결과 (\(searchResults.count)건)")
                .font(.subheadline)
                .fontWeight(.bold)
                .foregroundColor(.gray)
                .padding(.horizontal)

            if searchResults.isEmpty {
                VStack(spacing: 8) {
                    Image(systemName: "magnifyingglass.circle")
                        .font(.system(size: 40))
                        .foregroundColor(.gray.opacity(0.5))
                    Text(hasSearched ? "일치하는 결과가 없습니다." : "원하는 조건으로 검색해 보세요.")
                        .font(.caption)
                        .foregroundColor(.gray)
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 40)
            } else {
                LazyVStack(spacing: 12) {
                    ForEach(searchResults) { transaction in
                        Button {
                            transactionToEdit = transaction
                        } label: {
                            TransactionListRow(transaction: transaction, viewModel: viewModel)
                        }
                        .buttonStyle(.plain)
                        .padding(.horizontal)
                        Divider().background(Color.appDivider).padding(.horizontal)
                    }
                }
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
        TextField(placeholder, text: text)
            .keyboardType(.numberPad)
            .font(.subheadline)
            .foregroundColor(.primary)
            .padding(.leading, 12)
            .padding(.trailing, 32)
            .frame(height: 44)
            .background(Color.appSurface)
            .clipShape(RoundedRectangle(cornerRadius: 10))
            .onChange(of: text.wrappedValue) { _, newValue in
                let digits = newValue.filter(\.isNumber)
                let formatted = Int(digits).map { $0.formatted() } ?? ""
                if formatted != newValue {
                    text.wrappedValue = formatted
                }
            }
            .overlay(alignment: .trailing) {
                Text("원")
                    .font(.caption)
                    .foregroundColor(.gray)
                    .padding(.trailing, 12)
            }
    }

    private func parsedAmount(_ value: String) -> Double? {
        let digits = value.filter(\.isNumber)
        guard !digits.isEmpty else { return nil }
        return Double(digits)
    }
}
