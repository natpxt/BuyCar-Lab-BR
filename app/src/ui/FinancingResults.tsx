import type {
  CandidateFinancingInput,
  CandidateFinancingResult,
} from '../application/appState'
import { calculateAmortizationImpact } from '../application/financingLab'
import { summarizeContractCash } from '../domain/contractFinancing'
import type { ComparedPriceScenario } from '../domain/financing'
import {
  formatCurrency,
  formatDecimalPercentage,
  formatNumber,
} from './format'
import { strategyLabels } from './FinancingForm'
import { FinancingLab } from './FinancingLab'
import { findUniqueLowestMetricId } from '../application/resultHighlights'
import { OutcomeBadge } from './OutcomeBadge'
import { CircleMinus, Timer, TrendingDown } from 'lucide-react'
import { AppIcon } from './AppIcon'

function ContractSummary({ result }: { readonly result: CandidateFinancingResult }) {
  if (!result.contract) return null
  const details = result.contract
  const { contract } = details
  const scenario = result.selectedScenario
  const cash = summarizeContractCash(details, scenario)
  const hasExtras = scenario.totalExtraPayments > 0
  const comparisons = [
    { label: 'Crédito líquido', reported: contract.netCredit, calculated: details.composedNetCredit },
    { label: 'Principal contratado', reported: contract.principal, calculated: details.composedPrincipal },
    { label: 'Prestação mensal', reported: contract.payment, calculated: details.modeledPayment },
  ]
  const reportedCet = [
    contract.reportedMonthlyCet === undefined ? null : `${formatDecimalPercentage(contract.reportedMonthlyCet)} a.m.`,
    contract.reportedAnnualCet === undefined ? null : `${formatDecimalPercentage(contract.reportedAnnualCet)} a.a.`,
  ].filter(Boolean).join(' · ')
  const annualCetDiffers = details.estimatedAnnualCet !== null && contract.reportedAnnualCet !== undefined
    && formatDecimalPercentage(details.estimatedAnnualCet) !== formatDecimalPercentage(contract.reportedAnnualCet)

  return (
    <div className="contract-summary">
      <h4>Conferência da CCB</h4>
      <p className="field-help">A prestação informada é a referência sem aportes. A prestação calculada usa os juros remuneratórios informados.</p>
      <table className="contract-check-table">
        <thead><tr><th scope="col">Item</th><th scope="col">CCB</th><th scope="col">Calculado</th></tr></thead>
        <tbody>{comparisons.map(({ label, reported, calculated }) => {
          const differs = calculated !== null && formatCurrency(reported) !== formatCurrency(calculated)
          return (
            <tr key={label}>
              <th scope="row">{label}{differs && <small>Diferença de {formatCurrency(Math.abs(reported - calculated))}</small>}</th>
              <td>{formatCurrency(reported)}</td>
              <td>{calculated === null ? '—' : formatCurrency(calculated)}</td>
            </tr>
          )
        })}</tbody>
      </table>
      <dl className="financing-live-details">
        <div><dt>Custos financiados detalhados</dt><dd>{formatCurrency(details.financedCosts)}</dd></div>
        <div><dt>CET informado pelo banco</dt><dd>{reportedCet || '—'}</dd></div>
        <div><dt>CET estimado anual</dt><dd>{details.estimatedAnnualCet === null ? 'Indisponível' : formatDecimalPercentage(details.estimatedAnnualCet)}</dd></div>
      </dl>
      {annualCetDiffers && <p className="field-help">O CET anual estimado difere do informado. Confira as datas e as despesas vinculadas ao crédito.</p>}
      <p className="field-help">O CET estimado usa o fluxo original do crédito, sem aportes.</p>

      <h4>{hasExtras ? 'Fluxo da aquisição com aportes (estimado)' : 'Fluxo da aquisição'}</h4>
      <dl className="financing-live-details">
        <div><dt>Total das prestações</dt><dd>{formatCurrency(cash.installments)}</dd></div>
        <div><dt>Despesas pagas à parte</dt><dd>{formatCurrency(cash.expensesPaidSeparately)}</dd></div>
        <div><dt>Entrada em dinheiro</dt><dd>{formatCurrency(details.downPayment)}</dd></div>
        <div><dt>Valor de troca</dt><dd>{formatCurrency(details.tradeInValue)}</dd></div>
        <div><dt>Desembolso em dinheiro</dt><dd>{formatCurrency(cash.cashOutlay)}</dd></div>
        <div><dt>Total da aquisição, incluindo a troca</dt><dd>{formatCurrency(cash.acquisitionTotal)}</dd></div>
      </dl>
    </div>
  )
}

export function FinancingLiveSummary({
  result,
  financing,
}: {
  readonly result: CandidateFinancingResult
  readonly financing?: CandidateFinancingInput
}) {
  const scenario = result.selectedScenario
  const rateLabel = financing
    ? `${formatDecimalPercentage(financing.rate.value)} ${financing.rate.periodicity === 'monthly' ? 'ao mês' : 'ao ano'}`
    : '—'
  return (
    <section className="financing-live-summary">
      <div className="financing-live-identity">
        <span className="eyebrow">Veículo financiado</span>
        <h3>{result.candidate.vehicle.name}</h3>
        <span><AppIcon icon={{ none: CircleMinus, reducePayment: TrendingDown, reduceTerm: Timer }[scenario.strategy]} size={16} />{strategyLabels[scenario.strategy]}</span>
      </div>
      <div className="financing-live-amount">
        <span>Valor financiado</span>
        <strong>{formatCurrency(result.financedAmount.amount)}</strong>
        <small>{result.contract ? 'Principal informado na CCB' : result.financedAmount.source === 'calculated'
          ? 'Calculado a partir da compra'
          : 'Principal informado manualmente'}</small>
      </div>
      <div className="financing-live-key-metrics">
        <div><span>Prestação inicial</span><strong>{formatCurrency(scenario.initialPayment)}</strong></div>
        <div><span>Prazo efetivo</span><strong>{formatNumber(scenario.effectiveTermMonths)} meses</strong></div>
      </div>
      <dl className="financing-live-details">
        <div><dt>{result.contract ? 'Juros remuneratórios informados' : 'Taxa efetiva de juros'}</dt><dd>{rateLabel}</dd></div>
        <div><dt>Aportes aplicados</dt><dd>{formatCurrency(scenario.totalExtraPayments)}</dd></div>
        <div><dt>{result.contract ? 'Juros totais estimados' : 'Juros totais'}</dt><dd>{formatCurrency(scenario.totalInterest)}</dd></div>
        <div><dt>{result.contract ? 'Pagamentos durante o contrato' : 'Total desembolsado'}</dt><dd>{formatCurrency(scenario.totalDisbursed)}</dd></div>
      </dl>
      <ContractSummary result={result} />
    </section>
  )
}
function StrategyCard({
  scenario,
  baseline,
  selected,
  winner,
}: {
  readonly scenario: ComparedPriceScenario
  readonly baseline: ComparedPriceScenario
  readonly selected: boolean
  readonly winner: boolean
}) {
  const impact = calculateAmortizationImpact(baseline, scenario)
  const isBaseline = scenario.strategy === 'none'
  return (
    <article className={`strategy-decision-card ${isBaseline ? 'strategy-card-baseline' : ''} ${selected ? 'strategy-card-selected' : ''} ${winner ? 'outcome-card-winner' : ''}`}>
      {winner && <OutcomeBadge>Menor total de juros</OutcomeBadge>}
      <header className="strategy-decision-heading">
        <div>
          <span className="tag">{isBaseline ? 'Sem aportes' : selected ? 'Estratégia salva' : 'Com amortização'}</span>
          <h3><AppIcon icon={{ none: CircleMinus, reducePayment: TrendingDown, reduceTerm: Timer }[scenario.strategy]} size={20} />{strategyLabels[scenario.strategy]}</h3>
        </div>
        {selected && <span className="strategy-selected-marker">Selecionada</span>}
      </header>
      <div className="strategy-decision-primary">
        <div><span>Juros totais</span><strong>{formatCurrency(scenario.totalInterest)}</strong></div>
        <div><span>Economia</span><strong className="metric-positive">{formatCurrency(impact.interestSavings)}</strong></div>
      </div>
      <div className="strategy-decision-total">
        <span>Total desembolsado</span>
        <strong>{formatCurrency(scenario.totalDisbursed)}</strong>
        <small>{formatCurrency(impact.totalDisbursedSavings)} de diferença para a referência</small>
      </div>
      <dl className="strategy-decision-details">
        <div><dt>Prestação inicial</dt><dd>{formatCurrency(scenario.initialPayment)}</dd></div>
        <div><dt>Economia percentual</dt><dd>{formatDecimalPercentage(impact.interestSavingsPercentage)}</dd></div>
        <div><dt>Aportes aplicados</dt><dd>{formatCurrency(scenario.totalExtraPayments)}</dd></div>
        <div><dt>Prazo efetivo</dt><dd>{formatNumber(scenario.effectiveTermMonths)} meses</dd></div>
        <div><dt>Meses antecipados</dt><dd>{formatNumber(scenario.monthsSaved)}</dd></div>
        <div><dt>Quitação</dt><dd>Período {scenario.payoffPeriod}</dd></div>
      </dl>
    </article>
  )
}

export function FinancingResults({ result }: {
  readonly result: CandidateFinancingResult
}) {
  const baseline = result.comparison.none
  const lowestInterestId = findUniqueLowestMetricId(Object.values(result.comparison)
    .map((scenario) => ({ id: scenario.strategy, value: scenario.totalInterest })))
  return (
    <div className="screen-stack results-stack financing-results-dashboard">
      <section className="financing-strategy-zone">
        <div className="dashboard-section-heading">
          <div>
            <span className="eyebrow">Estratégias do contrato</span>
            <h2>Comparação das estratégias</h2>
            <p>Mesmas entradas e o mesmo valor financiado para três formas de conduzir o contrato.</p>
          </div>
          <div className="financing-strategy-context">
            <span>Valor financiado</span>
            <strong>{formatCurrency(result.financedAmount.amount)}</strong>
          </div>
        </div>
        {lowestInterestId === null && <p className="strategy-tie-note">Empate em juros totais entre as estratégias de menor valor. Nenhum vencedor único.</p>}
        {result.contract && <p className="field-help">Juros, saldos e quitação antecipada são estimativas. A comparação parte da prestação informada na CCB.</p>}
        <div className="strategy-decision-grid">
          <StrategyCard scenario={result.comparison.none} baseline={baseline} selected={result.selectedScenario.strategy === 'none'} winner={lowestInterestId === 'none'} />
          <StrategyCard scenario={result.comparison.reducePayment} baseline={baseline} selected={result.selectedScenario.strategy === 'reducePayment'} winner={lowestInterestId === 'reducePayment'} />
          <StrategyCard scenario={result.comparison.reduceTerm} baseline={baseline} selected={result.selectedScenario.strategy === 'reduceTerm'} winner={lowestInterestId === 'reduceTerm'} />
        </div>
        <p className="field-help">Aportes amortizam o principal e já estão contidos no total desembolsado.</p>
      </section>

      <FinancingLab result={result} />
    </div>
  )
}
