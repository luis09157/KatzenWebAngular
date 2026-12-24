import { Producto } from '../../shared/inventario.models';
import {
  OPCIONES_IMPORT_DEFAULT,
  encontrarEncabezado,
  filasPlantillaConCatalogo,
  leerCategoria,
  leerFecha,
  leerNumero,
  leerUnidad,
  mapearEncabezados,
  planearImportacion,
} from './importar-inventario.util';
import { columnaDeReferencia, detectarSeparador, fechaDeSerieExcel, leerTextoSeparado } from './tabla-archivo.util';

const prod = (id: string, extra: Partial<Producto> = {}): Producto =>
  ({
    id,
    codigo_barras: `C-${id}`,
    nombre: `Producto ${id}`,
    categoria: 'alimento',
    stock_actual: 5,
    precio_venta: 100,
    precio_compra: 60,
    activo: true,
    ...extra,
  }) as Producto;

describe('Importar inventario: leer archivo (spec 133)', () => {
  it('detecta coma, punto y coma y tabulador', () => {
    expect(detectarSeparador('a,b,c\n1,2,3')).toBe(',');
    expect(detectarSeparador('a;b;c\n1;2;3')).toBe(';');
    expect(detectarSeparador('a\tb\tc')).toBe('\t');
    expect(detectarSeparador('"precio, venta";b;c')).toBe(';');
  });

  it('respeta comillas, comillas dobles y saltos de línea dentro de una celda', () => {
    const t = leerTextoSeparado('Nombre,Precio\r\n"Croqueta, 2 kg",289\n"Dice ""hola""",10\n"dos\nlíneas",5\n');
    expect(t).toEqual([
      ['Nombre', 'Precio'],
      ['Croqueta, 2 kg', '289'],
      ['Dice "hola"', '10'],
      ['dos\nlíneas', '5'],
    ]);
  });

  it('quita el BOM de Excel y las filas vacías del final', () => {
    expect(leerTextoSeparado('\uFEFFNombre;Existencia\nA;1\n;\n\n')).toEqual([
      ['Nombre', 'Existencia'],
      ['A', '1'],
    ]);
  });

  it('columnas y fechas de Excel', () => {
    expect(columnaDeReferencia('A1')).toBe(0);
    expect(columnaDeReferencia('Z9')).toBe(25);
    expect(columnaDeReferencia('AB3')).toBe(27);
    expect(fechaDeSerieExcel(46752)).toBe('2027-12-31');
    expect(fechaDeSerieExcel(-3)).toBe('');
  });
});

describe('Importar inventario: entender celdas (spec 133)', () => {
  it('números con signo de pesos, miles y decimales de los dos estilos', () => {
    expect(leerNumero('$1,234.50')).toBe(1234.5);
    expect(leerNumero('1.234,50')).toBe(1234.5);
    expect(leerNumero('12,5')).toBe(12.5);
    expect(leerNumero('1,234')).toBe(1234);
    expect(leerNumero('1,234,567')).toBe(1234567);
    expect(leerNumero('12 pzas')).toBe(12);
    expect(leerNumero('  ')).toBeNull();
    expect(leerNumero('doce')).toEqual(NaN);
    expect(leerNumero('-3')).toBe(-3);
  });

  it('categorías y unidades en palabras comunes', () => {
    expect(leerCategoria('MEDICAMENTOS')).toBe('medicamento');
    expect(leerCategoria('Croquetas')).toBe('alimento');
    expect(leerCategoria('Estética')).toBe('peluqueria');
    expect(leerCategoria('otros')).toBe('accesorio');
    expect(leerCategoria('alimento para gato')).toBe('alimento');
    expect(leerCategoria('xyz')).toBeNull();
    expect(leerUnidad('Pzas')).toBe('unidad');
    expect(leerUnidad('ML')).toBe('ml');
    expect(leerUnidad('cosa')).toBeNull();
  });

  it('fechas de caducidad', () => {
    expect(leerFecha('31/12/2027')).toBe('2027-12-31');
    expect(leerFecha('2027-12-31')).toBe('2027-12-31');
    expect(leerFecha('12/2027')).toBe('2027-12-31');
    expect(leerFecha('02/2028')).toBe('2028-02-29');
    expect(leerFecha('31/02/2027')).toBeNull();
    expect(leerFecha('46752')).toBe('2027-12-31');
    expect(leerFecha('pronto')).toBeNull();
  });

  it('reconoce encabezados con acentos, mayúsculas y nombres distintos', () => {
    expect(mapearEncabezados(['Código de barras', 'Descripción', 'Departamento', 'P. Venta', 'Costo', 'Cantidad'])).toEqual({
      codigo: 0,
      nombre: 1,
      categoria: 2,
      precio_venta: 3,
      precio_compra: 4,
      existencia: 5,
    });
  });

  it('«Contado» gana a «Existencia en sistema» (plantilla)', () => {
    const m = mapearEncabezados(['Código', 'Nombre', 'Existencia en sistema', 'Contado']);
    expect(m.existencia).toBe(3);
  });

  it('encuentra el encabezado aunque haya un título arriba', () => {
    const enc = encontrarEncabezado([['Inventario diciembre'], [], ['Nombre', 'Existencia'], ['A', '1']]);
    expect(enc?.fila).toBe(2);
  });
});

describe('Importar inventario: plan (spec 133)', () => {
  const catalogo = [
    prod('p1', { codigo_barras: '7501', nombre: 'Croqueta adulto', stock_actual: 10 }),
    prod('p2', { codigo_barras: 'KTZ-9', pdvCodigo: 'ELE-9', nombre: 'Shampoo avena', stock_actual: 3 }),
    prod('p3', { codigo_barras: '', nombre: 'Collar rojo', stock_actual: 0 }),
    prod('p4', { nombre: 'Duplicado' }),
    prod('p5', { nombre: 'Duplicado' }),
    prod('p6', { codigo_barras: '999', nombre: 'Oculto', activo: false, stock_actual: 1 }),
  ];
  const plan = (filas: string[][], opciones = OPCIONES_IMPORT_DEFAULT) => planearImportacion(filas, catalogo, opciones);

  it('sin encabezado reconocible da un error claro', () => {
    const p = plan([['a', 'b'], ['1', '2']]);
    expect(p.error).toContain('encabezados');
    expect(p.filas.length).toBe(0);
  });

  it('archivo solo con encabezados', () => {
    expect(plan([['Nombre', 'Existencia']]).error).toContain('no trae productos');
  });

  it('existente por código: cambia la existencia al número contado', () => {
    const p = plan([['Código', 'Existencia'], ['7501', '12']]);
    expect(p.filas[0]).toEqual(jasmine.objectContaining({ accion: 'actualizar', productoId: 'p1', existencia: 12, existenciaAnterior: 10 }));
    expect(p.filas[0].cambios).toEqual(['Existencia 10 → 12']);
    expect(p.resumen).toEqual({ crear: 0, actualizar: 1, sinCambios: 0, errores: 0, piezasNuevas: 2 });
  });

  it('encuentra por el código de Eleventa y sin importar espacios ni mayúsculas', () => {
    const p = plan([['Clave', 'Cantidad'], [' ele-9 ', '3']]);
    expect(p.filas[0].productoId).toBe('p2');
    expect(p.filas[0].accion).toBe('sin_cambios');
  });

  it('existente por nombre (sin código) avisa cómo lo encontró', () => {
    const p = plan([['Producto', 'Stock'], ['collar ROJO', '4']]);
    expect(p.filas[0].productoId).toBe('p3');
    expect(p.filas[0].avisos.join()).toContain('por nombre');
  });

  it('nombre repetido en el sistema: pide el código', () => {
    const p = plan([['Nombre', 'Existencia'], ['Duplicado', '4']]);
    expect(p.filas[0].accion).toBe('error');
    expect(p.filas[0].errores[0]).toContain('2 productos');
  });

  it('mismo nombre pero otro código: no adivina', () => {
    const p = plan([['Código', 'Nombre', 'Precio', 'Existencia'], ['111', 'Croqueta adulto', '100', '1']]);
    expect(p.filas[0].accion).toBe('error');
    expect(p.filas[0].errores[0]).toContain('7501');
  });

  it('celda de existencia vacía no toca la existencia', () => {
    const p = plan([['Código', 'Existencia'], ['7501', '']]);
    expect(p.filas[0].accion).toBe('sin_cambios');
    expect(p.filas[0].existencia).toBeNull();
  });

  it('existencia en cero sí cuenta (se acabó)', () => {
    const p = plan([['Código', 'Existencia'], ['7501', '0']]);
    expect(p.filas[0].accion).toBe('actualizar');
    expect(p.filas[0].existencia).toBe(0);
  });

  it('existencia negativa, con letras o enorme es error', () => {
    const p = plan([['Código', 'Existencia'], ['7501', '-1'], ['KTZ-9', 'muchos'], ['', '']]);
    expect(p.filas.length).toBe(2);
    expect(p.filas.every((f) => f.accion === 'error')).toBeTrue();
    expect(plan([['Código', 'Existencia'], ['7501', '99999999']]).filas[0].accion).toBe('error');
  });

  it('producto nuevo: completa categoría y avisa lo que no reconoce', () => {
    const p = plan([
      ['Código', 'Nombre', 'Categoría', 'Precio', 'Costo', 'Existencia', 'Unidad', 'Caducidad'],
      ['', 'Pipeta gato', 'cosa rara', '$150', '90', '7', 'pzas', 'mañana'],
    ]);
    const f = p.filas[0];
    expect(f.accion).toBe('crear');
    expect(f.nuevo).toEqual(jasmine.objectContaining({ nombre: 'Pipeta gato', categoria: 'accesorio', precio_venta: 150, precio_compra: 90, unidad: 'unidad', caducidad: null }));
    expect(f.avisos.join(' ')).toContain('no reconocida');
    expect(f.avisos.join(' ')).toContain('Caducidad');
    expect(f.avisos.join(' ')).toContain('uno interno');
    expect(p.resumen.piezasNuevas).toBe(7);
  });

  it('producto nuevo sin precio, con costo mayor o con nombre corto es error', () => {
    const p = plan([
      ['Nombre', 'Precio', 'Costo', 'Existencia'],
      ['Sin precio', '', '', '1'],
      ['Caro', '100', '120', '1'],
      ['Ab', '10', '', '1'],
    ]);
    expect(p.filas.map((f) => f.accion)).toEqual(['error', 'error', 'error']);
    expect(p.filas[0].errores[0]).toContain('precio de venta');
    expect(p.filas[1].errores[0]).toContain('costo');
    expect(p.filas[2].errores[0]).toContain('3 letras');
  });

  it('código que no existe y sin nombre: pide el nombre', () => {
    const p = plan([['Código', 'Existencia'], ['NOEXISTE', '3']]);
    expect(p.filas[0].errores[0]).toContain('escribe su nombre');
  });

  it('repetido en el archivo: suma lo contado en la primera fila', () => {
    const p = plan([['Código', 'Existencia'], ['7501', '4'], ['7501', '3'], ['7501', '']]);
    expect(p.filas[0].existencia).toBe(7);
    expect(p.filas[0].accion).toBe('actualizar');
    expect(p.filas[1].accion).toBe('sin_cambios');
    expect(p.filas[1].avisos[0]).toContain('fila 2');
    expect(p.filas[2].accion).toBe('sin_cambios');
    expect(p.resumen.actualizar).toBe(1);
  });

  it('repetido sin sumar: la segunda fila es error', () => {
    const p = plan([['Código', 'Existencia'], ['7501', '4'], ['7501', '3']], { ...OPCIONES_IMPORT_DEFAULT, sumarRepetidos: false });
    expect(p.filas[1].accion).toBe('error');
  });

  it('productos nuevos repetidos por nombre también se suman', () => {
    const p = plan([['Nombre', 'Precio', 'Existencia'], ['Hueso grande', '50', '2'], ['hueso  GRANDE', '50', '5']]);
    expect(p.filas[0].accion).toBe('crear');
    expect(p.filas[0].existencia).toBe(7);
    expect(p.resumen.crear).toBe(1);
  });

  it('precios solo cambian si se pide', () => {
    const filas = [['Código', 'Precio', 'Costo'], ['7501', '120', '60']];
    expect(plan(filas).filas[0].accion).toBe('sin_cambios');
    const p = plan(filas, { ...OPCIONES_IMPORT_DEFAULT, actualizarPrecios: true });
    expect(p.filas[0].accion).toBe('actualizar');
    expect(p.filas[0].precios).toEqual({ precio_venta: 120 });
    expect(p.filas[0].cambios).toEqual(['Precio → $120']);
  });

  it('precio nuevo menor que el costo actual es error', () => {
    const p = plan([['Código', 'Precio'], ['7501', '50']], { ...OPCIONES_IMPORT_DEFAULT, actualizarPrecios: true });
    expect(p.filas[0].accion).toBe('error');
  });

  it('producto oculto: se encuentra (no se duplica) y se avisa', () => {
    const p = plan([['Código', 'Existencia'], ['999', '4']]);
    expect(p.filas[0].productoId).toBe('p6');
    expect(p.filas[0].avisos.join()).toContain('oculto');
  });

  it('columnas desconocidas se listan como ignoradas', () => {
    const p = plan([['Código', 'Existencia', 'Notas'], ['7501', '1']]);
    expect(p.ignoradas).toEqual(['Notas']);
  });

  it('volver a importar lo mismo ya no cambia nada', () => {
    const despues = catalogo.map((x) => (x.id === 'p1' ? { ...x, stock_actual: 12 } : x));
    const p = planearImportacion([['Código', 'Existencia'], ['7501', '12']], despues);
    expect(p.filas[0].accion).toBe('sin_cambios');
  });

  it('número de fila igual al de Excel', () => {
    const p = plan([['Título'], ['Código', 'Existencia'], ['7501', '1'], [], ['KTZ-9', '1']]);
    expect(p.filas.map((f) => f.fila)).toEqual([3, 5]);
  });

  it('plantilla con catálogo: sin ocultos y ordenada por nombre', () => {
    const filas = filasPlantillaConCatalogo(catalogo);
    expect(filas.length).toBe(5);
    expect(filas[0][1]).toBe('Collar rojo');
    expect(filas.some((f) => f[1] === 'Oculto')).toBeFalse();
  });

  it('aguanta 3,000 filas rápido', () => {
    const grande = [['Nombre', 'Precio', 'Existencia'], ...Array.from({ length: 3000 }, (_, i) => [`Producto nuevo ${i}`, '10', '1'])];
    const t0 = performance.now();
    const p = plan(grande);
    expect(p.resumen.crear).toBe(3000);
    expect(performance.now() - t0).toBeLessThan(2000);
  });
});

describe('Importar inventario: ubicación (spec 133)', () => {
  it('pone la ubicación a un producto que no tenía y no pisa la que ya tiene', () => {
    const cat = [
      { id: 'a', codigo_barras: '1', nombre: 'Uno', stock_actual: 1, precio_venta: 10, precio_compra: 1, ubicacion_almacen: '' },
      { id: 'b', codigo_barras: '2', nombre: 'Dos', stock_actual: 1, precio_venta: 10, precio_compra: 1, ubicacion_almacen: 'Anaquel B' },
    ] as any;
    const p = planearImportacion([['Código', 'Ubicación'], ['1', 'Anaquel A'], ['2', 'Otro']], cat);
    expect(p.filas[0].accion).toBe('actualizar');
    expect(p.filas[0].cambios).toEqual(['Ubicación → Anaquel A']);
    expect(p.filas[1].accion).toBe('sin_cambios');
  });

  it('el error de costo dice los montos', () => {
    const p = planearImportacion([['Nombre', 'Precio', 'Costo'], ['Antipulgas', '1', '250']], []);
    expect(p.filas[0].errores[0]).toBe('El costo ($250) debe ser menor que el precio de venta ($1).');
  });
});
