import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { Timestamp, doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  CampaignStep,
  LeadData,
  LeadFormPayload,
  LocalQueueState,
  RestoredNotice,
} from '../models/campaign.models';
import { buildCouponCode } from '../utils/coupon.util';
import { cleanPhone } from '../utils/phone.util';
import { AnalyticsService } from './analytics.service';
import { FirebaseService } from './firebase.service';

const STORAGE_KEY = 'databite_bf_queue';
const TWO_MINUTES_MS = 120_000;

@Injectable({
  providedIn: 'root',
})
export class LeadService {
  private firebase = inject(FirebaseService);
  private analytics = inject(AnalyticsService);
  private destroyRef = inject(DestroyRef);

  private state = signal<LocalQueueState | null>(null);
  private timeLeftMs = signal(0);
  private loading = signal(false);
  private error = signal<string | null>(null);
  private notice = signal<RestoredNotice>(null);
  private offline = signal(typeof navigator !== 'undefined' ? !navigator.onLine : false);

  readonly queueState = this.state.asReadonly();
  readonly isLoading = this.loading.asReadonly();
  readonly errorMessage = this.error.asReadonly();
  readonly restoredNotice = this.notice.asReadonly();
  readonly isOffline = this.offline.asReadonly();

  readonly currentStep = computed<CampaignStep>(() => {
    if (!this.state()) return 'form';
    return this.timeLeftMs() > 0 ? 'queue' : 'coupon';
  });

  readonly remainingSeconds = computed(() => Math.max(0, Math.ceil(this.timeLeftMs() / 1000)));

  readonly progressPercent = computed(() => {
    const done = TWO_MINUTES_MS - this.timeLeftMs();
    return Math.min(100, Math.max(0, Math.round((done / TWO_MINUTES_MS) * 100)));
  });

  private timerRef: ReturnType<typeof setInterval> | null = null;
  // Trava em memória para evitar dois updateDoc simultâneos no mesmo tick
  private isSyncingRedeem = false;

  constructor() {
    this.restoreFromStorage();
    this.setupListeners();

    this.destroyRef.onDestroy(() => this.clearTimer());
  }

  async submitLead(form: LeadFormPayload): Promise<void> {
    const phoneId = cleanPhone(form.whatsapp);
    this.error.set(null);
    this.notice.set(null);

    if (this.offline()) {
      this.error.set('Sem conexão com a internet. Verifique sua rede e tente novamente.');
      return;
    }

    this.loading.set(true);
    const docRef = doc(this.firebase.db, 'leads', phoneId);

    try {
      // Usa o tel sanitizado como ID do documento para checar duplicidade com 1 leitura
      const snap = await getDoc(docRef);

      if (snap.exists()) {
        this.handleExistingLead(phoneId, snap.data() as LeadData);
        return;
      }

      const queueEndsAt = Date.now() + TWO_MINUTES_MS;
      const couponCode = buildCouponCode(phoneId);

      const newLead: LeadData = {
        name: form.name.trim(),
        phone: phoneId,
        restaurantName: form.restaurantName.trim(),
        currentSystem: form.currentSystem,
        couponCode,
        queueEndsAt,
        createdAt: serverTimestamp(),
        redeemedAt: null,
      };

      await setDoc(docRef, newLead);

      const session: LocalQueueState = {
        phoneId,
        name: newLead.name,
        restaurantName: newLead.restaurantName,
        couponCode,
        queueEndsAt,
        synced: false,
      };

      this.setSession(session);
      this.analytics.trackEvent('form_submit_success', phoneId);
    } catch (err) {
      // Se duas abas enviarem o mesmo numero de WhatsApp no mesmo segundo, o segundo setDoc recebe
      // permission-denied das Rules (!exists). Recuperamos o cadastro em vez de mostrar erro.
      if (this.getErrorCode(err) === 'permission-denied') {
        try {
          const fallbackSnap = await getDoc(docRef);
          if (fallbackSnap.exists()) {
            this.handleExistingLead(phoneId, fallbackSnap.data() as LeadData);
            return;
          }
        } catch {
          console.log('erro ao recuperar cadastro');
        }
      }

      this.error.set('Não foi possível salvar seu cadastro agora. Tente novamente.');
    } finally {
      this.loading.set(false);
    }
  }

  private handleExistingLead(phoneId: string, existing: LeadData): void {
    // Prioriza o createdAt do servidor para calcular o fim da fila ao recuperar em outro dispositivo,
    // evitando distorção se o relógio do celular e do notebook estiverem diferentes
    const serverQueueEndsAt = this.resolveQueueEndsAt(existing);

    const restored: LocalQueueState = {
      phoneId,
      name: existing.name,
      restaurantName: existing.restaurantName,
      couponCode: existing.couponCode,
      queueEndsAt: serverQueueEndsAt,
      synced: Boolean(existing.redeemedAt),
    };

    const alreadyDone = Date.now() >= restored.queueEndsAt;
    this.notice.set(alreadyDone ? 'duplicate_coupon' : 'duplicate_queue');

    this.setSession(restored);
    this.analytics.trackEvent('form_submit_duplicate', phoneId);

    if (alreadyDone && !restored.synced) {
      this.markAsRedeemed(restored);
    }
  }

  private resolveQueueEndsAt(lead: LeadData): number {
    const createdAt = lead.createdAt as Timestamp | undefined;
    if (createdAt && typeof createdAt.toMillis === 'function') {
      return createdAt.toMillis() + TWO_MINUTES_MS;
    }
    return lead.queueEndsAt;
  }

  // Hidrata o estado do localStorage para sobreviver a F5 sem gastar leituras no Firestore
  private restoreFromStorage(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;

      const saved = JSON.parse(raw) as LocalQueueState;
      if (!saved?.phoneId || !saved?.queueEndsAt) return;

      this.setSession(saved, false);

      if (Date.now() < saved.queueEndsAt) {
        this.analytics.trackEvent('queue_resumed', saved.phoneId);
      } else if (!saved.synced) {
        this.markAsRedeemed(saved);
      }
    } catch {
      this.safeRemoveStorage();
    }
  }

  private setSession(session: LocalQueueState, saveLocal = true): void {
    this.state.set(session);
    this.tick();

    if (saveLocal) {
      this.safeSaveStorage(session);
    }

    if (Date.now() < session.queueEndsAt) {
      this.startTimer();
    } else {
      this.clearTimer();
    }
  }

  // O tempo restante é calculado pela diferença contra o horário alvo (Date.now()),
  // e não decrementando um contador, para não atrasar quando a aba fica em segundo plano
  private tick(): void {
    const current = this.state();
    if (!current) {
      this.timeLeftMs.set(0);
      return;
    }

    const remaining = Math.max(0, current.queueEndsAt - Date.now());
    this.timeLeftMs.set(remaining);

    if (remaining === 0) {
      this.clearTimer();
      if (!current.synced) {
        this.markAsRedeemed(current);
      }
    }
  }

  private startTimer(): void {
    if (this.timerRef) return;
    this.timerRef = setInterval(() => this.tick(), 250);
  }

  private clearTimer(): void {
    if (this.timerRef) {
      clearInterval(this.timerRef);
      this.timerRef = null;
    }
  }

  // Marca o cupom como liberado no Firestore uma única vez.
  // Se duas abas zerarem no mesmo instante, a segunda recebe permission-denied (porque redeemedAt
  // já foi preenchido) e apenas sincroniza o estado local sem duplicar evento de analytics.
  private async markAsRedeemed(session: LocalQueueState): Promise<void> {
    if (session.synced || this.offline() || this.isSyncingRedeem) return;

    this.isSyncingRedeem = true;

    try {
      const docRef = doc(this.firebase.db, 'leads', session.phoneId);
      await updateDoc(docRef, { redeemedAt: serverTimestamp() });

      const updated: LocalQueueState = { ...session, synced: true };
      this.state.set(updated);
      this.safeSaveStorage(updated);

      this.analytics.trackEvent('coupon_unlocked', session.phoneId);
    } catch (err) {
      if (this.getErrorCode(err) === 'permission-denied') {
        // Outra aba já sincronizou o redeemedAt no servidor
        const syncedState: LocalQueueState = { ...session, synced: true };
        this.state.set(syncedState);
        this.safeSaveStorage(syncedState);
      }
      // Se for erro de rede, tenta de novo quando o evento 'online' disparar
    } finally {
      this.isSyncingRedeem = false;
    }
  }

  private setupListeners(): void {
    if (typeof window === 'undefined') return;

    const handleStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          this.setSession(JSON.parse(e.newValue), false);
        } catch {
          console.log('payload invalido');
        }
      }
    };

    // Atualiza o cronômetro imediatamente quando o usuário volta para a aba no celular
    const handleVisibility = () => {
      if (!document.hidden) {
        this.tick();
      }
    };

    const handleOnline = () => {
      this.offline.set(false);
      const current = this.state();
      if (current && Date.now() >= current.queueEndsAt && !current.synced) {
        this.markAsRedeemed(current);
      }
    };

    const handleOffline = () => this.offline.set(true);

    window.addEventListener('storage', handleStorage);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    this.destroyRef.onDestroy(() => {
      window.removeEventListener('storage', handleStorage);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    });
  }

  private safeSaveStorage(session: LocalQueueState): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    } catch {
      console.log('modo privado ou bloqueado');
    }
  }

  private safeRemoveStorage(): void {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      console.log('remove item erro');
    }
  }

  private getErrorCode(err: unknown): string | null {
    if (err && typeof err === 'object' && 'code' in err) {
      return String((err as { code: unknown }).code);
    }
    return null;
  }
}
