// Build from the visible controls at click time. Never include simulator-only state.
(() => {
  'use strict';

  const blockTask =
    '请实际操作当前单臂仿真，把红色 A 积木夹起，移到白底红框 A 垫子中心，松开并抬起夹爪。' +
    '只看两路相机，用基座系的末端增量、步长和夹爪控件。';
  const blockLimit =
    '不要重置、切换应用、查看源码或调用接口。' +
    '从首次操控机械臂或夹爪起，最多 4 分钟。完成或超时就停，报告是否夹起及松手后积木的位置。';
  const denseCue = '请按各图的毫米色条（近黄远深蓝）比较同一相机中目标和指尖的远近。光轴深度不能直接当作竖直距离。';

  // Keep the prompt identical across the two conditions in each comparison.
  const blockAC = blockTask + '外部相机固定，腕相机随夹爪移动。若有伪彩深度图，' + denseCue + blockLimit;
  const blockTrial = blockTask +
    '若画面有光轴深度，请先在同一相机里分别悬停或单击积木顶面和夹爪指尖，读取毫米值，再决定怎么移动。' +
    '可以切换深度图。' + blockLimit;

  function single({ sceneId, instruction, controls }, { axisMode, frame, depth, trial, compare }) {
    if (trial && sceneId === 'block' && !axisMode && controls.ee && frame === 'world') {
      if (depth === 'dense' || (compare === 'ac' && depth === 'off')) return blockAC;
      if (depth !== 'xyz') return blockTrial;
    }

    const lines = ['请实际操作当前单臂仿真，' + instruction + '。'];
    if (axisMode || controls.ee) {
      lines.push(frame === 'tool'
        ? '当前为工具系，平移和旋转方向随夹爪姿态变化。'
        : '当前为基座系，Z+ 上升、Z− 下降。先小幅移动，确认 X、Y 方向。');
      lines.push(axisMode
        ? '在独立控制区拖动箭头平移、拖动圆环旋转，接近物体时用「精细」。用「闭合」「张开」控制夹爪。'
        : '使用末端增量的加减按钮和夹爪控件。平移步长单位为毫米，旋转步长单位为度，接近物体时减小步长。');
    } else if (controls.joint) {
      lines.push('用 J1 至 J7 的关节角按钮和夹爪控件操作。先用小角度步长确认各关节运动方向。');
    } else {
      lines.push('当前仅显示夹爪控件，请先让我展开末端增量或关节角面板再操作。');
    }
    if (depth === 'dense') {
      lines.push('查看伪彩深度图时，' + denseCue);
    } else if (depth === 'z' || depth === 'xyz') {
      lines.push('在同一相机画面悬停或单击目标表面和指尖，读取光轴深度（毫米），可切换深度图。光轴深度不能直接当作下降距离。');
      if (depth === 'xyz')
        lines.push('ΔXYZ 是所指表面相对夹爪中心的位移，沿基座系各轴表示，单位为毫米。');
    }
    lines.push('只看两路相机和屏幕控件，每次操作等画面更新。闭爪后小幅抬升，确认物体跟随。松开并抬起夹爪后，从两路画面检查并报告结果。不要重置、切换应用、查看源码或调用接口。');
    return lines.join('\n');
  }

  async function write(text, parent = document.body) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Local files and embedded browsers may not expose the Clipboard API.
      const temp = document.createElement('textarea');
      temp.value = text;
      temp.readOnly = true;
      temp.style.cssText = 'position:fixed;left:-9999px';
      const previous = document.activeElement;
      parent.append(temp);
      try {
        temp.select();
        return document.execCommand?.('copy') === true;
      } catch {
        return false;
      } finally {
        temp.remove();
        previous?.focus({ preventScroll: true });
      }
    }
  }

  function manualCopy(text) {
    const dialog = document.createElement('dialog');
    dialog.className = 'skydive-manual';
    dialog.setAttribute('aria-label', '手动复制 Skydive 指令');
    dialog.innerHTML = '<p>请按 ⌘C 或 Ctrl+C 复制已选中的指令</p>' +
      '<textarea readonly aria-label="Skydive 操作指令"></textarea>' +
      '<form method="dialog"><button type="submit">关闭</button></form>';
    const field = dialog.querySelector('textarea');
    field.value = text;
    dialog.addEventListener('keydown', (e) => e.stopPropagation());
    dialog.addEventListener('close', () => dialog.remove());
    document.body.append(dialog);
    dialog.showModal();
    field.select();
  }

  function bind(button, getText) {
    const feedback = document.createElement('div');
    feedback.className = 'skydive-feedback';
    feedback.setAttribute('role', 'status');
    document.body.append(feedback);
    let timer;
    button.disabled = false;
    button.addEventListener('click', async () => {
      const text = getText();
      clearTimeout(timer);
      feedback.textContent = '';
      if (!await write(text)) return manualCopy(text);
      feedback.textContent = '已复制 Skydive 指令';
      timer = setTimeout(() => { feedback.textContent = ''; }, 1800);
    });
  }

  window.SkydivePrompt = { single, blockTrial, blockAC, bind, write };
})();
