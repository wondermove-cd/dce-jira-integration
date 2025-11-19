const express = require('express');
const axios = require('axios');
const cors = require('cors');
const bodyParser = require('body-parser');
const path = require('path');
const multer = require('multer');
const fs = require('fs');
const FormData = require('form-data');
require('dotenv').config();
// const { appendToSheet, updateSheetRow } = require('./sheets-service');
const { appendToSheetViaScript } = require('./sheets-simple');
const { updateSheetViaScript } = require('./sheets-update');
const { setupSyncRoutes, startScheduler } = require('./sync-scheduler');

const app = express();
const PORT = process.env.PORT || 3000;

// Multer 설정 (파일 업로드)
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        const uploadDir = 'uploads/';
        if (!fs.existsSync(uploadDir)){
            fs.mkdirSync(uploadDir);
        }
        cb(null, uploadDir);
    },
    filename: function (req, file, cb) {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
    }
});

const upload = multer({ 
    storage: storage,
    limits: {
        fileSize: 10 * 1024 * 1024 // 10MB 제한
    },
    fileFilter: function (req, file, cb) {
        // 허용된 파일 형식
        const allowedTypes = /jpeg|jpg|png|gif|pdf|doc|docx|txt|log/;
        const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
        const mimetype = allowedTypes.test(file.mimetype);
        
        if (mimetype && extname) {
            return cb(null, true);
        } else {
            cb(new Error('Invalid file type. Only images, PDF, documents, and text files are allowed.'));
        }
    }
});

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(express.static('public'));

// Priority 매핑 함수
function mapPriority(category) {
    const priorityMap = {
        'Bug report': 'High',
        'Usage Inquiry': 'Medium',
        'Content Inquiry': 'Low',
        'Improvement Proposal': 'Lowest'
    };
    return priorityMap[category] || 'Medium';
}

// Category 매핑 함수 (웹 폼 카테고리 -> Jira 카테고리)
function mapCategory(formCategory) {
    // 웹폼에서 이미 Policy, UX, Function, Contents, etc로 보내므로
    // 그대로 전달하면 됨
    const validCategories = ['Policy', 'UX', 'Function', 'Contents', 'etc'];
    return validCategories.includes(formCategory) ? formCategory : 'etc';
}

// 홈페이지 라우트
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// 메인 API: Jira 티켓 생성 (파일 업로드 포함)
app.post('/api/create-ticket', upload.array('attachments', 5), async (req, res) => {
    console.log('Received form data:', req.body);
    
    const { 
        showroomCode, 
        email, 
        category, 
        urlOrMenu, 
        subject, 
        description, 
        os, 
        browser 
    } = req.body;

    // 필수 필드 검증
    if (!showroomCode || !email || !category || !subject || !description) {
        return res.status(400).json({ 
            success: false, 
            message: 'Please fill in all required fields.' 
        });
    }

    // Jira 설정
    const jiraUrl = process.env.JIRA_URL;
    const jiraCloudId = process.env.JIRA_CLOUD_ID;
    const jiraEmail = process.env.JIRA_EMAIL;
    const jiraApiToken = process.env.JIRA_API_TOKEN;
    const jiraProjectKey = process.env.JIRA_PROJECT_KEY;
    
    // 스코프가 있는 토큰을 사용하는 경우 새 URL 형식 사용
    const jiraApiUrl = jiraCloudId 
        ? `https://api.atlassian.com/ex/jira/${jiraCloudId}`
        : jiraUrl;

    const auth = Buffer.from(`${jiraEmail}:${jiraApiToken}`).toString('base64');

    // Jira 티켓 데이터 구성
    const ticketData = {
        fields: {
            project: {
                key: jiraProjectKey
            },
            summary: `[${showroomCode}] ${subject}`,
            description: {
                type: "doc",
                version: 1,
                content: [
                    {
                        type: "heading",
                        attrs: { level: 3 },
                        content: [
                            {
                                type: "text",
                                text: "Bug Report Details"
                            }
                        ]
                    },
                    {
                        type: "paragraph",
                        content: [
                            {
                                type: "text",
                                text: `Showroom Code: ${showroomCode}`
                            }
                        ]
                    },
                    {
                        type: "paragraph",
                        content: [
                            {
                                type: "text",
                                text: `Email: ${email}`
                            }
                        ]
                    },
                    {
                        type: "paragraph",
                        content: [
                            {
                                type: "text",
                                text: `Category: ${category}`
                            }
                        ]
                    },
                    {
                        type: "paragraph",
                        content: [
                            {
                                type: "text",
                                text: `URL/Menu: ${urlOrMenu || 'Not specified'}`
                            }
                        ]
                    },
                    {
                        type: "heading",
                        attrs: { level: 4 },
                        content: [
                            {
                                type: "text",
                                text: "Description"
                            }
                        ]
                    },
                    {
                        type: "paragraph",
                        content: [
                            {
                                type: "text",
                                text: description
                            }
                        ]
                    },
                    {
                        type: "heading",
                        attrs: { level: 4 },
                        content: [
                            {
                                type: "text",
                                text: "Environment"
                            }
                        ]
                    },
                    {
                        type: "paragraph",
                        content: [
                            {
                                type: "text",
                                text: `OS: ${os || 'Not specified'} | Browser: ${browser || 'Not specified'}`
                            }
                        ]
                    }
                ]
            },
            issuetype: {
                name: "Task"  // 또는 "Bug" - DO 프로젝트 설정에 따라
            },
            priority: {
                name: mapPriority(category)
            },
            labels: [
                "DCE",
                "web-form",
                category.toLowerCase().replace(/\s+/g, '-')
            ]
        }
    };

    // Custom fields 추가 - DO 프로젝트용
    ticketData.fields.customfield_10304 = showroomCode;  // Showroom Code
    ticketData.fields.customfield_10332 = email;         // Email
    ticketData.fields.customfield_10306 = { value: mapCategory(category) };  // Category (select list field - mapped)
    ticketData.fields.customfield_10301 = urlOrMenu;     // URL/Menu

    try {
        console.log('Creating Jira ticket...');
        console.log('Jira URL:', `${jiraApiUrl}/rest/api/3/issue`);
        
        const response = await axios.post(
            `${jiraApiUrl}/rest/api/3/issue`,
            ticketData,
            {
                headers: {
                    'Authorization': `Basic ${auth}`,
                    'Content-Type': 'application/json',
                    'Accept': 'application/json'
                }
            }
        );

        console.log('Jira ticket created successfully:', response.data);
        
        // 파일을 Jira에 직접 첨부
        let attachmentUrls = [];
        if (req.files && req.files.length > 0) {
            console.log('Attaching files to Jira ticket...');
            
            for (const file of req.files) {
                try {
                    // FormData 생성
                    const formData = new FormData();
                    formData.append('file', fs.createReadStream(file.path), {
                        filename: file.originalname,
                        contentType: file.mimetype
                    });
                    
                    // Jira에 파일 첨부
                    const attachmentResponse = await axios.post(
                        `${jiraApiUrl}/rest/api/3/issue/${response.data.key}/attachments`,
                        formData,
                        {
                            headers: {
                                'Authorization': `Basic ${auth}`,
                                'X-Atlassian-Token': 'no-check',
                                ...formData.getHeaders()
                            },
                            maxContentLength: Infinity,
                            maxBodyLength: Infinity
                        }
                    );
                    
                    console.log(`File ${file.originalname} attached successfully`);
                    
                    // 첨부 파일 URL 수집
                    if (attachmentResponse.data && attachmentResponse.data.length > 0) {
                        const attachment = attachmentResponse.data[0];
                        const attachmentUrl = `${jiraUrl}/secure/attachment/${attachment.id}/${attachment.filename}`;
                        attachmentUrls.push(attachmentUrl);
                    }
                } catch (error) {
                    console.error(`Failed to attach file ${file.originalname}:`, error.message);
                }
                
                // 임시 파일 삭제
                if (fs.existsSync(file.path)) {
                    fs.unlinkSync(file.path);
                }
            }
        }
        
        // Google Sheets에 데이터 추가
        try {
            await appendToSheetViaScript({
                jiraKey: response.data.key,
                jiraUrl: `${jiraUrl}/browse/${response.data.key}`,
                showroomCode: showroomCode,
                email: email,
                category: category,
                urlOrMenu: urlOrMenu,
                subject: subject,
                description: description,
                os: os,
                browser: browser,
                priority: mapPriority(category),
                status: 'To Do',
                ticketId: response.data.id
            });
            console.log('Added to Google Sheets successfully');
        } catch (sheetsError) {
            console.error('Failed to add to Google Sheets:', sheetsError);
            // Sheets 실패해도 Jira 성공은 유지
        }
        
        res.json({ 
            success: true, 
            message: 'Ticket created successfully!',
            ticketKey: response.data.key,
            ticketId: response.data.id,
            ticketUrl: `${jiraUrl}/browse/${response.data.key}`
        });
        
    } catch (error) {
        console.error('Error creating Jira ticket:', error.response?.data || error.message);
        
        if (error.response?.status === 401) {
            res.status(401).json({ 
                success: false, 
                message: 'Jira authentication failed. Please check your API token.' 
            });
        } else if (error.response?.status === 404) {
            res.status(404).json({ 
                success: false, 
                message: 'Jira project or URL not found.' 
            });
        } else if (error.response?.status === 400) {
            res.status(400).json({ 
                success: false, 
                message: 'Invalid ticket data.',
                error: error.response?.data?.errors || error.response?.data
            });
        } else {
            res.status(500).json({ 
                success: false, 
                message: 'An error occurred while creating the ticket.',
                error: error.response?.data?.errors || error.message
            });
        }
    }
});

// Jira Webhook 엔드포인트 (Jira에서 변경사항 발생 시 호출)
app.post('/api/jira-webhook', async (req, res) => {
    console.log('Received Jira webhook event');
    
    try {
        const { issue, webhookEvent, changelog } = req.body;
        
        if (issue && issue.key) {
            // 변경된 필드 수집
            const updates = {};
            
            // 기본 필드
            if (issue.fields.status) {
                updates.status = issue.fields.status.name;
            }
            if (issue.fields.priority) {
                updates.priority = issue.fields.priority.name;
            }
            if (issue.fields.assignee) {
                updates.assignee = issue.fields.assignee.displayName || issue.fields.assignee.emailAddress;
            }
            if (issue.fields.resolution) {
                updates.resolution = issue.fields.resolution.name;
            }
            
            // 날짜 필드 처리
            // Start Date (customfield_10055 - Planned start)
            if (issue.fields.customfield_10055) {
                updates.startDate = issue.fields.customfield_10055;
            }
            // Due Date (duedate 필드)
            if (issue.fields.duedate) {
                updates.dueDate = issue.fields.duedate;
            }
            // Completion Date (resolutiondate 필드)
            if (issue.fields.resolutiondate) {
                updates.completionDate = issue.fields.resolutiondate;
            }
            
            console.log(`Jira issue ${issue.key} updated:`, updates);
            
            // Google Sheets 업데이트
            if (Object.keys(updates).length > 0) {
                try {
                    await updateSheetViaScript(issue.key, updates);
                    console.log('Google Sheets updated successfully');
                } catch (error) {
                    console.error('Failed to update Google Sheets:', error);
                }
            }
        }
        
        res.status(200).json({ received: true });
    } catch (error) {
        console.error('Webhook processing error:', error);
        res.status(500).json({ error: 'Webhook processing failed' });
    }
});

// 헬스 체크
app.get('/api/health', (req, res) => {
    res.json({ 
        status: 'ok', 
        timestamp: new Date().toISOString() 
    });
});

// Jira 필드 정보 조회 (디버깅용)
app.get('/api/jira-fields', async (req, res) => {
    const jiraUrl = process.env.JIRA_URL;
    const jiraCloudId = process.env.JIRA_CLOUD_ID;
    const jiraEmail = process.env.JIRA_EMAIL;
    const jiraApiToken = process.env.JIRA_API_TOKEN;
    const jiraApiUrl = jiraCloudId ? `https://api.atlassian.com/ex/jira/${jiraCloudId}` : jiraUrl;
    const auth = Buffer.from(`${jiraEmail}:${jiraApiToken}`).toString('base64');
    
    try {
        const response = await axios.get(
            `${jiraApiUrl}/rest/api/3/field`,
            {
                headers: {
                    'Authorization': `Basic ${auth}`,
                    'Accept': 'application/json'
                }
            }
        );
        
        // Custom field만 필터링
        const customFields = response.data.filter(field => field.custom === true);
        
        res.json({
            totalFields: response.data.length,
            customFields: customFields.map(field => ({
                id: field.id,
                name: field.name,
                key: field.key
            }))
        });
    } catch (error) {
        res.status(500).json({ 
            error: 'Failed to fetch fields',
            message: error.message 
        });
    }
});

// Category 필드 옵션 조회
app.get('/api/category-options', async (req, res) => {
    const jiraUrl = process.env.JIRA_URL;
    const jiraCloudId = process.env.JIRA_CLOUD_ID;
    const jiraEmail = process.env.JIRA_EMAIL;
    const jiraApiToken = process.env.JIRA_API_TOKEN;
    const jiraProjectKey = process.env.JIRA_PROJECT_KEY;
    const jiraApiUrl = jiraCloudId ? `https://api.atlassian.com/ex/jira/${jiraCloudId}` : jiraUrl;
    const auth = Buffer.from(`${jiraEmail}:${jiraApiToken}`).toString('base64');
    
    try {
        // 이슈 생성 메타데이터 조회
        const response = await axios.get(
            `${jiraApiUrl}/rest/api/3/issue/createmeta?projectKeys=${jiraProjectKey}&issuetypeNames=Task&expand=projects.issuetypes.fields`,
            {
                headers: {
                    'Authorization': `Basic ${auth}`,
                    'Accept': 'application/json'
                }
            }
        );
        
        const project = response.data.projects[0];
        const issueType = project.issuetypes[0];
        const categoryField = issueType.fields.customfield_10306;
        
        res.json({
            fieldName: categoryField?.name,
            allowedValues: categoryField?.allowedValues || [],
            fieldType: categoryField?.schema?.type,
            required: categoryField?.required
        });
    } catch (error) {
        res.status(500).json({ 
            error: 'Failed to fetch category options',
            message: error.message 
        });
    }
});

// Jira 이슈 정보 조회 및 Sheets 동기화 (thủ công)
app.get('/api/sync-issue/:issueKey', async (req, res) => {
    const { issueKey } = req.params;
    const jiraUrl = process.env.JIRA_URL;
    const jiraCloudId = process.env.JIRA_CLOUD_ID;
    const jiraEmail = process.env.JIRA_EMAIL;
    const jiraApiToken = process.env.JIRA_API_TOKEN;
    const jiraApiUrl = jiraCloudId ? `https://api.atlassian.com/ex/jira/${jiraCloudId}` : jiraUrl;
    const auth = Buffer.from(`${jiraEmail}:${jiraApiToken}`).toString('base64');
    
    try {
        // Jira에서 이슈 정보 조회
        const response = await axios.get(
            `${jiraApiUrl}/rest/api/3/issue/${issueKey}`,
            {
                headers: {
                    'Authorization': `Basic ${auth}`,
                    'Accept': 'application/json'
                }
            }
        );
        
        const issue = response.data;
        const updates = {};
        
        // 필드 매핑
        if (issue.fields.status) updates.status = issue.fields.status.name;
        if (issue.fields.priority) updates.priority = issue.fields.priority.name;
        if (issue.fields.assignee) {
            updates.assignee = issue.fields.assignee.displayName || issue.fields.assignee.emailAddress;
        }
        if (issue.fields.resolution) updates.resolution = issue.fields.resolution.name;
        if (issue.fields.customfield_10055) updates.startDate = issue.fields.customfield_10055;
        if (issue.fields.duedate) updates.dueDate = issue.fields.duedate;
        if (issue.fields.resolutiondate) updates.completionDate = issue.fields.resolutiondate;
        
        // Google Sheets 업데이트
        await updateSheetViaScript(issueKey, updates);
        
        res.json({
            success: true,
            message: 'Issue synced successfully',
            issueKey: issueKey,
            updates: updates
        });
    } catch (error) {
        console.error('Error syncing issue:', error.message);
        res.status(500).json({
            success: false,
            error: 'Failed to sync issue',
            message: error.message
        });
    }
});

// 동기화 라우트 설정
setupSyncRoutes(app);

app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
    console.log(`Open http://localhost:${PORT} in your browser`);
    console.log('\nJira Configuration:');
    console.log(`- URL: ${process.env.JIRA_URL}`);
    console.log(`- Project: ${process.env.JIRA_PROJECT_KEY}`);
    console.log(`- Email: ${process.env.JIRA_EMAIL}`);
    
    // 자동 동기화 스케줄러 시작 (5분마다)
    console.log('\nStarting auto-sync scheduler (every 5 minutes)...');
    startScheduler(5);
});