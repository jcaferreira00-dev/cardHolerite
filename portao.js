/* =====================================================================
 * portao.js — tela de entrada obrigatória (base comum dos apps, 30/11/2026)
 * O app só aparece com a conta conectada, como no Meus Pregões:
 *  - já entrou antes neste aparelho: abre direto (o Firebase guarda a sessão);
 *  - senão, cobre a tela inteira com o formulário de e-mail e senha;
 *  - ao tocar em Sair, a tela de entrada volta na hora;
 *  - sem internet / Firebase fora do ar: abre com os dados do aparelho.
 * Usa a window.CloudSync de cada app (onAuthStateChanged, login).
 * Como usar: <script src="portao.js" data-titulo="Nome do App" data-icone="icon-192.png"></script>
 * logo no começo do <body>.
 * ===================================================================== */
(function () {
  "use strict";
  if (window.Portao) return;
  var tag = document.currentScript || document.querySelector("script[src*='portao.js']");
  var TITULO = (tag && tag.dataset.titulo) || document.title;
  var ICONE = (tag && tag.dataset.icone) || "";
  var CHAVE = "portao_uid:" + location.pathname.replace(/index\.html$/, "");
  var jaEntrou = false;
  try { jaEntrou = !!localStorage.getItem(CHAVE); } catch (e) {}

  var css = document.createElement("style");
  css.textContent = [
    "#portao{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;padding:20px;",
    "background:linear-gradient(160deg,color-mix(in srgb,var(--accent,#1F7A48) 92%,#fff),color-mix(in srgb,var(--accent,#1F7A48) 70%,#000));",
    "font-family:-apple-system,'SF Pro Text',Inter,'Segoe UI',Roboto,sans-serif;-webkit-font-smoothing:antialiased;}",
    "#portao[hidden]{display:none;}",
    "html.portao-on body{overflow:hidden;}",
    "#portao form{width:min(380px,100%);background:#fff;color:#15191C;border-radius:22px;padding:26px 22px 22px;box-shadow:0 24px 70px rgba(0,0,0,.35);display:grid;gap:12px;margin:0;}",
    "@media (prefers-color-scheme:dark){:root:not([data-theme=light]) #portao form{background:#161A1D;color:#EEF1F3;}}",
    ":root[data-theme=dark] #portao form{background:#161A1D;color:#EEF1F3;}",
    "#portao .pt-hd{display:flex;align-items:center;gap:12px;margin-bottom:6px;}",
    "#portao .pt-hd img{width:48px;height:48px;border-radius:13px;flex:none;}",
    "#portao h2{margin:0;font-size:20px;font-weight:700;letter-spacing:-.01em;}",
    "#portao .pt-sub{font-size:13px;opacity:.65;margin-top:2px;}",
    "#portao label{display:grid;gap:6px;font-size:13px;font-weight:600;opacity:.9;}",
    "#portao input{width:100%;height:50px;box-sizing:border-box;border-radius:14px;border:1px solid rgba(127,127,127,.28);background:rgba(127,127,127,.1);color:inherit;padding:0 14px;font:inherit;font-size:16px;font-weight:400;outline:0;-webkit-appearance:none;appearance:none;}",
    "#portao input:focus{border-color:var(--accent,#1F7A48);box-shadow:0 0 0 3px color-mix(in srgb,var(--accent,#1F7A48) 22%,transparent);}",
    "#portao .pt-msg{font-size:13px;min-height:18px;color:#C93A3A;font-weight:600;}",
    "#portao .pt-msg.info{color:inherit;opacity:.65;font-weight:500;}",
    "#portao button{height:50px;border:0;border-radius:14px;background:var(--accent,#1F7A48);color:#fff;font:inherit;font-size:16px;font-weight:700;cursor:pointer;}",
    "#portao button:disabled{opacity:.6;}"
  ].join("");
  document.head.appendChild(css);

  var el = document.createElement("div");
  el.id = "portao";
  el.hidden = true;
  el.innerHTML =
    '<form autocomplete="on" novalidate><div class="pt-hd">' + (ICONE ? '<img src="' + ICONE + '" alt="">' : "") +
    '<div><h2></h2><div class="pt-sub">Entre com a sua conta para abrir o app.</div></div></div>' +
    '<label>E-mail<input name="email" type="email" inputmode="email" autocomplete="username" autocapitalize="none" required></label>' +
    '<label>Senha<input name="senha" type="password" autocomplete="current-password" required></label>' +
    '<div class="pt-msg info" aria-live="polite"></div>' +
    '<button type="submit">Entrar</button></form>';
  el.querySelector("h2").textContent = TITULO;
  var form = el.querySelector("form"), msgEl = el.querySelector(".pt-msg"), bt = el.querySelector("button");

  function msg(t, info) { msgEl.textContent = t || ""; msgEl.classList.toggle("info", !!info); }
  function mostrar(t) {
    el.hidden = false;
    document.documentElement.classList.add("portao-on");
    msg(t || "", true);
    var e = form.email;
    if (!e.value && !("ontouchstart" in window)) setTimeout(function () { e.focus(); }, 60);
  }
  function esconder() { el.hidden = true; document.documentElement.classList.remove("portao-on"); }

  function erro(e) {
    var c = e && e.code;
    if (c === "auth/invalid-credential" || c === "auth/wrong-password" || c === "auth/user-not-found") return "E-mail ou senha incorretos.";
    if (c === "auth/invalid-email") return "E-mail inválido.";
    if (c === "auth/too-many-requests") return "Muitas tentativas. Espere um pouco e tente de novo.";
    if (c === "auth/network-request-failed") return "Sem internet. Tente de novo.";
    return "Não consegui entrar. Tente de novo.";
  }

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var email = form.email.value.trim(), senha = form.senha.value;
    if (!email || !senha) { msg("Preencha e-mail e senha."); return; }
    if (!window.CloudSync) { msg("Ainda conectando… tente de novo em instantes."); return; }
    bt.disabled = true; msg("Entrando…", true);
    Promise.resolve(window.CloudSync.login(email, senha))
      .then(function () { form.senha.value = ""; msg("", true); })
      .catch(function (e) { msg(erro(e)); })
      .then(function () { bt.disabled = false; });
  });

  function montar() {
    document.body.appendChild(el);
    if (!jaEntrou) mostrar(navigator.onLine ? "Conectando…" : "");
  }
  if (document.body) montar(); else document.addEventListener("DOMContentLoaded", montar);

  // liga no login da CloudSync assim que ela existir
  var ligado = false, inicio = Date.now();
  function ligar() {
    if (ligado) return;
    var cs = window.CloudSync;
    if (!cs || typeof cs.onAuthStateChanged !== "function") {
      // Firebase não carregou (sem internet / fora do ar): abre com os dados do aparelho
      if (Date.now() - inicio > 10000) {
        if (jaEntrou || !navigator.onLine) esconder(); else msg("Não consegui conectar. Confira a internet.", false);
        return setTimeout(ligar, 1000);
      }
      return setTimeout(ligar, 150);
    }
    ligado = true;
    cs.onAuthStateChanged(function (u) {
      if (u) {
        try { localStorage.setItem(CHAVE, u.uid); } catch (e) {}
        jaEntrou = true;
        esconder();
      } else {
        try { localStorage.removeItem(CHAVE); } catch (e) {}
        jaEntrou = false;
        mostrar("");
      }
    });
  }
  window.addEventListener("cloudsync-pronto", ligar);
  ligar();

  window.Portao = { mostrar: mostrar, esconder: esconder };
})();
