package expo.modules.qykacalls

import android.content.Context
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactActivityLifecycleListener

/** Hooks [LockScreen] into the app's main screen (found by Expo's autolinking). */
class QykaCallsPackage : Package {
  override fun createReactActivityLifecycleListeners(activityContext: Context?): List<ReactActivityLifecycleListener> =
    listOf(LockScreen)
}
