document.addEventListener('DOMContentLoaded', () => {
    const dropZone = document.getElementById('drop-zone');
    const fileInput = document.getElementById('file-input');
    const uploadStatus = document.getElementById('upload-status');
    const sourceList = document.getElementById('source-list');
    
    const chatForm = document.getElementById('chat-form');
    const chatInput = document.getElementById('chat-input');
    const chatBox = document.getElementById('chat-box');
    const sendBtn = document.getElementById('send-btn');
    const btnStudyGuide = document.getElementById('btn-study-guide');
    const suggestedQuestionsDiv = document.getElementById('suggested-questions');
    
    const urlForm = document.getElementById('url-form');
    const urlInput = document.getElementById('url-input');

    let currentCollectionName = null;

    // Drag and Drop functionality
    dropZone.addEventListener('click', () => fileInput.click());

    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropZone.classList.add('dragover');
    });

    dropZone.addEventListener('dragleave', () => {
        dropZone.classList.remove('dragover');
    });

    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('dragover');
        if (e.dataTransfer.files.length) {
            handleFileUpload(e.dataTransfer.files[0]);
        }
    });

    fileInput.addEventListener('change', (e) => {
        if (e.target.files.length) {
            handleFileUpload(e.target.files[0]);
        }
    });

    async function handleFileUpload(file) {
        if (file.type !== 'application/pdf' && file.type !== 'text/csv' && !file.name.endsWith('.csv')) {
            setStatus('Please upload a PDF or CSV file.', 'error');
            return;
        }

        const formData = new FormData();
        formData.append('file', file);
        if (currentCollectionName) {
            formData.append('collectionName', currentCollectionName);
        }

        setStatus('Uploading and indexing document...', 'loading');

        try {
            const response = await fetch('/api/upload', {
                method: 'POST',
                body: formData
            });

            const data = await response.json();

            if (response.ok) {
                setStatus('Document processed successfully!', 'success');
                
                const isFirstUpload = !currentCollectionName;
                currentCollectionName = data.collectionName;
                
                // Enable chat
                chatInput.disabled = false;
                sendBtn.disabled = false;
                chatInput.placeholder = 'Ask a question about your documents...';
                
                // Clear initial welcome message only on first upload
                if (isFirstUpload) {
                    chatBox.innerHTML = '';
                }

                // Add to source list (append instead of replace)
                const sourceItemHtml = `
                    <div class="source-item" data-source="${file.name}">
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent-color)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
                        <span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 160px;">${file.name}</span>
                        <button class="remove-source-btn" style="margin-left: auto; background: none; border: none; color: #ef4444; cursor: pointer; font-size: 1rem; padding: 0 4px;">&times;</button>
                    </div>
                `;
                sourceList.innerHTML += sourceItemHtml;

                // Show study guide button
                if(btnStudyGuide) btnStudyGuide.style.display = 'block';

                // Add suggested questions
                renderSuggestedQuestions(data.suggestedQuestions);

                // Add system message
                addMessage(`I've finished reading "${file.name}". What would you like to know?`, 'system');
            } else {
                setStatus(data.error || 'Upload failed.', 'error');
            }
        } catch (error) {
            console.error('Upload Error:', error);
            setStatus('An error occurred during upload.', 'error');
        }
    }

    function setStatus(message, type) {
        uploadStatus.textContent = message;
        uploadStatus.className = `status-message ${type}`;
    }

    if (urlForm) {
        urlForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const url = urlInput.value.trim();
            if (!url) return;

            urlInput.value = '';
            setStatus('Fetching and indexing URL...', 'loading');

            try {
                const response = await fetch('/api/upload-url', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ url, collectionName: currentCollectionName })
                });

                const data = await response.json();

                if (response.ok) {
                    setStatus('Webpage processed successfully!', 'success');
                    
                    const isFirstUpload = !currentCollectionName;
                    currentCollectionName = data.collectionName;
                    
                    chatInput.disabled = false;
                    sendBtn.disabled = false;
                    chatInput.placeholder = 'Ask a question about your sources...';
                    
                    if (isFirstUpload) chatBox.innerHTML = '';

                    const sourceItemHtml = `
                        <div class="source-item" data-source="${url}">
                            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent-color)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="2" y1="12" x2="22" y2="12"></line><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>
                            <span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 160px;">${url}</span>
                            <button class="remove-source-btn" style="margin-left: auto; background: none; border: none; color: #ef4444; cursor: pointer; font-size: 1rem; padding: 0 4px;">&times;</button>
                        </div>
                    `;
                    sourceList.innerHTML += sourceItemHtml;

                    if(btnStudyGuide) btnStudyGuide.style.display = 'block';
                    renderSuggestedQuestions(data.suggestedQuestions);
                    addMessage(`I've finished reading "${url}". What would you like to know?`, 'system');
                } else {
                    setStatus(data.error || 'Upload failed.', 'error');
                }
            } catch (error) {
                console.error('Upload Error:', error);
                setStatus('An error occurred during URL upload.', 'error');
            }
        });
    }

    // Source deletion functionality
    sourceList.addEventListener('click', async (e) => {
        if (e.target.classList.contains('remove-source-btn')) {
            const item = e.target.closest('.source-item');
            const sourceName = item.getAttribute('data-source');
            if (!sourceName || !currentCollectionName) return;

            // Remove from UI immediately
            item.remove();

            // If 0 left, reset the entire chat
            if (sourceList.children.length === 0) {
                currentCollectionName = null;
                chatBox.innerHTML = `
                    <div class="message system">
                        <div class="message-content">
                            Welcome to NotebookLM Clone! Please upload a PDF/CSV document or add a web link to start exploring.
                        </div>
                    </div>`;
                chatInput.disabled = true;
                sendBtn.disabled = true;
                if(btnStudyGuide) btnStudyGuide.style.display = 'none';
                suggestedQuestionsDiv.innerHTML = '';
                setStatus('All sources removed. New chat started.', 'success');
            } else {
                addMessage(`Removed source: ${sourceName}`, 'system');
            }

            try {
                await fetch('/api/delete-source', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ collectionName: currentCollectionName || 'deleted', sourceName })
                });
            } catch (error) {
                console.error('Error deleting source:', error);
            }
        }
    });

    // Chat functionality
    chatForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const query = chatInput.value.trim();
        if (!query || !currentCollectionName) return;

        addMessage(query, 'user');
        chatInput.value = '';
        
        const loadingIndicator = showTypingIndicator();

        try {
            const response = await fetch('/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ query, collectionName: currentCollectionName })
            });

            const data = await response.json();
            
            chatBox.removeChild(loadingIndicator);

            if (response.ok) {
                addMessage(data.answer, 'ai', data.sources);
                renderSuggestedQuestions(data.suggestedQuestions);
            } else {
                addMessage('Sorry, I encountered an error: ' + data.error, 'system');
            }
        } catch (error) {
            console.error('Chat error:', error);
            if (chatBox.contains(loadingIndicator)) {
                chatBox.removeChild(loadingIndicator);
            }
            addMessage('An error occurred in the browser: ' + error.message, 'system');
        }
    });

    if (btnStudyGuide) {
        btnStudyGuide.addEventListener('click', async () => {
            if (!currentCollectionName) return;
            addMessage("Generate a study guide for this document.", 'user');
            suggestedQuestionsDiv.innerHTML = '';
            
            const loadingIndicator = showTypingIndicator();

            try {
                const response = await fetch('/api/summary', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ collectionName: currentCollectionName })
                });

                const data = await response.json();
                chatBox.removeChild(loadingIndicator);

                if (response.ok) {
                    addMessage(data.summary, 'ai');
                } else {
                    addMessage('Sorry, I encountered an error generating the summary.', 'system');
                }
            } catch (error) {
                chatBox.removeChild(loadingIndicator);
                addMessage('Network error occurred.', 'system');
            }
        });
    }

    function addMessage(text, sender, sources = null) {
        const msgDiv = document.createElement('div');
        msgDiv.className = `message ${sender}`;

        let contentHtml = `<div class="message-content">${formatText(text)}</div>`;

        if (sources && sources.length > 0) {
            // Add tooltips to citations in text
            contentHtml = contentHtml.replace(/\[Page (\d+)\]/g, (match, p1) => {
                const sourceInfo = sources.find(s => s.page == p1);
                const tooltipText = sourceInfo ? sourceInfo.content.replace(/'/g, "&#39;").replace(/"/g, '&quot;').replace(/\n/g, '\\n') : 'Source context';
                return `<span class="citation-pill" data-tooltip="${tooltipText}" style="background: rgba(99,102,241,0.2); color: #818cf8; padding: 2px 6px; border-radius: 4px; font-size: 0.85em; cursor: help;">[Page ${p1}]</span>`;
            });

            let sourcesHtml = '<div class="message-sources-title" style="font-size: 0.75rem; color: var(--text-secondary); margin-top: 16px; margin-bottom: 8px; text-transform: uppercase; letter-spacing: 0.05em; font-weight: 600;">Sources</div><div class="message-sources-cards" style="display: flex; gap: 10px; overflow-x: auto; padding-bottom: 8px;">';
            const uniquePages = new Set();
            sources.forEach(src => {
                const pageNum = src.page ? src.page : 'Unknown';
                if(!uniquePages.has(pageNum)) {
                    // Extract a small snippet
                    const snippet = src.content.substring(0, 80).replace(/"/g, '&quot;') + '...';
                    const rawContent = src.content.replace(/'/g, "&#39;").replace(/"/g, '&quot;').replace(/\n/g, '\\n');
                    sourcesHtml += `
                    <div class="source-card" data-tooltip="${rawContent}" style="flex: 0 0 auto; background: rgba(255,255,255,0.03); border: 1px solid var(--panel-border); border-radius: 8px; padding: 12px; width: 180px; cursor: help; transition: all 0.2s;">
                        <div style="font-weight: 600; color: var(--accent-color); font-size: 0.8rem; margin-bottom: 6px; display: flex; align-items: center; gap: 4px;">
                            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
                            Page ${pageNum}
                        </div>
                        <div style="font-size: 0.75rem; color: var(--text-secondary); display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; line-height: 1.4;">${snippet}</div>
                    </div>`;
                    uniquePages.add(pageNum);
                }
            });
            sourcesHtml += '</div>';
            contentHtml += sourcesHtml;
        }

        msgDiv.innerHTML = contentHtml;
        chatBox.appendChild(msgDiv);
        chatBox.scrollTop = chatBox.scrollHeight;
    }

    function showTypingIndicator() {
        const indicator = document.createElement('div');
        indicator.className = 'message ai';
        indicator.innerHTML = `
            <div class="typing-indicator">
                <div class="dot"></div>
                <div class="dot"></div>
                <div class="dot"></div>
            </div>
        `;
        chatBox.appendChild(indicator);
        chatBox.scrollTop = chatBox.scrollHeight;
        return indicator;
    }

    function formatText(text) {
        if (typeof marked !== 'undefined') {
            if (typeof hljs !== 'undefined') {
                marked.setOptions({
                    highlight: function(code, lang) {
                        const language = hljs.getLanguage(lang) ? lang : 'plaintext';
                        return hljs.highlight(code, { language }).value;
                    },
                    langPrefix: 'hljs language-'
                });
            }
            return marked.parse(text);
        }
        // Fallback if marked fails to load
        return text
            .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
            .replace(/\n/g, '<br/>');
    }

    function renderSuggestedQuestions(questions) {
        suggestedQuestionsDiv.innerHTML = '';
        if (questions && questions.length > 0) {
            questions.forEach(q => {
                const btn = document.createElement('button');
                btn.textContent = q;
                btn.style.cssText = "background: rgba(255,255,255,0.1); border: 1px solid rgba(255,255,255,0.2); border-radius: 20px; padding: 6px 12px; color: var(--text-primary); cursor: pointer; font-size: 0.85rem;";
                btn.onmouseover = () => btn.style.background = 'rgba(99,102,241,0.3)';
                btn.onmouseout = () => btn.style.background = 'rgba(255,255,255,0.1)';
                btn.onclick = () => {
                    chatInput.value = q;
                    chatForm.dispatchEvent(new Event('submit'));
                    suggestedQuestionsDiv.innerHTML = ''; 
                };
                suggestedQuestionsDiv.appendChild(btn);
            });
        }
    }

    // Global Tooltip Manager to bypass CSS clipping
    const globalTooltip = document.createElement('div');
    globalTooltip.style.cssText = "display: none; position: fixed; background: #1e1e2e; color: #e2e8f0; padding: 16px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.1); width: max-content; max-width: 450px; max-height: 400px; overflow-y: auto; font-size: 0.8rem; line-height: 1.6; z-index: 99999; box-shadow: 0 10px 30px rgba(0,0,0,0.8); font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; white-space: pre-wrap; font-weight: normal; text-align: left;";
    document.body.appendChild(globalTooltip);

    document.addEventListener('mouseover', (e) => {
        const target = e.target.closest('[data-tooltip]');
        if (target) {
            const rawContent = target.getAttribute('data-tooltip').replace(/\\n/g, '\n');
            globalTooltip.textContent = rawContent;
            globalTooltip.style.display = 'block';
            
            const rect = target.getBoundingClientRect();
            let top = rect.top - globalTooltip.offsetHeight - 10;
            let left = rect.left + (rect.width / 2) - (globalTooltip.offsetWidth / 2);
            
            // Adjust if out of bounds
            if (top < 10) top = rect.bottom + 10;
            if (left < 10) left = 10;
            if (left + globalTooltip.offsetWidth > window.innerWidth - 10) left = window.innerWidth - globalTooltip.offsetWidth - 10;
            
            globalTooltip.style.top = top + 'px';
            globalTooltip.style.left = left + 'px';
        }
    });

    document.addEventListener('mouseout', (e) => {
        const target = e.target.closest('[data-tooltip]');
        if (target) {
            globalTooltip.style.display = 'none';
        }
    });

    // Hide tooltip on scroll
    window.addEventListener('scroll', () => { globalTooltip.style.display = 'none'; }, true);
});
