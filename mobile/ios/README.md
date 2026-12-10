# Apple Health preview

Open `RVAHealthPreview.xcodeproj` in Xcode 16 or later. Select the account team's HealthKit-capable signing profile for `com.revitalizedacademy.health.preview` and run on a paired iPhone running iOS 16 or later. The app opens the unpublished PR #304 member preview. The project binds only that origin and asks HealthKit for read access to each selected category. It never requests write access.

Run the policy suite on macOS or Linux with `swift test --package-path mobile/ios`. A macOS SDK build can verify compilation with `xcodebuild -project mobile/ios/RVAHealthPreview.xcodeproj -target RVAHealthPreview -sdk iphoneos CODE_SIGNING_ALLOWED=NO build`. Actual Apple Health permission prompts, paired device sources, and progress receipts require a signed device build and a test account on the isolated preview.

The browser UI owns the authenticated client session and account consent. Native code keeps no Supabase tokens and returns only the selected health samples after an explicit sync. The reader uses Skin Temperature from sleeping wrist temperature, HRV as SDNN, and workout heart rate only when samples are associated with a recorded HealthKit workout. Steps and Apple Exercise Time use completed-day HealthKit aggregates rather than summing watch and phone samples separately. The recent data window and returned rows are bounded.

Blood pressure requires a paired systolic/diastolic correlation whose recorded device metadata identifies a supported cuff. Manually entered correlations, watch records, and unknown hardware are excluded. A cuff app that omits the manufacturer or model may leave manual entry as the available path. The bridge does not infer grants from the HealthKit authorization result. It reports which readings were returned by the store.
