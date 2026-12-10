# ReVitalized Android wearable staging app

This Android app loads the member workspace from the #304 Netlify Deploy Preview. It makes selected read requests to Android Health Connect and returns normalized readings to the signed-in member page. The member page owns RVA consent, session handling and upload to the isolated Progress service.

## Build and verify

Use Android SDK Platform 36, Build Tools 35.0.0, JDK 17 or newer, and Gradle 8.11.1. Set `ANDROID_HOME` or Android Studio's SDK path.

```sh
cd mobile/android
gradle :app:assembleDebug :app:testDebugUnitTest
node --test tests/web-bridge.cjs
```

The debug APK is `app/build/outputs/apk/debug/app-debug.apk`. Use a synthetic account on an Android phone with a current Android System WebView and Health Connect. Health Connect is built into Android 14 and later. Compatible Android 9–13 devices need the Health Connect app. Exercise the member connect step, grant a subset of read permissions, sync test-store data, confirm sources in Progress, and repeat with a permission removed. The member browser fallback remains available when the native bridge is unavailable.

## Data mapping

- Resting pulse, pulse, RMSSD HRV, SpO₂, and respiratory rate use corresponding Health Connect records. Weight converts to pounds and requires a scale device type plus an automatic recording method. SpO₂ remains a percentage. The reader excludes explicitly manual individual records. Aggregate activity totals follow Health Connect's source aggregation.
- Sleep with stages records the asleep duration and total minutes per stage in the session. Sleep is dated when the session ends. A session without stages uses its reported duration and leaves stages blank.
- Step and activity totals use Health Connect's source-prioritized aggregation by local calendar day. Activity is recorded exercise time. The current day's total is partial and refreshes in place.
- Workout heart-rate values retain their timestamps when they fall inside a recorded exercise session. This requires permission for both heart rate and exercise. The app reads captured samples from Health Connect.
- Health Connect reports device-supplied skin temperature changes. An absolute skin temperature also requires a device-supplied baseline. Health Connect 1.1.0 has no direct BMI record.
- Blood pressure requires matching app, model and manufacturer for a recognized connected cuff with instrument-recorded provenance. Pairs share one source record ID and timestamp. The member can enter a cuff reading manually when the writer omits the required metadata.

Reads use a 30-day lookback at most. The bridge caps returned rows, retains both sides of a cuff pair, and reports when a result was capped. It scopes both its JavaScript injection and message listener to the exact preview origin and primary frame. The app requests read permissions only and holds no service key or native member credential.
