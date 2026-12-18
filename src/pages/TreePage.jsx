import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Header from '../components/Header.jsx';
import Footer from '../components/Footer.jsx';
import TreeView from '../components/TreeView.jsx';
import PersonPanel from '../components/PersonPanel.jsx';
import AppearancePanel from '../components/AppearancePanel.jsx';
import ProfileModal from '../components/ProfileModal.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import PrintDialog from '../components/PrintDialog.jsx';
import Avatar from '../components/Avatar.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { api, apiUpload } from '../api.js';
import { themeVars } from '../themes.js';
import { addRelative, blankPerson, deletePerson, displayName, stats as treeStats, updatePerson } from '../utils/tree.js';
import { relationshipLabel, relationshipMeta } from '../utils/relationships.js';
import { layoutTree } from '../utils/layout.js';
import { formatDate, placeLabel } from '../utils/places.js';

/** Before → after rows for the edit confirmation. */
function describeChanges(before, patch, isNew) {
  const show = (v) => (v === null || v === undefined || v === '' ? '—' : String(v));
  const rows = [];
  const field = (label, a, b) => {
    if (show(a) !== show(b) || (isNew && show(b) !== '—')) rows.push({ label, from: isNew ? '—' : show(a), to: show(b) });
  };
  field('Name', before.name, patch.name);
  field('Gender', before.gender === 'male' ? 'Male' : 'Female', patch.gender === 'male' ? 'Male' : 'Female');
  field('Birthday', formatDate(before.birthDate), formatDate(patch.birthDate));
  field('Birth year', before.birth, patch.birth);
  field('Living', before.living ? 'Yes' : 'No', patch.living ? 'Yes' : 'No');
  field('Death year', before.death, patch.death);
  field('Birthplace', before.birthPlace, patch.birthPlace);
  field('Lives in', placeLabel(before.residenceCountry, before.residenceState), placeLabel(patch.residenceCountry, patch.residenceState));
  field('Notes', before.notes, patch.notes);
  if ((before.photo || null) !== (patch.photo || null)) {
    rows.push({ label: 'Photo', from: before.photo ? 'Photo' : 'None', to: patch.photo ? (before.photo ? 'New photo' : 'Photo added') : 'Removed' });
  }
  return rows;
}

const MIN_SCALE = 0.25;
const MAX_SCALE = 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export default function TreePage() {
  const { user, setUser, logout } = useAuth();
  const [tree, setTree] = useState(null);
  const [settings, setSettings] = useState({ theme: 'classic', background: null, overlay: 0.35, showExtended: true });
  const [loadError, setLoadError] = useState('');
  const [saveStatus, setSaveStatus] = useState('idle');
  const [updatedAt, setUpdatedAt] = useState(null);

  const [collapsed, setCollapsed] = useState(() => new Set());
  const [selectedId, setSelectedId] = useState(null);
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(null); // { id, snapshot } for a just-added person
  const [panel, setPanel] = useState(null); // 'appearance' | null
  const [profileOpen, setProfileOpen] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);

  // Ctrl+P / Cmd+P opens the print dialog (printing the screen itself would cut the tree off)
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setPrintOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const [view, setView] = useState({ x: 0, y: 0, scale: 1 });
  const [fitRequest, setFitRequest] = useState(0);
  const [confirmState, setConfirmState] = useState(null);

  /** Show a confirmation dialog; `onConfirm` runs only if the user agrees. */
  const askConfirm = (opts) => setConfirmState(opts);
  const closeConfirm = useCallback(() => setConfirmState(null), []);

  const viewportRef = useRef(null);
  const contentRef = useRef(null);
  const drag = useRef(null);
  const saveTimer = useRef(null);
  const settingsTimer = useRef(null);
  const lastRoot = useRef(null);

  // ── Load ───────────────────────────────────────────
  useEffect(() => {
    Promise.all([api('/tree'), api('/settings')])
      .then(([t, s]) => {
        setTree(t.tree);
        setUpdatedAt(t.tree.updatedAt);
        setSettings(s.settings);
        setFitRequest((n) => n + 1);
      })
      .catch((err) => setLoadError(err.message));
  }, []);

  // ── Save (debounced) ───────────────────────────────
  const commitTree = useCallback((next) => {
    setTree(next);
    setSaveStatus('saving');
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      try {
        const res = await api('/tree', { method: 'PUT', body: { tree: next } });
        setUpdatedAt(res.updatedAt);
        setSaveStatus('saved');
      } catch {
        setSaveStatus('error');
      }
    }, 600);
  }, []);

  const changeSettings = useCallback((patch) => {
    setSettings((s) => {
      const next = { ...s, ...patch };
      clearTimeout(settingsTimer.current);
      settingsTimer.current = setTimeout(() => {
        // the photo itself is uploaded separately (see uploadBackground); never send it here
        const { theme, overlay, showExtended } = next;
        api('/settings', { method: 'PUT', body: { theme, overlay, showExtended } }).catch(() => setSaveStatus('error'));
      }, 400);
      return next;
    });
  }, []);

  /** Save a background photo to the server's data folder right away. */
  const uploadBackground = useCallback(async (blob) => {
    const { settings: saved } = await apiUpload('/settings/background', blob);
    setSettings((s) => ({ ...s, background: saved.background }));
  }, []);

  const removeBackground = useCallback(async () => {
    const { settings: saved } = await api('/settings/background', { method: 'DELETE' });
    setSettings((s) => ({ ...s, background: saved.background }));
  }, []);

  // Warn before closing the tab with unsaved edits
  useEffect(() => {
    const warn = (e) => {
      if (saveStatus === 'saving') {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [saveStatus]);

  // ── Pan & zoom ─────────────────────────────────────
  const fit = useCallback(() => {
    const vp = viewportRef.current;
    const content = contentRef.current;
    if (!vp || !content) return;
    const cw = content.offsetWidth;
    const ch = content.offsetHeight;
    const vw = vp.clientWidth;
    const vh = vp.clientHeight;
    const scale = clamp(Math.min(1, (vw - 48) / cw, (vh - 48) / ch), MIN_SCALE, MAX_SCALE);
    setView({ scale, x: (vw - cw * scale) / 2, y: Math.max(24, vh - ch * scale - 24) });
  }, []);

  const showExtended = settings.showExtended !== false;
  const meta = useMemo(() => (tree ? relationshipMeta(tree) : null), [tree]);
  const layout = useMemo(
    () => (tree ? layoutTree(tree, { collapsed, showExtended }) : null),
    [tree, collapsed, showExtended]
  );

  // Keep the home person in the same spot on screen when the tree grows or shrinks
  useLayoutEffect(() => {
    if (!layout?.rootNode) return;
    const { x, y } = layout.rootNode;
    const prev = lastRoot.current;
    lastRoot.current = { x, y };
    if (prev && (prev.x !== x || prev.y !== y)) {
      setView((v) => ({ ...v, x: v.x - (x - prev.x) * v.scale, y: v.y - (y - prev.y) * v.scale }));
    }
  }, [layout]);

  useLayoutEffect(() => {
    if (fitRequest) fit();
  }, [fitRequest, fit]);

  useEffect(() => {
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [fit]);

  const zoomAt = useCallback((factor, cx, cy) => {
    setView((v) => {
      const scale = clamp(v.scale * factor, MIN_SCALE, MAX_SCALE);
      const k = scale / v.scale;
      return { scale, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k };
    });
  }, []);

  const zoomCenter = (factor) => {
    const vp = viewportRef.current;
    zoomAt(factor, vp.clientWidth / 2, vp.clientHeight / 2);
  };

  const onWheel = (e) => {
    // scrolling inside the detail / appearance panel must not zoom the tree behind it
    if (e.target.closest('.side-panel, .modal-backdrop')) return;
    const rect = viewportRef.current.getBoundingClientRect();
    zoomAt(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX - rect.left, e.clientY - rect.top);
  };

  const onPointerDown = (e) => {
    if (e.target.closest('button, input, textarea, .side-panel')) return;
    // stop the browser from starting a text selection (drag) or selecting a word (double-click)
    if (e.pointerType === 'mouse') e.preventDefault();
    window.getSelection()?.removeAllRanges();
    drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
    viewportRef.current.setPointerCapture(e.pointerId);
    viewportRef.current.classList.add('is-dragging');
    document.body.classList.add('is-panning'); // no selection anywhere while panning
  };
  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d) return;
    if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 4) d.moved = true;
    setView((v) => ({ ...v, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y }));
  };
  const endDrag = () => {
    const wasClick = drag.current && !drag.current.moved;
    drag.current = null;
    viewportRef.current?.classList.remove('is-dragging');
    document.body.classList.remove('is-panning');
    if (wasClick) closePanels(); // clicking empty space closes the open panel
  };

  // ── Editing actions ────────────────────────────────
  const dirtyRef = useRef(false);
  const onDirtyChange = useCallback((d) => { dirtyRef.current = d; }, []);

  /** Throw away the open edit (and the just-added person, if any). Returns the resulting tree. */
  const discardEdit = () => {
    let base = tree;
    if (pending) {
      base = pending.snapshot;
      commitTree(base);
      if (pending.id === selectedId) setSelectedId(null);
    }
    setPending(null);
    setEditing(false);
    dirtyRef.current = false;
    return base;
  };

  /**
   * Run `next(tree)` after leaving the editor. If there are unsaved changes, ask first.
   * `next` receives the tree as it will be after discarding (a just-added blank person is removed).
   */
  const leaveEditing = (next) => {
    if (!editing) return next(tree);
    if (!dirtyRef.current) return next(discardEdit());
    askConfirm({
      danger: true,
      title: 'Discard unsaved changes?',
      message: "You have changes in the editor that haven't been saved.",
      confirmLabel: 'Discard changes',
      cancelLabel: 'Keep editing',
      onConfirm: () => next(discardEdit()),
    });
  };

  const closePanels = () => leaveEditing(() => {
    setSelectedId(null);
    setPanel(null);
  });

  // Clicking anywhere outside the open panel closes it (Esc too).
  // Clicks on cards select instead; clicks on the tree canvas are handled by endDrag (so panning doesn't close it).
  const closeRef = useRef(closePanels);
  closeRef.current = closePanels;
  const panelOpen = Boolean(selectedId || panel);
  useEffect(() => {
    if (!panelOpen) return undefined;
    let down = null;
    const onDown = (e) => { down = { x: e.clientX, y: e.clientY }; };
    const onClick = (e) => {
      const moved = down && Math.abs(e.clientX - down.x) + Math.abs(e.clientY - down.y) > 4;
      if (moved || !(e.target instanceof Element)) return;
      if (e.target.closest('.side-panel, .modal-backdrop, .node, .user-menu, .viewport')) return;
      closeRef.current();
    };
    const onKey = (e) => {
      if (e.key === 'Escape' && !document.querySelector('.modal-backdrop')) closeRef.current();
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [panelOpen]);

  const select = (id) => leaveEditing((base) => {
    setSelectedId(base.people[id] ? id : null);
    setEditing(false);
    setPanel(null);
  });

  /** Add any relative and open the editor; Cancel puts the tree back exactly as it was. */
  const handleAddRelative = (personId, relation) => leaveEditing((base) => {
    if (!base.people[personId]) return;
    const { tree: next, id } = addRelative(base, personId, relation);
    setPending({ id, snapshot: base });
    commitTree(next);
    setSelectedId(id);
    setEditing(true);
    setPanel(null);
  });

  /** A photo was uploaded from the panel: confirm before it replaces the current one. */
  const handlePhotoChange = (id, url) => {
    const person = tree.people[id];
    askConfirm({
      title: `Use this photo for ${displayName(person)}?`,
      message: person.photo ? 'The current photo will be replaced.' : 'This photo will appear on their card.',
      preview: {
        before: <Avatar person={person} size={96} />,
        after: <img src={url} alt="New" />,
      },
      confirmLabel: 'Save photo',
      onConfirm: () => commitTree(updatePerson(tree, id, { photo: url })),
    });
  };

  const handleAction = (action) => {
    if (action?.type === 'relative') handleAddRelative(action.personId, action.relation);
  };


  const handleSave = (id, patch) => {
    const person = tree.people[id];
    const isNew = pending?.id === id;
    const changes = describeChanges(person, patch, isNew);
    if (!changes.length && !isNew) {
      setEditing(false); // nothing changed, nothing to confirm
      return;
    }
    const name = patch.name || displayName({ ...person, ...patch });
    askConfirm({
      title: isNew ? `Add ${name} to your tree?` : `Save changes to ${displayName(person)}?`,
      message: isNew
        ? `${name} will be added as your ${relationshipLabel(tree, id).toLowerCase()}.`
        : 'Please review the changes below.',
      changes,
      confirmLabel: isNew ? 'Add person' : 'Save changes',
      onConfirm: () => {
        commitTree(updatePerson(tree, id, patch));
        setEditing(false);
        setPending(null);
      },
    });
  };

  const handleCancelEdit = () => {
    if (pending && pending.id === selectedId) {
      commitTree(pending.snapshot);
      setSelectedId(null);
    }
    setPending(null);
    setEditing(false);
  };

  const handleDelete = (id) => {
    const person = tree.people[id];
    const after = deletePerson(tree, id);
    const alsoRemoved = Object.keys(tree.people)
      .filter((pid) => pid !== id && !after.people[pid])
      .map((pid) => `${displayName(tree.people[pid])} (${relationshipLabel(tree, pid).toLowerCase()})`);
    askConfirm({
      danger: true,
      title: `Delete ${displayName(person)}?`,
      message: alsoRemoved.length
        ? `This permanently removes ${displayName(person)} and ${alsoRemoved.length} ${alsoRemoved.length === 1 ? 'person' : 'people'} only connected through them:`
        : `This permanently removes ${displayName(person)} from your tree.`,
      items: alsoRemoved,
      confirmLabel: alsoRemoved.length ? `Delete ${alsoRemoved.length + 1} people` : 'Delete person',
      onConfirm: () => {
        commitTree(after);
        setSelectedId(null);
        setEditing(false);
      },
    });
  };

  const toggle = useCallback((key) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  }, []);

  const collapseAll = () =>
    // work from the fully-expanded tree so already-hidden branches don't hide their own toggles
    setCollapsed(new Set(
      layoutTree(tree, { showExtended }).toggles
        .filter((t) => t.dir === 'up' && t.personRow >= 2)
        .map((t) => t.key)
    ));

  // Two confirmations: "are you sure?", then type START OVER.
  const resetTree = () => askConfirm({
    danger: true,
    title: 'Start a new tree?',
    message: `Everyone except you will be removed from your tree (${Object.keys(tree.people).length - 1} `
      + `${Object.keys(tree.people).length - 1 === 1 ? 'person' : 'people'}). This cannot be undone.`,
    confirmLabel: 'Continue',
    onConfirm: () => askConfirm({
      danger: true,
      title: 'Are you absolutely sure?',
      message: 'This permanently deletes everyone in your tree except you, including their photos and notes.',
      requireText: 'START OVER',
      confirmLabel: 'Delete everyone and start over',
      onConfirm: startNewTree,
    }),
  });

  const startNewTree = () => {
    const me = blankPerson({ name: user.name, living: true, gender: tree.people[tree.rootId]?.gender || 'female' });
    commitTree({ title: tree.title, rootId: me.id, people: { [me.id]: me } });
    setSelectedId(null);
    setCollapsed(new Set());
    setFitRequest((n) => n + 1);
  };

  const stats = useMemo(() => (tree ? treeStats(tree) : { people: 0, generations: 0 }), [tree]);

  const style = themeVars(settings.theme);

  if (loadError) {
    return (
      <div className="app app--center" style={style}>
        <p className="form-error">{loadError}</p>
        <button type="button" className="btn" onClick={() => window.location.reload()}>Try again</button>
      </div>
    );
  }
  if (!tree) {
    return <div className="app app--center" style={style}><div className="spinner" /></div>;
  }

  return (
    <div className="app" style={style}>
      <Header
        user={user}
        title={tree.title}
        stats={stats}
        scale={view.scale}
        onZoomIn={() => zoomCenter(1.2)}
        onZoomOut={() => zoomCenter(1 / 1.2)}
        onFit={fit}
        onCollapse={collapseAll}
        onExpand={() => setCollapsed(new Set())}
        showExtended={showExtended}
        onToggleExtended={() => changeSettings({ showExtended: !showExtended })}
        onAddRelative={() => select(tree.rootId)}
        onOpenAppearance={() => leaveEditing(() => { setPanel('appearance'); setSelectedId(null); })}
        onOpenProfile={() => setProfileOpen(true)}
        onResetTree={resetTree}
        onLogout={logout}
        onPrint={() => setPrintOpen(true)}
      />

      <main
        className={`viewport ${settings.background ? 'viewport--photo' : ''}`}
        ref={viewportRef}
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onScroll={(e) => { e.currentTarget.scrollTop = 0; e.currentTarget.scrollLeft = 0; }}
        style={settings.background ? { backgroundImage: `url(${settings.background})` } : undefined}
      >
        {settings.background && <div className="viewport__overlay" style={{ opacity: settings.overlay }} />}

        <div className="canvas-transform" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}>
          <TreeView
            ref={contentRef}
            layout={layout}
            rootId={tree.rootId}
            meta={meta}
            selectedId={selectedId}
            onSelect={select}
            onToggle={toggle}
            onAction={handleAction}
          />
        </div>

        {stats.people === 1 && !selectedId && !panel && (
          <div className="empty-hint">
            <strong>Welcome! Start your tree.</strong>
            <span>Click your card to add parents, siblings, aunts, uncles and more.</span>
          </div>
        )}

        {selectedId && tree.people[selectedId] && (
          <PersonPanel
            tree={tree}
            personId={selectedId}
            editing={editing}
            onEdit={() => setEditing(true)}
            onCancelEdit={handleCancelEdit}
            onSave={handleSave}
            onSelect={select}
            onClose={closePanels}
            onPhotoChange={handlePhotoChange}
            onDirtyChange={onDirtyChange}
            onAddRelative={handleAddRelative}
            onDelete={handleDelete}
          />
        )}

        {panel === 'appearance' && (
          <AppearancePanel
            settings={settings}
            onChange={changeSettings}
            onUploadBackground={uploadBackground}
            onRemoveBackground={removeBackground}
            onClose={() => setPanel(null)}
          />
        )}
      </main>

      <Footer saveStatus={saveStatus} updatedAt={updatedAt} />

      {confirmState && (
        <ConfirmDialog
          {...confirmState}
          onCancel={closeConfirm}
          onConfirm={() => {
            const run = confirmState.onConfirm;
            closeConfirm();
            run();
          }}
        />
      )}

      {printOpen && (
        <PrintDialog
          tree={tree}
          collapsed={collapsed}
          showExtended={showExtended}
          meta={meta}
          stats={stats}
          theme={settings.theme}
          onClose={() => setPrintOpen(false)}
        />
      )}

      {profileOpen && (
        <ProfileModal
          user={user}
          treeTitle={tree.title}
          stats={stats}
          onClose={() => setProfileOpen(false)}
          onSaved={(updatedUser, title) => {
            setUser(updatedUser);
            if (title !== tree.title) commitTree({ ...tree, title });
          }}
        />
      )}
    </div>
  );
}

