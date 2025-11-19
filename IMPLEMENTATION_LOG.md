# DCE Jira Integration Implementation Log

## 프로젝트 개요
DCE Bug Report 시스템을 Jira와 Google Sheets에 연동하는 Node.js 서버 구현

## 구현 완료 사항 (2025-09-10)

### 1. 기본 서버 설정
- Express.js 기반 Node.js 서버 구축
- 환경변수 설정 (.env 파일)
  - Jira URL: wondermove-official.atlassian.net
  - Jira Project: DO
  - Jira Email: elsa@wondermove.net
  - API Token 설정 완료

### 2. 주요 기능 구현

#### 2.1 웹 폼 (public/index.html)
- Bug Report 제출 폼 UI
- 필수 필드:
  - Showroom Code
  - Email
  - Category (Bug report, Usage Inquiry, Content Inquiry, Improvement Proposal)
  - Subject
  - Description
- 선택 필드:
  - URL/Menu
  - OS
  - Browser
  - File Attachments (최대 5개, 각 10MB)

#### 2.2 Jira 티켓 생성 (server.js)
- POST /api/create-ticket 엔드포인트
- Jira REST API v3 사용
- Priority 자동 매핑:
  - Bug report → High
  - Usage Inquiry → Medium
  - Content Inquiry → Low
  - Improvement Proposal → Lowest
- Category 매핑 (Jira의 select list에 맞춤):
  - Bug report → Function
  - Usage Inquiry → UX
  - Content Inquiry → Contents
  - Improvement Proposal → etc

#### 2.3 Custom Fields 매핑
DO 프로젝트의 정확한 custom field ID:
- Showroom Code: customfield_10304
- Email: customfield_10332
- Category: customfield_10306 (select list 타입)
- URL/Menu: customfield_10301

#### 2.4 파일 첨부 기능
- Multer를 사용한 파일 업로드 처리
- 지원 파일 형식: 이미지(JPEG, PNG, GIF), PDF, 문서(DOC, DOCX), 텍스트(TXT, LOG)
- Jira에 직접 파일 첨부 (FormData 사용)
- 업로드 후 임시 파일 자동 삭제

#### 2.5 Google Sheets 연동
- 기존 Apps Script 엔드포인트 활용 (sheets-simple.js)
- Jira 티켓 생성 후 자동으로 Google Sheets에 데이터 추가
- 저장 필드:
  - Timestamp
  - Jira Key & URL
  - Showroom Code
  - Email
  - Category
  - URL/Menu
  - Subject
  - Description
  - OS
  - Browser
  - Priority
  - Status
  - Ticket ID
- Attachments 필드는 제거됨 (요청사항에 따라)

### 3. 추가 기능
- /api/health - 헬스 체크 엔드포인트
- /api/jira-fields - Jira 필드 정보 조회 (디버깅용)
- /api/category-options - Category 필드 옵션 조회
- /api/jira-webhook - Jira 변경사항 수신용 webhook (향후 활용 가능)

### 4. 패키지 의존성
```json
{
  "dependencies": {
    "@google-cloud/local-auth": "^3.0.1",
    "axios": "^1.6.0",
    "body-parser": "^1.20.2",
    "cors": "^2.8.5",
    "dotenv": "^16.3.1",
    "express": "^4.18.2",
    "google-auth-library": "^10.3.0",
    "googleapis": "^159.0.0",
    "multer": "^2.0.2"
  }
}
```

### 5. 파일 구조
```
dce-jira-integration/
├── server.js              # 메인 서버 파일
├── sheets-simple.js       # Google Sheets 연동
├── drive-upload.js        # Google Drive 업로드 (현재 미사용)
├── public/
│   └── index.html        # 웹 폼 UI
├── uploads/              # 임시 파일 업로드 디렉토리
├── .env                  # 환경변수
└── package.json          # 프로젝트 설정
```

## 작동 플로우
1. 사용자가 웹 폼에서 버그 리포트 제출
2. 서버가 Jira 티켓 생성 (DO 프로젝트)
3. 파일이 있으면 Jira에 직접 첨부
4. Google Sheets에 티켓 정보 자동 기록
5. 사용자에게 성공 메시지와 Jira 티켓 링크 표시

## 롤백 포인트
- 파일 첨부를 Google Drive 경유에서 Jira 직접 첨부로 변경함
- Google Sheets의 Attachments 필드 제거
- Apps Script 사용 제거 (파일 업로드 부분)

## 실행 방법
```bash
# 개발 모드
npm run dev

# 프로덕션 모드
npm start
```

## 테스트 URL
http://localhost:3000

## 주의사항
- Jira API Token은 환경변수로 관리
- 파일 업로드 시 임시 파일은 자동 삭제됨
- Google Sheets는 기존 Apps Script 엔드포인트 사용 중