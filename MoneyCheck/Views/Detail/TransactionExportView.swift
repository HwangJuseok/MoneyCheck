import CoreTransferable
import SwiftUI
import UniformTypeIdentifiers

/// 설정 > 내역 내보내기: 엑셀·Numbers·구글 시트에서 여는 CSV 파일 (docs/csv-export.md, 웹 SettingsExportGroup과 같은 선택지)
struct TransactionExportView: View {
    @Bindable var viewModel: BudgetViewModel
    @State private var period: TransactionCSV.Period = .month
    /// "all" 또는 메인 화면에서 고른 그룹의 소문자 uuid
    @State private var groupKey: String = BudgetViewModel.allGroupKey
    @State private var file: CSVExportFile?
    @State private var count = 0

    private var yearMonth: String { viewModel.currentDate.yearMonthString }

    var body: some View {
        List {
            Text("엑셀·Numbers·구글 시트에서 열 수 있는 CSV 파일로 저장해요. 메인 화면에서 보고 있는 달과 그룹 탭을 기준으로 고르고, 지운 내역은 들어가지 않아요.")
                .mcFont(.caption)
                .foregroundStyle(Theme.textSecondary)
                .padding(.vertical, MCSpace.xs)
                .listRowBackground(Theme.background)

            Section {
                VStack(alignment: .leading, spacing: 6) {
                    Text("기간").mcFont(.body).foregroundStyle(Theme.text)
                    MCSegmentedPicker("기간", selection: $period) { periodLabel($0) }
                }
                .padding(.vertical, MCSpace.xs)
                if let group = viewModel.selectedPaymentGroup {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("그룹").mcFont(.body).foregroundStyle(Theme.text)
                        MCSegmentedPicker(
                            "그룹",
                            selection: $groupKey,
                            options: [BudgetViewModel.groupKey(for: group.id), BudgetViewModel.allGroupKey]
                        ) { key in
                            key == BudgetViewModel.allGroupKey ? "전체" : group.name
                        }
                    }
                    .padding(.vertical, MCSpace.xs)
                }
            }
            .listRowBackground(Theme.surface)

            Section {
                if let file, count > 0 {
                    ShareLink(item: file, preview: SharePreview(file.fileName)) {
                        SettingsRow(title: "내보내기", icon: "square.and.arrow.up", accessory: .none)
                    }
                } else {
                    SettingsRow(title: "내보내기", icon: "square.and.arrow.up", accessory: .none)
                        .opacity(0.4)
                        .accessibilityAddTraits(.isButton)
                        .accessibilityHint("내보낼 내역이 없어요")
                }
            } footer: {
                Text(count > 0
                     ? "내역 \(count)건을 \(TransactionCSV.fileName(period: period, yearMonth: yearMonth)) 파일로 만들어요"
                     : "이 기간에는 내보낼 내역이 없어요")
                    .mcFont(.caption)
                    .foregroundStyle(Theme.textSecondary)
            }
            .listRowBackground(Theme.surface)
        }
        .screenSettingsStyle(title: "내역 내보내기")
        .onAppear {
            groupKey = viewModel.selectedGroupKey
            refresh()
        }
        .onChange(of: period) { refresh() }
        .onChange(of: groupKey) { refresh() }
    }

    private func periodLabel(_ period: TransactionCSV.Period) -> String {
        switch period {
        case .month: return "\(viewModel.currentDate.month)월"
        case .year: return "\(viewModel.currentDate.year)년"
        case .all: return "전체"
        }
    }

    /// 고른 기간·그룹으로 파일 내용을 다시 만든다 (공유 시트를 열 때 바로 넘길 수 있게 미리).
    private func refresh() {
        let groupID = groupKey == BudgetViewModel.allGroupKey ? nil : groupKey
        let records = viewModel.csvExportRecords()
        let context = viewModel.csvExportContext()
        count = TransactionCSV.records(records, context: context, period: period, yearMonth: yearMonth, groupID: groupID).count
        let csv = TransactionCSV.build(records, context: context, period: period, yearMonth: yearMonth, groupID: groupID)
        file = CSVExportFile(fileName: TransactionCSV.fileName(period: period, yearMonth: yearMonth), data: Data(csv.utf8))
    }
}

/// 공유 시트로 넘기는 CSV 파일. 공유할 때 임시 폴더에 파일 이름 그대로 써서 넘긴다.
nonisolated struct CSVExportFile: Transferable, Sendable {
    let fileName: String
    let data: Data

    static var transferRepresentation: some TransferRepresentation {
        FileRepresentation(exportedContentType: .commaSeparatedText) { file in
            let folder = FileManager.default.temporaryDirectory.appendingPathComponent("csv-export-\(UUID().uuidString)", isDirectory: true)
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            let url = folder.appendingPathComponent(file.fileName)
            try file.data.write(to: url, options: .atomic)
            return SentTransferredFile(url)
        }
    }
}
