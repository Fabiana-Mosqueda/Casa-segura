export function guidanceForItem(text, { luz = '' } = {}) {
  const value = String(text || '').toLocaleLowerCase('es-AR');
  if (value.includes('iluminación insuficiente')) {
    const message = luz === 'día'
      ? 'La observación de día no confirma la iluminación artificial nocturna. Si no pudiste verificarla de noche, registrá N/O para este ítem.'
      : luz === 'noche'
        ? 'Contexto de observación: noche. Registrá si la iluminación disponible permite el uso o la circulación previstos.'
        : luz === 'ambas'
          ? 'Contexto de observación: día y noche. Anotá en la nota si encontraste diferencias entre ambos momentos.'
          : 'Indicá en Datos de la visita si la observación fue de día, de noche o en ambos momentos. No infieras iluminación nocturna desde una visita diurna.';
    return { kind: 'lighting', message };
  }
  if (value.includes('detector de humo')) return { kind: 'smoke' };
  if (value.includes('plantas ornamentales tóxicas')) {
    return { kind: 'plants', message: 'Marcá Hay peligro solo si la planta fue identificada como tóxica y está al alcance. Si no pudiste identificarla, usá N/O y anotá la observación; sequedad o pelusas por sí solas no identifican toxicidad.' };
  }
  return null;
}

export function smokeDetectorRecommendation(details = {}, response = null) {
  const issue = response === 'No' || details.presencia === 'ausente' || details.estado === 'fuera-de-servicio' || details.funcionamiento === 'no-funciona';
  if (!issue) return null;
  return {
    titulo: 'Sugerencia preventiva (no es una obligación normativa automática)',
    prioridad: 'Prioridad preventiva: planificar la reparación o reposición de un detector ausente o fuera de servicio y registrar un plazo factible para el hogar.',
    alternativa: 'Si el presupuesto es limitado, consultar primero la reparación y comparar opciones compatibles con las indicaciones del fabricante o de personal idóneo; explorar asistencia local disponible. No elegir solo por precio.',
    normativa: 'La app no determina obligaciones legales. Confirmá los requisitos aplicables a la vivienda y jurisdicción antes de presentarlos como obligación.',
  };
}
