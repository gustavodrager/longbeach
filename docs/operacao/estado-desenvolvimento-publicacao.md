# Estado de desenvolvimento e publicação

Estado conferido em 02/12/2026 (Brasília). O estado Git e a implantação são independentes.

## Fonte de trabalho

- Repositório: https://github.com/gustavodrager/longbeach
- Checkout principal: `/Users/gustavo-drager/Works/LongBeach/longbeach-os`.
- Branch de integração: `main`. Criar branches de trabalho neste checkout.
- Frontend: `frontend/`. Backend, solução e SDK: `backend/`.
- `arquivo/` guarda bundles, patches e inventários históricos; não é destino de atualizações. O alias `work/` foi retirado em 03/12/2026 ([registro](consolidacao-2026-10-26.md#atualização--03122026)).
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
| Banco | PostgreSQL 18 na VM, schema 37 aplicado e conferido em 02/12 |

## Publicação concluída

Fonte publicada de API e interface: `f7536495f4f82530384502e7cbb0e8ce0eaf3bad` (PR #105, captura de NF-e pela SEFAZ, **desligada**; PR #106, contrato do schema 37; PR #104, simplificação da gestão, publicado pela primeira vez).
CI: https://github.com/gustavodrager/longbeach/actions/runs/46957706643 · Release: https://github.com/gustavodrager/longbeach/actions/runs/46959105126

API e frontend publicados e verificados em 02/12/2026 (Brasília), com autorização do proprietário e aprovação de Production. Aplicada a migration `20261202140000_SefazDistribution` (schema 36 → 37) em transação única como `longbeach_migrator`, com a API e o bridge pausados de 17:38:02 a 17:39:30, após cópia privada do banco. O preflight da VM passou a exigir o schema 37 e, no `runtime.env`, só o `API_IMAGE` mudou. Postgres, Caddy e o contêiner do WhatsApp foram preservados. O [recibo desta release](release-sefaz-dfe-2026-12-02.json) registra os artefatos e as verificações. Os 114 arquivos públicos correspondem ao artefato; as rotas privadas testadas respondem 401 sem sessão. A interface autenticada não foi conferida e nenhum dado real foi gravado para testar.

A captura da SEFAZ não tem certificado nem configuração. A ativação é uma etapa separada, descrita em [notas-recebidas.md](notas-recebidas.md).

**Retorno:** a API anterior exige exatamente o schema 36 e não sobe sobre o 37. Prefira corrigir para a frente.

O commit `5602346` não foi publicado: o run 46945750655 falhou porque o contrato de schema ainda fixava 36. Toda migration nova precisa atualizar `deploy/api.Dockerfile`, `deploy/google/vm/runtime/preflight.py` e `test_preflight.py`; o CI agora roda esse teste.

A release anterior, de mensalistas simplificados (`db45713`, 01/12/2026), tem [recibo próprio](release-mensalistas-simples-2026-12-01.json).

Antes dela, a de exclusão de produtos do estoque (`0c8ce6f`, PR #100, 30/11/2026), tem recibo em `../evidencias/publicacao-exclusao-estoque-2026-11-30/0c8ce6f/` (ainda não copiado para esta pasta). Antes dessa, a do botão menos para atendentes, está em [release-menos-atendentes-2026-11-17.json](release-menos-atendentes-2026-11-17.json).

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
