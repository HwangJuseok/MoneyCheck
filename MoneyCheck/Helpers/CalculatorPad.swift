import SwiftUI

public struct CalculatorPad: View {
    @Binding public var isPresented: Bool
    @Binding public var amount: Double
    @State private var expression: String = ""
    @State private var displayText: String = "0"
    
    let columns = [
        GridItem(.flexible()),
        GridItem(.flexible()),
        GridItem(.flexible()),
        GridItem(.flexible())
    ]
    
    public init(isPresented: Binding<Bool>, amount: Binding<Double>) {
        self._isPresented = isPresented
        self._amount = amount
        // 시작 시 기존 금액 표시
        self._displayText = State(initialValue: amount.wrappedValue > 0 ? String(Int(amount.wrappedValue)) : "0")
    }
    
    public var body: some View {
        VStack(spacing: MCSpace.sm) {
            // 디스플레이 영역 (시트의 끌기 막대는 presentationDragIndicator가 그린다)
            VStack(alignment: .trailing, spacing: MCSpace.xxs) {
                if !expression.isEmpty {
                    Text(expression)
                        .monospacedDigit()
                        .mcFont(.subhead)
                        .foregroundStyle(Theme.textSecondary)
                        .lineLimit(1)
                }
                HStack(alignment: .firstTextBaseline, spacing: MCSpace.xxs) {
                    Text(formatDisplayNumber(displayText))
                        .mcFont(.amountXL)
                        .foregroundStyle(Theme.text)
                        .lineLimit(1)
                        .minimumScaleFactor(0.6)
                    Text("원")
                        .mcFont(.heading)
                        .foregroundStyle(Theme.textSecondary)
                }
            }
            .frame(maxWidth: .infinity, alignment: .trailing)
            .padding(.horizontal, MCSpace.xl)
            .padding(.vertical, MCSpace.md)
            .background(Theme.surface, in: RoundedRectangle(cornerRadius: MCRadius.md))
            .overlay(
                RoundedRectangle(cornerRadius: MCRadius.md)
                    .strokeBorder(Theme.rule, lineWidth: 1)
            )
            .padding(.horizontal, MCSpace.md)
            .padding(.top, MCSpace.lg)

            // 키패드 그리드
            LazyVGrid(columns: columns, spacing: MCSpace.sm) {
                // 첫번째 줄
                keyButton("C", textColor: Theme.danger) { clear() }
                keyButton("÷", textColor: Theme.fixed) { addOperator("/") }
                keyButton("×", textColor: Theme.fixed) { addOperator("*") }
                keyButton("⌫") { backspace() }

                // 두번째 줄
                keyButton("7") { appendNumber("7") }
                keyButton("8") { appendNumber("8") }
                keyButton("9") { appendNumber("9") }
                keyButton("−", textColor: Theme.fixed) { addOperator("-") }

                // 세번째 줄
                keyButton("4") { appendNumber("4") }
                keyButton("5") { appendNumber("5") }
                keyButton("6") { appendNumber("6") }
                keyButton("+", textColor: Theme.fixed) { addOperator("+") }

                // 네번째 줄
                keyButton("1") { appendNumber("1") }
                keyButton("2") { appendNumber("2") }
                keyButton("3") { appendNumber("3") }
                keyButton("=", color: Theme.fixed, textColor: Color.readableOn(Theme.fixed)) { calculate() }

                // 다섯번째 줄
                keyButton("0", span: 2) { appendNumber("0") }
                keyButton("00") { appendNumber("00") }
                keyButton("입력 완료", color: Theme.accent, textColor: Theme.onAccent, role: .heading, span: 1) {
                    calculate()
                    amount = Double(displayText) ?? 0.0
                    isPresented = false
                }
            }
            .padding(.horizontal, MCSpace.md)
            .padding(.bottom, MCSpace.xl)
        }
        .background(Theme.background)
    }

    // 버튼 템플릿: 키패드는 paper-pressed 면, 반경 12
    @ViewBuilder
    private func keyButton(
        _ text: String,
        color: Color = Theme.control,
        textColor: Color = Theme.text,
        role: MCTextRole = .title,
        span: Int = 1,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            Text(text)
                .monospacedDigit()
                .mcFont(role)
                .foregroundStyle(textColor)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
                .frame(maxWidth: .infinity)
                .frame(height: 54)
                .background(color, in: RoundedRectangle(cornerRadius: MCRadius.md))
                .contentShape(RoundedRectangle(cornerRadius: MCRadius.md))
        }
        .gridCellColumns(span)
    }
    
    // MARK: - 계산기 로직
    private func appendNumber(_ num: String) {
        if displayText == "0" && num != "00" {
            displayText = num
        } else if displayText == "0" && num == "00" {
            // 아무것도 안함
        } else {
            displayText += num
        }
    }
    
    private func addOperator(_ op: String) {
        calculate() // 현재 입력되던 값 먼저 반영
        expression = displayText + " " + op + " "
        displayText = "0"
    }
    
    private func backspace() {
        if displayText.count > 1 {
            displayText.removeLast()
        } else {
            displayText = "0"
        }
    }
    
    private func clear() {
        displayText = "0"
        expression = ""
    }
    
    private func calculate() {
        guard !expression.isEmpty else { return }
        
        let components = expression.split(separator: " ")
        guard components.count >= 2 else { return }
        
        let firstVal = Double(components[0]) ?? 0.0
        let op = String(components[1])
        let secondVal = Double(displayText) ?? 0.0
        
        var result: Double = 0.0
        
        switch op {
        case "+": result = firstVal + secondVal
        case "-": result = firstVal - secondVal
        case "*": result = firstVal * secondVal
        case "/": result = secondVal != 0 ? firstVal / secondVal : 0
        default: result = secondVal
        }
        
        // 정수면 소수점 제거
        if result.truncatingRemainder(dividingBy: 1) == 0 {
            displayText = String(Int(result))
        } else {
            displayText = String(format: "%.1f", result)
        }
        
        expression = ""
    }
    
    private func formatDisplayNumber(_ val: String) -> String {
        guard let num = Double(val) else { return val }
        let formatter = NumberFormatter()
        formatter.numberStyle = .decimal
        return formatter.string(from: NSNumber(value: num)) ?? val
    }
}
