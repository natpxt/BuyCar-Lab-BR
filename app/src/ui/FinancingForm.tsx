import { useEffect, useState, type FormEvent } from 'react'
import type { CandidateFinancingInput } from '../application/appState'
import type { ExtraPaymentStrategy } from '../domain/financing'
import { previewEstimatedIof } from '../domain/financingSimulation'
import {
  buildFinancingFromForm,
  createFinancingFormState,
  type FinancingFormState,
  type ManualReplacementRow,
  type OneTimePaymentRow,
} from './financingFormModel'
import { CurrencyInput } from './CurrencyInput'
import { FinancingCostsFields } from './FinancingCostsFields'
import { CheckboxOption } from './CheckboxOption'
import { ArrowLeftRight, CalendarClock, CalendarRange, Calculator, FileSignature, HandCoins, Percent, Plus, Repeat, ShoppingBag, SlidersHorizontal, Tag, Trash2, TrendingDown, type LucideIcon } from 'lucide-react'
import { AppIcon } from './AppIcon'
import { SectionHeader } from './SectionHeader'

interface FinancingFormProps {
  readonly candidateId: string
  readonly initialValue?: CandidateFinancingInput
  readonly suggestedPrice: number
  onSave(value: CandidateFinancingInput): void
}

const strategyLabels: Record<ExtraPaymentStrategy, string> = {
  none: 'Sem amortização extraordinária',
  reducePayment: 'Reduzir parcela',
  reduceTerm: 'Reduzir prazo',
}

function rowKey(): string {
  return crypto.randomUUID()
}

interface InputProps {
  readonly icon?: LucideIcon
  readonly label: string
  readonly value: string
  readonly suffix?: string
  readonly placeholder?: string
  readonly required?: boolean
  onChange(value: string): void
}

function Input({ label, value, suffix, placeholder, onChange, icon, required }: InputProps) {
  return (
    <label className="field">
      <span>{icon && <AppIcon icon={icon} />}{label}</span>
      <div className="input-with-suffix">
        <input value={value} placeholder={placeholder} aria-required={required} inputMode="decimal" onChange={(event) => onChange(event.target.value)} />
        {suffix && <small>{suffix}</small>}
      </div>
    </label>
  )
}

export function FinancingForm({
  candidateId,
  initialValue,
  suggestedPrice,
  onSave,
}: FinancingFormProps) {
  const [form, setForm] = useState(() => createFinancingFormState(initialValue, suggestedPrice))
  const [error, setError] = useState<string | null>(null)
  const [choosingAmortization, setChoosingAmortization] = useState(false)
  let estimatedIof: number | null = null
  if (form.simulation.iofMode === 'estimate') {
    try {
      const input = buildFinancingFromForm(form)
      if (input.simulation) estimatedIof = previewEstimatedIof({ ...input, simulation: input.simulation })
    } catch {
      // During editing, a draft can be incomplete. Submission explains invalid fields.
    }
  }

  useEffect(() => {
    setForm(createFinancingFormState(initialValue, suggestedPrice))
    setError(null)
    setChoosingAmortization(false)
  }, [candidateId, initialValue, suggestedPrice])

  const update = <K extends keyof FinancingFormState>(field: K, value: FinancingFormState[K]) => {
    setForm((current) => ({ ...current, [field]: value }))
  }
  const updateRow = <T extends { readonly key: string }>(
    rows: readonly T[],
    key: string,
    patch: Partial<T>,
  ): readonly T[] => rows.map((row) => row.key === key ? { ...row, ...patch } : row)

  const toggleRecurring = (enabled: boolean) => {
    setForm((current) => ({
      ...current,
      recurringEnabled: enabled,
      manualReplacements: enabled ? current.manualReplacements : [],
    }))
  }

  const addRecurringPlan = () => {
    if (form.recurringEnabled) {
      setError('Somente um plano de amortização recorrente é suportado atualmente')
      setChoosingAmortization(false)
      return
    }
    setForm((current) => ({
      ...current,
      recurringEnabled: true,
      recurringFrequencyMonths: current.recurringFrequencyMonths || '1',
    }))
    setError(null)
    setChoosingAmortization(false)
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    try {
      onSave(buildFinancingFromForm(form))
      setError(null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Configuração de financiamento inválida')
    }
  }

  return (
    <form className="financing-config-form" onSubmit={submit}>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {initialValue && !initialValue.simulation && <p className="field-help">Os resultados abaixo são da simulação anterior. Revise os campos e salve para recalcular.</p>}

      <div className="financing-core-grid">
      <fieldset className="form-section financing-purchase financing-config-card">
        <legend>Compra</legend>
        <SectionHeader icon={ShoppingBag} title="Composição da compra" />
        <label className="field"><span>Calcular crédito a partir de</span><select value={form.purchaseInput} onChange={(event) => update('purchaseInput', event.target.value === 'credit' ? 'credit' : 'price')}>
          <option value="price">Preço do veículo</option><option value="credit">Valor antes dos encargos</option>
        </select></label>
        <div className="form-grid form-grid-four">
          {form.purchaseInput === 'price'
            ? <div className="icon-field"><AppIcon icon={Tag} /><CurrencyInput label="Preço do veículo (obrigatório)" aria-required value={form.price} onChange={(value) => update('price', value)} /></div>
            : <CurrencyInput label="Valor a financiar antes dos encargos (obrigatório)" aria-required value={form.manualAmount} onChange={(value) => update('manualAmount', value)} />}
          <div className="icon-field"><AppIcon icon={ArrowLeftRight} /><CurrencyInput label="Valor de troca (opcional)" value={form.tradeInValue} onChange={(value) => update('tradeInValue', value)} /></div>
          <div className="icon-field"><AppIcon icon={HandCoins} /><CurrencyInput label="Entrada em dinheiro (opcional)" value={form.additionalDownPayment} onChange={(value) => update('additionalDownPayment', value)} /></div>
        </div>
        {form.purchaseInput === 'credit' && <p className="field-help">Use o valor depois da entrada e da troca. Se souber esses valores, informe para completar o total da aquisição.</p>}
      </fieldset>

      <fieldset className="form-section financing-contract financing-config-card">
        <legend>Contrato PRICE</legend>
        <SectionHeader icon={FileSignature} title="Condições financeiras" />
        <div className="form-grid">
            <Input icon={Percent} label="Taxa efetiva de juros (obrigatória)" required suffix="%" value={form.ratePercent} onChange={(value) => update('ratePercent', value)} />
            <label className="field"><span><AppIcon icon={CalendarClock} />Periodicidade</span><select value={form.ratePeriodicity} onChange={(event) => update('ratePeriodicity', event.target.value as FinancingFormState['ratePeriodicity'])}><option value="monthly">Mensal</option><option value="annual">Anual</option></select></label>
          <Input icon={CalendarRange} label="Prazo (obrigatório)" required suffix="meses" value={form.termMonths} onChange={(value) => update('termMonths', value)} />
          <label className="field field-wide"><span><AppIcon icon={SlidersHorizontal} />Estratégia selecionada</span><select value={form.strategy} onChange={(event) => update('strategy', event.target.value as ExtraPaymentStrategy)}>{Object.entries(strategyLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        </div>
        <p className="field-help">Use a taxa de juros da proposta, que costuma vir separada do CET. Você também pode testar com uma taxa estimada.</p>
        <CheckboxOption title="Estou usando uma taxa de juros estimada" checked={form.simulation.interestEstimated} onChange={(interestEstimated) => update('simulation', { ...form.simulation, interestEstimated })} />
      </fieldset>
      </div>

      <FinancingCostsFields form={form.simulation} estimatedIof={estimatedIof} onChange={(value) => update('simulation', value)} />

      <fieldset aria-label="Planos de amortização" className="form-section financing-plans financing-config-card financing-config-card-wide">
        <div className="fieldset-heading">
          <SectionHeader icon={TrendingDown} title="Planos de amortização" />
          <span className="configuration-count">{form.oneTimePayments.length + (form.recurringEnabled ? 1 : 0)} plano(s)</span>
          <button type="button" className="button button-small button-secondary" onClick={() => setChoosingAmortization((current) => !current)}><AppIcon icon={Plus} size={16} />Adicionar amortização</button>
        </div>

        {choosingAmortization && (
          <div className="amortization-type-picker" role="group" aria-label="Tipo de amortização">
            <button
              type="button"
              className="button button-secondary"
              onClick={() => {
                update('oneTimePayments', [
                  ...form.oneTimePayments,
                  { key: rowKey(), amount: '', period: '' },
                ])
                setChoosingAmortization(false)
              }}
            >
              Única
            </button>
            <button type="button" className="button button-secondary" onClick={addRecurringPlan}>Recorrente</button>
          </div>
        )}

        {form.oneTimePayments.length === 0 && !form.recurringEnabled && (
          <p className="field-help">Nenhuma amortização extra cadastrada.</p>
        )}

        <div className="amortization-plan-list">
          {form.oneTimePayments.map((row) => (
            <article className="amortization-plan" key={row.key}>
              <div className="plan-heading"><div><span className="tag">Única</span><strong>Amortização em uma parcela</strong></div><button type="button" className="button button-small button-danger" onClick={() => update('oneTimePayments', form.oneTimePayments.filter((item) => item.key !== row.key))}><AppIcon icon={Trash2} size={16} />Excluir</button></div>
              <div className="form-grid">
                <CurrencyInput label="Valor" value={row.amount} onChange={(amount) => update('oneTimePayments', updateRow<OneTimePaymentRow>(form.oneTimePayments, row.key, { amount }))} />
                <Input label="Parcela" value={row.period} onChange={(period) => update('oneTimePayments', updateRow<OneTimePaymentRow>(form.oneTimePayments, row.key, { period }))} />
              </div>
            </article>
          ))}

          {form.recurringEnabled && (
            <article className="amortization-plan amortization-plan-recurring">
              <div className="plan-heading"><div><span className="tag"><AppIcon icon={Repeat} size={16} />Recorrente</span><strong>Amortização em intervalos regulares</strong></div><button type="button" className="button button-small button-danger" onClick={() => toggleRecurring(false)}><AppIcon icon={Trash2} size={16} />Excluir</button></div>
              <div className="form-grid form-grid-four">
                <CurrencyInput label="Valor" value={form.recurringAmount} onChange={(value) => update('recurringAmount', value)} />
                <Input label="Primeira parcela" value={form.recurringStartPeriod} onChange={(value) => update('recurringStartPeriod', value)} />
                <Input label="Última parcela (opcional)" value={form.recurringEndPeriod} onChange={(value) => update('recurringEndPeriod', value)} />
                <Input label="Frequência" suffix="meses" value={form.recurringFrequencyMonths} onChange={(value) => update('recurringFrequencyMonths', value)} />
              </div>

              <div className="plan-exceptions">
                <div className="fieldset-heading"><div><strong>Exceções do plano recorrente</strong><p className="field-help">Cada exceção substitui o valor somente naquela ocorrência.</p></div><button type="button" className="button button-small button-secondary" onClick={() => update('manualReplacements', [...form.manualReplacements, { key: rowKey(), amount: '', period: '' }])}><AppIcon icon={Plus} size={16} />Adicionar exceção</button></div>
                <div className="repeat-list">
                  {form.manualReplacements.map((row) => (
                    <div className="repeat-row" key={row.key}>
                      <Input label="Parcela da ocorrência" value={row.period} onChange={(period) => update('manualReplacements', updateRow<ManualReplacementRow>(form.manualReplacements, row.key, { period }))} />
                      <CurrencyInput label="Novo valor" value={row.amount} onChange={(amount) => update('manualReplacements', updateRow<ManualReplacementRow>(form.manualReplacements, row.key, { amount }))} />
                      <button type="button" className="button button-small button-danger" onClick={() => update('manualReplacements', form.manualReplacements.filter((item) => item.key !== row.key))}><AppIcon icon={Trash2} size={16} />Remover</button>
                    </div>
                  ))}
                </div>
              </div>
            </article>
          )}
        </div>
      </fieldset>

      <div className="form-actions financing-form-actions"><span>Salve para atualizar o resumo e as análises com estes valores.</span><button className="button button-primary" type="submit"><AppIcon icon={Calculator} size={16} />Salvar e calcular financiamento</button></div>
    </form>
  )
}

export { strategyLabels }
