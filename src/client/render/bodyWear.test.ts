import { expect, it } from 'vitest';
import * as THREE from 'three';
import { Ev, makeEventBuffer, pushEvent } from '../../shared/sim/events.ts';
import { BodyWear } from './bodyWear.ts';

it('folds the same local corner for both world headings and restores it on repair', () => {
  for (const heading of [0, Math.PI / 2]) {
    const body = new THREE.Group();
    const g = new THREE.BoxGeometry(2, 0.6, 4.6);
    const mesh = new THREE.Mesh(g, new THREE.MeshPhongMaterial());
    body.add(mesh);
    const positions = g.attributes.position.clone();
    const normals = g.attributes.normal.array.slice();
    const wear = new BodyWear();
    const car = { id: 1, x: 8, z: 3, heading, damage: 0.6 };
    const events = makeEventBuffer();
    const hit = new THREE.Vector3(1, 0, -2).applyAxisAngle(new THREE.Vector3(0, 1, 0), -heading);
    pushEvent(events, Ev.CarHit, 0, 1, 25, car.x + hit.x, car.z + hit.z);
    wear.step(body, car, events);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      if (positions.getZ(i) < 0 && positions.getX(i) > 0) {
        expect(p.getZ(i)).toBeGreaterThan(positions.getZ(i));
        expect(p.getX(i)).toBeLessThan(positions.getX(i));
      } else expect(p.getZ(i)).toBe(positions.getZ(i));
    }
    const version = p.version;
    wear.step(body, car, events);
    expect(p.version).toBe(version);
    car.damage = 0;
    wear.step(body, car, events);
    expect(p.array).toEqual(positions.array);
    expect(g.attributes.normal.array).toEqual(normals);
  }
});
