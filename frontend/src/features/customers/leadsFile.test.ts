import { parseLeads } from './leadsFile'

const header = 'referencia;nome;telefone;email\n'

it('lê contatos com telefone e e-mail opcionais, aspas e BOM', () => {
  const rows = parseLeads('﻿' + header + 'AD7-001;Pessoa Um;(13) 97407-9621;um@example.invalid\r\nAD7-002;"Pessoa; Dois";;\nAD7-003;Pessoa Três;13974079622;')
  expect(rows).toEqual([
    { reference: 'AD7-001', name: 'Pessoa Um', phone: '(13) 97407-9621', email: 'um@example.invalid' },
    { reference: 'AD7-002', name: 'Pessoa; Dois' },
    { reference: 'AD7-003', name: 'Pessoa Três', phone: '13974079622' },
  ])
})

it('recusa cabeçalho errado, arquivo vazio, referência repetida ou ausente e nome ausente', () => {
  expect(() => parseLeads('nome;telefone\nA;1')).toThrow('colunas')
  expect(() => parseLeads(header)).toThrow('não tem contatos')
  expect(() => parseLeads(header + 'A;Um;;\nA;Dois;;')).toThrow('Linha 3: confira a referência')
  expect(() => parseLeads(header + ';Um;;')).toThrow('Linha 2: confira a referência')
  expect(() => parseLeads(header + 'A;;;')).toThrow('Linha 2: confira o nome')
  expect(() => parseLeads(header + Array.from({ length: 201 }, (_, i) => `R${i};Nome ${i};;`).join('\n'))).toThrow('até 200')
})
