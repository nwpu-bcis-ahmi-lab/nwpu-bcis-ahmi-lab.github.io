/** 阿里云 OSS 上的文件在条目里写作 oss:目录/文件名，这里换成完整地址。桶名与域名在 src/data/oss.json */
import oss from '../data/oss.json';

/** 绑定自定义域名后，把域名填进 oss.json 的 domain，全站地址随之切换 */
export const OSS_BASE = `https://${oss.domain || `${oss.bucket}.oss-${oss.region}.aliyuncs.com`}`;

export const isOss = (src: string) => src.startsWith('oss:');

export const assetUrl = (src: string) =>
  isOss(src) ? `${OSS_BASE}/${src.slice(4).split('/').map(encodeURIComponent).join('/')}` : src;

/** 按宽度取 WebP；小于目标宽度的图保持原尺寸 */
export const resized = (src: string, width: number) =>
  isOss(src) && /\.(jpe?g|png|webp)$/i.test(src) ? `${assetUrl(src)}?x-oss-process=image/auto-orient,1/resize,w_${width}/quality,Q_82/format,webp` : assetUrl(src);

/** 点开大图时使用的地址 */
export const fullSize = (src: string) => resized(src, 2400);
