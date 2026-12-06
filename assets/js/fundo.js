/* Fundo vivo: nuvens de caracteres que seguem o ponteiro (ou o scroll no toque). Usado na home e na newsletter. */
(() => {
  "use strict";
  const manchas = [...document.querySelectorAll(".fundo-vivo span")];
  if (!manchas.length || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const fino = matchMedia("(hover: hover) and (pointer: fine)").matches;

  /* ---------- rAF próprio ---------- */
  const tarefas = [];
  let rodando = false;
  const quadro = () => {
    let mais = false;
    for (const f of tarefas) if (f()) mais = true;
    if (mais && !document.hidden) requestAnimationFrame(quadro); else rodando = false;
  };
  const acordar = () => { if (!rodando && !document.hidden) { rodando = true; requestAnimationFrame(quadro); } };
  document.addEventListener("visibilitychange", acordar);

  /* ---------- manchas seguem o ponteiro (ou o scroll no toque) ---------- */
  // cada mancha é uma nuvem de caracteres: densa no centro, rala nas bordas, com cintilação
  const NUVEM = " .:-=+*#%";
  const nuvem = (cols, rows, fase) => {
    let s = "";
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const dx = (x - cols / 2) / (cols / 2), dy = (y - rows / 2) / (rows / 2);
        const d = Math.hypot(dx, dy);
        if (d >= 1) { s += " "; continue; }
        const ruido = .72 + .28 * Math.sin(x * .9 + y * 1.3 + fase) * Math.cos(y * .7 - x * .4 + fase * .7);
        const v = (1 - d) ** 1.7 * ruido;
        s += v < .05 ? " " : NUVEM[Math.min(NUVEM.length - 1, Math.floor(v * NUVEM.length * 1.25))];
      }
      s += "\n";
    }
    return s;
  };
  const tam = innerWidth < 700 ? [[44, 26], [36, 22], [30, 18]] : [[84, 48], [68, 40], [56, 32]];
  const desenhar = (fase) => manchas.forEach((m, i) => { m.textContent = nuvem(tam[i][0], tam[i][1], fase + i * 2); });
  desenhar(0);
  manchas.forEach((m) => { m.style.marginLeft = -m.offsetWidth / 2 + "px"; m.style.marginTop = -m.offsetHeight / 2 + "px"; });
  let faseNuvem = 0;
  setInterval(() => { if (!document.hidden) desenhar((faseNuvem += .5)); }, 650);
  const alvo = { x: innerWidth * .7, y: innerHeight * .3 };
  const desvio = [[0, 0], [-.26, .22], [.22, -.18]], fator = [.07, .04, .024];
  const pos = manchas.map((_, i) => ({ x: alvo.x + desvio[i][0] * innerWidth, y: alvo.y + desvio[i][1] * innerHeight }));
  const mover = (x, y) => { alvo.x = x; alvo.y = y; acordar(); };
  addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") mover(e.clientX, e.clientY); }, { passive: true });
  if (!fino) addEventListener("scroll", () => mover(innerWidth * (.5 + .32 * Math.sin(scrollY / 650)), innerHeight * (.45 + .25 * Math.cos(scrollY / 900))), { passive: true });
  tarefas.push(() => {
    let mexeu = false;
    manchas.forEach((m, i) => {
      const p = pos[i], tx = alvo.x + desvio[i][0] * innerWidth, ty = alvo.y + desvio[i][1] * innerHeight;
      p.x += (tx - p.x) * fator[i]; p.y += (ty - p.y) * fator[i];
      if (Math.abs(tx - p.x) + Math.abs(ty - p.y) > .4) mexeu = true;
      m.style.transform = `translate3d(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px,0)`;
    });
    return mexeu;
  });
  acordar();
})();
