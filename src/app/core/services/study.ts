import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_URL } from '../api';
import { AnswerResult, ExamResult, Flashcard, Generation, GenerationRequest, MockExam, QuizQuestion, RagAnswer, Summary } from '../models/api.models';

const subjectParams = (subject: string, count: number) => {
  let params = new HttpParams().set('count', count);
  if (subject) params = params.set('subject', subject);
  return params;
};

@Injectable({ providedIn: 'root' })
export class StudyService {
  private http = inject(HttpClient);
  private base = `${API_URL}/study`;

  quiz(subject = '', count = 5) {
    return this.http.get<QuizQuestion[]>(`${this.base}/quiz`, { params: subjectParams(subject, count) });
  }

  answer(questionId: string, answerIndex: number) {
    return this.http.post<AnswerResult>(`${this.base}/quiz/answer`, { questionId, answerIndex });
  }

  /* La génération continue côté API ; generation() donne son avancement */
  generate(request: GenerationRequest) {
    return this.http.post<Generation>(`${this.base}/generate`, request);
  }

  generation(id: string) {
    return this.http.get<Generation>(`${this.base}/generate/${id}`);
  }

  removeQuestion(id: string) {
    return this.http.delete<void>(`${this.base}/quiz/${id}`);
  }

  finishQuiz(subject: string, score: number, total: number) {
    return this.http.post<void>(`${this.base}/quiz/finish`, { subject: subject || undefined, score, total });
  }

  exam(subject = '', count = 8) {
    return this.http.get<MockExam>(`${this.base}/exam`, { params: subjectParams(subject, count) });
  }

  submitExam(subject: string, minutes: number, answers: Array<{ questionId: string; answerIndex: number | null }>) {
    return this.http.post<ExamResult>(`${this.base}/exam/submit`, { subject, minutes, answers });
  }

  flashcards(dueOnly: boolean) {
    return this.http.get<Flashcard[]>(`${this.base}/flashcards`, { params: { due: String(dueOnly) } });
  }

  createFlashcard(card: { subject: string; front: string; back: string }) {
    return this.http.post<Flashcard>(`${this.base}/flashcards`, card);
  }

  review(id: string, grade: number) {
    return this.http.post<Flashcard>(`${this.base}/flashcards/${id}/review`, { grade });
  }

  removeFlashcard(id: string) {
    return this.http.delete<void>(`${this.base}/flashcards/${id}`);
  }

  summary(documentId: string) {
    return this.http.get<Summary>(`${this.base}/summary/${documentId}`);
  }

  solve(question: string, scope: string) {
    return this.http.post<RagAnswer>(`${this.base}/solve`, { question, scope });
  }
}
