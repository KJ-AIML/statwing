import "./style.css";
import ammoUrl from "ammojs-typed/ammo/ammo.js?url";
import {
  ArcRotateCamera,
  Color3,
  Color4,
  Engine,
  FollowCamera,
  HemisphericLight,
  DirectionalLight,
  ImageProcessingConfiguration,
  HDRCubeTexture,
  MeshBuilder,
  Mesh,
  RenderTargetTexture,
  Scene,
  ShadowGenerator,
  PBRMaterial,
  StandardMaterial,
  Texture,
  UniversalCamera,
  Vector3,
  VertexBuffer,
  VertexData,
} from "@babylonjs/core";
import { AmmoJSPlugin } from "@babylonjs/core/Physics/Plugins/ammoJSPlugin";
import { PhysicsImpostor } from "@babylonjs/core/Physics/physicsImpostor";
import { SceneLoader } from "@babylonjs/core/Loading/sceneLoader";
import "@babylonjs/loaders";

const canvas = document.getElementById("renderCanvas") as HTMLCanvasElement;

const engine = new Engine(canvas, true, {
  preserveDrawingBuffer: true,
  stencil: true,
});
engine.setHardwareScalingLevel(1 / window.devicePixelRatio);

const hudMode = document.getElementById("hud-mode") as HTMLSpanElement;
const hudFlight = document.getElementById("hud-flight") as HTMLSpanElement;
const hudSpeed = document.getElementById("hud-speed") as HTMLSpanElement;
const hudAlt = document.getElementById("hud-alt") as HTMLSpanElement;
const hudPos = document.getElementById("hud-pos") as HTMLSpanElement;
const hudCamera = document.getElementById("hud-camera") as HTMLSpanElement;
const hudSeed = document.getElementById("hud-seed") as HTMLSpanElement;
const hudPid = document.getElementById("hud-pid") as HTMLSpanElement;
const hudInput = document.getElementById("hud-input") as HTMLSpanElement;
const hudKey = document.getElementById("hud-key") as HTMLSpanElement;
const hudCv = document.getElementById("hud-cv") as HTMLSpanElement;
const hudStatus = document.getElementById("hud-status") as HTMLSpanElement;

const inputState = {
  thrust: 0,
  pitch: 0,
  roll: 0,
  yaw: 0,
};

const keyState = new Set<string>();
const keyCodeState = new Set<number>();

let isAuto = false;
let flightMode: "arcade" | "realistic" = "arcade";

const aiState = {
  action: { thrust: 0, pitch: 0, roll: 0, yaw: 0 },
  pending: false,
  timer: 0,
  interval: 0.15,
};

const simState = {
  status: "OK",
  crashCooldown: 0,
  landed: false,
  smoothed: { thrust: 0, pitch: 0, roll: 0, yaw: 0 },
  cameraMode: "follow" as "follow" | "chase" | "free",
  terrainSeed: Math.floor(Math.random() * 1_000_000),
  pid: { p: 3.2, i: 0.05, d: 0.6, integral: new Vector3(0, 0, 0), prev: new Vector3(0, 0, 0) },
  paused: false,
  manualVelocity: new Vector3(0, 0, 0),
  aiLogTimer: 0,
  cvTimer: 0,
  cvPending: false,
  cvReady: false,
  cvInfo: "OFF",
  cvBoxes: [] as Array<{ label: string; conf: number; x1: number; y1: number; x2: number; y2: number }>,
};

let ammoPromise: Promise<any> | null = null;

async function loadAmmo() {
  if (ammoPromise) return ammoPromise;
  ammoPromise = new Promise((resolve, reject) => {
    if ((window as any).Ammo) {
      try {
        (window as any).Ammo().then(resolve).catch(reject);
        return;
      } catch (err) {
        reject(err);
        return;
      }
    }

    const script = document.createElement("script");
    script.src = ammoUrl;
    script.async = true;
    script.onload = () => {
      try {
        (window as any).Ammo().then(resolve).catch(reject);
      } catch (err) {
        reject(err);
      }
    };
    script.onerror = () => reject(new Error("Ammo script load failed"));
    document.head.appendChild(script);
  });
  return ammoPromise;
}

const settings = {
  invertPitch: false,
  deadzone: 0.08,
  arcadeAccel: 0.2,
};

function loadSettings() {
  try {
    const raw = window.localStorage.getItem("droneSimSettings");
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (typeof parsed.invertPitch === "boolean") settings.invertPitch = parsed.invertPitch;
    if (typeof parsed.deadzone === "number") settings.deadzone = parsed.deadzone;
    if (typeof parsed.arcadeAccel === "number") settings.arcadeAccel = parsed.arcadeAccel;
  } catch {
    // ignore
  }
}

function saveSettings() {
  try {
    window.localStorage.setItem("droneSimSettings", JSON.stringify(settings));
  } catch {
    // ignore
  }
}

function setStatus(message: string) {
  simState.status = message;
  hudStatus.textContent = message;
}

function updateInputFromKeys() {
  const pitch = (
    keyState.has("KeyW") || keyState.has("w") || keyState.has("ArrowUp") || keyState.has("KeyI") || keyState.has("i") || keyCodeState.has(87)
  ? 1 : 0) + (
    keyState.has("KeyS") || keyState.has("s") || keyState.has("ArrowDown") || keyState.has("KeyK") || keyState.has("k") || keyCodeState.has(83)
  ? -1 : 0);
  const yaw = (
    keyState.has("KeyD") || keyState.has("d") || keyState.has("ArrowRight") || keyState.has("KeyL") || keyState.has("l") || keyCodeState.has(68)
  ? 1 : 0) + (
    keyState.has("KeyA") || keyState.has("a") || keyState.has("ArrowLeft") || keyState.has("KeyJ") || keyState.has("j") || keyCodeState.has(65)
  ? -1 : 0);
  const roll = (
    keyState.has("KeyE") || keyState.has("e") || keyState.has("KeyX") || keyState.has("x") || keyCodeState.has(69)
  ? 1 : 0) + (
    keyState.has("KeyQ") || keyState.has("q") || keyState.has("KeyZ") || keyState.has("z") || keyCodeState.has(81)
  ? -1 : 0);
  const thrust = (
    keyState.has("Space") || keyState.has(" ") || keyState.has("space") || keyState.has("spacebar") || keyState.has("PageUp") || keyCodeState.has(32)
  ? 1 : 0) + (
    keyState.has("ShiftLeft") || keyState.has("ShiftRight") || keyState.has("PageDown")
  ? -1 : 0);

  inputState.pitch = clampAction(pitch);
  inputState.roll = clampAction(roll);
  inputState.yaw = clampAction(yaw);
  inputState.thrust = clampAction(thrust);
}

function applyHud(speed: number, altitude: number, position: Vector3) {
  hudMode.textContent = isAuto ? "AUTO" : "MANUAL";
  hudFlight.textContent = flightMode.toUpperCase();
  hudSpeed.textContent = `${speed.toFixed(1)} m/s`;
  hudAlt.textContent = `${altitude.toFixed(1)} m`;
  hudPos.textContent = `${position.x.toFixed(1)}, ${position.y.toFixed(1)}, ${position.z.toFixed(1)}`;
  hudCamera.textContent = simState.cameraMode.toUpperCase();
  hudSeed.textContent = `${simState.terrainSeed}`;
  hudPid.textContent = `P${simState.pid.p.toFixed(2)} I${simState.pid.i.toFixed(2)} D${simState.pid.d.toFixed(2)}`;
  hudInput.textContent = `T${inputState.thrust.toFixed(1)} P${inputState.pitch.toFixed(1)} R${inputState.roll.toFixed(1)} Y${inputState.yaw.toFixed(1)}`;
  hudCv.textContent = simState.cvInfo;
  hudStatus.textContent = simState.status;
}

function clampAction(value: number) {
  return Math.max(-1, Math.min(1, value));
}

function normalizeAction(action: typeof inputState) {
  const applyDeadzone = (value: number) => Math.abs(value) < settings.deadzone ? 0 : value;
  return {
    thrust: applyDeadzone(clampAction(action.thrust)),
    pitch: applyDeadzone(clampAction(action.pitch)),
    roll: applyDeadzone(clampAction(action.roll)),
    yaw: applyDeadzone(clampAction(action.yaw)),
  };
}

function mulberry32(seed: number) {
  return () => {
    let t = seed += 0x6d2b79f5;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createGround(scene: Scene, seed: number) {
  const rng = mulberry32(seed);
  const size = 420;
  const subdivisions = 160;

  const ground = MeshBuilder.CreateGround("ground", {
    width: size,
    height: size,
    subdivisions,
  }, scene);

  const positions = ground.getVerticesData(VertexBuffer.PositionKind) ?? [];
  const indices = ground.getIndices() ?? [];

  const craters = Array.from({ length: 20 }, () => ({
    x: (rng() - 0.5) * size * 0.8,
    z: (rng() - 0.5) * size * 0.8,
    radius: 8 + rng() * 16,
    depth: 2 + rng() * 4,
  }));

  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i];
    const z = positions[i + 2];
    const wave = Math.sin(x * 0.02 + seed * 0.001) * 2 + Math.cos(z * 0.018 + seed * 0.002) * 1.8;
    let y = wave;

    for (const crater of craters) {
      const dx = x - crater.x;
      const dz = z - crater.z;
      const dist = Math.sqrt(dx * dx + dz * dz);
      if (dist < crater.radius) {
        const t = 1 - dist / crater.radius;
        y -= t * t * crater.depth;
      }
    }

    const ridge = Math.sin((x + z) * 0.01 + seed * 0.0005) * 1.2;
    positions[i + 1] = y + ridge;
  }

  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  ground.updateVerticesData(VertexBuffer.PositionKind, positions);
  ground.updateVerticesData(VertexBuffer.NormalKind, normals);
  ground.refreshBoundingInfo();

  const groundMat = new PBRMaterial("groundMat", scene);
  const diffUrl = new URL("./assets/textures/asphalt_01/asphalt_01_diff_2k.jpg", import.meta.url).toString();
  const roughUrl = new URL("./assets/textures/asphalt_01/asphalt_01_rough_2k.jpg", import.meta.url).toString();
  const normalUrl = new URL("./assets/textures/asphalt_01/asphalt_01_nor_gl_2k.jpg", import.meta.url).toString();

  const diffTex = new Texture(diffUrl, scene);
  const roughTex = new Texture(roughUrl, scene);
  const normalTex = new Texture(normalUrl, scene);

  [diffTex, roughTex, normalTex].forEach((tex) => {
    tex.wrapU = Texture.WRAP_ADDRESSMODE;
    tex.wrapV = Texture.WRAP_ADDRESSMODE;
    tex.uScale = 10;
    tex.vScale = 10;
  });

  groundMat.albedoTexture = diffTex;
  groundMat.bumpTexture = normalTex;
  groundMat.metallicRoughnessTexture = roughTex;
  groundMat.useRoughnessFromMetallicTextureGreen = true;
  groundMat.useMetallnessFromMetallicTextureBlue = false;
  groundMat.metallic = 0;
  groundMat.roughness = 1;
  ground.material = groundMat;

  ground.receiveShadows = true;

  return ground;
}

function createLandingPad(scene: Scene, physicsEnabled: boolean) {
  const pad = MeshBuilder.CreateCylinder("landingPad", { diameter: 10, height: 0.4 }, scene);
  pad.position = new Vector3(0, 0.2, 0);
  const mat = new StandardMaterial("padMat", scene);
  mat.diffuseColor = new Color3(0.15, 0.2, 0.18);
  mat.emissiveColor = new Color3(0.02, 0.08, 0.05);
  pad.material = mat;
  if (physicsEnabled) {
    pad.physicsImpostor = new PhysicsImpostor(pad, PhysicsImpostor.CylinderImpostor, {
      mass: 0,
      restitution: 0.2,
      friction: 0.8,
    }, scene);
  }

  return pad;
}

function createObstacles(scene: Scene, seed: number, physicsEnabled: boolean) {
  const rng = mulberry32(seed + 42);
  const meshes = [];
  for (let i = 0; i < 24; i++) {
    const height = 2 + rng() * 6;
    const obstacle = MeshBuilder.CreateCylinder(`obstacle-${i}`, {
      diameter: 2 + rng() * 3,
      height,
    }, scene);
    obstacle.position = new Vector3(
      (rng() - 0.5) * 300,
      height / 2,
      (rng() - 0.5) * 300,
    );
    const mat = new StandardMaterial(`obsMat-${i}`, scene);
    mat.diffuseColor = new Color3(0.35, 0.3, 0.25);
    obstacle.material = mat;

    if (physicsEnabled) {
      obstacle.physicsImpostor = new PhysicsImpostor(obstacle, PhysicsImpostor.CylinderImpostor, {
        mass: 0,
        restitution: 0.2,
        friction: 0.6,
      }, scene);
    }
    meshes.push(obstacle);
  }
  return meshes;
}

function createBoundaries(scene: Scene, physicsEnabled: boolean) {
  const wallMat = new StandardMaterial("wallMat", scene);
  wallMat.diffuseColor = new Color3(0.08, 0.1, 0.12);
  wallMat.alpha = 0.6;

  const wallSize = 420;
  const wallHeight = 18;
  const thickness = 1;

  const wallNorth = MeshBuilder.CreateBox("wallNorth", { width: wallSize, height: wallHeight, depth: thickness }, scene);
  wallNorth.position = new Vector3(0, wallHeight / 2, wallSize / 2);
  wallNorth.material = wallMat;
  if (physicsEnabled) {
    wallNorth.physicsImpostor = new PhysicsImpostor(wallNorth, PhysicsImpostor.BoxImpostor, {
      mass: 0,
      restitution: 0.1,
      friction: 0.5,
    }, scene);
  }

  const wallSouth = wallNorth.clone("wallSouth");
  if (wallSouth) {
    wallSouth.position = new Vector3(0, wallHeight / 2, -wallSize / 2);
    if (physicsEnabled) {
      wallSouth.physicsImpostor = new PhysicsImpostor(wallSouth, PhysicsImpostor.BoxImpostor, {
        mass: 0,
        restitution: 0.1,
        friction: 0.5,
      }, scene);
    }
  }

  const wallEast = MeshBuilder.CreateBox("wallEast", { width: thickness, height: wallHeight, depth: wallSize }, scene);
  wallEast.position = new Vector3(wallSize / 2, wallHeight / 2, 0);
  wallEast.material = wallMat;
  if (physicsEnabled) {
    wallEast.physicsImpostor = new PhysicsImpostor(wallEast, PhysicsImpostor.BoxImpostor, {
      mass: 0,
      restitution: 0.1,
      friction: 0.5,
    }, scene);
  }

  const wallWest = wallEast.clone("wallWest");
  if (wallWest) {
    wallWest.position = new Vector3(-wallSize / 2, wallHeight / 2, 0);
    if (physicsEnabled) {
      wallWest.physicsImpostor = new PhysicsImpostor(wallWest, PhysicsImpostor.BoxImpostor, {
        mass: 0,
        restitution: 0.1,
        friction: 0.5,
      }, scene);
    }
  }
}

function createDrone(scene: Scene) {
  const body = MeshBuilder.CreateBox("droneBody", { width: 1.6, height: 0.35, depth: 1.6 }, scene);
  body.position = new Vector3(0, 6, 0);

  const armMat = new StandardMaterial("droneMat", scene);
  armMat.diffuseColor = new Color3(0.35, 0.72, 0.94);
  body.material = armMat;

  const arm1 = MeshBuilder.CreateBox("arm1", { width: 2.2, height: 0.12, depth: 0.2 }, scene);
  const arm2 = MeshBuilder.CreateBox("arm2", { width: 0.2, height: 0.12, depth: 2.2 }, scene);
  arm1.parent = body;
  arm2.parent = body;

  const podMat = new StandardMaterial("podMat", scene);
  podMat.diffuseColor = new Color3(0.14, 0.16, 0.22);

  const headMat = new StandardMaterial("headMat", scene);
  headMat.diffuseColor = new Color3(0.95, 0.35, 0.2);
  const head = MeshBuilder.CreateCylinder("droneHead", { diameterTop: 0, diameterBottom: 0.5, height: 0.6 }, scene);
  head.rotation = new Vector3(Math.PI / 2, 0, 0);
  head.position = new Vector3(0, 0.15, 1.0);
  head.parent = body;
  head.material = headMat;

  const propPositions = [
    new Vector3(1.1, 0, 1.1),
    new Vector3(-1.1, 0, 1.1),
    new Vector3(1.1, 0, -1.1),
    new Vector3(-1.1, 0, -1.1),
  ];

  for (const pos of propPositions) {
    const pod = MeshBuilder.CreateCylinder("pod", { diameter: 0.35, height: 0.1 }, scene);
    pod.position = pos.clone();
    pod.rotation = new Vector3(Math.PI / 2, 0, 0);
    pod.parent = body;
    pod.material = podMat;
  }

  return { body, propPositions };
}

function createPerson(scene: Scene, position: Vector3) {
  const personMat = new StandardMaterial("personMat", scene);
  personMat.diffuseTexture = new Texture(new URL("./assets/person.jpg", import.meta.url).toString(), scene);
  personMat.backFaceCulling = false;

  const plane = MeshBuilder.CreatePlane("personBillboard", { width: 2.0, height: 3.4 }, scene);
  plane.position = position.clone();
  plane.position.y += 1.7;
  plane.material = personMat;
  plane.billboardMode = Mesh.BILLBOARDMODE_Y;

  return { plane };
}

function createCar(scene: Scene, position: Vector3) {
  const carMat = new StandardMaterial("carMat", scene);
  carMat.diffuseColor = new Color3(0.12, 0.18, 0.6);
  const body = MeshBuilder.CreateBox("carBody", { width: 2.2, height: 0.6, depth: 4.2 }, scene);
  body.position = position.clone();
  body.position.y += 0.35;
  body.material = carMat;

  const cabin = MeshBuilder.CreateBox("carCabin", { width: 1.6, height: 0.6, depth: 1.6 }, scene);
  cabin.position = position.clone();
  cabin.position.y += 0.85;
  cabin.position.z -= 0.4;
  cabin.material = carMat;

  return { body, cabin };
}

function createTree(scene: Scene, position: Vector3) {
  const trunkMat = new StandardMaterial("trunkMat", scene);
  trunkMat.diffuseColor = new Color3(0.35, 0.22, 0.12);
  const leavesMat = new StandardMaterial("leavesMat", scene);
  leavesMat.diffuseColor = new Color3(0.12, 0.45, 0.18);

  const trunk = MeshBuilder.CreateCylinder("treeTrunk", { diameter: 0.6, height: 3.2 }, scene);
  trunk.position = position.clone();
  trunk.position.y += 1.6;
  trunk.material = trunkMat;

  const crown = MeshBuilder.CreateSphere("treeCrown", { diameter: 3.2 }, scene);
  crown.position = position.clone();
  crown.position.y += 3.6;
  crown.material = leavesMat;

  return { trunk, crown };
}

async function createRealHuman(scene: Scene, position: Vector3) {
  const modelUrl = new URL("./assets/rigged_figure.glb", import.meta.url).toString();
  const result = await SceneLoader.ImportMeshAsync("", "", modelUrl, scene);
  const root = new Mesh("humanRoot", scene);
  const importedRoot = result.meshes[0];
  if (importedRoot) {
    importedRoot.parent = root;
  }
  root.scaling.set(1.2, 1.2, 1.2);
  root.position = position.clone();
  return { root, meshes: result.meshes };
}

function createPoster(scene: Scene, position: Vector3, width: number, height: number, textureUrl: string) {
  const mat = new StandardMaterial(`posterMat-${Math.random()}`, scene);
  mat.diffuseTexture = new Texture(textureUrl, scene);
  mat.backFaceCulling = false;
  mat.specularColor = new Color3(0.02, 0.02, 0.02);

  const board = MeshBuilder.CreatePlane("posterBoard", { width, height }, scene);
  board.position = position.clone();
  board.material = mat;
  return board;
}

async function createScene() {
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.05, 0.08, 0.12, 1);
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.0032;
  scene.fogColor = new Color3(0.07, 0.1, 0.14);
  scene.imageProcessingConfiguration.toneMappingEnabled = true;
  scene.imageProcessingConfiguration.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
  scene.imageProcessingConfiguration.exposure = 1.1;
  scene.imageProcessingConfiguration.contrast = 1.15;

  const hdriUrl = new URL("./assets/hdri/wide_street_01_2k.hdr", import.meta.url).toString();
  const hdriTexture = new HDRCubeTexture(hdriUrl, scene, 512);
  scene.environmentTexture = hdriTexture;
  scene.createDefaultSkybox(hdriTexture, true, 1000, 0.15);

  let physicsEnabled = true;
  let ammoReady = false;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const ammo = await loadAmmo();
      const physicsPlugin = new AmmoJSPlugin(true, ammo);
      scene.enablePhysics(new Vector3(0, -9.81, 0), physicsPlugin);
      ammoReady = true;
      break;
    } catch (error) {
      console.error(`Ammo init failed (attempt ${attempt + 1})`, error);
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
  if (!ammoReady) {
    physicsEnabled = false;
    setStatus("NO PHYSICS");
  }

  const light = new HemisphericLight("light", new Vector3(0.2, 1, 0.1), scene);
  light.intensity = 0.85;
  light.groundColor = new Color3(0.18, 0.22, 0.26);

  const sun = new DirectionalLight("sun", new Vector3(-0.4, -1, -0.2), scene);
  sun.intensity = 1.2;
  sun.position = new Vector3(40, 80, 20);

  const shadowGen = new ShadowGenerator(1024, sun);
  shadowGen.useExponentialShadowMap = true;

  const skybox = MeshBuilder.CreateBox("skybox", { size: 1500 }, scene);
  const skyMat = new StandardMaterial("skyMat", scene);
  skyMat.backFaceCulling = false;
  skyMat.disableLighting = true;
  skyMat.diffuseColor = new Color3(0.06, 0.1, 0.16);
  skyMat.emissiveColor = new Color3(0.06, 0.1, 0.16);
  skybox.material = skyMat;

  const ground = createGround(scene, simState.terrainSeed);
  const landingPad = createLandingPad(scene, physicsEnabled);
  createObstacles(scene, simState.terrainSeed, physicsEnabled);
  createBoundaries(scene, physicsEnabled);
  if (physicsEnabled) {
    ground.physicsImpostor = new PhysicsImpostor(ground, PhysicsImpostor.MeshImpostor, {
      mass: 0,
      restitution: 0.1,
      friction: 0.8,
    }, scene);
  }

  const droneData = createDrone(scene);
  const drone = droneData.body;
  if (physicsEnabled) {
    drone.physicsImpostor = new PhysicsImpostor(drone, PhysicsImpostor.BoxImpostor, {
      mass: 1,
      restitution: 0.1,
      friction: 0.5,
    }, scene);
    if (typeof drone.physicsImpostor.setLinearDamping === "function") {
      drone.physicsImpostor.setLinearDamping(0.15);
    }
    if (typeof drone.physicsImpostor.setAngularDamping === "function") {
      drone.physicsImpostor.setAngularDamping(0.6);
    }
  }
  shadowGen.addShadowCaster(drone, true);

  const person = createPerson(scene, new Vector3(12, 0, -6));
  shadowGen.addShadowCaster(person.plane, true);

  const human = await createRealHuman(scene, new Vector3(10, 0, -2));
  human.meshes.forEach((mesh) => {
    if (mesh && mesh !== scene.meshes[0]) {
      shadowGen.addShadowCaster(mesh, true);
    }
  });

  const humanPosterUrl = new URL("./assets/targets/human.jpg", import.meta.url).toString();
  const horsePosterUrl = new URL("./assets/targets/horse.jpg", import.meta.url).toString();
  const humanPoster = createPoster(scene, new Vector3(0, 1.6, -18), 3, 4.8, humanPosterUrl);
  humanPoster.rotation.y = Math.PI;
  const horsePoster = createPoster(scene, new Vector3(-6, 1.6, -18), 4.2, 3.2, horsePosterUrl);
  horsePoster.rotation.y = Math.PI;

  const car = createCar(scene, new Vector3(-14, 0, 10));
  shadowGen.addShadowCaster(car.body, true);
  shadowGen.addShadowCaster(car.cabin, true);

  const tree = createTree(scene, new Vector3(18, 0, 14));
  shadowGen.addShadowCaster(tree.trunk, true);
  shadowGen.addShadowCaster(tree.crown, true);

  const followCamera = new ArcRotateCamera("followCam", Math.PI / 2, Math.PI / 3, 26, drone.position.clone(), scene);
  followCamera.attachControl(canvas, true);
  followCamera.lowerRadiusLimit = 8;
  followCamera.upperRadiusLimit = 80;

  const chaseCamera = new FollowCamera("chaseCam", new Vector3(0, 8, -16), scene);
  chaseCamera.lockedTarget = drone;
  chaseCamera.radius = 18;
  chaseCamera.heightOffset = 6;
  chaseCamera.rotationOffset = 180;
  chaseCamera.cameraAcceleration = 0.08;
  chaseCamera.maxCameraSpeed = 20;

  const freeCamera = new UniversalCamera("freeCam", new Vector3(0, 12, -18), scene);
  freeCamera.attachControl(canvas, true);
  freeCamera.speed = 0.6;

  const fpvCamera = new UniversalCamera("fpvCam", new Vector3(0, 0.3, 1.1), scene);
  fpvCamera.parent = drone;
  fpvCamera.minZ = 0.05;
  fpvCamera.speed = 0.0;

  scene.activeCamera = followCamera;
  const fpvCanvas = document.getElementById("fpvCanvas") as HTMLCanvasElement;
  const fpvOverlay = document.getElementById("fpvOverlay") as HTMLCanvasElement;
  const fpvCtx = fpvOverlay.getContext("2d");
  const fpvFrameCtx = fpvCanvas.getContext("2d");
  engine.inputElement = canvas;
  const fpvScale = window.devicePixelRatio || 1;
  fpvCanvas.width = Math.max(1, Math.floor(fpvCanvas.clientWidth * fpvScale));
  fpvCanvas.height = Math.max(1, Math.floor(fpvCanvas.clientHeight * fpvScale));
  fpvOverlay.width = fpvCanvas.width;
  fpvOverlay.height = fpvCanvas.height;

  const fpvRenderTarget = new RenderTargetTexture(
    "fpvRTT",
    { width: fpvCanvas.width, height: fpvCanvas.height },
    scene,
    false,
    true,
  );
  fpvRenderTarget.activeCamera = fpvCamera;
  fpvRenderTarget.renderList = scene.meshes;
  scene.customRenderTargets.push(fpvRenderTarget);

  let fpvReadPending = false;
  let fpvLastStamp = 0;
  const fpvMinIntervalMs = 16;
  const drawFpvFrame = (pixels: Uint8Array, width: number, height: number) => {
    if (!fpvFrameCtx) return;
    const imageData = fpvFrameCtx.createImageData(width, height);
    const rowStride = width * 4;
    for (let y = 0; y < height; y += 1) {
      const srcOffset = (height - 1 - y) * rowStride;
      const dstOffset = y * rowStride;
      imageData.data.set(pixels.subarray(srcOffset, srcOffset + rowStride), dstOffset);
    }
    fpvFrameCtx.putImageData(imageData, 0, 0);
  };

  window.addEventListener("resize", () => {
    engine.setHardwareScalingLevel(1 / window.devicePixelRatio);
    engine.resize();
    const scale = window.devicePixelRatio || 1;
    fpvCanvas.width = Math.max(1, Math.floor(fpvCanvas.clientWidth * scale));
    fpvCanvas.height = Math.max(1, Math.floor(fpvCanvas.clientHeight * scale));
    fpvOverlay.width = fpvCanvas.width;
    fpvOverlay.height = fpvCanvas.height;
    fpvRenderTarget.resize({ width: fpvCanvas.width, height: fpvCanvas.height });
  });

  const resetDrone = () => {
    simState.status = "OK";
    simState.landed = false;
    simState.manualVelocity.set(0, 0, 0);
    drone.position.set(0, 6, 0);
    drone.rotationQuaternion = null;
    drone.rotation.set(0, 0, 0);
    drone.physicsImpostor?.setLinearVelocity(Vector3.Zero());
    drone.physicsImpostor?.setAngularVelocity(Vector3.Zero());
  };

  canvas.tabIndex = 1;
  canvas.addEventListener("click", () => canvas.focus());

  const clearKeys = () => {
    keyState.clear();
    keyCodeState.clear();
    updateInputFromKeys();
  };

  window.addEventListener("blur", clearKeys);

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.repeat) return;
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)) {
      event.preventDefault();
    }

    if (event.code === "KeyM") {
      isAuto = !isAuto;
      return;
    }

    if (event.code === "KeyF") {
      flightMode = flightMode === "arcade" ? "realistic" : "arcade";
      return;
    }

    if (event.code === "KeyR") {
      resetDrone();
      return;
    }

    if (event.code === "KeyC") {
      return;
    }

    if (event.code === "KeyT") {
      simState.terrainSeed = Math.floor(Math.random() * 1_000_000);
      window.location.reload();
      return;
    }

    if (event.code === "KeyP") {
      simState.paused = !simState.paused;
      simState.status = simState.paused ? "PAUSED" : "OK";
      return;
    }

    if (event.code === "KeyH") {
      const help = document.getElementById("help");
      if (help) help.style.display = help.style.display === "none" ? "block" : "none";
      return;
    }

    if (event.code === "KeyG") {
      settings.invertPitch = !settings.invertPitch;
      saveSettings();
      return;
    }

    if (event.code === "BracketLeft") {
      simState.pid.p = Math.max(0, simState.pid.p - 0.1);
      return;
    }

    if (event.code === "BracketRight") {
      simState.pid.p += 0.1;
      return;
    }

    if (event.code === "Semicolon") {
      simState.pid.d = Math.max(0, simState.pid.d - 0.05);
      return;
    }

    if (event.code === "Quote") {
      simState.pid.d += 0.05;
      return;
    }

    if (event.code === "Period") {
      simState.pid.i = Math.max(0, simState.pid.i - 0.01);
      return;
    }

    if (event.code === "Slash") {
      simState.pid.i += 0.01;
      return;
    }

    const key = event.key?.toLowerCase?.() ?? event.key;
    if (key) keyState.add(key);
    if (event.code) keyState.add(event.code);
    if (typeof event.keyCode === "number") keyCodeState.add(event.keyCode);
    hudKey.textContent = `${event.code || "-"} | ${event.key || "-"} | ${event.keyCode ?? "-"}`;
    updateInputFromKeys();
  };

  const handleKeyUp = (event: KeyboardEvent) => {
    const key = event.key?.toLowerCase?.() ?? event.key;
    if (key) keyState.delete(key);
    if (event.code) keyState.delete(event.code);
    if (typeof event.keyCode === "number") keyCodeState.delete(event.keyCode);
    hudKey.textContent = `${event.code || "-"} | ${event.key || "-"} | ${event.keyCode ?? "-"}`;
    updateInputFromKeys();
  };

  window.addEventListener("keydown", handleKeyDown);
  window.addEventListener("keyup", handleKeyUp);
  document.addEventListener("keydown", handleKeyDown);
  document.addEventListener("keyup", handleKeyUp);

  scene.onBeforeRenderObservable.add(() => {
    const delta = engine.getDeltaTime() / 1000;

    updateInputFromKeys();

    if (simState.paused) {
      applyHud(0, drone.position.y, drone.position);
      return;
    }

    if (isAuto) {
      aiState.timer += delta;
    }

    const activeAction = isAuto ? aiState.action : inputState;
    const action = normalizeAction(activeAction);
    if (settings.invertPitch) action.pitch = -action.pitch;
    const smoothFactor = flightMode === "realistic" ? 0.08 : 0.2;
    simState.smoothed.thrust += (action.thrust - simState.smoothed.thrust) * smoothFactor;
    simState.smoothed.pitch += (action.pitch - simState.smoothed.pitch) * smoothFactor;
    simState.smoothed.roll += (action.roll - simState.smoothed.roll) * smoothFactor;
    simState.smoothed.yaw += (action.yaw - simState.smoothed.yaw) * smoothFactor;
    const applied = simState.smoothed;

    const hasPhysics = physicsEnabled && !!drone.physicsImpostor;
    let velocity = drone.physicsImpostor?.getLinearVelocity() ?? Vector3.Zero();

    if (!hasPhysics) {
      const speed = 10;
      const forward = drone.getDirection(new Vector3(0, 0, 1));
      const up = new Vector3(0, 1, 0);
      const desired = forward.scale(applied.pitch * speed)
        .addInPlace(up.scale(applied.thrust * speed));
      simState.manualVelocity = Vector3.Lerp(simState.manualVelocity, desired, settings.arcadeAccel);
      drone.position.addInPlace(simState.manualVelocity.scale(delta));
      drone.rotation.y += applied.yaw * delta;
      velocity = simState.manualVelocity;
    } else if (flightMode === "arcade") {
      const forward = drone.getDirection(new Vector3(0, 0, 1));
      const up = new Vector3(0, 1, 0);

      const speed = 12;
      const verticalSpeed = 7;
      const desired = forward.scale(applied.pitch * speed)
        .addInPlace(up.scale(applied.thrust * verticalSpeed));

      const current = drone.physicsImpostor.getLinearVelocity() ?? Vector3.Zero();
      const blended = Vector3.Lerp(current, desired, settings.arcadeAccel);
      drone.physicsImpostor.setLinearVelocity(blended);
      drone.physicsImpostor.setAngularVelocity(new Vector3(0, applied.yaw * 1.6, 0));
    } else {
      const up = drone.getDirection(new Vector3(0, 1, 0));
      const forward = drone.getDirection(new Vector3(0, 0, 1));
      const right = drone.getDirection(new Vector3(1, 0, 0));

      const baseLift = 9.81;
      const liftScale = 9.5;
      const yawScale = 2.6;

      const motorMix = [
        applied.thrust - applied.pitch + applied.roll - applied.yaw,
        applied.thrust - applied.pitch - applied.roll + applied.yaw,
        applied.thrust + applied.pitch + applied.roll + applied.yaw,
        applied.thrust + applied.pitch - applied.roll - applied.yaw,
      ].map((value) => clampAction(value));

      droneData.propPositions.forEach((offset, index) => {
        const motorWorld = Vector3.TransformCoordinates(offset, drone.getWorldMatrix());
        const motorThrust = baseLift / 4 + motorMix[index] * liftScale;
        drone.physicsImpostor?.applyForce(up.scale(motorThrust), motorWorld);
      });

      const corrective = Vector3.Cross(up, Vector3.Up());
      simState.pid.integral.addInPlace(corrective.scale(delta));
      simState.pid.integral.scaleInPlace(0.98);
      const derivative = corrective.subtract(simState.pid.prev).scale(1 / Math.max(delta, 0.001));
      simState.pid.prev = corrective.clone();

      const pidTorque = corrective.scale(simState.pid.p)
        .addInPlace(simState.pid.integral.scale(simState.pid.i))
        .addInPlace(derivative.scale(simState.pid.d));
      drone.physicsImpostor.applyTorque(pidTorque);
      drone.physicsImpostor.applyTorque(up.scale(applied.yaw * yawScale));
    }

    const speed = velocity.length();
    const altitude = drone.position.y;

    if (simState.crashCooldown > 0) {
      simState.crashCooldown -= delta;
      if (simState.crashCooldown <= 0) {
        resetDrone();
      }
    } else {
      const padPos = landingPad.position;
      const horizontal = new Vector3(drone.position.x - padPos.x, 0, drone.position.z - padPos.z);
      const nearPad = horizontal.length() < 4.5;
      const upVector = drone.getDirection(new Vector3(0, 1, 0));
      const tilt = Vector3.Dot(upVector, Vector3.Up());
      const isSoft = speed < 0.8 && altitude < 1.0 && nearPad && tilt > 0.9;
      const isCrash = altitude < 0.3 && (speed > 4.5 || tilt < 0.6);

      if (isCrash) {
        simState.status = "CRASHED";
        simState.crashCooldown = 1.5;
      } else if (isSoft) {
        simState.status = "LANDED";
        simState.landed = true;
      } else if (!simState.landed) {
        simState.status = "OK";
      }
    }

    applyHud(speed, altitude, drone.position);

    if (isAuto && aiState.timer >= aiState.interval) {
      aiState.timer = 0;
      requestAiAction(drone, velocity).catch(() => undefined);
    }

    simState.cvTimer += delta;
    if (simState.cvTimer >= 0.5) {
      simState.cvTimer = 0;
      requestDetection(fpvCanvas, fpvCtx);
    }

    drawDetections(fpvCtx, fpvOverlay.width, fpvOverlay.height, simState.cvBoxes);

    followCamera.target.copyFrom(drone.position);

    const now = performance.now();
    if (!fpvReadPending && fpvFrameCtx && now - fpvLastStamp > fpvMinIntervalMs) {
      fpvReadPending = true;
      fpvLastStamp = now;
      fpvRenderTarget.readPixels().then((pixels) => {
        if (pixels) drawFpvFrame(pixels as Uint8Array, fpvCanvas.width, fpvCanvas.height);
      }).catch(() => undefined).finally(() => {
        fpvReadPending = false;
      });
    }
  });

  return scene;
}

async function requestAiAction(drone: { position: Vector3; rotationQuaternion: any }, velocity: Vector3) {
  if (aiState.pending) return;
  if (!window.aiBridge?.getAction) return;

  aiState.pending = true;
  const obs = {
    position: drone.position.asArray(),
    velocity: velocity.asArray(),
    rotation: drone.rotationQuaternion?.asArray() ?? [0, 0, 0, 1],
    mode: flightMode,
  };

  try {
    const action = await window.aiBridge.getAction(obs);
    aiState.action = normalizeAction({
      thrust: action?.thrust ?? 0,
      pitch: action?.pitch ?? 0,
      roll: action?.roll ?? 0,
      yaw: action?.yaw ?? 0,
    });
    aiState.timer = 0;
    simState.aiLogTimer += aiState.interval;
    if (simState.aiLogTimer >= 1) {
      console.log("AI action", aiState.action, obs);
      simState.aiLogTimer = 0;
    }
  } finally {
    aiState.pending = false;
  }
}

async function requestDetection(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D | null) {
  if (!window.aiBridge?.detect) {
    simState.cvInfo = "NO BRIDGE";
    return;
  }
  if (simState.cvPending) return;
  if (!ctx) {
    simState.cvInfo = "NO CTX";
    return;
  }
  if (canvas.width < 10 || canvas.height < 10) {
    simState.cvInfo = "NO FRAME";
    return;
  }
  simState.cvPending = true;
  try {
    simState.cvInfo = "SENDING";
    const dataUrl = canvas.toDataURL("image/png");
    if (!dataUrl || dataUrl.length < 100) {
      simState.cvInfo = "NO FRAME";
      simState.cvPending = false;
      return;
    }
    const result = await window.aiBridge.detect({ dataUrl, width: canvas.width, height: canvas.height });
    simState.cvBoxes = Array.isArray(result?.boxes) ? result.boxes : [];
    simState.cvReady = !!result?.ready;
    simState.cvInfo = result?.ready ? `ON (${simState.cvBoxes.length})` : (result?.message || "OFF");
    (simState as any).cvSrcW = result?.width || canvas.width;
    (simState as any).cvSrcH = result?.height || canvas.height;
  } catch (err: any) {
    simState.cvBoxes = [];
    simState.cvReady = false;
    simState.cvInfo = `ERROR: ${err?.name || "TypeError"}`;
    console.error("CV error", err);
  } finally {
    simState.cvPending = false;
  }
}

function drawDetections(
  ctx: CanvasRenderingContext2D | null,
  width: number,
  height: number,
  boxes: Array<{ label: string; conf: number; x1: number; y1: number; x2: number; y2: number }>,
) {
  if (!ctx) return;
  ctx.clearRect(0, 0, width, height);
  ctx.strokeStyle = "rgba(0, 255, 120, 0.85)";
  ctx.fillStyle = "rgba(0, 255, 120, 0.85)";
  ctx.lineWidth = 2;
  ctx.font = "12px Sora, sans-serif";
  boxes.forEach((box) => {
    const srcW = (simState as any).cvSrcW || width;
    const srcH = (simState as any).cvSrcH || height;
    const x = (box.x1 / srcW) * width;
    const y = (box.y1 / srcH) * height;
    const w = ((box.x2 - box.x1) / srcW) * width;
    const h = ((box.y2 - box.y1) / srcH) * height;
    ctx.strokeRect(x, y, w, h);
    const label = `${box.label} ${(box.conf * 100).toFixed(0)}%`;
    ctx.fillText(label, x + 2, Math.max(12, y - 4));
  });
}

window.addEventListener("error", (event) => {
  setStatus("ERROR");
  console.error(event.error ?? event.message);
});

createScene().then((scene) => {
  engine.runRenderLoop(() => {
    scene.render();
  });
});

loadSettings();
