import {
  AfterViewChecked,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  inject,
  OnInit,
  ViewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule, DatePipe } from '@angular/common';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { debounceTime, filter, interval, merge, startWith, Subject, switchMap, takeUntil } from 'rxjs';
import { MensajeriaApiService } from '../../servicios/mensajeria-api.service';
import { Conversacion, PedidoConversacion } from '../../interfaces/conversacion.interface';
import { Mensaje } from '../../interfaces/mensaje.interface';
import { AlertaService } from '../../../../common/services/alerta.service';
import { MensajeriaBadgeService } from '../../servicios/mensajeria-badge.service';
import { NuevaConversacionModalComponent } from '../nueva-conversacion-modal/nueva-conversacion-modal.component';
import { EnviarPlantillaModalComponent } from '../enviar-plantilla-modal/enviar-plantilla-modal.component';

type VistaInbox = 'pendiente' | 'respondieron' | 'apoyo' | 'todas' | 'cerradas';

@Component({
  selector: 'app-mensajeria-inbox',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, DatePipe, NuevaConversacionModalComponent, EnviarPlantillaModalComponent],
  templateUrl: './inbox.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class InboxComponent implements OnInit, AfterViewChecked {
  private _api = inject(MensajeriaApiService);
  private _alerta = inject(AlertaService);
  private _cdr = inject(ChangeDetectorRef);
  private _destroyRef = inject(DestroyRef);
  private _badge = inject(MensajeriaBadgeService);

  private _detenerMensajes$ = new Subject<void>();
  private _scrollPendiente = false;
  private _ultimoLenMensajes = 0;
  private _ultimaConversacionId: number | null = null;

  @ViewChild('mensajesContenedor') mensajesContenedor?: ElementRef<HTMLDivElement>;
  @ViewChild('campoTexto') campoTexto?: ElementRef<HTMLInputElement>;

  readonly respuestasRapidas: { label: string; texto: string }[] = [
    { label: '👋 Saludo', texto: '¡Hola! 😊 ¿En qué te puedo ayudar?' },
    { label: '🚚 En camino', texto: 'Tu pedido va en camino, pronto llega a tu dirección. ¡Gracias por tu paciencia! 🙏' },
    { label: '📍 Confirmar dirección', texto: '¿Me confirmás la dirección de entrega, por favor?' },
    { label: '🔎 Verificando', texto: 'Dame un momento, verifico y te cuento enseguida. 🙏' },
    { label: '🙌 Gracias', texto: '¡Gracias a vos! Que tengas un buen día. 🙌' },
    { label: '🙏 Disculpa', texto: 'Lamentamos el inconveniente. Ya lo estamos revisando para ayudarte.' },
  ];

  conversaciones: Conversacion[] = [];
  conversacionActiva: Conversacion | null = null;
  pedido: PedidoConversacion | null = null;
  mensajes: Mensaje[] = [];
  cargandoConversaciones = true;
  cargandoMensajes = false;
  enviando = false;
  controlTexto = new FormControl('');
  controlBusqueda = new FormControl('');
  vista: VistaInbox = 'pendiente';
  private _recargar$ = new Subject<void>();
  modalNuevaAbierto = false;
  modalEnviarPlantillaAbierto = false;

  readonly POLLING_MS = 5000;
  pestanaVisible = !document.hidden;

  private readonly _coloresAvatar = [
    { bg: 'bg-green-100', text: 'text-green-700', ring: 'ring-green-200' },
    { bg: 'bg-blue-100', text: 'text-blue-700', ring: 'ring-blue-200' },
    { bg: 'bg-yellow-100', text: 'text-yellow-700', ring: 'ring-yellow-200' },
    { bg: 'bg-red-100', text: 'text-red-700', ring: 'ring-red-200' },
    { bg: 'bg-gray-200', text: 'text-gray-700', ring: 'ring-gray-300' },
  ];

  ngOnInit(): void {
    merge(
      interval(this.POLLING_MS).pipe(startWith(0)),
      this._recargar$,
    ).pipe(
      // Pausar polling cuando la pestana esta oculta (ahorro de bateria/red).
      filter(() => this.pestanaVisible),
      switchMap(() => this._api.listarConversaciones(this._paramsLista())),
      takeUntilDestroyed(this._destroyRef),
    ).subscribe({
      next: (resp) => {
        this.conversaciones = resp.results;
        this.cargandoConversaciones = false;
        if (this.conversacionActiva) {
          const actualizada = resp.results.find(c => c.id === this.conversacionActiva!.id);
          if (actualizada) this.conversacionActiva = actualizada;
        }
        this._cdr.detectChanges();
      },
      error: () => {
        this.cargandoConversaciones = false;
        this._cdr.detectChanges();
      },
    });

    this.controlBusqueda.valueChanges.pipe(
      debounceTime(300),
      takeUntilDestroyed(this._destroyRef),
    ).subscribe(() => {
      this.cargandoConversaciones = true;
      this._recargar$.next();
      this._cdr.detectChanges();
    });
  }

  private _paramsLista(): Record<string, string> {
    const params: Record<string, string> = {};
    switch (this.vista) {
      case 'pendiente':
        params['estado'] = 'abierta';
        params['pendiente_respuesta'] = 'true';
        params['ordering'] = 'ultimo_mensaje_fecha';
        break;
      case 'respondieron':
        params['estado'] = 'abierta';
        params['respondida'] = 'true';
        break;
      case 'apoyo':
        params['estado'] = 'abierta';
        params['requiere_apoyo'] = 'true';
        break;
      case 'todas':
        params['estado'] = 'abierta';
        break;
      case 'cerradas':
        params['estado'] = 'cerrada';
        break;
    }
    const busqueda = (this.controlBusqueda.value || '').trim();
    if (busqueda) params['search'] = busqueda;
    return params;
  }

  cambiarVista(vista: VistaInbox): void {
    if (this.vista === vista) return;
    this.vista = vista;
    this.cargandoConversaciones = true;
    this._recargar$.next();
    this._cdr.detectChanges();
  }

  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    this.pestanaVisible = !document.hidden;
  }

  ngAfterViewChecked(): void {
    if (this._scrollPendiente && this.mensajesContenedor) {
      const el = this.mensajesContenedor.nativeElement;
      el.scrollTop = el.scrollHeight;
      this._scrollPendiente = false;
    }
  }

  get conversacionesFiltradas(): Conversacion[] {
    return this.conversaciones;
  }

  get requiereApoyoCount(): number {
    return this.conversaciones.filter(c => c.requiere_apoyo).length;
  }

  get vistaLabel(): string {
    const n = this.conversaciones.length;
    const plural = n === 1 ? '' : 's';
    switch (this.vista) {
      case 'pendiente': return n === 1 ? 'pendiente' : 'pendientes';
      case 'respondieron': return n === 1 ? 'respondió' : 'respondieron';
      case 'apoyo': return `requiere${plural} apoyo`;
      case 'cerradas': return `cerrada${plural}`;
      default: return `abierta${plural}`;
    }
  }

  /** El asesor marca la conversación como atendida: apaga "requiere apoyo". */
  resolverApoyo(): void {
    const conv = this.conversacionActiva;
    if (!conv || !conv.requiere_apoyo) return;
    this._api.resolverApoyo(conv.id).subscribe((c) => {
      this.conversacionActiva = c;
      const i = this.conversaciones.findIndex(x => x.id === c.id);
      if (i >= 0) this.conversaciones[i] = c;
      this._cdr.detectChanges();
    });
  }

  seleccionar(conv: Conversacion): void {
    this.conversacionActiva = conv;
    this.pedido = null;
    this.mensajes = [];
    this._ultimoLenMensajes = 0;
    this._ultimaConversacionId = conv.id;
    this._scrollPendiente = true;
    this._detenerMensajes$.next();
    this._iniciarPollingMensajes(conv.id);
    this._cargarPedido(conv.id);
    if (conv.no_leidos > 0) {
      this._api.marcarLeido(conv.id).subscribe(() => {
        conv.no_leidos = 0;
        this._badge.refrescar();
        this._cdr.detectChanges();
      });
    }
  }

  private _cargarPedido(conversacionId: number): void {
    this._api.obtenerPedido(conversacionId).subscribe({
      next: (resp) => {
        if (this.conversacionActiva?.id === conversacionId) {
          this.pedido = resp.pedido;
          this._cdr.detectChanges();
        }
      },
      error: () => undefined,
    });
  }

  estadoPedidoTexto(estado: PedidoConversacion['estado']): string {
    const mapa: Record<PedidoConversacion['estado'], string> = {
      pendiente: 'Pendiente',
      en_ruta: 'En ruta',
      entregado: 'Entregado',
      novedad: 'Con novedad',
    };
    return mapa[estado] || estado;
  }

  estadoPedidoClase(estado: PedidoConversacion['estado']): string {
    const mapa: Record<PedidoConversacion['estado'], string> = {
      pendiente: 'text-gray-600',
      en_ruta: 'text-blue-700',
      entregado: 'text-green-700',
      novedad: 'text-amber-700',
    };
    return mapa[estado] || 'text-gray-600';
  }

  estadoPedidoPunto(estado: PedidoConversacion['estado']): string {
    const mapa: Record<PedidoConversacion['estado'], string> = {
      pendiente: 'bg-gray-400',
      en_ruta: 'bg-blue-500',
      entregado: 'bg-green-500',
      novedad: 'bg-amber-500',
    };
    return mapa[estado] || 'bg-gray-400';
  }

  volverALista(): void {
    this.conversacionActiva = null;
    this.pedido = null;
    this._detenerMensajes$.next();
    this._cdr.detectChanges();
  }

  private _iniciarPollingMensajes(conversacionId: number): void {
    this.cargandoMensajes = true;
    interval(this.POLLING_MS).pipe(
      startWith(0),
      filter(() => this.pestanaVisible),
      switchMap(() => this._api.listarMensajes(conversacionId)),
      takeUntil(this._detenerMensajes$),
      takeUntilDestroyed(this._destroyRef),
    ).subscribe({
      next: (mensajes) => {
        const crecio = mensajes.length > this._ultimoLenMensajes;
        this.mensajes = mensajes;
        this._ultimoLenMensajes = mensajes.length;
        this.cargandoMensajes = false;
        if (crecio) this._scrollPendiente = true;
        this._cdr.detectChanges();
      },
      error: () => {
        this.cargandoMensajes = false;
        this._cdr.detectChanges();
      },
    });
  }

  usarRespuestaRapida(texto: string): void {
    this.controlTexto.setValue(texto);
    this._cdr.detectChanges();
    setTimeout(() => this.campoTexto?.nativeElement.focus(), 0);
  }

  enviar(): void {
    const texto = (this.controlTexto.value || '').trim();
    if (!texto || !this.conversacionActiva || this.enviando) return;
    if (this.ventana24hVencida) {
      this._alerta.mensajeError(
        'Ventana de 24h vencida',
        'WhatsApp solo permite plantillas pre-aprobadas. Espera a que el cliente escriba.',
      );
      return;
    }

    this.enviando = true;
    this._api.enviarMensaje(this.conversacionActiva.id, { tipo: 'texto', contenido: texto })
      .subscribe({
        next: (resp) => {
          this.enviando = false;
          if (resp.ok) {
            this.controlTexto.reset('');
            this._scrollPendiente = true;
          } else {
            this._alerta.mensajeError('No se envió', resp.mensaje || 'Error desconocido');
          }
          this._cdr.detectChanges();
        },
        error: (err) => {
          this.enviando = false;
          // Caso especial: ventana 24h vencida (codigo backend).
          if (err?.error?.codigo === 'ventana_24h_vencida') {
            this._alerta.mensajeError(
              'Ventana de 24h vencida',
              err.error.detail || 'Solo se permiten plantillas fuera de la ventana de 24h.',
            );
          } else {
            this._alerta.mensajeError(
              'Error al enviar',
              err?.error?.detail || err?.error?.mensaje || err?.message || 'Error desconocido',
            );
          }
          this._cdr.detectChanges();
        },
      });
  }

  /** Devuelve true si la ventana de 24h con el cliente esta vencida (basado en fecha_ventana_24h). */
  get ventana24hVencida(): boolean {
    const fecha = this.conversacionActiva?.fecha_ventana_24h;
    if (!fecha) return true;
    const ms24h = 24 * 60 * 60 * 1000;
    return Date.now() - new Date(fecha).getTime() > ms24h;
  }

  get horasDesdeUltimoMensajeCliente(): number | null {
    const fecha = this.conversacionActiva?.fecha_ventana_24h;
    if (!fecha) return null;
    return Math.round((Date.now() - new Date(fecha).getTime()) / 3600000);
  }

  cerrar(): void {
    if (!this.conversacionActiva) return;
    this._api.cerrarConversacion(this.conversacionActiva.id).subscribe((c) => {
      this.conversacionActiva = c;
      this._cdr.detectChanges();
    });
  }

  reabrir(): void {
    if (!this.conversacionActiva) return;
    this._api.reabrirConversacion(this.conversacionActiva.id).subscribe((c) => {
      this.conversacionActiva = c;
      this._cdr.detectChanges();
    });
  }

  trackById(_: number, item: { id: number }): number {
    return item.id;
  }

  abrirNueva(): void {
    this.modalNuevaAbierto = true;
  }

  cerrarModalNueva(): void {
    this.modalNuevaAbierto = false;
  }

  abrirEnvioPlantilla(): void {
    if (!this.conversacionActiva) return;
    this.modalEnviarPlantillaAbierto = true;
  }

  cerrarEnvioPlantilla(): void {
    this.modalEnviarPlantillaAbierto = false;
  }

  get destinatarioLabel(): string | null {
    const c = this.conversacionActiva;
    if (!c) return null;
    return c.cliente_nombre?.trim() || c.cliente_telefono;
  }

  onPlantillaEnviada(_resp: { mensaje_id?: number; whatsapp_message_id?: string }): void {
    // Refresca los mensajes en la próxima vuelta para que el operador vea el envío
    // sin esperar el polling de 5s.
    if (!this.conversacionActiva) return;
    const idActual = this.conversacionActiva.id;
    setTimeout(() => {
      this._api.listarMensajes(idActual).subscribe((mensajes) => {
        if (this.conversacionActiva?.id === idActual) {
          this.mensajes = mensajes;
          this._ultimoLenMensajes = mensajes.length;
          this._scrollPendiente = true;
          this._cdr.detectChanges();
        }
      });
    }, 300);
  }

  onConversacionCreada(conversacionId: number): void {
    this.modalNuevaAbierto = false;
    this._api.listarConversaciones({ estado: 'abierta' }).subscribe({
      next: (resp) => {
        this.conversaciones = resp.results;
        const conv = resp.results.find((c) => c.id === conversacionId);
        if (conv) {
          this.seleccionar(conv);
        } else {
          this._api.obtenerConversacion(conversacionId).subscribe((c) => {
            this.conversaciones = [c, ...this.conversaciones];
            this.seleccionar(c);
            this._cdr.detectChanges();
          });
        }
        this._cdr.detectChanges();
      },
    });
  }

  // ---- Helpers de presentación ----

  iniciales(conv: Conversacion): string {
    const nombre = (conv.cliente_nombre || '').trim();
    if (nombre) {
      const partes = nombre.split(/\s+/).filter(Boolean);
      if (partes.length >= 2) return (partes[0][0] + partes[1][0]).toUpperCase();
      return partes[0].substring(0, 2).toUpperCase();
    }
    const digs = conv.cliente_telefono.replace(/\D/g, '');
    return digs.slice(-2);
  }

  colorAvatar(telefono: string): { bg: string; text: string; ring: string } {
    let hash = 0;
    for (let i = 0; i < telefono.length; i++) hash = (hash * 31 + telefono.charCodeAt(i)) >>> 0;
    return this._coloresAvatar[hash % this._coloresAvatar.length];
  }

  etiquetaFecha(fecha: string | null): string {
    if (!fecha) return '';
    const f = new Date(fecha);
    const hoy = new Date();
    const ayer = new Date();
    ayer.setDate(hoy.getDate() - 1);
    const sameDay = (a: Date, b: Date) =>
      a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
    if (sameDay(f, hoy)) return 'Hoy';
    if (sameDay(f, ayer)) return 'Ayer';
    const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    return `${f.getDate()} ${meses[f.getMonth()]}`;
  }

  get vistaEsPendiente(): boolean {
    return this.vista === 'pendiente';
  }

  esperaTexto(conv: Conversacion): string {
    const fecha = conv.ultimo_mensaje_fecha;
    if (!fecha) return '';
    const min = Math.floor((Date.now() - new Date(fecha).getTime()) / 60000);
    if (min < 1) return 'ahora';
    if (min < 60) return `${min} min`;
    const horas = Math.floor(min / 60);
    if (horas < 24) return `${horas} h`;
    const dias = Math.floor(horas / 24);
    return `${dias} d`;
  }

  esperaClase(conv: Conversacion): string {
    const fecha = conv.ultimo_mensaje_fecha;
    if (!fecha) return 'bg-gray-100 text-gray-600';
    const min = Math.floor((Date.now() - new Date(fecha).getTime()) / 60000);
    if (min >= 120) return 'bg-red-100 text-red-700';
    if (min >= 30) return 'bg-amber-100 text-amber-700';
    return 'bg-green-100 text-green-700';
  }

  mostrarSeparadorFecha(indice: number): boolean {
    if (indice === 0) return true;
    const actual = this.mensajes[indice]?.fecha;
    const previo = this.mensajes[indice - 1]?.fecha;
    if (!actual || !previo) return false;
    const a = new Date(actual);
    const b = new Date(previo);
    return a.toDateString() !== b.toDateString();
  }

}
