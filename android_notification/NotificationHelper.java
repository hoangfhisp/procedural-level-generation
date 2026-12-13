package com.example.adrnative_study.notification;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

/**
 * Shared Notification builder used by both Mode 1 (Local) and Mode 2 (Remote FCM).
 * Attaches click & dismiss PendingIntents so every interaction is logged.
 */
public final class NotificationHelper {

    public static final String CHANNEL_DEFAULT = "arrow_reengage_default";
    public static final String CHANNEL_HIGH = "arrow_reengage_high";

    private NotificationHelper() {}

    public static void ensureChannels(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        NotificationChannel defChannel = new NotificationChannel(
                CHANNEL_DEFAULT, "Nhắc quay lại game", NotificationManager.IMPORTANCE_DEFAULT);
        nm.createNotificationChannel(defChannel);

        NotificationChannel highChannel = new NotificationChannel(
                CHANNEL_HIGH, "Sự kiện & Phần thưởng", NotificationManager.IMPORTANCE_HIGH);
        nm.createNotificationChannel(highChannel);
    }

    public static void showNotification(
            Context context,
            int notiId,
            String campaignId,
            String taskType,
            String title,
            String body,
            boolean highImportance,
            int smallIconResId) {

        ensureChannels(context);
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        String channelId = highImportance ? CHANNEL_HIGH : CHANNEL_DEFAULT;

        Intent clickIntent = new Intent(context, LocalReengageReceiver.class);
        clickIntent.setAction(LocalReengageReceiver.ACTION_NOTI_CLICK);
        clickIntent.putExtra(LocalReengageReceiver.EXTRA_CAMPAIGN_ID, campaignId);
        clickIntent.putExtra(LocalReengageReceiver.EXTRA_TASK_TYPE, taskType);
        clickIntent.putExtra(LocalReengageReceiver.EXTRA_NOTI_ID, notiId);

        Intent dismissIntent = new Intent(context, LocalReengageReceiver.class);
        dismissIntent.setAction(LocalReengageReceiver.ACTION_NOTI_DISMISS);
        dismissIntent.putExtra(LocalReengageReceiver.EXTRA_CAMPAIGN_ID, campaignId);
        dismissIntent.putExtra(LocalReengageReceiver.EXTRA_TASK_TYPE, taskType);

        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }

        PendingIntent contentPi = PendingIntent.getBroadcast(context, notiId * 2, clickIntent, flags);
        PendingIntent deletePi = PendingIntent.getBroadcast(context, notiId * 2 + 1, dismissIntent, flags);

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(context, channelId)
                : new Notification.Builder(context);

        builder.setSmallIcon(smallIconResId)
                .setContentTitle(title)
                .setContentText(body)
                .setAutoCancel(true)
                .setContentIntent(contentPi)
                .setDeleteIntent(deletePi);

        nm.notify(notiId, builder.build());
        NotificationRules.markShownToday(context);
        NotificationLogQueue.enqueue(context, NotificationLogQueue.EVENT_SHOW, campaignId, taskType);
    }
}
