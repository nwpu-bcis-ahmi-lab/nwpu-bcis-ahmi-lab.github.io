import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const members = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/members' }),
  schema: z.object({
    memberId: z.string(),
    name: z.string(),
    enName: z.string(),
    role: z.enum(['pi', 'faculty', 'postdoc', 'phd', 'master', 'alumni']),
    title: z.string(),
    enrollmentYear: z.number(),
    graduationYear: z.number().optional(),
    destination: z.string().optional(),
    order: z.number().default(99),
    // 留空时自动生成专属脑地形图作为头像；有照片时填写 oss:people/xxx.jpg 或 /media/avatars/xxx.jpg
    avatar: z.string().optional(),
    researchInterests: z.array(z.string()).default([]),
    bioSummary: z.string().default(''),
    email: z.string().optional(),
    office: z.string().optional(),
    education: z
      .array(
        z.object({
          period: z.string(),
          institution: z.string(),
          degree: z.string(),
        })
      )
      .default([]),
    honors: z
      .array(
        z.object({
          year: z.string(),
          title: z.string(),
        })
      )
      .default([]),
    links: z
      .object({
        scholar: z.string().optional(),
        // GitHub 只填用户名、ORCID 只填 16 位编号也可以
        github: z.string().transform((v) => (/^https?:/.test(v) ? v : `https://github.com/${v.replace(/^@/, '')}`)).optional(),
        orcid: z.string().transform((v) => (/^https?:/.test(v) ? v : `https://orcid.org/${v}`)).optional(),
        website: z.string().optional(),
      })
      .default({}),
  }),
});

const outputs = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/outputs' }),
  schema: z.object({
    outputId: z.string(),
    title: z.string(),
    enTitle: z.string().optional(),
    category: z.enum(['paper', 'patent', 'software', 'teaching']),
    subType: z.string(),
    // 精确到日、月或年均可：2026-04-12、2026-04、2026；不知道日期时两项都留空
    year: z.number().optional(),
    date: z.string().regex(/^\d{4}(-\d{2}){0,2}$/).optional(),
    // 教改论文不归入研究方向，可留空
    researchArea: z.string().optional(),
    featured: z.boolean().default(false),
    authors: z.array(
      z.object({
        memberId: z.string().optional(),
        name: z.string(),
        role: z.string().optional(),
        isCorresponding: z.boolean().default(false),
        isEqual: z.boolean().default(false),
      })
    ),
    // 学术论文专用字段
    venue: z.string().optional(),
    venueShort: z.string().optional(),
    /** 卷、期、页码 */
    issue: z.string().optional(),
    indexing: z.array(z.string()).default([]),
    doi: z.string().optional(),
    pdfUrl: z.string().optional(),
    /** 全文的来源说明，如“预印本”“期刊官网”，显示在按钮上 */
    pdfNote: z.string().optional(),
    arxiv: z.string().optional(),
    codeUrl: z.string().optional(),
    projectUrl: z.string().optional(),
    bibtex: z.string().optional(),
    // 发明专利与软件著作权专用字段
    codeNumber: z.string().optional(),
    certificateNumber: z.string().optional(),
    legalStatus: z.string().optional(),
    version: z.string().optional(),
    // 通用媒体与摘要字段
    cover: z.string().optional(),
    videoUrl: z.string().optional(),
    videoBvid: z.string().optional(),
    videoTitle: z.string().optional(),
    /** 论文的摘要原文，逐字照录 */
    abstract: z.string().optional(),
    /** 专利与软著的内容简介；论文还没有录入摘要时，也先显示它 */
    summary: z.string().default(''),
    highlights: z.array(z.string()).default([]),
  }),
});

const showcase = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/showcase' }),
  schema: z.object({
    showcaseId: z.string(),
    title: z.string(),
    subtitle: z.string(),
    year: z.number(),
    // 不属于上述研究方向的系统可以留空
    researchArea: z.string().optional(),
    featured: z.boolean().default(false),
    // 草稿不会出现在网站上
    draft: z.boolean().default(false),
    order: z.number().default(10),
    cover: z.string(),
    gallery: z
      .array(
        z.object({
          src: z.string(),
          caption: z.string(),
          // 填了 mp4 地址时，这一格是视频：src 作封面，点开播放
          video: z.string().optional(),
        })
      )
      .default([]),
    videoUrl: z.string().optional(),
    videoBvid: z.string().optional(),
    videoDuration: z.string().optional(),
    /** 几秒钟的静音片段，首页陈列展开时循环播放 */
    previewUrl: z.string().optional(),
    // 配套的交互示意；留空时展示视频或封面大图
    demoType: z.enum(['shared-control']).optional(),
    metrics: z
      .array(
        z.object({
          label: z.string(),
          value: z.string(),
        })
      )
      .default([]),
    members: z.array(z.string()).default([]),
    relatedOutputs: z.array(z.string()).default([]),
  }),
});

const activities = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/activities' }),
  schema: z.object({
    activityId: z.string(),
    title: z.string(),
    category: z.enum(['conference', 'academic-forum', 'project', 'group-life', 'mentoring']),
    date: z.string(),
    year: z.number(),
    location: z.string().optional(),
    eventBadge: z.string().optional(),
    featured: z.boolean().default(false),
    summary: z.string(),
    cover: z.string(),
    gallery: z
      .array(
        z.object({
          src: z.string(),
          caption: z.string(),
        })
      )
      .default([]),
    videoUrl: z.string().optional(),
    videoBvid: z.string().optional(),
    videoTitle: z.string().optional(),
    participants: z.array(z.string()).default([]),
  }),
});

export const collections = {
  members,
  outputs,
  showcase,
  activities,
};
