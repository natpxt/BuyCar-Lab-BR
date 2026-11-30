import { CalendarRange, Plus, Receipt, Trash2, Wallet } from 'lucide-react'
import { contractExpenseLabels } from '../domain/contractFinancing'
import { trackedCostCategories } from '../domain/financingSimulation'
import { AppIcon } from './AppIcon'
import { CheckboxOption } from './CheckboxOption'
import { CurrencyInput } from './CurrencyInput'
import { formatCurrency } from './format'
import { SectionHeader } from './SectionHeader'
import { newExpenseRow, type SimulationExpenseRow, type SimulationFormDetails } from './simulationFormDetails'

interface Props {
  readonly form: SimulationFormDetails
  readonly estimatedIof: number | null
  onChange(form: SimulationFormDetails): void
}

const expenseCategories = Object.entries(contractExpenseLabels).filter(([value]) => value !== 'iof')

export function FinancingCostsFields({ form, estimatedIof, onChange }: Props) {
  const updateExpense = (key: string, patch: Partial<SimulationExpenseRow>) => onChange({
    ...form,
    expenses: form.expenses.map((row) => row.key === key ? { ...row, ...patch } : row),
  })
  return (
    <>
      <fieldset className="form-section financing-config-card financing-config-card-wide">
        <legend>Datas do financiamento</legend>
        <SectionHeader icon={CalendarRange} title="Datas do financiamento" description="Opcionais. Quando faltarem, a projeção usa um mês entre a liberação e a primeira parcela." />
        <div className="form-grid">
          <label className="field"><span>Data de liberação</span><input type="date" value={form.releaseDate} onChange={(event) => onChange({ ...form, releaseDate: event.target.value })} /></label>
          <label className="field"><span>Primeiro vencimento</span><input type="date" value={form.firstDueDate} onChange={(event) => onChange({ ...form, firstDueDate: event.target.value })} /></label>
        </div>
      </fieldset>

      <fieldset className="form-section financing-config-card financing-config-card-wide">
        <legend>IOF</legend>
        <SectionHeader icon={Receipt} title="IOF" description="Use a estimativa para pessoa física ou informe o valor da proposta." />
        <CheckboxOption title="Usar estimativa de IOF" checked={form.iofMode === 'estimate'} onChange={(checked) => onChange({
          ...form, iofMode: checked ? 'estimate' : 'manual',
        })} />
        <div className="form-grid financing-iof-fields">
          {form.iofMode !== 'estimate' && <label className="field"><span>Como incluir o IOF</span>
            <select value={form.iofMode} onChange={(event) => onChange({ ...form, iofMode: event.target.value === 'none' ? 'none' : 'manual' })}>
              <option value="manual">Informar valor manual</option><option value="none">Não aplicar IOF</option>
            </select>
          </label>}
          {form.iofMode === 'manual' && <CurrencyInput label="Valor do IOF (opcional)" value={form.iofAmount} onChange={(iofAmount) => onChange({ ...form, iofAmount })} />}
          {form.iofMode !== 'none' && <label className="field"><span>Pagamento do IOF</span><select value={form.iofPayment} onChange={(event) => onChange({ ...form, iofPayment: event.target.value === 'upfront' ? 'upfront' : 'financed' })}>
            <option value="financed">Financiado</option><option value="upfront">À vista</option>
          </select></label>}
        </div>
        {form.iofMode === 'estimate' && <p className="field-help" aria-live="polite">{estimatedIof === null
          ? 'Preencha os dados obrigatórios para ver a estimativa.'
          : <>IOF estimado <strong>{formatCurrency(estimatedIof)}</strong></>}</p>}
        {form.iofMode !== 'none' && form.expenses.some((expense) => expense.mayIncludeIof) && (
          <CheckboxOption title="Conferi que o IOF está separado dos custos anteriores"
            description="Se ele já estiver incluído, retire o valor desses itens antes de acrescentar o IOF."
            checked={form.iofExclusionConfirmed} onChange={(iofExclusionConfirmed) => onChange({ ...form, iofExclusionConfirmed })} />
        )}
      </fieldset>

      <fieldset className="form-section financing-config-card financing-config-card-wide">
        <legend>Despesas opcionais</legend>
        <div className="fieldset-heading">
          <SectionHeader icon={Wallet} title="Despesas da compra e do crédito" />
          <button type="button" className="button button-small button-secondary" onClick={() => onChange({
            ...form, expenses: [...form.expenses, newExpenseRow(crypto.randomUUID())],
          })}><AppIcon icon={Plus} size={16} />Adicionar despesa</button>
        </div>
        <p className="field-help">Adicione os valores que você conhece ou marque os custos que não se aplicam. Os restantes ficam a confirmar.</p>
        {form.expenses.some((expense) => expense.payment === 'once' || expense.payment === 'recurring') && (
          <p className="field-help">A projeção contabiliza as cobranças programadas até a quitação.</p>
        )}
        <div className="form-grid expense-status-grid">
          {trackedCostCategories.map((category) => {
            const hasExpense = form.expenses.some((row) => row.category === category && row.amount.trim() !== '')
            const absent = form.absentCosts.includes(category)
            return hasExpense ? <p className="field-help expense-status" key={category}>{contractExpenseLabels[category]} · informado</p>
              : <CheckboxOption key={category} title={`Sem ${contractExpenseLabels[category].toLowerCase()}`}
                description={absent ? undefined : 'A confirmar'}
                checked={absent} onChange={(checked) => onChange({
                  ...form, absentCosts: checked ? [...form.absentCosts, category] : form.absentCosts.filter((item) => item !== category),
                })} />
          })}
        </div>
        <div className="amortization-plan-list">
          {form.expenses.map((row, index) => (
            <article className="amortization-plan" key={row.key}>
              <div className="form-grid form-grid-four">
                <label className="field"><span>Categoria</span><select value={row.category} onChange={(event) => updateExpense(row.key, { category: event.target.value as SimulationExpenseRow['category'] })}>
                  {expenseCategories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select></label>
                <label className="field"><span>Descrição (opcional)</span><input value={row.description} onChange={(event) => updateExpense(row.key, { description: event.target.value })} /></label>
                <CurrencyInput label="Valor da despesa" value={row.amount} onChange={(amount) => updateExpense(row.key, { amount })} />
                <label className="field"><span>Forma de pagamento</span><select value={row.payment} onChange={(event) => updateExpense(row.key, { payment: event.target.value as SimulationExpenseRow['payment'] })}>
                  <option value="financed">Financiada</option><option value="upfront">À vista</option>
                  <option value="once">Cobrança única</option><option value="recurring">Cobrança recorrente</option>
                </select></label>
                {(row.payment === 'once' || row.payment === 'recurring') && (
                  <label className="field"><span>{row.payment === 'once' ? 'Parcela da cobrança' : 'Parcela inicial'}</span>
                    <input inputMode="numeric" value={row.startPeriod} onChange={(event) => updateExpense(row.key, { startPeriod: event.target.value })} />
                  </label>
                )}
                {row.payment === 'recurring' && <>
                  <label className="field"><span>Parcela final (opcional)</span><input inputMode="numeric" value={row.endPeriod} onChange={(event) => updateExpense(row.key, { endPeriod: event.target.value })} /></label>
                  <label className="field"><span>Frequência (meses)</span><input inputMode="numeric" value={row.frequencyMonths} onChange={(event) => updateExpense(row.key, { frequencyMonths: event.target.value })} /></label>
                </>}
              </div>
              <div className="plan-heading">
                {row.payment !== 'financed' && <label className="contract-credit-checkbox">
                  <input type="checkbox" checked={row.creditLinked} onChange={(event) => updateExpense(row.key, { creditLinked: event.target.checked })} />
                  Despesa vinculada ao crédito (entra no CET estimado)
                </label>}
                <button type="button" className="button button-small button-danger" aria-label={`Remover despesa ${index + 1}`} onClick={() => onChange({
                  ...form, expenses: form.expenses.filter((expense) => expense.key !== row.key),
                })}><AppIcon icon={Trash2} size={16} />Remover</button>
              </div>
            </article>
          ))}
        </div>
      </fieldset>
    </>
  )
}
