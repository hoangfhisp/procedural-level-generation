# Thiết Kế Server Quản Lý Push Notification (Không Cần Đăng Nhập)

Tài liệu này mô tả chi tiết cách Backend nhận dạng thiết bị, quản lý lịch nhắc (`push_plans`), gửi FCM đúng lúc và thu thập log tương tác — dựa trên kiến trúc `PushNetworkHelper` + `MyFirebaseMessagingService` của GoGo! Blast.

---

## 1. Làm sao biết đúng chiếc điện thoại khi App không có Đăng nhập?

Thay vì `user_id` từ tài khoản, hệ thống dùng **2 mã định danh**:

1. **`distinctId` (ID thiết bị do App tự tạo)**:
   - Lần đầu tiên mở app, client sinh 1 chuỗi `UUID.randomUUID().toString()` và lưu cố định trong `SharedPreferences`.
   - Miễn người dùng chưa xóa dữ liệu / gỡ app, `distinctId` là duy nhất cho lần cài đặt đó.
2. **`fcmToken` (Địa chỉ nhận tin do Firebase cấp)**:
   - Firebase Messaging SDK tự động lấy `fcmToken` riêng cho từng máy + từng app. Đây là "địa chỉ" để Server bắn thông báo tới đúng thiết bị.
   - Khi `FirebaseMessagingService.onNewToken(token)` chạy, app gửi cặp `(distinctId, fcmToken)` lên Server để cập nhật.

```java
// Helper lấy distinctId cố định trên Android (không cần đăng nhập)
public static String getOrCreateDistinctId(Context context) {
    SharedPreferences sp = context.getSharedPreferences("arrow_device_id", Context.MODE_PRIVATE);
    String id = sp.getString("distinct_id", null);
    if (id == null) {
        id = java.util.UUID.randomUUID().toString();
        sp.edit().putString("distinct_id", id).apply();
    }
    return id;
}
```

---

## 2. Cấu Trúc Database (3 Bảng)

```sql
-- 1. Quản lý thiết bị & token hiện tại
CREATE TABLE devices (
    distinct_id   VARCHAR(64) PRIMARY KEY,
    fcm_token     TEXT NOT NULL,
    language      VARCHAR(16) DEFAULT 'vi',
    version_code  INT DEFAULT 1,
    last_open_at  BIGINT NOT NULL,
    token_valid   BOOLEAN DEFAULT TRUE,
    updated_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. Hàng đợi lịch hẹn nhắc người dùng
CREATE TABLE push_plans (
    id             BIGSERIAL PRIMARY KEY,
    distinct_id    VARCHAR(64) NOT NULL REFERENCES devices(distinct_id),
    task_type      VARCHAR(64) NOT NULL,      -- vd: reengage_24h, reengage_72h
    push_strategy  VARCHAR(64) NOT NULL,      -- mã kịch bản (opewaynum)
    send_time      BIGINT NOT NULL,           -- epoch ms dự kiến bắn
    status         VARCHAR(16) DEFAULT 'pending', -- pending | sent | cancelled | failed
    created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_push_plans_due ON push_plans (status, send_time);

-- 3. Log phản hồi để đo tỷ lệ click / vuốt xóa
CREATE TABLE noti_logs (
    id           BIGSERIAL PRIMARY KEY,
    distinct_id  VARCHAR(64),
    event        VARCHAR(16) NOT NULL,        -- arrive | show | click | dismiss
    campaign_id  VARCHAR(64),
    task_type    VARCHAR(64),
    ts           BIGINT NOT NULL
);
```

---

## 3. 4 API Giao Tiếp Client ↔ Server

### API 1: `POST /v1/push/register`
Gọi khi `onNewToken` hoặc khi mở app lần đầu.
- **Request**:
  ```json
  {
    "distinctId": "550e8400-e29b-41d4-a716-446655440000",
    "fcmToken": "dK9x...fcm_token...",
    "language": "vi",
    "versionCode": 1
  }
  ```
- **Xử lý Server**: `UPSERT` vào bảng `devices`, đặt `token_valid = TRUE`, `last_open_at = NOW()`.

### API 2: `POST /v1/push/plan`
Gọi khi user thoát app (`Activity.onStop()`).
- **Request**:
  ```json
  {
    "distinctId": "550e8400-e29b-41d4-a716-446655440000",
    "fcmToken": "dK9x...fcm_token...",
    "pushPlan": [
      {
        "taskType": "reengage_24h",
        "startTime": 1797254400000,
        "pushStrategy": "level_stuck_hint"
      }
    ]
  }
  ```
- **Xử lý Server**:
  1. `UPSERT` `devices`.
  2. Hủy các lịch `pending` cũ của `distinctId` (`UPDATE push_plans SET status = 'cancelled' WHERE distinct_id = ? AND status = 'pending'`).
  3. Insert các plan mới với `status = 'pending'`.

### API 3: `POST /v1/push/cancel`
Gọi khi user mở lại app (`Activity.onStart()`), để không bắn nhầm người đang chơi.
- **Request**:
  ```json
  {
    "distinctId": "550e8400-e29b-41d4-a716-446655440000"
  }
  ```
- **Xử lý Server**:
  1. `UPDATE push_plans SET status = 'cancelled' WHERE distinct_id = ? AND status = 'pending'`.
  2. `UPDATE devices SET last_open_at = NOW() WHERE distinct_id = ?`.

### API 4: `POST /v1/noti-logs`
Gọi từ `NotificationLogQueue.flushAsync(...)` khi app mở lại có mạng.
- **Request**:
  ```json
  {
    "distinctId": "550e8400-e29b-41d4-a716-446655440000",
    "events": [
      { "event": "arrive", "campaign_id": "level_stuck_hint", "task_type": "reengage_24h", "ts": 1797254401000 },
      { "event": "show",   "campaign_id": "level_stuck_hint", "task_type": "reengage_24h", "ts": 1797254401100 },
      { "event": "click",  "campaign_id": "level_stuck_hint", "task_type": "reengage_24h", "ts": 1797254900000 }
    ]
  }
  ```
- **Response**: `200 OK` → Client xóa hàng đợi local.

---

## 4. Cron Job Gửi FCM (Chạy mỗi 1–5 phút)

```text
1. Query tối đa 500 bản ghi đến hạn:
   SELECT p.id, p.task_type, p.push_strategy, d.fcm_token, d.language
   FROM push_plans p
   JOIN devices d ON p.distinct_id = d.distinct_id
   WHERE p.status = 'pending'
     AND d.token_valid = TRUE
     AND p.send_time <= NOW_MS
   LIMIT 500;

2. Với mỗi bản ghi, tra nội dung (title, body) theo (push_strategy, language).

3. Gửi Data-only FCM qua Firebase Admin SDK (KHÔNG dùng field "notification"):
   message = {
     token: d.fcm_token,
     data: {
       opewaynum: p.push_strategy,
       taskType: p.task_type,
       title: "...",
       body: "...",
       highImportance: "1"
     },
     android: { priority: "high" }
   }

4. Xử lý kết quả:
   - Thành công: UPDATE push_plans SET status = 'sent' WHERE id = p.id
   - Lỗi UNREGISTERED / INVALID_ARGUMENT:
       UPDATE devices SET token_valid = FALSE WHERE distinct_id = p.distinct_id
       UPDATE push_plans SET status = 'failed' WHERE id = p.id
```

> **Mẹo quan trọng:** Luôn gửi **Data-only FCM** (`data` map, bỏ `notification` map) để `MyFcmService.onMessageReceived` luôn được gọi kể cả khi app đóng — nhờ đó client mới kiểm tra được luật `isShownToday` và ghi nhận log `arrive` / `show` / `dismiss`.
