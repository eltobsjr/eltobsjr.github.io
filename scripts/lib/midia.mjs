import { mkdir, writeFile, access } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { AwsClient } from "aws4fetch";

export const BUCKET = "midia";
const EXTENSOES = { "image/webp": "webp", "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "video/mp4": "mp4", "video/webm": "webm", "audio/mpeg": "mp3", "application/pdf": "pdf" };

/* Neon Object Storage (compatível com S3). Leitura é pública; escrita só com a chave local. */
export function criarMidia(env = process.env) {
  const base = String(env.AWS_ENDPOINT_URL_S3 || "").replace(/\/+$/, "");
  const url = (chave) => `${base}/${BUCKET}/${chave}`;
  const podeEnviar = Boolean(base && env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY);
  return {
    ativa: Boolean(base),
    podeEnviar,
    async enviar(bytes, tipo) {
      if (!podeEnviar) throw new Error("storage não configurado no .env (rode npm run configurar)");
      const ext = EXTENSOES[tipo];
      if (!ext) throw new Error(`tipo de arquivo não aceito: ${tipo}`);
      const chave = `${randomUUID()}.${ext}`;
      const aws = new AwsClient({ accessKeyId: env.AWS_ACCESS_KEY_ID, secretAccessKey: env.AWS_SECRET_ACCESS_KEY, region: env.AWS_REGION, service: "s3", retries: 2 });
      const r = await aws.fetch(url(chave), { method: "PUT", body: bytes, headers: { "Content-Type": tipo } });
      if (!r.ok) throw new Error(`o storage recusou o envio (HTTP ${r.status})`);
      return chave;
    },
    /* baixa para a pasta uma vez só; o site publicado serve a cópia, não o Neon */
    async baixar(chave, pasta) {
      const destino = join(pasta, chave);
      try { await access(destino); return destino; } catch { /* ainda não está em cache */ }
      if (!base) throw new Error(`defina AWS_ENDPOINT_URL_S3 para baixar ${chave}`);
      const r = await fetch(url(chave));
      if (!r.ok) throw new Error(`mídia ${chave}: HTTP ${r.status}`);
      await mkdir(pasta, { recursive: true });
      await writeFile(destino, Buffer.from(await r.arrayBuffer()));
      return destino;
    },
  };
}
