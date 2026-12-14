package com.example.adrnative_study.notification;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

/**
 * MODE 1 (Local Re-engagement, no server required):
 * - Call scheduleOnAppBackground(context) in Activity.onStop()
 * - Call cancelAll(context) in Activity.onStart() so active players are never reminded
 * - Also handles Click & Dismiss broadcasts to log user feedback
 */
public class LocalReengageReceiver extends BroadcastReceiver {

    public static final String ACTION_TRIGGER_REENGAGE = "com.example.adrnative_study.ACTION_TRIGGER_REENGAGE";
    public static final String ACTION_NOTI_CLICK = "com.example.adrnative_study.ACTION_NOTI_CLICK";
    public static final String ACTION_NOTI_DISMISS = "com.example.adrnative_study.ACTION_NOTI_DISMISS";

    public static final String EXTRA_CAMPAIGN_ID = "campaign_id";
    public static final String EXTRA_TASK_TYPE = "task_type";
    public static final String EXTRA_NOTI_ID = "noti_id";
    public static final String EXTRA_MIN_IDLE_MS = "min_idle_ms";

    private static final int REQ_CODE_24H = 9001;
    private static final long DELAY_24H_MS = 24L * 60L * 60L * 1000L;

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) return;
        String action = intent.getAction();
        String campaignId = intent.getStringExtra(EXTRA_CAMPAIGN_ID);
        String taskType = intent.getStringExtra(EXTRA_TASK_TYPE);

        if (ACTION_TRIGGER_REENGAGE.equals(action)) {
            long delayMs = NotificationRules.getDelayMs(context);
            long minIdleMs = intent.getLongExtra(EXTRA_MIN_IDLE_MS, Math.max(60_000L, delayMs - 60_000L));
            if (!NotificationRules.canShowNow(context, minIdleMs)) {
                return;
            }
            NotificationHelper.showNotification(
                    context,
                    1001,
                    campaignId != null ? campaignId : "local_reengage",
                    taskType != null ? taskType : "reengage",
                    NotificationRules.getTitle(context),
                    NotificationRules.getBody(context),
                    false,
                    android.R.drawable.ic_dialog_info
            );
            // Automatically schedule next backed-off reminder in case user ignores this one
            scheduleOnAppBackground(context);
        } else if (ACTION_NOTI_CLICK.equals(action)) {
            NotificationLogQueue.enqueue(context, NotificationLogQueue.EVENT_CLICK, campaignId, taskType);
            Intent launch = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
            if (launch != null) {
                launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                context.startActivity(launch);
            }
        } else if (ACTION_NOTI_DISMISS.equals(action)) {
            NotificationLogQueue.enqueue(context, NotificationLogQueue.EVENT_DISMISS, campaignId, taskType);
        }
    }

    public static void scheduleOnAppBackground(Context context) {
        if (!NotificationRules.isPushEnabled(context)) return;

        long delayMs = NotificationRules.getEffectiveDelayMs(context);
        long triggerAt = NotificationRules.adjustForQuietHours(context, System.currentTimeMillis() + delayMs);
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        PendingIntent pi = buildSchedulePi(context, "local_reengage", "reengage", Math.max(60_000L, delayMs - 60_000L));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi);
        } else {
            am.set(AlarmManager.RTC_WAKEUP, triggerAt, pi);
        }
    }

    public static void cancelAll(Context context) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        long delayMs = NotificationRules.getEffectiveDelayMs(context);
        am.cancel(buildSchedulePi(context, "local_reengage", "reengage", Math.max(60_000L, delayMs - 60_000L)));
    }

    private static PendingIntent buildSchedulePi(
            Context context, String campaignId, String taskType, long minIdleMs) {
        Intent i = new Intent(context, LocalReengageReceiver.class);
        i.setAction(ACTION_TRIGGER_REENGAGE);
        i.putExtra(EXTRA_CAMPAIGN_ID, campaignId);
        i.putExtra(EXTRA_TASK_TYPE, taskType);
        i.putExtra(EXTRA_MIN_IDLE_MS, minIdleMs);

        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getBroadcast(context, REQ_CODE_24H, i, flags);
    }
}
