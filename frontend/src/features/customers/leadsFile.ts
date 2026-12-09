import type { LeadRow } from './api'

export const leadsHeader = ['referencia', 'nome', 'telefone', 'email'] as const
export const maxLeadRows = 200

function cells(text: string) {
  const rows: string[][] = [[]]; let value = ''; let quoted = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (quoted) { if (char !== '"') value += char; else if (text[i + 1] === '"') { value += '"'; i++ } else quoted = false }
    else if (char === '"') quoted = true
    else if (char === ';') { rows.at(-1)!.push(value); value = '' }
    else if (char === '\n') { rows.at(-1)!.push(value); value = ''; rows.push([]) }
    else if (char !== '\r') value += char
  }
  rows.at(-1)!.push(value)
  return rows.filter(row => row.some(cell => cell.trim()))
}

/** Reads `referencia;nome;telefone;email`. Phone and e-mail may be empty; nothing is sent from here. */
export function parseLeads(text: string): LeadRow[] {
  const [first, ...rows] = cells(text.replace(/^\uFEFF/, ''))
  if (!first || first.map(cell => cell.trim().toLowerCase()).join(';') !== leadsHeader.join(';')) throw new Error(`O arquivo precisa ter as colunas ${leadsHeader.join(', ')}.`)
  if (!rows.length) throw new Error('O arquivo não tem contatos.')
  if (rows.length > maxLeadRows) throw new Error(`Envie até ${maxLeadRows} contatos por vez.`)
  const seen = new Set<string>()
  return rows.map((row, index) => {
    const [reference = '', name = '', phone = '', email = ''] = row.map(cell => cell.trim()); const line = index + 2
    if (!reference || reference.length > 16 || seen.has(reference.toLowerCase())) throw new Error(`Linha ${line}: confira a referência.`)
    if (!name || name.length > 240) throw new Error(`Linha ${line}: confira o nome.`)
    seen.add(reference.toLowerCase())
    return { reference, name, ...(phone ? { phone } : {}), ...(email ? { email } : {}) }
  })
}
