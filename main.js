/*
 * 受験校調査システム (Preferred school survey system)
 * Version 2.6.1
 * * Copyright (c) 2026 Shigeru Suzuki
 * * Released under the MIT License.
 * https://opensource.org/licenses/MIT
 * * [免責事項]
 * 本ソフトウェアの使用により生じた、いかなる損害（データの損失、業務の停止、
 * 授業運営への支障などを含むがこれに限らない）について、著作者は一切の責任を負いません。
 * 利用者は自己の責任において本ソフトウェアを使用するものとします。
 */

//================================================================================
// 1-1. 定数・グローバル変数定義
//================================================================================
// const appUrl = ScriptApp.getService().getUrl();
// const activeSpreadsheet = SpreadsheetApp.getActiveSpreadsheet();
// const myMailAddress = Session.getActiveUser().getEmail();

// シート名定義・シートデータ定義（以降の列定義は、ここに並んだシートの順に並べている）
const DATA_SHEETS = {
  STUDENTS: { SHEET: '学籍データ', COLS: 5 }, // A-E
  TEACHERS: { SHEET: '職員データ', COLS: 2 }, // A-B
  JUKEN_DB: { SHEET: '受験校DB', COLS: 8 }, // A-H
  DAIGAKU: { SHEET: '大学データ', get COLS() { return UNIVERSITY_HEADER.length; } }, // A-H (PDF作成用・全データ)。列数は UNIVERSITY_HEADER から求める（定義が後ろにあるため getter で参照時に評価）
  DAIGAKU_SEARCH: { SHEET: '大学データ', get COLS() { return UNIVERSITY_DATA.NAME + 1; } }, // A-B (検索用・キャッシュ用 軽量データ: CODE〜NAME)
  SEL_GOUHI: { SHEET: '合否選択肢', COLS: 2 }, // A-B（表示文字列、合否フラグ）
  SEL_KEITAI: { SHEET: '受験形態選択肢', COLS: 1 }, // A
  SETTINGS: { SHEET: '設定', COLS: 2 }, // A-B
  PDF_TEMPLATE: { SHEET: '調査書交付願', COLS: 0 },
  KOUNAI_DB: { SHEET: '校内DB用', COLS: 9 }, // A-I
  ERROR_LOG: { SHEET: 'エラーログ', COLS: 5 }  // A-E
};

// 生徒データ列定義
const STUDENT_DATA = {
  MAIL_ADDR: 0,
  GRADE: 1,
  CLASS: 2,
  NUMBER: 3,
  NAME: 4,
  REG_COUNT: 5 // 参考：管理者用の集計列（数式）。アプリからは読み書きしない
};

// 教員データ列定義
const TEACHER_DATA = {
  MAIL_ADDR: 0,
  NAME: 1
};

// 受験データ列定義
const EXAM_DATA = {
  TIME_STAMP: 0,
  MAIL_ADDR: 1,
  DEL_FLAG: 2,
  DAIGAKU_CODE: 3,
  DAIGAKU_NAME: 4,
  GOUHI: 5,
  KEITAI: 6,
  SHINGAKU: 7
};

// 大学データ（シート「大学データ」）の列定義（A〜H列）。列を増減するときは、UNIVERSITY_DATA と UNIVERSITY_HEADER を同時に直す（DATA_SHEETS の列数はここから求める）
const UNIVERSITY_DATA = {
  CODE: 0,             // 大学コード
  NAME: 1,             // 大学名
  DEADLINE_WEB: 2,     // Web締切
  DEADLINE_POST: 3,    // 郵送締切
  DEADLINE_WINDOW: 4,  // 窓口締切
  DAY_EXAM: 5,         // 入試日
  DAY_ANNOUNCE: 6,     // 発表日
  DAY_PROCEDURE: 7     // 手続き締切
};

// 大学データシートの見出し行（UNIVERSITY_DATA の列順と一致させること）
const UNIVERSITY_HEADER = ['大学コード', '大学名', 'Web締切', '郵送締切', '窓口締切', '入試日', '発表日', '手続き締切'];

// 日付が入る列（日付セルは書式なしの値だと数値で返るため、Date に戻す対象）
const UNIVERSITY_DATE_COLS = [UNIVERSITY_DATA.DAY_EXAM, UNIVERSITY_DATA.DAY_ANNOUNCE, UNIVERSITY_DATA.DAY_PROCEDURE];

// 合否選択肢の列定義
const GOUHI_DATA = {
  RESULT: 0,
  RESULT_FLAG: 1
};

// Benesseデータ列定義 (インポート用)
const BENESSE_DATA = {
  CODE_DAIGAKU: 0, // Benesseデータをこのカラムのヘッダでチェック
  CODE_GAKUBU: 1,  // Benesseデータをこのカラムのヘッダでチェック
  CODE_GAKKA: 2,
  CODE_NITTEI: 3,
  CODE_HOUSHIKI: 4,
  NAME_DAIGAKU: 6,
  NAME_GAKUBU: 7,
  NAME_GAKKA: 8,
  NAME_NITTEI: 9,
  NAME_HOUSHIKI: 10,
  DAY_SHIMEKIRI_WEB: 36,
  DAY_SHIMEKIRI_YUBIN: 37,
  DAY_SHIMEKIRI_MADOGUCHI: 38,
  DAY_NYUSHI: 40, // Benesseデータがカレンダーかどうかをこのカラムのヘッダでチェック
  DAY_HAPPYOU: 41,
  DAY_TETSUZUKI: 42,
};

// 合否フラグの値（シート「合否選択肢」B列）
const RESULT_FLAG_VALUE = { PASS: '1', FAIL: '2' };

// 合格扱いの合否名のSet（B列のフラグが1の行のA列値）
// ※ GASはグローバルが実行ごとに再評価されるため、初回アクセス時にだけ構築する遅延初期化とする
let passResultSet = null;

// PDFテンプレート（調査書交付願）の1ページあたりの受験校行数（A11:F40）と、1回で出力できる最大ページ数
const PDF_ROWS_PER_PAGE = 30;
const PDF_MAX_PAGES = 5;
// 2ページ目以降で番号（31, 32, ...）を振り直す「番号列」の列番号（1始まり）。
// null のときは、テンプレートの11〜40行目が 1〜30 の連番になっている列を自動で探す
const PDF_NUMBER_COL = null;

// 変更監視の対象シート（これらのシートの編集時にサーバーキャッシュを更新する）
const CACHE_TARGET_SHEETS = [
  DATA_SHEETS.SETTINGS.SHEET,
  DATA_SHEETS.SEL_GOUHI.SHEET,
  DATA_SHEETS.SEL_KEITAI.SHEET,
  DATA_SHEETS.TEACHERS.SHEET,
  DATA_SHEETS.STUDENTS.SHEET
];

// 処理時間の計測用ヘルパー。lap(工程名) で前回からの経過ミリ秒を記録し、report() で1行にまとめてログへ出す。
// 計測が不要になったら、呼び出し側（timer.lap / timer.report）を消すだけでよい。
function createLapTimer_(label) {
  const start = Date.now();
  let last = start;
  const laps = [];
  return {
    lap(step) {
      const now = Date.now();
      laps.push(`${step}=${now - last}ms`);
      last = now;
    },
    report() {
      console.log(`[${label}] 合計 ${Date.now() - start}ms | ${laps.join(' | ')}`);
    }
  };
}

//================================================================================
// 1-2. 汎用ヘルパー関数
//================================================================================
// 文字列をブール値に変換する(Sheet APIでbooleanの戻り値は文字列なので)
const isTrue = (val) => {
  return String(val).toUpperCase() === 'TRUE';
}

// 日付フォーマット変換ヘルパー
function convertIfDate_(data, format) {
  if (Object.prototype.toString.call(data) === '[object Date]') {
    data = Utilities.formatDate(data, 'Asia/Tokyo', format);
  }
  return data
}

// Benesseインポート用：基準年度計算
// 4月〜12月は同年、1月〜3月は前年を基準とする（年度の開始年）
function calculateBaseYear_(date) {
  const year = date.getFullYear();
  const month = date.getMonth(); // 0-11
  // 4月(3)より後は同年、それ以外(1-3月)は前年
  return (month >= 3) ? year : year - 1;
}

// Benesseインポート用：日付フォーマット変換
function formatBenesseDate_(mmdd, baseYear) { // baseYearは4桁の年度
  if (!mmdd || String(mmdd) === "0000" || String(mmdd).length !== 4) {
    return '';
  }
  const str = String(mmdd);
  const month = parseInt(str.substring(0, 2), 10);
  const day = parseInt(str.substring(2), 10);
  // 4月〜12月は年度、1月〜3月は年度+1
  const year = (month > 3) ? baseYear : baseYear + 1;
  return `${year}/${month}/${day}`;
}

// カラム数から列文字(A, B, ..., Z, AA, AB, AC, ..., ZZ, AAA, AAB, ...）を取得するヘルパー
function getColLetter_(n) {
  let column = "";
  while (n > 0) {
    let remainder = (n - 1) % 26;
    column = String.fromCharCode(65 + remainder) + column;
    n = Math.trunc((n - remainder) / 26);
  }
  return column;
}

/**
 * シート定義からAPIリクエスト情報を生成
 * @param {Object} sheetDef - DATA_SHEETS のエントリ
 * @returns {Object} { id: spreadsheetId, range: rangeString }
 */
function makeSheetApiRequest_(sheetDef) {
  const activeSpreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  const id = activeSpreadsheet.getId();
  const name = sheetDef.SHEET;
  const cols = sheetDef.COLS;
  let range = `'${name}'`;
  if (cols > 0) {
    const letter = getColLetter_(cols);
    range += `!A:${letter}`;
  }
  return { id: id, range: range };
}

//================================================================================
// 2. トリガー・エントリポイント (Triggers)
//================================================================================
// Webアプリとしてのエントリポイント (doGet)
function doGet(e) {
  try {
    const settings = getSettings_();
    const htmlTemplate = HtmlService.createTemplateFromFile('index');
    const html = htmlTemplate.evaluate();
    html.setTitle(settings.pageTitle);
    //html.setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
    //html.addMetaTag('viewport', 'width=device-width, user-scalable=no, initial-scale=1');
    return html;
  } catch (err) {
    // 設定シートの取得に失敗した場合など。空の設定で画面を表示せず、エラーを表示する
    logErrorToSheet_('doGet', err.message, err.stack);
    console.error('doGetでエラー: ' + err);
    const escaped = String(err.message || err).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return HtmlService.createHtmlOutput(
      '<p>データを取得できなかったため、画面を表示できません。<br>しばらくしてから、もう一度開き直してください。</p>' +
      '<p style="color:#666;font-size:12px">エラー内容: ' + escaped + '</p>'
    ).setTitle('エラー');
  }
}

function includeFile_(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

// スプレッドシートを開いたときのメニュー追加 (onOpen)
function onOpen() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  const entries = [{
    name: "校内DB用データ生成",
    functionName: "createData_"
  },
  {
    name: "削除レコード完全削除",
    functionName: "queryDeleteMarkedRows_"
  },
  {
    name: "Bennese大学データインポート",
    functionName: "importUniversityData_"
  },
  {
    name: "大学データクリア",
    functionName: "clearUniversityData_"
  },
    null, // セパレータ
  {
    name: "全キャッシュ更新",
    functionName: "warmUpAllCache_"
  },
  {
    name: "キャッシュ更新トリガー設定",
    functionName: "setupTriggers_"
  }
  ];
  spreadsheet.addMenu("管理者メニュー", entries);
}

function onEdit_(e) {
  if (!e) return;
  // Simple trigger では Advanced Google Services(Sheets API) を利用できないため、
  // インストール型トリガー(=FULL) のときのみキャッシュ更新を実行する。
  if (e.authMode !== ScriptApp.AuthMode.FULL) return;
  checkAndUpdateCache_(e.range.getSheet().getName());
}

function onChange_(e) {
  if (!e) return;
  // Simple trigger では Advanced Google Services(Sheets API) を利用できないため、
  // インストール型トリガー(=FULL) のときのみキャッシュ更新を実行する。
  if (e.authMode !== ScriptApp.AuthMode.FULL) return;
  const sheet = e.source.getActiveSheet();
  if (sheet) {
    checkAndUpdateCache_(sheet.getName());
  }
}

function checkAndUpdateCache_(sheetName) {
  if (CACHE_TARGET_SHEETS.includes(sheetName)) {
    // ※ Sheets APIを使用しているため、onEditはインストーラブルトリガーとして設定する必要があります
    try {
      warmUpCache_(sheetName);
    } catch (e) {
      logErrorToSheet_('checkAndUpdateCache_', e.message, e.stack);
      console.error(`キャッシュ更新エラー(${sheetName}): ${e.message}`);
    }
  }
  // 大学データシートが変更された場合、シリアル番号を自動インクリメント
  if (sheetName === DATA_SHEETS.DAIGAKU.SHEET) {
    try {
      incrementUniversitySerial_();
    } catch (e) {
      logErrorToSheet_('incrementUniversitySerial_', e.message, e.stack);
      console.error(`シリアル番号更新エラー: ${e.message}`);
    }
  }
}

// 大学データシリアル番号のインクリメント（設定シートセルB5の整数値をインクリメントする）
function incrementUniversitySerial_() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(DATA_SHEETS.SETTINGS.SHEET);
  if (!sheet) {
    throw new Error('設定シートが見つかりません');
  }
  const serialCell = sheet.getRange('B5');
  const currentSerial = parseInt(serialCell.getValue()) || 0;
  const newSerial = currentSerial + 1;
  serialCell.setValue(newSerial);
  SpreadsheetApp.flush();
  try {
    warmUpCache_(DATA_SHEETS.SETTINGS.SHEET);
  } catch (e) {
    logErrorToSheet_('warmUpCache_(SETTINGS)', e.message, e.stack);
    console.error('設定シートキャッシュ更新エラー: ' + e);
  }
  return newSerial;
}

// キャッシュ更新トリガーの設定
function setupTriggers_() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  // 既存のトリガーを削除（重複防止）
  const triggers = ScriptApp.getProjectTriggers();
  triggers.forEach(trigger => {
    const handlerFunction = trigger.getHandlerFunction();
    // 現在の関数名に加え、v2.5.3 以前の関数名（アンダースコアなし）で登録済みのトリガーも削除する
    const handlerNames = ['onEdit_', 'onChange_', 'warmUpAllCache_', 'deleteMarkedRows_', 'onEdit', 'onChange', 'warmUpAllCache', 'deleteMarkedRows'];
    if (handlerNames.includes(handlerFunction)) {
      ScriptApp.deleteTrigger(trigger);
    }
  });
  // onEdit トリガー（編集時）
  ScriptApp.newTrigger('onEdit_')
    .forSpreadsheet(spreadsheet)
    .onEdit()
    .create();
  // onChange トリガー（変更時）
  ScriptApp.newTrigger('onChange_')
    .forSpreadsheet(spreadsheet)
    .onChange()
    .create();
  // 3時間ごとのキャッシュ更新トリガー
  ScriptApp.newTrigger('warmUpAllCache_')
    .timeBased()
    .everyHours(3)
    .create();
  // deleteMarkedRows
  ScriptApp.newTrigger('deleteMarkedRows_')
    .timeBased()
    .everyHours(3)
    .create();
  const ui = SpreadsheetApp.getUi();
  ui.alert(
    "トリガー設定完了",
    "キャッシュ更新トリガーの設定が完了しました。\n\n設定されたトリガー:\n- 編集時（onEdit_）\n- 変更時（onChange_）\n- 3時間ごと（warmUpAllCache_）\n- 3時間ごと（deleteMarkedRows_）",
    ui.ButtonSet.OK
  );
}

//================================================================================
// 3. クライアント連携関数 ※google.script.run から呼び出される関数群
//================================================================================

//--------------------------------------------------------------------------------
// 3-1. 初期データ取得
//--------------------------------------------------------------------------------
// 初期データの取得 (アプリ起動時) - Google Sheets API (batchGet)を使用
function getInitialData() {
  const myMailAddress = Session.getActiveUser().getEmail();
  try {
    // 取得する対象の定義
    const targetSheets = [
      DATA_SHEETS.SEL_KEITAI,
      DATA_SHEETS.SEL_GOUHI,
      DATA_SHEETS.STUDENTS,
      DATA_SHEETS.TEACHERS,
      DATA_SHEETS.SETTINGS
    ];
    // キャッシュを活用してデータを取得
    // 定義オブジェクトの配列を直接渡す
    const dataList = getBatchSheetDataWithCache_(targetSheets);
    // データの抽出 (値がない場合は空配列)
    // 1行目はヘッダーなので、2行目以降のデータを取得
    const examTypeOptions = (dataList[0] || []).slice(1).map(row => row[0] || '');
    const resultOptions = (dataList[1] || []).slice(1).map(row => row[GOUHI_DATA.RESULT] || '');
    const allStudentsData = dataList[2] || []; // 直接配列として扱う
    const studentData = allStudentsData.find(row => row[STUDENT_DATA.MAIL_ADDR] === myMailAddress);
    const allTeachersData = dataList[3] || [];  // 直接配列として扱う
    const teacherData = allTeachersData.find(row => row[TEACHER_DATA.MAIL_ADDR] === myMailAddress);
    // 設定データの取得 (getBatchSheetDataWithCache_でキャッシュ済み)
    const settings = getSettings_();
    let allData = {};
    if (studentData) {
      // 生徒モード
      allData = {
        headerTitle: settings.pageTitle,
        inputEnable: settings.inputEnable,
        myMailAddress: myMailAddress,
        userRole: 'student',
        studentStructure: STUDENT_DATA,
        examStructure: EXAM_DATA,
        universityStructure: UNIVERSITY_DATA,
        examMaxCount: settings.inputMax,
        examTypeOptions: examTypeOptions,
        resultOptions: resultOptions,
        teacherData: [],
        studentsData: [],
        studentData: studentData, // データを送信（1次元配列）
        examData: [], // 空配列：後で取得
        universityCodeSerial: settings.daigakuSerial
      }
    } else if (teacherData) {
      // 教員モード
      allData = {
        headerTitle: settings.pageTitle,
        inputEnable: true,
        myMailAddress: myMailAddress,
        userRole: 'teacher',
        studentStructure: STUDENT_DATA,
        examStructure: EXAM_DATA,
        universityStructure: UNIVERSITY_DATA,
        examMaxCount: settings.inputMax,
        examTypeOptions: examTypeOptions,
        resultOptions: resultOptions,
        teacherData: teacherData, // データを送信（1次元配列）
        studentsData: [], // 空配列：後で取得
        studentData: [],
        examData: [],
        universityCodeSerial: settings.daigakuSerial
      }
    } else {
      // ゲスト/権限なし
      allData = {
        headerTitle: settings.pageTitle,
        inputEnable: false,
        myMailAddress: myMailAddress,
        userRole: '',
        studentStructure: [],
        examStructure: [],
        universityStructure: [],
        examMaxCount: 0,
        examTypeOptions: [],
        resultOptions: [],
        teacherData: [],
        studentsData: [],
        studentData: [],
        examData: [],
        universityCodeSerial: settings.daigakuSerial
      }
    }
    return JSON.stringify(allData);
  } catch (e) {
    logErrorToSheet_('getInitialData', e.message, e.stack);
    console.error('getInitialDataでエラー: ' + e);
    //    throw new Error('作成者に連絡してください。' + e.message); // デバッグ用
    throw new Error('作成者に連絡してください。');
  }
}

//--------------------------------------------------------------------------------
// 3-2. マスタデータ取得
//--------------------------------------------------------------------------------
// 生徒一覧取得（教員モード用） - API使用
function getStudentsList() {
  try {
    if (!isTeacherUser_(Session.getActiveUser().getEmail())) {
      throw new Error("権限がありません。教員アカウントでアクセスしてください。");
    }
    // キャッシュ確認
    const allStudentsData = getSheetDataApiWithCache_(DATA_SHEETS.STUDENTS) || [];
    return JSON.stringify(allStudentsData.slice(1)); // ヘッダーを除去して返却
  } catch (e) {
    logErrorToSheet_('getStudentsList', e.message, e.stack);
    console.error('getStudentsListでエラー: ' + e);
    if (e.message && e.message.includes('権限がありません')) {
      throw e;
    }
    throw new Error('作成者に連絡してください。');
  }
}

// 大学データの送信 (検索用)
function getUniversityDataList() {
  try {
    // 検索用（軽量）データを取得
    const data = getSheetDataApi_(DATA_SHEETS.DAIGAKU_SEARCH).slice(1); // 取得に失敗した場合は例外になり、下の catch でログ記録・エラー応答になる
    const jsonString = JSON.stringify(data);
    // JSON文字列をBlobに変換してgzip圧縮
    const blob = Utilities.newBlob(jsonString, 'text/plain', 'data.json');
    const compressed = Utilities.gzip(blob);
    const compressedBytes = compressed.getBytes();
    // Base64エンコード
    const base64 = Utilities.base64Encode(compressedBytes);
    return base64;
  } catch (e) {
    logErrorToSheet_('getUniversityDataList', e.message, e.stack);
    console.error('getUniversityDataListでエラー: ' + e);
    throw new Error('作成者に連絡してください。');
  }
}

//--------------------------------------------------------------------------------
// 3-3. 受験データ操作 (取得・保存)
//--------------------------------------------------------------------------------
// 受験データのみの送信 (更新後など) - API使用
function getExamDataList(mailAddr = Session.getActiveUser().getEmail()) {
  try {
    if (!isValidUser_(mailAddr)) {
      throw new Error("不正なアクセスです。他人の受験データは閲覧できません。");
    }
    const activeSpreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const spreadsheetId = activeSpreadsheet.getId();
    // 受験データ全体を取得 (A1からH列まで)
    const rangeName = `'${DATA_SHEETS.JUKEN_DB.SHEET}'!A1:H`;
    const response = Sheets.Spreadsheets.Values.get(spreadsheetId, rangeName);
    const allExamData = response.values || [];
    // フィルタリング
    const examData = allExamData.filter(row => row[EXAM_DATA.MAIL_ADDR] === mailAddr && isTrue(row[EXAM_DATA.DEL_FLAG]) !== true);
    // 注意：DEL_FLAGとSHINGAKUは文字列のままフロントエンドに渡される
    return JSON.stringify(examData);
  } catch (e) {
    logErrorToSheet_('getExamDataList', e.message, e.stack);
    console.error('getExamDataListでエラー: ' + e);
    if (e.message && e.message.includes('不正なアクセス')) {
      throw e;
    }
    throw new Error('作成者に連絡してください。');
  }
}

// 提出状況の集計（教員モード用）
// 受験校DBを走査し、生徒ごとの [受験校数, 合格数, 進学先名] を返す
// 戻り値: JSON文字列 { "メールアドレス": [受験校数, 合格数, "進学先名"], ... }
function getSubmissionSummary() {
  try {
    if (!isTeacherUser_(Session.getActiveUser().getEmail())) {
      throw new Error('権限がありません。');
    }
    const req = makeSheetApiRequest_(DATA_SHEETS.JUKEN_DB);
    const response = Sheets.Spreadsheets.Values.get(req.id, req.range);
    const rows = (response.values || []).slice(1); // ヘッダー行を除去
    const passSet = getPassResultSet_();
    const summary = {};
    rows.forEach(row => {
      if (isTrue(row[EXAM_DATA.DEL_FLAG])) return; // 論理削除済みは除外
      const mail = row[EXAM_DATA.MAIL_ADDR];
      if (!mail) return;
      if (!summary[mail]) summary[mail] = [0, 0, ''];
      const s = summary[mail];
      s[0]++; // 受験校数
      if (passSet.has(String(row[EXAM_DATA.GOUHI] || ''))) s[1]++; // 合格数（フラグ=1の合否名）
      if (isTrue(row[EXAM_DATA.SHINGAKU])) s[2] = row[EXAM_DATA.DAIGAKU_NAME] || ''; // 進学先
    });
    return JSON.stringify(summary);
  } catch (e) {
    logErrorToSheet_('getSubmissionSummary', e.message, e.stack);
    console.error('getSubmissionSummaryでエラー: ' + e);
    if (e.message && e.message.includes('権限')) {
      throw e;
    }
    throw new Error('作成者に連絡してください。');
  }
}

//
// 受験データの保存 (バリデーション付き・最適化版)
//
function sendExamData(strJuken, mailAddr = Session.getActiveUser().getEmail()) {
  const lock = LockService.getDocumentLock();
  let hasLock = false;
  try {
    // ===== 事前チェック（ロック取得の前）=====
    if (!isValidUser_(mailAddr)) { // バリデーション
      throw new Error("保存権限がありません。不正なアクセスの可能性があります。");
    }
    const settings = getSettings_();
    if (!isTeacherUser_() && String(settings.inputEnable).toLowerCase() !== "true") {
      throw new Error("現在は入力期間外のため、データを保存できません。");
    }
    //const examInputData = JSON.parse(strJuken) || [];
    const parsedInput = JSON.parse(strJuken) || [];
    // 大学コードが空の行は登録対象外（保存せず、バリデーション・登録数にも含めない）
    const examInputData = Array.isArray(parsedInput) ? parsedInput.filter(row => row && String(row[EXAM_DATA.DAIGAKU_CODE] ?? '').trim() !== '') : parsedInput;
    const activeExamData = examInputData.filter(row => isTrue(row[EXAM_DATA.DEL_FLAG]) !== true); // 削除フラグが立っていないデータのみを抽出してバリデーション
    validateInputData_(activeExamData);
    const currentDate = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy/MM/dd HH:mm:ss');
    hasLock = lock.tryLock(10000);
    if (!hasLock) {
      throw new Error('他のユーザーが編集中です。少し待ってから再度お試しください。');
    }
    const activeSpreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const spreadsheetId = activeSpreadsheet.getId();
    // ===== STEP 1: 既存データの取得 =====
    // メールアドレスでフィルタリングして対象レコードを取得
    const indexRange = `'${DATA_SHEETS.JUKEN_DB.SHEET}'!B2:D`;
    const mailResponse = Sheets.Spreadsheets.Values.get(spreadsheetId, indexRange);
    const mailValues = mailResponse.values || [];
    const matchedRowIndices = [];
    mailValues.forEach((row, index) => {
      if (row[0] === mailAddr) {
        matchedRowIndices.push(index + 2); // 実際の行番号
      }
    });
    // 既存データをMapで管理: Map<大学コード, Array<{rowIndex, data}>>
    const existingDataMap = new Map();
    if (matchedRowIndices.length > 0) {
      const sheetName = DATA_SHEETS.JUKEN_DB.SHEET;
      const ranges = matchedRowIndices.map(rowIndex =>
        `'${sheetName}'!A${rowIndex}:H${rowIndex}`
      );
      const batchResponse = Sheets.Spreadsheets.Values.batchGet(spreadsheetId, {
        ranges: ranges
      });
      const valueRanges = batchResponse.valueRanges || [];
      valueRanges.forEach((valueRange, i) => {
        if (valueRange.values && valueRange.values.length > 0) {
          const rowValues = valueRange.values[0];
          const rowIndex = matchedRowIndices[i];
          const daigakuCode = String(rowValues[EXAM_DATA.DAIGAKU_CODE] || '');
          if (daigakuCode) {
            if (!existingDataMap.has(daigakuCode)) {
              existingDataMap.set(daigakuCode, []);
            }
            existingDataMap.get(daigakuCode).push({
              rowIndex: rowIndex,
              data: rowValues
            });
          }
        }
      });
    }
    // ===== STEP 2: 入力データの処理 =====
    const dataToAdd = [];      // 新規追加データ
    const dataToUpdate = [];   // 更新データ (ValueRange objects)
    const processedCodes = new Set(); // 処理済み大学コード
    examInputData.forEach(inputRow => {
      const daigakuCode = String(inputRow[EXAM_DATA.DAIGAKU_CODE] || '').trim();
      if (!daigakuCode) return;
      const isDeleteRequest = isTrue(inputRow[EXAM_DATA.DEL_FLAG]);
      const existingRecords = existingDataMap.get(daigakuCode);
      if (existingRecords && existingRecords.length > 0) { // ---- 既存データがある場合 ----
        if (isDeleteRequest) { // A. 削除リクエスト → すべて論理削除
          existingRecords.forEach(record => {
            const range = `'${DATA_SHEETS.JUKEN_DB.SHEET}'!A${record.rowIndex}:C${record.rowIndex}`;
            dataToUpdate.push({
              range: range,
              values: [[currentDate, mailAddr, true]]
            });
          });
        } else { // B. 更新リクエスト → 最初の1件を更新、残りは論理削除
          const targetRecord = existingRecords[0];
          for (let i = 1; i < existingRecords.length; i++) { // 重複レコード(2件目以降)を論理削除
            const dupRecord = existingRecords[i];
            const range = `'${DATA_SHEETS.JUKEN_DB.SHEET}'!A${dupRecord.rowIndex}:C${dupRecord.rowIndex}`;
            dataToUpdate.push({
              range: range,
              values: [[currentDate, mailAddr, true]]
            });
          }
          // メインレコードの更新チェック
          const existingData = targetRecord.data;
          const isChanged =
            String(existingData[EXAM_DATA.GOUHI] || '') !== String(inputRow[EXAM_DATA.GOUHI] || '') ||
            String(existingData[EXAM_DATA.KEITAI] || '') !== String(inputRow[EXAM_DATA.KEITAI] || '') ||
            isTrue(existingData[EXAM_DATA.SHINGAKU]) !== isTrue(inputRow[EXAM_DATA.SHINGAKU]) ||
            isTrue(existingData[EXAM_DATA.DEL_FLAG]) !== false; // 削除済みからの復帰
          if (isChanged) {
            const updateRow = [
              currentDate,                                      // TIME_STAMP
              mailAddr,                                         // MAIL_ADDR
              false,                                            // DEL_FLAG
              daigakuCode,                                      // DAIGAKU_CODE
              inputRow[EXAM_DATA.DAIGAKU_NAME] || '',          // DAIGAKU_NAME
              inputRow[EXAM_DATA.GOUHI] || '',                 // GOUHI
              inputRow[EXAM_DATA.KEITAI] || '',                // KEITAI
              isTrue(inputRow[EXAM_DATA.SHINGAKU])             // SHINGAKU
            ];
            const range = `'${DATA_SHEETS.JUKEN_DB.SHEET}'!A${targetRecord.rowIndex}:H${targetRecord.rowIndex}`;
            dataToUpdate.push({
              range: range,
              values: [updateRow]
            });
          }
        }
        processedCodes.add(daigakuCode);
      } else {
        if (!isDeleteRequest) { // ---- 既存データがない場合 ----
          const newRow = [ // C. 新規追加
            currentDate,                                      // TIME_STAMP
            mailAddr,                                         // MAIL_ADDR
            false,                                            // DEL_FLAG
            daigakuCode,                                      // DAIGAKU_CODE
            inputRow[EXAM_DATA.DAIGAKU_NAME] || '',          // DAIGAKU_NAME
            inputRow[EXAM_DATA.GOUHI] || '',                 // GOUHI
            inputRow[EXAM_DATA.KEITAI] || '',                // KEITAI
            isTrue(inputRow[EXAM_DATA.SHINGAKU])             // SHINGAKU
          ];
          dataToAdd.push(newRow);
        }
      }
    });
    // ===== STEP 3: 入力に含まれない既存データを論理削除 =====
    existingDataMap.forEach((records, daigakuCode) => {
      if (!processedCodes.has(daigakuCode)) { // 入力データに含まれていない既存レコードはすべて論理削除
        records.forEach(record => { // 既に論理削除されている場合はスキップ
          if (isTrue(record.data[EXAM_DATA.DEL_FLAG]) !== true) {
            const range = `'${DATA_SHEETS.JUKEN_DB.SHEET}'!A${record.rowIndex}:C${record.rowIndex}`;
            dataToUpdate.push({
              range: range,
              values: [[currentDate, mailAddr, true]]
            });
          }
        });
      }
    });
    // ===== STEP 4: データベースへの反映 =====
    // 4-1. 更新の一括実行 (batchUpdate)
    if (dataToUpdate.length > 0) {
      Sheets.Spreadsheets.Values.batchUpdate({
        valueInputOption: 'USER_ENTERED',
        data: dataToUpdate
      }, spreadsheetId);
    }
    // 4-2. 新規データの追加 (append)
    if (dataToAdd.length > 0) {
      const range = `'${DATA_SHEETS.JUKEN_DB.SHEET}'!A1`;
      Sheets.Spreadsheets.Values.append({
        range: range,
        majorDimension: 'ROWS',
        values: dataToAdd
      }, spreadsheetId, range, { valueInputOption: 'USER_ENTERED' });
    }
    // ===== STEP 5: 最新データを返却 =====
    return getExamDataList(mailAddr);
  } catch (e) {
    logErrorToSheet_('sendExamData', e.message, e.stack);
    console.error('sendExamDataでエラー: ' + e);
    // 利用者に伝えるメッセージ（権限・入力期間・入力内容の不備・ロック競合）は、そのまま返す
    if (e.message && /保存権限|他のユーザーが編集中|入力期間外|データ形式が不正|登録可能件数|は不正です/.test(e.message)) {
      throw e;
    } else {
      throw new Error('データの保存に失敗しました。時間をおいて再度お試しください。');
    }
  } finally {
    if (hasLock) {
      try {
        lock.releaseLock();
      } catch (e) {
        console.warn('ロックの解放に失敗しました:', e);
      }
    }
  }
}

//--------------------------------------------------------------------------------
// 3-4. PDF作成・メール送信
//--------------------------------------------------------------------------------
// PDF作成・メール送信 (調査書交付願)。受験校DB・大学データは全件を読まず、対象の生徒の行・受験校の大学コードの行だけを Sheets API で取得する
// 受験校が PDF_ROWS_PER_PAGE を超える場合は、テンプレートシートをページ数分複製し、ページごとに別のPDFとして添付する
function sendPdf(mailAddr = Session.getActiveUser().getEmail()) {

  const timer = createLapTimer_('sendPdf'); // 計測：各工程の所要時間
  let ssOutput = null;
  let ssOutputID = null;
  try {
    if (!isValidUser_(mailAddr)) {
      throw new Error("不正なアクセスです。他人のPDFは発行できません。");
    }
    timer.lap('権限チェック');
    // 受験データ
    const activeSpreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const crrDate = new Date();
    const suffix = Utilities.formatDate(crrDate, 'Asia/Tokyo', 'yyyyMMddHHmmss');
    const ssName = '調査書交付願' + suffix; // 一時ファイル名
    // 一時ファイルを作成
    ssOutput = SpreadsheetApp.create(ssName);
    ssOutputID = ssOutput.getId();

    timer.lap('一時スプレッドシート作成');

    const srcsheet = activeSpreadsheet.getSheetByName(DATA_SHEETS.PDF_TEMPLATE.SHEET);
    // 生徒データ
    const sheetStudents = activeSpreadsheet.getSheetByName(DATA_SHEETS.STUDENTS.SHEET);
    const mailList = sheetStudents.getRange(1, 1, sheetStudents.getLastRow(), 1).getValues().flat();

    timer.lap('学籍データ取得');

    const idx = mailList.indexOf(mailAddr);
    if (idx < 0) { // 未登録（-1）のまま getRange(idx + 1 = 0, ...) を呼ぶとエラーになる
      throw new Error('学籍データに対象のメールアドレスが登録されていません。');
    }
    const studentData = [];
    const colsStudent = sheetStudents.getLastColumn();
    studentData.push(sheetStudents.getRange(1, 1, 1, colsStudent).getValues().flat());
    studentData.push(sheetStudents.getRange(idx + 1, 1, 1, colsStudent).getValues().flat());
    // 受験データ（対象の生徒の行だけを取得し、論理削除の行を除く）
    const examResult = getExamRowsByMailAddr_(mailAddr);
    const examData = examResult.rows.filter(row => isTrue(row[EXAM_DATA.DEL_FLAG]) !== true);

    timer.lap(`受験校DB検索・取得（全${examResult.scanned}行 → ${examData.length}校）`);

    const pageCount = Math.max(1, Math.ceil(examData.length / PDF_ROWS_PER_PAGE));
    if (pageCount > PDF_MAX_PAGES) {
      throw new Error(`受験校数が上限（${PDF_ROWS_PER_PAGE * PDF_MAX_PAGES}校）を超えているため、調査書交付願を作成できません。`);
    }
    // 大学データ（受験校の大学コードに該当する行だけを取得）
    const universityResult = getUniversityRowsByCodes_(examData.map(row => row[EXAM_DATA.DAIGAKU_CODE]));
    const universityRows = universityResult.rows;

    timer.lap(`大学データ検索・取得（全${universityResult.scanned}行 → ${universityRows.length}件）`);

    // ページ数分テンプレートを複製して書き込み（1シート = 1ページ）
    const sheetIds = [];
    for (let p = 0; p < pageCount; p++) {
      const sheetPage = srcsheet.copyTo(ssOutput);
      sheetPage.setName('p' + (p + 1));
      sheetIds.push(sheetPage.getSheetId());

      timer.lap(`p${p + 1} テンプレート複製`);

      const offset = p * PDF_ROWS_PER_PAGE;
      fillPdfPage_(sheetPage, crrDate, studentData, examData.slice(offset, offset + PDF_ROWS_PER_PAGE), universityRows, offset);

      timer.lap(`p${p + 1} データ書込`);

    }
    SpreadsheetApp.flush();

    timer.lap('設定取得');

    // メール送信
    const settings = getSettings_();
    const title = `${settings.mailTitle || settings.pageTitle}-${studentData[1][STUDENT_DATA.NAME]}`; // 件名: メール件名（設定シート7行目）。空欄のときはページタイトル
    const message = settings.mailMessage;
    const attachmentfiles = [];
    sheetIds.forEach((gid, i) => {
      const blob = createSheetPDF_(ssName, ssOutputID, gid, true);
      attachmentfiles.push(pageCount > 1 ? blob.setName(`${ssName}_${i + 1}.pdf`) : blob);

      timer.lap(`p${i + 1} PDF出力`);

    });
    GmailApp.sendEmail(Session.getActiveUser().getEmail(), title, message, {
      name: settings.mailSenderName || '管理者',
      attachments: attachmentfiles
    });

    timer.lap('メール送信');

  } catch (e) {
    logErrorToSheet_('sendPdf', e.message, e.stack);
    console.error('sendPdfでエラー: ' + e);
    if (e.message && (e.message.includes('不正なアクセス') || e.message.includes('学籍データに対象') || e.message.includes('受験校数が上限'))) {
      throw e;
    }
    throw new Error('作成者に連絡してください。');
  } finally {
    if (ssOutputID) {
      try {
        DriveApp.getFileById(ssOutputID).setTrashed(true); // setTrashed(trashed: Boolean)
      } catch (e) {
        console.warn("一時ファイルの削除に失敗しました: " + ssOutputID);
      }

      timer.lap('一時ファイル削除');

    }

    timer.report(); // 成功・失敗にかかわらず、ここまでの所要時間を出力

  }
}

// スプレッドシートのPDF化ヘルパー
// PDFテンプレートの1シート（1ページ分）に、日時・生徒情報・受験データを書き込む
// offset: このページの先頭が全体の何校目か（0始まり）
function fillPdfPage_(sheet, crrDate, studentData, pageExamData, universityRows, offset) {
  // 2ページ目以降は番号を振り直す（2ページ目は31〜、3ページ目は61〜）
  if (offset > 0) {
    const numberCol = PDF_NUMBER_COL || findPdfNumberCol_(sheet);
    if (numberCol > 0) {
      const numbers = Array.from({ length: PDF_ROWS_PER_PAGE }, (_, i) => [offset + i + 1]);
      sheet.getRange(11, numberCol, PDF_ROWS_PER_PAGE, 1).setValues(numbers);
    }
  }
  // 日時埋め込み
  const dateRange = sheet.getRange("P2");
  dateRange.setNumberFormat('@');
  dateRange.setHorizontalAlignment('right');
  dateRange.setValue(Utilities.formatDate(crrDate, 'Asia/Tokyo', 'yyyy年MM月dd日 HH時mm分'));
  // 生徒データ埋め込み
  const pRange = sheet.getRange('G4:P8');
  let setDataList = pRange.getValues();
  for (let i = 0; i < studentData[0].length; i++) {
    setDataList = setDataList.map(record => record.map(value => String(value).replace('${' + studentData[0][i] + '}', convertIfDate_(studentData[1][i], 'yyyy/MM/dd'))));
  }
  pRange.setNumberFormat('@');
  pRange.setValues(setDataList);
  // 受験データ埋め込み
  const jRange = sheet.getRange("A11:F40");
  const arrOutput = jRange.getValues();
  pageExamData.forEach((exam, i) => {
    const universityCode = exam[EXAM_DATA.DAIGAKU_CODE];
    const universityData = universityRows.find(arr => String(arr[UNIVERSITY_DATA.CODE]) === String(universityCode));
    if (universityData) {
      arrOutput[i][0] = universityCode;
      arrOutput[i][1] = universityData[UNIVERSITY_DATA.NAME];
      arrOutput[i][2] = exam[EXAM_DATA.KEITAI];
      arrOutput[i][3] = universityData[UNIVERSITY_DATA.DAY_EXAM];
      arrOutput[i][4] = universityData[UNIVERSITY_DATA.DAY_ANNOUNCE];
      arrOutput[i][5] = universityData[UNIVERSITY_DATA.DAY_PROCEDURE];
    }
  });
  jRange.setValues(arrOutput);
}

// テンプレートの番号列（11〜40行目が 1〜30 の連番になっている列）の列番号（1始まり）を返す。見つからなければ 0
// ※ 受験データを書き込む前のシートで呼ぶこと
function findPdfNumberCol_(sheet) {
  const lastCol = Math.min(sheet.getLastColumn(), 26);
  if (lastCol < 1) return 0;
  const values = sheet.getRange(11, 1, PDF_ROWS_PER_PAGE, lastCol).getValues();
  for (let c = 0; c < lastCol; c++) {
    let isSerial = true;
    for (let r = 0; r < PDF_ROWS_PER_PAGE; r++) {
      if (values[r][c] === '' || Number(values[r][c]) !== r + 1) {
        isSerial = false;
        break;
      }
    }
    if (isSerial) return c + 1;
  }
  return 0;
}

// スプレッドシートのPDF化ヘルパー（指定シート gid を1ページ分のPDFにする）
function createSheetPDF_(ssName, ssID, sheetID, portrait) {
  const token = ScriptApp.getOAuthToken();
  const pdfoptions = `&format=pdf&portrait=${portrait}&size=A4&fitw=true&gridlines=false`;
  const url = `https://docs.google.com/spreadsheets/d/${ssID}/export?gid=${sheetID}${pdfoptions}`;
  const res = UrlFetchApp.fetch(url, {
    headers: { 'Authorization': `Bearer ${token}` },
    muteHttpExceptions: true
  });
  if (res.getResponseCode() !== 200) {
    const detail = res.getContentText().replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').slice(0, 300);
    throw new Error(`PDF出力に失敗しました (HTTP ${res.getResponseCode()}) gid=${sheetID} 応答=${detail}`);
  }
  return res.getBlob().setName(`${ssName}.pdf`);
}

//================================================================================
// 4. 設定・権限・バリデーション (Settings, Authorization & Validation)
//================================================================================
// 設定データの取得
function getSettings_() {
  const values = (getSheetDataApiWithCache_(DATA_SHEETS.SETTINGS) || []).slice(1);
  return {
    pageTitle: values[0] ? values[0][1] : "",
    inputMax: values[1] ? values[1][1] : 0,
    inputEnable: values[2] ? isTrue(values[2][1]) : false, // APIの戻り値は文字列
    daigakuSerial: values[3] ? values[3][1] : "",
    mailSenderName: values[4] ? String(values[4][1]).trim() : "",
    mailTitle: values[5] ? values[5][1] : "",
    mailMessage: values[6] ? values[6][1] : ""
  };
}

// 合格扱いの合否名Setを取得（合否選択肢シートのB列フラグ=1の行）
function getPassResultSet_() {
  if (passResultSet) return passResultSet;
  const rows = (getSheetDataApiWithCache_(DATA_SHEETS.SEL_GOUHI) || []).slice(1); // ヘッダー除去
  passResultSet = new Set(
    rows
      .filter(row => String(row[GOUHI_DATA.RESULT_FLAG] ?? '').trim() === RESULT_FLAG_VALUE.PASS) // 末尾の空セルは省略されるため ?? で保護
      .map(row => String(row[GOUHI_DATA.RESULT] ?? ''))
      .filter(label => label !== '')
  );
  return passResultSet;
}

// 指定のメールアドレスが教員（職員データに登録済み）かを判定
function isTeacherUser_(mailAddr = Session.getActiveUser().getEmail()) {
  const allTeachersData = (getSheetDataApiWithCache_(DATA_SHEETS.TEACHERS) || []).slice(1);
  return allTeachersData.some(row => row[TEACHER_DATA.MAIL_ADDR] === mailAddr);
}

// 権限チェック用ヘルパー (本人が操作しているか、または教員が操作しているかを確認)
function isValidUser_(targetMailAddr) {
  const currentUser = Session.getActiveUser().getEmail();
  // 1. 自分自身のデータを保存しようとしている場合はOK
  if (currentUser === targetMailAddr) {
    return true;
  }
  // 2. 他人のデータを保存しようとしている場合、実行者が「教員」かチェック
  return isTeacherUser_(currentUser);
}

// 入力データ整合性チェック用ヘルパー
function validateInputData_(data) {
  const maxCount = getSettings_().inputMax;
  const allowedResults = (getSheetDataApiWithCache_(DATA_SHEETS.SEL_GOUHI) || []).slice(1).map(row => row[GOUHI_DATA.RESULT] || "");
  const allowedTypes = (getSheetDataApiWithCache_(DATA_SHEETS.SEL_KEITAI) || []).slice(1).map(row => row[0] || "");
  if (!Array.isArray(data)) {
    throw new Error("データ形式が不正です。");
  }
  if (data.length > maxCount) {
    throw new Error(`登録可能件数(${maxCount}件)を超えています。`);
  }
  data.forEach((row, index) => {
    const gouhi = row[EXAM_DATA.GOUHI];
    if (gouhi && !allowedResults.includes(gouhi)) {
      throw new Error(`No.${index + 1} の合否選択肢「${gouhi}」は不正です。`);
    }
    const keitai = row[EXAM_DATA.KEITAI];
    if (keitai && !allowedTypes.includes(keitai)) {
      throw new Error(`No.${index + 1} の受験形態「${keitai}」は不正です。`);
    }
  });
}

//================================================================================
// 5. データアクセス・キャッシュ (Data Access & Cache)
//================================================================================
// キャッシュへの安全な保存
// CacheService は1キーあたり100KBまで。超過などで put が失敗しても処理は継続する（その場合は毎回シートから取得）
// 失敗時は、古い値が残って参照され続けるのを防ぐため、該当キーを削除する
function putCacheSafe_(cache, key, data, ttlSec = 21600) { // 既定6時間
  try {
    cache.put(key, JSON.stringify(data), ttlSec);
    return true;
  } catch (e) {
    console.warn(`キャッシュの保存に失敗しました (${key}): ${e.message}`);
    try {
      cache.remove(key);
    } catch (e2) {
      // 削除失敗は無視
    }
    return false;
  }
}

// 複数シートデータの取得（キャッシュ付き・バッチ取得）
function getBatchSheetDataWithCache_(sheetDefs) {
  const cache = CacheService.getScriptCache();
  const results = new Array(sheetDefs.length);
  const fetchIndices = [];
  const fetchRanges = [];
  // 1. キャッシュの確認
  sheetDefs.forEach((def, index) => {
    const cacheKey = def.SHEET;
    const cached = cache.get(cacheKey);
    if (cached) {
      const data = JSON.parse(cached);
      // キャッシュデータが要求カラム数より多い場合、切り詰めて返す
      if (def.COLS > 0 && data.length > 0 && data[0].length > def.COLS) {
        results[index] = data.map(row => row.slice(0, def.COLS));
      } else {
        results[index] = data;
      }
    } else {
      fetchIndices.push(index);
      // APIリクエスト情報を生成
      const req = makeSheetApiRequest_(def);
      fetchRanges.push(req.range);
    }
  });
  // 2. キャッシュにないデータをバッチ取得
  if (fetchIndices.length > 0) {
    try {
      const activeSpreadsheet = SpreadsheetApp.getActiveSpreadsheet();
      const spreadsheetId = activeSpreadsheet.getId();
      const response = Sheets.Spreadsheets.Values.batchGet(spreadsheetId, { ranges: fetchRanges });
      const valueRanges = response.valueRanges;

      valueRanges.forEach((vr, i) => {
        const originalIndex = fetchIndices[i];
        const data = vr.values || [];
        results[originalIndex] = data;

        // 取得したデータをキャッシュに保存
        // 取得時に指定カラム数で絞っている(A:F等)ので、返却データはCOLS以下になっているはず
        // そのままキャッシュしてOK
        const def = sheetDefs[originalIndex];
        const cacheKey = def.SHEET;
        putCacheSafe_(cache, cacheKey, data); // 6時間（100KB超などで失敗しても続行）
      });
    } catch (e) {
      logErrorToSheet_('getBatchSheetDataWithCache_', e.message, e.stack);
      console.error('getBatchSheetDataWithCache_でエラー: ' + e);
      throw new Error("データの一括取得に失敗しました。");
    }
  }
  return results;
}

// シートデータの取得キャッシュ付き（getBatchSheetDataWithCache_に統合を検討すべきだが一旦維持）
// ※ 引数を sheetName から sheetDef に変更
// シートデータの取得キャッシュ付き
// ※ 引数は sheetDef オブジェクト必須
function getSheetDataApiWithCache_(sheetDef) {
  const cache = CacheService.getScriptCache();
  const cacheKey = sheetDef.SHEET; // 単純化のためシート名をキーにする
  const cached = cache.get(cacheKey);
  if (cached) {
    const data = JSON.parse(cached);
    // キャッシュデータが要求カラム数より多い場合、切り詰めて返す (Superset Cache -> Subset Request)
    if (sheetDef.COLS > 0 && data.length > 0 && data[0].length > sheetDef.COLS) {
      return data.map(row => row.slice(0, sheetDef.COLS));
    }
    return data;
  }
  const data = getSheetDataApi_(sheetDef); // 取得に失敗した場合は例外が伝わるため、下のキャッシュ保存は実行されない
  // データがあればキャッシュ（空のシートはキャッシュしない）
  if (data && data.length > 0) {
    putCacheSafe_(cache, cacheKey, data); // 6時間（100KB超などで失敗しても続行）
  }
  return data;
}

// シートデータの取得（共通化）。取得に失敗した場合は、ログを記録したうえで例外を投げる（呼び出し元でエラーとして扱うこと）
function getSheetDataApi_(sheetDef) {
  try {
    const req = makeSheetApiRequest_(sheetDef);
    // Values.get は範囲指定がないと全範囲、A:Bならその列を全行取得
    const response = Sheets.Spreadsheets.Values.get(req.id, req.range);
    return response.values || [];
  } catch (e) {
    logErrorToSheet_('getSheetDataApi_', `シート「${sheetDef.SHEET}」の取得に失敗: ${e.message}`, e.stack);
    console.error(e);
    // 空配列を返すと「シートが空」として処理が進み、キャッシュも空で上書きされてしまうため、例外のまま呼び出し元へ伝える
    throw e;
  }
}

// 指定シートの1列（例: 'B'）を、書式なしの値で全行取得する（Sheets API）。空セルは '' にする。
function getColumnValuesApi_(sheetName, colLetter) {
  const ssId = SpreadsheetApp.getActiveSpreadsheet().getId();
  const res = Sheets.Spreadsheets.Values.get(ssId, `'${sheetName}'!${colLetter}:${colLetter}`, { valueRenderOption: 'UNFORMATTED_VALUE' });
  return (res.values || []).map(r => r[0] ?? '');
}

// 指定した行番号（1始まり）の行を、A列〜lastColLetter列まで、書式なしの値でまとめて取得する（batchGet）。
// 返す配列は rowNumbers と同じ順で、各行は列数ぶんに補完する（末尾の空セルは API が省略するため）。
function getRowsByNumbersApi_(sheetName, rowNumbers, lastColLetter, colCount) {
  const ssId = SpreadsheetApp.getActiveSpreadsheet().getId();
  const CHUNK = 40; // GET のURLが長くなりすぎないよう、範囲数を区切る
  const rows = [];
  for (let i = 0; i < rowNumbers.length; i += CHUNK) {
    const ranges = rowNumbers.slice(i, i + CHUNK).map(n => `'${sheetName}'!A${n}:${lastColLetter}${n}`);
    const res = Sheets.Spreadsheets.Values.batchGet(ssId, { ranges: ranges, valueRenderOption: 'UNFORMATTED_VALUE' });
    (res.valueRanges || []).forEach(vr => {
      const row = ((vr.values && vr.values[0]) || []).slice();
      while (row.length < colCount) row.push('');
      rows.push(row);
    });
  }
  return rows;
}

// シートの日付のシリアル値（1899-12-30 からの日数）を、スプレッドシートのタイムゾーンの0時の Date に変換する。
// ※ SpreadsheetApp の getValues() が返す日付セルと同じ値にするため（PDFテンプレートの表示形式を変えないため）
function serialToDate_(serial, timeZone) {
  const ymd = Utilities.formatDate(new Date(Date.UTC(1899, 11, 30) + Math.floor(serial) * 86400000), 'UTC', 'yyyy-MM-dd');
  return Utilities.parseDate(ymd, timeZone, 'yyyy-MM-dd');
}

// 受験校DBから、指定メールアドレスの行（論理削除の行を含む）だけを取得する。
// 戻り値: { rows: 該当行の配列（シート上の順）, scanned: 検索した行数 }
function getExamRowsByMailAddr_(mailAddr) {
  const mailCol = getColumnValuesApi_(DATA_SHEETS.JUKEN_DB.SHEET, 'B');
  const rowNumbers = [];
  mailCol.forEach((value, i) => {
    if (i > 0 && value === mailAddr) rowNumbers.push(i + 1); // i=0 はヘッダー行
  });
  const rows = getRowsByNumbersApi_(DATA_SHEETS.JUKEN_DB.SHEET, rowNumbers, 'H', DATA_SHEETS.JUKEN_DB.COLS);
  return { rows: rows, scanned: mailCol.length };
}

// 大学データから、指定した大学コードの行だけを取得する（コードが重複する場合は最初の行）。
// 戻り値: { rows: 行の配列（UNIVERSITY_DATA の列順）, scanned: 検索した行数 }
// 日付列（入試日・発表日・手続き締切）が日付セルの場合は Date に変換して返す。
function getUniversityRowsByCodes_(codes) {
  const wanted = new Set(codes.map(code => String(code)));
  const codeCol = getColumnValuesApi_(DATA_SHEETS.DAIGAKU.SHEET, getColLetter_(UNIVERSITY_DATA.CODE + 1));
  const rowNumByCode = new Map();
  codeCol.forEach((value, i) => {
    if (i === 0) return; // ヘッダー行
    const key = String(value);
    if (wanted.has(key) && !rowNumByCode.has(key)) rowNumByCode.set(key, i + 1);
  });
  const rows = getRowsByNumbersApi_(DATA_SHEETS.DAIGAKU.SHEET, [...rowNumByCode.values()], getColLetter_(DATA_SHEETS.DAIGAKU.COLS), DATA_SHEETS.DAIGAKU.COLS);
  const timeZone = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
  rows.forEach(row => {
    UNIVERSITY_DATE_COLS.forEach(c => { // 入試日・発表日・手続き締切（日付セルは書式なしの値だと数値で返るため Date に戻す）
      if (typeof row[c] === 'number') row[c] = serialToDate_(row[c], timeZone);
    });
  });
  return { rows: rows, scanned: codeCol.length };
}

// キャッシュの強制更新
function warmUpCache_(sheetName) {
  const cache = CacheService.getScriptCache();
  const cacheKey = sheetName;
  /* sheetName string -> sheetDef object conversion for cache updates */
  let sheetDef = Object.values(DATA_SHEETS).find(d => d.SHEET === sheetName);
  if (!sheetDef) {
    sheetDef = { SHEET: sheetName, COLS: 0 };
  }
  // 取得に失敗した場合は例外が伝わり、キャッシュは更新されない（更新前のキャッシュが残る）
  const data = getSheetDataApi_(sheetDef);
  if (!putCacheSafe_(cache, cacheKey, data)) { // 6時間
    logErrorToSheet_('warmUpCache_', `キャッシュの保存に失敗しました: ${sheetName}`, '100KBを超えている可能性があります。');
  }
  return data;
}

// 全キャッシュの強制更新
// 更新に失敗したシートがあっても、残りのシートの更新は続ける。失敗があれば、画面があればエラーを表示し、なければ例外にする。
function warmUpAllCache_() {
  const targetSheets = [
    DATA_SHEETS.SETTINGS.SHEET,
    DATA_SHEETS.TEACHERS.SHEET,
    DATA_SHEETS.STUDENTS.SHEET,
    DATA_SHEETS.SEL_GOUHI.SHEET,
    DATA_SHEETS.SEL_KEITAI.SHEET
  ];
  const failed = [];
  targetSheets.forEach(sheetName => {
    try {
      warmUpCache_(sheetName);
    } catch (e) {
      failed.push(`${sheetName}: ${e.message}`);
    }
  });
  // 画面（UI）が使えない実行（トリガーなど）では ui は null
  let ui = null;
  try {
    ui = SpreadsheetApp.getUi();
  } catch (e) {
    console.log('UI非対応コンテキストのためダイアログを表示しません: ' + e.message);
  }
  if (failed.length > 0) {
    const message = `次のシートのキャッシュを更新できませんでした。\n（更新前のキャッシュは、そのまま残っています）\n\n${failed.join('\n')}`;
    logErrorToSheet_('warmUpAllCache_', message, '');
    if (ui) {
      ui.alert("キャッシュ更新エラー", message, ui.ButtonSet.OK);
      return;
    }
    throw new Error(message); // トリガー実行では、実行エラーとして記録・通知される
  }
  if (ui) {
    ui.alert(
      "キャッシュ更新完了",
      `キャッシュの更新が完了しました。\n\n更新されたキャッシュ:\n- ${DATA_SHEETS.SETTINGS.SHEET}\n- ${DATA_SHEETS.TEACHERS.SHEET}\n- ${DATA_SHEETS.STUDENTS.SHEET}\n- ${DATA_SHEETS.SEL_GOUHI.SHEET}\n- ${DATA_SHEETS.SEL_KEITAI.SHEET}`,
      ui.ButtonSet.OK
    );
  }
}

//================================================================================
// 6. 管理者・メンテナンス用関数 ※ メニューバーから実行される関数群
//================================================================================
// 校内DB用データの生成
function createData_() { // API不使用のためboolean対策なし
  const activeSpreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  const sheetDB = activeSpreadsheet.getSheetByName(DATA_SHEETS.KOUNAI_DB.SHEET);
  const universitySheet = activeSpreadsheet.getSheetByName(DATA_SHEETS.DAIGAKU.SHEET);
  const sheetJuken = activeSpreadsheet.getSheetByName(DATA_SHEETS.JUKEN_DB.SHEET);
  const sheetStudents = activeSpreadsheet.getSheetByName(DATA_SHEETS.STUDENTS.SHEET);
  const allUniversityData = universitySheet.getRange(2, 1, universitySheet.getLastRow() - 1, universitySheet.getLastColumn()).getValues();
  const mapAllDaigaku = new Map;
  allUniversityData.forEach(drow => mapAllDaigaku.set(String(drow[UNIVERSITY_DATA.CODE]), drow[UNIVERSITY_DATA.NAME]));
  const allExamData = sheetJuken.getRange(2, 1, sheetJuken.getLastRow() - 1, sheetJuken.getLastColumn()).getValues();
  const allStudentsData = sheetStudents.getRange(2, 1, sheetStudents.getLastRow() - 1, sheetStudents.getLastColumn()).getValues();
  const sheetData = []
  // 1. 受験データを生徒メールアドレスをキーにしてMap化 (高速化)
  const examMap = new Map();
  allExamData.forEach(jrow => {
    // 削除フラグが立っているデータは除外
    if (isTrue(jrow[EXAM_DATA.DEL_FLAG]) === true) return;
    const mail = jrow[EXAM_DATA.MAIL_ADDR];
    if (!examMap.has(mail)) {
      examMap.set(mail, []);
    }
    examMap.get(mail).push(jrow);
  });
  allStudentsData.forEach(strow => {
    const outst = [strow[STUDENT_DATA.GRADE], strow[STUDENT_DATA.CLASS], strow[STUDENT_DATA.NUMBER], strow[STUDENT_DATA.NAME]]
    // Mapから取得 (O(1))
    const examData = examMap.get(strow[STUDENT_DATA.MAIL_ADDR]) || [];
    examData.forEach(jrow => {
      const outj = [
        jrow[EXAM_DATA.DAIGAKU_CODE],
        mapAllDaigaku.get(String(jrow[EXAM_DATA.DAIGAKU_CODE])),
        jrow[EXAM_DATA.KEITAI],
        jrow[EXAM_DATA.GOUHI],
        jrow[EXAM_DATA.SHINGAKU]
      ];
      sheetData.push(outst.concat(outj));
    });
  });
  sheetDB.clear();
  sheetDB.appendRow(['学年', 'クラス', '出席番号', '氏名', '大学コード', '大学学部学科名', '試験形態', '合否', '進学'])
  if (sheetData.length > 0) {
    sheetDB.getRange(2, 1, sheetData.length, sheetData[0].length).setValues(sheetData);
  }
}

// 削除マークのついた行を完全削除
function queryDeleteMarkedRows_() {
  const ui = SpreadsheetApp.getUi();
  const dialogResult = ui.alert("確認", "削除マークの付いた行を完全に削除します。よろしいですか？", ui.ButtonSet.YES_NO);
  if (dialogResult !== ui.Button.YES) return;
  deleteMarkedRows_();
}

function deleteMarkedRows_() { // 削除フラグ付きを一括削除（再書き込み）
  const lock = LockService.getDocumentLock(); // スプレッドシート単位でロック
  try {
    lock.waitLock(120000); // 120秒待機
    const activeSpreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const examDataSheet = activeSpreadsheet.getSheetByName(DATA_SHEETS.JUKEN_DB.SHEET);
    // データ範囲全体を取得
    const values = examDataSheet.getDataRange().getValues();
    // 削除対象でない行だけをフィルタリング (ヘッダーは残す)
    // isTrue関数を使用して boolean / string 両対応
    const newValues = values.filter((row, i) => {
      if (i === 0) return true; // ヘッダー行保持
      return isTrue(row[EXAM_DATA.DEL_FLAG]) !== true; // 削除フラグが TRUE でないものを残す
    });
    // 行数が減っている場合のみ書き換え実行
    if (newValues.length < values.length) {
      examDataSheet.clearContents();
      examDataSheet.getRange(1, 1, newValues.length, newValues[0].length).setValues(newValues);
    }
  } catch (e) {
    logErrorToSheet_('deleteMarkedRows_', e.message, e.stack);
    console.error('deleteMarkedRows_でエラーまたはロックタイムアウト: ' + e);
    throw new Error('削除処理に失敗しました。時間をおいて再度お試しください。' + e.message);
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

// 大学データのクリア
function clearUniversityData_() {
  const ui = SpreadsheetApp.getUi();
  const dialogResult = ui.alert("確認", "大学データを消去します。\n\nよろしいですか？", ui.ButtonSet.YES_NO);
  if (dialogResult !== ui.Button.YES) return;
  const activeSpreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  const universitySheet = activeSpreadsheet.getSheetByName(DATA_SHEETS.DAIGAKU.SHEET);
  universitySheet.clear();
  universitySheet.appendRow(UNIVERSITY_HEADER);
  ui.alert("完了", "消去が完了しました。", ui.ButtonSet.OK);
}

// Benesseデータのインポート（CSV選択ダイアログを表示）
function importUniversityData_() {
  const html = HtmlService.createHtmlOutputFromFile('dialog')
    .setWidth(440)
    .setHeight(240);
  const ui = SpreadsheetApp.getUi();
  ui.showModalDialog(html, "Benesse大学データインポート");
}

// CSV文字列を受け取って大学データシートへインポートする（クライアントから呼び出すため末尾に _ を付けない）
function importBenesseCsv(csvText) {
  try {
    if (!csvText || typeof csvText !== 'string') {
      throw new Error('CSVデータが読み込めませんでした。');
    }
    const cleanedText = csvText.replace(/^\uFEFF/, '');
    const firstLine = cleanedText.split(/\r?\n/).find(line => line.trim() !== '') || '';
    const delimiter = (firstLine.split('\t').length > firstLine.split(',').length) ? '\t' : ',';
    const rawRows = Utilities.parseCsv(cleanedText, delimiter)
      .map(row => row.map(cell => String(cell ?? '').trim().replace(/^['’]+/, '')))
      .filter(row => row.some(cell => cell !== ''));
    // 見出しの比較用: BOM を除去し、NFKC 正規化（半角カナを全角に）して、前後の空白を除く
    const normalizeHeader = (val) => String(val ?? '').replace(/^\uFEFF/, '').normalize('NFKC').trim();
    const headerIndex = rawRows.slice(0, 5).findIndex(row =>
      normalizeHeader(row[BENESSE_DATA.CODE_DAIGAKU]) === '大学コード' &&
      normalizeHeader(row[BENESSE_DATA.CODE_GAKUBU]) === '学部コード'
    );

    if (headerIndex < 0) {
      const preview = (rawRows[0] || []).slice(0, 3).map(v => String(v).slice(0, 20)).join(' / ');
      throw new Error(`選択されたファイルはBenesseのデータではないようです。\n（先頭行の内容: ${preview || '空'}）`);
    }

    const benesseDataRows = rawRows.slice(headerIndex);
    const activeSpreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const universitySheet = activeSpreadsheet.getSheetByName(DATA_SHEETS.DAIGAKU.SHEET);
    if (!universitySheet) {
      throw new Error(`シート「${DATA_SHEETS.DAIGAKU.SHEET}」が見つかりません。`);
    }
    const universityDataRows = universitySheet.getDataRange().getValues();
    universityDataRows.shift();
    const universityMap = new Map();
    universityDataRows.forEach(row => {
      universityMap.set(String(row[UNIVERSITY_DATA.CODE]), row);
    });

    const isCalendar = normalizeHeader(benesseDataRows[0][BENESSE_DATA.DAY_NYUSHI]) === '入試日';
    benesseDataRows.shift();
    // 基準年度の計算
    const baseYear = calculateBaseYear_(new Date());
    benesseDataRows.forEach(row => {
      const rowData = new Array(UNIVERSITY_HEADER.length).fill(''); // UNIVERSITY_DATA の列順
      let universityCode =
        String(row[BENESSE_DATA.CODE_DAIGAKU] ?? '').trim() +
        String(row[BENESSE_DATA.CODE_GAKUBU] ?? '').trim() +
        String(row[BENESSE_DATA.CODE_GAKKA] ?? '').trim() +
        String(row[BENESSE_DATA.CODE_NITTEI] ?? '').trim() +
        String(row[BENESSE_DATA.CODE_HOUSHIKI] ?? '').trim();
      let universityName = (row[BENESSE_DATA.NAME_DAIGAKU] || "").trim();
      let facultyName = (row[BENESSE_DATA.NAME_GAKUBU] || "").trim();
      if (facultyName.length > 0) universityName += `・${facultyName}`;
      let gakka = (row[BENESSE_DATA.NAME_GAKKA] || "").trim();
      if (gakka.length > 0) universityName += `・${gakka}`;
      let schedule = (row[BENESSE_DATA.NAME_NITTEI] || "").trim();
      let method = (row[BENESSE_DATA.NAME_HOUSHIKI] || "").trim();
      if (schedule.length > 0 && method.length > 0) universityName += `[${schedule}]${method}`;
      else if (schedule.length > 0) universityName += `[${schedule}]`;
      else if (method.length > 0) universityName += `・${method}`;
      rowData[UNIVERSITY_DATA.CODE] = String(universityCode);
      rowData[UNIVERSITY_DATA.NAME] = universityName;
      if (isCalendar) {
        let scheduleArray = row.splice(BENESSE_DATA.DAY_SHIMEKIRI_WEB, 7);
        scheduleArray.splice(3, 1); // 不要な列(Window?)を除去
        scheduleArray.forEach((str, i) => { // Web締切〜手続き締切の順に、UNIVERSITY_DATA の列へ格納
          rowData[UNIVERSITY_DATA.DEADLINE_WEB + i] = formatBenesseDate_(str, baseYear);
        });
      }
      const existRow = universityMap.get(rowData[UNIVERSITY_DATA.CODE]);
      if (existRow) {
        existRow.length = 0;
        existRow.push(...rowData);
      } else {
        universityDataRows.push(rowData);
        universityMap.set(rowData[UNIVERSITY_DATA.CODE], rowData);
      }
    });
    universityDataRows.sort((a, b) => String(a[UNIVERSITY_DATA.CODE]).localeCompare(String(b[UNIVERSITY_DATA.CODE])));
    universitySheet.clear();
    universitySheet.appendRow(UNIVERSITY_HEADER);
    if (universityDataRows.length > 0) {
      universitySheet.getRange(2, 1, universityDataRows.length, 1).setNumberFormat('@');
      universitySheet.getRange(2, 1, universityDataRows.length, UNIVERSITY_HEADER.length).setValues(universityDataRows);
    }
    // シリアル番号の更新
    incrementUniversitySerial_();
    return benesseDataRows.length;
  } catch (e) {
    logErrorToSheet_('importBenesseCsv', e.message, e.stack);
    throw new Error(e.message || String(e));
  }
}

//================================================================================
// 7. エラーログ
//================================================================================
// エラーログの記録
function logErrorToSheet_(type, message, detail) {
  const lock = LockService.getScriptLock();
  let hasLock = false;
  try {
    // ログ記録も同時書き込みを避けるためロックを取得
    lock.waitLock(5000);
    hasLock = true;
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sheet = ss.getSheetByName(DATA_SHEETS.ERROR_LOG.SHEET);
    // シートが存在しない場合は作成
    if (!sheet) {
      sheet = ss.insertSheet(DATA_SHEETS.ERROR_LOG.SHEET);
      sheet.appendRow(['日時', 'ユーザー', '種類', 'メッセージ', '詳細（スタックトレース等）']);
      sheet.setFrozenRows(1);
    }
    const userEmail = Session.getActiveUser().getEmail();
    const timestamp = new Date();
    sheet.appendRow([
      timestamp,
      userEmail,
      type,
      message,
      detail
    ]);
  } catch (e) {
    // ログ記録自体が失敗した場合はStackdriverにのみ記録
    console.error('Failed to log error to sheet: ' + e.toString());
  } finally {
    if (hasLock) {
      lock.releaseLock();
    }
  }
}