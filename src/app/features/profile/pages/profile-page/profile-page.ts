import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { apiErrorMessage } from '../../../../core/api';
import { AuthService } from '../../../../core/services/auth';
import { ProgressService } from '../../../../core/services/progress';
import { ToastService } from '../../../../core/services/toast';

const passwordsMatch = (group: AbstractControl): ValidationErrors | null =>
  group.get('next')?.value === group.get('confirm')?.value ? null : { mismatch: true };

@Component({
  selector: 'app-profile-page',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe],
  templateUrl: './profile-page.html',
  styleUrl: './profile-page.scss',
})
export class ProfilePage implements OnInit {
  auth = inject(AuthService);
  private progress = inject(ProgressService);
  private toast = inject(ToastService);
  private fb = inject(FormBuilder).nonNullable;

  user = this.auth.currentUser;
  stats = this.progress.stats;
  figures = computed(() => {
    const s = this.stats();
    return [
      { value: this.user()?.streakDays ?? 0, label: "jours d'affilée" },
      { value: s?.completedQuizzes ?? '–', label: 'quiz et examens terminés' },
      { value: s?.questionsAnswered ?? '–', label: 'questions répondues' },
      { value: s ? `${s.averageScore} %` : '–', label: 'de bonnes réponses' },
    ];
  });

  /* Mêmes règles que l'API (UpdateProfileDto, ChangePasswordDto) */
  nameForm = this.fb.group({
    fullName: [this.user()?.fullName ?? '', [Validators.required, Validators.minLength(2), Validators.maxLength(80)]],
  });
  passwordForm = this.fb.group(
    {
      current: ['', Validators.required],
      next: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(72), Validators.pattern(/\d/)]],
      confirm: ['', Validators.required],
    },
    { validators: passwordsMatch },
  );
  deleteForm = this.fb.group({ password: ['', Validators.required] });

  saving = signal<'name' | 'password' | 'delete' | null>(null);
  passwordError = signal('');
  deleteError = signal('');
  confirmDelete = signal(false);

  ngOnInit() {
    this.progress.loadStats();
  }

  saveName() {
    const fullName = this.nameForm.getRawValue().fullName.trim();
    if (fullName.length < 2 || this.nameForm.invalid) return this.nameForm.markAllAsTouched();
    this.saving.set('name');
    this.auth.updateProfile(fullName).subscribe({
      next: () => {
        this.saving.set(null);
        this.nameForm.reset({ fullName });
        this.toast.success('Nom enregistré.');
      },
      error: err => {
        this.saving.set(null);
        this.toast.error(apiErrorMessage(err));
      },
    });
  }

  savePassword() {
    if (this.passwordForm.invalid) return this.passwordForm.markAllAsTouched();
    const { current, next } = this.passwordForm.getRawValue();
    this.saving.set('password');
    this.passwordError.set('');
    this.auth.changePassword(current, next).subscribe({
      next: () => {
        this.saving.set(null);
        this.passwordForm.reset();
        this.toast.success('Mot de passe changé. Vos autres appareils sont déconnectés.');
      },
      error: err => {
        this.saving.set(null);
        this.passwordError.set(apiErrorMessage(err));
      },
    });
  }

  deleteAccount() {
    if (this.deleteForm.invalid) return this.deleteForm.markAllAsTouched();
    this.saving.set('delete');
    this.deleteError.set('');
    this.auth.deleteAccount(this.deleteForm.getRawValue().password).subscribe({
      next: () => this.toast.info('Votre compte et vos données ont été supprimés.'),
      error: err => {
        this.saving.set(null);
        this.deleteError.set(apiErrorMessage(err));
      },
    });
  }

  cancelDelete() {
    this.confirmDelete.set(false);
    this.deleteError.set('');
    this.deleteForm.reset();
  }

  /* Une erreur n'est montrée qu'une fois le champ quitté */
  show(control: AbstractControl) {
    return control.invalid && control.touched;
  }

  mismatch() {
    return this.passwordForm.hasError('mismatch') && this.passwordForm.controls.confirm.touched;
  }
}
