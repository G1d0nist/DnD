// Объёмный вид стола (этапы 1, 2 и 5 графики). Правил здесь нет: модуль только рисует то, что ему отдаёт table.js.
// Слои 2D-поля (местность, области, досягаемость, туман, вспышки) ложатся на пол как текстуры,
// стены и препятствия поднимаются над клетками, существа — фигурки на подставках.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skinClone } from 'three/addons/utils/SkeletonUtils.js';

const MODEL_DIR = 'lab/models/';
// Имя существа → файл модели и рост в клетках (для размера «Средний»)
// (волк — по началу имени: «Гигантский паук-волк» и «Оборотень-волк» — другие существа)
// Персонажи игроков собираются из частей на общем скелете: тело по доспеху, голова по виду, оружие в правой руке.
// Есть головы человека, дварфа и драконорождённого; остальные виды берут голову человека, но свой рост и ширину.
// Оружие, щиты и луки сделаны в Blender из примитивов (lab/models/in/scripts/weapons.py), длинный меч — по сгенерированной модели.
const PC_HEAD = { 'Человек': 'human', 'Дварф': 'dwarf', 'Драконорождённый': 'dragonborn' };
// Тело — по надетому доспеху, без доспеха — по классу. Все тела на одном скелете (pc_rig), поэтому оружие и движения общие.
// Сделаны латы, кольчуга, кожаный доспех, мантия и варвар; недостающее тело заменяется ближайшим из готовых (PC_BODY_ALT)
const PC_BODY_HAVE = new Set(['plate', 'mail', 'leather', 'robe', 'barb']);
const PC_BODY_ALT = { monk: 'robe', clothes: 'leather' };
const PC_ARM_LIGHT = new Set(['padded', 'leather', 'studded']);
function pcBody(L) {
  const a = L.arm || '';
  const want = PC_HEAVY.has(a) && !/^(halfplate|breastplate)$/.test(a) ? 'plate' : a === 'hide' ? 'barb' : a && !PC_ARM_LIGHT.has(a) ? 'mail' : a ? 'leather'
    : /варвар/i.test(L.c || '') ? 'barb' : /монах/i.test(L.c || '') ? 'monk' : /волшебн|чародей|колдун|жрец|друид/i.test(L.c || '') ? 'robe' : 'clothes';
  return `pc_${PC_BODY_HAVE.has(want) ? want : PC_BODY_ALT[want] || 'plate'}`;
}
// Женские головы по виду (пол берётся из листа); пока нет — берётся общая голова вида
const PC_HEAD_F = {};
const PC_FORM = { 'Дварф': [0.84, 1.14], 'Гном': [0.66, 1], 'Полурослик': [0.68, 1], 'Голиаф': [1.2, 1.08], 'Орк': [1.1, 1.08], 'Драконорождённый': [1.1, 1.05] };
// Оружие по названию первой атаки (порядок важен: частные названия раньше общих). Лук — в левой руке, щит — на левом предплечье
const PC_WPN = [[/двуручн\S* меч|большой меч|фальшион|эспадон/i, 'greatsword'], [/рапир|шпаг/i, 'rapier'], [/скимитар|ятаган|сабл|шамшир/i, 'scimitar'],
  [/короткий меч|гладиус/i, 'shortsword'], [/кинжал|нож|серп|стилет|дротик/i, 'dagger'], [/меч|палаш|клинок/i, 'longsword'],
  [/секир|большой топор/i, 'greataxe'], [/ручной топор|метательн\S* топор|томагавк/i, 'handaxe'], [/топор/i, 'battleaxe'],
  [/моргенштерн|цеп/i, 'morningstar'], [/булав|шестопёр|пернач/i, 'mace'], [/палиц|дубин/i, 'club'], [/кирк|клевец/i, 'pick'],
  [/лёгкий молот|боевой молот/i, 'warhammer'], [/молот|кувалд/i, 'maul'], [/алебард|бердыш/i, 'halberd'], [/глеф|нагинат/i, 'glaive'],
  [/трезуб/i, 'trident'], [/длинное копьё|пика/i, 'pike'], [/копь|пилум|джавелин/i, 'spear'], [/посох/i, 'staff'],
  [/длинный лук/i, 'longbow'], [/лук/i, 'shortbow'], [/ручной арбалет/i, 'handxbow'], [/арбалет/i, 'crossbow']];
const PC_LEFT = new Set(['shortbow', 'longbow']);
// Двуручное оружие и лук не дают держать щит
const PC_BOTH = new Set(['greatsword', 'greataxe', 'maul', 'halberd', 'glaive', 'pike', 'staff', 'shortbow', 'longbow', 'crossbow']);
const PC_HEAVY = new Set(['ring', 'chain', 'splint', 'plate', 'halfplate', 'breastplate']);
function pcParts(L) {
  const [h, w] = PC_FORM[L.sp] || [1, 1];
  const k = (PC_WPN.find(([re]) => re.test(L.w || '')) || [])[1] || '';
  const parts = [[`pc_head_${(L.sex === 'f' && PC_HEAD_F[L.sp]) || PC_HEAD[L.sp] || 'human'}`, 'head']];
  if (k) parts.push([`wpn_${k}`, PC_LEFT.has(k) ? 'hand.L' : 'hand.R']);
  if (L.sh && !PC_BOTH.has(k)) parts.push([PC_HEAVY.has(L.arm) ? 'shield_heater' : 'shield_round', 'forearm.L']);
  // Движение для выстрела: лук — натянуть тетиву, арбалет — вскинуть к плечу
  return { body: pcBody(L), parts, shot: /^(short|long)bow$/.test(k) ? 'shoot' : /xbow$|crossbow$/.test(k) ? 'shootx' : '', h: 1.02 * h, w };
}
const MODELS = [[/гоблин/i, 'goblin', 0.9], [/^\s*(волк|лютоволк|ворг)/i, 'wolf', 0.62], [/бандит/i, 'bandit', 1.05]];
const PITCH = (55 * Math.PI) / 180, FOV = 35, WALL_H = 0.9, BASE_H = 0; // подставок нет — фигурки стоят прямо на полу
const BLOOM = [0.7, 0.5, 0.95]; // свечение: сила, радиус, порог яркости
const AMB = { bright: { hemi: 1.15, sun: 2.3, col: 0xffe6c4 }, dim: { hemi: 0.6, sun: 1.0, col: 0xc9b6d6 }, dark: { hemi: 0.5, sun: 0.6, col: 0x7f94d6 } };

export function create(wrap, api) {
  const CELL = api.CELL;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  // На телефонах — не больше 1,5 пикселя на точку экрана: на глаз разницы почти нет, а пикселей вдвое меньше
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.matchMedia && matchMedia('(pointer: coarse)').matches ? 1.5 : 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  const canvas = renderer.domElement; canvas.className = 'tbl-g3';
  const over = document.createElement('div'); over.className = 'tbl-g3-over';
  const fxBox = document.createElement('div'); fxBox.className = 'tbl-g3-fx';
  wrap.prepend(fxBox); wrap.prepend(over); wrap.prepend(canvas);

  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0a0806); scene.fog = new THREE.Fog(0x0a0806, 10, 100);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 600);
  // ---------- Сквозь препятствия ----------
  // Что стоит между камерой и своим персонажем (деревья, стены, скалы, мебель, крыши) — в круге вокруг него становится
  // «решётчато» прозрачным: часть точек не рисуется (к центру круга — больше), без сортировки прозрачного. Пол не трогаем
  // (только то, что выше 0,12 над полом), фигурки существ — тоже. Делается в шейдере любого освещаемого материала
  // ---------- Видимость (туман войны) — в шейдере ----------
  // Текстура «точка на клетку»: R — яркость клетки (видна ярко / в полумраке / разведана), G — известна ли клетка вообще.
  // Стены, предметы, скалы, мебель строятся один раз целиком, а темнеют и прячутся по этой текстуре — при переходе
  // персонажа в другую клетку ничего не пересобирается, меняется лишь она (и плавно перетекает к новой за ~0,3 с)
  const VIS = { tex: null, w: 0, h: 0, cur: null, tgt: null, data: null, on: false, moving: false, first: true };
  const SEE = { uSeeOn: { value: 0 }, uSeeC: { value: new THREE.Vector2() }, uSeeR: { value: 1 }, uSeeZ: { value: 0 }, uSeeCam: { value: new THREE.Matrix4() },
    uVis: { value: null }, uVisSize: { value: new THREE.Vector2(1, 1) }, uVisOn: { value: 0 }, uUnseen: { value: new THREE.Color(0x0a0806) } };
  const SEE_HEAD = `uniform float uSeeOn; uniform vec2 uSeeC; uniform float uSeeR; uniform float uSeeZ; uniform mat4 uSeeCam;
    uniform sampler2D uVis; uniform vec2 uVisSize; uniform float uVisOn; uniform vec3 uUnseen;
    const float SEE_B[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);`;
  // Яркость по клетке: боковые грани (стены, бочки) берут клетку перед собой — стену видно так же, как пол комнаты у неё.
  // Пол не трогаем (его накрывает слой тумана), только то, что выше пола
  const VIS_BODY = `if (uVisOn > 0.5) {
      vec3 vW = (uSeeCam * vec4(-vViewPosition, 1.0)).xyz;
      if (vW.y > 0.035) {
        vec3 vN = normalize(mat3(uSeeCam) * normal);
        vec2 vP = vW.xz + (abs(vN.y) < 0.6 ? normalize(vN.xz + 1e-5) * 0.45 : vec2(0.0));
        vec2 vv = texture2D(uVis, vP / uVisSize).rg;
        // Неразведанное не рисуется вовсе (как раньше — его не было), а проявляется «решёткой»: при открытии плавно возникает.
        // Рисовать ли — по своей клетке целиком (без сглаживания с соседними), иначе на краю видимости «решётка» стоит всегда
        float vg = texture2D(uVis, (floor(vP) + 0.5) / uVisSize).g;
        vec2 vq = mod(floor(gl_FragCoord.xy), 4.0);
        if ((SEE_B[int(vq.x + vq.y * 4.0)] + 0.5) / 16.0 > vg) discard;
        gl_FragColor.rgb *= vv.r;
      }
    }`;
  const SEE_BODY = `if (uSeeOn > 0.5 && gl_FragCoord.z < uSeeZ) {
      float sd = length(gl_FragCoord.xy - uSeeC) / uSeeR;
      if (sd < 1.0 && (uSeeCam * vec4(-vViewPosition, 1.0)).y > 0.12) {
        vec2 sq = mod(floor(gl_FragCoord.xy), 4.0);
        if ((SEE_B[int(sq.x + sq.y * 4.0)] + 0.5) / 16.0 >= mix(0.2, 1.0, smoothstep(0.45, 1.0, sd))) discard;
      }
    }`;
  function seeMat(m) {
    if (!m || m.userData.see || m.transparent || !(m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial)) return;
    m.userData.see = 1;
    const prev = m.onBeforeCompile, k0 = m.customProgramCacheKey();
    m.onBeforeCompile = function (sh, r) {
      prev.call(this, sh, r);
      if (!sh.fragmentShader.includes('vViewPosition') || !sh.fragmentShader.includes('#include <clipping_planes_fragment>')) return;
      Object.assign(sh.uniforms, SEE);
      const out = sh.fragmentShader.includes('#include <opaque_fragment>') ? '#include <opaque_fragment>' : '#include <output_fragment>';
      // Стены, двери, крыши сквозными не делаем (иначе стена у персонажа «решётчатая» и сквозь неё видно свет) — только туман войны
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${SEE_HEAD}`).replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${m.userData.noSee ? '' : SEE_BODY}`)
        .replace(out, `${out}\n${VIS_BODY}`);
    };
    m.customProgramCacheKey = () => `${k0}|see3${m.userData.noSee ? 'w' : ''}`; // у разных материалов свои добавки в шейдер — не смешивать программы
    m.onBeforeCompile._lm = prev._lm; // карта света уже подключена ниже по цепочке — не подключать второй раз
    m.needsUpdate = true;
  }
  // ---------- Карта света: свет всех источников на полу, стенах, предметах и фигурках ----------
  // Текстура над полем (LMK точек на клетку): сколько света от источников приходит в точку с учётом стен. Любой освещаемый
  // материал берёт её по своему месту (стены и предметы — чуть впереди своей поверхности, чтобы не брать тьму внутри стены)
  const LMU = { uLM: { value: null }, uLMd: { value: null }, uLMinv: { value: new THREE.Vector2(1, 1) }, uLMk: { value: 0 }, uLMCam: { value: new THREE.Matrix4() } };
  const LM_HEAD = 'uniform sampler2D uLM; uniform sampler2D uLMd; uniform vec2 uLMinv; uniform float uLMk; uniform mat4 uLMCam;';
  // Отражения: из второй текстуры — откуда в среднем идёт свет (смещение к источнику на полу); источник считаем на высоте ~0,9
  // (факел, пламя). Блик по GGX от шероховатости: на металле, воде, гладком камне — яркий и узкий, на ткани и земле — едва заметный
  const LM_BODY = `if (uLMk > 0.0) {
      vec3 lmW = (uLMCam * vec4(-vViewPosition, 1.0)).xyz; vec3 lmN = normalize(mat3(uLMCam) * normal);
      vec2 lmUV = (lmW.xz + lmN.xz * 0.3) * uLMinv;
      vec3 lmL = texture2D(uLM, lmUV).rgb * uLMk;
      #ifdef STANDARD
        reflectedLight.indirectDiffuse += material.diffuseColor * lmL;
        vec2 lmO = texture2D(uLMd, lmUV).xy;
        vec3 lmLw = normalize(vec3(lmO.x, max(0.9 - lmW.y, 0.12), lmO.y));
        vec3 lmLv = normalize(mat3(viewMatrix) * lmLw), lmV = normalize(vViewPosition), lmH = normalize(lmLv + lmV);
        float lmR = max(material.roughness, 0.08), lmA = lmR * lmR * lmR * lmR, lmNH = max(dot(normal, lmH), 0.0), lmNL = max(dot(normal, lmLv), 0.0);
        float lmDd = lmNH * lmNH * (lmA - 1.0) + 1.0, lmD = min(lmA / (PI * lmDd * lmDd), 40.0);
        vec3 lmF = material.specularColor + (1.0 - material.specularColor) * pow(1.0 - max(dot(lmV, lmH), 0.0), 5.0);
        reflectedLight.directSpecular += lmL * lmF * lmD * lmNL * 0.3;
      #else
        reflectedLight.indirectDiffuse += diffuseColor.rgb * lmL;
      #endif
    }`;
  // Окружение для металла: тёмное, с тёплым отсветом снизу и по горизонту (огонь, факелы) — доспехи и оружие не чёрные,
  // а с тёплыми отражениями. Строится один раз
  let warmEnv = null;
  function envOf() {
    if (warmEnv) return warmEnv;
    const es = new THREE.Scene(), g = new THREE.SphereGeometry(10, 32, 16);
    const col = []; const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 10, warm = Math.max(0, 1 - Math.abs(y + 0.15) * 2.2), c = new THREE.Color(0x0b0a10).lerp(new THREE.Color(0x8a4a1c), warm * 0.85); if (y < -0.4) c.lerp(new THREE.Color(0x2a1a10), 0.6); col.push(c.r, c.g, c.b); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    es.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    const pm = new THREE.PMREMGenerator(renderer); warmEnv = pm.fromScene(es, 0.04).texture; pm.dispose(); g.dispose();
    return warmEnv;
  }
  function lmMat(m) {
    if (!m || !(m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial) || (m.onBeforeCompile && m.onBeforeCompile._lm)) return;
    // Металл (доспехи, клинки, оковы) без своего окружения — с тёплыми отражениями
    if (m.isMeshStandardMaterial && !m.envMap && (m.metalness || 0) >= 0.5) { m.envMap = envOf(); m.envMapIntensity = 0.7; }
    const prev = m.onBeforeCompile, k0 = m.customProgramCacheKey();
    const fn = function (sh, r) {
      prev.call(this, sh, r);
      if (!sh.fragmentShader.includes('#include <lights_fragment_end>') || !sh.fragmentShader.includes('vViewPosition')) return;
      Object.assign(sh.uniforms, LMU);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${LM_HEAD}`).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${LM_BODY}`);
    };
    fn._lm = true; m.onBeforeCompile = fn;
    m.customProgramCacheKey = () => `${k0}|lm1`; m.needsUpdate = true;
  }
  let seeT = 0;
  function seePatch() {
    const skip = new Set([...toks.values()].map((T) => T.root));
    // Стены, крыши и двери (со своими материалами) — без прозрачности вблизи персонажа
    [...wallMats, roofMat].forEach((m) => { m.userData.noSee = 1; });
    const walk = (o, wall) => {
      if (skip.has(o)) return;
      wall = wall || o === doorBox;
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { if (wall && m && !m.userData.see) m.userData.noSee = 1; seeMat(m); });
      o.children.forEach((c) => walk(c, wall));
    };
    scene.children.forEach((o) => walk(o, false));
    // Карта света — всем, и фигуркам тоже (их материалы иногда пересобираются — тогда подключаем заново)
    scene.traverse((o) => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(lmMat); });
  }
  const hemi =new THREE.HemisphereLight(0xaab6d0, 0x2a2018, 1); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe6c4, 2); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
  scene.add(sun); scene.add(sun.target);
  // Источников света — до шести; два ближайших к центру экрана отбрасывают тени (на телефонах — без теней)
  const fine = !(window.matchMedia && matchMedia('(pointer: coarse)').matches);
  const LAMPS = Array.from({ length: 8 }, (_, i) => {
    const L = new THREE.PointLight(0xff9a4a, 0, 8, 1.6);
    if (i < 3 && fine) { L.castShadow = true; L.shadow.mapSize.set(512, 512); L.shadow.camera.near = 0.05; L.shadow.camera.far = 14; L.shadow.bias = -0.004; L.shadow.normalBias = 0.03; }
    scene.add(L); return L;
  });
  // Свой персонаж в темноте: слабый холодный отсвет вокруг фигуры — её и пол вплотную видно хотя бы тускло (без теней, не источник
  // света по правилам: другим он ничего не освещает). На ярком свету не нужен — гаснет
  const selfL = new THREE.PointLight(0xc6c2dc, 0, 2.4, 1.6); scene.add(selfL);

  // ---------- Пол и слои ----------
  const unit = new THREE.PlaneGeometry(1, 1); unit.rotateX(-Math.PI / 2);
  const mulberry = (a) => () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const under = new THREE.Mesh(unit, new THREE.MeshBasicMaterial({ color: 0x0a0806, toneMapped: false, fog: false })); under.position.y = -0.52; under.scale.set(4000, 1, 4000); scene.add(under);
  const layers = {};
  // Туман войны в объёмном виде — уменьшенная и размытая копия слоя: край тьмы мягкий, без ступенек клеток
  const fogSoft = document.createElement('canvas'), FOG_K = 4;
  function softFog() {
    const src = api.canvases.fog, w = Math.max(1, Math.round(src.width / FOG_K)), h = Math.max(1, Math.round(src.height / FOG_K));
    if (fogSoft.width !== w || fogSoft.height !== h) { fogSoft.width = w; fogSoft.height = h; }
    const g = fogSoft.getContext('2d'); g.clearRect(0, 0, w, h); g.filter = `blur(${(CELL / FOG_K) * 0.42}px)`; g.drawImage(src, 0, 0, w, h); g.filter = 'none';
  }
  ['terrain', 'areas', 'range', 'fog', 'fx'].forEach((name, i) => {
    const cv = name === 'fog' ? fogSoft : api.canvases[name], tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const mat = i ? new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false })
      : new THREE.MeshStandardMaterial({ map: tex, roughness: 1, metalness: 0, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.55 }); // краски поля рассчитаны на показ без света — пол немного светится сам
    const mesh = new THREE.Mesh(unit, mat); mesh.position.y = i * 0.012; mesh.renderOrder = i; mesh.receiveShadow = !i;
    scene.add(mesh);
    layers[name] = { cv, tex, mesh, mat, w: 0, h: 0 };
  });
  // Местность. С картой-подложкой холст 2D и есть пол. Без неё пол рисуется здесь (paintGround) — плиты, трава, песок,
  // вода с неровным берегом, — а холст 2D ложится сверху прозрачным слоем пометок (сетка, заметки, значки мастера)
  const terr = layers.terrain, terrLit = terr.mesh.material, terrMarks = new THREE.MeshBasicMaterial({ map: terr.tex, transparent: true, depthWrite: false, toneMapped: false });
  const groundCv = document.createElement('canvas'), groundTex = new THREE.CanvasTexture(groundCv);
  groundTex.colorSpace = THREE.SRGBColorSpace; groundTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const groundMesh = new THREE.Mesh(unit, new THREE.MeshStandardMaterial({ map: groundTex, bumpMap: groundTex, bumpScale: 2.2, roughness: 0.9, emissive: 0xffffff, emissiveMap: groundTex, emissiveIntensity: 0.1 }));
  groundMesh.receiveShadow = true; groundMesh.renderOrder = -1; scene.add(groundMesh);
  // Слой тумана на полу при видимости в шейдере: та же маленькая текстура, сглаженная между клетками — край тьмы мягкий,
  // а большая картинка тумана больше не перезаливается в видеокарту на каждом шаге
  const visFogMat = new THREE.ShaderMaterial({
    uniforms: SEE, transparent: true, depthWrite: false, toneMapped: false,
    vertexShader: 'varying vec2 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform sampler2D uVis; uniform vec2 uVisSize; uniform vec3 uUnseen; varying vec2 vW;
      void main(){ vec2 v = texture2D(uVis, vW / uVisSize).rg; gl_FragColor = vec4(uUnseen, clamp(1.0 - v.r * v.g, 0.0, 1.0));
      #include <colorspace_fragment>
      }`,
  });
  // Видимость от table.js: shade — яркость каждой клетки по строкам (-1 — не видна и не разведана), null — тумана нет
  function vision(shade, w, h) {
    if (!shade) {
      if (VIS.on) { VIS.on = false; SEE.uVisOn.value = 0; layers.fog.mesh.material = layers.fog.mat; layers.fog.tex.needsUpdate = true; kick(); }
      return;
    }
    if (!VIS.tex || VIS.w !== w || VIS.h !== h) {
      if (VIS.tex) VIS.tex.dispose();
      VIS.w = w; VIS.h = h; VIS.data = new Uint8Array(w * h * 4); VIS.cur = new Float32Array(w * h * 2); VIS.tgt = new Float32Array(w * h * 2); VIS.first = true;
      VIS.tex = new THREE.DataTexture(VIS.data, w, h, THREE.RGBAFormat); VIS.tex.magFilter = VIS.tex.minFilter = THREE.LinearFilter;
      SEE.uVis.value = VIS.tex; SEE.uVisSize.value.set(w, h);
    }
    // Стена: у верха — самая светлая из соседних клеток пола (стену видно, если видно пол рядом с ней)
    const wall = (x, y) => !!S && S.map[`${x}_${y}`] === 'wall';
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = shade[y * w + x];
      if (wall(x, y)) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy; if ((dx || dy) && nx >= 0 && ny >= 0 && nx < w && ny < h && !wall(nx, ny)) s = Math.max(s, shade[ny * w + nx]);
      }
      VIS.tgt[(y * w + x) * 2] = s < 0 ? 0 : s; VIS.tgt[(y * w + x) * 2 + 1] = s < 0 ? 0 : 1;
    }
    if (VIS.first) { VIS.cur.set(VIS.tgt); VIS.first = false; } // первый раз — сразу, без проявления из темноты
    VIS.moving = true;
    if (!VIS.on) { VIS.on = true; SEE.uVisOn.value = 1; layers.fog.mesh.material = visFogMat; }
    visStep(0); kick(400);
  }
  // Плавно к новой видимости (каждый кадр, пока не дошли): ~0,3 с
  function visStep(dt) {
    if (!VIS.on || !VIS.moving) return false;
    const k = dt ? 1 - Math.exp(-dt * 10) : 0, C = VIS.cur, T = VIS.tgt, D = VIS.data;
    let left = false;
    for (let i = 0, j = 0; i < C.length; i += 2, j += 4) {
      for (let c = 0; c < 2; c++) { const d = T[i + c] - C[i + c]; if (Math.abs(d) > 0.004) { C[i + c] += d * k; left = true; } else C[i + c] = T[i + c]; }
      D[j] = Math.round(C[i] * 255); D[j + 1] = Math.round(C[i + 1] * 255); D[j + 3] = 255;
    }
    VIS.tex.needsUpdate = true;
    VIS.moving = left;
    return left;
  }
  function tex(name) {
    const L = layers[name]; if (!L) return;
    if (name === 'fog' && VIS.on) { zoneStale = true; return; } // туман в шейдере — большую картинку не грузим
    if (name === 'fog') softFog();
    // Холст поменял размер — текстуру создаём заново (память под неё выделяется один раз)
    if (L.w !== L.cv.width || L.h !== L.cv.height) { L.tex.dispose(); L.w = L.cv.width; L.h = L.cv.height; }
    L.tex.needsUpdate = true;
    if (name === 'terrain' || name === 'fog') stale = true;
    if (name === 'areas' || name === 'fog') zoneStale = true;
    kick(name === 'fx' ? 80 : 250);
  }

  // ---------- Стены и препятствия ----------
  const noise = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), d = g.createImageData(64, 64);
    for (let i = 0; i < 64 * 64; i++) { const v = 185 + Math.random() * 70; d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = v; d.data[i * 4 + 3] = 255; }
    g.putImageData(d, 0, 0); g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2;
    g.strokeRect(0, 0, 64, 32); g.strokeRect(-32, 32, 64, 32); g.strokeRect(32, 32, 64, 32);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  })();
  const stoneMat = new THREE.MeshStandardMaterial({ map: noise, roughness: 0.95 });
  const plainMat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
  // Серые рисунки (цвет дают вершины): скала — слои и трещины, дерево — волокна вдоль доски
  const grey = (paint) => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); paint(g, mulberry(19)); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
  const rockTex = grey((g, R) => {
    g.fillStyle = '#cfcfcf'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1400; i++) { const v = 150 + R() * 105; g.fillStyle = `rgba(${v},${v},${v},.5)`; const s = 2 + R() * 9; g.fillRect(R() * 256, R() * 256, s * (1 + R() * 2), s); }
    g.strokeStyle = 'rgba(0,0,0,.4)';
    for (let i = 0; i < 26; i++) { let x = R() * 256, y = R() * 256; g.lineWidth = 0.6 + R() * 1.6; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (R() - 0.3) * 40; y += (R() - 0.5) * 22; g.lineTo(x, y); } g.stroke(); }
    g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 1; for (let i = 0; i < 14; i++) { const y = R() * 256; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(80, y + (R() - 0.5) * 30, 170, y + (R() - 0.5) * 30, 256, y); g.stroke(); }
  });
  const woodTex = grey((g, R) => {
    g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 240; i++) { const y = R() * 256, v = R() < 0.5 ? 0 : 255; g.strokeStyle = `rgba(${v},${v},${v},${0.05 + R() * 0.13})`; g.lineWidth = 0.6 + R() * 1.8; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(70, y + (R() - 0.5) * 9, 180, y + (R() - 0.5) * 9, 256, y); g.stroke(); }
    for (let y = 0; y < 256; y += 64) { g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(0, y, 256, 2); g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(0, y + 2, 256, 1.5); }
  });
  const rockMat = new THREE.MeshStandardMaterial({ map: rockTex, bumpMap: rockTex, bumpScale: 2.5, roughness: 1, vertexColors: true });
  const cragMat = new THREE.MeshStandardMaterial({ map: rockTex, bumpMap: rockTex, bumpScale: 2.5, roughness: 1, flatShading: true });
  const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.85, vertexColors: true });
  // Холст палаток: мелкое плетение, швы и пятна
  const clothTex = grey((g, R) => {
    g.fillStyle = '#dedede'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 5200; i++) { const v = R() < 0.5 ? 0 : 255; g.fillStyle = `rgba(${v},${v},${v},${0.03 + R() * 0.06})`; g.fillRect(R() * 256, R() * 256, 1 + R() * 2, 1 + R() * 2); }
    for (let i = 0; i < 9; i++) { const x = R() * 256, y = R() * 256, r = 18 + R() * 40, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(0,0,0,.14)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
    g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 1.2; [40, 128, 214].forEach((y) => { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); });
    g.setLineDash([5, 5]); g.strokeStyle = 'rgba(255,255,255,.3)'; [44, 132, 218].forEach((y) => { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); });
  });
  const clothMat = new THREE.MeshStandardMaterial({ map: clothTex, roughness: 1, vertexColors: true, side: THREE.DoubleSide });
  // Кровля: ряды дранки или черепицы со сдвигом, верх каждого ряда в тени
  const roofTex = grey((g, R) => {
    for (let r = 0; r < 8; r++) {
      const y = r * 32, gr = g.createLinearGradient(0, y, 0, y + 32); gr.addColorStop(0, '#6e6e6e'); gr.addColorStop(0.25, '#c4c4c4'); gr.addColorStop(1, '#e2e2e2'); g.fillStyle = gr; g.fillRect(0, y, 256, 32);
      for (let x = (r % 2) * 16; x < 256; x += 32) { const v = 150 + R() * 90; g.fillStyle = `rgba(${v},${v},${v},.35)`; g.fillRect(x + 1, y + 6, 30, 26); g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(x, y + 5, 1.6, 27); }
      g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, y, 256, 3);
    }
  });
  const roofMat = new THREE.MeshStandardMaterial({ map: roofTex, bumpMap: roofTex, bumpScale: 3, roughness: 0.9, vertexColors: true, side: THREE.DoubleSide });
  // Листва: серый рисунок (цвет даёт сама крона) — хвоя штрихами вниз с зубцами по краю яруса и пёстрые листья
  const foliage = (broad) => {
    const N = 256, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), R = mulberry(broad ? 21 : 22);
    if (broad) {
      g.fillStyle = '#4a4a4a'; g.fillRect(0, 0, N, N);
      for (let i = 0; i < 1100; i++) { const x = R() * N, y = R() * N, r = 4 + R() * 9, v = Math.floor(95 + R() * 160), a = R() * 3.14; g.fillStyle = `rgba(${v},${v},${v},.85)`; for (const [ox, oy] of [[0, 0], [N, 0], [-N, 0], [0, N], [0, -N]]) { g.beginPath(); g.ellipse(x + ox, y + oy, r, r * 0.6, a, 0, 6.283); g.fill(); } }
    } else {
      const gr = g.createLinearGradient(0, 0, 0, N); gr.addColorStop(0, '#404040'); gr.addColorStop(0.55, '#909090'); gr.addColorStop(1, '#dcdcdc'); g.fillStyle = gr; g.fillRect(0, 0, N, N);
      g.lineWidth = 1.6; for (let i = 0; i < 1500; i++) { const x = R() * N, y = R() * N, l = 6 + R() * 13; g.strokeStyle = R() < 0.5 ? 'rgba(255,255,255,.22)' : 'rgba(0,0,0,.32)'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * 6, y + l); g.stroke(); }
      g.fillStyle = 'rgba(0,0,0,.6)'; for (let x = 0; x < N; x += 16) { g.beginPath(); g.moveTo(x, N); g.lineTo(x + 8, N - 22 - R() * 16); g.lineTo(x + 16, N); g.fill(); }
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; if (!broad) t.repeat.set(2, 1); return t;
  };
  const firTex = foliage(false), broadTex = foliage(true);
  const firMat = new THREE.MeshStandardMaterial({ map: firTex, bumpMap: firTex, bumpScale: 2, roughness: 1 });
  const leafMat = new THREE.MeshStandardMaterial({ map: broadTex, bumpMap: broadTex, bumpScale: 2.5, roughness: 1 });
  // Кора. Высота рельефа считается шумом, вытянутым вдоль ствола: плиты коры и глубокие трещины между ними. Из неё получаются
  // три бесшовные текстуры: цвет (в трещинах темно), карта нормалей (объём трещин под светом) и карта шероховатости (гребни чуть глаже)
  const bark = (() => {
    const N = 256, R = mulberry(57), L = [0, 1, 2, 3].map(() => Float32Array.from({ length: 4096 }, () => R()));
    const vn = (l, x, y, fx, fy) => { x *= fx; y *= fy; const xi = Math.floor(x), yi = Math.floor(y), tx = x - xi, ty = y - yi, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty), at = (a, b) => L[l][(b % fy) * 64 + (a % fx)]; return (at(xi, yi) * (1 - sx) + at(xi + 1, yi) * sx) * (1 - sy) + (at(xi, yi + 1) * (1 - sx) + at(xi + 1, yi + 1) * sx) * sy; };
    const H = new Float32Array(N * N), h = (i, j) => H[((j + N) % N) * N + ((i + N) % N)];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const v = j / N, u0 = i / N, u = (((u0 + (vn(3, u0, v, 4, 3) - 0.5) * 0.09) % 1) + 1) % 1;
      const c1 = Math.min(1, Math.abs(2 * vn(0, u, v, 18, 3) - 1) / 0.13), c2 = Math.min(1, Math.abs(2 * vn(1, u, v, 36, 7) - 1) / 0.16);
      H[j * N + i] = Math.min(c1 * c1 * (3 - 2 * c1), 0.5 + 0.5 * c2) * (0.72 + 0.28 * vn(2, u0, v, 56, 10));
    }
    const mk = (fn) => { const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), d = g.createImageData(N, N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const p = fn(i, j), q = (j * N + i) * 4; d.data[q] = p[0]; d.data[q + 1] = p[1]; d.data[q + 2] = p[2]; d.data[q + 3] = 255; } g.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
    const map = mk((i, j) => { const k = h(i, j), g2 = 0.9 + 0.2 * vn(2, i / N, j / N, 32, 32); return [(40 + 150 * k) * g2, (28 + 128 * k) * g2, (20 + 108 * k) * g2]; }); map.colorSpace = THREE.SRGBColorSpace;
    const normal = mk((i, j) => { const dx = (h(i + 1, j) - h(i - 1, j)) * 3.4, dy = (h(i, j + 1) - h(i, j - 1)) * 3.4, l = Math.hypot(dx, dy, 1); return [((-dx / l) * 0.5 + 0.5) * 255, ((dy / l) * 0.5 + 0.5) * 255, ((1 / l) * 0.5 + 0.5) * 255]; });
    const rough = mk((i, j) => { const k = h(i, j); return [0, (1 - 0.32 * k * k) * 255, 0]; });
    return { map, normal, rough };
  })();
  const barkOpts = { map: bark.map, normalMap: bark.normal, normalScale: new THREE.Vector2(1.7, 1.7), roughnessMap: bark.rough, roughness: 1 };
  const barkMat = new THREE.MeshStandardMaterial(barkOpts), logMat = new THREE.MeshStandardMaterial({ ...barkOpts, vertexColors: true });
  // Пальма: листья-перья (каждый лист — согнутая вдоль жилки полоса, поднимается и свисает)
  const palmMat = new THREE.MeshStandardMaterial({ map: firTex, roughness: 1, side: THREE.DoubleSide, emissive: 0x1c3a12 });
  const fronds = (() => {
    const pos = [], uv = [], NF = 9, SEG = 5;
    for (let f = 0; f < NF; f++) {
      const a = (f / NF) * 6.2832 + (f % 2) * 0.2, len = 0.72 + (f % 3) * 0.09, lift = 0.16 + (f % 2) * 0.1, ca = Math.cos(a), sa = Math.sin(a);
      const P = (s, side) => { const d = len * s, y = lift * Math.sin(Math.PI * Math.min(1, s * 1.15)) - 0.62 * s * s - (side ? 0.035 : 0), w = side * 0.13 * Math.pow(Math.sin(Math.PI * (0.08 + 0.92 * s)), 0.6); return [ca * d - sa * w, y, sa * d + ca * w]; };
      for (let i = 0; i < SEG; i++) for (const side of [-1, 1]) {
        const s0 = i / SEG, s1 = (i + 1) / SEG, A = P(s0, 0), B1 = P(s1, 0), C1 = P(s1, side), D1 = P(s0, side);
        [A, B1, C1, A, C1, D1].forEach((p) => pos.push(p[0], p[1], p[2]));
        [[s0, 0.5], [s1, 0.5], [s1, 0.5 + side * 0.5], [s0, 0.5], [s1, 0.5 + side * 0.5], [s0, 0.5 + side * 0.5]].forEach((t) => uv.push(t[0] * 2, t[1]));
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
  })();
  // Ярус ели: конус с зубчатым краем (лапы); крона лиственного: неровный шар
  const firTier = (r, h) => { const g = new THREE.ConeGeometry(r, h, 14, 1, true), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) { const k = (Math.round(Math.atan2(p.getZ(i), p.getX(i)) / (Math.PI / 7)) & 1) ? 0.7 : 1.06; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } g.computeVertexNormals(); return g; };
  const blob = (r, seed = 1) => { const g = new THREE.SphereGeometry(r, 12, 9), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), v = Math.sin(x * 31.7 * seed + y * 47.3 + z * 23.1) * 43758.5453, k = 0.86 + (v - Math.floor(v)) * 0.3; p.setXYZ(i, x * k, y * k * 0.88, z * k); } g.computeVertexNormals(); return g; };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  // ---------- Вода, болото и лава: шейдеры в мировых координатах — рисунок один на всю реку, без швов по клеткам ----------
  // Общий шум: значение по решётке, фрактальный (FBM) и ячеистый (Вороной, точки ячеек плавают со временем)
  const waterTime = { value: 0 }, fieldSize = { value: new THREE.Vector2(1, 1) };
  const GLSL_NOISE = `
    vec2 h22(vec2 p){ p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
    float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(h22(i).x, h22(i + vec2(1.0, 0.0)).x, f.x), mix(h22(i + vec2(0.0, 1.0)).x, h22(i + vec2(1.0, 1.0)).x, f.x), f.y); }
    float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < OCT; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(17.3, 9.1); a *= 0.5; } return s; }
    float vor(vec2 p, float t){ vec2 i = floor(p), f = fract(p); float d = 1.0;
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(float(x), float(y)), o = 0.5 + 0.38 * sin(t + 6.2831 * h22(i + g)), r = g + o - f; d = min(d, dot(r, r)); }
      return sqrt(d); }
    float swellH(vec2 p, float t){ return vnoise(p * 1.6 + t * vec2(0.12, 0.07)) + 0.5 * vnoise(p * 3.4 - t * vec2(0.09, -0.13)); }`;
  // Вода: обычный материал сцены (свет факелов, тени, дымка работают), в который вписаны цвет по глубине, блики, рябь и пена
  function waterMat(P, L) {
    // Цвета воды — в общих uniform'ах: тема подземелья (затопленные руины) меняет их без пересборки
    L.U = { uShallow: { value: new THREE.Color(P.shallow) }, uDeep: { value: new THREE.Color(P.deep) }, uGlint: { value: P.glint }, uFoam: { value: P.foam } };
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: P.rough, metalness: 0.05, transparent: true, depthWrite: false });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uTime: waterTime, uSize: fieldSize, tMask: { value: L.tex }, tDepth: L.depthU, ...L.U, uAlpha: { value: new THREE.Vector2(P.alpha[0], P.alpha[1]) } });
      sh.vertexShader = 'varying vec3 vWp;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = `#define OCT 4\n${fine ? '' : '#define LITE\n'}uniform float uTime, uGlint, uFoam; uniform vec2 uSize, uAlpha; uniform vec3 uShallow, uDeep; uniform sampler2D tMask, tDepth; varying vec3 vWp;\n${GLSL_NOISE}\n` + sh.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec2 wp = vWp.xz, guv = wp / uSize;
          float msk = texture2D(tMask, vec2(guv.x, 1.0 - guv.y)).r;
          float dep = texture2D(tDepth, guv).r; // 0 — у берега, 1 — глубина
          // Близость кромки: маска, усреднённая по кругу (0 — далеко от берега, около 0.5 — на самой кромке)
          float e = 0.0;
          for (int i = 0; i < 8; i++) { float a = float(i) * 0.7854; vec2 o = vec2(cos(a), sin(a)) * (mod(float(i), 2.0) < 0.5 ? 0.13 : 0.3) / uSize; e += texture2D(tMask, vec2(guv.x + o.x, 1.0 - guv.y - o.y)).r; }
          float edge = 1.0 - e / 8.0, t = uTime;
          // Два слоя ячеистого шума плывут в разные стороны — там, где их границы сходятся, вспыхивают блики
          float v1 = vor(wp * 1.25 + t * vec2(0.07, 0.04), t * 0.7), v2 = vor(wp * 2.3 + t * vec2(-0.05, 0.06) + 11.0, t * 0.9 + 2.0);
          float caust = smoothstep(0.52, 0.95, v1 * v2 * 2.6);
          vec3 wcol = mix(uShallow, uDeep, smoothstep(0.0, 0.85, dep)) * (0.9 + 0.2 * vnoise(wp * 0.55 + t * 0.03));
          wcol += uGlint * caust * mix(1.0, 0.35, dep);
          // Пена: полоса у берега, набегает и отступает, рвётся шумом
          float lap = 0.5 + 0.5 * sin(t * 1.3 + vnoise(wp * 1.1) * 6.2831);
          float foam = smoothstep(0.4, 0.62, edge * (1.15 + 0.6 * lap) * (0.5 + 1.0 * vnoise(wp * 4.5 + t * vec2(0.3, -0.2)))) * uFoam;
          wcol = mix(wcol, vec3(0.86, 0.94, 0.98), foam * 0.8);
          diffuseColor.rgb = wcol;
          diffuseColor.a = msk * max(mix(uAlpha.x, uAlpha.y, smoothstep(0.0, 0.7, dep)), foam * 0.85);
        }`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        #ifndef LITE
        { // рябь: наклон поверхности по плывущему шуму — от него играют отблески солнца и факелов
          vec2 wq = vWp.xz; float h0 = swellH(wq, uTime), hx = swellH(wq + vec2(0.06, 0.0), uTime), hz = swellH(wq + vec2(0.0, 0.06), uTime);
          normal = normalize((viewMatrix * vec4(normalize(vec3(-(hx - h0) * 3.2, 1.0, -(hz - h0) * 3.2)), 0.0)).xyz);
        }
        #endif`);
    };
    return mat;
  }
  // Лава светится сама: тёмная остывающая корка и раскалённые трещины. Рисунок — фрактальный шум, искажённый сам собой
  // (domain warping) и медленно текущий; трещины пульсируют. uGlow — запас яркости для ореола (когда включено свечение)
  function lavaMat(L) {
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: waterTime, uSize: fieldSize, tMask: { value: L.tex }, tDepth: L.depthU, uGlow: { value: glowK ? 1.2 : 0 } },
      fog: true, transparent: true, depthWrite: false, toneMapped: false,
      vertexShader: `varying vec3 vWp;
        #include <fog_pars_vertex>
        void main(){ vec4 wpos = modelMatrix * vec4(position, 1.0); vWp = wpos.xyz; vec4 mvPosition = viewMatrix * wpos; gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `#define OCT ${fine ? 5 : 3}
        uniform float uTime, uGlow; uniform vec2 uSize; uniform sampler2D tMask, tDepth; varying vec3 vWp;
        #include <fog_pars_fragment>
        ${GLSL_NOISE}
        void main(){
          vec2 wp = vWp.xz, guv = wp / uSize;
          float msk = texture2D(tMask, vec2(guv.x, 1.0 - guv.y)).r; if (msk < 0.01) discard;
          float dep = texture2D(tDepth, guv).r, t = uTime * 0.05;
          vec2 p = wp * 0.55;
          vec2 q = vec2(fbm(p + vec2(0.0, t)), fbm(p + vec2(5.2, 1.3) - vec2(t * 0.7, 0.0)));
          vec2 r = vec2(fbm(p + 2.6 * q + vec2(1.7, 9.2) + t * 0.6), fbm(p + 2.6 * q + vec2(8.3, 2.8) - t * 0.5));
          float f = fbm(p + 2.4 * r + vec2(t, -t * 0.4));
          // Корка — плиты (ячейки, смятые тем же потоком), между ними раскалённые трещины; ещё трещины — где шум проходит
          // через середину; широкие тёплые пятна — где поток «мнётся»
          float plate = vor(p * 1.8 + 1.4 * r + vec2(t * 0.5, 0.0), 0.0);
          float crack = max(smoothstep(0.42, 0.66, plate), 0.8 * smoothstep(0.9, 0.995, 1.0 - abs(2.0 * f - 1.0)));
          float warm = smoothstep(0.6, 1.0, length(r) * 1.25);
          float pulse = 0.8 + 0.2 * sin(uTime * 1.1 + f * 9.0 + wp.x * 0.7);
          float heat = clamp(crack + warm * 0.35, 0.0, 1.0) * pulse * mix(0.55, 1.0, smoothstep(0.0, 0.5, dep));
          vec3 col = mix(vec3(0.02, 0.006, 0.005), vec3(0.11, 0.014, 0.01), vnoise(wp * 3.1));
          col = mix(col, vec3(0.62, 0.05, 0.008), smoothstep(0.04, 0.42, heat));
          col = mix(col, vec3(1.0, 0.33, 0.03), smoothstep(0.34, 0.72, heat));
          col = mix(col, vec3(1.0, 0.8, 0.28), smoothstep(0.72, 1.0, heat));
          col *= 1.0 + uGlow * smoothstep(0.3, 1.0, heat);
          gl_FragColor = vec4(col, msk);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    return mat;
  }
  // Столешница: поле лежит на тёмной каменной плите
  const slab = new THREE.Mesh(box(1, 0.5, 1), new THREE.MeshStandardMaterial({ map: noise, color: 0x3a332c, roughness: 0.9 })); slab.position.y = -0.26; slab.receiveShadow = true; scene.add(slab);
  const ico = (r) => new THREE.IcosahedronGeometry(r, 1);
  // Часть препятствия: геометрия, материал, цвет, высота центра, сдвиг в клетке, v — доля случайного разброса размера
  // Валун: гранёный камень неровной формы (вершины сдвинуты, грани плоские)
  const crag = (r, seed) => { const g = new THREE.IcosahedronGeometry(r, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), v = Math.sin(Math.round(x * 40) * 12.9 + Math.round(y * 40) * 78.2 + Math.round(z * 40) * 37.7 + seed) * 43758.5453, k = 0.74 + (v - Math.floor(v)) * 0.46; p.setXYZ(i, x * k, y * k, z * k); } g.computeVertexNormals(); return g; };
  // Обкатанный водой валун (берег моря): гладкий, со светлым гранитом и тёмными потёками
  const smooth = (r, seed) => { const g = new THREE.SphereGeometry(r, 18, 12), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.16 * Math.sin(x * 5.1 + seed * 1.7) * Math.cos(z * 4.3 + seed) + 0.1 * Math.sin(y * 6.3 + x * 3.1 + seed * 2.3); p.setXYZ(i, x * k, Math.max(-r * 0.45, y * k), z * k); } g.computeVertexNormals(); return g; };
  const graniteTex = grey((g, R) => {
    g.fillStyle = '#d6d6d6'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) { const v = R() < 0.5 ? 60 : 255; g.fillStyle = `rgba(${v},${v},${v},${0.05 + R() * 0.1})`; g.fillRect(R() * 256, R() * 256, 1 + R() * 2.5, 1 + R() * 2.5); }
    for (let i = 0; i < 12; i++) { const x = R() * 256, w = 6 + R() * 22, y0 = 40 + R() * 90, gr = g.createLinearGradient(0, y0, 0, 256); gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(0.3, `rgba(0,0,0,${0.05 + R() * 0.1})`); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x, y0, w, 256 - y0); }
  });
  const boulderMat = new THREE.MeshStandardMaterial({ map: graniteTex, roughness: 0.72 });
  // Ящик (доски, рама, раскос) и бочка (клёпки, обручи)
  const crateMat = new THREE.MeshStandardMaterial({ roughness: 0.85, map: grey((g) => {
    g.fillStyle = '#c4c4c4'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 5; i++) { g.fillStyle = `rgba(${i % 2 ? 0 : 255},${i % 2 ? 0 : 255},${i % 2 ? 0 : 255},.07)`; g.fillRect(0, i * 51.2, 256, 51.2); g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(0, i * 51.2, 256, 3); }
    g.strokeStyle = '#8a8a8a'; g.lineWidth = 26; g.beginPath(); g.moveTo(20, 236); g.lineTo(236, 20); g.stroke();
    g.strokeStyle = '#9c9c9c'; g.lineWidth = 30; g.strokeRect(15, 15, 226, 226);
    g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 2; g.strokeRect(30, 30, 196, 196); g.strokeRect(1, 1, 254, 254);
    [[15, 15], [241, 15], [15, 241], [241, 241]].forEach(([x, y]) => { g.fillStyle = '#3a3a3a'; g.beginPath(); g.arc(x, y, 5, 0, 6.283); g.fill(); });
  }) });
  const barrelMat = new THREE.MeshStandardMaterial({ roughness: 0.8, map: grey((g, R) => {
    g.fillStyle = '#c8c8c8'; g.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 21.33) { const v = R() < 0.5 ? 0 : 255; g.fillStyle = `rgba(${v},${v},${v},${0.04 + R() * 0.1})`; g.fillRect(x, 0, 21.33, 256); g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(x, 0, 2, 256); }
  }) });
  const hoopMat = new THREE.MeshStandardMaterial({ color: 0x4a4640, roughness: 0.5, metalness: 0.7 });
  const barrelG = new THREE.LatheGeometry([[0.13, 0], [0.165, 0.1], [0.18, 0.23], [0.165, 0.36], [0.13, 0.46]].map(([x, y]) => new THREE.Vector2(x, y)), 14);
  const hearthMat = new THREE.MeshStandardMaterial({ map: noise, roughness: 0.95 }), emberMat = new THREE.MeshBasicMaterial({ color: 0xff7a22, toneMapped: false });
  const PROPS = {
    rock: [{ g: crag(0.5, 1), m: cragMat, c: 0x8d867c, y: 0.26, s: [0.95, 0.9, 0.95], v: 0.2, spin: true }, { g: crag(0.2, 2), m: cragMat, c: 0x7d766c, y: 0.1, dx: 0.3, dz: 0.28, v: 0.3, spin: true }],
    // Очаг или печь в доме: каменная кладка с топкой и трубой
    hearth: [{ g: box(0.94, 0.6, 0.94), m: hearthMat, c: 0x9a8c7c, y: 0.3 }, { g: box(0.46, 0.5, 0.46), m: hearthMat, c: 0x857869, y: 0.85 },
      { g: box(0.5, 0.24, 0.96), m: emberMat, c: 0xffffff, y: 0.2, glow: true }, { g: box(0.96, 0.24, 0.5), m: emberMat, c: 0xffffff, y: 0.2, glow: true }],
    tree: [{ g: new THREE.CylinderGeometry(0.06, 0.09, 0.5, 7), m: barkMat, c: 0xb8a48c, y: 0.25 },
      { g: firTier(0.5, 0.62), m: firMat, c: 0x2f6e2c, y: 0.56, v: 0.15, spin: true }, { g: firTier(0.4, 0.56), m: firMat, c: 0x357632, y: 0.9, v: 0.15, spin: true },
      { g: firTier(0.3, 0.5), m: firMat, c: 0x3d8038, y: 1.22, v: 0.15, spin: true }, { g: firTier(0.18, 0.44), m: firMat, c: 0x488c42, y: 1.52, v: 0.15, spin: true }],
    tree2: [{ g: new THREE.CylinderGeometry(0.07, 0.1, 0.75, 7), m: barkMat, c: 0xb8a48c, y: 0.37 },
      { g: blob(0.42), m: leafMat, c: 0x4a8a34, y: 1.05, v: 0.15, spin: true }, { g: blob(0.3, 2), m: leafMat, c: 0x3f7c2c, y: 0.86, dx: -0.24, dz: 0.1, v: 0.15, spin: true },
      { g: blob(0.3, 3), m: leafMat, c: 0x55963c, y: 0.92, dx: 0.22, dz: -0.12, v: 0.15, spin: true }, { g: blob(0.25, 4), m: leafMat, c: 0x5fa044, y: 1.36, dx: 0.04, dz: 0.08, v: 0.15, spin: true }],
    // Ящики и бочка: набор поворачивается целиком, часть предметов есть не в каждой клетке
    crate: [{ g: box(0.5, 0.5, 0.5), m: crateMat, c: 0xb08650, y: 0.25, dx: -0.15, dz: 0.12 }, { g: box(0.3, 0.3, 0.3), m: crateMat, c: 0x9a7444, y: 0.65, dx: -0.12, dz: 0.09, skip: 0.55 },
      { g: barrelG, m: barrelMat, c: 0xa87c48, y: 0, dx: 0.24, dz: -0.2 }, { g: new THREE.CylinderGeometry(0.128, 0.128, 0.02, 14), m: barrelMat, c: 0x8a6238, y: 0.45, dx: 0.24, dz: -0.2 },
      { g: new THREE.CylinderGeometry(0.171, 0.171, 0.035, 14, 1, true), m: hoopMat, c: 0xffffff, y: 0.11, dx: 0.24, dz: -0.2 }, { g: new THREE.CylinderGeometry(0.171, 0.171, 0.035, 14, 1, true), m: hoopMat, c: 0xffffff, y: 0.35, dx: 0.24, dz: -0.2 },
      { g: ico(0.16), m: plainMat, c: 0xb8a070, y: 0.1, dx: 0.12, dz: 0.3, s: [1, 0.75, 1], skip: 0.5 }],
    // Пальма (пустыня, пляж): изогнутый ствол из пяти колен, крона из перьев, кокосы
    palm: [...[0, 1, 2, 3, 4].map((i) => { const t = (i + 0.5) / 5; return { g: new THREE.CylinderGeometry(0.072 - i * 0.008, 0.082 - i * 0.008, 0.34, 7).rotateZ(-Math.atan((0.64 * t) / 1.5)), m: barkMat, c: 0xc8b494, y: 1.5 * t, dx: 0.32 * t * t }; }),
      { g: fronds, m: palmMat, c: 0x86c858, y: 1.53, dx: 0.32 }, { g: new THREE.SphereGeometry(0.06, 8, 6), m: plainMat, c: 0x4a3420, y: 1.43, dx: 0.27, dz: 0.05 }, { g: new THREE.SphereGeometry(0.055, 8, 6), m: plainMat, c: 0x55402a, y: 1.41, dx: 0.36, dz: -0.05 }],
    // Валуны у моря: один крупный и, бывает, пара поменьше; в глубине скопления — выше
    boulder: [{ g: smooth(0.5, 1), m: boulderMat, c: 0xb6a38c, y: 0.3, s: [1.15, 0.85, 1.15], v: 0.3, vi: 1, jit: 0.25, spin: true }, { g: smooth(0.5, 2), m: boulderMat, c: 0xa39280, y: 0.2, s: [0.7, 0.6, 0.7], v: 0.35, vi: 1, jit: 0.7, skip: 0.35, spin: true },
      { g: smooth(0.5, 3), m: boulderMat, c: 0xc2b29c, y: 0.12, s: [0.4, 0.35, 0.4], v: 0.4, vi: 1, jit: 0.8, skip: 0.5, spin: true }],
    // Надгробия разного вида (выбор — в buildProps): плита с круглым верхом, крест, обелиск, старый покосившийся камень; перед каждым — холмик
    grave: [{ g: box(0.5, 0.07, 0.22), m: cragMat, c: 0x77777c, y: 0.035, dz: -0.22 }, { g: box(0.4, 0.4, 0.11), m: cragMat, c: 0x9a9aa2, y: 0.27, dz: -0.22 },
      { g: new THREE.CylinderGeometry(0.2, 0.2, 0.11, 14).rotateX(Math.PI / 2), m: cragMat, c: 0x9a9aa2, y: 0.47, dz: -0.22 }, { g: ico(0.3), m: plainMat, c: 0x4a3a28, y: 0, dz: 0.2, s: [0.75, 0.2, 0.75] }],
    grave2: [{ g: box(0.34, 0.1, 0.24), m: cragMat, c: 0x77777c, y: 0.05, dz: -0.22 }, { g: box(0.1, 0.72, 0.1), m: cragMat, c: 0xa2a2a8, y: 0.46, dz: -0.22 },
      { g: box(0.42, 0.1, 0.1), m: cragMat, c: 0xa2a2a8, y: 0.6, dz: -0.22 }, { g: ico(0.3), m: plainMat, c: 0x4a3a28, y: 0, dz: 0.2, s: [0.75, 0.2, 0.75] }],
    grave3: [{ g: box(0.4, 0.12, 0.4), m: cragMat, c: 0x77777c, y: 0.06, dz: -0.12 }, { g: new THREE.CylinderGeometry(0.09, 0.16, 0.7, 4).rotateY(Math.PI / 4), m: cragMat, c: 0x8f8f96, y: 0.47, dz: -0.12 },
      { g: new THREE.ConeGeometry(0.127, 0.16, 4).rotateY(Math.PI / 4), m: cragMat, c: 0x8f8f96, y: 0.9, dz: -0.12 }],
    grave4: [{ g: box(0.38, 0.34, 0.1), m: cragMat, c: 0x84887c, y: 0.15, dz: -0.15 }, { g: crag(0.1, 3), m: cragMat, c: 0x7a7d72, y: 0.05, dx: 0.26, dz: 0.05 }, { g: crag(0.07, 4), m: cragMat, c: 0x8a8d82, y: 0.04, dx: -0.2, dz: 0.2 }],
    mushroom: [{ g: new THREE.CylinderGeometry(0.08, 0.11, 0.6, 8), m: plainMat, c: 0xd8cfc0, y: 0.3 },
      { g: new THREE.SphereGeometry(0.46, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), m: plainMat, c: 0x8a4fb0, y: 0.55, s: [1, 0.6, 1] }],
    // Кусты: от одного до трёх в клетке, разного размера и оттенка, где придётся (skip — доля клеток без этого куста, jit — разброс места)
    bush: [{ g: blob(0.27, 5), m: leafMat, c: 0x5a9a40, y: 0.2, v: 0.4, vi: 1, jit: 0.4, spin: true }, { g: blob(0.2, 6), m: leafMat, c: 0x6aac4a, y: 0.15, v: 0.4, vi: 1, jit: 0.62, skip: 0.4, spin: true },
      { g: blob(0.15, 9), m: leafMat, c: 0x4a8636, y: 0.11, v: 0.4, vi: 1, jit: 0.7, skip: 0.6, spin: true }],
    thicket: [{ g: firTier(0.26, 0.5), m: firMat, c: 0x2a5e2a, y: 0.27, dx: -0.2, dz: -0.18, v: 0.25, spin: true },
      { g: blob(0.24, 7), m: leafMat, c: 0x356e30, y: 0.2, dx: 0.2, dz: -0.05, v: 0.25, spin: true }, { g: blob(0.2, 8), m: leafMat, c: 0x2c6228, y: 0.15, dx: -0.03, dz: 0.24, v: 0.2, spin: true }],
    // Завал: гранёные обломки разного размера, набросанные как попало (в каждой клетке свой набор)
    rubble: [{ g: crag(0.17, 5), m: cragMat, c: 0x8a8274, y: 0.09, s: [1, 0.7, 1], v: 0.4, vi: 1, jit: 0.5, spin: true }, { g: crag(0.12, 6), m: cragMat, c: 0x7a7366, y: 0.07, s: [1, 0.7, 1], v: 0.4, vi: 1, jit: 0.75, skip: 0.2, spin: true },
      { g: crag(0.09, 7), m: cragMat, c: 0x968d7e, y: 0.05, s: [1, 0.7, 1], v: 0.4, vi: 1, jit: 0.85, skip: 0.3, spin: true }, { g: crag(0.06, 8), m: cragMat, c: 0x857d70, y: 0.035, v: 0.4, vi: 1, jit: 0.85, skip: 0.3, spin: true },
      { g: crag(0.22, 9), m: cragMat, c: 0x7f786c, y: 0.11, s: [1, 0.65, 1], v: 0.3, vi: 1, jit: 0.4, skip: 0.72, spin: true }],
    snow: [{ g: ico(0.3), m: plainMat, c: 0xe9eef5, y: 0.03, dx: -0.12, dz: 0.1, s: [1.2, 0.35, 1], v: 0.2, spin: true }, { g: ico(0.22), m: plainMat, c: 0xdfe6ef, y: 0.03, dx: 0.22, dz: -0.2, s: [1.2, 0.35, 1], v: 0.2, spin: true }],
    stairs: [0, 1, 2].map((i) => ({ g: box(0.9, 0.1 * (i + 1), 0.3), m: stoneMat, c: 0xa09078, y: 0.05 * (i + 1), dz: 0.3 - i * 0.3 })),
  };
  // ---------- Пол и стены: рисунок как в образце стиля (этап 0б) ----------
  const rgba = (hex, a) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`;
  // Грунт: основной цвет, оттенки пятен, цвет травинок
  const SOIL = {
    grass: ['#2f4a25', ['#3d5c2e', '#26401f', '#4a6a35'], '#5d8040'], swamp: ['#2a3724', ['#35452b', '#222e1e', '#3f4c2c'], '#52663a'],
    sand: ['#8d7a4c', ['#9d8858', '#7b693f', '#ab9762'], ''], dirt: ['#4a3a2a', ['#584633', '#3c2e21', '#64513b'], ''],
    snow: ['#b4c0cf', ['#c9d3e0', '#a3b0c2', '#dde5ee'], ''], road: ['#6a5842', ['#7a674e', '#5a4a37', '#857258'], ''],
    difficult: ['#3d3226', ['#4a3d2e', '#30271d', '#55483a'], ''], rubble: ['#4b463f', ['#5a554d', '#3c3832', '#676158'], ''],
    shade: ['#1f3019', ['#27391f', '#182613', '#2d4223'], '#3a5a2c'], bog: ['#27321d', ['#324024', '#1c2616', '#3b4a26'], '#6f8a45'],
    water: ['#1c4d6b', ['#235d7e', '#143a54', '#2a6a8c'], ''], ice: ['#93bbd2', ['#b4d8ea', '#7fa9c2', '#cfe8f4'], ''],
    lava: ['#8a2207', ['#c9480d', '#4a1205', '#e8731a'], ''], chasm: ['#050404', ['#0a0807', '#000000', '#0d0b09'], ''],
    stone: ['#59544c', ['#69635a', '#4a453e', '#746d62'], ''],
  };
  const PEBBLES = { road: 3, difficult: 9, rubble: 16, dirt: 1.5, sand: 0.6, stone: 7 };
  function pebble(g, x, y, r, R) {
    const p = [], n = 5 + Math.floor(R() * 3);
    for (let i = 0; i < n; i++) { const a = (i * 6.283) / n + R() * 0.5, rr = r * (0.7 + R() * 0.4); p.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.8]); }
    const path = (dx, dy) => { g.beginPath(); p.forEach(([px, py], i) => (i ? g.lineTo(px + dx, py + dy) : g.moveTo(px + dx, py + dy))); g.closePath(); };
    g.fillStyle = 'rgba(0,0,0,.45)'; path(r * 0.25, r * 0.25); g.fill();
    g.fillStyle = `hsl(${25 + R() * 15},${5 + R() * 8}%,${30 + R() * 18}%)`; path(0, 0); g.fill();
    g.fillStyle = 'rgba(255,240,220,.12)'; path(-r * 0.15, -r * 0.2); g.fill();
  }
  // Закрасить прямоугольник грунтом: пятна, крапинки, травинки, камешки, трещины льда, жилы лавы
  // Трава по времени года: осенью — жухлая, зимой — в инее, весной — сочная
  const SOIL_SEASON = { autumn: { grass: ['#4a4426', ['#5a5030', '#3c3620', '#6a5a32'], '#86743a'], shade: ['#3a2e1c', ['#46381f', '#2e2416', '#544226'], '#6a5428'] },
    winter: { grass: ['#8e9aa6', ['#a4b0bc', '#7c8894', '#b8c4cf'], '#c8d2dc'], shade: ['#6c7884', ['#7a8692', '#5e6a76', '#8894a0'], '#a0acb8'] },
    spring: { grass: ['#355a26', ['#43702f', '#2a4a20', '#5a8a3c'], '#78a84a'], shade: ['#223a1c', ['#2c4622', '#1a2e16', '#355228'], '#4a6e32'] } };
  function soil(g, kind, x0, y0, w, h, s, R) {
    const [base, tones, blade] = (SOIL_SEASON[S.season] || {})[kind] || SOIL[kind], n = (w * h) / (s * s), pick = () => tones[Math.floor(R() * tones.length)];
    g.fillStyle = base; g.fillRect(x0, y0, w, h);
    for (let i = 0; i < n * 1.8; i++) { const x = x0 + R() * w, y = y0 + R() * h, r = s * (0.3 + R() * 0.9), c = pick(), gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, rgba(c, 0.55)); gr.addColorStop(1, rgba(c, 0)); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
    for (let i = 0; i < n * 40; i++) { g.fillStyle = R() < 0.4 ? 'rgba(0,0,0,.16)' : rgba(pick(), 0.6); const d = (1 + R() * 2.2) * (s / 64); g.fillRect(x0 + R() * w, y0 + R() * h, d, d); }
    if (blade) { g.strokeStyle = rgba(blade, 0.55); g.lineWidth = Math.max(1, s / 56); g.beginPath(); for (let i = 0; i < n * 34; i++) { const x = x0 + R() * w, y = y0 + R() * h, l = s * (0.04 + R() * 0.08); g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * l, y - l); } g.stroke(); }
    for (let i = 0; i < n * (PEBBLES[kind] || 0); i++) pebble(g, x0 + R() * w, y0 + R() * h, s * (0.025 + R() * 0.06), R);
    const veins = kind === 'ice' ? ['rgba(255,255,255,.5)', 1.4, 0.02] : kind === 'lava' ? ['rgba(255,214,110,.75)', 2.2, 0.035] : null;
    if (veins) { g.strokeStyle = veins[0]; g.lineWidth = s * veins[2]; for (let i = 0; i < n * veins[1]; i++) { let x = x0 + R() * w, y = y0 + R() * h; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (R() - 0.5) * s * 0.5; y += (R() - 0.5) * s * 0.5; g.lineTo(x, y); } g.stroke(); } }
  }
  // Брусчатка (улицы города, двор замка): ряды тёсаных камней со сдвигом, в швах темно
  const COBBLED = ['city', 'castle'];
  function cobble(g, x0, y0, w, h, s, R) {
    g.fillStyle = '#2b2824'; g.fillRect(x0, y0, w, h);
    const rh = s / 3.4;
    for (let y = y0 - rh, row = 0; y < y0 + h; y += rh, row++) for (let x = x0 - (row % 2) * rh * 0.6 - R() * rh * 0.4; x < x0 + w;) {
      const sw = rh * (0.85 + R() * 0.5), l = 32 + R() * 20, warm = R() < 0.18, gp = Math.max(1, s / 36);
      g.fillStyle = `hsl(${warm ? 28 + R() * 10 : 205 + R() * 25},${warm ? 14 : 6 + R() * 6}%,${l}%)`; g.fillRect(x + gp, y + gp, sw - gp * 2, rh - gp * 2);
      g.fillStyle = 'rgba(255,245,230,.13)'; g.fillRect(x + gp, y + gp, sw - gp * 2, Math.max(1, rh * 0.14));
      g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(x + gp, y + rh - gp - Math.max(1, rh * 0.16), sw - gp * 2, Math.max(1, rh * 0.16));
      x += sw;
    }
  }
  // Каменные плиты клетки: одна, две или четыре, с фаской, крапом и трещинами; warm — светлее (пол в доме)
  // Камень по теме подземелья: оттенок, насыщенность и светлота плит пола; цвет кладки стен
  const STONE_TH = {
    fort: { h: 205, s: -4, l: -1, wall: 0xb8c2cc }, temple: { h: 36, s: 6, l: 4, wall: 0xf0d8b0 }, cult: { h: 355, s: 4, l: -7, wall: 0x8a6a66 },
    tomb: { h: 42, s: -3, l: 9, wall: 0xe6dfd2 }, flooded: { h: 88, s: -1, l: -5, wall: 0x9aa894, water: { shallow: 0x3e6258, deep: 0x0b1d1f, glint: 0.12, foam: 0.1 } },
  };
  let TH = {};
  function flag(g, x, y, s, warm) {
    const R = mulberry(x * 7919 + y * 104729 + 13), X = x * s, Y = y * s, lay = R(), k = s / 64;
    const rects = lay < 0.3 ? [[0, 0, 1, 1]] : lay < 0.55 ? [[0, 0, 1, 0.5], [0, 0.5, 1, 0.5]] : lay < 0.8 ? [[0, 0, 0.5, 1], [0.5, 0, 0.5, 1]] : [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]];
    g.fillStyle = '#0d0b09'; g.fillRect(X, Y, s, s);
    for (const [a, b, c, d] of rects) {
      const x0 = X + a * s + 1.5 * k, y0 = Y + b * s + 1.5 * k, w = c * s - 3 * k, h = d * s - 3 * k, j = () => (R() - 0.5) * 2.4 * k;
      const p = [[x0 + j(), y0 + j()], [x0 + w + j(), y0 + j()], [x0 + w + j(), y0 + h + j()], [x0 + j(), y0 + h + j()]];
      const L = (warm ? 33 : 25) + (TH.l || 0) + R() * 11, hue = (TH.h ?? 24) + R() * 16, sat = Math.max(0, (warm ? 12 : 6) + (TH.s || 0) + R() * 9);
      g.beginPath(); p.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.closePath();
      const gr = g.createLinearGradient(x0, y0, x0 + w, y0 + h); gr.addColorStop(0, `hsl(${hue},${sat}%,${L + 5}%)`); gr.addColorStop(1, `hsl(${hue},${sat}%,${L - 7}%)`);
      g.fillStyle = gr; g.fill();
      g.save(); g.clip();
      for (let i = 0; i < 30; i++) { g.fillStyle = R() < 0.5 ? 'rgba(255,240,220,.05)' : 'rgba(0,0,0,.13)'; g.fillRect(x0 + R() * w, y0 + R() * h, (1 + R() * 2.5) * k, (1 + R() * 2.5) * k); }
      if (R() < 0.55) { const bx = x0 + R() * w, by = y0 + R() * h, br = (8 + R() * 18) * k, bg = g.createRadialGradient(bx, by, 0, bx, by, br); bg.addColorStop(0, R() < 0.5 ? 'rgba(0,0,0,.18)' : 'rgba(255,230,200,.07)'); bg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = bg; g.fillRect(bx - br, by - br, br * 2, br * 2); }
      if (R() < 0.25) { g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = k; g.beginPath(); let cx = x0 + R() * w, cy = y0 + R() * h; g.moveTo(cx, cy); for (let i = 0; i < 4; i++) { cx += (R() - 0.5) * 18 * k; cy += (R() - 0.5) * 18 * k; g.lineTo(cx, cy); } g.stroke(); }
      g.restore();
      g.lineWidth = 1.2 * k;
      g.strokeStyle = 'rgba(255,235,210,.10)'; g.beginPath(); g.moveTo(p[3][0], p[3][1]); g.lineTo(p[0][0], p[0][1]); g.lineTo(p[1][0], p[1][1]); g.stroke();
      g.strokeStyle = 'rgba(0,0,0,.38)'; g.beginPath(); g.moveTo(p[1][0], p[1][1]); g.lineTo(p[2][0], p[2][1]); g.lineTo(p[3][0], p[3][1]); g.stroke();
    }
  }
  // Дощатый пол на всё поле: доски вдоль, разной длины, со стыками и волокнами
  function planks(g, W, H, s, R) {
    const bh = s / 3;
    for (let r = 0; r * bh < H; r++) for (let x = -R() * s; x < W;) {
      const len = s * (1.5 + R() * 2), y = r * bh, L = 19 + R() * 9;
      g.fillStyle = `hsl(${24 + R() * 10},${28 + R() * 10}%,${L}%)`; g.fillRect(x, y, len, bh);
      g.strokeStyle = 'rgba(0,0,0,.22)'; g.lineWidth = Math.max(1, s / 90); g.beginPath();
      for (let i = 0; i < 4; i++) { const yy = y + R() * bh; g.moveTo(x + R() * len * 0.3, yy); g.lineTo(x + len * (0.6 + R() * 0.4), yy + (R() - 0.5) * 2); } g.stroke();
      g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(x + len - s / 40, y, s / 40, bh); g.fillRect(x, y + bh - s / 48, len, s / 48);
      g.fillStyle = 'rgba(255,230,190,.07)'; g.fillRect(x, y, len, s / 48);
      x += len;
    }
  }
  // Пятно местности: клетки, раздутые и с неровным краем — чтобы граница не шла по квадратам
  function blot(g, cells, has, s, grow, R) {
    g.fillStyle = g.strokeStyle = '#fff'; g.lineJoin = 'round'; g.lineWidth = grow * 2 * s;
    cells.forEach(([x, y, flat]) => {
      g.fillRect(x * s - 0.5, y * s - 0.5, s + 1, s + 1); if (flat) return; g.strokeRect(x * s, y * s, s, s);
      [[0, -1], [1, 0], [0, 1], [-1, 0]].forEach(([dx, dy]) => {
        if (has(x + dx, y + dy)) return;
        for (let i = 0; i < 6; i++) {
          const t = R(), out = grow * s * (0.2 + R() * 1.2), r = s * (0.05 + R() * 0.13);
          const cx = (x + 0.5 + dx * 0.5 + (dx ? 0 : t - 0.5)) * s + dx * out, cy = (y + 0.5 + dy * 0.5 + (dy ? 0 : t - 0.5)) * s + dy * out;
          g.beginPath(); g.arc(cx, cy, r, 0, 6.283); g.fill();
        }
      });
    });
  }
  // [грунт, типы клеток, раздутие, цвет каймы, ширина каймы, плотность]
  const PATCH = [['road', ['road'], 0.1, 'rgba(0,0,0,.3)', 0.1, 1], ['sand', ['sand'], 0.14, '', 0, 1], ['snow', ['snow'], 0.14, 'rgba(255,255,255,.3)', 0.12, 1],
    ['difficult', ['difficult'], 0.1, 'rgba(0,0,0,.35)', 0.1, 0.92], ['rubble', ['rubble'], 0.1, 'rgba(0,0,0,.35)', 0.1, 0.88], ['rubble', ['massif'], 0.2, 'rgba(0,0,0,.4)', 0.14, 1], ['shade', ['tree', 'thicket', 'bush', 'mushroom'], 0.16, '', 0, 0.72],
    ['bog', ['bog'], 0.12, 'rgba(8,12,6,.75)', 0.16, 1], ['water', ['water'], 0.12, 'rgba(8,12,10,.8)', 0.18, 1], ['ice', ['ice'], 0.1, 'rgba(220,240,255,.4)', 0.1, 1],
    ['lava', ['lava'], 0.1, 'rgba(255,110,20,.95)', 0.28, 1], ['chasm', ['chasm'], 0.06, 'rgba(0,0,0,.95)', 0.22, 1]];
  // Блестящая плёнка над водой, болотом, льдом и лавой — одной плоскостью по маске пятна
  // Вода и болото: цвет у берега и в глубине, сила бликов и пены, непрозрачность у берега и в глубине
  const LIQ = { water: { flow: 1, shallow: 0x58b8c4, deep: 0x0d3a66, glint: 0.3, foam: 1, alpha: [0.5, 0.94], rough: 0.36 }, bog: { flow: 1, shallow: 0x5c6a30, deep: 0x1a2410, glint: 0.05, foam: 0.3, alpha: [0.55, 0.9], rough: 0.45 },
    ice: { color: 0xe2f4ff, opacity: 0.3, rough: 0.05 }, lava: { lava: 1 } };
  const liquids = {}, tmpCv = document.createElement('canvas');
  let groundSig = '', mapRev = 0, glowK = 0, lavaGlow = []; // glowK — включено ли свечение; lavaGlow — откуда лава светит на берега
  const DUNG = ['dungeon', 'crypt'], TRACE_P = ['weapon', 'ash', 'bedroll', 'hole', 'shovel', 'tracks_e', 'tracks_s'];
  function paintTrace(g, p, X, Y, s, R) {
    const cx = X + s / 2, cy = Y + s / 2;
    g.save();
    if (p === 'weapon') { // обломки оружия: сломанный клинок и древко
      g.translate(cx, cy); g.rotate(R() * 6.28); g.fillStyle = 'rgba(170,175,185,.9)'; g.fillRect(-s * 0.3, -s * 0.03, s * 0.36, s * 0.06); g.fillStyle = 'rgba(90,60,30,.9)'; g.fillRect(s * 0.06, -s * 0.035, s * 0.12, s * 0.07);
      g.rotate(1.2 + R()); g.fillStyle = 'rgba(110,80,45,.9)'; g.fillRect(-s * 0.05, s * 0.1, s * 0.36, s * 0.045);
    } else if (p === 'ash') { // остывшее кострище: пепел, угли, камни кругом
      const gr = g.createRadialGradient(cx, cy, 0, cx, cy, s * 0.38); gr.addColorStop(0, 'rgba(30,26,22,.95)'); gr.addColorStop(0.7, 'rgba(70,66,60,.75)'); gr.addColorStop(1, 'rgba(70,66,60,0)'); g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, s * 0.38, 0, 6.29); g.fill();
      for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.28; g.fillStyle = 'rgba(120,114,104,.95)'; g.beginPath(); g.arc(cx + Math.cos(a) * s * 0.36, cy + Math.sin(a) * s * 0.36, s * 0.055, 0, 6.29); g.fill(); }
      for (let i = 0; i < 4; i++) { g.fillStyle = 'rgba(60,40,25,.95)'; g.fillRect(cx + (R() - 0.5) * s * 0.3, cy + (R() - 0.5) * s * 0.3, s * 0.16, s * 0.04); }
    } else if (p === 'bedroll') { // скатка и мешок
      g.fillStyle = 'rgba(110,70,40,.9)'; g.fillRect(X + s * 0.15, Y + s * 0.2, s * 0.7, s * 0.3); g.fillStyle = 'rgba(80,90,60,.9)'; g.fillRect(X + s * 0.15, Y + s * 0.2, s * 0.2, s * 0.3);
      g.fillStyle = 'rgba(140,115,80,.9)'; g.beginPath(); g.ellipse(X + s * 0.6, Y + s * 0.72, s * 0.14, s * 0.12, 0, 0, 6.29); g.fill();
    } else if (p === 'hole') { // яма в полу: снятые плиты, тёмная земля
      g.fillStyle = 'rgba(70,52,34,.9)'; g.beginPath(); g.ellipse(cx, cy, s * 0.42, s * 0.36, 0.3, 0, 6.29); g.fill();
      const gr = g.createRadialGradient(cx, cy, 0, cx, cy, s * 0.3); gr.addColorStop(0, 'rgba(8,6,4,.95)'); gr.addColorStop(1, 'rgba(30,22,14,.6)'); g.fillStyle = gr; g.beginPath(); g.ellipse(cx, cy, s * 0.3, s * 0.24, 0.3, 0, 6.29); g.fill();
    } else if (p === 'shovel') { // брошенная лопата
      g.translate(cx, cy); g.rotate(R() * 6.28); g.fillStyle = 'rgba(110,80,45,.95)'; g.fillRect(-s * 0.36, -s * 0.025, s * 0.5, s * 0.05); g.fillStyle = 'rgba(140,145,150,.95)'; g.beginPath(); g.moveTo(s * 0.14, -s * 0.1); g.lineTo(s * 0.36, -s * 0.08); g.lineTo(s * 0.4, 0); g.lineTo(s * 0.36, s * 0.08); g.lineTo(s * 0.14, s * 0.1); g.closePath(); g.fill();
    } else if (p.startsWith('tracks')) { // следы в пыли: пары отпечатков вдоль направления
      const d = p.split('_')[1] || 'e', [dx, dy] = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] }[d];
      g.fillStyle = 'rgba(20,16,12,.38)';
      for (let i = 0; i < 3; i++) { const t = -0.33 + i * 0.33, side = i % 2 ? 1 : -1; g.beginPath(); g.ellipse(cx + dx * t * s - dy * side * s * 0.09, cy + dy * t * s + dx * side * s * 0.09, s * (dx ? 0.08 : 0.05), s * (dx ? 0.05 : 0.08), 0, 0, 6.29); g.fill(); }
    }
    g.restore();
  }

  function paintGround() {
    TH = (S.tpl === 'dungeon' && STONE_TH[S.v]) || {};
    wallMats[0].color.set(TH.wall || 0xffffff); wallMats[1].color.set(TH.wall ? new THREE.Color(0xd0c8c0).multiply(new THREE.Color(TH.wall)) : 0xd0c8c0);
    const map = S.map, sig = `${S.w}x${S.h}|${S.ground}${S.rocky ? 'r' : ''}|${S.tpl}|${S.v || ''}|${S.season || ''}|${JSON.stringify(S.flights)}|${Object.keys(S.props).length}|` + Object.entries(map).map(([k, t]) => k + t).join(',');
    if (sig === groundSig) return; groundSig = sig; mapRev++; planRev = mapRev; classify();
    // Текстура пола: на телефонах не больше 2560 точек по длинной стороне (видеопамять)
    const s = Math.max(20, Math.min(64, Math.floor((fine ? 4096 : 2560) / Math.max(S.w, S.h)))), W = S.w * s, H = S.h * s;
    if (groundCv.width !== W || groundCv.height !== H) { groundTex.dispose(); groundCv.width = W; groundCv.height = H; }
    tmpCv.width = W; tmpCv.height = H; gs = s;
    const g = groundCv.getContext('2d'), tg = tmpCv.getContext('2d'), R = mulberry(S.w * 31 + S.h), at = (x, y) => map[`${x}_${y}`];
    const by = {}; Object.entries(map).forEach(([k, t]) => { const [x, y] = k.split('_').map(Number); if (x >= 0 && y >= 0 && x < S.w && y < S.h) { const key = massif.has(k) ? 'massif' : pales.has(k) ? 'pale' : thin.has(k) ? 'thinw' : wells.has(k) ? (D4.some(([dx, dy]) => map[`${x + dx}_${y + dy}`] === 'road') ? 'road' : 'wellc') : t; (by[key] = by[key] || []).push([x, y]); } });
    // Основа: грунт по виду местности, доски или каменные плиты
    const gk = S.ground === 'stone' && !S.rocky ? '' : S.ground; // каменная земля гор — не плиты подземелья
    if (SOIL[gk]) soil(g, gk, 0, 0, W, H, s, R);
    else if (S.ground === 'wood') { g.fillStyle = '#1a120b'; g.fillRect(0, 0, W, H); planks(g, W, H, s, R); }
    else for (let y = 0; y < S.h; y++) for (let x = 0; x < S.w; x++) flag(g, x, y, s, false);
    PATCH.forEach(([kind, types, grow, rim, rimW, alpha], pi) => {
      let cells = types.flatMap((t) => by[t] || []);
      // Мост над водой — вода идёт и под ним
      if (LIQ[kind]) cells = cells.concat((by.bridge || []).filter(([x, y]) => [[0, -1], [1, 0], [0, 1], [-1, 0]].some(([dx, dy]) => at(x + dx, y + dy) === kind)).map(([x, y]) => [x, y, 1]));
      const L = LIQ[kind] && (liquids[kind] = liquids[kind] || {});
      if (L && L.mesh) L.mesh.visible = cells.length > 0;
      if (kind === 'lava') lavaGlow = [];
      if (!cells.length) return;
      const set = new Set(cells.map(([x, y]) => `${x}_${y}`)), has = (x, y) => set.has(`${x}_${y}`);
      const xs = cells.map((c) => c[0]), ys = cells.map((c) => c[1]), x0 = (Math.min(...xs) - 1) * s, y0 = (Math.min(...ys) - 1) * s, w = (Math.max(...xs) + 2) * s - x0, h = (Math.max(...ys) + 2) * s - y0;
      tg.globalCompositeOperation = 'source-over'; tg.clearRect(0, 0, W, H);
      blot(tg, cells, has, s, grow, mulberry(pi * 977 + 5));
      tg.globalCompositeOperation = 'source-atop';
      if (kind === 'road' && COBBLED.includes(S.tpl)) cobble(tg, x0, y0, w, h, s, mulberry(pi * 131 + 7)); else soil(tg, kind, x0, y0, w, h, s, mulberry(pi * 131 + 7));
      g.save(); g.globalAlpha = alpha; if (rim) { g.shadowColor = rim; g.shadowBlur = rimW * s; } g.drawImage(tmpCv, 0, 0); g.restore();
      if (!L) return;
      // Маска для блестящей плёнки — те же пятна (то же зерно), вдвое мельче
      const ms = s / 2, P = LIQ[kind];
      if (!L.mesh) {
        L.cv = document.createElement('canvas'); L.tex = new THREE.CanvasTexture(L.cv); L.depthU = { value: null };
        let mat;
        if (P.lava) mat = lavaMat(L); else if (P.flow) mat = waterMat(P, L);
        else { mat = new THREE.MeshStandardMaterial({ color: P.color, roughness: P.rough, metalness: 0.3 }); mat.alphaMap = L.tex; mat.transparent = true; mat.opacity = P.opacity; mat.depthWrite = false; }
        L.mesh = new THREE.Mesh(unit, mat); L.mesh.position.y = 0.002; L.mesh.renderOrder = -0.5; L.mesh.receiveShadow = !P.lava; scene.add(L.mesh);
      }
      if (L.U) { const Q = (kind === 'water' && TH.water) || P; L.U.uShallow.value.set(Q.shallow); L.U.uDeep.value.set(Q.deep); L.U.uGlint.value = Q.glint; L.U.uFoam.value = Q.foam; }
      // Глубина: расстояние клетки до берега (за краем поля вода продолжается) — по нему вода темнеет, а лава раскаляется
      {
        const dw = S.w, dh = S.h, d = new Float32Array(dw * dh), da = (x, y) => (x < 0 || y < 0 || x >= dw || y >= dh ? 1e3 : d[y * dw + x]);
        cells.forEach(([x, y]) => { d[y * dw + x] = 1e3; });
        for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) if (d[y * dw + x]) d[y * dw + x] = Math.min(d[y * dw + x], da(x - 1, y) + 1, da(x, y - 1) + 1, da(x - 1, y - 1) + 1.41, da(x + 1, y - 1) + 1.41);
        for (let y = dh - 1; y >= 0; y--) for (let x = dw - 1; x >= 0; x--) if (d[y * dw + x]) d[y * dw + x] = Math.min(d[y * dw + x], da(x + 1, y) + 1, da(x, y + 1) + 1, da(x + 1, y + 1) + 1.41, da(x - 1, y + 1) + 1.41);
        const px = new Uint8Array(dw * dh); for (let i = 0; i < px.length; i++) px[i] = Math.max(0, Math.min(255, ((d[i] - 0.5) / 2.5) * 255));
        if (L.depthU.value) L.depthU.value.dispose();
        const dt = new THREE.DataTexture(px, dw, dh, THREE.RedFormat); dt.magFilter = dt.minFilter = THREE.LinearFilter; dt.needsUpdate = true; L.depthU.value = dt;
        if (kind === 'lava') lavaGlow = cells.filter(([x, y]) => (x * 7 + y * 13) % 4 === 0 && D4.some(([dx, dy]) => !has(x + dx, y + dy))).slice(0, 60).map(([x, y]) => ({ x: x + 0.5, y: y + 0.5, px: x + 0.5, pz: y + 0.5, py: 0.4, r: 3.4, lava: 1 }));
      }
      if (L.cv.width !== S.w * ms || L.cv.height !== S.h * ms) { L.tex.dispose(); L.cv.width = S.w * ms; L.cv.height = S.h * ms; }
      const mg = L.cv.getContext('2d'); mg.fillStyle = '#000'; mg.fillRect(0, 0, L.cv.width, L.cv.height);
      blot(mg, cells, has, ms, grow, mulberry(pi * 977 + 5)); L.tex.needsUpdate = true;
      L.mesh.scale.set(S.w, 1, S.h); L.mesh.position.x = S.w / 2; L.mesh.position.z = S.h / 2; L.mesh.visible = true;
    });
    // Пол в доме — тёплые плиты ровно по клеткам
    (by.floor || []).forEach(([x, y]) => flag(g, x, y, s, true));
    // …и под мебелью, ящиками, лестницей и очагом, которые стоят на этом полу
    const inside = new Set(), fq = (by.floor || []).slice();
    while (fq.length) {
      const [x, y] = fq.pop();
      D4.forEach(([dx, dy]) => { const k = `${x + dx}_${y + dy}`, t = map[k]; if (inside.has(k) || !(['furn', 'board', 'crate', 'stairs'].includes(t) || (t === 'rock' && hearth.has(k)))) return; inside.add(k); flag(g, x + dx, y + dy, s, true); fq.push([x + dx, y + dy]); });
    }
    // Тонкая стена стоит посередине клетки: под ней — пол дома (если дом рядом) и тёмная полоса основания
    (by.thinw || []).forEach(([x, y]) => {
      if ([-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => at(x + dx, y + dy) === 'floor'))) flag(g, x, y, s, true);
      const link = (dx, dy) => at(x + dx, y + dy) === 'wall' || !!S.doors[`${x + dx}_${y + dy}`], cx = (x + 0.5) * s, cy = (y + 0.5) * s, t = 0.21 * s;
      g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(cx - t, cy - t, t * 2, t * 2);
      if (link(0, -1)) g.fillRect(cx - t, y * s, t * 2, s / 2 - t); if (link(0, 1)) g.fillRect(cx - t, cy + t, t * 2, s / 2 - t); if (link(1, 0)) g.fillRect(cx + t, cy - t, s / 2 - t, t * 2); if (link(-1, 0)) g.fillRect(x * s, cy - t, s / 2 - t, t * 2);
    });
    (by.wall || []).forEach(([x, y]) => { g.fillStyle = '#100d0b'; g.fillRect(x * s, y * s, s, s); });
    (by.roof || []).forEach(([x, y]) => { g.fillStyle = '#0c0a08'; g.fillRect(x * s, y * s, s, s); });
    // Ковры: узорная кайма по краю, соседние клетки сливаются в один ковёр
    Object.entries(S.props).forEach(([k, p]) => {
      if (p !== 'rug' || (map[k] && map[k] !== 'floor')) return;
      const [x, y] = k.split('_').map(Number), rug = (a, b) => S.props[`${a}_${b}`] === 'rug', X = x * s, Y = y * s, b = s * 0.12;
      g.fillStyle = '#7a2a26'; g.fillRect(X, Y, s, s);
      g.fillStyle = '#c8a04a'; if (!rug(x, y - 1)) g.fillRect(X, Y, s, b); if (!rug(x, y + 1)) g.fillRect(X, Y + s - b, s, b); if (!rug(x - 1, y)) g.fillRect(X, Y, b, s); if (!rug(x + 1, y)) g.fillRect(X + s - b, Y, b, s);
      g.fillStyle = 'rgba(255,220,150,.35)'; g.beginPath(); g.moveTo(X + s / 2, Y + s * 0.25); g.lineTo(X + s * 0.75, Y + s / 2); g.lineTo(X + s / 2, Y + s * 0.75); g.lineTo(X + s * 0.25, Y + s / 2); g.closePath(); g.fill();
    });
    // Узоры на полу: мозаика храма (кольца и лучи из смальты), ритуальный круг культа (линии и знаки), пятна крови
    const decals = (name) => Object.entries(S.props).filter(([k, p]) => p === name && (!map[k] || map[k] === 'floor')).map(([k]) => k.split('_').map(Number));
    const disc = (cells, paint) => {
      if (!cells.length) return;
      const xs = cells.map((c) => c[0]), ys = cells.map((c) => c[1]), cx = ((Math.min(...xs) + Math.max(...xs) + 1) / 2) * s, cy = ((Math.min(...ys) + Math.max(...ys) + 1) / 2) * s, rad = ((Math.max(...xs) - Math.min(...xs) + 1) / 2) * s;
      g.save(); g.beginPath(); cells.forEach(([x, y]) => g.rect(x * s, y * s, s, s)); g.clip(); paint(cx, cy, rad); g.restore();
    };
    // Соседние клетки узора — одна фигура
    const groups = (cells) => { const left = new Set(cells.map(([x, y]) => `${x}_${y}`)), out = []; while (left.size) { const st = [left.values().next().value], comp = []; left.delete(st[0]); while (st.length) { const k = st.pop(), [x, y] = k.split('_').map(Number); comp.push([x, y]); D4.forEach(([dx, dy]) => { const n = `${x + dx}_${y + dy}`; if (left.has(n)) { left.delete(n); st.push(n); } }); } out.push(comp); } return out; };
    groups(decals('mosaic')).forEach((c) => disc(c, (cx, cy, rad) => {
      const Rm = mulberry(cx * 3 + cy), tile = s * 0.1, cols = ['#3e5a70', '#a8874a', '#6e3a30', '#cfc3a6', '#46604c'];
      for (let y = cy - rad; y < cy + rad; y += tile) for (let x = cx - rad; x < cx + rad; x += tile) {
        const d = Math.hypot(x - cx, y - cy) / rad; if (d > 0.98) continue;
        const ring = Math.floor(d * 6), ang = Math.atan2(y - cy, x - cx), ray = Math.floor(((ang + Math.PI) / (Math.PI * 2)) * 12) % 2;
        g.fillStyle = cols[(ring + (ring % 2 ? ray : 0)) % cols.length]; g.globalAlpha = (0.48 + Rm() * 0.2) * (1 - d * 0.3); g.fillRect(x + 0.5, y + 0.5, tile - 1, tile - 1);
      }
      g.globalAlpha = 0.55; g.strokeStyle = '#a8874a'; g.lineWidth = s * 0.04; g.beginPath(); g.arc(cx, cy, rad * 0.97, 0, 6.29); g.stroke(); g.globalAlpha = 1;
    }));
    groups(decals('circle')).forEach((c) => disc(c, (cx, cy, rad) => {
      g.strokeStyle = 'rgba(150,20,20,.85)'; g.lineWidth = s * 0.06;
      [0.92, 0.72].forEach((k) => { g.beginPath(); g.arc(cx, cy, rad * k, 0, 6.29); g.stroke(); });
      g.beginPath(); for (let i = 0; i <= 5; i++) { const a = -Math.PI / 2 + (i * 4 * Math.PI) / 5, px = cx + Math.cos(a) * rad * 0.72, py = cy + Math.sin(a) * rad * 0.72; if (i) g.lineTo(px, py); else g.moveTo(px, py); } g.stroke();
      g.fillStyle = 'rgba(150,20,20,.85)'; g.font = `${Math.round(s * 0.28)}px serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; g.save(); g.translate(cx + Math.cos(a) * rad * 0.82, cy + Math.sin(a) * rad * 0.82); g.rotate(a + Math.PI / 2); g.fillText('ᚱᚦᛟᛉᚹᛞᛗᛚᛜᛝ'[i], 0, 0); g.restore(); }
    }));
    // Нажимные плиты (зал-ловушка), россыпи монет (сокровищница), кандалы на полу камеры
    decals('plate').forEach(([x, y]) => {
      const X = x * s, Y = y * s, m = s * 0.12; g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(X + m - 1, Y + m - 1, s - 2 * m + 2, s - 2 * m + 2);
      g.fillStyle = 'rgba(150,140,125,.55)'; g.fillRect(X + m, Y + m, s - 2 * m, s - 2 * m); g.strokeStyle = 'rgba(30,24,20,.6)'; g.lineWidth = s / 32; g.strokeRect(X + m, Y + m, s - 2 * m, s - 2 * m);
      g.strokeStyle = 'rgba(60,50,40,.45)'; g.beginPath(); g.arc(X + s / 2, Y + s / 2, s * 0.14, 0, 6.29); g.moveTo(X + s / 2, Y + s * 0.3); g.lineTo(X + s / 2, Y + s * 0.7); g.stroke();
    });
    decals('gold').forEach(([x, y]) => {
      const Rg = mulberry(x * 211 + y * 97);
      for (let i = 0; i < 26; i++) { const px = (x + 0.15 + Rg() * 0.7) * s, py = (y + 0.15 + Rg() * 0.7) * s, r = s * (0.03 + Rg() * 0.025); g.fillStyle = Rg() < 0.8 ? `rgba(${220 + Rg() * 30},${170 + Rg() * 40},${50 + Rg() * 30},.95)` : 'rgba(210,215,225,.9)'; g.beginPath(); g.ellipse(px, py, r, r * 0.8, 0, 0, 6.29); g.fill(); g.strokeStyle = 'rgba(90,60,10,.5)'; g.lineWidth = 1; g.stroke(); }
    });
    decals('shackle').forEach(([x, y]) => {
      const X = (x + 0.5) * s, Y = (y + 0.25) * s; g.strokeStyle = 'rgba(70,70,78,.9)'; g.lineWidth = s / 28;
      for (let i = 0; i < 6; i++) { g.beginPath(); g.ellipse(X + (i - 2.5) * s * 0.07, Y + Math.sin(i) * s * 0.02, s * 0.035, s * 0.022, 0, 0, 6.29); g.stroke(); }
      [-1, 1].forEach((q) => { g.beginPath(); g.arc(X + q * s * 0.24, Y + s * 0.05, s * 0.06, 0, 6.29); g.stroke(); });
    });
    // Следы событий (бой, лагерь, раскопки, следы в пыли) — общий рисовальщик paintTrace
    Object.entries(S.props).forEach(([k, p]) => { if (!TRACE_P.includes(p) || (map[k] && map[k] !== 'floor')) return; const [x, y] = k.split('_').map(Number); paintTrace(g, p, x * s, y * s, s, mulberry(x * 7 + y * 131)); });
    decals('blood').forEach(([x, y]) => {
      const Rb = mulberry(x * 131 + y * 71), X = (x + 0.5) * s, Y = (y + 0.5) * s;
      for (let i = 0; i < 7; i++) { const r = s * (i ? 0.04 + Rb() * 0.08 : 0.2 + Rb() * 0.1), ox = i ? (Rb() - 0.5) * s * 0.8 : 0, oy = i ? (Rb() - 0.5) * s * 0.8 : 0; g.fillStyle = `rgba(${70 + Rb() * 30},6,6,${0.6 + Rb() * 0.25})`; g.beginPath(); g.ellipse(X + ox, Y + oy, r, r * (0.6 + Rb() * 0.4), Rb() * 3, 0, 6.29); g.fill(); }
    });
    // Проём лестницы вниз — темнота
    flightAt.forEach(({ f }, k) => { if (!f.down) return; const [x, y] = k.split('_').map(Number); g.fillStyle = '#060504'; g.fillRect(x * s, y * s, s, s); });
    // Подземелье и склеп: паутина в углах, мох и подтёки у стен, лужи, кости — нарисованы на полу (по ним можно ходить)
    if (DUNG.includes(S.tpl)) {
      const th = S.v || '', mossP = th === 'flooded' ? 0.45 : th === 'tomb' || S.tpl === 'crypt' ? 0.18 : 0.1, puddleP = th === 'flooded' ? 0.05 : 0.012;
      const W_ = (x, y) => at(x, y) === 'wall';
      (by.floor || []).forEach(([x, y]) => {
        const k = `${x}_${y}`; if (S.doors[k]) return;
        const Rr = mulberry(x * 92821 + y * 68917 + 5), X = x * s, Y = y * s;
        // Паутина: угол, где сходятся две стены
        [[0, 0, -1, -1], [1, 0, 1, -1], [0, 1, -1, 1], [1, 1, 1, 1]].forEach(([cx, cy, dx, dy]) => {
          if (!(W_(x + dx, y) && W_(x, y + dy)) || Rr() > 0.4) return;
          const ox = X + cx * s, oy = Y + cy * s, sx = -dx, sy = -dy, L = s * (0.45 + Rr() * 0.3);
          g.save(); g.strokeStyle = 'rgba(225,225,230,.32)'; g.lineWidth = Math.max(1, s / 48);
          for (let i = 0; i <= 4; i++) { const a = (i / 4) * (Math.PI / 2); g.beginPath(); g.moveTo(ox, oy); g.lineTo(ox + sx * Math.cos(a) * L, oy + sy * Math.sin(a) * L); g.stroke(); }
          for (let r = 0.3; r <= 1; r += 0.23) { g.beginPath(); for (let i = 0; i <= 4; i++) { const a = (i / 4) * (Math.PI / 2), px = ox + sx * Math.cos(a) * L * r, py = oy + sy * Math.sin(a) * L * r; if (i) g.quadraticCurveTo(ox + sx * Math.cos(a - 0.2) * L * r * 0.85, oy + sy * Math.sin(a - 0.2) * L * r * 0.85, px, py); else g.moveTo(px, py); } g.stroke(); }
          g.restore();
        });
        // Мох и сырые подтёки вдоль стены
        [[0, -1], [0, 1], [-1, 0], [1, 0]].forEach(([dx, dy]) => {
          if (!W_(x + dx, y + dy) || Rr() > mossP) return;
          for (let i = 0; i < 6; i++) {
            const t = Rr(), e = Rr() * 0.22, px = dx ? X + (dx > 0 ? s - e * s : e * s) : X + t * s, py = dy ? Y + (dy > 0 ? s - e * s : e * s) : Y + t * s, r = s * (0.05 + Rr() * 0.08);
            g.fillStyle = `rgba(${50 + Rr() * 30},${80 + Rr() * 40},${30 + Rr() * 20},${0.35 + Rr() * 0.25})`; g.beginPath(); g.arc(px, py, r, 0, 6.29); g.fill();
          }
        });
        // Лужа: тёмное пятно с бликом
        if (Rr() < puddleP) { const px = X + s * (0.3 + Rr() * 0.4), py = Y + s * (0.3 + Rr() * 0.4), rx = s * (0.25 + Rr() * 0.25), ry = rx * (0.5 + Rr() * 0.3); g.fillStyle = 'rgba(8,12,14,.45)'; g.beginPath(); g.ellipse(px, py, rx, ry, Rr() * 3, 0, 6.29); g.fill(); g.fillStyle = 'rgba(170,190,200,.12)'; g.beginPath(); g.ellipse(px - rx * 0.3, py - ry * 0.3, rx * 0.35, ry * 0.2, 0.4, 0, 6.29); g.fill(); }
        // Кости: пара косточек на полу
        if (Rr() < 0.02) { g.save(); g.translate(X + s * (0.3 + Rr() * 0.4), Y + s * (0.3 + Rr() * 0.4)); g.fillStyle = 'rgba(220,210,185,.85)'; for (let i = 0; i < 2 + Math.floor(Rr() * 2); i++) { g.rotate(Rr() * 3); g.fillRect(-s * 0.14, -s * 0.018, s * 0.28, s * 0.036); [-1, 1].forEach((q) => { g.beginPath(); g.arc(q * s * 0.14, 0, s * 0.03, 0, 6.29); g.fill(); }); } g.restore(); }
      });
    }
    // Тень у основания стен и под предметами
    for (let y = 0; y < S.h; y++) for (let x = 0; x < S.w; x++) {
      const t = at(x, y); if (t === 'wall') continue;
      const X = x * s, Y = y * s;
      for (const [dx, dy, d, a] of [[0, -1, 0.5, 0.6], [0, 1, 0.25, 0.35], [-1, 0, 0.32, 0.4], [1, 0, 0.32, 0.4]]) {
        if (at(x + dx, y + dy) !== 'wall' || thin.has(`${x + dx}_${y + dy}`) || pales.has(`${x + dx}_${y + dy}`)) continue;
        const gr = dy === -1 ? g.createLinearGradient(0, Y, 0, Y + d * s) : dy === 1 ? g.createLinearGradient(0, Y + s, 0, Y + s - d * s) : dx === -1 ? g.createLinearGradient(X, 0, X + d * s, 0) : g.createLinearGradient(X + s, 0, X + s - d * s, 0);
        gr.addColorStop(0, `rgba(0,0,0,${a})`); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(X, Y, s, s);
      }
      if ((PROPS[t] || t === 'furn' || t === 'board' || wells.has(`${x}_${y}`)) && t !== 'bridge' && t !== 'snow' && !flightAt.has(`${x}_${y}`)) { const gr = g.createRadialGradient(X + s / 2, Y + s / 2, 0, X + s / 2, Y + s / 2, s * 0.6); gr.addColorStop(0, 'rgba(0,0,0,.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(X - s * 0.1, Y - s * 0.1, s * 1.2, s * 1.2); }
    }
    fieldSize.value.set(S.w, S.h);
    groundTex.needsUpdate = true;
  }
  // Кладка стен: камни рядами со сдвигом; верх стены — тёмный срез
  function brickCanvas(top) {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), R = mulberry(top ? 11 : 3);
    g.fillStyle = top ? '#16130f' : '#1d1814'; g.fillRect(0, 0, 256, 256);
    if (top) { for (let i = 0; i < 400; i++) { g.fillStyle = R() < 0.5 ? 'rgba(255,240,220,.05)' : 'rgba(0,0,0,.3)'; g.fillRect(R() * 256, R() * 256, 2 + R() * 4, 2 + R() * 4); } return c; }
    for (let r = 0; r < 8; r++) for (let x = -(r % 2) * 24 - R() * 10; x < 256;) {
      const w = 40 + R() * 26, x0 = Math.max(0, x) + 2, x1 = Math.min(256, x + w) - 2;
      if (x1 > x0) {
        g.fillStyle = `hsl(${24 + R() * 14},${6 + R() * 8}%,${33 + R() * 14}%)`; g.fillRect(x0, r * 32 + 2, x1 - x0, 28);
        g.fillStyle = 'rgba(255,235,210,.12)'; g.fillRect(x0, r * 32 + 2, x1 - x0, 2);
        g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x0, r * 32 + 27, x1 - x0, 3);
        for (let k = 0; k < 12; k++) { g.fillStyle = R() < 0.5 ? 'rgba(255,240,220,.06)' : 'rgba(0,0,0,.18)'; g.fillRect(x0 + R() * (x1 - x0), r * 32 + 2 + R() * 28, 2, 2); }
      }
      x += w;
    }
    return c;
  }
  const brickTex = new THREE.CanvasTexture(brickCanvas(false)), topTex = new THREE.CanvasTexture(brickCanvas(true));
  [brickTex, topTex].forEach((t) => { t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); });
  const wallMats = [new THREE.MeshStandardMaterial({ map: brickTex, bumpMap: brickTex, bumpScale: 3.5, roughness: 0.92, vertexColors: true }), new THREE.MeshStandardMaterial({ map: topTex, roughness: 1, color: 0xd0c8c0, vertexColors: true })];
  // Стены одной сеткой: грани только наружу, кладка идёт сплошной лентой через клетки (а не повторяется в каждой)
  let wallMesh = null, wallSig = '';
  // Бревенчатая стена (деревня, лачуги, верхние этажи): венцы брёвен с тенью в пазах
  const logWallTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), R = mulberry(23);
    for (let i = 0; i < 8; i++) {
      const y = i * 32, gr = g.createLinearGradient(0, y, 0, y + 32), hue = 24 + R() * 8, l = 30 + R() * 8;
      gr.addColorStop(0, `hsl(${hue},45%,${l * 0.45}%)`); gr.addColorStop(0.3, `hsl(${hue},48%,${l * 1.25}%)`); gr.addColorStop(0.62, `hsl(${hue},46%,${l}%)`); gr.addColorStop(1, `hsl(${hue},42%,${l * 0.32}%)`);
      g.fillStyle = gr; g.fillRect(0, y, 256, 32);
      for (let k = 0; k < 16; k++) { g.strokeStyle = `rgba(${R() < 0.5 ? '0,0,0' : '255,220,170'},${0.06 + R() * 0.12})`; g.lineWidth = 0.6 + R(); const yy = y + 4 + R() * 24; g.beginPath(); g.moveTo(0, yy); g.bezierCurveTo(80, yy + (R() - 0.5) * 4, 170, yy + (R() - 0.5) * 4, 256, yy); g.stroke(); }
      if (R() < 0.7) { const kx = R() * 256; g.fillStyle = 'rgba(30,18,10,.55)'; g.beginPath(); g.ellipse(kx, y + 16, 5 + R() * 4, 3 + R() * 2, 0, 0, 6.283); g.fill(); }
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return t;
  })();
  wallMats.push(new THREE.MeshStandardMaterial({ map: logWallTex, bumpMap: logWallTex, bumpScale: 4, roughness: 0.9, vertexColors: true }));
  const THIN = 0.15; // половина толщины тонкой стены
  function buildWalls() {
    // Яркость грани берётся у клетки пола, на которую грань смотрит: стена комнаты видна так же, как сама комната
    // (клетка стены, заслонённая соседней стеной, «не видна» туману войны, хотя её грань у всех на глазах)
    const isWall = (x, y) => S.map[`${x}_${y}`] === 'wall' && !pales.has(`${x}_${y}`), inb = (x, y) => x >= 0 && y >= 0 && x < S.w && y < S.h;
    const D = [[0, -1], [0, 1], [1, 0], [-1, 0]], plan = [];
    // Руины (затонувшие в болоте, заброшенная лачуга, остов корабля, разрушенный город): стены обвалились — каждая клетка своей высоты
    const ruins = S.rooms.filter((r) => r.ruin || r.abandoned || (S.tpl === 'swamp' && r.kind === 'boss' && !Object.keys(S.doors).length));
    const ruined = (x, y) => S.tpl === 'ruins' || ruins.some((r) => { const m = r.abandoned ? 1 : 5; return x >= r.x - m && y >= r.y - m && x < r.x + r.w + m && y < r.y + r.h + m; });
    const hOf = (x, y) => (ruined(x, y) ? WALL_H * (0.28 + 0.62 * rnd(x, y, 17)) : WALL_H);
    // Дерево вместо камня: деревенские дома, лачуги и конюшни, верхние этажи (дощатый пол)
    const huts = S.rooms.filter((r) => r.kind === 'hut' || r.kind === 'stable');
    const woody = (x, y) => S.tpl === 'village' || S.ground === 'wood' || huts.some((r) => x >= r.x - 1 && y >= r.y - 1 && x <= r.x + r.w && y <= r.y + r.h);
    Object.entries(S.map).forEach(([k, t]) => {
      if (t !== 'wall' || pales.has(k)) return;
      const [x, y] = k.split('_').map(Number), own = S.shade(k);
      const f = D.map(([dx, dy]) => (isWall(x + dx, y + dy) ? -1 : inb(x + dx, y + dy) ? S.shade(`${x + dx}_${y + dy}`) : own));
      let top = own; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && inb(x + dx, y + dy) && !isWall(x + dx, y + dy)) top = Math.max(top, S.shade(`${x + dx}_${y + dy}`));
      if (top >= 0 || f.some((v) => v >= 0)) plan.push([x, y, f, top, hOf(x, y), thin.has(k) ? 1 : 0, woody(x, y) ? 1 : 0]);
    });
    const sig = JSON.stringify(plan) + Object.keys(S.doors).length;
    if (sig === wallSig) return; wallSig = sig;
    if (wallMesh) { scene.remove(wallMesh); wallMesh.geometry.dispose(); wallMesh = null; }
    if (!plan.length) return;
    const pos = [], nor = [], uv = [], col = [], side = [], top = [], wood = [], MOSS = [1.15, 1.25, 1];
    const quad = (v, n, uvs, c, into, tint) => { const i = pos.length / 3; v.forEach((p, j) => { pos.push(...p); nor.push(...n); uv.push(...uvs[j]); if (tint) col.push(c * tint[0], c * tint[1], c * tint[2]); else col.push(c, c, c); }); into.push(i, i + 1, i + 2, i, i + 2, i + 3); };
    // Кусок тонкой стены: короб от пола до верха
    const wbox = (x0, z0, x1, z1, Hh, f, m, j, into, low) => {
      const V = (0.5 * Hh) / WALL_H, sh = (i) => (f[i] >= 0 ? f[i] : m) * j;
      quad([[x1, 0, z0], [x0, 0, z0], [x0, Hh, z0], [x1, Hh, z0]], [0, 0, -1], [[x1 / 2, 0], [x0 / 2, 0], [x0 / 2, V], [x1 / 2, V]], sh(0), into);
      quad([[x0, 0, z1], [x1, 0, z1], [x1, Hh, z1], [x0, Hh, z1]], [0, 0, 1], [[x0 / 2, 0], [x1 / 2, 0], [x1 / 2, V], [x0 / 2, V]], sh(1), into);
      quad([[x1, 0, z1], [x1, 0, z0], [x1, Hh, z0], [x1, Hh, z1]], [1, 0, 0], [[z1 / 2, 0], [z0 / 2, 0], [z0 / 2, V], [z1 / 2, V]], sh(2), into);
      quad([[x0, 0, z0], [x0, 0, z1], [x0, Hh, z1], [x0, Hh, z0]], [-1, 0, 0], [[z0 / 2, 0], [z1 / 2, 0], [z1 / 2, V], [z0 / 2, V]], sh(3), into);
      quad([[x0, Hh, z1], [x1, Hh, z1], [x1, Hh, z0], [x0, Hh, z0]], [0, 1, 0], [[x0 / 2, z1 / 2], [x1 / 2, z1 / 2], [x1 / 2, z0 / 2], [x0 / 2, z0 / 2]], m * j, low ? into : top, low ? MOSS : null);
    };
    plan.forEach(([x, y, f, ts, Hh, tn, wd]) => {
      const j = 0.92 + rnd(x, y, 3) * 0.16, u0 = x / 2, u1 = (x + 1) / 2, w0 = y / 2, w1 = (y + 1) / 2, low = Hh < WALL_H - 0.01, into = wd ? wood : side;
      if (tn) {
        // Тонкая стена идёт посередине клетки: столбик в центре и перемычки к соседним стенам и дверям
        const m = Math.max(ts, ...f), link = (dx, dy) => isWall(x + dx, y + dy) || !!S.doors[`${x + dx}_${y + dy}`];
        const n = link(0, -1), s2 = link(0, 1), e = link(1, 0), w = link(-1, 0), t2 = n || s2 || e || w ? THIN : 0.24, cx = x + 0.5, cz = y + 0.5;
        wbox(cx - t2, cz - t2, cx + t2, cz + t2, Hh, f, m, j, into, low);
        if (n) wbox(cx - t2, y, cx + t2, cz - t2, Hh, f, m, j, into, low);
        if (s2) wbox(cx - t2, cz + t2, cx + t2, y + 1, Hh, f, m, j, into, low);
        if (e) wbox(cx + t2, cz - t2, x + 1, cz + t2, Hh, f, m, j, into, low);
        if (w) wbox(x, cz - t2, cx - t2, cz + t2, Hh, f, m, j, into, low);
        return;
      }
      // Толстая стена во всю клетку. Грань рисуется от пола, а над более низкой соседней стеной — от её верха
      D.forEach(([dx, dy], i) => {
        let b = 0, sh = f[i];
        if (sh < 0) { const hn = isWall(x + dx, y + dy) ? (thin.has(`${x + dx}_${y + dy}`) ? 0 : hOf(x + dx, y + dy)) : Hh; if (hn > Hh - 0.02 || ts < 0) return; b = hn; sh = ts; }
        const V0 = (0.5 * b) / WALL_H, V = (0.5 * Hh) / WALL_H;
        if (i === 0) quad([[x + 1, b, y], [x, b, y], [x, Hh, y], [x + 1, Hh, y]], [0, 0, -1], [[u1, V0], [u0, V0], [u0, V], [u1, V]], sh * j, into);
        else if (i === 1) quad([[x, b, y + 1], [x + 1, b, y + 1], [x + 1, Hh, y + 1], [x, Hh, y + 1]], [0, 0, 1], [[u0, V0], [u1, V0], [u1, V], [u0, V]], sh * j, into);
        else if (i === 2) quad([[x + 1, b, y + 1], [x + 1, b, y], [x + 1, Hh, y], [x + 1, Hh, y + 1]], [1, 0, 0], [[w1, V0], [w0, V0], [w0, V], [w1, V]], sh * j, into);
        else quad([[x, b, y], [x, b, y + 1], [x, Hh, y + 1], [x, Hh, y]], [-1, 0, 0], [[w0, V0], [w1, V0], [w1, V], [w0, V]], sh * j, into);
      });
      if (ts >= 0) quad([[x, Hh, y + 1], [x + 1, Hh, y + 1], [x + 1, Hh, y], [x, Hh, y]], [0, 1, 0], [[u0, w1], [u1, w1], [u1, w0], [u0, w0]], ts * j, low ? into : top, low ? MOSS : null); // обломанный верх — та же кладка, чуть замшелая
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(side.concat(top, wood)); geo.addGroup(0, side.length, 0); geo.addGroup(side.length, top.length, 1); geo.addGroup(side.length + top.length, wood.length, 2);
    wallMesh = new THREE.Mesh(geo, wallMats); wallMesh.castShadow = wallMesh.receiveShadow = true; scene.add(wallMesh);
  }
  const propBox = new THREE.Group(), doorBox = new THREE.Group(), lampBox = new THREE.Group(); scene.add(propBox, doorBox, lampBox);
  let propSig = '', doorSig = '', lampSig = '', stale = true, S = null;
  const rnd = (x, y, n) => { const v = Math.sin(x * 127.1 + y * 311.7 + n * 74.7) * 43758.5453; return v - Math.floor(v); };
  const GRAVES = ['grave', 'grave', 'grave2', 'grave2', 'grave3', 'grave4'], RIG = { grave: [0.14, 0.5], grave2: [0.12, 0.5], grave3: [0.05, 0.7], grave4: [0.55, 0.9], crate: [0, 6.28], palm: [0.1, 6.28, 0.16] }; // наклон, поворот, разброс размера
  // Листва по времени года: осенью лиственные деревья рыжие, жёлтые и красные (ели темнеют), зимой ели под снегом,
  // а лиственные стоят голыми (крона почти белая и прозрачная — иней), весной часть деревьев в розовом цвету
  const AUTUMN = [0xc8641e, 0xd8a028, 0xa83a1e, 0xb88a2a, 0xc87a2a];
  function seasonCol(p, x, y, pi) {
    const s = S.season; if (!s || (p.m !== leafMat && p.m !== firMat)) return p.c;
    const q = rnd(x, y, 61);
    if (s === 'autumn') return p.m === leafMat ? AUTUMN[Math.floor(q * AUTUMN.length)] : new THREE.Color(p.c).multiplyScalar(0.75).getHex();
    if (s === 'winter') return p.m === firMat ? new THREE.Color(p.c).lerp(new THREE.Color(0xe6eef6), pi % 2 ? 0.55 : 0.75).getHex() : 0xdfe7ee;
    if (s === 'spring') return p.m === leafMat && q < 0.35 ? (q < 0.17 ? 0xf0b8cc : 0xf6d6e2) : new THREE.Color(p.c).offsetHSL(0.02, 0.08, 0.05).getHex();
    return p.c;
  }
  function buildProps() {
    const cells = Object.entries(S.map).filter(([k, t]) => PROPS[t] && S.shade(k) >= 0 && !massif.has(k) && !flightAt.has(k));
    const sig = `${S.w}x${S.h}|${mapRev}|${S.season || ''}|` + cells.map(([k, t]) => `${k}${t}${S.shade(k)}`).join(',');
    if (sig === propSig) return; propSig = sig;
    propBox.children.slice().forEach((m) => { propBox.remove(m); m.dispose(); });
    const leafy = !['snow', 'sand'].includes(S.ground), by = {};
    // Пальмы — в пустыне, а на побережье — у самого песка
    const palmy = (x, y) => S.ground === 'sand' || (['coast', 'desert'].includes(S.tpl) && [-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => S.map[`${x + dx}_${y + dy}`] === 'sand')));
    cells.forEach(([k, t]) => { const [x, y] = k.split('_').map(Number), v = t === 'tree' ? (palmy(x, y) ? 'palm' : leafy && rnd(x, y, 5) > 0.6 ? 'tree2' : 'tree') : t === 'rock' ? (hearth.has(k) ? 'hearth' : bould.has(k) ? 'boulder' : 'rock') : t === 'grave' ? GRAVES[Math.floor(rnd(x, y, 6) * GRAVES.length)] : t; (by[v] = by[v] || []).push(k); });
    const GM = new THREE.Matrix4(), ZERO = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
    const M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), SC = new THREE.Vector3(), E = new THREE.Euler(), C = new THREE.Color();
    Object.entries(by).forEach(([t, ks]) => PROPS[t].forEach((p, pi) => {
      const im = new THREE.InstancedMesh(p.g, p.m, ks.length); im.receiveShadow = !p.glow; im.castShadow = !p.flat && !p.glow; if (p.flat) im.renderOrder = 0.5;
      ks.forEach((k, i) => {
        const [x, y] = k.split('_').map(Number), r = rnd(x, y, pi), k1 = 1 + (p.v ? (rnd(x, y, p.vi ? 77 + pi : 77) - 0.5) * 2 * p.v : 0), s = p.s || [1, 1, 1], rig = RIG[t];
        const jx = p.jit ? (rnd(x, y, 91 + pi) - 0.5) * p.jit : 0, jz = p.jit ? (rnd(x, y, 92 + pi) - 0.5) * p.jit : 0;
        P.set((rig ? 0 : x + 0.5) + (p.dx || 0) + jx, p.y * (p.v ? k1 : 1), (rig ? 0 : y + 0.5) + (p.dz || 0) + jz); Q.setFromEuler(E.set(0, p.spin ? r * 6.28 : 0, 0)); SC.set(s[0] * k1, s[1] * k1, s[2] * k1);
        if (t === 'hearth') { const d = D4.find(([dx, dy]) => thin.has(`${x + dx}_${y + dy}`)); if (d) { P.x += d[0] * (0.5 - THIN); P.z += d[1] * (0.5 - THIN); } }
        if (t === 'boulder' && deep) { const bk = 1 + Math.min(2.2, Math.max(0, deep[y * S.w + x] - 1)) * 0.34; SC.multiplyScalar(bk); P.y *= bk; }
        if (p.skip && rnd(x, y, 90 + pi) < p.skip) SC.set(0, 0, 0);
        M.compose(P, Q, SC);
        // Предмет из нескольких частей (надгробие) наклоняется и поворачивается целиком
        if (rig) { Q.setFromEuler(E.set((rnd(x, y, 93) - 0.5) * rig[0], (rnd(x, y, 94) - 0.5) * rig[1], (rnd(x, y, 95) - 0.5) * rig[0])); const gs = 1 + (rnd(x, y, 96) - 0.5) * 2 * (rig[2] || 0); M.premultiply(GM.compose(P.set(x + 0.5, 0, y + 0.5), Q, ZERO.set(gs, gs, gs))); }
        im.setMatrixAt(i, M);
        im.setColorAt(i, C.set(seasonCol(p, x, y, pi)).offsetHSL((rnd(x, y, p.vi ? 11 + pi * 3 : 11) - 0.5) * (p.vi ? 0.1 : 0.06), 0, 0).multiplyScalar(S.shade(k) * (0.88 + rnd(x, y, 9 + (p.vi ? pi : 0)) * 0.24)));
      });
      im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
      propBox.add(im);
    }));
  }
  // ---------- Горы: скалы, стоящие сплошным пятном, — один массив с гребнями; чем дальше от края пятна, тем выше ----------
  const D4 = [[0, -1], [1, 0], [0, 1], [-1, 0]], NOROOF = ['dungeon', 'cave', 'crypt', 'mine', 'sewer', 'underdark', 'lair'];
  let planRev = -1, massif = new Set(), hearth = new Set(), deep = null, rockMesh = null, rockSig = '', furnMesh = null, furnSig = '';
  // Колодцы: своя клетка «колодец», а на старых картах поселений — одинокая клетка воды
  const SETTLE = ['village', 'city', 'castle', 'tavern', 'manor', 'temple', 'fair', 'guild', 'graveyard', 'arena'];
  let wells = new Set(), bould = new Set(), flightAt = new Map(), stairY = new Map(), clothMesh = null, barkMesh = null;
  // thin — стены толщиной в треть клетки (дома, заборы); толстыми остаются подземелья, крепостные стены и сплошные массивы.
  // pales — частокол вокруг лагеря гоблинов (в правилах это та же стена)
  const THICK_TPL = ['dungeon', 'cave', 'crypt', 'mine', 'sewer', 'underdark', 'lair'];
  let thin = new Set(), pales = new Set();
  function classify() {
    massif = new Set(); hearth = new Set(); wells = new Set(); bould = new Set(); thin = new Set(); pales = new Set();
    S.rooms.filter((r) => r.kind === 'camp' && r.faction === 'goblin').forEach((r) => {
      const cx = r.x + (r.w >> 1), cy = r.y + (r.h >> 1), rr = (r.w + 3) / 2 + 1;
      for (let y = cy - rr - 2; y <= cy + rr + 2; y++) for (let x = cx - rr - 2; x <= cx + rr + 2; x++) if (S.map[`${x}_${y}`] === 'wall' && Math.abs(Math.hypot(x - cx, y - cy) - rr) <= 1.3) pales.add(`${x}_${y}`);
    });
    if (!THICK_TPL.includes(S.tpl) && (S.tpl || !['', 'stone'].includes(S.ground))) {
      const W = (x, y) => S.map[`${x}_${y}`] === 'wall' && !pales.has(`${x}_${y}`), fort = new Set(), seenW = new Set();
      // Крепостная стена: в замке и городе — стена, которая тянется больше чем на половину карты
      if (['castle', 'city'].includes(S.tpl)) Object.keys(S.map).forEach((k0) => {
        if (S.map[k0] !== 'wall' || seenW.has(k0)) return;
        const comp = [], q = [k0]; let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1; seenW.add(k0);
        while (q.length) { const k = q.pop(), [x, y] = k.split('_').map(Number); comp.push(k); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); D4.forEach(([dx, dy]) => { const n = `${x + dx}_${y + dy}`; if (S.map[n] === 'wall' && !seenW.has(n)) { seenW.add(n); q.push(n); } }); }
        if (x1 - x0 + 1 > S.w * 0.55 || y1 - y0 + 1 > S.h * 0.55) comp.forEach((k) => fort.add(k));
      });
      Object.keys(S.map).forEach((k) => {
        if (S.map[k] !== 'wall' || pales.has(k) || fort.has(k)) return;
        const [x, y] = k.split('_').map(Number);
        for (const [ax, ay] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) if (W(x + ax, y + ay) && W(x + ax + 1, y + ay) && W(x + ax, y + ay + 1) && W(x + ax + 1, y + ay + 1)) return; // сплошной массив — толстый
        thin.add(k);
      });
    }
    Object.entries(S.map).forEach(([k, t]) => {
      if (t === 'well') { wells.add(k); return; }
      if (t !== 'water' || !SETTLE.includes(S.tpl)) return;
      const [x, y] = k.split('_').map(Number);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && ['water', 'bridge'].includes(S.map[`${x + dx}_${y + dy}`])) return;
      wells.add(k);
    });
    // Лестничные марши: клетка → марш и её место в нём (0 — нижняя, 1 — верхняя); высота, на которой стоит фигурка
    flightAt = new Map(); stairY = new Map();
    S.flights.forEach((f) => [0, 1].forEach((i) => { const k = `${f.x + f.dx * i}_${f.y + f.dy * i}`; if (S.map[k] !== 'stairs') return; flightAt.set(k, { f, idx: i }); if (!f.down) stairY.set(k, WALL_H * (i ? 0.78 : 0.28)); }));
    const seen = new Set(), homes = !NOROOF.includes(S.tpl);
    Object.entries(S.map).forEach(([k, t]) => {
      if (t !== 'rock' || seen.has(k)) return;
      const comp = [], q = [k]; let house = false; seen.add(k);
      while (q.length) {
        const c = q.pop(), [x, y] = c.split('_').map(Number); comp.push(c);
        for (const [dx, dy] of D4) { const n = `${x + dx}_${y + dy}`, nt = S.map[n]; if (nt === 'rock') { if (!seen.has(n)) { seen.add(n); q.push(n); } } else if (nt === 'floor' || nt === 'wall') house = true; }
      }
      // У моря и на песке скала обкатана водой — скопление гладких валунов, а не гребень
      const sea = S.tpl === 'coast' || (comp.length <= 14 && !['stone', 'snow'].includes(S.ground) && comp.some((c) => { const [x, y] = c.split('_').map(Number); return D4.some(([dx, dy]) => ['sand', 'water'].includes(S.map[`${x + dx}_${y + dy}`])); }));
      if (comp.length <= 3 && house && homes) comp.forEach((c) => hearth.add(c)); else if (sea) comp.forEach((c) => bould.add(c)); else if (comp.length >= 4) comp.forEach((c) => massif.add(c));
    });
    // Расстояние до края пятна (в клетках); за краем поля массив продолжается
    const W = S.w, H = S.h, d = deep = new Float32Array(W * H), at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 1e3 : d[y * W + x]);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) d[y * W + x] = massif.has(`${x}_${y}`) || bould.has(`${x}_${y}`) ? 1e3 : 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[y * W + x]) d[y * W + x] = Math.min(d[y * W + x], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + 1.41, at(x + 1, y - 1) + 1.41);
    for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) if (d[y * W + x]) d[y * W + x] = Math.min(d[y * W + x], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + 1.41, at(x - 1, y + 1) + 1.41);
  }
  const C3 = (hex, k = 1) => { const c = new THREE.Color(hex); return [c.r * k, c.g * k, c.b * k]; };
  const meshOf = (B, mat) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(B.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(B.nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(B.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(B.col, 3)); const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; scene.add(m); return m; };
  function buildRocks() {
    const cells = [...massif].filter((k) => S.shade(k) >= 0);
    const sig = `${mapRev}|${S.ground}|` + cells.map((k) => k + S.shade(k)).join(',');
    if (sig === rockSig) return; rockSig = sig;
    if (rockMesh) { scene.remove(rockMesh); rockMesh.geometry.dispose(); rockMesh = null; }
    if (!cells.length) return;
    const W = S.w, H = S.h, B = { pos: [], nor: [], uv: [], col: [] }, cache = new Map();
    // Вершины — через полклетки. На границе пятна высота 0 (подножие ровно по краю клетки), дальше — круто вверх
    const vert = (i, j) => {
      const id = i * (2 * H + 1) + j; let v = cache.get(id); if (v) return v;
      const xs = i & 1 ? [(i - 1) >> 1] : [i / 2 - 1, i / 2], ys = j & 1 ? [(j - 1) >> 1] : [j / 2 - 1, j / 2]; let e = 99;
      for (const y of ys) for (const x of xs) { if (x < 0 || y < 0 || x >= W || y >= H) continue; e = Math.min(e, deep[y * W + x]); }
      if (e > 0 && (i & 1) && (j & 1)) e -= 0.5;
      let h = 0, jx = 0, jz = 0;
      if (e > 0) {
        const lf = 0.5 + 0.5 * Math.sin(i * 0.19 + 1.3) * Math.sin(j * 0.23 + 0.7), n = rnd(i, j, 21);
        h = Math.min(3.6, 3 * (1 - Math.exp(-Math.min(e, 6) * 0.6)) * (0.7 + 0.36 * n + 0.32 * lf) * ((i & 1) && (j & 1) ? 1.16 : 1));
        if (i > 0 && i < 2 * W) jx = (rnd(i, j, 22) - 0.5) * 0.3; if (j > 0 && j < 2 * H) jz = (rnd(i, j, 23) - 0.5) * 0.3;
      } else if (i > 0 && j > 0 && i < 2 * W && j < 2 * H) {
        // Подножие: наружные углы и края пятна втянуты внутрь — контур горы не идёт по клеткам
        let sx = 0, sz = 0, n = 0, m = 0;
        for (const y of ys) for (const x of xs) { m++; if (deep[y * W + x] > 0) { n++; sx += x + 0.5 - i / 2; sz += y + 0.5 - j / 2; } }
        if (n && n * 2 <= m) { const f = 0.3 + 0.5 * rnd(i, j, 24); jx = (sx / n) * f; jz = (sz / n) * f; }
      }
      v = [i / 2 + jx, h, j / 2 + jz]; cache.set(id, v); return v;
    };
    const lo = C3(0x6a645b), hi = C3(0xa9a296), snow = C3(0xe9eef5), moss = C3(0x586a3a), dark = C3(0x4a453f);
    const snowLine = S.ground === 'snow' ? 0.9 : 2.15, mossy = S.ground === 'grass' || S.ground === 'swamp';
    // Треугольник с плоской гранью; (ox, oy, oz) — куда грань должна смотреть
    const tri = (a, b, c, sh, ox, oy, oz, seed, flat) => {
      let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      if (nx * ox + ny * oy + nz * oz < 0) { const t = b; b = c; c = t; nx = -nx; ny = -ny; nz = -nz; }
      const hA = (a[1] + b[1] + c[1]) / 3, k = Math.min(1, hA / 2.4);
      let col = flat ? dark : [lo[0] + (hi[0] - lo[0]) * k, lo[1] + (hi[1] - lo[1]) * k, lo[2] + (hi[2] - lo[2]) * k];
      if (!flat && hA > snowLine && ny > 0.5) col = snow; else if (!flat && mossy && hA < 0.55 && ny > 0.45) col = [(col[0] + moss[0]) / 2, (col[1] + moss[1]) / 2, (col[2] + moss[2]) / 2];
      const m = sh * (flat ? 1 : (0.9 + 0.2 * ny) * (0.9 + 0.2 * seed));
      [a, b, c].forEach((p) => { B.pos.push(p[0], p[1], p[2]); B.nor.push(nx, ny, nz); B.uv.push(p[0] * 0.45 + p[1] * 0.3, p[2] * 0.45 + p[1] * 0.3); B.col.push(col[0] * m, col[1] * m, col[2] * m); });
    };
    cells.forEach((key) => {
      const [x, y] = key.split('_').map(Number), sh = S.shade(key), c = vert(2 * x + 1, 2 * y + 1);
      // Восемь граней веером от середины клетки
      const ring = [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2], [1, 2], [0, 2], [0, 1]].map(([a, b]) => vert(2 * x + a, 2 * y + b));
      ring.forEach((p, i) => tri(c, p, ring[(i + 1) % 8], sh, 0, 1, 0, rnd(x * 8 + i, y, 31)));
      // Срез по краю поля
      const cut = (i0, j0, i1, j1, ox, oz) => { const a = vert(i0, j0), b = vert(i1, j1); if (a[1] + b[1] <= 0) return; const a0 = [a[0], 0, a[2]], b0 = [b[0], 0, b[2]]; tri(a0, b0, b, sh * 0.8, ox, 0, oz, 0, true); tri(a0, b, a, sh * 0.8, ox, 0, oz, 0, true); };
      for (let q = 0; q < 2; q++) {
        if (x === 0) cut(0, 2 * y + q, 0, 2 * y + q + 1, -1, 0); if (x === W - 1) cut(2 * W, 2 * y + q, 2 * W, 2 * y + q + 1, 1, 0);
        if (y === 0) cut(2 * x + q, 0, 2 * x + q + 1, 0, 0, -1); if (y === H - 1) cut(2 * x + q, 2 * H, 2 * x + q + 1, 2 * H, 0, 1);
      }
    });
    rockMesh = meshOf(B, rockMat);
  }
  // ---------- Мебель одной сеткой: столы с посудой, стойки, кровати, полки, доска заказов ----------
  // Четырёхугольник с плоской гранью; смотрит наружу от точки o
  function pquad(B, a, b, c, d, col, o, uvs) {
    let nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const m = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3], flip = nx * (m[0] - o[0]) + ny * (m[1] - o[1]) + nz * (m[2] - o[2]) < 0;
    if (flip) { nx = -nx; ny = -ny; nz = -nz; }
    const P4 = [a, b, c, d];
    (flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]).forEach((q) => { const p = P4[q]; B.pos.push(p[0], p[1], p[2]); B.nor.push(nx, ny, nz); if (uvs) B.uv.push(uvs[q][0], uvs[q][1]); else B.uv.push(p[0] + p[1] * 0.5, p[2] + p[1] * 0.5); B.col.push(col[0], col[1], col[2]); });
  }
  // Бревно: восьмигранник вдоль оси X (ax = 0) или Z (ax = 1), кора и светлый спил на торцах
  function plog(B, cx, cy, cz, len, r, ax, bark, cut, n = 8, Bs = null) { // ax = 2 — стоит (бочка); Bs — отдельная сетка для коры (с развёрткой вокруг ствола)
    const pt = (t, i) => { const a = ((i + 0.5) * 6.2832) / n, u = Math.cos(a) * r, v = Math.sin(a) * r; return ax === 2 ? [cx + u, cy + t, cz + v] : ax ? [cx + u, cy + v, cz + t] : [cx + t, cy + v, cz + u]; }, o = [cx, cy, cz];
    for (let i = 0; i < n; i++) pquad(Bs || B, pt(-len / 2, i), pt(len / 2, i), pt(len / 2, i + 1), pt(-len / 2, i + 1), bark, o, Bs ? [[i / n, 0], [i / n, len * 0.45], [(i + 1) / n, len * 0.45], [(i + 1) / n, 0]] : null);
    [-len / 2, len / 2].forEach((t) => { for (let i = 1; i < n - 1; i++) pquad(B, pt(t, 0), pt(t, i), pt(t, i + 1), pt(t, i + 1), cut, o); });
  }
  // sw — доски на верхней грани идут вдоль Z (иначе — вдоль длинной стороны)
  function pbox(B, x, y, z, w, h, d, c, sw = w < d) {
    const x0 = x - w / 2, x1 = x + w / 2, y0 = y - h / 2, y1 = y + h / 2, z0 = z - d / 2, z1 = z + d / 2;
    const f = (p, n, t) => [0, 1, 2, 0, 2, 3].forEach((i) => { B.pos.push(p[i][0], p[i][1], p[i][2]); B.nor.push(n[0], n[1], n[2]); B.uv.push(t[i][0], t[i][1]); B.col.push(c[0], c[1], c[2]); });
    f([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], !sw ? [[x0, z1], [x1, z1], [x1, z0], [x0, z0]] : [[z1, x0], [z1, x1], [z0, x1], [z0, x0]]);
    f([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
    f([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], [[x1, y0], [x0, y0], [x0, y1], [x1, y1]]);
    f([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], [[z1, y0], [z0, y0], [z0, y1], [z1, y1]]);
    f([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], [[z0, y0], [z1, y0], [z1, y1], [z0, y1]]);
  }
  const BEDS = ['room', 'bedroom', 'barracks', 'chamber', 'cell'], SHELVES = ['archive', 'library', 'shop'], DESKS = ['bar', 'reception', 'shop', 'stall', 'counter'];
  const POTIONS = [0xc0392b, 0x2e9a4a, 0x2f6fc0, 0x8a4ac0, 0xd4a020, 0x2ab0a8], GOODS = [0xb8a070, 0x8a5a2b, 0x9a3a2a, 0x6e7a8a, 0xc8b48a, 0x4a6a3a], CURIO = [0xd4a64a, 0x9a6cf0, 0xe8e4d8, 0x5ac8f0, 0x7a2a26, 0x2e9a4a];
  const ROOFS = { village: [0xc2a25a, 0xb08a48, 0x8a6238, 0xa07a40], city: [0xa8502e, 0x8a4630, 0x5a6470, 0x7a4a32, 0x9a5a34] };
  const SIGNS = { tavern: 0x9a3a2a, temple: 0xe8e4d8, guild: 0xc8a04a, manor: 0x5a3a6a, warehouse: 0x6e5a3c, smithy: 0x3c3c46, alchemy: 0x3f8a4a, shop: 0x2f5f9a, books: 0x8a6238, magic: 0x7a4ac0 };
  const SIDE = { n: 0, e: 1, s: 2, w: 3 }, AUTO_DECOR = { castle: ['tapestry', 'shield', 'tapestry', 'painting'], manor: ['painting', 'painting', 'mirror', 'tapestry'], temple: ['tapestry'], guild: ['map', 'shield', 'painting'], tavern: ['antlers', 'painting', 'shield'],
    'dungeon:fort': ['shield', 'tapestry', 'shield', 'chains'], 'dungeon:cult': ['chains', 'tapestry', 'chains'], 'dungeon:temple': ['relief', 'tapestry', 'relief'], 'dungeon:tomb': ['relief', 'chains', 'relief'],
    'dungeon:classic': ['chains', 'relief', 'shield'], 'dungeon:flooded': ['relief', 'chains'], crypt: ['relief', 'chains', 'relief'] };
  let roofMesh = null;
  const WOODS = [0x8a5a2e, 0x7a4c26, 0x94683a, 0x6e4623], BLANKETS = [0x8a2f2a, 0x2f4f7a, 0x3d6b3a, 0x6a3f7a, 0x8a6a2a], BOOKS = [0x7a2a24, 0x2a4a6a, 0x34582e, 0x6a5a2a, 0x4a2e5a, 0x8a7a5a], PAPERS = [0xefe4c4, 0xe2d3a8, 0xf4ecd6, 0xd9c797];
  const CANOPY = [0xa8322a, 0x2f5f9a, 0x3f7a3a, 0x7a3f8a, 0xc8922a, 0x2a8a8a, 0xb0502a], FRUIT = [0xb8322a, 0x6a9a2a, 0xd88a2a, 0xd8c040], POTS = [0xb5653a, 0x9a5230, 0xc8825a, 0x5a7a9a, 0xd8cdb4], CLOTHS = [0xa8322a, 0x2f5f9a, 0x3f7a3a, 0x7a3f8a, 0xc8922a, 0xe6dcc2, 0x2a8a8a];
  const TENTS = [0xb9a47a, 0x9c8f6c, 0x8a8f6a, 0xa8926a], HAZ = ['water', 'bog', 'lava', 'chasm'], STONE_B = ['castle', 'city', 'dungeon', 'crypt', 'sewer', 'temple', 'ruins', 'lair', 'volcano', 'graveyard'];
  const masonMat = new THREE.MeshStandardMaterial({ map: brickTex, bumpMap: brickTex, bumpScale: 3, roughness: 0.92, vertexColors: true });
  let masonMesh = null, fires = [];
  function buildFurn() {
    const cells = Object.entries(S.map).filter(([k, t]) => (t === 'furn' || t === 'board' || t === 'bridge' || flightAt.has(k) || wells.has(k) || pales.has(k)) && S.shade(k) >= 0);
    // Закрытые дома (под крышей) и то, что висит на стенах: по карте генератора, а в замке, особняке, храме — само, понемногу
    const roofs = S.rooms.filter((r) => r.closed).map((r) => { let sh = -1; for (let y = r.y - 1; y <= r.y + r.h; y++) for (let x = r.x - 1; x <= r.x + r.w; x++) sh = Math.max(sh, S.shade(`${x}_${y}`)); return { r, sh }; }).filter((q) => q.sh >= 0);
    const decor = { ...S.decor }, auto = AUTO_DECOR[`${S.tpl}:${S.v}`] || AUTO_DECOR[S.tpl];
    if (auto && (!Object.keys(decor).length || DUNG.includes(S.tpl))) Object.keys(S.map).forEach((k) => {
      if (S.map[k] !== 'wall' || S.doors[k] || decor[k]) return;
      const [x, y] = k.split('_').map(Number); if (rnd(x, y, 76) > (DUNG.includes(S.tpl) ? 0.06 : 0.14)) return;
      const r = [2, 1, 3, 0].find((q) => S.map[`${x + D4[q][0]}_${y + D4[q][1]}`] === 'floor'); if (r == null) return;
      decor[k] = `${auto[Math.floor(rnd(x, y, 77) * auto.length)]}:${'nesw'[r]}`;
    });
    // Мелочи на полу подземелья (объёмные, но не мешают ходить): череп, кости, мешок, свиток, обломки бочки, кандалы
    const clutter = DUNG.includes(S.tpl) ? Object.keys(S.map).filter((k) => { if (S.map[k] !== 'floor' || S.props[k] || S.doors[k] || S.shade(k) < 0) return false; const [x, y] = k.split('_').map(Number); return rnd(x, y, 91) < 0.035; }) : [];
    const decSh = (k, v) => { const [x, y] = k.split('_').map(Number), [dx, dy] = D4[SIDE[v.split(':')[1]] ?? 2]; return S.shade(`${x + dx}_${y + dy}`); };
    const sig = `${mapRev}|${S.rooms.length}|${S.tpl}|` + cells.map(([k]) => k + S.shade(k)).join(',') + '|' + Object.keys(S.doors).length + '|' + roofs.map((q) => q.r.door + q.sh).join() + '|' + Object.keys(S.props).length + '|' + Object.entries(decor).map(([k, v]) => decSh(k, v)).join('') + '|' + S.lights.length;
    if (sig + clutter.join() === furnSig) return; furnSig = sig + clutter.join();
    if (roofMesh) { scene.remove(roofMesh); roofMesh.geometry.dispose(); roofMesh = null; }
    if (furnMesh) { scene.remove(furnMesh); furnMesh.geometry.dispose(); furnMesh = null; }
    if (masonMesh) { scene.remove(masonMesh); masonMesh.geometry.dispose(); masonMesh = null; }
    if (clothMesh) { scene.remove(clothMesh); clothMesh.geometry.dispose(); clothMesh = null; }
    if (barkMesh) { scene.remove(barkMesh); barkMesh.geometry.dispose(); barkMesh = null; }
    fires = [];
    if (!cells.length && !roofs.length && !Object.keys(decor).length && !clutter.length) return;
    const B5 = { pos: [], nor: [], uv: [], col: [] };
    const B = { pos: [], nor: [], uv: [], col: [] }, B2 = { pos: [], nor: [], uv: [], col: [] }, B3 = { pos: [], nor: [], uv: [], col: [] }, B4 = { pos: [], nor: [], uv: [], col: [] }, at = (x, y) => S.map[`${x}_${y}`], isF = (x, y) => at(x, y) === 'furn';
    // На горном перевале мост бывает каменным (примерно в двух случаях из пяти — решает место моста)
    const inb = (x, y) => x >= 0 && y >= 0 && x < S.w && y < S.h, fb = (cells.find(([, t]) => t === 'bridge') || ['0_0'])[0].split('_').map(Number);
    const stoneB = STONE_B.includes(S.tpl) || Object.values(S.map).includes('lava') || (S.tpl === 'pass' && rnd(fb[0], fb[1], 97) < 0.3);
    // Свободная клетка рядом (туда можно поставить стул): не препятствие, не вода, не дверь
    const open = (x, y) => inb(x, y) && [undefined, '', 'floor', 'road', 'sand'].includes(at(x, y)) && !S.doors[`${x}_${y}`] && S.shade(`${x}_${y}`) >= 0;
    const camps = S.rooms.filter((r) => r.kind === 'camp').map((r) => ({ cx: r.x + Math.floor(r.w / 2), cy: r.y + Math.floor(r.h / 2), r: Math.max(r.w, r.h) / 2 + 3.5 }));
    // Самая тесная комната, в которой стоит клетка, — по ней видно, кровать это или стол
    const roomAt = (x, y) => S.rooms.filter((r) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h).sort((a, b) => a.w * a.h - b.w * b.h)[0];
    const nearKind = (x0, y0, x1, y1, kinds) => S.rooms.some((r) => kinds.includes(r.kind) && r.x <= x1 + 1 && r.x + r.w - 1 >= x0 - 1 && r.y <= y1 + 1 && r.y + r.h - 1 >= y0 - 1);
    // Сторона стены у клетки: 0 — север, 1 — восток, 2 — юг, 3 — запад (−1 — стены рядом нет)
    const wallSide = (x, y) => [0, 1, 2, 3].find((r) => at(x + D4[r][0], y + D4[r][1]) === 'wall') ?? -1;
    // Часть предмета в своих осях: «голова» предмета смотрит на сторону r
    // push — сдвиг к стене: тонкая стена стоит посередине своей клетки, и шкаф у края клетки от неё отставал бы
    const gapW = (x, y, r) => (r >= 0 && thin.has(`${x + D4[r][0]}_${y + D4[r][1]}`) ? 0.5 - THIN : 0);
    const part = (x, y, r, sh, push = 0) => (lx, ly, lz, w, h, d, hex, k = 1) => {
      lz -= push;
      const [ox, oz] = r === 1 ? [-lz, lx] : r === 2 ? [-lx, -lz] : r === 3 ? [lz, -lx] : [lx, lz];
      pbox(B, x + 0.5 + ox, ly, y + 0.5 + oz, r & 1 ? d : w, h, r & 1 ? w : d, C3(hex, sh * k));
    };
    const things = (x0, y0, w, h, top, sh, n) => { // посуда на столешнице
      for (let i = 0; i < n; i++) {
        const px = x0 + 0.22 + rnd(x0 + i, y0, 41) * (w - 0.44), pz = y0 + 0.22 + rnd(x0, y0 + i, 42) * (h - 0.44), q = rnd(x0 + i, y0 + i, 43);
        if (q < 0.4) pbox(B, px, top + 0.045, pz, 0.07, 0.09, 0.07, C3(q < 0.2 ? 0xb9a07a : 0x9aa0a8, sh));
        else if (q < 0.7) pbox(B, px, top + 0.012, pz, 0.17, 0.024, 0.17, C3(0xd8cdb4, sh));
        else if (q < 0.87) pbox(B, px, top + 0.085, pz, 0.05, 0.17, 0.05, C3(0x3f6a3a, sh));
        else { pbox(B, px, top + 0.05, pz, 0.035, 0.1, 0.035, C3(0xe8dcc0, sh)); }
      }
    };
    // Предмет интерьера по подсказке генератора (S.props): одна клетка — один предмет
    const item = (cx, cy, p, sh) => {
      const r0 = wallSide(cx, cy), r = r0 < 0 ? 0 : r0, P = part(cx, cy, r, sh, ['books', 'potions', 'goods', 'curio', 'wardrobe', 'rack', 'bed'].includes(p) ? gapW(cx, cy, r0) : 0), X = cx + 0.5, Z = cy + 0.5, hs = (n) => rnd(cx * 3 + n, cy * 5 + n, 70 + n);
      const shelf = (fill) => { P(0, 0.5, -0.26, 0.96, 1, 0.42, 0x4a3018); [0.2, 0.5, 0.8].forEach((py, row) => { P(0, py - 0.125, -0.04, 0.9, 0.025, 0.06, 0x6b4826); fill(py - 0.11, row); }); }; // шкаф у стены, три полки
      if (p === 'books') {
        if (r0 < 0) { // стеллаж посреди зала: книги с обеих сторон
          const Pb = part(cx, cy, isF(cx, cy - 1) || isF(cx, cy + 1) ? 1 : 0, sh);
          Pb(0, 0.5, 0, 0.96, 1, 0.5, 0x4a3018);
          [-1, 1].forEach((s) => [0.2, 0.5, 0.8].forEach((py, row) => { for (let i = 0; i < 5; i++) { const bh = 0.15 + hs(i + row * 5 + (s > 0 ? 20 : 0)) * 0.08; Pb(-0.36 + i * 0.18, py - 0.11 + bh / 2, s * 0.255, 0.14, bh, 0.03, BOOKS[Math.floor(hs(i * 3 + row + 40) * 6)]); } }));
        } else shelf((y0, row) => { for (let i = 0; i < 5; i++) { const bh = 0.15 + hs(i + row * 5) * 0.08; P(-0.36 + i * 0.18, y0 + bh / 2, -0.04, 0.14, bh, 0.05, BOOKS[Math.floor(hs(i * 3 + row + 40) * 6)]); } });
      } else if (p === 'potions') shelf((y0, row) => { for (let i = 0; i < 6; i++) { const bh = 0.08 + hs(i + row * 6) * 0.1; P(-0.38 + i * 0.15, y0 + bh / 2, -0.04, 0.07, bh, 0.05, POTIONS[Math.floor(hs(i * 2 + row + 30) * POTIONS.length)], 1.5); P(-0.38 + i * 0.15, y0 + bh + 0.015, -0.04, 0.03, 0.03, 0.03, 0x8a6238); } });
      else if (p === 'goods') shelf((y0, row) => { for (let i = 0; i < 4; i++) { const q = hs(i + row * 4), bh = 0.1 + hs(i + row + 9) * 0.1; P(-0.33 + i * 0.22, y0 + bh / 2, -0.04, 0.14 + q * 0.06, bh, 0.06, GOODS[Math.floor(q * GOODS.length)]); } });
      else if (p === 'curio') shelf((y0, row) => { for (let i = 0; i < 4; i++) { const q = hs(i + row * 4); P(-0.33 + i * 0.22, y0 + 0.06, -0.04, 0.1, 0.12, 0.06, CURIO[Math.floor(q * CURIO.length)], q < 0.3 ? 2.4 : 1.2); } });
      else if (p === 'wardrobe') { P(0, 0.52, -0.24, 0.8, 1.04, 0.44, 0x5e3d1f); P(0, 0.52, -0.015, 0.02, 0.9, 0.02, 0x2e1c0c); P(-0.07, 0.5, 0, 0.03, 0.06, 0.03, 0xc8a04a); P(0.07, 0.5, 0, 0.03, 0.06, 0.03, 0xc8a04a); P(0, 1.06, -0.24, 0.86, 0.05, 0.5, 0x4a3018); }
      else if (p === 'anvil') { // наковальня на чурбаке, сверху молот
        plog(B, X, 0.15, Z, 0.3, 0.2, 2, C3(0xc4b29a, sh), C3(0xb8905a, sh), 10, B4);
        pbox(B, X, 0.34, Z, 0.24, 0.08, 0.16, C3(0x34343c, sh)); pbox(B, X, 0.42, Z, 0.13, 0.1, 0.11, C3(0x3c3c46, sh)); pbox(B, X, 0.51, Z, 0.4, 0.09, 0.17, C3(0x50505c, sh)); pbox(B, X + 0.27, 0.5, Z, 0.16, 0.06, 0.1, C3(0x50505c, sh)); pbox(B, X + 0.38, 0.49, Z, 0.08, 0.04, 0.06, C3(0x50505c, sh));
        pbox(B, X - 0.05, 0.585, Z + 0.02, 0.26, 0.03, 0.03, C3(0x8a6238, sh)); pbox(B, X + 0.07, 0.585, Z + 0.02, 0.08, 0.06, 0.07, C3(0x2a2a30, sh));
      } else if (p === 'bench') { // верстак: тиски, молоток, клещи, напильник
        P(0, 0.44, 0, 0.98, 0.08, 0.62, 0x7a5230); [[-0.42, -0.24], [0.42, -0.24], [-0.42, 0.24], [0.42, 0.24]].forEach(([a, b]) => P(a, 0.2, b, 0.08, 0.4, 0.08, 0x4a3018)); P(0, 0.14, 0, 0.9, 0.04, 0.5, 0x5e3d1f);
        P(-0.3, 0.53, -0.2, 0.12, 0.1, 0.1, 0x3c3c46); P(0.1, 0.5, 0.05, 0.3, 0.03, 0.03, 0x8a6238); P(0.24, 0.5, 0.05, 0.07, 0.05, 0.07, 0x2a2a30); P(-0.05, 0.495, -0.12, 0.34, 0.02, 0.03, 0x50505c); P(0.3, 0.495, -0.18, 0.03, 0.02, 0.28, 0x50505c);
      } else if (p === 'grind') { P(0, 0.18, 0, 0.5, 0.06, 0.4, 0x4a3018); [-0.16, 0.16].forEach((a) => P(a, 0.33, 0, 0.05, 0.3, 0.08, 0x5e3d1f)); plog(B, X, 0.42, Z, 0.09, 0.22, r & 1 ? 1 : 0, C3(0x8a8680, sh), C3(0x9a968f, sh), 14); } // точило
      else if (p === 'trough') { pbox(B, X, 0.18, Z, 0.7, 0.36, 0.46, C3(0x5e3d1f, sh)); pbox(B, X, 0.345, Z, 0.6, 0.02, 0.36, C3(0x1d4a6a, sh)); [-0.25, 0.25].forEach((a) => pbox(B, X + a, 0.18, Z, 0.04, 0.37, 0.48, C3(0x2e2a26, sh))); } // бочка с водой для закалки
      else if (p === 'coal') { for (let i = 0; i < 9; i++) pbox(B, X + (hs(i) - 0.5) * 0.5, 0.05 + (i % 3) * 0.07, Z + (hs(i + 10) - 0.5) * 0.5, 0.16, 0.12, 0.16, C3(0x16151a, sh)); pbox(B, X + 0.2, 0.09, Z - 0.22, 0.26, 0.18, 0.2, C3(0x6e5a3c, sh)); }
      else if (p === 'rack') { // стойка с оружием у стены: мечи и секира
        P(0, 0.2, -0.3, 0.9, 0.06, 0.2, 0x4a3018); P(0, 0.75, -0.42, 0.9, 0.06, 0.06, 0x4a3018); [-0.42, 0.42].forEach((a) => P(a, 0.45, -0.38, 0.06, 0.9, 0.1, 0x4a3018));
        [-0.28, -0.1, 0.08].forEach((a) => { P(a, 0.58, -0.33, 0.045, 0.7, 0.02, 0xb4b8c0); P(a, 0.26, -0.33, 0.14, 0.03, 0.03, 0x8a6a2a); P(a, 0.2, -0.33, 0.035, 0.1, 0.035, 0x4a3018); });
        P(0.28, 0.5, -0.33, 0.035, 0.8, 0.035, 0x6e4a28); P(0.28, 0.84, -0.33, 0.2, 0.16, 0.025, 0x9aa0a8);
      } else if (p === 'armor') { P(0, 0.03, 0, 0.36, 0.06, 0.36, 0x4a3018); P(0, 0.4, 0, 0.06, 0.7, 0.06, 0x4a3018); P(0, 0.62, 0, 0.36, 0.34, 0.2, 0x8a9098); P(0, 0.62, 0.105, 0.2, 0.26, 0.01, 0xaab0b8); [-0.23, 0.23].forEach((a) => P(a, 0.72, 0, 0.12, 0.12, 0.2, 0x7a8088)); P(0, 0.9, 0, 0.2, 0.2, 0.2, 0x8a9098); P(0, 0.9, 0.105, 0.14, 0.03, 0.01, 0x1a1a20); }
      else if (p === 'pedestal' || p === 'orb') { // постамент с диковиной: золотой кубок или светящийся кристалл
        pbox(B2, X, 0.05, Z, 0.5, 0.1, 0.5, C3(0xa39b8f, sh * 1.8)); pbox(B2, X, 0.3, Z, 0.34, 0.42, 0.34, C3(0xb4aca0, sh * 1.8)); pbox(B2, X, 0.54, Z, 0.46, 0.06, 0.46, C3(0xc4bcb0, sh * 2));
        if (p === 'orb') { const c = C3([0x9a6cf0, 0x5ac8f0, 0xf0c05a][Math.floor(hs(1) * 3)], sh * 2.6), o = [X, 0.78, Z], q = 0.13, ring = [[1, 1], [1, -1], [-1, -1], [-1, 1]]; ring.forEach(([a, b], i) => { const [a2, b2] = ring[(i + 1) % 4], p1 = [X + a * q, 0.78, Z + b * q], p2 = [X + a2 * q, 0.78, Z + b2 * q]; pquad(B, p1, p2, [X, 0.98, Z], [X, 0.98, Z], c, o); pquad(B, p1, p2, [X, 0.62, Z], [X, 0.62, Z], c, o); }); }
        else { pbox(B, X, 0.6, Z, 0.1, 0.06, 0.1, C3(0xd4a64a, sh * 1.6)); pbox(B, X, 0.68, Z, 0.04, 0.1, 0.04, C3(0xd4a64a, sh * 1.6)); pbox(B, X, 0.78, Z, 0.16, 0.12, 0.16, C3(0xd4a64a, sh * 1.6)); }
      } else if (p === 'alembic') { // стол алхимика: колбы и горелка
        P(0, 0.43, 0, 1, 0.06, 0.7, 0x6e4623); [[-0.44, -0.28], [0.44, -0.28], [-0.44, 0.28], [0.44, 0.28]].forEach(([a, b]) => P(a, 0.2, b, 0.07, 0.4, 0.07, 0x4a3018));
        for (let i = 0; i < 5; i++) { const a = -0.36 + i * 0.18, b = (hs(i) - 0.5) * 0.36, hh = 0.1 + hs(i + 5) * 0.14; P(a, 0.46 + hh / 2, b, 0.09, hh, 0.09, POTIONS[Math.floor(hs(i + 20) * POTIONS.length)], 1.5); P(a, 0.46 + hh + 0.03, b, 0.035, 0.06, 0.035, 0xcfe4ea); }
        P(0.3, 0.5, -0.2, 0.14, 0.08, 0.14, 0x3c3c46);
      } else if (p === 'cauldron') { // котёл на ножках, варево
        plog(B, X, 0.28, Z, 0.34, 0.27, 2, C3(0x1c1c22, sh), C3(0x3f8a4a, sh * 1.5), 12); plog(B, X, 0.45, Z, 0.04, 0.3, 2, C3(0x2a2a32, sh), C3(0x3f8a4a, sh * 1.5), 12);
        [[0.2, 0.2], [-0.2, 0.2], [0, -0.26]].forEach(([a, b]) => pbox(B, X + a, 0.06, Z + b, 0.05, 0.12, 0.05, C3(0x1c1c22, sh)));
      } else if (p === 'candelabra') { // напольный подсвечник на три свечи (огонь — в buildLamps)
        const gold = C3(0xd4a64a, sh * 1.4), wax = C3(0xf0e8d0, sh * 1.3);
        pbox(B, X, 0.03, Z, 0.28, 0.06, 0.28, gold); pbox(B, X, 0.1, Z, 0.14, 0.08, 0.14, gold); pbox(B, X, 0.44, Z, 0.045, 0.7, 0.045, gold); pbox(B, X, 0.8, Z, r & 1 ? 0.05 : 0.42, 0.035, r & 1 ? 0.42 : 0.05, gold);
        [-0.19, 0, 0.19].forEach((a) => { const px = X + (r & 1 ? 0 : a), pz = Z + (r & 1 ? a : 0), up = a ? 0 : 0.05; pbox(B, px, 0.835 + up, pz, 0.07, 0.03, 0.07, gold); pbox(B, px, 0.9 + up, pz, 0.035, 0.1, 0.035, wax); });
      } else if (p === 'lectern') { P(0, 0.04, 0, 0.4, 0.08, 0.4, 0x4a3018); P(0, 0.34, 0, 0.12, 0.56, 0.12, 0x5e3d1f); P(0, 0.65, 0, 0.5, 0.05, 0.38, 0x5e3d1f); P(0, 0.69, 0, 0.34, 0.03, 0.26, 0xefe4c4, 1.2); P(0, 0.692, 0, 0.012, 0.032, 0.26, 0x7a2a24); }
      else if (p === 'menhir' || p === 'menhir_s' || p === 'menhir_f') { // стоячий камень (малый — у кургана; упавший — лежит), чуть наклонён, с лишайником
        const st = (c) => C3(c, sh), H = p === 'menhir' ? 1.3 + hs(1) * 0.5 : 0.55 + hs(1) * 0.2, w = p === 'menhir' ? 0.56 : 0.38;
        if (p === 'menhir_f') { const ax = hs(2) > 0.5; pbox(B, X, 0.14, Z, ax ? 0.95 : 0.4, 0.28, ax ? 0.4 : 0.95, st(0x8a8478)); pbox(B, X + (ax ? 0.2 : 0.05), 0.29, Z + (ax ? 0.05 : 0.2), 0.25, 0.02, 0.18, st(0x6a7a4a)); }
        else { const P2 = part(cx, cy, Math.floor(hs(3) * 4), sh); for (let i = 0; i < 4; i++) { const t = i / 4, ww = w * (1 - t * 0.25); P2((hs(4) - 0.5) * 0.06 * i, (H / 4) * (i + 0.5), 0, ww, H / 4 + 0.01, ww * 0.62, 0x8a8478); } P2(0.05, H * 0.35, w * 0.28, 0.16, 0.2, 0.02, 0x6a7a4a); }
      } else if (p === 'slab') { pbox(B, X, 0.12, Z, 0.9, 0.24, 0.6, C3(0x7c766c, sh)); pbox(B, X, 0.25, Z, 0.8, 0.02, 0.5, C3(0x8a847a, sh)); pbox(B, X + 0.1, 0.26, Z, 0.2, 0.01, 0.2, C3(0x6a2a20, sh)); }
      else if (p.startsWith('log_')) { // поваленный ствол на две клетки: эта клетка — его половина (кора, у конца — срез с кольцами)
        const d = p.slice(4), ax = d === 'w' || d === 'e' ? 0 : 1, end = d === 'w' || d === 'n' ? -1 : 1, bark = C3(0x5e4630, sh), cut = C3(0xb8905a, sh);
        plog(B, X + (ax ? 0 : end * 0.05), 0.2, Z + (ax ? end * 0.05 : 0), 0.9, 0.2, ax, bark, cut, 9, B4);
        if (end > 0) { const bx = X + (ax ? 0.12 : 0.2), bz = Z + (ax ? 0.2 : 0.12); pbox(B, bx, 0.42, bz, ax ? 0.04 : 0.3, 0.04, ax ? 0.3 : 0.04, bark); }
      } else if (p.startsWith('rib_') || p.startsWith('gskull_') || p.startsWith('spine_')) { // кости великана: рёбра дугой от хребта, позвонки, череп
        const bone = C3(0xd8cfb8, sh), bone2 = C3(0xc4b9a0, sh), dk = C3(0x2a241c, sh), d = p.split('_')[1];
        if (p.startsWith('rib_')) { const [ox, oz] = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] }[d]; for (let i = 0; i <= 12; i++) { const t = i / 12, h = 0.18 + 1.15 * Math.sin(Math.PI * t * 0.92) * (1 - 0.25 * t), q = -0.95 + 1.45 * t; pbox(B, X + ox * q, h, Z + oz * q, 0.13, 0.15, 0.13, i % 3 ? bone : bone2); } }
        else if (p.startsWith('spine_')) { const hz = d === 'w'; for (let i = 0; i < 3; i++) { const o = -0.33 + i * 0.33; pbox(B, X + (hz ? o : 0), 0.13, Z + (hz ? 0 : o), hz ? 0.22 : 0.3, 0.22, hz ? 0.3 : 0.22, bone); pbox(B, X + (hz ? o : 0), 0.32, Z + (hz ? 0 : o), 0.07, 0.18, 0.07, bone2); } }
        else { const P2 = part(cx, cy, d === 'w' ? 3 : 0, sh);
          P2(0, 0.36, 0.12, 0.84, 0.62, 0.72, 0xd8cfb8); P2(0, 0.24, -0.38, 0.52, 0.34, 0.5, 0xd8cfb8); P2(0, 0.66, -0.12, 0.72, 0.1, 0.22, 0xc4b9a0);
          [-0.2, 0.2].forEach((o) => P2(o, 0.46, -0.25, 0.18, 0.16, 0.04, 0x2a241c)); P2(0, 0.3, -0.64, 0.14, 0.1, 0.03, 0x2a241c);
          for (let i = 0; i < 5; i++) P2(-0.18 + i * 0.09, 0.08, -0.6, 0.05, 0.1, 0.04, 0xe8e0cc); P2(0, 0.05, -0.3, 0.56, 0.1, 0.5, 0xc4b9a0); }
      } else if (p === 'statue') { // статуя на постаменте: воин с мечом у груди
        const st = (c) => C3(c, sh), k = 0.9 + hs(5) * 0.15, P2 = part(cx, cy, r0 < 0 ? 2 : (r0 + 2) % 4, sh);
        pbox(B, X, 0.11, Z, 0.66, 0.22, 0.66, st(0x6e6860)); pbox(B, X, 0.25, Z, 0.56, 0.06, 0.56, st(0x7c766c));
        P2(0, 0.28 + 0.26 * k, 0, 0.34, 0.52 * k, 0.24, 0x9a948a); P2(0, 0.28 + 0.62 * k, 0, 0.4, 0.22 * k, 0.26, 0x9a948a);
        P2(0, 0.28 + 0.82 * k, 0, 0.17, 0.2 * k, 0.17, 0xa29c92); P2(0, 0.28 + 0.94 * k, 0.01, 0.2, 0.05, 0.2, 0x8a847a);
        [-1, 1].forEach((q) => P2(q * 0.25, 0.28 + 0.6 * k, 0.02, 0.09, 0.3 * k, 0.1, 0x9a948a));
        P2(0, 0.28 + 0.52 * k, 0.15, 0.05, 0.62 * k, 0.03, 0xb0aaa0); P2(0, 0.28 + 0.66 * k, 0.15, 0.2, 0.04, 0.05, 0x8a847a);
      } else if (p === 'urn') { // погребальные урны на каменной полке
        pbox(B, X, 0.2, Z, 0.8, 0.4, 0.5, C3(0x6e6860, sh));
        for (let i = 0; i < 2 + Math.floor(hs(1) * 2); i++) { const ox = -0.25 + i * 0.25, c = [0x8a5a3a, 0xa8784a, 0x6a7a6a, 0xb8a888][Math.floor(hs(i + 4) * 4)]; plog(B, X + ox, 0.55, Z, 0.26, 0.09, 2, C3(c, sh), C3(c, sh * 0.8), 10); pbox(B, X + ox, 0.7, Z, 0.08, 0.04, 0.08, C3(0x4a3a2a, sh)); }
      } else if (p === 'cage') { // железная клетка: прутья, обручи, внутри кости
        const iron = C3(0x3a3a42, sh);
        for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; pbox(B, X + Math.cos(a) * 0.36, 0.55, Z + Math.sin(a) * 0.36, 0.035, 1.1, 0.035, iron); }
        // Обручи — из коротких звеньев (сверху клетка остаётся сквозной), наверху — перекрестье и кольцо для цепи
        [0.04, 0.55, 1.08].forEach((y) => { for (let i = 0; i < 16; i++) { const a = ((i + 0.5) / 16) * Math.PI * 2, w = 0.15; const o = new THREE.Vector3(Math.cos(a) * 0.36, 0, Math.sin(a) * 0.36); pbox(B, X + o.x, y, Z + o.z, Math.abs(Math.sin(a)) * w + 0.03, 0.035, Math.abs(Math.cos(a)) * w + 0.03, iron); } });
        pbox(B, X, 1.1, Z, 0.74, 0.03, 0.035, iron); pbox(B, X, 1.1, Z, 0.035, 0.03, 0.74, iron); pbox(B, X, 1.17, Z, 0.05, 0.12, 0.05, iron);
        pbox(B, X - 0.08, 0.06, Z + 0.05, 0.22, 0.05, 0.05, C3(0xd8cfb8, sh)); pbox(B, X + 0.1, 0.08, Z - 0.06, 0.1, 0.09, 0.1, C3(0xd8cfb8, sh));
      } else if (p === 'pillar' || p === 'pillar_b') { // каменная колонна: база, ствол, капитель; разбитая — обломок с косым сколом
        const st = (c) => C3(c, sh), H = p === 'pillar' ? 1.12 : 0.42 + hs(1) * 0.25;
        pbox(B, X, 0.06, Z, 0.62, 0.12, 0.62, st(0x6e6860)); pbox(B, X, 0.15, Z, 0.52, 0.07, 0.52, st(0x7c766c));
        plog(B, X, 0.18 + (H - 0.18) / 2, Z, H - 0.18, 0.2, 2, st(0x8a847a), st(0x9a948a), 12);
        if (p === 'pillar') { pbox(B, X, H + 0.03, Z, 0.5, 0.07, 0.5, st(0x7c766c)); pbox(B, X, H + 0.09, Z, 0.6, 0.06, 0.6, st(0x6e6860)); }
        else for (let i = 0; i < 4; i++) pbox(B, X + (hs(i + 3) - 0.5) * 0.8, 0.05, Z + (hs(i + 7) - 0.5) * 0.8, 0.12, 0.09, 0.1, st(0x7c766c));
      } else if (p === 'barrel') { // бочка: клёпки, два железных обруча, крышка
        const ox = (hs(2) - 0.5) * 0.2, oz = (hs(4) - 0.5) * 0.2;
        plog(B, X + ox, 0.27, Z + oz, 0.54, 0.24, 2, C3(0x6e4a28, sh), C3(0x8a6238, sh), 12);
        [0.1, 0.44].forEach((y) => plog(B, X + ox, y, Z + oz, 0.04, 0.25, 2, C3(0x2e2a26, sh), C3(0x2e2a26, sh), 12));
      } else if (p === 'throne') { // трон на каменном возвышении: высокая спинка, красная обивка, позолота
        pbox(B2, X, 0.05, Z, 0.96, 0.1, 0.96, C3(0xa39b8f, sh * 1.8));
        P(0, 0.3, -0.02, 0.52, 0.4, 0.5, 0x5e3d1f); P(0, 0.52, 0.02, 0.44, 0.05, 0.4, 0x8a2f2a, 1.2);
        P(0, 0.85, -0.27, 0.56, 1.1, 0.08, 0x4a3018); P(0, 0.9, -0.225, 0.4, 0.7, 0.02, 0x8a2f2a, 1.2);
        [-0.27, 0.27].forEach((a) => { P(a, 0.62, 0, 0.07, 0.2, 0.46, 0x5e3d1f); P(a, 1.44, -0.27, 0.08, 0.1, 0.08, 0xd4a64a, 1.5); });
        P(0, 1.46, -0.27, 0.2, 0.12, 0.06, 0xd4a64a, 1.5);
      } else if (p === 'bed') { P(0, 0.14, 0, 0.84, 0.2, 0.94, 0x5e3d1f); P(0, 0.29, 0.02, 0.76, 0.1, 0.84, 0xd9cfb8); P(0, 0.345, 0.18, 0.78, 0.03, 0.52, BLANKETS[Math.floor(hs(2) * 5)]); P(0, 0.37, -0.28, 0.5, 0.07, 0.2, 0xf0ebe0); P(0, 0.33, -0.45, 0.84, 0.56, 0.06, 0x4a3018); }
      else { P(0, 0.43, 0, 0.84, 0.06, 0.84, 0x7a4c26); [[-0.33, -0.33], [0.33, -0.33], [-0.33, 0.33], [0.33, 0.33]].forEach(([a, b]) => P(a, 0.2, b, 0.08, 0.4, 0.08, 0x4a3018)); things(cx, cy, 1, 1, 0.46, sh, 2); }
    };
    // Предмет в несколько клеток в своих осях: a — вдоль, b — поперёк (b > 0 — «лицо» предмета), r — сторона, куда он стоит спиной
    const frame = (x0, y0, w, h, r, sh, push = 0) => {
      const lx = !(r & 1), f = r === 0 || r === 3 ? 1 : -1, mx = x0 + w / 2, mz = y0 + h / 2;
      const W3 = (a, yy, b) => (lx ? [mx + a, yy, mz + (b - push) * f] : [mx + (b - push) * f, yy, mz + a]);
      const F = (a, yy, b, la, hh, lb, hex, k = 1, BB = B) => { const [px, py, pz] = W3(a, yy, b); pbox(BB, px, py, pz, lx ? la : lb, hh, lx ? lb : la, C3(hex, sh * k)); };
      F.W3 = W3; F.lx = lx; F.mx = mx; F.mz = mz;
      return F;
    };
    // Торговая лавка: прилавок со ступенчатой витриной под полосатым навесом. Навес выше со стороны покупателей — продавца за прилавком видно
    const stall = (x0, y0, w, h, goods, sh) => {
      const vr = S.rooms.find((q) => q.kind === 'stall' && q.x <= x0 + w && q.x + q.w >= x0 && q.y <= y0 + h && q.y + q.h >= y0);
      const r = !vr ? (w >= h ? 0 : 3) : vr.y + vr.h <= y0 ? 0 : vr.y >= y0 + h ? 2 : vr.x + vr.w <= x0 ? 3 : 1;
      const F = frame(x0, y0, w, h, r, sh), W3 = F.W3, L = r & 1 ? h : w, len = L - 0.12, hl = len / 2, hs = (n) => rnd(x0 * 7 + n, y0 * 3 + n * 2, 100 + (n % 9));
      const col = CANOPY[Math.floor(hs(1) * CANOPY.length)], cream = 0xe6dcc2, gold = 0xd4a64a, HF = 1.7, HB = 1.12;
      const cyl = (a, yy, b, hh, rad, hex, cap, k = 1, n = 8) => { const [px, py, pz] = W3(a, yy, b); plog(B, px, py, pz, hh, rad, 2, C3(hex, sh * k), C3(cap == null ? hex : cap, sh * k), n); };
      const roll = (a, yy, b, ln, rad, hex) => { const [px, py, pz] = W3(a, yy, b); plog(B, px, py, pz, ln, rad, F.lx ? 1 : 0, C3(hex, sh), C3(cream, sh), 8); };
      // Прилавок: столешница на ножках, спереди и с боков — ткань, сзади на столе — ступень витрины
      F(0, 0.5, 0.05, len, 0.05, 0.74, 0x7a5230);
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sa, sb]) => F(sa * (hl - 0.05), 0.24, 0.05 + sb * 0.32, 0.07, 0.48, 0.07, 0x4a3018));
      F(0, 0.29, 0.425, len, 0.4, 0.02, col, 0.95, B3); F(0, 0.12, 0.428, len, 0.03, 0.02, gold, 1.1, B3);
      [-1, 1].forEach((s) => F(s * hl, 0.29, 0.05, 0.02, 0.4, 0.74, col, 0.8, B3));
      F(0, 0.6, -0.2, len - 0.08, 0.15, 0.26, 0x6b4826);
      // Стойки и навес: полосы ткани с провисом, по переднему краю — фестоны
      [-1, 1].forEach((s) => { F(s * (hl - 0.01), HF / 2, 0.44, 0.06, HF, 0.06, 0x4a3018); F(s * (hl - 0.01), HB / 2, -0.4, 0.06, HB, 0.06, 0x4a3018); });
      F(0, HF, 0.44, len + 0.12, 0.05, 0.05, 0x4a3018); F(0, HB, -0.4, len + 0.12, 0.05, 0.05, 0x4a3018);
      const NS = Math.max(4, Math.round(len / 0.27)), a0 = -hl - 0.14, da = (len + 0.28) / NS, yAt = (b) => HB + 0.045 + ((HF - HB) * (b + 0.4)) / 0.84, bs = [-0.54, 0, 0.52], o = [F.mx, -6, F.mz];
      for (let i = 0; i < NS; i++) {
        const c = C3(i % 2 ? cream : col, sh * (0.94 + 0.12 * hs(i + 10))), u0 = a0 + i * da, u1 = u0 + da;
        for (let q = 0; q < 2; q++) { const b0 = bs[q], b1 = bs[q + 1], ya = yAt(b0) - (q ? 0.04 : 0), yb = yAt(b1) - (q ? 0 : 0.04); pquad(B3, W3(u0, ya, b0), W3(u1, ya, b0), W3(u1, yb, b1), W3(u0, yb, b1), c, o); }
        const vy = yAt(0.52), dl = i % 2 ? 0.1 : 0.15;
        pquad(B3, W3(u0, vy, 0.52), W3(u1, vy, 0.52), W3(u1, vy - dl, 0.53), W3(u0, vy - dl, 0.53), C3(i % 2 ? cream : col, sh * 0.85), [F.mx, vy, F.mz]);
      }
      // Сбоку — полотнище от навеса до прилавка (с одной стороны)
      { const s = hs(2) < 0.5 ? -1 : 1, a = s * (hl + 0.03); pquad(B3, W3(a, 0.55, -0.42), W3(a, 0.55, 0.12), W3(a, yAt(0.12), 0.12), W3(a, yAt(-0.42), -0.42), C3(CLOTHS[Math.floor(hs(3) * CLOTHS.length)], sh * 0.9), [F.mx, 0.8, F.mz]); }
      // Фонарь под навесом — там, где у лавки горит свет
      S.lights.forEach((Lt) => {
        if (Lt.x < x0 || Lt.x > x0 + w || Lt.y < y0 || Lt.y > y0 + h) return;
        const iron = C3(0x2a2622, sh);
        pbox(B, Lt.x, 1.25, Lt.y, 0.014, 0.2, 0.014, iron); pbox(B, Lt.x, 1.15, Lt.y, 0.12, 0.02, 0.12, iron); pbox(B, Lt.x, 0.99, Lt.y, 0.12, 0.02, 0.12, iron);
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([p, q]) => pbox(B, Lt.x + p * 0.052, 1.07, Lt.y + q * 0.052, 0.012, 0.16, 0.012, iron));
      });
      // Под передней балкой висят связки
      if (goods === 'herbs' || goods === 'food') for (let i = 0; i < L * 2; i++) { const a = -hl + 0.3 + ((len - 0.6) * i) / Math.max(1, L * 2 - 1); F(a, HF - 0.14, 0.44, 0.06, 0.2, 0.05, goods === 'herbs' ? [0x5a8a3a, 0x8a9a3a, 0x7a5a8a][i % 3] : [0x8a3a2a, 0xd8cdb4, 0x9a5230][i % 3]); }
      // Товар: передний ряд — на столешнице, задний — на ступени витрины
      const good = (a, top, b, q, n) => {
        const k2 = hs(n + 7);
        if (goods === 'potions') {
          const hh = 0.1 + q * 0.12; F(a, top + hh / 2, b, 0.075, hh, 0.075, POTIONS[Math.floor(k2 * POTIONS.length)], 1.7); F(a, top + hh + 0.015, b, 0.03, 0.03, 0.03, 0x8a6238);
          F(a + 0.1, top + 0.045, b + 0.03, 0.06, 0.09, 0.06, POTIONS[Math.floor(q * POTIONS.length)], 1.7); F(a + 0.1, top + 0.1, b + 0.03, 0.025, 0.025, 0.025, 0x8a6238);
        } else if (goods === 'cloth') {
          if (q < 0.5) { const c = Math.floor(k2 * 7); roll(a - 0.06, top + 0.055, b, 0.32, 0.055, CLOTHS[c % 7]); roll(a + 0.06, top + 0.055, b, 0.32, 0.055, CLOTHS[(c + 2) % 7]); roll(a, top + 0.15, b, 0.32, 0.055, CLOTHS[(c + 4) % 7]); }
          else for (let i = 0; i < 4; i++) F(a + (hs(n + i) - 0.5) * 0.02, top + 0.02 + i * 0.038, b, 0.2, 0.036, 0.26, CLOTHS[Math.floor(hs(n + i + 11) * CLOTHS.length)]);
        } else if (goods === 'weapons') {
          if (q < 0.35) { F(a, top + 0.008, b, 0.035, 0.014, 0.34, 0xb4b8c0, 1.3); F(a, top + 0.012, b + 0.13, 0.12, 0.022, 0.026, 0x8a6a2a); F(a + 0.1, top + 0.008, b, 0.03, 0.014, 0.28, 0xb4b8c0, 1.3); F(a + 0.1, top + 0.012, b + 0.1, 0.1, 0.022, 0.026, 0x4a3018); }
          else if (q < 0.6) { F(a, top + 0.07, b, 0.15, 0.14, 0.16, 0x8a9098, 1.2); F(a, top + 0.15, b, 0.03, 0.03, 0.16, 0xaab0b8, 1.2); F(a, top + 0.07, b + 0.085, 0.1, 0.025, 0.01, 0x1a1a20); }
          else if (q < 0.82) { F(a, top + 0.14, b - 0.02, 0.24, 0.28, 0.03, k2 < 0.5 ? 0x8a2f2a : 0x2f4f7a, 1.2); F(a, top + 0.14, b, 0.07, 0.07, 0.02, gold, 1.3); }
          else { F(a, top + 0.012, b, 0.03, 0.024, 0.3, 0x6e4a28); F(a + 0.04, top + 0.014, b - 0.11, 0.11, 0.02, 0.08, 0x9aa0a8, 1.2); }
        } else if (goods === 'pottery') {
          const rad = 0.05 + q * 0.04, hh = 0.1 + k2 * 0.12, c = POTS[Math.floor(hs(n + 9) * POTS.length)];
          cyl(a, top + hh / 2, b, hh, rad, c, 0x2a1c12, 1.1, 10); cyl(a, top + hh + 0.02, b, 0.04, rad * 0.6, c, 0x2a1c12, 1.1, 8);
        } else if (goods === 'curio') {
          if (q < 0.3) { const c = C3([0x9a6cf0, 0x5ac8f0, 0xf0c05a, 0x5af0a0][Math.floor(k2 * 4)], sh * 2.6), [px, , pz] = W3(a, 0, b), ym = top + 0.11, s = 0.06, ring = [[1, 1], [1, -1], [-1, -1], [-1, 1]]; ring.forEach(([u, v], i) => { const [u2, v2] = ring[(i + 1) % 4], p1 = [px + u * s, ym, pz + v * s], p2 = [px + u2 * s, ym, pz + v2 * s]; pquad(B, p1, p2, [px, ym + 0.11, pz], [px, ym + 0.11, pz], c, [px, ym, pz]); pquad(B, p1, p2, [px, ym - 0.09, pz], [px, ym - 0.09, pz], c, [px, ym, pz]); }); }
          else if (q < 0.55) { F(a, top + 0.015, b, 0.08, 0.03, 0.08, gold, 1.5); F(a, top + 0.06, b, 0.03, 0.07, 0.03, gold, 1.5); F(a, top + 0.125, b, 0.1, 0.07, 0.1, gold, 1.5); }
          else if (q < 0.78) { F(a, top + 0.05, b, 0.18, 0.1, 0.12, 0x6e4a28); F(a, top + 0.105, b, 0.19, 0.02, 0.13, gold, 1.3); F(a, top + 0.06, b + 0.062, 0.03, 0.04, 0.01, gold, 1.4); }
          else { F(a, top + 0.05, b, 0.1, 0.09, 0.11, 0xe8e4d8, 1.2); F(a, top + 0.06, b + 0.056, 0.07, 0.025, 0.01, 0x1a1a20); }
        } else if (goods === 'books') {
          if (q < 0.65) for (let i = 0; i < 2 + Math.floor(k2 * 3); i++) F(a + (hs(n + i) - 0.5) * 0.03, top + 0.02 + i * 0.042, b, 0.16, 0.04, 0.21, BOOKS[Math.floor(hs(n + i + 13) * 6)]);
          else { roll(a - 0.05, top + 0.028, b, 0.2, 0.028, 0xe8dcc0); roll(a + 0.03, top + 0.028, b, 0.2, 0.028, 0xd9c797); roll(a - 0.01, top + 0.075, b, 0.2, 0.028, 0xefe4c4); }
        } else if (goods === 'herbs') {
          if (q < 0.4) { F(a, top + 0.03, b, 0.08, 0.06, 0.22, [0x5a8a3a, 0x8a9a3a, 0x6a7a2a][Math.floor(k2 * 3)]); F(a + 0.1, top + 0.03, b, 0.08, 0.06, 0.2, [0x7a5a8a, 0xa08a3a, 0x5a8a3a][Math.floor(k2 * 3)]); }
          else if (q < 0.75) { F(a, top + 0.07, b, 0.16, 0.14, 0.14, 0xb8a070); F(a, top + 0.145, b, 0.11, 0.02, 0.09, [0x5a8a3a, 0x8a5a2b, 0xc8a04a][Math.floor(k2 * 3)]); }
          else { cyl(a, top + 0.045, b, 0.09, 0.07, 0x8a857c, 0x5a8a3a, 1.2); F(a + 0.03, top + 0.11, b, 0.025, 0.1, 0.025, 0x8a857c, 1.2); }
        } else { // food: хлеб, корзины с фруктами, сыр, кувшины
          if (q < 0.3) { F(a, top + 0.035, b, 0.2, 0.07, 0.11, 0xc8944e); F(a + 0.02, top + 0.095, b, 0.11, 0.06, 0.18, 0xb9843e); }
          else if (q < 0.6) { F(a, top + 0.05, b, 0.24, 0.1, 0.2, 0x8a6a3a); [[-0.06, -0.05], [0.06, -0.05], [-0.06, 0.05], [0.06, 0.05], [0, 0]].forEach(([u, v], i) => F(a + u, top + (i === 4 ? 0.155 : 0.12), b + v, 0.085, 0.07, 0.085, FRUIT[Math.floor(k2 * 4 + (i % 2)) % 4], 1.25)); }
          else if (q < 0.8) { cyl(a, top + 0.04, b, 0.08, 0.1, 0xe0b040, 0xe8c460, 1.1, 10); cyl(a + 0.02, top + 0.115, b, 0.07, 0.075, 0xd8a838, 0xe8c460, 1.1, 10); }
          else { cyl(a, top + 0.08, b, 0.16, 0.06, 0x9a5230, null, 1.1); cyl(a, top + 0.19, b, 0.06, 0.03, 0x9a5230, 0x2a1c12, 1.1); }
        }
      };
      const NA = L * 3;
      for (let i = 0; i < NA; i++) { const a = -hl + 0.2 + ((len - 0.4) * i) / (NA - 1); good(a + (hs(i) - 0.5) * 0.05, 0.525, 0.2 + (hs(i + 3) - 0.5) * 0.08, hs(i + 5), i); good(a + (hs(i + 30) - 0.5) * 0.05, 0.675, -0.2, hs(i + 35), i + 30); }
    };
    // Церковная скамья: сиденье, высокая спинка, боковины; смотрит на алтарь
    const altars = Object.entries(S.props).filter(([, p]) => p === 'altar').map(([k]) => k.split('_').map(Number));
    const pew = (x0, y0, w, h, sh) => {
      const cx = x0 + w / 2 - 0.5, cy = y0 + h / 2 - 0.5, al = altars.slice().sort((a, b) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy))[0];
      const lx = w > h || (w === h && (!al || Math.abs(al[1] - cy) >= Math.abs(al[0] - cx))), r = lx ? (al && al[1] > cy ? 0 : 2) : (al && al[0] > cx ? 3 : 1);
      const F = frame(x0, y0, w, h, r, sh), len = (lx ? w : h) - 0.1, hl = len / 2, wood = 0x4e3220;
      F(0, 0.27, 0.03, len, 0.05, 0.4, wood, 1.15); F(0, 0.5, -0.2, len, 0.5, 0.05, wood); F(0, 0.77, -0.2, len, 0.04, 0.09, wood, 1.25); F(0, 0.44, -0.255, len - 0.14, 0.03, 0.07, wood, 1.2);
      const n = Math.max(1, Math.round(len / 1.5));
      for (let i = 0; i <= n; i++) { const a = -hl + 0.03 + ((len - 0.06) * i) / n, end = i === 0 || i === n; if (end) { F(a, 0.36, 0, 0.06, 0.72, 0.48, wood, 0.9); F(a, 0.75, -0.1, 0.07, 0.07, 0.28, wood, 1.2); } else F(a, 0.13, 0.03, 0.05, 0.26, 0.36, wood, 0.8); }
    };
    // Алтарь: каменный стол на ступени, белый покров с золотой каймой, свечи, чаша и книга
    const altar = (x0, y0, w, h, sh) => {
      const F = frame(x0, y0, w, h, w >= h ? 0 : 3, sh), L = Math.max(w, h), len = L - 0.24, hl = len / 2, gold = 0xd4a64a, white = 0xf0ebe0;
      F(0, 0.04, 0, len + 0.18, 0.08, 0.88, 0xa39b8f, 1.8, B2); F(0, 0.31, 0, len, 0.46, 0.6, 0xb4aca0, 1.9, B2);
      F(0, 0.56, 0, len + 0.06, 0.04, 0.68, white, 1.2, B3);
      [-1, 1].forEach((s) => { F(0, 0.42, s * 0.345, Math.min(len, 0.9), 0.3, 0.012, white, 1.15, B3); F(0, 0.29, s * 0.352, Math.min(len, 0.9), 0.03, 0.012, gold, 1.3, B3); F(0, 0.44, s * 0.353, 0.12, 0.12, 0.01, gold, 1.4, B3); });
      [-1, 1].forEach((s) => { const a = s * Math.max(0.2, hl - 0.14); F(a, 0.6, 0, 0.07, 0.04, 0.07, gold, 1.4); F(a, 0.68, 0, 0.03, 0.14, 0.03, gold, 1.4); F(a, 0.8, 0, 0.035, 0.12, 0.035, 0xf0e8d0, 1.3); F(a, 0.875, 0, 0.022, 0.035, 0.022, 0xffc860, 3); });
      F(0, 0.595, 0, 0.08, 0.03, 0.08, gold, 1.5); F(0, 0.65, 0, 0.03, 0.08, 0.03, gold, 1.5); F(0, 0.72, 0, 0.1, 0.07, 0.1, gold, 1.5);
      if (L >= 2) { F(0.32, 0.6, 0.05, 0.2, 0.04, 0.26, 0x7a2a24); F(0.32, 0.622, 0.05, 0.17, 0.01, 0.22, 0xefe4c4, 1.2); F(-0.32, 0.61, 0, 0.14, 0.06, 0.14, gold, 1.3); }
    };
    // Заалтарный образ у стены: золочёная стена с нишами, в них — фигуры святых, сверху навершие со знаком
    const retable = (x0, y0, w, h, sh) => {
      const r0 = wallSide(x0, y0), r = r0 < 0 ? 0 : r0, F = frame(x0, y0, w, h, r, sh, gapW(x0, y0, r0)), L = r & 1 ? h : w, len = L - 0.06, gold = 0xd4a64a, dk = 0x9a7426, cw = len / L;
      F(0, 0.13, -0.3, len, 0.26, 0.4, 0x8f877b, 1.8, B2);
      F(0, 0.7, -0.37, len, 0.88, 0.24, dk, 1.2);
      for (let i = 0; i < L; i++) {
        const a = -len / 2 + (i + 0.5) * cw, tall = L % 2 === 1 && i === (L - 1) / 2 ? 0.1 : 0, nh = 0.6 + tall;
        F(a, 0.36 + nh / 2, -0.245, cw - 0.3, nh, 0.02, 0x2a1c12);
        F(a, 0.36 + nh + 0.025, -0.24, cw - 0.22, 0.05, 0.03, gold, 1.5);
        F(a, 0.56, -0.215, 0.14, 0.36, 0.05, [0xe8e4d8, 0x3a5a9a, 0x9a3a2a][i % 3], 1.3); F(a, 0.79, -0.215, 0.085, 0.09, 0.05, 0xe8c8a0, 1.3); F(a, 0.8, -0.238, 0.16, 0.16, 0.01, 0xf0c85a, 1.9);
      }
      for (let i = 0; i <= L; i++) { const a = Math.max(-len / 2 + 0.05, Math.min(len / 2 - 0.05, -len / 2 + i * cw)); F(a, 0.7, -0.22, 0.08, 0.88, 0.08, gold, 1.35); }
      F(0, 1.16, -0.35, len + 0.06, 0.05, 0.32, gold, 1.5);
      F(0, 1.29, -0.37, len * 0.5, 0.2, 0.2, dk, 1.2); F(0, 1.4, -0.37, len * 0.56, 0.04, 0.24, gold, 1.5);
      F(0, 1.56, -0.37, 0.05, 0.28, 0.05, gold, 1.7); F(0, 1.59, -0.37, 0.2, 0.05, 0.05, gold, 1.7);
    };
    // То, что висит на стене: картина, гобелен, инструменты, щит, травы, карта, зеркало, рога
    Object.entries(decor).forEach(([key, val]) => {
      const [x, y] = key.split('_').map(Number), [kind, sd] = val.split(':'), r = SIDE[sd] ?? 2, sh = decSh(key, val);
      if (sh < 0 || at(x, y) !== 'wall') return;
      const P = part(x, y, r, sh), z = -((thin.has(key) ? THIN : 0.5) + 0.02), f = z - 0.014, q = rnd(x, y, 75), gold = 0xc8a04a;
      if (kind === 'painting') { P(0, 0.58, z, 0.56, 0.42, 0.03, q < 0.5 ? 0x6b4826 : 0xa8842a); P(0, 0.64, f, 0.46, 0.2, 0.03, [0x6a9ac0, 0xc09a6a, 0x8a6a9a][Math.floor(q * 3)], 1.3); P(0, 0.48, f, 0.46, 0.12, 0.03, [0x4a7a3a, 0x6a5a3a, 0x3a4a6a][Math.floor(q * 3)], 1.3); }
      else if (kind === 'tapestry') { P(0, 0.5, z, 0.5, 0.62, 0.02, [0x7a2a26, 0x2a3f7a, 0x2f5a34, 0x5a2a6a][Math.floor(q * 4)], 1.3); P(0, 0.78, f, 0.5, 0.04, 0.02, gold); P(0, 0.22, f, 0.5, 0.04, 0.02, gold); P(0, 0.5, f, 0.18, 0.22, 0.02, gold); P(0, 0.83, z, 0.6, 0.03, 0.04, 0x4a3018); }
      else if (kind === 'tools') { P(0, 0.6, z, 0.8, 0.36, 0.02, 0x5e3d1f); P(-0.26, 0.58, f, 0.03, 0.26, 0.02, 0x8a6238); P(-0.26, 0.7, f, 0.12, 0.06, 0.03, 0x3c3c46); P(-0.08, 0.6, f, 0.025, 0.28, 0.02, 0x50505c); P(-0.03, 0.6, f, 0.025, 0.28, 0.02, 0x50505c); P(0.16, 0.64, f, 0.24, 0.07, 0.012, 0xa0a4ac); P(0.3, 0.64, f, 0.06, 0.09, 0.02, 0x8a6238); P(0.14, 0.5, f, 0.22, 0.025, 0.02, 0x50505c); }
      else if (kind === 'shield') { P(0, 0.6, z, 0.3, 0.36, 0.03, q < 0.5 ? 0x8a2f2a : 0x2f4f7a, 1.2); P(0, 0.6, f, 0.06, 0.36, 0.02, gold); P(0, 0.62, f, 0.3, 0.06, 0.02, gold); }
      else if (kind === 'herbs') { P(0, 0.82, z, 0.7, 0.025, 0.03, 0x4a3018); for (let i = 0; i < 5; i++) P(-0.28 + i * 0.14, 0.7, z, 0.07, 0.2, 0.05, [0x5a8a3a, 0x8a9a3a, 0x6a7a2a, 0xa08a3a, 0x7a5a8a][i]); }
      else if (kind === 'map') { P(0, 0.58, z, 0.54, 0.38, 0.015, 0xe2d3a8, 1.2); P(-0.1, 0.64, f, 0.2, 0.012, 0.01, 0x6a4a2a); P(0.08, 0.56, f, 0.012, 0.14, 0.01, 0x6a4a2a); P(0.05, 0.5, f, 0.22, 0.012, 0.01, 0x3a5a8a); P(0.15, 0.66, f, 0.035, 0.035, 0.01, 0xa03020); }
      else if (kind === 'lever') { P(0, 0.5, z, 0.2, 0.26, 0.04, 0x3a3a42); P(0, 0.5, f, 0.08, 0.08, 0.04, 0x2a2a30); const up = q < 0.5; P(0, up ? 0.6 : 0.4, f - 0.06, 0.04, 0.22, 0.04, 0x6a6a72, 1.2); P(0, up ? 0.71 : 0.29, f - 0.1, 0.07, 0.07, 0.07, 0x8a2f2a, 1.3); }
      else if (kind === 'relief') { P(0, 0.55, z, 0.62, 0.66, 0.03, 0x8a847a); P(0, 0.55, f, 0.54, 0.58, 0.02, 0x7c766c); P(0, 0.72, f - 0.012, 0.1, 0.1, 0.02, 0xa29c92); P(0, 0.56, f - 0.012, 0.14, 0.22, 0.02, 0x9a948a); [-1, 1].forEach((s) => P(s * 0.12, 0.6, f - 0.012, 0.05, 0.16, 0.02, 0x9a948a)); P(0, 0.38, f - 0.012, 0.16, 0.12, 0.02, 0x8a847a); P(0, 0.86, f, 0.66, 0.04, 0.04, 0x6e6860); P(0, 0.24, f, 0.66, 0.04, 0.04, 0x6e6860); }
      else if (kind === 'chains') { [-0.16, 0.16].forEach((a) => { P(a, 0.86, z, 0.06, 0.06, 0.04, 0x2a2a30); for (let i = 0; i < 5; i++) P(a, 0.8 - i * 0.07, f, 0.035, 0.06, 0.035, 0x5a5a62, 1.1); P(a, 0.42, f, 0.11, 0.05, 0.05, 0x4a4a52, 1.1); }); }
      else if (kind === 'mirror') { P(0, 0.6, z, 0.36, 0.5, 0.03, gold); P(0, 0.6, f, 0.28, 0.42, 0.02, 0xbfd4dc, 1.5); }
      else if (kind === 'antlers') { P(0, 0.6, z, 0.2, 0.22, 0.03, 0x5e3d1f); [-1, 1].forEach((s) => { P(s * 0.13, 0.74, f, 0.03, 0.2, 0.03, 0xd8cfb8); P(s * 0.2, 0.82, f, 0.12, 0.03, 0.03, 0xd8cfb8); P(s * 0.25, 0.9, f, 0.03, 0.14, 0.03, 0xd8cfb8); }); }
    });
    clutter.forEach((k) => {
      const [x, y] = k.split('_').map(Number), sh = S.shade(k), q = rnd(x, y, 92), X = x + 0.3 + rnd(x, y, 93) * 0.4, Z = y + 0.3 + rnd(x, y, 94) * 0.4, bone = C3(0xd8cfb8, sh), dk = C3(0x1a1612, sh);
      if (q < 0.28) { pbox(B, X, 0.05, Z, 0.1, 0.09, 0.11, bone); pbox(B, X, 0.025, Z + 0.055, 0.07, 0.04, 0.03, bone); pbox(B, X - 0.022, 0.06, Z + 0.056, 0.025, 0.025, 0.01, dk); pbox(B, X + 0.022, 0.06, Z + 0.056, 0.025, 0.025, 0.01, dk); }
      else if (q < 0.48) { for (let i = 0; i < 3; i++) { const a = rnd(x + i, y, 95) > 0.5; pbox(B, X + (rnd(x, y + i, 96) - 0.5) * 0.25, 0.015, Z + (rnd(x + i, y + i, 97) - 0.5) * 0.25, a ? 0.24 : 0.03, 0.03, a ? 0.03 : 0.24, bone); } }
      else if (q < 0.64) { pbox(B, X, 0.1, Z, 0.26, 0.2, 0.22, C3(0x8a7350, sh)); pbox(B, X, 0.22, Z, 0.14, 0.06, 0.12, C3(0x7a6444, sh)); pbox(B, X, 0.255, Z, 0.06, 0.02, 0.06, C3(0x4a3a24, sh)); }
      else if (q < 0.78) { const ax = rnd(x, y, 98) > 0.5 ? 0 : 1; plog(B, X, 0.03, Z, 0.22, 0.03, ax, C3(0xe8dcc0, sh), C3(0xc8b890, sh), 8); }
      else if (q < 0.9) { for (let i = 0; i < 3; i++) pbox(B, X + (i - 1) * 0.09 + (rnd(x + i, y, 99) - 0.5) * 0.05, 0.012, Z + (rnd(x, y + i, 100) - 0.5) * 0.2, 0.05, 0.024, 0.3, C3(0x6e4a28, sh)); pbox(B, X + 0.15, 0.015, Z - 0.1, 0.18, 0.03, 0.03, C3(0x2e2a26, sh)); }
      else { for (let i = 0; i < 5; i++) pbox(B, X - 0.16 + i * 0.07, 0.012, Z + Math.sin(i) * 0.03, 0.05, 0.022, 0.035, C3(0x4a4a52, sh)); [-0.2, 0.2].forEach((o) => pbox(B, X + o, 0.02, Z, 0.08, 0.04, 0.08, C3(0x3a3a42, sh))); }
    });
    // Крыши закрытых домов: два ската, фронтоны, труба; у лавок, таверны, храма — вывеска на столбе у двери
    roofs.forEach(({ r, sh }) => {
      const X0 = r.x - 0.82, X1 = r.x + r.w + 0.82, Z0 = r.y - 0.82, Z1 = r.y + r.h + 0.82, ax = r.w >= r.h, span = ax ? Z1 - Z0 : X1 - X0, e = WALL_H + 0.01, top = e + Math.min(1.3, span * 0.3), o = [(X0 + X1) / 2, 0.3, (Z0 + Z1) / 2];
      const pal = ROOFS[S.tpl] || ROOFS.city, col = C3(pal[Math.floor(rnd(r.x, r.y, 78) * pal.length)], sh * (0.9 + rnd(r.x, r.y, 79) * 0.25)), wallC = C3(S.tpl === 'village' ? 0x7a5230 : 0xcabfa6, sh);
      const Pt = (t, u, v) => (ax ? [t, v, u] : [u, v, t]), t0 = ax ? X0 : Z0, t1 = ax ? X1 : Z1, u0 = ax ? Z0 : X0, u1 = ax ? Z1 : X1, um = (u0 + u1) / 2, sl = Math.hypot(span / 2, top - e) * 1.1;
      [u0, u1].forEach((u) => pquad(B5, Pt(t0, u, e), Pt(t1, u, e), Pt(t1, um, top), Pt(t0, um, top), col, o, [[t0 * 0.9, 0], [t1 * 0.9, 0], [t1 * 0.9, sl], [t0 * 0.9, sl]]));
      [t0 + 0.25, t1 - 0.25].forEach((t) => pquad(B, Pt(t, u0 + 0.3, e), Pt(t, u1 - 0.3, e), Pt(t, um, top - 0.12), Pt(t, um, top - 0.12), wallC, o));
      const ct = t0 + (t1 - t0) * (0.25 + rnd(r.x, r.y, 80) * 0.5), cu = um + span * 0.2, [chx, , chz] = Pt(ct, cu, 0);
      pbox(B2, chx, e + 0.55, chz, 0.36, 1.1, 0.36, C3(0xa39b8f, sh * 1.8)); pbox(B2, chx, e + 1.13, chz, 0.44, 0.07, 0.44, C3(0x8f877b, sh * 1.8));
      const sk = r.kind === 'shop' ? r.shop || 'shop' : r.kind;
      if (r.door && SIGNS[sk]) {
        const [dx, dy] = r.door.split('_').map(Number), out = [0, 1, 2, 3].find((q) => !['wall', 'roof'].includes(at(dx + D4[q][0], dy + D4[q][1])));
        if (out != null) { const P = part(dx, dy, out, sh); P(0.55, 0.45, -0.7, 0.05, 0.9, 0.05, 0x4a3018); P(0.55, 0.72, -0.73, 0.36, 0.26, 0.04, SIGNS[sk], 1.3); P(0.55, 0.72, -0.755, 0.12, 0.1, 0.02, 0xd4a64a, 1.4); P(0.55, 0.87, -0.72, 0.42, 0.04, 0.07, 0x4a3018); }
      }
    });
    const done = new Set();
    cells.forEach(([key, t]) => {
      const [x, y] = key.split('_').map(Number), sh = S.shade(key);
      if (pales.has(key)) {
        // Частокол: заострённые брёвна вплотную — в середине клетки и в сторону соседних клеток частокола
        const at8 = [[0, 0]]; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && pales.has(`${x + dx}_${y + dy}`)) at8.push([dx * 0.34, dy * 0.34]);
        at8.forEach(([ox, oz], i) => {
          const px = x + 0.5 + ox, pz = y + 0.5 + oz, hh = 0.95 + rnd(x * 9 + i, y, 86) * 0.35, r = 0.15 + rnd(x, y * 9 + i, 87) * 0.04, tip = C3(0xc9a878, sh), o = [px, hh, pz];
          plog(B, px, hh / 2, pz, hh, r, 2, C3(0xc8b49a, sh * (0.85 + 0.3 * rnd(x + i, y + i, 88))), tip, 7, B4);
          for (let q = 0; q < 7; q++) { const a0 = ((q + 0.5) * 6.2832) / 7, a1 = ((q + 1.5) * 6.2832) / 7; pquad(B, [px + Math.cos(a0) * r, hh, pz + Math.sin(a0) * r], [px + Math.cos(a1) * r, hh, pz + Math.sin(a1) * r], [px, hh + 0.3, pz], [px, hh + 0.3, pz], tip, o); }
        });
        return;
      }
      const FA = flightAt.get(key);
      if (FA) {
        // Лестничный марш в две клетки: первая поднимает до половины стены, вторая — до самого верха
        const { f, idx } = FA, dx = f.dx, dy = f.dy, at4 = (i) => { const gi = idx * 4 + i, o = -0.375 + i * 0.25; return [gi, x + 0.5 + dx * o, y + 0.5 + dy * o]; };
        if (!f.down) {
          // У тонкой стены ступени шире — доходят до самой стены; у верхнего конца марша — площадка до стены
          const e1 = thin.has(`${x - dy}_${y + dx}`) ? 0.5 - THIN : 0, e2 = thin.has(`${x + dy}_${y - dx}`) ? 0.5 - THIN : 0, ew = e1 + e2, es = (e1 - e2) / 2, sx0 = -dy * es, sz0 = dx * es;
          for (let i = 0; i < 4; i++) {
            const [gi, px, pz] = at4(i), top = ((gi + 1) / 8) * WALL_H;
            pbox(B, px + sx0, top / 2, pz + sz0, dx ? 0.25 : 0.92 + ew, top, dx ? 0.92 + ew : 0.25, C3(0x6a4726, sh * (0.86 + 0.14 * (gi % 2))), !!dx);
            pbox(B, px + sx0, top + 0.014, pz + sz0, dx ? 0.29 : 0.96 + ew, 0.03, dx ? 0.96 + ew : 0.29, C3(0x9c7040, sh), !!dx);
          }
          if (idx && thin.has(`${x + dx}_${y + dy}`)) { const g = 0.5 - THIN, px = x + 0.5 + dx * (0.5 + g / 2) + sx0, pz = y + 0.5 + dy * (0.5 + g / 2) + sz0; pbox(B, px, WALL_H / 2, pz, dx ? g : 0.92 + ew, WALL_H, dx ? 0.92 + ew : g, C3(0x6a4726, sh), !!dx); pbox(B, px, WALL_H + 0.014, pz, dx ? g : 0.96 + ew, 0.03, dx ? 0.96 + ew : g, C3(0x9c7040, sh), !!dx); }
          // Перила — с той стороны, где нет стены
          [[-dy, dx], [dy, -dx]].forEach(([sx, sy]) => {
            if (at(x + sx, y + sy) === 'wall') return;
            for (let i = 0; i < 4; i++) {
              const [gi, px, pz] = at4(i), top = ((gi + 1) / 8) * WALL_H, rx = px + sx * 0.46, rz = pz + sy * 0.46;
              pbox(B, rx, top + 0.46, rz, dx ? 0.27 : 0.05, 0.05, dx ? 0.05 : 0.27, C3(0x4a3018, sh));
              if (i % 2 === 0) pbox(B, rx, top + 0.23, rz, 0.05, 0.46, 0.05, C3(0x4a3018, sh));
            }
          });
        } else {
          // Проём вниз: ступени уходят в темноту; вокруг нижней половины — ограждение, у верхней клетки вход открыт
          for (let i = 0; i < 4; i++) { const [gi, px, pz] = at4(i), k = (gi + 1) / 8; pbox(B, px, 0.007, pz, dx ? 0.23 : 0.9, 0.012, dx ? 0.9 : 0.23, C3(0x8a6238, sh * (0.06 + 0.85 * k * k)), !!dx); }
          if (!idx) [[-dy, dx], [dy, -dx], [-dx, -dy]].forEach(([sx, sy]) => {
            if (at(x + sx, y + sy) === 'wall') return;
            const ex = x + 0.5 + sx * 0.47, ez = y + 0.5 + sy * 0.47;
            pbox(B, ex, 0.46, ez, sx ? 0.05 : 1, 0.05, sx ? 1 : 0.05, C3(0x4a3018, sh)); pbox(B, ex, 0.26, ez, sx ? 0.035 : 1, 0.035, sx ? 1 : 0.035, C3(0x4a3018, sh));
            [-0.47, 0.47].forEach((o) => pbox(B, ex + (sx ? 0 : o), 0.23, ez + (sx ? o : 0), 0.06, 0.46, 0.06, C3(0x4a3018, sh)));
          });
        }
        return;
      }
      if (t === 'stairs') return;
      if (wells.has(key)) {
        // Колодец: каменный сруб, вода внутри, навес на двух столбах, ворот и ведро
        const cx = x + 0.5, cz = y + 0.5, st = C3(0xa39b8f, sh * 1.8), cap = C3(0xc4bcb0, sh * 2);
        [-1, 1].forEach((s) => { pbox(B2, cx, 0.18, cz + s * 0.3, 0.74, 0.36, 0.14, st); pbox(B2, cx + s * 0.3, 0.18, cz, 0.14, 0.36, 0.46, st); pbox(B2, cx, 0.375, cz + s * 0.3, 0.8, 0.04, 0.2, cap); pbox(B2, cx + s * 0.3, 0.375, cz, 0.2, 0.04, 0.4, cap); });
        pbox(B, cx, 0.2, cz, 0.46, 0.02, 0.46, C3(0x16405e, sh));
        [-1, 1].forEach((s) => pbox(B, cx + s * 0.33, 0.74, cz, 0.07, 0.72, 0.07, C3(0x4a3018, sh)));
        plog(B, cx, 0.92, cz, 0.6, 0.04, 0, C3(0x5e3d1f, sh), C3(0x8a6238, sh)); pbox(B, cx + 0.08, 0.7, cz, 0.014, 0.44, 0.014, C3(0xb8a070, sh)); pbox(B, cx + 0.08, 0.47, cz, 0.13, 0.12, 0.13, C3(0x6e4a28, sh));
        const o = [cx, 0.9, cz], rc = C3(0x5a3a24, sh);
        [-1, 1].forEach((s) => pquad(B, [cx - 0.5, 1.06, cz + s * 0.36], [cx + 0.5, 1.06, cz + s * 0.36], [cx + 0.5, 1.3, cz], [cx - 0.5, 1.3, cz], rc, o));
        [-1, 1].forEach((s) => pquad(B, [cx + s * 0.5, 1.06, cz - 0.36], [cx + s * 0.5, 1.06, cz + 0.36], [cx + s * 0.5, 1.3, cz], [cx + s * 0.5, 1.3, cz], C3(0x4a3018, sh), o));
        return;
      }
      if (t === 'bridge') {
        // Мост: настил сливается в одно полотно; перила — только там, где за краем вода, лава или пропасть.
        // Каменный — в замках, городах и подземельях, над лавой; в остальных местах — деревянный
        const hz = D4.map(([dx, dy]) => !inb(x + dx, y + dy) || HAZ.includes(at(x + dx, y + dy)));
        const alongX = (hz[0] || hz[2]) !== (hz[1] || hz[3]) ? hz[0] || hz[2] : at(x - 1, y) === 'bridge' || at(x + 1, y) === 'bridge';
        const BB = stoneB ? B2 : B, tone = 0.9 + rnd(x, y, 71) * 0.2;
        pbox(BB, x + 0.5, 0.03, y + 0.5, 1, 0.06, 1, C3(stoneB ? 0xb4aca0 : [0x8a6238, 0x7c5730, 0x93693c][Math.floor(rnd(x, y, 72) * 3)], sh * tone * (stoneB ? 1.9 : 1)), alongX);
        hz.forEach((h, d) => {
          const [dx, dy] = D4[d], ex = x + 0.5 + dx * 0.46, ez = y + 0.5 + dy * 0.46, lw = dx ? 0 : 1, ld = dx ? 1 : 0; // перила идут вдоль края
          if (!h) {
            // Конец моста лежит на берегу: настил заходит на землю, под ним — опорный брус
            if (at(x + dx, y + dy) === 'bridge') return;
            pbox(BB, x + 0.5 + dx * 0.68, 0.02, y + 0.5 + dy * 0.68, dx ? 0.36 : 1, 0.04, dx ? 1 : 0.36, C3(stoneB ? 0xa39b8f : 0x6e4a28, sh * (stoneB ? 1.8 : 1)), !!dx);
            pbox(BB, x + 0.5 + dx * 0.5, 0.045, y + 0.5 + dy * 0.5, dx ? 0.1 : 1, 0.09, dx ? 1 : 0.1, C3(stoneB ? 0x8f877b : 0x4a3018, sh * (stoneB ? 1.8 : 1)));
            return;
          }
          if (stoneB) { pbox(B2, ex, 0.22, ez, lw || 0.16, 0.36, ld || 0.16, C3(0xa39b8f, sh * 1.8)); pbox(B2, ex, 0.42, ez, lw || 0.22, 0.05, ld || 0.22, C3(0xc4bcb0, sh * 2)); return; }
          pbox(B, ex, 0.45, ez, lw || 0.06, 0.05, ld || 0.06, C3(0x5a3a1c, sh)); pbox(B, ex, 0.27, ez, lw || 0.04, 0.04, ld || 0.04, C3(0x5a3a1c, sh));
          [-0.46, 0.46].forEach((o) => pbox(B, ex + (dx ? 0 : o), 0.26, ez + (dx ? o : 0), 0.07, 0.46, 0.07, C3(0x4a3018, sh)));
        });
        return;
      }
      if (t === 'board') { // доска заказов: щит на столбах у стены, листы с печатями
        const r = wallSide(x, y), P = part(x, y, r < 0 ? 0 : r, sh, gapW(x, y, r)), z = r < 0 ? 0 : -0.38;
        P(-0.43, 0.5, z, 0.08, 1, 0.08, 0x4a3018); P(0.43, 0.5, z, 0.08, 1, 0.08, 0x4a3018);
        P(0, 0.62, z, 0.94, 0.62, 0.05, 0x6b4826); P(0, 0.97, z + 0.02, 1, 0.07, 0.16, 0x4a3018);
        for (let i = 0; i < 6; i++) {
          if (rnd(x * 6 + i, y, 51) < 0.2) continue;
          const pw = 0.17 + rnd(x + i, y, 52) * 0.08, ph = 0.19 + rnd(x, y + i, 53) * 0.08, px = -0.3 + (i % 3) * 0.3 + (rnd(x + i, y, 54) - 0.5) * 0.06, py = 0.47 + Math.floor(i / 3) * 0.29 + (rnd(x, y + i, 55) - 0.5) * 0.04;
          P(px, py, z + 0.032, pw, ph, 0.014, PAPERS[Math.floor(rnd(x + i, y + i, 56) * 4)]); P(px, py + ph / 2 - 0.03, z + 0.044, 0.03, 0.03, 0.012, 0xa03020);
        }
        return;
      }
      if (done.has(key)) return;
      // Предмет — связное пятно клеток мебели
      const comp = [], q = [[x, y]], p0 = S.props[key] || ''; done.add(key);
      while (q.length) { const [cx, cy] = q.pop(); comp.push([cx, cy]); D4.forEach(([dx, dy]) => { const k = `${cx + dx}_${cy + dy}`; if (isF(cx + dx, cy + dy) && !done.has(k) && (S.props[k] || '') === p0) { done.add(k); q.push([cx + dx, cy + dy]); } }); }
      const xs = comp.map((c) => c[0]), ys = comp.map((c) => c[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0 + 1, h = Math.max(...ys) - y0 + 1;
      const rect = comp.length === w * h, room = roomAt(x, y), kind = room ? room.kind : '', wood = WOODS[Math.floor(rnd(x0, y0, 61) * 4)];
      const pset = [...new Set(comp.map(([cx, cy]) => S.props[`${cx}_${cy}`] || ''))], one = pset.length === 1 ? pset[0] : pset.some(Boolean) ? '*' : '';
      if (one.startsWith('stall')) { stall(x0, y0, w, h, one.split(':')[1] || 'food', sh); return; }
      if (one === 'pew') { pew(x0, y0, w, h, sh); return; }
      if (one === 'altar') { altar(x0, y0, w, h, sh); return; }
      if (one === 'retable') { retable(x0, y0, w, h, sh); return; }
      if (one && !['table', 'desk', 'counter', 'bed'].includes(one)) { comp.forEach(([cx, cy]) => item(cx, cy, S.props[`${cx}_${cy}`] || 'table', S.shade(`${cx}_${cy}`) >= 0 ? S.shade(`${cx}_${cy}`) : sh)); return; }
      const camp = camps.find((c) => Math.abs(x0 + w / 2 - 0.5 - c.cx) <= c.r && Math.abs(y0 + h / 2 - 0.5 - c.cy) <= c.r);
      if (camp) {
        // Лагерь: посередине костёр, вокруг брёвна (на них сидят), дальше — палатки, повозка, ящики
        const mx = x0 + w / 2, mz = y0 + h / 2, tx = camp.cx + 0.5 - mx, tz = camp.cy + 0.5 - mz, dist = Math.hypot(tx, tz);
        if (comp.some(([cx, cy]) => cx === camp.cx && cy === camp.cy)) {
          for (let i = 0; i < 8; i++) { const a = i * 0.7854; pbox(B, mx + Math.cos(a) * 0.34, 0.05, mz + Math.sin(a) * 0.34, 0.14 + rnd(x + i, y, 81) * 0.06, 0.1, 0.14 + rnd(x, y + i, 82) * 0.06, C3(0x8a857c, sh)); }
          plog(B, mx, 0.08, mz, 0.5, 0.055, 0, C3(0x2a1c12, sh), C3(0x3a2a1a, sh)); plog(B, mx, 0.11, mz, 0.5, 0.055, 1, C3(0x2a1c12, sh), C3(0x3a2a1a, sh));
          pbox(B, mx, 0.03, mz, 0.34, 0.05, 0.34, C3(0xa8421a, sh));
          fires.push({ x: mx, y: mz });
        } else if (rect && w === 2 && h === 2) {
          // Палатка: холст на двух шестах — конёк провисает, скаты прогибаются, низ растянут колышками; вход (полы отвёрнуты) — к костру
          const ax = Math.abs(tx) >= Math.abs(tz) ? 0 : 1, face = (ax ? tz : tx) >= 0 ? 1 : -1, hw = 0.86, hl = 0.86, H = 1.2, NT = 8, NS = 5, o = [mx, 0.35, mz];
          const base = C3(TENTS[Math.floor(rnd(x0, y0, 83) * 4)], sh), tone = (k) => [base[0] * k, base[1] * k, base[2] * k];
          const W3 = (t, u, v) => (ax ? [mx + u, v, mz + t] : [mx + t, v, mz + u]);
          const pt = (t, s, out = 0) => { // t — вдоль конька (−1…1), s — поперёк (0 — конёк, ±1 — земля)
            const a = Math.abs(s), ridge = H - 0.11 * (1 - t * t), sag = 0.085 * Math.sin(a * Math.PI) * (1 - 0.45 * t * t), wide = hw * (1 + 0.05 * Math.cos(t * Math.PI * 4)) * (1 - 0.07 * Math.sin(a * Math.PI));
            return W3(t * hl + out, s * wide, Math.max(0, ridge * (1 - a) - sag));
          };
          for (let i = 0; i < NT; i++) for (let j = -NS; j < NS; j++) {
            const t0 = -1 + (2 * i) / NT, t1 = -1 + (2 * (i + 1)) / NT, s0 = j / NS, s1 = (j + 1) / NS, a = Math.abs((s0 + s1) / 2);
            pquad(B3, pt(t0, s0), pt(t1, s0), pt(t1, s1), pt(t0, s1), tone((0.95 + 0.1 * rnd(x0 + i, y0 + j, 85)) * (1 - 0.16 * a * a)), o);
          }
          [-1, 1].forEach((e) => {
            const front = e === face, dk = front ? C3(0x120d09, sh) : tone(0.8), g0 = (s, out) => W3(e * hl + out, s * hw, 0);
            for (let j = -NS; j < NS; j++) pquad(B3, pt(e, j / NS), pt(e, (j + 1) / NS), g0(0, 0), g0(0, 0), dk, o); // торец: глухой сзади, тёмный проём спереди
            if (front) [-1, 1].forEach((s) => { // отвёрнутые полы по сторонам входа
              const q = e * 0.02; pquad(B3, pt(e, s, q), pt(e, s * 0.7, q), pt(e, s * 0.34, q), g0(s * 0.36, q), tone(0.9), [mx, 0.35, mz]);
              pquad(B3, pt(e, s * 0.34, q), pt(e, s * 0.12, q), g0(s * 0.5, q * 4), g0(s * 0.36, q), tone(1.02), [mx, 0.35, mz]);
            });
            // Шест, растяжка и колышек
            const [px, , pz] = W3(e * hl, 0, 0), [gx, , gz] = W3(e * (hl + 0.34), 0, 0);
            pbox(B, px, (H + 0.14) / 2, pz, 0.045, H + 0.14, 0.045, C3(0x4a3018, sh));
            pquad(B, W3(e * hl, -0.008, H + 0.1), W3(e * hl, 0.008, H + 0.1), W3(e * (hl + 0.34), 0.008, 0.04), W3(e * (hl + 0.34), -0.008, 0.04), C3(0xb8a070, sh), [mx, -3, mz]);
            pbox(B, gx, 0.05, gz, 0.04, 0.1, 0.04, C3(0x4a3018, sh));
          });
        } else if (rect && Math.min(w, h) === 1 && comp.length <= 3 && dist <= 3.9) {
          // Бревно лежит поперёк взгляда на костёр
          const ax = w > h ? 0 : h > w ? 1 : Math.abs(tx) >= Math.abs(tz) ? 1 : 0, len = Math.max(w, h) - 0.12;
          plog(B, mx, 0.17, mz, len, 0.17, ax, C3(0xc4b29a, sh), C3(0xb8905a, sh), 12, B4);
          [-1, 1].forEach((s) => { const q = s * (len / 2 - 0.25 - rnd(x0, y0 + s, 84) * 0.3); plog(B, mx + (ax ? 0 : q), 0.3, mz + (ax ? q : 0), 0.14, 0.035, ax ? 0 : 1, C3(0xc4b29a, sh), C3(0xb8905a, sh), 6, B4); });
        } else if (rect && comp.length === 2) {
          // Повозка: кузов с бортами на колёсах, в нём мешки
          // a — вдоль повозки, b — поперёк
          const lx = w > h, Wp = (a, b) => (lx ? [mx + a, mz + b] : [mx + b, mz + a]);
          const Wb = (a, yy, b, la, hh, lb, hex, k = 1) => { const [px, pz] = Wp(a, b); pbox(B, px, yy, pz, lx ? la : lb, hh, lx ? lb : la, C3(hex, sh * k), !lx); };
          Wb(0, 0.43, 0, 1.62, 0.07, 0.76, 0x7a5230);
          [-1, 1].forEach((s) => { Wb(0, 0.6, s * 0.36, 1.62, 0.28, 0.05, 0x5e3d1f); Wb(s * 0.79, 0.6, 0, 0.05, 0.28, 0.76, 0x5e3d1f); Wb(0, 0.76, s * 0.36, 1.66, 0.04, 0.08, 0x4a3018); });
          [-0.5, 0.5].forEach((a) => {
            Wb(a, 0.27, 0, 0.08, 0.08, 1, 0x3a2614); // ось
            [-1, 1].forEach((s) => { // колесо: обод, ступица, спицы крестом
              const [px, pz] = Wp(a, s * 0.47), [hx, hz] = Wp(a, s * 0.51);
              plog(B, px, 0.27, pz, 0.07, 0.27, lx ? 1 : 0, C3(0x33221a, sh), C3(0x7a5a38, sh), 16);
              plog(B, hx, 0.27, hz, 0.05, 0.07, lx ? 1 : 0, C3(0x2a1c12, sh), C3(0x2a1c12, sh), 8);
              Wb(a, 0.27, s * 0.512, 0.46, 0.04, 0.012, 0x3a2614); Wb(a, 0.27, s * 0.512, 0.04, 0.46, 0.012, 0x3a2614);
            });
          });
          Wb(1.2, 0.34, 0, 0.82, 0.05, 0.07, 0x4a3018); // дышло
          // Груз: бочки с обручами, мешки, ящик
          [[-0.5, 0.17], [-0.5, -0.17]].forEach(([a, b]) => { const [px, pz] = Wp(a, b); plog(B, px, 0.66, pz, 0.38, 0.15, 2, C3(0x7a5230, sh), C3(0x94683a, sh), 12); [0.56, 0.76].forEach((yy) => plog(B, px, yy, pz, 0.03, 0.157, 2, C3(0x2e2a26, sh), C3(0x2e2a26, sh), 12)); });
          Wb(0.02, 0.55, 0.14, 0.36, 0.17, 0.26, 0xb8a070); Wb(0.04, 0.69, 0.12, 0.3, 0.13, 0.22, 0xa8935f); Wb(0.0, 0.54, -0.17, 0.32, 0.15, 0.24, 0xc4ad7a);
          Wb(0.5, 0.63, 0, 0.38, 0.33, 0.42, 0x8a5a2b); Wb(0.5, 0.8, 0, 0.42, 0.03, 0.46, 0x5e3d1f); [-0.2, 0.2].forEach((b) => Wb(0.5, 0.63, b, 0.4, 0.34, 0.035, 0x5e3d1f));
        } else comp.forEach(([cx, cy]) => { pbox(B, cx + 0.42, 0.26, cy + 0.5, 0.52, 0.52, 0.52, C3(0x8a5a2b, sh)); pbox(B, cx + 0.72, 0.16, cy + 0.3, 0.32, 0.32, 0.32, C3(0x7a4c26, sh)); });
      } else if (one === 'bed' || (!one && BEDS.includes(kind) && comp.length <= 2)) {
        comp.forEach(([cx, cy]) => { // кровать: изголовьем к стене
          const r = wallSide(cx, cy), P = part(cx, cy, r < 0 ? 0 : r, sh, gapW(cx, cy, r));
          P(0, 0.14, 0, 0.84, 0.2, 0.94, 0x5e3d1f); P(0, 0.29, 0.02, 0.76, 0.1, 0.84, 0xd9cfb8);
          P(0, 0.345, 0.18, 0.78, 0.03, 0.52, BLANKETS[Math.floor(rnd(cx, cy, 62) * 5)]); P(0, 0.37, -0.28, 0.5, 0.07, 0.2, 0xf0ebe0); P(0, 0.33, -0.45, 0.84, 0.56, 0.06, 0x4a3018);
        });
      } else if (!one && SHELVES.includes(kind)) {
        comp.forEach(([cx, cy]) => { // полки с книгами и свитками у стены
          const r = wallSide(cx, cy), P = part(cx, cy, r < 0 ? 0 : r, sh, gapW(cx, cy, r));
          P(0, 0.5, -0.26, 0.96, 1, 0.42, 0x4a3018);
          [0.2, 0.5, 0.8].forEach((py, row) => { for (let i = 0; i < 5; i++) { const bh = 0.15 + rnd(cx * 5 + i, cy + row, 63) * 0.08; P(-0.36 + i * 0.18, py - 0.11 + bh / 2, -0.04, 0.14, bh, 0.05, BOOKS[Math.floor(rnd(cx + i, cy * 3 + row, 64) * 6)]); } P(0, py - 0.125, -0.04, 0.9, 0.025, 0.06, 0x6b4826); });
        });
      } else if (one === 'counter' || (!one && ((rect && Math.min(w, h) === 1 && comp.length >= 3 && nearKind(x0, y0, x0 + w - 1, y0 + h - 1, DESKS)) || !rect))) {
        comp.forEach(([cx, cy]) => { // стойка: сплошной прилавок, клетки сливаются
          const n = D4.map(([dx, dy]) => (comp.some(([a, b]) => a === cx + dx && b === cy + dy) ? 0 : 1)), k = S.shade(`${cx}_${cy}`), s1 = k >= 0 ? k : sh;
          const bx0 = cx + 0.15 * n[3], bx1 = cx + 1 - 0.15 * n[1], bz0 = cy + 0.15 * n[0], bz1 = cy + 1 - 0.15 * n[2];
          pbox(B, (bx0 + bx1) / 2, 0.25, (bz0 + bz1) / 2, bx1 - bx0, 0.5, bz1 - bz0, C3(0x5a3a1c, s1));
          pbox(B, (bx0 + bx1) / 2, 0.53, (bz0 + bz1) / 2, bx1 - bx0 + 0.14 * (n[3] + n[1]), 0.06, bz1 - bz0 + 0.14 * (n[0] + n[2]), C3(0x8a5a2e, s1));
          things(cx, cy, 1, 1, 0.56, s1, rnd(cx, cy, 65) < 0.6 ? 1 : 2);
          // Табуреты — со стороны посетителей (не за стойкой)
          D4.forEach(([dx, dy], d) => {
            const nx = cx + dx, ny = cy + dy, nr = roomAt(nx, ny);
            if (!n[d] || !open(nx, ny) || (nr && DESKS.includes(nr.kind)) || rnd(nx, ny, 67 + d) < 0.45) return;
            const P = part(nx, ny, (d + 2) % 4, S.shade(`${nx}_${ny}`));
            P(0, 0.33, -0.3, 0.24, 0.045, 0.24, 0x7a4c26); P(0, 0.16, -0.3, 0.07, 0.32, 0.07, 0x4a3018); P(0, 0.02, -0.3, 0.2, 0.03, 0.2, 0x4a3018);
          });
        });
      } else { // стол: столешница на ножках, на ней посуда
        pbox(B, x0 + w / 2, 0.43, y0 + h / 2, w - 0.16, 0.06, h - 0.16, C3(wood, sh));
        [[0.17, 0.17], [w - 0.17, 0.17], [0.17, h - 0.17], [w - 0.17, h - 0.17]].forEach(([dx, dz]) => pbox(B, x0 + dx, 0.2, y0 + dz, 0.08, 0.4, 0.08, C3(wood, sh * 0.7)));
        things(x0, y0, w, h, 0.46, sh, Math.round(w * h * (0.8 + rnd(x0, y0, 66) * 1.4)));
        if (one === 'desk') { pbox(B, x0 + w / 2 - 0.15, 0.5, y0 + h / 2, 0.22, 0.08, 0.16, C3(BOOKS[Math.floor(rnd(x0, y0, 69) * 6)], sh)); pbox(B, x0 + w / 2 + 0.16, 0.465, y0 + h / 2 + 0.08, 0.2, 0.012, 0.26, C3(0xefe4c4, sh)); pbox(B, x0 + w / 2 + 0.2, 0.5, y0 + h / 2 - 0.2, 0.06, 0.08, 0.06, C3(0x1a1a20, sh)); } // книги, бумаги, чернильница
        // Стулья вокруг стола: стоят у края соседней свободной клетки, спинкой наружу
        comp.forEach(([cx, cy]) => D4.forEach(([dx, dy], d) => {
          const nx = cx + dx, ny = cy + dy;
          if (!open(nx, ny) || rnd(nx, ny, 68 + d) < 0.25) return;
          const P = part(nx, ny, (d + 2) % 4, S.shade(`${nx}_${ny}`)), cw = wood, z = -0.33;
          P(0, 0.25, z, 0.27, 0.04, 0.27, cw);
          [[-0.11, -0.11], [0.11, -0.11], [-0.11, 0.11], [0.11, 0.11]].forEach(([a, b]) => P(a, 0.115, z + b, 0.04, 0.23, 0.04, cw, 0.7));
          P(0, 0.44, z + 0.12, 0.27, 0.34, 0.035, cw, 0.85);
        }));
      }
    });
    if (B.pos.length) furnMesh = meshOf(B, woodMat);
    if (B2.pos.length) masonMesh = meshOf(B2, masonMat);
    if (B3.pos.length) clothMesh = meshOf(B3, clothMat);
    if (B4.pos.length) barkMesh = meshOf(B4, logMat);
    if (B5.pos.length) roofMesh = meshOf(B5, roofMat);
  }
  const doorGeo = box(0.96, 0.84, 0.1), lockGeo = box(0.12, 0.14, 0.14), jambGeo = box(0.09, 0.9, 0.2);
  const doorTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), R = mulberry(41);
    for (let i = 0; i < 5; i++) {
      const x = i * 25.6; g.fillStyle = `hsl(${24 + R() * 8},${36 + R() * 10}%,${22 + R() * 8}%)`; g.fillRect(x, 0, 25.6, 128);
      g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 1; for (let k = 0; k < 5; k++) { const gx = x + 3 + R() * 20; g.beginPath(); g.moveTo(gx, R() * 30); g.lineTo(gx + (R() - 0.5) * 3, 128 - R() * 30); g.stroke(); }
      g.fillStyle = 'rgba(0,0,0,.65)'; g.fillRect(x, 0, 1.6, 128); g.fillStyle = 'rgba(255,225,180,.1)'; g.fillRect(x + 1.6, 0, 1.2, 128);
    }
    [20, 94].forEach((y) => { g.fillStyle = '#2b2724'; g.fillRect(0, y, 128, 13); g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(0, y, 128, 1.5); g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(0, y + 13, 128, 2); for (let x = 9; x < 128; x += 22) { g.fillStyle = '#77716a'; g.beginPath(); g.arc(x, y + 6.5, 2.6, 0, 6.283); g.fill(); } });
    g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 4; g.beginPath(); g.arc(101, 66, 8, 0, 6.283); g.stroke(); g.strokeStyle = '#9a9388'; g.lineWidth = 2.6; g.beginPath(); g.arc(100, 64, 8, 0, 6.283); g.stroke();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const doorMats = {}, doorMat = (sh) => (doorMats[sh] = doorMats[sh] || new THREE.MeshStandardMaterial({ map: doorTex, bumpMap: doorTex, bumpScale: 2.5, roughness: 0.8, color: new THREE.Color(sh, sh, sh) }));
  const jambMats = {}, jambMat = (sh) => (jambMats[sh] = jambMats[sh] || new THREE.MeshStandardMaterial({ map: noise, roughness: 0.9, color: new THREE.Color(0x5a4a3c).multiplyScalar(sh) }));
  function buildDoors() {
    const sig = JSON.stringify(S.doors) + Object.keys(S.doors).map((k) => S.shade(k)).join('') + mapRev;
    if (sig === doorSig) return; doorSig = sig;
    doorBox.clear();
    Object.entries(S.doors).forEach(([k, d]) => {
      const sh = S.shade(k); if (sh < 0 || !d) return;
      const [x, y] = k.split('_').map(Number), solid = (a, b) => S.map[`${a}_${b}`] === 'wall';
      const alongX = (solid(x - 1, y) || solid(x + 1, y)) || !(solid(x, y - 1) || solid(x, y + 1));
      const g = new THREE.Group(); g.position.set(x + 0.5, 0, y + 0.5); g.rotation.y = alongX ? 0 : Math.PI / 2;
      const add = (geo, mat, px, py, pz) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
      // Косяки по сторонам проёма; открытая створка стоит вдоль косяка
      add(jambGeo, jambMat(sh), -0.46, 0.45, 0); add(jambGeo, jambMat(sh), 0.46, 0.45, 0);
      const leaf = add(doorGeo, doorMat(sh), 0, 0.42, 0);
      if (d.o) { leaf.rotation.y = Math.PI / 2; leaf.position.set(-0.36, 0.42, 0.4); leaf.scale.x = 0.9; }
      else if (d.l) add(lockGeo, goldMat, 0.3, 0.42, 0);
      doorBox.add(g);
    });
  }
  // Сундуки (закрытый и открытый) и брошенные вещи (мешок в углу клетки)
  const lootBox = new THREE.Group(); scene.add(lootBox); let lootSig = '';
  // Сундук: дощатый короб на цоколе, выпуклая крышка на петлях, железные полосы, замок; в открытом — золото
  const chestG = box(0.62, 0.28, 0.4), trimG = box(0.66, 0.05, 0.44), bandG = box(0.06, 0.29, 0.415), lidRimG = box(0.64, 0.035, 0.42), lockG = box(0.1, 0.13, 0.035), coinG = box(0.52, 0.03, 0.3), sackG = new THREE.SphereGeometry(0.15, 10, 8);
  const lidG = new THREE.CylinderGeometry(0.2, 0.2, 0.62, 16, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), lidBandG = new THREE.CylinderGeometry(0.208, 0.208, 0.06, 16, 1, false, 0, Math.PI).rotateZ(Math.PI / 2);
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xd4a64a, metalness: 0.85, roughness: 0.35 });
  function buildLoot() {
    const all = [...S.chests.map((c) => ({ ...c, chest: 1 })), ...S.drops], sig = all.map((c) => `${c.x}_${c.y}${c.chest ? (c.o ? 'o' : c.l ? 'l' : 'c') : 'd'}${S.shade(`${c.x}_${c.y}`)}`).join(',');
    if (sig === lootSig) return; lootSig = sig;
    lootBox.children.slice().forEach((g) => { lootBox.remove(g); g.traverse((o) => { if (o.userData.own) o.material.dispose(); }); });
    all.forEach((c) => {
      const sh = S.shade(`${c.x}_${c.y}`); if (sh < 0) return;
      const g = new THREE.Group(), wood = new THREE.MeshStandardMaterial({ map: c.chest ? woodTex : null, color: new THREE.Color(c.chest ? 0x9a6a38 : 0x8a6a3c).multiplyScalar(sh), roughness: 0.82 });
      const add = (geo, mat, x, y, z, own) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; m.userData.own = !!own; g.add(m); return m; };
      if (c.chest) {
        g.position.set(c.x + 0.5, 0, c.y + 0.5);
        add(trimG, jambMat(sh), 0, 0.025, 0); add(chestG, wood, 0, 0.19, 0, 1); [-0.2, 0.2].forEach((bx) => add(bandG, ironMat, bx, 0.19, 0));
        const lid = new THREE.Group(); lid.position.set(0, 0.33, -0.2); g.add(lid); // петли — по задней кромке
        const addL = (geo, mat, x, y) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, 0.2); m.castShadow = m.receiveShadow = true; lid.add(m); };
        addL(lidRimG, wood, 0, 0.0175); addL(lidG, wood, 0, 0.035); [-0.2, 0.2].forEach((bx) => addL(lidBandG, ironMat, bx, 0.035));
        if (c.o) { lid.rotation.x = -1.3; add(coinG, goldMat, 0, 0.3, 0); } else add(lockG, c.l ? goldMat : ironMat, 0, 0.3, 0.205).scale.setScalar(c.l ? 1 : 0.6); // запертый — с навесным замком, незапертый — с защёлкой
      } else { g.position.set(c.x + 0.76, 0, c.y + 0.78); add(sackG, wood, 0, 0.11, 0, 1).scale.set(1, 0.8, 1); add(new THREE.SphereGeometry(0.05, 8, 6), wood, 0, 0.25, 0); }
      lootBox.add(g);
    });
  }
  // ---------- Свет: факелы на поле и свет в руках ----------
  const glowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,240,200,1)'); gr.addColorStop(0.3, 'rgba(255,160,60,.7)'); gr.addColorStop(1, 'rgba(255,90,20,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
  })();
  const stickGeo = new THREE.CylinderGeometry(0.022, 0.03, 0.34, 6), cupGeo = new THREE.CylinderGeometry(0.055, 0.03, 0.07, 8), plateGeo = box(0.13, 0.2, 0.05);
  const postGeo = new THREE.CylinderGeometry(0.03, 0.045, 0.75, 6), footGeo = new THREE.CylinderGeometry(0.13, 0.16, 0.05, 8);
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.5, metalness: 0.8 }), stickMat = new THREE.MeshStandardMaterial({ color: 0x4a3220, roughness: 0.9 });
  // Пламя: язычок (широкий снизу, острый сверху) и слабый ореол вокруг — факел, а не фонарь
  const tongueTex = (() => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 96; const g = c.getContext('2d');
    const shape = (w, h, col, blur) => { g.filter = `blur(${blur}px)`; g.fillStyle = col; g.beginPath(); g.moveTo(32, 88 - h); g.bezierCurveTo(32 + w * 0.8, 88 - h * 0.5, 32 + w, 88 - h * 0.12, 32, 88); g.bezierCurveTo(32 - w, 88 - h * 0.12, 32 - w * 0.8, 88 - h * 0.5, 32, 88 - h); g.fill(); };
    shape(22, 80, 'rgba(255,96,20,.8)', 4); shape(15, 58, 'rgba(255,170,50,.95)', 2.5); shape(8, 32, 'rgba(255,240,190,1)', 1.5);
    return new THREE.CanvasTexture(c);
  })();
  const flameMat = new THREE.SpriteMaterial({ map: tongueTex, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const coreMat = new THREE.SpriteMaterial({ map: glowTex, color: 0xff8a3a, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  // Огонёк того, что существо несёт: язычок пламени у факела и свечи, светящийся шарик у магического света
  function handGlow(L, T, fl) {
    if (!L.userData.spr) {
      const f = new THREE.Sprite(flameMat); f.center.set(0.5, 0.08);
      const o = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true }));
      L.userData.spr = [f, o]; scene.add(f, o);
    }
    const [f, o] = L.userData.spr;
    f.visible = !!T && fl > 0.5; o.visible = !!T;
    if (!T) return;
    const k = Math.sin(time * 11 + L.userData.seed) * Math.sin(time * 7.3 + L.userData.seed);
    f.position.copy(L.position).y -= 0.06; f.scale.set(0.12 * (1 - 0.1 * k), 0.2 * (1 + 0.16 * k), 1);
    o.position.copy(L.position); o.material.color.copy(L.color); o.material.opacity = fl > 0.5 ? 0.35 : 0.85; const r = fl > 0.5 ? 0.42 : 0.3 + 0.03 * Math.sin(time * 3); o.scale.set(r, r, 1);
  }
  function buildLamps() {
    const wall = (x, y) => S.map[`${x}_${y}`] === 'wall', inb = (x, y) => x >= 0 && y >= 0 && x < S.w && y < S.h;
    // Где висит каждый источник: у стены — на держателе (сначала дальняя от камеры стена), иначе — на стойке посреди клетки
    S.lights.forEach((L) => {
      L.px = L.x; L.pz = L.y; L.py = 0.85; L.dir = null; L.hang = 0;
      if (!L.fix) return;
      let cx = Math.floor(L.x), cy = Math.floor(L.y), dir = null;
      // Фонарь под навесом лавки и свечи напольного подсвечника — без своей стойки
      const pr = S.props[`${cx}_${cy}`] || '';
      if (S.map[`${cx}_${cy}`] === 'furn' && (pr === 'candelabra' || pr.startsWith('stall'))) { L.hang = pr === 'candelabra' ? 1.03 : 1.07; L.py = L.hang; return; }
      if (wall(cx, cy)) { const o = [[0, 1], [1, 0], [-1, 0], [0, -1]].find(([dx, dy]) => inb(cx + dx, cy + dy) && !wall(cx + dx, cy + dy)); if (o) { dir = [-o[0], -o[1]]; cx += o[0]; cy += o[1]; } }
      else dir = [[0, -1], [-1, 0], [1, 0], [0, 1]].find(([dx, dy]) => wall(cx + dx, cy + dy)) || null;
      const fire = fires.find((f) => Math.abs(f.x - L.x) <= 1.6 && Math.abs(f.y - L.y) <= 1.6);
      if (fire) { L.fire = 1; L.px = fire.x; L.pz = fire.y; L.py = 0.55; }
      else if (dir) { const far = thin.has(`${cx + dir[0]}_${cy + dir[1]}`) ? 0.55 : 0.22; L.dir = dir; L.cx = cx; L.cy = cy; L.px = cx + 0.5 + dir[0] * far; L.pz = cy + 0.5 + dir[1] * far; L.py = 0.92; L.far = far; } else L.py = 0.98;
    });
    const sig = JSON.stringify(S.lights) + S.amb;
    if (sig !== lampSig) {
      lampSig = sig; lampBox.clear();
      const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); lampBox.add(m); return m; };
      const flame = (x, y, z, k = 1, bare = false) => { const a = new THREE.Sprite(flameMat); a.center.set(0.5, 0.08); a.position.set(x, y - 0.07, z); a.userData.flame = [0.17 * k, 0.27 * k]; lampBox.add(a); if (bare) return; const b = new THREE.Sprite(coreMat); b.position.set(x, y, z); b.userData.flame = [0.42 * k, 0.42 * k]; lampBox.add(b); };
      // Сам светильник в невидимой клетке не рисуем — только его свет на видимых
      S.lights.filter((L) => L.fix && !L.hid).forEach((L) => {
        if (L.hang) flame(L.x, L.hang, L.y, 0.6);
        else if (L.fire) { flame(L.px, 0.2, L.pz, 1.6, true); flame(L.px + 0.09, 0.17, L.pz - 0.06, 1.05, true); flame(L.px - 0.1, 0.17, L.pz + 0.05, 0.9, true); }
        else if (L.dir) {
          const [dx, dy] = L.dir, off = thin.has(`${L.cx + dx}_${L.cy + dy}`) ? 1 - THIN : 0.5, wx = L.cx + 0.5 + dx * off, wz = L.cy + 0.5 + dy * off;
          add(plateGeo, ironMat, wx - dx * 0.03, 0.58, wz - dy * 0.03).rotation.y = dx ? Math.PI / 2 : 0;
          const st = add(stickGeo, stickMat, wx - dx * 0.11, 0.66, wz - dy * 0.11); st.rotation.set(-dy * 0.5, 0, dx * 0.5);
          add(cupGeo, ironMat, wx - dx * 0.19, 0.81, wz - dy * 0.19).rotation.set(-dy * 0.5, 0, dx * 0.5);
          flame(wx - dx * 0.21, 0.92, wz - dy * 0.21);
        } else {
          add(footGeo, ironMat, L.x, 0.025, L.y); add(postGeo, stickMat, L.x, 0.4, L.y).castShadow = true; add(cupGeo, ironMat, L.x, 0.8, L.y).scale.setScalar(1.5);
          flame(L.x, 0.95, L.y);
        }
      });
    }
    // Настоящих источников — не больше восьми, ближайшие к центру экрана; свет в руках существ — первым:
    // он берёт место с тенями, и стены отбрасывают тень от факела идущего героя
    // Живых источников (мерцают, дают тени от фигурок) — только с тенями: три ближайших на компьютере; остальной свет,
    // лава и стена огня — в карте света (она не просачивается сквозь стены)
    const dist = (a) => Math.hypot(a.x - cur.x, a.y - cur.z), REAL = fine ? 3 : 0;
    const near = S.lights.filter((s) => !s.fw && !s.big).sort((a, b) => (b.id ? 1 : 0) - (a.id ? 1 : 0) || dist(a) - dist(b));
    const power = S.amb === 'bright' ? 0.35 : 1;
    S.lights.forEach((s) => { s.real = 0; });
    LAMPS.forEach((L, i) => {
      const s = i < REAL ? near[i] : null;
      if (!s) { L.intensity = 0; L.userData.base = 0; L.userData.tok = null; return; }
      s.real = 1;
      L.position.set(s.px, s.py, s.pz); L.distance = Math.max(3, s.r * (s.big ? 1.1 : 1.25)); L.decay = s.big ? 1.1 : 1.6;
      L.userData.base = s.lava ? 5 * Math.max(power, 0.6) : s.big ? 9 * power : s.id ? (s.fl ? 5.5 : 4.5) * power : (s.fire ? 4.2 : 6.5) * power;
      L.color.set(s.lava ? 0xff4a14 : s.c || 0xff9a4a); L.userData.seed = s.x * 7 + s.y * 13; L.userData.fl = s.fl ?? 1; L.userData.tok = s.id || null; L.userData.hand = !!s.hand; L.intensity = L.userData.base;
    });
    LM.dirty = true;
  }

  // ---------- Карта света: расчёт ----------
  // Каждый источник — свой вклад (кэш по месту и радиусу): свет до b яркий и почти ровный, дальше плавно гаснет к r;
  // точка освещена, если луч от источника до неё не проходит сквозь стену, закрытую дверь, непрозрачную стену заклинания
  const LMK = 3, LM = { w: 0, h: 0, occ: null, occSig: '', cache: new Map(), sum: null, data: null, tex: null, dirty: true, t: 0, moved: new Map() };
  const lmCol = new THREE.Color();
  function lmOcc() {
    const sig = `${S.w}x${S.h}|${(S.lblock || []).join(',')}`;
    if (sig === LM.occSig) return;
    LM.occSig = sig; LM.cache.clear();
    const occ = new Uint8Array(S.w * S.h);
    (S.lblock || []).forEach((k) => { const [x, y] = k.split('_').map(Number); if (x >= 0 && y >= 0 && x < S.w && y < S.h) occ[y * S.w + x] = 1; });
    LM.occ = occ;
  }
  function lmSrc(x, z, B, R) {
    const key = `${x.toFixed(2)}|${z.toFixed(2)}|${B.toFixed(2)}|${R.toFixed(2)}`;
    let C = LM.cache.get(key); if (C) { C.used = 1; return C; }
    const K = LMK, sw = S.w, occ = LM.occ, scx = Math.floor(x), scz = Math.floor(z);
    const x0 = Math.max(0, Math.floor((x - R) * K)), x1 = Math.min(S.w * K - 1, Math.ceil((x + R) * K)), z0 = Math.max(0, Math.floor((z - R) * K)), z1 = Math.min(S.h * K - 1, Math.ceil((z + R) * K));
    const cw = Math.max(0, x1 - x0 + 1), ch = Math.max(0, z1 - z0 + 1), v = new Float32Array(cw * ch), b = Math.min(B, R);
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
      const tx = (x0 + i + 0.5) / K, tz = (z0 + j + 0.5) / K, dx = tx - x, dz = tz - z, d = Math.hypot(dx, dz);
      if (d > R) continue;
      const cx = Math.floor(tx), cz = Math.floor(tz);
      if (occ[cz * sw + cx] && !(cx === scx && cz === scz)) continue; // внутри стены темно (у её подножия — мягкая тень)
      const n = Math.ceil(d * 2.5); let ok = true;
      for (let k = 1; k < n; k++) {
        const qx = Math.floor(x + (dx * k) / n), qz = Math.floor(z + (dz * k) / n);
        if ((qx === scx && qz === scz) || (qx === cx && qz === cz)) continue;
        if (occ[qz * sw + qx]) { ok = false; break; }
      }
      if (!ok) continue;
      // Спад как у живого огня: у источника ярко, к краю яркого света — около трети, к краю тусклого — плавно в ноль
      const u = d / R, s = (1 - u) ** 1.7 * (1 + 0.6 * Math.max(0, 1 - d / Math.max(b, 0.01)));
      v[j * cw + i] = s;
    }
    C = { x0, z0, cw, ch, v, used: 1 }; LM.cache.set(key, C); return C;
  }
  // Что идёт в карту: источники без живой лампы (и всё — на телефонах), стена огня, лава; свет в руках — с места фигурки
  function lmSources() {
    const out = [];
    if (S.bg) return out;
    S.lights.forEach((s) => {
      if (s.real || (s.fw && (Math.floor(s.x) + Math.floor(s.y)) % 2)) return; // стена огня: соседние клетки светят одинаково — хватит каждой второй
      const T = s.id && toks.get(s.id), x = T ? T.pos.x : s.px ?? s.x, z = T ? T.pos.z : s.pz ?? s.y;
      out.push({ x, z, b: s.b ?? s.r / 2, r: s.r, c: s.c || '#ff9a4a', k: s.fw ? 0.42 : s.big ? 1.5 : 1, id: s.id });
    });
    lavaGlow.forEach((g) => out.push({ x: g.x, z: g.y, b: 0.6, r: 3, c: '#ff4a14', k: 0.7 }));
    return out;
  }
  function lmBuild() {
    if (!S || !S.w) return;
    lmOcc();
    const W = S.w * LMK, H = S.h * LMK;
    if (!LM.tex || LM.w !== W || LM.h !== H) {
      LM.w = W; LM.h = H; LM.sum = new Float32Array(W * H * 3); LM.data = new Uint16Array(W * H * 4);
      LM.dacc = new Float32Array(W * H * 3); LM.ddata = new Uint16Array(W * H * 4);
      if (LM.tex) { LM.tex.dispose(); LM.dtex.dispose(); }
      const mk = (d) => { const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat, THREE.HalfFloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t; };
      LM.tex = mk(LM.data); LM.dtex = mk(LM.ddata);
      LMU.uLM.value = LM.tex; LMU.uLMd.value = LM.dtex;
    }
    LMU.uLMinv.value.set(1 / S.w, 1 / S.h);
    // dacc — откуда в точку приходит свет: сумма (смещение к источнику × сила) и сумма сил — для бликов на металле, воде, камне
    const sum = LM.sum, dacc = LM.dacc; sum.fill(0); dacc.fill(0);
    LM.cache.forEach((C) => { C.used = 0; });
    LM.moved.clear();
    lmSources().forEach((s) => {
      const C = lmSrc(s.x, s.z, s.b, s.r); lmCol.set(s.c); const r = lmCol.r * s.k, g = lmCol.g * s.k, b = lmCol.b * s.k;
      if (s.id) LM.moved.set(s.id, [s.x, s.z]);
      for (let j = 0; j < C.ch; j++) for (let i = 0; i < C.cw; i++) {
        const f = C.v[j * C.cw + i]; if (!f) continue;
        const p = ((C.z0 + j) * W + C.x0 + i) * 3; sum[p] += r * f; sum[p + 1] += g * f; sum[p + 2] += b * f;
        const w = f * f * (r + g + b); dacc[p] += (s.x - (C.x0 + i + 0.5) / LMK) * w; dacc[p + 1] += (s.z - (C.z0 + j + 0.5) / LMK) * w; dacc[p + 2] += w;
      }
    });
    LM.cache.forEach((C, k) => { if (!C.used) LM.cache.delete(k); });
    // Мягкий предел: где светит много источников разом (длинная стена огня, зал с факелами), свет растёт всё медленнее, без пересвета
    const H16 = THREE.DataUtils.toHalfFloat, one = H16(1), sat = (v) => 2.2 * (1 - Math.exp(-v / 2.2));
    for (let i = 0, n = W * H; i < n; i++) {
      LM.data[i * 4] = H16(sat(sum[i * 3])); LM.data[i * 4 + 1] = H16(sat(sum[i * 3 + 1])); LM.data[i * 4 + 2] = H16(sat(sum[i * 3 + 2])); LM.data[i * 4 + 3] = one;
      const w = dacc[i * 3 + 2]; LM.ddata[i * 4] = H16(w ? dacc[i * 3] / w : 0); LM.ddata[i * 4 + 1] = H16(w ? dacc[i * 3 + 1] / w : 0); LM.ddata[i * 4 + 2] = 0; LM.ddata[i * 4 + 3] = one;
    }
    LM.tex.needsUpdate = true; LM.dtex.needsUpdate = true; LM.dirty = false;
  }
  // Каждый кадр: свет в руках без живой лампы сдвинулся — пересчитать (не чаще 8 раз в секунду); сила — по общему свету
  function lmStep(dt) {
    LMU.uLMCam.value.copy(camera.matrixWorld);
    if (!S || !S.lights) return;
    LM.t -= dt;
    if (!LM.dirty) for (const [id, p] of LM.moved) { const T = toks.get(id); if (T && Math.hypot(T.pos.x - p[0], T.pos.z - p[1]) > 0.12) { LM.dirty = true; break; } }
    if (LM.dirty && LM.t <= 0) { LM.t = 0.12; lmBuild(); }
    const base = S.amb === 'bright' ? 0.3 : S.amb === 'dim' ? 0.75 : 1;
    LMU.uLMk.value = LM.tex ? base * 4.5 * (1 + 0.035 * Math.sin(time * 9.1) * Math.sin(time * 5.7)) : 0;
  }
  function pull() {
    stale = false; S = api.state();
    S.shade = () => 1; // видимость теперь в шейдере (VIS): строим всё целиком и одинаково, туман войны сборку не меняет
    [groundMesh, ...Object.values(layers).map((L) => L.mesh)].forEach((m) => { m.scale.set(S.w, 1, S.h); m.position.x = S.w / 2; m.position.z = S.h / 2; });
    terr.mesh.material = S.bg ? terrLit : terrMarks; terr.mesh.position.y = S.bg ? 0 : 0.004; groundMesh.visible = !S.bg;
    // Камень подземелий — влажный, чуть глаже: от факелов и огня на плитах мягкие блики (в затопленных руинах — сильнее)
    const wet = DUNG.includes(S.tpl) || (!S.sky && ['', 'stone'].includes(S.ground || '') && S.amb === 'dark');
    groundMesh.material.roughness = S.tpl === 'dungeon' && S.v === 'flooded' ? 0.42 : wet ? 0.58 : 0.9;
    if (S.bg) Object.values(liquids).forEach((L) => { if (L.mesh) L.mesh.visible = false; }); else paintGround();
    buildWalls();
    slab.scale.set(S.w + 0.7, 1, S.h + 0.7); slab.position.x = S.w / 2; slab.position.z = S.h / 2;
    const a = AMB[S.amb] || AMB.bright;
    hemi.intensity = a.hemi; sun.intensity = a.sun; sun.color.set(a.col); hemi.color.set(0xaab6d0);
    sky(S.sky ? S.hour : null, a); setWeather(S.weather || '');
    // Мастеру видно всё: в темноте и сумерках общий свет поднят до различимого (свет ламп по-прежнему виден поверх)
    if (S.dm && S.amb !== 'bright') { hemi.intensity = Math.max(hemi.intensity, 1.05); sun.intensity = Math.max(sun.intensity, 0.9); }
    SMOKE.dim = S.amb === 'bright' ? 1 : S.amb === 'dim' ? 0.75 : 0.5; // дым не светится в темноте
    if (planRev !== mapRev) { planRev = mapRev; classify(); }
    buildRocks(); buildFurn(); buildProps(); buildDoors(); buildLoot(); buildLamps();
  }

  // ---------- Время суток и погода ----------
  // Солнце идёт с востока (утро, справа) на запад (вечер): низкое — длинные тёплые тени, в полдень — белый свет сверху;
  // ночью вместо солнца холодная луна. Без часов кампании — прежний свет сверху-слева.
  const sunDir = new THREE.Vector3(-0.5, 1.1, 0.45), warm = new THREE.Color(0xffa860), noon = new THREE.Color(0xfff1dc), moon = new THREE.Color(0x8fa8ff);
  let flash = 0;
  function sky(hour, a) {
    if (hour == null) { sunDir.set(-0.5, 1.1, 0.45); return; }
    const day = hour >= 6 && hour <= 18.5;
    if (day) {
      const f = Math.min(1, Math.max(0, (hour - 6) / 12)), el = Math.max(0.12, Math.sin(Math.PI * f));
      sunDir.set(Math.cos(Math.PI * f) * 1.2, 0.25 + el * 1.1, 0.35);
      sun.color.copy(warm).lerp(noon, Math.min(1, el * 1.6)); sun.intensity = a.sun * (0.55 + 0.45 * el);
      hemi.color.set(0xaab6d0).lerp(new THREE.Color(0xd99a70), 1 - Math.min(1, el * 1.8));
    } else {
      sunDir.set(0.35, 1.25, -0.4); sun.color.copy(moon); hemi.color.set(0x34446e);
    }
  }
  // Погода: частицы в коробке вокруг точки взгляда камеры (идут вместе с ней)
  const WX = { kind: '', mesh: null, n: 0, pos: null, vel: null, box: 26 };
  function setWeather(kind) {
    if (kind === WX.kind) return;
    WX.kind = kind;
    if (WX.mesh) { scene.remove(WX.mesh); WX.mesh.geometry.dispose(); WX.mesh.material.dispose(); WX.mesh = null; }
    scene.fog.color.set(0x0a0806); scene.background.set(0x0a0806); WX.fog = 1;
    if (!kind) return;
    const rain = kind === 'rain' || kind === 'storm', snow = kind === 'snow';
    if (kind === 'fog' || kind === 'storm') { WX.fog = kind === 'fog' ? 0.62 : 0.8; scene.fog.color.set(kind === 'fog' ? 0x4a4c50 : 0x14161c); scene.background.copy(scene.fog.color); }
    if (!rain && !snow) return;
    const n = (fine ? 1 : 0.4) * (kind === 'storm' ? 2600 : rain ? 1700 : 1400) | 0, B = WX.box, p = new Float32Array(n * (rain ? 6 : 3)), v = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const x = (Math.random() - 0.5) * B, y = Math.random() * 14, z = (Math.random() - 0.5) * B;
      v[i * 3] = rain ? 0.6 : (Math.random() - 0.5) * 0.4; v[i * 3 + 1] = rain ? -(16 + Math.random() * 6) : -(0.7 + Math.random() * 0.6); v[i * 3 + 2] = rain ? 0.2 : (Math.random() - 0.5) * 0.4;
      if (rain) p.set([x, y, z, x, y + 0.45, z], i * 6); else p.set([x, y, z], i * 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    WX.mesh = rain ? new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xaab8cc, transparent: true, opacity: kind === 'storm' ? 0.42 : 0.32, depthWrite: false, fog: false }))
      : new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 0.12, transparent: true, opacity: 0.85, depthWrite: false, fog: false }));
    WX.mesh.frustumCulled = false; WX.mesh.renderOrder = 5; WX.n = n; WX.pos = p; WX.vel = v; WX.rain = rain;
    scene.add(WX.mesh);
  }
  function wxStep(dt) {
    // Туман: даль тонет ближе
    if (WX.fog !== 1) { scene.fog.near *= WX.fog; scene.fog.far *= WX.fog; }
    // Гроза: изредка вспышка молнии — небо и земля на миг светлеют
    if (WX.kind === 'storm') {
      if (flash <= 0 && Math.random() < dt * 0.12) flash = 0.35;
      if (flash > 0) { flash -= dt; hemi.intensity += Math.max(0, Math.sin(flash * 40)) * 2.2 * dt * 30; if (flash <= 0) stale = true; }
    }
    if (!WX.mesh) return WX.kind === 'storm' && flash > 0;
    const p = WX.pos, v = WX.vel, B = WX.box / 2, k = WX.rain ? 6 : 3;
    for (let i = 0; i < WX.n; i++) {
      const o = i * k;
      let x = p[o] + v[i * 3] * dt, y = p[o + 1] + v[i * 3 + 1] * dt, z = p[o + 2] + v[i * 3 + 2] * dt;
      if (!WX.rain) { x += Math.sin(time * 1.3 + i) * dt * 0.25; }
      if (y < 0) { y += 14; x = (Math.random() - 0.5) * 2 * B; z = (Math.random() - 0.5) * 2 * B; }
      if (x > B) x -= 2 * B; else if (x < -B) x += 2 * B;
      if (z > B) z -= 2 * B; else if (z < -B) z += 2 * B;
      p[o] = x; p[o + 1] = y; p[o + 2] = z;
      if (WX.rain) { p[o + 3] = x - v[i * 3] * 0.03; p[o + 4] = y + 0.45; p[o + 5] = z - v[i * 3 + 2] * 0.03; }
    }
    WX.mesh.geometry.attributes.position.needsUpdate = true;
    return true;
  }

  // ---------- Существа ----------
  const toks = new Map(), loader = new GLTFLoader(), modelCache = {};
  const model = (file) => (modelCache[file] = modelCache[file] || new Promise((ok) => loader.load(`${MODEL_DIR}${file}.glb`, (g) => ok(g), undefined, () => ok(null))));
  // Анимации модели (клипы в .glb): idle и walk по кругу, attack и hit один раз, death — до конца и лежит
  const ONCE = { attack: 1, hit: 1, death: 1, shoot: 1, shootx: 1, cast: 1 };
  function play(T, name, fade = 0.2, at = 0) {
    const A = T.anim; if (!A || !A.acts[name] || A.cur === name && !ONCE[name]) return;
    const a = A.acts[name], prev = A.cur && A.acts[A.cur];
    a.reset(); a.time = at; a.setLoop(ONCE[name] ? THREE.LoopOnce : THREE.LoopRepeat, Infinity); a.clampWhenFinished = !!ONCE[name];
    a.enabled = true; a.setEffectiveWeight(1); a.play();
    if (prev && prev !== a) prev.crossFadeTo(a, fade, false);
    A.cur = name; kick(300);
  }
  // Что фигурка делает сама по себе: лежит, идёт или стоит
  // (между шагами при удержании клавиши фигурка может дойти на миг раньше следующего шага — походку не сбрасываем)
  const baseAnim = (T) => (T.t.dead || T.t.down ? 'death' : T.mt < 1 || performance.now() / 1000 - (T.endAt || -9) < 0.12 ? 'walk' : 'idle');
  const ringGeo = new THREE.RingGeometry(0.47, 0.54, 48); ringGeo.rotateX(-Math.PI / 2);
  const teamGeo = new THREE.RingGeometry(0.4, 0.44, 48); teamGeo.rotateX(-Math.PI / 2);
  const turnGeo = new THREE.RingGeometry(0.57, 0.62, 48); turnGeo.rotateX(-Math.PI / 2);
  const pickMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  function faceCanvas(t) {
    const c = document.createElement('canvas'); c.width = c.height = 160; const g = c.getContext('2d');
    const paint = (img) => {
      const gr = g.createRadialGradient(80, 70, 10, 80, 80, 90); gr.addColorStop(0, t.dead ? '#4a4744' : '#3a3229'); gr.addColorStop(1, '#14110e');
      g.fillStyle = gr; g.fillRect(0, 0, 160, 160);
      if (img) { const k = Math.min(img.naturalWidth, img.naturalHeight); g.drawImage(img, (img.naturalWidth - k) / 2, (img.naturalHeight - k) / 2, k, k, 0, 0, 160, 160); return; }
      const txt = t.dead ? '☠' : t.ic || (t.name || '?').trim().slice(0, 2);
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = t.dead ? '#b9b2a6' : '#f2e3bf';
      g.font = `${t.dead || t.ic ? 92 : 70}px Georgia, "Segoe UI Emoji", serif`; g.fillText(txt, 80, 88);
    };
    paint(null);
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
    if (t.img && !t.dead) {
      const im = new Image(); im.crossOrigin = 'anonymous';
      im.onload = () => { try { paint(im); tx.needsUpdate = true; kick(); } catch (e) { /* чужая картинка без разрешения — остаются буквы */ } };
      im.src = t.img;
    }
    return tx;
  }
  // Фигурка: модель по имени существа, иначе — медальон с портретом на ножке
  function buildBody(T, t) {
    const s = t.size, col = new THREE.Color(t.color), g = new THREE.Group();
    if (T.body) { T.fig.remove(T.body); T.body.traverse((o) => { if (o.userData.own) { o.material.map && o.material.map.dispose(); o.material.dispose(); o.geometry.dispose(); } }); }
    if (T.anim) { T.anim.mixer.stopAllAction(); T.anim = null; }
    T.mats = []; T.spin = false;
    const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.userData.own = true; g.add(m); T.mats.push(mat); return m; };
    if (!t.img && !t.ic && !t.look) {
      // Существо без своей модели и без картинки — объёмная фигурка-заглушка: основание, тело, голова, в приглушённый цвет
      // стороны (не плоский круг с буквами). Имя — в подписи над головой. Появится модель — заменит заглушку
      const tone = new THREE.Color(0x6a625a).lerp(col, 0.55), mat = new THREE.MeshStandardMaterial({ color: tone, roughness: 0.75, metalness: 0.05, emissive: tone.clone().multiplyScalar(0.12), emissiveIntensity: 0.55 });
      const dark = new THREE.MeshStandardMaterial({ color: tone.clone().multiplyScalar(0.55), roughness: 0.8 });
      add(new THREE.CylinderGeometry(0.3 * s, 0.34 * s, 0.07 * s, 24), dark, 0, 0.035 * s, 0);
      add(new THREE.CylinderGeometry(0.13 * s, 0.25 * s, 0.52 * s, 16), mat, 0, 0.33 * s, 0);
      add(new THREE.SphereGeometry(0.16 * s, 18, 12), mat, 0, 0.7 * s, 0);
      T.faceMat = mat; T.top = 0.86 * s;
    } else {
      const r = 0.4 * s, cy = 0.3 * s + r, face = faceCanvas(t);
      add(new THREE.CylinderGeometry(0.035 * s, 0.06 * s, 0.32 * s, 8), new THREE.MeshStandardMaterial({ color: 0x2a231c, roughness: 0.6, metalness: 0.5 }), 0, 0.15 * s, 0);
      const coin = add(new THREE.CylinderGeometry(r, r, 0.06 * s, 40), new THREE.MeshStandardMaterial({ color: col, roughness: 0.4, metalness: 0.7 }), 0, cy, 0); coin.rotation.x = Math.PI / 2;
      const fm = new THREE.MeshStandardMaterial({ map: face, roughness: 0.6, emissive: 0xffffff, emissiveMap: face, emissiveIntensity: 0.55 });
      add(new THREE.CircleGeometry(r * 0.9, 40), fm, 0, cy, 0.031 * s + 0.002);
      T.faceMat = fm; T.top = 0.3 * s + 2 * r;
      g.rotation.order = 'YXZ'; g.rotation.x = -0.2;
    }
    T.body = g; T.fig.add(g);
    if (t.look) { buildPC(T, t, g); return; }
    const hit = MODELS.find(([re]) => re.test(t.name || ''));
    const animated = (gl) => gl && gl.animations && gl.animations.length;
    if (hit) model(hit[1]).then((gl) => {
      if (!gl || T.body !== g || !toks.has(T.id)) return;
      if (t.dead && !animated(gl)) return; // мёртвым без анимации смерти — медальон с черепом
      // Рамку скинованной модели считаем по вершинам: грубая рамка геометрии у них бывает в разы меньше настоящей
      const an = animated(gl), m = an ? skinClone(gl.scene) : gl.scene.clone(true);
      m.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(m, an), k = (hit[2] * s) / (b.max.y - b.min.y);
      m.scale.setScalar(k); m.updateMatrixWorld(true); b.setFromObject(m, an); const c = b.getCenter(new THREE.Vector3());
      // Анимированные модели собраны с телом в начале координат (оружие в вытянутой руке не сдвигает их с подставки)
      if (animated(gl)) m.position.set(0, -b.min.y, 0); else m.position.set(-c.x, -b.min.y, -c.z);
      m.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; if (o.isSkinnedMesh) o.frustumCulled = false; } });
      const h = new THREE.Group(); h.add(m);
      T.fig.remove(g); T.body = h; T.fig.add(h); T.faceMat = null; T.mats = []; T.spin = true; T.top = hit[2] * s; T.pick.scale.y = T.top + 0.1;
      if (animated(gl)) {
        const mixer = new THREE.AnimationMixer(m), acts = {};
        gl.animations.forEach((clip) => { acts[clip.name] = mixer.clipAction(clip); });
        T.anim = { mixer, acts, cur: null };
        const base = baseAnim(T);
        // Уже мёртвый (или без сознания) при появлении — сразу лежит, без падения
        play(T, base, 0, base === 'death' ? acts.death.getClip().duration : Math.random() * 2);
      }
      kick();
    });
  }
  // Фигурка персонажа игрока: части сделаны в одной системе координат с телом в позе покоя,
  // поэтому голову и оружие достаточно «прицепить» к костям, сохранив их положение
  function buildPC(T, t, g) {
    const P = pcParts(t.look), s = t.size;
    // pc_anims — общие для всех фигурок движения (выстрел, заклинание), скелет тот же
    Promise.all([model(P.body), model('pc_anims'), ...P.parts.map(([n]) => model(n))]).then(([body, extra, ...gls]) => {
      if (!body || T.body !== g || !toks.has(T.id)) return;
      const m = skinClone(body.scene);
      const bone = (n) => { const k = THREE.PropertyBinding.sanitizeNodeName(n); let b = null; m.traverse((o) => { if (!b && o.isBone && o.name === k) b = o; }); return b; };
      m.updateMatrixWorld(true);
      gls.forEach((gl, i) => { const bn = P.parts[i][1];
        const b = gl && bone(bn); if (!b) return;
        const part = gl.scene.clone(true); m.add(part); part.updateMatrixWorld(true); b.attach(part);
      });
      const k = P.h * s; m.scale.set(k * P.w, k, k * P.w);
      m.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; } });
      const h = new THREE.Group(); h.add(m);
      T.fig.remove(g); T.body = h; T.fig.add(h); T.faceMat = null; T.mats = []; T.spin = true; T.top = k; T.pick.scale.y = T.top + 0.1; T.pick.position.y = (T.top + 0.1) / 2 + BASE_H;
      const mixer = new THREE.AnimationMixer(m), acts = {};
      [...body.animations, ...((extra && extra.animations) || [])].forEach((clip) => { if (!acts[clip.name]) acts[clip.name] = mixer.clipAction(clip); });
      T.shot = P.shot;
      T.anim = { mixer, acts, cur: null };
      const base = baseAnim(T);
      play(T, base, 0, base === 'death' ? acts.death.getClip().duration : Math.random() * 2);
      kick();
    });
  }
  function makeTok(id) {
    const T = { id, root: new THREE.Group(), fig: new THREE.Group(), pos: new THREE.Vector3(), from: new THREE.Vector3(), to: new THREE.Vector3(), mt: 1, dur: 0.3, hit: 0, miss: 0, yaw: 0, sig: '', lab: document.createElement('div'), lx: -1, ly: -1 };
    // Вместо подставки — тонкое кольцо цвета стороны на полу (свои, враги, нейтралы)
    T.base = new THREE.Mesh(teamGeo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.42, depthWrite: false, toneMapped: false })); T.base.position.y = 0.012;
    T.sel = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffd56a, toneMapped: false })); T.sel.position.y = 0.075;
    T.turn = new THREE.Mesh(turnGeo, new THREE.MeshBasicMaterial({ color: 0xfff1c0, transparent: true, toneMapped: false, depthWrite: false })); T.turn.position.y = 0.08;
    T.pick = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 1, 12), pickMat); T.pick.userData.tok = id;
    T.fig.position.y = BASE_H;
    T.root.add(T.base, T.sel, T.turn, T.fig, T.pick);
    T.lab.className = 't3-lab'; over.appendChild(T.lab);
    scene.add(T.root); toks.set(id, T);
    return T;
  }
  function dropTok(T) {
    if (T.aura) { T.aura.material.dispose(); T.aura = null; }
    (T.cmats || []).forEach((m) => m.dispose()); if (T.chain) T.chain.children.forEach((o) => o.material.dispose());
    scene.remove(T.root); T.lab.remove(); toks.delete(T.id); if (T.anim) T.anim.mixer.stopAllAction();
    T.root.traverse((o) => { if (o.userData.own) { o.material.map && o.material.map.dispose(); o.material.dispose(); o.geometry.dispose(); } });
    T.base.geometry.dispose(); T.base.material.dispose(); T.sel.material.dispose(); T.turn.material.dispose(); T.pick.geometry.dispose();
  }
  // Ходьба по шагу: клетка за 0,28 с (как WALK_MS в table.js), разгон с места — за десятую долю секунды
  const WALK_V = 1000 / 280, WALK_A = WALK_V / 0.1;
  let dragId = null;
  // light — сдвинулись только фигуры: карту, стены и предметы не пересобирать
  function tokens(list, drag, light) {
    const seen = new Set(); dragId = drag || null;
    list.forEach((t) => {
      seen.add(t.id);
      const fresh = !toks.has(t.id), T = fresh ? makeTok(t.id) : toks.get(t.id), s = t.size;
      // У анимированной модели смерть не пересобирает фигурку — она проигрывает падение
      const sig = `${s}|${t.color}|${t.img || ''}|${t.ic || ''}|${t.name}|${T.anim ? '' : t.dead}|${t.look ? JSON.stringify(t.look) : ''}`;
      if (sig !== T.sig) {
        T.sig = sig; T.base.scale.set(s, 1, s); T.base.material.color.set(t.color); T.sel.scale.set(s, 1, s); T.turn.scale.set(s, 1, s);
        buildBody(T, t); T.pick.scale.set(s, T.top + 0.1, s); T.pick.position.y = (T.top + 0.1) / 2 + BASE_H;
      }
      T.t = t; T.sel.visible = !!t.sel; T.turn.visible = !!t.turn;
      auraSet(T, t);
      const op = t.ghost ? 0.45 : 1;
      T.op = op; T.base.material.opacity = 0.42 * op; chainSet(T, t);
      const tx = t.x + s / 2, tz = t.y + s / 2;
      if (fresh) { T.pos.set(tx, 0, tz); T.to.copy(T.pos); T.from.copy(T.pos); } else if (t.id !== dragId && (T.to.x !== tx || T.to.z !== tz)) {
        const n = Math.max(Math.abs(T.to.x - tx), Math.abs(T.to.z - tz)), now = performance.now() / 1000, moving = T.mt < 1 || now - (T.endAt || -9) < 0.12;
        T.from.copy(T.pos); T.to.set(tx, 0, tz); T.mt = 0; T.dur = Math.min(1, 0.2 + n * 0.12);
        // Шаг на клетку — ровной походкой: следующий шаг подхватывается на ходу, без остановки и нового разгона.
        // На ходу скорость подстраивается под то, как часто приходят шаги: оставшийся путь — за время между шагами,
        // так фигурка не обгоняет шаги (иначе встаёт) и не копит отставание; реже шаги (трудная местность) — идёт медленнее
        if (n <= 1) {
          const gap = now - (T.cmdAt || -9), d = Math.max(Math.abs(tx - T.pos.x), Math.abs(tz - T.pos.z));
          if (!T.walk || !moving) T.v = 0;
          // С места — чуть медленнее: при удержании второй шаг приходит позже (×1,4 в table.js), и фигурка как раз к нему успевает
          T.vmax = !moving ? WALK_V * 0.8 : gap < 0.8 ? Math.min(WALK_V * 1.6, Math.max(WALK_V * 0.45, d / Math.max(gap, 0.06))) : WALK_V; // (свободная ходьба шлёт позицию ~10 раз в секунду)
          T.walk = true; T.cmdAt = now; T.len = T.from.distanceTo(T.to) || 1;
        } else T.walk = false;
        T.yaw = Math.atan2(tx - T.from.x, tz - T.from.z);
      }
      const html = `<div class="t3-n">${t.label}</div>${t.pct != null ? `<div class="t3-hp"><i style="width:${t.pct * 100}%;background:${t.pct > 0.5 ? '#5a9e5a' : t.pct > 0.25 ? '#d4a64a' : '#c94a3d'}"></i></div>` : ''}`;
      if (T.html !== html) { T.html = html; T.lab.innerHTML = html; }
      T.lab.className = `t3-lab ${t.cls || ''}`;
    });
    [...toks.values()].forEach((T) => { if (!seen.has(T.id)) dropTok(T); });
    if (!light) { stale = true; zoneStale = true; }
    kick(1100);
  }
  // Свободная ходьба своего персонажа: позиция ставится сразу (её считает table.js каждый кадр), фигурка идёт и смотрит по ходу
  function walkTo(id, x, y) {
    const T = toks.get(id); if (!T) return;
    const nx = x + T.t.size / 2, nz = y + T.t.size / 2, dx = nx - T.pos.x, dz = nz - T.pos.z;
    if (Math.abs(dx) + Math.abs(dz) > 1e-5) T.yaw = Math.atan2(dx, dz);
    T.pos.set(nx, 0, nz); T.to.copy(T.pos); T.from.copy(T.pos); T.mt = 1; T.walk = false; T.endAt = performance.now() / 1000; kick();
  }
  function dragTo(id, x, y) { const T = toks.get(id); if (!T) return; T.pos.set(x + T.t.size / 2, 0, y + T.t.size / 2); T.to.copy(T.pos); T.mt = 1; T.lift = 1; kick(); }
  function hit(id, miss) {
    const T = toks.get(id); if (!T) return;
    if (miss) T.miss = 0.32; else if (T.anim && T.anim.acts.hit && !T.t.dead && !T.t.down) play(T, 'hit', 0.08); else T.hit = 0.34;
    kick(500);
  }

  // ---------- Камера ----------
  const cur = { x: 0, z: 0, d: 0, h: 0, yaw: 0, pitch: PITCH, ok: false }, tan = Math.tan((FOV * Math.PI) / 360);
  function camStep(dt) {
    const v = api.view(), d = v.vh / (CELL * v.zoom) / (2 * tan), k = cur.ok ? 1 - Math.exp(-dt * 16) : 1;
    // Поворот — вокруг точки, на которую смотрит камера; к новому углу идём кратчайшей дугой
    const turn = Math.atan2(Math.sin((v.yaw || 0) - cur.yaw), Math.cos((v.yaw || 0) - cur.yaw));
    // Сильное приближение (больше 250%) — камера опускается ниже и смотрит на уровень груди, как в игре от третьего лица
    const close = Math.max(0, Math.min(1, (v.zoom - 2.5) / 5.5)), p0 = v.pitch || PITCH;
    const tilt = p0 - Math.max(0, p0 - 0.6) * close * 0.7 - cur.pitch;
    const hT = v.shoulder ? 0.75 : 0.45 * close; // из-за плеча — смотрим на уровень плеч
    cur.h += (hT - (cur.h || 0)) * (cur.ok ? 1 - Math.exp(-dt * 16) : 1);
    // Камера при слежении — за самой фигуркой, а не прыжком к клетке, куда она только идёт: персонаж плывёт ровно
    const F = v.follow && toks.get(v.follow);
    if (F) v.cx += F.pos.x - F.to.x, v.cy += F.pos.z - F.to.z;
    const moved = Math.abs(v.cx - cur.x) + Math.abs(v.cy - cur.z) + Math.abs(d - cur.d) / Math.max(1, d) + Math.abs(turn) + Math.abs(tilt) + Math.abs(hT - cur.h) > 0.002;
    cur.x += (v.cx - cur.x) * k; cur.z += (v.cy - cur.z) * k; cur.d += (d - cur.d) * k; cur.yaw += turn * k; cur.pitch += tilt * k; cur.ok = true;
    const flat = cur.d * Math.cos(cur.pitch);
    camera.position.set(cur.x + flat * Math.sin(cur.yaw), cur.h + cur.d * Math.sin(cur.pitch), cur.z + flat * Math.cos(cur.yaw)); camera.lookAt(cur.x, cur.h, cur.z);
    if (shake > 0) { const q = shake * cur.d * 0.012; camera.position.x += rr(-q, q); camera.position.y += rr(-q, q); camera.position.z += rr(-q, q); } // встряска от взрыва
    camera.far = cur.d * 4 + 100; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    seeAt(F);
    const fd = Math.max(cur.d, 9); scene.fog.near = fd * 1.15; scene.fog.far = fd * 3.4; // даль тонет в дымке (вблизи — не ближе обычного)
    const R = Math.max(10, Math.min(60, cur.d * 0.75)), sc = sun.shadow.camera;
    sun.target.position.set(cur.x, 0, cur.z); sun.position.set(cur.x + sunDir.x * R, sunDir.y * R, cur.z + sunDir.z * R);
    if (WX.mesh) WX.mesh.position.set(cur.x, 0, cur.z);
    if (sc.right !== R) { sc.left = -R; sc.right = R; sc.top = R; sc.bottom = -R; sc.near = 1; sc.far = R * 4; sc.updateProjectionMatrix(); }
    return moved;
  }
  // Круг «сквозь препятствия» — вокруг своего персонажа (за кем следит камера): по размеру фигурки на экране
  const sv = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], sbuf = new THREE.Vector2();
  function seeAt(F) {
    SEE.uSeeOn.value = F ? 1 : 0;
    SEE.uSeeCam.value.copy(camera.matrixWorld); // нужно и видимости (туману войны) — каждый кадр, даже без своего персонажа
    selfL.intensity = F && S && S.amb !== 'bright' && !S.dm ? (S.amb === 'dark' ? 1.4 : 0.8) : 0;
    if (F) selfL.position.set(F.pos.x, 1.1 + (F.t.size || 1) * 0.3, F.pos.z);
    if (!F) return;
    const top = (F.top || 1) + BASE_H, s = F.t.size || 1;
    renderer.getDrawingBufferSize(sbuf);
    const c = sv[0].set(F.pos.x, top * 0.55, F.pos.z), z = sv[1].copy(c).sub(camera.position).normalize().multiplyScalar(0.35 * s).add(c).project(camera); // и то, что вокруг самой фигуры (крона над ней): граница — за её спиной
    const head = sv[2].set(F.pos.x, top + 0.15, F.pos.z).project(camera), feet = sv[3].set(F.pos.x, 0, F.pos.z).project(camera);
    c.project(camera);
    SEE.uSeeC.value.set((c.x * 0.5 + 0.5) * sbuf.x, (c.y * 0.5 + 0.5) * sbuf.y);
    SEE.uSeeZ.value = z.z * 0.5 + 0.5;
    SEE.uSeeR.value = Math.max(70 * renderer.getPixelRatio(), 0.95 * Math.hypot((head.x - feet.x) * 0.5 * sbuf.x, (head.y - feet.y) * 0.5 * sbuf.y));
    SEE.uSeeCam.value.copy(camera.matrixWorld);
  }
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), floor =new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), v3 = new THREE.Vector3();
  function aimRay(e) { const r = canvas.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera); }
  // Точка пола под указателем — в пикселях 2D-поля
  function ground(e) { aimRay(e); const p = ray.ray.intersectPlane(floor, v3); return p ? { px: p.x * CELL, py: p.z * CELL } : { px: cur.x * CELL, py: cur.z * CELL }; }
  // Существо под указателем (фигурка выше клетки — попадание считается по ней, а не по полу)
  function pick(e) { aimRay(e); const h = ray.intersectObjects([...toks.values()].map((T) => T.pick), false)[0]; return h ? h.object.userData.tok : null; }
  function project(x, y, h) { v3.set(x, h || 0, y).project(camera); return { x: (v3.x * 0.5 + 0.5) * wrap.clientWidth, y: (-v3.y * 0.5 + 0.5) * wrap.clientHeight }; }
  const tokTop = (id) => { const T = toks.get(id); return T ? T.top + BASE_H : 1; };

  // ---------- Эффекты (этап 5): частицы, вспышки света, заклинания по виду урона ----------
  const rr = (a, b) => a + Math.random() * (b - a), pickOf = (a) => a[Math.floor(Math.random() * a.length)], ease = (t) => 1 - Math.pow(1 - t, 3), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dotTex = (stops) => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); stops.forEach(([p, a]) => gr.addColorStop(p, `rgba(255,255,255,${a})`)); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); };
  const PVS = 'attribute float size; attribute float alpha; attribute vec3 pcol; uniform float scale; varying vec3 vC; varying float vA; void main(){ vC=pcol; vA=alpha; vec4 mv=modelViewMatrix*vec4(position,1.); gl_PointSize=size*scale/-mv.z; gl_Position=projectionMatrix*mv; }';
  const PFS = 'uniform sampler2D map; uniform float lin; uniform float gain; varying vec3 vC; varying float vA; void main(){ vec4 t=texture2D(map,gl_PointCoord); vec3 c=vC*t.rgb; if(lin>.5) c=c*c*gain; gl_FragColor=vec4(c,t.a*vA); }';
  // Частицы: одна сетка точек на всё; у частицы скорость, тяжесть, торможение, рост и время жизни
  function psys(max, map, additive, order) {
    const ps = [], g = new THREE.BufferGeometry(), A = (n) => { const a = new THREE.BufferAttribute(new Float32Array(max * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
    const pos = A(3), col = A(3), sz = A(1), al = A(1);
    const mat = new THREE.ShaderMaterial({ uniforms: { map: { value: map }, scale: { value: 500 }, lin: { value: 0 }, gain: { value: additive ? 2.2 : 1 } }, vertexShader: PVS, fragmentShader: PFS, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: false, transparent: true });
    g.setAttribute('position', pos); g.setAttribute('pcol', col); g.setAttribute('size', sz); g.setAttribute('alpha', al); g.setDrawRange(0, 0);
    const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = order; scene.add(pts);
    const sys = { ps, mat, dim: 1,
      emit(o) { if (ps.length < max) ps.push(Object.assign({ t: 0, life: 1, vx: 0, vy: 0, vz: 0, gy: 0, drag: 1, size: 0.2, grow: 0, a: 1, c: [1, 0.6, 0.2] }, o)); },
      update(dt) {
        for (let i = ps.length - 1; i >= 0; i--) { const p = ps[i]; p.t += dt; if (p.t >= p.life) { ps[i] = ps[ps.length - 1]; ps.pop(); } }
        const P = pos.array, C = col.array;
        ps.forEach((p, n) => {
          const k = Math.pow(p.drag, dt * 60); p.vx *= k; p.vy = p.vy * k + p.gy * dt; p.vz *= k; p.x += p.vx * dt; p.y = Math.max(0.02, p.y + p.vy * dt); p.z += p.vz * dt;
          const f = p.t / p.life; P[n * 3] = p.x; P[n * 3 + 1] = p.y; P[n * 3 + 2] = p.z; C[n * 3] = p.c[0] * sys.dim; C[n * 3 + 1] = p.c[1] * sys.dim; C[n * 3 + 2] = p.c[2] * sys.dim;
          sz.array[n] = Math.max(0.01, p.size + p.grow * p.t); al.array[n] = p.a * Math.min(1, f * 8) * (1 - f);
        });
        g.setDrawRange(0, ps.length); pos.needsUpdate = col.needsUpdate = sz.needsUpdate = al.needsUpdate = true;
      } };
    return sys;
  }
  const SPARK = psys(3000, dotTex([[0, 1], [0.2, 0.6], [0.5, 0.18], [1, 0]]), true, 6), SMOKE = psys(500, dotTex([[0, 0.8], [0.6, 0.3], [1, 0]]), false, 5);
  // Короткие действия с отсчётом времени: update каждый кадр, end в конце; delay — отложенный старт
  const FX = [];
  function addFx(o) { o.t = -(o.delay || 0); FX.push(o); return o; }
  function runFx(dt) { for (let i = FX.length - 1; i >= 0; i--) { const f = FX[i]; f.t += dt; if (f.t < 0) continue; if (f.update) f.update(dt); if (f.t >= f.dur) { FX.splice(i, 1); if (f.end) f.end(); } } }
  // Вспышки света: два источника на все эффекты (число источников в сцене не меняется — шейдеры не пересобираются)
  const FXL = [0, 1].map(() => { const L = new THREE.PointLight(0xffffff, 0, 10, 1.5); scene.add(L); return L; });
  let lightSeq = 0, shake = 0, gs = 64;
  function glow(color, power, dist, x, y, z, dur) {
    const L = FXL[0].intensity <= FXL[1].intensity ? FXL[0] : FXL[1], id = ++lightSeq; L.userData.id = id; L.color.set(color); L.intensity = power; L.distance = dist; L.position.set(x, y, z);
    addFx({ dur, update() { if (L.userData.id === id) L.intensity = power * Math.pow(1 - this.t / dur, 2); }, end() { if (L.userData.id === id) L.intensity = 0; } });
    return { L, id };
  }
  const ringG = new THREE.RingGeometry(0.9, 1, 64); ringG.rotateX(-Math.PI / 2);
  const ballG = new THREE.SphereGeometry(1, 20, 14), cubeG = new THREE.BoxGeometry(1, 1, 1), arcG = new THREE.RingGeometry(0.3, 0.46, 20, 1, 0, 2.2);
  const hot = (c, k) => new THREE.Color(c[0] * k, c[1] * k, c[2] * k);
  const addM = (geo, color, opacity) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false })); m.renderOrder = 4; scene.add(m); return m; };
  const dropM = (m) => { scene.remove(m); m.material.dispose(); };
  function ringWave(x, z, r, c, dur = 0.55, delay = 0) { const m = addM(ringG, hot(c, 1.8), 0); m.position.set(x, 0.07, z); addFx({ dur, delay, update() { const f = this.t / dur; m.scale.setScalar(0.2 + r * 1.1 * ease(f)); m.material.opacity = 0.75 * (1 - f); }, end() { dropM(m); } }); }
  function flashBall(x, y, z, r, c, dur = 0.3) { const m = addM(ballG, hot(c, 3), 0.7); m.position.set(x, y, z); addFx({ dur, update() { const f = this.t / dur; m.scale.setScalar(r * (0.2 + 0.8 * ease(f))); m.material.opacity = Math.pow(1 - f, 2) * 0.7; }, end() { dropM(m); } }); }
  // След на полу (гарь, иней, кислота) — прямо в рисунок пола; исчезнет при перерисовке карты
  function scorch(x, z, r, rgb, a) {
    if (!S || S.bg || !groundCv.width) return;
    const g = groundCv.getContext('2d');
    for (let i = 0; i < 10; i++) { const cx = (x + rr(-r, r) * 0.4) * gs, cy = (z + rr(-r, r) * 0.4) * gs, q = r * rr(0.35, 0.7) * gs, gr = g.createRadialGradient(cx, cy, 0, cx, cy, q); gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = gr; g.fillRect(cx - q, cy - q, q * 2, q * 2); }
    groundTex.needsUpdate = true;
  }
  // Вид урона узнаётся по цвету, которым стол красит эффект (table.js: DMG_COLOR); лечение — зелёный
  const EL = {
    '#e0703a': { n: 'fire', c: [[1, 0.55, 0.2], [1, 0.38, 0.1], [1, 0.72, 0.35], [0.9, 0.26, 0.06]], light: 0xff7a30, smoke: [0.14, 0.12, 0.11] },
    '#6fb7e8': { n: 'cold', c: [[0.6, 0.85, 1], [0.8, 0.95, 1], [0.45, 0.7, 1]], light: 0x8fd0ff, smoke: [0.6, 0.7, 0.8] },
    '#b9a6ff': { n: 'lightning', c: [[0.75, 0.8, 1], [0.9, 0.9, 1], [0.6, 0.6, 1]], light: 0x9db8ff },
    '#8f9ccf': { n: 'thunder', c: [[0.6, 0.68, 0.9], [0.8, 0.85, 1]], light: 0x9aa8e0 },
    '#8bc34a': { n: 'acid', c: [[0.55, 0.9, 0.2], [0.7, 1, 0.3], [0.4, 0.75, 0.15]], light: 0x9be040 },
    '#6fae3a': { n: 'poison', c: [[0.4, 0.75, 0.2], [0.5, 0.85, 0.3]], light: 0x70c040, smoke: [0.25, 0.42, 0.15] },
    '#f0d36a': { n: 'radiant', c: [[1, 0.9, 0.5], [1, 1, 0.8], [1, 0.8, 0.35]], light: 0xffe08a },
    '#9b6fd1': { n: 'necrotic', c: [[0.55, 0.3, 0.8], [0.4, 0.2, 0.6], [0.7, 0.45, 0.95]], light: 0x8a50d0, smoke: [0.12, 0.06, 0.16] },
    '#d07ab0': { n: 'psychic', c: [[1, 0.5, 0.8], [0.9, 0.4, 0.7], [1, 0.7, 0.9]], light: 0xe070b0 },
    '#b07ae0': { n: 'force', c: [[0.7, 0.5, 1], [0.85, 0.7, 1]], light: 0xa070f0 },
    '#5a9e5a': { n: 'heal', c: [[0.5, 1, 0.5], [0.8, 1, 0.6], [1, 0.95, 0.6]], light: 0x80ff90 },
  };
  const ARC = { n: 'arcane', c: [[1, 0.8, 0.4], [1, 0.9, 0.6], [0.95, 0.65, 0.25]], light: 0xffc060 };
  function elOf(color) {
    const k = String(color || '').toLowerCase(); if (EL[k]) return EL[k];
    if (!/^#[0-9a-f]{6}$/.test(k) || k === '#d4a64a') return ARC;
    const c = [1, 3, 5].map((i) => parseInt(k.slice(i, i + 2), 16) / 255); // свой цвет заклинания — искры этого цвета
    return { n: 'arcane', c: [c, c.map((v) => Math.min(1, v + 0.25))], light: parseInt(k.slice(1), 16) };
  }
  const STYLE = { fire: { smoke: 1, embers: 1, mark: ['10,5,2', 0.7], coals: 1 }, cold: { smoke: 0.6, embers: 0.8, mark: ['205,228,245', 0.3] }, lightning: { bolts: 1, mark: ['10,8,14', 0.45] }, thunder: { rings: 3, shake: 0.45, thin: 1 },
    acid: { embers: 1.5, mark: ['38,58,10', 0.5] }, poison: { smoke: 1.4, thin: 1 }, radiant: { up: 1 }, necrotic: { inward: 1, smoke: 0.8 }, psychic: { rings: 3, thin: 1 }, force: { rings: 2 }, heal: { up: 1, soft: 1 }, arcane: {} };
  // Молния: ломаная трубка с ореолом, перерисовывается несколько раз — мерцает
  function jag(a, b, disp, it) { let pts = [a.clone(), b.clone()]; for (let i = 0; i < it; i++) { const np = [pts[0]]; for (let j = 1; j < pts.length; j++) { const m = pts[j - 1].clone().add(pts[j]).multiplyScalar(0.5); m.x += rr(-disp, disp); m.y += rr(-disp, disp) * 0.5; m.z += rr(-disp, disp); np.push(m, pts[j]); } pts = np; disp *= 0.55; } return pts; }
  function tube(pts, r, mat) { const path = new THREE.CurvePath(); for (let i = 1; i < pts.length; i++) path.add(new THREE.LineCurve3(pts[i - 1], pts[i])); return new THREE.Mesh(new THREE.TubeGeometry(path, pts.length * 2, r, 5, false), mat); }
  function bolt(a, b, c = [0.75, 0.87, 1], dur = 0.55, branches = 3, delay = 0) {
    const core = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), halo = new THREE.MeshBasicMaterial({ color: hot(c, 1.7), transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    let meshes = [], next = 0, lit = false;
    const clear = () => { meshes.forEach((m) => { scene.remove(m); m.geometry.dispose(); }); meshes = []; };
    const regen = () => {
      clear(); const main = jag(a, b, 0.4, 5), sets = [main];
      for (let k = 0; k < branches; k++) { const m = main[Math.floor(rr(0.15, 0.85) * main.length)], d = b.clone().sub(a).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), rr(-0.9, 0.9)).multiplyScalar(rr(0.6, 1.6)); d.y = rr(-0.4, 0.2); sets.push(jag(m, m.clone().add(d), 0.2, 4)); }
      sets.forEach((p, i) => { const w = i ? 0.5 : 1; meshes.push(tube(p, 0.022 * w, core), tube(p, 0.09 * w, halo)); }); meshes.forEach((m) => scene.add(m));
    };
    addFx({ dur, delay, update() {
      if (!lit) { lit = true; shake = Math.max(shake, 0.2); glow(0x9db8ff, 30, 9, (a.x + b.x) / 2, 1, (a.z + b.z) / 2, dur + 0.1);
        for (let i = 0; i < 40; i++) { const f = Math.random(); SPARK.emit({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f, vx: rr(-3, 3), vy: rr(-1, 3), vz: rr(-3, 3), gy: -6, drag: 0.93, life: rr(0.3, 0.8), size: rr(0.05, 0.09), c: [0.75, 0.87, 1] }); }
        for (let i = 0; i < 30; i++) SPARK.emit({ x: b.x, y: b.y, z: b.z, vx: rr(-4, 4), vy: rr(-1, 4), vz: rr(-4, 4), gy: -8, drag: 0.9, life: rr(0.3, 0.7), size: rr(0.05, 0.1), c: [0.86, 0.92, 1] }); }
      if (this.t >= next) { regen(); next = this.t + 0.06; }
      const k = 1 - this.t / dur; halo.opacity = 0.45 * k; core.color.setRGB(4 * k + 0.2, 4.4 * k + 0.2, 5.6 * k + 0.2);
    }, end() { clear(); core.dispose(); halo.dispose(); } });
  }
  // Взрыв в точке: вспышка, кольцо по полу, частицы — и своё у каждого вида урона (дым, брызги, молнии, след на полу)
  function blast(x, z, r, E, small) {
    const st = STYLE[E.n] || {}, k = small ? 0.35 : 1, c = E.c;
    if (!st.soft) { shake = Math.max(shake, (st.shake || (r >= 3 ? 0.3 : 0.12)) * k); flashBall(x, 0.6, z, Math.max(0.5, r * 0.5), c[0]); }
    glow(E.light, small ? 14 : 30 + r * 7, r * 2.4 + 4, x, 1.2, z, st.soft ? 1.4 : 1.1);
    ringWave(x, z, r, c[0]); for (let i = 1; i < (st.rings || 0); i++) ringWave(x, z, r, c[i % c.length], 0.55, i * 0.14);
    const n = Math.round(Math.min(300, 50 + r * r * 13) * k * (st.thin ? 0.35 : 1));
    for (let i = 0; i < n; i++) {
      const th = rr(0, 6.283), d = Math.sqrt(Math.random()) * r;
      if (st.inward) { const q = rr(0.5, 1) * r; SPARK.emit({ x: x + Math.cos(th) * q, y: rr(0.2, 1.4), z: z + Math.sin(th) * q, vx: -Math.cos(th) * q * 2.2, vy: rr(-0.3, 0.6), vz: -Math.sin(th) * q * 2.2, drag: 0.96, life: rr(0.4, 0.8), size: rr(0.25, 0.5), a: 0.6, c: pickOf(c) }); }
      else if (st.up) SPARK.emit({ x: x + Math.cos(th) * d, y: rr(0.05, 0.4), z: z + Math.sin(th) * d, vy: rr(1.5, st.soft ? 3 : 6), drag: 0.95, life: rr(0.6, 1.3), size: rr(0.12, st.soft ? 0.25 : 0.4), a: 0.7, c: pickOf(c) });
      else { const ph = Math.acos(rr(-0.2, 1)), sp = Math.sqrt(Math.random()) * r * 3.4; SPARK.emit({ x, y: 0.5, z, vx: Math.sin(ph) * Math.cos(th) * sp, vy: Math.cos(ph) * sp * 0.8, vz: Math.sin(ph) * Math.sin(th) * sp, drag: 0.9, life: rr(0.45, 1), size: rr(0.35, 0.7), grow: 0.6, a: 0.55, c: pickOf(c) }); }
    }
    for (let i = 0; i < 90 * k * (st.embers || 0); i++) { const th = rr(0, 6.283), sp = rr(1, 2.2) * Math.max(1, r); SPARK.emit({ x, y: 0.5, z, vx: Math.cos(th) * sp, vy: rr(1, 5), vz: Math.sin(th) * sp, gy: -9, drag: 0.97, life: rr(0.6, 1.4), size: rr(0.05, 0.09), c: c[c.length > 2 ? 2 : 0].map((v) => Math.min(1, v + 0.25)) }); }
    for (let i = 0; i < 55 * k * (st.smoke || 0); i++) { const th = rr(0, 6.283), q = rr(0, r * 0.7); SMOKE.emit({ x: x + Math.cos(th) * q, y: rr(0.3, 1.2), z: z + Math.sin(th) * q, vx: Math.cos(th) * rr(0.2, 0.9), vy: rr(0.4, 1.2), vz: Math.sin(th) * rr(0.2, 0.9), drag: 0.97, life: rr(1.6, 3), size: rr(0.8, 1.3), grow: 1.2, a: 0.3, c: E.smoke || [0.14, 0.12, 0.11] }); }
    if (st.coals && !small) for (let i = 0; i < 30; i++) { const th = rr(0, 6.283), q = Math.sqrt(Math.random()) * r * 0.9; SPARK.emit({ x: x + Math.cos(th) * q, y: 0.05, z: z + Math.sin(th) * q, life: rr(2.5, 4.5), size: rr(0.12, 0.22), a: 0.8, c: [1, 0.35, 0.08] }); }
    if (st.bolts) for (let i = 0; i < (small ? 1 : 4); i++) { const th = rr(0, 6.283), q = small ? 0 : rr(0, r * 0.7), px = x + Math.cos(th) * q, pz = z + Math.sin(th) * q; bolt(new THREE.Vector3(px + rr(-0.6, 0.6), 5, pz + rr(-0.6, 0.6)), new THREE.Vector3(px, 0.05, pz), c[0], 0.4, 2, i * 0.09); }
    if (st.mark && !small) scorch(x, z, r * 0.85, st.mark[0], st.mark[1]);
  }
  // Конус: струя частиц из вершины в пределах угла (ширина конуса равна его длине)
  function coneFx(f, E) {
    const st = STYLE[E.n] || {}, L = f.len, half = Math.atan(0.5), ux = Math.cos(f.ang), uz = Math.sin(f.ang);
    shake = Math.max(shake, 0.15); glow(E.light, 26, L * 1.6 + 4, f.x + ux * L * 0.45, 1, f.y + uz * L * 0.45, 0.9);
    addFx({ dur: 0.35, update() {
      for (let i = 0; i < 16; i++) { const a = f.ang + rr(-half, half), sp = L * rr(2.4, 3.6); SPARK.emit({ x: f.x, y: rr(0.4, 0.8), z: f.y, vx: Math.cos(a) * sp, vy: rr(-0.3, 0.9), vz: Math.sin(a) * sp, drag: 0.9, life: rr(0.4, 0.8), size: rr(0.25, 0.55), grow: 0.7, a: 0.55, c: pickOf(E.c) }); }
      if (st.smoke) for (let i = 0; i < 2; i++) { const a = f.ang + rr(-half, half), q = rr(0.4, 1) * L; SMOKE.emit({ x: f.x + Math.cos(a) * q, y: rr(0.3, 1), z: f.y + Math.sin(a) * q, vy: rr(0.3, 0.9), life: rr(1.2, 2.2), size: rr(0.7, 1.1), grow: 1, a: 0.28, c: E.smoke || [0.14, 0.12, 0.11] }); }
    } });
    if (st.mark) scorch(f.x + ux * L * 0.6, f.y + uz * L * 0.6, L * 0.4, st.mark[0], st.mark[1] * 0.8);
  }
  // Линия: молния бьёт разрядом, остальное — светящийся луч с искрами по всей длине
  function beamFx(f, E) {
    const st = STYLE[E.n] || {}, L = f.len, ux = Math.cos(f.ang), uz = Math.sin(f.ang), a = new THREE.Vector3(f.x, 0.75, f.y), b = new THREE.Vector3(f.x + ux * L, 0.75, f.y + uz * L);
    if (E.n === 'lightning') { bolt(a, b, E.c[0], 0.6, 4); return; }
    shake = Math.max(shake, 0.15); glow(E.light, 28, L + 5, (a.x + b.x) / 2, 1, (a.z + b.z) / 2, 0.8);
    const m = addM(cubeG, hot(E.c[0], 3), 0.8); m.position.set((a.x + b.x) / 2, 0.75, (a.z + b.z) / 2); m.rotation.y = -f.ang;
    addFx({ dur: 0.45, update() { const k = 1 - this.t / 0.45; m.scale.set(L, 0.1 + 0.22 * k, Math.max(0.12, f.hw * 1.2) * (0.4 + 0.6 * k)); m.material.opacity = 0.8 * k;
      for (let i = 0; i < 10; i++) { const q = Math.random() * L; SPARK.emit({ x: f.x + ux * q, y: rr(0.5, 1), z: f.y + uz * q, vx: rr(-1.5, 1.5), vy: rr(-0.5, 1.5), vz: rr(-1.5, 1.5), drag: 0.92, life: rr(0.3, 0.7), size: rr(0.15, 0.35), a: 0.6, c: pickOf(E.c) }); } }, end() { dropM(m); } });
    if (st.mark) for (let i = 1; i < 4; i++) scorch(f.x + ux * L * i / 4, f.y + uz * L * i / 4, Math.max(0.6, f.hw * 1.5), st.mark[0], st.mark[1] * 0.6);
  }
  // Куб: столб частиц по всей площади и вспышка по полу
  function cubeFx(f, E) {
    const st = STYLE[E.n] || {}, L = f.len, ux = Math.cos(f.ang), uz = Math.sin(f.ang), cx = f.x + ux * L / 2, cz = f.y + uz * L / 2;
    shake = Math.max(shake, 0.2); glow(E.light, 32, L * 1.6 + 4, cx, 1.3, cz, 1);
    const m = addM(unit, hot(E.c[0], 2.4), 0.6); m.position.set(cx, 0.07, cz); m.rotation.y = -f.ang; m.scale.set(L, 1, L);
    const at = () => { const p = Math.random() * L, q = rr(-L / 2, L / 2); return [f.x + ux * p - uz * q, f.y + uz * p + ux * q]; };
    addFx({ dur: 0.4, update() { m.material.opacity = 0.6 * (1 - this.t / 0.4);
      for (let i = 0; i < 14; i++) { const [px, pz] = at(); SPARK.emit({ x: px, y: rr(0.05, 0.3), z: pz, vx: rr(-0.4, 0.4), vy: rr(2, 6), vz: rr(-0.4, 0.4), drag: 0.93, life: rr(0.4, 0.9), size: rr(0.25, 0.55), grow: 0.3, a: 0.6, c: pickOf(E.c) }); }
      if (st.smoke) { const [px, pz] = at(); SMOKE.emit({ x: px, y: rr(0.4, 1.2), z: pz, vy: rr(0.4, 1), life: rr(1.4, 2.4), size: rr(0.8, 1.2), grow: 1, a: 0.28, c: E.smoke || [0.14, 0.12, 0.11] }); } }, end() { dropM(m); } });
    if (st.mark) scorch(cx, cz, L * 0.5, st.mark[0], st.mark[1]);
  }
  // Вспышка области из журнала: f — { shape, x, y, r, len, hw, ang, color } в клетках
  function burst(f) {
    const E = elOf(f.color), nm = String(f.name || '').toLowerCase();
    if (/ледяная буря|ice storm|град/.test(nm)) hail(f.x, f.y, Math.max(1, f.r || 2));
    if (/призыв молнии|call lightning|разряд молнии/.test(nm)) { const p = new THREE.Vector3(f.x, 0.1, f.y); bolt(new THREE.Vector3(f.x + rr(-0.4, 0.4), 7, f.y + rr(-0.4, 0.4)), p, [0.8, 0.9, 1], 0.6, 4); }
    residue(f.x, f.y, Math.max(0.6, f.shape === 'target' ? 0.5 : f.r || 1), E.n);
    if (f.shape === 'sphere' || f.shape === 'aura') blast(f.x, f.y, Math.max(0.6, f.r), E, false);
    else if (f.shape === 'target') blast(f.x, f.y, Math.max(0.6, f.r), E, true);
    else if (f.shape === 'cone') coneFx(f, E);
    else if (f.shape === 'line') beamFx(f, E);
    else if (f.shape === 'cube') cubeFx(f, E);
    kick(1500);
  }
  // Попадание: искры из точки; крит — больше и со вспышкой
  function impact(p, E, crit) {
    const n = crit ? 60 : 22;
    for (let i = 0; i < n; i++) SPARK.emit({ x: p.x, y: p.y, z: p.z, vx: rr(-3, 3), vy: rr(-0.5, 4), vz: rr(-3, 3), gy: -9, drag: 0.92, life: rr(0.25, 0.6), size: rr(0.05, crit ? 0.14 : 0.1), c: pickOf(E.c) });
    glow(E.light, crit ? 22 : 9, crit ? 6 : 4, p.x, p.y, p.z, crit ? 0.5 : 0.3);
    if (crit) { flashBall(p.x, p.y, p.z, 0.6, E.c[0], 0.25); shake = Math.max(shake, 0.2); }
  }
  const arrowG = new THREE.CylinderGeometry(0.012, 0.012, 0.55, 5); arrowG.rotateX(Math.PI / 2);
  const knifeG = new THREE.BoxGeometry(0.05, 0.05, 0.3), orbG = new THREE.SphereGeometry(0.09, 12, 8);
  // Атака из журнала: взмах, стрела, бросок или сгусток магии. Возвращает, через сколько миллисекунд долетит (тогда стол покажет урон)
  function attack(o) {
    const E = o.kind === 'bolt' ? elOf(o.color) : { ...elOf(o.color), ...(String(o.color).toLowerCase() === '#d4a64a' ? { c: [[1, 0.95, 0.85], [1, 0.85, 0.6]], light: 0xfff0d0 } : {}) };
    const TA = toks.get(o.from), TB = toks.get(o.to), a = new THREE.Vector3(o.ax, (TA ? TA.top : 1) * 0.6 + BASE_H, o.ay), b = new THREE.Vector3(o.bx, (TB ? TB.top : 1) * 0.6 + BASE_H, o.by), dist = a.distanceTo(b);
    kick(1500);
    if (o.kind === 'melee') {
      // Выпад атакующего и дуга удара у цели
      if (TA) {
        const d = Math.hypot(b.x - a.x, b.z - a.z) || 1; TA.ldx = (b.x - a.x) / d; TA.ldz = (b.z - a.z) / d; TA.yaw = Math.atan2(TA.ldx, TA.ldz);
        // Модель со своим ударом рубит сама (с середины замаха, чтобы клинок дошёл к вспышке), остальные делают выпад
        if (TA.anim && TA.anim.acts.attack) play(TA, 'attack', 0.06, 0.18); else TA.lg = 0.24;
      }
      const g = new THREE.Group(), m = addM(arcG, hot(E.c[0], 2.5), 0); scene.remove(m); g.add(m); g.position.copy(b); g.rotation.order = 'YXZ'; g.rotation.x = -0.5; g.rotation.y = cur.yaw; scene.add(g);
      const s = o.crit ? 1.9 : 1.35;
      addFx({ dur: 0.3, delay: 0.08, update() { const f = this.t / 0.3; m.rotation.z = 2.6 - 3.4 * ease(f); m.scale.setScalar(s * (0.7 + 0.5 * f)); m.material.opacity = Math.sin(Math.PI * Math.min(1, f * 1.15)); }, end() { scene.remove(g); m.material.dispose(); } });
      if (o.hit) addFx({ dur: 0.01, delay: 0.18, end() { impact(b, E, o.crit); } });
      return 200;
    }
    if (o.kind === 'bolt' && E.n === 'lightning') { bolt(a, b, E.c[0], 0.4, 2); if (o.hit) impact(b, E, o.crit); return 120; }
    // Стрелок и заклинатель поворачиваются к цели
    if (TA) TA.yaw = Math.atan2(b.x - a.x, b.z - a.z);
    // Своё движение: лучник отпускает тетиву, арбалетчик стреляет с плеча, заклинатель выбрасывает руки вперёд
    // (клип начинается почти у момента выстрела, чтобы снаряд вылетал вместе с ним)
    if (TA && TA.anim) {
      if (o.kind === 'bolt' && TA.anim.acts.cast) play(TA, 'cast', 0.06, 0.3);
      if (o.kind === 'bolt') rune(o.from, o.color);
      else if (o.kind !== 'bolt' && o.kind !== 'throw' && TA.shot && TA.anim.acts[TA.shot]) play(TA, TA.shot, 0.06, TA.shot === 'shoot' ? 0.6 : 0.45);
    }
    if (o.kind === 'throw' && TA && TA.anim && TA.anim.acts.attack) { TA.yaw = Math.atan2(b.x - a.x, b.z - a.z); play(TA, 'attack', 0.06, 0.18); }
    const magic = o.kind === 'bolt', dur = clamp(dist / (magic ? 14 : o.kind === 'throw' ? 12 : 26), 0.18, 0.75), arc = magic ? dist * 0.04 : o.kind === 'throw' ? dist * 0.16 : dist * 0.06;
    const mesh = new THREE.Mesh(magic ? orbG : o.kind === 'throw' ? knifeG : arrowG, new THREE.MeshBasicMaterial({ color: magic ? hot(E.c[0], 3.5) : o.kind === 'throw' ? 0xd8dde4 : 0xd8c8a0, toneMapped: !magic }));
    scene.add(mesh);
    const p = new THREE.Vector3(), q = new THREE.Vector3(), at = (f, v) => { v.lerpVectors(a, b, f); v.y += Math.sin(Math.PI * f) * arc; return v; }, light = magic ? glow(E.light, 9, 6, a.x, a.y, a.z, dur + 0.25) : null;
    addFx({ dur, update() {
      const f = Math.min(1, this.t / dur); at(f, p); mesh.position.copy(p); mesh.lookAt(at(Math.min(1, f + 0.03), q)); if (o.kind === 'throw') mesh.rotateX(this.t * 26);
      if (!magic) for (let i = 0; i < 2; i++) SPARK.emit({ x: p.x, y: p.y, z: p.z, life: rr(0.1, 0.22), size: rr(0.04, 0.07), a: 0.45, c: [0.95, 0.9, 0.78] });
      if (magic) { if (light.L.userData.id === light.id) light.L.position.copy(p);
        for (let i = 0; i < 5; i++) SPARK.emit({ x: p.x + rr(-0.05, 0.05), y: p.y + rr(-0.05, 0.05), z: p.z + rr(-0.05, 0.05), vx: rr(-0.4, 0.4), vy: rr(-0.2, 0.6), vz: rr(-0.4, 0.4), life: rr(0.25, 0.5), size: rr(0.15, 0.3), grow: -0.2, c: pickOf(E.c) });
        if (E.smoke && Math.random() < 0.4) SMOKE.emit({ x: p.x, y: p.y, z: p.z, vy: 0.3, life: 1, size: 0.3, grow: 0.6, a: 0.3, c: E.smoke }); }
    }, end() { scene.remove(mesh); mesh.material.dispose(); if (o.hit) { if (magic) blast(b.x, b.z, 0.7, E, true); else impact(b, E, o.crit); } } });
    return dur * 1000;
  }
  // ---------- Зоны: стены заклинаний и области, которые держатся на поле ----------
  let zones = [], zoneStale = true, zoneSig = '';
  const zoneBox = new THREE.Group(); scene.add(zoneBox);
  const zStone = new THREE.MeshStandardMaterial({ map: brickTex, bumpMap: brickTex, bumpScale: 3, roughness: 0.95 }), zIce = new THREE.MeshStandardMaterial({ color: 0xbfe6fb, transparent: true, opacity: 0.62, roughness: 0.08, metalness: 0.1 });
  const zForce = new THREE.MeshBasicMaterial({ color: 0x9a70f0, transparent: true, opacity: 0.17, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide });
  const zThorn = new THREE.MeshStandardMaterial({ color: 0x3a5226, roughness: 0.9 }), thornG = new THREE.ConeGeometry(0.08, 0.8, 5), slabG = new THREE.BoxGeometry(1, WALL_H, 1), iceG = new THREE.BoxGeometry(0.96, 0.86, 0.96), paneG = new THREE.BoxGeometry(0.98, 1.15, 0.98);
  const fillBox = new THREE.Group(); scene.add(fillBox);
  let fillSig = '';
  function pullZones() {
    zoneStale = false; zones = api.zones ? api.zones() : []; zones.forEach((z) => { z.acc = 0; z.E = elOf(z.color); });
    const fs = JSON.stringify(zones.map((z) => [z.kind, z.n, z.color, z.cells]));
    if (fs !== fillSig) { fillSig = fs; buildFills(); }
    const solid = zones.filter((z) => /^wall-(stone|ice|force|prism|thorns|fire)$/.test(z.kind)), sig = JSON.stringify(solid.map((z) => [z.kind, z.cells, z.band || [], z.geo || 0]));
    if (sig === zoneSig) return; zoneSig = sig;
    zoneBox.children.slice().forEach((m) => { zoneBox.remove(m); if (m.userData.own) m.material.dispose(); if (m.userData.geo) m.geometry.dispose(); });
    zones.filter((z) => z.kind === 'wall-fire').forEach((z) => fireCurtain(z.cells, z.band || [], z.geo, z.side, z.bandR));
    // Свободные стены (без привязки к сетке) — кусками вдоль своей точной линии, повёрнутыми по ней
    solid.filter((z) => z.geo && z.kind !== 'wall-fire').forEach((z) => geoLines(z.geo).forEach((pts) => {
      let i = 0;
      for (let s = 1; s < pts.length; s++) {
        const [ax, az] = pts[s - 1], [bx, bz] = pts[s], L = Math.hypot(bx - ax, bz - az); if (L < 1e-4) continue;
        const n = Math.max(1, Math.ceil(L / 1.05)), yaw = -Math.atan2(bz - az, bx - ax);
        for (let k = 0; k < n; k++, i++) {
          const t0 = k / n, t1 = (k + 1) / n, x = ax + (bx - ax) * (t0 + t1) / 2, zz = az + (bz - az) * (t0 + t1) / 2, len = L / n + 0.02;
          const piece = (geo, mat, y, sx, sy, sz, shadow) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, zz); m.rotation.y = yaw; m.scale.set(sx, sy, sz); m.castShadow = m.receiveShadow = !!shadow; zoneBox.add(m); return m; };
          if (z.kind === 'wall-stone') piece(slabG, zStone, WALL_H / 2, len, 1, 0.32, true);
          else if (z.kind === 'wall-ice') piece(iceG, zIce, 0.43, len / 0.96, 1, 0.36, true);
          else if (z.kind === 'wall-force') piece(paneG, zForce, 0.575, len / 0.98, 1, 0.1);
          else if (z.kind === 'wall-prism') { const m = piece(paneG, zForce.clone(), 0.575, len / 0.98, 1, 0.12); m.material.color.setHSL(((i * 47) % 360) / 360, 0.9, 0.6); m.material.opacity = 0.3; m.userData.own = true; }
          else for (let q = 0; q < 4; q++) { const u = rnd(i, q, 3) - 0.5, w = (rnd(q, i, 7) - 0.5) * 0.5; const m = new THREE.Mesh(thornG, zThorn); m.position.set(x + Math.cos(-yaw) * u * len - Math.sin(-yaw) * w, 0.36, zz + Math.sin(-yaw) * u * len + Math.cos(-yaw) * w); m.rotation.set((rnd(i, q, 20) - 0.5) * 0.9, 0, (rnd(i, q, 30) - 0.5) * 0.9); m.scale.setScalar(0.7 + rnd(i, q, 40) * 0.7); m.castShadow = true; zoneBox.add(m); }
        }
      }
    }));
    solid.filter((z) => !z.geo).forEach((z) => z.cells.forEach(([x, y], i) => {
      const add = (geo, mat, px, py, pz, shadow) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.castShadow = m.receiveShadow = !!shadow; zoneBox.add(m); return m; };
      if (z.kind === 'wall-fire') return;
      if (z.kind === 'wall-stone') add(slabG, zStone, x + 0.5, WALL_H / 2, y + 0.5, true);
      else if (z.kind === 'wall-ice') add(iceG, zIce, x + 0.5, 0.43, y + 0.5, true);
      else if (z.kind === 'wall-force') add(paneG, zForce, x + 0.5, 0.575, y + 0.5);
      else if (z.kind === 'wall-prism') { const m = add(paneG, zForce.clone(), x + 0.5, 0.575, y + 0.5); m.material.color.setHSL(((i * 47) % 360) / 360, 0.9, 0.6); m.material.opacity = 0.3; m.userData.own = true; }
      else for (let k = 0; k < 5; k++) { const m = add(thornG, zThorn, x + 0.15 + rnd(x, y, k) * 0.7, 0.36, y + 0.15 + rnd(y, x, k + 9) * 0.7, true); m.rotation.set((rnd(x, y, k + 20) - 0.5) * 0.9, 0, (rnd(x, y, k + 30) - 0.5) * 0.9); m.scale.setScalar(0.7 + rnd(x, y, k + 40) * 0.7); }
    }));
  }
  // Линии свободной стены: ломаная как есть, кольцо — замкнутый многоугольник
  function geoLines(G) {
    if (!G) return [];
    if (G.ring) { const n = Math.max(16, Math.round(G.r * 10)), pts = []; for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2; pts.push([G.cx + Math.cos(a) * G.r, G.cy + Math.sin(a) * G.r]); } return [pts]; }
    return (G.pts || []).length > 1 ? [G.pts] : (G.pts || []).length ? [[[G.pts[0][0] - 0.3, G.pts[0][1]], [G.pts[0][0] + 0.3, G.pts[0][1]]]] : [];
  }
  // Случайная точка на свободной стене (для искр, дыма) — равномерно по длине
  function geoRandom(G) {
    const L = geoLines(G), segs = []; let tot = 0;
    L.forEach((p) => { for (let i = 1; i < p.length; i++) { const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); segs.push([p[i - 1], p[i], l]); tot += l; } });
    let r = Math.random() * tot;
    for (const [a, b, l] of segs) { if (r <= l) { const t = r / (l || 1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; } r -= l; }
    return segs.length ? segs[0][0] : [0, 0];
  }
  const FIRE = EL['#e0703a'].c, mote = (x, z, c, up = 1) => SPARK.emit({ x, y: rr(0.1, 1), z, vx: rr(-0.15, 0.15), vy: rr(0.2, 0.7) * up, vz: rr(-0.15, 0.15), life: rr(0.8, 1.6), size: rr(0.06, 0.12), a: 0.8, c });
  const flame = (x, z, k = 1) => { SPARK.emit({ x, y: rr(0.05, 0.3), z, vx: rr(-0.2, 0.2), vy: rr(1.2, 2.6) * k, vz: rr(-0.2, 0.2), life: rr(0.5, 1), size: rr(0.5, 0.9) * k, grow: -0.4, a: 0.7, c: pickOf(FIRE) }); if (Math.random() < 0.07) SMOKE.emit({ x, y: 1, z, vy: rr(0.5, 1), life: rr(1, 1.8), size: 0.6, grow: 0.7, a: 0.22, c: [0.14, 0.12, 0.11] }); };
  const puff = (x, z, c, a, size = 1.1) => SMOKE.emit({ x, y: rr(0.2, 1.2), z, vx: rr(-0.15, 0.15), vy: rr(0, 0.25), vz: rr(-0.15, 0.15), life: rr(1.4, 2.2), size: rr(0.8, 1.2) * size, grow: 0.3, a, c });
  // [частиц в секунду на клетку, что испускать]
  const ZK = {
    'wall-fire': [8, (x, z) => { const r = Math.random();
      if (r < 0.45) SPARK.emit({ x, y: rr(0.3, 1.6), z, vx: rr(-0.35, 0.35), vy: rr(0.8, 1.9), vz: rr(-0.35, 0.35), drag: 0.97, life: rr(0.8, 1.6), size: rr(0.04, 0.08), a: 1, c: pickOf(FIRE) }); // искры
      else if (r < 0.62) SMOKE.emit({ x, y: rr(1.5, 2.1), z, vx: rr(-0.1, 0.1), vy: rr(0.4, 0.8), life: rr(1.6, 2.6), size: rr(0.6, 1), grow: 0.8, a: 0.16, c: [0.12, 0.1, 0.09] }); // дым над пламенем
      else flame(x, z, 0.5); }], 'wall-wind': [9, (x, z) => SPARK.emit({ x, y: rr(0.1, 1.1), z, vx: rr(-2.5, 2.5), vy: rr(0, 0.8), vz: rr(-2.5, 2.5), drag: 0.94, life: rr(0.3, 0.6), size: rr(0.1, 0.2), a: 0.35, c: [0.8, 0.9, 1] })],
    'wall-blades': [8, (x, z) => SPARK.emit({ x, y: rr(0.2, 1.1), z, vx: rr(-1, 1), vz: rr(-1, 1), life: rr(0.12, 0.3), size: rr(0.08, 0.16), c: [1, 1, 1] })],
    'wall-force': [1.2, (x, z) => mote(x, z, [0.7, 0.5, 1])], 'wall-prism': [2.5, (x, z) => mote(x, z, hot([1, 1, 1], 1).setHSL(Math.random(), 0.9, 0.6).toArray())],
    dark: [2.6, (x, z) => puff(x, z, [0.01, 0.01, 0.02], 0.85, 1.15)], cloud: [1.7, (x, z) => puff(x, z, [0.72, 0.74, 0.78], 0.32, 1.2)], glyph: [1.5, (x, z) => mote(x, z, [1, 0.85, 0.45])],
  };
  const ZE = { fire: [6, (x, z) => flame(x, z, 0.7)], cold: [5, (x, z) => SPARK.emit({ x, y: rr(0.8, 1.6), z, vx: rr(-0.2, 0.2), vy: rr(-0.9, -0.4), vz: rr(-0.2, 0.2), life: rr(1, 1.8), size: rr(0.05, 0.1), a: 0.9, c: [0.9, 0.97, 1] })],
    poison: [1.2, (x, z, E) => puff(x, z, E.smoke, 0.3)], necrotic: [1.2, (x, z, E) => { puff(x, z, E.smoke, 0.4); mote(x, z, pickOf(E.c)); }],
    acid: [3, (x, z, E) => SPARK.emit({ x, y: 0.05, z, vy: rr(0.3, 0.9), life: rr(0.5, 1), size: rr(0.06, 0.14), a: 0.8, c: pickOf(E.c) })],
    lightning: [2, (x, z, E) => { for (let i = 0; i < 3; i++) SPARK.emit({ x, y: rr(0.2, 1), z, vx: rr(-2, 2), vy: rr(-1, 2), vz: rr(-2, 2), life: rr(0.1, 0.25), size: rr(0.05, 0.1), c: pickOf(E.c) }); }] };
  function emitZones(dt) {
    let budget = 70;
    // Духовные стражи: призрачные огни кружат вокруг заклинателя; призыв молнии — грозовая туча
    zones.forEach((z) => {
      if (!z.C) return;
      if (z.sig === 'guard') for (let i = 0; i < 6; i++) { const a = time * 1.5 + (i * Math.PI) / 3, r = z.C.r * 0.75; SPARK.emit({ x: z.C.x + Math.cos(a) * r, y: 0.7 + 0.25 * Math.sin(time * 3 + i), z: z.C.z + Math.sin(a) * r, life: rr(0.25, 0.45), size: rr(0.16, 0.28), grow: -0.3, a: 0.75, c: i % 2 ? [1, 0.92, 0.6] : [0.85, 0.95, 1] }); }
      if (z.sig === 'storm' && Math.random() < dt * 4) SMOKE.emit({ x: z.C.x + rr(-1, 1) * z.C.r, y: rr(3.2, 3.8), z: z.C.z + rr(-1, 1) * z.C.r, vx: rr(-0.1, 0.1), life: rr(2, 3), size: rr(1.4, 2.2), grow: 0.2, a: 0.55, c: [0.12, 0.13, 0.17] });
      if (z.sig === 'storm' && Math.random() < dt * 0.25) bolt(new THREE.Vector3(z.C.x + rr(-0.5, 0.5), 3.5, z.C.z + rr(-0.5, 0.5)), new THREE.Vector3(z.C.x, 0.05, z.C.z), [0.8, 0.9, 1], 0.35, 2);
    });
    zones.forEach((z) => {
      const K = ZK[z.kind] || (z.kind === 'zone' && (ZE[z.E.n] || [2, (x, zz, E) => mote(x, zz, pickOf(E.c))])); if (!K) return;
      z.acc = Math.min(40, z.acc + K[0] * (z.geo ? Math.max(1, z.cells.length * 0.8) : z.cells.length) * dt);
      while (z.acc >= 1 && budget-- > 0) {
        z.acc -= 1;
        if (z.geo) { const p = geoRandom(z.geo); K[1](p[0] + rr(-0.1, 0.1), p[1] + rr(-0.1, 0.1), z.E); continue; } // свободная стена — по своей линии
        const c = pickOf(z.cells); K[1](c[0] + Math.random(), c[1] + Math.random(), z.E);
      }
      // Жар над опасной стороной стены огня: прозрачные тёплые струйки поднимаются от земли и тают, изредка — искра
      if (z.kind === 'wall-fire' && (z.band || []).length) {
        z.hacc = Math.min(20, (z.hacc || 0) + 1.6 * z.band.length * dt);
        while (z.hacc >= 1 && budget-- > 0) {
          z.hacc -= 1; const c = pickOf(z.band), x = c[0] + Math.random(), y = c[1] + Math.random();
          if (Math.random() < 0.8) SMOKE.emit({ x, y: 0.08, z: y, vx: rr(-0.05, 0.05), vy: rr(0.35, 0.6), vz: rr(-0.05, 0.05), life: rr(1.1, 1.7), size: rr(0.45, 0.75), grow: 0.5, a: 0.07, c: [1, 0.5, 0.2] });
          else SPARK.emit({ x, y: 0.1, z: y, vx: rr(-0.2, 0.2), vy: rr(0.5, 1.1), vz: rr(-0.2, 0.2), drag: 0.97, life: rr(0.6, 1.1), size: rr(0.03, 0.06), a: 0.9, c: pickOf(FIRE) });
        }
      }
    });
  }
  // ---------- Длительные зоны: живая заливка и узнаваемый вид ----------
  const zoneTime = { value: 0 };
  // Стиль заливки: 0 — свечение цвета заклинания, 1 — тьма, 2 — серый туман, 3 — ядовитый туман, 4 — огонь, 5 — изморозь, 6 — свет
  function zStyle(z) {
    if (z.kind === 'dark') return 1;
    if (z.kind === 'cloud') return /зловон|stinking|яд/i.test(z.n) ? 3 : 2;
    return { fire: 4, cold: 5, poison: 3, acid: 3, radiant: 6, heal: 6 }[z.E.n] ?? 0;
  }
  const fillMat = (col, k) => new THREE.ShaderMaterial({
    uniforms: { uTime: zoneTime, uCol: { value: new THREE.Color(col) }, uK: { value: k } },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `#define OCT 4
      uniform float uTime, uK; uniform vec3 uCol; varying vec3 vW;
      ${GLSL_NOISE}
      void main(){
        vec2 p = vW.xz; float n = fbm(p * 0.9 + vec2(uTime * 0.12, -uTime * 0.09)), m = fbm(p * 2.3 - vec2(uTime * 0.2, uTime * 0.05));
        vec3 c = uCol; float a = 0.16 + 0.22 * n; float add = 1.0;
        if (uK < 0.5) { a = 0.1 + 0.25 * smoothstep(0.35, 0.8, n * m * 1.8); c *= 1.6; }
        else if (uK < 1.5) { c = vec3(0.0); a = 0.62 + 0.3 * n; add = 0.0; }
        else if (uK < 2.5) { c = vec3(0.78, 0.8, 0.84); a = 0.22 + 0.35 * n * m; add = 0.0; }
        else if (uK < 3.5) { c = mix(vec3(0.35, 0.55, 0.12), vec3(0.55, 0.75, 0.2), m); a = 0.2 + 0.32 * n; add = 0.0; }
        else if (uK < 4.5) { float e = smoothstep(0.55, 0.9, m) * (0.6 + 0.4 * sin(uTime * 3.0 + n * 9.0)); c = mix(vec3(0.6, 0.12, 0.02), vec3(1.0, 0.55, 0.15), e) * 1.8; a = 0.18 + 0.5 * e; }
        else if (uK < 5.5) { float v = vor(p * 3.0, uTime * 0.3); c = vec3(0.75, 0.9, 1.0) * 1.4; a = 0.14 + 0.35 * smoothstep(0.12, 0.0, v); }
        else { c = vec3(1.0, 0.92, 0.6) * 1.6; a = 0.08 + 0.25 * n; }
        gl_FragColor = vec4(c * (add > 0.5 ? a : 1.0), a);
      }`,
    transparent: true, depthWrite: false, toneMapped: false,
  });
  function cellsGeo(cells, y) {
    const pos = [], idx = [];
    cells.forEach(([x, z], i) => { pos.push(x, y, z, x + 1, y, z, x, y, z + 1, x + 1, y, z + 1); const b = i * 4; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
  }
  // Узор паутины на холсте — для «Паутины»
  const webTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.strokeStyle = 'rgba(240,240,240,.85)'; g.lineWidth = 1.4;
    for (let k = 0; k < 3; k++) { const cx = 40 + k * 90, cy = 60 + ((k * 77) % 140); for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * 140, cy + Math.sin(a) * 140); g.stroke(); }
      for (let r = 10; r < 140; r += 11) { g.beginPath(); for (let i = 0; i <= 9; i++) { const a = (i / 9) * Math.PI * 2, q = r + Math.sin(i * 3 + r) * 3; if (i) g.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q); else g.moveTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q); } g.stroke(); } }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const vineMat = new THREE.MeshStandardMaterial({ color: 0x4f8a2c, roughness: 0.8, emissive: 0x0c1a06 }), bladeMat = new THREE.MeshStandardMaterial({ color: 0xd8dde4, metalness: 1, roughness: 0.25, emissive: 0x334455 }), bladeG = new THREE.BoxGeometry(0.34, 0.02, 0.07);
  const pillarMat = new THREE.ShaderMaterial({
    uniforms: { uTime: zoneTime },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `#define OCT 3
      uniform float uTime; varying vec2 vUv;
      ${GLSL_NOISE}
      void main(){ float n = fbm(vec2(vUv.x * 8.0, vUv.y * 3.0 - uTime * 0.8)); float a = (1.0 - vUv.y) * (0.25 + 0.35 * n) * smoothstep(0.0, 0.05, vUv.y);
        gl_FragColor = vec4(vec3(0.75, 0.88, 1.0) * a * 2.2, a); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
  });
  const domeMat = new THREE.ShaderMaterial({
    uniforms: { uTime: zoneTime },
    vertexShader: `varying vec3 vP; varying vec3 vN; varying vec3 vV; void main(){ vP = position; vec4 w = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `#define OCT 4
      uniform float uTime; varying vec3 vP; varying vec3 vN; varying vec3 vV;
      ${GLSL_NOISE}
      void main(){ float fr = abs(dot(normalize(vN), normalize(vV))); vec2 sp = vec2(atan(vP.z, vP.x) * 2.0, vP.y * 2.0);
        float n = fbm(sp + vec2(uTime * 0.25, -uTime * 0.15)); float a = clamp(0.55 + 0.35 * n + 0.25 * fr, 0.0, 0.95);
        gl_FragColor = vec4(vec3(0.02, 0.015, 0.03) + vec3(0.12, 0.05, 0.18) * pow(1.0 - fr, 3.0), a); }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  function buildFills() {
    fillBox.children.slice().forEach((m) => { fillBox.remove(m); m.traverse((o) => { if (o.userData.own) { o.geometry.dispose(); if (o.material.dispose && o.userData.ownMat) o.material.dispose(); } }); });
    zones.forEach((z) => {
      if (/^wall-/.test(z.kind)) return;
      const xs = z.cells.map((c) => c[0]), ys = z.cells.map((c) => c[1]);
      const C = { x: (Math.min(...xs) + Math.max(...xs) + 1) / 2, z: (Math.min(...ys) + Math.max(...ys) + 1) / 2, r: (Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) + 1) / 2 };
      z.C = C; const n = String(z.n || '').toLowerCase();
      z.sig = /духовн.*страж|spirit guard/.test(n) ? 'guard' : /призыв молни|call lightning/.test(n) ? 'storm' : '';
      // Заливка клеток
      const fm = new THREE.Mesh(cellsGeo(z.cells, 0.014), fillMat(z.color, zStyle(z))); fm.renderOrder = 2; fm.userData.own = fm.userData.ownMat = true; fillBox.add(fm);
      // Узнаваемые заклинания
      if (/лунн.*луч|moonbeam/.test(n)) { const g = new THREE.CylinderGeometry(C.r * 0.95, C.r, 7, 32, 1, true); g.translate(0, 3.5, 0); const m = new THREE.Mesh(g, pillarMat); m.position.set(C.x, 0, C.z); m.userData.own = true; m.renderOrder = 6; fillBox.add(m); }
      if (/^тьма$|darkness/.test(n)) { const g = new THREE.SphereGeometry(C.r, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2); const m = new THREE.Mesh(g, domeMat); m.position.set(C.x, 0, C.z); m.userData.own = true; m.renderOrder = 7; fillBox.add(m); }
      if (/паутин|^web$/.test(n)) { const m = new THREE.Mesh(cellsGeo(z.cells, 0.03), new THREE.MeshBasicMaterial({ map: webTex, transparent: true, opacity: 0.8, depthWrite: false })); m.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(z.cells.flatMap(([x, y]) => [x / 3, y / 3, (x + 1) / 3, y / 3, x / 3, (y + 1) / 3, (x + 1) / 3, (y + 1) / 3]), 2)); m.userData.own = m.userData.ownMat = true; fillBox.add(m);
        // нити между клетками — к ближайшим вершинам
      }
      if (/опутыван|entangle|шипы|spike growth/.test(n)) z.cells.forEach(([x, y]) => { for (let k = 0; k < 7; k++) { const m = new THREE.Mesh(thornG, vineMat); m.position.set(x + 0.1 + rnd(x, y, k) * 0.8, 0.22, y + 0.1 + rnd(y, x, k + 5) * 0.8); m.scale.set(1.1, 0.6 + rnd(x, y, k + 9) * 0.6, 1.1); m.rotation.set((rnd(x, y, k + 20) - 0.5) * 1.4, rnd(x, y, k + 3) * 6, (rnd(x, y, k + 30) - 0.5) * 1.4); m.castShadow = true; fillBox.add(m); } });
      if (/облак.*кинжал|cloud of daggers/.test(n)) { const grp = new THREE.Group(); grp.position.set(C.x, 0.7, C.z); grp.userData.spin = 5;
        for (let i = 0; i < 9; i++) { const m = new THREE.Mesh(bladeG, bladeMat); const a = (i / 9) * Math.PI * 2, r = C.r * (0.35 + 0.4 * ((i * 37) % 10) / 10); m.position.set(Math.cos(a) * r, (i % 3 - 1) * 0.22, Math.sin(a) * r); m.rotation.y = -a; m.rotation.z = (i % 2 ? 0.5 : -0.4); grp.add(m); }
        fillBox.add(grp); }
    });
  }

  // ---------- Волшебная стрела: три светящихся снаряда по дуге к целям ----------
  function missiles(fromId, toIds, color) {
    const TA = toks.get(fromId); if (!TA || !toIds.length) return;
    const E = elOf(color || '#9a70f0'), a = new THREE.Vector3(TA.pos.x, TA.top * 0.75, TA.pos.z);
    if (TA.anim && TA.anim.acts.cast) play(TA, 'cast', 0.06, 0.3);
    for (let i = 0; i < 3; i++) {
      const T = toks.get(toIds[i % toIds.length]); if (!T) continue;
      const b = new THREE.Vector3(T.pos.x, T.top * 0.6, T.pos.z), side = (i - 1) * 1.1, d = b.clone().sub(a), dur = Math.min(0.9, 0.35 + d.length() * 0.05);
      const perp = new THREE.Vector3(-d.z, 0, d.x).normalize().multiplyScalar(side), mid = a.clone().lerp(b, 0.5).add(perp).add(new THREE.Vector3(0, 0.8 + Math.abs(side) * 0.3, 0));
      const orb = new THREE.Mesh(orbG, new THREE.MeshBasicMaterial({ color: hot(E.c[0], 3.2), toneMapped: false })); orb.scale.setScalar(0.8); scene.add(orb);
      const p = new THREE.Vector3(), q1 = new THREE.Vector3(), q2 = new THREE.Vector3();
      addFx({ dur, delay: i * 0.12, update() {
        const f = Math.max(0, Math.min(1, this.t / dur)); q1.lerpVectors(a, mid, f); q2.lerpVectors(mid, b, f); p.lerpVectors(q1, q2, f); orb.position.copy(p);
        for (let k = 0; k < 4; k++) SPARK.emit({ x: p.x, y: p.y, z: p.z, vx: rr(-0.3, 0.3), vy: rr(-0.2, 0.3), vz: rr(-0.3, 0.3), life: rr(0.2, 0.4), size: rr(0.1, 0.2), grow: -0.3, c: pickOf(E.c) });
      }, end() { scene.remove(orb); orb.material.dispose(); impact(b, E, false); } });
    }
    kick(1800);
  }
  // ---------- Лечение: тёплый свет и искры, поднимающиеся вокруг фигурки ----------
  function healFx(id) {
    const T = toks.get(id); if (!T) return;
    const E = elOf('#5a9e5a'), s = T.t.size, x = T.pos.x, z = T.pos.z;
    for (let i = 0; i < 60; i++) { const a = rr(0, 6.283), r = rr(0.25, 0.55) * s; SPARK.emit({ x: x + Math.cos(a) * r, y: rr(0, 0.4), z: z + Math.sin(a) * r, vx: -Math.cos(a) * 0.15, vy: rr(0.8, 1.8), vz: -Math.sin(a) * 0.15, drag: 0.97, life: rr(0.7, 1.3), size: rr(0.08, 0.18), a: 0.85, c: i % 3 ? [0.65, 1, 0.55] : [1, 0.92, 0.55] }); }
    ringWave(x, z, 0.6 * s, [0.6, 1, 0.5]); glow(0x9dff8a, 12, 4, x, 1, z, 0.9); rune(id, '#5a9e5a'); kick(1500);
  }
  // ---------- Град: льдинки падают с неба в круг ----------
  function hail(x, z, r) {
    for (let i = 0; i < 140; i++) { const a = rr(0, 6.283), d = Math.sqrt(Math.random()) * r; SPARK.emit({ x: x + Math.cos(a) * d, y: rr(4, 7), z: z + Math.sin(a) * d, vy: -rr(9, 13), gy: -6, life: rr(0.45, 0.65), size: rr(0.1, 0.2), a: 0.95, c: [0.85, 0.95, 1] }); }
    shake = Math.max(shake, 0.25);
  }
  // ---------- Остатки на полу: тлеющие угли, кислотная лужа, изморозь ----------
  const RES = [], resTex = {};
  function resTexOf(kind) {
    if (resTex[kind]) return resTex[kind];
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    for (let i = 0; i < 90; i++) {
      const a = Math.random() * 6.283, d = Math.pow(Math.random(), 0.7) * 110, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, q = 6 + Math.random() * 22, gr = g.createRadialGradient(x, y, 0, x, y, q);
      const col = kind === 'fire' ? `255,${90 + Math.random() * 90 | 0},20` : kind === 'acid' ? `120,${190 + Math.random() * 50 | 0},40` : `${200 + Math.random() * 40 | 0},235,255`;
      gr.addColorStop(0, `rgba(${col},${kind === 'cold' ? 0.5 : 0.8})`); gr.addColorStop(1, `rgba(${col},0)`); g.fillStyle = gr; g.fillRect(x - q, y - q, q * 2, q * 2);
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return (resTex[kind] = t);
  }
  function residue(x, z, r, kind) {
    if (!['fire', 'acid', 'cold', 'poison'].includes(kind)) return;
    const k = kind === 'poison' ? 'acid' : kind, life = k === 'fire' ? 7 : 12;
    const m = new THREE.Mesh(runeGeo, new THREE.MeshBasicMaterial({ map: resTexOf(k), transparent: true, opacity: 0, depthWrite: false, blending: k === 'acid' ? THREE.NormalBlending : THREE.AdditiveBlending, toneMapped: false, color: k === 'fire' ? 0xffffff : 0xdddddd }));
    m.scale.set(r * 2, 1, r * 2); m.position.set(x, 0.018, z); m.rotation.y = rr(0, 6.283); m.renderOrder = 2; scene.add(m);
    RES.push({ m, t: 0, life, k, x, z, r });
    while (RES.length > 16) { const o = RES.shift(); scene.remove(o.m); o.m.material.dispose(); }
  }
  function runResidue(dt) {
    for (let i = RES.length - 1; i >= 0; i--) {
      const o = RES[i]; o.t += dt; const f = o.t / o.life;
      o.m.material.opacity = Math.min(1, o.t * 3) * (o.k === 'fire' ? Math.max(0, 1 - f) * (0.75 + 0.25 * Math.sin(time * 7 + i)) : Math.max(0, 1 - Math.max(0, f - 0.6) / 0.4));
      if (o.k === 'acid' && Math.random() < dt * 6) SMOKE.emit({ x: o.x + rr(-0.6, 0.6) * o.r, y: 0.1, z: o.z + rr(-0.6, 0.6) * o.r, vy: rr(0.2, 0.5), life: rr(1, 1.8), size: rr(0.3, 0.6), grow: 0.5, a: 0.3, c: [0.45, 0.6, 0.2] });
      if (o.k === 'fire' && Math.random() < dt * 10 * (1 - f)) SPARK.emit({ x: o.x + rr(-0.7, 0.7) * o.r, y: 0.05, z: o.z + rr(-0.7, 0.7) * o.r, vy: rr(0.3, 0.9), life: rr(0.4, 0.9), size: rr(0.05, 0.1), c: [1, 0.55, 0.15] });
      if (o.k === 'cold' && Math.random() < dt * 4) SPARK.emit({ x: o.x + rr(-0.7, 0.7) * o.r, y: 0.06, z: o.z + rr(-0.7, 0.7) * o.r, life: rr(0.2, 0.5), size: rr(0.06, 0.12), c: [0.9, 0.97, 1] });
      if (f >= 1) { scene.remove(o.m); o.m.material.dispose(); RES.splice(i, 1); }
    }
    return RES.length > 0;
  }
  // ---------- Нити концентрации: от заклинателя к зоне или цели бегут огоньки ----------
  const threadMat = new THREE.ShaderMaterial({
    uniforms: { uTime: zoneTime },
    vertexShader: `attribute float aU; attribute vec3 aCol; varying float vU; varying vec3 vC; void main(){ vU = aU; vC = aCol; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uTime; varying float vU; varying vec3 vC;
      void main(){ float pulse = pow(0.5 + 0.5 * sin(vU * 18.0 - uTime * 6.0), 6.0); float a = (0.25 + 0.75 * pulse) * smoothstep(0.0, 0.06, vU) * smoothstep(1.0, 0.85, vU);
        gl_FragColor = vec4(vC * (0.8 + 2.0 * pulse) * a, a); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  });
  let threadMesh = null, linkC = null, linkT = -9;
  function threads() {
    if (!linkC || time - linkT > 0.5) { linkC = api.links ? api.links() : []; linkT = time; }
    const L = linkC.map((k) => {
      const A = toks.get(k.from); if (!A) return null;
      const B = k.to ? toks.get(k.to) : null; if (k.to && !B) return null;
      return { a: new THREE.Vector3(A.pos.x, A.top * 0.8, A.pos.z), b: B ? new THREE.Vector3(B.pos.x, B.top * 0.7, B.pos.z) : new THREE.Vector3(k.x, 0.15, k.y), c: new THREE.Color(k.color) };
    }).filter(Boolean);
    if (!L.length) { if (threadMesh) { scene.remove(threadMesh); threadMesh.geometry.dispose(); threadMesh = null; } return false; }
    const N = 24, W = 0.035, pos = [], u = [], col = [], idx = [];
    L.forEach((l, li) => {
      const mid = l.a.clone().lerp(l.b, 0.5); mid.y += 0.6 + l.a.distanceTo(l.b) * 0.08;
      for (let i = 0; i <= N; i++) {
        const f = i / N, p = l.a.clone().multiplyScalar((1 - f) * (1 - f)).add(mid.clone().multiplyScalar(2 * f * (1 - f))).add(l.b.clone().multiplyScalar(f * f));
        pos.push(p.x, p.y + W, p.z, p.x, p.y - W, p.z); u.push(f, f); col.push(l.c.r, l.c.g, l.c.b, l.c.r, l.c.g, l.c.b);
        if (i) { const b = li * (N + 1) * 2 + (i - 1) * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
      }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aU', new THREE.Float32BufferAttribute(u, 1)); g.setAttribute('aCol', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
    if (!threadMesh) { threadMesh = new THREE.Mesh(g, threadMat); threadMesh.frustumCulled = false; threadMesh.renderOrder = 8; threadMat.side = THREE.DoubleSide; scene.add(threadMesh); }
    else { threadMesh.geometry.dispose(); threadMesh.geometry = g; }
    return true;
  }

  // ---------- Ауры защитных заклинаний ----------
  // Почти прозрачная сфера вокруг фигурки: свечение по краю (френель), живой узор внутри по виду заклинания
  const auraGeo = new THREE.SphereGeometry(1, 40, 24), AURA_K = { fire: 0, ice: 1, holy: 2, force: 3, stone: 4 };
  const auraMat = (col, kind) => new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uCol: { value: new THREE.Color(col) }, uK: { value: AURA_K[kind] ?? 3 }, uGlow: { value: glowK ? 2.2 : 1.3 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){ vP = position; vec4 w = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `#define OCT 3
      uniform float uTime, uK, uGlow; uniform vec3 uCol; varying vec3 vN; varying vec3 vV; varying vec3 vP;
      ${GLSL_NOISE}
      void main(){
        float fr = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.4);
        vec2 sp = vec2(atan(vP.z, vP.x) * 1.9, vP.y * 2.6);
        float n, a;
        if (uK < 0.5) { n = fbm(sp * 1.4 + vec2(0.0, -uTime * 1.6)); a = 0.08 + fr * 0.75 + smoothstep(0.45, 0.85, n) * 0.55 * (0.6 + 0.4 * vP.y); }        // огонь: языки ползут вверх
        else if (uK < 1.5) { n = vor(sp * 2.2, uTime * 0.6); a = 0.06 + fr * 0.8 + smoothstep(0.12, 0.0, n) * 0.5; }                                         // лёд: искрящиеся грани
        else if (uK < 2.5) { n = fbm(sp + vec2(uTime * 0.3, 0.0)); a = 0.05 + fr * 0.65 + n * 0.15; }                                                           // свет: мягкое сияние
        else if (uK < 3.5) { vec2 h = sp * 3.0; n = abs(fract(h.x + 0.5 * floor(h.y)) - 0.5) + abs(fract(h.y) - 0.5); a = 0.05 + fr * 0.8 + smoothstep(0.08, 0.0, abs(n - 0.5)) * 0.25 * (0.6 + 0.4 * sin(uTime * 2.0 + vP.y * 6.0)); } // сила: соты
        else { n = fbm(sp * 2.0); a = 0.04 + fr * 0.5 + n * 0.08; }                                                                                             // камень, кора: едва заметно
        vec3 c = uCol * (0.6 + 0.8 * fr) * uGlow;
        gl_FragColor = vec4(c * a, a);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
  });
  function auraSet(T, t) {
    const key = t.aura ? `${t.aura.c}|${t.aura.k}|${t.size}` : '';
    if (key === (T.auraKey || '')) return;
    T.auraKey = key;
    if (T.aura) { T.root.remove(T.aura); T.aura.material.dispose(); T.aura = null; }
    if (!t.aura) return;
    const r = 0.56 * t.size;
    T.aura = new THREE.Mesh(auraGeo, auraMat(t.aura.c, t.aura.k)); T.aura.scale.set(r, Math.max(r, (T.top || 1) * 0.62), r); T.aura.renderOrder = 4;
    T.auraY = Math.max(r, (T.top || 1) * 0.62) * 0.92; T.aura.position.y = T.auraY; T.root.add(T.aura);
  }

  // ---------- Состояния на фигурках ----------
  // Ошеломлён — звёзды кружат над головой; очарован — розовые искры; отравлен — зелёная дымка; испуган — дрожит, над ним тёмные клочья;
  // парализован — замер, по телу бегут голубые разряды; окаменел — серый камень, замер; схвачен — цепь, опутан — две цепи;
  // лежит ничком — фигурка лежит; ослеплён — тёмная пелена у глаз; невидим — почти прозрачный, мерцает; недееспособен — бледная спираль
  const NOCS = new Set();
  const chainGeo = new THREE.TorusGeometry(1, 0.045, 6, 28);
  const chainMat = new THREE.MeshStandardMaterial({ color: 0x8f949c, metalness: 0.85, roughness: 0.35 });
  function chainSet(T, t) {
    const cs = new Set(t.cond || []); T.cs = cs;
    const n = cs.has('restrained') ? 2 : cs.has('grappled') ? 1 : 0, key = `${n}|${t.size}|${T.top}`;
    if (key === T.chainKey) return; T.chainKey = key;
    if (T.chain) { T.fig.remove(T.chain); T.chain.children.forEach((o) => o.material.dispose()); T.chain = null; }
    if (!n) return;
    T.chain = new THREE.Group();
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(chainGeo, chainMat.clone()), r = 0.26 * t.size;
      m.scale.set(r, r, r * 1.6); m.rotation.x = Math.PI / 2 + (i ? -0.22 : 0.18); m.rotation.y = i ? 0.3 : -0.2;
      m.position.y = (T.top || 1) * (n === 1 ? 0.52 : i ? 0.62 : 0.34); m.castShadow = true; T.chain.add(m);
    }
    T.fig.add(T.chain);
  }
  // Свои материалы фигурки (модели делят материалы между собой) — для прозрачности и камня
  function matFx(T) {
    const cs = T.cs || NOCS, stone = cs.has('petrified') ? 1 : 0, inv = cs.has('invisible');
    const op = inv ? 0.26 + 0.08 * Math.sin(time * 5) : T.op ?? 1;
    if (T.anim) T.anim.mixer.timeScale = stone || cs.has('paralyzed') ? 0 : 1;
    if (T.matBody !== T.body) {
      if (op === 1 && !stone && !T.matBody) return;
      T.matBody = T.body; T.stoneU = T.stoneU || { value: 0 }; T.cmats = T.cmats || [];
      T.body.traverse((o) => {
        if (!o.isMesh || !o.material || Array.isArray(o.material)) return;
        const m = o.userData.own ? o.material : o.material.clone(); if (!o.userData.own) { o.material = m; T.cmats.push(m); }
        const U = T.stoneU;
        m.onBeforeCompile = (sh) => {
          sh.uniforms.uStone = U;
          sh.fragmentShader = 'uniform float uStone;\n' + sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(dot(gl_FragColor.rgb, vec3(.3,.59,.11))) * vec3(1.08,1.04,.96) + .03, uStone);');
        };
        m.customProgramCacheKey = () => 'stone3'; m.needsUpdate = true;
      });
      T.allMats = []; T.body.traverse((o) => { if (o.isMesh && o.material && !Array.isArray(o.material)) T.allMats.push(o.material); });
      T.lastOp = -1;
    }
    T.stoneU.value += (stone - T.stoneU.value) * 0.15;
    if (Math.abs(op - T.lastOp) > 0.005) { T.lastOp = op; T.allMats.forEach((m) => { m.transparent = op < 1; m.opacity = op; m.depthWrite = op > 0.5; }); }
  }
  function condStep(T, t, cs, dt) {
    const s = t.size, x = T.root.position.x, z = T.root.position.z, L = Math.max(T.lie, T.pr || 0);
    const head = T.root.position.y + T.fig.position.y + (T.top || 1) * (1 - L * 0.75), mid = T.root.position.y + T.fig.position.y + (T.top || 1) * 0.5 * (1 - L * 0.6);
    const R = (k) => Math.random() < dt * k, j = (a) => rr(-a, a) * s;
    if (cs.has('stunned')) for (let i = 0; i < 3; i++) { const a = time * 3.2 + (i * Math.PI * 2) / 3; SPARK.emit({ x: x + Math.cos(a) * 0.24 * s, y: head + 0.16 + Math.sin(time * 6 + i) * 0.03, z: z + Math.sin(a) * 0.24 * s, life: 0.2, size: 0.19, grow: -0.5, a: 1, c: [1, 0.86, 0.35] }); }
    if (cs.has('charmed') && R(7)) SPARK.emit({ x: x + j(0.2), y: head - 0.05, z: z + j(0.2), vy: 0.45, vx: j(0.1), life: rr(0.8, 1.2), size: rr(0.1, 0.17), a: 0.85, c: [1, 0.42, 0.72] });
    if (cs.has('poisoned') && R(5)) SMOKE.emit({ x: x + j(0.25), y: mid + rr(-0.3, 0.2), z: z + j(0.25), vy: 0.12, life: rr(1.2, 1.8), size: rr(0.35, 0.55) * s, grow: 0.25, a: 0.32, c: [0.36, 0.62, 0.16] });
    if (cs.has('frightened')) { T.fig.position.x += Math.sin(time * 47) * 0.012 * s; if (R(3)) SMOKE.emit({ x: x + j(0.15), y: head + 0.05, z: z + j(0.15), vy: 0.3, life: rr(0.9, 1.3), size: rr(0.25, 0.4), grow: 0.2, a: 0.45, c: [0.2, 0.12, 0.3] }); }
    if (cs.has('paralyzed') && R(14)) { const a = Math.random() * 6.28, r = 0.2 * s; SPARK.emit({ x: x + Math.cos(a) * r, y: mid + rr(-0.5, 0.5) * (T.top || 1) * 0.8, z: z + Math.sin(a) * r, vx: j(0.6), vy: rr(-0.4, 0.4), vz: j(0.6), drag: 0.85, life: rr(0.1, 0.22), size: rr(0.06, 0.12), a: 1, c: [0.6, 0.85, 1] }); }
    if (cs.has('petrified') && R(0.8)) SMOKE.emit({ x: x + j(0.25), y: rr(0.05, 0.3), z: z + j(0.25), vy: 0.05, life: 1.6, size: 0.3, grow: 0.2, a: 0.25, c: [0.55, 0.53, 0.5] });
    if (cs.has('blinded')) for (let i = 0; i < 2; i++) { const a = time * 2 + i * Math.PI + rr(-0.3, 0.3); if (R(16)) SMOKE.emit({ x: x + Math.cos(a) * 0.15 * s, y: head - 0.1 * s, z: z + Math.sin(a) * 0.15 * s, life: 0.5, size: 0.2 * s, a: 0.55, c: [0.03, 0.03, 0.04] }); }
    if (cs.has('invisible') && R(4)) SPARK.emit({ x: x + j(0.22), y: mid + rr(-0.4, 0.4), z: z + j(0.22), life: rr(0.3, 0.6), size: 0.07, a: 0.6, c: [0.8, 0.9, 1] });
    if (cs.has('unconscious') && R(1.4)) SPARK.emit({ x: x + 0.1, y: head + 0.1, z, vy: 0.3, vx: 0.12, life: 1.6, size: 0.14, grow: 0.08, a: 0.7, c: [0.85, 0.9, 1] });
    if (cs.has('incapacitated') && !cs.has('stunned')) { const a = time * 2.4; SPARK.emit({ x: x + Math.cos(a) * 0.2 * s, y: head + 0.1 + 0.04 * Math.sin(time * 1.3), z: z + Math.sin(a) * 0.2 * s, life: 0.35, size: 0.08, a: 0.6, c: [0.75, 0.6, 1] }); }
    if (cs.has('stunned') && T.anim) T.fig.rotation.z = Math.sin(time * 2.3) * 0.07;
    if (T.chain) T.chain.children.forEach((m, i) => { m.rotation.z = time * (i ? -0.6 : 0.5); });
    return true;
  }

  // ---------- Стена огня: живые языки пламени вдоль клеток ----------
  // Языки — плоскости, всегда повёрнутые к камере (сверху не превращаются в полоски), у каждого свой шум, рост и мерцание;
  // под стеной — тлеющие угли и тёплое свечение земли, гаснущее с расстоянием
  const fireTime = { value: 0 };
  const fireMat = new THREE.ShaderMaterial({
    uniforms: { uTime: fireTime, uGlow: { value: 1 } },
    vertexShader: `attribute vec3 iPos; attribute vec3 iSz; uniform float uTime; varying vec2 vUv; varying float vSeed;
      void main(){ vUv = uv; vSeed = iSz.z;
        float fl = 1.0 + 0.13 * sin(uTime * 6.7 + iSz.z * 31.0) * sin(uTime * 3.9 + iSz.z * 17.0);
        vec4 mv = viewMatrix * vec4(iPos, 1.0);
        mv.xy += vec2(position.x * iSz.x, (position.y - 0.1) * iSz.y * fl);
        gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `#define OCT 4
      uniform float uTime, uGlow; varying vec2 vUv; varying float vSeed;
      ${GLSL_NOISE}
      void main(){
        float y = vUv.y, s = vSeed * 23.0;
        float n1 = fbm(vec2(vUv.x * 1.6 + s, y * 1.4 - uTime * 1.9 + s));
        float n2 = fbm(vec2(vUv.x * 4.0 - s, y * 3.2 - uTime * 3.1));
        // Язык качается и изгибается целиком, верх рвётся шумом на клочья
        float x = vUv.x - 0.5 + (n1 - 0.5) * 0.7 * y + sin(uTime * 1.7 + s + y * 3.0) * 0.08 * y;
        float w = 0.44 * pow(max(1.0 - y, 0.0), 0.6) * smoothstep(0.0, 0.2, y) + 0.001;
        float f = (1.0 - abs(x) / w) * 1.1 + (n2 - 0.5) * (0.7 + 1.1 * y) - y * 0.45;
        float a = smoothstep(0.0, 0.38, f) * smoothstep(0.0, 0.12, y);
        if (a < 0.003) discard;
        vec3 c = mix(vec3(0.45, 0.03, 0.0), vec3(0.95, 0.3, 0.02), smoothstep(0.0, 0.5, f));
        c = mix(c, vec3(1.0, 0.62, 0.18), smoothstep(0.5, 0.95, f) * (1.0 - y * 0.8));
        c = mix(c, vec3(1.0, 0.88, 0.55), smoothstep(1.0, 1.35, f) * (1.0 - y));
        // Обычное наложение, а не сложение: где языки стоят друг за другом (стена вдоль взгляда), огонь не выгорает в белое
        gl_FragColor = vec4(c * mix(0.95, 1.15, uGlow), a * 0.92);
      }`,
    transparent: true, depthWrite: false, toneMapped: false,
  });
  const fireQuad = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  // Мягкий ореол за пламенем (складывается со светом — даёт сияние и подсвечивает воздух над стеной)
  const fireHalo = new THREE.ShaderMaterial({
    uniforms: { uTime: fireTime, uGlow: { value: 1 } },
    vertexShader: fireMat.vertexShader,
    fragmentShader: `uniform float uTime, uGlow; varying vec2 vUv; varying float vSeed;
      void main(){
        vec2 p = (vUv - vec2(0.5, 0.36)) * vec2(1.0, 0.8); float r = length(p) * 2.0;
        float a = pow(max(1.0 - r, 0.0), 2.2) * (0.85 + 0.15 * sin(uTime * 5.0 + vSeed * 40.0));
        gl_FragColor = vec4(vec3(1.0, 0.42, 0.1) * a * mix(0.4, 0.5, uGlow), 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  });
  // Земля у стены: угли под самим пламенем и тёплый отсвет вокруг
  const fireGround = new THREE.ShaderMaterial({
    uniforms: { uTime: fireTime, uGlow: { value: 1 } },
    vertexShader: `attribute float aD; attribute float aH; varying float vD; varying float vH; varying vec2 vW; void main(){ vD = aD; vH = aH; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `#define OCT 4
      uniform float uTime, uGlow; varying float vD; varying float vH; varying vec2 vW;
      ${GLSL_NOISE}
      void main(){
        float n = fbm(vW * 2.2 + vec2(uTime * 0.15, -uTime * 0.25)), m = fbm(vW * 6.0 - vec2(0.0, uTime * 0.4));
        float fl = 0.85 + 0.15 * sin(uTime * 7.0 + n * 5.0) * sin(uTime * 4.1);
        float glow = exp(-vD * 1.4) * fl * (0.6 + 0.4 * n);
        float coal = smoothstep(0.6, 0.15, vD) * smoothstep(0.42, 0.75, m) * (0.7 + 0.5 * sin(uTime * 3.0 + m * 12.0));
        vec3 c = vec3(1.0, 0.38, 0.08) * glow * 0.9 + mix(vec3(0.7, 0.08, 0.0), vec3(1.0, 0.6, 0.15), m) * coal * mix(0.9, 1.6, uGlow);
        // Опасная сторона: жар — раскалённая земля, сильнее у пламени, к краю полосы слабее, за краем гаснет;
        // по ней от стены бегут дрожащие волны горячего воздуха
        float h = smoothstep(0.0, 1.0, vH);
        float q = fbm(vW * 1.6 + vec2(uTime * 0.35, uTime * 0.2));
        float wave = 0.5 + 0.5 * sin(vD * 7.0 - uTime * 3.2 + q * 7.0);
        float heat = h * mix(0.38, 1.0, exp(-vD * 0.55)) * (0.72 + 0.28 * wave) * (0.8 + 0.4 * q);
        c += mix(vec3(0.9, 0.16, 0.03), vec3(1.0, 0.42, 0.1), exp(-vD * 0.8)) * heat * 0.5;
        gl_FragColor = vec4(c, 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  });
  // Расстояние до свободной стены и сторона — как wallDist в table.js (кольцо: +1 внутри; ломаная: +1 слева по ходу)
  function geoSide(G, px, py) {
    if (G.ring) { const d = Math.hypot(px - G.cx, py - G.cy); return { d: Math.abs(d - G.r), side: d < G.r ? 1 : -1 }; }
    const P = G.pts || []; let best = { d: Infinity, side: 0 };
    for (let i = 1; i < P.length; i++) {
      const [ax, ay] = P[i - 1], [bx, by] = P[i], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1e-9, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
      const d = Math.hypot(px - ax - dx * t, py - ay - dy * t);
      if (d < best.d) best = { d, side: Math.sign(dx * (py - ay) - dy * (px - ax)) || 1 };
    }
    return best;
  }
  function fireCurtain(cells, band = [], geo = null, side = 1, bandR = 2) {
    if (!cells.length) return;
    fireMat.uniforms.uGlow.value = fireGround.uniforms.uGlow.value = fireHalo.uniforms.uGlow.value = glowK ? 1 : 0.3;
    // Свободная стена — пламя ровно по её линии; старая (по клеткам) — цепочки соседних клеток (в т.ч. по диагонали)
    const runs = []; let run = [];
    if (geo) runs.push(...geoLines(geo));
    else {
      cells.forEach(([x, y], i) => {
        const p = cells[i - 1];
        if (p && Math.max(Math.abs(p[0] - x), Math.abs(p[1] - y)) > 1) { runs.push(run); run = []; }
        run.push([x + 0.5, y + 0.5]);
      });
      runs.push(run);
    }
    const runsPts = [];
    runs.forEach((pts) => {
      // Концы старой стены продлены на полклетки, чтобы пламя закрывало крайние клетки
      if (geo) { /* точная линия — как есть */ }
      else if (pts.length === 1) pts = [[pts[0][0] - 0.5, pts[0][1]], [pts[0][0] + 0.5, pts[0][1]]];
      else {
        const e = (a, b) => { const dx = a[0] - b[0], dy = a[1] - b[1], l = Math.hypot(dx, dy) || 1; return [a[0] + (dx / l) * 0.5, a[1] + (dy / l) * 0.5]; };
        pts = [e(pts[0], pts[1]), ...pts, e(pts[pts.length - 1], pts[pts.length - 2])];
      }
      // Языки пламени через каждые ~0.3 клетки: высокие в середине, низкие и широкие у основания, концы стены ниже
      const iPos = [], iSz = [], total = pts.reduce((s, p, i) => s + (i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
      const add = (x, z, w, h) => { iPos.push(x, 0.04, z); iSz.push(w, h, Math.random()); };
      let walked = 0;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!L) continue;
        const nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L, step = 0.4;
        for (let d = (walked ? step - (walked % step) : 0); d <= L + 1e-6; d += step) {
          const t = d / L, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t, along = walked + d;
          const end = geo && geo.ring ? 1 : Math.min(1, Math.min(along, total - along) / 0.7 + 0.35), j = rr(-0.1, 0.1); // у кольца концов нет
          const big = Math.random() < 0.35; add(x + nx * j, z + nz * j, rr(0.9, 1.3), (big ? rr(1.9, 2.5) : rr(1.1, 1.7)) * end);
          if (Math.random() < 0.45) { const k = rr(-0.22, 0.22); add(x + nx * k + rr(-0.15, 0.15), z + nz * k, rr(0.6, 0.9), rr(0.6, 1) * end); }
        }
        walked += L;
      }
      // Ореол — крупные мягкие пятна света через каждые ~0.8 клетки (за языками)
      const hPos = [], hSz = [];
      for (let i = 0; i < iPos.length / 3; i += 2) if (iSz[i * 3 + 1] > 0.9) { hPos.push(iPos[i * 3], 0.04, iPos[i * 3 + 2]); hSz.push(2.2, iSz[i * 3 + 1] * 1.25, Math.random()); }
      const inst = (P, Z, mat, order) => {
        const g = new THREE.InstancedBufferGeometry(); g.setIndex(fireQuad.index.clone()); g.setAttribute('position', fireQuad.attributes.position.clone()); g.setAttribute('uv', fireQuad.attributes.uv.clone());
        g.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array(P), 3)); g.setAttribute('iSz', new THREE.InstancedBufferAttribute(new Float32Array(Z), 3)); g.instanceCount = P.length / 3;
        const m = new THREE.Mesh(g, mat); m.renderOrder = order; m.frustumCulled = false; m.userData.geo = true; m.userData.fire = true; zoneBox.add(m);
      };
      if (hPos.length) inst(hPos, hSz, fireHalo, 5);
      inst(iPos, iSz, fireMat, 6);
      runsPts.push(pts);
    });
    // Свечение земли: клетки до двух от стены; у каждой вершины — расстояние до линии пламени
    const segD = (px, pz) => { let best = 9; runsPts.forEach((pts) => { for (let i = 1; i < pts.length; i++) { const [ax, az] = pts[i - 1], [bx, bz] = pts[i], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)); best = Math.min(best, Math.hypot(px - ax - dx * t, pz - az - dz * t)); } }); return best; };
    // Опасная сторона (band): у вершины — доля соседних клеток полосы (0…1), так край жара мягкий, но держится границы полосы;
    // каждая клетка — 4×4 кусочка, чтобы край не расплывался на целую клетку
    const bset = new Set(band.map(([x, y]) => `${x}_${y}`)), wset = new Set(cells.map(([x, y]) => `${x}_${y}`));
    const near = new Set(); cells.forEach(([x, y]) => { for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) near.add(`${x + dx}_${y + dy}`); });
    band.forEach(([x, y]) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) near.add(`${x + dx}_${y + dy}`); });
    // Насколько точка в полосе: 1 — внутри, к краю полосы спадает на ~0,3 клетки наружу (клетки стены считаются полосой — жар у пламени)
    const inB = (x, y) => bset.has(`${Math.floor(x)}_${Math.floor(y)}`) || wset.has(`${Math.floor(x)}_${Math.floor(y)}`);
    const heatAt = (px, pz) => {
      // Свободная стена: жар ровно по опасную сторону, до bandR от линии, край — мягкий на ~0,3 клетки
      if (geo) { const w = geoSide(geo, px, pz); return w.side === side ? Math.max(0, Math.min(1, (bandR + 0.15 - w.d) / 0.3)) : w.d < 0.15 ? 1 : 0; }
      if (inB(px, pz)) return 1; let best = 0; for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; for (const r of [0.12, 0.24, 0.36]) if (inB(px + Math.cos(a) * r, pz + Math.sin(a) * r)) { best = Math.max(best, 1 - r / 0.4); break; } } return best; };
    const pos = [], dd = [], hh = [], idx = []; let n = 0; const S4 = band.length ? 4 : 1;
    near.forEach((k) => {
      const [x, z] = k.split('_').map(Number);
      for (let j = 0; j < S4; j++) for (let i = 0; i < S4; i++) {
        [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]].forEach(([a, b]) => { const px = x + a / S4, pz = z + b / S4; pos.push(px, 0.016, pz); dd.push(segD(px, pz)); hh.push(band.length ? heatAt(px, pz) : 0); });
        idx.push(n, n + 2, n + 1, n + 1, n + 2, n + 3); n += 4;
      }
    });
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); gg.setAttribute('aD', new THREE.Float32BufferAttribute(dd, 1)); gg.setAttribute('aH', new THREE.Float32BufferAttribute(hh, 1)); gg.setIndex(idx);
    const gm = new THREE.Mesh(gg, fireGround); gm.renderOrder = 2; gm.userData.geo = true; gm.userData.fire = true; zoneBox.add(gm);
  }

  // ---------- Рунный круг под заклинателем ----------
  const runeTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'), R = 256;
    g.translate(R, R); g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineCap = 'round';
    [[236, 5], [214, 2.5], [150, 3], [92, 2]].forEach(([r, w]) => { g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke(); });
    // Звезда и спицы
    g.lineWidth = 3; g.beginPath(); for (let i = 0; i <= 7; i++) { const a = (i * 3 * Math.PI * 2) / 7 - Math.PI / 2; const x = Math.cos(a) * 150, y = Math.sin(a) * 150; if (i) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke();
    // Руны по кругу — штрихи из чёрточек
    g.lineWidth = 3.5;
    for (let i = 0; i < 18; i++) {
      g.save(); g.rotate((i / 18) * Math.PI * 2); g.translate(0, -225);
      const s = (i * 7919) % 97; g.beginPath(); g.moveTo(-6, 6); g.lineTo(0, -6); g.lineTo(6, 6);
      if (s % 2) { g.moveTo(-6, 0); g.lineTo(6, 0); } if (s % 3) { g.moveTo(0, -6); g.lineTo(0, 7); } g.stroke(); g.restore();
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const runeGeo = new THREE.PlaneGeometry(1, 1); runeGeo.rotateX(-Math.PI / 2);
  const runes = [];
  function rune(id, color) {
    const T = toks.get(id); if (!T) return;
    const E = elOf(color), m = new THREE.Mesh(runeGeo, new THREE.MeshBasicMaterial({ map: runeTex, color: hot(E.c[0], glowK ? 2.2 : 1.2), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    const s = 1.6 * T.t.size; m.scale.set(s, 1, s); m.position.set(T.pos.x, 0.02, T.pos.z); m.renderOrder = 3; scene.add(m);
    runes.push({ m, t: 0 }); kick(1600);
  }
  function runRunes(dt) {
    for (let i = runes.length - 1; i >= 0; i--) {
      const r = runes[i]; r.t += dt; const f = r.t / 1.4;
      r.m.material.opacity = Math.min(1, f * 5) * (1 - Math.max(0, (f - 0.6) / 0.4));
      r.m.rotation.y = f * 1.2; const k = 1 + 0.08 * Math.sin(f * 6);
      r.m.scale.x = r.m.scale.z = r.m.scale.x / (r.k || 1) * k; r.k = k;
      if (f >= 1) { scene.remove(r.m); r.m.material.dispose(); runes.splice(i, 1); }
    }
    return runes.length > 0;
  }

  // ---------- Кадр ----------
  let on = false, raf = 0, last = 0, acc = 0, n = 0, until = 0, time = 0;
  function kick(ms = 400) { until = Math.max(until, performance.now() + ms); }
  function update(dt) {
    time += dt;
    if (stale) { pull(); seeT = 0; }
    if ((seeT -= dt) <= 0) { seeT = 0.25; seePatch(); } // новые предметы и подгруженные модели — сразу под туман войны и сквозные
    let busy = camStep(dt);
    if (wxStep(dt)) busy = true;
    if (visStep(dt)) busy = true; // туман войны плавно перетекает к новой видимости
    toks.forEach((T) => {
      const t = T.t;
      if (T.mt < 1 && T.walk) {
        // По диагонали — так же за один шаг (клетка по-соседски), поэтому скорость считаем по большей из осей
        const rx = T.to.x - T.pos.x, rz = T.to.z - T.pos.z, rem = Math.hypot(rx, rz), k = rem / Math.max(Math.abs(rx), Math.abs(rz), 1e-6);
        T.v = Math.min(T.vmax, T.v + WALK_A * dt);
        const s = T.v * k * dt;
        if (s >= rem) { T.pos.copy(T.to); T.mt = 1; T.endAt = performance.now() / 1000; } else { T.pos.x += (rx / rem) * s; T.pos.z += (rz / rem) * s; T.mt = Math.min(0.999, Math.max(0, 1 - (rem - s) / T.len)); }
        busy = true;
      } else if (T.mt < 1) { T.mt = Math.min(1, T.mt + dt / T.dur); const f = T.mt * T.mt * (3 - 2 * T.mt); T.pos.lerpVectors(T.from, T.to, f); busy = true; }
      if (T.anim) {
        // Удар и вздрагивание доигрываются до конца, потом — обратно к своему: стоять, идти или лежать
        const A = T.anim, base = baseAnim(T), a = A.acts[A.cur];
        if (ONCE[A.cur] && A.cur !== 'death') { if (!a || a.time >= a.getClip().duration - 0.02) play(T, base, 0.25); }
        else if (A.cur !== base) play(T, base, base === 'death' ? 0.12 : A.cur === 'death' ? 0.6 : 0.2);
        A.mixer.update(dt);
        if (A.cur !== 'idle' && !(A.cur === 'death' && A.acts.death.time >= A.acts.death.getClip().duration)) busy = true;
      }
      const hop = T.mt < 1 && !T.anim ? Math.sin(Math.PI * T.mt) * 0.14 : 0, lift = T.id === dragId ? 0.25 : 0;
      let ox = 0;
      if (T.hit > 0) { T.hit -= dt; ox = Math.sin(T.hit * 60) * 0.07 * Math.max(0, T.hit / 0.34); busy = true; }
      if (T.miss > 0) { T.miss -= dt; ox = Math.sin((Math.max(0, T.miss) / 0.32) * Math.PI) * 0.2; busy = true; }
      if (T.faceMat) T.faceMat.emissiveIntensity = 0.55 + (T.hit > 0 ? 1.6 * (T.hit / 0.34) : 0);
      const sy = stairY.size ? stairY.get(`${Math.floor(T.pos.x)}_${Math.floor(T.pos.z)}`) || 0 : 0; // на лестнице — на высоте ступеней
      T.root.position.set(T.pos.x, sy, T.pos.z);
      if (T.lg > 0) { T.lg -= dt; const q = Math.sin((Math.max(0, T.lg) / 0.24) * Math.PI) * 0.3; T.root.position.x += T.ldx * q; T.root.position.z += T.ldz * q; busy = true; } // выпад при ударе
      T.fig.position.set(ox, BASE_H + hop + lift + Math.min(2, (t.alt || 0) / 10), 0);
      // Без сознания — фигурка лежит
      // (модель с анимацией смерти ложится сама — её не наклоняем, только опускаем подпись)
      const lie = (t.down || (T.anim && t.dead)) ? 1 : 0; T.lie = (T.lie || 0) + (lie - (T.lie || 0)) * Math.min(1, dt * 8); if (Math.abs(lie - T.lie) > 0.01) busy = true;
      const cs = T.cs || NOCS, pr = cs.has('prone') || cs.has('unconscious') ? 1 : 0; T.pr = (T.pr || 0) + (pr - (T.pr || 0)) * Math.min(1, dt * 7); if (Math.abs(pr - T.pr) > 0.01) busy = true;
      if (!T.anim) { const L = Math.max(T.lie, T.pr); T.fig.rotation.z = L * 1.35; T.fig.position.x += L * 0.2 * t.size; T.fig.rotation.x = 0; }
      else { T.fig.rotation.z = 0; T.fig.rotation.x = -T.pr * 1.45; T.fig.position.y += T.pr * 0.07 * t.size; T.fig.position.z = T.pr * T.top * 0.42; }
      if (cs.size && condStep(T, t, cs, dt)) busy = true;
      T.body.rotation.y = T.spin ? T.yaw : cur.yaw; // модель смотрит, куда шла; медальон — всегда лицом к камере
      if (T.aura) { const ar = 0.56 * t.size, ay = Math.max(ar, (T.top || 1) * 0.62); T.aura.scale.set(ar, ay, ar); T.aura.material.uniforms.uTime.value = time; T.aura.position.y = ay * 0.92 * (1 - Math.max(T.lie, T.pr) * 0.6); busy = true; }
      matFx(T);
      if (T.turn.visible) { T.turn.material.opacity = 0.55 + 0.4 * Math.sin(time * 4); const k = t.size * (1 + 0.04 * Math.sin(time * 4)); T.turn.scale.set(k, 1, k); }
      const p = project(T.pos.x, T.pos.z, (T.top + BASE_H) * (1 - Math.max(T.lie, T.pr) * 0.6) + 0.12 + hop + lift + sy), lx = Math.round(p.x), ly = Math.round(p.y);
      if (lx !== T.lx || ly !== T.ly) { T.lx = lx; T.ly = ly; T.lab.style.transform = `translate(${lx}px, ${ly}px) translate(-50%, -100%)`; }
    });
    waterTime.value = time;
    LAMPS.forEach((L) => {
      if (!L.userData.base) return;
      const fl = L.userData.fl ?? 1;
      L.intensity = L.userData.base * (1 - 0.12 * fl + 0.12 * fl * Math.sin(time * 9 + L.userData.seed) * Math.sin(time * 5.3 + L.userData.seed * 2));
      // Свет в руке идёт вместе с фигуркой (чуть сбоку, на высоте плеча)
      const T = L.userData.tok && toks.get(L.userData.tok);
      if (T) { const s = T.t.size || 1, h = (T.top || 1) * 0.8 * (1 - Math.max(T.lie || 0, T.pr || 0) * 0.6); L.position.set(T.root.position.x + 0.18 * s, T.root.position.y + T.fig.position.y + Math.max(0.5, h), T.root.position.z + 0.12 * s); }
      handGlow(L, L.userData.hand ? T : null, fl);
    });
    LAMPS.forEach((L) => { if (!L.userData.base && L.userData.spr) L.userData.spr.forEach((o) => { o.visible = false; }); });
    lampBox.children.forEach((o) => { const f = o.userData.flame; if (!f) return; const ph = o.position.x * 5 + o.position.z * 3, k = Math.sin(time * 11 + ph) * Math.sin(time * 7.3 + ph); o.scale.set(f[0] * (1 - 0.1 * k), f[1] * (1 + 0.16 * k + 0.06 * Math.sin(time * 23 + ph)), 1); });
    if (zoneStale) pullZones();
    emitZones(dt); runFx(dt); SPARK.update(dt); SMOKE.update(dt); fireTime.value = time; runRunes(dt); zoneTime.value = time; lmStep(dt);
    fillBox.children.forEach((m) => { if (m.userData.spin) m.rotation.y += dt * m.userData.spin; });
    if (fillBox.children.length) busy = true;
    if (runResidue(dt)) busy = true;
    if (threads(dt)) busy = true;
    if (zoneBox.children.some((m) => m.userData.fire)) busy = true;
    if (shake > 0) shake = Math.max(0, shake - dt * 1.3);
    if (FX.length || SPARK.ps.length || SMOKE.ps.length || shake > 0) busy = true;
    return busy;
  }
  let busyLast = true;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!on || !wrap.offsetParent) { last = now; return; }
    acc += Math.min(0.1, (now - last) / 1000); last = now; n++;
    // В покое хватает каждого третьего кадра (пульс кольца хода, мерцание факелов)
    // …а где видна вода или лава — каждого второго
    if (!(busyLast || now < until || stale) && n % (Object.values(liquids).some((L) => L.mesh && L.mesh.visible) ? 2 : 3)) return;
    busyLast = update(acc); acc = 0;
    draw();
  }
  function resize() {
    const w = wrap.clientWidth, h = wrap.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); kick();
    SPARK.mat.uniforms.scale.value = SMOKE.mat.uniforms.scale.value = canvas.height / (2 * tan);
    // Размер — в точках окна: композитор сам умножает его на плотность пикселей (иначе на экране с плотностью 2 кадр
    // считался вчетверо большим, а круг «сквозь препятствия» съезжал от персонажа)
    if (composer) composer.setSize(w, h);
  }
  const ro = window.ResizeObserver ? new ResizeObserver(resize) : null; if (ro) ro.observe(wrap);
  // Свечение (bloom): всё яркое — пламя факелов, заклинания, молнии, лава — даёт мягкий ореол, как в образце стиля.
  // Сцена рисуется в буфер, яркие места размываются и накладываются обратно. Только на компьютерах: телефонам это тяжело
  let composer = null;
  const draw = () => (composer ? composer.render() : renderer.render(scene, camera));
  if (fine) Promise.all(['EffectComposer', 'RenderPass', 'UnrealBloomPass', 'OutputPass'].map((n) => import(`three/addons/postprocessing/${n}.js`))).then(([A, B, C, D]) => {
    const sz = renderer.getDrawingBufferSize(new THREE.Vector2());
    const c = new A.EffectComposer(renderer, new THREE.WebGLRenderTarget(Math.max(1, sz.x), Math.max(1, sz.y), { type: THREE.HalfFloatType, samples: 4 }));
    c.addPass(new B.RenderPass(scene, camera)); c.addPass(new C.UnrealBloomPass(new THREE.Vector2(sz.x / 2, sz.y / 2), BLOOM[0], BLOOM[1], BLOOM[2])); c.addPass(new D.OutputPass());
    composer = c; glowK = 1;
    // Частицы теперь пишутся в линейный буфер; источники огня — ярче порога свечения
    SPARK.mat.uniforms.lin.value = SMOKE.mat.uniforms.lin.value = 1; flameMat.color.setScalar(1.7);
    if (liquids.lava && liquids.lava.mesh) liquids.lava.mesh.material.uniforms.uGlow.value = 1.2;
    resize(); kick(600);
  }).catch(() => { /* без свечения — как раньше */ });
  function setOn(v) {
    on = v; canvas.hidden = over.hidden = fxBox.hidden = !v;
    if (v) { resize(); cur.ok = false; stale = true; Object.keys(layers).forEach(tex); last = performance.now(); if (!raf) raf = requestAnimationFrame(frame); kick(1000); }
    else { cancelAnimationFrame(raf); raf = 0; }
  }
  // Для проверок: прогнать кадры без requestAnimationFrame (в скрытой вкладке он стоит)
  function step(k = 1, dt = 1 / 30) { resize(); for (let i = 0; i < k; i++) update(dt); draw(); }
  return { _toks: toks, rune, missiles, heal: healFx, setOn, tokens, tex, vision, ground, pick, project, tokTop, dragTo, walkTo, hit, kick, step, attack, burst, fx: fxBox, refresh() { stale = true; kick(); }, info: () => ({ toks: toks.size, props: propBox.children.reduce((a, m) => a + m.count, 0), walls: wallMesh ? wallMesh.geometry.index.count / 3 : 0, ground: [groundCv.width, groundCv.height], liquids: Object.keys(liquids).filter((k) => liquids[k].mesh && liquids[k].mesh.visible), doors: doorBox.children.length, lamps: LAMPS.filter((L) => L.intensity > 0).length, sparks: SPARK.ps.length, smoke: SMOKE.ps.length, fx: FX.length, zones: zones.map((z) => z.kind), zoneMeshes: zoneBox.children.length, anims: [...toks.values()].filter((T) => T.anim).map((T) => `${T.id}:${T.anim.cur}`), sizes: [...toks.values()].map((T) => { const v = new THREE.Box3().setFromObject(T.body, true).getSize(new THREE.Vector3()); return `${T.id}:${v.x.toFixed(2)}x${v.y.toFixed(2)}x${v.z.toFixed(2)}`; }), calls: renderer.info.render.calls, tris: renderer.info.render.triangles, cam: { ...cur },
    lm: { w: LM.w, h: LM.h, srcs: LM.cache.size, k: +LMU.uLMk.value.toFixed(2), max: LM.sum ? +Math.max(...LM.sum.filter((_, i) => i % 3 === 0)).toFixed(2) : 0, real: (S.lights || []).filter((s) => s.real).length } }) };
}
