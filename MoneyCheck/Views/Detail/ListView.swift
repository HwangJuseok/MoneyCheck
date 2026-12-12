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

    /// 행 좌우 안쪽 여백
    public static let horizontalPadding: CGFloat = MCSpace.sm
    /// 카테고리 원 지름
    public static let iconSize: CGFloat = 44
    /// 원과 제목 사이 간격
    public static let iconSpacing: CGFloat = MCSpace.sm
    /// 행 사이 구분선을 제목 시작 위치에 맞출 때의 왼쪽 들여쓰기 (List 밖에서 직접 그릴 때)
    public static let separatorLeadingInset: CGFloat = horizontalPadding + iconSize + iconSpacing

    public init(transaction: Transaction, viewModel: BudgetViewModel? = nil) {
        self.transaction = transaction
        self.viewModel = viewModel
    }

    public var body: some View {
        HStack(spacing: Self.iconSpacing) {
            ResolvedCategoryIcon(category: category, size: Self.iconSize)
            titleColumn
                // List 안에서는 구분선이 제목 시작 위치부터 그려집니다.
                .alignmentGuide(.listRowSeparatorLeading) { dimensions in
                    dimensions[.leading]
                }
            Spacer(minLength: MCSpace.xs)
            amountColumn
                .layoutPriority(1)
        }
        .padding(.vertical, MCSpace.xs)
        .padding(.horizontal, Self.horizontalPadding)
        .frame(minHeight: 56)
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
        VStack(alignment: .leading, spacing: MCSpace.xxs) {
            HStack(spacing: 6) {
                Text(category.name)
                    .mcFont(.bodyStrong)
                    .foregroundStyle(Theme.text)
                    .lineLimit(1)

                if transaction.isRecurring {
                    badge("반복", color: Theme.recurring)
                }

                if transaction.type == .fixedExpense {
                    badge("고정", color: Theme.fixed)
                }
            }

            HStack(spacing: 6) {
                if let source = paymentSource {
                    paymentSourceBadge(source)
                }

                Text(transaction.memo.isEmpty ? "메모 없음" : transaction.memo)
                    .mcFont(.caption)
                    .foregroundStyle(Theme.textSecondary)
                    .lineLimit(1)
            }
        }
    }

    private var amountColumn: some View {
        VStack(alignment: .trailing, spacing: MCSpace.xxs) {
            Text(amountText)
                .monospacedDigit()
                .mcFont(.bodyStrong)
                .foregroundStyle(transaction.type.color)
                .lineLimit(1)

            Text(transaction.date.shortMonthDayString)
                .monospacedDigit()
                .mcFont(.micro)
                .foregroundStyle(Theme.textSecondary)
                .lineLimit(1)
        }
    }

    private var amountText: String {
        let sign = transaction.type == .income ? "+" : "-"
        return "\(sign)\(Int(transaction.amount).formatted())원"
    }

    /// 상태 배지: micro(11pt 이상), 반경 4, 같은 색 12% 바탕
    private func badge(_ title: String, color: Color) -> some View {
        Text(title)
            .mcFont(.micro)
            .foregroundStyle(color)
            .lineLimit(1)
            .padding(.horizontal, 5)
            .padding(.vertical, 1)
            .background(color.opacity(0.12), in: RoundedRectangle(cornerRadius: MCRadius.xs))
            .fixedSize()
    }

    private func paymentSourceBadge(_ source: PaymentSource) -> some View {
        HStack(spacing: 3) {
            Circle()
                .fill(source.color)
                .frame(width: 6, height: 6)
            Text(source.name)
                .mcFont(.micro)
                .foregroundStyle(Theme.text)
                .lineLimit(1)
        }
        .padding(.horizontal, 5)
        .padding(.vertical, 1)
        .background(source.color.opacity(0.14), in: RoundedRectangle(cornerRadius: MCRadius.xs))
        .fixedSize()
    }
}

/// 해석된 카테고리 아이콘: 사진이 있으면 원형 사진, 없으면 원 배경 위 SF Symbol
public struct ResolvedCategoryIcon: View {
    let category: ResolvedCategory
    let size: CGFloat
    /// true면 카테고리 색으로 채운 원 + 대비 높은 글자색 아이콘 (선택 상태)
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

                // 원 크기에 맞춰 그리는 장식 아이콘 (원이 고정 크기라 글자 크기를 따르지 않음)
                Image(systemName: category.iconName)
                    .resizable()
                    .scaledToFit()
                    .frame(width: size * 0.45, height: size * 0.45)
                    .foregroundStyle(isSelected ? Color.readableOn(category.color) : category.color)
            }
        }
    }
}
