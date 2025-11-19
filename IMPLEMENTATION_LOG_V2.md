# DCE Jira Integration Implementation Log V2

## 프로젝트 개요
DCE Bug Report 시스템을 Jira와 Google Sheets에 연동하는 Node.js 서버 구현

## 최종 작동 상태 (2025-09-12)

### 1. 환경 설정
```env
# Jira Configuration
JIRA_URL=https://wondermove-official.atlassian.net
JIRA_CLOUD_ID=7950d1dc-7e3a-495a-9d41-f2d2a33979e5
JIRA_EMAIL=elsa@wondermove.net
JIRA_API_TOKEN=[전체 범위 토큰 사용 중]
JIRA_PROJECT_KEY=DO
```

### 2. 주요 기능 구현 완료

#### 2.1 웹 폼 UI 업데이트
- 제목: "How can I help you?"
- 폰트: Kia Signature
- 디자인: 미니멀한 화이트 배경, 모든 입력 필드 border-radius: 0
- Category 드롭다운: Policy, UX, Function, Contents, etc
- 성공 메시지: "Success!" (Jira 티켓 번호 표시 제거)
- 하단 footer: "Go to Page" 버튼으로 Google Sheets 링크

#### 2.2 Jira 티켓 생성 
- POST /api/create-ticket 엔드포인트
- Custom Fields 매핑:
  - Showroom Code: customfield_10304
  - Email: customfield_10332
  - Category: customfield_10306 (select list)
  - URL/Menu: customfield_10301
- 파일 첨부: Jira에 직접 업로드
- Google Sheets 자동 연동

#### 2.3 양방향 동기화 구현
- 5분마다 자동 동기화 (sync-scheduler.js)
- Jira → Google Sheets 업데이트:
  - Priority
  - Assignee (customfield_10299 - Company Assignee 사용)
  - Start Date (customfield_10015)
  - Due Date
  - Completion Date (customfield_10335)
  - Status

#### 2.4 API 토큰 설정
- **스코프가 있는 토큰 요구사항** (새로 확인됨):
  - write:jira-work
  - read:jira-work
  - write:attachment:jira
  - read:project:jira
  - read:jql:jira
- **중요**: 스코프가 있는 토큰은 새 URL 형식 필요 (https://api.atlassian.com/ex/jira/{cloudId})
- **현재**: 전체 범위 토큰 사용 중 (모든 기능 정상 작동)

### 3. 코드 구조 업데이트
```javascript
// server.js와 sync-scheduler.js에 추가된 코드
const jiraCloudId = process.env.JIRA_CLOUD_ID;
const jiraApiUrl = jiraCloudId 
    ? `https://api.atlassian.com/ex/jira/${jiraCloudId}`
    : jiraUrl;
```

### 4. 해결된 문제들

#### 4.1 열 매핑 문제
- 문제: Google Sheets 데이터가 잘못된 열에 입력됨
- 해결: Apps Script의 열 순서 수정

#### 4.2 JQL 쿼리 문제
- 문제: 400 에러 발생
- 해결: 프로젝트 이름에 따옴표 추가 (`project = "DO"`)

#### 4.3 Assignee 필드 문제
- 문제: 개인 담당자가 업데이트되지 않음
- 해결: customfield_10299 (Company Assignee) 사용

#### 4.4 Category 매핑 문제
- 문제: Function이 etc로 변경됨
- 해결: mapCategory 함수 수정하여 원본 값 유지

#### 4.5 API 토큰 인증 문제
- 문제: 스코프가 있는 토큰 401 에러
- 원인: 잘못된 스코프 선택 및 URL 형식
- 해결: 전체 범위 토큰 사용 또는 올바른 스코프 선택

### 5. 작동 플로우
1. 사용자가 웹 폼에서 버그 리포트 제출
2. 서버가 Jira DO 프로젝트에 티켓 생성
3. 파일이 있으면 Jira에 직접 첨부
4. Google Sheets에 티켓 정보 자동 기록
5. 5분마다 Jira 변경사항을 Google Sheets에 동기화

### 6. 테스트 완료 사항
- ✅ 웹 폼 제출 → Jira 티켓 생성
- ✅ Jira 티켓 → Google Sheets 기록
- ✅ Jira 업데이트 → Google Sheets 동기화
- ✅ 파일 첨부 기능
- ✅ Company Assignee (customfield_10299) 동기화

### 7. 실행 방법
```bash
# 서버 시작
npm start

# 접속
http://localhost:3000
```

### 8. 주의사항
- Jira API Token은 환경변수로 관리
- 스코프가 있는 토큰 사용 시 새 URL 형식과 올바른 스코프 필요
- 현재 전체 범위 토큰으로 모든 기능 정상 작동
- 5분마다 자동 동기화 실행

## 롤백 포인트
- 2025-09-11: Category 드롭다운 변경 및 UI 업데이트
- 2025-09-12: API 토큰 스코프 확인 및 CloudID 지원 추가