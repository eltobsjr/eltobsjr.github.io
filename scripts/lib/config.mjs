import { readFileSync } from "node:fs";
import { join } from "node:path";

/* Configuração única da newsletter. As variáveis de ambiente (CI) vencem o JSON. */
export function lerConfig(raiz, env = process.env) {
  const c = JSON.parse(readFileSync(join(raiz, "newsletter.config.json"), "utf8"));
  c.siteUrl = c.siteUrl.replace(/\/+$/, "");
  const api = (env.API_URL || c.api || "").trim().replace(/\/+$/, "");
  const siteKey = (env.TURNSTILE_SITE_KEY || c.turnstileSiteKey || "").trim();
  if (api && !/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)[:/])/.test(api)) throw new Error("A URL da API precisa usar https.");
  c.interacoes = { api, turnstileSiteKey: siteKey, ativa: Boolean(api && siteKey) };
  /* e-mail fica desligado até emailAtivo virar true */
  c.inscricao = { endpoint: api && `${api}/subscribe`, turnstileSiteKey: siteKey, ativa: Boolean(c.emailAtivo && api && siteKey) };
  return c;
}
