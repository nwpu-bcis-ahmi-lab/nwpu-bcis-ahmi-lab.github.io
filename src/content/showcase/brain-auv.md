---
showcaseId: "brain-auv"
title: "脑控水下航行器"
subtitle: "面向弱通信、强扰动与低能见度环境的人机协同操控"
year: 2026
researchArea: "control"
featured: true
order: 2
cover: "oss:systems/brain-auv/video-poster.jpg"
gallery:
  - src: "oss:systems/brain-auv/simulation.jpg"
    caption: "水下航行器动力学仿真的四个视角"
  - src: "oss:research/auv-thrusters.png"
    caption: "航行器推进器布局"
  - src: "oss:research/auv-adaptive-smc.png"
    caption: "自适应滑模控制结构"
  - src: "oss:research/auv-tracking.png"
    caption: "扰动条件下的速度响应与圆形路径跟踪"
videoUrl: "oss:videos/brain-controlled-auv.mp4"
videoDuration: "01:10"
previewUrl: "oss:videos/brain-controlled-auv-preview.mp4"
metrics:
  - label: "SSVEP 指令"
    value: "8 个"
  - label: "跟踪误差（较 PID）"
    value: "−86.5%"
  - label: "避障最小安全距离"
    value: "0.8 m"
members:
  - "li-hongqi"
  - "chen-yitong"
  - "wang-zedong"
  - "ni-weihang"
  - "zhang-haodong"
relatedOutputs:
  - "auv-predict-execute"
  - "auv-adaptive-smc"
  - "auv-motion-control-review"
  - "patent-auv-bci"
  - "patent-auv-smc-platform"
  - "patent-auv-rbf"
---

水下作业常常看不清、连不稳，又有水流扰动。操作者用脑电给出加减速、转向、升沉等指令，航行器自主完成轨迹规划、避障与姿态稳定。

上层用**模型预测控制**规划多约束条件下的轨迹，下层用**自适应滑模控制**应对模型误差与外部扰动，目前在动力学仿真环境中完成验证。
