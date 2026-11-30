import { useRouter } from 'expo-router';
import { useEffect } from 'react';

import { notificationStore } from '@/lib/notifications';
import { notifications, registerForPush } from '@/lib/push';
import { useSession } from '@/lib/session';

// Notifications already opened, so the one that started the app isn't opened again when this remounts.
const opened = new Set<string>();

/**
 * Mounted while someone is signed in: registers this phone for push, and when a push notification is tapped (with the
 * app open, in the background, or closed) opens the order it is about, in the part of the app this person is using (as the notifications list does). Does nothing in Expo Go (see lib/push.ts).
 */
export default function PushTaps() {
  const router = useRouter();
  const { user, guest } = useSession();
  // A guest has no account to push to.
  const userId = guest ? undefined : user?.id;

  useEffect(() => {
    if (userId) void registerForPush();
  }, [userId]);

  useEffect(() => {
    const N = notifications();
    if (!N || !userId) return;
    const open = (response: { notification: { request: { identifier: string; content: { data?: Record<string, unknown> } } } }) => {
      const { identifier, content } = response.notification.request;
      if (opened.has(identifier)) return;
      opened.add(identifier);
      const data = content.data ?? {};
      if (typeof data.notification_id === 'string') void notificationStore.markRead(data.notification_id);
      const orderId = typeof data.order_id === 'string' ? data.order_id : null;
    if (!orderId) return router.push('/notifications');
    const role = user?.role;
    if (role === 'rider') router.push('/rider');
    else if (role === 'agent') router.push(`/agent/orders/${orderId}`);
    else router.push(`/customer/orders/${orderId}`);
    };
    const last = N.getLastNotificationResponse();
    if (last) open(last);
    const sub = N.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [userId, user?.role, router]);

  return null;
}
