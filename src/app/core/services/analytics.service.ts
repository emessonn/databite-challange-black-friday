import { Injectable, inject } from '@angular/core';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { FunnelEventPayload, FunnelEventType } from '../models/campaign.models';
import { FirebaseService } from './firebase.service';

const SESSION_KEY = 'db_bf_sid';

@Injectable({
  providedIn: 'root',
})
export class AnalyticsService {
  private firebase = inject(FirebaseService);
  private sessionId = this.loadSessionId();

  // Grava apenas passos do funil para não estourar o max de escritas do plano free do firebase.
  // Se der erro ou estiver sem conexao, falha de forma que não trava a tela do usuário.
  trackEvent(event: FunnelEventType, leadId: string | null = null): void {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    const data: FunnelEventPayload = {
      sessionId: this.sessionId,
      leadId,
      event,
      device: window.innerWidth < 768 ? 'mobile' : 'desktop',
      timestamp: serverTimestamp(),
    };

    addDoc(collection(this.firebase.db, 'funnel_events'), data).catch((err) => {
      console.log('erro telemetria', err);
    });
  }

  private loadSessionId(): string {
    try {
      const saved = sessionStorage.getItem(SESSION_KEY);
      if (saved) return saved;

      const id = crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

      sessionStorage.setItem(SESSION_KEY, id);
      return id;
    } catch {
      return `sid-${Date.now()}`;
    }
  }
}
