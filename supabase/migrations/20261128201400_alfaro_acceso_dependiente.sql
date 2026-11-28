-- Staged employee read/write endpoints; no cost or monthly report data.
create or replace function public.alfaro_configuracion_dependiente(token text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare perfil uuid:=private.alfaro_validar_sesion(token); result jsonb;
begin
 if perfil is null or not exists(select 1 from public.pin_users where id=perfil and role='dependiente') then raise insufficient_privilege; end if;
 select jsonb_build_object('settings',coalesce((select jsonb_object_agg(k,v)
   from jsonb_each(a.settings) as item(k,v)
   where k in ('categorias','dependienteFotos','dependientePunto','dependientesAmbosPuntos',
     'dependienteNombres','dependientesInactivos','dependientesPermisoCobrar','diasNoTrabajados',
     'diasNoTrabajadosPunto','ocultarAlmacen','porcentajeTransferencia','porcentajeVenta',
     'salarioBase','salarioExcepcionesProductos','salarioModo')),'{}'::jsonb),
   'updated_at',a.updated_at) into result from public.app_settings a where a.id='global';
 return result;
end $$;

create or replace function public.alfaro_catalogo_dependiente(token text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare perfil uuid:=private.alfaro_validar_sesion(token); result jsonb;
begin
 if perfil is null or not exists(select 1 from public.pin_users where id=perfil and role='dependiente') then raise insufficient_privilege; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'nombre',c.nombre,
  'precio',c.precio,'punto',c.punto,'orden',c.orden,'categoria',c.categoria,
  'codigo_barras',c.codigo_barras,'codigos_barras',c.codigos_barras,'foto_url',c.foto_url,
  'costo',0)),'[]'::jsonb) into result from public.catalogo c where c.deleted_at is null;
 return result;
end $$;

create or replace function public.alfaro_enviar_precuadre(p_token text,p_payload jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare actor public.pin_users%rowtype; turno public.alfaro_turnos_operativos%rowtype;
 anterior public.turnos_dependiente%rowtype; liquidacion uuid; datos jsonb; dias integer;
begin
 select * into actor from public.pin_users where id=private.alfaro_validar_sesion(p_token);
 if actor.id is null or actor.role<>'dependiente' then raise insufficient_privilege; end if;
 if jsonb_typeof(p_payload) is distinct from 'object' then raise exception 'Precuadre no válido'; end if;
 liquidacion:=(p_payload->>'id')::uuid;
 datos:=p_payload->'data';
 dias:=coalesce((p_payload->>'dias_trabajados')::integer,1);
 if liquidacion is null or jsonb_typeof(datos) is distinct from 'object' or dias<1
   or jsonb_typeof(datos->'productos') is distinct from 'array' then raise exception 'Precuadre incompleto'; end if;
 select * into turno from public.alfaro_turnos_operativos where id=(datos->>'turnoOperativoId')::uuid
   and usuario_id=actor.id for update;
 if turno.id is null or turno.punto_venta is distinct from p_payload->>'punto_venta' then raise insufficient_privilege; end if;
 select * into anterior from public.turnos_dependiente where id=liquidacion;
 if found then
   if anterior.data=datos and anterior.punto_venta=turno.punto_venta
     and lower(btrim(anterior.dependiente))=lower(btrim(turno.dependiente)) then return true; end if;
   raise exception 'Ya existe una liquidación distinta con ese identificador';
 end if;
 if turno.estado<>'activo' then raise exception 'Este turno ya no está activo'; end if;
 insert into public.turnos_dependiente(id,punto_venta,dependiente,entrante,dias_trabajados,estado,data,enviado_en,updated_at)
 values(liquidacion,turno.punto_venta,turno.dependiente,p_payload->>'entrante',dias,'precuadrado',datos,now(),now());
 return true;
end $$;

revoke all on function public.alfaro_configuracion_dependiente(text),
 public.alfaro_catalogo_dependiente(text),public.alfaro_enviar_precuadre(text,jsonb)
 from public,anon,authenticated;
