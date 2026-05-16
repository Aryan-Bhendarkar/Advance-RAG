import express from 'express';
import multer from 'multer';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';
import { QdrantClient } from "@qdrant/js-client-rest";

import { PDFLoader } from "@langchain/community/document_loaders/fs/pdf";
import { CSVLoader } from "@langchain/community/document_loaders/fs/csv";
import { CheerioWebBaseLoader } from "@langchain/community/document_loaders/web/cheerio";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { CohereEmbeddings, ChatCohere } from "@langchain/cohere";
import { QdrantVectorStore } from "@langchain/qdrant";
import { SystemMessage, HumanMessage } from "@langchain/core/messages";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const upload = multer({ dest: 'uploads/' });

if (!fs.existsSync('uploads')) {
    fs.mkdirSync('uploads');
}

const llm = new ChatCohere({
    apiKey: process.env.COHERE_API_KEY,
    model: "command-r-plus-08-2024"
});

const qdrantUrl = process.env.QDRANT_URL || "http://localhost:6333";

app.post('/api/upload', upload.single('file'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No file uploaded' });
        }

        const filePath = req.file.path;
        const fileExt = path.extname(req.file.originalname).toLowerCase();
        console.log(`Processing file: ${filePath} with extension: ${fileExt}`);

        let loader;
        if (fileExt === '.csv') {
            loader = new CSVLoader(filePath);
        } else if (fileExt === '.pdf') {
            loader = new PDFLoader(filePath);
        } else {
            fs.unlinkSync(filePath);
            return res.status(400).json({ error: 'Unsupported file type. Only PDF and CSV are allowed.' });
        }

        const docs = await loader.load();
        
        // Forcefully set the source metadata to the original filename so we can delete it later
        const displaySource = req.file.originalname;
        docs.forEach(d => {
            if (!d.metadata) d.metadata = {};
            d.metadata.source = displaySource;
        });

        const textSplitter = new RecursiveCharacterTextSplitter({
            chunkSize: 1000,
            chunkOverlap: 200,
        });
        const chunkedDocs = await textSplitter.splitDocuments(docs);
        console.log(`Chunked into ${chunkedDocs.length} chunks`);

        const embeddings = new CohereEmbeddings({
            apiKey: process.env.COHERE_API_KEY,
            model: "embed-english-v3.0",
        });

        let collectionName = req.body.collectionName;
        if (!collectionName || collectionName === 'null') {
            collectionName = `collection_${uuidv4().replace(/-/g, '_')}`;
        }

        const qdrantConfig = {
            url: qdrantUrl,
            collectionName: collectionName,
        };
        if (process.env.QDRANT_API_KEY) {
            qdrantConfig.apiKey = process.env.QDRANT_API_KEY;
        }

        await QdrantVectorStore.fromDocuments(chunkedDocs, embeddings, qdrantConfig);

        console.log(`Successfully indexed into Qdrant collection: ${collectionName}`);

        fs.unlinkSync(filePath);

        // Generate Suggested Questions
        let suggestedQuestions = [];
        try {
            const previewText = chunkedDocs.slice(0, 3).map(d => d.pageContent).join('\n\n');
            const questionPrompt = `Based on the following document excerpt, suggest exactly 3 interesting questions the user could ask to learn more about the topic. Return ONLY a valid JSON array of 3 strings. Example: ["What is the main topic?", "How does it work?", "What are the benefits?"]\n\nEXCERPT:\n${previewText}`;
            
            const qResponse = await llm.invoke([new HumanMessage(questionPrompt)]);
            const text = qResponse.content.replace(/```json/g, '').replace(/```/g, '').trim();
            suggestedQuestions = JSON.parse(text);
        } catch (e) {
            console.error("Error generating suggested questions:", e);
        }

        res.json({ success: true, collectionName, suggestedQuestions, message: "Document successfully processed and indexed." });
    } catch (error) {
        console.error("Error during upload/indexing:", error);
        res.status(500).json({ error: error.message });
    }
});

app.post('/api/upload-url', async (req, res) => {
    try {
        const { url, collectionName: existingCollectionName } = req.body;
        if (!url) {
            return res.status(400).json({ error: 'URL is required' });
        }

        console.log(`Processing URL: ${url}`);
        const loader = new CheerioWebBaseLoader(url);
        const docs = await loader.load();

        docs.forEach(d => {
            if (!d.metadata) d.metadata = {};
            d.metadata.source = url;
        });

        const textSplitter = new RecursiveCharacterTextSplitter({
            chunkSize: 1000,
            chunkOverlap: 200,
        });
        const chunkedDocs = await textSplitter.splitDocuments(docs);
        console.log(`Chunked URL into ${chunkedDocs.length} chunks`);

        const embeddings = new CohereEmbeddings({
            apiKey: process.env.COHERE_API_KEY,
            model: "embed-english-v3.0",
        });

        let collectionName = existingCollectionName;
        if (!collectionName || collectionName === 'null') {
            collectionName = `collection_${uuidv4().replace(/-/g, '_')}`;
        }

        const qdrantConfig = {
            url: qdrantUrl,
            collectionName: collectionName,
        };
        if (process.env.QDRANT_API_KEY) {
            qdrantConfig.apiKey = process.env.QDRANT_API_KEY;
        }

        await QdrantVectorStore.fromDocuments(chunkedDocs, embeddings, qdrantConfig);
        console.log(`Successfully indexed URL into Qdrant collection: ${collectionName}`);

        // Generate Suggested Questions
        let suggestedQuestions = [];
        try {
            const previewText = chunkedDocs.slice(0, 3).map(d => d.pageContent).join('\n\n');
            const questionPrompt = `Based on the following document excerpt, suggest exactly 3 interesting questions the user could ask to learn more about the topic. Return ONLY a valid JSON array of 3 strings. Example: ["What is the main topic?", "How does it work?", "What are the benefits?"]\n\nEXCERPT:\n${previewText}`;
            
            const qResponse = await llm.invoke([new HumanMessage(questionPrompt)]);
            const text = qResponse.content.replace(/```json/g, '').replace(/```/g, '').trim();
            suggestedQuestions = JSON.parse(text);
        } catch (e) {
            console.error("Error generating suggested questions:", e);
        }

        res.json({ success: true, collectionName, suggestedQuestions, message: "URL successfully processed and indexed." });
    } catch (error) {
        console.error("Error during URL upload/indexing:", error);
        res.status(500).json({ error: error.message });
    }
});

app.post('/api/delete-source', async (req, res) => {
    try {
        const { collectionName, sourceName } = req.body;
        if (!collectionName || !sourceName) {
            return res.status(400).json({ error: 'collectionName and sourceName are required' });
        }

        const client = new QdrantClient({ 
            url: qdrantUrl, 
            apiKey: process.env.QDRANT_API_KEY 
        });

        await client.delete(collectionName, {
            wait: true,
            filter: {
                must: [
                    {
                        key: "metadata.source",
                        match: {
                            value: sourceName
                        }
                    }
                ]
            }
        });
        
        console.log(`Deleted source ${sourceName} from collection ${collectionName}`);
        res.json({ success: true });
    } catch (error) {
        console.error("Error deleting source:", error);
        res.status(500).json({ error: error.message });
    }
});

app.post('/api/chat', async (req, res) => {
    try {
        const { query, collectionName } = req.body;

        if (!query || !collectionName) {
            return res.status(400).json({ error: 'Query and collectionName are required' });
        }

        const embeddings = new CohereEmbeddings({
            apiKey: process.env.COHERE_API_KEY,
            model: "embed-english-v3.0",
        });

        const qdrantConfig = {
            url: qdrantUrl,
            collectionName: collectionName,
        };
        if (process.env.QDRANT_API_KEY) {
            qdrantConfig.apiKey = process.env.QDRANT_API_KEY;
        }

        const vectorStore = await QdrantVectorStore.fromExistingCollection(embeddings, qdrantConfig);

        const retriever = vectorStore.asRetriever({ k: 4 });
        
        let loopCount = 0;
        let finalChunks = [];
        let irrelevantFeedback = "";

        // CORRECTIVE RAG LOOP
        while (loopCount < 2 && finalChunks.length < 2) {
            loopCount++;
            console.log(`--- CRAG Loop ${loopCount} ---`);

            // 1. Multiple Query Rewriting (SLM/LLM)
            let rewritePrompt = `Optimize this user query for vector database retrieval. Fix typos and expand acronyms. Return ONLY a JSON array of 2 distinct, highly specific search strings.\n\nUser Query: "${query}"`;
            if (irrelevantFeedback) {
                 rewritePrompt += `\n\nPrevious searches returned irrelevant chunks discussing: "${irrelevantFeedback}". Adjust the search queries to specifically avoid this topic and approach from a completely different angle.`;
            }

            let queriesToSearch = [query];
            try {
                const rewriteResponse = await llm.invoke([new HumanMessage(rewritePrompt)]);
                const text = rewriteResponse.content.replace(/```json/g, '').replace(/```/g, '').trim();
                const rewrittenQueries = JSON.parse(text);
                if (Array.isArray(rewrittenQueries)) {
                    queriesToSearch = [...new Set([query, ...rewrittenQueries])];
                }
            } catch(e) {
                console.error("Query rewrite parsing failed, falling back to original.", e);
            }

            console.log(`Queries to execute:`, queriesToSearch);

            // 2. Improve Vector Search
            let allRetrieved = [];
            for (const q of queriesToSearch) {
                const chunks = await retriever.invoke(q);
                allRetrieved.push(...chunks);
            }

            // Deduplicate chunks by content
            allRetrieved = [...new Map(allRetrieved.map(c => [c.pageContent, c])).values()];

            // 3. LLM as Judge (Increase Chunk Quality)
            const judgePromises = allRetrieved.map(async (chunk) => {
                const judgePrompt = `Evaluate if the following document chunk contains ANY information, concepts, or context that could be helpful in deducing an answer to the query: "${query}". Respond with exactly "YES" or "NO".\n\nChunk: ${chunk.pageContent}`;
                try {
                    const judgeResponse = await llm.invoke([new HumanMessage(judgePrompt)]);
                    return { chunk, isRelevant: judgeResponse.content.toUpperCase().includes('YES') };
                } catch(e) {
                    return { chunk, isRelevant: true }; // Fallback
                }
            });

            const judged = await Promise.all(judgePromises);
            const relevantChunks = judged.filter(j => j.isRelevant).map(j => j.chunk);
            const irrelevantChunks = judged.filter(j => !j.isRelevant).map(j => j.chunk);

            console.log(`Judged ${judged.length} chunks. Relevant: ${relevantChunks.length}. Irrelevant: ${irrelevantChunks.length}.`);

            finalChunks.push(...relevantChunks);
            finalChunks = [...new Map(finalChunks.map(c => [c.pageContent, c])).values()];

            // 4. Feedback Loop for Corrective RAG
            if (finalChunks.length < 2 && irrelevantChunks.length > 0) {
                irrelevantFeedback = irrelevantChunks.slice(0, 2).map(c => c.pageContent.substring(0, 100)).join(" | ");
                console.log("Not enough relevant chunks. Initiating CRAG feedback loop...");
            }
        }

        if (finalChunks.length === 0) {
            return res.json({ answer: "After employing advanced multi-query rewriting and LLM-based chunk evaluation, I could not find any strictly relevant information in the uploaded documents to answer your question." });
        }

        // Limit to highest quality chunks
        finalChunks = finalChunks.slice(0, 5);

        const contextText = finalChunks.map(chunk => `[Page ${chunk.metadata.loc?.pageNumber || 'Unknown'}]: ${chunk.pageContent}`).join('\n\n');

        const systemPrompt = `You are an analytical AI Assistant, similar to Google NotebookLM.
Your task is to answer the user's question using the provided document context. 
You are encouraged to deeply analyze, synthesize, and interpret the context to deduce the answer, even if it is not explicitly stated word-for-word. 
Break down the concepts logically based on what you read.
However, if the context contains absolutely no relevant information to deduce an answer, state that you don't know. Do not guess using outside knowledge.
Include references to page numbers if available.

--- CONTEXT ---
${contextText}
----------------
`;

        const messages = [
            new SystemMessage(systemPrompt),
            new HumanMessage(query)
        ];

        const response = await llm.invoke(messages);

        // Generate dynamic follow-up questions
        let suggestedQuestions = [];
        try {
            const followupPrompt = `The user asked: "${query}". Based on this topic, suggest 3 logical follow-up questions the user could ask next to dive deeper. Return ONLY a valid JSON array of 3 strings. Example: ["What about X?", "How does Y work?", "Can you explain Z?"]`;
            const qResponse = await llm.invoke([new HumanMessage(followupPrompt)]);
            const text = qResponse.content.replace(/```json/g, '').replace(/```/g, '').trim();
            suggestedQuestions = JSON.parse(text);
        } catch(e) {
            console.error("Error generating follow-ups:", e);
        }

        res.json({
            answer: response.content,
            suggestedQuestions: suggestedQuestions,
            sources: finalChunks.map(chunk => ({
                page: chunk.metadata.loc?.pageNumber,
                content: chunk.pageContent
            }))
        });

    } catch (error) {
        console.error("Error during chat retrieval/generation:", error);
        res.status(500).json({ error: error.message });
    }
});

app.post('/api/summary', async (req, res) => {
    try {
        const { collectionName } = req.body;
        if (!collectionName) return res.status(400).json({ error: 'collectionName is required' });

        const embeddings = new CohereEmbeddings({ apiKey: process.env.COHERE_API_KEY, model: "embed-english-v3.0" });
        
        const qdrantConfig = { url: qdrantUrl, collectionName };
        if (process.env.QDRANT_API_KEY) qdrantConfig.apiKey = process.env.QDRANT_API_KEY;
        
        const vectorStore = await QdrantVectorStore.fromExistingCollection(embeddings, qdrantConfig);
        
        const retriever = vectorStore.asRetriever({ k: 8 });
        const retrievedChunks = await retriever.invoke("What is the main topic, summary, and key points of this document?");
        
        const contextText = retrievedChunks.map(chunk => chunk.pageContent).join('\n\n');
        
        const systemPrompt = `You are an AI generating a comprehensive Study Guide / Briefing Document based on the provided context. Format the output elegantly in Markdown. Include:
1. **Executive Summary**: A high-level overview.
2. **Key Concepts & Definitions**: Bullet points of important terms.
3. **FAQ**: 3 common questions and answers.
Do not mention that you are an AI or using context. Just generate the guide.

--- CONTEXT ---
${contextText}
----------------`;

        const response = await llm.invoke([new SystemMessage(systemPrompt), new HumanMessage("Generate the study guide.")]);
        res.json({ summary: response.content });
    } catch (error) {
        console.error("Error generating summary:", error);
        res.status(500).json({ error: error.message });
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
});
