// Google Drive 파일 업로드 (Apps Script 경유)
const axios = require('axios');
const FormData = require('form-data');
const fs = require('fs');

// Google Apps Script Web App URL (파일 업로드용)
const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbzegwLn3j3Vi0Cgs086lmvOdqa0y3F1x8VzgKyjHLHb0Bd9dinPy8GFNcJqbptTYZxMDg/exec';

// 파일을 Google Drive에 업로드하고 공유 링크 받기
async function uploadToDrive(filePath, originalName, mimeType) {
    try {
        const fileContent = fs.readFileSync(filePath);
        const base64Content = fileContent.toString('base64');
        
        // Apps Script로 파일 업로드 요청
        const response = await axios.post(APPS_SCRIPT_URL, {
            action: 'uploadFile',
            fileName: originalName,
            mimeType: mimeType,
            content: base64Content
        }, {
            headers: {
                'Content-Type': 'application/json'
            }
        });
        
        if (response.data && response.data.fileUrl) {
            console.log(`File uploaded to Google Drive: ${response.data.fileUrl}`);
            return {
                success: true,
                fileUrl: response.data.fileUrl,
                fileId: response.data.fileId,
                fileName: originalName
            };
        } else {
            throw new Error('Failed to get file URL from Apps Script');
        }
    } catch (error) {
        console.error('Error uploading to Google Drive:', error.message);
        return {
            success: false,
            error: error.message
        };
    }
}

// 여러 파일을 Google Drive에 업로드
async function uploadMultipleToDrive(files) {
    if (!files || files.length === 0) {
        return [];
    }
    
    const uploadPromises = files.map(file => 
        uploadToDrive(file.path, file.originalname, file.mimetype)
    );
    
    const results = await Promise.all(uploadPromises);
    
    // 성공한 업로드만 필터링
    return results.filter(result => result.success);
}

module.exports = {
    uploadToDrive,
    uploadMultipleToDrive
};