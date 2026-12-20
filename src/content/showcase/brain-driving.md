---
showcaseId: "brain-driving"
title: "脑控车辆"
subtitle: "以模型预测控制辅助的脑控驾驶"
year: 2020
researchArea: "control"
featured: true
order: 3
cover: "oss:systems/brain-driving/cover.png"
gallery:
  - src: "oss:systems/brain-driving/simulator.jpg"
    caption: "驾驶员在环实验平台：脑机接口界面叠加在挡风玻璃上"
  - src: "oss:research/mpc-brain-driving.png"
    caption: "有无模型预测控制时的行驶轨迹"
  - src: "oss:research/mpc-lateral-error.png"
    caption: "有无模型预测控制时的侧向偏差"
  - src: "oss:research/emergency-braking.png"
    caption: "脑电与肌电融合，识别驾驶员的紧急制动意图"
demoType: "shared-control"
metrics:
  - label: "在环实验场景"
    value: "3 个"
  - label: "测试弯道半径"
    value: "100 m"
  - label: "紧急制动意图识别"
    value: "约 95%"
members:
  - "li-hongqi"
relatedOutputs:
  - "mpc-brain-driving"
  - "emergency-braking"
  - "driver-state-survey"
  - "brain-control-behavior"
---

用脑电代替手脚驾驶，可以帮助行动不便的人扩大活动范围。难点在于脑电指令有延迟，也会识别错误，只靠脑控很难把车稳稳开在道路里。

控制器把**对驾驶员意图的偏离**写进代价函数，同时设置道路边界与障碍物约束：车辆安全时尽量听从人，将要偏出道路或碰撞时再介入。
