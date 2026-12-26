import { api } from './api.js';

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function getPushEnvironment() {
  if (typeof window === 'undefined') {
    return { supported: false, isIOS: false, isStandalone: false, permission: 'default' };
  }
  const ua = window.navigator.userAgent || '';
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;
  const supported =
    'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const permission = 'Notification' in window ? Notification.permission : 'unsupported';
  return { supported, isIOS, isStandalone, permission };
}

export function detectDeviceLabel() {
  if (typeof window === 'undefined') return 'Device';
  const ua = window.navigator.userAgent || '';
  const { isIOS, isStandalone } = getPushEnvironment();
  if (/iPhone/.test(ua)) return isStandalone ? 'iPhone PWA' : 'iPhone Safari';
  if (/iPad/.test(ua) || (isIOS && !/iPhone/.test(ua))) {
    return isStandalone ? 'iPad PWA' : 'iPad Safari';
  }
  if (/Android/.test(ua)) return isStandalone ? 'Android PWA' : 'Android Browser';
  if (/Mac/.test(ua)) {
    return /Safari/.test(ua) && !/Chrome/.test(ua) ? 'Mac Safari' : 'Mac Browser';
  }
  if (/Windows/.test(ua)) return 'Windows Browser';
  return 'Browser';
}

export async function getCurrentSubscription() {
  const { supported } = getPushEnvironment();
  if (!supported) return null;
  try {
    const reg = await navigator.serviceWorker.ready;
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function subscribeThisDevice({ member = 'primary', deviceLabel } = {}) {
  const env = getPushEnvironment();
  if (!env.supported) {
    throw new Error('This browser does not support Web Push notifications.');
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error(
      permission === 'denied'
        ? 'Notifications are blocked in device Settings.'
        : 'Notification permission was not granted.'
    );
  }

  const { public_key: publicKey } = await api.getPushPublicKey();
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }

  const json = sub.toJSON();
  return api.subscribePush({
    member,
    device_label: deviceLabel || detectDeviceLabel(),
    endpoint: json.endpoint,
    keys: json.keys,
  });
}

export async function unsubscribeThisDevice(subscriptionId) {
  try {
    const sub = await getCurrentSubscription();
    if (sub) await sub.unsubscribe();
  } catch {
    // still clean server row
  }
  if (subscriptionId) {
    await api.deletePushSubscription(subscriptionId);
  }
}
