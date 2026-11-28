# Activación segura del PIN único (borrador de despliegue)

Estado: implementación en rama de revisión; NO habilitar en producción hasta ejecutar las pruebas SQL de integración en un clon aislado y confirmar los pendientes de caché/offline. No se modifica el entorno de Lovable Cloud mediante estos commits.

## Hallazgos confirmados por consultas de solo lectura

- El historial real de `supabase_migrations.schema_migrations` contiene 18 versiones y termina en 20261123200400. Algunas funciones posteriores existen por ejecución manual. No registrar archivos como aplicados solo porque están en GitHub.
- Las políticas antiguas de pin_users, catálogo, cuadres y CxC permiten acceso demasiado amplio a authenticated; una sesión anónima de Supabase obtiene ese rol.
- La función anterior aprobar_abono_pendiente confía en el ID del administrador enviado por el cliente; registrar_abono y revertir_abono tenían EXECUTE para anon.
- La Caja anterior usa credenciales privadas distintas de los hashes generales. No se debe convertir ni importar una credencial histórica de Caja como PIN general automáticamente.

## Qué incluye la rama

- Sesión privada vinculada al auth.uid del dispositivo, token aleatorio, bcrypt, caducidad y comprobación de rol/estado en servidor.
- Un token para Caja, Turnos, Efectivo, CxC y Notificaciones; no se piden PIN adicionales del operador en el modo unificado. El relevo de otra persona mantiene la confirmación con el PIN único de esa persona.
- Directorio de perfiles sin hashes, administración de PIN mediante RPC, revocación de sesiones y auditoría de gestión.
- Caché por perfil y bloqueo de respuestas de sincronización obsoletas; el almacén local anterior se conserva.
- RPC de CxC que obtiene el actor real del servidor; las funciones contables existentes se reutilizan.
- Políticas RLS y revocación de los RPC antiguos en un script de activación explícita.
- El modo unificado requiere conexión para iniciar sesión y confirmar operaciones. El modo offline completo no está autorizado todavía. No se descartan colas antiguas, pero tampoco se reproducen automáticamente con la identidad de otro usuario.

## Orden de despliegue

1. No fusionar este PR ni publicar mientras existan pruebas pendientes. Hacer una copia de seguridad de base de datos, schema/ACL/RLS y de las colas y borradores locales. Verificar que no haya cuadres pendientes de subir. No subir datos de producción a GitHub.
2. Crear un clon aislado con datos sintéticos, no usar la base productiva para pruebas destructivas. Inventariar objetos y migraciones. Comparar definiciones de las funciones realmente instaladas con las versiones de GitHub. Reconciliar los cambios manuales existentes uno por uno (no insertar versiones ficticias en schema_migrations).
3. Instalar y probar en orden las migraciones 20261128190000 a 20261128190400, luego 20261128201000 a 20261128201400. Las nuevas RPC de acceso no deben tener permisos de ejecución para anon ni authenticated todavía. No ejecutar ciegamente migraciones viejas ya aplicadas.
4. En el clon, ensayar una ventana de mantenimiento. Bloquear el acceso antiguo a pin_users y mutaciones financieras antes de aprovisionar credenciales. Verificar identidad y rol de todos los perfiles existentes; mantener sus UUID. Emitir PIN nuevos con la función privada `private.alfaro_emitir_pin(uuid)`, exclusivamente desde la consola SQL autorizada. Entregar los PIN de forma segura, no guardarlos en el código, chats ni registros de auditoría. La función retorna un PIN por perfil, no el hash.
5. Ensayar `supabase/cutover/activar_pin_unificado.sql` en el clon. Es una operación manual, no una migración automática: invalida sesiones anteriores, retira el acceso a hashes antiguos, restringe tablas y RPC y habilita el nuevo acceso. Si un perfil activo no tiene credencial, debe abortar.
6. Compilar la aplicación de pruebas con `VITE_ALFARO_PIN_UNIFICADO=true` contra el clon. Nunca apuntar ese build al entorno productivo durante el ensayo. Sin esa variable, el sistema nuevo permanece apagado.
7. Ejecutar el plan de pruebas de abajo. Revisar registros, cantidades de cuadres/deudas/abonos, saldos, inventarios y permisos antes/después. Revisar tanto llamadas directas con anon/authenticated como la UI.
8. Solo si todo pasa, coordinar una ventana de mantenimiento real, volver a hacer respaldo, reconciliar migraciones, aprovisionar usuarios reales, ejecutar corte y publicar el build unificado. No dejar abierta una ventana con credenciales activas y pin_users modificable. Limpiar caché legacy de cada dispositivo únicamente después de verificar que todas las colas fueron respaldadas y sincronizadas.

## Pruebas obligatorias

- PIN incorrecto, bloqueo de intentos, usuario inactivo, dispositivo distinto, token caducado, cambio de rol, cambio de PIN, logout durante login; intentos desde una sesión anónima sin PIN.
- Admin/dueña: Caja, CxC, cuadres, almacén, auditoría, configuración, recepción de efectivo; verificar el actor y los saldos.
- Dependiente: consultar solo sus turnos/cuadres y clientes autorizados; no leer costos del catálogo, informes mensuales, hashes, borradores ni datos de otros perfiles; no aprobar/revertir abonos ni modificar usuarios, almacén o cuadres administrativos.
- Recargar página, navegar directo a Caja, cambiar de perfil en el mismo dispositivo, cerrar sesión, retomar un borrador, caída de red y reconexión. No debe existir fuga de datos al cambiar de sesión.
- Precuadre y relevo con PIN del receptor real, entrega de efectivo, abono pendiente con plazo de 24h, aprobación/rechazo, reversión y abono descontado del salario. Preservar validación Final <= Total y los cálculos financieros existentes.
- Notificaciones en iOS/Android, cierre automático y cambio de perfil. Confirmar si deben seguir llegando notificaciones al vencer la sesión; no asumir que la bandeja accesible implica push operativo.
- Verificar que vistas y todas las funciones SECURITY DEFINER, incluyendo Storage y edge functions, no ofrecen rutas alternativas a los datos. Revisar política de historial propio (el JSON del cuadre puede incluir campos de costo). Validar el comportamiento de clientes antiguos con service worker.
- Ejecutar `npm test`, `npm run build`, y build con el flag unificado. CI no sustituye las pruebas SQL o E2E.

## Bloqueos para producción

No se ha ejecutado el SQL de corte ni probado una base aislada. Debe verificarse que las definiciones reales de cada función, los permisos y la migración histórica son compatibles. El cache por perfil separa la aplicación, no constituye cifrado frente a alguien con acceso al almacenamiento del navegador. El modo offline completo y la migración de pendientes necesitan una prueba específica para no perder información.

## Reversión

Antes del corte: conservar el entorno y las colas existentes, no fusionar/publicar y mantener el flag apagado.
Después del corte: no restaurar ciegamente la base anterior ni hacer solo git revert, porque las credenciales antiguas ya se habrán invalidado y los nuevos movimientos podrían perderse. Detener escrituras, conservar/exportar los nuevos movimientos, revocar las RPC unificadas si el problema afecta la seguridad, restaurar schema/ACL mediante un plan revisado y reaprovisionar credenciales seguras. Preferir corregir el fallo preservando los datos y la sesión nueva. No reactivar hashes históricos expuestos.
