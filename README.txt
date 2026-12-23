GBC Soil Science — Student Notice Board
=========================================

Live website: https://soil-science-gbc.pages.dev/
GitHub repository: https://github.com/soil-science-gbc/bgc

Website files (Cloudflare Pages root):
- index.html
- style.css
- script.js
- sw.js
- manifest.webmanifest
- logo.png, icon-192.png, icon-512.png

Firebase security files:
- firestore.rules — publish separately in Firebase Console → Firestore Database → Rules.
- storage.rules — publish separately in Firebase Console → Storage → Rules.

Deployment:
- Cloudflare Pages deploys from the main branch.
- The site uses versioned CSS/JS assets and a versioned service-worker cache.
- Verify the production deployment before testing a release.

Important behaviour:
- Public notices are visible without login; posting requires an approved, verified student account.
- Student directory and polls are visible to approved students and admins.
- Routine and announcement data are read from Firestore.
- User choices and offline cache data are stored on the current device.

Security:
- Firebase web configuration in script.js is public client configuration, not a secret.
- Firestore and Storage security rules enforce access. Never rely on hidden buttons or frontend checks for security.
