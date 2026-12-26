import React, { useEffect, useState } from 'react';
import { Bell, Download, Trash2 } from 'lucide-react';
import { api } from '../api.js';
import { ConfirmModal } from '../components/SheetModal.jsx';

export default function SettingsView({
  settings,
  themeMode,
  onChangeTheme,
  onSaveSettings,
  onTestNotify,
  onClearSamples,
}) {
  const [primaryName, setPrimaryName] = useState(settings?.primary_member_name || 'Me');
  const [partnerName, setPartnerName] = useState(settings?.partner_member_name || 'Partner');
  const [timezone, setTimezone] = useState(settings?.timezone || 'America/New_York');
  const [primaryNotify, setPrimaryNotify] = useState(settings?.primary_notify_service || '');
  const [partnerNotify, setPartnerNotify] = useState(settings?.partner_notify_service || '');
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    setPrimaryName(settings?.primary_member_name || 'Me');
    setPartnerName(settings?.partner_member_name || 'Partner');
    setTimezone(settings?.timezone || 'America/New_York');
    setPrimaryNotify(settings?.primary_notify_service || '');
    setPartnerNotify(settings?.partner_notify_service || '');
  }, [settings]);

  const handleSave = (e) => {
    e.preventDefault();
    onSaveSettings({
      primary_member_name: primaryName.trim() || 'Me',
      partner_member_name: partnerName.trim() || 'Partner',
      timezone: timezone.trim() || 'America/New_York',
      primary_notify_service: primaryNotify.trim(),
      partner_notify_service: partnerNotify.trim(),
    });
  };

  return (
    <div>
      <div className="view-header">
        <div>
          <div className="view-eyebrow">Preferences</div>
          <h1 className="view-title">Settings</h1>
          <p className="view-whisper">
            Personalize names, appearance, and optional Home Assistant notifications.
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

              <div className="field">
                <label className="field-label">Timezone</label>
                <input
                  className="input"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  placeholder="America/New_York"
                />
              </div>

              <div className="field-row">
                <div className="field">
                  <label className="field-label">{primaryName} HA notify service</label>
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
                      onClick={() => onTestNotify('primary')}
                      title="Send test notification"
                    >
                      <Bell size={14} />
                    </button>
                  </div>
                </div>
                <div className="field">
                  <label className="field-label">{partnerName} HA notify service</label>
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
                      onClick={() => onTestNotify('partner')}
                      title="Send test notification"
                    >
                      <Bell size={14} />
                    </button>
                  </div>
                </div>
              </div>

              <button type="submit" className="btn btn-primary">
                Save preferences
              </button>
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
