import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/src/index.js";

const ORIGEM = "https://eltobsjr.github.io";
const ENV = { BUTTONDOWN_API_KEY: "k", TURNSTILE_SECRET: "s", ALLOWED_ORIGINS: ORIGEM };
const CORPO = { email: " Pessoa@Exemplo.com ", consentimento: true, website: "", token: "t" };

async function pedir(t, { corpo = CORPO, env = ENV, origem = ORIGEM, metodo = "POST", captcha = true, provedor = [201, {}] } = {}) {
  const chamadas = [];
  t.mock.method(console, "error", () => {});
  t.mock.method(globalThis, "fetch", async (url, init) => {
    chamadas.push({ url: String(url), init });
    if (String(url).includes("turnstile")) return Response.json({ success: captcha });
    if (provedor === "queda") throw new TypeError("rede");
    return Response.json(provedor[1], { status: provedor[0] });
  });
  const r = await worker.fetch(new Request("https://w.dev/subscribe", { method: metodo, headers: { Origin: origem, "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.9" }, body: metodo === "POST" ? (typeof corpo === "string" ? corpo : JSON.stringify(corpo)) : undefined }), env);
  return { status: r.status, cors: r.headers.get("Access-Control-Allow-Origin"), dados: r.status === 204 ? null : await r.json(), chamadas };
}

test("sucesso: valida captcha, cria sem confirmar e repassa o IP", async (t) => {
  const r = await pedir(t);
  assert.equal(r.status, 202);
  assert.deepEqual(r.dados, { ok: true, code: "pending_confirmation" });
  assert.equal(r.cors, ORIGEM);
  const envio = JSON.parse(r.chamadas[1].init.body);
  assert.deepEqual(envio, { email_address: "pessoa@exemplo.com", ip_address: "203.0.113.9" });
});

test("sem configuração nunca responde sucesso", async (t) => {
  const r = await pedir(t, { env: { ALLOWED_ORIGINS: ORIGEM } });
  assert.equal(r.status, 503);
  assert.equal(r.dados.ok, false);
  assert.equal(r.chamadas.length, 0);
});

test("origem desconhecida é recusada; preflight liberado só para a permitida", async (t) => {
  const r = await pedir(t, { origem: "https://mal.example" });
  assert.equal(r.status, 403);
  assert.equal(r.cors, null);
});
test("preflight", async (t) => { assert.equal((await pedir(t, { metodo: "OPTIONS" })).status, 204); });

for (const [nome, corpo, codigo] of [
  ["e-mail inválido", { ...CORPO, email: "a@b" }, "invalid_email"],
  ["sem consentimento", { ...CORPO, consentimento: "true" }, "consent_required"],
  ["armadilha preenchida", { ...CORPO, website: "spam" }, "rejected"],
  ["sem token", { ...CORPO, token: "" }, "captcha_failed"],
  ["JSON quebrado", "{", "invalid_request"],
  ["null", "null", "invalid_request"],
]) test(`recusa sem chamar o provedor: ${nome}`, async (t) => {
  const r = await pedir(t, { corpo });
  assert.equal(r.dados.code, codigo);
  assert.equal(r.dados.ok, false);
  assert.equal(r.chamadas.length, 0);
});

test("corpo grande demais", async (t) => { assert.equal((await pedir(t, { corpo: "x".repeat(5000) })).status, 413); });
test("captcha reprovado não inscreve", async (t) => {
  const r = await pedir(t, { captcha: false });
  assert.equal(r.dados.code, "captcha_failed");
  assert.equal(r.chamadas.length, 1);
});
test("limite por IP", async (t) => {
  const r = await pedir(t, { env: { ...ENV, RATE_LIMITER: { limit: async () => ({ success: false }) } } });
  assert.equal(r.status, 429);
});
test("duplicado responde igual a novo", async (t) => {
  const r = await pedir(t, { provedor: [400, { code: "email_already_exists" }] });
  assert.deepEqual([r.status, r.dados.code], [202, "pending_confirmation"]);
});
for (const [provedor, status, code] of [[[400, { code: "email_invalid" }], 400, "invalid_email"], [[400, { code: "subscriber_suppressed" }], 400, "rejected"], [[429, {}], 429, "rate_limited"], [[401, { code: "x" }], 502, "provider_error"], [[500, {}], 502, "provider_error"], ["queda", 502, "provider_error"]]) {
  test(`erro do provedor vira ${code} (${provedor[0] ?? provedor})`, async (t) => {
    const r = await pedir(t, { provedor });
    assert.deepEqual([r.status, r.dados.ok, r.dados.code], [status, false, code]);
  });
}
