import {
  getFolderDisplayName,
  type Account,
  type AccountProject,
  type AppSettings,
} from '@multigravity/shared';
import {
  SettingsActionButton,
  SettingsGroup,
  SettingsRow,
  SettingsSectionHeader,
  SettingsToggle,
} from './SettingsControls';

export interface ProjectsSectionProps {
  selectedProjectPath: string | null;
  projects: AccountProject[];
  accounts: Account[];
  activeAccount: Account | null;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void> | void;
  onConnectProjectFolder: (accountId: string) => Promise<void>;
  onDisconnectProjectFolder: (accountId: string, folderPath: string) => Promise<void>;
}

export function ProjectsSection({
  selectedProjectPath,
  projects,
  accounts,
  activeAccount,
  settings,
  onUpdateSettings,
  onConnectProjectFolder,
  onDisconnectProjectFolder,
}: ProjectsSectionProps) {
  const trustedSet = new Set(settings.trustedFolders ?? []);
  const accountLabelById = new Map(accounts.map((a) => [a.id, a.label]));

  const scopedProjects = selectedProjectPath
    ? projects.filter((p) => p.folderPath === selectedProjectPath)
    : projects;

  const uniquePaths = Array.from(new Set(scopedProjects.map((p) => p.folderPath)));

  const toggleTrusted = (folderPath: string, trusted: boolean) => {
    const next = trusted
      ? Array.from(new Set([...(settings.trustedFolders ?? []), folderPath]))
      : (settings.trustedFolders ?? []).filter((f) => f !== folderPath);
    void onUpdateSettings({ trustedFolders: next });
  };

  return (
    <div className="mgs-section-stack" data-testid="settings-section-projects">
      <SettingsSectionHeader
        title={selectedProjectPath ? getFolderDisplayName(selectedProjectPath) : 'Projects'}
        subtitle={
          selectedProjectPath ?? 'Manage connected workspace folders and trust preferences.'
        }
      />

      {uniquePaths.length === 0 ? (
        <SettingsGroup title="Connected Workspaces">
          <SettingsRow
            title="No connected project folders"
            description="Connect a local folder so agents can read and edit code within an isolated worktree."
            control={
              activeAccount ? (
                <SettingsActionButton
                  label="Connect Folder"
                  onClick={() => void onConnectProjectFolder(activeAccount.id)}
                />
              ) : null
            }
          />
        </SettingsGroup>
      ) : (
        uniquePaths.map((folderPath) => {
          const folderEntries = scopedProjects.filter((p) => p.folderPath === folderPath);
          const isTrusted = trustedSet.has(folderPath);
          return (
            <SettingsGroup key={folderPath} title={getFolderDisplayName(folderPath)}>
              <SettingsRow title="Folder path" description={folderPath} control={null} />
              <SettingsRow
                title="Trusted workspace"
                description="Skip folder trust confirmation prompts for this workspace."
                control={
                  <SettingsToggle
                    checked={isTrusted}
                    ariaLabel={`Trust ${getFolderDisplayName(folderPath)}`}
                    onChange={(next) => toggleTrusted(folderPath, next)}
                  />
                }
              />
              {folderEntries.map((entry) => (
                <SettingsRow
                  key={entry.id}
                  title={`Connected to ${accountLabelById.get(entry.accountId) ?? entry.accountId}`}
                  description={`Default mode: ${entry.defaultMode === 'read_only' ? 'Read-only' : 'Editable'}`}
                  control={
                    <SettingsActionButton
                      label="Disconnect"
                      onClick={() => void onDisconnectProjectFolder(entry.accountId, folderPath)}
                    />
                  }
                />
              ))}
            </SettingsGroup>
          );
        })
      )}
    </div>
  );
}
