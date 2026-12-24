import {
  LimitadorErrores,
  agruparErrores,
  claveSegura,
  esErrorDeVersion,
  esRuido,
  etiquetaBoton,
  firmaError,
  leerClaveAccion,
  limpiarTexto,
  mensajeDeError,
  navegadorCorto,
  nombrePantalla,
  pantallaDeRuta,
  personasActivas,
  pilaCorta,
  sumarUso,
  ErrorDiagnostico,
} from './diagnostico.util';

describe('Diagnóstico: limpiar y entender errores (spec 134)', () => {
  it('quita correos, teléfonos, tokens y parámetros de URL', () => {
    const t = limpiarTexto('No se pudo avisar a ana.perez@gmail.com al 81 1234 5678 https://x.com/a?token=abc123&id=9 eyJhbGciOi.eyJzdWIiOi.firma');
    expect(t).not.toContain('ana.perez');
    expect(t).not.toContain('1234');
    expect(t).not.toContain('abc123');
    expect(t).not.toContain('eyJ');
    expect(t).toContain('[correo]');
    expect(t).toContain('[número]');
  });

  it('recorta mensajes largos', () => {
    expect(limpiarTexto('x'.repeat(1000)).length).toBe(300);
  });

  it('saca el mensaje de errores raros', () => {
    expect(mensajeDeError(new Error('falló'))).toBe('falló');
    expect(mensajeDeError({ code: 'PERMISSION_DENIED', message: 'Client doesn\'t have permission' })).toBe("PERMISSION_DENIED: Client doesn't have permission");
    expect(mensajeDeError({ rejection: new Error('promesa') })).toBe('promesa');
    expect(mensajeDeError('texto')).toBe('texto');
    expect(mensajeDeError(null)).toBe('Error sin detalle');
    expect(mensajeDeError({ a: 1 })).toBe('{"a":1}');
  });

  it('pila corta sin zone.js', () => {
    const e = new Error('x');
    e.stack = 'Error: x\n    at guardar (main.js:10:5)\n    at ZoneDelegate.invoke (zone.js:1:1)\n    at polyfills.js:2:2';
    const p = pilaCorta(e)!;
    expect(p).toContain('guardar');
    expect(p).not.toContain('zone.js');
    expect(pilaCorta({})).toBeUndefined();
  });

  it('ruta sin ids ni parámetros', () => {
    expect(pantallaDeRuta('/admin/paciente/-NxAbcdefghijklmnop/historial?tab=2')).toBe('/admin/paciente/:id/historial');
    expect(pantallaDeRuta('/admin/visitas/12345')).toBe('/admin/visitas/:id');
    expect(pantallaDeRuta('/admin/inventario/productos#x')).toBe('/admin/inventario/productos');
    expect(pantallaDeRuta('')).toBe('/');
  });

  it('claves seguras para la base', () => {
    expect(claveSegura('/admin/inventario/productos')).toBe('admin_inventario_productos');
    expect(claveSegura('Cobro: ticket #12 [a.b]$')).toBe('Cobro:_ticket_12_a_b');
    expect(claveSegura('Peluquería')).toBe('Peluqueria');
    expect(claveSegura('')).toBe('raiz');
  });

  it('la misma falla con otros números tiene la misma firma', () => {
    expect(firmaError('No hay stock para 3 piezas')).toBe(firmaError('No hay stock para 12 piezas'));
    expect(firmaError('Producto «Croqueta» no existe')).toBe(firmaError('Producto «Shampoo» no existe'));
    expect(firmaError('otro error')).not.toBe(firmaError('No hay stock para 3 piezas'));
  });

  it('reconoce cuando la página quedó vieja tras publicar', () => {
    expect(esErrorDeVersion('ChunkLoadError: Loading chunk 345 failed.')).toBeTrue();
    expect(esErrorDeVersion('Failed to fetch dynamically imported module: https://x/chunk.js')).toBeTrue();
    expect(esErrorDeVersion('Cannot read properties of undefined')).toBeFalse();
  });

  it('ignora ruido de extensiones y ResizeObserver', () => {
    expect(esRuido('ResizeObserver loop completed with undelivered notifications.')).toBeTrue();
    expect(esRuido('x', 'at chrome-extension://abc/content.js')).toBeTrue();
    expect(esRuido('TypeError: x is undefined')).toBeFalse();
  });

  it('navegador en pocas palabras', () => {
    expect(navegadorCorto('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit Version/17.0 Mobile Safari/604.1')).toBe('Safari 17 · iOS · celular');
    expect(navegadorCorto('Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36')).toBe('Chrome 131 · Windows');
  });

  it('etiqueta de botón: texto o aria-label, sin íconos ni números', () => {
    expect(etiquetaBoton('add Nuevo producto', null, 'add')).toBe('Nuevo producto');
    expect(etiquetaBoton('', 'Más acciones', 'more_vert')).toBe('Más acciones');
    expect(etiquetaBoton('Importar 12 productos')).toBe('Importar productos');
    expect(etiquetaBoton('x'.repeat(60))).toBe('');
    expect(etiquetaBoton('', null, 'close')).toBe('');
  });

  it('limitador: el mismo error una vez cada 5 minutos y máximo por sesión', () => {
    const l = new LimitadorErrores(3, 1000);
    expect(l.permitir('a', 0)).toBeTrue();
    expect(l.permitir('a', 500)).toBeFalse();
    expect(l.permitir('a', 1500)).toBeTrue();
    expect(l.permitir('b', 1600)).toBeTrue();
    expect(l.permitir('c', 1700)).toBeFalse();
  });
});

describe('Diagnóstico: resumen para la pantalla (spec 134)', () => {
  const e = (firma: string, fecha: string, usuario = 'ana', pantalla = '/admin/visitas', tipo: any = 'no_controlado'): ErrorDiagnostico => ({
    tipo,
    mensaje: `m ${firma}`,
    firma,
    pantalla,
    pasos: [],
    usuario,
    navegador: 'Chrome',
    version: 'main-1',
    fecha,
  });

  it('agrupa por firma, cuenta personas y pantallas, el más frecuente primero', () => {
    const g = agruparErrores([
      e('a', '2026-12-20T10:00:00Z'),
      e('b', '2026-12-21T10:00:00Z'),
      e('a', '2026-12-22T10:00:00Z', 'luis', '/admin/citas'),
      e('a', '2026-12-21T10:00:00Z'),
    ]);
    expect(g.map((x) => x.firma)).toEqual(['a', 'b']);
    expect(g[0]).toEqual(jasmine.objectContaining({ veces: 3, usuarios: 2, primera: '2026-12-20T10:00:00Z', ultima: '2026-12-22T10:00:00Z' }));
    expect(g[0].pantallas).toEqual(['/admin/citas', '/admin/visitas']);
    expect(g[0].ejemplo.usuario).toBe('luis');
  });

  it('suma uso de varios días y cuenta personas distintas', () => {
    const dias = {
      '2026-12-22': { pantallas: { admin_inicio: 5, admin_visitas: 2 }, usuarios: { ana: 3 } },
      '2026-12-23': { pantallas: { admin_inicio: 1 }, acciones: { 'negocio~Cobro_registrado': 4 }, usuarios: { ana: 1, luis: 2 } },
    };
    const p = sumarUso(dias, 'pantallas');
    expect(p[0]).toEqual({ clave: 'admin_inicio', total: 6, porDia: { '2026-12-22': 5, '2026-12-23': 1 } });
    expect(sumarUso(dias, 'acciones')[0].total).toBe(4);
    expect(personasActivas(dias)).toBe(2);
    expect(sumarUso({}, 'pantallas')).toEqual([]);
  });

  it('nombres legibles de pantallas y acciones', () => {
    expect(nombrePantalla('admin_inventario_productos')).toBe('Inventario · productos');
    expect(nombrePantalla('admin_inicio')).toBe('Hoy');
    expect(nombrePantalla('admin_raro')).toBe('/admin/raro');
    expect(leerClaveAccion('admin_visitas~Cobrar')).toEqual({ pantalla: 'Cobrar / tickets', boton: 'Cobrar', negocio: false });
    expect(leerClaveAccion('negocio~Cobro_registrado')).toEqual({ pantalla: 'Negocio', boton: 'Cobro registrado', negocio: true });
  });
});
