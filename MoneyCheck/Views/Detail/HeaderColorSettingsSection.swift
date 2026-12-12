import SwiftUI

/// 설정의 "상단 색상" 묶음 (docs/design-comps/S.html).
/// 안내 문구 + 고른 색이 바로 보이는 작은 미리보기 + 동그란 견본 6개(이름 포함).
/// 고르면 바로 적용되고 저장 버튼은 없다. 기기에만 저장(@AppStorage), 동기화하지 않는다.
/// VoiceOver: 묶음 이름 "상단 색상", 견본마다 한글 이름의 버튼, 고른 견본에 .isSelected.
struct HeaderColorSettingsSection: View {
    var viewModel: BudgetViewModel
    @AppStorage(HeaderColor.storageKey) private var headerColorRaw = HeaderColor.defaultValue.rawValue
    @Environment(\.colorScheme) private var colorScheme

    private var selection: HeaderColor {
        HeaderColor(storedValue: headerColorRaw)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("상단 색상")
                .mcFont(.body)
                .fontWeight(.semibold)
                .foregroundStyle(Theme.text)
                .accessibilityAddTraits(.isHeader)
            Text("첫 화면 맨 위와 요약 칸에 쓰여요. 테마와 따로 정하고, 어두운 화면에서는 같은 색이 어둡게 바뀌어요.")
                .mcFont(.caption)
                .foregroundStyle(Theme.textSecondary)
                .lineSpacing(3)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, 3)

            preview
                .padding(.top, 14)

            swatches
                .padding(.top, MCSpace.md)
        }
        // 설정 행과 같은 좌우 여백(16)
        .padding(.horizontal, MCSpace.md)
        .padding(.top, MCSpace.md)
        .padding(.bottom, MCSpace.md)
        .frame(maxWidth: .infinity, alignment: .leading)
        .settingsGroupCard()
    }

    /// 미리보기: 실제 첫 화면 위쪽을 줄여 그린 것(첫 화면 구성과 같은 미리보기). 장식이라 읽어 주지 않는다.
    private var preview: some View {
        HomeScreenPreview(viewModel: viewModel, cropHeight: 300, displayWidth: 280, showsDeviceFrame: false)
            .clipShape(RoundedRectangle(cornerRadius: MCRadius.md + 4, style: .continuous))
            .overlay {
                RoundedRectangle(cornerRadius: MCRadius.md + 4, style: .continuous)
                    .strokeBorder(Theme.rule, lineWidth: 1)
            }
            .frame(maxWidth: .infinity)
            .accessibilityHidden(true)
    }

    private var swatches: some View {
        HStack(alignment: .top, spacing: 0) {
            ForEach(HeaderColor.allCases) { color in
                swatch(color)
                    .frame(maxWidth: .infinity)
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("상단 색상")
    }

    private func swatch(_ color: HeaderColor) -> some View {
        let isSelected = color == selection
        let style = HeaderPanelStyle(color, scheme: colorScheme)
        return Button {
            headerColorRaw = color.rawValue
        } label: {
            VStack(spacing: 6) {
                Circle()
                    .fill(style.background)
                    .frame(width: 40, height: 40)
                    .overlay {
                        if color.isLightSwatch && colorScheme != .dark {
                            Circle().strokeBorder(Color(uiColor: UIColor(mcHex: 0x1E2229, alpha: 0.16)), lineWidth: 1)
                        }
                    }
                    .overlay {
                        if isSelected {
                            Image(systemName: "checkmark")
                                .font(.system(size: 17, weight: .bold))
                                .foregroundStyle(style.text)
                        }
                    }
                    // 고른 견본: 3pt 틈 뒤에 2.5pt 파란 테
                    .padding(5.5)
                    .overlay {
                        if isSelected {
                            Circle().strokeBorder(Theme.actionFill, lineWidth: 2.5)
                        }
                    }
                Text(color.displayName)
                    .mcFont(.caption)
                    .fontWeight(isSelected ? .bold : .regular)
                    .foregroundStyle(isSelected ? Theme.text : Theme.textSecondary)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            .frame(minWidth: MCSpace.minTap, minHeight: MCSpace.minTap)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(color.displayName)
        .accessibilityAddTraits(isSelected ? .isSelected : [])
    }
}
