import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SkillsScreen } from './SkillsScreen';

describe('SkillsScreen', () => {
  it('renders the GitHub install form and shared-with-all-accounts guidance', () => {
    const html = renderToStaticMarkup(
      <SkillsScreen
        accountCount={3}
        loadSkills={async () => []}
        onInstall={async () => []}
        onRemove={async () => {}}
      />
    );
    expect(html).toContain('aria-label="Skills"');
    expect(html).toContain('every account you sign in with can use it');
    expect(html).toContain('aria-label="GitHub link to a skill"');
    expect(html).toContain('aria-label="Search skills"');
  });
});
