import { Injectable, signal } from '@angular/core';

export interface ConceptMastery {
  subject: string;
  topic: string;
  masteryPercentage: number;
  status: 'mastered' | 'review_needed' | 'critical';
}

@Injectable({
  providedIn: 'root'
})
export class AnalyticsService {
  studyTimeHours = signal<number>(14.5);
  completedQuizzesCount = signal<number>(18);
  averageQuizScore = signal<number>(84);
  
  conceptsMastery = signal<ConceptMastery[]>([
    { subject: 'Mathématiques', topic: 'Convergence Uniforme', masteryPercentage: 92, status: 'mastered' },
    { subject: 'Mathématiques', topic: 'Matrices & Inversion', masteryPercentage: 78, status: 'review_needed' },
    { subject: 'Physique', topic: 'Thermodynamique (1er Principe)', masteryPercentage: 88, status: 'mastered' },
    { subject: 'Physique', topic: 'Entropie & Boltzmann', masteryPercentage: 45, status: 'critical' },
    { subject: 'Informatique', topic: 'Complexité Algorithmique', masteryPercentage: 65, status: 'review_needed' }
  ]);
}