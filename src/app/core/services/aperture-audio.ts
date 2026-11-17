import { Injectable, computed, effect, inject } from '@angular/core';
import { SoundEngine } from './sound-engine';

/*
 * Bruitages du film d'orientation : machines, papier, électronique.
 * Ils passent par le moteur sonore commun (même réglage que l'espace étudiant).
 * Sur la page d'accueil, le film reste muet tant que le visiteur n'a pas choisi
 * d'activer le son : un premier clic ne doit pas déclencher les machines par surprise.
 */
@Injectable({ providedIn: 'root' })
export class ApertureAudioService {
  private readonly e = inject(SoundEngine);
  private humNodes?: { stop: () => void };

  readonly enabled = computed(() => this.e.enabled() && this.e.chosen());
  readonly running = this.e.running;

  constructor() {
    // Le son coupé ailleurs (barre de l'espace étudiant) coupe aussi le ronronnement
    effect(() => {
      if (!this.enabled()) this.hum(false);
    });
  }

  // Résolue quand le contexte tourne : les sons continus peuvent alors repartir
  async toggle(): Promise<void> {
    const on = !this.enabled();
    if (!on) this.hum(false);
    this.e.setEnabled(on);
    if (!on) return;
    await this.e.unlock();
    this.relay();
  }

  unlock(): Promise<void> {
    return this.e.unlock();
  }

  /* --- Pupitre ---------------------------------------------------------- */

  /* Relais : déclic sec et aigu */
  relay() {
    const t = this.now();
    if (t === null) return;
    this.e.burst(t, 0.012, 'highpass', 3200, 0.5);
    this.e.burst(t + 0.018, 0.008, 'highpass', 4200, 0.25);
  }

  /* Tic minuscule : survol, dalle qui se pose, trait qui se trace */
  tick(level = 0.18) {
    const t = this.now();
    if (t === null) return;
    this.e.burst(t, 0.006, 'highpass', 5200, level);
  }

  /* Projecteur à diapositives : chariot qui recule puis claque en place */
  clunk() {
    const t = this.now();
    if (t === null) return;
    this.e.burst(t, 0.05, 'bandpass', 900, 0.35);
    this.e.tone(t + 0.06, 0.16, 140, 55, 0.5);
    this.e.burst(t + 0.06, 0.03, 'lowpass', 1600, 0.45);
  }

  /* --- Mécanique -------------------------------------------------------- */

  /* Souffle d'air filtré qui balaie le spectre : caméra, volet, rayons X */
  whoosh(dur = 0.6, from = 300, to = 2400, level = 0.22) {
    const t = this.now();
    if (t === null) return;
    this.e.noiseShape(t, dur, { type: 'bandpass', from, to, q: 1.2, level, attack: dur * 0.45 });
  }

  /* Vérin hydraulique : sifflement qui descend */
  hiss(dur = 1.2, level = 0.1) {
    const t = this.now();
    if (t === null) return;
    this.e.noiseShape(t, dur, { type: 'highpass', from: 3800, to: 1400, level, attack: 0.08 });
  }

  /* Pièce métallique : partiels inharmoniques qui s'éteignent vite */
  clank(level = 0.22) {
    const t = this.now();
    if (t === null) return;
    const base = 180 + Math.random() * 60;
    [1, 1.52, 2.33, 3.17].forEach((r, i) => this.e.tone(t, 0.32 - i * 0.05, base * r, base * r * 0.98, level / (i + 1), 'triangle'));
    this.e.burst(t, 0.02, 'bandpass', 2600, level);
  }

  /* Feuille ou carte qui claque à plat */
  slap(level = 0.3) {
    const t = this.now();
    if (t === null) return;
    this.e.burst(t, 0.035, 'lowpass', 1900, level);
    this.e.burst(t, 0.012, 'highpass', 3000, level * 0.4);
  }

  /* Tampon encreur : coup sourd et grave sur le papier */
  thud() {
    const t = this.now();
    if (t === null) return;
    this.e.tone(t, 0.22, 95, 38, 0.8);
    this.e.burst(t, 0.07, 'lowpass', 520, 0.6);
  }

  /* Tampon plus petit et plus sec */
  stamp() {
    const t = this.now();
    if (t === null) return;
    this.e.tone(t, 0.1, 170, 80, 0.45);
    this.e.burst(t, 0.04, 'bandpass', 1200, 0.35);
  }

  /* Grondement du plancher qui ondule */
  rumble(dur = 0.7) {
    const t = this.now();
    if (t === null) return;
    this.e.tone(t, dur, 52, 34, 0.45);
    this.e.noiseShape(t, dur, { type: 'lowpass', from: 240, level: 0.4, attack: 0.03 });
  }

  /* Feuilles qui volent : froissements irréguliers */
  flutter() {
    const t = this.now();
    if (t === null) return;
    for (let i = 0; i < 7; i++) {
      this.e.burst(t + i * 0.045 + Math.random() * 0.03, 0.025, 'bandpass', 1300 + Math.random() * 1400, 0.16);
    }
  }

  /* Lecteur de cartes : la carte perforée glisse dans la fente */
  feed() {
    const t = this.now();
    if (t === null) return;
    for (let i = 0; i < 6; i++) this.e.burst(t + i * 0.035, 0.01, 'bandpass', 2400 + i * 120, 0.18);
  }

  /* Imprimante à aiguilles : une rafale de tics réguliers */
  print(lines = 9, gap = 0.055) {
    const t = this.now();
    if (t === null) return;
    for (let i = 0; i < lines; i++) {
      this.e.burst(t + i * gap, 0.008, 'bandpass', 3400 + (i % 3) * 400, 0.2);
      this.e.burst(t + i * gap + 0.02, 0.006, 'highpass', 4800, 0.1);
    }
  }

  /* --- Électronique ------------------------------------------------------ */

  /* Bip de lecture laser */
  blip(level = 0.07) {
    const t = this.now();
    if (t === null) return;
    this.e.tone(t, 0.06, 1900, 2700, level);
  }

  /* Point d'accroche qui apparaît */
  pop() {
    const t = this.now();
    if (t === null) return;
    this.e.tone(t, 0.07, 620, 980, 0.12, 'triangle');
  }

  /* Carillon à deux notes : la bonne source est trouvée */
  chime() {
    const t = this.now();
    if (t === null) return;
    this.e.tone(t, 0.55, 880, 880, 0.18, 'triangle');
    this.e.tone(t + 0.09, 0.7, 1320, 1320, 0.14, 'triangle');
  }

  /* Ronfleur de mauvaise réponse */
  buzz() {
    const t = this.now();
    if (t === null) return;
    const ctx = this.e.ctx!;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = 98;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 700;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(0.16, t + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    osc.connect(filter).connect(env).connect(this.e.out!);
    osc.start(t);
    osc.stop(t + 0.3);
  }

  /* Ronronnement continu de l'indexeur, avec un léger battement */
  hum(on: boolean) {
    if (!on) {
      this.humNodes?.stop();
      this.humNodes = undefined;
      return;
    }
    const t = this.now();
    if (t === null || this.humNodes) return;
    const ctx = this.e.ctx!;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.07, t + 0.5);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 260;
    const a = ctx.createOscillator();
    a.type = 'sawtooth';
    a.frequency.value = 55;
    const b = ctx.createOscillator();
    b.type = 'sine';
    b.frequency.value = 110.6;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 5.5;
    const depth = ctx.createGain();
    depth.gain.value = 0.025;
    lfo.connect(depth).connect(gain.gain);
    a.connect(filter);
    b.connect(filter);
    filter.connect(gain).connect(this.e.out!);
    [a, b, lfo].forEach(o => o.start(t));
    this.humNodes = {
      stop: () => {
        const end = ctx.currentTime;
        gain.gain.cancelScheduledValues(end);
        gain.gain.setValueAtTime(Math.max(gain.gain.value, 0.0001), end);
        gain.gain.exponentialRampToValueAtTime(0.0001, end + 0.3);
        [a, b, lfo].forEach(o => o.stop(end + 0.32));
      },
    };
  }

  // Instant présent si le film a le droit de sonner
  private now(): number | null {
    return this.enabled() ? this.e.now() : null;
  }
}
