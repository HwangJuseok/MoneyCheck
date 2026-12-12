import SwiftUI

public struct CircularBackButton: View {
    private let action: () -> Void

    public init(action: @escaping () -> Void) {
        self.action = action
    }

    public var body: some View {
        Button(action: action) {
            CircleIconLabel(systemImage: "chevron.left")
        }
        .accessibilityLabel("뒤로")
    }
}

/// 원형 아이콘 버튼의 모양: 보이는 원 40pt + 눌림 영역 44pt.
/// 상단 바의 원형 버튼(뒤로·목록·그래프·검색·설정)이 같이 쓴다.
/// 메인 화면 위 판 안에서는 상단 색상(headerPanelStyle)의 버튼 바탕·글자 색을 쓴다.
public struct CircleIconLabel: View {
    /// 보이는 원 지름
    public static let visibleSize: CGFloat = 40

    @Environment(\.headerPanelStyle) private var panelStyle
    private let systemImage: String

    public init(systemImage: String) {
        self.systemImage = systemImage
    }

    public var body: some View {
        Image(systemName: systemImage)
            .font(.system(.body, weight: .semibold))
            .foregroundStyle(panelStyle?.text ?? Theme.text)
            // 원 크기가 고정이라 아이콘이 원 밖으로 커지지 않게 막는다.
            .dynamicTypeSize(...DynamicTypeSize.xxLarge)
            .frame(width: Self.visibleSize, height: Self.visibleSize)
            .background(panelStyle?.button ?? Theme.control, in: Circle())
            .frame(width: MCSpace.minTap, height: MCSpace.minTap)
            .contentShape(Rectangle())
    }
}
