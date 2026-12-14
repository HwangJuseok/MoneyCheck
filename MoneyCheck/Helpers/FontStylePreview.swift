import SwiftUI
import CoreText

/// 글꼴 미리보기. 글꼴 목록의 행마다 그 글꼴의 이름을 그 글꼴로 크게 그려서(이름이 곧 미리보기)
/// 고르기 전에 모양을 볼 수 있게 한다 (웹 data/fontPreview.ts, FontStylePreviewRow.tsx).
///
/// 내려받는 스타일(명조체 = 고운바탕, Pretendard, 개구, 고운돋움, 도현·감자꽃·나눔펜·하이멜로디·해바라기·베이글)은 처음 고를 때 전체 파일을 받으므로, 앱에는 그 스타일 이름의
/// 글자만 담은 작은 글꼴(Fonts/MCPreview-*.ttf|otf, 각 2~4KB, Regular)을 넣어 둔다.
/// tools/preview-fonts/build_previews.py가 만들고, 이름(rawValue)을 바꾸면 다시 돌린다. 사용권: Fonts/MCPreview-OFL.txt
/// (SIL OFL 1.1, Pretendard의 예약 글꼴 이름 때문에 모두 "MC Preview …"로 이름을 바꿈. 나눔펜은 예약 이름 "Nanum"을
/// 피해 "MC Preview Pen Script").
/// 전체 글꼴을 받아 등록한 뒤에는 그 글꼴로 그린다. 기본 글꼴 주아는 앱에 전체가 들어 있어 미리보기 글꼴이 없다.
enum FontStylePreview {
    /// 미리보기 글꼴 파일을 처음 쓸 때 한 번만 이 앱 안에(.process) 등록한다.
    private static let registered: Void = {
        let urls = ["ttf", "otf"].flatMap { ext in
            (Bundle.main.urls(forResourcesWithExtension: ext, subdirectory: nil) ?? [])
                + (Bundle.main.urls(forResourcesWithExtension: ext, subdirectory: "Fonts") ?? [])
        }
        for url in urls where url.lastPathComponent.hasPrefix("MCPreview-") {
            var error: Unmanaged<CFError>?
            if !CTFontManagerRegisterFontsForURL(url as CFURL, .process, &error) {
                // 이미 등록된 경우는 무시한다.
                error?.release()
            }
        }
    }()

    /// 내려받는 스타일의 미리보기 글꼴 패밀리 이름. 기기 글꼴을 쓰는 스타일이면 nil.
    static func previewFamily(for style: AppFontStyle) -> String? {
        switch style {
        case .serif: return "MC Preview Gowun Batang"
        case .pretendard: return "MC Preview Clean Gothic"
        case .gaegu: return "MC Preview Gaegu"
        case .gowunDodum: return "MC Preview Gowun Dodum"
        case .doHyeon: return "MC Preview Do Hyeon"
        case .gamjaFlower: return "MC Preview Gamja Flower"
        case .nanumPen: return "MC Preview Pen Script"
        case .hiMelody: return "MC Preview Hi Melody"
        case .sunflower: return "MC Preview Sunflower"
        case .bagel: return "MC Preview Bagel Fat One"
        case .jua, .system, .rounded, .monospaced, .caption: return nil
        case .dongle, .ttunggle, .malang, .sseukssak, .kongal: return nil
        }
    }

    /// 행 이름을 그 스타일로 그리는 글꼴(크기는 호출하는 쪽이 Dynamic Type에 맞춰 준다).
    /// 직접 만든 글꼴은 앱에 든 그 글꼴(보통), 주아·기기 글꼴이 있거나 이미 받아 둔 스타일은 그 글꼴,
    /// 아직 받지 않은 스타일은 미리보기 글꼴(없는 글자는 시스템 글꼴로 이어 그림),
    /// 글꼴이 없으면 시스템 글꼴의 비슷한 모양. "얇은 캡션"만 가늘게.
    static func nameFont(for style: AppFontStyle, size: CGFloat) -> Font {
        if let postScriptName = style.handmadePostScriptName(bold: false) {
            return .custom(postScriptName, fixedSize: size)
        }
        let weight: Font.Weight = style == .caption ? .light : .regular
        // 손글씨 글꼴은 실제 화면처럼 크기 보정(AppFontStyle.sizeScale)을 곱한다(미리보기 글꼴도 같은 모양).
        if let family = style.registeredFamily {
            return .custom(family, fixedSize: size * style.sizeScale).weight(weight)
        }
        if let family = previewFamily(for: style) {
            _ = registered
            return .custom(family, fixedSize: size * style.sizeScale)
        }
        return .system(size: size, weight: weight, design: style.systemDesign)
    }
}

/// 글꼴 목록의 한 행: 이름을 그 글꼴로 크게, 필요하면 그 아래 작은 한 줄, 고른 행에는 오른쪽 체크 표시.
/// 다른 글꼴 목록도 쓸 수 있게 글꼴과 둘째 줄을 밖에서 받는다.
struct FontChoiceRow<Detail: View>: View {
    let name: String
    let font: Font
    let selected: Bool
    @ViewBuilder let detail: () -> Detail

    var body: some View {
        HStack(spacing: MCSpace.sm) {
            VStack(alignment: .leading, spacing: MCSpace.xxs) {
                Text(name)
                    .font(font)
                    .foregroundStyle(Theme.text)
                    .lineLimit(1)
                detail()
            }
            Spacer(minLength: 0)
            if selected {
                Image(systemName: "checkmark.circle.fill").foregroundStyle(Theme.accent)
            }
        }
        .padding(.vertical, MCSpace.xxs)
        .contentShape(Rectangle())
    }
}

/// 글꼴 스타일 한 행. 내려받는 스타일은 둘째 줄에 설명·크기, 받는 중, 실패를 보여 준다.
struct FontStylePreviewRow: View {
    let style: AppFontStyle
    let selected: Bool
    @ObservedObject private var downloads = FontDownloadManager.shared
    /// 이름 크기 21pt, Dynamic Type을 따른다.
    @ScaledMetric(relativeTo: .title3) private var nameSize: CGFloat = 21

    init(style: AppFontStyle, selected: Bool) {
        self.style = style
        self.selected = selected
    }

    var body: some View {
        FontChoiceRow(name: style.displayName, font: FontStylePreview.nameFont(for: style, size: nameSize), selected: selected) {
            if let spec = style.downloadSpec {
                downloadStatusLine(spec)
            } else if style.isHandmade, !style.usesHandmadeFont {
                // 준비 중인 직접 만든 글꼴(다른 기기·백업에서 고른 경우)은 그동안 시스템 글꼴로 보인다.
                Text("아직 준비 중이라 지금은 시스템 글꼴로 보여요")
                    .mcFont(.caption)
                    .foregroundStyle(Theme.textSecondary)
            }
        }
    }

    /// 내려받는 스타일 행의 둘째 줄: 설명·크기, 받는 중, 실패
    @ViewBuilder
    private func downloadStatusLine(_ spec: DownloadableFontSpec) -> some View {
        switch downloads.status(for: style) {
        case .downloading(let progress):
            HStack(spacing: MCSpace.xs) {
                ProgressView().controlSize(.mini)
                Text(progress.map { "내려받는 중이에요 \(Int(($0 * 100).rounded()))%" } ?? "내려받는 중이에요")
                    .mcFont(.caption)
                    .foregroundStyle(Theme.textSecondary)
                    .monospacedDigit()
            }
        case .failed:
            Text("글꼴을 받지 못했어요. 다시 눌러 주세요.")
                .mcFont(.caption)
                .foregroundStyle(Theme.danger)
        case .notDownloaded:
            Text("\(spec.summary) · 처음 고를 때 \(spec.sizeLabel)를 내려받아요")
                .mcFont(.caption)
                .foregroundStyle(Theme.textSecondary)
        case .ready:
            Text(spec.summary)
                .mcFont(.caption)
                .foregroundStyle(Theme.textSecondary)
        }
    }
}
