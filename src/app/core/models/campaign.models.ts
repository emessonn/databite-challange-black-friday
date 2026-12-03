export type CampaignStep = 'form' | 'queue' | 'coupon';

export type SystemUsage = 'none' | 'other' | 'databite';

export interface LeadFormPayload {
  name: string;
  whatsapp: string;
  restaurantName: string;
  currentSystem: SystemUsage;
}

export interface LeadData {
  name: string;
  phone: string;
  restaurantName: string;
  currentSystem: SystemUsage;
  couponCode: string;
  queueEndsAt: number;
  createdAt: unknown;
  redeemedAt: unknown | null;
}

export interface LocalQueueState {
  phoneId: string;
  name: string;
  restaurantName: string;
  couponCode: string;
  queueEndsAt: number;
  synced: boolean;
}

export type FunnelEventType =
  | 'page_view'
  | 'cta_hero_click'
  | 'form_submit_success'
  | 'form_submit_duplicate'
  | 'queue_resumed'
  | 'coupon_unlocked'
  | 'cta_register_restaurant_click';

export interface FunnelEventPayload {
  sessionId: string;
  leadId: string | null;
  event: FunnelEventType;
  device: 'mobile' | 'desktop';
  timestamp: unknown;
}
