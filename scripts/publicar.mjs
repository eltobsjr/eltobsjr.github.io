/* Envia um arquivo Markdown (com metadados) para o banco. É o caminho usado pela IA.
   npm run publicar -- texto.md              salva como rascunho
   npm run publicar -- texto.md --publicar   publica e pede o deploy */
import { readFile } from "node:fs/promises";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { lerConfig } from "./lib/config.mjs";
import { normalizar, separarFrontmatter, validar } from "./lib/conteudo.mjs";
import { conectar, salvarPublicacao } from "./lib/db.mjs";
import { criarMidia } from "./lib/midia.mjs";
import { publicarSite } from "../painel/servidor.mjs";

const TIPOS = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".mp4": "video/mp4", ".webm": "video/webm", ".mp3": "audio/mpeg", ".pdf": "application/pdf" };

/* imagens com caminho local são enviadas ao storage e o texto passa a apontar para lá */
export async function enviarImagens(texto, pasta, midia) {
  const locais = new Set([...texto.matchAll(/\]\(((?!https?:|qr:|anim:|pub:|mailto:|#|\/)[^)\s"]+?)(#\w+)?(?:\s+"[^"]*")?\)/g)].map((m) => m[1]));
  for (const caminho of locais) {
    const chave = await midia.enviar(await readFile(resolve(pasta, caminho)), TIPOS[extname(caminho).toLowerCase()]);
    texto = texto.replaceAll(`](${caminho}`, `](/midia/${chave}`);
  }
  return texto;
}

export async function importar({ arquivo, publicar, db, config, midia }) {
  const { meta, corpo } = separarFrontmatter(await readFile(arquivo, "utf8"));
  const p = normalizar({ ...meta, data: meta.data && String(meta.data), corpo, status: publicar ? "publicado" : "rascunho" });
  const erros = validar(p, config);
  if (erros.length) throw new Error(erros.join("; "));
  p.corpo = await enviarImagens(p.corpo, dirname(resolve(arquivo)), midia);
  const [existente] = await db.query("select id, status from publicacoes where slug = $1", [p.slug]);
  if (existente?.status === "publicado" && !publicar) throw new Error(`"${p.slug}" já está publicado; use --publicar para atualizar o texto no ar`);
  await salvarPublicacao(db, p, existente?.id);
  return p;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const arquivo = process.argv.slice(2).find((a) => !a.startsWith("--")), publicar = process.argv.includes("--publicar");
  try {
    if (!arquivo) throw new Error("uso: npm run publicar -- arquivo.md [--publicar]");
    if (!process.env.DATABASE_URL) throw new Error("falta DATABASE_URL no .env");
    const p = await importar({ arquivo, publicar, db: conectar(process.env.DATABASE_URL), config: lerConfig(raiz), midia: criarMidia() });
    if (publicar) { await publicarSite(); console.log(`Publicado: ${p.slug}. Deploy iniciado.`); }
    else console.log(`Rascunho salvo: ${p.slug}. Revise no painel.`);
  } catch (e) { console.error("Erro:", e.message); process.exit(1); }
}
