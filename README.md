# Helen Class Tracker

Ứng dụng Angular 22 local-first giúp giáo viên quản lý lớp, roster, chuyên cần, bài tập, điểm và báo cáo. Mọi thao tác được ghi vào IndexedDB trước khi đưa vào hàng đợi Google Sheets, vì vậy mất mạng hoặc hết hạn OAuth không làm mất dữ liệu.

## Yêu cầu

- Node.js `>=24.15.0` hoặc phiên bản được Angular 22 hỗ trợ
- npm 11+
- Trình duyệt hiện đại có IndexedDB, Web Crypto và Canvas

Máy phát triển hiện tại dùng Node portable trong `.tools/node-v24.15.0-win-x64`. Thư mục `.tools` và file zip chỉ phục vụ môi trường local, không cần deploy.

```powershell
$env:PATH = "$PWD\.tools\node-v24.15.0-win-x64;$env:PATH"
npm install
npm start
npm run build
npm test -- --run
```

## Google Cloud

1. Tạo một Google Cloud project.
2. Mở APIs & Services, bật Google Sheets API. Drive API có thể được bật nếu cần tìm spreadsheet đã tạo.
3. Cấu hình OAuth consent screen và thêm tài khoản test khi app còn ở chế độ Testing.
4. Tạo OAuth Client ID loại Web application.
5. Thêm JavaScript origin phát triển, ví dụ `http://localhost:4200`.
6. Thêm origin production chính xác, ví dụ `https://tracker.example.com`.
7. Điền Client ID công khai vào `src/environments/environment.ts` tại `googleClientId`.
8. Chạy ứng dụng, mở Cài đặt và chọn Kết nối Google.
9. Tạo spreadsheet `Helen Class Tracker`; cấu trúc gồm `_META` ẩn và một tab cho mỗi mã lớp.

Không dùng client secret trong SPA. Scope là `https://www.googleapis.com/auth/drive.file`. Access token chỉ nằm trong bộ nhớ, không lưu vào localStorage hoặc IndexedDB.

## Kiến trúc dữ liệu

Các persistent ID là UUID và tên học sinh không bao giờ là khóa. `Student` giữ `aliases`; `Enrollment` nối học sinh với lớp theo khoảng ngày. `ClassSession` luôn tham chiếu `termId`. Attendance và homework mặc định được suy ra là thành công; chỉ ngoại lệ mới cần thao tác nhanh trên UI.

IndexedDB schema v1 gồm: `classes`, `terms`, `students`, `enrollments`, `sessions`, `attendance`, `homeworkTasks`, `homeworkStatus`, `assessments`, `assessmentResults`, `notes`, `syncQueue`, `conflicts`, `settings`.

Pending homework không phải text rời. `StudentHomeworkStatus` trỏ về `HomeworkTask` gốc; khi bổ sung, record gốc chuyển sang `MADE_UP` và nhận `resolvedAt`, `resolvedSessionId`.

## Đồng bộ Google Sheets

Luồng ghi là UI → IndexedDB → sync queue → UI cập nhật ngay → batch Google API. Tab lớp sử dụng bảng sự kiện machine-friendly với `recordId`, `sessionId`, `studentId`, `updatedAt`; update dựa trên map record ID tới row. Xung đột MVP dùng bản có `updatedAt` mới hơn và giữ mô hình `SyncConflict` cho audit. Khi Google lỗi, queue được giữ nguyên và giao diện yêu cầu kết nối lại.

`_META` lưu `schemaVersion: 1`, cấu hình spreadsheet, classes, terms, students, aliases, enrollments và settings. Metadata giữ Google numeric `sheetId`, nên đổi tên lớp không tạo nhầm tab mới.

## Excel export

Report tạo workbook bằng ExcelJS:

- `DETAILS`: frozen header, filter, alternating rows, wrap notes, cột ngày/điểm/phần trăm.
- `SUMMARY`: KPI và bảng học sinh, tách on-time homework với eventual completion.
- `CHARTS`: vùng chứa biểu đồ. Dữ liệu điểm được chuẩn hóa bằng `score / maxScore * 100` trước khi tổng hợp.

## Giới hạn MVP

- Mô hình và Google REST adapter đã có, nhưng provisioning/tìm spreadsheet và orchestration sync hoàn chỉnh cần Client ID thật để kiểm thử end-to-end.
- Legacy XLSX import là Phase 2; dữ liệu mơ hồ phải được người dùng xác nhận.
- App ưu tiên một giáo viên; conflict model đã chuẩn bị cho mở rộng nhiều thiết bị.
- Không commit dữ liệu học sinh, token, file export hoặc Google credentials.
