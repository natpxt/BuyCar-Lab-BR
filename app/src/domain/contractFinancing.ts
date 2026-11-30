import {
  calculateInitialPayment,
  calculateMonthlyEffectiveRate,
  comparePriceStrategies,
  validatePriceFinancingScenarioInput,
  type ComparedPriceScenario,
  type EffectiveRate,
  type ExtraPaymentSchedule,
  type FinancedAmountInput,
  type PeriodicCharge,
  type PriceScheduleEntry,
  type PriceStrategyComparison,
} from './financing'

export const contractExpenseLabels = {
  iof: 'IOF',
  registration: 'Registro do contrato',
  fee: 'Tarifa',
  insurance: 'Seguro',
  accessory: 'Acessórios',
  other: 'Outros',
} as const

export type ContractExpenseCategory = keyof typeof contractExpenseLabels

interface ExpenseValue {
  readonly category: ContractExpenseCategory
  readonly description?: string
  readonly amount: number
}

export type ContractExpense = ExpenseValue & (
  | { readonly payment: 'financed' }
  | { readonly payment: 'upfront'; readonly creditLinked: boolean }
  | { readonly payment: 'during'; readonly creditLinked: boolean }
      & Pick<PeriodicCharge, 'startPeriod' | 'endPeriod' | 'frequencyMonths'>
)

export interface ContractInput {
  readonly netCredit: number
  readonly principal: number
  readonly payment: number
  readonly reportedMonthlyCet?: number
  readonly reportedAnnualCet?: number
  readonly releaseDate?: string
  readonly firstDueDate?: string
  readonly expenses: readonly ContractExpense[]
}

interface ContractFinancingInput {
  readonly contract: ContractInput
  readonly purchase: FinancedAmountInput
  readonly rate: EffectiveRate
  readonly termMonths: number
  readonly extraPaymentSchedule?: ExtraPaymentSchedule
}

export interface ContractFinancingResult {
  readonly contract: ContractInput
  readonly comparison: PriceStrategyComparison
  readonly composedNetCredit: number | null
  readonly composedPrincipal: number
  readonly financedCosts: number
  readonly modeledPayment: number
  readonly estimatedAnnualCet: number | null
  readonly upfrontExpenses: number
  readonly downPayment: number
  readonly tradeInValue: number
}

const dayMs = 86_400_000

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

export function isMoney(value: number, positive = false): boolean {
  return Number.isFinite(value)
    && Math.abs(value * 100) <= Number.MAX_SAFE_INTEGER
    && (positive ? value > 0 : value >= 0)
}

export function financingDateTimestamp(value: string): number {
  if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) {
    throw new Error('Informe uma data válida para o financiamento.')
  }
  const timestamp = Date.parse(value)
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) {
    throw new Error('Informe uma data válida para o financiamento.')
  }
  return timestamp
}

export function contractDueDate(firstDueDate: string, period: number): string {
  const first = new Date(financingDateTimestamp(firstDueDate))
  const year = first.getUTCFullYear()
  const month = first.getUTCMonth() + period - 1
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return new Date(Date.UTC(year, month, Math.min(first.getUTCDate(), lastDay)))
    .toISOString().slice(0, 10)
}

type SeparateCharge = PeriodicCharge & { readonly creditLinked: boolean }

export function toPeriodicCharges(expenses: readonly ContractExpense[]): SeparateCharge[] {
  return expenses.flatMap((expense) => expense.payment === 'during' ? [{
    amount: expense.amount,
    description: expense.description?.trim() || contractExpenseLabels[expense.category],
    startPeriod: expense.startPeriod,
    endPeriod: expense.endPeriod,
    frequencyMonths: expense.frequencyMonths,
    creditLinked: expense.creditLinked,
  }] : [])
}

export function validateContractFinancing(input: ContractFinancingInput): void {
  const { contract, purchase, rate, termMonths } = input
  if (!contract || typeof contract !== 'object' || !Array.isArray(contract.expenses)) {
    throw new Error('Informe os dados e as despesas da CCB.')
  }
  if (!Number.isInteger(termMonths) || termMonths < 1 || termMonths > 1200) {
    throw new Error('O prazo da CCB deve estar entre 1 e 1.200 meses.')
  }
  if (!isMoney(contract.netCredit, true) || !isMoney(contract.principal, true)) {
    throw new Error('Informe o crédito líquido e o principal contratado, maiores que zero.')
  }
  const installmentTotal = contract.payment * termMonths
  if (!isMoney(contract.payment, true)
    || installmentTotal + contract.principal * Number.EPSILON < contract.principal) {
    throw new Error('A prestação fixa informada não quita o principal no prazo da CCB.')
  }
  for (const value of [purchase?.price, purchase?.tradeInValue, purchase?.additionalDownPayment]) {
    if (value !== undefined && !isMoney(value)) throw new Error('Confira os valores da compra.')
  }
  for (const cet of [contract.reportedMonthlyCet, contract.reportedAnnualCet]) {
    if (cet !== undefined && (!Number.isFinite(cet) || cet < 0)) {
      throw new Error('Informe um CET válido e não negativo.')
    }
  }
  const release = contract.releaseDate === undefined ? undefined : financingDateTimestamp(contract.releaseDate)
  const due = contract.firstDueDate === undefined ? undefined : financingDateTimestamp(contract.firstDueDate)
  if (release !== undefined && due !== undefined && release >= due) {
    throw new Error('O primeiro vencimento deve ocorrer depois da data de liberação.')
  }
  validateFinancingExpenses(contract.expenses)
  if (contract.expenses.some((expense) => expense.payment === 'during'
    && (expense.startPeriod > termMonths || (expense.endPeriod ?? termMonths) > termMonths))) {
    throw new Error('A cobrança deve ocorrer dentro do prazo contratado.')
  }
  const issues = validatePriceFinancingScenarioInput({
    principal: contract.principal,
    termMonths,
    rate,
    strategy: 'none',
    extraPaymentSchedule: input.extraPaymentSchedule,
    periodicCharges: toPeriodicCharges(contract.expenses),
  })
  if (issues.length > 0) throw new Error(issues.map((issue) => issue.message).join('; '))
}

export function validateFinancingExpenses(expenses: readonly ContractExpense[]): void {
  for (const expense of expenses) {
    if (!expense || !Object.hasOwn(contractExpenseLabels, expense.category)
      || !isMoney(expense.amount, true)
      || (expense.description !== undefined && typeof expense.description !== 'string')) {
      throw new Error('Informe uma categoria e um valor positivo para cada despesa.')
    }
    if (expense.payment === 'financed') continue
    if ((expense.payment !== 'upfront' && expense.payment !== 'during') || typeof expense.creditLinked !== 'boolean') {
      throw new Error('Informe a forma de pagamento e o vínculo com o crédito para cada despesa.')
    }
  }
}

function calibrateRate(principal: number, payment: number, termMonths: number): number {
  if (payment <= principal / termMonths) return 0
  let low = 0
  let high = payment / principal
  for (let step = 0; step < 80; step += 1) {
    const rate = (low + high) / 2
    if (calculateInitialPayment(principal, rate, termMonths) < payment) low = rate
    else high = rate
  }
  return (low + high) / 2
}

export function expenseTotal(expenses: readonly ContractExpense[], payment: ContractExpense['payment']): number {
  return expenses.reduce((total, item) => total + (item.payment === payment ? item.amount : 0), 0)
}

export function estimateAnnualFinancingCet(
  netCredit: number,
  releaseDate: string,
  firstDueDate: string,
  schedule: readonly Pick<PriceScheduleEntry, 'period' | 'contractualPayment'>[],
  expenses: readonly ContractExpense[],
): number | null {
  const net = netCredit - expenses.reduce((total, item) => (
    item.payment === 'upfront' && item.creditLinked ? total + item.amount : total
  ), 0)
  if (net <= 0) return null
  const releasedAt = financingDateTimestamp(releaseDate)
  const charges = toPeriodicCharges(expenses).filter((charge) => charge.creditLinked)
  const flows = schedule.map(({ period, contractualPayment }) => {
    const dueAt = Date.parse(contractDueDate(firstDueDate, period))
    const amount = charges.reduce((total, charge) => (
      period >= charge.startPeriod && period <= (charge.endPeriod ?? schedule.length)
        && (period - charge.startPeriod) % charge.frequencyMonths === 0
        ? total + charge.amount : total
    ), contractualPayment)
    return { amount, years: (dueAt - releasedAt) / (365 * dayMs) }
  })
  const balance = (logGrowth: number) => flows.reduce(
    (total, flow) => total + flow.amount * Math.exp(-logGrowth * flow.years), -net,
  )
  let low = -1
  let high = 1
  while (balance(low) < 0 && low > -1024) low *= 2
  while (balance(high) > 0 && high < 1024) high *= 2
  if (balance(low) < 0 || balance(high) > 0) return null
  for (let step = 0; step < 80; step += 1) {
    const middle = (low + high) / 2
    if (balance(middle) > 0) low = middle
    else high = middle
  }
  const annualRate = Math.expm1((low + high) / 2)
  return Number.isFinite(annualRate) && annualRate > -1 ? annualRate : null
}

export function calculateContractFinancing(input: ContractFinancingInput): ContractFinancingResult {
  validateContractFinancing(input)
  const { contract, purchase, rate, termMonths, extraPaymentSchedule } = input
  const downPayment = purchase.additionalDownPayment ?? 0
  const tradeInValue = purchase.tradeInValue ?? 0
  const financedCosts = roundMoney(expenseTotal(contract.expenses, 'financed'))
  const charges = toPeriodicCharges(contract.expenses)
  const monthlyRate = calibrateRate(contract.principal, contract.payment, termMonths)
  const comparison = comparePriceStrategies({
    principal: contract.principal,
    termMonths,
    rate: { value: monthlyRate, periodicity: 'monthly' },
    fixedContractPayment: contract.payment,
    extraPaymentSchedule,
    periodicCharges: charges,
  })
  return {
    contract,
    comparison,
    composedNetCredit: purchase.price === undefined
      ? null : roundMoney(purchase.price - downPayment - tradeInValue),
    composedPrincipal: roundMoney(contract.netCredit + financedCosts),
    financedCosts,
    modeledPayment: calculateInitialPayment(contract.principal, calculateMonthlyEffectiveRate(rate), termMonths),
    estimatedAnnualCet: contract.releaseDate && contract.firstDueDate
      ? estimateAnnualFinancingCet(contract.netCredit, contract.releaseDate, contract.firstDueDate, comparison.none.schedule, contract.expenses)
      : null,
    upfrontExpenses: roundMoney(expenseTotal(contract.expenses, 'upfront')),
    downPayment,
    tradeInValue,
  }
}

export function summarizeContractCash(result: ContractFinancingResult, scenario: ComparedPriceScenario) {
  const installments = scenario.totalExtraPayments === 0
    ? roundMoney(result.contract.payment * scenario.originalTermMonths)
    : roundMoney(scenario.schedule.reduce((total, row) => total + row.contractualPayment, 0))
  const expensesPaidSeparately = roundMoney(result.upfrontExpenses + scenario.totalPeriodicCharges)
  const cashOutlay = roundMoney(result.downPayment + installments + scenario.totalExtraPayments + expensesPaidSeparately)
  return {
    installments,
    expensesPaidSeparately,
    cashOutlay,
    acquisitionTotal: roundMoney(cashOutlay + result.tradeInValue),
  }
}
