# Recibo — restauração de uma cópia do banco de produção

Data: 10/12/2026. Autorizado pelo proprietário. Executado pelo Claude Code.

## O que foi feito

1. `pg_dump` do banco de produção (formato custom), somente leitura, sem parar serviços. A contagem de linhas de todas as tabelas foi lida no **mesmo snapshot** do dump.
2. Restauração com `pg_restore --exit-on-error` num PostgreSQL 18 descartável no computador do proprietário, sem rede.
3. Comparação com a produção.
4. Remoção do dump e do contêiner.

## Resultado

| Conferência | Resultado |
|---|---|
| Versão de produção | PostgreSQL 18.6 |
| Tamanho do dump | 10.075.179 bytes |
| Dump e transferência | 6,7 s |
| Restauração | 0,9 s, sem erros |
| Tabelas | 105 de 105 |
| Linhas | 63.727 de 63.727, sem divergência em nenhuma tabela |
| Migrations | 40, iguais às de produção (última `20261209120000_CustomerLeadStatus`) |
| Restrições e índices inválidos | nenhum |
| Dump e contêiner ao final | apagados |

## O que este teste não cobre

- O **backup automático** (pgBackRest no Cloud Storage) e a recuperação para um ponto no tempo. O último ensaio deles é o de 26/10/2026, na migração para a VM ([google-vm.md](google-vm.md)).
- A subida da API sobre o banco restaurado.

A etapa 3 do ADR-029 continua exigindo um dump próprio, guardado, antes de apagar tabelas.

Evidências sem dados: `../evidencias/restauracao-local-2026-12-10/`.
