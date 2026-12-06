export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const semAcento = (s) => String(s).normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export const slugificar = (s) => semAcento(s).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

export const dataLonga = (iso) => new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(iso + "T12:00:00Z"));

export const absoluta = (base, caminho) => new URL(caminho, base + "/").href;

/* JSON dentro de <script>: "<" escapado impede fechar a tag pelo conteúdo */
export const jsonSeguro = (obj) => JSON.stringify(obj).replace(/</g, "\\u003c");
