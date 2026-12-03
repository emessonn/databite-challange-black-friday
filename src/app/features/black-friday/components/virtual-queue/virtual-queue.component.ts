import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-virtual-queue',
  standalone: true,
  templateUrl: './virtual-queue.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VirtualQueueComponent {
  leadName = input.required<string>();
  restaurantName = input.required<string>();
  remainingSeconds = input.required<number>();
  progressPercent = input.required<number>();
  isOffline = input(false);
  isDuplicateNotice = input(false);

  readonly firstName = computed(() => {
    const clean = this.leadName().trim();
    return clean ? clean.split(' ')[0] : 'parceiro';
  });

  readonly formattedTime = computed(() => {
    const total = this.remainingSeconds();
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  });
}
