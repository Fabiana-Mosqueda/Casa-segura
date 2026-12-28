import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = readFileSync(new URL('./CasaSeguraApp.jsx', import.meta.url), 'utf8');

describe('estado de recuperación de Casa Segura', () => {
  it('permite continuar desde el aviso inicial con recoveryBlocked en el ámbito de la app', () => {
    const appStart = source.indexOf('function CasaSeguraAppInner() {');
    const checklistStart = source.indexOf('function ChecklistAmbiente(');
    const declarationText = 'const [recoveryBlocked, setRecoveryBlocked] = useState(false);';
    const declaration = source.indexOf(declarationText);
    const recoverySetter = source.indexOf('setRecoveryBlocked(true)', appStart);
    const recoveryRender = source.indexOf('if (recoveryBlocked)', appStart);

    expect(appStart).toBeGreaterThan(checklistStart);
    expect(declaration).toBeGreaterThan(appStart);
    expect(source.indexOf(declarationText, declaration + declarationText.length)).toBe(-1);
    expect(recoverySetter).toBeGreaterThan(declaration);
    expect(recoveryRender).toBeGreaterThan(declaration);
  });
});
