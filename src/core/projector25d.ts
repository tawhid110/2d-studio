/**
 * Pure software 2.5D projection engine.
 * Strictly scoped to:
 *  1) Tilted perspective planes (cards, diagrams, grids)
 *  2) Isolated convex polyhedra ONLY (box, prism, octahedron, frustum)
 * Uses analytic backface culling + exact Painter's face sorting + Lambert shading.
 * Zero WebGL, zero 3D libraries, zero DOM dependencies.
 */

import { clamp } from './math';
import type { ConvexSolidKind } from './schema';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface ProjectedPoint {
  x: number;
  y: number;
  z: number;
  scale: number;
}

export interface ProjectedPlane25D {
  corners: [ProjectedPoint, ProjectedPoint, ProjectedPoint, ProjectedPoint];
  center: ProjectedPoint;
  frontFacing: boolean;
  shade: number;
  gridLines: Array<[ProjectedPoint, ProjectedPoint]>;
  projectLocal: (u: number, v: number) => ProjectedPoint;
}

export interface ProjectedFace {
  points: ProjectedPoint[];
  avgZ: number;
  shade: number;
  faceIndex: number;
}

export interface ProjectedSolid25D {
  faces: ProjectedFace[];
  wireEdges: Array<[ProjectedPoint, ProjectedPoint]>;
}

export function rotateEuler(p: Vec3, rx: number, ry: number, rz: number): Vec3 {
  // Rotate around X
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const y1 = p.y * cx - p.z * sx;
  const z1 = p.y * sx + p.z * cx;
  const x1 = p.x;

  // Rotate around Y
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const x2 = x1 * cy + z1 * sy;
  const z2 = -x1 * sy + z1 * cy;
  const y2 = y1;

  // Rotate around Z
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);
  return {
    x: x2 * cz - y2 * sz,
    y: x2 * sz + y2 * cz,
    z: z2,
  };
}

export function projectPoint3D(
  p: Vec3,
  focalLength = 900,
  cameraZ = 900,
): ProjectedPoint {
  const depth = Math.max(80, cameraZ - p.z);
  const scale = focalLength / depth;
  return {
    x: p.x * scale,
    y: p.y * scale,
    z: p.z,
    scale,
  };
}

function normalize3(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len < 1e-8) return { x: 0, y: 0, z: 1 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function dot3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function sub3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

/**
 * Projects a 2.5D tilted perspective plane centered at origin with UV grid helper.
 * u in [-0.5, 0.5], v in [-0.5, 0.5].
 */
export function projectTiltedPlane(params: {
  width: number;
  height: number;
  tiltX: number;
  tiltY: number;
  yawZ?: number;
  focalLength?: number;
  divisions?: number;
}): ProjectedPlane25D {
  const {
    width,
    height,
    tiltX,
    tiltY,
    yawZ = 0,
    focalLength = 960,
    divisions = 6,
  } = params;
  const cameraZ = focalLength;

  const projectLocal = (u: number, v: number): ProjectedPoint => {
    const rotated = rotateEuler({ x: u * width, y: v * height, z: 0 }, tiltX, tiltY, yawZ);
    return projectPoint3D(rotated, focalLength, cameraZ);
  };

  const c0 = projectLocal(-0.5, -0.5);
  const c1 = projectLocal(0.5, -0.5);
  const c2 = projectLocal(0.5, 0.5);
  const c3 = projectLocal(-0.5, 0.5);
  const center = projectLocal(0, 0);

  // Screen-space signed area determines front-facing orientation
  const cross2d = (c1.x - c0.x) * (c2.y - c0.y) - (c1.y - c0.y) * (c2.x - c0.x);
  const frontFacing = cross2d >= 0;

  const normal = normalize3(rotateEuler({ x: 0, y: 0, z: 1 }, tiltX, tiltY, yawZ));
  const light = normalize3({ x: -0.35, y: -0.45, z: 0.82 });
  const shade = clamp(0.45 + 0.55 * Math.abs(dot3(normal, light)), 0.25, 1);

  const gridLines: Array<[ProjectedPoint, ProjectedPoint]> = [];
  const steps = Math.max(2, Math.min(12, Math.round(divisions)));
  for (let i = 1; i < steps; i++) {
    const t = i / steps - 0.5;
    gridLines.push([projectLocal(t, -0.5), projectLocal(t, 0.5)]);
    gridLines.push([projectLocal(-0.5, t), projectLocal(0.5, t)]);
  }

  return {
    corners: [c0, c1, c2, c3],
    center,
    frontFacing,
    shade,
    gridLines,
    projectLocal,
  };
}

interface ConvexMesh {
  vertices: Vec3[];
  /** Face vertex indices wound clockwise in screen space when looking from outside (+Z towards viewer) */
  faces: number[][];
}

function buildConvexMesh(kind: ConvexSolidKind, size: number, heightRatio = 1): ConvexMesh {
  const r = size * 0.5;
  const h = r * heightRatio;

  switch (kind) {
    case 'box': {
      const vertices: Vec3[] = [
        { x: -r, y: -h, z: r },  // 0 front-top-left
        { x: r, y: -h, z: r },   // 1 front-top-right
        { x: r, y: h, z: r },    // 2 front-bottom-right
        { x: -r, y: h, z: r },   // 3 front-bottom-left
        { x: -r, y: -h, z: -r }, // 4 back-top-left
        { x: r, y: -h, z: -r },  // 5 back-top-right
        { x: r, y: h, z: -r },   // 6 back-bottom-right
        { x: -r, y: h, z: -r },  // 7 back-bottom-left
      ];
      const faces = [
        [0, 1, 2, 3], // front (+z)
        [5, 4, 7, 6], // back (-z)
        [1, 5, 6, 2], // right (+x)
        [4, 0, 3, 7], // left (-x)
        [4, 5, 1, 0], // top (-y)
        [3, 2, 6, 7], // bottom (+y)
      ];
      return { vertices, faces };
    }
    case 'octahedron': {
      const vertices: Vec3[] = [
        { x: 0, y: -h * 1.25, z: 0 }, // 0 top
        { x: r, y: 0, z: 0 },         // 1 right
        { x: 0, y: 0, z: r },         // 2 front
        { x: -r, y: 0, z: 0 },        // 3 left
        { x: 0, y: 0, z: -r },        // 4 back
        { x: 0, y: h * 1.25, z: 0 },  // 5 bottom
      ];
      const faces = [
        [0, 1, 2],
        [0, 2, 3],
        [0, 3, 4],
        [0, 4, 1],
        [5, 2, 1],
        [5, 3, 2],
        [5, 4, 3],
        [5, 1, 4],
      ];
      return { vertices, faces };
    }
    case 'prism': {
      // Hexagonal convex prism
      const sides = 6;
      const vertices: Vec3[] = [];
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        vertices.push({ x: Math.cos(a) * r, y: -h, z: Math.sin(a) * r });
      }
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        vertices.push({ x: Math.cos(a) * r, y: h, z: Math.sin(a) * r });
      }
      const faces: number[][] = [];
      // Top cap (-y normal)
      faces.push([0, 1, 2, 3, 4, 5]);
      // Bottom cap (+y normal)
      faces.push([11, 10, 9, 8, 7, 6]);
      // Side quads
      for (let i = 0; i < sides; i++) {
        const next = (i + 1) % sides;
        faces.push([next, i, i + sides, next + sides]);
      }
      return { vertices, faces };
    }
    case 'frustum': {
      const topR = r * 0.55;
      const botR = r * 1.05;
      const vertices: Vec3[] = [
        { x: -topR, y: -h, z: topR },
        { x: topR, y: -h, z: topR },
        { x: topR, y: -h, z: -topR },
        { x: -topR, y: -h, z: -topR },
        { x: -botR, y: h, z: botR },
        { x: botR, y: h, z: botR },
        { x: botR, y: h, z: -botR },
        { x: -botR, y: h, z: -botR },
      ];
      const faces = [
        [3, 2, 1, 0], // top
        [4, 5, 6, 7], // bottom
        [0, 1, 5, 4], // front
        [1, 2, 6, 5], // right
        [2, 3, 7, 6], // back
        [3, 0, 4, 7], // left
      ];
      return { vertices, faces };
    }
  }
}

/**
 * Projects a single isolated convex solid using exact outward normal backface culling
 * and Painter's face depth sorting.
 */
export function projectConvexSolid(params: {
  solid: ConvexSolidKind;
  size: number;
  heightRatio?: number;
  rotX: number;
  rotY: number;
  rotZ?: number;
  focalLength?: number;
  lightDir?: [number, number, number];
}): ProjectedSolid25D {
  const {
    solid,
    size,
    heightRatio = 1,
    rotX,
    rotY,
    rotZ = 0,
    focalLength = 900,
    lightDir = [-0.4, -0.55, 0.73],
  } = params;
  const cameraZ = focalLength;
  const light = normalize3({ x: lightDir[0], y: lightDir[1], z: lightDir[2] });
  const mesh = buildConvexMesh(solid, size, heightRatio);

  const rotated = mesh.vertices.map((v) => rotateEuler(v, rotX, rotY, rotZ));
  const projected = rotated.map((v) => projectPoint3D(v, focalLength, cameraZ));

  const visibleFaces: ProjectedFace[] = [];
  const wireEdges: Array<[ProjectedPoint, ProjectedPoint]> = [];

  for (let fi = 0; fi < mesh.faces.length; fi++) {
    const indices = mesh.faces[fi];
    const v0 = rotated[indices[0]];
    const v1 = rotated[indices[1]];
    const v2 = rotated[indices[2]];

    // Compute face centroid to orient normal strictly outward from solid center (0,0,0)
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (const idx of indices) {
      cx += rotated[idx].x;
      cy += rotated[idx].y;
      cz += rotated[idx].z;
    }
    cx /= indices.length;
    cy /= indices.length;
    cz /= indices.length;

    let normal = normalize3(cross3(sub3(v1, v0), sub3(v2, v0)));
    if (dot3(normal, { x: cx, y: cy, z: cz }) < 0) {
      normal = { x: -normal.x, y: -normal.y, z: -normal.z };
    }

    // View vector from face centroid to camera (0, 0, cameraZ)
    const toCamera = normalize3({ x: -cx, y: -cy, z: cameraZ - cz });
    if (dot3(normal, toCamera) <= 0.01) {
      continue; // Backface culled
    }

    const lambert = clamp(dot3(normal, light), 0, 1);
    const shade = clamp(0.28 + 0.72 * lambert, 0.25, 1.0);

    const pts = indices.map((idx) => projected[idx]);
    visibleFaces.push({
      points: pts,
      avgZ: cz,
      shade,
      faceIndex: fi,
    });

    for (let k = 0; k < pts.length; k++) {
      wireEdges.push([pts[k], pts[(k + 1) % pts.length]]);
    }
  }

  // Sort back-to-front (smaller z is farther from camera at +cameraZ)
  visibleFaces.sort((a, b) => a.avgZ - b.avgZ);

  return { faces: visibleFaces, wireEdges };
}

/**
 * Scales a #RRGGBB hex color by a scalar shade multiplier (0..1.4).
 */
export function shadeHexColor(hex: string, factor: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = clamp(Math.round(parseInt(clean.slice(0, 2), 16) * factor), 0, 255);
  const g = clamp(Math.round(parseInt(clean.slice(2, 4), 16) * factor), 0, 255);
  const b = clamp(Math.round(parseInt(clean.slice(4, 6), 16) * factor), 0, 255);
  return `rgb(${r}, ${g}, ${b})`;
}
