-- Tienda DEM: esquema inicial (Postgres 17 / Supabase).
-- Montos en pesos enteros. El público (anon) solo lee el catálogo publicado;
-- pedidos, eventos de pago, consultas y arrepentimientos los escriben las
-- funciones del servidor con la service role (que saltea RLS).

-- ───────── Catálogo ─────────
create table public.modelos (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  nombre text not null,
  tipo text not null check (tipo in ('sillon', 'sofa', 'esquinero', 'otro')),
  material text not null default '',
  descripcion text not null default '',
  plazo_dias int not null default 30 check (plazo_dias >= 0),
  destacado boolean not null default false,
  publicado boolean not null default false,
  -- Publicado pero no listado: se compra por el enlace directo a la ficha, pero no aparece en el catálogo
  -- ni en el inicio (p. ej. el producto de monto mínimo de la prueba real controlada del README).
  no_listado boolean not null default false,
  a_medida boolean not null default false,
  tiene_orientacion boolean not null default false,
  creado_en timestamptz not null default now()
);

create table public.opciones_cuerpos (
  id uuid primary key default gen_random_uuid(),
  modelo_id uuid not null,
  cuerpos int not null check (cuerpos > 0),
  precio int not null check (precio >= 0),
  precio_anterior int check (precio_anterior is null or precio_anterior >= 0),
  ancho int not null check (ancho > 0),
  profundidad int not null check (profundidad > 0),
  alto int not null check (alto > 0),
  alto_asiento int check (alto_asiento is null or alto_asiento > 0),
  chaise int check (chaise is null or chaise > 0),
  activo boolean not null default true,
  orden int not null default 0,
  constraint opciones_cuerpos_modelo_id_fkey foreign key (modelo_id) references public.modelos (id) on delete cascade
);
create index on public.opciones_cuerpos (modelo_id);

create table public.telas (
  id uuid primary key default gen_random_uuid(),
  modelo_id uuid not null,
  nombre text not null,
  color_hex text not null default '#cccccc' check (color_hex ~ '^#[0-9a-fA-F]{6}$'),
  recargo int not null default 0 check (recargo >= 0),
  foto_path text,
  activo boolean not null default true,
  orden int not null default 0,
  constraint telas_modelo_id_fkey foreign key (modelo_id) references public.modelos (id) on delete cascade
);
create index on public.telas (modelo_id);

create table public.combinaciones_desactivadas (
  modelo_id uuid not null,
  opcion_id uuid not null,
  tela_id uuid not null,
  primary key (opcion_id, tela_id),
  constraint combinaciones_desactivadas_modelo_id_fkey foreign key (modelo_id) references public.modelos (id) on delete cascade,
  constraint combinaciones_desactivadas_opcion_id_fkey foreign key (opcion_id) references public.opciones_cuerpos (id) on delete cascade,
  constraint combinaciones_desactivadas_tela_id_fkey foreign key (tela_id) references public.telas (id) on delete cascade
);
create index on public.combinaciones_desactivadas (modelo_id);

create table public.fotos (
  id uuid primary key default gen_random_uuid(),
  modelo_id uuid not null,
  path text not null,
  orden int not null default 0,
  es_portada boolean not null default false,
  tela_id uuid,
  constraint fotos_modelo_id_fkey foreign key (modelo_id) references public.modelos (id) on delete cascade,
  constraint fotos_tela_id_fkey foreign key (tela_id) references public.telas (id) on delete set null
);
create index on public.fotos (modelo_id);
-- Una sola portada por modelo (el panel apaga la vieja antes de encender la nueva).
create unique index fotos_una_portada_por_modelo on public.fotos (modelo_id) where es_portada;

create table public.zonas_envio (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  cp_desde int not null check (cp_desde between 1000 and 9999),
  cp_hasta int not null check (cp_hasta between 1000 and 9999),
  costo int not null check (costo >= 0),
  plazo_dias int not null default 0 check (plazo_dias >= 0),
  check (cp_desde <= cp_hasta)
);

create table public.config (
  clave text primary key,
  valor jsonb not null
);

-- ───────── Pedidos y formularios (solo servidor / panel) ─────────
create table public.pedidos (
  id uuid primary key default gen_random_uuid(),
  numero serial unique,
  token_consulta text not null unique default replace(gen_random_uuid()::text, '-', ''),
  estado text not null default 'pendiente_pago'
    check (estado in ('pendiente_pago', 'pagado', 'en_fabricacion', 'enviado', 'entregado', 'cancelado', 'arrepentido')),
  medio text not null check (medio in ('tarjeta', 'transferencia')),
  cliente jsonb not null,
  entrega jsonb not null,
  items jsonb not null,
  subtotal int not null check (subtotal >= 0),
  envio int not null check (envio >= 0),
  descuento int not null default 0 check (descuento >= 0),
  total int not null check (total >= 0),
  pago_ref text,
  alerta text,
  -- El panel marca una alerta como revisada sin borrarla (queda el texto original, cuándo y quién).
  -- Cuando el webhook escribe una alerta nueva, estas dos columnas vuelven a null (ver lib/servidor-pago.mjs).
  alerta_revisada_en timestamptz,
  alerta_revisada_por text,
  -- Cuándo y quién pasó el pedido a pagado a mano desde el panel (null si lo confirmó el aviso de pago).
  pago_manual_en timestamptz,
  pago_manual_por text,
  -- Último resultado informado por el proveedor mientras el pedido esperaba el pago (la página de
  -- gracias lo usa para decir "El pago no se aprobó"; un rechazo no cambia `estado`).
  resultado_pago text check (resultado_pago in ('aprobado', 'rechazado', 'pendiente')),
  -- Concurrencia optimista del webhook: cada update sube la versión (trigger) y el webhook
  -- actualiza con `where id = ? and version = <leída>` (ver lib/servidor-pago.mjs).
  version int not null default 0,
  -- Referencia del pago que pasó el pedido a pagado: reaplicar ese mismo pago es idempotente.
  pago_ref_aprobado text,
  -- Los emails de pago aprobado se mandan una sola vez (update condicional false → true).
  email_pagado_enviado boolean not null default false,
  entregado_en timestamptz,
  -- Botón de arrepentimiento: estado que tenía el pedido al pasar a 'arrepentido' (lo guarda la función
  -- arrepentimiento). El panel puede revertir un arrepentimiento cargado por error a ese estado; queda
  -- anotado cuándo y quién.
  estado_antes_arrepentimiento text
    check (estado_antes_arrepentimiento in ('pendiente_pago', 'pagado', 'en_fabricacion', 'enviado', 'entregado')),
  arrepentimiento_revertido_en timestamptz,
  arrepentimiento_revertido_por text,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create index on public.pedidos (estado);
create unique index on public.pedidos (pago_ref);  -- un pago, un pedido (varios null permitidos)

create or replace function public.tocar_actualizado_en() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.actualizado_en = now();
  new.version = old.version + 1;
  return new;
end $$;
create trigger pedidos_actualizado_en before update on public.pedidos
  for each row execute function public.tocar_actualizado_en();

create table public.eventos_pago (
  id uuid primary key default gen_random_uuid(),
  evento_id text not null unique,   -- idempotencia: un aviso se aplica una sola vez
  pedido_id uuid references public.pedidos (id) on delete set null,
  payload jsonb not null,
  recibido_en timestamptz not null default now()
);

create table public.consultas (
  id uuid primary key default gen_random_uuid(),
  modelo_id uuid references public.modelos (id) on delete set null,
  nombre text not null,
  telefono text not null,
  email text,
  tela text,
  cp text,
  mensaje text not null default '',
  medidas jsonb,
  foto_path text,
  estado text not null default 'nueva' check (estado in ('nueva', 'cotizada', 'ganada', 'perdida')),
  creado_en timestamptz not null default now()
);

create table public.arrepentimientos (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique check (codigo ~ '^ARR-[A-Z0-9]{6}$'),
  pedido_id uuid references public.pedidos (id) on delete set null,
  numero_pedido int,
  email text not null,
  motivo text not null default '' check (char_length(motivo) <= 500),
  -- Siempre se acepta; si pasaron más de 10 días corridos desde la entrega (entregado_en) se marca.
  -- Un pedido todavía no entregado siempre está en plazo.
  fuera_de_plazo boolean not null default false,
  -- El panel la marca atendida (cuándo y quién).
  atendido boolean not null default false,
  atendido_en timestamptz,
  atendido_por text,
  creado_en timestamptz not null default now()
);

-- ───────── Administradores del panel ─────────
create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  creado_en timestamptz not null default now()
);
alter table public.admins enable row level security;  -- sin policies: nadie la lee directo
revoke all on public.admins from anon, authenticated;

create function public.es_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
$$;
revoke execute on function public.es_admin() from public;
grant execute on function public.es_admin() to anon, authenticated;

-- ───────── RLS ─────────
alter table public.modelos enable row level security;
alter table public.opciones_cuerpos enable row level security;
alter table public.telas enable row level security;
alter table public.combinaciones_desactivadas enable row level security;
alter table public.fotos enable row level security;
alter table public.zonas_envio enable row level security;
alter table public.config enable row level security;
alter table public.pedidos enable row level security;
alter table public.eventos_pago enable row level security;
alter table public.consultas enable row level security;
alter table public.arrepentimientos enable row level security;

-- Lectura pública: modelos publicados y lo que cuelga de ellos, zonas y config.
create policy modelos_lectura_publica on public.modelos
  for select to anon, authenticated using (publicado);
create policy opciones_lectura_publica on public.opciones_cuerpos
  for select to anon, authenticated
  using (exists (select 1 from public.modelos m where m.id = modelo_id and m.publicado));
create policy telas_lectura_publica on public.telas
  for select to anon, authenticated
  using (exists (select 1 from public.modelos m where m.id = modelo_id and m.publicado));
create policy combinaciones_lectura_publica on public.combinaciones_desactivadas
  for select to anon, authenticated
  using (exists (select 1 from public.modelos m where m.id = modelo_id and m.publicado));
create policy fotos_lectura_publica on public.fotos
  for select to anon, authenticated
  using (exists (select 1 from public.modelos m where m.id = modelo_id and m.publicado));
create policy zonas_lectura_publica on public.zonas_envio
  for select to anon, authenticated using (true);
create policy config_lectura_publica on public.config
  for select to anon, authenticated using (true);

-- Panel (solo administradores, public.es_admin()): todo. Las policies "for all" incluyen la lectura
-- de modelos no publicados (se combinan con las de arriba por OR).
create policy modelos_panel on public.modelos for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy opciones_panel on public.opciones_cuerpos for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy telas_panel on public.telas for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy combinaciones_panel on public.combinaciones_desactivadas for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy fotos_panel on public.fotos for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy zonas_panel on public.zonas_envio for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy config_panel on public.config for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy pedidos_panel on public.pedidos for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy eventos_pago_panel on public.eventos_pago for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy consultas_panel on public.consultas for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy arrepentimientos_panel on public.arrepentimientos for all to authenticated using (public.es_admin()) with check (public.es_admin());

-- anon no toca pedidos ni formularios: sin policy no vería filas, y además se le
-- quitan los permisos para que cualquier intento falle con "permission denied".
revoke all on public.pedidos, public.eventos_pago, public.consultas, public.arrepentimientos from anon;
revoke usage on sequence public.pedidos_numero_seq from anon;
-- anon solo lee las tablas de catálogo (sin escritura).
revoke insert, update, delete, truncate on
  public.modelos, public.opciones_cuerpos, public.telas, public.combinaciones_desactivadas,
  public.fotos, public.zonas_envio, public.config from anon;

-- ───────── Storage: bucket público de fotos ─────────
insert into storage.buckets (id, name, public)
values ('fotos', 'fotos', true)
on conflict (id) do update set public = true;

-- Sin policy de lectura para anon: las URL públicas del bucket público no la necesitan y así no se puede listar.
create policy fotos_storage_leer_admin on storage.objects
  for select to authenticated using (bucket_id = 'fotos' and public.es_admin());
create policy fotos_storage_insertar on storage.objects
  for insert to authenticated with check (bucket_id = 'fotos' and public.es_admin());
create policy fotos_storage_actualizar on storage.objects
  for update to authenticated using (bucket_id = 'fotos' and public.es_admin()) with check (bucket_id = 'fotos' and public.es_admin());
create policy fotos_storage_borrar on storage.objects
  for delete to authenticated using (bucket_id = 'fotos' and public.es_admin());

-- ───────── Verificación (correr como rol anon, p. ej. con execute_sql tras `set role anon;`) ─────────
-- 1) Debe FALLAR con "permission denied for table pedidos":
--      select count(*) from pedidos;
-- 2) Debe FUNCIONAR (devuelve 0 o la cantidad de modelos publicados):
--      select count(*) from modelos where publicado;

-- ───────── Alta del panel (manual, una vez) ─────────
-- 1) En Supabase Auth, desactivar los registros públicos (Sign ups) del proyecto.
-- 2) Crear el usuario del panel y registrarlo como administrador:
--      insert into public.admins (user_id) values ('<id del usuario en auth.users>');

-- Fotos de consultas a medida: bucket PRIVADO. Las escribe la función con la service role;
-- solo los administradores las leen (sin acceso anónimo).
insert into storage.buckets (id, name, public)
values ('consultas', 'consultas', false)
on conflict (id) do nothing;

create policy consultas_storage_leer_admin on storage.objects
  for select to authenticated using (bucket_id = 'consultas' and public.es_admin());

-- ───────── Guardado de un producto desde el panel (una sola transacción) ─────────
-- security invoker: RLS y public.es_admin() siguen aplicando. Orden pensado para no despublicar
-- ni reactivar nada por accidente: primero se inserta/actualiza, después se borra lo que sobra, y las
-- combinaciones desactivadas se sincronizan por diferencia (nunca se borran todas para reinsertar).
-- p = { modelo: {...}, opciones: [...], telas: [...], desactivadas: [{ opcion_id, tela_id }] } en snake_case.
create function public.guardar_modelo(p jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid := (p->'modelo'->>'id')::uuid;
begin
  if v_id is null then raise exception 'falta_id' using errcode = '22023'; end if;

  insert into public.modelos (id, slug, nombre, tipo, material, descripcion, plazo_dias, destacado, publicado, no_listado, a_medida, tiene_orientacion)
  select r.id, r.slug, r.nombre, r.tipo, coalesce(r.material, ''), coalesce(r.descripcion, ''), r.plazo_dias,
         coalesce(r.destacado, false), coalesce(r.publicado, false), coalesce(r.no_listado, false),
         coalesce(r.a_medida, false), coalesce(r.tiene_orientacion, false)
  from jsonb_populate_record(null::public.modelos, p->'modelo') r
  on conflict (id) do update set
    slug = excluded.slug, nombre = excluded.nombre, tipo = excluded.tipo, material = excluded.material,
    descripcion = excluded.descripcion, plazo_dias = excluded.plazo_dias, destacado = excluded.destacado,
    publicado = excluded.publicado, no_listado = excluded.no_listado, a_medida = excluded.a_medida, tiene_orientacion = excluded.tiene_orientacion;

  insert into public.opciones_cuerpos (id, modelo_id, cuerpos, precio, precio_anterior, ancho, profundidad, alto, alto_asiento, chaise, activo, orden)
  select r.id, v_id, r.cuerpos, r.precio, r.precio_anterior, r.ancho, r.profundidad, r.alto, r.alto_asiento, r.chaise,
         coalesce(r.activo, true), coalesce(r.orden, 0)
  from jsonb_populate_recordset(null::public.opciones_cuerpos, coalesce(p->'opciones', '[]'::jsonb)) r
  on conflict (id) do update set
    cuerpos = excluded.cuerpos, precio = excluded.precio, precio_anterior = excluded.precio_anterior,
    ancho = excluded.ancho, profundidad = excluded.profundidad, alto = excluded.alto,
    alto_asiento = excluded.alto_asiento, chaise = excluded.chaise, activo = excluded.activo, orden = excluded.orden
    where public.opciones_cuerpos.modelo_id = v_id;

  insert into public.telas (id, modelo_id, nombre, color_hex, recargo, foto_path, activo, orden)
  select r.id, v_id, r.nombre, r.color_hex, r.recargo, r.foto_path, coalesce(r.activo, true), coalesce(r.orden, 0)
  from jsonb_populate_recordset(null::public.telas, coalesce(p->'telas', '[]'::jsonb)) r
  on conflict (id) do update set
    nombre = excluded.nombre, color_hex = excluded.color_hex, recargo = excluded.recargo,
    foto_path = excluded.foto_path, activo = excluded.activo, orden = excluded.orden
    where public.telas.modelo_id = v_id;

  delete from public.opciones_cuerpos
   where modelo_id = v_id
     and id not in (select (x->>'id')::uuid from jsonb_array_elements(coalesce(p->'opciones', '[]'::jsonb)) x);
  delete from public.telas
   where modelo_id = v_id
     and id not in (select (x->>'id')::uuid from jsonb_array_elements(coalesce(p->'telas', '[]'::jsonb)) x);

  insert into public.combinaciones_desactivadas (modelo_id, opcion_id, tela_id)
  select v_id, d.opcion_id, d.tela_id
  from jsonb_to_recordset(coalesce(p->'desactivadas', '[]'::jsonb)) as d(opcion_id uuid, tela_id uuid)
  on conflict (opcion_id, tela_id) do nothing;
  delete from public.combinaciones_desactivadas c
   where c.modelo_id = v_id
     and not exists (
       select 1 from jsonb_to_recordset(coalesce(p->'desactivadas', '[]'::jsonb)) as d(opcion_id uuid, tela_id uuid)
       where d.opcion_id = c.opcion_id and d.tela_id = c.tela_id);

  return v_id;
end $$;
revoke execute on function public.guardar_modelo(jsonb) from public, anon;
grant execute on function public.guardar_modelo(jsonb) to authenticated;
