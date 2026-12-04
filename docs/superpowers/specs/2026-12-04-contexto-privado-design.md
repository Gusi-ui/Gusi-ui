# Página privada de documentos de contexto — diseño

## Intención
Tener en alamia.es una página, accesible solo por enlace y con contraseña, donde
colgar textos de contexto para copiarlos y pegarlos en otro sitio. Los textos
cambian poco (se sustituyen de vez en cuando).

## Objetivos
- Ruta no enlazada ni en el sitemap, con `noindex`.
- Contraseña comprobada en el servidor; sin sesión válida no se entrega contenido.
- Cada documento: título, texto, botón **Copiar texto** y botón **Copiar enlace**
  (enlace directo a ese documento; quien lo recibe escribe la contraseña y entra en él).
- Documentos fuera del repo (es público): viven en KV.

## No objetivos
Editor web, archivos binarios (PDF, imágenes), varios usuarios, enlaces sin contraseña.

## Enfoques
- **A (elegido): carpeta local `contexto/` (ignorada por git) + script que sube a KV.**
  Encaja con cambios ocasionales; no añade superficie de escritura en la web.
- B: editor dentro de la página. Más cómodo para cambios frecuentes, pero más código
  y una ruta de escritura que proteger. Descartado por ahora.
- Página estática de Astro con contraseña en cliente: descartado, el contenido
  quedaría en `dist/` y en el repo.

## Diseño
- El Worker atiende `/<CONTEXTO_PATH>/` (secret, p. ej. `contexto-k7q2m9`) antes de los assets.
  Sin el secret configurado, la ruta no existe (404 normal).
- `GET`: con cookie válida → HTML con los documentos; sin ella → formulario de contraseña.
- `POST` (formulario): compara la contraseña (`CONTEXTO_PASSWORD`, secret) en tiempo
  constante; si es correcta, cookie `__Host-ctx` firmada con HMAC-SHA256 (12 h,
  HttpOnly, Secure, SameSite=Strict) y redirección 303 a la misma ruta. Se limitan los
  fallos a 10 por hora e IP (KV).
- Enlace por documento: `/<ruta>/#<slug>`; el fragmento sobrevive al login.
- Datos: clave KV `contexto:docs` en `REVIEWS_KV` = `[{slug,title,content,updated}]`.
- Script `pnpm contexto:subir [--env staging]`: lee `contexto/*.md|*.txt`, nombre de
  archivo → título, y sube el JSON con `wrangler kv key put --remote`.
- Cabeceras: `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`, CSP propia
  con nonce para el script de copiar.
- Producción y staging con secrets y KV propios.
