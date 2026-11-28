-- Separate approval by a different recipient uses that person's same PIN.
-- It is not a new login and does not extend the current actor's session.
create or replace function private.alfaro_pin_receptor_valido(perfil uuid,pin text)
returns boolean language plpgsql security definer set search_path='' as $$
declare fallos timestamptz[]; ahora timestamptz; valido boolean;
begin
 if auth.uid() is null or pin is null or pin !~ '^[0-9]{6}$' then return false; end if;
 perform pg_advisory_xact_lock(71342119);
 ahora:=clock_timestamp();
 select array(select f from unnest(i.fallos) f where f>ahora-interval '5 minutes')
 into fallos from private.alfaro_intentos_unificados i where i.id;
 if cardinality(fallos)>=12 then return false; end if;
 select exists(select 1 from private.alfaro_credenciales c
 where c.usuario_id=perfil and private.alfaro_perfil_habilitado(perfil) and c.hash=extensions.crypt(pin,c.hash)) into valido;
 if not valido then update private.alfaro_intentos_unificados set fallos=array_append(fallos,ahora) where id; end if;
 return valido;
end $$;
revoke all on function private.alfaro_pin_receptor_valido(uuid,text) from public,anon,authenticated;

create or replace function public.alfaro_validar_receptor(
 p_token text,p_turno_id uuid,p_modo text,p_nombre text,p_pin text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=private.alfaro_validar_sesion(p_token); candidato uuid; fallos timestamptz[]; ahora timestamptz;
begin
 if actor is null or p_pin is null or p_pin !~ '^[0-9]{6}$'
   or p_modo is null or p_modo not in ('admin','dependiente')
   or not exists(select 1 from public.alfaro_turnos_operativos t where t.id=p_turno_id
     and t.estado='activo' and (t.usuario_id=actor or private.alfaro_es_admin()))
 then return jsonb_build_object('error','No hay un turno autorizado'); end if;
 perform pg_advisory_xact_lock(71342119);
 ahora:=clock_timestamp();
 select array(select f from unnest(i.fallos) f where f>ahora-interval '5 minutes')
 into fallos from private.alfaro_intentos_unificados i where i.id;
 if cardinality(fallos)>=12 then return jsonb_build_object('error','Demasiados intentos. Espera cinco minutos.'); end if;
 select p.id into candidato from public.pin_users p join private.alfaro_credenciales c on c.usuario_id=p.id
 where private.alfaro_perfil_habilitado(p.id)
 and ((p_modo='admin' and p.role in ('admin','duena'))
 or (p_modo='dependiente' and p.role='dependiente' and lower(btrim(p.nombre))=lower(btrim(p_nombre))))
 and c.hash=extensions.crypt(p_pin,c.hash);
 if candidato is null then
   update private.alfaro_intentos_unificados set fallos=array_append(fallos,ahora) where id;
   return jsonb_build_object('error','Identidad o PIN del receptor incorrectos');
 end if;
 return jsonb_build_object('receptor_id',candidato);
end $$;
revoke all on function public.alfaro_validar_receptor(text,uuid,text,text,text) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.alfaro_turnos_relevar(
 p_token text,p_turno_id uuid,p_precuadre_id uuid,
 p_receptor_id uuid,p_pin_receptor text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_catalog AS $$
DECLARE v_actor public.pin_users%ROWTYPE; v_receptor public.pin_users%ROWTYPE;
 v_actual public.alfaro_turnos_operativos%ROWTYPE;
 v_pre public.turnos_dependiente%ROWTYPE;
 v_inicios jsonb; v_nuevo public.alfaro_turnos_operativos%ROWTYPE;
 v_modo text;
BEGIN
  SELECT * INTO v_actor FROM public.alfaro_turnos_usuario(p_token);
  IF v_actor.id IS NULL THEN RETURN jsonb_build_object('error','Revalida tu PIN.'); END IF;
  SELECT * INTO v_actual FROM public.alfaro_turnos_operativos WHERE id=p_turno_id FOR UPDATE;
  IF v_actual.id IS NULL OR v_actual.estado<>'activo' THEN
    RETURN jsonb_build_object('error','Este turno ya no está activo.');
  END IF;
  IF v_actual.usuario_id<>v_actor.id AND v_actor.role NOT IN ('admin','duena') THEN
    RETURN jsonb_build_object('error','El turno no te pertenece.');
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('alfaro_turno_operativo_'||v_actual.punto_venta));
  SELECT * INTO v_pre FROM public.turnos_dependiente WHERE id=p_precuadre_id
    AND estado='precuadrado' AND deleted_at IS NULL;
  IF v_pre.id IS NULL OR v_pre.punto_venta<>v_actual.punto_venta
     OR lower(trim(v_pre.dependiente))<>lower(trim(v_actual.dependiente)) THEN
    RETURN jsonb_build_object('error','El precuadre enviado no corresponde al turno activo.');
  END IF;
  v_modo:=v_pre.data->>'tipoRelevo';
  IF v_modo NOT IN ('dependiente','admin') THEN
    RETURN jsonb_build_object('error','Relevo no válido.');
  END IF;
  IF p_pin_receptor !~ '^[0-9]{6}$' THEN
    RETURN jsonb_build_object('error','Confirma el PIN del relevo.');
  END IF;
  SELECT * INTO v_receptor FROM public.pin_users WHERE id=p_receptor_id AND deleted_at IS NULL;
  IF v_receptor.id IS NULL OR (case when private.alfaro_validar_sesion(p_token) is not null
      then not private.alfaro_pin_receptor_valido(p_receptor_id,p_pin_receptor)
      else v_receptor.pin_hash is distinct from
        encode(sha256(convert_to('alfaro::'||p_receptor_id::text||'::'||p_pin_receptor,'UTF8')),'hex') end)
    OR (v_modo='admin' AND v_receptor.role NOT IN ('admin','duena'))
    OR (v_modo='dependiente' AND (v_receptor.role<>'dependiente'
       OR lower(trim(v_receptor.nombre))<>lower(trim(v_pre.entrante)))) THEN
    RETURN jsonb_build_object('error','Identidad o PIN del relevo incorrectos.');
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id',item->>'id','nombre',item->>'nombre','inicio',coalesce((item->>'final')::numeric,0),
    'precio',coalesce((item->>'precio')::numeric,0),'categoria',item->>'categoria',
    'codigoBarras',item->>'codigoBarras')),'[]'::jsonb)
    INTO v_inicios
    FROM jsonb_array_elements(coalesce(v_pre.data->'productos','[]'::jsonb)) item;
  UPDATE public.alfaro_turnos_operativos SET
    estado='entregado',fin=now(),finales=v_inicios,precuadre_id=v_pre.id
    WHERE id=v_actual.id;
  INSERT INTO public.alfaro_turnos_eventos(turno_id,punto_venta,usuario_id,accion,detalle)
    VALUES(v_actual.id,v_actual.punto_venta,v_actor.id,'entrega',
      jsonb_build_object('precuadre',v_pre.id,'recibe',v_receptor.nombre,'tipo',v_modo));
  IF v_modo='admin' THEN
    RETURN jsonb_build_object('entregado',true,'requiere_asignacion',true);
  END IF;
  INSERT INTO public.alfaro_turnos_operativos(
    punto_venta,usuario_id,dependiente,inicios,fuente,fuente_id,relevo_de,asignado_por,observacion)
    VALUES(v_actual.punto_venta,v_receptor.id,v_receptor.nombre,v_inicios,
      'relevo',v_pre.id,v_actual.id,v_actor.id,'Relevo validado con PIN y firma')
    RETURNING * INTO v_nuevo;
  INSERT INTO public.alfaro_turnos_eventos(turno_id,punto_venta,usuario_id,accion,detalle)
    VALUES(v_nuevo.id,v_actual.punto_venta,v_actor.id,'recepcion',
      jsonb_build_object('desde',v_actual.id,'precuadre',v_pre.id));
  RETURN jsonb_build_object('entregado',true,'nuevo_turno',to_jsonb(v_nuevo));
END $$;
revoke all on function public.alfaro_turnos_relevar(text,uuid,uuid,uuid,text) from public,anon;
grant execute on function public.alfaro_turnos_relevar(text,uuid,uuid,uuid,text) to authenticated;
