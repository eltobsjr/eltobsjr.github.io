/* aplica o tema salvo antes da primeira pintura */
try { var t = localStorage.getItem("tema"); if (t) document.documentElement.dataset.theme = t; } catch (e) {}
