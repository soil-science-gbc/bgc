BGC Soil Science — Student Notice Board (v5)
==============================================

WEBSITE FILES (upload to the ROOT of the GitHub Pages repository, replacing old ones)
- index.html
- style.css
- script.js
- sw.js
- manifest.webmanifest
- logo.png, icon-192.png, icon-512.png
- admin.jpg (optional): the admin photo, square, placed next to index.html

SECURITY RULES (NOT uploaded to GitHub Pages; deploy in Firebase)
- firestore.rules
  Firebase Console → Firestore Database → Rules → paste the whole file → Publish.
  Test in the Rules Playground or the Firebase emulator before publishing.

AFTER UPLOADING
1. Wait for GitHub Pages to finish deploying.
2. Open the site and do a hard refresh (on a phone: close the tab and reopen it).
3. The files are loaded with ?v=5 and the service worker cache is named bgc-v2.

QUICK TEST CHECKLIST
[ ] Admin panel → Posts → Pending → "Approve" on one notice works (it did not before).
[ ] Admin panel → Students → "Approve" on a waiting student works.
[ ] Search and filters update smoothly; the subject dropdown filters notices.
[ ] "Share" opens a link that goes straight to the notice.
[ ] Comments and reactions work for approved students only.
[ ] Routine page and "Upcoming deadlines & exams" box show correctly.
[ ] Bangla / English toggle works; Bangla is the default.

NOTES
- Firebase web config in script.js is public by design. Real security comes from firestore.rules.
- Saved notices, done marks and the language/theme choice are stored only on this device.
- Notices are scheduled by admin using "Publish at". Hiding them until that time is done in the app only.
  A full scheduled publish needs a Cloud Function (Blaze plan).
