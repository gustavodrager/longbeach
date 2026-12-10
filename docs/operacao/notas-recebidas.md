# Notas recebidas — importação de XML

Publicado em produção em 14/10/2026, commit `1a239e89ac10bcf85f085c5fe6a7b91d9a7672be`, sobre a versão financeira vigente. Decisão: [ADR-011](../adr/ADR-011-notas-recebidas.md).

## Uso

1. Em **Financeiro → Notas recebidas**, abra a caixa geral da Arena (`/notas-recebidas`). O endereço antigo `/bar/notas-recebidas` redireciona para a caixa geral.
2. Selecione o XML processado da NF-e fornecido pelo emitente (até 2 MiB). Como alternativa, use **Colar XML**, informe o nome original do anexo e cole seu conteúdo completo em UTF-8, sem reescrever campos. Declarações de outra codificação exigem selecionar o arquivo original. Confira o destinatário, fornecedor, itens e valores na prévia; a prévia não grava a nota. Alterar o conteúdo ou o nome descarta a prévia anterior.
3. Clique em **Salvar nota para conferência**. Os bytes enviados ficam preservados para consulta/download. A colagem gera esses bytes em UTF-8; para conservar a representação binária de um anexo com outra codificação, BOM ou quebras de linha específicas, use **Selecionar arquivo**. Reimportar o mesmo conteúdo não cria duplicata; outro conteúdo para a mesma chave é recusado.
4. Salve a finalidade: **Mercadorias do bar**, **Materiais de consumo**, **Equipamentos e patrimônio**, **Manutenção e melhorias**, **Outras compras e despesas** ou **Compra mista**. Toda nota nova começa **A classificar**. Filtre a lista por finalidade quando necessário. A classificação é auditada, pode ser corrigida antes de gerar uma compra e não altera o XML. Notas mistas permanecem para separação/conferência dos itens; não geram uma compra integral do bar.
5. Somente nas notas classificadas como mercadorias do bar, selecione o fornecedor existente ou identifique/cadastre pelo documento do emitente. Associe cada linha a um produto e informe a quantidade na unidade de compra do cadastro. Confira a conversão mostrada para o estoque e marque a confirmação.
6. **Criar compra conferida** cria uma compra com pagamento pendente, vinculada à nota. Abra a compra para informar o pagamento e registrar o recebimento pelo fluxo existente. Importar e gerar a compra não movimentam estoque nem registram pagamento.

A caixa geral exige `fiscal:invoices:manage` e primeiro acesso concluído. A permissão pertence por padrão à gestão (Owner, Administrator e Manager), sem ampliar o acesso dos perfis exclusivos do bar. Consultar opções e gerar uma compra do bar exige também `bar:purchases:manage`. Depois de atualizar o catálogo, renovar a sessão para obter as permissões atuais. O cadastro do fornecedor ganha CPF/CNPJ apenas após a conferência; documentos conflitantes são recusados.

## Escopo e limites

- NF-e modelo 55, XML `nfeProc` versão 4.00, com protocolo declarado de autorização (cStat 100/150). PDF/DANFE, NFC-e, NFS-e e XML de eventos não são suportados.
- O leitor confere estrutura necessária, chave, identidade, destinatário, ambiente e consistência dos valores. Não executa validação completa por XSD, verificação criptográfica da assinatura ou consulta do estado atual na SEFAZ. A tela informa isso explicitamente. Um protocolo escrito no arquivo não prova autenticidade nem ausência de cancelamento posterior.
- Composições fiscais não suportadas, divergências, notas especiais e notas com mais de 100 itens podem ser guardadas para consulta, mas não gerar compra neste fluxo. Notas com vários itens e frete/desconto ficam bloqueadas até existir rateio que preserve o valor por item.
- Cada linha precisa corresponder a um produto distinto que controle estoque, ativo e com a mesma versão apresentada na conferência. Se o cadastro mudar, recarregue a página. Não há correspondência automática por nome/código nem cadastro automático de produtos.
- Equipamentos, materiais, manutenção e demais despesas podem ter suas NF-e importadas e classificadas nesta caixa geral. Seus lançamentos financeiros, entradas de materiais e registros patrimoniais seguem os controles correspondentes, ainda sem geração automática a partir da nota. NFS-e de serviços exige outro leitor/conector; não confundir finalidade de compra com modelo fiscal do documento.
- Esta entrega não consulta a SEFAZ, não envia manifestação do destinatário e não configura certificado. Captura automática e acompanhamento de cancelamentos serão uma etapa posterior.

## Compras já registradas manualmente

Salvar um XML importa somente a nota para conferência: não recebe mercadorias, registra pagamento nem vincula automaticamente uma compra manual. Se a compra já existe com a chave da NF-e como documento, preserve esse registro e não use **Criar compra conferida** para gerar outro. A proteção de duplicidade também considera compras canceladas. Não troque a referência para contornar essa proteção.

A associação manual entre uma nota importada e uma compra já existente não faz parte deste fluxo. Registre a conferência e preserve os identificadores no controle operacional. A ação de reabertura de compra cancelada está descrita em [Compras rastreáveis](compras-rastreaveis.md).

## Configuração e publicação

`Fiscal__RecipientCnpj=52247131000171` e `Fiscal__Environment=1` são os valores de operação para a Arena (já definidos em appsettings). Ambiente 2 é exclusivo de homologação, com banco separado. Não misturar documentos de teste com compras reais. O XML precisa corresponder ao ambiente configurado.

Aplicar `20261014113613_ReceivedInvoices` pelo job único de pré-publicação, após backup. A migration consolidada cria `received_invoices`, documento opcional único dos fornecedores, finalidade, versão de conferência e proteção de imutabilidade. As migrations locais anteriores de notas não foram publicadas e não fazem parte desta entrega. A base é a versão financeira vigente, sem a alteração local de estoque de materiais. Reclassificação após vínculo com compra é bloqueada.

Os XMLs ficam em `bytea` no PostgreSQL, junto do resumo em `jsonb`, hash SHA-256, autor e vínculo de compra. Incluir esse conteúdo nos backups e no controle de acesso ao banco. A auditoria da nota guarda identificadores/hash e vínculo, sem XML ou detalhes dos itens.

Rollback preferencial: reverter o artefato da aplicação e manter a migration aditiva e os documentos. Não executar `Down` em uma base com notas reais: ele remove a tabela e seus arquivos. Antes de qualquer remoção, preservar backup verificável e decidir a retenção.

## Verificação executada

- 18 testes unitários do leitor e 26 testes de integração de notas, autorização e compras passaram em PostgreSQL descartável.
- 23 testes da interface passaram; compilação TypeScript e build de produção concluídos.
- A identificação do autor na auditoria aceita o claim `sub` utilizado pela autenticação vigente.
- Backup de produção anterior à publicação foi baixado e conferido por SHA-256; os dados permanecem fora do repositório.

## Captura automática pela SEFAZ (Distribuição DF-e)

Decisão: [ADR-025](../adr/ADR-025-captura-sefaz-dfe.md). Ligada em produção em 03/12/2026 ([recibo](release-sefaz-ativacao-2026-12-03.json)), com a Ciência automática desligada. Sem configuração, a API sobe normalmente e o quadro "Captura automática pela SEFAZ" da tela informa "Desligada".

### Como funciona

1. O servidor consulta a SEFAZ pelo NSU e grava os documentos emitidos para o CNPJ da Arena. Entre consultas há no mínimo 61 minutos, e o botão **Buscar notas agora** respeita esse intervalo. Na versão publicada em 02/12/2026, a consulta automática ocorre na prática a cada duas horas: o temporizador de 61 minutos começa antes da primeira consulta, e o intervalo exigido conta a partir do fim dela, de modo que um disparo sim, outro não, chega cedo e é ignorado.
2. XML completo vira nota **A classificar** na caixa, com o mesmo fluxo da importação manual: finalidade, compra do bar conferida e recebimento no estoque.
3. Resumo aparece em **Notas aguardando o XML completo**. **Pedir XML completo** envia a Ciência da Operação (210210) e busca o XML pela chave. A ciência não confirma a compra.
4. Uma importação manual anterior da mesma chave prevalece. O documento da SEFAZ é vinculado a ela.

### Ativação (operação controlada, com autorização do proprietário)

1. Confirmar que a migration `20261202140000_SefazDistribution` está aplicada. Em produção, foi aplicada em 02/12/2026 ([recibo](release-sefaz-dfe-2026-12-02.json)); não repetir.
2. Instalar na VM a materialização descrita em [Captura SEFAZ no runtime da VM](../../deploy/google/vm/runtime/README.md#captura-sefaz-opcional-na-mesma-vm). Sem manifesto, ela só cria o diretório vazio e a captura continua desligada.
3. Criar dois segredos exclusivos no Secret Manager de produção (`longbeach-sefaz-a1-pfx` e `longbeach-sefaz-a1-password`) e gravar o `.pfx` e a senha a partir do computador do responsável, com `GCP_ENVIRONMENT=production GCP_PROJECT_ID=parsero-prod-20261022 bash deploy/google/upload-secret.sh SEGREDO ARQUIVO --apply` (o arquivo não é executável; sem `--apply`, o script só mostra o comando). Nunca enviar o certificado ou a senha por chat, e-mail ou repositório. O arquivo da senha precisa ser criado sem que ela apareça no histórico do terminal, e apagado depois do envio:

   ```sh
   chmod 600 certificado.pfx   # o envio recusa arquivo legível por outros
   umask 077; IFS= read -rs 'P?Senha do certificado: '; printf '%s' "$P" > senha-sefaz; unset P   # zsh
   openssl pkcs12 -in certificado.pfx -passin file:senha-sefaz -nokeys -clcerts | openssl x509 -noout -subject -enddate
   ```

   A última linha prova que a senha gravada abre o arquivo e mostra CNPJ e validade (no OpenSSL 3, acrescentar `-legacy` se o algoritmo for recusado). **Anotar a validade: a tela não a mostra nem avisa antes do vencimento.**

4. Dar à conta de serviço da VM `roles/secretmanager.secretAccessor` somente nesses dois segredos. Essa permissão fica fora do Terraform.
5. Gravar o manifesto com `enabled=false`, aplicar e conferir. Essa etapa prova o acesso aos segredos, a montagem e a configuração, mas a API não abre o certificado com a captura desligada. Só então mudar para `enabled=true` e aplicar de novo. Manter `autoAcknowledge=false` até a decisão com a contabilidade; o script recusa outro valor.
6. Conferir na tela a primeira consulta e a situação; é a primeira vez que a API abre o certificado. `SEFAZ_NETWORK` indica falha de rede ou de TLS. Em 03/12/2026, os dois endereços usavam autoridades públicas (GlobalSign e Let's Encrypt), não ICP-Brasil, e nenhuma raiz extra foi necessária. Conferir a cadeia apresentada antes de instalar qualquer raiz, e nunca desligar a validação. Não repetir consultas manuais: o bloqueio por consumo indevido dura cerca de uma hora.
7. Registrar a ativação, o NSU inicial e os resultados no recibo da release.

Depois do primeiro documento gravado, o retorno da migration `20261202140000_SefazDistribution` fica bloqueado. Em produção, isso já ocorreu.

### Depois de reiniciar a VM

A captura é opcional na inicialização: se a materialização do certificado falhar, a API sobe com a SEFAZ desligada. Conferir se o quadro da tela mostra a última consulta (e não "Desligada") e se `systemctl --failed` não lista `longbeach-sefaz-secrets.service`. Esse caminho ainda não foi exercitado por uma reinicialização em produção.

### Vencimento do certificado

O certificado em uso vence em **16/03/2027, 15:00** (Brasília). A tela não avisa, e depois do vencimento a captura para.

| Quando | O que fazer |
|---|---|
| Até 01/02/2027 | O proprietário pede o certificado A1 novo da empresa à certificadora ou ao contador. |
| Até 01/03/2027 | Trocar o certificado em produção, pelos passos abaixo. |
| 08/03/2027 | Última conferência: a tela precisa mostrar consulta recente feita com o certificado novo. |

Troca, com autorização do proprietário:

1. Conferir a validade e o CNPJ do arquivo novo com o comando `openssl` do passo 3 da ativação.
2. Enviar o `.pfx` e a senha como **versões novas** dos segredos `longbeach-sefaz-a1-pfx` e `longbeach-sefaz-a1-password`, com `deploy/google/upload-secret.sh`. Apagar o arquivo da senha depois.
3. Em `/etc/longbeach/sefaz-bootstrap.json`, apontar `certificateVersion` e `passwordVersion` para os números novos. A permissão da conta da VM vale para o segredo inteiro, mas conferir se não há restrição por versão.
4. Aplicar com `systemctl start longbeach-sefaz-secrets.service` e recriar somente a API, conforme [o runbook da VM](../../deploy/google/vm/runtime/README.md#captura-sefaz-opcional-na-mesma-vm). Não usar `systemctl restart longbeach-runtime`.
5. Conferir na tela a consulta seguinte. Retorno: voltar os dois números no manifesto enquanto o certificado antigo ainda valer.

### Desativar

Definir `"enabled": false` no manifesto, aplicar e recriar somente a API. Documentos, cursor e notas importadas permanecem. Não apagar o cursor: a SEFAZ entrega cada NSU uma única vez por consulta sequencial. Para também retirar o certificado do servidor, remover o manifesto e aplicar.

### Limites

- Só NF-e modelo 55 emitidas para o CNPJ. NFS-e não passa por este serviço.
- A SEFAZ guarda os documentos para distribuição por cerca de 90 dias. Notas mais antigas que isso precisam ser importadas manualmente.
- Manifestação conclusiva (confirmação, desconhecimento, operação não realizada) não é enviada pelo sistema.

## Publicação de 14/10/2026

- API: `9c3d890d-22d7-413f-95bd-70fd66841538`; web: `cac7a00c-dc05-40d8-9e9f-25ddb89391ad`; ambos concluídos com sucesso e healthchecks saudáveis.
- Migration consolidada aplicada pelo job de pré-publicação às 11:56 UTC.
- CI do commit publicado aprovado em PostgreSQL 17/18 e React/PWA: execução `38559047849`. Localmente, 293 testes unitários e 292 testes de integração passaram com avisos tratados como erros.
- Dependência transitiva System.Security.Cryptography.Pkcs fixada em 9.0.21 conforme a correção de segurança da Microsoft, sem suprimir auditoria.
- Duas notas reais recebidas pelo e-mail corporativo foram importadas pela interface autenticada, com CNPJ conferido. Permanecem a classificar; nenhuma compra, entrada de estoque ou pagamento foi criado. Arquivos, valores e evidências ficam fora do Git.
- Backup anterior à publicação baixado, hash conferido e restauração completa validada em PostgreSQL 18 isolado.
- Configuração Railway atualizada por pull e plan sem diferenças, com segredos preservados.
- Navegadores com a versão antiga do PWA podem precisar fechar as abas da aplicação e reabrir para ativar a atualização pendente.
