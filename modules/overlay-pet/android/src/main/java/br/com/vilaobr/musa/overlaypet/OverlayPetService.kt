package br.com.vilaobr.musa.overlaypet

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Color
import android.graphics.PixelFormat
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import android.util.Base64
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.webkit.WebViewClient
import org.json.JSONObject

/**
 * Serviço que mantém a Musa flutuando por cima dos outros apps.
 *
 * Estratégia: uma janela pequena e transparente (TYPE_APPLICATION_OVERLAY) com um WebView
 * que roda o motor do bichinho (assets/musa-pet). O JS calcula onde a Musa está e chama
 * MusaNative.moveTo(x, y) para mover a janela. Assim, fora da janela, os toques continuam
 * chegando aos apps de baixo.
 */
class OverlayPetService : Service() {

  companion object {
    const val ACTION_COMMAND = "br.com.vilaobr.musa.overlaypet.COMMAND"
    const val ACTION_CLOSE_ALL = "br.com.vilaobr.musa.overlaypet.CLOSE_ALL"
    const val EXTRA_CONFIG = "config"
    const val EXTRA_JSON = "json"
    private const val CHANNEL_ID = "musa_flutuante"
    private const val NOTIFICATION_ID = 42
    private const val PREFS = "musa_overlay"
    private const val PREF_PENDING = "pending"

    @Volatile
    var isRunning: Boolean = false
      private set

    @Volatile
    private var instance: OverlayPetService? = null

    /** Usado antes do serviço existir, para guardar comandos (ex.: clima) */
    @Volatile
    var fallbackContext: Context? = null

    /** Callback para levar eventos do WebView até o React Native. */
    @Volatile
    var eventListener: ((String) -> Unit)? = null

    fun sendToPet(json: String) {
      val s = instance
      if (s != null) s.sendToWeb(json) else queueOffline(fallbackContext, json)
    }

    private fun queueOffline(ctx: Context?, json: String) {
      val c = ctx ?: return
      val prefs = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      val list = prefs.getString(PREF_PENDING, "") ?: ""
      val enc = Base64.encodeToString(json.toByteArray(), Base64.NO_WRAP)
      prefs.edit().putString(PREF_PENDING, if (list.isEmpty()) enc else "$list|$enc").apply()
    }
  }

  private val main = Handler(Looper.getMainLooper())
  private lateinit var wm: WindowManager
  private var webView: WebView? = null
  private var params: WindowManager.LayoutParams? = null
  private var pageReady = false
  private val pending = ArrayDeque<String>()

  private val density: Float get() = resources.displayMetrics.density
  private val screenW: Int get() = resources.displayMetrics.widthPixels
  private val screenH: Int get() = resources.displayMetrics.heightPixels

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    fallbackContext = applicationContext
    wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager
    loadPending()
    createChannel()
    startAsForeground()
    showOverlay()
    isRunning = true
    instance = this
  }

  private fun loadPending() {
    val prefs = getSharedPreferences(PREFS, MODE_PRIVATE)
    val list = prefs.getString(PREF_PENDING, "") ?: return
    if (list.isEmpty()) return
    list.split("|").forEach { enc ->
      try {
        pending.addLast(String(Base64.decode(enc, Base64.NO_WRAP)))
      } catch (_: Throwable) { /* ignora */ }
    }
    prefs.edit().remove(PREF_PENDING).apply()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_COMMAND -> intent.getStringExtra(EXTRA_JSON)?.let { sendToWeb(it) }
      ACTION_CLOSE_ALL -> { stopSelf(); return START_NOT_STICKY }
      else -> intent?.getStringExtra(EXTRA_CONFIG)?.let { pending.addFirst(it) }
    }
    flushPending()
    return START_STICKY
  }

  override fun onDestroy() {
    isRunning = false
    if (instance === this) instance = null
    try {
      webView?.let { v ->
        v.stopLoading()
        (v.parent as? android.view.ViewGroup)?.removeView(v)
        v.destroy()
      }
      webView = null
    } catch (_: Throwable) { /* ignora */ }
    main.post { eventListener?.invoke("{\"type\":\"hidden\"}") }
    super.onDestroy()
  }

  // ------------------------------------------------------------------ janela

  private fun showOverlay() {
    if (!Settings.canDrawOverlays(this)) return

    val size = readSize()
    val aspect = readAspect() // largura/altura do sprite
    val charH = (screenH * size).toInt()
    val winH = (charH * 1.22).toInt()
    val winW = (winH * aspect * 1.45).toInt().coerceAtMost(screenW)

    val view = WebView(this).apply {
      setBackgroundColor(Color.TRANSPARENT)
      isVerticalScrollBarEnabled = false
      isHorizontalScrollBarEnabled = false
      isLongClickable = false
      setOnLongClickListener { true }
      settings.apply {
        javaScriptEnabled = true
        domStorageEnabled = true
        allowFileAccess = true
        mediaPlaybackRequiresUserGesture = false
        setSupportZoom(false)
        builtInZoomControls = false
        useWideViewPort = false
        loadWithOverviewMode = false
        textZoom = 100
      }
      addJavascriptInterface(Bridge(), "MusaNative")
      webViewClient = object : WebViewClient() {
        override fun onPageFinished(v: WebView?, url: String?) {
          pageReady = true
          queue("{\"type\":\"config\",\"size\":$size,\"style\":\"${readStyle()}\"}")
          flushPending()
          main.post { eventListener?.invoke("{\"type\":\"ready\"}") }
        }
      }
      loadUrl("file:///android_asset/musa-pet/index.html?mode=overlay")
    }

    val lp = WindowManager.LayoutParams(
      winW,
      winH,
      WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
      WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
        WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS or
        WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
        WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
      PixelFormat.TRANSLUCENT
    ).apply {
      gravity = Gravity.TOP or Gravity.START
      x = (screenW - winW) / 2
      y = screenH - winH
      windowAnimations = 0
    }

    try {
      wm.addView(view, lp)
      webView = view
      params = lp
    } catch (e: Throwable) {
      OverlayPetModule.logError("Falha ao criar janela da Musa: ${e.message}")
      stopSelf()
    }
  }

  private fun readSize(): Double {
    val v = getSharedPreferences(PREFS, MODE_PRIVATE).getString("size", null)?.toDoubleOrNull()
    return (v ?: 0.42).coerceIn(0.22, 0.7)
  }

  private fun readStyle(): String =
    getSharedPreferences(PREFS, MODE_PRIVATE).getString("style", "fiel") ?: "fiel"

  /** Largura/altura do sprite padrão (musa-padrao: 530x1528) */
  private fun readAspect(): Double = 530.0 / 1528.0

  fun resizeIfNeeded(size: Double?, style: String?) {
    main.post {
      val prefs = getSharedPreferences(PREFS, MODE_PRIVATE)
      prefs.edit().apply {
        if (size != null) putString("size", size.toString())
        if (style != null) putString("style", style)
      }.apply()
      // Recria a janela com o novo tamanho; o JS recoloca a Musa
      try {
        webView?.let { wm.removeView(it) }
      } catch (_: Throwable) { /* ignora */ }
      showOverlay()
    }
  }

  // ------------------------------------------------------------------ ponte

  private fun sendToWeb(json: String) {
    main.post {
      val v = webView ?: run { queue(json); return@post }
      if (!pageReady) { queue(json); return@post }
      deliver(v, json)
    }
  }

  private fun queue(json: String) { synchronized(pending) { pending.addLast(json) } }

  private fun flushPending() {
    main.post {
      val v = webView ?: return@post
      if (!pageReady) return@post
      val items: List<String>
      synchronized(pending) {
        items = pending.toList()
        pending.clear()
      }
      items.forEach { deliver(v, it) }
    }
  }

  private fun deliver(v: WebView, json: String) {
    val arg = JSONObject.quote(json)
    v.evaluateJavascript("window.MusaApp && window.MusaApp.receive($arg)", null)
  }

  private fun screenJson(): String {
    val dm = resources.displayMetrics
    return JSONObject().apply {
      put("w", dm.widthPixels / dm.density)
      put("h", dm.heightPixels / dm.density)
      put("dpr", dm.density.toDouble())
    }.toString()
  }

  private fun openApp() {
    val intent = packageManager.getLaunchIntentForPackage(packageName) ?: return
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    try { startActivity(intent) } catch (_: Throwable) { /* ignora */ }
  }

  inner class Bridge {
    @JavascriptInterface
    fun getScreen(): String = screenJson()

    @JavascriptInterface
    fun moveTo(x: Float, y: Float) {
      val d = density
      main.post {
        val lp = params ?: return@post
        val v = webView ?: return@post
        lp.x = (x * d).toInt()
        lp.y = (y * d).toInt()
        try { wm.updateViewLayout(v, lp) } catch (_: Throwable) { /* janela sumiu */ }
      }
    }

    @JavascriptInterface
    fun event(json: String) {
      main.post { eventListener?.invoke(json) }
    }

    @JavascriptInterface
    fun openChat() { main.post { openApp() } }

    @JavascriptInterface
    fun close() { main.post { stopSelf() } }

    @JavascriptInterface
    fun vibrate(ms: Int) {
      try {
        val vib = getSystemService(Context.VIBRATOR_SERVICE) as android.os.Vibrator
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          vib.vibrate(android.os.VibrationEffect.createOneShot(ms.toLong(), android.os.VibrationEffect.DEFAULT_AMPLITUDE))
        } else {
          @Suppress("DEPRECATION") vib.vibrate(ms.toLong())
        }
      } catch (_: Throwable) { /* ignora */ }
    }
  }

  // ------------------------------------------------------------------ notificação

  private fun createChannel() {
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (nm.getNotificationChannel(CHANNEL_ID) == null) {
      val ch = NotificationChannel(CHANNEL_ID, "Musa flutuante", NotificationManager.IMPORTANCE_LOW)
      ch.description = "Mantém a Musa sobre os outros apps"
      ch.setShowBadge(false)
      nm.createNotificationChannel(ch)
    }
  }

  private fun startAsForeground() {
    val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M)
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    else PendingIntent.FLAG_UPDATE_CURRENT

    val open = packageManager.getLaunchIntentForPackage(packageName)?.let {
      PendingIntent.getActivity(this, 0, it, flags)
    }
    val hide = Intent(this, OverlayPetService::class.java).apply { action = ACTION_CLOSE_ALL }
    val hidePi = PendingIntent.getService(this, 1, hide, flags)

    val icon = applicationInfo.icon.takeIf { it != 0 } ?: android.R.drawable.ic_menu_myplaces
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
      Notification.Builder(this, CHANNEL_ID) else @Suppress("DEPRECATION") Notification.Builder(this)
    builder
      .setSmallIcon(icon)
      .setContentTitle("Musa está por aqui 🖤")
      .setContentText("Segure e arraste para mover • toque 2x para conversar")
      .setOngoing(true)
      .setSilent(true)
      .setShowWhen(false)
    open?.let { builder.setContentIntent(it) }
    builder.addAction(
      Notification.Action.Builder(
        android.graphics.drawable.Icon.createWithResource(this, android.R.drawable.ic_menu_close_clear_cancel),
        "Esconder Musa",
        hidePi
      ).build()
    )
    val n: Notification = builder.build()

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      startForeground(NOTIFICATION_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
    } else {
      startForeground(NOTIFICATION_ID, n)
    }
  }
}
