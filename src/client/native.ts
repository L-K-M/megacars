import type { CapacitorGlobal } from '@capacitor/core';

/** Native builds skip the service worker and browser update check. */
export const NATIVE = import.meta.env.VITE_NATIVE === '1';

const platform = NATIVE && (window as Window & { Capacitor?: CapacitorGlobal }).Capacitor?.getPlatform();
export const IOS = platform === 'ios';
export const MOBILE = IOS || platform === 'android';

interface GameFeedback {
  postMessage(value: number[] | string): Promise<void>;
}

const feedback = IOS ? (window as Window & {
  webkit?: { messageHandlers?: { megacars?: GameFeedback } };
}).webkit?.messageHandlers?.megacars : undefined;

export function vibratePhone(pattern: number | number[]): void {
  if (feedback) void feedback.postMessage(Array.isArray(pattern) ? pattern : [pattern]).catch(() => {});
  else navigator.vibrate?.(pattern);
}

export async function copyLink(link: string): Promise<void> {
  if (feedback) return feedback.postMessage(link);
  await navigator.clipboard.writeText(link);
}
