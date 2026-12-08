export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      abono_aplicaciones: {
        Row: {
          abono_id: string
          created_at: string
          deuda_id: string
          id: string
          monto: number
        }
        ComputedFields: never
        Insert: {
          abono_id: string
          created_at?: string
          deuda_id: string
          id?: string
          monto: number
        }
        Update: {
          abono_id?: string
          created_at?: string
          deuda_id?: string
          id?: string
          monto?: number
        }
        Relationships: [
          {
            foreignKeyName: "abono_aplicaciones_abono_id_fkey"
            columns: ["abono_id"]
            isOneToOne: false
            referencedRelation: "abonos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "abono_aplicaciones_deuda_id_fkey"
            columns: ["deuda_id"]
            isOneToOne: false
            referencedRelation: "deudas"
            referencedColumns: ["id"]
          },
        ]
      }
      abonos: {
        Row: {
          cliente_id: string
          created_at: string
          credito_generado: number
          cuadre_id: string | null
          deleted_at: string | null
          fecha: string
          fondo_movimiento_id: string | null
          id: string
          monto: number
          nota: string | null
          origen: string | null
          reversa_de: string | null
          updated_at: string
          usuario_id: string | null
          usuario_nombre: string | null
        }
        ComputedFields: never
        Insert: {
          cliente_id: string
          created_at?: string
          credito_generado?: number
          cuadre_id?: string | null
          deleted_at?: string | null
          fecha?: string
          fondo_movimiento_id?: string | null
          id?: string
          monto: number
          nota?: string | null
          origen?: string | null
          reversa_de?: string | null
          updated_at?: string
          usuario_id?: string | null
          usuario_nombre?: string | null
        }
        Update: {
          cliente_id?: string
          created_at?: string
          credito_generado?: number
          cuadre_id?: string | null
          deleted_at?: string | null
          fecha?: string
          fondo_movimiento_id?: string | null
          id?: string
          monto?: number
          nota?: string | null
          origen?: string | null
          reversa_de?: string | null
          updated_at?: string
          usuario_id?: string | null
          usuario_nombre?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "abonos_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "abonos_cuadre_id_fkey"
            columns: ["cuadre_id"]
            isOneToOne: false
            referencedRelation: "cuadres"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "abonos_fondo_movimiento_id_fkey"
            columns: ["fondo_movimiento_id"]
            isOneToOne: false
            referencedRelation: "fondo_sobrantes_movimientos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "abonos_reversa_de_fkey"
            columns: ["reversa_de"]
            isOneToOne: false
            referencedRelation: "abonos"
            referencedColumns: ["id"]
          },
        ]
      }
      abonos_pendientes: {
        Row: {
          aplicaciones: NonNullable<Json>
          aprobado_at: string | null
          aprobado_por_id: string | null
          aprobado_por_nombre: string | null
          cliente_id: string
          creado_at: string
          dependiente_id: string | null
          dependiente_nombre: string
          estado: string
          id: string
          limite_entrega_at: string
          monto: number
          nota: string | null
        }
        ComputedFields: never
        Insert: {
          aplicaciones?: NonNullable<Json>
          aprobado_at?: string | null
          aprobado_por_id?: string | null
          aprobado_por_nombre?: string | null
          cliente_id: string
          creado_at?: string
          dependiente_id?: string | null
          dependiente_nombre: string
          estado?: string
          id?: string
          limite_entrega_at?: string
          monto: number
          nota?: string | null
        }
        Update: {
          aplicaciones?: NonNullable<Json>
          aprobado_at?: string | null
          aprobado_por_id?: string | null
          aprobado_por_nombre?: string | null
          cliente_id?: string
          creado_at?: string
          dependiente_id?: string | null
          dependiente_nombre?: string
          estado?: string
          id?: string
          limite_entrega_at?: string
          monto?: number
          nota?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "abonos_pendientes_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
        ]
      }
      alfaro_efectivo_auditoria: {
        Row: {
          accion: string
          actor_id: string | null
          creado_en: string
          detalle: NonNullable<Json>
          entrega_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          accion: string
          actor_id?: string | null
          creado_en?: string
          detalle?: NonNullable<Json>
          entrega_id: string
          id?: string
        }
        Update: {
          accion?: string
          actor_id?: string | null
          creado_en?: string
          detalle?: NonNullable<Json>
          entrega_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "alfaro_efectivo_auditoria_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "pin_users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alfaro_efectivo_auditoria_entrega_id_fkey"
            columns: ["entrega_id"]
            isOneToOne: false
            referencedRelation: "alfaro_efectivo_entregas"
            referencedColumns: ["id"]
          },
        ]
      }
      alfaro_efectivo_entregas: {
        Row: {
          anulado_en: string | null
          anulado_por: string | null
          created_at: string
          denominaciones_declaradas: NonNullable<Json>
          denominaciones_recibidas: Json | null
          dependiente: string
          dependiente_id: string | null
          entregado_en: string
          estado: string
          id: string
          motivo_anulacion: string | null
          motivo_resolucion: string | null
          nota_conteo: string | null
          observacion: string
          punto_venta: string
          recibido_en: string | null
          recibido_por: string | null
          recibido_por_id: string | null
          resuelto_en: string | null
          total_declarado: number
          total_recibido: number | null
          turno_operativo_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          anulado_en?: string | null
          anulado_por?: string | null
          created_at?: string
          denominaciones_declaradas: NonNullable<Json>
          denominaciones_recibidas?: Json | null
          dependiente: string
          dependiente_id?: string | null
          entregado_en?: string
          estado?: string
          id?: string
          motivo_anulacion?: string | null
          motivo_resolucion?: string | null
          nota_conteo?: string | null
          observacion?: string
          punto_venta: string
          recibido_en?: string | null
          recibido_por?: string | null
          recibido_por_id?: string | null
          resuelto_en?: string | null
          total_declarado: number
          total_recibido?: number | null
          turno_operativo_id: string
          updated_at?: string
        }
        Update: {
          anulado_en?: string | null
          anulado_por?: string | null
          created_at?: string
          denominaciones_declaradas?: NonNullable<Json>
          denominaciones_recibidas?: Json | null
          dependiente?: string
          dependiente_id?: string | null
          entregado_en?: string
          estado?: string
          id?: string
          motivo_anulacion?: string | null
          motivo_resolucion?: string | null
          nota_conteo?: string | null
          observacion?: string
          punto_venta?: string
          recibido_en?: string | null
          recibido_por?: string | null
          recibido_por_id?: string | null
          resuelto_en?: string | null
          total_declarado?: number
          total_recibido?: number | null
          turno_operativo_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "alfaro_efectivo_entregas_anulado_por_fkey"
            columns: ["anulado_por"]
            isOneToOne: false
            referencedRelation: "pin_users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alfaro_efectivo_entregas_dependiente_id_fkey"
            columns: ["dependiente_id"]
            isOneToOne: false
            referencedRelation: "pin_users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alfaro_efectivo_entregas_recibido_por_id_fkey"
            columns: ["recibido_por_id"]
            isOneToOne: false
            referencedRelation: "pin_users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alfaro_efectivo_entregas_turno_operativo_id_fkey"
            columns: ["turno_operativo_id"]
            isOneToOne: false
            referencedRelation: "alfaro_turnos_operativos"
            referencedColumns: ["id"]
          },
        ]
      }
      alfaro_notif_config: {
        Row: {
          created_at: string
          dispatch_secret: string | null
          id: string
          vapid_private_key: string | null
          vapid_public_key: string | null
          vapid_subject: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dispatch_secret?: string | null
          id?: string
          vapid_private_key?: string | null
          vapid_public_key?: string | null
          vapid_subject?: string | null
        }
        Update: {
          created_at?: string
          dispatch_secret?: string | null
          id?: string
          vapid_private_key?: string | null
          vapid_public_key?: string | null
          vapid_subject?: string | null
        }
        Relationships: []
      }
      alfaro_notif_dispositivos: {
        Row: {
          actualizado_en: string
          auth_key: string | null
          auth_uid: string
          dispositivo_id: string
          endpoint: string | null
          habilitado: boolean
          id: string
          nombre_dispositivo: string | null
          p256dh: string | null
          plataforma: string
          preferencias: NonNullable<Json>
          suscrito_en: string | null
          usuario_id: string
        }
        ComputedFields: never
        Insert: {
          actualizado_en?: string
          auth_key?: string | null
          auth_uid: string
          dispositivo_id: string
          endpoint?: string | null
          habilitado?: boolean
          id?: string
          nombre_dispositivo?: string | null
          p256dh?: string | null
          plataforma?: string
          preferencias?: NonNullable<Json>
          suscrito_en?: string | null
          usuario_id: string
        }
        Update: {
          actualizado_en?: string
          auth_key?: string | null
          auth_uid?: string
          dispositivo_id?: string
          endpoint?: string | null
          habilitado?: boolean
          id?: string
          nombre_dispositivo?: string | null
          p256dh?: string | null
          plataforma?: string
          preferencias?: NonNullable<Json>
          suscrito_en?: string | null
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "alfaro_notif_dispositivos_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "pin_users"
            referencedColumns: ["id"]
          },
        ]
      }
      alfaro_notif_entregas: {
        Row: {
          actualizado_en: string
          dispositivo_id: string
          enviado_en: string | null
          estado: string
          evento_id: string
          id: string
          intentos: number
          ultimo_error: string | null
        }
        ComputedFields: never
        Insert: {
          actualizado_en?: string
          dispositivo_id: string
          enviado_en?: string | null
          estado?: string
          evento_id: string
          id?: string
          intentos?: number
          ultimo_error?: string | null
        }
        Update: {
          actualizado_en?: string
          dispositivo_id?: string
          enviado_en?: string | null
          estado?: string
          evento_id?: string
          id?: string
          intentos?: number
          ultimo_error?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "alfaro_notif_entregas_dispositivo_id_fkey"
            columns: ["dispositivo_id"]
            isOneToOne: false
            referencedRelation: "alfaro_notif_dispositivos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alfaro_notif_entregas_evento_id_fkey"
            columns: ["evento_id"]
            isOneToOne: false
            referencedRelation: "alfaro_notif_eventos"
            referencedColumns: ["id"]
          },
        ]
      }
      alfaro_notif_eventos: {
        Row: {
          categoria: string
          clave: string
          contenido: string
          creado_en: string
          destinatario_nombre: string | null
          destino: string
          id: string
          roles: string[]
          titulo: string
        }
        ComputedFields: never
        Insert: {
          categoria: string
          clave: string
          contenido?: string
          creado_en?: string
          destinatario_nombre?: string | null
          destino?: string
          id?: string
          roles?: string[]
          titulo: string
        }
        Update: {
          categoria?: string
          clave?: string
          contenido?: string
          creado_en?: string
          destinatario_nombre?: string | null
          destino?: string
          id?: string
          roles?: string[]
          titulo?: string
        }
        Relationships: []
      }
      alfaro_notif_intentos: {
        Row: {
          auth_uid: string
          desde: string
          intentos: number
        }
        ComputedFields: never
        Insert: {
          auth_uid: string
          desde?: string
          intentos?: number
        }
        Update: {
          auth_uid?: string
          desde?: string
          intentos?: number
        }
        Relationships: []
      }
      alfaro_notif_lecturas: {
        Row: {
          evento_id: string
          leido_en: string
          usuario_id: string
        }
        ComputedFields: never
        Insert: {
          evento_id: string
          leido_en?: string
          usuario_id: string
        }
        Update: {
          evento_id?: string
          leido_en?: string
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "alfaro_notif_lecturas_evento_id_fkey"
            columns: ["evento_id"]
            isOneToOne: false
            referencedRelation: "alfaro_notif_eventos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alfaro_notif_lecturas_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "pin_users"
            referencedColumns: ["id"]
          },
        ]
      }
      alfaro_notif_sesiones: {
        Row: {
          auth_uid: string
          creado_en: string
          id: string
          token_hash: string
          usuario_id: string
          vence: string
        }
        ComputedFields: never
        Insert: {
          auth_uid: string
          creado_en?: string
          id?: string
          token_hash: string
          usuario_id: string
          vence?: string
        }
        Update: {
          auth_uid?: string
          creado_en?: string
          id?: string
          token_hash?: string
          usuario_id?: string
          vence?: string
        }
        Relationships: [
          {
            foreignKeyName: "alfaro_notif_sesiones_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "pin_users"
            referencedColumns: ["id"]
          },
        ]
      }
      alfaro_respaldo_nombres_20261122: {
        Row: {
          datos: NonNullable<Json>
          id: string
          respaldado_en: string | null
          tabla: string
        }
        ComputedFields: never
        Insert: {
          datos: NonNullable<Json>
          id: string
          respaldado_en?: string | null
          tabla: string
        }
        Update: {
          datos?: NonNullable<Json>
          id?: string
          respaldado_en?: string | null
          tabla?: string
        }
        Relationships: []
      }
      alfaro_respaldo_nombres_20261122_v2: {
        Row: {
          contenido: NonNullable<Json>
          entidad: string
          registro_id: string
          respaldado_en: string
        }
        ComputedFields: never
        Insert: {
          contenido: NonNullable<Json>
          entidad: string
          registro_id: string
          respaldado_en?: string
        }
        Update: {
          contenido?: NonNullable<Json>
          entidad?: string
          registro_id?: string
          respaldado_en?: string
        }
        Relationships: []
      }
      alfaro_telegram_cola: {
        Row: {
          creado_en: string
          destino: string | null
          detalle: string | null
          enviado_en: string | null
          enviado_por: string | null
          envio_id: number | null
          evento: string
          fallo: string | null
          intentos: number
          proximo: string
          punto: string | null
          tipo: string
          titulo: string | null
        }
        ComputedFields: never
        Insert: {
          creado_en?: string
          destino?: string | null
          detalle?: string | null
          enviado_en?: string | null
          enviado_por?: string | null
          envio_id?: number | null
          evento: string
          fallo?: string | null
          intentos?: number
          proximo?: string
          punto?: string | null
          tipo: string
          titulo?: string | null
        }
        Update: {
          creado_en?: string
          destino?: string | null
          detalle?: string | null
          enviado_en?: string | null
          enviado_por?: string | null
          envio_id?: number | null
          evento?: string
          fallo?: string | null
          intentos?: number
          proximo?: string
          punto?: string | null
          tipo?: string
          titulo?: string | null
        }
        Relationships: []
      }
      alfaro_turnos_eventos: {
        Row: {
          accion: string
          creado: string
          detalle: NonNullable<Json>
          id: string
          punto_venta: string
          turno_id: string | null
          usuario_id: string | null
        }
        ComputedFields: never
        Insert: {
          accion: string
          creado?: string
          detalle?: NonNullable<Json>
          id?: string
          punto_venta: string
          turno_id?: string | null
          usuario_id?: string | null
        }
        Update: {
          accion?: string
          creado?: string
          detalle?: NonNullable<Json>
          id?: string
          punto_venta?: string
          turno_id?: string | null
          usuario_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "alfaro_turnos_eventos_turno_id_fkey"
            columns: ["turno_id"]
            isOneToOne: false
            referencedRelation: "alfaro_turnos_operativos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alfaro_turnos_eventos_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "pin_users"
            referencedColumns: ["id"]
          },
        ]
      }
      alfaro_turnos_intentos: {
        Row: {
          auth_uid: string
          desde: string
          intentos: number
        }
        ComputedFields: never
        Insert: {
          auth_uid: string
          desde?: string
          intentos?: number
        }
        Update: {
          auth_uid?: string
          desde?: string
          intentos?: number
        }
        Relationships: []
      }
      alfaro_turnos_operativos: {
        Row: {
          asignado_por: string | null
          creado: string
          dependiente: string
          estado: string
          fin: string | null
          finales: Json | null
          fuente: string
          fuente_id: string | null
          id: string
          inicio: string
          inicios: NonNullable<Json>
          observacion: string | null
          precuadre_id: string | null
          punto_venta: string
          relevo_de: string | null
          usuario_id: string | null
        }
        ComputedFields: never
        Insert: {
          asignado_por?: string | null
          creado?: string
          dependiente: string
          estado?: string
          fin?: string | null
          finales?: Json | null
          fuente?: string
          fuente_id?: string | null
          id?: string
          inicio?: string
          inicios?: NonNullable<Json>
          observacion?: string | null
          precuadre_id?: string | null
          punto_venta: string
          relevo_de?: string | null
          usuario_id?: string | null
        }
        Update: {
          asignado_por?: string | null
          creado?: string
          dependiente?: string
          estado?: string
          fin?: string | null
          finales?: Json | null
          fuente?: string
          fuente_id?: string | null
          id?: string
          inicio?: string
          inicios?: NonNullable<Json>
          observacion?: string | null
          precuadre_id?: string | null
          punto_venta?: string
          relevo_de?: string | null
          usuario_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "alfaro_turnos_operativos_asignado_por_fkey"
            columns: ["asignado_por"]
            isOneToOne: false
            referencedRelation: "pin_users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alfaro_turnos_operativos_relevo_de_fkey"
            columns: ["relevo_de"]
            isOneToOne: false
            referencedRelation: "alfaro_turnos_operativos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alfaro_turnos_operativos_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "pin_users"
            referencedColumns: ["id"]
          },
        ]
      }
      alfaro_turnos_sesiones: {
        Row: {
          auth_uid: string
          token_hash: string
          usuario_id: string
          vence: string
        }
        ComputedFields: never
        Insert: {
          auth_uid: string
          token_hash: string
          usuario_id: string
          vence: string
        }
        Update: {
          auth_uid?: string
          token_hash?: string
          usuario_id?: string
          vence?: string
        }
        Relationships: [
          {
            foreignKeyName: "alfaro_turnos_sesiones_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "pin_users"
            referencedColumns: ["id"]
          },
        ]
      }
      almacen_movimientos: {
        Row: {
          cantidad: number
          costo_unitario: number | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          fecha: string
          id: string
          observacion: string | null
          producto_id: string
          receptor: string | null
          reversion_de: string | null
          tipo: Database["public"]["Enums"]["movimiento_tipo"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cantidad: number
          costo_unitario?: number | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          fecha?: string
          id?: string
          observacion?: string | null
          producto_id: string
          receptor?: string | null
          reversion_de?: string | null
          tipo: Database["public"]["Enums"]["movimiento_tipo"]
          updated_at?: string
        }
        Update: {
          cantidad?: number
          costo_unitario?: number | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          fecha?: string
          id?: string
          observacion?: string | null
          producto_id?: string
          receptor?: string | null
          reversion_de?: string | null
          tipo?: Database["public"]["Enums"]["movimiento_tipo"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "almacen_movimientos_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "almacen_productos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "almacen_movimientos_reversion_de_fkey"
            columns: ["reversion_de"]
            isOneToOne: false
            referencedRelation: "almacen_movimientos"
            referencedColumns: ["id"]
          },
        ]
      }
      almacen_productos: {
        Row: {
          costo_actual: number | null
          created_at: string
          deleted_at: string | null
          id: string
          nombre: string
          permite_negativo: boolean
          stock_minimo: number
          unidad: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          costo_actual?: number | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          nombre: string
          permite_negativo?: boolean
          stock_minimo?: number
          unidad?: string
          updated_at?: string
        }
        Update: {
          costo_actual?: number | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          nombre?: string
          permite_negativo?: boolean
          stock_minimo?: number
          unidad?: string
          updated_at?: string
        }
        Relationships: []
      }
      app_settings: {
        Row: {
          id: string
          settings: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          settings?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          id?: string
          settings?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      auditoria: {
        Row: {
          accion: string
          detalle: Json | null
          entidad: string
          entidad_id: string | null
          fecha: string
          id: string
          usuario_id: string | null
          usuario_nombre: string | null
        }
        ComputedFields: never
        Insert: {
          accion: string
          detalle?: Json | null
          entidad: string
          entidad_id?: string | null
          fecha?: string
          id?: string
          usuario_id?: string | null
          usuario_nombre?: string | null
        }
        Update: {
          accion?: string
          detalle?: Json | null
          entidad?: string
          entidad_id?: string | null
          fecha?: string
          id?: string
          usuario_id?: string | null
          usuario_nombre?: string | null
        }
        Relationships: []
      }
      catalogo: {
        Row: {
          categoria: string | null
          codigo_barras: string | null
          codigos_barras: NonNullable<Json>
          costo: number
          created_at: string
          deleted_at: string | null
          foto_url: string | null
          id: string
          nombre: string
          orden: number
          precio: number
          punto: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          categoria?: string | null
          codigo_barras?: string | null
          codigos_barras?: NonNullable<Json>
          costo?: number
          created_at?: string
          deleted_at?: string | null
          foto_url?: string | null
          id?: string
          nombre: string
          orden?: number
          precio?: number
          punto?: string | null
          updated_at?: string
        }
        Update: {
          categoria?: string | null
          codigo_barras?: string | null
          codigos_barras?: NonNullable<Json>
          costo?: number
          created_at?: string
          deleted_at?: string | null
          foto_url?: string | null
          id?: string
          nombre?: string
          orden?: number
          precio?: number
          punto?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      clientes: {
        Row: {
          created_at: string
          credito: number
          deleted_at: string | null
          id: string
          nombre: string
          observaciones: string | null
          telefono: string | null
          updated_at: string
          uso_count: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          credito?: number
          deleted_at?: string | null
          id?: string
          nombre: string
          observaciones?: string | null
          telefono?: string | null
          updated_at?: string
          uso_count?: number
        }
        Update: {
          created_at?: string
          credito?: number
          deleted_at?: string | null
          id?: string
          nombre?: string
          observaciones?: string | null
          telefono?: string | null
          updated_at?: string
          uso_count?: number
        }
        Relationships: []
      }
      cuadres: {
        Row: {
          created_at: string
          created_by: string | null
          data: NonNullable<Json>
          deleted_at: string | null
          dependiente: string | null
          fecha: string
          finalizado: boolean
          id: string
          punto_venta: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          data: NonNullable<Json>
          deleted_at?: string | null
          dependiente?: string | null
          fecha?: string
          finalizado?: boolean
          id?: string
          punto_venta: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          data?: NonNullable<Json>
          deleted_at?: string | null
          dependiente?: string | null
          fecha?: string
          finalizado?: boolean
          id?: string
          punto_venta?: string
          updated_at?: string
        }
        Relationships: []
      }
      dependientes: {
        Row: {
          created_at: string
          deleted_at: string | null
          id: string
          nombre: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          id?: string
          nombre: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          id?: string
          nombre?: string
        }
        Relationships: []
      }
      deudas: {
        Row: {
          cliente_id: string
          created_at: string
          cuadre_id: string | null
          cuadre_label: string | null
          deleted_at: string | null
          estado: Database["public"]["Enums"]["deuda_estado"]
          fecha: string
          id: string
          productos: NonNullable<Json>
          saldo: number
          total: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cliente_id: string
          created_at?: string
          cuadre_id?: string | null
          cuadre_label?: string | null
          deleted_at?: string | null
          estado?: Database["public"]["Enums"]["deuda_estado"]
          fecha?: string
          id?: string
          productos?: NonNullable<Json>
          saldo: number
          total: number
          updated_at?: string
        }
        Update: {
          cliente_id?: string
          created_at?: string
          cuadre_id?: string | null
          cuadre_label?: string | null
          deleted_at?: string | null
          estado?: Database["public"]["Enums"]["deuda_estado"]
          fecha?: string
          id?: string
          productos?: NonNullable<Json>
          saldo?: number
          total?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "deudas_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
        ]
      }
      fondo_sobrantes_auditoria: {
        Row: {
          estado_anterior: Json | null
          estado_nuevo: Json | null
          fecha: string
          id: string
          movimiento_id: string
          tipo_accion: string
        }
        ComputedFields: never
        Insert: {
          estado_anterior?: Json | null
          estado_nuevo?: Json | null
          fecha?: string
          id?: string
          movimiento_id: string
          tipo_accion: string
        }
        Update: {
          estado_anterior?: Json | null
          estado_nuevo?: Json | null
          fecha?: string
          id?: string
          movimiento_id?: string
          tipo_accion?: string
        }
        Relationships: []
      }
      fondo_sobrantes_movimientos: {
        Row: {
          confirmado_en: string | null
          confirmado_por: string | null
          cuadre_id: string | null
          dependiente: string | null
          detalles: NonNullable<Json>
          estado: string
          id: string
          monto: number
          motivo: string
          periodo_desde: string | null
          periodo_hasta: string | null
          punto_venta: string
          realizado_en: string
          realizado_por: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          confirmado_en?: string | null
          confirmado_por?: string | null
          cuadre_id?: string | null
          dependiente?: string | null
          detalles?: NonNullable<Json>
          estado?: string
          id?: string
          monto: number
          motivo: string
          periodo_desde?: string | null
          periodo_hasta?: string | null
          punto_venta?: string
          realizado_en?: string
          realizado_por: string
          tipo: string
        }
        Update: {
          confirmado_en?: string | null
          confirmado_por?: string | null
          cuadre_id?: string | null
          dependiente?: string | null
          detalles?: NonNullable<Json>
          estado?: string
          id?: string
          monto?: number
          motivo?: string
          periodo_desde?: string | null
          periodo_hasta?: string | null
          punto_venta?: string
          realizado_en?: string
          realizado_por?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "fondo_sobrantes_movimientos_cuadre_id_fkey"
            columns: ["cuadre_id"]
            isOneToOne: false
            referencedRelation: "cuadres"
            referencedColumns: ["id"]
          },
        ]
      }
      pin_users: {
        Row: {
          created_at: string
          deleted_at: string | null
          id: string
          nombre: string
          pin_hash: string
          recovery_email: string | null
          role: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          id: string
          nombre: string
          pin_hash: string
          recovery_email?: string | null
          role: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          id?: string
          nombre?: string
          pin_hash?: string
          recovery_email?: string | null
          role?: string
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          email: string | null
          id: string
          nombre: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          id: string
          nombre?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string | null
          id?: string
          nombre?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      turnos_dependiente: {
        Row: {
          created_at: string
          data: NonNullable<Json>
          deleted_at: string | null
          dependiente: string
          dias_trabajados: number
          entrante: string | null
          enviado_en: string | null
          estado: string
          id: string
          punto_venta: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data?: NonNullable<Json>
          deleted_at?: string | null
          dependiente: string
          dias_trabajados?: number
          entrante?: string | null
          enviado_en?: string | null
          estado?: string
          id?: string
          punto_venta: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          data?: NonNullable<Json>
          deleted_at?: string | null
          dependiente?: string
          dias_trabajados?: number
          entrante?: string | null
          enviado_en?: string | null
          estado?: string
          id?: string
          punto_venta?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      auditoria_unificada: {
        Row: {
          accion: string | null
          detalle: Json | null
          entidad: string | null
          entidad_id: string | null
          fecha: string | null
          id: string | null
          punto: string | null
          tipo: string | null
          usuario_id: string | null
          usuario_nombre: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      fondo_sobrantes_saldo: {
        Row: {
          ingresos_confirmados: number | null
          pendiente_ingresar: number | null
          retiros_confirmados: number | null
          saldo_disponible: number | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      alfaro_aprobar_abono_pendiente: {
        Args: { _solicitud_id: string; p_token: string }
        Returns: undefined
      }
      alfaro_catalogo_dependiente: { Args: { token: string }; Returns: Json }
      alfaro_cerrar_cuadre_con_abono: {
        Args: {
          aplicaciones: Json
          cliente_id: string
          datos: Json
          disponible: number
          p_token: string
        }
        Returns: Json
      }
      alfaro_cerrar_cuadre_con_deuda_turno: {
        Args: {
          aplicaciones: Json
          cliente_id: string
          datos: Json
          disponible: number
          nueva_deuda: Json
          p_token: string
        }
        Returns: Json
      }
      alfaro_cerrar_sesion: { Args: { token: string }; Returns: undefined }
      alfaro_comprobar_sesion: { Args: { token: string }; Returns: boolean }
      alfaro_configuracion_dependiente: {
        Args: { token: string }
        Returns: Json
      }
      alfaro_crear_solicitud_abono: {
        Args: {
          p_aplicaciones: Json
          p_cliente_id: string
          p_monto: number
          p_nota?: string
          p_token: string
        }
        Returns: Json
      }
      alfaro_directorio: {
        Args: { token: string }
        Returns: {
          id: string
          nombre: string
          role: string
        }[]
      }
      alfaro_efectivo_anular: {
        Args: { p_entrega_id: string; p_motivo: string; p_token: string }
        Returns: Json
      }
      alfaro_efectivo_contar: {
        Args: {
          p_den: Json
          p_entrega_id: string
          p_nota?: string
          p_token: string
        }
        Returns: Json
      }
      alfaro_efectivo_enviar: {
        Args: {
          p_den: Json
          p_observacion?: string
          p_token: string
          p_turno_id: string
        }
        Returns: Json
      }
      alfaro_efectivo_listar: {
        Args: { p_token: string; p_turno_id?: string }
        Returns: Json
      }
      alfaro_efectivo_registrar_admin: {
        Args: {
          p_den: Json
          p_id: string
          p_nota: string
          p_token: string
          p_turno_id: string
        }
        Returns: Json
      }
      alfaro_efectivo_resolver: {
        Args: { p_entrega_id: string; p_motivo: string; p_token: string }
        Returns: Json
      }
      alfaro_efectivo_sumar: { Args: { p_den: Json }; Returns: number }
      alfaro_enviar_precuadre: {
        Args: { p_payload: Json; p_token: string }
        Returns: boolean
      }
      alfaro_gestionar_usuario: {
        Args: {
          p_accion: string
          p_nombre?: string
          p_perfil: string
          p_pin?: string
          p_rol?: string
          p_token: string
        }
        Returns: Json
      }
      alfaro_iniciar_sesion: { Args: { pin: string }; Returns: Json }
      alfaro_notif_autorizar: {
        Args: { p_token: string }
        Returns: {
          nombre: string
          rol: string
          usuario_id: string
        }[]
      }
      alfaro_notif_bandeja: {
        Args: { p_limite?: number; p_token: string }
        Returns: Json
      }
      alfaro_notif_cerrar: {
        Args: { p_dispositivo_id: string; p_token: string }
        Returns: boolean
      }
      alfaro_notif_claves_servidor: {
        Args: { p_secreto: string }
        Returns: Json
      }
      alfaro_notif_cola_despacho: {
        Args: { p_secreto: string }
        Returns: {
          auth_key: string
          categoria: string
          contenido: string
          destino: string
          dispositivo_id: string
          endpoint: string
          evento_id: string
          p256dh: string
          titulo: string
        }[]
      }
      alfaro_notif_configuracion: {
        Args: { p_dispositivo_id: string; p_token: string }
        Returns: Json
      }
      alfaro_notif_cup: { Args: { p: number }; Returns: string }
      alfaro_notif_desactivar: {
        Args: { p_dispositivo_id: string; p_token: string }
        Returns: boolean
      }
      alfaro_notif_estado: {
        Args: { p_dispositivo_id: string; p_token: string }
        Returns: Json
      }
      alfaro_notif_iniciar: {
        Args: { p_pin: string; p_usuario_id: string }
        Returns: Json
      }
      alfaro_notif_leer: {
        Args: { p_evento_id?: string; p_token: string }
        Returns: boolean
      }
      alfaro_notif_preferencias: {
        Args: {
          p_dispositivo_id: string
          p_preferencias: Json
          p_token: string
        }
        Returns: Json
      }
      alfaro_notif_prueba: {
        Args: { p_dispositivo_id: string; p_token: string }
        Returns: string
      }
      alfaro_notif_public_key: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      alfaro_notif_reportar_entrega: {
        Args: {
          p_dispositivo_id: string
          p_error?: string
          p_estado: string
          p_evento_id: string
          p_secreto: string
        }
        Returns: undefined
      }
      alfaro_notif_suscribir: {
        Args: {
          p_dispositivo_id: string
          p_plataforma?: string
          p_subscription: Json
          p_token: string
        }
        Returns: boolean
      }
      alfaro_rechazar_abono_pendiente: {
        Args: { p_id: string; p_token: string }
        Returns: undefined
      }
      alfaro_registrar_abono: {
        Args: {
          _aplicaciones: Json
          _cliente_id: string
          _monto: number
          _nota?: string
          p_token: string
        }
        Returns: string
      }
      alfaro_renovar_actividad: { Args: { token: string }; Returns: boolean }
      alfaro_revertir_abono: {
        Args: { _abono_id: string; _nota?: string; p_token: string }
        Returns: string
      }
      alfaro_telegram_cloud_configurar: {
        Args: { p_secreto: string; p_url: string }
        Returns: undefined
      }
      alfaro_telegram_cloud_continuar: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      alfaro_telegram_cloud_resultado: {
        Args: {
          p_envio_id: number
          p_espera: number
          p_evento: string
          p_fallo: string
          p_intento: number
        }
        Returns: boolean
      }
      alfaro_telegram_cloud_resumen: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      alfaro_telegram_resultado_actions: {
        Args: {
          p_envio_id: number
          p_espera: number
          p_evento: string
          p_intento: number
          p_secreto: string
        }
        Returns: boolean
      }
      alfaro_telegram_tomar: {
        Args: Record<PropertyKey, never>
        Returns: {
          creado_en: string
          destino: string | null
          detalle: string | null
          enviado_en: string | null
          enviado_por: string | null
          envio_id: number | null
          evento: string
          fallo: string | null
          intentos: number
          proximo: string
          punto: string | null
          tipo: string
          titulo: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "alfaro_telegram_cola"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      alfaro_telegram_tomar_actions: {
        Args: { p_secreto: string }
        Returns: {
          creado_en: string
          destino: string | null
          detalle: string | null
          enviado_en: string | null
          enviado_por: string | null
          envio_id: number | null
          evento: string
          fallo: string | null
          intentos: number
          proximo: string
          punto: string | null
          tipo: string
          titulo: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "alfaro_telegram_cola"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      alfaro_turnos_asignar: {
        Args: {
          p_dependiente_id: string
          p_fuente?: string
          p_fuente_id?: string
          p_inicios: Json
          p_observacion?: string
          p_punto: string
          p_reemplazar?: boolean
          p_token: string
        }
        Returns: Json
      }
      alfaro_turnos_asignar_desde_cuadre: {
        Args: { p_cuadre_id: string; p_dependiente_id: string; p_token: string }
        Returns: Json
      }
      alfaro_turnos_listar: { Args: { p_token: string }; Returns: Json }
      alfaro_turnos_login: {
        Args: { p_pin: string; p_usuario_id: string }
        Returns: Json
      }
      alfaro_turnos_relevar: {
        Args: {
          p_pin_receptor: string
          p_precuadre_id: string
          p_receptor_id: string
          p_token: string
          p_turno_id: string
        }
        Returns: Json
      }
      alfaro_turnos_usuario: {
        Args: { p_token: string }
        Returns: {
          created_at: string
          deleted_at: string | null
          id: string
          nombre: string
          pin_hash: string
          recovery_email: string | null
          role: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "pin_users"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      alfaro_validar_receptor: {
        Args: {
          p_modo: string
          p_nombre: string
          p_pin: string
          p_token: string
          p_turno_id: string
        }
        Returns: Json
      }
      aprobar_abono_pendiente: {
        Args: {
          _admin_id: string
          _admin_nombre: string
          _solicitud_id: string
        }
        Returns: undefined
      }
      cerrar_caja_con_pin: { Args: { token: string }; Returns: undefined }
      cerrar_cuadre_con_abono: {
        Args: {
          aplicaciones: Json
          cliente_id: string
          datos: Json
          disponible: number
        }
        Returns: Json
      }
      cerrar_cuadre_con_fondo: {
        Args: { datos: Json; esperado: Json; operacion: string; token: string }
        Returns: Json
      }
      compensar_deuda_fondo: {
        Args: {
          cliente: string
          deuda: string
          importe: number
          motivo: string
          operacion: string
          token?: string
        }
        Returns: string
      }
      conciliar_sobrante_editado: {
        Args: { cuadre_id: string; esperado: number; token: string }
        Returns: Json
      }
      confirmar_ajuste_sobrante: {
        Args: { esperado: number; movimiento_id: string; token: string }
        Returns: Json
      }
      consultar_fondo_para_cuadre: {
        Args: { cuadre_id: string; token: string }
        Returns: Json
      }
      deuda_estado_por_saldo: {
        Args: { _saldo: number; _total: number }
        Returns: Database["public"]["Enums"]["deuda_estado"]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      iniciar_caja_con_pin: { Args: { pin: string }; Returns: Json }
      operar_caja_sobrantes: {
        Args: { accion: string; solicitud: Json; token: string }
        Returns: Json
      }
      registrar_abono: {
        Args: {
          _aplicaciones: Json
          _cliente_id: string
          _fecha?: string
          _monto: number
          _nota?: string
          _usuario_id?: string
          _usuario_nombre?: string
        }
        Returns: string
      }
      revertir_abono: {
        Args: {
          _abono_id: string
          _nota?: string
          _usuario_id?: string
          _usuario_nombre?: string
        }
        Returns: string
      }
      vincular_faltante_kamila: {
        Args: { cliente: string; datos: Json; token?: string }
        Returns: string
      }
    }
    Enums: {
      app_role: "admin" | "duena" | "dependiente"
      deuda_estado: "pendiente" | "parcial" | "pagada"
      movimiento_tipo: "entrada" | "salida"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "duena", "dependiente"],
      deuda_estado: ["pendiente", "parcial", "pagada"],
      movimiento_tipo: ["entrada", "salida"],
    },
  },
} as const
