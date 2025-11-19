// 간단한 Google Sheets 연동 (HTTP 요청 방식)
const axios = require('axios');

const SPREADSHEET_ID = process.env.GOOGLE_SPREADSHEET_ID;
const SHEET_NAME = 'DCE Bug Report';

// Google Apps Script Web App을 통한 연동
async function appendToSheetViaScript(data) {
    try {
        // 기존 Google Apps Script URL 사용
        const scriptUrl = 'https://script.google.com/macros/s/AKfycbw-JBFEvi7DSmcWYV7op-XdVJwSqVLTlOUiz2ANpHy6fhUT9Uc7swY51KU-Ihy07R7-/exec';
        
        // URLSearchParams로 데이터 준비
        const params = new URLSearchParams();
        params.append('action', 'add');
        params.append('sheetName', SHEET_NAME);
        
        // 데이터 필드 추가 (Google Sheets 열 순서대로)
        params.append('timestamp', new Date().toISOString());
        params.append('showroomCode', data.showroomCode || '');
        params.append('email', data.email || '');
        params.append('category', data.category || '');
        params.append('urlOrMenu', data.urlOrMenu || '');
        params.append('subject', data.subject || '');
        params.append('description', data.description || '');
        params.append('os', data.os || '');
        params.append('browser', data.browser || '');
        params.append('status', data.status || 'In Jira');
        params.append('priority', data.priority || 'Medium');
        // Jira 정보는 마지막에 추가 (Q, R 열)
        params.append('jiraKey', data.jiraKey || '');
        params.append('jiraUrl', data.jiraUrl || '');
        
        // Google Apps Script로 POST 요청
        const response = await axios.post(scriptUrl, params, {
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded'
            }
        });
        
        console.log('Added to Google Sheets via Apps Script:', response.data);
        return response.data;
        
    } catch (error) {
        console.error('Error adding to Google Sheets:', error.message);
        // 실패해도 에러를 throw하지 않고 로그만 남김
        return { success: false, error: error.message };
    }
}

module.exports = {
    appendToSheetViaScript
};