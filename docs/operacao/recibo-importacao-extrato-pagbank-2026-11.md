# Recibo — extrato PagBank de novembro de 2026 importado no histórico financeiro

Data: 16/12/2026. Autorizado pelo proprietário. Executado pelo Claude Code, pela tela Importações de produção, com a conta do proprietário.

## O que foi feito

1. Leitura da planilha enviada à contabilidade, `PagBank_Contabilidade_2026-11-01_2026-11-30 (1).xlsx` (SHA-256 `649bc2ac2145ba4b3b720efcf26494e65b5b17a45384538da29319076734e207`), numa cópia local. O original não foi alterado.
2. Conversão para pacote JSON com `scripts/preparar-historico-financeiro.py`, sem rede.
3. Envio do pacote em Importações → Importar outros arquivos (lote `PagBank_Contabilidade_2026-11-01_2026-11-30 (1).xlsx-financeiro-v1.json`).
4. Conferência do histórico financeiro e, depois de comparada com a planilha, aplicação.

Nada foi criado fora do histórico: o lote não registra vendas, não lança despesas, não baixa contas e não altera saldos.

## Resultado

| Conferência | Planilha | Prévia do sistema |
|---|---:|---:|
| Linhas | 457 | 457 valores novos, 0 já aplicados |
| Entradas (`entradas-extrato`) | R$ 24.032,35 (400) | R$ 24.032,35 (400) |
| Saídas (`saidas-extrato`) | −R$ 18.981,95 (57) | −R$ 18.981,95 |
| Líquido do mês | R$ 5.050,40 | — |
| Situação do lote depois de aplicar | — | "457 linhas · Aplicado" |

As entradas incluem R$ 24.030,37 de repasses de vendas do Bar (388 linhas, já líquidos de taxa) e R$ 1,98 de rendimento da conta (12 linhas). As saídas são compras, pagamento de funcionários, DAS, manutenção da quadra e cobranças do PagBank.

Cada linha mantém o código da transação, o tipo e as classificações da contabilidade (`Tipo_02`, `Tipo_03`) em `notes`. A célula de origem leva o nome da aba, `2026-11-01_2026-11-30!E<linha>`, o que separa este período dos anteriores.

## Alteração no conversor

O conversor só reconhecia a aba `Planilha1` e rejeitava `Rendimento da conta`. Agora localiza a aba pelo cabeçalho e trata `Rendimento da conta` como entrada, mantendo a conferência de sinal. Teste novo em `scripts/test_historico_financeiro.py`.

## Antes de importar

- Não havia nenhum lote de novembro. Os extratos CSV anteriores (`Extrato da Conta - PagBank (1)` e `PagSeguro`) cobrem até 27/10/2026, então não houve sobreposição de período.
- A importação de setembro seguiu o mesmo caminho (`2026-09-01_2026-09-30 original.xlsx-financeiro-v1.json`, 154 linhas).

## O que este lote não cobre

- Os dias 28 a 31/10/2026 continuam sem extrato importado.
- O Controle mensal de novembro **não foi criado**. Existe apenas um rascunho fora do repositório. Esta conta não traz receitas da Quadra, dinheiro em espécie nem despesas de outras contas, e a classificação da pintura da quadra (R$ 1.400,00) e dos pagamentos de funcionários depende de decisão do proprietário.
- Não houve conciliação com as compras do Bar nem com as despesas lançadas; a tela de conferência de extrato (T4 em [telas-apos-remocao-integracoes.md](../produto/telas-apos-remocao-integracoes.md)) ainda não existe.

## Rollback

O histórico é insert-only: as observações aplicadas não são editadas nem apagadas pela tela. Uma correção seria um novo lote, com conciliação. A planilha original e o pacote JSON ficam em armazenamento local privado, fora do Git.
