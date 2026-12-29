import { normalizarEquipo, ordenarEquipo, resumenEquipo, totalEquipo } from './equipo.util';

describe('mobiliario y equipo (spec 159)', () => {
  const secadora = normalizarEquipo({ nombre: ' Secadora ', tipo: 'peluqueria', piezas: 2, costo: 1500.5 }, 'a');

  it('limpia lo que viene de la base sin inventar datos', () => {
    expect(secadora).toEqual(
      jasmine.objectContaining({ id: 'a', nombre: 'Secadora', estado: 'en_uso', fechaCompra: '', activo: true })
    );
    const raro = normalizarEquipo({ nombre: 'X', tipo: 'nave' as never, piezas: -3, costo: -1 });
    expect([raro.tipo, raro.piezas, raro.costo]).toEqual(['otro', 0, 0]);
  });

  it('el total invertido multiplica piezas por costo y no suma lo dado de baja', () => {
    const baja = normalizarEquipo({ nombre: 'Clima', piezas: 1, costo: 9000, activo: false });
    const rota = normalizarEquipo({ nombre: 'Rasuradora', piezas: 1, costo: 500, estado: 'reparacion' });
    expect(totalEquipo(secadora)).toBe(3001);
    expect(resumenEquipo([secadora, baja, rota])).toEqual({
      invertido: 3501,
      articulos: 2,
      piezas: 3,
      enReparacion: 1,
    });
  });

  it('ordena por nombre sin fijarse en acentos', () => {
    const lista = ['Secadora', 'Báscula', 'abánico'].map((nombre) => normalizarEquipo({ nombre }));
    expect(ordenarEquipo(lista).map((e) => e.nombre)).toEqual(['abánico', 'Báscula', 'Secadora']);
  });
});
