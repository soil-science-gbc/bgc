package bd.gov.barisalcollege.soilscience

import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

class MyFirebaseMessagingService : FirebaseMessagingService() {
    override fun onMessageReceived(message: RemoteMessage) {
        val data = message.data
        if (data.isEmpty()) return // Native styles require an FCM data-only message.
        when (data["type"]?.lowercase()) {
            "notice" -> NotificationHelper.showNotice(this, data)
            "comment" -> NotificationHelper.showComment(this, data)
        }
    }
}
