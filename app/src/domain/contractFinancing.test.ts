import { describe, expect, it } from 'vitest'
import { calculateContractFinancing, contractDueDate, summarizeContractCash, type ContractInput } from './contractFinancing'
import type { PriceScheduleEntry } from './financing'

const contract: ContractInput = {
  netCredit: 74000,
  principal: 77993.19,
  payment: 2004.27,
  reportedMonthlyCet: 0.0173,
  reportedAnnualCet: 0.2321,
  releaseDate: '2026-11-18',
  firstDueDate: '2026-12-18',
  expenses: [
    { category: 'registration', amount: 317.54, payment: 'financed' },
    { category: 'fee', amount: 1199, payment: 'financed' },
    { category: 'iof', amount: 2476.65, payment: 'financed' },
  ],
}

const input = { contract, purchase: { price: 118000, additionalDownPayment: 44000 }, rate: { value: 0.0155, periodicity: 'monthly' } as const, termMonths: 60 }

describe('conferência com a CCB', () => {
  it('reproduz o fluxo do Dolphin Mini e calcula o CET pelo calendário', () => {
    const result = calculateContractFinancing(input)
    const { none } = result.comparison
    expect(none.schedule).toHaveLength(60)
    expect(none.schedule.every((row) => row.contractualPayment.toFixed(2) === '2004.27')).toBe(true)
    expect(none.schedule.at(-1)?.closingBalance).toBe(0)
    expect(result.estimatedAnnualCet).toBeCloseTo(0.23210619, 7)
    expect(result.modeledPayment).toBeCloseTo(2006.06, 2)
    expect(result.financedCosts).toBe(3993.19)
    expect(result.composedPrincipal).toBe(77993.19)
    expect(summarizeContractCash(result, none)).toMatchObject({
      installments: 120256.20, acquisitionTotal: 164256.20,
    })
  })

  it('separa despesas à vista, cobranças únicas e recorrentes e simula aportes', () => {
    const result = calculateContractFinancing({
      ...input,
      purchase: { price: 118000, additionalDownPayment: 40000, tradeInValue: 4000 },
      contract: { ...contract, expenses: [
        ...contract.expenses,
        { category: 'other', amount: 100, payment: 'upfront', creditLinked: true },
        { category: 'accessory', amount: 200, payment: 'upfront', creditLinked: false },
        { category: 'fee', amount: 40, payment: 'during', creditLinked: true, startPeriod: 2, endPeriod: 2, frequencyMonths: 1 },
        { category: 'insurance', amount: 10, payment: 'during', creditLinked: true, startPeriod: 3, endPeriod: 5, frequencyMonths: 2 },
      ] },
      extraPaymentSchedule: { oneTime: [{ amount: 10000, period: 6 }] },
    })
    const { none, reduceTerm } = result.comparison
    expect(summarizeContractCash(result, none)).toMatchObject({ installments: 120256.20, expensesPaidSeparately: 360, cashOutlay: 160616.20, acquisitionTotal: 164616.20 })
    expect(result.estimatedAnnualCet).toBeGreaterThan(0.23210619)
    expect(reduceTerm.effectiveTermMonths).toBeLessThan(60)
    expect(result.comparison.reducePayment.schedule[6].contractualPayment).toBeLessThan(contract.payment)
  })

  it('ajusta o calendário ao fim do mês e distingue datas ausentes e inválidas', () => {
    expect(contractDueDate('2028-01-31', 2)).toBe('2028-02-29')
    expect(contractDueDate('2028-01-31', 3)).toBe('2028-03-31')
    expect(calculateContractFinancing({ ...input, contract: { ...contract, releaseDate: undefined } }).estimatedAnnualCet).toBeNull()
    expect(() => calculateContractFinancing({ ...input, contract: { ...contract, firstDueDate: '2026-02-30' } })).toThrow(/data/i)
    expect(() => calculateContractFinancing({ ...input, contract: { ...contract, payment: 100 } })).toThrow(/prestação/i)
  })

  it.each([[1200, 1208.89], [360, 5459.52], [180, 19498.30]])('fixa a parcela oficial até o último mês em prazo de %s meses', (termMonths, payment) => {
    const result = calculateContractFinancing({ ...input, termMonths, contract: { ...contract, payment } })
    for (const scenario of Object.values(result.comparison)) {
      expect(scenario.schedule).toHaveLength(termMonths)
      expect(scenario.schedule.every((row: PriceScheduleEntry) => row.contractualPayment === payment)).toBe(true)
      expect(scenario.schedule.at(-1)?.closingBalance).toBe(0)
      expect(scenario.totalDisbursed).toBeCloseTo(payment * termMonths, 5)
    }
  })
})
