# Telegram: despacho inmediato desde Cloud

## Activación y alcance

- Migración aplicada: `drizzle/migrations/0000_alfaro_telegram_cloud_inmediato.sql`. No volver a aplicar las migraciones históricas de Telegram: algunas definiciones ya existen sin registro y otras agregan eventos ajenos a este cambio.
- `alfaro-telegram-dispatch` utiliza `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `ALFARO_TELEGRAM_CLOUD_SECRET` y las credenciales internas del servidor.
- Acepta únicamente llamadas con el secreto dedicado en `x-alfaro-dispatch` o la autenticación gestionada de tareas Cloud. No acepta el PIN ni una sesión de usuario como autorización de despacho.
- Tras validar `{"action":"health"}`, una llamada privada `{"action":"bootstrap"}` instala la credencial desde el servidor en `private.alfaro_telegram_cloud_config`. No devuelve la credencial y solo `service_role` puede ejecutar la función de configuración. Vault no fue accesible a la herramienta de migración; se utiliza el almacenamiento privado equivalente autorizado.
- El disparador de la cola prepara `net.http_post` dentro de la transacción; pg_net realiza la llamada después del commit. Si se revierte la transacción, no sale la petición. El disparador captura errores sin abortar la operación económica.
- Cloud y GitHub utilizan **la misma** función `alfaro_telegram_tomar`, con `FOR UPDATE SKIP LOCKED`, incremento del intento y lease de cinco minutos. Cada trabajador reclama un aviso justo antes de enviarlo. El registro de resultado exige el mismo evento/intento y que no esté enviado.
- El formato detallado y los botones se comparten en `_shared/telegram-message.mjs`, incluyendo `resumen`, `cuadre` y `administracion`.

## Reintentos y resumen

- Cloud drena hasta ocho avisos por llamada y vuelve a despertar la cola si queda trabajo listo. El transporte Telegram tiene un plazo de siete segundos y no se repite a ciegas dentro de la función.
- Ante un fallo, `proximo` conserva el retraso exponencial o `retry_after`; GitHub Actions sigue siendo el respaldo cada cinco minutos. No se creó un sondeo Cloud permanente. Tras diez reclamos se conserva el aviso para revisión.
- La tarea diaria gestionada llama con `{"action":"summary","source":"daily"}`. El resumen cuenta avisos por tipo del día anterior, en hora de Cuba, solo posteriores a la activación. No genera históricos ni consulta datos económicos.
- **Limitación:** la tabla de rutinas y los disparadores del resumen de gastos/almacén/precios de `20261207000400_alfaro_telegram_avisos_operativos.sql` no están instalados en producción. El resumen nuevo es de avisos, no de esas rutinas. No se instaló esa migración completa por su alcance más amplio.

## Validación sin operaciones económicas

El único fixture permitido tiene evento `prueba:cloud-inmediato:20261208`, tipo `resumen`, y produce exactamente `Prueba de aviso inmediato de AlFaroCafé`. Comprobar `envio_id`, `enviado_por='cloud'`, `enviado_en-creado_en` y el registro Cloud `source='database'`. No registrar nombres, mensajes ajenos, credenciales ni errores de transporte sin sanear.

## Reversión operativa

1. Cambiar únicamente `activo=false` en `private.alfaro_telegram_cloud_config` para detener las llamadas inmediatas; conservar la tabla y toda la cola.
2. Eliminar la tarea diaria mediante la herramienta de tareas gestionadas Cloud, verificando su nombre/id.
3. Mantener GitHub Actions y sus funciones de reclamo/resultado. El formatter compartido forma parte del respaldo y no se debe retirar solo.
4. Para detener también envíos programados a través de la función, retirar la tarea diaria; la configuración privada solo controla el despertar de la cola.

Telegram no ofrece clave de idempotencia para `sendMessage`: un timeout después de aceptar el mensaje o un fallo al guardar su confirmación puede causar duplicados en un reintento. El lease evita envíos concurrentes normales, pero no promete entrega exactamente una vez ante confirmaciones perdidas o un trabajador suspendido más allá del lease.
