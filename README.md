# 拾光｜個人學習行程與任務管理系統

拾光是一套響應式個人學習規劃網頁，使用 Firebase Authentication 提供 Google 登入，並以 Gemini 將學習目標拆成可加入行程的任務。

## GitHub Pages

此儲存庫使用 GitHub Actions 自動部署 Pages。推送到 `main` 後會執行 `.github/workflows/pages.yml`。首次啟用請至 GitHub 儲存庫 **Settings → Pages → Build and deployment → Source** 選擇 **GitHub Actions**。部署完成後，專案網站網址為：

<https://6dk4wytb77-ux.github.io/project1/>

## Firebase Google 登入設定

1. 在 [Firebase Console](https://console.firebase.google.com/) 建立或選取 Firebase 專案並新增 Web App。
2. 到 **Authentication → Sign-in method** 啟用 **Google**。
3. 本機開發時，複製 `firebase-config.example.js` 為 `firebase-config.js`，填入 Firebase Web App 的 `apiKey`、`authDomain`、`projectId`、`appId`。設定檔已加入 `.gitignore`，不提交至版本庫。
4. 到 **Authentication → Settings → Authorized domains** 加入 `6dk4wytb77-ux.github.io`（本機測試也要加入 `localhost`）。
5. 若要在 GitHub Pages 啟用登入，到儲存庫 **Settings → Secrets and variables → Actions → Variables** 新增以下 Repository variables，名稱需完全一致：

   - `FIREBASE_API_KEY`
   - `FIREBASE_AUTH_DOMAIN`
   - `FIREBASE_PROJECT_ID`
   - `FIREBASE_APP_ID`
   - `FIREBASE_APP_CHECK_SITE_KEY` (Gemini 啟用後需要)

   推送到 `main` 或手動執行 Pages workflow 後，部署流程會將這些值寫入網站設定。未設定這些變數時，部署網站會顯示 Firebase 設定提示，Google 登入保持停用。

若尚未設定 Firebase，Pages 網站仍會開啟並顯示設定提示，但登入按鈕會停用。所有學習工作區都要求先使用 Google 帳戶登入；未登入時不會顯示任務介面。

## Gemini 學習計畫設定

Gemini 使用 Firebase AI Logic 與 App Check，不需要在瀏覽器輸入或保存 Gemini API key。啟用前，請在專案根目錄登入 Firebase CLI 並執行：

```bash
npx -y firebase-tools@latest init ailogic
```

接著在 Firebase Console 為 Web App 設定 **App Check → reCAPTCHA Enterprise**，將網站網域加入允許清單，並在 AI Logic 的 App Check 設定啟用 enforcement。將取得的 reCAPTCHA Enterprise site key 加入本機 `firebase-config.js` 的 `appCheckSiteKey`，或新增 GitHub Actions Repository variable `FIREBASE_APP_CHECK_SITE_KEY`。此 site key 是公開用戶端設定值；不要把 App Check debug token 或服務帳戶金鑰提交至 GitHub。

Gemini 會收到你輸入的學習目標，以及最多 30 筆未完成任務的名稱、科目、日期和預估時間，用來產生建議；建議需由使用者逐項確認後才會寫入本機行程。預設模型為 `gemini-3.8-flash`。

## 功能

- Google 帳戶登入與登出
- Gemini 依學習目標與期限產生讀書計畫，可逐項加入行程
- 以 Firebase UID 區隔每個登入者的瀏覽器本機資料
- 今日學習、週行程與所有任務工作區
- 新增／編輯學習任務：科目、優先順序、學習日期、截止日、時段、預估時間、備註
- localStorage 保存任務及科目
- 桌機與手機響應式版面

## 資料保存說明

任務資料仍保存在目前瀏覽器的 localStorage，不會跨裝置同步。Gemini 建議透過 Firebase AI Logic 產生，不會自動保存至帳戶。正式提供服務前，請另行設計 Firestore 權限規則與備份策略。
