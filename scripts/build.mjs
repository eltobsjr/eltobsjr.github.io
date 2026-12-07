/* Gera o site publicável em _site/. Uso: node scripts/build.mjs [--rascunhos] */
import { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { lerConfig } from "./lib/config.mjs";
import { lerEdicoes, MIDIA } from "./lib/conteudo.mjs";
import { conectar } from "./lib/db.mjs";
import { criarMidia } from "./lib/midia.mjs";
import { renderizar } from "./lib/markdown.mjs";
import { animacoesCitadas, lerAnimacao } from "./lib/animacoes.mjs";
import { artigo, hub, privacidade, secaoInicial } from "./lib/templates.mjs";
import { rss, sitemap } from "./lib/feeds.mjs";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const MARCADOR = "<!-- newsletter:secao -->";

export async function construir({ raiz = RAIZ, saida = join(raiz, "_site"), banco, midia, rascunhos = false, env = process.env } = {}) {
  const config = lerConfig(raiz, env);
  banco ??= env.DATABASE_URL ? conectar(env.DATABASE_URL) : null;
  midia ??= criarMidia(env);
  const edicoes = await lerEdicoes(banco, config, { rascunhos });
  const chaves = new Set(edicoes.flatMap((e) => [...`${e.corpo} ${e.capa}`.matchAll(MIDIA)].map((m) => m[1].replace(/[.]+$/, ""))));
  const baixadas = [];
  for (const chave of chaves) baixadas.push([chave, await midia.baixar(chave, join(raiz, ".cache/midia"))]);
  const publicadas = edicoes.filter((e) => e.status === "publicado");
  const gravar = (caminho, texto) => { const alvo = join(saida, caminho); mkdirSync(dirname(alvo), { recursive: true }); writeFileSync(alvo, texto); };

  rmSync(saida, { recursive: true, force: true });
  mkdirSync(saida, { recursive: true });
  cpSync(join(raiz, "assets"), join(saida, "assets"), { recursive: true });

  for (const [chave, origem] of baixadas) { mkdirSync(join(saida, "midia"), { recursive: true }); copyFileSync(origem, join(saida, "midia", chave)); }

  /* animações citadas nos textos: copiadas com a CSP sem rede; arquivo ausente quebra o build */
  for (const nome of new Set(edicoes.flatMap((e) => animacoesCitadas(e.corpo)))) gravar(`animacoes/${nome}.html`, lerAnimacao(raiz, nome));

  const index = readFileSync(join(raiz, "index.html"), "utf8");
  if (!index.includes(MARCADOR)) throw new Error(`index.html sem o marcador ${MARCADOR}`);
  gravar("index.html", index.replace(MARCADOR, () => secaoInicial(config, edicoes, raiz)));

  const renderizadas = edicoes.map((edicao) => ({ edicao, ...renderizar(edicao.corpo, raiz, { slugs: new Set(edicoes.map((e) => e.slug)) }) }));
  gravar("newsletter/index.html", hub(config, edicoes, raiz));
  gravar("newsletter/privacidade/index.html", privacidade(config));
  for (const r of renderizadas) gravar(`newsletter/${r.edicao.slug}/index.html`, artigo(config, r.edicao, r, edicoes, raiz));

  gravar("newsletter/busca.json", JSON.stringify(renderizadas.map((r) => ({ slug: r.edicao.slug, texto: r.texto }))));
  gravar("newsletter/rss.xml", rss(config, renderizadas.filter((r) => r.edicao.status === "publicado")));
  gravar("sitemap.xml", sitemap(config, publicadas));
  gravar("robots.txt", `User-agent: *\nAllow: /\nSitemap: ${config.siteUrl}/sitemap.xml\n`);
  return { config, edicoes, saida };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.env.DATABASE_URL) console.warn("AVISO: sem DATABASE_URL, o site é gerado sem publicações.");
  const { config, edicoes, saida } = await construir({ rascunhos: process.argv.includes("--rascunhos") });
  console.log(`_site gerado em ${saida}: ${edicoes.length} edição(ões). Curtidas e comentários: ${config.interacoes.ativa ? "ligados" : "desligados (faltam API_URL e TURNSTILE_SITE_KEY)"}.`);
}
