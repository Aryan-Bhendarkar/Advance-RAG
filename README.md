---
title: NotebookLM Clone
emoji: 📓
colorFrom: indigo
colorTo: purple
sdk: docker
pinned: false
---

# 📓 Google NotebookLM Clone

A full-stack RAG (Retrieval-Augmented Generation) application inspired by Google's NotebookLM. This application allows users to upload multiple documents, intelligently chunks and embeds the text into a vector database, and provides a conversational interface to ask questions. Every answer is strictly grounded in the provided documents and includes inline citations and source previews.

## ✨ Features

- **Multi-Format Support**: Upload `.pdf` files, `.csv` datasets, or directly paste **Web URLs** in the same session. The system aggregates all text into a single knowledge base so you can cross-reference information seamlessly.
- **Selective Source Deletion**: Remove specific documents or links from your active session with a single click. If all sources are removed, the chat history automatically resets.
- **Strict Grounding & Hallucination Prevention**: Powered by Cohere's `command-r-plus` model, answers are generated *strictly* using the uploaded context. If the answer isn't in the text, the AI will honestly say so.
- **Smart Inline Citations**: AI responses include `[Page X]` tags that are automatically converted into beautiful UI pills. Hovering over a citation displays a native tooltip with the exact raw text snippet used by the AI.
- **Source Preview Cards**: Every answer generates visually appealing "Source Cards" at the bottom of the message, showing exactly which pages or links were referenced along with a 3-line preview of the text.
- **Dynamic Follow-Up Questions**: After every response, the AI dynamically suggests 3 logical follow-up questions tailored to the current conversation, displayed as clickable capsule buttons.
- **Instant Study Guide Generator**: One-click generation of a comprehensive Briefing Document, including an Executive Summary, Key Concepts, and FAQs.
- **Stunning UI/UX**: Built with a sleek, dark-mode glassmorphism design featuring Markdown parsing (`marked.js`) and syntax highlighting (`highlight.js`) for beautifully formatted code blocks.

## 🛠️ Tech Stack

- **Frontend**: HTML5, CSS3, JavaScript (Vanilla)
- **Backend**: Node.js, Express.js
- **Orchestration**: LangChain (`@langchain/community`, `@langchain/cohere`, `@langchain/qdrant`, `@langchain/core`, `@langchain/textsplitters`)
- **LLM / Embeddings**: Cohere (`embed-english-v3.0` for embeddings, `command-r-plus-08-2024` for chat/generation)
- **Vector Database**: Qdrant (via Docker/Cloud)
- **Document Processing**: `pdf-parse`, `d3-dsv`, `cheerio`, `multer`

## 🚀 Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/) (v20 or higher - required for Web Crypto API)
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (for local Qdrant)
- A free [Cohere API Key](https://cohere.com/)

### Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/AbhijeetPatil2005/Notebook_LLM_RAG.git
   cd Notebook_LLM_RAG
   ```

2. **Install dependencies:**
   ```bash
   npm install --legacy-peer-deps
   ```

3. **Set up Environment Variables:**
   Create a `.env` file in the root directory and add your Cohere API key:
   ```env
   PORT=3000
   COHERE_API_KEY=your_cohere_api_key_here
   QDRANT_URL=http://localhost:6333
   # Optional: QDRANT_API_KEY=your_cloud_key
   ```

4. **Start Qdrant Vector Database:**
   Ensure Docker is running, then spin up the Qdrant container:
   ```bash
   docker-compose up -d
   ```

5. **Start the Application:**
   ```bash
   node server.js
   ```

6. **Open the App:**
   Navigate to `http://localhost:3000` in your web browser.

## 📖 How to Use

1. **Upload Documents**: Drag and drop a PDF/CSV or paste a Web Link into the left sidebar. You can upload multiple sources consecutively.
2. **Explore Suggestions**: Click on the auto-generated suggested questions to instantly start exploring your documents.
3. **Chat**: Ask natural language questions in the chat box. 
4. **View Sources**: Scroll to the bottom of any AI response to see the Source Cards, or hover over the purple pills to read the raw extracted text.
5. **Delete Sources**: Click the red "X" next to any source in the sidebar to remove it from the knowledge base.
6. **Generate Study Guide**: Click the "Generate Study Guide" button in the sidebar to get a full markdown summary of your uploads.

## 🤝 Acknowledgments
Built to satisfy the requirements for **Assignment 03 — Google NotebookLM RAG**.
