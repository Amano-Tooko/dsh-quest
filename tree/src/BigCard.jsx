import { useEffect, useState } from 'react';
import { VERDICT_LABEL } from './config';
import { cleanSummary, fmtDate, fmtDuration } from './select';

export function BigCard({ card, detail, report, x, y, closing }) {
  const dom = report.domains[card.d] || { name: '—', id: '', color: '#8a9bb5' };
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const winW = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const winH = typeof window !== 'undefined' ? window.innerHeight : 800;
  const dx = Math.round((x ?? winW / 2) - winW / 2);
  const dy = Math.round((y ?? winH / 2) - winH / 2);
  const open = entered && !closing;
  const style = {
    transform: open
      ? 'translate(-50%, -50%) scale(1)'
      : `translate(-50%, -50%) translate(${dx}px, ${dy}px) scale(0.14)`,
    opacity: closing ? 0 : 1,
    transition: open
      ? 'transform 0.48s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.3s'
      : 'transform 0.34s ease-in, opacity 0.34s ease-in',
  };

  const row = report.matrix[card.d] || [];
  const badges = report.techs
    .map((t, i) => ({ short: t.short, count: row[i] || 0 }))
    .filter((b) => b.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const weeks = report.weeks || [];
  const maxTotal = Math.max(1, ...weeks.map((w) => w.total));
  const dur = detail?.runSeconds ?? card.s;
  const ws = detail?.workspace || '';
  const via = detail?.via || '';
  const exitCode = detail?.exitCode;

  return (
    <div className="bigcard" style={style} onClick={(e) => e.stopPropagation()}>
      <div className="bc-label">归属</div>
      <div className="bc-domain"> {dom.name} </div>
      {ws && <div className="bc-ws">{ws}</div>}

      <div className="bc-label" style={{ marginTop: 12 }}>当前节点</div>
      <div className="bc-node">{card.i}</div>
      <div className="bc-chips">
        <span className={`vchip v${card.v}`}>{VERDICT_LABEL[card.v] ?? '—'}</span>
        <span>⏱ {fmtDuration(dur)}</span>
        <span>📅 {fmtDate(card.t)}</span>
        {exitCode !== null && exitCode !== undefined && <span>exit {exitCode}</span>}
        {via && <span>via {via}</span>}
      </div>

      <div className="bc-label">干了什么 / 输出</div>
      <div className="bc-summary">{cleanSummary(detail?.summary || card.m, 230)}</div>

      <div className="bc-label">01 涉猎方向（关键词）</div>
      <div className="bc-kw">
        {badges.length
          ? badges.map((b) => (
            <span className="kbadge" key={b.short}>
              <i>{b.short}</i>
              <b>{b.count}</b>
            </span>
          ))
          : <span className="bc-dim">—</span>}
      </div>

      <div className="bc-label">02 每周实验节奏（节点数）</div>
      <div className="bc-weeks">
        {weeks.map((w) => {
          const keys = Object.keys(w.byDomain || {});
          return (
            <div className="wk" key={w.week}>
              <div className="wk-total">{w.total || ''}</div>
              <div className="wk-stack" style={{ height: Math.max(3, Math.round((w.total / maxTotal) * 72)) + 'px' }}>
                {report.domains.map((d) => {
                  const c = w.byDomain?.[d.id] || 0;
                  if (!c) return null;
                  const active = d.id === dom.id;
                  return (
                    <div
                      key={d.id}
                      className="wk-seg"
                      style={{
                        height: `${(c / w.total) * 100}%`,
                        background: d.color,
                        opacity: active ? 1 : 0.26,
                      }}
                      title={`${d.name}: ${c}`}
                    />
                  );
                })}
                {keys
                  .filter((k) => !report.domains.some((d) => d.id === k))
                  .map((k) => (
                    <div key={k} className="wk-seg" style={{ height: `${(w.byDomain[k] / w.total) * 100}%`, background: '#6b7f95', opacity: 0.3 }} />
                  ))}
              </div>
              <div className="wk-label">{w.week.slice(5)}</div>
            </div>
          );
        })}
      </div>

      <div className="bc-foot">数据来源：quest 账本 · 本地快照 · 点击空白处关闭</div>
    </div>
  );
}
