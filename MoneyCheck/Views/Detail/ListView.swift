import SwiftUI
import UIKit

public struct ListView: View {
    @Environment(\.dismiss) private var dismiss
    @Bindable var viewModel: BudgetViewModel
    @State private var transactionToEdit: Transaction?

    public init(viewModel: BudgetViewModel) {
        self.viewModel = viewModel
    }

    /// 하루 단위로 묶은 내역
    private struct DaySection: Identifiable {
        let id: Date
        let transactions: [Transaction]
        let netTotal: Double
    }

    private var daySections: [DaySection] {
        let monthTransactions = viewModel.transactions(for: viewModel.currentDate)
        let grouped = Dictionary(grouping: monthTransactions) { $0.date.startOfDay }

        return grouped.keys.sorted(by: >).map { day -> DaySection in
            let dayTransactions = (grouped[day] ?? []).sorted { $0.date > $1.date }
            let net = dayTransactions.reduce(0.0) { (partial: Double, transaction: Transaction) -> Double in
                transaction.type == .income ? partial + transaction.amount : partial - transaction.amount
            }
            return DaySection(id: day, transactions: dayTransactions, netTotal: net)
        }
    }

    public var body: some View {
        NavigationStack {
            ZStack {
                Color.appBackground.ignoresSafeArea()

                VStack(spacing: 0) {
                    monthSelectorHeader
                    listContent
                }
            }
            .sheet(item: $transactionToEdit) { transaction in
                TransactionFormView(viewModel: viewModel, transactionToEdit: transaction)
            }
        }
    }

    @ViewBuilder
    private var listContent: some View {
        let sections = daySections

        if sections.isEmpty {
            Text("작성된 내역이 없어요")
                .font(.subheadline)
                .foregroundColor(.appSecondary)
                .frame(maxHeight: .infinity)
        } else {
            List {
                ForEach(sections) { section in
                    Section {
                        ForEach(section.transactions) { transaction in
                            transactionRow(transaction)
                        }
                    } header: {
                        sectionHeader(section)
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .background(Color.appBackground)
            .listStyle(.plain)
        }
    }

    private func transactionRow(_ transaction: Transaction) -> some View {
        Button {
            transactionToEdit = transaction
        } label: {
            TransactionListRow(transaction: transaction, viewModel: viewModel)
        }
        .buttonStyle(.plain)
        .listRowBackground(Color.appBackground)
        .swipeActions(edge: .trailing, allowsFullSwipe: true) {
            Button(role: .destructive) {
                viewModel.deleteTransaction(transaction)
            } label: {
                Label("삭제", systemImage: "trash")
            }
        }
    }

    private func sectionHeader(_ section: DaySection) -> some View {
        HStack {
            Text(section.id.koreanDayHeaderString)
                .font(.system(size: 13, weight: .semibold))
                .foregroundColor(.appSecondary)

            Spacer()

            Text(signedAmountString(section.netTotal))
                .font(.system(size: 13, weight: .semibold))
                .foregroundColor(section.netTotal >= 0 ? TransactionType.income.color : TransactionType.expense.color)
        }
        .padding(.horizontal, 4)
        .padding(.vertical, 4)
        .frame(maxWidth: .infinity)
        .background(Color.appBackground)
    }

    private func signedAmountString(_ value: Double) -> String {
        let sign = value >= 0 ? "+" : "-"
        return "\(sign)\(Int(abs(value)).formatted())원"
    }

    private var monthSelectorHeader: some View {
        HStack {
            CircularBackButton {
                dismiss()
            }

            Spacer()

            HStack(spacing: 12) {
                Button {
                    changeMonth(by: -1)
                } label: {
                    Image(systemName: "chevron.left")
                        .font(.system(size: 12, weight: .bold))
                        .foregroundColor(.secondary)
                }
                .accessibilityLabel("이전 달")

                Text(viewModel.currentDate.koreanYearMonthString)
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundColor(.primary)

                Button {
                    changeMonth(by: 1)
                } label: {
                    Image(systemName: "chevron.right")
                        .font(.system(size: 12, weight: .bold))
                        .foregroundColor(.secondary)
                }
                .accessibilityLabel("다음 달")
            }

            Spacer()
            Color.clear.frame(width: 36, height: 36)
        }
        .padding(.horizontal, 16)
        .padding(.top, 12)
        .padding(.bottom, 10)
        .background(Color.appBackground)
    }

    private func changeMonth(by amount: Int) {
        if let nextMonth = Calendar.current.date(byAdding: .month, value: amount, to: viewModel.currentDate) {
            viewModel.currentDate = nextMonth
        }
    }
}

public struct TransactionListRow: View {
    var transaction: Transaction
    /// 사용자 카테고리·결제수단을 표시하려면 전달합니다. nil이면 기본 카테고리만 표시합니다.
    var viewModel: BudgetViewModel?

    public init(transaction: Transaction, viewModel: BudgetViewModel? = nil) {
        self.transaction = transaction
        self.viewModel = viewModel
    }

    public var body: some View {
        HStack(spacing: 12) {
            ResolvedCategoryIcon(category: category, size: 44)
            titleColumn
            Spacer()
            amountColumn
        }
        .padding(.vertical, 8)
        .padding(.horizontal, 12)
        .background(Color.clear)
        .contentShape(Rectangle())
    }

    /// 표시할 카테고리 (해석 실패 시 "기타")
    private var category: ResolvedCategory {
        if let viewModel {
            return viewModel.resolvedCategory(for: transaction)
        }
        return ResolvedCategory.builtIn(transaction.category)
    }

    /// 지정된 결제수단 (미지정이거나 삭제된 결제수단이면 nil)
    private var paymentSource: PaymentSource? {
        viewModel?.paymentSource(for: transaction)
    }

    private var titleColumn: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 6) {
                Text(category.name)
                    .font(.subheadline)
                    .fontWeight(.bold)
                    .foregroundColor(.primary)
                    .lineLimit(1)

                if transaction.isRecurring {
                    badge("반복", color: .emerald)
                }

                if transaction.type == .fixedExpense {
                    badge("고정", color: TransactionType.fixedExpense.color)
                }
            }

            HStack(spacing: 6) {
                if let source = paymentSource {
                    paymentSourceBadge(source)
                }

                Text(transaction.memo.isEmpty ? "메모 없음" : transaction.memo)
                    .font(.caption)
                    .foregroundColor(.gray)
                    .lineLimit(1)
            }
        }
    }

    private var amountColumn: some View {
        VStack(alignment: .trailing, spacing: 4) {
            Text(amountText)
                .font(.subheadline)
                .fontWeight(.bold)
                .foregroundColor(transaction.type.color)

            Text(transaction.date.shortMonthDayString)
                .font(.system(size: 10))
                .foregroundColor(.gray)
        }
    }

    private var amountText: String {
        let sign = transaction.type == .income ? "+" : "-"
        return "\(sign)\(Int(transaction.amount).formatted())원"
    }

    private func badge(_ title: String, color: Color) -> some View {
        Text(title)
            .font(.system(size: 9, weight: .semibold))
            .foregroundColor(color)
            .padding(.horizontal, 4)
            .padding(.vertical, 1)
            .background(color.opacity(0.12))
            .cornerRadius(4)
    }

    private func paymentSourceBadge(_ source: PaymentSource) -> some View {
        HStack(spacing: 3) {
            Circle()
                .fill(source.color)
                .frame(width: 6, height: 6)
            Text(source.name)
                .font(.system(size: 10, weight: .semibold))
                .foregroundColor(.appSecondary)
                .lineLimit(1)
        }
        .padding(.horizontal, 5)
        .padding(.vertical, 1)
        .background(
            Capsule()
                .fill(source.color.opacity(0.14))
        )
        .fixedSize()
    }
}

/// 해석된 카테고리 아이콘: 사진이 있으면 원형 사진, 없으면 원 배경 위 SF Symbol
public struct ResolvedCategoryIcon: View {
    let category: ResolvedCategory
    let size: CGFloat
    /// true면 카테고리 색으로 채운 원 + 흰색 아이콘 (선택 상태)
    let isSelected: Bool

    public init(category: ResolvedCategory, size: CGFloat = 44, isSelected: Bool = false) {
        self.category = category
        self.size = size
        self.isSelected = isSelected
    }

    public var body: some View {
        if let data = category.photoData, let image = UIImage(data: data) {
            Image(uiImage: image)
                .resizable()
                .scaledToFill()
                .frame(width: size, height: size)
                .clipShape(Circle())
                .overlay(
                    Circle()
                        .stroke(category.color, lineWidth: isSelected ? 3 : 0)
                )
        } else {
            ZStack {
                Circle()
                    .fill(isSelected ? category.color : category.color.opacity(0.12))
                    .frame(width: size, height: size)

                Image(systemName: category.iconName)
                    .font(.system(size: size * 0.42))
                    .foregroundColor(isSelected ? .white : category.color)
            }
        }
    }
}
