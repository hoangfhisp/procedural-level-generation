# TASK LIST TRIỂN KHAI HỆ THỐNG NOTIFICATION

Dùng checklist này để tích hợp lần lượt từ **Cách 1 (Local)** → **Log Analytics** → **Cách 2 (Server FCM)** vào dự án Android (`AdrNative_Study` / `adr_arrow`).

---

## Phase 1: Chuẩn bị & Xin quyền (Bắt buộc)
- [ ] **Task 1.1**: Copy 4 file cơ bản vào package `com.example.adrnative_study.notification`:
  - `NotificationRules.java`
  - `NotificationLogQueue.java`
  - `NotificationHelper.java`
  - `LocalReengageReceiver.java`
- [ ] **Task 1.2**: Thêm quyền `POST_NOTIFICATIONS` và khai báo `<receiver android:name=".notification.LocalReengageReceiver" android:exported="false" />` vào `AndroidManifest.xml`.
- [ ] **Task 1.3**: Thêm đoạn xin quyền `POST_NOTIFICATIONS` (API 33+) trong `Activity` chính (nên hỏi sau khi user hoàn thành màn 1 hoặc bấm nút bật nhắc nhở để tránh bị từ chối ngay lúc mới mở app).

---

## Phase 2: Triển khai Cách 1 — Local Notification (Chưa cần Server)
- [ ] **Task 2.1**: Trong `Activity.onStart()`:
  - Gọi `NotificationRules.recordAppOpen(this);`
  - Gọi `LocalReengageReceiver.cancelAll(this);` (hủy lịch nhắc cũ để không nhắc người đang chơi).
- [ ] **Task 2.2**: Trong `Activity.onStop()`:
  - Gọi `LocalReengageReceiver.scheduleOnAppBackground(this);` (đặt lịch +24h, tự né giờ ngủ `22:00–08:00`).
- [ ] **Task 2.3 (Khuyên làm thêm trước khi release)**: Tạo `BootCompletedReceiver` lắng nghe `android.intent.action.BOOT_COMPLETED` để gọi lại `scheduleOnAppBackground(context)` khi người dùng khởi động lại máy (vì `AlarmManager` bị xóa sau khi reboot).
- [ ] **Task 2.4**: Tùy chọn thêm nhiều mốc nhắc nếu muốn (ví dụ: 24h, 72h, 7 ngày) bằng cách truyền `REQ_CODE` khác nhau vào `LocalReengageReceiver`.

---

## Phase 3: Đo lường & Gửi Log (Offline-First)
- [ ] **Task 3.1**: Kiểm tra các điểm ghi log đã gắn sẵn:
  - Khi hiện thông báo → `NotificationLogQueue.enqueue(..., "show", ...)`
  - Khi user bấm vào thông báo → `NotificationLogQueue.enqueue(..., "click", ...)`
  - Khi user vuốt xóa thông báo → `NotificationLogQueue.enqueue(..., "dismiss", ...)`
- [ ] **Task 3.2**: Chọn 1 trong 2 nơi nhận log:
  - *Dùng Firebase Analytics*: Thay phần thân `enqueue()` bằng `firebaseAnalytics.logEvent(...)`.
  - *Dùng Server riêng*: Gọi `NotificationLogQueue.flushAsync(this, "https://api.yourserver.com/v1/noti-logs")` trong `Activity.onStart()`.

---

## Phase 4: Nâng cấp lên Cách 2 — Server-Scheduled FCM (Khi có Backend)
- [ ] **Task 4.1**: Thêm `com.google.firebase:firebase-messaging` vào `app/build.gradle.kts` và gắn `google-services.json`.
- [ ] **Task 4.2**: Copy `RemotePushServiceTemplate.java`, tạo `MyFcmService extends FirebaseMessagingService`:
  - `onNewToken(token)` → gửi `token` + `distinctId` lên server.
  - `onMessageReceived(msg)` → gọi `RemotePushServiceTemplate.handleRemoteDataPayload(this, msg.getData())`.
- [ ] **Task 4.3**: Thay `LocalReengageReceiver.scheduleOnAppBackground` bằng `RemotePushServiceTemplate.sendPlanToServer(...)` trong `onStop()`, và gọi API hủy lịch trên server trong `onStart()`.
- [ ] **Task 4.4**: Đảm bảo Backend bắn FCM bằng **Data-only payload** (không kèm key `notification`) để `onMessageReceived` luôn kiểm soát được luật `isShownToday` và ghi log `arrive`.

---

## Phase 5: Checklist Test trên điện thoại thật trước khi Release
- [ ] **Test 1 (Quyền Android 13+)**: Cài mới app, kiểm tra popup xin quyền thông báo hiện đúng lúc và bấm Allow.
- [ ] **Test 2 (Nhắc khi thoát app)**: Tạm đổi `DELAY_24H_MS = 10_000L` (10 giây), bấm Home thoát app → sau 10 giây thông báo hiện lên.
- [ ] **Test 3 (Hủy lịch khi quay lại)**: Thoát app rồi mở lại ngay trong 5 giây → thông báo **không** hiện.
- [ ] **Test 4 (Chống trùng cùng ngày)**: Đã hiện 1 lần hôm nay → đặt lịch lại trong cùng ngày phải bị `isShownToday` chặn.
- [ ] **Test 5 (Giờ yên tĩnh)**: Chạy `NotificationSelfTest` hoặc test đặt lịch lúc 23:00 → phải tự dời sang `09:00` sáng hôm sau.
- [ ] **Test 6 (Click & Dismiss Log)**: Bấm vào thông báo (mở lại app + log `"click"`); vuốt xóa thông báo (log `"dismiss"`).
