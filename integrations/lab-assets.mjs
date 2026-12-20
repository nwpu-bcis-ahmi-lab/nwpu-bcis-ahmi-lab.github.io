/**
 * 构建期资源处理（只在 `npm run build` 时运行，开发模式直接使用原始文件）：
 *   1. 标题字体：扫描构建出的 HTML，只保留 .font-song 与 .font-display 里真正出现的字形
 *   2. 图片：public/media 下的 JPG / PNG 自动生成多档 WebP，成员上传原图即可
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import subsetFont from 'subset-font';
import { variantUrl, variantWidths } from './media-widths.mjs';

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const TAG = /<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1>|<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>|([^<]+)/g;

const decode = (s) =>
  s
    .replace(/&#x([\da-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, ' ');

/** 收集 class 含指定类名的元素内的全部文字 */
function collectText(html, cls, into) {
  const uses = new RegExp(`\\bclass\\s*=\\s*(?:"[^"]*(?<![\\w-])${cls}(?![\\w-])|'[^']*(?<![\\w-])${cls}(?![\\w-]))`);
  const stack = [];
  let depth = 0;
  for (const m of html.matchAll(TAG)) {
    const [, , close, name, attrs, text] = m;
    if (text !== undefined) {
      if (depth > 0) for (const ch of decode(text)) into.add(ch);
      continue;
    }
    if (!name) continue;
    const tag = name.toLowerCase();
    if (close) {
      for (let i = stack.length - 1; i >= 0; i--) {
        const top = stack.pop();
        if (top.song) depth--;
        if (top.tag === tag) break;
      }
      continue;
    }
    if (VOID.has(tag) || /\/\s*$/.test(attrs)) continue;
    const song = uses.test(attrs);
    if (song) depth++;
    stack.push({ tag, song });
  }
}

async function walk(dir) {
  const out = [];
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else out.push(p);
  }
  return out;
}

async function subsetTitleFont(name, cls, files, log) {
  const font = files.find((f) => new RegExp(`[\\\\/]${name}\\.[\\w-]+\\.woff2$`).test(f));
  if (!font) return log.warn(`未找到标题字体 ${name}，跳过子集化`);
  const chars = new Set('0123456789.,:%+-–—·×/ （），。、：；？！“”《》…');
  for (const f of files.filter((f) => f.endsWith('.html'))) collectText(await fs.readFile(f, 'utf8'), cls, chars);
  const text = [...chars].filter((c) => c >= ' ').sort().join('');

  const source = await fs.readFile(font);
  const subset = await subsetFont(source, text, { targetFormat: 'woff2' });
  const hash = crypto.createHash('sha256').update(subset).digest('hex').slice(0, 8);
  const oldName = path.basename(font);
  const newName = `${name}.${hash}.woff2`;
  await fs.writeFile(path.join(path.dirname(font), newName), subset);
  if (newName !== oldName) await fs.rm(font);
  for (const f of files.filter((f) => /\.(html|css|js)$/.test(f))) {
    const s = await fs.readFile(f, 'utf8');
    if (s.includes(oldName)) await fs.writeFile(f, s.replaceAll(oldName, newName));
  }
  log.info(`标题字体 ${name}：${text.length} 个字形，${(source.length / 1024).toFixed(0)} KB → ${(subset.length / 1024).toFixed(0)} KB`);
}

async function buildMedia(dist, files, log) {
  const root = path.join(dist, 'media');
  const images = files.filter((f) => f.startsWith(root) && /\.(jpe?g|png)$/i.test(f) && !f.includes(`${path.sep}_w${path.sep}`));
  let before = 0;
  let after = 0;
  for (const file of images) {
    const src = '/media/' + path.relative(root, file).split(path.sep).join('/');
    const input = await fs.readFile(file);
    const { width = 0 } = await sharp(input).metadata();
    before += input.length;
    const widths = variantWidths(width);
    for (const w of widths) {
      const out = path.join(dist, variantUrl(src, w));
      await fs.mkdir(path.dirname(out), { recursive: true });
      const info = await sharp(input).rotate().resize({ width: w }).webp({ quality: 78, effort: 5 }).toFile(out);
      if (w === widths[Math.min(1, widths.length - 1)]) after += info.size;
    }
  }
  if (images.length) log.info(`图片：${images.length} 张，原图 ${(before / 1024).toFixed(0)} KB，常用尺寸合计 ${(after / 1024).toFixed(0)} KB`);
}

export default function labAssets() {
  return {
    name: 'lab-assets',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const dist = fileURLToPath(dir);
        const files = await walk(dist);
        await subsetTitleFont('LabSong', 'font-song', files, logger);
        await subsetTitleFont('LabSongDisplay', 'font-display', await walk(dist), logger);
        await buildMedia(dist, files, logger);
      },
    },
  };
}
