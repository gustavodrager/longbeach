import { useState, type FormEvent } from 'react'
import { FormattedInput } from '../../components/FormattedInput'
import { dateTime, money, parseAmount, postBar, type Tab, useBarCommand, useIntent } from './api'

/** A value without a product, such as a fee. The same operation id is repeated until the server confirms it. */
export function TabChargeForm({ tabId, command, intent, disabled, blocked, onClose }: {
  tabId: string; command: ReturnType<typeof useBarCommand>; intent: ReturnType<typeof useIntent>; disabled: boolean; blocked: boolean; onClose: () => void
}) {
  const [value, setValue] = useState(''); const [description, setDescription] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (blocked) return
    const amount = parseAmount(value)
    if (!Number.isFinite(amount) || amount <= 0) { command.setError('Informe um valor maior que zero.'); return }
    const result = await command.run(() => postBar<Tab>(`/tabs/${tabId}/charges`, { operationId: intent('charge'), amount, description: description.trim() || null }))
    if (result.ok) { intent('charge', true); onClose(); command.setMessage('Valor adicionado à comanda.') }
  }
  return <form className="ux-panel lb-tab-charge" onSubmit={event => void submit(event)}>
    <h2>Adicionar valor</h2>
    <label className="ux-field">Valor (R$)<FormattedInput format="money" required value={value} disabled={disabled} onValueChange={next => { setValue(next); intent('charge', true) }} /></label>
    <label className="ux-field">Descrição (opcional)<input maxLength={500} value={description} disabled={disabled} onChange={event => { setDescription(event.target.value); intent('charge', true) }} /></label>
    <div className="ux-actions"><button className="ux-button primary" disabled={disabled || blocked}>Adicionar à comanda</button><button type="button" className="ux-button secondary" onClick={onClose}>Cancelar</button></div>
  </form>
}

export const tabCharges = (tab: Tab) => tab.history?.filter(row => row.kind === 'ChargeAdded') ?? []

export function TabChargeRows({ tab }: { tab: Tab }) {
  return <>{tabCharges(tab).map(row => <article className="ux-list-row" key={row.id}><div><strong>{row.reason || 'Valor adicional'}</strong><small>{dateTime(row.createdAtUtc)}</small></div><strong>{money(row.amount)}</strong></article>)}</>
}
