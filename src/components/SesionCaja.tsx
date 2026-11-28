import type { ReactNode } from "react";
import { useSesionCaja } from "@/lib/cajaSobrantes";
import { usePinStore } from "@/store/pinStore";
import { Button } from "@/components/ui/button";
import { ShieldCheck } from "lucide-react";

export function SesionCaja({ children }: { children: ReactNode }) {
  const cuenta = useSesionCaja(s => s.cuenta);
  const usuario = usePinStore(s => s.currentUserId);
  const rol = usePinStore(s => s.users.find(u => u.id === s.currentUserId)?.role);
  const logout = usePinStore(s => s.logout);
  const autorizado = rol === "admin" || rol === "duena";
  if (autorizado && cuenta && cuenta === usuario) return <>{children}</>;
  return (
    <div className="mx-auto max-w-sm space-y-4 rounded-3xl border border-border bg-card p-6 text-center">
      <ShieldCheck className="mx-auto h-8 w-8 text-primary" />
      <h2 className="text-lg font-bold">Acceso protegido</h2>
      <p className="text-sm text-muted-foreground">
        {autorizado ? "La sesión financiera no está disponible. Vuelve a iniciar sesión desde el acceso general." : "Este apartado requiere permisos de administración."}
      </p>
      {autorizado && <Button onClick={logout} className="w-full">Volver al inicio de sesión</Button>}
    </div>
  );
}
