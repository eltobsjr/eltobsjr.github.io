import { readFileSync } from "node:fs";
import { copyFile, mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { normalizar } from "../scripts/lib/conteudo.mjs";
import { salvarPublicacao } from "../scripts/lib/db.mjs";
import { instrucoes } from "../scripts/configurar.mjs";
import { lerConfig } from "../scripts/lib/config.mjs";

export const RAIZ = resolve(import.meta.dirname, "..");
export const config = lerConfig(RAIZ, {});

/* Postgres de verdade, em memória, com o mesmo esquema e as mesmas permissões */
export async function criarBanco(t) {
  const pg = new PGlite();
  t.after(() => pg.close());
  for (const i of instrucoes(readFileSync(join(RAIZ, "db/schema.sql"), "utf8"))) await pg.query(i);
  const query = async (texto, p = []) => (await pg.query(texto, p)).rows;
  return { pg, query, como: (papel) => ({ query: async (texto, p) => { await pg.exec(`set role ${papel}`); try { return await query(texto, p); } finally { await pg.exec("reset role"); } } }) };
}

export const publicar = (db, extra = {}) => salvarPublicacao(db, normalizar({ titulo: `Título ${extra.slug || "um"}`, slug: "um", descricao: "Resumo", categoria: "Arquitetura de sistemas", status: "publicado", data: "2026-01-10", corpo: "## Um\n\ntexto palavraunica\n\n## Dois\n\nb\n\n## Três\n\nc\n", ...extra }));

export const midiaFalsa = { ativa: true, podeEnviar: true, enviados: [], async enviar(bytes, tipo) { this.enviados.push([bytes.length, tipo]); return "enviado.webp"; }, async baixar(chave, pasta) { await mkdir(pasta, { recursive: true }); await copyFile(join(RAIZ, "assets/img/foto.webp"), join(pasta, chave)); return join(pasta, chave); } };
