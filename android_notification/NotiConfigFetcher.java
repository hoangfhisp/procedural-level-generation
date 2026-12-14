package com.example.adrnative_study.notification;

import android.content.Context;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Fetches remote notification config (title, body, delayHours, quiet hours) on app start
 * so copy & timing can be tuned on the server without releasing a new APK.
 */
public final class NotiConfigFetcher {

    private static final ExecutorService NET_EXECUTOR = Executors.newSingleThreadExecutor();

    private NotiConfigFetcher() {}

    public static void fetchAsync(Context context, String baseEndpointUrl) {
        if (baseEndpointUrl == null || baseEndpointUrl.isEmpty()) return;
        final Context appCtx = context.getApplicationContext();

        NET_EXECUTOR.execute(() -> {
            HttpURLConnection conn = null;
            try {
                String distinctId = NotificationRules.getOrCreateDistinctId(appCtx);
                String lang = Locale.getDefault().getLanguage();
                String sep = baseEndpointUrl.contains("?") ? "&" : "?";
                String fullUrl = baseEndpointUrl + sep
                        + "distinctId=" + URLEncoder.encode(distinctId, "UTF-8")
                        + "&lang=" + URLEncoder.encode(lang, "UTF-8");

                conn = (HttpURLConnection) new URL(fullUrl).openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(6000);
                conn.setReadTimeout(6000);

                if (conn.getResponseCode() >= 200 && conn.getResponseCode() < 300) {
                    StringBuilder sb = new StringBuilder();
                    try (BufferedReader br = new BufferedReader(
                            new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                        String line;
                        while ((line = br.readLine()) != null) sb.append(line);
                    }
                    JSONObject json = new JSONObject(sb.toString());
                    int delayHours = json.optInt("delayHours", NotificationRules.DEFAULT_DELAY_HOURS);
                    int quietStart = json.optInt("quietStartHour", NotificationRules.DEFAULT_QUIET_START_HOUR);
                    int quietEnd = json.optInt("quietEndHour", NotificationRules.DEFAULT_QUIET_END_HOUR);
                    String title = json.optString("title", NotificationRules.DEFAULT_TITLE);
                    String body = json.optString("body", NotificationRules.DEFAULT_BODY);

                    NotificationRules.saveRemoteConfig(appCtx, delayHours, quietStart, quietEnd, title, body);
                }
            } catch (Exception ignored) {
                // Keep cached or default local config when offline
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }
}
