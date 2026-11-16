import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';

/* Sons possibles, appelables aussi par l'attribut data-sound="…" d'un bouton ou d'un lien */
export type UiSound =
  | 'tap' | 'swipe' | 'flick' | 'toggleOn' | 'toggleOff'
  | 'success' | 'error' | 'info' | 'correct' | 'wrong' | 'complete'
  | 'send' | 'receive' | 'open' | 'close' | 'none';

const STORAGE_KEY = 'supbuddy.ui-sound';

/*
 * Sons de l'espace étudiant, synthétisés à la volée comme ceux du film (Web Audio, aucun fichier).
 * Le registre est celui de la papeterie : crayon qui tape, surligneur qui glisse, page qu'on tourne.
 * Actifs par défaut, réglables depuis la barre du haut ; le choix est gardé dans le navigateur.
 * Le navigateur n'autorise le son qu'après un premier geste : le contexte naît à ce moment-là.
 */
@Injectable({ providedIn: 'root' })
export class UiSoundService {
  private readonly document = inject(DOCUMENT);

  readonly enabled = signal(this.readPreference());
  /* Seules les pages de l'espace connecté sonnent (le site public a son propre film) */
  readonly active = signal(false);
  /* Incrémenté à chaque son joué : l'interrupteur de la barre du haut bat la mesure */
  readonly beat = signal(0);

  private ctx?: AudioContext;
  private out?: GainNode;
  private noise?: AudioBuffer;
  private listening = false;

  /* Écoute globale : chaque bouton ou lien de l'espace connecté répond d'un petit son */
  listen() {
    const doc = this.document;
    if (this.listening || !doc.defaultView) return;
    this.listening = true;
    const unlock = () => void this.unlock();
    doc.addEventListener('pointerdown', unlock, { capture: true });
    doc.addEventListener('keydown', unlock, { capture: true });
    doc.addEventListener('click', e => this.onClick(e), { capture: true });
  }

  toggle() {
    if (this.enabled()) {
      this.play('toggleOff');
      this.enabled.set(false);
    } else {
      this.enabled.set(true);
      void this.unlock().then(() => this.play('toggleOn'));
    }
    try {
      localStorage.setItem(STORAGE_KEY, this.enabled() ? 'on' : 'off');
    } catch { /* stockage indisponible : le réglage vaut pour la session */ }
  }

  play(sound: UiSound) {
    const t = this.now();
    if (t === null || sound === 'none') return;
    this.beat.update(n => n + 1);
    switch (sound) {
      case 'tap':
        this.burst(t, 0.018, 'bandpass', 2600, 0.22);
        this.tone(t, 0.04, 520, 380, 0.05);
        break;
      case 'swipe':
        this.sweep(t, 0.16, 1800, 3800, 0.12);
        break;
      case 'flick':
        this.sweep(t, 0.09, 900, 2600, 0.16);
        this.burst(t + 0.09, 0.02, 'lowpass', 1800, 0.18);
        break;
      case 'toggleOn':
        this.note(t, 660, 0.12, 0.12);
        this.note(t + 0.07, 990, 0.16, 0.12);
        break;
      case 'toggleOff':
        this.note(t, 660, 0.12, 0.1);
        this.note(t + 0.07, 440, 0.16, 0.1);
        break;
      case 'success':
        this.note(t, 784, 0.25, 0.1);
        this.note(t + 0.09, 1175, 0.35, 0.09);
        break;
      case 'info':
        this.note(t, 880, 0.2, 0.08);
        break;
      case 'error':
        this.note(t, 247, 0.22, 0.13, 'triangle');
        this.note(t + 0.12, 208, 0.3, 0.13, 'triangle');
        break;
      case 'correct':
        [659, 831, 988].forEach((f, i) => this.note(t + i * 0.07, f, 0.3, 0.11));
        this.sweep(t, 0.16, 1800, 3800, 0.06);
        break;
      case 'wrong':
        this.note(t, 311, 0.18, 0.11, 'triangle');
        this.note(t + 0.1, 262, 0.26, 0.11, 'triangle');
        this.burst(t + 0.1, 0.05, 'lowpass', 500, 0.25);
        break;
      case 'complete':
        [523, 659, 784, 1047].forEach((f, i) => this.note(t + i * 0.09, f, 0.45, 0.1));
        break;
      case 'send':
        this.sweep(t, 0.22, 600, 3200, 0.12);
        break;
      case 'receive':
        this.tone(t, 0.08, 620, 980, 0.1, 'triangle');
        this.note(t + 0.06, 1175, 0.25, 0.06);
        break;
      case 'open':
        this.sweep(t, 0.14, 700, 2200, 0.08);
        break;
      case 'close':
        this.sweep(t, 0.14, 2200, 700, 0.08);
        break;
    }
  }

  private onClick(e: MouseEvent) {
    if (!this.active()) return;
    const el = (e.target as Element | null)?.closest<HTMLElement>('button, a[href], [role="button"], [data-sound], input[type="checkbox"], input[type="radio"], select');
    if (!el || (el as HTMLButtonElement).disabled) return;
    // Un composant qui joue son propre son (correction, envoi…) le déclare avec data-sound="none"
    const sound = (el.closest<HTMLElement>('[data-sound]')?.dataset['sound'] as UiSound | undefined) ?? 'tap';
    this.play(sound);
  }

  private async unlock() {
    if (!this.enabled() || !this.document.defaultView || typeof AudioContext === 'undefined') return;
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.out = this.ctx.createGain();
      this.out.gain.value = 0.3;
      this.out.connect(this.ctx.destination);
      const len = Math.floor(this.ctx.sampleRate * 0.6);
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') await this.ctx.resume();
  }

  private readPreference(): boolean {
    try {
      return localStorage.getItem(STORAGE_KEY) !== 'off';
    } catch {
      return true;
    }
  }

  private now(): number | null {
    if (!this.enabled() || !this.active() || !this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx.currentTime;
  }

  /* --- Synthèse ---------------------------------------------------------- */

  // Note douce, attaque rapide et longue extinction, façon lame de métallophone
  private note(at: number, freq: number, dur: number, level: number, type: OscillatorType = 'sine') {
    this.tone(at, dur, freq, freq, level, type);
    this.tone(at, dur * 0.5, freq * 2, freq * 2, level * 0.25, 'sine');
  }

  private tone(at: number, dur: number, from: number, to: number, level: number, type: OscillatorType = 'sine') {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + dur);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(level, at + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(env).connect(this.out!);
    osc.start(at);
    osc.stop(at + dur + 0.02);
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
    env.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    src.connect(filter).connect(env).connect(this.out!);
    src.start(at, Math.random() * 0.4, dur + 0.01);
  }

  // Souffle filtré dont la fréquence glisse : surligneur, page, envoi
  private sweep(at: number, dur: number, from: number, to: number, level: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise!;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 2;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + dur);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(level, at + dur * 0.3);
    env.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    src.connect(filter).connect(env).connect(this.out!);
    src.start(at, Math.random() * 0.3, dur + 0.02);
  }
}
