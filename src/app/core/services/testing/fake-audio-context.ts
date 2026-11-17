/*
 * Contexte Web Audio factice pour les tests (jsdom n'en fournit pas).
 * Il accepte tous les branchements et compte les sources démarrées, ce qui suffit
 * à vérifier qu'un son part (ou ne part pas) sans rien jouer.
 */
export class FakeAudioContext {
  static started = 0;

  state: AudioContextState = 'suspended';
  currentTime = 0;
  sampleRate = 8000;
  destination = {};

  async resume() {
    this.state = 'running';
  }

  createGain() {
    return node({ gain: param(1) });
  }

  createBiquadFilter() {
    return node({ type: 'lowpass', frequency: param(350), Q: param(1) });
  }

  createOscillator() {
    return source({ type: 'sine', frequency: param(440) });
  }

  createBufferSource() {
    return source({ buffer: null });
  }

  createBuffer(_channels: number, length: number) {
    const data = new Float32Array(length);
    return { getChannelData: () => data };
  }
}

function param(value: number) {
  const p = {
    value,
    setValueAtTime: (v: number) => ((p.value = v), p),
    exponentialRampToValueAtTime: (v: number) => ((p.value = v), p),
    setTargetAtTime: (v: number) => ((p.value = v), p),
    cancelScheduledValues: () => p,
  };
  return p;
}

function node<T extends object>(props: T) {
  const n = { ...props, connect: (next: unknown) => next ?? n };
  return n;
}

function source<T extends object>(props: T) {
  return node({
    ...props,
    start: () => {
      FakeAudioContext.started++;
    },
    stop: () => undefined,
  });
}
