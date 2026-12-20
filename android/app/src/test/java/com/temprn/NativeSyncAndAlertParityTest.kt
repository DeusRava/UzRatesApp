package com.temprn

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.io.File

class NativeSyncAndAlertParityTest {

  private fun loadSharedParityFixture(): JSONObject {
    val candidates = listOf(
      File("../../tests/fixtures/alert-parity.json"),
      File("tests/fixtures/alert-parity.json"),
    )
    val file = candidates.firstOrNull { it.exists() }
      ?: error("Shared fixture alert-parity.json not found from ${File(".").absolutePath}")
    return JSONObject(file.readText(Charsets.UTF_8))
  }

  @Test
  fun alertEvaluationMatchesSharedParityFixtures() {
    val fixture = loadSharedParityFixture()
    val cases = fixture.getJSONArray("cases")
    assertTrue("Expected parity test cases", cases.length() >= 5)

    for (i in 0 until cases.length()) {
      val tc = cases.getJSONObject(i)
      val name = tc.getString("name")
      val nowMs = tc.getLong("nowMs")
      val savedAt = tc.getLong("savedAt")
      val canNotify = tc.getBoolean("canNotify")

      val ratesArr = tc.getJSONArray("rates")
      val rates = ArrayList<NativeRate>(ratesArr.length())
      for (rIdx in 0 until ratesArr.length()) {
        val r = ratesArr.getJSONObject(rIdx)
        rates.add(
          NativeRate(
            code = r.getString("code"),
            rate = r.getDouble("rate"),
            nominal = r.getInt("nominal"),
            diff = r.getDouble("diff"),
            date = r.getString("date"),
            name = r.optString("name", r.getString("code")),
            nameRu = r.optString("nameRu", r.getString("code")),
            nameUz = r.optString("nameUz", ""),
          )
        )
      }

      val rulesJson = tc.getJSONArray("rules").toString()
      val result = AlertEngine.evaluateRules(rulesJson, NativeSnapshot(rates, savedAt), nowMs, canNotify)

      val expectedIds = tc.getJSONArray("expectedTriggerIds")
      assertEquals("$name: trigger count", expectedIds.length(), result.triggers.size)
      for (tIdx in 0 until expectedIds.length()) {
        assertEquals("$name: trigger[$tIdx]", expectedIds.getString(tIdx), result.triggers[tIdx].ruleId)
      }

      val actualRules = JSONArray(result.updatedJson)
      val expectedRules = tc.getJSONArray("expectedRules")
      assertEquals("$name: rules count", expectedRules.length(), actualRules.length())
      for (uIdx in 0 until expectedRules.length()) {
        val exp = expectedRules.getJSONObject(uIdx)
        val act = actualRules.getJSONObject(uIdx)
        assertEquals("$name: rule id", exp.getString("id"), act.getString("id"))
        assertEquals("$name: armed", exp.getBoolean("armed"), act.getBoolean("armed"))
        if (exp.has("lastTriggeredDate")) {
          assertEquals("$name: lastTriggeredDate", exp.getString("lastTriggeredDate"), act.optString("lastTriggeredDate", ""))
        } else {
          assertEquals("$name: no lastTriggeredDate", "", act.optString("lastTriggeredDate", ""))
        }
        if (exp.has("baselineUnitRate")) {
          assertEquals("$name: baselineUnitRate", exp.getDouble("baselineUnitRate"), act.getDouble("baselineUnitRate"), 1e-9)
        }
        if (exp.has("runtimeUpdatedAt")) {
          assertEquals("$name: runtimeUpdatedAt", exp.getLong("runtimeUpdatedAt"), act.optLong("runtimeUpdatedAt", 0L))
        }
      }
    }
  }

  @Test
  fun alertEvaluationRejectsOutOfBoundsThresholds() {
    val now = 1797681600000L
    val snapshot = NativeSnapshot(
      listOf(NativeRate("USD", 12500.0, 1, 500.0, "19.12.2026", "US Dollar", "Доллар США", "")),
      now,
    )
    val rules = JSONArray().apply {
      put(JSONObject().apply {
        put("id", "bad_pct"); put("code", "USD"); put("type", "percentChange")
        put("threshold", 1500.0); put("baselineUnitRate", 1.0); put("enabled", true); put("armed", true)
      })
      put(JSONObject().apply {
        put("id", "bad_max"); put("code", "USD"); put("type", "below")
        put("threshold", 1_000_000_000_000.0); put("enabled", true); put("armed", true)
      })
    }
    val res = AlertEngine.evaluateRules(rules.toString(), snapshot, now, true)
    assertTrue(res.triggers.isEmpty())
    assertFalse(res.changed)
  }

  @Test
  fun parseCbuFeedRejectsInvalidAndAcceptsValidNominalRates() {
    val valid = """
      [
        {"Ccy":"USD","Rate":"12100.50","Nominal":"1","Diff":"10.25","Date":"19.12.2026","CcyNm_RU":"Доллар США","CcyNm_EN":"US Dollar","CcyNm_UZ":"AQSH dollari"},
        {"Ccy":"IDR","Rate":"6.59","Nominal":"10","Diff":"-0.01","Date":"19.12.2026","CcyNm_RU":"Рупия","CcyNm_EN":"Rupiah","CcyNm_UZ":"Rupiya"}
      ]
    """.trimIndent()
    val parsed = NativeStore.parseCbuFeed(valid)
    assertEquals(2, parsed.size)
    assertEquals(0.659, parsed[1].unitRate, 1e-9)

    val invalidPayloads = listOf(
      "[]",
      """[{"Ccy":"EUR","Rate":"13000","Nominal":"1","Diff":"0","Date":"19.12.2026"}]""", // missing USD
      """[{"Ccy":"USD","Rate":"1e4","Nominal":"1","Diff":"0","Date":"19.12.2026"}]""", // scientific notation
      """[{"Ccy":"USD","Rate":"12100","Nominal":"1","Diff":"0","Date":"31.02.2026"}]""", // invalid calendar date
      """[{"Ccy":"USD","Rate":"12100","Nominal":"1","Diff":"0","Date":"19.12.2026"},{"Ccy":"EUR","Rate":"13000","Nominal":"1","Diff":"0","Date":"18.12.2026"}]""", // mixed dates
    )
    for (bad in invalidPayloads) {
      try {
        NativeStore.parseCbuFeed(bad)
        fail("Expected rejection for payload: $bad")
      } catch (_: IllegalArgumentException) {
        // expected
      }
    }
  }

  @Test
  fun snapshotMonotonicityRejectsOlderAndTruncatedFeeds() {
    val usd19 = NativeRate("USD", 12100.0, 1, 0.0, "19.12.2026", "US Dollar", "Доллар США", "")
    val eur19 = NativeRate("EUR", 13100.0, 1, 0.0, "19.12.2026", "Euro", "Евро", "")
    val usd18 = NativeRate("USD", 12000.0, 1, 0.0, "18.12.2026", "US Dollar", "Доллар США", "")
    val eur18 = NativeRate("EUR", 13000.0, 1, 0.0, "18.12.2026", "Euro", "Евро", "")
    val usd20 = NativeRate("USD", 12200.0, 1, 100.0, "20.12.2026", "US Dollar", "Доллар США", "")
    val eur20 = NativeRate("EUR", 13200.0, 1, 100.0, "20.12.2026", "Euro", "Евро", "")

    val existing = NativeSnapshot(listOf(usd19, eur19), 2000L)

    // Chronologically regressive date rejected
    assertFalse(NativeStore.shouldAcceptSnapshot(NativeSnapshot(listOf(usd18, eur18), 5000L), existing))
    // Truncated single-currency feed rejected
    assertFalse(NativeStore.shouldAcceptSnapshot(NativeSnapshot(listOf(usd20), 5000L), existing))
    // Older savedAt on same date rejected
    assertFalse(NativeStore.shouldAcceptSnapshot(NativeSnapshot(listOf(usd19, eur19), 1000L), existing))
    // Newer savedAt on same date accepted
    assertTrue(NativeStore.shouldAcceptSnapshot(NativeSnapshot(listOf(usd19, eur19), 3000L), existing))
    // Newer CBU date with full list accepted
    assertTrue(NativeStore.shouldAcceptSnapshot(NativeSnapshot(listOf(usd20, eur20), 3000L), existing))
  }

  @Test
  fun mergeAlertsPreservesNativeRearmingTriggersAndUserSettings() {
    val existingNative = """
      [
        {"id":"rearmed","code":"USD","type":"above","threshold":12050,"enabled":true,"armed":true,"lastTriggeredDate":"19.12.2026","lastTriggeredAt":1000,"runtimeUpdatedAt":2000},
        {"id":"triggered","code":"EUR","type":"below","threshold":13000,"enabled":true,"armed":false,"lastTriggeredDate":"20.12.2026","lastTriggeredAt":3000,"runtimeUpdatedAt":3000},
        {"id":"edited","code":"USD","type":"above","threshold":12050,"enabled":true,"armed":false,"lastTriggeredDate":"19.12.2026","lastTriggeredAt":1000,"runtimeUpdatedAt":2000}
      ]
    """.trimIndent()

    // JS sends stale armed=false for 'rearmed', stale armed=true + enabled=false toggle for 'triggered',
    // and updated threshold=12500 for 'edited'.
    val incomingJs = """
      [
        {"id":"rearmed","code":"USD","type":"above","threshold":12050,"enabled":true,"armed":false,"lastTriggeredDate":"19.12.2026","lastTriggeredAt":1000,"runtimeUpdatedAt":1000},
        {"id":"triggered","code":"EUR","type":"below","threshold":13000,"enabled":false,"armed":true},
        {"id":"edited","code":"USD","type":"above","threshold":12500,"enabled":true,"armed":true,"configUpdatedAt":4000}
      ]
    """.trimIndent()

    val merged = JSONArray(NativeStore.mergeAlertsForUserSync(incomingJs, existingNative))
    assertEquals(3, merged.length())

    // Rearmed rule retains armed=true and runtimeUpdatedAt=2000
    val r0 = merged.getJSONObject(0)
    assertTrue(r0.getBoolean("armed"))
    assertEquals(2000L, r0.getLong("runtimeUpdatedAt"))

    // Triggered rule retains user's enabled=false toggle AND native armed=false + trigger history
    val r1 = merged.getJSONObject(1)
    assertFalse(r1.getBoolean("enabled"))
    assertFalse(r1.getBoolean("armed"))
    assertEquals("20.12.2026", r1.getString("lastTriggeredDate"))
    assertEquals(3000L, r1.getLong("lastTriggeredAt"))

    // Edited rule keeps new threshold and armed=true without copying stale runtime state
    val r2 = merged.getJSONObject(2)
    assertEquals(12500.0, r2.getDouble("threshold"), 1e-9)
    assertTrue(r2.getBoolean("armed"))
  }

  @Test
  fun deepLinkPendingCurrencyValidatesConsumesOnceAndSupportsRepeats() {
    // Drain any prior state
    MainActivity.consumePendingCurrency()

    // Invalid and UZS codes are rejected
    assertEquals(null, MainActivity.setPendingCurrency(null))
    assertEquals(null, MainActivity.setPendingCurrency(""))
    assertEquals(null, MainActivity.setPendingCurrency("UZS"))
    assertEquals(null, MainActivity.setPendingCurrency("US"))
    assertEquals(null, MainActivity.setPendingCurrency("123"))
    assertEquals(null, MainActivity.consumePendingCurrency())

    // Valid code is normalized and consumed exactly once
    assertEquals("EUR", MainActivity.setPendingCurrency(" eur "))
    assertEquals("EUR", MainActivity.consumePendingCurrency())
    assertEquals(null, MainActivity.consumePendingCurrency())

    // Repeated intent for the same currency works cleanly
    assertEquals("EUR", MainActivity.setPendingCurrency("EUR"))
    assertEquals("EUR", MainActivity.consumePendingCurrency())
    assertEquals(null, MainActivity.consumePendingCurrency())
  }

  @Test
  fun widgetCbuLabelIsLocalizedAcrossRuUzEn() {
    assertEquals("ЦБ", WidgetRenderer.cbuLabel("ru"))
    assertEquals("MB", WidgetRenderer.cbuLabel("uz"))
    assertEquals("CBU", WidgetRenderer.cbuLabel("en"))
  }
}
