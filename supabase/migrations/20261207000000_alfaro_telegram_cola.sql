CREATE TABLE public.alfaro_telegram_cola (
  evento text PRIMARY KEY,
  tipo text NOT NULL CHECK (tipo IN ('entrega','diferencia','relevo')),
  punto text NOT NULL CHECK (punto IN ('Cafetería','Mipyme')),
  creado_en timestamptz NOT NULL DEFAULT now(),
  proximo timestamptz NOT NULL DEFAULT now(),
  intentos integer NOT NULL DEFAULT 0,
  envio_id bigint,
  fallo text
);
ALTER TABLE public.alfaro_telegram_cola ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.alfaro_telegram_cola FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON public.alfaro_telegram_cola TO service_role;
CREATE INDEX ON public.alfaro_telegram_cola (proximo, creado_en)
  WHERE envio_id IS NULL AND intentos < 10;

CREATE FUNCTION private.alfaro_telegram_encolar()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_tipo text;
BEGIN
  IF TG_TABLE_NAME = 'alfaro_efectivo_entregas' THEN
    IF TG_OP = 'UPDATE' AND OLD.estado = NEW.estado THEN RETURN NEW; END IF;
    v_tipo := CASE NEW.estado
      WHEN 'pendiente' THEN 'entrega'
      WHEN 'diferencia' THEN 'diferencia'
      WHEN 'confirmada' THEN 'entrega'
    END;
  ELSIF NEW.fuente = 'relevo' AND NEW.relevo_de IS NOT NULL AND NEW.estado = 'activo' THEN
    v_tipo := 'relevo';
  END IF;
  IF v_tipo IS NOT NULL THEN
    INSERT INTO public.alfaro_telegram_cola(evento,tipo,punto)
      VALUES (v_tipo || ':' || NEW.id::text,v_tipo,NEW.punto_venta)
      ON CONFLICT (evento) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.alfaro_telegram_encolar() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER alfaro_telegram_efectivo AFTER INSERT OR UPDATE OF estado ON public.alfaro_efectivo_entregas
  FOR EACH ROW EXECUTE FUNCTION private.alfaro_telegram_encolar();
CREATE TRIGGER alfaro_telegram_relevo AFTER INSERT ON public.alfaro_turnos_operativos
  FOR EACH ROW EXECUTE FUNCTION private.alfaro_telegram_encolar();

CREATE FUNCTION public.alfaro_telegram_tomar()
RETURNS SETOF public.alfaro_telegram_cola LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
  WITH siguiente AS (
    SELECT evento FROM public.alfaro_telegram_cola
    WHERE envio_id IS NULL AND intentos < 10 AND proximo <= now()
    ORDER BY proximo, creado_en LIMIT 1 FOR UPDATE SKIP LOCKED
  )
  UPDATE public.alfaro_telegram_cola c
    SET intentos = c.intentos + 1, proximo = now() + interval '2 minutes'
    FROM siguiente WHERE c.evento = siguiente.evento RETURNING c.*;
$$;
REVOKE ALL ON FUNCTION public.alfaro_telegram_tomar() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.alfaro_telegram_tomar() TO service_role;
