const test = require('node:test');
const assert = require('node:assert/strict');
const { bajaPortalAlBorrarCliente } = require('../lib/portal-baja.util');

test('cuenta solo de cliente: se cierra', () => {
  const r = bajaPortalAlBorrarCliente({ role: 'client', roles: ['client'], clienteId: 'c1', activo: true }, 'c1');
  assert.deepEqual(r, { tipo: 'cerrar', cambios: { activo: false } });
});

test('personal que también es cliente: conserva su entrada y pierde la parte de cliente', () => {
  for (const perfil of [
    { role: 'dual', roles: ['staff', 'client'], clienteId: 'c1' },
    { role: 'staff', roles: ['staff', 'client'], clienteId: 'c1' }
  ]) {
    const r = bajaPortalAlBorrarCliente(perfil, 'c1');
    assert.equal(r.tipo, 'quitar-cliente');
    assert.deepEqual(r.cambios, { role: 'staff', roles: ['staff'], clienteId: null });
  }
});

test('no toca nada si no hay perfil o la cuenta ya es de otro cliente', () => {
  assert.equal(bajaPortalAlBorrarCliente(null, 'c1').tipo, 'nada');
  assert.equal(bajaPortalAlBorrarCliente({ role: 'client', clienteId: 'c2' }, 'c1').tipo, 'nada');
  assert.equal(bajaPortalAlBorrarCliente({ role: 'client' }, 'c1').tipo, 'nada');
});
