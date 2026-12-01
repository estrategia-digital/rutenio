import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { HttpService } from '../../../common/services/http.service';
import { SatrackUbicacionRespuesta } from '../interfaces/satrack.interface';

@Injectable({ providedIn: 'root' })
export class SatrackApiService {
  private _http = inject(HttpService);

  obtenerUbicacion(): Observable<SatrackUbicacionRespuesta> {
    return this._http.getDetalle<SatrackUbicacionRespuesta>('ruteo/satrack/ubicacion/');
  }
}
