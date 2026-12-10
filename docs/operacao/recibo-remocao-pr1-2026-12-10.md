# Recibo — conferência antes da remoção das integrações (etapa 1 do ADR-029)

Data: 10/12/2026. Autorizada pelo proprietário como **somente leitura**; executada pelo Claude Code com a conta operacional, via IAP. Plano: [plano-remocao-pr1-confirmar-e-desligar.md](plano-remocao-pr1-confirmar-e-desligar.md). Nada foi alterado, desligado ou reiniciado por esta conferência. Sem segredos nem dados pessoais; as saídas ficam em `../evidencias/remocao-pr1-2026-12-10/`.

## Resultado

| Área | Situação em produção | Pode seguir para a remoção de código? |
|---|---|---|
| Billing e cobrança online | Desligada. Nenhum pagamento, pedido, estorno, repasse ou assinatura gravado | Sim, depois da T2 |
| Pix e cartão PagBank do bar | Desligados. Nenhum registro | Sim |
| C6 | Desligado. Tabelas vazias | Sim |
| EDI PagBank | Desligado. 216 documentos históricos, de 13/10 a 26/10 | Sim |
| WhatsApp | **Ativo para receber.** Conta conectada | **Depende de decisão do proprietário** |

## 1. Configuração efetiva

- `WORKERS_ENABLED=true`, `VM_PRODUCTION_CUTOVER_CONFIRMED=true`, `SOURCE_WORKERS_STOPPED_CONFIRMED=true`, `WHATSAPP_ENABLED=true`.
- `BackgroundJobs:Enabled` e `Integrations:SefazDfe:Enabled` em `true`. `Integrations:Banking:ImportOnly` em `true`.
- C6 (três chaves), EDI, `Payments:*` (cinco chaves), `Messaging:Enabled`, `Messaging:Ai:Enabled`, seed de autorização, bootstrap do dono, provisionamento por Google e migração no início: todos `false`.
- O `appsettings.Production.json` não reativa nenhuma integração removida.

Divergência em relação ao plano original: ele esperava `WORKERS_ENABLED=false`. O plano estava errado, porque a mesma chave mantém a captura da SEFAZ. **Decisão: não desligar.**

## 2. Contêineres

API, PostgreSQL, Caddy e bridge do WhatsApp em execução e saudáveis.

## 3. Atividade nos logs

Janela real: de 09/12 19:05 a 10/12 18:18 UTC (cerca de 23 h), porque o log da API começa na última recriação do contêiner. O Caddy não registra acessos.

- `POST /api/v1/messaging/bridge/events`: 32 chamadas, todas 202, vindas do próprio bridge.
- Nenhuma chamada a billing, `/me/billing`, PagBank, C6 ou histórico C6/EDI.
- Nenhuma linha de erro e nenhuma exceção.

## 4. Dados

| Tabela | Linhas | Período |
|---|---|---|
| `messaging_conversations` | 10 | 02/11 a 21/11 |
| `messaging_messages` | 41 | 02/11 a 07/12 |
| `messaging_attachments` | 7 | 06/11 a 07/12 |
| `messaging_aliases` | 20 | 02/11 a 21/11 |
| `messaging_bridge_events` | 798 | 01/11 a 10/12 |
| `messaging_operations` | 7 | 02/11 a 01/12 |
| `messaging_settings`, `messaging_faqs`, `messaging_knowledge` | 0 | |
| `whatsapp_transport.bridge_events` | 144 | 03/12 a 10/12 |
| `whatsapp_transport.bridge_operations` | 0 | |
| `whatsapp_transport.bridge_account_state` / `whatsmeow_device` | 1 / 1 | conta `Connected` |
| `billing_accounts` (permanece) | 1 | vínculo do tipo Bar |
| `billing_orders`, `billing_payments`, `billing_refunds`, `billing_settlements`, `billing_subscriptions` | 0 | |
| `payment_webhook_inbox`, `payment_provider_transactions`, `payment_reconciliations`, `stock_reservations` | 0 | |
| `c6_finance_documents`, `c6_statement_entries`, `c6_balance_snapshots`, `c6_sync_state` | 0 | |
| `provider_documents` / `provider_sync_state` | 216 / 1 | 13/10 a 26/10 |

- **Pagamentos do bar:** `bar_tab_payments` tem só `Cash` (10) e `TerminalManual` (422), todos aprovados. `bar_payments` está vazia. Nenhum registro mantido depende das tabelas de operação do provedor (decisão 2 do ADR confirmada).
- **Chaves estrangeiras:** nenhuma tabela que permanece referencia uma tabela a remover.
- **Billing:** não existe resíduo em `billing_payments` a reconciliar com os lançamentos. Também não existe `billing_accounts` da Quadra, então não há vínculo a copiar para `portalLinks`.
- **Permissões:** nenhuma linha em `permissions` com nome de mensageria; 2 tipos de acesso da equipe citam mensageria.
- **Schema:** 40 migrations, a última `20261209120000_CustomerLeadStatus`.

## WhatsApp: o que há de uso real

Nos últimos 30 dias: 10 mensagens recebidas de clientes e 19 enviadas **pelo celular** e sincronizadas. Nenhuma mensagem enviada por usuário do sistema e nenhuma conversa com responsável atribuído. Há **1 mensagem de saída parada em `Queued`**, que não será enviada com o despacho desligado.

Em outras palavras, o atendimento acontece pelo celular; o sistema só espelha as conversas. Desconectar o bridge não afeta o WhatsApp do celular.

## Pendências para o proprietário

**Atualização (10/12/2026, 18:17):** a pendência 1 foi decidida e executada: [o bridge foi desligado](recibo-desligamento-whatsapp-2026-12-10.md).

1. **Desligar o bridge do WhatsApp?** Recomendação: sim, antes de remover o código de mensageria. O histórico fica no banco e entra no `pg_dump` da etapa 3.
2. **A mensagem em `Queued`:** descartada com a remoção, salvo orientação em contrário.
3. Continua em aberto a pergunta do ADR sobre o saldo manual (decisão 3).

## Dados que entrarão no `pg_dump` da etapa 3

Os da tabela acima. Contêm dados pessoais (conversas e anexos de WhatsApp): o arquivo fica local, fora do Git.
