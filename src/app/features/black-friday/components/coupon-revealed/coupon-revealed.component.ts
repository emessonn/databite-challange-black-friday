import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';

@Component({
  selector: 'app-coupon-revealed',
  standalone: true,
  templateUrl: './coupon-revealed.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CouponRevealedComponent {
  name = input.required<string>();
  restaurantName = input.required<string>();
  couponCode = input.required<string>();
  isDuplicateNotice = input(false);

  registerRestaurant = output<void>();

  copied = signal(false);
  ctaClicked = signal(false);

  async copyCode(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.couponCode());
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2500);
    } catch {
      // Se o navegador bloquear a API de clipboard, o select-all no código permite copiar manualmente
      this.copied.set(false);
    }
  }

  onRegisterRestaurantClick(): void {
    this.ctaClicked.set(true);
    this.registerRestaurant.emit();
  }
}
