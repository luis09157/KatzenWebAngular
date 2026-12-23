import { cambiosParaEditar } from './rtdb-editar.util';

/** Simula `update` de RTDB: fusiona y borra las claves que llegan en `null`. */
function aplicarUpdate(guardado: Record<string, unknown>, cambios: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...guardado };
  for (const [k, v] of Object.entries(cambios)) {
    if (v === null) delete out[k];
    else out[k] = v;
  }
  return out;
}

describe('cambiosParaEditar (spec 120)', () => {
  it('editar un cliente conserva portal, saldo y fecha de registro', () => {
    const guardado = {
      id: 'c1',
      nombre: 'Ana',
      telefono: '8111111111',
      activo: true,
      fecha_registro: '2026-01-05 10:00:00',
      authUid: 'uid-portal',
      portalActivo: true,
      portalEmail: 'ana@correo.com',
      saldoPendiente: 350,
    };
    const formulario = { id: 'c1', nombre: 'Ana María', telefono: '8122222222', colonia: 'Centro' };

    const despues = aplicarUpdate(guardado, cambiosParaEditar(formulario));

    expect(despues['nombre']).toBe('Ana María');
    expect(despues['telefono']).toBe('8122222222');
    expect(despues['colonia']).toBe('Centro');
    expect(despues['authUid']).toBe('uid-portal');
    expect(despues['portalActivo']).toBeTrue();
    expect(despues['portalEmail']).toBe('ana@correo.com');
    expect(despues['saldoPendiente']).toBe(350);
    expect(despues['activo']).toBeTrue();
    expect(despues['fecha_registro']).toBe('2026-01-05 10:00:00');
  });

  it('editar una cita conserva el aviso enviado y la liga con el cobro', () => {
    const guardado = {
      id: 'k1',
      motivo: 'Consulta',
      estado: 'confirmada',
      activo: true,
      avisoEnviadoEn: '2026-11-15T16:00:00.000Z',
      cajaMovimientoId: 'mov9',
      cobrada: true,
      visitaId: 'v3',
    };
    const formulario = { id: 'k1', motivo: 'Consulta y vacuna', estado: 'confirmada', notas: 'Trae cartilla' };

    const despues = aplicarUpdate(guardado, cambiosParaEditar(formulario, ['domicilio', 'motivo_cancelacion']));

    expect(despues['motivo']).toBe('Consulta y vacuna');
    expect(despues['notas']).toBe('Trae cartilla');
    expect(despues['avisoEnviadoEn']).toBe('2026-11-15T16:00:00.000Z');
    expect(despues['cajaMovimientoId']).toBe('mov9');
    expect(despues['cobrada']).toBeTrue();
    expect(despues['visitaId']).toBe('v3');
    expect(despues['activo']).toBeTrue();
  });

  it('un campo que el formulario quita se borra (cita que deja de ser a domicilio o de estar cancelada)', () => {
    const guardado = { id: 'k2', estado: 'cancelada', motivo_cancelacion: 'No vino', domicilio: { km: 4, total: 120 } };
    const formulario = { id: 'k2', estado: 'pendiente' };

    const cambios = cambiosParaEditar(formulario, ['domicilio', 'motivo_cancelacion']);
    const despues = aplicarUpdate(guardado, cambios);

    expect(cambios['domicilio']).toBeNull();
    expect(cambios['motivo_cancelacion']).toBeNull();
    expect('domicilio' in despues).toBeFalse();
    expect('motivo_cancelacion' in despues).toBeFalse();
    expect(despues['estado']).toBe('pendiente');
  });

  it('un campo que el formulario sí manda no se pisa con null', () => {
    const dom = { km: 6, total: 150 };
    const cambios = cambiosParaEditar({ id: 'k3', domicilio: dom, motivo_cancelacion: 'Reagenda' }, [
      'domicilio',
      'motivo_cancelacion',
    ]);
    expect(cambios['domicilio']).toEqual(dom);
    expect(cambios['motivo_cancelacion']).toBe('Reagenda');
  });

  it('quita undefined (RTDB lo rechaza), conserva vacío, cero y false, y no modifica el payload original', () => {
    const payload: Record<string, unknown> = { a: undefined, b: '', c: 0, d: false };
    const cambios = cambiosParaEditar(payload, ['x']);
    expect('a' in cambios).toBeFalse();
    expect(cambios['b']).toBe('');
    expect(cambios['c']).toBe(0);
    expect(cambios['d']).toBeFalse();
    expect('x' in payload).toBeFalse();
  });
});
