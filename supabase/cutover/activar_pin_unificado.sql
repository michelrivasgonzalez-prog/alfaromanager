-- MANUAL CUTOVER CANDIDATE. Not an automatic migration.
-- Run only in a disposable clone first. Requires all staged 20261128 migrations,
-- credential issuance, client compatibility, a backup and maintenance window.
-- It must not be run against production merely because the GitHub PR is merged.
begin;
do $$
begin
 if not exists(select 1 from private.alfaro_credenciales c join public.pin_users p on p.id=c.usuario_id
   where p.role in ('admin','duena') and p.deleted_at is null) then
   raise exception 'No administrative credential provisioned';
 end if;
 if exists(select 1 from public.pin_users p where private.alfaro_perfil_habilitado(p.id)
   and not exists(select 1 from private.alfaro_credenciales c where c.usuario_id=p.id)) then
   raise exception 'An active profile has no private credential';
 end if;
end $$;

-- Disable legacy authentication and unauthenticated financial mutation entry points.
revoke all on function public.iniciar_caja_con_pin(text),public.cerrar_caja_con_pin(text),
 public.alfaro_turnos_login(uuid,text),public.alfaro_notif_iniciar(uuid,text),
 public.registrar_abono(uuid,numeric,jsonb,uuid,text,text,timestamptz),
 public.revertir_abono(uuid,uuid,text,text),public.aprobar_abono_pendiente(uuid,uuid,text),
 public.cerrar_cuadre_con_abono(jsonb,uuid,jsonb,numeric)
 from public,anon,authenticated;
revoke all on function public.alfaro_turnos_asignar_desde_cuadre(text,uuid,uuid) from public,anon;
grant execute on function public.alfaro_turnos_asignar_desde_cuadre(text,uuid,uuid) to authenticated;

-- Invalidate legacy tokens, not historical business records.
delete from private.sesiones_caja_pin;
delete from public.alfaro_turnos_sesiones;
delete from public.alfaro_notif_sesiones;
delete from private.alfaro_sesiones;
-- Historical legacy hash material is no longer an authentication source.
-- Rotate all real PINs before this step; these random placeholders are NOT PIN hashes.
update public.pin_users set pin_hash=encode(extensions.gen_random_bytes(32),'hex');

-- Recreate only policies on explicitly audited application tables.
-- The existing permissive policies must be removed: permissive policies OR together.
do $$
declare p record;
begin
 for p in select tablename,policyname from pg_policies
 where schemaname='public' and tablename in (
  'pin_users','cuadres','catalogo','dependientes','app_settings','almacen_productos',
  'almacen_movimientos','clientes','deudas','abonos','abono_aplicaciones','abonos_pendientes',
  'turnos_dependiente','auditoria','fondo_sobrantes_auditoria','fondo_sobrantes_movimientos'
 ) loop
  execute format('drop policy %I on public.%I',p.policyname,p.tablename);
 end loop;
end $$;

revoke all on public.pin_users,public.cuadres,public.catalogo,public.dependientes,
 public.app_settings,public.almacen_productos,public.almacen_movimientos,public.clientes,
 public.deudas,public.abonos,public.abono_aplicaciones,public.abonos_pendientes,
 public.turnos_dependiente,public.auditoria,public.fondo_sobrantes_auditoria,
 public.fondo_sobrantes_movimientos,public.auditoria_unificada,public.fondo_sobrantes_saldo
 from public,anon,authenticated;
-- No direct credential, abono mutation, pending-approval mutation or fund mutation grants.
grant select,insert,update,delete on public.cuadres,public.catalogo,public.dependientes,
 public.app_settings,public.almacen_productos,public.almacen_movimientos,
 public.clientes,public.deudas,public.turnos_dependiente to authenticated;
grant select on public.abonos,public.abono_aplicaciones,public.abonos_pendientes,
 public.auditoria,public.fondo_sobrantes_auditoria,public.auditoria_unificada to authenticated;
grant insert on public.auditoria to authenticated;

-- Narrow private helpers used by RLS. They expose only session-bound predicates.
grant usage on schema private to authenticated;
grant execute on function private.alfaro_perfil_dispositivo(),private.alfaro_es_admin(),
 private.alfaro_es_nombre(text),private.alfaro_puede_ver_cliente(uuid),private.alfaro_puede_ver_abono(uuid)
 to authenticated;

create policy alfaro_cuadres_admin on public.cuadres for all to authenticated
 using (private.alfaro_es_admin()) with check (private.alfaro_es_admin());
create policy alfaro_cuadres_propio on public.cuadres for select to authenticated
 using (deleted_at is null and private.alfaro_es_nombre(dependiente));

create policy alfaro_catalogo_admin on public.catalogo for all to authenticated
 using (private.alfaro_es_admin()) with check (private.alfaro_es_admin());
-- Employee catalog and settings reads use sanitized RPCs, not raw cost/report fields.

create policy alfaro_dependientes_admin on public.dependientes for all to authenticated
 using (private.alfaro_es_admin()) with check (private.alfaro_es_admin());
create policy alfaro_dependientes_lectura on public.dependientes for select to authenticated
 using (private.alfaro_perfil_dispositivo() is not null and deleted_at is null);

create policy alfaro_settings_admin on public.app_settings for all to authenticated
 using (private.alfaro_es_admin()) with check (private.alfaro_es_admin());
create policy alfaro_almacen_admin on public.almacen_productos for all to authenticated
 using (private.alfaro_es_admin()) with check (private.alfaro_es_admin());
create policy alfaro_almacen_mov_admin on public.almacen_movimientos for all to authenticated
 using (private.alfaro_es_admin()) with check (private.alfaro_es_admin());

create policy alfaro_clientes_admin on public.clientes for all to authenticated
 using (private.alfaro_es_admin()) with check (private.alfaro_es_admin());
create policy alfaro_clientes_lectura on public.clientes for select to authenticated
 using (deleted_at is null and private.alfaro_puede_ver_cliente(id));
create policy alfaro_deudas_admin on public.deudas for all to authenticated
 using (private.alfaro_es_admin()) with check (private.alfaro_es_admin());
create policy alfaro_deudas_lectura on public.deudas for select to authenticated
 using (deleted_at is null and private.alfaro_puede_ver_cliente(cliente_id));
create policy alfaro_abonos_lectura on public.abonos for select to authenticated
 using (deleted_at is null and private.alfaro_puede_ver_cliente(cliente_id));
create policy alfaro_aplicaciones_lectura on public.abono_aplicaciones for select to authenticated
 using (private.alfaro_puede_ver_abono(abono_id));
create policy alfaro_solicitudes_lectura on public.abonos_pendientes for select to authenticated
 using (private.alfaro_es_admin() or dependiente_id=private.alfaro_perfil_dispositivo());

create policy alfaro_turnos_admin on public.turnos_dependiente for all to authenticated
 using (private.alfaro_es_admin()) with check (private.alfaro_es_admin());
create policy alfaro_turnos_propios on public.turnos_dependiente for select to authenticated
 using (deleted_at is null and private.alfaro_es_nombre(dependiente));
-- Writes from dependents are restricted to the separate validated precuadre RPC.

create policy alfaro_auditoria_lectura on public.auditoria for select to authenticated
 using (private.alfaro_es_admin());
create policy alfaro_auditoria_insert on public.auditoria for insert to authenticated
 with check (private.alfaro_es_admin() and usuario_id=private.alfaro_perfil_dispositivo());
create policy alfaro_fondo_auditoria_lectura on public.fondo_sobrantes_auditoria for select to authenticated
 using (private.alfaro_es_admin());
alter view public.auditoria_unificada set (security_invoker=true);

-- Enable the new RPCs together with the RLS changes, never before them.
grant execute on function public.alfaro_iniciar_sesion(text),public.alfaro_renovar_actividad(text),
 public.alfaro_cerrar_sesion(text),public.alfaro_comprobar_sesion(text),
 public.alfaro_directorio(text),public.alfaro_gestionar_usuario(text,text,uuid,text,text,text),
 public.alfaro_registrar_abono(text,uuid,numeric,jsonb,text),
 public.alfaro_revertir_abono(text,uuid,text),public.alfaro_crear_solicitud_abono(text,uuid,numeric,jsonb,text),
 public.alfaro_aprobar_abono_pendiente(text,uuid),public.alfaro_rechazar_abono_pendiente(text,uuid),
 public.alfaro_cerrar_cuadre_con_abono(text,jsonb,uuid,jsonb,numeric),
 public.alfaro_validar_receptor(text,uuid,text,text,text),
 public.alfaro_configuracion_dependiente(text),public.alfaro_catalogo_dependiente(text),
 public.alfaro_enviar_precuadre(text,jsonb) to authenticated;

commit;
