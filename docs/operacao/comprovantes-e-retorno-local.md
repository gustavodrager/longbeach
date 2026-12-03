# Comprovantes e retorno local

> **Atualização de 03/12/2026:** o retorno local de `outputs/` descrito neste guia está bloqueado. Veja [Restaurar somente o caminho local](#restaurar-somente-o-caminho-local). O alias `outputs/` não mudou.

## Referência atual — 04/11/2026

Após a publicação dos acessos da equipe, a árvore voltou ao alias `outputs -> evidencias/outputs` pelo procedimento oficial, com plano novo, ausência de gravadores conferida e rename exclusivo no mesmo volume. Os 7.159 arquivos, 1.079.014.692 bytes e 65 links foram preservados. A automação que utilizava a árvore estava pausada; nenhum serviço hospedado depende deste movimento local.

O recibo aplicável para um próximo retorno local é `arquivo/consolidacao-2026-10-26/suportes-execucao-20261104T204349Z-22444e0202.json`, SHA-256 `3c98f1680a40c67c6c90e16405f9445308f876543a98a7340548d1e76b13467b`. A prova e o plano atuais estão em `evidencias/equipe-acessos-2026-11-04/publicacao-b93c7bb/outputs-alias-completed.private.json` e `outputs-alias-reorganization-plan.private.json`.

Os recibos de 27/10 abaixo continuam como histórico, sem alterações. O retorno inicial desta sessão exigiu conferir o estado atual: os metadados do dispositivo mudaram e o monitor teve atualização legítima em 28/10. Nenhum inventário antigo foi editado ou forçado para passar. O novo recibo não renova autorizações de produção.

## Histórico de 27/10/2026

A migração Google Cloud foi aceita e concluída em 26/10/2026, com retirada da origem e da homologação e publicação posterior da aplicação consolidada. Em 27/10, o chat Google Cloud confirmou o encerramento e liberou o arquivamento local. A revisão não identificou helpers em execução, gravações abertas ou contêineres vinculados a outputs. Os handles do Docker encontrados eram somente de leitura.

## Organização concluída

- Diretório real: `LongBeach/evidencias/outputs/`.
- Alias histórico: `LongBeach/outputs -> evidencias/outputs`.
- O índice antigo `evidencias/operacoes-em-andamento -> ../outputs` continua funcionando para consulta.
- Novas evidências usam outras pastas em `evidencias/`; preservar a árvore histórica sem novas gravações.

A árvore inteira foi movida por rename no mesmo volume: 7.159 arquivos, 1.079.013.826 bytes e 65 symlinks. A conferência comparou SHA-256 de todos os arquivos regulares, caminhos, proprietário/grupo, permissões, inodes, tamanhos, horários de modificação e alvos dos links. Os comprovantes, planos, dumps, checkpoints, intenções e falhas intermediárias permaneceram intactos. Não houve cópia adicional dos dados nem chamada à nuvem.

O movimento foi revertido em ensaio local: outputs voltou como diretório real no caminho original, com integridade conferida e caminhos canônicos aprovados. Depois, a organização foi repetida para o destino final. Nenhum helper operacional da migração foi importado ou executado no ensaio.

## Registros da conferência

Em `LongBeach/arquivo/consolidacao-2026-10-26/`:

- `suportes-execucao-20261027T121710Z-a88a00cef9.json`: movimento do ensaio e sua reversão, status `rolled_back`.
- `suportes-execucao-20261027T121733Z-61cd6d24fe.json`: recibo final, status `completed`, com inventário e hashes para retorno.
- `fechamento-outputs-2026-10-27/`: liberação coordenada, revisão de recuperação/dependências, prova dos caminhos reais, seis testes de rename exclusivo e relatório final.

Esses registros são privados, fora da árvore movida, com permissão 0600 em diretório privado. O script de organização recusa atomicamente destinos existentes, inclusive diretórios vazios e links quebrados. Os seis testes isolados conferiram sucesso e recusa de sobrescrita antes do movimento real.

Os encerramentos operacionais prioritários, relativos a `evidencias/outputs/`, são:

- `google-vm-2026-10-26/private/final-retirement-final-validation.json`.
- `google-vm-2026-10-26/private/release-full-20261026/final-production-release-validation.json`.
- `google-vm-2026-10-26/private/release-full-20261026/root-release-checkpoint.json`.

O `root-safe-resume-checkpoint.json` preserva campos e próximos passos antigos, anteriores aos encerramentos. Consultar os registros finais posteriores; não corrigir o arquivo histórico ou repetir seus passos automaticamente.

## Restaurar somente o caminho local

**Bloqueado desde 03/12/2026.** O alias `work/` e as áreas em `arquivo/ambientes-anteriores/` foram apagados definitivamente e não podem ser restaurados ([registro](consolidacao-2026-10-26.md#atualização--03122026)). `organizar-suportes.py` exige que `work/` exista antes de qualquer ação, inclusive no dry-run: o primeiro comando abaixo, conferido em 03/12 sem `--apply`, encerra com `BLOQUEADO: Raiz LongBeach não reconhecida.` e não altera arquivos. O mesmo requisito vale para a reorganização com `--only outputs`.

Não recriar `work/` ou `arquivo/ambientes-anteriores/`, nem remover a conferência do script, apenas para fazê-lo passar. Retomar o procedimento exige revisão própria do script antes de qualquer movimento. O texto e os comandos abaixo ficam como registro do procedimento anterior.

O alias preserva consultas e referências comuns, mas não a execução canônica. Ferramentas como `source-freeze.py`, verificadores de retirada/permissões e promoção web exigem caminhos reais, profundidade fixa ou correspondência literal com recibos. Não remover essas guardas nem reescrever planos/hashes para adaptar o arquivo.

Antes de considerar uma dessas ferramentas, coordenar o uso da pasta e encerrar todos os gravadores locais. Conferir que o recibo abaixo ainda é o recibo final aplicável. A partir da pasta principal LongBeach, planejar a reversão:

```sh
python3 -B arquivo/consolidacao-2026-10-26/organizar-suportes.py --rollback /Users/gustavo-drager/Works/LongBeach/arquivo/consolidacao-2026-10-26/suportes-execucao-20261104T204349Z-22444e0202.json
```

Depois de conferir o plano e a ausência de gravadores, executar a mesma reversão:

```sh
python3 -B arquivo/consolidacao-2026-10-26/organizar-suportes.py --rollback /Users/gustavo-drager/Works/LongBeach/arquivo/consolidacao-2026-10-26/suportes-execucao-20261104T204349Z-22444e0202.json --apply --ack-quiescent
```

O procedimento confere todos os hashes/metadados, remove somente o alias esperado e devolve a árvore como `LongBeach/outputs`, diretório real. Não sobrescreve uma origem recriada. Se qualquer arquivo tiver mudado ou houver divergência, a reversão automática será recusada; preservar o estado e revisar as alterações antes de seguir. Não apagar arquivos, editar o inventário ou forçar a reversão para fazê-la passar.

Conferir novamente `outputs.resolve() == outputs`, os caminhos necessários, permissões e hashes antes de uma nova revisão operacional. Para organizar outra vez após o uso, executar o dry-run `--only outputs --compat-outputs`, coordenar a quiescência e só então aplicar; será criado outro recibo final, que deve substituir a referência deste guia. Restaurar o caminho não renova janelas, autenticação ou autorizações antigas.

## Recuperação atual de produção

O retorno do diretório local preserva o acesso às evidências. A produção opera na VM e não depende de outputs no Mac. A origem Cloud SQL/Run foi removida; recuperação exige reconstrução e restauração/reconciliação dos dados atuais, com nova revisão e autorização. Não executar o protocolo antigo de reabertura da origem ou reaplicar planos de retirada.

Usar o [runbook atual da VM](google-vm.md), o [registro da release atual](release-equipe-acessos-2026-11-04.json) e o [procedimento de backup/restauração](../../deploy/google/vm/backup/README.md). A release identifica a imagem vigente; o pin de bootstrap/Terraform preserva a preparação histórica. Manter API e workers parados no candidato, restaurar em diretório vazio, conferir replay, schema, dados, totais, sequências, permissões e sessão, reconciliar gravações recentes e só então revisar a retomada.

As raízes canônicas de infraestrutura são `deploy/google/vm/terraform`, `deploy/google/support/terraform` e `deploy/google/staging-retired/terraform`, cada uma com backend próprio. Não reaplicar `deploy/google/terraform`, raiz histórica que recriaria recursos retirados. Preservar projetos e buckets necessários aos backups nativos e ao GCS.

Em 03/12/2026, as áreas de `arquivo/ambientes-anteriores/` e o alias `work/` foram apagados definitivamente; helpers que dependam desses caminhos não os encontram. Para revisar o trabalho antigo, usar os bundles, patches e inventários de `arquivo/consolidacao-2026-10-26/`. Alguns helpers também dependem de Python/SDK externos e de autenticação temporária em `/private/tmp`; essas dependências não são garantidas pelo arquivo e precisam ser conferidas ou reconstituídas em uma operação futura. Renovar a autenticação oficial; não copiar credenciais temporárias como artefato de recuperação. A revisão privada lista os caminhos e contratos específicos.
