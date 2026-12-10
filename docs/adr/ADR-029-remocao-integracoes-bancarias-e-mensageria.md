# ADR-029 — Remoção das integrações bancárias, da cobrança online e da mensageria

Data: 09/12/2026. Status: **aceito**, com as pendências iniciais respondidas pelo proprietário na mesma data (seção "Decisões do proprietário"). Nada foi executado: este ADR não altera código, banco, produção nem a infraestrutura. Cada etapa abaixo é uma mudança própria, com seu registro.

## Contexto

Desde a consolidação na VM (ADR-015), a produção roda com as integrações bancárias e de cobrança online desligadas e `Integrations__Banking__ImportOnly=true` (`deploy/google/vm/runtime/compose.yaml`): C6, EDI PagBank, Pix e cartão PagBank, assinaturas e cobrança estão em `false`. Os workers em segundo plano estão ligados (`WORKERS_ENABLED=true`, necessário para a captura da SEFAZ) e o bridge do WhatsApp está conectado, com o envio pela API desligado ([conferência de 10/12/2026](../operacao/recibo-remocao-pr1-2026-12-10.md)). O código, as tabelas e os testes dessas áreas continuam no sistema e se acoplam a processos que permanecem (comanda do bar, portal do cliente, posição financeira). O proprietário decidiu simplificar o produto e replanejar essas áreas depois.

## Decisão

Remover do produto, em código e depois em tabelas:

1. **Messaging / central WhatsApp:** `MessagingWorker`, serviços, automação e respostas por IA, endpoints `/messaging/*`, o `whatsapp-bridge` (Go) e seu schema `whatsapp_transport`.
2. **Billing e reconciliação PagBank:** `BillingWorker`, `PagBankReconciliationWorker`, cobranças, assinaturas, estornos online, webhooks, Pix e cartão online.
3. **C6:** coleta de extrato e saldo, Pix C6 e o webhook, incluindo a leitura do saldo C6 importado de planilha (`C6ImportedCurrentBalance`): os saldos passam a ser atualizados manualmente pelo proprietário.
4. **EDI PagBank:** `PagBankEdiWorker` e seus documentos.
5. **Bootstrappers:** somente `ProductionOwnerBootstrapper`, `DevelopmentAdminBootstrapper` e `GoogleAllowedOwnerBootstrapper`. O `AuthorizationCatalogBootstrapper` (semeia os perfis Manager, Operations, Teacher e Student) **não** é removido enquanto não existir um comando explícito equivalente; os utilitários de `Bootstrap/` usados pelos comandos de `Program.cs` também ficam.

**Permanece:** captura SEFAZ DF-e e notas recebidas; bar (comandas, PDV, caixa, estoque, compras, cardápio) com recebimento **manual** (dinheiro, maquininha, Pix manual); arena, clientes, despesas, controle mensal, investimentos, importação de planilhas, autenticação e auditoria.

A remoção **de tabelas** vem por último, por migration nova (a 41ª). As 40 migrations existentes não são editadas nem apagadas.

## Consequências nos processos

- A comanda do bar perde o pagamento online do cliente; o cliente passa a consultar e pedir, e o recebimento é feito pelo atendente.
- A cobrança da Quadra (aula, avulsa, mensalista) passa a ser lançamento "Receber" marcado como pago manualmente.
- Extrato e saldo automáticos deixam de existir, e o saldo importado de planilha não é mantido; ficam a importação de planilha do histórico financeiro e a conferência manual.
- Lembretes e atendimento por WhatsApp passam a ser manuais.

## Acoplamentos que condicionam a ordem

Levantamento de leitura (09/12/2026), a confirmar antes de cada etapa:

- `billing_accounts` não é só cobrança: `BarTabsService.cs:113` cria `BillingAccount("Bar", …)` como vínculo do responsável da comanda, e a tabela alimenta o portal, a conciliação de clientes e a revisão de responsáveis escolares. O vínculo precisa ser migrado antes de apagar o Billing.
- `IPaymentGateway` é injetado no bar (`BarTabsService.cs:27`, `BarPaymentsService.cs:12`, `BarSalesService.cs:12`). Remover só a classe compila, mas a resolução do DI falha em tempo de execução.
- `CurrentFinancialPosition` e `OwnerOverviewService` abatem `billing_payments` dos lançamentos. O Billing já grava `status` e `paidDate` no lançamento quando o pago cobre o valor (`BillingService.cs`, `UpdateEntry`), então cobrança quitada não reaparece como a receber. O resíduo que só vive em `billing_payments` tende a ser estorno parcial e pagamento pendente; confirmar por consulta (somente leitura) antes de decidir se algum ajuste nos lançamentos é necessário.
- `BankImportMode` é usado pelo bar e fica. `financial_observations`, `import_batches`, `audit_logs` e a função `bar_reject_history_update()` são compartilhados e ficam.
- Nenhuma tabela que permanece referencia por chave estrangeira as tabelas a remover (levantamento nas migrations).

## Ordem

1. Confirmar e desligar (sem remover código) — plano em [plano-remocao-pr1-confirmar-e-desligar.md](../operacao/plano-remocao-pr1-confirmar-e-desligar.md).
2. Remover código, nesta ordem: Bootstrappers → EDI → C6 → Messaging → Billing/PagBank. As tabelas ficam. Antes do Billing: renomear `billing_accounts` como vínculo de responsável, copiar para `portalLinks` os vínculos que o portal hoje obtém de `billing_accounts` da Quadra, conferir por consulta o resíduo de `billing_payments` e entregar as telas novas que substituem o que o Billing mostrava (cobrança em aberto no portal e a receber por cliente).
3. Preparar o `pg_dump` local da execução (o mesmo que toda release com migration já exige), incluindo as tabelas das áreas removidas e o schema `whatsapp_transport`, com a restauração conferida. A retenção legal está resolvida (ver decisões); este dump é a única forma de voltar atrás depois da etapa 4.
4. Migration de DROP, com atualização da prova de schema (`preflight.py`, `deploy/api.Dockerfile`, README do runtime), ensaio local sobre restore e execução pelo job único como `longbeach_migrator`, com aprovação do environment Production. A migration remove só as tabelas sem uso: `billing_accounts` e o histórico de pagamentos do bar permanecem.
5. Limpeza manual: schema `whatsapp_transport` e papéis, segredos, imagem do bridge, job Go do CI e serviço do bridge no compose da VM.

**Pontos sem retorno:** a etapa 4. Depois dela a imagem anterior não passa mais no preflight, e o PITR (8 dias) deixa de recuperar o que foi apagado após a janela. As etapas 1 a 3 são reversíveis.

## Decisões do proprietário (09/12/2026)

1. **`billing_accounts` — manter.** A tabela fica como vínculo do responsável (comanda, aluno, portal), renomeada; só o que é de cobrança sai.
2. **Pix legado do bar — manter.** O histórico de pagamentos Pix e cartão do bar (`bar_payments`, `bar_tab_payments`) continua legível. As tabelas de operação do provedor (`payment_webhook_inbox`, `payment_provider_transactions`, `payment_reconciliations`, `stock_reservations`) saem apenas depois de confirmado, por consulta, que nenhum registro mantido depende delas.
3. **Saldo C6 e PagBank importado de planilha — não manter.** O proprietário atualiza os saldos manualmente. *A confirmar:* se basta o registro manual atual ou se falta um campo de saldo manual (entra no item 4).
4. **Telas novas — sim**, entendido como as quatro previstas: registrar recebimento a partir da reserva, aula ou mensalidade; cobrança em aberto no portal do cliente; a receber e inadimplência por cliente; conferência manual de extrato. São mudanças próprias, especificadas em [telas-apos-remocao-integracoes.md](../produto/telas-apos-remocao-integracoes.md); as duas que substituem o que o Billing mostrava precisam existir antes do corte dele.
5. **Retenção legal — resolvida pelo proprietário**, que informa ter tudo registrado com o contador. O ADR registra essa declaração, sem verificação independente. As tabelas das áreas removidas podem ser apagadas na etapa 4; a retenção deixa de condicionar a ordem, mas o `pg_dump` da etapa 3 continua obrigatório. As conversas de WhatsApp têm dados pessoais: o dump fica local, fora do Git, e o descarte do arquivo após o prazo de segurança que o proprietário fixar fica registrado no recibo da etapa 4.

## Documentação a atualizar quando cada etapa ocorrer

Marcar como superados, parcial ou totalmente, os ADR-004, 006, 012, 020 e 026 e os trechos correspondentes dos ADR-008, 013 e 021; atualizar `docs/operacao/whatsapp.md`, `c6-integracao.md`, `pagbank-edi-recuperacao.md`, `docs/bar/pagamentos-unificados.md` e `deploy/google/vm/runtime/README.md`, além de `estado-desenvolvimento-publicacao.md`. Os recibos de release são fotografias datadas e não mudam.
