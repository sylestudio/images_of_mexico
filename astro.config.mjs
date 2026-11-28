import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';

/**
 * Sitio estatico, sin adapter: la pagina se prerenderiza como HTML y el motor
 * de acuarela corre en el navegador (los `<script>` de los `.astro` son
 * client-only). Los registros no estan en el HTML: hoy salen del
 * `localStorage` del dispositivo, del banco simulado y de Supabase, que se
 * consulta en runtime desde el cliente. En los dos casos el HTML
 * cacheado nunca queda viejo.
 *
 * Si algun dia el alta necesita pasar por un endpoint propio (rate limit,
 * captcha), se instala un adapter y se marca ESA sola ruta con
 * `export const prerender = false`. El resto sigue estatico.
 */

/**
 * Para mostrar el mural fuera de esta maquina (celular en la misma red, o un
 * tunel de cloudflared) el dev server tiene que dejar de ser privado en dos
 * sentidos distintos:
 *
 *   - `server.host: true` lo pone a escuchar en todas las interfaces. Por
 *     default queda solo en loopback y ademas solo en IPv6 (`[::1]:4321`),
 *     asi que `cloudflared --url http://localhost:4321` ---que resuelve a
 *     127.0.0.1--- no se podia conectar.
 *   - `vite.server.allowedHosts` desbloquea el `Host` con el que entra el
 *     tunel. Vite rechaza hosts que no conoce (defensa contra DNS rebinding)
 *     y respondia "Blocked request" en vez de la pagina.
 *
 * Esto es solo para `astro dev`; el build sale estatico y no lleva server.
 */
/**
 * El dominio con el que se arman las URLs absolutas del `<head>`: `canonical`,
 * `og:url` y `og:image` (ver `src/layouts/Base.astro`). Sin esto `Astro.site`
 * es undefined y esas tres no se emiten —la tarjeta al compartir sale sin
 * imagen—, que es como estuvo hasta hoy.
 *
 * El valor por defecto es produccion. Lleva `SITE_URL` por delante porque los
 * dos despliegues tienen dominio propio (ver `wrangler.jsonc`):
 *
 *     mural.syle.studio        <- master
 *     test-mural.syle.studio   <- test
 *
 * Sin la variable, la pantalla de pruebas se anunciaria con la URL de
 * produccion: sus tarjetas y su `canonical` apuntando a otra parte. Basta con
 * ponerle `SITE_URL=https://test-mural.syle.studio/` en sus variables de
 * build. No lleva el prefijo `PUBLIC_` a proposito: esto no se lee en el
 * navegador, lo consume Astro al compilar.
 */
const SITIO = process.env.SITE_URL ?? 'https://mural.syle.studio/';

export default defineConfig({
  site: SITIO,
  output: 'static',
  server: { host: true },
  vite: {
    plugins: [tailwindcss()],
    server: {
      // El punto inicial cubre cualquier subdominio: los tuneles rapidos
      // estrenan nombre en cada arranque.
      allowedHosts: ['.trycloudflare.com', '.ngrok-free.app', '.ngrok.app', '.loca.lt'],
    },
  },
});
