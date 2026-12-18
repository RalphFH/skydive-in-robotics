// Single-arm scoring runs after physics, never in the controller or observation API.
// Lengths in metres. Body origins are at the base of each prop (props.js / kitchen.js).
(() => {
  'use strict';
  const T = THREE;
  const bowl = { item: 'bowl', target: 'plate', halfHeight: .01925 };
  const tasks = {
    block: { item: 'block', target: 'pad', halfHeight: .027 },
    can: { item: 'can', target: 'basket', halfHeight: .05 },
    ring: { item: 'ring', target: 'peg', halfHeight: .013 },
    spatial03: bowl,
    spatial06: bowl,
  };

  // Check the live destination frame. Each destination is itself a movable body.
  function placed(kind, center, rotation, surface) {
    const { x, y, z } = center;
    const r = rotation.elements;
    if (kind === 'block') {
      // Project all eight corners. Even a rotated cube must fit the 125 mm pad.
      const extent = i => .027 * (Math.abs(r[i]) + Math.abs(r[i + 4]) + Math.abs(r[i + 8]));
      return Math.abs(x) + extent(0) <= .0625 && Math.abs(y) + extent(1) <= .0625 &&
        Math.abs(z - surface - .027) < .002;
    }
    if (kind === 'can') {
      // The can may lie on its side. Bound its cylinder along each basket axis.
      const extent = a => .05 * Math.abs(a) + .03 * Math.sqrt(Math.max(0, 1 - a * a));
      return Math.abs(x) + extent(r[8]) <= .0845 && Math.abs(y) + extent(r[9]) <= .0765 &&
        Math.abs(z - extent(r[10]) - surface) < .004;
    }
    if (kind === 'ring') {
      // A 7 mm shaft must pass through the 18 mm bore, with 1 mm solver tolerance.
      return Math.hypot(x, y) <= .012 && Math.abs(z - surface - .013) < .003 &&
        Math.abs(r[10]) > .97;
    }
    // The foot of the correct bowl must fit within the plate, including its sloping rim.
    const footX = x - r[8] * bowl.halfHeight, footY = y - r[9] * bowl.halfHeight;
    const footZ = z - r[10] * bowl.halfHeight;
    return Math.hypot(footX, footY) + .0215 <= .0837 && r[10] > .9 &&
      footZ >= surface - .003 && footZ <= .019;
  }

  const snapshot = node => ({ p: node.position.clone(), q: node.quaternion.clone() });
  const steady = (node, ref) => node.position.distanceToSquared(ref.p) <= .002 ** 2 &&
    node.quaternion.angleTo(ref.q) <= 3 * Math.PI / 180;

  function contactTask(config, props, physics) {
    const push = config.id === 'push_t', id = push ? 'tile' : 'parcel';
    const item = props.find(p => p.id === id).node;
    const tray = props.find(p => p.id === 'tray')?.node;
    const goal = new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1), config.yaw || 0);
    const center = new T.Vector3(), rotation = new T.Matrix4();
    let opened = false, lifted = false, packed = false, anchor = null, done = false;
    function valid(tcp) {
      const hit = physics.taskContacts(id, 'tray');
      if (push) {
        const {x,y,z} = item.position;
        return !hit.robot && hit.other && Math.abs(z) < .002 &&
          Math.hypot(x-config.goal[0], y-config.goal[1]) <= .015 &&
          item.quaternion.angleTo(goal) <= 8*Math.PI/180 &&
          (tcp[2] > .05 || Math.hypot(tcp[0]-x,tcp[1]-y) > .11);
      }
      const travel = config.goal[1] - tray.position.y;
      opened ||= travel >= .10;
      lifted ||= opened && hit.left && hit.right && !hit.target && !hit.other && item.position.z > .005;
      center.set(0,0,.021).applyQuaternion(item.quaternion).add(item.position).sub(tray.position);
      const r = rotation.makeRotationFromQuaternion(item.quaternion).elements;
      const extent = i => .021 * (Math.abs(r[i]) + Math.abs(r[i+4]) + Math.abs(r[i+8]));
      const inside = hit.target && !hit.robot && !hit.other &&
        Math.abs(center.x) + extent(0) <= .0745 && Math.abs(center.y) + extent(1) <= .0605 &&
        Math.abs(center.z - extent(2) - .009) < .003;
      packed ||= lifted && travel > .085 && inside;
      return packed && inside && travel <= .008 && !physics.taskContacts('tray').robot && tcp[2] > .10;
    }
    return (tcp, elapsed) => {
      if (done) return false;
      if (item.position.z < -.005 && physics.belowTable(id)) {
        done = true;
        return 'item-fell';
      }
      if (push && physics.tileLifted()) {
        done = true;
        return 'tile-lifted';
      }
      if (!valid(tcp)) anchor = null;
      else if (!anchor || !steady(item, anchor.item) || (tray && !steady(tray, anchor.tray))) {
        anchor = { item: snapshot(item), tray: tray && snapshot(tray), time: 0 };
      } else {
        anchor.time += elapsed;
        done = anchor.time >= 2;
      }
      return done && 'success';
    };
  }

  window.createTaskScorer = (config, props, physics) => {
    if (config.id === 'push_t' || config.id === 'drawer') return contactTask(config, props, physics);
    const rule = tasks[config.id];
    if (!rule) return null;
    const item = props.find(p => p.id === rule.item)?.node;
    const target = props.find(p => p.id === rule.target)?.node;
    if (!item || !target) return null;
    const center = new T.Vector3(), local = new T.Vector3();
    const inverse = new T.Quaternion(), orientation = new T.Quaternion();
    const rotation = new T.Matrix4();
    const updateCenter = () => center.set(0, 0, rule.halfHeight)
      .applyQuaternion(item.quaternion).add(item.position);
    let supportZ = updateCenter().z;
    let lifted = false, anchor = null, done = false;
    // Measure the first closing sequence only. A repeated Close or a slider
    // moving farther inward is still the same grasp until an opening command.
    const grasp = { firstCloseMm: null, firstLift: false, slip: false };
    let closing = false, heldZ = null;
    function grip(tcp, width, next) {
      if (next > width + .01) closing = false;
      if (grasp.firstCloseMm || next >= width - .01) return;
      updateCenter();
      grasp.firstCloseMm = [tcp[0] - center.x, tcp[1] - center.y].map(m => Math.round(m * 1e6) / 1000);
      closing = true;
    }

    function valid(tcp) {
      updateCenter();
      const hit = physics.taskContacts(rule.item, rule.target);
      if (!lifted && (hit.other || hit.target)) supportZ = Math.min(supportZ, center.z);
      const held = hit.left && hit.right && !hit.other && !hit.target && center.z >= supportZ + .005;
      if (closing) {
        if (held) {
          grasp.firstLift = true;
          heldZ = center.z;
        } else if (heldZ !== null && !hit.left && !hit.right && !hit.target && center.z <= heldZ - .005) {
          // Conservative slip proxy. Intentional releases and peg contact are excluded.
          grasp.slip = true;
        }
      }
      if (!lifted) {
        lifted = held;
        return false;
      }
      if (hit.robot || !hit.target || hit.other) return false;
      // Opening in place is not a retreat. The TCP must clear the prop vertically
      // by 10 mm or move away laterally. A fallen destination cannot count.
      if (tcp[2] < center.z + rule.halfHeight + .01 &&
          Math.hypot(tcp[0] - center.x, tcp[1] - center.y) < .10) return false;
      if (Math.abs(target.position.z) > .01 || rotation.makeRotationFromQuaternion(target.quaternion).elements[10] < .96)
        return false;
      inverse.copy(target.quaternion).invert();
      local.copy(center).sub(target.position).applyQuaternion(inverse);
      orientation.multiplyQuaternions(inverse, item.quaternion);
      return placed(rule.item, local, rotation.makeRotationFromQuaternion(orientation), config.goal[2]);
    }

    // Count only simulated live frames, not time spent asleep or synchronously
    // driving a command. Compare against the start of the interval to catch drift.
    function evaluate(tcp, elapsed) {
      if (done) return false;
      // Either required prop can be knocked off even before a first grasp.
      // Ignore other objects and allow another attempt after a drop on the table.
      const itemFell = item.position.z < -.005 && physics.belowTable(rule.item);
      const targetFell = target.position.z < -.005 && physics.belowTable(rule.target);
      if (itemFell || targetFell) {
        done = true;
        return itemFell ? 'item-fell' : 'target-fell';
      }
      if (!valid(tcp)) {
        anchor = null;
      } else if (!anchor || !steady(item, anchor.item) || !steady(target, anchor.target)) {
        anchor = { item: snapshot(item), target: snapshot(target), time: 0 };
      } else {
        anchor.time += elapsed;
        done = anchor.time >= 2;
      }
      return done && 'success';
    }
    return Object.assign(evaluate, { grip, grasp });
  };
})();
