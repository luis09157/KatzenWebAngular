import { Producto } from '../../shared/inventario.models';
import {
  caducaPronto,
  caducidadAlRecibir,
  caducidadCorta,
  diasParaCaducar,
  esMercancia,
  etiquetaExistencia,
  filtrarAlmacen,
  leerCaducidad,
  pideCaducidad,
  textoListaPorPedir,
} from './almacen.util';

const HOY = new Date(2026, 11, 23, 20, 0);
const producto = (x: Partial<Producto>): Producto =>
  ({
    id: 'p',
    nombre: 'Croqueta',
    codigo_barras: '7501',
    categoria: 'alimento',
    stock_actual: 8,
    stock_minimo: 4,
    precio_venta: 320,
    activo: true,
    ...x,
  }) as Producto;

describe('almacen.util (Spec 146)', () => {
  it('lee la caducidad como viene en el empaque y usa el último día del mes', () => {
    expect(leerCaducidad('11/27')).toBe('2027-11-30');
    expect(leerCaducidad('2/2028')).toBe('2028-02-29');
    expect(leerCaducidad(' 02-2027 ')).toBe('2027-02-28');
    expect(leerCaducidad('1127')).toBe('2027-11-30');
    for (const mal of ['', '13/2027', '0/27', 'noviembre', '11/2', '2027']) expect(leerCaducidad(mal)).toBeNull();
  });

  it('conserva la fecha que caduca primero mientras quede producto', () => {
    expect(caducidadAlRecibir('2027-02-28', 3, '2027-11-30')).toBe('2027-02-28');
    expect(caducidadAlRecibir('2027-11-30', 3, '2027-02-28')).toBe('2027-02-28');
    expect(caducidadAlRecibir('2027-02-28', 0, '2027-11-30')).toBe('2027-11-30');
    expect(caducidadAlRecibir('2027-02-28', 3, null)).toBe('2027-02-28');
    expect(caducidadAlRecibir(null, 3, null)).toBeNull();
  });

  it('avisa lo que caduca pronto solo si queda existencia', () => {
    expect(diasParaCaducar(producto({ fecha_caducidad: '2026-12-31' }), HOY)).toBe(8);
    expect(diasParaCaducar(producto({ fecha_caducidad: '2026-12-23' }), HOY)).toBe(0);
    expect(caducaPronto(producto({ fecha_caducidad: '2026-12-31' }), HOY)).toBeTrue();
    expect(caducaPronto(producto({ fecha_caducidad: '2026-11-30' }), HOY)).toBeTrue();
    expect(caducaPronto(producto({ fecha_caducidad: '2027-11-30' }), HOY)).toBeFalse();
    expect(caducaPronto(producto({ fecha_caducidad: '2026-12-31', stock_actual: 0 }), HOY)).toBeFalse();
    expect(caducidadCorta('2027-02-28')).toBe('feb 2027');
  });

  it('pide caducidad en medicamentos y vacunas, y en lo que ya la traía', () => {
    expect(pideCaducidad({ categoria: 'vacuna' })).toBeTrue();
    expect(pideCaducidad({ categoria: 'accesorio' })).toBeFalse();
    expect(pideCaducidad({ categoria: 'accesorio', fecha_caducidad: '2027-02-28' })).toBeTrue();
  });

  it('no lista servicios, paquetes ni productos dados de baja', () => {
    expect(esMercancia(producto({}))).toBeTrue();
    expect(esMercancia(producto({ codigo_barras: 'BACO12' }))).toBeFalse();
    expect(esMercancia(producto({ esKit: true }))).toBeFalse();
    expect(esMercancia(producto({ activo: false }))).toBeFalse();
  });

  it('etiqueta y filtra por pedir, por caducar y sin precio', () => {
    const lista = [
      producto({ id: 'a' }),
      producto({ id: 'b', stock_actual: 3 }),
      producto({ id: 'c', stock_actual: 0 }),
      producto({ id: 'd', fecha_caducidad: '2027-01-31' }),
      producto({ id: 'e', precio_venta: 0, falta_precio: true }),
    ];
    const ids = (vista: 'pedir' | 'caduca' | 'precio') =>
      filtrarAlmacen(lista, vista, { texto: '', categoria: '' }, HOY).map((p) => p.id);
    expect(ids('pedir')).toEqual(['c', 'b']);
    expect(ids('caduca')).toEqual(['d']);
    expect(ids('precio')).toEqual(['e']);
    expect(lista.slice(0, 3).map((p) => etiquetaExistencia(p).texto)).toEqual(['Hay 8', 'Quedan 3, pedir', 'Se acabó']);
  });

  it('arma la lista por pedir sin costos', () => {
    const texto = textoListaPorPedir([producto({ stock_actual: 3, precio_compra: 77 }), producto({ stock_actual: 0 })]);
    expect(texto).toContain('• Croqueta: quedan 3');
    expect(texto).toContain('• Croqueta: se acabó');
    expect(texto).not.toContain('77');
  });
});
