# バージョン変更履歴 (VERSION_CHANGES.md)

## Ver 2.6.0 (2026年12月16日)

### 主な変更点

#### 1. Benesse大学データのCSV直接インポート
- **従来の手順**: CSVを UTF-8 に変換 → 新しいシートに貼り付け → そのシートを開いた状態でメニューを実行
- **新しい手順**: 管理者メニュー「Bennese大学データインポート」を実行 → ダイアログ（`dialog.html`）で **CSVファイルを選択** → 「インポート」。文字コードの変換や、シートへの貼り付けは不要です。
- **ダイアログ（`dialog.html`、新規）**:
  - ブラウザがファイルを読み込み、文字コードを自動判定します（UTF-16 の BOM → UTF-8 → それ以外は Shift_JIS の順）。
  - 読み込んだテキストを、サーバーの `importBenesseCsv(csvText)` に渡します。処理中は「インポート処理中...（3~5分かかります）」と表示します。
  - 完了時は「インポートが完了しました。（N件）」、失敗時は赤枠でエラー内容を表示します。
- **サーバーサイド（`main.js`）**:
  - `importUniversityData_()`: 確認ダイアログと、表示中のシートの読み取りをやめ、CSV選択ダイアログ（`dialog.html`）を表示するだけに変更しました。
  - `importBenesseCsv(csvText)`（新規）: CSV文字列を解析して、大学データへ取り込みます。ダイアログから呼ぶため、**公開関数**（末尾に `_` を付けない）です。取り込んだ件数を返し、失敗時は `logErrorToSheet_` に記録します。
  - CSVの解析: BOM を除去し、区切り文字（カンマ / タブ）を自動判定して、`Utilities.parseCsv` で解析します。各セルの前後の空白と、先頭の `'` を取り除き、空行は除外します。
  - ヘッダー行の検出: 先頭5行から、「大学コード」「学部コード」の列を持つ行を探します（NFKC 正規化で、半角カナ「大学ｺｰﾄﾞ」「学部ｺｰﾄﾞ」も一致）。見つからないときは、先頭行の内容を示すエラーにします。
  - 取り込み: コードの前後の空白を除去し、CSV内で同じコードが重複しても、上書きされるようにしました。大学コードの列を、書式なしテキストに設定してから書き込みます（先頭の `0` が消えないように）。

#### 2. その他
- `clearUniversityData_`: 完了ダイアログに `ui.ButtonSet.OK` を明示しました。
- `script.html` / `css.html` / `index.html`: 変更なし

#### 3. 留意点
- `importBenesseCsv` は公開関数のため、サーバー側の権限チェックを行っていません（管理者メニューのダイアログから使う想定です）。

#### 4. 更新時の作業
1. `main.js` を置き換える。
2. **`dialog.html` を、Apps Script のプロジェクトに HTML ファイルとして追加する**（ファイル名は `dialog`。`main.js` の `HtmlService.createHtmlOutputFromFile('dialog')` が読み込みます）。
3. 管理者メニューの「Bennese大学データインポート」で、CSVを選択するダイアログが開き、インポートできることを確認する。

#### 5. 変更されたファイル
- `main.js`: 上記のサーバーサイド変更、バージョン表記を 2.6.0 に更新
- `dialog.html`: 新規

---

## Ver 2.5.4 (2026年12月)

### 主な変更点

#### 1. サーバー関数の公開範囲の整理（クライアントから呼べる関数を限定）
- **背景**: Apps Script では、名前の末尾が `_` の関数は非公開となり、クライアントから `google.script.run` で呼び出せません。従来は、内部処理の関数（キャッシュ更新、削除処理、管理者メニューの処理、シート書き込みのヘルパーなど）も、ログインしていれば、ブラウザからサーバーの関数を直接実行できる状態でした。
- **変更**: 内部処理の関数の名前の末尾に `_` を付けて、非公開にしました。
  - 公開のままにしたもの
    - クライアントから呼ぶ関数: `getInitialData` / `getStudentsList` / `getExamDataList` / `getUniversityDataList` / `getSubmissionSummary` / `sendExamData` / `sendPdf`
    - 入口: `doGet`、`onOpen`（単純トリガーのため、名前を変えられない）
  - 名前を変えたもの（末尾に `_` を追加）:
    `calculateBaseYear_` / `checkAndUpdateCache_` / `clearUniversityData_` / `convertIfDate_` / `createData_` / `createLapTimer_` / `createSheetPDF_` / `deleteMarkedRows_` / `fillPdfPage_` / `findPdfNumberCol_` / `formatBenesseDate_` / `getBatchSheetDataWithCache_` / `getColLetter_` / `getColumnValuesApi_` / `getExamRowsByMailAddr_` / `getPassResultSet_` / `getRowsByNumbersApi_` / `getSettings_` / `getSheetDataApiWithCache_` / `getSheetDataApi_` / `getUniversityRowsByCodes_` / `importUniversityData_` / `incrementUniversitySerial_` / `isTeacherUser_` / `isValidUser_` / `logErrorToSheet_` / `makeSheetApiRequest_` / `onChange_` / `onEdit_` / `putCacheSafe_` / `queryDeleteMarkedRows_` / `serialToDate_` / `setupTriggers_` / `validateInputData_` / `warmUpAllCache_` / `warmUpCache_`
  - `include` は `includeFile_` に変更しました。`index.html` の `<?!= includeFile_('css.html'); ?>` と `<?!= includeFile_('script.html'); ?>` も合わせて変更しています（HTMLテンプレートの処理は、サーバー側で実行されるため、非公開の関数でも呼べます）。
  - 管理者メニューの項目と、インストール型トリガー（`onEdit_` / `onChange_` / `warmUpAllCache_` / `deleteMarkedRows_`）のハンドラ名も、新しい名前に変わっています。

#### 2. トリガー設定の見直し
- **旧名のトリガーも削除**: `setupTriggers_` が、新しい名前に加えて、v2.5.3 以前の名前（`onEdit` / `onChange` / `warmUpAllCache` / `deleteMarkedRows`）で登録済みのトリガーも削除します。関数名が変わったため、旧名のトリガーは「関数が見つかりません」で失敗し、エラー通知が届き続けるためです。
- 設定完了のメッセージの関数名を、新しい名前に更新しました。

#### 3. 調査書交付願メールの件名
- **件名の元を変更**: 件名を `ページタイトル-氏名` から、設定シート7行目の「メール件名」を使った `メール件名-氏名` に変更しました。「メール件名」が空欄のときは、これまでどおり `ページタイトル-氏名` になります。
- 従来、「メール件名」は読み込まれるだけで、使われていませんでした。

#### 4. ソースコードの整理（機能変更なし）
- **`main.js` の 1-1章**: `DATA_SHEETS` を先頭に置き、列定義をシートの順（`STUDENT_DATA` → `TEACHER_DATA` → `EXAM_DATA` → `UNIVERSITY_DATA` ほか → `GOUHI_DATA`）に並べ替えました。
- `DATA_SHEETS.DAIGAKU` / `DAIGAKU_SEARCH` の列数は、定義が後ろにあるため、参照時に評価される getter で、`UNIVERSITY_HEADER` / `UNIVERSITY_DATA` から求めます。

#### 5. 更新時の必須作業
1. **`main.js`、`script.html`、`index.html` を、すべて同時に置き換える**（`index.html` が `includeFile_` を呼ぶため、`main.js` とセットで更新が必要です。片方だけだと、画面が表示されません）。
2. **管理者メニューの「キャッシュ更新トリガー設定」を実行する**（旧名のトリガーは、自動で削除されます）。実行後、Apps Script の「トリガー」の画面で、`onEdit_` / `onChange_` / `warmUpAllCache_` / `deleteMarkedRows_` の4つだけが残っていることを確認します。
3. 管理者メニューの各項目が動作することを確認する（メニューの処理が非公開関数に変わったため）。
4. （任意）`設定` シート7行目の「メール件名」を入力する（空欄なら、ページタイトルが使われます）。

#### 6. 変更されたファイル
- `main.js`: 上記のサーバーサイド変更、バージョン表記を 2.5.4 に更新
- `index.html`: `include` → `includeFile_`
- `css.html` / `script.html`: 変更なし

---

## Ver 2.5.3 (2026年12月)

### 主な変更点

#### 1. 調査書交付願（PDF）メール送信の高速化
- **処理時間の計測**: `createLapTimer(label)`（新規）で、`sendPdf` の各工程の所要時間を、実行ごとに1行のログへ出力します（Apps Script の「実行数」から確認できます）。
  `[sendPdf] 合計 6096ms | 権限チェック=76ms | 一時スプレッドシート作成=548ms | … | メール送信=418ms | 一時ファイル削除=559ms`
- **全件読み込みの廃止**: 計測の結果、処理時間の約半分が「大学データ（約2.9万行）の全件読み込み」でした。受験校DBと大学データを全件読まず、必要な行だけを Sheets API で取得するようにしました。
  - `getColumnValuesApi(sheetName, colLetter)`（新規）: 1列を書式なしの値で全行取得
  - `getRowsByNumbersApi(sheetName, rowNumbers, lastColLetter, colCount)`（新規）: 指定した行を `batchGet` でまとめて取得（40範囲ずつ分割）
  - `getExamRowsByMailAddr(mailAddr)`（新規）: 受験校DBのB列（メールアドレス）で該当行を特定して取得
  - `getUniversityRowsByCodes(codes)`（新規）: 大学データのA列（コード）で、受験校のコードの行だけを取得
  - `serialToDate(serial, timeZone)`（新規）: 書式なしで返る日付のシリアル値を、`getValues()` と同じ `Date`（スプレッドシートのタイムゾーンの0時）に戻す。入試日・発表日・手続き締切の列（F〜H列）が日付セルの場合も、PDFテンプレートの表示形式が変わらない
  - `fillPdfPage()`: 引数名を `allUniversityData` → `universityRows`（該当行だけの配列）に変更
- **空の既定シートの削除を廃止**: PDFを `gid` を指定してシートごとに出力しているため、一時スプレッドシートの空の既定シートは、PDFに含まれません。`deleteSheet` の呼び出しを削除しました。
- **効果（実測の一例）**: 1ページ（21〜24校）で、約11.2〜12.7秒 → 約6.1〜7.2秒。大学データの読込は、約6〜7秒 → 約0.7〜0.8秒になりました。

#### 2. `flush()` の整理
- **`sendExamData`**: `finally` 内の `SpreadsheetApp.flush()` を削除しました。データの書き込みはすべて Sheets API（`batchUpdate` / `append`）で、その場で確定するため、flush の対象がありません（しかも、ロック解放の後に呼んでいました）。
- **`deleteMarkedRows`**: `flush()` を `releaseLock()` の**前**に移動しました。`SpreadsheetApp` による書き込みを確定してから、ロックを解放します。これにより、次にロックを取得した `sendExamData` が、未確定の古い状態を読むおそれがなくなります。
- **変更しないもの**: `sendPdf`（`UrlFetchApp` で出力する前に、`SpreadsheetApp` の書き込みを確定する必要がある）と、`incrementUniversitySerial`（`SpreadsheetApp` の書き込みの直後に、Sheets API で読む）の `flush()` は必要なので、そのままです。

#### 3. 大学データの列定義の定数化
- **サーバーサイド（`main.js`）**: `大学データ` シートの列位置を、次の定数にまとめ、ハードコードされていた添字を置き換えました。
  - `UNIVERSITY_DATA`: `CODE`(0) / `NAME`(1) / `DEADLINE_WEB`(2) / `DEADLINE_WINDOW`(3) / `DEADLINE_POST`(4) / `DAY_EXAM`(5) / `DAY_ANNOUNCE`(6) / `DAY_PROCEDURE`(7)
  - `UNIVERSITY_HEADER`: 見出し行（`clearUniversityData` と `importUniversityData` の2か所で重複していた配列を1つに集約）
  - `UNIVERSITY_DATE_COLS`: 日付が入る列（入試日・発表日・手続き締切）
  - 置き換えた箇所: `fillPdfPage`、`getUniversityRowsByCodes`（列の文字は `getColLetter` で生成）、`createData`、`importUniversityData`、`clearUniversityData`
  - **列数の算出**: `DATA_SHEETS.DAIGAKU.COLS` を `UNIVERSITY_HEADER.length`、`DATA_SHEETS.DAIGAKU_SEARCH.COLS` を `UNIVERSITY_DATA.NAME + 1` から求めるようにしました（固定値の `8` / `2` を廃止。定数を `DATA_SHEETS` の前に移動）
  - **`importUniversityData`**: 行データを `push` の順序ではなく、`UNIVERSITY_DATA` の列位置（`rowData[UNIVERSITY_DATA.CODE]` など）へ格納するようにしました。日付のない取り込みでは、未設定の列は `undefined` ではなく空文字になります
  - 使われていなかったコメントアウトのコード（`getFilteredUniversityDataList`。存在しない関数を呼び、`row[0]` / `row[1]` を使っていた）を削除
- **クライアントサイド（`script.html`）**: `getInitialData()` が `universityStructure`（`UNIVERSITY_DATA`）を返すようにし、クライアントは `arrDef.UNIVERSITY_DATA` として受け取ります（生徒データ・受験データと同じ方式）。大学データの読込（`onUniversityDataReceived`）と大学検索（`searchKeyword`）の `[0]` / `[1]` を、`CODE` / `NAME` に置き換えました。
- **動作の変更はありません**: `fillPdfPage` が書き込む内容は、変更前後で同一であることを確認しています。
- **ドキュメントの訂正**: 大学データの F〜H 列を「出願締切・試験日・発表日」と記載していた箇所を、正しい見出し（入試日・発表日・手続き締切）に訂正しました。

#### 4. その他
- **`warmUpAllCache`**: 完了ダイアログを `try-catch` で囲みました。時間主導トリガーなど、画面（UI）のない実行で `getUi()` が失敗しても、エラーになりません。キャッシュの更新自体は、ダイアログの前に完了しています。
- **`createLapTimer`**: 1-2章（汎用ヘルパー）に配置しています。

#### 5. 更新時の作業
- スプレッドシートの設定・データに必要な作業はありません。`main.js` と `script.html` を置き換えてください（`getInitialData()` の戻り値に `universityStructure` が加わったため、両方を同時に更新します）。

#### 6. 変更されたファイル
- `main.js`: 上記のサーバーサイド変更、バージョン表記を 2.5.3 に更新
- `script.html`: 大学データの列定義の受け取りと、添字の定数化

---

## Ver 2.5.2 (2026年12月)

### 主な変更点

#### 1. 画面メッセージの改行（`\n`）対応
- **対象**: 処理中ダイアログ（`setDialogSpinner`）、ヘッダーのステータス欄（`setStatusMessage`）、確認・エラーダイアログ（`confirmAsync`）。メッセージ中の `\n` で改行できます。
- **仕組み**: `appendTextWithBreaks(parent, text)` を追加。テキストを `\n` で分割し、テキストノードと `<br>` 要素として追加します。
- **`confirmAsync` の変更**: メッセージの挿入を `innerHTML` から、テキストノードの追加に変更しました。**メッセージ内のHTMLは解釈されません**（`<br>` などを書いても、そのまま文字として表示されます）。呼び出し側10か所の `<br>` は `\n` に書き換えました。エラー詳細（`error.message`）にHTMLが含まれても解釈されないため、安全面も改善しています。
- **不具合修正**: 「交付願PDF作成中」のダイアログは、`textContent` で挿入していたため、`<br>` が文字としてそのまま表示されていました。`\n` による改行で正しく表示されます。

#### 2. ソースコードの整理（機能変更なし）
- **`main.js`**: 関数をセクションごとに並べ替えました（下表）。重複していたコメントも整理しています。

  | 章 | 内容 |
  |:---|:---|
  | 1-1 | 定数・グローバル変数（PDF用定数、`CACHE_TARGET_SHEETS` を集約） |
  | 1-2 | 汎用ヘルパー（`isTrue`、`convertIfDate` など） |
  | 2 | トリガー・エントリポイント（`setupTriggers` を含む） |
  | 3-1〜3-4 | クライアント連携関数（3-4 は PDF作成・メール送信で、`createSheetPDF` を含む） |
  | 4 | 設定・権限・バリデーション |
  | 5 | データアクセス・キャッシュ |
  | 6 | 管理者・メンテナンス用関数 |
  | 7 | エラーログ（`logErrorToSheet`） |

- **`script.html`**: 関数をセクション順に並べ替え、全関数に説明コメントを追加しました。先頭に構成と処理の流れの説明を入れています。

  | 節 | 内容 |
  |:---|:---|
  | 1 | グローバル定義（散らばっていた状態変数を集約） |
  | 2 | 汎用ヘルパー（ダイアログ・型変換・サーバー通信） |
  | 3 | UI状態の制御 |
  | 4 | 初期化 |
  | 5 | 大学データの読込 |
  | 6 | 教員モード（クラス選択と提出状況一覧） |
  | 7 | 受験校入力画面 |
  | 8 | 大学検索画面 |
  | 9 | 受験データの送信 |
  | 10 | 調査書発行願 |
  | 11 | 起動 |

- **重複定義の整理**: `script.html` で `setSendMessage` が2か所で定義されていたため、後ろに定義された（実際に使われていた）版だけを残しました。
- **未使用関数の削除**: `script.html` から、どこからも呼ばれていなかった次の7つの関数を削除しました。
  `setPdfButtonDisabled` / `setSendButtonDisabled` / `setExitButtonHidden` / `setInputVisibility` / `disableScroll` / `setSearchMessage` / `clearUniversityDataCache`

#### 3. 画面表示・軽微な修正
- **選択中の生徒の表示（教員モード）**: 入力画面の右上の表示を、「○組 ○番 氏名」から、生徒モードのヘッダーと同じ「○年 ○組 ○番 氏名 ○○」に変更しました（`setSelectedStudentInfo`）。
- **`createExamDataRow`**: 送信データのメールアドレスを、固定の添字（`currentStudentData[0]`）ではなく `arrDef.STUDENT_DATA.MAIL_ADDR` で参照するよう修正しました。
- **`base64ToUint8ArrayAsync`**: デバッグ用の `console.log` を整理しました（フォールバック時のみ `console.warn`）。

#### 4. 更新時の作業
- スプレッドシートの設定・データに必要な作業はありません。`main.js` と `script.html` を置き換えてください。

#### 5. 変更されたファイル
- `main.js`: 関数の並び替えとコメント整理（ロジックの変更なし）、バージョン表記を 2.5.2 に更新
- `script.html`: 関数の並び替え、コメント追加、メッセージの改行対応、重複定義の整理、未使用関数の削除、選択中の生徒の表示の変更

---

## Ver 2.5.1 (2026年12月)

### 主な変更点

#### 1. 調査書交付願PDFの複数ページ対応（31校以上）
- **従来の問題**: テンプレートの出力枠（`A11:F40`、30行）を超える31校目以降を書き込もうとして `TypeError` になり、PDFを作成できませんでした。
- **新しい動作**:
  - 受験校が30校以下の場合は、従来どおり1ページ・1つのPDFです。
  - 31校以上の場合は、30校ごとにテンプレートシートを複製して複数ページを作成し、**ページごとに別のPDF**（`…_1.pdf`、`…_2.pdf`）として添付します。
  - **2ページ目以降は、表の番号列を 31〜、61〜 に自動で振り直します**（テンプレートの11〜40行目が 1〜30 の連番になっている列を自動検出します）。
  - 上限は5ページ（150校）です。超えた場合は、原因を示すメッセージを画面に表示します。
- **サーバーサイド変更**:
  - 定数 `PDF_ROWS_PER_PAGE`（30）/ `PDF_MAX_PAGES`（5）/ `PDF_NUMBER_COL`（`null` なら自動検出）を追加
  - `sendPdf()`: ページ数分のテンプレート複製、ページごとのPDF添付に変更
  - `fillPdfPage()`（新規）: 1シート分の日時・生徒情報・受験データ・番号の書き込み
  - `findPdfNumberCol()`（新規）: 番号列の自動検出
  - `createSheetPDF()`: HTTP 200 以外のとき、ステータスと応答の一部を含むエラーを出すように変更
  - `sendPdf()`: 学籍データに未登録のメールアドレスで `getRange(0, ...)` エラーになる不具合を修正（`indexOf` が -1 の場合の処理を追加）
  - `sendPdf()`: テンプレートの差し込みで、セルが数値・日付のとき `TypeError` になる不具合を修正（`String(value).replace(...)`）
- **メモ**: `gid` を指定せずにスプレッドシート全体を1つのPDFにする出力方式は、実機で HTTP 400 エラーとなったため採用していません。

#### 2. 受験校数（登録数）の管理方法の見直し
- **学籍データF列への書き込みを廃止**: 保存のたびにF列を更新していましたが、教員モードの一覧は `getSubmissionSummary()`（受験校DBの集計）を使っており、F列は参照されていませんでした。受験校DBを唯一の情報源にしました。
- **効果**: 保存時の Sheets API 呼び出しが2回減り、ドキュメントロックの保持時間も短くなります。F列のキャッシュが古いままになる問題もなくなります。
- **サーバーサイド**: `sendExamData()` の登録数更新（STEP 5）と `updateStudentRegCount()` を削除。`DATA_SHEETS.STUDENTS` の `COLS` を `6` → `5`（A–E列）に変更。`STUDENT_DATA.REG_COUNT` は列位置の定義だけを残しています。
- **クライアントサイド**: `syncRegCountFromSummary()` と `updateStudentRegCountClient()` を削除。
- **F列の扱い（任意）**: 管理者が人数を確認したい場合は、F2に次の数式を入れられます（既存の値は先に消してください）。
  `=ARRAYFORMULA(IF(A2:A600="","",COUNTIFS('受験校DB'!B:B,A2:A600,'受験校DB'!C:C,"<>TRUE")))`

#### 3. サーバー側の権限・入力期間チェックの強化
- `getStudentsList()`: 教員のみ実行可（それ以外は `権限がありません。教員アカウントでアクセスしてください。`）
- `getExamDataList()`: `isValidUser(mailAddr)` を確認（他人のデータは閲覧不可）
- `sendPdf()`: `isValidUser(mailAddr)` を確認（他人のPDFは発行不可）
- `sendExamData()`: 教員以外は、`設定` の「入力許可」が `TRUE` でなければ保存を拒否（`現在は入力期間外のため、データを保存できません。`）。従来はクライアント側の判定のみでした。
- `isTeacherUser()`: 引数を省略した場合は実行ユーザーのメールアドレスで判定するように変更

#### 4. 保存処理の改善
- **`sendExamData()`**: 大学コードが空の行は登録対象外とし、保存せず、件数上限の検証にも含めません。

#### 5. キャッシュの安全化
- `putCacheSafe()`（新規）: `CacheService` への保存を `try-catch` で保護します。1キー100KBを超えるなどで保存に失敗しても処理は継続し（毎回シートから取得）、古い値が残らないよう該当キーを削除します。`warmUpCache()` では失敗を `エラーログ` にも記録します。
- 従来は `getBatchSheetDataWithCache()` 内の `put` が失敗すると、初期データ取得全体が失敗する可能性がありました。
- `getUniversityDataList()`: 未使用の変数（`getSettings()` の呼び出し）を削除。

#### 6. 設定シートの変更（メール送信者名）
- **`設定` シートに「メール送信者名」の行を追加（6行目）**: メールの送信者名として使用します（空欄のときは `管理者`）。従来はコード内の固定値でした。
- これに伴い、「メール件名」は7行目、「メール本文」は8行目に移動しました。
- `getSettings()` の戻り値に `mailSenderName` を追加。

#### 7. 不具合修正
- `calculateBaseYear()`: 4月（月の値 3）の判定が誤っていました。4月〜12月は当年、1月〜3月は前年を基準年度とするよう修正（Benesse インポート用）。

#### 8. 画面（CSS / HTML）
- ダイアログの `max-width` を `120vw` → `90vw` に変更（画面幅を超えないように）
- `.button-area` の重複した `align-items` を整理
- スピナー（大）の余白を `padding-bottom` から `margin-bottom` に変更
- タブレット幅（701〜900px）の入力表で、全セルの `grid-column` を明示
- ダークモードで見えるよう、表の縞模様（`--color-stripe`）とスピナーの軌跡（`--color-spinner-track`）を変数化
- 入力表のカード表示ラベルを全角スペースによる幅調整から、CSSの右揃え（`text-align: right`）に変更（`index.html` の `data-label` から全角スペースを削除）

#### 9. 更新時の必須作業
1. `設定` シートの6行目に「メール送信者名」の行を挿入する（従来の「メール件名」「メール本文」は7行目・8行目になります）
2. 管理者メニューの **全キャッシュ更新** を実行する
3. （任意）`学籍データ` のF列の値を消し、人数確認用の数式に置き換える
4. `調査書交付願` テンプレートの11〜40行目に 1〜30 の連番の列があることを確認する（2ページ目以降の番号振り直しに使用します）

#### 10. 変更されたファイル
- `main.js`: 上記のサーバーサイド変更（ヘッダーのバージョン表記を 2.5.1 に更新）
- `script.html`: 登録数のクライアント側同期の削除、`setSelectedStudentInfo` の構文の整理
- `css.html` / `index.html`: 上記の画面変更

---

## Ver 2.5.0 (2026年12月)

### 主な変更点

#### 1. 合否フラグによる合格数の集計（シート側での制御）
- **`合否選択肢` シートにB列を追加**: 合否フラグを管理します（合格 = `1`、不合格 = `2`）。
- **ハードコードの廃止**: 合格数を「合格」という文字列の一致で数えていた処理（定数 `PASS_RESULT_LABEL`）を廃止し、フラグ `1` の合否名で数えるようにしました。「追加合格」など、運用に合わせた合格扱いをシートの編集だけで変更できます。
- **サーバーサイド変更**:
  - `DATA_SHEETS.SEL_GOUHI`: `COLS` を `1` → `2`（A–B列）に変更
  - `GOUHI_DATA`: 合否選択肢の列定義（`RESULT: 0`, `RESULT_FLAG: 1`）を追加
  - `RESULT_FLAG_VALUE`: フラグ値の定義（`PASS: '1'`, `FAIL: '2'`）を追加
  - `passResultSet` / `getPassResultSet()`: フラグが `1` の合否名を `Set` として保持（初回アクセス時に構築する遅延初期化。GAS はグローバル変数が実行ごとに再評価されるため）
  - `getInitialData()` / `validateInputData()`: 合否選択肢の列参照を `GOUHI_DATA.RESULT` に統一

> [!IMPORTANT]
> **更新時の必須作業**: `合否選択肢` シートのB列にフラグを入力し、管理者メニューの「全キャッシュ更新」を実行してください。B列が空だと合格数はすべて0になります。旧キャッシュ（A列のみ）が残っている間もB列を読めません。

#### 2. 教員モード: 提出状況一覧
- **クラス選択で一覧を表示**: 選択したクラスの生徒を出席番号順に、「受験校数・合格数・進学先」とともに表示します。
- **「確認/修正」ボタン**: 一覧から該当生徒の入力画面へ移動します。
- **未入力生徒の可視化**: 受験校数が0の生徒の氏名を `--color-info`（青色）で表示します。受験校DBの集計に基づくため、学籍データのF列（登録数）には依存しません。
- **サーバーサイド**: 集計用の `getSubmissionSummary()` を追加（教員のみ実行可。論理削除済みの行は集計対象外）。
- **クライアントサイド**: `loadSubmissionSummary()` / `renderSubmissionTable()` / `openStudentFromList()` / `backToSubmissionList()` / `handleSendOrBackButtonClick()` などを追加。旧版の生徒選択プルダウン（`createStudentList()` / `handleStudentSelect()`）は廃止しました。

#### 3. 画面操作の改善
- **選択中の生徒の表示**: 入力画面の右上に「○組○番 氏名」を表示します。
- **送信後の動作**: 教員モードで送信すると入力画面に留まり、ボタンが「戻る」になります。「戻る」で最新の集計に更新された一覧へ移動します（入力内容を変更すると、ボタンは「送信」に戻ります）。
- **操作ボタン領域の表示制御**: 「調査書発行願」「送信」ボタンは入力画面でのみ表示し、クラス選択中・一覧表示中は非表示にしました。
- **大学検索**: 検索欄に入力例（「例：東京外 英語（空白でAND検索）」）を表示します。

#### 4. 変更されたファイル
- `main.js`: 上記のサーバーサイド変更
- `script.html`: 提出状況一覧・画面遷移・選択中生徒表示
- `css.html`: `.selected-student-info`（選択中生徒の表示）、`.button-area` のボタン高さの統一を追加。未使用の `.submission-list-button` を削除
- `index.html`: 検索欄の `placeholder` を追加

---

## Ver 2.4.4 (2026年1月)

### 主な変更点

#### 1. UI/UXの改善
- **操作ボタンの追従表示**: ヘッダー領域（操作ボタンを含む）を `sticky` 配置に変更し、画面をスクロールしても常にボタンが表示されるように改善しました。
- **読み込み時の表示制御**: 初期データ読み込み中は操作ボタンや入力フォームを非表示にし、画面のちらつきや意図しない操作を防止するようにしました。
- **検索機能のユーザビリティ向上**:
  - **デバウンス処理**: 検索キーワード入力時に800msの入力を待機してから検索を実行するようにし、動作を軽快にしました。
  - **スクロール位置の保存**: 検索画面への切り替え・復帰時に、元の入力画面のスクロール位置を記憶・復元するようにしました。

---

## Ver 2.4.2 (2026年1月)

### 主な変更点

#### 1. クライアントサイドキャッシュの改善
- **Cache API への移行**: 大学データのキャッシュを `localStorage` から **Cache API** に変更しました。
  - **シリアル番号によるキャッシュキー**: キャッシュキーにシリアル番号を含めることで、データ更新時の自動無効化を実現
  - **タイムスタンプ管理**: `X-Cache-Timestamp` ヘッダーで24時間の有効期限を管理
  - **容量制限の緩和**: localStorage の5-10MB制限を回避し、より大きなデータのキャッシュが可能に
- **JSON文字列パース処理追加**: サーバーからのレスポンスがJSON形式（ダブルクォート付き）で返される場合に対応

#### 2. 変更されたファイル
- `script.html`: キャッシュ関連関数をCache API対応に変更
  - `UNIVERSITY_DATA_CACHE`: `cacheName` と `cacheKey` 関数を追加
  - `tryLoadFromCache()`: Cache API使用に変更
  - `saveToCache()`: `Response` オブジェクトとして保存
  - `clearCache()`: `cache.delete()` で削除、非同期化
  - `decompressCachedData()`: JSON文字列パース処理を追加

---

## Ver 2.4.0 (2026年1月)

### 主な変更点

#### 1. 大規模リファクタリング (サーバーサイド)
- **キャッシュアクセスの統一**: `getSheetDataApiWithCache` を標準とし、各機能でのデータ取得を統一しました。
- **シート定義の集中管理**: 散在していたシート名リテラルを `DATA_SHEETS` 定数オブジェクトに集約し、保守性を向上させました。
- **コード簡素化**: `getInitialData` や `getSettings` 内の重複コードを排除し、ヘルパー関数を活用する形に整理しました。

#### 2. 大規模リファクタリング (クライアントサイド)
- **DOMキャッシュの自動化**: `cacheDomElements` 関数により、IDを持つ要素を自動的にキャッシュし、`document.getElementById` の呼び出しを削減しました。
- **通信処理の責務分離**: `runGoogleScriptWithRetry` を、純粋なPromise通信関数 `runGoogleScript` と、リトライ制御ラッパーに分割し、再利用性を高めました。
- **コード整理**: デバッグログの削除やイベントハンドラの整理を行いました。

#### 3. 運用・保守性の向上
- 変数名や関数名をより実態に即したものに変更（例: `arrAllTeachers` → `allTeachersData`）。
- キャッシュすべき箇所（マスタ系）とすべきでない箇所（大容量データ・リアルタイムデータ）の区分けを明確化しました。

---

## Ver 2.3.3 (2026年1月)

### 主な変更点

#### 1. 教員モードでの未入力生徒の可視化
- **登録数カラム追加**: `学籍データ`シートにF列「登録数」を追加し、各生徒の受験校登録件数を管理。
- **未入力者のハイライト**: 教員モードの生徒選択リストで、登録数が0の生徒を `--color-info`（青色）で表示。
- **保存後の自動更新**: 受験校データの保存時に登録数を自動更新し、生徒リストの表示色を即時反映（ページリロード不要）。

#### 2. サーバーサイド変更
- **`STUDENT_DATA.REG_COUNT`**: 生徒データ構造に登録数カラム（F列）を追加。
- **`updateStudentRegCount()`**: 生徒の登録数を学籍データシートに書き込むヘルパー関数を追加。
- **`sendExamData()`**: 保存完了時に登録数を更新する処理を追加。

#### 3. クライアントサイド変更
- **`createStudentList()`**: 登録数0の生徒に `is-empty` クラスを付与。
- **`onExamDataSent()`**: 保存後に `allStudentsData` の登録数を更新し、生徒リストを再描画。入力テーブルは非表示に。
- **`updateStudentRegCountClient()`**: クライアント側で登録数を更新するヘルパー関数を追加。

#### 4. スタイル変更
- **`option.is-empty`**: 未入力生徒用のCSSスタイルを追加（色: `--color-info`）。

---

## Ver 2.3.2 (2026年1月)

### 修正および改善

#### 1. エラーログ機能の追加
- **新機能**: `logErrorToSheet()` 関数を追加し、エラー発生時にスプレッドシートに詳細なログを記録するようにしました
  - **エラーログシート**: `ERROR_LOG` シートを自動作成し、エラー情報を蓄積
  - **記録内容**: 日時、ユーザー、エラー種別、メッセージ、スタックトレース
  - **排他制御**: `LockService` を使用し、同時書き込みを防止
  - **自動適用**: 主要な全関数の catch ブロックにエラーログ記録を追加

#### 2. エラーハンドリングの強化
- **対象関数**: 以下の主要関数にエラーログ記録を追加
  - `getInitialData()`, `getStudentsList()`, `getUniversityDataList()`
  - `getExamDataList()`, `sendExamData()`, `sendPdf()`
  - `getUniversityDataApi()`, `getBatchSheetDataWithCache()`, `getSheetDataApi()`
  - `deleteMarkedRows()`, `checkAndUpdateCache()`, `incrementUniversitySerial()`

#### 3. 運用保守性の向上
- **デバッグ効率化**: エラー発生時の原因特定が容易に
- **監査証跡**: 誰がいつどのようなエラーを発生させたかを記録
- **障害対応**: エラーパターンの分析と再発防止に貢献

---

## Ver 2.3.1 (2026年1月)

### 修正および改善

#### 1. Base64デコードエラーの修正
- **エラー修正**: `GET data:application/octet-stream;base64,... net::ERR_INVALID_URL` エラーを修正しました。
  - **原因**: `fetch()` APIを使用したData URIスキームでのBase64データ取得が、長い文字列の場合に不安定になる問題
  - **対策**: `base64ToUint8ArrayAsync` 関数を `atob()` と手動変換方式に変更し、安定性を向上
  - **効果**: 大学データのキャッシュ読み込み時のエラーが解消され、信頼性が向上

#### 2. コード品質の改善
- **グローバル変数の整理**: `dom` オブジェクトを `config` から独立させ、グローバル変数として再配置
- **関数のモジュール化**: 以下の関数を可読性向上のためリファクタリング
  - `sendExamDataWithRetry`: 確認、UI初期化、データ収集、エラー処理を分割
  - `getUniversityDataList`: キャッシュ処理、サーバー通信、エラー処理をモジュール化
- **不要なコードの削除**: コメントアウトされた未使用コードや余分な空行を整理

#### 3. ハードコード値の特定
- **キャッシュ期間**: 大学データキャッシュの有効期限 `24 * 60 * 60 * 1000` (24時間) を特定
- **設定値**: 将来的な設定外部化のため、ハードコードされている値をリストアップ

---

## Ver 2.3.0 (2025年12月)

### 主な変更点

#### 1. 通信信頼性向上
- **自動リトライ機能の導入**: `runGoogleScriptWithRetry` 関数を新規追加し、指数バックオフ (Exponential Backoff) アルゴリズムによる自動リトライ機能を実装しました。
  - 最大リトライ回数: 3回
  - 初回待機時間: 2秒、待機時間は2倍ずつ増加 (2秒→4秒→8秒)
  - ジッター (Jitter) 機能: ±20% のランダムな待機時間変動により、複数ユーザーが同時にリトライする際の衝突を防止
  - ユーザー通知: リトライ中は画面に進捗状況を表示
- **データ送信処理の強化**: `sendExamDataWithRetry` 関数を更新し、自動リトライ機能を統合しました。これにより、一時的なネットワーク混雑時のデータ保存成功率が大幅に向上しました。

#### 2. キャッシュ戦略の再導入と最適化
- **サーバーサイドキャッシュ復活**: パフォーマンス向上のため、`getBatchSheetDataWithCache` 関数によりマスタデータ（設定、選択肢、生徒・教員データ）のキャッシュ機能を再導入しました。
  - キャッシュ期間: 6時間
  - 対象シート: SETTINGS, TEACHERS, STUDENTS, SEL_GOUHI, SEL_KEITAI
- **自動キャッシュ更新**: シート編集時 (`onEdit`) および変更時 (`onChange`) にキャッシュを自動更新するトリガー機能を強化しました。
- **定期的キャッシュ更新**: 3時間ごとに全キャッシュを更新する自動トリガーを設定する `setupTriggers` 関数を追加しました。

#### 3. 大学データ管理機能の強化
- **シリアル番号管理**: 大学データ更新時に自動でシリアル番号をインクリメントする `incrementUniversitySerial` 関数を追加。設定シートのB5セルを自動更新し、クライアントサイドキャッシュの無効化判定に使用します。
- **Benesseデータインポート機能改善**: `importUniversityData` 関数を更新し、大学コードの重複チェックと既存データの上書き処理を最適化しました。

#### 4. UI/UX改善
- **ダークモード対応**: `css.html` に `@media (prefers-color-scheme: dark)` を追加し、システムのダークモード設定に自動で対応するようにしました。
- **レスポンシブデザイン強化**: タブレット端末 (701px-900px) におけるテーブル表示をグリッドレイアウトに変更し、より見やすい配置に改善しました。
- **カラーテーマの統一**: CSS変数 (`--color-*`) を使用し、一貫性のあるデザインシステムを導入しました。

#### 5. コード品質向上
- **関数名の統一**: `saveExamDataList` から `sendExamData` に関数名を変更し、命名規則を統一しました。
- **エラーハンドリング強化**: 各関数のエラーメッセージを具体化し、デバッグ効率を向上させました。
- **型安全性の向上**: Boolean値の判定には `isTrue()` ヘルパー関数を統一して使用し、Sheets API の文字列返却仕様に完全対応しました。

---

## Ver 2.2.0 (2025年12月)

### 主な変更点

#### 1. データ型と比較演算子の厳格化
- **型統一**: Sheets API の仕様（全て文字列で返却）に合わせ、アプリケーション内でのデータ型を統一しました。
    - **大学コード**: 常に `String` 型として扱います。
    - **フラグ系**: 削除フラグや進学フラグは、専用のヘルパー関数 `isTrue()` を通して `Boolean` 型として扱います。
- **厳密な比較**: 比較演算子を `==` から `===` に変更し、予期せぬ型変換によるバグを防止しました。

#### 2. バグ修正
- **DOM操作エラーの修正**: 教員モードでのデータ読み込み時に発生していた `setElementHidden` 関連のエラー（DOM要素の指定ミス）を修正しました。
- **データ不整合対策**: `createData` 関数等のロジックを見直し、変数のスコープ定義（`const`）やフィルタリング条件を修正しました。

#### 3. UX改善
- **デザイン微調整**: `.selected-student` の配色を調整し、視認性を改善しました。

---

## Ver 2.0.0 (2025年12月)

### 主な変更点

#### 1. パフォーマンス最適化 (Google Sheets API 対応)
- **初期データ取得 (`getInitialData`)**: 従来の `getValues()` から `Sheets.Spreadsheets.Values.batchGet()` に変更し、複数シートのデータを1回のAPI呼び出しで取得するように改善しました。
- **受験データ取得 (`getExamDataList`)**: Google Sheets API (`Sheets.Spreadsheets.Values.get()`) を使用するようになりました。
- **受験データ保存 (`saveExamDataList`)**: 大規模リファクタリングを実施。
    - **検索処理**: 従来の全件取得 (`getDataRange`) を廃止し、対象ユーザーのみをAPI経由で検索・取得する方式 (`batchGet`) に変更。
    - **書き込み処理**: 個別の `setValue/setValues` を廃止し、`batchUpdate` (更新/削除) と `append` (追加) に統合。これによりスケーラビリティが大幅に向上しました。
    - **戻り値追加**: 保存完了後に最新の受験データリストを直接返すようになり、クライアント側での再取得が不要になりました。

#### 2. iFrame対応
- `doGet` 関数内に `html.setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)` を追加し、iFrame 内での表示を可能にしました。

#### 3. キャッシュ戦略の変更
- **サーバーサイドキャッシュ廃止**: v1.0.0 で実装されていた `CacheService` によるサーバーサイドキャッシュ関連コード (`putCache`, `getCache`, `clearCache`, `getSheetData` のキャッシュ処理) を廃止しました。キャッシュ管理の複雑さとAPIパフォーマンス向上のトレードオフとして決定されました。
- **クライアントサイドキャッシュ追加**: `script.html` において、大学データを `localStorage` に24時間キャッシュする機能を追加しました (`getUniversityDataList` 関数内)。これにより、大学検索時のロード時間を短縮しています。

#### 4. 教員モード改善
- `getStudentsList` 関数を新規追加し、教員モード時に生徒一覧を非同期で取得するように変更しました。初期ページロードの高速化に貢献しています。
- `getFilteredUniversityDataList` 関数を追加し、大学データのサーバーサイド検索・ページネーションをサポートしました（将来拡張用、現時点ではクライアント検索がデフォルト）。

#### 5. クライアントサイド改善 (`script.html`)
- **DOMキャッシュ導入**: `dom` オブジェクトにDOM要素をキャッシュし、`document.getElementById()` の呼び出し回数を削減しました。
- **is-hiddenクラス**: 要素の表示/非表示制御を `style.display` から `.is-hidden` クラスのトグルに変更し、CSS との一貫性を向上させました。
- **プログレスダイアログ改善**: よりユーザーフレンドリーなスピナー表示に変更（ようこそメッセージの表示など）。
- **データ補正ヘルパー追加**: `padRowsWithHeader` 関数を追加し、Sheets API からのデータ（行末の空セルが欠損する可能性）を安全に扱うようになりました。
- **Null安全対策**: 各種データ処理において `|| []` や `|| {}` による初期値設定を徹底し、予期せぬ `undefined` エラーを防止しました。

#### 6. カスタムメニュー変更
- `onOpen` 関数内のカスタムメニュー項目を改訂しました。
    - 「キャッシュクリア」メニューは廃止。
    - 「削除レコード完全削除」の呼び出し関数名を `deleteMarkedRows` から `queryDeleteMarkedRows` に変更（ダイアログ確認を追加したため）。

---

## Ver 2.1.1 (2025年12月)

### 修正および改善

#### 重複レコード問題の修正
- **データ不整合への堅牢性向上**: ユーザー入力（ログイン情報）と保存済みデータの間で、メールアドレスの大文字小文字の違いや、大学コードに含まれる空白文字の不一致により、既存レコードが認識されず重複登録されてしまう問題を修正しました。
- **保存ロジックの改善 (`saveExamDataList`)**: 重複データの判定ロジックを強化し、万が一重複が存在した場合でも、優先レコードを更新し、残りを論理削除するように変更しました。

#### コード整理
- **未使用関数の削除**: `main.js` から、API対応により不要となった `getSheetData` 関数を削除しました。
- **可読性向上**: `main.js` のクライアント連携関数セクションに機能別のサブヘッダーを追加し、コードの構造を把握しやすくしました。

---

## Ver 2.1.0 (2025年12月)

### 主な変更点

#### 1. サーバーサイドキャッシュの導入
- **設定・選択肢データのキャッシュ**: `SETTINGS`, `SEL_KEITAI`, `SEL_GOUHI` などのマスタデータを `CacheService` を用いてサーバー側でキャッシュするように変更しました。これにより、初期データ取得時のスプレッドシートへのアクセス回数が減少し、レスポンスが高速化されました。

#### 2. 保存処理のパフォーマンス向上
- **ロック待機時間の最適化**: `saveExamDataList` における排他制御のロック待機時間を短縮し、ユーザーの待ち時間を削減しました。
- **処理効率化**: 保存プロセス全体を見直し、より効率的なデータ書き込み処理を実現しました。

---

## Ver 1.0.0 (初期リリース)

- 基本的な受験校調査機能を実装。
- サーバーサイドキャッシュ (`CacheService`) を採用。
- 従来のGAS組み込み関数 (`getValues`, `setValues`) を使用。
