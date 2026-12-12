import Foundation
import SwiftUI

public enum TransactionType: String, Codable, CaseIterable, Identifiable {
    case income = "수입"
    case expense = "지출"
    case fixedExpense = "고정 지출"
    
    public var id: String { self.rawValue }
    
    /// 금액·표시 색. 테마의 역할 색(DesignTokens.swift)을 따른다. 색만으로 구분하지 말고 +/- 부호와 함께 쓴다.
    public var color: Color {
        switch self {
        case .income: return Theme.income
        case .expense: return Theme.expense
        case .fixedExpense: return Theme.fixed
        }
    }
}
