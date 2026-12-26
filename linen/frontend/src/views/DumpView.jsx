import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Home,
  Layers,
  ListChecks,
  ListTree,
  Mic,
  MicOff,
  Plus,
  RefreshCw,
  Square,
  Star,
  Trash2,
} from 'lucide-react';
import { api } from '../api.js';
import { ownerChipClass, ownerLabel } from './TodayView.jsx';
import { SheetModal } from '../components/SheetModal.jsx';
import { isAudioRecordSupported, isVoiceSupported, startAudioRecorder, startVoiceCapture } from '../voice.js';

export default function DumpView({
  data,
  ownerFilter,
  onBatchDump,
  onCommitAiDump,
  onUpdateTask,
  onDeleteTask,
  onAddSubtask,
  onAutoBreakdown,
  onPromoteChore,
  onMoveToList,
  onInspectTask,
  onToast,
}) {
  const settings = data.settings || {};
  const geminiEnabled = settings.gemini_configured === '1';

  const [text, setText] = useState('');
  const [captureOwner, setCaptureOwner] = useState(data.current_user?.member || 'primary');
  const [listening, setListening] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const recorderRef = useRef(null);
  const recTimerRef = useRef(null);

  const [parsing, setParsing] = useState(false);
  const [review, setReview] = useState(null); // { transcript, items: [{...item, _checked, _key}] }

  const [somedayOpen, setSomedayOpen] = useState(false);
  const [subDrafts, setSubDrafts] = useState({});
  const [breakingId, setBreakingId] = useState(null);
  const [listPickerTask, setListPickerTask] = useState(null);

  const voiceSupported = isVoiceSupported();
  const audioSupported = isAudioRecordSupported();

  useEffect(() => {
    return () => {
      if (recTimerRef.current) clearInterval(recTimerRef.current);
      recorderRef.current?.cancel?.();
    };
  }, []);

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

  const runSmartParse = async (payload) => {
    setParsing(true);
    try {
      const res = await api.parseAiDump({ ...payload, default_owner: captureOwner });
      if (!res.items?.length) {
        onToast?.('Could not spot any clear items — try rephrasing.');
        return;
      }
      setReview({
        transcript: res.transcript || '',
        model: res.model || '',
        items: res.items.map((it, idx) => ({ ...it, _checked: true, _key: `${Date.now()}-${idx}` })),
      });
    } catch (err) {
      onToast?.(err.message || 'Could not sort right now.');
    } finally {
      setParsing(false);
    }
  };

  const handleSmartSortText = () => {
    if (!text.trim() || parsing) return;
    runSmartParse({ text: text.trim() });
  };

  const handleVoiceButton = async () => {
    if (geminiEnabled && audioSupported) {
      if (recording) {
        // Stop recording and send clip to Gemini
        if (recTimerRef.current) clearInterval(recTimerRef.current);
        setRecording(false);
        const active = recorderRef.current;
        recorderRef.current = null;
        if (!active) return;
        try {
          const { base64, mimeType } = await active.stop();
          await runSmartParse({ audio_base64: base64, audio_mime: mimeType, text: text.trim() || undefined });
        } catch (err) {
          onToast?.(err.message || 'Could not read voice recording.');
        }
        return;
      }

      try {
        const rec = await startAudioRecorder();
        recorderRef.current = rec;
        setRecSeconds(0);
        setRecording(true);
        recTimerRef.current = setInterval(() => {
          setRecSeconds((s) => s + 1);
        }, 1000);
      } catch {
        onToast?.('Microphone permission denied or unavailable.');
      }
      return;
    }

    // Fallback: free browser Web Speech dictation
    if (listening) return;
    setListening(true);
    startVoiceCapture({
      onTranscript: (spoken) =>
        setText((prev) => (prev.trim() ? `${prev.trim()}\n${spoken}` : spoken)),
      onEnd: () => setListening(false),
      onError: (msg) => onToast?.(msg),
    });
  };

  const handleCommitReview = async () => {
    if (!review) return;
    const chosen = review.items
      .filter((it) => it._checked && it.title.trim())
      .map(({ _checked, _key, recurrence_label, list_name, ...clean }) => clean);
    if (!chosen.length) {
      setReview(null);
      return;
    }
    setReview(null);
    setText('');
    await onCommitAiDump(chosen);
  };

  const handleQuickSub = (e, taskId) => {
    e.preventDefault();
    const val = (subDrafts[taskId] || '').trim();
    if (!val) return;
    onAddSubtask(taskId, val);
    setSubDrafts((p) => ({ ...p, [taskId]: '' }));
  };

  const selectedReviewCount = review ? review.items.filter((i) => i._checked).length : 0;

  return (
    <div>
      <div className="view-header">
        <div>
          <div className="view-eyebrow">Unfiltered capture</div>
          <h1 className="view-title">Brain Dump</h1>
          <p className="view-whisper">
            {geminiEnabled
              ? 'Speak or paste a messy thought — Gemini will sort tasks, chores, and groceries for your review.'
              : 'Get it out of your head first — sort it later. Paste a whole list to split each line automatically.'}
          </p>
        </div>
      </div>

      <form className="dump-composer" onSubmit={handleCapture}>
        <textarea
          className="dump-textarea"
          placeholder={
            geminiEnabled
              ? 'e.g., grab oat milk and apples, litter box every 2 days, call dentist tomorrow, clean hall closet'
              : 'Type a thought, or paste multiple lines…\n- Call the pediatrician\n- Buy tape for wrapping\n- Wash guest towels'
          }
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {((geminiEnabled && audioSupported) || voiceSupported) && (
              <button
                type="button"
                className={`mic-btn ${recording || listening ? 'listening' : ''}`}
                onClick={handleVoiceButton}
                disabled={parsing}
              >
                {recording ? (
                  <>
                    <Square size={11} fill="currentColor" />
                    Stop &amp; Sort ({recSeconds}s)
                  </>
                ) : listening ? (
                  <>
                    <MicOff size={14} /> Listening…
                  </>
                ) : (
                  <>
                    <Mic size={14} /> {geminiEnabled && audioSupported ? 'Voice Dump' : 'Speak'}
                  </>
                )}
              </button>
            )}

            {geminiEnabled && (
              <button
                type="button"
                className="btn btn-outline-fig btn-sm"
                disabled={!text.trim() || parsing || recording}
                onClick={handleSmartSortText}
              >
                <Layers size={14} /> {parsing ? 'Sorting…' : 'Smart Sort'}
              </button>
            )}

            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={!text.trim() || parsing || recording}
            >
              <Plus size={14} /> Capture {text.includes('\n') ? 'lines' : ''}
            </button>
          </div>
        </div>
      </form>

      {parsing && (
        <div className="paper-card" style={{ marginBottom: 18, padding: '16px 20px', color: 'var(--ink-soft)', fontSize: 14 }}>
          Quietly sorting your thoughts into tasks, chores, and lists…
        </div>
      )}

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

      {/* Smart Sort Review Sheet */}
      <SheetModal
        open={Boolean(review)}
        onClose={() => setReview(null)}
        title="Review sorted items"
        maxWidth={540}
        footer={
          <>
            <button type="button" className="btn btn-soft" onClick={() => setReview(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={selectedReviewCount === 0}
              onClick={handleCommitReview}
            >
              Save {selectedReviewCount} {selectedReviewCount === 1 ? 'item' : 'items'}
            </button>
          </>
        }
      >
        {review?.transcript && (
          <div className="notify-rule" style={{ marginBottom: 14, fontSize: 13.5, color: 'var(--ink-soft)', fontStyle: 'italic' }}>
            “{review.transcript}”
          </div>
        )}
        <div className="task-list">
          {(review?.items || []).map((it) => (
            <div key={it._key} className="task-row" style={{ opacity: it._checked ? 1 : 0.55 }}>
              <div className="task-row-main">
                <button
                  type="button"
                  className={`check-circle sm ${it._checked ? 'checked' : ''}`}
                  style={{ marginTop: 8 }}
                  onClick={() =>
                    setReview((prev) => ({
                      ...prev,
                      items: prev.items.map((x) =>
                        x._key === it._key ? { ...x, _checked: !x._checked } : x
                      ),
                    }))
                  }
                  aria-label="Toggle item"
                >
                  {it._checked ? <Check size={11} strokeWidth={3} /> : null}
                </button>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <input
                    className="input"
                    style={{ padding: '6px 10px', fontSize: 14, marginBottom: 6 }}
                    value={it.title}
                    onChange={(e) =>
                      setReview((prev) => ({
                        ...prev,
                        items: prev.items.map((x) =>
                          x._key === it._key ? { ...x, title: e.target.value } : x
                        ),
                      }))
                    }
                  />
                  <div className="task-chips">
                    {it.kind === 'list_item' && (
                      <span className="chip chambray">List · {it.list_name || 'List'}</span>
                    )}
                    {it.kind === 'chore' && (
                      <span className="chip clay" style={{ gap: 4 }}>
                        <RefreshCw size={10} /> Chore · {it.room}
                      </span>
                    )}
                    {it.kind === 'task' && (
                      <span className="chip fig">Task · {it.status === 'today' ? 'Today' : it.status === 'someday' ? 'Someday' : 'Dump'}</span>
                    )}
                    {it.kind !== 'list_item' && (
                      <span className="chip num">{it.est_minutes}m</span>
                    )}
                    {it.due_date && (
                      <span className="chip num">{it.due_date}</span>
                    )}
                    {it.recurrence_label && (
                      <span className="chip">{it.recurrence_label}</span>
                    )}
                  </div>
                  {(it.subtasks || []).length > 0 && (
                    <div style={{ marginTop: 6, fontSize: 12, color: 'var(--ink-muted)' }}>
                      Steps: {it.subtasks.join(' · ')}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </SheetModal>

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
