# Design

**Só refinamento.** Melhorias preservam o visual atual: não trocar paleta, fonte nem layout geral sem pedido do dono.

## Cores em uso (interface)

`--ink #171717`, `--muted #696354`, `--gold #f5be3d` (ação principal), `--sand #f2e8d8`, `--deep #fffcf6` (menu e cabeçalho, claro), `--line #ded6c7`, `--focus #825e10`.

A marca usa dourado `#DCA838`, preto `#2D2F2C` e creme `#F5EBDF`. A interface ainda não foi alinhada a ela.

## Tipografia

Manrope (`frontend/public/prototype-assets/manrope.ttf`). O logo já vem em curvas.

## Logo

- Horizontal colorido: `frontend/public/prototype-assets/logo-horizontal.svg`.
- Símbolo colorido: `frontend/public/prototype-assets/logo-symbol.svg`.
- Símbolo pequeno: `frontend/public/prototype-assets/logo-symbol-small.svg`.
- Aba do navegador e ícones do app (sobre creme): `node scripts/export-web-branding.mjs`.

## Site público (`/visitante`)

Superfície Persuade, separada das telas internas (a regra "só refinamento" vale para elas). Usa a paleta oficial: `#DCA838` dourado (abertura e destaques), `#2D2F2C` preto (aulas, rodapé, botões), `#F5EBDF` creme (fundo). Manrope. Dourado só como forma ou em texto grande sobre preto. Logo colorido sobre creme; versão fundo escuro sobre preto (`public/brand/longbeach-*-fundo-escuro.svg`). Estilos isolados em `frontend/src/features/public/public-site.css` (prefixo `pub-`).
