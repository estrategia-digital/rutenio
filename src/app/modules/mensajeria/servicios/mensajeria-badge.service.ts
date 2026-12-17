import { inject, Injectable } from '@angular/core';
import {
  BehaviorSubject,
  catchError,
  filter,
  interval,
  merge,
  of,
  startWith,
  Subject,
  switchMap,
} from 'rxjs';
import { MensajeriaApiService } from './mensajeria-api.service';

@Injectable({ providedIn: 'root' })
export class MensajeriaBadgeService {
  private _api = inject(MensajeriaApiService);

  private _noLeidas$ = new BehaviorSubject<number>(0);
  readonly noLeidas$ = this._noLeidas$.asObservable();

  private _refrescar$ = new Subject<void>();
  private _iniciado = false;
  private _ultimo = 0;
  private _primera = true;
  private _audioCtx?: AudioContext;

  private readonly POLLING_MS = 20000;

  iniciar(): void {
    if (this._iniciado) return;
    this._iniciado = true;

    this._pedirPermisoNotificacion();
    document.addEventListener('click', () => this._desbloquearAudio(), { once: true });

    merge(interval(this.POLLING_MS).pipe(startWith(0)), this._refrescar$)
      .pipe(
        filter(() => !document.hidden),
        switchMap(() => this._api.resumen().pipe(catchError(() => of(null)))),
      )
      .subscribe((resumen) => {
        if (!resumen) return;
        this._aplicar(resumen.no_leidas);
      });
  }

  refrescar(): void {
    this._refrescar$.next();
  }

  private _aplicar(n: number): void {
    const subio = n > this._ultimo;
    this._ultimo = n;
    this._noLeidas$.next(n);
    this._titulo(n);
    if (subio && !this._primera) {
      this._beep();
      this._notificar(n);
    }
    this._primera = false;
  }

  private _titulo(n: number): void {
    const limpio = document.title.replace(/^\(\d+\)\s*/, '');
    document.title = n > 0 ? `(${n}) ${limpio}` : limpio;
  }

  private _desbloquearAudio(): void {
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this._audioCtx = this._audioCtx || new Ctx();
      if (this._audioCtx.state === 'suspended') this._audioCtx.resume();
    } catch {
      this._audioCtx = undefined;
    }
  }

  private _beep(): void {
    try {
      const ctx = this._audioCtx;
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 880;
      gain.gain.value = 0.05;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.3);
      osc.stop(ctx.currentTime + 0.3);
    } catch {
      // sin audio disponible
    }
  }

  private _pedirPermisoNotificacion(): void {
    try {
      if ('Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission();
      }
    } catch {
      // navegador sin soporte
    }
  }

  private _notificar(n: number): void {
    try {
      if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
        new Notification('Mensajería Ruteo', {
          body: `Tenés ${n} conversación${n === 1 ? '' : 'es'} sin leer`,
        });
      }
    } catch {
      // navegador sin soporte
    }
  }
}
