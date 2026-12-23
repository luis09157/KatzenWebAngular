import { omitUndefinedRtdb } from './omit-undefined-rtdb.util';

/**
 * Cambios para EDITAR un registro con `update` (fusionar) en lugar de `set` (reemplazar) — spec 120.
 *
 * Con `set`, todo campo que no viaja en el formulario se borraba al editar (en Cliente: portal y saldo;
 * en Citas: aviso enviado y liga con el cobro). Con `update` esos campos se conservan.
 *
 * `camposQueSeVacian`: campos que el formulario SÍ controla y que quita del payload cuando ya no aplican
 * (p. ej. `domicilio` de una cita que dejó de ser a domicilio). Se mandan como `null` para que se borren,
 * igual que pasaba antes con `set`.
 */
export function cambiosParaEditar(
  payload: Record<string, unknown>,
  camposQueSeVacian: readonly string[] = []
): Record<string, unknown> {
  const cambios: Record<string, unknown> = omitUndefinedRtdb({ ...payload });
  for (const campo of camposQueSeVacian) {
    if (!(campo in cambios)) cambios[campo] = null;
  }
  return cambios;
}
