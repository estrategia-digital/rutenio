import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  OnDestroy,
  OnInit,
  signal,
  ViewChild,
} from '@angular/core';
import {
  GoogleMapsModule,
  MapInfoWindow,
  MapMarker,
} from '@angular/google-maps';
import { RouterLink } from '@angular/router';
import {
  filter,
  debounceTime,
  distinctUntilChanged,
  finalize,
  interval,
  Observable,
  Subject,
  switchMap,
  take,
  takeUntil,
} from 'rxjs';
import { obtenerConfiguracionInformacion } from '../../../../redux/selectors/configuracion.selectors';
import { obtenerAccesoSatrack } from '../../../../redux/selectors/contenedor.selector';
import { Alerta } from '../../../../interfaces/alerta/alerta.interface';
import { KTModal } from '../../../../../metronic/core';
import { General } from '../../../../common/clases/general';
import { ButtonComponent } from '../../../../common/components/ui/button/button.component';
import { ModalDefaultComponent } from '../../../../common/components/ui/modals/modal-default/modal-default.component';
import { ModalStandardComponent } from '../../../../common/components/ui/modals/modal-standard/modal-standard.component';
import { ModalService } from '../../../../common/components/ui/modals/service/modal.service';
import { PaginadorComponent } from '../../../../common/components/ui/paginacion/paginador/paginador.component';
import { FormatFechaPipe } from '../../../../common/pipes/formatear_fecha';
import { RedondearPipe } from '../../../../common/pipes/redondear.pipe';
import { GeneralService } from '../../../../common/services/general.service';
import { GeneralApiService } from '../../../../core';
import { ParametrosApi, RespuestaApi } from '../../../../core/types/api.type';
import {
  Despacho,
  DespachoDetalle,
} from '../../../../interfaces/despacho/despacho.interface';
import { Ubicacion } from '../../../../interfaces/ubicacion/ubicacion.interface';
import { Visita } from '../../../../interfaces/visita/visita.interface';
import { VisitaAdicionarTraficoComponent } from '../../../despacho/componentes/despacho-adicionar-visita-trafico/despacho-adicionar-visita-trafico.component';
import { VisitaAdicionarPendienteComponent } from '../../../despacho/componentes/despacho-adicionar-visita/despacho-adicionar-visita-pendiente.component';
import DespachoFormularioComponent from '../../../despacho/componentes/despacho-formulario/despacho-formulario.component';
import { DespachoTabUbicacionComponent } from '../../../despacho/componentes/despacho-tab-ubicacion/despacho-tab-ubicacion.component';
import { DespachoTabVisitaComponent } from '../../../despacho/componentes/despacho-tab-visita/despacho-tab-visita.component';
import { DespachoTrasbordarComponent } from '../../../despacho/componentes/despacho-trasbordar/despacho-trasbordar.component';
import { DespachoTerminacionComponent } from '../../../despacho/componentes/despacho-terminacion/despacho-terminacion.component';
import { TerminacionPreview } from '../../../../interfaces/despacho/terminacion.interface';
import { DespachoApiService } from '../../../despacho/servicios/despacho-api.service';
import { NovedadService } from '../../../novedad/servicios/novedad.service';
import { VisitaService } from '../../../visita/servicios/visita.service';
import { VisitaApiService } from '../../../visita/servicios/visita-api.service';
import { VisitaLiberarComponent } from '../../../visita/componentes/visita-liberar/visita-liberar.component';
import { TraficoService } from '../../servicios/trafico.service';
import { SeguimientoApiService } from '../../servicios/seguimiento-api.service';
import { Seguimiento } from '../../interfaces/seguimiento.interface';
import { FilterTransformerService } from '../../../../core/servicios/filter-transformer.service';
import { TRAFICO_LISTA_FILTERS } from '../../mapeos/trafico-lista-mapeo';
import { FiltroComponent } from '../../../../common/components/ui/filtro/filtro.component';
import { FiltroBaseService } from '../../../../common/components/filtros/filtro-base/services/filtro-base.service';
import { HttpService } from '../../../../common/services/http.service';
import { MapaThemeService } from '../../../../common/services/mapa-theme.service';
import { SatrackApiService } from '../../../satrack/servicios/satrack-api.service';
import { SatrackPosicion } from '../../../satrack/interfaces/satrack.interface';

interface CustomMarker {
  position: google.maps.LatLngLiteral;
  label: google.maps.MarkerLabel;
  title: string;
  infoContent: {
    titulo: string;
    datosVisita: Visita | Despacho;
  };
}

const DEFAULT_MAP_CENTER: google.maps.LatLngLiteral = {
  lat: 6.200713725811437,
  lng: -75.58609508555918,
};
const DEFAULT_MAP_ZOOM = 11;
const MAX_WAYPOINTS = 23;

@Component({
  selector: 'app-trafico-lista',
  standalone: true,
  imports: [
    CommonModule,
    FormatFechaPipe,
    ModalDefaultComponent,
    GoogleMapsModule,
    RedondearPipe,
    DespachoTabVisitaComponent,
    DespachoTabUbicacionComponent,
    VisitaLiberarComponent,
    DespachoFormularioComponent,
    VisitaAdicionarTraficoComponent,
    ButtonComponent,
    VisitaAdicionarPendienteComponent,
    ModalStandardComponent,
    DespachoTrasbordarComponent,
    DespachoTerminacionComponent,
    PaginadorComponent,
    FiltroComponent,
    RouterLink,
  ],
  templateUrl: './trafico-lista.component.html',
  styleUrl: './trafico-lista.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class TraficoListaComponent
  extends General
  implements OnInit, OnDestroy
{
  @ViewChild(MapInfoWindow) infoWindow: MapInfoWindow;
  private _despachoApiService = inject(DespachoApiService);
  private _generalService = inject(GeneralService);
  private _modalService = inject(ModalService);
  private _generalApiService = inject(GeneralApiService);
  private destroy$ = new Subject<void>();
  private _buscar$ = new Subject<string>();
  private _httpService = inject(HttpService);
  private _traficoService = inject(TraficoService);
  private _seguimientoApiService = inject(SeguimientoApiService);
  private novedadService = inject(NovedadService);
  private _visitaService = inject(VisitaService);
  private _visitaApiService = inject(VisitaApiService);
  private _filterTransformerService = inject(FilterTransformerService);
  private _filtroBaseService = inject(FiltroBaseService);
  public mapaTheme = inject(MapaThemeService);
  private _satrackApiService = inject(SatrackApiService);
  public TRAFICO_LISTA_FILTERS = TRAFICO_LISTA_FILTERS;
  public accesoSatrack$ = this.store.select(obtenerAccesoSatrack);
  public satrackPorPlaca = signal<Record<string, SatrackPosicion>>({});
  private _accesoSatrack = false;
  public gpsDespacho = signal<Despacho | null>(null);
  public gpsPosicion = signal<SatrackPosicion | null>(null);
  public gpsCenter: google.maps.LatLngLiteral = DEFAULT_MAP_CENTER;
  private gpsMap?: google.maps.Map;

  public visitaSeleccionada: Visita;
  public despachoSeleccionado: Despacho;
  // Despacho mostrado en el modal del "ojo" (resumen + tabs). Aparte de
  // despachoSeleccionado (que usa el modal de editar) para no pisar su semántica.
  public detalleDespacho = signal<Despacho | null>(null);
  public seguimientos = signal<Seguimiento[]>([]);
  public cargandoSeguimiento = signal<boolean>(false);
  public seguimientoDespacho = signal<Despacho | null>(null);
  // Alerta: guías en el pool listas para rutear pero SIN despachar (leak: se
  // importan después de rutear/salir la ruta y quedan invisibles).
  public sinDespachar = signal<{
    listas: number;
    sin_decodificar: number;
    por_dia: Record<string, number>;
    guias: { numero: number; destinatario: string; direccion: string; fecha: string }[];
  } | null>(null);
  public novedades = signal<string[]>([]);
  public mostarModalDetalleVisita = signal(false);
  public toggleModal = signal(false);
  public toggleModalRuta = signal(false);
  public toggleModalAdicionarVisita = signal(false);
  public toggleModalAdicionarVisitaTrafico = signal(false);
  public toggleModalLiberar = signal(false);
  public toggleModalUbicacion = signal(false);
  public toggleModalTrasbordarTrafico = signal(false);
  public datosTerminacion = signal<TerminacionPreview | null>(null);
  public terminando = signal(false);
  public actualizandoLista = signal<boolean>(false);
  public currentPage = signal(1);
  public cantidadRegistros: number = 0;
  public filtroKey = signal<string>('');
  public nombreFiltro = '';
  public columnaOrdenada = signal<string | null>('id');
  public direccionOrden = signal<'asc' | 'desc' | null>('asc');

  customMarkers: CustomMarker[] = [];
  mostrarMapaFlag = false;
  center: google.maps.LatLngLiteral = DEFAULT_MAP_CENTER;
  zoom = DEFAULT_MAP_ZOOM;
  marcarPosicionesVisitasOrdenadas: google.maps.LatLngLiteral[] = [];
  marcarPosicionesUbicacionesOrdenadas: google.maps.LatLngLiteral[] = [];
  polylineOptions: google.maps.PolylineOptions = {
    strokeColor: '#FF0000',
    strokeOpacity: 1.0,
    strokeWeight: 3,
  };

  private readonly arrParametrosBase: ParametrosApi = {
    ordering: 'id',
    serializador: 'trafico',
    estado_aprobado: 'True',
    estado_terminado: 'False',
    estado_anulado: 'False',
  };

  arrFiltros: Record<string, any> = { page: 1 };

  private alertasIntervaloMs = 30000;
  private alertasIdsMostradas = new Set<number>();
  private mostrandoAlerta = false;

  arrDespachos: Despacho[] = [];
  arrVisitasPorDespacho: Visita[] = [];
  private map: google.maps.Map;
  activeTab: string = 'visitas';
  arrUbicaciones: Ubicacion[] = [];
  mostrarUbicaciones = false;
  directionsResultsVisitas: google.maps.DirectionsResult;
  directionsResultsUbicaciones: google.maps.DirectionsResult;
  despachoIdActual: number | null = null;
  lineasConectoras: google.maps.LatLng[][] = [];
  directionsResultsUbicacionesArray: google.maps.DirectionsResult[] = [];
  customUbicacionMarkers: {
    position: google.maps.LatLngLiteral;
    label: string;
    icon?: google.maps.Icon | google.maps.Symbol;
  }[] = [];
  ubicacionPolylinePath: google.maps.LatLngLiteral[] = [];
  ubicacionPolylineOptions: google.maps.PolylineOptions = {
    strokeColor: '#4285F4',
    strokeOpacity: 0.8,
    strokeWeight: 4,
  };

  constructor() {
    super();
  }

  ngOnInit(): void {
    this._construirFiltros();
    this.filtroKey.set('trafico_lista_filtro');
    this.consultarLista();
    this._iniciarPollingAlertas();
    this._consultarSinDespachar();
    this.accesoSatrack$.pipe(takeUntil(this.destroy$)).subscribe((acceso) => {
      this._accesoSatrack = acceso;
      if (acceso) this._consultarSatrack();
    });
    this._buscar$
      .pipe(
        debounceTime(350),
        distinctUntilChanged(),
        takeUntil(this.destroy$)
      )
      .subscribe((term) => this._aplicarBusquedaRapida(term));
  }

  onBuscar(term: string): void {
    this._buscar$.next(term);
  }

  private _aplicarBusquedaRapida(term: string): void {
    this.currentPage.set(1);
    const { ordering } = this.arrFiltros;
    const t = (term ?? '').trim();
    this.arrFiltros = {
      page: 1,
      ...(ordering ? { ordering } : {}),
      ...(t ? { buscar: t } : {}),
    };
    this._cargarDespachos({}, false);
  }

  private _iniciarPollingAlertas(): void {
    this.store
      .select(obtenerConfiguracionInformacion)
      .pipe(take(1))
      .subscribe((configuracion) => {
        const segundos = configuracion?.rut_alertas_intervalo_segundos ?? 30;
        this.alertasIntervaloMs = Math.max(segundos, 5) * 1000;
      });

    this._consultarAlertas();
    interval(this.alertasIntervaloMs)
      .pipe(
        takeUntil(this.destroy$),
        filter(() => !this.mostrandoAlerta),
        switchMap(() =>
          this._generalApiService.consultaApi<RespuestaApi<Alerta>>(
            'ruteo/alerta/',
            { leida: 'False', ordering: 'fecha' }
          )
        )
      )
      .subscribe({
        next: (respuesta) => this._procesarAlertas(respuesta.results),
        error: (error) => console.error('Error consultando alertas:', error),
      });
  }

  /** Alerta de guías listas pero sin despachar (pool). Read-only; ver endpoint ruteo/visita/sin-despachar/. */
  private _consultarSinDespachar(): void {
    this._generalApiService
      .consultaApi<{
        listas: number;
        sin_decodificar: number;
        por_dia: Record<string, number>;
        guias: { numero: number; destinatario: string; direccion: string; fecha: string }[];
      }>('ruteo/visita/sin-despachar/', {})
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (r) => this.sinDespachar.set(r),
        error: () => this.sinDespachar.set(null),
      });
  }

  /** Reconsulta la alerta de sin-despachar (tras rutear/asignar cambia el pool). */
  recargarSinDespachar(): void {
    this._consultarSinDespachar();
  }

  tieneGps(despacho: Despacho): boolean {
    return !!this.satrackPorPlaca()[despacho.vehiculo__placa];
  }

  estadoGps(pos: SatrackPosicion): string {
    if (pos.ignicion === 1 && (pos.velocidad || 0) > 0) return 'En movimiento';
    return pos.minutos_mismo_sitio != null
      ? `Detenido ${Math.round(pos.minutos_mismo_sitio)} min`
      : 'Detenido';
  }

  enMovimientoGps(pos: SatrackPosicion): boolean {
    return pos.ignicion === 1 && (pos.velocidad || 0) > 0;
  }

  abrirGps(despacho: Despacho): void {
    const pos = this.satrackPorPlaca()[despacho.vehiculo__placa];
    if (!pos || pos.latitud == null || pos.longitud == null) return;
    this.gpsDespacho.set(despacho);
    this.gpsPosicion.set(pos);
    this.gpsCenter = { lat: Number(pos.latitud), lng: Number(pos.longitud) };
    this.openModal('trafico-gps-modal');
    setTimeout(() => {
      if (this.gpsMap) {
        google.maps.event.trigger(this.gpsMap, 'resize');
        this.gpsMap.setCenter(this.gpsCenter);
      }
    }, 300);
    this.changeDetectorRef.detectChanges();
  }

  onGpsMapReady(map: google.maps.Map): void {
    this.gpsMap = map;
  }

  cerrarGps(): void {
    this.closeModal('trafico-gps-modal');
    this.gpsDespacho.set(null);
    this.gpsPosicion.set(null);
  }

  verSeguimientoGps(): void {
    const despacho = this.gpsDespacho();
    if (!despacho) return;
    this.cerrarGps();
    this.abrirSeguimiento(despacho.id);
  }

  private _consultarSatrack(): void {
    if (!this._accesoSatrack) return;
    this._satrackApiService
      .obtenerUbicacion()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (respuesta) => {
          const mapa: Record<string, SatrackPosicion> = {};
          for (const posicion of respuesta.posiciones || []) {
            mapa[posicion.placa] = posicion;
          }
          this.satrackPorPlaca.set(mapa);
          this.changeDetectorRef.detectChanges();
        },
        error: () => {},
      });
  }

  irAVisitasSinDespachar(): void {
    this.router.navigateByUrl('/movimiento/visita/lista');
  }

  private _consultarAlertas(): void {
    this._generalApiService
      .consultaApi<RespuestaApi<Alerta>>('ruteo/alerta/', {
        leida: 'False',
        ordering: 'fecha',
      })
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (respuesta) => this._procesarAlertas(respuesta.results),
        error: (error) => console.error('Error consultando alertas:', error),
      });
  }

  private async _procesarAlertas(alertas: Alerta[]): Promise<void> {
    if (this.mostrandoAlerta) return;
    const pendientes = alertas.filter((a) => !this.alertasIdsMostradas.has(a.id));
    if (pendientes.length === 0) return;
    this.mostrandoAlerta = true;
    try {
      for (const alerta of pendientes) {
        this.alertasIdsMostradas.add(alerta.id);
        await this.alerta.alertaTrafico(
          this._tituloAlerta(alerta),
          this._cuerpoAlerta(alerta)
        );
        this._marcarAlertaLeida(alerta.id);
      }
    } finally {
      this.mostrandoAlerta = false;
    }
  }

  private _tituloAlerta(alerta: Alerta): string {
    if (alerta.tipo === 'parada_prolongada') return 'Parada prolongada';
    if (alerta.tipo === 'fuera_geocerca') return 'Vehículo fuera de geocerca';
    return 'Alerta';
  }

  private _cuerpoAlerta(alerta: Alerta): string {
    const placa = alerta.despacho__vehiculo__placa || 'N/D';
    const fecha = new Date(alerta.fecha).toLocaleString();
    const partes = [
      `<b>Vehículo:</b> ${placa}`,
      `<b>Despacho:</b> ${alerta.despacho ?? 'N/D'}`,
    ];
    if (alerta.visita__numero) {
      partes.push(`<b>Visita:</b> ${alerta.visita__numero} - ${alerta.visita__destinatario || ''}`);
    }
    if (alerta.duracion_minutos) {
      partes.push(`<b>Tiempo detenido:</b> ${alerta.duracion_minutos} min`);
    }
    if (alerta.latitud && alerta.longitud) {
      const url = `https://www.google.com/maps?q=${alerta.latitud},${alerta.longitud}`;
      partes.push(`<a href="${url}" target="_blank" class="text-blue-600 underline">Ver en mapa</a>`);
    }
    partes.push(`<span class="text-xs text-gray-500">${fecha}</span>`);
    return partes.join('<br/>');
  }

  private _marcarAlertaLeida(id: number): void {
    this._httpService
      .patch(`ruteo/alerta/${id}/`, { leida: true })
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        error: (error) => console.error('Error marcando alerta leída:', error),
      });
  }

  private _construirFiltros() {
    this.nombreFiltro = this._filtroBaseService.construirFiltroKey();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  private limpiarInformacionAdicional() {
    this.arrVisitasPorDespacho = [];
    this.customMarkers = [];
    this.directionsResultsVisitas = undefined;
    this.directionsResultsUbicaciones = undefined;
    this.changeDetectorRef.detectChanges();
  }

  /** Centraliza la carga de despachos: garantiza agregarEstadoDespacho() y actualiza cantidadRegistros. */
  private _cargarDespachos(
    parametrosAdicionales: Record<string, any> = {},
    mostrarMensajeExito: boolean = false
  ): void {
    this.arrFiltros = {
      ...this.arrFiltros,
      ...parametrosAdicionales,
    };

    const parametrosConsulta = {
      ...this.arrParametrosBase,
      ...this.arrFiltros,
    };

    this.actualizandoLista.set(true);

    this._generalApiService
      .consultaApi<RespuestaApi<Despacho>>('ruteo/despacho/', parametrosConsulta)
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => {
          this.actualizandoLista.set(false);
        })
      )
      .subscribe({
        next: (respuesta) => {
          this.arrDespachos = this._traficoService.agregarEstadoDespacho(
            respuesta.results
          );

          this.cantidadRegistros = respuesta.count;

          if (mostrarMensajeExito) {
            this.alerta.mensajaExitoso('Lista actualizada.', 'Operación exitosa');
          }

          this._consultarSatrack();
          this.changeDetectorRef.detectChanges();
        },
        error: (error) => {
          console.error('Error al cargar despachos:', error);
          this.alerta.mensajeError(
            'Error',
            'No se pudo cargar la lista de despachos.'
          );
          this.changeDetectorRef.detectChanges();
        },
      });
  }

  consultarLista(filtros: Record<string, any> = {}): void {
    this._cargarDespachos(filtros, false);
  }

  private consultarVisitas(despachoId: number) {
    const parametrosConsultaVisitas: ParametrosApi = {
      limit: 50,
      ordering: 'orden',
      despacho_id: despachoId.toString(),
    };

    return this._generalApiService
      .consultaApi<RespuestaApi<Visita>>(
        'ruteo/visita/',
        parametrosConsultaVisitas
      )
      .pipe(takeUntil(this.destroy$));
  }

  private consultarUbicacion(despachoId: number) {
    const parametrosConsultaUbicacion: ParametrosApi = {
      ordering: '-fecha',
      despacho_id: despachoId.toString(),
    };

    return this._generalApiService
      .consultaApi<RespuestaApi<Ubicacion>>(
        'ruteo/ubicacion/',
        parametrosConsultaUbicacion
      )
      .pipe(takeUntil(this.destroy$));
  }


  recargarDespachos(): void {
    this._cargarDespachos({}, true);
    this._consultarSinDespachar(); // el pool cambia al rutear/asignar
    // Notifica al tab de visitas (si está abierto en el modal) para que
    // refresque sus KPIs y barra de progreso.
    this._visitaService.notificarActualizacionLista();
  }

  descargarPlanoSemantica(id: number) {
    this._httpService.descargarArchivo('ruteo/despacho/plano-semantica/', {
      id,
    });
  }

  confirmarRecalcularRuta(id: number) {
    this.alerta
      .confirmar({
        titulo: '¿Recalcular la ruta?',
        texto:
          'Se recalculará el orden de entrega de todas las visitas del despacho.',
        textoBotonCofirmacion: 'Si, recalcular',
      })
      .then((respuesta) => {
        if (respuesta.isConfirmed) {
          this.recalcularRuta(id);
        }
      });
  }

  recalcularRuta(id: number) {
    this.actualizandoLista.set(true);
    this._visitaApiService
      .ordenarPorDespacho(id)
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => this.actualizandoLista.set(false))
      )
      .subscribe({
        next: (respuesta) => {
          // El backend informa si alguna visita no se pudo reordenar
          // (p. ej. cita obligatoria vencida) y conserva su orden anterior.
          this.alerta.mensajaExitoso(
            respuesta?.mensaje || 'Se recalculó el orden de las entregas'
          );
          this.consultarLista();
          // Refresca el tab de visitas si el modal de detalle está abierto.
          this._visitaService.notificarActualizacionLista();
        },
      });
  }

  imprimirRotulos(id: number) {
    this._visitaService.imprimirRotulosDespacho(id, 'termica');
  }

  // Paso 1 de TERMINAR: pide la vista previa (valida sin cerrar) y abre el
  // modal con el Documento de Terminación. Si hay pendientes, el backend
  // responde 400 y el interceptor muestra el motivo (igual que antes).
  iniciarTerminacion(id: number) {
    this.despachoIdActual = id;
    this._despachoApiService
      .terminarPreview(id)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (datos) => {
          this.datosTerminacion.set(datos);
          this.openModal('terminacion-viaje-modal');
        },
      });
  }

  // Arranca el agente de WhatsApp: le escribe al conductor para reportar novedades.
  // Como los despachos van por placa (sin conductor fijo), el despachador indica el
  // número; si lo deja vacío, el backend cae al conductor asignado (si hay). El 400
  // (sin número/conexión) lo muestra el interceptor.
  async iniciarAgente(id: number) {
    const telefono = await this.alerta.pedirTexto('Consultar al conductor', {
      html: '¿A qué número de WhatsApp le escribimos?<br><small>Dejalo vacío para usar el conductor del despacho.</small>',
      placeholder: 'Ej: 3001234567',
    });
    if (telefono === null) return;
    this._despachoApiService
      .iniciarAgente(id, telefono || undefined)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (respuesta) => {
          this.alerta.mensajaExitoso(respuesta.mensaje);
        },
      });
  }

  async avisarClientes(despacho: Despacho) {
    const r = await this.alerta.confirmar({
      titulo: 'Avisar a los clientes',
      texto:
        'Se enviará un WhatsApp a los destinatarios pendientes avisando que su pedido va en camino.',
      textoBotonCofirmacion: 'Enviar avisos',
      colorConfirmar: 'blue',
    });
    if (!r.isConfirmed) return;
    this._despachoApiService
      .iniciarRuta(despacho.id)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (respuesta) => {
          const notif = respuesta?.notificaciones;
          if (notif?.enviado) {
            const n = notif.destinatarios;
            this.alerta.mensajaExitoso(
              n > 0
                ? `Avisos en cola para ${n} destinatario(s).`
                : 'No hay destinatarios con teléfono válido.',
              'Avisos enviados'
            );
          } else {
            this.alerta.mensajeInformativo(
              'No se enviaron avisos',
              notif?.mensaje || notif?.razon || 'WhatsApp no disponible.'
            );
          }
        },
      });
  }

  // Check-in EN LA APP (distinto del agente WhatsApp de arriba): le manda al
  // conductor la consulta "¿cómo va el viaje?" con opciones; su respuesta queda
  // como registro de seguimiento del viaje. El conductor la ve en la app.
  async consultarSeguimiento(despacho: Despacho) {
    if (!despacho.conductor_id) {
      this.alerta.mensajeInformativo(
        'Sin conductor asignado',
        'Asigná un conductor antes de consultarle en la app.'
      );
      return;
    }
    const r = await this.alerta.confirmar({
      titulo: '¿Cómo va el viaje?',
      texto:
        'Se le enviará la consulta al conductor en la app. Cuando responda, ' +
        'quedará en el seguimiento del viaje.',
      textoBotonCofirmacion: 'Enviar consulta',
      colorConfirmar: 'blue',
    });
    if (!r.isConfirmed) return;
    this._seguimientoApiService
      .consultar(despacho.conductor_id)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: () => {
          this.alerta.mensajaExitoso(
            'Consulta enviada al conductor.',
            'Enviada'
          );
        },
      });
  }

  // Llamada telefónica: abre el marcador del sistema (tel:) y registra la
  // llamada como evento del seguimiento (con una nota opcional de qué se habló).
  async llamarConductor(despacho: Despacho) {
    const telefono = (despacho.conductor_telefono || '').trim();
    if (!telefono) {
      this.alerta.mensajeInformativo(
        'Sin teléfono',
        'El conductor asignado no tiene un teléfono registrado.'
      );
      return;
    }
    // Abre el marcador (en desktop lo maneja el SO/handler; en móvil llama).
    window.open(`tel:${telefono}`, '_self');
    const comentario = await this.alerta.pedirTexto('Registrar la llamada', {
      html: `Llamaste al conductor (${telefono}).<br><small>¿Qué te dijo? (opcional)</small>`,
      placeholder: 'Ej: va retrasado por tráfico, llega en 1h',
    });
    if (comentario === null) return;
    if (!despacho.conductor_id) return;
    this._seguimientoApiService
      .registrarLlamada(
        despacho.conductor_id,
        comentario || `Llamada a ${telefono}`
      )
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: () => {
          this.alerta.mensajaExitoso('Llamada registrada.', 'Registrada');
        },
      });
  }

  abrirSeguimiento(despacho_id: number) {
    const despacho =
      this.arrDespachos.find((d) => d.id === despacho_id) ?? null;
    this.seguimientoDespacho.set(despacho);
    this.seguimientos.set([]);
    this.openModal('trafico-seguimiento-modal');
    // El seguimiento es por CONDUCTOR (muestra todas sus órdenes, no solo esta).
    const conductorId = despacho?.conductor_id;
    if (!conductorId) {
      this.cargandoSeguimiento.set(false);
      return;
    }
    this.cargandoSeguimiento.set(true);
    this._seguimientoApiService
      .timeline(conductorId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (eventos) => {
          this.seguimientos.set(eventos ?? []);
          this.cargandoSeguimiento.set(false);
          this.changeDetectorRef.detectChanges();
        },
        error: () => {
          this.cargandoSeguimiento.set(false);
          this.changeDetectorRef.detectChanges();
        },
      });
  }

  // Asigna (o quita) el conductor de un despacho. El backend propaga a la orden
  // del móvil (VerEntrega.usuario_id) → le aparece al conductor en "Mis Órdenes"
  // con solo actualizar la pantalla, sin cargar por código.
  asignarConductorDespacho(id: number) {
    this._despachoApiService
      .conductores()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: async (conductores) => {
          const items = [
            { valor: '0', etiqueta: 'Sin asignar', avatar: '–', detalle: 'Quitar el conductor de esta orden' },
            ...(conductores ?? []).map((c) => ({
              valor: String(c.id),
              etiqueta: c.nombre,
              // Detalle para distinguir homónimos y para que el buscador matchee
              // por correo/teléfono, no solo por nombre.
              detalle: [c.correo, c.telefono].filter(Boolean).join(' · '),
            })),
          ];
          const elegido = await this.alerta.pedirSeleccionBuscable(
            'Asignar conductor',
            items,
            {
              html: 'El conductor verá esta orden en su app al actualizar la pantalla.',
              confirmButtonText: 'Asignar',
              placeholder: 'Buscar por nombre, correo o teléfono…',
            }
          );
          if (elegido === null) return;
          const conductorId = elegido === '0' ? null : Number(elegido);
          this._despachoApiService
            .asignarConductor(id, conductorId)
            .pipe(takeUntil(this.destroy$))
            .subscribe({
              next: (resp) => {
                this.alerta.mensajaExitoso(resp.mensaje);
                this.consultarLista();
              },
            });
        },
      });
  }

  regenerarIndicadorEntregas(id: number) {
    this._despachoApiService
      .regenerarIndicadorEntregas(id)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (respuesta) => {
          this.alerta.mensajaExitoso(respuesta.mensaje);
          this.consultarLista();
          this.limpiarInformacionAdicional();
        },
      });
  }

  // Paso 2 de TERMINAR: confirma el cierre. Ejecuta la lógica actual de terminar
  // (que además guarda el snapshot), refresca y descarga el documento.
  confirmarTerminacion() {
    const id = this.despachoIdActual;
    if (id == null) return;
    this.terminando.set(true);
    this._despachoApiService
      .terminar(id)
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => this.terminando.set(false))
      )
      .subscribe({
        next: (respuesta) => {
          this.cerrarModalTerminacion();
          this.alerta.mensajaExitoso(respuesta.mensaje);
          this.consultarLista();
          this.limpiarInformacionAdicional();
          this._despachoApiService.descargarTerminacionPdf(id);
        },
      });
  }

  cerrarModalTerminacion() {
    this.closeModal('terminacion-viaje-modal');
    this.datosTerminacion.set(null);
  }

  abrirModalDetalleVisita(despacho_id: number) {
    this.despachoIdActual = despacho_id;
    // Resumen del despacho (asignación, estado, progreso) para el encabezado del
    // modal: se toma de la fila ya cargada, sin pegarle de nuevo al server.
    this.detalleDespacho.set(
      this.arrDespachos.find((d) => d.id === despacho_id) ?? null
    );
    this.openModal('trafico-despacho-visita');
    this.changeDetectorRef.detectChanges();
  }

  abrirModal(despacho_id: number) {
    this.despachoIdActual = despacho_id;
    this.consultarVisitas(despacho_id).subscribe((respuesta) => {
      this.arrVisitasPorDespacho = respuesta.results;
      if (this.arrVisitasPorDespacho.length > 0) {
        this.mostrarMapa(this.arrVisitasPorDespacho, true, false);
      }
      this.toggleModalRuta.set(true);
      this.changeDetectorRef.detectChanges();
    });
  }

  abrirModalLiberar(despacho_id: number) {
    this.despachoIdActual = despacho_id;
    this.toggleModalLiberar.set(true);
    this.changeDetectorRef.detectChanges();
  }

  abrirModalAdicionar(despacho_id: number) {
    this.despachoIdActual = despacho_id;
    this.toggleModalAdicionarVisita.set(true);
    this.changeDetectorRef.detectChanges();
  }

  abrirModalAdicionarVistaTrafico(despacho_id: number) {
    this.despachoIdActual = despacho_id;
    this.toggleModalAdicionarVisitaTrafico.set(true);
    this.changeDetectorRef.detectChanges();
  }

  abrirModalUbicacion() {
    this.mostrarMapa(this.arrDespachos, false, true);
    this.toggleModalUbicacion.set(true);
    this.changeDetectorRef.detectChanges();
  }

  cerrarModal() {
    this.toggleModal.set(false);
    this.limpiarInformacionAdicional();
  }

  cerrarModalRuta() {
    this.toggleModalRuta.set(false);
    this.limpiarInformacionAdicional();
  }

  cerrarModalLiberar() {
    this.toggleModalLiberar.set(false);
    this.limpiarInformacionAdicional();
    this.consultarLista();
  }

  cerrarModalAdicionar() {
    this.toggleModalAdicionarVisita.set(false);
    this.limpiarInformacionAdicional();
    this.consultarLista();
  }

  cerrarModalAdicionarVisitaTrafico() {
    this.toggleModalAdicionarVisitaTrafico.set(false);
    this.limpiarInformacionAdicional();
    this.consultarLista();
  }

  obtenerColorBarra(
    estado: string,
    entregadas: number,
    totales: number
  ): string {
    // La barra representa el PROGRESO de entrega (no el horario); no pintarla de
    // rojo por 'retrazado' o contradice el % mostrado.
    return entregadas > 0 ? 'bg-green-500' : 'bg-red-500';
  }

  obtenerAnchoProgreso(entregadas: number, totales: number): string {
    if (totales === 0) return '0%';
    return `${Math.min((entregadas / totales) * 100, 100)}%`;
  }

  obtenerPorcentajeVisual(entregadas: number, totales: number): string {
    if (totales === 0) return '0';
    const porcentaje = (entregadas / totales) * 100;
    // Topado a 100: con contadores en deriva podia mostrar "120%" mientras la
    // barra quedaba al 100% -> texto y barra se contradecian.
    return Math.min(Math.round(porcentaje), 100).toString();
  }

  /** Etiqueta legible del estado (el valor interno es 'tiempo'/'retrazado'). */
  etiquetaEstado(estado: string | undefined | null): string {
    if (estado === 'retrazado') return 'Retrasado';
    if (estado === 'tiempo') return 'A tiempo';
    return estado || '';
  }

  openInfoWindow(marker: MapMarker, index: number) {
    this.novedades.set([]);
    this.visitaSeleccionada = this.arrVisitasPorDespacho[index];
    this._consultarNovedadesPorId(this.visitaSeleccionada.id);
    this.infoWindow.open(marker);
  }

  private _consultarNovedadesPorId(id: number) {
    const parametros = {
      visita_id: id.toString(),
      limite: 50,
      desplazar: 0,
      ordenamientos: ['fecha'],
      limite_conteo: 50,
      modelo: 'RutNovedad',
    };
    this.novedadService.lista(parametros).subscribe({
      next: (respuesta) => {
        this.novedades.set(
          respuesta.results.map((novedad) => novedad.novedad_tipo__nombre)
        );
      },
      error: (error) => {
        console.error('Error al cargar visitas:', error);
      },
    });
  }

  openInfoWindowUbicacion(marker: MapMarker, index: number) {
    this.despachoSeleccionado = this.arrDespachos[index];
    this.infoWindow.open(marker);
  }

  getMarkerIcon(visita: any): google.maps.Icon {
    let url = 'assets/images/marker-azul.svg';
    if (visita?.estado_novedad) {
      url = 'assets/images/marker-naranja.svg';
    } else if (visita?.estado_entregado) {
      url = 'assets/images/marker-verde.svg';
    }
    return {
      url,
      scaledSize: new google.maps.Size(28, 40),
      anchor: new google.maps.Point(14, 40),
      labelOrigin: new google.maps.Point(14, 15),
    };
  }

  mostrarMapa(arrRegistros: (Visita | Despacho)[], calcular_ruta: boolean, index_personalizado: boolean) {
    this.customMarkers = [];
    this.marcarPosicionesVisitasOrdenadas = [DEFAULT_MAP_CENTER];

    arrRegistros.forEach((registro, index) => {
      if (registro.latitud && registro.longitud) {
        const position = { lat: Number(registro.latitud), lng: Number(registro.longitud) };
        const label = index_personalizado
          ? (registro as Despacho).vehiculo__placa
          : (index + 1).toString();

        this.marcarPosicionesVisitasOrdenadas.push(position);
        this.addMarker(position, label, registro);
      }
    });

    this.mostrarMapaFlag = true;
    this.changeDetectorRef.detectChanges();
  }

  calcularRutaUbicaciones() {
    this.directionsResultsUbicacionesArray = [];
    this.lineasConectoras = [];

    const puntos = [...this.marcarPosicionesUbicacionesOrdenadas].reverse();
    this.ubicacionPolylinePath = puntos;
    this.customUbicacionMarkers = [];

    if (puntos.length === 0) return;

    const intervalo = Math.max(1, Math.floor(puntos.length / 10));

    puntos.forEach((pos, index) => {
      const esInicio = index === 0;
      const esFin = index === puntos.length - 1;
      const esIntervalo = index % intervalo === 0;

      if (esInicio || esFin || esIntervalo) {
        this.customUbicacionMarkers.push({
          position: pos,
          label: (index + 1).toString(),
          icon: esInicio
            ? { url: 'assets/images/marker-verde.svg', scaledSize: new google.maps.Size(28, 40), anchor: new google.maps.Point(14, 40), labelOrigin: new google.maps.Point(14, 15) }
            : esFin
            ? { url: 'assets/images/marker-rojo.svg', scaledSize: new google.maps.Size(28, 40), anchor: new google.maps.Point(14, 40), labelOrigin: new google.maps.Point(14, 15) }
            : { url: 'assets/images/marker-azul.svg', scaledSize: new google.maps.Size(22, 32), anchor: new google.maps.Point(11, 32), labelOrigin: new google.maps.Point(11, 12) },
        });
      }
    });

    const bounds = new google.maps.LatLngBounds();
    puntos.forEach((p) => bounds.extend(p));
    this.map.fitBounds(bounds);

    this.changeDetectorRef.detectChanges();
  }

  addMarker(
    position: google.maps.LatLngLiteral,
    label: string,
    registroData: Visita | Despacho
  ) {
    this.customMarkers.push({
      position,
      label: {
        text: label,
        color: 'white',
        fontWeight: 'bold',
        fontSize: '14px',
      },
      title: `Marker ${label}`,
      infoContent: {
        titulo: `Visita #${label}`,
        datosVisita: registroData,
      },
    });
  }

  onModalOpened() {
    setTimeout(() => {
      if (this.map) {
        google.maps.event.trigger(this.map, 'resize');
        this.map.setCenter(this.center);
      }
    }, 300);
  }

  onMapReady(map: google.maps.Map) {
    this.map = map;
  }

  obtenerUbicaciones(despacho_id: number) {
    if (this.arrUbicaciones.length > 0) return;

    this.consultarUbicacion(despacho_id).subscribe((respuesta) => {
      this.arrUbicaciones = respuesta.results;
      this.marcarPosicionesUbicacionesOrdenadas = [
        ...this.arrUbicaciones.map((ubicacion) => ({
          lat: Number(ubicacion.latitud),
          lng: Number(ubicacion.longitud),
        })),
      ];

      if (this.mostrarUbicaciones) {
        this.calcularRutaUbicaciones();
      }
      this.changeDetectorRef.detectChanges();
    });
  }

  toggleUbicaciones(despacho_id: number) {
    this.mostrarUbicaciones = !this.mostrarUbicaciones;

    if (this.mostrarUbicaciones) {
      this.obtenerUbicaciones(despacho_id);
    } else {
      this.directionsResultsUbicaciones = null;
      this.arrUbicaciones = [];
      this.marcarPosicionesUbicacionesOrdenadas = [];
      this.customUbicacionMarkers = [];
      this.ubicacionPolylinePath = [];
      this.mostrarUbicaciones = false;
      this.changeDetectorRef.detectChanges();
    }
  }

  confirmarAnularDespacho(despacho: any) {
    const tieneConductor = !!despacho?.conductor_id;
    const nombre = despacho?.conductor_nombre
      ? ` (${despacho.conductor_nombre})`
      : '';
    this.alerta
      .confirmar({
        titulo: '¿Estás seguro?',
        texto: tieneConductor
          ? `Esta orden tiene un conductor asignado${nombre}. Podría tener novedades o entregas sin sincronizar; anularla puede perderlas. Pedile que suelte o finalice la orden, o quitale la asignación primero.`
          : 'Esta operación no se puede revertir',
        textoBotonCofirmacion: 'Si, anular',
      })
      .then((respuesta) => {
        if (respuesta.isConfirmed) {
          this.anular(despacho.id);
        }
      });
  }

  anular(id: number) {
    this._despachoApiService
      .anular(id)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (respuesta) => {
          this.alerta.mensajaExitoso(respuesta.mensaje);
          this.consultarLista();
          this.limpiarInformacionAdicional();
        },
      });
  }

  abrirModalEditarDespacho(id: number) {
    this.despachoSeleccionado = this.arrDespachos[id];
    this.toggleModal.set(true);
    this.changeDetectorRef.detectChanges();
  }

  actualizarDespacho(despacho: DespachoDetalle) {
    this._despachoApiService
      .actualizar(this.despachoSeleccionado.id, despacho)
      .subscribe((respuesta) => {
        this.alerta.mensajaExitoso(
          'Se ha actualizado el despacho exitosamente.'
        );
        this.dismissModal('#editar-despacho');
        this.consultarLista();
      });
  }

  dismissModal(selector: string) {
    const modalEl: HTMLElement = document.querySelector(selector);
    const modal = KTModal.getInstance(modalEl);

    modal.toggle();
  }


  closeModal(id: string) {
    this._modalService.close(id);
  }

  openModal(id: string) {
    this._modalService.open(id);
  }

  getModalInstaceState(id: string): Observable<boolean> {
    return this._modalService.isOpen$(id);
  }

  abrirModalTrasbordar(id: number) {
    this.despachoIdActual = id;
    this.toggleModalTrasbordarTrafico.set(true);
  }

  cerrarModalTrasbordar(selector: string) {
    this.toggleModalTrasbordarTrafico.set(false);
    this.dismissModal(selector);
    this.consultarLista();
  }

  onPageChange(page: number): void {
    this.currentPage.set(page);
    this._cargarDespachos({ page }, false);
  }

  /** Objeto vacío limpia todos los filtros; siempre resetea a página 1. */
  filterChange(filters: Record<string, any>): void {
    this.currentPage.set(1);
    const { ordering, page, ..._ } = this.arrFiltros;
    this.arrFiltros = { page: 1, ...(ordering ? { ordering } : {}), ...filters };
    this._cargarDespachos({}, false);
  }

  limpiarFiltros(): void {
    this.currentPage.set(1);
    this.arrFiltros = { page: 1 };
    this.columnaOrdenada.set('id');
    this.direccionOrden.set('asc');
    this._cargarDespachos({}, false);
  }

  toggleOrdenamiento(campo: string): void {
    if (this.columnaOrdenada() === campo) {
      const actual = this.direccionOrden();
      if (actual === 'desc') {
        this.direccionOrden.set('asc');
        this._cargarDespachos({ ordering: campo }, false);
      } else if (actual === 'asc') {
        this.columnaOrdenada.set(null);
        this.direccionOrden.set(null);
        const { ordering, ...filtrosSinOrden } = this.arrFiltros;
        this.arrFiltros = filtrosSinOrden;
        this._cargarDespachos({}, false);
      } else {
        this.direccionOrden.set('desc');
        this._cargarDespachos({ ordering: `-${campo}` }, false);
      }
    } else {
      this.columnaOrdenada.set(campo);
      this.direccionOrden.set('desc');
      this._cargarDespachos({ ordering: `-${campo}` }, false);
    }
  }
}
