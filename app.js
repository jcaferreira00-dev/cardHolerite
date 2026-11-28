/* =========================================================
   PARÂMETROS FIXOS (tabelas oficiais) — não editáveis na UI
   Baseado na planilha holerite.xlsm (aba Holerite / Dados)
   ========================================================= */
const IRRF_TABLE = [
  { min: 0,        max: 2480.80,  pct: 0,    ded: 0 },
  { min: 2480.81,  max: 2826.65,  pct: 7.5,  ded: 182.16 },
  { min: 2826.66,  max: 3751.05,  pct: 15,   ded: 394.16 },
  { min: 3751.06,  max: 4664.68,  pct: 22.5, ded: 675.49 },
  { min: 4664.69,  max: Infinity, pct: 27.5, ded: 908.73 },
];

const DEDUCAO_DEPENDENTE = 189.59;   // Dados!D9
const UNIDADE_REF_KLABIN = 4736;     // Dados!E13 - base para "PACK Básico VGBL" (não é PGBL, confirmado no holerite real)
const PISO_SALARIAL      = 2020;     // Holerite!F24 - base para mensalidade sindical
const CESTA_ALIMENTOS    = 550;      // Holerite!F25 - base para vale alimentação

// Campos que são "lembrados" de um mês para o outro (persistidos no localStorage)
const FIXED_FIELD_IDS = [
  'salarioBase', 'diasTrabalhados', 'dependentes', 'domingosFeriados',
  'odonto', 'refeicao', 'fretado', 'valeAlimentacaoPct', 'sindicatoPct',
  'decimoTerceiroParcela1', 'decimoTerceiroParcela2'
];
// Toggles que também são lembrados (mesmo esquema, mas usam .checked em vez de .value)
const FIXED_TOGGLE_IDS = ['ativarAdiantamento', 'ativarPrevPrivada', 'ativarSindicato'];
const STORAGE_KEY = 'holerite_campos_fixos_v1';

// Campos "de sessão": variam a cada cálculo e disparam a confirmação de saída
const SESSION_FIELD_IDS = [
  'he50', 'he70Diurna', 'he70Noturna', 'he100Diurna', 'he100Noturna',
  'he100Feriado', 'horasAdNoturno', 'farmacia', 'despesasMedicas'
];

/* =========================================================
   FUNÇÕES AUXILIARES
   ========================================================= */
function num(id){
  return parseFloat(document.getElementById(id).value) || 0;
}

function fmt(v){
  return v.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function calcINSS(baseProventos){
  if (baseProventos <= 1621)     return baseProventos * 0.075;
  if (baseProventos <= 2902.84)  return baseProventos * 0.09  - 24.32;
  if (baseProventos <= 4354.27)  return baseProventos * 0.12  - 111.40;
  if (baseProventos <= 8475.55)  return baseProventos * 0.14  - 198.49;
  return 988.07; // teto INSS — confirmado no holerite real de Junho/2026 (Contr. INSS Remuneração)
}

/* =========================================================
   PERSISTÊNCIA DOS CAMPOS FIXOS
   ========================================================= */
function coletarDadosFixos(){
  const dados = {};
  FIXED_FIELD_IDS.forEach(id => {
    dados[id] = document.getElementById(id).value;
  });
  FIXED_TOGGLE_IDS.forEach(id => {
    dados[id] = document.getElementById(id).checked;
  });
  return dados;
}

function aplicarDadosFixos(dados){
  if (!dados) return;
  FIXED_FIELD_IDS.forEach(id => {
    if (dados[id] !== undefined && dados[id] !== '') {
      document.getElementById(id).value = dados[id];
    }
  });
  FIXED_TOGGLE_IDS.forEach(id => {
    if (dados[id] !== undefined) {
      document.getElementById(id).checked = dados[id];
    }
  });
  document.getElementById('sindicatoPctWrap').style.display =
    document.getElementById('ativarSindicato').checked ? 'block' : 'none';
}

function salvarCamposFixos(){
  const dados = coletarDadosFixos();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(dados));
  if (CURRENT_UID && window.CloudSync){
    window.CloudSync.salvarNaNuvem(CURRENT_UID, dados).catch(e => {
      console.warn('Falha ao sincronizar:', e);
      setSyncIcon('erro');
    });
  }
}

function carregarCamposFixos(){
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return;
  try {
    aplicarDadosFixos(JSON.parse(raw));
  } catch (e) {
    console.warn('Não foi possível carregar os campos fixos salvos.', e);
  }
}

/* =========================================================
   CÁLCULO PRINCIPAL
   ========================================================= */
let ultimoCalculo = null; // guarda os totais do último cálculo, pra permitir editar a Base IR sem reabrir o modal

function calcular(){
  // ---- INPUTS DO USUÁRIO ----
  const salarioBase        = num('salarioBase');
  const diasTrabalhados     = num('diasTrabalhados') || 30;
  const dependentes         = num('dependentes');
  const domingosFeriados    = num('domingosFeriados');

  const he50         = num('he50');
  const he70Diurna    = num('he70Diurna');
  const he70Noturna   = num('he70Noturna');
  const he100Diurna   = num('he100Diurna');
  const he100Noturna  = num('he100Noturna');
  const he100Feriado  = num('he100Feriado');
  const horasAdNoturno = num('horasAdNoturno');

  const odonto = num('odonto');
  const farmacia = num('farmacia');
  const despesasMedicas = num('despesasMedicas');
  const refeicao = num('refeicao');
  const fretado = num('fretado');
  const valeAlimentacaoPct = num('valeAlimentacaoPct');

  const ativarAdiantamento = document.getElementById('ativarAdiantamento').checked;
  const ativarPrevPrivada  = document.getElementById('ativarPrevPrivada').checked;
  const ativarSindicato    = document.getElementById('ativarSindicato').checked;
  const sindicatoPct       = num('sindicatoPct');

  // ---- CÁLCULO DE PROVENTOS ----
  const salario   = salarioBase / 30 * diasTrabalhados;
  const he50v     = (salarioBase / 180) * 1.5 * he50;
  const he70D     = (salarioBase / 180) * 1.7 * he70Diurna;
  const he70N     = (salarioBase / 180) * 1.7 * he70Noturna;
  const he100D    = (salarioBase / 180) * 2   * he100Diurna;
  const he100N    = (salarioBase / 180) * 2   * he100Noturna;
  const he100Fer  = (salarioBase / 180) * 2   * he100Feriado;

  const diasNaoDSR = 30 - domingosFeriados;
  const reflexoHeDSR = diasNaoDSR > 0
    ? (he50v + he70D + he70N + he100D + he100N + he100Fer) / diasNaoDSR * domingosFeriados
    : 0;

  const adicionalNoturno40 = (salario / 180) * 0.4 * horasAdNoturno;
  const reflexoAdNoturnoDSR = diasNaoDSR > 0
    ? adicionalNoturno40 / diasNaoDSR * domingosFeriados
    : 0;
  const adicionalNoturno40He = (he70N + he100N) * 0.4;

  const totalProventos = salario + he50v + he70D + he70N + he100D + he100N + he100Fer
    + reflexoHeDSR + adicionalNoturno40 + reflexoAdNoturnoDSR + adicionalNoturno40He;

  // ---- CÁLCULO DE DESCONTOS (exceto IRRF, que depende da Base IR editável) ----
  const inss = calcINSS(totalProventos);

  // "PACK Básico VGBL" - é VGBL, não PGBL, então NÃO reduz a base do IR
  // (confirmado no holerite real: base IR = proventos - INSS - dependentes, sem subtrair o VGBL)
  const prevPrivada = ativarPrevPrivada
    ? Math.max(0, (salarioBase - UNIDADE_REF_KLABIN) * 0.9 / 10)
    : 0;

  const mensalidadeSindical = ativarSindicato ? PISO_SALARIAL * (sindicatoPct / 100) : 0;
  const adiantamento = ativarAdiantamento ? 0.4 * salarioBase : 0;
  const valeAlimentacao = CESTA_ALIMENTOS * (valeAlimentacaoPct / 100);

  const outrosDescontosSemIRRF = inss + prevPrivada + mensalidadeSindical + adiantamento
    + odonto + farmacia + despesasMedicas + refeicao + fretado + valeAlimentacao;

  const baseIRAuto = Math.max(0, totalProventos - (dependentes * DEDUCAO_DEPENDENTE) - inss);
  const fgts = totalProventos * 0.08;

  ultimoCalculo = { totalProventos, outrosDescontosSemIRRF, fgts, baseIRAuto, adiantamento, salarioBase };

  // Preenche a Base IR com o valor recém-calculado (o usuário pode ajustar depois, se necessário)
  document.getElementById('baseIRValor').value = baseIRAuto.toFixed(2);

  aplicarBaseIR(baseIRAuto);
  atualizarDecimoTerceiro();
}

// Recalcula IRRF/Descontos/Líquido a partir de uma Base IR (automática ou editada manualmente),
// sem precisar refazer todo o cálculo de proventos.
function aplicarBaseIR(baseIR){
  if (!ultimoCalculo) return;
  const faixa = IRRF_TABLE.find(f => baseIR >= f.min && baseIR <= f.max)
    || IRRF_TABLE[IRRF_TABLE.length - 1];
  const irrf = Math.max(0, baseIR * (faixa.pct / 100) - faixa.ded);

  const totalDescontos = ultimoCalculo.outrosDescontosSemIRRF + irrf;
  const liquido = ultimoCalculo.totalProventos - totalDescontos;
  ultimoCalculo.liquido = liquido;

  // ---- RENDER NO CARD ----
  document.getElementById('liquidoValor').textContent = fmt(liquido);
  document.getElementById('proventosValor').textContent = 'R$ ' + fmt(ultimoCalculo.totalProventos);
  document.getElementById('descontosValor').textContent = 'R$ ' + fmt(totalDescontos);
  document.getElementById('fgtsValor').textContent = 'R$ ' + fmt(ultimoCalculo.fgts);
}

/* =========================================================
   RESUMO PARA O APP GESTÃO FINANCEIRA
   Grava o adiantamento (dia 15) e o líquido (dia 30) do último cálculo.
   O Gestão Financeira só LÊ isso; nada é gravado lá daqui.
   ========================================================= */
const RESUMO_KEY = 'holerite_resumo_v1';
let timerResumo = null;

function publicarResumo(){
  if (!ultimoCalculo || !(ultimoCalculo.salarioBase > 0)) return;
  const hoje = new Date();
  const resumo = {
    mes: hoje.getFullYear() + '-' + String(hoje.getMonth() + 1).padStart(2, '0'),
    adiantamento: Math.round(ultimoCalculo.adiantamento * 100) / 100,
    liquido: Math.round(ultimoCalculo.liquido * 100) / 100,
    atualizadoEm: Date.now()
  };
  localStorage.setItem(RESUMO_KEY, JSON.stringify(resumo));
  if (CURRENT_UID && window.CloudSync){
    window.CloudSync.salvarNaNuvem(CURRENT_UID, { resumo }).catch(e => {
      console.warn('Falha ao enviar o resumo:', e);
      setSyncIcon('erro');
    });
  }
}

/* =========================================================
   MODAL: abrir / fechar / confirmação de saída
   ========================================================= */
const overlay = document.getElementById('overlay');
const confirmOverlay = document.getElementById('confirmOverlay');

// Fica "sujo" a partir da primeira tecla digitada em QUALQUER campo do formulário
// (fixo ou de sessão) desde que o modal foi aberto — cobre o caso de clicar fora
// no meio da digitação, antes de apertar Calcular.
let formTouched = false;
document.querySelectorAll('.sheet-body input').forEach(inp => {
  inp.addEventListener('input', () => { formTouched = true; });
});

function possuiDadosNaoCalculados(){
  return formTouched;
}

function abrirModal(){
  formTouched = false;
  overlay.classList.add('open');
}

function fecharModalDireto(){
  overlay.classList.remove('open');
  confirmOverlay.classList.remove('open');
}

function tentarFecharModal(){
  if (possuiDadosNaoCalculados()) {
    confirmOverlay.classList.add('open');
  } else {
    fecharModalDireto();
  }
}

document.getElementById('openModal').addEventListener('click', abrirModal);
document.getElementById('closeModal').addEventListener('click', tentarFecharModal);

overlay.addEventListener('click', (e) => {
  if (e.target === overlay) {
    tentarFecharModal();
  }
});

document.getElementById('confirmStay').addEventListener('click', () => {
  confirmOverlay.classList.remove('open');
});

document.getElementById('confirmLeave').addEventListener('click', () => {
  fecharModalDireto();
});

// ---- Calcular: salva os campos fixos e fecha sem pedir confirmação ----
document.getElementById('calcConfirm').addEventListener('click', () => {
  calcular();
  salvarCamposFixos();
  publicarResumo();
  formTouched = false;
  overlay.classList.remove('open');
});

// ---- Limpar formulário (mantém os campos fixos salvos intactos no storage) ----
document.getElementById('clearForm').addEventListener('click', () => {
  document.querySelectorAll('.sheet-body input[type="number"]').forEach(i => i.value = '');
  document.querySelectorAll('.sheet-body input[type="checkbox"]').forEach(i => i.checked = false);
  document.getElementById('sindicatoPctWrap').style.display = 'none';
  formTouched = false;
  calcular();
});

// ---- Toggle mensalidade sindical ----
document.getElementById('ativarSindicato').addEventListener('change', function(){
  document.getElementById('sindicatoPctWrap').style.display = this.checked ? 'block' : 'none';
});

// ---- Base IR editável (no card principal, fora do modal) ----
document.getElementById('baseIRValor').addEventListener('input', function(){
  const v = parseFloat(this.value);
  aplicarBaseIR(isNaN(v) ? 0 : v);
  clearTimeout(timerResumo);
  timerResumo = setTimeout(publicarResumo, 1500);
});
document.getElementById('resetBaseIR').addEventListener('click', () => {
  if (!ultimoCalculo) return;
  document.getElementById('baseIRValor').value = ultimoCalculo.baseIRAuto.toFixed(2);
  aplicarBaseIR(ultimoCalculo.baseIRAuto);
  publicarResumo();
});

// ---- 13º salário (duas parcelas, não entra no líquido do mês) ----
function atualizarDecimoTerceiro(){
  const total = num('decimoTerceiroParcela1') + num('decimoTerceiroParcela2');
  document.getElementById('decimoTerceiroTotal').textContent = 'R$ ' + fmt(total);
}
document.getElementById('decimoTerceiroParcela1').addEventListener('input', atualizarDecimoTerceiro);
document.getElementById('decimoTerceiroParcela2').addEventListener('input', atualizarDecimoTerceiro);

// ---- Salva automaticamente os campos fixos sempre que forem editados ----
FIXED_FIELD_IDS.forEach(id => {
  document.getElementById(id).addEventListener('change', salvarCamposFixos);
});
FIXED_TOGGLE_IDS.forEach(id => {
  document.getElementById(id).addEventListener('change', salvarCamposFixos);
});

// ---- Tema claro/escuro ----
const themeBtn = document.getElementById('themeToggle');
const themeIcon = document.getElementById('themeIcon');

themeBtn.addEventListener('click', () => {
  const root = document.body;
  const isDark = root.getAttribute('data-theme') === 'dark';
  root.setAttribute('data-theme', isDark ? 'light' : 'dark');
  themeIcon.textContent = isDark ? 'dark_mode' : 'light_mode';
});

// ---- Inicializar ----
carregarCamposFixos();
// Sincroniza a visibilidade do campo de % do sindicato com o estado salvo
document.getElementById('sindicatoPctWrap').style.display =
  document.getElementById('ativarSindicato').checked ? 'block' : 'none';
calcular();

/* =========================================================
   SINCRONIZAÇÃO NA NUVEM (Firebase)
   ========================================================= */
let CURRENT_UID = null;
let CURRENT_USER_EMAIL = null;
let AUTH_MODE = 'login';

const toolsOverlay = document.getElementById('toolsOverlay');
const authOverlay = document.getElementById('authOverlay');
const btnTools = document.getElementById('btnTools');
const syncStatusText = document.getElementById('syncStatusText');
const btnAuthAction = document.getElementById('btnAuthAction');

function setSyncIcon(mode){
  if (mode === 'synced'){
    btnTools.classList.add('synced');
  } else {
    btnTools.classList.remove('synced');
  }
}

function abrirTools(){ toolsOverlay.classList.add('open'); atualizarTextoSync(); }
function fecharTools(){ toolsOverlay.classList.remove('open'); }
btnTools.addEventListener('click', abrirTools);
document.getElementById('closeTools').addEventListener('click', fecharTools);
toolsOverlay.addEventListener('click', (e) => { if (e.target === toolsOverlay) fecharTools(); });

function atualizarTextoSync(){
  if (CURRENT_UID){
    syncStatusText.innerHTML = `Conectado como <b>${CURRENT_USER_EMAIL}</b>. Sincroniza automaticamente entre aparelhos.`;
    btnAuthAction.textContent = 'Sair da conta';
  } else {
    syncStatusText.textContent = 'Seus dados estão salvos só neste aparelho.';
    btnAuthAction.textContent = 'Entrar / criar conta';
  }
}

btnAuthAction.addEventListener('click', () => {
  if (CURRENT_UID){
    if (window.CloudSync) window.CloudSync.logout();
  } else {
    fecharTools();
    abrirAuth();
  }
});

function abrirAuth(){
  AUTH_MODE = 'login';
  atualizarModoAuth();
  document.getElementById('authEmail').value = '';
  document.getElementById('authSenha').value = '';
  document.getElementById('authError').style.display = 'none';
  authOverlay.classList.add('open');
}
function authTemDadosDigitados(){
  return document.getElementById('authEmail').value.trim() !== '' ||
         document.getElementById('authSenha').value.trim() !== '';
}
function fecharAuth(){ authOverlay.classList.remove('open'); }
function tentarFecharAuth(){
  if (authTemDadosDigitados() && !confirm('Você digitou e-mail/senha mas ainda não entrou. Fechar mesmo assim?')) return;
  fecharAuth();
}
document.getElementById('closeAuth').addEventListener('click', tentarFecharAuth);
authOverlay.addEventListener('click', (e) => { if (e.target === authOverlay) tentarFecharAuth(); });
document.getElementById('authSkip').addEventListener('click', fecharAuth);

function atualizarModoAuth(){
  const loginBtn = document.getElementById('authModeLogin');
  const signupBtn = document.getElementById('authModeSignup');
  const isLogin = AUTH_MODE === 'login';
  loginBtn.style.background = isLogin ? 'var(--verde)' : 'var(--bg)';
  loginBtn.style.color = isLogin ? '#fff' : 'var(--text)';
  loginBtn.style.borderColor = isLogin ? 'var(--verde)' : 'var(--border)';
  signupBtn.style.background = !isLogin ? 'var(--verde)' : 'var(--bg)';
  signupBtn.style.color = !isLogin ? '#fff' : 'var(--text)';
  signupBtn.style.borderColor = !isLogin ? 'var(--verde)' : 'var(--border)';
  document.getElementById('authTitle').textContent = isLogin ? 'Entrar' : 'Criar conta';
  document.getElementById('authSubmit').textContent = isLogin ? 'Entrar' : 'Criar conta';
}
document.getElementById('authModeLogin').addEventListener('click', () => { AUTH_MODE = 'login'; atualizarModoAuth(); });
document.getElementById('authModeSignup').addEventListener('click', () => { AUTH_MODE = 'signup'; atualizarModoAuth(); });

function traduzErroAuth(e){
  const map = {
    'auth/invalid-email': 'E-mail inválido.',
    'auth/user-not-found': 'Usuário não encontrado.',
    'auth/wrong-password': 'Senha incorreta.',
    'auth/invalid-credential': 'E-mail ou senha incorretos.',
    'auth/email-already-in-use': 'Esse e-mail já tem cadastro. Tente entrar.',
    'auth/weak-password': 'Senha muito curta (mínimo 6 caracteres).',
  };
  return map[e && e.code] || 'Não foi possível autenticar. Tente novamente.';
}

document.getElementById('authSubmit').addEventListener('click', async () => {
  const email = document.getElementById('authEmail').value.trim();
  const senha = document.getElementById('authSenha').value;
  const errEl = document.getElementById('authError');
  errEl.style.display = 'none';
  if (!email || !senha){ errEl.textContent = 'Preencha e-mail e senha.'; errEl.style.display = 'block'; return; }
  if (!window.CloudSync){ errEl.textContent = 'Sincronização ainda carregando, tente de novo em instantes.'; errEl.style.display = 'block'; return; }
  try{
    if (AUTH_MODE === 'login') await window.CloudSync.login(email, senha);
    else await window.CloudSync.cadastrar(email, senha);
    fecharAuth();
  }catch(e){
    errEl.textContent = traduzErroAuth(e);
    errEl.style.display = 'block';
  }
});

window.addEventListener('cloudsync-pronto', () => {
  window.CloudSync.onAuthStateChanged(async (user) => {
    if (window.CloudSync.pararDeOuvir) window.CloudSync.pararDeOuvir();

    if (user){
      CURRENT_UID = user.uid;
      CURRENT_USER_EMAIL = user.email;
      setSyncIcon('synced');
      atualizarTextoSync();

      // Falha de leitura NÃO é "nuvem vazia": nesse caso não envia nada
      // (senão os dados deste aparelho apagariam os da nuvem).
      let nuvem = null, leuNuvem = false;
      try {
        nuvem = await window.CloudSync.buscarDaNuvem(user.uid);
        leuNuvem = true;
      } catch (e) {
        console.warn('Não consegui ler a nuvem agora:', e);
        setSyncIcon('erro');
      }
      if (nuvem){
        aplicarDadosFixos(nuvem);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(nuvem));
      } else if (leuNuvem) {
        // primeira vez logando: sobe o que já existia neste aparelho
        window.CloudSync.salvarNaNuvem(user.uid, coletarDadosFixos()).catch(()=>{});
      }
      calcular();

      window.CloudSync.ouvirMudancas(user.uid, (dados) => {
        setSyncIcon('synced');
        aplicarDadosFixos(dados);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(dados));
        calcular();
      });
    } else {
      CURRENT_UID = null;
      CURRENT_USER_EMAIL = null;
      setSyncIcon('local');
      atualizarTextoSync();
    }
  });
});

/* =========================================================
   EXPORTAR / EXCLUIR DADOS
   ========================================================= */
document.getElementById('btnExportar').addEventListener('click', () => {
  const dados = coletarDadosFixos();
  const blob = new Blob([JSON.stringify(dados, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const hoje = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `holerite-backup-${hoje}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
});

document.getElementById('btnImportar').addEventListener('click', () => {
  document.getElementById('importFile').click();
});

document.getElementById('importFile').addEventListener('change', (evt) => {
  const file = evt.target.files[0];
  if (!file) return;
  if (!confirm('Importar vai substituir os dados fixos salvos atualmente (salário, dependentes, benefícios etc.). Continuar?')) {
    evt.target.value = '';
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const dados = JSON.parse(reader.result);
      const camposValidos = [...FIXED_FIELD_IDS, ...FIXED_TOGGLE_IDS];
      const temCampoValido = Object.keys(dados).some(k => camposValidos.includes(k));
      if (!temCampoValido) throw new Error('Nenhum campo reconhecido no arquivo.');

      aplicarDadosFixos(dados);
      salvarCamposFixos();
      calcular();
      fecharTools();
      alert('Dados importados com sucesso.');
    } catch (e) {
      alert('Não foi possível ler esse arquivo. Confira se é um backup válido do Holerite.');
    }
    evt.target.value = '';
  };
  reader.readAsText(file);
});

document.getElementById('btnExcluir').addEventListener('click', () => {
  if (!confirm('Isso vai apagar todos os dados fixos salvos (salário, dependentes, benefícios etc.) deste aparelho' + (CURRENT_UID ? ' e da nuvem' : '') + '. Essa ação não pode ser desfeita. Continuar?')) return;

  localStorage.removeItem(STORAGE_KEY);
  FIXED_FIELD_IDS.forEach(id => { document.getElementById(id).value = ''; });
  FIXED_TOGGLE_IDS.forEach(id => { document.getElementById(id).checked = false; });
  document.getElementById('sindicatoPctWrap').style.display = 'none';

  localStorage.removeItem(RESUMO_KEY);
  if (CURRENT_UID && window.CloudSync){
    window.CloudSync.salvarNaNuvem(CURRENT_UID, Object.assign(coletarDadosFixos(), { resumo: null })).catch(() => {});
  }

  calcular();
  fecharTools();
});
