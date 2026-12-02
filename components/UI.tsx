'use client';
import { useEffect, useState } from 'react';
import { useGame, CamPreset, FlightCam, liveScore, MANUAL_PENALTY } from '@/lib/store';
import logo from '@/assets/sonovision-logo.png';
import { FAULTS, HOW_IT_WORKS, MANUAL, MOTTO, STATIONS, STATION_BY_ID } from '@/lib/gameData';
import { simHolder } from '@/lib/sim';
import { sfx } from '@/lib/audio';
import { Entry, fetchBoard, fetchDivisions, fmtTime, onlineMode } from '@/lib/leaderboard';
import Confetti from './Confetti';

// ───────────────────────── shared bits ─────────────────────────

function Tries() {
  const { attempt, maxAttempts } = useGame();
  return (
    <div className="tries" title="Tries">
      <span>Try {Math.min(attempt, maxAttempts)} of {maxAttempts}</span>
      {Array.from({ length: maxAttempts }, (_, i) => (
        <span key={i} className={`pip ${i < attempt - 1 ? 'used' : i === attempt - 1 ? 'now' : ''}`}>✈</span>
      ))}
    </div>
  );
}

function Elapsed() {
  const { startedAt, finishedAt } = useGame();
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(id);
  }, []);
  if (!startedAt) return null;
  return <span className="timer" title="Time since you entered the hangar">⏱ {fmtTime(((finishedAt ?? Date.now()) - startedAt) / 1000)}</span>;
}

function PlayerChip() {
  const p = useGame((s) => s.player);
  return <span className="player-chip">{p.name} · {p.division}</span>;
}

function ScoreBadge() {
  const { attempt, manualPeeks, screen, score } = useGame();
  const v = screen === 'victory' || screen === 'gameover' ? score : liveScore(attempt, manualPeeks);
  return <span className="score-badge" title="1000 − 300 per extra try − 50 per manual look">★ {v} pts</span>;
}

function Toast() {
  const toast = useGame((s) => s.toast);
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!toast) return;
    setShow(true);
    const id = setTimeout(() => setShow(false), 2600);
    return () => clearTimeout(id);
  }, [toast]);
  if (!toast || !show) return null;
  return <div key={toast.t} className="toast">{toast.text}</div>;
}

/** Global navigation bar — visible on every screen */
export function Navbar() {
  const g = useGame();
  const playing = g.screen !== 'intro';
  const manualAvailable = g.screen === 'hangar' || g.screen === 'debrief';
  return (
    <>
      <nav className="navbar">
        <div className="brandbox">
          <img src={logo.src} alt="Sonovision — Ortec Group" className="company-logo" />
          <span className="divider" />
          <span className="gamename">SKYFORGE</span>
        </div>
        {playing && (
          <div className="mid">
            <PlayerChip />
            <Tries />
            <Elapsed />
            <ScoreBadge />
          </div>
        )}
        <div className="top-actions">
          {manualAvailable && (
            <button className="btn ghost" onClick={g.openManual} title={`Each look costs ${MANUAL_PENALTY} points`}>
              📖 Manual <small>(−{MANUAL_PENALTY})</small>
            </button>
          )}
          <button className="btn lb-btn" onClick={g.openBoard}>🏆 Leaderboard</button>
          <button className="btn ghost" onClick={g.toggleMute} aria-label="Sound">{g.muted ? '🔇' : '🔊'}</button>
        </div>
      </nav>
      <Toast />
    </>
  );
}

function ManualBody() {
  return (
    <div className="manual">
      {MANUAL.map((s) => (
        <section key={s.n}>
          <h4>{s.n} {s.title}</h4>
          <ul>{s.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
        </section>
      ))}
    </div>
  );
}

export function ManualModal() {
  const close = useGame((s) => s.closeManual);
  return (
    <div className="modal-back" onClick={close}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>AERO-180 Assembly & Flight Manual</h3>
          <button className="btn ghost" onClick={close}>Close ✕</button>
        </div>
        <ManualBody />
      </div>
    </div>
  );
}

// ───────────────────────── intro / briefing ─────────────────────────

export function Intro() {
  const begin = useGame((s) => s.beginCampaign);
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState<string | null>(null);
  const start = async () => {
    setBusy(true);
    setBlocked(null);
    const msg = await begin();
    setBusy(false);
    if (msg) { setBlocked(msg); sfx('warn'); } else sfx('good');
  };
  const player = useGame((s) => s.player);
  const setPlayer = useGame((s) => s.setPlayer);
  const openBoard = useGame((s) => s.openBoard);
  const [page, setPage] = useState(0); // 0 = how it works, 1..n manual pages
  const [seen, setSeen] = useState<Set<number>>(new Set([0]));
  const [ack, setAck] = useState(false);
  const total = 1 + MANUAL.length;
  const go = (p: number) => { setPage(p); setSeen((s) => new Set(s).add(p)); };
  const allSeen = seen.size >= total;
  return (
    <div className="intro">
      <div className="intro-card">
        <div className="brand">SKYFORGE</div>
        <div className="sub">3D Flight Assembly · AERO-180 Trainer</div>
        <p className="motto">Game motto: {MOTTO}</p>

        <div className="tabs">
          <button className={page === 0 ? 'on' : ''} onClick={() => go(0)}>1. How the game works</button>
          <button className={page > 0 ? 'on' : ''} onClick={() => go(Math.max(1, page))}>2. Flight manual</button>
        </div>

        <div className="intro-body">
          {page === 0 ? (
            <ol className="how">{HOW_IT_WORKS.map((t, i) => <li key={i}>{t}</li>)}</ol>
          ) : (
            <div className="manual">
              <section>
                <h4>{MANUAL[page - 1].n} {MANUAL[page - 1].title}</h4>
                <ul>{MANUAL[page - 1].lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
              </section>
            </div>
          )}
        </div>

        <div className="pager">
          <button className="btn ghost" disabled={page === 0} onClick={() => go(page - 1)}>← Back</button>
          <div className="dots">
            {Array.from({ length: total }, (_, i) => (
              <span key={i} className={`dot ${i === page ? 'cur' : seen.has(i) ? 'seen' : ''}`} onClick={() => go(i)} />
            ))}
          </div>
          <button className="btn ghost" disabled={page === total - 1} onClick={() => go(page + 1)}>Next →</button>
        </div>

        <label className={`ack ${allSeen ? '' : 'dim'}`}>
          <input type="checkbox" disabled={!allSeen} checked={ack} onChange={(e) => setAck(e.target.checked)} />
          {allSeen ? 'I have read the instructions and the full flight manual.' : `Read every page to continue (${seen.size}/${total} read)`}
        </label>
        <div className="player-form">
          <label>
            <span>Your name</span>
            <input value={player.name} maxLength={40} placeholder="e.g. Aisha Khan" onChange={(e) => { setBlocked(null); setPlayer({ ...player, name: e.target.value }); }} />
          </label>
          <label>
            <span>Division</span>
            <input value={player.division} maxLength={40} placeholder="e.g. Engineering B" onChange={(e) => { setBlocked(null); setPlayer({ ...player, division: e.target.value }); }} />
          </label>
        </div>
        {blocked && <p className="blocked">{blocked}</p>}
        <p className="small rules">Each player gets <b>one campaign with a maximum of 3 tries</b>. A try is used as soon as the aircraft rolls out for its test flight. After you fly successfully or use all 3 tries, you cannot play again.</p>
        <div className="intro-actions">
          <button className="btn ghost" onClick={openBoard}>🏆 Leaderboard</button>
          <button className="btn primary big" disabled={busy || !ack || !player.name.trim() || !player.division.trim()} onClick={start}>
            {busy ? 'Checking your tries…' : !player.name.trim() || !player.division.trim() ? 'Enter your name and division' : 'Enter the hangar'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ───────────────────────── hangar UI ─────────────────────────

const CAMS: { id: CamPreset; label: string }[] = [
  { id: 'orbit', label: 'Orbit' }, { id: 'front', label: 'Front' }, { id: 'side', label: 'Side' }, { id: 'top', label: 'Top' },
  { id: 'rear', label: 'Rear' }, { id: 'under', label: 'Under' }, { id: 'closeup', label: 'Close-up' }, { id: 'table', label: 'Parts table' },
  { id: 'cockpit', label: 'Cockpit (inside)' },
];

export function HangarUI() {
  const g = useGame();
  const station = STATIONS[g.stationIdx];
  const st = station ? g.build[station.id] : null;
  const allDone = g.stationIdx >= STATIONS.length;
  const configsSet = station ? station.configs.every((c) => st!.config[c.id] !== null) : false;
  const canConfirm = station && st && st.installed && configsSet && !g.installAnim;

  return (
    <>
      <div className="stations">
        <h5>Assembly stations</h5>
        {STATIONS.map((s, i) => (
          <div key={s.id} className={`st-row ${i < g.stationIdx ? 'done' : i === g.stationIdx ? 'cur' : 'lock'}`}>
            <span className="num">{i < g.stationIdx ? '✓' : s.n}</span>
            {s.title}
          </div>
        ))}
        {g.manualPeeks > 0 && <div className="peeks">Manual looks: {g.manualPeeks}</div>}
      </div>

      <div className="panel">
        {allDone ? (
          <div>
            <div className="st-kicker">Assembly complete</div>
            <h2>Ready for roll-out</h2>
            <p className="task">All 9 stations are signed off. The AERO-180 will be towed to runway 36 for its test flight. If anything was done wrong, the flight will show it.</p>
            <ul className="summary">
              {STATIONS.map((s) => {
                const b = g.build[s.id];
                const part = s.part?.options.find((o) => o.id === b.part)?.name;
                const cfg = s.configs.map((c) => {
                  const v = b.config[c.id];
                  return c.kind === 'slider' ? `${v} ${c.unit}` : c.options?.find((o) => o.value === v)?.label;
                });
                return <li key={s.id}><b>{s.n}. {s.title}:</b> {[part, ...cfg].filter(Boolean).join(' · ')}</li>;
              })}
            </ul>
            <button className="btn primary big" onClick={() => { sfx('good'); g.launch(); }}>🛫 Launch test flight</button>
          </div>
        ) : (
          <div>
            <div className="st-kicker">Station {station.n} / {STATIONS.length}</div>
            <h2>{station.title}</h2>
            <p className="task">{station.task}</p>

            {station.part && (
              <div className="block">
                <h6>1 · Choose the {station.part.label.toLowerCase()}</h6>
                {!st!.installed ? (
                  <>
                    <div className="cards">
                      {station.part.options.map((o) => (
                        <button key={o.id} className={`card ${g.selected === o.id ? 'sel' : ''}`} onClick={() => { g.select(o.id); sfx('select'); }} disabled={!!g.installAnim}>
                          <div className="card-t"><span className={`tagdot ${o.tag}`} />{o.name}</div>
                          {o.specs.map((sp) => <div key={sp} className="spec">{sp}</div>)}
                        </button>
                      ))}
                    </div>
                    <button className="btn primary" disabled={!g.selected || !!g.installAnim} onClick={() => g.install()}>
                      {g.installAnim ? 'Installing…' : g.selected ? 'Install selected part' : 'Select a part first'}
                    </button>
                    <p className="hint">Tip: you can also click parts on the 3D table, then click the glowing ghost on the aircraft.</p>
                  </>
                ) : (
                  <div className="installed">✓ Installed: {station.part.options.find((o) => o.id === st!.part)?.name}</div>
                )}
              </div>
            )}

            {(st!.installed || !station.part) && station.configs.length > 0 && (
              <div className="block">
                <h6>{station.part ? '2 · Set up' : 'Checklist'}</h6>
                {station.configs.map((c) => {
                  const v = st!.config[c.id];
                  return (
                    <div key={c.id} className="cfg">
                      <div className="cfg-l">{c.label}{c.where === 'outside' && station.inside ? <em> (outside the aircraft)</em> : null}</div>
                      {c.kind === 'slider' ? (
                        <div className="slider">
                          <input type="range" min={c.min} max={c.max} step={c.step} value={Number(v)} onChange={(e) => g.setConfig(c.id, Number(e.target.value))} />
                          <span className="val">{v} {c.unit}</span>
                        </div>
                      ) : (
                        <div className="seg">
                          {c.options!.map((o) => (
                            <button key={o.value} className={v === o.value ? 'on' : ''} onClick={() => { g.setConfig(c.id, o.value); sfx('click'); }}>{o.label}</button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
                {station.id === 'preflight' && <p className="hint">Each item starts in its parked state. Look around the cockpit (drag to look), and use Side or Under view to find the pitot tube. You can click items in 3D too.</p>}
              </div>
            )}

            <button className="btn confirm" disabled={!canConfirm} onClick={() => { sfx('clunk'); g.confirmStation(); }}>
              Confirm station {station.n} ✓
            </button>
            <p className="hint small">A confirmed station is locked for this try.</p>
          </div>
        )}
      </div>

      <div className="cambar">
        {CAMS.map((c) => (
          <button key={c.id} className={g.cam === c.id ? 'on' : ''} onClick={() => g.setCam(c.id)}>{c.label}</button>
        ))}
        <span className="sep" />
        <button className={g.xray ? 'on xr' : 'xr'} onClick={() => g.setXray(!g.xray)}>X-RAY {g.xray ? 'ON' : 'OFF'}</button>
        <span className="cam-hint">Drag to rotate · scroll to zoom · right-drag to pan</span>
      </div>
    </>
  );
}

// ───────────────────────── flight HUD ─────────────────────────

const FCAMS: { id: FlightCam; label: string }[] = [
  { id: 'chase', label: 'Chase' }, { id: 'side', label: 'Side' }, { id: 'cockpit', label: 'Cockpit' }, { id: 'tower', label: 'Tower' }, { id: 'orbit', label: 'Free orbit' },
];

export function FlightHUD() {
  const g = useGame();
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((x) => x + 1), 100);
    return () => clearInterval(id);
  }, []);
  const s = simHolder.s;
  if (!s) return null;
  const v = s.vis;
  const ended = s.phase === 'ended' && s.t - s.endT > (s.outcome === 'success' ? 1.2 : 2.2);
  const celebrate = s.phase === 'ended' && s.outcome === 'success';
  const label = s.phase === 'ended' ? (s.outcome === 'success' ? 'Flight complete' : s.outcome === 'abort' ? 'Aborted' : 'Crashed') : s.phase === 'failing' ? 'EMERGENCY' : s.lastPhaseLabel;
  return (
    <>
      <div className="hud">
        <div className={`phase ${s.phase === 'failing' || s.outcome === 'crash' ? 'bad' : ''}`}>{label}</div>
        <div className="gauges">
          <div><b>{Math.round(v.asi)}</b><span>kt ASI</span></div>
          <div><b>{Math.round(v.alt)}</b><span>ft ALT</span></div>
          <div><b>{Math.round(v.rpm)}</b><span>RPM</span></div>
          <div><b>{Math.round(v.vsi)}</b><span>fpm VSI</span></div>
        </div>
      </div>
      <div className="log">
        {g.log.map((l, i) => <div key={i + l} className="log-l">{l}</div>)}
      </div>
      <div className="cambar">
        {FCAMS.map((c) => (
          <button key={c.id} className={g.flightCam === c.id ? 'on' : ''} onClick={() => g.setFlightCam(c.id)}>{c.label}</button>
        ))}
      </div>
      {celebrate && <Confetti bursts={4} />}
      {ended && (
        <div className={`result ${s.outcome}`}>
          <div className="r-big">{s.outcome === 'success' ? 'IT FLIES!' : s.outcome === 'abort' ? 'FLIGHT FAILED' : 'CRASH'}</div>
          <div className="r-sub">{s.outcome === 'success' ? 'Every step was done correctly. Enjoy the victory lap!' : s.fault?.title}</div>
          <button className="btn primary big" onClick={g.toDebrief}>{s.outcome === 'success' ? 'See results' : 'Open accident investigation'}</button>
        </div>
      )}
    </>
  );
}

// ───────────────────────── debrief / game over / victory ─────────────────────────

export function Debrief() {
  const g = useGame();
  const r = g.lastResult!;
  const dur = g.startedAt ? ((g.finishedAt ?? Date.now()) - g.startedAt) / 1000 : 0;
  const best = Math.max(0, ...g.history.map((h) => h.completion));
  if (g.screen === 'victory') {
    return (
      <div className="debrief-back clear">
        <Confetti bursts={3} />
        <div className="debrief win">
          <div className="st-kicker">Test flight report · {g.player.name} · {g.player.division}</div>
          <h1>The AERO-180 flies!</h1>
          <p>You assembled the aircraft exactly to the manual. It took off, climbed to 360 ft and flew its circuit. Your campaign is complete.</p>
          <div className="stats">
            <div><b>100%</b><span>complete</span></div>
            <div><b>{r.attempt}</b><span>{r.attempt === 1 ? 'try' : 'tries'}</span></div>
            <div><b>{fmtTime(dur)}</b><span>time</span></div>
            <div><b>{g.score}</b><span>score</span></div>
          </div>
          <SubmitStatus />
          {g.history.length > 1 && <p className="small">Earlier tries: {g.history.filter((h) => !h.success).map((h) => `Try ${h.attempt} — ${h.mistakes.length} mistake(s)`).join(' · ')}</p>}
          <div className="win-actions">
            <button className="btn ghost big" onClick={g.openBoard}>🏆 View leaderboard</button>
            <button className="btn primary big" onClick={g.restart}>Next player</button>
          </div>
        </div>
      </div>
    );
  }
  const over = g.screen === 'gameover';
  const primary = r.primary ? FAULTS[r.primary] : null;
  return (
    <div className="debrief-back">
      <div className="debrief">
        <div className="st-kicker">Accident investigation · Try {r.attempt} of {g.maxAttempts}</div>
        <h1>{over ? 'Out of tries — the aircraft never flew' : 'Why it crashed'}</h1>
        {primary && (
          <div className="primary">
            <div className="p-head"><span className="phase-chip">{primary.phase}</span>{primary.title}</div>
            <p><b>What happened:</b> {primary.happened}</p>
            <p><b>Why:</b> {primary.cause}</p>
            <p><b>Manual:</b> {primary.fix}</p>
          </div>
        )}
        <h3>All mistakes found in this build ({r.mistakes.length})</h3>
        <p className="small">Each mistake causes its own problem. Fixing only the first one is not enough, because the next mistake would bring the aircraft down at a later stage of the flight.</p>
        <div className="mistakes">
          {r.mistakes.map((m, i) => {
            const f = FAULTS[m.faultId];
            return (
              <div key={i} className={`mistake ${i === 0 ? 'first' : ''}`}>
                <div className="m-top">
                  <span className="m-st">Station {STATION_BY_ID[m.station].n} · {STATION_BY_ID[m.station].title}</span>
                  <span className="phase-chip">{f.phase}</span>
                </div>
                <div className="m-title">{f.title}</div>
                <div className="m-row"><b>You chose:</b> {m.chose}</div>
                <div className="m-row"><b>Problem:</b> {f.cause}</div>
                <div className="m-row fix"><b>Fix:</b> {f.fix}</div>
              </div>
            );
          })}
        </div>
        {over ? (
          <>
            <div className="stats">
              <div><b>{best}%</b><span>best completion</span></div>
              <div><b>{r.attempt}</b><span>tries</span></div>
              <div><b>{fmtTime(dur)}</b><span>time</span></div>
            </div>
            <SubmitStatus />
            <p>All {g.maxAttempts} tries are used, so this player’s challenge is over and cannot be restarted.</p>
            <div className="win-actions">
              <button className="btn ghost big" onClick={g.openBoard}>🏆 View leaderboard</button>
              <button className="btn primary big" onClick={g.restart}>Next player</button>
            </div>
          </>
        ) : (
          <div className="db-actions">
            <span>{g.maxAttempts - r.attempt} {g.maxAttempts - r.attempt === 1 ? 'try' : 'tries'} left. The next try starts from a bare fuselage.</span>
            <button className="btn ghost" onClick={g.openManual}>📖 Review manual (−{MANUAL_PENALTY} pts)</button>
            <button className="btn primary big" onClick={g.nextAttempt}>Start try {r.attempt + 1}</button>
          </div>
        )}
      </div>
    </div>
  );
}

// ───────────────────────── leaderboard ─────────────────────────

function SubmitStatus() {
  const sub = useGame((s) => s.submit);
  if (sub.state === 'idle') return null;
  const txt =
    sub.state === 'saving' ? 'Saving your run to the leaderboard…'
    : sub.state === 'error' ? `Could not save the run: ${sub.error}`
    : sub.mode === 'online' ? 'Run saved to the leaderboard ✓'
    : sub.error ? `Saved on this device only (Supabase error: ${sub.error})`
    : 'Saved on this device ✓ (connect Supabase for a shared board)';
  return <p className={`submit ${sub.state}`}>{txt}</p>;
}

export function LeaderboardModal() {
  const close = useGame((s) => s.closeBoard);
  const myId = useGame((s) => s.submit.id);
  const me = useGame((s) => s.player);
  const [division, setDivision] = useState<string | null>(null);
  const [divisions, setDivisions] = useState<string[]>([]);
  const [rows, setRows] = useState<Entry[] | null>(null);
  const [mode, setMode] = useState<'online' | 'local'>(onlineMode() ? 'online' : 'local');
  const [err, setErr] = useState<string | undefined>();
  useEffect(() => { fetchDivisions().then(setDivisions); }, []);
  useEffect(() => {
    setRows(null);
    fetchBoard(division).then((r) => { setRows(r.rows); setMode(r.mode); setErr(r.error); });
  }, [division]);
  return (
    <div className="modal-back" onClick={close}>
      <div className="modal board" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>🏆 Leaderboard</h3>
          <button className="btn ghost" onClick={close}>Close ✕</button>
        </div>
        <div className="board-bar">
          <select value={division ?? ''} onChange={(e) => setDivision(e.target.value || null)}>
            <option value="">All divisions</option>
            {divisions.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
          {me.division && divisions.includes(me.division) && division !== me.division && (
            <button className="btn ghost" onClick={() => setDivision(me.division)}>My division</button>
          )}
          <span className={`mode ${mode}`}>{mode === 'online' ? '● Live · Supabase' : '● This device only'}</span>
        </div>
        {err && <p className="submit error">Supabase: {err} (showing this device’s runs)</p>}
        <p className="small">Ranked by: flew first → completion % → fewest tries → fastest time.</p>
        {!rows ? (
          <p className="small">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="empty">No runs yet{division ? ` in ${division}` : ''}. Be the first engineer on the board!</p>
        ) : (
          <div className="scroll">
            <table className="lb">
              <thead>
                <tr><th>#</th><th>Name</th><th>Division</th><th>Result</th><th className="num">Complete</th><th className="num">Tries</th><th className="num">Time</th><th className="num">Score</th></tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.id} className={r.id === myId ? 'me' : ''}>
                    <td className="rank">{i < 3 ? ['🥇', '🥈', '🥉'][i] : i + 1}</td>
                    <td>{r.player_name}</td>
                    <td>{r.division}</td>
                    <td>{r.success ? <span className="ok">✈ Flew</span> : <span className="no">✕ Crashed</span>}</td>
                    <td className="num"><span className="bar"><i style={{ width: `${r.completion_pct}%` }} /></span>{r.completion_pct}%</td>
                    <td className="num">{r.attempts}</td>
                    <td className="num">{fmtTime(r.duration_seconds)}</td>
                    <td className="num">{r.score}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
