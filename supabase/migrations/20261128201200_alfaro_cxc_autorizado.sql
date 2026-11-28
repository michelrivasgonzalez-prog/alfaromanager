-- Staged: enforce server identity on all CxC mutations, preserving the
-- existing accounting routines. These endpoints stay ungranted until cutover.
create or replace function private.alfaro_es_admin()
returns boolean language sql security definer set search_path='' as $$
 select exists(select 1 from public.pin_users where id=private.alfaro_perfil_dispositivo() and role in ('admin','duena'))
$$;
revoke all on function private.alfaro_es_admin() from public,anon,authenticated;

create or replace function private.alfaro_es_nombre(nombre_perfil text)
returns boolean language sql security definer set search_path='' as $$
 select exists(select 1 from public.pin_users p where p.id=private.alfaro_perfil_dispositivo()
 and lower(btrim(p.nombre))=lower(btrim(nombre_perfil)))
$$;
revoke all on function private.alfaro_es_nombre(text) from public,anon,authenticated;

create or replace function private.alfaro_puede_cobrar()
returns boolean language sql security definer set search_path='' as $$
 select private.alfaro_es_admin() or exists (
   select 1 from public.pin_users p
   join public.app_settings a on a.id='global'
   cross join lateral jsonb_array_elements_text(
     case when jsonb_typeof(a.settings->'dependientesPermisoCobrar')='array'
       then a.settings->'dependientesPermisoCobrar' else '[]'::jsonb end
   ) x(nombre)
   where p.id=private.alfaro_perfil_dispositivo() and p.role='dependiente'
   and lower(btrim(p.nombre))=lower(btrim(x.nombre))
 )
$$;
revoke all on function private.alfaro_puede_cobrar() from public,anon,authenticated;

create or replace function private.alfaro_puede_ver_cliente(cliente uuid)
returns boolean language sql security definer set search_path='' as $$
 select private.alfaro_puede_cobrar() or exists(
   select 1 from public.clientes c join public.pin_users p on p.id=private.alfaro_perfil_dispositivo()
   where c.id=cliente and c.deleted_at is null and private.nombre_deudor(c.nombre)=private.nombre_deudor(p.nombre)
 )
$$;
revoke all on function private.alfaro_puede_ver_cliente(uuid) from public,anon,authenticated;

create or replace function private.alfaro_puede_ver_abono(abono uuid)
returns boolean language sql security definer set search_path='' as $$
 select exists(select 1 from public.abonos a where a.id=abono and private.alfaro_puede_ver_cliente(a.cliente_id))
$$;
revoke all on function private.alfaro_puede_ver_abono(uuid) from public,anon,authenticated;

create or replace function private.alfaro_actor_admin(token text)
returns uuid language plpgsql security definer set search_path='' as $$
declare perfil uuid:=private.alfaro_validar_sesion(token);
begin
 if perfil is null or not private.alfaro_es_admin() then raise insufficient_privilege; end if;
 return perfil;
end $$;
revoke all on function private.alfaro_actor_admin(text) from public,anon,authenticated;

create or replace function public.alfaro_registrar_abono(
 p_token text,_cliente_id uuid,_monto numeric,_aplicaciones jsonb,
 _nota text default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=private.alfaro_actor_admin(p_token); nombre text;
begin
 select p.nombre into nombre from public.pin_users p where p.id=actor;
 return public.registrar_abono(_cliente_id,_monto,_aplicaciones,actor,nombre,_nota,null::timestamptz);
end $$;

create or replace function public.alfaro_revertir_abono(
 p_token text,_abono_id uuid,_nota text default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=private.alfaro_actor_admin(p_token); nombre text;
begin
 select p.nombre into nombre from public.pin_users p where p.id=actor;
 perform 1 from public.abonos where id=_abono_id for update;
 if exists(select 1 from public.abonos where reversa_de=_abono_id and deleted_at is null) then
   raise exception 'El abono ya fue revertido';
 end if;
 return public.revertir_abono(_abono_id,actor,nombre,_nota);
end $$;

create or replace function public.alfaro_crear_solicitud_abono(
 p_token text,p_cliente_id uuid,p_monto numeric,p_aplicaciones jsonb,p_nota text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor public.pin_users%rowtype; solicitud public.abonos_pendientes%rowtype;
begin
 select * into actor from public.pin_users where id=private.alfaro_validar_sesion(p_token);
 if actor.id is null or actor.role<>'dependiente' or not private.alfaro_puede_ver_cliente(p_cliente_id) then
   raise insufficient_privilege;
 end if;
 if not exists(select 1 from public.clientes where id=p_cliente_id and deleted_at is null) then raise exception 'Cliente no disponible'; end if;
 if p_monto is null or p_monto<=0 or p_monto>999999999999.99 or p_monto<>round(p_monto,2)
   or jsonb_typeof(p_aplicaciones) is distinct from 'array' then raise exception 'Importe o aplicaciones no válidas'; end if;
 if exists(
   select 1 from jsonb_to_recordset(p_aplicaciones) r(deuda_id uuid,monto numeric)
   left join public.deudas d on d.id=r.deuda_id and d.cliente_id=p_cliente_id and d.deleted_at is null
   group by r.deuda_id
   having count(*)<>1 or not bool_and(coalesce(r.monto>0 and r.monto=round(r.monto,2)
     and d.id is not null and d.saldo>=r.monto,false))
 ) or coalesce((select sum(r.monto) from jsonb_to_recordset(p_aplicaciones) r(deuda_id uuid,monto numeric)),0)>p_monto
 then raise exception 'Revisa las aplicaciones del abono'; end if;
 insert into public.abonos_pendientes(cliente_id,monto,aplicaciones,dependiente_id,dependiente_nombre,nota)
 values(p_cliente_id,p_monto,p_aplicaciones,actor.id,actor.nombre,p_nota)
 returning * into solicitud;
 return to_jsonb(solicitud);
end $$;

create or replace function public.alfaro_aprobar_abono_pendiente(
 p_token text,_solicitud_id uuid
) returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=private.alfaro_actor_admin(p_token); nombre text; solicitud public.abonos_pendientes%rowtype;
begin
 select p.nombre into nombre from public.pin_users p where p.id=actor;
 select * into solicitud from public.abonos_pendientes where id=_solicitud_id for update;
 if not found then raise exception 'Solicitud de abono no encontrada'; end if;
 if solicitud.estado='aprobado' then return; end if;
 if solicitud.estado<>'pendiente' then raise exception 'La solicitud ya no está pendiente'; end if;
 perform public.registrar_abono(solicitud.cliente_id,solicitud.monto,solicitud.aplicaciones,
   actor,nombre||' (Cobrado por '||solicitud.dependiente_nombre||')',solicitud.nota,null::timestamptz);
 update public.abonos_pendientes set estado='aprobado',aprobado_por_id=actor,
 aprobado_por_nombre=nombre,aprobado_at=now() where id=_solicitud_id;
end $$;

create or replace function public.alfaro_rechazar_abono_pendiente(p_token text,p_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=private.alfaro_actor_admin(p_token);
begin
 update public.abonos_pendientes set estado='rechazado' where id=p_id and estado='pendiente';
 if not found then raise exception 'La solicitud ya no está pendiente'; end if;
end $$;

create or replace function public.alfaro_cerrar_cuadre_con_abono(
 p_token text,datos jsonb,cliente_id uuid,aplicaciones jsonb,disponible numeric
) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform private.alfaro_actor_admin(p_token);
 return public.cerrar_cuadre_con_abono(datos,cliente_id,aplicaciones,disponible);
end $$;

revoke all on function public.alfaro_registrar_abono(text,uuid,numeric,jsonb,text),
 public.alfaro_revertir_abono(text,uuid,text),
 public.alfaro_crear_solicitud_abono(text,uuid,numeric,jsonb,text),
 public.alfaro_aprobar_abono_pendiente(text,uuid),
 public.alfaro_rechazar_abono_pendiente(text,uuid),
 public.alfaro_cerrar_cuadre_con_abono(text,jsonb,uuid,jsonb,numeric)
 from public,anon,authenticated;
