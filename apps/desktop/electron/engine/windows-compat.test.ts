import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildIsolatedProfileEnv,
  getAgySpawnOptions,
  getCandidateAgyPaths,
  locateAgyBinary,
} from './agy-adapter.js';

describe('Windows packaging & cross-platform path compatibility (Step 066)', () => {
  it('resolves APPDATA/LOCALAPPDATA and .exe/.cmd candidates cleanly on win32', () => {
    const candidates = getCandidateAgyPaths('win32', 'C:\\Users\\Sayan', {
      LOCALAPPDATA: 'C:\\Users\\Sayan\\AppData\\Local',
      APPDATA: 'C:\\Users\\Sayan\\AppData\\Roaming',
      PATH: 'C:\\Tools; C:\\Windows\\System32 ',
    });

    expect(candidates).toContain('C:\\Users\\Sayan\\AppData\\Local\\agy\\bin\\agy.exe');
    expect(candidates).toContain('C:\\Users\\Sayan\\AppData\\Local\\agy\\bin\\agy.cmd');
    expect(candidates).toContain('C:\\Users\\Sayan\\AppData\\Roaming\\npm\\agy.cmd');
    expect(candidates).toContain('C:\\Tools\\agy.exe');
    expect(candidates).toContain('C:\\Tools\\agy.cmd');

    const picked = locateAgyBinary(
      candidates,
      (p) => p === 'C:\\Users\\Sayan\\AppData\\Roaming\\npm\\agy.cmd'
    );
    expect(picked).toBe('C:\\Users\\Sayan\\AppData\\Roaming\\npm\\agy.cmd');
  });

  it('sets shell=true only for .cmd/.bat shims on Windows and isolates USERPROFILE', () => {
    expect(getAgySpawnOptions('C:\\npm\\agy.cmd', 'win32')).toEqual({
      shell: true,
      windowsHide: true,
    });
    expect(getAgySpawnOptions('C:\\agy\\agy.exe', 'win32')).toEqual({
      shell: false,
      windowsHide: true,
    });
    expect(getAgySpawnOptions('/usr/local/bin/agy', 'darwin')).toEqual({
      shell: false,
      windowsHide: false,
    });

    const profilePath = 'C:\\Users\\Sayan\\AppData\\Roaming\\Multi-Gravity\\profiles\\acc1';
    const env = buildIsolatedProfileEnv(profilePath, { PATH: 'C:\\Windows' }, 'win32');
    expect(env['USERPROFILE']).toBe(profilePath);
    expect(env['HOME']).toBe(profilePath);
    expect(env['XDG_CONFIG_HOME']).toBe(`${profilePath}\\.config`);
    expect(env['XDG_DATA_HOME']).toBe(`${profilePath}\\.local\\share`);
  });

  it('keeps NSIS Windows packaging targets configured in electron-builder.yml', () => {
    const yml = fs.readFileSync(
      path.resolve(process.cwd(), 'apps/desktop/electron-builder.yml'),
      'utf8'
    );
    expect(yml).toContain('win:');
    expect(yml).toContain('target: nsis');
    expect(yml).toContain('x64');
    expect(yml).toContain('arm64');
  });
});
