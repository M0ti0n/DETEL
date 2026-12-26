# DETEL for Android

A window to DETEL for a tablet at a machine. DETEL stays on the server: the app holds no drawings, programs, orders or rules of DETEL, and goes on working when
DETEL is updated. How to put it on a tablet is in the [INSTALLATION GUIDE](../INSTALLATION%20GUIDE/README.md) (Slovenian), what it does and why in
[docs/PLAN.md](../docs/PLAN.md), its changes in [CHANGES.md](CHANGES.md).

| | |
|---|---|
| `MainActivity.kt` | the one window: web view, waiting page, settings, dimming |
| `Pages.kt` | what the app's own pages are made of |
| `Health.kt` | asks the server's `/api/health` |
| `Lock.kt`, `Admin.kt` | device owner: locking, Home app, no lock screen, Android's updates at night; a forgotten PIN |
| `Address.kt`, `Pin.kt`, `Corner.kt` | rules without Android in them, with unit tests in `LogicTest.kt` |
| `tests/app_test.py` | the whole app on an emulator, with a made-up server |

## Building and testing

GitHub does it on every push that changes this folder (`.github/workflows/android.yml`): build, lint, unit tests, then `app_test.py` on an Android 14 emulator. The
debug APK is an artifact of the run. By hand, with a JDK 17 or newer and the Android SDK:

```
./gradlew lintDebug testDebugUnitTest assembleDebug
```

```
python3 tests/app_test.py app/build/outputs/apk/debug/app-debug.apk
```

The test needs a throwaway emulator with root (a system image without the Play Store), 1920 × 1080. It restarts it and makes the app its device owner.

A debug APK is signed with another key on every machine that builds it. Android does not install one over another, nor the release over it: take the lock off (settings,
*Odstrani zaklep tablice*), uninstall, and install again.

**Versions** are pinned in `build.gradle.kts`, `app/build.gradle.kts` and `gradle/wrapper/gradle-wrapper.properties`. Kotlin comes with the Android Gradle plugin. To raise
them, look up the current ones and let GitHub test. Two things to know:

- `targetSdk` stays 36. From 37 on, Android asks the user whether the app may reach the local network, and DETEL is nowhere else.
- The one library, `androidx.core`, is there for the full screen and for the keyboard above a full screen page: Android 10 and 11 to 16 each do it another way.

Debug builds take two extras, so that tests need not wait: `--ei dimMs` (milliseconds until the screen is dimmed) and `--ei lookMs` (between two looks for a new version).

## The signing key

Android installs an update only when it is signed with the same key as the app on the tablet. The owner makes the key once, on his own PC. **It never goes into the
repository, a chat or a log.**

> **Keep two copies of the file and of the password, in two places.** When they are lost, the app cannot be updated any more: on every tablet it has to be unlocked,
> removed and set up again.

On Windows 11, in PowerShell, one after the other:

1. Install Java, which has the tool for keys. Then close PowerShell and open it again.

```
winget install --id EclipseAdoptium.Temurin.21.JDK
```

2. Go to your documents.

```
cd $HOME\Documents
```

3. Make the key. It asks for a password twice: at least 6 characters, better 16 or more. Nothing shows while you type.

```
keytool -genkeypair -keystore detel-release.jks -alias detel -keyalg RSA -keysize 4096 -validity 20000 -dname "CN=DETEL"
```

4. Copy the file `detel-release.jks` to a second place, and write the password down in two places too.

5. Put the key on the clipboard as text.

```
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$PWD\detel-release.jks")) | Set-Clipboard
```

6. On GitHub open the repository → *Settings → Secrets and variables → Actions → New repository secret*, and make four:

| Name | Secret |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | paste what is on the clipboard |
| `ANDROID_KEYSTORE_PASSWORD` | the password |
| `ANDROID_KEY_ALIAS` | `detel` |
| `ANDROID_KEY_PASSWORD` | the same password |

7. Empty the clipboard.

```
Set-Clipboard " "
```

## A release

Only when the owner gives the go. `versionName` and `versionCode` in `app/build.gradle.kts` (both go up), the heading in `CHANGES.md`, then GitHub → Actions →
*Android* → *Run workflow* on `main`. It tests, signs and publishes `android-v0.1.0`.

**The app must never become GitHub's "latest" release:** the server's `install.sh` and `update.sh` take that one. The workflow makes it with `--latest=false` and checks it
afterwards.
