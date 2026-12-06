/* Prepara o banco: tabelas, usuários restritos e arquivos de ambiente. Nenhum segredo é impresso.
   Pré-requisito: .env com DATABASE_URL (dono), vindo de `neon env pull`. */
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { conectar } from "./lib/db.mjs";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/* separa o esquema em instruções sem quebrar o bloco do $$ ... $$ */
export function instrucoes(sql) {
  const saida = []; let atual = "", dentro = false;
  for (const parte of sql.replace(/--.*$/gm, "").split(/(\$\$|;)/)) {
    if (parte === "$$") dentro = !dentro;
    if (parte === ";" && !dentro) { if (atual.trim()) saida.push(atual.trim()); atual = ""; } else atual += parte;
  }
  if (atual.trim()) saida.push(atual.trim());
  return saida;
}

export const senha = () => `Aa1-${randomBytes(30).toString("base64url")}`;

function gravarEnv(arquivo, valores) {
  const linhas = existsSync(arquivo) ? readFileSync(arquivo, "utf8").split("\n").filter((l) => l && !(l.split("=")[0] in valores)) : [];
  writeFileSync(arquivo, [...linhas, ...Object.entries(valores).map(([k, v]) => `${k}=${v}`)].join("\n") + "\n", { mode: 0o600 });
  chmodSync(arquivo, 0o600);
}

const lerEnv = (arquivo) => Object.fromEntries((existsSync(arquivo) ? readFileSync(arquivo, "utf8") : "").split("\n").map((l) => /^([A-Z0-9_]+)=["']?(.*?)["']?$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2]]));

/* Copia o que a nuvem precisa. Os valores vão pela entrada padrão: não aparecem na tela nem no histórico.
   A conexão do dono (DATABASE_URL do .env) nunca é enviada. */
export function enviarParaNuvem(destino, raiz = RAIZ, executar = execFileSync) {
  const local = lerEnv(join(raiz, ".env")), worker = lerEnv(join(raiz, "worker/.dev.vars"));
  const mandar = (comando, args, valor, cwd = raiz) => {
    if (!valor) return console.log(`pulado (vazio): ${args.at(-1)}`);
    executar(comando, args, { cwd, input: valor, stdio: ["pipe", "inherit", "inherit"] });
  };
  if (destino === "github") {
    mandar("gh", ["secret", "set", "DATABASE_URL_LEITURA"], local.DATABASE_URL_LEITURA);
    for (const nome of ["AWS_ENDPOINT_URL_S3", "API_URL", "TURNSTILE_SITE_KEY"]) mandar("gh", ["variable", "set", nome], local[nome]);
  } else {
    for (const nome of ["DATABASE_URL", "SAL"]) mandar("npx", ["wrangler", "secret", "put", nome], worker[nome], join(raiz, "worker"));
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const destino = ["github", "worker"].find((d) => process.argv.includes(`--${d}`));
  if (destino) {
    try { enviarParaNuvem(destino); process.exit(0); } catch { console.error(`Falhou. Confira o login (${destino === "github" ? "gh auth status" : "npx wrangler login"}).`); process.exit(1); }
  }
  const url = process.env.DATABASE_URL;
  if (!url) { console.error("Falta DATABASE_URL no .env (rode o comando `neon env pull` do guia)."); process.exit(1); }
  try {
    const db = conectar(url);
    for (const i of instrucoes(readFileSync(join(RAIZ, "db/schema.sql"), "utf8"))) await db.query(i);
    const restrito = async (papel) => {
      const s = senha(); /* caracteres seguros: só base64url */
      await db.query(`alter role ${papel} with login password '${s}'`);
      const u = new URL(url); u.username = papel; u.password = s; return u.href;
    };
    const api = await restrito("site_api"), build = await restrito("site_build");
    const vars = join(RAIZ, "worker/.dev.vars");
    const jaTem = existsSync(vars) ? readFileSync(vars, "utf8") : "";
    gravarEnv(vars, { DATABASE_URL: api, ...(!/^SAL=.+/m.test(jaTem) && { SAL: randomBytes(32).toString("base64url") }), ...(!/^ALLOWED_ORIGINS=/m.test(jaTem) && { ALLOWED_ORIGINS: "http://localhost:4173" }) });
    gravarEnv(join(RAIZ, ".env"), { DATABASE_URL_LEITURA: build });
    console.log("Banco pronto: tabelas criadas, usuários restritos configurados.\nGravado em .env e worker/.dev.vars (ambos fora do git).");
  } catch (e) {
    console.error("Erro:", String(e.message).replace(/postgres(ql)?:\/\/\S+/g, "<url>").replace(/password '[^']*'/g, "password '***'"));
    process.exit(1);
  }
}
