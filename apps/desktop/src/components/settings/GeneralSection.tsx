import { useEffect, useState } from 'react';
import { Briefcase, Info, Wrench } from 'lucide-react';
import {
  APP_NAME,
  AVAILABLE_VOICES,
  DEFAULT_NETWORK_ACCESS_RULES,
  DEFAULT_TOOL_PERMISSIONS,
  DEFAULT_VOICE_SETTINGS,
  LOCAL_PERMISSION_META,
  LOCAL_PERMISSION_MODES,
  type AppSettings,
  type InterfaceLayout,
  type LocalPermissionMode,
  type QueuedMessageBehavior,
  type SendMessageKey,
} from '@multigravity/shared';
import {
  SettingsActionButton,
  SettingsGroup,
  SettingsRow,
  SettingsSectionHeader,
  SettingsSegmented,
  SettingsSelect,
  SettingsSlider,
  SettingsToggle,
} from './SettingsControls';

export interface GeneralSectionProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void> | void;
  onOpenShortcuts?: () => void;
}

export function GeneralSection({
  settings,
  onUpdateSettings,
  onOpenShortcuts,
}: GeneralSectionProps) {
  const [learnMoreOpen, setLearnMoreOpen] = useState(false);
  const [toolsDrawerOpen, setToolsDrawerOpen] = useState(false);
  const [networkDrawerOpen, setNetworkDrawerOpen] = useState(false);
  const [voiceDrawerOpen, setVoiceDrawerOpen] = useState(false);
  const [micDevices, setMicDevices] = useState<Array<{ value: string; label: string }>>([
    { value: 'default', label: 'System default' },
  ]);
  const [domainDraft, setDomainDraft] = useState('');

  const layout: InterfaceLayout = settings.interfaceLayout ?? 'engineering';
  const permissionMode: LocalPermissionMode = settings.permissionMode ?? 'default';
  const queuedBehavior: QueuedMessageBehavior = settings.queuedMessageBehavior ?? 'queue';
  const sendKey: SendMessageKey = settings.sendMessageKey ?? 'enter';
  const toolPerms = settings.toolPermissions ?? DEFAULT_TOOL_PERMISSIONS;
  const networkRules = settings.networkRules ?? DEFAULT_NETWORK_ACCESS_RULES;
  const voiceMode = settings.voiceMode ?? DEFAULT_VOICE_SETTINGS;

  useEffect(() => {
    let active = true;
    const mediaDevices = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    if (!mediaDevices || typeof mediaDevices.enumerateDevices !== 'function') {
      return;
    }
    void mediaDevices
      .enumerateDevices()
      .then((devices) => {
        if (!active) return;
        const inputs = devices
          .filter((d) => d.kind === 'audioinput' && d.deviceId)
          .map((d, idx) => ({
            value: d.deviceId,
            label: d.label?.trim() || `Microphone ${idx + 1}`,
          }));
        setMicDevices([{ value: 'default', label: 'System default' }, ...inputs]);
      })
      .catch(() => {
        // Permissions denied or unavailable
      });
    return () => {
      active = false;
    };
  }, []);

  const permissionOptions = LOCAL_PERMISSION_MODES.map((mode) => ({
    value: mode,
    label: LOCAL_PERMISSION_META[mode].label,
  }));

  const handleAddNetworkDomain = (targetList: 'allowedDomains' | 'deniedDomains') => {
    const trimmed = domainDraft.trim().toLowerCase();
    if (!trimmed) return;
    const nextList = Array.from(new Set([...networkRules[targetList], trimmed]));
    void onUpdateSettings({
      networkRules: {
        ...networkRules,
        [targetList]: nextList,
      },
    });
    setDomainDraft('');
  };

  const handleRemoveNetworkDomain = (
    targetList: 'allowedDomains' | 'deniedDomains',
    domain: string
  ) => {
    void onUpdateSettings({
      networkRules: {
        ...networkRules,
        [targetList]: networkRules[targetList].filter((d) => d !== domain),
      },
    });
  };

  return (
    <div className="mgs-section-stack" data-testid="settings-section-general">
      <SettingsSectionHeader
        title="General"
        subtitle="Configure agent execution, queued message delivery, and permissions."
      />

      <section className="mgs-group" aria-label="Interface Layout">
        <div className="mgs-group-header">
          <h3 className="mgs-group-title">Interface Layout</h3>
        </div>
        <div className="mgs-layout-grid" role="radiogroup" aria-label="Interface Layout">
          <button
            type="button"
            role="radio"
            aria-checked={layout === 'knowledge'}
            className={`mgs-layout-card ${layout === 'knowledge' ? 'mgs-layout-card--active' : ''}`}
            onClick={() => void onUpdateSettings({ interfaceLayout: 'knowledge' })}
          >
            <span className="mgs-layout-card-icon" aria-hidden="true">
              <Briefcase size={16} />
            </span>
            <span className="mgs-layout-card-title">Knowledge Work</span>
            <span className="mgs-layout-card-desc">
              Simplified interface for research, writing, and everyday tasks in {APP_NAME}.
            </span>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={layout === 'engineering'}
            className={`mgs-layout-card ${layout === 'engineering' ? 'mgs-layout-card--active' : ''}`}
            onClick={() => void onUpdateSettings({ interfaceLayout: 'engineering' })}
          >
            <span className="mgs-layout-card-icon" aria-hidden="true">
              <Wrench size={16} />
            </span>
            <span className="mgs-layout-card-title">Software Engineering</span>
            <span className="mgs-layout-card-desc">
              Full interface for coding, developer tools, and managing agents.
            </span>
          </button>
        </div>
      </section>

      <SettingsGroup
        title="Global Permissions"
        subtitle={
          <>
            Configure global allowed and denied resource permissions.{' '}
            <button
              type="button"
              className="mgs-inline-link"
              aria-expanded={learnMoreOpen}
              onClick={() => setLearnMoreOpen((prev) => !prev)}
            >
              Learn more.
            </button>
          </>
        }
      >
        {learnMoreOpen && (
          <div className="mgs-subdrawer">
            <div className="mgs-row-desc">
              Global permissions set defaults across accounts and workspaces. Individual tasks can
              still override permission preset mode in the composer.
            </div>
          </div>
        )}

        <SettingsRow
          title="Permission preset"
          description="Controls the actions the agent can take."
          htmlFor="mgs-permission-preset"
          control={
            <SettingsSelect
              id="mgs-permission-preset"
              ariaLabel="Permission preset"
              value={permissionMode}
              options={permissionOptions}
              onChange={(val) =>
                void onUpdateSettings({ permissionMode: val as LocalPermissionMode })
              }
            />
          }
        />

        <SettingsRow
          title="Tool permissions"
          description="Modify permissions for file, terminal, and MCP tools."
          control={
            <SettingsActionButton
              label={toolsDrawerOpen ? 'Close' : 'Open'}
              ariaLabel="Tool permissions"
              onClick={() => setToolsDrawerOpen((prev) => !prev)}
            />
          }
        />

        {toolsDrawerOpen && (
          <div className="mgs-subdrawer" data-testid="mgs-tool-permissions-drawer">
            <SettingsRow
              title="Read workspace files"
              control={
                <SettingsToggle
                  checked={toolPerms.fileRead}
                  ariaLabel="Read workspace files"
                  onChange={(next) =>
                    void onUpdateSettings({
                      toolPermissions: { ...toolPerms, fileRead: next },
                    })
                  }
                />
              }
            />
            <SettingsRow
              title="Edit & write files"
              control={
                <SettingsToggle
                  checked={toolPerms.fileWrite}
                  ariaLabel="Edit and write files"
                  onChange={(next) =>
                    void onUpdateSettings({
                      toolPermissions: { ...toolPerms, fileWrite: next },
                    })
                  }
                />
              }
            />
            <SettingsRow
              title="Run terminal commands"
              control={
                <SettingsToggle
                  checked={toolPerms.terminal}
                  ariaLabel="Run terminal commands"
                  onChange={(next) =>
                    void onUpdateSettings({
                      toolPermissions: { ...toolPerms, terminal: next },
                    })
                  }
                />
              }
            />
            <SettingsRow
              title="Use MCP servers & browser tools"
              control={
                <SettingsToggle
                  checked={toolPerms.mcpTools}
                  ariaLabel="Use MCP servers and browser tools"
                  onChange={(next) =>
                    void onUpdateSettings({
                      toolPermissions: { ...toolPerms, mcpTools: next, browserControl: next },
                    })
                  }
                />
              }
            />
          </div>
        )}

        <SettingsRow
          title="Network access rules"
          description="Configure allowed and denied URLs for reading."
          control={
            <SettingsActionButton
              label={networkDrawerOpen ? 'Close' : 'Open'}
              ariaLabel="Network access rules"
              onClick={() => setNetworkDrawerOpen((prev) => !prev)}
            />
          }
        />

        {networkDrawerOpen && (
          <div className="mgs-subdrawer" data-testid="mgs-network-rules-drawer">
            <SettingsRow
              title="Access policy"
              control={
                <SettingsSelect
                  ariaLabel="Network access policy"
                  value={networkRules.mode}
                  options={[
                    { value: 'allow_all', label: 'Allow All URLs' },
                    { value: 'allowlist', label: 'Allowlist Only' },
                    { value: 'denylist', label: 'Block Denied Domains' },
                  ]}
                  onChange={(mode) =>
                    void onUpdateSettings({
                      networkRules: {
                        ...networkRules,
                        mode: mode as 'allow_all' | 'allowlist' | 'denylist',
                      },
                    })
                  }
                />
              }
            />
            <div className="mgs-shortcut-pair">
              <input
                type="text"
                className="mgs-device-pill-input"
                aria-label="Domain or URL pattern"
                placeholder="e.g. docs.google.com"
                value={domainDraft}
                onChange={(e) => setDomainDraft(e.target.value)}
              />
              <button
                type="button"
                className="mgs-pill-btn"
                onClick={() => handleAddNetworkDomain('allowedDomains')}
              >
                Allow
              </button>
              <button
                type="button"
                className="mgs-pill-btn"
                onClick={() => handleAddNetworkDomain('deniedDomains')}
              >
                Deny
              </button>
            </div>
            {(networkRules.allowedDomains.length > 0 || networkRules.deniedDomains.length > 0) && (
              <div className="mgs-row-meta" style={{ flexWrap: 'wrap', gap: 6 }}>
                {networkRules.allowedDomains.map((dom) => (
                  <button
                    key={`allow-${dom}`}
                    type="button"
                    className="mgs-kbd-chip"
                    onClick={() => handleRemoveNetworkDomain('allowedDomains', dom)}
                  >
                    Allow: {dom} ×
                  </button>
                ))}
                {networkRules.deniedDomains.map((dom) => (
                  <button
                    key={`deny-${dom}`}
                    type="button"
                    className="mgs-kbd-chip"
                    onClick={() => handleRemoveNetworkDomain('deniedDomains', dom)}
                  >
                    Deny: {dom} ×
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </SettingsGroup>

      <SettingsGroup title="Input Box">
        <SettingsRow
          title="Queued messages"
          description="Configure when follow-up messages are sent."
          meta={
            <button
              type="button"
              className="mgs-inline-link mgs-row-meta"
              style={{ color: 'var(--text-muted)', marginTop: 0 }}
              title="Open keyboard shortcuts"
              onClick={() => onOpenShortcuts?.()}
            >
              <span>Keyboard shortcuts</span>
              <Info size={12} aria-hidden="true" />
            </button>
          }
          control={
            <SettingsSegmented
              value={queuedBehavior}
              ariaLabel="Queued messages"
              options={[
                { value: 'queue', label: 'Queue' },
                { value: 'send_immediately', label: 'Send Immediately' },
              ]}
              onChange={(val) =>
                void onUpdateSettings({ queuedMessageBehavior: val as QueuedMessageBehavior })
              }
            />
          }
        />

        <SettingsRow
          title="Send message"
          description="Choose which key sends a message in the chat composer."
          control={
            <SettingsSegmented
              value={sendKey}
              ariaLabel="Send message"
              options={[
                { value: 'enter', label: 'Enter' },
                { value: 'cmd_enter', label: 'Cmd+Enter' },
              ]}
              onChange={(val) => void onUpdateSettings({ sendMessageKey: val as SendMessageKey })}
            />
          }
        />
      </SettingsGroup>

      <SettingsGroup title="Voice mode">
        <SettingsRow
          title="Voice"
          description="The voice used in Voice mode. Powered by Gemini Live."
          control={
            <>
              <span className="mgs-row-desc" style={{ color: 'var(--text-secondary)' }}>
                {voiceMode.voice}
              </span>
              <SettingsActionButton
                label={voiceDrawerOpen ? 'Done' : 'Change'}
                ariaLabel="Change voice"
                onClick={() => setVoiceDrawerOpen((prev) => !prev)}
              />
            </>
          }
        />

        {voiceDrawerOpen && (
          <div className="mgs-subdrawer" data-testid="mgs-voice-picker">
            <SettingsRow
              title="Select voice"
              control={
                <SettingsSelect
                  ariaLabel="Gemini Live voice"
                  value={voiceMode.voice}
                  options={AVAILABLE_VOICES.map((v) => ({ value: v, label: v }))}
                  onChange={(voice) =>
                    void onUpdateSettings({
                      voiceMode: { ...voiceMode, voice },
                    })
                  }
                />
              }
            />
          </div>
        )}

        <SettingsRow
          title="Microphone"
          description="Input device for voice mode and dictation."
          htmlFor="mgs-voice-mic"
          control={
            <SettingsSelect
              id="mgs-voice-mic"
              ariaLabel="Microphone"
              value={
                micDevices.some((m) => m.value === voiceMode.microphoneId)
                  ? voiceMode.microphoneId
                  : 'default'
              }
              options={micDevices}
              onChange={(microphoneId) =>
                void onUpdateSettings({
                  voiceMode: { ...voiceMode, microphoneId },
                })
              }
            />
          }
        />

        <SettingsRow
          title="Volume"
          description={`How loud ${APP_NAME}'s voice is.`}
          htmlFor="mgs-voice-volume"
          control={
            <SettingsSlider
              id="mgs-voice-volume"
              ariaLabel="Voice mode volume"
              value={voiceMode.volume}
              onChange={(volume) =>
                void onUpdateSettings({
                  voiceMode: { ...voiceMode, volume },
                })
              }
            />
          }
        />
      </SettingsGroup>
    </div>
  );
}
