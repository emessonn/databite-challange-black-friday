import { Injectable, inject } from '@angular/core';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { FunnelEventPayload, FunnelEventType } from '../models/campaign.models';
import { FirebaseService } from './firebase.service';

const SESSION_KEY = 'db_bf_sid';
const SENT_EVENTS_KEY = 'db_bf_sent_events';

// Eventos de topo de funil e cliques repetíveis só podem gravar uma vez por sessão
// para não estourar a cota gratuita do plano do firebase quando o usuário da reload na pagina ou clica várias vezes
const ONCE_PER_SESSION = new Set<FunnelEventType>([
  'page_view',
  'cta_hero_click',
  'queue_resumed',
  'cta_register_restaurant_click',
]);

@Injectable({
  providedIn: 'root',
})
export class AnalyticsService {
  private firebase = inject(FirebaseService);
  private sessionId = this.loadSessionId();
  private sentEvents = this.loadSentEvents();

  trackEvent(event: FunnelEventType, leadId: string | null = null): void {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    if (ONCE_PER_SESSION.has(event) && this.sentEvents.has(event)) {
      return;
    }

    if (ONCE_PER_SESSION.has(event)) {
      this.markEventAsSent(event);
    }

    const device: 'mobile' | 'desktop' =
      typeof window !== 'undefined' && window.innerWidth < 768 ? 'mobile' : 'desktop';

    const data: FunnelEventPayload = {
      sessionId: this.sessionId,
      leadId,
      event,
      device,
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

      const id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

      sessionStorage.setItem(SESSION_KEY, id);
      return id;
    } catch {
      return `sid-${Date.now()}`;
    }
  }

  private loadSentEvents(): Set<FunnelEventType> {
    try {
      const raw = sessionStorage.getItem(SENT_EVENTS_KEY);
      return raw ? new Set(JSON.parse(raw) as FunnelEventType[]) : new Set();
    } catch {
      return new Set();
    }
  }

  private markEventAsSent(event: FunnelEventType): void {
    this.sentEvents.add(event);
    try {
      sessionStorage.setItem(SENT_EVENTS_KEY, JSON.stringify([...this.sentEvents]));
    } catch (err) {
      console.error('erro ao salvar dados de eventos no session storage', err);
    }
  }
}
