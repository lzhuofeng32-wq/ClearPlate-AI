# 食堂设计预览

从网页场景提取 7,172 个几何实例与 81 项标牌，按八区组织。吊顶、售餐、备菜、储藏、回收、识别、厨余和管理设施随源布局生成。另用脚本重建三位厨师、四位用餐者与窗外绿化。为便于观察，俯视图隐藏吊顶和室外景观。此处是离线设计稿，网页仍使用原有实时场景。

| 风格 | 大厅 | 俯视 |
|---|---|---|
| A 原木青绿 | ![A 大厅](previews/A-hall.jpg) | ![A 俯视](previews/A-map.jpg) |
| B 奶油糖果 | ![B 大厅](previews/B-hall.jpg) | ![B 俯视](previews/B-map.jpg) |
| C 靛蓝夜景 | ![C 大厅](previews/C-hall.jpg) | ![C 俯视](previews/C-map.jpg) |

## 重建模型

使用后台进程运行，脚本会重置该进程内的场景。在本目录中执行以下命令。macOS 可将 blender 替换为 /Applications/Blender.app/Contents/MacOS/Blender。

```sh
blender -b --factory-startup --python-exit-code 1 -P cafe.py -- A hall 1600 18 save ./renders
blender -b --factory-startup --python-exit-code 1 -P cafe.py -- A map 1200 10 ./renders
```

参数依次为风格 A/B/C、视角 hall/map、像素宽度、采样数、可选标志和输出目录。save 生成可编辑的 .blend，并把中文标牌转成网格。请为修改后的工程使用新目录。中文字体支持黑体、Noto Sans CJK、文泉驿正黑和 Droid Sans Fallback。Mac 预览以 Blender 5.3.1 渲染。早期 Blender 请从脚本重建。

## 树莓派内存实测

树莓派 5，8 GB，64 位系统，Blender 4.3.2。以下低优先级命令仅用于内存和构图检查，未开启降噪。

```sh
nice -n 16 blender -b -t 2 --factory-startup --python-exit-code 1 -P cafe.py -- A hall 640 3 no-denoise ./renders
```

渲染前系统可用 4,528 MiB。单进程峰值常驻内存 1,078,160 KiB，约 1.03 GiB，耗时 17.2 秒。该配置足以离线预览，低采样画面有明显噪点。未测高分辨率峰值和采集高峰时的延迟，不要据此推算实时帧率。
