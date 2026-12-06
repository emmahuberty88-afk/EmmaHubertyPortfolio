Put your videos here (project-1.html expects: ppp.mp4).

GitHub rejects files over 100 MB, so compress big videos first, e.g.:
  ffmpeg -i ppp-original.mp4 -vf "scale=-2:1080" -c:v libx264 -crf 28 -preset slow -c:a aac -b:a 96k -movflags +faststart ppp.mp4

Aim for under 100 MB (ideally 30-80 MB). +faststart lets playback begin before the full download.
