# Kiến Trúc & Tài Liệu Kỹ Thuật Notification (Không Dùng Firebase)

Tài liệu này mô tả kiến trúc thông báo nhắc người dùng quay lại game (Re-engagement) **không phụ thuộc Firebase**, tối ưu cho dự án Android độc lập:
- **Hẹn giờ & hiển thị tại máy (Local)**: `LocalReengageReceiver` + `BootCompletedReceiver` (hoặc nâng cấp lên `WorkManager` khi thêm Jetpack Work).
- **Cấu hình động từ xa (Remote Config)**: `NotiConfigFetcher` tải câu chữ, độ trễ và khung giờ ngủ từ Server khi mở app.
- **Đo lường tối ưu (Offline Log Batch)**: `NotificationLogQueue` lưu tạm `show` / `click` / `dismiss` ở máy và gửi batch kèm `batch_id` lên Server cộng dồn.

---

## 1. Thành phần trong `notification_template`

| File | Vai trò |
| :--- | :--- |
| `NotificationRules.java` | Sinh `distinctId` (UUID không cần đăng nhập), lưu `last_open_time`, chống trùng trong ngày (`isShownToday`), né giờ ngủ và lưu cấu hình từ Server. |
| `NotificationLogQueue.java` | Hàng đợi log offline (`show`, `click`, `dismiss`) lưu JSON vào `SharedPreferences`, gửi batch kèm `batch_id` & `distinctId` lên Server. |
| `NotificationHelper.java` | Tạo `NotificationChannel` (mặc định & ưu tiên cao) và gắn `contentIntent` / `deleteIntent`. |
| `LocalReengageReceiver.java` | Đặt lịch khi thoát app (`onStop`), hủy lịch khi vào app (`onStart`), đọc cấu hình động từ `NotificationRules`. |
| `BootCompletedReceiver.java` | Tự động đặt lại lịch nhắc sau khi người dùng khởi động lại điện thoại hoặc cập nhật app. |
| `NotiConfigFetcher.java` | Gọi `GET /v1/noti-config` bất đồng bộ khi mở app để cập nhật nội dung và thời gian nhắc. |
| `NotificationSelfTest.java` | Unit test kiểm tra khung giờ ngủ mặc định & tùy chỉnh. |
| `RemotePushServiceTemplate.java` | *(Tùy chọn mở rộng tương lai)* Template nếu sau này muốn tích hợp thêm FCM. |

---

## 2. Quyền & Khai báo `AndroidManifest.xml`

```xml
<!-- Ngoài thẻ <application> -->
<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
<uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />
<uses-permission android:name="android.permission.INTERNET" />
```

```xml
<!-- Bên trong thẻ <application> -->
<receiver
    android:name=".notification.LocalReengageReceiver"
    android:exported="false" />

<receiver
    android:name=".notification.BootCompletedReceiver"
    android:exported="false">
    <intent-filter>
        <action android:name="android.intent.action.BOOT_COMPLETED" />
        <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />
    </intent-filter>
</receiver>
```

---

## 3. Tích hợp vào `Activity` chính

```java
@Override
protected void onStart() {
    super.onStart();
    NotificationRules.recordAppOpen(this);
    LocalReengageReceiver.cancelAll(this);
    NotiConfigFetcher.fetchAsync(this, "https://api.yourserver.com/v1/noti-config");
    NotificationLogQueue.flushAsync(this, "https://api.yourserver.com/v1/noti-logs");
}

@Override
protected void onStop() {
    super.onStop();
    LocalReengageReceiver.scheduleOnAppBackground(this);
}
```

### Xin quyền `POST_NOTIFICATIONS` trên Android 13+ (API 33+)
Đã có sẵn hàm trong `NotificationHelper`:
```java
// Gọi trong Activity.onCreate() hoặc sau khi user hoàn thành màn 1:
NotificationHelper.requestNotificationPermissionIfNeeded(this, 1001);

// Nếu user từng từ chối và muốn bật lại trong màn Settings:
// NotificationHelper.openNotificationSettings(this);
```

---

## 4. Nâng cấp lên `WorkManager` (Khuyên dùng cho bản Production)
Khi bạn thêm `implementation("androidx.work:work-runtime:2.9.0")` vào `app/build.gradle.kts`, có thể thay `AlarmManager` bằng `WorkManager` để tự sống sót qua reboot và thân thiện pin (Doze Mode):

```java
// Trong onStop():
OneTimeWorkRequest req = new OneTimeWorkRequest.Builder(ReengageWorker.class)
        .setInitialDelay(delayMs, TimeUnit.MILLISECONDS)
        .addTag("reengage")
        .build();
WorkManager.getInstance(this).enqueueUniqueWork("reengage_job", ExistingWorkPolicy.REPLACE, req);

// Trong onStart():
WorkManager.getInstance(this).cancelUniqueWork("reengage_job");
```

---

## 5. Hợp đồng API Backend (Không dùng Firebase)

### A. `GET /v1/noti-config?distinctId=...&lang=vi`
- **Response (`200 OK`)**:
  ```json
  {
    "delayHours": 24,
    "quietStartHour": 22,
    "quietEndHour": 8,
    "title": "Mũi tên đang chờ bạn!",
    "body": "Quay lại giải nốt màn chơi nhé."
  }
  ```

### B. `POST /v1/noti-logs`
- **Request**:
  ```json
  {
    "batch_id": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
    "distinctId": "550e8400-e29b-41d4-a716-446655440000",
    "events": [
      { "event": "show", "campaign_id": "local_reengage", "task_type": "reengage", "ts": 1797168000000, "tz_offset_min": 420, "local_hour": 20 },
      { "event": "click", "campaign_id": "local_reengage", "task_type": "reengage", "ts": 1797168500000, "tz_offset_min": 420, "local_hour": 20 }
    ]
  }
  ```
- **Response**: `202 Accepted` (hoặc `200 OK`) → Client xóa hàng đợi local.
