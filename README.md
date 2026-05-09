# NotebookLM Clone - RAG Application

A full-stack Retrieval-Augmented Generation (RAG) application that allows users to upload a PDF document and have a conversation with it, drawing answers exclusively from the document's content.

## Features
- **Document Ingestion:** Upload any PDF document via a premium drag-and-drop web interface.
- **Chunking Strategy:** Implements `RecursiveCharacterTextSplitter` to intelligently chunk documents while maintaining contextual boundaries (paragraphs, sentences).
- **Vector Database:** Uses **Qdrant** for storing and retrieving high-dimensional embeddings.
- **LLM Integration:** Utilizes OpenAI's `text-embedding-3-small` for embeddings and `gpt-4o-mini` for response generation.
- **Grounded Responses:** The LLM is strictly prompted to answer only based on retrieved context.
- **Beautiful UI:** A visually stunning, responsive interface built with vanilla HTML/CSS/JS using glassmorphism and modern design aesthetics.

## Prerequisites
- Node.js (v18+)
- Docker (for running Qdrant locally)
- OpenAI API Key

## Setup & Running Locally

1. **Install Dependencies:**
   ```bash
   npm install
   ```

2. **Environment Variables:**
   Open the `.env` file and insert your actual `OPENAI_API_KEY`.
   ```env
   PORT=3000
   OPENAI_API_KEY=your_openai_api_key_here
   QDRANT_URL=http://localhost:6333
   ```

3. **Start Qdrant Vector Database:**
   Ensure Docker is running, then execute:
   ```bash
   docker-compose up -d
   ```

4. **Start the Node.js Server:**
   ```bash
   npm start
   ```
   *(If you haven't added a start script, run `node server.js`)*

5. **Open the App:**
   Navigate to [http://localhost:3000](http://localhost:3000) in your browser.

## Architecture Pipeline
1. **Ingestion:** Uploaded PDF is temporarily saved using `multer`.
2. **Parsing:** `PDFLoader` reads and extracts text.
3. **Chunking:** `RecursiveCharacterTextSplitter` creates overlapping chunks (size 1000, overlap 200) to ensure context isn't lost.
4. **Embedding & Storage:** Chunks are embedded using OpenAI and stored in a dynamically created Qdrant collection.
5. **Retrieval:** User queries are embedded and compared against the vector store using cosine similarity (top `k=4` chunks retrieved).
6. **Generation:** Chunks are formatted into a prompt, and `gpt-4o-mini` generates a grounded response.

## Deployment Note
To deploy this project:
1. Deploy the backend to a service like Render or Heroku.
2. Spin up a free Qdrant Cloud cluster instead of using local Docker, and update the `QDRANT_URL` and add `QDRANT_API_KEY` (if needed) in your `.env`.
3. Provide the frontend URL to your users.
