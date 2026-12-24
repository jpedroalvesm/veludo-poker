/**
 * Monta o cliente a partir de client/ e shared/:
 *  - public/               o que o servidor entrega (Solo e Online)
 *  - dist/veludo-solo.html um único arquivo com o modo Solo, que abre com dois cliques, sem servidor nem internet
 */
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const client = `${root}client/`;
const FONTS = [
  ['Bodoni Moda', 'bodoni-moda-latin-wght-normal.woff2', '400 900'],
  ['Hanken Grotesk', 'hanken-grotesk-latin-wght-normal.woff2', '100 900'],
];

/** No arquivo único, o modo Online é trocado por um aviso de que ele depende do servidor. */
const soloOnly = {
  name: 'somente-solo',
  setup(b) {
    b.onResolve({ filter: /\/online\/index\.js$/ }, () => ({ path: `${client}js/online/unavailable.js` }));
  },
};

async function script(plugins = []) {
  const out = await build({
    entryPoints: [`${client}js/main.js`], bundle: true, format: 'iife', target: 'es2022', charset: 'utf8',
    write: false, legalComments: 'none', plugins, define: { 'process.env.NODE_ENV': '"production"' },
  });
  return out.outputFiles[0].text;
}

async function styles(url) {
  const sheets = (await readdir(`${client}css`)).filter((f) => f.endsWith('.css')).sort();
  const css = (await Promise.all(sheets.map((f) => readFile(`${client}css/${f}`, 'utf8')))).join('\n');
  const faces = await Promise.all(FONTS.map(async ([family, file, weight]) =>
    `@font-face{font-family:"${family}";font-weight:${weight};font-display:block;src:url(${await url(file)}) format("woff2")}`));
  return `${faces.join('\n')}\n${css}`;
}

const fingerprint = (text) => createHash('sha256').update(text).digest('hex').slice(0, 10);

/** Página única, com tudo embutido. */
export async function bundleSolo() {
  const [code, css, page, icon] = await Promise.all([
    script([soloOnly]),
    styles(async (file) => `data:font/woff2;base64,${(await readFile(`${client}assets/fonts/${file}`)).toString('base64')}`),
    readFile(`${client}index.html`, 'utf8'), readFile(`${client}assets/icone.svg`),
  ]);
  return page
    .replace('/icone.svg', () => `data:image/svg+xml;base64,${icon.toString('base64')}`)
    .replace('/*CSS*/', () => css)
    // "</script" dentro do código encerraria a tag antes da hora.
    .replace('/*JS*/', () => code.replaceAll('</script', '<\\/script'));
}

/** Arquivos separados, para o servidor. */
async function writePublic() {
  const out = `${root}public/`;
  const [code, css, page] = await Promise.all([script(), styles(async (file) => `/fonts/${file}`), readFile(`${client}index.html`, 'utf8')]);
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  await cp(`${client}assets/fonts`, `${out}fonts`, { recursive: true });
  await cp(`${client}assets/icone.svg`, `${out}icone.svg`);
  await writeFile(`${out}app.js`, code);
  await writeFile(`${out}app.css`, css);
  await writeFile(`${out}index.html`, page
    .replace('<style>/*CSS*/</style>', () => `<link rel="stylesheet" href="/app.css?v=${fingerprint(css)}">`)
    .replace('<script>/*JS*/</script>', () => `<script src="/app.js?v=${fingerprint(code)}"></script>`));
  return Buffer.byteLength(code) + Buffer.byteLength(css);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [html, size] = await Promise.all([bundleSolo(), writePublic()]);
  await mkdir(`${root}dist`, { recursive: true });
  await writeFile(`${root}dist/veludo-solo.html`, html);
  const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
  console.log(`public/ (servidor): ${kb(size)} de código e estilos\ndist/veludo-solo.html: ${kb(Buffer.byteLength(html))}`);
}
