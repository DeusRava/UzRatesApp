# UzRatesApp 1.9.4 · передача (Фаза 3 и итоговая предрелизная регрессия)

## Рабочее дерево

- Проект `<repo-root>`.
- `v1.9.3` зафиксирован локальным коммитом `85d02c6` в ветке `dev/v1.9.3` (без тега и push).
- Разработка `v1.9.4` ведётся в ветке `dev/v1.9.4` (изменения Фазы 3 и отчёт регрессии в рабочем дереве, без тега и push).

## Завершено в v1.9.4 (Фаза 3 · P3-1–P3-3 и предрелизная регрессия)

- **Сопровождаемость (`P3-1`–`P3-3`)**:
  - Вынесена единая `bounded` в [api.ts](../src/utils/api.ts) и переиспользована в [banks.ts](../src/utils/banks.ts) и [history.ts](../src/utils/history.ts).
  - Удалены неиспользуемые `banks.fetchedTimeNote` ([i18n.ts](../src/utils/i18n.ts)) и `KEY_THEME` ([NativeStore.kt](../android/app/src/main/java/com/temprn/NativeStore.kt)).
  - Актуализированы [ARCHITECTURE.md](../ARCHITECTURE.md) и [GOOGLE-PLAY-READINESS.md](GOOGLE-PLAY-READINESS.md).
- **Итоговый отчёт регрессии**: создан [docs/testing/FINAL-REGRESSION.md](testing/FINAL-REGRESSION.md) со статусами `PASS` / `BLOCKED` / `NOT TESTED` и доказательствами по функциональности, нативной надёжности, безопасности, производительности и доступности.

## Проверки и APK

- `npm.cmd run check`: TypeScript (`tsc --noEmit`), ESLint и `41/41` тестов Node (`tests/rates.test.cjs`) — PASS.
- Kotlin JVM Unit Tests (`:app:testDebugUnitTest`): `7/7` PASS.
- `npm audit --omit=dev` и `npm audit --audit-level=high`: `0` уязвимостей.
- `git diff --check`: PASS.
- ARM64 Preview APK (версия `1.9.4`, `versionCode 15`, `com.temprn`):
  - Путь: `android\app\build\outputs\apk\arm64-preview\UzRates-1.9.4-arm64-v8a.apk`
  - Размер: `18 668 021` байт (`17.80 MiB` < `20 MiB`)
  - SHA-256: `C2D8225F2DA70133B957315E2EB7D9028C594BA96F1390184AC8047868285C41`
  - `verify-android.py --arm64-only`: `{'arm64-v8a': 13}` (PASS); `zipalign -c -P 16 4`: PASS; `apksigner verify --print-certs`: PASS (`9866aed2...`).
- **Проверка и замеры на устройстве (`android-test-device`, `arm64-v8a-device`)**:
  - `adb install -r` поверх `v1.9.3`: `Success` (`versionName=1.9.4`, `versionCode=15`, данные сохранены).
  - Холодный запуск (4 нормальных замера `144, 156, 161, 171 ms` + `170 ms` при `2.0`): медиана `158.5 ms` (`161 ms` по всем 5), `p95 = 171 ms`.
  - Кадры (`gfxinfo`): `119` кадров, `Janky frames: 2 (1.68%)`, `p50=7ms`, `p95=17ms`, `p99=44ms`.
  - Память (`meminfo`): `TOTAL PSS = 115 510 KB` (~`112.8 MiB`).
  - Ошибки Fabric/JS/crash (`logcat`): `0` ошибок, `logcat -b crash -d` пуст.
  - Исходный масштаб шрифта устройства `0.9` восстановлен после теста `2.0`.

## Вердикт готовности и оставшиеся блокеры (Фаза 4 — Release Gate)

**Google Play: NO-GO** (внутренний Preview готов; для публикации в Play требуется закрыть Фазу 4):
1. Утвердить `applicationId` (`com.temprn` vs `io.github.deusrava.uzrates`).
2. Настроить Play App Signing и upload key вне Git, собрать и проверить multi-ABI `release` AAB (`bundletool validate` + 16 КБ).
3. Удалить транзитивное `FOREGROUND_SERVICE` через `tools:node="remove"` (не используется `CbuSyncWorker`) и перепроверить на устройстве.
4. Завершить ручные проверки на устройстве (`NOT TESTED` в `FINAL-REGRESSION.md`: TalkBack, интерактивные модалки при 200% + клавиатура, виджеты с рабочего стола, Doze/офлайн).
5. Опубликовать Privacy Policy и заполнить Data Safety для всех 4 HTTPS-источников.
