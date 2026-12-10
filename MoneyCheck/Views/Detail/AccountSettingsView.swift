import SwiftUI
import UIKit
import Observation
import AuthenticationServices

/// 계정 및 가족 공유 (Google 로그인, 가계부 만들기/참여, 초대 코드, 동기화 상태)
/// docs/SYNC_CONTRACT.md §2, §5
struct AccountSettingsView: View {
    var viewModel: BudgetViewModel
    @Environment(AuthService.self) private var auth
    @Environment(SyncService.self) private var sync
    @Environment(\.colorScheme) private var colorScheme

    /// 가계부 만들기 / 참여 확인 대기 중인 작업
    private enum HouseholdAction {
        case create(name: String)
        case join(code: String)
    }

    @State private var householdName = "우리 가계부"
    @State private var inviteCodeInput = ""
    @State private var pendingAction: HouseholdAction? = nil
    /// 혼자 남은 가계부를 떠나는 확인 창이면 버튼을 위험 표시로(서버에서 가계부가 삭제됨)
    @State private var mergeConfirmDestructive = false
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
    /// AI 영수증 인식 설정을 서버에 저장하는 중
    @State private var isUpdatingAIConsent = false
    /// 계정 삭제 시트 (열 때의 상태를 담아 둠)
    @State private var deletionContext: AccountDeletionContext? = nil
    /// 삭제가 끝나 시트를 닫은 뒤 보여 줄 안내 (nil이면 삭제하지 않고 닫음)
    @State private var pendingDeletionNotice: String? = nil
    @State private var showingDeletionDone = false
    @State private var deletionDoneMessage = ""

    /// 로그인 화면의 연령 선택 (docs/CHILD_CONSENT_PLAN.md §3 화면 1)
    private enum AgeAnswer: Equatable {
        case adult
        case child
    }

    @State private var ageAnswer: AgeAnswer? = nil
    @State private var childCodeInput = ""
    /// "코드 확인"으로 확인한 자녀 초대 코드 (입력을 바꾸면 nil)
    @State private var verifiedChildCode: String? = nil
    @State private var childCodeError: String? = nil
    @State private var isCheckingChildCode = false
    /// 자녀 계정: "만 14세가 됐어요" 확인 창 / 서버에 기록하는 중
    @State private var showingSelfConfirm = false
    @State private var isSelfConfirming = false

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
        .ageGatePresentations()
        .onChange(of: auth.isSignedIn) { _, signedIn in
            if signedIn {
                resetAgeAnswer()
            }
        }
        .task {
            await loadHouseholdIfNeeded()
            if SupabaseConfig.isConfigured, auth.isSignedIn {
                // 자녀가 만 14세가 됐는지(can_self_confirm) 등 연령 상태를 화면을 열 때마다 새로 읽습니다.
                await sync.refreshAgeStatus()
            }
            if SupabaseConfig.isConfigured, auth.isSignedIn, sync.aiConsentGranted == nil {
                await sync.refreshAIConsent()
            }
        }
        .alert(AgeGateText.selfConfirmTitle, isPresented: $showingSelfConfirm) {
            Button(AgeGateText.adultChoice) { confirmSelfAge14Plus() }
            Button("취소", role: .cancel) {}
        } message: {
            Text(AgeGateText.selfConfirmFooter)
        }
        .sheet(item: $deletionContext, onDismiss: { showDeletionNoticeIfNeeded() }) { context in
            AccountDeletionSheet(context: context) { notice in
                pendingDeletionNotice = notice
                deletionContext = nil
            }
        }
        .alert("계정을 삭제했어요.", isPresented: $showingDeletionDone) {
            Button("확인", role: .cancel) {}
        } message: {
            Text(deletionDoneMessage)
        }
        .alert(mergeConfirmTitle, isPresented: $showingMergeConfirm) {
            Button("계속", role: mergeConfirmDestructive ? ButtonRole.destructive : nil) { performPendingAction() }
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

    @ViewBuilder
    private var signedOutSection: some View {
        if let notice = sync.ageGateNotice, !notice.isEmpty {
            Section {
                Text(notice)
                    .font(.subheadline)
                    .foregroundColor(.primary)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.vertical, 4)
                    .listRowBackground(Theme.cardBackgroundColor)
            }
        }
        ageQuestionSection
        if ageAnswer == AgeAnswer.child {
            childInviteSection
        }
        Section {
            Text(signInIntroText)
                .font(.footnote)
                .foregroundColor(Theme.secondaryTextColor)
                .padding(.vertical, 6)
                .listRowBackground(Theme.backgroundColor)
            signInButton
            if AppConfig.appleSignInEnabled {
                appleSignInButton
            }
            if let lastError = auth.lastError, !lastError.isEmpty {
                Text(lastError)
                    .font(.footnote)
                    .foregroundColor(.red)
                    .listRowBackground(Theme.cardBackgroundColor)
            }
        } footer: {
            legalAgreementNotice
        }
    }

    /// 로그인 버튼 위 안내. 만 14세 미만을 골랐고 이 기기에 내역이 있으면 보호자의 가계부에 합쳐진다고 알립니다.
    private var signInIntroText: String {
        if ageAnswer == AgeAnswer.child && sync.localTransactionCount > 0 {
            return "로그인하면 아이폰과 웹, 가족이 같은 가계부를 함께 써요. 이 기기의 내역은 보호자의 가계부에 합쳐져요."
        }
        return "로그인하면 아이폰과 웹, 가족이 같은 가계부를 함께 써요. 이 기기의 내역은 그대로 남아요."
    }

    /// Apple로 로그인 (AppConfig.appleSignInEnabled일 때만 표시)
    private var appleSignInButton: some View {
        SignInWithAppleButton(
            .signIn,
            onRequest: { request in
                storeAgeAnswerForSignIn()
                auth.configureAppleRequest(request)
            },
            onCompletion: { result in
                Task { await sync.completeAppleSignIn(result) }
            }
        )
        .signInWithAppleButtonStyle(colorScheme == .dark ? .white : .black)
        .frame(height: 44)
        .disabled(auth.isSigningIn || !canStartSignIn)
        .listRowBackground(Theme.cardBackgroundColor)
    }

    // MARK: - 만 14세 확인 (로그인 전)

    private var ageQuestionSection: some View {
        Section {
            ageChoiceRow(.adult, title: AgeGateText.adultChoice)
            ageChoiceRow(.child, title: AgeGateText.childChoice)
        } header: {
            Text(AgeGateText.question)
        } footer: {
            Text(AgeGateText.selectionHint)
        }
    }

    private func ageChoiceRow(_ answer: AgeAnswer, title: String) -> some View {
        Button {
            ageAnswer = answer
        } label: {
            HStack {
                Text(title)
                    .foregroundColor(.primary)
                Spacer()
                if ageAnswer == answer {
                    Image(systemName: "checkmark")
                        .foregroundColor(Theme.accentColor)
                }
            }
        }
        .disabled(auth.isSigningIn)
        .listRowBackground(Theme.cardBackgroundColor)
    }

    private var childInviteSection: some View {
        Section {
            VStack(alignment: .leading, spacing: 6) {
                Text(AgeGateText.childGuideTitle)
                    .font(.headline)
                    .foregroundColor(.primary)
                Text(AgeGateText.childGuideBody)
                    .font(.subheadline)
                    .foregroundColor(Theme.secondaryTextColor)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .padding(.vertical, 4)
            .listRowBackground(Theme.cardBackgroundColor)
            TextField("자녀 초대 코드 10자리", text: $childCodeInput)
                .font(.system(.body, design: .monospaced))
                .textInputAutocapitalization(.characters)
                .autocorrectionDisabled()
                .onChange(of: childCodeInput) { _, value in
                    let normalized = Self.normalizedChildCode(value)
                    if normalized != value {
                        childCodeInput = normalized
                    }
                    if verifiedChildCode != normalized {
                        verifiedChildCode = nil
                    }
                    childCodeError = nil
                }
                .disabled(auth.isSigningIn)
                .listRowBackground(Theme.cardBackgroundColor)
            Button {
                checkChildCode()
            } label: {
                HStack {
                    Text("코드 확인")
                        .foregroundColor(.primary)
                    Spacer()
                    if isCheckingChildCode {
                        ProgressView()
                    } else if verifiedChildCode != nil {
                        Image(systemName: "checkmark.circle.fill")
                            .foregroundColor(.green)
                    }
                }
            }
            .disabled(isCheckingChildCode || auth.isSigningIn || Self.normalizedChildCode(childCodeInput).count != 10)
            .listRowBackground(Theme.cardBackgroundColor)
        } footer: {
            if let childCodeError, !childCodeError.isEmpty {
                Text(childCodeError)
                    .foregroundColor(.red)
            } else if verifiedChildCode != nil {
                Text("코드를 확인했어요. 아래에서 로그인해 주세요.")
            }
        }
    }

    /// 로그인 버튼을 누를 수 있는지: 만 14세 이상을 골랐거나, 미만이면 자녀 초대 코드를 확인함
    private var canStartSignIn: Bool {
        switch ageAnswer {
        case .some(.adult):
            return true
        case .some(.child):
            return verifiedChildCode != nil
        case .none:
            return false
        }
    }

    /// 로그인 직전에 고른 연령(과 확인한 코드)을 저장합니다. 저장하지 못하면 false
    @discardableResult
    private func storeAgeAnswerForSignIn() -> Bool {
        switch ageAnswer {
        case .some(.adult):
            sync.storeAgeGateAnswer(isAdult: true, code: nil)
            return true
        case .some(.child):
            guard let code = verifiedChildCode else { return false }
            sync.storeAgeGateAnswer(isAdult: false, code: code)
            return true
        case .none:
            return false
        }
    }

    private func resetAgeAnswer() {
        ageAnswer = nil
        childCodeInput = ""
        verifiedChildCode = nil
        childCodeError = nil
    }

    private func checkChildCode() {
        let code = Self.normalizedChildCode(childCodeInput)
        guard code.count == 10, !isCheckingChildCode else { return }
        isCheckingChildCode = true
        childCodeError = nil
        Task {
            do {
                let valid = try await sync.checkChildInvite(code: code)
                if valid {
                    verifiedChildCode = code
                } else {
                    verifiedChildCode = nil
                    childCodeError = AgeGateText.codeMismatch
                }
            } catch {
                verifiedChildCode = nil
                childCodeError = error.localizedDescription
            }
            isCheckingChildCode = false
        }
    }

    /// 로그인 버튼 아래 약관 안내 (목록 행이 아닌 footer라 링크를 각각 누를 수 있음)
    private var legalAgreementNotice: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("계속하면 이용약관과 개인정보처리방침에 동의하는 것으로 봐요.")
            HStack(spacing: 16) {
                if let terms = AppConfig.termsURL {
                    Link("이용약관", destination: terms)
                }
                if let privacy = AppConfig.privacyURL {
                    Link("개인정보처리방침", destination: privacy)
                }
            }
        }
        .font(.footnote)
        .padding(.top, 4)
    }

    private var signInButton: some View {
        Button {
            guard storeAgeAnswerForSignIn() else { return }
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
        .disabled(auth.isSigningIn || !canStartSignIn)
        .listRowBackground(Theme.cardBackgroundColor)
    }

    @ViewBuilder
    private var signedInContent: some View {
        accountSection
        if let household = sync.household {
            householdSection(household)
            membersSection(household)
            // 자녀 계정은 초대·참여·나가기를 할 수 없어요 [N10]
            if !sync.isChildAccount {
                inviteSection(household)
            }
            if sync.isAdultConfirmed {
                guardianChildrenSection
            }
            // 요금제: 결제 연결 전(AppConfig.paymentsEnabled == false)에는 보이지 않고 요청도 하지 않아요.
            if AppConfig.paymentsEnabled && sync.isAdultConfirmed {
                planSection(household)
            }
        } else if isLoadingHousehold {
            loadingSection
        } else if !sync.isChildAccount {
            createHouseholdSection
            joinHouseholdSection
        }
        syncStatusSection
        if sync.isChildAccount {
            childAIConsentSection
            if sync.ageStatus?.canSelfConfirm == true {
                childSelfConfirmSection
            }
        } else {
            aiConsentSection
        }
        signOutSection
        // 자녀도 스스로 계정을 지울 수 있어요 [N10]
        deleteAccountSection
    }

    // MARK: - 자녀 계정 (보호자 메뉴는 웹으로 연결 [N7])

    private var guardianChildrenSection: some View {
        Section {
            if let url = AppConfig.childrenSettingsURL {
                Link(destination: url) {
                    HStack(spacing: 12) {
                        Image(systemName: "figure.and.child.holdinghands")
                            .frame(width: 24)
                            .foregroundColor(.primary.opacity(0.8))
                        Text("자녀 계정")
                            .foregroundColor(.primary)
                        Spacer()
                        Image(systemName: "arrow.up.right.square")
                            .font(.footnote)
                            .foregroundColor(Theme.secondaryTextColor)
                    }
                }
                .listRowBackground(Theme.cardBackgroundColor)
            }
        } footer: {
            Text(AgeGateText.guardianChildrenFooter)
        }
    }

    // MARK: - 요금제 (docs/SUBSCRIPTION_PLAN.md T4, 상태 표시만)

    /// 가계부 구독 상태 한 줄. 결제 버튼·웹 결제 링크는 두지 않아요(App Store 심사 지침 3.1.1).
    private func planSection(_ household: HouseholdInfo) -> some View {
        Section("요금제") {
            HStack(spacing: 10) {
                if let subscription = sync.subscription {
                    Text(subscription.statusText)
                        .foregroundColor(.primary)
                } else if sync.subscriptionLoadFailed {
                    Text(PlanText.loadFailed)
                        .foregroundColor(Theme.secondaryTextColor)
                } else {
                    ProgressView()
                }
                Spacer()
            }
            .listRowBackground(Theme.cardBackgroundColor)
            // TODO(StoreKit 2): 실결제를 연결할 때 여기에 구독 버튼을 둡니다.
            // - Product.products(for:)로 월간·연간 상품을 읽고 product.purchase()로 구매
            // - 구매 결과 JWS를 POST /api/billing {action:"confirm", provider:"appstore", receipt}로 서버에 보내 확인
            // - Transaction.updates를 앱 시작 때부터 듣고 finish()
            // - 앱 안에서는 웹 결제 페이지로 안내하는 링크·문구를 두지 않습니다(지침 3.1.1).
        }
        .task(id: household.id) {
            await sync.refreshSubscription()
        }
    }

    /// 자녀 계정: AI 영수증 인식은 보호자가 정함 (토글 대신 안내)
    private var childAIConsentSection: some View {
        Section {
            Text(AgeGateText.childAIByGuardian)
                .foregroundColor(.primary)
                .listRowBackground(Theme.cardBackgroundColor)
        } header: {
            Text("영수증 인식")
        }
    }

    /// 자녀 계정: 만 14세가 되면(can_self_confirm) 직접 확인해 일반 계정으로 바꿈
    private var childSelfConfirmSection: some View {
        Section {
            Button {
                showingSelfConfirm = true
            } label: {
                HStack {
                    Text(AgeGateText.selfConfirmButton)
                        .foregroundColor(.primary)
                    Spacer()
                    if isSelfConfirming {
                        ProgressView()
                    }
                }
            }
            .disabled(isSelfConfirming)
            .listRowBackground(Theme.cardBackgroundColor)
        } footer: {
            Text(AgeGateText.selfConfirmFooter)
        }
    }

    private func confirmSelfAge14Plus() {
        guard !isSelfConfirming else { return }
        isSelfConfirming = true
        Task {
            do {
                try await sync.confirmAge14Plus()
                // 일반 계정이 되면 AI 인식 동의를 보호자 기준 대신 본인 동의(my_ai_consent)로 다시 읽습니다.
                await sync.refreshAIConsent()
            } catch {
                errorMessage = Self.ageRuleMessage(for: error) ?? error.localizedDescription
            }
            isSelfConfirming = false
        }
    }

    // MARK: - AI 영수증 인식 동의

    private var aiConsentSection: some View {
        Section {
            Toggle(isOn: aiConsentBinding) {
                HStack(spacing: 10) {
                    Text("AI 영수증 인식")
                        .foregroundColor(.primary)
                    if isUpdatingAIConsent {
                        ProgressView()
                    }
                }
            }
            .tint(Theme.accentColor)
            .disabled(isUpdatingAIConsent)
            .listRowBackground(Theme.cardBackgroundColor)
        } header: {
            Text("영수증 인식")
        } footer: {
            Text("켜면 고른 사진과 분류 목록, 오늘 날짜를 Anthropic(미국)의 Claude AI로 보내 내역을 읽어요. 끄면 이 기기 안에서만 읽어요.")
        }
    }

    /// 켜짐 = 서버 동의 있음 + 이 기기에서 거절하지 않음
    private var aiConsentBinding: Binding<Bool> {
        Binding(
            get: { sync.aiConsentGranted == true && !sync.aiConsentDeclined },
            set: { updateAIConsent($0) }
        )
    }

    /// 켜기: 서버에 동의 기록 후 이 기기의 거절 표시를 지움.
    /// 끄기: 이 기기에서 먼저 거절로 표시(바로 기기 안 인식만 씀)한 뒤 서버에 철회 기록.
    private func updateAIConsent(_ enabled: Bool) {
        guard !isUpdatingAIConsent else { return }
        isUpdatingAIConsent = true
        Task {
            do {
                if enabled {
                    try await sync.setAIConsent(true)
                    sync.setAIConsentDeclinedOnDevice(false)
                } else {
                    sync.setAIConsentDeclinedOnDevice(true)
                    try await sync.setAIConsent(false)
                }
            } catch {
                errorMessage = enabled
                    ? "AI 인식 동의를 저장하지 못했어요. 인터넷 연결을 확인해 주세요."
                    : "서버에 동의 철회를 저장하지 못했어요. 이 기기에서는 AI 인식을 쓰지 않아요."
            }
            isUpdatingAIConsent = false
        }
    }

    // MARK: - 계정 삭제

    private var deleteAccountSection: some View {
        Section {
            Button(role: .destructive) {
                requestDeleteAccount()
            } label: {
                Text("계정 삭제")
                    .foregroundColor(.red)
            }
            .disabled(isWorking)
            .listRowBackground(Theme.cardBackgroundColor)
        } footer: {
            Text("계정과 로그인 정보를 지워요. 되돌릴 수 없어요.")
        }
    }

    private func requestDeleteAccount() {
        guard !isWorking else { return }
        pendingDeletionNotice = nil
        deletionContext = AccountDeletionContext(
            isAppleUser: auth.isAppleUser,
            isLinkedToHousehold: sync.isLinkedToHousehold
        )
    }

    /// 시트가 닫힌 뒤: 삭제했으면 완료 알림을 띄웁니다.
    private func showDeletionNoticeIfNeeded() {
        guard let notice = pendingDeletionNotice else { return }
        pendingDeletionNotice = nil
        issuedInviteCode = nil
        deletionDoneMessage = notice
        showingDeletionDone = true
    }

    // MARK: - 로그인 계정

    private var accountSection: some View {
        Section("로그인 계정") {
            HStack(spacing: 12) {
                Image(systemName: "person.crop.circle.fill")
                    .font(.title2)
                    .foregroundColor(.primary.opacity(0.8))
                VStack(alignment: .leading, spacing: 2) {
                    Text(auth.userDisplayName ?? (auth.isAppleUser ? "Apple 계정" : "Google 계정"))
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
            if !sync.isChildAccount {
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
        mergeConfirmDestructive = false
        if sync.isFirstLink {
            mergeConfirmTitle = "이 기기의 내역 \(sync.localTransactionCount)건이 가계부에 합쳐집니다"
            mergeConfirmMessage = "카테고리·그룹·분류·저축 계좌를 포함해 모두 \(sync.localRecordCount)건이 올라가요. 계속할까요?"
        } else if sync.isLinkedToHousehold {
            mergeConfirmTitle = "다른 가계부로 옮길까요?"
            var message = "지금 가계부 내역은 이 기기에서 지워지고, 새 가계부 내역을 받아와요."
            // 서버는 마지막 구성원이 떠난 가계부를 삭제합니다. 구성원 정보를 모르면(nil) 덧붙이지 않습니다.
            if let household = sync.household {
                if household.members.count <= 1 {
                    message += " 지금 가계부에 혼자라 옮기면 이 가계부와 모든 내역이 서버에서 삭제되고 되돌릴 수 없어요."
                    mergeConfirmDestructive = true
                } else {
                    message += " 가계부와 내역은 남은 가족에게 그대로 남아요."
                }
            }
            mergeConfirmMessage = message + photoWipeNotice(sync.localPhotoCount, suggestBackup: false)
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
            // 마지막 구성원: 서버가 가계부와 모든 내역을 삭제합니다(leave_household).
            leaveConfirmMessage = "혼자 남은 가계부라 나가면 가계부와 모든 내역이 서버에서 삭제되고 되돌릴 수 없어요. 이 기기의 내역도 지워지니 필요하면 먼저 '수동 백업'으로 내역을 저장해 두세요(사진 제외)."
                + photoWipeNotice(sync.localPhotoCount, suggestBackup: false)
            leaveConfirmButtonTitle = "그래도 나가기"
        } else {
            var message = "이 기기에서 가계부 내역을 지우고, 더 이상 가족과 동기화되지 않아요."
            if sync.household != nil {
                // 다른 구성원이 있음(구성원 수를 모르면 덧붙이지 않습니다)
                message += " 가계부와 내역은 남은 가족에게 그대로 남아요."
            }
            leaveConfirmMessage = message + photoWipeNotice(sync.localPhotoCount, suggestBackup: false)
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
                    errorMessage = Self.ageRuleMessage(for: error) ?? error.localizedDescription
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

    /// 자녀 초대 코드: 영문 대문자·숫자만 남기고 10자로 자릅니다.
    static func normalizedChildCode(_ text: String) -> String {
        let filtered = text.uppercased().filter { $0.isASCII && ($0.isLetter || $0.isNumber) }
        return String(filtered.prefix(10))
    }

    /// 연령·자녀 규칙으로 서버가 거절한 RPC 오류(create_household, join_household, leave_household 등) → 한국어. 해당 없으면 nil
    static func ageRuleMessage(for error: Error) -> String? {
        guard let supabaseError = error as? SupabaseError,
              case let .server(_, code, message) = supabaseError else { return nil }
        let text = (message + " " + (code ?? "")).lowercased()
        if text.contains("guardian_has_children") {
            return AgeGateText.guardianHasChildren
        }
        if text.contains("child_not_allowed") {
            return "자녀 계정은 할 수 없어요. 보호자에게 물어봐 주세요."
        }
        if text.contains("age_check_required") {
            return "만 14세 이상인지 확인한 뒤에 할 수 있어요. 앱을 다시 열어 확인해 주세요."
        }
        if text.contains("age_suspended") {
            return "나이 확인이 끝날 때까지 가계부를 쓸 수 없어요. 앱을 다시 열어 확인해 주세요."
        }
        return nil
    }
}

// MARK: - 계정 삭제 시트

/// 계정 삭제 시트를 열 때의 상태
nonisolated struct AccountDeletionContext: Identifiable, Equatable {
    let id = UUID()
    /// Apple로 로그인한 계정 (Apple 연결 해제용 확인 단계를 보여 줌)
    let isAppleUser: Bool
    /// 이 기기가 가계부에 연결돼 있음 (삭제 후 기기의 가계부 데이터가 지워짐)
    let isLinkedToHousehold: Bool
}

/// 계정 삭제: 결과 안내 → "계정 삭제" 입력 → (Apple 계정이면) Apple 확인 → 삭제
struct AccountDeletionSheet: View {
    let context: AccountDeletionContext
    /// 삭제 성공 시 완료 알림에 보여 줄 문구를 넘깁니다. (부모가 시트를 닫음)
    let onDeleted: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @Environment(\.colorScheme) private var colorScheme
    @Environment(AuthService.self) private var auth
    @Environment(SyncService.self) private var sync

    /// Apple 확인 단계
    private enum AppleStep: Equatable {
        case pending
        case authorized(code: String)
        /// 취소했거나 실패함 → 코드 없이 진행 (연결은 사용자가 직접 해제)
        case skipped
    }

    static let confirmPhrase = "계정 삭제"
    static let appleManualRevokeNotice = "Apple ID 설정 → Apple로 로그인에서 MoneyCheck 연결을 직접 해제해 주세요."

    @State private var confirmText = ""
    @State private var appleStep: AppleStep = .pending
    @State private var isDeleting = false
    @State private var errorMessage: String? = nil

    var body: some View {
        NavigationStack {
            List {
                consequencesSection
                confirmSection
                if context.isAppleUser {
                    appleSection
                }
                deleteSection
            }
            .screenSettingsStyle(title: "계정 삭제")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("취소") { dismiss() }
                        .disabled(isDeleting)
                }
            }
        }
        .interactiveDismissDisabled(isDeleting)
    }

    private var consequencesSection: some View {
        Section {
            bullet("내 계정과 로그인 정보가 삭제돼요.")
            bullet("내가 가계부의 마지막 구성원이면 가계부와 모든 내역이 서버에서 함께 삭제돼요.")
            bullet("다른 가족이 있으면 가계부와 내역은 가족을 위해 그대로 남아요.")
            if context.isLinkedToHousehold {
                bullet("이 기기의 가계부 내역과 영수증 사진도 함께 지워져요.")
            } else {
                bullet("가계부에 올라가지 않은 이 기기의 내역은 그대로 남아요.")
            }
            bullet("삭제하면 되돌릴 수 없어요.")
        } header: {
            Text("삭제하면 이렇게 돼요")
        }
    }

    private func bullet(_ text: String) -> some View {
        HStack(alignment: .top, spacing: 8) {
            Text("•")
            Text(text)
                .fixedSize(horizontal: false, vertical: true)
        }
        .font(.subheadline)
        .foregroundColor(.primary)
        .listRowBackground(Theme.cardBackgroundColor)
    }

    private var confirmSection: some View {
        Section {
            TextField(Self.confirmPhrase, text: $confirmText)
                .autocorrectionDisabled()
                .textInputAutocapitalization(.never)
                .disabled(isDeleting)
                .listRowBackground(Theme.cardBackgroundColor)
        } header: {
            Text("확인을 위해 '\(Self.confirmPhrase)'를 입력해 주세요")
        }
    }

    private var appleSection: some View {
        Section {
            switch appleStep {
            case .pending:
                SignInWithAppleButton(
                    .continue,
                    onRequest: { request in
                        auth.configureAppleRequest(request)
                    },
                    onCompletion: { result in
                        handleAppleResult(result)
                    }
                )
                .signInWithAppleButtonStyle(colorScheme == .dark ? .white : .black)
                .frame(height: 44)
                .disabled(isDeleting)
                .listRowBackground(Theme.cardBackgroundColor)
            case .authorized:
                Label("Apple 확인을 마쳤어요.", systemImage: "checkmark.circle.fill")
                    .foregroundColor(.primary)
                    .listRowBackground(Theme.cardBackgroundColor)
            case .skipped:
                Text(Self.appleManualRevokeNotice)
                    .font(.subheadline)
                    .foregroundColor(.primary)
                    .listRowBackground(Theme.cardBackgroundColor)
            }
        } header: {
            Text("Apple 계정 확인")
        } footer: {
            Text("MoneyCheck의 Apple 로그인 연결도 함께 해제하려면 한 번 더 확인해 주세요. 건너뛰어도 계정은 삭제할 수 있어요.")
        }
    }

    private var deleteSection: some View {
        Section {
            Button(role: .destructive) {
                deleteAccount()
            } label: {
                HStack {
                    Text(isDeleting ? "삭제하는 중…" : "계정 삭제")
                        .foregroundColor(.red)
                    Spacer()
                    if isDeleting {
                        ProgressView()
                    }
                }
            }
            .disabled(!canDelete)
            .listRowBackground(Theme.cardBackgroundColor)
        } footer: {
            if let errorMessage, !errorMessage.isEmpty {
                Text(errorMessage)
                    .foregroundColor(.red)
            }
        }
    }

    // MARK: - 동작

    private var canDelete: Bool {
        guard !isDeleting else { return false }
        guard confirmText.trimmingCharacters(in: .whitespacesAndNewlines) == Self.confirmPhrase else { return false }
        if context.isAppleUser && appleStep == .pending {
            return false
        }
        return true
    }

    private var appleAuthorizationCode: String? {
        if case .authorized(let code) = appleStep {
            return code
        }
        return nil
    }

    private func handleAppleResult(_ result: Result<ASAuthorization, Error>) {
        if let code = AuthService.appleAuthorizationCode(from: result) {
            appleStep = .authorized(code: code)
        } else {
            appleStep = .skipped
        }
    }

    private func deleteAccount() {
        guard canDelete else { return }
        isDeleting = true
        errorMessage = nil
        let code = appleAuthorizationCode
        let isAppleUser = context.isAppleUser
        Task {
            do {
                let result = try await sync.deleteAccount(appleAuthorizationCode: code)
                isDeleting = false
                onDeleted(Self.completionNotice(result: result, isAppleUser: isAppleUser))
            } catch {
                isDeleting = false
                errorMessage = error.localizedDescription
            }
        }
    }

    /// 완료 알림 본문 (제목은 "계정을 삭제했어요.")
    private static func completionNotice(result: AccountDeletionResult, isAppleUser: Bool) -> String {
        var lines: [String] = []
        if result.householdDeleted {
            lines.append("가계부와 내역도 서버에서 함께 삭제했어요.")
        }
        if isAppleUser && result.appleRevoke != "revoked" {
            lines.append(appleManualRevokeNotice)
        }
        return lines.joined(separator: "\n")
    }
}

// MARK: - 만 14세 확인 시트 (docs/CHILD_CONSENT_PLAN.md §3 화면 2·3·7)

/// 연령 확인 시트(닫을 수 없음)와 자녀 첫 안내(1회)를 붙입니다. 앱 첫 화면(MainView)과 계정 화면에서 씁니다.
/// 둘 다 붙어 있으면 맨 위에 보이는 화면에서만 뜹니다(아래 화면은 이미 다른 시트를 띄우고 있어 뜨지 않음).
struct AgeGatePresentationModifier: ViewModifier {
    @Environment(SyncService.self) private var sync

    func body(content: Content) -> some View {
        content
            .sheet(isPresented: ageSheetBinding) {
                AgeConfirmationSheet()
            }
            .alert("안내", isPresented: childIntroBinding) {
                Button("확인", role: .cancel) {}
            } message: {
                Text(AgeGateText.childIntro)
            }
    }

    /// 시트는 SyncService가 닫습니다(finishAgeSheet). 화면 쪽에서 닫지 않습니다.
    private var ageSheetBinding: Binding<Bool> {
        Binding(
            get: { sync.showsAgeSheet },
            set: { _ in }
        )
    }

    private var childIntroBinding: Binding<Bool> {
        Binding(
            get: { sync.showsChildIntro && !sync.showsAgeSheet },
            set: { presented in
                if !presented {
                    sync.markChildIntroShown()
                }
            }
        )
    }
}

extension View {
    /// 연령 확인 시트와 자녀 첫 안내 (AgeGatePresentationModifier)
    func ageGatePresentations() -> some View {
        modifier(AgeGatePresentationModifier())
    }
}

/// 기존 사용자 연령 확인: 만 14세 이상 → 기록 / 미만 → 자녀 초대 코드 → 가입 / 코드가 없어요 → 한 번 확인 뒤
/// child-claim(기존 계정은 서버가 7일 정지 → 정지 단계, 신규 계정은 삭제) (docs/AGE_SUSPENSION_PLAN.md §2-3)
struct AgeConfirmationSheet: View {
    @Environment(SyncService.self) private var sync

    private enum Step: Equatable {
        case question
        case childCode
        /// 7일 정지 중 (sync.ageSuspension). 닫을 수 없고 로그아웃만 따로 할 수 있음
        case suspended
        case childIntro
    }

    @State private var step: Step = .question
    @State private var codeInput = ""
    @State private var isWorking = false
    @State private var errorMessage: String? = nil

    /// "코드가 없어요" 확인 창 (1회 확인)
    @State private var showingNoCodeConfirm = false
    /// 가계부가 있는 사용자가 보호자의 가계부로 옮기기 전 확인 창
    @State private var showingMoveConfirm = false
    @State private var moveConfirmMessage = ""
    /// 혼자 쓰는 가계부라 옮기면 서버에서 지워짐 → 위험 표시
    @State private var moveConfirmDestructive = false
    /// 확인 창에서 "옮기기"를 누르면 보낼 코드
    @State private var pendingMoveCode: String? = nil
    /// 로그인 때 확인한 코드를 한 번만 미리 채움
    @State private var didApplyPrefill = false
    /// 정지 단계에서 로그아웃: 올리지 못한 변경이 남았을 때의 두 번째 확인
    @State private var showingSignOutForceConfirm = false
    @State private var signOutForceMessage = ""

    var body: some View {
        NavigationStack {
            List {
                if sync.ageSheetAccountDeleted {
                    deletedSection
                } else {
                    switch step {
                    case .question:
                        questionSection
                    case .childCode:
                        childCodeSection
                    case .suspended:
                        suspendedSection
                    case .childIntro:
                        childIntroSection
                    }
                    if let errorMessage, !errorMessage.isEmpty {
                        Section {
                            Text(errorMessage)
                                .font(.subheadline)
                                .foregroundColor(.red)
                                .listRowBackground(Theme.cardBackgroundColor)
                        }
                    }
                }
            }
            .screenSettingsStyle(title: "만 14세 확인")
            .alert(AgeGateText.noCodeConfirmTitle, isPresented: $showingNoCodeConfirm) {
                Button(AgeGateText.noCodeConfirmButton, role: .destructive) { continueWithoutCode() }
                Button("취소", role: .cancel) {}
            } message: {
                Text(AgeGateText.noCodeConfirmBody)
            }
            .alert(AgeGateText.moveToGuardianTitle, isPresented: $showingMoveConfirm) {
                Button(AgeGateText.moveToGuardianButton, role: moveConfirmDestructive ? ButtonRole.destructive : nil) {
                    if let code = pendingMoveCode {
                        pendingMoveCode = nil
                        performClaim(code: code)
                    }
                }
                Button("취소", role: .cancel) { pendingMoveCode = nil }
            } message: {
                Text(moveConfirmMessage)
            }
            .alert("올리지 못한 변경이 있어요", isPresented: $showingSignOutForceConfirm) {
                Button("그래도 로그아웃", role: .destructive) { signOut(force: true) }
                Button("취소", role: .cancel) {}
            } message: {
                Text(signOutForceMessage)
            }
        }
        .interactiveDismissDisabled(true)
        .onAppear {
            if sync.ageSuspension != nil {
                step = .suspended
            }
            applyPrefillIfNeeded()
        }
        .onChange(of: sync.ageSheetPrefillCode) { _, _ in
            applyPrefillIfNeeded()
        }
        .onChange(of: sync.ageSuspension) { oldValue, newValue in
            // 서버가 정지했으면(409 age_suspended) 정지 단계로 바꿉니다. 풀리면 시트는 finishAgeSheet로 닫힙니다.
            if newValue != nil && oldValue == nil {
                errorMessage = nil
                step = .suspended
            }
        }
    }

    /// 로그인 때 확인한 코드가 있으면(가계부가 있어 자동으로 옮기지 않았거나, 코드가 맞지 않음) 코드 단계로 열고 채웁니다.
    /// 정지 중이면 단계는 정지 그대로 두고 코드만 채웁니다("보호자 초대 코드 넣기"를 누르면 보임).
    private func applyPrefillIfNeeded() {
        guard !didApplyPrefill, let code = sync.ageSheetPrefillCode, !code.isEmpty else { return }
        didApplyPrefill = true
        codeInput = AccountSettingsView.normalizedChildCode(code)
        if sync.ageSuspension == nil {
            errorMessage = sync.ageSheetPrefillMessage
            step = .childCode
        }
    }

    // MARK: - 단계별 화면

    private var questionSection: some View {
        Section {
            Button {
                confirmAdult()
            } label: {
                HStack {
                    Text(AgeGateText.adultChoice)
                        .foregroundColor(.primary)
                    Spacer()
                    if isWorking {
                        ProgressView()
                    }
                }
            }
            .disabled(isWorking)
            .listRowBackground(Theme.cardBackgroundColor)
            Button {
                errorMessage = nil
                step = .childCode
            } label: {
                Text(AgeGateText.childChoice)
                    .foregroundColor(.primary)
            }
            .disabled(isWorking)
            .listRowBackground(Theme.cardBackgroundColor)
        } header: {
            Text(AgeGateText.question)
        } footer: {
            VStack(alignment: .leading, spacing: 6) {
                Text(AgeGateText.selectionHint)
                Text(AgeGateText.existingUserIntro)
            }
        }
    }

    private var childCodeSection: some View {
        Section {
            VStack(alignment: .leading, spacing: 6) {
                Text(AgeGateText.childGuideTitle)
                    .font(.headline)
                    .foregroundColor(.primary)
                Text(AgeGateText.childGuideBody)
                    .font(.subheadline)
                    .foregroundColor(Theme.secondaryTextColor)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .padding(.vertical, 4)
            .listRowBackground(Theme.cardBackgroundColor)
            TextField("자녀 초대 코드 10자리", text: $codeInput)
                .font(.system(.body, design: .monospaced))
                .textInputAutocapitalization(.characters)
                .autocorrectionDisabled()
                .onChange(of: codeInput) { _, value in
                    let normalized = AccountSettingsView.normalizedChildCode(value)
                    if normalized != value {
                        codeInput = normalized
                    }
                }
                .disabled(isWorking)
                .listRowBackground(Theme.cardBackgroundColor)
            Button {
                claimWithCode()
            } label: {
                HStack {
                    Text("코드 확인")
                        .foregroundColor(.primary)
                    Spacer()
                    if isWorking {
                        ProgressView()
                    }
                }
            }
            .disabled(isWorking || AccountSettingsView.normalizedChildCode(codeInput).count != 10)
            .listRowBackground(Theme.cardBackgroundColor)
            // 이미 정지 중이면 "코드가 없어요"는 보이지 않습니다(정지 화면으로 돌아가면 됨).
            if sync.ageSuspension == nil {
                Button {
                    startNoCode()
                } label: {
                    Text("코드가 없어요")
                        .foregroundColor(.primary)
                }
                .disabled(isWorking)
                .listRowBackground(Theme.cardBackgroundColor)
            }
            Button {
                errorMessage = nil
                step = sync.ageSuspension != nil ? .suspended : .question
            } label: {
                Text("돌아가기")
                    .foregroundColor(Theme.secondaryTextColor)
            }
            .disabled(isWorking)
            .listRowBackground(Theme.cardBackgroundColor)
        }
    }

    /// 7일 정지 화면: 제목·본문·남은 날 + 잘못 눌렀어요(만 14세 이상 기록) / 보호자 초대 코드 넣기 / 로그아웃
    private var suspendedSection: some View {
        Section {
            VStack(alignment: .leading, spacing: 6) {
                Text(AgeGateText.suspendedTitle)
                    .font(.headline)
                    .foregroundColor(.primary)
                Text(AgeGateText.suspendedBody)
                    .font(.subheadline)
                    .foregroundColor(Theme.secondaryTextColor)
                    .fixedSize(horizontal: false, vertical: true)
                if let daysLeftText = sync.ageSuspension?.daysLeftText {
                    Text(daysLeftText)
                        .font(.subheadline.weight(.semibold))
                        .foregroundColor(.red)
                }
            }
            .padding(.vertical, 4)
            .listRowBackground(Theme.cardBackgroundColor)
            Button {
                confirmAdult()
            } label: {
                HStack {
                    Text(AgeGateText.suspendedAdultButton)
                        .foregroundColor(.primary)
                    Spacer()
                    if isWorking {
                        ProgressView()
                    }
                }
            }
            .disabled(isWorking)
            .listRowBackground(Theme.cardBackgroundColor)
            Button {
                errorMessage = nil
                step = .childCode
            } label: {
                Text(AgeGateText.suspendedCodeButton)
                    .foregroundColor(.primary)
            }
            .disabled(isWorking)
            .listRowBackground(Theme.cardBackgroundColor)
            Button(role: .destructive) {
                signOut(force: false)
            } label: {
                Text(AgeGateText.suspendedSignOutButton)
                    .foregroundColor(.red)
            }
            .disabled(isWorking)
            .listRowBackground(Theme.cardBackgroundColor)
        }
    }

    private var childIntroSection: some View {
        Section {
            Text(AgeGateText.childIntro)
                .font(.subheadline)
                .foregroundColor(.primary)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.vertical, 4)
                .listRowBackground(Theme.cardBackgroundColor)
            Button {
                sync.markChildIntroShown()
                Task { await sync.finishAgeSheet() }
            } label: {
                Text("확인")
                    .foregroundColor(.primary)
            }
            .listRowBackground(Theme.cardBackgroundColor)
        }
    }

    private var deletedSection: some View {
        Section {
            // 정지 기한이 지나 지웠으면 만료 안내, 아니면 가입하지 못했다는 안내 (SyncService가 ageGateNotice에 담음)
            Text(sync.ageGateNotice ?? AgeGateText.signupDenied)
                .font(.subheadline)
                .foregroundColor(.primary)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.vertical, 4)
                .listRowBackground(Theme.cardBackgroundColor)
            Button {
                Task { await sync.finishAgeSheet() }
            } label: {
                Text("확인")
                    .foregroundColor(.primary)
            }
            .listRowBackground(Theme.cardBackgroundColor)
        }
    }

    // MARK: - 동작

    /// 만 14세 이상 기록 (질문 단계, 정지 단계의 "잘못 눌렀어요" 모두). 성공하면 정지가 풀리고 가계부 확인·동기화를 이어갑니다.
    private func confirmAdult() {
        guard !isWorking else { return }
        isWorking = true
        errorMessage = nil
        Task {
            do {
                try await sync.confirmAge14Plus()
                isWorking = false
                await sync.finishAgeSheet()
            } catch {
                isWorking = false
                errorMessage = Self.message(for: error)
            }
        }
    }

    /// "코드 확인": 지금 가계부가 있거나 합쳐질 이 기기의 내역이 있으면 보호자의 가계부로 옮기기 전에 확인 창을 띄우고,
    /// 둘 다 없으면 바로 가입합니다.
    /// 정지 중이면 claimWithCodeWhileSuspended로 가계부 구성을 확인합니다(0008: 정지 중 my_household가 age_suspended로 실패함).
    private func claimWithCode() {
        let code = AccountSettingsView.normalizedChildCode(codeInput)
        guard code.count == 10, !isWorking else { return }
        isWorking = true
        errorMessage = nil
        let isSuspended = sync.ageSuspension != nil
        Task {
            if isSuspended {
                await claimWithCodeWhileSuspended(code: code)
                return
            }
            let loaded: HouseholdInfo?
            do {
                loaded = try await sync.reloadHousehold()
            } catch {
                // 가계부가 있는지 모르면 옮기지 않습니다(혼자 쓰던 가계부가 지워질 수 있음).
                isWorking = false
                errorMessage = Self.message(for: error)
                return
            }
            let localCount = sync.localTransactionCount
            let mergesLocalRecords = localCount > 0 && !sync.isLinkedToHousehold
            guard let current = loaded else {
                isWorking = false
                if mergesLocalRecords {
                    // 가계부는 없지만 이 기기의 내역이 보호자의 가계부에 합쳐짐 → 한 번 확인합니다.
                    moveConfirmMessage = AgeGateText.localRecordsMergeIntoGuardian(localCount)
                    moveConfirmDestructive = false
                    pendingMoveCode = code
                    showingMoveConfirm = true
                } else {
                    performClaim(code: code)
                }
                return
            }
            let isSole = current.members.count <= 1
            var message = isSole ? AgeGateText.moveToGuardianSole : AgeGateText.moveToGuardianShared
            if mergesLocalRecords {
                message += " " + AgeGateText.localRecordsMergeIntoGuardian(localCount)
            }
            moveConfirmMessage = message
            moveConfirmDestructive = isSole
            pendingMoveCode = code
            isWorking = false
            showingMoveConfirm = true
        }
    }

    /// 정지 중 "코드 확인" (docs/SUSPENSION_GUARDS_PLAN.md §4). isWorking이 켜진 상태에서 부릅니다.
    /// - my_age_suspension의 membership: "none" → 가계부 없음 분기, "sole"·"shared" → 그 문구로 확인 창
    /// - membership을 모름(옛 서버·조회 실패) → my_household로 확인. 그것도 실패하면 모름 문구와 위험 표시로 확인 창
    private func claimWithCodeWhileSuspended(code: String) async {
        let membership = await sync.suspendedMembership()
        // true = 혼자, false = 함께 씀, nil = 모름
        var isSole: Bool? = nil
        switch membership {
        case "none"?:
            presentNoHouseholdClaim(code: code)
            return
        case "sole"?:
            isSole = true
        case "shared"?:
            isSole = false
        default:
            do {
                guard let current = try await sync.reloadHousehold() else {
                    presentNoHouseholdClaim(code: code)
                    return
                }
                isSole = current.members.count <= 1
            } catch {
                // 정지 중이라 my_household가 거절될 수 있습니다(age_suspended). 구성을 모르는 채로 한 번 확인받습니다.
                print("my_household (suspended claim) failed: \(error)")
                isSole = nil
            }
        }
        let localCount = sync.localTransactionCount
        let mergesLocalRecords = localCount > 0 && !sync.isLinkedToHousehold
        var message: String
        if let knownSole = isSole {
            message = knownSole ? AgeGateText.moveToGuardianSole : AgeGateText.moveToGuardianShared
        } else {
            message = AgeGateText.moveToGuardianUnknown
        }
        if mergesLocalRecords {
            message += " " + AgeGateText.localRecordsMergeIntoGuardian(localCount)
        }
        moveConfirmMessage = message
        // 혼자이거나 모르면 위험 표시 (웹: soleMember !== false)
        moveConfirmDestructive = isSole != false
        pendingMoveCode = code
        isWorking = false
        showingMoveConfirm = true
    }

    /// 가계부가 없을 때(정지 중 분기): 이 기기의 내역이 보호자의 가계부에 합쳐지면 한 번 확인하고, 아니면 바로 가입합니다.
    private func presentNoHouseholdClaim(code: String) {
        let localCount = sync.localTransactionCount
        let mergesLocalRecords = localCount > 0 && !sync.isLinkedToHousehold
        isWorking = false
        if mergesLocalRecords {
            moveConfirmMessage = AgeGateText.localRecordsMergeIntoGuardian(localCount)
            moveConfirmDestructive = false
            pendingMoveCode = code
            showingMoveConfirm = true
        } else {
            performClaim(code: code)
        }
    }

    /// 코드를 직접 적은 경우: 잘못 적어도 계정을 지우거나 정지하지 않도록 deleteIfInvalid: false로 보냅니다.
    private func performClaim(code: String) {
        guard code.count == 10, !isWorking else { return }
        isWorking = true
        errorMessage = nil
        Task {
            do {
                let outcome = try await sync.claimChildInvite(code: code, deleteIfInvalid: false, showNoticeInSheet: true)
                isWorking = false
                if outcome == .joined {
                    if sync.hasShownChildIntro {
                        await sync.finishAgeSheet()
                    } else {
                        step = .childIntro
                    }
                }
                // .accountDeleted: sync.ageSheetAccountDeleted가 켜져 안내를 보여 줍니다.
            } catch {
                isWorking = false
                errorMessage = Self.message(for: error)
            }
        }
    }

    /// "코드가 없어요": 한 번 확인합니다.
    private func startNoCode() {
        guard !isWorking else { return }
        errorMessage = nil
        showingNoCodeConfirm = true
    }

    /// 확인한 뒤: child-claim {code: null, deleteIfInvalid: true, confirmDelete: true}.
    /// 기존 계정 → 서버가 7일 정지(409 age_suspended) → 정지 단계, 신규 계정 → 서버가 지움(403 accountDeleted) → 로그아웃·정리 안내.
    /// confirmDelete: true는 이 경로(와 정지 기한이 지난 경우)에서만 보냅니다.
    private func continueWithoutCode() {
        guard !isWorking else { return }
        isWorking = true
        errorMessage = nil
        Task {
            do {
                let outcome = try await sync.claimChildInvite(
                    code: nil,
                    deleteIfInvalid: true,
                    confirmDelete: true,
                    showNoticeInSheet: true
                )
                isWorking = false
                if outcome == .joined {
                    await sync.finishAgeSheet()
                }
            } catch let error as ChildClaimError where error.isAgeSuspended {
                // sync.ageSuspension이 담겨 onChange가 정지 단계로 바꿉니다. 이미 담겨 있었어도 정지 단계로 맞춥니다.
                isWorking = false
                errorMessage = nil
                step = .suspended
            } catch {
                isWorking = false
                errorMessage = Self.message(for: error)
            }
        }
    }

    /// 정지 단계의 로그아웃. 올리지 못한 변경이 남으면(force == false) 두 번째 확인 창을 띄웁니다.
    /// 로그아웃하면 SyncService가 시트를 닫습니다.
    private func signOut(force: Bool) {
        guard !isWorking else { return }
        isWorking = true
        errorMessage = nil
        Task {
            let outcome = await sync.signOut(force: force)
            isWorking = false
            if case let .pendingRemains(count, offline) = outcome {
                signOutForceMessage = offline
                    ? "인터넷이 연결되지 않아 변경 \(count)건을 올리지 못했어요. 그래도 로그아웃하면 이 변경은 사라져요."
                    : "변경 \(count)건을 서버에 올리지 못했어요. 그래도 로그아웃하면 이 변경은 사라져요."
                showingSignOutForceConfirm = true
            }
        }
    }

    private static func message(for error: Error) -> String {
        AccountSettingsView.ageRuleMessage(for: error) ?? error.localizedDescription
    }
}
