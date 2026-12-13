/**
 * Compone la imagen para compartir (WhatsApp, redes): el logotipo a la izquierda
 * y la foto de Jose, con sus colores algo suavizados, saliendo de un bocadillo.
 *
 * - scripts/compartir/base.svg: la imagen original de la marca, de donde salen el
 *   fondo, el icono y los textos ya convertidos a trazos.
 * - scripts/compartir/recorte-foto.png: máscara que separa a Jose del fondo de
 *   public/tu-foto-perfil.jpg. Si cambia la foto, hay que rehacerla.
 *
 * Uso: `node scripts/generate-share-image.mjs`
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ruta = (nombre) => fileURLToPath(new URL(`../${nombre}`, import.meta.url));
const ANCHO = 1200;
const ALTO = 630;

// Fondo claro y tinta de la portada, con el logotipo en su versión de color.
const COLOR = {
  fondo: '#e9f0f6',
  adorno: '#dbe7f2',
  bocadillo: '#a9cbec',
  nombre: '#132238',
  lema: '#33445c',
  dominio: '#1d5b9e',
};

// ----- Foto: recorte y color -----
const ESCALA = 0.28;
const FOTO = { x: 796, y: 78, ancho: Math.round(1200 * ESCALA), alto: Math.round(1600 * ESCALA) };
// Un toque del azul de la marca, para que la foto encaje sin parecer teñida.
const FILTRO = 0.1;
// Sombras, medios y luces de ese azul.
const TONOS = [
  [0, [38, 66, 104]],
  [0.5, [112, 145, 182]],
  [1, [243, 247, 251]],
];

const tono = (v) => {
  const i = v <= TONOS[1][0] ? 0 : 1;
  const [desde, a] = TONOS[i];
  const [hasta, b] = TONOS[i + 1];
  const t = (v - desde) / (hasta - desde);
  return a.map((c, k) => Math.round(c + (b[k] - c) * t));
};

const medidas = { width: FOTO.ancho, height: FOTO.alto, fit: 'fill' };
const grises = await sharp(ruta('public/tu-foto-perfil.jpg'))
  .resize(medidas)
  .greyscale()
  .normalise({ lower: 1, upper: 99 })
  .sharpen({ sigma: 0.8 })
  .toColourspace('b-w')
  .raw()
  .toBuffer();
const natural = await sharp(ruta('public/tu-foto-perfil.jpg'))
  .resize(medidas)
  .modulate({ saturation: 0.6, brightness: 1.08 })
  .removeAlpha()
  .toColourspace('srgb')
  .raw()
  .toBuffer();
const mascara = await sharp(ruta('scripts/compartir/recorte-foto.png'))
  .resize(medidas)
  .toColourspace('b-w')
  .raw()
  .toBuffer();

const pixeles = Buffer.alloc(FOTO.ancho * FOTO.alto * 4);
for (let i = 0; i < grises.length; i += 1) {
  // En los mechones translúcidos se cuela la pared clara del fondo: se aprieta
  // la máscara y se oscurecen un poco para que no quede halo alrededor del pelo.
  const opacidad = Math.max(0, (mascara[i] / 255 - 0.25) / 0.75);
  const luz = 0.55 + 0.45 * opacidad;
  const azul = tono((grises[i] / 255) * luz);
  const color = azul.map((c, k) =>
    Math.round(c * FILTRO + natural[i * 3 + k] * luz * (1 - FILTRO))
  );
  pixeles.set([...color, Math.round(opacidad * 255)], i * 4);
}
const foto = await sharp(pixeles, { raw: { width: FOTO.ancho, height: FOTO.alto, channels: 4 } })
  .png()
  .toBuffer();

// ----- Textos e icono de la imagen original -----
const base = readFileSync(ruta('scripts/compartir/base.svg'), 'utf8');
const inicioIcono = base.indexOf('<g transform="translate(490');
const inicioTexto = base.indexOf('<path d="M445.312');
const fondo = base
  .slice(base.indexOf('<rect width="1200"'), inicioIcono)
  .replace('#1d5b9e', COLOR.fondo)
  .replaceAll('#22659f', COLOR.adorno);
// El original lleva el bocadillo blanco con puntos azules: aquí va al revés.
const icono = base
  .slice(base.indexOf('>', inicioIcono) + 1, base.lastIndexOf('</g>', inicioTexto))
  .replace(/fill="(#ffffff|#1d5b9e)"/g, (_, c) => `fill="${c === '#ffffff' ? '#1d5b9e' : '#ffffff'}"`);
const trazos = base.slice(inicioTexto).match(/<path\b[^>]*>/g);
const xDe = (trazo) => Number(trazo.match(/d="M([\d.]+)/)[1]);
const deColor = (original, nuevo) =>
  trazos
    .filter((trazo) => trazo.includes(`fill="${original}"`))
    .map((trazo) => trazo.replace(original, nuevo));

const nombre = deColor('#fff', COLOR.nombre).join('');
const lema = deColor('#e3edf8', COLOR.lema);
const lema1 = lema.filter((trazo) => xDe(trazo) < 660).join('');
const lema2 = lema.filter((trazo) => xDe(trazo) > 660).join('');
const dominio = deColor('#f7b500', COLOR.dominio).join('');

/** Coloca un grupo: lleva el punto (x0, y0) del original a (x, y) con una escala. */
const colocar = (trazo, [x0, y0], [x, y], escala) =>
  `<g transform="translate(${x - x0 * escala},${y - y0 * escala}) scale(${escala})">${trazo}</g>`;

// ----- Bocadillo: misma silueta que el trasero del logotipo, más alto -----
const B = { izq: 750, der: 1130, arriba: 126, abajo: 522, radio: 84 };
// Por encima del borde solo asoma el pelo: a partir de aquí la foto sigue la
// curva del bocadillo, porque el original está cortado por la derecha.
const FIN_PELO = 1110;
const bocadillo = `M${B.izq + B.radio} ${B.arriba} H${B.der - B.radio}
  A${B.radio} ${B.radio} 0 0 1 ${B.der} ${B.arriba + B.radio} V${B.abajo - B.radio}
  A${B.radio} ${B.radio} 0 0 1 ${B.der - 64} ${B.abajo - 3} V574 L${B.der - 134} ${B.abajo}
  H${B.izq + B.radio} A${B.radio} ${B.radio} 0 0 1 ${B.izq} ${B.abajo - B.radio}
  V${B.arriba + B.radio} A${B.radio} ${B.radio} 0 0 1 ${B.izq + B.radio} ${B.arriba} Z`;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"
  viewBox="0 0 ${ANCHO} ${ALTO}" width="${ANCHO}" height="${ALTO}">
  ${fondo}
  <clipPath id="ventana">
    <rect x="${B.izq}" y="${B.arriba}" width="${B.der - B.izq}" height="${B.abajo - B.arriba}" rx="${B.radio}"/>
    <rect x="${B.izq}" y="0" width="${FIN_PELO - B.izq}" height="${B.arriba + B.radio}"/>
  </clipPath>
  <path d="${bocadillo}" fill="${COLOR.bocadillo}" stroke="${COLOR.bocadillo}" stroke-width="12" stroke-linejoin="round"/>
  <g clip-path="url(#ventana)">
    <image x="${FOTO.x}" y="${FOTO.y}" width="${FOTO.ancho}" height="${FOTO.alto}"
      xlink:href="data:image/png;base64,${foto.toString('base64')}"/>
  </g>
  ${colocar(icono, [9.4, 2], [80, 46], 1.12)}
  ${colocar(nombre, [421, 400.5], [78, 352], 1.65)}
  ${colocar(lema1, [296, 475.65], [80, 430], 1.5)}
  ${colocar(lema2, [665.6, 475.65], [80, 491], 1.5)}
  ${colocar(dominio, [536, 537.25], [80, 566], 1.35)}
</svg>`;

const destino = ruta('public/images/og/alamia-compartir.jpg');
const { size } = await sharp(Buffer.from(svg))
  .flatten({ background: COLOR.fondo })
  .jpeg({ quality: 88, mozjpeg: true, chromaSubsampling: '4:4:4' })
  .toFile(destino);
console.log(`${destino} (${Math.round(size / 1024)} kB)`);
