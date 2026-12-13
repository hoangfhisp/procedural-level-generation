package com.example.adrnative_study.notification;

import android.content.Context;
import android.content.SharedPreferences;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;

/**
 * Client-side notification rules modeled after GoGo! Blast's PushRuleParse & BasePushPlan:
 * - Tracks last app open time (s_is_last_open_time)
 * - Prevents duplicate notifications on the same day (isSameDay)
 * - Respects quiet hours (22:00 - 08:00) by shifting scheduled time to 09:00 next morning
 */
public final class NotificationRules {

    private static final String PREF_NAME = "arrow_noti_rules";
    private static final String KEY_LAST_OPEN_TIME = "last_open_time";
    private static final String KEY_LAST_SHOWN_DAY = "last_shown_day";
    private static final String KEY_PUSH_ENABLED = "push_enabled";

    private static final int QUIET_START_HOUR = 22;
    private static final int QUIET_END_HOUR = 8;

    private NotificationRules() {}

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
    }

    public static void recordAppOpen(Context context) {
        prefs(context).edit()
                .putLong(KEY_LAST_OPEN_TIME, System.currentTimeMillis())
                .apply();
    }

    public static long getLastOpenTime(Context context) {
        return prefs(context).getLong(KEY_LAST_OPEN_TIME, 0L);
    }

    public static void setPushEnabled(Context context, boolean enabled) {
        prefs(context).edit().putBoolean(KEY_PUSH_ENABLED, enabled).apply();
    }

    public static boolean isPushEnabled(Context context) {
        return prefs(context).getBoolean(KEY_PUSH_ENABLED, true);
    }

    public static boolean isShownToday(Context context) {
        String today = todayKey();
        return today.equals(prefs(context).getString(KEY_LAST_SHOWN_DAY, ""));
    }

    public static void markShownToday(Context context) {
        prefs(context).edit().putString(KEY_LAST_SHOWN_DAY, todayKey()).apply();
    }

    /**
     * Checks whether a re-engagement notification is allowed right now.
     * @param minIdleMs minimum milliseconds since last app open (e.g. 24h)
     */
    public static boolean canShowNow(Context context, long minIdleMs) {
        if (!isPushEnabled(context)) return false;
        if (isShownToday(context)) return false;

        long now = System.currentTimeMillis();
        long lastOpen = getLastOpenTime(context);
        if (lastOpen > 0 && (now - lastOpen) < minIdleMs) {
            return false;
        }
        return !isInQuietHours(now);
    }

    public static boolean isInQuietHours(long timestampMs) {
        Calendar cal = Calendar.getInstance();
        cal.setTimeInMillis(timestampMs);
        int hour = cal.get(Calendar.HOUR_OF_DAY);
        return hour >= QUIET_START_HOUR || hour < QUIET_END_HOUR;
    }

    /**
     * Adjusts a target trigger timestamp so it never fires during quiet hours (22:00 - 08:00).
     */
    public static long adjustForQuietHours(long targetMs) {
        Calendar cal = Calendar.getInstance();
        cal.setTimeInMillis(targetMs);
        int hour = cal.get(Calendar.HOUR_OF_DAY);
        if (hour >= QUIET_START_HOUR) {
            cal.add(Calendar.DAY_OF_YEAR, 1);
            cal.set(Calendar.HOUR_OF_DAY, 9);
            cal.set(Calendar.MINUTE, 0);
            cal.set(Calendar.SECOND, 0);
        } else if (hour < QUIET_END_HOUR) {
            cal.set(Calendar.HOUR_OF_DAY, 9);
            cal.set(Calendar.MINUTE, 0);
            cal.set(Calendar.SECOND, 0);
        }
        return cal.getTimeInMillis();
    }

    private static String todayKey() {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
    }
}
