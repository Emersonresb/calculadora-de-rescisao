const brl = v => (v ?? 0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const byId = id => document.getElementById(id);

byId('btnCalcular').addEventListener('click', calcular);
byId('btnLimpar').addEventListener('click', limpar);

function limpar(){
  ['salario','admissao','desligamento','diasTrabalhadosMes'].forEach(id=>byId(id).value='');
  byId('motivo').value = 'sem-justa-causa';
  byId('feriasVencidas').value = 'nao';
  byId('erro').hidden = true;
  byId('tbody').innerHTML = '';
  byId('kpiReceber').textContent = brl(0);
  byId('kpiFgts').textContent = brl(0);
  byId('kpiMulta').textContent = brl(0);
  byId('total').textContent = brl(0);
}

function calcular(){
  const salario = Number(byId('salario').value || 0);
  const admissao = byId('admissao').value;       // yyyy-mm-dd
  const deslig = byId('desligamento').value;
  const motivo = byId('motivo').value;
  const feriasVencidas = byId('feriasVencidas').value === 'sim';
  const diasTrabMes = Number(byId('diasTrabalhadosMes').value || 0);

  const erro = byId('erro');
  if (salario<=0 || !admissao || !deslig) {
    erro.textContent = 'Preencha salário, admissão e desligamento.';
    erro.hidden = false; return;
  }
  const dAdm = new Date(admissao);
  const dDes = new Date(deslig);
  if (dDes < dAdm) { erro.textContent = 'Desligamento não pode ser antes da admissão.'; erro.hidden = false; return; }
  erro.hidden = true;

  // Helpers
  const mesesTotaisContrato = diffMesesCheio(dAdm, dDes);
  const mesesAnoCorrente = mesesNoAnoCorrente(dDes, dAdm);
  const diasDoMesDeslig = daysInMonth(dDes.getFullYear(), dDes.getMonth()+1);
  const diasValidos = Math.min(Math.max(diasTrabMes,0), diasDoMesDeslig);

  // 1) Saldo de salário (proporcional)
  const saldoSalario = (salario / diasDoMesDeslig) * diasValidos;

  // 2) 13º proporcional (ano corrente) - conta mês se >= 15 dias
  const decimo = (salario * mesesAnoCorrente) / 12;

  // 3) Férias proporcionais + 1/3
  const mesesFerias = mesesDoPeriodoAquisitivoAtual(dAdm, dDes);
  const feriasPropBase = (salario * mesesFerias) / 12;
  const feriasProp = feriasPropBase + feriasPropBase/3;

  // 4) Férias vencidas (se houver) + 1/3
  const feriasVenc = feriasVencidas ? (salario + salario/3) : 0;

  // 5) Aviso prévio indenizado (simplificado 30 dias) somente sem justa causa
  const avisoPrevio = motivo === 'sem-justa-causa' ? salario : 0;

  // 6) FGTS estimado e multa (simplificados)
  const fgtsEstimado = salario * 0.08 * Math.max(mesesTotaisContrato, 1);
  const multa40 = motivo === 'sem-justa-causa' ? fgtsEstimado * 0.40 : 0;

  // Observações por motivo
  let obsDecimo = '';
  let obsFeriasProp = '';
  let obsSaldo = 'Proporcional aos dias do mês.';
  let obsAviso = '';
  if (motivo === 'pedido-demissao') {
    obsAviso = 'Sem aviso indenizado (considerando pedido de demissão).';
  }
  if (motivo === 'justa-causa') {
    // regras reais têm particularidades; aqui simplificamos:
    obsDecimo = 'Pode não ser devido conforme caso; modelo educacional.';
    obsFeriasProp = 'Pode não ser devido conforme caso; modelo educacional.';
  }

  // Monta tabela
  const rows = [];
  pushRow(rows, 'Saldo de salário', saldoSalario, obsSaldo);
  pushRow(rows, '13º proporcional', decimo, obsDecimo || `Meses no ano: ${mesesAnoCorrente}`);
  pushRow(rows, 'Férias proporcionais + 1/3', feriasProp, obsFeriasProp || `Meses no período aquisitivo atual: ${mesesFerias}`);
  if (feriasVenc) pushRow(rows, 'Férias vencidas + 1/3', feriasVenc, 'Marcado como vencidas.');
  if (avisoPrevio) pushRow(rows, 'Aviso prévio indenizado (30 dias)', avisoPrevio, obsAviso);

  const totalReceber = rows.reduce((s,r)=>s+r.valor,0);

  renderTabela(rows, totalReceber);

  byId('kpiReceber').textContent = brl(totalReceber);
  byId('kpiFgts').textContent = brl(fgtsEstimado);
  byId('kpiMulta').textContent = brl(multa40);
}

// ===== Helpers de data e cálculo =====

function daysInMonth(year, month){ return new Date(year, month, 0).getDate(); }

/** meses cheios (aprox) entre datas */
function diffMesesCheio(a, b){
  let m = (b.getFullYear() - a.getFullYear())*12 + (b.getMonth() - a.getMonth());
  if (b.getDate() < a.getDate()) m -= 1;
  return Math.max(m, 0);
}

/** meses trabalhados no ano corrente para 13º (conta mês se >= 15 dias) */
function mesesNoAnoCorrente(dDes, dAdm){
  const ano = dDes.getFullYear();
  const inicio = new Date(Math.max(new Date(ano,0,1), new Date(dAdm)));
  let meses = 0;
  for (let m=0; m<12; m++){
    const iniMes = new Date(ano, m, 1);
    const fimMes = new Date(ano, m+1, 0);
    if (fimMes < inicio || iniMes > dDes) continue;
    // dias trabalhados no mês
    const ini = new Date(Math.max(iniMes, inicio));
    const fim = new Date(Math.min(fimMes, dDes));
    const dias = (fim - ini)/(1000*60*60*24) + 1;
    if (dias >= 15) meses++;
  }
  return meses;
}

/** meses do período aquisitivo atual para férias proporcionais */
function mesesDoPeriodoAquisitivoAtual(dAdm, dDes){
  // pega início do período aquisitivo atual (aniversário de admissão mais recente)
  const base = new Date(dAdm);
  let inicio = new Date(dDes.getFullYear(), dAdm.getMonth(), dAdm.getDate());
  if (inicio > dDes) inicio = new Date(dDes.getFullYear()-1, dAdm.getMonth(), dAdm.getDate());

  // conta meses completos entre "inicio" e "dDes" (arredonda mês com ≥ 15 dias)
  let meses = 0;
  let cur = new Date(inicio);
  for (let i=0;i<12;i++){
    const iniMes = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate());
    const prox = new Date(cur.getFullYear(), cur.getMonth()+1, cur.getDate());
    if (iniMes > dDes) break;
    const fimIntervalo = new Date(Math.min(+prox-1, +dDes));
    const dias = (fimIntervalo - iniMes)/(1000*60*60*24) + 1;
    if (dias >= 15) meses++;
    cur = prox;
  }
  return Math.min(meses, 12);
}

function pushRow(arr, nome, valor, obs=''){
  arr.push({ nome, valor: Number(valor||0), obs });
}

function renderTabela(rows, total){
  const tb = byId('tbody');
  tb.innerHTML = '';
  rows.forEach(r=>{
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${r.nome}</td>
      <td>${brl(r.valor)}</td>
      <td class="muted">${r.obs || ''}</td>
    `;
    tb.appendChild(tr);
  });
  byId('total').textContent = brl(total);
}
