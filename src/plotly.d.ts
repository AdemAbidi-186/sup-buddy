/* plotly.js-gl3d-dist-min est livré sans types : le composant Plot n'en utilise que quelques fonctions */
declare module 'plotly.js-gl3d-dist-min' {
  const Plotly: {
    react(el: HTMLElement, data: object[], layout: object, config: object): Promise<unknown>;
    purge(el: HTMLElement): void;
  };
  export default Plotly;
}
