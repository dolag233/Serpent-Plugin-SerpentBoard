# SerpentBoard

[中文](#中文) | [English](#english)

![SerpentBoard 界面预览](./docs/preview.png)

## 中文

**SerpentBoard** 是专为 [Serpent](https://github.com/dolag233/Serpent) 设计的无限参考画板与评审批注插件（`first-party` 官方插件）。

- **单文件资源（`.serpboard`）**：画板可保存在资源库任意文件夹中，自带缩略图、支持格式筛选（「画板」），并在 Serpent 中双击直接打开编辑。
- **深度资源库联动**：
  - 在 Serpent 中选中一个或多个图片/视频并 `Ctrl/Cmd + C` 复制，在画板内 `Ctrl/Cmd + V` 即可自动生成资产链接节点（不重复拷贝文件）。
  - 外部拖入或粘贴的图片/视频会自动内嵌保存并显示小巧的「内嵌」标签，支持一键导入 Serpent 资源库并转为链接。
  - 选中库资产节点可快捷打星标、增删标签，双击即可跳回 Serpent 查看器打开原件；右侧素材库抽屉支持直接按文件夹、合集与标签筛选拖入画布。
- **参考与标注工具**：无限画布缩放平移、视频流式播控/定格帧/提取当前帧、非破坏性裁剪/翻转、平滑画笔/荧光笔/橡皮擦（支持先按住 `Shift` 绘制直线）、箭头/形状/吸附连接线、便签/文本（支持字体大小、样式、颜色与描边）/序号标点（①②③）、吸管与色卡提取、Frame 分区框（支持背景色、透明度与标题位置/样式）、网格/瀑布流与对齐分布一键排版、小地图、单键工具切换（`V` / `H` / `P` / `M` / `E` / `L` / `R` / `O` / `T` / `N` / `F`）、侧边栏收放（`Cmd/Ctrl + \`）以及 PNG/JPEG/SVG 导出与回流资源库。

### 安装

- **官方插件社区**：在 Serpent 打开 **设置 → 插件 → 插件社区**，搜索 **Serpent画板 / SerpentBoard** 一键安装，启用时确认信任即可使用。
- **高级安装**：也可从 [GitHub Releases](https://github.com/dolag233/Serpent-Plugin-SerpentBoard/releases) 下载 `com.dolag.serpentboard-*-any.zip` 手动安装。

## English

**SerpentBoard** is the official infinite moodboard, reference canvas, and review annotation plugin for [Serpent](https://github.com/dolag233/Serpent).

- **Single-File Asset (`.serpboard`)**: Store boards in any Serpent folder with auto-generated thumbnails, format filter integration, and double-click opening directly inside Serpent's viewer.
- **Deep Library Linking**:
  - Copy one or multiple assets in Serpent (`Ctrl/Cmd + C`) and paste in SerpentBoard (`Ctrl/Cmd + V`) to insert live library links without duplicating media files.
  - External dropped/pasted images or videos are embedded inside `.serpboard` with a subtle `Embedded` badge and one-click `Save to Library`.
  - Edit star ratings and tags on linked assets, double-click to reveal or open them in Serpent's native viewer, or browse and drag items directly from the in-board Library drawer.
- **Moodboard & Review Tools**: Infinite pan/zoom, video playback/scrubbing/poster freeze-frame/frame extraction, non-destructive crop & flip, smooth pen/highlighter/eraser (hold `Shift` before drawing for straight lines), shapes & snapping connectors, sticky notes/text (with size, style, color & stroke)/callout pins, eyedropper & color palette swatches, customizable section frames, grid/masonry auto-arrange & alignment tools, minimap, single-key tool shortcuts (`V`/`H`/`P`/`M`/`E`/`L`/`R`/`O`/`T`/`N`/`F`), sidebar toggle (`Cmd/Ctrl + \`), and PNG/JPEG/SVG export.

### Installation

- **Plugin Community**: Open **Settings → Plugins → Browse community** in Serpent, install **SerpentBoard**, and confirm trust on first enable.
- **Manual / Advanced Install**: Download `com.dolag.serpentboard-*-any.zip` from [GitHub Releases](https://github.com/dolag233/Serpent-Plugin-SerpentBoard/releases).
