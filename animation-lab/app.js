import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';

const $ = (id) => document.getElementById(id);
const ROOT = new URL('../', import.meta.url);
const MODEL_ARCHIVE = '1b5bbda1d0254074ad1657d24df19365.zip.zip';
const ANIMATIONS = [
  { id:'idle', name:'Idle', file:'idle.fbx', loop:true, group:'Основные' },
  { id:'strafe', name:'Strafe', file:'strafe.fbx', loop:true, group:'Движение' },
  { id:'run', name:'Sword And Shield Run', file:'Sword And Shield Run.fbx', loop:true, group:'Движение' },
  { id:'turn', name:'Разворот на 180°', file:'разворот на 180.fbx', loop:false, group:'Движение' },
  { id:'block', name:'Sword And Shield Block', file:'Sword And Shield Block.fbx', loop:true, group:'Защита' },
  { id:'cast', name:'Sword And Shield Casting', file:'Sword And Shield Casting.fbx', loop:false, group:'Способности' },
  { id:'slash', name:'Slash · шаг вперёд', file:'Slash чуть чуть в перед уходит.fbx', loop:false, group:'Атаки' },
  { id:'kick', name:'Sword And Shield Kick', file:'Sword And Shield Kick.fbx', loop:false, group:'Атаки' },
  { id:'combo', name:'Комбо', file:'комбо.fbx', loop:false, group:'Атаки' },
  { id:'jump', name:'Удар в прыжке', file:'удар в прыжке уходит в перед на метра 2.fbx', loop:false, group:'Атаки' },
  { id:'hit', name:'Удар', file:'удар.fbx', loop:false, group:'Атаки' },
  { id:'hitHead', name:'Урон в голову', file:'урон в голову.fbx', loop:false, group:'Получение урона' },
  { id:'hitBody', name:'Урон в корпус', file:'урон в пузо.fbx', loop:false, group:'Получение урона' },
  { id:'death', name:'Смерть', file:'смерть.fbx', loop:false, group:'Получение урона' }
];

let scene, camera, renderer, controls, mixer, character, activeAction, currentId = 'idle';
let grid, clock = new THREE.Clock(), animationCache = new Map(), textures = {};
let autoIdle = false;

function setStatus(message) { $('statusText').textContent = message; }
function progress(value) { $('progressBar').style.width = Math.max(2, Math.min(100, value)) + '%'; }
function showLoading(title, hint) {
  $('loadingCard').classList.remove('hidden');
  $('loadingTitle').textContent = title;
  $('loadingHint').textContent = hint;
}
function hideLoading() { $('loadingCard').classList.add('hidden'); }
function assetUrl(path) { return new URL(path, ROOT).href; }
function setMapState(id, ok) {
  $(id).textContent = ok ? 'готово' : 'ошибка';
  $(id).style.color = ok ? '#b99a61' : '#ba6e61';
}
function addScene() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x171719);
  scene.fog = new THREE.Fog(0x171719, 7, 18);
  camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
  camera.position.set(0, 1.85, 5.5);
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

  const hemi = new THREE.HemisphereLight(0xb8c1d0, 0x29211b, 1.65);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffdfb2, 3.2);
  key.position.set(-3, 5, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -4; key.shadow.camera.right = 4;
  key.shadow.camera.top = 5; key.shadow.camera.bottom = -2;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x7589a9, 2.0);
  rim.position.set(3, 3, -4); scene.add(rim);
  const fill = new THREE.PointLight(0xa98250, 20, 8);
  fill.position.set(0, 1.3, 2.4); scene.add(fill);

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
  const w = Math.max(1, box.width), h = Math.max(1, box.height);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
function renderLoop() {
  requestAnimationFrame(renderLoop);
  const delta = Math.min(clock.getDelta(), 0.05);
  if (mixer) mixer.update(delta);
  controls?.update();
  if (renderer && scene && camera) renderer.render(scene, camera);
}
async function getZipLibrary() {
  if (window.JSZip?.loadAsync) return window.JSZip;
  try {
    const module = await import('https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm');
    const library = module.default || module.JSZip || module;
    if (library?.loadAsync) return library;
  } catch (error) {
    console.warn('JSZip ESM fallback failed', error);
  }
  throw new Error('Не удалось загрузить JSZip. Проверь интернет или доступ к cdn.jsdelivr.net.');
}
function loadTextureFromBlob(blob, colorSpace = THREE.NoColorSpace) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    new THREE.TextureLoader().load(objectUrl, (texture) => {
      URL.revokeObjectURL(objectUrl);
      texture.colorSpace = colorSpace;
      texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      resolve(texture);
    }, undefined, (error) => {
      URL.revokeObjectURL(objectUrl);
      reject(error);
    });
  });
}
function makeRoughnessFromGloss(glossTexture) {
  const img = glossTexture.image;
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || img.width;
  canvas.height = img.naturalHeight || img.height;
  const ctx = canvas.getContext('2d', { willReadFrequently:true });
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  for (let i=0; i<pixels.data.length; i+=4) {
    const gloss = (pixels.data[i] * 0.2126 + pixels.data[i+1] * 0.7152 + pixels.data[i+2] * 0.0722) / 255;
    const rough = Math.round((1 - gloss) * 255);
    pixels.data[i] = pixels.data[i+1] = pixels.data[i+2] = rough;
  }
  ctx.putImageData(pixels, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}
async function loadMaterialTextures(zip) {
  const jobs = [
    ['diffuse','Knight_Low_default_Diffuse.png',THREE.SRGBColorSpace,'diffuseState'],
    ['normal','Knight_Low_default_Normal.png',THREE.NoColorSpace,'normalState'],
    ['ao','default_Mixed_AO.png',THREE.NoColorSpace,'aoState'],
    ['gloss','Knight_Low_default_Glossiness.png',THREE.NoColorSpace,'roughState'],
    ['spec','Knight_Low_default_Specular.png',THREE.NoColorSpace,'specState'],
    ['height','Knight_Low_default_Height.png',THREE.NoColorSpace,null]
  ];
  await Promise.all(jobs.map(async ([key,file,space,state]) => {
    try {
      const entry = zip.file(file);
      if (!entry) throw new Error('Файл не найден в ZIP: ' + file);
      const blob = await entry.async('blob');
      textures[key] = await loadTextureFromBlob(blob, space);
      if (state) setMapState(state, true);
    } catch (error) {
      console.warn('Texture failed:', file, error);
      if (state) setMapState(state, false);
    }
  }));
  if (textures.gloss) {
    try { textures.roughness = makeRoughnessFromGloss(textures.gloss); }
    catch (error) { console.warn('Glossiness conversion failed', error); }
  }
}
function applyTextures(root) {
  let meshCount = 0, materialCount = 0;
  root.traverse((object) => {
    if (!object.isMesh) return;
    meshCount++;
    object.castShadow = true;
    object.receiveShadow = true;
    const uv = object.geometry?.getAttribute('uv');
    if (uv && !object.geometry.getAttribute('uv2')) object.geometry.setAttribute('uv2', uv.clone());
    const apply = (material) => {
      if (!material) return material;
      const color = material.color ? material.color.clone() : new THREE.Color(0xffffff);
      const standard = new THREE.MeshStandardMaterial({
        color, map:textures.diffuse || material.map || null,
        normalMap:textures.normal || material.normalMap || null,
        aoMap:textures.ao || null, aoMapIntensity:1.15,
        roughnessMap:textures.roughness || null,
        metalnessMap:textures.spec || null,
        bumpMap:textures.height || null, bumpScale:0.018,
        roughness:0.8, metalness:0.12,
        side:THREE.DoubleSide
      });
      standard.name = material.name || 'Knight_PBR';
      standard.skinning = true;
      if (material.transparent) { standard.transparent = true; standard.opacity = material.opacity; }
      materialCount++;
      return standard;
    };
    object.material = Array.isArray(object.material) ? object.material.map(apply) : apply(object.material);
  });
  return { meshCount, materialCount };
}
async function loadCharacter() {
  showLoading('Загрузка архива','Скачиваем модель и карты материалов…');
  setStatus('Загружаем архив модели');
  const archiveUrl = assetUrl(MODEL_ARCHIVE);
  let response;
  try {
    response = await fetch(archiveUrl, { cache:'no-store' });
  } catch (error) {
    throw new Error('Не удалось открыть архив модели по адресу ' + archiveUrl + '. ' + error.message);
  }
  if (!response.ok) throw new Error('Архив не найден: HTTP ' + response.status + ' — ' + archiveUrl);
  const zipData = await response.arrayBuffer();
  if (zipData.byteLength < 1000) throw new Error('Архив модели пустой или скачался не полностью.');
  progress(24);
  const JSZipLibrary = await getZipLibrary();
  showLoading('Распаковка FBX','Извлекаем Knight_Ani.FBX из архива…');
  const zip = await JSZipLibrary.loadAsync(zipData);
  const modelEntry = zip.file('Knight_Ani.FBX');
  if (!modelEntry) {
    const names = Object.keys(zip.files || {}).slice(0, 12).join(', ');
    throw new Error('В архиве не найден Knight_Ani.FBX. Файлы внутри: ' + (names || 'список пуст'));
  }
  const fbxBuffer = await modelEntry.async('arraybuffer');
  if (fbxBuffer.byteLength < 1000) throw new Error('Knight_Ani.FBX распакован некорректно.');
  progress(48);
  showLoading('Создание персонажа','Читаем геометрию, кости и скелет…');
  const loader = new FBXLoader();
  character = loader.parse(fbxBuffer, ROOT.href);
  if (!character) throw new Error('FBXLoader не вернул объект персонажа.');
  character.name = 'Kael_Knight';
  const bounds = new THREE.Box3().setFromObject(character);
  const size = bounds.getSize(new THREE.Vector3());
  if (!Number.isFinite(size.y) || size.y <= 0) throw new Error('У модели пустая геометрия или некорректный масштаб.');
  const scale = 1.8 / size.y;
  character.scale.setScalar(scale);
  character.position.x = -(bounds.min.x + bounds.max.x) * 0.5 * scale;
  character.position.z = -(bounds.min.z + bounds.max.z) * 0.5 * scale;
  character.position.y = -bounds.min.y * scale;
  const basicStats = applyTextures(character);
  scene.add(character);
  mixer = new THREE.AnimationMixer(character);
  mixer.addEventListener('finished', (event) => {
    if (autoIdle && event.action === activeAction && currentId !== 'idle') selectAnimation('idle');
  });
  $('sceneLabel').textContent = 'KNIGHT MODEL · ' + basicStats.meshCount + ' MESHES';
  hideLoading();
  progress(58);
  setStatus('Модель загружена · применяем текстуры');
  $('diagnostics').textContent = 'Геометрия загружена: ' + basicStats.meshCount + ' мешей. Подключаем карты материалов из того же ZIP-архива…';

  try {
    showLoading('Применение текстур','Загружаем Diffuse, Normal, AO, Glossiness, Specular и Height…');
    await loadMaterialTextures(zip);
    const stats = applyTextures(character);
    $('sceneLabel').textContent = 'KNIGHT MODEL · ' + stats.meshCount + ' MESHES';
    $('diagnostics').textContent = 'Готово: ' + stats.meshCount + ' мешей, ' + stats.materialCount + ' материалов. Карты берутся из ZIP, без повторного скачивания.';
    progress(100);
  } catch (error) {
    console.warn('Material setup failed', error);
    $('diagnostics').textContent = 'Модель загружена, но текстуры не применились: ' + error.message;
  }
  hideLoading();
  setStatus('Персонаж готов');
}
function renderAnimationList(filter='') {
  const list = $('animList');
  list.innerHTML = '';
  const shown = ANIMATIONS.filter((a) => (a.name+' '+a.file+' '+a.group).toLowerCase().includes(filter.toLowerCase()));
  $('animCount').textContent = ANIMATIONS.length + ' CLIPS';
  shown.forEach((anim) => {
    const index = ANIMATIONS.indexOf(anim);
    const button = document.createElement('button');
    button.className = 'anim-item' + (anim.id === currentId ? ' active' : '');
    button.type = 'button';
    button.innerHTML = '<span class="anim-index">' + String(index+1).padStart(2,'0') + '</span><span class="anim-label">' + anim.name + '<small class="anim-file">' + anim.file + '</small></span>';
    button.addEventListener('click', () => selectAnimation(anim.id));
    list.appendChild(button);
  });
  if (!shown.length) list.innerHTML = '<div class="inspector-note">Ничего не найдено.</div>';
}
async function getAnimationClip(anim) {
  if (animationCache.has(anim.id)) return animationCache.get(anim.id);
  const url = assetUrl('anim/' + encodeURIComponent(anim.file));
  const response = await fetch(url);
  if (!response.ok) throw new Error('Не удалось загрузить ' + anim.file + ' (HTTP ' + response.status + ')');
  const data = await response.arrayBuffer();
  const loader = new FBXLoader();
  const source = loader.parse(data, ROOT.href);
  if (!source.animations || !source.animations.length) throw new Error('В ' + anim.file + ' не найден animation clip.');
  const clip = source.animations[0].clone();
  clip.name = anim.name;
  animationCache.set(anim.id, clip);
  return clip;
}
function playClip(clip, anim, restart = true) {
  if (!mixer || !character) return;
  const previous = activeAction;
  const action = mixer.clipAction(clip, character);
  const loop = $('loopToggle').checked;
  action.reset();
  action.enabled = true;
  action.setEffectiveTimeScale(Number($('speed').value));
  action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
  action.clampWhenFinished = $('clampToggle').checked || !loop;
  action.fadeIn(0.18);
  action.play();
  if (previous && previous !== action) previous.fadeOut(0.16);
  activeAction = action;
  $('playBtn').textContent = 'Ⅱ';
  if (!restart && action.isRunning()) action.paused = false;
  setStatus('Воспроизведение · ' + anim.name);
}
async function selectAnimation(id) {
  const anim = ANIMATIONS.find((a) => a.id === id);
  if (!anim || !mixer) return;
  currentId = id;
  $('currentName').textContent = anim.name;
  $('selectedName').textContent = anim.name;
  $('selectedFile').textContent = 'anim/' + anim.file;
  $('loopToggle').checked = anim.loop;
  renderAnimationList($('search').value);
  showLoading('Загрузка анимации',anim.file);
  setStatus('Читаем FBX-клип');
  try {
    const clip = await getAnimationClip(anim);
    playClip(clip, anim);
    $('diagnostics').textContent = 'Клип загружен: ' + clip.tracks.length + ' animation tracks · ' + clip.duration.toFixed(2) + ' сек.';
    hideLoading();
  } catch (error) {
    console.error(error);
    showLoading('Ошибка загрузки',error.message);
    $('loadingHint').textContent = error.message;
    $('diagnostics').textContent = error.message + ' Проверь, что репозиторий загружен целиком и запущен через локальный сервер.';
    setStatus('Ошибка FBX');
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
  $('search').addEventListener('input', (e) => renderAnimationList(e.target.value));
  $('playBtn').addEventListener('click', togglePlayback);
  $('restartBtn').addEventListener('click', restartAnimation);
  $('speed').addEventListener('input', (e) => {
    const value = Number(e.target.value);
    $('speedValue').textContent = value.toFixed(2).replace(/0$/,'') + '×';
    if (activeAction) activeAction.setEffectiveTimeScale(value);
  });
  $('loopToggle').addEventListener('change', () => {
    const anim = ANIMATIONS.find((a) => a.id === currentId);
    if (anim && animationCache.has(anim.id)) playClip(animationCache.get(anim.id), anim);
  });
  $('clampToggle').addEventListener('change', () => {
    if (activeAction) activeAction.clampWhenFinished = $('clampToggle').checked;
  });
  $('autoIdleToggle').addEventListener('change', (e) => { autoIdle = e.target.checked; });
  $('resetCamera').addEventListener('click', () => {
    camera.position.set(0,1.85,5.5);
    controls.target.set(0,1,0);
    controls.update();
  });
  $('toggleGrid').addEventListener('click', () => { grid.visible = !grid.visible; });
  window.addEventListener('keydown', (event) => {
    if (['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)) return;
    if (event.code === 'Space') { event.preventDefault(); togglePlayback(); }
    else if (event.key.toLowerCase() === 'r') restartAnimation();
    else if (/^[1-9]$/.test(event.key)) {
      const anim = ANIMATIONS[Number(event.key)-1];
      if (anim) selectAnimation(anim.id);
    }
  });
}
async function boot() {
  renderAnimationList();
  addScene();
  bindUI();
  renderLoop();
  try {
    await loadCharacter();
    await selectAnimation('idle');
  } catch (error) {
    console.error(error);
    showLoading('Не удалось загрузить проект','Подробности: ' + error.message);
    $('loadingHint').textContent = error.message;
    $('diagnostics').textContent = (error.stack || error.message) + ' | ROOT: ' + ROOT.href;
    setStatus('Ошибка: ' + error.message.slice(0, 70));
  }
}
boot();
