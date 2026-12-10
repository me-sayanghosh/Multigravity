import { useState, type FormEvent } from 'react';
import { ArrowRight, Plus, Sparkles } from 'lucide-react';
import {
  DEFAULT_MODEL_ID,
  type EffortLevel,
  type LocalPermissionMode,
  type ModelDescriptor,
} from '@multigravity/shared';
import { AntigravityWelcomeStage } from './AntigravityWelcomeStage';
import { LocalPermissionsPicker } from './LocalPermissionsPicker';
import { ModelAndEffortPicker } from './ModelAndEffortPicker';
import { VoiceDictationButton } from './VoiceDictationButton';
import { WorktreeModePicker, type WorkspaceExecutionMode } from './WorktreeModePicker';

interface AntigravityAppStartupProps {
  models?: ModelDescriptor[];
  defaultPermissionMode?: LocalPermissionMode;
  onAddAccount: () => void;
  onUpdatePermissionMode?: (mode: LocalPermissionMode) => Promise<void> | void;
  onOpenExternalUrl?: (url: string) => Promise<void> | void;
}

export function AntigravityAppStartup({
  models = [],
  defaultPermissionMode = 'default',
  onAddAccount,
  onUpdatePermissionMode,
  onOpenExternalUrl,
}: AntigravityAppStartupProps) {
  const [draft, setDraft] = useState('');
  const [selectedModel, setSelectedModel] = useState(DEFAULT_MODEL_ID);
  const [selectedEffort, setSelectedEffort] = useState<EffortLevel>('medium');
  const [permissionMode, setPermissionMode] = useState<LocalPermissionMode>(defaultPermissionMode);
  const [executionMode, setExecutionMode] = useState<WorkspaceExecutionMode>('worktree');
  const [signInPromptVisible, setSignInPromptVisible] = useState(false);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) {
      onAddAccount();
      return;
    }
    setSignInPromptVisible(true);
  };

  return (
    <section
      className="mg-task-view mg-task-view--centered"
      data-testid="antigravity-app-startup"
      aria-label="Antigravity Workspace"
    >
      <div className="mg-ag-centered-stage">
        <AntigravityWelcomeStage
          account={null}
          draftFolders={[]}
          onPickFolders={onAddAccount}
          onAddAccount={onAddAccount}
        />

        <div className="mg-composer-dock">
          {signInPromptVisible && (
            <div className="mg-ag-onboarding-banner" role="status">
              <div className="mg-ag-onboarding-copy">
                <Sparkles size={14} aria-hidden="true" />
                <span>Connect a Google AI Pro account to run this agent task.</span>
              </div>
              <button type="button" className="mg-btn mg-btn--primary" onClick={onAddAccount}>
                <span>Sign In &amp; Continue</span>
              </button>
            </div>
          )}

          <form className="mg-composer" onSubmit={handleSubmit}>
            <textarea
              aria-label="Prompt input"
              className="mg-textarea"
              rows={2}
              placeholder="Ask anything, @ to mention, / for actions"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  if (!draft.trim()) onAddAccount();
                  else setSignInPromptVisible(true);
                }
              }}
            />
            <div className="mg-composer-bottom">
              <div className="mg-composer-controls">
                <button
                  type="button"
                  className="mg-composer-icon-btn"
                  aria-label="Add attachments or context"
                  onClick={onAddAccount}
                >
                  <Plus size={15} aria-hidden="true" />
                </button>
                <ModelAndEffortPicker
                  models={models}
                  selectedModelId={selectedModel}
                  selectedEffort={selectedEffort}
                  onOpenExternalUrl={onOpenExternalUrl}
                  onChange={(modelId, effort) => {
                    setSelectedModel(modelId);
                    setSelectedEffort(effort);
                  }}
                />
              </div>
              <div className="mg-composer-actions">
                <LocalPermissionsPicker
                  mode={permissionMode}
                  onChange={(nextMode) => {
                    setPermissionMode(nextMode);
                    void onUpdatePermissionMode?.(nextMode);
                  }}
                />
                <VoiceDictationButton
                  onTranscript={(spoken) =>
                    setDraft((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken))
                  }
                />
                <button
                  type="submit"
                  aria-label="Send"
                  className={`mg-send-circle ${draft.trim() ? 'mg-send-circle--ready' : ''}`}
                >
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
              </div>
            </div>
          </form>

          <WorktreeModePicker
            mode={executionMode}
            branchName="main"
            onChangeMode={setExecutionMode}
          />
        </div>
      </div>
    </section>
  );
}
