-- Staged helper for financial RPC cutover. No legacy RPC is changed here.
create function private.alfaro_operador_financiero(token text)
returns table(usuario_id uuid,nombre text)
language sql security definer set search_path='' as $$
 select p.id,p.nombre from public.pin_users p
 where p.id=private.alfaro_validar_sesion(token)
 and p.deleted_at is null and p.role in ('admin','duena')
$$;
revoke all on function private.alfaro_operador_financiero(text) from public,anon,authenticated;
