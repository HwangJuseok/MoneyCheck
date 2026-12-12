import SwiftUI

/// 메인 상단 제목(예: "12월")을 누르면 뜨는 연도·월 선택 팝오버입니다. 웹 MonthPicker와 같은 동작입니다.
/// ‹ 연도 › 로 보이는 연도만 바꾸고(2000년 ~ 올해+5년), 월을 누르면 달력이 그 달로 이동합니다.
struct MonthYearPicker: View {
    static let minYear = 2000

    let currentDate: Date
    let today: Date
    let onPick: (_ year: Int, _ month: Int) -> Void
    let onToday: () -> Void

    @State private var shownYear: Int

    init(
        currentDate: Date,
        today: Date = Date(),
        onPick: @escaping (_ year: Int, _ month: Int) -> Void,
        onToday: @escaping () -> Void
    ) {
        self.currentDate = currentDate
        self.today = today
        self.onPick = onPick
        self.onToday = onToday
        _shownYear = State(initialValue: min(max(currentDate.year, Self.minYear), Self.maxYear(today: today)))
    }

    /// 고를 수 있는 마지막 연도: 올해 + 5년
    static func maxYear(today: Date) -> Int {
        today.year + 5
    }

    private var canGoBack: Bool { shownYear - 1 >= Self.minYear }
    private var canGoForward: Bool { shownYear + 1 <= Self.maxYear(today: today) }

    private let columns = Array(repeating: GridItem(.flexible(), spacing: 6), count: 3)

    var body: some View {
        VStack(spacing: 8) {
            header

            LazyVGrid(columns: columns, spacing: 6) {
                ForEach(1...12, id: \.self) { month in
                    monthButton(month)
                }
            }

            // 보조(secondary) 버튼: paper-pressed + ink
            Button(action: onToday) {
                Text("오늘")
                    .fontWeight(.semibold)
                    .mcFont(.subhead)
                    .foregroundStyle(Theme.text)
                    .frame(maxWidth: .infinity, minHeight: MCSpace.minTap)
                    .background(Theme.control, in: RoundedRectangle(cornerRadius: MCRadius.md))
                    .contentShape(RoundedRectangle(cornerRadius: MCRadius.md))
            }
            .buttonStyle(.plain)
            .padding(.top, 2)
        }
        .padding(MCSpace.sm)
        .frame(width: 264)
        .presentationBackground(Theme.surface)
    }

    private var header: some View {
        HStack {
            yearArrow(systemImage: "chevron.left", label: "이전 연도", enabled: canGoBack) {
                shownYear -= 1
            }

            Spacer()

            Text(verbatim: "\(shownYear)년")
                .monospacedDigit()
                .mcFont(.heading)
                .foregroundStyle(Theme.text)

            Spacer()

            yearArrow(systemImage: "chevron.right", label: "다음 연도", enabled: canGoForward) {
                shownYear += 1
            }
        }
    }

    private func yearArrow(systemImage: String, label: String, enabled: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: systemImage)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(enabled ? Theme.textSecondary : Theme.faded)
                .frame(width: MCSpace.minTap, height: MCSpace.minTap)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(!enabled)
        .accessibilityLabel(label)
    }

    private func monthButton(_ month: Int) -> some View {
        let isSelected = shownYear == currentDate.year && month == currentDate.month
        let isTodayMonth = shownYear == today.year && month == today.month

        return Button {
            onPick(shownYear, month)
        } label: {
            Text(verbatim: "\(month)월")
                .fontWeight(isSelected || isTodayMonth ? .semibold : nil)
                .monospacedDigit()
                .mcFont(.subhead)
                .foregroundStyle(isSelected ? Theme.onAccent : Theme.text)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
                .frame(maxWidth: .infinity, minHeight: MCSpace.minTap)
                .background {
                    // 선택한 달 = 강조색 채움, 이번 달 = 강조색 1.5pt 테두리
                    if isSelected {
                        RoundedRectangle(cornerRadius: MCRadius.sm)
                            .fill(Theme.accent)
                    } else if isTodayMonth {
                        RoundedRectangle(cornerRadius: MCRadius.sm)
                            .strokeBorder(Theme.accent, lineWidth: 1.5)
                    }
                }
                .contentShape(RoundedRectangle(cornerRadius: MCRadius.sm))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text(verbatim: "\(shownYear)년 \(month)월"))
        .accessibilityAddTraits(isSelected ? .isSelected : [])
    }
}
