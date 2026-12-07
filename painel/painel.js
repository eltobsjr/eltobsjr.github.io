(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  /* o token vem no link do terminal; sai da barra de endereço e fica só nesta aba */
  if (location.hash.length > 1) { sessionStorage.setItem("painel", location.hash.slice(1)); history.replaceState(null, "", "/"); }
  const token = sessionStorage.getItem("painel") || "";
  const form = $("#form"), aviso = $("#aviso");
  let atual = null, sujo = false;
  const dizer = (t) => { aviso.textContent = t; };
  const el = (tag, props = {}, ...filhos) => { const e = Object.assign(document.createElement(tag), props); e.append(...filhos); return e; };

  async function api(caminho, metodo = "GET", dados, tipo) {
    const r = await fetch("/api/" + caminho, { method: metodo, headers: { "x-painel-token": token, ...(dados && { "Content-Type": tipo || "application/json" }) }, body: dados && (tipo ? dados : JSON.stringify(dados)) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.erro || `erro ${r.status}`);
    return d;
  }
  const tentar = (f) => async (...a) => { try { await f(...a); } catch (e) { dizer("⚠ " + e.message); } };

  const listar = tentar(async () => {
    const itens = await api("publicacoes");
    $("#lista").replaceChildren(...itens.map((p) => {
      const b = el("button", { type: "button", className: "item" }, p.titulo, el("small", { textContent: `${p.status} · ${p.data} · ♥ ${p.curtidas}${p.pendentes ? ` · ${p.pendentes} comentário(s) pendente(s)` : ""}` }));
      if (p.id === atual) b.setAttribute("aria-current", "true");
      b.onclick = () => abrir(p.id);
      return b;
    }));
    $("#pendentes").textContent = itens.reduce((n, p) => n + p.pendentes, 0) || "";
    $("#pub-link").replaceChildren(el("option", { value: "", textContent: "Link para publicação…" }),
      ...itens.filter((p) => p.status === "publicado" && p.id !== atual).map((p) => el("option", { value: p.slug, textContent: p.titulo })));
  });

  const previa = tentar(async () => { $("#previa").innerHTML = (await api("previa", "POST", { corpo: form.elements.corpo.value, slug: form.elements.slug.value })).html; });
  let espera;
  form.addEventListener("input", (e) => { sujo = true; if (e.target.name === "corpo") { clearTimeout(espera); espera = setTimeout(previa, 400); } });
  /* abre a página inteira, com o mesmo modelo do site; a aba é aberta já no clique para o navegador não bloquear */
  $("#ver-pagina").onclick = tentar(async () => {
    const aba = window.open("", "_blank");
    try {
      dizer("Montando a página…");
      const d = Object.fromEntries(new FormData(form)); d.destaque = form.elements.destaque.checked;
      aba.location = (await api("pagina", "POST", d)).url; dizer("");
    } catch (e) { aba.close(); throw e; }
  });
  const descartar = () => !sujo || confirm("Descartar as alterações não salvas?");
  addEventListener("beforeunload", (e) => { if (sujo) e.preventDefault(); });

  function preencher(p) {
    atual = p.id || null; sujo = false;
    for (const n of ["titulo", "slug", "subtitulo", "descricao", "data", "capa", "capa_alt", "capa_legenda", "corpo"]) form.elements[n].value = p[n] || "";
    if (p.categoria) form.elements.categoria.value = p.categoria;
    form.elements.tags.value = (p.tags || []).join(", ");
    form.elements.destaque.checked = !!p.destaque;
    $("#situacao").textContent = p.id ? p.status : "nova";
    $("#excluir").disabled = $("#zerar").disabled = !p.id;
    previa(); listar();
  }
  const abrir = tentar(async (id) => { if (descartar()) { preencher(await api("publicacoes/" + id)); dizer(""); } });
  $("#nova").onclick = () => { if (descartar()) { form.reset(); preencher({}); } };

  form.addEventListener("submit", tentar(async (e) => {
    e.preventDefault();
    const status = e.submitter?.value || "rascunho";
    if (status === "publicado" && !confirm("Publicar este texto no site?")) return;
    const d = Object.fromEntries(new FormData(form));
    d.status = status; d.destaque = form.elements.destaque.checked;
    const r = await api("publicacoes" + (atual ? "/" + atual : ""), atual ? "PUT" : "POST", d);
    const eraPublicado = $("#situacao").textContent === "publicado";
    sujo = false;
    preencher(await api("publicacoes/" + r.id));
    dizer(status === "publicado" || eraPublicado ? "Salvo. Clique em “Atualizar o site” para a mudança ir ao ar." : "Rascunho salvo.");
  }));
  $("#excluir").onclick = tentar(async () => {
    if (!confirm("Excluir a publicação, os comentários e as curtidas dela? Não dá para desfazer.")) return;
    await api("publicacoes/" + atual, "DELETE"); form.reset(); sujo = false; preencher({}); dizer("Excluída. Atualize o site para tirar do ar.");
  });
  $("#zerar").onclick = tentar(async () => { if (confirm("Apagar todas as curtidas desta publicação?")) { await api(`publicacoes/${atual}/curtidas`, "DELETE"); listar(); } });
  $("#site").onclick = tentar(async () => { dizer("Pedindo o deploy ao GitHub…"); await api("publicar-site", "POST", {}); dizer("Deploy iniciado. O site muda em alguns minutos."); });

  const corpo = form.elements.corpo;
  const mudou = () => { corpo.focus(); sujo = true; previa(); };
  const selecao = () => corpo.value.slice(corpo.selectionStart, corpo.selectionEnd);
  const inserir = (t) => { corpo.setRangeText(`\n\n${t}\n\n`, corpo.selectionStart, corpo.selectionEnd, "end"); mudou(); };
  const envolver = (antes, depois, padrao) => { corpo.setRangeText(antes + (selecao() || padrao) + depois, corpo.selectionStart, corpo.selectionEnd, "end"); mudou(); };
  const limpar = (t, proibidos) => t.replace(proibidos, "").replace(/\s+/g, " ").trim();
  document.querySelectorAll("[data-inserir]").forEach((b) => { b.onclick = () => inserir(b.dataset.inserir); });
  document.querySelectorAll("[data-envolver]").forEach((b) => { b.onclick = () => envolver(b.dataset.envolver, b.dataset.envolver, "texto"); });
  /* citação, destaque e caixas: a seleção vira o conteúdo do bloco */
  document.querySelectorAll("[data-caixa]").forEach((b) => {
    b.onclick = () => inserir((b.dataset.caixa ? `> [!${b.dataset.caixa}]\n` : "") + (selecao() || "Texto").split("\n").map((l) => "> " + l).join("\n"));
  });
  $("#link").onclick = () => {
    const url = prompt("Endereço do link (https://…):", "https://");
    if (!url) return;
    if (!/^https:\/\/[^\s()]+\.[^\s()]+$/.test(url.trim())) return dizer("⚠ O link precisa começar com https:// e não pode ter espaços.");
    envolver("[", `](${url.trim()})`, "texto do link");
  };
  $("#pub-link").onchange = (e) => {
    const op = e.target.selectedOptions[0];
    if (op.value) envolver("[", `](pub:${op.value})`, limpar(op.textContent, /[[\]]/g));
    e.target.value = "";
  };
  /* animações da pasta animacoes/: a lista vem do servidor; inserir já deixa a descrição e a legenda para trocar */
  tentar(async () => {
    $("#anim").append(...(await api("animacoes")).map((n) => el("option", { value: n, textContent: n })));
  })();
  $("#anim").onchange = (e) => {
    if (e.target.value) inserir(`![Descreva o que a animação mostra](anim:${e.target.value}#16x9 "Legenda da animação")`);
    e.target.value = "";
  };
  $("#video").onclick = () => {
    const url = prompt("Link do vídeo no YouTube:", "https://youtu.be/");
    if (!url) return;
    if (!/^https:\/\/(www\.)?(youtube\.com\/watch\?v=|youtu\.be\/)[\w-]{11}\S*$/.test(url.trim())) return dizer("⚠ Use um link do YouTube (youtube.com/watch?v=… ou youtu.be/…).");
    inserir(`![Vídeo](${url.trim()})`);
  };

  /* imagens são reduzidas no navegador antes de subir: no máximo 1600 px, em WebP */
  async function subir(arquivo) {
    if (arquivo.size > 30_000_000) throw new Error("arquivo maior que 30 MB");
    let blob = arquivo;
    if (arquivo.type.startsWith("image/") && arquivo.type !== "image/gif") {
      const img = await createImageBitmap(arquivo), k = Math.min(1, 1600 / img.width);
      const tela = el("canvas", { width: Math.round(img.width * k), height: Math.round(img.height * k) });
      tela.getContext("2d").drawImage(img, 0, 0, tela.width, tela.height);
      blob = await new Promise((ok) => tela.toBlob(ok, "image/webp", .82));
    }
    dizer(`Enviando ${arquivo.name}…`);
    const { url } = await api("midias", "POST", blob, blob.type);
    dizer("Arquivo enviado.");
    return url;
  }
  $("#anexo").onchange = tentar(async (e) => {
    const f = e.target.files[0]; e.target.value = "";
    if (!f) return;
    const nome = limpar(f.name, /[[\]]/g), url = await subir(f);
    inserir(f.type === "application/pdf" ? `[Baixar PDF: ${nome}](${url})` : `![${nome}](${url})`);
  });

  /* foto: uma vira figura (com posição); várias seguidas viram galeria */
  const dlg = $("#dlg-foto"), formFoto = $("#form-foto"), linhas = $("#linhas-foto");
  const fecharFoto = () => { linhas.querySelectorAll("img").forEach((i) => URL.revokeObjectURL(i.src)); linhas.replaceChildren(); formFoto.reset(); dlg.close(); };
  $("#foto").onclick = () => { formFoto.reset(); formFoto.elements.posicao.disabled = false; linhas.replaceChildren(); dlg.showModal(); };
  $("#foto-cancelar").onclick = fecharFoto;
  dlg.addEventListener("cancel", (e) => { e.preventDefault(); fecharFoto(); });
  $("#fotos").onchange = (e) => {
    const arquivos = [...e.target.files];
    formFoto.elements.posicao.disabled = arquivos.length > 1;
    linhas.replaceChildren(...arquivos.map((f) => el("div", { className: "foto-linha" },
      el("img", { src: URL.createObjectURL(f), alt: "" }),
      el("div", { className: "caixa" },
        el("label", {}, `Descrição de ${f.name} (obrigatória)`, el("input", { name: "alt", required: true, maxLength: 200 })),
        el("label", {}, "Legenda e crédito (opcional)", el("input", { name: "legenda", maxLength: 300, placeholder: "O que a foto mostra. Foto: autor" }))))));
  };
  formFoto.addEventListener("submit", tentar(async (e) => {
    e.preventDefault();
    const arquivos = [...$("#fotos").files], posicao = arquivos.length === 1 && formFoto.elements.posicao.value;
    const campos = (n) => [...linhas.querySelectorAll(`[name=${n}]`)].map((i) => i.value);
    const alts = campos("alt"), legendas = campos("legenda"), partes = [];
    fecharFoto(); // fecha antes de enviar: o progresso e os erros aparecem no aviso
    for (const [i, f] of arquivos.entries()) {
      const legenda = limpar(legendas[i], /["\\]/g);
      partes.push(`![${limpar(alts[i], /[[\]]/g)}](${await subir(f)}${posicao ? "#" + posicao : ""}${legenda ? ` "${legenda}"` : ""})`);
    }
    inserir(partes.join("\n"));
  }));
  $("#arquivo-capa").onchange = tentar(async (e) => { if (e.target.files[0]) { form.elements.capa.value = await subir(e.target.files[0]); sujo = true; } });

  const comentarios = tentar(async () => {
    const itens = await api("comentarios");
    $("#tela-com").replaceChildren(...(itens.length ? itens.map((c) => {
      const nome = el("input", { value: c.nome, maxLength: 60 }), texto = el("textarea", { value: c.texto, rows: 3, maxLength: 1000 });
      const botao = (rotulo, acao, classe = "") => el("button", { type: "button", className: "btn " + classe, textContent: rotulo, onclick: tentar(async () => { await acao(); await comentarios(); await listar(); }) });
      const salvar = (status) => () => api("comentarios/" + c.id, "PUT", { nome: nome.value, texto: texto.value, status });
      return el("div", { className: "item caixa" },
        el("small", { textContent: `${c.status} · ${c.titulo} · ${new Date(c.criado_em).toLocaleString("pt-BR")}` }), nome, texto,
        el("div", { className: "linha" },
          c.status === "pendente" ? botao("Aprovar", salvar("aprovado"), "btn-cheio") : botao("Ocultar", salvar("pendente")),
          botao("Salvar edição", salvar(c.status)),
          botao("Excluir", async () => { if (confirm("Excluir este comentário?")) await api("comentarios/" + c.id, "DELETE"); }, "perigo")));
    }) : [el("p", { textContent: "Nenhum comentário." })]));
  });
  const aba = (com) => { $("#tela-com").hidden = !com; $("#tela-pub").hidden = com; if (com) comentarios(); else listar(); };
  $("#aba-com").onclick = () => aba(true);
  $("#aba-pub").onclick = () => aba(false);

  tentar(async () => {
    const e = await api("estado");
    form.elements.categoria.replaceChildren(...e.categorias.map((c) => el("option", { textContent: c })));
    if (!e.upload) dizer("Upload desligado: storage não configurado no .env.");
    preencher({});
  })();
})();
