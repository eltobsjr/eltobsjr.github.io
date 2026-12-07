import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, request } from "node:http";
import { mkdir, mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { criarPainel } from "../painel/servidor.mjs";
import { enviarImagens, importar } from "../scripts/publicar.mjs";
import { enviarParaNuvem } from "../scripts/configurar.mjs";
import { RAIZ, config, criarBanco, midiaFalsa } from "./apoio.mjs";

const TOKEN = "token-de-teste";
const texto = { titulo: "Olá mundo", categoria: "Arquitetura de sistemas", descricao: "r", corpo: "oi", status: "publicado" };

async function subir(t) {
  const db = await criarBanco(t);
  let deploys = 0;
  const servidor = createServer();
  await new Promise((ok) => servidor.listen(0, "127.0.0.1", ok));
  const porta = servidor.address().port;
  servidor.on("request", criarPainel({ db, config, midia: midiaFalsa, token: TOKEN, porta, publicar: async () => { deploys++; }, raiz: RAIZ }));
  t.after(() => servidor.close());
  const pedir = (metodo, caminho, { corpo, headers = {}, token = TOKEN } = {}) => new Promise((ok, falha) => {
    const r = request({ host: "127.0.0.1", port: porta, method: metodo, path: caminho, headers: { "x-painel-token": token, "content-type": "application/json", ...headers } }, (res) => { let d = ""; res.on("data", (p) => { d += p; }); res.on("end", () => ok({ status: res.statusCode, headers: res.headers, corpo: d, json: () => JSON.parse(d) })); });
    r.on("error", falha); r.end(corpo && JSON.stringify(corpo));
  });
  return { db, pedir, porta, deploys: () => deploys };
}

test("sem token, com host estranho ou vindo de outro site: nada acontece", async (t) => {
  const { db, pedir } = await subir(t);
  assert.equal((await pedir("POST", "/api/publicacoes", { corpo: texto, token: "" })).status, 401);
  assert.equal((await pedir("POST", "/api/publicacoes", { corpo: texto, token: "errado" })).status, 401);
  assert.equal((await pedir("POST", "/api/publicacoes", { corpo: texto, headers: { host: "mal.example" } })).status, 403);
  assert.equal((await pedir("POST", "/api/publicacoes", { corpo: texto, headers: { origin: "https://mal.example" } })).status, 403);
  assert.equal((await db.query("select * from publicacoes")).length, 0);
  assert.equal((await pedir("GET", "/assets/../.env")).status, 404);
  assert.equal((await pedir("GET", "/.env")).status, 404);
  assert.doesNotMatch((await pedir("GET", "/")).corpo, new RegExp(TOKEN));
});

test("criar, editar, publicar, moderar comentário e excluir", async (t) => {
  const { db, pedir, deploys } = await subir(t);
  const { id, slug } = (await pedir("POST", "/api/publicacoes", { corpo: { ...texto, status: "rascunho" } })).json();
  assert.equal(slug, "ola-mundo");
  assert.equal((await pedir("POST", "/api/publicacoes", { corpo: texto })).status, 409);
  assert.equal((await pedir("PUT", `/api/publicacoes/${id}`, { corpo: { ...texto, descricao: "" } })).status, 400);
  assert.equal((await pedir("PUT", `/api/publicacoes/${id}`, { corpo: { ...texto, titulo: "Editado", slug } })).status, 200);
  assert.equal((await pedir("GET", `/api/publicacoes/${id}`)).json().titulo, "Editado");
  await db.query("insert into comentarios (publicacao_id, nome, texto, visitante) values ($1, 'a', 'b', 'c')", [id]);
  await db.query("insert into curtidas (publicacao_id, visitante) values ($1, 'c')", [id]);
  const [c] = (await pedir("GET", "/api/comentarios")).json();
  await pedir("PUT", `/api/comentarios/${c.id}`, { corpo: { nome: "a", texto: "corrigido", status: "aprovado" } });
  assert.deepEqual(await db.query("select texto, status from comentarios"), [{ texto: "corrigido", status: "aprovado" }]);
  assert.equal((await pedir("GET", "/api/publicacoes")).json()[0].curtidas, 1);
  await pedir("POST", "/api/publicar-site", { corpo: {} });
  assert.equal(deploys(), 1);
  await pedir("DELETE", `/api/publicacoes/${id}`);
  for (const tabela of ["publicacoes", "comentarios", "curtidas"]) assert.equal((await db.query(`select * from ${tabela}`)).length, 0);
});

test("arquivo da IA vira rascunho, envia imagens e não altera publicado sem --publicar", async (t) => {
  const db = await criarBanco(t);
  const pasta = await mkdtemp(join(tmpdir(), "pub-"));
  t.after(() => rm(pasta, { recursive: true, force: true }));
  await writeFile(join(pasta, "foto.png"), "x");
  const arquivo = join(pasta, "a.md");
  await writeFile(arquivo, `---\ntitulo: Meu texto\ndescricao: r\ncategoria: Arquitetura de sistemas\ndata: 2026-03-01\n---\n![Foto](foto.png)\n\n![QR](qr:https://exemplo.com)\n`);
  const args = { arquivo, db, config, midia: midiaFalsa };
  await importar({ ...args, publicar: false });
  const [p] = await db.query("select status, corpo from publicacoes");
  assert.equal(p.status, "rascunho");
  assert.match(p.corpo, /\(\/midia\/enviado\.webp\)/);
  assert.match(p.corpo, /\(qr:https:\/\/exemplo\.com\)/);
  await importar({ ...args, publicar: true });
  await assert.rejects(importar({ ...args, publicar: false }), /já está publicado/);
});

test("envio para a nuvem usa a entrada padrão e nunca leva a conexão do dono", async (t) => {
  const pasta = await mkdtemp(join(tmpdir(), "cfg-"));
  t.after(() => rm(pasta, { recursive: true, force: true }));
  t.mock.method(console, "log", () => {});
  await mkdir(join(pasta, "worker"));
  await writeFile(join(pasta, ".env"), "DATABASE_URL=postgres://DONO\nDATABASE_URL_LEITURA=postgres://LEITURA\nAPI_URL=https://w.exemplo.dev\n");
  await writeFile(join(pasta, "worker/.dev.vars"), "DATABASE_URL=postgres://API\nSAL=abc\n");
  const chamadas = [];
  for (const destino of ["github", "worker"]) enviarParaNuvem(destino, pasta, (c, args, o) => chamadas.push({ args: args.join(" "), input: o.input }));
  assert.deepEqual(chamadas.map((c) => c.input), ["postgres://LEITURA", "https://w.exemplo.dev", "postgres://API", "abc"]);
  assert.doesNotMatch(JSON.stringify(chamadas), /DONO/);
  assert.doesNotMatch(chamadas.map((c) => c.args).join(), /postgres|abc/);
});

test("publicação citada por (pub:slug) em outra publicada não sai do ar nem muda de endereço", async (t) => {
  const { pedir } = await subir(t);
  const a = (await pedir("POST", "/api/publicacoes", { corpo: { ...texto, titulo: "Alvo" } })).json();
  assert.equal((await pedir("POST", "/api/publicacoes", { corpo: { ...texto, titulo: "Cita", corpo: "[x](pub:inexistente)" } })).status, 400);
  const b = (await pedir("POST", "/api/publicacoes", { corpo: { ...texto, titulo: "Cita", corpo: "Veja [o alvo](pub:alvo)." } })).json();
  const del = await pedir("DELETE", `/api/publicacoes/${a.id}`);
  assert.equal(del.status, 409);
  assert.match(del.json().erro, /citada por cita/);
  assert.equal((await pedir("PUT", `/api/publicacoes/${a.id}`, { corpo: { ...texto, titulo: "Alvo", status: "rascunho" } })).status, 409);
  assert.equal((await pedir("PUT", `/api/publicacoes/${a.id}`, { corpo: { ...texto, titulo: "Alvo", slug: "novo" } })).status, 409);
  assert.equal((await pedir("PUT", `/api/publicacoes/${a.id}`, { corpo: { ...texto, titulo: "Alvo editado", slug: "alvo" } })).status, 200);
  const previa = (await pedir("POST", "/api/previa", { corpo: { corpo: "[a](pub:alvo) [b](pub:rascunho-novo)", slug: "rascunho-novo" } })).json();
  assert.match(previa.html, /href="\/newsletter\/alvo\/"[\s\S]*href="\/newsletter\/rascunho-novo\/"/);
  assert.equal((await pedir("POST", "/api/previa", { corpo: { corpo: "[a](pub:sumiu)" } })).status, 400);
  assert.equal((await pedir("DELETE", `/api/publicacoes/${b.id}`)).status, 200);
  assert.equal((await pedir("DELETE", `/api/publicacoes/${a.id}`)).status, 200);
});

test("legenda da capa vai e volta do banco, pelo painel e pelo arquivo da IA", async (t) => {
  const { db, pedir } = await subir(t);
  const { id } = (await pedir("POST", "/api/publicacoes", { corpo: { ...texto, capa: "/assets/img/foto.webp", capa_alt: "Foto", capa_legenda: "Ponte. Foto: Fulano" } })).json();
  assert.equal((await pedir("GET", `/api/publicacoes/${id}`)).json().capa_legenda, "Ponte. Foto: Fulano");
  const pasta = await mkdtemp(join(tmpdir(), "pub-"));
  t.after(() => rm(pasta, { recursive: true, force: true }));
  const arquivo = join(pasta, "b.md");
  await writeFile(arquivo, "---\ntitulo: Outro\ndescricao: r\ncategoria: Arquitetura de sistemas\ncapa: /assets/img/foto.webp\ncapaAlt: Foto\ncapaLegenda: \"Rio. Foto: Beltrano\"\n---\ntexto\n");
  await importar({ arquivo, publicar: false, db, config, midia: midiaFalsa });
  assert.deepEqual(await db.query("select capa_legenda from publicacoes where slug = 'outro'"), [{ capa_legenda: "Rio. Foto: Beltrano" }]);
});

test("enviarImagens troca só o caminho e mantém posição e legenda", async (t) => {
  const pasta = await mkdtemp(join(tmpdir(), "img-"));
  t.after(() => rm(pasta, { recursive: true, force: true }));
  await writeFile(join(pasta, "foto.png"), "x");
  const texto = await enviarImagens('![Foto](foto.png#direita "Legenda. Foto: X")\n![Outra](foto.png)\n[link](https://exemplo.com) [pub](pub:um) ![QR](qr:https://exemplo.com)', pasta, midiaFalsa);
  assert.equal(texto, '![Foto](/midia/enviado.webp#direita "Legenda. Foto: X")\n![Outra](/midia/enviado.webp)\n[link](https://exemplo.com) [pub](pub:um) ![QR](qr:https://exemplo.com)');
});

test("pré-visualização da página: usa o modelo do site e não grava nada", async (t) => {
  const { db, pedir } = await subir(t);
  const r = await pedir("POST", "/api/pagina", { corpo: { ...texto, titulo: "Texto em revisão", status: "rascunho", descricao: "", corpo: "## Parte um\n\nOlá.\n\n## Parte dois\n\nTchau.\n\n## Parte três\n\nFim." } });
  assert.equal(r.status, 200);
  const { url } = r.json();
  assert.match(url, /^\/previa\/[\w-]{16}$/);
  const pagina = await pedir("GET", url);
  assert.equal(pagina.status, 200);
  assert.match(pagina.corpo, /<h1>Texto em revisão<\/h1>/);
  assert.match(pagina.corpo, /Nesta edição/);
  assert.match(pagina.corpo, /Pré-visualização: é assim que a página fica no site/);
  assert.equal((await db.query("select * from publicacoes")).length, 0);
  assert.equal((await pedir("GET", "/previa/aaaaaaaaaaaaaaaa")).status, 404);
  assert.equal((await pedir("POST", "/api/pagina", { corpo: { ...texto, titulo: "" } })).status, 400);
  assert.equal((await pedir("POST", "/api/pagina", { corpo: { ...texto, corpo: "[a](pub:sumiu)" } })).status, 400);
  assert.equal((await pedir("POST", "/api/pagina", { corpo: texto, token: "errado" })).status, 401);
});

test("animações: lista no painel e serve na prévia com CSP sem rede e isolada", async (t) => {
  const { pedir } = await subir(t);
  assert.ok((await pedir("GET", "/api/animacoes")).json().includes("exemplo-basico"));
  assert.equal((await pedir("GET", "/api/animacoes", { token: "errado" })).status, 401);
  const anim = await pedir("GET", "/animacoes/exemplo-basico.html");
  assert.equal(anim.status, 200);
  assert.match(anim.headers["content-security-policy"], /default-src 'none'.*script-src 'unsafe-inline'.*sandbox allow-scripts/);
  assert.match(anim.corpo, /^<meta http-equiv="Content-Security-Policy"|<head><meta http-equiv="Content-Security-Policy"/);
  assert.equal((await pedir("GET", "/animacoes/nao-existe.html")).status, 404);
  assert.equal((await pedir("GET", "/animacoes/..%2f.env")).status, 404);
  const previa = (await pedir("POST", "/api/previa", { corpo: { corpo: '![Exemplo](anim:exemplo-basico#4x3 "Legenda")' } })).json();
  assert.match(previa.html, /<iframe class="animacao-quadro" src="\/animacoes\/exemplo-basico\.html"[^>]*sandbox="allow-scripts"/);
  assert.equal((await pedir("POST", "/api/previa", { corpo: { corpo: "![Exemplo](anim:nao-existe)" } })).status, 400);
});

test("enviarImagens não trata anim:, qr: nem pub: como arquivo local", async () => {
  const midia = { enviar: async () => { throw new Error("não deveria enviar nada"); } };
  const texto = '![a](anim:ciclo-cemv#16x9 "Legenda")\n\n![q](qr:https://exemplo.dev)\n\n[p](pub:outra)';
  assert.equal(await enviarImagens(texto, "/tmp", midia), texto);
});
