# ADR-030 — Retirada do que não é usado (telas, rotas e tarefas)

Data: 14/12/2026. Status: **aceito**. Complementa o [ADR-029](ADR-029-remocao-integracoes-bancarias-e-mensageria.md).

## Contexto

O proprietário pediu para simplificar o produto: primeiro o cardápio digital e, depois, os oito itens que uma conferência somente de leitura em produção mostrou sem uso (nenhum registro, função desligada ou quase sem uso).

## Decisão

Saem as telas, as rotas da API, as tarefas em segundo plano e os testes destas áreas:

1. Cardápio digital (editor, tela de apresentação e link do visitante).
2. Pedido do cliente pelo QR da comanda.
3. Cobrança online, assinaturas e webhooks de pagamento.
4. Coleta automática de extrato e Pix do C6.
5. WhatsApp e mensagens, inclusive o transporte em Go e sua imagem.
6. Fichas técnicas e a tela de vendas do fluxo antigo.
7. Portal do cliente e do aluno, solicitações, auto-cadastro e convites de acesso.
8. Projetos, manutenção e materiais.
9. Protótipo de demonstração.

## O que permanece

- **Nenhuma tabela ou dado é apagado e não há migration.** Entidades e mapeamentos continuam.
- Os tipos de acesso gravados não são alterados, para não bloquear contas. Os menus e ações das áreas retiradas são ignorados na leitura, não aparecem na edição e saem do registro quando o tipo for salvo. O seed do banco continua com a lista completa.
- Lógica interna ainda ligada à venda, ao estoque e ao financeiro continua no código, sem rota pública (comanda por token, venda do fluxo antigo, fichas, serviços de cobrança).
- Login da equipe, área do professor, mensalidades e recebimentos, importação de extratos, EDI PagBank, captura SEFAZ e notas recebidas.
- A infraestrutura da VM não foi alterada: o Compose e a unit do WhatsApp continuam instalados e desligados.

## Relação com o ADR-029

A decisão 4 do ADR-029 previa a tela de cobrança em aberto no portal do cliente, entregue em 10/12/2026. A instrução do proprietário de 14/12/2026 para retirar o portal prevalece; as demais telas de recebimento permanecem.

## Pendências do ADR-029 que não entraram aqui

EDI PagBank, saldo C6 importado, bootstrappers, apagar tabelas (etapa com dump e migration) e a limpeza manual na VM.

## Como voltar

Os dados estão intactos. Basta reverter o commit correspondente e publicar de novo.
