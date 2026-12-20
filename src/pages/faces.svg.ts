import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { topomapSymbol } from '../lib/topomap';

/** 没有照片的成员共用一张 SVG 雪碧图，页面通过 <use> 引用并继承主题色 */
export const GET: APIRoute = async () => {
  const members = await getCollection('members', (m) => !m.data.avatar);
  const symbols = members.map((m) => topomapSymbol(m.data.memberId)).join('');
  return new Response(`<svg xmlns="http://www.w3.org/2000/svg">${symbols}</svg>`, {
    headers: { 'content-type': 'image/svg+xml; charset=utf-8' },
  });
};
