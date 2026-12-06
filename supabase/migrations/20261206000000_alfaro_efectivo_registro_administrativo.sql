CREATE FUNCTION public.alfaro_efectivo_registrar_admin(
  p_token text, p_id uuid, p_turno_id uuid, p_den jsonb, p_nota text
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_actor public.pin_users%ROWTYPE;
  v_turno public.alfaro_turnos_operativos%ROWTYPE;
  v_entrega public.alfaro_efectivo_entregas%ROWTYPE;
  v_total numeric;
  v_nota text := left(btrim(coalesce(p_nota, '')), 500);
BEGIN
  SELECT * INTO v_actor FROM public.alfaro_turnos_usuario(p_token);
  IF v_actor.id IS NULL OR v_actor.role NOT IN ('admin','duena') THEN
    RAISE EXCEPTION 'Solo administración o dueña puede registrar efectivo recibido.';
  END IF;
  IF p_id IS NULL OR p_turno_id IS NULL THEN
    RAISE EXCEPTION 'Falta el identificador de la entrega o del turno.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  SELECT * INTO v_entrega FROM public.alfaro_efectivo_entregas WHERE id=p_id;
  IF FOUND THEN
    IF v_entrega.turno_operativo_id=p_turno_id
      AND v_entrega.denominaciones_declaradas=p_den
      AND v_entrega.nota_conteo=v_nota
      AND EXISTS (SELECT 1 FROM public.alfaro_efectivo_auditoria
        WHERE entrega_id=p_id AND actor_id=v_actor.id AND accion='registro_administrativo')
    THEN RETURN jsonb_build_object('entrega', to_jsonb(v_entrega)); END IF;
    RAISE EXCEPTION 'Este identificador ya corresponde a otro registro.';
  END IF;

  SELECT * INTO v_turno FROM public.alfaro_turnos_operativos
    WHERE id=p_turno_id AND estado='activo' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Selecciona un turno activo.'; END IF;
  v_total := public.alfaro_efectivo_sumar(p_den);
  IF v_total=0 THEN RAISE EXCEPTION 'Introduce al menos un billete.'; END IF;

  INSERT INTO public.alfaro_efectivo_entregas (
    id, turno_operativo_id, punto_venta, dependiente_id, dependiente,
    denominaciones_declaradas, total_declarado, estado, observacion,
    denominaciones_recibidas, total_recibido, recibido_por_id, recibido_por,
    recibido_en, nota_conteo
  ) VALUES (
    p_id, v_turno.id, v_turno.punto_venta, v_turno.usuario_id, v_turno.dependiente,
    p_den, v_total, 'confirmada', 'Registrada por administración tras conteo físico',
    p_den, v_total, v_actor.id, v_actor.nombre, now(), v_nota
  ) RETURNING * INTO v_entrega;

  INSERT INTO public.alfaro_efectivo_auditoria(entrega_id, accion, actor_id, detalle)
    VALUES (p_id, 'registro_administrativo', v_actor.id,
      jsonb_build_object('total_recibido', v_total, 'denominaciones', p_den, 'nota', v_nota));
  RETURN jsonb_build_object('entrega', to_jsonb(v_entrega));
END;
$$;
REVOKE ALL ON FUNCTION public.alfaro_efectivo_registrar_admin(text,uuid,uuid,jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.alfaro_efectivo_registrar_admin(text,uuid,uuid,jsonb,text) TO authenticated;
