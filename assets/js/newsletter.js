/* Newsletter: inscrição, busca/filtros/paginação e leitura. Sem dependências. */
(() => {
  "use strict";
  const root = document.documentElement;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const semAcento = (s) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

  /* ---------- topo e tema (na home quem cuida disso é o main.js) ---------- */
  if (document.body.classList.contains("nl")) {
    $("#tema").addEventListener("click", () => {
      const t = root.dataset.theme === "light" ? "dark" : "light";
      root.dataset.theme = t;
      try { localStorage.setItem("tema", t); } catch (e) {}
    });
    addEventListener("scroll", () => $(".topo").classList.toggle("rolou", scrollY > 8), { passive: true });
  }

  /* ---------- inscrição ---------- */
  const MENSAGENS = {
    pending_confirmation: "Pedido recebido. Se este e-mail ainda não estava na lista, chega um link para confirmar. Confira também o spam.",
    invalid_email: "Esse e-mail não parece válido. Confira e tente de novo.",
    consent_required: "Marque a caixa de consentimento para continuar.",
    captcha_failed: "A verificação anti-spam não passou. Tente novamente.",
    captcha_pending: "Aguarde a verificação anti-spam terminar e envie de novo.",
    captcha_unavailable: "Não foi possível carregar a verificação anti-spam. Verifique bloqueadores e recarregue a página.",
    rejected: "Não foi possível inscrever este e-mail. Se for um engano, escreva pelo contato do site.",
    rate_limited: "Muitas tentativas. Espere um minuto e tente de novo.",
    network: "Sem conexão com o serviço de inscrição. Nada foi registrado; tente de novo.",
    erro: "O serviço de inscrição falhou. Nada foi confirmado; tente de novo mais tarde.",
  };
  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  let scriptTurnstile;
  const carregarTurnstile = () => (scriptTurnstile ||= new Promise((ok, falha) => {
    if (window.turnstile) return ok(window.turnstile);
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.onload = () => ok(window.turnstile);
    s.onerror = () => { scriptTurnstile = null; s.remove(); falha(new Error("turnstile")); };
    document.head.appendChild(s);
  }));

  $$("[data-inscrever]").forEach((form) => {
    const { endpoint, sitekey } = form.dataset;
    if (!endpoint || !sitekey) { form.addEventListener("submit", (e) => e.preventDefault()); return; }
    const email = form.elements.email, consentimento = form.elements.consentimento;
    const botao = $("button[type=submit]", form), rotulo = $(".rotulo", botao), status = $(".inscrever-status", form);
    let token = "", widget = null, preparando = null;

    const avisar = (estado, chave) => {
      form.dataset.estado = estado;
      status.textContent = chave ? MENSAGENS[chave] || MENSAGENS.erro : "";
    };
    /* o Turnstile só é baixado quando a pessoa interage: não pesa no carregamento */
    const preparar = () => (preparando ||= carregarTurnstile().then((t) => {
      widget = t.render($("[data-turnstile]", form), {
        sitekey, theme: root.dataset.theme === "light" ? "light" : "dark",
        callback: (v) => { token = v; if (form.dataset.estado === "aguardando") avisar("", ""); },
        "expired-callback": () => { token = ""; },
        "error-callback": () => { token = ""; avisar("erro", "captcha_unavailable"); },
      });
    }).catch(() => { preparando = null; avisar("erro", "captcha_unavailable"); }));
    form.addEventListener("focusin", preparar, { once: true });

    const invalidar = (campo, chave) => { campo.setAttribute("aria-invalid", "true"); campo.focus(); avisar("erro", chave); };
    form.addEventListener("input", (e) => e.target.removeAttribute("aria-invalid"));

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (form.dataset.estado === "enviando") return;
      if (!EMAIL.test(email.value.trim())) return invalidar(email, "invalid_email");
      if (!consentimento.checked) return invalidar(consentimento, "consent_required");
      preparar();
      if (!token) return avisar("aguardando", "captcha_pending");

      avisar("enviando", "");
      botao.setAttribute("aria-disabled", "true");
      form.setAttribute("aria-busy", "true");
      rotulo.textContent = "Enviando…";
      try {
        const r = await fetch(endpoint, {
          method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(20000),
          body: JSON.stringify({ email: email.value.trim(), consentimento: true, website: form.elements.website.value, token }),
        });
        const dados = await r.json().catch(() => ({}));
        /* sucesso só com confirmação explícita do servidor */
        if (r.ok && dados.ok === true) { avisar("sucesso", "pending_confirmation"); form.reset(); }
        else avisar("erro", dados.code);
      } catch {
        avisar("erro", "network");
      } finally {
        token = "";
        if (widget !== null) window.turnstile.reset(widget);
        botao.removeAttribute("aria-disabled");
        form.removeAttribute("aria-busy");
        rotulo.textContent = "Inscrever-se";
      }
    });
  });

  /* ---------- curtidas e comentários ---------- */
  const caixa = $("[data-interacoes]");
  if (caixa) {
    const api = caixa.dataset.interacoes, form = $("form", caixa), aviso = $("[data-aviso]", caixa), curtir = $("[data-curtir]", caixa);
    let token = "", widget = null, preparando = null;
    const chamar = async (caminho, corpo) => {
      const r = await fetch(api + caminho, { signal: AbortSignal.timeout(20000), ...(corpo && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || d.ok !== true) throw new Error(d.code || "erro");
      return d;
    };
    const placar = (d) => { $("[data-total]", curtir).textContent = d.curtidas || ""; curtir.setAttribute("aria-pressed", d.curtiu); curtir.disabled = false; };
    chamar("").then((d) => {
      placar(d);
      /* nome e texto entram só como texto: nada do visitante vira HTML */
      const el = (tag, texto) => Object.assign(document.createElement(tag), { textContent: texto });
      $("[data-comentarios]", caixa).replaceChildren(...(d.comentarios.length ? d.comentarios.map((c) => {
        const li = document.createElement("li");
        li.append(el("b", c.nome), el("time", new Date(c.criado_em).toLocaleDateString("pt-BR")), el("p", c.texto));
        return li;
      }) : [el("li", "Ainda não há comentários.")]));
    }).catch(() => { aviso.textContent = "Curtidas e comentários estão indisponíveis agora."; for (const c of $$("input, textarea, button", form)) c.disabled = true; });
    curtir.addEventListener("click", () => { curtir.disabled = true; chamar("/curtir", {}).then(placar).catch((e) => { curtir.disabled = false; aviso.textContent = e.message === "rate_limited" ? MENSAGENS.rate_limited : "Não foi possível curtir agora."; }); });

    const preparar = () => (preparando ||= carregarTurnstile().then((t) => {
      widget = t.render($("[data-turnstile]", form), { sitekey: caixa.dataset.sitekey, theme: root.dataset.theme === "light" ? "light" : "dark", callback: (v) => { token = v; }, "expired-callback": () => { token = ""; } });
    }).catch(() => { preparando = null; aviso.textContent = MENSAGENS.captcha_unavailable; }));
    form.addEventListener("focusin", preparar, { once: true });
    const dizer = (estado, texto) => { form.dataset.estado = estado; aviso.textContent = texto; };
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (form.dataset.estado === "enviando") return;
      const nome = form.elements.nome.value.trim(), texto = form.elements.texto.value.trim();
      if (!nome || !texto) return dizer("erro", "Preencha o nome e o comentário.");
      preparar();
      if (!token) return dizer("aguardando", MENSAGENS.captcha_pending);
      dizer("enviando", "Enviando…");
      try { await chamar("/comentarios", { nome, texto, website: form.elements.website.value, token }); form.reset(); dizer("sucesso", "Comentário recebido. Ele aparece depois de aprovado."); }
      catch (erro) { dizer("erro", { rate_limited: MENSAGENS.rate_limited, captcha_failed: MENSAGENS.captcha_failed, too_many_pending: "Você já tem comentários aguardando aprovação." }[erro.message] || "Não foi possível enviar. Tente mais tarde."); }
      finally { token = ""; if (widget !== null) window.turnstile.reset(widget); }
    });
  }

  /* ---------- carrossel da home: rolagem nativa; botões e contador só quando há mais do que cabe ---------- */
  for (const car of $$("[data-carrossel]")) {
    const pista = $("[data-car-pista]", car), slides = $$(".nl-slide", pista), ctrl = $("[data-car-ctrl]", car);
    const pos = $("[data-car-pos]", car), ant = $("[data-car-ant]", car), prox = $("[data-car-prox]", car);
    const reduzir = matchMedia("(prefers-reduced-motion: reduce)");
    const passo = () => slides[0].offsetWidth + (parseFloat(getComputedStyle(pista).columnGap) || 0);
    const atualizar = () => {
      const sobra = pista.scrollWidth - pista.clientWidth > 4;
      ctrl.hidden = !sobra;
      if (!sobra) return;
      const e = pista.getBoundingClientRect();
      const vis = slides.map((s, i) => [s.getBoundingClientRect(), i]).filter(([r]) => r.right > e.left + r.width * .5 && r.left < e.right - r.width * .5).map(([, i]) => i);
      const a = vis.length ? vis[0] : 0, b = vis.length ? vis[vis.length - 1] : 0;
      pos.textContent = a === b ? `${a + 1} de ${slides.length}` : `${a + 1} a ${b + 1} de ${slides.length}`;
      ant.disabled = pista.scrollLeft <= 4;
      prox.disabled = pista.scrollLeft >= pista.scrollWidth - pista.clientWidth - 4;
    };
    const ir = (d) => pista.scrollBy({ left: d * passo(), behavior: reduzir.matches ? "auto" : "smooth" });
    ant.addEventListener("click", () => ir(-1));
    prox.addEventListener("click", () => ir(1));
    let quadro = 0;
    pista.addEventListener("scroll", () => { cancelAnimationFrame(quadro); quadro = requestAnimationFrame(atualizar); }, { passive: true });
    new ResizeObserver(atualizar).observe(pista);
    atualizar();
  }

  /* ---------- animações: reiniciar recarrega o iframe; tela cheia usa a API do navegador ---------- */
  for (const figura of $$("figure.animacao")) {
    const quadro = $("iframe", figura);
    $("[data-anim-reiniciar]", figura)?.addEventListener("click", () => { quadro.src = quadro.src; });
    const cheia = $("[data-anim-tela-cheia]", figura);
    if (cheia && !quadro.requestFullscreen) cheia.hidden = true;
    cheia?.addEventListener("click", () => quadro.requestFullscreen?.());
  }
  /* tema: o iframe é isolado, então o site manda o tema por mensagem; o color-scheme do iframe igual ao da página evita fundo opaco */
  const quadros = $$("figure.animacao iframe");
  if (quadros.length) {
    const tema = () => (document.documentElement.dataset.theme === "light" ? "light" : "dark");
    const avisar = (q) => { q.style.colorScheme = tema(); q.contentWindow?.postMessage({ tema: tema() }, "*"); };
    addEventListener("message", (e) => { if (e.data?.anim === "pronto") { const q = quadros.find((x) => x.contentWindow === e.source); if (q) avisar(q); } });
    addEventListener("load", () => quadros.forEach(avisar));
    new MutationObserver(() => quadros.forEach(avisar)).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    quadros.forEach((q) => { q.style.colorScheme = tema(); });
  }

  /* ---------- busca, filtros e paginação ---------- */
  const lista = $("[data-lista]");
  if (lista) {
    const itens = $$(".ed", lista), porPagina = Number(lista.dataset.porPagina) || 6;
    const ferramentas = $("[data-ferramentas]"), busca = $("#busca"), nav = $("[data-paginas]");
    const botoes = $$(".filtro", ferramentas);
    const q = new URLSearchParams(location.search);
    let categoria = botoes.some((b) => b.dataset.cat === q.get("categoria")) ? q.get("categoria") : "Todas";
    let pagina = Math.max(1, Number.parseInt(q.get("pagina"), 10) || 1);
    let corpo = null, pedido = null;
    busca.value = q.get("q") || "";
    ferramentas.hidden = false;

    const buscarCorpo = () => (pedido ||= fetch("/newsletter/busca.json")
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then((d) => { corpo = new Map(d.map((x) => [x.slug, semAcento(x.texto)])); aplicar(); })
      .catch(() => { pedido = null; })); // sem o índice, a busca segue só nos metadados

    function aplicar() {
      const termos = semAcento(busca.value).split(/\s+/).filter(Boolean);
      const achados = itens.filter((i) => (categoria === "Todas" || i.dataset.cat === categoria)
        && termos.every((t) => i.dataset.busca.includes(t) || corpo?.get(i.dataset.slug)?.includes(t)));
      const total = Math.max(1, Math.ceil(achados.length / porPagina));
      pagina = Math.min(pagina, total);
      const visiveis = new Set(achados.slice((pagina - 1) * porPagina, pagina * porPagina));
      itens.forEach((i) => { i.hidden = !visiveis.has(i); });
      botoes.forEach((b) => b.setAttribute("aria-pressed", b.dataset.cat === categoria));
      $("[data-contagem]").textContent = achados.length === 1 ? "1 edição" : `${achados.length} edições`;
      $("[data-sem-resultado]").hidden = achados.length > 0;
      nav.hidden = total < 2;
      nav.replaceChildren(...Array.from({ length: total }, (_, n) => {
        const b = document.createElement("button");
        b.type = "button"; b.className = "filtro"; b.textContent = n + 1;
        b.setAttribute("aria-label", `Página ${n + 1}`);
        if (n + 1 === pagina) { b.setAttribute("aria-current", "page"); b.setAttribute("aria-pressed", "true"); }
        b.addEventListener("click", () => { pagina = n + 1; aplicar(); $('[aria-current="page"]', nav)?.focus({ preventScroll: true }); ferramentas.scrollIntoView(); });
        return b;
      }));
      const p = new URLSearchParams();
      if (busca.value) p.set("q", busca.value);
      if (categoria !== "Todas") p.set("categoria", categoria);
      if (pagina > 1) p.set("pagina", pagina);
      history.replaceState(null, "", location.pathname + (p.size ? "?" + p : "") + location.hash);
    }
    busca.addEventListener("input", () => { pagina = 1; buscarCorpo(); aplicar(); });
    botoes.forEach((b) => b.addEventListener("click", () => { categoria = b.dataset.cat; pagina = 1; aplicar(); }));
    $("[data-limpar]").addEventListener("click", () => { busca.value = ""; categoria = "Todas"; pagina = 1; aplicar(); busca.focus(); });
    if (busca.value) buscarCorpo();
    aplicar();
  }

  /* ---------- leitura ---------- */
  const copiar = async (botao, texto) => {
    const antes = botao.textContent;
    try { await navigator.clipboard.writeText(texto); botao.textContent = "Copiado"; }
    catch { botao.textContent = "Não foi possível copiar"; }
    setTimeout(() => { botao.textContent = antes; }, 1800);
  };
  $$("[data-copiar-link]").forEach((b) => b.addEventListener("click", () => copiar(b, b.dataset.copiarLink)));

  $$("[data-prosa] pre.codigo").forEach((pre) => {
    const caixa = document.createElement("div");
    caixa.className = "bloco-codigo";
    const barra = document.createElement("div");
    barra.className = "bloco-barra";
    const lang = document.createElement("span");
    lang.textContent = pre.dataset.lang;
    const b = document.createElement("button");
    b.type = "button"; b.textContent = "Copiar"; b.setAttribute("aria-live", "polite");
    b.addEventListener("click", () => copiar(b, pre.textContent.replace(/\n$/, "")));
    barra.append(lang, b);
    pre.tabIndex = 0;
    pre.replaceWith(caixa);
    caixa.append(barra, pre);
  });

  /* foto ampliada: clique ou Enter abre; Esc ou clique fecha e o foco volta à foto */
  const fotos = $$("[data-prosa] img.midia").filter((i) => !i.closest("a"));
  const ampliar = (img) => {
    const d = document.createElement("dialog"), legenda = document.createElement("p");
    d.className = "ampliada";
    d.setAttribute("aria-label", img.alt || "Foto ampliada");
    legenda.textContent = img.closest("figure")?.querySelector("figcaption")?.textContent || "";
    d.append(Object.assign(document.createElement("img"), { src: img.currentSrc || img.src, alt: img.alt }), legenda);
    d.addEventListener("click", () => d.close());
    d.addEventListener("close", () => { d.remove(); img.focus(); });
    document.body.append(d);
    d.showModal();
  };
  fotos.forEach((img) => {
    img.tabIndex = 0;
    img.title = "Ampliar foto";
    img.addEventListener("click", () => ampliar(img));
    img.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); ampliar(img); } });
  });

  const prosa = $("[data-artigo] [data-prosa]");
  if (!prosa) return;
  const linha = $("[data-progresso]");
  const progresso = () => {
    const r = prosa.getBoundingClientRect(), total = r.height - innerHeight * .6;
    const p = total > 0 ? Math.min(1, Math.max(0, (innerHeight * .4 - r.top) / total)) : Number(r.bottom <= innerHeight);
    linha.style.transform = `scaleX(${p.toFixed(4)})`;
  };
  addEventListener("scroll", progresso, { passive: true });
  addEventListener("resize", progresso);
  progresso();

  const sumario = $("[data-sumario]");
  if (sumario) {
    const largo = matchMedia("(min-width: 960px)");
    const ajustar = () => { sumario.open = largo.matches; };
    largo.addEventListener("change", ajustar);
    ajustar();
    const links = new Map($$("a", sumario).map((a) => [a.hash.slice(1), a]));
    sumario.addEventListener("click", (e) => { if (e.target.closest("a") && !largo.matches) sumario.open = false; });
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return;
      links.forEach((a) => a.removeAttribute("aria-current"));
      links.get(e.target.id)?.setAttribute("aria-current", "location");
    }), { rootMargin: "-80px 0px -70% 0px" });
    links.forEach((_, id) => { const h = document.getElementById(id); if (h) io.observe(h); });
  }
})();
