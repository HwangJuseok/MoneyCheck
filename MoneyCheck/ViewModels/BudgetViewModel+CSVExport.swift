import Foundation
import SwiftData

// 내역 내보내기 (docs/csv-export.md): 앱 데이터를 TransactionCSV 입력으로 바꾼다.
extension BudgetViewModel {
    /// 살아 있는 결제수단·그룹 (iOS는 지운 행을 저장소에서 지우므로 목록에 있는 것이 곧 살아 있는 것)
    func csvExportContext() -> TransactionCSV.Context {
        var sources: [String: TransactionCSV.Source] = [:]
        for source in paymentSources where !source.isDeleted {
            sources[source.id.uuidString.lowercased()] = TransactionCSV.Source(
                name: source.name,
                groupID: source.groupID?.uuidString.lowercased()
            )
        }
        var groups: [String: String] = [:]
        for group in paymentGroups where !group.isDeleted {
            groups[group.id.uuidString.lowercased()] = group.name
        }
        return TransactionCSV.Context(sources: sources, groups: groups)
    }

    /// 저장된 내역 전부 (반복 내역도 이미 만들어진 회차만. 미리 계산한 앞날 회차는 없다)
    func csvExportRecords() -> [TransactionCSV.Record] {
        transactions.filter { !$0.isDeleted }.map { transaction in
            TransactionCSV.Record(
                id: transaction.id.uuidString.lowercased(),
                dayKey: transaction.date.dayKeyString,
                type: transaction.type.rawValue,
                amount: transaction.amount,
                categoryName: resolvedCategory(for: transaction).name,
                paymentSourceID: transaction.paymentSourceID?.uuidString.lowercased(),
                memo: transaction.memo,
                isRecurring: transaction.isRecurring
            )
        }
    }
}
