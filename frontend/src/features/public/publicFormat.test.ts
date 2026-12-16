import { dayLabel, dayShort, duration, dayTitle, money, price, rentalLines, spoken, sportLabel } from './publicFormat'

it('formata duração, hora falada e preço no padrão da arena', () => {
  expect(duration('16:45', '18:00')).toBe('1 h 15 min')
  expect(duration('20:00', '22:00')).toBe('2 h')
  expect(duration('10:00', '10:45')).toBe('45 min')
  expect(spoken('07:00')).toBe('7h'); expect(spoken('18:30')).toBe('18h30')
  expect(money(3.5).replace(/\s/g, ' ')).toBe('R$ 3,50')
})

it('rotula os dias pelo calendário civil, sem depender do fuso do aparelho', () => {
  expect(dayLabel('2026-12-15', '2026-12-15')).toEqual({ top: 'Hoje', bottom: '15/12' })
  expect(dayLabel('2026-12-16', '2026-12-15')).toEqual({ top: 'Qua', bottom: '16/12' })
  expect(dayTitle('2026-12-15', '2026-12-15')).toBe('Hoje, terça, 15/12')
  expect(dayShort('2026-12-20')).toBe('domingo, 20/12')
})

it('formata preços e linhas de locação sem inventar o que o cadastro não tem', () => {
  expect(price(100).replace(/\s/g, ' ')).toBe('R$ 100'); expect(price(18.5).replace(/\s/g, ' ')).toBe('R$ 18,50')
  expect(sportLabel('A confirmar')).toBe(''); expect(sportLabel('Futevôlei')).toBe('Futevôlei')
  expect(rentalLines(null)).toEqual([])
  expect(rentalLines({ hourlyAmount: 100, weekendPackageAmount: 800, weekendPackageHours: 8, weekendPackageLatestEndTime: '22:00' }).map(l => `${l.label}: ${l.value}${l.detail ? ' · ' + l.detail : ''}`.replace(/\s/g, ' ')))
    .toEqual(['Avulso: R$ 100 por hora', 'Sábado ou domingo: R$ 800 por 8 h · saída até 22h'])
  expect(rentalLines({ hourlyAmount: null, weekendPackageAmount: 800, weekendPackageHours: null, weekendPackageLatestEndTime: null })).toEqual([])
})
