# Newsletter — configuração e uso

## Arquitetura

```
 seu computador                           internet
 ─────────────────────────                ─────────────────────────────────
 painel (127.0.0.1) ──┐                   leitor ──► GitHub Pages (estático)
 npm run publicar ────┼──► Neon ◄── build (somente leitura) ── GitHub Actions
                      │    Postgres + Storage
                      │         ▲
                      │         └── Worker: só lê interações, curte e comenta
```

- Publicar, editar e excluir só existe no seu computador. Não há rota na internet para isso.
- O usuário de banco do Worker (`site_api`) não consegue ler textos, alterar publicações, aprovar nem apagar comentários. O do build (`site_build`) só lê publicações.
- Comentário entra como pendente e aparece depois da sua aprovação, sem novo deploy.
- Publicação nova ou editada aparece depois do deploy ("Atualizar o site").
- Imagens ficam no Neon Object Storage; o build copia para o site, então visitantes não gastam a cota do Neon.

Tudo cabe nos planos gratuitos de Neon, Cloudflare (Workers e Turnstile) e GitHub, sem cartão. Limites mudam: confira em <https://neon.com/pricing>.

## Configurar (uma vez)

Rode na raiz do projeto, depois de `npm install`.

### 1. Neon

```bash
# MCP, para a IA administrar o projeto (depois: /mcp no Claude Code e faça login)
claude mcp add --transport http --scope user neon https://mcp.neon.tech/mcp

# CLI
npx -y neon@latest login
npx -y neon@latest projects create --name portfolio --region-id aws-us-east-2 --no-secrets
npx -y neon@latest link                       # escolha o projeto criado
npx -y neon@latest buckets create midia --access-level public_read
npx -y neon@latest env pull --file .env -s postgres,object-storage
npm run configurar                            # tabelas e usuários restritos
npm run semear                                # um rascunho por projeto do portfólio
npm run painel
```

Com isso o painel já funciona no seu computador.

### 2. Cloudflare (curtidas e comentários)

1. Em Cloudflare → Turnstile, crie um widget para `eltobsjr.github.io`. Coloque a *site key* em `TURNSTILE_SITE_KEY` no `.env`.
2. Publique a API:
   ```bash
   cd worker && npx wrangler login && npx wrangler deploy && cd ..
   npm run configurar -- --worker                     # envia DATABASE_URL (restrita) e SAL
   cd worker && npx wrangler secret put TURNSTILE_SECRET && cd ..   # cole a secret key
   ```
3. Coloque a URL do Worker em `API_URL` no `.env`.

**Atenção: são duas chaves diferentes.** A *site key* (24 caracteres, pública, já está na página) e a *secret key* (mais longa, uns 35 caracteres, só o worker usa). Gravar a *site key* no lugar da secreta faz todo comentário falhar com "A verificação anti-spam não passou". Onde achar a secreta: Cloudflare → Turnstile → o widget → **Edit Widget** → **Widget Keys** → **Show** em "Secret key" (rolar a página até o fim). Girar a chave (`Rotate Secret Key`) só é permitido a cada 2 horas; evite.

Para validar uma chave **antes** de gravar (o comando não mostra o valor):

```bash
read -s K; curl -s https://challenges.cloudflare.com/turnstile/v0/siteverify -d "secret=$K" -d "response=x"; echo
# invalid-input-response = a secreta está certa · invalid-input-secret = chave errada
```

### 3. GitHub

```bash
npm run configurar -- --github    # secret de leitura e variáveis do build
```

Depois faça commit e push na `main`. Em **Settings → Pages**, a fonte deve ser *GitHub Actions*.

## Publicar

**Pelo painel:** `npm run painel`, abra o link impresso no terminal, escreva, use a prévia, "Publicar" e "Atualizar o site".

"Ver como fica no site" abre numa nova aba a página inteira (cabeçalho, capa, sumário, rodapé e outras edições), montada com o mesmo modelo do build. Não grava nada e vale só enquanto o painel está aberto. Curtidas e comentários não funcionam nela.

**Pela IA:** peça para publicar um texto seu. Ela corrige só ortografia e gramática, mostra as correções, salva em `rascunhos/` e envia com `npm run publicar` (regras em `CLAUDE.md`). Formato: [`modelo.md`](modelo.md). Imagens com caminho local são enviadas junto.

"Atualizar o site" e `--publicar` usam o `gh` já logado no seu computador.

### Comentários e curtidas

- Todo comentário chega como **pendente**. Aprovação ou exclusão: painel local, aba **Comentários** (o status "aprovado" faz o comentário aparecer no artigo). O site **não avisa** quando chega um comentário novo; é preciso abrir o painel.
- A curtida é uma por IP e publicação.
- Só publicações com status "publicado" aceitam curtida e comentário.

### O que o texto aceita

| Recurso | Como escrever |
| --- | --- |
| Foto com legenda e crédito | botão **Foto** do painel, ou `![descrição](foto.png "O que a foto mostra. Foto: autor")` sozinha no parágrafo |
| Posição da foto | `#largo` (mais larga que o texto), `#esquerda` ou `#direita` (texto ao redor; vira coluna no celular) depois do arquivo: `![descrição](foto.png#direita "Legenda")` |
| Galeria | várias fotos em linhas seguidas, sem linha em branco entre elas; cada uma pode ter legenda |
| Caixas | `> [!NOTA]`, `> [!DICA]`, `> [!ATENÇÃO]` ou `> [!QUADRO]` na primeira linha e o texto nas linhas seguintes, todas começando com `>` |
| Citação em destaque | `> [!DESTAQUE]` e, na linha seguinte, `> a frase`; citação comum é só `> texto` |
| Link | `[texto](https://...)` |
| Link para outra publicação | `[texto](pub:slug-da-outra)`; ela precisa estar publicada, senão a publicação e o build são recusados. Publicação citada assim não pode ser excluída, despublicada nem renomeada até tirar o link |
| Vídeo | `![título](url do YouTube)`, ou `.mp4`/`.webm` enviado (botão **Anexo**) |
| Áudio | `.mp3` enviado: `![título](audio.mp3)` vira player |
| Anexo PDF | `[Baixar PDF: nome](arquivo.pdf)` (botão **Anexo**) |
| QR code | `![legenda](qr:https://...)` |
| Animação em HTML | arquivo autocontido em `animacoes/<nome>.html` (versionado no git, veja `animacoes/exemplo-basico.html`) e `![o que a animação mostra](anim:nome#16x9 "Legenda")` sozinha no parágrafo; proporções `16x9`, `4x3`, `1x1` e `21x9`. Seletor **Animação…** do painel |
| Referência | `texto[^1]` e no fim `[^1]: [fonte](https://...)` |
| Código com destaque | blocos ```` ```linguagem ```` |
| Tabela, listas, linha divisória (`---`) | Markdown comum |

Capa: além da imagem e da descrição, o campo "Legenda e crédito da capa" (`capaLegenda` no arquivo da IA) aparece abaixo dela. Arquivos enviados têm até 30 MB; fotos são reduzidas para 1600 px em WebP no painel. Na página, clicar numa foto a amplia, e a impressão sai limpa, só com o texto.

Animações rodam num iframe isolado (`sandbox="allow-scripts"`, sem acesso à página, aos cookies ou ao token do painel) e numa CSP sem rede: o script, o estilo e as imagens (`data:`) precisam estar dentro do próprio arquivo, e só fontes do Google são aceitas. O build copia apenas as animações citadas em textos publicados e recusa nome inexistente. Respeite `prefers-reduced-motion`, como em `exemplo-basico.html`. O fundo é transparente e o site injeta o tema: use só as variáveis `--tinta`, `--suave`, `--linha`, `--cartao`, `--acento`, `--acento2`, `--ok`, `--erro`, `--aviso` e `--sobre` (texto sobre cor de destaque) para as cores, e elas acompanham o botão de tema da página, inclusive ao trocar. Como o iframe não enxerga a página, o site manda o tema por mensagem (`data-tema="dark|light"` na raiz do arquivo). Abrir o arquivo direto no navegador mostra as cores sem tema; veja pela prévia do painel.

HTML cru aparece como texto, de propósito. Imagem que é link, como o selo da Google Play, usa `[![texto alternativo](/midia/arquivo.png)](https://endereço)`: ela abre o link, não o zoom da foto, e fica com no máximo 220 px de largura. As categorias ficam em `newsletter.config.json`.

### Página inicial

A seção "Newsletter" da home mostra um carrossel com todas as publicações no ar, da mais recente para a mais antiga. É rolagem nativa com `scroll-snap` (funciona sem JavaScript); o `newsletter.js` liga os botões anterior e próxima e o contador ("1 a 3 de 5") só quando há mais cartões do que cabem na tela. Com uma publicação, o cartão ocupa a largura toda e os botões ficam escondidos. Sem publicações, a seção mostra só a mensagem "As primeiras publicações estão a caminho". Não há troca automática, de propósito.

### Animações do Polímata Concursos

- `animacoes/polimata-linha-do-tempo.html`: o pinguim da landing do app (`pinguins.js` e `pinguins.css`, copiados **para dentro** do arquivo, porque a CSP não deixa buscar nada fora) corre por uma linha do tempo e para em sete marcos. Os rótulos usam só mês, sem dia.
- `animacoes/polimata-telas.html`: carrossel de oito telas do app. As imagens (WebP de 324×702) estão embutidas como `data:`. Troca sozinho a cada 2,8 s, pausa com o mouse por cima, e as telas e os pontos são clicáveis. Com movimento reduzido, não troca sozinho.

## Solução de problemas

**Comentário recusado** ("A verificação anti-spam não passou"): o worker registra o motivo da recusa do Turnstile (só o código, sem dado pessoal). Para ver ao vivo: `cd worker && npx wrangler tail --format json`, tente comentar e leia o campo `turnstile`.

| Código | Significado |
|---|---|
| `not_configured` (503) | falta `TURNSTILE_SECRET`, `SAL` ou `DATABASE_URL` no worker |
| `invalid-input-secret` | a chave gravada não é a *secret key* do widget (em geral foi gravada a *site key*) |
| `timeout-or-duplicate` | token expirado ou repetido: recarregue a página e tente de novo |
| `captcha_failed` (400) | o Turnstile recusou o token |
| `too_many_pending` (429) | três comentários pendentes do mesmo visitante na publicação |
| `rate_limited` (429) | mais de 10 ações por minuto por IP |

Teste rápido da API sem navegador: `GET /p/<slug>` com o cabeçalho `Origin: https://eltobsjr.github.io` devolve curtidas e comentários aprovados; sem a origem permitida devolve 403.

**Deploy do site falhou no último passo** ("Deployment failed, try again later" ou "Multiple artifacts named github-pages"): não use "Re-run failed jobs", que duplica o artefato e falha de novo. Dispare uma execução nova (`gh workflow run` ou republicar com `npm run publicar -- <arquivo> --publicar`).

**Ordem para publicar um texto com animação ou ajuste de código novo:** `npm test`, commit e push da `main`, esperar o deploy terminar, e só então `npm run publicar -- rascunhos/<arquivo>.md --publicar`. O `publicar` só grava no banco e dispara o deploy; a animação precisa estar no git.

**Rascunhos semeados:** `npm run semear` cria um rascunho por projeto do portfólio (data do dia em que rodou). Eles não aparecem no site; só o que tem status "publicado" aparece.

## Segurança

- **Painel:** escuta só em `127.0.0.1`, exige um token novo a cada execução e recusa outros endereços e origens. Feche o terminal quando terminar.
- **Segredos:** `.env` e `worker/.dev.vars` ficam fora do git. A conexão de dono nunca vai para a nuvem.
- **API:** origem permitida, JSON de até 4 KB, limite por IP, Turnstile e campo-armadilha nos comentários, no máximo 3 pendentes por visitante e publicação. O IP não é gravado, só um código derivado dele.
- **Curtidas:** são uma por IP e publicação; não são à prova de quem troca de IP.
- **Site:** comentários entram na página como texto; páginas com Content-Security-Policy.
- Ative a verificação em duas etapas no GitHub, no Neon e na Cloudflare.

## E-mail (desligado por enquanto)

O código está pronto, mas sem formulário na página. Para ligar: conta no Buttondown (confirme limites e acesso à API), `npx wrangler secret put BUTTONDOWN_API_KEY` na pasta `worker`, `"emailAtivo": true` em `newsletter.config.json`, e o environment `newsletter` no GitHub com o secret `BUTTONDOWN_API_KEY`. O envio é manual, pelo workflow **Newsletter - enviar edição** (primeiro `rascunho`, depois `enviar` repetindo o slug). Revise o aviso de privacidade antes.

## Desenvolvimento

```bash
npm test       # gerador, API, painel e permissões do banco (Postgres em memória)
npm run dev    # http://localhost:4173, incluindo rascunhos
```

Para testar a API local: `cd worker && npx wrangler dev`, com `worker/.dev.vars` preenchido e as [chaves de teste do Turnstile](https://developers.cloudflare.com/turnstile/troubleshooting/testing/).
