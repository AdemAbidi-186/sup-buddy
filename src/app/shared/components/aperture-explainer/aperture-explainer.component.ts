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
import { RouterLink } from '@angular/router';
import { gsap } from 'gsap';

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
    body: "La réponse cite la page exacte, puis Sup'Buddy en tire un QCM sur le même passage. Répondez au QCM ci-dessus pour essayer.",
    duration: 9,
    telemetry: [['Temps de réponse', '1,8 s'], ['Citation', 'p. 12'], ['QCM générés', '1']],
  },
];

interface QcmOption {
  key: string;
  label: string;
}

type Query = (sel: string) => HTMLElement[];

@Component({
  selector: 'app-aperture-explainer',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './aperture-explainer.component.html',
  styleUrl: './aperture-explainer.component.scss',
})
export class ApertureExplainerComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  private readonly frame = viewChild.required<ElementRef<HTMLElement>>('frame');
  private readonly viewport = viewChild.required<ElementRef<HTMLElement>>('viewport');
  private readonly rig = viewChild.required<ElementRef<HTMLElement>>('rig');
  private readonly shutter = viewChild.required<ElementRef<HTMLElement>>('shutter');
  private readonly qcmStamp = viewChild.required<ElementRef<HTMLElement>>('qcmStamp');

  readonly stages = STAGES;

  /* Décor */
  readonly tiles = Array.from({ length: GRID * GRID }, (_, i) => ({ x: (i % GRID) * TILE, y: Math.floor(i / GRID) * TILE }));
  readonly slabs = [0, 1, 2, 3, 4, 5, 6];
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
    { key: 'A', label: '25 %' },
    { key: 'B', label: '50 %' },
    { key: 'C', label: '67 %' },
    { key: 'D', label: '100 %' },
  ];
  private readonly correctIndex = 1;
  readonly picked = signal<number | null>(null);
  readonly isCorrect = computed(() => this.picked() === this.correctIndex);
  readonly excerptOpen = signal(false);

  private readonly ready = signal(false);
  private reducedMotion = false;
  private fit = 1;
  private root?: gsap.Context;
  private scene?: gsap.Context;
  private timer?: gsap.core.Tween;
  private readonly clockProxy = { t: 0 };
  private firstRun = true;
  private look?: { pitch: (v: number) => void; yaw: (v: number) => void };

  constructor() {
    afterNextRender(() => {
      this.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (this.reducedMotion) this.playing.set(false);

      // La scène est dessinée à taille fixe puis ramenée à la largeur du cadre
      const vp = this.viewport().nativeElement;
      const rig = this.rig().nativeElement;
      const resize = () => {
        this.fit = Math.min(vp.clientWidth / RIG_W, vp.clientHeight / RIG_H);
        rig.style.setProperty('--fit', String(this.fit));
      };
      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(vp);
      this.destroyRef.onDestroy(() => ro.disconnect());

      this.root = gsap.context(() => {
        if (this.reducedMotion || !matchMedia('(pointer: fine)').matches) return;
        const q = gsap.utils.selector(vp);
        this.look = {
          pitch: gsap.quickTo(q('[data-anim="pitch"]'), 'rotationX', { duration: 0.9, ease: 'power3' }),
          yaw: gsap.quickTo(q('[data-anim="yaw"]'), 'rotationZ', { duration: 0.9, ease: 'power3' }),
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
      const on = this.playing();
      if (!this.ready()) return;
      untracked(() => {
        if (on) this.resumeAll();
        else this.pauseAll();
      });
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
    this.playing.update(p => !p);
  }

  onKey(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;
    if (target.closest('.qcm, .qa')) return;
    if (event.key === 'ArrowRight') { event.preventDefault(); this.next(); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); this.prev(); }
  }

  // La souris fait légèrement tourner la salle autour de son axe
  onPointer(event: PointerEvent | null): void {
    if (!this.look) return;
    if (!event) {
      this.look.pitch(0);
      this.look.yaw(0);
      return;
    }
    const box = this.viewport().nativeElement.getBoundingClientRect();
    const nx = (event.clientX - box.left) / box.width - 0.5;
    const ny = (event.clientY - box.top) / box.height - 0.5;
    this.look.yaw(nx * 16);
    this.look.pitch(-ny * 8);
  }

  pick(i: number): void {
    if (this.picked() !== null) return;
    this.picked.set(i);
    this.playing.set(false);
    this.root?.add(() => {
      gsap.fromTo(this.qcmStamp().nativeElement,
        { scale: 2.4, rotation: -16, opacity: 0 },
        { scale: 1, rotation: -6, opacity: 1, duration: this.reducedMotion ? 0 : 0.34, ease: EASE_MECH });
    });
  }

  resetQcm(): void {
    this.picked.set(null);
    gsap.set(this.qcmStamp().nativeElement, { opacity: 0 });
  }

  toggleExcerpt(): void {
    this.excerptOpen.update(o => !o);
    this.playing.set(false);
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

    // Volet de projection : il couvre, on change de décor, il découvre
    const shutter = this.shutter().nativeElement;
    this.root?.add(() => {
      gsap.timeline()
        .fromTo(shutter, { x: 0, xPercent: -101 }, { xPercent: 0, duration: 0.32, ease: 'power3.in' })
        .add(swap)
        .to(shutter, { xPercent: 101, duration: 0.42, ease: EASE_MECH, delay: 0.12 });
    });
  }

  private playScene(s: Stage): void {
    this.scene?.revert();
    const frame = this.frame().nativeElement;
    const q = gsap.utils.selector(frame) as Query;

    this.scene = gsap.context(() => {
      this.setCamera(q);
      const builders = [() => this.buildOverload(q), () => this.buildEngine(q), () => this.buildDirective(q)];
      builders[s]();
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

    if (!this.playing()) this.pauseAll();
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
    const data = (this.scene as unknown as { data: unknown[] } | undefined)?.data ?? [];
    return data.filter((a): a is gsap.core.Animation =>
      a instanceof gsap.core.Animation && a.parent === gsap.globalTimeline);
  }

  private pauseAll(): void {
    this.timer?.pause();
    this.sceneTweens().forEach(t => t.pause());
  }

  private resumeAll(): void {
    this.timer?.resume();
    this.sceneTweens().forEach(t => t.resume());
  }

  /* Caméra isométrique de départ, reprise par chaque décor */
  private setCamera(q: Query): void {
    gsap.set(q('[data-anim="dolly"]'), { x: 0, y: 0, scale: 1 });
    gsap.set(q('[data-anim="cam"]'), { rotationX: 58 });
    gsap.set(q('[data-anim="orbit"]'), { rotationZ: 45 });
    gsap.set(q('[data-anim="tile"]'), { '--h': '10px' });
  }

  /* 01 : la salle se monte, la presse descend, lâche la pile, le sujet plie */
  private buildOverload(q: Query): gsap.core.Timeline {
    const tiles = q('[data-anim="tile"]');
    const slabs = q('[data-anim="slab"]');
    const crusher = q('[data-anim="crusher"]');
    const tl = gsap.timeline({ defaults: { ease: EASE_MECH } });

    const hang = (z: number) => (i: number) => z - SLAB - (slabs.length - 1 - i) * SLAB;
    const tilt = [-7, 5, -2, 8, -5, 3, -1];

    gsap.set(q('[data-anim="orbit"]'), { rotationZ: 18 });
    gsap.set(q('[data-anim="cam"]'), { rotationX: 66 });
    gsap.set(tiles, { '--h': '0px' });
    gsap.set(crusher, { z: 520 });
    gsap.set(slabs, { z: hang(520), x: 0, y: 0, rotationZ: 0 });
    gsap.set(q('[data-anim="student"]'), { '--sq': 1 });
    gsap.set(q('[data-anim="h0-call"]'), { opacity: 0, x: -14 });
    gsap.set(q('[data-anim="h0-stamp"]'), { opacity: 0 });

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
        x: gsap.utils.random(-10, 10, 1),
        y: gsap.utils.random(-10, 10, 1),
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
        { opacity: 1, scale: 1, rotation: -6, duration: 0.34 }, 3.95)

      // La presse remonte, la pile reste
      .to(crusher, { z: 520, duration: 1.6, ease: 'power2.inOut' }, 5.2)
      .to(q('[data-anim="cam"]'), { rotationX: 52, duration: 3, ease: 'power1.inOut' }, 5.4)
      .to(q('[data-anim="dolly"]'), { scale: 1.12, duration: 3, ease: 'power1.inOut' }, 5.4);

    return tl;
  }

  /* 02 : tapis, lecture laser, cartes de citation sur le socle */
  private buildEngine(q: Query): gsap.core.Timeline {
    const cards = q('[data-anim="card"]');
    const BELT_TOP = 32;
    const RACK = { x: 380, y: 340, z: 36 };

    gsap.set(q('[data-anim="orbit"]'), { rotationZ: 70 });
    gsap.set(q('[data-anim="cam"]'), { rotationX: 62 });

    // Mécanique en boucle
    gsap.fromTo(q('[data-anim="belt"]'), { backgroundPositionX: '0px' }, { backgroundPositionX: '-40px', duration: 0.5, ease: 'none', repeat: -1 });
    q('[data-anim="feed"]').forEach((p, i, all) => {
      const t = gsap.fromTo(p, { x: 0, z: BELT_TOP }, { x: 210, duration: 3.2, ease: 'none', repeat: -1 });
      t.totalTime((i * 3.2) / all.length);
    });
    gsap.fromTo(q('[data-anim="laser"]'), { z: 36 }, { z: 110, duration: 0.9, ease: 'power1.inOut', repeat: -1, yoyo: true });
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

    // Chaque carte sort de l'indexeur, file sur le tapis puis monte se ranger sur le socle
    cards.forEach((card, i) => {
      const at = 2.2 + i * 1.5;
      tl.to(card, { x: 110, duration: 0.6, ease: 'power2.out' }, at)
        .to(card, {
          x: RACK.x - 230,
          y: RACK.y - 217 + 8,
          z: RACK.z + i * 7 + 60,
          rotationZ: -90,
          duration: 0.55,
          ease: 'power3.inOut',
        }, at + 0.6)
        .to(card, { z: RACK.z + i * 7, duration: 0.22, ease: 'power4.in' }, at + 1.15);
    });

    tl.to(q('[data-anim="dolly"]'), { scale: 1.08, duration: 4, ease: 'power1.inOut' }, 5);

    return tl;
  }

  /* 03 : le plancher ondule, les parois se dressent, la démonstration se pose */
  private buildDirective(q: Query): gsap.core.Timeline {
    const tiles = q('[data-anim="tile"]');
    const vp = this.viewport().nativeElement;
    // même seuil que la feuille de style : en dessous, les cartes passent sous la salle
    const wide = matchMedia('(min-width: 821px)').matches;
    // Sur grand écran la salle s'efface à gauche pour laisser les cartes à droite
    const shift = wide ? (-0.27 * vp.clientWidth) / this.fit : 0;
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
      .to(q('[data-anim="halo"]'), { opacity: 1, z: 150, duration: 0.6 }, 2.2)
      .to(q('[data-anim="halo"]'), { rotationZ: 360, duration: 6, ease: 'none', repeat: -1 }, 2.2)

      .to(q('[data-anim="reveal"]'), { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.6, stagger: 0.2 }, 1.8);

    return tl;
  }

}
