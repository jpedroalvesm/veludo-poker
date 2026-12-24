/** Gera veludo-poker-<versão>.zip com tudo o que é preciso para jogar e desenvolver, sem dados locais. Uso: npm run pacote */
import { readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';

const root = fileURLToPath(new URL('..', import.meta.url));
const { version } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const LEFT_OUT = [/^node_modules$/, /^\.git$/, /^\.execucao$/, /^\.env$/, /^cloudflared(\.exe)?$/, /^database\/.*\.db/, /^veludo-poker-.*\.zip$/, /(^|\/)\.DS_Store$/];

/** @returns {Promise<string[]>} caminhos relativos, com barras normais */
async function list(folder = '') {
  const found = [];
  for (const entry of (await readdir(join(root, folder), { withFileTypes: true })).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const path = folder ? `${folder}/${entry.name}` : entry.name;
    if (LEFT_OUT.some((rule) => rule.test(path))) continue;
    if (entry.isDirectory()) found.push(...await list(path));
    else if (entry.isFile()) found.push(path);
  }
  return found;
}

/** Data no formato do ZIP (MS-DOS). @param {Date} d */
const dosTime = (d) => [(d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()];

const files = await list();
const parts = [], index = [];
let offset = 0;
for (const path of files) {
  const data = await readFile(join(root, path)), packed = deflateRawSync(data, { level: 9 });
  const name = Buffer.from(`veludo-poker/${path}`);
  const [time, date] = dosTime((await stat(join(root, path))).mtime);
  // Versão mínima, nomes em UTF-8, deflate, hora, data, verificação e tamanhos: iguais nos dois cabeçalhos.
  const common = Buffer.alloc(26);
  [20, 0x0800, 8, time, date].forEach((value, i) => common.writeUInt16LE(value, i * 2));
  [crc32(data), packed.length, data.length].forEach((value, i) => common.writeUInt32LE(value, 10 + i * 4));
  common.writeUInt16LE(name.length, 22);
  parts.push(Buffer.from('PK\x03\x04', 'latin1'), common, name, packed);
  const tail = Buffer.alloc(14);
  tail.writeUInt32LE(offset, 10);
  index.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), common, tail, name);
  offset += 4 + common.length + name.length + packed.length;
}
const directory = Buffer.concat(index), end = Buffer.alloc(18);
end.writeUInt16LE(files.length, 4);
end.writeUInt16LE(files.length, 6);
end.writeUInt32LE(directory.length, 8);
end.writeUInt32LE(offset, 12);
const out = join(root, `veludo-poker-${version}.zip`);
const zip = Buffer.concat([...parts, directory, Buffer.from('PK\x05\x06', 'latin1'), end]);
await writeFile(out, zip);
console.log(`${out}: ${files.length} arquivos, ${(zip.length / 1048576).toFixed(1)} MB`);
