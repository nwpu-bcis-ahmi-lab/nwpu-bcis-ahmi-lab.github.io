/**
 * BibTeX 解析，供填报页与 scripts/import-bibtex.mjs 共用。
 * 支持嵌套花括号、引号、数字取值与常见 LaTeX 重音写法。
 *
 * @typedef {{ type: string, key: string, raw: string, fields: Record<string, string> }} BibEntry
 */

const ACCENT = { '"': '̈', "'": '́', '`': '̀', '^': '̂', '~': '̃', c: '̧', v: '̌', '=': '̄', '.': '̇' };

/** @param {string} s */
function clean(s) {
  return s
    .replace(/\{?\\(["'`^~=.]|[cv](?=[\s{]))\s*\{?([a-zA-Z])\}?\}?/g, (_, a, ch) => (ch + ACCENT[/** @type {keyof typeof ACCENT} */ (a)]).normalize('NFC'))
    .replace(/\\([&%$#_])/g, '$1')
    .replace(/--/g, '–')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** @param {string} text @returns {BibEntry[]} */
export function parseBibtex(text) {
  const out = [];
  const head = /@(\w+)\s*\{\s*([^,\s]+)\s*,/g;
  let m;
  while ((m = head.exec(text))) {
    if (/^(comment|string|preamble)$/i.test(m[1])) continue;
    let i = head.lastIndex;
    /** @type {Record<string, string>} */
    const fields = {};
    while (i < text.length) {
      const f = /^[\s,]*([\w-]+)\s*=\s*/.exec(text.slice(i));
      if (!f) break;
      i += f[0].length;
      let value = '';
      if (text[i] === '{') {
        let depth = 0;
        const start = i;
        for (; i < text.length; i++) {
          if (text[i] === '\\') { i++; continue; }
          if (text[i] === '{') depth++;
          else if (text[i] === '}' && --depth === 0) { i++; break; }
        }
        value = text.slice(start + 1, i - 1);
      } else if (text[i] === '"') {
        const start = ++i;
        for (; i < text.length && text[i] !== '"'; i++) if (text[i] === '\\') i++;
        value = text.slice(start, i++);
      } else {
        const bare = /^[^,}\s]+/.exec(text.slice(i));
        value = bare ? bare[0] : '';
        i += value.length;
      }
      fields[f[1].toLowerCase()] = clean(value);
    }
    const end = text.indexOf('}', i);
    const stop = end === -1 ? text.length : end + 1;
    out.push({ type: m[1].toLowerCase(), key: m[2], raw: text.slice(m.index, stop).trim(), fields });
    head.lastIndex = stop;
  }
  return out;
}

/** "Lin, Zhiyuan and Haoran Luo" → ["Zhiyuan Lin", "Haoran Luo"] @param {string} value */
export function splitAuthors(value) {
  return value
    .split(/\s+and\s+/i)
    .map((a) => {
      const [last, first] = a.split(',').map((s) => s.trim());
      return first ? `${first} ${last}` : last;
    })
    .filter((a) => a && a.toLowerCase() !== 'others');
}

/** 忽略大小写、连字符与名姓顺序的比较键 @param {string} name */
export const nameKey = (name) => name.toLowerCase().replace(/[-'’.]/g, '').split(/\s+/).sort().join(' ');

/** @param {BibEntry} e */
export const venueOf = (e) => e.fields.journal || e.fields.booktitle || e.fields.publisher || '';
/** @param {BibEntry} e */
export const isConference = (e) => /inproceedings|conference|proceedings/.test(e.type);
/** @param {string} s */
export const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
