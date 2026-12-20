package com.temprn

import android.content.Intent
import android.os.Bundle
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultReactActivityDelegate
import com.facebook.react.modules.core.DeviceEventManagerModule

class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(null)
    captureCurrencyIntent(intent)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    val code = captureCurrencyIntent(intent)
    if (code != null) {
      reactHost?.currentReactContext
        ?.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
        ?.emit(EVENT_OPEN_CURRENCY, code)
    }
  }

  private fun captureCurrencyIntent(intent: Intent?): String? {
    val raw = intent?.getStringExtra(EXTRA_OPEN_CURRENCY)
    return setPendingCurrency(raw)
  }

  override fun getMainComponentName(): String = "UzRatesApp"

  override fun createReactActivityDelegate(): ReactActivityDelegate =
    DefaultReactActivityDelegate(this, mainComponentName)

  companion object {
    const val EXTRA_OPEN_CURRENCY = "com.temprn.OPEN_CURRENCY"
    const val EVENT_OPEN_CURRENCY = "uzrates:openCurrency"
    private val CURRENCY_RE = Regex("^[A-Z]{3}$")

    @Volatile
    private var pendingCurrencyCode: String? = null

    fun normalizeCurrencyCode(raw: String?): String? {
      val code = raw?.trim()?.uppercase() ?: return null
      return if (CURRENCY_RE.matches(code) && code != "UZS") code else null
    }

    @Synchronized
    fun setPendingCurrency(raw: String?): String? {
      val code = normalizeCurrencyCode(raw) ?: return null
      pendingCurrencyCode = code
      return code
    }

    @Synchronized
    fun consumePendingCurrency(): String? {
      val code = pendingCurrencyCode
      pendingCurrencyCode = null
      return code
    }
  }
}
