-- Stage unified authorization for all existing token-based operational RPCs.
-- Legacy entry points remain unchanged until an explicit, audited cutover.
-- No public login grants, no data rewrite, no migration-history manipulation.
create or replace function public.alfaro_turnos_usuario(p_token text)
returns public.pin_users
language plpgsql security definer set search_path='' as $$
declare v_user public.pin_users%rowtype;
begin
 if auth.uid() is null or p_token is null or length(p_token)<16 then return null; end if;
 select p.* into v_user from public.pin_users p
 where p.id=private.alfaro_validar_sesion(p_token);
 if found then return v_user; end if;
 select u.* into v_user from public.alfaro_turnos_sesiones s
 join public.pin_users u on u.id=s.usuario_id
 where s.auth_uid=auth.uid() and s.vence>clock_timestamp() and u.deleted_at is null
 and s.token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex');
 return v_user;
end $$;
revoke all on function public.alfaro_turnos_usuario(text) from public,anon,authenticated;

create or replace function public.alfaro_notif_autorizar(p_token text)
returns table(usuario_id uuid,rol text,nombre text)
language plpgsql security definer set search_path='' as $$
begin
 return query select p.id,p.role,p.nombre from public.pin_users p
 where p.id=private.alfaro_validar_sesion(p_token);
 if found then return; end if;
 return query select u.id,u.role,u.nombre from public.alfaro_notif_sesiones s
 join public.pin_users u on u.id=s.usuario_id
 where s.auth_uid=auth.uid() and s.vence>clock_timestamp()
 and u.deleted_at is null and s.token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex')
 limit 1;
end $$;
revoke all on function public.alfaro_notif_autorizar(text) from public,anon,authenticated;

-- Identity suitable for later RLS policies. Device identity alone is NOT enough:
-- a current, non-revoked private session is mandatory.
create or replace function private.alfaro_perfil_dispositivo()
returns uuid language sql security definer set search_path='' as $$
 select s.usuario_id from private.alfaro_sesiones s
 join public.pin_users p on p.id=s.usuario_id
 where s.dispositivo_id=auth.uid() and p.deleted_at is null and p.role=s.rol
 and s.vence>clock_timestamp()
 and s.ultima_actividad>clock_timestamp()-case when s.rol='dependiente' then interval '60 minutes' else interval '30 minutes' end
$$;
revoke all on function private.alfaro_perfil_dispositivo() from public,anon,authenticated;

-- Non-renewing check: background polling must not keep an idle session alive.
create or replace function public.alfaro_comprobar_sesion(token text)
returns boolean language sql security definer set search_path='' as $$
 select private.alfaro_validar_sesion(token) is not null
$$;
revoke all on function public.alfaro_comprobar_sesion(text) from public,anon,authenticated;

-- A user directory without PIN hashes. Enable only at cutover.
create or replace function public.alfaro_directorio(token text)
returns table(id uuid,nombre text,role text)
language sql security definer set search_path='' as $$
 select p.id,p.nombre,p.role from public.pin_users p
 where p.deleted_at is null and private.alfaro_validar_sesion(token) is not null
$$;
revoke all on function public.alfaro_directorio(text) from public,anon,authenticated;
