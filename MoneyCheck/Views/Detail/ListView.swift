import SwiftUI
import UIKit

public struct ListView: View {
    @Environment(\.dismiss) private var dismiss
    @Bindable var viewModel: BudgetViewModel
    @State private var transactionToEdit: Transaction?
    /// 2열 배치(iPad)의 오른쪽 패널 안에 넣을 때: 시트 틀(내비게이션·뒤로 버튼) 없이 패널 바탕(paper-fresh) 위에 그린다.
    private let isEmbedded: Bool

    public init(viewModel: BudgetViewModel, embedded: Bool = false) {
        self.viewModel = viewModel
        self.isEmbedded = embedded
    }

    /// 시트에서는 바탕(paper), 패널 안에서는 패널 면(paper-fresh)
    private var pageBackground: Color {
        isEmbedded ? Theme.surface : Theme.background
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
        if isEmbedded {
            VStack(spacing: 0) {
                monthSelectorHeader
                listContent
            }
            .sheet(item: $transactionToEdit) { transaction in
                TransactionFormView(viewModel: viewModel, transactionToEdit: transaction)
            }
        } else {
            NavigationStack {
                ZStack {
                    Theme.background.ignoresSafeArea()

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
    }

    @ViewBuilder
    private var listContent: some View {
        let sections = daySections

        if sections.isEmpty {
            MCEmptyState(systemImage: "list.bullet.rectangle", message: "작성된 내역이 없어요")
                .padding(.horizontal, MCSpace.screen)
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
            .background(pageBackground)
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
        .listRowBackground(pageBackground)
        .listRowSeparatorTint(Theme.rule)
        .swipeActions(edge: .trailing, allowsFullSwipe: true) {
            Button(role: .destructive) {
                viewModel.deleteTransaction(transaction)
            } label: {
                Label("삭제", systemImage: "trash")
            }
        }
    }

    /// 날짜 머리: 왼쪽 날짜(label, ink-soft), 오른쪽 그날 합계(부호 + 색, 고정폭 숫자). 아래 1pt rule.
    private func sectionHeader(_ section: DaySection) -> some View {
        HStack(alignment: .firstTextBaseline) {
            Text(section.id.koreanDayHeaderString)
                .monospacedDigit()
                .mcFont(.label)
                .foregroundStyle(Theme.textSecondary)

            Spacer(minLength: MCSpace.xs)

            Text(signedAmountString(section.netTotal))
                .monospacedDigit()
                .mcFont(.label)
                .foregroundStyle(section.netTotal >= 0 ? TransactionType.income.color : TransactionType.expense.color)
                .lineLimit(1)
        }
        .padding(.horizontal, MCSpace.xxs)
        .padding(.top, MCSpace.sm)
        .padding(.bottom, MCSpace.xs)
        .frame(maxWidth: .infinity)
        .background(alignment: .bottom) {
            Rectangle()
                .fill(Theme.rule)
                .frame(height: 1)
                .accessibilityHidden(true)
        }
        .background(pageBackground)
    }

    private func signedAmountString(_ value: Double) -> String {
        let sign = value >= 0 ? "+" : "-"
        return "\(sign)\(Int(abs(value)).formatted())원"
    }

    /// 뒤로 버튼 + 가운데 월 제목(heading) + 이전/다음 달 화살표(눌림 영역 44).
    /// 패널 안에서는 뒤로 버튼 없이 월 이동만 가운데에 둔다.
    private var monthSelectorHeader: some View {
        HStack(spacing: 0) {
            if !isEmbedded {
                CircularBackButton {
                    dismiss()
                }
            }

            Spacer(minLength: 0)

            HStack(spacing: 0) {
                monthArrow(systemImage: "chevron.left") {
                    changeMonth(by: -1)
                }
                .accessibilityLabel("이전 달")

                Text(viewModel.currentDate.koreanYearMonthString)
                    .monospacedDigit()
                    .mcFont(.heading)
                    .foregroundStyle(Theme.text)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)

                monthArrow(systemImage: "chevron.right") {
                    changeMonth(by: 1)
                }
                .accessibilityLabel("다음 달")
            }

            Spacer(minLength: 0)
            if !isEmbedded {
                Color.clear.frame(width: MCSpace.minTap, height: MCSpace.minTap)
            }
        }
        // 보이는 원의 왼쪽 끝이 화면 여백(16)에 오도록 눌림 영역 여유(2)만큼 줄인다.
        .padding(.horizontal, MCSpace.screen - (MCSpace.minTap - CircleIconLabel.visibleSize) / 2)
        .padding(.top, isEmbedded ? MCSpace.xxs : MCSpace.xs)
        .padding(.bottom, MCSpace.xxs)
        .background(pageBackground)
    }

    /// 이전/다음 달 화살표: 눌림 영역 44
    private func monthArrow(systemImage: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: systemImage)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(Theme.textSecondary)
                .frame(width: MCSpace.minTap, height: MCSpace.minTap)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private func changeMonth(by amount: Int) {
        if let nextMonth = Calendar.current.date(byAdding: .month, value: amount, to: viewModel.currentDate) {
            withMCAnimation(.state) {
                viewModel.currentDate = nextMonth
            }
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
            // 숫자는 숫자 글꼴(고른 글꼴, 직접 만든 글꼴이 아니면 고정폭 숫자), 뒤 "원"은 작게 (웹 TransactionRow의 WonAmount)
            MCMoneyText(amountNumberText, role: .bodyStrong, size: 16)
                .foregroundStyle(transaction.type.color)
                .lineLimit(1)

            MCNumberedText(transaction.date.shortMonthDayString, role: .micro, numberSize: 12)
                .foregroundStyle(Theme.textSecondary)
                .lineLimit(1)
        }
    }

    /// 부호 + 숫자 ("-12,000"). "원"은 MCMoneyText가 붙인다.
    private var amountNumberText: String {
        let sign = transaction.type == .income ? "+" : "-"
        return "\(sign)\(Int(transaction.amount).formatted())"
    }

    /// 상태 배지: micro(11pt 이상), 반경 4, 같은 색 8% 바탕 (웹과 같음, micro 글자 4.5:1 유지)
    private func badge(_ title: String, color: Color) -> some View {
        Text(title)
            .mcFont(.micro)
            .foregroundStyle(color)
            .lineLimit(1)
            .padding(.horizontal, 5)
            .padding(.vertical, 1)
            .background(color.opacity(0.08), in: RoundedRectangle(cornerRadius: MCRadius.xs))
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
