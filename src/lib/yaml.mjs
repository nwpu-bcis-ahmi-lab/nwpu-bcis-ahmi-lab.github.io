/**
 * 只覆盖本站数据文件所需的 YAML 输出。字符串统一用双引号（与 JSON 转义兼容），
 * 因此标题中的冒号、引号、反斜杠、# 等都不会破坏格式。
 */

/** @param {unknown} v @param {number} pad */
function scalar(v, pad) {
  if (typeof v === 'string' && v.includes('\n')) {
    const ind = ' '.repeat(pad + 2);
    return '|\n' + v.replace(/\r/g, '').trim().split('\n').map((l) => (l ? ind + l.replace(/\t/g, '  ') : '')).join('\n');
  }
  return typeof v === 'string' ? JSON.stringify(v) : String(v);
}

/** @param {Record<string, any>} obj @param {number} [pad] @returns {string} */
export function toYaml(obj, pad = 0) {
  const ind = ' '.repeat(pad);
  let out = '';
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v)) {
      if (!v.length) continue;
      out += `${ind}${k}:\n`;
      for (const item of v) {
        if (item && typeof item === 'object') out += `${ind}  - ${toYaml(item, pad + 4).slice(pad + 4)}`;
        else out += `${ind}  - ${scalar(item, pad + 2)}\n`;
      }
    } else if (typeof v === 'object') {
      const inner = toYaml(v, pad + 2);
      if (inner) out += `${ind}${k}:\n${inner}`;
    } else out += `${ind}${k}: ${scalar(v, pad)}\n`;
  }
  return out;
}

/** @param {Record<string, any>} data @param {string} [body] */
export const toMarkdown = (data, body = '') => `---\n${toYaml(data)}---\n${body.trim() ? `\n${body.trim()}\n` : ''}`;
