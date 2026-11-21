import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { heroEnvelope, heroEye, heroEyeSlash, heroLockClosed, heroUser, heroUserPlus } from '@ng-icons/heroicons/outline';
import { apiErrorMessage } from '../../../../core/api';
import { AuthService } from '../../../../core/services/auth';
import { ToastService } from '../../../../core/services/toast';
import { ThemeToggle } from '../../../../shared/components/theme-toggle/theme-toggle';

const passwordsMatch = (group: AbstractControl): ValidationErrors | null =>
  group.get('password')?.value === group.get('confirm')?.value ? null : { mismatch: true };

@Component({
  selector: 'app-register-page',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, NgIconComponent, ThemeToggle],
  providers: [provideIcons({ heroUser, heroEnvelope, heroLockClosed, heroUserPlus, heroEye, heroEyeSlash })],
  templateUrl: './register-page.html',
  styleUrl: '../login-page/login-page.scss',
})
export class RegisterPage {
  private auth = inject(AuthService);
  private router = inject(Router);
  private toast = inject(ToastService);

  /* Mêmes règles que RegisterDto côté API */
  form = inject(FormBuilder).nonNullable.group(
    {
      fullName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(80)]],
      email: ['', [Validators.required, Validators.email]],
      password: ['', [Validators.required, Validators.minLength(8), Validators.pattern(/\d/)]],
      confirm: ['', Validators.required],
      terms: [false, Validators.requiredTrue],
    },
    { validators: passwordsMatch },
  );
  submitting = signal(false);
  error = signal('');
  showPassword = signal(false);

  private password = toSignal(this.form.controls.password.valueChanges, { initialValue: '' });
  /* 0 vide, 1 faible, 2 correct, 3 solide */
  strength = computed(() => {
    const p = this.password();
    if (!p) return 0;
    let score = 0;
    if (p.length >= 8) score++;
    if (/\d/.test(p) && /[a-zA-Z]/.test(p)) score++;
    if (p.length >= 12 || /[^a-zA-Z0-9]/.test(p)) score++;
    return Math.max(1, score);
  });
  strengthLabel = computed(() => ['', 'Faible', 'Correct', 'Solide'][this.strength()]);

  show(name: keyof typeof this.form.controls) {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || c.dirty);
  }

  mismatch() {
    const c = this.form.controls.confirm;
    return this.form.hasError('mismatch') && (c.touched || c.dirty);
  }

  submit() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.submitting.set(true);
    this.error.set('');
    const { fullName, email, password } = this.form.getRawValue();
    this.auth.register(fullName, email, password).subscribe({
      next: () => {
        this.toast.success('Compte créé. Bienvenue sur Sup’Buddy !');
        this.router.navigate(['/dashboard']);
      },
      error: err => {
        this.error.set(apiErrorMessage(err, 'Inscription impossible.'));
        this.submitting.set(false);
      },
    });
  }
}
