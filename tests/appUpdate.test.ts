import { describe, expect, it } from 'vitest';
import { isUpdateAvailable } from '../src/appUpdate';

describe('isUpdateAvailable (APK Self-Update)', () => {
  it('Update nur wenn Server-versionCode hoeher', () => {
    expect(isUpdateAvailable(3, 2)).toBe(true);
    expect(isUpdateAvailable(2, 2)).toBe(false);
    expect(isUpdateAvailable(1, 2)).toBe(false);
  });
});
