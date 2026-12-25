/** 大窗口里版面随根字号等比放大（见 global.css 的 html）；画布里的线宽与文字乘上同一倍数，才不会显得又细又小 */
export const zoom = () => Math.max(1, parseFloat(getComputedStyle(document.documentElement).fontSize) / 16);
