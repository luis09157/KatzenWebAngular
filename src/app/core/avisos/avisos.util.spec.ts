import { ErrorDeDato, clasificarError } from './avisos.util';

describe('clasificarError (spec 139)', () => {
  it('un error de dato se muestra tal cual como «Revisa este dato»', () => {
    expect(clasificarError(new ErrorDeDato('Pon una cantidad mayor a cero'))).toEqual({
      tipo: 'revisa',
      titulo: 'Revisa este dato',
      mensaje: 'Pon una cantidad mayor a cero',
    });
    expect(clasificarError(new Error('Stock insuficiente. Disponible: 2, Solicitado: 5')).tipo).toBe('revisa');
    expect(clasificarError(new Error('Ya existe un producto con este código de barras')).tipo).toBe('revisa');
  });

  it('sin internet dice «Sin conexión», no «error»', () => {
    expect(clasificarError(new Error('cualquier cosa'), false).tipo).toBe('conexion');
    expect(clasificarError({ code: 'unavailable', message: 'Client is offline' }).tipo).toBe('conexion');
  });

  it('un permiso negado se explica como permiso', () => {
    const r = clasificarError({ code: 'PERMISSION_DENIED', message: 'permission_denied at /Katzen' });
    expect(r.titulo).toBe('Sin permiso');
  });

  it('lo demás es falla del sistema y aclara que no fue la usuaria', () => {
    const r = clasificarError(new TypeError('Cannot read properties of undefined'));
    expect(r.tipo).toBe('sistema');
    expect(r.mensaje).toContain('No fue un error tuyo');
  });
});
