# Activar los avisos de Telegram

1. Verificar en un entorno aislado y aplicar la migración `20261207000000_alfaro_telegram_cola.sql`. Los disparadores encolan solo eventos nuevos. Mantener los avisos actuales durante la validación.
2. Desplegar la Edge Function `alfaro-telegram-dispatch` con verificación JWT y los secretos existentes `TELEGRAM_BOT_TOKEN` y `TELEGRAM_CHAT_ID`.
3. Configurar una tarea del servidor cada minuto que haga POST al endpoint de la función, con el encabezado Bearer de service role almacenado en Vault o en el gestor de secretos del programador. Ejecutar una vez y comprobar la respuesta. La app cliente nunca llama a este endpoint.
4. Probar con un aviso ficticio en la cola del entorno de pruebas. Confirmar el mensaje en el grupo y verificar `envio_id`. Consultar `fallo` e `intentos` si el mensaje sigue pendiente.

Hay un aviso de entrega por fajo y un aviso adicional si se detecta una diferencia. El relevo exige un turno nuevo con fuente `relevo`. La cola contiene únicamente el identificador del evento, tipo, punto de venta y estado del envío. Tras diez intentos fallidos, el registro permanece disponible para revisión. Si Telegram recibe un mensaje pero su confirmación se pierde antes de guardarla, un reintento puede repetirlo.

Para parar el envío, deshabilitar la tarea programada. La cola se conserva para diagnóstico.
