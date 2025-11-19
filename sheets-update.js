// Google Sheets 업데이트 (Apps Script 경유)
const axios = require('axios');

// Google Apps Script Web App URL
const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbw-JBFEvi7DSmcWYV7op-XdVJwSqVLTlOUiz2ANpHy6fhUT9Uc7swY51KU-Ihy07R7-/exec';

// Google Sheets 행 업데이트
async function updateSheetViaScript(jiraKey, updates) {
    try {
        // URLSearchParams로 데이터 준비
        const params = new URLSearchParams();
        params.append('action', 'update');
        params.append('jiraKey', jiraKey);
        
        // 업데이트할 필드들
        if (updates.priority) params.append('priority', updates.priority);
        if (updates.status) params.append('status', updates.status);
        if (updates.assignee) params.append('assignee', updates.assignee);
        if (updates.startDate) params.append('startDate', updates.startDate);
        if (updates.dueDate) params.append('dueDate', updates.dueDate);
        if (updates.completionDate) params.append('completionDate', updates.completionDate);
        if (updates.resolution) params.append('resolution', updates.resolution);
        
        // Google Apps Script로 POST 요청
        const response = await axios.post(APPS_SCRIPT_URL, params, {
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded'
            }
        });
        
        console.log('Updated Google Sheets via Apps Script:', response.data);
        return response.data;
        
    } catch (error) {
        console.error('Error updating Google Sheets:', error.message);
        return { success: false, error: error.message };
    }
}

module.exports = {
    updateSheetViaScript
};