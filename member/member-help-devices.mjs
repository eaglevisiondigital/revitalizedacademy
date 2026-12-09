export const deviceHelpArticles = [
  {
    slug: 'connect-apple-watch',
    category: 'devices',
    title: 'Connect an Apple Watch and check Apple Health sharing',
    summary: 'Pair your Apple Watch with your iPhone and see what it records in Apple Health. ReVitalized does not receive readings from Apple Health today.',
    keywords: ['connect my watch', 'connect my smartwatch', 'pair my watch', 'Apple Watch', 'Apple Health', 'HealthKit', 'iPhone watch', 'share Apple Health data', 'watch sync'],
    steps: [
      'Turn on your Apple Watch, keep it near your unlocked iPhone, and open the Watch app. If the pairing prompt appears on the iPhone, follow it. You can also start pairing from the Watch app.',
      'Follow the setup prompts on your iPhone and watch. Keep them close until setup and syncing finish.',
      'On your iPhone, open Health and find a metric such as Steps or Heart Rate. Check for a recent reading, then open Data Sources & Access on the metric page to see whether your watch is listed as a source.',
      'To review which apps can read your Apple Health data, tap your profile picture in Health and open Apps under Privacy. ReVitalized has no Apple Health sharing option today and does not import steps, heart rate, sleep, workouts, or other watch readings.',
      'Keep any values you want to review in Apple Health, or write them down. If your care-team conversation is available, you can share a value there manually. This shares a message and leaves your Progress metrics as they were.'
    ],
    related: ['connect-samsung-galaxy-watch', 'device-wont-sync', 'enter-readings-manually']
  },
  {
    slug: 'connect-samsung-galaxy-watch',
    category: 'devices',
    title: 'Connect a Samsung Galaxy Watch and Samsung Health',
    summary: 'Pair a compatible Galaxy Watch with your phone and confirm its readings in Samsung Health. No watch readings transfer to ReVitalized.',
    keywords: ['Samsung watch', 'Galaxy Watch', 'Samsung Health', 'Android watch', 'Galaxy Wearable', 'Health Connect', 'pair Samsung watch', 'sync Galaxy Watch'],
    steps: [
      'On a compatible phone, turn on Bluetooth and open Galaxy Wearable. Turn on the watch and keep it nearby.',
      'Start setup or add a device in Galaxy Wearable. Select your watch, confirm the pairing code if prompted, and finish setup.',
      'Open Samsung Health on the same phone. Review a metric your model records, such as Steps or Heart rate, and check that a recent reading appears.',
      'ReVitalized does not import readings through Samsung Health or Android Health Connect. If you want to discuss a reading with your care team, note the value, unit, and time and share it manually in your existing care-team conversation.'
    ],
    related: ['device-wont-sync', 'enter-readings-manually']
  },
  {
    slug: 'connect-fitbit',
    category: 'devices',
    title: 'Connect a Fitbit',
    summary: 'Set up your device in the Fitbit app and confirm it syncs there. ReVitalized does not import Fitbit activity or health readings.',
    keywords: ['Fitbit', 'Fitbit watch', 'Fitbit tracker', 'pair Fitbit', 'sync Fitbit', 'Fitbit data', 'fitness band'],
    steps: [
      'Charge your Fitbit, keep it near your phone, and turn on Bluetooth. Open the Fitbit app and sign in.',
      'Open the devices area in the Fitbit app and choose the option to add or set up a device. Select your model and follow the app prompts to pair it.',
      'Open the Fitbit app with the device nearby and wait for it to sync. Check that a recent reading appears for a metric your Fitbit tracks.',
      'ReVitalized does not import Fitbit steps, heart rate, sleep, workouts, or other readings. Keep the recording in Fitbit, or share a value manually in an available care-team conversation.'
    ],
    related: ['device-wont-sync', 'enter-readings-manually']
  },
  {
    slug: 'connect-garmin',
    category: 'devices',
    title: 'Connect a Garmin watch or tracker',
    summary: 'Pair your Garmin in Garmin Connect and confirm it syncs there. ReVitalized does not import Garmin activity or health readings.',
    keywords: ['Garmin', 'Garmin Connect', 'Garmin watch', 'Garmin tracker', 'pair Garmin', 'sync Garmin', 'Garmin data'],
    steps: [
      'Charge your Garmin, turn on Bluetooth on your phone, and sign in to Garmin Connect.',
      'Put the Garmin in pairing mode as directed by its manual. In Garmin Connect, open Garmin Devices, choose Add Device, and follow the prompts.',
      'Keep the device nearby and let Garmin Connect complete a sync. Open an activity or metric in Garmin Connect and check its latest date.',
      'ReVitalized does not import Garmin workouts, heart rate, steps, sleep, or other readings. If you want to discuss a value with your care team, write it down with the unit and time and share it manually in your existing conversation.'
    ],
    related: ['device-wont-sync', 'enter-readings-manually']
  },
  {
    slug: 'connect-heart-rate-monitor',
    category: 'devices',
    title: 'Connect a Bluetooth heart-rate or pulse monitor',
    summary: 'Pair a compatible monitor with its own app or receiver. ReVitalized does not connect to Bluetooth monitors or collect pulse automatically.',
    keywords: ['Bluetooth heart rate monitor', 'pulse monitor', 'heart rate strap', 'chest strap', 'pair heart monitor', 'Bluetooth sensor', 'heart rate bpm', 'resting heart rate'],
    steps: [
      'Use the monitor’s manual to find the supported app or receiver. Charge the monitor or check its battery, then wake or wear it as directed.',
      'If the monitor supports a phone app, turn on Bluetooth and use the app’s option to add a sensor or device. If it uses a watch or another receiver, start pairing on that receiver instead.',
      'Check that a pulse or heart-rate value in beats per minute appears on the monitor, receiver, or companion app.',
      'The ReVitalized member app has no Bluetooth pairing or pulse-reading field. To share a reading manually, note the beats per minute, when it was taken, and whether you were resting or active, then use your existing care-team conversation if available.'
    ],
    related: ['device-wont-sync', 'enter-readings-manually']
  },
  {
    slug: 'connect-pulse-oximeter',
    category: 'devices',
    title: 'Connect a pulse oximeter or record a reading',
    summary: 'Read your oxygen saturation and pulse on the oximeter or its companion app. ReVitalized does not import oximeter readings.',
    keywords: ['pulse oximeter', 'oximeter', 'blood oxygen', 'oxygen saturation', 'SpO2', 'finger monitor', 'Bluetooth oximeter', 'pulse ox'],
    steps: [
      'Check your oximeter’s instructions to see whether it supports Bluetooth. A standalone oximeter shows its readings on its own display.',
      'For a Bluetooth model, turn on Bluetooth on your phone and follow the manufacturer’s pairing instructions in its companion app. Confirm the reading appears there after measurement.',
      'When you have a reading, note oxygen saturation as a percentage, pulse in beats per minute, and the time you took it. Keep the two values separate.',
      'The ReVitalized member app cannot pair with an oximeter or record oxygen saturation or pulse in Progress. If your care-team conversation is available, you can share the recorded values there manually.'
    ],
    related: ['device-wont-sync', 'enter-readings-manually']
  },
  {
    slug: 'device-wont-sync',
    category: 'devices',
    title: 'Fix a device that will not sync',
    summary: 'Troubleshoot syncing between your device and its own app. ReVitalized does not automatically import readings from these devices.',
    keywords: ['device will not sync', 'watch won’t sync', 'device not syncing', 'watch data missing', 'sync failed', 'troubleshoot Bluetooth', 'why is my watch not updating'],
    steps: [
      'Open the device’s own app or receiver. Confirm the device is listed and check its last sync time or the time of the latest reading.',
      'Charge the device, keep it close to the phone, and turn on Bluetooth if the device uses it. Check the companion app’s permissions if the phone prompts you for access.',
      'Close and reopen the companion app, then use its sync option if available. If it still fails, restart the device and phone. Follow the manufacturer’s guidance before unpairing or resetting, since unsynced readings may be lost.',
      'If the reading appears in the device’s app, its sync worked. ReVitalized does not pull device readings into Progress. Keep a separate manual record or share the value with your care team in your existing conversation.'
    ],
    related: ['connect-apple-watch', 'connect-samsung-galaxy-watch', 'enter-readings-manually']
  },
  {
    slug: 'enter-readings-manually',
    category: 'devices',
    title: 'Keep or share readings manually without a connected device',
    summary: 'Use a private record for measurements you already have, and share them with your care team if you choose. The current Progress screen has no manual reading form.',
    keywords: ['enter readings manually', 'manual entry', 'log readings', 'no device', 'no watch', 'record pulse manually', 'add weight reading', 'manual health data', 'record blood oxygen'],
    steps: [
      'If you have a reading from a scale, a standalone monitor, or another source, write down the metric, value, unit, and date and time in a private record. If you have no measurement, leave the value blank.',
      'In ReVitalized, open More and choose Progress. The Metrics tab shows available recorded values. There is no field on this screen to add a reading.',
      'To share a reading with your team, open Coaching and look for Your care team. If Write a message is available, enter the value, unit, date, and any context you want to share, then choose Send message. The information appears in the conversation.',
      'For a scheduled habit, use its check-in on Home. A habit check-in records completion and does not add a numeric health reading to Progress.'
    ],
    related: ['device-wont-sync']
  }
];
