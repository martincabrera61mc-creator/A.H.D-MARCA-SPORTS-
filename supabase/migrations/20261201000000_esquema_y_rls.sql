-- =====================================================================
-- A.H.D MARCA SPORTS — Esquema, permisos y políticas RLS
-- ---------------------------------------------------------------------
-- Reconstruido a partir de lo que usa app.js (tablas, columnas, RPC y
-- buckets). ANTES de ejecutarlo en el proyecto real:
--   1. Compara con lo que ya existe (Table Editor / Database > Policies).
--   2. Si una tabla ya existe con otras columnas, ajusta este archivo:
--      "create table if not exists" NO modifica tablas existentes.
--   3. Ejecútalo en el SQL Editor (o `supabase db push`).
-- Es re-ejecutable: borra y recrea sus propias políticas y funciones.
--
-- Modelo de seguridad:
--   * El visitante anónimo solo ve: tipos de afiliación, directorio de
--     afiliados ACTIVOS (sin cédula, teléfono ni correo), fotos de
--     afiliados activos y videos publicados.
--   * Un afiliado autenticado solo ve y crea SU propio registro, siempre
--     en estado 'pendiente' y clase 'Adherente'. No puede editarlo.
--   * Solo afiliados 'activo' pueden enviar videos, y llegan sin publicar.
--   * La Asociación aprueba (estado, clase, publicado) desde el panel de
--     Supabase, que usa la clave service_role y no pasa por RLS.
-- =====================================================================

-- ---------------------------------------------------------------- tablas
create table if not exists public.tipos_afiliacion (
  id      smallint generated always as identity primary key,
  nombre  text not null unique
);

insert into public.tipos_afiliacion (nombre) values
  ('Entrenador Deportivo'), ('Asistente Técnico'), ('Preparador Físico'),
  ('Fisioterapeuta'), ('Médico Deportólogo / Deportivo'),
  ('Administrativo / Administrador'), ('Árbitro'), ('Periodista Deportivo')
on conflict (nombre) do nothing;

create table if not exists public.afiliados (
  id                        uuid primary key default gen_random_uuid(),
  user_id                   uuid not null unique default auth.uid()
                              references auth.users (id) on delete cascade,
  cedula                    text not null unique check (cedula ~ '^[a-z0-9]{5,20}$'),
  nombre_completo           text not null check (char_length(nombre_completo) between 3 and 120),
  tipo_afiliacion_id        smallint not null references public.tipos_afiliacion (id),
  clase_asociado            text not null default 'Adherente'
                              check (clase_asociado in ('Adherente', 'Gestor', 'Honorario')),
  estado                    text not null default 'pendiente'
                              check (estado in ('pendiente', 'activo', 'inactivo', 'suspendido')),
  telefono                  text check (char_length(telefono) <= 30),
  correo                    text check (char_length(correo) <= 120),
  pais                      text check (char_length(pais) <= 60),
  ciudad                    text check (char_length(ciudad) <= 80),
  foto_storage_path         text,
  foto_nombre_archivo       text,
  cv_storage_path           text,
  cv_nombre_archivo         text,
  acepta_tratamiento_datos  boolean not null check (acepta_tratamiento_datos),
  created_at                timestamptz not null default now()
);

create table if not exists public.videos_eventos (
  id            uuid primary key default gen_random_uuid(),
  afiliado_id   uuid not null references public.afiliados (id) on delete cascade,
  titulo        text not null check (char_length(titulo) between 3 and 150),
  autor_nombre  text not null check (char_length(autor_nombre) between 3 and 120),
  url_externa   text not null
                  check (url_externa ~ '^https://(www\.|m\.)?(youtube\.com|youtu\.be)/'),
  publicado     boolean not null default false,
  created_at    timestamptz not null default now()
);

create index if not exists videos_eventos_publicado_idx
  on public.videos_eventos (publicado, created_at desc);
create index if not exists videos_eventos_afiliado_idx
  on public.videos_eventos (afiliado_id);

-- ------------------------------------------------------ RLS activado
alter table public.tipos_afiliacion enable row level security;
alter table public.afiliados        enable row level security;
alter table public.videos_eventos   enable row level security;

-- ------------------------------------------- permisos por columna
-- Supabase da todos los permisos a anon/authenticated por defecto.
-- Se quitan y se devuelven solo los necesarios: así el usuario no puede
-- escribir estado, clase_asociado ni publicado aunque llame la API directo.
revoke all on public.tipos_afiliacion, public.afiliados, public.videos_eventos
  from anon, authenticated;

grant select on public.tipos_afiliacion to anon, authenticated;

grant select on public.afiliados to authenticated;
grant insert (user_id, cedula, nombre_completo, tipo_afiliacion_id, telefono, correo,
              pais, ciudad, foto_storage_path, foto_nombre_archivo,
              cv_storage_path, cv_nombre_archivo, acepta_tratamiento_datos)
  on public.afiliados to authenticated;

grant select on public.videos_eventos to anon, authenticated;
grant insert (afiliado_id, titulo, autor_nombre, url_externa)
  on public.videos_eventos to authenticated;

-- ----------------------------------------------------------- políticas
drop policy if exists "tipos: lectura publica" on public.tipos_afiliacion;
create policy "tipos: lectura publica" on public.tipos_afiliacion
  for select to anon, authenticated using (true);

drop policy if exists "afiliados: ver el propio" on public.afiliados;
create policy "afiliados: ver el propio" on public.afiliados
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "afiliados: crear el propio en revision" on public.afiliados;
create policy "afiliados: crear el propio en revision" on public.afiliados
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and estado = 'pendiente'
    and clase_asociado = 'Adherente'
    and (foto_storage_path is null or foto_storage_path like (select auth.uid())::text || '/%')
    and (cv_storage_path   is null or cv_storage_path   like (select auth.uid())::text || '/%')
  );
-- Sin políticas de update/delete: solo la Asociación (panel) modifica.

drop policy if exists "videos: ver publicados" on public.videos_eventos;
create policy "videos: ver publicados" on public.videos_eventos
  for select to anon
  using (publicado);

drop policy if exists "videos: ver publicados o propios" on public.videos_eventos;
create policy "videos: ver publicados o propios" on public.videos_eventos
  for select to authenticated
  using (
    publicado
    or afiliado_id in (select a.id from public.afiliados a where a.user_id = (select auth.uid()))
  );

drop policy if exists "videos: enviar si afiliado activo" on public.videos_eventos;
create policy "videos: enviar si afiliado activo" on public.videos_eventos
  for insert to authenticated
  with check (
    publicado = false
    and exists (
      select 1 from public.afiliados a
      where a.id = afiliado_id
        and a.user_id = (select auth.uid())
        and a.estado = 'activo'
    )
  );

-- ------------------------------------------------- directorio público
-- Expone solo columnas no sensibles de afiliados ACTIVOS.
drop function if exists public.directorio_publico();
create function public.directorio_publico()
returns table (
  nombre_completo   text,
  tipo_afiliacion   text,
  ciudad            text,
  pais              text,
  clase_asociado    text,
  foto_storage_path text
)
language sql
stable
security definer
set search_path = ''
as $$
  select a.nombre_completo, t.nombre, a.ciudad, a.pais, a.clase_asociado, a.foto_storage_path
  from public.afiliados a
  join public.tipos_afiliacion t on t.id = a.tipo_afiliacion_id
  where a.estado = 'activo'
  order by a.nombre_completo;
$$;
revoke execute on function public.directorio_publico() from public;
grant  execute on function public.directorio_publico() to anon, authenticated;

-- Usada por la política de Storage: ¿esta foto es de un afiliado activo?
create or replace function public.foto_es_publica(ruta text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.afiliados a
    where a.foto_storage_path = ruta and a.estado = 'activo'
  );
$$;
revoke execute on function public.foto_es_publica(text) from public;
grant  execute on function public.foto_es_publica(text) to anon, authenticated;

-- ------------------------------------------------------------ storage
-- Buckets PRIVADOS con límite de tamaño y tipo de archivo validados en el
-- servidor (la validación de app.js se puede saltar).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('fotos-afiliados', 'fotos-afiliados', false, 2097152,
     array['image/jpeg', 'image/png', 'image/webp']),
  ('hojas-de-vida',  'hojas-de-vida',  false, 5242880,
     array['application/pdf', 'application/msword',
           'application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do update set
  public             = false,
  file_size_limit    = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Cada afiliado solo escribe y lee dentro de su carpeta  <user_id>/...
drop policy if exists "ahd: subir archivos propios" on storage.objects;
create policy "ahd: subir archivos propios" on storage.objects
  for insert to authenticated
  with check (
    bucket_id in ('fotos-afiliados', 'hojas-de-vida')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "ahd: reemplazar archivos propios" on storage.objects;
create policy "ahd: reemplazar archivos propios" on storage.objects
  for update to authenticated
  using (
    bucket_id in ('fotos-afiliados', 'hojas-de-vida')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id in ('fotos-afiliados', 'hojas-de-vida')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "ahd: leer archivos propios" on storage.objects;
create policy "ahd: leer archivos propios" on storage.objects
  for select to authenticated
  using (
    bucket_id in ('fotos-afiliados', 'hojas-de-vida')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- Fotos del directorio: solo las de afiliados activos. Las hojas de vida
-- nunca son públicas.
drop policy if exists "ahd: leer fotos de afiliados activos" on storage.objects;
create policy "ahd: leer fotos de afiliados activos" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'fotos-afiliados' and public.foto_es_publica(name));
