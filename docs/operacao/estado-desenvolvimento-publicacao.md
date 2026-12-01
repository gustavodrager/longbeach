# Estado de desenvolvimento e publicação

Estado conferido em 17/11/2026 (Brasília). O estado Git e a implantação são independentes.

## Fonte de trabalho

- Repositório: https://github.com/gustavodrager/longbeach
- Checkout principal: `/Users/gustavo-drager/Works/LongBeach/longbeach-os`.
- Branch de integração: `main`. Criar branches de trabalho neste checkout.
- Frontend: `frontend/`. Backend, solução e SDK: `backend/`.
- `arquivo/` e seu alias `work/` preservam bases históricas; não são destinos de atualizações.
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
| Banco | PostgreSQL 18 na VM, schema 36 observado em 12/11 |

## Publicação concluída

Fonte publicada de API e interface: `db4571337292a5eb6c95cf2b8299a53cb70d0684` (PR #101, mensalistas simplificados; PR #102, CI do backend em 4 partes com reaproveitamento na release).
CI: https://github.com/gustavodrager/longbeach/actions/runs/46673867187 · Release: https://github.com/gustavodrager/longbeach/actions/runs/46675397034

API e frontend publicados e verificados em 01/12/2026 (Brasília), depois da autorização explícita do proprietário e da aprovação de Production. A API foi promovida por digest antes da interface. O acesso à VM usa `gcloud compute ssh --tunnel-through-iap`. Como na release de 30/11, só o `API_IMAGE` do `runtime.env` foi trocado, por decisão do proprietário; o `bootstrap.json` mantém o pin histórico. O [recibo desta release](release-mensalistas-simples-2026-12-01.json) registra os artefatos e as verificações. Os 112 arquivos públicos correspondem ao artefato aprovado. PostgreSQL, Caddy e WhatsApp mantiveram os mesmos containers, e as configurações privadas foram preservadas. Nenhuma migration foi aplicada; schema 36 mantido. A imagem do WhatsApp não foi promovida.

Validação oficial: 793 testes unitários, 795 de integração (em 4 partes) e 1616 de frontend aprovados, além do gate do WhatsApp. A API está saudável. As rotas privadas, inclusive a prévia mensal dos mensalistas, rejeitam acesso anônimo com HTTP 401. Nenhum dado real foi gravado para testar produção, e a interface autenticada não foi conferida.

O environment Production permite `main` e mantém aprovação obrigatória. `release-images.yml` publica imagens OCI; ele **não faz deploy** da VM ou do Firebase. Antes de publicar, reaproveita o CI aprovado na `main` para o mesmo commit; sem esse CI, executa o quality gate completo. A implantação promove os artefatos aprovados por digest. Não confundir sucesso de merge ou build com atualização de produção.

A release anterior, de exclusão de produtos do estoque (`0c8ce6f`, PR #100, 30/11/2026), tem recibo em `../evidencias/publicacao-exclusao-estoque-2026-11-30/0c8ce6f/` (ainda não copiado para esta pasta). A anterior a ela, do botão menos para atendentes, está em [release-menos-atendentes-2026-11-17.json](release-menos-atendentes-2026-11-17.json).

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
