#!/usr/bin/env node
/**
 * 批量导入论文：npm run import:bib -- ./papers.bib
 *
 * 每个条目生成 src/content/outputs/ 下的一份数据文件。作者按 src/content/members 中的英文名
 * 自动匹配到组内成员并保持署名顺序；已存在的文件不会被覆盖。
 */
import fs from 'node:fs';
import path from 'node:path';
import { isConference, nameKey, parseBibtex, slug, splitAuthors, venueOf } from '../src/lib/bibtex.mjs';
import { toMarkdown } from '../src/lib/yaml.mjs';

const input = process.argv[2];
if (!input || !fs.existsSync(input)) {
  console.log('用法：npm run import:bib -- <论文列表.bib>');
  process.exit(input ? 1 : 0);
}

const membersDir = path.resolve('src/content/members');
const outDir = path.resolve('src/content/outputs');
const pick = (text, key) => text.match(new RegExp(`^${key}:\\s*["']?(.+?)["']?\\s*$`, 'm'))?.[1];
const members = new Map(
  fs
    .readdirSync(membersDir)
    .filter((f) => f.endsWith('.md'))
    .map((f) => {
      const text = fs.readFileSync(path.join(membersDir, f), 'utf8');
      return [nameKey(pick(text, 'enName') ?? ''), pick(text, 'memberId')];
    }),
);

let added = 0;
for (const e of parseBibtex(fs.readFileSync(input, 'utf8'))) {
  if (!e.fields.title) continue;
  const year = Number(e.fields.year?.match(/\d{4}/)?.[0]) || new Date().getFullYear();
  const id = `paper-${year}-${slug(e.key)}`;
  const file = path.join(outDir, `${id}.md`);
  if (fs.existsSync(file)) {
    console.log(`跳过  ${id}.md（已存在）`);
    continue;
  }
  const authors = splitAuthors(e.fields.author ?? '').map((name, i) => ({
    memberId: members.get(nameKey(name)),
    name, // 保留发表时的署名
    role: i === 0 ? '第一作者' : undefined,
  }));
  const data = {
    outputId: id,
    title: e.fields.title,
    category: 'paper',
    subType: isConference(e) ? '会议论文' : '期刊论文',
    year,
    date: String(year),
    featured: false,
    authors: authors.length ? authors : [{ name: '待补充' }],
    venue: venueOf(e),
    doi: e.fields.doi?.replace(/^https?:\/\/(dx\.)?doi\.org\//, ''),
    pdfUrl: /doi\.org/.test(e.fields.url ?? '') ? undefined : e.fields.url,
    abstract: e.fields.abstract,
    summary: e.fields.abstract ? undefined : '待补充摘要。',
    bibtex: e.raw,
  };
  fs.writeFileSync(file, toMarkdown(data), 'utf8');
  added++;
  console.log(`新增  ${id}.md（匹配到 ${authors.filter((a) => a.memberId).length} 位组内作者）`);
}
console.log(`完成，共新增 ${added} 篇。请补充摘要、研究方向（researchArea）与准确日期。`);
