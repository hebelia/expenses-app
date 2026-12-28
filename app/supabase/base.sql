-- Mis gastos: base para unir dos móviles.
-- Se pega una vez en Supabase → SQL Editor → Run. Se puede volver a ejecutar: no borra nada.
--
-- Cómo protege los datos:
-- * Las tablas están en un esquema que la API no publica, con RLS activado y sin permisos para nadie.
-- * Solo se entra por las siete funciones de abajo. Cada una exige la ficha secreta del móvil, de la que aquí solo se guarda el hash.
-- * Nombres, montos e ingresos llegan cifrados desde el móvil. La clave para leerlos nunca pasa por aquí.

create schema if not exists mis_gastos;
revoke all on schema mis_gastos from public, anon, authenticated;

create sequence if not exists mis_gastos.version;

create table if not exists mis_gastos.grupos (
  id uuid primary key default gen_random_uuid(),
  creado timestamptz not null default now()
);
create table if not exists mis_gastos.miembros (
  id uuid primary key default gen_random_uuid(),
  grupo uuid not null references mis_gastos.grupos on delete cascade,
  ficha bytea not null unique,
  dato text not null check (length(dato) <= 4000)
);
create index if not exists miembros_grupo on mis_gastos.miembros (grupo);
create table if not exists mis_gastos.invitaciones (
  grupo uuid primary key references mis_gastos.grupos on delete cascade,
  codigo bytea not null unique,
  vence timestamptz not null
);
create table if not exists mis_gastos.gastos (
  miembro uuid not null references mis_gastos.miembros on delete cascade,
  id text not null check (id ~ '^[0-9a-f]{32}$'),
  dato text check (length(dato) <= 2000), -- nulo: se dejó de compartir
  version bigint not null,
  primary key (miembro, id)
);
create index if not exists gastos_version on mis_gastos.gastos (miembro, version);

alter table mis_gastos.grupos enable row level security;
alter table mis_gastos.miembros enable row level security;
alter table mis_gastos.invitaciones enable row level security;
alter table mis_gastos.gastos enable row level security;
revoke all on all tables in schema mis_gastos from public, anon, authenticated;
revoke all on all sequences in schema mis_gastos from public, anon, authenticated;

create or replace function mis_gastos.hash(p text) returns bytea
language sql immutable set search_path = '' as $$ select sha256(convert_to(p, 'UTF8')) $$;

-- El móvil que llama. Lo bloquea para que dos pedidos suyos no se pisen.
create or replace function mis_gastos.quien(p_ficha text) returns mis_gastos.miembros
language sql volatile set search_path = '' as $$
  select m from mis_gastos.miembros m where m.ficha = mis_gastos.hash(p_ficha) for update
$$;
revoke all on all functions in schema mis_gastos from public, anon, authenticated;

create or replace function public.mg_crear(p_ficha text, p_dato text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare g uuid; m uuid;
begin
  if p_ficha !~ '^[\w-]{40,100}$' then return '{"error":"datos"}'; end if;
  perform pg_advisory_xact_lock(724501);
  delete from mis_gastos.grupos x where x.creado < now() - interval '30 days'
    and (select count(*) from mis_gastos.miembros y where y.grupo = x.id) < 2;
  if (select count(*) from mis_gastos.grupos) >= 10 then return '{"error":"lleno"}'; end if;
  insert into mis_gastos.grupos default values returning id into g;
  insert into mis_gastos.miembros (grupo, ficha, dato) values (g, mis_gastos.hash(p_ficha), p_dato) returning id into m;
  return jsonb_build_object('yo', m);
end $$;

-- Una invitación nueva anula la anterior. Vence en 24 horas.
create or replace function public.mg_invitar(p_ficha text, p_codigo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare yo mis_gastos.miembros := mis_gastos.quien(p_ficha); v timestamptz := now() + interval '24 hours';
begin
  if yo.id is null then return '{"error":"acceso"}'; end if;
  if p_codigo !~ '^[\w-]{22,100}$' then return '{"error":"datos"}'; end if;
  if (select count(*) from mis_gastos.miembros where grupo = yo.grupo) >= 2 then return '{"error":"completo"}'; end if;
  insert into mis_gastos.invitaciones (grupo, codigo, vence) values (yo.grupo, mis_gastos.hash(p_codigo), v)
    on conflict (grupo) do update set codigo = excluded.codigo, vence = excluded.vence;
  return jsonb_build_object('vence', v);
end $$;

-- Usar el código lo borra en el mismo paso: no puede servir dos veces.
create or replace function public.mg_unirse(p_codigo text, p_ficha text, p_dato text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare g uuid; m uuid;
begin
  if p_ficha !~ '^[\w-]{40,100}$' then return '{"error":"datos"}'; end if;
  delete from mis_gastos.invitaciones where codigo = mis_gastos.hash(p_codigo) and vence > now() returning grupo into g;
  if g is null then return '{"error":"codigo"}'; end if;
  insert into mis_gastos.miembros (grupo, ficha, dato) values (g, mis_gastos.hash(p_ficha), p_dato) returning id into m;
  return jsonb_build_object('yo', m);
end $$;

-- Cada móvil cambia solo su propio perfil: nombre, ingreso y cómo dividen.
create or replace function public.mg_perfil(p_ficha text, p_dato text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare yo mis_gastos.miembros := mis_gastos.quien(p_ficha);
begin
  if yo.id is null then return '{"error":"acceso"}'; end if;
  update mis_gastos.miembros set dato = p_dato where id = yo.id;
  return '{}';
end $$;

-- Cada móvil sube y quita solo sus propios gastos.
create or replace function public.mg_subir(p_ficha text, p_gastos jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare yo mis_gastos.miembros := mis_gastos.quien(p_ficha);
begin
  if yo.id is null then return '{"error":"acceso"}'; end if;
  if jsonb_typeof(p_gastos) <> 'array' or jsonb_array_length(p_gastos) > 200 then return '{"error":"datos"}'; end if;
  insert into mis_gastos.gastos (miembro, id, dato, version)
    select yo.id, x->>'id', x->>'dato', nextval('mis_gastos.version') from jsonb_array_elements(p_gastos) x
    on conflict (miembro, id) do update set dato = excluded.dato, version = excluded.version;
  if (select count(*) from mis_gastos.gastos where miembro = yo.id) > 20000 then raise exception 'lleno'; end if;
  return '{}';
end $$;

-- Lo que compartió la otra persona desde la última vez.
create or replace function public.mg_traer(p_ficha text, p_desde bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare yo mis_gastos.miembros := mis_gastos.quien(p_ficha); otro mis_gastos.miembros; g jsonb;
begin
  if yo.id is null then return '{"error":"acceso"}'; end if;
  select * into otro from mis_gastos.miembros where grupo = yo.grupo and id <> yo.id;
  if otro.id is null then return '{"otro":null,"gastos":[]}'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'dato', t.dato, 'version', t.version) order by t.version), '[]') into g
    from (select * from mis_gastos.gastos where miembro = otro.id and version > p_desde order by version limit 500) t;
  return jsonb_build_object('otro', jsonb_build_object('id', otro.id, 'dato', otro.dato), 'gastos', g);
end $$;

-- Separar los móviles borra de aquí todo lo de los dos.
create or replace function public.mg_salir(p_ficha text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare yo mis_gastos.miembros := mis_gastos.quien(p_ficha);
begin
  if yo.id is not null then delete from mis_gastos.grupos where id = yo.grupo; end if;
  return '{}';
end $$;

revoke all on function public.mg_crear(text, text), public.mg_invitar(text, text), public.mg_unirse(text, text, text),
  public.mg_perfil(text, text), public.mg_subir(text, jsonb), public.mg_traer(text, bigint), public.mg_salir(text) from public, authenticated;
grant execute on function public.mg_crear(text, text), public.mg_invitar(text, text), public.mg_unirse(text, text, text),
  public.mg_perfil(text, text), public.mg_subir(text, jsonb), public.mg_traer(text, bigint), public.mg_salir(text) to anon;
notify pgrst, 'reload schema';

select 'Listo. Ya puedes volver a la app.' as resultado;
