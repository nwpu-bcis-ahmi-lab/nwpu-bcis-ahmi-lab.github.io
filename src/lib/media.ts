import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { variantUrl, variantWidths } from '../../integrations/media-widths.mjs';
import known from '../data/oss-images.json';
import { assetUrl, isOss, resized } from './oss';

export interface MediaInfo {
  src: string;
  width: number;
  height: number;
  srcset?: string;
}

const cache = new Map<string, Promise<MediaInfo>>();

/**
 * 图片的真实尺寸与多档地址。两种写法都可以：
 *   oss:activities/xxx.jpg   存在阿里云 OSS，多档 WebP 由 OSS 实时生成
 *   /media/activities/xxx.jpg  存在仓库 public/ 下，多档 WebP 在构建时生成
 */
export function mediaInfo(src: string): Promise<MediaInfo> {
  let hit = cache.get(src);
  if (!hit) {
    hit = isOss(src) ? remote(src) : local(src);
    cache.set(src, hit);
  }
  return hit;
}

async function remote(src: string): Promise<MediaInfo> {
  const [width, height] = await remoteSize(src);
  // 头像等小图多给一档 240
  const widths = [...new Set([Math.min(240, width), ...variantWidths(width)])];
  return {
    src: resized(src, widths[Math.min(2, widths.length - 1)]),
    width,
    height,
    srcset: widths.map((w: number) => `${resized(src, w)} ${w}w`).join(', '),
  };
}

/** 用 npm run oss 上传的图片已登记尺寸；在 OSS 控制台手动上传的，构建时向 OSS 查询一次 */
async function remoteSize(src: string): Promise<[number, number]> {
  const size = (known as Record<string, number[]>)[src.slice(4)];
  if (size) return [size[0], size[1]];
  try {
    const r = await fetch(`${assetUrl(src)}?x-oss-process=image/info`, {
      headers: { referer: `${process.env.SITE_URL || 'http://localhost:4321'}/` }, // 防盗链只放行网站来源
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) throw new Error(String(r.status));
    const i = (await r.json()) as Record<string, { value: string }>;
    return [Number(i.ImageWidth.value), Number(i.ImageHeight.value)];
  } catch (e) {
    console.warn(`[media] OSS 上找不到图片 ${src}（${(e as Error).message}）`);
    return [1600, 1000];
  }
}

async function local(src: string): Promise<MediaInfo> {
  const fallback = { src, width: 1600, height: 900 };
  if (!src.startsWith('/')) return fallback;
  const file = path.join(process.cwd(), 'public', decodeURIComponent(src));
  try {
    const buf = await fs.readFile(file);
    const { width, height } = await sharp(buf).metadata();
    if (!width || !height) return fallback;
    const raster = /\.(jpe?g|png)$/i.test(src) && src.startsWith('/media/');
    if (!raster || import.meta.env.DEV) return { src, width, height };
    const srcset = variantWidths(width)
      .map((w: number) => `${variantUrl(src, w)} ${w}w`)
      .join(', ');
    return { src, width, height, srcset };
  } catch {
    console.warn(`[media] 找不到图片 public${src}`);
    return fallback;
  }
}
