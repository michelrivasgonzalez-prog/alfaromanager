import { useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Coffee, Mail, Cloud, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { PinPad } from "@/components/PinPad";
import { usePinStore } from "@/store/pinStore";
import { useCuadreStore } from "@/store/cuadreStore";
import { entrarConPinDeCaja } from "@/lib/cajaSobrantes";
import { PIN_UNIFICADO_ACTIVO } from "@/lib/sesionUnificada";
import { ensureCloudSession } from "@/lib/cloudBootstrap";
import { pullPinUsers, pushPinUser } from "@/lib/sync";

export default function Auth() {
  const { state } = useLocation();
  const { users, currentUserId, createUser, login } = usePinStore();
  const [cloudChecked, setCloudChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [checkingCloud, setCheckingCloud] = useState(true);

  // onboarding state
  const [step, setStep] = useState<"form" | "pin" | "confirm">("form");
  const [nombre, setNombre] = useState("");
  const [recoveryEmail, setRecoveryEmail] = useState("");
  const [firstPin, setFirstPin] = useState("");
  const [showRecover, setShowRecover] = useState(false);

  // Al arrancar: si el dispositivo está vacío, intenta traer usuarios PIN
  // desde la nube. Si ya hay una cuenta creada allá, saltamos el onboarding
  // y mostramos la pantalla de PIN.
  useEffect(() => {
    (async () => {
      if (PIN_UNIFICADO_ACTIVO || users.length > 0) {
        setCheckingCloud(false);
        return;
      }
      try {
        const ok = await ensureCloudSession();
        if (!ok) return;
        const remote = await pullPinUsers();
        setCloudChecked(true);
        if (remote.length > 0) {
          usePinStore.setState({ users: remote });
          toast.success("Cuenta encontrada en la nube. Ingresa tu PIN.");
        }
      } catch {
        // Sin confirmación remota, no se permite crear un administrador.
      } finally {
        setCheckingCloud(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (currentUserId) {
    const destino = state?.volverA;
    const ruta = typeof destino === "string" && destino.startsWith("/") &&
      !destino.startsWith("//") && !destino.includes("\\")
      ? new URL(destino, window.location.origin)
      : null;
    const volverA = ruta?.origin === window.location.origin &&
      ruta.pathname.replace(/\/+$/, "").toLowerCase() !== "/auth"
      ? ruta.pathname + ruta.search + ruta.hash
      : "/";
    return <Navigate to={volverA} replace />;
  }

  if (!PIN_UNIFICADO_ACTIVO && checkingCloud && users.length === 0) {
    return (
      <Wrapper subtitle="Buscando cuenta en la nube…">
        <div className="flex flex-col items-center gap-3 py-6 text-muted-foreground">
          <RefreshCw className="h-6 w-6 animate-spin" />
          <p className="text-xs">Un momento…</p>
        </div>
      </Wrapper>
    );
  }

  if (!PIN_UNIFICADO_ACTIVO && users.length === 0 && !cloudChecked) {
    return (
      <Wrapper subtitle="No se pudo verificar la cuenta">
        <p className="text-sm text-muted-foreground">Conéctate a internet para verificar los usuarios existentes. No se creará una cuenta nueva sin comprobar la nube.</p>
        <Button onClick={() => window.location.reload()} className="mt-4 w-full">Reintentar</Button>
      </Wrapper>
    );
  }

  // ---- Onboarding: solo con directorio remoto y local confirmados vacíos ----
  if (!PIN_UNIFICADO_ACTIVO && users.length === 0) {
    if (step === "form") {
      return (
        <Wrapper subtitle="Crea tu cuenta de administrador">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!nombre.trim() || !recoveryEmail.trim()) return;
              setStep("pin");
            }}
            className="space-y-3"
          >
            <div className="space-y-1">
              <Label>Tu nombre</Label>
              <Input
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1">
              <Label className="flex items-center gap-1">
                <Mail className="h-3.5 w-3.5" /> Email de recuperación
              </Label>
              <Input
                type="email"
                value={recoveryEmail}
                onChange={(e) => setRecoveryEmail(e.target.value)}
                required
              />
              <p className="text-[11px] text-muted-foreground">
                Correo de contacto para recuperación segura cuando esté habilitada.
              </p>
            </div>
            <Button type="submit" className="h-11 w-full rounded-xl gradient-primary">
              Continuar
            </Button>
          </form>
        </Wrapper>
      );
    }
    if (step === "pin") {
      return (
        <Wrapper subtitle="Crea un PIN de 6 dígitos">
          <PinPad
            onComplete={(p) => {
              setFirstPin(p);
              setStep("confirm");
            }}
            error={error}
          />
        </Wrapper>
      );
    }
    return (
      <Wrapper subtitle="Confirma tu PIN">
        <PinPad
          busy={busy}
          error={error}
          onComplete={async (p) => {
            if (p !== firstPin) {
              setError("Los PIN no coinciden");
              setFirstPin("");
              setStep("pin");
              return;
            }
            setBusy(true);
            try {
              if (!await ensureCloudSession() || (await pullPinUsers()).length !== 0) {
                throw new Error("Ya existe una cuenta o no se pudo verificar la nube. Recarga la aplicación.");
              }
              const u = await createUser({
                nombre: nombre.trim(),
                role: "admin",
                pin: p,
                recoveryEmail: recoveryEmail.trim(),
              });
              try {
                await pushPinUser(u);
              } catch (err) {
                usePinStore.getState().removeUser(u.id);
                throw err;
              }
              await login(p);
              toast.success(`Bienvenido, ${u.nombre}`);
            } catch (err: any) {
              setError(err.message || "Error");
            } finally {
              setBusy(false);
            }
          }}
        />
      </Wrapper>
    );
  }

  // ---- Login ----
  if (showRecover) {
    return <Recovery onClose={() => setShowRecover(false)} />;
  }

  return (
    <Wrapper subtitle="Ingresa tu PIN">
      <div className="mb-2 flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
        <Cloud className="h-3 w-3" />
        Sincronización automática activa
      </div>
      <PinPad
        busy={busy}
        error={error}
                onComplete={async (p) => {
          setBusy(true);
          setError(null);
          try {
            // En línea, no aceptar credenciales antiguas si la nube confirma
            // un cambio. Sin red se conserva el acceso local previamente configurado.
            if (!PIN_UNIFICADO_ACTIVO && navigator.onLine) {
              try {
                const remote = await pullPinUsers();
                usePinStore.setState({ users: remote });
              } catch {
                // El modo offline existente se conserva; no autoriza RPC protegidas.
              }
            }
            const u = await login(p);
            if (u) {
              // Si es dependiente, verificar si está inactiva en los ajustes
              if (u.role === "dependiente") {
                const settings = useCuadreStore.getState().settings;
                const inactivos: string[] = (settings as any).dependientesInactivos ?? [];
                if (inactivos.some((n) => n.trim().toLowerCase() === u.nombre.trim().toLowerCase())) {
                  usePinStore.getState().logout();
                  setError("Esta cuenta de dependiente se encuentra desactivada. Consulta con la administración.");
                  return;
                }
              }

              // Si es admin o dueña, activar la caja con este mismo PIN automáticamente
              if (!PIN_UNIFICADO_ACTIVO && (u.role === "admin" || u.role === "duena")) {
                const caja = await entrarConPinDeCaja(p).catch(() => null);
                if (!caja) toast.info("Caja requiere una credencial autorizada mientras termina la transición.");
              }
              toast.success(`Hola, ${u.nombre}`);
              return;
            }
            if (PIN_UNIFICADO_ACTIVO) { setError("PIN incorrecto"); return; }
            // Fallback por si inicia con PIN validado desde el servidor
            const deCaja = await entrarConPinDeCaja(p);
            if (deCaja) {
              toast.success(`Hola, ${deCaja.nombre}`);
              return;
            }
            setError("PIN incorrecto");
          } catch (error) {
            setError(error instanceof Error ? error.message : "No se pudo verificar el PIN.");
          } finally {
            setBusy(false);
          }
        }}
      />
      <button
        onClick={() => setShowRecover(true)}
        className="mt-6 w-full text-center text-xs text-muted-foreground hover:text-foreground"
      >
        ¿Olvidaste tu PIN?
      </button>
    </Wrapper>
  );
}

function Wrapper({
  subtitle,
  children,
}: {
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-8">
      <div className="pointer-events-none absolute -left-40 -top-40 h-80 w-80 rounded-full bg-secondary/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 -right-40 h-80 w-80 rounded-full bg-primary/10 blur-3xl" />
      <div className="relative w-full max-w-sm rounded-3xl border border-border/70 bg-card/95 p-5 shadow-elegant sm:p-7">
        <div className="mb-6 space-y-3 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-secondary/10 text-secondary">
            <img src="/alfaro-logo-oficial.webp" alt="Logo oficial de AlFaro Café" className="h-full w-full rounded-2xl object-cover" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight">
              AlFaroCafé <span className="text-secondary">Manager</span>
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
          </div>
        </div>
        {children}
        <p className="mt-6 text-center text-[11px] text-muted-foreground">
          Acceso al sistema de gestión del negocio
        </p>
      </div>
    </div>
  );
}

function Recovery({ onClose }: { onClose: () => void }) {
  return (
    <Wrapper subtitle="Recuperar PIN">
      <p className="text-sm text-muted-foreground">
        La recuperación mediante correo está temporalmente deshabilitada hasta
        disponer de verificación segura. Contacta con la administración para
        recuperar el acceso.
      </p>
      <Button onClick={onClose} className="mt-4 w-full">Volver al acceso</Button>
    </Wrapper>
  );
}
