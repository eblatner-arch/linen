import React, { useEffect, useState } from 'react';
import { Bell, Download, Send, Trash2 } from 'lucide-react';
import { api } from '../api.js';
import { ConfirmModal } from '../components/SheetModal.jsx';

export default function SettingsView({
  settings,
  themeMode,
  onChangeTheme,
  onSaveSettings,
  onTestNotify,
  onPreviewNotify,
  onClearSamples,
}) {
  const [primaryName, setPrimaryName] = useState(settings?.primary_member_name || 'Me');
  const [partnerName, setPartnerName] = useState(settings?.partner_member_name || 'Partner');
  const [timezone, setTimezone] = useState(settings?.timezone || 'America/New_York');
  const [primaryNotify, setPrimaryNotify] = useState(settings?.primary_notify_service || '');
  const [partnerNotify, setPartnerNotify] = useState(settings?.partner_notify_service || '');
  const [appUrl, setAppUrl] = useState(settings?.notify_app_url || '');

  const [morningEnabled, setMorningEnabled] = useState(settings?.notify_morning_enabled === '1');
  const [morningTime, setMorningTime] = useState(settings?.notify_morning_time || '08:30');
  const [morningTarget, setMorningTarget] = useState(settings?.notify_morning_target || 'primary');

  const [eveningEnabled, setEveningEnabled] = useState(settings?.notify_evening_enabled === '1');
  const [eveningTime, setEveningTime] = useState(settings?.notify_evening_time || '20:30');
  const [eveningTarget, setEveningTarget] = useState(settings?.notify_evening_target || 'primary');

  const [handoffEnabled, setHandoffEnabled] = useState(settings?.notify_handoff_enabled === '1');
  const [handoffLists, setHandoffLists] = useState(settings?.notify_handoff_lists === '1');

  const [previewInfo, setPreviewInfo] = useState({});
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    setPrimaryName(settings?.primary_member_name || 'Me');
    setPartnerName(settings?.partner_member_name || 'Partner');
    setTimezone(settings?.timezone || 'America/New_York');
    setPrimaryNotify(settings?.primary_notify_service || '');
    setPartnerNotify(settings?.partner_notify_service || '');
    setAppUrl(settings?.notify_app_url || '');
    setMorningEnabled(settings?.notify_morning_enabled === '1');
    setMorningTime(settings?.notify_morning_time || '08:30');
    setMorningTarget(settings?.notify_morning_target || 'primary');
    setEveningEnabled(settings?.notify_evening_enabled === '1');
    setEveningTime(settings?.notify_evening_time || '20:30');
    setEveningTarget(settings?.notify_evening_target || 'primary');
    setHandoffEnabled(settings?.notify_handoff_enabled === '1');
    setHandoffLists(settings?.notify_handoff_lists === '1');
  }, [settings]);

  const handleSave = (e) => {
    e.preventDefault();
    onSaveSettings({
      primary_member_name: primaryName.trim() || 'Me',
      partner_member_name: partnerName.trim() || 'Partner',
      timezone: timezone.trim() || 'America/New_York',
      primary_notify_service: primaryNotify.trim(),
      partner_notify_service: partnerNotify.trim(),
      notify_app_url: appUrl.trim(),
      notify_morning_enabled: morningEnabled,
      notify_morning_time: morningTime,
      notify_morning_target: morningTarget,
      notify_evening_enabled: eveningEnabled,
      notify_evening_time: eveningTime,
      notify_evening_target: eveningTarget,
      notify_handoff_enabled: handoffEnabled,
      notify_handoff_lists: handoffLists,
    });
  };

  const quickToggle = (field, nextVal, setter) => {
    setter(nextVal);
    onSaveSettings({ [field]: nextVal });
  };

  const handlePreview = async (kind) => {
    const res = await onPreviewNotify(kind);
    if (res) {
      setPreviewInfo((prev) => ({ ...prev, [kind]: res }));
    }
  };

  return (
    <div>
      <div className="view-header">
        <div>
          <div className="view-eyebrow">Preferences</div>
          <h1 className="view-title">Settings</h1>
          <p className="view-whisper">
            Personalize names, appearance, and gentle Home Assistant reminders.
          </p>
        </div>
      </div>

      <div className="stack-lg">
        <section className="paper-card">
          <div className="card-head">
            <h2 className="card-title">Household &amp; Notifications</h2>
          </div>
          <div className="card-body">
            <form onSubmit={handleSave}>
              <div className="field-row">
                <div className="field">
                  <label className="field-label">Primary name</label>
                  <input
                    className="input"
                    value={primaryName}
                    onChange={(e) => setPrimaryName(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label className="field-label">Partner name</label>
                  <input
                    className="input"
                    value={partnerName}
                    onChange={(e) => setPartnerName(e.target.value)}
                  />
                </div>
              </div>

              <div className="field-row">
                <div className="field">
                  <label className="field-label">Timezone</label>
                  <input
                    className="input"
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    placeholder="America/New_York"
                  />
                </div>
                <div className="field">
                  <label className="field-label">Tap-to-open link</label>
                  <input
                    className="input"
                    value={appUrl}
                    onChange={(e) => setAppUrl(e.target.value)}
                    placeholder="https://tasks.eblatner.com or /6bd7b11a_linen"
                  />
                </div>
              </div>
              <p className="card-meta" style={{ margin: '-8px 0 14px', lineHeight: 1.45 }}>
                On iPhone, an <code style={{ fontSize: 11.5 }}>https://</code> URL opens in Safari; an HA sidebar path like{' '}
                <code style={{ fontSize: 11.5 }}>/6bd7b11a_linen</code> opens inside the Home Assistant app.
              </p>

              <div className="notify-section-label">Home Assistant Mobile Services</div>
              <div className="field-row">
                <div className="field">
                  <label className="field-label">{primaryName} notify service</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      className="input"
                      placeholder="mobile_app_..."
                      value={primaryNotify}
                      onChange={(e) => setPrimaryNotify(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn btn-soft btn-sm"
                      onClick={() => onTestNotify('primary', primaryNotify.trim(), appUrl.trim())}
                      title="Send test notification"
                    >
                      <Bell size={14} /> Test
                    </button>
                  </div>
                </div>
                <div className="field">
                  <label className="field-label">{partnerName} notify service</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      className="input"
                      placeholder="mobile_app_..."
                      value={partnerNotify}
                      onChange={(e) => setPartnerNotify(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn btn-soft btn-sm"
                      onClick={() => onTestNotify('partner', partnerNotify.trim(), appUrl.trim())}
                      title="Send test notification"
                    >
                      <Bell size={14} /> Test
                    </button>
                  </div>
                </div>
              </div>

              <div className="notify-section-label">Scheduled Gentle Reminders</div>

              {/* Morning Check-In */}
              <div className="notify-rule">
                <div className="notify-rule-head">
                  <div>
                    <div className="notify-rule-title">Morning Check-In</div>
                    <div className="notify-rule-desc">
                      Shares today’s Top 3 anchors &amp; ready chores — skips if your plate is clear.
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={morningEnabled}
                    aria-label="Toggle Morning Check-In"
                    className={`toggle-switch ${morningEnabled ? 'on' : ''}`}
                    onClick={() => quickToggle('notify_morning_enabled', !morningEnabled, setMorningEnabled)}
                  />
                </div>
                <div className="notify-rule-controls">
                  <input
                    type="time"
                    className="input"
                    style={{ width: 130, padding: '6px 10px' }}
                    value={morningTime}
                    onChange={(e) => setMorningTime(e.target.value)}
                  />
                  <select
                    className="select"
                    style={{ width: 'auto', minWidth: 120, padding: '6px 10px' }}
                    value={morningTarget}
                    onChange={(e) => setMorningTarget(e.target.value)}
                  >
                    <option value="primary">{primaryName}</option>
                    <option value="partner">{partnerName}</option>
                    <option value="both">Both</option>
                  </select>
                  <button
                    type="button"
                    className="btn btn-soft btn-sm"
                    style={{ marginLeft: 'auto' }}
                    onClick={() => handlePreview('morning')}
                  >
                    <Send size={12} /> Send preview
                  </button>
                </div>
                {previewInfo.morning && (
                  <div className="preview-note">
                    <strong>{previewInfo.morning.title}:</strong> {previewInfo.morning.message}
                  </div>
                )}
              </div>

              {/* Evening Wind-Down */}
              <div className="notify-rule">
                <div className="notify-rule-head">
                  <div>
                    <div className="notify-rule-title">Evening Wind-Down</div>
                    <div className="notify-rule-desc">
                      Gentle nudge only if evening routine steps are still unchecked.
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={eveningEnabled}
                    aria-label="Toggle Evening Wind-Down"
                    className={`toggle-switch ${eveningEnabled ? 'on' : ''}`}
                    onClick={() => quickToggle('notify_evening_enabled', !eveningEnabled, setEveningEnabled)}
                  />
                </div>
                <div className="notify-rule-controls">
                  <input
                    type="time"
                    className="input"
                    style={{ width: 130, padding: '6px 10px' }}
                    value={eveningTime}
                    onChange={(e) => setEveningTime(e.target.value)}
                  />
                  <select
                    className="select"
                    style={{ width: 'auto', minWidth: 120, padding: '6px 10px' }}
                    value={eveningTarget}
                    onChange={(e) => setEveningTarget(e.target.value)}
                  >
                    <option value="primary">{primaryName}</option>
                    <option value="partner">{partnerName}</option>
                    <option value="both">Both</option>
                  </select>
                  <button
                    type="button"
                    className="btn btn-soft btn-sm"
                    style={{ marginLeft: 'auto' }}
                    onClick={() => handlePreview('evening')}
                  >
                    <Send size={12} /> Send preview
                  </button>
                </div>
                {previewInfo.evening && (
                  <div className="preview-note">
                    <strong>{previewInfo.evening.title}:</strong> {previewInfo.evening.message}
                  </div>
                )}
              </div>

              <div className="notify-section-label">Household Handoff Alerts</div>

              <div className="notify-rule">
                <div className="notify-rule-head">
                  <div>
                    <div className="notify-rule-title">Task &amp; chore assignments</div>
                    <div className="notify-rule-desc">
                      Pings {partnerName} when assigned to them, or {primaryName} when handed back.
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={handoffEnabled}
                    aria-label="Toggle handoff alerts"
                    className={`toggle-switch ${handoffEnabled ? 'on' : ''}`}
                    onClick={() => quickToggle('notify_handoff_enabled', !handoffEnabled, setHandoffEnabled)}
                  />
                </div>

                {handoffEnabled && (
                  <div className="notify-rule-controls" style={{ justifyContent: 'space-between' }}>
                    <span style={{ fontSize: 13, color: 'var(--ink-soft)' }}>
                      Also notify {partnerName} when new items are added to shared lists
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={handoffLists}
                      aria-label="Toggle shared list alerts"
                      className={`toggle-switch ${handoffLists ? 'on' : ''}`}
                      onClick={() => quickToggle('notify_handoff_lists', !handoffLists, setHandoffLists)}
                    />
                  </div>
                )}
              </div>

              <div style={{ marginTop: 14 }}>
                <button type="submit" className="btn btn-primary">
                  Save preferences
                </button>
              </div>
            </form>
          </div>
        </section>

        <section className="paper-card">
          <div className="card-head">
            <h2 className="card-title">Appearance</h2>
          </div>
          <div className="card-body">
            <div className="segmented">
              {[
                { id: 'light', label: 'Daylight' },
                { id: 'dark', label: 'Evening' },
                { id: 'auto', label: 'Match device' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`seg-btn ${themeMode === m.id ? 'active' : ''}`}
                  onClick={() => onChangeTheme(m.id)}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="paper-card">
          <div className="card-head">
            <h2 className="card-title">Data &amp; Fresh Start</h2>
          </div>
          <div className="card-body" style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <a href={api.exportUrl()} className="btn btn-soft" download="linen-backup.json">
              <Download size={15} /> Export JSON backup
            </a>
            <button type="button" className="btn btn-danger-soft" onClick={() => setConfirmClear(true)}>
              <Trash2 size={15} /> Clear starter examples
            </button>
          </div>
        </section>
      </div>

      <ConfirmModal
        open={confirmClear}
        title="Clear starter examples?"
        message="Only the initial example tasks, chores, routines, and lists will be removed. Anything you added stays safe."
        confirmLabel="Clear examples"
        destructive
        onCancel={() => setConfirmClear(false)}
        onConfirm={() => {
          setConfirmClear(false);
          onClearSamples();
        }}
      />
    </div>
  );
}
