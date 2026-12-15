/* Forme des données persistées dans data/db.json */

export type Role = 'student' | 'admin';

export interface UserRecord {
  id: string;
  fullName: string;
  email: string;
  passwordHash: string;
  role: Role;
  createdAt: string;
  lastActiveAt: string;
  streakDays: number;
  /* Les jetons émis avant cette date (en secondes) sont refusés : mot de passe changé */
  sessionsValidFrom?: number;
}

export interface SubjectRecord {
  id: string;
  name: string;
  color: string;
  /* Créée par l'IA et jamais confirmée : supprimée si plus rien n'y est rangé */
  auto?: boolean;
}

export interface DocumentRecord {
  id: string;
  title: string;
  subject: string;
  pageCount: number;
  sizeBytes: number;
  uploadedAt: string;
  uploadedBy: string;
  status: 'indexed' | 'processing' | 'error';
  /* Raison de l'échec, ou avertissement (pages scannées non lues) */
  note?: string;
  storedFile?: string;
  /* Pages scannées repérées, et celles qui restent à lire par le modèle */
  scannedPages?: number[];
  unreadPages?: number[];
  /* Matière à trouver (« pending »), ou proposée automatiquement (« auto ») ; absent si quelqu'un l'a choisie */
  sorting?: 'pending' | 'auto';
}

/* Passage indexé : unité de recherche du RAG simulé */
export interface PassageRecord {
  id: string;
  documentId: string;
  page: number;
  text: string;
}

export interface Citation {
  documentId: string;
  documentName: string;
  pageNumber: number;
  highlightedText: string;
}

export interface MessageRecord {
  id: string;
  sender: 'user' | 'assistant';
  content: string;
  sources?: Citation[];
  timestamp: string;
  /* 'live' = service IA, 'mock' = recherche locale ; absent pour les anciens messages */
  mode?: 'live' | 'mock';
  /* Vrai si l'utilisateur a arrêté la génération avant la fin */
  interrupted?: boolean;
  /* Pourquoi la recherche locale a répondu à la place du modèle */
  fallback?: string;
  /* D'où vient la réponse : cours, culture générale, web, ou salutation (absent : cours) */
  kind?: 'course' | 'general' | 'web' | 'chat';
  /* Sites utilisés pour une réponse « web » */
  web?: Array<{ title: string; url: string }>;
  /* Images jointes à une question, ou figures d'une exécution (fichiers de data/chat-images) */
  images?: string[];
  /* Résultat d'une exécution de code Python : message et bloc exécutés */
  run?: { ok: boolean; timedOut?: boolean; source: string; block: number; error?: string };
}

export interface ConversationRecord {
  id: string;
  userId: string;
  title: string;
  scope: string;
  createdAt: string;
  updatedAt: string;
  messages: MessageRecord[];
}

export interface QuizQuestionRecord {
  id: string;
  subject: string;
  topic: string;
  question: string;
  options: string[];
  correctAnswerIndex: number;
  explanation: string;
  sourceDoc: string;
  sourcePage: number;
  /* Questions générées : cours d'origine et étudiant qui les a demandées */
  documentId?: string;
  createdBy?: string;
}

export interface QuizAttemptRecord {
  id: string;
  userId: string;
  questionId: string;
  correct: boolean;
  answeredAt: string;
}

export interface FlashcardRecord {
  id: string;
  userId: string;
  subject: string;
  front: string;
  back: string;
  /* Cartes générées : page du cours dont elles sont tirées */
  documentId?: string;
  sourceDoc?: string;
  sourcePage?: number;
  /* État SM-2 */
  easiness: number;
  interval: number;
  repetitions: number;
  dueDate: string;
}

export interface ActivityRecord {
  id: string;
  userId: string;
  type: 'chat' | 'quiz' | 'flashcard' | 'upload' | 'exam';
  label: string;
  minutes: number;
  at: string;
}

export interface ContactMessageRecord {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  receivedAt: string;
}

export interface Database {
  users: UserRecord[];
  subjects: SubjectRecord[];
  documents: DocumentRecord[];
  passages: PassageRecord[];
  conversations: ConversationRecord[];
  quizQuestions: QuizQuestionRecord[];
  quizAttempts: QuizAttemptRecord[];
  flashcards: FlashcardRecord[];
  activity: ActivityRecord[];
  contactMessages: ContactMessageRecord[];
}
