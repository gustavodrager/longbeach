# ADR-025 — Captura de NF-e pela Distribuição DF-e da SEFAZ

Status: proposto em 02/12/2026; código entregue desligado, aguardando a ativação controlada no servidor.

## Contexto

O [ADR-011](ADR-011-notas-recebidas.md) criou a caixa de notas recebidas, alimentada por XML enviado pela equipe, e previu um adaptador separado para a captura direta. As notas da Arena chegam hoje por e-mail, por foto ou não chegam, e as compras do bar dependem delas para entrar no estoque. O certificado digital A1 da Arena foi recebido em 02/12/2026.

## Decisão

Um coletor (`SefazDfeCollector`) consulta o serviço nacional `NFeDistribuicaoDFe` (NT 2014.002) com o certificado A1, pelo NSU, e grava cada documento distribuído, imutável, em `fiscal_dfe_documents`. O cursor, as tentativas e o intervalo exigido pela SEFAZ ficam em `fiscal_dfe_sync_state`, separados do documento original.

- **XML completo (`procNFe`)** entra na caixa de Notas recebidas pela mesma importação e validação da entrada manual (`ReceivedInvoicesService.Import`). A nota começa **A classificar**. Nenhuma compra, pagamento ou movimento de estoque é criado: esses passos continuam explícitos no fluxo existente.
- **Resumo (`resNFe`)** não é tratado como XML de itens. Aparece em "Notas aguardando o XML completo" com emitente, valor, data e situação.
- **Ciência da Operação (evento 210210)** é o evento neutro que libera o XML completo ao destinatário. Não confirma a operação. Ela é enviada pelo botão **Pedir XML completo**, com auditoria. O envio automático (`AutoAcknowledge`) existe, mas fica **desligado** até decisão da operação com a contabilidade. Confirmação, desconhecimento e operação não realizada (manifestação conclusiva) não são implementados.
- **Eventos (`resEvento`/`procEventoNFe`)**, como o cancelamento 110111, são guardados com chave e tipo para conferência. Não alteram notas já importadas.
- **Intervalo:** sem documentos novos (cStat 137) ou com `ultNSU = maxNSU`, a próxima consulta espera pelo menos 61 minutos. Com bloqueio por consumo indevido (656), espera 65 minutos. Falhas aumentam a espera até 6 horas. A consulta manual respeita o mesmo intervalo.
- **Segurança:** certificado e senha ficam somente no servidor, carregados sob demanda. O certificado é recusado se estiver vencido, sem chave privada ou de outro CNPJ. O TLS valida o nome do servidor sempre. Raízes ICP-Brasil podem ser informadas em PEM, se o sistema operacional não confiar na cadeia da SEFAZ. O ambiente fiscal precisa corresponder ao da aplicação: produção usa o ambiente 1, as demais usam o 2.

## Consequências

- Exige a migration aditiva `20261202140000_SefazDistribution` (schema 37), executada pelo job controlado de migrations. Nenhuma tabela existente é alterada.
- A ativação depende de configuração no servidor, descrita no [runbook de notas recebidas](../operacao/notas-recebidas.md). Certificado e senha ficam em dois segredos numerados do Secret Manager e são materializados em memória a cada inicialização por `sefaz-secrets.py`, que monta um diretório somente leitura no contêiner da API.
- A captura é opcional para a inicialização: se a materialização falhar, a API sobe com a SEFAZ desligada, em vez de ficar fora do ar. A falha aparece em `systemctl --failed` e na tela.
- Notas de serviço (NFS-e) não passam por este serviço e continuam fora do escopo.
- A aplicação permanece standalone: a SEFAZ é um serviço público externo, sem dependência de outro produto.
