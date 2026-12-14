# Estado de desenvolvimento e publicação

Estado conferido em 10/12/2026 (Brasília). O estado Git e a implantação são independentes.

## Fonte de trabalho

- Repositório: https://github.com/gustavodrager/longbeach
- Checkout principal: `/Users/gustavo-drager/Works/LongBeach/longbeach-os`.
- Branch de integração: `main`. Criar branches de trabalho neste checkout.
- Frontend: `frontend/`. Backend, solução e SDK: `backend/`.
- `arquivo/` guarda bundles, patches e inventários históricos; não é destino de atualizações. O alias `work/` foi apagado em 03/12/2026 ([registro](consolidacao-2026-10-26.md#atualização--03122026)).
- Configuração privada e backups: `../dados-locais/`. Evidências operacionais: `../evidencias/`.

A revisão #78 integrou a exclusão de turmas com histórico (`24ca888`). A revisão #79 integrou o CI somente PostgreSQL 18 (`d149a82`). O checkout principal foi sincronizado com a main remota. A alteração local anterior em `release-google-vm.json` foi preservada em cópia, patch e stash `preservacao-release-google-vm-20261112`; não deve ser reaplicada como se identificasse a produção atual.

## Destinos existentes

| Componente | Destino |
| --- | --- |
| Projeto Google | `parsero-prod-20261022`, conta operacional Parsero |
| API | VM `longbeach-economy`, zona `southamerica-east1-a` |
| API pública | https://api.longbeach.quebranunca.com.br |
| Frontend | Firebase Hosting, site `parsero-prod-20261022` |
| Site público | https://longbeach.quebranunca.com.br |
| Banco | PostgreSQL 18 na VM, schema 40, conferido em 10/12 |

## Publicação concluída

**Mais recente (14/12/2026):** API e site no commit `9ec2e7254cb6b89b50e946aaee791f45eea44a8f` (PR #176: botão "Adicionar valor" na tela de venda da comanda e resumo do turno sem valores para o perfil do Bar; schema 40). Recibo: `release-bar-valor-e-resumo-2026-12-14.json`.

Antes, no mesmo dia: somente a API no commit `65a98878793e9861ff97ab466321b0b1e5a6d736` (PR #174: os tipos de acesso deixam de listar as áreas retiradas; schema 40). Recibo: `release-tipos-de-acesso-2026-12-14.json`.

Antes, no mesmo dia: API e site no commit `cc75af542d47c6dd0d87952a46c1f3431dc9b2f1` (PRs #168 e #172: retirada das áreas sem uso, [ADR-030](../adr/ADR-030-simplificacao-do-produto.md); schema 40). O release de imagens deixou de montar o transporte do WhatsApp e o CI não tem mais o job Go. Recibos: `release-simplificacao-2026-12-14.json` e, antes dele, `release-sem-cardapio-2026-12-14.json` (PR #166, `23e55e0`).

Antes, no mesmo dia: API e site no commit `a199687207163d4befa573ad46da8ff7586c4bb4` (PR #164: excluir um mês do controle mensal e começar um mês em branco; PR #165: checklist diário do Bar; schema 40). O controle de setembro de 2026 foi excluído a pedido do proprietário, com cópia nas evidências privadas. Recibo: `release-checklist-e-excluir-mes-2026-12-14.json`.

Antes, no mesmo dia: API e site no commit `c6175f798c2353cf02b26849ad25115c79c8adf4` (PR #162: dois professores por turma e limite opcional de alunos; schema 40). Antes, no mesmo dia, o site recebeu o resumo financeiro da Visão geral (PR #161, `7238255`). Recibos: `release-turmas-dois-professores-2026-12-14.json` e `release-resumo-financeiro-2026-12-14.json`.

**Anterior (13/12/2026):** somente o site, no commit `acb1ce82a7195e7f5126249e619168f54c6a2d85` (PR #159: primeiro lote de UX). A API segue no commit `43fe45b`. Release: https://github.com/gustavodrager/longbeach/actions/runs/49196920054 · Recibo: `release-ux-primeiro-lote-2026-12-13.json`.

**Anterior (13/12/2026):** somente o site, no commit `9ce386c5d540d18e6f16413aeae7ab6df0c45144` (PR #157: marca oficial da Long Beach Arena). A API segue no commit `43fe45b`. Release: https://github.com/gustavodrager/longbeach/actions/runs/49193207132 · Recibo: `release-logo-marca-oficial-2026-12-13.json`.

**Anterior (13/12/2026):** somente o site, no commit `c2ed9fdc2d1e70eaacf6ae2bfb74d0eb7d93294b` (PR #155: na Visão geral, os investimentos dos sócios ficam no fim, antes dos pontos para conferir). A API segue no commit `43fe45b`. Release: https://github.com/gustavodrager/longbeach/actions/runs/49175919779 · Recibo: `release-visao-geral-investimentos-2026-12-13.json`.

**Anterior (13/12/2026):** somente o site, no commit `d66f0b37606067582b70a1862b2566a27f63cbd2` (PR #153: na Visão geral, um mês sem mensalidades lançadas é informado como tal). A API segue no commit `43fe45b`. Release: https://github.com/gustavodrager/longbeach/actions/runs/49109570227 · Recibo: `release-visao-geral-sem-cobranca-2026-12-13.json`.

**Anterior (12/12/2026):** somente o site, no commit `a070ce19fe6a39b6aa342b6679d0a184e968305b` (PR #151: mensalidades de aulas e mensalistas na Visão geral). Recibo: `release-visao-geral-2026-12-12.json`.

Antes, em 11/12/2026: somente o site, no commit `228b4cea51a47ab9a16d00c65bb856257469f833` (PR #149: menu sem WhatsApp e sem Recebimentos). A API segue no commit `43fe45b`. Release: https://github.com/gustavodrager/longbeach/actions/runs/48815150931 · Recibo: `release-menu-2026-12-11.json`.

Antes, em 11/12/2026: somente o site, no commit `d945fb79d5b8d00504deb63833d44bf4dcac4e22` (PR #146: o app procura versão nova ao voltar para a tela). A API segue no commit `43fe45b`. Release: https://github.com/gustavodrager/longbeach/actions/runs/48707280731 · Recibo: `release-atualizacao-app-2026-12-11.json`.

Antes, em 10/12/2026 (fim da tarde): API e site no commit `43fe45b4994a78f919c8a05964e50fb65acbc358` (PR #144: cobrança em aberto no portal do cliente), sem migration (schema 40). Release: https://github.com/gustavodrager/longbeach/actions/runs/48648180396 · Recibo: `release-portal-cobrancas-2026-12-10.json`. Em seguida o [bridge do WhatsApp foi desligado](recibo-desligamento-whatsapp-2026-12-10.md), preservando sessão e histórico.

Antes, no mesmo dia: API e site no commit `530ad5dc50844da784070a17acaaf582f071a2b7` (PRs #139 a #142: registrar recebimento, tela A receber, recebimento pelo atendente e mensalidade no diário), sem migration (schema 40). Release: https://github.com/gustavodrager/longbeach/actions/runs/48613121676 · Recibo: `release-telas-recebimento-2026-12-10.json`. Para o atendente usar a tela, o dono precisa marcar "A receber da arena" e "Alterar" no tipo Atendente, em Equipe.

Antes, em 09/12/2026 (tarde): somente a API, no commit `b5c346a9997a06ede4002b774164f5540e2a0404` (PR #137, pré-requisitos das telas pós-remoção: auditoria financeira com valores, guarda de valor no portal e data de São Paulo), sem migration (schema 40). O site segue no commit `942e5e3`. Release: https://github.com/gustavodrager/longbeach/actions/runs/48379707094 · Recibo: `release-prerequisitos-telas-2026-12-09.json`. A decisão de remover as integrações está no [ADR-029](../adr/ADR-029-remocao-integracoes-bancarias-e-mensageria.md); a primeira etapa foi conferida em 10/12 ([recibo](recibo-remocao-pr1-2026-12-10.md)) e, depois da conferência, só o bridge do WhatsApp foi desligado. Nenhum código nem dado foi removido.

Antes, em 09/12/2026 (manhã): API e site no commit `942e5e359f1ce81f56fe66e348bec5e1378a2976` (PR #133, clientes pendentes e importação de contatos), com a migration `20261209120000_CustomerLeadStatus` (schema 40). Release: https://github.com/gustavodrager/longbeach/actions/runs/48303688875 · Recibo: `release-clientes-pendentes-2026-12-09.json`. Os parágrafos abaixo são o histórico anterior.

Antes, em 08/12/2026: site no commit `6894b82047ede8d227d9717b49d27c7355b7e9e9` (PR #131, lista de compras no menu superior do Bar); somente o site foi publicado e a API segue em `37880fc` (schema 39). Release: https://github.com/gustavodrager/longbeach/actions/runs/48202884808 · Recibo: `release-menu-lista-compras-2026-12-08.json`.

Antes, em 08/12/2026: API e site no commit `37880fc43ab840ccc3188eef2bdcaba121680df4` (PR #129, donos movimentam o caixa do Bar aberto por outra pessoa), sem migration (schema 39). Release: https://github.com/gustavodrager/longbeach/actions/runs/48196504082 · Recibo: `release-caixa-donos-2026-12-08.json`.

Antes, em 08/12/2026: API e site no commit `4a3514d2a3d3b37dc16b27d253bbd8fd07e6159a` (PR #127, manutenção dos registros de investimentos), sem migration (schema 39). Release: https://github.com/gustavodrager/longbeach/actions/runs/48182583707 · Recibo: `release-manutencao-investimentos-2026-12-08.json`.

Antes, em 08/12/2026: site no commit `512065edefb0986696475a3c7beb9e1b5eb86439` (PR #125, novo resumo dos investimentos dos sócios); somente o site foi publicado e a API segue em `f962a95` (schema 39). Release: https://github.com/gustavodrager/longbeach/actions/runs/48164294740 · Recibo: `release-investimentos-visual-2026-12-08.json`.

Antes, em 08/12/2026: API e interface no commit `f962a952ef3f3560e82e54f4dd4972e69ff273d8` (PR #123, investimentos dos sócios; inclui o PR #120, abertura de mês novo no controle mensal), sem migration (schema 39). Release: https://github.com/gustavodrager/longbeach/actions/runs/48143065666 · Recibo: `release-investimentos-socios-2026-12-08.json`.

Fonte publicada de API e interface: `7ba0b27f3b23ca4b1ff726f8536e38c98449d416` (PR #112: histórico da comanda, botão para repetir produto e lista de compras do Bar). Foram publicados pela primeira vez, no mesmo commit, o PR #110 (menu Financeiro) e o PR #111 (atendimento assistido no WhatsApp, **desligado**).
CI: https://github.com/gustavodrager/longbeach/actions/runs/47600783096 · Release: https://github.com/gustavodrager/longbeach/actions/runs/47601524929

API e frontend publicados e verificados em 06/12/2026 (Brasília), com autorização do proprietário e aprovação de Production. Aplicadas as migrations `20261203171950_MessagingAiReplies` e `20261205113256_BarShoppingList` (schema 37 → 39) em transação única como `longbeach_migrator`, com a API e o bridge pausados de 00:11:18 a 00:12:47, após cópia privada do banco. O preflight da VM passou a exigir o schema 39 e, no `runtime.env`, só o `API_IMAGE` mudou. Postgres, Caddy, o contêiner do WhatsApp, a configuração privada e o certificado da SEFAZ foram preservados. Mensagens e IA continuam desligadas. O [recibo desta release](release-lista-compras-2026-12-06.json) registra os artefatos e as verificações. Os 116 arquivos públicos correspondem ao artefato; as rotas privadas testadas respondem 401 sem sessão. A interface autenticada não foi conferida e nenhum dado foi gravado para testar.

**Retorno:** a API anterior exige exatamente o schema 37 e não sobe sobre o 39. Prefira corrigir para a frente.

A captura da SEFAZ foi publicada desligada e **ligada em 03/12/2026**, sem trocar imagens nem o banco ([recibo da ativação](release-sefaz-ativacao-2026-12-03.json), operação em [notas-recebidas.md](notas-recebidas.md)). O certificado A1 vence em 16/03/2027.

Toda migration nova precisa atualizar `deploy/api.Dockerfile`, `deploy/google/vm/runtime/preflight.py` e `test_preflight.py`; o CI roda esse teste.

Em seguida, ainda em 06/12/2026, o commit `92ddb2ea1ba6b1cb25277d5b89c2f7365e9b01df` (PR #114) liberou a lista de compras para toda a equipe, sem migration: só o `API_IMAGE` e o site mudaram, com o schema em 39 e a imagem anterior preservada na VM (retorno possível). CI: https://github.com/gustavodrager/longbeach/actions/runs/47704329987 · Release: https://github.com/gustavodrager/longbeach/actions/runs/47705250079 · [recibo](release-lista-compras-equipe-2026-12-06.json).

Em 07/12/2026, o commit `32cf7cbddd2bb11bcba609dbcfc4a236dbaad04e` (PR #116) colocou o resumo do Bar no topo da Visão geral dos donos. Mudança somente de frontend: só o site (Firebase Hosting) foi publicado; API, VM e banco não foram alterados e o schema segue em 39. Release: https://github.com/gustavodrager/longbeach/actions/runs/47741804902 · Recibo: `release-resumo-bar-2026-12-07.json`. Retorno: republicar a versão anterior do Hosting.

Ainda em 07/12/2026, o commit `6e5c0bdd1f4937a84dadfe1c9791442a192b793b` (PR #118) acrescentou o consumo do mês vigente e do anterior ao resumo do Bar, também somente no site (schema 39). Release: https://github.com/gustavodrager/longbeach/actions/runs/47834369385 · Recibo: `release-consumo-mensal-2026-12-07.json`.

Por fim, em 07/12/2026, o commit `fdc37fde1154fb25ec095336045042857e20fdb1` (PR #121) retirou o card de pedidos aguardando equipe da Visão geral e do Resumo do bar, somente no site (schema 39). Release: https://github.com/gustavodrager/longbeach/actions/runs/47849202833 · Recibo: `release-sem-card-pedidos-2026-12-07.json`.

A release da captura SEFAZ (`f753649`, 02/12/2026), tem [recibo próprio](release-sefaz-dfe-2026-12-02.json); a ativação da captura veio depois, conforme [notas-recebidas.md](notas-recebidas.md).

Antes dela, a de mensalistas simplificados (`db45713`, 01/12/2026), tem [recibo próprio](release-mensalistas-simples-2026-12-01.json).

Antes ainda, a de exclusão de produtos do estoque (`0c8ce6f`, PR #100, 30/11/2026), tem recibo em `../evidencias/publicacao-exclusao-estoque-2026-11-30/0c8ce6f/` (ainda não copiado para esta pasta). Antes dessa, a do botão menos para atendentes, está em [release-menos-atendentes-2026-11-17.json](release-menos-atendentes-2026-11-17.json).

## Ferramenta Google Cloud local

O Google Cloud SDK 593.0.0 foi recuperado da distribuição oficial para `../dados-locais/ferramentas/google-cloud-sdk/`. Os caminhos antigos em `/private/tmp/*release*-tools/` deixaram de existir e não devem ser tratados como instalação permanente. A instalação não contém credenciais nem pertence ao Git da aplicação. Usar a conta operacional Parsero explicitamente; preservar as credenciais individuais existentes.

## Procedimento para próximas conversas

1. Ler este documento e `AGENTS.md`, conferir `git status`, remotes, branch e SHA antes de editar.
2. Preservar alterações locais antes de trocar branch; executar `git fetch origin` e comparar com `origin/main`.
3. Integrar a mudança revisada na main e fixar o SHA que será publicado.
4. Executar `release-images.yml` em main/Production e cumprir a aprovação existente.
5. Conferir VM/Firebase ao vivo; promover API e depois frontend preservando configuração, banco e integrações. Mudança de schema exige revisão própria.
6. Registrar SHA, run, digests, versão Firebase, validações e limitações. Atualizar este índice para apontar ao recibo final.

Os documentos antigos de Railway, Cloud Run/Cloud SQL e os manifestos de outubro são históricos. Não reaplicar infraestrutura antiga para publicar uma atualização normal.

## CI

O job de backend do `ci.yml` roda em quatro partes paralelas (`matrix.shard`), cada uma com seu próprio PostgreSQL. `.github/scripts/test_shard.py` divide os testes de integração por classe, equilibrando a quantidade de testes; dentro de cada parte eles continuam sequenciais (`DisableTestParallelization`). A parte 1 também roda os testes unitários e as verificações de migrations, auditoria operacional e restauração. A coleta de cobertura foi retirada por não ser consumida.
