# Совместимость v1.2

| Компонент | v1.1.0 | v1.2.0 |
| --- | --- | --- |
| React Native | 0.73.6 | 0.89.1 |
| React | 18.2.0 | 19.3.0 |
| Navigation / Bottom Tabs | 6.1.18 / 6.6.1 | 7.5.4 / 7.23.0 |
| Screens / Safe Area Context | 3.29.0 / 4.8.2 | 4.31.0 / 5.11.1 |
| AsyncStorage | 1.21.0 | 2.2.1, прежняя БД RKStorage |
| Hermes | Встроенный RN 0.73.6 | Из поставки RN 0.89.1, компилятор 260318099.0.9 |
| TypeScript / ESLint | 5.0.4 / 9.39.1 | 6.0.3 / 9.39.1 |
| Нативная архитектура | Legacy | New Architecture |
| Gradle / AGP | 8.3 / 8.1.1 | 9.4.1 / 9.2.1 |
| Kotlin | 1.8.0 | 2.3.21 в версии плагина и шаблона RN |
| JDK | 17 | 17 |
| NDK / CMake | Нативная сборка ядра не требовалась | 28.2.13676358 / 3.22.1 |
| SDK min / target / compile | 21 / 34 / 34 | 24 / 36 / 37 |
| Android Build Tools | 34.0.0 | 37.0.0, AGP загружает также 36.0.0 для библиотек |
| App ID / versionCode | com.temprn / 2 | com.temprn / 3 |

На дату выбора npm latest = 0.89.1. Версии Android взяты из шаблона и плагина RN, target закреплён на требуемом 36. RN требует React ^19.3.0. Tabs требует Navigation ^7.5.4, React ≥18.2, Screens ≥4 и Safe Area Context ≥4. AsyncStorage 2.2.1 допускает RN 0.89. Разрешение lockfile предшествовало чистой установке с --strict-peer-deps. Проверка npm ls --all прошла.

Источники для подбора версий. [RN Versions](https://reactnative.dev/versions), [шаблон](https://registry.npmjs.org/@react-native-community/template/-/template-0.89.1.tgz), [RN Gradle Plugin](https://registry.npmjs.org/@react-native/gradle-plugin/-/gradle-plugin-0.89.1.tgz), [Navigation Tabs](https://www.npmjs.com/package/@react-navigation/bottom-tabs/v/7.23.0), [Android 16 КБ](https://developer.android.com/guide/practices/page-sizes).
