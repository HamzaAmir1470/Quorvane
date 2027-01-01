# Quorvane for Android

A small Android app that opens your Quorvane site full screen inside the phone's Chrome (a Trusted Web Activity).
It runs in Chrome itself, so your Chrome sign-ins, cookies and "Sign in with Google" all work. Google blocks its
sign-in inside an app's built-in WebView, which is why the app does not use one.

- On first launch the app asks for your site's address, for example `https://app.your-domain.com`. Hold the app icon
  and choose **Change server** to change it later. A build made with `SITE_URL` opens that address straight away.
- The phone needs Chrome (or another browser with Custom Tabs, such as Edge, Samsung Internet or Brave).
- Trading runs on your engine server, not on the phone. Closing the app stops nothing.
- `localhost` on your computer is not reachable from the phone. Use your public HTTPS address. For a test on the same
  Wi-Fi you can enter `http://<your computer's local IP>:3000`, which opens with the address bar.

## Hide the address bar (Digital Asset Links)

Chrome hides the address bar only when the site confirms that the app belongs to it:

1. Get the SHA-256 fingerprint of the key that signed your APK:
   `apksigner verify --print-certs quorvane.apk` or `keytool -list -v -keystore quorvane.jks`.
2. Set `ANDROID_CERT_SHA256=<fingerprint>` in the web app's environment (comma separate several keys) and redeploy.
3. Open `https://your-domain/.well-known/assetlinks.json` and check that it lists `com.quorvane.app` and the fingerprint.

The preview APK delivered with this release is signed with a preview key. Its fingerprint is:
`5A:8D:0E:9E:10:D1:76:7E:D2:07:55:BA:1F:70:88:42:14:8C:85:DE:08:AD:44:F2:98:92:4E:BC:7B:81:BF:35`

## Build your own signed APK

Make your own key once and keep it safe and private. Every future update must be signed with the same key.

```bash
keytool -genkeypair -keystore quorvane.jks -alias quorvane -keyalg RSA -keysize 3072 -validity 9125
```

**With GitHub Actions (recommended).** Add the repository secrets `ANDROID_KEYSTORE_BASE64` (the output of
`base64 -w0 quorvane.jks`), `ANDROID_KEYSTORE_PASSWORD` and `ANDROID_KEY_ALIAS` (`quorvane`). Optionally add the
repository variable `SITE_URL`. Then open **Actions > Android app > Run workflow**. The APK and a Play Store bundle
(`.aab`) are attached to the run.

**With Android Studio or Gradle.** Open the `android` folder, or run
`ANDROID_KEYSTORE=quorvane.jks ANDROID_KEYSTORE_PASSWORD=... gradle assembleRelease`.

**Without Gradle** (Ubuntu): `sudo apt-get install aapt dalvik-exchange zipalign apksigner`, then
`ANDROID_JAR=<platforms/android-34/android.jar> ANDROID_KEYSTORE=quorvane.jks ANDROID_KEYSTORE_PASSWORD=... ./build-apk.sh`.
This is how the preview APK was built.

## Play Store

Upload the `.aab` from the GitHub workflow. Play App Signing re-signs the app with Google's key, so also add the
"App signing key certificate" SHA-256 from Play Console to `ANDROID_CERT_SHA256`. Trading apps face extra review at
Google Play, and a financial-services declaration may be needed.
