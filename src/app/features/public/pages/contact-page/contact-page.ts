import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { heroChatBubbleLeftEllipsis, heroClock, heroMapPin, heroPaperAirplane } from '@ng-icons/heroicons/outline';
import { apiErrorMessage } from '../../../../core/api';
import { CONTACT_SUBJECTS, PublicApiService } from '../../../../core/services/public-api';
import { ToastService } from '../../../../core/services/toast';
import { PublicShell } from '../../../../shared/components/public-shell/public-shell';

const MESSAGE_MAX = 2000;

@Component({
  selector: 'app-contact-page',
  standalone: true,
  imports: [ReactiveFormsModule, NgIconComponent, PublicShell],
  providers: [provideIcons({ heroPaperAirplane, heroChatBubbleLeftEllipsis, heroClock, heroMapPin })],
  templateUrl: './contact-page.html',
  styleUrl: './contact-page.scss',
})
export class ContactPage {
  private api = inject(PublicApiService);
  private toast = inject(ToastService);

  subjects = CONTACT_SUBJECTS;
  max = MESSAGE_MAX;

  form = inject(FormBuilder).nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(80)]],
    email: ['', [Validators.required, Validators.email]],
    subject: [CONTACT_SUBJECTS[0], Validators.required],
    message: ['', [Validators.required, Validators.minLength(10), Validators.maxLength(MESSAGE_MAX)]],
  });
  sending = signal(false);
  sent = signal(false);
  error = signal('');

  private message = toSignal(this.form.controls.message.valueChanges, { initialValue: '' });
  remaining = computed(() => MESSAGE_MAX - this.message().length);

  show(name: keyof typeof this.form.controls) {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || c.dirty);
  }

  submit() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.sending.set(true);
    this.error.set('');
    this.api.contact(this.form.getRawValue()).subscribe({
      next: () => {
        this.sending.set(false);
        this.sent.set(true);
        this.toast.success('Message envoyé, merci !');
        this.form.reset();
      },
      error: err => {
        this.sending.set(false);
        this.error.set(apiErrorMessage(err, "Le message n'a pas pu être envoyé."));
      },
    });
  }
}
