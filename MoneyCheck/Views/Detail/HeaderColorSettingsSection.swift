import SwiftUI

/// 설정의 "상단 색상" 묶음 (docs/design-comps/S.html).
/// 안내 문구 + 고른 색이 바로 보이는 작은 미리보기 + 동그란 견본 6개(이름 포함).
/// 고르면 바로 적용되고 저장 버튼은 없다. 기기에만 저장(@AppStorage), 동기화하지 않는다.
/// VoiceOver: 묶음 이름 "상단 색상", 견본마다 한글 이름의 버튼, 고른 견본에 .isSelected.
struct HeaderColorSettingsSection: View {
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
            Text("달력 위 요약 칸에만 쓰여요. 테마와 따로 정하고, 어두운 화면에서는 같은 색이 어둡게 바뀌어요.")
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

    /// 미리보기: 고른 색의 판에 "12월 / 월간 합계 / 남은 예산 / 막대". 장식이라 읽어 주지 않는다.
    private var preview: some View {
        let style = HeaderPanelStyle(selection, scheme: colorScheme)
        return VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline) {
                MCNumberedText("12월", role: .subhead, numberSize: 16)
                    .fontWeight(.bold)
                    .foregroundStyle(style.text)
                Spacer(minLength: MCSpace.xs)
                Text("월간 합계")
                    .mcFont(.caption)
                    .foregroundStyle(style.label)
                MCMoneyText("2,281,750", role: .heading, size: 17)
                    .foregroundStyle(style.text)
            }
            HStack(alignment: .firstTextBaseline) {
                MCNumberedText("남은 예산 31,750원", role: .caption, numberSize: 13, numberWeight: .semibold)
                    .fontWeight(.bold)
                    .foregroundStyle(style.text)
                Spacer(minLength: MCSpace.xs)
                MCNumberedText("예산 97% 사용", role: .caption)
                    .foregroundStyle(style.label)
            }
            .padding(.top, 10)
            BudgetBar(progress: 0.97, track: style.track, fill: style.fill, warn: style.warn)
                .frame(height: 6)
                .padding(.top, 6)
        }
        .lineLimit(1)
        .minimumScaleFactor(0.7)
        .padding(.horizontal, 14)
        .padding(.top, 12)
        .padding(.bottom, 14)
        .background(style.background, in: RoundedRectangle(cornerRadius: MCRadius.md + 4, style: .continuous))
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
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
