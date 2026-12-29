import { opcionesPeluquera } from './asignar-peluquera.util';

describe('A quién asignar el baño (spec 157)', () => {
  const usuarios = [
    { id: 'u1', nombre: 'Paty', perfil: 'peluquero', activo: true },
    { id: 'u2', nombre: 'Laura', perfil: 'doctor', activo: true },
    { id: 'u3', nombre: 'Ana', perfil: 'recepcion', activo: true },
    { id: 'u4', nombre: 'Baja', perfil: 'peluquero', activo: false },
  ];
  const fila = (id: string, extra: object = {}) => ({
    id,
    paciente: id,
    fecha_banio_iso: '2026-12-30',
    hora_orden: '10:00',
    estado: 'programado',
    ...extra,
  });
  const nombres = (xs: { nombre: string }[]) => xs.map((x) => x.nombre);

  it('sugiere a peluquería y a quien bañó hace poco; el resto va aparte', () => {
    const r = opcionesPeluquera(
      usuarios,
      [
        { id: 'u2', nombre: 'Laura' },
        { id: 'u4', nombre: 'Baja' },
        { id: '', nombre: 'paty' },
        { id: '', nombre: 'Lupita' },
      ],
      fila('Rocky'),
      []
    );
    expect(nombres(r.sugeridas)).toEqual(['Paty', 'Laura', 'Lupita']);
    expect(nombres(r.otras)).toEqual(['Ana']);
  });

  it('si nadie es de peluquería muestra a todo el personal', () => {
    const r = opcionesPeluquera(usuarios.slice(1), [], fila('Rocky'), []);
    expect(nombres(r.sugeridas)).toEqual(['Ana', 'Laura']);
    expect(r.otras).toEqual([]);
  });

  it('dice con quién está ocupada a esa hora, sin contar el mismo baño ni los terminados', () => {
    const paty = { peluquero_id: 'u1', peluquero: 'Paty' };
    const r = opcionesPeluquera(usuarios, [], fila('Rocky', paty), [
      fila('Rocky', paty),
      fila('Nube', paty),
      fila('Max', { ...paty, estado: 'cancelado' }),
      fila('Kira', { ...paty, pagado: true }),
      fila('Luna', { ...paty, hora_orden: '11:00' }),
    ]);
    expect(r.sugeridas[0].ocupadaCon).toEqual(['Nube']);
  });
});
