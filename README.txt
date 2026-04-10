AI 加载动画视频

请将你的「像素动态表情」视频复制到本目录并命名为：

  loading.webm

建议：剪映导出透明 MOV(REL) 后，用 FFmpeg 转 WebM 带 Alpha：
  ffmpeg -i 透明视频.mov -c:v libvpx-vp9 -pix_fmt yuva420p -auto-alt-ref 0 loading.webm

将生成的 loading.webm 放入本目录后，重新加载扩展即可在 AI 回答加载时看到透明底动画。
