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

/**
 * Lo que se queda de la reja en una pantalla tactil.
 *
 * Cada cinta es una capa compuesta aparte y lleva mascara, que es lo caro de
 * componerla: son las dos cosas que se pagan en cada fotograma del scroll.
 * En un telefono las filas ademas caben mas apretadas —la pantalla es alta y
 * angosta—, asi que quitar una de cada cuatro no deja hueco: el fondo se
 * sigue leyendo como una reja de codice y hay nueve capas menos entre las
 * tres rejas de la pagina.
 *
 * El reparto lo hace el CSS solo (`flex: 1 1 0` por carril), asi que no hay
 * nada mas que tocar.
 */
const PARTE_TACTIL = 0.75;
/** Por pocas que pida una seccion, menos de esto ya no es una reja. */
const FILAS_MIN = 4;

const tactil = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;

/** Las filas que de verdad se cuelgan, segun la pantalla. */
function filasReales(filas: number): number {
  return tactil ? Math.max(FILAS_MIN, Math.round(filas * PARTE_TACTIL)) : filas;
}

/**
 * La clase que marca una reja que ahora mismo no se ve. De lo que significa
 * —no pintarla y parar el paseo— se encarga `mural.css`.
 */
const FUERA = 'codices--fuera';

/**
 * El vigia que enciende y apaga las rejas segun esten a la vista.
 *
 * Importa mas de lo que parece. Cada cinta es una capa compuesta aparte, y
 * entre la portada y el mural hay tres rejas que suman treinta y cuatro:
 * veinte megapixeles de capa para una pantalla de uno, y ni una sola cinta a
 * la vista mientras se esta arriba del todo. Eso se pagaba entero y todo el
 * rato —memoria de video, y el compositor animando treinta y cuatro cintas
 * que nadie estaba mirando— desde que las secciones de lectura pidieron las
 * suyas (doce y catorce filas).
 *
 * Con esto cada reja solo cuesta mientras su seccion esta en pantalla. El
 * margen las enciende un poco antes de que asomen, asi que no se ve llegar
 * ninguna.
 *
 * Se apaga con `visibility` y no con `display`: asi el paseo conserva su
 * sitio en vez de volver al principio cada vez que la seccion entra, que es
 * lo unico que se notaria de todo esto.
 */
let vigia: IntersectionObserver | null = null;

function vigilar(fondo: HTMLElement): void {
  if (typeof IntersectionObserver === 'undefined') return;
  vigia ??= new IntersectionObserver((entradas) => {
    for (const e of entradas) e.target.classList.toggle(FUERA, !e.isIntersecting);
  }, {
    // Media pantalla de ventaja por arriba y por abajo, y no un numero de
    // pixeles: el aviso llega en un cuadro o dos, y lo que hay que cubrir es
    // lo que el dedo recorre en ese rato, que en un telefono pequeno es
    // menos. Asi ni el gesto mas rapido llega a ver encenderse una reja.
    rootMargin: '50%',
  });
  // La reja nace encendida y el vigia la apaga en cuanto mire: al reves
  // habria un cuadro sin frisos en la seccion que ya esta en pantalla.
  vigia.observe(fondo);
}

/** El fondo entero, listo para colgarlo detras de lo que sea. */
export function crearCodices(filas: number = FILAS): HTMLElement {
  const fondo = el('div', { class: 'codices' });
  fondo.setAttribute('aria-hidden', 'true');

  const cuantas = filasReales(filas);
  for (let i = 0; i < cuantas; i++) {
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

  vigilar(fondo);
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
