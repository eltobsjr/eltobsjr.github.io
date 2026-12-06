/* Servidor estático mínimo para conferir o _site localmente. */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, resolve, sep } from "node:path";

const raiz = resolve("_site");
const porta = Number(process.env.PORT) || 4173;
const TIPOS = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".xml": "application/xml", ".txt": "text/plain", ".webp": "image/webp", ".png": "image/png", ".svg": "image/svg+xml", ".mp4": "video/mp4", ".webm": "video/webm", ".mp3": "audio/mpeg", ".pdf": "application/pdf" };

createServer(async (req, res) => {
  try {
    let caminho = join(raiz, normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)));
    if (caminho !== raiz && !caminho.startsWith(raiz + sep)) throw new Error("fora da raiz");
    if (!extname(caminho)) caminho = join(caminho, "index.html");
    const corpo = await readFile(caminho);
    res.writeHead(200, { "Content-Type": TIPOS[extname(caminho)] || "application/octet-stream" }).end(corpo);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("404");
  }
}).listen(porta, "127.0.0.1", () => console.log(`http://localhost:${porta}/newsletter/`));
