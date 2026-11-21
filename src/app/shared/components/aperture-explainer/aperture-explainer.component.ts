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
import {
  EASE_MECH, GRID, LEADERS, LENS_R, PEEK_R, PROGRESS_STEPS, QUERIES, QcmOption, Query, RIG_H, RIG_W, STAGES, Stage, TILE,
} from './explainer.data';
import { Link, leaderGeometry } from './explainer.leaders';
import { buildDirective, buildEngine, buildOverload, setCamera, topLevel } from './explainer.scenes';

/*
 * Film d'orientation en trois temps, tourné dans une salle d'essai en volume :
 * 01 la presse lâche la pile, 02 le tapis nourrit l'indexeur, 03 les parois se dressent
 * et la réponse citée + le QCM se posent devant la salle.
 * Les signaux pilotent l'état ; GSAP ne fait que jouer les décors (transforms CSS 3D).
 */

@Component({
  selector: 'app-aperture-explainer',
  standalone: true,
  imports: [RouterLink, NgTemplateOutlet],
  templateUrl: './aperture-explainer.component.html',
  styleUrls: ['./aperture-explainer.component.scss', './explainer-xray.scss', './explainer-reader.scss'],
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
        if (this.reducedMotion) return;
        const q = gsap.utils.selector(vp);
        const lens = this.lens().nativeElement;
        const ring = this.lensRing().nativeElement;
        const fine = matchMedia('(pointer: fine)').matches;
        const still = () => undefined;
        gsap.set([lens, ring], { '--lr': 0 });
        this.look = {
          // la salle ne suit que la souris ; au doigt, seule la loupe répond
          pitch: fine ? gsap.quickTo(q('[data-anim="pitch"]'), 'rotationX', { duration: 0.9, ease: 'power3' }) : still,
          yaw: fine ? gsap.quickTo(q('[data-anim="yaw"]'), 'rotationZ', { duration: 0.9, ease: 'power3' }) : still,
          lx: gsap.quickSetter([lens, ring], '--lx', 'px') as (v: number) => void,
          ly: gsap.quickSetter([lens, ring], '--ly', 'px') as (v: number) => void,
          radius: gsap.quickTo([lens, ring], '--lr', { duration: 0.35, ease: 'back.out(1.6)' }),
        };

        // Sur écran tactile, un appui long ouvre la loupe sous le doigt (salle et QCM)
        this.holdToPeek(vp, (x, y) => this.lensAt(x, y), () => this.lensClose());
        this.holdToPeek(this.peekWrap().nativeElement, (x, y) => this.peekAt(x, y), () => this.peekClose());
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
  // (le doigt passe par l'appui long, voir holdToPeek)
  onPointer(event: PointerEvent): void {
    if (!this.look || event.pointerType === 'touch') return;
    if (event.type === 'pointerleave') {
      this.look.pitch(0);
      this.look.yaw(0);
      this.lensClose();
      return;
    }
    const box = this.viewport().nativeElement.getBoundingClientRect();
    this.look.yaw(((event.clientX - box.left) / box.width - 0.5) * 16);
    this.look.pitch(-((event.clientY - box.top) / box.height - 0.5) * 8);
    this.lensAt(event.clientX, event.clientY);
  }

  private lensAt(clientX: number, clientY: number): void {
    if (!this.look) return;
    const box = this.viewport().nativeElement.getBoundingClientRect();
    this.look.lx(clientX - box.left);
    this.look.ly(clientY - box.top);
    if (!this.hovering()) {
      this.hovering.set(true);
      this.look.radius(LENS_R);
      if (!this.xray()) this.audio.whoosh(0.25, 1800, 4200, 0.06);
    }
  }

  private lensClose(): void {
    this.look?.radius(0);
    this.hovering.set(false);
  }

  /*
   * Appui long au doigt : après 350 ms sans bouger, la loupe s'ouvre sous le doigt,
   * le suit sans faire défiler la page, et se referme au lâcher. Le clic qui suit
   * le lâcher est avalé (sinon l'appui long sur le QCM cocherait une réponse).
   */
  private holdToPeek(el: HTMLElement, at: (x: number, y: number) => void, close: () => void): void {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let active = false;
    let swallow = false;
    let start = { x: 0, y: 0 };
    const end = () => {
      clearTimeout(timer);
      if (!active) return;
      active = false;
      swallow = true;
      setTimeout(() => (swallow = false), 400);
      close();
    };
    const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions) => {
      el.addEventListener(type, fn, opts);
      this.destroyRef.onDestroy(() => el.removeEventListener(type, fn, opts));
    };

    on('pointerdown', e => {
      if (e.pointerType !== 'touch') return;
      start = { x: e.clientX, y: e.clientY };
      timer = setTimeout(() => {
        active = true;
        at(start.x, start.y);
      }, 350);
    });
    on('pointermove', e => {
      if (e.pointerType !== 'touch') return;
      if (active) at(e.clientX, e.clientY);
      else if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) clearTimeout(timer);
    });
    on('pointerup', end);
    on('pointercancel', end);
    on('touchmove', e => active && e.preventDefault(), { passive: false });
    on('contextmenu', e => active && e.preventDefault());
    on('click', e => {
      if (!swallow) return;
      e.preventDefault();
      e.stopPropagation();
    }, { capture: true });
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
  peek(event: PointerEvent): void {
    if (event.pointerType === 'touch') return;
    if (event.type === 'pointerleave') this.peekClose();
    else this.peekAt(event.clientX, event.clientY);
  }

  private peekClose(): void {
    gsap.to(this.peekWrap().nativeElement, { '--qr': 0, duration: 0.25, ease: 'power2.in', overwrite: 'auto' });
  }

  private peekAt(clientX: number, clientY: number): void {
    if (!this.look || this.picked() !== null) return;
    const wrap = this.peekWrap().nativeElement;
    const box = wrap.getBoundingClientRect();
    gsap.set(wrap, { '--qx': `${clientX - box.left}px`, '--qy': `${clientY - box.top}px` });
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
    const builders = [buildOverload, buildEngine, buildDirective];
    const viewportWidth = this.viewport().nativeElement.clientWidth;

    this.scene = gsap.context(self => {
      const recorded = (self as unknown as { data: unknown[] }).data;
      rigs.forEach((rig, k) => {
        const primary = k === 0;
        const from = recorded.length;
        const q: Query = sel => [...Array.from(rig.querySelectorAll<HTMLElement>(sel)), ...(primary ? outside(sel) : [])];
        setCamera(q);
        builders[s]({
          q,
          cue: (tl, at, play) => primary && this.cue(tl, at, play),
          leader: (tl, i, at) => primary && this.drawLeader(tl, i, at),
          viewportWidth,
          fit: this.fit,
        });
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


  /* Ligne de rappel n° i : elle part de l'annotation et se trace jusqu'à son accroche */
  private drawLeader(tl: gsap.core.Timeline, i: number, at: number): void {
    const link = this.links[i];
    if (!link) return;
    tl.set(link.dot.parentNode, { opacity: 1 }, at)
      .fromTo(link.paths, { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.5, ease: 'power2.inOut' }, at)
      .fromTo(link.dot, { attr: { r: 0 } }, { attr: { r: 4 }, duration: 0.3, ease: 'back.out(3)' }, at + 0.45);
    this.cue(tl, at + 0.45, a => a.pop());
  }

  // Bruitage calé sur un instant du décor, joué une seule fois (exemplaire en clair)
  private cue(tl: gsap.core.Timeline, at: number, play: (a: ApertureAudioService) => void): void {
    tl.call(() => this.sfx(play), undefined, at);
  }

  // Les lignes suivent la salle à chaque image (caméra, souris, objets en mouvement)
  private readonly drawLeaders = (): void => {
    if (!this.inView || !this.links.length) return;
    const fb = this.frame().nativeElement.getBoundingClientRect();
    for (const { from, to, paths, dot } of this.links) {
      const { d, ax, ay } = leaderGeometry(from.getBoundingClientRect(), to.getBoundingClientRect(), fb);
      paths.forEach(p => p.setAttribute('d', d));
      dot.setAttribute('cx', String(ax));
      dot.setAttribute('cy', String(ay));
    }
  };

}
