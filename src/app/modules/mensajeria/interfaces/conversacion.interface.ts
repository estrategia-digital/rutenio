export type EstadoConversacion = 'abierta' | 'cerrada';

export interface Conversacion {
  id: number;
  cliente_telefono: string;
  cliente_nombre: string | null;
  visita_id: number | null;
  estado: EstadoConversacion;
  asignada_a: number | null;
  asignada_a__nombre: string | null;
  ultimo_mensaje_fecha: string | null;
  no_leidos: number;
  requiere_apoyo: boolean;
  pendiente_respuesta?: boolean;
  fecha_ventana_24h: string | null;
  fecha: string;
  fecha_actualizacion: string;
  ultimo_mensaje_preview?: string | null;
  ultimo_mensaje_entrante?: boolean;
}

export interface ListaConversaciones {
  count: number;
  next: string | null;
  previous: string | null;
  results: Conversacion[];
}

export type EstadoPedido = 'pendiente' | 'en_ruta' | 'entregado' | 'novedad';

export interface PedidoConversacion {
  visita_id: number;
  numero: number | null;
  documento: string | null;
  destinatario: string | null;
  direccion: string | null;
  telefono: string | null;
  estado: EstadoPedido;
  cobro: string | number | null;
  fecha: string | null;
  fecha_entrega: string | null;
  despacho_id: number | null;
  despacho_fecha: string | null;
  conductor: string | null;
  placa: string | null;
  cita_inicio: string | null;
  cita_fin: string | null;
}

export interface ResumenMensajeria {
  no_leidas: number;
  mensajes_no_leidos: number;
  requiere_apoyo: number;
}
