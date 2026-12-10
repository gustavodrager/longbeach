# Especificação das telas depois da remoção das integrações

Data: 09/12/2026. Origem: decisão 4 do [ADR-029](../adr/ADR-029-remocao-integracoes-bancarias-e-mensageria.md). Status: **aprovada pelo proprietário em 09/12/2026** (decisões D1 a D7 registradas ao final). O estado de cada tela está na própria seção: T1, T2 e T3 foram publicadas em 10/12/2026.

Os números de arquivo e linha vêm de um levantamento de leitura feito em 09/12/2026 e devem ser reconfirmados na implementação. Onde a especificação escolhe um caminho, a escolha vem marcada como *recomendação* e depende de uma das decisões da seção final.

## Princípios

- O lançamento **Receber** (`financeEntries`) continua sendo a fonte de verdade da cobrança da Quadra. Sem Billing, o recebimento é um ato humano registrado, não uma observação de gateway.
- Todo recebimento deixa rastro: quem, quando, quanto, como e a versão do lançamento antes e depois. Hoje a auditoria de `financeEntries` não registra isso (ver pré-requisito P1).
- Nenhuma tela nova cria dependência de código dos grupos removidos (Billing, C6, EDI, Messaging).
- Valores em reais com duas casas, datas no fuso America/Sao_Paulo, textos em português.

## Base existente (resumo)

- `financeEntries` guarda `direction`, `amount`, `dueDate`, `status` (Pendente, Pago, Cancelado), `paidDate`, `sourceKind`/`sourceId`/`month`, `receiptSource` e `receivingAccount`. Não há campo de cliente, de método de pagamento nem de pagamento parcial. O cliente é derivado da origem: reserva e aula avulsa têm `customerId`, matrícula leva ao aluno, mensalista leva ao grupo (`organizerId` é o mais próximo de um pagador).
- Só dois fluxos geram lançamentos Receber sozinhos: a geração do mês do mensalista e o cadastro manual. A mensalidade de matrícula nascia da assinatura do Billing e passa a ser manual.
- `ExpensesService.Pay` (`POST /api/v1/expenses/{id}/payments`) é o molde: `operationId`, impressão digital, versão, lock, diário imutável e auditoria com antes e depois.
- Só o perfil Gestor tem `finance:*`. O atendente não tem.

## Pré-requisitos (antes de qualquer tela)

| # | Pré-requisito | Por quê |
|---|---|---|
| P1 | A auditoria de `financeEntries` passa a registrar valor, status, `paidDate` e ator, antes e depois (`AuditSaveChangesInterceptor.cs:120-128,157-169`). **Entregue** (PR dos pré-requisitos, 09/12/2026). | Hoje só a classificação é registrada. Marcar como pago sem rastro de valor viola o AGENTS.md. |
| P2 | `ClientPortalService.Decide` não grava `Amount` de reserva sem permissão financeira (`ClientPortalService.cs:323`, via `Apply`). **Entregue** (mesmo PR): sem `finance:write`, o valor combinado não muda e a remarcação preserva o valor da reserva. | Esse valor pré-preenche o recebível; hoje o atendente o altera sem `finance:write`. |
| P3 | Substituto do `BillingWriteGuard` (`OperationalEndpoints.cs:132`): lançamento com recebimento registrado não tem valor, status nem data alterados pelo PUT genérico. **Entregue com a T1** (`EntryReceiptRules.PrepareWrite`, no PUT de operações), porque depende do diário `entryReceipts`. | O guard sai com o Billing e nada o substitui. |
| P4 | Fuso único America/Sao_Paulo no PUT de operações, no mensalista e no portal (hoje `AddHours(-3)` fixo). **Entregue** em `ArenaClock` (mesmo PR) para o PUT, o mensalista, o portal (data de hoje), o controle mensal e a importação. Restam, sem efeito prático por não haver horário de verão: horário do dia e meia-noite em `ClientPortalService` (linhas 137 e 181), `TeachingService`, `BarStockService`, `SefazDfeCollector` e `SefazDfeRules`; `FinancialHistoryService`, `PagBankEdiWorker` e `BillingService.Subscriptions` saem na remoção. | Evitar divergência de competência e de "vencido". |
| P5 | Cada endpoint novo registrado no `StaffScopeMiddleware.cs` e em `staffScope.ts`. **Vai com cada tela**, porque só existe quando o endpoint existe: entregue para `/api/v1/receivables` na T1; a T3 registra o seu. | Senão a equipe gerenciada fica bloqueada. |
| P6 | Leitura de `financeEntries` com filtro e paginação para as telas T3 e T4. **Não foi necessário na T3 do Gestor**, que calcula no navegador sobre os dados já carregados; volta a valer com o endpoint de servidor do atendente (D2) e na T4. | O GET atual devolve todos os registros e o cliente recarrega a cada 30 s. |

## T1 — Registrar recebimento

**Objetivo.** Dar baixa no recebível direto de onde o gestor o enxerga (reserva, aula avulsa, matrícula, mensalidade), registrando data, valor e forma.

**Quem.** Gestor. O atendente também, pela tela `/atendimento/a-receber`, se o dono habilitar o menu no tipo de acesso (D2).

**Onde.** Ação "Registrar recebimento" no detalhe do lançamento (`/financeiro/:id`), na linha da reserva e da matrícula em `ArenaPages.tsx`, e no `MonthlyCharge` do mensalista (`RentalInlineEditors.tsx:71`, que já marca como pago, sem método nem rastro).

**Comportamento.**
1. Abre um painel com valor (pré-preenchido com o valor em aberto), data do recebimento (padrão hoje, nunca futura), forma (D3) e observação.
2. Reserva ou aula sem lançamento: o painel cria o lançamento e o recebimento na mesma operação, evitando duplicidade (hoje só há trava para matrícula e mensalista).
3. Ao confirmar, o lançamento passa a Pago com `paidDate`, e o recebimento fica num diário imutável (`entryReceipts`, no molde de `expensePayments`).
4. Repetir a mesma operação não duplica: `operationId` mais impressão digital; versão divergente devolve 409 com mensagem para recarregar.
5. Desfazer é um **estorno registrado** (novo item no diário, com motivo), nunca edição do passado. Exige `finance:write` e vira auditoria.

**Backend (recomendação).** `POST /api/v1/receivables/{entryId}/receipts` e `POST .../receipts/{receiptId}/reversal`, no molde de `ExpensesService.Pay`, com lock 724031904, versão otimista, fuso de São Paulo e auditoria com antes e depois. A v1 aceita **só recebimento integral** (D1).

**Regras.**
- Pago exige `paidDate` até hoje (`OperationalValidation.cs:172`).
- `receiptSource` e `receivingAccount` continuam válidos para o que já existe; o recebimento novo grava forma e conta no diário, e preserva os campos antigos quando omitidos (`FinancialReceiptRules.cs:19-23`).
- PagBankTerminal e PagVendas continuam proibidos em lançamento de reserva, matrícula e mensalista (`FinancialReceiptRules.cs:10-14,50-53`).

**Critérios de aceite.**
- Registrar dois recebimentos iguais com o mesmo `operationId` resulta em um só.
- Lançamento com versão antiga é recusado com 409.
- Usuário sem permissão recebe 403; equipe gerenciada sem o menu financeiro também.
- A auditoria mostra valor, status e data antes e depois, com o ator.
- Estornar reabre o lançamento como Pendente e mantém o diário.
- O total "recebido" do financeiro bate com a soma do diário.

**Fora de escopo.** Pagamento parcial, desconto, juros e multa (o código não tem regra para eles).

**Estado da implementação (09/12/2026).** Entregue o núcleo para o Gestor:
- `GET /api/v1/receivables/{id}/receipts`, `POST .../receipts` e `POST .../receipts/{receiptId}/reversal` (`finance:read` para ler, `finance:write` para registrar e estornar), com `operationId` e impressão digital, versão otimista, lock 724031904, data de São Paulo, diário imutável `entryReceipts` e auditoria `EntryReceiptRecorded` e `EntryReceiptReversed` com situação, valor e data antes e depois (sem observações nem motivo).
- O recebimento é integral (D1) e só vale para lançamento a receber, pendente e que não seja despesa controlada. Estornar devolve o lançamento a Pendente e preserva o diário.
- Guarda do PUT genérico (P3): depois de um recebimento, valor, situação, data e tipo só mudam por estorno, e o marcador `receipt` é do sistema. P5: `/api/v1/receivables` está no escopo da equipe como área financeira.
- Painel "Recebimento" no detalhe do lançamento (`/financeiro/:id`), com data, forma, observações, estorno com motivo, histórico e reenvio seguro da mesma tentativa.

**Atendente (D2). Estado da implementação (10/12/2026).** O atendente lista o que está em aberto e registra o recebimento integral, e só isso:
- **Permissão `finance:receive`.** Está no teto do perfil Operações, mas só vale para uma conta de equipe gerenciada com o menu `receivables` ("A receber da arena") e a ação `receivables.operate` no tipo de acesso (`FinanceClaims.CanReceive`). Um perfil Operações sem tipo de acesso gerenciado não passa só com a permissão. O atendente continua **sem** `finance:read` e `finance:write`: não lê despesas, histórico de recebimentos nem o restante do financeiro, e não estorna.
- **API.** `GET /api/v1/receivables/open?search=&page=&pageSize=` devolve uma lista enxuta (cliente, descrição, origem, valor, vencimento, dias de atraso e a versão), só com lançamentos a receber pendentes, sem observações e sem despesas, com busca e paginação no servidor (P6). O cliente é derivado da origem (reserva, matrícula ou mensalidade do grupo), pela mesma regra da tela A receber. `POST .../receipts` aceita o Gestor (`finance:write`) ou o atendente nessa condição. Histórico e estorno seguem só no financeiro. O escopo da equipe (`StaffApiScope`) abre apenas `/open` e `/receipts` para o menu novo.
- **Tela.** `/atendimento/a-receber`, na barra de atendimento: busca, lista com atraso e botão Receber, que abre data (até hoje), forma e observações. O valor é sempre o do lançamento. Repetir a mesma tentativa reaproveita a chave da operação. O Gestor não vê este item no menu do Bar, porque tem a tela completa.
- **Sem migration.** O catálogo de acesso alimenta o seed de `staff_access_types` (`HasData`); acrescentar o menu mudaria o modelo e exigiria a migration 41, que o ADR-029 reserva ao DROP. O seed ficou congelado sem as opções novas (`StaffAccessCatalog.SeedDefault`). Consequência desejada: **os tipos já gravados não ganham o menu sozinhos**. O dono precisa marcar "A receber da arena" e "Alterar" no tipo Atendente em Equipe para liberar. Em um banco novo, os tipos semeados também nascem sem a opção.
- **Decisão que não foi inventada:** o atendente pode informar uma data de recebimento anterior a hoje (como o Gestor). Se a política for só a data de hoje para o balcão, é uma regra a acrescentar em `EntryReceiptRules`.

**Fica para os próximos PRs da T1:**
1. ~~**Atendente (D2).**~~ Entregue em 10/12/2026, abaixo.
2. **Criar o lançamento a partir da reserva ou da aula** na mesma operação do recebimento. Hoje o gestor cria o lançamento pelo formulário já pré-preenchido e depois registra o recebimento.
3. **Atalhos** na linha da reserva e da matrícula. ~~A troca do "Marcar como pago" do mensalista~~ foi entregue em 10/12/2026: a ficha do grupo abre o mesmo painel "Recebimento" e grava no diário. O painel não tem campo de conta (PagBank ou C6), que o botão antigo gravava em `receivingAccount`; as mensalidades pagas antes continuam mostrando a conta.

O formulário de edição do lançamento (`/financeiro/:id`) ainda permite escolher a situação Pago sem passar pelo diário.

## T2 — Cobrança em aberto no portal do cliente

**Objetivo.** O cliente vê o que deve e o que já pagou, sem botão de pagamento online.

**Quem.** Perfil Cliente. Rota `/minha-area/pagamentos` (a aba "Pagamentos" e o redirecionamento de `/minhas-contas` já existem).

**Comportamento.**
1. Lista **A pagar** (Pendente) e **Histórico** (Pago, Cancelado) com descrição, competência, vencimento e valor. Os filtros e `competenceLabel` de `billing/paymentOverview.ts` são reaproveitados.
2. Mostra um texto fixo de orientação, definido em D5: "Para pagar, procure a recepção da Long Beach ou combine o pagamento com a equipe. Aceitamos dinheiro, Pix e cartão." Sem QR, sem copia-e-cola, sem cartão online. O texto fica em um único lugar do código para ser ajustado sem mexer na tela.
3. Comandas abertas do bar continuam acessíveis na aba do bar, pelo vínculo `BillingAccount` Kind=Bar mantido pela decisão 1.

**Quem aparece (recomendação, D4).** A mesma visibilidade de hoje: só o que o gestor vinculou ao cliente (`portalLinks`, responsável autorizado, vínculo da comanda). Não derivar de tudo o que o cliente aparece como pagador.

**Backend.**
- `GET /api/v1/me/portal/charges`, implementado dentro do `ClientPortalService` para reaproveitar `Access` e o lock 724031907, derivando de `financeEntries` os lançamentos da reserva, da matrícula e do mensalista que estão nos vínculos do cliente. Sem permissão extra: o perfil Cliente é identificado pela sessão.
- `GET /api/v1/me/portal/bar` para as comandas abertas, em lugar de `/me/billing/accounts`. A chamada de acesso `POST /me/portal/bar/{id}/access` é mantida.

**Pré-requisito do corte do Billing.** Hoje o portal também obtém reservas, grupos e alunos de `BillingAccount` da Quadra (`ClientPortalService.cs:55-62`). Antes de removê-lo, copiar esses vínculos para `portalLinks`, senão a agenda do cliente encolhe.

**Critérios de aceite.**
- Um cliente nunca vê cobrança de outra pessoa nem de quem não está nos seus vínculos.
- Estado vazio explica que não há cobrança em aberto.
- A tela funciona sem `/me/billing/*` existente.
- Teste de autorização: usuário A não lê o que é do usuário B.

**Fora de escopo.** Pagar online, enviar lembrete por WhatsApp, comprovante emitido ao cliente.

**Estado da implementação (10/12/2026).** Implementada e publicada ([recibo](../operacao/release-portal-cobrancas-2026-12-10.json)).
- `GET /api/v1/me/portal/charges` deriva as cobranças dos lançamentos a receber de reserva, matrícula e mensalista que estão nos vínculos do cliente, com a mesma regra de visibilidade da agenda (incluindo o responsável autorizado). Devolve descrição, origem, competência, vencimento, valor, situação e data do pagamento, sem observações.
- `GET /api/v1/me/portal/bar` devolve as comandas abertas em que o cliente é o responsável vinculado.
- `/minha-area/pagamentos`, o início e a aba Bar deixaram de chamar `/me/billing/*`. O botão "Ver conta e pagar" saiu; no lugar fica o texto da D5.
- Uma reserva confirmada por solicitação do próprio cliente aparece na agenda, mas só entra em Pagamentos se a gestão a vincular (D4).
- A cópia dos vínculos de `billing_accounts` da Quadra para `portalLinks` não é necessária: em 10/12/2026 a produção só tinha um vínculo do tipo Bar.

## T3 — A receber e inadimplência por cliente

**Objetivo.** Responder "quem me deve, quanto e há quanto tempo?" e agir (cobrar, registrar recebimento).

**Quem.** Gestor, com `finance:read`. Rota `/financeiro/a-receber`, dentro do menu Financeiro, no lugar do antigo `/recebimentos`.

**Comportamento.**
1. Mostra totais: a receber, vencido, a vencer em 7 dias.
2. Agrupa por cliente, com o total em aberto e o vencimento mais antigo. Expandir mostra cada lançamento com origem (reserva, aula, matrícula, mensalidade) e um link para o lançamento e para a ficha do cliente.
3. Filtros: vencido, a vencer, período, origem, unidade de negócio. Ordenação por valor e por dias em atraso.
4. Cada lançamento tem a ação "Registrar recebimento" (T1).
5. Dois blocos separados: **Sem cliente** (lançamento sem origem) e **Reservas com valor e sem lançamento**, que hoje ficam invisíveis.

**Definição.** Inadimplente é lançamento Receber Pendente com vencimento anterior a hoje em America/Sao_Paulo. Sem juros nem multa. Dias em atraso é a diferença de datas.

**Backend (recomendação).** `GET /api/v1/receivables` com paginação e agrupamento no servidor, usando `ICustomers.Links` para resolver o cliente (P6). A visão atual `current-position` deixa de abater `billing_payments` e pode reutilizar a mesma regra de "vencido".

**Critérios de aceite.**
- O total da tela bate com o "a receber" da posição financeira para o mesmo dia.
- Lançamento pago some do em aberto; estorno o devolve.
- Lançamento sem `sourceId` aparece em "Sem cliente".
- Perfis sem `finance:read` não acessam a rota nem o endpoint.
- Cobertura com volume realista (centenas de lançamentos) sem recarregar tudo a cada 30 s.

**Fora de escopo.** Envio automático de cobrança, juros, parcelamento.

**Estado da implementação (09/12/2026).** Entregue para o Gestor em `/financeiro/a-receber` (menu Financeiro, `finance:read`):
- Totais de a receber, vencido e a vencer em 7 dias (o que vence hoje conta como a vencer); clientes ordenados pelo valor vencido e depois pelo total; lançamentos de cada cliente por vencimento, com dias de atraso e link para o lançamento, onde fica o painel de recebimento da T1.
- O cliente é derivado da origem do lançamento: reserva, matrícula (pelo aluno) e mensalidade do grupo (pelo organizador). Quem tem cadastro vinculado leva ao cliente; quem só tem nome é agrupado pelo nome normalizado e marcado como "Sem cadastro vinculado".
- Blocos separados: "Sem cliente identificado" e "Reservas com valor e sem lançamento" (já ocorridas, com valor, fora de mensalista e sem lançamento ativo), com o atalho para criar o lançamento. Elas não entram nos totais.
- Filtros por situação, origem e texto, que não mudam os totais gerais.

**Mudança em relação ao desenho.** Em vez de um `GET /api/v1/receivables` agrupado no servidor, o cálculo é feito no navegador sobre os dados de operações que o Gestor já carrega (reservas, alunos, mensalistas e lançamentos, com o cliente projetado). Isso evita resolver vínculos do cadastro único, com unificações, no servidor e dezenas de consultas por tela, e segue o padrão do restante do app. Por isso a paginação do P6 não foi necessária aqui.

**Fica para o PR seguinte:** a liberação do atendente (D2). Ele não carrega os dados financeiros no navegador, então precisa de um endpoint de servidor com uma projeção enxuta (cliente, vencimento, valor e atraso, sem despesas), da permissão `finance:receive`, de uma ação no catálogo de acesso da equipe e do registro do endpoint no escopo da equipe (P5). O endpoint de servidor também é o caminho se o volume de lançamentos passar a pesar no navegador.

## T4 — Conferência manual de extrato

**Objetivo.** Casar movimentos de um extrato importado com os lançamentos, para dar baixa com prova e achar diferenças.

**Quem.** Gestor com `finance:write`. Rota `/financeiro/conferencia`, ligada à importação de extrato existente (`/importacoes`, `BankStatementImportPanel`).

**Comportamento.**
1. Importar o arquivo (OFX ou CSV) segue como hoje: lido no navegador, prévia, aplicação com token, `ON CONFLICT DO NOTHING`. Nada é gravado em `financeEntries` nesse passo.
2. A tela de conferência lista os **créditos** importados ainda não conferidos, ao lado dos recebíveis Pendentes.
3. Para cada crédito, sugere candidatos por **valor exato** e data do crédito dentro de uma tolerância de dias (D6). Nunca confirma sozinha.
4. O gestor escolhe: **Vincular** a um lançamento (e, se ele estiver Pendente, registra o recebimento por T1 já referenciando o movimento), **Marcar como não relacionado** (com motivo) ou **Deixar para depois**.
5. Mostra pendências: créditos sem lançamento e lançamentos Pago sem movimento correspondente no período.

**Backend (recomendação).**
- Vínculo num diário imutável próprio (`statementMatches`), com `operationId`, ator, motivo e auditoria; `financial_observations` continua insert-only.
- O identificador do banco (FITID) hoje só existe em `notes`; para casar, usar o `sourceCell`/hash da observação.
- Ordem de locks definida: primeiro 724031904 (lançamentos), depois 19771006 (histórico); nunca o inverso.

**Critérios de aceite.**
- Um movimento só pode ser vinculado uma vez; vincular de novo é idempotente.
- Desfazer vínculo é um registro novo, não edição.
- Sem sugestão automática confirmada.
- Auditoria do vínculo sem dados do extrato além do necessário.

**Fora de escopo.** Casamento automático, conexão bancária, "colar" texto de extrato (a importação aceita arquivo).

## Ordem sugerida

1. P1, P2 e P4 (pré-requisitos), em um PR próprio e pequeno. P3, P5 e P6 acompanham T1 e T3, que são o objeto deles.
2. T1, porque T3 e T4 dependem da ação de registrar recebimento.
3. T3, que substitui o painel administrativo do Billing.
4. T2, antes do corte do Billing, junto com a cópia dos vínculos para `portalLinks`.
5. T4, por último: é o mais novo e o que menos bloqueia a remoção.

Cada item é um PR com testes de regra, autorização, auditoria e do fluxo principal, como exige o AGENTS.md, e atualiza este documento e o ADR-029.

## Decisões para o proprietário

| # | Decisão | Recomendação |
|---|---|---|
| D1 | Pagamento parcial já na primeira versão? | Não: integral na v1. Parcial entra depois, com o diário já pronto. **Decidido em 09/12/2026: integral na v1.** |
| D2 | O atendente pode registrar recebimento? | Sim, com uma permissão própria (`finance:receive`) que não mostra despesas nem o restante do financeiro. Hoje só o Gestor tem `finance:*`. **Decidido em 09/12/2026: sim.** |
| D3 | Formas de pagamento da Quadra | Dinheiro, Pix, Cartão de débito, Cartão de crédito, Transferência, Outro. **Decidido em 09/12/2026: aprovado.** |
| D4 | O que o cliente vê no portal | Só o que foi vinculado a ele, como hoje. **Decidido em 09/12/2026: sim.** |
| D5 | Texto de orientação de pagamento no portal | A definir por você (um parágrafo curto). **Decidido em 09/12/2026:** "Para pagar, procure a recepção da Long Beach ou combine o pagamento com a equipe. Aceitamos dinheiro, Pix e cartão." Pode ser ajustado depois. |
| D6 | Tolerância de data na conferência | Valor exato e até 3 dias de diferença. **Decidido em 09/12/2026: aprovado.** |
| D7 | Quem é o pagador do mensalista | O organizador do grupo, até haver um campo próprio. **Decidido em 09/12/2026: aprovado.** |

Fica fora desta especificação o **saldo atual** das contas (decisão 3 do ADR): falta confirmar se o registro manual existente basta ou se precisa de um campo de saldo manual.
