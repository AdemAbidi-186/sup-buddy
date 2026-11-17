import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';
import { SoundEngine } from './sound-engine';

/* Sons possibles, appelables aussi par l'attribut data-sound="…" d'un bouton ou d'un lien */
export type UiSound =
  | 'tap' | 'swipe' | 'flick' | 'toggleOn' | 'toggleOff'
  | 'success' | 'error' | 'info' | 'correct' | 'wrong' | 'complete'
  | 'send' | 'receive' | 'open' | 'close' | 'none';

/*
 * Sons de l'espace étudiant, dans le registre de la papeterie : crayon qui tape,
 * surligneur qui glisse, page qu'on tourne. Ils passent par le moteur sonore commun,
 * dont le réglage (actif, volume) vaut aussi pour le film d'accueil.
 */
@Injectable({ providedIn: 'root' })
export class UiSoundService {
  private readonly document = inject(DOCUMENT);
  private readonly e = inject(SoundEngine);

  readonly enabled = this.e.enabled;
  readonly volume = this.e.volume;
  /* Seules les pages de l'espace connecté sonnent (le site public a son propre film) */
  readonly active = signal(false);
  /* Incrémenté à chaque son joué : l'interrupteur de la barre du haut bat la mesure */
  readonly beat = signal(0);

  private listening = false;

  /* Écoute globale : chaque bouton ou lien de l'espace connecté répond d'un petit son */
  listen() {
    this.e.listen();
    const doc = this.document;
    if (this.listening || !doc.defaultView) return;
    this.listening = true;
    doc.addEventListener('click', e => this.onClick(e), { capture: true });
  }

  toggle() {
    if (this.e.enabled()) {
      this.play('toggleOff');
      this.e.setEnabled(false);
    } else {
      this.e.setEnabled(true);
      void this.e.unlock().then(() => this.play('toggleOn'));
    }
  }

  setVolume(v: number) {
    this.e.setVolume(v);
  }

  play(sound: UiSound) {
    const t = this.active() ? this.e.now() : null;
    if (t === null || sound === 'none') return;
    this.beat.update(n => n + 1);
    const e = this.e;
    switch (sound) {
      case 'tap':
        e.burst(t, 0.018, 'bandpass', 2600, 0.22);
        e.tone(t, 0.04, 520, 380, 0.05);
        break;
      case 'swipe':
        this.sweep(t, 0.16, 1800, 3800, 0.12);
        break;
      case 'flick':
        this.sweep(t, 0.09, 900, 2600, 0.16);
        e.burst(t + 0.09, 0.02, 'lowpass', 1800, 0.18);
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
        e.burst(t + 0.1, 0.05, 'lowpass', 500, 0.25);
        break;
      case 'complete':
        [523, 659, 784, 1047].forEach((f, i) => this.note(t + i * 0.09, f, 0.45, 0.1));
        break;
      case 'send':
        this.sweep(t, 0.22, 600, 3200, 0.12);
        break;
      case 'receive':
        e.tone(t, 0.08, 620, 980, 0.1, 'triangle');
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

  // Note douce, attaque rapide et longue extinction, façon lame de métallophone
  private note(at: number, freq: number, dur: number, level: number, type: OscillatorType = 'sine') {
    this.e.tone(at, dur, freq, freq, level, type);
    this.e.tone(at, dur * 0.5, freq * 2, freq * 2, level * 0.25, 'sine');
  }

  // Souffle filtré dont la fréquence glisse : surligneur, page, envoi
  private sweep(at: number, dur: number, from: number, to: number, level: number) {
    this.e.noiseShape(at, dur, { type: 'bandpass', from, to, q: 2, level, attack: dur * 0.3 });
  }
}
