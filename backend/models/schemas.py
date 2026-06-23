from pydantic import BaseModel
from typing import List, Optional, Any

class UploadUrlRequest(BaseModel):
    url: str
    collectionName: Optional[str] = None

class DeleteSourceRequest(BaseModel):
    collectionName: str
    sourceName: str

class ChatRequest(BaseModel):
    query: str
    collectionName: str

class SummaryRequest(BaseModel):
    collectionName: str

class SourceChunk(BaseModel):
    page: Optional[int] = None
    content: str

class ChatResponse(BaseModel):
    answer: str
    suggestedQuestions: List[str] = []
    sources: List[SourceChunk] = []

class UploadResponse(BaseModel):
    success: bool
    collectionName: str
    suggestedQuestions: List[str] = []
    message: str
    
class SummaryResponse(BaseModel):
    summary: str
