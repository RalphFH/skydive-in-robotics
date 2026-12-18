# Dual UR5e · 双臂仿真指南

Open **Dual UR5e** in the [task picker](../web/trials.html), or load [the simulator](../web/dual/index.html) directly. Both UR5e arms use six revolute joints and the project's 80 mm parallel gripper. Grasping depends on contact and friction in one MuJoCo world. No object attaches to the hand automatically.

两台 UR5e 对向安装在桌面左右两侧，基座相距 1.296 m。全局 RGB 相机位于两臂之间的高位，世界坐标为 (0, −0.60, 0.88) m，朝向 (0, 0, 0.08) m。俯角为 53.1°，垂直视场为 42°。两个腕机分别固定在左右夹爪上，垂直视场均为 84°。三路画面同时显示，实验过程中无法拖动或缩放视角。

## Tasks · 任务

| Task | 场景参数 | 成功条件 |
| --- | --- | --- |
| Lift the pot | `?task=lift_pot` | 双手四指共同夹持，锅底离桌至少 80 mm，保持水平。 |
| Carry the pot | `?task=carry_pot` | 在起始侧双手抬锅至少 80 mm，夹持着移至圆垫上方，放下并张开双爪。锅底需水平落在桌面，中心偏差不超过 32 mm。 |
| Stack blocks | `?task=stack_blocks_two` | 分别夹起两块积木，红块完整放在标记内，绿块在红块上方保持接触，松开双爪。 |
| Swap blocks | `?task=swap_blocks` | 两块积木都要被夹起过，最后红块在右侧红框、绿块在左侧绿框内，松开双爪。中间两个灰框可作中转区，顺序不限。 |

Append the scene parameter to `web/dual/index.html` to start from a particular task. The initial lifts, contacts and final arrangement are checked inside the simulator. The final condition must hold for two seconds with less than 2 mm of drift and 3° of rotation.

从左上角选择任务，按 **Copy Instrument** 复制本轮指令。点 **Record**，共享仿真标签页。看到 **Waiting** 后把指令交给 Skydive。首条有效动作开始录制，稳定达标、必要物体跌落至桌下或满 4 分钟自动停录，结束 Skydive 仍需手动操作。**Download** 一次保存 MP4 和 JSON。录制日志包含任务、布局种子、机位、联动设置及两臂的指令和反馈。联动一次只计一条指令。停录后保留现场，用 **Reset** 手动重置。

## Controls · 操控

| Mode | Behavior | 用法 |
| --- | --- | --- |
| Separate | Each panel controls one robot. | 默认独立操作，适合分头对准、堆叠和换位。 |
| Sync | Either panel sends both arms the same command. | 同步开合、升降和搬运。在 Base 下沿相同的世界坐标方向运动。 |
| Mirror | In Base, the opposite arm reverses X, Ry and Rz. | 两臂相向或背向运动，保持其余分量和夹爪指令一致。切换到 Tool 会退出镜像。 |

In **Base**, +X points right, +Y away from the camera and +Z up. In **Tool**, each arm uses its own gripper axes. Steps start at 5 mm and 1°. Hold a button to repeat. Press **Esc** to unlink.

练习抬锅时，使用默认布局，选择 **Base**、**20 mm** 和 **Sync**。在任意侧点六次 **Z−**，再点 **Close**。两侧开度都应接近 36 mm。点六次 **Z+**，观察锅底离桌并保持水平。该操作仅用于手动检查，复制给模型的指令不包含动作序列。

## Browser API · 网页接口

Run this in the dual-arm page console after loading the initial layout. Both grippers move up 5 mm while the right one closes by 10 mm. 在双臂页面初始布局加载完成后，在浏览器控制台运行以下示例。两个夹爪同时上移 5 mm，右夹爪同时合拢 10 mm。

```js
const arms = window.skydive;
const state = arms.step({
  left:  { ee: [0, 0, 5, 0, 0, 0] },
  right: { ee: [0, 0, 5, 0, 0, 0], frame: 'world', gripper: -10 },
});
console.log(state.left.tcp.positionMm, state.right.gripperMm);
const { main, leftWrist, rightWrist } = arms.observe();
```

`step()` validates all requested arms before moving either and returns measured feedback. An omitted arm keeps its target. On-screen sync and step sizes apply only to the controls.

`step()` 先校验所有指定手臂的动作，再一起发令并返回实测反馈。未指定的手臂维持原目标。界面上的同步开关和步长只影响屏幕控件。

| Field · 字段 | English | 中文 |
| --- | --- | --- |
| `ee` | `[dx, dy, dz, rx, ry, rz]` gives a translation in mm and a rotation vector in degrees. Maximum vector lengths are 300 mm and 90° per step. | 前三项为平移量（mm），后三项为旋转向量（度）。每步两个向量的长度上限分别为 300 mm 和 90°。 |
| `frame` | `world` by default, or `tool` using the gripper axes at the start of the step. | 默认 `world`。选 `tool` 时采用动作开始时的夹爪坐标轴。 |
| `gripper` | Add mm to the measured gap. Positive opens, negative closes. Target range is 0–80 mm. Zero or omission keeps the previous command. | 相对实测开度的毫米增量，正开负合，目标范围 0–80 mm。填 0 或省略会保留原指令。 |

`getState()` returns `sceneId`, `instruction`, `revision`, `left` and `right`. Each arm reports `jointsDeg`, `gripperMm`, `tcp.positionMm` relative to the center of the tabletop and `tcp.quaternion` in XYZW order. `observe()` adds three PNG data URLs to the state. Use `capture('leftWrist')` for one view.

`getState()` 返回任务标识、任务说明、指令编号和左右臂反馈。各臂反馈包括关节角、实测开度、以桌面中心为原点的 TCP 世界坐标和 XYZW 顺序的四元数。`observe()` 返回 `state` 和三路 PNG 数据网址。可用 `capture('main')`、`capture('leftWrist')` 或 `capture('rightWrist')` 单独取图。

## Repeat a layout · 复现布局

The crossed arrows shuffle the layout. The circular arrow restores the current layout. To repeat a setup across sessions, choose a scene ID and seed in advance. Call `arms.selectScene('stack_blocks_two', 42)` with your chosen values. Seed 0 selects the practice layout. Seeds 1–4294967295 generate layouts in this simulator. Use `arms.listScenes()` for task IDs, `arms.reset()` to restart and `arms.resetView()` to reset only the camera.

交叉箭头随机换布局，回转箭头重置当前布局。跨会话复现实验时，先指定任务标识和种子，用 `arms.selectScene('stack_blocks_two', 42)` 这样的调用载入。种子 0 对应练习布局，1–4294967295 生成本项目的随机布局。用 `arms.listScenes()` 查看任务标识，`arms.reset()` 重置场景，`arms.resetView()` 仅复位镜头。

## Scope and credits · 仿真范围与来源

Each arm uses inverse kinematics. Contact and friction determine the grasp. Check the images for slipping or collisions. The API omits object poses, contact flags and task scores. For screen-only trials, give the agent access only to the screen and input devices.

两臂分别求解逆运动学，抓取取决于接触和摩擦。请从画面检查滑动和碰撞。接口不提供物体位姿、接触标志或任务分数。做纯视觉测试时，只向智能体开放屏幕与输入权限。

The original two tasks adapt RoboTwin 2.0 [Lift Pot](https://robotwin-platform.github.io/doc/tasks/lift_pot.html) and [Stack Blocks Two](https://robotwin-platform.github.io/doc/tasks/stack_blocks_two.html) using the [upstream layout rules](https://github.com/RoboTwin-Platform/RoboTwin/tree/11702113eb0ef07d57222e2de88770d020b925c5/envs) under the [MIT license](../web/licenses/RoboTwin-LICENSE.txt). This browser simulation uses its own geometry, camera poses, base placement, physics and random sequence. The pot and lid form one rigid body. Results apply to this simulator only.

原有两项任务参考 RoboTwin 2.0 的抬锅、积木堆叠及布局采样规则，沿用上游 MIT 许可。网页版使用自建几何体、相机与基座布局、物理参数和随机序列。锅盖与锅身为同一刚体。实验结果仅适用于本仿真环境。

The arm geometry, inertial parameters and collision proxies derive from [MuJoCo Menagerie UR5e](https://github.com/google-deepmind/mujoco_menagerie/tree/c78175e250ba36b0c131b8886bdce64eb77bb22a/universal_robots_ur5e) under its [BSD license](../web/licenses/ur5e-LICENSE.txt). Rebuild the bundled visual meshes with `python3 tools/pack_ur5e.py /path/to/universal_robots_ur5e` from the repository root. The gripper uses the [Panda hand](../web/licenses/panda-LICENSE.txt). The mount, position controllers, camera poses and contact settings are specific to this simulation.

[Embodied First Exam 的 RoboDojo](https://www.embodied-first-exam.ai/suite/robodojo-real/) 提供了推 T 与积木换位的任务参考。这里使用自建几何体和判定规则，结果仅适用于本仿真。可运行 `node tests/test_dual_tasks.cjs` 与 `node tests/test_advanced_tasks.cjs` 验证默认布局，脚本走仿真指令接口，不调用模型。
