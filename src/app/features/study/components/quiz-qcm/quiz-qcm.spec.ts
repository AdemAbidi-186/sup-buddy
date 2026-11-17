import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AnswerResult, QuizQuestion } from '../../../../core/models/api.models';
import { UiSoundService } from '../../../../core/services/ui-sound';
import { QuizQcm } from './quiz-qcm';

const question: QuizQuestion = {
  id: 'q1',
  subject: 'Physique',
  topic: 'Carnot',
  question: 'Rendement de Carnot entre 600 K et 300 K ?',
  options: ['25 %', '50 %', '67 %', '100 %'],
  sourceDoc: 'Physique_Thermodynamique.pdf',
  sourcePage: 12,
};

const right: AnswerResult = {
  correct: true,
  correctAnswerIndex: 1,
  explanation: 'η = 1 − 300/600.',
  sourceDoc: 'Physique_Thermodynamique.pdf',
  sourcePage: 12,
};

describe('QuizQcm, sons', () => {
  let http: HttpTestingController;
  let played: string[];
  let el: HTMLElement;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);

    // Les sons sont relevés au lieu d'être joués ; l'écoute globale des clics est active comme dans l'app
    const sound = TestBed.inject(UiSoundService);
    sound.active.set(true);
    sound.listen();
    played = [];
    vi.spyOn(sound, 'play').mockImplementation(s => void played.push(s));

    const fixture = TestBed.createComponent(QuizQcm);
    el = fixture.nativeElement;
    document.body.appendChild(el);
    fixture.detectChanges();
    http.expectOne(r => r.url === '/api/study/quiz').flush([question]);
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    el.remove();
  });

  const button = (label: string) =>
    Array.from(el.querySelectorAll('button')).find(b => b.textContent?.includes(label))!;

  it('joue une seule fois le son de la bonne réponse', async () => {
    button('50 %').click();
    TestBed.tick();
    button('Valider').click();
    http.expectOne('/api/study/quiz/answer').flush(right);
    TestBed.tick();

    // le choix tape, la validation se tait, la correction sonne une fois
    expect(played.filter(s => s !== 'none')).toEqual(['tap', 'correct']);
  });

  it('joue le son de fin, sans tap en plus, sur « Voir mon score »', async () => {
    button('50 %').click();
    TestBed.tick();
    button('Valider').click();
    http.expectOne('/api/study/quiz/answer').flush(right);
    TestBed.tick();
    played = [];

    button('Voir mon score').click();
    http.expectOne('/api/study/quiz/finish').flush(null);
    TestBed.tick();

    expect(played.filter(s => s !== 'none')).toEqual(['complete']);
  });
});
