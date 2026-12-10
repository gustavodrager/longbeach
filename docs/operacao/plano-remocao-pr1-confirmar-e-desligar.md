# Plano do PR 1 — confirmar e desligar (remoção das integrações)

Data: 09/12/2026, corrigido em 10/12/2026 depois da conferência ([recibo](recibo-remocao-pr1-2026-12-10.md)). Decisão: [ADR-029](../adr/ADR-029-remocao-integracoes-bancarias-e-mensageria.md). Este plano é a primeira etapa. **Não remove código, não altera banco e não toca em produção.** As verificações em produção abaixo são somente leitura e são feitas pelo operador, com a conta individual dele; nenhuma foi executada na preparação deste documento.

## Objetivo

Provar, antes de qualquer remoção, o que das cinco áreas ainda está ativo em produção e que nada em operação depende delas. O que estiver ativo é desligado por configuração (sem apagar nada), com a concordância do proprietário, antes de seguir para o PR 2.

## O que o PR 1 contém

- O ADR-029 e este plano (documentação).
- A entrada no índice `docs/README.md`.
- Nenhuma alteração em `backend/`, `frontend/`, `deploy/` ou `scripts/`.

## Verificações em produção (somente leitura)

Registrar o resultado, com data e responsável, em um recibo `docs/operacao/recibo-remocao-pr1-AAAA-MM-DD.md` (sem valores de segredos, sem dados pessoais).

**1. Configuração efetiva da API.** Conferir no `runtime.env` e no que o contêiner recebe (não só no `compose.yaml` versionado). Esperado:

| Chave | Esperado | Motivo |
|---|---|---|
| `WORKERS_ENABLED` / `BackgroundJobs__Enabled` | `true` | A mesma chave registra a captura da SEFAZ, que **permanece**. Desligá-la para a captura de notas. |
| `Integrations__Banking__ImportOnly` | `true` | Mantém o modo por importação. |
| `Integrations__C6__*`, `Integrations__PagBankEdi__Enabled`, `Payments__*` | `false` | São o que contém os workers bancários e de cobrança, que ficam registrados. |
| `Messaging__Enabled`, `Messaging__Ai__Enabled` | `false` | Sem despacho de fila nem respostas por IA. |
| `Integrations__SefazDfe__Enabled` | `true` | Fora do escopo da remoção. |
| `Authorization__SeedOnStartup`, `Bootstrap__InitialOwner__Enabled`, `Authentication__Google__ProvisionAllowedEmailsAsOwners` | `false` | Os bootstrappers ficam registrados e inertes. |

Se existir `/run/longbeach/appsettings.Production.json`, conferir que ele não reativa nada, sem imprimir o arquivo.

**2. Bridge do WhatsApp.** [Desligado em 10/12/2026](recibo-desligamento-whatsapp-2026-12-10.md). Na conferência estava **ligado** (`WHATSAPP_ENABLED=true`), pareado e recebendo eventos, mesmo com o envio pela API desligado. Conferir o estado da conta e o volume recente de mensagens. Desligá-lo é decisão do proprietário.

**3. Atividade recente.** Nos logs da API procurar execução dos workers e chamadas aos endpoints `/messaging/*`, `/billing/*`, `/me/billing/*`, `/integrations/pagbank/*`, `/integrations/c6/*` e `/financial-history/c6|pagbank-edi`. Esperado: somente `POST /api/v1/messaging/bridge/events`, enquanto o bridge estiver ligado, e varreduras externas rejeitadas. Qualquer uso real vira pergunta ao proprietário antes de seguir. **Limite:** o log se perde quando o contêiner é recriado (a cada publicação) e é rotacionado em 30 MB, então não cobre 30 dias; complementar com as datas das tabelas e colher os logs antes de publicar.

**4. Dados nas tabelas** (em transação somente leitura, `BEGIN READ ONLY`). Contar linhas e, quando houver, a data mínima e máxima:

- Messaging: `messaging_conversations`, `messaging_messages`, `messaging_attachments`, `messaging_aliases`, `messaging_bridge_events`, `messaging_operations`, `messaging_settings`, `messaging_faqs`, `messaging_knowledge`; no schema `whatsapp_transport`: `bridge_events`, `bridge_operations`, `bridge_account_state` e `whatsmeow_device`.
- Billing e Pix legado: `billing_orders`, `billing_accounts`, `billing_payments`, `billing_refunds`, `billing_settlements`, `billing_subscriptions`, `payment_webhook_inbox`, `payment_provider_transactions`, `payment_reconciliations`, `stock_reservations`.
- C6 e EDI: `c6_finance_documents`, `c6_statement_entries`, `c6_balance_snapshots`, `c6_sync_state`, `provider_documents`, `provider_sync_state`.
- Pendências: pagamentos e assinaturas em estado não terminal (`Pending`, `Creating`, `CancelPending`), estornos pendentes e envios de mensagem em `Queued`, `Sending` ou `Uncertain`.
- Bar: `bar_payments` e `bar_tab_payments` com `PaymentProvider='PagBank'` ou método Pix/CreditCard (o histórico precisa continuar legível; ver pendência 2 do ADR).
- Permissões: linhas de `permissions`, `role_permissions` e `staff_access_types` que citam `messaging`.

Os nomes de coluna dependem do modelo; confira com `\d` antes de montar cada consulta. Se uma tabela esperada não existir, anote e siga.

**5. Estado do schema.** `__EFMigrationsHistory` com 40 linhas e a última igual a `20261209120000_CustomerLeadStatus`, coerente com `API_SCHEMA_COUNT` e `API_SCHEMA_LATEST` do `preflight.py`.

## Desligar o que estiver ativo

Só se alguma verificação acima divergir do esperado, ou para o bridge depois da concordância do proprietário. Por configuração, no `runtime.env`, sem apagar dado: desligar a flag, recriar a API conforme o runbook da VM, repetir a verificação. Nada de migration, de `DROP` ou de remoção de imagem nesta etapa. Pagamento ou envio pendente encontrado em (4) não é resolvido aqui: é listado e levado ao proprietário.

## Critério de pronto do PR 1

- Recibo preenchido com as cinco verificações e a decisão sobre cada divergência.
- Proprietário ciente das contagens de dados que entrarão no `pg_dump` da etapa 3.
- As decisões do ADR-029 já estão registradas (09/12/2026). Resta confirmar com o proprietário se o registro manual de saldo atual basta ou se falta um campo de saldo manual (decisão 3), e especificar as quatro telas novas (decisão 4) antes do PR 2 que mexe no Billing.
- Na consulta de dados do item 4, conferir também que nenhum registro mantido (histórico do bar, vínculos de `billing_accounts`) depende das tabelas de operação do provedor que irão embora.

## Retorno

Nada a reverter: o PR é documental. Se uma flag tiver sido desligada, religá-la volta ao estado anterior, desde que as integrações sigam configuradas.

## Prévia do PR 2 (remoção de código), para dimensionar

Ordem: Bootstrappers (três) → EDI → C6 → Messaging → Billing/PagBank, cada um em pull request próprio, com as tabelas intactas e `tsc`, testes do backend e do frontend verdes. Pontos já identificados:

- `DependencyInjection.cs` e `Program.cs` referenciam os serviços por nome; o compilador aponta o que sobra. A falha silenciosa é a resolução de `IPaymentGateway` no bar.
- `GoogleOwnerVerifier.cs` usa a constante `GoogleAllowedOwnerBootstrapper.ProvisionOwnerEmailsKey`; mover antes de apagar a classe.
- `BackgroundJobsRegistrationTests` fixa a lista e a ordem dos serviços hospedados.
- `LongBeachDbContext.cs` e `AuditSaveChangesInterceptor.cs` têm regras de Messaging e Billing a retirar.
- No frontend, `AttendancePages.test.tsx` (cerca de 1.240 linhas, com muitas referências a Pix e cobrança) exige poda manual; `features/prototype` não pode ser apagada inteira porque o atendimento importa `Icon`, `Status` e `prototype.css` dela.
- Estimativa: 40 a 45 arquivos de teste do backend e cerca de 54 arquivos de frontend afetados (contagens aproximadas do levantamento).
