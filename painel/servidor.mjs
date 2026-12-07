/* Painel privado: roda só neste computador (127.0.0.1) e fala direto com o banco.
   Nunca é publicado. Uso: npm run painel */
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { lerConfig } from "../scripts/lib/config.mjs";
import { lerEdicoes, normalizar, paraEdicao, validar, MIDIA } from "../scripts/lib/conteudo.mjs";
import { conectar, listarPublicacoes, obterPublicacao, salvarPublicacao } from "../scripts/lib/db.mjs";
import { renderizar } from "../scripts/lib/markdown.mjs";
import { criarMidia } from "../scripts/lib/midia.mjs";
import { artigo } from "../scripts/lib/templates.mjs";
import { CSP_ANIMACAO, NOME, lerAnimacao, listarAnimacoes } from "../scripts/lib/animacoes.mjs";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".gif": "image/gif", ".mp3": "audio/mpeg", ".pdf": "application/pdf", ".webm": "video/webm", ".svg": "image/svg+xml", ".mp4": "video/mp4" };
const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob: https:; frame-src 'self' https://www.youtube-nocookie.com; object-src 'none'; frame-ancestors 'none'; base-uri 'none'";

export const publicarSite = () => promisify(execFile)("gh", ["workflow", "run", "static.yml", "--ref", "main"], { cwd: RAIZ, timeout: 30000 });

export function criarPainel({ db, config, midia, token, porta, publicar = publicarSite, raiz = RAIZ }) {
  const hosts = [`127.0.0.1:${porta}`, `localhost:${porta}`];
  const segredo = Buffer.from(token);
  const autorizado = (t) => { const b = Buffer.from(String(t || "")); return b.length === segredo.length && timingSafeEqual(b, segredo); };
  const falhar = (status, erro) => { throw Object.assign(new Error(erro), { status }); };

  async function corpo(req, limite) {
    const partes = []; let total = 0;
    for await (const p of req) { total += p.length; if (total > limite) falhar(413, "arquivo ou texto grande demais"); partes.push(p); }
    return Buffer.concat(partes);
  }
  const json = async (req) => JSON.parse((await corpo(req, 1_000_000)).toString() || "{}");

  const publicados = async (mais) => new Set([...(await db.query("select slug from publicacoes where status = 'publicado'")).map((l) => l.slug), mais].filter(Boolean));
  /* outras publicações que citam esta com (pub:slug): tirá-la do ar quebraria o build */
  const citadaPor = async (slug, id) => (await db.query("select slug from publicacoes where id <> $2 and status = 'publicado' and position($1 in corpo) > 0", [`(pub:${slug})`, id])).map((l) => l.slug);

  async function gravar(dados, id) {
    const p = normalizar(dados);
    const erros = validar(p, config);
    if (erros.length) falhar(400, erros.join("; "));
    if (p.status === "publicado") {
      /* garante que o build não vai quebrar: imagens existem e o texto renderiza */
      for (const m of `${p.corpo} ${p.capa}`.matchAll(MIDIA)) await midia.baixar(m[1].replace(/[.]+$/, ""), join(raiz, ".cache/midia"));
      try { renderizar(p.corpo, raiz, { slugs: await publicados(p.slug) }); } catch (e) { falhar(400, e.message); }
    }
    const antes = id && (await obterPublicacao(db, id));
    if (antes?.status === "publicado" && (p.status !== "publicado" || p.slug !== antes.slug)) {
      const citam = await citadaPor(antes.slug, id);
      if (citam.length) falhar(409, `não dá para tirar do ar ou renomear: citada por ${citam.join(", ")}`);
    }
    try {
      const novo = await salvarPublicacao(db, p, id);
      if (!novo) falhar(404, "publicação não encontrada");
      return { id: novo, slug: p.slug };
    } catch (e) { if (e.code === "23505") falhar(409, `já existe uma publicação com o slug ${p.slug}`); throw e; }
  }

  /* páginas de pré-visualização: ficam só na memória e somem ao fechar o painel */
  const paginas = new Map();
  const AVISO = '<p style="position:fixed;inset:auto 12px 12px auto;z-index:99;margin:0;padding:6px 12px;border:1px solid #f59e0b;border-radius:8px;background:#1c1405;color:#fcd34d;font:12px/1.4 monospace">Pré-visualização: é assim que a página fica no site. Curtidas, comentários e links entre páginas só funcionam depois de publicar.</p>';

  const rotas = [
    ["GET", /^estado$/, () => ({ categorias: config.categorias, upload: midia.podeEnviar })],
    ["GET", /^animacoes$/, () => listarAnimacoes(raiz)],
    ["GET", /^publicacoes$/, () => db.query(`select p.id, p.slug, p.titulo, p.status, to_char(p.data, 'YYYY-MM-DD') as data,
        (select count(*)::int from curtidas c where c.publicacao_id = p.id) as curtidas,
        (select count(*)::int from comentarios c where c.publicacao_id = p.id and c.status = 'pendente') as pendentes
      from publicacoes p order by p.data desc, p.id desc`)],
    ["GET", /^publicacoes\/(\d+)$/, async (_, id) => (await obterPublicacao(db, id)) || falhar(404, "publicação não encontrada")],
    ["POST", /^publicacoes$/, async (req) => gravar(await json(req))],
    ["PUT", /^publicacoes\/(\d+)$/, async (req, id) => gravar(await json(req), id)],
    ["DELETE", /^publicacoes\/(\d+)$/, async (_, id) => {
      const p = await obterPublicacao(db, id), citam = p?.status === "publicado" ? await citadaPor(p.slug, id) : [];
      if (citam.length) falhar(409, `citada por ${citam.join(", ")}; remova os links antes`);
      await db.query("delete from publicacoes where id = $1", [id]); return {};
    }],
    ["DELETE", /^publicacoes\/(\d+)\/curtidas$/, async (_, id) => { await db.query("delete from curtidas where publicacao_id = $1", [id]); return {}; }],
    ["POST", /^previa$/, async (req) => {
      const { corpo: texto, slug } = await json(req);
      for (const m of String(texto).matchAll(MIDIA)) await midia.baixar(m[1].replace(/[.]+$/, ""), join(raiz, ".cache/midia"));
      try { return { html: renderizar(String(texto), raiz, { slugs: await publicados(slug) }).html }; } catch (e) { return falhar(400, e.message); }
    }],
    ["POST", /^pagina$/, async (req) => {
      const p = normalizar(await json(req));
      const erros = validar({ ...p, status: "rascunho" }, config);
      if (erros.length) falhar(400, erros.join("; "));
      const outras = (await lerEdicoes(db, config)).filter((o) => o.slug !== p.slug);
      for (const m of `${p.corpo} ${p.capa} ${outras.map((o) => o.capa).join(" ")}`.matchAll(MIDIA)) await midia.baixar(m[1].replace(/[.]+$/, ""), join(raiz, ".cache/midia"));
      let r;
      try { r = renderizar(p.corpo, raiz, { slugs: await publicados(p.slug) }); } catch (e) { return falhar(400, e.message); }
      /* renderiza como publicada, que é como a página vai aparecer no site */
      const html = artigo(config, paraEdicao({ ...p, status: "publicado" }, config), r, outras, raiz).replace(/<body[^>]*>/, (b) => b + AVISO);
      const id = randomBytes(12).toString("base64url");
      paginas.set(id, html);
      if (paginas.size > 20) paginas.delete(paginas.keys().next().value);
      return { url: `/previa/${id}` };
    }],
    ["POST", /^midias$/, async (req) => ({ url: `/midia/${await midia.enviar(await corpo(req, 30_000_000), req.headers["content-type"])}` })],
    ["GET", /^comentarios$/, () => db.query("select c.id, c.nome, c.texto, c.status, c.criado_em, p.titulo from comentarios c join publicacoes p on p.id = c.publicacao_id order by (c.status = 'pendente') desc, c.criado_em desc limit 300")],
    ["PUT", /^comentarios\/(\d+)$/, async (req, id) => {
      const { nome, texto, status } = await json(req);
      await db.query("update comentarios set nome = $1, texto = $2, status = $3 where id = $4", [nome, texto, status, id]);
      return {};
    }],
    ["DELETE", /^comentarios\/(\d+)$/, async (_, id) => { await db.query("delete from comentarios where id = $1", [id]); return {}; }],
    ["POST", /^publicar-site$/, async () => { try { await publicar(); } catch (e) { falhar(502, "não consegui iniciar o deploy: " + String(e.stderr || e.message).slice(0, 200)); } return {}; }],
  ];

  return async (req, res) => {
    const enviar = (status, tipo, dados, politica = CSP) => res.writeHead(status, { "Content-Type": tipo, "Content-Security-Policy": politica, "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Cache-Control": "no-store" }).end(dados);
    try {
      /* só atende quem chamou pelo endereço local: bloqueia DNS rebinding */
      if (!hosts.includes(req.headers.host)) falhar(403, "host recusado");
      const caminho = new URL(req.url, "http://painel").pathname;
      if (caminho.startsWith("/api/")) {
        /* outra aba do navegador não conhece o token e não passa da origem */
        if (req.headers.origin && !hosts.includes(req.headers.origin.replace(/^http:\/\//, ""))) falhar(403, "origem recusada");
        if (!autorizado(req.headers["x-painel-token"])) falhar(401, "abra o painel pelo link mostrado no terminal");
        for (const [metodo, padrao, acao] of rotas) {
          const m = req.method === metodo && padrao.exec(caminho.slice(5));
          if (m) return enviar(200, "application/json", JSON.stringify(await acao(req, m[1])));
        }
        falhar(404, "rota desconhecida");
      }
      if (req.method !== "GET") falhar(405, "método não permitido");
      /* animação da prévia: mesma CSP do site, sem rede, e isolada como no iframe */
      const animacaoPedida = /^\/animacoes\/([a-z0-9][a-z0-9-]*)\.html$/.exec(caminho);
      if (animacaoPedida && !listarAnimacoes(raiz).includes(animacaoPedida[1])) falhar(404, "animação não encontrada");
      if (animacaoPedida && NOME.test(animacaoPedida[1])) return enviar(200, "text/html; charset=utf-8", lerAnimacao(raiz, animacaoPedida[1]), `${CSP_ANIMACAO}; sandbox allow-scripts`);
      const paginaPedida = /^\/previa\/([\w-]{16})$/.exec(caminho);
      if (paginaPedida) return enviar(paginas.has(paginaPedida[1]) ? 200 : 404, "text/html; charset=utf-8", paginas.get(paginaPedida[1]) || "pré-visualização expirada: gere de novo pelo painel");
      const midiaPedida = /^\/midia\/([a-z0-9][a-z0-9._-]*)$/.exec(caminho);
      const arquivo = caminho === "/" ? join(raiz, "painel/index.html")
        : caminho === "/painel.js" ? join(raiz, "painel/painel.js")
        : midiaPedida ? await midia.baixar(midiaPedida[1], join(raiz, ".cache/midia"))
        : /^\/assets\/[\w/.-]+$/.test(caminho) && !caminho.includes("..") ? join(raiz, caminho)
        : falhar(404, "não encontrado");
      enviar(200, TIPOS[extname(arquivo)] || "application/octet-stream", await readFile(arquivo));
    } catch (e) {
      if (!e.status) console.error(e.message);
      enviar(e.status || (e.code === "ENOENT" ? 404 : 500), "application/json", JSON.stringify({ erro: e.status ? e.message : "falha interna (veja o terminal)" }));
    }
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.env.DATABASE_URL) { console.error("Falta DATABASE_URL no .env. Siga docs/NEWSLETTER.md."); process.exit(1); }
  const porta = Number(process.env.PAINEL_PORTA) || 4180;
  const token = randomBytes(24).toString("base64url");
  createServer(criarPainel({ db: conectar(process.env.DATABASE_URL), config: lerConfig(RAIZ), midia: criarMidia(), token, porta }))
    .listen(porta, "127.0.0.1", () => console.log(`Painel (só neste computador): http://127.0.0.1:${porta}/#${token}`));
}
