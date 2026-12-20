package com.temprn

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone

data class NativeRate(
  val code: String,
  val rate: Double,
  val nominal: Int,
  val diff: Double,
  val date: String,
  val name: String,
  val nameRu: String,
  val nameUz: String,
) {
  val unitRate: Double get() = rate / nominal
}

data class NativeSnapshot(
  val rates: List<NativeRate>,
  val savedAt: Long,
)

object NativeStore {
  private const val PREFS_NAME = "uzrates_native_store"
  private const val KEY_RATES = "rates_snapshot_json"
  private const val KEY_ALERTS = "alerts_json"
  private const val KEY_LANGUAGE = "language"
  private const val KEY_THEME = "theme"
  private const val KEY_BG_INTERVAL = "bg_interval_minutes"

  fun prefs(context: Context): SharedPreferences =
    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

  fun saveSnapshotJson(context: Context, json: String) {
    prefs(context).edit().putString(KEY_RATES, json).apply()
  }

  fun saveSnapshot(context: Context, snapshot: NativeSnapshot) {
    val arr = JSONArray()
    for (r in snapshot.rates) {
      arr.put(JSONObject().apply {
        put("code", r.code)
        put("rate", r.rate)
        put("nominal", r.nominal)
        put("diff", r.diff)
        put("date", r.date)
        put("name", r.name)
        put("nameRu", r.nameRu)
        if (r.nameUz.isNotEmpty()) put("nameUz", r.nameUz)
      })
    }
    val root = JSONObject().apply {
      put("rates", arr)
      put("savedAt", snapshot.savedAt)
    }
    saveSnapshotJson(context, root.toString())
  }

  fun readSnapshot(context: Context): NativeSnapshot {
    val raw = prefs(context).getString(KEY_RATES, null) ?: return NativeSnapshot(emptyList(), 0L)
    return try {
      val root = JSONObject(raw)
      val arr = root.optJSONArray("rates") ?: return NativeSnapshot(emptyList(), 0L)
      val savedAt = root.optLong("savedAt", 0L)
      val rates = parseRatesArray(arr, cached = true)
      NativeSnapshot(rates, savedAt)
    } catch (_: Exception) {
      NativeSnapshot(emptyList(), 0L)
    }
  }

  fun parseCbuFeed(rawJson: String): List<NativeRate> {
    val arr = JSONArray(rawJson)
    return parseRatesArray(arr, cached = false)
  }

  private fun parseRatesArray(arr: JSONArray, cached: Boolean): List<NativeRate> {
    if (arr.length() == 0) throw IllegalArgumentException("Empty rates")
    val codes = HashSet<String>()
    val result = ArrayList<NativeRate>(arr.length())
    var firstDate = ""
    for (i in 0 until arr.length()) {
      val row = arr.optJSONObject(i) ?: throw IllegalArgumentException("Invalid row")
      val code = row.optString(if (cached) "code" else "Ccy", "").trim()
      val rate = row.optString(if (cached) "rate" else "Rate", "").toDoubleOrNull()
        ?: row.optDouble(if (cached) "rate" else "Rate", Double.NaN)
      val nominalDouble = row.optString(if (cached) "nominal" else "Nominal", "").toDoubleOrNull()
        ?: row.optDouble(if (cached) "nominal" else "Nominal", Double.NaN)
      val nominal = if (nominalDouble.isFinite() && nominalDouble == nominalDouble.toInt().toDouble()) {
        nominalDouble.toInt()
      } else -1
      val diff = row.optString(if (cached) "diff" else "Diff", "").toDoubleOrNull()
        ?: row.optDouble(if (cached) "diff" else "Diff", Double.NaN)
      val date = row.optString(if (cached) "date" else "Date", "").trim()
      if (!code.matches(Regex("^[A-Z]{3}$")) || code == "UZS" || codes.contains(code)) {
        throw IllegalArgumentException("Invalid code: $code")
      }
      if (!rate.isFinite() || rate <= 0.0 || nominal <= 0 || !diff.isFinite() || !isValidCbuDate(date)) {
        throw IllegalArgumentException("Invalid numbers or date")
      }
      if (firstDate.isEmpty()) firstDate = date else if (date != firstDate) {
        throw IllegalArgumentException("Mixed dates")
      }
      codes.add(code)
      val nameRu = row.optString(if (cached) "nameRu" else "CcyNm_RU", code)
      val nameEn = row.optString(if (cached) "name" else "CcyNm_EN", code)
      val nameUz = row.optString(if (cached) "nameUz" else "CcyNm_UZ", "")
      result.add(NativeRate(code, rate, nominal, diff, date, nameEn, nameRu, nameUz))
    }
    if (!codes.contains("USD")) throw IllegalArgumentException("Missing USD")
    return result
  }

  fun isValidCbuDate(date: String): Boolean {
    if (!date.matches(Regex("^\\d{2}\\.\\d{2}\\.\\d{4}$"))) return false
    return try {
      val sdf = SimpleDateFormat("dd.MM.yyyy", Locale.US).apply {
        isLenient = false
        timeZone = TimeZone.getTimeZone("UTC")
      }
      sdf.parse(date) != null
    } catch (_: Exception) {
      false
    }
  }

  fun parseCbuDateMs(date: String): Long {
    return try {
      val sdf = SimpleDateFormat("dd.MM.yyyy", Locale.US).apply {
        isLenient = false
        timeZone = TimeZone.getTimeZone("UTC")
      }
      sdf.parse(date)?.time ?: 0L
    } catch (_: Exception) {
      0L
    }
  }

  fun saveAlertsJson(context: Context, json: String) {
    prefs(context).edit().putString(KEY_ALERTS, json).apply()
  }

  fun readAlertsJson(context: Context): String =
    prefs(context).getString(KEY_ALERTS, "[]") ?: "[]"

  fun saveSettings(context: Context, language: String, theme: String, intervalMinutes: Int) {
    prefs(context).edit()
      .putString(KEY_LANGUAGE, language)
      .putString(KEY_THEME, theme)
      .putInt(KEY_BG_INTERVAL, intervalMinutes)
      .apply()
  }

  fun readLanguage(context: Context): String {
    val saved = prefs(context).getString(KEY_LANGUAGE, null)
    if (saved == "ru" || saved == "uz" || saved == "en") return saved
    val sys = context.resources.configuration.locales[0]?.language?.lowercase(Locale.US) ?: "en"
    return when {
      sys.startsWith("ru") -> "ru"
      sys.startsWith("uz") -> "uz"
      else -> "en"
    }
  }

  fun readIntervalMinutes(context: Context): Int {
    val value = prefs(context).getInt(KEY_BG_INTERVAL, 180)
    return if (value in setOf(30, 60, 180, 360, 1440)) value else 180
  }

  fun saveWidgetConfig(context: Context, widgetId: Int, codes: List<String>, theme: String) {
    prefs(context).edit()
      .putString("widget_codes_$widgetId", codes.joinToString(","))
      .putString("widget_theme_$widgetId", theme)
      .apply()
  }

  fun readWidgetCodes(context: Context, widgetId: Int, defaults: List<String>): List<String> {
    val raw = prefs(context).getString("widget_codes_$widgetId", null) ?: return defaults
    val parsed = raw.split(",").map { it.trim().uppercase(Locale.US) }.filter { it.matches(Regex("^[A-Z]{3}$")) }
    return if (parsed.isNotEmpty()) parsed else defaults
  }

  fun readWidgetTheme(context: Context, widgetId: Int): String =
    prefs(context).getString("widget_theme_$widgetId", "system") ?: "system"

  fun deleteWidgetConfig(context: Context, widgetId: Int) {
    prefs(context).edit()
      .remove("widget_codes_$widgetId")
      .remove("widget_theme_$widgetId")
      .apply()
  }

  fun migrateWidgetConfig(context: Context, oldId: Int, newId: Int) {
    val p = prefs(context)
    val codes = p.getString("widget_codes_$oldId", null)
    val theme = p.getString("widget_theme_$oldId", null)
    if (codes != null || theme != null) {
      val editor = p.edit()
      if (codes != null) editor.putString("widget_codes_$newId", codes)
      if (theme != null) editor.putString("widget_theme_$newId", theme)
      editor.remove("widget_codes_$oldId").remove("widget_theme_$oldId").apply()
    }
  }

  fun countEnabledAlerts(context: Context): Int {
    return try {
      val arr = JSONArray(readAlertsJson(context))
      var count = 0
      for (i in 0 until arr.length()) {
        val obj = arr.optJSONObject(i) ?: continue
        if (obj.optBoolean("enabled", false)) count++
      }
      count
    } catch (_: Exception) {
      0
    }
  }
}
