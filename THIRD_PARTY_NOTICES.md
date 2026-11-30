# Third-party notices

Outliner contains the work of others, under these licences. The licences of
the JavaScript libraries bundled into it are in the app's
`Contents/Resources/licenses/` (`renderer.md`, `core.md`).

## Segmentation model

`vit_t_lm` (SAM LM Generalist, ViT-T, version 1.1) by Anwai Archit and
Constantin Pape, University of Göttingen, from
[micro-sam](https://github.com/computational-cell-analytics/micro-sam),
published as [faithful-chicken](https://doi.org/10.5281/zenodo.11111328) on
bioimage.io. Licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changed here:
converted from PyTorch to ONNX, split into an image encoder and a prompt
decoder.

Please cite Archit et al., *Segment Anything for Microscopy*,
[doi:10.1101/2023.08.21.554208](https://doi.org/10.1101/2023.08.21.554208).

The model builds on [MobileSAM](https://github.com/ChaoningZhang/MobileSAM) and
[Segment Anything](https://github.com/facebookresearch/segment-anything), both
under the Apache License 2.0.

## Electron

Copyright (c) Electron contributors, copyright (c) 2013-2020 GitHub Inc.
Licensed under the [MIT License](https://github.com/electron/electron/blob/main/LICENSE).
It contains Chromium and Node.js; their licences come with each
[Electron release](https://github.com/electron/electron/releases).

## ONNX Runtime

Copyright (c) Microsoft Corporation. Licensed under the
[MIT License](https://github.com/microsoft/onnxruntime/blob/main/LICENSE).
