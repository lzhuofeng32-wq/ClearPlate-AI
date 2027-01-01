# 素材及第三方组件

- 三维校园、食堂和就餐动线使用本项目的场景与渲染素材。部分材质和环境照明来自 [Poly Haven](https://polyhaven.com/license)，包括 White Oak Veneer、Oak Veneer 02、Terrazzo Tiles、Sunny Vondelpark 和 Ash Veneer。
- 三张原有餐盘图及新增的餐前满盘图、餐后光盘图均为合成素材。新增两图以 `sample1.jpg` 为参考，使用内置 image_gen 编辑，用于[双拍流程演示](paired-capture.md)。图中内容不代表真实回收记录。训练和验证边界见[识别模型说明](models.md)。
- 三维引擎与辅助模块使用 [Three.js 的 MIT 许可](../vendor/three/LICENSE)。
- ONNX Runtime Web 1.23.2 的 CPU 浏览器运行时随项目分发，详见[许可文件](../vendor/onnx/LICENSE)与[第三方声明](../vendor/onnx/ThirdPartyNotices.txt)。
- 标题字形使用 Adobe 思源宋体子集，作者署名与 SIL Open Font License 1.1 一并嵌入 [styles.css](../app/styles.css)。
- 分类碳排放估算参照 [Cai 等（2022）表 1](https://pmc.ncbi.nlm.nih.gov/articles/PMC9117526/table/tbl0001/)。主类近似及核算口径可在「数据分析」下的「核算依据」中查看。
