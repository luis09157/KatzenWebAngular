import {
  aUnidadDeUso,
  contenidoPorPresentacion,
  minimoCantidad,
  pasoCantidad,
  permiteDecimales,
  redondearCantidad,
  textoExistencia,
} from './inventario-unidades.util';

describe('inventario-unidades (spec 139)', () => {
  const amoxi = { unidad_medida: 'ml', unidad_compra: 'frasco', contenido_por_unidad: 100 };

  it('redondea sin errores de punto flotante', () => {
    expect(redondearCantidad(0.1 + 0.2)).toBe(0.3);
    expect(redondearCantidad(97.5 - 2.5)).toBe(95);
    expect(redondearCantidad(NaN)).toBe(0);
  });

  it('5 frascos de 100 ml entran como 500 ml; capturar en ml no multiplica', () => {
    expect(aUnidadDeUso(5, true, amoxi)).toBe(500);
    expect(aUnidadDeUso(2.5, false, amoxi)).toBe(2.5);
  });

  it('sin unidad de compra distinta el contenido es 1', () => {
    expect(contenidoPorPresentacion({ unidad_medida: 'pieza', unidad_compra: 'pieza', contenido_por_unidad: 10 })).toBe(1);
    expect(contenidoPorPresentacion({ unidad_medida: 'ml' })).toBe(1);
    expect(contenidoPorPresentacion({ unidad_medida: 'ml', unidad_compra: 'frasco', contenido_por_unidad: 0 })).toBe(1);
  });

  it('solo ml, g, kg, litro, tableta y dosis aceptan fracciones', () => {
    expect(permiteDecimales('ml')).toBeTrue();
    expect(permiteDecimales('tableta')).toBeTrue();
    expect(permiteDecimales('caja')).toBeFalse();
    expect(pasoCantidad('tableta')).toBe(0.5);
    expect(pasoCantidad('ml')).toBe(0.1);
    expect(pasoCantidad('caja')).toBe(1);
    expect(minimoCantidad('caja')).toBe(1);
    expect(minimoCantidad('ml')).toBeLessThan(0.01);
  });

  it('muestra la existencia en uso y en presentación', () => {
    expect(textoExistencia(500, amoxi)).toBe('500 ml · 5 frascos');
    expect(textoExistencia(250, amoxi)).toBe('250 ml · 2.5 frascos');
    expect(textoExistencia(1, { unidad_medida: 'caja' })).toBe('1 caja');
    expect(textoExistencia(3, { unidad_medida: 'tableta' })).toBe('3 tabletas');
  });
});
