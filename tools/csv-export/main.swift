// iOS TransactionCSV를 웹과 같은 예시 데이터(web/src/domain/fixtures/csv-export-sample.json)로 돌려
// 웹이 만든 기대 결과(csv-export-*.csv)와 바이트까지 같은지 본다. 실행: tools/csv-export/parity.sh
import Foundation

struct Sample: Decodable {
    struct Category: Decodable { let id: String; let name: String; let deleted: Bool }
    struct Group: Decodable { let id: String; let name: String; let deleted: Bool }
    struct Source: Decodable { let id: String; let name: String; let groupId: String?; let deleted: Bool }
    struct Tx: Decodable {
        let id: String; let occurredOn: String; let type: String; let amount: Double; let category: String
        let memo: String; let paymentSourceId: String?; let isRecurring: Bool; let deleted: Bool
    }
    struct Case: Decodable { let period: String; let yearMonth: String; let groupId: String?; let file: String }
    let categories: [Category]
    let paymentGroups: [Group]
    let paymentSources: [Source]
    let transactions: [Tx]
    let cases: [Case]
}

let builtIns: Set<String> = ["식비", "교통/차량", "의료비", "문화생활", "마트/생필품", "교육", "구독비", "월급", "보너스", "기타"]
let fixtures = URL(fileURLWithPath: CommandLine.arguments[1])
let sample = try JSONDecoder().decode(Sample.self, from: Data(contentsOf: fixtures.appendingPathComponent("csv-export-sample.json")))

// 앱(BudgetViewModel)과 같은 해석: 기본 카테고리는 그대로, 살아 있는 사용자 카테고리는 이름, 나머지는 "기타".
// iOS는 지운 행을 아예 지우므로(삭제 기록은 따로) deleted 행은 여기서 빼고 넘긴다.
let customNames = Dictionary(uniqueKeysWithValues: sample.categories.filter { !$0.deleted }.map { ($0.id.lowercased(), $0.name) })
func categoryName(_ key: String) -> String {
    if builtIns.contains(key) { return key }
    if key.hasPrefix("custom:"), let name = customNames[String(key.dropFirst(7)).lowercased()] { return name }
    return "기타"
}
let context = TransactionCSV.Context(
    sources: Dictionary(uniqueKeysWithValues: sample.paymentSources.filter { !$0.deleted }.map {
        ($0.id.lowercased(), TransactionCSV.Source(name: $0.name, groupID: $0.groupId?.lowercased()))
    }),
    groups: Dictionary(uniqueKeysWithValues: sample.paymentGroups.filter { !$0.deleted }.map { ($0.id.lowercased(), $0.name) })
)
let records = sample.transactions.filter { !$0.deleted }.map {
    TransactionCSV.Record(
        id: $0.id.lowercased(), dayKey: $0.occurredOn, type: $0.type, amount: $0.amount,
        categoryName: categoryName($0.category), paymentSourceID: $0.paymentSourceId?.lowercased(),
        memo: $0.memo, isRecurring: $0.isRecurring
    )
}

var failed = false
for c in sample.cases {
    let period = TransactionCSV.Period(rawValue: c.period)!
    let csv = TransactionCSV.build(records, context: context, period: period, yearMonth: c.yearMonth, groupID: c.groupId)
    let expected = try Data(contentsOf: fixtures.appendingPathComponent(c.file))
    let name = TransactionCSV.fileName(period: period, yearMonth: c.yearMonth)
    if Data(csv.utf8) == expected {
        print("같음  \(c.file)  (\(expected.count) bytes, 앱 파일 이름 \(name))")
    } else {
        failed = true
        print("다름  \(c.file)")
        let out = FileManager.default.temporaryDirectory.appendingPathComponent("ios-" + c.file)
        try Data(csv.utf8).write(to: out)
        print("      iOS 결과: \(out.path)")
    }
}
// 칸 단위 확인 (웹 csvExport.test.ts와 같은 값)
let checks: [(String, String)] = [
    (TransactionCSV.textCell("=1+2"), "'=1+2"),
    (TransactionCSV.textCell("\r\nx"), "\"'\r\nx\""),
    (TransactionCSV.textCell("a\r\nb"), "\"a\r\nb\""),
    (TransactionCSV.textCell("say \"hi\""), "\"say \"\"hi\"\"\""),
    (TransactionCSV.amount(55000.5), "55001"),
    (TransactionCSV.amount(-0.2), "0"),
    (TransactionCSV.amount(-1500), "-1500"),
    (TransactionCSV.amount(.nan), "0"),
    (TransactionCSV.amount(1e21), "0"),
    (TransactionCSV.fileName(period: .all, yearMonth: "2026-12"), "MoneyCheck-내역-전체.csv"),
]
for (got, want) in checks where got != want {
    failed = true
    print("칸 다름: \(got.debugDescription) != \(want.debugDescription)")
}
exit(failed ? 1 : 0)
