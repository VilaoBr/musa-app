package br.com.vilaobr.musa.overlaypet

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import android.util.Log
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject

/** Módulo Expo que controla a Musa flutuante (somente Android). */
class OverlayPetModule : Module() {

  companion object {
    private const val TAG = "OverlayPet"
    fun logError(msg: String) { Log.e(TAG, msg) }
  }

  private val ctx: Context
    get() = appContext.reactContext ?: throw IllegalStateException("Sem contexto React")

  override fun definition() = ModuleDefinition {
    Name("OverlayPet")

    Events("onPetEvent")

    OnCreate {
      OverlayPetService.fallbackContext = appContext.reactContext?.applicationContext
      OverlayPetService.eventListener = { json -> sendEvent("onPetEvent", mapOf("json" to json)) }
    }

    OnDestroy {
      OverlayPetService.eventListener = null
    }

    Function("hasPermission") {
      Settings.canDrawOverlays(ctx)
    }

    Function("isRunning") {
      OverlayPetService.isRunning
    }

    Function("requestPermission") {
      val intent = Intent(
        Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
        Uri.parse("package:${ctx.packageName}")
      ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      ctx.startActivity(intent)
      true
    }

    /** Abre as configurações de bateria, para o fabricante não matar o serviço */
    Function("openBatterySettings") {
      val intent = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      try { ctx.startActivity(intent) } catch (_: Throwable) {
        ctx.startActivity(Intent(Settings.ACTION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      }
      true
    }

    Function("start") { config: String? ->
      val intent = Intent(ctx, OverlayPetService::class.java)
      if (!config.isNullOrBlank()) intent.putExtra(OverlayPetService.EXTRA_CONFIG, config)
      ctx.startForegroundService(intent)
      true
    }

    Function("stop") {
      ctx.stopService(Intent(ctx, OverlayPetService::class.java))
      true
    }

    /** Envia um comando/env/chat para a Musa que está flutuando */
    Function("send") { json: String ->
      OverlayPetService.sendToPet(json)
      true
    }

    Function("setSize") { size: Double, style: String? ->
      OverlayPetService.sendToPet(
        JSONObject().put("type", "config").put("size", size).put("style", style ?: "fiel").toString()
      )
      OverlayPetService.isRunning.also {
        // o tamanho também é guardado para a próxima abertura da janela
        OverlayPetService.fallbackContext?.let { c ->
          c.getSharedPreferences("musa_overlay", Context.MODE_PRIVATE).edit()
            .putString("size", size.toString())
            .putString("style", style ?: "fiel")
            .apply()
        }
      }
    }

    Function("screenInfo") {
      val dm = ctx.resources.displayMetrics
      mapOf(
        "w" to dm.widthPixels / dm.density,
        "h" to dm.heightPixels / dm.density,
        "dpr" to dm.density
      )
    }

    View(OverlayPetView::class) {
      Events("onPetEvent")

      Prop("config") { view: OverlayPetView, config: String? ->
        view.setConfig(config)
      }

      AsyncFunction("receive") { view: OverlayPetView, json: String ->
        view.receive(json)
      }
    }
  }
}
