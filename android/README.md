# NoteDeck for Android

This Android project launches the hosted NoteDeck site through a Trusted Web Activity. It uses the device’s browser for Google sign-in and the same NoteDeck account and library as the website.

The project uses JDK 17, Gradle 9.1, Android SDK 36, and Build Tools 36.0.0. With the SDK available through `ANDROID_HOME`, build the unsigned APK from the repository root with `gradle -p android assembleRelease`. Sign `android/app/build/outputs/apk/release/app-release-unsigned.apk` with Android’s `apksigner` and the NoteDeck signing key, then run `apksigner verify` on the signed file.

Keep the signing key and its password private. The public fingerprint in `public/.well-known/assetlinks.json` pairs the signed APK with the Render site. If a different key signs the app, Android needs the matching fingerprint served at `/.well-known/assetlinks.json` to open the site without the browser toolbar.
