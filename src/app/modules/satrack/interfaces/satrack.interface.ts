export interface SatrackPosicion {
  placa: string;
  vehiculo_id: number;
  latitud: number | null;
  longitud: number | null;
  direccion?: string | null;
  ciudad?: string | null;
  velocidad?: number | null;
  ignicion?: number | null;
  sentido?: string | null;
  estado_ubicacion?: string | null;
  nivel_bateria?: number | null;
  minutos_mismo_sitio?: number | null;
  fecha_generacion?: string | null;
}

export interface SatrackUbicacionRespuesta {
  error: boolean;
  cache: boolean;
  posiciones: SatrackPosicion[];
}
