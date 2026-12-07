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
        HStack(spacing: 8) {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    allTab
                    ForEach(viewModel.paymentGroups) { group in
                        groupTab(group)
                    }
                }
                .padding(.leading, 16)
                .padding(.trailing, 4)
                .padding(.vertical, 2)
            }
            manageButton
                .padding(.trailing, 16)
        }
    }

    private var allTab: some View {
        let key = BudgetViewModel.allGroupKey
        return tab(
            title: "전체",
            dotColor: nil,
            activeColor: Theme.accentColor,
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
            activeColor: group.color,
            isSelected: viewModel.selectedGroupKey == key
        ) {
            viewModel.selectGroupTab(key)
        }
    }

    private var manageButton: some View {
        Button(action: onManageGroups) {
            HStack(spacing: 3) {
                Image(systemName: "slider.horizontal.3")
                    .font(.system(size: 11, weight: .semibold))
                Text("그룹 관리")
                    .font(.system(size: 12, weight: .semibold))
                    .lineLimit(1)
            }
            .foregroundColor(.appSecondary)
            .frame(height: 30)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("그룹 관리")
    }

    private func tab(
        title: String,
        dotColor: Color?,
        activeColor: Color,
        isSelected: Bool,
        action: @escaping () -> Void
    ) -> some View {
        Button {
            withAnimation(.easeInOut(duration: 0.2)) {
                action()
            }
        } label: {
            HStack(spacing: 5) {
                if let dotColor, !isSelected {
                    Circle()
                        .fill(dotColor)
                        .frame(width: 7, height: 7)
                }
                Text(title)
                    .font(.system(size: 13, weight: .semibold))
                    .lineLimit(1)
            }
            .padding(.horizontal, 14)
            .frame(height: 30)
            .foregroundColor(isSelected ? .white : .primary)
            .background(
                Capsule()
                    .fill(isSelected ? activeColor : Color.appSurface)
            )
        }
        .buttonStyle(.plain)
        .accessibilityLabel(title)
        .accessibilityAddTraits(isSelected ? .isSelected : [])
    }
}
