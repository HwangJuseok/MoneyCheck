import Foundation
import SwiftData

@Model
public final class Transaction {
    public var id: UUID = UUID()
    public var date: Date
    private var typeRawValue: String
    public var amount: Double
    private var categoryRawValue: String
    public var memo: String
    @Attribute(.externalStorage) public var photoData: Data?
    public var isRecurring: Bool
    public var isAppliedRecurring: Bool // 다음달 내역이 자동 생성되었는지 여부

    /// 결제수단 id. nil이거나 존재하지 않는 id면 "미지정"
    public var paymentSourceID: UUID? = nil
    /// 반복 시리즈 id. 반복 회차 id = UUID.v5(name: "yyyy-MM", namespace: 시리즈 id)
    public var recurringSeriesID: UUID? = nil

    // 동기화 메타데이터
    public var needsSync: Bool = true
    public var modifiedMs: Int = 0

    public init(
        id: UUID = UUID(),
        date: Date,
        type: TransactionType,
        amount: Double,
        category: CategoryType,
        memo: String,
        photoData: Data? = nil,
        isRecurring: Bool = false,
        isAppliedRecurring: Bool = false,
        categoryKey: String? = nil,
        paymentSourceID: UUID? = nil,
        recurringSeriesID: UUID? = nil
    ) {
        self.id = id
        self.date = date
        self.typeRawValue = type.rawValue
        self.amount = amount
        self.categoryRawValue = categoryKey ?? category.rawValue
        self.memo = memo
        self.photoData = photoData
        self.isRecurring = isRecurring
        self.isAppliedRecurring = isAppliedRecurring
        self.paymentSourceID = paymentSourceID
        self.recurringSeriesID = recurringSeriesID
    }

    // Enum wrapper computed properties for safety & convenience in SwiftData
    public var type: TransactionType {
        get {
            TransactionType(rawValue: typeRawValue) ?? .expense
        }
        set {
            typeRawValue = newValue.rawValue
        }
    }

    /// 기본 카테고리. 사용자 카테고리("custom:...") 키이면 .etc를 돌려줍니다.
    /// 사용자 카테고리까지 다루려면 categoryKey와 BudgetViewModel.resolvedCategory(for:)를 사용하세요.
    public var category: CategoryType {
        get {
            CategoryType(rawValue: categoryRawValue) ?? .etc
        }
        set {
            categoryRawValue = newValue.rawValue
        }
    }

    /// 저장된 카테고리 키 그대로 (기본 카테고리 rawValue 또는 "custom:<uuid 소문자>")
    public var categoryKey: String {
        get {
            categoryRawValue
        }
        set {
            categoryRawValue = newValue
        }
    }
}

extension Transaction: SyncTrackable {}
