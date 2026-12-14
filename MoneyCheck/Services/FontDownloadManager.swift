import Foundation
import CoreText
import Combine

/// 처음 고를 때 내려받는 글자 스타일(명조체 = 고운바탕, Pretendard, 개구, 고운돋움, 도현, 감자꽃, 나눔펜, 하이멜로디,
/// 해바라기, 베이글)의 글꼴 파일.
/// 주아는 기본 글꼴이라 앱에 들어 있다(Fonts/MoneyCheckJua-Regular.ttf).
/// 앱에 넣지 않고 우리 웹 주소의 /fonts/ 아래(web/public/fonts, 글꼴마다 OFL 사용권 문서 포함)에서 받는다.
/// 원본 TTF가 3MB를 넘는 글꼴(고운바탕·고운돋움·개구·감자꽃·하이멜로디·나눔펜)은 iOS용으로 줄인 수정판을 받는다:
/// 한글은 KS X 1001 2,350자 + 자모, ASCII·Latin-1·흔한 기호와 앱 문구에 쓰는 글자만 남기고 힌팅을 뺐다
/// (tools/free-fonts/build.py, OFL에 따라 이름을 "MoneyCheck <이름>"으로 바꿈). 그 밖의 드문 글자(예: 똠)는
/// 시스템 글꼴로 이어 그린다. 웹은 전체 글자를 그대로 쓴다.
struct DownloadableFontSpec {
    /// /fonts/ 아래 폴더 이름 (웹과 같은 경로)
    let directory: String
    /// 받을 파일 (Regular, Bold 순)
    let fileNames: [String]
    /// 파일 안의 글꼴 패밀리 이름 (받은 파일이 맞는지 확인할 때 쓴다)
    let familyName: String
    /// 글자 스타일 행의 짧은 설명
    let summary: String
    /// 처음 받을 때의 대략적인 크기
    let sizeLabel: String
}

extension AppFontStyle {
    /// 내려받는 글자 스타일이면 받을 파일 정보, 기기에 있는 글꼴을 쓰는 스타일이면 nil
    var downloadSpec: DownloadableFontSpec? {
        switch self {
        case .serif:
            // iOS에는 기본 설치된 한글 명조가 없어 고운바탕(OFL)을 받는다. 받기 전에는 시스템 세리프(New York)로 보인다.
            return DownloadableFontSpec(directory: "gowunbatang",
                                        fileNames: ["MoneyCheckGowunBatang-Regular-ios.ttf", "MoneyCheckGowunBatang-Bold-ios.ttf"],
                                        familyName: "MoneyCheck Gowun Batang", summary: "부드러운 바탕", sizeLabel: "3.1MB")
        case .pretendard:
            return DownloadableFontSpec(directory: "pretendard", fileNames: ["Pretendard-Regular.otf", "Pretendard-Bold.otf"],
                                        familyName: "Pretendard", summary: "깔끔한 고딕", sizeLabel: "3.2MB")
        case .gaegu:
            // 숫자 0~9를 굵기마다 같은 폭으로 맞추고 줄인 수정판(v2). v1(줄이기만 한 파일)을 받아 둔 기기는 새 이름을 받는다.
            return DownloadableFontSpec(directory: "gaegu",
                                        fileNames: ["MoneyCheckGaegu-Regular-v2-ios.ttf", "MoneyCheckGaegu-Bold-v2-ios.ttf"],
                                        familyName: "MoneyCheck Gaegu", summary: "귀여운 손글씨", sizeLabel: "3.3MB")
        case .gowunDodum:
            return DownloadableFontSpec(directory: "gowundodum", fileNames: ["MoneyCheckGowunDodum-Regular-ios.ttf"],
                                        familyName: "MoneyCheck Gowun Dodum", summary: "부드러운 돋움", sizeLabel: "1.3MB")
        // 2026-12-13 추가: Google Fonts 공식 저장소(github.com/google/fonts, ofl/)의 글꼴, SIL OFL 1.1.
        // 한글은 모두 KS X 1001 2,350자 이상(감자꽃·하이멜로디·나눔펜은 11,172자 전부), 굵기는 해바라기만 두 벌.
        // 해바라기 말고는 숫자 폭이 제각각이라 숫자 0~9를 같은 폭으로 맞춘 수정판 "MoneyCheck <이름>"을 받는다
        // (tools/free-fonts/build.py. 나눔펜은 OFL 예약 이름 "Nanum"을 피해 "MoneyCheck Pen Script").
        // 파일 이름이 바뀌면 예전 파일 대신 새 파일을 받는다(registerFromDisk가 새 이름만 찾음).
        case .doHyeon:
            return DownloadableFontSpec(directory: "dohyeon", fileNames: ["MoneyCheckDoHyeon-Regular-ios.ttf"],
                                        familyName: "MoneyCheck Do Hyeon", summary: "굵고 반듯한 제목체", sizeLabel: "0.9MB")
        case .gamjaFlower:
            return DownloadableFontSpec(directory: "gamjaflower", fileNames: ["MoneyCheckGamjaFlower-Regular-ios.ttf"],
                                        familyName: "MoneyCheck Gamja Flower", summary: "동글동글 손글씨", sizeLabel: "1.2MB")
        case .nanumPen:
            return DownloadableFontSpec(directory: "nanumpenscript", fileNames: ["MoneyCheckPenScript-Regular-ios.ttf"],
                                        familyName: "MoneyCheck Pen Script", summary: "펜으로 쓴 손글씨", sizeLabel: "1.3MB")
        case .hiMelody:
            return DownloadableFontSpec(directory: "himelody", fileNames: ["MoneyCheckHiMelody-Regular-ios.ttf"],
                                        familyName: "MoneyCheck Hi Melody", summary: "발랄한 손글씨", sizeLabel: "1.2MB")
        case .sunflower:
            // 보통은 Medium(500), 굵게는 Bold
            return DownloadableFontSpec(directory: "sunflower", fileNames: ["Sunflower-Medium.ttf", "Sunflower-Bold.ttf"],
                                        familyName: "Sunflower", summary: "단정한 고딕", sizeLabel: "1.5MB")
        case .bagel:
            return DownloadableFontSpec(directory: "bagelfatone", fileNames: ["MoneyCheckBagelFatOne-Regular-ios.ttf"],
                                        familyName: "MoneyCheck Bagel Fat One", summary: "통통한 제목체", sizeLabel: "1.6MB")
        case .jua, .system, .rounded, .monospaced, .caption,
             .dongle, .ttunggle, .malang, .sseukssak, .kongal:
            return nil
        }
    }
}

/// 글꼴 파일을 받아 Application Support에 두고, 이 앱 안에서만 쓰도록(.process) 등록한다.
/// - 앱 시작: 저장된 스타일의 파일이 기기에 있으면 첫 화면 전에 등록한다(registerFromDisk).
///   없거나 깨졌으면 시스템 글꼴로 보이고, ThemeManager가 다시 받는다.
/// - 설정에서 고를 때: ensureAvailable로 받고 확인·등록한 뒤에 적용한다.
final class FontDownloadManager: ObservableObject {
    enum Status: Equatable {
        case notDownloaded
        /// 0...1, 전체 크기를 모르면 nil
        case downloading(progress: Double?)
        case failed
        case ready
    }

    static let shared = FontDownloadManager()

    @Published private(set) var statuses: [AppFontStyle: Status] = [:]

    /// 등록을 마친 스타일 → 글꼴 패밀리 이름 (MCTextRole이 Font.custom에 쓴다)
    private(set) static var registeredFamilies: [AppFontStyle: String] = [:]

    private var inFlight: [AppFontStyle: Task<Bool, Never>] = [:]

    /// 받은 파일의 크기 범위 (웹 서버가 없는 파일 대신 돌려주는 HTML 등을 거른다)
    private static let minimumFileBytes = 50_000
    private static let maximumFileBytes = 20_000_000

    /// 글꼴을 받는 주소. 출시 빌드는 항상 우리 웹 주소(AppConfig.webBaseURL)만 쓴다.
    static var baseURLString: String {
        #if DEBUG
        // 개발용: 실행 인자 -MCDebugFontBaseURL http://localhost:5390 (Debug 빌드에서만 읽는다)
        if let override = UserDefaults.standard.string(forKey: "MCDebugFontBaseURL"), !override.isEmpty {
            return override
        }
        #endif
        return AppConfig.webBaseURL
    }

    func status(for style: AppFontStyle) -> Status {
        if Self.registeredFamilies[style] != nil { return .ready }
        return statuses[style] ?? .notDownloaded
    }

    // MARK: 기기에 있는 파일 등록

    /// 기기에 받아 둔 파일로 등록한다. 내려받는 스타일이 아니면 true.
    /// 파일이 없거나 깨졌으면 false(깨진 파일은 지워서 다음에 다시 받게 한다).
    @discardableResult
    static func registerFromDisk(_ style: AppFontStyle) -> Bool {
        guard let spec = style.downloadSpec else { return true }
        if registeredFamilies[style] != nil { return true }
        guard let directory = fontsDirectory(for: spec, create: false) else { return false }
        var family: String?
        for name in spec.fileNames {
            let url = directory.appendingPathComponent(name)
            guard FileManager.default.fileExists(atPath: url.path) else { return false }
            guard let fileFamily = validatedFamily(at: url, spec: spec), register(url) else {
                try? FileManager.default.removeItem(at: url)
                return false
            }
            family = fileFamily
        }
        guard let family else { return false }
        registeredFamilies[style] = family
        return true
    }

    /// Application Support/Fonts/<폴더>. 다시 받을 수 있는 파일이라 기기 백업에서는 뺀다.
    private static func fontsDirectory(for spec: DownloadableFontSpec, create: Bool) -> URL? {
        guard let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first else { return nil }
        var root = support.appendingPathComponent("Fonts", isDirectory: true)
        let directory = root.appendingPathComponent(spec.directory, isDirectory: true)
        if create {
            do {
                try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
                var values = URLResourceValues()
                values.isExcludedFromBackup = true
                try? root.setResourceValues(values)
            } catch {
                return nil
            }
        }
        return directory
    }

    /// 파일이 글꼴(TrueType / OpenType)이고 기대한 패밀리면 그 패밀리 이름
    private static func validatedFamily(at url: URL, spec: DownloadableFontSpec) -> String? {
        guard let attributes = try? FileManager.default.attributesOfItem(atPath: url.path),
              let size = attributes[.size] as? Int,
              (minimumFileBytes...maximumFileBytes).contains(size),
              let handle = try? FileHandle(forReadingFrom: url) else { return nil }
        let header = (try? handle.read(upToCount: 4)) ?? Data()
        try? handle.close()
        let signatures: [[UInt8]] = [[0x00, 0x01, 0x00, 0x00], Array("OTTO".utf8), Array("true".utf8)]
        guard signatures.contains(Array(header)) else { return nil }
        guard let descriptors = CTFontManagerCreateFontDescriptorsFromURL(url as CFURL) as? [CTFontDescriptor],
              let family = descriptors.first.flatMap({ CTFontDescriptorCopyAttribute($0, kCTFontFamilyNameAttribute) as? String }),
              family == spec.familyName else { return nil }
        return family
    }

    /// 이 앱 안에서만 쓰도록 등록 (이미 등록돼 있으면 성공으로 본다)
    private static func register(_ url: URL) -> Bool {
        var error: Unmanaged<CFError>?
        if CTFontManagerRegisterFontsForURL(url as CFURL, .process, &error) { return true }
        guard let cfError = error?.takeRetainedValue() else { return false }
        return CFErrorGetCode(cfError) == CTFontManagerError.alreadyRegistered.rawValue
    }

    // MARK: 내려받기

    /// 글꼴을 쓸 수 있게 한다(기기에 없으면 받는다). 성공하면 true. 같은 스타일을 동시에 부르면 한 번만 받는다.
    func ensureAvailable(_ style: AppFontStyle) async -> Bool {
        guard let spec = style.downloadSpec else { return true }
        if Self.registerFromDisk(style) {
            statuses[style] = .ready
            return true
        }
        if let task = inFlight[style] { return await task.value }
        let task = Task { await download(style, spec: spec) }
        inFlight[style] = task
        let succeeded = await task.value
        inFlight[style] = nil
        return succeeded
    }

    private func download(_ style: AppFontStyle, spec: DownloadableFontSpec) async -> Bool {
        statuses[style] = .downloading(progress: nil)
        do {
            guard let directory = Self.fontsDirectory(for: spec, create: true) else { throw URLError(.cannotCreateFile) }
            let count = Double(spec.fileNames.count)
            for (index, name) in spec.fileNames.enumerated() {
                let destination = directory.appendingPathComponent(name)
                if FileManager.default.fileExists(atPath: destination.path) {
                    if Self.validatedFamily(at: destination, spec: spec) != nil { continue }
                    try? FileManager.default.removeItem(at: destination)
                }
                guard let url = Self.remoteURL(spec: spec, fileName: name) else { throw URLError(.badURL) }
                let observer = DownloadProgressObserver { fraction in
                    Task { @MainActor in
                        FontDownloadManager.shared.updateProgress(style, min(1, (Double(index) + fraction) / count))
                    }
                }
                let request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 60)
                let (temporaryURL, response) = try await URLSession.shared.download(for: request, delegate: observer)
                defer { try? FileManager.default.removeItem(at: temporaryURL) }
                guard (response as? HTTPURLResponse)?.statusCode == 200,
                      Self.validatedFamily(at: temporaryURL, spec: spec) != nil else { throw URLError(.cannotDecodeContentData) }
                try FileManager.default.moveItem(at: temporaryURL, to: destination)
            }
            Self.removeStaleFiles(in: directory, keeping: spec.fileNames)
            guard Self.registerFromDisk(style) else { throw URLError(.cannotDecodeContentData) }
            statuses[style] = .ready
            return true
        } catch {
            statuses[style] = .failed
            return false
        }
    }

    /// 폴더에서 지금 받을 파일이 아닌 것(글꼴을 고쳐 파일 이름이 바뀌기 전에 받은 옛 파일)을 지운다.
    /// 옛 파일은 등록하지 않으므로 쓰이지 않고 자리만 차지한다(감자꽃·하이멜로디는 12MB가 넘었다).
    private static func removeStaleFiles(in directory: URL, keeping names: [String]) {
        guard let contents = try? FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil) else { return }
        for url in contents where !names.contains(url.lastPathComponent) {
            try? FileManager.default.removeItem(at: url)
        }
    }

    private func updateProgress(_ style: AppFontStyle, _ progress: Double) {
        guard case .downloading = statuses[style] else { return }
        statuses[style] = .downloading(progress: progress)
    }

    /// <웹 주소>/fonts/<폴더>/<파일>
    private static func remoteURL(spec: DownloadableFontSpec, fileName: String) -> URL? {
        var base = baseURLString.trimmingCharacters(in: .whitespacesAndNewlines)
        while base.hasSuffix("/") {
            base.removeLast()
        }
        return URL(string: "\(base)/fonts/\(spec.directory)/\(fileName)")
    }
}

/// 내려받는 작업의 진행률(0...1)을 알려 준다. 서버가 전체 크기를 알려 주지 않으면 부르지 않는다.
private nonisolated final class DownloadProgressObserver: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
    private let onProgress: @Sendable (Double) -> Void
    private var observation: NSKeyValueObservation?

    init(onProgress: @escaping @Sendable (Double) -> Void) {
        self.onProgress = onProgress
    }

    func urlSession(_ session: URLSession, didCreateTask task: URLSessionTask) {
        observation = task.progress.observe(\.fractionCompleted, options: [.new]) { [onProgress] progress, _ in
            guard progress.totalUnitCount > 0 else { return }
            onProgress(progress.fractionCompleted)
        }
    }
}
