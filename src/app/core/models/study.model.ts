export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctAnswerIndex: number;
  explanation: string;
  sourcePage: number;
  sourceDoc: string;
}

export interface Flashcard {
  id: string;
  front: string;
  back: string;
  subject: string;
  dueDate: Date;
  interval: number;
}
