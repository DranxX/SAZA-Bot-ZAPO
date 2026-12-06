// Session platform gate. The device class is fixed at link time; changing the
// config after linking only affects the next re-pair.

export const CLIENT_WEB = 'web';
export const CLIENT_ANDROID = 'android';
export const CLIENT_SMB_ANDROID = 'smb_android';

export const RVO_HIDDEN_REPLY =
  'Fitur ini cuma aktif kalau session terdaftar sebagai Android. Session sekarang web-class — hapus session dan pair ulang dengan pairClient=android.';

let current: string = CLIENT_WEB;

export function setClientMode(value: unknown): string {
  if (value === CLIENT_ANDROID) current = CLIENT_ANDROID;
  else if (value === CLIENT_SMB_ANDROID) current = CLIENT_SMB_ANDROID;
  else current = CLIENT_WEB;
  return current;
}

export function getClientMode(): string {
  return current;
}

export function rvoAvailable(): boolean {
  return current !== CLIENT_WEB;
}

// Device identity forwarded to zapo's resolveWaDeviceIdentity. Android is a
// browser string there, not a DeviceProps enum, so the companion platform id
// falls back to OTHER_WEB_CLIENT ("9").
export function deviceIdentityOptions(): Record<string, string> {
  return current === CLIENT_WEB
    ? {}
    : { deviceBrowser: 'android', deviceOsDisplayName: 'Chrome', devicePlatform: '9' };
}
