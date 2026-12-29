import { Producto } from '../../shared/inventario.models';
import { RecibirComponent } from './recibir.component';

describe('Llegó mercancía sin código (spec 153)', () => {
  const producto = (id: string, nombre: string, codigo_barras = ''): Producto =>
    ({ id, nombre, codigo_barras, categoria: 'accesorio', stock_actual: 3, stock_minimo: 1, activo: true }) as Producto;
  let revisa: jasmine.Spy;
  let c: RecibirComponent;

  beforeEach(() => {
    revisa = jasmine.createSpy('revisa');
    c = new RecibirComponent({} as never, {} as never, { revisa } as never, {} as never, {} as never);
    c.productos = [producto('b', 'Plato doble', '7501234567890'), producto('a', 'Arnés mediano')];
  });

  it('enseña el catálogo por nombre y agrega sin código', () => {
    c.verLista();
    expect(c.sugeridos.map((p) => p.id)).toEqual(['a', 'b']);
    c.agregar(c.sugeridos[0]);
    expect(c.lineas.map((l) => l.clave)).toEqual(['a']);
    expect(c.viendoLista).toBeFalse();
  });

  it('da de alta un producto nuevo sin código', () => {
    c.abrirNuevo();
    c.nuevoNombre = 'Hueso de nylon';
    c.agregarNuevo();
    expect(c.lineas[0].nuevo).toEqual({ nombre: 'Hueso de nylon', categoria: 'medicamento', codigo: '' });
    expect(c.noEsta).toBeFalse();
  });

  it('no arrastra el código ni el nombre de una búsqueda anterior', () => {
    c.agregarCodigo('7509999999999');
    expect(c.origenNuevo).toBe('codigo');
    expect(c.nuevoCodigo).toBe('7509999999999');
    c.abrirNuevo();
    expect([c.nuevoCodigo, c.nuevoNombre]).toEqual(['', '']);
  });

  it('avisa si el código escrito ya es de otro producto', () => {
    c.abrirNuevo();
    c.nuevoNombre = 'Otro plato';
    c.nuevoCodigo = '7501234567890';
    c.agregarNuevo();
    expect(c.lineas.length).toBe(0);
    expect(revisa.calls.mostRecent().args[0]).toContain('Plato doble');
  });
});
