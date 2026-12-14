// Small date and message helpers used by the teacher screens.
export const dayLabel = (s: string) => s ? new Intl.DateTimeFormat('pt-BR',{ weekday:'short',day:'numeric',month:'long',timeZone:'UTC' }).format(new Date(`${s}T12:00:00Z`)) : ''
export const today = () => new Intl.DateTimeFormat('en-CA',{ timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit' }).format(new Date())
export const messageOf = (e: unknown) => e instanceof Error ? e.message : 'Não foi possível confirmar. Confira sua conexão e tente novamente.'
