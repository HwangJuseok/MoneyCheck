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
        HStack(spacing: MCSpace.sm) {
            ScrollView(.horizontal, showsIndicators: false) {
                // 세그먼트 트랙 (시안 D·C): control 바탕 반경 11, 고른 칸은 surface 반경 9
                HStack(spacing: 0) {
                    allTab
                    ForEach(viewModel.paymentGroups) { group in
                        groupTab(group)
                    }
                }
                .padding(3)
                .background(
                    Theme.control,
                    in: RoundedRectangle(cornerRadius: MCSegmentedPicker<Int>.trackRadius, style: .continuous)
                )
                .padding(.leading, MCSpace.screen)
                .padding(.trailing, MCSpace.xxs)
            }
            .scrollBounceBehavior(.basedOnSize, axes: .horizontal)
            manageButton
                .padding(.trailing, MCSpace.screen)
        }
    }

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

    /// "그룹 관리": 동작 파랑 글자 + 조절 아이콘 (시안 D)
    private var manageButton: some View {
        Button(action: onManageGroups) {
            HStack(spacing: 5) {
                Image(systemName: "slider.horizontal.3")
                    .font(.footnote.weight(.semibold))
                Text("그룹 관리")
                    .mcFont(.label)
                    .lineLimit(1)
            }
            .foregroundStyle(Theme.accent)
            .frame(minHeight: MCSpace.minTap)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("그룹 관리")
    }

    /// 세그먼트 칸: 그룹 색 점 + 이름. 고른 칸은 surface 바탕 + 먹색 굵은 글자, 나머지는 보조 글자.
    /// 칸 38 + 트랙 위아래 3씩 = 눌림 영역 44
    private func tab(
        title: String,
        dotColor: Color?,
        isSelected: Bool,
        action: @escaping () -> Void
    ) -> some View {
        let shape = RoundedRectangle(cornerRadius: MCSegmentedPicker<Int>.segmentRadius, style: .continuous)
        return Button {
            withMCAnimation(.state) {
                action()
            }
        } label: {
            HStack(spacing: 6) {
                if let dotColor {
                    Circle()
                        .fill(dotColor)
                        .frame(width: 8, height: 8)
                        .accessibilityHidden(true)
                }
                Text(title)
                    .mcFont(.label)
                    .fontWeight(isSelected ? .bold : .semibold)
                    .lineLimit(1)
            }
            .foregroundStyle(isSelected ? Theme.text : Theme.textSecondary)
            .padding(.horizontal, 14)
            .frame(minHeight: MCSpace.minTap - 6)
            .background {
                if isSelected {
                    shape.fill(Theme.surface)
                    shape.strokeBorder(Theme.cardEdge, lineWidth: 1)
                }
            }
            .contentShape(shape)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(title)
        .accessibilityAddTraits(isSelected ? .isSelected : [])
    }
}
