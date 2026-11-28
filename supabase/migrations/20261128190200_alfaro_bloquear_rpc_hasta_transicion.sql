-- Do not expose staged authentication while legacy profile writes remain unrestricted.
revoke execute on function public.alfaro_iniciar_sesion(text), public.alfaro_renovar_actividad(text), public.alfaro_cerrar_sesion(text) from public, anon, authenticated;
