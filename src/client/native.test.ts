import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

it.each([
  ['ios', true, true],
  ['android', true, false],
  ['web', false, false],
  [undefined, false, false], // Electron
] as const)('uses screen-half controls on native phones (%s)', async (platform, mobile, ios) => {
  vi.stubEnv('VITE_NATIVE', '1');
  vi.stubGlobal('window', { Capacitor: platform && { getPlatform: () => platform } });
  const client = await import('./native.ts');
  expect(client.MOBILE).toBe(mobile);
  expect(client.IOS).toBe(ios);
});

it('does not switch a browser build to mobile controls', async () => {
  vi.stubEnv('VITE_NATIVE', '');
  vi.stubGlobal('window', { Capacitor: { getPlatform: () => 'ios' } });
  expect((await import('./native.ts')).MOBILE).toBe(false);
});

it('forwards iOS pulses, cancellations and track links to the native view', async () => {
  const postMessage = vi.fn().mockResolvedValue(undefined);
  vi.stubEnv('VITE_NATIVE', '1');
  vi.stubGlobal('window', {
    Capacitor: { getPlatform: () => 'ios' },
    webkit: { messageHandlers: { megacars: { postMessage } } },
  });
  const { vibratePhone, copyLink } = await import('./native.ts');
  vibratePhone(75);
  vibratePhone([90, 40, 180]);
  vibratePhone(0);
  const link = 'https://megacars.yrsel.nu/?t=abc';
  await copyLink(link);
  expect(postMessage.mock.calls).toEqual([[[75]], [[90, 40, 180]], [[0]], [link]]);
  postMessage.mockRejectedValueOnce(new Error('Copy failed'));
  await expect(copyLink(link)).rejects.toThrow('Copy failed');
});

it('keeps browser vibration and clipboard on Android', async () => {
  const vibrate = vi.fn();
  const writeText = vi.fn();
  vi.stubEnv('VITE_NATIVE', '1');
  vi.stubGlobal('window', { Capacitor: { getPlatform: () => 'android' } });
  vi.stubGlobal('navigator', { vibrate, clipboard: { writeText } });
  const { vibratePhone, copyLink } = await import('./native.ts');
  vibratePhone([90, 40, 180]);
  await copyLink('https://example.org');
  expect(vibrate).toHaveBeenCalledWith([90, 40, 180]);
  expect(writeText).toHaveBeenCalledWith('https://example.org');
});
