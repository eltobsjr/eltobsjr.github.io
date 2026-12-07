/* Animações em HTML: arquivos autocontidos em animacoes/<nome>.html, mostrados no texto
   por ![descrição](anim:nome#16x9 "legenda"). Rodam num iframe isolado (sandbox sem
   allow-same-origin) e, por esta CSP, sem acesso à rede: só o que está no próprio arquivo. */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const NOME = /^[a-z0-9][a-z0-9-]{0,60}$/;
export const PROPORCOES = new Set(["16x9", "4x3", "1x1", "21x9"]);
export const ANIM = /anim:([a-z0-9][a-z0-9-]{0,60})/g;

/* nada de rede: script e estilo só dentro do arquivo; fontes do Google e imagens embutidas (data:) são permitidas */
export const CSP_ANIMACAO = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com data:; img-src data:; media-src data:; base-uri 'none'; form-action 'none'";

export const caminhoAnimacao = (raiz, nome) => join(raiz, "animacoes", `${nome}.html`);

/* nomes das animações citadas num texto */
export const animacoesCitadas = (texto) => [...new Set([...String(texto).matchAll(ANIM)].map((m) => m[1]))];

export function listarAnimacoes(raiz) {
  const pasta = join(raiz, "animacoes");
  if (!existsSync(pasta)) return [];
  return readdirSync(pasta).filter((f) => f.endsWith(".html") && NOME.test(f.slice(0, -5))).map((f) => f.slice(0, -5)).sort();
}

/* o arquivo sai com a CSP logo no começo, antes de qualquer script */
export function prepararAnimacao(html) {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${CSP_ANIMACAO}">`;
  return /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (h) => h + meta) : meta + html;
}

export function lerAnimacao(raiz, nome) {
  if (!NOME.test(nome)) throw new Error(`nome de animação inválido: ${nome}`);
  const arquivo = caminhoAnimacao(raiz, nome);
  if (!existsSync(arquivo)) throw new Error(`animação não encontrada: animacoes/${nome}.html`);
  return prepararAnimacao(readFileSync(arquivo, "utf8"));
}
