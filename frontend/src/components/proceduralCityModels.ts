import * as THREE from 'three';

export type LocalFootprintRing = Array<[number, number]>;

const BUILDING_PALETTES: Record<string, { wall: string; roof: string; accent: string }> = {
  residential: { wall: '#d9c6a5', roof: '#704d3b', accent: '#a96f4a' },
  commercial: { wall: '#b9c9d6', roof: '#384958', accent: '#2f7790' },
  industrial: { wall: '#b6a78e', roof: '#50504a', accent: '#b87835' },
  public: { wall: '#ddd6bc', roof: '#546a62', accent: '#39826f' },
  mixed: { wall: '#d5b9a2', roof: '#584a53', accent: '#a65368' },
};

function box(
  group: THREE.Group,
  position: [number, number, number],
  size: [number, number, number],
  color: string,
  rotationY = 0
) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(...size),
    new THREE.MeshStandardMaterial({ color, roughness: 0.72 })
  );
  mesh.position.set(...position);
  mesh.rotation.y = rotationY;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function cylinder(
  group: THREE.Group,
  position: [number, number, number],
  radiusTop: number,
  radiusBottom: number,
  height: number,
  color: string,
  radialSegments = 12
) {
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radiusTop, radiusBottom, height, radialSegments),
    new THREE.MeshStandardMaterial({ color, roughness: 0.7 })
  );
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function makeFootprintShape(rings: LocalFootprintRing[]) {
  const outer = rings[0];
  if (!outer?.length) return null;
  const shape = new THREE.Shape();
  outer.forEach(([x, y], index) => {
    if (index === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  });
  for (const ring of rings.slice(1)) {
    const hole = new THREE.Path();
    ring.forEach(([x, y], index) => {
      if (index === 0) hole.moveTo(x, y);
      else hole.lineTo(x, y);
    });
    shape.holes.push(hole);
  }
  return shape;
}

function facadeMatrices(rings: LocalFootprintRing[], height: number, seed: number) {
  const matrices: THREE.Matrix4[] = [];
  let longestEdge: { x: number; y: number; dx: number; dy: number; length: number } | null = null;
  const floors = Math.min(60, Math.max(1, Math.floor(height / 3.2)));

  for (const ring of rings.slice(0, 1)) {
    for (let index = 1; index < ring.length; index += 1) {
      const [x1, y1] = ring[index - 1];
      const [x2, y2] = ring[index];
      const dx = x2 - x1;
      const dy = y2 - y1;
      const length = Math.hypot(dx, dy);
      if (length > (longestEdge?.length || 0)) longestEdge = { x: x1, y: y1, dx, dy, length };
      const columns = Math.min(40, Math.floor(length / 3.4));
      if (columns < 1) continue;
      const tangent = new THREE.Vector3(dx / length, dy / length, 0);
      const normal = new THREE.Vector3(tangent.y, -tangent.x, 0);
      const basis = new THREE.Matrix4().makeBasis(tangent, new THREE.Vector3(0, 0, 1), normal);
      for (let floor = 0; floor < floors; floor += 1) {
        const z = Math.min(height - 1.1, 1.8 + floor * 3.1);
        for (let column = 0; column < columns; column += 1) {
          if (matrices.length >= 320) break;
          if ((seed + floor + column) % 17 === 0) continue;
          const t = (column + 0.5) / columns;
          const matrix = basis.clone();
          matrix.setPosition(x1 + dx * t, y1 + dy * t, z);
          matrices.push(matrix);
        }
        if (matrices.length >= 320) break;
      }
    }
    if (matrices.length >= 320) break;
  }

  let doorMatrix: THREE.Matrix4 | null = null;
  if (longestEdge && longestEdge.length > 3) {
    const { x, y, dx, dy, length } = longestEdge;
    const tangent = new THREE.Vector3(dx / length, dy / length, 0);
    const normal = new THREE.Vector3(tangent.y, -tangent.x, 0);
    doorMatrix = new THREE.Matrix4()
      .makeBasis(tangent, new THREE.Vector3(0, 0, 1), normal)
      .setPosition(x + dx * 0.55, y + dy * 0.55, 1.05);
  }
  return { matrices, doorMatrix };
}

function instances(
  group: THREE.Group,
  matrices: THREE.Matrix4[],
  size: [number, number, number],
  color: string,
  rotationX = -Math.PI / 2
) {
  if (matrices.length === 0) return;
  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(...size),
    new THREE.MeshStandardMaterial({ color, roughness: 0.38, metalness: 0.12 }),
    matrices.length
  );
  matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.rotation.x = rotationX;
  mesh.castShadow = false;
  group.add(mesh);
}

export function createBuildingModel(
  geometries: THREE.ExtrudeGeometry[],
  footprintRings: LocalFootprintRing[][],
  height: number,
  category: string,
  seed: number
) {
  const group = new THREE.Group();
  const palette = BUILDING_PALETTES[category] || BUILDING_PALETTES.residential;
  const tint = seed % 9;
  const wallColor = new THREE.Color(palette.wall).offsetHSL(0, 0, tint * 0.006).getStyle();
  const walls = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.78 });
  for (let index = 0; index < geometries.length; index += 1) {
    const mesh = new THREE.Mesh(geometries[index], walls);
    mesh.rotation.x = -Math.PI / 2;
    mesh.castShadow = height > 20;
    mesh.receiveShadow = true;
    group.add(mesh);
    const outline = new THREE.LineSegments(
      new THREE.EdgesGeometry(geometries[index]),
      new THREE.LineBasicMaterial({ color: '#facc15', transparent: true, opacity: 0.95 })
    );
    outline.rotation.x = -Math.PI / 2;
    outline.visible = false;
    outline.userData.selectionOutline = true;
    group.add(outline);

    const rings = footprintRings[index] || [];
    const shape = makeFootprintShape(rings);
    if (shape) {
      const roof = new THREE.Mesh(
        new THREE.ShapeGeometry(shape),
        new THREE.MeshStandardMaterial({ color: palette.roof, roughness: 0.82 })
      );
      roof.position.z = height + 0.04;
      roof.rotation.x = -Math.PI / 2;
      roof.receiveShadow = true;
      group.add(roof);
    }

    const details = facadeMatrices(rings, height, seed + index);
    instances(group, details.matrices, [1.35, 1.45, 0.12], '#93c5d5');
    if (details.doorMatrix) {
      instances(group, [details.doorMatrix], [1.35, 2.1, 0.18], palette.accent);
    }
    if (category === 'industrial') {
      const bounds = rings[0]?.reduce(
        (result, [x, y]) => ({
          minX: Math.min(result.minX, x), maxX: Math.max(result.maxX, x),
          minY: Math.min(result.minY, y), maxY: Math.max(result.maxY, y),
        }),
        { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity }
      );
      if (bounds && Number.isFinite(bounds.minX)) {
        box(group, [(bounds.minX + bounds.maxX) / 2, height + 1, -(bounds.minY + bounds.maxY) / 2], [2, 1.2, 1.8], '#6b6253');
      }
    } else if (category === 'commercial' && height > 25) {
      const roofBounds = rings[0]?.reduce(
        (result, [x, y]) => ({
          minX: Math.min(result.minX, x), maxX: Math.max(result.maxX, x),
          minY: Math.min(result.minY, y), maxY: Math.max(result.maxY, y),
        }),
        { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity }
      );
      if (roofBounds && Number.isFinite(roofBounds.minX)) {
        box(group, [(roofBounds.minX + roofBounds.maxX) / 2, height + 1.2, -(roofBounds.minY + roofBounds.maxY) / 2], [3, 1.5, 2.4], palette.accent);
      }
    }
    if (category === 'residential' && height > 14) {
      instances(group, details.matrices.filter((_matrix, matrixIndex) => matrixIndex % 6 === 0), [1.8, 0.18, 0.65], '#8f765d');
    }
    if (category === 'residential' && height <= 18) {
      const bounds = rings[0]?.reduce(
        (result, [x, y]) => ({
          minX: Math.min(result.minX, x), maxX: Math.max(result.maxX, x),
          minY: Math.min(result.minY, y), maxY: Math.max(result.maxY, y),
        }),
        { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity }
      );
      if (bounds && Number.isFinite(bounds.minX)) {
        const roofHeight = Math.min(3.2, Math.max(1.4, height * 0.18));
        const radius = Math.min(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY) * 0.47;
        const roof = new THREE.Mesh(
          new THREE.ConeGeometry(radius, roofHeight, 4),
          new THREE.MeshStandardMaterial({ color: palette.roof, roughness: 0.9 })
        );
        roof.position.set((bounds.minX + bounds.maxX) / 2, height + roofHeight / 2, -(bounds.minY + bounds.maxY) / 2);
        roof.rotation.y = Math.PI / 4 + (seed % 4) * Math.PI / 8;
        roof.castShadow = true;
        group.add(roof);
      }
    }
  }
  group.userData = { kind: 'building', category, heightMeters: height };
  return group;
}

function tree(group: THREE.Group, x: number, z: number, size = 1) {
  cylinder(group, [x, size * 0.9, z], size * 0.13, size * 0.2, size * 1.8, '#76533a', 7);
  const crown = new THREE.Mesh(
    new THREE.IcosahedronGeometry(size * 0.95, 1),
    new THREE.MeshStandardMaterial({ color: '#3f7b49', roughness: 1 })
  );
  crown.position.set(x, size * 2.15, z);
  crown.castShadow = true;
  group.add(crown);
}

export function createFacilityModel(type: string, selected: boolean) {
  const group = new THREE.Group();
  const white = selected ? '#f8fafc' : '#e5e1d5';
  const dark = selected ? '#cbd5e1' : '#42515d';
  const red = selected ? '#fca5a5' : '#bd3737';
  const blue = selected ? '#bfdbfe' : '#356aa0';

  if (type === 'park') {
    box(group, [0, 0.08, 0], [24, 0.16, 20], selected ? '#dcfce7' : '#6d9c5e');
    box(group, [0, 0.18, 0], [2.4, 0.08, 20], '#cbbd9e');
    box(group, [0, 0.18, 0], [24, 0.08, 2.2], '#cbbd9e');
    [[-8, -6], [-8, 6], [8, -6], [8, 6], [0, 7]].forEach(([x, z], index) => tree(group, x, z, 1.1 + (index % 2) * 0.25));
    for (const x of [-3, 3]) {
      box(group, [x, 0.75, -3], [2.2, 0.16, 0.35], selected ? '#e2e8f0' : '#76533a');
      box(group, [x, 0.5, -3.25], [0.12, 0.8, 0.12], dark);
      box(group, [x, 0.5, -2.75], [0.12, 0.8, 0.12], dark);
    }
  } else if (type === 'hospital') {
    box(group, [0, 3.6, 0], [16, 7.2, 11], white);
    box(group, [-7.3, 2.7, 0], [4.8, 5.4, 15], selected ? '#e2e8f0' : '#d7e0e5');
    box(group, [6.8, 2.7, 1], [4.4, 5.4, 13], selected ? '#e2e8f0' : '#d7e0e5');
    box(group, [0, 1.4, 6], [5.4, 2.8, 1.8], selected ? '#fee2e2' : '#d5dce0');
    box(group, [0, 6.4, 5.65], [2.4, 1.7, 0.25], red);
    box(group, [0, 6.4, 5.48], [0.65, 1.25, 0.08], '#ffffff');
    box(group, [0, 6.4, 5.46], [1.25, 0.65, 0.08], '#ffffff');
    for (const x of [-5, -2.5, 0, 2.5, 5]) {
      box(group, [x, 4.5, 5.58], [1.2, 1.35, 0.12], '#8fc2d4');
      box(group, [x, 2.5, 5.58], [1.2, 1.2, 0.12], '#8fc2d4');
    }
  } else if (type === 'school' || type === 'college') {
    const isCollege = type === 'college';
    const width = isCollege ? 19 : 15;
    box(group, [0, 2.8, -1.5], [width, 5.6, 9], white);
    box(group, [0, 5.85, 3.15], [width + 1.2, 0.45, 9.3], selected ? '#e2e8f0' : '#b8683d');
    box(group, [0, 1.3, 3.25], [3.4, 2.6, 1], selected ? '#dbeafe' : '#b7c8d0');
    for (const x of (isCollege ? [-7, -3.5, 0, 3.5, 7] : [-5, -2, 2, 5])) {
      box(group, [x, 3.5, 3.08], [1.15, 1.35, 0.1], '#8fc2d4');
      box(group, [x, 3.5, -5.95], [1.15, 1.35, 0.1], '#8fc2d4');
    }
    box(group, [0, 0.15, 10], [22, 0.3, 8], selected ? '#bbf7d0' : '#5e9255');
    box(group, [0, 0.34, 10], [10, 0.04, 0.12], '#f4f1d8');
    box(group, [-5, 0.34, 10], [0.12, 0.04, 8], '#f4f1d8');
    box(group, [5, 0.34, 10], [0.12, 0.04, 8], '#f4f1d8');
  } else if (type === 'fire_station') {
    box(group, [0, 2.6, 0], [13, 5.2, 9], white);
    box(group, [0, 5.35, 0], [13.8, 0.45, 9.8], red);
    for (const x of [-3.6, 0, 3.6]) {
      box(group, [x, 1.8, 4.58], [3, 3.3, 0.18], selected ? '#fee2e2' : '#a9bdc6');
      box(group, [x, 1.75, 4.7], [0.12, 3.4, 0.12], dark);
      box(group, [x - 0.7, 1.7, 4.72], [0.08, 3.1, 0.08], dark);
      box(group, [x + 0.7, 1.7, 4.72], [0.08, 3.1, 0.08], dark);
    }
    box(group, [0, 4.7, 4.7], [2.5, 0.5, 0.16], red);
  } else if (type === 'police_station') {
    box(group, [0, 2.7, 0], [12, 5.4, 9], white);
    box(group, [0, 5.5, 0], [12.5, 0.4, 9.5], blue);
    box(group, [0, 1.3, 4.6], [2.2, 2.6, 0.25], selected ? '#dbeafe' : '#8db7ce');
    box(group, [0, 4.8, 4.7], [3.2, 0.45, 0.2], blue);
    cylinder(group, [0, 4, 4.9], 0.6, 0.6, 0.14, selected ? '#fef3c7' : '#e0b34e', 8);
    for (const x of [-4, -2, 2, 4]) box(group, [x, 3.4, 4.58], [1, 1.2, 0.12], '#8fc2d4');
  } else if (type === 'bus_station' || type === 'transit_stop') {
    box(group, [0, 0.18, 0], [16, 0.36, 8], selected ? '#cbd5e1' : '#8999a0');
    box(group, [0, 4.1, 0], [13, 0.5, 6.5], selected ? '#bae6fd' : '#3f8294');
    for (const x of [-5.5, -2, 2, 5.5]) cylinder(group, [x, 2, 0], 0.14, 0.14, 3.7, dark, 8);
    box(group, [0, 1.2, 2.8], [5.4, 1.5, 0.15], selected ? '#e0f2fe' : '#b7c9cf');
  } else if (type === 'parking') {
    box(group, [0, 0.08, 0], [19, 0.16, 14], selected ? '#d1d5db' : '#59636a');
    for (let x = -7; x <= 7; x += 2.8) box(group, [x, 0.18, 0], [0.08, 0.04, 11], '#e8e5d8');
    box(group, [0, 0.2, -6.2], [19, 0.05, 0.12], '#e8e5d8');
  } else if (type === 'water_treatment') {
    box(group, [0, 0.25, 0], [18, 0.5, 14], selected ? '#dbeafe' : '#969b91');
    for (const x of [-5, 0, 5]) {
      cylinder(group, [x, 1.2, 0], 3.1, 3.1, 1.4, selected ? '#bae6fd' : '#397f8a', 20);
      cylinder(group, [x, 1.96, 0], 2.75, 2.75, 0.12, selected ? '#e0f2fe' : '#80bdc0', 20);
    }
    cylinder(group, [0, 2.8, -5], 0.18, 0.18, 2.2, dark, 8);
  } else if (type === 'electricity_substation') {
    box(group, [0, 0.2, 0], [15, 0.4, 11], selected ? '#fef3c7' : '#8f948b');
    for (const x of [-4, 0, 4]) {
      box(group, [x, 1.5, 0], [2.8, 2.6, 2.8], selected ? '#fde68a' : '#c7a64d');
      for (const z of [-1.4, 1.4]) cylinder(group, [x, 3, z], 0.08, 0.08, 1.1, dark, 8);
      cylinder(group, [x, 3.7, 0], 0.09, 0.09, 2, dark, 8);
    }
    for (const z of [-3, 3]) box(group, [0, 4, z], [12, 0.14, 0.14], dark);
  } else if (type === 'power_station') {
    box(group, [0, 3.3, 0], [16, 6.6, 12], selected ? '#e2e8f0' : '#a2a19a');
    box(group, [0, 6.7, 0], [16.5, 0.35, 12.5], selected ? '#cbd5e1' : '#59616a');
    for (const x of [-5, 5]) {
      cylinder(group, [x, 10, -3], 0.9, 1.15, 7, selected ? '#cbd5e1' : '#a95b48', 12);
      cylinder(group, [x, 13.6, -3], 1, 1, 0.16, '#6d5149', 12);
    }
    cylinder(group, [8, 2.2, 5], 2.3, 2.8, 4.4, selected ? '#cbd5e1' : '#829295', 16);
  } else if (type === 'water_reservoir') {
    cylinder(group, [0, 2.7, 0], 4.4, 4.4, 5.4, selected ? '#bae6fd' : '#7b9ba0', 20);
    cylinder(group, [0, 5.45, 0], 4.6, 4.6, 0.25, selected ? '#e0f2fe' : '#596d75', 20);
  } else if (type === 'solar_plant') {
    box(group, [0, 0.08, 0], [19, 0.16, 13], selected ? '#dcfce7' : '#6b8c5a');
    for (const x of [-6, 0, 6]) {
      const panel = box(group, [x, 1.2, 0], [4.6, 0.12, 3.2], selected ? '#bfdbfe' : '#244d70');
      panel.rotation.x = -0.32;
    }
  } else {
    box(group, [0, 1.8, 0], [8, 3.6, 7], white);
    box(group, [0, 3.7, 0], [8.4, 0.3, 7.4], dark);
    for (const x of [-2, 2]) cylinder(group, [x, 1.7, 3.6], 0.18, 0.18, 1.2, selected ? '#bae6fd' : '#3786a0', 8);
  }
  group.userData = { kind: 'facility', facilityType: type };
  return group;
}

export function disposeProceduralModel(group: THREE.Group) {
  group.traverse((object) => {
    if (object instanceof THREE.Mesh || object instanceof THREE.Line) object.geometry.dispose();
    else return;
    if (!(object instanceof THREE.Mesh)) {
      object.material.dispose();
      return;
    }
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    materials.forEach((material) => material.dispose());
  });
}
