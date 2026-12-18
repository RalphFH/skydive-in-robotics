# Skydive in Robotics

> **单臂观测对照 · RGB and depth**　下载此分支，保留完整的 `web/` 目录，用桌面浏览器打开 [web/trials.html](web/trials.html)。从七个任务中任选一个，预览并选择相机顺序。将 **Observation** 设为 **RGB** 或 **RGB + Depth**，点击 **Enter Focus**。
>
> **[Dual UR5e](docs/dual.md)**　从选择页右上角进入双臂实验。两台六关节 UR5e 配备平行夹爪，支持独立控制、同向联动和镜像联动，使用三路 RGB。
>
> **[实验录制](docs/depth.zh-CN.md#实验录制)**　在 Focus 左上角点击 **Copy Instrument**，再点击 **Record** 并共享当前仿真标签页。看到 **Waiting** 后将指令发给 Skydive。首条有效的机械臂或夹爪指令触发录像和计时。任务成功、指定物体或放置目标掉下桌、满 4 分钟均会自动停录。请手动停止 Skydive，点击一次 **Download** 保存 MP4 和 JSON。
>
> **[Camera study](web/camera-study.html)**　单独对比圆环任务的四种固定机位，腕机与 RGB 提示词保持一致。**Front · 38.9°** 参考 LIBERO-Pro 的正面斜俯视方向，从机械臂对面看向基座，沿用 Tight 的 0.82 m 距离、瞄准点与 33° 垂直视场。点击预览进入 Focus。切换机位会保留现场，开始下一次实验前请点 **Reset**。回到实验页，点 **Choose logs** 一次选中全部 JSON，在本机统计首次闭爪误差、首次提起、滑脱和最终成功。页面给出了轮换顺序与统计口径。可在全新的圆环实验页运行 [离线几何自检](tests/check_camera_study.js)，它会移动机械臂并重置仿真。
>
> **记录结果**　空闲时点击返回箭头或按 Esc 返回选择页，保留设置。再次进入 Focus 会开始新一轮。**Trial log** 在独立标签页打开，手动填写结果，刷新或关闭前按任务分别导出 CSV。
>
> Open `web/trials.html` locally. Choose a task, camera order and observation mode, then select **Enter Focus**. **RGB** and **RGB + Depth** keep the same prompt for each task. Export each task from **Trial log** before closing the tab. [实验说明与 RGB-D API](docs/depth.zh-CN.md)
>
> 下方项目主页及演示均来自上游，网页演示不包含本分支的改动。

Can OpenAI Skydive complete simulated robot manipulation tasks using only camera views and on-screen controls?

只看相机画面、只用屏幕控件，OpenAI Skydive 能完成机械臂仿真任务吗？

**[Project home · 项目首页](https://619lyz.github.io/skydive-in-robotics/)** · [Single arm · 单臂仿真](https://619lyz.github.io/skydive-in-robotics/#sim) · [Dual arms · 双臂仿真](https://619lyz.github.io/skydive-in-robotics/dual/) · **[Changelog · 更新日志](CHANGELOG.md)**

## Skydive in action · 仿真演示

Both recordings show the main camera, wrist camera and controls at 3× speed. 两段演示均以 3 倍速播放，保留主视角、腕部相机和操控台。

| Bowl on plate · 黑碗放上白盘 | Ring on peg · 圆环套入立柱 |
| :---: | :---: |
| ![The gripper moves the black bowl onto the white plate · 夹爪将黑碗放到白盘上](docs/demos/bowl-on-plate.gif) | ![The gripper lowers the blue ring over the peg · 夹爪将蓝色圆环套入立柱](docs/demos/ring-on-peg.gif) |

## Try it · 开始实验

Use a computer for the simulator. Phones show a desktop recommendation and a link to star the project on GitHub. 手机仅显示电脑端使用提示和 GitHub Star 入口。

Both simulators run MuJoCo locally in WebAssembly. Three.js renders the camera views. You can operate the arms yourself or start Skydive separately. 浏览器在本地运行 MuJoCo 仿真，Three.js 渲染相机画面。可以自己操作，也可以单独启动 Skydive 来测试。

### [Dual UR5e · 双臂仿真](web/dual/index.html)

Choose **Dual UR5e** in the task picker. Both UR5e arms share a tabletop. Use the fixed global view and two wrist cameras to lift a pot, carry it to a trivet, stack blocks or swap their positions. Control each arm separately or use **Sync** and **Mirror**. [Controls, scoring and browser API](docs/dual.md)

从任务选择页点 **Dual UR5e**。抬锅、搬锅、堆叠和积木换位都使用固定俯视主相机与左右腕机。左右臂可独立操作、同向联动或镜像联动。[控制、判定与接口](docs/dual.md)

### [Single arm · 单臂仿真](https://619lyz.github.io/skydive-in-robotics/#sim)

In this branch, **Single arm** on the home page opens the trial picker. For manual control, open `web/index.html#sim` and choose a task in the upper left. The end-effector controls start open and the joint controls start collapsed.

本分支开屏页的 **Single arm** 会进入实验选择页。手动仿真可直接打开 `web/index.html#sim`，点击左上角的场景名切换任务。默认展开六维末端增量，收起关节角控制。[操作与接口指南](docs/guide.zh-CN.md) · [逆运动学与观测边界](docs/kinematics.zh-CN.md)

[![Franka Panda with main and wrist cameras and end-effector controls · 主视角、腕部相机与独立操控区](docs/preview.png)](https://619lyz.github.io/skydive-in-robotics/#sim)

| Mode · 模式 | Controls · 操作 | Feedback · 反馈 |
| --- | --- | --- |
| Drag · 拖拽控制 | Drag XYZ arrows or rotation rings. Use **Fine** for smaller motions. 拖动箭头平移，拖动圆环旋转，选「Fine」微调。 | Main and wrist cameras. 主视角与腕部相机。 |
| Buttons · 按钮控制 | Adjust seven joints or six end-effector increments. Click a step size or type a custom value. Hold to repeat or press multiple buttons at once on a touchscreen. 用眼睛图标切换面板。点选步长或直接输入数值，支持长按和多点同时按压。 | Cameras, joint angles, tool pose and gripper width. 两路画面、关节角、末端位姿和夹爪开度。 |

### [Single-arm focus mode · 单臂简约模式](https://619lyz.github.io/skydive-in-robotics/#focus)

All seven single-arm tasks use a fixed front camera at 38.9° and a wrist camera that follows the gripper. **RGB + Depth** shows depth along each camera’s optical axis.

七个单臂任务都使用固定的正面相机 **Front 38.9°** 和随夹爪移动的腕相机。**RGB + Depth** 显示各相机的光轴深度。

In Focus, the two menus beside **Reset** show the current task and observation. Choosing a different task loads its starting scene and keeps the observation and camera order. Changing only the observation leaves the scene in place. Use **Copy Instrument** again after either change. Both menus lock when you select **Record** and unlock when recording ends. To repeat the same task, save your files, close the results and select **Reset**.

Focus 左上角 **Reset** 右侧依次是任务和观测菜单。切换任务会载入新任务的初始场景，保留观测模式和相机顺序。只切换观测时保留现场。切换后重新点击 **Copy Instrument** 复制指令。从点击 **Record** 到停录期间，两个菜单都会锁定。下载文件并关闭结果窗口后，点击 **Reset** 即可用当前设置重试。

### Single-arm prompt for Skydive · 单臂测试指令模板

> Complete this task — [insert the goal]. Use the six end-effector controls and the gripper. Use only the two camera views and the on-screen controls. Check both views after releasing the object. Report what you see and any uncertainty. Do not reset, inspect the source or use an API.

> 请完成【填写任务目标】。使用六维末端增量和夹爪，只看两路相机画面，只用屏幕控件。松开夹爪后，从两个视角检查结果，说明你看到了什么、还有哪些不确定的地方。不要重置、查看源码或调用程序接口。

Grasping depends on contact and friction. For a screen-only trial, limit the agent to screen and input access. The source and developer tools can reveal the scene.

抓取由接触和摩擦决定。做纯视觉测试时，应只给被测端屏幕与输入权限。源码和开发者工具可以查看场景信息。

### Single-arm trials and recording · 单臂判定与录制

Five placement tasks check for a two-finger lift, correct placement, release and retreat. **Push T** requires sliding and rotating a tile without lifting it. **Pack the drawer** requires opening the drawer, loading the cube and closing it. The object and its destination must stay stable for two seconds to complete the task.

**Push T** 要求贴桌推移并旋转对位，**Pack the drawer** 要求拉开抽屉、放入红方块、关上并撤离。原有五个单臂任务检查双指夹起、正确放置、松手和撤离。物体和目标容器或底座连续稳定 2 秒后即[判定成功](docs/depth.zh-CN.md#单臂成功判定)。

The first valid arm or gripper command starts recording and a four-minute timer. Recording stops automatically on success, if the object or its destination falls off the table, or when time runs out. You can retry if the object lands back on the table. End Skydive separately and select **Download** once to save the MP4 and JSON together.

首条有效的机械臂或夹爪指令触发录像和 4 分钟计时。任务成功、指定物体或放置目标掉下桌、时间用尽均会自动停录。物体掉回桌面时仍可重试。请手动停止 Skydive，点击 **Download** 一起保存 MP4 录像和 JSON 日志。

To save each trial directly into a new subfolder, install FFmpeg with libx264 and ffprobe, then run the following command from the repository root and open [the local trial picker](http://127.0.0.1:8766/trials.html). This mode disables the robot control API. It checks that the saved MP4 contains one H.264 video track and no audio.

```sh
python3 bridge/server.py --port 8766 --runs-dir "$HOME/Project/Web SkyDive/Run"
```

With static files, a browser that supports MP4 recording offers a directory picker or a single ZIP download. If no video was recorded, only the JSON log is saved.

## [Feedback · 问题反馈](https://github.com/619lyz/skydive-in-robotics/issues?tab=readme-ov-file)

[Open a GitHub issue · 提交问题](https://github.com/619lyz/skydive-in-robotics/issues/new?tab=readme-ov-file) with the scene, controls, steps and what happened. Issues are public. Leave out personal information.

在电脑开屏页点击「问题反馈」，登录 GitHub 后即可提交。建议写清任务场景、操控方式、操作步骤和实际结果。内容公开可见，请勿上传个人信息。

## Scope · 实验范围

This is an independent simulation project. Two single-arm tasks follow the goals of [LIBERO-Spatial 03 and 06](https://github.com/Lifelong-Robot-Learning/LIBERO/blob/master/libero/libero/benchmark/libero_suite_task_map.py). The scenes, camera setup and initial states are custom. The [dual-arm tasks](docs/dual.md) extend the RoboTwin-inspired layouts with a coordinated carry and a block exchange. Push T and Swap blocks take inspiration from [RoboDojo](https://www.embodied-first-exam.ai/suite/robodojo-real/). Results are specific to this simulator.

这是独立开发的仿真项目。两项单臂任务参考 LIBERO-Spatial 第 3、6 项的目标，场景、相机和初始状态由本项目重建。双臂抬锅和堆叠参考 RoboTwin 2.0 的布局。推 T 和换位参考 RoboDojo 的任务目标，使用本项目的场景和判定标准。测试结果仅适用于本项目。项目只控制模拟机械臂。

## Run locally · 本地运行

Download the repository, extract it and open [`web/index.html`](web/index.html) in a browser with WebGL and WebAssembly. Keep the `web/` folder intact. Use a modern browser with DecompressionStream support. No build step is required.

下载并解压仓库，保留完整的 `web/` 目录，双击 `web/index.html` 即可离线使用。无需编译或安装 Python。

| Directory · 目录 | Contents · 内容 |
| --- | --- |
| [`web/`](web/) | Browser app, source, assets and dependencies · 网页、源码、模型与依赖 |
| [`docs/`](docs/) | Task demos, controls, API and simulation limits · 任务演示、操作指南、接口与仿真边界 |
| [`bridge/`](bridge/) | Optional Python bridge for the single arm · 可选的单臂本机 Python 服务与示例 |
| [`tests/`](tests/) | Kinematics, contact physics and browser integration · 运动学、接触物理与网页联调测试 |

<details>
<summary>Developer commands · 开发与测试</summary>

Run from the repository root. The browser console exposes `window.skydive`. The Python bridge controls the single-arm page in a local browser session.

在仓库根目录执行命令。浏览器控制台可使用 `window.skydive`。Python 接口仅控制本地服务打开的单臂页面。

To check rendering, evaluate [tests/check_observations.js](tests/check_observations.js) in a fresh, fully loaded trial tab for both observation modes. [相机与观测图自检](docs/depth.zh-CN.md#相机与观测图自检)

```sh
# Node.js 24
node tests/test_ik.cjs
node tests/test_physics.cjs
node tests/test_task_contacts.cjs
node tests/test_task_success.cjs
node tests/test_success_simulation.cjs
node tests/test_advanced_tasks.cjs
node tests/test_dual_tasks.cjs
node tests/test_recording_lifecycle.cjs
node tests/dual_physics.cjs
node tests/dual_goals.cjs
node tests/test_skydive_prompt.cjs

# Playwright + Chrome
node tests/check_entry.cjs
node tests/check_dual.cjs

# Python 3.9+
python3 bridge/server.py
```

Open the [manual simulator](http://127.0.0.1:8765/#sim) and keep it in the foreground. In a second terminal, run the integration test. It resets the simulation.

打开上面的本地网址，保持页面在前台。另开终端运行联调测试，测试会重置场景。

```sh
python3 tests/smoke_test.py --all
```

For maintainers, GitHub Pages serves the root of the `gh-pages` branch. Publish the committed `web/` directory from `main` with the commands below.

维护者在 `main` 上提交改动后，用以下命令同步源码和网页。GitHub Pages 只发布 `gh-pages` 分支里的网页文件。

```sh
git push origin main
git subtree push --prefix=web origin gh-pages
```

</details>

## License · 许可

Original code is available under the [MIT License](LICENSE). The RoboTwin task adaptations, MuJoCo, the Panda and UR5e models, Three.js, the GitHub Octicon and the wood texture retain their [upstream licenses and notices](web/licenses/).

原创代码采用 MIT 许可证。[RoboTwin 任务移植](web/licenses/RoboTwin-LICENSE.txt)、物理引擎、机械臂模型、渲染库、GitHub 图标及木纹贴图遵循各自的许可条款。
