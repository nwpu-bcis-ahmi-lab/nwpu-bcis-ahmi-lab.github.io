/**
 * 照片显影：滚动进入视野后由灰渐渐转彩，显色后不再变回，停下来看时一定是彩色。
 * 灰阶的起始状态由 <html data-develop> 开启（见 BaseLayout），系统设置为“减少动态效果”时不启用，直接显示彩色。
 */
if ('develop' in document.documentElement.dataset) {
  /** 图片还没下载完就先等着，否则颜色在图片出现之前就已经变完了 */
  const loaded = (box: Element) =>
    new Promise<void>((ok) => {
      const img = box.querySelector('img');
      if (!img || img.complete) return ok();
      img.addEventListener('load', () => ok(), { once: true });
      img.addEventListener('error', () => ok(), { once: true });
    });

  const watch = new IntersectionObserver(
    (entries) => {
      const fresh = entries.filter((e) => e.isIntersecting);
      // 同时进入视野的几张，从上到下、从左到右依次显色
      fresh.sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top || a.boundingClientRect.left - b.boundingClientRect.left);
      fresh.forEach(({ target }, i) => {
        watch.unobserve(target);
        void loaded(target).then(() => setTimeout(() => target.setAttribute('data-seen', ''), 140 * i));
      });
    },
    { threshold: 0.35 },
  );
  for (const box of document.querySelectorAll('.photo')) watch.observe(box);
}
