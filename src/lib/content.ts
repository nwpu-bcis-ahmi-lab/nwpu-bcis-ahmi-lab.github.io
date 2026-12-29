/** 内容集合的统一读取与交叉关联：成员、成果、系统、活动只在各自的 .md 里维护一次 */
import { getCollection, type CollectionEntry } from 'astro:content';

export type Member = CollectionEntry<'members'>['data'];
export type Output = CollectionEntry<'outputs'>['data'];
export type System = CollectionEntry<'showcase'>['data'];
export type Activity = CollectionEntry<'activities'>['data'];

// 先按身份，再按 order、入组年份；同一级里有照片的排在前面，最后按拼音。不填 order 的新成员会排在同一身份的末尾
const RANK = ['pi', 'faculty', 'postdoc', 'phd', 'master', 'alumni'];
export const members = (await getCollection('members')).sort(
  (a, b) =>
    RANK.indexOf(a.data.role) - RANK.indexOf(b.data.role) ||
    a.data.order - b.data.order ||
    a.data.enrollmentYear - b.data.enrollmentYear ||
    Number(!a.data.avatar) - Number(!b.data.avatar) ||
    a.data.memberId.localeCompare(b.data.memberId),
);
/** 只知道年或年月时补成完整日期：只有年份的排在当年末尾，只有年月的取月中；没有日期的排在最后 */
export const fullDate = (d = '') => (d.length === 4 ? `${d}-12-20` : d.length === 7 ? `${d}-15` : d);
export const outputs = (await getCollection('outputs')).sort(
  (a, b) => fullDate(b.data.date).localeCompare(fullDate(a.data.date)) || a.data.outputId.localeCompare(b.data.outputId),
);
export const systems = (await getCollection('showcase', (s) => !s.data.draft)).sort((a, b) => a.data.order - b.data.order);
export const activities = (await getCollection('activities')).sort((a, b) => b.data.date.localeCompare(a.data.date) || a.id.localeCompare(b.id));

export const memberById = new Map(members.map((m) => [m.data.memberId, m.data]));
export const outputById = new Map(outputs.map((o) => [o.data.outputId, o.data]));

export const isCurrent = (m: Member) => m.role !== 'alumni';

export const CATEGORY = {
  paper: { label: '学术论文', short: '论文', people: '作者' },
  patent: { label: '发明专利', short: '专利', people: '发明人' },
  software: { label: '软件著作权', short: '软著', people: '完成人' },
  teaching: { label: '教改论文', short: '教改', people: '作者' },
} as const;
export type Category = keyof typeof CATEGORY;
export const CATEGORIES = Object.keys(CATEGORY) as Category[];
/** 论文类：有期刊、DOI、BibTeX */
export const isPaper = (c: Category) => c === 'paper' || c === 'teaching';

export const ACTIVITY = {
  conference: '学术会议',
  'academic-forum': '学术交流',
  project: '项目进展',
  'group-life': '团建活动',
  mentoring: '教书育人',
} as const;
/** 团队生活单独成页，其余类别放在会议活动页 */
export const isLife = (a: Activity) => a.category === 'group-life' || a.category === 'mentoring';
export const activityHref = (a: Activity) => `/${isLife(a) ? 'life' : 'activities'}/#${a.activityId}`;

export const outputsOf = (id: string) => outputs.filter((o) => o.data.authors.some((a) => a.memberId === id));

export function tally(list: typeof outputs) {
  const n = { paper: 0, patent: 0, software: 0, teaching: 0 };
  for (const o of list) n[o.data.category]++;
  return n;
}

/** 两两合作次数，键为 "idA|idB"（按成员排序） */
export function collaborations() {
  const order = new Map(members.map((m, i) => [m.data.memberId, i]));
  const pairs = new Map<string, number>();
  for (const o of outputs) {
    const ids = [...new Set(o.data.authors.map((a) => a.memberId).filter((x): x is string => Boolean(x && order.has(x))))].sort(
      (a, b) => order.get(a)! - order.get(b)!,
    );
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) {
        const k = `${ids[i]}|${ids[j]}`;
        pairs.set(k, (pairs.get(k) ?? 0) + 1);
      }
  }
  return pairs;
}

/** 英文型号开头的名称拆成型号与说明（如“NeuroSync 意念控制台”）；“AI 地震科普系统”这类全大写缩写开头的名称不拆 */
export function splitName(title: string): { name: string; rest: string } {
  const m = title.match(/^((?=[\x21-\x7e]*[a-z0-9])[\x21-\x7e]+(?: [A-Z][\x21-\x7e]*)*)\s+(.+)$/);
  return m ? { name: m[1], rest: m[2] } : { name: title, rest: '' };
}

/** 用于标题的中文数量：两、三、四…，超过十则用数字 */
export const zh = (n: number) => '零一两三四五六七八九十'[n] ?? String(n);

/** 2026-04-12 → 2026.04，只有年份时原样返回 */
export const ym = (date = '') => date.slice(0, 7).replace('-', '.');
/** 2026-04-12 → 2026.04.12 */
export const ymd = (date: string) => date.slice(0, 10).replaceAll('-', '.');
