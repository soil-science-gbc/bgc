Soil Science — Government Barishal College
=============================================
Live website: https://soil-science-gbc.pages.dev/
GitHub repository: https://github.com/soil-science-gbc/bgc
Latest Android APK: https://github.com/soil-science-gbc/bgc/releases/latest/download/GBC-Soil-Science.apk

The Android build now bundles the website files and Firebase SDK locally rather than loading the live website URL. Firestore IndexedDB persistence caches previously loaded documents and queues supported writes; queued changes sync when connectivity returns. First-time data loads and new server updates still require internet.
The Android welcome screen is full-screen and appears when the native app opens.
Firebase security: publish firestore.rules separately in Firebase Console → Firestore Database → Rules.
