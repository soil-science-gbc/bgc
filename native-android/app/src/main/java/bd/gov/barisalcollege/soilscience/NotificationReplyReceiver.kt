package bd.gov.barisalcollege.soilscience

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.RemoteInput
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import java.util.concurrent.Executors

class NotificationReplyReceiver : BroadcastReceiver() {
    companion object { const val ACTION_REPLY = "bd.gov.barisalcollege.soilscience.NOTIFICATION_REPLY" }
    private val executor = Executors.newSingleThreadExecutor()

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != ACTION_REPLY) return
        val text = RemoteInput.getResultsFromIntent(intent)?.getCharSequence(NotificationHelper.REPLY_KEY)?.toString()?.trim().orEmpty()
        val noticeId = intent.getStringExtra("notice_id").orEmpty()
        val notificationId = intent.getStringExtra("notification_id").orEmpty()
        if (text.isBlank() || text.length > 500 || noticeId.isBlank()) return
        val pending = goAsync()
        executor.execute {
            try {
                val user = FirebaseAuth.getInstance().currentUser ?: throw IllegalStateException("Please open Soil Science and sign in before replying.")
                FirebaseFirestore.getInstance().collection("publicProfiles").document(user.uid).get().addOnSuccessListener { profile ->
                    val name = profile.getString("name") ?: user.displayName ?: "Student"
                    val data = hashMapOf<String, Any>(
                        "text" to text, "authorUid" to user.uid, "authorName" to name,
                        "parentId" to "", "createdAt" to FieldValue.serverTimestamp()
                    )
                    FirebaseFirestore.getInstance().collection("notices").document(noticeId).collection("comments").add(data)
                        .addOnSuccessListener {
                            NotificationHelper.replySent(context, notificationId)
                            pending.finish()
                        }.addOnFailureListener { pending.finish() }
                }.addOnFailureListener { pending.finish() }
            } catch (_: Exception) { pending.finish() }
        }
    }
}
