import { Component, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { heroArrowRightOnRectangle, heroEnvelope, heroEye, heroEyeSlash, heroLockClosed } from '@ng-icons/heroicons/outline';
import { apiErrorMessage } from '../../../../core/api';
import { AuthService } from '../../../../core/services/auth';
import { ToastService } from '../../../../core/services/toast';
import { ThemeToggle } from '../../../../shared/components/theme-toggle/theme-toggle';

/* Comptes créés par backend/src/storage/seed.ts */
const DEMO_ACCOUNTS = {
  student: { email: 'demo@supbuddy.tn', password: 'demo1234' },
  admin: { email: 'admin@supbuddy.tn', password: 'admin1234' },
};

@Component({
  selector: 'app-login-page',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, NgIconComponent, ThemeToggle],
  providers: [provideIcons({ heroEnvelope, heroLockClosed, heroArrowRightOnRectangle, heroEye, heroEyeSlash })],
  templateUrl: './login-page.html',
  styleUrl: './login-page.scss',
})
export class LoginPage {
  private auth = inject(AuthService);
  private router = inject(Router);
  private toast = inject(ToastService);

  /* Page demandée avant la redirection vers la connexion (lié par withComponentInputBinding) */
  returnUrl = input<string>();

  form = inject(FormBuilder).nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });
  submitting = signal(false);
  error = signal('');
  showPassword = signal(false);

  fillDemo(kind: keyof typeof DEMO_ACCOUNTS) {
    this.form.setValue(DEMO_ACCOUNTS[kind]);
    this.error.set('');
  }

  invalid(name: 'email' | 'password') {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || c.dirty);
  }

  submit() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.submitting.set(true);
    this.error.set('');
    const { email, password } = this.form.getRawValue();
    this.auth.login(email, password).subscribe({
      next: ({ user }) => {
        this.toast.success(`Bon retour, ${user.fullName.split(' ')[0]} !`);
        this.router.navigateByUrl(this.returnUrl() || '/dashboard');
      },
      error: err => {
        this.error.set(apiErrorMessage(err, 'Connexion impossible.'));
        this.submitting.set(false);
      },
    });
  }
}
