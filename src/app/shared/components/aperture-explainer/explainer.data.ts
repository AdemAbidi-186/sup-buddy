/*
 * Contenu et réglages du film d'orientation : textes des étapes, cartes perforées,
 * dimensions de la salle. Rien ici ne touche au DOM ni à GSAP.
 */

export type Stage = 0 | 1 | 2;

export interface StageMeta {
  fig: string;
  tag: string;
  title: string;
  body: string;
  duration: number;
  telemetry: [string, string][];
}

export const EASE_MECH = 'expo.out';
export const PROGRESS_STEPS = 48;

/* Plancher : 8 × 8 dalles de 60 px, en coordonnées du monde */
export const TILE = 60;
export const GRID = 8;
/* Hauteur du sujet, mortier compris : la pile se pose dessus */
export const STUDENT_TOP = 105;
export const SLAB = 8;
/* Taille logique de la scène avant mise à l'échelle */
export const RIG_W = 760;
export const RIG_H = 560;
/* Rayon de la loupe à rayons X, en pixels écran */
export const LENS_R = 110;

export const STAGES: readonly StageMeta[] = [
  {
    fig: 'FIG. 01 // SURCHARGE DOCUMENTAIRE',
    tag: 'Étape 01, le problème',
    title: 'Trop de cours, aucune page retrouvée.',
    body: "214 PDF de CM, de TD et d'annales. La veille de l'examen, la définition dont vous avez besoin est quelque part entre la page 3 et la page 3 870.",
    duration: 9,
    telemetry: [['PDF importés', '214'], ['Pages', '3 870'], ['Passages retrouvés', '0']],
  },
  {
    fig: 'FIG. 02 // PIPELINE RAG',
    tag: "Étape 02, le moteur",
    title: 'Chaque page est lue, découpée, indexée.',
    body: "Sup'Buddy découpe vos cours en passages et garde, pour chacun, le fichier et la page d'origine. Rien ne sort de la machine sans sa source.",
    duration: 10,
    telemetry: [['Passages', '3 870'], ['Dimensions', '768'], ['Sources perdues', '0']],
  },
  {
    fig: 'FIG. 03 // RAPPEL & QCM',
    tag: 'Étape 03, la consigne',
    title: 'Demandez, vérifiez la page, entraînez-vous.',
    body: "La réponse cite la page exacte, puis Sup'Buddy en tire un QCM sur le même passage. Glissez une carte dans le lecteur, puis répondez au QCM ci-dessus.",
    duration: 9,
    telemetry: [['Temps de réponse', '1,8 s'], ['Citation', 'p. 12'], ['QCM générés', '1']],
  },
];

/* Lignes de rappel de chaque étape : [annotation (data-src), accroche dans la salle (data-anchor)] */
export const LEADERS: Record<Stage, [string, string][]> = {
  0: [['load', 'load']],
  1: [['read', 'scan'], ['split', 'machine'], ['out', 'tray']],
  2: [['cite', 'halo']],
};
export const ELBOW = 14;

export interface QcmOption {
  key: string;
  label: string;
  /* similarité avec le passage source, visible seulement aux rayons X */
  score: string;
}

/* Rayon de la loupe qui lit le QCM (plus petite que celle de la salle) */
export const PEEK_R = 62;

/* Passage retrouvé, placé sur le plan schématique (240 × 240) autour de la requête */
export interface Hit {
  x: number;
  y: number;
  score: string;
  page: string;
}

export interface PunchQuery {
  id: string;
  label: string;
  question: string;
  answer: string;
  file: string;
  short: string;
  page: string;
  excerpt: string;
  hits: Hit[];
  holes: boolean[];
  qcm?: boolean;
}

// Perforations propres à chaque carte : 2 rangées de 12, tirées du libellé
const punch = (label: string): boolean[] =>
  Array.from({ length: 24 }, (_, i) => (label.charCodeAt(i % label.length) * (i + 7)) % 5 < 2);

export const QUERIES: readonly PunchQuery[] = [
  {
    id: '0412',
    label: 'Thermodynamique',
    question: "Pourquoi le rendement d'un moteur thermique reste-t-il inférieur à 1 ?",
    answer: 'Une partie de la chaleur reçue doit toujours être cédée à la source froide. Le rendement maximal, celui de Carnot, vaut η = 1 − T<sub>F</sub>/T<sub>C</sub> : il n\'atteint 1 que si T<sub>F</sub> = 0 K.',
    file: 'Physique_Thermodynamique.pdf',
    short: 'Thermo.pdf',
    page: 'p. 12',
    excerpt: "Théorème de Carnot. Aucun moteur ditherme ne peut dépasser le rendement d'un moteur réversible fonctionnant entre les mêmes sources : η<sub>max</sub> = 1 − T<sub>F</sub>/T<sub>C</sub>.",
    hits: [{ x: 44, y: 58, score: '0.94', page: 'p. 12' }, { x: 200, y: 84, score: '0.81', page: 'p. 13' }, { x: 176, y: 200, score: '0.66', page: 'p. 9' }],
    holes: punch('Thermodynamique'),
  },
  {
    id: '0413',
    label: 'Réseaux',
    question: 'Quelle différence entre TCP et UDP ?',
    answer: "TCP ouvre une connexion et garantit une livraison complète et dans l'ordre (accusés de réception, retransmissions). UDP envoie des datagrammes sans connexion ni garantie : plus léger, adapté à la voix ou à la vidéo.",
    file: 'Reseaux_L3_CM4.pdf',
    short: 'Réseaux.pdf',
    page: 'p. 47',
    excerpt: 'TCP fournit un service orienté connexion et fiable : chaque segment est acquitté et retransmis en cas de perte. UDP offre un service sans connexion, sans garantie de livraison ni de séquencement.',
    hits: [{ x: 60, y: 190, score: '0.91', page: 'p. 47' }, { x: 196, y: 60, score: '0.84', page: 'p. 48' }, { x: 40, y: 80, score: '0.70', page: 'p. 52' }],
    holes: punch('Réseaux'),
  },
  {
    id: '0414',
    label: 'Générer QCM',
    question: 'Génère un QCM sur le rendement de Carnot.',
    answer: 'Voici une question tirée du même passage. Répondez-y juste en dessous, la correction cite la page.',
    file: 'Physique_Thermodynamique.pdf',
    short: 'Thermo.pdf',
    page: 'p. 12',
    excerpt: "Théorème de Carnot. Aucun moteur ditherme ne peut dépasser le rendement d'un moteur réversible fonctionnant entre les mêmes sources : η<sub>max</sub> = 1 − T<sub>F</sub>/T<sub>C</sub>.",
    hits: [{ x: 190, y: 170, score: '0.94', page: 'p. 12' }, { x: 56, y: 60, score: '0.88', page: 'p. 11' }, { x: 200, y: 52, score: '0.73', page: 'p. 14' }],
    holes: punch('Générer QCM'),
    qcm: true,
  },
];


export type Query = (sel: string) => HTMLElement[];
