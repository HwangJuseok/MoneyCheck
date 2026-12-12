import SwiftUI
import SwiftData

/// 메인 화면 그룹 선택 줄: 둥근 캡슐 스위치 [전체][●그룹…] + 끝에 "그룹 관리" 원형 아이콘 버튼.
/// (docs/design-comps/README.md "그룹 선택 변형" 1안: 위 판 안 캡슐)
/// 위 판 안(상단 바와 2×2 요약 사이)에 두고 상단 색상(headerPanelStyle)을 따른다. 판 밖이면 일반 화면 색으로 그린다.
/// 살아 있는 그룹이 1개 이상일 때만 화면에 넣어 주세요(그룹을 안 쓰면 지금 화면과 같음). (docs/GROUPS_PLAN.md §0)
/// 탭 선택은 기기 로컬(mc.selectedGroupKey)에만 저장됩니다.
public struct GroupTabBar: View {
    var viewModel: BudgetViewModel
    /// "그룹 관리" 버튼 (메인 화면이 그룹 관리 시트를 엽니다)
    var onManageGroups: () -> Void

    @Environment(\.headerPanelStyle) private var panelStyle

    public init(viewModel: BudgetViewModel, onManageGroups: @escaping () -> Void) {
        self.viewModel = viewModel
        self.onManageGroups = onManageGroups
    }

    // MARK: 색 (판 안이면 상단 색상, 밖이면 테마)

    /// 캡슐 트랙 바탕 (panels.js cap)
    private var trackColor: Color { panelStyle?.cap ?? Theme.control }
    /// 고르지 않은 칸 글자, 고른 칸 바탕 (판 글자색)
    private var textColor: Color { panelStyle?.text ?? Theme.text }
    /// 고른 칸 글자, 그룹 색 점 테두리 (판 바탕색)
    private var panelBackground: Color { panelStyle?.background ?? Theme.surface }

    public var body: some View {
        HStack(spacing: MCSpace.xs) {
            ScrollView(.horizontal, showsIndicators: false) {
                // 캡슐 트랙: 위아래 3씩 + 칸 38 = 눌림 영역 44
                HStack(spacing: 0) {
                    allTab
                    ForEach(viewModel.paymentGroups) { group in
                        groupTab(group)
                    }
                }
                .padding(3)
                .background(trackColor, in: Capsule())
                .padding(.leading, MCSpace.screen)
                .padding(.trailing, MCSpace.xxs)
            }
            .scrollBounceBehavior(.basedOnSize, axes: .horizontal)
            manageButton
                // 보이는 원의 바깥 끝이 화면 여백(16)에 오도록 눌림 영역 여유(2)만큼 줄인다(상단 바와 같음).
                .padding(.trailing, MCSpace.screen - (MCSpace.minTap - CircleIconLabel.visibleSize) / 2)
        }
        // 위 판 상단 바처럼 접근성 1단계까지만 커진다(캡슐이 판을 다 차지하지 않게).
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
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

    /// "그룹 관리": 상단 바 버튼과 같은 원형 아이콘 버튼(판 버튼색 바탕 + 조절 아이콘)
    private var manageButton: some View {
        Button(action: onManageGroups) {
            CircleIconLabel(systemImage: "slider.horizontal.3")
        }
        .buttonStyle(.plain)
        .accessibilityLabel("그룹 관리")
    }

    /// 캡슐 칸: 그룹 색 점(판 바탕색 얇은 테) + 이름.
    /// 고른 칸은 판 글자색 캡슐 + 판 바탕색 굵은 글자(판 글자·바탕 대비 그대로라 AA), 나머지는 판 글자색.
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
            HStack(spacing: 6) {
                if let dotColor {
                    Circle()
                        .fill(dotColor)
                        .frame(width: 8, height: 8)
                        .padding(1.5)
                        .background(panelBackground, in: Circle())
                        .accessibilityHidden(true)
                }
                Text(title)
                    .mcFont(.label)
                    .fontWeight(isSelected ? .bold : .semibold)
                    .lineLimit(1)
            }
            .foregroundStyle(isSelected ? panelBackground : textColor)
            .padding(.horizontal, 14)
            .frame(minHeight: MCSpace.minTap - 6)
            .background {
                if isSelected {
                    Capsule().fill(textColor)
                }
            }
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(title)
        .accessibilityAddTraits(isSelected ? .isSelected : [])
    }
}
