package com.example.adrnative_study.notification;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Calendar;
import java.util.TimeZone;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Offline-first notification event log queue (modeled after PushReportHelper + ThinkingData):
 * - Stores arrive / show / click / dismiss events locally in SharedPreferences
 * - Flushes queued batch asynchronously to your backend when network is available
 */
public final class NotificationLogQueue {

    public static final String EVENT_ARRIVE = "arrive";
    public static final String EVENT_SHOW = "show";
    public static final String EVENT_CLICK = "click";
    public static final String EVENT_DISMISS = "dismiss";

    private static final String PREF_NAME = "arrow_noti_logs";
    private static final String KEY_QUEUE = "event_queue";
    private static final int MAX_QUEUE_SIZE = 200;

    private static final ExecutorService IO_EXECUTOR = Executors.newSingleThreadExecutor();

    private NotificationLogQueue() {}

    public static synchronized void enqueue(
            Context context, String eventType, String campaignId, String taskType) {
        try {
            SharedPreferences sp = context.getApplicationContext()
                    .getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
            JSONArray arr = new JSONArray(sp.getString(KEY_QUEUE, "[]"));

            long now = System.currentTimeMillis();
            int tzOffsetMin = TimeZone.getDefault().getOffset(now) / 60000;
            int localHour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY);

            JSONObject item = new JSONObject();
            item.put("event", eventType);
            item.put("campaign_id", campaignId != null ? campaignId : "");
            item.put("task_type", taskType != null ? taskType : "");
            item.put("ts", now);
            item.put("tz_offset_min", tzOffsetMin);
            item.put("local_hour", localHour);
            arr.put(item);

            // Keep bounded queue size
            if (arr.length() > MAX_QUEUE_SIZE) {
                JSONArray trimmed = new JSONArray();
                for (int i = arr.length() - MAX_QUEUE_SIZE; i < arr.length(); i++) {
                    trimmed.put(arr.get(i));
                }
                arr = trimmed;
            }
            sp.edit().putString(KEY_QUEUE, arr.toString()).apply();
        } catch (Exception ignored) {
        }
    }

    /**
     * Sends all queued events as a JSON batch to your server and clears the queue on HTTP 2xx.
     */
    public static void flushAsync(Context context, String endpointUrl) {
        if (endpointUrl == null || endpointUrl.isEmpty()) return;
        final Context appCtx = context.getApplicationContext();

        IO_EXECUTOR.execute(() -> {
            String payload;
            synchronized (NotificationLogQueue.class) {
                SharedPreferences sp = appCtx.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
                payload = sp.getString(KEY_QUEUE, "[]");
                if ("[]".equals(payload)) return;
            }

            HttpURLConnection conn = null;
            try {
                URL url = new URL(endpointUrl);
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("POST");
                conn.setConnectTimeout(8000);
                conn.setReadTimeout(8000);
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");

                byte[] body = ("{\"batch_id\":\"" + java.util.UUID.randomUUID().toString()
                        + "\",\"distinctId\":\"" + NotificationRules.getOrCreateDistinctId(appCtx)
                        + "\",\"events\":" + payload + "}").getBytes(StandardCharsets.UTF_8);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(body);
                }

                int code = conn.getResponseCode();
                if (code >= 200 && code < 300) {
                    synchronized (NotificationLogQueue.class) {
                        SharedPreferences sp = appCtx.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
                        sp.edit().putString(KEY_QUEUE, "[]").apply();
                    }
                }
            } catch (Exception ignored) {
                // Keep queued events for next retry
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }
}
