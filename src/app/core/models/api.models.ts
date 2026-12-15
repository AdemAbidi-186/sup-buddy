/* Types échangés avec l'API NestJS (backend/src). Les dates arrivent en chaînes ISO. */

export type Role = 'student' | 'admin';

export interface User {
  id: string;
  fullName: string;
  email: string;
  role: Role;
  streakDays: number;
  createdAt: string;
  lastActiveAt: string;
}

export interface Session {
  token: string;
  user: User;
}

export interface Subject {
  id: string;
  name: string;
  color: string;
  documentCount: number;
}

/* Matière demandée pour un cours : existante, nouvelle, ou aucune (trouvée automatiquement) */
export interface SubjectChoice {
  subject?: string;
  newSubject?: string;
}

export interface CourseDocument {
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
  /* Vrai si la lecture peut être relancée (échec, ou pages scannées restantes) */
  canResume?: boolean;
  /* Présent tant que l'IA lit les pages scannées */
  scan?: { read: number; total: number };
  /* Matière en cours de recherche, non trouvée, ou proposée automatiquement ; absent si quelqu'un l'a choisie */
  sorting?: 'running' | 'pending' | 'auto';
}

/* Page d'un cours, pour la visionneuse */
export interface CoursePage {
  documentId: string;
  title: string;
  subject: string;
  page: number;
  pageCount: number;
  text: string;
  hasFile: boolean;
  isPdf: boolean;
}

export interface Citation {
  documentId: string;
  documentName: string;
  pageNumber: number;
  highlightedText: string;
}

export interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  content: string;
  sources?: Citation[];
  timestamp: string;
  /* 'live' = servi par le modèle, 'mock' = recherche locale ; absent pour l'ancien historique */
  mode?: 'live' | 'mock';
  /* Vrai si la génération a été arrêtée avant la fin */
  interrupted?: boolean;
  /* Pourquoi la recherche locale a répondu à la place du modèle */
  fallback?: string;
  /* course (absent) : d'après les cours ; general / web : hors cours ; chat : salutation */
  kind?: AnswerKind;
  /* Sites utilisés pour une réponse « web » */
  web?: WebSource[];
  /* Images jointes à une question, ou figures d'une exécution */
  images?: string[];
  /* Résultat d'une exécution de code Python */
  run?: { ok: boolean; timedOut?: boolean; source: string; block: number };
}

export type AnswerKind = 'course' | 'general' | 'web' | 'chat';

export interface WebSource {
  title: string;
  url: string;
}

/** Ce que l'assistant permet à ce compte (GET /chats/features). */
export interface ChatFeatures {
  python: boolean;
  pythonAutoFix: boolean;
  pythonTimeout: number;
}

/** Réglages de l'assistant (Administration, Système), comme la fenêtre Settings d'ASK. */
export interface AssistantSettings {
  generalKnowledge: boolean;
  webSearch: boolean;
  thinking: boolean;
  rewriteFollowUps: boolean;
  localModel: string;
  keepAlive: string;
  readScans: boolean;
  python: boolean;
  pythonTimeout: number;
  pythonAutoFix: boolean;
}

export interface AssistantSettingsView {
  settings: AssistantSettings;
  defaults: AssistantSettings;
  /* Modèles installés dans Ollama ; vide s'il est arrêté */
  localModels: string[];
}

/* Événements du flux POST /api/chats/ask/stream (voir backend/src/rag-client/rag-events.ts) */
export type ChatStreamEvent =
  | { event: 'status'; data: { phase: 'searching' | 'reranking' | 'writing'; label: string; mode: 'live' | 'mock' } }
  | { event: 'sources'; data: { sources: Citation[]; mode: 'live' | 'mock' } }
  | { event: 'token'; data: { text: string } }
  | { event: 'done'; data: { mode: 'live' | 'mock'; usedMs: number; note?: string; fallback?: string; kind?: AnswerKind; web?: WebSource[] } }
  | { event: 'error'; data: { message: string } }
  | { event: 'conversation'; data: { conversationId: string; messageId: string; interrupted: boolean } };

export interface Conversation {
  id: string;
  title: string;
  scope: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export interface ConversationSummary extends Omit<Conversation, 'messages'> {
  messageCount: number;
  preview: string;
}

/* La bonne réponse n'est jamais envoyée avant que l'étudiant ait répondu */
export interface QuizQuestion {
  id: string;
  subject: string;
  topic: string;
  question: string;
  options: string[];
  sourceDoc: string;
  sourcePage: number;
}

export interface AnswerResult {
  correct: boolean;
  correctAnswerIndex: number;
  explanation: string;
  sourceDoc: string;
  sourcePage: number;
  /* Absent si le cours a été supprimé */
  documentId?: string;
  /* Question générée que l'utilisateur peut retirer si elle est fausse */
  removable?: boolean;
}

export interface MockExam {
  id: string;
  subject: string;
  durationMinutes: number;
  questions: QuizQuestion[];
}

export interface ExamResult {
  score: number;
  total: number;
  grade: number;
  details: Array<{
    questionId: string;
    question: string;
    options: string[];
    answerIndex: number | null;
    correctAnswerIndex: number;
    correct: boolean;
    explanation: string;
    sourceDoc: string;
    sourcePage: number;
    documentId?: string;
  }>;
}

export interface Flashcard {
  id: string;
  subject: string;
  front: string;
  back: string;
  easiness: number;
  interval: number;
  repetitions: number;
  dueDate: string;
  /* Cartes générées depuis un cours */
  sourceDoc?: string;
  sourcePage?: number;
  documentId?: string;
}

export type GenerationKind = 'quiz' | 'flashcards';

export interface GenerationRequest {
  kind: GenerationKind;
  count: number;
  subject: string;
  /* Absent : toute la matière */
  documentId?: string;
  topic?: string;
}

export interface Generation {
  id: string;
  status: 'running' | 'done' | 'error';
  message?: string;
  questions: QuizQuestion[];
  cards: Flashcard[];
}

export interface Summary {
  documentId: string;
  title: string;
  subject: string;
  points: Array<{ page: number; text: string }>;
}

export interface RagAnswer {
  content: string;
  sources: Citation[];
  mode: 'live' | 'mock';
}

export type MasteryStatus = 'mastered' | 'review_needed' | 'critical' | 'not_started';

export interface ConceptMastery {
  subject: string;
  topic: string;
  attempts: number;
  masteryPercentage: number;
  status: MasteryStatus;
}

export type ActivityType = 'chat' | 'quiz' | 'flashcard' | 'upload' | 'exam';

export const ACTIVITY_LABELS: Record<ActivityType, string> = {
  chat: 'Question',
  quiz: 'Quiz',
  flashcard: 'Flashcards',
  upload: 'Import',
  exam: 'Examen',
};

export interface Activity {
  id: string;
  type: ActivityType;
  label: string;
  minutes: number;
  at: string;
}

export interface ProgressStats {
  streakDays: number;
  studyTimeHours: number;
  completedQuizzes: number;
  averageScore: number;
  questionsAnswered: number;
  dueFlashcards: number;
  weeklyActivity: Array<{ day: string; minutes: number }>;
  concepts: ConceptMastery[];
  weakPoints: ConceptMastery[];
  recentActivity: Activity[];
}

export interface CourseMapSubject {
  subject: string;
  color: string;
  topics: ConceptMastery[];
}

export interface SearchResults {
  documents: Array<{ id: string; title: string; subject: string }>;
  conversations: Array<{ id: string; title: string; updatedAt: string }>;
  flashcards: Array<{ id: string; front: string; subject: string }>;
  passages: Array<{ documentId: string; documentName: string; page: number; text: string }>;
}

export interface AdminUser extends User {
  conversations: number;
  questionsAnswered: number;
}

export interface ContactMessage {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  receivedAt: string;
}

/* Réglages de l'IA ; la clé elle-même n'est jamais renvoyée */
export interface AiSettings {
  provider: string;
  model: string;
  vision: boolean;
  keyHint: string;
  /* Faux si Ollama doit répondre mais n'est pas démarré */
  localUp: boolean;
  providers: Array<{ id: string; name: string; keyPage?: string }>;
}

export interface SystemStatus {
  api: string;
  ragMode: 'live' | 'mock';
  aiService: 'up' | 'down';
  uptimeSeconds: number;
  memoryMb: number;
  counts: Record<'users' | 'documents' | 'indexedDocuments' | 'passages' | 'conversations' | 'quizQuestions', number>;
}
