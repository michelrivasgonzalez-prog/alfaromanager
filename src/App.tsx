import { useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InstallPrompt from "@/components/InstallPrompt";
import PWAUpdateManager from "@/components/PWAUpdateManager";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import AppLayout from "./components/AppLayout";
import Index from "./pages/Index";
import Cuadre from "./pages/Cuadre";
import Historial from "./pages/Historial";
import SalarioHistorico from "./pages/SalarioHistorico";
import CajaSobrantes from "./pages/CajaSobrantes";
import Calendario from "./pages/Calendario";
import Reportes from "./pages/Reportes";
import Productos from "./pages/Productos";
import Usuarios from "./pages/Usuarios";
import Ajustes from "./pages/Ajustes";
import Notificaciones from "./pages/Notificaciones";
import Almacen from "./pages/Almacen";
import Cobrar from "./pages/Cobrar";
import ClienteDetalle from "./pages/ClienteDetalle";
import Abonar from "./pages/Abonar";
import Buscar from "./pages/Buscar";
import Auth from "./pages/Auth";
import NotFound from "./pages/NotFound";
import { usePinStore } from "@/store/pinStore";
import { sessionIsValid } from "@/lib/sessionClock";
import { PIN_UNIFICADO_ACTIVO, comprobarSesionUnificada, sesionUnificadaActual } from "@/lib/sesionUnificada";

const queryClient = new QueryClient();
usePinStore.subscribe((next, previous) => {
  if (next.currentUserId !== previous.currentUserId ||
      next.users.find(u => u.id === next.currentUserId)?.role !== previous.users.find(u => u.id === previous.currentUserId)?.role) {
    void queryClient.cancelQueries();
    queryClient.clear();
  }
});

function RequireAuth({ children }: { children: JSX.Element }) {
  const { pathname, search, hash } = useLocation();
  const currentUserId = usePinStore((s) => s.currentUserId);
  const role = usePinStore((s) => s.users.find(u => u.id === s.currentUserId)?.role);
  const valid = usePinStore((s) => sessionIsValid(s.sessionClock, role));
  const sessionToken = PIN_UNIFICADO_ACTIVO ? sesionUnificadaActual(currentUserId)?.token : undefined;
  const [verifiedToken, setVerifiedToken] = useState<string | null>(null);
  useEffect(() => {
    if (!currentUserId) return;
    let active = true;
    let checking = false;
    let lastActivityRpc = 0;
    const checkServer = async (renew = false) => {
      if (!PIN_UNIFICADO_ACTIVO || checking || !active) return;
      const token = sesionUnificadaActual(currentUserId)?.token;
      if (!token || token !== sessionToken) {
        usePinStore.getState().logout();
        return;
      }
      checking = true;
      try {
        const ok = await comprobarSesionUnificada(renew);
        if (!active || sesionUnificadaActual(currentUserId)?.token !== token) return;
        if (!ok) usePinStore.getState().logout();
        else setVerifiedToken(token);
      } catch {
        // No offline authorization in unified mode until an explicit safe
        // offline policy has been designed and tested.
        if (active && sesionUnificadaActual(currentUserId)?.token === token) setVerifiedToken(null);
      } finally { checking = false; }
    };
    void checkServer();
    const check = () => {
      const s = usePinStore.getState();
      const currentRole = s.users.find(u => u.id === s.currentUserId)?.role;
      if (s.currentUserId && !sessionIsValid(s.sessionClock, currentRole)) s.logout();
    };
    const activity = () => {
      usePinStore.getState().recordActivity();
      if (PIN_UNIFICADO_ACTIVO && Date.now() - lastActivityRpc >= 30_000) {
        lastActivityRpc = Date.now();
        void checkServer(true);
      }
    };
    const onFocus = () => { check(); void checkServer(); };
    const events = ["pointerdown", "keydown", "touchstart"];
    events.forEach(event => window.addEventListener(event, activity, { passive: true }));
    document.addEventListener("visibilitychange", onFocus);
    window.addEventListener("focus", onFocus);
    const timer = window.setInterval(check, 1000);
    const serverTimer = window.setInterval(() => void checkServer(), 30_000);
    check();
    return () => {
      active = false;
      window.clearInterval(timer);
      window.clearInterval(serverTimer);
      events.forEach(event => window.removeEventListener(event, activity));
      document.removeEventListener("visibilitychange", onFocus);
      window.removeEventListener("focus", onFocus);
    };
  }, [currentUserId, role, sessionToken]);
  if (!currentUserId) return <Navigate to="/auth" state={{ volverA: pathname + search + hash }} replace />;
  if (!valid) return null;
  if (PIN_UNIFICADO_ACTIVO && (!sessionToken || verifiedToken !== sessionToken)) {
    return <div className="mx-auto max-w-sm p-6 text-center text-sm text-muted-foreground">Verificando sesión con el servidor. Comprueba la conexión.<button className="mt-4 block w-full underline" onClick={() => usePinStore.getState().logout()}>Volver al acceso general</button></div>;
  }
  return children;
}

function RequireRole({
  allow,
  children,
}: {
  allow: Array<"admin" | "duena" | "dependiente">;
  children: JSX.Element;
}) {
  const { users, currentUserId } = usePinStore();
  const u = users.find((x) => x.id === currentUserId);
  if (!u || !allow.includes(u.role)) return <Navigate to="/" replace />;
  return children;
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <InstallPrompt />
      <PWAUpdateManager />
      <BrowserRouter>
        <Routes>
          <Route path="/auth" element={<Auth />} />
          <Route
            element={
              <RequireAuth>
                <AppLayout />
              </RequireAuth>
            }
          >
            <Route path="/" element={<Index />} />
            <Route
              path="/cuadre/:step"
              element={
                <RequireRole allow={["admin", "duena"]}>
                  <Cuadre />
                </RequireRole>
              }
            />
            <Route
              path="/historial"
              element={
                <RequireRole allow={["admin", "duena"]}>
                  <Historial />
                </RequireRole>
              }
            />
            <Route
              path="/historial/:cuadreId/salario"
              element={<RequireRole allow={["admin", "duena"]}><SalarioHistorico /></RequireRole>}
            />
            <Route
              path="/caja-sobrantes"
              element={<RequireRole allow={["admin", "duena"]}><CajaSobrantes /></RequireRole>}
            />
            <Route
              path="/calendario"
              element={
                <RequireRole allow={["admin", "duena"]}>
                  <Calendario />
                </RequireRole>
              }
            />
            <Route path="/buscar" element={<Buscar />} />
            <Route path="/notificaciones" element={<Notificaciones />} />
            <Route
              path="/reportes"
              element={
                <RequireRole allow={["admin", "duena"]}>
                  <Reportes />
                </RequireRole>
              }
            />
            <Route
              path="/productos"
              element={
                <RequireRole allow={["admin", "duena"]}>
                  <Productos />
                </RequireRole>
              }
            />
            <Route
              path="/usuarios"
              element={
                <RequireRole allow={["admin", "duena"]}>
                  <Usuarios />
                </RequireRole>
              }
            />
            <Route
              path="/ajustes"
              element={
                <RequireRole allow={["admin", "duena"]}>
                  <Ajustes />
                </RequireRole>
              }
            />
            <Route
              path="/almacen"
              element={
                <RequireRole allow={["admin", "duena"]}>
                  <Almacen />
                </RequireRole>
              }
            />
            <Route
              path="/cobrar"
              element={
                <RequireRole allow={["admin", "duena", "dependiente"]}>
                  <Cobrar />
                </RequireRole>
              }
            />
            <Route
              path="/cobrar/clientes/:id"
              element={
                <RequireRole allow={["admin", "duena", "dependiente"]}>
                  <ClienteDetalle />
                </RequireRole>
              }
            />
            <Route
              path="/cobrar/clientes/:id/abonar"
              element={
                <RequireRole allow={["admin", "duena", "dependiente"]}>
                  <Abonar />
                </RequireRole>
              }
            />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
