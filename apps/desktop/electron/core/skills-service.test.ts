import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MockEngineAdapter } from '../engine/mock-adapter.js';
import { AppCore } from './app-core.js';
import {
  parseGithubSkillUrl,
  parseSkillFrontmatter,
  SkillsService,
  type RepoCloner,
} from './skills-service.js';

function fakeRepo(files: Record<string, string>): RepoCloner {
  return async (_source, dest) => {
    for (const [rel, content] of Object.entries(files)) {
      const full = path.join(dest, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content);
    }
  };
}

const SKILL = (name: string, description: string) =>
  `---\nname: ${name}\ndescription: >-\n  ${description}\n---\n# ${name}\n`;

describe('GitHub skill links', () => {
  it('parses repo, tree and blob links and rejects other hosts', () => {
    expect(parseGithubSkillUrl('https://github.com/acme/skills')).toEqual({
      repoUrl: 'https://github.com/acme/skills.git',
      subPath: '',
    });
    expect(parseGithubSkillUrl('github.com/acme/skills.git').repoUrl).toBe(
      'https://github.com/acme/skills.git'
    );
    expect(parseGithubSkillUrl('https://github.com/acme/skills/tree/main/skills/lint')).toEqual({
      repoUrl: 'https://github.com/acme/skills.git',
      ref: 'main',
      subPath: 'skills/lint',
    });
    expect(
      parseGithubSkillUrl('https://github.com/acme/skills/blob/main/skills/lint/SKILL.md').subPath
    ).toBe('skills/lint');
    expect(() => parseGithubSkillUrl('https://gitlab.com/acme/skills')).toThrow(/github\.com/);
    expect(() => parseGithubSkillUrl('http://github.com/acme/skills')).toThrow();
    expect(() => parseGithubSkillUrl('https://github.com/acme')).toThrow(/owner\/repo/);
    expect(() => parseGithubSkillUrl('')).toThrow();
  });

  it('reads folded frontmatter descriptions', () => {
    expect(parseSkillFrontmatter(SKILL('lint', 'Runs the linter. Use often.'))).toEqual({
      name: 'lint',
      description: 'Runs the linter. Use often.',
    });
    expect(parseSkillFrontmatter('no frontmatter')).toEqual({});
  });
});

describe('SkillsService shared library', () => {
  it('installs every skill found in a repo, lists them, skips symlinks and removes them', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-skills-'));
    try {
      const svc = new SkillsService(
        dir,
        fakeRepo({
          'skills/lint/SKILL.md': SKILL('lint', 'Lint code'),
          'skills/lint/scripts/run.sh': 'echo hi',
          'skills/review/SKILL.md': SKILL('Review-PR', 'Review pull requests'),
          'README.md': 'ignore me',
        })
      );
      const installed = await svc.installFromGithub('https://github.com/acme/skills');
      expect(installed.map((s) => s.name).sort()).toEqual(['lint', 'review-pr']);
      expect(fs.existsSync(path.join(dir, 'skills', 'lint', 'scripts', 'run.sh'))).toBe(true);
      expect(svc.list().find((s) => s.name === 'lint')?.sourceUrl).toBe(
        'https://github.com/acme/skills'
      );

      // a manually dropped folder shows up as well, with no source
      fs.mkdirSync(path.join(dir, 'skills', 'manual'));
      fs.writeFileSync(
        path.join(dir, 'skills', 'manual', 'SKILL.md'),
        SKILL('manual', 'Hand made')
      );
      expect(svc.list().find((s) => s.name === 'manual')?.sourceUrl).toBeNull();

      svc.remove('lint');
      expect(svc.list().map((s) => s.name)).toEqual(['manual', 'review-pr']);
      expect(() => svc.remove('../etc')).toThrow(/Invalid/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('errors clearly when a link holds no skill', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-skills-'));
    try {
      const svc = new SkillsService(dir, fakeRepo({ 'README.md': 'nothing here' }));
      await expect(svc.installFromGithub('https://github.com/acme/empty')).rejects.toThrow(
        /No SKILL\.md/
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Skills are shared by every account', () => {
  it('points every existing and future account profile at the one shared library', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-skills-core-'));
    const core = new AppCore({ dataDir, adapter: new MockEngineAdapter() });
    try {
      const a = await core.addAccount('First');
      (core.skills as unknown as { clone: RepoCloner }).clone = fakeRepo({
        'SKILL.md': SKILL('shared-skill', 'Used everywhere'),
      });
      await core.installSkillFromGithub('https://github.com/acme/one-skill');
      const b = await core.addAccount('Second');

      for (const acc of [a, b]) {
        const cfg = JSON.parse(
          fs.readFileSync(path.join(acc.profileFolder, '.gemini', 'config', 'skills.json'), 'utf8')
        ) as { entries: Array<{ path: string }> };
        expect(cfg.entries[0]?.path).toBe(core.skills.skillsDir);
      }
      expect(core.listSkills().map((s) => s.name)).toEqual(['shared-skill']);
    } finally {
      await core.shutdown();
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
});
