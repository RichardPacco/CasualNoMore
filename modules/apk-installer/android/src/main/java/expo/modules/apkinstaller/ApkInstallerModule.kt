package expo.modules.apkinstaller

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.net.Uri
import android.os.Build
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

/**
 * Instala um APK baixado pelo app usando o PackageInstaller do Android.
 *
 * A partir do Android 12 a sessão pede "sem ação do usuário": o Android só
 * atende quando o app declara UPDATE_PACKAGES_WITHOUT_USER_ACTION (no
 * AndroidManifest do módulo) e é o "instalador de registro" de si mesmo, ou
 * seja, quando a versão instalada também veio por esta sessão. Então a primeira
 * atualização ainda mostra a confirmação do sistema e as seguintes passam
 * sozinhas. O resultado chega em InstallResultReceiver e vira o evento
 * "onStatus" ({ status, message }).
 */
class ApkInstallerModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw CodedException("ERR_NO_CONTEXT", "Sem contexto do app", null)

  // repassa o resultado da instalação para o JS (evento "onStatus")
  private val statusListener: (String, String?) -> Unit = { status, message ->
    sendEvent("onStatus", mapOf("status" to status, "message" to message))
  }

  override fun definition() = ModuleDefinition {
    Name("ApkInstaller")
    Events("onStatus")

    OnCreate { InstallResultReceiver.listener = statusListener }
    // só limpa se ainda for o desta instância (num reload, a nova pode já ter assumido)
    OnDestroy {
      if (InstallResultReceiver.listener === statusListener) InstallResultReceiver.listener = null
    }

    /** O Android aceita instalar sem confirmação agora (12+ e o app é o próprio instalador)? */
    Function("canInstallSilently") {
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && installerOfRecord() == context.packageName
    }

    /** Instala o APK em `uri` (file://... ou caminho). Resolve quando a sessão é enviada. */
    AsyncFunction("install") { uri: String ->
      val file = File(Uri.parse(uri).path ?: uri)
      if (!file.exists()) throw CodedException("ERR_NO_FILE", "APK não encontrado", null)

      val installer = context.packageManager.packageInstaller
      val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
      params.setAppPackageName(context.packageName)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
      }
      val sessionId = installer.createSession(params)
      try {
        installer.openSession(sessionId).use { session ->
          file.inputStream().use { input ->
            session.openWrite("update.apk", 0, file.length()).use { output ->
              input.copyTo(output)
              session.fsync(output)
            }
          }
          val intent = Intent(context, InstallResultReceiver::class.java)
          // MUTABLE: o sistema preenche o status e, se precisar, a tela de confirmação
          val flags = PendingIntent.FLAG_UPDATE_CURRENT or
            (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0)
          val pending = PendingIntent.getBroadcast(context, sessionId, intent, flags)
          session.commit(pending.intentSender)
        }
      } catch (e: Exception) {
        // falhou antes de enviar (ex.: sem espaço): descarta a sessão para não sobrar no sistema
        try { installer.abandonSession(sessionId) } catch (_: Exception) { }
        throw e
      }
      sessionId
    }
  }

  private fun installerOfRecord(): String? = try {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      context.packageManager.getInstallSourceInfo(context.packageName).installingPackageName
    } else {
      @Suppress("DEPRECATION")
      context.packageManager.getInstallerPackageName(context.packageName)
    }
  } catch (e: Exception) {
    null
  }
}
