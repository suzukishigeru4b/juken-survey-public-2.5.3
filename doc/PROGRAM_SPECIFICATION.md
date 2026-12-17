# プログラム仕様書

[![Version](https://img.shields.io/badge/version-2.6.0-blue.svg)](./VERSION_CHANGES.md)
[![Platform](https://img.shields.io/badge/platform-Google%20Apps%20Script-4285F4.svg)](https://developers.google.com/apps-script)
[![For](https://img.shields.io/badge/対象-開発者-red.svg)](#)

> 本ドキュメントは、受験校調査アプリの技術仕様を記載した開発者向けリファレンスです。

---

## 📖 目次

- [システム概要](#1-システム概要)
- [ファイル構成](#2-ファイル構成)
- [スプレッドシート構造](#3-スプレッドシート構造)
- [サーバーサイド仕様](#4-サーバーサイド仕様)
- [クライアントサイド仕様](#5-クライアントサイド仕様)
- [セキュリティと権限](#6-セキュリティと権限)
- [API リファレンス](#7-api-リファレンス)
- [既知の制約・留意事項](#8-既知の制約留意事項)

---

## 1. システム概要

### アーキテクチャ

```mermaid
flowchart TB
    subgraph Client[クライアント / ブラウザ]
        JS[script.html<br/>Vanilla JavaScript]
        CacheAPI[("Cache API<br/>大学データ")]
    end

    subgraph GAS[Google Apps Script]
        Main[main.js<br/>サーバーロジック]
        CS[("CacheService<br/>マスタ・設定")]
        Lock[LockService<br/>排他制御]
    end

    subgraph Google[Google Services]
        Sheets[(スプレッドシート<br/>Sheets API)]
        Mail[Gmail]
        Drive[Drive]
    end

    JS <-->|google.script.run| Main
    JS <--> CacheAPI
    Main <--> CS
    Main <--> Lock
    Main <--> Sheets
    Main --> Mail
    Main --> Drive
```

### 技術スタック

| レイヤー | 技術 |
|:---|:---|
| フロントエンド | HTML5, CSS3, Vanilla JavaScript (async/await) |
| バックエンド | Google Apps Script (V8 Runtime) |
| データベース | Google Spreadsheet（Sheets API 高度なサービスで読み書き） |
| サーバーキャッシュ | `CacheService`（スクリプトキャッシュ, 6時間） |
| クライアントキャッシュ | Cache API（大学データ, 24時間 + シリアル番号による無効化） |
| データ圧縮 | サーバー: `Utilities.gzip` + Base64 / クライアント: `DecompressionStream('gzip')` |
| 認証 | Google OAuth 2.0 |

### 動作要件

| 項目 | 内容 |
|:---|:---|
| 高度なGoogleサービス | **Google Sheets API** を有効化（`Sheets.Spreadsheets.Values.*` を使用） |
| ブラウザ | `DecompressionStream` 対応が必須（Chrome / Edge 80+, Firefox 113+, Safari 16.4+）。推奨は Chrome 最新版 |
| トリガー | 管理者メニュー「キャッシュ更新トリガー設定」の実行が必要（4.2 参照） |

---

## 2. ファイル構成

```
juken-survey/
├── main.js              # サーバーサイド処理 (GAS)
├── index.html           # メイン画面レイアウト
├── css.html             # スタイルシート (CSS)
├── script.html          # クライアントサイド処理
├── dialog.html          # Benesse CSVインポート用ダイアログ
└── appsscript.json      # マニフェストファイル
```

| ファイル | 役割 | 備考 |
|:---|:---|:---|
| `main.js` | サーバーサイド処理 | API, DB操作, キャッシュ, トリガー, メール送信, エラーログ |
| `index.html` | メイン画面レイアウト | HTML構造, ダイアログ, 行テンプレート（`<?!= includeFile_() ?>` で css/script を取り込み） |
| `css.html` | スタイルシート | CSS変数, ダークモード, レスポンシブ対応 |
| `script.html` | クライアントサイド処理 | UI操作, 非同期通信, リトライ, 大学データのキャッシュ |
| `dialog.html` | Benesse CSVインポート用ダイアログ | スプレッドシート上のモーダルダイアログ。CSV選択、文字コードの自動判定（UTF-16 の BOM → UTF-8 → Shift_JIS）、`google.script.run.importBenesseCsv` の呼び出し、完了・エラーの表示 |
| `appsscript.json` | プロジェクト設定 | マニフェストファイル |

### ソースコードの構成

各ファイルは、上から順に読めるよう、依存の少ないものから章立てして並べています。

**`main.js`（サーバーサイド）**

| 章 | 内容 |
|:---|:---|
| 1-1 | 定数・グローバル変数（`DATA_SHEETS` を先頭に、列定義をシートの順に並べる。列定義（`EXAM_DATA`、`STUDENT_DATA`、`UNIVERSITY_DATA` ほか）、`RESULT_FLAG_VALUE`、`passResultSet`、PDF用定数、`CACHE_TARGET_SHEETS`） |
| 1-2 | 汎用ヘルパー（`isTrue`、`convertIfDate_`、`calculateBaseYear_`、`formatBenesseDate_`、`getColLetter_`、`makeSheetApiRequest_`、`createLapTimer_`） |
| 2 | トリガー・エントリポイント（`doGet`、`includeFile_`、`onOpen`、`onEdit_`、`onChange_`、`checkAndUpdateCache_`、`incrementUniversitySerial_`、`setupTriggers_`） |
| 3-1〜3-4 | クライアント連携関数（初期化、マスタ取得、受験データ操作、PDF作成・メール送信（`createSheetPDF_` を含む）） |
| 4 | 設定・権限・バリデーション（`getSettings_`、`getPassResultSet_`、`isTeacherUser_`、`isValidUser_`、`validateInputData_`） |
| 5 | データアクセス・キャッシュ（`putCacheSafe_`、`getBatchSheetDataWithCache_`、`getSheetDataApiWithCache_`、`getExamRowsByMailAddr_`、`getUniversityRowsByCodes_`、`warmUpCache_` ほか） |
| 6 | 管理者・メンテナンス用関数（校内DB用データ生成、削除レコード処理、大学データインポート（`importUniversityData_`、`importBenesseCsv`）） |
| 7 | エラーログ（`logErrorToSheet_`） |

**`script.html`（クライアントサイド）**

| 節 | 内容 |
|:---|:---|
| 1 | グローバル定義（`arrDef`、`config`、`dom`、`status`、各種状態変数） |
| 2 | 汎用ヘルパー（`confirmAsync`、`isTrue`、`debounce`、`runGoogleScript`、`runGoogleScriptWithRetry`） |
| 3 | UI状態の制御（表示/非表示、ボタン、メッセージ、スピナー） |
| 4 | 初期化（`pageLoaded`、`onInitialDataReceived`、`setEventListeners`） |
| 5 | 大学データの読込（Cache API → サーバー、gzip解凍） |
| 6 | 教員モード（クラス選択と提出状況一覧） |
| 7 | 受験校入力画面（受験データの取得、入力テーブル） |
| 8 | 大学検索画面 |
| 9 | 受験データの送信（保存） |
| 10 | 調査書発行願（PDFメール送信） |
| 11 | 起動（`window.onload`） |

### 関数の公開範囲

Apps Script では、名前の末尾が `_` の関数は非公開となり、クライアントから `google.script.run` で呼び出せません。内部処理の関数は、すべて末尾に `_` を付けた非公開関数とし、クライアントから呼べる関数だけを公開しています。

| 区分 | 関数 |
|:---|:---|
| 公開：クライアントから呼ぶ | `getInitialData`、`getStudentsList`、`getExamDataList`、`getUniversityDataList`、`getSubmissionSummary`、`sendExamData`、`sendPdf` |
| 公開：ダイアログから呼ぶ | `importBenesseCsv`（`dialog.html` から呼ぶ。管理者メニューの操作の一部） |
| 公開：入口 | `doGet`、`onOpen`（単純トリガーのため、名前を変えられない） |
| 非公開（末尾が `_`） | 内部ヘルパー、管理者メニューの処理（`createData_` ほか）、インストール型トリガーのハンドラ（`onEdit_`、`onChange_`、`warmUpAllCache_`、`deleteMarkedRows_`）、HTMLの取り込み（`includeFile_`） |

クライアントから呼ぶ7つの関数は、実行ユーザーの権限チェック（`isValidUser_` / `isTeacherUser_`）を行います。`importBenesseCsv` は、サーバー側での権限チェックを行っていません。関数を追加するときは、クライアントから呼ぶものだけを公開し、それ以外は末尾に `_` を付けてください。

---

## 3. スプレッドシート構造

システムは単一のスプレッドシートでデータベースと設定を管理します。シート定義は `main.js` の `DATA_SHEETS` 定数に一元化されています（`{ SHEET: シート名, COLS: 取得列数 }`）。

### 3.1 シート一覧

| 定数 | シート名 | COLS | 用途 |
|:---|:---|:---:|:---|
| `DATA_SHEETS.STUDENTS` | 学籍データ | 5 (A–E) | 生徒マスタ（F列は管理者用の任意の集計列で、アプリは読み書きしない） |
| `DATA_SHEETS.TEACHERS` | 職員データ | 2 (A–B) | 教員マスタ |
| `DATA_SHEETS.JUKEN_DB` | 受験校DB | 8 (A–H) | トランザクションデータ |
| `DATA_SHEETS.DAIGAKU` | 大学データ | 8 (A–H) | 大学コードマスタ（PDF作成・校内DB生成用の全列） |
| `DATA_SHEETS.DAIGAKU_SEARCH` | 大学データ | 2 (A–B) | 同一シートの軽量参照定義（検索用: コードと名称のみ） |
| `DATA_SHEETS.SEL_GOUHI` | 合否選択肢 | 2 (A–B) | 選択肢マスタ（A: 合否名 / B: 合否フラグ） |
| `DATA_SHEETS.SEL_KEITAI` | 受験形態選択肢 | 1 (A) | 選択肢マスタ |
| `DATA_SHEETS.SETTINGS` | 設定 | 2 (A–B) | システム設定 |
| `DATA_SHEETS.PDF_TEMPLATE` | 調査書交付願 | 0 | 帳票テンプレート（範囲指定なし） |
| `DATA_SHEETS.KOUNAI_DB` | 校内DB用 | 9 (A–I) | エクスポート用 |
| `DATA_SHEETS.ERROR_LOG` | エラーログ | 5 (A–E) | エラー記録用（未作成の場合は自動作成） |

> [!NOTE]
> `COLS` は API 取得範囲（`'シート名'!A:X`）の決定と、キャッシュデータの列切り詰めに使用されます。`COLS: 0` の場合は範囲指定なしでシート全体が対象です。

### 3.2 主要シートのカラム定義

#### 学籍データ (`STUDENTS`)

1行目はヘッダー行です。

| 列 | カラム名 | 型 | 必須 | 備考 |
|:---:|:---|:---|:---:|:---|
| A | メールアドレス | String | ✅ | |
| B | 学年 | Number | ✅ | |
| C | クラス | String | ✅ | |
| D | 出席番号 | Number | ✅ | |
| E | 氏名 | String | ✅ | |
| F | 登録数（任意） | Number | - | **アプリは読み書きしない**（v2.5.1 で書き込みを廃止）。人数をシートで確認するための任意の列で、数式例: `=ARRAYFORMULA(IF(A2:A600="","",COUNTIFS('受験校DB'!B:B,A2:A600,'受験校DB'!C:C,"<>TRUE")))`。教員モードの一覧の受験校数・青表示は `getSubmissionSummary()` の集計結果を使用 |

#### 設定 (`SETTINGS`)

A列に項目名、B列に値を入力します（1行目はヘッダー）。

| 行 | キー (A列) | 値 (B列) | 説明 |
|:---:|:---|:---|:---|
| 2 | ページタイトル | String | ブラウザのタイトルバー・ヘッダーに表示。メール件名が空欄のときは、メールの件名にも使用 |
| 3 | 最大登録件数 | Number | 生徒1人あたりの最大登録数。PDFは30校ごとに別ページになり、上限は `PDF_ROWS_PER_PAGE × PDF_MAX_PAGES` = **150** |
| 4 | 入力許可 | Boolean | `TRUE` で入力可、`FALSE` で生徒の入力を禁止（教員は対象外） |
| 5 | 大学データSig | Number | 大学データのシリアル番号（**自動更新**。手動編集不要） |
| 6 | メール送信者名 | String | `sendPdf` の送信者名。空欄のときは `管理者` |
| 7 | メール件名 | String | `sendPdf` のメールの件名（`{メール件名}-{氏名}`）。空欄のときはページタイトル |
| 8 | メール本文 | String | 調査書発行願メールの本文 |

> [!IMPORTANT]
> `getSettings_()` は行位置（2〜8行目）で値を読みます。v2.5.0 から更新する場合は、6行目に「メール送信者名」の行を **挿入** してください。

#### 受験校DB (`JUKEN_DB`)

| 列 | カラム名 | 型 | 備考 |
|:---:|:---|:---|:---|
| A | タイムスタンプ | Date | 保存時に自動設定 |
| B | メールアドレス | String | 学籍データと紐付け |
| C | 削除フラグ | Boolean | 論理削除用 |
| D | 大学コード | String | 大学データと紐付け |
| E | 大学名 | String | |
| F | 合否 | String | 選択肢マスタ参照 |
| G | 受験形態 | String | 選択肢マスタ参照 |
| H | 進学 | Boolean | |

#### 大学データ (`DAIGAKU`)

| 列 | カラム名 | 備考 |
|:---:|:---|:---|
| A | 大学コード | 大学・学部・学科・日程・方式の各コードを連結した文字列 |
| B | 大学名 | `大学・学部・学科[日程]方式` 形式 |
| C | Web締切 | |
| D | 窓口締切 | |
| E | 郵送締切 | |
| F | 入試日 | PDF の列4に出力 |
| G | 発表日 | PDF の列5に出力 |
| H | 手続き締切 | PDF の列6に出力 |

各列の位置は、定数 `UNIVERSITY_DATA`（`CODE`、`NAME`、`DEADLINE_WEB`、`DEADLINE_WINDOW`、`DEADLINE_POST`、`DAY_EXAM`、`DAY_ANNOUNCE`、`DAY_PROCEDURE`）で定義されています。見出し行は `UNIVERSITY_HEADER`、日付が入る列（入試日・発表日・手続き締切）は `UNIVERSITY_DATE_COLS` です。

#### 選択肢マスタ（`合否選択肢` / `受験形態選択肢`）

A列に選択肢を縦に並べます（1行目はヘッダー、2行目以降が選択肢）。保存時のバリデーションでも許可リストとして使用されます。

**`合否選択肢` のB列（合否フラグ）**

| 列 | カラム名 | 型 | 備考 |
|:---:|:---|:---|:---|
| A | 合否（選択肢） | String | プルダウンの表示文字列。受験校DBのG列相当（`EXAM_DATA.GOUHI`）にこの文字列が保存される |
| B | 合否フラグ | String/Number | `1` = 合格 / `2` = 不合格。空欄・その他の値は集計対象外 |

- 一覧の合格数は、フラグが `1` の行の A列値を `Set`（`passResultSet`）にまとめ、受験校DBの合否がその `Set` に含まれる件数として算出されます（`getPassResultSet_()`）。
- フラグが `1` の行は複数あってもかまいません。比較は `String(値).trim() === '1'`（半角）で行います。
- `受験形態選択肢` は従来どおりA列のみです。

#### 校内DB用 (`KOUNAI_DB`)

`createData_()` が出力します。列: 学年 / クラス / 出席番号 / 氏名 / 大学コード / 大学学部学科名 / 試験形態 / 合否 / 進学

#### エラーログ (`ERROR_LOG`)

| 列 | カラム名 | 説明 |
|:---:|:---|:---|
| A | 日時 | エラー発生日時 |
| B | ユーザー | 発生ユーザーのメールアドレス |
| C | 種類 | エラーが発生した関数名 |
| D | メッセージ | エラーメッセージ |
| E | 詳細 | スタックトレース等 |

### 3.3 ER図

```mermaid
erDiagram
    STUDENTS ||--o{ JUKEN_DB : "メールアドレス"
    DAIGAKU ||--o{ JUKEN_DB : "大学コード"
    SEL_KEITAI ||--o{ JUKEN_DB : "受験形態"
    SEL_GOUHI ||--o{ JUKEN_DB : "合否"

    STUDENTS {
        string email PK
        int grade
        string class
        int number
        string name
        int regCount
    }

    JUKEN_DB {
        date timestamp
        string email FK
        boolean deleted
        string universityCode FK
        string universityName
        string result FK
        string examType FK
        boolean enrollment
    }

    DAIGAKU {
        string code PK
        string name
    }
```

---

## 4. サーバーサイド仕様

> **ファイル**: `main.js`

### 4.1 定数・ヘルパー関数

#### 列定義定数

| 定数 | 内容 |
|:---|:---|
| `EXAM_DATA` | `TIME_STAMP:0, MAIL_ADDR:1, DEL_FLAG:2, DAIGAKU_CODE:3, DAIGAKU_NAME:4, GOUHI:5, KEITAI:6, SHINGAKU:7` |
| `STUDENT_DATA` | `MAIL_ADDR:0, GRADE:1, CLASS:2, NUMBER:3, NAME:4, REG_COUNT:5`（`REG_COUNT` は列位置の定義のみで、アプリでは使用しない） |
| `TEACHER_DATA` | `MAIL_ADDR:0, NAME:1` |
| `GOUHI_DATA` | `RESULT:0, RESULT_FLAG:1`（`合否選択肢` の列位置） |
| `UNIVERSITY_DATA` | `CODE:0, NAME:1, DEADLINE_WEB:2, DEADLINE_WINDOW:3, DEADLINE_POST:4, DAY_EXAM:5, DAY_ANNOUNCE:6, DAY_PROCEDURE:7`（`大学データ` の列位置。`DATA_SHEETS.DAIGAKU.COLS` は `UNIVERSITY_HEADER.length`、`DAIGAKU_SEARCH.COLS` は `NAME + 1` から求める。`DATA_SHEETS` を先頭に置くため、getter で参照時に評価する） |
| `UNIVERSITY_HEADER` | `大学データ` の見出し行（`UNIVERSITY_DATA` の列順。クリア・インポート時に使用。列を増減するときは `UNIVERSITY_DATA` と同時に直す） |
| `UNIVERSITY_DATE_COLS` | 日付が入る列（`DAY_EXAM`、`DAY_ANNOUNCE`、`DAY_PROCEDURE`）。書式なしの値で数値になる日付を `Date` に戻す対象 |
| `BENESSE_DATA` | Benesse CSV の列位置（インポート用） |

`EXAM_DATA`、`STUDENT_DATA`、`UNIVERSITY_DATA` は `getInitialData()` でクライアントにも渡されます。

#### グローバル変数

| 変数 | 内容 |
|:---|:---|
| `RESULT_FLAG_VALUE` | 合否フラグの値。`{ PASS: '1', FAIL: '2' }`（現在、集計に使うのは `PASS` のみ） |
| `passResultSet` | 合格扱いの合否名の `Set`。初期値 `null`。`getPassResultSet_()` が初回に構築して保持する（**遅延初期化**） |

> [!NOTE]
> GAS ではグローバル変数が実行（リクエスト）ごとに再評価されます。トップレベルでシートを読むと `doGet` などの毎回の実行でも API を呼んでしまうため、集計が必要な関数の中で初めて構築しています。以前の固定文字列 `PASS_RESULT_LABEL`（`'合格'`）は廃止しました。

#### PDF出力用の定数

| 定数 | 値 | 内容 |
|:---|:---|:---|
| `PDF_ROWS_PER_PAGE` | `30` | テンプレートの1ページあたりの受験校行数（`A11:F40`） |
| `PDF_MAX_PAGES` | `5` | 1回で出力できる最大ページ数（= 150校）。超えるとエラー |
| `PDF_NUMBER_COL` | `null` | 2ページ目以降で番号を振り直す列番号（1始まり）。`null` のときは `findPdfNumberCol_()` で自動検出 |

#### ヘルパー関数

| 関数 | 説明 |
|:---|:---|
| `isTrue(val)` | Sheets API は真偽値も文字列で返すため、`String(val).toUpperCase() === 'TRUE'` で判定 |
| `getColLetter_(n)` | 列番号を列文字へ変換（`1→A`, `27→AA` など複数文字に対応） |
| `makeSheetApiRequest_(sheetDef)` | `DATA_SHEETS` の定義から `{ id, range }` を生成。`COLS>0` なら `'シート名'!A:X` |
| `createLapTimer_(label)` | 処理時間の計測用。`lap(工程名)` で前回からの経過ミリ秒を記録し、`report()` で `[label] 合計 …ms \| 工程=…ms \| …` の1行をログへ出力する。現在は `sendPdf` で使用 |
| `calculateBaseYear_(date)` | Benesse インポート用の基準年度。4月〜12月は当年、1月〜3月は前年 |
| `formatBenesseDate_(mmdd, baseYear)` | `MMDD` を `yyyy/M/d` へ変換。4〜12月は基準年、1〜3月は基準年+1。`"0000"` や4桁以外は空文字 |
| `convertIfDate_(data, format)` | Date 型の場合のみ指定書式の文字列へ変換（PDF の差し込み用） |
| `createSheetPDF_(ssName, ssID, sheetID, portrait)` | 指定シート（`gid`）を PDF 化して Blob を返す。HTTP が 200 以外のときは、ステータスと応答の一部を含むエラーを throw |
| `includeFile_(filename)` | HTML テンプレートからの部分ファイル取り込み |

---

### 4.2 エントリポイント・トリガー

#### `doGet(e)`

```javascript
function doGet(e) {
  const settings = getSettings_();
  const htmlTemplate = HtmlService.createTemplateFromFile('index');
  const html = htmlTemplate.evaluate();
  html.setTitle(settings.pageTitle);
  return html;
}
```

| 項目 | 内容 |
|:---|:---|
| **戻り値** | `HtmlOutput` |
| **タイトル** | 設定シートのページタイトル（キャッシュ経由） |
| **X-Frame-Options** | デフォルト設定（`ALLOWALL` の指定はコメントアウト） |

#### 管理者メニュー（`onOpen`）

メニュー名は「**管理者メニュー**」です。

| メニュー項目 | 関数 | 説明 |
|:---|:---|:---|
| 校内DB用データ生成 | `createData_` | 校内DB用シートを再生成 |
| 削除レコード完全削除 | `queryDeleteMarkedRows_` | 確認ダイアログ後に `deleteMarkedRows_` を実行 |
| Bennese大学データインポート | `importUniversityData_` | CSV選択ダイアログ（`dialog.html`）を表示。選択されたCSVは `importBenesseCsv` で取り込む |
| 大学データクリア | `clearUniversityData_` | 大学データを消去（ヘッダーのみ残す） |
| 全キャッシュ更新 | `warmUpAllCache_` | サーバーキャッシュを一括更新 |
| キャッシュ更新トリガー設定 | `setupTriggers_` | 下記トリガーを一括設定。旧名（末尾が `_` でない `onEdit` / `onChange` / `warmUpAllCache` / `deleteMarkedRows`）で登録済みのトリガーも削除する |

#### トリガー（`setupTriggers_`）

実行すると、既存の `onEdit_` / `onChange_` / `warmUpAllCache_` / `deleteMarkedRows_` のトリガーを削除した上で、以下を再作成します。

| ハンドラ | 種別 | 契機 | 役割 |
|:---|:---|:---|:---|
| `onEdit_` | インストーラブル | スプレッドシート編集時 | 対象シート編集時にキャッシュ更新 |
| `onChange_` | インストーラブル | スプレッドシート変更時 | 同上（構造変更も含む） |
| `warmUpAllCache_` | 時間主導 | **3時間ごと** | キャッシュの定期更新（TTL 6時間の切れ防止） |
| `deleteMarkedRows_` | 時間主導 | **3時間ごと** | 論理削除レコードの物理削除（確認なし） |

> [!IMPORTANT]
> `deleteMarkedRows_` は定期的に自動実行されるため、アプリ上で「削除」して送信したレコードは、最大3時間程度で `受験校DB` から物理的に消えます。

> [!NOTE]
> `onEdit_` / `onChange_` は先頭で `e.authMode !== ScriptApp.AuthMode.FULL` を判定し、単純トリガー（権限制限あり・Sheets API 使用不可）として呼ばれた場合は処理せず終了します。キャッシュ更新はインストーラブルトリガー経由でのみ動作します。

#### キャッシュ更新の判定（`checkAndUpdateCache_`）

```mermaid
flowchart TD
    A["onEdit_ / onChange_<br/>編集されたシート名"] --> B{"CACHE_TARGET_SHEETS<br/>に含まれる?"}
    B -->|Yes| C["warmUpCache_(シート名)"]
    B -->|No| D{"大学データ<br/>シート?"}
    C --> D
    D -->|Yes| E["incrementUniversitySerial_()"]
    D -->|No| F[終了]
    E --> F
```

| 項目 | 内容 |
|:---|:---|
| `CACHE_TARGET_SHEETS` | 設定 / 合否選択肢 / 受験形態選択肢 / 職員データ / 学籍データ |
| 失敗時 | `logErrorToSheet_` に記録して継続 |

#### `incrementUniversitySerial_()`

設定シート `B5`（大学データSig）を +1 し、`flush` 後に設定シートのキャッシュを更新して新しいシリアルを返します。クライアントはこの値を大学データのキャッシュキーに含めるため、**大学データの変更が全クライアントのキャッシュ無効化につながります**。呼び出し元は `checkAndUpdateCache_`（大学データ編集時）と `importUniversityData_`（インポート完了時）です。

---

### 4.3 初期化・マスタ取得

#### `getInitialData()`

クライアント起動時に必要なデータを一括取得し、JSON 文字列で返します。

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Server
    participant Cache as CacheService
    participant SS as Spreadsheet

    C->>S: getInitialData()
    S->>Cache: 各シートのキャッシュ確認
    alt 全てキャッシュヒット
        Cache-->>S: キャッシュデータ
    else 未キャッシュのシートあり
        S->>SS: Values.batchGet（未キャッシュ分のみ）
        SS-->>S: データ
        S->>Cache: 保存（6時間）
    end
    S->>S: ユーザー判定（生徒 → 教員 → ゲスト）
    S-->>C: JSON文字列
```

| 項目 | 内容 |
|:---|:---|
| **取得対象** | 受験形態選択肢 / 合否選択肢 / 学籍データ / 職員データ / 設定（`getBatchSheetDataWithCache_`） |
| **ロール判定** | 学籍データに存在 → `student`、なければ職員データに存在 → `teacher`、どちらにもなければ `''`（ゲスト）。**両方に登録されている場合は生徒が優先** |
| **エラー時** | `logErrorToSheet_` に記録し、`作成者に連絡してください。` を throw |

**レスポンスの主なフィールド:**

| フィールド | 内容 |
|:---|:---|
| `headerTitle` | ページタイトル |
| `inputEnable` | 生徒: 設定の入力許可 / 教員: 常に `true` / ゲスト: `false` |
| `myMailAddress`, `userRole` | ログインユーザー情報 |
| `studentStructure`, `examStructure`, `universityStructure` | `STUDENT_DATA` / `EXAM_DATA` / `UNIVERSITY_DATA`（ゲストは空） |
| `examMaxCount` | 最大登録件数 |
| `examTypeOptions`, `resultOptions` | 選択肢（ヘッダー行を除いた配列）。`resultOptions` は `合否選択肢` のA列のみで、フラグは送らない |
| `studentData` | 生徒ロール時: 自分の学籍データ **1行（1次元配列）** |
| `teacherData` | 教員ロール時: 自分の職員データ **1行（1次元配列）** |
| `studentsData`, `examData` | 常に空配列（別APIで取得） |
| `universityCodeSerial` | 大学データのシリアル番号 |

#### `getStudentsList()`

教員モード用。学籍データ全件を `getSheetDataApiWithCache_` で取得し、**ヘッダー行を除いた** 2次元配列を JSON 文字列で返します。`isTeacherUser_()` でなければ `権限がありません。教員アカウントでアクセスしてください。` を throw します。

#### `getUniversityDataList()`

大学検索用データを返します。

```mermaid
flowchart LR
    A["getSheetDataApi_<br/>DAIGAKU_SEARCH A:B"] --> B["ヘッダー除去 slice 1"]
    B --> C[JSON.stringify]
    C --> D[Utilities.gzip]
    D --> E[Base64エンコード]
    E --> F[文字列として返却]
```

| 項目 | 内容 |
|:---|:---|
| **戻り値** | gzip 圧縮した JSON（`[[コード, 名称], ...]`）の **Base64 文字列** |
| **サーバーキャッシュ** | 使用しない（毎回シートから取得。クライアントの Cache API で再取得を抑制） |
| **規模の目安** | 約6万件 / JSON 約2MB / gzip 後 約600KB |

---

### 4.4 受験データ操作

#### `getExamDataList(mailAddr)`

| パラメータ | 型 | 説明 |
|:---|:---|:---|
| `mailAddr` | `String` | 対象メールアドレス（省略時は実行ユーザー） |

| 項目 | 内容 |
|:---|:---|
| **取得方法** | `Sheets.Spreadsheets.Values.get` で `受験校DB!A1:H` を全件取得 |
| **フィルタ** | メールアドレス一致、かつ削除フラグが `TRUE` でない行 |
| **戻り値** | **ヘッダー行を含まない** 2次元配列の JSON 文字列（`DEL_FLAG` / `SHINGAKU` は文字列のまま） |
| **並び順** | シート上の行順 |
| **権限** | `isValidUser_(mailAddr)`（本人、または教員）でなければ `不正なアクセスです。他人の受験データは閲覧できません。` を throw |

#### `getSubmissionSummary()`

教員モード用。受験校DBを走査して、生徒ごとの集計を JSON 文字列で返します。

| 項目 | 内容 |
|:---|:---|
| **権限** | `isTeacherUser_` でなければ `権限がありません。` を throw（教員のみ実行可） |
| **取得方法** | `Sheets.Spreadsheets.Values.get` で `受験校DB` を全件取得（サーバーキャッシュは使わず、常に最新） |
| **除外** | ヘッダー行、削除フラグが `TRUE` の行、メールアドレスが空の行 |
| **戻り値** | `{ "メールアドレス": [受験校数, 合格数, "進学先名"], ... }`。受験データがない生徒はキー自体が存在しない（クライアントは `[0, 0, '']` として扱う） |
| **受験校数** | 対象行の件数 |
| **合格数** | 合否が `getPassResultSet_()` の `Set` に含まれる行の件数（`合否選択肢` B列のフラグが `1` の合否名） |
| **進学先** | 進学列が `TRUE` の行の大学名。複数ある場合は最後に走査した行 |
| **エラー処理** | `logErrorToSheet_` に記録。権限エラーはメッセージをそのまま、それ以外は汎用メッセージで throw |

---

#### `sendExamData(strJuken, mailAddr)`

受験データを保存します（旧 `saveExamDataList`）。

| パラメータ | 型 | 説明 |
|:---|:---|:---|
| `strJuken` | `String` | JSON 文字列（受験データ配列。削除指定の行を含む） |
| `mailAddr` | `String` | 対象メールアドレス（省略時は実行ユーザー） |

```mermaid
flowchart TD
    A[データ受信] --> B{"権限チェック<br/>isValidUser_"}
    B -->|NG| X[エラー]
    B -->|OK| B2{"入力期間チェック<br/>教員以外は入力許可 TRUE"}
    B2 -->|NG| X
    B2 -->|OK| B3["大学コードが空の行を除外"]
    B3 --> C{"バリデーション<br/>validateInputData_"}
    C -->|NG| X
    C -->|OK| D["ドキュメントロック取得<br/>tryLock 10秒"]
    D -->|失敗| X
    D -->|成功| E["STEP1 既存データ取得<br/>B2:D 走査 + batchGet"]
    E --> F["STEP2-3 差分計算<br/>更新 / 追加 / 論理削除"]
    F --> G["STEP4 batchUpdate + append"]
    G --> I["STEP5 最新データ取得"]
    I --> J[ロック解放して返却]
```

| STEP | 処理 |
|:---:|:---|
| 1 | `受験校DB!B2:D` を走査して対象ユーザーの行番号を特定し、その行だけを `batchGet`。大学コード別の Map（同一コードに複数行ありうる）を構築 |
| 2 | 入力行ごとに判定。**削除指定** → 既存行を全て論理削除 / **既存あり** → 先頭1件を更新（合否・受験形態・進学の変更、または削除済みからの復帰がある場合のみ）、2件目以降の重複行は論理削除 / **既存なし** → 新規追加 |
| 3 | 入力に含まれない既存の大学コードは、未削除のものを全て論理削除 |
| 4 | 更新は `Values.batchUpdate`、追加は `Values.append`（`USER_ENTERED`） |
| 5 | `getExamDataList(mailAddr)` の結果を返却 |

| 機能 | 説明 |
|:---|:---|
| **排他制御** | `LockService.getDocumentLock()` / 待機最大10秒。取得失敗時は「他のユーザーが編集中です…」 |
| **権限・入力期間** | `isValidUser_(mailAddr)` でなければ `保存権限がありません。不正なアクセスの可能性があります。`。教員以外は、`設定` の「入力許可」が `TRUE` でなければ `現在は入力期間外のため、データを保存できません。` |
| **大学コードが空の行** | 登録対象外。保存せず、件数上限の検証にも含めない（読み込み直後に除外） |
| **バリデーション** | 件数上限、合否・受験形態が選択肢マスタに存在するか（マスタはキャッシュ経由） |
| **削除方式** | 論理削除（行は残し、A〜C列に更新日時・メール・`TRUE` を書き込む） |
| **リトライ** | サーバー側にはなし。クライアントの `runGoogleScriptWithRetry` が担当 |
| **表示順** | 既存行はシート上の位置を維持。新規追加分は末尾に追加される |
| **エラー処理** | `logErrorToSheet_` に記録。権限エラー・ロック競合はメッセージをそのまま、それ以外は汎用メッセージで throw |

---

### 4.5 帳票・メール

#### `sendPdf(mailAddr)`

調査書交付願 PDF を生成し、**実行ユーザー自身のメールアドレス宛** に送信します。受験校DB・大学データは全件を読まず、対象の生徒の行と、受験校の大学コードの行だけを Sheets API で取得します（v2.5.3）。受験校が30校を超える場合は、30校ごとにテンプレートを複製して複数ページを作成し、**ページごとに別のPDF** として添付します。

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Server
    participant SS as Spreadsheet
    participant D as Drive
    participant M as Gmail

    C->>S: sendPdf(mailAddr)
    S->>S: isValidUser_ / 学籍データ取得
    S->>SS: 受験校DB（対象の生徒の行）・大学データ（受験校のコードの行）を Sheets API で取得
    S->>S: ページ数の算出
    S->>SS: 一時スプレッドシート作成
    loop ページ数分
        S->>SS: テンプレートシートをコピー（p1, p2, ...）
        S->>SS: fillPdfPage_（番号・日時・生徒情報・受験データを埋め込み）
    end
    S->>SS: flush（書き込みを確定）
    loop ページ数分
        S->>D: 指定シート（gid）をPDFエクスポート
        D-->>S: PDF Blob
    end
    S->>M: メール送信（PDFをページ数分添付）
    S->>D: 一時ファイルをゴミ箱へ
    S-->>C: 完了（戻り値なし）
```

| 項目 | 内容 |
|:---|:---|
| 権限 | `isValidUser_(mailAddr)`（本人、または教員）。他人のPDFは `不正なアクセスです。他人のPDFは発行できません。` |
| 生徒の確認 | 学籍データにメールアドレスがなければ `学籍データに対象のメールアドレスが登録されていません。`（画面にそのまま表示） |
| ページ数 | `ceil(受験校数 / PDF_ROWS_PER_PAGE)`（最小1）。`PDF_MAX_PAGES` を超えると `受験校数が上限（150校）を超えているため、調査書交付願を作成できません。`（画面にそのまま表示） |
| 日時 | 各シートの `P2` に `yyyy年MM月dd日 HH時mm分` |
| 生徒情報 | 各シートの `G4:P8` 内の `${学籍データのヘッダー名}` を生徒の値で置換（日付型は `yyyy/MM/dd`）。セルが数値・日付でも `String(value)` で処理する |
| 受験データの取得 | `getExamRowsByMailAddr_`: B列（メールアドレス）で該当行を特定し、その行だけを `batchGet`。論理削除の行は取得後に除外 |
| 大学データの取得 | `getUniversityRowsByCodes_`: A列（コード）で受験校の行を特定し、その行だけを `batchGet`。日付列は `Date` に戻す |
| 受験データ | 各シートの `A11:F40`（1ページ**30行**）に、そのページ分の コード / 大学名 / 受験形態 / 入試日 / 発表日 / 手続き締切 を出力 |
| 番号の振り直し | 2ページ目以降は、番号列を 31〜、61〜 に書き換える。番号列は `PDF_NUMBER_COL`、`null` のときは `findPdfNumberCol_()` が11〜40行目が 1〜30 の連番の列を自動検出する（受験データの書き込み**前**に実行） |
| PDF出力 | シートごとに `createSheetPDF_(ssName, ssID, gid, true)`。ページ数が2以上のときは `{一時ファイル名}_1.pdf`、`_2.pdf`… とする |
| 件名 | `{メール件名}-{生徒氏名}`（メール件名が空欄のときは `{ページタイトル}-{生徒氏名}`） |
| 本文 | 設定シートのメール本文 |
| 送信者名 | 設定シートの「メール送信者名」（空欄のときは `管理者`） |
| 後処理 | `finally` で一時ファイルを必ずゴミ箱へ移動 |
| エラー処理 | `logErrorToSheet_` に記録。「学籍データに対象…」「受験校数が上限…」のメッセージはそのまま、それ以外は汎用メッセージで throw |
| 計測ログ | `createLapTimer_` で各工程の所要時間を計測し、`finally` で1行のログ（`[sendPdf] 合計 …ms \| …`）を出力。成功・失敗にかかわらず出力される |

> [!NOTE]
> `gid` を指定せず、スプレッドシート全体を1つのPDFとして出力する方式は、実機で HTTP 400 エラーとなったため採用していません。シートごとに `gid` を指定して出力しています。
>
> 一時スプレッドシートの既定の空シートは、削除しません（`gid` を指定した出力には含まれないため）。書き込み（`SpreadsheetApp`）の後、PDF出力（`UrlFetchApp`）の前に `flush()` で確定する必要があります。

#### `fillPdfPage_(sheet, crrDate, studentData, pageExamData, universityRows, offset)`

PDFテンプレートの1シート（1ページ分）に、番号（2ページ目以降）・日時・生徒情報・受験データを書き込みます。`offset` はそのページの先頭が全体の何校目か（0始まり）、`universityRows` は受験校の大学コードに該当する行だけの配列です。

#### `findPdfNumberCol_(sheet)`

テンプレートの11〜40行目が 1〜30 の連番になっている列の列番号（1始まり）を、A〜Z列から探して返します。見つからなければ `0`（番号の振り直しは行わない）。

---

### 4.6 データアクセス・キャッシュ

| 関数 | 説明 |
|:---|:---|
| `getBatchSheetDataWithCache_(sheetDefs)` | 複数シートを一括取得。キャッシュ未命中のシートだけを `Values.batchGet` で取得して保存 |
| `getSheetDataApiWithCache_(sheetDef)` | 1シート取得（キャッシュ付き）。空データはキャッシュしない |
| `getSheetDataApi_(sheetDef)` | `Values.get` で取得。失敗時はログ記録のうえ **空配列を返す** |
| `getColumnValuesApi_(sheetName, colLetter)` | 指定シートの1列を、書式なしの値（`UNFORMATTED_VALUE`）で全行取得。空セルは `''` |
| `getRowsByNumbersApi_(sheetName, rowNumbers, lastColLetter, colCount)` | 指定した行番号（1始まり）の行を `Values.batchGet` でまとめて取得（40範囲ずつ分割）。末尾の空セルは API が省略するため、`colCount` まで補完する |
| `serialToDate_(serial, timeZone)` | 日付のシリアル値（1899-12-30 からの日数）を、スプレッドシートのタイムゾーンの0時の `Date` に変換。`getValues()` が返す日付セルと同じ値にするため |
| `getExamRowsByMailAddr_(mailAddr)` | 受験校DBのB列で該当行を特定し、その行だけを取得（論理削除の行を含む）。`{ rows, scanned }` を返す |
| `getUniversityRowsByCodes_(codes)` | 大学データのA列で、指定した大学コードの行（重複時は最初の行）だけを取得。日付列（`UNIVERSITY_DATE_COLS`: 入試日・発表日・手続き締切、F〜H列）の数値は `Date` に戻す。`{ rows, scanned }` を返す |
| `warmUpCache_(sheetName)` | 指定シートを再取得してキャッシュを強制更新。保存に失敗した場合は `エラーログ` にも記録 |
| `putCacheSafe_(cache, key, data, ttlSec)` | `cache.put` を `try-catch` で保護して保存（既定6時間）。失敗時は `console.warn` を出し、古い値が残らないよう該当キーを `remove` して `false` を返す |
| `warmUpAllCache_()` | 設定 / 職員 / 学籍 / 合否選択肢 / 受験形態選択肢 を一括更新 |

#### サーバーキャッシュ仕様

| 項目 | 内容 |
|:---|:---|
| 保存先 | `CacheService.getScriptCache()` |
| キー | シート名（例: `学籍データ`） |
| 有効期限 | 21600秒（6時間） |
| 更新契機 | 対象シート編集（`onEdit_` / `onChange_`）、3時間ごとの `warmUpAllCache_`、管理者メニュー |
| 列の切り詰め | `COLS > 0` かつキャッシュの列数が `COLS` を超える場合、先頭 `COLS` 列に切り詰めて返す |
| 対象外 | 大学データ（サイズが大きいためクライアント側 Cache API で管理）、受験校DB（リアルタイム性が必要） |

> [!NOTE]
> `CacheService` は1キーあたり約100KBが上限です。保存はすべて `putCacheSafe_` 経由で行い、容量超過などで失敗しても処理は継続します（キャッシュを使わず、毎回シートから取得）。

#### 設定・権限関連

| 関数 | 説明 |
|:---|:---|
| `getSettings_()` | 設定シートを `{ pageTitle, inputMax, inputEnable, daigakuSerial, mailSenderName, mailTitle, mailMessage }` に変換（2〜8行目を行位置で読む） |
| `getPassResultSet_()` | `合否選択肢` のB列フラグが `1` の行のA列値を `Set` で返す。初回のみ `getSheetDataApiWithCache_(DATA_SHEETS.SEL_GOUHI)` から構築し、`passResultSet` に保持。空の合否名は除外 |
| `isTeacherUser_(mailAddr)` | 職員データに登録された教員なら `true`。引数を省略した場合は実行ユーザー（`Session.getActiveUser().getEmail()`）で判定 |
| `isValidUser_(targetMailAddr)` | 実行ユーザー本人、または職員データに登録された教員なら `true` |
| `validateInputData_(data)` | 配列形式・件数上限・合否/受験形態の選択肢を検証 |

---

### 4.7 管理・メンテナンス

| 関数 | 説明 |
|:---|:---|
| `createData_()` | 受験校DB（削除除外）・学籍データ・大学データを結合し、`校内DB用` シートへ出力 |
| `queryDeleteMarkedRows_()` | 確認ダイアログ → `deleteMarkedRows_()` |
| `deleteMarkedRows_()` | ドキュメントロック（最大120秒待機）を取得し、削除フラグ `TRUE` の行を除いて受験校DBを書き直す。書き込みを `flush()` で確定してからロックを解放する。メニューと3時間ごとのトリガーから実行 |
| `clearUniversityData_()` | 大学データを消去しヘッダーのみ再作成 |
| `importUniversityData_()` | CSV選択ダイアログ（`dialog.html`、440×240）をモーダルで表示 |
| `importBenesseCsv(csvText)` | **公開関数**（ダイアログから呼ぶ）。CSV文字列を解析して大学データへ取り込み、取り込んだ件数を返す |

#### Benesse インポート（`dialog.html` → `importBenesseCsv`）

| 項目 | 内容 |
|:---|:---|
| ファイルの読み込み | ダイアログ（ブラウザ）が `arrayBuffer` で読み込み、文字コードを判定してテキスト化する。UTF-16 LE/BE（BOM）→ UTF-8（厳密）→ それ以外は Shift_JIS |
| CSVの解析 | BOM を除去。先頭の非空行で、タブとカンマの多いほうを区切り文字とし、`Utilities.parseCsv` で解析。各セルの前後の空白と、先頭の `'` を除去し、空行を除外 |
| ヘッダー行の検出 | 先頭5行から、`BENESSE_DATA.CODE_DAIGAKU` / `CODE_GAKUBU` の列が `大学コード` / `学部コード` の行を探す（NFKC 正規化のため、半角カナ `大学ｺｰﾄﾞ` / `学部ｺｰﾄﾞ` も一致）。なければ、先頭行の内容を示すエラー |
| 大学コード | 大学・学部・学科・日程・方式の5コード（前後の空白を除去）を連結 |
| 大学名 | `大学[・学部][・学科][[日程]方式]` 形式に組み立て |
| 日付列 | 入試日の列ヘッダーが `入試日` の場合のみ取り込み。`formatBenesseDate_` で年を補完 |
| 既存データ | 同一コードは上書き、新規コードは追加（CSV内の重複コードも `Map` で上書き） → コード順にソートして全件書き直し |
| 書式 | 大学コード列を書式なしテキスト（`@`）に設定してから書き込む（先頭の `0` を保持） |
| 完了時 | `incrementUniversitySerial_()` でシリアルを更新（クライアントキャッシュを無効化）。取り込んだ件数を返す |
| エラー処理 | `logErrorToSheet_('importBenesseCsv', ...)` に記録し、メッセージをダイアログへ返す |

---

### 4.8 エラーログ

#### `logErrorToSheet_(type, message, detail)`

```javascript
function logErrorToSheet_(type, message, detail) {
  const lock = LockService.getScriptLock();
  let hasLock = false;
  try {
    lock.waitLock(5000);
    hasLock = true;
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sheet = ss.getSheetByName(DATA_SHEETS.ERROR_LOG.SHEET);
    if (!sheet) {
      sheet = ss.insertSheet(DATA_SHEETS.ERROR_LOG.SHEET);
      sheet.appendRow(['日時', 'ユーザー', '種類', 'メッセージ', '詳細（スタックトレース等）']);
      sheet.setFrozenRows(1);
    }
    sheet.appendRow([new Date(), Session.getActiveUser().getEmail(), type, message, detail]);
  } catch (e) {
    console.error('Failed to log error to sheet: ' + e.toString());
  } finally {
    if (hasLock) lock.releaseLock();
  }
}
```

| 機能 | 説明 |
|:---|:---|
| 自動シート作成 | `エラーログ` シートがなければ作成（1行目固定） |
| 排他制御 | `LockService.getScriptLock()`（最大5秒待機） |
| 堅牢性 | ログ記録自体が失敗しても元の処理は継続（`console.error` のみ） |
| 記録対象 | 主要関数の `catch` 節（`getInitialData` / `getStudentsList` / `getUniversityDataList` / `getExamDataList` / `sendExamData` / `sendPdf` / `getBatchSheetDataWithCache_` / `getSheetDataApi_` / `deleteMarkedRows_` / キャッシュ更新系） |

> [!NOTE]
> `sendExamData` の権限チェック・入力期間チェック・バリデーションは `try` の外で実行されるため、これらのエラーはログに記録されません。

---

## 5. クライアントサイド仕様

> **ファイル**: `script.html`（画面構造は `index.html` / `css.html`）

### 5.1 グローバル変数

| 変数 | 内容 |
|:---|:---|
| `arrDef` | `STUDENT_DATA` / `EXAM_DATA` / `UNIVERSITY_DATA`（検索用の `CODE`・`NAME`）の列定義（`getInitialData` で受領） |
| `config` | `myMailAddress`, `userRole`, `inputEnable`, `studentMailAddress`, `examMaxInputCount`, `examTypeOptions`, `resultOptions`, `teacherData`, `allStudentsData`, `currentStudentData`, `examDataList`, `universityCodeList`, `universityCodeSerial`, `submissionSummary`（`getSubmissionSummary` の戻り値。メール → `[受験校数, 合格数, 進学先名]`） |
| `dom` | ID を持つ要素のキャッシュ（`cacheDomElements` が `querySelectorAll('[id]')` で自動登録） |
| `status` | `isItemChanged`（未保存の変更）, `isDeleted`, `isUniversityCodeLoading` |
| `universityMap` | `Map<大学コード, 大学名>` |
| `selectedProceedRadioId` | 選択中の進学ラジオボタンID |
| `UNIVERSITY_DATA_CACHE` | 大学データ Cache API の設定（名前・キー関数・有効期間） |

入力テーブルの各行は、動的に次の ID を持ちます（N は行番号 1〜）: `universityCodeN` / `universityNameN` / `proceedN` / `searchButtonN` / `deleteButtonN` / `examTypeN` / `resultN`。これらも `dom` に登録されます。

---

### 5.2 初期化フロー

```mermaid
flowchart TD
    A["pageLoaded<br/>DOMキャッシュ・選択/入力/ボタン領域を非表示"] --> B[getInitialData]
    B --> C[onInitialDataReceived]
    C --> D["getUniversityDataList を並行開始"]
    C --> E{userRole}
    E -->|teacher| F["getStudentsList"]
    F --> F2["showSelector<br/>クラス選択を表示"]
    F2 --> F3["handleClassSelect<br/>getSubmissionSummary → 提出状況一覧"]
    F3 --> F4["確認/修正ボタン<br/>getExamDataList → 入力画面"]
    E -->|student| G{inputEnable}
    G -->|false| H[入力禁止ダイアログ]
    G -->|true| I["setInputTable 空テーブル表示"]
    I --> I2["getExamDataList"]
    I2 --> I3["setInputTable データ反映"]
    E -->|その他| J[警告ダイアログ]
```

| ロール | 画面の挙動 |
|:---|:---|
| 生徒 | 自分の氏名を表示し、入力テーブルをすぐ表示（空のまま先に描画 → データ取得後に再描画）。ボタン領域は全幅（`button-area-space-between`） |
| 教員 | `【教員モード】氏名` を表示。クラスを選択すると提出状況一覧を表示し、「確認/修正」ボタンで該当生徒のデータを取得して入力画面に切り替える。受験校数0の生徒は氏名を青表示。操作ボタン領域は入力画面でのみ表示 |
| ゲスト | 「入力が許可されていません」の警告 |

---

### 5.3 UI操作

#### 画面構成（`index.html`）

| 領域 | 内容 |
|:---|:---|
| ヘッダー（sticky） | タイトル / ユーザー名・ステータス・選択中の生徒（`selectedStudentInfo`: 「○年 ○組 ○番 氏名 ○○」、教員のみ）・対象生徒名 / コントロール行（クラス選択 + 「調査書発行願」「送信」ボタン） |
| `submissionSection` | 提出状況一覧（教員のみ）。`renderSubmissionTable()` が `submissionTableContainer` に表を生成 |
| `inputSection` | 入力テーブル（`examRowTemplate` から行を複製して生成） |
| `searchBackground` | 大学検索画面（入力画面と排他的に表示） |
| ダイアログ | `progressDialog`（処理中）、`confirmDialog`（確認・エラー、`confirmAsync` で Promise 化。メッセージは `\n` で改行でき、HTMLとしては解釈されない） |

> [!NOTE]
> 操作ボタンはヘッダー内の1組のみです（旧版にあった画面下部の重複ボタンは廃止）。

> [!NOTE]
> **画面メッセージの改行**: `setDialogSpinner`（処理中ダイアログ）、`setStatusMessage`（ステータス欄）、`confirmAsync`（確認・エラーダイアログ）は、メッセージ中の `\n` で改行できます。`appendTextWithBreaks(parent, text)` が、テキストを `\n` で分割し、テキストノードと `<br>` 要素として追加します。いずれも `innerHTML` は使わないため、メッセージ中のHTMLは解釈されません（`<br>` と書いても、そのまま文字として表示されます）。

#### `setInputTable()`

`examMaxInputCount` 行分のテーブルを生成します。行は `<template id="examRowTemplate">` を複製し、受験形態・合否の `<select>` を動的に作成します。大学データ読込済みであれば検索ボタンを有効化します。

| 列 | 内容 |
|:---|:---|
| No | 志望校番号 |
| 大学コード | 直接入力 + 検索ボタン（大学データ読込完了まで無効） |
| 学校名等 | コードから自動表示 |
| 試験形態 / 合否 | 選択肢マスタのプルダウン |
| 進学 | ラジオボタン（同名のため1つのみ選択可。選択中の再クリックで解除） |
| 削除 | 削除 ⇄ 戻す のトグル |

#### 入力時の挙動

| 処理 | 内容 |
|:---|:---|
| `setItemChanged()` | 変更フラグを立て、送信ボタン有効化・発行願ボタン無効化・「変更有→」表示・`beforeunload` 警告を設定 |
| `setUniversityName()` | 他の行との **重複チェック**、`universityMap` での **存在チェック**。不正なら赤字メッセージを出してコードをクリア |
| `clearRow(i)` | 確認後、その行の入力部品を無効化＋取り消し線（`examType` の `disabled` 状態で削除中か判定）。送信時にこの状態が `DEL_FLAG` になる |
| 教員の生徒切替 | 未保存の変更がある場合は確認ダイアログ |

#### 教員モード固有

| 関数 | 説明 |
|:---|:---|
| `showSelector()` / `createClassSelector()` | クラス一覧（ソート済み）のプルダウンを生成。操作ボタン領域は非表示 |
| `handleClassSelect()` | クラス選択時の処理。未保存の変更があれば確認し、入力画面を閉じて `loadSubmissionSummary()` → `renderSubmissionTable()` を実行 |
| `loadSubmissionSummary()` | `getSubmissionSummary` を `runGoogleScriptWithRetry` で呼び、`config.submissionSummary` に保存。成功時 `true` |
| `renderSubmissionTable()` | 選択クラスの生徒を出席番号順に並べ、`出席番号 / 氏名 / 受験校数 / 合格数 / 進学先 / 操作` の表を生成。受験校数0の氏名セルに `is-empty` を付与。700px以下は `data-label` によるカード表示 |
| `openStudentFromList(mailAddr)` | 「確認/修正」ボタンから呼ばれ、対象生徒を `currentStudentData` / `studentMailAddress` に設定して `getExamDataList()` を実行（取得後に `onExamDataReceived` が入力画面へ切替） |
| `setSelectedStudentInfo(student)` | 教員モードのとき、ヘッダーに「○年 ○組 ○番 氏名 ○○」を表示（空を渡すと非表示） |
| `handleSendOrBackButtonClick()` | 教員で未変更なら `backToSubmissionList()`、それ以外は `sendExamDataWithRetry()` |
| `backToSubmissionList()` | 入力画面・操作ボタン領域を閉じ、`loadSubmissionSummary()` で再集計して一覧を再表示 |

---

### 5.4 大学検索機能

#### 検索動作

| 項目 | 内容 |
|:---|:---|
| データ | 起動時に全件（約6万件）をメモリに保持し、クライアント側で絞り込み |
| 検索語 | 全角スペースを半角に変換し、スペース区切りの **AND 検索**（コードまたは名称に部分一致） |
| デバウンス | 入力後 800ms 待機してから実行 |
| ページング | 50件ずつ（＜ ＞ ボタン） |
| 画面切替 | 検索画面と入力画面を排他表示し、双方のスクロール位置を保存・復元 |
| 入力欄 | プレースホルダ「例：東京外 英語（空白でAND検索）」を表示 |

#### 大学データの取得とキャッシュ

```mermaid
flowchart TD
    A[getUniversityDataList] --> B{"Cache API に有効なキャッシュ?<br/>シリアル一致 かつ 24時間以内"}
    B -->|Yes| C["Base64 → Uint8Array → gunzip → JSON"]
    B -->|No| D[サーバーから Base64 取得]
    D --> E["Cache API に保存<br/>古いシリアルのキャッシュを削除"]
    E --> C
    C --> F["universityCodeList / universityMap 構築"]
    F --> G[検索ボタン有効化]
```

| 項目 | 内容 |
|:---|:---|
| キャッシュ名 | `university-data-v1` |
| キャッシュキー | `/university-data?serial=${universityCodeSerial}` |
| 保存形式 | サーバーから受け取った Base64 文字列（`Response` として保存） |
| 有効期限 | 24時間（`X-Cache-Timestamp` ヘッダーで判定。期限切れは削除） |
| 無効化 | 大学データ更新で設定シートのシリアルが変わると、キーが変わり自動的に再取得。`cleanupOldCaches` が旧シリアルの項目を削除 |
| 解凍 | `base64ToUint8ArrayAsync`（`atob`）→ `decompressGzipAsync`（`DecompressionStream('gzip')`） |
| 失敗時 | キャッシュを削除し、エラーダイアログを表示 |
| 手動クリア | なし（以前あった未使用の `clearUniversityDataCache()` は削除。シリアルが変わると自動で入れ替わる） |

---

### 5.5 データ送信

#### 通信ヘルパー

| 関数 | 説明 |
|:---|:---|
| `runGoogleScript(funcName, args)` | `google.script.run` を Promise 化 |
| `runGoogleScriptWithRetry(funcName, args, options)` | 失敗時に **Exponential Backoff** で自動再試行 |

| オプション | 既定値 | 説明 |
|:---|:---:|:---|
| `maxRetries` | 3 | 最大リトライ回数 |
| `initialDelay` | 2000ms | 初回待機（以降 ×`factor`: 2秒 → 4秒 → 8秒） |
| `factor` | 2 | 待機時間の増加係数 |
| ジッター | ±20% | 同時リトライの衝突を避けるランダム揺らぎ |
| `showToast` | `true` | 再試行中は「混雑しています…」をステータス表示に出す |

> [!NOTE]
> 権限エラーなどを含め、失敗は一律で再試行対象です。

#### `sendExamDataWithRetry()`

```mermaid
flowchart TD
    A[送信ボタンクリック] --> B{変更あり?}
    B -->|No| C[処理終了]
    B -->|Yes| D[確認ダイアログ]
    D -->|いいえ| C
    D -->|はい| E["ローディング表示<br/>送信ボタン無効化"]
    E --> F["collectExamData<br/>フォーム値を収集"]
    F --> G["runGoogleScriptWithRetry<br/>sendExamData"]
    G --> H{成功?}
    H -->|Yes| I["onExamDataSent<br/>最新データで再描画"]
    H -->|No| J["handleSendError<br/>エラーダイアログ"]
```

| 関数 | 役割 |
|:---|:---|
| `confirmDataSave()` | 確認ダイアログ（`beforeunload` 警告を解除） |
| `initializeSendUI()` | スピナー表示・送信ボタン無効化・発行願ボタン有効化 |
| `collectExamData()` / `createExamDataRow()` | 入力行を配列化。コード未入力の行は除外、削除中の行は `DEL_FLAG=true` |
| `onExamDataSent()` | 返却された最新データで再描画。**教員モード**では選択中の生徒表示を維持したまま **入力画面に留まる**（ボタンは「戻る」）。一覧へは `backToSubmissionList()` で戻る |
| `handleSendError()` | スピナーを閉じてエラーダイアログ |

---

### 5.6 調査書発行願

`requestReport()` が確認ダイアログ（送信先として `myMailAddress` を表示）→ スピナー → `sendPdf(studentMailAddress)` を実行し、完了時にスピナーを閉じます。

---

### 5.7 スタイル（`css.html`）

| 項目 | 内容 |
|:---|:---|
| デザイン変数 | `--color-*` / `--space-*` / `--radius-*` などの CSS 変数 |
| ダークモード | `@media (prefers-color-scheme: dark)` で変数と入力部品の配色を切替。表の縞模様（`--color-stripe`）とスピナーの軌跡（`--color-spinner-track`）も変数化し、ダークモードで見える値に切り替える |
| レスポンシブ | 701〜900px: 行をグリッド配置（全セルの `grid-column` を明示） / 700px以下: カード型表示（`td::before` に `data-label`）。ヘッダー行は非表示 |
| カードのラベル | `data-label` は右揃え（`text-align: right`）で幅を揃える。全角スペースによる幅調整は使わない |
| ダイアログ | `dialog[open]` の `max-width` は `90vw`（画面幅を超えない） |
| 追加クラス | `.control-container` / `.student-selector` / `.button-area-space-between` / `.selected-student-info`（選択中の生徒表示） / `.submission-table` / `.submission-table .is-empty`（受験校数0の氏名の青色） / `option.is-empty` / `.is-hidden` |
| ボタン領域 | `.button-area` 内のボタンは高さを揃える（`min-height: 28px`、`inline-flex`） |

---

## 6. セキュリティと権限

### 認証・認可

| 項目 | 内容 |
|:---|:---|
| **認証** | Google OAuth 2.0（ウェブアプリは「アクセスしているユーザーとして実行」） |
| **ユーザー識別** | `Session.getActiveUser().getEmail()` |
| **権限チェック（サーバー側）** | `getStudentsList` / `getSubmissionSummary`: 教員のみ ／ `getExamDataList` / `sendExamData` / `sendPdf`: `isValidUser_()`（本人、または職員データ登録済みの教員） |
| **入力期間チェック（サーバー側）** | `sendExamData` で、教員以外は `設定` の「入力許可」が `TRUE` でなければ保存を拒否 |
| **入力値の検証** | `validateInputData_()`（件数・選択肢）。クライアント側でも重複・存在チェック |

### アクセス制御マトリクス

| 操作 | 生徒 | 教員 | ゲスト |
|:---|:---:|:---:|:---:|
| 自分のデータ閲覧 | ✅ | ✅ | ❌ |
| 自分のデータ編集 | ✅（入力許可 `TRUE` の間） | ✅ | ❌ |
| 他生徒のデータ閲覧 | ❌ | ✅ | ❌ |
| 他生徒のデータ編集 | ❌ | ✅（入力許可の設定に関係なく可） | ❌ |
| PDF発行 | ✅ | ✅ | ❌ |

---

## 7. API リファレンス

### クライアント → サーバー（`google.script.run`）

| 関数名 | 引数 | 戻り値 | 説明 |
|:---|:---|:---|:---|
| `getInitialData()` | なし | `String`（JSON オブジェクト） | 初期データ取得 |
| `getStudentsList()` | なし | `String`（JSON 2次元配列） | 生徒一覧（ヘッダー除外）。教員のみ |
| `getSubmissionSummary()` | なし | `String`（JSON オブジェクト） | 教員のみ。生徒ごとの `[受験校数, 合格数, 進学先名]`（キーはメールアドレス） |
| `getUniversityDataList()` | なし | `String`（Base64） | gzip 圧縮した大学データ `[[コード,名称],...]` |
| `getExamDataList(mailAddr)` | `String`（省略可） | `String`（JSON 2次元配列） | 受験データ（ヘッダー除外・削除除外）。本人または教員のみ |
| `sendExamData(strJuken, mailAddr)` | `String`, `String` | `String`（JSON 2次元配列） | 受験データ保存。保存後の最新データを返却 |
| `sendPdf(mailAddr)` | `String`（省略可） | なし | 調査書発行願を自分宛に送信（31校以上は30校ごとに別のPDFを添付）。本人または教員のみ |

### レスポンス・エラー形式

成功時は上表の **JSON 文字列** をそのまま返します（`{ success: ... }` のようなラッパーはありません）。失敗時はサーバーが `Error` を throw し、クライアントの `withFailureHandler` が `error.message` を受け取ります。

| 状況 | メッセージ |
|:---|:---|
| 一般的な失敗 | `作成者に連絡してください。` |
| 権限なし | `保存権限がありません。不正なアクセスの可能性があります。`（`sendExamData`） / `不正なアクセスです。他人の受験データは閲覧できません。`（`getExamDataList`） / `不正なアクセスです。他人のPDFは発行できません。`（`sendPdf`） / `権限がありません。教員アカウントでアクセスしてください。`（`getStudentsList`） / `権限がありません。`（`getSubmissionSummary`） |
| 入力期間外 | `現在は入力期間外のため、データを保存できません。`（教員以外で入力許可が `FALSE`） |
| PDF作成 | `学籍データに対象のメールアドレスが登録されていません。` / `受験校数が上限（150校）を超えているため、調査書交付願を作成できません。` |
| ロック競合 | `他のユーザーが編集中です。少し待ってから再度お試しください。` |
| 保存失敗 | `データの保存に失敗しました。時間をおいて再度お試しください。` |
| 検証エラー | `登録可能件数(N件)を超えています。` / `No.N の合否選択肢「…」は不正です。` / `No.N の受験形態「…」は不正です。` / `データ形式が不正です。` |

---

## 8. 既知の制約・留意事項

| 項目 | 内容 |
|:---|:---|
| 入力許可の検証 | クライアント側に加え、サーバー側の `sendExamData` でも検証する（教員は入力許可に関係なく保存できる） |
| 公開される関数 | 末尾が `_` の関数は非公開で、`google.script.run` から呼べない。公開しているのは、クライアントが呼ぶ7つの関数、ダイアログから呼ぶ `importBenesseCsv`、入口の `doGet` / `onOpen` |
| `importBenesseCsv` の権限 | 公開関数だが、サーバー側の権限チェックを行っていない（管理者メニューのダイアログから使う想定） |
| Benesseインポートの所要時間 | 数万行のCSVで3〜5分（ダイアログに表示）。Apps Script の実行時間の上限（6分）に近いため、CSVが大きくなると、時間切れになるおそれがある |
| PDFのページ数 | 1ページ30行（`A11:F40`）。31校以上はテンプレートを複製して複数ページになり、ページごとに別のPDFとして添付される。上限は `PDF_MAX_PAGES`（5ページ = 150校）で、最大登録件数もこの範囲に収める |
| PDF発行の所要時間 | 1ページで6〜7秒程度（実測の一例）。受験校DBのB列（メールアドレス）と大学データのA列（コード、約3万行）は、毎回その1列を読み込む。各工程の時間は `[sendPdf]` のログで確認できる |
| PDFの一括出力 | `gid` を指定しないスプレッドシート全体の出力は HTTP 400 となるため使えない。シートごとに出力する |
| キャッシュ容量 | `CacheService` は1キー約100KBが上限（学籍データで約700〜1,000人が目安）。超えた場合はキャッシュを使わず毎回シートから取得する（動作は継続・表示は遅くなる） |
| 論理削除の自動物理削除 | 3時間ごとのトリガーで削除フラグ付き行が物理削除されるため、誤削除の復元は削除後ごく短時間に限られる |
| 合否フラグの前提 | 合格数は `合否選択肢` B列のフラグ `1`（半角）の合否名と、受験校DBに保存済みの合否の **文字列一致** で数える。A列の文字列を後から書き換えると、過去の保存データと一致せず集計されなくなる |
| 合否フラグのキャッシュ | `合否選択肢` はサーバーキャッシュ対象。B列の変更後は、編集トリガーまたは「全キャッシュ更新」で反映される |
| 提出状況の集計 | 一覧を開くたびに `受験校DB` 全件を読み込んで集計する（キャッシュなし）。データ量が非常に多い場合は表示まで時間がかかる |
| 非対応ブラウザ | `DecompressionStream` 非対応ブラウザでは大学データを読み込めない |

---

<div align="center">

📚 **関連ドキュメント**

[README](./README.md) ｜ [変更履歴](./VERSION_CHANGES.md) ｜ [教員マニュアル](./TEACHER_MANUAL.md)

</div>
