import React, { useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { ConfirmModal, SheetModal } from '../components/SheetModal.jsx';

const ACCENTS = [
  { id: 'sage', color: '#4e7462', label: 'Sage' },
  { id: 'chambray', color: '#4f728a', label: 'Chambray' },
  { id: 'fig', color: '#8c4a5e', label: 'Fig' },
  { id: 'honey', color: '#b67d3b', label: 'Honey' },
  { id: 'clay', color: '#b85a4d', label: 'Clay' },
];

export default function ListsView({
  data,
  onCreateList,
  onDeleteList,
  onAddListItem,
  onToggleListItem,
  onDeleteListItem,
  onClearChecked,
}) {
  const lists = data.lists || [];
  const [activeId, setActiveId] = useState(null);
  const activeList = useMemo(
    () => lists.find((l) => l.id === activeId) || lists[0] || null,
    [lists, activeId]
  );

  const [itemText, setItemText] = useState('');
  const [itemNote, setItemNote] = useState('');
  const [checkedOpen, setCheckedOpen] = useState(false);

  const [newListOpen, setNewListOpen] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [newListAccent, setNewListAccent] = useState('sage');
  const [deleteTarget, setDeleteTarget] = useState(null);

  const openItems = (activeList?.items || []).filter((i) => !i.is_checked);
  const checkedItems = (activeList?.items || []).filter((i) => i.is_checked);

  const handleAdd = (e) => {
    e.preventDefault();
    if (!itemText.trim() || !activeList) return;
    onAddListItem(activeList.id, {
      title: itemText.trim(),
      note: itemNote.trim(),
      owner: 'shared',
    });
    setItemText('');
    setItemNote('');
  };

  const handleCreateList = (e) => {
    e?.preventDefault();
    if (!newListName.trim()) return;
    onCreateList({ name: newListName.trim(), accent: newListAccent });
    setNewListName('');
    setNewListOpen(false);
  };

  return (
    <div>
      <div className="view-header">
        <div>
          <div className="view-eyebrow">Shared household</div>
          <h1 className="view-title">Lists &amp; Errands</h1>
          <p className="view-whisper">
            Groceries, phone calls, and little pickups in one calm spot.
          </p>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setNewListOpen(true)}>
          <Plus size={14} /> New List
        </button>
      </div>

      <div className="pill-rail" style={{ marginBottom: 18 }}>
        {lists.map((l) => (
          <button
            key={l.id}
            type="button"
            className={`filter-pill ${activeList?.id === l.id ? `active ${l.accent}` : ''}`}
            onClick={() => setActiveId(l.id)}
          >
            {l.name}
            {l.open_count > 0 && (
              <span style={{ opacity: 0.78, fontSize: 11.5 }} className="num">
                {l.open_count}
              </span>
            )}
          </button>
        ))}
      </div>

      {!activeList ? (
        <div className="paper-card">
          <div className="empty-quiet" style={{ padding: '36px 20px' }}>
            <strong>No lists yet.</strong>
            Create a Groceries or Errands list to get started.
          </div>
        </div>
      ) : (
        <section className="paper-card">
          <div className="card-head">
            <div className="card-title-group">
              <h2 className="card-title">{activeList.name}</h2>
              <span className="card-meta num">{openItems.length} left</span>
            </div>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 32, height: 32, color: 'var(--clay)' }}
              onClick={() => setDeleteTarget(activeList)}
              title="Delete list"
            >
              <Trash2 size={15} />
            </button>
          </div>

          <div className="card-body">
            <form
              onSubmit={handleAdd}
              style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}
            >
              <input
                className="input"
                style={{ flex: '2 1 200px' }}
                placeholder={`Add to ${activeList.name}…`}
                value={itemText}
                onChange={(e) => setItemText(e.target.value)}
              />
              <input
                className="input"
                style={{ flex: '1 1 130px' }}
                placeholder="Note (optional)"
                value={itemNote}
                onChange={(e) => setItemNote(e.target.value)}
              />
              <button type="submit" className="btn btn-primary" disabled={!itemText.trim()}>
                <Plus size={15} /> Add
              </button>
            </form>

            {openItems.length === 0 ? (
              <div className="empty-quiet" style={{ textAlign: 'left', padding: '12px 0' }}>
                All picked up.
              </div>
            ) : (
              <div className="task-list">
                {openItems.map((it) => (
                  <div key={it.id} className="task-row">
                    <div className="task-row-main" style={{ alignItems: 'center' }}>
                      <button
                        type="button"
                        className="check-circle fig"
                        onClick={() => onToggleListItem(activeList.id, it)}
                        aria-label="Check item"
                      />
                      <div
                        className="task-content"
                        onClick={() => onToggleListItem(activeList.id, it)}
                      >
                        <div className="task-title">{it.title}</div>
                        {it.note ? <div className="card-meta">{it.note}</div> : null}
                      </div>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 28, height: 28 }}
                        onClick={() => onDeleteListItem(activeList.id, it.id)}
                        aria-label="Remove item"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {checkedItems.length > 0 && (
              <div style={{ marginTop: 14, borderTop: '1px solid var(--hairline)', paddingTop: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ paddingLeft: 0, color: 'var(--ink-soft)' }}
                    onClick={() => setCheckedOpen((v) => !v)}
                  >
                    {checkedOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                    Checked ({checkedItems.length})
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-soft"
                    onClick={() => onClearChecked(activeList.id)}
                  >
                    Clear checked
                  </button>
                </div>

                {checkedOpen && (
                  <div className="task-list" style={{ marginTop: 6 }}>
                    {checkedItems.map((it) => (
                      <div key={it.id} className="task-row" style={{ opacity: 0.65 }}>
                        <div className="task-row-main" style={{ alignItems: 'center' }}>
                          <button
                            type="button"
                            className="check-circle checked"
                            onClick={() => onToggleListItem(activeList.id, it)}
                            aria-label="Uncheck item"
                          >
                            <Check size={12} strokeWidth={3} />
                          </button>
                          <div className="task-content" onClick={() => onToggleListItem(activeList.id, it)}>
                            <div className="task-title done">{it.title}</div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      <SheetModal
        open={newListOpen}
        onClose={() => setNewListOpen(false)}
        title="New list"
        maxWidth={400}
        primaryLabel="Create"
        onPrimary={handleCreateList}
        primaryDisabled={!newListName.trim()}
        hasUnsavedChanges={Boolean(newListName.trim())}
        footer={
          <>
            <button type="button" className="btn btn-soft" onClick={() => setNewListOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={handleCreateList}>
              Create
            </button>
          </>
        }
      >
        <form onSubmit={handleCreateList}>
          <div className="field">
            <label className="field-label">List name</label>
            <input
              className="input"
              autoFocus
              placeholder="e.g., Trader Joe's, Weekend Errands"
              value={newListName}
              onChange={(e) => setNewListName(e.target.value)}
            />
          </div>
          <div className="field">
            <label className="field-label">Tint</label>
            <div style={{ display: 'flex', gap: 10 }}>
              {ACCENTS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className={`accent-swatch ${newListAccent === a.id ? 'active' : ''}`}
                  style={{ background: a.color }}
                  onClick={() => setNewListAccent(a.id)}
                  title={a.label}
                  aria-label={a.label}
                />
              ))}
            </div>
          </div>
        </form>
      </SheetModal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={`Delete “${deleteTarget?.name}”?`}
        message="All items inside this list will be removed."
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          onDeleteList(deleteTarget.id);
          setDeleteTarget(null);
          setActiveId(null);
        }}
      />
    </div>
  );
}
