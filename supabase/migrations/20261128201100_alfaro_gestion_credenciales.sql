-- Staged: credentials and profile administration. No new public grants.
create or replace function private.alfaro_perfil_habilitado(perfil uuid)
returns boolean language sql security definer set search_path='' as $$
 select exists (
   select 1 from public.pin_users p
   where p.id=perfil and p.deleted_at is null and p.role in ('admin','duena','dependiente')
   and (p.role<>'dependiente' or not exists (
     select 1 from public.app_settings a
     cross join lateral jsonb_array_elements_text(
       case when jsonb_typeof(a.settings->'dependientesInactivos')='array'
       then a.settings->'dependientesInactivos' else '[]'::jsonb end
     ) x(nombre)
     where a.id='global' and lower(btrim(x.nombre))=lower(btrim(p.nombre))
   ))
 )
$$;
revoke all on function private.alfaro_perfil_habilitado(uuid) from public,anon,authenticated;

create or replace function private.alfaro_validar_sesion(token text)
returns uuid language sql security definer set search_path='' as $$
 select s.usuario_id from private.alfaro_sesiones s
 join public.pin_users p on p.id=s.usuario_id
 where s.dispositivo_id=auth.uid() and s.token_hash=sha256(convert_to(token,'UTF8'))
 and private.alfaro_perfil_habilitado(p.id) and p.role=s.rol
 and s.vence>clock_timestamp()
 and s.ultima_actividad>clock_timestamp()-case when s.rol='dependiente' then interval '60 minutes' else interval '30 minutes' end
$$;
revoke all on function private.alfaro_validar_sesion(text) from public,anon,authenticated;

create or replace function private.alfaro_perfil_dispositivo()
returns uuid language sql security definer set search_path='' as $$
 select s.usuario_id from private.alfaro_sesiones s
 join public.pin_users p on p.id=s.usuario_id
 where s.dispositivo_id=auth.uid() and private.alfaro_perfil_habilitado(p.id) and p.role=s.rol
 and s.vence>clock_timestamp()
 and s.ultima_actividad>clock_timestamp()-case when s.rol='dependiente' then interval '60 minutes' else interval '30 minutes' end
$$;
revoke all on function private.alfaro_perfil_dispositivo() from public,anon,authenticated;

create or replace function public.alfaro_iniciar_sesion(pin text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 uid uuid := auth.uid();
 perfil public.pin_users%rowtype;
 token text;
 ahora timestamptz;
 fallos timestamptz[];
 vencimiento timestamptz;
begin
 if uid is null or pin is null or pin !~ '^[0-9]{6}$' then return jsonb_build_object('error','PIN no válido'); end if;
 perform pg_advisory_xact_lock(71342119);
 ahora := clock_timestamp();
 select array(select f from unnest(i.fallos) f where f>ahora-interval '5 minutes') into fallos from private.alfaro_intentos_unificados i where i.id;
 if cardinality(fallos)>=12 then return jsonb_build_object('error','Demasiados intentos. Espera cinco minutos.'); end if;
 select p.* into perfil from public.pin_users p join private.alfaro_credenciales c on c.usuario_id=p.id
 where private.alfaro_perfil_habilitado(p.id) and c.hash=extensions.crypt(pin,c.hash);
 if not found then
 update private.alfaro_intentos_unificados set fallos=array_append(fallos,ahora) where id;
 return jsonb_build_object('error','PIN incorrecto');
 end if;
 token:=encode(extensions.gen_random_bytes(32),'hex');
 vencimiento:=ahora+case when perfil.role='dependiente' then interval '24 hours' else interval '12 hours' end;
 insert into private.alfaro_sesiones(dispositivo_id,usuario_id,token_hash,rol,inicio,ultima_actividad,vence)
 values(uid,perfil.id,sha256(convert_to(token,'UTF8')),perfil.role,ahora,ahora,vencimiento)
 on conflict(dispositivo_id) do update set usuario_id=excluded.usuario_id,token_hash=excluded.token_hash,rol=excluded.rol,inicio=excluded.inicio,ultima_actividad=excluded.ultima_actividad,vence=excluded.vence;
 -- A new operator on a shared device must not receive the previous profile's push.
 update public.alfaro_notif_dispositivos set habilitado=false,actualizado_en=ahora
 where auth_uid=uid and usuario_id<>perfil.id;
 return jsonb_build_object('token',token,'usuario_id',perfil.id,'rol',perfil.role,'nombre',perfil.nombre,'vence',vencimiento);
end $$;

revoke all on function public.alfaro_iniciar_sesion(text) from public,anon,authenticated;

create or replace function public.alfaro_renovar_actividad(token text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 update private.alfaro_sesiones s set ultima_actividad=clock_timestamp()
 where s.dispositivo_id=auth.uid() and s.token_hash=sha256(convert_to(token,'UTF8'))
 and s.usuario_id=private.alfaro_validar_sesion(token);
 return found;
end $$;
revoke all on function public.alfaro_renovar_actividad(text) from public,anon,authenticated;

create or replace function public.alfaro_cerrar_sesion(token text)
returns void language plpgsql security definer set search_path='' as $$
declare perfil uuid;
begin
 delete from private.alfaro_sesiones s
 where s.dispositivo_id=auth.uid() and s.token_hash=sha256(convert_to(token,'UTF8'))
 returning usuario_id into perfil;
 if perfil is not null then
   update public.alfaro_notif_dispositivos set habilitado=false,actualizado_en=now()
   where auth_uid=auth.uid() and usuario_id=perfil;
 end if;
end $$;
revoke all on function public.alfaro_cerrar_sesion(text) from public,anon,authenticated;

create or replace function private.alfaro_revocar_perfil(perfil uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 delete from private.alfaro_sesiones where usuario_id=perfil;
 delete from private.sesiones_caja_pin where usuario_id=perfil;
 delete from public.alfaro_turnos_sesiones where usuario_id=perfil;
 delete from public.alfaro_notif_sesiones where usuario_id=perfil;
 update public.alfaro_notif_dispositivos set habilitado=false,actualizado_en=now()
 where usuario_id=perfil;
end $$;
revoke all on function private.alfaro_revocar_perfil(uuid) from public,anon,authenticated;

-- SQL-editor-only issuance for initial migration. No PIN is stored in GitHub.
create or replace function private.alfaro_emitir_pin(perfil uuid)
returns text language plpgsql set search_path='' as $$
declare bytes bytea; n bigint; candidate text; attempt integer;
begin
 for attempt in 1..20 loop
   bytes:=extensions.gen_random_bytes(4);
   n:=get_byte(bytes,0)::bigint*16777216+get_byte(bytes,1)::bigint*65536+
     get_byte(bytes,2)::bigint*256+get_byte(bytes,3);
   -- Rejection sampling avoids modulo bias.
   if n>=4294000000 then continue; end if;
   candidate:=lpad((n%1000000)::text,6,'0');
   begin
     perform private.alfaro_configurar_credencial(perfil,candidate);
     perform private.alfaro_revocar_perfil(perfil);
     return candidate;
   exception when raise_exception then
     if sqlerrm<>'Elige un PIN nuevo y único' then raise; end if;
   end;
 end loop;
 raise exception 'No se pudo emitir un PIN único';
end $$;
revoke all on function private.alfaro_emitir_pin(uuid) from public,anon,authenticated;

create or replace function public.alfaro_gestionar_usuario(
 p_token text,p_accion text,p_perfil uuid,p_nombre text default null,
 p_rol text default null,p_pin text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor public.pin_users%rowtype; objetivo public.pin_users%rowtype;
begin
 select * into actor from public.pin_users where id=private.alfaro_validar_sesion(p_token);
 if actor.id is null or actor.role not in ('admin','duena') then raise insufficient_privilege; end if;
 perform pg_advisory_xact_lock(71342119);
 if p_accion='crear' then
   if p_perfil is null or p_nombre is null or btrim(p_nombre)='' or length(p_nombre)>160
      or p_rol is null or p_rol not in ('admin','duena','dependiente') then
      raise exception 'Datos de usuario no válidos';
   end if;
   if exists(select 1 from public.pin_users where deleted_at is null and lower(btrim(nombre))=lower(btrim(p_nombre))) then
      raise exception 'El nombre ya pertenece a un usuario';
   end if;
   insert into public.pin_users(id,nombre,role,pin_hash)
    values(p_perfil,btrim(p_nombre),p_rol,encode(extensions.gen_random_bytes(32),'hex'))
    returning * into objetivo;
   perform private.alfaro_configurar_credencial(objetivo.id,p_pin);
 elsif p_accion in ('editar','pin','eliminar') then
   select * into objetivo from public.pin_users where id=p_perfil and deleted_at is null for update;
   if objetivo.id is null then raise exception 'Usuario no disponible'; end if;
   if p_accion='eliminar' then
     if objetivo.id=actor.id or objetivo.role in ('admin','duena') then
       raise exception 'No se puede eliminar un perfil administrativo desde este flujo';
     end if;
     update public.pin_users set deleted_at=clock_timestamp() where id=objetivo.id;
     perform private.alfaro_revocar_perfil(objetivo.id);
   elsif p_accion='pin' then
     perform private.alfaro_configurar_credencial(objetivo.id,p_pin);
     perform private.alfaro_revocar_perfil(objetivo.id);
   else
     if p_nombre is null or btrim(p_nombre)='' or length(p_nombre)>160 then raise exception 'Nombre no válido'; end if;
     if exists(select 1 from public.pin_users where deleted_at is null and id<>objetivo.id and lower(btrim(nombre))=lower(btrim(p_nombre))) then
        raise exception 'El nombre ya pertenece a un usuario';
     end if;
     if p_rol is not null and p_rol<>objetivo.role then raise exception 'El cambio de rol requiere revisión administrativa'; end if;
     update public.pin_users set nombre=btrim(p_nombre) where id=objetivo.id returning * into objetivo;
   end if;
 else raise exception 'Acción no válida'; end if;
 insert into public.auditoria(usuario_id,usuario_nombre,accion,entidad,entidad_id,detalle)
 values(actor.id,actor.nombre,'usuario_'||p_accion,'pin_users',objetivo.id,jsonb_build_object('nombre',objetivo.nombre,'rol',objetivo.role));
 return jsonb_build_object('id',objetivo.id,'nombre',objetivo.nombre,'role',objetivo.role);
end $$;
revoke all on function public.alfaro_gestionar_usuario(text,text,uuid,text,text,text) from public,anon,authenticated;
