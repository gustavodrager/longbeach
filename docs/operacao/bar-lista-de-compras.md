# Bar · Lista de compras

Em `/bar/lista-de-compras` (no menu **Mais** do Bar) a equipe anota o que precisa comprar ou o serviço que precisa ser feito. É um lembrete: não movimenta estoque, caixa nem financeiro, e não se confunde com `/bar/compras`, que registra as compras da gestão.

- Quem usa: toda a equipe (Gestor e Operação), seja qual for o tipo de acesso e os menus marcados; o item aparece em Bar → Lista de compras. Professores e clientes não têm acesso. Não há menu próprio em Equipe, para não alterar os tipos de acesso gravados (uma versão anterior da API recusaria um menu desconhecido).
- Cada pedido tem tipo (compra ou serviço), descrição, detalhes opcionais e marca de urgente. Urgentes aparecem primeiro, depois os mais antigos.
- Concluir, remover e reabrir registram quem fez e quando. Nada é apagado; a lista mostra os 30 concluídos mais recentes.
- Não há aviso automático: a gestão consulta a página.

## Publicação

Publicada em 06/12/2026 com a migration `BarShoppingList` (schema 39); ver o [recibo](release-lista-compras-2026-12-06.json). A reversão da migration é recusada enquanto houver registros. Voltar apenas a API **não** é uma opção: o preflight da VM exige o schema exato, então a API anterior não sobe sobre ele. Em caso de problema, corrigir para a frente.
