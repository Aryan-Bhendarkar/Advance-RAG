# Cortex Research Assistant (Advanced RAG)

A full-stack Advanced RAG (Retrieval-Augmented Generation) application designed to serve as an intelligent research assistant. It allows users to synthesize information seamlessly from multiple sources, providing strict grounding and inline citations to prevent hallucinations.

![Cortex Research Assistant Screenshot](screenshot.png)

## 🌟 Overview
Cortex Research Assistant allows users to upload documents (PDFs, CSVs) and provide web links to create a unified knowledge base. Using advanced natural language processing and retrieval techniques, users can converse with their data to extract insights, generate study guides, and cross-reference information.

## 🚀 Advanced RAG Techniques Used
This project incorporates several sophisticated Retrieval-Augmented Generation (RAG) methodologies to ensure high-quality, grounded responses:
- **Intelligent Chunking & Embedding**: Documents and webpages are parsed and broken down into semantically meaningful chunks before being embedded using Cohere's `embed-english-v3.0`.
- **Strict Grounding & Anti-Hallucination**: The system utilizes Cohere's `command-r-plus` model, forcing the LLM to generate answers *only* from the retrieved context. If information is absent, it politely declines to answer.
- **Smart Inline Citations & Source Previews**: Responses are enriched with specific page/source tags. Hovering over these tags reveals the exact raw text snippet used, ensuring complete transparency and traceability.
- **Dynamic Context Updates**: Users can add or remove sources dynamically. The vector database (Qdrant) updates the active context in real-time, allowing for flexible research sessions.
- **Automated Follow-up Generation**: Post-response, the AI analyzes the current context to suggest logical follow-up questions, guiding the user deeper into their research.

## 🏗️ System Architecture
The architecture is designed for modularity and performance:
1. **Frontend Interface**: A responsive, vanilla HTML/CSS/JS application with a sleek glassmorphism UI, Markdown parsing (`marked.js`), and syntax highlighting (`highlight.js`).
2. **Backend Orchestration**: A Node.js/Express.js backend coordinates the data flow.
3. **Document Processing Pipeline**: Handles varied input formats (`pdf-parse` for PDFs, `d3-dsv` for CSVs, `cheerio` for web scraping).
4. **Vector Store (Qdrant)**: Stores embeddings for fast, semantic similarity searches.
5. **LLM Engine (Cohere)**: Handles both the vector embeddings and the final answer generation based on retrieved context.

## 🛠️ Technology Stack
- **Frontend**: HTML5, CSS3, Vanilla JavaScript
- **Backend**: Python (FastAPI/LangChain) - newly refactored
- **Orchestration**: LangChain ecosystem 
- **LLM / Embeddings**: Cohere API
- **Vector Database**: Qdrant (Dockerized)

## ⚙️ Getting Started

### Prerequisites
- Python 3.10+
- Docker Desktop (for Qdrant)
- Cohere API Key

### Installation & Setup
1. **Clone the repository:**
   ```bash
   git clone https://github.com/Aryan-Bhendarkar/Advance-RAG.git
   cd Advance-RAG
   ```
2. **Install backend dependencies:**
   ```bash
   cd backend
   pip install -r requirements.txt
   ```
3. **Set up Environment Variables:**
   Create a `.env` file in the root directory:
   ```env
   COHERE_API_KEY=your_cohere_api_key_here
   QDRANT_URL=http://localhost:6333
   ```
4. **Start Qdrant Vector Database:**
   ```bash
   docker-compose up -d
   ```
5. **Start the Application:**
   ```bash
   uvicorn main:app --reload
   ```
6. **Access the App:**
   Open `frontend/index.html` in your web browser.
