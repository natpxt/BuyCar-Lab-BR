import type { CandidateFinancingInput } from '../application/appState'
import { roundMoney, type ContractInput } from '../domain/contractFinancing'
import { buildSimulationDetails, createSimulationFormDetails, type SimulationFormDetails } from './simulationFormDetails'
import type {
  EffectiveRatePeriodicity,
  ExtraPaymentStrategy,
} from '../domain/financing'
import {
  decimalToPercentageInput,
  numberToInput,
  parseOptionalPtBrNumber,
  parsePtBrNumber,
  percentageInputToDecimal,
} from './format'

export interface OneTimePaymentRow {
  readonly key: string
  readonly amount: string
  readonly period: string
}

export interface ManualReplacementRow {
  readonly key: string
  readonly amount: string
  readonly period: string
}

export interface FinancingFormState {
  readonly purchaseInput: 'price' | 'credit'
  readonly simulation: SimulationFormDetails
  readonly previousContract?: ContractInput
  readonly price: string
  readonly tradeInValue: string
  readonly additionalDownPayment: string
  readonly manualAmount: string
  readonly ratePercent: string
  readonly ratePeriodicity: EffectiveRatePeriodicity
  readonly termMonths: string
  readonly strategy: ExtraPaymentStrategy
  readonly oneTimePayments: readonly OneTimePaymentRow[]
  readonly recurringEnabled: boolean
  readonly recurringAmount: string
  readonly recurringStartPeriod: string
  readonly recurringEndPeriod: string
  readonly recurringFrequencyMonths: string
  readonly manualReplacements: readonly ManualReplacementRow[]
}

export function createFinancingFormState(
  financing?: CandidateFinancingInput,
  suggestedPrice?: number,
  referenceDate?: string,
): FinancingFormState {
  const recurring = financing?.extraPaymentSchedule?.recurring
  const purchase = financing?.purchase
  const previousContract = financing?.simulation ? undefined : financing?.contract
  const useRecordedCredit = previousContract && purchase?.price !== undefined
    && roundMoney(purchase.price - (purchase.additionalDownPayment ?? 0) - (purchase.tradeInValue ?? 0))
      !== roundMoney(previousContract.netCredit)
  return {
    purchaseInput: financing && (purchase?.price === undefined || useRecordedCredit) ? 'credit' : 'price',
    simulation: createSimulationFormDetails(financing, referenceDate),
    previousContract: financing?.contract,
    price: numberToInput(
      financing === undefined ? suggestedPrice : financing.purchase.price,
    ),
    tradeInValue: numberToInput(financing?.purchase.tradeInValue),
    additionalDownPayment: numberToInput(
      financing?.purchase.additionalDownPayment,
    ),
    manualAmount: numberToInput(previousContract?.netCredit ?? purchase?.manualAmount),
    ratePercent: financing
      ? decimalToPercentageInput(financing.rate.value)
      : '',
    ratePeriodicity: financing?.rate.periodicity ?? 'monthly',
    termMonths: numberToInput(financing?.termMonths),
    strategy: financing?.strategy ?? 'none',
    oneTimePayments: financing?.extraPaymentSchedule?.oneTime?.map(
      (payment, index) => ({
        key: `one-${index}`,
        amount: numberToInput(payment.amount),
        period: numberToInput(payment.period),
      }),
    ) ?? [],
    recurringEnabled: recurring !== undefined,
    recurringAmount: numberToInput(recurring?.amount),
    recurringStartPeriod: numberToInput(recurring?.startPeriod),
    recurringEndPeriod: numberToInput(recurring?.endPeriod),
    recurringFrequencyMonths: numberToInput(recurring?.frequencyMonths),
    manualReplacements:
      financing?.extraPaymentSchedule?.manualReplacements?.map(
        (replacement, index) => ({
          key: `manual-${index}`,
          amount: numberToInput(replacement.amount),
          period: numberToInput(replacement.period),
        }),
      ) ?? [],
  }
}

export function buildFinancingFromForm(
  form: FinancingFormState,
): CandidateFinancingInput {
  const purchase = form.purchaseInput === 'credit'
    ? {
        manualAmount: parsePtBrNumber(
          form.manualAmount,
          'Valor a financiar antes dos encargos',
        ),
        ...(form.additionalDownPayment.trim() && {
          additionalDownPayment: parsePtBrNumber(form.additionalDownPayment, 'Entrada em dinheiro'),
        }),
        ...(form.tradeInValue.trim() && { tradeInValue: parsePtBrNumber(form.tradeInValue, 'Valor de troca') }),
      }
    : {
        price: parsePtBrNumber(form.price, 'Preço do veículo'),
        tradeInValue: parseOptionalPtBrNumber(
          form.tradeInValue,
          'Valor de troca',
        ),
        additionalDownPayment: parseOptionalPtBrNumber(
          form.additionalDownPayment,
          'Entrada adicional',
        ),
      }
  const oneTime = form.oneTimePayments.map((payment) => ({
    amount: parsePtBrNumber(payment.amount, 'Valor do aporte único'),
    period: parsePtBrNumber(payment.period, 'Período do aporte único'),
  }))
  const manualReplacements = form.manualReplacements.map((replacement) => ({
    amount: parsePtBrNumber(replacement.amount, 'Valor da substituição'),
    period: parsePtBrNumber(replacement.period, 'Período da substituição'),
  }))
  const recurring = form.recurringEnabled
    ? {
        amount: parsePtBrNumber(form.recurringAmount, 'Aporte recorrente'),
        startPeriod: parsePtBrNumber(
          form.recurringStartPeriod,
          'Período inicial do aporte',
        ),
        endPeriod: parseOptionalPtBrNumber(
          form.recurringEndPeriod,
          'Período final do aporte',
        ),
        frequencyMonths: parsePtBrNumber(
          form.recurringFrequencyMonths,
          'Frequência do aporte',
        ),
      }
    : undefined

  if (manualReplacements.length > 0 && recurring === undefined) {
    throw new Error(
      'Substituições manuais exigem um aporte recorrente ativo',
    )
  }

  const replacementPeriods = new Set<number>()
  manualReplacements.forEach((replacement) => {
    if (replacementPeriods.has(replacement.period)) {
      throw new Error(
        `Existe mais de uma substituição no período ${replacement.period}`,
      )
    }
    replacementPeriods.add(replacement.period)

    if (recurring !== undefined) {
      const isBeforeStart = replacement.period < recurring.startPeriod
      const isAfterEnd = recurring.endPeriod !== undefined
        && replacement.period > recurring.endPeriod
      const isOutsideFrequency = recurring.frequencyMonths > 0
        && Number.isInteger(recurring.frequencyMonths)
        && (replacement.period - recurring.startPeriod)
          % recurring.frequencyMonths !== 0

      if (isBeforeStart || isAfterEnd || isOutsideFrequency) {
        throw new Error(
          `A substituição do período ${replacement.period} não corresponde a uma ocorrência do aporte recorrente`,
        )
      }
    }
  })

  return {
    purchase,
    rate: {
      value: percentageInputToDecimal(form.ratePercent, 'Taxa efetiva de juros'),
      periodicity: form.ratePeriodicity,
    },
    termMonths: parsePtBrNumber(form.termMonths, 'Prazo'),
    strategy: form.strategy,
    extraPaymentSchedule: oneTime.length > 0
      || manualReplacements.length > 0
      || recurring !== undefined
      ? { oneTime, recurring, manualReplacements }
      : undefined,
    simulation: buildSimulationDetails(form.simulation),
    ...(form.previousContract && { contract: form.previousContract }),
  }
}
