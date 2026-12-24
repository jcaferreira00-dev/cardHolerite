/* =========================================================
   HOLERITE — estimativa do contracheque (tabelas de 2026)
   ========================================================= */

/* ---------- Tabelas fixas ---------- */
// IRRF mensal 2026 (mesma tabela desde mai/2025) — a redução da Lei 15.270/2025 é aplicada depois
const IRRF_TABLE = [
  { max: 2428.80,  pct: 0,    ded: 0 },
  { max: 2826.65,  pct: 7.5,  ded: 182.16 },
  { max: 3751.05,  pct: 15,   ded: 394.16 },
  { max: 4664.68,  pct: 22.5, ded: 675.49 },
  { max: Infinity, pct: 27.5, ded: 908.73 },
];
// IR exclusivo da PLR (anual, sem INSS/FGTS)
const PLR_TABLE = [
  { max: 8214.40,  pct: 0,    ded: 0 },
  { max: 9922.28,  pct: 7.5,  ded: 616.08 },
  { max: 13167.00, pct: 15,   ded: 1360.35 },
  { max: 16380.38, pct: 22.5, ded: 2347.85 },
  { max: Infinity, pct: 27.5, ded: 3166.58 },
];
const DESCONTO_SIMPLIFICADO = 607.20;  // 25% de 2.428,80 — usa o que for melhor entre ele e as deduções legais
const DEDUCAO_DEPENDENTE = 189.59;
const UNIDADE_REF_KLABIN = 4736;     // base para "PACK Básico PGBL" (é PGBL: reduz a base do IR, conferido no holerite de set/2026)
const PISO_SALARIAL      = 2020;     // base para mensalidade sindical
const CESTA_ALIMENTOS    = 550;      // base para vale alimentação

// Campos "lembrados" de um mês para o outro
const FIXED_FIELD_IDS = [
  'salarioBase', 'diasTrabalhados', 'dependentes', 'domingosFeriados',
  'odonto', 'refeicao', 'fretado', 'valeAlimentacaoPct', 'sindicatoPct', 'academia', 'mediaVariaveis',
  'valeAlimentacaoValor', 'reajustePct', 'reajusteDesde',
  'decimoTerceiroParcela1', 'decimoTerceiroParcela2'
];
const FIXED_TOGGLE_IDS = ['ativarAdiantamento', 'ativarPrevPrivada', 'ativarSindicato'];
const STORAGE_KEY = 'holerite_campos_fixos_v1';
const EVENTOS_KEY = 'holerite_eventos_v1';
const RESUMO_KEY = 'holerite_resumo_v1';
const MESES = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];

/* ---------- Auxiliares ---------- */
const $ = (id) => document.getElementById(id);
function pv(x){ if (x == null) return NaN; let t = String(x).trim(); if (!t) return NaN; if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.'); return parseFloat(t); }
function num(id){ return pv($(id).value) || 0; }
function fmt(v){ return (+v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
const brl = (v) => 'R$ ' + fmt(v);
const r2 = (v) => Math.round((v + Number.EPSILON) * 100) / 100;
const pad2 = (n) => String(n).padStart(2, '0');
function mesAtual(){ const d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1); }
function dataBR(iso){ if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${d}/${m}`; }
function somaDias(iso, n){ const [y, m, d] = iso.split('-').map(Number); const x = new Date(y, m - 1, d + n); return x.getFullYear() + '-' + pad2(x.getMonth() + 1) + '-' + pad2(x.getDate()); }
function escapeHtml(s){ const d = document.createElement('div'); d.textContent = s == null ? '' : String(s); return d.innerHTML; }

function mascaraDinheiro(el){
  el.addEventListener('input', () => {
    const dig = el.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
    el.value = dig ? fmt(parseInt(dig, 10) / 100) : '';
  });
}
function formatarCamposDinheiro(raiz){
  (raiz || document).querySelectorAll('input.money').forEach(el => { const v = pv(el.value); if (el.value && !isNaN(v)) el.value = fmt(v); });
}

/* ---------- INSS e IR ---------- */
function calcINSS(base){
  if (base <= 0) return 0;
  if (base <= 1621)     return base * 0.075;
  if (base <= 2902.84)  return base * 0.09  - 24.32;
  if (base <= 4354.27)  return base * 0.12  - 111.40;
  if (base <= 8475.55)  return base * 0.14  - 198.49;
  return 988.07; // teto — conferido no holerite real
}
function irTabela(base, tabela = IRRF_TABLE){
  if (!(base > 0)) return 0;
  const f = tabela.find(x => base <= x.max);
  return Math.max(0, base * f.pct / 100 - f.ded);
}
// Redução da Lei 15.270/2025: zera o IR até R$ 5.000 de rendimento tributável e diminui até R$ 7.350
function reducao2026(rendTributavel, irCalc){
  let red = 0;
  if (rendTributavel <= 5000) red = 312.89;
  else if (rendTributavel <= 7350) red = 978.62 - 0.133145 * rendTributavel;
  return Math.max(0, Math.min(irCalc, red));
}
function irComBase(base, rendTributavel){
  const t = irTabela(base);
  return Math.max(0, t - reducao2026(rendTributavel, t));
}
// base = rendimento − o maior entre (deduções legais) e o desconto simplificado
function baseIR(rendTributavel, deducoesLegais, permiteSimplificado = true){
  const ded = permiteSimplificado ? Math.max(deducoesLegais, DESCONTO_SIMPLIFICADO) : deducoesLegais;
  return { base: Math.max(0, rendTributavel - ded), simplificado: permiteSimplificado && DESCONTO_SIMPLIFICADO > deducoesLegais };
}

/* ---------- Eventos do mês (férias, 13º, PLR, outros) ---------- */
function eventosVazios(){ return { mes: mesAtual(), ferias: null, decimo: null, plr: null, outros: [], atualizadoEm: 0 }; }
let EV = (() => {
  try { const e = JSON.parse(localStorage.getItem(EVENTOS_KEY) || 'null'); if (e && e.mes === mesAtual()) return Object.assign(eventosVazios(), e); } catch(e){}
  return eventosVazios();
})();
function salvarEventos(){
  EV.atualizadoEm = Date.now();
  localStorage.setItem(EVENTOS_KEY, JSON.stringify(EV));
  if (CURRENT_UID && window.CloudSync) window.CloudSync.salvarNaNuvem(CURRENT_UID, { eventos: EV }).catch(() => setSyncIcon('erro'));
}

// Reajuste programado (ex.: acordo coletivo): do mês informado em diante, o cálculo usa o salário reajustado
function salarioEfetivo(mes){
  const base = num('salarioBase'), pct = num('reajustePct'), desde = ($('reajusteDesde') || {}).value || '';
  return desde && pct > 0 && (mes || mesAtual()) >= desde ? Math.round(base * (1 + pct / 100) * 100) / 100 : base;
}
function dadosBase(){
  return { sal: salarioEfetivo(), deps: num('dependentes') };
}
// Férias: recibo pago até 2 dias antes do início
function calcFerias(p){
  const { sal, deps } = dadosBase();
  const dias = Math.min(30, Math.max(0, +p.dias || 0)), vend = Math.min(10, Math.max(0, +p.vendidos || 0));
  const media = +p.media > 0 ? +p.media : num('mediaVariaveis');   // sem média no evento, usa a média de 12 meses dos ajustes
  const diaria = (sal + media) / 30;
  const fer = diaria * dias, terco = fer / 3, abono = diaria * vend, tercoAb = abono / 3;
  const adiant13 = p.adiant13 ? (sal + media) / 2 : 0;
  const inss = calcINSS(fer + terco);
  const b = baseIR(fer + terco, inss + deps * DEDUCAO_DEPENDENTE);
  const ir = irComBase(b.base, fer + terco);
  const liquido = fer + terco + abono + tercoAb + adiant13 - inss - ir;
  const data = p.inicio ? somaDias(p.inicio, -2) : null;
  const linhas = [['Férias (' + dias + ' dias)', fer], ['1/3 constitucional', terco]];
  if (vend) linhas.push(['Abono (' + vend + ' dias vendidos)', abono], ['1/3 do abono', tercoAb]);
  if (adiant13) linhas.push(['1ª parcela do 13º', adiant13]);
  linhas.push(['INSS das férias', -inss], ['IR das férias', -ir]);
  return { tipo: 'ferias', desc: 'Férias', valor: r2(liquido), data, linhas, inssFerias: inss, brutoTrib: fer + terco, fgts: (fer + terco) * 0.08, dias, descontaMes: p.descontaMes !== false,
           sub: data ? 'Recibo em ' + dataBR(data) : 'Informe o início' };
}
function calcDecimo(p){
  const { sal, deps } = dadosBase();
  const avos = Math.min(12, Math.max(0, +p.meses || 12));
  const total = (sal + (+p.media > 0 ? +p.media : num('mediaVariaveis'))) * avos / 12;
  const prim = total / 2;
  const inss = calcINSS(total);
  const ir = irComBase(Math.max(0, total - inss - deps * DEDUCAO_DEPENDENTE), total);   // tributação exclusiva, só deduções legais
  const ano = new Date().getFullYear();
  if (p.parcela === '1') return { tipo:'decimo', desc:'13º salário · 1ª parcela', valor: r2(prim), data: ano + '-11-30', sub:'Sem descontos', linhas:[['13º integral (' + avos + '/12)', total], ['1ª parcela: metade', prim]] };
  const jaRec = pv(p.primeira) > 0 ? pv(p.primeira) : prim;
  if (p.parcela === '2') return { tipo:'decimo', desc:'13º salário · 2ª parcela', valor: r2(total - inss - ir - jaRec), data: ano + '-12-20', sub:'INSS e IR do 13º inteiro',
    linhas:[['13º integral (' + avos + '/12)', total], ['1ª parcela já recebida', -jaRec], ['INSS do 13º', -inss], ['IR do 13º', -ir]] };
  return { tipo:'decimo', desc:'13º salário', valor: r2(total - inss - ir), data: mesAtual() + '-20', sub:'Parcela única',
    linhas:[['13º integral (' + avos + '/12)', total], ['INSS do 13º', -inss], ['IR do 13º', -ir]] };
}
function calcPLR(p){
  const v = pv(p.valor) || 0, ant = pv(p.anterior) || 0, irAnt = pv(p.irAnterior) || 0;
  const ir = ant > 0 ? Math.max(0, irTabela(v + ant, PLR_TABLE) - irAnt) : irTabela(v, PLR_TABLE);
  const linhas = [['PLR bruta', v]];
  if (ant > 0) linhas.push(['IR sobre o total do ano (' + brl(v + ant) + ')', -irTabela(v + ant, PLR_TABLE)], ['IR já retido no 1º pagamento', irAnt]);
  else linhas.push(['IR exclusivo da PLR', -ir]);
  return { tipo:'plr', desc:'PLR', valor: r2(v - ir), data: p.data || (mesAtual() + '-15'), sub: p.data ? 'Pagamento em ' + dataBR(p.data) : 'Sem INSS e FGTS', linhas };
}
function somaOutros(lista){
  let trib = 0, isento = 0;
  (lista || []).forEach(o => { const v = pv(o.valor) || 0; if (o.trib === false) isento += v; else trib += v; });
  return { trib, isento };
}

/* ---------- Persistência dos campos fixos ---------- */
/* ---------- Holerites reais (histórico conferido) ---------- */
// Cada mês: o que saiu de fato no contracheque. Serve para médias (líquido, variáveis, FGTS)
// e para conferir a estimativa. Meses de férias não entram nas médias.
let HIST = [];
function histNormais(){ return HIST.filter(h => !h.ferias && !h.parcial); }
function histMedias(){
  const n = histNormais(); if (!n.length) return null;
  const m = (f) => n.reduce((a, h) => a + (+f(h) || 0), 0) / n.length;
  return { n: n.length, liquido: m(h => (+h.adiantamento || 0) + (+h.pagamento || 0)), variaveis: m(h => (+h.bruto || 0) - (+h.salario || 0)),
           bruto: m(h => h.bruto), fgts: m(h => h.fgts), descVar: m(h => (+h.farmacia || 0) + (+h.medico || 0) + (+h.refeicao || 0)) };
}
function renderHist(){
  const box = $('listaHist'); if (!box) return;
  const l = HIST.slice().sort((a, b) => b.mes.localeCompare(a.mes));
  if (!l.length){ box.innerHTML = '<div class="vazio">Nenhum holerite registrado ainda.</div>'; $('histMedia').textContent = ''; return; }
  const nomeMes = (k) => { const [y, m] = k.split('-').map(Number); return MESES[m - 1].charAt(0).toUpperCase() + MESES[m - 1].slice(1) + ' ' + y; };
  let html = l.map(h => {
    const liq = (+h.adiantamento || 0) + (+h.pagamento || 0) + (+h.feriasLiq || 0);   // feriasLiq: férias pagas antes, no mês de férias
    const sub = (h.ferias || h.parcial) ? (h.obs || (h.ferias ? 'Mês de férias' : 'Mês incompleto')) : `Bruto ${brl(h.bruto)} · variáveis ${brl((+h.bruto || 0) - (+h.salario || 0))}${h.horasHE ? ' · ' + fmt(h.horasHE).replace(',00', '') + ' h extras' : ''}`;
    // impostos do mês e pagamentos à parte (PPR, 13º), quando o registro trouxer
    const imp = [['IR', h.irrf], ['INSS', h.inss], ['IR férias', h.feriasIrrf]].filter(x => +x[1] > 0).map(x => `${x[0]} ${brl(x[1])}`);
    const ext = (h.extras || []).map(x => `${escapeHtml(x.nome)}: bruto ${brl(x.bruto)} · líquido ${brl(x.liquido)}${+x.irrf > 0 ? ' · IR ' + brl(x.irrf) : ''}`);
    const det = (imp.length ? [imp.join(' · ')] : []).concat(ext).map(t => `<small class="det">${t}</small>`).join('');
    return `<div class="row"><div class="av"><span class="ms">${h.ferias ? 'beach_access' : 'receipt_long'}</span></div><div class="tx"><b>${nomeMes(h.mes)}</b><small>${escapeHtml(sub)}</small>${det}</div><div class="val"><b>${brl(liq)}</b><small>FGTS ${brl(h.fgts)}</small></div></div>`;
  }).join('');
  const md = histMedias();
  if (md){
    html += `<div class="row total"><div class="tx"><b>Média (${md.n} ${md.n === 1 ? 'mês normal' : 'meses normais'})</b><small>Variáveis ${brl(md.variaveis)} · farmácia, Unimed e refeição ${brl(md.descVar)}</small></div><div class="val"><b>${brl(md.liquido)}</b><small>FGTS ${brl(md.fgts)}</small></div></div>`;
    $('histMedia').textContent = 'líquido médio ' + brl(md.liquido);
  } else $('histMedia').textContent = '';
  box.innerHTML = html;
}

function coletarDadosFixos(){
  const dados = {};
  FIXED_FIELD_IDS.forEach(id => { dados[id] = $(id).value; });
  FIXED_TOGGLE_IDS.forEach(id => { dados[id] = $(id).checked; });
  dados.historico = HIST;
  return dados;
}
function aplicarDadosFixos(dados){
  if (!dados) return;
  FIXED_FIELD_IDS.forEach(id => { if (dados[id] !== undefined && dados[id] !== '') $(id).value = dados[id]; });
  FIXED_TOGGLE_IDS.forEach(id => { if (dados[id] !== undefined) $(id).checked = dados[id]; });
  if (Array.isArray(dados.historico)){ HIST = dados.historico.filter(h => h && /^\d{4}-\d{2}$/.test(h.mes || '')); renderHist(); }
  formatarCamposDinheiro($('overlay'));
  $('sindicatoPctWrap').style.display = $('ativarSindicato').checked ? 'block' : 'none';
  if (dados.eventos && dados.eventos.mes === mesAtual() && Number(dados.eventos.atualizadoEm || 0) > Number(EV.atualizadoEm || 0)){
    EV = Object.assign(eventosVazios(), dados.eventos);
    localStorage.setItem(EVENTOS_KEY, JSON.stringify(EV));
  }
}
function salvarCamposFixos(){
  const dados = coletarDadosFixos();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(dados));
  if (CURRENT_UID && window.CloudSync){
    window.CloudSync.salvarNaNuvem(CURRENT_UID, dados).catch(e => { console.warn('Falha ao sincronizar:', e); setSyncIcon('erro'); });
  }
}
function carregarCamposFixos(){
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return;
  try { aplicarDadosFixos(JSON.parse(raw)); } catch (e) { console.warn('Não foi possível carregar os campos fixos.', e); }
}

/* ---------- Cálculo principal ---------- */
let ultimoCalculo = null;

function calcular(){
  const salarioBase = salarioEfetivo();
  const reajN = $('reajNota');
  if (reajN){ const pct = num('reajustePct'), desde = $('reajusteDesde').value, base = num('salarioBase');
    reajN.textContent = pct > 0 && desde && base > 0 ? `Com ${String(pct).replace('.', ',')}% a partir de ${desde.slice(5)}/${desde.slice(0, 4)}: ${brl(Math.round(base * (1 + pct / 100) * 100) / 100)}${salarioBase !== base ? ' (já em uso no cálculo deste mês)' : ''}.` : ''; }
  const diasTrabalhados = num('diasTrabalhados') || 30;
  const dependentes = num('dependentes');
  const domingosFeriados = num('domingosFeriados');
  const he50 = num('he50'), he70Diurna = num('he70Diurna'), he70Noturna = num('he70Noturna');
  const he100Diurna = num('he100Diurna'), he100Noturna = num('he100Noturna'), he100Feriado = num('he100Feriado');
  const horasAdNoturno = num('horasAdNoturno');
  const odonto = num('odonto'), farmacia = num('farmacia'), despesasMedicas = num('despesasMedicas'), academia = num('academia');
  const refeicao = num('refeicao'), fretado = num('fretado'), valeAlimentacaoPct = num('valeAlimentacaoPct');
  const ativarAdiantamento = $('ativarAdiantamento').checked;
  const ativarPrevPrivada  = $('ativarPrevPrivada').checked;
  const ativarSindicato    = $('ativarSindicato').checked;
  const sindicatoPct       = num('sindicatoPct');

  const fe = EV.ferias ? calcFerias(EV.ferias) : null;
  const outros = somaOutros(EV.outros);

  // ---- Proventos ----
  const diasEf = Math.max(0, diasTrabalhados - (fe && fe.descontaMes ? fe.dias : 0));
  const salario   = salarioBase / 30 * diasEf;
  const hora = salarioBase / 180;
  const he50v = hora * 1.5 * he50, he70D = hora * 1.7 * he70Diurna, he70N = hora * 1.7 * he70Noturna;
  const he100D = hora * 2 * he100Diurna, he100N = hora * 2 * he100Noturna, he100Fer = hora * 2 * he100Feriado;
  const diasNaoDSR = 30 - domingosFeriados;
  const reflexoHeDSR = diasNaoDSR > 0 ? (he50v + he70D + he70N + he100D + he100N + he100Fer) / diasNaoDSR * domingosFeriados : 0;
  const adicionalNoturno40 = (salario / 180) * 0.4 * horasAdNoturno;
  const adicionalNoturno40He = (he70N + he100N) * 0.4;
  // o reflexo no DSR é sobre todo o adicional noturno, inclusive o das HE (como no holerite da Klabin)
  const reflexoAdNoturnoDSR = diasNaoDSR > 0 ? (adicionalNoturno40 + adicionalNoturno40He) / diasNaoDSR * domingosFeriados : 0;

  const totalProventos = salario + he50v + he70D + he70N + he100D + he100N + he100Fer
    + reflexoHeDSR + adicionalNoturno40 + reflexoAdNoturnoDSR + adicionalNoturno40He + outros.trib;

  // ---- Descontos (IR à parte, pela Base IR editável) ----
  // Com férias no mês, o INSS é do total (salário + férias) menos o que já saiu no recibo de férias
  const inss = fe ? Math.max(0, calcINSS(totalProventos + fe.brutoTrib) - fe.inssFerias) : calcINSS(totalProventos);
  const prevPrivada = ativarPrevPrivada ? Math.max(0, (salarioBase - UNIDADE_REF_KLABIN) * 0.9 / 10) : 0;
  const mensalidadeSindical = ativarSindicato ? PISO_SALARIAL * (sindicatoPct / 100) : 0;
  const adiantamento = ativarAdiantamento ? 0.4 * salarioBase : 0;
  const valeAlimentacao = (num('valeAlimentacaoValor') || CESTA_ALIMENTOS) * (valeAlimentacaoPct / 100);
  const outrosDescontosSemIRRF = inss + prevPrivada + mensalidadeSindical + adiantamento
    + odonto + farmacia + despesasMedicas + refeicao + fretado + valeAlimentacao + academia;

  // PGBL reduz a base do IR (até 12% do rendimento tributável)
  const b = baseIR(totalProventos, inss + dependentes * DEDUCAO_DEPENDENTE + Math.min(prevPrivada, totalProventos * 0.12));
  const fgts = totalProventos * 0.08 + (fe ? fe.fgts : 0);

  ultimoCalculo = { totalProventos, isentos: outros.isento, outrosDescontosSemIRRF, fgts, inss,
                    baseIRAuto: b.base, simplificado: b.simplificado, adiantamento, salarioBase, prevPrivada };
  $('baseIRValor').value = fmt(b.base);
  aplicarBaseIR(b.base);
  atualizarDecimoTerceiro();
}

function aplicarBaseIR(base){
  if (!ultimoCalculo) return;
  const c = ultimoCalculo;
  const irrf = irComBase(base, c.totalProventos);
  const totalDescontos = c.outrosDescontosSemIRRF + irrf;
  const liquido = c.totalProventos + c.isentos - totalDescontos;
  c.irrf = irrf; c.liquido = liquido;

  $('liquidoValor').textContent = fmt(liquido);
  $('proventosValor').textContent = brl(c.totalProventos + c.isentos);
  $('descontosValor').textContent = brl(totalDescontos);
  $('fgtsValor').textContent = brl(c.fgts);
  $('irValor').textContent = brl(irrf);
  $('inssValor').textContent = brl(c.inss);
  const editada = Math.abs(base - c.baseIRAuto) > 0.009;
  $('baseIRNota').textContent = editada ? 'Ajustada' : (c.simplificado ? 'Simplificado' : 'Deduções legais');
  const red = reducao2026(c.totalProventos, irTabela(base));
  $('irNota').textContent = red > 0 ? 'Redução da Lei 15.270: ' + brl(red) : 'Tabela progressiva de 2026';
  $('heroSub').textContent = c.salarioBase > 0
    ? (c.adiantamento > 0 ? 'Já descontado o adiantamento do dia 15' : 'Pagamento do mês, sem adiantamento')
    : 'Toque em Personalizar cálculo para começar';
  renderRecebimentos();
}

/* ---------- Tela: recebimentos e eventos ---------- */
function extrasDoMes(){
  const l = [];
  if (EV.ferias) l.push(calcFerias(EV.ferias));
  if (EV.decimo) l.push(calcDecimo(EV.decimo));
  if (EV.plr && pv(EV.plr.valor) > 0) l.push(calcPLR(EV.plr));
  return l;
}
const ICONE_EV = { ferias:'beach_access', decimo:'redeem', plr:'trending_up' };
function renderRecebimentos(){
  const c = ultimoCalculo; if (!c) return;
  const hoje = new Date();
  $('subtitulo').textContent = 'Estimativa de ' + MESES[hoje.getMonth()] + ' de ' + hoje.getFullYear();
  const extras = extrasDoMes();
  let html = '', total = 0;
  if (c.salarioBase > 0){
    if (c.adiantamento > 0){
      html += `<div class="row"><div class="av"><span class="ms">payments</span></div><div class="tx"><b>Adiantamento</b><small>Dia 15</small></div><div class="val"><b>${brl(c.adiantamento)}</b></div></div>`;
      total += c.adiantamento;
    }
    html += `<div class="row"><div class="av"><span class="ms">account_balance</span></div><div class="tx"><b>Pagamento</b><small>Dia 30${c.isentos > 0 ? ' · inclui isentos' : ''}</small></div><div class="val"><b>${brl(c.liquido)}</b></div></div>`;
    total += c.liquido;
  }
  extras.forEach(e => {
    html += `<div class="row"><div class="av ac"><span class="ms">${ICONE_EV[e.tipo]}</span></div><div class="tx"><b>${escapeHtml(e.desc)}</b><small>${escapeHtml(e.sub || '')}</small></div><div class="val"><b>${brl(e.valor)}</b></div></div>`;
    total += e.valor;
  });
  if (!html) html = '<div class="vazio">Informe o salário em Personalizar cálculo.</div>';
  else if (extras.length || c.adiantamento > 0) html += `<div class="row total"><div class="tx"><b>Total no mês</b></div><div class="val"><b>${brl(total)}</b></div></div>`;
  $('listaReceb').innerHTML = html;
  $('totalMes').textContent = brl(total);
  $('heroLabel').textContent = 'Líquido no dia 30';

  // cartões de evento
  const st = {
    ferias: EV.ferias ? brl(calcFerias(EV.ferias).valor) : 'Adicionar',
    decimo: EV.decimo ? brl(calcDecimo(EV.decimo).valor) : 'Adicionar',
    plr: EV.plr && pv(EV.plr.valor) > 0 ? brl(calcPLR(EV.plr).valor) : 'Adicionar',
    outros: (EV.outros || []).length ? brl(somaOutros(EV.outros).trib + somaOutros(EV.outros).isento) : 'Adicionar'
  };
  document.querySelectorAll('#evGrid .ev').forEach(b => {
    const k = b.dataset.ev; b.querySelector('small').textContent = st[k];
    b.classList.toggle('on', st[k] !== 'Adicionar');
  });
}

/* ---------- 13º (registro anual) ---------- */
function atualizarDecimoTerceiro(){
  $('decimoTerceiroTotal').textContent = brl(num('decimoTerceiroParcela1') + num('decimoTerceiroParcela2'));
}
$('decimoTerceiroParcela1').addEventListener('input', atualizarDecimoTerceiro);
$('decimoTerceiroParcela2').addEventListener('input', atualizarDecimoTerceiro);

/* ---------- Resumo para o app Contas ---------- */
let timerResumo = null;
function publicarResumo(){
  if (!ultimoCalculo || !(ultimoCalculo.salarioBase > 0)) return;
  // 24/12/2026: quando o holerite real do mês já está no histórico, o Contas recebe o valor real, não a projeção
  const real = HIST.find(h => h.mes === mesAtual() && !h.parcial && +h.pagamento > 0);
  const resumo = {
    mes: mesAtual(),
    adiantamento: r2(real ? +real.adiantamento || 0 : ultimoCalculo.adiantamento),
    liquido: r2(real ? +real.pagamento : ultimoCalculo.liquido),
    // 30/11/2026: para os Cenários do Patrimônio (verbas de rescisão e FGTS)
    salarioBase: r2(ultimoCalculo.salarioBase),
    // remuneração para férias, 13º e rescisão: salário + média de variáveis dos últimos 12 meses
    remuneracao: r2(ultimoCalculo.salarioBase + num('mediaVariaveis')),
    liquidoMedioReal: (() => { const m = histMedias(); return m ? r2(m.liquido) : null; })(),
    bruto: r2(ultimoCalculo.totalProventos),
    valeAlimentacao: r2(num('valeAlimentacaoValor') || CESTA_ALIMENTOS),   // benefício no cartão (não passa pelo banco)
    fgts: r2(ultimoCalculo.fgts),
    // 30/11/2026: contribuição do PACK (participante); a Klabin deposita mais 150% (metas de longo prazo do Patrimônio)
    pack: r2(ultimoCalculo.prevPrivada || 0),
    extras: extrasDoMes().map(e => ({ tipo: e.tipo, desc: e.desc, valor: e.valor, data: e.data || null })),
    atualizadoEm: Date.now()
  };
  localStorage.setItem(RESUMO_KEY, JSON.stringify(resumo));
  if (CURRENT_UID && window.CloudSync){
    window.CloudSync.salvarNaNuvem(CURRENT_UID, { resumo }).then(() => mostrarSyncCard(true)).catch(e => { console.warn('Falha ao enviar o resumo:', e); setSyncIcon('erro'); mostrarSyncCard(false); });
  }
}
function mostrarSyncCard(ok){
  if (!CURRENT_UID){ $('syncCard').style.display = 'none'; return; }
  $('syncCard').style.display = '';
  $('syncCardTag').textContent = ok ? 'Em dia' : 'Pendente';
  $('syncCardTag').className = 'tag ' + (ok ? 'ok' : 'warn');
}

/* ---------- Avisos e confirmações próprios ---------- */
let toastTimer = null;
function avisar(msg){ $('toastMsg').textContent = msg; $('toast').classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('on'), 3200); }
let cfResolver = null;
function confirmar({ titulo, texto = '', ok = 'Confirmar', perigo = true, icone = 'delete' }){
  return new Promise(res => {
    cfResolver = res;
    $('cfTitulo').textContent = titulo; $('cfTexto').textContent = texto;
    $('cfSim').textContent = ok; $('cfSim').className = 'btn ' + (perigo ? 'dng' : 'pri');
    $('cfIcone').textContent = icone; $('cfIcone').parentElement.className = 'ic' + (perigo ? '' : ' neutro');
    $('cfOverlay').classList.add('open');
  });
}
function fecharCf(v){ $('cfOverlay').classList.remove('open'); if (cfResolver){ const r = cfResolver; cfResolver = null; r(v); } }
$('cfNao').addEventListener('click', () => fecharCf(false));
$('cfSim').addEventListener('click', () => fecharCf(true));
$('cfOverlay').addEventListener('click', (e) => { if (e.target.id === 'cfOverlay') fecharCf(false); });

/* ---------- Gaveta: dados do holerite ---------- */
const overlay = $('overlay');
const confirmOverlay = $('confirmOverlay');
let formTouched = false;
document.querySelectorAll('#overlay .sheet-body input').forEach(inp => inp.addEventListener('input', () => { formTouched = true; }));
function abrirModal(){ formTouched = false; overlay.classList.add('open'); }
function fecharModalDireto(){ overlay.classList.remove('open'); confirmOverlay.classList.remove('open'); }
function tentarFecharModal(){ if (formTouched) confirmOverlay.classList.add('open'); else fecharModalDireto(); }
$('openModal').addEventListener('click', abrirModal);
$('closeModal').addEventListener('click', tentarFecharModal);
overlay.addEventListener('click', (e) => { if (e.target === overlay) tentarFecharModal(); });
$('confirmStay').addEventListener('click', () => confirmOverlay.classList.remove('open'));
$('confirmLeave').addEventListener('click', fecharModalDireto);
$('calcConfirm').addEventListener('click', () => {
  calcular(); salvarCamposFixos(); publicarResumo();
  formTouched = false; overlay.classList.remove('open');
});
$('clearForm').addEventListener('click', () => {
  document.querySelectorAll('#overlay .sheet-body input[type="text"]').forEach(i => i.value = '');
  document.querySelectorAll('#overlay .sheet-body input[type="checkbox"]').forEach(i => i.checked = false);
  $('sindicatoPctWrap').style.display = 'none';
  formTouched = false; calcular();
});
$('ativarSindicato').addEventListener('change', function(){ $('sindicatoPctWrap').style.display = this.checked ? 'block' : 'none'; });

// Base IR editável na tela principal
$('baseIRValor').addEventListener('input', function(){
  const v = pv(this.value); aplicarBaseIR(isNaN(v) ? 0 : v);
  clearTimeout(timerResumo); timerResumo = setTimeout(publicarResumo, 1500);
});
$('baseIRValor').addEventListener('blur', function(){ const v = pv(this.value); if (!isNaN(v)) this.value = fmt(v); });
$('resetBaseIR').addEventListener('click', () => {
  if (!ultimoCalculo) return;
  $('baseIRValor').value = fmt(ultimoCalculo.baseIRAuto);
  aplicarBaseIR(ultimoCalculo.baseIRAuto); publicarResumo();
});

FIXED_FIELD_IDS.forEach(id => $(id).addEventListener('change', salvarCamposFixos));
FIXED_TOGGLE_IDS.forEach(id => $(id).addEventListener('change', salvarCamposFixos));

/* ---------- Gaveta: eventos ---------- */
const TIT_EV = { ferias:'Férias', decimo:'13º salário', plr:'PLR', outros:'Outros rendimentos' };
let evAtual = null, deParcela = '2', ouRasc = [];
function lerEvento(k){
  if (k === 'ferias') return { inicio: $('feInicio').value || null, dias: parseInt($('feDias').value, 10) || 30, vendidos: parseInt($('feVendidos').value, 10) || 0,
    media: pv($('feMedia').value) || 0, adiant13: $('feAdiant13').checked, descontaMes: $('feDescontaMes').checked };
  if (k === 'decimo') return { parcela: deParcela, meses: parseInt($('deMeses').value, 10) || 12, media: pv($('deMedia').value) || 0, primeira: $('dePrimeira').value };
  if (k === 'plr') return { valor: $('plValor').value, data: $('plData').value || null, anterior: $('plAnterior').value, irAnterior: $('plIrAnterior').value };
  return lerOutros();
}
function lerOutros(){
  return [...document.querySelectorAll('#ouLista .ou-item')].map(it => ({
    desc: it.querySelector('.ou-desc').value.trim(), valor: it.querySelector('.ou-val').value, trib: it.querySelector('.seg .on').dataset.v === 't'
  })).filter(o => o.desc || pv(o.valor) > 0);
}
function renderOutros(lista){
  $('ouLista').innerHTML = lista.map((o, i) => `<div class="ou-item">
    <div class="field full"><label>Descrição</label><input type="text" class="ou-desc" placeholder="Ex.: Bônus, prêmio, reembolso" value="${escapeHtml(o.desc || '')}"></div>
    <div class="field full"><label>Valor bruto</label><input type="text" class="money ou-val" inputmode="numeric" placeholder="0,00" value="${o.valor ? escapeHtml(o.valor) : ''}"></div>
    <div class="lin"><div class="seg"><button type="button" data-v="t" class="${o.trib !== false ? 'on' : ''}">Tributável</button><button type="button" data-v="i" class="${o.trib === false ? 'on' : ''}">Isento</button></div>
    <button type="button" class="mini-ibtn ou-del" data-i="${i}" aria-label="Remover"><span class="ms">delete</span></button></div></div>`).join('');
  $('ouLista').querySelectorAll('input.money').forEach(mascaraDinheiro);
  formatarCamposDinheiro($('ouLista'));
}
$('ouLista').addEventListener('click', (e) => {
  const sb = e.target.closest('.seg button');
  if (sb){ sb.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === sb)); previaEvento(); return; }
  const d = e.target.closest('.ou-del');
  if (d){ const l = lerOutrosTodos(); l.splice(+d.dataset.i, 1); renderOutros(l); previaEvento(); }
});
function lerOutrosTodos(){
  return [...document.querySelectorAll('#ouLista .ou-item')].map(it => ({ desc: it.querySelector('.ou-desc').value, valor: it.querySelector('.ou-val').value, trib: it.querySelector('.seg .on').dataset.v === 't' }));
}
$('ouAdd').addEventListener('click', () => { const l = lerOutrosTodos(); l.push({ desc:'', valor:'', trib:true }); renderOutros(l); });
$('deParcela').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; deParcela = b.dataset.v; marcarParcela(); previaEvento(); });
function marcarParcela(){ $('deParcela').querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.v === deParcela)); $('dePrimWrap').style.display = deParcela === '2' ? '' : 'none'; }

function abrirEvento(k){
  evAtual = k;
  $('evTitulo').textContent = TIT_EV[k];
  document.querySelectorAll('.evform').forEach(f => f.classList.toggle('on', f.dataset.ev === k));
  const e = EV[k];
  if (k === 'ferias'){ const p = e || {}; $('feInicio').value = p.inicio || ''; $('feDias').value = p.dias != null ? p.dias : ''; $('feVendidos').value = p.vendidos || '';
    $('feMedia').value = p.media ? fmt(p.media) : ''; $('feAdiant13').checked = !!p.adiant13; $('feDescontaMes').checked = p.descontaMes !== false; }
  if (k === 'decimo'){ const p = e || {}; deParcela = p.parcela || (new Date().getMonth() === 10 ? '1' : '2'); marcarParcela();
    $('deMeses').value = p.meses && p.meses !== 12 ? p.meses : ''; $('deMedia').value = p.media ? fmt(p.media) : ''; $('dePrimeira').value = p.primeira || ''; }
  if (k === 'plr'){ const p = e || {}; $('plValor').value = p.valor || ''; $('plData').value = p.data || ''; $('plAnterior').value = p.anterior || ''; $('plIrAnterior').value = p.irAnterior || ''; }
  if (k === 'outros'){ const l = (EV.outros || []).length ? EV.outros : [{ desc:'', valor:'', trib:true }]; renderOutros(l); }
  const existe = !!(k === 'outros' ? (EV.outros || []).length : e);
  $('evRemover').textContent = existe ? 'Remover' : 'Cancelar'; $('evRemover').className = 'btn ' + (existe ? 'del' : 'sec2'); $('evRemover').dataset.modo = existe ? 'remover' : 'cancelar';
  previaEvento();
  $('evOverlay').classList.add('open');
}
function previaEvento(){
  const k = evAtual; if (!k) return;
  if (!(num('salarioBase') > 0) && k !== 'plr' && k !== 'outros'){ $('evRes').innerHTML = '<div class="row"><div class="tx"><small>Informe o salário em Personalizar cálculo para calcular.</small></div></div>'; return; }
  let linhas = [], total = null, rot = 'Líquido';
  if (k === 'outros'){ const s = somaOutros(lerOutros()); linhas = [['Tributáveis (somam ao salário)', s.trib], ['Isentos', s.isento]]; total = s.trib + s.isento; rot = 'Total bruto'; }
  else { const r = k === 'ferias' ? calcFerias(lerEvento(k)) : k === 'decimo' ? calcDecimo(lerEvento(k)) : calcPLR(lerEvento(k)); linhas = r.linhas; total = r.valor; rot = 'Líquido' + (r.data ? ' · ' + dataBR(r.data) : ''); }
  $('evRes').innerHTML = linhas.map(([d, v]) => `<div class="row"><div class="tx"><small>${escapeHtml(d)}</small></div><div class="val"><b style="font-weight:600${v < 0 ? ';color:var(--neg)' : ''}">${v < 0 ? '− ' + brl(-v) : brl(v)}</b></div></div>`).join('')
    + `<div class="row total"><div class="tx"><b>${rot}</b></div><div class="val"><b>${brl(total)}</b></div></div>`;
}
document.querySelectorAll('#evOverlay .sheet-body').forEach(b => { b.addEventListener('input', previaEvento); b.addEventListener('change', previaEvento); });
document.querySelectorAll('#evOverlay input.money').forEach(mascaraDinheiro);
function fecharEvento(){ $('evOverlay').classList.remove('open'); evAtual = null; }
$('evFechar').addEventListener('click', fecharEvento);
$('evOverlay').addEventListener('click', (e) => { if (e.target.id === 'evOverlay') fecharEvento(); });
$('evGrid').addEventListener('click', (e) => { const b = e.target.closest('.ev'); if (b) abrirEvento(b.dataset.ev); });
$('evSalvar').addEventListener('click', () => {
  const k = evAtual;
  if (k === 'plr' && !(pv($('plValor').value) > 0)){ avisar('Informe o valor da PLR.'); return; }
  if (k === 'outros') EV.outros = lerOutros(); else EV[k] = lerEvento(k);
  salvarEventos(); calcular(); publicarResumo(); fecharEvento(); avisar('Salvo no mês: ' + TIT_EV[k] + '.');
});
$('evRemover').addEventListener('click', async () => {
  const k = evAtual;
  if ($('evRemover').dataset.modo === 'cancelar'){ fecharEvento(); return; }
  if (!(await confirmar({ titulo: 'Remover ' + TIT_EV[k].toLowerCase() + '?', texto: 'Sai do cálculo deste mês.', ok: 'Remover' }))) return;
  if (k === 'outros') EV.outros = []; else EV[k] = null;
  salvarEventos(); calcular(); publicarResumo(); fecharEvento();
});

/* ---------- Tema ---------- */
function aplicarTema(t){
  try { if (t === 'auto') localStorage.removeItem('app_tema'); else localStorage.setItem('app_tema', t); } catch(e){}
  if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t); else document.documentElement.removeAttribute('data-theme');
  document.querySelectorAll('#temaSeg button').forEach(b => b.classList.toggle('on', b.dataset.tema === t));
}
$('temaSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) aplicarTema(b.dataset.tema); });
aplicarTema((() => { try { return localStorage.getItem('app_tema') || 'auto'; } catch(e){ return 'auto'; } })());

/* ---------- Inicializar ---------- */
document.querySelectorAll('#overlay input.money').forEach(mascaraDinheiro);
carregarCamposFixos();
renderHist();
$('sindicatoPctWrap').style.display = $('ativarSindicato').checked ? 'block' : 'none';
calcular();

/* =========================================================
   SINCRONIZAÇÃO NA NUVEM (Firebase)
   ========================================================= */
let CURRENT_UID = null;
let CURRENT_USER_EMAIL = null;
let AUTH_MODE = 'login';

const toolsOverlay = $('toolsOverlay');
const authOverlay = $('authOverlay');
const btnTools = $('btnTools');
const syncStatusText = $('syncStatusText');
const btnAuthAction = $('btnAuthAction');

function setSyncIcon(mode){ btnTools.classList.toggle('synced', mode === 'synced'); }
function abrirTools(){ toolsOverlay.classList.add('open'); atualizarTextoSync(); }
function fecharTools(){ toolsOverlay.classList.remove('open'); }
btnTools.addEventListener('click', abrirTools);
$('closeTools').addEventListener('click', fecharTools);
toolsOverlay.addEventListener('click', (e) => { if (e.target === toolsOverlay) fecharTools(); });

function atualizarTextoSync(){
  if (CURRENT_UID){
    syncStatusText.innerHTML = `Conectado como <b>${escapeHtml(CURRENT_USER_EMAIL)}</b>`;
    btnAuthAction.textContent = 'Sair';
    btnAuthAction.style.display = '';
  } else {
    syncStatusText.textContent = 'Seus dados estão salvos só neste aparelho.';
    btnAuthAction.style.display = 'none';   // login agora é na tela de entrada (portao.js)
  }
}
btnAuthAction.addEventListener('click', () => {
  if (CURRENT_UID){ if (window.CloudSync) window.CloudSync.logout(); }
  else { fecharTools(); abrirAuth(); }
});

function abrirAuth(){
  AUTH_MODE = 'login'; atualizarModoAuth();
  $('authEmail').value = ''; $('authSenha').value = ''; $('authError').style.display = 'none';
  authOverlay.classList.add('open');
}
function authTemDadosDigitados(){ return $('authEmail').value.trim() !== '' || $('authSenha').value.trim() !== ''; }
function fecharAuth(){ authOverlay.classList.remove('open'); }
async function tentarFecharAuth(){
  if (authTemDadosDigitados() && !(await confirmar({ titulo: 'Fechar sem entrar?', texto: 'O e-mail e a senha digitados serão descartados.', ok: 'Fechar', perigo: false, icone: 'login' }))) return;
  fecharAuth();
}
$('closeAuth').addEventListener('click', tentarFecharAuth);
authOverlay.addEventListener('click', (e) => { if (e.target === authOverlay) tentarFecharAuth(); });
$('authSkip').addEventListener('click', fecharAuth);

function atualizarModoAuth(){
  const isLogin = AUTH_MODE === 'login';
  $('authModeLogin').classList.toggle('on', isLogin);
  $('authModeSignup').classList.toggle('on', !isLogin);
  $('authTitle').textContent = isLogin ? 'Entrar' : 'Criar conta';
  $('authSubmit').textContent = isLogin ? 'Entrar' : 'Criar conta';
}
$('authModeLogin').addEventListener('click', () => { AUTH_MODE = 'login'; atualizarModoAuth(); });
$('authModeSignup').addEventListener('click', () => { AUTH_MODE = 'signup'; atualizarModoAuth(); });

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
$('authSubmit').addEventListener('click', async () => {
  const email = $('authEmail').value.trim(), senha = $('authSenha').value, errEl = $('authError');
  errEl.style.display = 'none';
  if (!email || !senha){ errEl.textContent = 'Preencha e-mail e senha.'; errEl.style.display = 'block'; return; }
  if (!window.CloudSync){ errEl.textContent = 'Sincronização ainda carregando, tente de novo em instantes.'; errEl.style.display = 'block'; return; }
  try{
    if (AUTH_MODE === 'login') await window.CloudSync.login(email, senha);
    else await window.CloudSync.cadastrar(email, senha);
    fecharAuth();
  } catch(e){ errEl.textContent = traduzErroAuth(e); errEl.style.display = 'block'; }
});

window.addEventListener('cloudsync-pronto', () => {
  window.CloudSync.onAuthStateChanged(async (user) => {
    if (window.CloudSync.pararDeOuvir) window.CloudSync.pararDeOuvir();
    if (user){
      CURRENT_UID = user.uid; CURRENT_USER_EMAIL = user.email;
      setSyncIcon('synced'); atualizarTextoSync();
      // Falha de leitura NÃO é "nuvem vazia": nesse caso não envia nada (senão apagaria os dados da nuvem)
      let nuvem = null, leuNuvem = false;
      try { nuvem = await window.CloudSync.buscarDaNuvem(user.uid); leuNuvem = true; }
      catch (e) { console.warn('Não consegui ler a nuvem agora:', e); setSyncIcon('erro'); }
      if (nuvem){
        aplicarDadosFixos(nuvem);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(coletarDadosFixos()));
      } else if (leuNuvem) {
        window.CloudSync.salvarNaNuvem(user.uid, coletarDadosFixos()).catch(() => {});
      }
      calcular();
      if (leuNuvem) aplicarCaixa();   // pacote enviado pelo Nexo, depois de ter os dados da nuvem
      mostrarSyncCard(!!(nuvem && nuvem.resumo));
      window.CloudSync.ouvirMudancas(user.uid, (dados) => {
        setSyncIcon('synced');
        aplicarDadosFixos(dados);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(coletarDadosFixos()));
        calcular();
      });
    } else {
      CURRENT_UID = null; CURRENT_USER_EMAIL = null;
      setSyncIcon('local'); atualizarTextoSync(); mostrarSyncCard(false);
    }
  });
});

/* ---------- Pacote enviado pelo Nexo (caixa.js): pacotes_usuarios/{uid}.holerite ----------
   Traz campos fixos (salário, reajuste, descontos…) e holerites reais; só troca o que vier no pacote. */
let caixaFeita = false;
async function aplicarCaixa(){
  if (caixaFeita) return; caixaFeita = true;
  try {
    if (!window.Caixa) await new Promise(r => { window.addEventListener('caixa-pronta', r, { once: true }); setTimeout(r, 4000); });
    if (!window.Caixa) return;
    const p = await window.Caixa.ler('holerite'); if (!p) return;
    const d = Object.assign({}, p.dados);
    if (Array.isArray(d.historico)){   // junta os holerites reais por mês, sem apagar os que você já tinha
      const m = {}; HIST.concat(d.historico).forEach(h => { if (h && h.mes) m[h.mes] = h; });
      d.historico = Object.values(m).sort((a, b) => a.mes.localeCompare(b.mes));
    }
    aplicarDadosFixos(d); salvarCamposFixos(); calcular(); publicarResumo();
    await window.Caixa.marcar('holerite');
    avisar('Pacote do Nexo aplicado' + (p.resumo ? ': ' + p.resumo : '.'));
  } catch (e) { console.warn('Caixa de entrada:', e); }
}

/* ---------- Exportar / importar / excluir ---------- */
$('btnExportar').addEventListener('click', () => {
  const dados = Object.assign(coletarDadosFixos(), { eventos: EV });
  const blob = new Blob([JSON.stringify(dados, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = `holerite-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
});
$('btnImportar').addEventListener('click', () => $('importFile').click());
$('importFile').addEventListener('change', async (evt) => {
  const file = evt.target.files[0]; if (!file) return;
  if (!(await confirmar({ titulo: 'Importar backup?', texto: 'Substitui os dados fixos salvos (salário, dependentes, benefícios…).', ok: 'Importar', perigo: false, icone: 'upload' }))){ evt.target.value = ''; return; }
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const dados = JSON.parse(reader.result);
      const validos = [...FIXED_FIELD_IDS, ...FIXED_TOGGLE_IDS, 'historico'];
      if (!Object.keys(dados).some(k => validos.includes(k))) throw new Error('Nenhum campo reconhecido.');
      aplicarDadosFixos(dados); salvarCamposFixos(); calcular(); fecharTools();
      avisar('Dados importados.');
    } catch (e) { avisar('Não consegui ler esse arquivo. Confira se é um backup do Holerite.'); }
    evt.target.value = '';
  };
  reader.readAsText(file);
});
$('btnExcluir').addEventListener('click', async () => {
  if (!(await confirmar({ titulo: 'Apagar todos os dados?', texto: 'Salário, dependentes, benefícios e eventos saem deste aparelho' + (CURRENT_UID ? ' e da nuvem' : '') + '. Não dá para desfazer.', ok: 'Apagar' }))) return;
  localStorage.removeItem(STORAGE_KEY); localStorage.removeItem(RESUMO_KEY); localStorage.removeItem(EVENTOS_KEY);
  FIXED_FIELD_IDS.forEach(id => { $(id).value = ''; });
  FIXED_TOGGLE_IDS.forEach(id => { $(id).checked = false; });
  $('sindicatoPctWrap').style.display = 'none';
  EV = eventosVazios();
  if (CURRENT_UID && window.CloudSync){
    window.CloudSync.salvarNaNuvem(CURRENT_UID, Object.assign(coletarDadosFixos(), { resumo: null, eventos: null })).catch(() => {});
  }
  calcular(); fecharTools();
});
