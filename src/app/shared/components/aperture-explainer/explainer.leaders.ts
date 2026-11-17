import { gsap } from 'gsap';
import { ELBOW } from './explainer.data';

/* Ligne de rappel : de l'annotation (from) au point d'accroche projeté dans la salle (to) */
export interface Link {
  from: HTMLElement;
  to: HTMLElement;
  paths: SVGPathElement[];
  dot: SVGCircleElement;
}

/*
 * Coude horizontal (ou vertical) en sortie d'annotation, puis droite jusqu'au point projeté.
 * Les coordonnées sont relatives au cadre ; l'accroche est ramenée dans ses limites.
 */
export function leaderGeometry(from: DOMRect, to: DOMRect, frame: DOMRect): { d: string; ax: number; ay: number } {
  const ax = gsap.utils.clamp(0, frame.width, to.left + to.width / 2 - frame.left);
  const ay = gsap.utils.clamp(0, frame.height, to.top + to.height / 2 - frame.top);
  const l = from.left - frame.left, r = from.right - frame.left, t = from.top - frame.top, btm = from.bottom - frame.top;
  if (ax > r || ax < l) {
    const sx = ax > r ? r : l;
    const sy = (t + btm) / 2;
    return { d: `M${sx} ${sy}H${sx + (ax > r ? ELBOW : -ELBOW)}L${ax} ${ay}`, ax, ay };
  }
  const sx = (l + r) / 2;
  const sy = ay > btm ? btm : t;
  return { d: `M${sx} ${sy}V${sy + (ay > btm ? ELBOW : -ELBOW)}L${ax} ${ay}`, ax, ay };
}
