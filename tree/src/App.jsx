import { useCallback, useEffect, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { CONFIG } from './config';
import { loadAll } from './data';
import { fmtDuration } from './select';
import { Tree } from './TreeScene';
import { BigCard } from './BigCard';

export default function App() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [phase, setPhase] = useState('formed');
  const [pinned, setPinned] = useState(null);
  const [closing, setClosing] = useState(false);
  const [resetTick, setResetTick] = useState(0);
  const clean = new URLSearchParams(window.location.search).get('clean') === '1';

  const pinnedRef = useRef(null);
  useEffect(() => { pinnedRef.current = pinned; }, [pinned]);

  useEffect(() => {
    let alive = true;
    loadAll()
      .then((d) => { if (alive) setData(d); })
      .catch((e) => { if (alive) setError(String(e && e.message || e)); });
    return () => { alive = false; };
  }, []);

  const closeCard = useCallback(() => {
    if (!pinnedRef.current) return;
    setClosing(true);
    window.setTimeout(() => { setPinned(null); setClosing(false); }, 360);
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        setPhase((p) => (p === 'formed' ? 'chaos' : 'formed'));
      } else if (e.key === 'r' || e.key === 'R') {
        setResetTick((t) => t + 1);
      } else if (e.key === 'Escape') {
        closeCard();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [closeCard]);

  // 一旦树开始归位（回到 FORMED），大卡片沿原路收回并淡出
  useEffect(() => {
    if (phase === 'formed') closeCard();
  }, [phase, closeCard]);

  const onPick = useCallback((card, e) => {
    const ne = e.nativeEvent || e;
    const x = ne.clientX ?? window.innerWidth / 2;
    const y = ne.clientY ?? window.innerHeight / 2;
    setClosing(false);
    setPinned({ card, x, y });
  }, []);

  if (error) {
    return (
      <div className="msg">
        <h2>数据还没生成 / 读取失败</h2>
        <p>{error}</p>
        <p>先在 tree 目录下运行：<code>node scripts/build-tree-data.mjs</code>（需要本机 quest 服务在跑）</p>
      </div>
    );
  }
  if (!data) return <div className="msg">正在加载 quest 年度数据…</div>;

  const { tree, report, details } = data;
  const pinnedDetail = pinned ? details[pinned.card.i] || null : null;

  return (
    <div className={`app${clean ? ' clean' : ''}`}>
      <Canvas
        camera={{ position: CONFIG.camera.position, fov: CONFIG.camera.fov, near: 0.1, far: 200 }}
        gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.1 }}
        dpr={[1, 1.75]}
        onPointerMissed={() => { if (pinnedRef.current) closeCard(); }}
      >
        <Tree tree={tree} report={report} phase={phase} onPick={onPick} resetTick={resetTick} />
      </Canvas>

      {!clean && (
        <>
          <div className="hud hud-top">
            <div className="kicker">QUEST · 年度圣诞树</div>
            <h1>{tree.meta.year} 节点年报</h1>
            <div className="sub">{tree.meta.span} · {tree.meta.workspaces} 个工作区</div>
          </div>

          <div className="hud hud-stats">
            <div className="stat"><b>{Number(tree.meta.total).toLocaleString()}</b><span>节点</span></div>
            <div className="stat"><b>{tree.meta.okRate}%</b><span>成功率</span></div>
            <div className="stat"><b>{Number(tree.meta.hours).toLocaleString()}h</b><span>机时</span></div>
            <div className="stat"><b>{fmtDuration(tree.meta.longest)}</b><span>最长节点</span></div>
            <div className="stat"><b>{tree.meta.weeks}</b><span>周</span></div>
          </div>

          <div className="hud hud-legend">
            {report.domains.map((d) => (
              <span className="lg" key={d.id}>
                <i style={{ background: d.color }} />
                {d.name} <em>{d.nodes}</em>
              </span>
            ))}
          </div>

          <div className="hud hud-actions">
            <button onClick={() => setPhase((p) => (p === 'formed' ? 'chaos' : 'formed'))}>
              {phase === 'formed' ? '🎆 炸开' : '🎄 归位'}
            </button>
            <span className="hint">空格：炸开 / 归位 · 拖拽旋转 · 滚轮缩放 · 炸开后点卡片看节点详情 · R 复位视角</span>
          </div>
        </>
      )}

      {pinned && (
        <BigCard
          card={pinned.card}
          detail={pinnedDetail}
          report={report}
          x={pinned.x}
          y={pinned.y}
          closing={closing}
        />
      )}
    </div>
  );
}
