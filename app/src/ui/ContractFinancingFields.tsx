import { FileSignature, Plus, Trash2, Wallet } from 'lucide-react'
import { contractExpenseLabels } from '../domain/contractFinancing'
import { AppIcon } from './AppIcon'
import { CurrencyInput } from './CurrencyInput'
import { SectionHeader } from './SectionHeader'
import { newExpenseRow, type ContractExpenseRow, type ContractFormState } from './contractFinancingForm'

interface Props {
  readonly form: ContractFormState
  onChange(form: ContractFormState): void
}

const percentageFields = [
  ['ratePercent', 'Juros remuneratórios (% ao mês)'],
  ['monthlyCetPercent', 'CET informado (% ao mês)'],
  ['annualCetPercent', 'CET informado (% ao ano)'],
] as const

export function ContractFinancingFields({ form, onChange }: Props) {
  const updateExpense = (key: string, patch: Partial<ContractExpenseRow>) => onChange({
    ...form,
    expenses: form.expenses.map((row) => row.key === key ? { ...row, ...patch } : row),
  })
  return (
    <>
      <fieldset className="form-section financing-config-card financing-config-card-wide">
        <legend>Dados da CCB</legend>
        <SectionHeader icon={FileSignature} title="Dados da CCB" />
        <p className="field-help">Use este modo para parcelas mensais fixas. Parcelas variáveis ou com balão exigem um cronograma próprio.</p>
        <div className="form-grid form-grid-four">
          <CurrencyInput label="Crédito líquido da CCB" value={form.netCredit} onChange={(netCredit) => onChange({ ...form, netCredit })} />
          <CurrencyInput label="Principal contratado" value={form.principal} onChange={(principal) => onChange({ ...form, principal })} />
          <CurrencyInput label="Prestação mensal da CCB" value={form.officialPayment} onChange={(officialPayment) => onChange({ ...form, officialPayment })} />
          {percentageFields.map(([field, label]) => (
            <label className="field" key={field}>
              <span>{label}</span>
              <input inputMode="decimal" value={form[field]} onChange={(event) => onChange({ ...form, [field]: event.target.value })} />
            </label>
          ))}
          <label className="field"><span>Data de liberação</span><input type="date" value={form.releaseDate} onChange={(event) => onChange({ ...form, releaseDate: event.target.value })} /></label>
          <label className="field"><span>Primeiro vencimento</span><input type="date" value={form.firstDueDate} onChange={(event) => onChange({ ...form, firstDueDate: event.target.value })} /></label>
        </div>
        <p className="field-help">O CET informado e as datas são opcionais. Informe as duas datas para estimar o CET anual.</p>
      </fieldset>
      <fieldset className="form-section financing-config-card financing-config-card-wide">
        <legend>Despesas da CCB</legend>
        <div className="fieldset-heading">
          <SectionHeader icon={Wallet} title="Despesas da compra e do crédito" />
          <button type="button" className="button button-small button-secondary" onClick={() => onChange({
            ...form, expenses: [...form.expenses, newExpenseRow(crypto.randomUUID())],
          })}><AppIcon icon={Plus} size={16} />Adicionar despesa</button>
        </div>
        <p className="field-help">Cadastre cada valor uma vez, conforme a forma de pagamento. Para o IOF, use o valor em reais da CCB.</p>
        <div className="amortization-plan-list">
          {form.expenses.map((row, index) => (
            <article className="amortization-plan" key={row.key}>
              <div className="form-grid form-grid-four">
                <label className="field"><span>Categoria</span><select value={row.category} onChange={(event) => updateExpense(row.key, { category: event.target.value as ContractExpenseRow['category'] })}>
                  {Object.entries(contractExpenseLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select></label>
                <label className="field"><span>Descrição (opcional)</span><input value={row.description} onChange={(event) => updateExpense(row.key, { description: event.target.value })} /></label>
                <CurrencyInput label="Valor da despesa" value={row.amount} onChange={(amount) => updateExpense(row.key, { amount })} />
                <label className="field"><span>Forma de pagamento</span><select value={row.payment} onChange={(event) => updateExpense(row.key, { payment: event.target.value as ContractExpenseRow['payment'] })}>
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
