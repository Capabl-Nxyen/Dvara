"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

export interface BookableBlockPin {
  slug: string;
  label: string;
  status: "free" | "held" | "inuse";
  pos: [number, number, number];
}

export const BOOKABLE_BLOCKS: BookableBlockPin[] = [
  { slug: "convention-centre-cce", label: "CCE", status: "free", pos: [-12, 3.6, 16] },
  { slug: "lecture-hall-complex-lhc", label: "LHC", status: "free", pos: [0.5, 4.0, 4.2] },
  { slug: "academic-blocks", label: "Academic Blocks", status: "free", pos: [-1, 5.2, -10.5] },
  { slug: "library-knowledge-resource-center", label: "Library KRC", status: "held", pos: [11.5, 5.2, 4] },
  { slug: "oat-open-air-theatre", label: "OAT", status: "held", pos: [16, 3.2, -58] },
  { slug: "sports-complex", label: "Sports Complex", status: "free", pos: [4, 4.2, -63] },
];

export function PortalMiniMap3D({
  focusBuildingSlug,
  onSelectBuilding,
  heightClass = "h-[320px]",
}: {
  focusBuildingSlug?: string | null;
  onSelectBuilding?: (slug: string) => void;
  heightClass?: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const labelsRef = useRef<HTMLDivElement | null>(null);
  const focusFnRef = useRef<((slug: string) => void) | null>(null);
  const onSelectRef = useRef(onSelectBuilding);

  useEffect(() => {
    onSelectRef.current = onSelectBuilding;
  }, [onSelectBuilding]);

  useEffect(() => {
    if (focusBuildingSlug && focusFnRef.current) {
      focusFnRef.current(focusBuildingSlug);
    }
  }, [focusBuildingSlug]);

  useEffect(() => {
    const container = containerRef.current;
    const labelsLayer = labelsRef.current;
    if (!container || !labelsLayer) return;

    container.innerHTML = "";
    labelsLayer.innerHTML = "";

    const scene = new THREE.Scene();
    scene.background = null;

    const camera = new THREE.PerspectiveCamera(
      34,
      container.clientWidth / Math.max(container.clientHeight, 1),
      0.5,
      900
    );
    camera.position.set(-36, 56, 62);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    renderer.setClearColor(0x000000, 0);
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.minDistance = 14;
    controls.maxDistance = 260;
    controls.target.set(4, 0, -10);
    controls.update();

    // Lighting
    const hemi = new THREE.HemisphereLight(0xffffff, 0xc8bfa8, 0.85);
    hemi.position.set(0, 120, 0);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfffdf6, 1.05);
    sun.position.set(65, 115, 78);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 1024;
    sun.shadow.mapSize.height = 1024;
    sun.shadow.camera.near = 15;
    sun.shadow.camera.far = 320;
    const sb = 110;
    sun.shadow.camera.left = -sb;
    sun.shadow.camera.right = sb;
    sun.shadow.camera.top = sb;
    sun.shadow.camera.bottom = -sb;
    sun.shadow.bias = -0.0004;
    scene.add(sun);

    const fill = new THREE.DirectionalLight(0xdce8f8, 0.35);
    fill.position.set(-70, 50, -60);
    scene.add(fill);

    // Materials
    const matGrass = new THREE.MeshLambertMaterial({ color: 0x95bc72 });
    const matLawn = new THREE.MeshLambertMaterial({ color: 0x7eaa58 });
    const matPark = new THREE.MeshLambertMaterial({ color: 0x679444 });
    const matEarth = new THREE.MeshLambertMaterial({ color: 0x8a5b30 });
    const matEarthDark = new THREE.MeshLambertMaterial({ color: 0x5c3a1a });
    const matRoad = new THREE.MeshLambertMaterial({ color: 0x3f4345 });
    const matHighway = new THREE.MeshLambertMaterial({ color: 0x2c2f31 });
    const matPlaza = new THREE.MeshLambertMaterial({ color: 0xe6e0d6 });

    const matWall = new THREE.MeshLambertMaterial({ color: 0xf7f5f0 });
    const matWallWarm = new THREE.MeshLambertMaterial({ color: 0xede8dc });
    const matRoof = new THREE.MeshLambertMaterial({ color: 0xfcfbf8 });
    const matRoofGrey = new THREE.MeshLambertMaterial({ color: 0xd8d6cf });
    const matRoofAccent = new THREE.MeshLambertMaterial({ color: 0xc2593a });
    const matSolar = new THREE.MeshPhongMaterial({ color: 0x2c3e50, shininess: 65, specular: 0x6b8fb8 });
    const matSkylight = new THREE.MeshPhongMaterial({ color: 0x9bc7e4, shininess: 80, transparent: true, opacity: 0.85 });
    const matHVAC = new THREE.MeshLambertMaterial({ color: 0x9ea3a8 });
    const matWater = new THREE.MeshPhongMaterial({ color: 0x4ca3d9, shininess: 90, specular: 0xd8f1ff, transparent: true, opacity: 0.88 });
    const matTrack = new THREE.MeshLambertMaterial({ color: 0xc2593a });
    const matCourtBlue = new THREE.MeshLambertMaterial({ color: 0x3b4d61 });
    const matCourtGreen = new THREE.MeshLambertMaterial({ color: 0x1f6e4e });
    const matRedCross = new THREE.MeshLambertMaterial({ color: 0xc2593a });

    const matTree1 = new THREE.MeshLambertMaterial({ color: 0x3a6b35 });
    const matTree2 = new THREE.MeshLambertMaterial({ color: 0x4e8542 });
    const matTree3 = new THREE.MeshLambertMaterial({ color: 0x659b52 });
    const matTrunk = new THREE.MeshLambertMaterial({ color: 0x5c432b });

    const edgeMat = new THREE.LineBasicMaterial({ color: 0x1f2421, transparent: true, opacity: 0.45 });
    const edgeMatSlab = new THREE.LineBasicMaterial({ color: 0x3d2410, transparent: true, opacity: 0.72 });

    const campusGroup = new THREE.Group();
    scene.add(campusGroup);

    function addOutline(mesh: THREE.Mesh, material = edgeMat, threshold = 24) {
      mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, threshold), material));
    }

    function makeBox(w: number, h: number, d: number, wallMat = matWall, roofMat = matRoof) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        [wallMat, wallMat, roofMat, wallMat, wallMat, wallMat]
      );
      m.castShadow = true;
      m.receiveShadow = true;
      addOutline(m, edgeMat, 22);
      return m;
    }

    function addLawnPad(x: number, z: number, w: number, d: number, mat = matLawn, y = 0.04) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), mat);
      p.position.set(x, y, z);
      p.receiveShadow = true;
      campusGroup.add(p);
    }

    function addWaterBody(pts: Array<[number, number]>, y = 0.08) {
      const s = new THREE.Shape();
      s.moveTo(pts[0][0], -pts[0][1]);
      for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], -pts[i][1]);
      s.closePath();
      const geo = new THREE.ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, matWater);
      mesh.position.y = y - 0.1;
      mesh.receiveShadow = true;
      addOutline(mesh, new THREE.LineBasicMaterial({ color: 0x26658c, transparent: true, opacity: 0.5 }), 30);
      campusGroup.add(mesh);
    }

    const treeGeo1 = new THREE.IcosahedronGeometry(0.95, 1);
    const treeGeo2 = new THREE.DodecahedronGeometry(0.85, 0);
    const trunkGeo = new THREE.CylinderGeometry(0.11, 0.16, 0.9, 5);
    const treeMats = [matTree1, matTree2, matTree3];

    function addTree(x: number, z: number, scale = 1.0, idx = 0) {
      const g = new THREE.Group();
      g.position.set(x, 0.05, z);
      const t = new THREE.Mesh(trunkGeo, matTrunk);
      t.position.y = 0.42 * scale;
      t.scale.setScalar(scale);
      const c = new THREE.Mesh(idx % 2 === 0 ? treeGeo1 : treeGeo2, treeMats[idx % 3]);
      c.position.y = 1.15 * scale;
      c.scale.set(scale, scale * (0.85 + (idx % 3) * 0.12), scale);
      c.castShadow = true;
      g.add(t, c);
      campusGroup.add(g);
    }

    function addTreeCluster(cx: number, cz: number, radius: number, count: number, minScale = 0.75, maxScale = 1.25) {
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + (i % 3) * 0.7;
        const r = Math.sqrt((i * 0.618033) % 1) * radius;
        const s = minScale + ((i * 0.37) % 1) * (maxScale - minScale);
        addTree(cx + Math.cos(ang) * r, cz + Math.sin(ang) * r, s, i);
      }
    }

    // 1. Cutaway Campus Slab
    const boundary: Array<[number, number]> = [
      [-22, 68], [16, 68], [19, 44], [26, 36], [30, 12], [34, -22], [52, -16],
      [68, -22], [72, -38], [52, -40], [32, -38], [28, -56], [24, -72], [4, -78],
      [-14, -74], [-18, -54], [-24, -36], [-38, -36], [-48, -22], [-44, -6], [-32, -2], [-30, 26], [-27, 50],
    ];
    const slabShape = new THREE.Shape();
    slabShape.moveTo(boundary[0][0], -boundary[0][1]);
    for (let i = 1; i < boundary.length; i++) slabShape.lineTo(boundary[i][0], -boundary[i][1]);
    slabShape.closePath();

    const slabDepth = 6.2;
    const slabGeo = new THREE.ExtrudeGeometry(slabShape, { depth: slabDepth, bevelEnabled: false });
    slabGeo.rotateX(-Math.PI / 2);
    slabGeo.translate(0, -slabDepth, 0);
    const slabMesh = new THREE.Mesh(slabGeo, [matGrass, matEarth]);
    slabMesh.receiveShadow = true;
    slabMesh.castShadow = true;
    addOutline(slabMesh, edgeMatSlab, 35);
    campusGroup.add(slabMesh);

    const lipGeo = new THREE.ExtrudeGeometry(slabShape, { depth: 0.45, bevelEnabled: false });
    lipGeo.rotateX(-Math.PI / 2);
    lipGeo.translate(0, -slabDepth - 0.15, 0);
    campusGroup.add(new THREE.Mesh(lipGeo, matEarthDark));

    addLawnPad(0, -6, 38, 30, matLawn, 0.03);
    addLawnPad(-2, -46, 32, 22, matPark, 0.03);
    addLawnPad(-14, 30, 20, 18, matPark, 0.03);
    addLawnPad(50, -29, 32, 16, matPark, 0.03);

    // 2. Water Bodies
    addWaterBody([[-13, -72], [-3, -75], [-2, -59], [-12, -57], [-15, -65]]);
    addWaterBody([[54, -22], [66, -24], [69, -36], [59, -37], [51, -33], [52, -26]]);
    addWaterBody([[-26, 26], [-15, 25], [-14, 37], [-25, 39], [-28, 32]]);

    // 3. NH-65 Highway & Tree-lined Spine Roads
    const hw = new THREE.Mesh(new THREE.BoxGeometry(118, 0.16, 8.2), matHighway);
    hw.position.set(-2, 0.05, 74.5);
    hw.rotation.y = -0.04;
    hw.receiveShadow = true;
    campusGroup.add(hw);

    const hwMedian = new THREE.Mesh(new THREE.BoxGeometry(116, 0.2, 0.8), matPark);
    hwMedian.position.set(-2, 0.08, 74.5);
    hwMedian.rotation.y = -0.04;
    campusGroup.add(hwMedian);

    function addRoad(pts: Array<[number, number]>, width = 2.0, withTrees = false) {
      for (let i = 0; i < pts.length - 1; i++) {
        const [x1, z1] = pts[i];
        const [x2, z2] = pts[i + 1];
        const dx = x2 - x1;
        const dz = z2 - z1;
        const len = Math.hypot(dx, dz) + width * 0.45;
        const ang = Math.atan2(dx, dz);
        const m = new THREE.Mesh(new THREE.BoxGeometry(width, 0.09, len), matRoad);
        m.position.set((x1 + x2) / 2, 0.08, (z1 + z2) / 2);
        m.rotation.y = ang;
        m.receiveShadow = true;
        campusGroup.add(m);

        if (withTrees) {
          const nx = Math.cos(ang);
          const nz = -Math.sin(ang);
          const steps = Math.max(2, Math.floor(len / 4.2));
          for (let s = 1; s < steps; s++) {
            const t = s / steps;
            const px = x1 + dx * t;
            const pz = z1 + dz * t;
            addTree(px + nx * (width * 0.95), pz + nz * (width * 0.95), 0.92, s);
            addTree(px - nx * (width * 0.95), pz - nz * (width * 0.95), 0.92, s + 1);
          }
        }
      }
    }

    addRoad([[0, 68], [0, 56], [-4, 44], [0, 32], [8, 22], [18, 12], [18, -6], [18, -26], [14, -44], [6, -54], [-6, -54]], 2.3, true);
    addRoad([[-38, -24], [18, -24], [40, -24], [52, -28]], 1.9, true);
    addRoad([[18, 12], [-22, 12], [-26, -6], [-26, -24]], 1.65, false);
    addRoad([[0, 32], [-14, 32]], 1.5, false);
    addRoad([[8, 22], [22, 22], [24, 36]], 1.5, false);
    addRoad([[-22, 12], [-22, 56], [14, 56]], 1.5, false);
    addRoad([[40, -24], [48, -32], [58, -34]], 1.4, false);

    function makeRoundabout(x: number, z: number, outerR = 4.2, innerR = 2.1) {
      const o = new THREE.Mesh(new THREE.CylinderGeometry(outerR, outerR, 0.16, 28), matRoad);
      o.position.set(x, 0.08, z);
      const i = new THREE.Mesh(new THREE.CylinderGeometry(innerR, innerR, 0.26, 24), matPark);
      i.position.set(x, 0.14, z);
      campusGroup.add(o, i);
      addTree(x, z, 1.05, 1);
    }
    makeRoundabout(0, 32, 4.4, 2.2);
    makeRoundabout(18, -24, 3.8, 1.85);

    // 4. All Architectural Buildings
    // Main Gate & Parking
    const pad = makeBox(11, 0.2, 4.2, matPlaza, matPlaza);
    pad.position.set(0, 0.1, 66.2);
    const canopy = makeBox(11.4, 0.65, 2.6, matWall, matRoof);
    canopy.position.set(0, 3.9, 66.2);
    campusGroup.add(pad, canopy);

    // Hospital
    const hosp = makeBox(8.2, 2.8, 5.4, matWall, matRoof);
    hosp.position.set(16, 1.4, 26);
    const ch = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.18, 0.7), matRedCross);
    ch.position.set(16, 2.9, 26);
    const cv = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.18, 2.6), matRedCross);
    cv.position.set(16, 2.9, 26);
    campusGroup.add(hosp, ch, cv);

    // Convention Centre (CCE - Bookable)
    const cce = makeBox(8.2, 2.6, 6.2, matWallWarm, matRoof);
    cce.position.set(-12, 1.3, 16);
    const cceSky = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.2, 2.2), matSkylight);
    cceSky.position.set(-12, 2.65, 16);
    campusGroup.add(cce, cceSky);

    // Library KRC (Bookable)
    const krcBase = new THREE.Mesh(new THREE.CylinderGeometry(4.0, 4.3, 2.4, 8), matWallWarm);
    krcBase.position.set(11.5, 1.2, 4);
    addOutline(krcBase);
    const krcTop = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.3, 2.8, 6), matWall);
    krcTop.position.set(11.5, 2.6, 4);
    addOutline(krcTop);
    const krcSky = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 0.25, 12), matSkylight);
    krcSky.position.set(11.5, 4.05, 4);
    campusGroup.add(krcBase, krcTop, krcSky);

    // LHC Waves (Bookable)
    [[-4.5, 4.5, 2.8, 0.2], [0.5, 4.2, 3.1, -0.12], [5.2, 3.6, 2.7, 0.28]].forEach(([x, z, r, rot]) => {
      const aud = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.92, r * 1.15, 2.6, 16), matWall);
      aud.position.set(x, 1.3, z);
      aud.scale.set(1.25, 1, 0.86);
      aud.rotation.y = rot;
      addOutline(aud, edgeMat, 26);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.65, r * 0.65, 0.35, 12), matSkylight);
      cap.position.set(x, 2.65, z);
      campusGroup.add(aud, cap);
    });

    // Academic Blocks (Bookable)
    [
      [-9.5, -15, 6.2, 4.6, 3.4], [-1.0, -15, 6.2, 4.6, 3.8], [7.5, -15, 5.8, 4.6, 3.2],
      [-9.5, -6.5, 6.2, 4.8, 3.6], [-1.0, -6.5, 6.2, 4.8, 4.0], [7.5, -6.5, 5.8, 4.8, 3.5],
    ].forEach(([x, z, w, d, h], i) => {
      const b = makeBox(w, h, d, matWall, matRoof);
      b.position.set(x, h / 2, z);
      const sol = new THREE.Mesh(new THREE.BoxGeometry(w * 0.38, 0.1, d * 0.2), matSolar);
      sol.position.set(x - w * 0.22, h + 0.1, z - d * 0.28);
      const hvac = makeBox(0.85, 0.45, 0.7, matHVAC, matHVAC);
      hvac.position.set(x + w * 0.28, h + 0.22, z + d * 0.28);
      campusGroup.add(b, sol, hvac);
      if (i % 3 < 2) {
        const br = makeBox(2.4, 0.55, 1.0, matWallWarm, matRoof);
        br.position.set(x + w / 2 + 1.15, 2.2, z);
        campusGroup.add(br);
      }
    });

    // Mess & Hostels
    const newMess = makeBox(9.2, 2.5, 5.2, matWall, matRoof);
    newMess.position.set(2, 1.25, -31);
    const oldMess = makeBox(8.4, 2.4, 4.8, matWallWarm, matRoof);
    oldMess.position.set(21, 1.2, -41);
    campusGroup.add(newMess, oldMess);

    const makeHostelTower = (x: number, z: number, h = 3.2, rot = 0) => {
      const tg = new THREE.Group();
      tg.position.set(x, 0.06, z);
      tg.rotation.y = rot;
      for (let i = 0; i < 3; i++) {
        const arm = makeBox(1.25, h, 3.2, matWall, matRoof);
        const ang = (i * 2 * Math.PI) / 3;
        arm.position.set(Math.sin(ang) * 1.35, h / 2, Math.cos(ang) * 1.35);
        arm.rotation.y = ang;
        tg.add(arm);
      }
      campusGroup.add(tg);
    };
    [[-6, -39, 0.2], [2, -41, -0.3], [9, -39, 0.4], [-3, -47, 0], [5, -48, 0.35]].forEach(([x, z, r]) => makeHostelTower(x, z, 3.4, r));
    [[20, -32, 0.1], [27, -32, -0.25], [21, -17, 0.4], [27, -17, 0]].forEach(([x, z, r]) => makeHostelTower(x, z, 3.1, r));

    // OAT (Bookable)
    const oat1 = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 7.2, 2.0, 32), matWallWarm);
    oat1.position.set(16, 1.0, -58);
    addOutline(oat1);
    const oat2 = new THREE.Mesh(new THREE.CylinderGeometry(5.0, 5.4, 1.2, 32), matWall);
    oat2.position.set(16, 1.0, -58);
    campusGroup.add(oat1, oat2);

    // Sports Complex (Bookable)
    const stadium = makeBox(7.8, 3.2, 10.5, matWall, matRoof);
    stadium.position.set(1, 1.6, -63);
    const track = new THREE.Mesh(new THREE.CylinderGeometry(6.4, 6.4, 0.16, 32), matTrack);
    track.position.set(11, 0.09, -68);
    track.scale.set(0.95, 1, 1.35);
    const infield = new THREE.Mesh(new THREE.CylinderGeometry(5.0, 5.0, 0.2, 30), matLawn);
    infield.position.set(11, 0.1, -68);
    infield.scale.set(0.95, 1, 1.35);
    const cricket = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 5.5, 0.14, 30), matLawn);
    cricket.position.set(20, 0.08, -66);
    const c1 = makeBox(3.4, 0.12, 5.2, matCourtBlue, matCourtBlue);
    c1.position.set(-4, 0.08, -57);
    const c2 = makeBox(3.4, 0.12, 5.2, matCourtGreen, matCourtGreen);
    c2.position.set(0.5, 0.08, -57);
    campusGroup.add(stadium, track, infield, cricket, c1, c2);

    // Surrounding Residential & Support Blocks
    [
      [38, -28, 6.2, 2.8, 2.4], [46, -27, 6.2, 2.8, 2.4], [42, -35, 6.0, 2.8, 2.6],
      [-34, -26, 7.5, 5.5, 2.5], [-41, -18, 7.5, 5.5, 2.5], [-34, -11, 7.0, 5.2, 2.3],
      [-19, -12, 7.5, 5.2, 2.8], [-19, -2, 7.2, 4.8, 2.4], [8, 42, 7.0, 4.2, 2.2],
    ].forEach(([x, z, w, d, h]) => {
      const b = makeBox(w, h, d, matWallWarm, matRoofGrey);
      b.position.set(x, h / 2, z);
      campusGroup.add(b);
    });

    // Trees
    addTreeCluster(-11, -55, 7, 14, 0.85, 1.3);
    addTreeCluster(56, -24, 9, 16, 0.85, 1.35);
    addTreeCluster(61, -39, 8, 12, 0.8, 1.25);
    addTreeCluster(-19, 32, 8, 16, 0.85, 1.3);
    addTreeCluster(-1, -44, 11, 16, 0.75, 1.15);
    addTreeCluster(-2, 16, 9, 12, 0.8, 1.25);

    // Pins ONLY on bookable buildings
    const blockGroups = new Map<string, THREE.Vector3>();
    const pinEls: Array<{ el: HTMLButtonElement; pos: THREE.Vector3 }> = [];

    BOOKABLE_BLOCKS.forEach((b) => {
      const center = new THREE.Vector3(b.pos[0], 1.5, b.pos[2]);
      blockGroups.set(b.slug, center);

      const btn = document.createElement("button");
      btn.type = "button";
      const ringColor =
        b.status === "free"
          ? "border-[#059669] text-[#059669]"
          : b.status === "held"
            ? "border-[#D97706] text-[#D97706]"
            : "border-[#E84A27] text-[#E84A27]";
      btn.className = `pointer-events-auto absolute -translate-x-1/2 -translate-y-full px-2.5 py-0.5 rounded-full bg-white border-2 ${ringColor} text-[10px] font-bold shadow-sm hover:scale-110 transition cursor-pointer whitespace-nowrap`;
      btn.textContent = b.label;
      btn.onclick = () => {
        focusFnRef.current?.(b.slug);
        onSelectRef.current?.(b.slug);
      };
      labelsLayer.appendChild(btn);
      pinEls.push({ el: btn, pos: new THREE.Vector3(b.pos[0], b.pos[1] + 1.2, b.pos[2]) });
    });

    let isAnimating = false;
    const targetPos = new THREE.Vector3();
    const targetLook = new THREE.Vector3();

    focusFnRef.current = (slug: string) => {
      const center = blockGroups.get(slug);
      if (!center) return;
      targetLook.copy(center);
      targetPos.copy(center).add(new THREE.Vector3(-18, 26, 28));
      isAnimating = true;
    };

    if (focusBuildingSlug) {
      focusFnRef.current(focusBuildingSlug);
    }

    const onResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / Math.max(container.clientHeight, 1);
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener("resize", onResize);

    const proj = new THREE.Vector3();
    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      if (isAnimating) {
        camera.position.lerp(targetPos, 0.08);
        controls.target.lerp(targetLook, 0.08);
        if (camera.position.distanceTo(targetPos) < 0.25) isAnimating = false;
      }
      controls.update();
      const w = container.clientWidth;
      const h = container.clientHeight;
      pinEls.forEach((p) => {
        proj.copy(p.pos).project(camera);
        if (proj.z > 1) {
          p.el.style.display = "none";
          return;
        }
        p.el.style.display = "inline-flex";
        p.el.style.left = `${(proj.x * 0.5 + 0.5) * w}px`;
        p.el.style.top = `${(-proj.y * 0.5 + 0.5) * h}px`;
      });
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
      controls.dispose();
      renderer.dispose();
      container.innerHTML = "";
      labelsLayer.innerHTML = "";
    };
  }, []);

  return (
    <div className={`relative w-full ${heightClass} rounded-lg border border-[#E2E8F0] map-backdrop overflow-hidden`}>
      <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
      <div ref={labelsRef} className="absolute inset-0 pointer-events-none overflow-hidden" />
      <div className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded bg-white/95 border border-[#E2E8F0] text-[10px] font-mono font-bold text-[#0B132B]">
        3D IITH CAMPUS · BOOKABLE SPACES
      </div>
    </div>
  );
}
