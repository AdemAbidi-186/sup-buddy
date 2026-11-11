import { Injectable, signal } from '@angular/core';
import { QuizQuestion, Flashcard } from '../models/study.model';

@Injectable({
  providedIn: 'root'
})
export class StudyService {
  quizQuestions = signal<QuizQuestion[]>([
    {
      id: 'q1',
      question: 'Quelle est la propriété principale de la convergence uniforme ?',
      options: [
        'Elle conserve la continuité de la limite simple',
        'Elle implique la convergence absolue',
        'Elle ne s\'applique qu\'aux polynômes',
        'Elle garantit la dérivabilité'
      ],
      correctAnswerIndex: 0,
      explanation: 'Si une suite de fonctions continues converge uniformément vers f, alors f est continue.',
      sourcePage: 4,
      sourceDoc: 'Analyse_Maths_Ch1.pdf'
    },
    {
      id: 'q2',
      question: 'Quel est le premier principe de la thermodynamique ?',
      options: [
        'Conservation de la masse',
        'Conservation de l\'énergie totale ΔU = W + Q',
        'Augmentation constante de l\'entropie',
        'Zéro absolu est inatteignable'
      ],
      correctAnswerIndex: 1,
      explanation: 'Le premier principe exprime la conservation de l\'énergie interne d\'un système thermodynamique.',
      sourcePage: 12,
      sourceDoc: 'Physique_Thermodynamique.pdf'
    }
  ]);

  flashcards = signal<Flashcard[]>([
    {
      id: 'f1',
      front: 'Définition d\'une matrice inversible',
      back: 'Une matrice A est inversible s\'il existe une matrice B telle que A x B = I.',
      subject: 'Mathématiques',
      dueDate: new Date(),
      interval: 1
    },
    {
      id: 'f2',
      front: 'Formule de l\'entropie de Boltzmann',
      back: 'S = k * ln(Ω)',
      subject: 'Physique',
      dueDate: new Date(),
      interval: 3
    }
  ]);
}