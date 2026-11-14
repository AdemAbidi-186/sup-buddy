/**
 * Algorithme SM-2 (SuperMemo 2), utilisé par ASK pour planifier les révisions.
 * grade : 0 (oubli total) à 5 (réponse parfaite).
 */
export interface Sm2State {
  easiness: number;
  interval: number;
  repetitions: number;
}

export function sm2(state: Sm2State, grade: number): Sm2State {
  const easiness = Math.max(1.3, state.easiness + 0.1 - (5 - grade) * (0.08 + (5 - grade) * 0.02));
  if (grade < 3) return { easiness, interval: 1, repetitions: 0 };

  const repetitions = state.repetitions + 1;
  const interval = repetitions === 1 ? 1 : repetitions === 2 ? 6 : Math.round(state.interval * easiness);
  return { easiness, interval, repetitions };
}
