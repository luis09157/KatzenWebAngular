import test from 'node:test';
import assert from 'node:assert/strict';
import { armarMigracion, destinoDe, planDeFila, rutasNoPermitidas } from './migracion.lib.mjs';

const f = (codigo, descripcion, dept, extra = {}) => ({
  codigo,
  descripcion,
  dept,
  departamento: '',
  pcosto: 0,
  pventa: 100,
  existencia: -1,
  componentes: '',
  ...extra,
});
const correr = (filas, web = {}, importados = []) =>
  armarMigracion(filas, web, importados, { ahora: 'T', nuevoId: (t, c) => `${t}-${c}` });
const P = 'Katzen/Inventario/Productos';
const S = 'Katzen/ServiciosClinica';

test('cada renglón va a su lugar', () => {
  assert.equal(destinoDe(f('SD01', 'Servicio A Domicilio', 2)), 'servicio');
  assert.equal(destinoDe(f('B1', '1-Baño', 7)), 'peluqueria');
  assert.equal(destinoDe(f('KTZ009', 'Pensión', 2)), 'pension');
  assert.equal(destinoDe(f('V002', 'Vacuna Rabia', 2, { existencia: 4 })), 'vacuna');
  assert.equal(destinoDe(f('VAC001', 'Paquete', 8, { componentes: 'V002=1' })), 'paquete');
  assert.equal(destinoDe(f('X1', 'MI Gasas', 15, { existencia: 4 })), 'insumo');
  assert.equal(destinoDe(f('X2', 'UI Mesa', 14, { existencia: 1 })), 'equipo');
  assert.equal(destinoDe(f('A1', 'Croquetas', 3, { existencia: 1 })), 'producto');
});

test('domicilio se crea como servicio, pide el monto y sale de Inventario', () => {
  const p = { d: { pdvCodigo: 'SD01', nombre: 'Servicio A Domicilio', activo: true } };
  const { updates } = correr([f('SD01', 'Servicio A Domicilio', 2)], { productos: p });
  const s = updates[`${S}/servicio-SD01`];
  assert.equal(s.precio_venta, 0);
  assert.equal(s.esDomicilio, true);
  assert.equal(updates[`${P}/d/activo`], false);
});

test('servicio con costo lleva su costo; una prueba con kit también se cuenta', () => {
  const { updates } = correr([f('EXAM008', 'SNAP 4Dx', 2, { pcosto: 368.49, pventa: 700, existencia: 2 })]);
  assert.equal(updates[`${S}/servicio-EXAM008`].precio_costo, 368.49);
  const kit = updates[`${P}/producto-EXAM008`];
  assert.equal(kit.stock_actual, 2);
  assert.equal(kit.precio_venta, 0);
  assert.equal(kit.visiblePos, false);
});

test('precio importado se corrige y el puesto a mano se respeta', () => {
  const productos = {
    a: { pdvCodigo: 'A', nombre: 'A', precio_venta: 116, stock_actual: 1, activo: true },
    b: { pdvCodigo: 'B', nombre: 'B', precio_venta: 150, stock_actual: 1, activo: true },
  };
  const imp = ['A', 'B'].map((c) => ({ pdvCodigo: c, nombre: c, precio_venta: 116 }));
  const filas = ['A', 'B'].map((c) => f(c, c, 5, { existencia: 1 }));
  const { updates, renglones } = correr(filas, { productos }, imp);
  assert.equal(updates[`${P}/a/precio_venta`], 100);
  assert.equal(updates[`${P}/b/precio_venta`], undefined);
  assert.match(renglones[1].avisos[0], /a mano/);
});

test('después de migrar no pisa la existencia movida en la web ni revive lo borrado', () => {
  const productos = {
    a: { pdvCodigo: 'A', nombre: 'A', precio_venta: 100, stock_actual: 3, activo: true, pdvPrecio: 100 },
    b: { pdvCodigo: 'B', nombre: 'B', precio_venta: 100, stock_actual: 3, activo: false },
  };
  const movimientos = { m: { producto_id: 'a', tipo: 'salida', created_at: '2026-12-20T00:00:00Z' } };
  const filas = ['A', 'B'].map((c) => f(c, c, 5, { existencia: 9 }));
  const { updates } = correr(filas, { productos, movimientos });
  assert.equal(updates[`${P}/a/stock_actual`], undefined);
  assert.equal(
    Object.keys(updates).some((k) => k.startsWith(`${P}/b`)),
    false
  );
});

test('insumo oculto por la importación vuelve sin venderse; lo repetido no se crea', () => {
  const productos = {
    i: { pdvCodigo: 'I', nombre: 'MI Gasas', precio_venta: 50, stock_actual: 9, activo: false, visiblePos: false },
  };
  const { updates } = correr([f('I', 'MI Gasas', 15, { existencia: 9 }), f('VAC012', 'Repetido', 2)], { productos });
  assert.equal(updates[`${P}/i/activo`], true);
  assert.equal(updates[`${P}/i/precio_venta`], 0);
  assert.equal(updates[`${S}/servicio-VAC012`], undefined);
});

test('correr dos veces no cambia nada la segunda', () => {
  const filas = [
    f('A', 'A', 5, { existencia: 3 }),
    f('KTZ001', 'Consulta', 2, { pventa: 200 }),
    f('G001', 'Corte De Uñas', 7),
  ];
  const uno = correr(filas).updates;
  const web = { productos: {}, servicios: {}, movimientos: {} };
  for (const [r, v] of Object.entries(uno)) {
    if (r.startsWith(P)) web.productos[v.id] = v;
    else if (r.startsWith(S)) web.servicios[v.id] = v;
    else web.movimientos[v.id] = v;
  }
  assert.deepEqual(correr(filas, web).updates, {});
});

test('furacine suelta, sin existencia, sigue siendo producto', () => {
  assert.equal(planDeFila(f('F01', 'Furacine Jeringa', 12)).existencia, null);
});

test('Consulta usa el servicio que ya existe con otro nombre y respeta su precio; corrige el tipo mal importado', () => {
  const servicios = {
    c: { nombre: 'Consulta General', tipo: 'consulta', precio_venta: 250, activo: true },
    u: { nombre: 'Corte De Uñas', tipo: 'consulta', precio_venta: 116, activo: true },
    z: { nombre: 'Solo web', tipo: 'otro', precio_venta: 5, activo: true },
  };
  const { updates, serviciosSoloWeb } = correr(
    [f('KTZ001', 'Consulta', 2, { pventa: 200 }), f('G001', 'Corte De Uñas', 7)],
    { servicios },
    [{ pdvCodigo: 'KTZ001', nombre: 'Consulta', precio_venta: 232 }]
  );
  assert.equal(updates[`${S}/c/precio_venta`], undefined);
  assert.equal(updates[`${S}/servicio-KTZ001`], undefined);
  assert.equal(updates[`${S}/u/tipo`], 'procedimiento');
  assert.equal(updates[`${S}/u/precio_venta`], 0);
  assert.deepEqual(
    serviciosSoloWeb.map((x) => x.id),
    ['z']
  );
});

test('el día del cambio: sigue el precio nuevo de Eleventa, respeta el de la web y no revive un insumo borrado', () => {
  const base = { stock_actual: 1, precio_compra: 0, activo: true, visiblePos: true, pdvPrecio: 100 };
  const productos = {
    a: { ...base, pdvCodigo: 'A', nombre: 'A', precio_venta: 100 },
    b: { ...base, pdvCodigo: 'B', nombre: 'B', precio_venta: 116 },
    i: {
      pdvCodigo: 'I',
      nombre: 'MI Gasas',
      precio_venta: 0,
      stock_actual: 1,
      activo: false,
      visiblePos: false,
      pdvPrecio: 0,
    },
  };
  const imp = ['A', 'B'].map((c) => ({ pdvCodigo: c, nombre: c, precio_venta: 116 }));
  const filas = [
    ...['A', 'B'].map((c) => f(c, c, 5, { existencia: 1, pventa: 120 })),
    f('I', 'MI Gasas', 15, { existencia: 1 }),
  ];
  const { updates } = correr(filas, { productos }, imp);
  assert.equal(updates[`${P}/a/precio_venta`], 120);
  assert.equal(updates[`${P}/b/precio_venta`], undefined);
  assert.equal(updates[`${P}/i/activo`], undefined);
});

test('la primera vez manda Eleventa: pisa existencias y da de baja lo que ya no existe, sin salir de inventario', () => {
  const productos = {
    a: { pdvCodigo: 'A', nombre: 'A', precio_venta: 100, stock_actual: 3, activo: true },
    v: { pdvCodigo: 'VIEJO', nombre: 'Viejo', precio_venta: 100, stock_actual: 2, activo: true },
  };
  const servicios = {
    w: { nombre: 'Hecho en la web', tipo: 'otro', precio_venta: 5, activo: true },
    o: { nombre: 'Anticipo', tipo: 'otro', precio_venta: 5, activo: true },
  };
  const movimientos = { m: { producto_id: 'a', tipo: 'salida', created_at: '2026-10-02T00:00:00Z' } };
  const { updates } = correr([f('A', 'A', 5, { existencia: 9 })], { productos, servicios, movimientos }, [
    { pdvCodigo: 'X', nombre: 'Anticipo', precio_venta: 5 },
  ]);
  assert.equal(updates[`${P}/a/stock_actual`], 9);
  assert.equal(updates[`${P}/v/activo`], false);
  assert.equal(updates[`${S}/o/activo`], false);
  assert.equal(updates[`${S}/w/activo`], undefined);
  assert.deepEqual(rutasNoPermitidas(updates), []);
  assert.deepEqual(rutasNoPermitidas({ 'Katzen/Cliente/x': null }), ['Katzen/Cliente/x']);
});

test('migración final: reemplaza la existencia aunque se haya vendido en la prueba', () => {
  const productos = {
    a: { pdvCodigo: 'A', nombre: 'A', precio_venta: 100, stock_actual: 3, activo: true, pdvPrecio: 100 },
  };
  const movimientos = { m: { producto_id: 'a', tipo: 'salida', created_at: '2026-12-30T00:00:00Z' } };
  const opciones = { ahora: 'T', nuevoId: (t, c) => t + c, reemplazarExistencias: true };
  const { updates } = armarMigracion([f('A', 'A', 5, { existencia: 9 })], { productos, movimientos }, [], opciones);
  assert.equal(updates[`${P}/a/stock_actual`], 9);
});

test('corrige la categoría importada y respeta la que se cambió en la web', () => {
  const base = { precio_venta: 100, stock_actual: 1, activo: true };
  const productos = {
    a: { ...base, pdvCodigo: 'A', nombre: 'Bravecto', categoria: 'accesorio' },
    b: { ...base, pdvCodigo: 'B', nombre: 'Yummy Queso', categoria: 'accesorio' },
    c: { ...base, pdvCodigo: 'C', nombre: 'Shampoo Coco', categoria: 'medicamento' },
  };
  const imp = ['A', 'B', 'C'].map((c) => ({ pdvCodigo: c, nombre: c, precio_venta: 116, categoria: 'accesorio' }));
  const filas = [f('A', 'Bravecto', 12), f('B', 'Yummy Queso', 5), f('C', 'Shampoo Coco', 5)];
  const { updates } = correr(filas, { productos }, imp);
  assert.equal(updates[`${P}/a/categoria`], 'medicamento');
  assert.equal(updates[`${P}/b/categoria`], 'alimento');
  assert.equal(updates[`${P}/c/categoria`], undefined);
});

test('el equipo va a Mobiliario y equipo una sola vez', () => {
  const E = 'Katzen/Finanzas/Equipo';
  const filas = [f('S1', 'UI Secadora Grande', 14, { existencia: 2, pcosto: 900 })];
  const { updates } = correr(filas);
  const x = updates[`${E}/equipo-S1`];
  assert.deepEqual([x.nombre, x.tipo, x.piezas, x.costo], ['Secadora Grande', 'peluqueria', 2, 900]);
  assert.deepEqual(rutasNoPermitidas(updates), []);
  assert.deepEqual(correr(filas, { equipo: { e: { ...x, piezas: 1 } } }).updates, {});
});

test('lo marcado de uso interno en la web se queda como insumo aunque Eleventa lo venda', () => {
  const productos = {
    z: { pdvCodigo: 'Z', nombre: 'Fragancia', precio_venta: 0, stock_actual: 1, activo: true, visiblePos: false, usoInterno: true },
  };
  const { updates } = correr([f('Z', 'Fragancia', 7 + 2, { existencia: 1, pventa: 95 })], { productos });
  assert.notEqual(updates[`${P}/z/visiblePos`], true);
  assert.ok(!(updates[`${P}/z/precio_venta`] > 0));
});
