package expo.modules.qykacalls

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class QykaCallsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("QykaCalls")

    /** The call is over (or there was none): stop showing over the lock screen. */
    Function("leaveLockScreen") {
      LockScreen.release()
    }
  }
}
