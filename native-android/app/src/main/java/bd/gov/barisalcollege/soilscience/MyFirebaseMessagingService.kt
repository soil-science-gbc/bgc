package bd.gov.barisalcollege.soilscience

import com.google.firebase.messaging.RemoteMessage

class MyFirebaseMessagingService : com.capacitorjs.plugins.pushnotifications.MessagingService() {
    override fun onMessageReceived(message: RemoteMessage) {
        super.onMessageReceived(message) // Preserve Capacitor's registration and JS push events.
        val data = message.data
        if (data.isEmpty()) return // Native styles require an FCM data-only message.
        when (data["type"]?.lowercase()) {
            "notice", "notice_published" -> NotificationHelper.showNotice(this, data)
            "comment" -> NotificationHelper.showComment(this, data)
            else -> NotificationHelper.showGeneric(this, data)
        }
    }
}
