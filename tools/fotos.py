#!/usr/bin/env python3
"""
Hornea las fotos de fondo de «La dieta de la milpa».

    python3 tools/fotos.py                      # las tres de public/dieta/
    python3 tools/fotos.py public/dieta/maiz.jpg

Las tres fotos se ven a pantalla completa, detras del texto, desenfocadas y
bajo un velo crema (`.dieta-foto` en `src/mural/mural.css`). Venian en 1200 a
1350 px y el desenfoque lo ponia el CSS, que es pagarlo dos veces:

  * **Los pixeles.** Un megapixel de foto para una imagen que, con 12 px de
    desenfoque, no conserva un solo detalle mas fino que dos docenas de
    pixeles de pantalla. Son 988 KB que el telefono baja, decodifica y
    guarda, tres veces, para no mostrar ninguno de esos detalles.
  * **El desenfoque.** `filter` no se aplica una vez: el navegador rehace la
    pasada cada vez que la capa se vuelve a componer, y estas tres capas son
    de pantalla completa y se estan relevando en un bucle de 21 s.

Horneandolo, el archivo lleva el desenfoque puesto y el CSS se queda sin
`filter`: ni la pasada ni los pixeles de mas.

**Como se eligen las medidas.** La foto se muestra con `object-fit: cover`
sobre el viewport, asi que la ampliacion es casi la misma en cualquier
pantalla —entre 3,9x en un telefono y 4,4x en un escritorio, por eso
`ESCALA_TIPICA`—. El desenfoque del CSS iba en pixeles de *pantalla*; dividido
por esa ampliacion queda en pixeles de *archivo*, que es con lo que se hornea.
`ANCHO` sale del mismo numero: con 12 px de desenfoque no queda informacion
por encima de un ciclo cada 24 px de pantalla, o sea unas 60 muestras a lo
ancho; 360 va holgado. En un monitor muy grande la ampliacion sube y el fondo
se ve algo mas suave que antes, que es lo de menos en un lavado de color bajo
un velo.

**Es idempotente y rescribe en el sitio**, como `tools/aligerar.mjs`: una foto
que ya esta por debajo de `ANCHO` se salta. El original no se guarda aparte a
proposito —dejarlo en `public/` seria seguir desplegando un mega que nadie
baja— y queda en el historial de git, que para eso esta:

    git show 61b84ce:public/dieta/maiz.jpg > maiz.jpg

Pide Pillow, como los demas horneados de `tools/`.
"""
import sys
from pathlib import Path

from PIL import Image, ImageEnhance, ImageFilter

RAIZ = Path(__file__).resolve().parent.parent
POR_DEFECTO = sorted((RAIZ / "public" / "dieta").glob("*.jpg"))

#: Ancho al que se guardan, en pixeles.
ANCHO = 360
#: Lo que el CSS desenfocaba, en pixeles de pantalla (era `blur(12px)`).
DESENFOQUE_CSS = 12.0
#: Cuanto se amplia la foto para cubrir el viewport. Ver el encabezado.
ESCALA_TIPICA = 4.2
#: Lo que el CSS desaturaba (era `saturate(0.95)`).
SATURACION = 0.95
#: Calidad del JPEG. Sobre una imagen desenfocada no hay detalle que perder.
CALIDAD = 82


def kb(n: int) -> str:
    return f"{n / 1024:.0f} KB"


def hornear(ruta: Path) -> None:
    antes = ruta.stat().st_size
    with Image.open(ruta) as src:
        img = src.convert("RGB")

    if img.width <= ANCHO:
        print(f"  {ruta.name}: ya horneada ({img.width} px), se salta")
        return

    alto = max(1, round(img.height * ANCHO / img.width))
    img = img.resize((ANCHO, alto), Image.LANCZOS)
    # El mismo orden que tenia el `filter` del CSS: primero el desenfoque.
    img = img.filter(ImageFilter.GaussianBlur(DESENFOQUE_CSS / ESCALA_TIPICA))
    img = ImageEnhance.Color(img).enhance(SATURACION)
    img.save(ruta, "JPEG", quality=CALIDAD, optimize=True, progressive=True)

    despues = ruta.stat().st_size
    print(
        f"  {ruta.name}: {ANCHO}x{alto} · {kb(antes)} -> {kb(despues)}"
        f" ({100 - despues * 100 // antes} % menos)"
    )


def main() -> None:
    rutas = [Path(a) for a in sys.argv[1:]] or POR_DEFECTO
    if not rutas:
        sys.exit("no hay fotos que hornear en public/dieta/")
    print(f"horneando {len(rutas)} foto(s):")
    for ruta in rutas:
        if not ruta.exists():
            print(f"  {ruta}: no esta, se salta")
            continue
        hornear(ruta)


if __name__ == "__main__":
    main()
