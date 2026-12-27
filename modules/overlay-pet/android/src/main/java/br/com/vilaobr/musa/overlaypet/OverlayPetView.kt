package br.com.vilaobr.musa.overlaypet

import android.content.Context
import android.graphics.Color
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.webkit.WebViewClient
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import org.json.JSONObject

/** A Musa vivendo dentro do app (aba "Musa"), com a mesma engine do overlay. */
class OverlayPetView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {

  private val onPetEvent by EventDispatcher()

  private val webView: WebView = WebView(context).apply {
    setBackgroundColor(Color.TRANSPARENT)
    isVerticalScrollBarEnabled = false
    isHorizontalScrollBarEnabled = false
    setOnLongClickListener { true }
    settings.apply {
      javaScriptEnabled = true
      domStorageEnabled = true
      allowFileAccess = true
      mediaPlaybackRequiresUserGesture = false
      setSupportZoom(false)
    }
    addJavascriptInterface(Bridge(), "MusaNative")
    webViewClient = object : WebViewClient() {
      override fun onPageFinished(v: WebView?, url: String?) {
        pageReady = true
        onPetEvent(mapOf("json" to "{\"type\":\"ready\"}"))
        val cfg = pendingConfig ?: return
        pendingConfig = null
        receive(cfg)
      }
    }
    loadUrl("file:///android_asset/musa-pet/index.html?mode=app")
  }

  private var pendingConfig: String? = null
  private var pageReady = false

  init {
    addView(webView)
  }

  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
    webView.layout(0, 0, r - l, b - t)
  }

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    val w = MeasureSpec.getSize(widthMeasureSpec)
    val h = MeasureSpec.getSize(heightMeasureSpec)
    setMeasuredDimension(w, h)
    webView.measure(widthMeasureSpec, heightMeasureSpec)
  }

  fun receive(json: String) {
    val arg = JSONObject.quote(json)
    post { webView.evaluateJavascript("window.MusaApp && window.MusaApp.receive($arg)", null) }
  }

  fun setConfig(cfg: String?) {
    if (cfg == null) return
    if (pageReady) receive(cfg) else pendingConfig = cfg
  }

  inner class Bridge {
    @JavascriptInterface
    fun getScreen(): String {
      val dm = context.resources.displayMetrics
      return JSONObject().apply {
        put("w", webView.width / dm.density)
        put("h", webView.height / dm.density)
        put("dpr", dm.density.toDouble())
      }.toString()
    }

    @JavascriptInterface
    fun event(json: String) {
      post { onPetEvent(mapOf("json" to json)) }
    }

    @JavascriptInterface
    fun vibrate(ms: Int) {
      try {
        val vib = context.getSystemService(Context.VIBRATOR_SERVICE) as android.os.Vibrator
        @Suppress("DEPRECATION") vib.vibrate(ms.toLong())
      } catch (_: Throwable) { /* ignora */ }
    }
  }
}
