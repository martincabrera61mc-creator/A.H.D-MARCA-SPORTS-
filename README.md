# A.H.D-MARCA-SPORTS-

Aplicación web interactiva para A.H.D MARCA SPORTS (Asociación Hispanoamericana del Deporte Marca Sports — Martín Cabrera Deportes), enfocada en la formación, actualización, representación gremial y bienestar social de profesionales y actores del ámbito deportivo.

## Estructura

| Archivo | Contenido |
|---|---|
| `index.html` | Página única: inicio, ingreso por cédula, afiliación, directorio, estatutos, gremio, capacitaciones y videos |
| `app.js` | Lógica: menú, pestañas, sonido, ingreso/registro con Supabase, directorio y videos |
| `estilo.css` | Estilos propios (Tailwind se carga por CDN) |
| `politica-datos.html` | Política de tratamiento de datos (Ley 1581 de 2012) — **borrador, completar** |
| `supabase/migrations/` | Esquema de base de datos, permisos y políticas RLS |

## Puesta en marcha

1. **Base de datos.** En Supabase → SQL Editor, ejecutar `supabase/migrations/20261201000000_esquema_y_rls.sql`. Si las tablas ya existen, comparar primero (ver comentarios del archivo).
2. **Autenticación** (Supabase → Authentication):
   - Providers → Email: desactivar *Confirm email* (el registro usa un correo interno por cédula).
   - Contraseña mínima: 10 caracteres.
3. **Correo base.** En `app.js`, cambiar `AUTH_EMAIL_BASE` por un correo real de la Asociación (Gmail u Outlook). Cada afiliado se crea como `usuario+CEDULA@dominio`. Hoy tiene un correo provisional del tutor; ver *Cambiar el correo base*.
4. **Publicar.** Es un sitio estático: sirve con GitHub Pages, Netlify o Vercel sin compilar.

## Cambiar el correo base

`AUTH_EMAIL_BASE` (al inicio de `app.js`) tiene hoy un correo **provisional** del tutor. Mientras sea así, los correos internos de los afiliados (`base+CEDULA@...`) llegan a ese buzón.

**Si todavía no hay afiliados registrados:** cambiar el valor en `app.js` y publicar. Nada más.

**Si ya hay afiliados registrados:** su usuario en Supabase Auth quedó con la base anterior y, tras el cambio, no podrán ingresar. Migrarlos en Supabase → SQL Editor, reemplazando `viejo`/`nuevo` (parte antes de la `@`) y los dominios:

```sql
-- Ejemplo: carlosestevangarcesromero@gmail.com  ->  asociacion@gmail.com
begin;
update auth.users
   set email = 'asociacion+' || split_part(split_part(email, '+', 2), '@', 1) || '@gmail.com'
 where email like 'carlosestevangarcesromero+%@gmail.com';
update auth.identities
   set identity_data = jsonb_set(identity_data, '{email}',
         to_jsonb('asociacion+' || split_part(split_part(identity_data->>'email', '+', 2), '@', 1) || '@gmail.com'))
 where provider = 'email'
   and identity_data->>'email' like 'carlosestevangarcesromero+%@gmail.com';
-- Revisar el número de filas afectadas antes de confirmar:
commit;
```

Hacer el cambio en `app.js` y la migración el mismo día, y probar el ingreso con un afiliado de prueba.

## Administración (aprobaciones)

Desde Supabase → Table Editor (el panel no pasa por RLS):

- Aprobar afiliado: `afiliados.estado` = `activo`. Aparece en el directorio público.
- Cambiar clase: `afiliados.clase_asociado` (`Adherente`, `Gestor`, `Honorario`).
- Publicar video: `videos_eventos.publicado` = `true`.
- Hojas de vida: Storage → `hojas-de-vida/<user_id>/`.

## Seguridad

- La clave de `app.js` es la **anon** (pública por diseño). Nunca subir la clave `service_role`.
- Las reglas reales están en la base de datos (RLS y permisos por columna), no en `app.js`: un afiliado no puede activarse, cambiar su clase, publicar videos ni leer datos de otros.
- Como no hay confirmación de correo, la Asociación debe verificar la identidad (cédula) antes de pasar un afiliado a `activo`.
