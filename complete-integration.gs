// ============================================
// DCE Bug Report System with Jira Integration
// Complete Implementation using GTMS Architecture
// ============================================

// ========== CONFIGURATION (GTMS 설정 사용) ==========
const CONFIG = {
  // Spreadsheet 설정
  SPREADSHEET_ID: '1iBq6t8300Kwl7OqCCRcAI9cdzjMOrvMOXO3IKqZqurE',
  FOLDER_ID: '1VpbSIuY9pKyWqrhB530auxOWXxAkkbkj', // 첨부파일 저장 폴더
  
  // Jira 설정 (GTMS와 동일)
  JIRA: {
    host: 'https://wondermove-official.atlassian.net',
    email: 'vision@wondermove.net',
    apiToken: '', // ⚠️ API 토큰 입력 필요!
    projectKey: 'DO',
    issueTypeId: '10361', // Task
    
    // Custom fields (GTMS 기준)
    customFields: {
      assigneeCompany: 'customfield_10299',
      channel: 'customfield_10300',
      pageMenu: 'customfield_10301',
      ddmsId: 'customfield_10304',
      category: 'customfield_10306',
      emailAddress: 'customfield_10332',
      issuedDate: 'customfield_10334'
    }
  }
};

// Priority 매핑 (GTMS 표준 5단계)
const PRIORITY_MAP = {
  'Bug report': 'High',
  'Usage Inquiry': 'Medium',
  'Content Inquiry': 'Low',
  'Improvement Proposal': 'Lowest'
};

// Category 매핑
const CATEGORY_MAP = {
  'Bug report': 'bug',
  'Usage Inquiry': 'question',
  'Content Inquiry': 'contents',
  'Improvement Proposal': 'enhancement'
};

// ========== MAIN HANDLERS ==========
function doGet(e) {
  return ContentService
    .createTextOutput(JSON.stringify({
      success: false,
      message: 'This endpoint only accepts POST requests. Please use POST method to submit data.'
    }))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    // 요청 로깅
    console.log("Request received:", new Date().toISOString());
    
    // POST 데이터 파싱
    let params = parsePostData(e);
    console.log("Parsed params:", JSON.stringify(params));
    
    // 스프레드시트 가져오기
    const sheet = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID)
      .getSheetByName(params.sheetName || 'DCE Bug Report');
    
    // 중복 체크
    if (checkDuplicateSubmission(sheet, params.email, params.showroomCode)) {
      logToSheet('DUPLICATE_CHECK', 'BLOCKED', {
        email: params.email,
        showroomCode: params.showroomCode
      });
      
      return createResponse(false, 
        'Duplicate submission detected. A report from this email and showroom was already submitted within the last 24 hours.');
    }
    
    // 파일 처리
    const fileUrls = processFiles(params.filesData);
    
    // 타임스탬프 생성
    const timestamp = new Date();
    const timestampStr = Utilities.formatDate(timestamp, 'GMT+9', 'yyyy-MM-dd HH:mm:ss');
    
    // 티켓 번호 생성
    const ticketNumber = generateTicketNumber(params.email, timestamp);
    
    // Jira 티켓 생성
    let jiraResult = { success: false };
    if (CONFIG.JIRA.apiToken) { // API 토큰이 설정된 경우에만
      jiraResult = createJiraTicket({
        ...params,
        timestamp: timestamp,
        ticketNumber: ticketNumber,
        attachmentUrls: fileUrls
      });
      
      logToSheet('JIRA_CREATE', jiraResult.success ? 'SUCCESS' : 'FAILED', {
        ticketNumber: ticketNumber,
        jiraKey: jiraResult.jiraKey || null,
        error: jiraResult.error || null
      });
    }
    
    // Google Sheets에 데이터 저장
    saveToSheet(sheet, {
      ...params,
      timestampStr: timestampStr,
      fileUrls: fileUrls,
      ticketNumber: ticketNumber,
      jiraResult: jiraResult
    });
    
    // 성공 응답
    const message = jiraResult.success 
      ? `Form submitted successfully. Jira ticket created: ${jiraResult.jiraKey}`
      : 'Form submitted successfully. Jira ticket creation pending.';
    
    return createResponse(true, message, {
      ticketNumber: ticketNumber,
      jiraKey: jiraResult.jiraKey,
      jiraUrl: jiraResult.jiraUrl
    });
    
  } catch (error) {
    console.error('Error in doPost:', error);
    logToSheet('SUBMISSION', 'ERROR', {
      error: error.toString(),
      stack: error.stack
    });
    
    return createResponse(false, error.toString());
  }
}

// ========== HELPER FUNCTIONS ==========

// POST 데이터 파싱
function parsePostData(e) {
  let params = {};
  
  if (e.postData && e.postData.contents) {
    const formData = e.postData.contents;
    const pairs = formData.split('&');
    
    pairs.forEach(pair => {
      const [key, value] = pair.split('=');
      params[decodeURIComponent(key)] = decodeURIComponent(value.replace(/\+/g, ' '));
    });
  }
  
  return params;
}

// 파일 처리
function processFiles(filesDataJson) {
  const fileUrls = [];
  
  if (!filesDataJson) return fileUrls;
  
  try {
    const filesData = JSON.parse(filesDataJson);
    const folder = DriveApp.getFolderById(CONFIG.FOLDER_ID);
    
    filesData.forEach((fileData, index) => {
      try {
        const blob = Utilities.newBlob(
          Utilities.base64Decode(fileData.data),
          fileData.type,
          fileData.name
        );
        
        const file = folder.createFile(blob);
        file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
        fileUrls.push(file.getUrl());
      } catch (fileError) {
        console.error(`File ${index} error:`, fileError);
      }
    });
  } catch (error) {
    console.error('File processing error:', error);
  }
  
  return fileUrls;
}

// 티켓 번호 생성 (GTMS 형식)
function generateTicketNumber(email, timestamp) {
  const date = new Date(timestamp || new Date());
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  
  const hashInput = email + date.getTime();
  const hash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, hashInput);
  const hashHex = hash.slice(0, 4).map(byte => ('0' + (byte & 0xFF).toString(16)).slice(-2)).join('').toUpperCase();
  
  return `${year}-${month}-${hashHex}`;
}

// 중복 체크 (24시간 내)
function checkDuplicateSubmission(sheet, email, showroomCode) {
  try {
    const lastRow = sheet.getLastRow();
    if (lastRow <= 1) return false;
    
    const now = new Date();
    const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    
    const startRow = Math.max(2, lastRow - 99);
    const numRows = lastRow - startRow + 1;
    
    if (numRows <= 0) return false;
    
    const dataRange = sheet.getRange(startRow, 1, numRows, 3);
    const values = dataRange.getValues();
    
    for (let i = values.length - 1; i >= 0; i--) {
      const rowTimestamp = new Date(values[i][0]);
      const rowShowroom = values[i][1];
      const rowEmail = values[i][2];
      
      if (rowTimestamp < oneDayAgo) break;
      
      if (rowEmail === email && rowShowroom === showroomCode) {
        return true;
      }
    }
    
    return false;
  } catch (error) {
    console.error('Duplicate check error:', error);
    return false;
  }
}

// Jira 티켓 생성
function createJiraTicket(data) {
  try {
    // 제목 생성
    const summary = data.subject && data.subject.length > 5 
      ? `[${data.ticketNumber}] ${data.subject}`
      : `[${data.ticketNumber}] Bug Report from ${data.showroomCode}`;
    
    // Description 생성 (Jira Document Format)
    const description = {
      type: 'doc',
      version: 1,
      content: [
        {
          type: 'heading',
          attrs: { level: 3 },
          content: [{ type: 'text', text: 'Bug Report Details' }]
        },
        {
          type: 'paragraph',
          content: [{ type: 'text', text: `Ticket Number: ${data.ticketNumber}` }]
        },
        {
          type: 'paragraph',
          content: [{ type: 'text', text: `Showroom Code: ${data.showroomCode}` }]
        },
        {
          type: 'paragraph',
          content: [{ type: 'text', text: `Reporter Email: ${data.email}` }]
        },
        {
          type: 'paragraph',
          content: [{ type: 'text', text: `Category: ${data.category}` }]
        },
        {
          type: 'paragraph',
          content: [{ type: 'text', text: `URL/Menu: ${data.urlOrMenu || 'Not specified'}` }]
        },
        {
          type: 'heading',
          attrs: { level: 4 },
          content: [{ type: 'text', text: 'Description' }]
        },
        {
          type: 'paragraph',
          content: [{ type: 'text', text: data.description || 'No description provided' }]
        },
        {
          type: 'heading',
          attrs: { level: 4 },
          content: [{ type: 'text', text: 'Environment' }]
        },
        {
          type: 'paragraph',
          content: [{ 
            type: 'text', 
            text: `OS: ${data.os || 'Not specified'} | Browser: ${data.browser || 'Not specified'}` 
          }]
        }
      ]
    };
    
    // 첨부파일 링크 추가
    if (data.attachmentUrls && data.attachmentUrls.length > 0) {
      description.content.push({
        type: 'heading',
        attrs: { level: 4 },
        content: [{ type: 'text', text: 'Attachments' }]
      });
      
      data.attachmentUrls.forEach(url => {
        description.content.push({
          type: 'paragraph',
          content: [{
            type: 'text',
            text: url,
            marks: [{ type: 'link', attrs: { href: url } }]
          }]
        });
      });
    }
    
    // Jira Issue 데이터
    const issueData = {
      fields: {
        project: { key: CONFIG.JIRA.projectKey },
        issuetype: { id: CONFIG.JIRA.issueTypeId },
        summary: summary,
        description: description,
        priority: { name: PRIORITY_MAP[data.category] || 'Medium' },
        labels: [
          'DCE',
          'web-form',
          CATEGORY_MAP[data.category] || 'bug'
        ].filter(Boolean)
      }
    };
    
    // Custom fields 추가
    if (CONFIG.JIRA.customFields.ddmsId) {
      issueData.fields[CONFIG.JIRA.customFields.ddmsId] = data.showroomCode;
    }
    if (CONFIG.JIRA.customFields.emailAddress) {
      issueData.fields[CONFIG.JIRA.customFields.emailAddress] = data.email;
    }
    if (CONFIG.JIRA.customFields.category) {
      issueData.fields[CONFIG.JIRA.customFields.category] = CATEGORY_MAP[data.category] || 'bug';
    }
    if (CONFIG.JIRA.customFields.channel) {
      issueData.fields[CONFIG.JIRA.customFields.channel] = 'DCE';
    }
    if (CONFIG.JIRA.customFields.pageMenu && data.urlOrMenu) {
      issueData.fields[CONFIG.JIRA.customFields.pageMenu] = data.urlOrMenu;
    }
    if (CONFIG.JIRA.customFields.issuedDate) {
      issueData.fields[CONFIG.JIRA.customFields.issuedDate] = 
        Utilities.formatDate(new Date(data.timestamp), 'GMT', 'yyyy-MM-dd');
    }
    
    // API 호출
    const response = UrlFetchApp.fetch(
      `${CONFIG.JIRA.host}/rest/api/3/issue`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Basic ${Utilities.base64Encode(`${CONFIG.JIRA.email}:${CONFIG.JIRA.apiToken}`)}`,
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        payload: JSON.stringify(issueData),
        muteHttpExceptions: true
      }
    );
    
    const responseCode = response.getResponseCode();
    
    if (responseCode === 201) {
      const result = JSON.parse(response.getContentText());
      return {
        success: true,
        ticketNumber: data.ticketNumber,
        jiraKey: result.key,
        jiraId: result.id,
        jiraUrl: `${CONFIG.JIRA.host}/browse/${result.key}`
      };
    } else {
      const errorText = response.getContentText();
      console.error('Jira API Error:', responseCode, errorText);
      return {
        success: false,
        ticketNumber: data.ticketNumber,
        error: `Jira API returned ${responseCode}: ${errorText}`
      };
    }
    
  } catch (error) {
    console.error('Create Jira Ticket Error:', error);
    return {
      success: false,
      error: error.toString()
    };
  }
}

// Google Sheets에 저장
function saveToSheet(sheet, data) {
  const rowData = [
    data.timestampStr,
    data.showroomCode || '',
    data.email || '',
    data.category || '',
    data.urlOrMenu || '',
    data.subject || '',
    data.description || '',
    data.os || '',
    data.browser || '',
    data.fileUrls.join('\n'),
    PRIORITY_MAP[data.category] || 'Medium',
    data.company || '',
    data.jiraResult.success ? 'In Jira' : 'Pending',
    data.ticketNumber,
    data.jiraResult.jiraKey || '',
    data.jiraResult.jiraUrl || ''
  ];
  
  sheet.appendRow(rowData);
  
  logToSheet('SUBMISSION', 'SUCCESS', {
    row: sheet.getLastRow(),
    email: data.email,
    showroomCode: data.showroomCode,
    jiraCreated: data.jiraResult.success
  });
}

// 로깅
function logToSheet(action, status, details) {
  try {
    const spreadsheet = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
    
    let logSheet;
    try {
      logSheet = spreadsheet.getSheetByName('System Logs');
    } catch (e) {
      logSheet = spreadsheet.insertSheet('System Logs');
      logSheet.getRange(1, 1, 1, 4).setValues([['Timestamp', 'Action', 'Status', 'Details']]);
      
      // 헤더 스타일링
      const headerRange = logSheet.getRange(1, 1, 1, 4);
      headerRange.setBackground('#4285f4');
      headerRange.setFontColor('#ffffff');
      headerRange.setFontWeight('bold');
    }
    
    const timestamp = Utilities.formatDate(new Date(), 'GMT+9', 'yyyy-MM-dd HH:mm:ss');
    logSheet.appendRow([timestamp, action, status, JSON.stringify(details)]);
    
    // 1000행 이상이면 오래된 로그 삭제
    if (logSheet.getLastRow() > 1000) {
      logSheet.deleteRows(2, 100);
    }
    
  } catch (error) {
    console.error('Logging Error:', error);
  }
}

// 응답 생성
function createResponse(success, message, additionalData = {}) {
  const responseData = {
    success: success,
    message: message,
    ...additionalData
  };
  
  return ContentService
    .createTextOutput(JSON.stringify(responseData))
    .setMimeType(ContentService.MimeType.JSON);
}

// ========== SETUP & MAINTENANCE FUNCTIONS ==========

// 초기 시트 설정
function setupSheet() {
  const sheet = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID)
    .getSheetByName('DCE Bug Report');
  
  if (sheet.getLastRow() === 0) {
    const headers = [
      'Timestamp',
      'Showroom Code',
      'Email',
      'Category',
      'URL/Menu',
      'Subject',
      'Description',
      'OS',
      'Browser',
      'Attachments',
      'Priority',
      '담당회사',
      'Status',
      'Ticket Number',
      'Jira Key',
      'Jira URL'
    ];
    
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    
    // 헤더 스타일링
    const headerRange = sheet.getRange(1, 1, 1, headers.length);
    headerRange.setBackground('#4285f4');
    headerRange.setFontColor('#ffffff');
    headerRange.setFontWeight('bold');
    
    // 컬럼 너비 조정
    sheet.setColumnWidth(1, 150); // Timestamp
    sheet.setColumnWidth(6, 300); // Subject
    sheet.setColumnWidth(7, 400); // Description
    sheet.setColumnWidth(10, 300); // Attachments
    sheet.setColumnWidth(16, 200); // Jira URL
  }
}

// Jira 상태 동기화
function syncJiraStatuses() {
  try {
    if (!CONFIG.JIRA.apiToken) {
      console.log('Jira API token not configured. Skipping sync.');
      return;
    }
    
    const sheet = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID)
      .getSheetByName('DCE Bug Report');
    
    const lastRow = sheet.getLastRow();
    if (lastRow <= 1) return;
    
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    const jiraKeyCol = headers.indexOf('Jira Key') + 1;
    const statusCol = headers.indexOf('Status') + 1;
    const priorityCol = headers.indexOf('Priority') + 1;
    
    if (jiraKeyCol === 0 || statusCol === 0) return;
    
    const dataRange = sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn());
    const values = dataRange.getValues();
    
    let updateCount = 0;
    values.forEach((row, index) => {
      const jiraKey = row[jiraKeyCol - 1];
      if (jiraKey && jiraKey.startsWith('DO-')) {
        try {
          const response = UrlFetchApp.fetch(
            `${CONFIG.JIRA.host}/rest/api/3/issue/${jiraKey}?fields=status,priority,assignee,updated`,
            {
              headers: {
                'Authorization': `Basic ${Utilities.base64Encode(`${CONFIG.JIRA.email}:${CONFIG.JIRA.apiToken}`)}`,
                'Accept': 'application/json'
              },
              muteHttpExceptions: true
            }
          );
          
          if (response.getResponseCode() === 200) {
            const data = JSON.parse(response.getContentText());
            
            // Status 업데이트
            sheet.getRange(index + 2, statusCol).setValue(data.fields.status.name);
            
            // Priority 업데이트
            if (priorityCol > 0) {
              sheet.getRange(index + 2, priorityCol).setValue(data.fields.priority.name);
            }
            
            updateCount++;
          }
        } catch (error) {
          console.error(`Error syncing ${jiraKey}:`, error);
        }
      }
    });
    
    logToSheet('JIRA_SYNC', 'SUCCESS', { updatedRows: updateCount });
    
  } catch (error) {
    console.error('Sync error:', error);
    logToSheet('JIRA_SYNC', 'ERROR', { error: error.toString() });
  }
}

// 실패한 티켓 재시도
function retryFailedJiraTickets() {
  try {
    if (!CONFIG.JIRA.apiToken) {
      console.log('Jira API token not configured.');
      return;
    }
    
    const sheet = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID)
      .getSheetByName('DCE Bug Report');
    
    const lastRow = sheet.getLastRow();
    if (lastRow <= 1) return;
    
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    const statusCol = headers.indexOf('Status') + 1;
    const jiraKeyCol = headers.indexOf('Jira Key') + 1;
    
    const dataRange = sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn());
    const values = dataRange.getValues();
    
    let retryCount = 0;
    values.forEach((row, index) => {
      const status = row[statusCol - 1];
      const jiraKey = row[jiraKeyCol - 1];
      
      if (status === 'Pending' && !jiraKey) {
        const retryData = {
          email: row[headers.indexOf('Email')],
          showroomCode: row[headers.indexOf('Showroom Code')],
          category: row[headers.indexOf('Category')],
          subject: row[headers.indexOf('Subject')],
          description: row[headers.indexOf('Description')],
          urlOrMenu: row[headers.indexOf('URL/Menu')],
          os: row[headers.indexOf('OS')],
          browser: row[headers.indexOf('Browser')],
          timestamp: new Date(row[headers.indexOf('Timestamp')]),
          ticketNumber: row[headers.indexOf('Ticket Number')],
          company: row[headers.indexOf('담당회사')]
        };
        
        const result = createJiraTicket(retryData);
        
        if (result.success) {
          sheet.getRange(index + 2, jiraKeyCol).setValue(result.jiraKey);
          sheet.getRange(index + 2, jiraKeyCol + 1).setValue(result.jiraUrl);
          sheet.getRange(index + 2, statusCol).setValue('In Jira');
          
          retryCount++;
          
          logToSheet('JIRA_RETRY', 'SUCCESS', {
            row: index + 2,
            jiraKey: result.jiraKey
          });
        }
      }
    });
    
    console.log(`Retried ${retryCount} failed tickets`);
    
  } catch (error) {
    console.error('Retry error:', error);
    logToSheet('JIRA_RETRY', 'ERROR', { error: error.toString() });
  }
}

// 트리거 설정
function setupTriggers() {
  // 기존 트리거 삭제
  ScriptApp.getProjectTriggers().forEach(trigger => {
    if (trigger.getHandlerFunction() === 'syncJiraStatuses' ||
        trigger.getHandlerFunction() === 'retryFailedJiraTickets') {
      ScriptApp.deleteTrigger(trigger);
    }
  });
  
  // 30분마다 Jira 동기화
  ScriptApp.newTrigger('syncJiraStatuses')
    .timeBased()
    .everyMinutes(30)
    .create();
  
  // 1시간마다 실패한 티켓 재시도
  ScriptApp.newTrigger('retryFailedJiraTickets')
    .timeBased()
    .everyHours(1)
    .create();
    
  console.log('Triggers set up successfully');
}

// ========== TEST FUNCTIONS ==========

// Jira 연결 테스트
function testJiraConnection() {
  if (!CONFIG.JIRA.apiToken) {
    console.error('API Token not configured!');
    return false;
  }
  
  try {
    const response = UrlFetchApp.fetch(
      `${CONFIG.JIRA.host}/rest/api/3/myself`,
      {
        headers: {
          'Authorization': `Basic ${Utilities.base64Encode(`${CONFIG.JIRA.email}:${CONFIG.JIRA.apiToken}`)}`,
          'Accept': 'application/json'
        },
        muteHttpExceptions: true
      }
    );
    
    if (response.getResponseCode() === 200) {
      const user = JSON.parse(response.getContentText());
      console.log('✅ Jira Connection Successful!');
      console.log('Connected as:', user.displayName);
      console.log('Email:', user.emailAddress);
      return true;
    } else {
      console.error('❌ Jira Connection Failed:', response.getResponseCode());
      console.error('Response:', response.getContentText());
      return false;
    }
  } catch (error) {
    console.error('❌ Connection Error:', error);
    return false;
  }
}

// 테스트 티켓 생성
function testCreateTicket() {
  const testData = {
    email: 'test@example.com',
    showroomCode: 'TEST001',
    category: 'Bug report',
    subject: 'Test Bug Report - ' + new Date().toISOString(),
    description: 'This is a test bug report to verify Jira integration',
    urlOrMenu: '/test/page',
    os: 'Windows',
    browser: 'Chrome',
    timestamp: new Date(),
    ticketNumber: generateTicketNumber('test@example.com', new Date())
  };
  
  console.log('Creating test ticket with data:', testData);
  
  const result = createJiraTicket(testData);
  
  if (result.success) {
    console.log('✅ Test Ticket Created Successfully!');
    console.log('Jira Key:', result.jiraKey);
    console.log('Jira URL:', result.jiraUrl);
  } else {
    console.error('❌ Test Ticket Creation Failed!');
    console.error('Error:', result.error);
  }
  
  return result;
}

// 전체 통합 테스트
function testFullIntegration() {
  console.log('=== Starting Full Integration Test ===');
  
  // 1. Jira 연결 테스트
  console.log('\n1. Testing Jira Connection...');
  const connectionSuccess = testJiraConnection();
  
  if (!connectionSuccess) {
    console.error('❌ Integration test failed: Cannot connect to Jira');
    return;
  }
  
  // 2. 테스트 제출 생성
  console.log('\n2. Creating test submission...');
  const testSubmission = {
    postData: {
      contents: 'showroomCode=TEST001&email=test%40example.com&category=Bug%20report&subject=Integration%20Test&description=Full%20integration%20test&os=Windows&browser=Chrome',
      type: 'application/x-www-form-urlencoded',
      length: 200
    }
  };
  
  const result = doPost(testSubmission);
  const responseData = JSON.parse(result.getContent());
  
  if (responseData.success) {
    console.log('✅ Test submission successful!');
    console.log('Response:', responseData);
  } else {
    console.error('❌ Test submission failed!');
    console.error('Response:', responseData);
  }
  
  console.log('\n=== Integration Test Complete ===');
}