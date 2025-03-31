from fastapi import FastAPI, HTTPException, Request
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
import telechargement_video
from transcription_audio import extraire_audio

app = FastAPI()

app.mount("/static", StaticFiles(directory="static"), name="static")

class AnalyseRequest(BaseModel):
    url: str
    langue: str

@app.get("/")
def read_root():
    return {"message": "Welcome to the FastAPI application!"}


@app.post("/analyser")
def analyser_video(data: AnalyseRequest):
    try:
        chemin_video = telechargement_video.telecharger_depuis_url(data.url)
        chemin_audio = extraire_audio(chemin_video)
        return {
            "message": "Vidéo et audio extraits avec succès",
            "chemin_video": chemin_video,
            "chemin_audio": chemin_audio
            
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
