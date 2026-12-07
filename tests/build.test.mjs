import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { construir } from "../scripts/build.mjs";
import { renderizar } from "../scripts/lib/markdown.mjs";
import { validar } from "../scripts/lib/conteudo.mjs";
import { rascunhosDosProjetos } from "../scripts/semear.mjs";
import { RAIZ, config, criarBanco, publicar, midiaFalsa } from "./apoio.mjs";

async function gerar(t, publicacoes = [], opcoes = {}) {
  const tmp = mkdtempSync(join(tmpdir(), "nl-"));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const banco = await criarBanco(t);
  for (const p of publicacoes) await publicar(banco, p);
  const saida = join(tmp, "site");
  await construir({ raiz: RAIZ, saida, banco: banco.como("site_build"), midia: midiaFalsa, env: {}, ...opcoes });
  return { saida, ler: (c) => readFileSync(join(saida, c), "utf8") };
}
const API = { API_URL: "https://w.exemplo.dev", TURNSTILE_SITE_KEY: "chave-publica" };

test("sem publicações: estado vazio, sem formulário de e-mail enquanto desligado", async (t) => {
  const { ler } = await gerar(t);
  assert.match(ler("newsletter/index.html"), /A primeira edição ainda não saiu/);
  assert.doesNotMatch(ler("newsletter/index.html"), /data-inscrever/);
  assert.match(ler("index.html"), /id="newsletter"/);
  assert.doesNotMatch(ler("index.html"), /<!-- newsletter:secao -->/);
});

test("com a API configurada, a publicação ganha curtidas e comentários e a CSP libera a API", async (t) => {
  const { ler } = await gerar(t, [{}], { env: API });
  const html = ler("newsletter/um/index.html");
  assert.match(html, /data-interacoes="https:\/\/w\.exemplo\.dev\/p\/um"/);
  assert.match(html, /connect-src 'self' https:\/\/w\.exemplo\.dev;/);
  assert.doesNotMatch(html, /data-inscrever/);
});

test("rascunho não vaza para nenhum arquivo publicado", async (t) => {
  const { saida, ler } = await gerar(t, [{ slug: "segredo", status: "rascunho" }]);
  assert.ok(!existsSync(join(saida, "newsletter/segredo")));
  for (const f of ["index.html", "newsletter/index.html", "newsletter/rss.xml", "newsletter/busca.json", "sitemap.xml"]) assert.doesNotMatch(ler(f), /segredo/);
});

test("publicação ganha página, SEO, RSS, sitemap e índice de busca", async (t) => {
  const { ler } = await gerar(t, [{ slug: "primeira" }, { slug: "segunda", data: "2026-02-01" }]);
  const html = ler("newsletter/primeira/index.html");
  assert.match(html, /<link rel="canonical" href="https:\/\/eltobsjr\.github\.io\/newsletter\/primeira\/"/);
  assert.match(html, /property="og:type" content="article"/);
  assert.match(html, /name="twitter:card"/);
  assert.match(html, /"@type":"BlogPosting"/);
  assert.match(html, /data-sumario/);
  assert.match(html, /href="\/newsletter\/segunda\/"/, "sugere outra publicação");
  assert.match(ler("sitemap.xml"), /newsletter\/primeira\//);
  assert.match(ler("newsletter/rss.xml"), /<guid isPermaLink="true">https:\/\/eltobsjr\.github\.io\/newsletter\/primeira\//);
  assert.match(ler("newsletter/busca.json"), /palavraunica/);
  assert.doesNotMatch(html, /Rascunho|selo.*IA/i, "sem selo na publicação");
  const hub = ler("newsletter/index.html");
  assert.ok(hub.indexOf("Título segunda") < hub.indexOf("Título primeira"), "mais recente primeiro");
});

test("imagem do storage é copiada para o site, com dimensões", async (t) => {
  const { saida, ler } = await gerar(t, [{ corpo: "![Foto](/midia/teste-build.webp)" }]);
  assert.ok(existsSync(join(saida, "midia/teste-build.webp")));
  assert.match(ler("newsletter/um/index.html"), /src="\/midia\/teste-build\.webp" alt="Foto" width="\d+"/);
  rmSync(join(RAIZ, ".cache/midia/teste-build.webp"), { force: true });
});

test("QR code é gerado do link e referência vira nota", () => {
  const { html } = renderizar("![Repositório](qr:https://github.com/eltobsjr)\n\nFato[^1].\n\n[^1]: [Fonte](https://exemplo.com)", RAIZ);
  assert.match(html, /<svg[^>]*>/);
  assert.match(html, /href="https:\/\/github\.com\/eltobsjr"/);
  assert.match(html, /class="footnotes"/);
  assert.doesNotMatch(renderizar("![x](qr:javascript:alert(1))", RAIZ).html, /<svg|href=/);
});

test("categoria desconhecida no banco interrompe o build com mensagem clara", async (t) => {
  await assert.rejects(gerar(t, [{ categoria: "Outra" }]), /categoria fora/);
});

test("XSS: HTML cru e links perigosos não viram marcação", () => {
  const { html } = renderizar('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n[a](javascript:alert(1)) ![b](javascript:alert(2))\n\n```"><script>\nx\n```\n\n![v](https://youtu.be/abcdefghijk"onload="x)', RAIZ);
  assert.doesNotMatch(html, /<script|<img src=x|href="javascript|src="javascript|" onload=/i);
});

test("XSS: título malicioso é escapado no HTML, no JSON-LD e no RSS", async (t) => {
  const { ler } = await gerar(t, [{ titulo: '</script><script>alert(1)</script> "' }]);
  for (const f of ["newsletter/um/index.html", "newsletter/index.html", "index.html", "newsletter/rss.xml"]) assert.doesNotMatch(ler(f), /<script>alert/);
});

test("nenhum segredo chega ao site gerado", async (t) => {
  const { saida } = await gerar(t, [{}], { env: { ...API, BUTTONDOWN_API_KEY: "SEGREDO-1", AWS_SECRET_ACCESS_KEY: "SEGREDO-2", DATABASE_URL: "postgres://u:SEGREDO-3@h/db" } });
  for (const f of readdirSync(saida, { recursive: true, withFileTypes: true }).filter((d) => d.isFile())) assert.doesNotMatch(readFileSync(join(f.parentPath, f.name), "utf8"), /SEGREDO-/);
  assert.ok(!existsSync(join(saida, "painel")), "o painel nunca é publicado");
});

test("links internos das páginas geradas existem", async (t) => {
  const { saida } = await gerar(t, [{}]);
  for (const f of readdirSync(saida, { recursive: true }).filter((n) => n.endsWith(".html"))) {
    const html = readFileSync(join(saida, f), "utf8");
    for (const [, alvo] of html.matchAll(/(?:href|src)="(\/[^"#?]*)/g)) assert.ok(existsSync(join(saida, alvo.endsWith("/") ? alvo + "index.html" : alvo)), `${f} aponta para ${alvo}`);
  }
});

test("rascunhos criados dos projetos do portfólio são válidos e renderizam", () => {
  const lista = rascunhosDosProjetos(RAIZ);
  assert.ok(lista.length >= 10);
  for (const p of lista) { assert.deepEqual(validar({ ...p, status: "publicado" }, config), [], p.slug); renderizar(p.corpo, RAIZ); assert.equal(p.status, "rascunho"); }
  assert.equal(new Set(lista.map((p) => p.slug)).size, lista.length);
});

test("sumário lista cada seção uma única vez e aponta para âncoras reais", () => {
  const { html, sumario } = renderizar("## Um\n\na\n\n## Um\n\nb\n\n### Dois [x][r]\n\n[r]: https://exemplo.com", RAIZ);
  assert.deepEqual(sumario.map((s) => s.id), ["s-um", "s-um-2", "s-dois-x"]);
  for (const s of sumario) assert.ok(html.includes(`id="${s.id}"`));
});

test("foto sozinha vira figura com legenda e posição; várias seguidas viram galeria", () => {
  const unica = renderizar('![Praça](/assets/img/foto.webp#direita "Praça central. Foto: Elto")', RAIZ).html;
  assert.match(unica, /<figure class="foto foto-direita"><img class="midia" src="\/assets\/img\/foto\.webp" alt="Praça" width="\d+"/);
  assert.match(unica, /<figcaption>Praça central\. Foto: Elto<\/figcaption><\/figure>/);
  assert.match(renderizar("![a](/assets/img/foto.webp#qualquer)", RAIZ).html, /<figure class="foto"><img[^>]+src="\/assets\/img\/foto\.webp"/, "posição desconhecida é ignorada");
  const galeria = renderizar('![a](/assets/img/foto.webp "Um")\n![b](/assets/img/foto.webp#largo)\n![c](/assets/img/foto.webp)', RAIZ).html;
  assert.match(galeria, /<div class="galeria">/);
  assert.equal(galeria.match(/<figure>/g).length, 3);
  assert.match(galeria, /<figure><img[^>]+alt="a"[^>]*\/><figcaption>Um<\/figcaption><\/figure>/);
  assert.doesNotMatch(galeria, /#largo/);
  assert.doesNotMatch(renderizar("Texto e ![a](/assets/img/foto.webp) no meio", RAIZ).html, /<figure/, "imagem no meio do texto continua imagem");
});

test("caixas de nota, dica, atenção e quadro, e citação em destaque", () => {
  const { html } = renderizar("> [!NOTA]\n> Fique atento.\n\n> [!ATENÇÃO] Cuidado.\n\n> [!dica]\n> Use isto.\n\n> [!QUADRO]\n> Números\n\n> [!DESTAQUE]\n> Uma frase forte.\n\n> Citação comum.", RAIZ);
  assert.match(html, /<blockquote class="quadro quadro-nota" data-titulo="Nota">\s*<p>Fique atento\.<\/p>/);
  assert.match(html, /<blockquote class="quadro quadro-atencao" data-titulo="Atenção">\s*<p>Cuidado\.<\/p>/);
  assert.match(html, /class="quadro quadro-dica" data-titulo="Dica"/);
  assert.match(html, /class="quadro quadro-quadro" data-titulo="Quadro"/);
  assert.match(html, /<blockquote class="destaque">\s*<p>Uma frase forte\.<\/p>/);
  assert.match(html, /<blockquote>\s*<p>Citação comum\.<\/p>/);
  assert.doesNotMatch(html, /\[!/);
});

test("link pub: aponta para a publicação no ar e falha se ela não existir", () => {
  assert.match(renderizar("Veja [a outra](pub:outra).", RAIZ, { slugs: new Set(["outra"]) }).html, /<a href="\/newsletter\/outra\/">a outra<\/a>/);
  assert.throws(() => renderizar("Veja [a outra](pub:sumiu).", RAIZ, { slugs: new Set(["outra"]) }), /não está no ar: sumiu/);
});

test("áudio .mp3 vira player", () => {
  assert.match(renderizar("![Entrevista](/midia/a.mp3)", RAIZ).html, /<audio class="midia" src="\/midia\/a\.mp3" controls preload="none" aria-label="Entrevista"><\/audio>/);
});

test("XSS: legenda e descrição da foto são escapadas", () => {
  const { html } = renderizar('![<img src=x onerror=alert(1)>"](/assets/img/foto.webp "<script>alert(1)</script>\\" onload=\\"x")', RAIZ);
  assert.doesNotMatch(html, /<script|<img src=x|" onload=/i);
  assert.match(html, /<figcaption>&lt;script&gt;/);
});

test("capa com legenda e link entre publicações no build", async (t) => {
  const { ler } = await gerar(t, [
    { slug: "um", capa: "/assets/img/foto.webp", capa_alt: "Capa", capa_legenda: "<b>Ponte</b>. Foto: Fulano" },
    { slug: "dois", corpo: "Leia [a primeira](pub:um)." },
  ]);
  assert.match(ler("newsletter/um/index.html"), /<figure class="artigo-capa"><img[^>]+alt="Capa"[^>]*\/><figcaption>&lt;b&gt;Ponte&lt;\/b&gt;\. Foto: Fulano<\/figcaption><\/figure>/);
  assert.match(ler("newsletter/dois/index.html"), /href="\/newsletter\/um\/">a primeira/);
  await assert.rejects(gerar(t, [{ slug: "dois", corpo: "[x](pub:nenhuma)" }]), /não está no ar: nenhuma/);
});

test("hub com uma só edição não repete o cartão em 'Todas as edições'", async () => {
  const { hub } = await import("../scripts/lib/templates.mjs");
  const { normalizar, paraEdicao } = await import("../scripts/lib/conteudo.mjs");
  const ed = (slug) => paraEdicao(normalizar({ titulo: `Texto ${slug}`, slug, descricao: "r", categoria: config.categorias[0], corpo: "oi", status: "publicado", data: "2026-01-01" }), config);
  const uma = hub(config, [ed("a")], RAIZ);
  assert.equal((uma.match(/\/newsletter\/a\//g) || []).length >= 1, true);
  assert.doesNotMatch(uma, /Todas as edições/);
  const duas = hub(config, [ed("a"), ed("b")], RAIZ);
  assert.match(duas, /Todas as edições/);
});

test("animação: iframe isolado no texto, arquivo copiado com CSP sem rede e CSP da página libera o iframe", async (t) => {
  const { ler } = await gerar(t, [{ corpo: '## Um\n\n![Passos do ciclo](anim:exemplo-basico#4x3 "Os quatro passos")\n' }]);
  const pagina = ler("newsletter/um/index.html");
  assert.match(pagina, /<figure class="animacao">[\s\S]*animacao-4x3[\s\S]*<iframe class="animacao-quadro" src="\/animacoes\/exemplo-basico\.html" title="Passos do ciclo" sandbox="allow-scripts"/);
  assert.doesNotMatch(pagina, /allow-same-origin/);
  assert.match(pagina, /data-anim-reiniciar/);
  assert.match(pagina, /frame-src 'self'/);
  const anim = ler("animacoes/exemplo-basico.html");
  assert.match(anim, /<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'/);
  assert.doesNotMatch(anim, /connect-src/);
  assert.match(anim, /background:transparent/);
  assert.match(anim, /--acento:#a78bfa/);
  assert.match(anim, /data-tema/);
  assert.match(anim, /anim:"pronto"/);
});

test("animação: nome, proporção e arquivo ausente quebram em vez de gerar iframe quebrado", () => {
  assert.throws(() => renderizar("![d](anim:nao-existe)", RAIZ), /animação não encontrada/);
  assert.throws(() => renderizar("![d](anim:exemplo-basico#2x1)", RAIZ), /proporção de animação inválida/);
  assert.throws(() => renderizar("![d](anim:../segredo)", RAIZ), /nome de animação inválido/);
  assert.match(renderizar("![d](anim:exemplo-basico)", RAIZ).html, /animacao-16x9/);
});

test("sem animação citada, nada é copiado para o site", async (t) => {
  const { saida } = await gerar(t, [{}]);
  assert.equal(existsSync(join(saida, "animacoes")), false);
});

test("home: carrossel com todas as publicações, da mais recente para a mais antiga, com botões escondidos até o JS ligar", async (t) => {
  const { ler } = await gerar(t, [{ slug: "um", data: "2026-01-10" }, { slug: "dois", data: "2026-02-01" }, { slug: "tres", data: "2026-03-05" }]);
  const home = ler("index.html");
  assert.match(home, /data-carrossel role="region" aria-roledescription="carrossel"/);
  assert.equal((home.match(/class="ed nl-slide"/g) || []).length, 3);
  assert.deepEqual([...home.matchAll(/<h3><a href="(\/newsletter\/[a-z]+\/)"/g)].map((m) => m[1]), ["/newsletter/tres/", "/newsletter/dois/", "/newsletter/um/"]);
  assert.match(home, /aria-label="1 de 3"/);
  assert.match(home, /data-car-ctrl hidden/);
  assert.match(home, /aria-label="Publicação anterior"/);
  assert.match(home, /aria-label="Próxima publicação"/);
  assert.match(home, /Ver todas as publicações/);
});

test("home: com uma publicação o cartão aparece sem rótulo de plural, e sem nenhuma não há carrossel", async (t) => {
  const uma = (await gerar(t, [{}])).ler("index.html");
  assert.equal((uma.match(/class="ed nl-slide"/g) || []).length, 1);
  assert.doesNotMatch(uma, /Todas as publicações/);
  const nenhuma = (await gerar(t)).ler("index.html");
  assert.doesNotMatch(nenhuma, /data-carrossel/);
  assert.match(nenhuma, /As primeiras publicações estão a caminho/);
});

test("carrossel: o CSS respeita o atributo hidden dos controles (senão aparecem com uma só publicação)", () => {
  assert.match(readFileSync(join(RAIZ, "assets/css/newsletter.css"), "utf8"), /\.nl-car-ctrl\[hidden\]\s*\{\s*display:\s*none/);
});
