import { Injectable, signal } from '@angular/core';

/*
 * Bruitages du film d'orientation, synthétisés à la volée (Web Audio, aucun fichier).
 * Actifs par défaut, mais le navigateur n'autorise le son qu'après un premier geste
 * de l'utilisateur : le contexte audio est créé à ce moment-là (voir unlock()).
 */
@Injectable({ providedIn: 'root' })
export class ApertureAudioService {
  readonly enabled = signal(true);

  private ctx?: AudioContext;
  private out?: GainNode;
  private noise?: AudioBuffer;
  private humNodes?: { stop: () => void };

  // Résolue quand le contexte tourne : les sons continus peuvent alors repartir
  async toggle(): Promise<void> {
    this.enabled.update(on => !on);
    if (!this.enabled()) {
      this.hum(false);
      return;
    }
    await this.unlock();
    this.relay();
  }

  /* Premier clic ou première touche sur la page : le son peut démarrer */
  async unlock(): Promise<void> {
    if (!this.enabled()) return;
    this.ensure();
    if (this.ctx?.state === 'suspended') await this.ctx.resume();
  }

  /* --- Pupitre ---------------------------------------------------------- */

  /* Relais : déclic sec et aigu */
  relay() {
    const t = this.now();
    if (t === null) return;
    this.burst(t, 0.012, 'highpass', 3200, 0.5);
    this.burst(t + 0.018, 0.008, 'highpass', 4200, 0.25);
  }

  /* Tic minuscule : survol, dalle qui se pose, trait qui se trace */
  tick(level = 0.18) {
    const t = this.now();
    if (t === null) return;
    this.burst(t, 0.006, 'highpass', 5200, level);
  }

  /* Projecteur à diapositives : chariot qui recule puis claque en place */
  clunk() {
    const t = this.now();
    if (t === null) return;
    this.burst(t, 0.05, 'bandpass', 900, 0.35);
    this.tone(t + 0.06, 0.16, 140, 55, 0.5);
    this.burst(t + 0.06, 0.03, 'lowpass', 1600, 0.45);
  }

  /* --- Mécanique -------------------------------------------------------- */

  /* Souffle d'air filtré qui balaie le spectre : caméra, volet, rayons X */
  whoosh(dur = 0.6, from = 300, to = 2400, level = 0.22) {
    const t = this.now();
    if (t === null) return;
    const ctx = this.ctx!;
    const src = this.noiseSource(t, dur);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + dur);
    const env = this.envelope(t, dur, level, dur * 0.45);
    src.connect(filter).connect(env).connect(this.out!);
  }

  /* Vérin hydraulique : sifflement qui descend */
  hiss(dur = 1.2, level = 0.1) {
    const t = this.now();
    if (t === null) return;
    const ctx = this.ctx!;
    const src = this.noiseSource(t, dur);
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(3800, t);
    filter.frequency.exponentialRampToValueAtTime(1400, t + dur);
    const env = this.envelope(t, dur, level, 0.08);
    src.connect(filter).connect(env).connect(this.out!);
  }

  /* Pièce métallique : partiels inharmoniques qui s'éteignent vite */
  clank(level = 0.22) {
    const t = this.now();
    if (t === null) return;
    const base = 180 + Math.random() * 60;
    [1, 1.52, 2.33, 3.17].forEach((r, i) => this.tone(t, 0.32 - i * 0.05, base * r, base * r * 0.98, level / (i + 1), 'triangle'));
    this.burst(t, 0.02, 'bandpass', 2600, level);
  }

  /* Feuille ou carte qui claque à plat */
  slap(level = 0.3) {
    const t = this.now();
    if (t === null) return;
    this.burst(t, 0.035, 'lowpass', 1900, level);
    this.burst(t, 0.012, 'highpass', 3000, level * 0.4);
  }

  /* Tampon encreur : coup sourd et grave sur le papier */
  thud() {
    const t = this.now();
    if (t === null) return;
    this.tone(t, 0.22, 95, 38, 0.8);
    this.burst(t, 0.07, 'lowpass', 520, 0.6);
  }

  /* Tampon plus petit et plus sec */
  stamp() {
    const t = this.now();
    if (t === null) return;
    this.tone(t, 0.1, 170, 80, 0.45);
    this.burst(t, 0.04, 'bandpass', 1200, 0.35);
  }

  /* Grondement du plancher qui ondule */
  rumble(dur = 0.7) {
    const t = this.now();
    if (t === null) return;
    this.tone(t, dur, 52, 34, 0.45);
    const src = this.noiseSource(t, dur);
    const filter = this.ctx!.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 240;
    src.connect(filter).connect(this.envelope(t, dur, 0.4, 0.03)).connect(this.out!);
  }

  /* Feuilles qui volent : froissements irréguliers */
  flutter() {
    const t = this.now();
    if (t === null) return;
    for (let i = 0; i < 7; i++) {
      this.burst(t + i * 0.045 + Math.random() * 0.03, 0.025, 'bandpass', 1300 + Math.random() * 1400, 0.16);
    }
  }

  /* Lecteur de cartes : la carte perforée glisse dans la fente */
  feed() {
    const t = this.now();
    if (t === null) return;
    for (let i = 0; i < 6; i++) this.burst(t + i * 0.035, 0.01, 'bandpass', 2400 + i * 120, 0.18);
  }

  /* Imprimante à aiguilles : une rafale de tics réguliers */
  print(lines = 9, gap = 0.055) {
    const t = this.now();
    if (t === null) return;
    for (let i = 0; i < lines; i++) {
      this.burst(t + i * gap, 0.008, 'bandpass', 3400 + (i % 3) * 400, 0.2);
      this.burst(t + i * gap + 0.02, 0.006, 'highpass', 4800, 0.1);
    }
  }

  /* --- Électronique ------------------------------------------------------ */

  /* Bip de lecture laser */
  blip(level = 0.07) {
    const t = this.now();
    if (t === null) return;
    this.tone(t, 0.06, 1900, 2700, level);
  }

  /* Point d'accroche qui apparaît */
  pop() {
    const t = this.now();
    if (t === null) return;
    this.tone(t, 0.07, 620, 980, 0.12, 'triangle');
  }

  /* Carillon à deux notes : la bonne source est trouvée */
  chime() {
    const t = this.now();
    if (t === null) return;
    this.tone(t, 0.55, 880, 880, 0.18, 'triangle');
    this.tone(t + 0.09, 0.7, 1320, 1320, 0.14, 'triangle');
  }

  /* Ronfleur de mauvaise réponse */
  buzz() {
    const t = this.now();
    if (t === null) return;
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = 98;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 700;
    osc.connect(filter).connect(this.envelope(t, 0.28, 0.16, 0.01)).connect(this.out!);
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
    const ctx = this.ctx!;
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
    filter.connect(gain).connect(this.out!);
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

  /* --- Synthèse ---------------------------------------------------------- */

  private now(): number | null {
    if (!this.enabled() || !this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx.currentTime;
  }

  private ensure() {
    if (this.ctx || typeof AudioContext === 'undefined') return;
    this.ctx = new AudioContext();
    this.out = this.ctx.createGain();
    this.out.gain.value = 0.35;
    this.out.connect(this.ctx.destination);

    // Deux secondes de bruit blanc, réutilisées par chaque bruitage
    const len = Math.floor(this.ctx.sampleRate * 2);
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }

  private noiseSource(at: number, dur: number): AudioBufferSourceNode {
    const src = this.ctx!.createBufferSource();
    src.buffer = this.noise!;
    src.start(at, Math.random() * Math.max(0, 1.9 - dur), dur + 0.02);
    return src;
  }

  // Enveloppe : montée jusqu'à `level` en `attack`, puis extinction jusqu'à la fin
  private envelope(at: number, dur: number, level: number, attack: number): GainNode {
    const env = this.ctx!.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(level, at + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    return env;
  }

  private burst(at: number, dur: number, type: BiquadFilterType, freq: number, level: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise!;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    const env = ctx.createGain();
    env.gain.setValueAtTime(level, at);
    env.gain.exponentialRampToValueAtTime(0.001, at + dur);
    src.connect(filter).connect(env).connect(this.out!);
    src.start(at, Math.random() * 1.5, dur + 0.01);
  }

  private tone(at: number, dur: number, from: number, to: number, level: number, type: OscillatorType = 'sine') {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + dur);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(level, at + 0.006);
    env.gain.exponentialRampToValueAtTime(0.001, at + dur);
    osc.connect(env).connect(this.out!);
    osc.start(at);
    osc.stop(at + dur + 0.02);
  }
}
