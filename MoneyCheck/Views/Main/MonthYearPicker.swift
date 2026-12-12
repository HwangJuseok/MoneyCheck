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

            Button(action: onToday) {
                Text("오늘")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(Theme.accentColor)
                    .frame(maxWidth: .infinity, minHeight: 38)
                    .background(Theme.accentColor.opacity(0.12), in: RoundedRectangle(cornerRadius: 10))
                    .contentShape(RoundedRectangle(cornerRadius: 10))
            }
            .buttonStyle(.plain)
            .padding(.top, 2)
        }
        .padding(12)
        .frame(width: 264)
        .presentationBackground(Color.appSurface)
    }

    private var header: some View {
        HStack {
            yearArrow(systemImage: "chevron.left", label: "이전 연도", enabled: canGoBack) {
                shownYear -= 1
            }

            Spacer()

            Text(verbatim: "\(shownYear)년")
                .font(.system(size: 16, weight: .semibold))
                .foregroundStyle(Color.appPrimary)
                .monospacedDigit()

            Spacer()

            yearArrow(systemImage: "chevron.right", label: "다음 연도", enabled: canGoForward) {
                shownYear += 1
            }
        }
    }

    private func yearArrow(systemImage: String, label: String, enabled: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: systemImage)
                .font(.system(size: 14, weight: .bold))
                .foregroundStyle(enabled ? Color.appSecondary : Color.appSecondary.opacity(0.35))
                .frame(width: 34, height: 34)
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
                .font(.system(size: 15, weight: isSelected ? .bold : (isTodayMonth ? .semibold : .medium)))
                .foregroundStyle(isSelected ? Color.white : Color.appPrimary)
                .frame(maxWidth: .infinity, minHeight: 40)
                .background {
                    if isSelected {
                        RoundedRectangle(cornerRadius: 10)
                            .fill(Theme.accentColor)
                    } else if isTodayMonth {
                        RoundedRectangle(cornerRadius: 10)
                            .stroke(Color.appSecondary, lineWidth: 1)
                    }
                }
                .contentShape(RoundedRectangle(cornerRadius: 10))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text(verbatim: "\(shownYear)년 \(month)월"))
        .accessibilityAddTraits(isSelected ? .isSelected : [])
    }
}
