package expo.modules.qykacalls

import android.app.Activity
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import expo.modules.core.interfaces.ReactActivityLifecycleListener
import java.lang.ref.WeakReference

/**
 * When an incoming call opens the app (its full-screen intent), the app shows over the lock screen and turns the screen
 * on, so the call can be answered without unlocking. Only until the call is over: the app then calls
 * [release] (QykaCalls.leaveLockScreen in JS), and a locked phone is locked again.
 */
object LockScreen : ReactActivityLifecycleListener {
  const val EXTRA_INCOMING_CALL = "qykaIncomingCall"

  private var activity: WeakReference<Activity>? = null

  override fun onCreate(activity: Activity, savedInstanceState: Bundle?) {
    this.activity = WeakReference(activity)
    if (activity.intent?.getBooleanExtra(EXTRA_INCOMING_CALL, false) == true) show(activity, true)
  }

  override fun onResume(activity: Activity) {
    this.activity = WeakReference(activity)
  }

  override fun onNewIntent(intent: Intent): Boolean {
    if (intent.getBooleanExtra(EXTRA_INCOMING_CALL, false)) activity?.get()?.let { show(it, true) }
    return false
  }

  fun release() {
    activity?.get()?.let { show(it, false) }
  }

  private fun show(activity: Activity, on: Boolean) {
    activity.runOnUiThread {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
        activity.setShowWhenLocked(on)
        activity.setTurnScreenOn(on)
      } else {
        @Suppress("DEPRECATION")
        val flags = WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
        if (on) activity.window.addFlags(flags) else activity.window.clearFlags(flags)
      }
    }
  }
}
