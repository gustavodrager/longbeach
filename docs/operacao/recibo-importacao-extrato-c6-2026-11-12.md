# Recibo — extratos do C6 de novembro e dezembro de 2026 importados no histórico financeiro

Data: 16/12/2026. Autorizado pelo proprietário. Executado pelo Claude Code, pelo painel Importações → Importar extratos de produção, com a conta do proprietário.

## O que foi feito

1. Dos arquivos recebidos da contabilidade, usados só os mais completos de cada mês. Os de 25/11, 28/11 e 09/12 são versões parciais e cumulativas dos mesmos movimentos (o de 25/11 está contido no de 30/11, e o de 09/12 no de 14/12) e foram ignorados.
2. Conversão para o CSV do painel (`Data;Descrição;Valor;ID;Saldo`) com `scripts/converter-extrato-c6-para-csv.py`, sem rede. O C6 não traz ID de transação, então o ID é um hash estável da linha (ver o script).
3. No painel: banco **C6**, identificação da conta **"C6 Quadra"**, conferência no servidor e aplicação, um mês por vez.

Nada foi criado fora do histórico: a importação não registra vendas, não lança despesas, não baixa contas e não confirma Pix.

## Resultado

| | Novembro | Dezembro (até 14/12) |
|---|---:|---:|
| Arquivo original (SHA-256) | `4295d93c117f21763ef3a583c423742f3283b0bbcc0f016e708b3f185e9b3d6e` | `592d6ead58ff69d30dc3e2c83c6472027118561975d887167a9be982d5687f93` |
| CSV importado (SHA-256) | `d9fe713256fb94ffa3faf8a3fa6efbeb1fc794f3aa750745938d54c4b38c88c5` | `af052c1c4a5e397557a9d0381b82e31621a210a91a78ecfc1cc170d767072627` |
| Movimentos | 82 | 63 |
| Entradas | R$ 10.113,50 | R$ 9.878,00 |
| Saídas | R$ 10.940,07 | R$ 6.154,96 |
| Líquido | −R$ 826,57 | R$ 3.723,04 |
| Saldo informado | R$ 229,44 em 30/11/2026 | R$ 3.952,48 em 14/12/2026 |
| Prévia no servidor | 83 novos, 0 já importados | 64 novos, 0 já importados |
| Lote depois de aplicar | "83 linhas · Aplicado" | "64 linhas · Aplicado" |

Os totais da prévia, antes e depois do envio, coincidem com os do arquivo. O líquido de dezembro coincide com a soma da aba Conciliação da lista de treino de 14/12, que classifica os mesmos 64 lançamentos.

## Pontos de atenção

- **Identificação da conta.** O painel pede um texto que entra no hash da origem de cada movimento. Foi usado "C6 Quadra", não o número da conta. Importações futuras do C6 por CSV devem usar exatamente o mesmo texto; um OFX do C6 traz o número da conta e geraria outra origem, duplicando os movimentos.
- **Importar o mês de dezembro de novo** (por exemplo, o arquivo até 31/12) não duplica: os IDs não dependem do período nem do saldo, e os movimentos já importados aparecem como "já importados".
- O saldo é uma fotografia datada e não é somado a outros saldos. O ADR-029 prevê que o saldo do C6 passe a ser mantido manualmente pelo proprietário.
- As **categorias da contabilidade** de dezembro (treino, horários de locação, professores etc.) ficam só na planilha: este caminho guarda data, descrição e valor.
- Novembro do C6 não tem classificação da contabilidade.

## Rollback

O histórico é insert-only: as observações aplicadas não são editadas nem apagadas pela tela. Uma correção seria um novo lote, com conciliação. Os arquivos originais e os CSVs convertidos ficam em armazenamento local privado, fora do Git.
