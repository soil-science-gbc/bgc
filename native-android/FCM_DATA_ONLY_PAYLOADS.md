# Native Soil Science FCM payload contract

The Android NotificationCompat service requires **data-only** FCM messages. Do not include the top-level `message.notification` object: Android displays those automatically in the background and bypasses `MyFirebaseMessagingService`, so BigPictureStyle and RemoteInput cannot be applied.

The existing `bgc-push-api` Worker currently sends `message.notification` and only includes `notificationId`/ `url` in `data`. Its FCM send body must be changed to send the following keys in `message.data` only. Keep the existing service-account and Firebase API-key secret bindings unchanged.

## Notice

```json
{
  "message": {
    "token": "FCM_DEVICE_TOKEN",
    "data": {
      "type": "notice",
      "notification_id": "FIRESTORE_NOTIFICATION_ID",
      "notice_id": "FIRESTORE_NOTICE_ID",
      "title": "Upcoming Department Seminar",
      "body": "Join the Soil Fertility & Sustainable Agriculture seminar this Saturday.",
      "subtitle": "SATURDAY • 10:30 AM • ROOM 204",
      "image_url": "https://example.com/notice-banner.jpg"
    },
    "android": { "priority": "HIGH" }
  }
}
```

## Comment

```json
{
  "message": {
    "token": "FCM_DEVICE_TOKEN",
    "data": {
      "type": "comment",
      "notification_id": "FIRESTORE_NOTIFICATION_ID",
      "notice_id": "FIRESTORE_NOTICE_ID",
      "comment_id": "FIRESTORE_COMMENT_ID",
      "title": "New Comment on Notice",
      "body": "Nusrat Jahan commented: Thank you sir, is there any lab class tomorrow?"
    },
    "android": { "priority": "HIGH" }
  }
}
```

All FCM `data` values must be strings. The native service also accepts existing app notification types (like, save, post_approved, post_rejected, account_approved, account_rejected, student_registered, post_pending) and displays them as expandable text notifications.

## Required Worker send-body change

In `bgc-push-api`, replace the existing FCM request's `body: JSON.stringify({message:{token,notification:{...},data:{notificationId:...,url:...},android:{...},webpush:{...}}})` with a data-only message. Keep the existing `token`, `bearer`, and URL-encoded notification ID variables. Derive `notice_id` from the notification document's `noticeId`, and for comments derive `comment_id` from its `targetId` when `targetType === "comment"`.

```js
const noticeId = val("noticeId") || "";
const kind = type === "notice_published" ? "notice" : type;
const payload = {
  type: kind,
  notification_id: body.notificationId,
  notice_id: noticeId,
  title: notificationTitle,
  body: text
};
if (val("targetType") === "comment") payload.comment_id = val("targetId") || "";
const r = await fetch(
  "https://fcm.googleapis.com/v1/projects/" + PROJECT + "/messages:send",
  {
    method: "POST",
    headers: { Authorization: "Bearer " + bearer, "Content-Type": "application/json" },
    body: JSON.stringify({ message: { token, data: payload, android: { priority: "HIGH" } } })
  }
);
```

Do not remove or rename the existing Worker secrets `FIREBASE_SERVICE_ACCOUNT` and `FIREBASE_WEB_API_KEY`. This repository does not contain those secret values, so the Worker update must preserve the existing bindings.
