/** 视频弹窗、图片浏览、复制提示：全部用事件委托，页面里只需写 data-* 属性 */
const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<T>(s)!;

const toast = $('#toast');
let timer = 0;
export function notify(text: string) {
  toast.textContent = text;
  toast.dataset.show = '';
  clearTimeout(timer);
  timer = window.setTimeout(() => delete toast.dataset.show, 2200);
}
document.addEventListener('notify', (e) => notify((e as CustomEvent<string>).detail));

export async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // 非 https 环境下没有 clipboard API
    const t = document.createElement('textarea');
    t.value = text;
    t.style.position = 'fixed';
    t.style.opacity = '0';
    document.body.append(t);
    t.select();
    document.execCommand('copy');
    t.remove();
  }
}

// ---------- 视频 ----------
const video = $<HTMLDialogElement>('#dlg-video');
function openVideo(b: HTMLElement) {
  const { title = '', bvid, url, poster, desc = '', source } = b.dataset;
  const stage = $('[data-stage]', video);
  const pending = $('[data-pending]', video);
  $('#dlg-video-title', video).textContent = title;
  $('[data-desc]', video).textContent = desc;
  stage.replaceChildren();
  const ready = Boolean(bvid || url);
  stage.classList.toggle('hidden', !ready);
  pending.classList.toggle('hidden', ready);
  pending.classList.toggle('flex', !ready);
  if (bvid) {
    const f = document.createElement('iframe');
    f.src = `https://player.bilibili.com/player.html?bvid=${encodeURIComponent(bvid)}&autoplay=1&danmaku=0&high_quality=1`;
    f.allow = 'autoplay; fullscreen';
    f.title = title;
    f.className = 'h-full w-full border-0';
    stage.append(f);
  } else if (url) {
    const v = document.createElement('video');
    v.src = url;
    v.controls = true;
    v.setAttribute('controlslist', 'nodownload');
    v.autoplay = true;
    v.playsInline = true;
    if (poster) v.poster = poster;
    v.className = 'h-full w-full';
    stage.append(v);
  } else {
    $('[data-source]', video).textContent = source ?? '';
  }
  video.showModal();
}
video.addEventListener('close', () => $('[data-stage]', video).replaceChildren());
// 视频只供在线观看：播放器菜单里不放下载，右键也不给“视频另存为”；直接打开视频地址由 OSS 防盗链拒绝（见 README）
document.addEventListener('contextmenu', (e) => {
  if (e.target instanceof HTMLVideoElement) e.preventDefault();
}, true);

// ---------- 图片 ----------
const photo = $<HTMLDialogElement>('#dlg-photo');
let set: HTMLAnchorElement[] = [];
let at = 0;
function showPhoto(i: number) {
  at = (i + set.length) % set.length;
  const a = set[at];
  const img = $<HTMLImageElement>('[data-img]', photo);
  img.src = a.href;
  img.alt = a.dataset.caption ?? '';
  $('[data-caption]', photo).textContent = a.dataset.caption ?? '';
  $('[data-count]', photo).textContent = set.length > 1 ? `${at + 1} / ${set.length}` : '';
  for (const s of ['[data-prev]', '[data-next]']) $(s, photo).classList.toggle('hidden', set.length < 2);
}
$('[data-prev]', photo).addEventListener('click', () => showPhoto(at - 1));
$('[data-next]', photo).addEventListener('click', () => showPhoto(at + 1));
photo.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft') showPhoto(at - 1);
  if (e.key === 'ArrowRight') showPhoto(at + 1);
});

for (const d of [video, photo]) {
  d.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t === d || t.closest('[data-close]')) d.close();
  });
}

document.addEventListener('click', async (e) => {
  const t = e.target as HTMLElement;
  const v = t.closest<HTMLElement>('[data-video]');
  if (v) return openVideo(v);
  const p = t.closest<HTMLAnchorElement>('a[data-lightbox]');
  if (p && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    e.preventDefault();
    const g = p.dataset.lightbox;
    set = g ? [...document.querySelectorAll<HTMLAnchorElement>(`a[data-lightbox="${CSS.escape(g)}"]`)] : [p];
    showPhoto(Math.max(0, set.indexOf(p)));
    photo.showModal();
    return;
  }
  const c = t.closest<HTMLElement>('[data-copy]');
  if (c) {
    await copy(c.dataset.copy ?? '');
    notify(c.dataset.copied ?? '已复制');
  }
});
