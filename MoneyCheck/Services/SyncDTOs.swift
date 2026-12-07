import Foundation
import SwiftData

// 서버 JSON 형식 (docs/SYNC_CONTRACT.md §3).
// - 키는 snake_case 열 이름 그대로, 명시적 CodingKeys 사용 (convertFromSnakeCase 사용 안 함)
// - 올릴 때(encode)는 모든 키를 항상 씁니다(nil → null). PostgREST 일괄 upsert는 모든 객체 키가 같아야 합니다.
// - 받을 때(decode)는 필요한 값만 읽습니다(created_at/updated_at 등 서버 전용 열은 무시).
// - uuid는 소문자 문자열, 날짜는 'yyyy-MM-dd' 문자열, numeric은 Double, client_updated_ms는 Int(64비트)

// MARK: - 유연한 디코딩 / 인코딩 도우미

extension KeyedDecodingContainer {
    /// 숫자(정수/실수) 또는 숫자 문자열을 Int로 읽습니다. 없거나 읽을 수 없으면 nil.
    nonisolated func flexibleInt(forKey key: Key) -> Int? {
        if let value = try? decodeIfPresent(Int.self, forKey: key) {
            return value
        }
        if let value = try? decodeIfPresent(Double.self, forKey: key) {
            return SyncNumber.int(from: value)
        }
        if let text = try? decodeIfPresent(String.self, forKey: key) {
            let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
            if let value = Int(trimmed) {
                return value
            }
            if let value = Double(trimmed) {
                return SyncNumber.int(from: value)
            }
        }
        return nil
    }

    /// 숫자 또는 숫자 문자열을 Double로 읽습니다. 없거나 읽을 수 없으면 nil.
    nonisolated func flexibleDouble(forKey key: Key) -> Double? {
        if let value = try? decodeIfPresent(Double.self, forKey: key) {
            return value.isFinite ? value : nil
        }
        if let text = try? decodeIfPresent(String.self, forKey: key),
           let value = Double(text.trimmingCharacters(in: .whitespacesAndNewlines)),
           value.isFinite {
            return value
        }
        return nil
    }

    /// true/false, 0/1, "true"/"false"를 Bool로 읽습니다. 없거나 읽을 수 없으면 nil.
    nonisolated func flexibleBool(forKey key: Key) -> Bool? {
        if let value = try? decodeIfPresent(Bool.self, forKey: key) {
            return value
        }
        if let value = try? decodeIfPresent(Int.self, forKey: key) {
            return value != 0
        }
        if let text = try? decodeIfPresent(String.self, forKey: key) {
            switch text.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() {
            case "true", "t", "1": return true
            case "false", "f", "0": return false
            default: return nil
            }
        }
        return nil
    }

    /// 문자열 또는 null. 문자열이 아니면 nil.
    nonisolated func optionalString(forKey key: Key) -> String? {
        if let value = try? decodeIfPresent(String.self, forKey: key) {
            return value
        }
        return nil
    }
}

extension KeyedEncodingContainer {
    /// 값이 nil이면 키를 빼지 않고 null을 씁니다.
    nonisolated mutating func encodeOrNull<T: Encodable>(_ value: T?, forKey key: Key) throws {
        if let value {
            try encode(value, forKey: key)
        } else {
            try encodeNil(forKey: key)
        }
    }
}

nonisolated enum SyncNumber {
    /// 범위 안의 유한한 Double만 Int로 바꿉니다. (Int(Double)이 범위를 넘으면 크래시하므로)
    static func int(from value: Double) -> Int? {
        guard value.isFinite, value > -9.0e18, value < 9.0e18 else { return nil }
        return Int(value)
    }
}

/// 배열 안의 잘못된 항목은 건너뛰고 나머지만 읽습니다.
nonisolated struct LossyArray<Element: Decodable>: Decodable {
    var elements: [Element]

    init(from decoder: Decoder) throws {
        var container = try decoder.unkeyedContainer()
        var result: [Element] = []
        while !container.isAtEnd {
            if let value = try? container.decode(Element.self) {
                result.append(value)
            } else if (try? container.decode(SkippedJSONValue.self)) == nil {
                // 건너뛰기마저 실패하면 무한 반복을 막기 위해 멈춥니다.
                break
            }
        }
        elements = result
    }
}

/// 어떤 JSON 값이든 읽고 버립니다. (LossyArray에서 잘못된 항목 건너뛰기용)
nonisolated struct SkippedJSONValue: Decodable {
    init(from decoder: Decoder) throws {}
}

// MARK: - 데이터 행 공통

/// 서버 데이터 테이블 한 행
nonisolated protocol SyncRowDTO: Codable {
    /// 로컬·서버 공통 키: id(소문자 uuid), monthly_configs는 year_month
    var syncKey: String { get }
    var deleted: Bool { get }
    var clientUpdatedMs: Int { get }
}

// MARK: - transactions

nonisolated struct TransactionDTO: SyncRowDTO {
    var householdID: String
    var id: String
    /// 'yyyy-MM-dd' (기기 로컬 달력 날짜)
    var occurredOn: String
    /// '수입' / '지출' / '고정 지출'
    var type: String
    var amount: Double
    /// 카테고리 키 (기본 카테고리 rawValue 또는 "custom:<uuid>")
    var category: String
    var memo: String
    var paymentSourceID: String?
    var isRecurring: Bool
    var isAppliedRecurring: Bool
    var recurringSeriesID: String?
    var deleted: Bool
    var clientUpdatedMs: Int

    var syncKey: String { id.lowercased() }

    enum CodingKeys: String, CodingKey {
        case householdID = "household_id"
        case id
        case occurredOn = "occurred_on"
        case type
        case amount
        case category
        case memo
        case paymentSourceID = "payment_source_id"
        case isRecurring = "is_recurring"
        case isAppliedRecurring = "is_applied_recurring"
        case recurringSeriesID = "recurring_series_id"
        case deleted
        case clientUpdatedMs = "client_updated_ms"
    }

    init(
        householdID: String,
        id: String,
        occurredOn: String,
        type: String,
        amount: Double,
        category: String,
        memo: String,
        paymentSourceID: String?,
        isRecurring: Bool,
        isAppliedRecurring: Bool,
        recurringSeriesID: String?,
        deleted: Bool,
        clientUpdatedMs: Int
    ) {
        self.householdID = householdID
        self.id = id
        self.occurredOn = occurredOn
        self.type = type
        self.amount = amount
        self.category = category
        self.memo = memo
        self.paymentSourceID = paymentSourceID
        self.isRecurring = isRecurring
        self.isAppliedRecurring = isAppliedRecurring
        self.recurringSeriesID = recurringSeriesID
        self.deleted = deleted
        self.clientUpdatedMs = clientUpdatedMs
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        householdID = c.optionalString(forKey: .householdID) ?? ""
        id = try c.decode(String.self, forKey: .id)
        deleted = c.flexibleBool(forKey: .deleted) ?? false
        clientUpdatedMs = c.flexibleInt(forKey: .clientUpdatedMs) ?? 0
        // 삭제된 행은 나머지 값이 없어도 받아들입니다(삭제 처리에는 id만 필요).
        occurredOn = c.optionalString(forKey: .occurredOn) ?? ""
        type = c.optionalString(forKey: .type) ?? ""
        amount = c.flexibleDouble(forKey: .amount) ?? 0
        category = c.optionalString(forKey: .category) ?? ""
        memo = c.optionalString(forKey: .memo) ?? ""
        paymentSourceID = c.optionalString(forKey: .paymentSourceID)
        isRecurring = c.flexibleBool(forKey: .isRecurring) ?? false
        isAppliedRecurring = c.flexibleBool(forKey: .isAppliedRecurring) ?? false
        recurringSeriesID = c.optionalString(forKey: .recurringSeriesID)
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(householdID, forKey: .householdID)
        try c.encode(id, forKey: .id)
        try c.encode(occurredOn, forKey: .occurredOn)
        try c.encode(type, forKey: .type)
        try c.encode(amount, forKey: .amount)
        try c.encode(category, forKey: .category)
        try c.encode(memo, forKey: .memo)
        try c.encodeOrNull(paymentSourceID, forKey: .paymentSourceID)
        try c.encode(isRecurring, forKey: .isRecurring)
        try c.encode(isAppliedRecurring, forKey: .isAppliedRecurring)
        try c.encodeOrNull(recurringSeriesID, forKey: .recurringSeriesID)
        try c.encode(deleted, forKey: .deleted)
        try c.encode(clientUpdatedMs, forKey: .clientUpdatedMs)
    }
}

// MARK: - categories

nonisolated struct CategoryDTO: SyncRowDTO {
    var householdID: String
    var id: String
    var name: String
    /// SF Symbol 이름
    var iconName: String
    /// '지출' / '수입'
    var kind: String
    var colorHex: String?
    var sortOrder: Int
    var deleted: Bool
    var clientUpdatedMs: Int

    var syncKey: String { id.lowercased() }

    enum CodingKeys: String, CodingKey {
        case householdID = "household_id"
        case id
        case name
        case iconName = "icon_name"
        case kind
        case colorHex = "color_hex"
        case sortOrder = "sort_order"
        case deleted
        case clientUpdatedMs = "client_updated_ms"
    }

    init(
        householdID: String,
        id: String,
        name: String,
        iconName: String,
        kind: String,
        colorHex: String?,
        sortOrder: Int,
        deleted: Bool,
        clientUpdatedMs: Int
    ) {
        self.householdID = householdID
        self.id = id
        self.name = name
        self.iconName = iconName
        self.kind = kind
        self.colorHex = colorHex
        self.sortOrder = sortOrder
        self.deleted = deleted
        self.clientUpdatedMs = clientUpdatedMs
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        householdID = c.optionalString(forKey: .householdID) ?? ""
        id = try c.decode(String.self, forKey: .id)
        deleted = c.flexibleBool(forKey: .deleted) ?? false
        clientUpdatedMs = c.flexibleInt(forKey: .clientUpdatedMs) ?? 0
        name = c.optionalString(forKey: .name) ?? ""
        iconName = c.optionalString(forKey: .iconName) ?? ""
        kind = c.optionalString(forKey: .kind) ?? ""
        colorHex = c.optionalString(forKey: .colorHex)
        sortOrder = c.flexibleInt(forKey: .sortOrder) ?? 0
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(householdID, forKey: .householdID)
        try c.encode(id, forKey: .id)
        try c.encode(name, forKey: .name)
        try c.encode(iconName, forKey: .iconName)
        try c.encode(kind, forKey: .kind)
        try c.encodeOrNull(colorHex, forKey: .colorHex)
        try c.encode(sortOrder, forKey: .sortOrder)
        try c.encode(deleted, forKey: .deleted)
        try c.encode(clientUpdatedMs, forKey: .clientUpdatedMs)
    }
}

// MARK: - payment_sources

nonisolated struct PaymentSourceDTO: SyncRowDTO {
    var householdID: String
    var id: String
    var name: String
    var colorHex: String
    var sortOrder: Int
    var deleted: Bool
    var clientUpdatedMs: Int
    /// 소속 그룹 id (소문자 uuid). null이면 그룹 없음. 올릴 때는 항상 키를 씁니다(nil → null).
    var groupID: String?

    var syncKey: String { id.lowercased() }

    enum CodingKeys: String, CodingKey {
        case householdID = "household_id"
        case id
        case name
        case colorHex = "color_hex"
        case sortOrder = "sort_order"
        case deleted
        case clientUpdatedMs = "client_updated_ms"
        case groupID = "group_id"
    }

    init(
        householdID: String,
        id: String,
        name: String,
        colorHex: String,
        sortOrder: Int,
        deleted: Bool,
        clientUpdatedMs: Int,
        groupID: String? = nil
    ) {
        self.householdID = householdID
        self.id = id
        self.name = name
        self.colorHex = colorHex
        self.sortOrder = sortOrder
        self.deleted = deleted
        self.clientUpdatedMs = clientUpdatedMs
        self.groupID = groupID
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        householdID = c.optionalString(forKey: .householdID) ?? ""
        id = try c.decode(String.self, forKey: .id)
        deleted = c.flexibleBool(forKey: .deleted) ?? false
        clientUpdatedMs = c.flexibleInt(forKey: .clientUpdatedMs) ?? 0
        name = c.optionalString(forKey: .name) ?? ""
        colorHex = c.optionalString(forKey: .colorHex) ?? ""
        sortOrder = c.flexibleInt(forKey: .sortOrder) ?? 0
        groupID = c.optionalString(forKey: .groupID)
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(householdID, forKey: .householdID)
        try c.encode(id, forKey: .id)
        try c.encode(name, forKey: .name)
        try c.encode(colorHex, forKey: .colorHex)
        try c.encode(sortOrder, forKey: .sortOrder)
        try c.encode(deleted, forKey: .deleted)
        try c.encode(clientUpdatedMs, forKey: .clientUpdatedMs)
        try c.encodeOrNull(groupID, forKey: .groupID)
    }
}

// MARK: - payment_groups

nonisolated struct PaymentGroupDTO: SyncRowDTO {
    var householdID: String
    var id: String
    var name: String
    var colorHex: String
    var sortOrder: Int
    /// 그룹 기본 월 예산 (0 = 미설정)
    var defaultBudget: Double
    var deleted: Bool
    var clientUpdatedMs: Int

    var syncKey: String { id.lowercased() }

    enum CodingKeys: String, CodingKey {
        case householdID = "household_id"
        case id
        case name
        case colorHex = "color_hex"
        case sortOrder = "sort_order"
        case defaultBudget = "default_budget"
        case deleted
        case clientUpdatedMs = "client_updated_ms"
    }

    init(
        householdID: String,
        id: String,
        name: String,
        colorHex: String,
        sortOrder: Int,
        defaultBudget: Double,
        deleted: Bool,
        clientUpdatedMs: Int
    ) {
        self.householdID = householdID
        self.id = id
        self.name = name
        self.colorHex = colorHex
        self.sortOrder = sortOrder
        self.defaultBudget = defaultBudget
        self.deleted = deleted
        self.clientUpdatedMs = clientUpdatedMs
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        householdID = c.optionalString(forKey: .householdID) ?? ""
        id = try c.decode(String.self, forKey: .id)
        deleted = c.flexibleBool(forKey: .deleted) ?? false
        clientUpdatedMs = c.flexibleInt(forKey: .clientUpdatedMs) ?? 0
        name = c.optionalString(forKey: .name) ?? ""
        colorHex = c.optionalString(forKey: .colorHex) ?? ""
        sortOrder = c.flexibleInt(forKey: .sortOrder) ?? 0
        defaultBudget = c.flexibleDouble(forKey: .defaultBudget) ?? 0
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(householdID, forKey: .householdID)
        try c.encode(id, forKey: .id)
        try c.encode(name, forKey: .name)
        try c.encode(colorHex, forKey: .colorHex)
        try c.encode(sortOrder, forKey: .sortOrder)
        try c.encode(defaultBudget, forKey: .defaultBudget)
        try c.encode(deleted, forKey: .deleted)
        try c.encode(clientUpdatedMs, forKey: .clientUpdatedMs)
    }
}

// MARK: - group_budgets

nonisolated struct GroupBudgetDTO: SyncRowDTO {
    var householdID: String
    /// 소문자 uuid
    var groupID: String
    /// 'yyyy-MM'
    var yearMonth: String
    /// null = 그 달 지정 없음
    var budget: Double?
    var deleted: Bool
    var clientUpdatedMs: Int

    /// "<group_id 소문자>|<year_month>"
    var syncKey: String { groupID.lowercased() + "|" + yearMonth }

    enum CodingKeys: String, CodingKey {
        case householdID = "household_id"
        case groupID = "group_id"
        case yearMonth = "year_month"
        case budget
        case deleted
        case clientUpdatedMs = "client_updated_ms"
    }

    init(
        householdID: String,
        groupID: String,
        yearMonth: String,
        budget: Double?,
        deleted: Bool,
        clientUpdatedMs: Int
    ) {
        self.householdID = householdID
        self.groupID = groupID
        self.yearMonth = yearMonth
        self.budget = budget
        self.deleted = deleted
        self.clientUpdatedMs = clientUpdatedMs
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        householdID = c.optionalString(forKey: .householdID) ?? ""
        groupID = try c.decode(String.self, forKey: .groupID)
        yearMonth = try c.decode(String.self, forKey: .yearMonth)
        deleted = c.flexibleBool(forKey: .deleted) ?? false
        clientUpdatedMs = c.flexibleInt(forKey: .clientUpdatedMs) ?? 0
        budget = c.flexibleDouble(forKey: .budget)
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(householdID, forKey: .householdID)
        try c.encode(groupID, forKey: .groupID)
        try c.encode(yearMonth, forKey: .yearMonth)
        try c.encodeOrNull(budget, forKey: .budget)
        try c.encode(deleted, forKey: .deleted)
        try c.encode(clientUpdatedMs, forKey: .clientUpdatedMs)
    }
}

// MARK: - household_settings

nonisolated struct HouseholdSettingDTO: SyncRowDTO {
    var householdID: String
    /// 1~64자
    var key: String
    var value: String
    var deleted: Bool
    var clientUpdatedMs: Int

    var syncKey: String { key }

    enum CodingKeys: String, CodingKey {
        case householdID = "household_id"
        case key
        case value
        case deleted
        case clientUpdatedMs = "client_updated_ms"
    }

    init(
        householdID: String,
        key: String,
        value: String,
        deleted: Bool,
        clientUpdatedMs: Int
    ) {
        self.householdID = householdID
        self.key = key
        self.value = value
        self.deleted = deleted
        self.clientUpdatedMs = clientUpdatedMs
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        householdID = c.optionalString(forKey: .householdID) ?? ""
        key = try c.decode(String.self, forKey: .key)
        deleted = c.flexibleBool(forKey: .deleted) ?? false
        clientUpdatedMs = c.flexibleInt(forKey: .clientUpdatedMs) ?? 0
        value = c.optionalString(forKey: .value) ?? ""
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(householdID, forKey: .householdID)
        try c.encode(key, forKey: .key)
        try c.encode(value, forKey: .value)
        try c.encode(deleted, forKey: .deleted)
        try c.encode(clientUpdatedMs, forKey: .clientUpdatedMs)
    }
}

// MARK: - monthly_configs

nonisolated struct MonthlyConfigDTO: SyncRowDTO {
    var householdID: String
    /// 'yyyy-MM'
    var yearMonth: String
    /// 1...31
    var salaryDay: Int
    var budget: Double
    var deleted: Bool
    var clientUpdatedMs: Int

    var syncKey: String { yearMonth }

    enum CodingKeys: String, CodingKey {
        case householdID = "household_id"
        case yearMonth = "year_month"
        case salaryDay = "salary_day"
        case budget
        case deleted
        case clientUpdatedMs = "client_updated_ms"
    }

    init(
        householdID: String,
        yearMonth: String,
        salaryDay: Int,
        budget: Double,
        deleted: Bool,
        clientUpdatedMs: Int
    ) {
        self.householdID = householdID
        self.yearMonth = yearMonth
        self.salaryDay = salaryDay
        self.budget = budget
        self.deleted = deleted
        self.clientUpdatedMs = clientUpdatedMs
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        householdID = c.optionalString(forKey: .householdID) ?? ""
        yearMonth = try c.decode(String.self, forKey: .yearMonth)
        deleted = c.flexibleBool(forKey: .deleted) ?? false
        clientUpdatedMs = c.flexibleInt(forKey: .clientUpdatedMs) ?? 0
        salaryDay = c.flexibleInt(forKey: .salaryDay) ?? 0
        budget = c.flexibleDouble(forKey: .budget) ?? 0
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(householdID, forKey: .householdID)
        try c.encode(yearMonth, forKey: .yearMonth)
        try c.encode(salaryDay, forKey: .salaryDay)
        try c.encode(budget, forKey: .budget)
        try c.encode(deleted, forKey: .deleted)
        try c.encode(clientUpdatedMs, forKey: .clientUpdatedMs)
    }
}

// MARK: - savings_accounts

nonisolated struct SavingsAccountDTO: SyncRowDTO {
    var householdID: String
    var id: String
    var name: String
    /// '예금' / '적금' / '비상금' / '투자'
    var kind: String
    var amount: Double
    var deleted: Bool
    var clientUpdatedMs: Int

    var syncKey: String { id.lowercased() }

    enum CodingKeys: String, CodingKey {
        case householdID = "household_id"
        case id
        case name
        case kind
        case amount
        case deleted
        case clientUpdatedMs = "client_updated_ms"
    }

    init(
        householdID: String,
        id: String,
        name: String,
        kind: String,
        amount: Double,
        deleted: Bool,
        clientUpdatedMs: Int
    ) {
        self.householdID = householdID
        self.id = id
        self.name = name
        self.kind = kind
        self.amount = amount
        self.deleted = deleted
        self.clientUpdatedMs = clientUpdatedMs
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        householdID = c.optionalString(forKey: .householdID) ?? ""
        id = try c.decode(String.self, forKey: .id)
        deleted = c.flexibleBool(forKey: .deleted) ?? false
        clientUpdatedMs = c.flexibleInt(forKey: .clientUpdatedMs) ?? 0
        name = c.optionalString(forKey: .name) ?? ""
        kind = c.optionalString(forKey: .kind) ?? ""
        amount = c.flexibleDouble(forKey: .amount) ?? 0
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(householdID, forKey: .householdID)
        try c.encode(id, forKey: .id)
        try c.encode(name, forKey: .name)
        try c.encode(kind, forKey: .kind)
        try c.encode(amount, forKey: .amount)
        try c.encode(deleted, forKey: .deleted)
        try c.encode(clientUpdatedMs, forKey: .clientUpdatedMs)
    }
}

// MARK: - pull_changes 응답

/// `rpc/pull_changes` 응답. 각 배열의 잘못된 행은 건너뜁니다.
nonisolated struct PullResponse: Decodable {
    var householdID: String
    var serverTimeMs: Int
    var transactions: [TransactionDTO]
    var categories: [CategoryDTO]
    var paymentSources: [PaymentSourceDTO]
    var monthlyConfigs: [MonthlyConfigDTO]
    var savingsAccounts: [SavingsAccountDTO]
    /// 아래 세 배열은 0002 마이그레이션 이전 서버면 없을 수 있음 → 빈 배열
    var paymentGroups: [PaymentGroupDTO]
    var groupBudgets: [GroupBudgetDTO]
    var householdSettings: [HouseholdSettingDTO]

    enum CodingKeys: String, CodingKey {
        case householdID = "household_id"
        case serverTimeMs = "server_time_ms"
        case transactions
        case categories
        case paymentSources = "payment_sources"
        case monthlyConfigs = "monthly_configs"
        case savingsAccounts = "savings_accounts"
        case paymentGroups = "payment_groups"
        case groupBudgets = "group_budgets"
        case householdSettings = "household_settings"
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        householdID = try c.decode(String.self, forKey: .householdID)
        guard let serverTime = c.flexibleInt(forKey: .serverTimeMs) else {
            throw DecodingError.dataCorruptedError(forKey: .serverTimeMs, in: c, debugDescription: "server_time_ms가 없습니다")
        }
        serverTimeMs = serverTime
        let transactionRows = try? c.decodeIfPresent(LossyArray<TransactionDTO>.self, forKey: .transactions)
        transactions = transactionRows?.elements ?? []
        let categoryRows = try? c.decodeIfPresent(LossyArray<CategoryDTO>.self, forKey: .categories)
        categories = categoryRows?.elements ?? []
        let sourceRows = try? c.decodeIfPresent(LossyArray<PaymentSourceDTO>.self, forKey: .paymentSources)
        paymentSources = sourceRows?.elements ?? []
        let configRows = try? c.decodeIfPresent(LossyArray<MonthlyConfigDTO>.self, forKey: .monthlyConfigs)
        monthlyConfigs = configRows?.elements ?? []
        let accountRows = try? c.decodeIfPresent(LossyArray<SavingsAccountDTO>.self, forKey: .savingsAccounts)
        savingsAccounts = accountRows?.elements ?? []
        let groupRows = try? c.decodeIfPresent(LossyArray<PaymentGroupDTO>.self, forKey: .paymentGroups)
        paymentGroups = groupRows?.elements ?? []
        let groupBudgetRows = try? c.decodeIfPresent(LossyArray<GroupBudgetDTO>.self, forKey: .groupBudgets)
        groupBudgets = groupBudgetRows?.elements ?? []
        let settingRows = try? c.decodeIfPresent(LossyArray<HouseholdSettingDTO>.self, forKey: .householdSettings)
        householdSettings = settingRows?.elements ?? []
    }
}

// MARK: - my_household 응답

nonisolated struct HouseholdMember: Decodable, Equatable, Identifiable {
    var userID: String
    var displayName: String?
    var email: String?
    /// 'owner' / 'member'
    var role: String?

    var id: String { userID }

    var isOwner: Bool { role == "owner" }

    /// 표시용 이름 (이름 → 이메일 → "이름 없음")
    var label: String {
        if let displayName, !displayName.isEmpty {
            return displayName
        }
        if let email, !email.isEmpty {
            return email
        }
        return "이름 없음"
    }

    enum CodingKeys: String, CodingKey {
        case userID = "user_id"
        case displayName = "display_name"
        case email
        case role
    }

    init(userID: String, displayName: String?, email: String?, role: String?) {
        self.userID = userID
        self.displayName = displayName
        self.email = email
        self.role = role
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        userID = try c.decode(String.self, forKey: .userID)
        displayName = c.optionalString(forKey: .displayName)
        email = c.optionalString(forKey: .email)
        role = c.optionalString(forKey: .role)
    }
}

/// `rpc/my_household` (create_household, join_household도 같은 형태)
nonisolated struct HouseholdInfo: Decodable, Equatable, Identifiable {
    var id: String
    var name: String
    /// 내 역할 'owner' / 'member'
    var role: String?
    var inviteCode: String?
    /// 서버 JSON 날짜 문자열 그대로 (표시용). 예: "2026-12-14T03:00:00.123+00:00"
    var inviteExpiresAt: String?
    var members: [HouseholdMember]

    var isOwner: Bool { role == "owner" }

    /// 초대 코드 만료 시각 (해석 실패 시 nil)
    var inviteExpiryDate: Date? {
        HouseholdInfo.parseTimestamp(inviteExpiresAt)
    }

    /// 초대 코드가 있고 아직 만료되지 않았는지
    var hasValidInviteCode: Bool {
        guard let inviteCode, !inviteCode.isEmpty else { return false }
        guard let expiry = inviteExpiryDate else { return true }
        return expiry > Date()
    }

    enum CodingKeys: String, CodingKey {
        case id
        case name
        case role
        case inviteCode = "invite_code"
        case inviteExpiresAt = "invite_expires_at"
        case members
    }

    init(id: String, name: String, role: String?, inviteCode: String?, inviteExpiresAt: String?, members: [HouseholdMember]) {
        self.id = id
        self.name = name
        self.role = role
        self.inviteCode = inviteCode
        self.inviteExpiresAt = inviteExpiresAt
        self.members = members
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        name = c.optionalString(forKey: .name) ?? ""
        role = c.optionalString(forKey: .role)
        inviteCode = c.optionalString(forKey: .inviteCode)
        inviteExpiresAt = c.optionalString(forKey: .inviteExpiresAt)
        let memberRows = try? c.decodeIfPresent(LossyArray<HouseholdMember>.self, forKey: .members)
        members = memberRows?.elements ?? []
    }

    /// Postgres/ISO8601 시각 문자열을 Date로. 소수 초 자릿수가 3자리가 아니어도 처리합니다. 실패하면 nil.
    static func parseTimestamp(_ text: String?) -> Date? {
        guard let raw = text?.trimmingCharacters(in: .whitespacesAndNewlines), !raw.isEmpty else { return nil }
        var value = raw.replacingOccurrences(of: " ", with: "T")
        if let tIndex = value.firstIndex(of: "T"),
           let dotIndex = value[tIndex...].firstIndex(of: ".") {
            var end = value.index(after: dotIndex)
            while end < value.endIndex, value[end].isASCII, value[end].isNumber {
                end = value.index(after: end)
            }
            let digits = String(value[value.index(after: dotIndex)..<end])
            let milliseconds = String((digits + "000").prefix(3))
            value = String(value[..<dotIndex]) + "." + milliseconds + String(value[end...])
        }
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = formatter.date(from: value) {
            return date
        }
        formatter.formatOptions = [.withInternetDateTime]
        if let date = formatter.date(from: value) {
            return date
        }
        // 소수 초를 떼고 한 번 더
        if let dotIndex = value.firstIndex(of: ".") {
            var end = value.index(after: dotIndex)
            while end < value.endIndex, value[end].isASCII, value[end].isNumber {
                end = value.index(after: end)
            }
            let stripped = String(value[..<dotIndex]) + String(value[end...])
            return formatter.date(from: stripped)
        }
        return nil
    }
}

// MARK: - RPC 인자 / PATCH 본문

nonisolated struct PullChangesParams: Encodable {
    /// nil이면 null → 삭제되지 않은 전체 행
    let sinceMs: Int?

    enum CodingKeys: String, CodingKey {
        case sinceMs = "p_since_ms"
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encodeOrNull(sinceMs, forKey: .sinceMs)
    }
}

nonisolated struct CreateHouseholdParams: Encodable {
    let name: String

    enum CodingKeys: String, CodingKey {
        case name = "p_name"
    }
}

nonisolated struct JoinHouseholdParams: Encodable {
    let code: String

    enum CodingKeys: String, CodingKey {
        case code = "p_code"
    }
}

/// 묘비 PATCH 본문 {deleted: true, client_updated_ms}
nonisolated struct TombstonePatchBody: Encodable {
    let clientUpdatedMs: Int

    enum CodingKeys: String, CodingKey {
        case deleted
        case clientUpdatedMs = "client_updated_ms"
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(true, forKey: .deleted)
        try c.encode(clientUpdatedMs, forKey: .clientUpdatedMs)
    }
}

// MARK: - 로컬 모델 ↔ DTO 변환

/// SwiftData 모델과 서버 DTO 사이 변환. 원격 값을 적용할 때는 markDirty()를 부르지 않고
/// needsSync = false, modifiedMs = 원격 client_updated_ms 로 맞춥니다.
@MainActor
enum SyncMapper {
    /// numeric(14,2) 범위
    static let maxAmount: Double = 999_999_999_999

    static func lower(_ id: UUID) -> String {
        id.uuidString.lowercased()
    }

    static func uuid(_ text: String?) -> UUID? {
        guard let text else { return nil }
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        return UUID(uuidString: trimmed)
    }

    static func isValidAmount(_ value: Double, allowNegative: Bool) -> Bool {
        guard value.isFinite, abs(value) <= maxAmount else { return false }
        return allowNegative || value >= 0
    }

    // MARK: 연월 / 월급날

    /// "yyyy-MM" → (연, 월). 형식이 틀리면 nil.
    static func parseYearMonth(_ text: String) -> (year: Int, month: Int)? {
        let parts = text.split(separator: "-", omittingEmptySubsequences: false)
        guard parts.count == 2, parts[0].count == 4, parts[1].count == 2,
              let year = Int(parts[0]), let month = Int(parts[1]),
              (1...12).contains(month) else {
            return nil
        }
        return (year, month)
    }

    static func isValidYearMonth(_ text: String) -> Bool {
        parseYearMonth(text) != nil
    }

    /// 월급날 Date → 일(1...31)
    static func salaryDayNumber(from date: Date) -> Int {
        min(max(Calendar.current.component(.day, from: date), 1), 31)
    }

    /// 그 달의 day일 (그 달에 없는 날이면 말일로 보정)
    static func salaryDate(yearMonth: String, day: Int) -> Date? {
        guard let parsed = parseYearMonth(yearMonth) else { return nil }
        let calendar = Calendar.current
        guard let firstOfMonth = calendar.date(from: DateComponents(year: parsed.year, month: parsed.month, day: 1)),
              let dayRange = calendar.range(of: .day, in: .month, for: firstOfMonth) else {
            return nil
        }
        let clamped = min(max(day, 1), dayRange.count)
        return calendar.date(from: DateComponents(year: parsed.year, month: parsed.month, day: clamped))
    }

    // MARK: Transaction

    /// 올릴 수 없는 값(음수·무한대 금액 등)이면 nil (그 행은 dirty로 남습니다)
    static func transactionDTO(from item: Transaction, householdID: String) -> TransactionDTO? {
        guard isValidAmount(item.amount, allowNegative: false) else { return nil }
        let dayKey = item.date.dayKeyString
        guard Date.fromDayKey(dayKey) != nil else { return nil }
        return TransactionDTO(
            householdID: householdID,
            id: lower(item.id),
            occurredOn: dayKey,
            type: item.type.rawValue,
            amount: item.amount,
            category: item.categoryKey,
            memo: item.memo,
            paymentSourceID: item.paymentSourceID.map { lower($0) },
            isRecurring: item.isRecurring,
            isAppliedRecurring: item.isAppliedRecurring,
            recurringSeriesID: item.recurringSeriesID.map { lower($0) },
            deleted: false,
            clientUpdatedMs: item.modifiedMs
        )
    }

    static func makeTransaction(from dto: TransactionDTO) -> Transaction? {
        guard let id = uuid(dto.id),
              let date = Date.fromDayKey(dto.occurredOn),
              let type = TransactionType(rawValue: dto.type),
              isValidAmount(dto.amount, allowNegative: false) else {
            return nil
        }
        let item = Transaction(
            id: id,
            date: date,
            type: type,
            amount: dto.amount,
            category: .etc,
            memo: dto.memo,
            photoData: nil,
            isRecurring: dto.isRecurring,
            isAppliedRecurring: dto.isAppliedRecurring,
            categoryKey: dto.category.isEmpty ? CategoryType.etc.rawValue : dto.category,
            paymentSourceID: uuid(dto.paymentSourceID),
            recurringSeriesID: uuid(dto.recurringSeriesID)
        )
        item.needsSync = false
        item.modifiedMs = dto.clientUpdatedMs
        return item
    }

    /// 원격 값으로 덮어씁니다. 값이 잘못됐으면 아무것도 바꾸지 않고 false.
    /// 날짜는 로컬 날짜가 같으면 기존 시각을 유지하고, 다르면 그 날 정오로 바꿉니다.
    @discardableResult
    static func applyTransaction(_ dto: TransactionDTO, to item: Transaction) -> Bool {
        guard let type = TransactionType(rawValue: dto.type),
              isValidAmount(dto.amount, allowNegative: false) else {
            return false
        }
        var newDate: Date? = nil
        if item.date.dayKeyString != dto.occurredOn {
            guard let parsed = Date.fromDayKey(dto.occurredOn) else { return false }
            newDate = parsed
        }
        if let newDate {
            item.date = newDate
        }
        item.type = type
        item.amount = dto.amount
        item.categoryKey = dto.category.isEmpty ? CategoryType.etc.rawValue : dto.category
        item.memo = dto.memo
        item.paymentSourceID = uuid(dto.paymentSourceID)
        item.isRecurring = dto.isRecurring
        item.isAppliedRecurring = dto.isAppliedRecurring
        item.recurringSeriesID = uuid(dto.recurringSeriesID)
        item.needsSync = false
        item.modifiedMs = dto.clientUpdatedMs
        return true
    }

    // MARK: CategoryDefinition

    static func categoryDTO(from item: CategoryDefinition, householdID: String) -> CategoryDTO? {
        let name = item.name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty else { return nil }
        return CategoryDTO(
            householdID: householdID,
            id: lower(item.id),
            name: item.name,
            iconName: item.iconName.isEmpty ? CategoryType.etc.iconName : item.iconName,
            kind: item.kind.rawValue,
            colorHex: item.colorHex,
            sortOrder: item.sortOrder,
            deleted: false,
            clientUpdatedMs: item.modifiedMs
        )
    }

    static func makeCategory(from dto: CategoryDTO) -> CategoryDefinition? {
        guard let id = uuid(dto.id), !dto.name.isEmpty else { return nil }
        let item = CategoryDefinition(
            name: dto.name,
            iconName: dto.iconName.isEmpty ? CategoryType.etc.iconName : dto.iconName,
            kind: ManagedCategoryKind(rawValue: dto.kind) ?? .expense,
            photoData: nil,
            colorHex: dto.colorHex,
            sortOrder: dto.sortOrder,
            id: id
        )
        item.needsSync = false
        item.modifiedMs = dto.clientUpdatedMs
        return item
    }

    /// 사진(photoData)은 기기 로컬 전용이라 건드리지 않습니다.
    @discardableResult
    static func applyCategory(_ dto: CategoryDTO, to item: CategoryDefinition) -> Bool {
        guard !dto.name.isEmpty else { return false }
        item.name = dto.name
        item.iconName = dto.iconName.isEmpty ? CategoryType.etc.iconName : dto.iconName
        item.kind = ManagedCategoryKind(rawValue: dto.kind) ?? .expense
        item.colorHex = dto.colorHex
        item.sortOrder = dto.sortOrder
        item.needsSync = false
        item.modifiedMs = dto.clientUpdatedMs
        return true
    }

    // MARK: PaymentSource

    static func paymentSourceDTO(from item: PaymentSource, householdID: String) -> PaymentSourceDTO? {
        PaymentSourceDTO(
            householdID: householdID,
            id: lower(item.id),
            name: item.name,
            colorHex: item.colorHex.isEmpty ? ColorPalette.next(forCount: 10) : item.colorHex,
            sortOrder: item.sortOrder,
            deleted: false,
            clientUpdatedMs: item.modifiedMs,
            // 없는/삭제된 그룹 id도 그대로 보냅니다(그룹 삭제 시 분류의 group_id는 고치지 않음).
            groupID: item.groupID.map { lower($0) }
        )
    }

    static func makePaymentSource(from dto: PaymentSourceDTO) -> PaymentSource? {
        guard let id = uuid(dto.id) else { return nil }
        let item = PaymentSource(
            id: id,
            name: dto.name,
            colorHex: dto.colorHex.isEmpty ? ColorPalette.next(forCount: 10) : dto.colorHex,
            sortOrder: dto.sortOrder,
            groupID: uuid(dto.groupID)
        )
        item.needsSync = false
        item.modifiedMs = dto.clientUpdatedMs
        return item
    }

    @discardableResult
    static func applyPaymentSource(_ dto: PaymentSourceDTO, to item: PaymentSource) -> Bool {
        item.name = dto.name
        item.colorHex = dto.colorHex.isEmpty ? ColorPalette.next(forCount: 10) : dto.colorHex
        item.sortOrder = dto.sortOrder
        item.groupID = uuid(dto.groupID)
        item.needsSync = false
        item.modifiedMs = dto.clientUpdatedMs
        return true
    }

    // MARK: PaymentGroup

    static func paymentGroupDTO(from item: PaymentGroup, householdID: String) -> PaymentGroupDTO? {
        guard isValidAmount(item.defaultBudget, allowNegative: false) else { return nil }
        return PaymentGroupDTO(
            householdID: householdID,
            id: lower(item.id),
            name: item.name,
            colorHex: item.colorHex.isEmpty ? ColorPalette.next(forCount: 10) : item.colorHex,
            sortOrder: item.sortOrder,
            defaultBudget: item.defaultBudget,
            deleted: false,
            clientUpdatedMs: item.modifiedMs
        )
    }

    /// 원격 기본 예산이 잘못된 값이면 0(미설정)으로 봅니다.
    private static func sanitizedDefaultBudget(_ value: Double) -> Double {
        isValidAmount(value, allowNegative: false) ? value : 0
    }

    static func makePaymentGroup(from dto: PaymentGroupDTO) -> PaymentGroup? {
        guard let id = uuid(dto.id) else { return nil }
        let item = PaymentGroup(
            id: id,
            name: dto.name,
            colorHex: dto.colorHex.isEmpty ? ColorPalette.next(forCount: 10) : dto.colorHex,
            sortOrder: dto.sortOrder,
            defaultBudget: sanitizedDefaultBudget(dto.defaultBudget)
        )
        item.needsSync = false
        item.modifiedMs = dto.clientUpdatedMs
        return item
    }

    @discardableResult
    static func applyPaymentGroup(_ dto: PaymentGroupDTO, to item: PaymentGroup) -> Bool {
        item.name = dto.name
        item.colorHex = dto.colorHex.isEmpty ? ColorPalette.next(forCount: 10) : dto.colorHex
        item.sortOrder = dto.sortOrder
        item.defaultBudget = sanitizedDefaultBudget(dto.defaultBudget)
        item.needsSync = false
        item.modifiedMs = dto.clientUpdatedMs
        return true
    }

    // MARK: GroupBudget

    static func groupBudgetDTO(from item: GroupBudget, householdID: String) -> GroupBudgetDTO? {
        guard isValidYearMonth(item.yearMonth) else { return nil }
        if let budget = item.budget, !isValidAmount(budget, allowNegative: false) {
            return nil
        }
        return GroupBudgetDTO(
            householdID: householdID,
            groupID: lower(item.groupID),
            yearMonth: item.yearMonth,
            budget: item.budget,
            deleted: false,
            clientUpdatedMs: item.modifiedMs
        )
    }

    /// 원격 달별 예산 값이 유효한지 (null 허용)
    private static func isValidGroupBudget(_ value: Double?) -> Bool {
        guard let value else { return true }
        return isValidAmount(value, allowNegative: false)
    }

    static func makeGroupBudget(from dto: GroupBudgetDTO) -> GroupBudget? {
        guard let groupID = uuid(dto.groupID),
              isValidYearMonth(dto.yearMonth),
              isValidGroupBudget(dto.budget) else {
            return nil
        }
        let item = GroupBudget(groupID: groupID, yearMonth: dto.yearMonth, budget: dto.budget)
        item.needsSync = false
        item.modifiedMs = dto.clientUpdatedMs
        return item
    }

    /// 키(group_id, year_month)는 이미 같으므로 예산 값만 바꿉니다.
    @discardableResult
    static func applyGroupBudget(_ dto: GroupBudgetDTO, to item: GroupBudget) -> Bool {
        guard isValidGroupBudget(dto.budget) else { return false }
        item.budget = dto.budget
        item.needsSync = false
        item.modifiedMs = dto.clientUpdatedMs
        return true
    }

    // MARK: HouseholdSetting

    /// 서버 key check: 1~64자
    static func isValidSettingKey(_ key: String) -> Bool {
        (1...64).contains(key.count)
    }

    static func householdSettingDTO(from item: HouseholdSetting, householdID: String) -> HouseholdSettingDTO? {
        guard isValidSettingKey(item.settingKey) else { return nil }
        return HouseholdSettingDTO(
            householdID: householdID,
            key: item.settingKey,
            value: item.settingValue,
            deleted: false,
            clientUpdatedMs: item.modifiedMs
        )
    }

    static func makeHouseholdSetting(from dto: HouseholdSettingDTO) -> HouseholdSetting? {
        guard isValidSettingKey(dto.key) else { return nil }
        let item = HouseholdSetting(settingKey: dto.key, settingValue: dto.value)
        item.needsSync = false
        item.modifiedMs = dto.clientUpdatedMs
        return item
    }

    @discardableResult
    static func applyHouseholdSetting(_ dto: HouseholdSettingDTO, to item: HouseholdSetting) -> Bool {
        item.settingValue = dto.value
        item.needsSync = false
        item.modifiedMs = dto.clientUpdatedMs
        return true
    }

    // MARK: MonthlyConfig

    static func monthlyConfigDTO(from item: MonthlyConfig, householdID: String) -> MonthlyConfigDTO? {
        guard isValidYearMonth(item.yearMonth),
              isValidAmount(item.budget, allowNegative: true) else {
            return nil
        }
        return MonthlyConfigDTO(
            householdID: householdID,
            yearMonth: item.yearMonth,
            salaryDay: salaryDayNumber(from: item.salaryDay),
            budget: item.budget,
            deleted: false,
            clientUpdatedMs: item.modifiedMs
        )
    }

    static func makeMonthlyConfig(from dto: MonthlyConfigDTO) -> MonthlyConfig? {
        guard (1...31).contains(dto.salaryDay),
              isValidAmount(dto.budget, allowNegative: true),
              let salaryDayDate = salaryDate(yearMonth: dto.yearMonth, day: dto.salaryDay) else {
            return nil
        }
        let item = MonthlyConfig(yearMonth: dto.yearMonth, salaryDay: salaryDayDate, budget: dto.budget)
        item.needsSync = false
        item.modifiedMs = dto.clientUpdatedMs
        return item
    }

    @discardableResult
    static func applyMonthlyConfig(_ dto: MonthlyConfigDTO, to item: MonthlyConfig) -> Bool {
        guard (1...31).contains(dto.salaryDay),
              isValidAmount(dto.budget, allowNegative: true),
              let salaryDayDate = salaryDate(yearMonth: dto.yearMonth, day: dto.salaryDay) else {
            return false
        }
        // 같은 달·같은 일이면 기존 Date를 그대로 둡니다.
        let sameMonth = item.salaryDay.yearMonthString == dto.yearMonth
        let sameDay = Calendar.current.component(.day, from: item.salaryDay) == Calendar.current.component(.day, from: salaryDayDate)
        if !(sameMonth && sameDay) {
            item.salaryDay = salaryDayDate
        }
        item.budget = dto.budget
        item.needsSync = false
        item.modifiedMs = dto.clientUpdatedMs
        return true
    }

    // MARK: SavingsAccount

    static func savingsAccountDTO(from item: SavingsAccount, householdID: String) -> SavingsAccountDTO? {
        guard isValidAmount(item.amount, allowNegative: true) else { return nil }
        return SavingsAccountDTO(
            householdID: householdID,
            id: lower(item.id),
            name: item.name,
            kind: item.kind.rawValue,
            amount: item.amount,
            deleted: false,
            clientUpdatedMs: item.modifiedMs
        )
    }

    static func makeSavingsAccount(from dto: SavingsAccountDTO) -> SavingsAccount? {
        guard let id = uuid(dto.id), isValidAmount(dto.amount, allowNegative: true) else { return nil }
        let item = SavingsAccount(
            name: dto.name,
            kind: SavingsAccountKind(rawValue: dto.kind) ?? .deposit,
            amount: dto.amount,
            id: id
        )
        item.needsSync = false
        item.modifiedMs = dto.clientUpdatedMs
        return item
    }

    @discardableResult
    static func applySavingsAccount(_ dto: SavingsAccountDTO, to item: SavingsAccount) -> Bool {
        guard isValidAmount(dto.amount, allowNegative: true) else { return false }
        item.name = dto.name
        item.kind = SavingsAccountKind(rawValue: dto.kind) ?? .deposit
        item.amount = dto.amount
        item.needsSync = false
        item.modifiedMs = dto.clientUpdatedMs
        return true
    }
}
