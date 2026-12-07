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
        VStack(spacing: 10) {
            summaryRows
            budgetProgressBar
        }
        .padding(.horizontal, 20)
        .padding(.vertical, 12)
    }

    /// 대시보드 금액은 모두 지금 탭의 분류 필터를 적용합니다. (docs/SYNC_CONTRACT.md §4 필터 적용 범위)
    private var summaryRows: some View {
        let targetDate = viewModel.currentDate
        let totalExp = viewModel.totalExpense(for: targetDate, scope: .filtered)
        let totalInc = viewModel.totalIncome(for: targetDate, scope: .filtered)
        let monthlySum = viewModel.cumulativeMonthlySum(for: targetDate, scope: .filtered)

        return HStack(alignment: .top, spacing: 24) {
            VStack(alignment: .leading, spacing: 10) {
                dashboardRow(title: "수입", amount: totalInc)
                dashboardRow(title: "지출", amount: totalExp)
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            VStack(alignment: .trailing, spacing: 10) {
                dashboardRow(title: "월간 합계", amount: monthlySum, alignRight: true)
                if showYearlyTotal {
                    dashboardRow(title: "연간 합계", amount: viewModel.yearlySum(for: targetDate, scope: .filtered), alignRight: true)
                }
            }
            .frame(maxWidth: .infinity, alignment: .trailing)
        }
    }

    /// 예산 사용률 막대. budgetStatus는 읽기 전용이라 body에서 호출해도 DB에 쓰지 않습니다.
    private var budgetProgressBar: some View {
        let status = viewModel.budgetStatus(for: viewModel.currentDate, scope: .filtered)
        let progress = status.progress
        let isOverBudget = progress > 1.0
        let barColor: Color = isOverBudget ? .red : Theme.accentColor

        return VStack(alignment: .leading, spacing: 6) {
            GeometryReader { geometry in
                ZStack(alignment: .leading) {
                    Capsule()
                        .fill(Color.appSecondary.opacity(0.18))
                    Capsule()
                        .fill(barColor)
                        .frame(width: geometry.size.width * CGFloat(min(max(progress, 0), 1)))
                }
            }
            .frame(height: 6)

            Text(budgetCaption(status))
                .font(.system(size: 11, weight: .medium))
                .foregroundColor(isOverBudget ? .red : .appSecondary)
        }
        .accessibilityElement(children: .combine)
    }

    /// 그룹 탭이면 "<그룹 이름> 예산 N% 사용 · …". 예산이 0(미설정)이면 "예산이 설정되지 않았어요".
    /// (status는 budgetStatus(for:scope: .filtered)라 그룹 탭이면 그 그룹의 그 달 예산·사용액입니다.)
    private func budgetCaption(_ status: BudgetStatus) -> String {
        guard status.budget > 0 else {
            return "예산이 설정되지 않았어요"
        }
        let percent = Int((status.progress * 100).rounded())
        let title = viewModel.selectedPaymentGroup.map { "\($0.name) 예산" } ?? "예산"
        if status.remaining >= 0 {
            return "\(title) \(percent)% 사용 · 남은 금액 \(Int(status.remaining).formatted())원"
        } else {
            return "\(title) \(percent)% 사용 · \(Int(-status.remaining).formatted())원 초과"
        }
    }

    @ViewBuilder
    private func dashboardRow(title: String, amount: Double, alignRight: Bool = false) -> some View {
        VStack(alignment: alignRight ? .trailing : .leading, spacing: 3) {
            Text(title)
                .font(.system(size: 12, weight: .medium))
                .foregroundColor(.appSecondary)
            Text("\(Int(amount).formatted())원")
                .font(.system(size: 16, weight: .semibold))
                .foregroundColor(.primary)
        }
    }
}
