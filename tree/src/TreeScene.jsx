import { useMemo, useRef, useEffect } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CONFIG } from './config';
import { mulberry32, selectCards } from './select';
import { makeCardTexture, makeStarTexture } from './textures';

const GOLDEN = 2.399963229728653;

function Controls({ resetTick }) {
  const { camera, gl } = useThree();
  const ref = useRef();
  useEffect(() => {
    const c = new OrbitControls(camera, gl.domElement);
    c.enableDamping = true;
    c.dampingFactor = 0.08;
    c.enablePan = false;
    c.minDistance = 6;
    c.maxDistance = 44;
    c.target.set(...CONFIG.camera.target);
    c.update();
    ref.current = c;
    return () => { c.dispose(); ref.current = null; };
  }, [camera, gl]);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    camera.position.set(...CONFIG.camera.position);
    c.target.set(...CONFIG.camera.target);
    c.update();
  }, [resetTick, camera]);
  useFrame(() => { ref.current?.update(); });
  return null;
}

const needleVert = `
  uniform float uProgress;
  uniform float uTime;
  attribute vec3 aChaos;
  attribute vec3 aTarget;
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aDelay;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float d = aDelay * 0.35;
    float p = clamp((uProgress - d) / (1.0 - d), 0.0, 1.0);
    p = p * p * (3.0 - 2.0 * p);
    vec3 pos = mix(aChaos, aTarget, p);
    float a = (1.0 - p) * uTime * 0.18 + (1.0 - p) * aChaos.y * 0.12;
    float c = cos(a), s = sin(a);
    pos.xz = mat2(c, -s, s, c) * pos.xz;
    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSize * (52.0 / max(1.0, -mv.z));
    vColor = aColor;
    float twinkle = 0.85 + 0.15 * sin(uTime * 3.0 + aDelay * 40.0 + aChaos.x);
    vAlpha = mix(0.28, 0.7, p) * twinkle;
  }
`;
const needleFrag = `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    float a = smoothstep(0.5, 0.02, d);
    gl_FragColor = vec4(vColor, a * vAlpha);
  }
`;

function Needles({ nodes, domains, progress }) {
  const geo = useMemo(() => {
    const P = CONFIG.needlesPerNode;
    const N = nodes.length * P;
    const pos = new Float32Array(N * 3);
    const chaos = new Float32Array(N * 3);
    const target = new Float32Array(N * 3);
    const color = new Float32Array(N * 3);
    const size = new Float32Array(N);
    const delay = new Float32Array(N);
    const rnd = mulberry32(CONFIG.cards.seed);
    const c = new THREE.Color();
    const gold = new THREE.Color('#ffe2a0');
    const { topY, height, radius } = CONFIG.tree;
    for (let k = 0; k < nodes.length; k++) {
      const n = nodes[k];
      const dom = domains[n.d] || { color: '#7dd3fc' };
      c.set(dom.color);
      c.lerp(gold, 0.58);
      const bright = n.v === 0 ? 1.0 : 0.55;
      const t = (k + 0.5) / nodes.length;
      const ang = k * GOLDEN;
      const rad = radius * (0.06 + 0.94 * t);
      const ty = topY - height * t;
      for (let j = 0; j < P; j++) {
        const idx = k * P + j;
        target[idx * 3] = Math.cos(ang) * rad + (rnd() - 0.5) * 0.7;
        target[idx * 3 + 1] = ty + (rnd() - 0.5) * 0.45;
        target[idx * 3 + 2] = Math.sin(ang) * rad + (rnd() - 0.5) * 0.7;
        const theta = rnd() * Math.PI * 2;
        const zz = rnd() * 2 - 1;
        const rr = Math.cbrt(rnd()) * 8.6;
        const ss = Math.sqrt(1 - zz * zz);
        chaos[idx * 3] = ss * Math.cos(theta) * rr;
        chaos[idx * 3 + 1] = zz * rr * 0.8 + 1.5;
        chaos[idx * 3 + 2] = ss * Math.sin(theta) * rr;
        const brightJ = bright * (0.7 + rnd() * 0.5);
        color[idx * 3] = c.r * brightJ;
        color[idx * 3 + 1] = c.g * brightJ;
        color[idx * 3 + 2] = c.b * brightJ;
        size[idx] = 1.5 + rnd() * 2.6;
        delay[idx] = rnd() * 0.6;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aChaos', new THREE.BufferAttribute(chaos, 3));
    g.setAttribute('aTarget', new THREE.BufferAttribute(target, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(color, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aDelay', new THREE.BufferAttribute(delay, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 40);
    return g;
  }, [nodes, domains]);

  const mat = useMemo(() => new THREE.ShaderMaterial({
    uniforms: { uProgress: { value: 0 }, uTime: { value: 0 } },
    vertexShader: needleVert,
    fragmentShader: needleFrag,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  }), []);

  useFrame((state) => {
    mat.uniforms.uProgress.value = progress.current;
    mat.uniforms.uTime.value = state.clock.elapsedTime;
  });

  return <points geometry={geo} material={mat} frustumCulled={false} />;
}

const BALL_COLORS = ['#e23b34', '#1fa37c', '#e9c05a', '#e8e2d0', '#2b7f92', '#d93a5a'];
const LIGHT_COLORS = ['#ffe9a0', '#fff6df', '#ffd76a', '#ffe0b0'];
const GIFT_COLORS = ['#c23325', '#1f7a57', '#e8c05a', '#f2efe2', '#234e7a'];

function Ornaments({ progress }) {
  const items = useMemo(() => {
    const rnd = mulberry32(CONFIG.ornaments.seed);
    const { topY, height, radius } = CONFIG.tree;
    const out = { ball: [], light: [], gift: [] };
    const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
    const add = (type, count, colors) => {
      for (let i = 0; i < count; i++) {
        const t = type === 'gift' ? 0.86 + rnd() * 0.14 : Math.pow(rnd(), 0.75);
        const ang = rnd() * Math.PI * 2;
        const rad = radius * (0.05 + 0.95 * t) * (type === 'ball' ? 1.04 : type === 'light' ? 1.08 : 1.08);
        const ty = topY - height * t + (type === 'gift' ? -0.15 : 0);
        const sc = type === 'ball' ? 0.17 + rnd() * 0.22 : type === 'light' ? 0.06 + rnd() * 0.07 : 0.34 + rnd() * 0.26;
        const theta = rnd() * Math.PI * 2, zz = rnd() * 2 - 1, rr = Math.cbrt(rnd()) * 8.8, ss = Math.sqrt(1 - zz * zz);
        out[type].push({
          color: pick(colors),
          chaos: [ss * Math.cos(theta) * rr, zz * rr * 0.8 + 1.5, ss * Math.sin(theta) * rr],
          target: [Math.cos(ang) * rad, ty, Math.sin(ang) * rad],
          scale: sc, delay: rnd() * 0.55, rot: [rnd() * 3, rnd() * 3, rnd() * 3],
        });
      }
    };
    add('ball', CONFIG.ornaments.balls, BALL_COLORS);
    add('light', CONFIG.ornaments.lights, LIGHT_COLORS);
    add('gift', CONFIG.ornaments.gifts, GIFT_COLORS);
    return out;
  }, []);

  const refs = useRef({});
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const types = ['ball', 'light', 'gift'];

  useEffect(() => {
    for (const type of types) {
      const mesh = refs.current[type];
      const arr = items[type];
      if (!mesh || !arr) continue;
      for (let i = 0; i < arr.length; i++) mesh.setColorAt(i, new THREE.Color(arr[i].color));
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }, [items]);

  useFrame(() => {
    const p = progress.current;
    for (const type of types) {
      const mesh = refs.current[type];
      const arr = items[type];
      if (!mesh || !arr) continue;
      for (let i = 0; i < arr.length; i++) {
        const it = arr[i];
        const d = it.delay * 0.35;
        let pp = Math.min(1, Math.max(0, (p - d) / (1 - d)));
        pp = pp * pp * (3 - 2 * pp);
        dummy.position.set(
          it.chaos[0] + (it.target[0] - it.chaos[0]) * pp,
          it.chaos[1] + (it.target[1] - it.chaos[1]) * pp,
          it.chaos[2] + (it.target[2] - it.chaos[2]) * pp,
        );
        dummy.rotation.set(it.rot[0], it.rot[1], it.rot[2]);
        dummy.scale.setScalar(it.scale);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <>
      {types.map((tp) => (
        <instancedMesh
          key={tp}
          ref={(el) => { refs.current[tp] = el; }}
          args={[undefined, undefined, items[tp].length]}
          frustumCulled={false}
        >
          {tp === 'gift' ? <boxGeometry args={[1, 1, 1]} /> : <sphereGeometry args={[1, 16, 12]} />}
          {tp === 'light'
            ? <meshStandardMaterial color="#ffffff" emissive="#ffb84a" emissiveIntensity={2.2} toneMapped={false} />
            : tp === 'ball'
              ? <meshStandardMaterial color="#ffffff" metalness={0.85} roughness={0.22} emissive="#2a2008" emissiveIntensity={0.3} />
              : <meshStandardMaterial color="#ffffff" metalness={0.35} roughness={0.45} emissive="#201008" emissiveIntensity={0.25} />}
        </instancedMesh>
      ))}
    </>
  );
}

function Cards({ tree, report, progress, phase, onPick }) {
  const cards = useMemo(() => selectCards(tree, CONFIG.cards), [tree]);
  const textures = useMemo(
    () => cards.map((c) => makeCardTexture(c, report.domains[c.d])),
    [cards, report],
  );
  const meta = useMemo(() => {
    const rnd = mulberry32(CONFIG.cards.seed + 17);
    const n = cards.length;
    const { topY, height, radius } = CONFIG.tree;
    return cards.map((c, i) => {
      const t = (i + 0.5) / n;
      const ang = i * GOLDEN + 0.7;
      const rad = radius * (0.08 + 0.92 * t) * 1.04;
      const ty = topY - height * t;
      const theta = rnd() * Math.PI * 2, zz = rnd() * 2 - 1, rr = Math.cbrt(rnd()) * 8.6, ss = Math.sqrt(1 - zz * zz);
      return {
        target: [Math.cos(ang) * rad, ty, Math.sin(ang) * rad],
        chaos: [ss * Math.cos(theta) * rr, zz * rr * 0.8 + 1.5, ss * Math.sin(theta) * rr],
        targetRot: [(rnd() - 0.5) * 0.5, Math.PI / 2 - ang + (rnd() - 0.5) * 0.4, (rnd() - 0.5) * 0.45],
        chaosRot: [rnd() * 6.28, rnd() * 6.28, rnd() * 6.28],
        delay: rnd() * 0.5,
        base: 0.88 + rnd() * 0.2,
      };
    });
  }, [cards]);

  const refs = useRef([]);
  const geo = useMemo(() => new THREE.PlaneGeometry(0.66, 0.825), []);
  useFrame((state) => {
    const p = progress.current;
    for (let i = 0; i < cards.length; i++) {
      const s = refs.current[i];
      if (!s) continue;
      const m = meta[i];
      const d = m.delay * 0.35;
      let pp = Math.min(1, Math.max(0, (p - d) / (1 - d)));
      pp = pp * pp * (3 - 2 * pp);
      s.position.set(
        m.chaos[0] + (m.target[0] - m.chaos[0]) * pp,
        m.chaos[1] + (m.target[1] - m.chaos[1]) * pp,
        m.chaos[2] + (m.target[2] - m.chaos[2]) * pp,
      );
      s.rotation.x = m.chaosRot[0] + (m.targetRot[0] - m.chaosRot[0]) * pp;
      s.rotation.y = m.chaosRot[1] + (m.targetRot[1] - m.chaosRot[1]) * pp + (1 - pp) * Math.sin(state.clock.elapsedTime * 0.35 + i) * 0.45;
      s.rotation.z = m.chaosRot[2] + (m.targetRot[2] - m.chaosRot[2]) * pp;
      s.scale.setScalar(m.base);
    }
  });

  return (
    <>
      {cards.map((c, i) => (
        <mesh
          key={c._idx}
          ref={(el) => { refs.current[i] = el; }}
          geometry={geo}
          onClick={(e) => {
            if (phase !== 'chaos') return;
            e.stopPropagation();
            onPick(c, e);
          }}
          onPointerOver={() => { if (phase === 'chaos') document.body.style.cursor = 'pointer'; }}
          onPointerOut={() => { document.body.style.cursor = 'auto'; }}
        >
          <meshBasicMaterial map={textures[i]} side={THREE.DoubleSide} transparent toneMapped={false} />
        </mesh>
      ))}
    </>
  );
}

export function Tree({ tree, report, phase, onPick, resetTick }) {
  const progress = useRef(1);
  const starTex = useMemo(makeStarTexture, []);
  useFrame((_, delta) => {
    const target = phase === 'formed' ? 1 : 0;
    const dt = Math.min(delta, 0.05);
    progress.current = THREE.MathUtils.damp(progress.current, target, 2.2, dt);
    if (Math.abs(progress.current - target) < 0.001) progress.current = target;
  });

  const { topY, radius, baseY } = CONFIG.tree;
  return (
    <>
      <Controls resetTick={resetTick} />
      <color attach="background" args={['#02090b']} />
      <ambientLight intensity={0.85} />
      <directionalLight position={[6, 12, 8]} intensity={1.5} />
      <pointLight position={[0, 5, 7]} intensity={40} distance={40} color="#ffd27a" />
      <pointLight position={[-6, -2, -4]} intensity={22} color="#2f9e7a" />

      {/* dark ground */}
      <mesh rotation-x={-Math.PI / 2} position={[0, baseY - 0.62, 0]}>
        <circleGeometry args={[16, 64]} />
        <meshStandardMaterial color="#0e1b16" metalness={0.5} roughness={0.4} />
      </mesh>

      {/* glowing pedestal */}
      <mesh rotation-x={-Math.PI / 2} position={[0, baseY - 0.5, 0]}>
        <circleGeometry args={[5.7, 64]} />
        <meshStandardMaterial color="#9ecdb4" emissive="#4d8a70" emissiveIntensity={0.55} metalness={0.25} roughness={0.42} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, baseY - 0.49, 0]}>
        <ringGeometry args={[5.5, 5.68, 64]} />
        <meshBasicMaterial color="#f4dc96" side={THREE.DoubleSide} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, baseY - 0.48, 0]}>
        <ringGeometry args={[4.92, 4.99, 64]} />
        <meshBasicMaterial color="#c9a24a" side={THREE.DoubleSide} transparent opacity={0.8} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, baseY - 0.47, 0]}>
        <ringGeometry args={[5.68, 6.25, 64]} />
        <meshBasicMaterial color="#ffe6a0" side={THREE.DoubleSide} transparent opacity={0.22} />
      </mesh>

      {/* glowing five-point star on top */}
      <sprite position={[0, topY + 0.55, 0]} scale={[2.6, 2.6, 1]}>
        <spriteMaterial map={starTex} transparent depthWrite={false} toneMapped={false} fog={false} />
      </sprite>
      <pointLight position={[0, topY + 0.6, 0]} intensity={30} color="#ffd27a" distance={14} />

      <Needles nodes={tree.nodes} domains={tree.domains || report.domains} progress={progress} />
      <Ornaments progress={progress} />
      <Cards tree={tree} report={report} progress={progress} phase={phase} onPick={onPick} />
    </>
  );
}
