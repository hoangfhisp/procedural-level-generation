package com.example.adrnative_study.notification;

import android.content.Context;
import android.content.SharedPreferences;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import java.util.UUID;

/**
 * Client-side notification rules (Firebase-free architecture):
 * - Generates & persists a login-free distinctId (UUID)
 * - Tracks last app open time (last_open_time)
 * - Prevents duplicate notifications on the same day (isShownToday)
 * - Respects configurable quiet hours (default 22:00 - 08:00), shifting to (endHour + 1):00
 * - Stores remote config (title, body, delayHours, quiet hours) with safe local defaults
 */
public final class NotificationRules {

    private static final String PREF_NAME = "arrow_noti_rules";
    private static final String KEY_DISTINCT_ID = "distinct_id";
    private static final String KEY_LAST_OPEN_TIME = "last_open_time";
    private static final String KEY_LAST_SHOWN_DAY = "last_shown_day";
    private static final String KEY_UNCLICKED_SHOWS = "unclicked_shows";
    private static final String KEY_PUSH_ENABLED = "push_enabled";

    // Remote config keys
    private static final String KEY_CFG_DELAY_HOURS = "cfg_delay_hours";
    private static final String KEY_CFG_QUIET_START = "cfg_quiet_start";
    private static final String KEY_CFG_QUIET_END = "cfg_quiet_end";
    private static final String KEY_CFG_TITLE = "cfg_title";
    private static final String KEY_CFG_BODY = "cfg_body";

    public static final int DEFAULT_DELAY_HOURS = 24;
    public static final int DEFAULT_QUIET_START_HOUR = 22;
    public static final int DEFAULT_QUIET_END_HOUR = 8;
    public static final String DEFAULT_TITLE = "Mũi tên đang chờ bạn!";
    public static final String DEFAULT_BODY = "Quay lại giải nốt màn chơi nhé.";

    private NotificationRules() {}

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
    }

    public static synchronized String getOrCreateDistinctId(Context context) {
        SharedPreferences sp = prefs(context);
        String id = sp.getString(KEY_DISTINCT_ID, null);
        if (id == null || id.isEmpty()) {
            id = UUID.randomUUID().toString();
            sp.edit().putString(KEY_DISTINCT_ID, id).apply();
        }
        return id;
    }

    public static void saveRemoteConfig(
            Context context, int delayHours, int quietStartHour, int quietEndHour, String title, String body) {
        SharedPreferences.Editor ed = prefs(context).edit();
        if (delayHours >= 1 && delayHours <= 720) {
            ed.putInt(KEY_CFG_DELAY_HOURS, delayHours);
        }
        if (quietStartHour >= 0 && quietStartHour <= 23 && quietEndHour >= 0 && quietEndHour <= 23) {
            ed.putInt(KEY_CFG_QUIET_START, quietStartHour);
            ed.putInt(KEY_CFG_QUIET_END, quietEndHour);
        }
        if (title != null && !title.trim().isEmpty()) {
            ed.putString(KEY_CFG_TITLE, title.trim());
        }
        if (body != null && !body.trim().isEmpty()) {
            ed.putString(KEY_CFG_BODY, body.trim());
        }
        ed.apply();
    }

    public static long getDelayMs(Context context) {
        int hours = prefs(context).getInt(KEY_CFG_DELAY_HOURS, DEFAULT_DELAY_HOURS);
        return hours * 60L * 60L * 1000L;
    }

    public static int getUnclickedShows(Context context) {
        return prefs(context).getInt(KEY_UNCLICKED_SHOWS, 0);
    }

    /**
     * On-device Anti-Fatigue backoff:
     * 0 unclicked -> baseDelayHours (24h)
     * 1..2 unclicked -> 48h
     * >=3 unclicked -> 120h (5 days)
     */
    public static int computeBackoffDelayHours(int baseDelayHours, int unclickedShows) {
        if (unclickedShows <= 0) return baseDelayHours;
        if (unclickedShows <= 2) return Math.max(48, baseDelayHours * 2);
        return Math.max(120, baseDelayHours * 5);
    }

    public static long getEffectiveDelayMs(Context context) {
        int baseHours = prefs(context).getInt(KEY_CFG_DELAY_HOURS, DEFAULT_DELAY_HOURS);
        int effectiveHours = computeBackoffDelayHours(baseHours, getUnclickedShows(context));
        return effectiveHours * 60L * 60L * 1000L;
    }

    public static int getQuietStartHour(Context context) {
        return prefs(context).getInt(KEY_CFG_QUIET_START, DEFAULT_QUIET_START_HOUR);
    }

    public static int getQuietEndHour(Context context) {
        return prefs(context).getInt(KEY_CFG_QUIET_END, DEFAULT_QUIET_END_HOUR);
    }

    public static String getTitle(Context context) {
        return prefs(context).getString(KEY_CFG_TITLE, DEFAULT_TITLE);
    }

    public static String getBody(Context context) {
        return prefs(context).getString(KEY_CFG_BODY, DEFAULT_BODY);
    }

    public static void recordAppOpen(Context context) {
        prefs(context).edit()
                .putLong(KEY_LAST_OPEN_TIME, System.currentTimeMillis())
                .putInt(KEY_UNCLICKED_SHOWS, 0)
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
        SharedPreferences sp = prefs(context);
        int unclicked = sp.getInt(KEY_UNCLICKED_SHOWS, 0);
        sp.edit()
                .putString(KEY_LAST_SHOWN_DAY, todayKey())
                .putInt(KEY_UNCLICKED_SHOWS, unclicked + 1)
                .apply();
    }

    public static boolean canShowNow(Context context, long minIdleMs) {
        if (!isPushEnabled(context)) return false;
        if (isShownToday(context)) return false;

        long now = System.currentTimeMillis();
        long lastOpen = getLastOpenTime(context);
        if (lastOpen > 0 && (now - lastOpen) < minIdleMs) {
            return false;
        }
        return !isInQuietHours(now, getQuietStartHour(context), getQuietEndHour(context));
    }

    public static boolean isInQuietHours(long timestampMs) {
        return isInQuietHours(timestampMs, DEFAULT_QUIET_START_HOUR, DEFAULT_QUIET_END_HOUR);
    }

    public static boolean isInQuietHours(long timestampMs, int startHour, int endHour) {
        Calendar cal = Calendar.getInstance();
        cal.setTimeInMillis(timestampMs);
        int hour = cal.get(Calendar.HOUR_OF_DAY);
        if (startHour > endHour) {
            return hour >= startHour || hour < endHour;
        }
        return hour >= startHour && hour < endHour;
    }

    public static long adjustForQuietHours(Context context, long targetMs) {
        return adjustForQuietHours(targetMs, getQuietStartHour(context), getQuietEndHour(context));
    }

    public static long adjustForQuietHours(long targetMs) {
        return adjustForQuietHours(targetMs, DEFAULT_QUIET_START_HOUR, DEFAULT_QUIET_END_HOUR);
    }

    public static long adjustForQuietHours(long targetMs, int startHour, int endHour) {
        if (!isInQuietHours(targetMs, startHour, endHour)) {
            return targetMs;
        }
        Calendar cal = Calendar.getInstance();
        cal.setTimeInMillis(targetMs);
        int hour = cal.get(Calendar.HOUR_OF_DAY);
        int wakeHour = (endHour + 1) % 24;
        if (startHour > endHour && hour >= startHour) {
            cal.add(Calendar.DAY_OF_YEAR, 1);
        }
        cal.set(Calendar.HOUR_OF_DAY, wakeHour);
        cal.set(Calendar.MINUTE, 0);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        return cal.getTimeInMillis();
    }

    private static String todayKey() {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
    }
}
