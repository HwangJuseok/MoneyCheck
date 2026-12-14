import Foundation

/// 내역 내보내기 (CSV). 규칙은 docs/csv-export.md. 웹 `web/src/domain/csvExport.ts`와 같은 데이터면 바이트까지 같은 파일을 만든다.
/// SwiftData·SwiftUI에 기대지 않는 순수 코드라 `tools/csv-export/parity.sh`가 이 파일만 따로 컴파일해 웹 결과와 비교한다.
nonisolated enum TransactionCSV {
    /// 보고 있는 달 / 그 해 / 전체
    enum Period: String, CaseIterable, Identifiable, Sendable {
        case month, year, all
        var id: String { rawValue }
    }

    /// 내역 한 줄의 원재료. 카테고리 이름은 앱이 미리 해석해서 넣는다(사용자 카테고리 이름, 없어진 것은 "기타").
    struct Record: Sendable {
        /// 소문자 uuid
        var id: String
        /// "yyyy-MM-dd" (로컬 달력 날짜)
        var dayKey: String
        /// TransactionType rawValue: "수입" / "지출" / "고정 지출"
        var type: String
        var amount: Double
        var categoryName: String
        /// 소문자 uuid, nil = 미지정
        var paymentSourceID: String?
        var memo: String
        var isRecurring: Bool
    }

    struct Source: Sendable {
        var name: String
        /// 소문자 uuid, nil = 그룹 없음
        var groupID: String?
    }

    /// 살아 있는 결제수단·그룹만 담는다 (키는 소문자 uuid).
    struct Context: Sendable {
        var sources: [String: Source]
        /// 그룹 id → 이름
        var groups: [String: String]
    }

    static let headers = ["날짜", "구분", "카테고리", "금액", "결제수단", "그룹", "메모", "고정 지출", "반복"]
    /// UTF-8 BOM: 엑셀은 이것이 있어야 CSV를 UTF-8로 읽는다.
    static let bom = "\u{FEFF}"
    static let lineEnding = "\r\n"
    static let unassignedSource = "미지정"
    static let flag = "O"

    /// 엑셀·Numbers·시트가 수식으로 읽는 첫 글자 (CSV 수식 주입)
    private static let formulaLeads: Set<Unicode.Scalar> = ["=", "+", "-", "@", "\t", "\r"]
    private static let quoteTriggers: Set<Unicode.Scalar> = ["\"", ",", "\r", "\n"]

    /// 글자 칸: 수식 첫 글자 앞에 작은따옴표, 그다음 RFC 4180 따옴표 처리.
    /// "\r\n"이 한 Character로 묶이므로 Character가 아니라 유니코드 스칼라로 본다(웹과 같은 결과).
    static func textCell(_ value: String) -> String {
        if let first = value.unicodeScalars.first, formulaLeads.contains(first) {
            return quote("'" + value)
        }
        return quote(value)
    }

    /// RFC 4180: 따옴표·쉼표·CR·LF가 있으면 큰따옴표로 감싸고 안의 큰따옴표는 두 번 쓴다.
    static func quote(_ value: String) -> String {
        guard value.unicodeScalars.contains(where: { quoteTriggers.contains($0) }) else { return value }
        return "\"" + value.replacingOccurrences(of: "\"", with: "\"\"") + "\""
    }

    /// 금액 칸: 쉼표·"원" 없는 정수. 웹 Math.floor(x + 0.5)와 같게 반올림한다.
    static func amount(_ value: Double) -> String {
        guard value.isFinite else { return "0" }
        let rounded = (value + 0.5).rounded(.down)
        guard abs(rounded) < 9.0e15 else { return "0" }
        return String(Int64(rounded))
    }

    /// MoneyCheck-내역-2026-12.csv / MoneyCheck-내역-2026.csv / MoneyCheck-내역-전체.csv
    static func fileName(period: Period, yearMonth: String) -> String {
        "MoneyCheck-내역-\(suffix(period: period, yearMonth: yearMonth) ?? "전체").csv"
    }

    /// 기간 접두어 ("2026-12" / "2026"), 전체면 nil
    private static func suffix(period: Period, yearMonth: String) -> String? {
        switch period {
        case .month: return String(yearMonth.prefix(7))
        case .year: return String(yearMonth.prefix(4))
        case .all: return nil
        }
    }

    /// 내역의 (살아 있는) 결제수단이 속한 (살아 있는) 그룹 id
    static func groupID(of record: Record, in context: Context) -> String? {
        guard let sourceID = record.paymentSourceID,
              let groupID = context.sources[sourceID]?.groupID,
              context.groups[groupID] != nil else { return nil }
        return groupID
    }

    /// 파일에 들어갈 내역: 기간·그룹에 맞는 것을 날짜, 그다음 id 순으로 (입력 시각은 저장하지 않으므로).
    static func records(
        _ records: [Record],
        context: Context,
        period: Period,
        yearMonth: String,
        groupID: String?
    ) -> [Record] {
        let prefix = suffix(period: period, yearMonth: yearMonth)
        let group = groupID?.lowercased()
        return records
            .filter { record in
                if let prefix, !record.dayKey.hasPrefix(prefix) { return false }
                if let group, Self.groupID(of: record, in: context) != group { return false }
                return true
            }
            .sorted { lhs, rhs in
                if lhs.dayKey != rhs.dayKey { return lhs.dayKey.utf8.lexicographicallyPrecedes(rhs.dayKey.utf8) }
                return lhs.id.utf8.lexicographicallyPrecedes(rhs.id.utf8)
            }
    }

    /// 파일 전체: BOM + 머리줄 + 내역 한 줄씩, 모든 줄 끝은 CRLF.
    static func build(
        _ input: [Record],
        context: Context,
        period: Period,
        yearMonth: String,
        groupID: String?
    ) -> String {
        var lines = [headers.map(textCell).joined(separator: ",")]
        for record in records(input, context: context, period: period, yearMonth: yearMonth, groupID: groupID) {
            let source = record.paymentSourceID.flatMap { context.sources[$0] }
            let groupName = Self.groupID(of: record, in: context).flatMap { context.groups[$0] } ?? ""
            let cells = [
                textCell(record.dayKey),
                textCell(record.type == "수입" ? "수입" : "지출"),
                textCell(record.categoryName),
                amount(record.amount),
                textCell(source?.name ?? unassignedSource),
                textCell(groupName),
                textCell(record.memo),
                textCell(record.type == "고정 지출" ? flag : ""),
                textCell(record.isRecurring ? flag : "")
            ]
            lines.append(cells.joined(separator: ","))
        }
        return bom + lines.map { $0 + lineEnding }.joined()
    }
}
