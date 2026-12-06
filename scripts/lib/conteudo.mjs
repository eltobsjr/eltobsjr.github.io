import { parse } from "yaml";
import { listarPublicacoes } from "./db.mjs";
import { slugificar } from "./util.mjs";

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const RESERVADOS = new Set(["privacidade"]);
export const MIDIA = /\/midia\/([a-z0-9][a-z0-9._-]*)/g;

export function separarFrontmatter(texto) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(texto);
  if (!m) throw new Error("falta o bloco de metadados entre linhas ---");
  return { meta: parse(m[1]) || {}, corpo: m[2] };
}

export const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Fortaleza" }).format(new Date());

/* Limpa o que veio do painel ou de um arquivo e devolve os campos do banco. */
export function normalizar(e = {}) {
  const texto = (v) => String(v ?? "").trim();
  const tags = Array.isArray(e.tags) ? e.tags : texto(e.tags).split(",");
  return {
    slug: texto(e.slug) || slugificar(texto(e.titulo)).slice(0, 100).replace(/-+$/, ""),
    titulo: texto(e.titulo), subtitulo: texto(e.subtitulo), descricao: texto(e.descricao), categoria: texto(e.categoria),
    tags: tags.map(texto).filter(Boolean), corpo: String(e.corpo ?? "").replace(/\r\n/g, "\n"),
    capa: texto(e.capa), capa_alt: texto(e.capa_alt ?? e.capaAlt), capa_legenda: texto(e.capa_legenda ?? e.capaLegenda), status: texto(e.status) || "rascunho",
    destaque: e.destaque === true, data: texto(e.data) || hoje(),
  };
}

/* Rascunho só precisa de título, slug e categoria; publicar exige o resto. */
export function validar(p, config) {
  const erros = [];
  if (!p.titulo || p.titulo.length > 200) erros.push("título obrigatório, com até 200 caracteres");
  if (!SLUG.test(p.slug) || p.slug.length > 100 || RESERVADOS.has(p.slug)) erros.push(`slug inválido ou reservado: ${p.slug}`);
  if (!config.categorias.includes(p.categoria)) erros.push(`categoria fora de newsletter.config.json: ${p.categoria}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.data) || Number.isNaN(Date.parse(p.data))) erros.push("data deve ser AAAA-MM-DD");
  if (!["rascunho", "publicado"].includes(p.status)) erros.push("status deve ser rascunho ou publicado");
  if (p.capa && !/^(\/midia\/|\/assets\/|https:\/\/)/.test(p.capa)) erros.push("capa deve ser uma imagem enviada, /assets/ ou https://");
  if (p.capa && !p.capa_alt) erros.push("descreva a capa (texto alternativo)");
  if (p.status === "publicado") {
    if (!p.descricao) erros.push("para publicar, escreva o resumo");
    if (!p.corpo.trim()) erros.push("para publicar, escreva o texto");
    if (/!\[\s*\]\(/.test(p.corpo)) erros.push("há imagem sem descrição");
  }
  return erros;
}

export const minutosDeLeitura = (corpo) => Math.max(1, Math.ceil(corpo.split(/\s+/).filter(Boolean).length / 200));

export function paraEdicao(p, config) {
  return { ...p, capaAlt: p.capa_alt, capaLegenda: p.capa_legenda, autor: config.autor, minutos: minutosDeLeitura(p.corpo), url: `/newsletter/${p.slug}/` };
}

/* Publicações do banco, validadas. Sem banco, a lista é vazia. */
export async function lerEdicoes(db, config, { rascunhos = false } = {}) {
  if (!db) return [];
  return (await listarPublicacoes(db, { rascunhos })).map((linha) => {
    const erros = validar(linha, config);
    if (erros.length) throw new Error(`publicação "${linha.slug}":\n  - ${erros.join("\n  - ")}`);
    return paraEdicao(linha, config);
  });
}
