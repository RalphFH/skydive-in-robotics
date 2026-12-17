# 单臂任务的 RGB、深度与高度对照

下载 `privileged-depth` 分支，保留完整的 `web/` 目录。双击 [trials.html](../web/trials.html) 在普通浏览器窗口打开。也可运行 `python3 bridge/server.py` 后访问 [本机实验入口](http://127.0.0.1:8765/trials.html)。手动对照时应只让 Skydive 操作控件，其他程序退出控制。

## 选择任务并进入 Focus

1. 选择任务，点击 **Fixed camera** 或 **Wrist camera** 查看预渲染画面。Focus 会同时显示两路相机，选中的一路在上方。
2. 在 **Observation** 中选择 **RGB**、**RGB + Depth** 或 **RGB + Height**。点击缩略图可放大深度图或高度图。点击 **Enter Focus** 进入实时仿真，左上角的三个按钮依次为返回箭头、**Record** 和 **Copy Instrument**。
3. 空闲时点击返回箭头或按 Esc 返回选择页，保留任务、观测模式和相机顺序。再次进入 Focus 会从初始场景开始。若正在等待或录制，先结束并下载文件，再关闭结果窗口。

| 任务 | `task` | 目标 |
| --- | --- | --- |
| Block placement | `block` | 将红色积木放到 A 垫上 |
| Can storage | `can` | 将黄色饮料罐放入蓝绿色篮子 |
| Ring placement | `ring` | 将蓝色圆环套在橙色立柱上 |
| Bowl transfer | `spatial03` | 将桌面中央的黑碗移到白盘上 |
| Unstack bowls | `spatial06` | 从白色烤盅中取出黑碗，移到白盘上 |

## 观测模式

| Observation | 画面 | 本地入口（相对于 `web/`） |
| --- | --- | --- |
| RGB | 两路彩色画面 | `index.html?task=block&trial=1&compare=depth&depth=off&first=fixed#focus` |
| RGB + Depth | 每路彩色画面右侧同步显示同视角、同尺寸的伪彩深度图 | `index.html?task=block&trial=1&compare=depth&depth=dense&first=fixed#focus` |
| RGB + Height | 每路彩色画面右侧同步显示同视角、同尺寸的桌面相对高度图 | `index.html?task=block&trial=1&compare=depth&depth=height&first=fixed#focus` |

可按上表替换 `task`。外部相机优先用 `first=fixed`，腕相机优先用 `first=wrist`。比较三种模式时保持任务、相机顺序、屏幕、窗口大小和浏览器缩放比例一致。

外部相机固定，腕相机随夹爪移动。进入 Focus 后无法手动旋转、平移、缩放或互换相机，也不能切换观测模式。两路画幅均为 8∶5，三种模式下对应的彩色画面尺寸相同，均不提供光标点测或相对夹爪的坐标。

**RGB + Depth** 的色条按相机固定，外部相机为 **1200–2200 mm**，腕相机为 **40–440 mm**。由近到远依次为黄、绿、青、蓝、深蓝，超出量程时沿用相应端点颜色，黑色表示无返回。颜色表示可见表面沿该相机光轴的深度。请在同一视角内比较目标和指尖，不能把深度差直接当成夹爪的竖直移动量。

**RGB + Height** 的两路相机共用 **0–250 mm** 固定色标。桌面及以下为深蓝色，越高越接近黄色，达到或超过 250 mm 时均为黄色。颜色表示可见表面相对桌面的竖直高度，不能直接用作夹爪步长。

高度图使用每个像素未取整的正光轴深度，结合当前相机的投影矩阵和位姿，反投影得到可见表面在基座系中的 Z 坐标。桌面位于 Z = 0，腕相机位姿由机械手位姿实时确定。结果保留在原视角的对应像素上，计算无需读取物体坐标、身份或接触状态。

## 复制 Skydive 指令

进入 Focus 后点击左上角的 **Copy Instrument** 复制当前任务指令。自动复制失败时可在弹窗里手动复制。**RGB** 与 **RGB + Depth** 沿用同一段英文指令，**RGB + Height** 仅替换读图提示，任务目标、操作方式和时限相同。每轮发给新的 Skydive 任务，复制本身不会启动 Skydive 或控制机械臂。

普通仿真页按当前任务、控制方式和坐标系生成指令。单臂指令会说明启用的深度或高度观测，双臂指令会说明同步状态。

## 实验录制

1. 在单臂或双臂仿真页确认任务和观测模式。复制指令后点击 **Record**。Focus 的录制按钮在左上角，普通仿真页的窄窗口可能只显示红色圆点。
2. 在浏览器的共享选择框中选**当前仿真标签页**。每轮都需授权。页面会拒绝整屏和窗口。如果浏览器能确认是标签页但无法核对具体页面，会再请你确认。若没有共享标签页选项，换用支持此功能的桌面浏览器。直接打开本地文件无法录制时，可用上方的本机实验入口。
3. 看到黄色「Waiting」或黄色圆环后再发送指令。此时浏览器已共享标签页，页面只记事件，不录视频。复制、查看画面、调整步长或切换视角都不会开录。首条通过校验的机械臂或夹爪指令触发录像和计时，按钮变为红色方块。网页无法区分操作者，请避免自己试按。录像包含所有相机、控件和页面内的观测图，不录声音。
4. 所有对照任务从**首次操控起限时 4 分钟**。完成或计时到 04:00 时手动停止 Skydive，保留松手后至少 2 秒的画面。点击「Stop」或红色方块结束，分别下载同名的录像（优先 WebM，可回退到 MP4）和 JSON 日志。重置、切换场景或随机布局及停止共享都会结束当前录制。
5. 如果一直没有操控，点击「Waiting」结束共享，只下载 JSON 日志。文件只在本机生成，关闭结果窗口或刷新前请完成下载。

日志名包含场景、观测模式和 UTC 开始时间。用文件名将日志与录像配对，粘贴到实验表备注即可。第 2 版日志以首条控制指令为零点，单位为毫秒。负数表示操控前的取样或设置变化，只有日志记录。无指令时以授权为零点，`startedAt` 为 `null`。浏览器采集和编码有延迟，时间点用于定位附近画面。

| 字段 | 含义 |
| --- | --- |
| `settings` | 对照实验记录 `compare: "depth"` 和 `fixedCameras: true`。`swapped: true` 表示腕相机在上方。 |
| `settings.observation`、`settings.depth` | `RGB`、`RGB + Depth`、`RGB + Height` 分别对应 `off`、`dense`、`height`。 |
| 量程与参考面 | 深度图记录 `settings.depthRangesMm.main` 和 `settings.depthRangesMm.wrist`。高度图在 `settings` 中记录 `heightRangeMm: [0, 250]` 和 `heightReference: "table"`。 |
| `waitMs` | 从授权到首次操控的等待时长。无指令时为整段等待时长。 |
| `durationMs` | 从首条控制指令到结束录制的时长。无指令时为 0。 |
| `firstDepthMs` | 仅记录点测模式中首次悬停或点击得到有效深度的时间。三种对照模式均为 `null`。 |
| `firstCommandMs` | 第一条通过仿真校验、交给机械臂或夹爪控制器的指令。 |
| `firstMotionMs` | 指令后首次检测到受控臂关节变化至少 0.005° 或夹爪开度变化至少 0.02 mm 的反馈。精度到反馈帧。 |
| `commandCount` | 已下发的控制指令数。长按可能连续下发，双臂联动一次计一条。 |
| `events` | 按时间排列的取样、深度图开关、步长和坐标系切换、控制目标和运动反馈。悬停读数在 100 ms 窗口内合并，保留首尾和单击。 |
| `initial`、`final` | 机器人初末状态，含关节角、夹爪开度和 TCP 位姿。 |

没有检测到的首次事件记作 `null`。点测模式的 `x`、`y` 以对应画面左上角为原点，归一化到 0–1，`zMm` 为光轴深度。日志可以核对观测配置和操作时间，无法据此判断模型是否利用了深度。请结合录像确认任务结果和窗口遮挡情况。

## 手动测试

从选择页点击 **Trial log**，在新标签页打开当前任务的记录表，例如 `trial-log.html?task=block`。在同一个记录页用 **Task** 切换任务，各任务的记录和汇总彼此独立。记录只在该标签页内存中保留，**刷新或关闭前逐个选择任务并点击 Export CSV**。CSV 第一列为 `Task`，第二列 `Observation` 记录 `RGB`、`RGB + Depth` 或 `RGB + Height`。

- 记录表默认每三行包含三种模式各一次。前三组轮换起始模式，后三组反向轮换，共覆盖六种顺序。可按实际测试顺序修改每行的 **Observation**。
- 每轮使用相同的基座系和操作条件，不向模型提供物体坐标、抓取策略或补充纠错。手动填写首次闭爪是否带起、是否曾带起、闭爪次数、结果和耗时。
- 完成任务须曾带起物体并在释放后放稳。点击 **How to score a trial** 查看当前任务的判定标准。积木归位要求夹爪松开、抬离后，积木底面完整位于垫上至少 2 秒。
- 窗口遮挡、控制冲突或请求未送达时选 **Invalid start**。正常获得控制却没有动作时选 **No action**，耗时留空，两项都计失败。汇总排除结果留空和未有效启动的轮次，首次夹起和完成任务分别按可判定次数计算。

## 普通仿真与旧版点测

普通单臂页 `index.html#sim` 保留相机操作和观测下拉菜单。也可直接指定任务和观测模式，例如 `index.html?task=block&depth=dense#sim`。双臂页仅提供 RGB。

旧版 RGB 与深度点测仍使用含点测说明的共用指令，视角可调，应与固定相机的试验分开统计。

| 模式 | 本地入口（在 web 目录下） | 可用信息 |
| --- | --- | --- |
| 可调视角 RGB | `index.html?task=block&trial=1&depth=off#focus` | 原版双路 RGB |
| 深度点测 | `index.html?task=block&trial=1&depth=z#focus` | 双路 RGB、光轴深度点测和可切换的深度图 |
| 深度点测与 ΔXYZ | `index.html?task=block&depth=xyz#focus` | 在点测基础上增加所指表面相对夹爪 TCP 的基座系 ΔXYZ。包含额外标定与坐标换算，应单独统计 |

点测模式下悬停临时读取，单击固定像素，移出画面后恢复固定点。固定点不会跟踪物体。切换后的深度图以各自图例为准，超出色阶的数值读数仍保留。

## 相机与观测图自检

用「观测模式」表中的积木归位链接分别打开三种模式，等仿真加载完成，在各自的浏览器控制台运行 [tests/check_observations.js](../tests/check_observations.js) 的内容。脚本返回的 `observation` 标明当前模式。三种模式都会检查相机锁定、相机顺序、画幅和观测图显示。脚本还会用 16 位光轴深度核对深度图颜色，并独立计算高度来检查桌面零点和抬高表面的颜色。脚本不发送机械臂指令或启动录制。请与正式 Skydive 测试分开运行。

## 同步 RGB-D 接口

所有深度均来自场景可视网格。点测使用射线交点，深度图使用与 RGB 相同的相机独立渲染，排除模拟阴影平面和辅助网格。可视网格与 MuJoCo 接触几何可能有差异。深度不会改变运动学、摩擦或控制器。

`window.skydive.observe()` 保持原有字段。`window.skydive.observeRGBD()` 在同一次同步调用中返回 `state`、两张 RGB PNG 数据地址 `main`、`wrist` 和 `depth.main`、`depth.wrist`。即使屏幕选择 **RGB + Height**，接口也始终返回原始光轴深度。每路为 640 × 400，与该调用对应的 RGB 对齐。屏幕显示尺寸随窗口变化，不能直接用截图像素索引 API 数组。

每个深度对象包含 `width, height, fx, fy, cx, cy, mm16le`。内参单位为像素，左上像素中心为 (0,0)。最后一项为 Base64 编码的小端无符号 16 位轴向深度，逐行存储，0 无效。下例需从仓库根目录运行，并连接本机服务。

```python
from bridge.example import call, decode_depth

frame = call("observeRGBD")
camera = frame["depth"]["wrist"]
u, v = 320, 200
z = decode_depth(camera)[v * camera["width"] + u]
if z:
    x = (u - camera["cx"]) * z / camera["fx"]
    y = (v - camera["cy"]) * z / camera["fy"]
    print(x, y, z)  # 相机系，右、下、前，毫米
```

`python3 tests/test_depth_bridge.py` 离线验证数据格式。连接本机仿真后用 `python3 tests/depth_smoke.py` 校验五个场景、桌面和积木顶面深度及腕机随动，测试会重置仿真。不要在 Skydive 测试中并行运行。
