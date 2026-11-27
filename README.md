# Sales Forecasting Management

Web quản lý forecast & theo dõi KPI bán hàng.

- **Frontend:** React + TypeScript + Vite + Tailwind CSS (cổng **3000**)
- **Backend:** Node.js + Express (cổng 3001, web tự chuyển `/api` sang)
- **Database:** SQLite qua Prisma, file `data/app.db` (chuyển sang PostgreSQL chỉ cần đổi `provider` + `DATABASE_URL`)

## Cài đặt lần đầu

Yêu cầu Node.js 20 trở lên.

```bash
npm run setup      # tạo .env (từ .env.example), cài thư viện, tạo database
npm run dev        # chạy web + API, tự reload khi sửa code
```

Mở http://localhost:3000

Sửa file trong `client/` thì trang tự cập nhật; sửa `server/` hoặc `shared/` thì API tự khởi động lại.
Khi sửa `prisma/schema.prisma` chạy `npm run db:push`.

## Quy trình

1. **Đầu tháng – Import:** tải file *Rà soát cung ứng* (bắt buộc) và *Lịch trả hàng* (tùy chọn), chọn tháng, xem trước, rồi lưu.
   Kế hoạch tháng gồm tồn đầu kỳ, FC nội bộ, FC khách hàng, lịch SX (được tách thành nhiều đợt nếu ô ngày ghi kiểu `15/12: 6k`).
   Import lại cùng tháng sẽ cập nhật kế hoạch và giữ nguyên số đã nhập hằng ngày.
2. **Hằng ngày – Nhập liệu:** trả hàng thực tế, sell-in (số trong ngày), tồn kho thực tế (khi có kiểm kho), ghi chú.
3. **Theo dõi:** Dashboard KPI, Bảng quản lý (bấm vào dòng để xem chi tiết và sửa lịch SX), Xuất Excel.

## Công thức (shared/calc.ts)

| Chỉ số | Cách tính |
|---|---|
| % đạt | Sell-in lũy kế ÷ FC nội bộ |
| % thời gian | Ngày làm việc đã qua ÷ tổng ngày làm việc tháng |
| Chỉ số tiến độ | % đạt ÷ % thời gian |
| Dự báo cuối tháng | Sell-in lũy kế + min(tốc độ bán/ngày × ngày còn lại, tồn hiện tại + SX còn lại) |
| Tồn sổ sách | Tồn đầu + trả thực tế − sell-in |
| Tồn hiện tại | Lần kiểm kho gần nhất + trả sau đó − bán sau đó (chưa kiểm thì = tồn sổ sách) |
| Lệch kho | Tồn thực tế − tồn sổ sách tại ngày kiểm |
| Thiếu hàng so với FC | Tồn hiện tại + SX còn lại < FC nội bộ còn lại |

Ngưỡng cảnh báo chỉnh trong trang **Cài đặt**.

## Cấu trúc

```
client/      giao diện React
server/      API Express, đọc/xuất Excel (ExcelJS)
shared/      kiểu dữ liệu + công thức KPI dùng chung
prisma/      schema database
data/        file database SQLite
doc/         file Excel mẫu
```
