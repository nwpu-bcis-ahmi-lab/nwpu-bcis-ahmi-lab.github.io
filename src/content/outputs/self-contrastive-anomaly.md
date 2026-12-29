---
outputId: "self-contrastive-anomaly"
title: "Self-Contrastive Learning to Boost Weakly Supervised Anomaly Detection"
category: "paper"
subType: "期刊论文"
year: 2026
date: "2026-05-20"
researchArea: "decoding"
authors:
  - name: "Jingyou Chen"
  - name: "Zhangfa Wu"
  - name: "Yi Hua"
  - memberId: "li-hongqi"
    name: "Hongqi Li"
  - name: "Yilei Shi"
  - name: "Hongping Gan"
    isCorresponding: true
venue: "IEEE Transactions on Network and Service Management"
venueShort: "IEEE TNSM"
issue: "vol. 23, pp. 4699–4711"
doi: "10.1109/TNSM.2026.3694683"
cover: "oss:research/self-contrastive-anomaly.png"
abstract: "Weakly supervised anomaly detection methods (WADMs) can effectively utilize incomplete label data to address the issue of imbalanced samples, thereby reducing the reliance on the quantity of labeled data and demonstrating superior anomaly detection capabilities in network and service management. However, when confronted with significant label noise and missing labels, existing WADMs still struggle to adequately extract the deep feature information of samples, leading to a decline in model performance. To tackle this challenge, we propose a self-contrastive enhanced weakly supervised anomaly detection framework, called SEAD-Net, which enhances the feature representation capability of data in the model’s feature space, thereby improving the accuracy and robustness of anomaly detection. Specifically, we first design a personalized data enhancement module that augments data representation by applying various transformations to the raw data. Subsequently, a self-contrastive enhanced learning module is introduced to impose hybrid constraints on the augmented samples, constructing the overall distribution structure while learning deep sample feature spaces under complex scenario disturbances. Finally, we extract contrastive enhancement features within the deep sample feature space and perform probabilistic generation to enable effective decision-making via an anomaly probability generation module. Experimental results on a series of public benchmark datasets demonstrate that our SEAD-Net outperforms the second-best WADM by 5.95% in average AUC-ROC and 16.28% in average AUC-PR."
bibtex: |
  @article{selfcontrastiveanomaly2026,
    title={{Self-Contrastive Learning to Boost Weakly Supervised Anomaly Detection}},
    author={Jingyou Chen and Zhangfa Wu and Yi Hua and Hongqi Li and Yilei Shi and Hongping Gan},
    journal={IEEE Transactions on Network and Service Management},
    volume={23},
    pages={4699--4711},
    year={2026},
    doi={10.1109/TNSM.2026.3694683}
  }
---
