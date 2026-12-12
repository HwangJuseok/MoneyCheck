import SwiftUI

/// 세그먼트 (시안 D·C의 그룹 세그먼트와 같은 모양). 웹 SegmentedControl과 같은 모양으로 그린다:
/// 트랙 Theme.control(반경 11), 선택 칸 Theme.surface + 1pt Theme.rule(반경 9, 그림자 없음), 글자 label 역할, 눌림 높이 44.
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
        .background(Theme.control, in: RoundedRectangle(cornerRadius: Self.trackRadius, style: .continuous))
        .mcAnimation(.state, value: selection)
        .accessibilityElement(children: .contain)
        .accessibilityLabel(title)
    }

    /// 트랙 반경 (시안 11)
    static var trackRadius: CGFloat { 11 }
    /// 선택 칸 반경 (시안 9)
    static var segmentRadius: CGFloat { 9 }

    private func segment(_ option: Option) -> some View {
        let isSelected = selection == option
        let shape = RoundedRectangle(cornerRadius: Self.segmentRadius, style: .continuous)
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
