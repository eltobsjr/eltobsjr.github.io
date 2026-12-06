# Portfólio e newsletter

Site estático no GitHub Pages; publicações no Neon; painel só local (`npm run painel`). Guia: `docs/NEWSLETTER.md`.

## Publicar um texto do dono

- O texto é dele. Corrija apenas ortografia, acentuação, pontuação e concordância. Não reescreva, não acrescente fatos, números ou opiniões. Se algo parecer errado no conteúdo, pergunte.
- Salve em `rascunhos/<slug>.md` (fora do git) com os metadados de `docs/modelo.md` e mostre a ele as correções feitas.
- `npm run publicar -- rascunhos/<slug>.md` salva rascunho. Use `--publicar` somente depois do "sim" dele àquela versão.
- Não excluir publicação nem comentário sem pedido explícito.
- Nunca levar para um texto público detalhes de trabalho ou de projeto sensível.
- Nunca ler em voz alta, imprimir ou commitar `.env` e `worker/.dev.vars`.

## Código

Simples e só o necessário. `npm test` antes de concluir. Não publicar rota de escrita de publicações na internet.
