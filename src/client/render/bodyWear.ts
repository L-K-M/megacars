// Contact coordinates come from the simulation's event buffer. Only the race
// view owns this history. The world remains authoritative about repairs.
import * as THREE from 'three';
import { Ev, type EventBuffer } from '../../shared/sim/events.ts';

interface Pose {
  id: number;
  x: number;
  z: number;
  heading: number;
  damage: number;
}

interface Skin {
  geo: THREE.BufferGeometry;
  rest: THREE.BufferAttribute;
  normal: THREE.BufferAttribute;
}

const { clamp, smoothstep } = THREE.MathUtils;

export class BodyWear {
  private readonly skin: Skin[] = [];
  private readonly corners = [0, 0, 0, 0];
  private readonly bands = [0, 0, 0, 0];
  private damage = 0;

  // After merging, lamps, stripes and bodywork share body coordinates.
  // Wheels, equipment and the roof roundel stay rigid.
  step(body: THREE.Group, car: Pose, events: EventBuffer): void {
    if (this.damage === car.damage) return;
    let strongest = 0;
    let hit = -1;
    for (let i = 0; i < events.count; i++) {
      const e = events.list[i];
      if (e.kind !== Ev.CarHit && e.kind !== Ev.WallHit) continue;
      if (e.car !== car.id && !(e.kind === Ev.CarHit && e.other === car.id)) continue;
      if (e.value > strongest) { strongest = e.value; hit = i; }
    }
    const gained = car.damage - this.damage;
    if (gained < 0) {
      for (let k = 0; k < 4; k++) this.corners[k] *= car.damage / this.damage;
    } else if (gained > 0 && hit >= 0) {
      const e = events.list[hit];
      const dx = e.x - car.x, dz = e.z - car.z;
      const c = Math.cos(car.heading), s = Math.sin(car.heading);
      const x = clamp((c * dx + s * dz) / 0.85, -1, 1);
      const z = clamp((c * dz - s * dx) / 1.5, -1, 1);
      for (let k = 0; k < 4; k++) {
        const weight = (1 + (k & 1 ? x : -x)) * (1 + (k & 2 ? z : -z));
        this.corners[k] = Math.min(1, this.corners[k] + gained * weight);
      }
    }
    this.damage = car.damage;
    let dirty = false;
    for (let k = 0; k < 4; k++) {
      const band = Math.round(this.corners[k] * 12);
      if (this.bands[k] !== band) dirty = true;
      this.bands[k] = band;
    }
    if (!dirty) return;
    if (!this.skin.length) {
      for (const m of body.children) {
        if (!(m instanceof THREE.Mesh) || m.material.map || m.material.transparent) continue;
        m.updateMatrix();
        // A single lamp bar may still have its own local translation.
        // CarView batches all shared primitives before handing us the body.
        const geo = m.geometry as THREE.BufferGeometry;
        geo.applyMatrix4(m.matrix);
        m.position.set(0, 0, 0);
        m.quaternion.identity();
        m.scale.setScalar(1);
        m.updateMatrix();
        this.skin.push({ geo, rest: geo.attributes.position.clone(), normal: geo.attributes.normal.clone() });
      }
    }
    for (const { geo, rest, normal } of this.skin) {
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = rest.getX(i), y = rest.getY(i), z = rest.getZ(i);
        const u = smoothstep(x, -0.85, 0.85), v = smoothstep(z, -1.45, 1.45);
        const front = this.bands[0] * (1 - u) + this.bands[1] * u;
        const rear = this.bands[2] * (1 - u) + this.bands[3] * u;
        const depth = (front * (1 - v) + rear * v) / 12 * (1 - smoothstep(y, 0.88, 1.25));
        const side = smoothstep(Math.abs(x), 0.52, 1.05);
        const end = smoothstep(Math.abs(z), 1.35, 2.32);
        const lip = Math.max(side, end) * depth;
        p.setXYZ(i, x - Math.sign(x) * 0.19 * side * depth,
          y + lip * (0.04 + 0.09 * (1 - Math.abs(x))), z - Math.sign(z) * 0.36 * end * depth);
      }
      p.needsUpdate = true;
      if (this.bands.some(Boolean)) geo.computeVertexNormals();
      else {
        geo.attributes.normal.array.set(normal.array);
        geo.attributes.normal.needsUpdate = true;
      }
      geo.computeBoundingSphere();
    }
  }
}
