// =====================================================
// CAIXA DE ENTRADA DOS PACOTES (30/11/2026)
// O Nexo lê um pacote.json (tipo "pacote-apps") e grava cada parte em
// pacotes_usuarios/{uid}.<app>. Cada app, ao abrir, lê a sua parte e aplica
// com a própria regra de juntar dados (não substitui o que você lançou).
// Usa o Firebase que o app já iniciou (mesma versão 12.15.0 do cloud-sync).
// =====================================================
import { getApp } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-firestore.js";

const COLECAO = "pacotes_usuarios";
const usuario = () => getAuth(getApp()).currentUser;
const ref = (uid) => doc(getFirestore(getApp()), COLECAO, uid);

async function lerTudo() {
  const u = usuario();
  if (!u) return null;
  const s = await getDoc(ref(u.uid));
  return s.exists() ? s.data() : {};
}

window.Caixa = {
  // parte pendente deste app ({ id, criadoEm, desc, dados }) ou null
  async ler(app) {
    const d = await lerTudo();
    const p = d && d[app];
    return p && p.dados && !p.aplicadoEm ? p : null;
  },
  // marca a parte deste app como aplicada (mantém o registro para o Nexo mostrar)
  async marcar(app) {
    const u = usuario();
    if (!u) return;
    await setDoc(ref(u.uid), { [app]: { aplicadoEm: Date.now() } }, { merge: true });
  },
  // Nexo: grava as partes do pacote (cada parte substitui a anterior daquele app)
  async gravar(partes, info) {
    const u = usuario();
    if (!u) throw new Error("Entre na sua conta para enviar o pacote.");
    const obj = {};
    Object.entries(partes).forEach(([app, dados]) => {
      obj[app] = { id: info.id || String(Date.now()), desc: info.desc || "", resumo: (info.resumo || {})[app] || "", criadoEm: Date.now(), dados, aplicadoEm: null };
    });
    await setDoc(ref(u.uid), obj, { mergeFields: Object.keys(obj) });
  },
  // Nexo: situação de cada app (sem os dados)
  async situacao() {
    const d = (await lerTudo()) || {};
    const out = {};
    Object.entries(d).forEach(([app, p]) => { if (p && typeof p === "object") out[app] = { id: p.id, desc: p.desc, resumo: p.resumo, criadoEm: p.criadoEm, aplicadoEm: p.aplicadoEm || null }; });
    return out;
  },
};
window.dispatchEvent(new Event("caixa-pronta"));
