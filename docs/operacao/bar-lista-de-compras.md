# Bar · Lista de compras

Em `/bar/lista-de-compras` (no menu **Mais** do Bar) a equipe anota o que precisa comprar ou o serviço que precisa ser feito. É um lembrete: não movimenta estoque, caixa nem financeiro, e não se confunde com `/bar/compras`, que registra as compras da gestão.

- Quem usa: qualquer pessoa com algum menu do Bar. Não há menu próprio em Equipe, para não alterar os tipos de acesso gravados (uma versão anterior da API recusaria um menu desconhecido).
- Cada pedido tem tipo (compra ou serviço), descrição, detalhes opcionais e marca de urgente. Urgentes aparecem primeiro, depois os mais antigos.
- Concluir, remover e reabrir registram quem fez e quando. Nada é apagado; a lista mostra os 30 concluídos mais recentes.
- Não há aviso automático: a gestão consulta a página.

## Publicação

A migration `BarShoppingList` cria a tabela `bar_shopping_items` e precisa ser aplicada pelo job controlado antes da API nova. A reversão da migration é recusada enquanto houver registros; Voltar apenas a API **não** é uma opção: o preflight da VM exige o schema exato (39), então a API anterior não sobe sobre ele. Em caso de problema, corrigir para a frente.
