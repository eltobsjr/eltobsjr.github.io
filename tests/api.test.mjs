import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/src/index.js";
import { criarBanco, publicar } from "./apoio.mjs";

const ORIGEM = "https://eltobsjr.github.io";

async function montar(t, { captcha = true } = {}) {
  const banco = await criarBanco(t);
  await publicar(banco);
  await publicar(banco, { slug: "oculta", status: "rascunho" });
  t.mock.method(console, "error", () => {});
  t.mock.method(globalThis, "fetch", async () => Response.json({ success: captcha }));
  /* o Worker roda com o usuário restrito, como em produção */
  const env = { DB: banco.como("site_api"), SAL: "sal-de-teste", TURNSTILE_SECRET: "s", ALLOWED_ORIGINS: ORIGEM };
  const pedir = async (caminho, { corpo, metodo = corpo ? "POST" : "GET", ip = "203.0.113.1", origem = ORIGEM, extra = {} } = {}) => {
    const r = await worker.fetch(new Request("https://w.dev" + caminho, { method: metodo, headers: { Origin: origem, "CF-Connecting-IP": ip, "Content-Type": "application/json" }, body: corpo && JSON.stringify(corpo) }), { ...env, ...extra });
    return { status: r.status, ...(r.status === 204 ? {} : await r.json()) };
  };
  return { banco, pedir };
}
const comentario = { nome: "Ana", texto: "Muito bom", token: "t", website: "" };

test("curtir alterna, conta por visitante e não guarda o IP", async (t) => {
  const { banco, pedir } = await montar(t);
  assert.deepEqual(await pedir("/p/um/curtir", { corpo: {} }), { status: 200, ok: true, curtidas: 1, curtiu: true });
  assert.equal((await pedir("/p/um/curtir", { corpo: {}, ip: "203.0.113.2" })).curtidas, 2);
  assert.deepEqual(await pedir("/p/um/curtir", { corpo: {} }), { status: 200, ok: true, curtidas: 1, curtiu: false });
  assert.doesNotMatch(JSON.stringify(await banco.query("select * from curtidas")), /203\.0\.113/);
});

test("comentário nasce pendente e só aparece depois de aprovado", async (t) => {
  const { banco, pedir } = await montar(t);
  assert.equal((await pedir("/p/um/comentarios", { corpo: { ...comentario, status: "aprovado" } })).code, "pending_approval");
  assert.deepEqual((await banco.query("select status from comentarios")), [{ status: "pendente" }]);
  assert.equal((await pedir("/p/um")).comentarios.length, 0);
  await banco.query("update comentarios set status = 'aprovado'");
  const lido = (await pedir("/p/um")).comentarios;
  assert.deepEqual(Object.keys(lido[0]).sort(), ["criado_em", "nome", "texto"]);
});

test("barreiras: captcha, armadilha, tamanho, origem, limite e fila de pendentes", async (t) => {
  const { banco, pedir } = await montar(t);
  assert.equal((await pedir("/p/um/comentarios", { corpo: { ...comentario, token: "" } })).code, "captcha_failed");
  assert.equal((await pedir("/p/um/comentarios", { corpo: { ...comentario, website: "x" } })).code, "rejected");
  assert.equal((await pedir("/p/um/comentarios", { corpo: { ...comentario, texto: "x".repeat(1001) } })).code, "invalid_comment");
  assert.equal((await pedir("/p/um/comentarios", { corpo: comentario, origem: "https://mal.example" })).status, 403);
  assert.equal((await pedir("/p/um/curtir", { corpo: {}, extra: { RATE_LIMITER: { limit: async () => ({ success: false }) } } })).status, 429);
  assert.equal((await banco.query("select * from comentarios")).length, 0);
  for (let i = 0; i < 3; i++) await pedir("/p/um/comentarios", { corpo: comentario });
  assert.equal((await pedir("/p/um/comentarios", { corpo: comentario })).code, "too_many_pending");
});

test("captcha reprovado não grava", async (t) => {
  const { banco, pedir } = await montar(t, { captcha: false });
  assert.equal((await pedir("/p/um/comentarios", { corpo: comentario })).code, "captcha_failed");
  assert.equal((await banco.query("select * from comentarios")).length, 0);
});

test("rascunho não existe para o público", async (t) => {
  const { pedir } = await montar(t);
  assert.equal((await pedir("/p/oculta")).status, 404);
  assert.equal((await pedir("/p/oculta/curtir", { corpo: {} })).status, 404);
});

test("não há rota para escrever, editar ou apagar publicações", async (t) => {
  const { banco, pedir } = await montar(t);
  for (const caminho of ["/publicacoes", "/p", "/p/um/editar", "/api/publicacoes", "/p/um"]) {
    for (const metodo of ["POST", "PUT", "DELETE", "PATCH"]) assert.ok((await pedir(caminho, { metodo, corpo: { titulo: "invasor" } })).status >= 400, `${metodo} ${caminho}`);
  }
  assert.equal((await banco.query("select * from publicacoes")).length, 2);
});

test("o próprio banco impede o usuário da API de alterar o site", async (t) => {
  const { banco } = await montar(t);
  const api = banco.como("site_api");
  for (const sql of [
    "insert into publicacoes (slug, titulo, categoria) values ('x', 'x', 'x')", "update publicacoes set titulo = 'x'", "delete from publicacoes",
    "select corpo from publicacoes", "insert into comentarios (publicacao_id, nome, texto, visitante, status) values (1, 'a', 'b', 'c', 'aprovado')",
    "update comentarios set status = 'aprovado'", "delete from comentarios", "drop table curtidas",
  ]) await assert.rejects(api.query(sql), /permission denied|must be owner/, sql);
  await assert.rejects(banco.como("site_build").query("delete from publicacoes"), /permission denied/);
});
