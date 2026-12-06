import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatoDinero, registrarEntregaAdministrativa, validarDenominaciones } from "@/lib/entregasEfectivo";
import type { TurnoOperativo } from "@/lib/turnosOperativos";
import { emptyDen } from "@/store/cuadreStore";
import { ConteoBilletes } from "./ConteoBilletes";

const vacio = () => ({ id: "", turno: "", billetes: emptyDen(), nota: "" });

export function RegistrarEntregaAdministrativa({ usuarioId, turnos, refrescar }: {
  usuarioId: string;
  turnos: TurnoOperativo[];
  refrescar: () => Promise<void>;
}) {
  const clave = "alfaro-efectivo-admin-borrador:" + usuarioId;
  const [borrador, setBorrador] = useState(() => {
    try { return JSON.parse(localStorage.getItem(clave) || "null") as ReturnType<typeof vacio> ?? vacio(); }
    catch { return vacio(); }
  });
  const [enviando, setEnviando] = useState(false);
  const [errorLocal, setErrorLocal] = useState(false);
  const guardar = (datos: ReturnType<typeof vacio>) => {
    setBorrador(datos);
    try {
      localStorage.setItem(clave, JSON.stringify(datos));
      setErrorLocal(false);
      return true;
    } catch {
      setErrorLocal(true);
      return false;
    }
  };

  const registrar = async () => {
    let total: number;
    try { total = validarDenominaciones(borrador.billetes); }
    catch (error) { toast.error((error as Error).message); return; }
    if (!navigator.onLine) {
      toast.error("Sin conexión. El borrador se conserva en este dispositivo si el guardado local está disponible.");
      return;
    }
    if (!borrador.id && !window.confirm(`¿Registrar ${formatoDinero(total)} que ya recibiste y contaste físicamente?`)) return;
    const solicitud = { ...borrador, id: borrador.id || crypto.randomUUID() };
    if (!guardar(solicitud)) return;
    setEnviando(true);
    try {
      await registrarEntregaAdministrativa(usuarioId, solicitud.id, solicitud.turno, solicitud.billetes, solicitud.nota);
      guardar(vacio());
      toast.success("Entrega confirmada para el Cuadre Oficial.");
      void refrescar();
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setEnviando(false);
    }
  };

  const activos = turnos.filter(turno => turno.estado === "activo");
  const bloqueado = enviando || !!borrador.id;
  return (
    <details className="space-y-3 rounded-xl border border-border p-3">
      <summary className="cursor-pointer text-sm font-bold">Registrar entrega recibida</summary>
      <p className="text-xs text-muted-foreground">Usa el conteo físico si la dependienta aún no ha registrado este fajo. Si ya aparece en pendientes, confirma esa entrega.</p>
      <label className="block text-xs font-medium">
        Turno de la dependienta
        <select className="mt-1 block h-10 w-full rounded-xl border bg-background px-2"
          value={borrador.turno} disabled={bloqueado}
          onChange={(event) => guardar({ ...borrador, turno: event.target.value })}>
          <option value="">Selecciona un turno activo</option>
          {activos.map(turno => <option key={turno.id} value={turno.id}>{turno.dependiente} · {turno.punto_venta}</option>)}
          {borrador.turno && !activos.some(turno => turno.id === borrador.turno) &&
            <option value={borrador.turno}>Turno guardado en el borrador</option>}
        </select>
      </label>
      <ConteoBilletes value={borrador.billetes} idPrefix="entrega-admin-billetes" disabled={bloqueado}
        onChange={(billetes) => guardar({ ...borrador, billetes })} />
      <Input aria-label="Nota de la entrega" placeholder="Nota opcional" maxLength={500}
        disabled={bloqueado} value={borrador.nota} onChange={(event) => guardar({ ...borrador, nota: event.target.value })}/>
      {errorLocal && <p role="alert" className="text-xs text-destructive">No se pudo guardar el borrador en el dispositivo. Mantén abierta esta pantalla.</p>}
      {borrador.id && <p className="text-xs text-muted-foreground">Si la confirmación se interrumpió, reintenta esta misma entrega para evitar duplicados.</p>}
      <Button type="button" disabled={enviando || (!borrador.id && !activos.some(turno => turno.id === borrador.turno))}
        onClick={() => void registrar()}>{enviando ? "Registrando…" : borrador.id ? "Reintentar registro" : "Confirmar entrega"}</Button>
      {borrador.id && <Button type="button" variant="ghost" disabled={enviando} onClick={() => {
        if (window.confirm("Antes de descartar, verifica en el historial si esta entrega se confirmó. ¿Descartar el borrador?")) guardar(vacio());
      }}>Descartar borrador</Button>}
    </details>
  );
}
