import yt_dlp

def telecharger_depuis_url(url: str, sortie: str = "video_instagram.mp4") -> str:
    options = {
        "outtmpl": sortie,
        "format": "best"
    }

    with yt_dlp.YoutubeDL(options) as ydl:
        ydl.download([url])
    
    return sortie
