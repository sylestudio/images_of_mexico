/**
 * El fondo del mural: una reja de frisos de codice detras de la pieza.
 *
 * No cuentan nada —son adorno—, asi que van tenidos y a baja opacidad: lo
 * unico que se mira en esa pantalla sigue siendo la figura del centro. Las
 * filas se alternan, una hacia la derecha y la siguiente hacia la izquierda,
 * de modo que el fondo nunca se queda quieto pero tampoco arrastra la vista
 * a un lado.
 *
 * Cada fila va en su carril, y los carriles se reparten el alto de la caja
 * por partes iguales (es un `flex` en columna): el numero de filas se cambia
 * aqui —`FILAS`— y el reparto se acomoda solo, sin tocar el CSS.
 *
 * El mural lo cuelga el mismo (`main.ts`); las secciones de lectura marcan
 * su hueco con `data-codices` en el HTML y `montarCodices()` lo rellena.
 * Una seccion mas alta que la pantalla pide mas filas: el numero va en el
 * propio atributo (`data-codices="12"`).
 *
 * De lo demas se encarga `.codices` en `mural.css`; aqui solo se arma el
 * markup y se le pasa a cada cinta lo que el CSS no puede saber: el archivo
 * (que depende de `BASE_URL`), la proporcion del friso, su ritmo y el lugar
 * que ocupa en la reja.
 */
import { el } from '@ui/controls';

const BASE = import.meta.env.BASE_URL;

interface Friso {
  /** Nombre del archivo dentro de `public/backgroound/`. */
  archivo: string;
  /** Ancho entre alto del dibujo: de aqui sale el ancho de la baldosa. */
  proporcion: number;
  /** Cuanto tarda en recorrer una baldosa. Lento: es un fondo. */
  ritmo: string;
  /** Hacia donde camina. */
  sentido: 'derecha' | 'izquierda';
}

/** Los dos frisos, en el orden en que se van turnando las filas. */
const FRISOS: Friso[] = [
  { archivo: 'codices.svg', proporcion: 2989.778 / 357.441, ritmo: '120s', sentido: 'derecha' },
  { archivo: 'codices_2.svg', proporcion: 2561.540 / 283.865, ritmo: '96s', sentido: 'izquierda' },
];

/**
 * Cuantas filas de friso se reparten la pantalla. Par, para que los dos
 * dibujos salgan las mismas veces y las direcciones queden simetricas.
 *
 * En apaisado de telefono el lienzo tiene dos dedos de alto y esta reja
 * quedaria encima de la figura: ahi el CSS esconde una fila de cada dos.
 */
const FILAS = 8;

/** El fondo entero, listo para colgarlo detras de lo que sea. */
export function crearCodices(filas: number = FILAS): HTMLElement {
  const fondo = el('div', { class: 'codices' });
  fondo.setAttribute('aria-hidden', 'true');

  for (let i = 0; i < filas; i++) {
    const f = FRISOS[i % FRISOS.length];
    const cinta = el('div', { class: `codices-cinta codices-cinta--${f.sentido}` });
    cinta.style.setProperty('--codices-friso', `url("${BASE}backgroound/${f.archivo}")`);
    cinta.style.setProperty('--codices-proporcion', String(f.proporcion));
    cinta.style.setProperty('--codices-ritmo', f.ritmo);
    // Dos filas del mismo dibujo no arrancan en el mismo sitio: sin esto la
    // reja marcharia en bloque y se leerian las columnas.
    cinta.style.setProperty('--codices-fila', String(i));
    fondo.append(el('div', { class: 'codices-carril' }, [cinta]));
  }

  return fondo;
}

/**
 * Rellena los huecos que las paginas marcaron con `data-codices`.
 *
 * El valor del atributo, si lo trae, es cuantas filas quiere esa seccion;
 * sin valor van las de siempre. Se puede llamar mas de una vez sin que los
 * frisos se dupliquen: un hueco ya relleno se salta.
 */
export function montarCodices(root: ParentNode = document): void {
  for (const hueco of root.querySelectorAll<HTMLElement>('[data-codices]')) {
    if (hueco.firstElementChild) continue;
    const filas = Number.parseInt(hueco.dataset.codices ?? '', 10);
    hueco.append(crearCodices(Number.isFinite(filas) && filas > 0 ? filas : FILAS));
  }
}
