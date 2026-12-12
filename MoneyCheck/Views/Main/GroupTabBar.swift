import SwiftUI
import SwiftData

/// 메인 화면 그룹 탭 줄: [전체][그룹…] + 끝에 "그룹 관리" 버튼.
/// 살아 있는 그룹이 1개 이상일 때만 화면에 넣어 주세요(그룹을 안 쓰면 지금 화면과 같음). (docs/GROUPS_PLAN.md §0)
/// 탭 선택은 기기 로컬(mc.selectedGroupKey)에만 저장됩니다.
public struct GroupTabBar: View {
    var viewModel: BudgetViewModel
    /// "그룹 관리" 버튼 (메인 화면이 그룹 관리 시트를 엽니다)
    var onManageGroups: () -> Void

    public init(viewModel: BudgetViewModel, onManageGroups: @escaping () -> Void) {
        self.viewModel = viewModel
        self.onManageGroups = onManageGroups
    }

    public var body: some View {
        HStack(spacing: MCSpace.xs) {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: MCSpace.xxs) {
                    allTab
                    ForEach(viewModel.paymentGroups) { group in
                        groupTab(group)
                    }
                }
                .padding(.leading, MCSpace.screen - tabPadding)
                .padding(.trailing, MCSpace.xxs)
            }
            manageButton
                .padding(.trailing, MCSpace.screen)
        }
        // 탭 줄 아래 1pt 선. 선택한 탭의 2pt 밑줄이 이 선 위에 겹쳐 그려진다.
        .background(alignment: .bottom) {
            Rectangle()
                .fill(Theme.rule)
                .frame(height: 1)
                .padding(.horizontal, MCSpace.screen)
                .accessibilityHidden(true)
        }
    }

    /// 탭 글자 좌우 여백 (밑줄은 글자 폭만큼)
    private let tabPadding: CGFloat = 10

    private var allTab: some View {
        let key = BudgetViewModel.allGroupKey
        return tab(
            title: "전체",
            dotColor: nil,
            isSelected: viewModel.selectedGroupKey == key
        ) {
            viewModel.selectGroupTab(key)
        }
    }

    private func groupTab(_ group: PaymentGroup) -> some View {
        let key = BudgetViewModel.groupKey(for: group.id)
        return tab(
            title: group.name,
            dotColor: group.color,
            isSelected: viewModel.selectedGroupKey == key
        ) {
            viewModel.selectGroupTab(key)
        }
    }

    private var manageButton: some View {
        Button(action: onManageGroups) {
            HStack(spacing: 3) {
                Image(systemName: "slider.horizontal.3")
                    .font(.caption.weight(.semibold))
                Text("그룹 관리")
                    .mcFont(.label)
                    .lineLimit(1)
            }
            .foregroundStyle(Theme.textSecondary)
            .frame(minHeight: MCSpace.minTap)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("그룹 관리")
    }

    /// 글자 탭: 그룹 색 점 + 이름, 선택한 탭은 진한 글자 + 2pt 먹색 밑줄
    private func tab(
        title: String,
        dotColor: Color?,
        isSelected: Bool,
        action: @escaping () -> Void
    ) -> some View {
        Button {
            withMCAnimation(.state) {
                action()
            }
        } label: {
            VStack(spacing: 0) {
                HStack(spacing: 6) {
                    if let dotColor {
                        Circle()
                            .fill(dotColor)
                            .frame(width: 7, height: 7)
                    }
                    Text(title)
                        .mcFont(.label)
                        .lineLimit(1)
                }
                .foregroundStyle(isSelected ? Theme.text : Theme.textSecondary)
                .frame(minHeight: MCSpace.minTap - 2)

                Rectangle()
                    .fill(isSelected ? Theme.text : Color.clear)
                    .frame(height: 2)
            }
            .padding(.horizontal, tabPadding)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(title)
        .accessibilityAddTraits(isSelected ? .isSelected : [])
    }
}
