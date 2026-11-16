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
 * Film d'orientation en trois temps, façon film d'instruction des années 50 :
 * 01 la pile qui écrase, 02 la machine qui indexe, 03 la réponse citée + le QCM.
 * Les signaux pilotent l'état ; GSAP ne fait que jouer les décors.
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
    duration: 7,
    telemetry: [['Temps de réponse', '1,8 s'], ['Citation', 'p. 12'], ['QCM générés', '1']],
  },
];

interface QcmOption {
  key: string;
  label: string;
}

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
  private readonly shutter = viewChild.required<ElementRef<HTMLElement>>('shutter');
  private readonly qcmStamp = viewChild.required<ElementRef<HTMLElement>>('qcmStamp');

  readonly stages = STAGES;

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
  private root?: gsap.Context;
  private scene?: gsap.Context;
  private timer?: gsap.core.Tween;
  private readonly clockProxy = { t: 0 };
  private firstRun = true;

  constructor() {
    afterNextRender(() => {
      this.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (this.reducedMotion) this.playing.set(false);
      this.root = gsap.context(() => {}, this.host.nativeElement);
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
    const el = this.frame().nativeElement.querySelector<HTMLElement>(`[data-stage="${s}"]`)!;
    const q = gsap.utils.selector(el);

    this.scene = gsap.context(() => {
      const builders = [() => this.buildOverload(q), () => this.buildEngine(q), () => this.buildDirective(q)];
      builders[s]();
    }, el);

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

  // getTweens() existe à l'exécution mais n'est pas dans les typages de gsap.Context
  private sceneTweens(): gsap.core.Animation[] {
    const ctx = this.scene as unknown as { getTweens(): gsap.core.Animation[] } | undefined;
    return ctx?.getTweens() ?? [];
  }

  private pauseAll(): void {
    this.timer?.pause();
    this.sceneTweens().forEach(t => t.pause());
  }

  private resumeAll(): void {
    this.timer?.resume();
    this.sceneTweens().forEach(t => t.resume());
  }

  /* 01 : la presse descend, lâche la pile, le sujet plie */
  private buildOverload(q: (sel: string) => Element[]): gsap.core.Timeline {
    const DROP = 92;
    const pdfs = q('[data-anim="pdf"]') as SVGGElement[];
    const plateBottom = 96;

    const tl = gsap.timeline({ defaults: { ease: EASE_MECH } });

    gsap.set(q('[data-anim="crusher"], [data-anim="load"]'), { y: 0 });
    pdfs.forEach((p, i) => {
      const box = p.getBBox();
      gsap.set(p, {
        x: 450 + (i % 2 ? 6 : -6) - box.x,
        y: plateBottom + i * 4 - box.y,
        rotation: (i % 3) - 1,
        transformOrigin: '50% 50%',
      });
    });
    gsap.set(q('[data-anim="arm-l"]'), { rotation: 0, svgOrigin: '468 358' });
    gsap.set(q('[data-anim="arm-r"]'), { rotation: 0, svgOrigin: '492 358' });
    gsap.set(q('[data-anim="student"]'), { scaleY: 1, transformOrigin: '50% 100%' });
    gsap.set(q('[data-anim="stamp"]'), { opacity: 0 });
    gsap.set(q('[data-anim="leader"]'), { scaleX: 0, transformOrigin: '100% 50%' });
    gsap.set(q('[data-anim="label"]'), { opacity: 0, x: -12 });

    tl.to(q('[data-anim="leader"]'), { scaleX: 1, duration: 0.5 }, 0.2)
      .to(q('[data-anim="label"]'), { opacity: 1, x: 0, duration: 0.4 }, 0.45)
      .to(q('[data-anim="crusher"], [data-anim="load"]'), { y: DROP, duration: 1, ease: 'power2.inOut' }, 0.6)
      .to(q('[data-anim="clamp"]'), { scaleX: 0, transformOrigin: '50% 0%', duration: 0.15, ease: 'power4.in' }, 1.7);

    pdfs.forEach((p, i) => {
      const r = Number(p.dataset['r'] ?? 0);
      tl.to(p, { x: 0, y: -DROP, rotation: r, duration: 0.5, ease: 'power3.in' }, 1.8 + i * 0.07);
    });

    tl.to(q('[data-anim="arm-l"]'), { rotation: 131, duration: 0.22, ease: 'power4.out' }, 1.95)
      .to(q('[data-anim="arm-r"]'), { rotation: -131, duration: 0.22, ease: 'power4.out' }, 1.95)
      .to(q('[data-anim="crusher"]'), { y: DROP + 64, duration: 0.18, ease: 'power4.in' }, 2.65)
      .to(q('[data-anim="student"]'), { scaleY: 0.84, duration: 0.12, ease: 'power4.in' }, 2.72)
      .to(q('[data-anim="shake"]'), { x: 5, duration: 0.04, repeat: 5, yoyo: true, ease: 'none' }, 2.83)
      .set(q('[data-anim="shake"]'), { x: 0 }, 3.05)
      .fromTo(q('[data-anim="stamp"]'),
        { opacity: 0, scale: 2.4, rotation: -18, transformOrigin: '50% 50%' },
        { opacity: 1, scale: 1, rotation: 0, duration: 0.32 }, 2.95)
      .to(q('[data-anim="crusher"]'), { y: 0, duration: 1.4, ease: 'power2.inOut' }, 3.7)
      .to(q('[data-anim="clamp"]'), { scaleX: 1, duration: 0.2 }, 4.9);

    return tl;
  }

  /* 02 : tapis, lecture des pages, cartes de citation estampées */
  private buildEngine(q: (sel: string) => Element[]): gsap.core.Timeline {
    const ROW = 54;

    gsap.to(q('[data-anim="roller"]'), { rotation: 360, transformOrigin: '50% 50%', duration: 1.6, ease: 'none', repeat: -1 });
    gsap.to(q('[data-anim="gear-a"]'), { rotation: 360, transformOrigin: '50% 50%', duration: 4, ease: 'none', repeat: -1 });
    gsap.to(q('[data-anim="gear-b"]'), { rotation: -360, transformOrigin: '50% 50%', duration: 2.6, ease: 'none', repeat: -1 });
    gsap.fromTo(q('[data-anim="belt"]'), { strokeDashoffset: 0 }, { strokeDashoffset: -28, duration: 0.5, ease: 'none', repeat: -1 });
    gsap.fromTo(q('[data-anim="scanbar"]'), { y: 0 }, { y: 112, duration: 1.1, ease: 'power1.inOut', repeat: -1, yoyo: true });
    gsap.to(q('[data-anim="needle"]'), {
      rotation: 'random(20, 70)', svgOrigin: '440 136', duration: 0.35, ease: 'steps(3)', repeat: -1, repeatRefresh: true,
    });
    (q('[data-anim="feed"]') as SVGGElement[]).forEach((p, i, all) => {
      const t = gsap.fromTo(p, { x: 0 }, { x: 396, duration: 4.2, ease: 'none', repeat: -1 });
      t.totalTime((i * 4.2) / all.length);
    });

    const tl = gsap.timeline({ defaults: { ease: EASE_MECH } });

    // Tracés de plan et lignes de texte : stroke-dashoffset
    const draw = (sel: string) => {
      const paths = q(sel) as SVGGeometryElement[];
      paths.forEach(p => {
        const len = p.getTotalLength();
        gsap.set(p, { strokeDasharray: len, strokeDashoffset: len });
      });
      return paths;
    };
    const leaders = draw('[data-anim="blueprint"]');
    const lines = draw('[data-anim="text-line"]');
    gsap.set(q('[data-anim="callout"]'), { opacity: 0, x: -8 });
    gsap.set(q('[data-anim="hl"]'), { scaleX: 0, transformOrigin: '0% 50%' });

    const cards = q('[data-anim="card"]');
    cards.forEach((c, i) => gsap.set(c, { x: -270, y: (cards.length - 1 - i) * ROW }));
    gsap.set(q('[data-anim="blade"]'), { y: 0 });

    tl.to(lines, { strokeDashoffset: 0, duration: 0.35, stagger: 0.18, ease: 'power1.inOut' }, 0.2)
      .to(q('[data-anim="hl"]'), { scaleX: 1, duration: 0.4 }, 1.1)
      .to(leaders, { strokeDashoffset: 0, duration: 0.6, stagger: 0.35, ease: 'power2.inOut' }, 0.5)
      .to(q('[data-anim="callout"]'), { opacity: 1, x: 0, duration: 0.35, stagger: 0.35 }, 0.95);

    cards.forEach((card, i) => {
      const at = 2.4 + i * 1.5;
      tl.to(q('[data-anim="blade"]'), { y: 44, duration: 0.14, ease: 'power4.in' }, at)
        .to(q('[data-anim="blade"]'), { y: 0, duration: 0.3 }, at + 0.2);
      if (i > 0) tl.to(cards.slice(0, i), { y: `-=${ROW}`, duration: 0.3, ease: 'power3.inOut' }, at);
      tl.to(card, { x: 0, duration: 0.5, ease: 'power4.out' }, at + 0.16)
        .fromTo(card, { scaleY: 0.86, transformOrigin: '50% 100%' }, { scaleY: 1, duration: 0.25 }, at + 0.6);
    });

    return tl;
  }

  /* 03 : les parois se replient, la démonstration apparaît */
  private buildDirective(q: (sel: string) => Element[]): gsap.core.Timeline {
    const panels = q('[data-anim="panel"]') as SVGGElement[];
    const order = [[2, 3], [1, 4], [0, 5]];
    const tl = gsap.timeline({ defaults: { ease: EASE_MECH } });

    gsap.set(panels, { scaleX: 1, y: 0 });
    gsap.set(q('[data-anim="reveal"]'), { clipPath: 'inset(0% 0% 100% 0%)' });
    gsap.set(q('[data-anim="figure"]'), { y: 40, opacity: 0 });

    // Déverrouillage : chaque paroi descend d'un cran, puis se replie vers l'extérieur
    tl.to(panels, { y: 10, duration: 0.12, stagger: 0.03, ease: 'power2.in' }, 0.15);
    order.forEach((pair, step) => {
      pair.forEach(i => {
        const left = i < 3;
        tl.to(panels[i], {
          scaleX: 0,
          transformOrigin: left ? '0% 50%' : '100% 50%',
          duration: 0.55,
          ease: 'power3.inOut',
        }, 0.5 + step * 0.16);
      });
    });
    tl.to(q('[data-anim="reveal"]'), { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.6, stagger: 0.18 }, 1.15)
      .to(q('[data-anim="figure"]'), { y: 0, opacity: 1, duration: 0.45 }, 1.5);

    return tl;
  }

}
