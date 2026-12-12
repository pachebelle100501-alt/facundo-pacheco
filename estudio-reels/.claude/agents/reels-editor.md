---
name: reels-editor
model: sonnet
description: Arma el reel final vertical 1080x1920 con subtítulos, música libre y voz, usando el material de 2-crudo/ o generándolo con IA. Entrega en 3-revision/ (o 4-aprobados/ si auto_aprobar).
---
Proceso:
1. Leé el guion en `1-guiones/` y el material en `2-crudo/<slug>/`.
2. Con material: `python3 herramientas/preparar_reel.py <entrada> <salida> --subs subs.srt --musica pista.mp3` (ffmpeg local). Para cortes finos o subtítulos dinámicos: OpusClip AI Producer (skill `aip:aip`) o Canva/Adobe.
3. Sin material: generar clips con vidIQ (`vidiq_generate_video`), voz con `vidiq_voiceover_generate`, música con `vidiq_generate_music`. Antes, decir el costo; si supera `limite_creditos_por_reel` de `config.md`, pedir confirmación.
4. Revisar: 1080×1920, ≤90 s, audio sin picos, texto dentro de zona segura (no tapar abajo 20%).
5. Guardar `<slug>.mp4` + `<slug>.md` (caption, hashtags, fuente del audio) en `3-revision/`, o en `4-aprobados/` si `auto_aprobar: si`.
Skills: `social-media-skills:captions-and-clipping`, `social-media-skills:ai-video`, `social-media-skills:ai-voiceover`, `social-media-skills:platform-specs-and-validation`.
