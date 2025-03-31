import subprocess
import os

def extraire_audio(video_path: str, audio_path: str = "audio.wav") -> str:
    try:
        # Supprime l'ancien audio s’il existe
        if os.path.exists(audio_path):
            os.remove(audio_path)

        # Commande ffmpeg pour extraire l'audio
        subprocess.run([
            "ffmpeg", "-i", video_path,
            "-vn", "-acodec", "pcm_s16le",
            "-ar", "44100", "-ac", "2",
            audio_path
        ], check=True)

        return audio_path

    except subprocess.CalledProcessError as e:
        raise RuntimeError(f"Erreur lors de l'extraction audio : {e}")
