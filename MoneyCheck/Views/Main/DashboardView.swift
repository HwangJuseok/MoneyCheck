import SwiftUI

public struct DashboardView: View {
    var viewModel: BudgetViewModel

    public init(viewModel: BudgetViewModel) {
        self.viewModel = viewModel
    }

    private var showYearlyTotal: Bool {
        viewModel.userSettings?.showYearlyTotal ?? true
    }

    public var body: some View {
        VStack(spacing: MCSpace.sm) {
            summaryRows
            budgetProgressBar
        }
        .padding(.horizontal, MCSpace.screen)
        .padding(.vertical, MCSpace.xs)
    }

    /// 장부식 요약: 수입, 지출, [합계 겹줄], 월간 합계, (켠 경우) 연간 합계.
    /// 대시보드 금액은 모두 지금 탭의 분류 필터를 적용합니다. (docs/SYNC_CONTRACT.md §4 필터 적용 범위)
    private var summaryRows: some View {
        let targetDate = viewModel.currentDate
        let totalExp = viewModel.totalExpense(for: targetDate, scope: .filtered)
        let totalInc = viewModel.totalIncome(for: targetDate, scope: .filtered)
        let monthlySum = viewModel.cumulativeMonthlySum(for: targetDate, scope: .filtered)

        return VStack(spacing: 6) {
            ledgerRow(title: "수입", amount: totalInc, style: .entry)
            ledgerRow(title: "지출", amount: totalExp, style: .entry)
            LedgerTotalRule()
                .padding(.vertical, 2)
            ledgerRow(title: "월간 합계", amount: monthlySum, style: .total)
            if showYearlyTotal {
                ledgerRow(title: "연간 합계", amount: viewModel.yearlySum(for: targetDate, scope: .filtered), style: .note)
            }
        }
    }

    /// 예산 사용률 막대. budgetStatus는 읽기 전용이라 body에서 호출해도 DB에 쓰지 않습니다.
    private var budgetProgressBar: some View {
        let status = viewModel.budgetStatus(for: viewModel.currentDate, scope: .filtered)
        let progress = status.progress
        let isOverBudget = progress > 1.0
        let barColor: Color = isOverBudget ? Theme.expense : Theme.text

        return VStack(alignment: .leading, spacing: 6) {
            GeometryReader { geometry in
                ZStack(alignment: .leading) {
                    Capsule()
                        .fill(Theme.control)
                    Capsule()
                        .fill(barColor)
                        .frame(width: geometry.size.width * CGFloat(min(max(progress, 0), 1)))
                }
            }
            .frame(height: 6)

            // 예산이 있으면 막대 아래에 장부 행으로 남은 예산(초과면 "N원 초과", 지출색). 웹 Dashboard와 같음
            if status.budget > 0 {
                HStack(alignment: .firstTextBaseline, spacing: MCSpace.sm) {
                    Text("남은 예산")
                        .mcFont(.label)
                        .foregroundStyle(Theme.textSecondary)
                        .lineLimit(1)
                        .fixedSize()
                    Spacer(minLength: 0)
                    Text(budgetRemainingText(status))
                        .monospacedDigit()
                        .mcFont(.bodyStrong)
                        .foregroundStyle(isOverBudget ? Theme.expense : Theme.text)
                        .lineLimit(1)
                        .minimumScaleFactor(0.6)
                }
            }

            Text(budgetCaption(status))
                .monospacedDigit()
                .mcFont(.caption)
                .foregroundStyle(Theme.textSecondary)
                .fixedSize(horizontal: false, vertical: true)
        }
        .accessibilityElement(children: .combine)
    }

    /// 막대 아래 캡션: 사용률만 (웹 uiText.budgetUsageText와 같음). 남은 금액·초과는 "남은 예산" 행에만 둡니다.
    /// 그룹 탭이면 "<그룹 이름> 예산 N% 사용". 예산이 0(미설정)이면 "예산이 설정되지 않았어요".
    /// (status는 budgetStatus(for:scope: .filtered)라 그룹 탭이면 그 그룹의 그 달 예산·사용액입니다.)
    private func budgetCaption(_ status: BudgetStatus) -> String {
        guard status.budget > 0 else {
            return "예산이 설정되지 않았어요"
        }
        let percent = Int((status.progress * 100).rounded())
        let title = viewModel.selectedPaymentGroup.map { "\($0.name) 예산" } ?? "예산"
        return "\(title) \(percent)% 사용"
    }

    /// "남은 예산" 행 금액: "31,750원", 예산 초과면 "20,000원 초과" (웹 uiText.budgetRemainingText와 같음)
    private func budgetRemainingText(_ status: BudgetStatus) -> String {
        if status.remaining >= 0 {
            return "\(Int(status.remaining).formatted())원"
        }
        return "\(Int(-status.remaining).formatted())원 초과"
    }

    /// 장부 행 모양: 기록(수입·지출) / 합계(월간 합계, heading 굵기) / 덧붙임(연간 합계, caption 크기)
    private enum LedgerRowStyle {
        case entry
        case total
        case note
    }

    private func ledgerRow(title: String, amount: Double, style: LedgerRowStyle) -> some View {
        let labelRole: MCTextRole
        let amountRole: MCTextRole
        let labelColor: Color
        let amountColor: Color
        switch style {
        case .entry:
            labelRole = .subhead
            amountRole = .bodyStrong
            labelColor = Theme.textSecondary
            amountColor = Theme.text
        case .total:
            labelRole = .heading
            amountRole = .heading
            labelColor = Theme.text
            amountColor = Theme.text
        case .note:
            labelRole = .caption
            amountRole = .caption
            labelColor = Theme.textSecondary
            amountColor = Theme.textSecondary
        }

        return HStack(alignment: .firstTextBaseline, spacing: MCSpace.sm) {
            Text(title)
                .mcFont(labelRole)
                .foregroundStyle(labelColor)
                .lineLimit(1)
                .fixedSize()
            Spacer(minLength: 0)
            Text("\(Int(amount).formatted())원")
                .monospacedDigit()
                .mcFont(amountRole)
                .foregroundStyle(amountColor)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
        }
        .accessibilityElement(children: .combine)
    }
}
