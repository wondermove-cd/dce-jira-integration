const { google } = require('googleapis');
const sheets = google.sheets('v4');

// Google Sheets 설정
const SPREADSHEET_ID = process.env.GOOGLE_SPREADSHEET_ID;

// Google Sheets API 초기화 (API Key 방식)
function initSheetsAPI() {
    // API Key 방식 (읽기 전용)
    if (process.env.GOOGLE_API_KEY) {
        return sheets.spreadsheets.values;
    }
    
    // Service Account 방식 (읽기/쓰기)
    if (process.env.GOOGLE_SERVICE_ACCOUNT_KEY) {
        const auth = new google.auth.GoogleAuth({
            keyFile: process.env.GOOGLE_SERVICE_ACCOUNT_KEY,
            scopes: ['https://www.googleapis.com/auth/spreadsheets']
        });
        google.options({ auth });
        return sheets.spreadsheets.values;
    }
    
    // OAuth2 방식 (간단한 방법)
    const oauth2Client = new google.auth.OAuth2(
        process.env.GOOGLE_CLIENT_ID,
        process.env.GOOGLE_CLIENT_SECRET,
        'http://localhost:3000/auth/callback'
    );
    
    // 기존에 저장된 토큰이 있다면 사용
    if (process.env.GOOGLE_ACCESS_TOKEN) {
        oauth2Client.setCredentials({
            access_token: process.env.GOOGLE_ACCESS_TOKEN,
            refresh_token: process.env.GOOGLE_REFRESH_TOKEN
        });
        google.options({ auth: oauth2Client });
    }
    
    return sheets.spreadsheets.values;
}

// Google Sheets에 데이터 추가
async function appendToSheet(data) {
    try {
        const sheetsAPI = initSheetsAPI();
        
        // 현재 시간 (한국 시간)
        const kstDate = new Date(new Date().getTime() + (9 * 60 * 60 * 1000));
        const timestamp = kstDate.toISOString().replace('T', ' ').substring(0, 19);
        
        // 데이터 행 준비
        const values = [[
            timestamp,                          // Timestamp
            data.jiraKey || '',                 // Jira Key
            data.jiraUrl || '',                 // Jira URL  
            data.showroomCode || '',            // Showroom Code
            data.email || '',                   // Email
            data.category || '',                // Category
            data.urlOrMenu || '',               // URL/Menu
            data.subject || '',                 // Subject
            data.description || '',             // Description
            data.os || '',                      // OS
            data.browser || '',                 // Browser
            data.priority || 'Medium',          // Priority
            data.status || 'In Jira',           // Status
            data.ticketId || ''                 // Ticket ID
        ]];
        
        // Google Sheets에 추가
        const response = await sheetsAPI.append({
            spreadsheetId: SPREADSHEET_ID,
            range: 'DCE Bug Report!A:N',  // A부터 N열까지
            valueInputOption: 'USER_ENTERED',
            insertDataOption: 'INSERT_ROWS',
            resource: {
                values: values
            }
        });
        
        console.log('Added to Google Sheets:', response.data);
        return response.data;
        
    } catch (error) {
        console.error('Error adding to Google Sheets:', error);
        throw error;
    }
}

// Google Sheets에서 데이터 읽기
async function readFromSheet(range = 'DCE Bug Report!A:N') {
    try {
        const sheetsAPI = initSheetsAPI();
        
        const response = await sheetsAPI.get({
            spreadsheetId: SPREADSHEET_ID,
            range: range
        });
        
        return response.data.values;
        
    } catch (error) {
        console.error('Error reading from Google Sheets:', error);
        throw error;
    }
}

// Jira 상태 업데이트 시 Google Sheets 업데이트
async function updateSheetRow(jiraKey, updates) {
    try {
        const sheetsAPI = initSheetsAPI();
        
        // 먼저 모든 데이터를 읽어서 jiraKey에 해당하는 행 찾기
        const rows = await readFromSheet();
        
        let rowIndex = -1;
        for (let i = 0; i < rows.length; i++) {
            if (rows[i][1] === jiraKey) {  // Jira Key는 B열 (인덱스 1)
                rowIndex = i + 1;  // Sheets는 1부터 시작
                break;
            }
        }
        
        if (rowIndex === -1) {
            console.log('Jira key not found in sheet:', jiraKey);
            return null;
        }
        
        // 업데이트할 값 준비
        const updateValues = [];
        if (updates.status) {
            updateValues.push({
                range: `DCE Bug Report!M${rowIndex}`,  // Status 열
                values: [[updates.status]]
            });
        }
        if (updates.priority) {
            updateValues.push({
                range: `DCE Bug Report!L${rowIndex}`,  // Priority 열
                values: [[updates.priority]]
            });
        }
        
        // 배치 업데이트
        if (updateValues.length > 0) {
            const response = await sheetsAPI.batchUpdate({
                spreadsheetId: SPREADSHEET_ID,
                resource: {
                    valueInputOption: 'USER_ENTERED',
                    data: updateValues
                }
            });
            
            console.log('Updated Google Sheets row:', rowIndex);
            return response.data;
        }
        
        return null;
        
    } catch (error) {
        console.error('Error updating Google Sheets:', error);
        throw error;
    }
}

module.exports = {
    appendToSheet,
    readFromSheet,
    updateSheetRow
};