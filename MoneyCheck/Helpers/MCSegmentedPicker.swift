import SwiftUI

/// 따뜻한 세그먼트(pill). 시스템 세그먼트의 선택 칸이 어둡게에서 차가운 회색이라
/// 웹 SegmentedControl과 같은 모양으로 그린다: 트랙 paper-pressed(Theme.control, 반경 12),
/// 선택 칸 paper-fresh(Theme.surface) + 1pt rule(반경 8), 글자 label 역할, 눌림 높이 44.
/// 접근성: 묶음 이름 = title(기존 Picker 제목), 고른 칸에 .isSelected.
struct MCSegmentedPicker<Option: Hashable>: View {
    private let title: String
    @Binding private var selection: Option
    private let options: [Option]
    private let label: (Option) -> String

    init(
        _ title: String,
        selection: Binding<Option>,
        options: [Option],
        label: @escaping (Option) -> String
    ) {
        self.title = title
        self._selection = selection
        self.options = options
        self.label = label
    }

    var body: some View {
        HStack(spacing: 2) {
            ForEach(options, id: \.self) { option in
                segment(option)
            }
        }
        .padding(3)
        .background(Theme.control, in: RoundedRectangle(cornerRadius: MCRadius.md, style: .continuous))
        .mcAnimation(.state, value: selection)
        .accessibilityElement(children: .contain)
        .accessibilityLabel(title)
    }

    private func segment(_ option: Option) -> some View {
        let isSelected = selection == option
        let shape = RoundedRectangle(cornerRadius: MCRadius.sm, style: .continuous)
        return Button {
            selection = option
        } label: {
            Text(label(option))
                .mcFont(.label)
                .foregroundStyle(isSelected ? Theme.text : Theme.textSecondary)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
                .padding(.horizontal, MCSpace.xs)
                // 칸 38 + 트랙 위아래 3씩 = 눌림 영역 44
                .frame(maxWidth: .infinity, minHeight: MCSpace.minTap - 6)
                .background {
                    if isSelected {
                        shape.fill(Theme.surface)
                        shape.strokeBorder(Theme.rule, lineWidth: 1)
                    }
                }
                .contentShape(shape)
        }
        // 목록(List/Form) 행 안에서도 칸마다 따로 눌리도록 plain
        .buttonStyle(.plain)
        .accessibilityAddTraits(isSelected ? .isSelected : [])
    }
}

extension MCSegmentedPicker where Option: CaseIterable, Option.AllCases == [Option] {
    /// 모든 경우(allCases)를 순서대로 보여 준다.
    init(_ title: String, selection: Binding<Option>, label: @escaping (Option) -> String) {
        self.init(title, selection: selection, options: Option.allCases, label: label)
    }
}
