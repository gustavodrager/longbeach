# Recibo — Controle mensal de novembro de 2026 gravado em produção

Data: 16/12/2026. Autorizado pelo proprietário. Executado pelo Claude Code, por Financeiro → Controle mensal → Importar revisão, com a conta do proprietário.

## O que foi feito

1. Montagem de uma revisão mensal (24 valores) a partir dos extratos já importados no histórico financeiro: PagBank (Bar) e C6 (Quadra). Ver [recibo do PagBank](recibo-importacao-extrato-pagbank-2026-11.md) e [recibo do C6](recibo-importacao-extrato-c6-2026-11-12.md).
2. Envio do arquivo de revisão pela tela e conferência do painel "Conferir revisão mensal": 24 valores, receitas R$ 34.145,85, despesas R$ 29.922,02, resultado R$ 4.223,83.
3. Gravação em "Salvar controle mensal". A página foi recarregada depois e mostrou os mesmos totais, com atualização em 16/12/2026, 12:28.

Novembro não tinha controle antes (versão 0). Nada além do controle foi criado: não há pagamento, cobrança, despesa lançada ou movimento de estoque.

## Resultado

| Conferência | Esperado | Na tela depois de recarregar |
|---|---:|---:|
| Receitas | R$ 34.145,85 | R$ 34.145,85 |
| Despesas | R$ 29.922,02 | R$ 29.922,02 |
| Resultado | R$ 4.223,83 | R$ 4.223,83 |
| Despesas fixas | R$ 6.690,94 | R$ 6.690,94 |
| Despesas variáveis | R$ 22.324,93 | R$ 22.324,93 |
| Parcelas | R$ 906,15 | R$ 906,15 |

O resultado é a soma do líquido do PagBank (R$ 5.050,40) com o do C6 (−R$ 826,57). Todos os valores estão como "Informado"; nenhum está como estimativa.

| Receitas | Tipo | Unidade | Valor (R$) |
|---|---|---|---:|
| Vendas do Bar (repasses PagBank) | Operação | Bar | 24.030,37 |
| Horários de locação — fechadinho (C6) | Operação | Quadra | 4.382,50 |
| Treino — aulas (C6) | Operação | Quadra | 3.135,00 |
| A classificar — entradas do C6 | Operação | A classificar | 2.596,00 |
| Rendimento da conta PagBank | Operação | A classificar | 1,98 |

| Despesas | Tipo | Unidade | Valor (R$) |
|---|---|---|---:|
| Compras do Bar (PagBank) | Variável | Bar | 15.194,10 |
| A classificar — saídas do C6 | Variável | A classificar | 4.210,00 |
| Tributos federais — DARF e Receita Federal (C6) | Fixa | Quadra | 1.471,78 |
| Pagamento de funcionários (PagBank) | Fixa | Bar | 1.430,00 |
| Manutenção da quadra — pintura | Variável | Quadra | 1.400,00 |
| Luz (C6) | Fixa | Quadra | 975,31 |
| DAS — Simples Nacional, parcela 4/9 | Parcela | Bar | 906,15 |
| Compras do Bar pagas pelo C6 | Variável | Bar | 771,01 |
| Contabilidade (C6) | Fixa | Quadra | 519,76 |
| Material de obra e manutenção da quadra (C6) | Variável | Quadra | 485,82 |
| Alinhamento da quadra (C6) | Fixa | Quadra | 450,00 |
| Água (C6) | Fixa | Quadra | 372,70 |
| INSS (C6) | Fixa | Quadra | 357,79 |
| IPTU (C6) | Fixa | Quadra | 345,14 |
| Alvará (C6) | Fixa | Quadra | 272,36 |
| Lavanderia (C6) | Variável | Quadra | 264,00 |
| Professores de FTV (C6) | Fixa | Quadra | 240,00 |
| Internet e telefone (C6) | Fixa | Quadra | 204,40 |
| Tarifas PagBank (saúde e seguro da conta) | Fixa | Bar | 51,70 |

## Como foi classificado

- **PagBank:** pelas categorias da contabilidade no extrato classificado. Duas escolhas foram feitas sem confirmação do proprietário: o DAS 4/9 ficou como "Parcela" (a contabilidade o chamou de despesa variável) e a pintura da quadra como despesa variável da Quadra (como o Plano 2027 trata manutenção da quadra).
- **C6:** os arquivos não trazem classificação da contabilidade para novembro. As saídas foram classificadas pela descrição (luz, água, IPTU, alvará, contabilidade, internet etc.). As entradas foram para "Treino" ou "Horários de locação" quando o pagador aparece como aluno nas listas de treino ou como locatário na conciliação de dezembro; o restante ficou em "A classificar".
- A origem de cada linha informa o lote de extrato e a quantidade de lançamentos que a compõem.

## O que ainda precisa de conferência

- **A classificar (C6):** R$ 2.596,00 de entradas (11 Pix) e R$ 4.210,00 de saídas, que incluem R$ 2.500,00 e R$ 1.000,00 a favorecidos não identificados e Pix recorrentes de R$ 125,00.
- **Tributos federais (R$ 1.471,78):** mistura DARF e Pix à Receita Federal; a natureza de cada um precisa ser confirmada.
- **Cobertura:** só as contas PagBank e C6. Dinheiro em espécie, outras contas e receitas não bancárias não entram, então o resultado não é o fechamento completo do mês.
- **Dezembro:** não foi gravado. Falta o extrato do PagBank de dezembro e o C6 até 31/12. O controle de dezembro em produção continua zerado.

## Rollback

Cada gravação fica na auditoria (`MonthlyFinancialControlSaved`), com o documento anterior e o atual. Para desfazer, use "Excluir mês" na tela (a auditoria guarda o conteúdo, e o mês pode ser refeito) ou edite as linhas uma a uma. Despesas, pagamentos e saldos das outras telas não mudam.
