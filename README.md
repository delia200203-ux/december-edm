# december-edm

PChome 24h「1212 年終盛典」每日 EDM 產生器。版型沿用 11 月 24力會員日 EDM（600px、表格排版、inline style），配色換成 1212 的深藏青＋香檳金＋酒紅。

## 用法

```bash
node build.js              # 產生今天的 EDM
node build.js 2026-12-05   # 產生指定日期的 EDM
```

輸出在 `dist/edm-YYYYMMDD.html`，用瀏覽器打開即可預覽，確認後把整份 HTML 貼進電子豹的 HTML 編輯器。終端機也會印出建議的主旨和預覽文字。

需要 Node.js 18 以上，不用安裝其他套件。

## 自動產生（GitHub Actions）

`.github/workflows/daily-edm.yml` 每天台灣時間 07:37 執行：如果今天在 `send-dates.txt` 裡，就產生當天的 EDM，存回 `dist/` 並更新 `index.html`。

- **改寄送日**：編輯 `send-dates.txt`，一行一個日期。
- **手動補產生／重新產生**：GitHub 上 Actions → 「每日 EDM 自動產生」→ Run workflow，可以填日期。素材較晚上架時（例如 11:00 才上的版位），可以晚一點再手動跑一次。
- **看結果**：執行紀錄的 Summary 會列出主旨建議、預覽文字和網頁版連結。

排程只會在預設分支 `main` 上執行。

## 素材從哪裡來

每次執行都會即時讀取活動頁本身使用的版位資料：

```
https://shopping.pchome.com.tw/cdn/activity/campaign/C743215141/data
```

每個版位（BlockId）都有上架期間，程式只會放進「指定日期有效」的版位，所以每天產出的內容會自動不同。

| EDM 區塊 | 活動頁版位 |
|---|---|
| 今日主題標語（12/01 谷歌超品日…） | B105 每日主題（依日期比對） |
| 分類快捷 | B144 選單 |
| 超級優惠橫幅 | B43 |
| 今日主打大圖 | B226 |
| 耶誕首選（大卡） | B751 |
| 天天領券加碼（圖） | B237 券圖 + B90 加碼圖 |
| 必搶神券（文字券） | B718、B729 |
| 尾牙早販／團圓送禮（三欄） | B741、B763 |

要換版位或標題，改 `build.js` 最上方的 `CONFIG` 即可。

## 注意事項

- 取消訂閱連結是佔位字 `[[UNSUBSCRIBE]]`，貼進電子豹後請換成電子豹的取消訂閱變數。
- 商品連結沿用活動頁的 utm（`utm_source=festival&utm_medium=shop1212`），若 EDM 要另外追蹤，請在電子豹統一加上參數。
- 價格以活動版位資料為準，寄送前請再抽查商品頁。
