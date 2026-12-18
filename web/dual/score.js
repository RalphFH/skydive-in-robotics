// Only the simulator calls this. No stage labels or poses go to the agent.
(() => {
  'use strict';
  const upright = node => 1 - 2 * (node.quaternion.x ** 2 + node.quaternion.y ** 2);
  const fit = (node, x, y, z) => {
    const p = node.position, rotation = new THREE.Matrix4().makeRotationFromQuaternion(node.quaternion);
    const r = rotation.elements;
    const extent = i => .025 * (Math.abs(r[i]) + Math.abs(r[i+4]) + Math.abs(r[i+8]));
    return Math.abs(p.x-x) + extent(0) <= .044 && Math.abs(p.y-y) + extent(1) <= .044 &&
      Math.abs(p.z-z) < .004;
  };
  window.createDualScorer = (id, props, physics) => {
    const nodes = props.map(p => p.node);
    const lifted = nodes.map(() => false);
    let anchor = null, time = 0, done = false, carried = false;
    function valid() {
      const hit = physics.contacts();
      const released = () => !hit.some(c => c.arm) &&
        ['left','right'].every(side => physics.read(side).width > 64);
      const [a,b] = nodes;
      if (id === 'lift_pot' || id === 'carry_pot') {
        const p = a.position;
        const held = hit[0].pads === 15 && !hit[0].support && upright(a) > .985;
        if (id === 'lift_pot') return held && p.z >= .080;
        const offset = Math.hypot(p.x,p.y-.15);
        // A lift followed by sliding the pot across the table cannot pass.
        lifted[0] ||= held && p.z >= .080 && p.y < 0;
        carried ||= lifted[0] && held && p.z > .012 && offset <= .05;
        if (hit[0].support && offset > .05) {
          lifted[0] = false;
          carried = false;
        }
        return carried && released() && hit[0].support && upright(a) > .99 &&
          Math.abs(p.z) < .004 && offset <= .032;
      }
      hit.forEach((c,i) => {
        lifted[i] ||= !c.support && !c.other && nodes[i].position.z > .031 &&
          ((c.pads & 3) === 3 || (c.pads & 12) === 12);
      });
      if (!lifted.every(Boolean) || !released() || !hit[0].support) return false;
      if (id === 'swap_blocks') return hit[1].support && fit(a,.2,0,.025) && fit(b,-.2,0,.025);
      return fit(a,0,-.13,.025) && hit[1].other && !hit[1].support &&
        fit(b,a.position.x,a.position.y,.075);
    }
    return elapsed => {
      if (done) return false;
      if (nodes.some(node => node.position.z < -.10)) {
        done = true;
        return 'item-fell';
      }
      if (!valid()) {
        anchor = null;
      } else if (!anchor || nodes.some((n,i) => n.position.distanceTo(anchor[i].p) > .002 ||
          n.quaternion.angleTo(anchor[i].q) > Math.PI/60)) {
        anchor = nodes.map(n => ({ p: n.position.clone(), q: n.quaternion.clone() }));
        time = 0;
      } else {
        time += elapsed;
        if (time >= 2) {
          done = true;
          return 'success';
        }
      }
      return false;
    };
  };
})();
