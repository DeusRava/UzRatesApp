<div align="center">

# UzRates

**Privacy-first Android currency rates, commercial bank comparison, and exchange calculator for Uzbekistan**

**English** · [Русский](README.ru.md) · [Privacy Policy](https://github.com/DeusRava/UzRatesApp/blob/main/docs/google-play/PRIVACY-POLICY.md) · [Changelog](CHANGELOG.md)

![Status: v2.0.0 Release Candidate](https://img.shields.io/badge/release-v2.0.0--rc.1-f59e0b?style=flat-square)
![Platform: Android 7.0+](https://img.shields.io/badge/Android-7.0%2B%20(API%2024%E2%80%9336)-3ddc84?style=flat-square)
![React Native 0.89.1](https://img.shields.io/badge/React%20Native-0.89.1%20New%20Arch-61dafb?style=flat-square)
![Telemetry: Zero](https://img.shields.io/badge/telemetry-zero-10b981?style=flat-square)

</div>

> **Release Candidate Notice:** `v2.0.0-rc.1` (`io.github.deusrava.uzrates`, `versionCode 16`) is a **pre-release candidate** for testing and verification. It is **not** approved on Google Play, does **not** include a production upload signature, and several manual device regression checks remain open (see [Verified Test Results](#verified-test-results)).

---

## Overview

**UzRates** provides official Central Bank of Uzbekistan (CBU) exchange rates, live commercial bank quotes, historical rate charts, an offline currency converter, a fee-aware bank exchange calculator, home-screen widgets, and configurable rate alerts — with **zero accounts, zero ads, zero analytics, and zero backend servers**.

All amounts, favorites, alert rules, and preferences stay strictly on your device.

## Features

- **Official CBU Rates & Search:** All published CBU currencies with exact nominal normalization (`Rate / Nominal`), daily deltas, pinned favorites with custom ordering, offline cache with explicit rate effective date, and bundled offline flags.
- **Interactive Rate History:** `7D`, `30D`, `3M`, `6M`, and `1Y` charts directly from the CBU archive API with touch/button point inspection, min/max/average/delta statistics, sampled-date disclosures, and bounded local caching (`20` currencies × `120` dates).
- **Commercial Bank Comparison:** Direct HTTPS quotes from verified official public JSON APIs (**Hamkorbank**, **SQB**, **Xalq Banki**) grouped by exchange channel (`Cash`, `Card`, `Non-cash`) with per-provider failure isolation, spread validation, and freshness enforcement (stale `>48h` and unverified-timestamp quotes are excluded from "Best" rankings and savings calculations).
- **Bank Exchange Calculator:** Buy/sell × direct/reverse calculations, optional manual fixed and percentage fees, receipt reconciliation (`gross ± fees = net`), budget-safe reverse buy (`floor`), normalized CBU benchmark comparison, and cross-bank savings.
- **Offline Currency Converter:** Bi-directional conversion via `UZS` without intermediate rounding, quick-amount presets, swap, and one-tap copy.
- **Android Home-Screen Widgets:** Configurable `2×2` (single currency) and `4×2` (up to 4 currencies) widgets with independent theme selection (`System`, `Dark`, `Light`), stale-cache indicators, and deep-link navigation to currency details.
- **Rate Alerts & WorkManager Sync:** Upper/lower threshold and percentage-change rules with Kotlin ↔ TypeScript evaluation parity, `POST_NOTIFICATIONS` on-demand permission handling, and battery-friendly WorkManager background sync (`30m` / `1h` / `3h` / `6h` / `24h`) that automatically cancels itself when no widgets or active alerts exist.
- **Themes & Accessibility:** `System`, `Dark`, `Light`, and `AMOLED` palettes, tabular financial numerals, edge-to-edge layout (`targetSdk 36`), and `200%` font-scale support.

## Screenshots

Captured directly via ADB from `io.github.deusrava.uzrates` (`v2.0.0-rc.1`) on a physical Android device (`arm64-v8a-device`, `arm64-v8a`):

| CBU Rates | Currency Details & History | Commercial Banks | Converter | Settings & Alerts |
| :---: | :---: | :---: | :---: | :---: |
| ![CBU Rates](docs/screenshots/01-rates.png) | ![Currency Details](docs/screenshots/02-currency-details.png) | ![Commercial Banks](docs/screenshots/03-banks.png) | ![Converter](docs/screenshots/04-converter.png) | ![Settings](docs/screenshots/05-settings.png) |

## Supported Languages

- **Russian (`ru`)**
- **Uzbek — Latin (`uz`)**
- **English (`en`)**

Language is detected automatically from Android system settings and can be overridden at any time in **Settings**. Currency names, dates, numbers, widgets, and local notifications are localized across all three languages.

## Architecture

UzRates uses a single `RatesProvider` mounted above a 4-tab Bottom Navigation container (`Rates`, `Banks`, `Converter`, `Settings`), paired with a native Kotlin layer for widgets, alerts, and WorkManager background sync:

```text
App.tsx (ThemeProvider -> PreferencesProvider -> RatesProvider -> NavigationContainer)
├── JS / TypeScript layer (src/)
│   ├── utils/api.ts                # CBU JSON client, single-flight fetch, strict validation
│   ├── utils/history.ts            # CBU archive history, serialized cache queue (20x120)
│   ├── utils/banks.ts              # Hamkorbank / SQB / Xalq Banki clients, freshness & dedupe
│   ├── utils/exchangeCalculator.ts # 4-mode bank exchange calculator & monetary rounding
│   └── utils/alerts.ts             # Alert rule evaluation (parity-tested with Kotlin)
└── Native Android layer (android/app/src/main/java/com/temprn/)
    ├── NativeStore.kt              # Thread-safe SharedPreferences snapshot & alert storage
    ├── BackgroundSync.kt           # WorkManager CbuSyncWorker + AlertEngine + notifications
    ├── RateWidgets.kt              # 2x2 & 4x2 AppWidgetProviders + WidgetConfigActivity
    └── DevicePackage.kt            # React Native bridge (sync, deep links, app metadata)
```

For full technical details, ownership rules, and data-flow invariants, see [ARCHITECTURE.md](ARCHITECTURE.md).

## Technology Stack

| Layer | Technology |
| --- | --- |
| UI & Runtime | React Native `0.89.1` (New Architecture / Fabric / Hermes), React `19.3.0`, TypeScript `6.0.3` |
| Navigation | React Navigation `7.5.4` (Bottom Tabs `7.23.0`), `react-native-screens`, `react-native-safe-area-context` |
| Storage | `@react-native-async-storage/async-storage` `2.2.1` + native Kotlin `SharedPreferences` (`NativeStore`) |
| Background & Native | Kotlin, AndroidX WorkManager `2.10.0`, AppWidgets, R8 minification |
| Android Target | `minSdk 24` (Android 7.0), `targetSdk 36`, `compileSdk 37`, 16 KB ELF/ZIP page alignment (`extractNativeLibs="false"`) |
| Testing & Tooling | Node.js test runner (`tests/rates.test.cjs`), JUnit Kotlin JVM tests (`:app:testDebugUnitTest`), ESLint `9`, `bundletool 1.18.3` |

## Data Sources & Privacy

UzRates communicates directly over HTTPS with four public official endpoints — no proxy server, no API keys, no user identifiers, and no user amounts are ever transmitted:

1. **Central Bank of Uzbekistan:** `https://cbu.uz` (current rates, archive history, optional WorkManager sync)
2. **Hamkorbank:** `https://api-dbo.hamkorbank.uz` (commercial exchange rates)
3. **SQB (Uzpromstroybank):** `https://sqb.uz` (commercial exchange rates)
4. **Xalq Banki:** `https://xb.uz` (commercial exchange rates)

- **Privacy Policy (RU / UZ / EN):** [docs/google-play/PRIVACY-POLICY.md](https://github.com/DeusRava/UzRatesApp/blob/main/docs/google-play/PRIVACY-POLICY.md)
- **Permissions in release manifest:** `INTERNET`, `POST_NOTIFICATIONS` (Android 13+, optional), `ACCESS_NETWORK_STATE`, `WAKE_LOCK`, `RECEIVE_BOOT_COMPLETED`. Unused transitive `FOREGROUND_SERVICE` / `SystemForegroundService` entries from WorkManager are stripped via `tools:node="remove"`.

## Installation (Pre-Release Preview)

> **Package ID notice:** Starting with `v2.0.0-rc.1`, `applicationId` is `io.github.deusrava.uzrates` (separate from legacy `com.temprn` preview builds). It installs side-by-side without modifying or deleting `com.temprn` data.

1. Download `UzRates-2.0.0-arm64-v8a.apk` and `UzRates-2.0.0-arm64-v8a.apk.sha256` from the [v2.0.0-rc.1 Pre-Release](https://github.com/DeusRava/UzRatesApp/releases/tag/v2.0.0-rc.1).
2. Verify the SHA-256 checksum:
   ```powershell
   Get-FileHash -Algorithm SHA256 UzRates-2.0.0-arm64-v8a.apk
   ```
   ```bash
   sha256sum -c UzRates-2.0.0-arm64-v8a.apk.sha256
   ```
3. Install on an `arm64-v8a` Android 7.0+ device via ADB or Android package installer:
   ```powershell
   adb install -r UzRates-2.0.0-arm64-v8a.apk
   ```

*Note: This ARM64 Preview APK is signed with a preview debug certificate for testing only. The unsigned multi-ABI Release AAB is not attached to public GitHub releases.*

## Build Instructions

### Prerequisites

- Node.js `24.3+` (24 LTS), npm `11`
- JDK `17`
- Android SDK `37.0`, Build Tools `36.0.0` & `37.0.0`, NDK `28.2.13676358`, CMake `3.22.1`, `ANDROID_HOME` configured

### Verify & Test

```powershell
npm.cmd ci --ignore-scripts --strict-peer-deps
npm.cmd run check
.\android\gradlew.bat -p android :app:testDebugUnitTest --max-workers=3
```

### Build ARM64 Preview APK

```powershell
.\android\gradlew.bat -p android :app:assemblePreview :app:lintPreview '-PreactNativeArchitectures=arm64-v8a' --max-workers=3
$apk = 'android/app/build/outputs/apk/preview/app-preview.apk'
python scripts/verify-android.py --arm64-only $apk
& "$env:ANDROID_HOME/build-tools/37.0.0/zipalign.exe" -c -P 16 4 $apk
& "$env:ANDROID_HOME/build-tools/37.0.0/apksigner.bat" verify $apk
```

### Build Multi-ABI Release AAB

```powershell
.\android\gradlew.bat -p android :app:bundleRelease :app:lintRelease --max-workers=3
```

Release signing is configured externally via gitignored `android/keystore.properties` or environment variables (`UZRATES_STORE_FILE`, `UZRATES_STORE_PASSWORD`, `UZRATES_KEY_ALIAS`, `UZRATES_KEY_PASSWORD`). Without signing credentials, `bundleRelease` produces an unsigned AAB. Never commit keystores or passwords to Git.

On Linux/macOS, replace `npm.cmd` with `npm` and `.\android\gradlew.bat` with `bash android/gradlew`.

## Verified Test Results

### Automated & Artifact Verification (`v2.0.0-rc.1`)

| Check | Result | Details |
| --- | --- | --- |
| TypeScript (`tsc --noEmit`) & ESLint | **PASS** | `npm run check` clean (`0` errors) |
| JS/TS Unit & Contract Tests (`tests/rates.test.cjs`) | **PASS** | `41/41` passing (CBU validation, nominal math, history cache, bank freshness/dedupe, calculator rounding, i18n parity) |
| Kotlin JVM Unit Tests (`:app:testDebugUnitTest`) | **PASS** | `7/7` passing (shared Kotlin ↔ TS alert parity fixtures, `NativeStore` monotonicity, deep links, widget localization) |
| Dependency Security Audit (`npm audit`) | **PASS** | `0` vulnerabilities |
| Multi-ABI Release AAB (`app-release.aab`, unsigned) | **PASS** | `40.24 MiB`, `52` native libs across 4 ABIs, `verify-android.py` 16 KB ELF + Hermes OK, `bundletool 1.18.3 validate` PASS, `PAGE_ALIGNMENT_16K` PASS, no `FOREGROUND_SERVICE` |
| ARM64 Preview APK (`UzRates-2.0.0-arm64-v8a.apk`) | **PASS** | `17.80 MiB`, `verify-android.py --arm64-only` PASS, `zipalign -c -P 16 4` PASS, `apksigner verify` PASS |
| Device ADB Smoke (`arm64-v8a-device`, `arm64-v8a`) | **PASS** | Side-by-side install with `com.temprn`, cold start `178–185 ms` (`0` crashes in `logcat -b crash`), widget providers registered under `io.github.deusrava.uzrates`, deep links & invalid `WidgetConfigActivity` handled cleanly |

### Pending Manual Regression (Not Yet Completed)

The following items are **not yet completed** and remain required before any Google Play production submission:

- Interactive TalkBack screen-reader walkthrough across all tabs and bottom sheets
- Interactive modal + soft-keyboard layout verification at `200%` system font scale
- Manual placement and live update verification of `2×2` and `4×2` widgets on the Android home screen
- Manual `POST_NOTIFICATIONS` denial/re-grant flow, Doze/reboot WorkManager cycle, and physical airplane-mode offline test
- Production upload key generation (outside Git), signed AAB verification, and Google Play Console review

Full reports: [docs/testing/FINAL-REGRESSION.md](docs/testing/FINAL-REGRESSION.md) · [docs/HANDOFF.md](docs/HANDOFF.md) · [docs/GOOGLE-PLAY-READINESS.md](docs/GOOGLE-PLAY-READINESS.md)

## Documentation

- [Architecture](ARCHITECTURE.md)
- [Changelog](CHANGELOG.md)
- [Roadmap](ROADMAP.md)
- [Privacy Policy (RU / UZ / EN)](https://github.com/DeusRava/UzRatesApp/blob/main/docs/google-play/PRIVACY-POLICY.md)
- [Google Play Readiness](docs/GOOGLE-PLAY-READINESS.md) · [Data Safety Draft](docs/google-play/DATA-SAFETY.md) · [Release Checklist](docs/google-play/RELEASE-CHECKLIST.md)
- [Compatibility Matrix](docs/COMPATIBILITY-MATRIX.md) · [Bank API Research](docs/BANK-API-RESEARCH.md)
