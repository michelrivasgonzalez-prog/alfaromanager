-- Staging foundation: private unified credentials. No legacy access is removed
-- until the client, all RPCs and RLS have been migrated and tested.
create table private.alfaro_credenciales (
 usuario_id uuid primary key references public.pin_users(id) on delete cascade,
 hash text not null,
 actualizado timestamptz not null default now()
);
alter table private.alfaro_credenciales enable row level security;
revoke all on private.alfaro_credenciales from public, anon, authenticated;

create table private.alfaro_sesiones (
 dispositivo_id uuid primary key references auth.users(id) on delete cascade,
 usuario_id uuid not null references private.alfaro_credenciales(usuario_id) on delete cascade,
 token_hash bytea not null,
 rol text not null check (rol in ('admin','duena','dependiente')),
 inicio timestamptz not null,
 ultima_actividad timestamptz not null,
 vence timestamptz not null
);
alter table private.alfaro_sesiones enable row level security;
revoke all on private.alfaro_sesiones from public, anon, authenticated;

create table private.alfaro_intentos_unificados (
 id boolean primary key check(id),
 fallos timestamptz[] not null default '{}'
);
insert into private.alfaro_intentos_unificados(id) values(true);
alter table private.alfaro_intentos_unificados enable row level security;
revoke all on private.alfaro_intentos_unificados from public, anon, authenticated;

-- Trusted provisioning only. Rotate credentials rather than copying public hashes.
create function private.alfaro_configurar_credencial(perfil uuid, pin text)
returns void language plpgsql set search_path = '' as $$
begin
 if pin is null or pin !~ '^[0-9]{6}$' then raise exception 'PIN de seis dígitos requerido'; end if;
 perform pg_advisory_xact_lock(71342119);
 if not exists(select 1 from public.pin_users where id=perfil and deleted_at is null and role in ('admin','duena','dependiente')) then
   raise exception 'Perfil no disponible';
 end if;
 if exists(select 1 from private.alfaro_credenciales c where c.hash=extensions.crypt(pin,c.hash))
 or exists(select 1 from public.pin_users p where p.pin_hash=encode(sha256(convert_to('alfaro::'||p.id::text||'::'||pin,'UTF8')),'hex'))
 or exists(select 1 from private.pines_caja c where c.hash=extensions.crypt(pin,c.hash)) then
   raise exception 'Elige un PIN nuevo y único';
 end if;
 insert into private.alfaro_credenciales(usuario_id,hash) values(perfil,extensions.crypt(pin,extensions.gen_salt('bf',12)))
 on conflict(usuario_id) do update set hash=excluded.hash,actualizado=now();
 delete from private.alfaro_sesiones where usuario_id=perfil;
end $$;
revoke all on function private.alfaro_configurar_credencial(uuid,text) from public,anon,authenticated;

-- Kept private until the complete cutover. No public endpoint yet.
create function private.alfaro_validar_sesion(token text)
returns uuid language sql set search_path = '' as $$
 select s.usuario_id from private.alfaro_sesiones s
 join public.pin_users p on p.id=s.usuario_id
 where s.dispositivo_id=auth.uid() and s.token_hash=sha256(convert_to(token,'UTF8'))
 and p.deleted_at is null and p.role=s.rol
 and s.vence>clock_timestamp()
 and s.ultima_actividad>clock_timestamp()-case when s.rol='dependiente' then interval '60 minutes' else interval '30 minutes' end
$$;
revoke all on function private.alfaro_validar_sesion(text) from public,anon,authenticated;
