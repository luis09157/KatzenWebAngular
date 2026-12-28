# Spec 149 — Mensajes claros: todo en ventana y cada tipo distinto

**Estado:** in_progress
**Nivel:** L2 (solo pantalla; no toca datos, reglas ni funciones)

**Pedido de Luis (28-dic-2026):** nada de alerts; todo mensaje al usuario en modal, y que se distinga un mensaje
de una alerta y de un error, porque hoy todo parece error y creen que el sistema falló.

## Cómo queda
| Tipo | Letrero | Cuándo |
|---|---|---|
| Listo (verde) | Listo | Se guardó o terminó. Se cierra solo (mínimo 1.8 s). |
| Información (azul) | Información / Sin permiso | Algo para saber. |
| Alerta (ámbar) | Revisa esto / Sin conexión | Falta un dato, dato repetido, sin internet. |
| Pregunta (turquesa) | Confirma | Hay que decidir o escribir algo. |
| Error (rojo) | Falla del sistema | Solo cuando el sistema falló. Dice qué no se pudo y que no fue culpa de la persona. |

- Todo pasa por `core/ui/katzen-swal.ts`: quita avisos sueltos, pone tipo y botones, y lo que hay que leer no se
  cierra solo. Si llegan dos mensajes por leer, salen uno tras otro; el repetido sale una vez.
- Cuando algo falla: `mostrarFalla(error, 'guardar cita')` (`core/ui/mensajes.ts`). Decide si fue dato, conexión,
  permiso o falla. No usar `icon: 'error'` a mano.
- Un servicio que rechaza por un dato lanza `ErrorDeDato` (`core/avisos/avisos.util.ts`), no `Error`.
- ESLint prohíbe `alert/confirm/prompt`, importar `sweetalert2` directo y `MatSnackBar`.
- Textos sin palabras internas (cliente_id, Resend, movimiento, check-in, defaults).

## Se queda igual
Los textos junto a un campo y los que ocupan el lugar de una lista que no cargó siguen en la pantalla: se tienen que
ver mientras se corrige. El de la contraseña equivocada al entrar pasó de rojo a ámbar.

## De paso
El detalle de un mensaje de la página pública mostraba como código lo que escribía el visitante; ahora se muestra
como texto.

## QA
Ver `tasks.md`.
