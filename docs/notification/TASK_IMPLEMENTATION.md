# TASK LIST TRIỂN KHAI NOTIFICATION (KHÔNG DÙNG FIREBASE)

Checklist từng bước để tích hợp hệ thống **Local Notification + Remote Config + Offline Log Batch** vào `AdrNative_Study`.

---

## Phase 1: Chuẩn bị & Quyền (Bắt buộc)
- [ ] **Task 1.1**: Copy 6 file production vào `app/src/main/java/com/example/adrnative_study/notification/`:
  - `NotificationRules.java`
  - `NotificationLogQueue.java`
  - `NotificationHelper.java`
  - `LocalReengageReceiver.java`
  - `BootCompletedReceiver.java`
  - `NotiConfigFetcher.java`
- [ ] **Task 1.2**: Khai báo quyền (`POST_NOTIFICATIONS`, `RECEIVE_BOOT_COMPLETED`, `INTERNET`) và 2 receiver (`LocalReengageReceiver`, `BootCompletedReceiver`) trong `AndroidManifest.xml`.
- [ ] **Task 1.3**: Thêm đoạn xin quyền `POST_NOTIFICATIONS` (API 33+) trong `Activity` (nên hỏi sau khi user chơi xong màn 1).

---

## Phase 2: Tích hợp Vòng Đời App (`onStart` / `onStop`)
- [ ] **Task 2.1**: Trong `Activity.onStart()`:
  - `NotificationRules.recordAppOpen(this);`
  - `LocalReengageReceiver.cancelAll(this);`
  - `NotiConfigFetcher.fetchAsync(this, "https://api.yourserver.com/v1/noti-config");`
  - `NotificationLogQueue.flushAsync(this, "https://api.yourserver.com/v1/noti-logs");`
- [ ] **Task 2.2**: Trong `Activity.onStop()`:
  - `LocalReengageReceiver.scheduleOnAppBackground(this);`
- [ ] **Task 2.3 (Nâng cấp Production)**: Khi sẵn sàng thêm `androidx.work:work-runtime`, chuyển phần hẹn giờ từ `AlarmManager` sang `WorkManager` để tối ưu pin (Doze Mode) trên Xiaomi/Realme/Oppo.

---

## Phase 3: Triển khai Backend Tối Ưu (Không cần Firebase)
- [ ] **Task 3.1**: Tạo bảng `noti_daily_stats` và `noti_configs` theo `SERVER_PUSH_DESIGN.md`.
- [ ] **Task 3.2**: Viết API `GET /v1/noti-config` trả về `delayHours`, `quietStartHour`, `quietEndHour`, `title`, `body`.
- [ ] **Task 3.3**: Viết API `POST /v1/noti-logs` trả `202 Accepted` ngay, kiểm tra `batch_id` chống trùng và cộng dồn vào `noti_daily_stats` qua Worker nền.

---

## Phase 4: Kiểm thử trên điện thoại thật trước khi Release
- [ ] **Test 1 (Quyền Android 13+)**: Cài mới app, kiểm tra popup xin quyền thông báo hiện đúng lúc.
- [ ] **Test 2 (Nhắc khi thoát app)**: Tạm đặt `delayHours` nhỏ hoặc test `AlarmManager` sau 10 giây, thoát app → thông báo hiện đúng nội dung.
- [ ] **Test 3 (Hủy lịch khi quay lại)**: Thoát app rồi mở lại ngay → lịch cũ bị hủy, không hiện thông báo.
- [ ] **Test 4 (Reboot)**: Đặt lịch rồi khởi động lại máy → `BootCompletedReceiver` khôi phục lịch thành công.
- [ ] **Test 5 (Giờ yên tĩnh & Unit Test)**: Chạy `NotificationSelfTest` đảm bảo toàn bộ test khung giờ ngủ pass 100%.
- [ ] **Test 6 (Log Batch)**: Bấm vào thông báo (log `click`) và vuốt xóa thông báo (log `dismiss`), mở lại app kiểm tra `noti_daily_stats` trên server tăng đúng số liệu.
