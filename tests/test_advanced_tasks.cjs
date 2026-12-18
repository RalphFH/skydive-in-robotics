'use strict';
// Real MuJoCo and the single-arm command loop, without a browser or a recorder.
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
global.window = global;
global.document = { baseURI: pathToFileURL(require.resolve('../web/vendor/mujoco.js')).href };
global.location = { search: '' };
global.THREE = require('../web/vendor/three.min.js');
require('../web/vendor/mujoco.js');
require('../web/assets/panda-assets.js');
require('../web/src/kinematics.js');
require('../web/src/robot-shapes.js');
require('../web/src/physics.js');
require('../web/src/tasks.js');
require('../web/src/props.js');
require('../web/src/kitchen.js');
require('../web/src/task-success.js');
require('../web/src/simulation.js');

const noop = () => {};
let frame, now = 0;
global.requestAnimationFrame = callback => (frame = callback);
global.addEventListener = noop;
function wait(ms) {
  for (let elapsed = 0; elapsed < ms; elapsed += 20) frame(now += 20);
}

function taskObjects(config) {
  const scene = new THREE.Scene(), props = [];
  if (!['push_t','drawer'].includes(config.id)) return props;
  const empty = () => new THREE.Group();
  buildTaskProps({
    T: THREE, scene, surface: noop, box: empty, cylinder: empty, mesh: empty,
    group(parent, ...xyz) {
      const node = empty();
      if (xyz.length) node.position.set(...xyz);
      parent.add(node);
      return node;
    },
    rigid(node, id, mass, shapes, friction = .65, rail = null) {
      scene.attach(node);
      props.push({ node, id, mass, shapes, friction, rail,
        pos: node.position.toArray(), quat: node.quaternion.toArray() });
    },
  }, config);
  return props;
}
global.SkyViewport = initial => {
  let props = taskObjects(initial);
  return {
    objects: () => props, update: noop, resetView: noop, draw: noop,
    changeScene(config) { props = taskObjects(config); },
  };
};

(async () => {
  const mj = await loadPhysicsEngine();
  Object.defineProperty(performance, 'now', { value: () => now });
  const outcomes = [];
  const { api, view } = createSimulation(mj, noop, noop, reason => outcomes.push(reason));
  function check() {
    wait(60);
    if (!process.env.DEBUG) return;
    const s = api.getState();
    console.log(s.tcp.positionMm.map(Math.round).join(','),s.gripperMm,...view.objects().filter(p=>p.mass)
      .map(({node:n,id})=>id+' '+n.position.toArray().map(x=>Math.round(x*1000)).join(',')+' @'+Math.round(n.rotation.z*180/Math.PI)),outcomes);
  }
  function go(x,y,z,depth=0) {
    assert.ok(depth < 6, "Waypoint blocked");
    const t = api.getState().tcp.positionMm;
    const distance = Math.hypot(x-t[0],y-t[1],z-t[2]);
    if (distance > 95) {
      go((x+t[0])/2,(y+t[1])/2,(z+t[2])/2,depth+1);
      return go(x,y,z,depth+1);
    }
    api.moveEE([x-t[0],y-t[1],z-t[2],0,0,0]);
    check();
  }
  function grip(width) { api.setGripper(width); check(); }
  api.selectScene('push_t');
  go(455,-65,155);
  go(455,-65,17);
  grip(0);
  go(455,-65,110);
  wait(2200);
  check();
  assert.deepEqual(outcomes.splice(0), ['tile-lifted'], 'Picking up the T ends the trial');

  // Push with the closed gripper. Reposition and push from a second direction.
  api.selectScene('push_t');
  grip(0);
  const y = -105;
  go(317,y,170);
  go(317,y,16);
  for (const x of [355,395,435,475]) go(x,y,16);
  go(475,y,110);
  wait(2200);
  assert.deepEqual(outcomes, [], 'The first push alone is insufficient');
  go(495,-175,110);
  go(495,-175,16);
  for (const dy of [-135,-95,-55,-15,25,65]) go(495,dy,16);
  go(495,65,110);
  wait(2200);
  check();

  assert.deepEqual(outcomes.splice(0), ['success'], 'Push T');

  // Slide the drawer out, load the cube, then shut and release.
  api.selectScene('drawer');
  check();
  go(430,-10,165);
  go(430,-10,68);
  grip(0);
  for (const y of [-45,-85,-125,-155]) go(430,y,68);
  grip(80);
  go(430,-155,165);
  go(520,-195,165);
  go(520,-195,24);
  grip(0);
  go(520,-195,155);
  go(430,15,155);
  go(430,15,74);
  grip(80);
  go(430,15,165);
  wait(2200);
  assert.deepEqual(outcomes, [], 'An open drawer is incomplete');
  go(430,-155,165);
  go(430,-155,68);
  grip(0);
  for (const y of [-120,-80,-40,-10]) go(430,y,68);
  grip(80);
  go(430,-10,165);
  wait(2200);
  check();
  assert.deepEqual(outcomes.splice(0), ['success'], 'Drawer');
  api.reset();
  wait(2200);
  assert.deepEqual(outcomes, []);
  console.log('PASS Push T and Pack the drawer');
})().catch(err => { console.error(err.message, err.stack?.slice(0,650)); process.exitCode=1; });
