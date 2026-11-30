/* =====================================================================
 * topo.js — topo que encolhe ao rolar (base comum dos apps, 30/11/2026)
 * Mesmo esquema do Patrimônio, só no celular (até 760px):
 *  - cabeçalho (logo + nome) e cartão do número principal ficam presos no topo;
 *  - ao rolar, o nome do app, o rótulo, o texto de apoio e os quadrinhos somem,
 *    e o cartão vira uma barra fina com o valor e os botões;
 *  - os botões do cabeçalho vão para dentro do cartão (à direita, como no Patrimônio);
 *    o de ajustes some ao rolar e os outros diminuem.
 * No PC nada muda.
 * Uso (no fim do <body>):
 *  <script src="topo.js" data-cabecalho="header.top" data-cartao=".hero"
 *          data-total=".hero .v" data-rotulo=".hero .k" data-colapsa=".hero .k,.hero .s,.hero .row3"
 *          data-botoes="#btnTools" data-ferramentas="#btnTools"></script>
 * ===================================================================== */
(function () {
  "use strict";
  var ds = (document.currentScript || {}).dataset || {};
  function q(s) { return s ? document.querySelector(s) : null; }
  function qa(s) { return s ? [].slice.call(document.querySelectorAll(s)) : []; }
  var head = q(ds.cabecalho || "header.top"), hero = q(ds.cartao || ".hero");
  if (!head || !hero) return;
  var total = q(ds.total), rotulo = q(ds.rotulo), col = qa(ds.colapsa);
  var botoes = (ds.botoes || "").split(",").map(function (s) { return q(s.trim()); }).filter(Boolean);
  var tools = q(ds.ferramentas);
  var MQ = window.matchMedia("(max-width: 760px)");
  var root = document.documentElement;
  var DIST = 100; // px de rolagem até o topo ficar todo encolhido

  // ---- estrutura: um bloco preso no topo com o cabeçalho e o cartão ----
  var topo = document.createElement("div");
  topo.className = "tp-topo";
  head.parentNode.insertBefore(topo, head);
  topo.appendChild(head);
  topo.appendChild(hero);
  var acts = document.createElement("div");
  acts.className = "tp-acts";
  hero.appendChild(acts);
  var espaco = document.createElement("div");
  espaco.className = "tp-espaco";
  document.body.appendChild(espaco);
  head.classList.add("tp-head");
  hero.classList.add("tp-hero");
  if (total) total.classList.add("tp-total");
  if (rotulo) rotulo.classList.add("tp-rot");
  col.forEach(function (e) { e.classList.add("tp-col"); });
  if (tools) tools.classList.add("tp-tools");
  var origem = botoes.map(function (b) { b.classList.add("tp-btn"); return { b: b, pai: b.parentNode, prox: b.nextSibling }; });

  var css = document.createElement("style");
  css.textContent = [
    "html:not(.tp-mob) .tp-topo{display:contents;}",
    // sem isso o navegador "corrige" a rolagem quando o topo encolhe e ela volta sozinha para o início
    "html.tp-mob,html.tp-mob body{overflow-anchor:none;}",
    // body com overflow vira "caixa de rolagem" e o topo não prende: corta só na horizontal
    "html.tp-mob body{overflow-x:clip !important;overflow-y:visible !important;}",
    ".tp-espaco{display:none;}",
    "html.tp-mob .tp-espaco{display:block;height:calc(var(--tp-d,0) * 1px);}",
    "html.tp-mob .tp-topo{position:sticky;top:0;z-index:40;background:var(--bg);}",
    "html.tp-mob .tp-head{box-sizing:border-box;overflow:hidden;max-height:calc(var(--tp-hh,80) * 1px * (1 - var(--tp)) + (env(safe-area-inset-top,0px) + 8px) * var(--tp));",
    "padding-top:calc(env(safe-area-inset-top,0px) + 14px - 6px * var(--tp)) !important;padding-bottom:calc(12px * (1 - var(--tp))) !important;}",
    "html.tp-mob .tp-head > *{opacity:calc(1 - var(--tp) * 1.8);}",
    "html.tp-mob .tp-hero{position:relative;padding-top:calc(var(--tp-pt,18) * 1px - (var(--tp-pt,18) - 11) * 1px * var(--tp)) !important;padding-bottom:calc(var(--tp-pb,18) * 1px - (var(--tp-pb,18) - 11) * 1px * var(--tp)) !important;}",
    "html.tp-mob .tp-col{overflow:hidden;max-height:calc(var(--tp-h,60) * 1px * (1 - var(--tp)));margin-top:calc(var(--tp-mt,0) * 1px * (1 - var(--tp))) !important;margin-bottom:calc(var(--tp-mb,0) * 1px * (1 - var(--tp))) !important;opacity:calc(1 - var(--tp) * 2);}",
    "html.tp-mob .tp-total,html.tp-mob .tp-rot{margin-right:calc(var(--tp-aw,0) * 1px);}",
    "html.tp-mob .tp-total{font-size:calc(var(--tp-fs,34) * 1px - (var(--tp-fs,34) - 22) * 1px * var(--tp)) !important;white-space:nowrap;}",
    "html.tp-mob .tp-acts{position:absolute;right:calc(14px - 4px * var(--tp));top:calc(var(--tp-a0,18) * 1px * (1 - var(--tp)) + var(--tp-a1,6) * 1px * var(--tp));display:flex;gap:8px;align-items:center;}",
    "html:not(.tp-mob) .tp-acts{display:none;}",
    "html.tp-mob .tp-acts .tp-btn{flex:none;margin:0;background:rgba(255,255,255,.16) !important;border-color:transparent !important;color:var(--on-accent,#fff) !important;transform:scale(calc(1 - .22 * var(--tp)));}",
    "html.tp-mob .tp-acts .tp-tools{width:calc(var(--tp-bw,44) * 1px * (1 - var(--tp))) !important;min-width:0;padding:0;margin-left:calc(-8px * var(--tp));opacity:calc(1 - var(--tp) * 2.5);overflow:hidden;transform:none;}",
    // durante a medição nada fica cortado
    "html.tp-medindo .tp-col,html.tp-medindo .tp-head{max-height:none !important;}"
  ].join("\n");
  document.head.appendChild(css);

  function set(k, v) { root.style.setProperty(k, String(Math.round(v * 10) / 10)); }

  function medir() {
    if (!root.classList.contains("tp-mob")) return;
    var p = root.style.getPropertyValue("--tp") || "0";
    root.classList.add("tp-medindo");
    root.style.setProperty("--tp", "0");
    set("--tp-hh", head.getBoundingClientRect().height);
    col.forEach(function (e) {
      var cs = getComputedStyle(e);
      e.style.setProperty("--tp-h", e.scrollHeight);
      e.style.removeProperty("--tp-mt"); e.style.removeProperty("--tp-mb");
    });
    // margens originais (sem as regras do topo)
    root.classList.remove("tp-mob");
    col.forEach(function (e) {
      var cs = getComputedStyle(e);
      e.style.setProperty("--tp-mt", parseFloat(cs.marginTop) || 0);
      e.style.setProperty("--tp-mb", parseFloat(cs.marginBottom) || 0);
    });
    var hs = getComputedStyle(hero);
    set("--tp-pt", parseFloat(hs.paddingTop) || 18);
    set("--tp-pb", parseFloat(hs.paddingBottom) || 18);
    if (total) set("--tp-fs", parseFloat(getComputedStyle(total).fontSize) || 34);
    root.classList.add("tp-mob");
    var bh = botoes.length ? botoes[0].getBoundingClientRect().height : 0;
    var bw = tools ? tools.getBoundingClientRect().width : 44;
    set("--tp-bw", bw || 44);
    set("--tp-aw", acts.getBoundingClientRect().width + 10);
    var hr = hero.getBoundingClientRect();
    var bloco = total ? total.getBoundingClientRect() : hr;
    var topoBloco = rotulo ? rotulo.getBoundingClientRect().top : bloco.top;
    set("--tp-a0", Math.max(0, (topoBloco + bloco.bottom) / 2 - hr.top - bh / 2));
    var h0 = topo.getBoundingClientRect().height;
    root.style.setProperty("--tp", "1");
    root.classList.remove("tp-medindo");
    var hr1 = hero.getBoundingClientRect();
    set("--tp-a1", Math.max(0, (hr1.height - bh) / 2));
    set("--tp-d", Math.max(0, h0 - topo.getBoundingClientRect().height));
    root.style.setProperty("--tp", p);
  }

  function progresso() {
    var y = window.scrollY || document.documentElement.scrollTop || 0;
    var p = root.classList.contains("tp-mob") ? Math.min(1, Math.max(0, y / DIST)) : 0;
    root.style.setProperty("--tp", p.toFixed(3));
  }

  function modo() {
    if (MQ.matches) {
      root.classList.add("tp-mob");
      botoes.forEach(function (b) { acts.appendChild(b); });
      medir();
    } else {
      root.classList.remove("tp-mob");
      origem.forEach(function (o) { if (o.prox && o.prox.parentNode === o.pai) o.pai.insertBefore(o.b, o.prox); else o.pai.appendChild(o.b); });
      root.style.setProperty("--tp", "0");
    }
    progresso();
  }

  var raf = 0;
  window.addEventListener("scroll", function () {
    if (raf) return;
    raf = requestAnimationFrame(function () { raf = 0; progresso(); });
  }, { passive: true });
  var tm = 0;
  function remedir() { clearTimeout(tm); tm = setTimeout(medir, 150); }
  window.addEventListener("resize", remedir);
  if (MQ.addEventListener) MQ.addEventListener("change", modo); else MQ.addListener(modo);
  if (window.MutationObserver) new MutationObserver(remedir).observe(hero, { childList: true, subtree: true, characterData: true });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(remedir);
  root.style.setProperty("--tp", "0");
  modo();
  window.addEventListener("load", remedir);
})();
