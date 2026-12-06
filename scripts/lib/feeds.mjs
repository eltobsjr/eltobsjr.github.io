import { esc, absoluta } from "./util.mjs";

const rfc822 = (iso) => new Date(iso + "T12:00:00Z").toUTCString();
const cdata = (s) => `<![CDATA[${s.replaceAll("]]>", "]]]]><![CDATA[>")}]]>`;
/* leitores de RSS não têm a base do site: caminhos viram absolutos */
export const absolutizarHtml = (html, base) => html.replace(/(\s(?:src|href))="\/(?!\/)/g, `$1="${base}/`);

export function rss(config, itens) {
  const hub = absoluta(config.siteUrl, "/newsletter/");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">
<channel>
  <title>${esc(config.nome)}</title>
  <link>${hub}</link>
  <atom:link href="${hub}rss.xml" rel="self" type="application/rss+xml" />
  <description>${esc(config.descricao)}</description>
  <language>pt-BR</language>
${itens.map(({ edicao: e, html }) => `  <item>
    <title>${esc(e.titulo)}</title>
    <link>${absoluta(config.siteUrl, e.url)}</link>
    <guid isPermaLink="true">${absoluta(config.siteUrl, e.url)}</guid>
    <pubDate>${rfc822(e.data)}</pubDate>
    <category>${esc(e.categoria)}</category>
    <description>${esc(e.descricao)}</description>
    <content:encoded>${cdata(absolutizarHtml(html, config.siteUrl))}</content:encoded>
  </item>`).join("\n")}
</channel>
</rss>
`;
}

export function sitemap(config, edicoes) {
  const paginas = [["/"], ["/newsletter/", edicoes[0]?.data], ["/newsletter/privacidade/"], ...edicoes.map((e) => [e.url, e.atualizado || e.data])];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paginas.map(([c, d]) => `  <url><loc>${absoluta(config.siteUrl, c)}</loc>${d ? `<lastmod>${d}</lastmod>` : ""}</url>`).join("\n")}
</urlset>
`;
}
