# PROJECT LOG: Higen - Multi-Device Web Previewer

## 1. TỔNG QUAN DỰ ÁN
- **Tên dự án:** Higen
- **Mục tiêu:** Công cụ giúp lập trình viên xem giao diện website của chính họ trên nhiều thiết bị (iPhone, iPad, MacBook, Windows) cùng lúc. Lấy cảm hứng từ [Responsively App](https://github.com/responsively-org/responsively-app).
- **Cách dùng:** clone repo từ GitHub, `npm install`, `npm run dev`, mở http://localhost:5173. Một người dùng, chạy local.
- **Trạng thái hiện tại:** Kiến trúc mới đã chạy được — mỗi thiết bị là một trình duyệt Chromium thật do Playwright điều khiển, hình ảnh truyền về qua WebSocket. Giao diện 100% tiếng Anh, có theme sáng/tối.

## 2. NHẬT KÝ CHI TIẾT CÁC THAY ĐỔI & SỰ CỐ (TIMELINE)

### Giai đoạn 1: Khởi tạo bằng iframe (đã bỏ)
- **Yêu cầu ban đầu:** Nhúng trang web bằng `<iframe>`.
- **Sự cố:** `chat.deepseek.com`, `steamp.com` báo trắng màn hình / "Max challenge attempts exceeded" do `X-Frame-Options` và CSP chặn nhúng.
- **Kết luận:** Từ bỏ iframe. Các tính năng đồng bộ cuộn, đồng bộ click, chụp ảnh đều chết vì Cross-Origin.

### Giai đoạn 2: Cài đặt môi trường (sự cố cũ, giữ để tra cứu)
- `npm` không nhận diện → cài Node.js LTS, tích "Add to PATH", mở lại PowerShell.
- `npm.ps1 cannot be loaded` → `Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned`.
- `ENOENT ... D:\c\package.json` → phải `cd D:\C\higen` trước khi chạy.
- `'src/' does not have a commit checked out` → do lỡ `git init` trong `src`, xử lý bằng `Remove-Item -Force -Recurse src\.git`.
- Cảnh báo `LF will be replaced by CRLF` → bình thường trên Windows.
- Lỗi parse JSX → cấu trúc thẻ sai khi copy/paste.

### Giai đoạn 3: Landing page
- Đổi tên thành "Higen", nút "Get Started" chuyển sang trang Preview.
- Logo `public/logo.png` (tia sét tím) thay SVG ngọn núi.
- Bỏ bình nước và swatches màu, dọn state không dùng.
- Ép `100vh` + `overflow: hidden` để giao diện vừa khít màn hình.

### Giai đoạn 4: Chuyển sang kiến trúc "trình duyệt từ xa"
- **Chốt phương án:** mỗi thiết bị là một `BrowserContext` của Chromium do Playwright điều khiển; hình ảnh trả về qua WebSocket; sự kiện chuột/bàn phím chuyển ngược lại trình duyệt.
- **Backend mới:** `server/index.mjs` — HTTP API (`/api/health`, `/api/normalize`, `/api/device/open`, `/api/device`) và WebSocket (`/ws`).
- **Frontend mới:** `src/ResponsivePreview.tsx` viết lại — mỗi thiết bị là một `<canvas>`, không còn iframe, bỏ `html2canvas`.
- **Chạy chung:** `npm run dev` dùng `concurrently` bật cả backend (8787) và Vite (5173); Vite proxy `/api` và `/ws`.
- **Thiết bị:** iPhone SE, iPhone 14, iPhone 14 Pro Max, Pixel 7, iPad mini, iPad Pro, MacBook Air, MacBook Pro, Windows FHD, Galaxy Fold. Giới hạn 6 thiết bị cùng lúc.
- **Giao diện:** theme sáng/tối (lưu localStorage), segmented control Off / Scroll / Click+Scroll, nút Back / Next / Reload, chụp PNG từng thiết bị hoặc tất cả.

### Sự cố gặp phải khi làm backend (quan trọng, tránh lặp lại)
1. **`process.env` trong file React** → Vite không định nghĩa biến này, ném lỗi ngầm trong `onmessage` khiến stream "chết lặng". Đã bỏ toàn bộ.
2. **`deviceScaleFactor` 2–3** → khung hình JPEG trả về trắng/đen. Đã cố định `deviceScaleFactor: 1`.
3. **CDP `Page.startScreencast`** → trong tiến trình server luôn trả khung trắng (dù chạy Playwright độc lập thì đúng). Thay hoàn toàn bằng `page.screenshot({ type: 'jpeg' })` theo nhịp ~160ms.
4. **Chụp màn hình trước khi `goto`** → Chrome trả khung trắng vĩnh viễn cho trang đó. Cách xử lý: chỉ bắt đầu vòng chụp **sau khi trang load xong**, dừng vòng chụp khi điều hướng.
5. **`goto({ waitUntil: 'load' })`** có thể treo → dùng `domcontentloaded` rồi `waitForLoadState('load')` có timeout.
6. **Gửi lệnh `open` ngay sau `ws.onopen`** không được xử lý → chỉ gửi khi nhận bản tin `ready` từ server.
7. **`server.listen` trùng cổng** khi tiến trình cũ chưa chết (`EADDRINUSE`) → kiểm tra và dừng tiến trình cũ trước.
8. **Lỗi font mozjpeg**: file `src/ResponsivePreview.tsx` từng bị lưu sai bảng mã, ký tự Unicode hỏng thành `Ã`, `â€¦`, `ðŸ“·`. Đã thay bằng nhãn ASCII: `Back`, `Next`, `Reload`, `Shot`, `X`, `Light`/`Dark`, `Loading...`, `|`, `x`.
9. **`src/app.tsx` vs `src/App.tsx`** không thống nhất hoa/thường → `tsc` lỗi TS1149. Đã đổi tên thành `App.tsx`.

## 3. KIẾN TRÚC THƯ MỤC HIỆN TẠI
```text
D:\C\higen\
├── docs/
│   ├── screenshot-dark.png
│   └── screenshot-light.png
├── public/
│   └── logo.png
├── server/
│   └── index.mjs            # API + WebSocket + quản lý BrowserContext
├── src/
│   ├── webgl/
│   │   └── heroCanvas.ts
│   ├── App.tsx              # Landing page + chuyển view
│   ├── main.tsx
│   ├── devices.ts           # Bảng dữ liệu phần cứng từng model (notch, bo góc, safe area)
│   ├── DeviceChrome.tsx     # Vẽ khung máy thật: Dynamic Island, tai thỏ, lỗ khoan, nút Home, camera bar
│   ├── ResponsivePreview.tsx# Canvas stream, input relay, sync, screenshot
│   └── style.css            # Landing + workspace + theme tokens
├── index.html
├── README.md
├── package.json
├── vite.config.ts           # proxy /api và /ws sang :8787
└── log.md                   # File này
```

## 4. LỆNH THƯỜNG DÙNG
| Lệnh | Việc |
|---|---|
| `npm install` | Cài phụ thuộc |
| `npm run setup` | Tải Chromium cho Playwright (lần đầu, ~150MB) |
| `npm run dev` | Bật cả backend (:8787) và giao diện (:5173) |
| `npm run build` | Kiểm tra TypeScript + build |

## 5. VIỆC CÒN LẠI
- Zalo/Facebook Messenger (chưa ảnh chụp, không hiện để tránh ảnh hưởng log)
- Đợt 3 — Bàn phím ảo (CDP + vẽ iOS/Android + toggle + kiểm tra hành vi web)
- Đợt 4 — Hoàn thiện: icon SVG, thiết bị tùy chỉnh, `.higen.json`, hồ sơ bền vững, banner Cloudflare, README
- Tự reload các thiết bị khi file nguồn của dự án được sửa (đang phải bấm Reload).
- Zoom/pan từng khung thiết bị.
- Phím tắt (`1..9` chọn thiết bị, `Ctrl+R` reload tất cả).

## 6. ĐÃ HOÀN THÀNH — ĐỢT 1: KHUNG MÁY THẬT
- Tạo `src/devices.ts`: bảng dữ liệu phần cứng cho 12 model (kích thước, DPI, kiểu notch, bo góc, safe area, độ dày viền, có khung hay không).
- Tạo `src/DeviceChrome.tsx`: vẽ 5 kiểu khung máy theo đúng thiết bị thật.
  - **Dynamic Island** — iPhone 14 Pro Max (viên thuốc khoét rời, canh giữa, trùm lên vùng trên).
  - **Tai thỏ** — iPhone 14, iPhone 11, MacBook Air/Pro (khoét màn hình, bo góc dưới).
  - **Lỗ khoan camera** — Pixel 7, Galaxy S23, Galaxy Fold.
  - **Nút Home + cằm** — iPhone SE (không notch, có nút tròn).
  - **Không khung** — iPad mini, iPad Pro, Windows FHD (chỉ canvas).
- Notch **trùm lên** vùng nội dung (không đẩy nội dung xuống), đúng như máy thật — người dùng thấy chính xác vùng bị thiết bị che.
- Nút **Bezel On/Off** trên toolbar, lưu lựa chọn vào localStorage.
- Danh sách thiết bị chia nhóm: iPhone / Android / iPad / Desktop.
- Đồng bộ safe area vào trang qua `addInitScript` của Playwright: biến CSS `--higen-safe-top` và `--higen-safe-bottom` được bơm vào mọi trang load trong phiên.
- Thêm model mới: iPhone 11, Galaxy S23, Galaxy Fold chuyển sang lỗ khoan.
- Bỏ hoàn toàn CSS notch giả (`.notch` / `.notch-bar`) khỏi `style.css`.

### Sự cố trong Đợt 1
1. **Notch đẩy nội dung xuống** → dải đen lộ ra phía trên. Sửa: đặt notch `position: absolute` trùm lên trong `.device-screen`.
2. **iPad hiện lỗ camera** → do nhánh `notch === 'none'` vẫn vẽ `PunchHole`. Sửa: bỏ hẳn nhánh đó.
3. **Pixel 7 mất lỗ khoan** → `hasOwnFrame` loại nhầm `punch-hole`. Sửa: chỉ loại `none`.
4. **iPhone SE tràn viền** do thiếu giới hạn `maxWidth`. Sửa: đặt `maxWidth` cho khung không có viền.
5. **MacBook khung kỳ** → trước đó vẽ như điện thoại (notch + khối camera đen chiếm chỗ). Sửa: tách hẳn nhánh `family === 'laptop'`, vẽ vỏ laptop thật (viền trên có 3 chấm macOS + camera nhỏ, cằm có logo HIGEN, chân đế rộng hơn màn hình). Camera thu nhỏ 58×12px.
6. **Cuộn chuột rò ra ngoài** → con lăn trong khung thiết bị cuộn luôn cả vùng workspace. Sửa: gắn listener `wheel` native với `passive: false` trên `.preview-area`, chỉ `preventDefault` khi mục tiêu nằm trong `.device-canvas` / `.device-frame`. Kết quả: cuộn trong khung → chỉ cuộn trang đó; cuộn ra vùng nền → cuộn danh sách thiết bị.

### Sự cố Đợt 1 — lần sửa thứ hai (mặc định + scroll không chạy)
7. **Mặc định Sync = Scroll** gây cảm giác "cuộn chung". Sửa: mặc định đổi sang **Off**, lưu lựa chọn vào `localStorage` (`higen-sync`). Người muốn đồng bộ phải tự bật.
8. **Scroll hoàn toàn không chạy** — nguyên nhân thật:
   - `wheel` được trình duyệt bắn vào phần tử **DIV** trong khung (không phải canvas), nên listener gắn trực tiếp lên canvas không bao giờ bắt được.
   - `stopPropagation()` trong listener ở phase capture chặn luôn sự kiện tới `onWheel` của React → đã bỏ `stopPropagation`, chỉ giữ `preventDefault`.
   - React gắn `wheel` ở chế độ passive nên `preventDefault` trong `onWheel` không có hiệu lực → cần listener native `passive: false` đặt trên vùng cuộn (`.preview-area`), không phải trên canvas.
   - **Bài học khi test:** `data:` URL bị server từ chối (chỉ nhận `http/https`), và lỗi bị nuốt thành web trắng — nhiều lần test nhầm trang trống. Từ nay test scroll phải dùng một HTTP server local trả trang cao thật.
   - Kết quả đo: cuộn trong khung iPhone → canvas đổi nội dung, workspace `scrollTop = 0`; cuộn ở nền → workspace `scrollTop = 400`. Ảnh chụp cho thấy iPhone tới "Section 10" còn iPad vẫn ở "Section 2" → cuộn độc lập đúng.


## 7. ĐÃ HOÀN THÀNH — ĐỢT 2: TỐI ƯU FPS & THU GỌN GIAO DIỆN
- **Pipeline Screencast CDP ([server/index.mjs](file:///d:/C/higen/server/index.mjs)):**
  - Bỏ hoàn toàn vòng lặp `tickRefresh()` (`window.scrollBy(0, 1) / (-1)`) từng chạy mỗi 45ms/400ms; thay bằng chụp đúng 1 khung ban đầu (`captureOnce`) sau 250ms nếu trang tĩnh chưa tự emit khung hình khi vừa load, sau đó giữ **0 fps** khi trang tĩnh đứng yên.
  - Phân tầng tần suất trong `onCastFrame` + `startCast`: thiết bị đang thao tác chạy **25fps** (`everyNthFrame: 1`, quality **58**), thiết bị idle giới hạn **2fps** (`everyNthFrame: 15`, quality **78**), tự chuyển về quality **78** khi người dùng dừng tay. Gọi `Page.stopScreencast` trước khi chuyển mode và `Page.bringToFront` khi kích hoạt mode `active`.
  - Bật lại chống trùng khung bằng `zlib.crc32` (`emitFrame(buf, true)`).
  - Giới hạn kích thước khung gửi đi ngay trong `Page.startScreencast` (`maxWidth <= 1280`, tỷ lệ `maxHeight` tương ứng), CSS `<canvas>` scale theo tỷ lệ khung hình.
  - Dự phòng **6 khung trắng liên tiếp** (`BLANK_STREAK_LIMIT = 6`) → tự chuyển sang `screenshot` và gửi cảnh báo `warning` về UI.
  - Chuyển `mouse` / `wheel` sang `Input.dispatchMouseEvent` trực tiếp qua CDP.
  - Thêm `/api/stats` và bản tin WebSocket `stats` (chỉ bật khi debug `D` đang mở) lấy `TaskDuration` (CPU %) và `JSHeapUsedSize` (RAM MB) qua CDP `Performance.getMetrics` + `SystemInfo.getProcessInfo`.
- **Tối ưu Canvas & Viewport phía Frontend ([src/frameWorker.ts](file:///d:/C/higen/src/frameWorker.ts), [src/ResponsivePreview.tsx](file:///d:/C/higen/src/ResponsivePreview.tsx)):**
  - Chuyển decode JPEG (`createImageBitmap`) sang Web Worker dùng `OffscreenCanvas` + `transferToImageBitmap()`, vẽ lên `<canvas>` qua `bitmaprenderer` (`transferFromImageBitmap`) để giải phóng main thread và giữ an toàn dưới `React.StrictMode`.
  - Dùng `IntersectionObserver` tự gửi `{ type: 'visibility', visible }` để server tạm dừng stream thiết bị cuộn khỏi màn hình và bật lại khi cuộn tới.
- **Thu gọn giao diện:**
  - Gom dải chip chọn thiết bị vào popover **Devices (N/6)** trên toolbar.
  - Thêm nút **Hide** / phím tắt **`H`** (hoặc `Alt+H`) để ẩn toàn bộ toolbar thành pill nổi nhỏ góc phải.
  - Xoá nút `FPS On/Off` khỏi toolbar; bật/tắt overlay FPS + CPU/RAM bằng phím tắt debug **`D`** (hoặc `Alt+D`).

### Số liệu đo trước / sau (4 thiết bị đồng thời: iPhone 14, Pixel 7, iPad mini, MacBook Air)
- **Trước (baseline trong [fps.mjs](file:///d:/C/higen/fps.mjs) cũ, đo tuần tự từng máy):**
  - `/static`: Idle `4.3–5.3 fps` | Active `20.0–22.0 fps` (bị `scrollBy` cưỡng bức liên tục)
  - `/animated`: Idle `100.0–100.3 fps` | Active `103.7–105.7 fps` (gửi tràn 100+ fps kể cả khi không thao tác)
- **Sau (bản tối ưu Đợt 2, chạy đồng thời cả 4 thiết bị, chỉ thao tác trên `iphone-14`):**

| Trang mẫu | Idle FPS (4 máy) | Active FPS (`iphone-14`) | Idle FPS các máy còn lại | CPU % (`iphone-14` / idle) | RAM JS Heap / máy | Node RSS |
|---|---:|---:|---:|---:|---:|---:|
| `/static` | `0 / 0 / 0 / 0` | **21.4 fps** | `0 / 0 / 0` | `0.9%` / `0.3%` | `1.5–1.6 MB` | `108.9 MB` |
| `/animated` (`rAF` 60Hz) | `2.0 / 2.0 / 2.0 / 2.0` | **21.7 fps** | `2.0 / 2.0 / 2.0` | `8.2%` / `5.8–7.1%` | `1.4 MB` | `116.2 MB` |
| `/heavy` (280 card + blur/shadow) | `1.3 / 1.3 / 1.3 / 1.3` | **22.2 fps** | `1.2–1.5` | `4.5%` / `2.8–3.2%` | `1.7–1.8 MB` | `117.1 MB` |
| `/localhost/` (Higen landing `100vh`) | `0 / 0 / 0 / 0` | `0.3 fps` (trang không cuộn) | `0 / 0 / 0` | `4.0%` / `3.4–3.6%` | `2.7–2.9 MB` | `86.6 MB` |

## 8. ĐÃ HOÀN THÀNH — ĐỢT 3: NOTCH KHÔNG CHE UI + i18n ĐỒNG BỘ LANDING/WORKSPACE
- **Notch reserved strip (giống iPhone thật):**
  - `src/devices.ts`: helper `reservedTop(d)` — chỉ mobile có cutout (island/notch/punch-hole) mới reserve `safeArea.top`; iPhone SE (nút Home) và iPad reserve 0.
  - `server/index.mjs`: viewport = `height - reservedTop` (cả context mới, persistent profile, và `viewportSize()`); safe-area init script inject `top = insetTop` (0 với máy có cutout vì viewport đã bắt đầu dưới notch; 20px với SE vì status bar overlay như máy thật), tham số WS mới `insetTop`.
  - `src/DeviceChrome.tsx`: island/notch/punch-hole nằm trong `TopReserve` — dải đen `hw-top-reserve` theo luồng bình thường PHÍA TRÊN canvas, không còn absolute trùm lên nội dung.
  - `src/ResponsivePreview.tsx`: WS gửi `safeTop = reservedTop(device)`; UI trừ reserved ở cả 3 chỗ tính viewport height (getViewportHeight, worker resize effect, render viewportH).
  - E2E kiểm chứng: remote viewport 390x785 (844-59 với iPhone 14); trang test có header đỏ "TOP-MARKER" hiển thị đầy đủ dưới dải đen.
- **i18n dùng chung landing ↔ workspace:**
  - `src/i18n.ts`: store reactive (`getLang`/`setLang`/`useLang` qua `useSyncExternalStore`, localStorage `higen-lang`) + `WSDICTS` (en/vi/de/zh) cho workspace: Back, Devices, Load All, Wrap/Row/Grid, Fit, form thiết bị tuỳ chỉnh, màu/mạng, toast lỗi.
  - `src/App.tsx`: bỏ state lang cục bộ, dùng `useLang()`/`setLang`.
  - `src/ResponsivePreview.tsx`: dropdown ngôn ngữ compact trong toolbar (`.lang-btn.toolbar-lang`), dịch toàn bộ chuỗi hiển thị. Đổi ngôn ngữ ở workspace cập nhật landing ngay và ngược lại (đã test VI → DE hai chiều).

## 9. ĐÃ HOÀN THÀNH — ĐỢT 4: XOÁ HẲN DEVICE FRAME
- **Lý do:** khung máy vẽ tay gây quá nhiều vấn đề (notch lệch, laptop kỳ, bezel toggle lệch trạng thái...). Bỏ hẳn.
- **Đã xoá:**
  - `src/DeviceChrome.tsx` (vỏ máy, island, tai thỏ, lỗ khoan, nút Home, camera bar, laptop shell) — xoá file.
  - Nút Bezel On/Off + state `showBezel` + localStorage `higen-bezel` + `IconFrame`.
  - Toàn bộ logic viewport-reserve của Đợt 3: `reservedTop()` (devices.ts), `this.reservedTop` + safe-area init script `insetTop` (server), tham số WS `safeTop/insetTop/safeBottom`, phép trừ reserved ở 3 chỗ tính viewport height. Viewport = đúng `width x height` của thiết bị.
  - Chọn "notch type" trong form thiết bị tuỳ chỉnh + các khoá dịch notchNone/Island/Notch/Punch/Home trong `WSDICTS` (`makeCustomDevice` nhận `notch?` mặc định 'none'). Dữ liệu notch/safeArea trong `devices.ts` giữ lại làm metadata.
  - CSS `hw-*`, `.device-shell`, `.device-screen` khỏi style.css; panel giờ là `.device-bare > .frame-body` bo góc `screenRadius` + canvas.
- **Sự cố:** khi xoá effect lưu bezel, phần mở `useEffect(() => {` bị bỏ sót → file lệch ngoặc, Vite báo `[PARSE_ERROR] Expected ) but found EOF` ở cuối file. Sửa bằng cách xoá khối dở dang (bài học: sau khi xoá nguyên khối bằng script, luôn chạy `npx tsc -b` ngay).
- **Kiểm chứng:** canvas 390x844 khớp viewport backend (PNG 390x844). Dải màu nền lộ ra dưới đáy panel mobile là hành vi THẬT của Chrome mobile với trang thiếu `<meta name="viewport">` (layout viewport 980px, zoom-out ~0.4x) — không phải bug.

## 10. ĐÃ HOÀN THÀNH — ĐỢT 5: BÀN PHÍM ẢO + ZOOM + BÔI ĐEN VĂN BẢN
- **Lỗi "canvas trắng khi mở bàn phím" (đã tưởng là lỗi zoom):**
  - Nguyên nhân thật: `setKeyboard(true)` trong `server/index.mjs` gọi `scrollIntoView({block:'center'})` trên `document.activeElement` — khi chưa focus gì, activeElement là `<body>` → trang bị cuộn xuống giữa body → canvas chỉ còn nền lavender, nhìn như stream chết. Stream không hề chết: probe WS trực tiếp xác nhận server resize viewport (390x844 → 390x553) và emit đúng 1 frame mới sau tin `keyboard`.
  - Sửa: chỉ scrollIntoView khi activeElement là TEXTAREA/INPUT/contentEditable; bỏ qua body/htmlElement.
  - Bàn phím ảo vốn đã scale đúng theo zoom (CSS `zoom` trên `.device-frame`): đo ở 70% — canvas 387px, keyboard 204px, keyboard nằm sát mép dưới canvas. Không cần sửa `VirtualKeyboard.tsx`.
- **Bôi đen văn bản mặc nhiên (không thêm UI):**
  - `server/index.mjs` `input()`: `mouseMoved` qua CDP giờ gửi kèm `buttons` (+`button` khi đang giữ chuột) — trước đây Chromium thấy hover-move khi đang kéo → selection khôngextends; `down`/`up` truyền `clickCount` vào `p.mouse.down()/up()` để double-click chọn từ.
  - `src/ResponsivePreview.tsx` `handlePointer`: gửi `buttons: ev.buttons` mọi kind, và `clickCount: ev.detail` cho down/up.
  - Đã kiểm chứng bằng kéo chuột qua dòng chữ trên canvas iPhone 14 → highlight "The quick brown fox jumps"; dblclick → chọn từ "quick".
- **Gõ qua bàn phím ảo khi zoom:** click input trên canvas ở zoom 85%, bấm phím h/i → "hi" hiện trong input, keyboard giữ đúng tỷ lệ.
- **Kiểm chứng:** `npx tsc -b` sạch, `npm run lint` 0 lỗi (5 warning cũ), `npm run build` OK.
- **Lưu ý vận hành:** backend chỉ đọc code khi khởi động — sau khi sửa `server/index.mjs` phải restart `npm run dev` (vite hot-reload không phủ server).

## 11. ĐÃ HOÀN THÀNH — ĐỢT 6: BỎ HIỂN THỊ FPS
- Xoá hẳn overlay FPS/CPU/RAM khỏi workspace (`src/ResponsivePreview.tsx`): state `showStats`/`fps`/`metrics`, type `DeviceMetrics`, `frameCounters`, interval đếm khung, handler phím tắt `D` (và `Alt+D`), gửi tin WS `debug` khi kết nối, nhánh `msg.type === 'stats'`, JSX `.fps-badge`; xoá CSS `.fps-badge` khỏi `style.css`.
- Phím `H` (ẩn/hiện toolbar) giữ nguyên. Backend vẫn giữ nhánh `debug`/`stats` trên WS (không có UI gọi nữa, vô hại).
- Kiểm chứng: `npx tsc -b` sạch, lint 0 lỗi, `npm run build` OK. Vite hot-reload không cần restart server.

## 12. ĐÃ HOÀN THÀNH — ĐỢT 7: FIX GIẬT KHI GÕ + BÀN PHÍM KHÔNG THEO ZOOM
- **Giật khi gõ vào ô search:** sau 1.8s ngừng gõ, `scheduleSettle()` hạ screencast active → lần gõ kế phải dựng lại cast (~500ms khựng). Sửa trong `server/index.mjs`: khi `keyboardOpen` thì `scheduleSettle()` tự lên lịch lại (guard giữ cast active suốt phiên gõ) — không còn churn teardown/rebuild giữa chừng. Gap còn lại p50 ~150ms là bản chất burst compositor của CDP screencast, không xử lý được thêm.
- **Bàn phím scale theo zoom workspace (không giống thật):** keyboard nằm trong `.device-frame` chịu `zoom` → phóng to/thoái theo zoom của người dùng. Sửa: thay `style={{ zoom }}` bằng `transform: scale()` trên div con mới `.frame-scaler` (transform-origin top left) + frame đặt `width/height` đã nhân zoom, `overflow: hidden`; và khi bàn phím mở (`kbOpen`) thì `frameZoom = 1` — frame khoá ở 100% kích thước thật, fit đúng bề rộng thiết bị, không tràn/lấn nền; đóng bàn phím trở lại zoom cũ.
- `toViewport` dựa trên getBoundingClientRect nên không đổi; ResizeObserver đo `offsetHeight` của `.frame-scaler` qua `data-device-id`.
- Lưu ý: với transform, grid/row clamp max-width tràn về hình ảnh thay vì reflow — chấp nhận vì giống hành vi zoom cũ.
- Gotcha: wrapper `window.WebSocket` trong `addInitScript` phải copy các hằng CONNECTING/OPEN/CLOSING/CLOSED, nếu không `ws.readyState === WebSocket.OPEN` fail âm thầm → thiết bị kẹt "Loading...".
- Kiểm chứng: `npx tsc -b` sạch; lint 0 lỗi (1 warning dependency array); `npm run build` OK. Ở zoom 55%: frame mở bàn phím đúng 390px thật, gõ "hi" OK, đóng phím frame về đúng cỡ zoom; bôi đen văn bản kéo-chuột + dblclick vẫn hoạt động sau khi đổi sang transform.
- **Vận hành:** sửa `server/index.mjs` phải restart `npm run dev` (vite hot-reload không phủ server).

## 13. ĐÃ HOÀN THÀNH — ĐỢT 8: LOADING/RERUN + GÕ ĐA NGÔN NGỮ (VI/DE/ZH)
- **Loading thay lỗi backend:** xoá lỗi đỏ tức thời khỏi `ws.onerror` (`src/ResponsivePreview.tsx`). Khi WS lỗi/đóng chưa nối được → overlay spinner + "Loading..." + nút **Rerun** (dưới cả loading thường lẫn `connecting`); chỉ sau 25s vẫn không stream mới hiện lại dòng "Backend unreachable. Is `npm run dev` running?" (timer `errorTimersRef`, nhận frame bất kỳ là xoá timer + trạng thái). Rerun = cleanupDeviceClient + connect lại.
- **Đường ống Unicode:** `handleKey` gửi ký tự >0x7F qua tin `type` (`p.keyboard.insertText`) thay vì `press`; bỏ qua sự kiện đang composing (IME). Phím điều khiển giữ `press`. Server không đổi (nhánh `type` có sẵn).
- **Bàn phím ảo 4 layout (`src/VirtualKeyboard.tsx` viết lại):**
  - EN: QWERTY như cũ.
  - VI: QWERTY + hàng chữ có sẵn ă â đ ê ô ơ ư + 5 phím dấu s/f/r/x/j; **telex nội bộ**: gõ aa→â, aw→ă, dd→đ, oo→ô, ee→ê, ow→ơ, uw→ư, và a+s→á (backspace + chèn ký tự ghép, hỗ trợ dấu trên nguyên âm đã ghép: a+s sau â → ấ).
  - DE: QWERTZ như bàn phím laptop Đức — z/y đảo, phím ü ö ä ß bấm trực tiếp.
  - ZH: IME pinyin lite — buffer pinyin + bảng ~350 âm tiết (ký tự thông dụng) + ~40 từ ghép (nihao→你好); strip gợi ý hiện ứng viên, space = chọn ứng viên đầu, ✕ xoá buffer, phím không ghép được thì xả raw. Prefix khớp (`hasPinyinPrefix`) giữ buffer khi âm tiết chưa hoàn chỉnh.
- **Chuyển ngôn ngữ:** phím globe trên VK xoay EN→VI→DE→ZH **riêng từng thiết bị** (label EN/VI/DE/中); dropdown mới trên toolbar áp cho **tất cả** thiết bị, hiển thị "Mixed"/tương ứng 4 ngôn ngữ khi lệch nhau. Lưu `localStorage higen-kblangs`.
- i18n: thêm khoá `rerun`, `kbdMixed` cho en/vi/de/zh. CSS mới: `.overlay-rerun`, `.vk-strip-pinyin/cand/clear`, `.vk-row-accent`, `.vk-key-accent`.
- **Kiểm chứng e2e:** probe WS thô gõ "Việt"+"ü"+"你好"+Backspace → echo đúng "Việtü你"; Playwright trên UI: globe xoay đúng 4 lang, accent row VI hiện, telex a+s → "á" trong input remote, DE có phím ü, ZH gõ n+i → ứng viên "你 尼 妮 匿", space → chèn "你". Chặn WS bằng routeWebSocket → 3 panel spinner + Rerun, 0 lỗi đỏ. `npx tsc -b` sạch, lint 0 lỗi (2 warning dep-array), `npm run build` OK.
- Lưu ý: IME ZH là bản lite — từ ngoài bảng sẽ bị xả nguyên văn; telex chỉ hoạt động trên bàn phím ảo (gõ vật lý nhờ insertText hỗ trợ Unicode trực tiếp).

## 14. ĐÃ HOÀN THÀNH — ĐỢT 9: FIX MẤT UI BÊN PHẢI Ở CHẾ ĐỘ ROW
- **Hiện tượng:** ở zoom 72% + Row, panel MacBook (và mép phải iPad) bị cắt mất phần bên phải.
- **Nguyên nhân:** `.device-frame` là flex item của `.preview-area.layout-row` với `flex-shrink` mặc định = 1. Vì khung có `overflow: hidden`, `min-width: auto` của flex item triệt tiêu về 0 → khi tổng bề rộng khung vượt cửa sổ, flexbox **né** các khung nhỏ lại thay vì tràn ra để kích hoạt `overflow-x: auto` của container; phần nội dung scaler vượt khung bị `overflow: hidden` cắt mất. Repro ở cửa sổ 1400px: khung iPhone bị né còn 209px trong khi scaler 281px.
- **Sửa:** thêm `.preview-area.layout-row .device-frame { flex-shrink: 0; }` (src/style.css) — khung giữ nguyên bề rộng đã scale, container tràn ra và hiện scrollbar ngang như thiết kế.
- **Kiểm chứng:** repro Playwright 1400px sau fix → khung đúng 281/553/922px; `npm run build` OK. Sửa thuần CSS nên chỉ cần hot-reload, không restart server.

## 15. ĐÃ HOÀN THÀNH — ĐỢT 10: RULER/MEASURE + MEDIA QUERIES INSPECTOR + SYNC HOVER (lấy ý tưởng Responsively)
- **Sync hover:** trong `handlePointer` (src/ResponsivePreview.tsx) — khi sync ≠ Off và di chuột thường (buttons = 0), gửi `mouseMoved` tương đối tới mọi panel khác (như mirrorClick, throttle 60ms/device qua `lastHoverSend`). Hover, tooltip, hiệu ứng :hover phản ứng trên tất cả thiết bị cùng lúc.
- **Ruler/measure:** nút thước trên toolbar (toggle, `measureOn`). Khi bật, `probeMeasure` mỗi 90ms gửi `/api/device/eval` chạy `document.elementFromPoint(x,y)` trên trang remote, lấy `getBoundingClientRect()` + tag/id/2-class đầu; overlay `.measure-box` + nhãn `tag  w×h` vẽ đè lên canvas trong `frame-body` (đã `position: relative`). Rê ra ngoài canvas là xoá overlay. Không đụng file nguồn, không cần sửa server.
- **Media queries inspector:** nút IconMedia trên toolbar (`mediaOn`). `fetchMedia` eval quét `document.styleSheets` (stylesheet cross-origin bị skip qua try/catch), thu thập mọi `min/max-width` (px/em/rem, quy về px), tối đa 40, sắp xếp. Mỗi panel vẽ `.media-bar` 8px đáy canvas: tick xám cho mỗi breakpoint, tick màu accent khi khớp viewport thiết bị đó, marker đỏ tại bề rộng viewport. Thang đo chung 0..max(1920, maxBp+120).
- **Refetch tự động:** khi trang remote load xong (bản tin `meta` với `loading: false`) mà mediaOn bật thì `fetchMedia` chạy lại qua `mediaOnRef` (tránh thêm dep vào connect).
- i18n: thêm `measure`, `mediaBar` cho en/vi/de/zh. CSS mới: `.measure-box`, `.measure-label`, `.media-bar`, `.media-tick(.min/.max/.active)`, `.media-marker`. Icon mới: `IconRuler`, `IconMedia`.
- **Hạn chế đã biết:** media bar chỉ đọc stylesheet cùng nguồn (chấp nhận, giống giới hạn của DevTools khi CDN chặn CORS); media bar che 8px đáy canvas khi bật; measure không bắt được element trong iframe cross-origin.
- **Kiểm chứng e2e** (trang test 3 breakpoint + hover): measure đọc đúng `div.card 350×164`; hover trên iPhone → canvas iPad đổi đúng màu nền hover #ffe9a8 ([254,233,166]); media bar 3 tick đúng 480/768/1024, 1 active trên viewport 390. `npx tsc -b` sạch, lint 0 lỗi, `npm run build` OK. Không sửa server → không cần restart backend.
- Gotcha test: `/api/config` ghi đè ô URL sau khi fill trong profile mới (race khi fetch resolve muộn) — test e2e phải chờ ~1s sau khi vào workspace trước khi fill URL.
- **Còn lại (đợt sau):** Live Editor — element picker + sửa CSS/text trực tiếp qua CDP (chốt: sửa trên thiết bị focus + nút Apply to all), full-page screenshot, sync giữa các thiết bị khi rotate.

## 16. ĐÃ HOÀN THÀNH — ĐỢT 11: LIVE EDITOR (ELEMENT PICKER + SỬA CSS/TEXT TRỰC TIẾP)
- **Tính năng:** nút IconEdit trên toolbar bật Live Edit mode. Click vào element bất kỳ trên canvas → element được đánh dấu attr `data-higen-edit="higen-N"` (seq ref `editMarkerSeq`) qua `/api/device/eval` (`document.elementFromPoint`); drawer `.edit-panel` hiện tag + selector, ô Inline CSS (prefill = style attribute gốc), và ô Text chỉ khi element là lá (`children.length === 0`).
- **Apply / Reset:** set `style` attribute (và `textContent` nếu có ô Text) qua eval trên thiết bị focus. Reset khôi phục `origCss`/`origText` đã capture lúc pick. Thay đổi tạm thời — mất khi reload (đã ghi trong hint của drawer).
- **Style to all:** selector capture lúc pick (tag#id.2-class-đầu) được match trên mọi thiết bị khác, set cùng inline CSS, toast đếm `N/M`. Best-effort — layout khác/id thiếu thì không match. Reset chỉ tác động thiết bị focus (không có "reset all").
- **Tương tác:** edit mode chặn mouse (di chuột = highlight picker qua `probeMeasure` đã có, mouse down = pick); wheel đi xuyên qua. Navigation load trang mới → `setSel(null)` (bỏ chọn). Esc hoặc nút × đóng editor và gỡ marker.
- **BUG QUAN TRỌNG đã sửa — canvas không cập nhật sau Apply:** eval áp style thành công trên trang remote (xác nhận bằng `/api/device?action=screenshot` — card tomato) nhưng canvas UI treo khung cũ mãi. Nguyên nhân: screencast CDP ở chế độ idle KHÔNG phát khung mới sau thay đổi style-only trên trang tĩnh (không có compositor frame mới, crc32 dedupe giữ khung cũ). Sửa 2 đầu:
  - `server/index.mjs`: tin WS mới `nudge` → `dev.captureOnce(QUALITY_SETTLED)` (screenshot ép phát khung; crc khác khung cũ nên được emit).
  - `src/ResponsivePreview.tsx`: helper `nudge(deviceId)` (`sendControl`) gọi sau khi Apply/Reset thành công, và sau mỗi lần Style-to-all áp được trên một thiết bị.
- **e2e (trang test :8921, .card + h1 + p):** pick tại rel (0.35, 0.1) → `div.card`; apply tomato → canvas iPhone đổi đúng màu + bo góc; pick `p` tại rel (0.35, 0.185) → hiện ô Text (element lá); sửa "Edited body" → Apply → canvas đổi text; Style to all → toast 2/2 + iPad panel đổi tomato; Reset → card iPhone về trắng. `npx tsc -b` sạch, lint 0 lỗi (2 warning dep-array cũ), `npm run build` OK.
- **Gotcha:** `/api/devices` trả `deviceId` (không phải `id`); server cộng dồn device cũ từ nhiều phiên test trước (deviceKey theo sessionId nên vô hại, chỉ phiền khi debug). `page.fill('.url-input')` race `/api/config` như Đợt 10 — chờ ~1s.
- **Hạn chế đã biết:** element trong iframe cross-origin không pick được; Style-to-all là first-match-by-selector; Reset không hoàn tác Style-to-all trên các thiết bị khác.

## 17. ĐÃ HOÀN THÀNH — ĐỢT 12: MEDIA BAR DƯỚI CANVAS + CROSS-ORIGIN CSS + TOOLTIP TỰ VẼ
- **Media bar thành dải riêng dưới canvas:** `.media-bar` chuyển từ `position: absolute` đè lên canvas sang `position: relative; height: 8px`, đặt trong `.device-bare` SAU `.frame-body`, `maxWidth = device width + margin auto`. Canvas giữ đúng kích thước viewport thật, không còn bị che 8px đáy.
- **Đọc breakpoint cross-origin qua backend:** endpoint mới `POST /api/fetch-text` (server/index.mjs) — chỉ nhận URL tuyệt đối http/https, fetch kèm `AbortController` timeout 3s, trả `{ok, status, text}` truncate 200KB. `fetchMedia` eval trên trang trả `{found, crossOrigin}` (sheet nào đọc `cssRules` ném SecurityError thì gom href); với tối đa 10 sheet cross-origin, fetch text qua `/api/fetch-text` rồi parse `@media([^{]*)` — merge/dedupe/sort chung, tối đa 40 breakpoint.
- **BUG regex đã sửa (quan trọng):** regex parse trong template literal của biểu thức eval từng chỉ có `\s` (1 backslash) — trong template literal `\s` suy biến thành `s` nên regex trên remote thành `widths*:s*([d.]+)` không bao giờ khớp. Sửa thành `\s` trong template. Regex literal thường (không nằm trong template) chỉ cần `\s`. Bài học: kiểm tra chuỗi thực tế gửi qua wire (route /api/device/eval log body) chứ không đoán từ source.
- **BUG regex thứ hai:** `/@media[^{]*\(/gi` greedy — `[^{]*` lùi về dấu `(` cuối cùng trước `{`, làm mất điều kiện của dòng chỉ có 1 dấu ngoặc. Đổi thành `/@media([^{]*)/gi` bắt nguyên điều kiện, dùng nhóm 1.
- **Tooltip tự vẽ:** toàn bộ nút toolbar chuyển `title` → `data-tip` (23 chỗ); CSS `[data-tip]::after` hiện tooltip BÊN DƯỚI nút (`top: calc(100% + 6px)`, delay 0.25s, z-index 200) — không bao giờ bị che ở mép trên cửa sổ. Tooltip trong edit-panel giữ `title` nguyên.
- **Measure label lật chiều:** khi element sát mép trên canvas (y < 30) thêm class `.measure-label.below` (`bottom: 0; translateY(120%)`) — nhãn hiện dưới khung đo thay vì bị cắt phía trên.
- **e2e (test server :8921 trang chính + :8922 "CDN" giả CORS):** media bar đúng vị trí NGAY DƯỚI canvas (bar.y == canvas bottom), cao 8px, 5/5 tick (320 max, 480 min, 600 min same-origin, 768 min, 1024 max — Active đúng theo viewport từng thiết bị 390/768/1280); tooltip "Toggle theme" render + opacity 1 khi hover; ruler đo được `html 390x152` và label lật `below` ở mép trên; Live edit pick vẫn mở panel. `npx tsc -b` sạch, lint 0 lỗi (13 warning cũ), `npm run build` OK.
- **Hạn chế đã biết:** fetch cross-origin tối đa 10 sheet / 200KB / 3s mỗi sheet; sheet không tải được (network fail) bị bỏ qua im lặng; tooltip luôn hiện dưới nút (chấp nhận thiết kế).

## 19. ĐÃ HOÀN THÀNH — ĐỢT 14: PORT UI MỚI TỪ CLONE `D:\C\UI\higen` (BRANCH `phuc`)
- **Bối cảnh:** working tree của `D:\C\higen` từng bị ghi đè bằng bản UI cũ (gây `#root` trắng do thiếu `IconEdit`). Bản UI mới thực sự nằm ở clone `D:\C\UI\higen`, commit `27015fb "Update code"` (branch `phuc`) — lưu ý: working tree của clone đó đang ở trạng thái ĐÃ XÓA 5 file UI (` D index.html, src/App.tsx, src/i18n.ts, src/icons.tsx, src/style.css`); đã khôi phục nội dung bằng `git show HEAD:...`, KHÔNG sửa clone.
- **Đã port vào `D:\C\higen` (giữ nguyên 100% function workspace — DevTools sidebar, media bar, measure, live edit, keyboard 4 ngôn ngữ):**
  - `src/App.tsx` + `index.html`: lấy nguyên vẹn từ `phuc` — landing mới (hero, features, how-it-works, personas, devices với filter All/Mobile/Tablet/Desktop, FAQ accordion, CTA; gsap animation — `gsap ^3.15.1` đã có sẵn trong package.json).
  - `src/icons.tsx`: lấy set lucide-style của `phuc` (thêm IconArrowRight, IconCode, IconFlask, IconMinus, IconMonitor, IconPalette, IconSmartphone, IconTablet) + nối tiếp 3 icon workspace cũ (IconRuler, IconMedia, IconEdit).
  - `src/i18n.ts`: Dict landing mới của `phuc` (thêm devicesEyebrow/Title/Sub, deviceFilter*, faq*) + giữ nguyên toàn khối WSDICTS của bản higen (rerun, measure, mediaBar, liveEdit, edit*, kbdMixed, dt* cho 4 ngôn ngữ).
  - `src/style.css`: lấy nguyên 2223 dòng của `phuc`, nối tiếp khối workspace từ bản higen: `.frame-scaler`, `.overlay-rerun`, `.measure-box/.measure-label(.below)`, `.media-bar/.media-tick/.media-marker`, `.workspace-body`, `.devtools*`, `.dt-*`, `[data-tip]` tooltip, `.kb-icon`, `.vk-*`, và fix Đợt 9 `.preview-area.layout-row .device-frame { flex-shrink: 0; }`.
- **Không đổi:** `server/index.mjs`, `src/ResponsivePreview.tsx`, `src/VirtualKeyboard.tsx`, `src/devices.ts`, `src/frameWorker.ts` — function chính giữ đúng bản Đợt 13.
- **Sự cố:** nối CSS bằng `sed` nhiều range bị cắt mất dấu `}` của `.frame-scaler` → postcss "Unclosed block". Bài học: khi nối khối CSS, in ra kiểm tra đóng/mở ngoặc hoặc dùng heredoc tường minh.
- **Kiểm chứng:** `npx tsc -b` sạch, lint 0 lỗi (3 warning dep-array cũ), `npm run build` OK. e2e Playwright: landing hiện hero "Preview any site", Open Workspace vào được, Live edit pick mở `.devtools` sidebar, Media queries bật `.media-bar` (3 panel, 3 tick cho breakpoint 480), 0 pageerror.

## 20. ĐỢT 15: FIX LAYOUT WORKSPACE — TRÀN/LẤN CANVAS + MẤT CHỮ NHÃN (3 MODE)
- **Bug 1 — Grid tràn đè panel bên cạnh:** `.layout-grid` ép `.device-frame` về bề rộng cột (`max-width: 100%`, track `minmax(340px,1fr)`) nhưng `.frame-scaler` vẫn giữ bề rộng gốc + `overflow: visible` → canvas 768/1280px tràn ra ngoài khung 502px, chồng lên panel kế bên và che nhãn. Wrap cũng cùng họ lỗi khi thiết bị rộng hơn cửa sổ (frame bị `max-width:100%` ép lại, scaler không co, label vương ra ngoài frame).
- **Sửa (đồng ý với user qua grill: Grid = fit cột, Wrap = fit bề rộng, Row = cuộn ngang, zoom toàn cục nhân thêm):**
  - `ResponsivePreview.tsx`: thêm state `areaW` (ResizeObserver trên `.preview-area`) + `fitScaleFor(width)` — Grid chia `contentW = areaW-40` theo đúng công thức track CSS (`floor((contentW+20)/360)` cột), Wrap dùng nguyên `contentW`; hệ số fit = `min(1, avail/eff.width)` nhân vào `frameZoom` (keyboard mở vẫn khóa 100% như cũ). Row bỏ qua fit (`return 1`).
  - CSS mới: `.preview-area.layout-row .device-frame { max-width: none; }` (frame giữ full bề rộng để cuộn ngang, không bị desync với scaler); `.device-frame { align-items: flex-start; }` — trước đây `center` đẩy scaler (bề rộng layout = chưa scale) lệch trái khi scale nhỏ, làm nhãn thò ra ngoài khung.
- **Bug 2 — mất chữ/cắt chữ:** (a) ký tự `⟲` (U+27F2) trong nhãn bị lỗi font → thay bằng `(rotated)`; (b) toolbar `scrollWidth` 1358px trong cửa sổ hẹp không wrap → các nút phải (zoom %, theme, hide) bị cắt ngoài viewport → thêm `flex-wrap: wrap` cho `.toolbar`.
- **Cải thiện kèm:** nhãn thiết bị (`device-label`) đưa ra khỏi `.frame-scaler` thành con trực tiếp của `.device-frame` — cỡ chữ cố định, không bị thu nhỏ theo scale (trước đây chữ nhãn tí xíu khi panel bị fit). Chiều cao khung = `scalerH * zoom + labelH` (+margin-bottom của nhãn), đo bằng ResizeObserver giữ nguyên cơ chế cũ.
- **Không đổi:** server, pipeline stream, sync, live edit.
- **Kiểm chứng e2e (1000×800, 3 thiết bị iPhone/iPad/MacBook, cả 3 mode):** 0 overlaps, nhãn nằm gọn trong khung (`labelsOK`), canvas nằm gọn trong khung cả 2 chiều (`canvasesOK`), toolbar không tràn (`toolbarOK`); `npx tsc -b` sạch, lint 0 lỗi, `npm run build` OK. Screenshot xác nhận Grid 2 cột đều, iPad fit cột, nhãn đầy đủ.

## 21. ĐỢT 16: MULTI-BROWSER (CHROMIUM / EDGE / FIREFOX / WEBKIT)

**Đã hoàn thành.** Higen không còn test riêng trên Chromium: mỗi panel chọn được engine, lọc theo family thiết bị.

### Thoả thuận (/grill-me)
- 4 browser: Chromium, Edge (channel `msedge`, không tải thêm), Firefox, WebKit (Safari). Không Opera.
- Chromium/Edge giữ nguyên pipeline CDP 25fps. Firefox/WebKit không có CDP screencast → screenshot polling thích ứng: ~12fps active / ~2fps idle, JPEG 75. Giới hạn vật lý thực tế đo được: ~6-7fps khi cuộn liên tục trên Firefox.
- Lọc theo family: iPhone/iPad → cả 4 (WebKit dành cho Safari trên Apple); Android/Desktop → Chromium, Edge, Firefox.
- Firefox không hỗ trợ isMobile → chỉ viewport + hasTouch, có hint trong menu.
- `npm run setup` cài thêm `firefox webkit` (~175MB).

### Thay đổi
- `src/devices.ts`: type `Browser`, `BROWSERS`, `browsersFor(family)`.
- `server/index.mjs`:
  - Multi-engine: `getBrowser(name)` giữ một instance browser per engine (browsersByName), Edge = chromium channel msedge.
  - `Device.browserName`; `withCdp()` (đổi tên từ useCdp để tránh lint rule react-hooks).
  - Firefox/WebKit: `startPolling()/stopPolling()` — vòng lặp screenshot thích ứng, dedupe crc32, blank-threshold, tự hạ về idle cadence sau 4 frame giống nhau.
  - Guard các tính năng chỉ-CDP: touch emulation (PERSIST), Performance metrics, network emulation, screencast, fallback path.
  - isMobile bỏ qua trên Firefox (Playwright sẽ throw).
  - Input đã cross-browser sẵn (page.mouse/keyboard) qua nhánh `if (this.cdp) ... else ...` có trước.
  - WS nhận param `browser`; `/api/device/open` nhận `body.browser`; `info()` trả về browser.
- `src/ResponsivePreview.tsx`: state `higen-browsers` per device (localStorage), gửi `browser` trong WS params, dropdown Browser trong menu ⋯ (chỉ hiện browser hợp lệ cho family), hint Firefox mobile, nhãn tên browser trên device-label. Đổi browser = teardown device + reconnect.
- `src/i18n.ts`: `browser`, `browserFirefoxHint` (en/vi/de/zh).
- `src/style.css`: `.device-options-hint`.
- `package.json`: `setup` cài cả 3 engine.

### Kiểm chứng
- WS probe: chromium/firefox/webkit/edge đều ready + nhận frame binary.
- Firefox scroll test: 32 frame / 5s (~6.4fps) — giới hạn screenshot pipeline, chấp nhận.
- `node --check`, `tsc -b`, `oxlint` (0 error), `npm run build` OK.

## 22. ĐỢT 17: FIX TOUCHPAD WEBKIT + PHÁ TRẦN FPS FIREFOX/WEBKIT

**Đã hoàn thành.**

### Thay đổi (server/index.mjs)
- **Scroll touchpad trên WebKit**: Playwright WebKit không hỗ trợ `page.mouse.wheel` → wheel giờ dispatch bằng `window.scrollBy` trong trang (kiểm chứng scrollY=1985 sau 10 lần cuộn). Firefox giữ mouse.wheel, Chromium/Edge giữ CDP.
- **Chữ đỏ trong panel**: lỗi input (throw trong lúc cuộn) đổi từ `type:'error'` (đặt state.error màu đỏ) sang `type:'warning'` (toast) — panel không bao giờ kẹt trạng thái lỗi vì một gesture.
- **Phá trần FPS non-Chromium**:
  - Vòng polling chạy back-to-back: thời gian encode tính vào frame budget, hết interval là chụp tiếp ngay.
  - Burst 4 screenshot chồng song song khi active (đo micro-benchmark: Firefox 32ms → 8ms/frame ở depth 4); frame phát theo thứ tự chụp để stream không chạy ngược.
  - Trần pacing nâng 12 → 25fps.
- Kết quả đo (median delta giữa các frame khi cuộn 50px/50ms): Firefox 49ms (~20fps), WebKit 48ms (~20fps), Edge (CDP) 62ms (~16-20fps) — 3 engine ngang nhau, giữ nguyên JPEG quality 75 (sắc nét theo thoả thuận Đợt 16).

### Kiểm chứng
- WS probe: firefox/webkit/edge đều stream, không lỗi.
- `node --check`, `npm run build`, `oxlint` (0 error) OK. Server đang chạy bản mới.

## 23. ĐỢT 18: PHÁ TRẦN FPS (FIX REGRESSION) + LỖI BACKEND KHÔNG CÒN CHỮ ĐỎ + TỐI ƯU LOAD

**Đã hoàn thành.**

### Bug nghiêm trọng tìm ra (regression Đợt 16)
`pollRepeat` tích lũy trong pha idle không bao giờ được reset khi chuyển sang active → `pollInterval()` trả 500ms kể cả khi người dùng đang tương tác → Firefox/WebKit chỉ ~2-4fps sau khi đã idle một lần. Debug bằng `HIGEN_POLL_DEBUG` (log pacing + event-loop delay monitor trong /api/stats). Fix: `pollEmit()` reset `pollRepeat = 0` khi có frame mới.

### FPS
- Burst 4 screenshot chồng song song + pacing 40ms. Đo cuối (medianΔ khi cuộn 50ms/lần): Firefox 49ms (~20fps), WebKit 48ms (~20fps), Chromium/Edge (CDP) 63ms (~16-20fps) — 3 engine ngang nhau.
- Đã thử gap 20ms và burst 8: KHÔNG nhanh hơn (trần thật là pipeline screenshot ~50-60ms/frame khi có input xen kẽ qua Juggler), chỉ tốn CPU thêm → giữ burst 4 + gap 40.
- First frame sau open: WebKit 30ms, Firefox 240ms, Chromium 361ms.

### Load nhanh hơn khi mở trang
- `navigate()`: stream bắt đầu ngay sau `domcontentloaded`, không chờ `load` (ảnh/font) — first paint sớm hơn đáng kể trên trang nặng.
- Prelaunch Chromium lúc server start (không trả giá cold-start ~1-2s cho panel đầu); Firefox/WebKit vẫn lazy.

### Lỗi backend không còn chữ đỏ
- Message 25s "Backend unreachable..." thay bằng i18n `backendError` = "Error occurred, make sure backend is running" (en/vi/de/zh). Trong lúc chờ vẫn spinner loading như panel đang load. Lỗi input đã chuyển sang toast từ Đợt 17 nên panel không bao giờ kẹt chữ đỏ.

### Kiểm chứng
- WS probe cả 3 engine + scrollY test, `node --check`, `npm run build`, `oxlint` (0 error). Server đang chạy bản mới.

## 24. ĐỢT 19: FPS ~60 CHO FIREFOX/WEBKIT — PHÁ BỎ GIỚI HẠN PLAYWRIGHT

**Đã hoàn thành.** Kết quả đo: **WebKit ~65fps, Firefox ~61fps** (median 14–16ms/frame) khi trang có nội dung thay đổi liên tục + cuộn touchpad tần số thật (16ms/sự kiện).

### Sự thật mã hóa (đã kiểm chứng bằng 4 thí nghiệm)
- Trần ~20fps trước đó KHÔNG phải của browser: đó là do chính test gửi wheel mỗi 50ms (nội dung chỉ đổi 20 lần/s → chỉ có 20 frame unique dù chụp 110 ảnh/s).
- Trang đổi nội dung bằng JS/rAF: WebKit chụp được 62 unique fps, Firefox 40fps. rAF đầu vào: Firefox 143/s, WebKit 62/s.
- Firefox pref `layout.frame_rate=60`: KHÔNG có tác dụng (18fps trên trang scroll-changed-slow).
- Kết luận: pipeline screenshot của Playwright đủ nhanh; nút cổ chai duy nhất còn lại là pacing 40ms của server.

### Thay đổi
- `POLL_ACTIVE_GAP`: 40 → 14ms (~70fps pacing ceiling). Burst tự điều tiết theo encode nên CPU chỉ tăng khi trang thực sự đổi nội dung.
- Trang tĩnh: 0 frame/5s idle (dedupe + idle cadence 500ms hoạt động đúng), event-loop mean 15ms / max 43ms — không ảnh hưởng UI.

### Các phương án ngoài Playwright đã phân tích (không cần)
- Firefox CDP: đã bị loại khỏi Firefox hiện đại.
- WebDriver BiDi: chưa có screencast API.
- Extension trong trang (captureVisibleTab): cùng compositor, không nhanh hơn, thêm phức tạp.
- Capture OS-level cửa sổ headful (Desktop Duplication): duy nhất vượt được 60fps, nhưng rủi ro flash cửa sổ, DPI, focus — không cần thiết vì đã đạt 65fps bằng pipeline hiện tại.

### Kiểm chứng
- WS probe webkit/firefox với trang rAF-animated + scroll: 65/61fps, không lỗi.
- `node --check`, `npm run build`, `oxlint` OK. Server đang chạy bản mới.

## 25. ĐỢT 20: CHẨN ĐOÁN "LAG CẢM QUAN" FIREFOX/WEBKIT + FIX KHOẢNG CHẾT 500MS

**Bối cảnh:** fps đo được 60+ nhưng người dùng cảm nhận firefox/webkit "rất lag" so với chromium. Bước 1 = chỉ đo đạc (không sửa hành vi), Bước 2 = fix theo số liệu.

### Sự thật mã hóa (Bước 1, đo qua HIGEN_POLL_DEBUG mở rộng)
- Kiến trúc thật: firefox/webkit active = `startStaggered()` (4 worker, stagger 16ms, emit on-resolve); idle = `page.screencast.start` native 2fps; chromium/edge = CDP screencast 25fps. `startPolling`/burst chỉ là fallback (giả thuyết "burst Promise.all dồn cụm" bị loại — đường đó gần như dead code).
- Instrumentation mới (debug-gated, trong `dev.dbg`, expose qua /api/stats): deltas (Δ giữa các frame unique), wheelLat, reaccel (wheel đầu sau idle → frame), wheelApply (roundtrip input), stagSpent (thời gian chụp stagger), stagDiscarded, burstSpread/hold.
- Số liệu trang tĩnh + cuộn 60 wheel/s: chromium/edge 24fps Δ42ms đều; webkit 43-63fps Δ15-19ms; firefox Δ13ms nhưng **khựng 505ms giữa lúc cuộn** + stagSpent 68-87ms (gấp đôi webkit).
- Firefox wheelApply 16-30ms (webkit 4-9ms); firefox reaccel 57ms vs webkit 30ms.
- Lỗi test đã phát hiện: trang 300vh bị cuộn cạn (Phase "static" vô nghĩa) → dùng trang 100000px; client phải gửi `{type:'input', event:{kind:'wheel'}}` như frontend thật.
- Chromium/edge im lặng ~2s sau chuỗi chuyển idle↔active + navigate (anomaly hiếm, chưa fix — theo dõi).

### Thay đổi (Bước 2)
- `startCast('active')` non-CDP: khởi động stagger NGAY, stop native screencast chạy nền (`void`) — trước đó `await stopNativeScreencast()` trước khi stagger start gây ~500ms dead air trên firefox.
- `startStaggered()`: depth 3 riêng cho firefox (4 cho webkit) — tranh chấp screenshot là chi phí chính: stagSpent p50 68ms → 20-35ms.

### Kết quả sau fix (đo lại cùng bộ test)
- Firefox: fpsActive 66 (cao nhất 4 engine), ΔP95 37→25ms, reaccel 57→46ms, khủng hoảng giữa lúc cuộn 505ms → ≤48ms.
- WebKit: không đổi (63fps, ΔP50 15ms). Chromium/Edge: không đổi (24fps Δ42ms).

### Còn mở
- Firefox static-scroll 17-50fps vs webkit 44 (compositor firefox sản xuất frame chậm khi cuộn liên tục) — chưa xử lý.
- Cảm nhận lag còn lại có thể nằm ở frontend (decode/vẽ) hoặc trang thật nhiều panel — cần gắn đo phía client nếu phản hồi tiếp tục.

### Bước 4 (bổ sung): đo end-to-end trên UI thật + nguyên nhân "vẫn lag"
- Perf-tap frontend (`higen-perf=1` trong localStorage, qua `window.__higenPerfTap`): timestamp WS-arrival và draw mỗi frame trong `ResponsivePreview` + `worker.onmessage`. Chi phí 0 khi tắt.
- Đo bằng Playwright (3 panel firefox/webkit/chromium, sync scroll, wheel CDP 16ms): arr→draw chỉ 2-6ms → **frontend (worker decode + transferFromImageBitmap) không phải thủ phạm**.
- Nguyên nhân thật: backend của người dùng vẫn chạy **code cũ** (trước Đợt 20) — fix 500ms/depth-3 chưa từng hoạt động trong phiên test. Sau khi restart backend mới:
  - Concurrent 3 engine (harness): firefox 19.4fps/P95-501ms → **54.8fps/P95-34ms**; webkit 25.4/145 → **56/22**; chromium ~25.6 (CDP, không đổi).
  - Trên UI thật (2 panel streaming + panel thứ 3 bị pause do ngoài viewport): firefox **66fps ΔP50-15ms**, webkit **51fps ΔP50-22ms**.
- Lưu ý: panel ngoài vùng nhìn bị frontend đánh dấu invisible → server pause stream (tính năng có sẵn); panel MacBook "mất" trong đo Playwright là do nằm dưới fold.
- Sự cố quy trình: instance backend nền của agent bị orphan/killed khi user tự khởi động `npm run dev` (concurrently -k) — mọi lần đo sau này phải xác nhận backend đang chạy bản mới (check /api/stats có key `dbg`).

### Bước 5: độ trung thực thiết bị WebKit/Firefox trên iPhone (device fidelity)
**Vấn đề:** probe nhận diện (scratchpad/idcheck.mjs — trang diag render UA/platform/dpr/touch vào stream) cho thấy preset iPhone trên webkit báo danh tính Mac desktop Safari (UA mặc định Playwright), `navigator.platform` = Win32, dpr 1, maxTouchPoints 0. Nguyên nhân: `alignIdentity()` return sớm khi không có CDP (webkit/firefox không bao giờ được set UA), `newContext` hardcode `deviceScaleFactor: 1`, và chromium mobile dùng UA Android Pixel 7 cho cả iPhone.

**Đã sửa (đồng ý từ user):**
- WS handshake mang thêm `dpr` + `family` (frontend `ResponsivePreview.tsx` gửi `device.family`; server parse vào `spec`).
- `identityUserAgent()` mới (module-level, trước `class Device`): webkit iPhone/iPad → UA iPhone/iPad Safari thật; webkit desktop → Safari Mac; firefox mobile → Android Firefox (không thể giả Safari vì engine là Gecko/GTK — Chromium giả iOS cũng chỉ là vỏ); chromium giữ token Chrome thật nhưng đổi phần thiết bị sang iPhone/iPad.
- `open()` non-CDP: `deviceScaleFactor: spec.dpr` (clamp 1-4) + `userAgent` theo engine/family. Screenshot vẫn `scale:'css'` nên kích thước frame không đổi, chỉ render sắc hơn.
- `alignIdentity()` (chromium): preset iOS báo UA iPhone + client hints iOS (platform 'iOS', model 'iPhone') — giữ mạch lạc UA/hints.
- `maxTouchPoints`: headless webkit/firefox báo 0 dù `hasTouch` → `addInitScript` patch `Navigator.prototype.maxTouchPoints` = 5 cho context mobile non-CDP (đặt TRƯỚC `newPage()`; đặt sau thì không chạy).

**Kết quả (idcheck + measure-fps):**
- WebKit iPhone: UA iPhone Safari, dpr 3, touchPoints 5, uaData null (giống Safari thật — Safari không có userAgentData). `platform` vẫn Win32 — WebKit báo platform host, không có override; giới hạn đã ghi nhận.
- Chromium iPhone: UA iPhone + uaData {mobile:true, platform:'iOS'}, dpr 3.
- Firefox iPhone: UA Android Firefox/159, dpr 3, touchPoints 5 (giới hạn: Firefox không giả được iOS Safari).
- FPS sau dpr 3: firefox 66fps (không đổi), webkit 43fps active / 51 static (từ ~51-63 — mất ~15% để render 3x rồi downsample, đổi lấy độ nét), chromium/edge 23-24 (không đổi).

**Lưu ý quy trình:** server chỉ đọc code lúc start — sau mỗi lần sửa `server/index.mjs` phải restart; device cache trong RAM theo key `sessionId:deviceId` nên probe với session cũ sẽ tái dùng Device spec cũ (dẫn đến kết quả giả "không ăn" một lần trong phiên này).

### Bước 6: hai tính năng khác biệt so với Responsively — Engine Diff + Layout Audit
**Phạm vi (đã grill, user duyệt toàn bộ):** Q2 Engine Diff (so sánh render cùng viewport giữa 2 engine khác nhau, pixel diff) + Q3 Layout Audit (quét tự động toàn bộ device tìm tràn trang/chữ bị cắt/đè nhau/tương phản kém, xếp hạng). Q4 visual regression lịch sử + Q5 AI CSS fixer: dời sang đợt sau.

**Quyết định kiến trúc: 100% frontend, không đụng server.** Cả hai dùng sẵn 2 endpoint có từ trước: `POST /api/device/eval` {sessionId, deviceId, expression} → {ok, result} và `GET /api/device?action=screenshot` → {ok, data(base64 png)}. Không đổi `server/index.mjs`, không đổi WS.

**Code mới (tất cả trong frontend, tsc + oxlint sạch):**
- `src/i18n.ts`: 15 key mới (audit*, diff*) cho en/vi/de/zh + mở rộng WDict.
- `src/icons.tsx`: IconAudit (clipboard-check), IconDiff (2 hình chữ nhật chồng).
- `src/ResponsivePreview.tsx`:
  - Module-level: type `AuditIssue`/`AuditResult`; `AUDIT_EXPRESSION` — JS chạy trong trang: đo `pageOverflowX` (scrollWidth > vw), `overflowX` (element tràn phải), `textClip` (scrollWidth/Height nội dung > box có overflow hidden), `overlap` (2 element tương tác đè nhau), `contrast` (ratio < 3:1 text lớn / 4.5:1 thường); mỗi loại cap 25 issue; đường dẫn selector; trả {vw, vh, issues, counts{error,warn}}. `AUDIT_HIGHLIGHT_EXPRESSION(issue)` — bơm khung highlight `#higen-audit-hl` + scrollIntoView, tự hủy sau 3s.
  - State + callback: `runAudit` (Promise.all qua devicesRef), `highlightIssue`, `fetchShot` (screenshot → Blob), `runDiff` (createImageBitmap → canvas pixel diff theo kích thước A; mỗi pixel: tổng lệch kênh > 30 tính là khác; kết quả = A xám + pixel khác tô #e11d48; pct/count; object URL được track + revoke), diff paint effect, `diffCandidates` (device gộp theo cùng kích thước effDevice).
  - Toolbar: 2 nút toggle sau liveEdit (mở cái này đóng cái kia). 2 panel `<aside class="tool-panel">` (audit: đếm issue theo device + click để highlight trên device đó; diff: chọn A/B, nút Compare, stats % pixel khác, canvas kết quả, thumbnail A/B).
- `src/style.css`: style `.tool-panel*`, `.audit-*`, `.diff-*` dùng biến `--hi-*` sẵn có, panel phải cố định 380px, z-index 60.

**E2E (scratchpad test-features.mjs, trang test port 4470 cố tình nhúng 4 loại lỗi):**
- Chromium: phát hiện đủ 4 loại — pageOverflowX (501>390), overflowX (right 500px), textClip (356px trong 100px), contrast 1.61:1. counts {error:2, warn:2}. Screenshot fetch OK (chromium 33344B vs webkit 30215B — khác nhau thật, Diff có dữ liệu).
- Rerun sau khi trang load xong, cả 3 engine chromium/webkit/firefox đều báo đủ 4 loại với cùng counts {error:2, warn:2}. Highlight smoke-test OK.
- **Bài học test:** (1) phải gửi `{type:'open'}` sau khi nhận message `ready` từ server (giống frontend thật; gửi sớm bị rơi vì dev.page còn null lúc cold-launch); (2) timeout cứng 30s đua với cold-launch webkit/firefox + load trang → audit chạy trên about:blank cho kết quả giả 0 issue. Phải chờ trang load xong mới audit.

**Trạng thái khi kết thúc đợt:** backend :8787 đang chạy bản mới nhất (không đổi code server trong đợt này); vite dev :5173 KHÔNG chạy lúc kiểm tra cuối — user cần tự `npm run dev` để thấy 2 tính năng mới trên UI.

### Bước 7: visual regression (baseline) + AI CSS fixer (Gemini)
**Phạm vi (đã grill, user duyệt):** Q4 visual regression + Q5 AI CSS fixer — 2 tính năng dời lại từ Bước 6. User chọn Gemini thay vì Mistral và yêu cầu tối ưu dung lượng tối đa. Key AI nằm trong `.env` (đã gitignore sẵn), KHÔNG commit.

**Visual regression (baseline) — thuần frontend:**
- `src/baselineStore.ts` mới: wrapper IndexedDB tối giản (db `higen-baselines`, store `baselines`, key theo deviceId, value {blob, ts, url}). Chọn IndexedDB thay vì localStorage vì localStorage chỉ ~5MB.
- `pixelDiff(blobA, blobB)` tách từ runDiff thành helper dùng chung; B tự resample về kích thước A (chống crash khi xoay/đổi size). runDiff giờ gọi helper này.
- `downscaleBlob(blob, 1024)`: baseline lưu tối đa 1024px ngang (~100-300KB/ảnh) trước khi ghi IndexedDB.
- UI nằm trong panel Diff sẵn có: select device + "Save baseline" + "Compare baseline" + dòng trạng thái (thời điểm lưu). diffResult thêm `via: 'engine' | 'baseline'`; khi so với baseline, caption 2 thumbnail đổi thành "Baseline"/"Current".

**AI CSS fixer — Gemini qua server proxy:**
- `server/index.mjs`: loader `.env` (key=value, không ghi đè env có sẵn), mảng `AI_MODELS` (fallback theo thứ tự: GEMINI_MODEL env hoặc `gemini-3-flash-preview` → `gemini-flash-latest` → `gemini-3.1-flash-lite`; model 404/429/503 thì thử model kế), `aiFixCss()` gọi REST `generateContent` (timeout 30s, responseMimeType JSON, maxOutputTokens 4096), route `POST /api/ai/fix` (body ≤ 1MB do readBody; trả {ok, css, explain, model} hoặc {ok:false, error}).
- `lenientJsonParse()`: model thỉnh thoảng trả JSON có newline thô trong chuỗi — escape ký tự control trong string rồi parse lại.
- Prompt yêu cầu JSON {"css", "explain" ≤ 2 câu}, scope selector, cấm sửa ngoài element.
- Frontend: `FIX_CONTEXT_EXPRESSION(path)` thu thập outerHTML (≤400 ký tự) + ~19 computed styles + viewport + location.href — payload ~1-2KB, KHÔNG gửi screenshot. Nút sparkle trên từng audit issue; box kết quả có Copy CSS / Test on device (bơm `<style id="higen-ai-test">` qua eval) / Remove test CSS.

**2 bug đã bắt khi test:**
1. `maxOutputTokens: 512` — Gemini 3 trừ token "thinking" (tốn 489) từ chính budget này, còn 8 token cho JSON → `finishReason: MAX_TOKENS`, JSON cụt. Tăng lên 4096.
2. JSON cắt cụt/ký tự control → parse fail. `lenientJsonParse` xử lý trường hợp newline trong chuỗi.

**Tối ưu dung lượng đã làm:** payload AI ~1-2KB (không ảnh), maxOutputTokens cap output, baseline downscale 1024px + PNG, CSS chỉ thêm selector nhỏ dùng biến `--hi-*` sẵn có.

**E2E (Playwright chromium qua UI thật :5173 + trang test :4470): ALL PASS —**
- Audit tìm thấy issues; nút AI trả CSS + explain thật từ gemini-3-flash-preview.
- Baseline: lưu xong hiện "Baseline:", so sánh ra stats % + caption Baseline/Current đúng.
- Engine diff giữa custom device 390×844 và iPhone 14: captions hiện đúng tên device.
- tsc sạch; oxlint 2 warnings có sẵn từ trước (media-query inspector), 0 errors.

**Kết thúc đợt:** backend :8787 đang chạy code mới (đã restart 2 lần trong đợt khi sửa server); vite :5173 agent đã tắt — user tự `npm run dev`. e2e script nằm ở scratchpad `e2e-b7.mjs`.

## Đợt: Sửa bug (diagnosing-bugs) — rà soát toàn bộ chức năng

**Phạm vi:** user yêu cầu "fix tất cả bug đang ảnh hưởng chức năng higen", không nêu triệu chứng cụ thể. Xây feedback loop trước: `smokesweep.mjs` (scratchpad) chạy 13 check bất đồng bộ ضد backend thật :8787 — health, normalizeUrl, SSRF guard, config roundtrip, WS stream (đếm frame khi cuộn chủ động 5s), eval, screenshot, nav/reload, delete device, giới hạn MAX_DEVICES (REST 429 và WS), AI fix (Gemini thật), stats.

### Bug 1: Rò rỉ device qua WebSocket (nghiêm trọng nhất)
**Triệu chứng qua sweep:** device live tăng dần sau mỗi lần WS ngắt kết nối; trước fix sweep bắt được 35 device live > MAX_DEVICES 6.
**Nguyên nhân gốc:** `ws.on('close')` trong `server/index.mjs` chỉ gọi `endStreaming()`, KHÔNG bao giờ xóa device khỏi map. Mỗi phiên cast ngắt (refresh, tab close, timeout) là để lại một zombie device mãi mãi → chậm chạp chiếm hết quota 6, block tạo device mới.
**Fix:** grace-period 60s (const `IDLE_DEVICE_CLOSE_MS` cạnh MAX_DEVICES) sau khi client cuối ngắt kết nối: timer eviction xóa device; reconnect trong 60s hủy timer (giữ UX refresh không mất device). `dev.closeTimer` cũng được clear ở nhánh previous-device của `/api/device/open` tránh timer cũ bắn nhầm.

### Bug 2: Đường WS tạo mới device lách qua MAX_DEVICES
**Nguyên nhân:** REST `/api/device/open` có check giới hạn, nhưng WS upgrade handler tạo device trực tiếp không check → giờ 35 device tồn tại là do cả 2 lỗi cộng lại.
**Fix:** WS upgrade throws `Device limit reached` khi tạo device mới vượt cap; reconnect vào device đã tồn tại vẫn được phép. Sweep xác nhận cả 2 đường đều chặn (REST trả 429 với message đúng).

### Bug 3: normalizeUrl chặn sai `localhost:3000` (server + frontend)
**Triệu chứng qua sweep:** nhập `localhost:3000/foo` bị từ chối status 400.
**Nguyên nhân:** regex `/^[a-zA-Z][a-zA-Z0-9+.-]*:/` coi `localhost:` là scheme (vì `localhost` khớp pattern scheme) → vào nhánh "có scheme nhưng không phải http(s)" → reject.
**Fix:** ở cả `server/index.mjs` và `src/ResponsivePreview.tsx`: chỉ coi là scheme khi `/^https?:\/\//i` khớp; nếu prefix dạng scheme nhưng theo sau là chữ số (host:port) thì bù `http://`.

### Kết luận quan trọng: pipeline stream KHÔNG hỏng
Nghi ngờ "fps thấp" từ các lần test trước là artifact của trang test, không phải bug (đã verify bằng gradient page + wheel storm): trang màu đồng nhất sinh JPEG nhỏ hơn blankThreshold → bị bỏ như frame trống; nội dung nằm trong ~1400px đầu thì sau khi cuộn hết, frame lặp lại → dedupe bỏ. Thiết kế đúng: idle 2fps, chủ động cap `CAST_FPS_ACTIVE=25`. Sweep đo được **110 frames / 5s cuộn chủ động (22fps)** — pipeline khỏe.

**Sweep lần cuối: SWEEP GREEN — 13/13 PASS** (2 assertion đầu đỏ là do sweep tự viết sai: gradient nằm ở `backgroundImage` chứ không phải `backgroundColor`; và trang tĩnh không input thì 1 frame/12s là hành vi idle đúng theo thiết kế — đã sửa sweep, không sửa server).

**Dọn dẹp:** toàn bộ instrumentation `[DEBUG-ws6]` đã xóa (grep sạch); `node --check` OK; `tsc -b` sạch; oxlint 0 errors (2 warnings có sẵn từ trước); sweep tự xóa device nó tạo — kết thúc live=0. Backend :8787 đang chạy bản đã fix.

**Ghi chú:** `smokesweep.mjs` giữ lại ở scratchpad làm regression tool — chạy được unattended, kết thúc tự dọn device, dùng lại được cho các đợt sau.

## Đợt: TDD — chuyển fix bug thành regression test trong repo

**Phạm vi:** user yêu cầu "/tdd hãy test và xem". Chưa có khung test nào — chọn `node:test` có sẵn của Node (v26, chạy .ts trực tiếp bằng type stripping), KHÔNG thêm devDependency nào.

**Seam đã thống nhất (đều là giao diện công khai):**
- `POST /api/normalize` + `GET /api/health` + `DELETE /api/device` (REST)
- Đường WS `/ws`: tạo device, cap MAX_DEVICES, eviction sau grace
- Module thuần `src/lib/normalizeUrl.ts` (sau khi tách)

**Harness:** `tests/server.test.mjs` spawn server thật dạng child process trên `HIGEN_PORT=8899` (không đụng backend :8787 đang chạy), chờ health rồi test qua HTTP/WS như client thật.

**Kết quả theo vòng đỏ→xanh:**
1. Slice 1-2 (regression, xanh ngay): 5 test normalize endpoint (localhost:3000 là host:port, bare host bù http://, https giữ nguyên, rỗng bị chặn, dải private bị chặn) + WS tạo device + WS chặn thiết bị thứ 7 (Bug 2) — cả REST lẫn WS đều check cap.
2. Slice 3 (đỏ→xanh thật): test "device bị evict sau grace" ban đầu ĐỎ (1 !== 0) vì `IDLE_DEVICE_CLOSE_MS` cứng 60s. Fix tối thiểu: cho override qua env `HIGEN_IDLE_CLOSE_MS` (mặc định vẫn 60000, production không đổi hành vi) → xanh.
3. Slice 4: hai bản normalizeUrl (server + frontend) gần như trùng nhau — chính kiểu trùng lặp này đã sinh bug. Tách thành `src/lib/normalizeUrl.ts` dùng chung: server import (giữ guard SSRF ở wrapper `normalizeUrl` của server), `ResponsivePreview.tsx` xóa bản local chuyển sang import. Unit test `tests/normalizeUrl.test.mjs` 7 case (viết trước, đỏ vì file chưa tồn tại, sau đó xanh).

**Kiểm chứng:** `npm test` 15/15 pass (~7s); `tsc -b` sạch; `vite build` OK (bundle 420.5 kB / gzip 138.35 kB — không đổi đáng kể); `node --check` OK; oxlint 0 errors. Backend :8787 đã restart lên code mới, health + /api/normalize trả đúng.

**Lưu ý:** server giờ import file `.ts` — cần Node >= 23.6 (type stripping mặc định); máy hiện Node v26.13.1. Script mới: `npm test`. Tests tự dọn device, có thể chạy lại thoải mái; không đụng dbg.mjs và smokesweep.mjs sẵn có.

## Đợt: Minh bạch hóa "Scan all devices" (Layout Audit)

**Bối cách (đã grill 2 vòng, user duyệt toàn bộ):** user phản ánh scan lần đầu ra lỗi, lần sau mọi device "ổn" một cách đáng ngờ, không có tính minh bạch. Điều tra code xác nhận 3 gốc: (1) `evalOnDevice` nuốt mọi lỗi về `null` và device lỗi bị bỏ im khỏi kết quả — trông y hệt "chưa quét"; (2) không có trạng thái riêng từng device, kết quả chỉ đổ một lần khi cả batch xong; (3) không kiểm tra trang đã load — quét trên DOM dở load cho kết quả giả.

**Quyết định đã chốt:** state machine per-device (waiting/scanning/done/failed); lỗi hiển thị đỏ + retry thủ công, không auto-retry; chờ `document.readyState === 'complete'` qua seam eval (300ms/lần, tối đa ~10s, quá hạn vẫn quét nhưng gắn cảnh báo); điều hướng (loadAll/navAction/rerun/đổi engine) xóa kết quả device bị ảnh hưởng; kết quả đổ về streaming theo từng device; nút quét lại trên từng hàng; device thêm giữa chừng không tự quét; nhãn mới đủ 4 ngôn ngữ.

**Code:**
- `src/i18n.ts`: 6 key mới (auditScanning/Waiting/Failed/Retry/ScannedAt/NotReady) × en/vi/de/zh.
- `src/ResponsivePreview.tsx`: type `AuditEntry` (status/result/at/notReady) thay `Record<string, AuditResult>`; `scanDevice(deviceId)` probe readyState rồi quét, mỗi bước setAuditData ngay (streaming); `runAudit` chỉ điều phối + auditBusy; `clearAuditFor` gắn vào loadAll, navAction, đổi engine, 2 nút rerun overlay; panel render 4 trạng thái + timestamp HH:MM + cảnh báo notReady + nút ↻ từng hàng.
- `src/style.css`: `.audit-head-right`, `.audit-retry`, `.audit-retry-link`, `.audit-at`, `.audit-waiting` (pulse), `.audit-notready` (amber), `.audit-failed` (danger), keyframes `hi-pulse`.

**Kiểm chứng:** tsc -b sạch; oxlint 0 errors; vite build OK. E2E Playwright qua UI thật :5173 + trang test :4472 (scratchpad e2e-audit.mjs) — 7/7 PASS: timestamp trên mọi hàng đã quét (4/4), phát hiện issue trên trang đã load, retry đủ từng hàng, reload-all xóa kết quả (stale), quét lẻ tái tạo kết quả, chặn eval → hiện "Quét lỗi" rõ ràng, retry từ trạng thái lỗi phục hồi được. Backend :8787 không đổi code trong đợt này; vite dev đã tắt sau e2e.

## Đợt: TDD hiển thị — iPad mini không thao tác được, lag Firefox/WebKit trên trang động, chớp nền trắng

**Yêu cầu:** "/tdd hãy test các chức năng hiển thị" với 3 hiện tượng user báo: (1) không thao tác được trên iPad mini, (2) Firefox/WebKit lag khi xem web động, lâu lâu nền trắng, (3) thi thoảng thấy nền trắng.

### Gốc rễ (đã xác minh bằng đo, không đoán)
1. **iPad mini chết cảm ứng:** frontend chỉ gửi `mobile=1` khi `device.type === 'mobile'` — tablet nhận `mobile=0` → server tạo context `hasTouch:false`, `maxTouchPoints:0`. Đồng thời toàn bộ input đi qua `mouse.down/up` nên cả iPhone cũng không bao giờ sinh touch event thật (site chỉ nghe touch thì chết).
2. **Lag trên trang động:** `isActive()` chỉ tính input gần đây (1800ms). Trang tự vẽ lại liên tục (rAF/video/animation) không bao giờ có input → bị xếp vào idle 2fps, dù user đang nhìn. WebKit còn tệ vì native screencast của nó trần ~14fps.
3. **Nền trắng:** server broadcast `meta loading:false` ngay tại `domcontentloaded` — trước first paint; frontend lại xóa overlay loading ngay trên frame nhị phân ĐẦU TIÊN nhận được. Frame trắng chưa paint của document mới lọt qua đúng khoảnh khắc chuyển trang.

### Vòng TDD (script trong scratchpad, giữ lại làm regression)
- **Loop A `loopA-ipad.mjs`:** mở device iPad (768x1024, mobile=0) + iPhone (390x844, mobile=1) qua WS :8787, trang click-counter + nút chỉ nhận touchstart + body 3000px. Kiểm 8 mục: context có touch (maxTouchPoints>0), wheel cuộn, click ăn, touch-only button ăn. Ban đầu ĐỎ (iPad maxTouchPoints=0, touches=0). **Fix:** `open()` tính `touch = mobile || ios` (iphone/ipad) → `isMobile`/`hasTouch` dùng `touch`; addInitScript maxTouchPoints gate theo `touch`; `input()` case down/up: thiết bị touch-capable ghi pendingTap ở down, nếu nhấc lên <60px trong 3s → `touchscreen.tap` (fallback mouse), drag vẫn đi đường mouse cũ. Kèm fix frontend dòng ~1564: tablet cũng gửi `mobile=1`. → 8/8 PASS.
- **Loop B+C `loopBC-fps-white.mjs`:** trang rAF vẽ liên tục trên :4475, đo 10s/engine qua stream WS, tổng hợp fps + maxGap + đếm frame trắng (giải mã bằng canvas). Trước fix: mọi engine ~2fps (JANKY). **Fix:** `isActive() = input-gần-đây || paintActive()` (có frame mới trong 1200ms → `lastPaintAt` đóng dấu trong `emitFrame`); `startPaintWatcher()` 500ms/lần (chạy trong beginStreaming) chuyển castMode active/idle, bỏ engine không có screencast API (firefox) khỏi đường CDP kép; webkit dùng nó để chuyển native screencast ↔ pipeline stagger. → chromium 26.8 / firefox 87.9 / webkit 83.9 fps, maxGap ≤52ms, 0 frame trắng.
- **Loop D `loopD-white-nav.mjs` (chuyển trang):** mở trang CÓ NỘI DUNG rồi reload, chụp toàn bộ frame WS kèm mốc meta, giải mã ngược đếm frame gần-trắng (>0.97) sau frame đầu tiên có nội dung. **Fix:** `waitPaintSettled()` chờ `document.readyState==='complete'` (waitForFunction, timeout 3s) trước khi broadcast `loading:false` + beginStreaming — áp cho `navigate()`, `navigateHistory()`, `reload()`. → 0 frame trắng trên wire.
- **Loop E `loopE-slowpaint.mjs` (trang paint chậm 900ms):** trang nền xanh đậm nhưng ẩn nội dung 900ms — nếu server phát frame trắng sau `loading:false` thì UI chắc chắn chớp. → 0 frame trắng (server đã sạch); **không thêm tầng hold ở frontend/worker** vì không có vòng nào ĐỎ để biện minh cho code nóng trên đường frame (kỷ luật TDD: không thêm code không có test đỏ).

### Kiểm chứng cuối
- Loop A: 8/8 PASS (iPad mini + iPhone đều touch/click/scroll).
- Loop B+C: chromium 26.8 / firefox 87.9 / webkit 83.9 fps — hết lag; 0 chớp trắng.
- Loop D + E: 0 frame trắng quanh reload và trên trang slow-paint.
- `npm test` 15/15; `tsc -b` sạch; oxlint 0 errors (2 warning exhaustive-deps có sẵn từ trước, không phải của đợt này); `vite build` OK.
- Backend :8787 đã restart lên code mới. **Lưu ý:** frontend cần `npm run dev` mới thấy fix mobile/tablet.

**Còn mở:** fps chromium ~27 trên trang rAF là do đường CDP screencast của chính chromium (trần ~30fps khi không focus); firefox/webkit đạt ~85fps là do pipeline stagger. Nếu cần chromium đều 60fps phải chuyển hẳn sang `page.screencast()` native — để lại đây làm việc tương lai.

## Đợt: Sửa findings từ unslop-anything (27 → 0, chỉ còn ignore có chủ đích)

**Nguồn:** `npx unslop-anything detect src server` — 27 findings (6 noticeable, 21 minor). Tool không có mức Critical; noticeable là cao nhất.

**Noticeable (6, sửa hết):**
- 3× placeholder-label: input URL + 2 input property/value của DevTools panel dùng placeholder làm nhãn duy nhất → thêm `aria-label` qua 3 key i18n mới (`urlAria`, `dtPropAria`, `dtValueAria` × 4 ngôn ngữ).
- 1× oops-error: `backendError` tiếng Trung "发生错误…" vô nghĩa → "无法连接后端：请确认后端已启动，然后重试。" (nêu nguyên nhân + bước tiếp theo).
- 2× focus-removed: `.url-input` và form thiết bị tùy chỉnh có `outline: none` → thay `:focus`/mặc định bằng `:focus-visible` với outline 2px màu accent + offset (url-input bỏ luôn box-shadow ring cũ, đổi sang outline rõ ràng hơn).

**Minor (21):**
- invented-stat: bỏ "100%" giả trong menubar mock macOS (giữ Wi-Fi + giờ).
- template-punctuation ×4: `heroEyebrow` 4 ngôn ngữ bỏ chấm giữa ("Local · Real browser contexts · No install" → "Real browsers, running locally. Nothing to install.").
- glass-everywhere: blur chỉ giữ lại trên thanh header (bar); menu dropdown và scrim loading đổi thành nền đặc/gần đặc.
- glow-shadow: shadow màu accent của `.btn-primary` → shadow trung tính rgba đen.
- hover-scale ×4: bỏ `translateY` trên hover của btn-primary/btn-ghost/feature-card/btn-cta (hover thể hiện bằng màu/nền/border/shadow), dọn `transform` khỏi transition.
- status-dot: bỏ dot trang trí `.eyebrow-dot`, `.macos-status-dot`, `::before` của hero-badges (kèm CSS thừa). Giữ lại 2 dot có ý nghĩa minh họa: webcam mock MacBook và traffic-light cửa sổ macOS.
- tracked-caps-label ×3: `.device-group-label`, biến thể popover, `.section-eyebrow` bỏ uppercase + letter-spacing (chữ thường, cỡ 11-13px). `.hero-eyebrow` đổi sang font thường cho nhất quán.
- reduced-motion: thêm `@media (prefers-reduced-motion: reduce)` tắt pulse của `.audit-waiting`.
- decorative-pulse: giữ `.audit-waiting` vì nó là trạng thái chờ load thật (rule cho phép "live or loading").

**Config:** tạo `.unslop-anything/config.json` ignore 2 rule với lý do ghi rõ (`status-dot` — 2 dot còn lại là minh họa phần cứng/UI thật; `decorative-pulse` — pulse của trạng thái loading thật, đã có reduced-motion fallback).

**Kiểm chứng:** detect lại = 0 findings; `tsc -b` sạch; oxlint 0 errors; `vite build` OK; `npm test` 15/15; smoke Playwright trên :5173 — landing + workspace không lỗi console, hero eyebrow text mới render đúng, dot trang trí = 0, `.url-input` có aria-label "URL to open" (dt-prop cần pick element nên không check được qua smoke, đã có trong code + tsc pass).

## Đợt: Style material-you (unslop-anything, tokens only)

**Lệnh:** `/unslop-anything style material-you` — chỉ đổi hệ token (màu, shape, type, shadow), không đổi layout/cấu trúc/logic. Direction 5 dòng đã được duyệt trước khi sửa.

**Palette:** sinh đầy đủ tonal palette M3 trong OKLCH từ seed giữ nguyên `#5b4bff` (script `m3-palette.mjs` trong scratchpad). Mọi cặp màu then chốt (primary/on-primary, on-surface/surface) ≥ 4.5:1 cả light lẫn dark. Light: primary `#3c00ca`/on `#dbe7ff`; Dark: primary `#9ea2ff`/on `#240085`; surface 4 bậc mỗi theme; outline/error theo M3.

**Áp dụng (chỉ `src/style.css`):**
- Map toàn bộ `--lp-*` (landing) + `--hi-*` (workspace) onto M3 roles; hex chỉ còn trong block token.
- Thêm `--lp-on-accent`/`--hi-on-accent`; 5 control filled (`.btn-primary`, `.btn-load`, segmented `.active`, `.kb-toggle.active`, CTA) đổi `#fff` → on-accent.
- Shape scale M3 `--radius-xs…full` trên `:root`; toolbar button + url-input + landing button full-round; menu `--radius-md`.
- Type scale M3: hero 57px/1.12, section-title 32px/1.25.
- Shadow trung tính (bỏ tông accent); `overflow-x: clip` trên `.page-wrapper` — sửa tràn ngang 9px ở 375px.
- Touch target: `.device-actions button` ≥ 24×24, `.kb-toggle` cao 24px (các nút Rerun trong preview đã scale là content, không phải control của sản phẩm).

**Kiểm chứng:**
- `npm run build` OK; `npm test` 15/15; `tsc -b` sạch; detector unslop = 0 findings.
- `record.js --check`: wiring nguyên vẹn (10/10 links, 133/133 handlers, ids/routes/files không đổi).
- Probe 16 combo (4 width × 2 theme × 2 trang): 0 tràn ngang (landing 375 trước đây tràn 9px); zoom 200%: 0 tràn ngang; 0 control sản phẩm < 24×24 ở 1280 và 375.
- Ảnh sau sửa (375/1280, light/dark) xem bằng mắt: surface tonal M3, nút full-round, dark nhất quán.
- Sub-agent "mắt tươi" chỉ xem 4 ảnh sau + mô tả 1 dòng: landing đọc là sản phẩm riêng, không template; các điểm nó nêu đều là artifact của ảnh probe (zoom 100% crop pane, 2 device giả nên "Devices 3/6", spinner căn giữa theo viewport device — ở Fit sẽ thẳng) hoặc chủ đích (mockup skeleton, 2 chip EN khác chức năng: keyboard-layout vs browser-locale) hoặc ngoài scope tokens-only (khoảng trống dưới hero là min-height 92vh chủ ý). Không cần batch sửa.

**Ghi nhận:** `.unslop-anything/visits/2026-12-08-1521-landing-workspace.md` + `.unslop-anything/chart.md` tạo lần đầu (stack, brand seed `#5b4bff`, exception đã chấp nhận, off-limits). Chưa profile performance; chưa đi screen-reader/keyboard đầy đủ — ghi trong "Not checked" của visit.

**Còn mở:** tất cả thay đổi trong đợt này và các đợt trước trong session đều chưa commit.

## Đợt: Bắt lỗi drag-driver WebKit (toast "can't access property dataTransfer")

**Triệu chứng:** toast lặp lại khi kéo chuột trên panel MacBook Air: `mouse.move: Protocol error (Page.dispatchDragEvent): error in channel "content::...": can't access property "dataTransfer"`.

**Nguyên nhân:** bug của WebKit driver trong Playwright — khi giữ chuột và rê (drag), driver đi qua lệnh `Page.dispatchDragEvent` (patch riêng của Playwright cho WebKit) và code phía trang ném exception khi `dataTransfer` không tồn tại (họ lỗi microsoft/playwright#43082 / #43417, Playwright xác nhận và fix dần theo browser roll; WebKit 27.2 build 2388 đang cài vẫn còn đường lỗi này trên một số trang). Không tái hiện được bằng drag tổng hợp trên trang test — chỉ xảy ra trên trang thật khi drag state của driver lệch.

**Sửa (tự vệ, không đợi upstream):**
- Module mới `src/lib/inputErrors.ts`: `isIgnorableDragError(err)` — chỉ nhận đúng lỗi protocol có cả `dispatchDragEvent` + `dataTransfer`, mọi lỗi khác vẫn đi tiếp.
- `server/index.mjs` `input()`: nếu là lỗi này thì nuốt (log console 1 lần/device thay vì toast mỗi frame), các lỗi input khác vẫn broadcast warning như cũ.

**TDD:** đỏ trước bằng `tests/inputErrors.test.mjs` (4 test: đúng lỗi thật từ screenshot, biến thể, lỗi khác KHÔNG được nuốt, input rỗng/null) → xanh sau khi implement. `npm test` 19/19; `tsc -b` sạch; smokesweep 13/13 PASS sau khi restart backend.

**Còn thật:** drag nguồn HTML5-native trong panel WebKit vẫn hỏng một phần phía driver — click/scroll/select không ảnh hưởng. Nếu cần drag hoàn chỉnh trên webkit phải chờ Playwright roll WebKit mới.

## Đợt: Thêm 10 device preset + nới engine diff (cross-size kèm cảnh báo)

**Duyệt qua vòng hỏi (grilling):** danh sách 10 device, cảnh báo inline không chặn, thứ tự giữ nguyên trong nhóm.

**Presets mới (`src/devices.ts`, 12 → 22):** iPhone 15 (393×852), iPhone 16 Pro (402×874), iPhone 16 Pro Max (440×956), iPhone 16e (390×844 — trùng iPhone 14), Pixel 8 (412×915 — trùng Pixel 7), Galaxy S24 (360×780 — trùng Galaxy S23), Galaxy S24 Ultra (384×824), iPad Air (820×1180), iPad Pro 11" (834×1194), Desktop 1366×768. Các cặp trùng viewport cho engine diff dùng ngay không cần custom device.

**Engine diff (`src/ResponsivePreview.tsx`):**
- `diffCandidates`: bỏ lọc "phải có ≥2 device cùng size" — mọi device đang mở đều chọn được làm A/B.
- Thêm `diffSizeMismatch` (so viewport hiệu dụng sau xoay): khi khác size hiện cảnh báo `.diff-size-warn` (key `diffSizeWarn` ×4 ngôn ngữ: "B được resize về cỡ A, diff chỉ mang tính tham khảo") thay vì chặn.
- Sửa text `diffNeedSameSize` ×4 (hiện khi chọn cùng 1 device 2 lần): "Chọn hai thiết bị khác nhau để so sánh" (text cũ "cùng kích thước viewport" dễ hiểu sai).
- CSS: `.diff-size-warn` màu accent, opacity cao hơn hint thường.

**Kiểm chứng:** `tsc -b` sạch; `npm test` 19/19; `vite build` OK; probe Playwright: 10 preset mới đều xuất hiện trong menu device, diff panel mở với 2 picker, cặp khác size (iPad mini vs MacBook Air) chọn được + cảnh báo hiển thị đúng, 0 console errors.

**Ghi chú:** backend :8787 và vite :5173 đang chạy nền (giữ cho user dùng luôn).

## Batch: bỏ grid get-started + sửa icon (pre-final)
- Features/How/Who: bỏ grid card, chuyển danh sách dọc icon-trái (`.feature-grid`/`.steps-grid`/`.persona-grid` → flex column, `.landing-row-body`), xoá hover card + step-rule, dọn media query 900px.
- Icon QA: IconFlask → IconClipboardCheck (mới). FAQ: thêm IconHelpCircle cạnh "Common questions" (mới, `.faq-title-icon`).
- i18n: devicesSub "Twelve/Mười hai/Zwölf/十二" → 22 ở cả 4 locale.
- Grid Device presets và CTA cuối trang giữ nguyên; nav anchor đã có scroll-margin-top 76px nên cuộn đúng chỗ.
- Verify: tsc sạch, test 19/19, build 318ms, ảnh sections OK, detector 0 finding, record --check 10/10.

## Batch: bỏ đường kẻ slide get-started (pre-final)
- Bỏ border-top full-width của .landing-section (vấn đề "mỗi feature nằm trong một khung/slide").
- Bỏ border-bottom dưới từng mục feature/step/persona, tăng gap lên 20px, padding 0.
- FAQ accordion giữ nguyên đường kẻ riêng (cần cho accordion). Build OK, ảnh sections sạch kẻ.
