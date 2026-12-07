ALTER TABLE public.alfaro_telegram_cola
  ADD COLUMN titulo text,
  ADD COLUMN detalle text,
  ADD COLUMN destino text;

ALTER TABLE public.alfaro_telegram_cola DROP CONSTRAINT alfaro_telegram_cola_tipo_check;
ALTER TABLE public.alfaro_telegram_cola ADD CONSTRAINT alfaro_telegram_cola_tipo_check
  CHECK (tipo IN ('entrega','diferencia','relevo','cxc','fondo','precuadre','stock'));
ALTER TABLE public.alfaro_telegram_cola ALTER COLUMN punto DROP NOT NULL;

CREATE OR REPLACE FUNCTION private.alfaro_telegram_encolar()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_tipo text; v_titulo text; v_detalle text; v_destino text; v_clave text;
BEGIN
  IF TG_TABLE_NAME = 'alfaro_efectivo_entregas' THEN
    IF TG_OP = 'UPDATE' AND OLD.estado = NEW.estado THEN RETURN NEW; END IF;
    v_tipo := CASE NEW.estado WHEN 'diferencia' THEN 'diferencia' ELSE 'entrega' END;
    v_titulo := CASE NEW.estado
      WHEN 'pendiente' THEN 'Entrega de efectivo pendiente de recepción'
      WHEN 'diferencia' THEN 'Diferencia en entrega de efectivo'
      WHEN 'confirmada' THEN 'Entrega de efectivo confirmada'
      WHEN 'anulada' THEN 'Entrega de efectivo anulada'
    END;
    v_detalle := NEW.dependiente || ' · Declarado: ' || public.alfaro_notif_cup(NEW.total_declarado);
    IF NEW.total_recibido IS NOT NULL THEN
      v_detalle := v_detalle || ' · Contado: ' || public.alfaro_notif_cup(NEW.total_recibido);
    END IF;
    IF NEW.recibido_por IS NOT NULL THEN
      v_detalle := v_detalle || ' · Recibió: ' || NEW.recibido_por;
    END IF;
    v_destino := '/?entrega=' || NEW.id;
    v_clave := v_tipo || ':' || NEW.id || ':' || NEW.estado;
  ELSIF NEW.fuente = 'relevo' AND NEW.relevo_de IS NOT NULL AND NEW.estado = 'activo' THEN
    v_tipo := 'relevo';
    v_titulo := 'Relevo completado';
    v_detalle := NEW.dependiente || ' recibió el turno.';
    v_destino := '/?turnoOperativo=' || NEW.id;
    v_clave := v_tipo || ':' || NEW.id;
  END IF;
  IF v_titulo IS NOT NULL THEN
    INSERT INTO public.alfaro_telegram_cola(evento,tipo,punto,titulo,detalle,destino)
      VALUES (v_clave,v_tipo,NEW.punto_venta,v_titulo,left(v_detalle,500),v_destino)
      ON CONFLICT (evento) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION private.alfaro_telegram_evento_administrativo()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_tipo text;
BEGIN
  IF NOT coalesce(NEW.roles && ARRAY['admin','duena']::text[],false)
    OR NEW.destinatario_nombre IS NOT NULL THEN RETURN NEW; END IF;
  v_tipo := CASE
    WHEN NEW.clave LIKE 'cxc:abono:%' OR NEW.clave LIKE 'cxc:deuda:%' THEN 'cxc'
    WHEN NEW.clave LIKE 'fondo:%' THEN 'fondo'
    WHEN NEW.clave LIKE 'turno:%:precuadrado' THEN 'precuadre'
    WHEN NEW.clave LIKE 'stock:almacen:%' OR NEW.clave LIKE 'stock:cuadre:%' THEN 'stock'
  END;
  IF v_tipo IS NOT NULL THEN
    INSERT INTO public.alfaro_telegram_cola(evento,tipo,titulo,detalle,destino)
      VALUES ('aviso:' || NEW.clave,v_tipo,left(NEW.titulo,100),left(NEW.contenido,500),NEW.destino)
      ON CONFLICT (evento) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.alfaro_telegram_evento_administrativo() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER alfaro_telegram_eventos_admin AFTER INSERT ON public.alfaro_notif_eventos
  FOR EACH ROW EXECUTE FUNCTION private.alfaro_telegram_evento_administrativo();
