/** 响应式图片的输出宽度。src/lib/media.ts 与构建集成共用，保证 srcset 与文件一一对应。 */
const STEPS = [480, 960, 1600];

/** @param {number} original 原图宽度 */
export function variantWidths(original) {
  const widths = STEPS.filter((w) => w < original);
  widths.push(Math.min(original, STEPS[STEPS.length - 1]));
  return [...new Set(widths)];
}

/** @param {string} src 以 /media/ 开头的路径 @param {number} width */
export function variantUrl(src, width) {
  return src.replace(/^\/media\//, '/media/_w/').replace(/\.(jpe?g|png)$/i, `-${width}.webp`);
}
