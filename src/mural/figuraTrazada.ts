/**
 * La figura del mural, de fondo, trazandose sola.
 *
 * Es el mismo gesto que el lapiz del cartel (`./trazado`) y la misma idea:
 * el dibujo no se pega nunca como lamina —eso seria una ilustracion de
 * adorno—, sino que hay alguien trazandolo. Un lapiz recorre la figura
 * entera una y otra vez con una linea fina y detras de el la linea se apaga,
 * asi que en cualquier momento se ve un pedazo del contorno y no el contorno:
 * lo justo para que la seccion que explica por que esa figura esta al centro
 * la tenga detras de lo que se lee.
 *
 * Lo que lo separa del lapiz del cartel es de donde saca la tinta. Aquel
 * marca lo que la gente puso en cada zona y necesita el motor entero —las
 * zonas, el CSV, la rampa—; este es un fondo y no mide nada, asi que lee
 * directamente las lineas horneadas (`Final.trazos.json`, el mismo archivo) y
 * las pinta todas iguales, delgadas y en un carmin tenue. Por eso puede vivir
 * en `/historia`, donde el motor de acuarela no se carga.
 *
 * Se acumula y no se repinta: cada fotograma apaga un poco todo lo que hay y
 * estampa los tramos nuevos —unas decenas por cuadro en vez de los diez mil
 * de la figura—. Con `prefers-reduced-motion` no hay lapiz: la figura se
 * pinta entera una vez y se queda quieta.
 */
import { PLANTILLA_TRAZOS } from '@io/plantilla';

/** Cuanto tarda el lapiz en recorrer la figura entera, en segundos. */
const VUELTA = 26;
/**
 * Cuanto vive un trazo detras del lapiz, en segundos. Contra `VUELTA` dice
 * que fraccion de la figura se ve a la vez: hoy, un poco menos de la mitad.
 */
const COLA = 11;
/** Constante del apagado: a los `COLA` segundos no queda ni un 2 %. */
const TAU = COLA / 4;
/** Tope de densidad: es un fondo tenue, no necesita la pantalla entera. */
const DPR_MAX = 1.5;
/** Que parte del lado corto del lienzo ocupa la figura. */
const PARTE = 0.84;
/** Grosor de la linea, en pixeles de pantalla. Fina a proposito. */
const GROSOR = 1.1;
/** La tinta del mural. La opacidad final la pone el CSS del lienzo. */
const TINTA = 'rgba(158, 43, 43, 0.85)';
/** Tramos de la cola que se repintan por tanda al rehacer el encuadre. */
const BUCKETS = 20;

/** Un tramo recto del dibujo, en coordenadas del archivo. */
interface Segmento {
  x0: number; y0: number; x1: number; y1: number;
  /** Si abre linea: el lapiz llega aqui levantado y no arrastra el trazo. */
  salto: boolean;
}

interface Lineas {
  segmentos: Segmento[];
  ancho: number;
  alto: number;
}

/** Pasa las polilineas horneadas a una sola lista de tramos. */
function leerTrazos(json: unknown): Lineas | null {
  const d = json as { width?: number; height?: number; trazos?: number[][][] };
  if (!Array.isArray(d.trazos) || !d.width || !d.height) return null;
  const segmentos: Segmento[] = [];
  for (const trazo of d.trazos) {
    for (let i = 1; i < trazo.length; i++) {
      const a = trazo[i - 1];
      const b = trazo[i];
      if (!a || !b) continue;
      segmentos.push({ x0: a[0], y0: a[1], x1: b[0], y1: b[1], salto: i === 1 });
    }
  }
  return segmentos.length ? { segmentos, ancho: d.width, alto: d.height } : null;
}

/**
 * Pone a la figura a trazarse en `canvas`, que se da por del tamano de su
 * caja. `seccion` es la que decide si hay que animar: con ella fuera de
 * pantalla el bucle no corre.
 *
 * Si el archivo de lineas no esta, no pasa nada: el lienzo se queda vacio y
 * la seccion se ve como se veia.
 */
export function trazarFiguraFondo(canvas: HTMLCanvasElement, seccion: HTMLElement): void {
  const contexto = canvas.getContext('2d');
  if (!contexto) return;
  // Con tipo explicito y no por estrechamiento: las funciones de abajo estan
  // izadas y TypeScript no les lleva el `if` de aqui arriba.
  const ctx: CanvasRenderingContext2D = contexto;

  let lineas: Lineas | null = null;
  /** Por donde va el lapiz, en tramos; flotante para que no vaya a saltos. */
  let lapiz = 0;
  let raf = 0;
  let visible = false;
  let ultimo = 0;
  /** Escala y origen del ultimo encuadre, para saber si cambio. */
  const marco = { w: 0, h: 0, escala: 1, ox: 0, oy: 0 };
  /**
   * Si hay que volver a medir la caja. Lo pide el observador de tamano y no
   * el bucle: medir es `getBoundingClientRect()`, y pedirlo en cada fotograma
   * obliga al navegador a recalcular la posicion de toda la pagina ahi mismo
   * —mas todavia durante el scroll, que es cuando otro codigo acaba de
   * escribir estilos y la medida ya no vale—. La caja de un fondo pegado
   * solo cambia cuando cambia la ventana.
   */
  let remedir = false;
  const menos = window.matchMedia?.('(prefers-reduced-motion: reduce)');

  /** Tramos por segundo: la figura entera en una vuelta, sean los que sean. */
  function ritmo(): number {
    return lineas ? lineas.segmentos.length / VUELTA : 0;
  }

  /**
   * Deja el lienzo a la medida de su caja y centra la figura. Devuelve
   * `true` si el encuadre cambio, que es cuando hay que rehacer lo pintado:
   * asignarle el tamano a un lienzo ademas lo borra.
   */
  function encuadrar(): boolean {
    if (!lineas) return false;
    const r = canvas.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const dpr = Math.min(DPR_MAX, window.devicePixelRatio || 1);
    const w = Math.round(r.width * dpr);
    const h = Math.round(r.height * dpr);
    if (w === marco.w && h === marco.h) return false;

    canvas.width = w;
    canvas.height = h;
    marco.w = w;
    marco.h = h;
    marco.escala = (Math.min(w, h) * PARTE) / Math.max(lineas.ancho, lineas.alto);
    marco.ox = (w - lineas.ancho * marco.escala) / 2;
    marco.oy = (h - lineas.alto * marco.escala) / 2;
    return true;
  }

  /** Deja el contexto listo para pintar en coordenadas del dibujo. */
  function pincel(): void {
    ctx.setTransform(marco.escala, 0, 0, marco.escala, marco.ox, marco.oy);
    ctx.lineWidth = (GROSOR * Math.min(DPR_MAX, window.devicePixelRatio || 1)) / marco.escala;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = TINTA;
  }

  /** Pinta los tramos `[desde, hasta)` de una sola pasada. */
  function tanda(desde: number, hasta: number, alfa = 1): void {
    if (!lineas || hasta <= desde) return;
    ctx.globalAlpha = alfa;
    ctx.beginPath();
    for (let i = desde; i < hasta; i++) {
      const s = lineas.segmentos[i];
      if (!s) continue;
      // Los tramos seguidos de una misma linea van encadenados: una sola
      // polilinea con sus uniones redondas, no tramos sueltos empalmados.
      if (s.salto || i === desde) ctx.moveTo(s.x0, s.y0);
      ctx.lineTo(s.x1, s.y1);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  /**
   * Vuelve a pintar la cola del lapiz en el encuadre nuevo.
   *
   * Lo acumulado estaba en pixeles de la caja anterior y no sirve, pero se
   * sabe por donde venia el lapiz: repintando su ultimo tramo con el
   * desvanecido que le toca a cada parte queda la misma imagen que habria
   * dejado dibujandola. El lapiz no se reinicia, se lo encuentra donde
   * estaba. Va por tandas y no tramo a tramo porque una tanda es un
   * `stroke()` y mil tramos sueltos son mil.
   */
  function rehacerCola(): void {
    if (!lineas) return;
    const n = lineas.segmentos.length;
    const porSeg = ritmo();
    if (!n || porSeg <= 0) return;
    const cola = Math.min(n, Math.ceil(porSeg * COLA));
    const hasta = Math.floor(lapiz);
    const paso = Math.max(1, Math.ceil(cola / BUCKETS));

    pincel();
    for (let off = cola; off > 0; off -= paso) {
      const edad = off / porSeg;
      const a = ((hasta - off) % n + n) % n;
      const b = Math.min(a + paso, n);
      tanda(a, b, Math.exp(-edad / TAU));
      // La cola puede dar la vuelta por el principio de la lista.
      if (a + paso > n) tanda(0, a + paso - n, Math.exp(-edad / TAU));
    }
  }

  /** La figura entera, quieta: lo que se ve sin animacion. */
  function entera(): void {
    if (!lineas) return;
    pincel();
    tanda(0, lineas.segmentos.length, 0.55);
  }

  function repintar(): void {
    if (!lineas) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, marco.w, marco.h);
    if (menos?.matches) entera();
    else rehacerCola();
  }

  /** Avanza el lapiz `dt` segundos. */
  function avanzar(dt: number): void {
    if (!lineas) return;
    const n = lineas.segmentos.length;
    const porSeg = ritmo();
    if (!n || porSeg <= 0) return;

    // Se apaga todo un poco: lo que dibujo el lapiz hace rato ya no esta.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = `rgba(0, 0, 0, ${(1 - Math.exp(-dt / TAU)).toFixed(4)})`;
    ctx.fillRect(0, 0, marco.w, marco.h);
    ctx.globalCompositeOperation = 'source-over';

    // Y el lapiz avanza. Si da la vuelta, sigue por el principio: la figura
    // se dibuja sin fin, sin un momento en que este entera ni uno en que
    // este vacia.
    const antes = Math.floor(lapiz);
    lapiz += porSeg * dt;
    pincel();
    if (lapiz >= n) {
      tanda(antes, n);
      lapiz -= n;
      tanda(0, Math.floor(lapiz) + 1);
    } else {
      tanda(antes, Math.floor(lapiz) + 1);
    }
  }

  const quiere = () => visible && !document.hidden && !menos?.matches && !!lineas;

  function animar(): void {
    if (raf || !quiere()) return;
    ultimo = performance.now();
    const tick = (ahora: number) => {
      raf = 0;
      if (!quiere()) return;
      const dt = (ahora - ultimo) / 1000;
      // Cuarenta cuadros bastan para una linea que se apaga en once segundos.
      if (dt >= 1 / 40) {
        ultimo = ahora;
        if (remedir) remedido();
        // Un salto largo —la pestana estuvo al fondo— se da por un cuadro:
        // si no, el apagado de golpe borra la cola entera.
        avanzar(Math.min(dt, 0.1));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }

  fetch(PLANTILLA_TRAZOS)
    .then((r) => (r.ok ? r.json() : null))
    .then((json) => {
      lineas = json ? leerTrazos(json) : null;
      if (!lineas) return;
      encuadrar();
      repintar();
      animar();
    })
    .catch(() => { /* sin lineas no hay figura, y la seccion se ve igual */ });

  if (typeof IntersectionObserver !== 'undefined') {
    const observador = new IntersectionObserver((entradas) => {
      visible = entradas.some((e) => e.isIntersecting);
      if (visible) animar();
    }, { threshold: 0 });
    observador.observe(seccion);
  } else {
    visible = true;
  }

  document.addEventListener('visibilitychange', animar);

  /** Mide y, si la caja cambio, rehace lo pintado. */
  function remedido(): void {
    remedir = false;
    if (encuadrar()) repintar();
  }

  /** Con el bucle parado nadie va a recoger el aviso: se mide aqui mismo. */
  function avisarTamano(): void {
    remedir = true;
    if (!raf) remedido();
  }

  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(avisarTamano).observe(canvas);
  else window.addEventListener('resize', avisarTamano);
}
