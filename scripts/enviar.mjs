/* Envia uma edição pelo Buttondown. Por padrão só cria/atualiza o RASCUNHO.
   Disparo real: npm run enviar -- <slug> --modo enviar --confirmar <slug> */
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { lerConfig } from "./lib/config.mjs";
import { lerEdicoes } from "./lib/conteudo.mjs";
import { conectar } from "./lib/db.mjs";
import { absoluta } from "./lib/util.mjs";

const API = "https://api.buttondown.com/v1";

export function montarEmail(config, e) {
  const url = absoluta(config.siteUrl, e.url);
  const corpo = e.corpo.replace(/(\]\()\/(?!\/)/g, `$1${config.siteUrl}/`).replace(/!\[([^\]]*)\]\(qr:/g, "[$1](").trim();
  return {
    subject: e.titulo,
    body: `<!-- buttondown-editor-mode: plaintext -->\n${e.subtitulo ? `*${e.subtitulo}*\n\n` : ""}${corpo}\n\n---\n\n[Ler no site](${url})`,
    canonical_url: url,
    slug: e.slug,
    description: e.descricao,
  };
}

export async function enviar({ slug, modo = "rascunho", confirmar, config, edicoes, chave, buscar = fetch }) {
  if (!["rascunho", "enviar"].includes(modo)) throw new Error("--modo deve ser rascunho ou enviar");
  const edicao = edicoes.find((e) => e.slug === slug);
  if (!edicao) throw new Error(`edição publicada não encontrada: ${slug}`);
  if (edicao.status !== "publicado") throw new Error("a edição ainda é rascunho; mude o status para publicado");
  if (modo === "enviar" && confirmar !== slug) throw new Error(`envio não confirmado: repita o slug em --confirmar (${slug})`);
  if (!chave) throw new Error("BUTTONDOWN_API_KEY não definida");

  const email = montarEmail(config, edicao);
  if (modo === "enviar") {
    const no = await buscar(email.canonical_url, { method: "HEAD" });
    if (!no.ok) throw new Error(`a página ${email.canonical_url} ainda não está no ar (HTTP ${no.status}); faça o deploy antes`);
  }

  const api = async (url, metodo = "GET", corpo) => {
    const r = await buscar(url, { method: metodo, headers: { Authorization: `Token ${chave}`, "Content-Type": "application/json" }, body: corpo && JSON.stringify(corpo) });
    const dados = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`Buttondown ${metodo} respondeu ${r.status}: ${dados.code || ""} ${dados.detail ? JSON.stringify(dados.detail) : ""}`.trim());
    return dados;
  };

  let existentes = [];
  for (let url = `${API}/emails`; url;) {
    if (!url.startsWith(API)) throw new Error("paginação apontou para fora da API");
    const p = await api(url);
    existentes.push(...p.results.filter((x) => x.canonical_url === email.canonical_url && x.status !== "deleted"));
    url = p.next;
  }
  const jaFoi = existentes.find((x) => x.status !== "draft");
  if (jaFoi) throw new Error(`esta edição já foi enviada ou está na fila (status ${jaFoi.status}); nada foi disparado`);

  /* sempre nasce como rascunho: o padrão da API é "about_to_send" */
  const rascunho = existentes[0]
    ? await api(`${API}/emails/${existentes[0].id}`, "PATCH", email)
    : await api(`${API}/emails`, "POST", { ...email, status: "draft" });
  const id = rascunho.id || existentes[0].id;
  if (modo === "rascunho") return { id, status: "draft" };
  await api(`${API}/emails/${id}`, "PATCH", { status: "about_to_send" });
  return { id, status: "about_to_send" };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const args = process.argv.slice(2);
  const opcao = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
  try {
    const config = lerConfig(raiz);
    const r = await enviar({ slug: args[0], modo: opcao("--modo") || "rascunho", confirmar: opcao("--confirmar"), config, edicoes: await lerEdicoes(process.env.DATABASE_URL && conectar(process.env.DATABASE_URL), config), chave: process.env.BUTTONDOWN_API_KEY });
    console.log(r.status === "draft" ? `Rascunho pronto no Buttondown (id ${r.id}). Nada foi enviado.` : `Envio solicitado (id ${r.id}). Para desfazer, volte o status para rascunho no painel do Buttondown nos próximos minutos.`);
  } catch (e) {
    console.error("Erro:", e.message);
    process.exit(1);
  }
}
