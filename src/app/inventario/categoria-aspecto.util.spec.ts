import { aspectoCategoria } from './categoria-aspecto.util';

describe('Aspecto de la categoría (spec 152)', () => {
  it('reconoce lo importado en mayúsculas, plural o con acento', () => {
    expect(aspectoCategoria('MEDICAMENTOS')).toBe(aspectoCategoria('medicamento'));
    expect(aspectoCategoria('Peluquería')).toBe(aspectoCategoria('peluqueria'));
  });

  it('lo desconocido lleva un ícono neutro', () => {
    expect(aspectoCategoria('otros').icono).toBe('inventory_2');
    expect(aspectoCategoria(undefined).icono).toBe('inventory_2');
  });
});
