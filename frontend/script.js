const dropZone = document.getElementById('drop-zone');
const fileInput = document.getElementById('file-input');
const urlForm = document.getElementById('url-form');
const urlInput = document.getElementById('url-input');
const uploadStatus = document.getElementById('upload-status');
const sourceList = document.getElementById('source-list');
const btnStudyGuide = document.getElementById('btn-study-guide');

const chatBox = document.getElementById('chat-box');
const chatForm = document.getElementById('chat-form');
const chatInput = document.getElementById('chat-input');
const sendBtn = document.getElementById('send-btn');
const suggestedQuestionsContainer = document.getElementById('suggested-questions');

let currentCollectionName = null;
let sources = [];

// Markdown config
marked.setOptions({
    highlight: function(code, lang) {
        const language = hljs.getLanguage(lang) ? lang : 'plaintext';
        return hljs.highlight(code, { language }).value;
    }
});

function addSource(name, isUrl = false) {
    sources.push({ name, isUrl });
    updateSourceList();
    if (sources.length > 0) {
        chatInput.disabled = false;
        sendBtn.disabled = false;
        btnStudyGuide.style.display = 'block';
    }
}

function updateSourceList() {
    sourceList.innerHTML = '';
    sources.forEach((source, index) => {
        const div = document.createElement('div');
        div.className = 'source-item';
        div.innerHTML = `
            <span title="${source.name}">${source.name.length > 25 ? source.name.substring(0, 25) + '...' : source.name}</span>
            <button class="delete-btn" onclick="deleteSource('${source.name}', ${index})">&times;</button>
        `;
        sourceList.appendChild(div);
    });
}

async function deleteSource(name, index) {
    if (!currentCollectionName) return;
    
    try {
        const response = await fetch('/api/delete-source', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ collectionName: currentCollectionName, sourceName: name })
        });
        
        if (response.ok) {
            sources.splice(index, 1);
            updateSourceList();
            if (sources.length === 0) {
                chatInput.disabled = true;
                sendBtn.disabled = true;
                btnStudyGuide.style.display = 'none';
            }
        }
    } catch (error) {
        console.error('Failed to delete source:', error);
    }
}

function displaySuggestedQuestions(questions) {
    suggestedQuestionsContainer.innerHTML = '';
    if (!questions || questions.length === 0) return;
    
    questions.forEach(q => {
        const btn = document.createElement('button');
        btn.className = 'suggested-chip';
        btn.textContent = q;
        btn.onclick = () => {
            chatInput.value = q;
            chatForm.dispatchEvent(new Event('submit'));
        };
        suggestedQuestionsContainer.appendChild(btn);
    });
}

async function handleFileUpload(file) {
    if (!file) return;
    
    const formData = new FormData();
    formData.append('file', file);
    if (currentCollectionName) {
        formData.append('collectionName', currentCollectionName);
    }

    uploadStatus.textContent = 'Processing document...';
    uploadStatus.style.color = 'var(--text-secondary)';

    try {
        const response = await fetch('/api/upload', {
            method: 'POST',
            body: formData
        });
        const data = await response.json();
        
        if (response.ok) {
            currentCollectionName = data.collectionName;
            uploadStatus.textContent = 'Ready.';
            uploadStatus.style.color = 'var(--success-color)';
            addSource(file.name);
            if (data.suggestedQuestions) displaySuggestedQuestions(data.suggestedQuestions);
        } else {
            throw new Error(data.detail || data.error || 'Upload failed');
        }
    } catch (error) {
        uploadStatus.textContent = error.message;
        uploadStatus.style.color = 'var(--error-color)';
    }
}

async function handleUrlUpload(url) {
    uploadStatus.textContent = 'Processing URL...';
    uploadStatus.style.color = 'var(--text-secondary)';

    try {
        const response = await fetch('/api/upload-url', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url, collectionName: currentCollectionName })
        });
        const data = await response.json();
        
        if (response.ok) {
            currentCollectionName = data.collectionName;
            uploadStatus.textContent = 'Ready.';
            uploadStatus.style.color = 'var(--success-color)';
            addSource(url, true);
            if (data.suggestedQuestions) displaySuggestedQuestions(data.suggestedQuestions);
            urlInput.value = '';
        } else {
            throw new Error(data.detail || data.error || 'Upload failed');
        }
    } catch (error) {
        uploadStatus.textContent = error.message;
        uploadStatus.style.color = 'var(--error-color)';
    }
}

// Drag & Drop
dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.style.borderColor = 'var(--accent-color)';
});
dropZone.addEventListener('dragleave', () => {
    dropZone.style.borderColor = 'var(--border-color)';
});
dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.style.borderColor = 'var(--border-color)';
    if (e.dataTransfer.files.length) handleFileUpload(e.dataTransfer.files[0]);
});
dropZone.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => {
    if (fileInput.files.length) handleFileUpload(fileInput.files[0]);
});

urlForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (urlInput.value) handleUrlUpload(urlInput.value);
});

function appendMessage(sender, content, sourcesData = []) {
    const div = document.createElement('div');
    div.className = `message ${sender}`;
    
    let htmlContent = sender === 'system' ? marked.parse(content) : content;
    
    if (sourcesData && sourcesData.length > 0) {
        htmlContent += `<div style="margin-top: 16px; font-size: 0.8rem; color: var(--text-secondary); border-top: 1px solid var(--border-color); padding-top: 8px;">
            <strong>Sources cited:</strong>
            <ul style="margin-top: 4px; padding-left: 16px;">
                ${sourcesData.map(s => `<li>Page ${s.page || 'N/A'}: ${s.content.substring(0, 50)}...</li>`).join('')}
            </ul>
        </div>`;
    }
    
    div.innerHTML = `<div class="message-content">${htmlContent}</div>`;
    chatBox.appendChild(div);
    chatBox.scrollTop = chatBox.scrollHeight;
}

chatForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const query = chatInput.value.trim();
    if (!query || !currentCollectionName) return;

    chatInput.value = '';
    suggestedQuestionsContainer.innerHTML = '';
    appendMessage('user', query);
    
    // Add thinking animation
    const div = document.createElement('div');
    div.className = `message system`;
    div.innerHTML = `<div class="message-content">
        <div class="typing-indicator"><span></span><span></span><span></span></div>
    </div>`;
    chatBox.appendChild(div);
    chatBox.scrollTop = chatBox.scrollHeight;
    
    const loadingMessage = chatBox.lastElementChild;
    const contentBox = loadingMessage.querySelector('.message-content');

    try {
        const response = await fetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query, collectionName: currentCollectionName })
        });
        
        if (!response.ok) {
            const data = await response.json();
            loadingMessage.remove();
            appendMessage('system', `Error: ${data.detail || data.error}`);
            return;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder("utf-8");
        let fullAnswer = "";
        let isFirstChunk = true;
        let buffer = "";

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop(); // keep the incomplete line in the buffer
            
            for (const line of lines) {
                if (line.startsWith('data: ')) {
                    const jsonStr = line.substring(6).trim();
                    if (!jsonStr) continue;
                    
                    try {
                        const data = JSON.parse(jsonStr);
                        
                        if (data.type === 'error') {
                            loadingMessage.remove();
                            appendMessage('system', `Error: ${data.message}`);
                            return;
                        } else if (data.type === 'chunk') {
                            if (isFirstChunk) {
                                contentBox.innerHTML = ''; // Remove typing indicator
                                isFirstChunk = false;
                            }
                            fullAnswer += data.content;
                            contentBox.innerHTML = marked.parse(fullAnswer);
                            chatBox.scrollTop = chatBox.scrollHeight;
                        } else if (data.type === 'metadata') {
                            // Render citations
                            if (data.sources && data.sources.length > 0) {
                                let sourcesHtml = `<div class="citations-box"><h4>Sources Cited</h4>`;
                                data.sources.forEach(s => {
                                    sourcesHtml += `<div class="citation-item"><strong>Page ${s.page || 'N/A'}:</strong> ${s.content.substring(0, 150)}...</div>`;
                                });
                                sourcesHtml += `</div>`;
                                contentBox.innerHTML += sourcesHtml;
                            }
                            if (data.suggestedQuestions) {
                                displaySuggestedQuestions(data.suggestedQuestions);
                            }
                            chatBox.scrollTop = chatBox.scrollHeight;
                        }
                    } catch (e) {
                        console.error("Error parsing stream data", e, jsonStr);
                    }
                }
            }
        }
    } catch (error) {
        loadingMessage.remove();
        appendMessage('system', `Error: ${error.message}`);
    }
});

btnStudyGuide.addEventListener('click', async () => {
    if (!currentCollectionName) return;
    
    btnStudyGuide.disabled = true;
    btnStudyGuide.textContent = "Generating...";
    appendMessage('user', 'Generate a Study Guide');
    appendMessage('system', 'Generating a comprehensive study guide...');
    const loadingMessage = chatBox.lastElementChild;

    try {
        const response = await fetch('/api/summary', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ collectionName: currentCollectionName })
        });
        const data = await response.json();
        loadingMessage.remove();
        
        if (response.ok) {
            appendMessage('system', data.summary);
        } else {
            appendMessage('system', `Error: ${data.detail || data.error}`);
        }
    } catch (error) {
        loadingMessage.remove();
        appendMessage('system', `Error: ${error.message}`);
    } finally {
        btnStudyGuide.disabled = false;
        btnStudyGuide.textContent = "Generate Study Guide";
    }
});
