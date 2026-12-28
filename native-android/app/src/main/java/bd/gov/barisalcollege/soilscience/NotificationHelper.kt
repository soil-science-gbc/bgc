package bd.gov.barisalcollege.soilscience

import android.app.*
import android.content.Context
import android.content.Intent
import android.graphics.*
import android.graphics.drawable.BitmapDrawable
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.RemoteInput
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

object NotificationHelper {
    const val CHANNEL_ID = "soil_science_general"
    const val REPLY_KEY = "key_text_reply"
    private val executor = Executors.newSingleThreadExecutor()
    private const val GREEN = 0xFF2E7D32.toInt()

    @JvmStatic
    fun createChannel(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(CHANNEL_ID, "Soil Science Updates", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "Department notices and student activity"
                enableVibration(true)
                setShowBadge(true)
            }
            context.getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        }
    }

    fun showNotice(context: Context, data: Map<String, String>) {
        createChannel(context)
        executor.execute {
            val title = data["title"] ?: "Important Department Notice"
            val body = data["body"] ?: "A new department notice has been published."
            val image = data["image_url"]?.let(::downloadBitmap) ?: fallbackBanner(title, data["subtitle"] ?: "SOIL SCIENCE • DEPARTMENT NOTICE")
            val noticeId = data["notice_id"].orEmpty()
            val open = openIntent(context, noticeId, null)
            val pending = PendingIntent.getActivity(context, noticeId.hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            val builder = base(context, title, body)
                .setStyle(NotificationCompat.BigPictureStyle().bigPicture(image).bigLargeIcon(null as Bitmap?))
                .addAction(0, "View Notice", pending)
                .setContentIntent(pending)
            post(context, data["notification_id"] ?: noticeId, builder)
        }
    }

    fun showComment(context: Context, data: Map<String, String>) {
        createChannel(context)
        val noticeId = data["notice_id"].orEmpty()
        val commentId = data["comment_id"].orEmpty()
        val title = data["title"] ?: "New Comment on Notice"
        val body = data["body"] ?: "Someone commented on your notice."
        val open = openIntent(context, noticeId, commentId)
        val viewPending = PendingIntent.getActivity(context, (noticeId + commentId).hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val replyIntent = Intent(context, NotificationReplyReceiver::class.java).apply {
            action = NotificationReplyReceiver.ACTION_REPLY
            putExtra("notice_id", noticeId)
            putExtra("notification_id", data["notification_id"] ?: commentId)
            putExtra("notification_tag", data["notification_id"] ?: noticeId)
        }
        val replyPending = PendingIntent.getBroadcast(context, (noticeId + commentId + "reply").hashCode(), replyIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE)
        val remoteInput = RemoteInput.Builder(REPLY_KEY).setLabel("Type a reply…").build()
        val replyAction = NotificationCompat.Action.Builder(0, "Reply", replyPending).addRemoteInput(remoteInput).setAllowGeneratedReplies(true).build()
        val builder = base(context, title, body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .addAction(replyAction)
            .addAction(0, "View Comment", viewPending)
            .setContentIntent(viewPending)
        post(context, data["notification_id"] ?: commentId, builder)
    }

    fun showGeneric(context: Context, data: Map<String, String>) {
        createChannel(context)
        val title = data["title"] ?: "Soil Science Update"
        val body = data["body"] ?: "You have a new update."
        val noticeId = data["notice_id"].orEmpty()
        val pending = PendingIntent.getActivity(
            context, (data["notification_id"] ?: noticeId).hashCode(),
            openIntent(context, noticeId, null),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val builder = base(context, title, body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setContentIntent(pending)
        post(context, data["notification_id"] ?: noticeId.ifBlank { title }, builder)
    }

    fun replySent(context: Context, notificationId: String) {
        createChannel(context)
        val builder = base(context, "Reply sent!", "Your comment was sent successfully.")
            .setStyle(NotificationCompat.BigTextStyle().bigText("Your comment was sent successfully."))
            .setAutoCancel(true)
        post(context, notificationId, builder)
    }

    private fun base(context: Context, title: String, body: String) =
        NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_soil_leaf)
            .setLargeIcon(BitmapFactory.decodeResource(context.resources, R.mipmap.ic_launcher))
            .setColor(GREEN)
            .setSubText("Soil Science")
            .setContentTitle(title)
            .setContentText(body)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setAutoCancel(true)
            .setOnlyAlertOnce(false)

    private fun post(context: Context, id: String, builder: NotificationCompat.Builder) {
        try { NotificationManagerCompat.from(context).notify(id.hashCode(), builder.build()) }
        catch (_: SecurityException) { /* Android 13+: user has not granted notification permission. */ }
    }

    private fun openIntent(context: Context, noticeId: String, commentId: String?): Intent =
        Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            putExtra("notice_id", noticeId)
            commentId?.let { putExtra("comment_id", it); putExtra("open_comments", true) }
        }

    private fun downloadBitmap(url: String): Bitmap? = try {
        val connection = URL(url).openConnection() as HttpURLConnection
        connection.connectTimeout = 5000
        connection.readTimeout = 7000
        connection.instanceFollowRedirects = true
        connection.inputStream.use { BitmapFactory.decodeStream(it) }
    } catch (_: Exception) { null }

    private fun fallbackBanner(title: String, subtitle: String): Bitmap {
        val bitmap = Bitmap.createBitmap(800, 360, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        paint.shader = LinearGradient(0f, 0f, 800f, 360f, 0xFF0B2D6B.toInt(), GREEN, Shader.TileMode.CLAMP)
        canvas.drawRect(0f, 0f, 800f, 360f, paint)
        paint.shader = null
        paint.color = 0xFFD4AF37.toInt(); paint.style = Paint.Style.STROKE; paint.strokeWidth = 2f
        canvas.drawRect(14f, 14f, 786f, 346f, paint)
        canvas.drawRect(22f, 22f, 778f, 338f, paint)
        paint.style = Paint.Style.FILL
        // Minimal leaf badge on the left of the banner.
        paint.color = 0xFFD4AF37.toInt()
        canvas.drawCircle(92f, 180f, 48f, paint)
        paint.color = 0xFF0B2D6B.toInt()
        canvas.drawCircle(92f, 180f, 43f, paint)
        val leaf = Path().apply {
            moveTo(112f, 151f); cubicTo(73f, 151f, 61f, 174f, 66f, 207f)
            cubicTo(98f, 211f, 120f, 188f, 112f, 151f); close()
        }
        paint.color = Color.WHITE
        canvas.drawPath(leaf, paint)
        paint.color = 0xFF2E7D32.toInt(); paint.strokeWidth = 3f; paint.style = Paint.Style.STROKE
        canvas.drawLine(70f, 203f, 105f, 163f, paint)
        paint.style = Paint.Style.FILL
        paint.textAlign = Paint.Align.CENTER; paint.typeface = Typeface.create("sans-serif", Typeface.BOLD)
        paint.color = Color.WHITE; paint.textSize = 34f
        canvas.drawText(title.uppercase().take(34), 470f, 174f, paint)
        paint.color = 0xFFD4AF37.toInt(); paint.textSize = 20f
        canvas.drawText(subtitle.uppercase().take(55), 470f, 220f, paint)
        return bitmap
    }
}
