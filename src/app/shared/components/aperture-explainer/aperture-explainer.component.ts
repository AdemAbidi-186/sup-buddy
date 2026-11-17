import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { gsap } from 'gsap';
import { ApertureAudioService } from '../../../core/services/aperture-audio';

/*
 * Film d'orientation en trois temps, tourné dans une salle d'essai en volume :
 * 01 la presse lâche la pile, 02 le tapis nourrit l'indexeur, 03 les parois se dressent
 * et la réponse citée + le QCM se posent devant la salle.
 * Les signaux pilotent l'état ; GSAP ne fait que jouer les décors (transforms CSS 3D).
 */

type Stage = 0 | 1 | 2;

interface StageMeta {
  fig: string;
  tag: string;
  title: string;
  body: string;
  duration: number;
  telemetry: [string, string][];
}

const EASE_MECH = 'expo.out';
const PROGRESS_STEPS = 48;

/* Plancher : 8 × 8 dalles de 60 px, en coordonnées du monde */
const TILE = 60;
const GRID = 8;
/* Hauteur du sujet, mortier compris : la pile se pose dessus */
const STUDENT_TOP = 105;
const SLAB = 8;
/* Taille logique de la scène avant mise à l'échelle */
const RIG_W = 760;
/* Rayon de la loupe à rayons X, en pixels écran */
const LENS_R = 110;
const RIG_H = 560;

const STAGES: readonly StageMeta[] = [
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
const LEADERS: Record<Stage, [string, string][]> = {
  0: [['load', 'load']],
  1: [['read', 'scan'], ['split', 'machine'], ['out', 'tray']],
  2: [['cite', 'halo']],
};
const ELBOW = 14;

interface QcmOption {
  key: string;
  label: string;
  /* similarité avec le passage source, visible seulement aux rayons X */
  score: string;
}

/* Rayon de la loupe qui lit le QCM (plus petite que celle de la salle) */
const PEEK_R = 62;

/* Passage retrouvé, placé sur le plan schématique (240 × 240) autour de la requête */
interface Hit {
  x: number;
  y: number;
  score: string;
  page: string;
}

interface PunchQuery {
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

const QUERIES: readonly PunchQuery[] = [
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

interface Link {
  from: HTMLElement;
  to: HTMLElement;
  paths: SVGPathElement[];
  dot: SVGCircleElement;
}

type Query = (sel: string) => HTMLElement[];

@Component({
  selector: 'app-aperture-explainer',
  standalone: true,
  imports: [RouterLink, NgTemplateOutlet],
  templateUrl: './aperture-explainer.component.html',
  styleUrl: './aperture-explainer.component.scss',
})
export class ApertureExplainerComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  private readonly frame = viewChild.required<ElementRef<HTMLElement>>('frame');
  private readonly viewport = viewChild.required<ElementRef<HTMLElement>>('viewport');
  private readonly lens = viewChild.required<ElementRef<HTMLElement>>('lens');
  private readonly lensRing = viewChild.required<ElementRef<HTMLElement>>('lensRing');
  private readonly shutter = viewChild.required<ElementRef<HTMLElement>>('shutter');
  private readonly qcmStamp = viewChild.required<ElementRef<HTMLElement>>('qcmStamp');
  private readonly slot = viewChild.required<ElementRef<HTMLElement>>('slot');
  private readonly qa = viewChild.required<ElementRef<HTMLElement>>('qa');
  private readonly cite = viewChild.required<ElementRef<HTMLElement>>('cite');
  private readonly qcmCard = viewChild.required<ElementRef<HTMLElement>>('qcmCard');
  private readonly peekWrap = viewChild.required<ElementRef<HTMLElement>>('peekWrap');
  readonly audio = inject(ApertureAudioService);

  readonly stages = STAGES;

  /* Décor */
  readonly tiles = Array.from({ length: GRID * GRID }, (_, i) => ({ x: (i % GRID) * TILE, y: Math.floor(i / GRID) * TILE }));
  readonly slabs = [0, 1, 2, 3, 4, 5, 6];
  readonly sheets = [0, 1, 2];
  readonly dust = Array.from({ length: 12 }, (_, i) => i);
  readonly leaderSlots = [0, 1, 2];

  /* Vue schématique : passages épars (01), découpage et voisins vectoriels (02) */
  readonly xray = signal(false);
  // Loupe à rayons X sous le curseur (pointeur fin seulement), inutile quand toute la salle est déjà au trait
  private readonly hovering = signal(false);
  readonly lensOn = computed(() => this.hovering() && !this.xray());
  readonly looseNodes = Array.from({ length: 26 }, (_, i) => ({
    x: 14 + ((i * 73) % 192),
    y: 14 + ((i * 47 + (i % 3) * 29) % 180),
  }));
  readonly chunkGrid = Array.from({ length: 16 }, (_, i) => ({ x: 8 + (i % 4) * 26, y: 10 + Math.floor(i / 4) * 26 }));
  readonly vectorNodes = [
    { x: 24, y: 24, score: '0.94' }, { x: 98, y: 34, score: '0.87' }, { x: 90, y: 100, score: '0.71' },
    { x: 20, y: 90, score: '' }, { x: 60, y: 18, score: '' }, { x: 104, y: 70, score: '' }, { x: 44, y: 104, score: '' },
  ];

  /* Lecteur de cartes perforées de l'étape 03 */
  readonly queries = QUERIES;
  readonly queryIndex = signal(0);
  readonly query = computed(() => QUERIES[this.queryIndex()]);
  readonly feeding = signal(false);
  readonly feed = [0, 1, 2, 3];
  readonly panels = [0, 1, 2, 3];
  readonly cards = [
    { file: 'Thermo.pdf', page: 'p. 12' },
    { file: 'Ondes.pdf', page: 'p. 47' },
    { file: 'Méca.pdf', page: 'p. 103' },
    { file: 'Annales.pdf', page: 'p. 8' },
  ];

  /* Étape demandée (boutons) et étape affichée (après le volet) */
  readonly stage = signal<Stage>(0);
  readonly shown = signal<Stage>(0);
  readonly playing = signal(true);
  readonly progress = signal(0);
  readonly finished = signal(false);

  readonly meta = computed(() => STAGES[this.shown()]);
  readonly progressPct = computed(() => Math.floor(this.progress() * PROGRESS_STEPS) / PROGRESS_STEPS * 100);
  readonly progressNow = computed(() => Math.round(this.progressPct()));
  readonly clock = computed(() => (this.progress() * this.meta().duration).toFixed(1).padStart(4, '0'));
  readonly playLabel = computed(() => (this.playing() ? 'Pause' : this.finished() ? 'Rejouer' : 'Lecture'));

  /* Démonstration interactive de l'étape 03 */
  readonly options: QcmOption[] = [
    { key: 'A', label: '25 %', score: '0.31' },
    { key: 'B', label: '50 %', score: '0.94' },
    { key: 'C', label: '67 %', score: '0.22' },
    { key: 'D', label: '100 %', score: '0.08' },
  ];
  private readonly correctIndex = 1;
  readonly picked = signal<number | null>(null);
  readonly isCorrect = computed(() => this.picked() === this.correctIndex);
  // Easter egg : la bonne réponse a été lue aux rayons X avant d'être cochée
  private readonly peeked = signal(false);
  readonly cheated = signal(false);
  readonly excerptOpen = signal(false);

  private readonly ready = signal(false);
  private reducedMotion = false;
  private fit = 1;
  private root?: gsap.Context;
  private scene?: gsap.Context;
  private timer?: gsap.core.Tween;
  private readonly clockProxy = { t: 0 };
  private firstRun = true;
  private look?: Record<'pitch' | 'yaw' | 'lx' | 'ly' | 'radius', (v: number) => void>;
  private links: Link[] = [];
  private mainTweens: gsap.core.Animation[] = [];
  private lensTweens: gsap.core.Animation[] = [];
  private inView = false;

  constructor() {
    afterNextRender(() => {
      this.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (this.reducedMotion) this.playing.set(false);

      // La scène est dessinée à taille fixe puis ramenée à la largeur du cadre
      // (les deux exemplaires de la salle, en clair et sous la loupe, héritent de --fit)
      const vp = this.viewport().nativeElement;
      const resize = () => {
        this.fit = Math.min(vp.clientWidth / RIG_W, vp.clientHeight / RIG_H);
        vp.style.setProperty('--fit', String(this.fit));
      };
      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(vp);
      this.destroyRef.onDestroy(() => ro.disconnect());

      // Les lignes de rappel suivent la salle à chaque image, seulement quand le film est à l'écran ;
      // hors de l'écran, le film se tait
      const io = new IntersectionObserver(([e]) => {
        this.inView = e.isIntersecting;
        this.applyRunning();
      });
      io.observe(this.frame().nativeElement);
      gsap.ticker.add(this.drawLeaders);

      this.destroyRef.onDestroy(() => {
        io.disconnect();
        gsap.ticker.remove(this.drawLeaders);
        this.audio.hum(false);
      });

      this.root = gsap.context(() => {
        if (this.reducedMotion || !matchMedia('(pointer: fine)').matches) return;
        const q = gsap.utils.selector(vp);
        const lens = this.lens().nativeElement;
        const ring = this.lensRing().nativeElement;
        gsap.set([lens, ring], { '--lr': 0 });
        this.look = {
          pitch: gsap.quickTo(q('[data-anim="pitch"]'), 'rotationX', { duration: 0.9, ease: 'power3' }),
          yaw: gsap.quickTo(q('[data-anim="yaw"]'), 'rotationZ', { duration: 0.9, ease: 'power3' }),
          lx: gsap.quickSetter([lens, ring], '--lx', 'px') as (v: number) => void,
          ly: gsap.quickSetter([lens, ring], '--ly', 'px') as (v: number) => void,
          radius: gsap.quickTo([lens, ring], '--lr', { duration: 0.35, ease: 'back.out(1.6)' }),
        };
      }, this.host.nativeElement);
      this.ready.set(true);
    });

    // Changement d'étape : volet, puis décor de la nouvelle étape
    effect(() => {
      const s = this.stage();
      if (!this.ready()) return;
      untracked(() => this.enter(s));
    });

    // Lecture / pause : fige le décor et le chronomètre ensemble
    effect(() => {
      this.playing();
      if (!this.ready()) return;
      untracked(() => this.applyRunning());
    });

    // Le moteur sonore démarre au premier geste sur la page (voir SoundEngine) : le ronronnement suit
    effect(() => {
      this.audio.running();
      this.audio.enabled();
      if (!this.ready()) return;
      untracked(() => this.syncHum());
    });

    // La copie sous la loupe ne tourne que lorsque la loupe est ouverte
    effect(() => {
      this.lensOn();
      if (!this.ready()) return;
      untracked(() => this.applyRunning());
    });

    this.destroyRef.onDestroy(() => {
      this.timer?.kill();
      this.scene?.revert();
      this.root?.revert();
    });
  }

  /* --- Commandes ---------------------------------------------------- */

  go(s: number): void {
    const next = Math.max(0, Math.min(2, s)) as Stage;
    this.audio.relay();
    this.finished.set(false);
    if (next === this.stage()) {
      this.enter(next);
    } else {
      this.stage.set(next);
    }
  }

  prev(): void { this.go(this.stage() - 1); }
  next(): void { this.go(this.stage() + 1); }

  togglePlay(): void {
    if (this.finished()) {
      this.playing.set(true);
      this.go(0);
      return;
    }
    this.audio.relay();
    this.playing.update(p => !p);
  }

  toggleXray(): void {
    this.xray.update(on => !on);
    this.audio.relay();
    this.audio.whoosh(0.45, this.xray() ? 400 : 4000, this.xray() ? 4000 : 400, 0.1);
  }

  toggleSfx(): void {
    void this.audio.toggle().then(() => this.syncHum());
  }

  // L'indexeur ronronne pendant l'étape 02, quand le film joue et qu'il est à l'écran
  private syncHum(): void {
    this.audio.hum(this.inView && this.playing() && this.shown() === 1 && !this.reducedMotion);
  }

  // Bruitage déclenché par le décor : muet hors écran et en mouvement réduit
  private sfx(play: (a: ApertureAudioService) => void): void {
    if (this.inView && !this.reducedMotion) play(this.audio);
  }

  onKey(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;
    if (target.closest('.qcm, .qa, .reader')) return;
    if (event.key === 'ArrowRight') { event.preventDefault(); this.next(); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); this.prev(); }
  }

  // La souris fait légèrement tourner la salle et promène la loupe à rayons X
  onPointer(event: PointerEvent | null): void {
    if (!this.look) return;
    if (!event) {
      this.look.pitch(0);
      this.look.yaw(0);
      this.look.radius(0);
      this.hovering.set(false);
      return;
    }
    const box = this.viewport().nativeElement.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    this.look.yaw((x / box.width - 0.5) * 16);
    this.look.pitch(-(y / box.height - 0.5) * 8);
    this.look.lx(x);
    this.look.ly(y);
    if (!this.hovering()) {
      this.hovering.set(true);
      this.look.radius(LENS_R);
      if (!this.xray()) this.audio.whoosh(0.25, 1800, 4200, 0.06);
    }
  }

  pick(i: number): void {
    if (this.picked() !== null) return;
    this.picked.set(i);
    this.cheated.set(i === this.correctIndex && (this.peeked() || this.xray()));
    this.playing.set(false);
    this.audio.thud();
    if (this.cheated()) this.audio.buzz();
    else if (i === this.correctIndex) this.audio.chime();
    else this.audio.buzz();
    this.root?.add(() => {
      gsap.fromTo(this.qcmStamp().nativeElement,
        { scale: 2.4, rotation: -16, opacity: 0 },
        { scale: 1, rotation: -6, opacity: 1, duration: this.reducedMotion ? 0 : 0.34, ease: EASE_MECH });
    });
  }

  resetQcm(): void {
    this.picked.set(null);
    this.peeked.set(false);
    this.cheated.set(false);
    gsap.set(this.qcmStamp().nativeElement, { opacity: 0 });
  }

  // La loupe passe de la salle au QCM : sous elle, les scores de similarité désignent la bonne réponse
  peek(event: PointerEvent | null): void {
    if (!this.look || this.picked() !== null) return;
    const wrap = this.peekWrap().nativeElement;
    if (!event) {
      gsap.to(wrap, { '--qr': 0, duration: 0.25, ease: 'power2.in', overwrite: 'auto' });
      return;
    }
    const box = wrap.getBoundingClientRect();
    gsap.set(wrap, { '--qx': `${event.clientX - box.left}px`, '--qy': `${event.clientY - box.top}px` });
    if (!this.peeked()) {
      this.peeked.set(true);
      this.audio.whoosh(0.25, 1800, 4200, 0.06);
      this.audio.blip(0.05);
    }
    if (gsap.getProperty(wrap, '--qr') !== PEEK_R) {
      gsap.to(wrap, { '--qr': PEEK_R, duration: 0.3, ease: 'back.out(1.6)', overwrite: 'auto' });
    }
  }

  toggleExcerpt(): void {
    this.excerptOpen.update(o => !o);
    this.playing.set(false);
    this.audio.relay();
    this.audio.whoosh(0.3, this.excerptOpen() ? 600 : 2400, this.excerptOpen() ? 2400 : 600, 0.06);
  }

  /*
   * Carte perforée : elle monte jusqu'à la fente et s'y enfonce, puis la réponse
   * sort ligne à ligne du lecteur et la citation est tamponnée.
   */
  insert(i: number, target: EventTarget | null): void {
    const card = target as HTMLElement;
    if (this.feeding()) return;
    this.playing.set(false);

    if (this.reducedMotion) {
      this.applyQuery(i);
      return;
    }

    this.feeding.set(true);
    const mouth = this.slot().nativeElement.getBoundingClientRect();
    const box = card.getBoundingClientRect();
    const reach = mouth.top + mouth.height / 2 - box.top;
    const qa = this.qa().nativeElement;

    this.root?.add(() => {
      gsap.timeline({ onComplete: () => this.feeding.set(false) })
        .set(card, { clipPath: 'inset(0px 0px 0px 0px)', zIndex: 2 })
        .to(card, { y: reach, duration: 0.28, ease: 'power2.out' })
        .call(() => this.audio.feed())
        .to(card, { y: reach - box.height, clipPath: `inset(${box.height}px 0px 0px 0px)`, duration: 0.36, ease: 'power1.in' })
        .call(() => {
          this.applyQuery(i);
          this.audio.print(9, 0.055);
        })
        .fromTo(qa, { clipPath: 'inset(0% 0% 100% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.5, ease: 'steps(9)', immediateRender: false })
        .call(() => {
          this.audio.thud();
          this.audio.chime();
        })
        .fromTo(this.cite().nativeElement,
          { scale: 1.7, rotation: -5, opacity: 0 },
          { scale: 1, rotation: 0, opacity: 1, duration: 0.3, ease: EASE_MECH, clearProps: 'transform', immediateRender: false })
        // la carte revient dans le paquet
        .set(card, { y: 0, clipPath: 'none', zIndex: 'auto' })
        .fromTo(card, { opacity: 0 }, { opacity: 1, duration: 0.25, immediateRender: false });
    });
  }

  private applyQuery(i: number): void {
    this.queryIndex.set(i);
    this.excerptOpen.set(false);
    if (!QUERIES[i].qcm) return;
    // La carte « Générer QCM » remet le QCM à zéro et le signale d'un éclair jaune
    this.resetQcm();
    this.root?.add(() => {
      gsap.fromTo(this.qcmCard().nativeElement,
        { outlineColor: 'rgba(250, 204, 21, 1)', outlineWidth: 4, outlineStyle: 'solid', outlineOffset: 3 },
        { outlineColor: 'rgba(250, 204, 21, 0)', duration: this.reducedMotion ? 0 : 1.2, ease: 'power2.in', clearProps: 'outline,outlineOffset' });
    });
  }

  /* --- Mise en scène ------------------------------------------------ */

  private enter(s: Stage): void {
    this.timer?.kill();
    this.progress.set(0);

    const swap = () => {
      this.shown.set(s);
      this.playScene(s);
    };

    if (this.firstRun || this.reducedMotion) {
      this.firstRun = false;
      swap();
      return;
    }

    // Volet de projection : il couvre, on change de décor, il découvre ;
    // la pellicule flotte un instant dans le couloir avant de se caler
    const shutter = this.shutter().nativeElement;
    const vp = this.viewport().nativeElement;
    const weave = Array.from({ length: 6 }, (_, k) => ({
      x: k === 5 ? 0 : gsap.utils.random(-2.5, 2.5),
      y: k === 5 ? 0 : gsap.utils.random(-1.5, 1.5),
      duration: 0.045,
      ease: 'steps(1)',
    }));
    this.root?.add(() => {
      gsap.timeline()
        .call(() => this.sfx(a => a.whoosh(0.34, 500, 3000, 0.16)))
        .fromTo(shutter, { x: 0, xPercent: -101 }, { xPercent: 0, duration: 0.32, ease: 'power3.in' })
        .add(swap)
        .call(() => this.sfx(a => a.clunk()))
        .to(shutter, { xPercent: 101, duration: 0.42, ease: EASE_MECH, delay: 0.12 })
        .to(vp, { keyframes: weave }, '<0.1');
    });
  }

  private playScene(s: Stage): void {
    this.scene?.revert();
    const frame = this.frame().nativeElement;

    // Sous 821 px les cartes passent sous la salle : pas de ligne vers la citation
    const pairs = s === 2 && !matchMedia('(min-width: 821px)').matches ? [] : LEADERS[s];
    const slots = Array.from(frame.querySelectorAll<SVGGElement>('[data-leader]'));
    this.links = pairs.map(([src, anchor], i) => ({
      from: frame.querySelector<HTMLElement>(`[data-src="${src}"]`)!,
      to: frame.querySelector<HTMLElement>(`[data-anchor="${anchor}"]`)!,
      paths: Array.from(slots[i].querySelectorAll('path')),
      dot: slots[i].querySelector('circle')!,
    }));

    // Le décor est joué sur les deux exemplaires de la salle (en clair, puis sous la loupe),
    // avec les mêmes valeurs pour qu'ils restent superposés. Seul le premier pilote les
    // annotations, les lignes de rappel et les bruitages.
    const rigs = Array.from(frame.querySelectorAll<HTMLElement>('.rig'));
    const outside = (sel: string) =>
      Array.from(frame.querySelectorAll<HTMLElement>(sel)).filter(el => !el.closest('.rig'));
    const builders = [this.buildOverload, this.buildEngine, this.buildDirective];

    this.scene = gsap.context(self => {
      const recorded = (self as unknown as { data: unknown[] }).data;
      rigs.forEach((rig, k) => {
        const primary = k === 0;
        const from = recorded.length;
        const q: Query = sel => [...Array.from(rig.querySelectorAll<HTMLElement>(sel)), ...(primary ? outside(sel) : [])];
        this.setCamera(q);
        builders[s].call(this, q, primary);
        // Les deux exemplaires sont construits dans le même ordre : leurs animations se répondent une à une
        const made = topLevel(recorded.slice(from));
        if (primary) this.mainTweens = made;
        else this.lensTweens = made;
      });
    }, frame);

    if (s === 2) {
      this.resetQcm();
      this.excerptOpen.set(false);
    }

    // Mouvement réduit : chaque décor est posé directement dans son état final
    if (this.reducedMotion) {
      this.sceneTweens().forEach(t => t.progress(1).pause());
      this.progress.set(1);
      return;
    }

    this.clockProxy.t = 0;
    this.timer = gsap.to(this.clockProxy, {
      t: 1,
      duration: STAGES[s].duration,
      ease: 'none',
      onUpdate: () => this.progress.set(this.clockProxy.t),
      onComplete: () => this.advance(),
    });

    this.applyRunning();
  }

  private advance(): void {
    if (this.stage() < 2) {
      this.stage.update(s => (s + 1) as Stage);
    } else {
      this.finished.set(true);
      this.playing.set(false);
    }
  }

  // Animations de premier niveau du décor : mettre en pause un enfant ne fige pas
  // sa timeline, qui lancerait les suivants en avance à la reprise
  private sceneTweens(): gsap.core.Animation[] {
    return topLevel((this.scene as unknown as { data: unknown[] } | undefined)?.data ?? []);
  }

  /*
   * Le film ne tourne que s'il est en lecture ET à l'écran : hors de vue, décor,
   * chronomètre et bruitages s'arrêtent et reprennent là où ils en étaient.
   * La copie de la salle sous la loupe reste figée tant que la loupe est fermée ;
   * à l'ouverture, elle est recalée sur la salle en clair avant de repartir.
   */
  private applyRunning(): void {
    if (this.reducedMotion) return;
    const run = this.playing() && this.inView;
    const lensRun = run && this.lensOn();
    if (this.lensOn()) {
      this.lensTweens.forEach((t, i) => {
        const main = this.mainTweens.at(i);
        if (main) t.totalTime(main.totalTime());
      });
    }

    if (run) this.timer?.resume();
    else this.timer?.pause();
    this.mainTweens.forEach(t => (run ? t.resume() : t.pause()));
    this.lensTweens.forEach(t => (lensRun ? t.resume() : t.pause()));
    this.syncHum();
  }

  /* Caméra isométrique de départ, reprise par chaque décor */
  private setCamera(q: Query): void {
    gsap.set(q('[data-anim="dolly"]'), { x: 0, y: 0, scale: 1 });
    gsap.set(q('[data-anim="cam"]'), { rotationX: 58 });
    gsap.set(q('[data-anim="orbit"]'), { rotationZ: 45 });
    gsap.set(q('[data-anim="tile"]'), { '--h': '10px' });
  }

  /* Ligne de rappel n° i : elle part de l'annotation et se trace jusqu'à son accroche */
  private drawLeader(tl: gsap.core.Timeline, i: number, at: number, primary: boolean): void {
    const link = this.links[i];
    if (!link || !primary) return;
    tl.set(link.dot.parentNode, { opacity: 1 }, at)
      .fromTo(link.paths, { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.5, ease: 'power2.inOut' }, at)
      .fromTo(link.dot, { attr: { r: 0 } }, { attr: { r: 4 }, duration: 0.3, ease: 'back.out(3)' }, at + 0.45);
    this.cue(tl, at + 0.45, primary, a => a.pop());
  }

  // Bruitage calé sur un instant du décor, joué une seule fois (exemplaire en clair)
  private cue(tl: gsap.core.Timeline, at: number, primary: boolean, play: (a: ApertureAudioService) => void): void {
    if (primary) tl.call(() => this.sfx(play), undefined, at);
  }

  // Coude horizontal (ou vertical) en sortie d'annotation, puis droite jusqu'au point projeté
  private readonly drawLeaders = (): void => {
    if (!this.inView || !this.links.length) return;
    const fb = this.frame().nativeElement.getBoundingClientRect();
    for (const { from, to, paths, dot } of this.links) {
      const a = to.getBoundingClientRect();
      const ax = gsap.utils.clamp(0, fb.width, a.left + a.width / 2 - fb.left);
      const ay = gsap.utils.clamp(0, fb.height, a.top + a.height / 2 - fb.top);
      const b = from.getBoundingClientRect();
      const l = b.left - fb.left, r = b.right - fb.left, t = b.top - fb.top, btm = b.bottom - fb.top;
      let d: string;
      if (ax > r || ax < l) {
        const sx = ax > r ? r : l;
        const sy = (t + btm) / 2;
        d = `M${sx} ${sy}H${sx + (ax > r ? ELBOW : -ELBOW)}L${ax} ${ay}`;
      } else {
        const sx = (l + r) / 2;
        const sy = ay > btm ? btm : t;
        d = `M${sx} ${sy}V${sy + (ay > btm ? ELBOW : -ELBOW)}L${ax} ${ay}`;
      }
      paths.forEach(p => p.setAttribute('d', d));
      dot.setAttribute('cx', String(ax));
      dot.setAttribute('cy', String(ay));
    }
  };

  /* 01 : la salle se monte, la presse descend, lâche la pile, le sujet plie */
  private buildOverload(q: Query, primary: boolean): gsap.core.Timeline {
    const tiles = q('[data-anim="tile"]');
    const slabs = q('[data-anim="slab"]');
    const crusher = q('[data-anim="crusher"]');
    const shadow = q('[data-anim="shadow"]');
    // L'ombre se resserre et fonce à mesure que la presse descend
    const tl = gsap.timeline({
      defaults: { ease: EASE_MECH },
      onUpdate: () => {
        const z = gsap.getProperty(crusher[0], 'z') as number;
        gsap.set(shadow, {
          opacity: gsap.utils.mapRange(520, STUDENT_TOP, 0.15, 0.75, z),
          scale: gsap.utils.mapRange(520, STUDENT_TOP, 1.5, 1.04, z),
        });
      },
    });

    const hang = (z: number) => (i: number) => z - SLAB - (slabs.length - 1 - i) * SLAB;
    const tilt = [-7, 5, -2, 8, -5, 3, -1];
    // Décalages fixes (et non tirés au sort) : la salle et sa loupe doivent rester superposées
    const drift = [[-6, 4], [8, -3], [-3, -9], [5, 7], [-9, 2], [2, -6], [7, 9]];

    gsap.set(q('[data-anim="orbit"]'), { rotationZ: 18 });
    gsap.set(q('[data-anim="cam"]'), { rotationX: 66 });
    gsap.set(tiles, { '--h': '0px' });
    gsap.set(crusher, { z: 520 });
    gsap.set(slabs, { z: hang(520), x: 0, y: 0, rotationZ: 0 });
    gsap.set(q('[data-anim="student"]'), { '--sq': 1 });
    gsap.set(q('[data-anim="h0-call"]'), { opacity: 0, x: -14 });
    gsap.set(q('[data-anim="h0-stamp"]'), { opacity: 0 });
    gsap.set(shadow, { z: 11, opacity: 0, scale: 1.5 });

    // La salle s'assemble : les dalles montent du fond vers l'avant
    tl.to(tiles, { '--h': '10px', duration: 0.6, stagger: { grid: [GRID, GRID], from: 'start', amount: 1 } }, 0)
      .to(q('[data-anim="orbit"]'), { rotationZ: 45, duration: 3.4, ease: 'power2.inOut' }, 0)
      .to(q('[data-anim="cam"]'), { rotationX: 58, duration: 3.4, ease: 'power2.inOut' }, 0)
      .to(q('[data-anim="h0-call"]'), { opacity: 1, x: 0, duration: 0.45 }, 1)

      // La presse descend avec sa charge
      .to(crusher, { z: 300, duration: 1.3, ease: 'power2.inOut' }, 1.1)
      .to(slabs, { z: hang(300), duration: 1.3, ease: 'power2.inOut' }, 1.1);

    // Les pinces s'ouvrent : la pile tombe sur le sujet, de bas en haut
    slabs.forEach((slab, i) => {
      tl.to(slab, {
        z: STUDENT_TOP + i * SLAB,
        x: drift[i][0],
        y: drift[i][1],
        rotationZ: tilt[i],
        duration: 0.42,
        ease: 'power3.in',
      }, 2.55 + i * 0.07);
    });

    // Coup de presse : tout s'écrase, le plancher accuse le choc
    const stackTop = STUDENT_TOP + slabs.length * SLAB;
    tl.to(crusher, { z: stackTop, duration: 0.5, ease: 'power4.in' }, 3.25)
      .to(crusher, { z: stackTop - 20, duration: 0.12, ease: 'power4.in' }, 3.75)
      .to(q('[data-anim="student"]'), { '--sq': 0.8, duration: 0.12, ease: 'power4.in' }, 3.75)
      .to(slabs, { z: (i: number) => STUDENT_TOP * 0.8 + i * (SLAB - 1), duration: 0.12, ease: 'power4.in' }, 3.75)
      .to(q('[data-anim="dolly"]'), { x: 7, y: -4, duration: 0.04, repeat: 7, yoyo: true, ease: 'none' }, 3.87)
      .set(q('[data-anim="dolly"]'), { x: 0, y: 0 }, 4.2)
      .to(tiles, {
        '--h': '34px',
        duration: 0.16,
        ease: 'power2.out',
        repeat: 1,
        yoyo: true,
        stagger: { grid: [GRID, GRID], from: 45, each: 0.05 },
      }, 3.87)
      .fromTo(q('[data-anim="h0-stamp"]'),
        { opacity: 0, scale: 2.6, rotation: -20 },
        { opacity: 1, scale: 1, rotation: -6, duration: 0.34 }, 3.95);

    this.drawLeader(tl, 0, 1.3, primary);

    // Bande-son : dalles qui claquent, vérin, pinces, chute, choc, onde, feuilles, tampon
    for (let k = 0; k < 10; k++) this.cue(tl, 0.08 + k * 0.1, primary, a => a.tick(0.12 + k * 0.012));
    this.cue(tl, 0, primary, a => a.whoosh(2.2, 160, 700, 0.1));
    this.cue(tl, 1.1, primary, a => a.hiss(1.3));
    this.cue(tl, 2.5, primary, a => a.clank());
    slabs.forEach((_, i) => this.cue(tl, 2.97 + i * 0.07, primary, a => a.slap(0.22)));
    this.cue(tl, 3.25, primary, a => a.hiss(0.5, 0.14));
    this.cue(tl, 3.78, primary, a => a.thud());
    this.cue(tl, 3.87, primary, a => { a.rumble(); a.flutter(); });
    this.cue(tl, 3.95, primary, a => a.stamp());
    this.cue(tl, 4.77, primary, a => a.slap(0.16));
    this.cue(tl, 4.83, primary, a => a.slap(0.12));
    this.cue(tl, 5.2, primary, a => a.hiss(1.6, 0.08));

    // Le choc chasse quelques feuilles hors de la pile : arc en l'air, puis à plat sur le sol
    const flight = [[-150, 30, -70], [70, -150, 110], [110, 120, -150]];
    q('[data-anim="sheet"]').forEach((sheet, i) => {
      const [x, y, spin] = flight[i];
      gsap.set(sheet, { x: 0, y: 0, z: stackTop - 20, rotationZ: 0, rotationX: 0 });
      tl.set(sheet.children, { opacity: 1 }, 3.87)
        .to(sheet, { x, y, rotationZ: spin, duration: 0.9, ease: 'power1.out' }, 3.87)
        .to(sheet, { rotationX: 30, duration: 0.45, ease: 'power1.out', yoyo: true, repeat: 1 }, 3.87)
        .to(sheet, { z: stackTop + 60, duration: 0.4, ease: 'power2.out' }, 3.87)
        .to(sheet, { z: 12, duration: 0.5, ease: 'power2.in' }, 4.27);
    });

    // Poussière au ras du sol, en couronne autour du sujet
    const dust = q('[data-anim="dust"]');
    gsap.set(dust, { x: 0, y: 0, z: 12, scale: 0.3, opacity: 0 });
    tl.to(dust, {
      x: (i: number) => Math.cos((i / dust.length) * Math.PI * 2) * (70 + ((i * 37) % 50)),
      y: (i: number) => Math.sin((i / dust.length) * Math.PI * 2) * (70 + ((i * 37) % 50)),
      z: (i: number) => 14 + ((i * 13) % 26),
      scale: 1,
      rotationZ: (i: number) => ((i * 53) % 180) - 90,
      duration: 0.9,
      ease: 'power3.out',
    }, 3.87)
      .to(dust, { opacity: 1, duration: 0.08, ease: 'none' }, 3.87)
      .to(dust, { opacity: 0, duration: 0.5, ease: 'power1.in' }, 4.3);

    tl

      // La presse remonte, la pile reste
      .to(crusher, { z: 520, duration: 1.6, ease: 'power2.inOut' }, 5.2)
      .to(q('[data-anim="cam"]'), { rotationX: 52, duration: 3, ease: 'power1.inOut' }, 5.4)
      .to(q('[data-anim="dolly"]'), { scale: 1.12, duration: 3, ease: 'power1.inOut' }, 5.4);

    return tl;
  }

  /* 02 : tapis, lecture laser, cartes de citation sur le socle */
  private buildEngine(q: Query, primary: boolean): gsap.core.Timeline {
    const cards = q('[data-anim="card"]');
    const BELT_TOP = 32;
    // Décalages d'une carte depuis son départ (dans l'indexeur, x 230) : sortie, bout du tapis, bac
    const EXIT_X = 76;
    const END_X = 164;
    const TRAY = { y: 96, z: 32 };

    gsap.set(q('[data-anim="orbit"]'), { rotationZ: 70 });
    gsap.set(q('[data-anim="cam"]'), { rotationX: 62 });

    // Mécanique en boucle : les pages apparaissent en bout de tapis et filent dans l'indexeur
    gsap.fromTo(q('[data-anim="belt"]'), { backgroundPositionX: '0px' }, { backgroundPositionX: '40px', duration: 0.5, ease: 'none', repeat: -1 });
    q('[data-anim="feed"]').forEach((p, i, all) => {
      const loop = gsap.timeline({ repeat: -1 })
        .fromTo(p, { x: 0, z: BELT_TOP }, { x: 210, duration: 3.2, ease: 'none' }, 0)
        .fromTo(p.children, { opacity: 0 }, { opacity: 1, duration: 0.35, ease: 'none' }, 0);
      if (primary) loop.call(() => this.playing() && this.sfx(a => a.blip()), undefined, 1.35);
      loop.totalTime((i * 3.2) / all.length);
    });
    gsap.fromTo(q('[data-anim="laser"]'), { z: 34 }, { z: 86, duration: 0.9, ease: 'power1.inOut', repeat: -1, yoyo: true });
    gsap.fromTo(q('[data-anim="sheetlight"] > i'), { opacity: 0.55 }, { opacity: 1, duration: 0.45, ease: 'sine.inOut', repeat: -1, yoyo: true });
    gsap.to(q('[data-anim="lamp"] .t'), { backgroundColor: '#FFFFFF', duration: 0.3, ease: 'steps(1)', repeat: -1, yoyo: true });
    gsap.fromTo(q('[data-anim="gauge"]'), { scaleX: 0.2 }, {
      scaleX: 'random(0.3, 1)', duration: 0.35, ease: 'steps(3)', repeat: -1, repeatRefresh: true,
    });

    const tl = gsap.timeline({ defaults: { ease: EASE_MECH } });

    // Tracés de plan au sol : stroke-dashoffset
    const paths = q('[data-anim="bp"]') as unknown as SVGPathElement[];
    paths.forEach(p => {
      const len = p.getTotalLength();
      gsap.set(p, { strokeDasharray: len, strokeDashoffset: len });
    });
    gsap.set(q('[data-anim="bp-text"]'), { opacity: 0 });
    gsap.set(q('[data-anim="h1-call"]'), { opacity: 0, y: 10 });
    gsap.set(cards, { x: 0, y: 0, z: BELT_TOP, rotationZ: 0, opacity: 1 });

    tl.to(q('[data-anim="orbit"]'), { rotationZ: 32, duration: 3.6, ease: 'power2.inOut' }, 0)
      .to(q('[data-anim="cam"]'), { rotationX: 56, duration: 3.6, ease: 'power2.inOut' }, 0)
      .to(paths, { strokeDashoffset: 0, duration: 0.8, stagger: 0.3, ease: 'power2.inOut' }, 0.4)
      .to(q('[data-anim="bp-text"]'), { opacity: 1, duration: 0.3, stagger: 0.3 }, 1.4)
      .to(q('[data-anim="h1-call"]'), { opacity: 1, y: 0, duration: 0.4, stagger: 0.5 }, 1);

    [0, 1, 2].forEach(i => this.drawLeader(tl, i, 1.35 + i * 0.5, primary));

    // Bande-son : caméra, plans qui se tracent
    this.cue(tl, 0, primary, a => a.whoosh(2.4, 200, 900, 0.09));
    for (let k = 0; k < 5; k++) this.cue(tl, 0.4 + k * 0.3, primary, a => a.print(4, 0.04));

    // Chaque carte sort de l'indexeur (qui accuse le coup), file au bout du tapis,
    // puis glisse dans le bac et se pose sur la pile
    const machine = q('[data-anim="machine"]');
    cards.forEach((card, i) => {
      const at = 2.2 + i * 1.5;
      tl.fromTo(machine, { '--z': '10px' }, { '--z': '6px', duration: 0.08, ease: 'power2.in', yoyo: true, repeat: 1 }, at - 0.1)
        .to(card, { x: EXIT_X, duration: 0.35, ease: 'power2.out' }, at)
        .to(card, { x: END_X, duration: 0.55, ease: 'none' }, at + 0.35)
        .to(card, { y: TRAY.y, duration: 0.45, ease: 'power2.inOut' }, at + 0.9)
        .to(card, { z: BELT_TOP + 26, duration: 0.22, ease: 'power2.out' }, at + 0.9)
        .to(card, { z: TRAY.z + i * 6, rotationZ: (i % 2 ? 4 : -3), duration: 0.23, ease: 'power3.in' }, at + 1.12);
      // l'indexeur cogne, la carte glisse, saute et se pose dans le bac
      this.cue(tl, at - 0.1, primary, a => { a.relay(); a.stamp(); });
      this.cue(tl, at + 0.9, primary, a => a.whoosh(0.22, 1200, 2600, 0.05));
      this.cue(tl, at + 1.35, primary, a => a.slap(0.2));
    });

    tl.to(q('[data-anim="dolly"]'), { scale: 1.08, duration: 4, ease: 'power1.inOut' }, 5);

    return tl;
  }

  /* 03 : le plancher ondule, les parois se dressent, la démonstration se pose */
  private buildDirective(q: Query, primary: boolean): gsap.core.Timeline {
    const tiles = q('[data-anim="tile"]');
    const vp = this.viewport().nativeElement;
    // même seuil que la feuille de style : en dessous, les cartes passent sous la salle
    const wide = matchMedia('(min-width: 821px)').matches;
    // Sur grand écran la salle s'efface à gauche pour laisser les cartes à droite
    const shift = wide ? (-0.29 * vp.clientWidth) / this.fit : 0;
    const pedestal = [27, 28, 35, 36];

    gsap.set(q('[data-anim="orbit"]'), { rotationZ: 20 });
    gsap.set(q('[data-anim="panel-n"]'), { rotationX: 90, transformOrigin: '50% 100% 0' });
    gsap.set(q('[data-anim="panel-w"]'), { rotationY: -90, transformOrigin: '100% 50% 0' });
    gsap.set(q('[data-anim="student2"]'), { z: -120 });
    gsap.set(q('[data-anim="halo"]'), { z: 40, opacity: 0, rotationZ: 0 });
    gsap.set(q('[data-anim="reveal"]'), { clipPath: 'inset(0% 0% 100% 0%)' });

    const tl = gsap.timeline({ defaults: { ease: EASE_MECH } });

    tl.to(q('[data-anim="orbit"]'), { rotationZ: 45, duration: 2.4, ease: 'power2.inOut' }, 0)
      .to(q('[data-anim="cam"]'), { rotationX: 60, duration: 2.4, ease: 'power2.inOut' }, 0)
      .to(q('[data-anim="dolly"]'), { x: shift, scale: wide ? 0.86 : 0.9, duration: 1.6, ease: 'power3.inOut' }, 0.9)

      // Onde dans le plancher, depuis le centre
      .to(tiles, {
        '--h': '42px',
        duration: 0.3,
        ease: 'power2.out',
        repeat: 1,
        yoyo: true,
        stagger: { grid: [GRID, GRID], from: 'center', each: 0.07 },
      }, 0.1)

      // Les parois basculent une à une, comme des volets de salle d'essai
      .to(q('[data-anim="panel-n"]'), { rotationX: 0, duration: 0.6, stagger: 0.12, ease: 'back.out(1.4)' }, 0.6)
      .to(q('[data-anim="panel-w"]'), { rotationY: 0, duration: 0.6, stagger: 0.12, ease: 'back.out(1.4)' }, 0.8)

      // Le socle monte avec le sujet
      .to(pedestal.map(i => tiles[i]), { '--h': '40px', duration: 0.6 }, 1.6)
      .to(q('[data-anim="student2"]'), { z: 30, duration: 0.7 }, 1.6)
      .to(q('[data-anim="halo"]'), { opacity: 1, z: 210, duration: 0.6 }, 2.2)
      .to(q('[data-anim="beam"] > i'), { opacity: 1, duration: 0.4, ease: 'power1.out' }, 2.4)
      .to(q('[data-anim="halo"]'), { rotationZ: 360, duration: 6, ease: 'none', repeat: -1 }, 2.2)
      .to(q('[data-anim="halo"]'), { z: 222, duration: 1.4, ease: 'sine.inOut', yoyo: true, repeat: -1 }, 2.8)

      .to(q('[data-anim="reveal"]'), { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.6, stagger: 0.2 }, 1.8);

    // La carte qui flotte dans la salle est reliée à la citation de la réponse
    this.drawLeader(tl, 0, 2.7, primary);

    // Bande-son : onde du plancher, parois qui claquent, vérin du socle, carillon de la source
    this.cue(tl, 0, primary, a => a.whoosh(1.6, 220, 1100, 0.1));
    this.cue(tl, 0.1, primary, a => a.rumble(0.9));
    for (let k = 0; k < 4; k++) this.cue(tl, 1.05 + k * 0.12, primary, a => a.clank(0.16));
    for (let k = 0; k < 4; k++) this.cue(tl, 1.25 + k * 0.12, primary, a => a.clank(0.12));
    this.cue(tl, 1.6, primary, a => a.hiss(0.7, 0.12));
    this.cue(tl, 1.8, primary, a => a.print(9, 0.06));
    this.cue(tl, 2.3, primary, a => a.chime());
    this.cue(tl, 2.4, primary, a => a.whoosh(0.9, 2000, 5200, 0.05));

    return tl;
  }

}

// Animations racines (pas les enfants d'une timeline), sans les gsap.set instantanés
function topLevel(data: unknown[]): gsap.core.Animation[] {
  return data.filter((a): a is gsap.core.Animation =>
    a instanceof gsap.core.Animation && a.parent === gsap.globalTimeline && a.totalDuration() > 0);
}
