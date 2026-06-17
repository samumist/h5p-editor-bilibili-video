# H5PEditor.BilibiliVideo

编辑器 widget,通过 monkey-patch H5P 标准视频组件,让用户粘贴 B 站视频 URL 时,把视频通过宿主的 `POST /edit/:library/:folder/bilibili` 接口下载为本地 MP4。

非 B 站 URL(YouTube、Vimeo、Panopto、Echo360、文件上传)走原 `H5PEditor.AV` 逻辑,行为不变。

## 安装

1. 把 `H5PEditor.BilibiliVideo-1.0` 文件夹拷到 H5P library 目录。
2. 在希望支持 B 站 URL 的 content type 的 `library.json` 里加为 `editorDependency`(通常是 `H5P.Video 1.6+`):

   ```json
   {
     "editorDependencies": [
       {
         "machineName": "H5PEditor.BilibiliVideo",
         "majorVersion": 1,
         "minorVersion": 0
       }
     ]
   }
   ```

3. 宿主需要实现 `POST /edit/:library/:folder/bilibili` 接口

宿主自己的 `library.json` 也要把 `H5PEditor.BilibiliVideo` 列在 `editorDependencies` 里;H5P 不会从服务端配置自动发现 editor widget。

## 原理

Widget monkey-patch 了 `H5PEditor.AV.prototype.useUrl`:

- 粘贴的 URL 匹配 `bilibili.com/video/...` 形态时,Widget 把 URL POST 到宿主的 `/bilibili` 接口,由宿主下载视频并返回本地文件路径。
- 下载得到的文件以普通上传文件同样的方式加入 AV widget,H5P.Video runtime 无需任何自定义 handler 即可播放。
- 其他 URL 透传到原 `useUrl` 实现。

Patch 是幂等的(`AV.prototype.useUrl.__bilibiliPatched` 守卫),若 `H5PEditor.AV` 还没加载好(常见于 widget 作为 content type 依赖、加载顺序靠后的情况),会退化为短轮询兜底。

## 限制

- **不支持** `b23.tv` 等短链,只能识别直链 `bilibili.com/video/...`。
- 视频在上传时即下载,立刻占宿主存储,不流式按需拉取。
- 高清画质(720p / 1080p)需要宿主持有有效的 B 站 `SESSDATA` cookie,否则下载画质封顶 480p。

## 许可证

(The MIT License)

Copyright (c) 2026 Sam Xu

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software is furnished to do so,
subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

[design]: ../h5p-video-bilibili-solution.md
