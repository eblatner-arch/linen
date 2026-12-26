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
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Square,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api.js';
import { ownerChipClass, ownerLabel } from './TodayView.jsx';
import { SheetModal } from '../components/SheetModal.jsx';
import { isAudioRecordSupported, isVoiceSupported, startAudioRecorder, startVoiceCapture } from '../voice.js';

const OWNER_CYCLE = ['primary', 'partner', 'shared'];

function parseLocalDate(isoStr) {
  const parts = String(isoStr || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

function formatTaskScheduleLabel(item, todayStr) {
  if (item.status === 'someday') return 'Task · Someday';
  if (item.status === 'inbox') return 'Task · Dump';
  if (item.due_date && todayStr && item.due_date > todayStr) {
    const dueDt = parseLocalDate(item.due_date);
    const todayDt = parseLocalDate(todayStr);
    if (dueDt && todayDt) {
      const diffDays = Math.round((dueDt - todayDt) / 86400000);
      if (diffDays === 1) return 'Task · Tomorrow';
      return (
        'Task · ' +
        dueDt.toLocaleDateString('en-US', {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
        })
      );
    }
  }
  return 'Task · Today';
}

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
  const ownerTouchedRef = useRef(false);
  const [listening, setListening] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [pendingAudio, setPendingAudio] = useState(null); // { base64, mimeType, durationSec, objectUrl }
  const [playingPreview, setPlayingPreview] = useState(false);
  const recorderRef = useRef(null);
  const recTimerRef = useRef(null);
  const recSecondsRef = useRef(0);
  const audioRef = useRef(null);
  const pendingAudioUrlRef = useRef(null);

  const [parsing, setParsing] = useState(false);
  const [review, setReview] = useState(null); // { transcript, fromAudio, sourceTaskId, items: [{...item, _checked, _key}] }

  const [somedayOpen, setSomedayOpen] = useState(false);
  const [subDrafts, setSubDrafts] = useState({});
  const [breakingId, setBreakingId] = useState(null);
  const [listPickerTask, setListPickerTask] = useState(null);

  const voiceSupported = isVoiceSupported();
  const audioSupported = isAudioRecordSupported();

  useEffect(() => {
    if (!ownerTouchedRef.current && data.current_user?.member) {
      setCaptureOwner(data.current_user.member);
    }
  }, [data.current_user?.member]);

  const clearPendingAudio = () => {
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      } catch {
        // ignore
      }
    }
    if (pendingAudioUrlRef.current) {
      URL.revokeObjectURL(pendingAudioUrlRef.current);
      pendingAudioUrlRef.current = null;
    }
    setPlayingPreview(false);
    setPendingAudio(null);
  };

  useEffect(() => {
    return () => {
      if (recTimerRef.current) clearInterval(recTimerRef.current);
      recorderRef.current?.cancel?.();
      if (pendingAudioUrlRef.current) {
        URL.revokeObjectURL(pendingAudioUrlRef.current);
        pendingAudioUrlRef.current = null;
      }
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

  const handleFormSubmit = (e) => {
    e?.preventDefault();
    if ((!text.trim() && !pendingAudio) || parsing || recording) return;
    if (geminiEnabled) {
      handleSmartSortText();
    } else {
      handleCapture();
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey || (!e.shiftKey && !text.includes('\n')))) {
      e.preventDefault();
      handleFormSubmit();
    }
  };

  const runSmartParse = async (payload, options = {}) => {
    const { fromAudio = false, sourceTaskId = null } = options;
    setParsing(true);
    try {
      const res = await api.parseAiDump({ ...payload, default_owner: captureOwner });
      if (!res.items?.length) {
        onToast?.('Could not spot any clear items — try rephrasing.');
        return;
      }
      setReview({
        transcript: res.transcript || '',
        fromAudio,
        sourceTaskId,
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
    if ((!text.trim() && !pendingAudio) || parsing || recording) return;
    runSmartParse(
      {
        text: text.trim() || undefined,
        audio_base64: pendingAudio?.base64,
        audio_mime: pendingAudio?.mimeType,
      },
      { fromAudio: Boolean(pendingAudio) }
    );
  };

  const startNewRecording = async () => {
    clearPendingAudio();
    try {
      const rec = await startAudioRecorder();
      recorderRef.current = rec;
      recSecondsRef.current = 0;
      setRecSeconds(0);
      setRecording(true);
      recTimerRef.current = setInterval(() => {
        recSecondsRef.current += 1;
        setRecSeconds(recSecondsRef.current);
      }, 1000);
    } catch {
      onToast?.('Microphone permission denied or unavailable.');
    }
  };

  const cancelRecording = () => {
    if (recTimerRef.current) clearInterval(recTimerRef.current);
    setRecording(false);
    recorderRef.current?.cancel?.();
    recorderRef.current = null;
    recSecondsRef.current = 0;
    setRecSeconds(0);
  };

  const handleVoiceButton = async () => {
    if (geminiEnabled && audioSupported) {
      if (recording) {
        if (recTimerRef.current) clearInterval(recTimerRef.current);
        setRecording(false);
        const active = recorderRef.current;
        recorderRef.current = null;
        if (!active) return;
        const elapsed = Math.max(1, recSecondsRef.current);
        try {
          const { base64, mimeType, objectUrl } = await active.stop();
          pendingAudioUrlRef.current = objectUrl;
          setPlayingPreview(false);
          setPendingAudio({ base64, mimeType, durationSec: elapsed, objectUrl });
        } catch (err) {
          onToast?.(err.message || 'Could not read voice recording.');
        }
        return;
      }

      await startNewRecording();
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
    const sourceTaskId = review.sourceTaskId;
    const chosen = review.items
      .filter((it) => it._checked && it.title.trim())
      .map(({ _checked, _key, recurrence_label, list_name, ...clean }) => clean);
    if (!chosen.length) {
      setReview(null);
      return;
    }
    setReview(null);
    if (!sourceTaskId) {
      setText('');
      clearPendingAudio();
    }
    await onCommitAiDump(chosen);
    if (sourceTaskId) {
      await onDeleteTask(sourceTaskId);
    }
  };

  const updateReviewItem = (key, updater) => {
    setReview((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        items: prev.items.map((x) => (x._key === key ? updater(x) : x)),
      };
    });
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
          <div className="view-eyebrow">Front door · Don’t sort yet</div>
          <h1 className="view-title">Brain Dump</h1>
          <p className="view-whisper">
            {geminiEnabled
              ? 'Speak or type anything on your mind — Gemini sorts it into Today, Home, or Lists for your review.'
              : 'Get it out of your head first, then send each thought to Today, Home, or a List.'}
          </p>
        </div>
      </div>

      <form className="dump-composer" onSubmit={handleFormSubmit}>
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
        {pendingAudio && !recording && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '8px 12px',
              margin: '0 0 10px',
              borderRadius: 12,
              background: 'var(--bg-soft)',
              border: '1px solid var(--hairline)',
              flexWrap: 'wrap',
            }}
          >
            <audio
              ref={audioRef}
              src={pendingAudio.objectUrl}
              onEnded={() => setPlayingPreview(false)}
              onPause={() => setPlayingPreview(false)}
              onPlay={() => setPlayingPreview(true)}
            />
            <button
              type="button"
              className="btn btn-soft btn-sm"
              style={{ padding: '5px 10px' }}
              onClick={() => {
                const el = audioRef.current;
                if (!el) return;
                if (playingPreview) {
                  el.pause();
                } else {
                  el.play().catch(() => {});
                }
              }}
              aria-label={playingPreview ? 'Pause preview' : 'Play preview'}
            >
              {playingPreview ? <Pause size={13} /> : <Play size={13} />}
              {playingPreview ? 'Pause' : 'Play'}
            </button>
            <span className="num" style={{ fontSize: 13, color: 'var(--ink-soft)', flex: 1 }}>
              Voice note ready · {pendingAudio.durationSec}s
            </span>
            <button
              type="button"
              className="btn btn-soft btn-sm"
              disabled={parsing}
              onClick={startNewRecording}
            >
              <RotateCcw size={13} /> Re-record
            </button>
            <button
              type="button"
              className="btn btn-danger-soft btn-sm"
              disabled={parsing}
              onClick={clearPendingAudio}
              aria-label="Discard voice note"
              style={{ padding: '5px 9px' }}
            >
              <Trash2 size={13} />
            </button>
          </div>
        )}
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
                onClick={() => {
                  ownerTouchedRef.current = true;
                  setCaptureOwner(o.id);
                }}
              >
                {o.label}
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {((geminiEnabled && audioSupported) || voiceSupported) && !pendingAudio && (
              <button
                type="button"
                className={`mic-btn ${recording || listening ? 'listening' : ''}`}
                onClick={handleVoiceButton}
                disabled={parsing}
              >
                {recording ? (
                  <>
                    <Square size={11} fill="currentColor" />
                    Stop ({recSeconds}s)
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

            {recording && (
              <button
                type="button"
                className="btn btn-soft btn-sm"
                onClick={cancelRecording}
              >
                Cancel
              </button>
            )}

            {geminiEnabled ? (
              <>
                <button
                  type="button"
                  className="btn btn-soft btn-sm"
                  disabled={!text.trim() || parsing || recording}
                  onClick={handleCapture}
                >
                  Park raw
                </button>
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={(!text.trim() && !pendingAudio) || parsing || recording}
                >
                  <Layers size={14} /> {parsing ? 'Sorting…' : 'Smart Sort'}
                </button>
              </>
            ) : (
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={!text.trim() || parsing || recording}
              >
                <Plus size={14} /> Capture {text.includes('\n') ? 'lines' : ''}
              </button>
            )}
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
                    {geminiEnabled && (
                      <button
                        type="button"
                        className="triage-btn"
                        disabled={parsing}
                        onClick={() =>
                          runSmartParse({ text: t.title }, { fromAudio: false, sourceTaskId: t.id })
                        }
                      >
                        <Layers size={11} /> Smart Sort
                      </button>
                    )}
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
        primaryLabel={`Save (${selectedReviewCount})`}
        onPrimary={handleCommitReview}
        primaryDisabled={selectedReviewCount === 0}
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
        {review?.fromAudio && review?.transcript && (
          <div className="notify-rule" style={{ marginBottom: 14, fontSize: 13.5, color: 'var(--ink-soft)', fontStyle: 'italic' }}>
            “{review.transcript}”
          </div>
        )}
        <div className="task-list">
          {(review?.items || []).map((it) => {
            const destValue =
              it.kind === 'list_item' && it.list_id != null
                ? `list:${it.list_id}`
                : it.kind === 'chore'
                  ? 'chore'
                  : 'task';
            const nextOwner = OWNER_CYCLE[(OWNER_CYCLE.indexOf(it.owner) + 1) % OWNER_CYCLE.length];
            return (
              <div key={it._key} className="task-row" style={{ opacity: it._checked ? 1 : 0.55 }}>
                <div className="task-row-main">
                  <button
                    type="button"
                    className={`check-circle sm ${it._checked ? 'checked' : ''}`}
                    style={{ marginTop: 8 }}
                    onClick={() =>
                      updateReviewItem(it._key, (x) => ({ ...x, _checked: !x._checked }))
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
                        updateReviewItem(it._key, (x) => ({ ...x, title: e.target.value }))
                      }
                    />
                    <div className="task-chips" style={{ alignItems: 'center' }}>
                      <select
                        className="chip"
                        aria-label="Item type"
                        value={destValue}
                        style={{
                          cursor: 'pointer',
                          padding: '2px 6px',
                          fontSize: 11.5,
                          appearance: 'auto',
                        }}
                        onChange={(e) => {
                          const v = e.target.value;
                          if (v.startsWith('list:')) {
                            const lid = Number(v.slice(5));
                            const list = (data.lists || []).find((l) => l.id === lid);
                            updateReviewItem(it._key, (x) => ({
                              ...x,
                              kind: 'list_item',
                              list_id: lid,
                              list_name: list?.name || 'List',
                            }));
                          } else if (v === 'chore') {
                            updateReviewItem(it._key, (x) => ({
                              ...x,
                              kind: 'chore',
                              room: x.room || 'General',
                              list_id: null,
                              list_name: '',
                            }));
                          } else {
                            updateReviewItem(it._key, (x) => ({
                              ...x,
                              kind: 'task',
                              status: x.status || 'today',
                              list_id: null,
                              list_name: '',
                            }));
                          }
                        }}
                      >
                        <option value="task">Task</option>
                        <option value="chore">Chore</option>
                        {(data.lists || []).map((l) => (
                          <option key={l.id} value={`list:${l.id}`}>
                            List · {l.name}
                          </option>
                        ))}
                      </select>

                      {it.kind === 'list_item' && (
                        <span className="chip chambray">List · {it.list_name || 'List'}</span>
                      )}
                      {it.kind === 'chore' && (
                        <select
                          className="chip clay"
                          aria-label="Chore room"
                          value={it.room || 'General'}
                          style={{
                            cursor: 'pointer',
                            padding: '2px 6px',
                            fontSize: 11.5,
                            appearance: 'auto',
                          }}
                          onChange={(e) =>
                            updateReviewItem(it._key, (x) => ({
                              ...x,
                              room: e.target.value,
                            }))
                          }
                        >
                          {Array.from(
                            new Set([
                              ...((data.rooms && data.rooms.length > 0)
                                ? data.rooms
                                : ['Kitchen', 'Living', 'Bedroom', 'Bath', 'Laundry', 'Entry', 'General']),
                              it.room || 'General',
                            ])
                          ).map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      )}
                      {it.kind === 'task' && (
                        <span className="chip fig">
                          {formatTaskScheduleLabel(it, data.today)}
                        </span>
                      )}

                      <button
                        type="button"
                        className={`chip ${ownerChipClass(it.owner)}`}
                        style={{ cursor: 'pointer' }}
                        title="Tap to change owner"
                        onClick={() =>
                          updateReviewItem(it._key, (x) => ({ ...x, owner: nextOwner }))
                        }
                      >
                        {ownerLabel(it.owner, settings)}
                      </button>

                      {it.kind === 'task' && (
                        <input
                          type="date"
                          className="chip num"
                          aria-label="Due date"
                          value={it.due_date || ''}
                          style={{
                            border: '1px solid var(--hairline)',
                            background: 'transparent',
                            color: 'var(--ink-soft)',
                            padding: '2px 6px',
                            fontSize: 11.5,
                            cursor: 'pointer',
                          }}
                          onChange={(e) =>
                            updateReviewItem(it._key, (x) => ({
                              ...x,
                              due_date: e.target.value || null,
                            }))
                          }
                        />
                      )}

                      {it.kind !== 'list_item' && (
                        <span className="chip num">{it.est_minutes}m</span>
                      )}
                      {it.recurrence_label && (
                        <span className="chip">{it.recurrence_label}</span>
                      )}
                    </div>
                    {(it.subtasks || []).length > 0 && (
                      <div
                        style={{
                          marginTop: 7,
                          display: 'flex',
                          flexWrap: 'wrap',
                          gap: 5,
                          alignItems: 'center',
                        }}
                      >
                        <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>Steps:</span>
                        {it.subtasks.map((st, sIdx) => (
                          <span
                            key={`${it._key}-st-${sIdx}`}
                            className="chip"
                            style={{ gap: 4, fontSize: 11.5, padding: '2px 7px' }}
                          >
                            {st}
                            <button
                              type="button"
                              aria-label={`Remove step ${st}`}
                              style={{
                                background: 'none',
                                border: 'none',
                                padding: 0,
                                margin: 0,
                                display: 'inline-flex',
                                alignItems: 'center',
                                cursor: 'pointer',
                                color: 'var(--ink-muted)',
                              }}
                              onClick={() =>
                                updateReviewItem(it._key, (x) => ({
                                  ...x,
                                  subtasks: (x.subtasks || []).filter((_, i) => i !== sIdx),
                                }))
                              }
                            >
                              <X size={11} />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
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
