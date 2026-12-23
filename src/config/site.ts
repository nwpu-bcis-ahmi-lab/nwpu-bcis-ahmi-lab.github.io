/**
 * 全站配置。改这里的文字即可更新所有页面，不需要动模板。
 */

export interface ResearchArea {
  /** 与成果、系统条目中的 researchArea 字段对应，改动时需同步内容文件 */
  id: string;
  title: string;
  enTitle: string;
  description: string;
  keywords: string[];
  /** 首页滚动叙事：意图在这一环节用什么单位计量 */
  unit: { symbol: string; name: string; role: string };
  /** 该方向最能说明问题的三个数字，均应能在成果条目中找到出处 */
  metrics: { value: string; label: string }[];
}

export const siteConfig = {
  code: 'BCIS–AHMI',
  shortName: 'BCIS-AHMI Lab',
  name: '脑机接口系统与先进人机交互课题组',
  enName: 'Brain-Computer Interface Systems & Advanced Human-Machine Interaction Lab',
  description:
    'BCIS-AHMI Lab 隶属西北工业大学软件学院，研究智能人机交互与脑控智能系统：从脑电机理建模、神经信号解码、多模态感知到脑机协同控制，应用于移动机器人、车辆与水下航行器。',
  /** 研究团队页的课题组介绍 */
  mission:
    '本课题组的研究旨在于构建新一代自然人机交互范式。我们聚焦于“脑控智能系统”这一前沿，通过非侵入式脑机接口实现信号的获取与处理，直接解读用户意图；同时，结合智能人机交互技术感知用户上下文，形成融合多维信息的“智能体”。在此基础上，我们运用深度学习、系统建模与仿真及先进控制理论，为机器人、外骨骼等复杂动力学设备赋予一个能够理解、学习并预测用户意图的“智能大脑”，最终通过自主开发的软件系统平台，实现闭环的、柔顺的人机协同作业。',
  establishedYear: 2021,
  /** 首屏课题组名称下方的单位 */
  affiliation: '西北工业大学软件学院',
  /** 页脚中显示的单位与所在地 */
  affiliations: ['西北工业大学软件学院，陕西西安'],
  contactEmail: 'lihongqi@nwpu.edu.cn',
  /** 各页常驻的“联系我们”：按来意分开，点开即可写信，subject 是预填的邮件标题 */
  contact: [
    {
      title: '加入我们',
      detail: '硕士研究生与本科生科研训练。来信请附个人简历、成绩单和一份简短的研究陈述。',
      subject: '申请加入课题组：姓名，学校与专业',
    },
    {
      title: '项目合作',
      detail: '欢迎脑机接口、人机交互与软件系统方向的合作。来信请说明需求、应用场景与时间安排。',
      subject: '项目合作：单位，合作方向',
    },
  ],
  /** 留空则不显示电话 */
  phone: '',

  /** 首页首屏 */
  hero: {
    /** 写成两半：手机上各占一行，再宽的屏幕上连成一句 */
    title: ['从一个念头，', '到一次抵达'],
    lead: '以脑电与肌电，驱动机器人、车辆与水下航行器。',
    /** 画面中的标注：两路各自的名称、解码的三步、每台设备行动时的一句说明 */
    marks: {
      bci: '脑机接口',
      emg: '肌电',
      steps: ['预处理', '特征提取', '分类'],
      acts: {
        car: { bci: '意图解码，车辆起步' },
        robot: { emg: '握拳发力，机器人启动' },
        diver: { bci: '脑肌协同，航行器下潜' },
        chair: { bci: '意念所向，轮椅随行' },
      } as Record<string, { bci?: string; emg?: string }>,
    },
  },

  /** GitHub 仓库：成员页“提交修改”与填报页“发起 PR”都会跳转到这里 */
  github: {
    // 部署在 GitHub Pages 时，仓库名须为 <账号或组织名>.github.io；换了名字请同步修改这里
    repoUrl: 'https://github.com/nwpu-bcis-ahmi-lab/nwpu-bcis-ahmi-lab.github.io',
    branch: 'main',
    /** 组织内的私有仓库，README 里放成员填报的解锁链接，见 README“成员填报只对组织成员开放” */
    membersUrl: 'https://github.com/nwpu-bcis-ahmi-lab/members',
  },

  /**
   * 课题组介绍视频。填入 B 站 BV 号（如 BV1xx411c7mD），或在 url 中填写 mp4 地址（可用 oss: 开头），
   * 首页首屏就会出现播放按钮；都留空则不显示。
   */
  featuredVideo: {
    title: '课题组介绍',
    duration: '',
    bilibiliBvid: '',
    url: '',
    summary: '',
  },

  navItems: [
    { label: '首页', enLabel: 'Home', href: '/' },
    { label: '研究团队', enLabel: 'People', href: '/people/' },
    { label: '科研成果', enLabel: 'Publications', href: '/publications/' },
    { label: '应用成果', enLabel: 'Applications', href: '/showcase/' },
    { label: '会议活动', enLabel: 'Events', href: '/activities/' },
    { label: '团队生活', enLabel: 'Life', href: '/life/' },
  ],

  /** 按信号流向排列：机理 → 解码 → 感知 → 控制 → 开发。首页滚动叙事依次对应五种形态，请保持五项。数字均出自成果与系统条目 */
  researchAreas: [
    {
      id: 'modeling',
      title: '脑控系统的驱动机理与建模',
      enTitle: 'Mechanism & Modeling of Brain-Controlled Systems',
      description:
        '从脑电如何产生、人如何用脑电操作设备两端建模：用神经元群模型仿真稳态视觉诱发电位，用排队网络描述操作者的决策，让系统先在模型上设计、测试和评估。',
      keywords: ['神经元群模型', '操作者行为建模', '系统性能评估', '模型测试'],
      unit: { symbol: 'µV', name: '微伏', role: '机理' },
      metrics: [
        { value: '10–12 Hz', label: '仿真复现的诱发电位' },
        { value: '0.843', label: '12 Hz 仿真最大误差' },
        { value: '28 套', label: '统一评估的脑控系统' },
      ],
    },
    {
      id: 'decoding',
      title: '神经信号的智能解码',
      enTitle: 'Intelligent Decoding of Neural Signals',
      description:
        '脑电不平稳，也因人而异。研究卷积与 Transformer 融合的解码模型以及脑电基础模型，覆盖运动想象、稳态视觉诱发电位、情绪识别与癫痫预测等任务。',
      keywords: ['时频空特征融合', 'Transformer', '脑电基础模型', '轻量化网络'],
      unit: { symbol: 'ms', name: '毫秒', role: '解码' },
      metrics: [
        { value: '96.65%', label: 'SEED 情绪识别' },
        { value: '82.79%', label: 'BCI IV-2a 运动想象' },
        { value: '99.10%', label: '癫痫预测灵敏度' },
      ],
    },
    {
      id: 'fusion',
      title: '多模态融合与状态感知',
      enTitle: 'Multimodal Fusion & State Perception',
      description:
        '把脑电、肌电与数据手套等信号放在一起，判断人的状态与意图：驾驶员的紧急制动、手势动作、不同的认知活动，以及神经系统疾病的早期识别。',
      keywords: ['脑肌电融合', '驾驶员状态检测', '手势识别', '认知状态解码'],
      unit: { symbol: 's', name: '秒', role: '感知' },
      metrics: [
        { value: '约 95%', label: '紧急制动意图识别' },
        { value: '99.72%', label: '自建手势数据集' },
        { value: '91.72%', label: '五类认知状态' },
      ],
    },
    {
      id: 'control',
      title: '脑机协同控制与智能系统',
      enTitle: 'Brain-Machine Cooperative Control & Systems',
      description:
        '让机器分担人的负担：用模型预测控制与滑模控制，把脑电指令、安全约束和设备动力学放进同一个框架，应用于移动机器人、车辆与水下航行器。',
      keywords: ['共享控制', '模型预测控制', '滑模控制', '自主水下航行器'],
      unit: { symbol: 'N', name: '牛顿', role: '控制' },
      metrics: [
        { value: '−86.5%', label: '跟踪误差（较 PID）' },
        { value: '0.8 m', label: '避障最小安全距离' },
        { value: '10 名', label: '人在环实验受试者' },
      ],
    },
    {
      id: 'development',
      title: '智能软件系统的开发与测试',
      enTitle: 'Development & Testing of Intelligent Software Systems',
      description:
        '把算法做成真正能用的系统：在展厅大屏上答疑的 AI 数字人、脑控机器人的建模软件；也研究怎样测试系统，用生成式人工智能为运载火箭模型自动编写测试用例。',
      keywords: ['软件系统开发', 'AI 数字人', '知识库问答', '测试用例生成'],
      unit: { symbol: 'bit', name: '比特', role: '开发' },
      metrics: [
        { value: '132 份', label: '地震科普系统的权威资料' },
        { value: '28,204', label: '可检索的知识块' },
        { value: '100%', label: '来源可回溯' },
      ],
    },
  ] satisfies ResearchArea[],

  /** 参与科研训练的本科生，按年级列出；显示在研究团队页 */
  undergraduates: [
    { year: '2026级', names: ['谢扬', '陈照军'] },
    { year: '2024级', names: ['陈予睿'] },
    { year: '2023级', names: ['袁歆玥', '唐诗贻', '夏思羿'] },
    { year: '2021级', names: ['尹金辉', '李承骐', '雷鹏涛', '石浩然'] },
  ],

  recruitment: {
    intro: '欢迎对人机智能交互、机电一体化、智能算法、人工智能、软件系统开发与测试感兴趣的同学加入。请把个人简历、成绩单和一份简短的研究陈述发到邮箱。',
    photo: 'oss:activities/2026-weihai/01.jpg',
    photoAlt: '课题组成员在威海海边的相框雕塑前合影',
    positions: [
      {
        role: '硕士研究生',
        detail: '具有计算机、数学等相关背景，对科研充满热情，有扎实的编程和英语基础。',
      },
      {
        role: '本科生',
        note: '科研训练、创新项目与毕业设计',
        detail: '参与课题研究、大学生创新创业训练计划与毕业设计。2024、2025 两届各有一篇入选学校“百篇优秀本科毕业设计（论文）”。',
      },
    ],
  },
};

export const areaById = new Map(siteConfig.researchAreas.map((a) => [a.id, a]));
