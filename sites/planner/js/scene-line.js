// The road and the railway of the 3D picture as measured lines. Used only by js/scene.js.
import { Vector3 } from "../assets/vendor/three/three.module.js";

/** A line of the model, measured, so that a share of it gives a place and a direction. */
export class Line {
  constructor(flat) {
    this.points = Array.from({ length: flat.length / 3 }, (_, i) => new Vector3().fromArray(flat, i * 3));
    this.far = this.points.reduce((far, point, i) => [...far, i ? far[i - 1] + point.distanceTo(this.points[i - 1]) : 0], []);
  }

  get length() { return this.far.at(-1); }

  at(share) {
    const way = Math.min(Math.max(share, 0), 1) * this.length;
    const i = Math.max(1, this.far.findIndex((far) => far >= way));
    const [a, b] = [this.points[i - 1], this.points[i]];
    return { point: a.clone().lerp(b, (way - this.far[i - 1]) / (this.far[i] - this.far[i - 1])), ahead: b.clone().sub(a).normalize() };
  }

  nearest({ x, z }) {
    const gap = (point) => (point.x - x) ** 2 + (point.z - z) ** 2;
    const best = this.points.reduce((found, point, i) => (gap(point) < gap(this.points[found]) ? i : found), 0);
    return this.far[best] / this.length;
  }

  /** Corners of flat triangles along the line, a little above it: one band, or pieces with spaces. */
  band(from, to, { width, piece = 0, space = 0 }) {
    const corners = [], step = piece ? piece / 4 : 0.12;
    const total = (to - from) * this.length;
    for (let way = 0; way < total; way += step) {
      if (piece && way % (piece + space) > piece) continue;
      const [[a, b], [c, d]] = [way, Math.min(way + step, total)].map((far) => {
        const { point, ahead } = this.at(from + far / this.length);
        const side = new Vector3(-ahead.z, 0, ahead.x).multiplyScalar(width / 2);
        return [point.clone().sub(side), point.clone().add(side)];
      });
      for (const { x, y, z } of [a, b, c, c, b, d]) corners.push(x, y + 0.035, z);
    }
    return corners;
  }
}

/** Only the parts of a route that the caravan can walk: neighbours on the one road. */
export function walk(route) {
  const order = ["Tashkent", "Samarkand", "Bukhara"];
  return route.filter((city, i) => i === 0 || Math.abs(order.indexOf(city) - order.indexOf(route[i - 1])) === 1);
}
