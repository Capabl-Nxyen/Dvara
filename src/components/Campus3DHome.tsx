"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  CAMPUS_GEO_FEED,
  getPlaceBySlug,
  slugifyPlace,
  type GeoFeedBlock,
  type PlaceRoomStatus,
} from "@/lib/campus-places";

type PresetKey = "overview" | "topdown" | "academic" | "sports" | "hostels" | "maingate";

interface BuildingEntry {
  group: THREE.Group;
  name: string;
  slug: string;
  zone: string;
  num: number | null;
  status: PlaceRoomStatus;
  freeCount: number;
  totalCount: number;
  center: THREE.Vector3;
  meshes: THREE.Mesh[];
  lines: THREE.LineSegments[];
  pinBadge?: HTMLDivElement;
}

interface PinEntry {
  el: HTMLDivElement;
  pos: THREE.Vector3;
}

const PRESET_LIST: Array<{ key: PresetKey; label: string }> = [
  { key: "overview", label: "Overview" },
  { key: "topdown", label: "Top-Down" },
  { key: "academic", label: "Academic Core" },
  { key: "sports", label: "Sports & Lake" },
  { key: "hostels", label: "Hostels" },
  { key: "maingate", label: "Main Gate" },
];

const STATUS_LABEL: Record<PlaceRoomStatus, string> = {
  free: "Free rooms",
  held: "Pending approval",
  inuse: "In use",
  landmark: "Campus landmark",
};

export function Campus3DHome() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const labelsLayerRef = useRef<HTMLDivElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const ttNumRef = useRef<HTMLSpanElement | null>(null);
  const ttNameRef = useRef<HTMLDivElement | null>(null);
  const ttZoneRef = useRef<HTMLSpanElement | null>(null);
  const ttStatusRef = useRef<HTMLSpanElement | null>(null);

  const [activePreset, setActivePreset] = useState<PresetKey>("overview");
  const [pinsVisible, setPinsVisible] = useState(true);
  const [outlinesVisible, setOutlinesVisible] = useState(true);
  const [autoRotate, setAutoRotate] = useState(false);

  const presetFnRef = useRef<((key: PresetKey) => void) | null>(null);
  const focusBlockRef = useRef<((slug: string) => void) | null>(null);
  const pinsVisibleRef = useRef(true);
  const outlinesRef = useRef<THREE.LineSegments[]>([]);
  const controlsRef = useRef<OrbitControls | null>(null);

  useEffect(() => {
    pinsVisibleRef.current = pinsVisible;
    if (labelsLayerRef.current) {
      labelsLayerRef.current.style.display = pinsVisible ? "block" : "none";
    }
  }, [pinsVisible]);

  useEffect(() => {
    outlinesRef.current.forEach((line) => {
      line.visible = outlinesVisible;
    });
  }, [outlinesVisible]);

  useEffect(() => {
    if (controlsRef.current) {
      controlsRef.current.autoRotate = autoRotate;
    }
  }, [autoRotate]);

  useEffect(() => {
    const container = containerRef.current;
    const labelsLayer = labelsLayerRef.current;
    if (!container || !labelsLayer) return;

    labelsLayer.innerHTML = "";
    labelsLayer.style.opacity = "1";
    container.innerHTML = "";

    // --- Scene & Renderer (Transparent over .map-backdrop architectural blueprint grid) ---
    const scene = new THREE.Scene();
    scene.background = null;

    const camera = new THREE.PerspectiveCamera(
      34,
      container.clientWidth / Math.max(container.clientHeight, 1),
      0.5,
      900
    );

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

    // --- OrbitControls ---
    const controls = new OrbitControls(camera, renderer.domElement);
    controlsRef.current = controls;
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.minDistance = 12;
    controls.maxDistance = 310;
    controls.autoRotate = autoRotate;
    controls.autoRotateSpeed = 0.45;

    // --- Lighting ---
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

    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(700, 700),
      new THREE.ShadowMaterial({ opacity: 0.1 })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -6.6;
    shadowPlane.receiveShadow = true;
    scene.add(shadowPlane);

    // --- Shared Architectural Materials (IITH Sandstone, Concrete, Terracotta & Foliage) ---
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
    const matSkylight = new THREE.MeshPhongMaterial({
      color: 0x9bc7e4,
      shininess: 80,
      transparent: true,
      opacity: 0.85,
    });
    const matHVAC = new THREE.MeshLambertMaterial({ color: 0x9ea3a8 });
    const matWater = new THREE.MeshPhongMaterial({
      color: 0x4ca3d9,
      shininess: 90,
      specular: 0xd8f1ff,
      transparent: true,
      opacity: 0.88,
    });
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

    const outlineLines: THREE.LineSegments[] = [];
    outlinesRef.current = outlineLines;
    const interactiveMeshes: THREE.Mesh[] = [];
    const pinEntries: PinEntry[] = [];
    const entriesBySlug = new Map<string, BuildingEntry>();

    function addOutline(mesh: THREE.Mesh, material = edgeMat, threshold = 24) {
      const line = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, threshold), material.clone());
      line.userData.baseColor = line.material.color.getHex();
      line.userData.baseOpacity = line.material.opacity;
      mesh.add(line);
      outlineLines.push(line);
      return line;
    }

    const campusGroup = new THREE.Group();
    scene.add(campusGroup);

    function registerBuilding(
      group: THREE.Group,
      name: string,
      zone: string,
      num: number | null = null,
      fallbackStatus: PlaceRoomStatus = "landmark"
    ) {
      const box = new THREE.Box3().setFromObject(group);
      const center = new THREE.Vector3();
      box.getCenter(center);

      const slug = slugifyPlace(name);
      const placeInfo = getPlaceBySlug(slug);
      const status: PlaceRoomStatus = placeInfo?.status ?? fallbackStatus;
      const freeCount = placeInfo
        ? placeInfo.rooms.filter((r) => r.status === "free").length
        : status === "free"
          ? 4
          : 0;
      const totalCount = placeInfo ? placeInfo.rooms.length : 6;

      const meshes: THREE.Mesh[] = [];
      const lines: THREE.LineSegments[] = [];
      const entry: BuildingEntry = {
        group,
        name,
        slug,
        zone,
        num,
        status,
        freeCount,
        totalCount,
        center,
        meshes,
        lines,
      };

      group.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.material = Array.isArray(child.material)
            ? child.material.map((m) => m.clone())
            : child.material.clone();
          child.userData.entry = entry;
          meshes.push(child);
          interactiveMeshes.push(child);
        }
        if (child instanceof THREE.LineSegments) {
          lines.push(child);
        }
      });

      if (num !== null && status !== "landmark") {
        const pinEl = document.createElement("div");
        pinEl.className = "iith-number-pin";
        const badgeEl = document.createElement("div");
        badgeEl.className = "iith-pin-badge";
        badgeEl.dataset.status = status;
        badgeEl.textContent = String(num);
        const stemEl = document.createElement("div");
        stemEl.className = "iith-pin-stem";
        pinEl.appendChild(badgeEl);
        pinEl.appendChild(stemEl);
        labelsLayer?.appendChild(pinEl);
        entry.pinBadge = badgeEl;
        pinEntries.push({
          el: pinEl,
          pos: new THREE.Vector3(center.x, box.max.y + 1.2, center.z),
        });
      }

      campusGroup.add(group);
      entriesBySlug.set(slug, entry);
      return entry;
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
      return p;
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

    function addTreeCluster(
      cx: number,
      cz: number,
      radius: number,
      count: number,
      minScale = 0.75,
      maxScale = 1.25
    ) {
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + (i % 3) * 0.7;
        const r = Math.sqrt((i * 0.618033) % 1) * radius;
        const s = minScale + ((i * 0.37) % 1) * (maxScale - minScale);
        addTree(cx + Math.cos(ang) * r, cz + Math.sin(ang) * r, s, i);
      }
    }

    // 1. CAMPUS CUTAWAY SLAB
    const boundary: Array<[number, number]> = [
      [-22, 68],
      [16, 68],
      [19, 44],
      [26, 36],
      [30, 12],
      [34, -22],
      [52, -16],
      [68, -22],
      [72, -38],
      [52, -40],
      [32, -38],
      [28, -56],
      [24, -72],
      [4, -78],
      [-14, -74],
      [-18, -54],
      [-24, -36],
      [-38, -36],
      [-48, -22],
      [-44, -6],
      [-32, -2],
      [-30, 26],
      [-27, 50],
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

    // 2. WATER BODIES
    addWaterBody([
      [-13, -72],
      [-3, -75],
      [-2, -59],
      [-12, -57],
      [-15, -65],
    ]);
    addWaterBody([
      [54, -22],
      [66, -24],
      [69, -36],
      [59, -37],
      [51, -33],
      [52, -26],
    ]);
    addWaterBody([
      [-26, 26],
      [-15, 25],
      [-14, 37],
      [-25, 39],
      [-28, 32],
    ]);

    // 3. NH-65 HIGHWAY & ROADS
    const hw = new THREE.Mesh(new THREE.BoxGeometry(118, 0.16, 8.2), matHighway);
    hw.position.set(-2, 0.05, 74.5);
    hw.rotation.y = -0.04;
    hw.receiveShadow = true;
    campusGroup.add(hw);

    const hwMedian = new THREE.Mesh(new THREE.BoxGeometry(116, 0.2, 0.8), matPark);
    hwMedian.position.set(-2, 0.08, 74.5);
    hwMedian.rotation.y = -0.04;
    campusGroup.add(hwMedian);
    for (let x = -54; x <= 50; x += 6) {
      const d = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.21, 0.28), matPlaza);
      d.position.set(x, 0.09, 72.3 + x * 0.04);
      d.rotation.y = -0.04;
      campusGroup.add(d);
    }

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

    const mainSpine: Array<[number, number]> = [
      [0, 68],
      [0, 56],
      [-4, 44],
      [0, 32],
      [8, 22],
      [18, 12],
      [18, -6],
      [18, -26],
      [14, -44],
      [6, -54],
      [-6, -54],
    ];
    addRoad(mainSpine, 2.3, true);

    addRoad(
      [
        [-38, -24],
        [18, -24],
        [40, -24],
        [52, -28],
      ],
      1.9,
      true
    );
    addRoad(
      [
        [18, 12],
        [-22, 12],
        [-26, -6],
        [-26, -24],
      ],
      1.65,
      false
    );
    addRoad(
      [
        [0, 32],
        [-14, 32],
      ],
      1.5,
      false
    );
    addRoad(
      [
        [8, 22],
        [22, 22],
        [24, 36],
      ],
      1.5,
      false
    );
    addRoad(
      [
        [-22, 12],
        [-22, 56],
        [14, 56],
      ],
      1.5,
      false
    );
    addRoad(
      [
        [40, -24],
        [48, -32],
        [58, -34],
      ],
      1.4,
      false
    );

    function makeRoundabout(x: number, z: number, outerR = 4.2, innerR = 2.1) {
      const g = new THREE.Group();
      const o = new THREE.Mesh(new THREE.CylinderGeometry(outerR, outerR, 0.16, 28), matRoad);
      o.position.set(x, 0.08, z);
      const i = new THREE.Mesh(new THREE.CylinderGeometry(innerR, innerR, 0.26, 24), matPark);
      i.position.set(x, 0.14, z);
      g.add(o, i);
      addTree(x, z, 1.05, 1);
      return g;
    }

    // 4. ALL 15 NUMBERED LANDMARKS
    {
      const g = new THREE.Group();
      const pad = makeBox(11, 0.2, 4.2, matPlaza, matPlaza);
      pad.position.set(0, 0.1, 66.2);
      const pL = makeBox(1.2, 3.6, 1.4, matWallWarm, matRoof);
      pL.position.set(-4.2, 1.8, 66.2);
      const pR = makeBox(1.2, 3.6, 1.4, matWallWarm, matRoof);
      pR.position.set(4.2, 1.8, 66.2);
      const canopy = makeBox(11.4, 0.65, 2.6, matWall, matRoof);
      canopy.position.set(0, 3.9, 66.2);
      const guard = makeBox(3.4, 1.8, 2.4, matWall, matRoofGrey);
      guard.position.set(6.8, 0.9, 65.2);
      g.add(pad, pL, pR, canopy, guard);
      registerBuilding(g, "Main Gate", "Services & Gates", 1, "landmark");
    }

    {
      const g = new THREE.Group();
      const lot = makeBox(13, 0.12, 7.5, matRoofGrey, matRoofGrey);
      lot.position.set(-12, 0.06, 61);
      g.add(lot);
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 6; c++) {
          const car = makeBox(0.95, 0.45, 1.75, (r + c) % 2 === 0 ? matWall : matRoofAccent, matRoof);
          car.position.set(-16.5 + c * 1.8, 0.34, 59 + r * 3.6);
          g.add(car);
        }
      }
      registerBuilding(g, "Visitors Parking", "Services & Gates", 2, "landmark");
    }

    {
      const g = makeRoundabout(0, 32, 4.4, 2.2);
      registerBuilding(g, "Isthara Circle", "Services & Gates", 3, "landmark");
    }

    {
      const g = new THREE.Group();
      const main = makeBox(8.2, 2.8, 5.4, matWall, matRoof);
      main.position.set(16, 1.4, 26);
      const wing = makeBox(4.2, 2.0, 3.8, matWallWarm, matRoofGrey);
      wing.position.set(21.5, 1.0, 26);
      const canopy = makeBox(3.8, 0.28, 2.4, matWall, matRoof);
      canopy.position.set(16, 1.5, 29.8);
      const ch = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.18, 0.7), matRedCross);
      ch.position.set(16, 2.9, 26);
      const cv = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.18, 2.6), matRedCross);
      cv.position.set(16, 2.9, 26);
      g.add(main, wing, canopy, ch, cv);
      registerBuilding(g, "IITH Hospital", "Services & Gates", 4, "landmark");
    }

    {
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(4.0, 4.3, 2.4, 8), matWallWarm);
      base.position.set(11.5, 1.2, 4);
      base.castShadow = true;
      addOutline(base, edgeMat, 22);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.3, 2.8, 6), matWall);
      top.position.set(11.5, 2.6, 4);
      top.castShadow = true;
      addOutline(top, edgeMat, 22);
      const sky = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 0.25, 12), matSkylight);
      sky.position.set(11.5, 4.05, 4);
      g.add(base, top, sky);
      registerBuilding(g, "Library (Knowledge Resource Center)", "Academic Core", 5, "held");
    }

    {
      const g = new THREE.Group();
      const waves: Array<[number, number, number, number]> = [
        [-4.5, 4.5, 2.8, 0.2],
        [0.5, 4.2, 3.1, -0.12],
        [5.2, 3.6, 2.7, 0.28],
      ];
      waves.forEach(([x, z, r, rot]) => {
        const aud = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.92, r * 1.15, 2.6, 16), matWall);
        aud.position.set(x, 1.3, z);
        aud.scale.set(1.25, 1, 0.86);
        aud.rotation.y = rot;
        aud.castShadow = true;
        addOutline(aud, edgeMat, 26);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.65, r * 0.65, 0.35, 12), matSkylight);
        cap.position.set(x, 2.65, z);
        g.add(aud, cap);
      });
      registerBuilding(g, "Lecture Hall Complex (LHC)", "Academic Core", 6, "free");
    }

    {
      const g = new THREE.Group();
      const coords: Array<[number, number, number, number, number]> = [
        [-9.5, -15, 6.2, 4.6, 3.4],
        [-1.0, -15, 6.2, 4.6, 3.8],
        [7.5, -15, 5.8, 4.6, 3.2],
        [-9.5, -6.5, 6.2, 4.8, 3.6],
        [-1.0, -6.5, 6.2, 4.8, 4.0],
        [7.5, -6.5, 5.8, 4.8, 3.5],
      ];
      coords.forEach(([x, z, w, d, h], i) => {
        const b = makeBox(w, h, d, matWall, matRoof);
        b.position.set(x, h / 2, z);
        g.add(b);
        const terrace = new THREE.Mesh(new THREE.BoxGeometry(w * 0.45, 0.14, d * 0.42), matLawn);
        terrace.position.set(x, h + 0.06, z);
        g.add(terrace);
        const sol = new THREE.Mesh(new THREE.BoxGeometry(w * 0.38, 0.1, d * 0.2), matSolar);
        sol.position.set(x - w * 0.22, h + 0.1, z - d * 0.28);
        g.add(sol);
        const hvac = makeBox(0.85, 0.45, 0.7, matHVAC, matHVAC);
        hvac.position.set(x + w * 0.28, h + 0.22, z + d * 0.28);
        g.add(hvac);
        if (i % 3 < 2) {
          const br = makeBox(2.4, 0.55, 1.0, matWallWarm, matRoof);
          br.position.set(x + w / 2 + 1.15, 2.2, z);
          g.add(br);
        }
      });
      registerBuilding(g, "Academic Blocks", "Academic Core", 7, "free");
    }

    {
      const g = makeRoundabout(18, -24, 3.8, 1.85);
      registerBuilding(g, "Hostel Circle", "Hostels & Dining", 8, "landmark");
    }

    {
      const g = new THREE.Group();
      const hall = makeBox(9.2, 2.5, 5.2, matWall, matRoof);
      hall.position.set(2, 1.25, -31);
      const sky = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.22, 1.8), matSkylight);
      sky.position.set(2, 2.55, -31);
      g.add(hall, sky);
      registerBuilding(g, "New Mess", "Hostels & Dining", 9, "landmark");
    }

    function makeHostelTower(x: number, z: number, h = 3.2, rot = 0) {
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
      return tg;
    }

    {
      const g = new THREE.Group();
      const pos: Array<[number, number, number]> = [
        [-6, -39, 0.2],
        [2, -41, -0.3],
        [9, -39, 0.4],
        [-3, -47, 0.0],
        [5, -48, 0.35],
      ];
      pos.forEach(([x, z, r]) => g.add(makeHostelTower(x, z, 3.4, r)));
      registerBuilding(g, "New Hostels", "Hostels & Dining", 10, "landmark");
    }

    {
      const g = new THREE.Group();
      const hall = makeBox(8.4, 2.4, 4.8, matWallWarm, matRoof);
      hall.position.set(21, 1.2, -41);
      g.add(hall);
      registerBuilding(g, "Old Mess", "Hostels & Dining", 11, "landmark");
    }

    {
      const g = new THREE.Group();
      const pos: Array<[number, number, number]> = [
        [20, -32, 0.1],
        [27, -32, -0.25],
        [21, -17, 0.4],
        [27, -17, 0.0],
      ];
      pos.forEach(([x, z, r]) => g.add(makeHostelTower(x, z, 3.1, r)));
      registerBuilding(g, "Old Hostels", "Hostels & Dining", 12, "landmark");
    }

    {
      const g = new THREE.Group();
      const plaza = makeBox(5.2, 0.16, 4.6, matPlaza, matPlaza);
      plaza.position.set(32, 0.08, -28);
      const b = makeBox(3.4, 1.7, 2.8, matWall, matRoofAccent);
      b.position.set(32, 0.95, -28);
      g.add(plaza, b);
      registerBuilding(g, "Canteen", "Hostels & Dining", 13, "landmark");
    }

    {
      const g = new THREE.Group();
      const r1 = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 7.2, 2.0, 32), matWallWarm);
      r1.position.set(16, 1.0, -58);
      addOutline(r1, edgeMat, 25);
      const r2 = new THREE.Mesh(new THREE.CylinderGeometry(5.0, 5.4, 1.2, 32), matWall);
      r2.position.set(16, 1.0, -58);
      const stg = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 3.0, 0.5, 24), matPlaza);
      stg.position.set(16, 0.45, -58);
      g.add(r1, r2, stg);
      registerBuilding(g, "OAT — Open Air Theatre", "Sports & Culture", 14, "held");
    }

    {
      const g = new THREE.Group();
      const stadium = makeBox(7.8, 3.2, 10.5, matWall, matRoof);
      stadium.position.set(1, 1.6, -63);
      g.add(stadium);
      const track = new THREE.Mesh(new THREE.CylinderGeometry(6.4, 6.4, 0.16, 32), matTrack);
      track.position.set(11, 0.09, -68);
      track.scale.set(0.95, 1, 1.35);
      const infield = new THREE.Mesh(new THREE.CylinderGeometry(5.0, 5.0, 0.2, 30), matLawn);
      infield.position.set(11, 0.1, -68);
      infield.scale.set(0.95, 1, 1.35);
      g.add(track, infield);
      const cricket = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 5.5, 0.14, 30), matLawn);
      cricket.position.set(20, 0.08, -66);
      g.add(cricket);
      const c1 = makeBox(3.4, 0.12, 5.2, matCourtBlue, matCourtBlue);
      c1.position.set(-4, 0.08, -57);
      const c2 = makeBox(3.4, 0.12, 5.2, matCourtGreen, matCourtGreen);
      c2.position.set(0.5, 0.08, -57);
      g.add(c1, c2);
      registerBuilding(g, "Sports Complex", "Sports & Culture", 15, "free");
    }

    // 5. SURROUNDING CAMPUS BUILDINGS
    const eastRes: Array<[number, number, number, number, number, number, string]> = [
      [38, -28, 6.2, 2.8, 2.4, 0.15, "Faculty Quarters — Block E1"],
      [46, -27, 6.2, 2.8, 2.4, -0.2, "Faculty Quarters — Block E2"],
      [42, -35, 6.0, 2.8, 2.6, 0.1, "Senior Faculty Apartments"],
      [36, -20, 5.6, 2.8, 2.2, -0.25, "Staff Housing — East Wing"],
    ];
    eastRes.forEach(([x, z, w, d, h, rot, name]) => {
      const g = new THREE.Group();
      const b = makeBox(w, h, d, matWallWarm, matRoof);
      b.position.set(x, h / 2, z);
      b.rotation.y = rot;
      g.add(b);
      registerBuilding(g, name, "Residential");
    });

    const westRes: Array<[number, number, number, number, number, string]> = [
      [-34, -26, 7.5, 5.5, 2.5, "West Courtyard Residence A"],
      [-41, -18, 7.5, 5.5, 2.5, "West Courtyard Residence B"],
      [-34, -11, 7.0, 5.2, 2.3, "Guest House & Executive Suites"],
    ];
    westRes.forEach(([x, z, w, d, h, name]) => {
      const g = new THREE.Group();
      const b = makeBox(w, h, d, matWall, matRoof);
      b.position.set(x, h / 2, z);
      const court = new THREE.Mesh(new THREE.BoxGeometry(w * 0.45, 0.14, d * 0.45), matLawn);
      court.position.set(x, h + 0.06, z);
      g.add(b, court);
      registerBuilding(g, name, "Residential");
    });

    const supportBlocks: Array<[number, number, number, number, number, string]> = [
      [-19, -12, 7.5, 5.2, 2.8, "Research Park & Incubation Center"],
      [-19, -2, 7.2, 4.8, 2.4, "Engineering Workshops"],
      [-19, 7, 6.5, 4.5, 2.2, "Design & Architecture Studio"],
      [8, 42, 7.0, 4.2, 2.2, "Faculty & Staff Quarters — South"],
      [16, 42, 6.2, 4.0, 2.0, "Community Center"],
      [-11, 44, 6.8, 4.2, 2.2, "Entry Residential Block"],
      [10, 52, 6.0, 4.0, 2.1, "Campus Security & Admin Annex"],
    ];
    supportBlocks.forEach(([x, z, w, d, h, name]) => {
      const g = new THREE.Group();
      const b = makeBox(w, h, d, matWallWarm, matRoofGrey);
      b.position.set(x, h / 2, z);
      g.add(b);
      registerBuilding(g, name, "Campus Support");
    });

    // 6. GREENERY
    addTreeCluster(-11, -55, 7, 14, 0.85, 1.3);
    addTreeCluster(56, -24, 9, 16, 0.85, 1.35);
    addTreeCluster(61, -39, 8, 12, 0.8, 1.25);
    addTreeCluster(-19, 32, 8, 16, 0.85, 1.3);
    addTreeCluster(-10, 66, 9, 14, 0.75, 1.2);
    addTreeCluster(11, 66, 8, 12, 0.75, 1.2);
    addTreeCluster(-1, -44, 11, 16, 0.75, 1.15);
    addTreeCluster(26, -25, 8, 10, 0.75, 1.15);
    addTreeCluster(-14, -18, 6, 8, 0.8, 1.2);
    addTreeCluster(-2, 16, 9, 12, 0.8, 1.25);
    addTreeCluster(22, 18, 6, 8, 0.75, 1.15);

    // 7. CAMERA PRESETS (Zoomed in ~35% & centered vertically), HOVER CARD & CLICK-TO-ZOOM
    const presets: Record<PresetKey, { pos: THREE.Vector3; target: THREE.Vector3 }> = {
      overview: { pos: new THREE.Vector3(-36, 56, 62), target: new THREE.Vector3(4, 0, -10) },
      topdown: { pos: new THREE.Vector3(4, 140, 2), target: new THREE.Vector3(4, 0, -8) },
      academic: { pos: new THREE.Vector3(-26, 32, 18), target: new THREE.Vector3(2, 1, -6) },
      sports: { pos: new THREE.Vector3(-22, 36, -84), target: new THREE.Vector3(8, 1, -62) },
      hostels: { pos: new THREE.Vector3(36, 36, -50), target: new THREE.Vector3(12, 1, -34) },
      maingate: { pos: new THREE.Vector3(-16, 26, 86), target: new THREE.Vector3(0, 1, 56) },
    };

    let isTransitioning = false;
    const targetPos = new THREE.Vector3();
    const targetLook = new THREE.Vector3();

    const goToPreset = (key: PresetKey) => {
      const p = presets[key];
      if (!p) return;
      targetPos.copy(p.pos);
      targetLook.copy(p.target);
      isTransitioning = true;
      setActivePreset(key);
    };
    presetFnRef.current = goToPreset;

    const triggerZoomToSlug = (slug: string) => {
      const entry = entriesBySlug.get(slug);
      if (!entry) return;
      if (hovered && hovered !== entry) {
        setHighlight(hovered, false);
      }
      hovered = entry;
      setHighlight(entry, true);

      targetLook.copy(entry.center);
      targetPos.copy(entry.center).add(new THREE.Vector3(-18, 24, 24));
      isTransitioning = true;
    };
    focusBlockRef.current = triggerZoomToSlug;

    camera.position.copy(presets.overview.pos);
    controls.target.copy(presets.overview.target);
    controls.update();
    const onControlStart = () => {
      isTransitioning = false;
    };
    controls.addEventListener("start", onControlStart);

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2(-10, -10);
    let hovered: BuildingEntry | null = null;
    let downPos = { x: 0, y: 0 };

    function setHighlight(entry: BuildingEntry | null, on: boolean) {
      if (!entry) return;
      entry.meshes.forEach((m) => {
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((mat) => {
          if ("emissive" in mat && mat.emissive instanceof THREE.Color) {
            mat.emissive.setHex(on ? 0xc2593a : 0x000000);
            (mat as THREE.MeshLambertMaterial).emissiveIntensity = on ? 0.35 : 0.0;
          }
        });
      });
      entry.lines.forEach((line) => {
        const mat = line.material as THREE.LineBasicMaterial;
        mat.color.setHex(on ? 0xc2593a : (line.userData.baseColor as number));
        mat.opacity = on ? 1.0 : (line.userData.baseOpacity as number);
      });
      if (entry.pinBadge) {
        entry.pinBadge.dataset.hovered = on ? "true" : "false";
      }
    }

    const onPointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(interactiveMeshes, false);

      const tooltipEl = tooltipRef.current;
      const ttNum = ttNumRef.current;
      const ttName = ttNameRef.current;
      const ttZone = ttZoneRef.current;
      const ttStatus = ttStatusRef.current;

      if (hits.length > 0) {
        const entry = hits[0].object.userData.entry as BuildingEntry;
        if (hovered !== entry) {
          if (hovered) setHighlight(hovered, false);
          hovered = entry;
          setHighlight(hovered, true);
        }
        if (ttNum && ttName && ttZone && ttStatus && tooltipEl) {
          if (entry.num !== null) {
            ttNum.textContent = String(entry.num);
            ttNum.classList.remove("hidden");
          } else {
            ttNum.classList.add("hidden");
          }
          ttName.textContent = entry.name;
          ttZone.textContent = entry.zone;
          ttStatus.textContent = entry.status === "landmark" ? "LANDMARK" : "BOOKABLE SPACE";
          ttStatus.className =
            entry.status === "landmark"
              ? "text-[10.5px] font-bold px-2 py-0.5 rounded bg-[#F1F5F9] text-[#64748B] border border-[#CBD5E1]"
              : "text-[10.5px] font-bold px-2 py-0.5 rounded bg-[#CCFBF1] text-[#0F766E] border border-[#0F766E]/25";

          tooltipEl.style.left = `${e.clientX}px`;
          tooltipEl.style.top = `${e.clientY}px`;
          tooltipEl.classList.add("visible");
        }
        container.style.cursor = "pointer";
      } else {
        if (hovered) {
          setHighlight(hovered, false);
          hovered = null;
        }
        tooltipEl?.classList.remove("visible");
        container.style.cursor = "grab";
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      downPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) < 6 && hovered) {
        triggerZoomToSlug(hovered.slug);
      }
    };

    const onPointerLeave = () => {
      if (hovered) {
        setHighlight(hovered, false);
        hovered = null;
      }
      tooltipRef.current?.classList.remove("visible");
    };

    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointerup", onPointerUp);
    renderer.domElement.addEventListener("pointerleave", onPointerLeave);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    const proj = new THREE.Vector3();
    function updatePins() {
      if (!pinsVisibleRef.current || !container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      pinEntries.forEach((p) => {
        proj.copy(p.pos).project(camera);
        if (proj.z > 1) {
          p.el.style.display = "none";
          return;
        }
        p.el.style.display = "flex";
        p.el.style.left = `${(proj.x * 0.5 + 0.5) * w}px`;
        p.el.style.top = `${(-proj.y * 0.5 + 0.5) * h}px`;
      });
    }

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      if (isTransitioning) {
        camera.position.lerp(targetPos, 0.06);
        controls.target.lerp(targetLook, 0.06);
        if (camera.position.distanceTo(targetPos) < 0.25 && controls.target.distanceTo(targetLook) < 0.15) {
          isTransitioning = false;
        }
      }
      controls.update();
      updatePins();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
      controls.removeEventListener("start", onControlStart);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener("pointerleave", onPointerLeave);
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      labelsLayer.innerHTML = "";
    };
  }, []);

  const scrollToMap = () => {
    document.getElementById("campus-map")?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div className="w-full bg-[#FAFAFA] text-[#0B132B]">
      {/* SECTION 1A: Mobile-Only Hero (full 16:9 video uncropped + crisp dark editorial layout) */}
      <section className="sm:hidden w-full bg-[#0B132B] text-white px-4 pt-3 pb-7">
        {/* Full uncropped 16:9 anime campus video */}
        <div className="relative w-full aspect-video rounded-2xl overflow-hidden border border-white/15 shadow-2xl bg-[#111C38]">
          <video
            src="/dvara-hero.mp4"
            autoPlay
            loop
            muted
            playsInline
            preload="metadata"
            className="h-full w-full object-cover object-center"
          />
          <div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#0B132B]/85 to-transparent"
          />
          <div className="absolute bottom-2.5 left-3 inline-flex items-center gap-1.5 rounded-full bg-[#0B132B]/75 backdrop-blur-sm border border-white/20 px-2.5 py-1 text-[10.5px] font-semibold text-white">
            <span className="h-1.5 w-1.5 rounded-full bg-[#FB923C]" aria-hidden="true" />
            <span>Every campus room. Tracked to the key.</span>
          </div>
        </div>

        {/* Crisp typography + CTAs */}
        <div className="mt-5 text-left">
          <h1 className="text-[44px] font-black tracking-tight leading-none text-white">
            Dvara<span className="text-[#FB923C]">.</span>
          </h1>
          <p className="mt-2.5 text-[14.5px] leading-relaxed text-slate-300">
            Book classrooms without double-bookings, WhatsApp chases, or missing keys — from faculty approval to physical handover.
          </p>

          <div className="mt-5 flex flex-col gap-2.5">
            <Link
              href="/rooms"
              className="min-h-[48px] px-5 rounded-xl bg-[#E84A27] active:bg-[#d13f20] text-white text-[15px] font-bold inline-flex items-center justify-center gap-2 shadow-lg"
            >
              <span>Open Room Register</span>
              <span aria-hidden="true">&rarr;</span>
            </Link>
            <button
              type="button"
              onClick={scrollToMap}
              className="min-h-[46px] px-5 rounded-xl border border-white/25 bg-white/8 active:bg-white/15 text-white text-[14.5px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Explore 3D Campus Map</span>
              <span aria-hidden="true">&darr;</span>
            </button>
          </div>

          {/* Compact proof strip */}
          <div className="mt-5 grid grid-cols-3 gap-2 pt-4 border-t border-white/12 text-center">
            <div className="rounded-xl bg-white/5 border border-white/10 py-2.5 px-2">
              <p className="text-[16px] font-black text-white leading-none">7</p>
              <p className="mt-1 text-[10.5px] font-medium text-slate-300">Rooms live</p>
            </div>
            <div className="rounded-xl bg-white/5 border border-white/10 py-2.5 px-2">
              <p className="text-[16px] font-black text-[#FB923C] leading-none">6-digit</p>
              <p className="mt-1 text-[10.5px] font-medium text-slate-300">Key handover</p>
            </div>
            <div className="rounded-xl bg-white/5 border border-white/10 py-2.5 px-2">
              <p className="text-[16px] font-black text-[#5EEAD4] leading-none">0</p>
              <p className="mt-1 text-[10.5px] font-medium text-slate-300">Double books</p>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 1B: Desktop Full-Bleed Silent Video Hero (unchanged on sm+ screens) */}
      <section className="hidden sm:flex relative min-h-screen w-full overflow-hidden items-center justify-center pt-20 pb-16 px-4 sm:px-6 bg-[#0B132B]">
        <video
          src="/dvara-hero.mp4"
          autoPlay
          loop
          muted
          playsInline
          preload="metadata"
          className="absolute inset-0 h-full w-full object-cover object-center scale-[1.02]"
        />
        {/* Top/bottom edge vignette + focused center radial scrim so text pops while keeping the campus vivid */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-[#0B132B]/65 via-transparent to-[#0B132B]/65"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(ellipse_62%_50%_at_50%_52%,rgba(11,19,43,0.78)_0%,rgba(11,19,43,0.45)_55%,rgba(11,19,43,0.08)_100%)]"
        />

        <div className="relative z-10 max-w-3xl mx-auto w-full text-center flex flex-col items-center">
          {/* Massive Centered Wordmark */}
          <h1 className="text-6xl sm:text-8xl font-black tracking-tight text-white leading-none [text-shadow:0_4px_28px_rgba(11,19,43,0.85)]">
            Dvara<span className="text-[#FB923C]">.</span>
          </h1>

          {/* Short Motive */}
          <p className="mt-4 text-xl sm:text-3xl font-bold tracking-tight text-white [text-shadow:0_2px_18px_rgba(11,19,43,0.9)]">
            Every campus room. Tracked to the key.
          </p>

          <p className="mt-3 text-[15px] sm:text-[17px] font-medium text-white leading-relaxed max-w-xl [text-shadow:0_2px_14px_rgba(11,19,43,0.95)]">
            Book classrooms without double-bookings, WhatsApp chases, or missing keys — from faculty approval to physical handover.
          </p>

          {/* Crisp CTAs */}
          <div className="mt-8 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 w-full sm:w-auto">
            <button
              type="button"
              onClick={scrollToMap}
              className="min-h-[48px] px-7 py-3 rounded-md bg-[#E84A27] hover:bg-[#d13f20] text-white text-[15px] font-bold inline-flex items-center justify-center gap-2 transition-colors shadow-xl cursor-pointer"
            >
              <span>Explore 3D Campus Map</span>
              <span aria-hidden="true">&darr;</span>
            </button>

            <Link
              href="/rooms"
              className="min-h-[48px] px-7 py-3 rounded-md border border-white/85 bg-[#0B132B]/60 hover:bg-[#0B132B]/80 backdrop-blur-sm text-white text-[15px] font-bold inline-flex items-center justify-center gap-2 transition-colors shadow-lg"
            >
              <span>Open Room Register</span>
              <span aria-hidden="true">&rarr;</span>
            </Link>
          </div>
        </div>
      </section>

      {/* SECTION 2: 01 // INTERACTIVE MASTER PLAN (Single 3D Campus Map + Live Geospatial Feed) */}
      <section
        id="campus-map"
        className="w-full bg-[#FAFAFA] py-12 sm:py-14 px-4 sm:px-6 border-b border-[#E2E8F0]"
      >
        <div className="max-w-[1280px] mx-auto">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#E84A27]">
                01 // Interactive Master Plan
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0B132B] mt-1">
                3D Campus Cutaway &amp; Live Block Status
              </h2>
            </div>
            <p className="text-[13px] text-[#475569]">
              Hover any building for live room count, or click to zoom into its rooms &amp; door QR.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* 3D Map Box */}
            <div className="lg:col-span-8 relative h-[430px] sm:h-[540px] lg:h-[640px] w-full overflow-hidden rounded-xl border-2 border-[#0B132B] shadow-[5px_5px_0px_#0B132B] map-backdrop select-none">
              <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

              <div
                ref={labelsLayerRef}
                className="absolute inset-0 pointer-events-none z-10 overflow-hidden transition-opacity duration-300"
              />

              {/* Floating Poster-Style Building Card on Hover */}
              <div
                ref={tooltipRef}
                className="iith-tooltip bg-white border-2 border-[#0B132B] shadow-[4px_4px_0px_#0B132B] rounded-xl p-3 max-w-[270px]"
              >
                <div className="flex items-center gap-2">
                  <span
                    ref={ttNumRef}
                    className="hidden inline-flex items-center justify-center w-5 h-5 rounded-full bg-[#0B132B] text-white text-[10px] font-bold shrink-0"
                  />
                  <div ref={ttNameRef} className="text-[13px] font-bold text-[#0B132B] leading-snug" />
                </div>
                <div className="flex items-center justify-between gap-2 mt-2">
                  <span
                    ref={ttZoneRef}
                    className="text-[10px] font-bold uppercase tracking-wider text-[#475569]"
                  />
                  <span ref={ttStatusRef} className="text-[10.5px] font-bold px-2 py-0.5 rounded" />
                </div>
                <div className="mt-2 pt-2 border-t border-[#E2E8F0] text-[10.5px] font-semibold text-[#475569]">
                  Click to focus on map · Sign in to book
                </div>
              </div>

              {/* Tactile Poster-Style Top Controls */}
              <div className="absolute top-3.5 left-3.5 right-3.5 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
                <div className="bg-white border-2 border-[#0B132B] shadow-[3px_3px_0px_#0B132B] rounded-lg px-3.5 py-1.5 pointer-events-auto flex flex-wrap items-center gap-2.5 text-[11.5px]">
                  <span className="font-bold text-[#0B132B]">IIT Hyderabad Master Plan</span>
                  <span className="hidden sm:inline text-[#E2E8F0]">|</span>
                  <span className="inline-flex items-center gap-1 text-[#0F766E] font-bold">
                    <span className="w-2 h-2 rounded-full bg-[#0F766E]" /> Free
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#D97706] font-bold">
                    <span className="w-2 h-2 rounded-full bg-[#D97706]" /> Held
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#E84A27] font-bold">
                    <span className="w-2 h-2 rounded-full bg-[#E84A27]" /> In Use
                  </span>
                </div>

                <div className="flex items-center gap-1.5 pointer-events-auto">
                  <button
                    type="button"
                    onClick={() => setPinsVisible((v) => !v)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border-2 border-[#0B132B] shadow-[2px_2px_0px_#0B132B] transition cursor-pointer whitespace-nowrap ${
                      pinsVisible
                        ? "bg-[#E84A27] text-white"
                        : "bg-white text-[#0B132B] hover:bg-[#FAFAFA]"
                    }`}
                  >
                    Pins 1–15
                  </button>
                  <button
                    type="button"
                    onClick={() => setOutlinesVisible((v) => !v)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border-2 border-[#0B132B] shadow-[2px_2px_0px_#0B132B] transition cursor-pointer whitespace-nowrap ${
                      outlinesVisible
                        ? "bg-[#E84A27] text-white"
                        : "bg-white text-[#0B132B] hover:bg-[#FAFAFA]"
                    }`}
                  >
                    Outlines
                  </button>
                  <button
                    type="button"
                    onClick={() => setAutoRotate((v) => !v)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border-2 border-[#0B132B] shadow-[2px_2px_0px_#0B132B] transition cursor-pointer whitespace-nowrap ${
                      autoRotate
                        ? "bg-[#E84A27] text-white"
                        : "bg-white text-[#0B132B] hover:bg-[#FAFAFA]"
                    }`}
                  >
                    Auto-Rotate
                  </button>
                </div>
              </div>

              {/* Bottom Camera Presets Dock (slim 1px border) */}
              <nav
                aria-label="Camera presets"
                className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 max-w-[94%] pointer-events-auto"
              >
                <div className="bg-white/95 backdrop-blur-xs border border-[#CBD5E1] shadow-sm rounded-lg p-1 flex items-center gap-1 overflow-x-auto no-scrollbar">
                  {PRESET_LIST.map((preset) => {
                    const active = activePreset === preset.key;
                    return (
                      <button
                        key={preset.key}
                        type="button"
                        onClick={() => presetFnRef.current?.(preset.key)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-bold whitespace-nowrap transition cursor-pointer ${
                          active
                            ? "bg-[#E84A27] text-white"
                            : "text-[#0B132B] hover:bg-[#F1F5F9]"
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </nav>
            </div>

            {/* Live Geospatial Feed Sidebar (15 Blocks) */}
            <aside className="lg:col-span-4 h-[380px] lg:h-[640px] bg-white border-2 border-[#0B132B] shadow-[5px_5px_0px_#0B132B] rounded-xl flex flex-col overflow-hidden">
              <div className="px-4 py-3 bg-[#0B132B] text-white flex items-center justify-between">
                <div>
                  <p className="font-mono text-[10.5px] uppercase tracking-wider text-[#CCFBF1]">
                    Campus blocks
                  </p>
                  <h3 className="text-[14px] font-bold">15 Mapped Campus Blocks</h3>
                </div>
                <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-white/15">
                  IITH
                </span>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-[#E2E8F0]">
                {CAMPUS_GEO_FEED.map((block: GeoFeedBlock) => {
                  const badgeCls =
                    block.status === "free"
                      ? "bg-[#CCFBF1] text-[#0F766E] border-[#0F766E]/25"
                      : block.status === "held"
                        ? "bg-[#FEF3C7] text-[#D97706] border-[#D97706]/25"
                        : block.status === "inuse"
                          ? "bg-[#E2E8F0] text-[#334155] border-[#334155]/25"
                          : "bg-[#F1F5F9] text-[#64748B] border-[#CBD5E1]";
                  const badgeLabel =
                    block.status === "free"
                      ? "FREE"
                      : block.status === "held"
                        ? "HELD"
                        : block.status === "inuse"
                          ? "IN USE"
                          : "LANDMARK";

                  return (
                    <button
                      key={block.num}
                      type="button"
                      onClick={() => focusBlockRef.current?.(block.slug)}
                      className="w-full px-4 py-2.5 text-left hover:bg-[#FAFAFA] transition-colors flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-6 h-6 rounded-full bg-[#0B132B] text-white text-[10.5px] font-bold inline-flex items-center justify-center shrink-0">
                          {block.num}
                        </span>
                        <div className="min-w-0">
                          <p className="text-[13px] font-bold text-[#0B132B] truncate">
                            {block.name}
                          </p>
                          <p className="text-[11px] text-[#475569] truncate">{block.zone}</p>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded border text-[10px] font-bold shrink-0 ${badgeCls}`}
                      >
                        {badgeLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </aside>
          </div>
        </div>
      </section>

      {/* Quick-Stats Strip */}
      <section aria-label="Key platform metrics" className="w-full bg-white border-y border-[#E2E8F0]">
        <div className="max-w-[1280px] mx-auto grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#E2E8F0]">
          <div className="px-6 py-5">
            <p className="text-2xl sm:text-3xl font-black tabular text-[#0B132B]">15</p>
            <p className="text-[12.5px] font-semibold text-[#475569] mt-0.5">
              Mapped IITH Campus Blocks
            </p>
          </div>
          <div className="px-6 py-5">
            <p className="text-2xl sm:text-3xl font-black tabular text-[#0B132B]">20 min</p>
            <p className="text-[12.5px] font-semibold text-[#475569] mt-0.5">
              Strict Key Pickup Window
            </p>
          </div>
          <div className="px-6 py-5">
            <p className="text-2xl sm:text-3xl font-black tabular text-[#0B132B]">3 Strikes</p>
            <p className="text-[12.5px] font-semibold text-[#475569] mt-0.5">
              Rolling 30-Day Accountability
            </p>
          </div>
          <div className="px-6 py-5">
            <p className="text-2xl sm:text-3xl font-black tabular text-[#E84A27]">0</p>
            <p className="text-[12.5px] font-semibold text-[#475569] mt-0.5">
              Paper Registers or WhatsApp Chains
            </p>
          </div>
        </div>
      </section>

      {/* SECTION 02 // DOOR QR ACCESS — Printable Door Plate Preview */}
      <section className="w-full bg-[#FAFAFA] py-16 px-4 sm:px-6 border-b border-[#E2E8F0]">
        <div className="max-w-[1280px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          {/* Left Column: Architectural Door Plaque Mockup */}
          <div className="lg:col-span-5 flex justify-center">
            <div className="w-full max-w-[340px] bg-white border-2 border-[#0B132B] shadow-[8px_8px_0px_#0B132B] rounded-xl p-6 text-center">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
                <span className="font-mono text-[10.5px] font-bold uppercase tracking-widest text-[#475569]">
                  BLOCK B · FIRST FLOOR
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#CCFBF1] text-[#0F766E] border border-[#0F766E]/25 text-[10.5px] font-bold">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#0F766E]" />
                  FREE
                </span>
              </div>

              <h3 className="mt-4 text-3xl font-black tracking-tight text-[#0B132B]">
                LH-3
              </h3>
              <p className="text-[12px] font-medium text-[#475569] mt-0.5">
                60 Seats · Projector &amp; AV Ready
              </p>

              {/* Sharp Architectural SVG QR Code */}
              <div className="mt-5 inline-block p-3 bg-white border-2 border-[#0B132B] rounded-lg">
                <svg
                  viewBox="0 0 21 21"
                  className="w-40 h-40"
                  role="img"
                  aria-label="Sample Door QR code for LH-3"
                >
                  <rect width="21" height="21" fill="#FFFFFF" />
                  {/* Top-left finder */}
                  <rect x="0" y="0" width="7" height="7" fill="#0B132B" />
                  <rect x="1" y="1" width="5" height="5" fill="#FFFFFF" />
                  <rect x="2" y="2" width="3" height="3" fill="#0B132B" />
                  {/* Top-right finder */}
                  <rect x="14" y="0" width="7" height="7" fill="#0B132B" />
                  <rect x="15" y="1" width="5" height="5" fill="#FFFFFF" />
                  <rect x="16" y="2" width="3" height="3" fill="#0B132B" />
                  {/* Bottom-left finder */}
                  <rect x="0" y="14" width="7" height="7" fill="#0B132B" />
                  <rect x="1" y="15" width="5" height="5" fill="#FFFFFF" />
                  <rect x="2" y="16" width="3" height="3" fill="#0B132B" />
                  {/* Data matrix modules */}
                  <rect x="9" y="1" width="1" height="1" fill="#0B132B" />
                  <rect x="11" y="1" width="2" height="1" fill="#0B132B" />
                  <rect x="8" y="3" width="2" height="1" fill="#0B132B" />
                  <rect x="11" y="4" width="1" height="2" fill="#0B132B" />
                  <rect x="9" y="6" width="3" height="1" fill="#0B132B" />
                  <rect x="1" y="9" width="2" height="1" fill="#0B132B" />
                  <rect x="4" y="9" width="3" height="1" fill="#0B132B" />
                  <rect x="8" y="8" width="2" height="2" fill="#E84A27" />
                  <rect x="11" y="9" width="2" height="1" fill="#0B132B" />
                  <rect x="15" y="9" width="3" height="1" fill="#0B132B" />
                  <rect x="2" y="11" width="2" height="1" fill="#0B132B" />
                  <rect x="6" y="11" width="2" height="1" fill="#0B132B" />
                  <rect x="10" y="11" width="2" height="2" fill="#0B132B" />
                  <rect x="14" y="11" width="2" height="1" fill="#0B132B" />
                  <rect x="18" y="11" width="2" height="1" fill="#0B132B" />
                  <rect x="9" y="14" width="2" height="1" fill="#0B132B" />
                  <rect x="12" y="14" width="2" height="2" fill="#0B132B" />
                  <rect x="16" y="14" width="2" height="1" fill="#0B132B" />
                  <rect x="9" y="17" width="3" height="1" fill="#0B132B" />
                  <rect x="14" y="17" width="2" height="2" fill="#0B132B" />
                  <rect x="18" y="17" width="2" height="1" fill="#0B132B" />
                  <rect x="10" y="19" width="2" height="1" fill="#0B132B" />
                  <rect x="16" y="19" width="3" height="1" fill="#0B132B" />
                </svg>
              </div>

              <p className="mt-4 text-[11.5px] font-medium text-[#475569] leading-snug">
                Scan to check live status or request on Dvara — no app install required.
              </p>
            </div>
          </div>

          {/* Right Column: Door QR Explanation */}
          <div className="lg:col-span-7">
            <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#E84A27]">
              02 // Door QR Access
            </p>
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#0B132B] mt-1">
              Scan the door. See if it&rsquo;s free.
            </h2>
            <p className="mt-3 text-[16px] text-[#475569] leading-relaxed max-w-xl">
              Print one permanent QR plaque per building or classroom. Students standing in the hallway can scan to verify live availability and submit a conflict-free request in seconds.
            </p>

            <div className="mt-7 space-y-4">
              <div className="p-4 rounded-xl border border-[#E2E8F0] bg-white flex items-start gap-3.5">
                <span className="w-7 h-7 rounded bg-[#CCFBF1] text-[#0F766E] font-mono text-[12px] font-bold inline-flex items-center justify-center shrink-0">
                  01
                </span>
                <div>
                  <h3 className="text-[15px] font-bold text-[#0B132B]">Built for walk-ins</h3>
                  <p className="text-[13.5px] text-[#475569] mt-0.5">
                    Any student can scan the door QR and instantly see if the room is FREE or IN USE.
                  </p>
                </div>
              </div>

              <div className="p-4 rounded-xl border border-[#E2E8F0] bg-white flex items-start gap-3.5">
                <span className="w-7 h-7 rounded bg-[#FEF3C7] text-[#D97706] font-mono text-[12px] font-bold inline-flex items-center justify-center shrink-0">
                  02
                </span>
                <div>
                  <h3 className="text-[15px] font-bold text-[#0B132B]">Zero double-booking</h3>
                  <p className="text-[13.5px] text-[#475569] mt-0.5">
                    Tapping &ldquo;Request Room&rdquo; locks the slot directly against the database.
                  </p>
                </div>
              </div>

              <div className="p-4 rounded-xl border border-[#E2E8F0] bg-white flex items-start gap-3.5">
                <span className="w-7 h-7 rounded bg-[#0B132B] text-white font-mono text-[12px] font-bold inline-flex items-center justify-center shrink-0">
                  03
                </span>
                <div>
                  <h3 className="text-[15px] font-bold text-[#0B132B]">Print once per room</h3>
                  <p className="text-[13.5px] text-[#475569] mt-0.5">
                    Every block and classroom gets its own permanent URL (<code className="font-mono text-[#0B132B]">/place/[id]</code> and <code className="font-mono text-[#0B132B]">/room/[id]</code>).
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Before vs. After Dvara Comparison Strip */}
      <section className="w-full bg-white py-14 px-4 sm:px-6 border-b border-[#E2E8F0]">
        <div className="max-w-[1280px] mx-auto">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="p-6 sm:p-7 rounded-xl border-2 border-[#E2E8F0] bg-[#FAFAFA]">
              <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#475569]">
                Before Dvara
              </p>
              <h3 className="mt-1.5 text-xl font-bold text-[#0B132B]">
                Old Campus Workflow (WhatsApp &amp; Forms)
              </h3>
              <ul className="mt-4 space-y-2.5 text-[14px] text-[#475569]">
                <li className="flex items-start gap-2.5">
                  <span className="text-[#E84A27] font-bold">&times;</span>
                  <span>Unclear room availability across clubs and departments</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="text-[#E84A27] font-bold">&times;</span>
                  <span>Double-booked slots discovered only at the classroom door</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="text-[#E84A27] font-bold">&times;</span>
                  <span>Chasing faculty manually for signatures and email approvals</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="text-[#E84A27] font-bold">&times;</span>
                  <span>Lost paper key logs with zero accountability on room condition</span>
                </li>
              </ul>
            </div>

            <div className="p-6 sm:p-7 rounded-xl border-2 border-[#0B132B] bg-[#0B132B] text-white shadow-[5px_5px_0px_#E84A27]">
              <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#CCFBF1]">
                After Dvara
              </p>
              <h3 className="mt-1.5 text-xl font-bold text-white">
                With Dvara
              </h3>
              <ul className="mt-4 space-y-2.5 text-[14px] text-white/85">
                <li className="flex items-start gap-2.5">
                  <span className="text-[#CCFBF1] font-bold">&#10003;</span>
                  <span>Live 3D map + Door QR status visible from any phone</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="text-[#CCFBF1] font-bold">&#10003;</span>
                  <span>Database refuses double-bookings</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="text-[#CCFBF1] font-bold">&#10003;</span>
                  <span>6-digit Security Desk handover with timed pickup window</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="text-[#CCFBF1] font-bold">&#10003;</span>
                  <span>Logged return &amp; cleanliness check with automated strike rules</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 3: 03 // How Dvara Works (#how-it-works) */}
      <section id="how-it-works" className="w-full bg-[#FAFAFA] py-14 px-4 sm:px-6 border-b border-[#E2E8F0]">
        <div className="max-w-[1280px] mx-auto">
          <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#E84A27]">
            03 // How Dvara Works
          </p>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0B132B] mt-1">
            Four-Stage Room &amp; Key Custody Flow
          </h2>

          <div className="mt-7 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                step: "01",
                title: "Request",
                desc: "Select a campus building and time slot. Conflicting requests are blocked automatically.",
              },
              {
                step: "02",
                title: "Faculty Approval",
                desc: "Named faculty approves via a signed link—no WhatsApp follow-ups or paper forms needed.",
              },
              {
                step: "03",
                title: "6-Digit Key Handover",
                desc: "Approval issues a 6-digit code verified at the Security Desk before handing over the physical key.",
              },
              {
                step: "04",
                title: "Return & Cleanliness Check",
                desc: "Security logs key return as Fine, Not cleaned, or Damaged to keep shared spaces ready.",
              },
            ].map((item) => (
              <div
                key={item.step}
                className="p-5 rounded-xl border-2 border-[#0B132B] bg-white shadow-[3px_3px_0px_#0B132B]"
              >
                <span className="font-mono text-[12px] font-bold px-2 py-0.5 rounded bg-[#0B132B] text-white">
                  STEP {item.step}
                </span>
                <h3 className="mt-3 text-[17px] font-bold text-[#0B132B]">{item.title}</h3>
                <p className="mt-1.5 text-[13.5px] text-[#475569] leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 4: 04 // Fair-Use Rules (#rules) */}
      <section id="rules" className="w-full bg-white py-14 px-4 sm:px-6 border-b border-[#E2E8F0]">
        <div className="max-w-[1280px] mx-auto">
          <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#E84A27]">
            04 // Fair-Use Rules
          </p>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0B132B] mt-1">
            Campus Room &amp; Key Accountability
          </h2>

          <div className="mt-7 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-6 rounded-xl border-2 border-[#0B132B] bg-[#FAFAFA] shadow-[4px_4px_0px_#0B132B]">
              <span className="font-mono text-[11px] font-bold px-2.5 py-1 rounded bg-[#FEF3C7] text-[#D97706]">
                20-MIN PICKUP WINDOW
              </span>
              <h3 className="mt-3 text-[17px] font-bold text-[#0B132B]">On-Time Key Collection</h3>
              <p className="mt-1.5 text-[13.5px] text-[#475569] leading-relaxed">
                Keys must be collected within 20 minutes of booking start. Unclaimed slots are automatically released as a no-show.
              </p>
            </div>

            <div className="p-6 rounded-xl border-2 border-[#0B132B] bg-[#FAFAFA] shadow-[4px_4px_0px_#0B132B]">
              <span className="font-mono text-[11px] font-bold px-2.5 py-1 rounded bg-[#E2E8F0] text-[#334155]">
                3 STRIKES = 7-DAY BAN
              </span>
              <h3 className="mt-3 text-[17px] font-bold text-[#0B132B]">Rolling 30-Day Strikes</h3>
              <p className="mt-1.5 text-[13.5px] text-[#475569] leading-relaxed">
                Three uncleared strikes from no-shows, uncleaned rooms, or damages pause new booking requests for 7 days.
              </p>
            </div>

            <div className="p-6 rounded-xl border-2 border-[#0B132B] bg-[#FAFAFA] shadow-[4px_4px_0px_#0B132B]">
              <span className="font-mono text-[11px] font-bold px-2.5 py-1 rounded bg-[#CCFBF1] text-[#0F766E]">
                MAX 2 OPEN REQUESTS
              </span>
              <h3 className="mt-3 text-[17px] font-bold text-[#0B132B]">Fair Slot Access</h3>
              <p className="mt-1.5 text-[13.5px] text-[#475569] leading-relaxed">
                Each student can hold at most 2 active requests at a time so lecture halls remain accessible across clubs and events.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Institutional Footer */}
      <footer className="border-t-4 border-[#E84A27] bg-[#0B132B] text-white">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-12">
          <div className="grid gap-10 md:grid-cols-3 md:items-start">
            {/* Left: Brand */}
            <div>
              <div className="flex flex-col items-start gap-1.5">
                <img
                  src="/dvara-logo-light.png"
                  alt="Dvara"
                  className="h-9 w-auto object-contain"
                />
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">
                  ROOM &amp; KEY CUSTODY
                </p>
              </div>
              <p className="mt-4 max-w-xs text-sm leading-relaxed text-slate-300">
                Every campus room, tracked to the key. Built for IIT Hyderabad to replace WhatsApp scheduling and paper registers.
              </p>
            </div>

            {/* Center: Platform Links */}
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-400">
                PLATFORM
              </p>
              <ul className="mt-4 space-y-2.5 text-sm text-slate-200">
                <li>
                  <Link href="/#campus-map" className="transition hover:text-[#E84A27]">
                    Campus Map
                  </Link>
                </li>
                <li>
                  <Link href="/rooms" className="transition hover:text-[#E84A27]">
                    Room Register
                  </Link>
                </li>
                <li>
                  <Link href="/#how-it-works" className="transition hover:text-[#E84A27]">
                    How It Works
                  </Link>
                </li>
                <li>
                  <Link href="/#rules" className="transition hover:text-[#E84A27]">
                    Rules
                  </Link>
                </li>
              </ul>
            </div>

            {/* Right: Campus Operations & CTA */}
            <div className="md:text-right">
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-400">
                CAMPUS OPERATIONS
              </p>
              <p className="mt-3 text-sm text-slate-300">
                7 bookable rooms: <span className="font-mono font-semibold text-white">LH-1–LH-6, Seminar Hall</span>
              </p>
              <Link
                href="/login"
                className="mt-5 inline-flex items-center gap-2 rounded-md bg-[#E84A27] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#CF3D1D]"
              >
                <span>Portal Login</span>
                <span aria-hidden="true">&rarr;</span>
              </Link>
            </div>
          </div>

          {/* Bottom Strip */}
          <div className="mt-10 flex flex-col gap-3 border-t border-white/10 pt-6 text-xs text-slate-400 sm:flex-row sm:items-center sm:justify-between">
            <p>IIT Hyderabad · Kandi Campus</p>
            <p className="font-mono uppercase tracking-wider">
              HACKATHON PROTOTYPE · DEMO ACCOUNTS AVAILABLE ON LOGIN
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
