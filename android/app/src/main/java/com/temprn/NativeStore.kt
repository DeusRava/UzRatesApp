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
  private const val KEY_SCHEDULED_INTERVAL = "bg_scheduled_interval_minutes"

  private const val MAX_SAFE_INTEGER = 9_007_199_254_740_991.0
  private val STRICT_DECIMAL_RE = Regex("^-?\\d+(\\.\\d+)?$")
  private val CODE_RE = Regex("^[A-Z]{3}$")
  private val DATE_RE = Regex("^\\d{2}\\.\\d{2}\\.\\d{4}$")
  private val VALID_INTERVALS = setOf(30, 60, 180, 360, 1440)
  private val VALID_LANGUAGES = setOf("ru", "uz", "en")

  internal val lock = Any()

  fun prefs(context: Context): SharedPreferences =
    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

  fun serializeSnapshot(snapshot: NativeSnapshot): String {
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
    return JSONObject().apply {
      put("rates", arr)
      put("savedAt", snapshot.savedAt)
    }.toString()
  }

  fun parseSnapshotJson(raw: String): NativeSnapshot {
    val root = JSONObject(raw)
    val arr = root.optJSONArray("rates") ?: throw IllegalArgumentException("Missing rates array")
    val savedAt = root.optLong("savedAt", 0L)
    if (savedAt <= 0L) throw IllegalArgumentException("Invalid savedAt")
    val rates = parseRatesArray(arr, cached = true)
    return NativeSnapshot(rates, savedAt)
  }

  /**
   * Monotonicity & anti-truncation rule shared with JS:
   * rejects empty/invalid snapshots, chronologically older CBU dates,
   * truncated single-currency feeds replacing multi-currency snapshots,
   * and older savedAt timestamps for the same CBU date.
   */
  fun shouldAcceptSnapshot(candidate: NativeSnapshot, existing: NativeSnapshot): Boolean {
    if (candidate.rates.isEmpty() || candidate.savedAt <= 0L) return false
    val candidateDateMs = parseCbuDateMs(candidate.rates[0].date)
    if (candidateDateMs <= 0L) return false
    if (existing.rates.isEmpty()) return true
    val existingDateMs = parseCbuDateMs(existing.rates[0].date)
    if (existingDateMs > 0L && candidateDateMs < existingDateMs) return false
    if (candidate.rates.size == 1 && existing.rates.size > 1) return false
    if (candidateDateMs == existingDateMs && candidate.savedAt < existing.savedAt) return false
    return true
  }

  fun saveSnapshotIfNewer(context: Context, candidate: NativeSnapshot): Pair<NativeSnapshot, Boolean> = synchronized(lock) {
    val existing = readSnapshotLocked(context)
    if (!shouldAcceptSnapshot(candidate, existing)) {
      return@synchronized existing to false
    }
    prefs(context).edit().putString(KEY_RATES, serializeSnapshot(candidate)).commit()
    candidate to true
  }

  fun saveSnapshotJsonIfNewer(context: Context, json: String): Pair<NativeSnapshot, Boolean> {
    val candidate = parseSnapshotJson(json)
    return saveSnapshotIfNewer(context, candidate)
  }

  fun readSnapshot(context: Context): NativeSnapshot = synchronized(lock) {
    readSnapshotLocked(context)
  }

  fun readSnapshotJson(context: Context): String = synchronized(lock) {
    prefs(context).getString(KEY_RATES, "") ?: ""
  }

  private fun readSnapshotLocked(context: Context): NativeSnapshot {
    val raw = prefs(context).getString(KEY_RATES, null) ?: return NativeSnapshot(emptyList(), 0L)
    return try {
      parseSnapshotJson(raw)
    } catch (_: Exception) {
      NativeSnapshot(emptyList(), 0L)
    }
  }

  fun parseCbuFeed(rawJson: String): List<NativeRate> {
    val arr = JSONArray(rawJson)
    return parseRatesArray(arr, cached = false)
  }

  private fun parseStrictNumber(row: JSONObject, key: String): Double {
    if (!row.has(key) || row.isNull(key)) return Double.NaN
    return when (val v = row.get(key)) {
      is Number -> v.toDouble()
      is String -> {
        val trimmed = v.trim()
        if (STRICT_DECIMAL_RE.matches(trimmed)) trimmed.toDoubleOrNull() ?: Double.NaN else Double.NaN
      }
      else -> Double.NaN
    }
  }

  private fun parseRatesArray(arr: JSONArray, cached: Boolean): List<NativeRate> {
    if (arr.length() == 0) throw IllegalArgumentException("Empty rates")
    val codes = HashSet<String>()
    val result = ArrayList<NativeRate>(arr.length())
    var firstDate = ""
    for (i in 0 until arr.length()) {
      val row = arr.optJSONObject(i) ?: throw IllegalArgumentException("Invalid row")
      val code = row.optString(if (cached) "code" else "Ccy", "").trim()
      val rate = parseStrictNumber(row, if (cached) "rate" else "Rate")
      val nominalDouble = parseStrictNumber(row, if (cached) "nominal" else "Nominal")
      val nominal = if (
        nominalDouble.isFinite() &&
        nominalDouble > 0.0 &&
        nominalDouble <= Int.MAX_VALUE.toDouble() &&
        nominalDouble == nominalDouble.toInt().toDouble()
      ) nominalDouble.toInt() else -1
      val diff = parseStrictNumber(row, if (cached) "diff" else "Diff")
      val date = row.optString(if (cached) "date" else "Date", "").trim()
      if (!CODE_RE.matches(code) || code == "UZS" || codes.contains(code)) {
        throw IllegalArgumentException("Invalid code: $code")
      }
      if (
        !rate.isFinite() || rate <= 0.0 || rate > MAX_SAFE_INTEGER ||
        nominal <= 0 || !(rate / nominal > 0.0) ||
        !diff.isFinite() || !isValidCbuDate(date)
      ) {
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
    if (!DATE_RE.matches(date)) return false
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
    if (!DATE_RE.matches(date)) return 0L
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

  /**
   * Conflict-resolution rule for JS -> Native alert sync:
   * - JS owns rule membership (add/delete) and user config (code, type, threshold, enabled, configUpdatedAt).
   * - Native AlertEngine owns runtime state (armed, lastTriggeredDate, lastTriggeredAt, baselineUnitRate, runtimeUpdatedAt)
   *   for rules whose config (code, type, threshold) matches and whose native runtime state is newer than JS config/runtime.
   */
  fun mergeAlertsForUserSync(incomingJson: String, existingJson: String): String {
    val incoming = JSONArray(incomingJson)
    val existingById = HashMap<String, JSONObject>()
    try {
      val existing = JSONArray(existingJson)
      for (i in 0 until existing.length()) {
        val obj = existing.optJSONObject(i) ?: continue
        val id = obj.optString("id", "").trim()
        if (id.isNotEmpty()) existingById[id] = obj
      }
    } catch (_: Exception) {
      // Malformed existing JSON: accept incoming cleanly without throwing.
    }

    val merged = JSONArray()
    for (i in 0 until incoming.length()) {
      val jsRule = incoming.optJSONObject(i) ?: continue
      val out = JSONObject(jsRule.toString())
      val id = out.optString("id", "").trim()
      val nativeRule = existingById[id]
      if (nativeRule != null) {
        val sameConfig =
          nativeRule.optString("code", "") == out.optString("code", "") &&
          nativeRule.optString("type", "") == out.optString("type", "") &&
          nativeRule.optDouble("threshold", Double.NaN) == out.optDouble("threshold", Double.NaN)
        if (sameConfig) {
          val jsConfigTs = out.optLong("configUpdatedAt", 0L)
          val jsRuntimeTs = maxOf(out.optLong("runtimeUpdatedAt", 0L), out.optLong("lastTriggeredAt", 0L))
          val nativeRuntimeTs = maxOf(nativeRule.optLong("runtimeUpdatedAt", 0L), nativeRule.optLong("lastTriggeredAt", 0L))
          val legacyRearm =
            nativeRuntimeTs == jsRuntimeTs &&
            jsConfigTs == 0L &&
            !out.optBoolean("armed", true) &&
            nativeRule.optBoolean("armed", true) &&
            out.optString("lastTriggeredDate", "") == nativeRule.optString("lastTriggeredDate", "")
          if ((nativeRuntimeTs >= jsConfigTs && nativeRuntimeTs > jsRuntimeTs) || legacyRearm) {
            out.put("armed", nativeRule.optBoolean("armed", true))
            val nativeDate = nativeRule.optString("lastTriggeredDate", "")
            if (nativeDate.isNotEmpty()) out.put("lastTriggeredDate", nativeDate)
            val nativeTrigAt = nativeRule.optLong("lastTriggeredAt", 0L)
            if (nativeTrigAt > 0L) out.put("lastTriggeredAt", nativeTrigAt)
            val nativeBase = nativeRule.optDouble("baselineUnitRate", Double.NaN)
            if (nativeBase.isFinite() && nativeBase > 0.0) out.put("baselineUnitRate", nativeBase)
            val nativeRunAt = nativeRule.optLong("runtimeUpdatedAt", 0L)
            if (nativeRunAt > 0L) out.put("runtimeUpdatedAt", nativeRunAt)
          }
        }
      }
      merged.put(out)
    }
    return merged.toString()
  }

  fun syncAlertsFromUser(context: Context, incomingJson: String): String = synchronized(lock) {
    val existing = prefs(context).getString(KEY_ALERTS, "[]") ?: "[]"
    val merged = mergeAlertsForUserSync(incomingJson, existing)
    prefs(context).edit().putString(KEY_ALERTS, merged).commit()
    merged
  }

  fun saveAlertsJson(context: Context, json: String) = synchronized(lock) {
    prefs(context).edit().putString(KEY_ALERTS, json).commit()
  }

  fun readAlertsJson(context: Context): String = synchronized(lock) {
    prefs(context).getString(KEY_ALERTS, "[]") ?: "[]"
  }

  fun saveSettings(context: Context, language: String, theme: String, intervalMinutes: Int) = synchronized(lock) {
    val editor = prefs(context).edit()
    if (language in VALID_LANGUAGES) editor.putString(KEY_LANGUAGE, language)
    if (theme.isNotBlank()) editor.putString(KEY_THEME, theme)
    if (intervalMinutes in VALID_INTERVALS) editor.putInt(KEY_BG_INTERVAL, intervalMinutes)
    editor.commit()
  }

  fun readLanguage(context: Context): String = synchronized(lock) {
    val saved = prefs(context).getString(KEY_LANGUAGE, null)
    if (saved in VALID_LANGUAGES) return@synchronized saved!!
    val sys = context.resources.configuration.locales[0]?.language?.lowercase(Locale.US) ?: "en"
    when {
      sys.startsWith("ru") -> "ru"
      sys.startsWith("uz") -> "uz"
      else -> "en"
    }
  }

  fun readIntervalMinutes(context: Context): Int = synchronized(lock) {
    val value = prefs(context).getInt(KEY_BG_INTERVAL, 180)
    if (value in VALID_INTERVALS) value else 180
  }

  fun readScheduledInterval(context: Context): Int = synchronized(lock) {
    prefs(context).getInt(KEY_SCHEDULED_INTERVAL, 0)
  }

  fun saveScheduledInterval(context: Context, intervalMinutes: Int) = synchronized(lock) {
    prefs(context).edit().putInt(KEY_SCHEDULED_INTERVAL, intervalMinutes).commit()
  }

  fun saveWidgetConfig(context: Context, widgetId: Int, codes: List<String>, theme: String) = synchronized(lock) {
    prefs(context).edit()
      .putString("widget_codes_$widgetId", codes.joinToString(","))
      .putString("widget_theme_$widgetId", theme)
      .commit()
  }

  fun readWidgetCodes(context: Context, widgetId: Int, defaults: List<String>): List<String> = synchronized(lock) {
    val raw = prefs(context).getString("widget_codes_$widgetId", null) ?: return@synchronized defaults
    val parsed = raw.split(",").map { it.trim().uppercase(Locale.US) }.filter { CODE_RE.matches(it) }
    if (parsed.isNotEmpty()) parsed else defaults
  }

  fun readWidgetTheme(context: Context, widgetId: Int): String = synchronized(lock) {
    prefs(context).getString("widget_theme_$widgetId", "system") ?: "system"
  }

  fun deleteWidgetConfig(context: Context, widgetId: Int) = synchronized(lock) {
    prefs(context).edit()
      .remove("widget_codes_$widgetId")
      .remove("widget_theme_$widgetId")
      .commit()
  }

  fun migrateWidgetConfig(context: Context, oldId: Int, newId: Int) = synchronized(lock) {
    val p = prefs(context)
    val codes = p.getString("widget_codes_$oldId", null)
    val theme = p.getString("widget_theme_$oldId", null)
    if (codes != null || theme != null) {
      val editor = p.edit()
      if (codes != null) editor.putString("widget_codes_$newId", codes)
      if (theme != null) editor.putString("widget_theme_$newId", theme)
      editor.remove("widget_codes_$oldId").remove("widget_theme_$oldId").commit()
    }
  }

  fun countEnabledAlerts(context: Context): Int = synchronized(lock) {
    try {
      val arr = JSONArray(prefs(context).getString(KEY_ALERTS, "[]") ?: "[]")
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
