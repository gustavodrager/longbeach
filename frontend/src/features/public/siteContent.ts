/**
 * Dados de contato do site público. Ficam vazios até o dono informar; nada aqui é inventado.
 * Campo vazio some da página: sem WhatsApp não há botão "Reservar", sem endereço não há bloco de endereço.
 */
export const siteContact = {
  /** Somente dígitos com país e DDD, por exemplo 5511999999999. */
  whatsapp: '',
  /** Usuário do Instagram, sem o @. */
  instagram: '',
  /** Endereço como deve aparecer na página. */
  address: '',
  /** Link do mapa (Google Maps ou similar). */
  mapsUrl: '',
}

export type SiteContact = typeof siteContact

export function whatsappLink(contact: SiteContact, message: string) {
  const digits = contact.whatsapp.replace(/\D/g, '')
  return digits.length >= 10 ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}` : null
}

/**
 * Mensalidade das aulas, como informada pelo dono em 14 e 15/12/2026 e confirmada para publicação em 16/12/2026.
 * Cada valor é por mês, por aluno, para uma aula por semana (turma e personal).
 */
export const classPrices = { group: 150, personal: 250 }
