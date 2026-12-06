import { useState } from 'react'
import { ModalPanel } from '../../components/managementUi'
import { dateTime, type Tab } from './api'
import { tabTitle } from './tabTitle'
import './tab-item-history.css'

const removedLabels: Record<string, string> = { Reversed: 'Retirado', Rejected: 'Recusado' }

/** Every launch is its own item row, so removed units keep their original date and time. */
export function TabItemHistory({ tab, className = 'ux-button secondary' }: { tab: Tab; className?: string }) {
  const [open, setOpen] = useState(false)
  const rows = [...tab.items].sort((a, b) => Date.parse(b.createdAtUtc) - Date.parse(a.createdAtUtc))
  return <>
    <button type="button" className={className} aria-label={`Histórico da ${tabTitle(tab)}`} aria-haspopup="dialog" onClick={() => setOpen(true)}>Histórico</button>
    {open && <ModalPanel title={`Histórico · ${tabTitle(tab)}`} className="lb-item-history" onClose={() => setOpen(false)}>
      {!rows.length && <p>Nenhum produto adicionado nesta comanda.</p>}
      <ol>{rows.map(item => <li key={item.id} className={removedLabels[item.state] ? 'is-removed' : undefined}>
        <time dateTime={item.createdAtUtc}>{dateTime(item.createdAtUtc)}</time>
        <strong>{item.quantity} × {item.name}</strong>
        {item.notes && <small>{item.notes}</small>}
        {removedLabels[item.state] && <small>{removedLabels[item.state]}</small>}
      </li>)}</ol>
    </ModalPanel>}
  </>
}
