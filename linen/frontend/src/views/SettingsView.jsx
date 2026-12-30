import React, { useEffect, useMemo, useState } from 'react';
import { Bell, BellOff, Check, Download, Pencil, Plus, Send, Smartphone, Trash2, X } from 'lucide-react';
import { api } from '../api.js';
import {
  getCurrentSubscription,
  getPushEnvironment,
  subscribeThisDevice,
  unsubscribeThisDevice,
} from '../push.js';
import { ConfirmModal } from '../components/SheetModal.jsx';

const PRESET_GEMINI_MODELS = [
  { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash-Lite (~$0.35/mo · recommended)' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (~$0.55/mo)' },
  { id: 'gemini-helium', label: 'Gemini Helium (smartest & token-efficient)' },
];
const PRESET_GEMINI_IDS = new Set(PRESET_GEMINI_MODELS.map((m) => m.id));

const DEFAULT_ROOMS = ['Kitchen', 'Living', 'Bedroom', 'Bath', 'Laundry', 'Entry', 'General'];

export default function SettingsView({
  settings,
  rooms = [],
  currentUser,
  pushSubscriptions = [],
  themeMode,
  onChangeTheme,
  onSaveSettings,
  onRenameRoom,
  onTestNotify,
  onPreviewNotify,
  onClearSamples,
  onRefresh,
  onToast,
}) {
  const roomList = rooms.length > 0 ? rooms : DEFAULT_ROOMS;
  const [newRoom, setNewRoom] = useState('');
  const [editingRoom, setEditingRoom] = useState(null);
  const [editingRoomValue, setEditingRoomValue] = useState('');
  const [primaryName, setPrimaryName] = useState(settings?.primary_member_name || 'Me');
  const [partnerName, setPartnerName] = useState(settings?.partner_member_name || 'Partner');
  const [primaryEmail, setPrimaryEmail] = useState(settings?.primary_member_email || '');
  const [partnerEmail, setPartnerEmail] = useState(settings?.partner_member_email || '');
  const [timezone, setTimezone] = useState(settings?.timezone || 'America/New_York');
  const [primaryNotify, setPrimaryNotify] = useState(settings?.primary_notify_service || '');
  const [partnerNotify, setPartnerNotify] = useState(settings?.partner_notify_service || '');
  const [appUrl, setAppUrl] = useState(settings?.notify_app_url || '');

  const [primaryMorningEnabled, setPrimaryMorningEnabled] = useState(
    settings?.notify_primary_morning_enabled === '1'
  );
  const [primaryMorningTime, setPrimaryMorningTime] = useState(
    settings?.notify_primary_morning_time || '08:30'
  );
  const [primaryEveningEnabled, setPrimaryEveningEnabled] = useState(
    settings?.notify_primary_evening_enabled === '1'
  );
  const [primaryEveningTime, setPrimaryEveningTime] = useState(
    settings?.notify_primary_evening_time || '20:30'
  );

  const [partnerMorningEnabled, setPartnerMorningEnabled] = useState(
    settings?.notify_partner_morning_enabled === '1'
  );
  const [partnerMorningTime, setPartnerMorningTime] = useState(
    settings?.notify_partner_morning_time || '08:30'
  );
  const [partnerEveningEnabled, setPartnerEveningEnabled] = useState(
    settings?.notify_partner_evening_enabled === '1'
  );
  const [partnerEveningTime, setPartnerEveningTime] = useState(
    settings?.notify_partner_evening_time || '20:30'
  );

  const [handoffEnabled, setHandoffEnabled] = useState(settings?.notify_handoff_enabled === '1');
  const [handoffLists, setHandoffLists] = useState(settings?.notify_handoff_lists === '1');

  const [previewInfo, setPreviewInfo] = useState({});
  const [confirmClear, setConfirmClear] = useState(false);

  // Google Gemini Smart Brain Dump settings
  const [geminiKeyInput, setGeminiKeyInput] = useState('');
  const [geminiModel, setGeminiModel] = useState(settings?.gemini_model || 'gemini-3.1-flash-lite');
  const [customModelMode, setCustomModelMode] = useState(() =>
    Boolean(settings?.gemini_model && !PRESET_GEMINI_IDS.has(settings.gemini_model))
  );
  const [geminiTesting, setGeminiTesting] = useState(false);
  const geminiConfigured = settings?.gemini_configured === '1';
  const geminiKeyHint = settings?.gemini_key_hint || '';
  const effectiveGeminiModel = geminiModel.trim() || 'gemini-3.1-flash-lite';

  // Direct PWA Web Push state
  const pushEnv = useMemo(() => getPushEnvironment(), []);
  const [deviceEndpoint, setDeviceEndpoint] = useState(null);
  const [enrollMember, setEnrollMember] = useState(currentUser?.member || 'primary');
  const [pushBusy, setPushBusy] = useState(false);

  useEffect(() => {
    getCurrentSubscription().then((sub) => {
      setDeviceEndpoint(sub?.endpoint || null);
    });
  }, [pushSubscriptions.length]);

  const currentSubRow = useMemo(
    () => (deviceEndpoint ? pushSubscriptions.find((s) => s.endpoint === deviceEndpoint) || null : null),
    [deviceEndpoint, pushSubscriptions]
  );

  useEffect(() => {
    if (currentUser?.member) {
      setEnrollMember(currentUser.member);
    } else if (currentSubRow) {
      setEnrollMember(currentSubRow.member);
    }
  }, [currentUser?.member, currentSubRow]);

  useEffect(() => {
    setPrimaryName(settings?.primary_member_name || 'Me');
    setPartnerName(settings?.partner_member_name || 'Partner');
    setPrimaryEmail(settings?.primary_member_email || '');
    setPartnerEmail(settings?.partner_member_email || '');
    setTimezone(settings?.timezone || 'America/New_York');
    setPrimaryNotify(settings?.primary_notify_service || '');
    setPartnerNotify(settings?.partner_notify_service || '');
    setAppUrl(settings?.notify_app_url || '');
    setPrimaryMorningEnabled(settings?.notify_primary_morning_enabled === '1');
    setPrimaryMorningTime(settings?.notify_primary_morning_time || '08:30');
    setPrimaryEveningEnabled(settings?.notify_primary_evening_enabled === '1');
    setPrimaryEveningTime(settings?.notify_primary_evening_time || '20:30');
    setPartnerMorningEnabled(settings?.notify_partner_morning_enabled === '1');
    setPartnerMorningTime(settings?.notify_partner_morning_time || '08:30');
    setPartnerEveningEnabled(settings?.notify_partner_evening_enabled === '1');
    setPartnerEveningTime(settings?.notify_partner_evening_time || '20:30');
    setHandoffEnabled(settings?.notify_handoff_enabled === '1');
    setHandoffLists(settings?.notify_handoff_lists === '1');
    const syncedModel = settings?.gemini_model || 'gemini-3.1-flash-lite';
    setGeminiModel(syncedModel);
    setCustomModelMode(Boolean(syncedModel && !PRESET_GEMINI_IDS.has(syncedModel)));
  }, [settings]);

  const handleSave = (e) => {
    e.preventDefault();
    onSaveSettings({
      primary_member_name: primaryName.trim() || 'Me',
      partner_member_name: partnerName.trim() || 'Partner',
      primary_member_email: primaryEmail.trim().toLowerCase(),
      partner_member_email: partnerEmail.trim().toLowerCase(),
      timezone: timezone.trim() || 'America/New_York',
      primary_notify_service: primaryNotify.trim(),
      partner_notify_service: partnerNotify.trim(),
      notify_app_url: appUrl.trim(),
      notify_primary_morning_enabled: primaryMorningEnabled,
      notify_primary_morning_time: primaryMorningTime,
      notify_primary_evening_enabled: primaryEveningEnabled,
      notify_primary_evening_time: primaryEveningTime,
      notify_partner_morning_enabled: partnerMorningEnabled,
      notify_partner_morning_time: partnerMorningTime,
      notify_partner_evening_enabled: partnerEveningEnabled,
      notify_partner_evening_time: partnerEveningTime,
      notify_handoff_enabled: handoffEnabled,
      notify_handoff_lists: handoffLists,
      gemini_model: effectiveGeminiModel,
      ...(geminiKeyInput.trim() ? { gemini_api_key: geminiKeyInput.trim() } : {}),
    });
    if (geminiKeyInput.trim()) setGeminiKeyInput('');
  };

  const handleTestGemini = async () => {
    setGeminiTesting(true);
    try {
      const res = await api.testAi({
        api_key_override: geminiKeyInput.trim() || undefined,
        model_override: effectiveGeminiModel,
      });
      onToast?.(res.ok ? res.detail : `Gemini error: ${res.detail}`);
    } catch (err) {
      onToast?.(err.message);
    } finally {
      setGeminiTesting(false);
    }
  };

  const handleClearGeminiKey = () => {
    onSaveSettings({ clear_gemini_api_key: true });
    setGeminiKeyInput('');
  };

  const quickToggle = (field, nextVal, setter) => {
    setter(nextVal);
    onSaveSettings({ [field]: nextVal });
  };

  const linkCurrentEmail = (member) => {
    if (!currentUser?.email) return;
    if (member === 'partner') {
      setPartnerEmail(currentUser.email);
      onSaveSettings({ partner_member_email: currentUser.email });
    } else {
      setPrimaryEmail(currentUser.email);
      onSaveSettings({ primary_member_email: currentUser.email });
    }
  };

  const handlePreview = async (kind, member) => {
    const res = await onPreviewNotify(kind, member);
    if (res) {
      setPreviewInfo((prev) => ({ ...prev, [`${member}:${kind}`]: res }));
    }
  };

  const handleEnablePush = async (memberOverride) => {
    setPushBusy(true);
    try {
      const subRow = await subscribeThisDevice({ member: memberOverride || enrollMember });
      setDeviceEndpoint(subRow.endpoint);
      await onRefresh?.();
      onToast?.('Direct PWA notifications enabled on this device');
    } catch (err) {
      onToast?.(err.message || 'Could not enable notifications');
    } finally {
      setPushBusy(false);
    }
  };

  const handleDisableThisDevice = async () => {
    setPushBusy(true);
    try {
      await unsubscribeThisDevice(currentSubRow?.id);
      setDeviceEndpoint(null);
      await onRefresh?.();
      onToast?.('Disabled on this device');
    } catch (err) {
      onToast?.(err.message);
    } finally {
      setPushBusy(false);
    }
  };

  const handleTestSub = async (subId) => {
    try {
      const res = await api.testPush({ subscription_id: subId });
      const first = res.results?.[0];
      onToast?.(first?.sent ? 'Sent test push — check your screen!' : first?.detail || 'Push failed');
      if (first?.expired) onRefresh?.();
    } catch (err) {
      onToast?.(err.message);
    }
  };

  const handleTestMemberPush = async (member) => {
    const label = member === 'partner' ? partnerName : primaryName;
    try {
      const res = await api.testPush({ member });
      const results = res.results || [];
      const sentCount = results.filter((r) => r.sent).length;
      if (sentCount > 0) {
        onToast?.(`Sent test push to ${label} (${sentCount} ${sentCount === 1 ? 'device' : 'devices'})`);
      } else {
        onToast?.(results[0]?.detail || `No subscribed PWA devices for ${label}`);
      }
      if (results.some((r) => r.expired)) onRefresh?.();
    } catch (err) {
      onToast?.(err.message);
    }
  };

  const handleRemoveSub = async (subId) => {
    try {
      await api.deletePushSubscription(subId);
      if (currentSubRow?.id === subId) setDeviceEndpoint(null);
      await onRefresh?.();
      onToast?.('Device removed');
    } catch (err) {
      onToast?.(err.message);
    }
  };

  const primaryDeviceCount = pushSubscriptions.filter((s) => s.member === 'primary').length;
  const partnerDeviceCount = pushSubscriptions.filter((s) => s.member === 'partner').length;

  return (
    <div>
      <div className="view-header">
        <div>
          <div className="view-eyebrow">Preferences</div>
          <h1 className="view-title">Settings</h1>
          <p className="view-whisper">
            Personalize household members, direct PWA alerts, and gentle reminders.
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
              {/* Household Members — Name + Login Email directly underneath */}
              <div className="notify-section-label" style={{ marginTop: 0 }}>
                Household Members
              </div>
              <div className="field-row">
                <div>
                  <div className="field">
                    <label className="field-label">Primary name</label>
                    <input
                      className="input"
                      value={primaryName}
                      onChange={(e) => setPrimaryName(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label className="field-label">{primaryName} login email</label>
                    <input
                      type="email"
                      className="input"
                      value={primaryEmail}
                      onChange={(e) => setPrimaryEmail(e.target.value)}
                      placeholder="her@gmail.com"
                    />
                  </div>
                </div>
                <div>
                  <div className="field">
                    <label className="field-label">Partner name</label>
                    <input
                      className="input"
                      value={partnerName}
                      onChange={(e) => setPartnerName(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label className="field-label">{partnerName} login email</label>
                    <input
                      type="email"
                      className="input"
                      value={partnerEmail}
                      onChange={(e) => setPartnerEmail(e.target.value)}
                      placeholder="partner@gmail.com"
                    />
                  </div>
                </div>
              </div>

              {currentUser?.email && !currentUser?.member && (
                <div className="notify-rule" style={{ marginTop: -4, marginBottom: 14 }}>
                  <div className="notify-rule-head" style={{ flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 13, color: 'var(--ink-soft)' }}>
                      Signed in as <strong>{currentUser.email}</strong> — link this login?
                    </span>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        onClick={() => linkCurrentEmail('primary')}
                      >
                        Use for {primaryName}
                      </button>
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        onClick={() => linkCurrentEmail('partner')}
                      >
                        Use for {partnerName}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Direct PWA Web Push (Opens Standalone App Directly) */}
              <div className="notify-section-label">
                Direct PWA Notifications (Opens Linen Directly)
              </div>
              <div className="notify-rule">
                <div className="notify-rule-head" style={{ flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                    <Smartphone size={18} color={currentSubRow ? 'var(--sage)' : 'var(--accent)'} />
                    <div>
                      <div className="notify-rule-title">
                        {currentSubRow
                          ? `Enabled on this device (${currentSubRow.device_label})`
                          : 'Enable on this phone or browser'}
                      </div>
                      <div className="notify-rule-desc">
                        {pushEnv.isIOS && !pushEnv.isStandalone
                          ? 'On iPhone, tap Share → Add to Home Screen first, then open Linen from your Home Screen to turn on direct notifications.'
                          : pushEnv.permission === 'denied'
                            ? 'Notifications are blocked. Allow them in iOS Settings → Notifications → Linen, then return here.'
                            : !pushEnv.supported
                              ? 'This browser does not support Web Push notifications.'
                              : 'Tapping a reminder opens the standalone Linen app directly to the right tab.'}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {currentUser?.name && (
                      <span className="chip fig">Signed in as {currentUser.name}</span>
                    )}
                    {currentSubRow && <span className="chip sage">Active</span>}
                  </div>
                </div>

                {pushEnv.supported && pushEnv.permission !== 'denied' && (
                  <div className="notify-rule-controls">
                    <div className="segmented">
                      <button
                        type="button"
                        className={`seg-btn ${enrollMember === 'primary' ? 'active' : ''}`}
                        style={{ padding: '4px 12px', fontSize: 12.5 }}
                        onClick={() => {
                          setEnrollMember('primary');
                          if (currentSubRow && currentSubRow.member !== 'primary') {
                            handleEnablePush('primary');
                          }
                        }}
                      >
                        For {primaryName}
                      </button>
                      <button
                        type="button"
                        className={`seg-btn ${enrollMember === 'partner' ? 'active' : ''}`}
                        style={{ padding: '4px 12px', fontSize: 12.5 }}
                        onClick={() => {
                          setEnrollMember('partner');
                          if (currentSubRow && currentSubRow.member !== 'partner') {
                            handleEnablePush('partner');
                          }
                        }}
                      >
                        For {partnerName}
                      </button>
                    </div>

                    <div style={{ display: 'flex', gap: 8, marginLeft: 'auto', flexWrap: 'wrap' }}>
                      {currentSubRow ? (
                        <>
                          <button
                            type="button"
                            className="btn btn-soft btn-sm"
                            onClick={() => handleTestSub(currentSubRow.id)}
                          >
                            <Bell size={13} /> Test Push
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger-soft btn-sm"
                            disabled={pushBusy}
                            onClick={handleDisableThisDevice}
                          >
                            <BellOff size={13} /> Turn Off
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={pushBusy}
                          onClick={() => handleEnablePush(enrollMember)}
                        >
                          <Bell size={13} /> {pushBusy ? 'Enabling…' : 'Enable on this device'}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div className="notify-rule-controls" style={{ justifyContent: 'flex-start' }}>
                  <button
                    type="button"
                    className="btn btn-soft btn-sm"
                    onClick={() => handleTestMemberPush('primary')}
                  >
                    <Bell size={13} /> Test {primaryName}
                    {primaryDeviceCount > 0 && (
                      <span className="num" style={{ opacity: 0.72 }}>({primaryDeviceCount})</span>
                    )}
                  </button>
                  <button
                    type="button"
                    className="btn btn-soft btn-sm"
                    onClick={() => handleTestMemberPush('partner')}
                  >
                    <Bell size={13} /> Test {partnerName}
                    {partnerDeviceCount > 0 && (
                      <span className="num" style={{ opacity: 0.72 }}>({partnerDeviceCount})</span>
                    )}
                  </button>
                </div>

                {pushSubscriptions.length > 0 && (
                  <div style={{ marginTop: 12, borderTop: '1px solid var(--hairline)', paddingTop: 10 }}>
                    <div className="field-label" style={{ marginBottom: 6 }}>
                      Registered devices ({pushSubscriptions.length})
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {pushSubscriptions.map((sub) => (
                        <div
                          key={sub.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            fontSize: 13,
                          }}
                        >
                          <span>
                            <strong>{sub.device_label || 'Device'}</strong>{' '}
                            <span className="chip" style={{ marginLeft: 4 }}>
                              {sub.member === 'partner' ? partnerName : primaryName}
                            </span>
                          </span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            <button
                              type="button"
                              className="btn btn-sm btn-soft"
                              onClick={() => handleTestSub(sub.id)}
                            >
                              Test
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              style={{ width: 28, height: 28, color: 'var(--clay)' }}
                              onClick={() => handleRemoveSub(sub.id)}
                              aria-label="Remove device"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="notify-section-label">Scheduled Gentle Reminders</div>

              {[
                {
                  member: 'primary',
                  name: primaryName,
                  morningEnabled: primaryMorningEnabled,
                  setMorningEnabled: setPrimaryMorningEnabled,
                  morningTime: primaryMorningTime,
                  setMorningTime: setPrimaryMorningTime,
                  eveningEnabled: primaryEveningEnabled,
                  setEveningEnabled: setPrimaryEveningEnabled,
                  eveningTime: primaryEveningTime,
                  setEveningTime: setPrimaryEveningTime,
                },
                {
                  member: 'partner',
                  name: partnerName,
                  morningEnabled: partnerMorningEnabled,
                  setMorningEnabled: setPartnerMorningEnabled,
                  morningTime: partnerMorningTime,
                  setMorningTime: setPartnerMorningTime,
                  eveningEnabled: partnerEveningEnabled,
                  setEveningEnabled: setPartnerEveningEnabled,
                  eveningTime: partnerEveningTime,
                  setEveningTime: setPartnerEveningTime,
                },
              ].map((person) => (
                <div
                  key={person.member}
                  style={{
                    marginBottom: 16,
                    paddingBottom: person.member === 'primary' ? 14 : 0,
                    borderBottom: person.member === 'primary' ? '1px solid var(--hairline)' : 'none',
                  }}
                >
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 600,
                      color: 'var(--ink)',
                      marginBottom: 8,
                    }}
                  >
                    {person.name}’s Reminders{' '}
                    <span style={{ fontWeight: 400, color: 'var(--ink-muted)' }}>
                      · {person.name} + Shared items
                    </span>
                  </div>

                  {/* Morning Check-In */}
                  <div className="notify-rule">
                    <div className="notify-rule-head">
                      <div>
                        <div className="notify-rule-title">Morning Check-In</div>
                        <div className="notify-rule-desc">
                          Highlights today’s specific tasks &amp; ready chores — skips if clear.
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={person.morningEnabled}
                        aria-label={`Toggle ${person.name} Morning Check-In`}
                        className={`toggle-switch ${person.morningEnabled ? 'on' : ''}`}
                        onClick={() =>
                          quickToggle(
                            `notify_${person.member}_morning_enabled`,
                            !person.morningEnabled,
                            person.setMorningEnabled
                          )
                        }
                      />
                    </div>
                    <div className="notify-rule-controls">
                      <input
                        type="time"
                        className="input"
                        style={{ width: 130, padding: '6px 10px' }}
                        value={person.morningTime}
                        onChange={(e) =>
                          quickToggle(
                            `notify_${person.member}_morning_time`,
                            e.target.value,
                            person.setMorningTime
                          )
                        }
                      />
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        style={{ marginLeft: 'auto' }}
                        onClick={() => handlePreview('morning', person.member)}
                      >
                        <Send size={12} /> Send preview
                      </button>
                    </div>
                    {previewInfo[`${person.member}:morning`] && (
                      <div className="preview-note">
                        <strong>{previewInfo[`${person.member}:morning`].title}:</strong>{' '}
                        {previewInfo[`${person.member}:morning`].message}
                      </div>
                    )}
                  </div>

                  {/* Evening Wind-Down */}
                  <div className="notify-rule">
                    <div className="notify-rule-head">
                      <div>
                        <div className="notify-rule-title">Evening Wind-Down</div>
                        <div className="notify-rule-desc">
                          Bedtime safety net for unfinished evening essentials &amp; routines — skips if all done.
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={person.eveningEnabled}
                        aria-label={`Toggle ${person.name} Evening Wind-Down`}
                        className={`toggle-switch ${person.eveningEnabled ? 'on' : ''}`}
                        onClick={() =>
                          quickToggle(
                            `notify_${person.member}_evening_enabled`,
                            !person.eveningEnabled,
                            person.setEveningEnabled
                          )
                        }
                      />
                    </div>
                    <div className="notify-rule-controls">
                      <input
                        type="time"
                        className="input"
                        style={{ width: 130, padding: '6px 10px' }}
                        value={person.eveningTime}
                        onChange={(e) =>
                          quickToggle(
                            `notify_${person.member}_evening_time`,
                            e.target.value,
                            person.setEveningTime
                          )
                        }
                      />
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        style={{ marginLeft: 'auto' }}
                        onClick={() => handlePreview('evening', person.member)}
                      >
                        <Send size={12} /> Send preview
                      </button>
                    </div>
                    {previewInfo[`${person.member}:evening`] && (
                      <div className="preview-note">
                        <strong>{previewInfo[`${person.member}:evening`].title}:</strong>{' '}
                        {previewInfo[`${person.member}:evening`].message}
                      </div>
                    )}
                  </div>
                </div>
              ))}

              <div className="notify-section-label">Household Handoff Alerts</div>
              <div className="notify-rule">
                <div className="notify-rule-head">
                  <div>
                    <div className="notify-rule-title">Task &amp; chore assignments</div>
                    <div className="notify-rule-desc">
                      Automatically pings the other person when you assign something to them (never pings yourself).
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
                      Also notify the other person when items are added to shared lists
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

              <div className="notify-section-label">Timezone &amp; Optional HA Fallback</div>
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
                  <label className="field-label">HA tap-to-open link (optional)</label>
                  <input
                    className="input"
                    value={appUrl}
                    onChange={(e) => setAppUrl(e.target.value)}
                    placeholder="https://tasks.eblatner.com"
                  />
                </div>
              </div>

              <div className="field-row">
                <div className="field">
                  <label className="field-label">{primaryName} HA notify (optional)</label>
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
                      title="Test HA notification"
                    >
                      <Bell size={14} /> Test
                    </button>
                  </div>
                </div>
                <div className="field">
                  <label className="field-label">{partnerName} HA notify (optional)</label>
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
                      title="Test HA notification"
                    >
                      <Bell size={14} /> Test
                    </button>
                  </div>
                </div>
              </div>

              <div style={{ marginTop: 8 }}>
                <button type="submit" className="btn btn-primary">
                  Save preferences
                </button>
              </div>
            </form>
          </div>
        </section>

        <section className="paper-card">
          <div className="card-head">
            <h2 className="card-title">Rooms &amp; Zones</h2>
            <span className="card-meta num">{roomList.length}</span>
          </div>
          <div className="card-body">
            <p className="card-meta" style={{ marginTop: 0, marginBottom: 14, lineHeight: 1.5 }}>
              Used for chores and Gemini Smart Brain Dump. Renaming a room also updates existing chores in that room.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
              {roomList.map((r) =>
                editingRoom === r ? (
                  <form
                    key={r}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                    onSubmit={(e) => {
                      e.preventDefault();
                      const next = editingRoomValue.trim();
                      setEditingRoom(null);
                      if (!next || next === r) return;
                      onRenameRoom?.(r, next);
                    }}
                  >
                    <input
                      autoFocus
                      className="input"
                      style={{ width: 140, padding: '4px 8px', fontSize: 13 }}
                      value={editingRoomValue}
                      onChange={(e) => setEditingRoomValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') setEditingRoom(null);
                      }}
                    />
                    <button
                      type="submit"
                      className="btn btn-primary btn-sm"
                      style={{ padding: '4px 7px' }}
                      aria-label="Save room name"
                    >
                      <Check size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-soft btn-sm"
                      style={{ padding: '4px 7px' }}
                      onClick={() => setEditingRoom(null)}
                      aria-label="Cancel rename"
                    >
                      <X size={13} />
                    </button>
                  </form>
                ) : (
                  <span
                    key={r}
                    className="chip"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '5px 9px',
                      fontSize: 13,
                    }}
                  >
                    <button
                      type="button"
                      style={{
                        background: 'none',
                        border: 'none',
                        padding: 0,
                        margin: 0,
                        color: 'inherit',
                        font: 'inherit',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                      }}
                      title="Rename room"
                      onClick={() => {
                        setEditingRoom(r);
                        setEditingRoomValue(r);
                      }}
                    >
                      {r}
                      <Pencil size={11} style={{ opacity: 0.55 }} />
                    </button>
                    <button
                      type="button"
                      disabled={roomList.length <= 1}
                      aria-label={`Remove ${r}`}
                      title={roomList.length <= 1 ? 'Keep at least one room' : `Remove ${r}`}
                      style={{
                        background: 'none',
                        border: 'none',
                        padding: 0,
                        margin: 0,
                        color: 'var(--ink-muted)',
                        cursor: roomList.length <= 1 ? 'not-allowed' : 'pointer',
                        opacity: roomList.length <= 1 ? 0.35 : 0.8,
                        display: 'inline-flex',
                        alignItems: 'center',
                      }}
                      onClick={() => {
                        const nextRooms = roomList.filter((item) => item !== r);
                        onSaveSettings({ rooms: nextRooms });
                      }}
                    >
                      <X size={12} />
                    </button>
                  </span>
                )
              )}
            </div>
            <form
              style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}
              onSubmit={(e) => {
                e.preventDefault();
                const trimmed = newRoom.trim().slice(0, 40);
                if (!trimmed) return;
                if (roomList.some((x) => x.toLowerCase() === trimmed.toLowerCase())) {
                  onToast?.(`"${trimmed}" is already in your rooms list`);
                  return;
                }
                onSaveSettings({ rooms: [...roomList, trimmed] });
                setNewRoom('');
              }}
            >
              <input
                className="input"
                style={{ flex: 1, minWidth: 200 }}
                value={newRoom}
                onChange={(e) => setNewRoom(e.target.value)}
                placeholder="Add a room (e.g., Nursery, Garage, Patio)…"
              />
              <button type="submit" className="btn btn-soft btn-sm" disabled={!newRoom.trim()}>
                <Plus size={14} /> Add
              </button>
            </form>
          </div>
        </section>

        <section className="paper-card">
          <div className="card-head">
            <h2 className="card-title">Smart Brain Dump (Google Gemini)</h2>
            {geminiConfigured && (
              <span className="chip sage">Connected {geminiKeyHint}</span>
            )}
          </div>
          <div className="card-body">
            <p className="card-meta" style={{ marginTop: 0, marginBottom: 14, lineHeight: 1.5 }}>
              Optional — powers voice &amp; text Smart Sort and sharper task breakdowns. Your API key stays server-side in SQLite and is never included in backups. With billing enabled on Google AI Studio, prompts are not used for model training.
            </p>
            <div className="field-row">
              <div className="field">
                <label className="field-label">Google AI Studio API key</label>
                <input
                  type="password"
                  className="input"
                  autoComplete="off"
                  value={geminiKeyInput}
                  onChange={(e) => setGeminiKeyInput(e.target.value)}
                  placeholder={geminiConfigured ? `Saved (${geminiKeyHint}) — paste to replace` : 'AIza...'}
                />
              </div>
              <div className="field">
                <label className="field-label">Model</label>
                <select
                  className="select"
                  value={customModelMode ? '__custom__' : geminiModel}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '__custom__') {
                      setCustomModelMode(true);
                      if (PRESET_GEMINI_IDS.has(geminiModel)) {
                        setGeminiModel('');
                      }
                    } else {
                      setCustomModelMode(false);
                      setGeminiModel(val);
                    }
                  }}
                >
                  {PRESET_GEMINI_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                  <option value="__custom__">Custom model ID…</option>
                </select>
                {customModelMode && (
                  <input
                    className="input"
                    style={{ marginTop: 8 }}
                    value={geminiModel}
                    onChange={(e) => setGeminiModel(e.target.value)}
                    placeholder="e.g. gemini-helium"
                  />
                )}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  onSaveSettings({
                    gemini_model: effectiveGeminiModel,
                    ...(geminiKeyInput.trim() ? { gemini_api_key: geminiKeyInput.trim() } : {}),
                  });
                  setGeminiKeyInput('');
                }}
              >
                Save Gemini settings
              </button>
              <button
                type="button"
                className="btn btn-soft btn-sm"
                disabled={geminiTesting}
                onClick={handleTestGemini}
              >
                {geminiTesting ? 'Testing…' : 'Test key'}
              </button>
              {geminiConfigured && (
                <button
                  type="button"
                  className="btn btn-danger-soft btn-sm"
                  onClick={handleClearGeminiKey}
                >
                  Remove key
                </button>
              )}
            </div>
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
