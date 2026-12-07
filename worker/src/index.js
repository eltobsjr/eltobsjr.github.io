/* API pública do site (Cloudflare Worker). Só faz três coisas: ler interações,
   curtir e receber comentário pendente (e, quando ligado, inscrição por e-mail).
   NÃO existe rota para criar, editar ou apagar publicação: isso só o painel local faz. */
import { neon } from "@neondatabase/serverless";

const EMAIL = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[a-z¡-￿]{2,}$/i;
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const LIMITE_CORPO = 4096;

class Recusa extends Error { constructor(status, code) { super(code); this.status = status; this.code = code; } }
const recusar = (status, code) => { throw new Recusa(status, code); };

async function lerCorpo(request) {
  if (!(request.headers.get("Content-Type") || "").startsWith("application/json")) recusar(415, "invalid_request");
  const texto = await request.text();
  if (texto.length > LIMITE_CORPO) recusar(413, "invalid_request");
  let dados;
  try { dados = JSON.parse(texto); } catch { recusar(400, "invalid_request"); }
  if (!dados || typeof dados !== "object") recusar(400, "invalid_request");
  /* armadilha: robô preencheu o campo invisível */
  if (dados.website) recusar(400, "rejected");
  return dados;
}

async function exigirHumano(env, token, ip) {
  if (!env.TURNSTILE_SECRET) recusar(503, "not_configured");
  if (typeof token !== "string" || !token || token.length > 2048) recusar(400, "captcha_failed");
  const form = new FormData();
  form.append("secret", env.TURNSTILE_SECRET);
  form.append("response", token);
  if (ip) form.append("remoteip", ip);
  const r = await (await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form, signal: AbortSignal.timeout(8000) })).json();
  if (!r.success) { console.warn("turnstile", JSON.stringify(r["error-codes"] || [])); recusar(400, "captcha_failed"); }
}

/* o banco guarda um código derivado do IP com um sal secreto, nunca o IP */
async function visitante(env, slug, ip) {
  const chave = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.SAL), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const assinatura = await crypto.subtle.sign("HMAC", chave, new TextEncoder().encode(`${slug}|${ip}`));
  return [...new Uint8Array(assinatura)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const banco = (env) => {
  if (env.DB) return env.DB;
  if (!env.DATABASE_URL) recusar(503, "not_configured");
  const sql = neon(env.DATABASE_URL);
  return { query: (t, p) => sql.query(t, p) };
};

async function interacao(env, request, slug, acao, ip, limitar) {
  if (!env.SAL) recusar(503, "not_configured");
  const db = banco(env);
  const [pub] = await db.query("select id from publicacoes where slug = $1 and status = 'publicado'", [slug]);
  if (!pub) recusar(404, "not_found");
  const quem = await visitante(env, slug, ip);
  const placar = async () => (await db.query("select count(*)::int as curtidas, coalesce(bool_or(visitante = $2), false) as curtiu from curtidas where publicacao_id = $1", [pub.id, quem]))[0];

  if (!acao && request.method === "GET") {
    const comentarios = await db.query("select nome, texto, criado_em from comentarios where publicacao_id = $1 and status = 'aprovado' order by criado_em, id limit 200", [pub.id]);
    return [200, { ...(await placar()), comentarios }];
  }
  if (request.method !== "POST") recusar(405, "method_not_allowed");
  const dados = await lerCorpo(request);
  await limitar();

  if (acao === "curtir") {
    const apagadas = await db.query("delete from curtidas where publicacao_id = $1 and visitante = $2 returning 1", [pub.id, quem]);
    if (!apagadas.length) await db.query("insert into curtidas (publicacao_id, visitante) values ($1, $2) on conflict do nothing", [pub.id, quem]);
    return [200, await placar()];
  }
  const nome = typeof dados.nome === "string" ? dados.nome.trim() : "";
  const texto = typeof dados.texto === "string" ? dados.texto.trim() : "";
  if (!nome || nome.length > 60 || !texto || texto.length > 1000) recusar(400, "invalid_comment");
  await exigirHumano(env, dados.token, ip);
  const [{ n }] = await db.query("select count(*)::int as n from comentarios where publicacao_id = $1 and visitante = $2 and status = 'pendente'", [pub.id, quem]);
  if (n >= 3) recusar(429, "too_many_pending");
  /* o status não é informado: o usuário do banco nem tem permissão para escolhê-lo */
  await db.query("insert into comentarios (publicacao_id, nome, texto, visitante) values ($1, $2, $3, $4)", [pub.id, nome, texto, quem]);
  return [202, { code: "pending_approval" }];
}

async function inscrever(env, request, ip, limitar) {
  if (request.method !== "POST") recusar(405, "method_not_allowed");
  if (!env.BUTTONDOWN_API_KEY || !env.TURNSTILE_SECRET) recusar(503, "not_configured");
  const dados = await lerCorpo(request);
  await limitar();
  const email = typeof dados.email === "string" ? dados.email.trim().toLowerCase() : "";
  if (email.length > 254 || !EMAIL.test(email)) recusar(400, "invalid_email");
  if (dados.consentimento !== true) recusar(400, "consent_required");
  await exigirHumano(env, dados.token, ip);

  /* sem "type": o Buttondown cria como não confirmado e envia o double opt-in */
  const r = await fetch("https://api.buttondown.com/v1/subscribers", {
    method: "POST",
    headers: { Authorization: `Token ${env.BUTTONDOWN_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ email_address: email, ...(ip && { ip_address: ip }) }),
    signal: AbortSignal.timeout(10000),
  });
  if (r.status === 201) return [202, { code: "pending_confirmation" }];
  const erro = await r.json().catch(() => ({}));
  /* duplicado responde igual a novo, para o formulário não revelar quem está na lista */
  if (["email_already_exists", "subscriber_already_exists"].includes(erro.code)) return [202, { code: "pending_confirmation" }];
  if (["email_invalid", "email_empty"].includes(erro.code)) recusar(400, "invalid_email");
  if (["email_blocked", "subscriber_blocked", "subscriber_suppressed", "ip_address_spammy"].includes(erro.code)) recusar(400, "rejected");
  if (r.status === 429 || erro.code === "rate_limited") recusar(429, "rate_limited");
  console.error("buttondown", r.status);
  recusar(502, "provider_error");
}

export default {
  async fetch(request, env) {
    const origem = request.headers.get("Origin") || "";
    const liberada = String(env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean).includes(origem);
    const cors = liberada ? { "Access-Control-Allow-Origin": origem, "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400" } : {};
    const responder = (status, corpo) => new Response(JSON.stringify({ ok: status < 300, ...corpo }), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", Vary: "Origin", ...cors } });

    try {
      const caminho = new URL(request.url).pathname;
      const rota = /^\/p\/([^/]+)(?:\/(curtir|comentarios))?$/.exec(caminho);
      if (caminho !== "/subscribe" && !(rota && SLUG.test(rota[1]) && rota[1].length <= 100)) recusar(404, "not_found");
      if (!liberada) recusar(403, "forbidden_origin");
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
      const ip = request.headers.get("CF-Connecting-IP") || "";
      const limitar = async () => { if (env.RATE_LIMITER && !(await env.RATE_LIMITER.limit({ key: ip || "sem-ip" })).success) recusar(429, "rate_limited"); };
      return responder(...(rota ? await interacao(env, request, rota[1], rota[2], ip, limitar) : await inscrever(env, request, ip, limitar)));
    } catch (e) {
      if (e instanceof Recusa) return responder(e.status, { code: e.code });
      console.error("falha", e.name); // nunca registra e-mail, texto ou IP
      return responder(502, { code: "provider_error" });
    }
  },
};
