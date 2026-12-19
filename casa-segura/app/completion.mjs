const count = (value) => Number.isFinite(value) && value > 0 ? value : 0;

export function summarizeCompletion(result) {
  const total = count(result.total);
  const si = count(result.si);
  const no = count(result.no);
  const noAplicables = count(result.nc);
  const noObservadas = count(result.noObservables);
  const otros = count(result.otros);
  const pendientes = count(result.pendientes);
  const evaluadas = si + no;
  const aplicables = Math.max(0, total - noAplicables);

  let completionStatus;
  const tocado = si + no + noAplicables + noObservadas + otros > 0;
  if (aplicables === 0) completionStatus = 'SIN_ITEMS_APLICABLES';
  else if (!tocado) completionStatus = 'SIN_EMPEZAR';
  else if (noObservadas > 0) completionStatus = 'REQUIERE_VERIFICACION';
  else if (pendientes > 0) completionStatus = 'INCOMPLETO';
  else if (otros > 0) completionStatus = 'REQUIERE_REVISION';
  else completionStatus = 'COMPLETO';

  let riskStatus;
  if (result.cciVeto) riskStatus = 'CRITICO';
  else if (aplicables === 0) riskStatus = 'SIN_ITEMS_APLICABLES';
  else if (completionStatus === 'SIN_EMPEZAR') riskStatus = 'SIN_EMPEZAR';
  else if (completionStatus === 'REQUIERE_VERIFICACION') riskStatus = 'REQUIERE_VERIFICACION';
  else if (completionStatus === 'INCOMPLETO') riskStatus = 'INCOMPLETO';
  else if (completionStatus === 'REQUIERE_REVISION') riskStatus = 'REQUIERE_REVISION';
  else if (evaluadas > 0) riskStatus = result.estado;
  else riskStatus = 'SIN_EVALUAR';

  const completionLabels = {
    SIN_ITEMS_APLICABLES: 'Sin ítems aplicables',
    SIN_EMPEZAR: 'Sin empezar',
    REQUIERE_VERIFICACION: 'Requiere verificación',
    INCOMPLETO: 'Incompleto',
    REQUIERE_REVISION: 'Revisión requerida',
    COMPLETO: 'Completo',
  };
  return {
    total,
    aplicables,
    evaluadas,
    noAplicables,
    noObservadas,
    pendientes,
    otros,
    completionStatus,
    completionLabel: completionLabels[completionStatus],
    riskStatus,
  };
}