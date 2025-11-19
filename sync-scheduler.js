// Jira 동기화 스케줄러
const axios = require('axios');
const { updateSheetViaScript } = require('./sheets-update');
require('dotenv').config();

// 마지막 동기화 시간 저장
let lastSyncTime = null;
let syncInterval = null;

// 최근 변경된 이슈만 가져오기
async function fetchRecentlyUpdatedIssues(minutes = 30) {
    const jiraUrl = process.env.JIRA_URL;
    const jiraCloudId = process.env.JIRA_CLOUD_ID;
    const jiraEmail = process.env.JIRA_EMAIL;
    const jiraApiToken = process.env.JIRA_API_TOKEN;
    const jiraProjectKey = process.env.JIRA_PROJECT_KEY;
    const jiraApiUrl = jiraCloudId ? `https://api.atlassian.com/ex/jira/${jiraCloudId}` : jiraUrl;
    const auth = Buffer.from(`${jiraEmail}:${jiraApiToken}`).toString('base64');
    
    try {
        // JQL: 최근 X분 내에 업데이트된 이슈
        const jql = `project = "${jiraProjectKey}" AND updated >= "-${minutes}m" ORDER BY updated DESC`;
        
        console.log(`[${new Date().toLocaleTimeString()}] Checking for issues updated in last ${minutes} minutes...`);
        
        const response = await axios.get(
            `${jiraApiUrl}/rest/api/3/search`,
            {
                params: {
                    jql: jql,
                    maxResults: 50,
                    fields: 'key,status,priority,assignee,customfield_10299,resolution,duedate,customfield_10015,customfield_10335,summary,updated',
                    expand: 'names,schema,operations,editmeta,changelog,renderedFields'
                },
                headers: {
                    'Authorization': `Basic ${auth}`,
                    'Accept': 'application/json'
                }
            }
        );
        
        return response.data.issues;
    } catch (error) {
        console.error('Error fetching updated issues:', error.message);
        return [];
    }
}

// 모든 DO 프로젝트 이슈 가져오기 (전체 동기화용)
async function fetchAllIssues() {
    const jiraUrl = process.env.JIRA_URL;
    const jiraCloudId = process.env.JIRA_CLOUD_ID;
    const jiraEmail = process.env.JIRA_EMAIL;
    const jiraApiToken = process.env.JIRA_API_TOKEN;
    const jiraProjectKey = process.env.JIRA_PROJECT_KEY;
    const jiraApiUrl = jiraCloudId ? `https://api.atlassian.com/ex/jira/${jiraCloudId}` : jiraUrl;
    const auth = Buffer.from(`${jiraEmail}:${jiraApiToken}`).toString('base64');
    
    try {
        const jql = `project = ${jiraProjectKey} ORDER BY created DESC`;
        
        console.log(`[${new Date().toLocaleTimeString()}] Fetching all DO project issues...`);
        
        const response = await axios.get(
            `${jiraApiUrl}/rest/api/3/search`,
            {
                params: {
                    jql: jql,
                    maxResults: 200,
                    fields: 'key,status,priority,assignee,customfield_10299,resolution,duedate,customfield_10015,customfield_10335,summary'
                },
                headers: {
                    'Authorization': `Basic ${auth}`,
                    'Accept': 'application/json'
                }
            }
        );
        
        return response.data.issues;
    } catch (error) {
        console.error('Error fetching all issues:', error.message);
        return [];
    }
}

// 단일 이슈 동기화
async function syncSingleIssue(issue) {
    const updates = {};
    
    // 필드 매핑
    if (issue.fields.status) {
        updates.status = issue.fields.status.name;
    }
    if (issue.fields.priority) {
        updates.priority = issue.fields.priority.name;
    }
    
    // 담당자 필드 - customfield_10299 (Assignee company) 사용
    if (issue.fields.customfield_10299 && issue.fields.customfield_10299.value) {
        updates.assignee = issue.fields.customfield_10299.value;
    } else if (issue.fields.assignee) {
        // 개인 담당자가 있으면 그것을 사용
        updates.assignee = issue.fields.assignee.displayName || issue.fields.assignee.emailAddress || 'Unassigned';
    } else {
        updates.assignee = 'Unassigned';
    }
    if (issue.fields.resolution) {
        updates.resolution = issue.fields.resolution.name;
    } else {
        updates.resolution = '';
    }
    
    // 날짜 필드
    // Start Date (customfield_10015)
    if (issue.fields.customfield_10015) {
        updates.startDate = issue.fields.customfield_10015;
    } else {
        updates.startDate = '';
    }
    
    // Due Date (표준 필드)
    if (issue.fields.duedate) {
        updates.dueDate = issue.fields.duedate;
    } else {
        updates.dueDate = '';
    }
    
    // Completion Date (customfield_10335)
    if (issue.fields.customfield_10335) {
        updates.completionDate = issue.fields.customfield_10335;
    } else {
        updates.completionDate = '';
    }
    
    // Google Sheets 업데이트
    try {
        console.log(`Syncing ${issue.key} with updates:`, updates);
        const result = await updateSheetViaScript(issue.key, updates);
        console.log(`Sheet update result for ${issue.key}:`, result);
        return { success: true, key: issue.key };
    } catch (error) {
        console.error(`Failed to sync ${issue.key}:`, error.message);
        return { success: false, key: issue.key };
    }
}

// 주기적 동기화 실행
async function runPeriodicSync(intervalMinutes = 30) {
    const issues = await fetchRecentlyUpdatedIssues(intervalMinutes);
    
    if (issues.length === 0) {
        console.log(`[${new Date().toLocaleTimeString()}] No updates found in last ${intervalMinutes} minutes`);
        return { updated: 0, total: 0 };
    }
    
    console.log(`[${new Date().toLocaleTimeString()}] Found ${issues.length} updated issues`);
    
    let successCount = 0;
    for (const issue of issues) {
        const result = await syncSingleIssue(issue);
        if (result.success) {
            console.log(`  ✓ Synced: ${issue.key} - ${issue.fields.summary}`);
            successCount++;
        } else {
            console.log(`  ✗ Failed: ${issue.key}`);
        }
        // API 제한 방지
        await new Promise(resolve => setTimeout(resolve, 200));
    }
    
    lastSyncTime = new Date();
    console.log(`[${new Date().toLocaleTimeString()}] Sync complete: ${successCount}/${issues.length} issues updated\n`);
    
    return { updated: successCount, total: issues.length };
}

// 전체 동기화 (초기화 또는 수동 실행)
async function runFullSync() {
    console.log('\n========================================');
    console.log('Running FULL synchronization...');
    console.log('========================================\n');
    
    const issues = await fetchAllIssues();
    
    if (issues.length === 0) {
        console.log('No issues found in DO project');
        return { updated: 0, total: 0 };
    }
    
    console.log(`Found ${issues.length} total issues in DO project\n`);
    
    let successCount = 0;
    for (const issue of issues) {
        const result = await syncSingleIssue(issue);
        if (result.success) {
            console.log(`  ✓ Synced: ${issue.key}`);
            successCount++;
        } else {
            console.log(`  ✗ Failed: ${issue.key}`);
        }
        // API 제한 방지
        await new Promise(resolve => setTimeout(resolve, 300));
    }
    
    lastSyncTime = new Date();
    console.log(`\nFull sync complete: ${successCount}/${issues.length} issues updated`);
    console.log('========================================\n');
    
    return { updated: successCount, total: issues.length };
}

// 스케줄러 시작
function startScheduler(intervalMinutes = 5) {
    console.log('\n========================================');
    console.log('Jira Sync Scheduler Started');
    console.log(`Checking every ${intervalMinutes} minutes for updates`);
    console.log('Press Ctrl+C to stop');
    console.log('========================================\n');
    
    // 초기 실행 (최근 1시간 변경사항)
    runPeriodicSync(60);
    
    // 주기적 실행 설정
    syncInterval = setInterval(() => {
        runPeriodicSync(intervalMinutes * 2); // 주기의 2배 시간 동안 변경사항 체크
    }, intervalMinutes * 60 * 1000);
    
    return syncInterval;
}

// 스케줄러 중지
function stopScheduler() {
    if (syncInterval) {
        clearInterval(syncInterval);
        console.log('Scheduler stopped');
    }
}

// Express 서버에 통합할 수 있는 엔드포인트
function setupSyncRoutes(app) {
    // 수동 동기화 트리거 (최근 변경사항)
    app.get('/api/sync/trigger', async (req, res) => {
        const minutes = parseInt(req.query.minutes) || 30;
        console.log(`Manual sync triggered for last ${minutes} minutes`);
        const result = await runPeriodicSync(minutes);
        res.json({
            success: true,
            message: `Synced ${result.updated} issues`,
            lastSync: lastSyncTime,
            details: result
        });
    });
    
    // 전체 동기화 (모든 이슈)
    app.get('/api/sync/full', async (req, res) => {
        console.log('Full sync triggered');
        const result = await runFullSync();
        res.json({
            success: true,
            message: `Full sync completed: ${result.updated} issues`,
            lastSync: lastSyncTime,
            details: result
        });
    });
    
    // 동기화 상태 확인
    app.get('/api/sync/status', (req, res) => {
        res.json({
            schedulerRunning: syncInterval !== null,
            lastSync: lastSyncTime,
            status: syncInterval ? 'running' : 'stopped'
        });
    });
    
    // 스케줄러 시작/중지
    app.post('/api/sync/scheduler', (req, res) => {
        const { action, interval } = req.body;
        
        if (action === 'start') {
            if (syncInterval) {
                return res.json({ success: false, message: 'Scheduler already running' });
            }
            startScheduler(interval || 5);
            res.json({ success: true, message: 'Scheduler started' });
        } else if (action === 'stop') {
            stopScheduler();
            res.json({ success: true, message: 'Scheduler stopped' });
        } else {
            res.status(400).json({ success: false, message: 'Invalid action' });
        }
    });
}

module.exports = {
    fetchRecentlyUpdatedIssues,
    fetchAllIssues,
    syncSingleIssue,
    runPeriodicSync,
    runFullSync,
    startScheduler,
    stopScheduler,
    setupSyncRoutes
};

// 직접 실행 시
if (require.main === module) {
    const interval = process.argv[2] || 5; // 기본 5분
    startScheduler(parseInt(interval));
}