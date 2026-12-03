import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { LeadFormPayload, SystemUsage } from '../../../../core/models/campaign.models';
import { isValidPhone, maskPhone } from '../../../../core/utils/phone.util';

function BRPhoneValidator(control: AbstractControl): ValidationErrors | null {
  const val = String(control.value || '');
  if (!val) return null;
  return isValidPhone(val) ? null : { invalidPhone: true };
}

@Component({
  selector: 'app-quick-register-form',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './quick-register-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuickRegisterFormComponent {
  private fb = inject(FormBuilder);

  isLoading = input(false);
  isOffline = input(false);
  errorMessage = input<string | null>(null);

  submitted = output<LeadFormPayload>();

  readonly systemOptions: { value: SystemUsage; label: string }[] = [
    { value: 'none', label: 'Ainda não uso sistema' },
    { value: 'other', label: 'Uso outro sistema' },
    { value: 'databite', label: 'Já uso DataBite' },
  ];

  readonly form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(100)]],
    whatsapp: ['', [Validators.required, BRPhoneValidator]],
    restaurantName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
    currentSystem: ['none' as SystemUsage],
  });

  onPhoneInput(event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    const formatted = maskPhone(inputEl.value);

    // Força a atualização direto no DOM: se o usuário digitar uma letra no final de um número
    // completo, o valor do FormControl não muda e sem isso o caractere ficaria visível na tela
    inputEl.value = formatted;
    this.form.controls.whatsapp.setValue(formatted, { emitEvent: false });
  }

  selectSystem(value: SystemUsage): void {
    this.form.controls.currentSystem.setValue(value);
  }

  showError(field: 'name' | 'whatsapp' | 'restaurantName'): boolean {
    const ctrl = this.form.controls[field];
    return ctrl.invalid && (ctrl.dirty || ctrl.touched);
  }

  onSubmit(): void {
    if (this.isLoading() || this.isOffline()) return;

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.submitted.emit(this.form.getRawValue());
  }
}
