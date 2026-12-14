import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { Generation } from '../models/api.models';
import { AuthService } from './auth';
import { ExerciseGenerationService } from './exercise-generation';
import { ToastService } from './toast';

const running: Generation = { id: 'g1', status: 'running', questions: [], cards: [] };
const request = { kind: 'quiz' as const, count: 5, subject: 'Physique' };

describe('ExerciseGenerationService', () => {
  let http: HttpTestingController;
  let service: ExerciseGenerationService;
  const isLoggedIn = signal(true);

  beforeEach(() => {
    vi.useFakeTimers();
    isLoggedIn.set(true);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { isLoggedIn } },
        { provide: ToastService, useValue: { success: vi.fn() } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(ExerciseGenerationService);
    service.start(request);
    http.expectOne('/api/study/generate').flush(running);
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });

  it('suit la génération jusqu’au résultat, malgré une coupure passagère', () => {
    vi.advanceTimersByTime(2000);
    http.expectOne('/api/study/generate/g1').flush('', { status: 502, statusText: 'Bad Gateway' });
    expect(service.running()).toBe('quiz');

    vi.advanceTimersByTime(2000);
    const done = { ...running, status: 'done' as const };
    http.expectOne('/api/study/generate/g1').flush(done);
    expect(service.running()).toBeNull();
    expect(service.result()).toEqual(done);
  });

  it('affiche la raison d’un échec et s’arrête', () => {
    vi.advanceTimersByTime(2000);
    http.expectOne('/api/study/generate/g1').flush({ ...running, status: 'error', message: "Ollama n'est pas démarré." });
    expect(service.error()).toBe("Ollama n'est pas démarré.");
    expect(service.running()).toBeNull();
  });

  it('oublie tout à la déconnexion', () => {
    isLoggedIn.set(false);
    TestBed.tick();
    expect(service.running()).toBeNull();
    vi.advanceTimersByTime(5000);
  });
});
