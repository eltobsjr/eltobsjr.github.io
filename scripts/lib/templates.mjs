import { esc, dataLonga, absoluta, jsonSeguro, semAcento } from "./util.mjs";
import { dimensoes } from "./markdown.mjs";

const FONTES = "https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap";
const TEMA = '<script src="/assets/js/tema.js"></script>';
const ICONE_TEMA = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 3v18" /><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/></svg>';

/* Sem cabeçalhos HTTP no GitHub Pages, a CSP vai em <meta>. */
function csp(config) {
  const endpoint = config.interacoes.api ? " " + new URL(config.interacoes.api).origin : "";
  return [
    "default-src 'self'",
    "script-src 'self' https://challenges.cloudflare.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src https://fonts.gstatic.com",
    "img-src 'self' https: data:",
    "media-src 'self' https:",
    "frame-src 'self' https://challenges.cloudflare.com https://www.youtube-nocookie.com",
    `connect-src 'self'${endpoint}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

export function pagina(config, { titulo, descricao, caminho, conteudo, tipo = "website", imagem, imagemAlt, jsonLd = [], extraHead = "", classe = "", fundo = false, indexar = true }) {
  const url = absoluta(config.siteUrl, caminho);
  const og = absoluta(config.siteUrl, imagem || "/assets/img/og-newsletter.png");
  return `<!doctype html>
<html lang="pt-BR" data-theme="dark">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta http-equiv="Content-Security-Policy" content="${csp(config)}" />
  <meta name="referrer" content="strict-origin-when-cross-origin" />
  <title>${esc(titulo)}</title>
  <meta name="description" content="${esc(descricao)}" />
  ${indexar ? "" : '<meta name="robots" content="noindex" />'}
  <link rel="icon" href="/assets/favicon.svg" type="image/svg+xml" />
  <link rel="canonical" href="${esc(url)}" />
  <meta property="og:locale" content="pt_BR" />
  <meta property="og:type" content="${tipo}" />
  <meta property="og:site_name" content="${esc(config.nome)}" />
  <meta property="og:title" content="${esc(titulo)}" />
  <meta property="og:description" content="${esc(descricao)}" />
  <meta property="og:url" content="${esc(url)}" />
  <meta property="og:image" content="${esc(og)}" />
  <meta property="og:image:alt" content="${esc(imagemAlt || config.nome)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${esc(titulo)}" />
  <meta name="twitter:description" content="${esc(descricao)}" />
  <meta name="twitter:image" content="${esc(og)}" />
  <link rel="alternate" type="application/rss+xml" title="${esc(config.nome)}" href="/newsletter/rss.xml" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="${FONTES}" rel="stylesheet" />
  <link rel="stylesheet" href="/assets/css/site.css" />
  <link rel="stylesheet" href="/assets/css/newsletter.css" />
  ${TEMA}
  ${extraHead}
  ${jsonLd.map((j) => `<script type="application/ld+json">${jsonSeguro(j)}</script>`).join("\n  ")}
</head>
<body class="nl ${classe}">
  <a class="pular" href="#conteudo">Pular para o conteúdo</a>
  ${fundo ? '<div class="fundo-vivo" aria-hidden="true"><span></span><span></span><span></span></div>' : ""}
  <header class="topo">
    <div class="wrap topo-in">
      <a class="marca" href="/">eltobsjr<span>_</span></a>
      <nav class="menu" aria-label="Seções">
        <a href="/#premios">Prêmios</a>
        <a href="/#projetos">Projetos</a>
        <a href="/#stack">Conhecimentos</a>
        <a href="/#experiencia">Experiência</a>
        <a href="/newsletter/" aria-current="page">Newsletter</a>
        <a href="/#contato">Contato</a>
      </nav>
      <div class="topo-acoes">
        <button class="tema" id="tema" type="button" aria-label="Alternar tema claro e escuro">${ICONE_TEMA}</button>
      </div>
    </div>
  </header>
  <main id="conteudo" tabindex="-1">
${conteudo}
  </main>
  <footer class="rodape"><div class="wrap rodape-nl"><span>© ${new Date().getFullYear()} Elto Borges · Picos, PI</span><span><a href="/newsletter/rss.xml">RSS</a> · <a href="/newsletter/privacidade/">Privacidade</a></span></div></footer>
  ${fundo ? '<script src="/assets/js/fundo.js" defer></script>' : ""}
  <script src="/assets/js/newsletter.js" defer></script>
</body>
</html>
`;
}

/* Componente único de inscrição: home, hub e fim de artigo. */
export function formulario(config, id) {
  const { ativa, endpoint, turnstileSiteKey } = config.inscricao;
  if (!ativa) return "";
  return `<form class="inscrever" data-inscrever data-endpoint="${esc(endpoint)}" data-sitekey="${esc(turnstileSiteKey)}" method="post" novalidate>
      <fieldset>
        <legend class="so-leitor">Inscrição na ${esc(config.nome)}</legend>
        <label class="so-leitor" for="${id}-email">Seu e-mail</label>
        <div class="inscrever-linha">
          <input id="${id}-email" name="email" type="email" autocomplete="email" inputmode="email" placeholder="voce@exemplo.com" required maxlength="254" aria-describedby="${id}-status" />
          <button class="btn btn-cheio" type="submit"><span class="rotulo">Inscrever-se</span></button>
        </div>
        <div class="armadilha" aria-hidden="true"><label>Não preencha<input type="text" name="website" tabindex="-1" autocomplete="off" /></label></div>
        <label class="consentir"><input type="checkbox" name="consentimento" required /> <span>Quero receber a newsletter por e-mail e li o <a href="/newsletter/privacidade/">aviso de privacidade</a>.</span></label>
        <div class="verificacao" data-turnstile></div>
      </fieldset>
      <p class="inscrever-status" id="${id}-status" role="status" aria-live="polite"></p>
      <p class="inscrever-nota">Confirmação por e-mail (double opt-in). Cancele quando quiser, pelo link no rodapé de cada edição.</p>
      <noscript><p class="inscrever-nota">A inscrição precisa de JavaScript. Você também pode acompanhar pelo RSS.</p></noscript>
    </form>`;
}

const meta = (e) => `<p class="ed-meta"><time datetime="${e.data}">${dataLonga(e.data)}</time><span>${e.minutos} min de leitura</span>${e.status === "rascunho" ? '<span class="selo">Rascunho</span>' : ""}</p>`;
const tags = (e) => (e.tags.length ? `<ul class="tags">${e.tags.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : "");
const capa = (e, raiz, prioridade = false) => (e.capa ? `<img src="${esc(e.capa)}" alt="${esc(e.capaAlt)}"${dimensoes(raiz, e.capa)} ${prioridade ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" />` : "");

export function cartao(e, raiz, nivel = 3) {
  return `<article class="ed" data-slug="${esc(e.slug)}" data-cat="${esc(e.categoria)}" data-busca="${esc(semAcento([e.titulo, e.descricao, e.categoria, ...e.tags].join(" ")))}">
        ${e.capa ? `<div class="ed-capa">${capa(e, raiz)}</div>` : ""}
        <div class="ed-corpo">
          <span class="lugar">${esc(e.categoria)}</span>
          <h${nivel}><a href="${e.url}">${esc(e.titulo)}</a></h${nivel}>
          <p>${esc(e.descricao)}</p>
          ${meta(e)}
          ${tags(e)}
        </div>
      </article>`;
}

/* Carrossel da página inicial: todas as publicações, da mais recente para a mais antiga. Rolagem nativa com
   scroll-snap (funciona sem JavaScript); o JS só liga os botões e o contador quando há mais do que cabe na tela. */
function carrossel(edicoes, raiz) {
  const n = edicoes.length;
  const slides = edicoes.map((e, i) => `<article class="ed nl-slide" role="group" aria-roledescription="slide" aria-label="${i + 1} de ${n}">
          ${e.capa ? `<div class="ed-capa">${capa(e, raiz)}</div>` : ""}
          <div class="ed-corpo">
            <span class="lugar">${esc(e.categoria)}</span>
            <h3><a href="${e.url}">${esc(e.titulo)}</a></h3>
            <p>${esc(e.descricao)}</p>
            ${meta(e)}
          </div>
        </article>`).join("");
  return `<div class="nl-carrossel rev" data-carrossel role="region" aria-roledescription="carrossel" aria-label="Publicações da newsletter">
          <div class="nl-car-topo">
            <h3 class="eyebrow"><i></i> ${n > 1 ? "Todas as publicações" : "Publicação"}</h3>
            <div class="nl-car-ctrl" data-car-ctrl hidden>
              <span class="nl-car-pos" data-car-pos aria-live="polite"></span>
              <button type="button" class="nl-car-btn" data-car-ant aria-label="Publicação anterior">←</button>
              <button type="button" class="nl-car-btn" data-car-prox aria-label="Próxima publicação">→</button>
            </div>
          </div>
          <div class="nl-car-pista" data-car-pista tabindex="0" aria-label="Publicações, use as setas do teclado ou deslize para o lado">${slides}</div>
          <a class="proj-link" href="/newsletter/">Ver todas as publicações →</a>
        </div>`;
}

/* Seção da página inicial, injetada no marcador do index.html. */
export function secaoInicial(config, edicoes, raiz) {
  return `<section class="sec" id="newsletter" aria-labelledby="nl-titulo">
      <div class="wrap">
        <div class="nl-caixa rev">
          <div class="nl-editorial">
            <p class="eyebrow"><i></i> 05 · Newsletter</p>
            <p class="nl-nome">${esc(config.nome)}</p>
            <h2 id="nl-titulo">${esc(config.headline)}</h2>
            <p class="sub">${esc(config.descricao)}</p>
          </div>
          <div class="nl-acao">
            ${formulario(config, "home")}
            ${edicoes.length ? "" : '<p class="sub">As primeiras publicações estão a caminho.</p>'}
          </div>
        </div>
        ${edicoes.length ? carrossel(edicoes, raiz) : ""}
      </div>
    </section>`;
}

export function hub(config, edicoes, raiz) {
  const destaque = edicoes.find((e) => e.destaque) || edicoes[0];
  const usadas = config.categorias.filter((c) => edicoes.some((e) => e.categoria === c));
  const acervo = edicoes.length
    ? `<section class="sec" id="destaque" aria-labelledby="destaque-titulo">
      <div class="wrap">
        <h2 class="eyebrow" id="destaque-titulo"><i></i> ${destaque.destaque ? "Em destaque" : "Edição mais recente"}</h2>
        <div class="destaque">${cartao(destaque, raiz)}</div>
      </div>
    </section>
    ${edicoes.length > 1 ? `    <section class="sec" id="edicoes" aria-labelledby="edicoes-titulo">
      <div class="wrap">
        <header class="sec-cab"><h2 id="edicoes-titulo">Todas as edições</h2></header>
        <div class="ferramentas" hidden data-ferramentas>
          <label class="so-leitor" for="busca">Buscar por título ou conteúdo</label>
          <input id="busca" class="busca" type="search" placeholder="Buscar por título ou conteúdo…" autocomplete="off" />
          <div class="filtros" role="group" aria-label="Filtrar por categoria">${["Todas", ...usadas].map((c, i) => `<button type="button" class="filtro" aria-pressed="${i === 0}" data-cat="${esc(c)}">${esc(c)}</button>`).join("")}</div>
          <p class="contagem" role="status" aria-live="polite" data-contagem></p>
        </div>
        <div class="edicoes" data-lista data-por-pagina="${config.porPagina}">
      ${edicoes.map((e) => cartao(e, raiz)).join("\n      ")}
        </div>
        <div class="vazio" hidden data-sem-resultado><p>Nenhuma edição corresponde à busca.</p><button type="button" class="btn btn-fino" data-limpar>Limpar filtros</button></div>
        <nav class="paginas" aria-label="Paginação" hidden data-paginas></nav>
      </div>
    </section>` : ""}`
    : `<section class="sec" id="edicoes" aria-labelledby="edicoes-titulo">
      <div class="wrap">
        <div class="vazio">
          <pre aria-hidden="true">[ 000 ]</pre>
          <h2 id="edicoes-titulo">A primeira edição ainda não saiu</h2>
          <p>Quando for publicada, ela aparece aqui e no <a href="/newsletter/rss.xml">RSS</a>.</p>
        </div>
      </div>
    </section>`;

  const conteudo = `    <section class="nl-hero">
      <div class="wrap nl-hero-in">
        <div class="nl-editorial">
          <p class="eyebrow"><i></i> ${esc(config.nome)}</p>
          <h1>${esc(config.headline)}</h1>
          <p class="lead">${esc(config.descricao)}</p>
          ${formulario(config, "hub")}
        </div>
        <aside class="indice" aria-labelledby="temas">
          <h2 id="temas">Temas</h2>
          <ol>${config.categorias.map((c) => `<li>${esc(c)}</li>`).join("")}</ol>
        </aside>
      </div>
    </section>
    ${acervo}`;

  return pagina(config, {
    titulo: `${config.nome} — ${config.headline.replace(/\.$/, "")}`, descricao: config.descricao, caminho: "/newsletter/", conteudo, fundo: true,
    jsonLd: [{
      "@context": "https://schema.org", "@type": "Blog", name: config.nome, description: config.descricao, inLanguage: "pt-BR",
      url: absoluta(config.siteUrl, "/newsletter/"), author: { "@type": "Person", name: config.autor, url: config.siteUrl + "/" },
      blogPost: edicoes.map((e) => ({ "@type": "BlogPosting", headline: e.titulo, url: absoluta(config.siteUrl, e.url), datePublished: e.data })),
    }],
  });
}

/* Curtidas e comentários vêm da API em tempo de leitura; a página em si é estática. */
function interacoes(config, e) {
  const { ativa, api, turnstileSiteKey } = config.interacoes;
  if (!ativa || e.status !== "publicado") return "";
  return `<section class="interacoes" data-interacoes="${esc(api)}/p/${esc(e.slug)}" data-sitekey="${esc(turnstileSiteKey)}" aria-labelledby="comentarios">
          <button type="button" class="btn curtir" data-curtir aria-pressed="false" disabled><span aria-hidden="true">♥</span> Curtir <b data-total></b></button>
          <h2 id="comentarios">Comentários</h2>
          <ol class="comentarios" data-comentarios></ol>
          <form class="comentar" novalidate>
            <label>Seu nome<input name="nome" required maxlength="60" autocomplete="name" /></label>
            <label>Comentário<textarea name="texto" required maxlength="1000" rows="4"></textarea></label>
            <div class="armadilha" aria-hidden="true"><label>Não preencha<input name="website" tabindex="-1" autocomplete="off" /></label></div>
            <div class="verificacao" data-turnstile></div>
            <button class="btn btn-cheio" type="submit">Enviar comentário</button>
            <p class="inscrever-status" role="status" aria-live="polite" data-aviso></p>
            <p class="inscrever-nota">Aparece depois de aprovado. Veja o <a href="/newsletter/privacidade/">aviso de privacidade</a>.</p>
          </form>
        </section>`;
}

export function relacionadas(edicao, todas, n = 3) {
  const nota = (o) => (o.categoria === edicao.categoria ? 3 : 0) + o.tags.filter((t) => edicao.tags.includes(t)).length;
  return todas.filter((o) => o.slug !== edicao.slug).sort((a, b) => nota(b) - nota(a) || b.data.localeCompare(a.data)).slice(0, n);
}

export function artigo(config, e, render, todas, raiz) {
  const url = absoluta(config.siteUrl, e.url);
  const u = encodeURIComponent(url), t = encodeURIComponent(e.titulo);
  const longo = render.sumario.length >= 3;
  const outras = relacionadas(e, todas);
  const conteudo = `    <div class="progresso" aria-hidden="true"><span data-progresso></span></div>
    <article class="artigo" data-artigo>
      <header class="wrap artigo-cab">
        <a class="proj-link" href="/newsletter/">← ${esc(config.nome)}</a>
        <p class="lugar">${esc(e.categoria)}</p>
        <h1>${esc(e.titulo)}</h1>
        ${e.subtitulo ? `<p class="subtitulo">${esc(e.subtitulo)}</p>` : ""}
        <p class="autor">Por <a href="/">${esc(e.autor)}</a></p>
        ${meta(e)}
        ${e.capa ? `<figure class="artigo-capa">${capa(e, raiz, true)}${e.capaLegenda ? `<figcaption>${esc(e.capaLegenda)}</figcaption>` : ""}</figure>` : ""}
      </header>
      <div class="wrap artigo-grade${longo ? " com-sumario" : ""}">
        ${longo ? `<details class="sumario" data-sumario><summary>Nesta edição</summary><nav aria-label="Sumário"><ol>${render.sumario.map((s) => `<li class="n${s.nivel}"><a href="#${s.id}">${esc(s.texto)}</a></li>`).join("")}</ol></nav></details>` : ""}
        <div class="prosa" data-prosa>
${render.html}
        </div>
      </div>
      <footer class="wrap artigo-fim">
        ${tags(e)}
        <div class="compartilhar">
          <span>Compartilhar</span>
          <a class="btn btn-fino" href="https://www.linkedin.com/sharing/share-offsite/?url=${u}" target="_blank" rel="noopener noreferrer">LinkedIn</a>
          <a class="btn btn-fino" href="https://twitter.com/intent/tweet?url=${u}&amp;text=${t}" target="_blank" rel="noopener noreferrer">X</a>
          <a class="btn btn-fino" href="https://wa.me/?text=${t}%20${u}" target="_blank" rel="noopener noreferrer">WhatsApp</a>
          <button type="button" class="btn btn-fino" data-copiar-link="${esc(url)}">Copiar link</button>
        </div>
        ${interacoes(config, e)}
        ${config.inscricao.ativa ? `<section class="nl-cta" aria-labelledby="cta">
          <p class="eyebrow"><i></i> ${esc(config.nome)}</p>
          <h2 id="cta">Receba a próxima edição</h2>
          <p class="sub">${esc(config.descricao)}</p>
          ${formulario(config, "fim")}
        </section>` : ""}
      </footer>
    </article>
    ${outras.length ? `<section class="sec" aria-labelledby="mais"><div class="wrap"><header class="sec-cab"><h2 id="mais">Outras edições</h2></header><div class="edicoes">${outras.map((o) => cartao(o, raiz)).join("")}</div></div></section>` : ""}`;

  return pagina(config, {
    titulo: `${e.titulo} — ${config.nome}`, descricao: e.descricao, caminho: e.url, conteudo, tipo: "article", imagem: e.capa, imagemAlt: e.capaAlt, classe: "leitura", indexar: e.status === "publicado",
    extraHead: [`<meta property="article:published_time" content="${e.data}" />`, `<meta property="article:author" content="${esc(e.autor)}" />`, `<meta property="article:section" content="${esc(e.categoria)}" />`, ...e.tags.map((x) => `<meta property="article:tag" content="${esc(x)}" />`)].join("\n  "),
    jsonLd: [{
      "@context": "https://schema.org", "@type": "BlogPosting", headline: e.titulo, description: e.descricao, datePublished: e.data, dateModified: e.atualizado || e.data,
      inLanguage: "pt-BR", mainEntityOfPage: url, url, image: absoluta(config.siteUrl, e.capa || "/assets/img/og-newsletter.png"), articleSection: e.categoria, keywords: e.tags.join(", "),
      timeRequired: `PT${e.minutos}M`, author: { "@type": "Person", name: e.autor, url: config.siteUrl + "/" }, publisher: { "@type": "Person", name: config.autor, url: config.siteUrl + "/" },
    }, {
      "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [["Início", "/"], [config.nome, "/newsletter/"], [e.titulo, e.url]].map(([name, c], i) => ({ "@type": "ListItem", position: i + 1, name, item: absoluta(config.siteUrl, c) })),
    }],
  });
}

export function privacidade(config) {
  const mail = `<a href="mailto:${esc(config.contatoEmail)}">${esc(config.contatoEmail)}</a>`;
  const conteudo = `    <article class="artigo">
      <header class="wrap artigo-cab"><a class="proj-link" href="/newsletter/">← ${esc(config.nome)}</a><h1>Privacidade</h1><p class="subtitulo">O que é coletado quando você curte, comenta ou assina.</p></header>
      <div class="wrap artigo-grade"><div class="prosa">
        <h2>Quem é o responsável</h2>
        <p>${esc(config.autor)}, controlador dos dados nos termos da Lei nº 13.709/2018 (LGPD). Contato: ${mail}.</p>
        <h2>Que dados são tratados</h2>
        <ul><li><strong>Comentários</strong>: o nome e o texto que você escrever, publicados após aprovação.</li><li><strong>Identificador do visitante</strong>: um código calculado a partir do endereço IP, para evitar curtidas repetidas e excesso de comentários. O IP não é gravado no banco.</li><li><strong>Verificação anti-robô</strong> feita pelo Cloudflare Turnstile ao comentar.</li>${config.inscricao.ativa ? "<li><strong>E-mail</strong>, se você assinar, e os registros de entrega mantidos pelo serviço de envio.</li>" : ""}</ul>
        <p>O formulário não usa cookies de publicidade. A preferência de tema fica salva só no seu navegador.</p>
        <h2>Para que e com qual base legal</h2>
        <p>Mostrar comentários e curtidas, com base no seu consentimento (art. 7º, I), e proteger o site contra abuso, com base no legítimo interesse (art. 7º, IX). Os dados não são vendidos.</p>
        <h2>Com quem são compartilhados</h2>
        <ul><li><a href="https://neon.com/privacy-policy" rel="noopener noreferrer">Neon</a>: banco de dados.</li><li><a href="https://www.cloudflare.com/privacypolicy/" rel="noopener noreferrer">Cloudflare</a>: API do site e verificação anti-robô (Turnstile).</li>${config.inscricao.ativa ? '<li><a href="https://buttondown.com/legal/privacy" rel="noopener noreferrer">Buttondown</a>: lista e envio dos e-mails.</li>' : ""}<li>GitHub Pages e Google Fonts, que hospedam o site e as fontes.</li></ul>
        <p>Esses serviços podem tratar dados fora do Brasil, em especial nos Estados Unidos.</p>
        ${config.inscricao.ativa ? `<h2>Confirmação (double opt-in)</h2>
        <p>Depois de enviar o formulário, você recebe um link de confirmação. Sem o clique, nenhuma edição é enviada.</p>
        <h2>Como cancelar</h2>
        <p>Use o link de cancelamento no rodapé de qualquer edição. O efeito é imediato. Se preferir, peça por e-mail para ${mail}.</p>` : ""}
        <h2>Seus direitos</h2>
        <p>Você pode pedir confirmação do tratamento, acesso, correção, portabilidade, eliminação dos dados e revogar o consentimento (art. 18 da LGPD). Para apagar um comentário, escreva para o contato acima.</p>
      </div></div>
    </article>`;
  return pagina(config, { titulo: `Privacidade — ${config.nome}`, descricao: `Como a ${config.nome} trata seus dados.`, caminho: "/newsletter/privacidade/", conteudo, classe: "leitura" });
}
