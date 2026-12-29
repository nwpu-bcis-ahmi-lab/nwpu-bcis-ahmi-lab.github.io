---
outputId: "dual-tsst"
title: "Dual-TSST: A Dual-Branch Temporal-Spectral-Spatial Transformer Model for EEG Decoding"
category: "paper"
subType: "期刊论文"
year: 2025
date: "2025-09"
researchArea: "decoding"
featured: true
authors:
  - memberId: "li-hongqi"
    name: "Hongqi Li"
    isCorresponding: true
  - memberId: "zhang-haodong"
    name: "Haodong Zhang"
  - memberId: "chen-yitong"
    name: "Yitong Chen"
venue: "IEEE Journal of Biomedical and Health Informatics"
venueShort: "IEEE JBHI"
issue: "vol. 29, no. 9, pp. 6524–6537"
doi: "10.1109/JBHI.2025.3577611"
pdfUrl: "oss:papers/preprint/dual-tsst.pdf"
pdfNote: "预印本"
arxiv: "2409.03251"
cover: "oss:research/dual-tsst.png"
abstract: "The decoding of electroencephalography (EEG) signals allows access to user intentions conveniently, which plays an important role in the fields of human-machine interaction. To effectively extract sufficient characteristics of the multichannel EEG, a novel decoding architecture network with a dual-branch temporal-spectral-spatial transformer (Dual-TSST) is proposed in this study. Specifically, by utilizing convolutional neural networks (CNNs) on different branches, the proposed processing network first extracts the temporal-spatial features of the original EEG and the temporal-spectral-spatial features of time-frequency domain data converted by wavelet transformation, respectively. These perceived features are then integrated by a feature fusion block, serving as the input of the transformer to capture the global long-range dependencies entailed in the non-stationary EEG, and being classified via the global average pooling and multi-layer perceptron blocks. To evaluate the efficacy of the proposed approach, the competitive experiments are conducted on three publicly available datasets of BCI IV 2a, BCI IV 2b, and SEED, with the head-to-head comparison of more than ten other state-of-the-art methods. As a result, our proposed Dual-TSST performs superiorly in various tasks, which achieves the promising EEG classification performance of average accuracy of 82.79% in BCI IV 2a, 89.38% in BCI IV 2b, and 96.65% in SEED, respectively. Extensive ablation experiments conducted between the Dual-TSST and comparative baseline model also reveal the enhanced decoding performance with each module of our proposed method. This study provides a new approach to high-performance EEG decoding and has great potential for future CNN-Transformer based applications."
bibtex: |
  @article{dualtsst2025,
    title={{Dual-TSST: A Dual-Branch Temporal-Spectral-Spatial Transformer Model for EEG Decoding}},
    author={Hongqi Li and Haodong Zhang and Yitong Chen},
    journal={IEEE Journal of Biomedical and Health Informatics},
    volume={29},
    number={9},
    pages={6524--6537},
    year={2025},
    doi={10.1109/JBHI.2025.3577611}
  }
---
