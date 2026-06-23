import os
import uuid
import json
from typing import List, Tuple

from langchain_community.document_loaders import PyPDFLoader, CSVLoader, WebBaseLoader
from langchain_text_splitters import RecursiveCharacterTextSplitter
from langchain_openai import ChatOpenAI
from langchain_huggingface import HuggingFaceEmbeddings
from langchain_qdrant import QdrantVectorStore
from langchain_core.messages import SystemMessage, HumanMessage
from langchain_core.documents import Document
from qdrant_client import QdrantClient

from backend.core.config import settings

class RAGService:
    def __init__(self):
        # Free local embeddings running on your CPU/GPU
        self.embeddings = HuggingFaceEmbeddings(
            model_name="BAAI/bge-small-en-v1.5"
        )
        # OpenRouter Chat Model (using a free model as requested)
        self.llm = ChatOpenAI(
            base_url="https://openrouter.ai/api/v1",
            api_key=settings.OPENROUTER_API_KEY,
            model="openai/gpt-4o",
            max_tokens=800
        )
        self.text_splitter = RecursiveCharacterTextSplitter(
            chunk_size=1000,
            chunk_overlap=200,
        )

    def _get_qdrant_client(self) -> QdrantClient:
        return QdrantClient(
            path="./qdrant_data"
        )

    async def process_file(self, file_path: str, file_ext: str, original_name: str, collection_name: str = None) -> Tuple[str, List[str]]:
        if file_ext == '.pdf':
            loader = PyPDFLoader(file_path)
        elif file_ext == '.csv':
            loader = CSVLoader(file_path)
        else:
            raise ValueError("Unsupported file type")
            
        docs = loader.load()
        for d in docs:
            d.metadata['source'] = original_name

        return await self._index_documents(docs, collection_name)

    async def process_url(self, url: str, collection_name: str = None) -> Tuple[str, List[str]]:
        loader = WebBaseLoader(url)
        docs = loader.load()
        for d in docs:
            d.metadata['source'] = url

        return await self._index_documents(docs, collection_name)

    async def _index_documents(self, docs: List[Document], collection_name: str = None) -> Tuple[str, List[str]]:
        chunked_docs = self.text_splitter.split_documents(docs)
        
        if not collection_name or collection_name == "null":
            collection_name = f"collection_{uuid.uuid4().hex}"
            
        QdrantVectorStore.from_documents(
            chunked_docs,
            self.embeddings,
            path="./qdrant_data",
            collection_name=collection_name
        )

        suggested_questions = []
        try:
            preview_text = "\n\n".join([d.page_content for d in chunked_docs[:3]])
            question_prompt = (
                f"Based on the following document excerpt, suggest exactly 3 interesting questions the user could ask to learn more about the topic. "
                f"Return ONLY a valid JSON array of 3 strings. Example: [\"What is the main topic?\", \"How does it work?\", \"What are the benefits?\"]\n\nEXCERPT:\n{preview_text}"
            )
            q_response = await self.llm.ainvoke([HumanMessage(content=question_prompt)])
            text = q_response.content.replace("```json", "").replace("```", "").strip()
            suggested_questions = json.loads(text)
        except Exception as e:
            print(f"Error generating questions: {e}")
            
        return collection_name, suggested_questions

    def delete_source(self, collection_name: str, source_name: str):
        client = self._get_qdrant_client()
        client.delete(
            collection_name=collection_name,
            points_selector={
                "filter": {
                    "must": [
                        {
                            "key": "metadata.source",
                            "match": {
                                "value": source_name
                            }
                        }
                    ]
                }
            }
        )

    async def chat(self, query: str, collection_name: str):
        vector_store = QdrantVectorStore.from_existing_collection(
            embedding=self.embeddings,
            path="./qdrant_data",
            collection_name=collection_name
        )
        
        retriever = vector_store.as_retriever(search_kwargs={"k": 4})
        
        loop_count = 0
        final_chunks = []
        irrelevant_feedback = ""
        
        while loop_count < 2 and len(final_chunks) < 2:
            loop_count += 1
            
            # ADVANCED RAG 1: HyDE (Hypothetical Document Embeddings) & Query Expansion
            rewrite_prompt = (
                f"You are an expert. Please write a hypothetical, detailed answer to this query: \"{query}\". "
                f"Also, provide 2 alternative ways to phrase the query. "
                f"Format your response strictly as a JSON object with keys 'hypothetical_answer' (string) and 'alternative_queries' (array of 2 strings)."
            )
            if irrelevant_feedback:
                rewrite_prompt += f"\n\nPrevious searches returned irrelevant chunks discussing: \"{irrelevant_feedback}\". Adjust the hypothetical answer to approach from a different angle."
            
            queries_to_search = [query]
            try:
                rewrite_response = await self.llm.ainvoke([HumanMessage(content=rewrite_prompt)])
                text = rewrite_response.content.replace("```json", "").replace("```", "").strip()
                parsed = json.loads(text)
                
                # Add the hypothetical answer to queries to search (HyDE)
                if "hypothetical_answer" in parsed:
                    queries_to_search.append(parsed["hypothetical_answer"])
                # Add expanded queries
                if "alternative_queries" in parsed:
                    queries_to_search.extend(parsed["alternative_queries"])
            except Exception:
                pass

            all_retrieved = []
            for q in queries_to_search:
                chunks = retriever.invoke(q)
                all_retrieved.extend(chunks)
                
            unique_chunks = {c.page_content: c for c in all_retrieved}.values()
            
            # ADVANCED RAG 2: LLM as a Judge (Corrective RAG)
            relevant_chunks = []
            irrelevant_chunks = []
            for chunk in unique_chunks:
                judge_prompt = f"Evaluate if the following document chunk contains ANY information, concepts, or context that could be helpful in deducing an answer to the query: \"{query}\". Respond with exactly \"YES\" or \"NO\".\n\nChunk: {chunk.page_content}"
                try:
                    judge_response = await self.llm.ainvoke([HumanMessage(content=judge_prompt)])
                    if "YES" in judge_response.content.upper():
                        relevant_chunks.append(chunk)
                    else:
                        irrelevant_chunks.append(chunk)
                except Exception:
                    relevant_chunks.append(chunk)
                    
            final_chunks.extend(relevant_chunks)
            final_chunks = list({c.page_content: c for c in final_chunks}.values())
            
            if len(final_chunks) < 2 and len(irrelevant_chunks) > 0:
                irrelevant_feedback = " | ".join([c.page_content[:100] for c in irrelevant_chunks[:2]])
                
        if not final_chunks:
            err_msg = "After employing advanced multi-query rewriting, HyDE, and LLM-based chunk evaluation, I could not find any strictly relevant information in the uploaded documents to answer your question."
            yield f"data: {json.dumps({'type': 'error', 'message': err_msg})}\n\n"
            return

        final_chunks = final_chunks[:5]
        context_text = "\n\n".join([f"[Page {chunk.metadata.get('page', 'Unknown')}]: {chunk.page_content}" for chunk in final_chunks])
        
        system_prompt = f"""You are an advanced AI Assistant.
Your task is to answer the user's question based strictly on the provided document context.
If the answer cannot be found in the context, you must state that you don't know and do not guess.
Do not use your general knowledge to answer. Ground your answers in the context.
Include references to page numbers if available.

--- CONTEXT ---
{context_text}
----------------"""

        async for chunk in self.llm.astream([
            SystemMessage(content=system_prompt),
            HumanMessage(content=query)
        ]):
            if chunk.content:
                yield f"data: {json.dumps({'type': 'chunk', 'content': chunk.content})}\n\n"
        
        suggested_questions = []
        try:
            followup_prompt = f"The user asked: \"{query}\". Based on this topic, suggest 3 logical follow-up questions the user could ask next to dive deeper. Return ONLY a valid JSON array of 3 strings."
            q_response = await self.llm.ainvoke([HumanMessage(content=followup_prompt)])
            text = q_response.content.replace("```json", "").replace("```", "").strip()
            suggested_questions = json.loads(text)
        except Exception:
            pass
            
        sources = [
            {"page": c.metadata.get("page"), "content": c.page_content}
            for c in final_chunks
        ]
        
        metadata = {
            "type": "metadata",
            "sources": sources,
            "suggestedQuestions": suggested_questions
        }
        yield f"data: {json.dumps(metadata)}\n\n"

    async def generate_summary(self, collection_name: str) -> str:
        vector_store = QdrantVectorStore.from_existing_collection(
            embedding=self.embeddings,
            path="./qdrant_data",
            collection_name=collection_name
        )
        
        retriever = vector_store.as_retriever(search_kwargs={"k": 8})
        retrieved_chunks = retriever.invoke("What is the main topic, summary, and key points of this document?")
        
        context_text = "\n\n".join([chunk.page_content for chunk in retrieved_chunks])
        
        system_prompt = f"""You are an AI generating a comprehensive Study Guide / Briefing Document based on the provided context. Format the output elegantly in Markdown. Include:
1. **Executive Summary**: A high-level overview.
2. **Key Concepts & Definitions**: Bullet points of important terms.
3. **FAQ**: 3 common questions and answers.
Do not mention that you are an AI or using context. Just generate the guide.

--- CONTEXT ---
{context_text}
----------------"""

        response = await self.llm.ainvoke([
            SystemMessage(content=system_prompt),
            HumanMessage(content="Generate the study guide.")
        ])
        return response.content
