import os
from fastapi import APIRouter, UploadFile, File, Form, HTTPException
from fastapi.responses import StreamingResponse
from backend.models.schemas import (
    UploadUrlRequest,
    DeleteSourceRequest,
    ChatRequest,
    SummaryRequest,
    ChatResponse,
    UploadResponse,
    SummaryResponse,
    SourceChunk
)
from backend.services.rag_service import RAGService

router = APIRouter()
rag_service = RAGService()

@router.post("/upload", response_model=UploadResponse)
async def upload_file(
    file: UploadFile = File(...),
    collectionName: str = Form(None)
):
    try:
        os.makedirs("uploads", exist_ok=True)
        file_path = f"uploads/{file.filename}"
        with open(file_path, "wb") as f:
            content = await file.read()
            f.write(content)
            
        file_ext = os.path.splitext(file.filename)[1].lower()
        if file_ext not in [".pdf", ".csv"]:
            os.remove(file_path)
            raise HTTPException(status_code=400, detail="Unsupported file type. Only PDF and CSV are allowed.")
            
        col_name, suggestions = await rag_service.process_file(
            file_path=file_path,
            file_ext=file_ext,
            original_name=file.filename,
            collection_name=collectionName
        )
        
        os.remove(file_path)
        
        return UploadResponse(
            success=True,
            collectionName=col_name,
            suggestedQuestions=suggestions,
            message="Document successfully processed and indexed."
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/upload-url", response_model=UploadResponse)
async def upload_url(request: UploadUrlRequest):
    try:
        col_name, suggestions = await rag_service.process_url(
            url=request.url,
            collection_name=request.collectionName
        )
        
        return UploadResponse(
            success=True,
            collectionName=col_name,
            suggestedQuestions=suggestions,
            message="URL successfully processed and indexed."
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/delete-source")
async def delete_source(request: DeleteSourceRequest):
    try:
        rag_service.delete_source(request.collectionName, request.sourceName)
        return {"success": True}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/chat")
async def chat(request: ChatRequest):
    try:
        return StreamingResponse(
            rag_service.chat(request.query, request.collectionName),
            media_type="text/event-stream"
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/summary", response_model=SummaryResponse)
async def summary(request: SummaryRequest):
    try:
        summary_text = await rag_service.generate_summary(request.collectionName)
        return SummaryResponse(summary=summary_text)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
