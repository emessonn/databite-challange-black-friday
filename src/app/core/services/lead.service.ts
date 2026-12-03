import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  CampaignStep,
  LeadData,
  LeadFormPayload,
  LocalQueueState,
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
  private offline = signal(typeof navigator !== 'undefined' ? !navigator.onLine : false);

  readonly queueState = this.state.asReadonly();
  readonly isLoading = this.loading.asReadonly();
  readonly errorMessage = this.error.asReadonly();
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

  constructor() {
    this.restoreFromStorage();
    this.setupListeners();

    this.destroyRef.onDestroy(() => this.clearTimer());
  }

  async submitLead(form: LeadFormPayload): Promise<void> {
    const phoneId = cleanPhone(form.whatsapp);
    this.error.set(null);

    if (this.offline()) {
      this.error.set('Sem conexão com a internet. Verifique sua rede e tente novamente.');
      return;
    }

    this.loading.set(true);

    try {
      // Usa o próprio tel como ID do doc para checar duplicidade com uma unica leitura
      const docRef = doc(this.firebase.db, 'leads', phoneId);
      const snap = await getDoc(docRef);

      if (snap.exists()) {
        const existing = snap.data() as LeadData;
        const restored: LocalQueueState = {
          phoneId,
          name: existing.name,
          restaurantName: existing.restaurantName,
          couponCode: existing.couponCode,
          queueEndsAt: existing.queueEndsAt,
          synced: Boolean(existing.redeemedAt),
        };

        this.setSession(restored);
        this.analytics.trackEvent('form_submit_duplicate', phoneId);

        if (Date.now() >= restored.queueEndsAt && !restored.synced) {
          this.markAsRedeemed(restored);
        }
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
    } catch {
      this.error.set('Não foi possível salvar seu cadastro agora. Tente novamente.');
    } finally {
      this.loading.set(false);
    }
  }

  // Recupera a fila do localStorage para o usuário não perder o lugar ao dar F5
  // e para evitar leituras repetidas no Firestore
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
      localStorage.removeItem(STORAGE_KEY);
    }
  }

  private setSession(session: LocalQueueState, saveLocal = true): void {
    this.state.set(session);
    this.tick();

    if (saveLocal) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
      } catch {
        // segue normalmente se o navegador bloquear storage
      }
    }

    if (Date.now() < session.queueEndsAt) {
      this.startTimer();
    } else {
      this.clearTimer();
    }
  }

  // O fim da fila é calculado comparando Date.now() com o horário alvo salvo no cadastro,
  // e não decrementando segundos, para não atrasar quando a aba fica em segundo plano no celular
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

  // Atualiza redeemedAt no banco quando o tempo acaba. Se a internet cair durante a fila,
  // o cupom abre na tela mesmo assim e sincroniza assim que a conexão voltar
  private async markAsRedeemed(session: LocalQueueState): Promise<void> {
    if (session.synced || this.offline()) return;

    try {
      const docRef = doc(this.firebase.db, 'leads', session.phoneId);
      await updateDoc(docRef, { redeemedAt: serverTimestamp() });

      const updated: LocalQueueState = { ...session, synced: true };
      this.state.set(updated);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));

      this.analytics.trackEvent('coupon_unlocked', session.phoneId);
    } catch {
      // se falhar por oscilação de rede, tenta de novo no evento 'online' ou no próximo reload
    }
  }

  private setupListeners(): void {
    if (typeof window === 'undefined') return;

    const handleStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          this.setSession(JSON.parse(e.newValue), false);
        } catch {
          // ignora
        }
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
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    this.destroyRef.onDestroy(() => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    });
  }
}
