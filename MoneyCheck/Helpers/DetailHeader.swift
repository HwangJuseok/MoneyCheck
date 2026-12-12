import SwiftUI

public struct DetailHeader: View {
    let title: String
    let action: () -> Void

    public init(title: String, action: @escaping () -> Void) {
        self.title = title
        self.action = action
    }

    public var body: some View {
        HStack(spacing: 0) {
            CircularBackButton(action: action)
            Spacer(minLength: MCSpace.xs)
            Text(title)
                .mcFont(.heading)
                .foregroundStyle(Theme.text)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
                .accessibilityAddTraits(.isHeader)
            Spacer(minLength: MCSpace.xs)
            Color.clear.frame(width: MCSpace.minTap, height: MCSpace.minTap)
        }
        // 보이는 원의 왼쪽 끝이 화면 여백(16)에 오도록 눌림 영역 여유(2)만큼 줄인다.
        .padding(.horizontal, MCSpace.screen - (MCSpace.minTap - CircleIconLabel.visibleSize) / 2)
        .padding(.top, MCSpace.xs)
        .padding(.bottom, MCSpace.sm)
        .background(Theme.background)
    }
}
