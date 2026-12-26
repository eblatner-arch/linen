import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Home,
  ListChecks,
  ListTree,
  Mic,
  MicOff,
  Plus,
  Star,
  Trash2,
} from 'lucide-react';
import { ownerChipClass, ownerLabel } from './TodayView.jsx';
import { SheetModal } from '../components/SheetModal.jsx';
import { isVoiceSupported, startVoiceCapture } from '../voice.js';

export default function DumpView({
  data,
  ownerFilter,
  onBatchDump,
  onUpdateTask,
  onDeleteTask,
  onAddSubtask,
  onAutoBreakdown,
  onPromoteChore,
  onMoveToList,
  onInspectTask,
}) {
  const settings = data.settings || {};
  const [text, setText] = useState('');
  const [listening, setListening] = useState(false);
  const voiceSupported = isVoiceSupported();
  const [captureOwner, setCaptureOwner] = useState('primary');
  const [somedayOpen, setSomedayOpen] = useState(false);
  const [subDrafts, setSubDrafts] = useState({});
  const [breakingId, setBreakingId] = useState(null);
  const [listPickerTask, setListPickerTask] = useState(null);

  const inboxItems = useMemo(
    () => (data.tasks || []).filter((t) => t.status === 'inbox' && (ownerFilter === 'all' || t.owner === ownerFilter)),
    [data.tasks, ownerFilter]
  );

  const somedayItems = useMemo(
    () => (data.tasks || []).filter((t) => t.status === 'someday' && (ownerFilter === 'all' || t.owner === ownerFilter)),
    [data.tasks, ownerFilter]
  );

  const handleCapture = (e) => {
    e?.preventDefault();
    if (!text.trim()) return;
    onBatchDump({ text, owner: captureOwner, energy: 'medium' });
    setText('');
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey || (!e.shiftKey && !text.includes('\n')))) {
      e.preventDefault();
      handleCapture();
    }
  };

  const handleQuickSub = (e, taskId) => {
    e.preventDefault();
    const val = (subDrafts[taskId] || '').trim();
    if (!val) return;
    onAddSubtask(taskId, val);
    setSubDrafts((p) => ({ ...p, [taskId]: '' }));
  };

  return (
    <div>
      <div className="view-header">
        <div>
          <div className="view-eyebrow">Unfiltered capture</div>
          <h1 className="view-title">Brain Dump</h1>
          <p className="view-whisper">
            Get it out of your head first — sort it later. Paste a whole list to split each line automatically.
          </p>
        </div>
      </div>

      <form className="dump-composer" onSubmit={handleCapture}>
        <textarea
          className="dump-textarea"
          placeholder={'Type a thought, or paste multiple lines…\n- Call the pediatrician\n- Buy tape for wrapping\n- Wash guest towels'}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
        />
        <div className="dump-footer">
          <div className="pill-rail">
            {[
              { id: 'primary', label: settings.primary_member_name || 'Me' },
              { id: 'partner', label: settings.partner_member_name || 'Partner' },
              { id: 'shared', label: 'Shared' },
            ].map((o) => (
              <button
                key={o.id}
                type="button"
                className={`filter-pill ${captureOwner === o.id ? 'active fig' : ''}`}
                style={{ padding: '4px 11px', fontSize: 12 }}
                onClick={() => setCaptureOwner(o.id)}
              >
                {o.label}
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {voiceSupported && (
              <button
                type="button"
                className={`mic-btn ${listening ? 'listening' : ''}`}
                onClick={() => {
                  if (listening) return;
                  setListening(true);
                  startVoiceCapture({
                    onTranscript: (spoken) =>
                      setText((prev) => (prev.trim() ? `${prev.trim()}\n${spoken}` : spoken)),
                    onEnd: () => setListening(false),
                  });
                }}
              >
                {listening ? <MicOff size={14} /> : <Mic size={14} />}
                {listening ? 'Listening…' : 'Speak'}
              </button>
            )}
            <button type="submit" className="btn btn-primary btn-sm" disabled={!text.trim()}>
              <Plus size={14} /> Capture {text.includes('\n') ? 'lines' : ''}
            </button>
          </div>
        </div>
      </form>

      <section className="paper-card" style={{ marginBottom: 18 }}>
        <div className="card-head">
          <div className="card-title-group">
            <h2 className="card-title">Waiting to sort</h2>
            <span className="card-meta num">{inboxItems.length}</span>
          </div>
        </div>
        <div className="card-body">
          {inboxItems.length === 0 ? (
            <div className="empty-quiet" style={{ padding: '14px 0 6px', textAlign: 'left' }}>
              Your mind’s parking lot is clear.
            </div>
          ) : (
            <div className="task-list">
              {inboxItems.map((t) => (
                <div key={t.id} className="task-row">
                  <div className="task-row-main">
                    <div className="task-content" onClick={() => onInspectTask(t)}>
                      <div className="task-title">{t.title}</div>
                      <div className="task-chips">
                        <span className={`chip ${ownerChipClass(t.owner)}`}>
                          {ownerLabel(t.owner, settings)}
                        </span>
                        {(t.subtasks || []).length > 0 && (
                          <span className="chip num">{t.subtasks.length} steps</span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 28, height: 28 }}
                      onClick={() => onDeleteTask(t.id)}
                      aria-label="Discard"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>

                  <div className="triage-row">
                    <button
                      type="button"
                      className="triage-btn"
                      onClick={() => onUpdateTask(t.id, { status: 'today', is_top3: false })}
                    >
                      <ArrowRight size={11} /> Today
                    </button>
                    <button
                      type="button"
                      className="triage-btn"
                      onClick={() => onUpdateTask(t.id, { status: 'today', is_top3: true })}
                    >
                      <Star size={11} /> Top 3
                    </button>
                    <button
                      type="button"
                      className="triage-btn"
                      onClick={() => setBreakingId((cur) => (cur === t.id ? null : t.id))}
                    >
                      <Plus size={11} /> Break down
                    </button>
                    <button
                      type="button"
                      className="triage-btn"
                      onClick={() =>
                        onPromoteChore(t.id, {
                          room: 'General',
                          cadence_type: 'after_completion',
                          interval_days: 7,
                        })
                      }
                    >
                      <Home size={11} /> → Chore
                    </button>
                    <button
                      type="button"
                      className="triage-btn"
                      onClick={() => setListPickerTask(t)}
                    >
                      <ListChecks size={11} /> → List
                    </button>
                    <button
                      type="button"
                      className="triage-btn"
                      onClick={() => onUpdateTask(t.id, { status: 'someday' })}
                    >
                      Someday
                    </button>
                  </div>

                  {breakingId === t.id && (
                    <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <form className="inline-add" style={{ marginTop: 0 }} onSubmit={(e) => handleQuickSub(e, t.id)}>
                        <Plus size={14} color="var(--ink-muted)" />
                        <input
                          autoFocus
                          placeholder="Smallest first step…"
                          value={subDrafts[t.id] || ''}
                          onChange={(e) =>
                            setSubDrafts((prev) => ({ ...prev, [t.id]: e.target.value }))
                          }
                        />
                        <button type="submit" className="btn btn-sm btn-soft">
                          Add
                        </button>
                      </form>
                      {onAutoBreakdown && (
                        <div>
                          <button
                            type="button"
                            className="triage-btn"
                            onClick={() => onAutoBreakdown(t.id)}
                          >
                            <ListTree size={11} /> Suggest tiny steps
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="paper-card tinted">
        <button
          type="button"
          className="tray-toggle"
          onClick={() => setSomedayOpen((v) => !v)}
        >
          <span>Someday / Parking Lot ({somedayItems.length})</span>
          {somedayOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </button>
        {somedayOpen && (
          <div className="card-body" style={{ paddingTop: 0 }}>
            {somedayItems.length === 0 ? (
              <div className="empty-quiet" style={{ textAlign: 'left', padding: '6px 0' }}>
                No someday projects parked yet.
              </div>
            ) : (
              <div className="task-list">
                {somedayItems.map((t) => (
                  <div key={t.id} className="task-row">
                    <div className="task-row-main" style={{ alignItems: 'center' }}>
                      <span className="task-title" style={{ flex: 1, cursor: 'pointer' }} onClick={() => onInspectTask(t)}>
                        {t.title}
                      </span>
                      <button
                        type="button"
                        className="triage-btn"
                        onClick={() => onUpdateTask(t.id, { status: 'today' })}
                      >
                        Today
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 28, height: 28 }}
                        onClick={() => onDeleteTask(t.id)}
                        aria-label="Delete"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      <SheetModal
        open={Boolean(listPickerTask)}
        onClose={() => setListPickerTask(null)}
        title="Move to which list?"
        maxWidth={380}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {(data.lists || []).map((l) => (
            <button
              key={l.id}
              type="button"
              className="btn btn-soft"
              style={{ justifyContent: 'space-between', padding: '12px 14px' }}
              onClick={() => {
                onMoveToList(listPickerTask.id, l.id);
                setListPickerTask(null);
              }}
            >
              <span>{l.name}</span>
              <span className="card-meta num">{l.open_count} open</span>
            </button>
          ))}
        </div>
      </SheetModal>
    </div>
  );
}
