import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ChevronDown,
  ChevronUp,
  Columns2,
  FilePlus2,
  RotateCcw,
  Save,
} from 'lucide-react';
import { formatINR, unitLabel, type ProductItem, type RoomDesignItem } from '../types';
import { createSurfaceTexture } from '../lib/roomTextures';

interface RoomDesigner3DProps {
  products: ProductItem[];
  savedDesigns: RoomDesignItem[];
  initialFloorProductId?: number | null;
  onSaveDesign: (payload: {
    title: string;
    roomType: string;
    lengthFt: number;
    widthFt: number;
    heightFt: number;
    openingsSqft: number;
    floorProductId: number | null;
    wallProductId: number | null;
    counterProductId: number | null;
    panelProductId: number | null;
    lightingPreset: string;
    wastagePercent: number;
    estimatedTotal: number;
  }) => Promise<void>;
  onAddItemsToQuote: (items: Array<{ product: ProductItem; quantity: number }>) => void;
}

const ROOM_TYPES = [
  'Living Room',
  'Bedroom',
  'Kitchen',
  'Bathroom',
  'Dining Room',
  'Balcony',
  'Office',
  'Custom Room',
];

const LIGHTING_PRESETS = [
  { id: 'daylight', label: 'Daylight', bg: '#EBE6DE', keyColor: 0xfff8ee, keyInt: 2.1, hemiSky: 0xdce6f2, hemiGnd: 0x8f7d68, hemiInt: 0.95, exposure: 1.05 },
  { id: 'golden_hour', label: 'Golden Hour', bg: '#E3D5C3', keyColor: 0xffd199, keyInt: 2.4, hemiSky: 0xffe4c4, hemiGnd: 0x6e553f, hemiInt: 0.85, exposure: 1.08 },
  { id: 'evening', label: 'Evening Warm', bg: '#2C2824', keyColor: 0xffc688, keyInt: 1.5, hemiSky: 0x6b7182, hemiGnd: 0x3b3128, hemiInt: 0.65, exposure: 0.98 },
];

const FT_TO_M = 0.3048;

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function buildFurnitureGroup(
  roomType: string,
  roomW: number,
  roomL: number,
  counterMat: THREE.MeshStandardMaterial,
  panelMat: THREE.MeshStandardMaterial,
): THREE.Group {
  const group = new THREE.Group();
  const oakMat = new THREE.MeshStandardMaterial({ color: 0x9c7a56, roughness: 0.65, metalness: 0.02 });
  const linenMat = new THREE.MeshStandardMaterial({ color: 0xe6dfd5, roughness: 0.88, metalness: 0.0 });
  const bronzeMat = new THREE.MeshStandardMaterial({ color: 0x8c6a4a, roughness: 0.28, metalness: 0.85 });
  const ceramicMat = new THREE.MeshStandardMaterial({ color: 0xf0ece5, roughness: 0.22, metalness: 0.04 });
  const rugMat = new THREE.MeshStandardMaterial({ color: 0xd5cbbd, roughness: 0.94, metalness: 0.0 });

  const addBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    cast = true,
  ) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = cast;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };

  if (roomType === 'Kitchen') {
    // Back counter run + cabinet base
    const baseDepth = 0.65;
    addBox(roomW * 0.78, 0.85, baseDepth, 0, 0.425, -roomL / 2 + baseDepth / 2 + 0.06, oakMat);
    addBox(roomW * 0.8, 0.06, baseDepth + 0.04, 0, 0.88, -roomL / 2 + baseDepth / 2 + 0.06, counterMat);

    // Kitchen island
    const islandW = Math.min(2.3, roomW * 0.52);
    const islandD = 0.95;
    addBox(islandW, 0.86, islandD, 0, 0.43, 0.25, panelMat);
    addBox(islandW + 0.14, 0.07, islandD + 0.14, 0, 0.895, 0.25, counterMat);

    // Brushed bronze arched faucet
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.34, 16), bronzeMat);
    neck.position.set(-0.35, 1.09, 0.25);
    group.add(neck);
    const spout = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.018, 12, 20, Math.PI), bronzeMat);
    spout.position.set(-0.26, 1.26, 0.25);
    group.add(spout);

    // Linear pendant bar
    addBox(islandW * 0.75, 0.035, 0.08, 0, 2.22, 0.25, bronzeMat, false);
    const rodL = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.9, 8), bronzeMat);
    rodL.position.set(-islandW * 0.25, 2.68, 0.25);
    const rodR = rodL.clone();
    rodR.position.x = islandW * 0.25;
    group.add(rodL, rodR);
  } else if (roomType === 'Bathroom') {
    // Floating travertine/granite vanity counter
    const vanityW = Math.min(1.75, roomW * 0.48);
    addBox(vanityW, 0.16, 0.58, 0, 0.82, -roomL / 2 + 0.35, counterMat);
    addBox(vanityW * 0.92, 0.34, 0.5, 0, 0.57, -roomL / 2 + 0.34, panelMat);

    // Sculptural ceramic vessel basin
    const basinOuter = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.18, 0.16, 28),
      ceramicMat,
    );
    basinOuter.position.set(0, 0.98, -roomL / 2 + 0.38);
    basinOuter.castShadow = true;
    group.add(basinOuter);

    // Wall-mounted bronze mixer tap
    const tapPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.2, 12), bronzeMat);
    tapPipe.rotation.x = Math.PI / 2;
    tapPipe.position.set(0, 1.16, -roomL / 2 + 0.16);
    group.add(tapPipe);

    // Round bronze-framed mirror
    const mirrorFrame = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.022, 14, 40), bronzeMat);
    mirrorFrame.position.set(0, 1.72, -roomL / 2 + 0.08);
    group.add(mirrorFrame);
    const mirrorGlass = new THREE.Mesh(
      new THREE.CircleGeometry(0.41, 40),
      new THREE.MeshStandardMaterial({ color: 0xe6e8eb, roughness: 0.06, metalness: 0.92 }),
    );
    mirrorGlass.position.set(0, 1.72, -roomL / 2 + 0.075);
    group.add(mirrorGlass);
  } else if (roomType === 'Bedroom') {
    // Low architectural oak bed frame
    addBox(1.9, 0.26, 2.1, 0, 0.13, -roomL / 2 + 1.25, oakMat);
    addBox(1.76, 0.24, 1.96, 0, 0.38, -roomL / 2 + 1.24, linenMat);
    // Pillows
    addBox(0.68, 0.14, 0.42, -0.42, 0.56, -roomL / 2 + 0.55, ceramicMat);
    addBox(0.68, 0.14, 0.42, 0.42, 0.56, -roomL / 2 + 0.55, ceramicMat);
    // Headboard feature panel
    addBox(2.8, 1.35, 0.08, 0, 0.675, -roomL / 2 + 0.08, panelMat);
    // Side tables
    addBox(0.46, 0.48, 0.42, -1.25, 0.24, -roomL / 2 + 0.42, counterMat);
    addBox(0.46, 0.48, 0.42, 1.25, 0.24, -roomL / 2 + 0.42, counterMat);
  } else {
    // Living / Dining / Office / Balcony / Custom lounge vignette
    // Woven area rug (offset slightly in Y to prevent z-fighting)
    addBox(Math.min(3.1, roomW * 0.62), 0.024, Math.min(2.2, roomL * 0.52), 0, 0.012, 0.15, rugMat, false);

    // Low-profile architectural linen sofa
    addBox(2.35, 0.36, 0.92, 0, 0.22, -roomL / 2 + 0.95, linenMat);
    addBox(2.35, 0.42, 0.22, 0, 0.61, -roomL / 2 + 0.6, linenMat);
    addBox(0.22, 0.34, 0.92, -1.07, 0.52, -roomL / 2 + 0.95, linenMat);
    addBox(0.22, 0.34, 0.92, 1.07, 0.52, -roomL / 2 + 0.95, linenMat);

    // Stone plinth coffee table (uses counter material!)
    addBox(0.85, 0.32, 0.52, 0, 0.18, 0.25, counterMat);
    addBox(1.32, 0.06, 0.78, 0, 0.37, 0.25, counterMat);

    // Sculptural ceramic vase accent
    const vase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.095, 0.26, 20),
      ceramicMat,
    );
    vase.position.set(0.28, 0.53, 0.24);
    vase.castShadow = true;
    group.add(vase);

    // Brushed bronze floor lamp
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.03, 24), bronzeMat);
    base.position.set(-1.55, 0.015, -roomL / 2 + 0.85);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 1.65, 12), bronzeMat);
    pole.position.set(-1.55, 0.85, -roomL / 2 + 0.85);
    const shade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.24, 0.26, 24, 1, true),
      linenMat,
    );
    shade.material.side = THREE.DoubleSide;
    shade.position.set(-1.55, 1.62, -roomL / 2 + 0.85);
    group.add(base, pole, shade);
  }

  return group;
}

export const RoomDesigner3D: React.FC<RoomDesigner3DProps> = ({
  products,
  savedDesigns,
  initialFloorProductId,
  onSaveDesign,
  onAddItemsToQuote,
}) => {
  const floorOptions = useMemo(
    () => products.filter((p) => ['Marbles', 'Tiles', 'Granites'].includes(p.category)),
    [products],
  );
  const wallOptions = useMemo(
    () => products.filter((p) => ['Tiles', 'Marbles', 'Kitchen', 'Decorative'].includes(p.category)),
    [products],
  );
  const counterOptions = useMemo(
    () => products.filter((p) => ['Granites', 'Marbles', 'Sanitaryware'].includes(p.category)),
    [products],
  );
  const panelOptions = useMemo(
    () => products.filter((p) => ['Decorative', 'Tiles', 'Marbles'].includes(p.category)),
    [products],
  );

  const [roomType, setRoomType] = useState<string>('Living Room');
  const [lengthFt, setLengthFt] = useState<number>(16);
  const [widthFt, setWidthFt] = useState<number>(13);
  const [heightFt, setHeightFt] = useState<number>(10);
  const [openingsSqft, setOpeningsSqft] = useState<number>(40);
  const [wastagePct, setWastagePct] = useState<number>(10);
  const [lightingId, setLightingId] = useState<string>('daylight');

  const [floorProdId, setFloorProdId] = useState<number | null>(
    initialFloorProductId ?? floorOptions[0]?.id ?? null,
  );
  const [wallProdId, setWallProdId] = useState<number | null>(
    wallOptions.find((p) => p.code === 'TIL-FLW-05')?.id ?? wallOptions[0]?.id ?? null,
  );
  const [counterProdId, setCounterProdId] = useState<number | null>(
    counterOptions.find((p) => p.code === 'GRN-BLK-07')?.id ?? counterOptions[0]?.id ?? null,
  );
  const [panelProdId, setPanelProdId] = useState<number | null>(
    panelOptions.find((p) => p.code === 'DEC-PNL-12')?.id ?? panelOptions[0]?.id ?? null,
  );

  const [dockTab, setDockTab] = useState<'materials' | 'size' | 'lighting' | 'calculator'>('materials');
  const [dockOpen, setDockOpen] = useState(true);
  const [designTitle, setDesignTitle] = useState('My Calm Living Room');
  const [saving, setSaving] = useState(false);
  const [compareMode, setCompareMode] = useState(false);
  const [compareSnapshot, setCompareSnapshot] = useState<{
    label: string;
    floorName: string;
    wallName: string;
    counterName: string;
    total: number;
  } | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    if (initialFloorProductId) {
      setFloorProdId(initialFloorProductId);
    }
  }, [initialFloorProductId]);

  const floorProduct = products.find((p) => p.id === floorProdId) ?? floorOptions[0] ?? null;
  const wallProduct = products.find((p) => p.id === wallProdId) ?? wallOptions[0] ?? null;
  const counterProduct = products.find((p) => p.id === counterProdId) ?? counterOptions[0] ?? null;
  const panelProduct = products.find((p) => p.id === panelProdId) ?? panelOptions[0] ?? null;

  // Accurate Material Quantity Calculator
  const calc = useMemo(() => {
    const floorSqft = Math.max(10, lengthFt * widthFt);
    // Calculate 2 showcased back/side walls inside the 3D scene (full perimeter minus openings)
    const grossWallSqft = 2 * (lengthFt + widthFt) * heightFt;
    const netWallSqft = Math.max(0, grossWallSqft - openingsSqft);
    const factor = 1 + wastagePct / 100;

    const floorWithWaste = Math.ceil(floorSqft * factor);
    const wallWithWaste = Math.ceil(netWallSqft * factor);

    const floorBoxes = floorProduct
      ? floorProduct.unitType === 'sqft'
        ? floorWithWaste
        : Math.ceil(floorWithWaste / Math.max(1, floorProduct.boxCoverageSqft))
      : 0;
    const wallBoxes = wallProduct
      ? wallProduct.unitType === 'sqft'
        ? wallWithWaste
        : Math.ceil(wallWithWaste / Math.max(1, wallProduct.boxCoverageSqft))
      : 0;
    const panelCount = panelProduct ? Math.max(4, Math.ceil((widthFt * 0.45) / 0.5)) : 0;

    const floorCost = floorProduct ? floorBoxes * floorProduct.sellingPrice : 0;
    const wallCost = wallProduct ? wallBoxes * wallProduct.sellingPrice : 0;
    const panelCost = panelProduct ? panelCount * panelProduct.sellingPrice : 0;
    const productTotal = floorCost + wallCost + panelCost;
    const installEstimate = Math.round((floorSqft + netWallSqft * 0.6) * 45);
    const transportEstimate = productTotal > 0 ? 4500 : 0;

    return {
      floorSqft,
      netWallSqft,
      floorBoxes,
      wallBoxes,
      panelCount,
      floorCost,
      wallCost,
      panelCost,
      productTotal,
      installEstimate,
      transportEstimate,
      grandTotal: productTotal + installEstimate + transportEstimate,
    };
  }, [lengthFt, widthFt, heightFt, openingsSqft, wastagePct, floorProduct, wallProduct, panelProduct]);

  // Three.js Refs
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const roomGroupRef = useRef<THREE.Group | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const lightsRef = useRef<{
    key: THREE.DirectionalLight;
    hemi: THREE.HemisphereLight;
    rim: THREE.DirectionalLight;
  } | null>(null);
  const requestRenderRef = useRef<() => void>(() => {});
  const targetCamRef = useRef<{ pos: THREE.Vector3; look: THREE.Vector3 } | null>(null);

  // Initialize Three.js once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('3D preview requires WebGL, which is unavailable in this browser.');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.setSize(container.clientWidth || 800, container.clientHeight || 520);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#EBE6DE');
    scene.fog = new THREE.Fog('#EBE6DE', 14, 34);
    sceneRef.current = scene;

    // Studio environment reflection
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      42,
      (container.clientWidth || 800) / (container.clientHeight || 520),
      0.1,
      80,
    );
    camera.position.set(5.4, 3.8, 5.8);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.0, -0.3);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI / 2.02;
    controls.minDistance = 2.4;
    controls.maxDistance = 14;
    controls.update();
    controlsRef.current = controls;

    // Balanced 3-point warm/cool studio rig
    const hemi = new THREE.HemisphereLight(0xdce6f2, 0x8f7d68, 0.95);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff8ee, 2.1);
    key.position.set(6, 9, 6);
    key.castShadow = !isSoftwareGl;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -6;
    key.shadow.camera.right = 6;
    key.shadow.camera.top = 6;
    key.shadow.camera.bottom = -6;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.02;
    scene.add(key);

    const rim = new THREE.DirectionalLight(0xd9e4f5, 0.65);
    rim.position.set(-5, 4, -5);
    scene.add(rim);
    lightsRef.current = { key, hemi, rim };

    const roomGroup = new THREE.Group();
    scene.add(roomGroup);
    roomGroupRef.current = roomGroup;

    // On-demand render scheduler with software-WebGL afterDraw pacing
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || !gl.fenceSync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;

        // Smooth camera preset transition
        if (targetCamRef.current) {
          const t = targetCamRef.current;
          camera.position.lerp(t.pos, isSoftwareGl ? 1 : 0.14);
          controls.target.lerp(t.look, isSoftwareGl ? 1 : 0.14);
          if (camera.position.distanceTo(t.pos) < 0.03 && controls.target.distanceTo(t.look) < 0.03) {
            targetCamRef.current = null;
          } else {
            renderDirty = true;
          }
        }

        controls.update();
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    requestRenderRef.current = requestRender;
    controls.addEventListener('change', requestRender);
    controls.addEventListener('start', () => {
      targetCamRef.current = null;
    });

    const handleResize = () => {
      if (!container || disposed) return;
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 520;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    const ro = new ResizeObserver(handleResize);
    ro.observe(container);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('3D graphics paused. Please reload to restore the interactive view.');
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      controls.dispose();
      renderer.dispose();
    };
  }, []);

  // Rebuild room geometry and PBR materials whenever dimensions/products/lighting change
  useEffect(() => {
    const scene = sceneRef.current;
    const roomGroup = roomGroupRef.current;
    const renderer = rendererRef.current;
    const lights = lightsRef.current;
    if (!scene || !roomGroup || !renderer || !lights) return;

    // Update lighting preset
    const preset = LIGHTING_PRESETS.find((l) => l.id === lightingId) ?? LIGHTING_PRESETS[0];
    scene.background = new THREE.Color(preset.bg);
    scene.fog = new THREE.Fog(preset.bg, 14, 34);
    lights.key.color.setHex(preset.keyColor);
    lights.key.intensity = preset.keyInt;
    lights.hemi.color.setHex(preset.hemiSky);
    lights.hemi.groundColor.setHex(preset.hemiGnd);
    lights.hemi.intensity = preset.hemiInt;
    renderer.toneMappingExposure = preset.exposure;

    // Dispose old room children
    while (roomGroup.children.length > 0) {
      const child = roomGroup.children[0];
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((mat) => {
            const std = mat as THREE.MeshStandardMaterial;
            if (std.map) std.map.dispose();
            mat.dispose();
          });
        }
      });
      roomGroup.remove(child);
    }

    const roomW = THREE.MathUtils.clamp(lengthFt * FT_TO_M, 2.8, 7.5);
    const roomL = THREE.MathUtils.clamp(widthFt * FT_TO_M, 2.6, 6.8);
    const roomH = THREE.MathUtils.clamp(heightFt * FT_TO_M, 2.4, 4.2);
    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    const floorTex = createSurfaceTexture(
      floorProduct?.textureStyle ?? 'marble_calacatta',
      floorProduct?.swatchHex ?? '#EDE6DA',
      Math.max(2, Math.round(roomW / 1.1)),
      Math.max(2, Math.round(roomL / 1.1)),
      maxAniso,
    );
    const wallTex = createSurfaceTexture(
      wallProduct?.textureStyle ?? 'tile_travertine',
      wallProduct?.swatchHex ?? '#E2D8C7',
      Math.max(2, Math.round(roomW / 1.2)),
      Math.max(2, Math.round(roomH / 1.2)),
      maxAniso,
    );
    const counterTex = createSurfaceTexture(
      counterProduct?.textureStyle ?? 'granite_black_gold',
      counterProduct?.swatchHex ?? '#33312E',
      2,
      2,
      maxAniso,
    );
    const panelTex = createSurfaceTexture(
      panelProduct?.textureStyle ?? 'panel_fluted_walnut',
      panelProduct?.swatchHex ?? '#6F4E37',
      2,
      1,
      maxAniso,
    );

    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex.map,
      roughness: floorTex.roughness,
      metalness: floorTex.metalness,
    });
    const wallMat = new THREE.MeshStandardMaterial({
      map: wallTex.map,
      roughness: wallTex.roughness,
      metalness: wallTex.metalness,
    });
    const counterMat = new THREE.MeshStandardMaterial({
      map: counterTex.map,
      roughness: counterTex.roughness,
      metalness: counterTex.metalness,
    });
    const panelMat = new THREE.MeshStandardMaterial({
      map: panelTex.map,
      roughness: panelTex.roughness,
      metalness: panelTex.metalness,
    });
    const plinthMat = new THREE.MeshStandardMaterial({ color: 0xd8d0c3, roughness: 0.72, metalness: 0.02 });

    // Grounded architectural slab floor
    const floorSlab = new THREE.Mesh(new THREE.BoxGeometry(roomW + 0.16, 0.16, roomL + 0.16), plinthMat);
    floorSlab.position.set(0, -0.08, 0);
    floorSlab.receiveShadow = true;
    roomGroup.add(floorSlab);

    const floorSurface = new THREE.Mesh(new THREE.PlaneGeometry(roomW, roomL), floorMat);
    floorSurface.rotation.x = -Math.PI / 2;
    floorSurface.position.y = 0.002;
    floorSurface.receiveShadow = true;
    roomGroup.add(floorSurface);

    // Back wall
    const wallThick = 0.14;
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(roomW + wallThick * 2, roomH, wallThick), wallMat);
    backWall.position.set(0, roomH / 2, -roomL / 2 - wallThick / 2);
    backWall.receiveShadow = true;
    backWall.castShadow = true;
    roomGroup.add(backWall);

    // Left wall (open right/front for crisp architectural cutaway viewing)
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(wallThick, roomH, roomL + wallThick), wallMat);
    leftWall.position.set(-roomW / 2 - wallThick / 2, roomH / 2, 0);
    leftWall.receiveShadow = true;
    leftWall.castShadow = true;
    roomGroup.add(leftWall);

    // Decorative feature wall panel zone on back wall
    const featurePanel = new THREE.Mesh(
      new THREE.BoxGeometry(Math.min(2.1, roomW * 0.36), roomH * 0.88, 0.05),
      panelMat,
    );
    featurePanel.position.set(roomW * 0.22, roomH * 0.44, -roomL / 2 + 0.03);
    featurePanel.receiveShadow = true;
    featurePanel.castShadow = true;
    roomGroup.add(featurePanel);

    // Subtle sunlit window frame on left wall
    const windowFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, roomH * 0.62, Math.min(2.1, roomL * 0.48)),
      new THREE.MeshStandardMaterial({ color: 0x3b3530, roughness: 0.45, metalness: 0.4 }),
    );
    windowFrame.position.set(-roomW / 2 + 0.02, roomH * 0.48, 0.25);
    const windowPane = new THREE.Mesh(
      new THREE.PlaneGeometry(Math.min(1.94, roomL * 0.44), roomH * 0.56),
      new THREE.MeshBasicMaterial({
        color: lightingId === 'evening' ? 0x262d3d : lightingId === 'golden_hour' ? 0xffdfb0 : 0xedf4fb,
      }),
    );
    windowPane.rotation.y = Math.PI / 2;
    windowPane.position.set(-roomW / 2 + 0.055, roomH * 0.48, 0.25);
    roomGroup.add(windowFrame, windowPane);

    // Subtle baseboard skirting
    const skirtBack = new THREE.Mesh(new THREE.BoxGeometry(roomW, 0.09, 0.025), plinthMat);
    skirtBack.position.set(0, 0.045, -roomL / 2 + 0.012);
    const skirtLeft = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.09, roomL), plinthMat);
    skirtLeft.position.set(-roomW / 2 + 0.012, 0.045, 0);
    roomGroup.add(skirtBack, skirtLeft);

    // Grounded room furniture & fixtures
    const furniture = buildFurnitureGroup(roomType, roomW, roomL, counterMat, panelMat);
    roomGroup.add(furniture);

    requestRenderRef.current();
  }, [roomType, lengthFt, widthFt, heightFt, lightingId, floorProduct, wallProduct, counterProduct, panelProduct]);

  const setCameraPreset = (preset: 'overview' | 'eye' | 'top' | 'corner') => {
    const map = {
      overview: { pos: new THREE.Vector3(5.4, 3.8, 5.8), look: new THREE.Vector3(0, 1.0, -0.3) },
      eye: { pos: new THREE.Vector3(2.8, 1.55, 3.9), look: new THREE.Vector3(-0.2, 1.15, -1.0) },
      top: { pos: new THREE.Vector3(0.1, 7.6, 2.2), look: new THREE.Vector3(0, 0.1, -0.2) },
      corner: { pos: new THREE.Vector3(4.2, 2.2, -1.0), look: new THREE.Vector3(-0.5, 0.9, -0.6) },
    };
    targetCamRef.current = map[preset];
    requestRenderRef.current();
  };

  const handleSave = async () => {
    setSaving(true);
    setStatusMessage(null);
    try {
      await onSaveDesign({
        title: designTitle.trim() || `${roomType} Design`,
        roomType,
        lengthFt,
        widthFt,
        heightFt,
        openingsSqft,
        floorProductId: floorProduct?.id ?? null,
        wallProductId: wallProduct?.id ?? null,
        counterProductId: counterProduct?.id ?? null,
        panelProductId: panelProduct?.id ?? null,
        lightingPreset: lightingId,
        wastagePercent: wastagePct,
        estimatedTotal: calc.grandTotal,
      });
      setStatusMessage('Design saved to your account.');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Sign in to save your room design.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddToQuote = () => {
    const items: Array<{ product: ProductItem; quantity: number }> = [];
    if (floorProduct && calc.floorBoxes > 0) items.push({ product: floorProduct, quantity: calc.floorBoxes });
    if (wallProduct && calc.wallBoxes > 0) items.push({ product: wallProduct, quantity: calc.wallBoxes });
    if (panelProduct && calc.panelCount > 0) items.push({ product: panelProduct, quantity: calc.panelCount });
    if (items.length > 0) {
      onAddItemsToQuote(items);
      setStatusMessage('Room materials added to your Cart / Quotation list.');
    }
  };

  const captureForCompare = () => {
    setCompareSnapshot({
      label: `${roomType} (Snapshot)`,
      floorName: floorProduct?.name ?? '—',
      wallName: wallProduct?.name ?? '—',
      counterName: counterProduct?.name ?? '—',
      total: calc.grandTotal,
    });
    setCompareMode(true);
  };

  const loadSavedDesign = (d: RoomDesignItem) => {
    setRoomType(d.roomType);
    setLengthFt(Number(d.lengthFt));
    setWidthFt(Number(d.widthFt));
    setHeightFt(Number(d.heightFt));
    setOpeningsSqft(Number(d.openingsSqft));
    setFloorProdId(d.floorProductId);
    setWallProdId(d.wallProductId);
    setCounterProdId(d.counterProductId);
    setPanelProdId(d.panelProductId);
    setLightingId(d.lightingPreset || 'daylight');
    setWastagePct(Number(d.wastagePercent || 10));
    setDesignTitle(d.title);
    setStatusMessage(`Loaded "${d.title}".`);
  };

  return (
    <section className="space-y-6">
      {/* Compact top room bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display-serif text-3xl md:text-4xl font-semibold text-[#1F1D1A]">
            3D Room Designer
          </h1>
          <p className="mt-1 text-sm text-[#665F57]">
            Drag to rotate, scroll to zoom, and apply real showroom slabs and tiles live.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={captureForCompare}
            className="inline-flex items-center gap-2 rounded-lg border border-[#E4DDD2] bg-white px-3.5 py-2 text-xs font-medium text-[#1F1D1A] hover:border-[#8C6A4A] transition-colors cursor-pointer"
          >
            <Columns2 className="h-3.5 w-3.5" />
            Compare Design
          </button>
          <button
            type="button"
            onClick={handleAddToQuote}
            className="inline-flex items-center gap-2 rounded-lg border border-[#E4DDD2] bg-white px-3.5 py-2 text-xs font-medium text-[#1F1D1A] hover:border-[#8C6A4A] transition-colors cursor-pointer"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
            Add to Quotation
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-[#8C6A4A] px-4 py-2 text-xs font-medium text-white hover:bg-[#73553A] transition-colors disabled:opacity-60 cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Saving...' : 'Save Design'}
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className="rounded-lg border border-[#E4DDD2] bg-white px-4 py-2.5 text-sm text-[#1F1D1A]">
          {statusMessage}
        </div>
      )}

      {/* Room type selector strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {ROOM_TYPES.map((rt) => (
          <button
            key={rt}
            type="button"
            onClick={() => setRoomType(rt)}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              roomType === rt
                ? 'bg-[#1F1D1A] text-white'
                : 'bg-white border border-[#E4DDD2] text-[#665F57] hover:text-[#1F1D1A]'
            }`}
          >
            {rt}
          </button>
        ))}
      </div>

      {/* Main 3D Viewport with Unified Collapsible Bottom Dock */}
      <div className="relative h-[620px] w-full overflow-hidden rounded-xl border border-[#E4DDD2] bg-[#EBE6DE]">
        {webglError ? (
          <div className="flex h-full w-full flex-col items-center justify-center p-8 text-center">
            <p className="font-display-serif text-2xl text-[#1F1D1A]">Interactive 3D View Unavailable</p>
            <p className="mt-2 text-sm text-[#665F57] max-w-md">{webglError}</p>
          </div>
        ) : (
          <div ref={mountRef} className="h-full w-full cursor-grab active:cursor-grabbing" />
        )}

        {/* Minimal Top-Left Viewport Info (no blur over WebGL!) */}
        <div className="pointer-events-none absolute top-4 left-4 rounded-lg bg-[#FFFFFF]/92 border border-[#E4DDD2] px-3.5 py-2 text-xs text-[#1F1D1A]">
          <span className="font-semibold">{roomType}</span>
          <span className="mx-2 text-[#665F57]">·</span>
          <span className="tabular-nums text-[#665F57]">
            {lengthFt} × {widthFt} × {heightFt} ft ({calc.floorSqft} sq. ft.)
          </span>
        </div>

        {/* Minimal Top-Right Camera Angle Buttons */}
        <div className="absolute top-4 right-4 flex items-center gap-1 rounded-lg bg-[#FFFFFF]/92 border border-[#E4DDD2] p-1">
          {(
            [
              ['overview', 'Overview'],
              ['eye', 'Eye Level'],
              ['top', 'Top'],
              ['corner', 'Corner'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setCameraPreset(id)}
              className="px-2.5 py-1 text-[11px] font-medium rounded-md text-[#1F1D1A] hover:bg-[#EFEAE1] transition-colors whitespace-nowrap cursor-pointer"
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setCameraPreset('overview')}
            title="Reset Camera"
            className="p-1 rounded-md text-[#665F57] hover:bg-[#EFEAE1] cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Unified Bottom Control Dock */}
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 w-[min(920px,95%)]">
          <div className="flex justify-center mb-1.5">
            <button
              type="button"
              onClick={() => setDockOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#FFFFFF]/95 border border-[#E4DDD2] px-3 py-1 text-[11px] font-medium text-[#1F1D1A] shadow-sm hover:bg-[#F7F4EF] cursor-pointer"
            >
              {dockOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
              {dockOpen ? 'Hide Controls' : 'Show Controls'}
            </button>
          </div>

          {dockOpen && (
            <div className="rounded-xl bg-[#FFFFFF]/96 border border-[#E4DDD2] shadow-lg overflow-hidden">
              {/* Dock Tabs */}
              <div className="flex items-center justify-between gap-2 border-b border-[#E4DDD2] px-4 py-2 bg-[#F7F4EF]">
                <div className="flex items-center gap-1">
                  {(
                    [
                      ['materials', 'Materials'],
                      ['size', 'Room Size'],
                      ['lighting', 'Lighting'],
                      ['calculator', 'Cost & Qty'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setDockTab(id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        dockTab === id
                          ? 'bg-white text-[#1F1D1A] shadow-sm'
                          : 'text-[#665F57] hover:text-[#1F1D1A]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="hidden sm:block text-xs text-[#665F57] tabular-nums">
                  Est. Total: <strong className="text-[#1F1D1A]">{formatINR(calc.grandTotal)}</strong>
                </div>
              </div>

              {/* Dock Content */}
              <div className="p-4 max-h-44 overflow-y-auto">
                {dockTab === 'materials' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                    <label className="block">
                      <span className="text-[#665F57] font-medium">Flooring</span>
                      <select
                        value={floorProduct?.id ?? ''}
                        onChange={(e) => setFloorProdId(Number(e.target.value))}
                        className="mt-1 w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2 text-xs text-[#1F1D1A]"
                      >
                        {floorOptions.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({formatINR(p.sellingPrice)}/{unitLabel(p.unitType)})
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="text-[#665F57] font-medium">Wall Tiles</span>
                      <select
                        value={wallProduct?.id ?? ''}
                        onChange={(e) => setWallProdId(Number(e.target.value))}
                        className="mt-1 w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2 text-xs text-[#1F1D1A]"
                      >
                        {wallOptions.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({formatINR(p.sellingPrice)}/{unitLabel(p.unitType)})
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="text-[#665F57] font-medium">Counter / Vanity / Table</span>
                      <select
                        value={counterProduct?.id ?? ''}
                        onChange={(e) => setCounterProdId(Number(e.target.value))}
                        className="mt-1 w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2 text-xs text-[#1F1D1A]"
                      >
                        {counterOptions.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({formatINR(p.sellingPrice)}/{unitLabel(p.unitType)})
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="text-[#665F57] font-medium">Decorative Feature Panel</span>
                      <select
                        value={panelProduct?.id ?? ''}
                        onChange={(e) => setPanelProdId(Number(e.target.value))}
                        className="mt-1 w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2 text-xs text-[#1F1D1A]"
                      >
                        {panelOptions.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({formatINR(p.sellingPrice)}/{unitLabel(p.unitType)})
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                )}

                {dockTab === 'size' && (
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                    <label className="block col-span-2 sm:col-span-1">
                      <span className="text-[#665F57] font-medium">Design Name</span>
                      <input
                        type="text"
                        value={designTitle}
                        onChange={(e) => setDesignTitle(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2 text-xs"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[#665F57] font-medium">Length (ft)</span>
                      <input
                        type="number"
                        min={8}
                        max={40}
                        value={lengthFt}
                        onChange={(e) => setLengthFt(Math.max(8, Number(e.target.value) || 8))}
                        className="mt-1 w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2 text-xs tabular-nums"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[#665F57] font-medium">Width (ft)</span>
                      <input
                        type="number"
                        min={8}
                        max={35}
                        value={widthFt}
                        onChange={(e) => setWidthFt(Math.max(8, Number(e.target.value) || 8))}
                        className="mt-1 w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2 text-xs tabular-nums"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[#665F57] font-medium">Height (ft)</span>
                      <input
                        type="number"
                        min={8}
                        max={16}
                        value={heightFt}
                        onChange={(e) => setHeightFt(Math.max(8, Number(e.target.value) || 8))}
                        className="mt-1 w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2 text-xs tabular-nums"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[#665F57] font-medium">Doors/Win (sq.ft.)</span>
                      <input
                        type="number"
                        min={0}
                        max={300}
                        value={openingsSqft}
                        onChange={(e) => setOpeningsSqft(Math.max(0, Number(e.target.value) || 0))}
                        className="mt-1 w-full rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-2 text-xs tabular-nums"
                      />
                    </label>
                  </div>
                )}

                {dockTab === 'lighting' && (
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    {LIGHTING_PRESETS.map((l) => (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => setLightingId(l.id)}
                        className={`flex items-center gap-2.5 rounded-lg border px-4 py-2.5 font-medium transition-colors cursor-pointer ${
                          lightingId === l.id
                            ? 'border-[#8C6A4A] bg-[#8C6A4A]/10 text-[#1F1D1A]'
                            : 'border-[#E4DDD2] bg-white text-[#665F57] hover:text-[#1F1D1A]'
                        }`}
                      >
                        <span
                          className="h-4 w-4 rounded-full border border-black/10"
                          style={{ backgroundColor: l.bg }}
                        />
                        {l.label}
                      </button>
                    ))}
                    <div className="ml-auto flex items-center gap-2">
                      <span className="text-[#665F57]">Wastage Allowance:</span>
                      <select
                        value={wastagePct}
                        onChange={(e) => setWastagePct(Number(e.target.value))}
                        className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] px-2.5 py-1.5 text-xs tabular-nums"
                      >
                        <option value={5}>5%</option>
                        <option value={10}>10% (Recommended)</option>
                        <option value={15}>15%</option>
                        <option value={20}>20%</option>
                      </select>
                    </div>
                  </div>
                )}

                {dockTab === 'calculator' && (
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                    <div>
                      <div className="text-[#665F57]">Floor Area</div>
                      <div className="font-semibold text-sm tabular-nums">{calc.floorSqft} sq. ft.</div>
                      <div className="text-[#665F57] tabular-nums">
                        {calc.floorBoxes} {floorProduct ? unitLabel(floorProduct.unitType) : 'units'} (+{wastagePct}%)
                      </div>
                    </div>
                    <div>
                      <div className="text-[#665F57]">Net Wall Area</div>
                      <div className="font-semibold text-sm tabular-nums">{calc.netWallSqft} sq. ft.</div>
                      <div className="text-[#665F57] tabular-nums">
                        {calc.wallBoxes} {wallProduct ? unitLabel(wallProduct.unitType) : 'units'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#665F57]">Materials Cost</div>
                      <div className="font-semibold text-sm tabular-nums">{formatINR(calc.productTotal)}</div>
                    </div>
                    <div>
                      <div className="text-[#665F57]">Est. Install + Transport</div>
                      <div className="font-semibold text-sm tabular-nums">
                        {formatINR(calc.installEstimate + calc.transportEstimate)}
                      </div>
                    </div>
                    <div className="flex flex-col justify-between">
                      <div className="text-[#665F57]">Grand Estimate</div>
                      <div className="font-semibold text-base text-[#8C6A4A] tabular-nums">
                        {formatINR(calc.grandTotal)}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Clear disclaimer */}
      <p className="text-xs text-[#665F57]">
        Calculated areas and box counts are approximate estimates including {wastagePct}% cutting wastage. Final quantities must be confirmed by on-site measurement before dispatch.
      </p>

      {/* Compare Two Designs Drawer */}
      {compareMode && compareSnapshot && (
        <div className="rounded-xl border border-[#E4DDD2] bg-white p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-[#1F1D1A]">Design Comparison</h3>
            <button
              type="button"
              onClick={() => setCompareMode(false)}
              className="text-xs text-[#665F57] hover:text-[#1F1D1A] cursor-pointer"
            >
              Close
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
            <div className="rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] p-4 space-y-1.5">
              <div className="text-xs font-medium text-[#665F57]">Design A · {compareSnapshot.label}</div>
              <div>Floor: <strong>{compareSnapshot.floorName}</strong></div>
              <div>Wall: <strong>{compareSnapshot.wallName}</strong></div>
              <div>Counter / Table: <strong>{compareSnapshot.counterName}</strong></div>
              <div className="pt-2 text-base font-semibold tabular-nums">
                Est. Total: {formatINR(compareSnapshot.total)}
              </div>
            </div>
            <div className="rounded-lg border border-[#8C6A4A]/50 bg-white p-4 space-y-1.5">
              <div className="text-xs font-medium text-[#8C6A4A]">Design B · Current Live Room</div>
              <div>Floor: <strong>{floorProduct?.name ?? '—'}</strong></div>
              <div>Wall: <strong>{wallProduct?.name ?? '—'}</strong></div>
              <div>Counter / Table: <strong>{counterProduct?.name ?? '—'}</strong></div>
              <div className="pt-2 text-base font-semibold tabular-nums">
                Est. Total: {formatINR(calc.grandTotal)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Saved Designs List */}
      {savedDesigns.length > 0 && (
        <div className="rounded-xl border border-[#E4DDD2] bg-white p-6">
          <h3 className="text-base font-semibold text-[#1F1D1A] mb-3">Your Saved Room Designs</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {savedDesigns.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => loadSavedDesign(d)}
                className="text-left rounded-lg border border-[#E4DDD2] bg-[#F7F4EF] p-4 hover:border-[#8C6A4A] transition-colors cursor-pointer"
              >
                <div className="text-sm font-semibold text-[#1F1D1A]">{d.title}</div>
                <div className="mt-1 text-xs text-[#665F57] tabular-nums">
                  {d.roomType} · {d.lengthFt} × {d.widthFt} × {d.heightFt} ft
                </div>
                <div className="mt-2 text-xs font-medium text-[#8C6A4A] tabular-nums">
                  Est. {formatINR(d.estimatedTotal)}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
