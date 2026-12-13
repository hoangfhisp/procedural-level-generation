package com.example.adrnative_study.notification;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * MODE 2 (Server-Scheduled FCM, matching GoGo! Blast's PushNetworkHelper + MyFirebaseMessagingService):
 *
 * 1) Add dependency: implementation("com.google.firebase:firebase-messaging:24.0.0")
 * 2) Extend FirebaseMessagingService and forward onMessageReceived(remoteMessage.getData())
 *    into handleRemoteDataPayload(this, data).
 * 3) Sync scheduled plans to your backend when user backgrounds the app, and cancel on app open.
 */
public final class RemotePushServiceTemplate {

    private static final ExecutorService NET_EXECUTOR = Executors.newSingleThreadExecutor();

    private RemotePushServiceTemplate() {}

    /**
     * Call inside FirebaseMessagingService.onMessageReceived(RemoteMessage):
     *   RemotePushServiceTemplate.handleRemoteDataPayload(this, remoteMessage.getData());
     */
    public static void handleRemoteDataPayload(Context context, Map<String, String> data) {
        if (data == null || data.isEmpty()) return;

        // Ignore silent uninstall-tracking or legacy channel payloads
        if ("1".equals(data.get("af_uninstall_tracking")) || "old".equals(data.get("pushChannel"))) {
            return;
        }

        String campaignId = data.get("opewaynum");
        String taskType = data.get("taskType");
        String title = data.get("title");
        String body = data.get("body");
        boolean highImportance = "1".equals(data.get("highImportance"));

        NotificationLogQueue.enqueue(context, NotificationLogQueue.EVENT_ARRIVE, campaignId, taskType);

        if (title == null || body == null) return;
        if (NotificationRules.isShownToday(context)) return;

        int notiId = campaignId != null ? Math.abs(campaignId.hashCode()) : 2001;
        NotificationHelper.showNotification(
                context,
                notiId,
                campaignId,
                taskType,
                title,
                body,
                highImportance,
                android.R.drawable.ic_dialog_info
        );
    }

    /**
     * Syncs a future reminder plan (taskType, startTimeMs, opewaynum) to your backend
     * so your server triggers FCM at startTimeMs if the user has not returned.
     */
    public static void sendPlanToServer(
            String endpointUrl,
            String distinctId,
            String fcmToken,
            String taskType,
            long sendTimeMs,
            String campaignId) {
        if (endpointUrl == null || fcmToken == null || fcmToken.isEmpty()) return;

        NET_EXECUTOR.execute(() -> {
            HttpURLConnection conn = null;
            try {
                JSONObject plan = new JSONObject();
                plan.put("taskType", taskType);
                plan.put("startTime", sendTimeMs);
                plan.put("pushStrategy", campaignId);

                JSONArray plans = new JSONArray();
                plans.put(plan);

                JSONObject req = new JSONObject();
                req.put("distinctId", distinctId);
                req.put("fcmToken", fcmToken);
                req.put("pushPlan", plans);

                conn = (HttpURLConnection) new URL(endpointUrl).openConnection();
                conn.setRequestMethod("POST");
                conn.setConnectTimeout(8000);
                conn.setReadTimeout(8000);
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");

                try (OutputStream os = conn.getOutputStream()) {
                    os.write(req.toString().getBytes(StandardCharsets.UTF_8));
                }
                conn.getResponseCode();
            } catch (Exception ignored) {
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }
}
