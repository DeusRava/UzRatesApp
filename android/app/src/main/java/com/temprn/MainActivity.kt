package com.temprn

import android.content.Intent
import android.os.Bundle
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(null)
    captureCurrencyIntent(intent)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    captureCurrencyIntent(intent)
  }

  private fun captureCurrencyIntent(intent: Intent?) {
    val code = intent?.getStringExtra(EXTRA_OPEN_CURRENCY)?.trim()?.uppercase()
    if (code != null && code.matches(Regex("^[A-Z]{3}$")) && code != "UZS") {
      pendingCurrencyCode = code
    }
  }

  override fun getMainComponentName(): String = "UzRatesApp"

  override fun createReactActivityDelegate(): ReactActivityDelegate =
    DefaultReactActivityDelegate(this, mainComponentName)

  companion object {
    const val EXTRA_OPEN_CURRENCY = "com.temprn.OPEN_CURRENCY"
    @Volatile
    private var pendingCurrencyCode: String? = null

    fun consumePendingCurrency(): String? {
      val code = pendingCurrencyCode
      pendingCurrencyCode = null
      return code
    }
  }
}
