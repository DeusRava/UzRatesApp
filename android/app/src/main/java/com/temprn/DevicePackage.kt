package com.temprn

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.core.view.WindowCompat
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager

class DevicePackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
    listOf(UzRatesDevice(context))

  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}

class UzRatesDevice(private val context: ReactApplicationContext) :
  ReactContextBaseJavaModule(context) {
  override fun getName() = "UzRatesDevice"

  private fun currentLocaleTag(): String =
    context.resources.configuration.locales[0]?.toLanguageTag() ?: java.util.Locale.getDefault().toLanguageTag()

  @Suppress("DEPRECATION")
  override fun getConstants(): Map<String, Any> = mapOf(
    "versionName" to (context.packageManager.getPackageInfo(context.packageName, 0).versionName ?: ""),
    "locale" to currentLocaleTag(),
  )

  @ReactMethod
  fun getLocale(promise: Promise) {
    promise.resolve(currentLocaleTag())
  }

  @ReactMethod
  fun setLightNavigation(darkIcons: Boolean) {
    val activity = context.currentActivity ?: return
    activity.runOnUiThread {
      val window = activity.window
      WindowCompat.getInsetsController(window, window.decorView).isAppearanceLightNavigationBars = darkIcons
    }
  }

  @ReactMethod
  fun copy(text: String, promise: Promise) {
    try {
      val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
      clipboard.setPrimaryClip(ClipData.newPlainText("UzRates", text))
      promise.resolve(null)
    } catch (error: Exception) {
      promise.reject("COPY_FAILED", error)
    }
  }

  @ReactMethod
  fun syncRatesSnapshot(json: String, promise: Promise) {
    try {
      val (kept, accepted) = NativeStore.saveSnapshotJsonIfNewer(context, json)
      if (accepted) {
        AlertEngine.evaluateAndNotify(context, kept, System.currentTimeMillis())
        WidgetRenderer.updateAllWidgets(context)
      }
      promise.resolve(null)
    } catch (error: Exception) {
      promise.reject("SYNC_RATES_FAILED", error)
    }
  }

  @ReactMethod
  fun syncAlerts(json: String, promise: Promise) {
    try {
      val merged = NativeStore.syncAlertsFromUser(context, json)
      BackgroundScheduler.syncSchedule(context)
      promise.resolve(merged)
    } catch (error: Exception) {
      promise.reject("SYNC_ALERTS_FAILED", error)
    }
  }

  @ReactMethod
  fun syncSettings(language: String, theme: String, intervalMinutes: Int, promise: Promise) {
    try {
      NativeStore.saveSettings(context, language, theme, intervalMinutes)
      BackgroundScheduler.syncSchedule(context)
      WidgetRenderer.updateAllWidgets(context)
      promise.resolve(null)
    } catch (error: Exception) {
      promise.reject("SYNC_SETTINGS_FAILED", error)
    }
  }

  @ReactMethod
  fun getNativeStatus(promise: Promise) {
    try {
      val (alertsJson, ratesJson) = synchronized(NativeStore.lock) {
        NativeStore.readAlertsJson(context) to NativeStore.readSnapshotJson(context)
      }
      val map = Arguments.createMap().apply {
        putInt("widgetCount", BackgroundScheduler.activeWidgetCount(context))
        putString("alertsJson", alertsJson)
        putString("ratesSnapshotJson", ratesJson)
      }
      promise.resolve(map)
    } catch (error: Exception) {
      promise.reject("STATUS_FAILED", error)
    }
  }

  @ReactMethod
  fun consumePendingCurrency(promise: Promise) {
    promise.resolve(MainActivity.consumePendingCurrency())
  }
}
