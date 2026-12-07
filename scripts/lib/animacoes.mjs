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

/* Prelúdio de tema, injetado em toda animação: fundo transparente, cores do site em variáveis CSS
   (--tinta, --suave, --linha, --cartao, --acento, --acento2, --ok, --erro, --aviso, --sobre) e o atributo
   data-tema="dark|light" na raiz. O iframe é isolado e não lê a página: ele avisa que abriu e o site responde
   com o tema, por mensagem, também quando a pessoa troca de tema. */
export const PRELUDIO = `<style>
:root{--tinta:#f1f1f4;--suave:#b4b4bf;--linha:rgba(255,255,255,.28);--cartao:rgba(255,255,255,.07);--acento:#a78bfa;--acento2:#22d3ee;--ok:#34d399;--erro:#f87171;--aviso:#fbbf24;--sobre:#0b0b0e;color-scheme:dark}
:root[data-tema="light"]{--tinta:#0b0b0e;--suave:#3a3a44;--linha:rgba(10,10,10,.3);--cartao:rgba(10,10,10,.06);--acento:#6d28d9;--acento2:#0e7490;--ok:#047857;--erro:#b91c1c;--aviso:#b45309;--sobre:#fff;color-scheme:light}
html,body{background:transparent;color:var(--tinta);margin:0}
</style>
<script>
(function(){var R=document.documentElement;function t(x){R.dataset.tema=x==="light"?"light":"dark"}
t(matchMedia("(prefers-color-scheme: light)").matches?"light":"dark");
addEventListener("message",function(e){if(e.source===parent&&e.data&&e.data.tema)t(e.data.tema)});
function oi(){try{parent.postMessage({anim:"pronto"},"*")}catch(e){}}
oi();addEventListener("DOMContentLoaded",oi);addEventListener("load",oi)})();
</script>`;

/* o arquivo sai com a CSP logo no começo, antes de qualquer script */
export function prepararAnimacao(html) {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${CSP_ANIMACAO}">${PRELUDIO}`;
  return /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (h) => h + meta) : meta + html;
}

export function lerAnimacao(raiz, nome) {
  if (!NOME.test(nome)) throw new Error(`nome de animação inválido: ${nome}`);
  const arquivo = caminhoAnimacao(raiz, nome);
  if (!existsSync(arquivo)) throw new Error(`animação não encontrada: animacoes/${nome}.html`);
  return prepararAnimacao(readFileSync(arquivo, "utf8"));
}
