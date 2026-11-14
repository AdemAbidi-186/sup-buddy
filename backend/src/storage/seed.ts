import { hashSync } from 'bcryptjs';
import { randomUUID } from 'crypto';
import { Database, DocumentRecord, FlashcardRecord, PassageRecord } from './db.types';

/*
 * Données de démonstration reprises des cours indexés par ASK (version bureau).
 * Comptes de démonstration (aussi listés dans le README) :
 *   étudiant : demo@supbuddy.tn / demo1234
 *   admin    : admin@supbuddy.tn / admin1234
 */

export const DEMO_STUDENT = { email: 'demo@supbuddy.tn', password: 'demo1234' };
export const DEMO_ADMIN = { email: 'admin@supbuddy.tn', password: 'admin1234' };

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

/* Paquet de cartes copié dans le compte de chaque nouvel étudiant */
export const STARTER_DECK: Array<Pick<FlashcardRecord, 'subject' | 'front' | 'back'>> = [
  {
    subject: 'Optique & optoélectronique',
    front: 'Ouverture numérique d’une fibre à saut d’indice',
    back: 'ON = sin θmax = √(n₁² − n₂²), avec n₁ l’indice du cœur et n₂ celui de la gaine.',
  },
  {
    subject: 'Optique & optoélectronique',
    front: 'Les trois fenêtres de transmission de la silice',
    back: '850 nm (1re fenêtre), 1310 nm (2e, dispersion chromatique nulle), 1550 nm (3e, atténuation minimale ≈ 0,2 dB/km).',
  },
  {
    subject: 'Optique & optoélectronique',
    front: 'Sensibilité d’une photodiode',
    back: 'S = Iph / P = η·q·λ / (h·c), en A/W ; η est le rendement quantique.',
  },
  {
    subject: 'Ingénierie des données',
    front: 'Les six phases de CRISP-DM',
    back: 'Compréhension métier, compréhension des données, préparation, modélisation, évaluation, déploiement.',
  },
  {
    subject: 'Ingénierie des données',
    front: 'Objectif de l’ACP',
    back: 'Projeter les données sur des axes orthogonaux (composantes principales) qui maximisent la variance expliquée, pour réduire la dimension.',
  },
  {
    subject: 'Communications numériques',
    front: 'Critère de Nyquist (absence d’IES)',
    back: 'Le spectre replié de l’impulsion de mise en forme doit être constant : Σ P(f − k/T) = T. Bande minimale : 1/(2T).',
  },
  {
    subject: 'Réseaux cellulaires',
    front: 'Facteur de réutilisation d’un motif hexagonal',
    back: 'N = i² + i·j + j², et D/R = √(3N) donne la distance de réutilisation.',
  },
  {
    subject: 'Finance d’entreprise',
    front: 'Fonds de roulement',
    back: 'FR = capitaux permanents − actifs immobilisés ; il finance le besoin en fonds de roulement (BFR).',
  },
];

export function buildSeed(): Database {
  const now = new Date().toISOString();
  const studentId = randomUUID();
  const adminId = randomUUID();

  const subjects = [
    { name: 'Optique & optoélectronique', color: '#2f5d8a' },
    { name: 'Ingénierie des données', color: '#3f7d4e' },
    { name: 'Communications numériques', color: '#8a5a2f' },
    { name: 'Réseaux cellulaires', color: '#6b3f8a' },
    { name: 'Finance d’entreprise', color: '#a33b3b' },
  ].map(s => ({ id: randomUUID(), ...s }));

  const doc = (title: string, subject: string, pageCount: number, ago: number): DocumentRecord => ({
    id: randomUUID(),
    title,
    subject,
    pageCount,
    sizeBytes: pageCount * 48_000,
    uploadedAt: daysAgo(ago),
    uploadedBy: adminId,
    status: 'indexed',
  });

  const documents = [
    doc('Partie_1_Introduction_generale.pdf', 'Optique & optoélectronique', 43, 20),
    doc('Partie_2_Optoelectronique.pdf', 'Optique & optoélectronique', 162, 20),
    doc('TD_fibre_1.pdf', 'Optique & optoélectronique', 4, 18),
    doc('S1_P3_CRISPM_DM.pdf', 'Ingénierie des données', 31, 15),
    doc('S7_Reduction_Dimension_P1.pdf', 'Ingénierie des données', 38, 12),
    doc('2021_10_08_TransmissionNumerique.pdf', 'Communications numériques', 56, 10),
    doc('Résumé réseau cellulaire Raed.pdf', 'Réseaux cellulaires', 12, 8),
    doc('Chapitre 1 - Analyse de léquilibre financier.pdf', 'Finance d’entreprise', 27, 5),
  ];
  const [intro, opto, tdFibre, crisp, acp, transNum, cellulaire, finance] = documents;

  const p = (d: DocumentRecord, page: number, text: string): PassageRecord => ({
    id: randomUUID(),
    documentId: d.id,
    page,
    text,
  });

  const passages = [
    p(intro, 7, 'Une fibre optique est un guide d’onde diélectrique formé d’un cœur d’indice n₁ entouré d’une gaine d’indice n₂ < n₁. La lumière y est guidée par réflexion totale interne à l’interface cœur-gaine.'),
    p(intro, 12, 'L’ouverture numérique ON = sin θmax = √(n₁² − n₂²) définit le cône d’acceptance : tout rayon entrant avec un angle inférieur à θmax est guidé dans la fibre.'),
    p(intro, 18, 'L’atténuation d’une fibre de silice s’exprime en dB/km. Elle est minimale vers 1550 nm (environ 0,2 dB/km) ; les pertes proviennent de l’absorption (ions OH⁻) et de la diffusion de Rayleigh, proportionnelle à 1/λ⁴.'),
    p(intro, 24, 'La dispersion chromatique élargit les impulsions car les différentes longueurs d’onde de la source se propagent à des vitesses différentes. Dans la silice standard, elle s’annule vers 1310 nm (deuxième fenêtre).'),
    p(opto, 15, 'Une diode électroluminescente (LED) émet par émission spontanée : spectre large (30 à 100 nm), faible puissance couplée et faible débit de modulation. Elle convient aux liaisons courtes sur fibre multimode.'),
    p(opto, 41, 'Le laser à semi-conducteur fonctionne par émission stimulée dans une cavité résonante. Au-delà du courant de seuil, la puissance émise croît linéairement avec le courant et le spectre devient très étroit.'),
    p(opto, 88, 'La sensibilité d’une photodiode PIN vaut S = η·q·λ/(h·c) en A/W. Pour η = 0,8 à 1550 nm, S ≈ 1 A/W. La photodiode à avalanche (APD) ajoute un gain interne M au prix d’un bruit supplémentaire.'),
    p(tdFibre, 2, 'Exercice 1 : une fibre a n₁ = 1,48 et n₂ = 1,46. Calculer l’ouverture numérique et l’angle d’acceptance. Réponse : ON = √(1,48² − 1,46²) ≈ 0,24, soit θmax ≈ 14°.'),
    p(crisp, 4, 'CRISP-DM (Cross Industry Standard Process for Data Mining) découpe un projet de données en six phases itératives : compréhension métier, compréhension des données, préparation des données, modélisation, évaluation et déploiement.'),
    p(crisp, 11, 'La préparation des données occupe souvent la majeure partie d’un projet : nettoyage des valeurs manquantes, traitement des valeurs aberrantes, transformation et sélection des variables.'),
    p(acp, 6, 'L’analyse en composantes principales (ACP) cherche des axes orthogonaux qui maximisent la variance projetée. Ces axes sont les vecteurs propres de la matrice de covariance, classés par valeur propre décroissante.'),
    p(acp, 14, 'Le pourcentage de variance expliquée par une composante vaut λᵢ / Σλⱼ. On retient en général les composantes qui cumulent 80 à 90 % de l’inertie totale (règle du coude ou critère de Kaiser).'),
    p(transNum, 9, 'L’interférence entre symboles (IES) apparaît lorsque l’impulsion reçue déborde sur les symboles voisins. Le critère de Nyquist garantit son absence aux instants d’échantillonnage.'),
    p(transNum, 21, 'Le filtre en cosinus surélevé de facteur de retombée α occupe la bande B = (1 + α)/(2T). Avec α = 0 on retrouve la bande minimale de Nyquist 1/(2T).'),
    p(transNum, 33, 'Pour une modulation BPSK sur canal à bruit blanc gaussien, la probabilité d’erreur binaire vaut Pb = Q(√(2Eb/N0)).'),
    p(cellulaire, 3, 'Le concept cellulaire réutilise les mêmes fréquences dans des cellules suffisamment éloignées. Pour un motif de N cellules, la distance de réutilisation vérifie D/R = √(3N), avec N = i² + ij + j².'),
    p(cellulaire, 7, 'Le handover permet de transférer une communication d’une cellule à une autre sans coupure. En GSM, il est décidé par le BSC à partir des mesures de puissance remontées par le mobile.'),
    p(finance, 5, 'Le fonds de roulement (FR) est l’excédent des capitaux permanents sur les actifs immobilisés. Il sert à financer le besoin en fonds de roulement (BFR) né du cycle d’exploitation.'),
    p(finance, 9, 'La trésorerie nette vérifie l’égalité TN = FR − BFR. Une trésorerie négative signale que l’entreprise finance une partie de son exploitation par des concours bancaires courants.'),
  ];

  const quizQuestions = [
    { subject: 'Optique & optoélectronique', topic: 'Fibre optique', question: 'Quel phénomène assure le guidage de la lumière dans une fibre optique ?', options: ['La diffraction', 'La réflexion totale interne', 'La diffusion de Rayleigh', 'L’effet photoélectrique'], correctAnswerIndex: 1, explanation: 'Le cœur ayant un indice plus élevé que la gaine, les rayons au-delà de l’angle critique sont totalement réfléchis.', sourceDoc: intro.title, sourcePage: 7 },
    { subject: 'Optique & optoélectronique', topic: 'Fibre optique', question: 'Avec n₁ = 1,48 et n₂ = 1,46, l’ouverture numérique vaut environ :', options: ['0,02', '0,12', '0,24', '0,48'], correctAnswerIndex: 2, explanation: 'ON = √(1,48² − 1,46²) = √0,0588 ≈ 0,24.', sourceDoc: tdFibre.title, sourcePage: 2 },
    { subject: 'Optique & optoélectronique', topic: 'Atténuation & dispersion', question: 'À quelle longueur d’onde l’atténuation de la silice est-elle minimale ?', options: ['850 nm', '1310 nm', '1550 nm', '2000 nm'], correctAnswerIndex: 2, explanation: 'La troisième fenêtre (1550 nm) offre environ 0,2 dB/km.', sourceDoc: intro.title, sourcePage: 18 },
    { subject: 'Optique & optoélectronique', topic: 'Atténuation & dispersion', question: 'Où la dispersion chromatique de la silice standard s’annule-t-elle ?', options: ['Vers 850 nm', 'Vers 1310 nm', 'Vers 1550 nm', 'Elle ne s’annule jamais'], correctAnswerIndex: 1, explanation: 'La dispersion chromatique est nulle vers 1310 nm, dans la deuxième fenêtre.', sourceDoc: intro.title, sourcePage: 24 },
    { subject: 'Optique & optoélectronique', topic: 'Composants optoélectroniques', question: 'Quel composant fonctionne par émission stimulée ?', options: ['La LED', 'La photodiode PIN', 'Le laser à semi-conducteur', 'La photodiode à avalanche'], correctAnswerIndex: 2, explanation: 'Le laser exploite l’émission stimulée dans une cavité résonante.', sourceDoc: opto.title, sourcePage: 41 },
    { subject: 'Optique & optoélectronique', topic: 'Composants optoélectroniques', question: 'La sensibilité d’une photodiode s’exprime en :', options: ['W/A', 'A/W', 'dB/km', 'nm'], correctAnswerIndex: 1, explanation: 'S = Iph / P, un courant divisé par une puissance optique.', sourceDoc: opto.title, sourcePage: 88 },
    { subject: 'Ingénierie des données', topic: 'CRISP-DM', question: 'Combien de phases compte la méthode CRISP-DM ?', options: ['4', '5', '6', '8'], correctAnswerIndex: 2, explanation: 'Compréhension métier, des données, préparation, modélisation, évaluation, déploiement.', sourceDoc: crisp.title, sourcePage: 4 },
    { subject: 'Ingénierie des données', topic: 'Réduction de dimension', question: 'Les axes de l’ACP sont les vecteurs propres de :', options: ['La matrice des données brutes', 'La matrice de covariance', 'La matrice de confusion', 'La matrice identité'], correctAnswerIndex: 1, explanation: 'On diagonalise la matrice de covariance ; les valeurs propres donnent la variance expliquée.', sourceDoc: acp.title, sourcePage: 6 },
    { subject: 'Communications numériques', topic: 'Mise en forme', question: 'Quelle bande occupe un filtre en cosinus surélevé de retombée α ?', options: ['1/T', '(1 + α)/(2T)', 'α/T', '(1 − α)/T'], correctAnswerIndex: 1, explanation: 'B = (1 + α)/(2T) ; α = 0 donne la bande de Nyquist.', sourceDoc: transNum.title, sourcePage: 21 },
    { subject: 'Communications numériques', topic: 'Performances', question: 'Pour une BPSK sur canal gaussien, Pb vaut :', options: ['Q(√(Eb/N0))', 'Q(√(2Eb/N0))', '½·exp(−Eb/N0)', 'Q(2Eb/N0)'], correctAnswerIndex: 1, explanation: 'Pb = Q(√(2Eb/N0)) pour la BPSK cohérente.', sourceDoc: transNum.title, sourcePage: 33 },
    { subject: 'Réseaux cellulaires', topic: 'Réutilisation de fréquences', question: 'Pour un motif N = 7, le rapport D/R vaut environ :', options: ['2,6', '4,6', '7', '21'], correctAnswerIndex: 1, explanation: 'D/R = √(3N) = √21 ≈ 4,6.', sourceDoc: cellulaire.title, sourcePage: 3 },
    { subject: 'Finance d’entreprise', topic: 'Équilibre financier', question: 'La trésorerie nette est égale à :', options: ['FR + BFR', 'FR − BFR', 'BFR − FR', 'Capitaux propres − dettes'], correctAnswerIndex: 1, explanation: 'TN = FR − BFR.', sourceDoc: finance.title, sourcePage: 9 },
  ].map(q => ({ id: randomUUID(), ...q }));

  const deckFor = (userId: string): FlashcardRecord[] =>
    STARTER_DECK.map((c, i) => ({
      id: randomUUID(),
      userId,
      ...c,
      easiness: 2.5,
      interval: i % 3 === 0 ? 3 : 1,
      repetitions: i % 3 === 0 ? 2 : 0,
      dueDate: daysAgo(i % 2 === 0 ? 0 : -2),
    }));

  /* Historique d'activité et de réponses pour que le tableau de bord ait du contenu */
  const quizAttempts = quizQuestions.flatMap((q, i) =>
    [0, 1].map(k => ({
      id: randomUUID(),
      userId: studentId,
      questionId: q.id,
      correct: (i + k) % 3 !== 0,
      answeredAt: daysAgo(6 - ((i + k) % 7)),
    })),
  );

  const activity = [
    { type: 'chat', label: 'Question sur l’ouverture numérique', minutes: 25, ago: 6 },
    { type: 'quiz', label: 'Quiz Optique & optoélectronique', minutes: 40, ago: 5 },
    { type: 'flashcard', label: 'Révision de 8 cartes', minutes: 15, ago: 4 },
    { type: 'chat', label: 'Question sur CRISP-DM', minutes: 30, ago: 3 },
    { type: 'exam', label: 'Examen blanc Communications numériques', minutes: 60, ago: 2 },
    { type: 'quiz', label: 'Quiz Réseaux cellulaires', minutes: 35, ago: 1 },
    { type: 'flashcard', label: 'Révision de 5 cartes', minutes: 20, ago: 0 },
  ].map(a => ({ id: randomUUID(), userId: studentId, type: a.type as never, label: a.label, minutes: a.minutes, at: daysAgo(a.ago) }));

  const conversations = [
    {
      id: randomUUID(),
      userId: studentId,
      title: 'Ouverture numérique d’une fibre',
      scope: 'all',
      createdAt: daysAgo(6),
      updatedAt: daysAgo(6),
      messages: [
        { id: randomUUID(), sender: 'user' as const, content: 'Comment calcule-t-on l’ouverture numérique d’une fibre ?', timestamp: daysAgo(6) },
        {
          id: randomUUID(),
          sender: 'assistant' as const,
          content: 'D’après vos cours : l’ouverture numérique ON = sin θmax = √(n₁² − n₂²) définit le cône d’acceptance de la fibre.',
          sources: [{ documentId: intro.id, documentName: intro.title, pageNumber: 12, highlightedText: passages[1].text }],
          timestamp: daysAgo(6),
        },
      ],
    },
  ];

  return {
    users: [
      { id: studentId, fullName: 'Étudiant Démo', email: DEMO_STUDENT.email, passwordHash: hashSync(DEMO_STUDENT.password, 10), role: 'student', createdAt: daysAgo(30), lastActiveAt: now, streakDays: 5 },
      { id: adminId, fullName: 'Admin Sup’Buddy', email: DEMO_ADMIN.email, passwordHash: hashSync(DEMO_ADMIN.password, 10), role: 'admin', createdAt: daysAgo(60), lastActiveAt: now, streakDays: 0 },
    ],
    subjects,
    documents,
    passages,
    conversations,
    quizQuestions,
    quizAttempts,
    flashcards: [...deckFor(studentId), ...deckFor(adminId)],
    activity,
    contactMessages: [],
  };
}
