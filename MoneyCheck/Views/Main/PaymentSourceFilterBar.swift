import SwiftUI

/// 메인 화면 결제수단 필터 칩 바.
/// "전체" 칩 + 결제수단별 칩 + (미지정 내역이 있으면) "미지정" 칩.
/// "전체" 칩은 숨긴 칩이 없을 때만 켜져 보이고, 누르면 모두 숨김과 전부 표시를 오갑니다.
/// 결제수단이 1개 이상 있을 때만 화면에 넣어 주세요. (docs/SYNC_CONTRACT.md §4 칩 동작)
public struct PaymentSourceFilterBar: View {
    var viewModel: BudgetViewModel

    public init(viewModel: BudgetViewModel) {
        self.viewModel = viewModel
    }

    public var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                allChip
                ForEach(viewModel.paymentSources) { source in
                    sourceChip(source)
                }
                if viewModel.hasUnassignedTransactions {
                    unassignedChip
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 2)
        }
        .animation(.easeInOut(duration: 0.2), value: viewModel.hiddenPaymentSourceKeys)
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
            withAnimation(.easeInOut(duration: 0.2)) {
                action()
            }
        } label: {
            HStack(spacing: 5) {
                if let dotColor {
                    Circle()
                        .fill(isActive ? Color.white : dotColor)
                        .frame(width: 7, height: 7)
                }
                Text(title)
                    .font(.system(size: 12, weight: .semibold))
                    .lineLimit(1)
            }
            .padding(.horizontal, 12)
            .frame(height: 28)
            .foregroundColor(isActive ? .white : .appSecondary)
            .background(
                Capsule()
                    .fill(isActive ? activeColor : Color.appSurface)
            )
        }
        .buttonStyle(.plain)
        .accessibilityLabel(title)
        .accessibilityValue(isActive ? "표시 중" : "숨김")
    }
}
