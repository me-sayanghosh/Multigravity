import type { TaskExportOptions } from '@multigravity/shared';
import { redactSecrets } from '../engine/profile-manager.js';
import type { AppCore } from './app-core.js';

interface BuiltTaskExport {
  format: 'json' | 'markdown';
  suggestedFilename: string;
  content: string;
}

function sanitizeMessageMetadata(
  metadata: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  if (!metadata || !Array.isArray(metadata['attachments'])) {
    return metadata;
  }
  return {
    ...metadata,
    attachments: (metadata['attachments'] as Array<Record<string, unknown>>).map((att) => {
      const rest = { ...att };
      delete rest['dataBase64'];
      return {
        ...rest,
        ...(typeof rest['filePath'] === 'string'
          ? { filePath: redactSecrets(rest['filePath']) }
          : {}),
      };
    }),
  };
}

function sanitizeFilenameSlug(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'task'
  );
}

export function buildTaskExportBundle(
  core: AppCore,
  taskId: string,
  options: TaskExportOptions
): BuiltTaskExport {
  const task = core.tasks.getById(taskId);
  if (!task) {
    throw new Error(`Task not found: ${taskId}`);
  }
  const account = core.accounts.getById(task.accountId);
  const messages = core.messages.listByTask(taskId).map((m) => ({
    ...m,
    content: redactSecrets(m.content),
    metadata: sanitizeMessageMetadata(m.metadata),
  }));
  const roots = core.workspaceRoots.listByTask(taskId).map((r) => ({
    folderPath: redactSecrets(r.folderPath),
    mode: r.mode,
    branchName: r.branchName,
  }));

  const includeDiff = options.includeDiff ?? true;
  const includeUsage = options.includeUsage ?? true;

  const rawChangeSet = includeDiff ? core.changeSets.getLatestByTask(taskId) : null;
  const changeSet = rawChangeSet
    ? {
        ...rawChangeSet,
        diff: redactSecrets(rawChangeSet.diff),
        reviewComment: rawChangeSet.reviewComment
          ? redactSecrets(rawChangeSet.reviewComment)
          : null,
      }
    : null;

  const usage = includeUsage ? core.tokenMeter.getTaskSnapshot(taskId) : null;

  const safeTitle = redactSecrets(task.title);
  const slug = sanitizeFilenameSlug(safeTitle);
  const ext = options.format === 'json' ? 'json' : 'md';
  const suggestedFilename = `multigravity-${slug}.${ext}`;

  if (options.format === 'json') {
    const payload = {
      exportedAt: new Date().toISOString(),
      accountLabel: account ? redactSecrets(account.label) : task.accountId,
      task: {
        ...task,
        title: safeTitle,
      },
      roots,
      messages,
      ...(includeUsage ? { usage } : {}),
      ...(includeDiff ? { changeSet } : {}),
    };
    return {
      format: 'json',
      suggestedFilename,
      content: JSON.stringify(payload, null, 2),
    };
  }

  const lines: string[] = [
    `# ${safeTitle}`,
    '',
    `- **Account:** ${account ? redactSecrets(account.label) : task.accountId}`,
    `- **State:** ${task.state}`,
    `- **Model:** ${task.model}`,
    `- **Effort:** ${task.effort}`,
    `- **Permissions:** ${task.permissionMode ?? 'default'}`,
    `- **Created:** ${new Date(task.createdAt).toISOString()}`,
    '',
  ];

  if (roots.length > 0) {
    lines.push('## Attached Folders', '');
    for (const r of roots) {
      lines.push(`- \`${r.folderPath}\` (${r.mode})`);
    }
    lines.push('');
  }

  lines.push('## Conversation History', '');
  for (const msg of messages) {
    lines.push(`### [${msg.role.toUpperCase()}] ${new Date(msg.timestamp).toISOString()}`, '');
    lines.push(msg.content, '');
  }

  if (includeUsage && usage) {
    lines.push(
      '## Usage Summary',
      '',
      `- **Tokens In:** ${usage.tokensIn}`,
      `- **Tokens Out:** ${usage.tokensOut}`,
      `- **Thinking Tokens:** ${usage.thinkingTokens}`,
      `- **Cache Read Tokens:** ${usage.cacheReadTokens}`,
      `- **Task Total Tokens:** ${usage.taskTotalTokens}`,
      ''
    );
  }

  if (includeDiff && changeSet) {
    lines.push(
      '## Diff Summary',
      '',
      `- **Review State:** ${changeSet.reviewState}`,
      `- **Files Changed:** ${changeSet.files.length}`,
      '',
      '```diff',
      changeSet.diff || '(empty diff)',
      '```',
      ''
    );
  }

  return {
    format: 'markdown',
    suggestedFilename,
    content: lines.join('\n'),
  };
}
