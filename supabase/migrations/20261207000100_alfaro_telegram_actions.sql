CREATE FUNCTION private.alfaro_telegram_autorizar(p_secreto text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF p_secreto IS NULL OR length(p_secreto)<40 OR NOT EXISTS (
    SELECT 1 FROM public.alfaro_notif_config
    WHERE id='global' AND dispatch_secret=p_secreto
  ) THEN RAISE EXCEPTION 'Despachador no autorizado.' USING ERRCODE='42501'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION private.alfaro_telegram_autorizar(text) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.alfaro_telegram_tomar_actions(p_secreto text)
RETURNS SETOF public.alfaro_telegram_cola LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  PERFORM private.alfaro_telegram_autorizar(p_secreto);
  RETURN QUERY SELECT * FROM public.alfaro_telegram_tomar();
END;
$$;
REVOKE ALL ON FUNCTION public.alfaro_telegram_tomar_actions(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.alfaro_telegram_tomar_actions(text) TO anon;

CREATE FUNCTION public.alfaro_telegram_resultado_actions(
  p_secreto text, p_evento text, p_intento integer, p_envio_id bigint, p_espera integer
)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  PERFORM private.alfaro_telegram_autorizar(p_secreto);
  UPDATE public.alfaro_telegram_cola
  SET envio_id=p_envio_id,
      fallo=CASE WHEN p_envio_id IS NULL THEN 'telegram' END,
      proximo=now()+make_interval(secs => least(86400,greatest(60,coalesce(p_espera,300))))
  WHERE evento=p_evento AND intentos=p_intento AND envio_id IS NULL;
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.alfaro_telegram_resultado_actions(text,text,integer,bigint,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.alfaro_telegram_resultado_actions(text,text,integer,bigint,integer) TO anon;
