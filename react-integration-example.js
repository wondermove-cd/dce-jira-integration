// React 컴포넌트에서 사용하는 방법

// 1. 기존 Google Apps Script URL을 새 서버 URL로 변경
const OLD_URL = "https://script.google.com/macros/s/AKfycbzegwLn3j3Vi0Cgs086lmvOdqa0y3F1x8VzgKyjHLHb0Bd9dinPy8GFNcJqbptTYZxMDg/exec";
const NEW_URL = "http://localhost:3000/api/create-ticket";  // 개발용
// const NEW_URL = "https://your-server.vercel.app/api/create-ticket";  // 배포용

// 2. handleSubmit 함수 수정
const handleSubmit = async (e) => {
  e.preventDefault();
  
  setIsSubmitting(true);
  setSubmitStatus(null);
  
  try {
    // 폼 데이터 준비 (기존과 동일)
    const submissionData = {
      showroomCode: formData.showroomCode,
      email: formData.email,
      category: formData.category,
      urlOrMenu: formData.urlOrMenu,
      subject: formData.subject,
      description: formData.description,
      os: formData.os,
      browser: formData.browser
    };
    
    // 새 서버로 요청
    const response = await fetch(NEW_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(submissionData)
    });
    
    const result = await response.json();
    
    if (result.success) {
      console.log("✅ Jira ticket created:", result.ticketKey);
      setSubmitStatus("success");
      
      // 성공 메시지에 Jira 링크 포함
      setSuccessMessage(
        `Form submitted successfully! Jira ticket: ${result.ticketKey}`
      );
      
      // 폼 리셋
      setFormData({
        showroomCode: "",
        email: "",
        category: "Bug report",
        urlOrMenu: "",
        subject: "",
        description: "",
        os: "",
        browser: ""
      });
    } else {
      console.error("❌ Submission failed:", result.message);
      setSubmitStatus("error");
      setErrorMessage(result.message);
    }
    
  } catch (error) {
    console.error("Submission error:", error);
    setSubmitStatus("error");
    setErrorMessage("Failed to submit. Please try again.");
  } finally {
    setIsSubmitting(false);
  }
};

// 3. 파일 업로드가 필요한 경우 (추가 구현 필요)
const handleFileUpload = async (files) => {
  const formData = new FormData();
  
  files.forEach(file => {
    formData.append('files', file);
  });
  
  // 파일 업로드 엔드포인트 추가 필요
  const response = await fetch(`${NEW_URL}/upload`, {
    method: 'POST',
    body: formData
  });
  
  return response.json();
};