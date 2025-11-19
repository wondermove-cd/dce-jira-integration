/**
 * Google Apps Script 코드
 * 이 코드를 Google Apps Script 에디터에 복사해서 사용하세요
 * 
 * 설정 방법:
 * 1. Google Sheets 열기
 * 2. 확장 프로그램 > Apps Script
 * 3. 기존 코드 삭제하고 이 코드 붙여넣기
 * 4. 배포 > 새 배포
 * 5. 유형: 웹 앱
 * 6. 액세스 권한: 모든 사용자
 * 7. 배포 후 URL 복사해서 .env 파일에 저장
 */

// Google Sheets ID (스프레드시트 URL에서 가져오기)
const SPREADSHEET_ID = '1iBq6t8300Kwl7OqCCRcAI9cdzjMOrvMOXO3IKqZqurE'; // DCE Bug Report 스프레드시트
const SHEET_NAME = 'DCE Bug Report';

function doPost(e) {
  try {
    const params = e.parameter;
    const action = params.action;
    
    if (action === 'add') {
      // 새 행 추가
      return addNewRow(params);
    } else if (action === 'update') {
      // 기존 행 업데이트
      return updateRow(params);
    } else if (action === 'uploadFile') {
      // 파일 업로드 (필요시 구현)
      return uploadFile(params);
    } else {
      return ContentService.createTextOutput(JSON.stringify({
        success: false,
        error: 'Invalid action'
      })).setMimeType(ContentService.MimeType.JSON);
    }
  } catch (error) {
    return ContentService.createTextOutput(JSON.stringify({
      success: false,
      error: error.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

// 새 행 추가 함수
function addNewRow(params) {
  const sheet = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(SHEET_NAME);
  
  // 현재 시간 (한국 시간)
  const kstDate = new Date();
  kstDate.setHours(kstDate.getHours() + 9);
  const timestamp = Utilities.formatDate(kstDate, 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
  
  // 새 행 데이터
  const newRow = [
    timestamp,                    // A: Timestamp  
    params.showroomCode || '',   // B: Showroom Code
    params.email || '',          // C: Email
    params.category || '',       // D: Category
    params.urlOrMenu || '',      // E: URL/Menu
    params.subject || '',        // F: Subject
    params.description || '',    // G: Description
    params.os || '',            // H: OS
    params.browser || '',       // I: Browser
    params.status || 'To Do',   // J: Status
    params.priority || 'Medium', // K: Priority
    '',                          // L: Assignee
    '',                          // M: Start Date
    '',                          // N: Due Date
    '',                          // O: Completion Date
    '',                          // P: Resolution
    params.jiraKey || '',        // Q: Jira Key
    params.jiraUrl || ''         // R: Jira URL
  ];
  
  sheet.appendRow(newRow);
  
  return ContentService.createTextOutput(JSON.stringify({
    success: true,
    message: 'Row added successfully',
    action: 'add'
  })).setMimeType(ContentService.MimeType.JSON);
}

// 기존 행 업데이트 함수
function updateRow(params) {
  const sheet = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(SHEET_NAME);
  const jiraKey = params.jiraKey;
  
  if (!jiraKey) {
    return ContentService.createTextOutput(JSON.stringify({
      success: false,
      error: 'Jira key is required'
    })).setMimeType(ContentService.MimeType.JSON);
  }
  
  // Jira Key로 행 찾기 (Q열)
  const dataRange = sheet.getDataRange();
  const values = dataRange.getValues();
  let rowIndex = -1;
  
  for (let i = 0; i < values.length; i++) {
    if (values[i][16] === jiraKey) { // Q열 (인덱스 16)이 Jira Key
      rowIndex = i + 1; // 스프레드시트 행 번호는 1부터 시작
      break;
    }
  }
  
  if (rowIndex === -1) {
    // Jira key가 없으면 업데이트하지 않고 실패 반환
    // (Jira 동기화는 기존 버그 리포트를 업데이트하는 것이 목적이므로 새 행을 추가하지 않음)
    console.log('Jira key not found in sheet, skipping update: ' + jiraKey);
    
    return ContentService.createTextOutput(JSON.stringify({
      success: false,
      message: 'Jira key not found in sheet',
      jiraKey: jiraKey
    })).setMimeType(ContentService.MimeType.JSON);
  }
  
  // 업데이트할 필드들
  const updates = [];
  
  // Status (J열, 인덱스 10)
  if (params.status) {
    sheet.getRange(rowIndex, 10).setValue(params.status);
    updates.push('Status');
  }
  
  // Priority (K열, 인덱스 11)
  if (params.priority) {
    sheet.getRange(rowIndex, 11).setValue(params.priority);
    updates.push('Priority');
  }
  
  // Assignee (L열, 인덱스 12)
  if (params.assignee) {
    sheet.getRange(rowIndex, 12).setValue(params.assignee);
    updates.push('Assignee');
  }
  
  // Start Date (M열, 인덱스 13)
  if (params.startDate) {
    sheet.getRange(rowIndex, 13).setValue(params.startDate);
    updates.push('Start Date');
  }
  
  // Due Date (N열, 인덱스 14)
  if (params.dueDate) {
    sheet.getRange(rowIndex, 14).setValue(params.dueDate);
    updates.push('Due Date');
  }
  
  // Completion Date (O열, 인덱스 15)
  if (params.completionDate) {
    sheet.getRange(rowIndex, 15).setValue(params.completionDate);
    updates.push('Completion Date');
  }
  
  // Resolution (P열, 인덱스 16)
  if (params.resolution) {
    sheet.getRange(rowIndex, 16).setValue(params.resolution);
    updates.push('Resolution');
  }
  
  // 마지막 업데이트 시간 (R열, 선택사항)
  const updateTime = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
  sheet.getRange(rowIndex, 18).setValue(updateTime);
  
  return ContentService.createTextOutput(JSON.stringify({
    success: true,
    message: 'Row updated successfully',
    jiraKey: jiraKey,
    updatedFields: updates,
    rowIndex: rowIndex,
    action: 'update'
  })).setMimeType(ContentService.MimeType.JSON);
}

// 파일 업로드 함수 (필요시 구현)
function uploadFile(params) {
  try {
    const fileName = params.fileName;
    const mimeType = params.mimeType;
    const content = params.content; // Base64 encoded
    
    // Base64 디코딩
    const blob = Utilities.newBlob(Utilities.base64Decode(content), mimeType, fileName);
    
    // Google Drive의 특정 폴더에 저장 (폴더 ID 필요)
    const folderId = 'YOUR_DRIVE_FOLDER_ID'; // 실제 폴더 ID로 변경
    const folder = DriveApp.getFolderById(folderId);
    const file = folder.createFile(blob);
    
    // 파일 공유 설정 (링크가 있는 모든 사용자)
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    
    return ContentService.createTextOutput(JSON.stringify({
      success: true,
      fileUrl: file.getUrl(),
      fileId: file.getId(),
      fileName: fileName
    })).setMimeType(ContentService.MimeType.JSON);
    
  } catch (error) {
    return ContentService.createTextOutput(JSON.stringify({
      success: false,
      error: error.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

// GET 요청 처리 (테스트용)
function doGet(e) {
  return ContentService.createTextOutput(JSON.stringify({
    status: 'ok',
    message: 'DCE Jira Integration Apps Script is running',
    version: '1.0.0'
  })).setMimeType(ContentService.MimeType.JSON);
}