// Six revolute joints. Body frames, inertias and collision proxies adapted
// from MuJoCo Menagerie universal_robots_ur5e/ur5e.xml, BSD-3-Clause.
// The base yaw is set by the workcell. Both tools are 80 mm parallel grippers.
((root) => {
  'use strict';
  const h = Math.SQRT1_2, I = [0, 0, 0, 1], Y = [0, h, 0, h];
  const y = [0, 1, 0], z = [0, 0, 1];
  const offsets = [
    [[0, 0, .163], I], [[0, .138, 0], Y], [[0, -.131, .425], I],
    [[0, 0, .392], Y], [[0, .127, 0], I], [[0, 0, .100], I],
  ];
  const axes = [z, y, y, y, z, y];
  const mount = { p: [0, .100, 0], q: [-h, 0, 0, h] };
  const limits = axes.map((_, i) => i === 2 ? [-3.1415, 3.1415] : [-2*Math.PI, 2*Math.PI]);
  // Both tool centres start locally at (448, 0, 222) mm, facing down.
  const home = [-.303756823, -1.640657614, 2.065471549, -1.995610264, -1.570796327, -1.87455315];
  const inertia = [
    [3.7, [0, 0, 0], [.0102675, .0102675, .00666]],
    [8.393, [0, 0, .2125], [.133886, .133886, .0151074]],
    [2.275, [0, 0, .196], [.0311796, .0311796, .004095]],
    [1.219, [0, .127, 0], [.0025599, .0025599, .0021942]],
    [1.219, [0, 0, .1], [.0025599, .0025599, .0021942]],
    [.1889, [0, .0771683, 0], [.0000990863, .000132134, .0000990863]],
  ];
  const capsule = (radius, half, pos, across = false) => ({
    type: 'capsule', size: [radius, half], pos, euler: [across ? Math.PI/2 : 0, 0, 0],
  });
  const shapes = {
    link0: [{type: 'cylinder', size: [.075,.095], pos: [0,0,.0475]}],
    link1: [capsule(.06, .06, [0,0,-.04])],
    link2: [capsule(.06, .06, [0,-.04,0], true), capsule(.05, .2, [0,0,.2])],
    link3: [capsule(.055, .06, [0,.08,0], true), capsule(.038, .19, [0,0,.2])],
    link4: [capsule(.04,.07,[0,.05,0], true)],
    link5: [capsule(.04,.06,[0,0,.04]), capsule(.04,.04,[0,.02,.1], true)],
    link6: [{type: 'cylinder', size: [.04,.04], pos: [0,.08,0], euler: [Math.PI/2,0,0]}],
  };
  root.UR5e = { offsets, axes, mount, limits, home, inertia, shapes };
  root.UR5eKinematics = root.createArmKinematics(root.UR5e);
})(window);
