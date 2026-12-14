<div align="center">

# Hệ Thống Sinh Màn Chơi Tự Động — Giải Đố Mũi Tên

### Bộ sinh màn chơi giải đố mũi tên dạng rắn bằng Node.js thuần: đảm bảo 100% giải được, độ phủ lưới 99.6%–100%, phân tầng 10 cấp độ và hỗ trợ kích thước từ 3×3 đến 60×60.

[![Node.js](https://img.shields.io/badge/Node.js-18%20%7C%2020%2B-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org/)
[![Dependencies](https://img.shields.io/badge/Th%C6%B0%20vi%E1%BB%87n%20ngo%C3%A0i-0%20ph%E1%BB%A5%20thu%E1%BB%99c-0ea5e9?style=flat-square)](#ch%E1%BA%A1y-nhanh)
[![Grid](https://img.shields.io/badge/L%C6%B0%E1%BB%9Bi-3x3%20%E2%80%93%2060x60-6366f1?style=flat-square)](#%C4%91%E1%BB%8Bnh-d%E1%BA%A1ng-json--giao-di%E1%BB%87n-api)
[![Coverage](https://img.shields.io/badge/%C4%90%E1%BB%99%20ph%E1%BB%A7-99.6%25%20%E2%80%93%20100%25-22c55e?style=flat-square)](#k%E1%BA%BFt-qu%E1%BA%A3-%C4%91o-hi%E1%BB%87u-n%C4%83ng-v17)
[![Solvable](https://img.shields.io/badge/Gi%E1%BA%A3i%20%C4%91%C6%B0%E1%BB%A3c-100%25-10b981?style=flat-square)](#ki%E1%BA%BFn-tr%C3%BAc-thu%E1%BA%ADt-to%C3%A1n)
[![License](https://img.shields.io/badge/Gi%E1%BA%A5y%20ph%C3%A9p-MIT-blue?style=flat-square)](LICENSE)

[Chạy nhanh](#chạy-nhanh) · [Điểm nổi bật](#điểm-nổi-bật-của-hệ-thống) · [Kiến trúc thuật toán](#kiến-trúc-thuật-toán) · [Phân tầng độ khó](#phân-tầng-độ-khó-cấp-1--cấp-10) · [Định dạng JSON & API](#định-dạng-json--giao-diện-api) · [Hiệu năng](#kết-quả-đo-hiệu-năng-v17) · [Cấu trúc dự án](#cấu-trúc-dự-án)

</div>

---

> [!IMPORTANT]
> **Nguyên tắc cơ chế trò chơi:** Bảng chơi sử dụng mô hình **lưới chấm** (mỗi ô là một chấm tọa độ, mũi tên có tối thiểu 2 chấm). Khi người chơi chạm vào một mũi tên, hệ thống kiểm tra tia thẳng từ đầu mũi tên ra cạnh bảng: nếu thông thoáng thì toàn bộ thân trườn ra ngoài theo đầu; nếu chạm thân/đuôi mũi tên khác (hoặc tự chạm thân) thì nảy về vị trí cũ. Mọi màn chơi xuất ra đều được kiểm chứng giải được 100% không bế tắc.

---

## Điểm nổi bật của hệ thống

| Tính năng | Mô-đun | Mô tả kỹ thuật |
| :--- | :--- | :--- |
| **Sinh đường rắn ngược** | `reverseGenerator.js` | Dùng lưới 1D `Int16Array` kết hợp tìm kiếm sâu (DFS) có ràng buộc, ưu tiên ôm sát biên/mũi tên kề (`hugWeight`) để hạn chế cắt lưới thành ô vụn, chống tạo bậc thang và giữ độ phủ `99.6%–100%`. |
| **Khóa viền & phá chu trình** | `findCycleNodes` | Ở cấp độ cao (`7–10`), tự động quét lật hướng các mũi tên viền vào trong; nếu lật đơn gây chu trình bế tắc, hệ thống tìm nút kẹt trong chu trình để lật đồng thời cặp 2 mũi tên. |
| **Tối ưu leo đồi 2 chiều** | `peelAndMeasureV7` | Thu thập danh sách điểm nóng (`hotList`) theo từng cấp: cấp dễ (`1–4`) lật mở các mũi tên đang bị chặn và hướng ra biên; cấp khó (`6–10`) siết chặt số lối ra đầu, số lựa chọn trung bình và điểm bùng nổ mở khóa. |
| **Bộ giải đồ thị phụ thuộc** | `puzzleSolver.js` | Dựng đồ thị có hướng và chạy sắp xếp tô-pô Kahn độ phức tạp $O(V + E)$ để xác thực 100% khả năng giải, đo độ sâu đường găng và số lối ra hợp lệ ban đầu. |
| **Mô phỏng người chơi** | `difficultyEvaluator.js` | Mô phỏng quá trình tìm đường của người chơi (`simulateHumanSolve`), đo độ dài chuỗi đi liên tục, tần suất tịt nhánh, khoảng nhảy mắt và tỷ lệ mũi tên bị chặn đa hướng. |
| **Chọn ứng viên theo seed** | `levelGenerator.js` | Sinh nhiều ứng viên song song tự co giãn theo diện tích lưới (`12` ứng viên cho `<=10×10`, `4` cho `30×30`, `2–3` cho `30×60`) và chọn màn đạt hàm mất mát thấp nhất. |
| **Giao diện chơi thử trực quan** | `public/app.js` | Hỗ trợ nhập lưới `3×3` đến `60×60`, giữ ô vuông `1:1` tối thiểu `18px/ô` kèm thanh cuộn, hiệu ứng mũi tên trườn/nảy, nút tự giải và sao chép JSON tối giản. |

---

## Kiến trúc thuật toán

Quy trình sinh một màn chơi từ đầu vào cấu hình đến dữ liệu JSON tối giản:

```mermaid
graph TD
    Input["Đầu vào: Rộng × Cao (3..60) · Độ khó (1..10) · Seed"] --> Config["Cấu hình phân tầng (getDifficultyConfig)"]
    Config --> GenLoop["Sinh K ứng viên theo seed (generateReverseArrows)"]

    subgraph ReversePipeline ["Quy trình sinh & tối ưu đường rắn"]
        GenLoop --> P0["Giai đoạn 0: Đặt vòng bọc chữ U/C (placeOrganicEnclosures, cấp 5–10)"]
        P0 --> P1["Giai đoạn 1: Sinh rắn DFS trên Int16Array (tryCreateSnakeArrow)"]
        P1 --> P2["Giai đoạn 2: Hấp thụ ô trống & lấp khe [5, 4, 3, 2] (tryFillEmptyCells)"]
        P2 --> S3a["Giai đoạn 3a/3a+: Khóa viền vào trong & lật cặp phá chu trình"]
        S3a --> S3b["Giai đoạn 3b+: Leo đồi 2 chiều theo điểm nóng (peelAndMeasureV7)"]
    end

    S3b --> Validate["Kiểm tra toàn vẹn (validateLevelIntegrity)"]
    Validate --> Solve["Bộ giải Kahn O(V+E) (solvePuzzle)"]
    Solve --> Eval["Mô phỏng người chơi & chấm điểm (evaluateDifficulty)"]
    Eval --> Select["Chọn ứng viên có hàm mất mát nhỏ nhất"]
    Select --> Output["Xuất JSON tối giản (toMinimalJson) / Hiển thị Canvas"]
```

1. **Giai đoạn 0 (`placeOrganicEnclosures`):** Ở cấp `5–10`, đặt trước các mũi tên bọc dạng chữ `U`/`C` nhằm tạo cấu trúc bao bọc nhiều mũi tên bên trong (tắt ở cấp `1–4` để luồng mở khóa thông thoáng).
2. **Giai đoạn 1 (`tryCreateSnakeArrow`):** Tìm kiếm sâu (DFS) trên mảng 1D `Int16Array`, kết hợp `hugWeight` ôm sát biên/mũi tên lân cận, chống tạo bậc thang, giới hạn trùng hướng trên cùng hàng/cột và áp dụng `outwardBias` ở cấp `1–6`.
3. **Giai đoạn 2 (`tryFillEmptyCells`):** Hấp thụ các ô trống vào đuôi/đầu mũi tên hiện có, xen kẽ bộ lấp `[5, 4, 3, 2]` và cơ chế tách-hấp thụ để đạt độ phủ `99.6%–100%` mà vẫn giữ tỷ lệ mũi tên ngắn thấp.
4. **Giai đoạn 3a & 3a+:** Quét lật hướng khóa viền vào trong; ở cấp `7–10`, khi lật đơn tạo chu trình thì gọi `findCycleNodes` để lật đồng thời cặp 2 mũi tên phá chu trình.
5. **Giai đoạn 3b+:** Leo đồi có mục tiêu dựa trên `hotList` (`'easy'` cho cấp `1–4`, `'hard'` cho cấp `6–10`).
6. **Kiểm chứng & chọn lọc:** Xác thực bằng `validateLevelIntegrity` và `solvePuzzle`, chấm điểm qua `evaluateDifficulty` và xuất kết quả tốt nhất.

---

## Phân tầng độ khó (Cấp 1 → Cấp 10)

Hệ thống lấy **Cấp 10 làm chuẩn gốc** rồi nới dần xuống **Cấp 1**: cấp càng dễ thì mũi tên càng **dài hơn**, ít mũi tên ngắn hơn, xu hướng **hướng ra ngoài biên** mạnh hơn và số lựa chọn an toàn mở khóa nhiều hơn.

| Cấp độ | Hệ số độ dài | Tỷ lệ rắn dài | Vòng bọc | Xu hướng ra biên | Đặc trưng trải nghiệm |
|---|---:|---:|---:|---:|---|
| **9–10 (Trùm)** | `1.00×` | `50%` | `3–10` | `0.00` (khóa viền) | Rất ít lối ra đầu (`1–2`), mở 1 mũi tên chỉ đi thêm `0–2` nước là tịt, phải dò tia xuyên bảng |
| **7–8 (Khó)** | `1.05×` | `55%` | `2–7` | `0.00` (khóa viền) | Ít lối ra (`2–3`), hay tịt nhánh giữa chừng, nhiều mũi tên bị chặn đa hướng |
| **5–6 (Trung bình)** | `1.18×` | `65%` | `1–3` | `0.50` | Mức độ mở khóa cân bằng, bắt đầu phải đổi góc quan sát sau vài nước |
| **3–4 (Dễ)** | `1.35×` | `78%` | `0` | `0.95` | Mũi tên dài thoáng, phần lớn hướng ra cạnh gần nhất, ít bị bế tắc |
| **1–2 (Cơ bản)** | `1.55×` | `88%` | `0` | `1.30` | Mũi tên dài nhất, `85%–95%` hướng ra biên, gỡ liên hoàn rất dễ |

---

## Chạy nhanh

### 1. Cài đặt & chạy kiểm thử

```bash
git clone https://github.com/hoangfhisp/procedural-level-generation.git
cd procedural-level-generation

# Chạy toàn bộ bộ kiểm thử (9/9 bài kiểm tra)
npm test

# Chạy đo hiệu năng đa kích thước (6x6, 10x10, 30x30, 30x60)
npm run benchmark
```

### 2. Sinh màn chơi bằng dòng lệnh

```bash
npm run generate -- --width 10 --height 10 --difficulty 10 --seed mau-1 --out level.json
```

### 3. Khởi chạy giao diện web tương tác

```bash
npm start
```

Mở trình duyệt tại **`http://localhost:3000`**.

---

## Định dạng JSON & Giao diện API

- **API HTTP:** `GET /api/generate?width=30&height=60&difficulty=10&seed=demo`
- **Dữ liệu JSON xuất ra** (giữ tối giản chỉ gồm kích thước và danh sách tọa độ từng mũi tên):

```json
{
  "width": 10,
  "height": 10,
  "arrows": [
    [
      { "x": 1, "y": 2 },
      { "x": 2, "y": 2 },
      { "x": 2, "y": 3 }
    ],
    [
      { "x": 4, "y": 0 },
      { "x": 4, "y": 1 }
    ]
  ]
}
```

---

## Kết quả đo hiệu năng (V17)

Số liệu thực tế từ lệnh `npm run benchmark`:

| Kịch bản | Độ phủ | Số mũi tên | Độ dài TB | Tỷ lệ ngắn | Hướng ra biên | Chỉ ra viền | Lối ra đầu | Lựa chọn TB | Chặn đa hướng | Thời gian |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `6x6` · Cấp 2 | `100.0%` | `6.1` | `5.9` | `14.1%` | `95.8%` | `4.8` | `4.8` | `3.37` | `1.7%` | `9.3ms` |
| `10x10` · Cấp 1 | `100.0%` | `13.9` | `7.2` | `18.2%` | `92.8%` | `8.7` | `8.7` | `5.77` | `21.1%` | `13.4ms` |
| `10x10` · Cấp 5 | `100.0%` | `12.9` | `7.8` | `6.0%` | `75.0%` | `2.1` | `2.1` | `2.56` | `44.6%` | `30.3ms` |
| `10x10` · Cấp 10 | `100.0%` | `13.2` | `7.6` | `6.0%` | `57.2%` | `1.0` | `1.0` | `1.34` | `53.7%` | `32.0ms` |
| `30x30` · Cấp 1 | `100.0%` | `112.3` | `8.0` | `17.5%` | `85.6%` | `25.0` | `25.0` | `12.84` | `67.9%` | `54.5ms` |
| `30x30` · Cấp 5 | `99.9%` | `105.3` | `8.5` | `18.6%` | `75.3%` | `11.0` | `11.0` | `5.93` | `75.6%` | `71.2ms` |
| `30x30` · Cấp 10 | `99.8%` | `107.3` | `8.4` | `12.9%` | `62.8%` | `4.3` | `4.3` | `2.58` | `83.2%` | `87.1ms` |
| `30x60` · Cấp 1 | `99.7%` | `218.0` | `8.2` | `14.9%` | `88.1%` | `33.0` | `33.0` | `14.00` | `74.5%` | `79.9ms` |
| `30x60` · Cấp 5 | `99.7%` | `200.0` | `9.0` | `21.5%` | `78.0%` | `25.5` | `25.5` | `9.55` | `77.2%` | `148.3ms` |
| `30x60` · Cấp 10 | `99.6%` | `208.5` | `8.6` | `16.5%` | `70.0%` | `7.0` | `7.0` | `4.43` | `86.6%` | `390.7ms` |

---

## Cấu trúc dự án

```text
├── src/
│   ├── core/
│   │   ├── types.js               # Kiểu dữ liệu mũi tên, hướng & toMinimalJson()
│   │   ├── rng.js                 # Bộ sinh số ngẫu nhiên theo seed (SeededRandom)
│   │   ├── collisionChecker.js    # Kiểm tra tia thoát, tự chạm thân & toàn vẹn màn chơi
│   │   ├── puzzleSolver.js        # Bộ giải Kahn O(V+E) & đồ thị phụ thuộc
│   │   ├── difficultyConfig.js    # Tham số phân tầng 1..10 & co giãn theo kích thước lưới
│   │   ├── reverseGenerator.js    # Giai đoạn 0..2 & 3a+/3b+ sinh, tối ưu đường rắn
│   │   ├── difficultyEvaluator.js # Mô phỏng người chơi & chấm điểm độ khó 0..100
│   │   └── levelGenerator.js      # Bộ chọn ứng viên tối ưu (hỗ trợ 3x3..60x60)
│   ├── benchmark.js               # Đánh giá hiệu năng đa kích thước
│   ├── cli.js                     # Công cụ dòng lệnh sinh JSON
│   └── server.js                  # Máy chủ HTTP phục vụ giao diện web & /api/generate
├── public/
│   ├── index.html                 # Giao diện nhập Rộng (3..60), Cao (3..60), Độ khó (1..10)
│   ├── style.css                  # Giao diện nền tối & khung cuộn cho lưới lớn
│   └── app.js                     # Canvas 1:1 (tối thiểu 18px/ô), hiệu ứng trườn & Tự giải
├── android_ui/
│   └── ArrowGridView.java             # Custom View Android: xếp lưới nhỏ/lớn, zoom 12x & vẽ mũi tên
├── android_notification/
│   ├── NotificationRules.java         # Luật nhắc nhở: distinctId, Anti-Fatigue, né giờ ngủ & config
│   ├── NotificationLogQueue.java      # Hàng đợi log offline (batch_id, tz_offset_min, local_hour)
│   ├── NotificationHelper.java        # Xin quyền Android 13+, NotificationChannel & click/dismiss
│   ├── LocalReengageReceiver.java     # Cách 1 (Local): hẹn giờ AlarmManager & tự giãn tần suất
│   ├── BootCompletedReceiver.java     # Khôi phục lịch nhắc sau khi khởi động lại máy
│   ├── NotiConfigFetcher.java         # Tải cấu hình động (title/body/delay/giờ ngủ) từ Server
│   ├── RemotePushServiceTemplate.java # (Tùy chọn tương lai) Cách 2: Server-Scheduled FCM
│   └── test/
│       └── NotificationSelfTest.java  # Unit test khung giờ yên tĩnh & Anti-Fatigue backoff
├── docs/
│   └── notification/
│       ├── README_NOTIFICATION.md     # Tài liệu kỹ thuật, quyền Android 13+ & API payload
│       ├── TASK_IMPLEMENTATION.md     # Checklist 5 Phase triển khai & test thực tế
│       └── SERVER_PUSH_DESIGN.md      # Thiết kế Backend (3 bảng SQL, 4 API, 1 Cron Job)
└── test/
    ├── solver.test.js             # Kiểm thử bộ kiểm tra va chạm & bộ giải
    └── generator.test.js          # Kiểm thử bộ sinh, JSON tối giản & phân tầng độ khó
```

---

## Mô-đun Android (UI & Notification)

- **UI Lưới & Zoom (`android_ui/`)**: [ArrowGridView.java](android_ui/ArrowGridView.java) — tự co giãn lưới từ `3×3` đến `60×60`, tỉ lệ thân/đầu thích ứng, pinch-to-zoom tới `12×`, pan giới hạn biên và smart hitbox.
- **Hệ thống Notification (`android_notification/` & `docs/notification/`)**:
  - [Tài liệu kỹ thuật & Quyền Android 13+](docs/notification/README_NOTIFICATION.md)
  - [Checklist Task triển khai từng bước](docs/notification/TASK_IMPLEMENTATION.md)
  - [Thiết kế Server Push & Định danh không cần đăng nhập](docs/notification/SERVER_PUSH_DESIGN.md)

---

## Giấy phép

Dự án được phát hành theo giấy phép [MIT License](LICENSE).
