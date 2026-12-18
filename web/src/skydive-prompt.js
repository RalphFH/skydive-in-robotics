// Build from the visible controls at click time. Never include simulator-only state.
(() => {
  'use strict';

  const limits = 'Do not reset, switch apps, inspect the source code, or call APIs.';
  const trialControls = 'Use only the two camera views and the Move, Rotate, step size, and gripper controls. Stay in the Base frame.';
  const trialTime = 'You have 4 minutes from the first arm or gripper command. Stop when done or when time runs out. ';
  const blockTask =
    'Operate the single-arm simulator. Pick up the red A block and center it on the white A pad with the red border. Release the block and raise the gripper. ' +
    trialControls;
  const blockLimit = trialTime + 'Report whether you lifted the block and where it landed after release.';
  const depthAxis = 'Depth is measured along the camera axis. Do not use it directly as the vertical step size.';
  const denseCue =
    'compare the target and fingertips within the same view using each map’s millimeter scale. ' +
    'Yellow is near and dark blue is far. ' + depthAxis;
  // RGB and RGB + Depth share one cue.
  const cameras = 'The external camera is fixed. The wrist camera moves with the gripper. ';
  const blockTrial = [
    blockTask,
    'If depth readings are available, hover over or click the top of the block and the fingertips in the same view. ' +
      'Read both depths in millimeters before deciding how to move. You can toggle the depth map.',
    limits, blockLimit,
  ].join('\n');

  const outcomes = {
    spatial03: 'Report whether you lifted the black bowl and whether it stayed on the white plate after release.',
    spatial06: 'Report whether you lifted the black bowl out of the ramekin and whether it stayed on the white plate after release.',
    can: 'Report whether you lifted the can and whether it stayed inside the basket after release.',
    ring: 'Report whether you lifted the ring and whether it stayed around the peg after release.',
  };
  function pairedPrompt(sceneId, instruction, depth) {
    const views = depth === 'rgb-only' ? cameras.trim() : cameras + 'If depth maps are visible, ' + denseCue;
    if (sceneId === 'block') return [blockTask, views, limits, blockLimit].join('\n');
    if (sceneId === 'push_t' || sceneId === 'drawer') {
      const check = sceneId === 'push_t'
        ? 'Match the shape and orientation on the table. Lifting the T fails the task.'
        : 'Use the brass handle. The cube must stay inside after the drawer is shut.';
      return ['Operate the single-arm simulator. ' + instruction + '. ' + check,
        trialControls, views, limits, trialTime + 'Report the final result from the views.'].join('\n');
    }
    const task = 'Operate the single-arm simulator. ' + instruction + '. ' +
      'Grasp and lift the object, release it at the target, then raise the gripper. ' + trialControls;
    const outcome = outcomes[sceneId] ?? 'Report whether you lifted the object and where it landed after release.';
    return [task, views, limits, trialTime + outcome].join('\n');
  }
  const pairedBlock = pairedPrompt('block');

  function single({ sceneId, instruction, controls }, { axisMode, frame, depth, trial, compare }) {
    if (trial && !axisMode && controls.ee && frame === 'world') {
      if (compare === 'camera') return pairedPrompt(sceneId, instruction, 'rgb-only');
      if (compare === 'depth' && (depth === 'off' || depth === 'dense'))
        return pairedPrompt(sceneId, instruction, depth);
      if (sceneId === 'block' && depth !== 'xyz') return depth === 'dense' ? pairedBlock : blockTrial;
    }

    const lines = ['Operate the single-arm simulator. ' + instruction + '.'];
    if (axisMode || controls.ee) {
      lines.push(frame === 'tool'
        ? 'In the Tool frame, the axes move and rotate with the gripper.'
        : 'In the Base frame, Z+ moves up and Z− moves down. Use small steps to check the X and Y directions.');
      lines.push(axisMode
        ? 'Drag the arrows to move and the rings to rotate. Switch to Fine near the object. Use Close and Open for the gripper.'
        : 'Use the + and − buttons under Move and Rotate, and the gripper controls. Steps are in millimeters and degrees. Reduce the step size near the object.');
    } else if (controls.joint) {
      lines.push('Use the J1–J7 joint buttons and the gripper controls. Check each joint’s direction with small angle steps.');
    } else {
      lines.push('Only the gripper controls are visible. Ask me to show the end effector or joint controls before starting.');
    }
    if (depth === 'dense') {
      lines.push('On the depth maps, ' + denseCue);
    } else if (depth === 'z' || depth === 'xyz') {
      lines.push('Hover over or click the target and fingertips in the same view to read depth in millimeters. ' +
        'You can toggle the depth map. ' + depthAxis);
      if (depth === 'xyz')
        lines.push('ΔXYZ gives the offset from the gripper center to the selected surface in millimeters along the Base axes.');
    }
    if (sceneId === 'push_t' || sceneId === 'drawer')
      return [...lines, 'Use only camera views and on-screen controls. Move clear and report the result.', limits].join('\n');
    lines.push('Use only the two camera views and on-screen controls. Wait for the views to update after each action. ' +
      'After closing the gripper, lift slightly to check that the object moves with it. ' +
      'After releasing the object and raising the gripper, check both views and report the result.', limits);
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
    dialog.setAttribute('aria-label', 'Copy Skydive prompt manually');
    dialog.innerHTML = '<p>Press ⌘C or Ctrl+C to copy the selected prompt.</p>' +
      '<textarea readonly aria-label="Skydive prompt"></textarea>' +
      '<form method="dialog"><button type="submit">Close</button></form>';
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
      feedback.textContent = 'Skydive prompt copied';
      timer = setTimeout(() => { feedback.textContent = ''; }, 1800);
    });
  }

  window.SkydivePrompt = { single, blockTrial, pairedBlock, bind, write };
})();
