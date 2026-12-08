ALTER TABLE public.alfaro_telegram_cola ADD COLUMN IF NOT EXISTS enviado_en timestamptz, ADD COLUMN IF NOT EXISTS enviado_por text;
ALTER TABLE public.alfaro_telegram_cola DROP CONSTRAINT IF EXISTS alfaro_telegram_cola_tipo_check;
ALTER TABLE public.alfaro_telegram_cola ADD CONSTRAINT alfaro_telegram_cola_tipo_check CHECK (tipo IN ('entrega','diferencia','relevo','cxc','fondo','precuadre','stock','cuadre','administracion','resumen'));

CREATE TABLE private.alfaro_telegram_cloud_config (
  id boolean PRIMARY KEY DEFAULT true CHECK(id),
  destino text NOT NULL,
  credencial text NOT NULL,
  activo boolean NOT NULL DEFAULT false,
  activado_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  ultimo_request bigint,
  ultimo_fallo text
);
REVOKE ALL ON private.alfaro_telegram_cloud_config FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.alfaro_telegram_tomar()
RETURNS SETOF public.alfaro_telegram_cola LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
  WITH siguiente AS (
    SELECT evento FROM public.alfaro_telegram_cola
    WHERE envio_id IS NULL AND intentos<10 AND proximo<=clock_timestamp()
    ORDER BY proximo,creado_en LIMIT 1 FOR UPDATE SKIP LOCKED
  )
  UPDATE public.alfaro_telegram_cola c
  SET intentos=c.intentos+1,proximo=clock_timestamp()+interval '5 minutes'
  FROM siguiente WHERE c.evento=siguiente.evento RETURNING c.*;
$$;
REVOKE ALL ON FUNCTION public.alfaro_telegram_tomar() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.alfaro_telegram_tomar() TO service_role;

CREATE FUNCTION public.alfaro_telegram_cloud_configurar(p_secreto text,p_url text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF p_secreto IS NULL OR length(p_secreto)<40 OR p_url IS DISTINCT FROM 'https://ydrmzyddlpsaojzekgmv.supabase.co/functions/v1/alfaro-telegram-dispatch' THEN
    RAISE EXCEPTION 'Configuración de Cloud no válida';
  END IF;
  PERFORM pg_advisory_xact_lock(61082026);
  IF EXISTS(SELECT 1 FROM private.alfaro_telegram_cloud_config WHERE id AND credencial IS DISTINCT FROM p_secreto) THEN
    RAISE EXCEPTION 'La credencial existente requiere coordinación; no se reemplazó';
  END IF;
  INSERT INTO private.alfaro_telegram_cloud_config(id,destino,credencial,activo) VALUES(true,p_url,p_secreto,true)
  ON CONFLICT(id) DO UPDATE SET destino=excluded.destino,activo=true;
END;
$$;
REVOKE ALL ON FUNCTION public.alfaro_telegram_cloud_configurar(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.alfaro_telegram_cloud_configurar(text,text) TO service_role;

CREATE FUNCTION private.alfaro_telegram_cloud_despertar()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_url text; v_secreto text; v_request bigint;
BEGIN
  SELECT destino,credencial INTO v_url,v_secreto FROM private.alfaro_telegram_cloud_config WHERE id AND activo;
  IF v_url IS NULL THEN RETURN; END IF;
  SELECT net.http_post(url:=v_url,
    headers:=jsonb_build_object('Content-Type','application/json','x-alfaro-dispatch',v_secreto),
    body:='{"action":"dispatch","source":"database"}'::jsonb, timeout_milliseconds:=60000) INTO v_request;
  UPDATE private.alfaro_telegram_cloud_config SET ultimo_request=v_request,ultimo_fallo=NULL WHERE id;
EXCEPTION WHEN OTHERS THEN
  BEGIN UPDATE private.alfaro_telegram_cloud_config SET ultimo_fallo=SQLSTATE WHERE id;
  EXCEPTION WHEN OTHERS THEN NULL; END;
END;
$$;
REVOKE ALL ON FUNCTION private.alfaro_telegram_cloud_despertar() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.alfaro_telegram_cloud_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NEW.envio_id IS NULL THEN PERFORM private.alfaro_telegram_cloud_despertar(); END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.alfaro_telegram_cloud_insert() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER alfaro_telegram_cloud_insert AFTER INSERT ON public.alfaro_telegram_cola
FOR EACH ROW EXECUTE FUNCTION private.alfaro_telegram_cloud_insert();

CREATE FUNCTION public.alfaro_telegram_cloud_resultado(p_evento text,p_intento integer,p_envio_id bigint,p_espera integer,p_fallo text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF p_intento<1 OR (p_envio_id IS NOT NULL AND p_envio_id<=0) THEN RETURN false; END IF;
  UPDATE public.alfaro_telegram_cola SET envio_id=p_envio_id,
    enviado_en=CASE WHEN p_envio_id IS NOT NULL THEN clock_timestamp() END,
    enviado_por=CASE WHEN p_envio_id IS NOT NULL THEN 'cloud' END,
    fallo=CASE WHEN p_envio_id IS NULL THEN CASE WHEN p_fallo ~ '^telegram_[0-9]{3}$' THEN p_fallo ELSE 'red' END END,
    proximo=clock_timestamp()+make_interval(secs=>least(86400,greatest(60,coalesce(p_espera,300))))
  WHERE evento=p_evento AND intentos=p_intento AND envio_id IS NULL;
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.alfaro_telegram_cloud_resultado(text,integer,bigint,integer,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.alfaro_telegram_cloud_resultado(text,integer,bigint,integer,text) TO service_role;

CREATE FUNCTION public.alfaro_telegram_cloud_continuar()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF EXISTS(SELECT 1 FROM public.alfaro_telegram_cola WHERE envio_id IS NULL AND intentos<10 AND proximo<=clock_timestamp()) THEN
    PERFORM private.alfaro_telegram_cloud_despertar();
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.alfaro_telegram_cloud_continuar() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.alfaro_telegram_cloud_continuar() TO service_role;

CREATE FUNCTION public.alfaro_telegram_cloud_resumen()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_dia date:=(clock_timestamp() AT TIME ZONE 'America/Havana')::date-1; v_desde timestamptz;
BEGIN
  SELECT activado_en INTO v_desde FROM private.alfaro_telegram_cloud_config WHERE id AND activo;
  IF v_desde IS NULL THEN RETURN; END IF;
  INSERT INTO public.alfaro_telegram_cola(evento,tipo,titulo,detalle,destino)
  SELECT 'resumen:cloud:'||v_dia,'resumen','Resumen diario de avisos · '||to_char(v_dia,'DD/MM/YYYY'),
    string_agg(tipo||': '||cantidad,E'\n' ORDER BY tipo),'/reportes'
  FROM (
    SELECT tipo,count(*) AS cantidad FROM public.alfaro_telegram_cola
    WHERE creado_en>=v_desde AND (creado_en AT TIME ZONE 'America/Havana')::date=v_dia
      AND tipo<>'resumen' AND evento NOT LIKE 'prueba:%' AND evento<>'prueba-manual-telegram-001'
    GROUP BY tipo
  ) r HAVING count(*)>0 ON CONFLICT(evento) DO NOTHING;
END;
$$;
REVOKE ALL ON FUNCTION public.alfaro_telegram_cloud_resumen() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.alfaro_telegram_cloud_resumen() TO service_role;
