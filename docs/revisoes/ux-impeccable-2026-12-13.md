# Revisão de UX — 13/12/2026

Skills `impeccable` (pbakaus/impeccable, commit b49177d) e `web-design-guidelines` (vercel-labs/agent-skills, commit 5a37a63), lidas como guia. O programa que a impeccable baixa não foi executado, então o detector automático dela não rodou.

Base: 26 telas em 390 px e 1440 px numa cópia local com dados inventados, mais conferências no código. Capturas em `evidencias/ux-logo-2026-12-13/`, no diretório LongBeach (fora do repositório).

Nota técnica (critério `audit`, por julgamento): acessibilidade 3/4, desempenho 3/4 (não medido em aparelho), temas 2/4, responsivo 3/4, consistência 3/4. Total 14/20.

## Bom

Nenhuma rolagem lateral em 390 px; campos visíveis com nome; foco visível; texto do botão principal com contraste 10:1.

## Prioridade alta

1. Agenda no celular: navegação, visualização, dias, filtros e legenda vêm antes do conteúdo.
2. Financeiro no celular: as abas ficam cortadas nas duas pontas, sem indicar que rolam.
3. Visão geral no celular: os indicadores do Bar em uma coluna alongam a rolagem.
4. Visão geral: duas linhas "Atualizado em" iguais.

## Média

5. Vender no celular: o espaço vazio da foto ocupa boa parte do cartão; cabem só dois produtos por vez.
6. Caixa do Bar: não diz em texto que o caixa está fechado.
7. Dois dourados (botões e logo) e o cardápio da TV em azul, fora da marca.
8. Textos de 11 px (Visão geral, Agenda, Minha área) e alvos de toque baixos (20 px no caminho "Início / …", 36 px nos links da Visão geral).
9. "Receber" usa linhas sublinhadas; "Comandas" usa cartões.

## Baixa

10. Título de Despesas centralizado no celular, diferente das outras telas.
11. Histórico financeiro: link "Início" solto e paginação sem registros.
12. 383 cores diferentes escritas à mão em 57 arquivos CSS.

## Primeiro lote (13/12/2026)

Corrigidos os itens 2, 3, 4 e 8: abas com borda esmaecida quando há mais para rolar, indicadores do Bar em duas colunas no celular, uma só linha "Atualizado em", textos com no mínimo 12 px e links de ação com 44 px de altura de toque. Sem mudança de cores, fonte ou layout geral.

Escolhas do dono em 13/12: cabeçalhos pequenos só com o símbolo; cardápio da TV só com o logo novo, sem o do QuebraNunca ao lado.

## Não conferido

Telas de detalhe, formulários e janelas; área do professor; largura de tablet; aparelho real; listas grandes.
