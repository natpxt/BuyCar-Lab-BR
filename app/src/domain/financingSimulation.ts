import {
  contractDueDate,
  estimateAnnualFinancingCet,
  expenseTotal,
  financingDateTimestamp,
  isMoney,
  roundMoney,
  toPeriodicCharges,
  validateFinancingExpenses,
  type ContractExpense,
} from './contractFinancing'
import {
  calculateFinancedAmount,
  calculatePriceBaseline,
  comparePriceStrategies,
  validatePriceFinancingScenarioInput,
  type ComparedPriceScenario,
  type EffectiveRate,
  type ExtraPaymentSchedule,
  type ExtraPaymentStrategy,
  type FinancedAmountResult,
  type FinancedAmountInput,
  type PriceStrategyComparison,
} from './financing'

export const trackedCostCategories = ['fee', 'registration', 'insurance'] as const
export type TrackedCostCategory = typeof trackedCostCategories[number]
export type SimulationExpense = ContractExpense & { readonly mayIncludeIof?: true }
export type IofInput =
  | { readonly mode: 'none' }
  | { readonly mode: 'estimate'; readonly payment: 'financed' | 'upfront' }
  | { readonly mode: 'manual'; readonly payment: 'financed' | 'upfront'; readonly amount?: number }

interface SimulationDates {
  readonly referenceDate: string
  readonly releaseDate?: string
  readonly firstDueDate?: string
}

export interface FinancingSimulationDetails extends SimulationDates {
  readonly iof: IofInput
  readonly expenses: readonly SimulationExpense[]
  readonly absentCosts: readonly TrackedCostCategory[]
  readonly interestEstimated: boolean
}

export interface SimulationInput {
  readonly purchase: FinancedAmountInput
  readonly rate: EffectiveRate
  readonly termMonths: number
  readonly strategy?: ExtraPaymentStrategy
  readonly extraPaymentSchedule?: ExtraPaymentSchedule
  readonly simulation: FinancingSimulationDetails
}

export interface SimulationCalendar {
  readonly releaseDate: string
  readonly firstDueDate: string
  readonly assumedRelease: boolean
  readonly assumedFirstDue: boolean
}

export interface FinancingSimulationResult {
  readonly comparison: PriceStrategyComparison
  readonly financedAmount: FinancedAmountResult
  readonly netCredit: number
  readonly iofAmount: number
  readonly iof: IofInput
  readonly financedCosts: number
  readonly estimatedAnnualCet: number | null
  readonly calendar: SimulationCalendar
  readonly pendingCosts: readonly (TrackedCostCategory | 'iof')[]
  readonly interestEstimated: boolean
  readonly upfrontExpenses: number
  readonly downPayment: number
  readonly tradeInValue: number
  readonly hasFullPurchase: boolean
}

const iofDailyRate = 0.000082
const iofAdditionalRate = 0.0038
const dayMs = 86_400_000

export function resolveSimulationCalendar(dates: SimulationDates): SimulationCalendar {
  financingDateTimestamp(dates.referenceDate)
  const releaseDate = dates.releaseDate ?? (dates.firstDueDate
    ? contractDueDate(dates.firstDueDate, 0) : dates.referenceDate)
  const firstDueDate = dates.firstDueDate ?? contractDueDate(releaseDate, 2)
  if (financingDateTimestamp(firstDueDate) <= financingDateTimestamp(releaseDate)) {
    throw new Error('O primeiro vencimento deve ocorrer depois da liberação do crédito.')
  }
  return {
    releaseDate, firstDueDate,
    assumedRelease: dates.releaseDate === undefined,
    assumedFirstDue: dates.firstDueDate === undefined,
  }
}

function prepareSimulation(input: SimulationInput) {
  const { purchase, simulation, rate, termMonths } = input
  if (!purchase || !simulation || !Array.isArray(simulation.expenses)
    || !Array.isArray(simulation.absentCosts) || !simulation.iof
    || typeof simulation.interestEstimated !== 'boolean') {
    throw new Error('Informe os dados da simulação.')
  }
  if (!Number.isInteger(termMonths) || termMonths < 1 || termMonths > 1200) {
    throw new Error('O prazo deve estar entre 1 e 1.200 meses.')
  }
  const calendar = resolveSimulationCalendar(simulation)
  const credit = calculateFinancedAmount({ ...purchase, financedCosts: undefined })
  validateFinancingExpenses(simulation.expenses)
  if (simulation.expenses.some((item) => item.category === 'iof')) throw new Error('Preencha o IOF no campo próprio.')
  if (simulation.absentCosts.some((category) => !trackedCostCategories.includes(category))) {
    throw new Error('Confira as categorias de despesas.')
  }

  const { iof } = simulation
  if (iof.mode !== 'none') {
    if ((iof.mode !== 'estimate' && iof.mode !== 'manual')
      || (iof.payment !== 'financed' && iof.payment !== 'upfront')
      || (iof.mode === 'manual' && iof.amount !== undefined && !isMoney(iof.amount))) {
      throw new Error('Confira o valor e a forma de pagamento do IOF.')
    }
    if ((iof.mode === 'estimate' || (iof.amount ?? 0) > 0)
      && simulation.expenses.some((item) => item.mayIncludeIof)) {
      throw new Error('Confira se o IOF já está incluído nos custos antigos antes de acrescentá-lo.')
    }
  }
  const base = roundMoney(credit.amount + expenseTotal(simulation.expenses, 'financed'))
  if (!isMoney(credit.amount, true) || !isMoney(base, true)) throw new Error('O crédito para a compra deve ser maior que zero.')
  const issues = validatePriceFinancingScenarioInput({
    principal: base, termMonths, rate,
    strategy: input.strategy === undefined ? 'none' : input.strategy,
    extraPaymentSchedule: input.extraPaymentSchedule,
    periodicCharges: toPeriodicCharges(simulation.expenses),
  })
  if (issues.length > 0) throw new Error(issues.map((issue) => issue.message).join('; '))
  return { calendar, credit, base }
}

export function validateFinancingSimulation(input: SimulationInput): void {
  prepareSimulation(input)
}

function estimateIof(base: number, rate: EffectiveRate, termMonths: number, calendar: SimulationCalendar): number {
  const releasedAt = financingDateTimestamp(calendar.releaseDate)
  const { schedule } = calculatePriceBaseline({ principal: base, rate, termMonths })
  const daily = schedule.reduce((total, row) => {
    const dueAt = Date.parse(contractDueDate(calendar.firstDueDate, row.period))
    const days = Math.min(365, (dueAt - releasedAt) / dayMs)
    return total + row.principalAmortizedByPayment * days * iofDailyRate
  }, 0)
  return roundMoney(base * iofAdditionalRate + daily)
}

export function previewEstimatedIof(input: SimulationInput): number {
  const { calendar, base } = prepareSimulation(input)
  return estimateIof(base, input.rate, input.termMonths, calendar)
}

export function calculateFinancingSimulation(input: SimulationInput): FinancingSimulationResult {
  const { calendar, credit, base } = prepareSimulation(input)
  const { purchase, rate, termMonths, extraPaymentSchedule, simulation } = input
  const { iof } = simulation
  const iofAmount = iof.mode === 'estimate' ? estimateIof(base, rate, termMonths, calendar)
    : iof.mode === 'manual' ? roundMoney(iof.amount ?? 0) : 0
  const iofExpense: ContractExpense | undefined = iof.mode === 'none' || iofAmount === 0 ? undefined
    : iof.payment === 'financed'
      ? { category: 'iof', payment: 'financed', amount: iofAmount }
      : { category: 'iof', payment: 'upfront', creditLinked: true, amount: iofAmount }
  const expenses = iofExpense ? [...simulation.expenses, iofExpense] : simulation.expenses
  const financedCosts = roundMoney(expenseTotal(expenses, 'financed'))
  const principal = roundMoney(credit.amount + financedCosts)
  const comparison = comparePriceStrategies({
    principal, rate, termMonths, extraPaymentSchedule, periodicCharges: toPeriodicCharges(expenses),
  })
  const pendingCosts: (TrackedCostCategory | 'iof')[] = trackedCostCategories.filter((category) =>
    !simulation.absentCosts.includes(category) && !simulation.expenses.some((expense) => expense.category === category))
  if (iof.mode === 'manual' && iof.amount === undefined) pendingCosts.push('iof')
  return {
    comparison, financedAmount: { amount: principal, source: credit.source }, netCredit: credit.amount,
    iofAmount, iof, financedCosts, calendar, pendingCosts,
    interestEstimated: simulation.interestEstimated,
    estimatedAnnualCet: estimateAnnualFinancingCet(
      credit.amount, calendar.releaseDate, calendar.firstDueDate, comparison.none.schedule, expenses,
    ),
    upfrontExpenses: roundMoney(expenseTotal(expenses, 'upfront')),
    downPayment: purchase.additionalDownPayment ?? 0,
    tradeInValue: purchase.tradeInValue ?? 0,
    hasFullPurchase: purchase.price !== undefined,
  }
}

export function summarizeSimulationCash(result: FinancingSimulationResult, scenario: ComparedPriceScenario) {
  const installments = roundMoney(scenario.schedule.reduce((total, row) => total + row.contractualPayment, 0))
  const expensesPaidSeparately = roundMoney(result.upfrontExpenses + scenario.totalPeriodicCharges)
  const cashOutlay = roundMoney(result.downPayment + result.upfrontExpenses + scenario.totalDisbursed)
  return { installments, expensesPaidSeparately, cashOutlay, acquisitionTotal: roundMoney(cashOutlay + result.tradeInValue) }
}
