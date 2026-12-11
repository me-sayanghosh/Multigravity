import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { X } from 'lucide-react';
import type {
  Account,
  AccountAuthMethod,
  AccountProject,
  AppSettings,
  EngineHealthStatus,
  ModelDescriptor,
  PairedDevice,
  RemoteBridgeStatus,
  RemotePairingPayload,
  Task,
  UpdateStatePayload,
} from '@multigravity/shared';
import { getNextTrapIndex, restoreFocusTarget } from '../ShortcutHelpModal';
import { ApplicationSection } from './ApplicationSection';
import { AppearanceSection } from './AppearanceSection';
import { BrowserSection } from './BrowserSection';
import { ConversationsSection } from './ConversationsSection';
import { FeedbackSection, SettingsAccountsSection } from './FeedbackAndAccountsSections';
import { GeneralSection } from './GeneralSection';
import { ModelsSection } from './ModelsSection';
import { NotificationsSection } from './NotificationsSection';
import { ProjectsSection } from './ProjectsSection';
import { ShortcutsSection } from './ShortcutsSection';
import { SETTINGS_CORE_NAV_ITEMS, SettingsSidebar, type SettingsTabId } from './SettingsSidebar';

export interface SettingsModalProps {
  open: boolean;
  initialTab?: SettingsTabId;
  onClose: () => void;
  settings: AppSettings;
  appVersion: string;
  accounts: Account[];
  activeAccount: Account | null;
  projects: AccountProject[];
  tasks: Task[];
  modelsByAccount: Record<string, ModelDescriptor[]>;
  engineHealth: EngineHealthStatus | null;
  updateState: UpdateStatePayload | null;
  pairedDevices: PairedDevice[];
  remoteStatus: RemoteBridgeStatus;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void> | void;
  onCheckForUpdates: () => Promise<void> | void;
  onDownloadUpdate: () => Promise<void> | void;
  onInstallUpdate: () => Promise<void> | void;
  onExportDiagnostics: () => Promise<string | null> | void;
  onOpenNotificationPreferences?: () => Promise<void> | void;
  onOpenExternalUrl?: (url: string) => Promise<void> | void;
  onCreatePairing: (relayUrl?: string) => Promise<RemotePairingPayload>;
  onConnectRelay: (relayUrl: string) => Promise<void> | void;
  onDisconnectRelay: () => Promise<void> | void;
  onStartDirectRemote: (bindHost: string) => Promise<void> | void;
  onStopDirectRemote: () => Promise<void> | void;
  onRenamePairedDevice: (deviceId: string, label: string) => Promise<void> | void;
  onUpdatePairedDeviceTtl: (deviceId: string, sessionTtlMs: number) => Promise<void> | void;
  onRevokePairedDevice: (deviceId: string) => Promise<void> | void;
  onAddAccount: (label?: string, authMethod?: AccountAuthMethod) => Promise<void>;
  onRenameAccount: (accountId: string, label: string) => Promise<void>;
  onReauthAccount: (accountId: string) => Promise<void>;
  onRemoveAccount: (accountId: string) => Promise<void>;
  onRefreshModels: (accountId: string) => Promise<void>;
  onConnectProjectFolder: (accountId: string) => Promise<void>;
  onDisconnectProjectFolder: (accountId: string, folderPath: string) => Promise<void>;
  onSelectConversation: (accountId: string, taskId: string) => void;
}

export function SettingsModal(props: SettingsModalProps) {
  const { open, initialTab = 'general', onClose, projects, activeAccount } = props;
  const [activeTab, setActiveTab] = useState<SettingsTabId>(initialTab);
  const [selectedProjectPath, setSelectedProjectPath] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setSearchQuery('');
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();

    return () => {
      restoreFocusTarget(previousFocusRef.current);
      previousFocusRef.current = null;
    };
  }, [open]);

  if (!open) return null;

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const matchingCoreItems = normalizedSearch
    ? SETTINGS_CORE_NAV_ITEMS.filter(
        (item) =>
          item.label.toLowerCase().includes(normalizedSearch) ||
          item.keywords.some((kw) => kw.includes(normalizedSearch))
      )
    : [];

  const handleSearchChange = (q: string) => {
    setSearchQuery(q);
    const norm = q.trim().toLowerCase();
    if (!norm) return;
    const match = SETTINGS_CORE_NAV_ITEMS.find(
      (item) =>
        item.label.toLowerCase().includes(norm) || item.keywords.some((kw) => kw.includes(norm))
    );
    if (match) {
      setActiveTab(match.id);
    }
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }

    if (event.key === 'Tab' && dialogRef.current) {
      const focusables = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      );
      if (focusables.length === 0) return;
      const curIdx = focusables.indexOf(document.activeElement as HTMLElement);
      const nextIdx = getNextTrapIndex(curIdx, focusables.length, event.shiftKey);
      if (nextIdx >= 0) {
        event.preventDefault();
        focusables[nextIdx]?.focus();
      }
    }
  };

  return (
    <div
      className="mgs-backdrop"
      data-testid="settings-modal-backdrop"
      role="presentation"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        className="mgs-dialog"
        data-testid="settings-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <SettingsSidebar
          activeTab={activeTab}
          selectedProjectPath={selectedProjectPath}
          searchQuery={searchQuery}
          onSearchChange={handleSearchChange}
          onSelectTab={(tab, projectPath) => {
            setActiveTab(tab);
            setSelectedProjectPath(projectPath ?? null);
          }}
          projects={projects}
          activeAccount={activeAccount}
        />

        <div className="mgs-main">
          <button
            ref={closeButtonRef}
            type="button"
            className="mgs-close-btn"
            aria-label="Close settings"
            onClick={onClose}
          >
            <X size={16} aria-hidden="true" />
          </button>

          <div className="mgs-content" role="tabpanel">
            {normalizedSearch && matchingCoreItems.length > 1 && (
              <div
                className="mgs-subdrawer"
                style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' }}
                aria-label="Matching settings sections"
              >
                <span className="mgs-row-desc">Matches across sections:</span>
                {matchingCoreItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`mgs-kbd-chip ${activeTab === item.id ? 'mgs-kbd-chip--recording' : ''}`}
                    onClick={() => setActiveTab(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
            {activeTab === 'general' ? (
              <GeneralSection
                settings={props.settings}
                onUpdateSettings={props.onUpdateSettings}
                onOpenShortcuts={() => setActiveTab('shortcuts')}
              />
            ) : activeTab === 'application' ? (
              <ApplicationSection
                settings={props.settings}
                appVersion={props.appVersion}
                engineHealth={props.engineHealth}
                updateState={props.updateState}
                pairedDevices={props.pairedDevices}
                remoteStatus={props.remoteStatus}
                onUpdateSettings={props.onUpdateSettings}
                onOpenNotificationPreferences={props.onOpenNotificationPreferences}
                onCheckForUpdates={props.onCheckForUpdates}
                onDownloadUpdate={props.onDownloadUpdate}
                onInstallUpdate={props.onInstallUpdate}
                onExportDiagnostics={props.onExportDiagnostics}
                onCreatePairing={props.onCreatePairing}
                onConnectRelay={props.onConnectRelay}
                onDisconnectRelay={props.onDisconnectRelay}
                onStartDirectRemote={props.onStartDirectRemote}
                onStopDirectRemote={props.onStopDirectRemote}
                onRenamePairedDevice={props.onRenamePairedDevice}
                onUpdatePairedDeviceTtl={props.onUpdatePairedDeviceTtl}
                onRevokePairedDevice={props.onRevokePairedDevice}
                onOpenAccounts={() => setActiveTab('accounts')}
              />
            ) : activeTab === 'appearance' ? (
              <AppearanceSection
                settings={props.settings}
                onUpdateSettings={props.onUpdateSettings}
              />
            ) : activeTab === 'shortcuts' ? (
              <ShortcutsSection
                settings={props.settings}
                onUpdateSettings={props.onUpdateSettings}
              />
            ) : activeTab === 'notifications' ? (
              <NotificationsSection
                settings={props.settings}
                onUpdateSettings={props.onUpdateSettings}
              />
            ) : activeTab === 'models' ? (
              <ModelsSection
                accounts={props.accounts}
                activeAccount={props.activeAccount}
                modelsByAccount={props.modelsByAccount}
                onRefreshModels={props.onRefreshModels}
              />
            ) : activeTab === 'browser' ? (
              <BrowserSection settings={props.settings} onUpdateSettings={props.onUpdateSettings} />
            ) : activeTab === 'projects' ? (
              <ProjectsSection
                selectedProjectPath={selectedProjectPath}
                projects={props.projects}
                accounts={props.accounts}
                activeAccount={props.activeAccount}
                settings={props.settings}
                onUpdateSettings={props.onUpdateSettings}
                onConnectProjectFolder={props.onConnectProjectFolder}
                onDisconnectProjectFolder={props.onDisconnectProjectFolder}
              />
            ) : activeTab === 'conversations' ? (
              <ConversationsSection
                tasks={props.tasks}
                accounts={props.accounts}
                onSelectConversation={props.onSelectConversation}
              />
            ) : activeTab === 'feedback' ? (
              <FeedbackSection
                appVersion={props.appVersion}
                onExportDiagnostics={props.onExportDiagnostics}
                onOpenExternalUrl={props.onOpenExternalUrl}
              />
            ) : (
              <SettingsAccountsSection
                accounts={props.accounts}
                engineHealth={props.engineHealth}
                settings={props.settings}
                onAddAccount={props.onAddAccount}
                onRenameAccount={props.onRenameAccount}
                onReauthAccount={props.onReauthAccount}
                onRemoveAccount={props.onRemoveAccount}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
