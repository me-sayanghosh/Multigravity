import { useEffect, useState } from 'react';
import Editor from '@monaco-editor/react';
import { ArrowLeft, Code2, FileText, Lock, Save, X } from 'lucide-react';
import { inferMonacoLanguage } from '../lib/monacoLanguage';

export interface WorkspaceFileEntry {
  id: string;
  rootFolderPath: string;
  relativePath: string;
  readOnly: boolean;
}

export interface OpenEditorTab {
  fileId: string;
  relativePath: string;
  rootFolderPath: string;
  content: string;
  savedContent: string;
  readOnly: boolean;
}

interface WorkspaceCodeEditorProps {
  taskTitle: string;
  files: WorkspaceFileEntry[];
  tabs: OpenEditorTab[];
  activeFileId: string | null;
  saving?: boolean;
  onBack: () => void;
  onSelectFile: (file: WorkspaceFileEntry) => Promise<void> | void;
  onSelectTab: (fileId: string) => void;
  onCloseTab: (fileId: string) => void;
  onChangeContent: (fileId: string, content: string) => void;
  onSaveFile: (fileId: string) => Promise<void> | void;
}

export function WorkspaceCodeEditor({
  taskTitle,
  files,
  tabs,
  activeFileId,
  saving = false,
  onBack,
  onSelectFile,
  onSelectTab,
  onCloseTab,
  onChangeContent,
  onSaveFile,
}: WorkspaceCodeEditorProps) {
  const [monacoReady, setMonacoReady] = useState(false);

  useEffect(() => {
    let active = true;
    void import('../lib/monacoSetup')
      .then((mod) => {
        mod.initMonaco();
        if (active) setMonacoReady(true);
      })
      .catch(() => {
        // Fallback pre block remains visible
      });
    return () => {
      active = false;
    };
  }, []);

  const activeTab = tabs.find((t) => t.fileId === activeFileId) ?? tabs[0] ?? null;
  const activeDirty = activeTab ? activeTab.content !== activeTab.savedContent : false;
  const language = activeTab ? inferMonacoLanguage(activeTab.relativePath) : 'plaintext';

  return (
    <section className="mg-diff-view" aria-label="Embedded code editor">
      <div className="mg-task-header">
        <div className="mg-task-header-left">
          <button type="button" className="mg-btn" onClick={onBack}>
            <ArrowLeft size={14} aria-hidden="true" />
            <span>Back to Task</span>
          </button>
          <h1 className="mg-task-title">
            <Code2
              size={16}
              aria-hidden="true"
              style={{ verticalAlign: 'middle', marginRight: 6 }}
            />
            Code Editor: {taskTitle}
          </h1>
          {activeTab?.readOnly && (
            <span className="mg-badge mg-badge--warning" role="status">
              <Lock size={12} aria-hidden="true" />
              <span>Read-Only Folder</span>
            </span>
          )}
        </div>
        <div className="mg-task-header-right">
          {activeTab && (
            <>
              <span className="mg-badge mg-badge--neutral">{language}</span>
              <button
                type="button"
                className="mg-btn mg-btn--primary"
                disabled={activeTab.readOnly || !activeDirty || saving}
                onClick={() => void onSaveFile(activeTab.fileId)}
              >
                <Save size={14} aria-hidden="true" />
                <span>{saving ? 'Saving...' : 'Save'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      <div className="mg-diff-layout">
        <aside className="mg-diff-files" aria-label="Workspace files">
          {files.length === 0 ? (
            <div className="mg-rail-empty">No files indexed in attached task folders.</div>
          ) : (
            files.map((f) => {
              const selected = activeTab?.fileId === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-current={selected ? 'true' : undefined}
                  className={`mg-diff-file-btn ${selected ? 'mg-diff-file-btn--active' : ''}`}
                  onClick={() => void onSelectFile(f)}
                >
                  <span
                    className="mg-diff-file-path"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                  >
                    {f.readOnly ? (
                      <Lock size={11} aria-hidden="true" />
                    ) : (
                      <FileText size={11} aria-hidden="true" />
                    )}
                    <span>{f.relativePath}</span>
                  </span>
                  <span className="mg-diff-stats">
                    {f.readOnly ? 'read-only reference' : 'editable worktree'}
                  </span>
                </button>
              );
            })
          )}
        </aside>

        <div className="mg-diff-pane" role="region" aria-label="Code editor pane">
          {tabs.length > 0 && (
            <div className="mg-editor-tabs" role="tablist" aria-label="Open editor tabs">
              {tabs.map((tab) => {
                const isSelected = activeTab?.fileId === tab.fileId;
                const dirty = tab.content !== tab.savedContent;
                return (
                  <div
                    key={tab.fileId}
                    className={`mg-editor-tab ${isSelected ? 'mg-editor-tab--active' : ''}`}
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      className="mg-editor-tab-btn"
                      onClick={() => onSelectTab(tab.fileId)}
                    >
                      {tab.readOnly && <Lock size={11} aria-hidden="true" />}
                      <span>
                        {tab.relativePath}
                        {dirty ? ' *' : ''}
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Close ${tab.relativePath}`}
                      className="mg-editor-tab-close"
                      onClick={() => onCloseTab(tab.fileId)}
                    >
                      <X size={11} aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {!activeTab ? (
            <div className="mg-rail-empty">
              Select a file from the workspace tree to view or edit.
            </div>
          ) : (
            (() => {
              const fallback = (
                <pre
                  className="mg-code"
                  style={{ margin: 0, flex: 1, overflow: 'auto', borderRadius: 0 }}
                >
                  {activeTab.content}
                </pre>
              );

              if (!monacoReady) return fallback;

              return (
                <div
                  className="mg-diff-monaco"
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
                      e.preventDefault();
                      if (!activeTab.readOnly && activeDirty && !saving) {
                        void onSaveFile(activeTab.fileId);
                      }
                    }
                  }}
                >
                  <Editor
                    height="100%"
                    path={activeTab.fileId}
                    language={language}
                    value={activeTab.content}
                    theme="vs-dark"
                    loading={fallback}
                    onChange={(val) => onChangeContent(activeTab.fileId, val ?? '')}
                    options={{
                      readOnly: activeTab.readOnly,
                      minimap: { enabled: false },
                      scrollBeyondLastLine: false,
                      automaticLayout: true,
                      fontSize: 12,
                    }}
                  />
                </div>
              );
            })()
          )}
        </div>
      </div>
    </section>
  );
}
