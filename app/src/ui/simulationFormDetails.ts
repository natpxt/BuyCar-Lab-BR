import type { CandidateFinancingInput } from '../application/appState'
import { roundMoney, type ContractExpenseCategory } from '../domain/contractFinancing'
import type { FinancingSimulationDetails, IofInput, SimulationExpense, TrackedCostCategory } from '../domain/financingSimulation'
import { numberToInput, parsePtBrNumber, parseOptionalPtBrNumber } from './format'

export interface SimulationExpenseRow {
  readonly key: string
  readonly category: Exclude<ContractExpenseCategory, 'iof'>
  readonly description: string
  readonly amount: string
  readonly payment: 'financed' | 'upfront' | 'once' | 'recurring'
  readonly creditLinked: boolean
  readonly startPeriod: string
  readonly endPeriod: string
  readonly frequencyMonths: string
  readonly mayIncludeIof?: true
}

export interface SimulationFormDetails {
  readonly referenceDate: string
  readonly releaseDate: string
  readonly firstDueDate: string
  readonly iofMode: IofInput['mode']
  readonly iofPayment: 'financed' | 'upfront'
  readonly iofAmount: string
  readonly iofExclusionConfirmed: boolean
  readonly interestEstimated: boolean
  readonly expenses: readonly SimulationExpenseRow[]
  readonly absentCosts: readonly TrackedCostCategory[]
}

export function newExpenseRow(key: string): SimulationExpenseRow {
  return {
    key, category: 'fee', description: '', amount: '', payment: 'financed',
    creditLinked: false, startPeriod: '', endPeriod: '', frequencyMonths: '1',
  }
}

function expenseToRow(expense: SimulationExpense, index: number): SimulationExpenseRow {
  const row: SimulationExpenseRow = {
    ...newExpenseRow(`expense-${index}`),
    category: expense.category === 'iof' ? 'other' : expense.category,
    description: expense.description ?? '',
    amount: numberToInput(expense.amount),
    mayIncludeIof: expense.mayIncludeIof,
  }
  if (expense.payment === 'financed') return row
  if (expense.payment === 'upfront') return { ...row, payment: 'upfront', creditLinked: expense.creditLinked }
  return {
    ...row,
    payment: expense.startPeriod === expense.endPeriod ? 'once' : 'recurring',
    creditLinked: expense.creditLinked,
    startPeriod: numberToInput(expense.startPeriod),
    endPeriod: numberToInput(expense.endPeriod),
    frequencyMonths: numberToInput(expense.frequencyMonths),
  }
}

function legacyExpenses(financing?: CandidateFinancingInput): readonly SimulationExpense[] {
  const expenses: SimulationExpense[] = (financing?.periodicCharges ?? [])
    .filter((charge) => charge.amount > 0)
    .map((charge) => ({ ...charge, category: 'other', payment: 'during', creditLinked: false }))
  const financedCosts = financing?.purchase.price === undefined ? 0 : financing.purchase.financedCosts ?? 0
  if (financedCosts > 0) expenses.unshift({
    category: 'other', payment: 'financed', amount: financedCosts,
    description: 'Custos financiados da simulação anterior', mayIncludeIof: true,
  })
  return expenses
}

function localDate(): string {
  const date = new Date()
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, '0')).join('-')
}

export function createSimulationFormDetails(
  financing?: CandidateFinancingInput,
  referenceDate = localDate(),
): SimulationFormDetails {
  const saved = financing?.simulation
  const contract = saved ? undefined : financing?.contract
  const previousIof = contract?.expenses.filter((expense) => expense.category === 'iof') ?? []
  const previousPayment = previousIof[0]?.payment
  const canImportIof = (previousPayment === 'financed' || previousPayment === 'upfront')
    && previousIof.every((expense) => expense.payment === previousPayment)
  const iof: IofInput = saved?.iof ?? (financing === undefined ? { mode: 'estimate', payment: 'financed' }
    : canImportIof ? {
      mode: 'manual', payment: previousPayment,
      amount: roundMoney(previousIof.reduce((total, expense) => total + expense.amount, 0)),
    } : { mode: 'none' })
  const previousExpenses = contract?.expenses.flatMap((expense): SimulationExpense[] => {
    if (expense.category !== 'iof') return [expense]
    return canImportIof ? [] : [{ ...expense, category: 'other', description: 'IOF anterior', mayIncludeIof: true }]
  })
  return {
    referenceDate: saved?.referenceDate ?? referenceDate,
    releaseDate: (saved ? saved.releaseDate : contract?.releaseDate) ?? '',
    firstDueDate: (saved ? saved.firstDueDate : contract?.firstDueDate) ?? '',
    iofMode: iof.mode,
    iofPayment: iof.mode === 'none' ? 'financed' : iof.payment,
    iofAmount: iof.mode === 'manual' ? numberToInput(iof.amount) : '',
    iofExclusionConfirmed: false,
    interestEstimated: saved?.interestEstimated ?? false,
    expenses: (saved?.expenses ?? previousExpenses ?? legacyExpenses(financing)).map(expenseToRow),
    absentCosts: saved?.absentCosts ?? [],
  }
}

function parseExpense(row: SimulationExpenseRow, iofExclusionConfirmed: boolean): SimulationExpense {
  const expense = {
    category: row.category,
    description: row.description.trim() || undefined,
    amount: parsePtBrNumber(row.amount, 'Valor da despesa'),
    mayIncludeIof: iofExclusionConfirmed ? undefined : row.mayIncludeIof,
  }
  if (row.payment === 'financed') return { ...expense, payment: 'financed' }
  if (row.payment === 'upfront') return { ...expense, payment: 'upfront', creditLinked: row.creditLinked }
  const startPeriod = parsePtBrNumber(row.startPeriod, 'Parcela da cobrança')
  return {
    ...expense,
    payment: 'during',
    creditLinked: row.creditLinked,
    startPeriod,
    endPeriod: row.payment === 'once' ? startPeriod : parseOptionalPtBrNumber(row.endPeriod, 'Parcela final da cobrança'),
    frequencyMonths: row.payment === 'once' ? 1 : parsePtBrNumber(row.frequencyMonths, 'Frequência da cobrança'),
  }
}

export function buildSimulationDetails(form: SimulationFormDetails): FinancingSimulationDetails {
  const iof: IofInput = form.iofMode === 'none' ? { mode: 'none' }
    : form.iofMode === 'estimate' ? { mode: 'estimate', payment: form.iofPayment }
      : { mode: 'manual', payment: form.iofPayment, amount: parseOptionalPtBrNumber(form.iofAmount, 'Valor do IOF') }
  if ((iof.mode === 'estimate' || (iof.mode === 'manual' && (iof.amount ?? 0) > 0))
    && !form.iofExclusionConfirmed && form.expenses.some((expense) => expense.mayIncludeIof)) {
    throw new Error('Confira se o IOF já está incluído nos custos anteriores.')
  }
  return {
    referenceDate: form.referenceDate,
    releaseDate: form.releaseDate || undefined,
    firstDueDate: form.firstDueDate || undefined,
    iof,
    interestEstimated: form.interestEstimated,
    expenses: form.expenses.map((expense) => parseExpense(expense, form.iofExclusionConfirmed)),
    absentCosts: form.absentCosts.filter((category) => !form.expenses.some((expense) => expense.category === category)),
  }
}
