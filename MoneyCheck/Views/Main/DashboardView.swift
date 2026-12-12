import SwiftUI

/// 메인 화면 요약: 수입·지출·월간 합계·연간 합계 중 켠 것 + 예산 막대.
/// (docs/design-comps/README.md "D. 혼합", 디자인 시안 README "첫 화면 구성") 색은 상단 색상(headerPanelStyle)을 쓴다.
/// 판 밖에 두면 일반 화면 색으로 그린다.
/// 숫자 개수에 따라: 4개 = 2×2, 3개 = 한 줄 세 칸, 2개 = 한 줄 두 칸, 1개 = 큰 숫자 하나.
/// detached: 맨 위 판에서 떨어져 다른 자리에 놓인 요약 띠(숫자를 조금 작게, 막대 6).
public struct DashboardView: View {
    var viewModel: BudgetViewModel
    private let visibility: HomeVisibility
    private let detached: Bool
    @Environment(\.headerPanelStyle) private var panelStyle
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @EnvironmentObject private var themeManager: ThemeManager

    public init(viewModel: BudgetViewModel) {
        self.init(viewModel: viewModel, visibility: HomeVisibility.all.withYearly(viewModel.userSettings?.showYearlyTotal ?? true), detached: false)
    }

    init(viewModel: BudgetViewModel, visibility: HomeVisibility, detached: Bool) {
        self.viewModel = viewModel
        self.visibility = visibility.normalized
        self.detached = detached
    }

    // MARK: 색 (판 안이면 상단 색상, 밖이면 테마)

    private var textColor: Color { panelStyle?.text ?? Theme.text }
    private var labelColor: Color { panelStyle?.label ?? Theme.textSecondary }
    private var trackColor: Color { panelStyle?.track ?? Theme.control }
    private var fillColor: Color { panelStyle?.fill ?? Theme.text }
    private var warnColor: Color { panelStyle?.warn ?? Theme.danger }

    public var body: some View {
        let status = viewModel.budgetStatus(for: viewModel.currentDate, scope: .filtered)
        // 남은 예산 막대: 켜 두었는데 예산을 정하지 않은 달이면 막대 대신 안내 문구만 보인다. 끄면 둘 다 숨긴다.
        VStack(alignment: .leading, spacing: detached ? 14 : 18) {
            summaryGrid
            if visibility.budgetBar {
                if status.budget > 0 {
                    budgetSection(status)
                } else {
                    Text(budgetCaption(status))
                        .mcFont(.caption)
                        .foregroundStyle(labelColor)
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                }
            }
        }
    }

    /// 요약 칸 하나
    private struct SummaryItem: Identifiable {
        let title: String
        let amount: Double
        var id: String { title }
    }

    /// 켠 요약 숫자 (늘 수입 → 지출 → 월간 합계 → 연간 합계 순).
    /// 대시보드 금액은 모두 지금 탭의 분류 필터를 적용합니다. (docs/SYNC_CONTRACT.md §4 필터 적용 범위)
    private var items: [SummaryItem] {
        let targetDate = viewModel.currentDate
        var items: [SummaryItem] = []
        if visibility.income {
            items.append(SummaryItem(title: "수입", amount: viewModel.totalIncome(for: targetDate, scope: .filtered)))
        }
        if visibility.expense {
            items.append(SummaryItem(title: "지출", amount: viewModel.totalExpense(for: targetDate, scope: .filtered)))
        }
        if visibility.monthlyTotal {
            items.append(SummaryItem(title: "월간 합계", amount: viewModel.cumulativeMonthlySum(for: targetDate, scope: .filtered)))
        }
        if visibility.yearlyTotal {
            items.append(SummaryItem(title: "연간 합계", amount: viewModel.yearlySum(for: targetDate, scope: .filtered)))
        }
        return items
    }

    /// 숫자 크기 (시안: 4개 21, 3개 18, 2개 21, 1개 34 / 떨어진 요약 띠는 조금 작게)
    private func numberSize(count: Int) -> CGFloat {
        switch count {
        case 4: return detached ? 18 : 21
        case 3: return detached ? 16.5 : 18
        case 2: return detached ? 19 : 21
        default: return detached ? 28 : 34
        }
    }

    /// 4개 = 2×2(왼쪽 줄 수입·지출, 오른쪽 줄 월간·연간 합계), 3개 = 한 줄 세 칸, 2개 = 한 줄 두 칸, 1개 = 큰 숫자 하나
    @ViewBuilder
    private var summaryGrid: some View {
        let items = items
        let size = numberSize(count: items.count)
        switch items.count {
        case 4:
            Grid(alignment: .leading, horizontalSpacing: MCSpace.sm, verticalSpacing: MCSpace.sm) {
                GridRow {
                    summaryCell(items[0], alignment: .leading, size: size)
                    summaryCell(items[2], alignment: .trailing, size: size)
                }
                GridRow {
                    summaryCell(items[1], alignment: .leading, size: size)
                    summaryCell(items[3], alignment: .trailing, size: size)
                }
            }
        case 3:
            HStack(alignment: .top, spacing: MCSpace.xs) {
                summaryCell(items[0], alignment: .leading, size: size)
                summaryCell(items[1], alignment: .center, size: size)
                summaryCell(items[2], alignment: .trailing, size: size)
            }
        case 2:
            HStack(alignment: .top, spacing: MCSpace.sm) {
                summaryCell(items[0], alignment: .leading, size: size)
                summaryCell(items[1], alignment: .trailing, size: size)
            }
        default:
            if let item = items.first {
                summaryCell(item, alignment: .leading, size: size)
            }
        }
    }

    private func summaryCell(_ item: SummaryItem, alignment: HorizontalAlignment, size: CGFloat) -> some View {
        let frameAlignment: Alignment = alignment == .leading ? .leading : (alignment == .trailing ? .trailing : .center)
        return VStack(alignment: alignment, spacing: 1) {
            Text(item.title)
                .mcFont(.caption)
                .foregroundStyle(labelColor)
                .lineLimit(1)
            MCMoneyText(Int(item.amount).formatted(), role: .title, size: size)
                .tracking(-0.2)
                .foregroundStyle(textColor)
                .lineLimit(1)
                .minimumScaleFactor(0.5)
        }
        .frame(maxWidth: .infinity, alignment: frameAlignment)
        .accessibilityElement(children: .combine)
    }

    // MARK: - 예산 막대

    /// 예산 사용률 막대. budgetStatus는 읽기 전용이라 body에서 호출해도 DB에 쓰지 않습니다.
    /// 예산을 넘으면 100% 지점에 2pt 틈을 두고 넘친 만큼을 빗금으로 잇고, 문구와 아이콘도 바뀝니다(색에만 기대지 않음).
    private func budgetSection(_ status: BudgetStatus) -> some View {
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
            .frame(height: detached ? 6 : 8)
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
                Text("예산보다 \(budgetAmountText(Int(-status.remaining).formatted()))\(budgetUnitOutside) 더 썼어요")
                    .mcFont(.subhead)
                    .fontWeight(.bold)
                    .foregroundStyle(textColor)
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
            }
        } else {
            Text("남은 예산 \(budgetAmountText(budgetRemainingText(status)))\(budgetUnitOutside)")
                .mcFont(.subhead)
                .fontWeight(.bold)
                .foregroundStyle(textColor)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
        }
    }

    /// 문장 속 금액. 숫자 글꼴에 "원"이 있으면 "원"까지 숫자 글꼴로 그린다(읽는 문장은 같음).
    private func budgetAmountText(_ number: String) -> Text {
        let unit = themeManager.numberFont.coversUnits ? "원" : ""
        return Text(verbatim: number + unit).font(budgetNumberFont)
    }

    /// 숫자 글꼴에 "원"이 없으면 문장 글꼴로 붙이는 "원"
    private var budgetUnitOutside: String {
        themeManager.numberFont.coversUnits ? "" : "원"
    }

    /// 문장 속 금액 숫자 글꼴 (설정의 숫자 글꼴)
    private var budgetNumberFont: Font {
        themeManager.numberFont(.subhead, size: detached ? 15 : 17, weight: .semibold, dynamicTypeSize: dynamicTypeSize)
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
