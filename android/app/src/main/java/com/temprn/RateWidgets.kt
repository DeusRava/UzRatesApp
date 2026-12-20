package com.temprn

import android.app.Activity
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.os.Bundle
import android.view.View
import android.widget.Button
import android.widget.CheckBox
import android.widget.LinearLayout
import android.widget.RadioButton
import android.widget.RadioGroup
import android.widget.RemoteViews
import android.widget.ScrollView
import android.widget.TextView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import java.text.NumberFormat
import java.util.Locale
import kotlin.math.abs

object WidgetRenderer {
  private const val STALE_MS = 24L * 60 * 60 * 1000

  internal fun cbuLabel(lang: String): String = when (lang) {
    "ru" -> "ЦБ"
    "uz" -> "MB"
    else -> "CBU"
  }

  private fun isDark(context: Context, themePref: String): Boolean {
    return when (themePref) {
      "dark" -> true
      "light" -> false
      else -> (context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
    }
  }

  private fun formatRate(value: Double, lang: String): String {
    val locale = when (lang) {
      "ru" -> Locale("ru", "RU")
      "uz" -> Locale("uz", "UZ")
      else -> Locale.US
    }
    return NumberFormat.getNumberInstance(locale).apply {
      minimumFractionDigits = 2
      maximumFractionDigits = 2
    }.format(value)
  }

  private fun formatChange(diff: Double, lang: String): String {
    if (diff == 0.0) {
      return when (lang) {
        "ru" -> "0"
        "uz" -> "0"
        else -> "0"
      }
    }
    val sign = if (diff > 0) "+" else "−"
    return "$sign${formatRate(abs(diff), lang)}"
  }

  private fun openCurrencyPendingIntent(context: Context, code: String, reqCode: Int): PendingIntent {
    val intent = Intent(context, MainActivity::class.java).apply {
      action = "${context.packageName}.OPEN_WIDGET_${reqCode}_$code"
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
      putExtra(MainActivity.EXTRA_OPEN_CURRENCY, code)
    }
    return PendingIntent.getActivity(
      context,
      reqCode,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  fun updateCompact(
    context: Context,
    manager: AppWidgetManager,
    widgetId: Int,
    snapshot: NativeSnapshot = NativeStore.readSnapshot(context),
    lang: String = NativeStore.readLanguage(context),
  ) {
    val codes = NativeStore.readWidgetCodes(context, widgetId, listOf("USD"))
    val code = codes.firstOrNull() ?: "USD"
    val dark = isDark(context, NativeStore.readWidgetTheme(context, widgetId))
    val views = RemoteViews(context.packageName, R.layout.widget_compact)

    val textPrimary = Color.parseColor(if (dark) "#F0F4F2" else "#18241F")
    val textSecondary = Color.parseColor(if (dark) "#B8C5BF" else "#364840")
    val accent = Color.parseColor(if (dark) "#76D7BA" else "#136652")
    val up = Color.parseColor(if (dark) "#7DD9A9" else "#1C6748")
    val down = Color.parseColor(if (dark) "#F4AEB4" else "#9E3041")
    val warn = Color.parseColor(if (dark) "#F5CE84" else "#754600")

    views.setInt(R.id.widget_root, "setBackgroundResource", if (dark) R.drawable.widget_bg_dark else R.drawable.widget_bg_light)
    views.setTextColor(R.id.widget_code, accent)
    views.setTextColor(R.id.widget_rate, textPrimary)
    views.setTextColor(R.id.widget_date, textSecondary)
    views.setTextColor(R.id.widget_stale, warn)

    val rate = snapshot.rates.firstOrNull { it.code == code }
    val stale = snapshot.savedAt <= 0L || (System.currentTimeMillis() - snapshot.savedAt > STALE_MS)
    val staleLabel = when (lang) {
      "ru" -> "Кэш"
      "uz" -> "Kesh"
      else -> "Stale"
    }

    if (rate != null) {
      views.setTextViewText(R.id.widget_code, "${rate.nominal} ${rate.code}")
      views.setTextViewText(R.id.widget_rate, formatRate(rate.rate, lang))
      views.setTextViewText(R.id.widget_diff, "${formatChange(rate.diff, lang)} UZS")
      views.setTextColor(R.id.widget_diff, if (rate.diff > 0) up else if (rate.diff < 0) down else textSecondary)
      views.setTextViewText(R.id.widget_date, "${cbuLabel(lang)} · ${rate.date}")
      views.setViewVisibility(R.id.widget_stale, if (stale) View.VISIBLE else View.GONE)
      views.setTextViewText(R.id.widget_stale, staleLabel)
    } else {
      val noData = when (lang) {
        "ru" -> "Нет данных"
        "uz" -> "Ma'lumot yo'q"
        else -> "No data"
      }
      views.setTextViewText(R.id.widget_code, code)
      views.setTextViewText(R.id.widget_rate, "—")
      views.setTextViewText(R.id.widget_diff, noData)
      views.setTextColor(R.id.widget_diff, textSecondary)
      views.setTextViewText(R.id.widget_date, "UzRates")
      views.setViewVisibility(R.id.widget_stale, View.VISIBLE)
      views.setTextViewText(R.id.widget_stale, staleLabel)
    }

    views.setOnClickPendingIntent(R.id.widget_root, openCurrencyPendingIntent(context, code, widgetId * 10 + 1))
    manager.updateAppWidget(widgetId, views)
  }

  fun updateExtended(
    context: Context,
    manager: AppWidgetManager,
    widgetId: Int,
    snapshot: NativeSnapshot = NativeStore.readSnapshot(context),
    lang: String = NativeStore.readLanguage(context),
  ) {
    val codes = NativeStore.readWidgetCodes(context, widgetId, listOf("USD", "EUR", "RUB", "GBP")).take(4)
    val dark = isDark(context, NativeStore.readWidgetTheme(context, widgetId))
    val views = RemoteViews(context.packageName, R.layout.widget_extended)

    val textPrimary = Color.parseColor(if (dark) "#F0F4F2" else "#18241F")
    val textSecondary = Color.parseColor(if (dark) "#B8C5BF" else "#364840")
    val accent = Color.parseColor(if (dark) "#76D7BA" else "#136652")
    val up = Color.parseColor(if (dark) "#7DD9A9" else "#1C6748")
    val down = Color.parseColor(if (dark) "#F4AEB4" else "#9E3041")
    val warn = Color.parseColor(if (dark) "#F5CE84" else "#754600")

    views.setInt(R.id.widget_ext_root, "setBackgroundResource", if (dark) R.drawable.widget_bg_dark else R.drawable.widget_bg_light)
    views.setTextColor(R.id.widget_ext_title, accent)
    views.setTextColor(R.id.widget_ext_date, textSecondary)
    views.setTextColor(R.id.widget_ext_stale, warn)

    val stale = snapshot.savedAt <= 0L || (System.currentTimeMillis() - snapshot.savedAt > STALE_MS)
    val staleLabel = when (lang) {
      "ru" -> "Кэш"
      "uz" -> "Kesh"
      else -> "Stale"
    }
    val dateStr = snapshot.rates.firstOrNull()?.date ?: "—"
    views.setTextViewText(R.id.widget_ext_title, "UzRates · ${cbuLabel(lang)}")
    views.setTextViewText(R.id.widget_ext_date, dateStr)
    views.setViewVisibility(R.id.widget_ext_stale, if (stale) View.VISIBLE else View.GONE)
    views.setTextViewText(R.id.widget_ext_stale, staleLabel)

    val rowIds = arrayOf(
      intArrayOf(R.id.row0, R.id.row0_code, R.id.row0_rate, R.id.row0_diff),
      intArrayOf(R.id.row1, R.id.row1_code, R.id.row1_rate, R.id.row1_diff),
      intArrayOf(R.id.row2, R.id.row2_code, R.id.row2_rate, R.id.row2_diff),
      intArrayOf(R.id.row3, R.id.row3_code, R.id.row3_rate, R.id.row3_diff),
    )

    val byCode = snapshot.rates.associateBy { it.code }
    for (i in 0 until 4) {
      val (rowId, codeId, rateId, diffId) = rowIds[i]
      if (i < codes.size) {
        val code = codes[i]
        val rate = byCode[code]
        views.setViewVisibility(rowId, View.VISIBLE)
        views.setTextColor(codeId, textPrimary)
        views.setTextColor(rateId, textPrimary)
        if (rate != null) {
          views.setTextViewText(codeId, "${rate.nominal} ${rate.code}")
          views.setTextViewText(rateId, formatRate(rate.rate, lang))
          views.setTextViewText(diffId, formatChange(rate.diff, lang))
          views.setTextColor(diffId, if (rate.diff > 0) up else if (rate.diff < 0) down else textSecondary)
        } else {
          views.setTextViewText(codeId, code)
          views.setTextViewText(rateId, "—")
          views.setTextViewText(diffId, "—")
          views.setTextColor(diffId, textSecondary)
        }
        views.setOnClickPendingIntent(rowId, openCurrencyPendingIntent(context, code, widgetId * 10 + i + 2))
      } else {
        views.setViewVisibility(rowId, View.GONE)
      }
    }

    manager.updateAppWidget(widgetId, views)
  }

  fun updateAllWidgets(context: Context) {
    val manager = AppWidgetManager.getInstance(context)
    val compactIds = manager.getAppWidgetIds(ComponentName(context, CompactRateWidgetProvider::class.java))
    val extendedIds = manager.getAppWidgetIds(ComponentName(context, ExtendedRatesWidgetProvider::class.java))
    if (compactIds.isEmpty() && extendedIds.isEmpty()) return
    val snapshot = NativeStore.readSnapshot(context)
    val lang = NativeStore.readLanguage(context)
    for (id in compactIds) {
      updateCompact(context, manager, id, snapshot, lang)
    }
    for (id in extendedIds) {
      updateExtended(context, manager, id, snapshot, lang)
    }
  }
}

class CompactRateWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, appWidgetIds: IntArray) {
    for (id in appWidgetIds) WidgetRenderer.updateCompact(context, manager, id)
    BackgroundScheduler.syncSchedule(context)
  }

  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, widgetId: Int, newOptions: Bundle) {
    WidgetRenderer.updateCompact(context, manager, widgetId)
  }

  override fun onDeleted(context: Context, appWidgetIds: IntArray) {
    for (id in appWidgetIds) NativeStore.deleteWidgetConfig(context, id)
    BackgroundScheduler.syncSchedule(context)
  }

  override fun onRestored(context: Context, oldWidgetIds: IntArray, newWidgetIds: IntArray) {
    for (i in oldWidgetIds.indices) {
      if (i < newWidgetIds.size) NativeStore.migrateWidgetConfig(context, oldWidgetIds[i], newWidgetIds[i])
    }
    BackgroundScheduler.syncSchedule(context)
  }

  override fun onDisabled(context: Context) {
    BackgroundScheduler.syncSchedule(context)
  }
}

class ExtendedRatesWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, appWidgetIds: IntArray) {
    for (id in appWidgetIds) WidgetRenderer.updateExtended(context, manager, id)
    BackgroundScheduler.syncSchedule(context)
  }

  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, widgetId: Int, newOptions: Bundle) {
    WidgetRenderer.updateExtended(context, manager, widgetId)
  }

  override fun onDeleted(context: Context, appWidgetIds: IntArray) {
    for (id in appWidgetIds) NativeStore.deleteWidgetConfig(context, id)
    BackgroundScheduler.syncSchedule(context)
  }

  override fun onRestored(context: Context, oldWidgetIds: IntArray, newWidgetIds: IntArray) {
    for (i in oldWidgetIds.indices) {
      if (i < newWidgetIds.size) NativeStore.migrateWidgetConfig(context, oldWidgetIds[i], newWidgetIds[i])
    }
    BackgroundScheduler.syncSchedule(context)
  }

  override fun onDisabled(context: Context) {
    BackgroundScheduler.syncSchedule(context)
  }
}

class WidgetConfigActivity : Activity() {
  private var appWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID
  private var isExtended = false

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    setResult(RESULT_CANCELED)
    appWidgetId = intent?.extras?.getInt(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
      ?: AppWidgetManager.INVALID_APPWIDGET_ID
    if (appWidgetId == AppWidgetManager.INVALID_APPWIDGET_ID) {
      finish()
      return
    }
    val manager = AppWidgetManager.getInstance(this)
    val info = manager.getAppWidgetInfo(appWidgetId)
    val provider = info?.provider
    val isCompact = provider?.packageName == packageName && provider?.className == CompactRateWidgetProvider::class.java.name
    isExtended = provider?.packageName == packageName && provider?.className == ExtendedRatesWidgetProvider::class.java.name
    if (!isCompact && !isExtended) {
      finish()
      return
    }
    val maxSelect = if (isExtended) 4 else 1
    val lang = NativeStore.readLanguage(this)

    val snapshot = NativeStore.readSnapshot(this)
    val mainOrder = listOf("USD", "EUR", "RUB", "GBP", "CNY", "KZT", "TRY", "AED", "JPY", "CHF")
    val available = if (snapshot.rates.isNotEmpty()) {
      val set = snapshot.rates.map { it.code }.toSet()
      mainOrder.filter { it in set } + snapshot.rates.map { it.code }.filter { it !in mainOrder }
    } else mainOrder

    val defaultCodes = if (isExtended) listOf("USD", "EUR", "RUB", "GBP") else listOf("USD")
    val initialSelected = NativeStore.readWidgetCodes(this, appWidgetId, defaultCodes).take(maxSelect).toMutableList()
    val initialTheme = NativeStore.readWidgetTheme(this, appWidgetId)

    val isDark = (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
    val bgColor = Color.parseColor(if (isDark) "#101413" else "#F4F7F5")
    val textPrimary = Color.parseColor(if (isDark) "#F0F4F2" else "#18241F")
    val textSecondary = Color.parseColor(if (isDark) "#B8C5BF" else "#364840")
    val accentBg = Color.parseColor(if (isDark) "#76D7BA" else "#136652")
    val accentText = Color.parseColor(if (isDark) "#10241D" else "#FFFFFF")

    WindowCompat.setDecorFitsSystemWindows(window, false)
    val insetsController = WindowCompat.getInsetsController(window, window.decorView)
    insetsController.isAppearanceLightStatusBars = !isDark
    insetsController.isAppearanceLightNavigationBars = !isDark

    val pad = (16 * resources.displayMetrics.density).toInt()
    val minTouchHeight = (48 * resources.displayMetrics.density).toInt()
    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(pad, pad, pad, pad)
      setBackgroundColor(bgColor)
    }
    ViewCompat.setOnApplyWindowInsetsListener(root) { v, windowInsets ->
      val bars = windowInsets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
      v.setPadding(pad + bars.left, pad + bars.top, pad + bars.right, pad + bars.bottom)
      windowInsets
    }

    val titleText = when (lang) {
      "ru" -> if (isExtended) "Настройка виджета 4×2 (до 4 валют)" else "Настройка виджета 2×2 (1 валюта)"
      "uz" -> if (isExtended) "4×2 vidjet sozlamalari (4 tagacha)" else "2×2 vidjet sozlamalari (1 valyuta)"
      else -> if (isExtended) "Configure 4×2 widget (up to 4)" else "Configure 2×2 widget (1 currency)"
    }
    root.addView(TextView(this).apply {
      text = titleText
      textSize = 20f
      setTextColor(textPrimary)
      setPadding(0, 0, 0, pad / 2)
    })

    val themeGroup = RadioGroup(this).apply { orientation = RadioGroup.HORIZONTAL }
    val themes = listOf(
      "system" to when (lang) { "ru" -> "Системная"; "uz" -> "Tizim"; else -> "System" },
      "dark" to when (lang) { "ru" -> "Тёмная"; "uz" -> "Tungi"; else -> "Dark" },
      "light" to when (lang) { "ru" -> "Светлая"; "uz" -> "Kunduzgi"; else -> "Light" },
    )
    val themeButtons = HashMap<Int, String>()
    for ((key, label) in themes) {
      val rb = RadioButton(this).apply {
        id = View.generateViewId()
        text = label
        setTextColor(textSecondary)
        minHeight = minTouchHeight
        isChecked = key == initialTheme
      }
      themeButtons[rb.id] = key
      themeGroup.addView(rb)
    }
    root.addView(themeGroup)

    val listLayout = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
    val checkBoxes = ArrayList<Pair<String, CheckBox>>()
    for (code in available) {
      val cb = CheckBox(this).apply {
        text = code
        textSize = 16f
        setTextColor(textPrimary)
        minHeight = minTouchHeight
        isChecked = code in initialSelected
      }
      cb.setOnCheckedChangeListener { _, isChecked ->
        if (isChecked) {
          if (maxSelect == 1) {
            for ((otherCode, otherCb) in checkBoxes) {
              if (otherCode != code && otherCb.isChecked) otherCb.isChecked = false
            }
          } else {
            val checkedCount = checkBoxes.count { it.second.isChecked }
            if (checkedCount > maxSelect) cb.isChecked = false
          }
        }
      }
      checkBoxes.add(code to cb)
      listLayout.addView(cb)
    }

    val scroll = ScrollView(this).apply {
      layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f)
      addView(listLayout)
    }
    root.addView(scroll)

    val saveBtn = Button(this).apply {
      text = when (lang) { "ru" -> "Сохранить"; "uz" -> "Saqlash"; else -> "Save" }
      minHeight = minTouchHeight
      setBackgroundColor(accentBg)
      setTextColor(accentText)
      setOnClickListener {
        val chosen = checkBoxes.filter { it.second.isChecked }.map { it.first }.take(maxSelect)
        val finalCodes = if (chosen.isNotEmpty()) chosen else defaultCodes
        val chosenTheme = themeButtons[themeGroup.checkedRadioButtonId] ?: "system"
        NativeStore.saveWidgetConfig(this@WidgetConfigActivity, appWidgetId, finalCodes, chosenTheme)
        if (isExtended) WidgetRenderer.updateExtended(this@WidgetConfigActivity, manager, appWidgetId)
        else WidgetRenderer.updateCompact(this@WidgetConfigActivity, manager, appWidgetId)
        BackgroundScheduler.syncSchedule(this@WidgetConfigActivity)
        setResult(RESULT_OK, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId))
        finish()
      }
    }
    root.addView(saveBtn)
    setContentView(root)
  }
}
