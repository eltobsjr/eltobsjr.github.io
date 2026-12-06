import { test } from "node:test";
import assert from "node:assert/strict";
import { enviar, montarEmail } from "../scripts/enviar.mjs";

const config = { siteUrl: "https://eltobsjr.github.io" };
const edicao = { slug: "um", titulo: "Um", descricao: "d", status: "publicado", url: "/newsletter/um/", corpo: "![f](/assets/foto.webp)" };
const URL_ = "https://eltobsjr.github.io/newsletter/um/";

function falso(existentes = [], { noAr = true } = {}) {
  const chamadas = [];
  const buscar = async (url, init = {}) => {
    const metodo = init.method || "GET";
    chamadas.push([metodo, url, init.body && JSON.parse(init.body)]);
    if (metodo === "HEAD") return new Response(null, { status: noAr ? 200 : 404 });
    if (metodo === "GET") return Response.json({ results: existentes, next: null, count: existentes.length });
    return Response.json({ id: "novo" }, { status: metodo === "POST" ? 201 : 200 });
  };
  return { buscar, chamadas };
}
const rodar = (f, extra = {}) => enviar({ slug: "um", config, edicoes: [edicao], chave: "k", buscar: f.buscar, ...extra });
const disparos = (f) => f.chamadas.filter(([, , b]) => b?.status === "about_to_send");

test("padrão é só rascunho, com status explícito", async () => {
  const f = falso();
  assert.deepEqual(await rodar(f), { id: "novo", status: "draft" });
  assert.equal(f.chamadas.find(([m]) => m === "POST")[2].status, "draft");
  assert.equal(disparos(f).length, 0);
});
test("enviar sem confirmação ou com confirmação errada não chama nada", async () => {
  for (const confirmar of [undefined, "", "outro"]) {
    const f = falso();
    await assert.rejects(rodar(f, { modo: "enviar", confirmar }), /não confirmado/);
    assert.equal(f.chamadas.length, 0);
  }
});
test("enviar confirmado dispara uma vez", async () => {
  const f = falso([{ id: "d", status: "draft", canonical_url: URL_ }]);
  await rodar(f, { modo: "enviar", confirmar: "um" });
  assert.equal(disparos(f).length, 1);
  assert.ok(!f.chamadas.some(([m]) => m === "POST"), "reaproveita o rascunho");
});
test("edição já enviada não é reenviada", async () => {
  const f = falso([{ id: "s", status: "sent", canonical_url: URL_ }]);
  await assert.rejects(rodar(f, { modo: "enviar", confirmar: "um" }), /já foi enviada/);
  assert.equal(disparos(f).length, 0);
});
test("página fora do ar bloqueia o envio", async () => {
  const f = falso([], { noAr: false });
  await assert.rejects(rodar(f, { modo: "enviar", confirmar: "um" }), /não está no ar/);
  assert.equal(disparos(f).length, 0);
});
test("rascunho local não pode ser enviado", async () => {
  await assert.rejects(enviar({ slug: "um", config, edicoes: [{ ...edicao, status: "rascunho" }], chave: "k" }), /rascunho/);
});
test("caminhos relativos viram absolutos no e-mail", () => {
  assert.match(montarEmail(config, edicao).body, /\(https:\/\/eltobsjr\.github\.io\/assets\/foto\.webp\)/);
});
