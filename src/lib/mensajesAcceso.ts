export function mensajeErrorAcceso(error: unknown, hayConexion: boolean): string {
  if (!hayConexion) {
    return "No tienes conexión. Conéctate a internet para iniciar sesión.";
  }

  const mensaje = error instanceof Error ? error.message : "";
  if (/^PIN (incorrecto|no válido)\.?$/i.test(mensaje)) {
    return "El PIN no es correcto. Revisa los seis números e inténtalo de nuevo.";
  }
  if (/^Demasiados intentos\.?/i.test(mensaje)) {
    return "Hiciste demasiados intentos. Espera unos minutos antes de volver a probar.";
  }
  if (/^(Perfil no disponible|La sesión cambió)\.?$/i.test(mensaje)) {
    return "No pudimos abrir tu perfil. Vuelve a ingresar tu PIN. Si sigue pasando, avisa a administración.";
  }
  return "No pudimos comprobar tu PIN en este momento. Revisa tu conexión e inténtalo de nuevo.";
}
