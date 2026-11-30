import type { CandidateFinancingInput } from '../application/appState'
import type { ContractExpense, ContractExpenseCategory, ContractInput } from '../domain/contractFinancing'
import { calculateMonthlyEffectiveRate } from '../domain/financing'
import { decimalToPercentageInput, numberToInput, parsePtBrNumber, parseOptionalPtBrNumber } from './format'

export interface ContractExpenseRow {
  readonly key: string
  readonly category: ContractExpenseCategory
  readonly description: string
  readonly amount: string
  readonly payment: 'financed' | 'upfront' | 'once' | 'recurring'
  readonly creditLinked: boolean
  readonly startPeriod: string
  readonly endPeriod: string
  readonly frequencyMonths: string
}

export interface ContractFormState {
  readonly ratePercent: string
  readonly monthlyCetPercent: string
  readonly annualCetPercent: string
  readonly netCredit: string
  readonly principal: string
  readonly officialPayment: string
  readonly releaseDate: string
  readonly firstDueDate: string
  readonly expenses: readonly ContractExpenseRow[]
}

export function newExpenseRow(key: string): ContractExpenseRow {
  return {
    key, category: 'iof', description: '', amount: '', payment: 'financed',
    creditLinked: false, startPeriod: '', endPeriod: '', frequencyMonths: '1',
  }
}

function expenseToRow(expense: ContractExpense, index: number): ContractExpenseRow {
  const row: ContractExpenseRow = {
    ...newExpenseRow(`expense-${index}`),
    category: expense.category,
    description: expense.description ?? '',
    amount: numberToInput(expense.amount),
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

function legacyExpenses(financing?: CandidateFinancingInput): readonly ContractExpense[] {
  const expenses: ContractExpense[] = (financing?.periodicCharges ?? [])
    .filter((charge) => charge.amount > 0)
    .map((charge) => ({ ...charge, category: 'other', payment: 'during', creditLinked: false }))
  const financedCosts = financing?.purchase.financedCosts ?? 0
  if (financedCosts > 0) expenses.unshift({
    category: 'other', payment: 'financed', amount: financedCosts, description: 'Custos financiados da simulação',
  })
  return expenses
}

export function createContractFormState(financing?: CandidateFinancingInput): ContractFormState {
  const contract = financing?.contract
  return {
    ratePercent: contract && financing ? decimalToPercentageInput(calculateMonthlyEffectiveRate(financing.rate)) : '',
    monthlyCetPercent: contract?.reportedMonthlyCet === undefined ? '' : decimalToPercentageInput(contract.reportedMonthlyCet),
    annualCetPercent: contract?.reportedAnnualCet === undefined ? '' : decimalToPercentageInput(contract.reportedAnnualCet),
    netCredit: numberToInput(contract?.netCredit),
    principal: numberToInput(contract?.principal),
    officialPayment: numberToInput(contract?.payment),
    releaseDate: contract?.releaseDate ?? '',
    firstDueDate: contract?.firstDueDate ?? '',
    expenses: (contract?.expenses ?? legacyExpenses(financing)).map(expenseToRow),
  }
}

function parseExpense(row: ContractExpenseRow): ContractExpense {
  const expense = {
    category: row.category,
    description: row.description.trim() || undefined,
    amount: parsePtBrNumber(row.amount, 'Valor da despesa'),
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

function parseOptionalPercentage(value: string, label: string): number | undefined {
  const percent = parseOptionalPtBrNumber(value, label)
  return percent === undefined ? undefined : percent / 100
}

export function buildContractFromForm(form: ContractFormState): ContractInput {
  return {
    netCredit: parsePtBrNumber(form.netCredit, 'Crédito líquido da CCB'),
    principal: parsePtBrNumber(form.principal, 'Principal contratado'),
    payment: parsePtBrNumber(form.officialPayment, 'Prestação mensal da CCB'),
    reportedMonthlyCet: parseOptionalPercentage(form.monthlyCetPercent, 'CET mensal'),
    reportedAnnualCet: parseOptionalPercentage(form.annualCetPercent, 'CET anual'),
    releaseDate: form.releaseDate || undefined,
    firstDueDate: form.firstDueDate || undefined,
    expenses: form.expenses.map(parseExpense),
  }
}
