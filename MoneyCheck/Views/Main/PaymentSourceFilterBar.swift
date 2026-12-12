import SwiftUI

/// 메인 화면 분류(결제수단) 필터 칩 바.
/// "전체" 칩 + 지금 탭의 분류 칩 + ([전체] 탭이고 미지정 내역이 있으면) "미지정" 칩.
/// "전체" 칩은 지금 탭에서 숨긴 칩이 없을 때만 켜져 보이고, 누르면 모두 숨김과 전부 표시를 오갑니다.
/// [전체] 탭에서는 분류가 1개 이상 있을 때만, 그룹 탭에서는 항상 화면에 넣어 주세요.
/// 그룹 탭에 분류가 하나도 없으면 칩 대신 안내 문구를 보여 줍니다. (docs/SYNC_CONTRACT.md §4 칩 동작·그룹 탭)
public struct PaymentSourceFilterBar: View {
    var viewModel: BudgetViewModel

    public init(viewModel: BudgetViewModel) {
        self.viewModel = viewModel
    }

    public var body: some View {
        if viewModel.isSelectedGroupEmpty {
            emptyGroupHint
        } else {
            chipRow
        }
    }

    private var chipRow: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                allChip
                ForEach(viewModel.tabPaymentSources) { source in
                    sourceChip(source)
                }
                if showsUnassignedChip {
                    unassignedChip
                }
            }
            .padding(.horizontal, MCSpace.screen)
        }
        .mcAnimation(.state, value: viewModel.hiddenPaymentSourceKeys)
    }

    /// "미지정" 칩은 [전체] 탭에서, 미지정 내역이 있을 때만
    private var showsUnassignedChip: Bool {
        viewModel.selectedPaymentGroup == nil && viewModel.hasUnassignedTransactions
    }

    /// 그룹 탭에 분류가 하나도 없을 때 칩 대신 보여 주는 안내
    private var emptyGroupHint: some View {
        Text("이 그룹에 분류가 없어요")
            .mcFont(.caption)
            .foregroundStyle(Theme.textSecondary)
            .frame(maxWidth: .infinity, alignment: .leading)
            .frame(minHeight: 34)
            .padding(.horizontal, MCSpace.screen)
            .padding(.vertical, 5)
    }

    /// "전체": 점 없음. 모두 보일 때 먹색으로 채우고 바탕색 글자로 켜짐을 보인다(분류 칩과 모양이 다름, 시안 D).
    private var allChip: some View {
        chip(
            title: "전체",
            dot: .none,
            isActive: viewModel.isShowingAllSources,
            fillsWhenActive: true
        ) {
            viewModel.toggleAllSources()
        }
    }

    private func sourceChip(_ source: PaymentSource) -> some View {
        let key = source.filterKey
        return chip(
            title: source.name,
            dot: .color(source.color),
            isActive: viewModel.isSourceVisible(key)
        ) {
            viewModel.toggleSourceVisibility(key)
        }
    }

    /// "미지정": 보통 칩과 같고 점만 중립색(rule-strong)
    private var unassignedChip: some View {
        let key = BudgetViewModel.unassignedPaymentSourceKey
        return chip(
            title: "미지정",
            dot: .color(Theme.ruleStrong),
            isActive: viewModel.isSourceVisible(key)
        ) {
            viewModel.toggleSourceVisibility(key)
        }
    }

    private enum ChipDot {
        case none
        case color(Color)
    }

    /// 칩: 바탕은 surface(흰 면), 색은 점에만.
    /// 켜짐(보임) = 먹색 글자 + 채운 점, 꺼짐(숨김) = 보조 글자 + 속 빈 점(테두리만).
    /// fillsWhenActive("전체"): 켜지면 먹색 채움 + 바탕색 글자.
    private func chip(
        title: String,
        dot: ChipDot,
        isActive: Bool,
        fillsWhenActive: Bool = false,
        action: @escaping () -> Void
    ) -> some View {
        let isFilled = fillsWhenActive && isActive
        return Button {
            withMCAnimation(.state) {
                action()
            }
        } label: {
            // 보이는 칩 높이 32, 위아래 6씩 더해 눌림 영역 44
            HStack(spacing: 6) {
                if case .color(let dotColor) = dot {
                    ZStack {
                        if isActive {
                            Circle().fill(dotColor)
                        } else {
                            Circle().strokeBorder(dotColor, lineWidth: 1.5)
                        }
                    }
                    .frame(width: 8, height: 8)
                    .accessibilityHidden(true)
                }
                Text(title)
                    .mcFont(.label)
                    .lineLimit(1)
            }
            .padding(.horizontal, MCSpace.sm)
            .padding(.vertical, 6)
            .frame(minHeight: 32)
            .foregroundStyle(isFilled ? Theme.background : (isActive ? Theme.text : Theme.textSecondary))
            .background(
                Capsule()
                    .fill(isFilled ? Theme.text : Theme.surface)
            )
            .overlay {
                if !isFilled {
                    Capsule()
                        .strokeBorder(Theme.cardEdge, lineWidth: 1)
                }
            }
            .padding(.vertical, 6)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(title)
        .accessibilityValue(isActive ? "표시 중" : "숨김")
    }
}
