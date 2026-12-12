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

    private var allChip: some View {
        chip(
            title: "전체",
            dotColor: nil,
            activeColor: Theme.accentColor,
            isActive: viewModel.isShowingAllSources
        ) {
            viewModel.toggleAllSources()
        }
    }

    private func sourceChip(_ source: PaymentSource) -> some View {
        let key = source.filterKey
        return chip(
            title: source.name,
            dotColor: source.color,
            activeColor: source.color,
            isActive: viewModel.isSourceVisible(key)
        ) {
            viewModel.toggleSourceVisibility(key)
        }
    }

    private var unassignedChip: some View {
        let key = BudgetViewModel.unassignedPaymentSourceKey
        return chip(
            title: "미지정",
            dotColor: nil,
            activeColor: Theme.accentColor,
            isActive: viewModel.isSourceVisible(key)
        ) {
            viewModel.toggleSourceVisibility(key)
        }
    }

    private func chip(
        title: String,
        dotColor: Color?,
        activeColor: Color,
        isActive: Bool,
        action: @escaping () -> Void
    ) -> some View {
        Button {
            withMCAnimation(.state) {
                action()
            }
        } label: {
            // 보이는 칩 높이 34, 위아래 5씩 더해 눌림 영역 44
            HStack(spacing: 6) {
                if let dotColor {
                    Circle()
                        .fill(isActive ? Color.readableOn(activeColor) : dotColor)
                        .frame(width: 7, height: 7)
                }
                Text(title)
                    .mcFont(.label)
                    .lineLimit(1)
            }
            .padding(.horizontal, MCSpace.sm)
            .padding(.vertical, 6)
            .frame(minHeight: 34)
            .foregroundStyle(isActive ? Color.readableOn(activeColor) : Theme.textSecondary)
            .background(
                Capsule()
                    .fill(isActive ? activeColor : Theme.control)
            )
            .padding(.vertical, 5)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(title)
        .accessibilityValue(isActive ? "표시 중" : "숨김")
    }
}
