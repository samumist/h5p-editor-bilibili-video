# H5PEditor.BilibiliVideo

Editor widget that patches the standard H5P video widget so users can paste a
Bilibili video URL and have the video downloaded as a local MP4 via the host's
`POST /edit/:library/:folder/bilibili` endpoint.

Non-Bilibili URLs (YouTube, Vimeo, Panopto, Echo360, file uploads) fall through
to the original `H5PEditor.AV` logic and keep working unchanged.

## Installation

1. Copy the `H5PEditor.BilibiliVideo-1.0` folder into your H5P library directory.
2. Add it as an `editorDependency` of any content type that should accept
   Bilibili URLs (typically `H5P.Video 1.6+`).
3. Make sure your host implements the `POST /edit/:library/:folder/bilibili`
   endpoint — see the [Bilibili integration design doc][design] for the request
   and response shape.

The host's own `library.json` also needs `H5PEditor.BilibiliVideo` listed under
`editorDependencies`; H5P won't auto-discover editor widgets from server
config.

## How it works

The widget monkey-patches `H5PEditor.AV.prototype.useUrl` so that:

- If the pasted URL matches a `bilibili.com/video/...` shape, the widget POSTs
  the URL to the host's `/bilibili` endpoint, which is expected to download the
  video and return a local file path.
- The downloaded file is added to the AV widget the same way a regular upload
  would be, so the H5P.Video runtime can play it without any custom handler.
- All other URLs pass through to the original `useUrl` implementation.

The patch is idempotent (`AV.prototype.useUrl.__bilibiliPatched` guard) and
falls back to a short polling loop if `H5PEditor.AV` isn't loaded yet
(relevant when the widget is declared as a dependency of a content type that
loads later).

## Limitations

- `b23.tv` and other short links are **not** resolved — only direct
  `bilibili.com/video/...` URLs work.
- The video is downloaded at upload time, so it counts against the host's
  storage on day one rather than streaming lazily.
- HD quality (720p / 1080p) requires a valid Bilibili `SESSDATA` cookie on the
  host; without it, downloads are capped at 480p.

## License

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
