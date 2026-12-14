import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, effect, inject, signal } from '@angular/core';
import { apiErrorMessage } from '../api';
import { Generation, GenerationKind, GenerationRequest } from '../models/api.models';
import { AuthService } from './auth';
import { StudyService } from './study';
import { ToastService } from './toast';

const POLL_MS = 2000;

/* Suit la génération en cours, même si l'étudiant change d'onglet ou de page entre-temps */
@Injectable({ providedIn: 'root' })
export class ExerciseGenerationService {
  private study = inject(StudyService);
  private toast = inject(ToastService);
  private timer?: ReturnType<typeof setTimeout>;

  readonly running = signal<GenerationKind | null>(null);
  readonly error = signal('');
  /* Dernière génération réussie */
  readonly result = signal<Generation | null>(null);

  constructor() {
    const auth = inject(AuthService);
    /* À la déconnexion, rien ne doit rester pour le compte suivant */
    effect(() => {
      if (!auth.isLoggedIn()) this.reset();
    });
  }

  start(request: GenerationRequest) {
    if (this.running()) return;
    this.reset();
    this.running.set(request.kind);
    this.study.generate(request).subscribe({
      next: job => this.follow(job, request.kind),
      error: err => this.fail(apiErrorMessage(err)),
    });
  }

  clearResult() {
    this.result.set(null);
  }

  private follow(job: Generation, kind: GenerationKind) {
    /* Déconnexion pendant la requête : le résultat n'intéresse plus personne */
    if (this.running() !== kind) return;
    if (job.status === 'error') return this.fail(job.message ?? 'La génération a échoué.');
    if (job.status === 'done') {
      this.running.set(null);
      this.result.set(job);
      const n = job.questions.length + job.cards.length;
      const name = kind === 'quiz' ? 'question' : 'flashcard';
      this.toast.success(`${n} ${name}${n > 1 ? 's' : ''} tirée${n > 1 ? 's' : ''} de vos cours.`);
      return;
    }
    this.timer = setTimeout(
      () =>
        this.study.generation(job.id).subscribe({
          next: next => this.follow(next, kind),
          /* Une coupure passagère n'arrête pas le suivi ; une génération oubliée par l'API, si */
          error: err => {
            if (err instanceof HttpErrorResponse && err.status >= 400 && err.status < 500) this.fail(apiErrorMessage(err));
            else this.follow(job, kind);
          },
        }),
      POLL_MS,
    );
  }

  private fail(message: string) {
    this.running.set(null);
    this.error.set(message);
  }

  private reset() {
    clearTimeout(this.timer);
    this.running.set(null);
    this.error.set('');
    this.result.set(null);
  }
}
