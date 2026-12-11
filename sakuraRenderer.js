/* Sakura dusk — an original Three.js world.
 *
 * Written from scratch for this project. It is not derived from any ThreeUI
 * template: the subject (a blossoming branch at dusk with drifting petals) is
 * a generic one, and every curve, texture and shader below is authored here.
 *
 * Shape of the module matches the temple renderer so the two can be swapped
 * behind the same React mount:
 *   createSakuraRenderer(canvas) -> { render, resize, setPointer, dispose, reducedMotion }
 */
import * as THREE from "three";

const TAU = Math.PI * 2;

/* deterministic rng so the same tree grows on every load */
function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createSakuraRenderer(canvas) {
  const REDUCE = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const LOW = matchMedia("(hover: none)").matches || window.innerWidth * window.innerHeight < 620000;

  const rng = mulberry32(0x5a4b3c2d);
  const rand = (lo, hi) => lo + (hi - lo) * rng();

  const renderer = new THREE.WebGLRenderer({ canvas, alpha: false, antialias: !LOW, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, LOW ? 1.5 : 2));
  renderer.setClearColor(0x2a1f2e, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  if ("sRGBEncoding" in THREE) renderer.outputEncoding = THREE.sRGBEncoding;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
  camera.position.set(0, 0.9, 11.4);

  const uTime = { value: 0 };
  const disposables = [];

  /* ------------------------------------------------------------ sky ---
     A full-screen gradient drawn behind everything: deep plum overhead
     falling to a warm rose band at the horizon, with a soft low sun. */
  const skyGeo = new THREE.PlaneGeometry(2, 2);
  const skyMat = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: { uAspect: { value: 1 } },
    vertexShader: `
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.999, 1.0); }
    `,
    fragmentShader: `
      precision highp float;
      varying vec2 vUv;
      uniform float uAspect;
      /* cheap ordered dither — a 512-step gradient across a 4K screen bands
         badly without it */
      float dither(vec2 p){
        return fract(sin(dot(floor(p), vec2(12.9898, 78.233))) * 43758.5453) / 255.0;
      }
      void main(){
        float y = vUv.y;
        vec3 top  = vec3(0.128, 0.086, 0.140);
        vec3 mid  = vec3(0.337, 0.222, 0.290);
        vec3 low  = vec3(0.580, 0.355, 0.350);
        vec3 horizon = vec3(0.808, 0.549, 0.420);

        vec3 c = mix(mid, top, smoothstep(0.52, 1.0, y));
        c = mix(c, low, smoothstep(0.46, 0.14, y));
        c = mix(c, horizon, smoothstep(0.24, 0.0, y) * 0.78);

        /* the sun sits low and right, just out of frame */
        vec2 p = vec2((vUv.x - 0.74) * uAspect, vUv.y - 0.12);
        float glow = exp(-dot(p, p) * 5.2);
        c += vec3(0.95, 0.62, 0.42) * glow * 0.42;

        gl_FragColor = vec4(c + dither(gl_FragCoord.xy), 1.0);
      }
    `,
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);
  disposables.push(skyGeo, skyMat);

  /* --------------------------------------------------------- textures ---
     Both sprites are drawn into a canvas once. A blossom is a five-petal
     flower with a warm centre; a falling petal is a single teardrop. */
  function blossomTexture() {
    const S = 128;
    const c = document.createElement("canvas");
    c.width = c.height = S;
    const g = c.getContext("2d");
    g.translate(S / 2, S / 2);
    for (let i = 0; i < 5; i++) {
      g.save();
      g.rotate((i / 5) * TAU + 0.3);
      const grd = g.createRadialGradient(0, -S * 0.21, 1, 0, -S * 0.21, S * 0.23);
      grd.addColorStop(0, "rgba(255,247,248,0.98)");
      grd.addColorStop(0.55, "rgba(255,221,228,0.92)");
      grd.addColorStop(1, "rgba(246,183,198,0.05)");
      g.fillStyle = grd;
      g.beginPath();
      g.ellipse(0, -S * 0.21, S * 0.135, S * 0.215, 0, 0, TAU);
      g.fill();
      g.restore();
    }
    const core = g.createRadialGradient(0, 0, 0, 0, 0, S * 0.1);
    core.addColorStop(0, "rgba(255,236,190,0.95)");
    core.addColorStop(1, "rgba(255,210,170,0)");
    g.fillStyle = core;
    g.beginPath();
    g.arc(0, 0, S * 0.1, 0, TAU);
    g.fill();
    const t = new THREE.CanvasTexture(c);
    if ("sRGBEncoding" in THREE) t.encoding = THREE.sRGBEncoding;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    disposables.push(t);
    return t;
  }

  function petalTexture() {
    const S = 64;
    const c = document.createElement("canvas");
    c.width = c.height = S;
    const g = c.getContext("2d");
    const grd = g.createRadialGradient(S * 0.5, S * 0.42, 1, S * 0.5, S * 0.5, S * 0.5);
    grd.addColorStop(0, "rgba(255,246,247,0.98)");
    grd.addColorStop(0.6, "rgba(252,214,224,0.9)");
    grd.addColorStop(1, "rgba(240,170,190,0)");
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(S * 0.5, S * 0.08);
    g.bezierCurveTo(S * 0.92, S * 0.3, S * 0.86, S * 0.82, S * 0.5, S * 0.95);
    g.bezierCurveTo(S * 0.14, S * 0.82, S * 0.08, S * 0.3, S * 0.5, S * 0.08);
    g.fill();
    const t = new THREE.CanvasTexture(c);
    if ("sRGBEncoding" in THREE) t.encoding = THREE.sRGBEncoding;
    disposables.push(t);
    return t;
  }

  const blossomTex = blossomTexture();
  const petalTex = petalTexture();

  /* ---------------------------------------------------------- branch ---
     One main bough sweeping across the frame with a handful of forks.
     Points are hand-placed so the silhouette reads, then swept as a tube. */
  const branchGroup = new THREE.Group();
  scene.add(branchGroup);

  const barkMat = new THREE.MeshStandardMaterial({ color: 0x120c0a, roughness: 1, metalness: 0 });
  disposables.push(barkMat);

  const boughs = [];

  function addBough(points, r0, r1, segs = 48) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, "centripetal", 0.5);
    const geo = new THREE.TubeGeometry(curve, segs, 1, 7, false);
    /* taper by hand: TubeGeometry has one radius, so the ring positions are
       pushed back toward the spine by how far along the curve they sit */
    const pos = geo.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      /* knots and swellings, so the limb reads as wood rather than pipe */
      const knot = 1 + 0.1 * Math.sin(t * 17.3 + 1.1) + 0.06 * Math.sin(t * 41.7 + 0.3);
      const r = (r0 + (r1 - r0) * t) * knot;
      const centre = curve.getPointAt(t);
      for (let j = 0; j <= 7; j++) {
        const k = i * 8 + j;
        v.fromBufferAttribute(pos, k).sub(centre).setLength(r).add(centre);
        pos.setXYZ(k, v.x, v.y, v.z);
      }
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, barkMat);
    branchGroup.add(mesh);
    disposables.push(geo);
    boughs.push({ curve, r0, r1 });
    return curve;
  }

  const main = addBough(
    [
      [-11.5, -2.2, -1.4],
      [-7.6, -1.1, -0.5],
      [-3.9, -0.42, 0.25],
      [-0.6, -0.12, 0.5],
      [3.0, -0.5, 0.2],
      [6.4, -1.35, -0.5],
      [9.8, -2.6, -1.5],
      [12.4, -3.9, -2.6],
    ],
    0.46,
    0.2,
    70,
  );

  /* forks lifting off the main bough */
  const forkDefs = [
    { t: 0.2, dir: [-0.25, 1, 0.3], len: 2.2, r: 0.17 },
    { t: 0.34, dir: [0.15, 1, -0.2], len: 1.7, r: 0.14 },
    { t: 0.52, dir: [-0.1, 1, 0.45], len: 2.5, r: 0.18 },
    { t: 0.63, dir: [0.4, 0.9, 0.1], len: 1.6, r: 0.13 },
    { t: 0.78, dir: [0.1, 1, -0.35], len: 1.9, r: 0.14 },
    { t: 0.45, dir: [-0.3, -0.75, 0.3], len: 1.3, r: 0.11 },
    { t: 0.27, dir: [0.3, 0.85, 0.4], len: 1.5, r: 0.12 },
    { t: 0.7, dir: [-0.35, 0.9, -0.2], len: 1.7, r: 0.13 },
    { t: 0.86, dir: [0.2, 0.8, 0.3], len: 1.4, r: 0.11 },
  ];
  for (const fd of forkDefs) {
    const base = main.getPointAt(fd.t);
    const d = new THREE.Vector3(...fd.dir).normalize();
    const side = new THREE.Vector3(rand(-0.4, 0.4), 0, rand(-0.3, 0.3));
    addBough(
      [
        [base.x, base.y, base.z],
        [base.x + d.x * fd.len * 0.36 + side.x * 0.3, base.y + d.y * fd.len * 0.36, base.z + d.z * fd.len * 0.36 + side.z * 0.3],
        [base.x + d.x * fd.len * 0.72 + side.x * 0.7, base.y + d.y * fd.len * 0.72, base.z + d.z * fd.len * 0.72 + side.z * 0.7],
        [base.x + d.x * fd.len + side.x, base.y + d.y * fd.len, base.z + d.z * fd.len + side.z],
      ],
      fd.r,
      0.05,
      26,
    );
  }

  /* -------------------------------------------------------- blossoms ---
     Instanced billboards clustered along every bough. They breathe very
     slightly so the canopy is never completely still. */
  const BLOSSOMS = LOW ? 1500 : 4000;
  const bGeo = new THREE.InstancedBufferGeometry();
  bGeo.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  bGeo.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  bGeo.setIndex([0, 1, 2, 0, 2, 3]);

  const bOff = new Float32Array(BLOSSOMS * 3);
  const bRnd = new Float32Array(BLOSSOMS * 4);

  /* Seed many small overlapping puffs rather than a few big ones: a real
     bough carries a more or less continuous canopy that is lumpy and has
     gaps, not a row of pom-poms on sticks. The main bough is kept sparser
     than the forks so the wood stays readable through it. */
  const clusters = [];
  boughs.forEach((bough, bi) => {
    const isMain = bi === 0;
    const len = bough.curve.getLength();
    const n = Math.max(4, Math.round(len * (isMain ? 2.6 : 4.2)));
    for (let i = 0; i < n; i++) {
      const t = Math.min(0.995, (i + rand(0.15, 0.85)) / n);
      /* the main bough keeps real bare stretches; forks are mostly clothed */
      if (rng() < (isMain ? 0.26 : 0.07)) continue;
      const p = bough.curve.getPointAt(t);
      /* puffs crowd toward the outer end of a fork, as new growth does */
      const bias = isMain ? 0 : t * 0.35;
      clusters.push({
        x: p.x + rand(-0.28, 0.28),
        y: p.y + rand(-0.12, 0.42) + bias,
        z: p.z + rand(-0.3, 0.3),
        r: rand(0.34, 0.78) + bias * 0.5,
      });
    }
  });

  /* gaussian-ish packing: two uniforms summed give a centre-heavy puff */
  const bell = () => (rng() + rng() + rng() - 1.5) * 0.78;
  for (let i = 0; i < BLOSSOMS; i++) {
    const c = clusters[(rng() * clusters.length) | 0];
    bOff[i * 3] = c.x + bell() * c.r * 1.25;
    bOff[i * 3 + 1] = c.y + bell() * c.r;
    bOff[i * 3 + 2] = c.z + bell() * c.r * 0.85;
    bRnd[i * 4] = rand(0.17, 0.42);
    bRnd[i * 4 + 1] = rng() * TAU;
    bRnd[i * 4 + 2] = rng();
    bRnd[i * 4 + 3] = rand(0.72, 1);
  }
  bGeo.setAttribute("iOff", new THREE.InstancedBufferAttribute(bOff, 3));
  bGeo.setAttribute("iRnd", new THREE.InstancedBufferAttribute(bRnd, 4));
  bGeo.instanceCount = BLOSSOMS;

  const blossomMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime, uMap: { value: blossomTex }, uSway: { value: REDUCE ? 0 : 1 } },
    vertexShader: `
      attribute vec3 iOff; attribute vec4 iRnd;
      uniform float uTime, uSway;
      varying vec2 vUv; varying float vTone; varying float vDepth;
      void main(){
        vUv = uv; vTone = iRnd.z;
        vec3 p = iOff;
        float ph = iRnd.y;
        p.x += sin(uTime * 0.52 + ph) * 0.085 * uSway;
        p.y += sin(uTime * 0.71 + ph * 1.7) * 0.055 * uSway;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float s = iRnd.x * (0.94 + 0.06 * sin(uTime * 1.3 + ph));
        mv.xy += position.xy * s;
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      precision highp float;
      uniform sampler2D uMap;
      varying vec2 vUv; varying float vTone; varying float vDepth;
      void main(){
        vec4 t = texture2D(uMap, vUv);
        if (t.a < 0.02) discard;
        /* warmer deep in the canopy, cooler on the outside */
        vec3 warm = vec3(1.0, 0.90, 0.84);
        vec3 cool = vec3(0.97, 0.86, 0.86);
        vec3 c = t.rgb * mix(cool, warm, vTone);
        /* aerial haze toward the dusk air */
        float haze = smoothstep(10.0, 30.0, vDepth);
        c = mix(c, vec3(0.62, 0.44, 0.46), haze * 0.75);
        gl_FragColor = vec4(c, t.a * (1.0 - haze * 0.35));
      }
    `,
  });
  disposables.push(bGeo, blossomMat);
  const blossoms = new THREE.Mesh(bGeo, blossomMat);
  blossoms.frustumCulled = false;
  scene.add(blossoms);

  /* ---------------------------------------------------- falling petals ---
     Each petal carries its own seed; the whole flight is integrated in the
     vertex shader and wraps, so the CPU writes nothing per frame. */
  const PETALS = LOW ? 180 : 420;
  const pGeo = new THREE.InstancedBufferGeometry();
  pGeo.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  pGeo.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  pGeo.setIndex([0, 1, 2, 0, 2, 3]);

  const pSeed = new Float32Array(PETALS * 4);
  const pHome = new Float32Array(PETALS * 3);
  for (let i = 0; i < PETALS; i++) {
    pHome[i * 3] = rand(-15, 15);
    pHome[i * 3 + 1] = rand(-7, 9);
    pHome[i * 3 + 2] = rand(-7, 5);
    pSeed[i * 4] = rng() * TAU;
    pSeed[i * 4 + 1] = rand(0.35, 1.1);
    pSeed[i * 4 + 2] = rand(0.1, 0.2);
    pSeed[i * 4 + 3] = rand(0.6, 1.4);
  }
  pGeo.setAttribute("iHome", new THREE.InstancedBufferAttribute(pHome, 3));
  pGeo.setAttribute("iSeed", new THREE.InstancedBufferAttribute(pSeed, 4));
  pGeo.instanceCount = PETALS;

  const petalMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime, uMap: { value: petalTex }, uFall: { value: REDUCE ? 0 : 1 } },
    vertexShader: `
      attribute vec3 iHome; attribute vec4 iSeed;
      uniform float uTime, uFall;
      varying vec2 vUv; varying float vDepth; varying float vSpin;
      void main(){
        vUv = uv;
        float ph = iSeed.x, speed = iSeed.y, size = iSeed.z, drift = iSeed.w;
        vec3 p = iHome;
        float t = uTime * uFall;
        /* one long fall, wrapped over a 16-unit band */
        p.y = mod(iHome.y - t * speed, 16.0) - 8.0;
        p.x += sin(t * 0.6 * drift + ph) * 1.5 + t * 0.12 * drift;
        p.x = mod(p.x + 16.0, 32.0) - 16.0;
        p.z += cos(t * 0.45 * drift + ph * 1.3) * 0.8;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        /* flutter: the quad is spun and squashed so it reads as a petal
           turning over rather than a sprite sliding down */
        float spin = t * 1.9 * drift + ph;
        vSpin = spin;
        float c = cos(spin), s = sin(spin);
        vec2 q = position.xy * size;
        q.x *= 0.55 + 0.45 * abs(cos(spin * 0.7));
        mv.xy += vec2(q.x * c - q.y * s, q.x * s + q.y * c);
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      precision highp float;
      uniform sampler2D uMap;
      varying vec2 vUv; varying float vDepth; varying float vSpin;
      void main(){
        vec4 t = texture2D(uMap, vUv);
        if (t.a < 0.03) discard;
        /* the face catches the low sun as it turns */
        float face = 0.62 + 0.38 * abs(cos(vSpin * 0.7));
        vec3 c = t.rgb * mix(vec3(0.95, 0.74, 0.78), vec3(1.0, 0.95, 0.92), face);
        float haze = smoothstep(8.0, 26.0, vDepth);
        c = mix(c, vec3(0.6, 0.42, 0.45), haze * 0.7);
        gl_FragColor = vec4(c, t.a * (1.0 - haze * 0.45) * 0.95);
      }
    `,
  });
  disposables.push(pGeo, petalMat);
  const petals = new THREE.Mesh(pGeo, petalMat);
  petals.frustumCulled = false;
  scene.add(petals);

  /* ----------------------------------------------------------- light --- */
  const key = new THREE.DirectionalLight(0xffd0a8, 0.72);
  key.position.set(6, 3, 4);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x7a5f8e, 0.35);
  fill.position.set(-5, -2, 2);
  scene.add(fill);
  scene.add(new THREE.AmbientLight(0x4a3a52, 0.26));

  /* ----------------------------------------------------------- rig --- */
  const rig = { mx: 0, my: 0, tmx: 0, tmy: 0 };
  let last = 0;

  function resize() {
    const w = Math.max(1, canvas.clientWidth);
    const h = Math.max(1, canvas.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    /* keep the bough filling the frame on tall/narrow viewports */
    camera.fov = w / h < 1 ? 56 : 42;
    camera.updateProjectionMatrix();
    skyMat.uniforms.uAspect.value = w / h;
  }

  function render(time) {
    const t = time * 0.001;
    const dt = last ? Math.min(t - last, 0.05) : 0.016;
    last = t;
    if (!REDUCE) uTime.value += dt;

    const k = 1 - Math.exp(-3.2 * dt);
    rig.mx += (rig.tmx - rig.mx) * k;
    rig.my += (rig.tmy - rig.my) * k;

    camera.position.x = rig.mx * 1.1;
    camera.position.y = 0.9 + rig.my * 0.7;
    camera.lookAt(rig.mx * 0.35, rig.my * 0.2, 0);

    branchGroup.rotation.y = rig.mx * 0.035;
    branchGroup.rotation.x = rig.my * 0.02;

    renderer.render(scene, camera);
  }

  function dispose() {
    for (const d of disposables) d?.dispose?.();
    barkMat.dispose();
    renderer.dispose();
  }

  resize();

  return {
    render,
    resize,
    reducedMotion: REDUCE,
    setPointer(x, y, inside = true) {
      rig.tmx = inside ? Math.max(-1, Math.min(1, x)) : 0;
      rig.tmy = inside ? Math.max(-1, Math.min(1, y)) : 0;
    },
    dispose,
  };
}
