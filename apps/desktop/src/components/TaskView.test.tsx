import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Account, Message, Task } from '@multigravity/shared';
import { shouldSubmitComposerKey, TaskView } from './TaskView';

describe('TaskView', () => {
  it('renders streaming chat messages, model metadata, stop control, and prompt composer', () => {
    const account: Account = {
      id: 'acc-1',
      label: 'Work Pro',
      profileFolder: '/tmp/p1',
      status: 'running',
      createdAt: 1,
      updatedAt: 1,
    };

    const task: Task = {
      id: 'task-1',
      accountId: 'acc-1',
      title: 'Fix auth',
      state: 'running',
      model: 'gemini-4-hydrogen',
      effort: 'medium',
      conversationId: null,
      createdAt: 1,
      finishedAt: null,
    };

    const messages: Message[] = [
      { id: 'm1', taskId: 'task-1', role: 'user', content: 'Check auth.ts', timestamp: 1 },
      {
        id: 'm2',
        taskId: 'task-1',
        role: 'assistant',
        content: 'Reading auth.ts...',
        timestamp: 2,
      },
    ];

    const html = renderToStaticMarkup(
      <TaskView
        account={account}
        tasks={[task]}
        activeTaskId="task-1"
        messages={messages}
        draftAttachments={[
          {
            id: 'file-1',
            name: 'auth.ts',
            filePath: '/tmp/p1/auth.ts',
            mimeType: 'text/plain',
            size: 512,
            kind: 'text',
          },
        ]}
        onPickFiles={() => {}}
        onCreateAndSend={() => {}}
        onSendPrompt={() => {}}
        onStopTask={() => {}}
      />
    );

    expect(html).toContain('Check auth.ts');
    expect(html).toContain('Reading auth.ts...');
    expect(html).toContain('Stop');
    expect(html).not.toContain('mg-task-header');
    expect(html).not.toContain('Export MD');
    expect(html).not.toContain('Export JSON');
    expect(html).toContain('auth.ts');
    expect(html).toContain('aria-label="Add attachments or context"');
    expect(html).toContain('aria-label="Model and thinking effort"');
    expect(html).toContain('aria-label="Local permissions: Default"');
    expect(html).toContain('aria-label="Voice input"');
    expect(html).not.toContain(
      'aria-label="Model and thinking effort" aria-haspopup="menu" aria-expanded="false" disabled=""'
    );

    const draftHtml = renderToStaticMarkup(
      <TaskView
        account={account}
        tasks={[task]}
        activeTaskId={null}
        messages={[]}
        draftFolders={[
          {
            folderPath: '/Users/sayan/Desktop/portfolio-2.0',
            mode: 'editable',
            ignorePatterns: ['node_modules'],
          },
        ]}
        onCreateAndSend={() => {}}
        onSendPrompt={() => {}}
        onStopTask={() => {}}
      />
    );
    expect(draftHtml).toContain('Ask about portfolio-2.0 on Work Pro');
    expect(draftHtml).toContain('mg-task-view--centered');
    expect(draftHtml).toContain('Execution target: New Worktree');
  });

  it('respects sendMessageKey (enter vs cmd_enter) helper in prompt composer', () => {
    expect(
      shouldSubmitComposerKey(
        { key: 'Enter', shiftKey: false, metaKey: false, ctrlKey: false },
        'enter'
      )
    ).toBe(true);
    expect(
      shouldSubmitComposerKey(
        { key: 'Enter', shiftKey: true, metaKey: false, ctrlKey: false },
        'enter'
      )
    ).toBe(false);
    expect(
      shouldSubmitComposerKey(
        { key: 'Enter', shiftKey: false, metaKey: false, ctrlKey: false },
        'cmd_enter'
      )
    ).toBe(false);
    expect(
      shouldSubmitComposerKey(
        { key: 'Enter', shiftKey: false, metaKey: true, ctrlKey: false },
        'cmd_enter'
      )
    ).toBe(true);
    expect(
      shouldSubmitComposerKey(
        { key: 'Enter', shiftKey: false, metaKey: false, ctrlKey: true },
        'cmd_enter'
      )
    ).toBe(true);
  });

  it('hides engineering WorktreeModePicker in Knowledge Work layout and shows Cmd+Enter tooltip', () => {
    const account: Account = {
      id: 'acc-1',
      label: 'Work Pro',
      profileFolder: '/tmp/p1',
      status: 'idle',
      createdAt: 1,
      updatedAt: 1,
    };

    const html = renderToStaticMarkup(
      <TaskView
        account={account}
        tasks={[]}
        activeTaskId={null}
        messages={[]}
        interfaceLayout="knowledge"
        sendMessageKey="cmd_enter"
        onCreateAndSend={() => {}}
        onSendPrompt={() => {}}
        onStopTask={() => {}}
      />
    );

    expect(html).not.toContain('Execution target:');
    expect(html).toContain('Send (Cmd+Enter)');
  });
});
