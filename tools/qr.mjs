/**
 * El QR del puesto: `node tools/qr.mjs <url> [archivo.svg]`.
 *
 *     node tools/qr.mjs https://imagesofmexico.com/#registro
 *     node tools/qr.mjs https://imagesofmexico.com/#registro -n H -s qr.svg
 *
 * El enlace que se reparte es `/#registro` (ver *Sumarse* en el README): no
 * es un ancla del navegador sino un hash que `PANEL_POR_HASH` engancha en
 * `@mural/main`, asi que quien escanea cae con el formulario ya abierto y no
 * en el Hero. Lo unico que falta para pegarlo en una mesa es la imagen, y
 * esto la pinta.
 *
 * Es un codificador QR completo y sin dependencias —modo byte, versiones 1 a
 * 10, los cuatro niveles de correccion— por la misma razon que el resto de
 * `tools/` no trae librerias: una URL de taller no justifica meter un paquete
 * al repo, y un QR mal hecho se nota al instante (no escanea), asi que el
 * riesgo de hacerlo a mano es barato de comprobar.
 *
 * Sale **SVG** y no PNG a proposito: el destino es papel. Un vectorial se
 * imprime del tamaño de un volante o del de un pendon sin pixelarse, y los
 * modulos salen como un solo `<path>`, asi que el archivo pesa un par de KB.
 *
 * El nivel de correccion default es **Q** (recupera ~25%) y no el M de
 * costumbre: este codigo va pegado a un puesto, donde se raya, se dobla y le
 * cae una gota encima. Con `-n H` aguanta mas todavia, a cambio de modulos
 * mas chicos para la misma URL.
 */
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// ---------------------------------------------------------------- GF(256)
// La aritmetica de Reed-Solomon: el cuerpo del QR es GF(256) con el
// polinomio 0x11d. Con las tablas de exponente y logaritmo, multiplicar es
// sumar logaritmos.
const EXP = new Array(256);
const LOG = new Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x;
  LOG[x] = i;
  x <<= 1;
  if (x & 0x100) x ^= 0x11d;
}
EXP[255] = EXP[0];

const mul = (a, b) => (a === 0 || b === 0 ? 0 : EXP[(LOG[a] + LOG[b]) % 255]);

/** El polinomio generador de grado `n`: (x - a^0)(x - a^1)...(x - a^(n-1)). */
function generador(n) {
  let p = [1];
  for (let i = 0; i < n; i++) {
    const q = new Array(p.length + 1).fill(0);
    for (let j = 0; j < p.length; j++) {
      q[j] ^= mul(p[j], 1);
      q[j + 1] ^= mul(p[j], EXP[i]);
    }
    p = q;
  }
  return p;
}

/** Los `n` codewords de correccion de un bloque de datos. */
function correccion(datos, n) {
  const res = [...datos, ...new Array(n).fill(0)];
  const g = generador(n);
  for (let i = 0; i < datos.length; i++) {
    const c = res[i];
    if (!c) continue;
    for (let j = 0; j < g.length; j++) res[i + j] ^= mul(g[j], c);
  }
  return res.slice(datos.length);
}

// ------------------------------------------------------------- Las tablas
// Lo unico que no se puede calcular: cuantos codewords lleva cada version y
// como se reparten en bloques. Por version (1..10) y nivel, los numeros son
// [correccion por bloque, bloques del grupo 1, datos por bloque del grupo 1,
// bloques del grupo 2, datos por bloque del grupo 2].
const BLOQUES = {
  L: [[7,1,19,0,0],[10,1,34,0,0],[15,1,55,0,0],[20,1,80,0,0],[26,1,108,0,0],
      [18,2,68,0,0],[20,2,78,0,0],[24,2,97,0,0],[30,2,116,0,0],[18,2,68,2,69]],
  M: [[10,1,16,0,0],[16,1,28,0,0],[26,1,44,0,0],[18,2,32,0,0],[24,2,43,0,0],
      [16,4,27,0,0],[18,4,31,0,0],[22,2,38,2,39],[22,3,36,2,37],[26,4,43,1,44]],
  Q: [[13,1,13,0,0],[22,1,22,0,0],[18,2,17,0,0],[26,2,24,0,0],[18,2,15,2,16],
      [24,4,19,0,0],[18,2,14,4,15],[22,4,18,2,19],[20,4,16,4,17],[24,6,19,2,20]],
  H: [[17,1,9,0,0],[28,1,16,0,0],[22,2,13,0,0],[16,4,9,0,0],[22,2,11,2,12],
      [28,4,15,0,0],[26,4,13,1,14],[26,4,14,2,15],[24,4,12,4,13],[28,6,15,2,16]],
};

/** Donde van los centros de los patrones de alineacion, por version. */
const ALINEACION = [
  [], [6,18], [6,22], [6,26], [6,30], [6,34], [6,22,38], [6,24,42], [6,26,46], [6,28,50],
];

const NIVEL_BITS = { L: 0b01, M: 0b00, Q: 0b11, H: 0b10 };

const datosDe = ([, b1, d1, b2, d2]) => b1 * d1 + b2 * d2;

// ------------------------------------------------------------ Los datos
/**
 * El flujo de bits del modo byte: cabecera, largo, bytes, relleno.
 *
 * El relleno no es cero: la norma pide 0xEC y 0x11 alternados, que son los
 * que dan al area de datos el ruido que el lector espera.
 */
function bitsDe(bytes, version, capacidad) {
  const bits = [];
  const empujar = (valor, largo) => {
    for (let i = largo - 1; i >= 0; i--) bits.push((valor >> i) & 1);
  };

  empujar(0b0100, 4);                              // modo byte
  empujar(bytes.length, version < 10 ? 8 : 16);    // el largo
  for (const b of bytes) empujar(b, 8);

  const tope = capacidad * 8;
  empujar(0, Math.min(4, tope - bits.length));     // terminador
  while (bits.length % 8) bits.push(0);

  const codewords = [];
  for (let i = 0; i < bits.length; i += 8) {
    codewords.push(bits.slice(i, i + 8).reduce((v, b) => (v << 1) | b, 0));
  }
  for (let i = 0; codewords.length < capacidad; i++) {
    codewords.push(i % 2 === 0 ? 0xec : 0x11);
  }
  return codewords;
}

/**
 * Los codewords finales: se parten en bloques, cada uno con su correccion, y
 * se entrelazan —primero el byte 0 de cada bloque, despues el 1...— para que
 * un raspon se reparta entre bloques en vez de destruir uno solo.
 */
function entrelazar(codewords, [ec, b1, d1, b2, d2]) {
  const bloques = [];
  let i = 0;
  for (let n = 0; n < b1; n++, i += d1) bloques.push(codewords.slice(i, i + d1));
  for (let n = 0; n < b2; n++, i += d2) bloques.push(codewords.slice(i, i + d2));

  const ecs = bloques.map((b) => correccion(b, ec));
  const salida = [];
  for (let k = 0; k < Math.max(d1, d2); k++) {
    for (const b of bloques) if (k < b.length) salida.push(b[k]);
  }
  for (let k = 0; k < ec; k++) for (const e of ecs) salida.push(e[k]);
  return salida;
}

// ----------------------------------------------------------- La cuadricula
/** BCH(15,5) de los 15 bits de formato, y BCH(18,6) de los de version. */
function bch(datos, grado, generador_, largoGen) {
  let v = datos << grado;
  // Division modular: mientras el resto ocupe tantos bits como el generador,
  // se le resta el generador alineado con su bit mas alto.
  for (let largo = 32 - Math.clz32(v); largo >= largoGen; largo = 32 - Math.clz32(v)) {
    v ^= generador_ << (largo - largoGen);
  }
  return (datos << grado) | v;
}

const bitsFormato = (nivel, mascara) =>
  bch((NIVEL_BITS[nivel] << 3) | mascara, 10, 0b10100110111, 11) ^ 0b101010000010010;

const bitsVersion = (version) => bch(version, 12, 0b1111100100101, 13);

/**
 * La cuadricula con todo lo que no son datos: los tres ojos, sus
 * separadores, las reglas de tiempo, los patrones de alineacion, el modulo
 * oscuro y el espacio reservado para formato y version.
 *
 * Devuelve tambien `fija`, la mascara de que modulos ya estan ocupados: la
 * usan el recorrido de los datos y el enmascarado, que no deben tocarlos.
 */
function armazon(version) {
  const n = 17 + version * 4;
  const m = Array.from({ length: n }, () => new Array(n).fill(0));
  const fija = Array.from({ length: n }, () => new Array(n).fill(false));

  const poner = (y, x, v) => {
    if (y < 0 || x < 0 || y >= n || x >= n) return;
    m[y][x] = v;
    fija[y][x] = true;
  };

  // Los tres ojos con su separador blanco alrededor.
  for (const [oy, ox] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
    for (let y = -1; y <= 7; y++) {
      for (let x = -1; x <= 7; x++) {
        const borde = y === -1 || y === 7 || x === -1 || x === 7;
        const anillo = Math.max(Math.abs(y - 3), Math.abs(x - 3));
        poner(oy + y, ox + x, borde ? 0 : anillo === 2 ? 0 : 1);
      }
    }
  }

  // Las reglas de tiempo: la fila y la columna 6, alternadas.
  for (let i = 8; i < n - 8; i++) {
    poner(6, i, i % 2 === 0 ? 1 : 0);
    poner(i, 6, i % 2 === 0 ? 1 : 0);
  }

  // Los patrones de alineacion, salvo donde pisarian un ojo.
  const centros = ALINEACION[version - 1];
  for (const cy of centros) {
    for (const cx of centros) {
      const enOjo = (cy < 8 && cx < 8) || (cy < 8 && cx > n - 9) || (cy > n - 9 && cx < 8);
      if (enOjo) continue;
      for (let y = -2; y <= 2; y++) {
        for (let x = -2; x <= 2; x++) {
          const anillo = Math.max(Math.abs(y), Math.abs(x));
          poner(cy + y, cx + x, anillo === 1 ? 0 : 1);
        }
      }
    }
  }

  // Reservado para el formato: una copia completa alrededor del ojo de arriba
  // a la izquierda, y la otra partida en dos —ocho bits en la fila 8 junto al
  // ojo de la derecha, siete en la columna 8 sobre el de abajo—.
  // El 6 se saltea: ahi no va formato sino el cruce con las reglas de tiempo,
  // y reservarlo lo borraba.
  for (let i = 0; i < 9; i++) {
    if (i === 6) continue;
    poner(8, i, 0);
    poner(i, 8, 0);
  }
  for (let i = 0; i < 8; i++) poner(8, n - 1 - i, 0);
  for (let i = 0; i < 7; i++) poner(n - 1 - i, 8, 0);

  // El modulo oscuro va despues: cae justo arriba de esa segunda tira y la
  // reserva de recien lo habia borrado.
  poner(n - 8, 8, 1);

  // Y para la version, a partir de la 7.
  if (version >= 7) {
    for (let i = 0; i < 18; i++) {
      poner(n - 11 + (i % 3), Math.floor(i / 3), 0);
      poner(Math.floor(i / 3), n - 11 + (i % 3), 0);
    }
  }

  return { n, m, fija };
}

/** El recorrido en zigzag: columnas de dos, de derecha a izquierda. */
function colocar(m, fija, n, codewords) {
  const bits = [];
  for (const c of codewords) for (let i = 7; i >= 0; i--) bits.push((c >> i) & 1);

  let k = 0;
  let subiendo = true;
  for (let x = n - 1; x > 0; x -= 2) {
    if (x === 6) x--; // la columna de la regla de tiempo no cuenta
    for (let i = 0; i < n; i++) {
      const y = subiendo ? n - 1 - i : i;
      for (const col of [x, x - 1]) {
        if (fija[y][col]) continue;
        m[y][col] = k < bits.length ? bits[k] : 0;
        k++;
      }
    }
    subiendo = !subiendo;
  }
}

const MASCARAS = [
  (y, x) => (y + x) % 2 === 0,
  (y) => y % 2 === 0,
  (_, x) => x % 3 === 0,
  (y, x) => (y + x) % 3 === 0,
  (y, x) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0,
  (y, x) => ((y * x) % 2) + ((y * x) % 3) === 0,
  (y, x) => (((y * x) % 2) + ((y * x) % 3)) % 2 === 0,
  (y, x) => (((y + x) % 2) + ((y * x) % 3)) % 2 === 0,
];

/**
 * El castigo de una cuadricula ya enmascarada, con las cuatro reglas de la
 * norma: tiras largas del mismo color, cuadrados de 2x2, el patron que
 * imita un ojo, y el desbalance entre oscuro y claro. Gana la mascara con
 * menos castigo, que es la que menos se parece a un dibujo.
 */
function castigo(m, n) {
  let total = 0;

  const tira = (leer) => {
    for (let a = 0; a < n; a++) {
      let largo = 1;
      for (let b = 1; b < n; b++) {
        if (leer(a, b) === leer(a, b - 1)) largo++;
        else {
          if (largo >= 5) total += 3 + (largo - 5);
          largo = 1;
        }
      }
      if (largo >= 5) total += 3 + (largo - 5);
    }
  };
  tira((y, x) => m[y][x]);
  tira((x, y) => m[y][x]);

  for (let y = 0; y < n - 1; y++) {
    for (let x = 0; x < n - 1; x++) {
      const v = m[y][x];
      if (v === m[y][x + 1] && v === m[y + 1][x] && v === m[y + 1][x + 1]) total += 3;
    }
  }

  const OJO = [1, 0, 1, 1, 1, 0, 1];
  const comoOjo = (leer, a, b) => {
    for (let i = 0; i < 7; i++) if (leer(a, b + i) !== OJO[i]) return false;
    const claros = (desde) => {
      for (let i = 0; i < 4; i++) {
        const j = desde + i;
        if (j >= 0 && j < n && leer(a, j) !== 0) return false;
      }
      return true;
    };
    return claros(b - 4) || claros(b + 7);
  };
  for (let a = 0; a < n; a++) {
    for (let b = 0; b <= n - 7; b++) {
      if (comoOjo((y, x) => m[y][x], a, b)) total += 40;
      if (comoOjo((x, y) => m[y][x], a, b)) total += 40;
    }
  }

  let oscuros = 0;
  for (const fila of m) for (const v of fila) oscuros += v;
  const pct = (oscuros * 100) / (n * n);
  total += Math.floor(Math.abs(pct - 50) / 5) * 10;

  return total;
}

/**
 * Las dos copias del formato, cada una como la lista de sus 15 modulos del
 * bit mas significativo al menos: la primera rodea el ojo de arriba a la
 * izquierda —saltando la columna 6, que es regla de tiempo— y la segunda
 * arranca abajo y sigue a la derecha, de modo que perder una esquina del
 * papel no se lleva las dos.
 *
 * El orden importa y es contraintuitivo: en (8,0) va el **primer** bit, el
 * del nivel de correccion, no el ultimo.
 */
const posFormato = (n) => [
  [[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],[7,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8]],
  [[n-1,8],[n-2,8],[n-3,8],[n-4,8],[n-5,8],[n-6,8],[n-7,8],
   [8,n-8],[8,n-7],[8,n-6],[8,n-5],[8,n-4],[8,n-3],[8,n-2],[8,n-1]],
];

/** Escribe los 15 bits de formato en sus dos copias. */
function ponerFormato(m, n, nivel, mascara) {
  const bits = bitsFormato(nivel, mascara);
  for (const copia of posFormato(n)) {
    copia.forEach(([y, x], i) => { m[y][x] = (bits >> (14 - i)) & 1; });
  }
}

/** Y los 18 de la version, a partir de la 7. */
function ponerVersion(m, n, version) {
  if (version < 7) return;
  const bits = bitsVersion(version);
  for (let i = 0; i < 18; i++) {
    const b = (bits >> i) & 1;
    m[n - 11 + (i % 3)][Math.floor(i / 3)] = b;
    m[Math.floor(i / 3)][n - 11 + (i % 3)] = b;
  }
}

/**
 * La cuadricula de un texto: `1` es modulo oscuro.
 *
 * `mascara` fuerza una de las ocho en vez de elegir la de menos castigo. No
 * hace falta para pintar un QR —cualquiera de las ocho se lee igual, y por eso
 * el formato la lleva escrita—; sirve para comparar la salida modulo por
 * modulo contra otro codificador, que es como se comprobo esto.
 */
export function qr(texto, nivel = 'Q', { mascara = null } = {}) {
  if (!BLOQUES[nivel]) throw new Error(`nivel desconocido: ${nivel} (L, M, Q o H)`);
  const bytes = [...Buffer.from(texto, 'utf8')];

  const version = BLOQUES[nivel].findIndex((t, i) => {
    const cabecera = 4 + (i + 1 < 10 ? 8 : 16);
    return datosDe(t) * 8 >= cabecera + bytes.length * 8;
  }) + 1;
  if (!version) {
    throw new Error(
      `el texto no entra en las versiones 1 a 10 con nivel ${nivel}: ` +
      `${bytes.length} bytes. Probar un nivel mas bajo o acortar la URL.`
    );
  }

  const tabla = BLOQUES[nivel][version - 1];
  const codewords = entrelazar(bitsDe(bytes, version, datosDe(tabla)), tabla);

  const { n, m, fija } = armazon(version);
  colocar(m, fija, n, codewords);
  ponerVersion(m, n, version);

  // Se prueban las ocho mascaras sobre la misma cuadricula y se deja puesta
  // la mejor: aplicar una mascara dos veces la deshace.
  let mejor = { mascara: 0, castigo: Infinity };
  for (let k = mascara ?? 0; k < 8; k++) {
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) if (!fija[y][x] && MASCARAS[k](y, x)) m[y][x] ^= 1;
    }
    ponerFormato(m, n, nivel, k);
    const c = castigo(m, n);
    if (c < mejor.castigo) mejor = { mascara: k, castigo: c };
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) if (!fija[y][x] && MASCARAS[k](y, x)) m[y][x] ^= 1;
    }
    if (mascara !== null) break;
  }
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) if (!fija[y][x] && MASCARAS[mejor.mascara](y, x)) m[y][x] ^= 1;
  }
  ponerFormato(m, n, nivel, mejor.mascara);

  return { modulos: m, n, version, nivel, mascara: mejor.mascara };
}

/**
 * El SVG: un solo `<path>` con un cuadrado por modulo oscuro, y el margen de
 * cuatro modulos que la norma pide (sin el, un lector pegado a un borde
 * impreso no encuentra el codigo).
 */
export function svg(modulos, { margen = 4, titulo = '' } = {}) {
  const n = modulos.length;
  const lado = n + margen * 2;
  const d = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (modulos[y][x]) d.push(`M${x + margen} ${y + margen}h1v1h-1z`);
    }
  }
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${lado} ${lado}"`,
    ` width="${lado * 8}" height="${lado * 8}" shape-rendering="crispEdges"`,
    titulo ? ` role="img" aria-label="${titulo}">` : '>',
    titulo ? `<title>${titulo}</title>` : '',
    `<rect width="${lado}" height="${lado}" fill="#fff"/>`,
    `<path fill="#000" d="${d.join('')}"/>`,
    '</svg>\n',
  ].join('');
}

// ------------------------------------------------------------ La linea de comandos
// `pathToFileURL` y no `file://` a mano: la ruta del proyecto tiene un
// espacio, que en una URL va escapado y no comparaba nunca.
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  let nivel = 'Q';
  let salida = null;
  const libres = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '-n') nivel = args[++i]?.toUpperCase();
    else if (args[i] === '-s') salida = args[++i];
    else libres.push(args[i]);
  }
  const url = libres[0];
  if (!url) {
    console.error('uso: node tools/qr.mjs <url> [-n L|M|Q|H] [-s archivo.svg]');
    process.exit(1);
  }
  const destino = salida ?? libres[1] ?? 'qr.svg';
  try {
    const { modulos, n, version, mascara } = qr(url, nivel);
    writeFileSync(destino, svg(modulos, { titulo: url }));
    console.log(`${destino}: ${url}`);
    console.log(`version ${version}-${nivel}, ${n}x${n} modulos, mascara ${mascara}`);
  } catch (e) {
    // Lo que puede salir mal aca es de uso —un nivel que no existe, una URL
    // que no entra—, y un volcado de Node no ayuda a nadie.
    console.error(e.message);
    process.exit(1);
  }
}
