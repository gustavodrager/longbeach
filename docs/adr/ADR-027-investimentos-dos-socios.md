# ADR-027 — Investimento do sócio separado do valor a devolver

Data: 08/12/2026. Implementação em código; publicação e carga dos dados são etapas separadas.

## Decisão

A tela Investimentos tratava toda compra paga por sócio como dívida da arena. Passam a existir dois tipos:

- **Investimento**: soma na parte do sócio e não gera dívida, despesa do mês nem pagamento. Fica em registro privado próprio (`partnerInvestments`), fora de `financeEntries`.
- **A devolver**: continua sendo a despesa paga por sócio do [ADR-013](ADR-013-despesas-pagamentos-e-reembolsos.md), com devolução parcial ou total.

Os totais por sócio mostram investido, a devolver e já devolvido. Um valor a devolver ainda sem pagamento e sem vínculo com compra do Bar pode passar para investimento; a obrigação original é encerrada e permanece no histórico. Para o caminho inverso, cancelar o investimento com motivo e registrar como A devolver.

## Acesso

A Visão geral dos donos mostra, só para leitura, o total acumulado por sócio e o valor a devolver.

A tela e `/api/v1/partner-investments` exigem a política de dono (ADR-024). As devoluções continuam visíveis em Despesas e pagamentos para quem opera o financeiro.

## Importação

Importar planilha lê um CSV com `id;data;tipo;descricao;valor;categoria;observacao`. Nada é salvo antes da conferência. O id de cada linha impede repetição, e linhas com data e valor iguais aos de outro registro ficam desmarcadas. Arquivos com dados reais não entram no Git.

## Publicação e retorno

Sem migration. Publicar a API antes da web. Registros existentes continuam como A devolver até os donos os reclassificarem. Uma API anterior ignora os investimentos, que permanecem no banco.
