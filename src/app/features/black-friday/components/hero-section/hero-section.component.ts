import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { CampaignStep } from '../../../../core/models/campaign.models';

@Component({
  selector: 'app-hero-section',
  standalone: true,
  templateUrl: './hero-section.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HeroSectionComponent {
  currentStep = input<CampaignStep>('form');
  remainingSeconds = input(0);

  ctaClick = output<void>();

  // Quando o usuário já está na fila ou com o cupom, compactamos o componente para ele
  // ver o status imediatamente sem achar que perdeu a vez ao recarregar no celular
  readonly isCompact = computed(() => this.currentStep() !== 'form');

  readonly ctaLabel = computed(() => {
    const step = this.currentStep();
    if (step === 'queue') {
      const min = Math.floor(this.remainingSeconds() / 60);
      const sec = this.remainingSeconds() % 60;
      const clock = `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
      return `Ver minha fila (${clock})`;
    }
    if (step === 'coupon') {
      return 'Ver meu cupom liberado';
    }
    return 'Resgatar meu cupom agora';
  });
}
