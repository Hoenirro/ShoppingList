package expo.modules.shoplist

import android.content.Intent
import android.net.Uri
import android.provider.OpenableColumns
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.ByteArrayOutputStream
import java.util.concurrent.ConcurrentLinkedQueue

class ShoplistModule : Module() {
  private val pending = ConcurrentLinkedQueue<Intent>()

  override fun definition() = ModuleDefinition {
    Name("ShoplistInbox")
    Events("incoming")

    OnNewIntent { intent ->
      capture(intent)
      sendEvent("incoming", emptyMap<String, Any>())
    }

    // Drain on startup as well as on incoming events. Share grants are temporary.
    AsyncFunction("take") {
      appContext.currentActivity?.intent?.let { capture(it) }
      val intent = pending.poll()
      if (intent == null) null else readAttachment(intent)
    }
  }

  @Synchronized
  private fun capture(intent: Intent) {
    if (intent.action != Intent.ACTION_VIEW && intent.action != Intent.ACTION_SEND) return
    if (intent.action == Intent.ACTION_VIEW && intent.data?.scheme != "content") return
    if ((intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0) {
      pending.add(Intent(intent))
    }
    // ReactActivity may expose the same intent to the initial and warm paths.
    intent.action = Intent.ACTION_MAIN
  }

  @Suppress("DEPRECATION")
  private fun readAttachment(intent: Intent): String {
    val uri: Uri = (if (intent.action == Intent.ACTION_SEND) {
      intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM) ?: intent.clipData?.getItemAt(0)?.uri
    } else intent.data)
      ?: error("Missing document")
    require(uri.scheme == "content")
    val resolver = requireNotNull(appContext.reactContext).contentResolver
    val column = OpenableColumns.DISPLAY_NAME
    val name = runCatching {
      resolver.query(uri, arrayOf(column), null, null, null)?.use {
        if (it.moveToFirst()) it.getString(it.getColumnIndexOrThrow(column)) else null
      }
    }.getOrNull()
    // Some providers expose only an opaque document ID. JS validates the entire payload.
    if (name != null && name.contains('.')) require(name.endsWith(".shoplist", true))
    return requireNotNull(resolver.openInputStream(uri)).use { input ->
      val output = ByteArrayOutputStream()
      val buffer = ByteArray(8192)
      while (true) {
        val count = input.read(buffer)
        if (count < 0) break
        require(output.size() + count <= 1024 * 1024)
        output.write(buffer, 0, count)
      }
      output.toString("UTF-8")
    }
  }
}
