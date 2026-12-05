# InkLeaf 1.0 for Android
First public release. Download **InkLeaf-1.0.apk** from GitHub Releases and open it on an Android tablet. Existing preview users can choose **Update**.

Android 9+ tablet APK for handwriting, PDF annotation, audio and local notebooks. Uses Android System WebView and a native Activity with the system file picker and Android printing. Use an up-to-date Android System WebView. Storage is private to this app and separate from the browser edition. To migrate a notebook, export an editable .inkleaf backup in the browser and choose Restore backup in the app. Uninstalling erases local notebooks. Export copies before uninstalling.

The native manifest declares microphone permission for recording. There is no internet permission. The Activity serves bundled files at a virtual HTTPS origin and blocks external navigation. The app does not include cloud sync, OCR or AI. Imported PDF pages are rasterized. Third-party asset notices are in the vendor directory.

## Build and distribute
From a Linux or compatible development shell, install Android SDK Platform 35, Android SDK Build Tools 35.0.0, JDK 17 or later, and zip. Set ANDROID_HOME to the SDK and INKLEAF_KEYSTORE to your private .p12 file. Run ./build.sh and enter the keystore password at the signer's prompt. For a different signing identity create a new keystore with the alias inkleaf. A different identity cannot update the installed app in place. For future releases increment versionCode and versionName in the manifest and use the same signing key.

For GitHub, publish these sources and attach the signed APK to a release. Keep the private signing backup and password outside the repo and release assets. The first release was compiled using Eclipse ECJ 3.40 targeting Java 8, Android platform 35 and Android build tools 35.0.0. build.sh uses javac for a conventional local build. No private signing material is included here.
