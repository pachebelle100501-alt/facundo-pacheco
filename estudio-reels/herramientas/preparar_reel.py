#!/usr/bin/env python3
"""Convierte un video a reel vertical 1080x1920 (30 fps, audio normalizado).

Uso: python3 preparar_reel.py entrada.mp4 salida.mp4 [--subs subs.srt] [--musica pista.mp3]
     [--inicio 0] [--duracion 30] [--vol-musica 0.15]
Requiere ffmpeg instalado.
"""
import argparse, shutil, subprocess, sys

p = argparse.ArgumentParser()
p.add_argument("entrada"); p.add_argument("salida")
p.add_argument("--subs"); p.add_argument("--musica")
p.add_argument("--inicio", type=float, default=0)
p.add_argument("--duracion", type=float, default=30)
p.add_argument("--vol-musica", type=float, default=0.15)
a = p.parse_args()

if not shutil.which("ffmpeg"):
    sys.exit("Falta ffmpeg: instalalo (brew install ffmpeg / winget install ffmpeg / apt install ffmpeg)")

vf = "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30"
if a.subs:
    esc = a.subs.replace("\\", "/").replace(":", "\\:")
    vf += f",subtitles='{esc}':force_style='Fontsize=14,Bold=1,Outline=2,Alignment=2,MarginV=180'"

cmd = ["ffmpeg", "-y", "-ss", str(a.inicio), "-i", a.entrada]
if a.musica:
    cmd += ["-stream_loop", "-1", "-i", a.musica, "-filter_complex",
            f"[0:v]{vf}[v];[0:a]loudnorm=I=-14,aresample=48000[voz];[1:a]volume={a.vol_musica},aresample=48000[m];"
            "[voz][m]amix=inputs=2:duration=longest,aresample=48000[a]", "-map", "[v]", "-map", "[a]"]
else:
    cmd += ["-vf", vf, "-af", "loudnorm=I=-14"]
cmd += ["-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "160k", "-t", str(a.duracion), "-movflags", "+faststart", a.salida]
sys.exit(subprocess.call(cmd))
