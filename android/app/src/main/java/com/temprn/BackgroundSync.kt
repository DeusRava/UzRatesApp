package com.temprn

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.text.NumberFormat
import java.util.Locale
import java.util.concurrent.TimeUnit
import kotlin.math.abs

object BackgroundScheduler {
  private const val UNIQUE_WORK_NAME = "uzrates_cbu_sync"

  fun activeWidgetCount(context: Context): Int {
    val mgr = AppWidgetManager.getInstance(context)
    val compact = mgr.getAppWidgetIds(ComponentName(context, CompactRateWidgetProvider::class.java)).size
    val extended = mgr.getAppWidgetIds(ComponentName(context, ExtendedRatesWidgetProvider::class.java)).size
    return compact + extended
  }

  fun syncSchedule(context: Context) {
    val widgets = activeWidgetCount(context)
    val alerts = NativeStore.countEnabledAlerts(context)
    val wm = WorkManager.getInstance(context)
    if (widgets == 0 && alerts == 0) {
      wm.cancelUniqueWork(UNIQUE_WORK_NAME)
      return
    }
    val intervalMinutes = NativeStore.readIntervalMinutes(context).toLong()
    val constraints = Constraints.Builder()
      .setRequiredNetworkType(NetworkType.CONNECTED)
      .build()
    val request = PeriodicWorkRequestBuilder<CbuSyncWorker>(intervalMinutes, TimeUnit.MINUTES)
      .setConstraints(constraints)
      .build()
    wm.enqueueUniquePeriodicWork(UNIQUE_WORK_NAME, ExistingPeriodicWorkPolicy.UPDATE, request)
  }
}

class CbuSyncWorker(appContext: Context, params: WorkerParameters) : Worker(appContext, params) {
  override fun doWork(): Result {
    return try {
      val conn = (URL("https://cbu.uz/ru/arkhiv-kursov-valyut/json/").openConnection() as HttpURLConnection).apply {
        connectTimeout = 8000
        readTimeout = 8000
        requestMethod = "GET"
        setRequestProperty("Accept", "application/json")
      }
      val status = conn.responseCode
      if (status !in 200..299) {
        conn.disconnect()
        return if (status >= 500 || status == 408) Result.retry() else Result.failure()
      }
      val body = conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
      conn.disconnect()

      val rates = NativeStore.parseCbuFeed(body)
      val now = System.currentTimeMillis()
      val snapshot = NativeSnapshot(rates, now)
      NativeStore.saveSnapshot(applicationContext, snapshot)
      AlertEngine.evaluateAndNotify(applicationContext, snapshot, now)
      WidgetRenderer.updateAllWidgets(applicationContext)
      Result.success()
    } catch (_: Exception) {
      WidgetRenderer.updateAllWidgets(applicationContext)
      Result.retry()
    }
  }
}

object AlertEngine {
  private const val CHANNEL_ID = "uzrates_rate_alerts"
  private const val STALE_SAVED_MS = 24L * 60 * 60 * 1000
  private const val STALE_CBU_MS = 7L * 24 * 60 * 60 * 1000

  fun evaluateAndNotify(context: Context, snapshot: NativeSnapshot, nowMs: Long) {
    if (snapshot.rates.isEmpty() || snapshot.savedAt <= 0L) return
    if (nowMs - snapshot.savedAt > STALE_SAVED_MS) return
    val effectiveMs = NativeStore.parseCbuDateMs(snapshot.rates[0].date)
    if (effectiveMs <= 0L || nowMs - effectiveMs > STALE_CBU_MS) return

    val byCode = snapshot.rates.associateBy { it.code }
    val arr = try { JSONArray(NativeStore.readAlertsJson(context)) } catch (_: Exception) { return }
    val lang = NativeStore.readLanguage(context)
    var changed = false

    for (i in 0 until arr.length()) {
      val rule = arr.optJSONObject(i) ?: continue
      if (!rule.optBoolean("enabled", false)) continue
      val code = rule.optString("code", "")
      val type = rule.optString("type", "")
      val threshold = rule.optDouble("threshold", Double.NaN)
      if (!threshold.isFinite() || threshold <= 0.0) continue
      val rate = byCode[code] ?: continue
      val currentUnit = rate.unitRate
      if (!currentUnit.isFinite() || currentUnit <= 0.0) continue

      val armed = rule.optBoolean("armed", true)
      val lastDate = rule.optString("lastTriggeredDate", "")

      when (type) {
        "above" -> {
          if (currentUnit >= threshold) {
            if (armed && lastDate != rate.date) {
              rule.put("armed", false)
              rule.put("lastTriggeredDate", rate.date)
              rule.put("lastTriggeredAt", nowMs)
              changed = true
              notifyRule(context, lang, rule.optString("id", code), code, type, currentUnit, threshold, rate.date, null)
            }
          } else if (!armed) {
            rule.put("armed", true)
            changed = true
          }
        }
        "below" -> {
          if (currentUnit <= threshold) {
            if (armed && lastDate != rate.date) {
              rule.put("armed", false)
              rule.put("lastTriggeredDate", rate.date)
              rule.put("lastTriggeredAt", nowMs)
              changed = true
              notifyRule(context, lang, rule.optString("id", code), code, type, currentUnit, threshold, rate.date, null)
            }
          } else if (!armed) {
            rule.put("armed", true)
            changed = true
          }
        }
        "percentChange" -> {
          val baseline = rule.optDouble("baselineUnitRate", Double.NaN).let {
            if (it.isFinite() && it > 0.0) it else (rate.rate - rate.diff) / rate.nominal
          }
          if (baseline.isFinite() && baseline > 0.0) {
            val pct = ((currentUnit - baseline) / baseline) * 100.0
            if (pct.isFinite() && abs(pct) >= threshold && lastDate != rate.date) {
              rule.put("armed", true)
              rule.put("baselineUnitRate", currentUnit)
              rule.put("lastTriggeredDate", rate.date)
              rule.put("lastTriggeredAt", nowMs)
              changed = true
              notifyRule(context, lang, rule.optString("id", code), code, type, currentUnit, threshold, rate.date, pct)
            }
          }
        }
      }
    }

    if (changed) NativeStore.saveAlertsJson(context, arr.toString())
  }

  private fun formatValue(value: Double, lang: String): String {
    val locale = when (lang) {
      "ru" -> Locale("ru", "RU")
      "uz" -> Locale("uz", "UZ")
      else -> Locale.US
    }
    return NumberFormat.getNumberInstance(locale).apply {
      minimumFractionDigits = 2
      maximumFractionDigits = 4
    }.format(value)
  }

  private fun notifyRule(
    context: Context,
    lang: String,
    ruleId: String,
    code: String,
    type: String,
    unitRate: Double,
    threshold: Double,
    effectiveDate: String,
    pctDelta: Double?,
  ) {
    if (Build.VERSION.SDK_INT >= 33 &&
      ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
    ) {
      return
    }
    val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val name = when (lang) {
        "ru" -> "Оповещения о курсах"
        "uz" -> "Kurs bildirishnomalari"
        else -> "Rate alerts"
      }
      nm.createNotificationChannel(NotificationChannel(CHANNEL_ID, name, NotificationManager.IMPORTANCE_DEFAULT))
    }

    val rateText = formatValue(unitRate, lang)
    val thresholdText = formatValue(threshold, lang)
    val title = when (lang) {
      "ru" -> "Курс $code · $rateText UZS"
      "uz" -> "$code kursi · $rateText UZS"
      else -> "$code rate · $rateText UZS"
    }
    val body = when (type) {
      "above" -> when (lang) {
        "ru" -> "1 $code достиг порога выше $thresholdText UZS (ЦБ · $effectiveDate)"
        "uz" -> "1 $code $thresholdText UZS dan yuqori chegaraga yetdi (MB · $effectiveDate)"
        else -> "1 $code crossed above $thresholdText UZS (CBU · $effectiveDate)"
      }
      "below" -> when (lang) {
        "ru" -> "1 $code опустился до порога ниже $thresholdText UZS (ЦБ · $effectiveDate)"
        "uz" -> "1 $code $thresholdText UZS dan past chegaraga tushdi (MB · $effectiveDate)"
        else -> "1 $code crossed below $thresholdText UZS (CBU · $effectiveDate)"
      }
      else -> {
        val sign = if ((pctDelta ?: 0.0) >= 0.0) "+" else "−"
        val pctStr = String.format(Locale.US, "%.1f", abs(pctDelta ?: threshold))
        when (lang) {
          "ru" -> "Изменение $code на $sign$pctStr% от базового уровня (ЦБ · $effectiveDate)"
          "uz" -> "$code bazaviy darajadan $sign$pctStr% ga o'zgardi (MB · $effectiveDate)"
          else -> "$code moved $sign$pctStr% from baseline (CBU · $effectiveDate)"
        }
      }
    }

    val intent = Intent(context, MainActivity::class.java).apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
      putExtra(MainActivity.EXTRA_OPEN_CURRENCY, code)
    }
    val pi = PendingIntent.getActivity(
      context,
      ruleId.hashCode(),
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    val notification = NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(R.drawable.ic_launcher_monochrome)
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(NotificationCompat.BigTextStyle().bigText(body))
      .setAutoCancel(true)
      .setContentIntent(pi)
      .build()
    nm.notify(ruleId.hashCode(), notification)
  }
}
