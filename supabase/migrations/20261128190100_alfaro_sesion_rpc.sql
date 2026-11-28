-- Unified authentication RPCs. Requires private credentials provisioned by a trusted operator.
create function public.alfaro_iniciar_sesion(pin text)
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
 where p.deleted_at is null and p.role in ('admin','duena','dependiente') and c.hash=extensions.crypt(pin,c.hash);
 if not found then
 update private.alfaro_intentos_unificados set fallos=array_append(fallos,ahora) where id;
 return jsonb_build_object('error','PIN incorrecto');
 end if;
 token:=encode(extensions.gen_random_bytes(32),'hex');
 vencimiento:=ahora+case when perfil.role='dependiente' then interval '24 hours' else interval '12 hours' end;
 insert into private.alfaro_sesiones(dispositivo_id,usuario_id,token_hash,rol,inicio,ultima_actividad,vence)
 values(uid,perfil.id,sha256(convert_to(token,'UTF8')),perfil.role,ahora,ahora,vencimiento)
 on conflict(dispositivo_id) do update set usuario_id=excluded.usuario_id,token_hash=excluded.token_hash,rol=excluded.rol,inicio=excluded.inicio,ultima_actividad=excluded.ultima_actividad,vence=excluded.vence;
 return jsonb_build_object('token',token,'usuario_id',perfil.id,'rol',perfil.role,'nombre',perfil.nombre,'vence',vencimiento);
end $$;
create function public.alfaro_renovar_actividad(token text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 update private.alfaro_sesiones s set ultima_actividad=clock_timestamp()
 where s.dispositivo_id=auth.uid() and s.token_hash=sha256(convert_to(token,'UTF8'))
 and s.vence>clock_timestamp()
 and s.ultima_actividad>clock_timestamp()-case when s.rol='dependiente' then interval '60 minutes' else interval '30 minutes' end
 and exists(select 1 from public.pin_users p where p.id=s.usuario_id and p.deleted_at is null and p.role=s.rol);
 return found;
end $$;
create function public.alfaro_cerrar_sesion(token text)
returns void language sql security definer set search_path='' as $$
 delete from private.alfaro_sesiones s where s.dispositivo_id=auth.uid() and s.token_hash=sha256(convert_to(token,'UTF8'));
$$;
revoke all on function public.alfaro_iniciar_sesion(text),public.alfaro_renovar_actividad(text),public.alfaro_cerrar_sesion(text) from public,anon,authenticated;
grant execute on function public.alfaro_iniciar_sesion(text),public.alfaro_renovar_actividad(text),public.alfaro_cerrar_sesion(text) to authenticated;
