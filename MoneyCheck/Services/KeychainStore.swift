import Foundation
import Security

/// 로그인 세션을 Keychain(generic password)에 저장합니다. (docs/SYNC_CONTRACT.md §5 세션 저장)
enum KeychainStore {
    static let service = "com.juseok.Money-Check.auth"
    static let sessionAccount = "session"

    private static func baseQuery(account: String) -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
    }

    /// 같은 항목이 있으면 지우고 새로 저장합니다. 성공하면 true.
    @discardableResult
    static func save(_ data: Data, account: String = "session") -> Bool {
        let query = baseQuery(account: account)
        SecItemDelete(query as CFDictionary)

        var attributes = query
        attributes[kSecValueData as String] = data
        attributes[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        let status = SecItemAdd(attributes as CFDictionary, nil)
        if status != errSecSuccess {
            print("Keychain save failed: \(status)")
        }
        return status == errSecSuccess
    }

    /// 저장된 값을 읽습니다. 없거나 실패하면 nil.
    static func load(account: String = "session") -> Data? {
        var query = baseQuery(account: account)
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne

        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        guard status == errSecSuccess else { return nil }
        return result as? Data
    }

    /// 저장된 값을 지웁니다. 없어도 성공으로 봅니다.
    @discardableResult
    static func delete(account: String = "session") -> Bool {
        let status = SecItemDelete(baseQuery(account: account) as CFDictionary)
        return status == errSecSuccess || status == errSecItemNotFound
    }
}
