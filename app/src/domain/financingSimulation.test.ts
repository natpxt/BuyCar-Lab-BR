import { describe, expect, it } from 'vitest'
import { calculateFinancingSimulation, resolveSimulationCalendar, summarizeSimulationCash, type SimulationInput } from './financingSimulation'

const input: SimulationInput = {
  purchase: { price: 118000, additionalDownPayment: 44000 },
  rate: { value: 0.0155, periodicity: 'monthly' },
  termMonths: 60,
  simulation: {
    referenceDate: '2026-11-18', releaseDate: '2026-11-18', firstDueDate: '2026-12-18',
    iof: { mode: 'estimate', payment: 'financed' }, interestEstimated: false,
    expenses: [
      { category: 'registration', amount: 317.54, payment: 'financed' },
      { category: 'fee', amount: 1199, payment: 'financed' },
    ],
    absentCosts: ['insurance'],
  },
}

describe('simulação unificada antes da contratação', () => {
  it('projeta o Dolphin Mini sem informar a parcela ou o principal da CCB', () => {
    const result = calculateFinancingSimulation(input)
    expect(result.netCredit).toBe(74000)
    expect(result.iofAmount).toBe(2412.80)
    expect(result.financedAmount.amount).toBe(77929.34)
    expect(result.comparison.none.initialPayment.toFixed(2)).toBe('2004.42')
    expect(result.comparison.none.schedule.at(-1)?.closingBalance).toBe(0)
    expect(result.pendingCosts).toEqual([])
    expect(result.estimatedAnnualCet).toBeCloseTo(0.23215, 4)
  })

  it('mantém o IOF à vista fora do principal e permite desligar o imposto', () => {
    const upfront = calculateFinancingSimulation({
      ...input, simulation: { ...input.simulation, iof: { mode: 'manual', amount: 2476.65, payment: 'upfront' } },
    })
    const none = calculateFinancingSimulation({
      ...input, simulation: { ...input.simulation, iof: { mode: 'none' } },
    })
    expect(upfront.financedAmount.amount).toBe(75516.54)
    expect(upfront.comparison.none.initialPayment).toBe(none.comparison.none.initialPayment)
    expect(summarizeSimulationCash(upfront, upfront.comparison.none).expensesPaidSeparately).toBe(2476.65)
    expect(upfront.estimatedAnnualCet).toBeGreaterThan(none.estimatedAnnualCet!)
    expect(none.iofAmount).toBe(0)
  })

  it('usa as datas fornecidas e conserva uma referência determinística com meses curtos', () => {
    expect(resolveSimulationCalendar({ referenceDate: '2028-01-31' })).toEqual({
      releaseDate: '2028-01-31', firstDueDate: '2028-02-29', assumedRelease: true, assumedFirstDue: true,
    })
    expect(resolveSimulationCalendar({ referenceDate: '2028-01-31', firstDueDate: '2028-03-31' }).releaseDate).toBe('2028-02-29')
    expect(() => resolveSimulationCalendar({
      referenceDate: '2028-01-01', firstDueDate: '2028-02-01', releaseDate: '2028-02-02',
    })).toThrow(/vencimento/i)
  })

  it('separa custos desconhecidos de custos inexistentes e preserva aportes e cobranças', () => {
    const result = calculateFinancingSimulation({
      ...input,
      extraPaymentSchedule: { oneTime: [{ period: 6, amount: 5000 }] },
      simulation: {
        ...input.simulation,
        absentCosts: [],
        expenses: [...input.simulation.expenses, {
          category: 'other', payment: 'during', creditLinked: true,
          amount: 20, startPeriod: 1, endPeriod: 3, frequencyMonths: 1,
        }],
      },
    })
    expect(result.pendingCosts).toEqual(['insurance'])
    expect(result.comparison.none.totalPeriodicCharges).toBe(60)
    expect(result.comparison.reduceTerm.effectiveTermMonths).toBeLessThan(60)
    expect(result.comparison.reduceTerm.totalExtraPayments).toBe(5000)
  })

  it('mantém cobranças importadas que abrangem um prazo maior sem cobrá-las após a quitação', () => {
    const result = calculateFinancingSimulation({
      ...input, termMonths: 36,
      simulation: {
        ...input.simulation,
        expenses: [{ category: 'insurance', payment: 'during', creditLinked: true,
          amount: 100, startPeriod: 1, endPeriod: 48, frequencyMonths: 1 }],
      },
    })
    expect(result.comparison.none.totalPeriodicCharges).toBe(3600)
  })

  it('impede IOF duplicado quando houver custos antigos sem discriminação', () => {
    expect(() => calculateFinancingSimulation({
      ...input, simulation: { ...input.simulation, expenses: [
        { category: 'other', payment: 'financed', amount: 4000, mayIncludeIof: true },
      ] },
    })).toThrow(/IOF/)
  })
})
