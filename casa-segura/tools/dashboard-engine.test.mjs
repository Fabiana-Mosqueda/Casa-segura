import { describe, expect, it } from 'vitest';
import { calculateFictionalCase, evaluateWorkbookFixtureWithExcel, isExcelAvailable, verifyDashboardWorkbook, verifyExcelEngineCase, verifyResponseCellMappings } from './verify-dashboard-engine.mjs';

describe('Dashboard Excel y motor ICS', () => {
  it('reproduce el caso ficticio con el mismo resultado que el motor', async () => {
    const { motor, dashboard } = calculateFictionalCase();
    expect(motor.porAmbiente.Ingreso.ics).toBe(16.0);
    expect(motor.porAmbiente.Baños.ics).toBe(25.5);
    expect(dashboard).toEqual({ Ingreso: 16.0, Baños: 25.5 });
    await expect(verifyExcelEngineCase()).resolves.toEqual({ Ingreso: 16.0, Baños: 25.5 });
  });

  it('mantiene las fórmulas enlazadas a BC-ICS, MV y a las nuevas métricas', async () => {
    const formulas = await verifyDashboardWorkbook();
    expect(formulas.ics).toContain('ICS - Motor');
    expect(formulas.itemPB).toContain('BC-ICS');
    expect(formulas.itemMV).toContain('MAXIFS');
    expect(formulas.total).toContain('ABIERTO');
    expect(formulas.itemCounted).toContain('E206<>""');
    expect(formulas.itemResponse).toContain('IF');
  });

  it('verifica las 584 referencias Respuesta contra código y texto del catálogo', async () => {
    await expect(verifyResponseCellMappings()).resolves.toEqual({ checked: 584, living: 46, bathrooms: 142 });
  });

  it.skipIf(!isExcelAvailable())('calcula las fórmulas del workbook con el caso ficticio en Excel', async () => {
    await expect(evaluateWorkbookFixtureWithExcel()).resolves.toEqual({ blankTotal: 562, Ingreso: 16.0, Bathrooms: 25.5 });
  }, 120_000);
});
