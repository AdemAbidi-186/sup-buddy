import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';

const ENABLED_KEY = 'supbuddy.sound';
const VOLUME_KEY = 'supbuddy.sound-volume';
/* Ancienne clé des sons de l'interface, reprise une fois */
const LEGACY_KEY = 'supbuddy.ui-sound';

export interface NoiseShape {
  type: BiquadFilterType;
  from: number;
  to?: number;
  q?: number;
  level: number;
  /* durée de montée ; 0 = attaque franche */
  attack?: number;
}

/*
 * Moteur sonore unique du site : un seul contexte Web Audio, un seul réglage
 * (son actif + volume) gardé dans le navigateur, partagé par le film d'accueil
 * et par l'espace étudiant. Les « voix » (ApertureAudioService, UiSoundService)
 * composent leurs bruitages avec les primitives ci-dessous.
 * Le navigateur n'autorise le son qu'après un premier geste : le contexte naît à ce moment-là.
 */
@Injectable({ providedIn: 'root' })
export class SoundEngine {
  private readonly document = inject(DOCUMENT);

  readonly enabled = signal(readEnabled());
  /* Vrai si le visiteur a déjà fait un choix (actif ou coupé) : le film d'accueil attend ce choix */
  readonly chosen = signal(readChosen());
  /* 0 à 1 */
  readonly volume = signal(readVolume());
  /* Vrai dès que le contexte tourne : les sons continus peuvent alors démarrer */
  readonly running = signal(false);

  ctx?: AudioContext;
  out?: GainNode;
  private noise?: AudioBuffer;
  private listening = false;

  /* Premier clic ou première touche, n'importe où : le son peut démarrer */
  listen() {
    const doc = this.document;
    if (this.listening || !doc.defaultView) return;
    this.listening = true;
    const unlock = () => void this.unlock();
    doc.addEventListener('pointerdown', unlock, { capture: true });
    doc.addEventListener('keydown', unlock, { capture: true });
  }

  setEnabled(on: boolean) {
    this.enabled.set(on);
    this.chosen.set(true);
    save(ENABLED_KEY, on ? 'on' : 'off');
    if (on) void this.unlock();
  }

  setVolume(v: number) {
    const vol = Math.min(1, Math.max(0, v));
    this.volume.set(vol);
    save(VOLUME_KEY, vol.toFixed(2));
    if (this.out && this.ctx) this.out.gain.setTargetAtTime(gainFor(vol), this.ctx.currentTime, 0.03);
  }

  async unlock(): Promise<void> {
    if (!this.enabled() || !this.document.defaultView || typeof AudioContext === 'undefined') return;
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.out = this.ctx.createGain();
      this.out.gain.value = gainFor(this.volume());
      this.out.connect(this.ctx.destination);
      // Deux secondes de bruit blanc, réutilisées par chaque bruitage
      const len = Math.floor(this.ctx.sampleRate * 2);
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    this.running.set(this.ctx.state === 'running');
  }

  /* Instant présent si un son peut partir, sinon null */
  now(): number | null {
    if (!this.enabled() || !this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx.currentTime;
  }

  /* --- Primitives -------------------------------------------------------- */

  // Oscillateur dont la hauteur glisse de `from` à `to`, attaque rapide puis extinction
  tone(at: number, dur: number, from: number, to: number, level: number, type: OscillatorType = 'sine') {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + dur);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(level, at + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(env).connect(this.out!);
    osc.start(at);
    osc.stop(at + dur + 0.02);
  }

  // Bruit filtré : déclic, souffle, sifflement selon le filtre et sa course
  noiseShape(at: number, dur: number, shape: NoiseShape) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise!;
    const filter = ctx.createBiquadFilter();
    filter.type = shape.type;
    if (shape.q) filter.Q.value = shape.q;
    filter.frequency.setValueAtTime(shape.from, at);
    if (shape.to) filter.frequency.exponentialRampToValueAtTime(shape.to, at + dur);
    const env = ctx.createGain();
    if (shape.attack) {
      env.gain.setValueAtTime(0.0001, at);
      env.gain.exponentialRampToValueAtTime(shape.level, at + shape.attack);
    } else {
      env.gain.setValueAtTime(shape.level, at);
    }
    env.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    src.connect(filter).connect(env).connect(this.out!);
    src.start(at, Math.random() * Math.max(0, 1.9 - dur), dur + 0.02);
  }

  /* Raccourci : bruit bref à attaque franche */
  burst(at: number, dur: number, type: BiquadFilterType, freq: number, level: number) {
    this.noiseShape(at, dur, { type, from: freq, level });
  }
}

// Le curseur de volume suit l'oreille plutôt que l'amplitude
function gainFor(volume: number): number {
  return 0.5 * volume * volume;
}

function readEnabled(): boolean {
  try {
    const v = localStorage.getItem(ENABLED_KEY) ?? localStorage.getItem(LEGACY_KEY);
    return v !== 'off';
  } catch {
    return true;
  }
}

function readChosen(): boolean {
  try {
    return localStorage.getItem(ENABLED_KEY) !== null || localStorage.getItem(LEGACY_KEY) !== null;
  } catch {
    return false;
  }
}

function readVolume(): number {
  try {
    const v = Number(localStorage.getItem(VOLUME_KEY));
    return localStorage.getItem(VOLUME_KEY) !== null && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.8;
  } catch {
    return 0.8;
  }
}

function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch { /* stockage indisponible : le réglage vaut pour la session */ }
}
