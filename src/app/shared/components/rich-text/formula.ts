import { DOCUMENT, Directive, ElementRef, effect, inject, input } from '@angular/core';

/* KaTeX est lourd : il n'est chargé qu'à la première formule rencontrée */
let katex: Promise<typeof import('katex')> | undefined;

function loadKatex(doc: Document) {
  if (!katex) {
    /* Feuille de style produite à part par angular.json */
    doc.head.append(Object.assign(doc.createElement('link'), { rel: 'stylesheet', href: '/katex.css' }));
    katex = import('katex');
    /* Coupure réseau : la prochaine formule réessaiera */
    katex.catch(() => (katex = undefined));
  }
  return katex;
}

/* Compose une formule ; son code LaTeX reste visible en attendant KaTeX, ou s'il est invalide */
@Directive({ selector: '[appFormula]', standalone: true })
export class Formula {
  appFormula = input.required<string>();
  display = input(false);

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const doc = inject(DOCUMENT);
    let latest = '';

    effect(() => {
      const tex = (latest = this.appFormula());
      const displayMode = this.display();
      host.textContent = tex;
      loadKatex(doc)
        .then(({ default: lib }) => {
          /* Le texte a pu changer pendant le chargement */
          if (tex === latest) lib.render(tex, host, { displayMode, throwOnError: true, strict: false });
        })
        .catch(() => {
          if (tex === latest) host.textContent = tex;
        });
    });
  }
}
