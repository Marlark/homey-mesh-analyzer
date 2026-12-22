import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import suggestPlaces from '../../../lib/floorSuggest.mjs';

const MAX_FLOORS = 6;
const MAX_CHARS = 380000; // the app accepts 400000
// Classes, not inline colours: the page makes every utility class win.
const COLORS = { zigbee: 'bg-blue-600', zwave: 'bg-teal-600', matter: 'bg-violet-600' };

/** Makes the picture small enough to keep in the app: a JPEG of at most 1600 points wide. */
async function smallPicture(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = url;
    });
    let width = Math.min(1600, img.naturalWidth);
    for (;;) {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = Math.max(1, Math.round((img.naturalHeight * width) / img.naturalWidth));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL('image/jpeg', 0.8);
      if (data.length <= MAX_CHARS) return data;
      if (width <= 400) throw new Error('too big');
      width = Math.round(width * 0.75);
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}

const sameFloor = (positions, id, floor) => positions[id] && positions[id].floor === floor;

/**
 * The nodes on the floors of the house. You load a picture for each floor and
 * drag the nodes to their places. The pictures stay in the app.
 */
export default function FloorPlan({
  api, snapshot, selectedId, onSelect, t,
}) {
  const [plan, setPlan] = useState(null);
  const [floorId, setFloorId] = useState(null);
  const [placing, setPlacing] = useState(null); // a node that waits for a click on the picture
  const [name, setName] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const [names, setNames] = useState(false);
  const [suggested, setSuggested] = useState(null);
  const box = useRef(null);
  const drag = useRef(null);

  useEffect(() => {
    api('GET', '/floor-plan').then((p) => {
      setPlan(p);
      setFloorId((id) => id ?? p.floors[0]?.id ?? null);
    }, () => setError('saveFailed'));
  }, [api]);

  const nodes = snapshot.nodes;
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const problem = useMemo(() => new Set((snapshot.anomalies || []).map((a) => a.nodeId)), [snapshot]);

  // Sends the floors without pictures, so the pictures that are saved stay.
  const save = useCallback(async (next, withImage) => {
    setPlan(next);
    setError(null);
    try {
      const floors = next.floors.map((f) => (f.id === withImage ? f : { id: f.id, name: f.name }));
      const saved = await api('PUT', '/floor-plan', { floors, positions: next.positions });
      setPlan(saved);
      return saved;
    } catch {
      setError('saveFailed');
      return null;
    }
  }, [api]);

  if (!plan) return <p className="text-sm text-slate-500">{error ? t(`ui.floor.${error}`) : '…'}</p>;
  const floor = plan.floors.find((f) => f.id === floorId) || plan.floors[0] || null;

  const addFloor = async (event) => {
    event.preventDefault();
    const title = name.trim();
    if (!title || plan.floors.length >= MAX_FLOORS) return;
    const id = `f${Date.now().toString(36)}`;
    setName('');
    const saved = await save({ ...plan, floors: [...plan.floors, { id, name: title, image: null }] });
    if (saved) setFloorId(id);
  };

  const removeFloor = async () => {
    if (!sure) { setSure(true); return; }
    setSure(false);
    const floors = plan.floors.filter((f) => f.id !== floor.id);
    const positions = Object.fromEntries(Object.entries(plan.positions).filter(([, p]) => p.floor !== floor.id));
    setFloorId(floors[0]?.id ?? null);
    await save({ floors, positions });
  };

  const loadPicture = async (event) => {
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const image = await smallPicture(file);
      await save({ ...plan, floors: plan.floors.map((f) => (f.id === floor.id ? { ...f, image } : f)) }, floor.id);
    } catch {
      setError('imageBad');
    } finally {
      setBusy(false);
    }
  };

  const removePicture = () => save({ ...plan, floors: plan.floors.map((f) => (f.id === floor.id ? { ...f, image: null } : f)) }, floor.id);

  const spot = (event) => {
    const r = box.current.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (event.clientX - r.left) / r.width)),
      y: Math.min(1, Math.max(0, (event.clientY - r.top) / r.height)),
    };
  };
  const put = (id, at) => ({ ...plan, positions: { ...plan.positions, [id]: { floor: floor.id, ...at } } });

  const place = (event) => {
    if (!placing) return;
    save(put(placing, spot(event)));
    onSelect(placing);
    setPlacing(null);
  };

  const down = (event, id) => {
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id, moved: false };
  };
  const move = (event) => {
    if (!drag.current) return;
    drag.current.moved = true;
    setPlan(put(drag.current.id, spot(event)));
  };
  const up = (event) => {
    if (!drag.current) return;
    const { id, moved } = drag.current;
    drag.current = null;
    if (moved) save(put(id, spot(event)));
    else onSelect(id);
  };
  const key = (event, id) => {
    const step = event.shiftKey ? 0.05 : 0.01;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (!d) return;
    event.preventDefault();
    const at = plan.positions[id];
    save(put(id, { x: Math.min(1, Math.max(0, at.x + d[0])), y: Math.min(1, Math.max(0, at.y + d[1])) }));
  };

  const here = floor ? nodes.filter((n) => sameFloor(plan.positions, n.id, floor.id)) : [];
  const hereIds = new Set(here.map((n) => n.id));
  const lines = floor ? snapshot.edges.filter((e) => hereIds.has(e.source) && hereIds.has(e.target)) : [];
  const elsewhere = floor ? snapshot.edges
    .filter((e) => (hereIds.has(e.source) !== hereIds.has(e.target))
      && plan.positions[hereIds.has(e.source) ? e.target : e.source]).length : 0;
  const unplaced = nodes
    .filter((n) => !plan.positions[n.id] || !plan.floors.some((f) => f.id === plan.positions[n.id].floor))
    .sort((a, b) => a.name.localeCompare(b.name));
  const chosen = selectedId && byId.get(selectedId);
  const chosenAt = chosen && plan.positions[chosen.id];

  const suggest = () => {
    const added = suggestPlaces(nodes, plan.positions, floor.id);
    setSuggested(Object.keys(added).length);
    if (Object.keys(added).length > 0) save({ ...plan, positions: { ...plan.positions, ...added } });
  };

  return (
    <section className="space-y-3 rounded-lg border border-slate-200 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        {plan.floors.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={floor && f.id === floor.id}
            onClick={() => { setFloorId(f.id); setSure(false); setSuggested(null); }}
            className={`rounded border border-slate-300 px-2 py-1 ${floor && f.id === floor.id ? 'bg-slate-200 font-medium' : ''}`}
          >
            {f.name}
          </button>
        ))}
        {plan.floors.length < MAX_FLOORS && (
          <form onSubmit={addFloor} className="flex gap-1">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={40}
              aria-label={t('ui.floor.name')}
              placeholder={t('ui.floor.name')}
              className="w-32 rounded border border-slate-300 px-2 py-1"
            />
            <button type="submit" disabled={!name.trim()} className="rounded border border-slate-300 px-2 py-1 disabled:opacity-50">
              {t('ui.floor.add')}
            </button>
          </form>
        )}
      </div>

      {!floor && <p className="text-slate-500">{t('ui.floor.empty')}</p>}

      {floor && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <label className="cursor-pointer rounded border border-slate-300 px-2 py-1">
              {busy ? '…' : t(floor.image ? 'ui.floor.replaceImage' : 'ui.floor.loadImage')}
              <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={loadPicture} disabled={busy} className="sr-only" />
            </label>
            {floor.image && (
              <button type="button" onClick={removePicture} className="rounded border border-slate-300 px-2 py-1">{t('ui.floor.removeImage')}</button>
            )}
            <button type="button" onClick={suggest} className="rounded border border-slate-300 px-2 py-1">{t('ui.floor.suggest')}</button>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={names} onChange={(e) => setNames(e.target.checked)} />
              {t('ui.floor.names')}
            </label>
            <button type="button" onClick={removeFloor} className="ml-auto rounded border border-slate-300 px-2 py-1 text-red-600">
              {sure ? t('ui.floor.deleteSure') : t('ui.floor.delete')}
            </button>
          </div>
          {suggested !== null && (
            <p className="text-xs text-slate-500">{suggested > 0 ? t('ui.floor.suggested', { count: suggested }) : t('ui.floor.suggestedNone')}</p>
          )}
          {placing && <p className="rounded bg-amber-100 p-2">{t('ui.floor.placing', { name: byId.get(placing)?.name ?? '' })}</p>}

          <div className="relative w-full select-none overflow-hidden rounded border border-slate-200 bg-slate-100" style={{ touchAction: 'none' }}>
            {floor.image
              ? <img src={floor.image} alt={floor.name} draggable={false} className="block w-full" />
              : <div style={{ aspectRatio: '16 / 10' }} />}
            <div
              ref={box}
              role="presentation"
              onClick={place}
              className={`absolute inset-0 ${placing ? 'cursor-crosshair' : ''}`}
            >
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
                {lines.map((e) => {
                  const a = plan.positions[e.source];
                  const b = plan.positions[e.target];
                  return (
                    <line
                      key={`${e.source}>${e.target}`}
                      x1={a.x * 100}
                      y1={a.y * 100}
                      x2={b.x * 100}
                      y2={b.y * 100}
                      stroke="#64748b"
                      strokeOpacity="0.6"
                      strokeWidth="1.5"
                      vectorEffect="non-scaling-stroke"
                      strokeDasharray={e.routeKnown === false ? '4 3' : undefined}
                    />
                  );
                })}
              </svg>
              {here.map((n) => {
                const at = plan.positions[n.id];
                const bad = problem.has(n.id);
                return (
                  <button
                    key={n.id}
                    type="button"
                    title={n.name}
                    aria-label={n.name}
                    onPointerDown={(e) => down(e, n.id)}
                    onPointerMove={move}
                    onPointerUp={up}
                    onKeyDown={(e) => key(e, n.id)}
                    onClick={(e) => e.stopPropagation()}
                    className={`absolute flex h-5 w-5 ${bad ? 'bg-red-600' : COLORS[n.protocol] || 'bg-slate-500'} -translate-x-1/2 -translate-y-1/2 cursor-grab items-center justify-center border-2 border-white p-0 ${n.role === 'coordinator' ? 'rotate-45 rounded-sm' : 'rounded-full'} ${n.id === selectedId ? 'ring-2 ring-blue-600' : ''}`}
                    style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%` }}
                  >
                    {(names || n.id === selectedId) && (
                      <span className="pointer-events-none absolute top-full mt-0.5 whitespace-nowrap rounded bg-white/80 px-1 text-[10px] text-slate-800" style={{ transform: n.role === 'coordinator' ? 'rotate(-45deg)' : undefined }}>
                        {n.name}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
          <p className="text-xs text-slate-500">
            {t('ui.floor.help')}
            {elsewhere > 0 && ` ${t('ui.floor.otherFloors', { count: elsewhere })}`}
          </p>
        </>
      )}

      {chosen && floor && (
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-2">
          <span className="font-medium">{chosen.name}</span>
          {chosenAt ? (
            <>
              <label className="flex items-center gap-1">
                {t('ui.floor.moveTo')}
                <select
                  value={chosenAt.floor}
                  onChange={(e) => save({ ...plan, positions: { ...plan.positions, [chosen.id]: { floor: e.target.value, x: 0.5, y: 0.5 } } }).then(() => setFloorId(e.target.value))}
                  className="rounded border border-slate-300 px-1 py-0.5"
                >
                  {plan.floors.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                </select>
              </label>
              <button
                type="button"
                onClick={() => save({ ...plan, positions: Object.fromEntries(Object.entries(plan.positions).filter(([id]) => id !== chosen.id)) })}
                className="rounded border border-slate-300 px-2 py-1"
              >
                {t('ui.floor.unplace')}
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setPlacing(chosen.id)} className="rounded border border-slate-300 px-2 py-1">{t('ui.floor.place')}</button>
          )}
        </div>
      )}

      {floor && (
        <details open={unplaced.length > 0 && here.length === 0}>
          <summary className="cursor-pointer">{t('ui.floor.unplaced', { count: unplaced.length })}</summary>
          {unplaced.length === 0
            ? <p className="mt-1 text-slate-500">{t('ui.floor.allPlaced')}</p>
            : (
              <>
                <p className="mt-1 text-xs text-slate-500">{t('ui.floor.unplacedHelp')}</p>
                <ul className="mt-1 flex max-h-40 flex-wrap gap-1 overflow-auto">
                  {unplaced.map((n) => (
                    <li key={n.id}>
                      <button
                        type="button"
                        aria-pressed={placing === n.id}
                        onClick={() => { setPlacing(n.id); onSelect(n.id); }}
                        className={`rounded border border-slate-300 px-2 py-0.5 ${placing === n.id ? 'bg-slate-200' : ''}`}
                      >
                        {n.name}
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
        </details>
      )}

      <p className="text-xs text-slate-500">{t('ui.floor.privacy')}</p>
      {error && <p role="alert" className="text-red-600">{t(`ui.floor.${error}`)}</p>}
    </section>
  );
}
