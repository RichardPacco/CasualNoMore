package expo.modules.apkinstaller

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build

/**
 * Resultado da sessão do PackageInstaller. Se o Android pedir confirmação
 * (primeira atualização, ou Android < 12), abre a tela do sistema; os outros
 * estados vão para o módulo (evento "onStatus"). Em caso de sucesso o Android
 * encerra o app para trocar a versão, então esse evento quase nunca chega.
 */
class InstallResultReceiver : BroadcastReceiver() {
  companion object {
    @Volatile
    var listener: ((String, String?) -> Unit)? = null
  }

  override fun onReceive(context: Context, intent: Intent) {
    val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
    val message = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)
    when (status) {
      PackageInstaller.STATUS_PENDING_USER_ACTION -> {
        val confirm: Intent? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
        } else {
          @Suppress("DEPRECATION")
          intent.getParcelableExtra(Intent.EXTRA_INTENT)
        }
        if (confirm != null) {
          confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          try {
            context.startActivity(confirm)
            listener?.invoke("pendingUserAction", message)
          } catch (e: Exception) {
            listener?.invoke("failure", e.message)
          }
        } else {
          listener?.invoke("failure", message)
        }
      }
      PackageInstaller.STATUS_SUCCESS -> listener?.invoke("success", message)
      PackageInstaller.STATUS_FAILURE_ABORTED -> listener?.invoke("aborted", message)
      else -> listener?.invoke("failure", message)
    }
  }
}
