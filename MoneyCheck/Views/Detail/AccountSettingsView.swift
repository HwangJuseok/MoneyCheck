import SwiftUI
import UIKit
import Observation

/// 계정 및 가족 공유 (Google 로그인, 가계부 만들기/참여, 초대 코드, 동기화 상태)
/// docs/SYNC_CONTRACT.md §2, §5
struct AccountSettingsView: View {
    var viewModel: BudgetViewModel
    @Environment(AuthService.self) private var auth
    @Environment(SyncService.self) private var sync

    /// 가계부 만들기 / 참여 확인 대기 중인 작업
    private enum HouseholdAction {
        case create(name: String)
        case join(code: String)
    }

    @State private var householdName = "우리 가계부"
    @State private var inviteCodeInput = ""
    @State private var pendingAction: HouseholdAction? = nil
    @State private var showingMergeConfirm = false
    /// 가계부 만들기/참여 확인 창 문구 (요청할 때 정함)
    @State private var mergeConfirmTitle = ""
    @State private var mergeConfirmMessage = ""
    @State private var showingLeaveConfirm = false
    @State private var leaveConfirmMessage = ""
    /// 나가기 확인 창의 버튼 문구 (다른 구성원이 없으면 "그래도 나가기")
    @State private var leaveConfirmButtonTitle = "나가기"
    /// 먼저 동기화했는데도 올리지 못한 변경이 남았을 때의 두 번째 확인 (나가기)
    @State private var showingLeaveForceConfirm = false
    @State private var leaveForceMessage = ""
    @State private var showingSignOutConfirm = false
    @State private var signOutConfirmMessage = ""
    /// 먼저 동기화했는데도 올리지 못한 변경이 남았을 때의 두 번째 확인
    @State private var showingSignOutForceConfirm = false
    @State private var signOutForceMessage = ""
    @State private var isSigningOut = false
    @State private var issuedInviteCode: String? = nil
    @State private var isWorking = false
    @State private var isLoadingHousehold = false
    @State private var errorMessage: String? = nil
    @State private var didCopyCode = false

    var body: some View {
        List {
            if !SupabaseConfig.isConfigured {
                notConfiguredSection
            } else if !auth.isSignedIn {
                signedOutSection
            } else {
                signedInContent
            }
        }
        .screenSettingsStyle(title: "계정 및 가족 공유")
        .task {
            await loadHouseholdIfNeeded()
        }
        .alert(mergeConfirmTitle, isPresented: $showingMergeConfirm) {
            Button("계속") { performPendingAction() }
            Button("취소", role: .cancel) { pendingAction = nil }
        } message: {
            Text(mergeConfirmMessage)
        }
        .alert("가계부에서 나갈까요?", isPresented: $showingLeaveConfirm) {
            Button(leaveConfirmButtonTitle, role: .destructive) { leaveHousehold(force: false) }
            Button("취소", role: .cancel) {}
        } message: {
            Text(leaveConfirmMessage)
        }
        .alert("올리지 못한 변경이 있어요", isPresented: $showingLeaveForceConfirm) {
            Button("그래도 나가기", role: .destructive) { leaveHousehold(force: true) }
            Button("취소", role: .cancel) {}
        } message: {
            Text(leaveForceMessage)
        }
        .alert("로그아웃할까요?", isPresented: $showingSignOutConfirm) {
            Button("로그아웃", role: .destructive) { signOut(force: false) }
            Button("취소", role: .cancel) {}
        } message: {
            Text(signOutConfirmMessage)
        }
        .alert("올리지 못한 변경이 있어요", isPresented: $showingSignOutForceConfirm) {
            Button("그래도 로그아웃", role: .destructive) { signOut(force: true) }
            Button("취소", role: .cancel) {}
        } message: {
            Text(signOutForceMessage)
        }
        .alert("오류", isPresented: errorAlertBinding) {
            Button("확인", role: .cancel) { errorMessage = nil }
        } message: {
            Text(errorMessage ?? "")
        }
    }

    // MARK: - 상태별 화면

    private var notConfiguredSection: some View {
        Section {
            Text("서버 설정이 필요해요. SETUP.md 9번을 참고해 SupabaseConfig.swift에 주소와 키를 넣어 주세요.")
                .font(.subheadline)
                .foregroundColor(Theme.secondaryTextColor)
                .padding(.vertical, 6)
                .listRowBackground(Theme.cardBackgroundColor)
        }
    }

    private var signedOutSection: some View {
        Section {
            Text("로그인하면 아이폰과 웹, 가족이 같은 가계부를 함께 써요. 이 기기의 내역은 그대로 남아요.")
                .font(.footnote)
                .foregroundColor(Theme.secondaryTextColor)
                .padding(.vertical, 6)
                .listRowBackground(Theme.backgroundColor)
            signInButton
            if let lastError = auth.lastError, !lastError.isEmpty {
                Text(lastError)
                    .font(.footnote)
                    .foregroundColor(.red)
                    .listRowBackground(Theme.cardBackgroundColor)
            }
        }
    }

    private var signInButton: some View {
        Button {
            Task { await sync.signInWithGoogle() }
        } label: {
            HStack(spacing: 12) {
                if auth.isSigningIn {
                    ProgressView()
                } else {
                    Image(systemName: "person.crop.circle.fill")
                        .frame(width: 24)
                        .foregroundColor(.primary.opacity(0.8))
                }
                Text("Google로 로그인")
                    .foregroundColor(.primary)
                Spacer()
            }
        }
        .disabled(auth.isSigningIn)
        .listRowBackground(Theme.cardBackgroundColor)
    }

    @ViewBuilder
    private var signedInContent: some View {
        accountSection
        if let household = sync.household {
            householdSection(household)
            membersSection(household)
            inviteSection(household)
        } else if isLoadingHousehold {
            loadingSection
        } else {
            createHouseholdSection
            joinHouseholdSection
        }
        syncStatusSection
        signOutSection
    }

    // MARK: - 로그인 계정

    private var accountSection: some View {
        Section("로그인 계정") {
            HStack(spacing: 12) {
                Image(systemName: "person.crop.circle.fill")
                    .font(.title2)
                    .foregroundColor(.primary.opacity(0.8))
                VStack(alignment: .leading, spacing: 2) {
                    Text(auth.userDisplayName ?? "Google 계정")
                        .foregroundColor(.primary)
                    if let email = auth.userEmail, !email.isEmpty, email != auth.userDisplayName {
                        Text(email)
                            .font(.caption)
                            .foregroundColor(Theme.secondaryTextColor)
                    }
                }
                Spacer()
            }
            .padding(.vertical, 4)
            .listRowBackground(Theme.cardBackgroundColor)
        }
    }

    private var loadingSection: some View {
        Section {
            HStack(spacing: 10) {
                ProgressView()
                Text("가계부 정보를 불러오는 중…")
                    .foregroundColor(Theme.secondaryTextColor)
            }
            .listRowBackground(Theme.cardBackgroundColor)
        }
    }

    // MARK: - 가계부 없음: 만들기 / 참여

    private var createHouseholdSection: some View {
        Section {
            TextField("가계부 이름", text: $householdName)
                .listRowBackground(Theme.cardBackgroundColor)
            Button {
                requestCreate()
            } label: {
                Label("새 가계부 만들기", systemImage: "plus.circle.fill")
                    .foregroundColor(.primary)
            }
            .disabled(isWorking || trimmedHouseholdName.isEmpty)
            .listRowBackground(Theme.cardBackgroundColor)
        } header: {
            Text("새 가계부 만들기")
        } footer: {
            Text("가계부를 만든 뒤 초대 코드로 가족을 초대할 수 있어요.")
        }
    }

    private var joinHouseholdSection: some View {
        Section {
            TextField("초대 코드 8자리", text: $inviteCodeInput)
                .font(.system(.body, design: .monospaced))
                .textInputAutocapitalization(.characters)
                .autocorrectionDisabled()
                .onChange(of: inviteCodeInput) { _, value in
                    let normalized = Self.normalizedInviteCode(value)
                    if normalized != value {
                        inviteCodeInput = normalized
                    }
                }
                .listRowBackground(Theme.cardBackgroundColor)
            Button {
                requestJoin()
            } label: {
                Label("초대 코드로 참여", systemImage: "person.badge.plus")
                    .foregroundColor(.primary)
            }
            .disabled(isWorking || inviteCodeInput.count != 8)
            .listRowBackground(Theme.cardBackgroundColor)
        } header: {
            Text("초대 코드로 참여")
        } footer: {
            Text("가족에게 받은 8자리 코드를 입력하세요.")
        }
    }

    // MARK: - 가계부 있음

    private func householdSection(_ household: HouseholdInfo) -> some View {
        Section("가계부") {
            HStack {
                Image(systemName: "book.closed.fill")
                    .frame(width: 24)
                    .foregroundColor(.primary.opacity(0.8))
                Text(household.name.isEmpty ? "이름 없는 가계부" : household.name)
                    .foregroundColor(.primary)
                Spacer()
                Text(household.isOwner ? "소유자" : "구성원")
                    .font(.caption)
                    .foregroundColor(Theme.secondaryTextColor)
            }
            .listRowBackground(Theme.cardBackgroundColor)
            Button(role: .destructive) {
                requestLeave()
            } label: {
                Text("가계부 나가기")
                    .foregroundColor(.red)
            }
            .disabled(isWorking)
            .listRowBackground(Theme.cardBackgroundColor)
        }
    }

    private func membersSection(_ household: HouseholdInfo) -> some View {
        Section("구성원 \(household.members.count)명") {
            ForEach(household.members) { member in
                memberRow(member)
            }
        }
    }

    private func memberRow(_ member: HouseholdMember) -> some View {
        HStack {
            VStack(alignment: .leading, spacing: 2) {
                Text(member.label)
                    .foregroundColor(.primary)
                if let email = member.email, !email.isEmpty, email != member.label {
                    Text(email)
                        .font(.caption)
                        .foregroundColor(Theme.secondaryTextColor)
                }
            }
            Spacer()
            Text(member.isOwner ? "소유자" : "구성원")
                .font(.caption)
                .foregroundColor(Theme.secondaryTextColor)
        }
        .listRowBackground(Theme.cardBackgroundColor)
    }

    private func inviteSection(_ household: HouseholdInfo) -> some View {
        Section {
            if let code = displayedInviteCode(household) {
                inviteCodeView(code: code, expiry: household.inviteExpiryDate)
            }
            Button {
                createInviteCode()
            } label: {
                HStack {
                    Label("초대 코드 만들기", systemImage: "ticket.fill")
                        .foregroundColor(.primary)
                    Spacer()
                    if isWorking {
                        ProgressView()
                    }
                }
            }
            .disabled(isWorking)
            .listRowBackground(Theme.cardBackgroundColor)
        } header: {
            Text("초대 코드")
        } footer: {
            Text("새 코드를 만들면 이전 코드는 쓸 수 없어요. 코드는 7일간 유효해요.")
        }
    }

    private func inviteCodeView(code: String, expiry: Date?) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(code)
                .font(.system(size: 32, weight: .bold, design: .monospaced))
                .foregroundColor(.primary)
                .textSelection(.enabled)
            if let expiry {
                Text("만료: \(expiry.formatted(date: .abbreviated, time: .shortened))")
                    .font(.caption)
                    .foregroundColor(Theme.secondaryTextColor)
            }
            HStack(spacing: 12) {
                Button {
                    UIPasteboard.general.string = code
                    didCopyCode = true
                } label: {
                    Label(didCopyCode ? "복사됨" : "복사", systemImage: didCopyCode ? "checkmark" : "doc.on.doc")
                }
                .buttonStyle(.bordered)
                ShareLink(item: Self.inviteShareText(code)) {
                    Label("공유", systemImage: "square.and.arrow.up")
                }
                .buttonStyle(.bordered)
            }
            .tint(.primary)
        }
        .padding(.vertical, 6)
        .listRowBackground(Theme.cardBackgroundColor)
    }

    // MARK: - 동기화 상태 / 로그아웃

    private var syncStatusSection: some View {
        Section("동기화") {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text(sync.status.label)
                        .foregroundColor(.primary)
                    if let last = sync.lastSyncedAt {
                        Text("마지막 동기화: \(last.formatted(.relative(presentation: .named)))")
                            .font(.caption)
                            .foregroundColor(Theme.secondaryTextColor)
                    }
                }
                Spacer()
                if sync.isSyncing {
                    ProgressView()
                }
            }
            .listRowBackground(Theme.cardBackgroundColor)
            Button {
                Task { await sync.syncNow() }
            } label: {
                Label("지금 동기화", systemImage: "arrow.triangle.2.circlepath")
                    .foregroundColor(.primary)
            }
            .disabled(sync.isSyncing)
            .listRowBackground(Theme.cardBackgroundColor)
        }
    }

    private var signOutSection: some View {
        Section {
            Button(role: .destructive) {
                requestSignOut()
            } label: {
                HStack {
                    Text(isSigningOut ? "로그아웃하는 중…" : "로그아웃")
                        .foregroundColor(.red)
                    Spacer()
                    if isSigningOut {
                        ProgressView()
                    }
                }
            }
            .disabled(isWorking)
            .listRowBackground(Theme.cardBackgroundColor)
        }
    }

    // MARK: - 확인 알림 문구 (docs/SYNC_CONTRACT.md §2 "기존 로컬 데이터 / 계정 전환")

    /// 사진이 기기에서 함께 지워진다는 안내 (사진이 없으면 빈 문자열)
    private func photoWipeNotice(_ photoCount: Int, suggestBackup: Bool) -> String {
        guard photoCount > 0 else { return "" }
        let base = " 영수증 사진 \(photoCount)장은 기기에만 있어 함께 지워져요."
        // 수동 백업 파일에는 사진이 들어가지 않으므로 백업을 권하지 않고 그 사실을 알립니다.
        return suggestBackup ? base + " 수동 백업 파일에도 사진은 들어가지 않아요." : base
    }

    private var errorAlertBinding: Binding<Bool> {
        Binding(
            get: { errorMessage != nil },
            set: { if !$0 { errorMessage = nil } }
        )
    }

    // MARK: - 동작

    private var trimmedHouseholdName: String {
        householdName.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private func displayedInviteCode(_ household: HouseholdInfo) -> String? {
        if let issuedInviteCode, !issuedInviteCode.isEmpty {
            return issuedInviteCode
        }
        if household.hasValidInviteCode {
            return household.inviteCode
        }
        return nil
    }

    private func loadHouseholdIfNeeded() async {
        guard SupabaseConfig.isConfigured, auth.isSignedIn else { return }
        isLoadingHousehold = sync.household == nil
        await sync.refreshHousehold()
        isLoadingHousehold = false
    }

    private func requestCreate() {
        let name = trimmedHouseholdName
        guard !name.isEmpty else { return }
        requestHouseholdAction(.create(name: name))
    }

    private func requestJoin() {
        let code = Self.normalizedInviteCode(inviteCodeInput)
        guard code.count == 8 else { return }
        requestHouseholdAction(.join(code: code))
    }

    /// 가계부 만들기/참여 전 확인 창. 상황에 따라 문구가 다르고, 올라갈 내역이 없으면 묻지 않고 바로 진행합니다.
    /// - 처음 연결: 이 기기의 내역이 가계부에 합쳐짐
    /// - 다른 가계부에 연결돼 있음: 지금 내역은 기기에서 지워지고 새 가계부 내역을 받음
    /// - 그 밖(로그아웃·나가기 뒤 입력한 내역): 그 내역이 이 가계부에 올라감
    private func requestHouseholdAction(_ action: HouseholdAction) {
        guard !isWorking else { return }
        pendingAction = action
        if sync.isFirstLink {
            mergeConfirmTitle = "이 기기의 내역 \(sync.localTransactionCount)건이 가계부에 합쳐집니다"
            mergeConfirmMessage = "카테고리·그룹·분류·저축 계좌를 포함해 모두 \(sync.localRecordCount)건이 올라가요. 계속할까요?"
        } else if sync.isLinkedToHousehold {
            mergeConfirmTitle = "다른 가계부로 옮길까요?"
            mergeConfirmMessage = "지금 가계부 내역은 이 기기에서 지워지고, 새 가계부 내역을 받아와요."
                + photoWipeNotice(sync.localPhotoCount, suggestBackup: false)
        } else {
            let count = sync.localTransactionCount
            guard count > 0 else {
                performPendingAction()
                return
            }
            mergeConfirmTitle = "내역을 가계부에 올릴까요?"
            mergeConfirmMessage = "로그아웃 중에 입력한 내역 \(count)건이 이 가계부에 올라가요."
        }
        showingMergeConfirm = true
    }

    private func requestLeave() {
        guard !isWorking else { return }
        // 구성원 정보를 아직 모르면(nil) 일반 안내를 씁니다.
        if let household = sync.household, household.members.count <= 1 {
            // 마지막 구성원: 나가면 아무도 이 가계부에 들어올 수 없습니다(초대 코드를 만들 사람이 없음).
            leaveConfirmMessage = "가계부에 다른 구성원이 없어요. 나가면 이 가계부에 다시 들어올 방법이 없고, 내역도 이 기기에서 지워져요. 필요하면 먼저 '수동 백업'으로 내역을 저장해 두세요(사진 제외)."
                + photoWipeNotice(sync.localPhotoCount, suggestBackup: false)
            leaveConfirmButtonTitle = "그래도 나가기"
        } else {
            leaveConfirmMessage = "이 기기에서 가계부 내역을 지우고, 더 이상 가족과 동기화되지 않아요. 서버에는 그대로 남아 다른 구성원은 계속 볼 수 있어요."
                + photoWipeNotice(sync.localPhotoCount, suggestBackup: false)
            leaveConfirmButtonTitle = "나가기"
        }
        showingLeaveConfirm = true
    }

    private func requestSignOut() {
        guard !isWorking else { return }
        if sync.isLinkedToHousehold {
            var message = "이 기기에서 가계부 내역을 지워요. 서버에는 그대로 남아 있어서 다시 로그인하면 받아와요."
            let pending = sync.pendingUploadCount
            if pending > 0 {
                message += " 아직 서버에 올라가지 않은 변경 \(pending)건은 먼저 올려 볼게요(인터넷 연결 필요)."
            }
            message += photoWipeNotice(sync.localPhotoCount, suggestBackup: true)
            signOutConfirmMessage = message
        } else {
            // 가계부에 연결되지 않은 상태: 기기 데이터는 어디에도 올라가지 않았으므로 지우지 않습니다.
            signOutConfirmMessage = "이 기기의 내역은 그대로 남아요."
        }
        showingSignOutConfirm = true
    }

    private func performPendingAction() {
        guard let action = pendingAction else { return }
        pendingAction = nil
        switch action {
        case .create(let name):
            runTask { try await sync.createHousehold(name: name) }
        case .join(let code):
            runTask {
                try await sync.joinHousehold(code: code)
                inviteCodeInput = ""
            }
        }
    }

    private func createInviteCode() {
        runTask {
            let code = try await sync.createInviteCode()
            issuedInviteCode = code
            didCopyCode = false
        }
    }

    /// 가계부 나가기. 올리지 못한 변경이 남으면(force == false) 두 번째 확인 창을 띄웁니다.
    private func leaveHousehold(force: Bool) {
        runTask {
            let outcome = try await sync.leaveHousehold(force: force)
            switch outcome {
            case .left:
                issuedInviteCode = nil
            case .pendingRemains(let count, let offline):
                leaveForceMessage = offline
                    ? "인터넷이 연결되지 않아 변경 \(count)건을 올리지 못했어요. 그래도 나가면 이 변경은 사라져요."
                    : "변경 \(count)건을 서버에 올리지 못했어요. 그래도 나가면 이 변경은 사라져요."
                showingLeaveForceConfirm = true
            }
        }
    }

    /// 로그아웃. 올리지 못한 변경이 남으면(force == false) 두 번째 확인 창을 띄웁니다.
    private func signOut(force: Bool) {
        guard !isWorking else { return }
        isWorking = true
        isSigningOut = true
        Task {
            let outcome = await sync.signOut(force: force)
            isSigningOut = false
            isWorking = false
            switch outcome {
            case .signedOut:
                issuedInviteCode = nil
            case .pendingRemains(let count, let offline):
                signOutForceMessage = offline
                    ? "인터넷이 연결되지 않아 변경 \(count)건을 올리지 못했어요. 그래도 로그아웃하면 이 변경은 사라져요."
                    : "변경 \(count)건을 서버에 올리지 못했어요. 그래도 로그아웃하면 이 변경은 사라져요."
                showingSignOutForceConfirm = true
            }
        }
    }

    /// 비동기 작업을 하나씩 실행하고, 실패하면 오류 알림을 띄웁니다. (취소는 조용히 넘어감)
    private func runTask(_ operation: @escaping () async throws -> Void) {
        guard !isWorking else { return }
        isWorking = true
        Task {
            do {
                try await operation()
            } catch {
                if let supabaseError = error as? SupabaseError, supabaseError == .cancelled {
                    // 사용자가 취소한 경우는 알리지 않습니다.
                } else {
                    errorMessage = error.localizedDescription
                }
            }
            isWorking = false
        }
    }

    // MARK: - 도우미

    /// 영문 대문자·숫자만 남기고 8자로 자릅니다.
    static func normalizedInviteCode(_ text: String) -> String {
        let filtered = text.uppercased().filter { $0.isASCII && ($0.isLetter || $0.isNumber) }
        return String(filtered.prefix(8))
    }

    static func inviteShareText(_ code: String) -> String {
        "MoneyCheck 가계부 초대 코드: \(code) (7일간 유효)"
    }
}
