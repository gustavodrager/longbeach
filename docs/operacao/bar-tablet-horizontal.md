# Bar em tablet horizontal

## Escopo

O contexto operacional é determinado pelas rotas `/atendimento` e `/bar`.
Gestores e atendentes usam a mesma estrutura visual quando entram nessas rotas;
os links e as operações continuam sujeitos às permissões de cada usuário.
A área administrativa e a área do cliente conservam seus próprios layouts.

| Largura disponível | Apresentação |
| --- | --- |
| Abaixo de 768 px | Cabeçalho e navegação inferior para celular |
| A partir de 768 px | Navegação superior: Vender, Comandas, Receber, Caixa e Mais; conteúdo ocupa toda a largura |
| Venda a partir de 896 px | Catálogo flexível e painel de comanda com 320 px |
| Venda com largura de 896 px e altura de 600 px ou mais | Catálogo e consumo com rolagens próprias, identificação e saldo acessíveis no painel |
| Menos de 600 px de altura | Rolagem do documento, para acomodar a altura reduzida pelo teclado |

As opções secundárias de Produtos e estoque, Cardápio, Compras e Resumo ficam
em Mais, junto dos acessos autorizados à área de trabalho e à conta.

## Operação

- **Vender:** um toque no produto registra uma unidade imediatamente. A retirada
  fica no consumo confirmado e aponta para uma unidade do mesmo grupo de produto,
  preço, observação e estado. Correções de lotes antigos continuam nos detalhes.
- **Identificação:** o editor de nome existente também fica disponível na venda.
  Nome livre não exige cadastro de cliente nem altera o responsável financeiro.
- **Comandas:** busca, situação e paginação continuam na URL. O cartão oferece
  Vender e Detalhes; o retorno da venda preserva a lista de origem. A situação
  Pedidos pendentes se refere a pedidos aguardando aceite ou entrega.
- **Conferência local:** lançamentos e retiradas ainda guardados neste tablet
  recebem um aviso específico. O valor exibido é identificado como saldo
  confirmado; a lista não apaga nem reenvia essas filas.
- **Detalhes:** Consumo, Pagamentos e Histórico organizam as informações. As abas
  preservam formulários em andamento, e confirmações de exclusão, fechamento e
  cancelamento permanecem fora dos painéis ocultáveis.
- **Receber:** valor e método ficam ao lado do resumo. Dinheiro, débito, crédito
  e Pix na maquininha mantêm as regras existentes de confirmação manual. Não há
  nova integração de cobrança.
- **Caixa:** dinheiro físico e confirmações da maquininha aparecem separados.
  Campo de resumo ausente, lista vazia e erro de leitura são estados distintos.
  O resumo usa a consulta de detalhes de caixa já existente.
- **Telas secundárias:** estoque usa a largura disponível para a tabela; compras
  preservam recebimento parcial e referência financeira; cardápio mantém rascunho,
  prévia e publicação separados; Resumo mantém situação atual e período distintos.

## Invariantes preservados

Filas duráveis, chaves de idempotência, recuperação após perda de conexão,
permissões, validação de versão e proteção de fechamento continuam nos fluxos
existentes. O layout não autoriza confirmar pagamentos sem consultar a comanda,
descartar lançamentos incertos, relançar automaticamente filas de outra conta
nem operar uma comanda encerrada.

Pedidos aceitos podem ser recebidos antes da entrega, mas impedem o encerramento
automático enquanto houver entrega pendente. Recebimentos na maquininha não
entram na contagem do dinheiro físico. Estoque negativo continua informativo e
não recebe um novo bloqueio de venda nesta mudança.

## Verificação

Executar `pnpm --dir frontend test` e `pnpm --dir frontend build`. O CI do
repositório também valida build e testes da API, além dos demais gates vigentes.
Os testes focados cobrem autorização de menus, nome livre na venda, correção da
linha de consumo, retorno à lista, abas por teclado, recuperação financeira e
separação do dinheiro físico.

A conferência visual deve incluir 1024 × 768 e 1280 × 800, celular e altura
reduzida pelo teclado. Conferir nomes longos, catálogo extenso, comanda com muitos
itens, aviso de fila pendente e leitura de valores monetários. Os testes de
componentes e o build não substituem essa inspeção renderizada.

## Publicação e retorno

Esta alteração é de frontend. Usar o workflow `Prepare release images` com
`target_environment=Production`, cumprir sua aprovação nativa e registrar o
commit e o digest da imagem Web aprovada. O workflow publica imagens; a promoção
no Firebase é uma etapa separada.

Não publicar o ZIP `longbeach-pwa` do CI: seu build usa a URL de API de teste.
Extrair a imagem Web identificada por digest do job de publicação Production.
Preservar a configuração do Hosting, os arquivos reservados do Firebase e a
versão anterior para retorno. A API e o banco não precisam ser promovidos para
esta alteração de interface.

Conferir a identidade e os arquivos públicos após a promoção. Se o estado de uma
operação ficar incerto, consultar os recibos e a operação existente antes de
repetir uma mutação. A publicação só está concluída após a verificação da versão
live; merge e geração de imagem não equivalem a deploy.
