---
showcaseId: "ai-earthquake"
title: "AI 地震科普系统"
subtitle: "多源权威地震资料与 AI 数字人，在展厅大屏上答疑"
year: 2026
researchArea: "development"
order: 4
cover: "oss:systems/ai-earthquake/onsite.jpg"
gallery:
  - src: "oss:systems/ai-earthquake/onsite.jpg"
    caption: "部署现场：左侧是 AI 数字人，右侧是问答界面"
  - src: "oss:systems/ai-earthquake/onsite-video-1.jpg"
    caption: "现场演示（2 分 02 秒）"
    video: "oss:videos/ai-earthquake-onsite.mp4"
  - src: "oss:systems/ai-earthquake/onsite-video-2.jpg"
    caption: "另一处现场的演示（2 分 23 秒）"
    video: "oss:videos/ai-earthquake-onsite-2.mp4"
  - src: "oss:systems/ai-earthquake/onsite-2.jpg"
    caption: "系统在科普展厅的大屏上运行"
  - src: "oss:research/ai-earthquake-pipeline.png"
    caption: "多源地震资料治理、去重校验与不停服版本发布闭环"
videoUrl: "oss:videos/ai-earthquake-demo.mp4"
videoDuration: "05:56"
previewUrl: "oss:videos/ai-earthquake-preview.mp4"
metrics:
  - label: "正式资料"
    value: "132 份"
  - label: "知识块"
    value: "28,204 个"
  - label: "来源可回溯"
    value: "100%"
members:
  - "zheng-huiyao"
  - "qiu-jiakun"
  - "li-hongqi"
---

把地震志、科普读物、专业著作和震例档案整理成知识库，由 AI 数字人在展厅大屏上回答公众关于地震的提问。

建库时只摘录原文、不改写：资料先分层汇入、解析切块，再做精确与近似去重；同一震例在不同资料里年份、震级等数值的合理差异全部保留，供检索与对照；目录、乱码和会商记录被自动排除，对未来地震的断言与预报可行性的断言也被剔除。最终得到的 28,204 个知识块建立语义向量与关键词双路索引，每一块都能回溯到出处。

知识库通过管理后台更新：新资料在后台独立校验，确认没有退步后一键切换上线，发现问题可以秒级回退，前台大屏全程不中断服务。
