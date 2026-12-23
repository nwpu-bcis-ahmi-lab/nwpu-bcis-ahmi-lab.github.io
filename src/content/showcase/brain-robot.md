---
showcaseId: "brain-robot"
title: "脑控移动机器人"
subtitle: "用脑电发出指令，由共享控制保证安全的机器人导航"
year: 2026
researchArea: "control"
featured: true
order: 1
cover: "oss:systems/brain-robot/video-poster.jpg"
gallery:
  - src: "oss:systems/brain-robot/navigation-lab.jpg"
    caption: "真实环境中的脑控导航实验：起点、障碍物与目的地"
  - src: "oss:research/robust-teleoperation.png"
    caption: "分层鲁棒预测控制框架：脑机接口、模型预测控制与滑模控制"
  - src: "oss:systems/brain-robot/simulation.jpg"
    caption: "仿真环境中的脑控导航实验"
  - src: "oss:research/navigation-compare.png"
    caption: "与直接脑控相比的任务成功率和碰撞次数，S1 至 S10 为受试者"
  - src: "oss:systems/brain-robot/controller-board.jpg"
    caption: "机器人的底层控制与驱动电路"
videoUrl: "oss:videos/brain-controlled-robot.mp4"
videoDuration: "00:54"
previewUrl: "oss:videos/brain-controlled-robot-preview.mp4"
metrics:
  - label: "SSVEP 指令"
    value: "6 个"
  - label: "人在环实验受试者"
    value: "10 名"
  - label: "统一评估的同类系统"
    value: "28 套"
members:
  - "li-hongqi"
  - "ni-weihang"
  - "chen-yitong"
  - "wang-yujuan"
  - "fu-peirong"
relatedOutputs:
  - "robust-teleoperation"
  - "smc-nmpc"
  - "fuzzy-benchmark"
  - "robot-evaluation-cn"
  - "mobile-robots-review"
  - "patent-adaptive-shared-control"
  - "patent-ssvep-wheeled-robot"
---

操作者佩戴脑电帽，注视屏幕上以不同频率闪烁的指令，系统从脑电中识别出想让机器人前进、转向还是停下。

脑电指令慢，也会出错，所以控制权由人和机器分担：外环的**模型预测控制**在安全约束内求解速度，尽量贴近人的意图；内环的**滑模控制**抵抗扰动，让机器人准确执行。
