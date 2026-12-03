import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnInit,
  inject,
  viewChild,
} from '@angular/core';
import { LeadFormPayload } from '../../core/models/campaign.models';
import { AnalyticsService } from '../../core/services/analytics.service';
import { LeadService } from '../../core/services/lead.service';
import { CouponRevealedComponent } from './components/coupon-revealed/coupon-revealed.component';
import { HeroSectionComponent } from './components/hero-section/hero-section.component';
import { QuickRegisterFormComponent } from './components/quick-register-form/quick-register-form.component';
import { VirtualQueueComponent } from './components/virtual-queue/virtual-queue.component';

@Component({
  selector: 'app-black-friday-page',
  standalone: true,
  imports: [
    HeroSectionComponent,
    QuickRegisterFormComponent,
    VirtualQueueComponent,
    CouponRevealedComponent,
  ],
  templateUrl: './black-friday-page.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BlackFridayPageComponent implements OnInit, AfterViewInit {
  protected leadService = inject(LeadService);
  private analytics = inject(AnalyticsService);

  private actionArea = viewChild<ElementRef<HTMLElement>>('actionArea');

  ngOnInit(): void {
    const currentLeadId = this.leadService.queueState()?.phoneId ?? null;
    this.analytics.trackEvent('page_view', currentLeadId);
  }

  ngAfterViewInit(): void {
    // Se o usuário recarregou a página no meio da fila ou já com o cupom, leva direto
    // para o card de status no mobile para não parecer que o processo reiniciou
    if (this.leadService.currentStep() !== 'form') {
      this.actionArea()?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  scrollToAction(): void {
    const currentLeadId = this.leadService.queueState()?.phoneId ?? null;
    this.analytics.trackEvent('cta_hero_click', currentLeadId);

    this.actionArea()?.nativeElement.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  }

  handleFormSubmit(payload: LeadFormPayload): void {
    this.leadService.submitLead(payload);
  }

  handleRegisterCta(): void {
    const leadId = this.leadService.queueState()?.phoneId ?? null;
    this.analytics.trackEvent('cta_register_restaurant_click', leadId);
  }
}
