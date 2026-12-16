/**
 * Dados de contato do site público, informados pelo dono em 16/12/2026; nada aqui é inventado. O WhatsApp foi informado em 16/12/2026.
 * Campo vazio some da página: sem WhatsApp não há botão "Reservar", sem endereço não há bloco de endereço.
 */
export const siteContact = {
  /** Somente dígitos com país e DDD, por exemplo 5511999999999. */
  whatsapp: '5513997530085',
  /** Usuário do Instagram, sem o @. */
  instagram: 'longbeach_arena',
  /** Endereço como deve aparecer na página. */
  address: 'Av. Ecológica Yolanda da Trentine Giuffrida, 295 - Canto do Forte, Praia Grande - SP, 11700-500',
  /** Link do mapa (Google Maps ou similar). */
  mapsUrl: 'https://share.google/SyBFZFZD5spucszsv',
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
