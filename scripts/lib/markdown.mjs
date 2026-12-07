import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import MarkdownIt from "markdown-it";
import rodape from "markdown-it-footnote";
import QRCode from "qrcode";
import svgQR from "qrcode/lib/renderer/svg-tag.js";
import hljs from "highlight.js/lib/common";
import { imageSize } from "image-size";
import { esc, slugificar } from "./util.mjs";
import { NOME, PROPORCOES, caminhoAnimacao } from "./animacoes.mjs";

const YOUTUBE = /^https:\/\/(?:www\.)?(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]{11})(?:[&?].*)?$/;

/* html:false é a barreira contra XSS: HTML cru no Markdown vira texto, e o
   validateLink do markdown-it recusa javascript:, vbscript:, file: e data:. */
const CAIXAS = { NOTA: "Nota", DICA: "Dica", ATENÇÃO: "Atenção", QUADRO: "Quadro", DESTAQUE: "" };
const POSICOES = new Set(["largo", "esquerda", "direita"]);
const so = (filhos, tipos) => filhos.every((c) => tipos.includes(c.type) || (c.type === "text" && !c.content.trim()));

/* slugs: publicações que podem ser citadas com [texto](pub:slug) */
export function renderizar(corpo, raiz, { slugs = new Set() } = {}) {
  const md = new MarkdownIt({
    html: false, linkify: true, typographer: true, quotes: "“”‘’",
    highlight(codigo, lang) {
      const conhecida = lang && hljs.getLanguage(lang);
      const miolo = conhecida ? hljs.highlight(codigo, { language: lang, ignoreIllegals: true }).value : esc(codigo);
      return `<pre class="codigo" data-lang="${esc(conhecida ? lang : "texto")}"><code class="hljs">${miolo}</code></pre>`;
    },
  });
  md.use(rodape); // referências: texto[^1] e, no fim, [^1]: fonte
  const sumario = [];
  const usados = new Map();

  md.core.ruler.push("ancoras", (estado) => {
    estado.tokens.forEach((t, i) => {
      if (t.type !== "heading_open") return;
      if (t.tag === "h1") { t.tag = "h2"; estado.tokens[i + 2].tag = "h2"; } // o h1 é o título da edição
      const texto = estado.tokens[i + 1].children.filter((c) => c.type === "text" || c.type === "code_inline").map((c) => c.content).join("");
      const base = "s-" + (slugificar(texto) || "secao");
      const n = (usados.get(base) || 0) + 1;
      usados.set(base, n);
      const id = n > 1 ? `${base}-${n}` : base;
      t.attrSet("id", id);
      if (t.tag === "h2" || t.tag === "h3") sumario.push({ id, texto, nivel: Number(t.tag[1]) });
    });
  });

  /* foto sozinha vira figura com legenda; várias fotos seguidas viram galeria */
  md.core.ruler.push("figuras", (estado) => {
    estado.tokens.forEach((t, i) => {
      if (t.type !== "paragraph_open") return;
      const filhos = estado.tokens[i + 1].children;
      const fotos = filhos.filter((c) => c.type === "image" && !/^(qr:|anim:|https:\/\/(www\.)?(youtube\.com|youtu\.be))/.test(c.attrGet("src")));
      if (!fotos.length || fotos.length !== filhos.filter((c) => c.type === "image").length || !so(filhos, ["image", "softbreak"])) return;
      const fim = estado.tokens[i + 2];
      if (fotos.length === 1) {
        const [src, posicao] = fotos[0].attrGet("src").split("#");
        fotos[0].attrSet("src", src); fotos[0].meta = { figura: "unica" };
        t.tag = fim.tag = "figure"; t.attrSet("class", `foto${POSICOES.has(posicao) ? ` foto-${posicao}` : ""}`);
      } else {
        fotos.forEach((f) => { f.attrSet("src", f.attrGet("src").split("#")[0]); f.meta = { figura: "galeria" }; });
        t.tag = fim.tag = "div"; t.attrSet("class", "galeria");
      }
    });
  });

  /* animação sozinha no parágrafo vira figura com legenda e controles */
  md.core.ruler.push("animacoes", (estado) => {
    estado.tokens.forEach((t, i) => {
      if (t.type !== "paragraph_open") return;
      const filhos = estado.tokens[i + 1].children;
      const imagens = filhos.filter((c) => c.type === "image");
      if (imagens.length !== 1 || !imagens[0].attrGet("src").startsWith("anim:") || !so(filhos, ["image"])) return;
      imagens[0].meta = { figura: "animacao" };
      t.tag = estado.tokens[i + 2].tag = "figure";
      t.attrSet("class", "animacao");
    });
  });

  /* > [!NOTA] texto  vira caixa; > [!DESTAQUE] vira citação em destaque */
  md.core.ruler.push("caixas", (estado) => {
    estado.tokens.forEach((t, i) => {
      if (t.type !== "blockquote_open") return;
      const filhos = estado.tokens[i + 2]?.type === "inline" ? estado.tokens[i + 2].children : [];
      const m = /^\[!(NOTA|DICA|ATENÇÃO|QUADRO|DESTAQUE)\]\s*/i.exec(filhos[0]?.content || "");
      if (!m || filhos[0].type !== "text") return;
      const tipo = m[1].toUpperCase();
      filhos[0].content = filhos[0].content.slice(m[0].length);
      if (!filhos[0].content && filhos[1]?.type === "softbreak") filhos.splice(0, 2);
      t.attrSet("class", tipo === "DESTAQUE" ? "destaque" : `quadro quadro-${slugificar(tipo)}`);
      if (CAIXAS[tipo]) t.attrSet("data-titulo", CAIXAS[tipo]);
    });
  });

  /* [texto](pub:slug) aponta para outra publicação e o build confere se ela existe */
  md.core.ruler.push("publicacoes", (estado) => {
    for (const t of estado.tokens) for (const c of t.children || []) {
      const href = c.type === "link_open" ? c.attrGet("href") : "";
      if (!href?.startsWith("pub:")) continue;
      const slug = href.slice(4);
      if (!slugs.has(slug)) throw new Error(`link para publicação que não está no ar: ${slug}`);
      c.attrSet("href", `/newsletter/${slug}/`);
    }
  });

  const linkPadrao = md.renderer.rules.link_open || ((t, i, o, e, s) => s.renderToken(t, i, o));
  md.renderer.rules.link_open = (tokens, i, o, e, self) => {
    if (/^https?:\/\//.test(tokens[i].attrGet("href"))) { tokens[i].attrSet("rel", "noopener noreferrer"); }
    return linkPadrao(tokens, i, o, e, self);
  };

  md.renderer.rules.image = (tokens, i, opcoes, env, self) => {
    const t = tokens[i];
    const src = t.attrGet("src");
    const alt = self.renderInlineAsText(t.children, opcoes, env);
    if (src.startsWith("qr:")) return qr(src.slice(3), alt);
    if (src.startsWith("anim:")) return animacao(raiz, src.slice(5), alt, t.attrGet("title"), t.meta?.figura === "animacao");
    const yt = YOUTUBE.exec(src);
    if (yt) return `<span class="midia midia-video"><iframe src="https://www.youtube-nocookie.com/embed/${yt[1]}" title="${esc(alt || "Vídeo")}" loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></span>`;
    if (/\.(mp4|webm)$/i.test(src)) return `<video class="midia" src="${esc(src)}" controls preload="metadata" playsinline aria-label="${esc(alt)}"></video>`;
    if (/\.mp3$/i.test(src)) return `<audio class="midia" src="${esc(src)}" controls preload="none" aria-label="${esc(alt)}"></audio>`;
    const img = `<img class="midia" src="${esc(src)}" alt="${esc(alt)}"${dimensoes(raiz, src)} loading="lazy" decoding="async" />`;
    const legenda = t.attrGet("title") ? `<figcaption>${esc(t.attrGet("title"))}</figcaption>` : "";
    return t.meta?.figura === "galeria" ? `<figure>${img}${legenda}</figure>` : img + legenda;
  };

  md.renderer.rules.table_open = () => '<div class="tabela" tabindex="0" role="region" aria-label="Tabela"><table>';
  md.renderer.rules.table_close = () => "</table></div>";

  /* um único parse: a regra "ancoras" alimenta o sumário e não pode rodar duas vezes */
  const env = {};
  const tokens = md.parse(corpo, env);
  return { html: md.renderer.render(tokens, md.options, env), sumario, texto: textoPuro(tokens) };
}

/* ![descrição](anim:nome#16x9 "legenda"): iframe isolado; o build confere o arquivo e copia para o site */
function animacao(raiz, ref, alt, legenda, figura) {
  const [nome, proporcao = "16x9"] = ref.split("#");
  if (!NOME.test(nome)) throw new Error(`nome de animação inválido: ${nome}`);
  if (!PROPORCOES.has(proporcao)) throw new Error(`proporção de animação inválida: ${proporcao} (use ${[...PROPORCOES].join(", ")})`);
  if (raiz && !existsSync(caminhoAnimacao(raiz, nome))) throw new Error(`animação não encontrada: animacoes/${nome}.html`);
  const quadro = `<iframe class="animacao-quadro" src="/animacoes/${nome}.html" title="${esc(alt || "Animação")}" sandbox="allow-scripts" referrerpolicy="no-referrer" loading="lazy" allowfullscreen></iframe>`;
  if (!figura) return quadro;
  const controles = `<span class="animacao-controles"><button type="button" class="btn btn-fino" data-anim-reiniciar>Reiniciar</button><button type="button" class="btn btn-fino" data-anim-tela-cheia>Tela cheia</button></span>`;
  return `<span class="animacao-proporcao animacao-${proporcao}">${quadro}</span><figcaption>${legenda ? esc(legenda) : ""}${controles}</figcaption>`;
}

/* QR gerado no build a partir do link: ![legenda](qr:https://...) */
function qr(destino, legenda) {
  if (!destino.startsWith("https://")) return esc(legenda);
  const svg = svgQR.render(QRCode.create(destino), { margin: 2, width: 160 });
  return `<span class="midia qr"><a href="${esc(destino)}" rel="noopener noreferrer" aria-label="${esc(legenda || destino)}">${svg}</a><span>${esc(legenda || destino)}</span></span>`;
}

export function dimensoes(raiz, src) {
  const midia = src.startsWith("/midia/");
  if (!raiz || !(midia || src.startsWith("/assets/")) || src.includes("..") || /\.(mp4|webm|mp3)$/i.test(src)) return "";
  const caminho = join(raiz, midia ? ".cache" : "", decodeURIComponent(src));
  if (!existsSync(caminho)) throw new Error(`imagem não encontrada: ${src}`);
  const { width, height } = imageSize(readFileSync(caminho));
  return ` width="${width}" height="${height}"`;
}

function textoPuro(tokens) {
  const partes = [];
  for (const t of tokens) {
    if (t.type === "fence" || t.type === "code_block") partes.push(t.content);
    if (t.type === "inline") partes.push(t.children.map((c) => c.content).join(""));
  }
  return partes.join(" ").replace(/\s+/g, " ").trim();
}
