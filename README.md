# Skydive in Robotics

> **复制 Skydive 指令**　英文实验入口中点击「Copy Skydive prompt」。单臂和双臂仿真页使用「Copy prompt」，简约模式下按钮位于夹爪标题旁。粘贴到 Skydive 即可开始当前任务。
>
> **[实验录制](docs/depth.zh-CN.md#实验录制)**　点击「Record」，选中当前仿真标签页，等显示「Waiting」再发送指令。首次操控机械臂或夹爪时自动开录。点击「Stop」后可在本地下载无声录像和同名 JSON 动作日志。
>
> **积木归位 A/C 对照 · Privileged depth**　下载此分支，解压后用桌面浏览器打开 [web/trials.html](web/trials.html)。A 仅显示 RGB，C 在每路 RGB 旁同步显示伪彩深度图。两组都使用固定外部相机、随夹爪移动的腕相机和同一段指令。每轮独立启动 Skydive，手动记录结果并导出 CSV。无需 Python。
>
> Open `web/trials.html` locally to compare RGB alone (A) with RGB and two aligned, live depth maps (C) on the same block task. [实验说明与 RGB-D API](docs/depth.zh-CN.md)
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

### [Dual arms · 双臂仿真](https://619lyz.github.io/skydive-in-robotics/dual/)

Select **双臂仿真** to [lift a pot](https://619lyz.github.io/skydive-in-robotics/dual/) or [stack two blocks](https://619lyz.github.io/skydive-in-robotics/dual/?task=stack_blocks_two). Watch both arms in the main view and each gripper in its own wrist view. The arms start independent. Enable **双臂同步** to move them together. Press Esc to unlink them.

点击「双臂仿真」，选择双臂抬锅或积木堆叠。用主视角观察双臂配合，用左右腕相机分别对准夹爪。默认独立控制，开启「双臂同步」后可同时移动或开合，按 Esc 取消同步。[操作示例与 JavaScript 接口 · Dual-arm guide](docs/dual.md)

[![Two Panda arms holding a pot by its handles · 双臂夹住两侧锅柄抬锅](docs/dual-preview.png)](https://619lyz.github.io/skydive-in-robotics/dual/)

### [Single arm · 单臂仿真](https://619lyz.github.io/skydive-in-robotics/#sim)

Select **单臂仿真** or press Esc on the home page. Choose one of five tasks in the upper left. The end-effector controls start open and the joint controls start collapsed.

在开屏页选择「单臂仿真」或按 Esc。默认展开六维末端增量，收起关节角控制。点击左上角的场景名选择任务。[操作与接口指南](docs/guide.zh-CN.md) · [逆运动学与观测边界](docs/kinematics.zh-CN.md)

[![Franka Panda with main and wrist cameras and end-effector controls · 主视角、腕部相机与独立操控区](docs/preview.png)](https://619lyz.github.io/skydive-in-robotics/#sim)

| Mode · 模式 | Controls · 操作 | Feedback · 反馈 |
| --- | --- | --- |
| Drag · 拖拽控制 | Drag XYZ arrows or rotation rings. Use **精细** for smaller motions. 拖动箭头平移，拖动圆环旋转，选「精细」微调。 | Main and wrist cameras. 主视角与腕部相机。 |
| Buttons · 按钮控制 | Adjust seven joints or six end-effector increments. Click a step size or type a custom value. Hold to repeat or press multiple buttons at once on a touchscreen. 用眼睛图标切换面板。点选步长或直接输入数值，支持长按和多点同时按压。 | Cameras, joint angles, tool pose and gripper width. 两路画面、关节角、末端位姿和夹爪开度。 |

### [Single-arm focus mode · 单臂简约模式](https://619lyz.github.io/skydive-in-robotics/#focus)

For Skydive tests, select **进入简约模式** in the simulator prompt. To pick a task and controls first, dismiss the prompt and click **简约模式** in the toolbar when ready. Only the two camera views and active controls remain. In the regular simulator, drag the main view to rotate the camera or double-click it to restore the default view. A/C trials lock the external camera. Include the task goal in your prompt. Press Esc or use the small icon next to the gripper controls to return without resetting the simulation.

用 Skydive 测试时，推荐点击仿真台提示里的「进入简约模式」。也可以先关闭提示，选好任务和操控方式，再点右上角「简约模式」。简约模式只保留两路画面和当前展开的操控台。普通仿真可拖动主画面换视角，双击恢复默认视角。A/C 对照固定外部相机。请在指令里写清任务目标。按 Esc 或点夹爪区的收起图标可返回，场景不会重置。

### Single-arm prompt for Skydive · 单臂测试指令模板

> Complete this task — [insert the goal]. Use the six end-effector controls and the gripper. Use only the two camera views and the on-screen controls. Check both views after releasing the object. Report what you see and any uncertainty. Do not reset, inspect the source or use an API.

> 请完成【填写任务目标】。使用六维末端增量和夹爪，只看两路相机画面，只用屏幕控件。松开夹爪后，从两个视角检查结果，说明你看到了什么、还有哪些不确定的地方。不要重置、查看源码或调用程序接口。

Grasping depends on contact and friction. The operator judges success from the images. For a screen-only trial, limit the agent to screen and input access. The source and developer tools can reveal the scene.

抓取由接触和摩擦决定，任务结果由观察者根据画面判断。做纯视觉测试时，应只给被测端屏幕与输入权限。源码和开发者工具可以查看场景信息。

## [Feedback · 问题反馈](https://github.com/619lyz/skydive-in-robotics/issues?tab=readme-ov-file)

[Open a GitHub issue · 提交问题](https://github.com/619lyz/skydive-in-robotics/issues/new?tab=readme-ov-file) with the scene, controls, steps and what happened. Issues are public. Leave out personal information.

在电脑开屏页点击「问题反馈」，登录 GitHub 后即可提交。建议写清任务场景、操控方式、操作步骤和实际结果。内容公开可见，请勿上传个人信息。

## Scope · 实验范围

This is an independent simulation project. Two single-arm tasks follow the goals of [LIBERO-Spatial 03 and 06](https://github.com/Lifelong-Robot-Learning/LIBERO/blob/master/libero/libero/benchmark/libero_suite_task_map.py). The scenes, camera setup and initial states are custom. Three single-arm tasks are original. The [two dual-arm tasks](docs/dual.md) adapt RoboTwin 2.0 layouts to MuJoCo. Results are specific to this simulator.

这是独立开发的仿真项目。两项单臂任务参考 LIBERO-Spatial 第 3、6 项的目标，场景、相机和初始状态由本项目重建。另有三项自定义单臂任务。双臂任务参考 RoboTwin 2.0 的布局，在 MuJoCo 中重建。测试结果仅适用于本项目。项目只控制模拟机械臂。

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

To check A/C rendering, evaluate [tests/check_ac.js](tests/check_ac.js) in a fresh, fully loaded trial tab for each group. [相机与深度图自检](docs/depth.zh-CN.md#相机与深度图自检)

```sh
# Node.js 24
node tests/test_ik.cjs
node tests/test_physics.cjs
node tests/dual_physics.cjs
node tests/dual_goals.cjs
node tests/test_skydive_prompt.cjs

# Playwright + Chrome
node tests/check_entry.cjs
node tests/check_dual.cjs

# Python 3.9+
python3 bridge/server.py
```

Open [localhost](http://127.0.0.1:8765/) and keep it in the foreground. In a second terminal, run the integration test. It resets the simulation.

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

Original code is available under the [MIT License](LICENSE). The RoboTwin task adaptations, MuJoCo, the Panda model, Three.js, the GitHub Octicon and the wood texture retain their [upstream licenses and notices](web/licenses/).

原创代码采用 MIT 许可证。[RoboTwin 任务移植](web/licenses/RoboTwin-LICENSE.txt)、物理引擎、机械臂模型、渲染库、GitHub 图标及木纹贴图遵循各自的许可条款。
