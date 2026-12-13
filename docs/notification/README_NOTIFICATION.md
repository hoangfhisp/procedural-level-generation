# Kiến Trúc & Tài Liệu Kỹ Thuật Notification (Theo GoGo! Blast)

Tài liệu này mô tả đầy đủ kiến trúc thông báo nhắc người dùng quay lại game (Re-engagement) được rút ra từ việc phân tích `com.center.push.*` của GoGo! Blast, gồm **2 giai đoạn triển khai**:
- **Cách 1 (Local Notification)**: Chạy hoàn toàn trên máy bằng `AlarmManager` + `BroadcastReceiver`, không cần server.
- **Cách 2 (Server-Scheduled FCM)**: Đồng bộ lịch lên Backend, đến giờ Backend bắn Data FCM về máy (đúng mô hình GoGo! Blast đang dùng).

---

## 1. Thành phần trong thư mục `notification_template`

| File | Vai trò | Đối chiếu bên GoGo! Blast |
| :--- | :--- | :--- |
| `NotificationRules.java` | Lưu `last_open_time`, chống bắn trùng trong ngày (`isShownToday`), né giờ ngủ `22:00–08:00` (dời sang `09:00`). | `PushRuleParse`, `BasePushPlan` |
| `NotificationLogQueue.java` | Hàng đợi log offline (`arrive`, `show`, `click`, `dismiss`) lưu JSON vào `SharedPreferences`, đẩy batch khi có mạng. | `PushReportHelper`, `ThinkingData` |
| `NotificationHelper.java` | Tạo `NotificationChannel` (mặc định & ưu tiên cao) và gắn `contentIntent` / `deleteIntent`. | `MyFirebaseMessagingService.sendNotification` |
| `LocalReengageReceiver.java` | Lập lịch & nhận sự kiện nhắc ở máy (`AlarmManager`), xử lý Click & Dismiss. | `PushDispatchHelper`, `NotificationDeletedReceiver` |
| `RemotePushServiceTemplate.java` | Nhận Data FCM từ server, lọc tin rác/tracking, đồng bộ lịch `sendPlanToServer`. | `PushNetworkHelper`, `MyFirebaseMessagingService` |
| `NotificationSelfTest.java` | Unit test kiểm tra logic khung giờ yên tĩnh & dời lịch. | — |

---

## 2. Quyền & Cấu hình `AndroidManifest.xml`

### Quyền cần khai báo (ngoài thẻ `<application>`)
```xml
<!-- Bắt buộc từ Android 13 (API 33+) để hiện thông báo -->
<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />

<!-- Khôi phục lại lịch nhắc nếu user tắt/khởi động lại điện thoại (Cách 1) -->
<uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />

<!-- Cần cho Cách 2 và flush log lên server -->
<uses-permission android:name="android.permission.INTERNET" />
```

### Khai báo Receiver & Service (bên trong `<application>`)
```xml
<!-- Cách 1: Receiver nhận lịch nhắc + bắt Click/Dismiss -->
<receiver
    android:name=".notification.LocalReengageReceiver"
    android:exported="false" />

<!-- Cách 2: Chỉ thêm khi tích hợp Firebase Messaging -->
<service
    android:name=".notification.MyFcmService"
    android:exported="false">
    <intent-filter>
        <action android:name="com.google.firebase.MESSAGING_EVENT" />
    </intent-filter>
</service>
```

---

## 3. Xin quyền `POST_NOTIFICATIONS` trên Android 13+ (API 33+)
Từ Android 13 trở lên, app **bắt buộc** phải xin quyền runtime thì thông báo mới hiện được (nếu không xin, hệ thống âm thầm chặn). Gọi đoạn này ở `Activity.onCreate()` (hoặc sau khi user chơi xong màn 1 để tỷ lệ đồng ý cao hơn):

```java
if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
    if (checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
            != android.content.pm.PackageManager.PERMISSION_GRANTED) {
        requestPermissions(
                new String[]{android.Manifest.permission.POST_NOTIFICATIONS},
                1001
        );
    }
}
```

---

## 4. Hợp đồng API Backend (Dành cho Log & Cách 2)

### A. API nhận Log (`NotificationLogQueue.flushAsync`)
- **Method**: `POST https://api.yourserver.com/v1/noti-logs`
- **Body JSON**:
  ```json
  {
    "events": [
      {
        "event": "show",
        "campaign_id": "local_24h",
        "task_type": "reengage",
        "ts": 1797168000000
      },
      {
        "event": "click",
        "campaign_id": "local_24h",
        "task_type": "reengage",
        "ts": 1797168500000
      }
    ]
  }
  ```
- **Response**: HTTP `200..299` → Client tự xóa hàng đợi đã gửi thành công.

### B. API đăng ký lịch Push (`RemotePushServiceTemplate.sendPlanToServer`)
- **Method**: `POST https://api.yourserver.com/v1/push-plan`
- **Body JSON**:
  ```json
  {
    "distinctId": "user_12345",
    "fcmToken": "fcm_device_token_...",
    "pushPlan": [
      {
        "taskType": "reengage_24h",
        "startTime": 1797254400000,
        "pushStrategy": "level_stuck_hint"
      }
    ]
  }
  ```
- **Data Payload Server bắn về qua FCM** (Firebase Admin SDK `data` map — **không** dùng trường `notification` để `onMessageReceived` luôn chạy kể cả khi app đóng):
  ```json
  {
    "opewaynum": "level_stuck_hint",
    "taskType": "reengage_24h",
    "title": "Màn 12 đang chờ bạn!",
    "body": "Vào nhận thêm 1 lượt Gợi ý miễn phí nhé.",
    "highImportance": "1"
  }
  ```
