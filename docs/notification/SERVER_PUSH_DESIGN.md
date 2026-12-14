# Thiết Kế Server Tối Ưu Cho Notification (Không Dùng Firebase)

Tài liệu này thiết kế Backend tối ưu hiệu năng và chi phí cho hệ thống **Local Notification + Remote Config + Aggregated Log** (không cần Firebase, không cần đăng nhập tài khoản).

---

## 1. Luồng xử lý tổng thể

```mermaid
flowchart LR
    A["App User<br/>(onStart)"] -->|"GET /v1/noti-config"| B["API Server"]
    A -->|"POST /v1/noti-logs<br/>(batch_id + events[])"| B
    B -->|"Validate + Rate Limit<br/>Trả 202 Accepted (<5ms)"| C["Hàng đợi đệm<br/>(RAM / Redis)"]
    C -->|"Worker nền<br/>(5s hoặc 500 events)"| D["UPSERT Cộng Dồn"]
    D --> E[("noti_daily_stats<br/>(Chỉ vài dòng/ngày)")]
    D -.->|"Tùy chọn debug<br/>(TTL 7-14 ngày)"| F[("noti_logs_raw")]
```

---

## 2. Định danh không cần đăng nhập (`distinctId`)
- App tự sinh 1 `UUID` duy nhất lưu trong `SharedPreferences` (`NotificationRules.getOrCreateDistinctId`) và gửi kèm trong mọi request `GET /v1/noti-config` và `POST /v1/noti-logs`.
- Không cần tài khoản, không cần `fcmToken`.

---

## 3. Cấu trúc Database tối ưu

### Bảng 1: `noti_daily_stats` *(Thống kê cộng dồn theo ngày — Siêu nhẹ)*
Thay vì lưu hàng triệu dòng log thô để rồi `COUNT(*)`, Worker nền cộng dồn thẳng vào bảng này. Dù có 100.000 user/ngày, bảng này mỗi ngày chỉ tăng thêm vài dòng.

```sql
CREATE TABLE noti_daily_stats (
    stat_date     DATE NOT NULL,
    campaign_id   VARCHAR(64) NOT NULL,
    task_type     VARCHAR(64) NOT NULL,
    show_count    BIGINT DEFAULT 0,
    click_count   BIGINT DEFAULT 0,
    dismiss_count BIGINT DEFAULT 0,
    PRIMARY KEY (stat_date, campaign_id, task_type)
);
```

### Bảng 2: `noti_configs` *(Cấu hình động trả về cho App)*
```sql
CREATE TABLE noti_configs (
    id               SERIAL PRIMARY KEY,
    lang             VARCHAR(16) NOT NULL DEFAULT 'vi',
    delay_hours      INT NOT NULL DEFAULT 24,
    quiet_start_hour INT NOT NULL DEFAULT 22,
    quiet_end_hour   INT NOT NULL DEFAULT 8,
    title            TEXT NOT NULL,
    body             TEXT NOT NULL,
    is_active        BOOLEAN DEFAULT TRUE
);
```

### Bảng 3: `noti_logs_raw` *(Tùy chọn để debug, tự xóa sau 7–14 ngày)*
```sql
CREATE TABLE noti_logs_raw (
    id          BIGSERIAL PRIMARY KEY,
    distinct_id VARCHAR(64),
    event       VARCHAR(16) NOT NULL,
    campaign_id VARCHAR(64),
    task_type   VARCHAR(64),
    ts          BIGINT NOT NULL,
    created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
-- Cron hàng ngày: DELETE FROM noti_logs_raw WHERE created_at < NOW() - INTERVAL '14 days';
```

---

## 4. 5 Nguyên Tắc Tối Ưu Trên Server

1. **Fast Ack (`202 Accepted`)**: `POST /v1/noti-logs` chỉ validate độ dài mảng (`<= 200` events), đẩy vào hàng đợi RAM/Redis rồi trả `202` ngay lập tức (< 5ms).
2. **Idempotency bằng `batch_id`**: Lưu `batch_id` vào Redis TTL 10 phút; nếu client rớt mạng gửi lại đúng `batch_id` đó thì trả `202` và bỏ qua để không đếm trùng.
3. **Rate Limiting**: Giới hạn tối đa ~5 request/phút theo `distinctId` hoặc IP để chống spam.
4. **Worker Bulk Upsert**: Mỗi 5 giây (hoặc đủ 500 events), Worker gom theo `(stat_date, campaign_id, task_type)` và chạy 1 lệnh `INSERT ... ON CONFLICT DO UPDATE SET show_count = show_count + EXCLUDED.show_count, ...`.
5. **Vòng lặp tối ưu nội dung**: Theo dõi `click_count / show_count` và `dismiss_count / show_count` trong `noti_daily_stats`. Kịch bản nào có tỷ lệ vuốt bỏ `> 50%` → cập nhật câu chữ hoặc tăng `delay_hours` trong `noti_configs`.

---

## 5. Cách Server Dùng Log Để Quyết Định Gửi Thông Báo Hợp Lý

Mỗi khi `GET /v1/noti-config?distinctId=...&lang=...` được gọi, Server không trả về 1 cấu hình cứng cho tất cả mọi người, mà dựa vào 3 quy tắc sau từ Log:

### A. Chấm điểm kịch bản (Campaign Scoring từ `noti_daily_stats`)
- Tính `CTR = click_count / show_count` và `DismissRate = dismiss_count / show_count`.
- Kịch bản nào có `DismissRate > 50%` hoặc `CTR < 3%` (sau tối thiểu 500 lượt `show`) → tự động hạ ưu tiên hoặc tắt (`is_active = FALSE`), ưu tiên trả về câu chữ có `CTR` cao nhất.

### B. Giãn tần suất chống làm phiền (Anti-Fatigue: On-Device + Server `no_click`)
- **Chạy ngay trên máy (`NotificationRules`)**: Vì không dùng Firebase, khi user bỏ game nhiều ngày không mở app, máy tự đếm `unclicked_shows` (số lần hiện liên tiếp mà không có `click`, kể cả user phớt lờ không vuốt) và tự giãn lịch: `0` lần → `24h`, `1–2` lần → `48h`, `>= 3` lần → `120h` (5 ngày). Khi user mở lại app, `unclicked_shows` tự reset về `0`.
- **Đồng bộ trên Server (`user_noti_state`)**:
```sql
CREATE TABLE user_noti_state (
    distinct_id          VARCHAR(64) PRIMARY KEY,
    consecutive_no_click INT DEFAULT 0, -- số lần show liên tiếp không click
    last_click_at        BIGINT DEFAULT 0,
    preferred_hour       INT DEFAULT -1 -- giờ địa phương user hay bấm (0..23)
);
```
Khi Worker xử lý `POST /v1/noti-logs`:
- Gặp `show` (không kèm `click`) → `consecutive_no_click += 1`
- Gặp `click` → reset `consecutive_no_click = 0`, cập nhật `last_click_at` và `preferred_hour = event.local_hour`.

### C. Học khung giờ rảnh theo múi giờ (`tz_offset_min` & `local_hour`)
- Mỗi event trong `POST /v1/noti-logs` gửi kèm `tz_offset_min` và `local_hour` (`0..23`) để Server học chính xác khung giờ rảnh của user ở mọi quốc gia mà không bị lệch múi giờ UTC.

---

## 6. Tùy chọn nâng cấp tương lai (Nếu sau này cần Push đột xuất)
Nếu về sau game có sự kiện thời gian thực cần bắn ngay tới máy đã đóng app nhiều ngày, bạn chỉ cần thêm Firebase Messaging (`RemotePushServiceTemplate.java`) và 1 bảng `devices (distinct_id, fcm_token)` để gửi Data-only FCM.
