import SwiftUI

/// 메인 화면 위 판의 요약: 수입·지출·월간 합계·연간 합계를 같은 크기로 놓은 2×2 칸 + 예산 막대.
/// (docs/design-comps/README.md "D. 혼합") 색은 위 판의 상단 색상(headerPanelStyle)을 쓴다.
/// 판 밖에 두면 일반 화면 색으로 그린다.
public struct DashboardView: View {
    var viewModel: BudgetViewModel
    @Environment(\.headerPanelStyle) private var panelStyle
    @EnvironmentObject private var themeManager: ThemeManager

    public init(viewModel: BudgetViewModel) {
        self.viewModel = viewModel
    }

    private var showYearlyTotal: Bool {
        viewModel.userSettings?.showYearlyTotal ?? true
    }

    // MARK: 색 (판 안이면 상단 색상, 밖이면 테마)

    private var textColor: Color { panelStyle?.text ?? Theme.text }
    private var labelColor: Color { panelStyle?.label ?? Theme.textSecondary }
    private var trackColor: Color { panelStyle?.track ?? Theme.control }
    private var fillColor: Color { panelStyle?.fill ?? Theme.text }
    private var warnColor: Color { panelStyle?.warn ?? Theme.danger }

    public var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            summaryGrid
            budgetSection
        }
    }

    /// 2×2 요약: 왼쪽 수입·지출, 오른쪽 월간 합계·연간 합계(켠 경우, 오른쪽 정렬).
    /// 대시보드 금액은 모두 지금 탭의 분류 필터를 적용합니다. (docs/SYNC_CONTRACT.md §4 필터 적용 범위)
    private var summaryGrid: some View {
        let targetDate = viewModel.currentDate
        let totalExp = viewModel.totalExpense(for: targetDate, scope: .filtered)
        let totalInc = viewModel.totalIncome(for: targetDate, scope: .filtered)
        let monthlySum = viewModel.cumulativeMonthlySum(for: targetDate, scope: .filtered)

        return Grid(alignment: .leading, horizontalSpacing: MCSpace.sm, verticalSpacing: MCSpace.sm) {
            GridRow {
                summaryCell(title: "수입", amount: totalInc, alignment: .leading)
                summaryCell(title: "월간 합계", amount: monthlySum, alignment: .trailing)
            }
            GridRow {
                summaryCell(title: "지출", amount: totalExp, alignment: .leading)
                if showYearlyTotal {
                    summaryCell(title: "연간 합계", amount: viewModel.yearlySum(for: targetDate, scope: .filtered), alignment: .trailing)
                } else {
                    Color.clear.frame(height: 0)
                }
            }
        }
    }

    private func summaryCell(title: String, amount: Double, alignment: HorizontalAlignment) -> some View {
        VStack(alignment: alignment, spacing: 1) {
            Text(title)
                .mcFont(.caption)
                .foregroundStyle(labelColor)
                .lineLimit(1)
            MCMoneyText(Int(amount).formatted(), role: .title, size: 21)
                .tracking(-0.2)
                .foregroundStyle(textColor)
                .lineLimit(1)
                .minimumScaleFactor(0.5)
        }
        .frame(maxWidth: .infinity, alignment: alignment == .leading ? .leading : .trailing)
        .accessibilityElement(children: .combine)
    }

    // MARK: - 예산 막대

    /// 예산 사용률 막대. budgetStatus는 읽기 전용이라 body에서 호출해도 DB에 쓰지 않습니다.
    /// 예산을 넘으면 100% 지점에 2pt 틈을 두고 넘친 만큼을 빗금으로 잇고, 문구와 아이콘도 바뀝니다(색에만 기대지 않음).
    private var budgetSection: some View {
        let status = viewModel.budgetStatus(for: viewModel.currentDate, scope: .filtered)
        let progress = status.progress
        let isOverBudget = status.budget > 0 && progress > 1.0

        return VStack(alignment: .leading, spacing: MCSpace.xs) {
            HStack(alignment: .firstTextBaseline, spacing: MCSpace.sm) {
                if status.budget > 0 {
                    budgetHeadline(status, isOverBudget: isOverBudget)
                    Spacer(minLength: 0)
                }
                Text(budgetCaption(status))
                    .monospacedDigit()
                    .mcFont(.caption)
                    .foregroundStyle(labelColor)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                    .layoutPriority(1)
            }

            BudgetBar(
                progress: progress,
                track: trackColor,
                fill: fillColor,
                warn: warnColor
            )
            .frame(height: 8)
            .accessibilityHidden(true)
        }
        .accessibilityElement(children: .combine)
    }

    /// 막대 위 왼쪽 문구: "남은 예산 31,750원", 넘으면 느낌표 + "예산보다 N원 더 썼어요"
    @ViewBuilder
    private func budgetHeadline(_ status: BudgetStatus, isOverBudget: Bool) -> some View {
        if isOverBudget {
            HStack(alignment: .firstTextBaseline, spacing: MCSpace.xxs) {
                Image(systemName: "exclamationmark.circle")
                    .font(.system(.subheadline, weight: .bold))
                    .foregroundStyle(warnColor)
                    .dynamicTypeSize(...DynamicTypeSize.xxLarge)
                    .accessibilityHidden(true)
                Text("예산보다 \(Text(verbatim: Int(-status.remaining).formatted()).font(budgetNumberFont))원 더 썼어요")
                    .mcFont(.subhead)
                    .fontWeight(.bold)
                    .foregroundStyle(textColor)
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
            }
        } else {
            Text("남은 예산 \(Text(verbatim: budgetRemainingText(status)).font(budgetNumberFont))원")
                .mcFont(.subhead)
                .fontWeight(.bold)
                .foregroundStyle(textColor)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
        }
    }

    /// 문장 속 금액 숫자 글꼴 (시스템 폰트 스타일이면 Futura)
    private var budgetNumberFont: Font {
        let style = AppFontStyle(rawValue: themeManager.fontName) ?? .system
        return MCNumberFont.font(.subhead, style: style, size: 17, weight: .semibold)
    }

    /// 막대 위 오른쪽 캡션: 사용률만 (웹 uiText.budgetUsageText와 같음).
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

    /// "남은 예산" 금액 숫자 (원 제외): "31,750". 예산을 넘었을 때는 budgetHeadline이 "예산보다 N원 더 썼어요"를 쓴다.
    private func budgetRemainingText(_ status: BudgetStatus) -> String {
        Int(max(status.remaining, 0)).formatted()
    }
}

/// 예산 막대 (높이는 부르는 쪽이 정한다). 100% 이하: 채움. 넘으면: 100%에 해당하는 길이까지 채우고
/// 2pt 틈 뒤에 넘친 만큼을 warn 색 빗금으로 잇는다(막대 전체 = 사용액).
struct BudgetBar: View {
    let progress: Double
    let track: Color
    let fill: Color
    let warn: Color

    var body: some View {
        GeometryReader { geometry in
            let width = geometry.size.width
            let height = geometry.size.height
            let radius = height / 2
            ZStack(alignment: .leading) {
                Capsule().fill(track)
                if progress > 1 {
                    let filled = max(width / CGFloat(progress) - 1, 0)
                    HStack(spacing: 2) {
                        UnevenRoundedRectangle(topLeadingRadius: radius, bottomLeadingRadius: radius, style: .continuous)
                            .fill(fill)
                            .frame(width: filled)
                        HatchedFill(color: warn)
                            .clipShape(UnevenRoundedRectangle(bottomTrailingRadius: radius, topTrailingRadius: radius, style: .continuous))
                    }
                } else if progress > 0 {
                    Capsule()
                        .fill(fill)
                        .frame(width: max(width * CGFloat(progress), height))
                }
            }
        }
    }
}

/// 빗금 채움: warn 색과 70% warn 색을 -45도 줄무늬로 (시안의 repeating-linear-gradient)
private struct HatchedFill: View {
    let color: Color

    var body: some View {
        Canvas { context, size in
            context.fill(Path(CGRect(origin: .zero, size: size)), with: .color(color.opacity(0.7)))
            let stripe: CGFloat = 4
            let period: CGFloat = 7
            var x: CGFloat = -size.height
            while x < size.width + size.height {
                var path = Path()
                path.move(to: CGPoint(x: x, y: size.height))
                path.addLine(to: CGPoint(x: x + size.height, y: 0))
                path.addLine(to: CGPoint(x: x + size.height + stripe, y: 0))
                path.addLine(to: CGPoint(x: x + stripe, y: size.height))
                path.closeSubpath()
                context.fill(path, with: .color(color))
                x += period
            }
        }
    }
}
