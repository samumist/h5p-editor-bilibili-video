/* global H5P, H5PEditor */
/**
 * H5PEditor.BilibiliVideo 1.0
 *
 * Patches H5PEditor.AV (the standard video widget) so that pasting a
 * bilibili.com URL triggers a server-side download via
 *   POST <baseUrl>/edit/<library>/<folder>/bilibili
 * instead of being stored as an external provider URL.
 *
 * Non-Bilibili URLs fall through to the original useUrl() implementation,
 * so YouTube/Vimeo/Panopto/Echo360 detection and the file-upload tab keep
 * working unchanged.
 */
(function ($) {
  'use strict';

  // Bilibili URL pattern. The server extracts the BV/av id and validates it,
  // so the client just needs to detect the URL shape — falling through to
  // the original useUrl() would let H5PEditor.AV match a "Bilibili" provider
  // and store a URL the H5P.Video runtime can't play.
  var BILIBILI_RE = /^https?:\/\/(?:[\w-]+\.)?bilibili\.com\/(?:s\/)?video\//i;

  // Track the in-flight download so we can abort it on page unload.
  var currentXHR = null;

  function isBilibiliUrl(url) {
    return typeof url === 'string' && BILIBILI_RE.test(url);
  }

  // B站 BVID checksum pre-validation. BVIDs are 12 chars (BV + 10) using a
  // fixed 58-char alphabet with a position-dependent transformation. This
  // catches typos and obvious fakes without a network round-trip; the server
  // still has the authoritative check. (Algorithm constants may need updating
  // if Bilibili changes the format — same maintenance burden as the server's
  // WBI sign.)
  var BV_TABLE = 'fZodR9XQDSUm21yCkr6zBqiveYah8bt4xsWpHnJE7jL5VG3guMTKNPAwcF';
  var BV_TR = [11, 10, 4, 6, 8, 1, 9, 0, 7, 2, 5, 3];
  var BV_XOR = 23442827791879;
  var BV_MAX = 1 << 51;

  function isValidBVID(bvid) {
    if (typeof bvid !== 'string' || bvid.length !== 12) return false;
    var r = 0;
    for (var i = 0; i < 12; i++) {
      var idx = BV_TABLE.indexOf(bvid[BV_TR[i]]);
      if (idx < 0) return false;
      r = r * 58 + idx;
    }
    var aid = (r - BV_XOR) ^ BV_MAX;
    return aid > 0 && aid < 1e12;
  }

  function getEditorContext() {
    // The editor URL is /edit/<library>/<folder>. The download endpoint
    // mirrors that path with /bilibili appended.
    var path = window.location.pathname.replace(/\/+$/, '').split('?')[0].split('#')[0];
    var match = path.match(/^\/edit\/([^\/]+)\/(.+)$/);
    if (!match) return null;
    return { library: match[1], folder: match[2] };
  }

  function downloadViaServer(self, url, ctx) {
    var $ = H5P.jQuery;

    // Race-condition guard: cancel any in-flight download and remove the
    // stale throbber before starting a new one (e.g. user pastes a new URL
    // before the previous one finishes).
    if (currentXHR) {
      currentXHR.abort();
      currentXHR = null;
    }
    if (self.$uploading) {
      self.$uploading.remove();
      self.$uploading = null;
    }

    // BVID checksum pre-validation. av ids and unrecognised URL shapes
    // fall through to the server, which has the authoritative check.
    var bvidMatch = url.match(/\/video\/(BV[A-Za-z0-9]+)/i);
    if (bvidMatch && !isValidBVID(bvidMatch[1])) {
      self.$errors.append(H5PEditor.createError(
        H5PEditor.t('H5PEditor.BilibiliVideo', 'downloadFailed')
      ));
      if (typeof self.closeDialog === 'function') {
        self.closeDialog();
      }
      return;
    }

    // Throbber + clear errors (mirrors ns.AV upload flow)
    self.$uploading = $('<div class="h5peditor-uploading h5p-throbber">' + H5PEditor.t('H5PEditor.BilibiliVideo', 'downloading') + '</div>')
      .insertAfter(self.$add.hide());
    self.$errors.html('');
    if (typeof self.closeDialog === 'function') {
      self.closeDialog();
    }

    currentXHR = $.ajax({
      url: '/edit/' + encodeURIComponent(ctx.library) + '/' + encodeURIComponent(ctx.folder) + '/bilibili',
      method: 'POST',
      contentType: 'application/json',
      dataType: 'json',
      data: JSON.stringify({ url: url, type: 'video' }),
      success: function (result) {
        if (!result || result.error || !result.path) {
          self.$errors.append(H5PEditor.createError((result && result.error) || H5PEditor.t('H5PEditor.BilibiliVideo', 'downloadFailed')));
          if (self.$uploading) { self.$uploading.remove(); self.$add.show(); }
          return;
        }

        // Set up params array if needed
        if (self.params === undefined) {
          self.params = [];
          self.setValue(self.field, self.params);
        }

        var file = {
          path: result.path,
          mime: result.mime,
          copyright: self.copyright,
          metadata: result.metadata || {}
        };
        var index = (self.updateIndex !== undefined ? self.updateIndex : self.params.length);
        self.params[index] = file;
        self.addFile(index);

        for (var i = 0; i < self.changes.length; i++) {
          self.changes[i](file);
        }
        if (self.$uploading) { self.$uploading.remove(); self.$add.show(); }
      },
      error: function (xhr) {
        var msg = H5PEditor.t('H5PEditor.BilibiliVideo', 'downloadFailed');
        try { msg = (JSON.parse(xhr.responseText).error) || xhr.statusText || msg; }
        catch (e) { msg = xhr.statusText || msg; }
        self.$errors.append(H5PEditor.createError(msg));
        if (self.$uploading) { self.$uploading.remove(); self.$add.show(); }
      }
    });
  }

  function patch() {
    if (typeof H5PEditor === 'undefined' || !H5PEditor.AV) {
      return false;
    }
    var AV = H5PEditor.AV;

    // Register Bilibili in the providers list (so future detection works)
    if (!AV.providers) {
      AV.providers = [];
    }
    var already = AV.providers.some(function (p) { return p.name === 'Bilibili'; });
    if (!already) {
      AV.providers.push({
        name: 'Bilibili',
        regexp: /^https?:\/\/(?:[\w-]+\.)?bilibili\.com\/(?:s\/)?video\//i,
        aspectRatio: '16:9'
      });
    }

    // Patch useUrl to route Bilibili URLs through the server downloader.
    if (AV.prototype.useUrl.__bilibiliPatched !== true) {
      var originalUseUrl = AV.prototype.useUrl;
      AV.prototype.useUrl = function (url) {
        if (isBilibiliUrl(url)) {
          var ctx = getEditorContext();
          if (!ctx) {
            // Fall back to storing as provider URL if we can't find editor context
            return originalUseUrl.call(this, url);
          }
          downloadViaServer(this, url, ctx);
          return;
        }
        return originalUseUrl.call(this, url);
      };
      AV.prototype.useUrl.__bilibiliPatched = true;
    }
    return true;
  }

  // Cancel any in-flight download if the user navigates away.
  $(window).on('beforeunload', function () {
    if (currentXHR) {
      currentXHR.abort();
      currentXHR = null;
    }
  });

  // Try to patch synchronously first (H5PEditor.AV is usually already
  // loaded since BilibiliVideo is declared as an editorDependency of
  // H5P.Video 1.6). If not, fall back to polling.
  if (!patch()) {
    var attempts = 0;
    var maxAttempts = 40; // ~4s at 100ms intervals
    var timer = setInterval(function () {
      if (patch() || ++attempts >= maxAttempts) {
        clearInterval(timer);
      }
    }, 100);
  }
})(H5P.jQuery);
