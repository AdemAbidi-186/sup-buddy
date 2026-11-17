import { gsap } from 'gsap';
import { ApertureAudioService } from '../../../core/services/aperture-audio';
import { EASE_MECH, GRID, Query, SLAB, STUDENT_TOP } from './explainer.data';

/*
 * Les trois décors du film, joués sur chaque exemplaire de la salle (en clair et sous la loupe).
 * Un décor ne connaît que son kit : le sélecteur de son exemplaire, de quoi caler un bruitage
 * ou tracer une ligne de rappel (sans effet sur la copie de la loupe), et la mise à l'échelle.
 */
export interface SceneKit {
  q: Query;
  /* bruitage calé sur un instant d'une timeline */
  cue(tl: gsap.core.Timeline, at: number, play: (a: ApertureAudioService) => void): void;
  /* ligne de rappel n° i, tracée à l'instant `at` */
  leader(tl: gsap.core.Timeline, i: number, at: number): void;
  viewportWidth: number;
  fit: number;
}

/* Caméra isométrique de départ, reprise par chaque décor */
export function setCamera(q: Query): void {
  gsap.set(q('[data-anim="dolly"]'), { x: 0, y: 0, scale: 1 });
  gsap.set(q('[data-anim="cam"]'), { rotationX: 58 });
  gsap.set(q('[data-anim="orbit"]'), { rotationZ: 45 });
  gsap.set(q('[data-anim="tile"]'), { '--h': '10px' });
}

/* 01 : la salle se monte, la presse descend, lâche la pile, le sujet plie */
export function buildOverload(kit: SceneKit): gsap.core.Timeline {
  const { q } = kit;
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

  kit.leader(tl, 0, 1.3);

  // Bande-son : dalles qui claquent, vérin, pinces, chute, choc, onde, feuilles, tampon
  for (let k = 0; k < 10; k++) kit.cue(tl, 0.08 + k * 0.1, a => a.tick(0.12 + k * 0.012));
  kit.cue(tl, 0, a => a.whoosh(2.2, 160, 700, 0.1));
  kit.cue(tl, 1.1, a => a.hiss(1.3));
  kit.cue(tl, 2.5, a => a.clank());
  slabs.forEach((_, i) => kit.cue(tl, 2.97 + i * 0.07, a => a.slap(0.22)));
  kit.cue(tl, 3.25, a => a.hiss(0.5, 0.14));
  kit.cue(tl, 3.78, a => a.thud());
  kit.cue(tl, 3.87, a => { a.rumble(); a.flutter(); });
  kit.cue(tl, 3.95, a => a.stamp());
  kit.cue(tl, 4.77, a => a.slap(0.16));
  kit.cue(tl, 4.83, a => a.slap(0.12));
  kit.cue(tl, 5.2, a => a.hiss(1.6, 0.08));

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
export function buildEngine(kit: SceneKit): gsap.core.Timeline {
  const { q } = kit;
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
    kit.cue(loop, 1.35, a => a.blip());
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

  [0, 1, 2].forEach(i => kit.leader(tl, i, 1.35 + i * 0.5));

  // Bande-son : caméra, plans qui se tracent
  kit.cue(tl, 0, a => a.whoosh(2.4, 200, 900, 0.09));
  for (let k = 0; k < 5; k++) kit.cue(tl, 0.4 + k * 0.3, a => a.print(4, 0.04));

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
    kit.cue(tl, at - 0.1, a => { a.relay(); a.stamp(); });
    kit.cue(tl, at + 0.9, a => a.whoosh(0.22, 1200, 2600, 0.05));
    kit.cue(tl, at + 1.35, a => a.slap(0.2));
  });

  tl.to(q('[data-anim="dolly"]'), { scale: 1.08, duration: 4, ease: 'power1.inOut' }, 5);

  return tl;
}

/* 03 : le plancher ondule, les parois se dressent, la démonstration se pose */
export function buildDirective(kit: SceneKit): gsap.core.Timeline {
  const { q } = kit;
  const tiles = q('[data-anim="tile"]');
  // même seuil que la feuille de style : en dessous, les cartes passent sous la salle
  const wide = matchMedia('(min-width: 821px)').matches;
  // Sur grand écran la salle s'efface à gauche pour laisser les cartes à droite
  const shift = wide ? (-0.29 * kit.viewportWidth) / kit.fit : 0;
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
  kit.leader(tl, 0, 2.7);

  // Bande-son : onde du plancher, parois qui claquent, vérin du socle, carillon de la source
  kit.cue(tl, 0, a => a.whoosh(1.6, 220, 1100, 0.1));
  kit.cue(tl, 0.1, a => a.rumble(0.9));
  for (let k = 0; k < 4; k++) kit.cue(tl, 1.05 + k * 0.12, a => a.clank(0.16));
  for (let k = 0; k < 4; k++) kit.cue(tl, 1.25 + k * 0.12, a => a.clank(0.12));
  kit.cue(tl, 1.6, a => a.hiss(0.7, 0.12));
  kit.cue(tl, 1.8, a => a.print(9, 0.06));
  kit.cue(tl, 2.3, a => a.chime());
  kit.cue(tl, 2.4, a => a.whoosh(0.9, 2000, 5200, 0.05));

  return tl;
}

// Animations racines (pas les enfants d'une timeline), sans les gsap.set instantanés
export function topLevel(data: unknown[]): gsap.core.Animation[] {
  return data.filter((a): a is gsap.core.Animation =>
    a instanceof gsap.core.Animation && a.parent === gsap.globalTimeline && a.totalDuration() > 0);
}
