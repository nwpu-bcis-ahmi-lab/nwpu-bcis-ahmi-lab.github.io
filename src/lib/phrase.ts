/**
 * 中文按词换行：在词与词之间留出可断点，其余位置不断行，避免把“火箭”“受试者”拆到两行。
 * 通用词由 Intl.Segmenter 切分，它不认识的专业词写在 TERMS 里，遇到拆错的词补进来即可。
 */
const TERMS = [
  '脑机接口', '脑机协同', '诱发电位', '运动想象', '脑肌电信号', '脑电信号', '肌电信号', '脑控', '脑电', '肌电', '脑机', '脑肌', '脑驱', '人在环', '受试者',
  '移动机器人', '机器人', '航行器', '动力学', '神经元群', '神经网络', '滑模', '建模', '稳态', '多模态', '多任务', '多通道', '自监督', '自适应',
  '预测-执行', '时-空-频', '生成式', '轮式', '连续化', '运载火箭', '数据库', '新工科', '新形态', '总师育人', '课程思政', '探析', '硕士', '研究生',
].sort((a, b) => b.length - a.length);
const pattern = new RegExp(`(${TERMS.join('|')})`);
const segmenter = new Intl.Segmenter('zh', { granularity: 'word' });
const HAN = /[㐀-鿿]/;

/** 把一段文字切成不可再断的小块 */
export function words(text: string): string[] {
  if (!HAN.test(text)) return [text];
  const raw = text.split(pattern).flatMap((p) => (TERMS.includes(p) ? [p] : [...segmenter.segment(p)].map((s) => s.segment)));
  const out: string[] = [];
  let lead = '';
  for (const w of raw) {
    if (!w) continue;
    // 开括号、开引号和“与、及”等连词跟后一个词；空格、收尾标点和单字跟前一个词
    if (/^[（《“‘(与及和]$/.test(w)) lead += w;
    else if (out.length && !lead && (/^[\s\p{P}]+$/u.test(w) || (w.length === 1 && HAN.test(w) && !/\p{P}$/u.test(out[out.length - 1])) || /[\s\-–—]$/.test(out[out.length - 1]))) out[out.length - 1] += w;
    else {
      out.push(lead + w);
      lead = '';
    }
  }
  if (lead) out.push(lead);
  return out;
}
