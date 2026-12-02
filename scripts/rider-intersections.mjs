import { Ray, Vector3 } from 'three';

// Work on skinned triangles. UV splits on the same rest-space vertex are adjacent.
export function riderIntersections(mesh) {
  mesh.updateWorldMatrix(true, false);
  const { position, skinWeight, skinIndex } = mesh.geometry.attributes;
  const points = [], weld = [], owners = [];
  for (let i = 0; i < position.count; i++) {
    points.push(mesh.getVertexPosition(i, new Vector3()));
    weld.push([position.getX(i), position.getY(i), position.getZ(i)].map(n => Math.round(n * 1e6)).join(','));
    let slot = 0;
    for (let j = 1; j < 4; j++) {
      if (skinWeight.getComponent(i, j) > skinWeight.getComponent(i, slot)) slot = j;
    }
    owners.push(mesh.skeleton.bones[skinIndex.getComponent(i, slot)].name);
  }
  const indices = mesh.geometry.index.array;
  const triangles = [];
  for (let i = 0; i < indices.length; i += 3) {
    const ids = [indices[i], indices[i + 1], indices[i + 2]];
    const [a, b, c] = ids.map(k => points[k]);
    triangles.push({
      ids, points: [a,b,c], weld: ids.map(k => weld[k]),
      x0: Math.min(a.x,b.x,c.x), x1: Math.max(a.x,b.x,c.x),
      y0: Math.min(a.y,b.y,c.y), y1: Math.max(a.y,b.y,c.y),
      z0: Math.min(a.z,b.z,c.z), z1: Math.max(a.z,b.z,c.z),
    });
  }
  const ray = new Ray(), hit = new Vector3();
  function crosses(source, target) {
    const [a,b,c] = target.points;
    for (let i = 0; i < 3; i++) {
      ray.origin.copy(source.points[i]);
      ray.direction.subVectors(source.points[(i + 1) % 3], ray.origin);
      const length = ray.direction.length();
      if (length === 0) continue;
      ray.direction.divideScalar(length);
      if (ray.intersectTriangle(a,b,c,false,hit) && ray.origin.distanceTo(hit) < length) return true;
    }
    return false;
  }
  triangles.sort((a,b) => a.x0 - b.x0);
  const pairs = new Map();
  for (let i = 0; i < triangles.length; i++) {
    const a = triangles[i];
    for (let j = i + 1; j < triangles.length && triangles[j].x0 <= a.x1; j++) {
      const b = triangles[j];
      if (a.y1 < b.y0 || b.y1 < a.y0 || a.z1 < b.z0 || b.z1 < a.z0) continue;
      if (a.weld.some(id => b.weld.includes(id))) continue;
      if (crosses(a,b) || crosses(b,a)) {
        const key = [owners[a.ids[0]], owners[b.ids[0]]].sort().join('/');
        pairs.set(key, (pairs.get(key) ?? 0) + 1);
      }
    }
  }
  return pairs;
}
