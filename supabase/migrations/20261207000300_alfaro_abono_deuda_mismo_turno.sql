-- Registra la cuenta y su abono dentro de la misma transacción del cierre.
CREATE FUNCTION public.alfaro_cerrar_cuadre_con_deuda_turno(
  p_token text, datos jsonb, cliente_id uuid, aplicaciones jsonb,
  disponible numeric, nueva_deuda jsonb
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_cuadre uuid := (datos ->> 'id')::uuid;
  v_deuda uuid := (nueva_deuda ->> 'id')::uuid;
  v_total numeric := (nueva_deuda ->> 'total')::numeric;
  v_concepto text := btrim(coalesce(nueva_deuda ->> 'concepto',''));
  v_cliente uuid := cliente_id;
  v_aplicado numeric;
  v_previa public.deudas%ROWTYPE;
  v_guardado jsonb;
  v_etiqueta text;
BEGIN
  PERFORM private.alfaro_actor_admin(p_token);
  IF v_cuadre IS NULL OR v_deuda IS NULL OR length(v_concepto) NOT BETWEEN 3 AND 120
     OR NOT coalesce(private.validar_importe_deuda(v_total),false) THEN
    RAISE EXCEPTION 'Indica un concepto y un importe válido para la deuda del turno.';
  END IF;
  IF coalesce(datos->'fondoFaltantePropuesto','null') <> 'null'::jsonb
     OR coalesce(datos->'fondoFaltante','null') <> 'null'::jsonb THEN
    RAISE EXCEPTION 'La deuda nueva del turno y el Fondo se deben liquidar por separado.';
  END IF;
  SELECT a.monto INTO v_aplicado FROM jsonb_to_recordset(aplicaciones) a(deuda_id uuid,monto numeric)
    WHERE a.deuda_id=v_deuda;
  IF NOT coalesce(private.validar_importe_deuda(v_aplicado),false) OR v_aplicado>v_total THEN
    RAISE EXCEPTION 'El descuento debe ser positivo y no superar la deuda del turno.';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(v_cuadre::text,43149050));
  v_etiqueta := 'Cuenta del turno · ' || v_concepto;
  SELECT * INTO v_previa FROM public.deudas WHERE id=v_deuda FOR UPDATE;
  IF FOUND THEN
    IF v_previa.cuadre_id IS DISTINCT FROM v_cuadre OR v_previa.cliente_id IS DISTINCT FROM v_cliente
       OR v_previa.deleted_at IS NOT NULL OR v_previa.total IS DISTINCT FROM v_total
       OR v_previa.cuadre_label IS DISTINCT FROM v_etiqueta
       OR NOT EXISTS (SELECT 1 FROM public.cuadres WHERE id=v_cuadre) THEN
      RAISE EXCEPTION 'La cuenta del turno cambió. Revisa su ficha antes de continuar.';
    END IF;
    RETURN public.cerrar_cuadre_con_abono(datos,v_cliente,aplicaciones,disponible);
  END IF;
  IF EXISTS (SELECT 1 FROM public.cuadres WHERE id=v_cuadre)
     OR EXISTS (SELECT 1 FROM public.deudas d WHERE d.cuadre_id=v_cuadre
       AND d.cliente_id=v_cliente AND d.deleted_at IS NULL) THEN
    RAISE EXCEPTION 'El turno ya está guardado o tiene una deuda vinculada. Revisa el historial.';
  END IF;

  -- El cierre existente requiere una deuda aplicable antes de crear el cuadre.
  -- Se enlaza después de crearlo, aún dentro de la misma transacción.
  INSERT INTO public.deudas(id,cliente_id,cuadre_label,productos,total,saldo,estado,fecha)
    VALUES(v_deuda,v_cliente,v_etiqueta,'[]'::jsonb,v_total,v_total,'pendiente',(datos->>'fecha')::timestamptz);
  v_guardado := public.cerrar_cuadre_con_abono(datos,v_cliente,aplicaciones,disponible);
  UPDATE public.deudas SET cuadre_id=v_cuadre WHERE id=v_deuda;
  RETURN v_guardado;
END;
$$;
REVOKE ALL ON FUNCTION public.alfaro_cerrar_cuadre_con_deuda_turno(text,jsonb,uuid,jsonb,numeric,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.alfaro_cerrar_cuadre_con_deuda_turno(text,jsonb,uuid,jsonb,numeric,jsonb) TO authenticated;
