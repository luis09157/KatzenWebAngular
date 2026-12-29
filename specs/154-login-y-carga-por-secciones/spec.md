# Spec 154 — Login rápido, clínica por defecto y carga por secciones

**Estado:** in_progress
**Nivel:** L2 (pantalla y orden de carga; no cambia datos, reglas ni funciones)

**Pedido de Luis (29-dic-2026):** el login tarda mucho; que al entrar quede seleccionada la clínica y no el dueño; y
que las páginas carguen por secciones, como las páginas modernas.

## Causa del login lento
No se cargaba Inicio antes de entrar. Eran dos esperas:
1. `AuthService` no lograba leer el estado de Firebase a través del proxy de AngularFire y, sin sesión abierta, agotaba
   su límite de 4 s; el guard y la pantalla lo hacían uno tras otro. Abrir el login o cerrar sesión tardaba 8 s fijos.
2. Login, selector y `AuthGuard` llamaban cada uno a la función `syncMyClaims` y
   esperaban su respuesta más un token nuevo: tres esperas seguidas, de hasta 8 s cada una. Al recargar, otra más.

## Cómo queda
- `waitForAuthUser` usa `authStateReady` de la instancia modular: sabe de inmediato si hay sesión o no.
- Si el token ya trae el permiso, `syncMyClaims({ siYaTiene })` corre atrás y no detiene la pantalla. Sin permiso en el
  token (cuenta nueva) o con contraseña temporal del portal, sí espera. Una sola llamada por inicio de sesión cada 10 min.
- `AuthPerfiles` se sigue leyendo al entrar: una cuenta dada de baja no pasa. El acceso del personal se reutiliza 1 min.
- App Check se inicia al terminar la función, igual que antes.
- Mientras se escribe la contraseña se abre la conexión y se baja el código de Inicio, sin datos.
- El selector pone primero «Panel de la clínica», resaltado y enfocado: Enter entra.
- `app-cargando-seccion` sustituye los indicadores de página completa del panel y del portal. Inicio pinta cada bloque
  cuando llega lo suyo y ya no enseña ceros mientras carga. Al cambiar de página hay una barra delgada arriba.
- «Corte de caja» y los filtros de Clientes esperan a que termine la carga, porque usan esos datos.

## Medición (emuladores, función simulada a 1.5 s)
| Paso | Antes | Ahora |
|---|---|---|
| Abrir el login | 8.6 s | 0.6 s |
| Iniciar sesión hasta elegir clínica o dueño | 2.2 s | 0.3 s |
| Elegir clínica hasta ver Inicio | 2.7 s | 0.6 s |
| Recargar con sesión abierta | 2.9 s | 0.7 s |
| Cerrar sesión | 8.1 s | 0.1 s |

## Verificación
- [x] Pruebas unitarias
- [x] Emuladores: administrador con las dos entradas, recepción y dueño; 23 páginas del panel sin errores
- [ ] Cypress
- [ ] Revisión con una cuenta real
