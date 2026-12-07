ALTER TABLE public.alfaro_telegram_cola DROP CONSTRAINT alfaro_telegram_cola_tipo_check;
ALTER TABLE public.alfaro_telegram_cola ADD CONSTRAINT alfaro_telegram_cola_tipo_check
  CHECK (tipo IN ('entrega','diferencia','relevo','cxc','fondo','precuadre','stock','cuadre','administracion','resumen'));

CREATE OR REPLACE FUNCTION private.alfaro_telegram_evento_administrativo()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_tipo text;
  v_abono public.abonos%ROWTYPE;
  v_cliente text;
  v_saldadas integer;
  v_titulo text := NEW.titulo;
  v_detalle text := NEW.contenido;
  v_tx xid := pg_current_xact_id()::text::xid;
BEGIN
  IF NOT coalesce(NEW.roles && ARRAY['admin','duena']::text[],false)
    OR NEW.destinatario_nombre IS NOT NULL THEN RETURN NEW; END IF;
  v_tipo := CASE
    WHEN NEW.clave LIKE 'cxc:abono:%' OR NEW.clave LIKE 'cxc:deuda:%' THEN 'cxc'
    WHEN NEW.clave LIKE 'fondo:%' THEN 'fondo'
    WHEN NEW.clave LIKE 'turno:%:precuadrado' THEN 'precuadre'
    WHEN NEW.clave LIKE 'stock:almacen:%' OR NEW.clave LIKE 'stock:cuadre:%' THEN 'stock'
  END;
  IF NEW.clave LIKE 'cxc:abono:%' THEN
    SELECT * INTO v_abono FROM public.abonos WHERE id=split_part(NEW.clave,':',3)::uuid AND deleted_at IS NULL;
    IF FOUND AND v_abono.reversa_de IS NULL THEN
      SELECT nombre INTO v_cliente FROM public.clientes WHERE id=v_abono.cliente_id;
      SELECT count(DISTINCT d.id) INTO v_saldadas
      FROM public.abono_aplicaciones p JOIN public.deudas d ON d.id=p.deuda_id
      WHERE p.abono_id=v_abono.id AND d.estado::text='pagada' AND d.xmin=v_tx;
      IF EXISTS (
        SELECT 1 FROM public.abonos_pendientes p
        WHERE p.xmin=v_tx AND p.cliente_id=v_abono.cliente_id
          AND p.monto=v_abono.monto AND p.estado::text='aprobado'
      ) THEN v_titulo := 'Abono pendiente aprobado'; END IF;
      v_detalle := coalesce(v_cliente,'Cliente') || ' · ' || public.alfaro_notif_cup(v_abono.monto)
        || CASE v_abono.origen WHEN 'salario' THEN ' · Descontado del salario'
             WHEN 'fondo_sobrantes' THEN ' · Compensado con el Fondo de Sobrantes' ELSE '' END
        || CASE WHEN v_saldadas=1 THEN ' · Deuda saldada'
             WHEN v_saldadas>1 THEN ' · Deudas saldadas: ' || v_saldadas ELSE '' END
        || CASE WHEN v_abono.usuario_nombre IS NOT NULL THEN ' · Registrado por ' || v_abono.usuario_nombre ELSE '' END;
    END IF;
  ELSIF NEW.clave LIKE 'cxc:deuda:%:pagada' AND EXISTS (
    SELECT 1 FROM public.abono_aplicaciones p JOIN public.abonos a ON a.id=p.abono_id
    WHERE p.deuda_id=split_part(NEW.clave,':',3)::uuid AND p.xmin=v_tx
      AND a.xmin=v_tx AND a.deleted_at IS NULL AND a.reversa_de IS NULL
  ) THEN RETURN NEW;
  END IF;

  IF v_tipo IS NOT NULL THEN
    INSERT INTO public.alfaro_telegram_cola(evento,tipo,titulo,detalle,destino)
      VALUES ('aviso:' || NEW.clave,v_tipo,left(v_titulo,100),left(v_detalle,500),NEW.destino)
      ON CONFLICT (evento) DO NOTHING;
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'No se pudo preparar el aviso operativo de Telegram (%)',SQLSTATE;
  RETURN NEW;
END;
$$;

-- El origen salarial y la aplicación a la deuda pueden guardarse después del
-- INSERT inicial del abono. Se construye el aviso con el estado final.
DROP TRIGGER alfaro_telegram_eventos_admin ON public.alfaro_notif_eventos;
CREATE CONSTRAINT TRIGGER alfaro_telegram_eventos_admin AFTER INSERT ON public.alfaro_notif_eventos
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION private.alfaro_telegram_evento_administrativo();

CREATE FUNCTION private.alfaro_telegram_cambio_operativo()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_titulo text; v_tipo text; v_detalle text; v_destino text; v_entidad text := NEW.id::text;
BEGIN
  IF TG_TABLE_NAME='cuadres' THEN
    IF NEW.deleted_at IS NOT NULL THEN RETURN NEW; END IF;
    IF TG_OP='INSERT' THEN
      IF NOT NEW.finalizado THEN RETURN NEW; END IF;
      v_titulo := 'Cuadre Oficial cerrado';
    ELSIF NEW.finalizado AND NOT OLD.finalizado THEN v_titulo := 'Cuadre Oficial cerrado';
    ELSIF OLD.finalizado AND NOT NEW.finalizado THEN v_titulo := 'Cuadre Oficial reabierto';
    ELSIF NEW.finalizado AND (
      (NEW.data - 'abonoDeudasId' - 'deudaDependienteId') IS DISTINCT FROM
      (OLD.data - 'abonoDeudasId' - 'deudaDependienteId')
      OR NEW.fecha IS DISTINCT FROM OLD.fecha
      OR NEW.punto_venta IS DISTINCT FROM OLD.punto_venta
      OR NEW.dependiente IS DISTINCT FROM OLD.dependiente
    ) THEN v_titulo := 'Cuadre Oficial corregido';
    ELSE RETURN NEW; END IF;
    v_tipo := 'cuadre';
    v_detalle := concat_ws(' · ',replace(NEW.punto_venta,'Mipyme','MiPyME'),NEW.dependiente,
      to_char(NEW.fecha AT TIME ZONE 'America/Havana','DD/MM/YYYY'));
    v_destino := '/historial?cuadreId=' || NEW.id;
  ELSIF TG_TABLE_NAME='auditoria' THEN
    IF NEW.entidad <> 'pin_users' THEN RETURN NEW; END IF;
    v_titulo := CASE NEW.accion
      WHEN 'usuario_crear' THEN 'Nuevo usuario en administración'
      WHEN 'usuario_editar' THEN 'Perfil de usuario actualizado'
      WHEN 'usuario_eliminar' THEN 'Usuario desactivado'
      WHEN 'usuario_pin' THEN 'PIN de usuario actualizado'
    END;
    IF v_titulo IS NULL THEN RETURN NEW; END IF;
    v_tipo := 'administracion';
    v_detalle := concat_ws(' · ',NEW.detalle->>'nombre',NEW.detalle->>'rol',NEW.usuario_nombre);
    v_destino := '/usuarios';
  ELSIF TG_TABLE_NAME='app_settings' THEN
    IF NEW.id <> 'global' OR (NEW.settings->'dependientesPermisoCobrar')
      IS NOT DISTINCT FROM (OLD.settings->'dependientesPermisoCobrar') THEN RETURN NEW; END IF;
    v_titulo := 'Permisos de cobro actualizados';
    v_tipo := 'administracion';
    v_detalle := 'Revisa quién puede registrar cobros.';
    v_destino := '/usuarios';
  ELSIF TG_TABLE_NAME='abonos_pendientes' THEN
    IF NEW.estado::text <> 'rechazado' OR OLD.estado::text <> 'pendiente' THEN RETURN NEW; END IF;
    v_titulo := 'Solicitud de abono rechazada';
    v_tipo := 'cxc';
    SELECT concat_ws(' · ',c.nombre,public.alfaro_notif_cup(NEW.monto),NEW.dependiente_nombre)
      INTO v_detalle FROM public.clientes c WHERE c.id=NEW.cliente_id;
    v_destino := '/cobrar/clientes/' || NEW.cliente_id;
  ELSIF TG_TABLE_NAME='deudas' THEN
    IF NEW.deleted_at IS NOT DISTINCT FROM OLD.deleted_at AND NEW.total IS NOT DISTINCT FROM OLD.total
       AND NEW.productos IS NOT DISTINCT FROM OLD.productos THEN RETURN NEW; END IF;
    v_titulo := CASE WHEN NEW.deleted_at IS NOT NULL THEN 'Cuenta por cobrar anulada'
                     ELSE 'Cuenta por cobrar corregida' END;
    v_tipo := 'cxc';
    SELECT concat_ws(' · ',c.nombre,public.alfaro_notif_cup(NEW.total),
      CASE WHEN NEW.deleted_at IS NULL THEN 'Saldo: ' || public.alfaro_notif_cup(NEW.saldo) END)
      INTO v_detalle FROM public.clientes c WHERE c.id=NEW.cliente_id;
    v_destino := '/cobrar/clientes/' || NEW.cliente_id ||
      CASE WHEN NEW.deleted_at IS NULL THEN '?deuda=' || NEW.id ELSE '' END;
  END IF;

  IF v_titulo IS NOT NULL THEN
    INSERT INTO public.alfaro_telegram_cola(evento,tipo,titulo,detalle,destino)
    VALUES ('operacion:'||TG_TABLE_NAME||':'||v_entidad||':'||pg_current_xact_id(),v_tipo,v_titulo,left(v_detalle,500),v_destino)
    ON CONFLICT(evento) DO NOTHING;
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'No se pudo preparar el aviso de Telegram (%; %)',TG_TABLE_NAME,SQLSTATE;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.alfaro_telegram_cambio_operativo() FROM PUBLIC,anon,authenticated;

CREATE TRIGGER alfaro_telegram_cuadre AFTER INSERT OR UPDATE ON public.cuadres
  FOR EACH ROW EXECUTE FUNCTION private.alfaro_telegram_cambio_operativo();
CREATE TRIGGER alfaro_telegram_administracion AFTER INSERT ON public.auditoria
  FOR EACH ROW EXECUTE FUNCTION private.alfaro_telegram_cambio_operativo();
CREATE TRIGGER alfaro_telegram_permisos AFTER UPDATE OF settings ON public.app_settings
  FOR EACH ROW EXECUTE FUNCTION private.alfaro_telegram_cambio_operativo();
CREATE TRIGGER alfaro_telegram_solicitud_abono AFTER UPDATE OF estado ON public.abonos_pendientes
  FOR EACH ROW EXECUTE FUNCTION private.alfaro_telegram_cambio_operativo();
CREATE TRIGGER alfaro_telegram_correccion_deuda AFTER UPDATE OF total,productos,deleted_at ON public.deudas
  FOR EACH ROW EXECUTE FUNCTION private.alfaro_telegram_cambio_operativo();

-- Los eventos rutinarios generan un único resumen al día (hora de Cuba).
CREATE TABLE private.alfaro_telegram_resumen (
  dia date NOT NULL,
  clase text NOT NULL CHECK (clase IN ('gastos','almacen','precios','turnos')),
  cantidad bigint NOT NULL,
  PRIMARY KEY (dia,clase)
);
REVOKE ALL ON private.alfaro_telegram_resumen FROM PUBLIC,anon,authenticated;

CREATE FUNCTION private.alfaro_telegram_sumar_rutina()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_clase text; v_cantidad integer := 1;
BEGIN
  CASE TG_TABLE_NAME
    WHEN 'cuadres' THEN
      IF NEW.deleted_at IS NOT NULL OR NOT NEW.finalizado THEN RETURN NEW; END IF;
      IF TG_OP='UPDATE' AND OLD.finalizado THEN RETURN NEW; END IF;
      v_clase := 'gastos';
      v_cantidad := CASE WHEN jsonb_typeof(NEW.data->'gastos')='array'
        THEN jsonb_array_length(NEW.data->'gastos') ELSE 0 END;
    WHEN 'almacen_movimientos' THEN
      IF NEW.deleted_at IS NOT NULL THEN RETURN NEW; END IF;
      v_clase := 'almacen';
    WHEN 'catalogo' THEN
      IF NEW.precio IS NOT DISTINCT FROM OLD.precio THEN RETURN NEW; END IF;
      v_clase := 'precios';
    WHEN 'alfaro_turnos_operativos' THEN
      IF NEW.estado <> 'activo' OR NEW.fuente='relevo' THEN RETURN NEW; END IF;
      v_clase := 'turnos';
  END CASE;
  IF v_cantidad > 0 THEN
    INSERT INTO private.alfaro_telegram_resumen(dia,clase,cantidad)
      VALUES ((clock_timestamp() AT TIME ZONE 'America/Havana')::date,v_clase,v_cantidad)
      ON CONFLICT (dia,clase) DO UPDATE
      SET cantidad=private.alfaro_telegram_resumen.cantidad+excluded.cantidad;
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'No se pudo incluir una operación en el resumen de Telegram (%; %)',TG_TABLE_NAME,SQLSTATE;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.alfaro_telegram_sumar_rutina() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER alfaro_telegram_resumen_gastos AFTER INSERT OR UPDATE OF finalizado ON public.cuadres
  FOR EACH ROW EXECUTE FUNCTION private.alfaro_telegram_sumar_rutina();
CREATE TRIGGER alfaro_telegram_resumen_almacen AFTER INSERT ON public.almacen_movimientos
  FOR EACH ROW EXECUTE FUNCTION private.alfaro_telegram_sumar_rutina();
CREATE TRIGGER alfaro_telegram_resumen_precios AFTER UPDATE OF precio ON public.catalogo
  FOR EACH ROW EXECUTE FUNCTION private.alfaro_telegram_sumar_rutina();
CREATE TRIGGER alfaro_telegram_resumen_turnos AFTER INSERT ON public.alfaro_turnos_operativos
  FOR EACH ROW EXECUTE FUNCTION private.alfaro_telegram_sumar_rutina();

CREATE OR REPLACE FUNCTION public.alfaro_telegram_tomar_actions(p_secreto text)
RETURNS SETOF public.alfaro_telegram_cola LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_hoy date := ((clock_timestamp()-interval '5 minutes') AT TIME ZONE 'America/Havana')::date;
BEGIN
  PERFORM private.alfaro_telegram_autorizar(p_secreto);
  INSERT INTO public.alfaro_telegram_cola(evento,tipo,titulo,detalle,destino)
    SELECT 'resumen:'||r.dia, 'resumen', 'Resumen del '||to_char(r.dia,'DD/MM/YYYY'),
      string_agg(CASE r.clase WHEN 'gastos' THEN 'Gastos en cuadres cerrados'
        WHEN 'almacen' THEN 'Movimientos de almacén' WHEN 'precios' THEN 'Cambios de precios'
        ELSE 'Turnos asignados' END || ': ' || r.cantidad, E'\n' ORDER BY r.clase), '/reportes'
    FROM private.alfaro_telegram_resumen r
    WHERE r.dia >= v_hoy-7 AND r.dia < v_hoy
      AND NOT EXISTS (SELECT 1 FROM public.alfaro_telegram_cola c WHERE c.evento='resumen:'||r.dia)
    GROUP BY r.dia
    ON CONFLICT (evento) DO NOTHING;
  RETURN QUERY SELECT * FROM public.alfaro_telegram_tomar();
END;
$$;
