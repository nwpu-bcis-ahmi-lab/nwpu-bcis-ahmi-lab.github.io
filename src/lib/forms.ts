/** 填报表单的字段定义：页面据此渲染，脚本据此生成数据文件。字段名与 src/content.config.ts 一致 */
import { siteConfig } from '../config/site';

export type Kind = 'member' | 'output' | 'activity';
export interface Field {
  k: string;
  label: string;
  /** lines = 每行一项的列表；comma = 逗号分隔的列表 */
  type: 'text' | 'number' | 'date' | 'email' | 'url' | 'area' | 'lines' | 'comma' | 'select' | 'check' | 'rows' | 'authors' | 'people' | 'photo' | 'photos' | 'body';
  required?: boolean;
  /** 这些类别可以不填 */
  optionalFor?: string[];
  hint?: string;
  placeholder?: string;
  options?: [string, string][];
  cols?: { k: string; label: string; wide?: boolean }[];
  /** 十二栅格中的占位 */
  span?: 3 | 4 | 6 | 8 | 12;
  /** 仅在该成果类别下出现 */
  only?: 'paper' | 'ip';
  rows?: number;
  /** 列表项也可以用分号隔开（要点里会出现分号，所以只给研究方向开） */
  semicolon?: boolean;
  folder?: string;
}
export interface Group { title: string; fields: Field[] }

export const ID_FIELD: Record<Kind, string> = { member: 'memberId', output: 'outputId', activity: 'activityId' };
export const FOLDER: Record<Kind, string> = { member: 'src/content/members', output: 'src/content/outputs', activity: 'src/content/activities' };

export const FORMS: Record<Kind, Group[]> = {
  member: [
    {
      title: '基本信息',
      fields: [
        { k: 'memberId', label: '拼音 ID', type: 'text', required: true, span: 4, placeholder: 'zhang-san', hint: '小写字母和连字符，会成为主页地址' },
        { k: 'name', label: '中文姓名', type: 'text', required: true, span: 4 },
        { k: 'enName', label: '英文姓名', type: 'text', required: true, span: 4, placeholder: 'San Zhang', hint: '与论文署名一致，用于自动匹配' },
        { k: 'role', label: '身份', type: 'select', required: true, span: 4, options: [['phd', '博士研究生'], ['master', '硕士研究生'], ['postdoc', '博士后'], ['faculty', '指导教师'], ['pi', '课题组负责人'], ['alumni', '毕业校友']] },
        { k: 'title', label: '头衔或年级', type: 'text', required: true, span: 4, placeholder: '2026级博士研究生' },
        { k: 'enrollmentYear', label: '入组年份', type: 'number', required: true, span: 4, placeholder: '2026' },
        { k: 'graduationYear', label: '毕业年份', type: 'number', span: 4, hint: '仅校友填写' },
        { k: 'destination', label: '毕业去向', type: 'text', span: 8, hint: '仅校友填写' },
        { k: 'avatar', label: '照片', type: 'photo', span: 12, folder: 'avatars', hint: '自动裁成方形并压缩；不放照片则使用由 ID 生成的脑地形图' },
      ],
    },
    {
      title: '研究',
      fields: [
        { k: 'bioSummary', label: '一句话简介', type: 'area', span: 12, rows: 2, hint: '显示在团队页与主页顶部' },
        { k: 'researchInterests', label: '研究方向', type: 'lines', span: 12, rows: 3, semicolon: true, hint: '每行一个，或用分号隔开；团队页显示前三个' },
        { k: 'body', label: '主页正文', type: 'body', span: 12, rows: 7, hint: '支持 Markdown，小标题用 ### 开头' },
      ],
    },
    {
      title: '经历与荣誉',
      fields: [
        { k: 'education', label: '经历', type: 'rows', span: 12, hint: '最近的写在最前，时间如 2022.09 – 2026.06、2026.09 至今', cols: [{ k: 'period', label: '起止时间' }, { k: 'institution', label: '学校或单位', wide: true }, { k: 'degree', label: '专业与学位', wide: true }] },
        { k: 'honors', label: '荣誉', type: 'rows', span: 12, cols: [{ k: 'year', label: '年份' }, { k: 'title', label: '名称', wide: true }] },
      ],
    },
    {
      title: '联系方式',
      fields: [
        { k: 'email', label: '邮箱', type: 'email', span: 6 },
        { k: 'office', label: '办公室', type: 'text', span: 6 },
        { k: 'links.scholar', label: 'Google Scholar', type: 'url', span: 6, placeholder: 'https://scholar.google.com/citations?user=…', hint: '个人学术主页的网址' },
        { k: 'links.orcid', label: 'ORCID', type: 'text', span: 6, placeholder: '0000-0000-0000-0000', hint: '编号或完整网址' },
        { k: 'links.github', label: 'GitHub', type: 'text', span: 6, hint: '用户名或完整网址' },
        { k: 'links.website', label: '个人网站', type: 'url', span: 6 },
      ],
    },
  ],
  output: [
    {
      title: '基本信息',
      fields: [
        { k: 'category', label: '类别', type: 'select', required: true, span: 4, options: [['paper', '学术论文'], ['patent', '发明专利'], ['software', '软件著作权'], ['teaching', '教改论文']] },
        { k: 'subType', label: '细分类型', type: 'text', required: true, span: 4, placeholder: '期刊论文' },
        { k: 'date', label: '发表或授权日期', type: 'text', required: true, optionalFor: ['software'], span: 4, placeholder: '2026-04-12', hint: '只知道年月可写 2026-04，只知道年份可写 2026' },
        { k: 'title', label: '标题', type: 'text', required: true, span: 12, hint: '与发表时一致，英文论文填英文题名' },
        { k: 'enTitle', label: '英文标题', type: 'text', span: 12, hint: '仅中文论文填写' },
        { k: 'outputId', label: '文件 ID', type: 'text', required: true, span: 4, placeholder: 'paper-2026-icra' },
        { k: 'researchArea', label: '研究方向', type: 'select', span: 8, options: [['', '不归入研究方向（教改论文）'], ...siteConfig.researchAreas.map((a): [string, string] => [a.id, a.title])] },
      ],
    },
    { title: '作者与贡献', fields: [{ k: 'authors', label: '按署名顺序排列', type: 'authors', required: true, span: 12 }] },
    {
      title: '发表信息',
      fields: [
        { k: 'venue', label: '期刊或会议全称', type: 'text', span: 8, only: 'paper' },
        { k: 'venueShort', label: '简称', type: 'text', span: 4, only: 'paper', placeholder: 'IEEE ICRA' },
        { k: 'issue', label: '卷、期、页码', type: 'text', span: 6, only: 'paper', placeholder: 'vol. 29, no. 9, pp. 6524–6537' },
        { k: 'indexing', label: '状态与奖项', type: 'comma', span: 6, only: 'paper', placeholder: '已录用，Best Paper', hint: '用逗号分隔' },
        { k: 'doi', label: 'DOI', type: 'text', span: 6, only: 'paper' },
        { k: 'pdfUrl', label: '全文地址', type: 'text', span: 8, only: 'paper', placeholder: 'oss:papers/published/xxx.pdf', hint: '网址，或 oss: 开头的文件路径' },
        { k: 'pdfNote', label: '全文来源', type: 'text', span: 4, only: 'paper', placeholder: '预印本' },
        { k: 'arxiv', label: 'arXiv 编号', type: 'text', span: 4, only: 'paper', placeholder: '2409.03251' },
        { k: 'codeUrl', label: '代码链接', type: 'url', span: 4, only: 'paper' },
        { k: 'projectUrl', label: '项目主页', type: 'url', span: 4, only: 'paper' },
        { k: 'codeNumber', label: '专利号或登记号', type: 'text', span: 6, only: 'ip' },
        { k: 'certificateNumber', label: '公告号或证书号', type: 'text', span: 6, only: 'ip' },
        { k: 'legalStatus', label: '状态', type: 'select', span: 6, only: 'ip', options: [['', '未填写'], ['已授权', '已授权'], ['已公开', '已公开'], ['申请中', '申请中'], ['已登记', '已登记']] },
        { k: 'version', label: '软件版本', type: 'text', span: 6, only: 'ip', placeholder: 'V1.0' },
      ],
    },
    {
      title: '内容',
      fields: [
        { k: 'abstract', label: '摘要', type: 'area', required: true, span: 12, rows: 9, only: 'paper', hint: '粘贴论文里的摘要原文' },
        { k: 'summary', label: '内容简介', type: 'area', required: true, span: 12, rows: 4, only: 'ip' },
        { k: 'highlights', label: '要点', type: 'lines', span: 12, rows: 3, only: 'ip', hint: '每行一条' },
        { k: 'cover', label: '配图', type: 'photo', span: 12, folder: 'outputs', hint: '论文架构图或界面截图' },
        { k: 'videoBvid', label: 'B 站 BV 号', type: 'text', span: 4, placeholder: 'BV1xx411c7mD', hint: '填写后自动出现播放按钮' },
        { k: 'videoTitle', label: '视频标题', type: 'text', span: 8 },
        { k: 'featured', label: '显示在首页“近期成果”', type: 'check', span: 12 },
      ],
    },
  ],
  activity: [
    {
      title: '基本信息',
      fields: [
        { k: 'title', label: '标题', type: 'text', required: true, span: 12 },
        { k: 'category', label: '类别', type: 'select', required: true, span: 4, options: [['conference', '学术会议'], ['academic-forum', '学术交流'], ['project', '项目进展'], ['group-life', '团建活动'], ['mentoring', '教书育人']] },
        { k: 'date', label: '日期', type: 'text', required: true, span: 4, placeholder: '2026-04-12', hint: '只知道年月可写 2026-04' },
        { k: 'activityId', label: '文件 ID', type: 'text', required: true, span: 4, placeholder: '2026-icra' },
        { k: 'location', label: '地点', type: 'text', span: 6 },
        { k: 'eventBadge', label: '一句亮点', type: 'text', span: 6, placeholder: 'Best Paper Award' },
      ],
    },
    {
      title: '照片与视频',
      fields: [
        { k: 'gallery', label: '照片', type: 'photos', required: true, span: 12, folder: 'activities', hint: '可多选，自动压缩；默认第一张作为封面' },
        { k: 'videoBvid', label: 'B 站 BV 号', type: 'text', span: 4, placeholder: 'BV1xx411c7mD' },
        { k: 'videoTitle', label: '视频标题', type: 'text', span: 8 },
      ],
    },
    {
      title: '内容',
      fields: [
        { k: 'summary', label: '摘要', type: 'area', required: true, span: 12, rows: 3 },
        { k: 'body', label: '正文', type: 'body', span: 12, rows: 5 },
        { k: 'participants', label: '参与成员', type: 'people', span: 12 },
      ],
    },
  ],
};
