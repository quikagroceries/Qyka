package expo.modules.qykacalls

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import expo.modules.notifications.notifications.model.Notification
import expo.modules.notifications.notifications.model.NotificationBehaviorRecord
import expo.modules.notifications.service.NotificationsService
import expo.modules.notifications.service.delegates.ExpoPresentationDelegate
import expo.modules.notifications.service.interfaces.PresentationDelegate

/** expo-notifications' receiver, showing notifications through [CallPresentationDelegate]. */
class CallNotificationsService : NotificationsService() {
  override fun getPresentationDelegate(context: Context): PresentationDelegate = CallPresentationDelegate(context)
}

/**
 * Builds every notification exactly as expo-notifications does. An incoming call (sent with the "call" category) also
 * gets a full-screen intent: on a locked or idle phone Android opens the app over the lock screen, the way a phone
 * call does. Where Android doesn't allow that (Android 14+ without the permission), it stays a ringing notification.
 */
class CallPresentationDelegate(context: Context) : ExpoPresentationDelegate(context) {
  override suspend fun createNotification(
    notification: Notification,
    notificationBehavior: NotificationBehaviorRecord?
  ): android.app.Notification {
    val built = super.createNotification(notification, notificationBehavior)
    if (notification.notificationRequest.content.categoryId != CALL_CATEGORY) return built
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return built
    launch.putExtra(LockScreen.EXTRA_INCOMING_CALL, true)
    launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    built.fullScreenIntent = PendingIntent.getActivity(
      context,
      FULL_SCREEN_REQUEST,
      launch,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    built.category = android.app.Notification.CATEGORY_CALL
    return built
  }

  companion object {
    const val CALL_CATEGORY = "call"
    private const val FULL_SCREEN_REQUEST = 7301
  }
}
