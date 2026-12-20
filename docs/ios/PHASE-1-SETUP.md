# iOS Phase 1: Smoke-Test, CI-сборка и установка на устройство

Документ фиксирует конфигурацию окружения, сравнение инструментов подписи и установки `.ipa`, сборку неподписанного `.ipa` в GitHub Actions macOS, инструкции подписи бесплатной учётной записью Apple Personal Team и процедуры отката для Фазы 1 портирования UzRatesApp на iOS.

## 1. Окружение и ограничения

- **Ветка разработки:** `dev/ios-port` (создана от `main`).
- **Локальная хост-система:** Windows 11, WSL `3.0.5.0`, Ubuntu `24.04.5 LTS` (WSL2).
- **Целевое устройство:** `ios-test-device` (iPhone 18 Pro Max, iOS `27.3`, `arm64`).
- **Изоляция Android:** исходный код Android (`android/`), JS-логика (`src/`, `App.tsx`), `package.json` и Android CI (`.github/workflows/build.yml`) не изменяются.
- **Приватность и безопасность:**
  - Учётные данные Apple ID, сертификаты, provisioning-профили и токены не запрашиваются и не сохраняются в репозитории, скриптах или логах.
  - Идентификаторы личных устройств (UDID, серийные номера, имена устройств) не записываются в документацию и артефакты.
  - Apple SDK / `Xcode.xip` **не устанавливается** в WSL.
  - `3uFPSync` и платные сервисы подписи **не используются**.

## 2. Проверка официальных требований `xtool`

По официальной документации `xtool-org/xtool` для Linux и Windows (WSL2) требуются:

1. **WSL2 + проброс USB (`usbipd-win`)** для доступа к iPhone по USB из Linux (либо ретрансляция через Windows iTunes/usbmuxd).
2. **`usbmuxd`** (и рекомендуется `libimobiledevice-utils`) в Ubuntu.
3. **Swift Toolchain** для Linux (`swift.org/install/linux`).
4. **Официальный архив `Xcode.xip`** с портала Apple Developer, из которого `xtool setup` извлекает Darwin/iOS SDK.

**Вывод:** при ограничении *«не устанавливать Apple SDK в WSL»* `xtool` не может использоваться для локальной сборки (`xtool setup` / `xtool dev`), а для одной только подписи и установки уже собранного в CI `.ipa` добавляет лишнюю сложность (`usbipd-win` + `usbmuxd` + приватные API аутентификации в WSL).

## 3. Сравнение инструментов подписи и установки `.ipa` (Windows vs WSL)

| Инструмент | Среда | Открытый код | Нужен Apple SDK в WSL | Нужен `usbipd-win` | Free Apple Personal Team | Слоты приложений (из 3) | Оценка для Фазы 1 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Sideloadly** | Windows (native) | Нет (freeware) | Нет | Нет | Да (ввод Apple ID локально в GUI) | 0 служебных (только само приложение) | **Рекомендуется для быстрого smoke-теста** |
| **AltServer / AltStore** | Windows (native) | Да (`altstoreio/AltStore`) | Нет | Нет | Да (автообновление по Wi-Fi/USB) | 1 слот занимает AltStore | **Рекомендуемая open-source альтернатива** |
| **SideStore** | Windows (инициализация) + iPhone | Да | Нет | Нет | Да (обновление на iPhone через loopback VPN) | 1 слот занимает SideStore | Избыточно для Фазы 1 |
| **xtool** | WSL2 (Ubuntu) | Да (`xtool-org/xtool`) | **Да** (`Xcode.xip` для `xtool setup`) | Да | Да | 0 служебных | **Не подходит** при запрете Apple SDK в WSL |
| **zsign + pymobiledevice3** | WSL2 (Ubuntu) | Да | Нет | Да | **Нет** без отдельного получения `.p12`/`.mobileprovision` | 0 служебных | Требует готовый профиль/сертификат (недоступно для free Apple ID без Xcode/Anisette) |

### Выбранный подход для Фазы 1

1. **Сборка неподписанного `.ipa`:** GitHub Actions на раннере `macos-26` (`.github/workflows/ios-smoke.yml`) из минимального SwiftUI-проекта в `ios-smoke/`.
2. **Проверка структуры `.ipa`:** встроенный скрипт `scripts/verify-ios-ipa.py` (только стандартная библиотека Python 3, без внешних пакетов).
3. **Подпись и установка на `ios-test-device`:** нативный Windows-инструмент (**Sideloadly** или open-source **AltServer**) с бесплатным Apple Personal Team.
4. **Дополнительные пакеты в WSL:** **не требуются** (WSL остаётся чистым).

## 4. Состав smoke-приложения и CI-сборка

Файлы Фазы 1:
- `ios-smoke/project.yml` — конфигурация XcodeGen (`io.github.deusrava.uzrates.smoke`, `iOS 16.0+`, `arm64`, подпись отключена).
- `ios-smoke/Resources/Info.plist` — минимальный манифест приложения.
- `ios-smoke/Sources/UzRatesSmokeApp.swift` — SwiftUI-экран с версией сборки, версией iOS и ручной проверкой HTTPS-запроса к `https://cbu.uz/ru/arkhiv-kursov-valyut/json/` (USD).
- `scripts/verify-ios-ipa.py` — проверка ZIP-структуры, `Info.plist`, 64-битного Mach-O бинарника и отсутствия артефактов подписи (`embedded.mobileprovision`, `_CodeSignature/CodeResources`).
- `.github/workflows/ios-smoke.yml` — workflow GitHub Actions (`macos-26`), запускается вручную (`workflow_dispatch`) или при пуше изменений `ios-smoke/**` в ветку `dev/ios-port`.

### Запуск CI и скачивание неподписанного `.ipa` (после одобрения push)

```powershell
# 1. Отправка ветки dev/ios-port (только после явного подтверждения)
git push -u origin dev/ios-port

# 2. Ручной запуск workflow (если требуется)
gh workflow run ios-smoke.yml --ref dev/ios-port

# 3. Просмотр статуса запуска
gh run list --workflow=ios-smoke.yml --branch=dev/ios-port --limit 5

# 4. Скачивание артефакта в локальную временную папку
gh run download <RUN_ID> --name UzRatesSmoke-unsigned-ipa --dir .tmp-ios-smoke

# 5. Повторная локальная проверка неподписанного .ipa
python scripts/verify-ios-ipa.py .tmp-ios-smoke/UzRatesSmoke-unsigned.ipa
```

## 5. Подпись (Free Apple Personal Team) и установка на `ios-test-device`

### Требования на Windows (устанавливаются пользователем вручную)

> **Важно:** для Sideloadly и AltServer требуются **классические десктопные установщики** iTunes и iCloud с сайта Apple, а **не** версии из Microsoft Store (версии Store изолированы и не предоставляют Apple Mobile Device Support / Anisette).

1. Установите десктопную версию **iTunes for Windows (x64)** с официального сайта Apple.
2. Установите десктопную версию **iCloud for Windows** с официального сайта Apple (выполните вход в iCloud, если требуется локальный Anisette).
3. Перезагрузите Windows, откройте iTunes, подключите `ios-test-device` по USB и нажмите **«Доверять» (Trust)** на экране iPhone.
4. Установите выбранный инструмент подписи:
   - **Вариант A (Sideloadly, проще для smoke-теста):** установите Sideloadly x64 с официального сайта.
   - **Вариант B (AltServer, open-source):** установите AltServer с официального сайта AltStore.

### Ограничения бесплатного Apple Personal Team

- **Срок действия подписи:** 7 дней (далее требуется повторная подпись).
- **Лимит приложений:** не более 3 активных sideload-приложений одновременно на одном устройстве.
- **Лимит App ID:** до 10 App ID за скользящее окно 7 дней.
- **Рекомендация безопасности:** используйте отдельный тестовый Apple ID (не основной личный аккаунт).

### Пошаговая установка (Вариант A: Sideloadly)

1. Подключите `ios-test-device` по USB к Windows (доверьте компьютеру на iPhone).
2. Откройте Sideloadly, перетащите `UzRatesSmoke-unsigned.ipa` в окно приложения.
3. Убедитесь, что устройство выбрано в поле **iDevice**.
4. Введите тестовый Apple ID в поле **Apple account** (интерактивно в GUI; пароль и код 2FA запрашиваются напрямую приложением и нигде не сохраняются в проекте).
5. Нажмите **Start** и дождитесь статуса **Done**.

### Подготовка `ios-test-device` (iOS 27.3) к запуску

1. **Доверие профилю разработчика:**
   `Настройки` -> `Основные` -> `VPN и управление устройством` -> выберите профиль вашего Apple ID -> **Доверять**.
2. **Включение режима разработчика (Developer Mode):**
   `Настройки` -> `Конфиденциальность и безопасность` -> `Режим разработчика` -> включите тумблер и подтвердите перезагрузку iPhone.
3. Откройте **UzRates Smoke** на домашнем экране:
   - Проверьте отображение версии сборки, `io.github.deusrava.uzrates.smoke` и `iOS 27.3`.
   - Нажмите **Fetch USD Rate from cbu.uz** и убедитесь, что отображается актуальный курс USD и дата ЦБ.

## 6. Процедуры отката (Rollback)

### Откат изменений в репозитории

```powershell
# Вернуться на main и удалить локальную ветку dev/ios-port
git checkout main
git branch -D dev/ios-port

# Если ветка была отправлена в удалённый репозиторий (после подтверждения)
git push origin --delete dev/ios-port
```

Для точечного удаления артефактов Фазы 1 без удаления ветки:

```powershell
Remove-Item -Recurse -Force ios-smoke, docs/ios, .tmp-ios-smoke -ErrorAction SilentlyContinue
Remove-Item -Force .github/workflows/ios-smoke.yml, scripts/verify-ios-ipa.py -ErrorAction SilentlyContinue
```

### Откат на Windows и iPhone

1. **На `ios-test-device`:** удалите приложение **UzRates Smoke** с домашнего экрана; при необходимости удалите профиль разработчика в `Настройки` -> `Основные` -> `VPN и управление устройством` и отключите **Режим разработчика**.
2. **На Windows:** удалите Sideloadly (или AltServer), iCloud и iTunes через `Параметры` -> `Приложения` -> `Установленные приложения`.
3. **В WSL:** откат не требуется, так как пакеты и SDK в WSL не устанавливались.
