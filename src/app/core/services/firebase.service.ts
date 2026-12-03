import { isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { FirebaseApp, FirebaseOptions, getApps, initializeApp } from 'firebase/app';
import { Firestore, getFirestore } from 'firebase/firestore';
import { environment } from '../../../environments/environment';

@Injectable({
  providedIn: 'root',
})
export class FirebaseService {
  private platformId = inject(PLATFORM_ID);

  private _app: FirebaseApp | null = null;
  private _db: Firestore | null = null;
  private initPromise: Promise<void> | null = null;

  get app(): FirebaseApp {
    if (!this._app) {
      this.initializeWithConfig(environment.firebase);
    }
    return this._app!;
  }

  get db(): Firestore {
    if (!this._db) {
      this.initializeWithConfig(environment.firebase);
    }
    return this._db!;
  }

  init(): Promise<void> {
    if (this._app) return Promise.resolve();
    if (this.initPromise) return this.initPromise;

    this.initPromise = this.resolveAndInitialize();
    return this.initPromise;
  }

  private async resolveAndInitialize(): Promise<void> {
    const config = await this.loadConfig();
    this.initializeWithConfig(config);
  }

  private async loadConfig(): Promise<FirebaseOptions> {
    const hasExplicitConfig =
      Boolean(environment.firebase?.apiKey) && environment.firebase.apiKey !== 'test';

    // Em dev (ou se houver config explícita no build), evita chamada HTTP extra.
    // Em produção no Firebase Hosting, busca a config pública em runtime sem versionar chaves no Git.
    if (!isPlatformBrowser(this.platformId) || hasExplicitConfig) {
      return environment.firebase;
    }

    try {
      const response = await fetch('/__/firebase/init.json');
      if (response.ok) {
        return (await response.json()) as FirebaseOptions;
      }
    } catch {
      // Fallback abaixo caso não esteja rodando atrás do Firebase Hosting
    }

    return environment.firebase;
  }

  private initializeWithConfig(config: FirebaseOptions): void {
    if (this._app) return;
    // Evita reinicializar o app caso o serviço seja instanciado em ambientes de teste ou HMR
    this._app = getApps().length ? getApps()[0] : initializeApp(config);
    this._db = getFirestore(this._app);
  }
}
