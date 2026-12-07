import Foundation
import CryptoKit

public extension UUID {
    /// RFC 4122 UUID 버전 5 (SHA-1, 이름 기반). 같은 입력이면 iOS·웹 어디서나 같은 값이 나옵니다.
    /// 서버 전송·키 생성 시에는 `uuidString.lowercased()`를 사용하세요.
    nonisolated static func v5(name: String, namespace: UUID) -> UUID {
        let ns = namespace.uuid
        var bytes: [UInt8] = [
            ns.0, ns.1, ns.2, ns.3, ns.4, ns.5, ns.6, ns.7,
            ns.8, ns.9, ns.10, ns.11, ns.12, ns.13, ns.14, ns.15
        ]
        bytes.append(contentsOf: Array(name.utf8))

        let digest = Insecure.SHA1.hash(data: Data(bytes))
        var hash = Array(digest)
        // 앞 16바이트만 사용
        if hash.count > 16 {
            hash.removeSubrange(16..<hash.count)
        }
        // 버전 5
        hash[6] = (hash[6] & 0x0F) | 0x50
        // 변형(variant) RFC 4122
        hash[8] = (hash[8] & 0x3F) | 0x80

        return UUID(uuid: (
            hash[0], hash[1], hash[2], hash[3],
            hash[4], hash[5], hash[6], hash[7],
            hash[8], hash[9], hash[10], hash[11],
            hash[12], hash[13], hash[14], hash[15]
        ))
    }

    #if DEBUG
    /// 계약서(docs/SYNC_CONTRACT.md §4)의 검증 벡터로 v5 구현을 확인합니다. (디버그 빌드 전용)
    static func v5SelfCheck() {
        let vectors: [(name: String, namespace: String, expected: String)] = [
            ("python.org", "6ba7b810-9dad-11d1-80b4-00c04fd430c8", "886313e1-3b8a-5372-9b90-0c9aee199e5d"),
            ("2026-12", "11111111-2222-3333-4444-555555555555", "3a5e1ac8-d4f8-53a2-99b8-6f1b98f96b17")
        ]
        for vector in vectors {
            guard let namespace = UUID(uuidString: vector.namespace) else {
                assertionFailure("UUID v5 self-check: 잘못된 namespace \(vector.namespace)")
                continue
            }
            let result = UUID.v5(name: vector.name, namespace: namespace).uuidString.lowercased()
            assert(result == vector.expected, "UUID v5 self-check 실패: \(vector.name) → \(result), 기대값 \(vector.expected)")
        }
    }
    #endif
}
