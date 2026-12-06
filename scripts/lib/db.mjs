import { neon } from "@neondatabase/serverless";

/* Interface única de banco: query(texto, parametros) devolve as linhas.
   Os testes injetam um Postgres em memória com o mesmo formato. */
export function conectar(url) {
  const sql = neon(url);
  return { query: (texto, parametros = []) => sql.query(texto, parametros) };
}

const COLUNAS = "id, slug, titulo, subtitulo, descricao, categoria, tags, corpo, capa, capa_alt, capa_legenda, status, destaque, to_char(data, 'YYYY-MM-DD') as data, to_char(atualizado_em, 'YYYY-MM-DD') as atualizado";
const CAMPOS = ["slug", "titulo", "subtitulo", "descricao", "categoria", "tags", "corpo", "capa", "capa_alt", "capa_legenda", "status", "destaque", "data"];

export const listarPublicacoes = (db, { rascunhos = false } = {}) =>
  db.query(`select ${COLUNAS} from publicacoes ${rascunhos ? "" : "where status = 'publicado'"} order by data desc, slug`);

export const obterPublicacao = async (db, id) => (await db.query(`select ${COLUNAS} from publicacoes where id = $1`, [id]))[0];

export async function salvarPublicacao(db, p, id) {
  const valores = CAMPOS.map((c) => p[c]);
  const marcas = CAMPOS.map((_, i) => `$${i + 1}`);
  const [linha] = id
    ? await db.query(`update publicacoes set ${CAMPOS.map((c, i) => `${c} = ${marcas[i]}`).join(", ")}, atualizado_em = now() where id = $${CAMPOS.length + 1} returning id`, [...valores, id])
    : await db.query(`insert into publicacoes (${CAMPOS.join(", ")}) values (${marcas.join(", ")}) returning id`, valores);
  return linha?.id;
}
