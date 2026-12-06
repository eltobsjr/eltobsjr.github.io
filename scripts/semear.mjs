/* Cria um RASCUNHO para cada projeto do portfólio (assets/js/data.js), só com o que já está lá.
   Não publica nada e não sobrescreve o que existe. */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { lerConfig } from "./lib/config.mjs";
import { normalizar, validar } from "./lib/conteudo.mjs";
import { conectar, salvarPublicacao } from "./lib/db.mjs";
import { slugificar } from "./lib/util.mjs";

export function rascunhosDosProjetos(raiz) {
  const window = {};
  vm.runInNewContext(readFileSync(join(raiz, "assets/js/data.js"), "utf8"), { window });
  return window.SITE.projetos.map((p) => {
    const telas = (p.telas || []).map((t, i) => `![Tela ${i + 1} do ${p.nome}](/${t})`);
    const corpo = [
      p.desc,
      telas.length && `## Telas\n\n${p.nota ? `*${p.nota}.*\n\n` : ""}${telas.join("\n\n")}`,
      p.stack?.length && `## Tecnologias\n\n${p.stack.map((s) => `- ${s}`).join("\n")}`,
      p.link && `## Veja\n\n[${p.link.t}](${p.link.h})\n\n![${p.link.t}](qr:${p.link.h})`,
    ].filter(Boolean).join("\n\n") + "\n";
    return normalizar({ titulo: p.nome, slug: slugificar(p.nome), descricao: p.desc.split(/(?<=\.)\s/)[0], categoria: /hackathon/i.test(p.selo || "") ? "Hackathons e inovação" : "Projetos autorais e open source", tags: p.stack, corpo, status: "rascunho" });
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  if (!process.env.DATABASE_URL) { console.error("Falta DATABASE_URL no .env"); process.exit(1); }
  const db = conectar(process.env.DATABASE_URL), config = lerConfig(raiz);
  let criados = 0;
  for (const p of rascunhosDosProjetos(raiz)) {
    const erros = validar(p, config);
    if (erros.length) throw new Error(`${p.slug}: ${erros.join("; ")}`);
    if ((await db.query("select 1 from publicacoes where slug = $1", [p.slug])).length) continue;
    await salvarPublicacao(db, p); criados++;
  }
  console.log(`${criados} rascunho(s) criado(s). Revise no painel (npm run painel).`);
}
