import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';

const $ = (id) => document.getElementById(id);
const REPO_ROOT = new URL('../', import.meta.url);
const MODEL_URL = new URL('./assets/Knight_Ani.FBX', import.meta.url);
const MODEL_BASE = new URL('./assets/', import.meta.url);
const ANIM_DIR = new URL('../anim/', import.meta.url);
const ANIMATIONS = [
  { id:'idle', name:'Idle · низкая стойка из исходного FBX', file:'idle.fbx', loop:true },
  { id:'strafe', name:'Strafe', file:'strafe.fbx', loop:true },
  { id:'run', name:'Sword And Shield Run', file:'Sword And Shield Run.fbx', loop:true },
  { id:'turn', name:'Разворот на 180°', file:'разворот на 180.fbx', loop:false },
  { id:'block', name:'Sword And Shield Block', file:'Sword And Shield Block.fbx', loop:true },
  { id:'cast', name:'Sword And Shield Casting', file:'Sword And Shield Casting.fbx', loop:false },
  { id:'slash', name:'Slash · шаг вперёд', file:'Slash чуть чуть в перед уходит.fbx', loop:false },
  { id:'kick', name:'Sword And Shield Kick', file:'Sword And Shield Kick.fbx', loop:false },
  { id:'combo', name:'Комбо', file:'комбо.fbx', loop:false },
  { id:'jump', name:'Удар в прыжке', file:'удар в прыжке уходит в перед на метра 2.fbx', loop:false },
  { id:'hit', name:'Удар', file:'удар.fbx', loop:false },
  { id:'hitHead', name:'Урон в голову', file:'урон в голову.fbx', loop:false },
  { id:'hitBody', name:'Урон в корпус', file:'урон в пузо.fbx', loop:false },
  { id:'death', name:'Смерть', file:'смерть.fbx', loop:false }
];

const lab = window.__ANIMATION_LAB = {
  status:'starting', modelLoaded:false, meshCount:0, boneNames:[], nodeNames:[],
  activeAnimation:null, lastError:null, loadedAnimations:[], lastAnimationTrackNames:[]
};
let scene, camera, renderer, controls, mixer, character, baseCharacter, activeAction;
let grid, clock = new THREE.Clock(), currentId = 'bind';
let textures = {}, animationCache = new Map(), animationAssets = new Map(), autoIdle = false;
let targetRestByName = new Map();
let targetRestByObject = new WeakMap();

function setStatus(message) { $('statusText').textContent = message; }
function progress(value) { $('progressBar').style.width = Math.max(2, Math.min(100, value)) + '%'; }
function showLoading(title, hint) {
  $('loadingCard').classList.remove('hidden');
  $('loadingTitle').textContent = title;
  $('loadingHint').textContent = hint;
}
function hideLoading() { $('loadingCard').classList.add('hidden'); }
function setMapState(id, ok) {
  $(id).textContent = ok ? 'готово' : 'не найдено';
  $(id).style.color = ok ? '#b99a61' : '#ba6e61';
}
function setLabStatus(status, error = null) {
  lab.status = status;
  lab.lastError = error ? String(error.message || error) : null;
  setStatus(error ? 'Ошибка: ' + lab.lastError.slice(0, 70) : status);
}
function updateInspector(anim) {
  $('selectedName').textContent = anim.name;
  $('selectedFile').textContent = 'anim/' + anim.file;
  $('currentName').textContent = anim.name;
  $('loopToggle').checked = anim.loop;
}

function initScene() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x171719);
  scene.fog = new THREE.Fog(0x171719, 7, 18);
  camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
  camera.position.set(0, 1.85, -5.5);
  renderer = new THREE.WebGLRenderer({ antialias:true, alpha:false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  $('viewport').prepend(renderer.domElement);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 1, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.065;
  controls.minDistance = 2.2;
  controls.maxDistance = 9;
  controls.maxPolarAngle = Math.PI * 0.49;
  scene.add(new THREE.HemisphereLight(0xb8c1d0, 0x29211b, 1.65));
  const key = new THREE.DirectionalLight(0xffdfb2, 3.2);
  key.position.set(-3, 5, -4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -4; key.shadow.camera.right = 4;
  key.shadow.camera.top = 5; key.shadow.camera.bottom = -2;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x7589a9, 2);
  rim.position.set(3, 3, 4);
  scene.add(rim);
  const fill = new THREE.PointLight(0xa98250, 20, 8);
  fill.position.set(0, 1.3, -2.4);
  scene.add(fill);
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(5, 80),
    new THREE.MeshStandardMaterial({ color:0x1b1a19, roughness:0.92, metalness:0.08 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.015;
  floor.receiveShadow = true;
  scene.add(floor);
  grid = new THREE.GridHelper(12, 24, 0x5c4d37, 0x38332d);
  grid.position.y = 0.002;
  grid.material.transparent = true;
  grid.material.opacity = 0.22;
  scene.add(grid);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1.05, 0.008, 6, 100),
    new THREE.MeshBasicMaterial({ color:0x9b7a49, transparent:true, opacity:0.65 })
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.008;
  scene.add(ring);
  resize();
  window.addEventListener('resize', resize);
}
function resize() {
  if (!renderer) return;
  const box = $('viewport').getBoundingClientRect();
  const width = Math.max(1, box.width), height = Math.max(1, box.height);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}
function renderLoop() {
  requestAnimationFrame(renderLoop);
  const delta = Math.min(clock.getDelta(), 0.05);
  if (mixer) mixer.update(delta);
  if (controls) controls.update();
  if (renderer && scene && camera) renderer.render(scene, camera);
}

async function fetchArrayBuffer(url, label) {
  let response;
  try {
    response = await fetch(url.href, { cache:'no-store' });
  } catch (error) {
    throw new Error(label + ': сетевой запрос не выполнен. ' + error.message + ' URL: ' + url.href);
  }
  if (!response.ok) throw new Error(label + ': HTTP ' + response.status + '. URL: ' + url.href);
  const type = response.headers.get('content-type') || '';
  if (type.includes('text/html')) throw new Error(label + ': сервер вернул HTML вместо файла. URL: ' + url.href);
  const data = await response.arrayBuffer();
  if (data.byteLength < 1000) throw new Error(label + ': файл слишком маленький (' + data.byteLength + ' байт).');
  return data;
}

function loadTexture(url, colorSpace) {
  return new Promise((resolve, reject) => {
    new THREE.TextureLoader().load(url.href, (texture) => {
      texture.colorSpace = colorSpace;
      texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      resolve(texture);
    }, undefined, (error) => reject(new Error('Текстура не загружена: ' + url.href + ' (' + (error?.message || error) + ')')));
  });
}
function makeRoughnessFromGloss(glossTexture) {
  const img = glossTexture.image;
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || img.width;
  canvas.height = img.naturalHeight || img.height;
  const context = canvas.getContext('2d', { willReadFrequently:true });
  context.drawImage(img, 0, 0, canvas.width, canvas.height);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const gloss = (pixels.data[i] * 0.2126 + pixels.data[i+1] * 0.7152 + pixels.data[i+2] * 0.0722) / 255;
    const rough = Math.round((1 - gloss) * 255);
    pixels.data[i] = pixels.data[i+1] = pixels.data[i+2] = rough;
  }
  context.putImageData(pixels, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}
async function loadMaterialTextures() {
  const maps = [
    ['diffuse','Knight_Low_default_Diffuse.png',THREE.SRGBColorSpace,'diffuseState'],
    ['normal','Knight_Low_default_Normal.png',THREE.NoColorSpace,'normalState'],
    ['ao','default_Mixed_AO.png',THREE.NoColorSpace,'aoState'],
    ['gloss','Knight_Low_default_Glossiness.png',THREE.NoColorSpace,'roughState'],
    ['spec','Knight_Low_default_Specular.png',THREE.NoColorSpace,'specState']
  ];
  const results = await Promise.allSettled(maps.map(async ([key,file,space,state]) => {
    textures[key] = await loadTexture(new URL(file, REPO_ROOT), space);
    setMapState(state, true);
  }));
  results.forEach((result, index) => {
    if (result.status === 'rejected') {
      console.warn(result.reason);
      setMapState(maps[index][3], false);
    }
  });
  if (textures.gloss) {
    try { textures.roughness = makeRoughnessFromGloss(textures.gloss); }
    catch (error) { console.warn('Glossiness conversion skipped:', error); }
  }
}

function applyMaterialMaps(root) {
  let meshCount = 0, materialCount = 0;
  root.traverse((object) => {
    if (!object.isMesh) return;
    meshCount++;
    object.castShadow = true;
    object.receiveShadow = true;
    const geometry = object.geometry;
    if (geometry?.getAttribute('uv') && !geometry.getAttribute('uv2')) {
      geometry.setAttribute('uv2', geometry.getAttribute('uv').clone());
    }
    const convert = (source) => {
      const baseColor = source?.color ? source.color.clone() : new THREE.Color(0xffffff);
      const material = new THREE.MeshPhysicalMaterial({
        color:baseColor,
        map:textures.diffuse || source?.map || null,
        normalMap:textures.normal || null,
        aoMap:textures.ao || null,
        aoMapIntensity:1.15,
        roughnessMap:textures.roughness || null,
        specularIntensityMap:textures.spec || null,
        specularIntensity:0.7,
        roughness:0.82,
        metalness:0.08,
        side:THREE.DoubleSide
      });
      material.name = source?.name || 'Knight_PBR';
      if (source?.transparent) {
        material.transparent = true;
        material.opacity = source.opacity;
      }
      materialCount++;
      return material;
    };
    object.material = Array.isArray(object.material)
      ? object.material.map(convert)
      : convert(object.material);
  });
  if (meshCount === 0) throw new Error('В FBX нет ни одного Mesh. Файл модели повреждён или это не модель.');
  return { meshCount, materialCount };
}

async function loadCharacter() {
  showLoading('Загрузка FBX','Читаем отдельный файл модели. ZIP в браузере больше не нужен…');
  setLabStatus('downloading-model');
  progress(8);
  const buffer = await fetchArrayBuffer(MODEL_URL, 'Модель Knight_Ani.FBX');
  progress(36);
  showLoading('Разбор модели','FBXLoader строит геометрию, скелет и материалы…');
  let parsed;
  try {
    parsed = new FBXLoader().parse(buffer, MODEL_BASE.href);
  } catch (error) {
    throw new Error('FBXLoader не смог разобрать Knight_Ani.FBX: ' + (error.message || error));
  }
  if (!parsed) throw new Error('FBXLoader вернул пустой объект.');
  parsed.name = 'Kael_Knight';
  const bounds = new THREE.Box3().setFromObject(parsed);
  const size = bounds.getSize(new THREE.Vector3());
  if (!Number.isFinite(size.y) || size.y <= 0) throw new Error('У модели нет корректной высоты.');
  const scale = 1.8 / size.y;
  const center = bounds.getCenter(new THREE.Vector3());
  parsed.scale.setScalar(scale);
  parsed.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
  parsed.rotation.y = Math.PI;
  parsed.userData.restPosition = parsed.position.clone();

  const stats = applyMaterialMaps(parsed);
  character = parsed;

  // Restore the actual bind pose encoded by the FBX inverse-bind matrices
  // BEFORE caching transforms. The imported node defaults are not the
  // deformed mesh's neutral pose for this asset.
  character.updateMatrixWorld(true);
  const preparedSkeletons = new Set();
  character.traverse((object) => {
    if (object.isSkinnedMesh && object.skeleton && !preparedSkeletons.has(object.skeleton)) {
      preparedSkeletons.add(object.skeleton);
      object.skeleton.pose();
    }
  });
  character.updateMatrixWorld(true);

  targetRestByName = new Map();
  targetRestByObject = new WeakMap();
  character.traverse((object) => {
    const rest = {
      node:object,
      position:object.position.clone(),
      quaternion:object.quaternion.clone(),
      scale:object.scale.clone()
    };
    targetRestByObject.set(object, rest);
    if (object.name && !targetRestByName.has(object.name)) {
      targetRestByName.set(object.name, rest);
    }
  });
  lab.boneNames = [];
  lab.nodeNames = [];
  character.traverse((object) => {
    if (object.name) lab.nodeNames.push(object.name);
    if (object.isBone) lab.boneNames.push(object.name);
  });
  baseCharacter = parsed;
  lab.restoreBindPose = () => {
    if (!baseCharacter) return;
    if (mixer) {
      mixer.stopAllAction();
      if (character) mixer.uncacheRoot(character);
    }
    mixer = null;
    activeAction = null;
    if (character && character !== baseCharacter) scene.remove(character);
    character = baseCharacter;
    if (!character.parent) scene.add(character);
    character.traverse((object) => {
      const rest = targetRestByObject.get(object);
      if (!rest) return;
      object.position.copy(rest.position);
      object.quaternion.copy(rest.quaternion);
      object.scale.copy(rest.scale);
    });
    character.updateMatrixWorld(true);
    const poseBounds = new THREE.Box3().setFromObject(character);
    lab.poseMinY = poseBounds.min.y;
    lab.poseMaxY = poseBounds.max.y;
    lab.poseHeight = poseBounds.max.y - poseBounds.min.y;
    $('sceneLabel').textContent = 'KNIGHT MODEL · ' + lab.meshCount + ' MESHES';
    currentId = 'bind';
    lab.activeAnimation = 'bind';
    lab.status = 'bind-pose';
    $('playBtn').textContent = '▶';
  };
  scene.add(character);
  mixer = new THREE.AnimationMixer(character);
  mixer.addEventListener('finished', (event) => {
    if (autoIdle && event.action === activeAction && currentId !== 'idle') selectAnimation('idle');
  });
  lab.modelLoaded = true;
  lab.meshCount = stats.meshCount;
  lab.status = 'model-loaded';
  $('sceneLabel').textContent = 'KNIGHT MODEL · ' + stats.meshCount + ' MESHES';
  $('diagnostics').textContent = 'Модель загружена: ' + stats.meshCount + ' мешей. Подключаем PBR-карты…';
  progress(58);

  // The mesh is already in the scene. Texture errors never prevent the character from appearing.
  showLoading('Наложение текстур','Модель уже в сцене. Загружаем PBR-карты…');
  await loadMaterialTextures();
  const finalStats = applyMaterialMaps(character);
  $('sceneLabel').textContent = 'KNIGHT MODEL · ' + finalStats.meshCount + ' MESHES';
  $('diagnostics').textContent = 'Готово: ' + finalStats.meshCount + ' мешей, ' + finalStats.materialCount + ' материалов.';
  progress(100);
  hideLoading();
  setLabStatus('model-ready');
}

function renderAnimationList(filter = '') {
  const list = $('animList');
  list.innerHTML = '';
  const entries = [
    { id:'bind', name:'Стойка · без анимации', file:'Bind Pose', loop:false, isBindPose:true },
    ...ANIMATIONS
  ];
  const shown = entries.filter((anim) => (anim.name + ' ' + anim.file).toLowerCase().includes(filter.toLowerCase()));
  $('animCount').textContent = ANIMATIONS.length + ' CLIPS';
  shown.forEach((anim) => {
    const index = anim.isBindPose ? -1 : ANIMATIONS.indexOf(anim);
    const button = document.createElement('button');
    button.className = 'anim-item' + (anim.id === currentId ? ' active' : '');
    button.type = 'button';
    button.dataset.animationId = anim.id;
    button.innerHTML = '<span class="anim-index">' + (anim.isBindPose ? '↺' : String(index + 1).padStart(2, '0')) +
      '</span><span class="anim-label">' + anim.name + '<small class="anim-file">' + anim.file + '</small></span>';
    button.addEventListener('click', () => selectAnimation(anim.id));
    list.appendChild(button);
  });
  if (!shown.length) list.innerHTML = '<div class="inspector-note">Ничего не найдено.</div>';
}

function findSkinnedMesh(root) {
  let result = null;
  root?.traverse((object) => {
    if (!result && object.isSkinnedMesh && object.skeleton) result = object;
  });
  return result;
}

function collectNodesByName(root) {
  const map = new Map();
  root.traverse((object) => {
    if (object.name && !map.has(object.name)) map.set(object.name, object);
  });
  return map;
}

function retargetClipToCharacter(sourceRoot, sourceClip, animationName) {
  if (!character) return sourceClip;

  const sourceNodes = collectNodesByName(sourceRoot);
  const targetNodes = collectNodesByName(character);
  const tracks = [];
  let matched = 0;
  let unmatched = 0;
  const diagnosticBones = [];

  for (const track of sourceClip.tracks) {
    const splitAt = track.name.lastIndexOf('.');
    if (splitAt <= 0) {
      tracks.push(track.clone());
      continue;
    }

    const nodeName = track.name.slice(0, splitAt);
    const property = track.name.slice(splitAt + 1);
    const sourceNode = sourceNodes.get(nodeName);
    const targetNode = targetNodes.get(nodeName);
    const targetRest = targetRestByName.get(nodeName);

    if (!sourceNode || !targetNode || !targetRest) {
      unmatched++;
      tracks.push(track.clone());
      continue;
    }

    matched++;
    if (diagnosticBones.length < 8 && (property === 'quaternion' || property === 'position')) {
      diagnosticBones.push({
        bone:nodeName,
        property,
        sourcePosition:sourceNode.position?.toArray(),
        targetPosition:targetRest.position?.toArray(),
        sourceQuaternion:sourceNode.quaternion?.toArray(),
        targetQuaternion:targetRest.quaternion?.toArray()
      });
    }

    if (property === 'quaternion' && sourceNode.quaternion && targetNode.quaternion) {
      const sourceRest = sourceNode.quaternion.clone().normalize();
      const targetRestQuaternion = targetRest.quaternion.clone().normalize();
      const correction = targetRestQuaternion.multiply(sourceRest.invert()).normalize();
      const values = new Float32Array(track.values.length);

      for (let i = 0; i < track.values.length; i += 4) {
        const animated = new THREE.Quaternion().fromArray(track.values, i);
        correction.clone().multiply(animated).normalize().toArray(values, i);
      }
      tracks.push(new THREE.QuaternionKeyframeTrack(
        track.name, track.times, values, track.getInterpolation()
      ));
      continue;
    }

    if (property === 'position' && sourceNode.position && targetNode.position) {
      const values = new Float32Array(track.values.length);
      for (let i = 0; i < track.values.length; i += 3) {
        values[i] = targetRest.position.x + (track.values[i] - sourceNode.position.x);
        values[i + 1] = targetRest.position.y + (track.values[i + 1] - sourceNode.position.y);
        values[i + 2] = targetRest.position.z + (track.values[i + 2] - sourceNode.position.z);
      }
      tracks.push(new THREE.VectorKeyframeTrack(
        track.name, track.times, values, track.getInterpolation()
      ));
      continue;
    }

    if (property === 'scale' && sourceNode.scale && targetNode.scale) {
      const values = new Float32Array(track.values.length);
      for (let i = 0; i < track.values.length; i += 3) {
        values[i] = sourceNode.scale.x !== 0 ? targetRest.scale.x * track.values[i] / sourceNode.scale.x : track.values[i];
        values[i + 1] = sourceNode.scale.y !== 0 ? targetRest.scale.y * track.values[i + 1] / sourceNode.scale.y : track.values[i + 1];
        values[i + 2] = sourceNode.scale.z !== 0 ? targetRest.scale.z * track.values[i + 2] / sourceNode.scale.z : track.values[i + 2];
      }
      tracks.push(new THREE.VectorKeyframeTrack(
        track.name, track.times, values, track.getInterpolation()
      ));
      continue;
    }

    tracks.push(track.clone());
  }

  sourceRoot.updateMatrixWorld(true);
  character.updateMatrixWorld(true);
  const worldInfo = (node) => {
    if (!node) return null;
    const position = node.getWorldPosition(new THREE.Vector3()).toArray();
    const quaternion = node.getWorldQuaternion(new THREE.Quaternion()).toArray();
    return {
      parent:node.parent?.name || null,
      localPosition:node.position.toArray(),
      localQuaternion:node.quaternion.toArray(),
      worldPosition:position,
      worldQuaternion:quaternion
    };
  };
  const criticalBones = ['Body_Low','Leg_High_R','Leg_Low_R','Foot_R','Leg_High_L','Leg_Low_L','Foot_L','Weapon','Shield','Hnad_R','Hand_L'];
  const critical = {};
  for (const name of criticalBones) {
    critical[name] = {
      source:worldInfo(sourceNodes.get(name)),
      target:worldInfo(targetNodes.get(name)),
      cachedTargetRest:targetRestByName.has(name) ? {
        position:targetRestByName.get(name).position.toArray(),
        quaternion:targetRestByName.get(name).quaternion.toArray()
      } : null
    };
  }
  const propTracks = sourceClip.tracks.filter((track) => /^(Weapon|Shield|Leg_High_R|Leg_Low_R|Foot_R|Leg_High_L|Leg_Low_L|Foot_L)\\./.test(track.name)).map((track) => ({
    name:track.name,
    valueSize:track.getValueSize(),
    first:Array.from(track.values.slice(0, track.getValueSize())),
    middle:Array.from(track.values.slice(Math.floor(track.values.length / track.getValueSize() / 2) * track.getValueSize(), Math.floor(track.values.length / track.getValueSize() / 2) * track.getValueSize() + track.getValueSize())),
    last:Array.from(track.values.slice(-track.getValueSize()))
  }));
  lab.lastRetargetStats = { animation:animationName, matchedTracks:matched, unmatchedTracks:unmatched, sourceNodes:sourceNodes.size, targetNodes:targetNodes.size, diagnosticBones, critical, propTracks };
  const retargeted = new THREE.AnimationClip(
    animationName,
    sourceClip.duration,
    tracks,
    sourceClip.blendMode
  );
  return retargeted;
}

async function getAnimationAsset(anim) {
  if (animationAssets.has(anim.id)) return animationAssets.get(anim.id);

  const url = new URL(encodeURIComponent(anim.file), ANIM_DIR);
  const buffer = await fetchArrayBuffer(url, 'FBX-анимация ' + anim.file);
  let root;
  try {
    root = new FBXLoader().parse(buffer, ANIM_DIR.href);
  } catch (error) {
    throw new Error('Не удалось разобрать ' + anim.file + ': ' + (error.message || error));
  }
  if (!root.animations?.length) throw new Error('В ' + anim.file + ' не найден Animation Clip.');

  const skin = findSkinnedMesh(root);
  if (!skin?.skeleton?.bones?.length) {
    throw new Error('В ' + anim.file + ' нет полноценного SkinnedMesh. Не могу безопасно проиграть этот FBX.');
  }

  // The animation FBXs are complete animated character exports, not bare
  // animation-only clips. Use their OWN mesh + skeleton + animation together.
  // This avoids transferring raw local bone rotations onto a different FBX rig.
  const sourceClip = root.animations[0].clone();
  sourceClip.name = anim.name;

  const bounds = new THREE.Box3().setFromObject(root);
  const size = bounds.getSize(new THREE.Vector3());
  if (!Number.isFinite(size.y) || size.y <= 0) {
    throw new Error('У модели в ' + anim.file + ' некорректная геометрия.');
  }
  const center = bounds.getCenter(new THREE.Vector3());
  const scale = 1.8 / size.y;
  root.scale.setScalar(scale);
  root.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
  root.rotation.y = Math.PI;
  root.updateMatrixWorld(true);

  const materialStats = applyMaterialMaps(root);
  const asset = {
    root,
    clip:sourceClip,
    meshCount:materialStats.meshCount,
    materialCount:materialStats.materialCount,
    boneCount:skin.skeleton.bones.length
  };
  if (asset.meshCount < 1) throw new Error('В ' + anim.file + ' не найдена геометрия персонажа.');

  animationAssets.set(anim.id, asset);
  lab.lastRetargetStats = {
    animation:anim.name,
    method:'native-fbx',
    sourceMesh:skin.name || '(unnamed)',
    sourceBones:asset.boneCount,
    sourceTracks:sourceClip.tracks.length,
    meshCount:asset.meshCount,
    materialCount:asset.materialCount
  };
  lab.loadedAnimations = Array.from(animationAssets.keys());
  return asset;
}

function playClip(asset, anim) {
  if (!asset?.root || !asset?.clip) throw new Error('FBX-модель анимации не загружена.');

  if (mixer) {
    mixer.stopAllAction();
    if (character) mixer.uncacheRoot(character);
  }
  if (character && character !== baseCharacter) scene.remove(character);
  if (character === baseCharacter) scene.remove(baseCharacter);

  // Every animation is played on the mesh and rig from its own FBX file.
  // The same texture maps are applied to every imported character model.
  character = asset.root;
  scene.add(character);
  character.updateMatrixWorld(true);
  mixer = new THREE.AnimationMixer(character);
  mixer.addEventListener('finished', (event) => {
    if (autoIdle && event.action === activeAction && currentId !== 'idle') selectAnimation('idle');
  });

  activeAction = null;
  const action = mixer.clipAction(asset.clip, character);
  const shouldLoop = $('loopToggle').checked;
  action.reset();
  action.enabled = true;
  action.setEffectiveTimeScale(Number($('speed').value));
  action.setLoop(shouldLoop ? THREE.LoopRepeat : THREE.LoopOnce, shouldLoop ? Infinity : 1);
  action.clampWhenFinished = $('clampToggle').checked || !shouldLoop;
  action.fadeIn(0.08);
  action.play();

  activeAction = action;
  $('playBtn').textContent = 'Ⅱ';
  currentId = anim.id;
  lab.activeAnimation = anim.id;
  lab.status = 'playing:' + anim.id;
  lab.meshCount = asset.meshCount;
  lab.lastRetargetStats = {
    animation:anim.name,
    method:'native-fbx',
    sourceBones:asset.boneCount,
    sourceTracks:asset.clip.tracks.length,
    meshCount:asset.meshCount,
    materialCount:asset.materialCount
  };
  $('sceneLabel').textContent = 'ANIMATED FBX · ' + asset.meshCount + ' MESHES';
  $('diagnostics').textContent = 'Исходная модель и её родной скелет из ' + anim.file + ' · ' + asset.boneCount + ' костей · текстуры применены.';
  lab.loadedAnimations = Array.from(animationAssets.keys());
  updateInspector(anim);
  renderAnimationList($('search').value);
  setStatus('Нативная FBX-анимация · ' + anim.name);
}

async function selectAnimation(id) {
  if (id === 'bind') {
    if (!baseCharacter || !lab.restoreBindPose) return;
    lab.restoreBindPose();
    const rest = { id:'bind', name:'Стойка · без анимации', file:'Bind Pose' };
    $('selectedName').textContent = rest.name;
    $('selectedFile').textContent = rest.file;
    $('currentName').textContent = rest.name;
    $('diagnostics').textContent = 'Исходная нейтральная стойка основной модели Knight_Ani.FBX.';
    renderAnimationList($('search').value);
    hideLoading();
    setStatus('Нейтральная стойка');
    return;
  }

  const anim = ANIMATIONS.find((item) => item.id === id);
  if (!anim) return;
  updateInspector(anim);
  renderAnimationList($('search').value);
  showLoading('Загрузка модели и анимации', anim.file);
  try {
    const asset = await getAnimationAsset(anim);
    playClip(asset, anim);
    $('diagnostics').textContent = 'Нативная анимация: ' + asset.clip.tracks.length + ' tracks · ' +
      asset.clip.duration.toFixed(2) + ' сек. · ' + asset.boneCount + ' костей.';
    hideLoading();
  } catch (error) {
    hideLoading();
    $('diagnostics').textContent = error.message;
    lab.lastError = error.message;
    lab.status = 'animation-error';
    setStatus('Ошибка FBX');
    console.error(error);
  }
}

function togglePlayback() {
  if (!activeAction) return;
  activeAction.paused = !activeAction.paused;
  $('playBtn').textContent = activeAction.paused ? '▶' : 'Ⅱ';
}
function restartAnimation() {
  if (!activeAction) return;
  activeAction.reset();
  activeAction.play();
  activeAction.paused = false;
  $('playBtn').textContent = 'Ⅱ';
}
function bindUI() {
  $('search').addEventListener('input', (event) => renderAnimationList(event.target.value));
  $('playBtn').addEventListener('click', togglePlayback);
  $('restartBtn').addEventListener('click', restartAnimation);
  $('speed').addEventListener('input', (event) => {
    const value = Number(event.target.value);
    $('speedValue').textContent = value.toFixed(2).replace(/0$/, '') + '×';
    if (activeAction) activeAction.setEffectiveTimeScale(value);
  });
  $('loopToggle').addEventListener('change', () => {
    const anim = ANIMATIONS.find((item) => item.id === currentId);
    if (anim && animationAssets.has(anim.id)) selectAnimation(anim.id);
  });
  $('clampToggle').addEventListener('change', () => {
    if (activeAction) activeAction.clampWhenFinished = $('clampToggle').checked;
  });
  $('autoIdleToggle').addEventListener('change', (event) => { autoIdle = event.target.checked; });
  $('resetCamera').addEventListener('click', () => {
    camera.position.set(0, 1.85, -5.5);
    controls.target.set(0, 1, 0);
    controls.update();
  });
  $('toggleGrid').addEventListener('click', () => { grid.visible = !grid.visible; });
  window.addEventListener('keydown', (event) => {
    if (['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)) return;
    if (event.code === 'Space') { event.preventDefault(); togglePlayback(); }
    else if (event.key.toLowerCase() === 'r') restartAnimation();
    else if (/^[1-9]$/.test(event.key)) {
      const anim = ANIMATIONS[Number(event.key) - 1];
      if (anim) selectAnimation(anim.id);
    }
  });
}
async function boot() {
  renderAnimationList();
  bindUI();
  initScene();
  renderLoop();
  try {
    await loadCharacter();
    await selectAnimation('bind');
  } catch (error) {
    console.error(error);
    lab.status = 'error';
    lab.lastError = error.message || String(error);
    setStatus('Ошибка загрузки');
    showLoading('Модель не загрузилась', lab.lastError);
    $('loadingHint').textContent = lab.lastError;
    $('diagnostics').textContent = lab.lastError;
  }
}
boot();

// Rig diagnostics build marker.
