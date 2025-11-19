// ============================================
// JIRA Integration for DCE Bug Report System
// Based on GTMS Architecture
// ============================================

// ========== CONFIGURATION ==========
const JIRA_CONFIG = {
  host: 'https://wondermove-official.atlassian.net',
  email: 'vision@wondermove.net', // Jira 계정 이메일
  apiToken: '', // Jira API 토큰 입력 필요
  projectKey: 'DO',
  issueTypeId: '10361', // Task
  
  // Custom field mappings (GTMS 기준)
  customFields: {
    assigneeCompany: 'customfield_10299',
    channel: 'customfield_10300',
    pageMenu: 'customfield_10301', 
    ddmsId: 'customfield_10304',
    category: 'customfield_10306',
    emailAddress: 'customfield_10332',
    issuedDate: 'customfield_10334'
  }
};

// Priority 매핑 (GTMS 표준)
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

// ========== TICKET NUMBER GENERATION ==========
function generateTicketNumber(email, timestamp) {
  // GTMS 형식: YYYY-MM-XXXXXXXX
  const date = new Date(timestamp || new Date());
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  
  // 이메일과 타임스탬프 기반 해시 생성
  const hashInput = email + date.getTime();
  const hash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, hashInput);
  const hashHex = hash.slice(0, 4).map(byte => ('0' + (byte & 0xFF).toString(16)).slice(-2)).join('').toUpperCase();
  
  return `${year}-${month}-${hashHex}`;
}

// ========== DUPLICATE CHECK ==========
function checkDuplicateSubmission(sheet, email, showroomCode) {
  try {
    const lastRow = sheet.getLastRow();
    if (lastRow <= 1) return false; // 헤더만 있거나 비어있음
    
    // 최근 24시간 내 동일 발송자 체크
    const now = new Date();
    const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    
    // 최근 100개 행만 체크 (성능 최적화)
    const startRow = Math.max(2, lastRow - 99);
    const numRows = lastRow - startRow + 1;
    
    if (numRows <= 0) return false;
    
    const dataRange = sheet.getRange(startRow, 1, numRows, 3); // Timestamp, Showroom, Email
    const values = dataRange.getValues();
    
    for (let i = values.length - 1; i >= 0; i--) {
      const rowTimestamp = new Date(values[i][0]);
      const rowShowroom = values[i][1];
      const rowEmail = values[i][2];
      
      if (rowTimestamp < oneDayAgo) break; // 24시간 이전 데이터는 무시
      
      if (rowEmail === email && rowShowroom === showroomCode) {
        return true; // 중복 발견
      }
    }
    
    return false;
  } catch (error) {
    console.error('Duplicate check error:', error);
    return false; // 에러 시 중복 체크 스킵
  }
}

// ========== JIRA TICKET CREATION ==========
function createJiraTicket(data) {
  try {
    const ticketNumber = generateTicketNumber(data.email, data.timestamp);
    
    // 제목 생성 (GTMS 로직 적용)
    const summary = data.subject && data.subject.length > 5 
      ? `[${ticketNumber}] ${data.subject}`
      : `[${ticketNumber}] Bug Report from ${data.showroomCode}`;
    
    // Description 생성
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
          content: [{ 
            type: 'text', 
            text: `Ticket Number: ${ticketNumber}` 
          }]
        },
        {
          type: 'paragraph',
          content: [{ 
            type: 'text', 
            text: `Showroom Code: ${data.showroomCode}` 
          }]
        },
        {
          type: 'paragraph',
          content: [{ 
            type: 'text', 
            text: `Category: ${data.category}` 
          }]
        },
        {
          type: 'paragraph',
          content: [{ 
            type: 'text', 
            text: `URL/Menu: ${data.urlOrMenu || 'Not specified'}` 
          }]
        },
        {
          type: 'heading',
          attrs: { level: 4 },
          content: [{ type: 'text', text: 'Description' }]
        },
        {
          type: 'paragraph',
          content: [{ 
            type: 'text', 
            text: data.description || 'No description provided' 
          }]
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
    
    // Jira Issue 데이터 구성
    const issueData = {
      fields: {
        project: { key: JIRA_CONFIG.projectKey },
        issuetype: { id: JIRA_CONFIG.issueTypeId },
        summary: summary,
        description: description,
        priority: { name: PRIORITY_MAP[data.category] || 'Medium' },
        labels: [
          'DCE',
          CATEGORY_MAP[data.category] || 'bug',
          data.os || '',
          data.browser || ''
        ].filter(Boolean),
        
        // Custom fields
        [JIRA_CONFIG.customFields.assigneeCompany]: data.company || 'Unassigned',
        [JIRA_CONFIG.customFields.channel]: 'DCE',
        [JIRA_CONFIG.customFields.pageMenu]: data.urlOrMenu || '',
        [JIRA_CONFIG.customFields.ddmsId]: data.showroomCode,
        [JIRA_CONFIG.customFields.category]: CATEGORY_MAP[data.category] || 'bug',
        [JIRA_CONFIG.customFields.emailAddress]: data.email,
        [JIRA_CONFIG.customFields.issuedDate]: Utilities.formatDate(new Date(data.timestamp), 'GMT', 'yyyy-MM-dd')
      }
    };
    
    // Jira API 호출
    const response = UrlFetchApp.fetch(
      `${JIRA_CONFIG.host}/rest/api/3/issue`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Basic ${Utilities.base64Encode(`${JIRA_CONFIG.email}:${JIRA_CONFIG.apiToken}`)}`,
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        payload: JSON.stringify(issueData),
        muteHttpExceptions: true
      }
    );
    
    const responseCode = response.getResponseCode();
    const responseText = response.getContentText();
    
    if (responseCode === 201) {
      const result = JSON.parse(responseText);
      return {
        success: true,
        ticketNumber: ticketNumber,
        jiraKey: result.key,
        jiraId: result.id,
        jiraUrl: `${JIRA_CONFIG.host}/browse/${result.key}`
      };
    } else {
      console.error('Jira API Error:', responseCode, responseText);
      return {
        success: false,
        ticketNumber: ticketNumber,
        error: `Jira API returned ${responseCode}: ${responseText}`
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

// ========== JIRA STATUS SYNC ==========
function syncJiraStatus(jiraKey) {
  try {
    const response = UrlFetchApp.fetch(
      `${JIRA_CONFIG.host}/rest/api/3/issue/${jiraKey}?fields=status,priority,assignee,updated`,
      {
        headers: {
          'Authorization': `Basic ${Utilities.base64Encode(`${JIRA_CONFIG.email}:${JIRA_CONFIG.apiToken}`)}`,
          'Accept': 'application/json'
        },
        muteHttpExceptions: true
      }
    );
    
    if (response.getResponseCode() === 200) {
      const data = JSON.parse(response.getContentText());
      return {
        status: data.fields.status.name,
        priority: data.fields.priority.name,
        assignee: data.fields.assignee ? data.fields.assignee.displayName : 'Unassigned',
        updated: data.fields.updated
      };
    }
    
    return null;
  } catch (error) {
    console.error('Sync Jira Status Error:', error);
    return null;
  }
}

// ========== SHEET UPDATE WITH JIRA INFO ==========
function updateSheetWithJiraInfo(sheet, rowIndex, jiraResult) {
  try {
    // Jira Key 컬럼 추가 (필요한 경우)
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    let jiraKeyCol = headers.indexOf('Jira Key') + 1;
    let ticketNumberCol = headers.indexOf('Ticket Number') + 1;
    let jiraUrlCol = headers.indexOf('Jira URL') + 1;
    
    // 컬럼이 없으면 추가
    if (jiraKeyCol === 0) {
      jiraKeyCol = sheet.getLastColumn() + 1;
      sheet.getRange(1, jiraKeyCol).setValue('Jira Key');
    }
    
    if (ticketNumberCol === 0) {
      ticketNumberCol = sheet.getLastColumn() + 1;
      sheet.getRange(1, ticketNumberCol).setValue('Ticket Number');
    }
    
    if (jiraUrlCol === 0) {
      jiraUrlCol = sheet.getLastColumn() + 1;
      sheet.getRange(1, jiraUrlCol).setValue('Jira URL');
    }
    
    // Jira 정보 업데이트
    if (jiraResult.success) {
      sheet.getRange(rowIndex, jiraKeyCol).setValue(jiraResult.jiraKey);
      sheet.getRange(rowIndex, ticketNumberCol).setValue(jiraResult.ticketNumber);
      sheet.getRange(rowIndex, jiraUrlCol).setValue(jiraResult.jiraUrl);
    } else {
      sheet.getRange(rowIndex, ticketNumberCol).setValue(jiraResult.ticketNumber || 'ERROR');
      sheet.getRange(rowIndex, jiraUrlCol).setValue('Failed: ' + jiraResult.error);
    }
    
  } catch (error) {
    console.error('Update Sheet Error:', error);
  }
}

// ========== LOGGING SYSTEM ==========
function logToSheet(action, status, details) {
  try {
    const SPREADSHEET_ID = '1iBq6t8300Kwl7OqCCRcAI9cdzjMOrvMOXO3IKqZqurE';
    const spreadsheet = SpreadsheetApp.openById(SPREADSHEET_ID);
    
    // Log 시트가 없으면 생성
    let logSheet;
    try {
      logSheet = spreadsheet.getSheetByName('System Logs');
    } catch (e) {
      logSheet = spreadsheet.insertSheet('System Logs');
      // 헤더 설정
      logSheet.getRange(1, 1, 1, 4).setValues([['Timestamp', 'Action', 'Status', 'Details']]);
    }
    
    // 로그 추가
    const timestamp = Utilities.formatDate(new Date(), 'GMT+9', 'yyyy-MM-dd HH:mm:ss');
    logSheet.appendRow([timestamp, action, status, JSON.stringify(details)]);
    
    // 오래된 로그 정리 (1000행 이상이면 오래된 것 삭제)
    if (logSheet.getLastRow() > 1000) {
      logSheet.deleteRows(2, 100); // 2번째 행부터 100개 삭제
    }
    
  } catch (error) {
    console.error('Logging Error:', error);
  }
}

// ========== TEST FUNCTIONS ==========
function testJiraConnection() {
  const response = UrlFetchApp.fetch(
    `${JIRA_CONFIG.host}/rest/api/3/myself`,
    {
      headers: {
        'Authorization': `Basic ${Utilities.base64Encode(`${JIRA_CONFIG.email}:${JIRA_CONFIG.apiToken}`)}`,
        'Accept': 'application/json'
      },
      muteHttpExceptions: true
    }
  );
  
  if (response.getResponseCode() === 200) {
    const user = JSON.parse(response.getContentText());
    console.log('Jira Connection Successful:', user.displayName);
    return true;
  } else {
    console.error('Jira Connection Failed:', response.getResponseCode());
    return false;
  }
}

function testCreateTicket() {
  const testData = {
    email: 'test@example.com',
    showroomCode: 'TEST001',
    category: 'Bug report',
    subject: 'Test Bug Report',
    description: 'This is a test bug report description',
    urlOrMenu: '/test/page',
    os: 'Windows',
    browser: 'Chrome',
    timestamp: new Date(),
    company: 'Test Company'
  };
  
  const result = createJiraTicket(testData);
  console.log('Test Result:', result);
}