(function (global) {
  'use strict';

  var QF = (global.QuizFlow = global.QuizFlow || {});
  var U = QF.utils;

  var MAX_FILE_BYTES = 15 * 1024 * 1024; // 15 MB
  var LETTER_MAP = { A: 0, B: 1, C: 2, D: 3, E: 4, F: 5 };
  var pdfJsLoadPromise = null;

  /* ------------------------------------------------------------------------
     ZIP & Decompression Helpers for .docx (Pure JS, works on file:// & offline)
     ------------------------------------------------------------------------ */
  async function inflateBytes(uint8, format) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('Trình duyệt hiện tại không hỗ trợ giải nén file .docx (thiếu DecompressionStream). Vui lòng cập nhật Chrome, Edge hoặc Firefox bản mới.');
    }
    var ds = new DecompressionStream(format);
    var stream = new Blob([uint8]).stream().pipeThrough(ds);
    var buf = await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  }

  function decodeUtf8(uint8) {
    if (typeof TextDecoder !== 'undefined') {
      return new TextDecoder('utf-8').decode(uint8);
    }
    var out = '';
    for (var i = 0; i < uint8.length; i++) {
      out += String.fromCharCode(uint8[i]);
    }
    return decodeURIComponent(escape(out));
  }

  async function readZipEntry(arrayBuffer, targetPath) {
    var bytes = new Uint8Array(arrayBuffer);
    var view = new DataView(arrayBuffer);

    // Locate End of Central Directory (0x06054b50) scanning backwards
    var minOffset = Math.max(0, bytes.length - 65558);
    var eocdOffset = -1;
    for (var pos = bytes.length - 22; pos >= minOffset; pos--) {
      if (view.getUint32(pos, true) === 0x06054b50) {
        eocdOffset = pos;
        break;
      }
    }
    if (eocdOffset === -1) {
      throw new Error('File không đúng định dạng nén .docx hợp lệ.');
    }

    var totalEntries = view.getUint16(eocdOffset + 10, true);
    var cdOffset = view.getUint32(eocdOffset + 16, true);
    var cursor = cdOffset;

    for (var i = 0; i < totalEntries; i++) {
      if (cursor + 46 > bytes.length || view.getUint32(cursor, true) !== 0x02014b50) {
        break;
      }
      var method = view.getUint16(cursor + 10, true);
      var compSize = view.getUint32(cursor + 20, true);
      var nameLen = view.getUint16(cursor + 28, true);
      var extraLen = view.getUint16(cursor + 30, true);
      var commentLen = view.getUint16(cursor + 32, true);
      var localHeaderOffset = view.getUint32(cursor + 42, true);

      var entryName = decodeUtf8(bytes.subarray(cursor + 46, cursor + 46 + nameLen));
      if (entryName === targetPath) {
        if (localHeaderOffset + 30 > bytes.length || view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
          throw new Error('Cấu trúc file .docx bị lỗi (Local Header không hợp lệ).');
        }
        var lhNameLen = view.getUint16(localHeaderOffset + 26, true);
        var lhExtraLen = view.getUint16(localHeaderOffset + 28, true);
        var dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
        var payload = bytes.subarray(dataStart, dataStart + compSize);

        if (method === 0) {
          return decodeUtf8(payload);
        }
        if (method === 8) {
          var inflated = await inflateBytes(payload, 'deflate-raw');
          return decodeUtf8(inflated);
        }
        throw new Error('Phương thức nén ZIP (' + method + ') trong file .docx chưa được hỗ trợ.');
      }

      cursor += 46 + nameLen + extraLen + commentLen;
    }

    throw new Error('Không tìm thấy nội dung văn bản trong file .docx (' + targetPath + ').');
  }

  /* ------------------------------------------------------------------------
     .docx OOXML Extraction (Paragraphs, Runs Formatting & Tables)
     ------------------------------------------------------------------------ */
  function getValAttr(el) {
    if (!el || !el.attributes) return '';
    for (var i = 0; i < el.attributes.length; i++) {
      var attr = el.attributes[i];
      if (attr.localName === 'val' || attr.name === 'w:val' || attr.name === 'val') {
        return attr.value;
      }
    }
    return '';
  }

  /* ------------------------------------------------------------------------
     Shared Color Classification & Formatting Helpers
     ------------------------------------------------------------------------ */
  function hexToRgb(hex) {
    var clean = String(hex || '').trim().replace(/^#/, '');
    if (clean.length === 3) {
      clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
    }
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16)
    ];
  }

  function classifyRgb(rgb) {
    if (!rgb || rgb.length < 3) {
      return { isRed: false, isColored: false, isHighlightBg: false };
    }
    var r = Number(rgb[0]) || 0;
    var g = Number(rgb[1]) || 0;
    var b = Number(rgb[2]) || 0;
    var maxC = Math.max(r, g, b);
    var minC = Math.min(r, g, b);
    var isRed = r >= 120 && (r - Math.max(g, b)) >= 45 && r > g * 1.45 && r > b * 1.45;
    var isColored = (maxC - minC) >= 40;
    var isHighlightBg = !(r > 245 && g > 245 && b > 245) && !(r < 35 && g < 35 && b < 35);
    return { isRed: isRed, isColored: isColored, isHighlightBg: isHighlightBg };
  }

  function extractRunFormatting(rNode) {
    var bold = false;
    var underline = false;
    var red = false;
    var colored = false;
    var highlighted = false;

    for (var i = 0; i < rNode.childNodes.length; i++) {
      var child = rNode.childNodes[i];
      if (child.nodeType !== 1 || child.localName !== 'rPr') continue;
      for (var j = 0; j < child.childNodes.length; j++) {
        var prop = child.childNodes[j];
        if (prop.nodeType !== 1) continue;
        var name = prop.localName;
        var val = getValAttr(prop).toLowerCase();
        if (name === 'b' || name === 'bCs') {
          if (val !== '0' && val !== 'false') bold = true;
        } else if (name === 'u') {
          if (val && val !== 'none') underline = true;
          else if (!val) underline = true;
        } else if (name === 'highlight') {
          if (val && val !== 'none') highlighted = true;
        } else if (name === 'color') {
          if (val && val !== 'auto' && val !== '000000' && val !== 'ffffff') {
            colored = true;
            var rgb = hexToRgb(val);
            if (rgb && classifyRgb(rgb).isRed) red = true;
          }
        } else if (name === 'shd') {
          var fill = '';
          for (var a = 0; a < prop.attributes.length; a++) {
            if (prop.attributes[a].localName === 'fill') fill = prop.attributes[a].value.toLowerCase();
          }
          if (fill && fill !== 'auto' && fill !== 'ffffff') highlighted = true;
        }
      }
    }
    return { bold: bold, underline: underline, red: red, colored: colored, highlighted: highlighted };
  }

  function extractParagraphObject(pNode) {
    var runs = [];
    var fullText = '';

    function walkRunChildren(node, fmt) {
      for (var i = 0; i < node.childNodes.length; i++) {
        var c = node.childNodes[i];
        if (c.nodeType !== 1) continue;
        var ln = c.localName;
        if (ln === 't' || ln === 'delText') {
          var txt = c.textContent || '';
          if (txt) {
            fullText += txt;
            runs.push(Object.assign({ text: txt }, fmt));
          }
        } else if (ln === 'tab') {
          fullText += '\t';
          runs.push(Object.assign({ text: '\t' }, fmt));
        } else if (ln === 'br' || ln === 'cr') {
          fullText += '\n';
          runs.push(Object.assign({ text: '\n' }, fmt));
        }
      }
    }

    function walkP(node) {
      for (var i = 0; i < node.childNodes.length; i++) {
        var child = node.childNodes[i];
        if (child.nodeType !== 1) continue;
        if (child.localName === 'r') {
          var fmt = extractRunFormatting(child);
          walkRunChildren(child, fmt);
        } else if (child.localName === 'hyperlink' || child.localName === 'ins' || child.localName === 'smartTag') {
          walkP(child);
        }
      }
    }

    walkP(pNode);

    if (fullText.indexOf('\n') === -1) {
      return [{ text: fullText, runs: runs }];
    }

    // Split runs cleanly at '\n' so every sub-line preserves exact run alignment
    var result = [];
    var curText = '';
    var curRuns = [];
    runs.forEach(function (r) {
      var parts = String(r.text || '').split('\n');
      for (var p = 0; p < parts.length; p++) {
        if (parts[p]) {
          curText += parts[p];
          curRuns.push(Object.assign({}, r, { text: parts[p] }));
        }
        if (p < parts.length - 1) {
          result.push({ text: curText, runs: curRuns });
          curText = '';
          curRuns = [];
        }
      }
    });
    result.push({ text: curText, runs: curRuns });
    return result;
  }

  async function extractDocx(arrayBuffer) {
    var xmlText = await readZipEntry(arrayBuffer, 'word/document.xml');
    var parser = new DOMParser();
    var xmlDoc = parser.parseFromString(xmlText, 'application/xml');
    if (xmlDoc.getElementsByTagName('parsererror').length > 0) {
      throw new Error('Không thể đọc cấu trúc XML trong file Word (.docx).');
    }

    var body = null;
    var allEls = xmlDoc.getElementsByTagName('*');
    for (var i = 0; i < allEls.length; i++) {
      if (allEls[i].localName === 'body') {
        body = allEls[i];
        break;
      }
    }
    if (!body) {
      throw new Error('File Word không chứa nội dung văn bản hợp lệ.');
    }

    var richParagraphs = [];

    for (var b = 0; b < body.childNodes.length; b++) {
      var node = body.childNodes[b];
      if (node.nodeType !== 1) continue;

      if (node.localName === 'p') {
        var pItems = extractParagraphObject(node);
        pItems.forEach(function (item) { richParagraphs.push(item); });
      } else if (node.localName === 'tbl') {
        // Walk table rows -> cells -> paragraphs, joining cell texts with tab
        for (var r = 0; r < node.childNodes.length; r++) {
          var tr = node.childNodes[r];
          if (tr.nodeType !== 1 || tr.localName !== 'tr') continue;
          var cellTexts = [];
          for (var c = 0; c < tr.childNodes.length; c++) {
            var tc = tr.childNodes[c];
            if (tc.nodeType !== 1 || tc.localName !== 'tc') continue;
            var tcParts = [];
            for (var p = 0; p < tc.childNodes.length; p++) {
              var cp = tc.childNodes[p];
              if (cp.nodeType === 1 && cp.localName === 'p') {
                extractParagraphObject(cp).forEach(function (po) {
                  if (po.text.trim()) tcParts.push(po.text.trim());
                });
              }
            }
            cellTexts.push(tcParts.join(' '));
          }
          var rowLine = cellTexts.join('\t').trim();
          if (rowLine) {
            richParagraphs.push({
              text: rowLine,
              runs: [{ text: rowLine, bold: false, underline: false, colored: false, highlighted: false }]
            });
          }
        }
      }
    }

    var lines = richParagraphs.map(function (p) { return p.text; });
    var rawText = lines.join('\n').trim();
    if (!rawText) {
      throw new Error('File Word (.docx) không có nội dung chữ nào (có thể chỉ chứa hình ảnh).');
    }
    return { lines: lines, richParagraphs: richParagraphs, rawText: rawText };
  }

  /* ------------------------------------------------------------------------
     .pdf Extraction (PDF.js lazy loader with main-thread worker + offline fallback)
     ------------------------------------------------------------------------ */
  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = resolve;
      s.onerror = function () { reject(new Error('Không tải được ' + src)); };
      document.head.appendChild(s);
    });
  }

  async function ensurePdfJs() {
    if (global.pdfjsLib && global.pdfjsLib.getDocument) return global.pdfjsLib;
    if (pdfJsLoadPromise) return pdfJsLoadPromise;

    pdfJsLoadPromise = (async function () {
      var cdns = [
        {
          lib: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
          worker: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'
        },
        {
          lib: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js',
          worker: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js'
        }
      ];

      var lastErr = null;
      for (var i = 0; i < cdns.length; i++) {
        try {
          await loadScript(cdns[i].lib);
          // Load worker script into window.pdfjsWorker so file:// avoids Web Worker CORS errors
          try { await loadScript(cdns[i].worker); } catch (e) { /* optional */ }
          if (global.pdfjsLib && global.pdfjsLib.getDocument) {
            return global.pdfjsLib;
          }
        } catch (err) {
          lastErr = err;
        }
      }
      pdfJsLoadPromise = null;
      throw lastErr || new Error('Không thể tải thư viện đọc PDF.');
    })();

    return pdfJsLoadPromise;
  }

  function mulMat(m1, m2) {
    return [
      m1[0] * m2[0] + m1[2] * m2[1],
      m1[1] * m2[0] + m1[3] * m2[1],
      m1[0] * m2[2] + m1[2] * m2[3],
      m1[1] * m2[2] + m1[3] * m2[3],
      m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
      m1[1] * m2[4] + m1[3] * m2[5] + m1[5]
    ];
  }

  function applyMat(m, x, y) {
    return [
      m[0] * x + m[2] * y + m[4],
      m[1] * x + m[3] * y + m[5]
    ];
  }

  function isBoldFontName(name) {
    return /(?:bold|black|heavy|demi|semibold|extrabold|ultrabold|[,\-_]b(?:mt|it|i)?$)/i.test(String(name || ''));
  }

  function parsePdfColorArgs(kind, args) {
    if (!args || !args.length) return null;
    if (typeof args[0] === 'string') {
      return hexToRgb(args[0]);
    }
    if (kind === 'gray') {
      var rawG = Number(args[0]);
      if (isNaN(rawG)) return null;
      var gv = rawG <= 1 && !(args instanceof Uint8ClampedArray || args instanceof Uint8Array)
        ? Math.round(rawG * 255)
        : Math.round(rawG);
      return [gv, gv, gv];
    }
    if (kind === 'rgb' && args.length >= 3) {
      var r = Number(args[0]) || 0;
      var g = Number(args[1]) || 0;
      var b = Number(args[2]) || 0;
      var isByteArray = args instanceof Uint8ClampedArray || args instanceof Uint8Array;
      if (!isByteArray && Math.max(r, g, b) <= 1) {
        r = Math.round(r * 255);
        g = Math.round(g * 255);
        b = Math.round(b * 255);
      }
      return [Math.round(r), Math.round(g), Math.round(b)];
    }
    if (kind === 'cmyk' && args.length >= 4) {
      var c = Number(args[0]) || 0;
      var m = Number(args[1]) || 0;
      var y = Number(args[2]) || 0;
      var k = Number(args[3]) || 0;
      if (Math.max(c, m, y, k) > 1) {
        c /= 255; m /= 255; y /= 255; k /= 255;
      }
      return [
        Math.round(255 * (1 - c) * (1 - k)),
        Math.round(255 * (1 - m) * (1 - k)),
        Math.round(255 * (1 - y) * (1 - k))
      ];
    }
    return null;
  }

  function estimateGlyphAdvance(glyphs, fontSize, hScale) {
    if (!Array.isArray(glyphs) || !glyphs.length) return Math.max(4, fontSize * 0.5);
    var totalThousandths = 0;
    for (var i = 0; i < glyphs.length; i++) {
      var g = glyphs[i];
      if (typeof g === 'number') {
        totalThousandths -= g;
      } else if (g && typeof g === 'object') {
        totalThousandths += typeof g.width === 'number' ? g.width : 500;
      }
    }
    return Math.max(2, (totalThousandths / 1000) * fontSize * (hScale || 1));
  }

  function analyzePdfOperatorList(opList, pdfjs) {
    var OPS = (pdfjs && pdfjs.OPS) || {};
    var fnArray = (opList && opList.fnArray) || [];
    var argsArray = (opList && opList.argsArray) || [];

    var styledSpans = [];
    var underlines = [];
    var highlights = [];

    var state = {
      ctm: [1, 0, 0, 1, 0, 0],
      fillRgb: [0, 0, 0],
      strokeRgb: [0, 0, 0],
      lineWidth: 1,
      fontName: '',
      fontSize: 12,
      textRenderingMode: 0,
      leading: 14,
      hScale: 1
    };
    var stack = [];
    var textMatrix = [1, 0, 0, 1, 0, 0];
    var lineMatrix = [1, 0, 0, 1, 0, 0];

    var pendingSegments = [];
    var pendingRects = [];
    var currentPt = null;
    var subpathStart = null;

    function cloneState(s) {
      return {
        ctm: s.ctm.slice(),
        fillRgb: s.fillRgb ? s.fillRgb.slice() : null,
        strokeRgb: s.strokeRgb ? s.strokeRgb.slice() : null,
        lineWidth: s.lineWidth,
        fontName: s.fontName,
        fontSize: s.fontSize,
        textRenderingMode: s.textRenderingMode,
        leading: s.leading,
        hScale: s.hScale
      };
    }

    function flushPath(doStroke, doFill) {
      if (doStroke) {
        var effLineWidth = Math.abs(state.lineWidth) * Math.hypot(state.ctm[2], state.ctm[3]);
        if (effLineWidth <= 3.5) {
          pendingSegments.forEach(function (seg) {
            var p1 = applyMat(state.ctm, seg[0][0], seg[0][1]);
            var p2 = applyMat(state.ctm, seg[1][0], seg[1][1]);
            var w = Math.abs(p2[0] - p1[0]);
            if (Math.abs(p1[1] - p2[1]) <= 1.8 && w >= 3 && w <= 540) {
              underlines.push({ x1: Math.min(p1[0], p2[0]), x2: Math.max(p1[0], p2[0]), y: (p1[1] + p2[1]) / 2 });
            }
          });
        }
      }

      if (doFill) {
        // Also recognize 4-segment closed axis-aligned rectangles drawn with moveTo/lineTo
        if (!pendingRects.length && pendingSegments.length >= 3 && pendingSegments.length <= 5) {
          var xs = [];
          var ys = [];
          pendingSegments.forEach(function (seg) {
            var tp1 = applyMat(state.ctm, seg[0][0], seg[0][1]);
            var tp2 = applyMat(state.ctm, seg[1][0], seg[1][1]);
            xs.push(tp1[0], tp2[0]);
            ys.push(tp1[1], tp2[1]);
          });
          var minX = Math.min.apply(null, xs);
          var maxX = Math.max.apply(null, xs);
          var minY = Math.min.apply(null, ys);
          var maxY = Math.max.apply(null, ys);
          var rw = maxX - minX;
          var rh = maxY - minY;
          if (rw >= 3 && rw <= 540 && rh >= 0.2 && rh <= 3.2) {
            underlines.push({ x1: minX, x2: maxX, y: (minY + maxY) / 2 });
          } else if (rw >= 6 && rh >= 6 && rh <= 34 && classifyRgb(state.fillRgb).isHighlightBg) {
            highlights.push({ x1: minX, x2: maxX, y1: minY, y2: maxY });
          }
        }

        pendingRects.forEach(function (rect) {
          var c1 = applyMat(state.ctm, rect.x, rect.y);
          var c2 = applyMat(state.ctm, rect.x + rect.w, rect.y + rect.h);
          var x1 = Math.min(c1[0], c2[0]);
          var x2 = Math.max(c1[0], c2[0]);
          var y1 = Math.min(c1[1], c2[1]);
          var y2 = Math.max(c1[1], c2[1]);
          var rw = x2 - x1;
          var rh = y2 - y1;
          if (rw >= 3 && rw <= 540 && rh >= 0.2 && rh <= 3.2) {
            underlines.push({ x1: x1, x2: x2, y: (y1 + y2) / 2 });
          } else if (rw >= 6 && rh >= 6 && rh <= 34 && classifyRgb(state.fillRgb).isHighlightBg) {
            highlights.push({ x1: x1, x2: x2, y1: y1, y2: y2 });
          }
        });
      }

      pendingSegments = [];
      pendingRects = [];
      currentPt = null;
      subpathStart = null;
    }

    function recordTextSpan(glyphs) {
      var fullM = mulMat(state.ctm, textMatrix);
      var startPt = applyMat(fullM, 0, 0);
      var adv = estimateGlyphAdvance(glyphs, state.fontSize, state.hScale);
      var endPt = applyMat(fullM, adv, 0);
      styledSpans.push({
        x1: Math.min(startPt[0], endPt[0]),
        x2: Math.max(startPt[0], endPt[0]),
        y: startPt[1],
        fillRgb: state.fillRgb ? state.fillRgb.slice() : [0, 0, 0],
        fauxBold: state.textRenderingMode === 2,
        fontName: state.fontName
      });
      textMatrix = mulMat(textMatrix, [1, 0, 0, 1, adv, 0]);
    }

    function handleSubPathOp(opCode, coords, ci) {
      if (opCode === OPS.moveTo) {
        currentPt = [coords[ci], coords[ci + 1]];
        subpathStart = currentPt.slice();
        return ci + 2;
      }
      if (opCode === OPS.lineTo) {
        var nextPt = [coords[ci], coords[ci + 1]];
        if (currentPt) pendingSegments.push([currentPt, nextPt]);
        currentPt = nextPt;
        return ci + 2;
      }
      if (opCode === OPS.curveTo) {
        currentPt = [coords[ci + 4], coords[ci + 5]];
        return ci + 6;
      }
      if (opCode === OPS.curveTo2 || opCode === OPS.curveTo3) {
        currentPt = [coords[ci + 2], coords[ci + 3]];
        return ci + 4;
      }
      if (opCode === OPS.closePath) {
        if (currentPt && subpathStart) pendingSegments.push([currentPt, subpathStart]);
        currentPt = subpathStart;
        return ci;
      }
      if (opCode === OPS.rectangle) {
        pendingRects.push({ x: coords[ci], y: coords[ci + 1], w: coords[ci + 2], h: coords[ci + 3] });
        return ci + 4;
      }
      return ci;
    }

    for (var i = 0; i < fnArray.length; i++) {
      var fn = fnArray[i];
      var args = argsArray[i];

      if (fn === OPS.save) {
        stack.push(cloneState(state));
      } else if (fn === OPS.restore) {
        if (stack.length) state = stack.pop();
      } else if (fn === OPS.transform && Array.isArray(args) && args.length >= 6) {
        state.ctm = mulMat(state.ctm, args);
      } else if (fn === OPS.setLineWidth && args) {
        state.lineWidth = Number(args[0]) || 1;
      } else if (fn === OPS.setFillRGBColor) {
        var fr = parsePdfColorArgs('rgb', args);
        if (fr) state.fillRgb = fr;
      } else if (fn === OPS.setFillGray) {
        var fg = parsePdfColorArgs('gray', args);
        if (fg) state.fillRgb = fg;
      } else if (fn === OPS.setFillCMYKColor) {
        var fc = parsePdfColorArgs('cmyk', args);
        if (fc) state.fillRgb = fc;
      } else if (fn === OPS.setStrokeRGBColor) {
        var sr = parsePdfColorArgs('rgb', args);
        if (sr) state.strokeRgb = sr;
      } else if (fn === OPS.setStrokeGray) {
        var sg = parsePdfColorArgs('gray', args);
        if (sg) state.strokeRgb = sg;
      } else if (fn === OPS.setStrokeCMYKColor) {
        var sc = parsePdfColorArgs('cmyk', args);
        if (sc) state.strokeRgb = sc;
      } else if (fn === OPS.setFont && args) {
        state.fontName = args[0] || '';
        state.fontSize = Math.abs(Number(args[1])) || 12;
      } else if (fn === OPS.setTextRenderingMode && args) {
        state.textRenderingMode = Number(args[0]) || 0;
      } else if (fn === OPS.setHScale && args) {
        state.hScale = (Number(args[0]) || 100) / 100;
      } else if (fn === OPS.setLeading && args) {
        state.leading = Number(args[0]) || 14;
      } else if (fn === OPS.beginText) {
        textMatrix = [1, 0, 0, 1, 0, 0];
        lineMatrix = [1, 0, 0, 1, 0, 0];
      } else if (fn === OPS.setTextMatrix && Array.isArray(args) && args.length >= 6) {
        lineMatrix = args.slice(0, 6);
        textMatrix = lineMatrix.slice();
      } else if (fn === OPS.moveText && Array.isArray(args) && args.length >= 2) {
        lineMatrix = mulMat(lineMatrix, [1, 0, 0, 1, Number(args[0]) || 0, Number(args[1]) || 0]);
        textMatrix = lineMatrix.slice();
      } else if (fn === OPS.setLeadingMoveText && Array.isArray(args) && args.length >= 2) {
        state.leading = -(Number(args[1]) || 0);
        lineMatrix = mulMat(lineMatrix, [1, 0, 0, 1, Number(args[0]) || 0, Number(args[1]) || 0]);
        textMatrix = lineMatrix.slice();
      } else if (fn === OPS.nextLine) {
        lineMatrix = mulMat(lineMatrix, [1, 0, 0, 1, 0, -state.leading]);
        textMatrix = lineMatrix.slice();
      } else if (fn === OPS.showText || fn === OPS.showSpacedText) {
        recordTextSpan(args && args[0]);
      } else if (fn === OPS.nextLineShowText || fn === OPS.nextLineSetSpacingShowText) {
        lineMatrix = mulMat(lineMatrix, [1, 0, 0, 1, 0, -state.leading]);
        textMatrix = lineMatrix.slice();
        recordTextSpan(args && args[args.length - 1]);
      } else if (fn === OPS.constructPath && Array.isArray(args)) {
        var subOps = args[0] || [];
        var coords = args[1] || [];
        var ci = 0;
        for (var k = 0; k < subOps.length; k++) {
          ci = handleSubPathOp(subOps[k], coords, ci);
        }
      } else if (fn === OPS.moveTo || fn === OPS.lineTo || fn === OPS.curveTo || fn === OPS.curveTo2 || fn === OPS.curveTo3 || fn === OPS.closePath || fn === OPS.rectangle) {
        handleSubPathOp(fn, args || [], 0);
      } else if (fn === OPS.stroke || fn === OPS.closeStroke) {
        flushPath(true, false);
      } else if (fn === OPS.fill || fn === OPS.eoFill) {
        flushPath(false, true);
      } else if (fn === OPS.fillStroke || fn === OPS.eoFillStroke || fn === OPS.closeFillStroke || fn === OPS.closeEOFillStroke) {
        flushPath(true, true);
      } else if (fn === OPS.endPath) {
        flushPath(false, false);
      }
    }

    return { styledSpans: styledSpans, underlines: underlines, highlights: highlights };
  }

  function isPdfFontBold(fontName, page, styles) {
    if (styles && styles[fontName] && isBoldFontName(styles[fontName].fontFamily)) {
      return true;
    }
    if (isBoldFontName(fontName)) return true;
    try {
      if (page && page.commonObjs && fontName && page.commonObjs.has(fontName)) {
        var fObj = page.commonObjs.get(fontName);
        if (fObj && (fObj.bold || fObj.black || isBoldFontName(fObj.name))) {
          return true;
        }
      }
    } catch (err) {
      // Ignore unloaded font lookup errors
    }
    return false;
  }

  function matchSpanForItem(x, y, w, styledSpans) {
    var best = null;
    var bestScore = Infinity;
    var itemX2 = x + Math.max(w, 2);

    for (var i = 0; i < styledSpans.length; i++) {
      var sp = styledSpans[i];
      if (Math.abs(sp.y - y) > 4.5) continue;
      var overlap = Math.min(itemX2, sp.x2 + 6) - Math.max(x, sp.x1 - 4);
      var dist = Math.abs(sp.x1 - x) + Math.abs(sp.y - y) * 3;
      if (overlap > 0) {
        dist -= 500;
      }
      if (dist < bestScore) {
        bestScore = dist;
        best = sp;
      }
    }
    return best;
  }

  function itemHasUnderline(x, y, w, h, underlines) {
    var x1 = x;
    var x2 = x + Math.max(w, 4);
    var minY = y - Math.max(5, (h || 12) * 0.45);
    var maxY = y + 1.8;
    var minOverlap = Math.min(Math.max(w, 4) * 0.4, 4);

    for (var i = 0; i < underlines.length; i++) {
      var u = underlines[i];
      if (u.y < minY || u.y > maxY) continue;
      var overlap = Math.min(x2, u.x2) - Math.max(x1, u.x1);
      if (overlap >= minOverlap) return true;
    }
    return false;
  }

  function itemHasHighlight(x, y, w, h, highlights) {
    var x1 = x;
    var x2 = x + Math.max(w, 4);
    var y1 = y - 2;
    var y2 = y + Math.max(h || 10, 8);

    for (var i = 0; i < highlights.length; i++) {
      var hl = highlights[i];
      var ox = Math.min(x2, hl.x2) - Math.max(x1, hl.x1);
      var oy = Math.min(y2, hl.y2) - Math.max(y1, hl.y1);
      if (ox >= 3 && oy >= 3) return true;
    }
    return false;
  }

  function sameRunStyle(a, b) {
    return a.bold === b.bold && a.underline === b.underline && a.red === b.red && a.colored === b.colored && a.highlighted === b.highlighted;
  }

  function rebuildPdfPageRichLines(items, analysis, page, styles) {
    var styledSpans = (analysis && analysis.styledSpans) || [];
    var underlines = (analysis && analysis.underlines) || [];
    var highlights = (analysis && analysis.highlights) || [];

    var cleaned = (items || []).filter(function (it) {
      return it && typeof it.str === 'string' && it.str.length > 0 && Array.isArray(it.transform);
    }).map(function (it) {
      var x = it.transform[4];
      var y = it.transform[5];
      var w = it.width || 0;
      var h = it.height || Math.hypot(it.transform[2], it.transform[3]) || 12;
      var span = matchSpanForItem(x, y, w, styledSpans);
      var colorFlags = classifyRgb(span ? span.fillRgb : null);
      var bold = isPdfFontBold(it.fontName, page, styles) || Boolean(span && span.fauxBold);
      var underline = itemHasUnderline(x, y, w, h, underlines);
      var highlighted = itemHasHighlight(x, y, w, h, highlights);

      return {
        str: it.str,
        x: x,
        y: y,
        w: w,
        fmt: {
          bold: bold,
          underline: underline,
          red: colorFlags.isRed,
          colored: colorFlags.isColored,
          highlighted: highlighted
        }
      };
    });

    if (!cleaned.length) return [];

    // Sort top-to-bottom (y desc), then left-to-right (x asc)
    cleaned.sort(function (a, b) {
      if (Math.abs(b.y - a.y) > 3.2) return b.y - a.y;
      return a.x - b.x;
    });

    var rows = [];
    cleaned.forEach(function (item) {
      var lastRow = rows[rows.length - 1];
      if (!lastRow || Math.abs(lastRow.y - item.y) > 3.2) {
        rows.push({ y: item.y, items: [item] });
      } else {
        lastRow.items.push(item);
      }
    });

    var richParagraphs = [];

    rows.forEach(function (row) {
      row.items.sort(function (a, b) { return a.x - b.x; });
      var lineText = '';
      var runs = [];
      var prevEnd = null;
      var prevFmt = null;

      function pushRun(txt, fmt) {
        if (!txt) return;
        lineText += txt;
        var lastRun = runs[runs.length - 1];
        if (lastRun && sameRunStyle(lastRun, fmt)) {
          lastRun.text += txt;
        } else {
          runs.push(Object.assign({ text: txt }, fmt));
        }
      }

      row.items.forEach(function (it) {
        if (prevEnd !== null) {
          var gap = it.x - prevEnd;
          if (gap > 22) {
            pushRun('\t', { bold: false, underline: false, red: false, colored: false, highlighted: false });
          } else if (gap > 2.5 && lineText.slice(-1) !== ' ' && it.str[0] !== ' ') {
            var spaceFmt = prevFmt && sameRunStyle(prevFmt, it.fmt)
              ? it.fmt
              : { bold: false, underline: false, red: false, colored: false, highlighted: false };
            pushRun(' ', spaceFmt);
          }
        }
        pushRun(it.str, it.fmt);
        prevEnd = it.x + it.w;
        prevFmt = it.fmt;
      });

      if (lineText.trim()) {
        richParagraphs.push({ text: lineText, runs: runs });
      }
    });

    return richParagraphs;
  }

  async function extractPdfFallback(arrayBuffer) {
    // Minimal uncompressed/FlateDecode PDF text + basic red RGB extractor when offline without PDF.js CDN
    var bytes = new Uint8Array(arrayBuffer);
    var latin = '';
    for (var i = 0; i < bytes.length; i++) {
      latin += String.fromCharCode(bytes[i]);
    }

    var richParagraphs = [];
    var streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
    var match;

    while ((match = streamRegex.exec(latin)) !== null) {
      var rawStream = match[1];
      var headerStart = Math.max(0, match.index - 220);
      var dictChunk = latin.slice(headerStart, match.index);
      var content = rawStream;

      if (/FlateDecode/i.test(dictChunk) && typeof DecompressionStream !== 'undefined') {
        try {
          var sBytes = new Uint8Array(rawStream.length);
          for (var k = 0; k < rawStream.length; k++) sBytes[k] = rawStream.charCodeAt(k) & 0xff;
          var out = await inflateBytes(sBytes, 'deflate');
          content = decodeUtf8(out);
        } catch (err) {
          content = '';
        }
      }

      if (!content) continue;
      var curColor = [0, 0, 0];
      var opRegex = /([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+rg|\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj|\[([^\]]+)\]\s*TJ/g;
      var om;
      while ((om = opRegex.exec(content)) !== null) {
        if (om[1] !== undefined) {
          curColor = [Math.round(Number(om[1]) * 255), Math.round(Number(om[2]) * 255), Math.round(Number(om[3]) * 255)];
          continue;
        }
        var str = om[4] || '';
        if (om[5]) {
          str = om[5].replace(/\(([^()\\]*(?:\\.[^()\\]*)*)\)/g, '$1 ').replace(/-?\d+(?:\.\d+)?/g, '');
        }
        str = str.replace(/\\n/g, '\n').replace(/\\r/g, '').replace(/\\([()\\])/g, '$1').trim();
        if (str) {
          var cf = classifyRgb(curColor);
          richParagraphs.push({
            text: str,
            runs: [{ text: str, bold: false, underline: false, red: cf.isRed, colored: cf.isColored, highlighted: false }]
          });
        }
      }
    }

    return richParagraphs;
  }

  async function extractPdf(arrayBuffer) {
    var richParagraphs = [];
    try {
      var pdfjs = await ensurePdfJs();
      var loadingTask = pdfjs.getDocument({
        data: new Uint8Array(arrayBuffer),
        disableWorker: true,
        verbosity: 0
      });
      var pdf = await loadingTask.promise;
      for (var p = 1; p <= pdf.numPages; p++) {
        var page = await pdf.getPage(p);
        var opList = await page.getOperatorList();
        var analysis = analyzePdfOperatorList(opList, pdfjs);

        try {
          var annots = await page.getAnnotations();
          (annots || []).forEach(function (ann) {
            if (!ann) return;
            if (ann.subtype === 'Underline') {
              if (Array.isArray(ann.quadPoints) && ann.quadPoints.length >= 8) {
                for (var q = 0; q + 7 < ann.quadPoints.length; q += 8) {
                  var qx1 = Math.min(ann.quadPoints[q], ann.quadPoints[q + 2], ann.quadPoints[q + 4], ann.quadPoints[q + 6]);
                  var qx2 = Math.max(ann.quadPoints[q], ann.quadPoints[q + 2], ann.quadPoints[q + 4], ann.quadPoints[q + 6]);
                  var qy1 = Math.min(ann.quadPoints[q + 1], ann.quadPoints[q + 3], ann.quadPoints[q + 5], ann.quadPoints[q + 7]);
                  analysis.underlines.push({ x1: qx1, x2: qx2, y: qy1 });
                }
              } else if (Array.isArray(ann.rect) && ann.rect.length >= 4) {
                analysis.underlines.push({ x1: ann.rect[0], x2: ann.rect[2], y: ann.rect[1] });
              }
            } else if (ann.subtype === 'Highlight' && Array.isArray(ann.rect) && ann.rect.length >= 4) {
              analysis.highlights.push({ x1: ann.rect[0], x2: ann.rect[2], y1: ann.rect[1], y2: ann.rect[3] });
            }
          });
        } catch (annotErr) {
          // Annotations are optional
        }

        var tc = await page.getTextContent();
        var pageRich = rebuildPdfPageRichLines(tc.items, analysis, page, tc.styles || {});
        pageRich.forEach(function (item) { richParagraphs.push(item); });
      }
    } catch (err) {
      var fallbackRich = await extractPdfFallback(arrayBuffer);
      var fallbackLen = fallbackRich.map(function (r) { return r.text; }).join('\n').trim().length;
      if (fallbackLen >= 20) {
        richParagraphs = fallbackRich;
      } else {
        throw new Error('Không thể đọc file PDF này (' + (err.message || 'cần kết nối mạng để nạp trình đọc PDF') + '). Nếu đây là PDF dạng ảnh scan, vui lòng chuyển sang file Word (.docx) có văn bản.');
      }
    }

    var allLines = richParagraphs.map(function (r) { return r.text; });
    var rawText = allLines.join('\n').trim();
    if (rawText.length < 20) {
      throw new Error('File PDF này không có lớp văn bản (có thể là ảnh scan). Vui lòng dùng file PDF có thể bôi đen chữ hoặc file Word (.docx).');
    }

    return {
      lines: allLines,
      richParagraphs: richParagraphs,
      rawText: rawText
    };
  }

  /* ------------------------------------------------------------------------
     Smart Vietnamese Quiz Parser (5-Layer Answer Detection + Inline Options)
     ------------------------------------------------------------------------ */
  function suggestTitleFromFileOrLines(fileName, lines) {
    if (fileName) {
      var cleanName = String(fileName).replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      if (cleanName) return cleanName;
    }
    for (var i = 0; i < Math.min(4, lines.length); i++) {
      var l = lines[i].trim();
      if (!l) continue;
      if (/^(?:Câu|Câu\s*hỏi|Question|Q|Bài)\s*\d+/i.test(l) || /^\d+\s*[.):]/.test(l)) break;
      if (l.length >= 6 && l.length <= 110) return l;
    }
    return '';
  }

  function splitInlineOptionSegments(line) {
    // Splits lines like "A. Đỏ   B. Xanh   C. Vàng   D. Tím" while preserving character offsets for rich runs
    var raw = String(line || '');
    var leadingWs = raw.match(/^\s*/)[0].length;
    var trimmed = raw.trim();
    if (!/^(\*?)\s*[A-Fa-f]\s*[.)]\s+/.test(trimmed)) {
      return [{ text: trimmed, start: leadingWs, end: leadingWs + trimmed.length }];
    }

    var markerRegex = /(?:^|\s{2,}|\t|\s(?=\*?[B-Fb-f]\s*[.)]\s+))(\*?\s*[A-Fa-f]\s*[.)]\s+)/g;
    var matches = [];
    var m;
    while ((m = markerRegex.exec(trimmed)) !== null) {
      var markerStart = m.index + (m[0].length - m[1].length);
      var letterChar = m[1].replace(/^\*\s*/, '').charAt(0).toUpperCase();
      matches.push({ index: markerStart, letter: letterChar });
    }

    if (matches.length <= 1) {
      return [{ text: trimmed, start: leadingWs, end: leadingWs + trimmed.length }];
    }

    var validSplits = [matches[0]];
    for (var i = 1; i < matches.length; i++) {
      var prevCode = validSplits[validSplits.length - 1].letter.charCodeAt(0);
      var currCode = matches[i].letter.charCodeAt(0);
      if (currCode === prevCode + 1) {
        validSplits.push(matches[i]);
      }
    }

    if (validSplits.length <= 1) {
      return [{ text: trimmed, start: leadingWs, end: leadingWs + trimmed.length }];
    }

    var segments = [];
    for (var s = 0; s < validSplits.length; s++) {
      var start = validSplits[s].index;
      var end = s + 1 < validSplits.length ? validSplits[s + 1].index : trimmed.length;
      var slice = trimmed.slice(start, end);
      var innerLead = slice.match(/^\s*/)[0].length;
      var innerTrail = slice.match(/\s*$/)[0].length;
      var cleanPart = slice.trim();
      if (cleanPart) {
        segments.push({
          text: cleanPart,
          start: leadingWs + start + innerLead,
          end: leadingWs + end - innerTrail
        });
      }
    }
    return segments;
  }

  function sliceRunsByRange(runs, start, end) {
    if (!Array.isArray(runs) || !runs.length) return null;
    var out = [];
    var cursor = 0;
    for (var i = 0; i < runs.length; i++) {
      var r = runs[i];
      var rText = String(r.text || '');
      var rStart = cursor;
      var rEnd = cursor + rText.length;
      cursor = rEnd;
      if (rEnd <= start || rStart >= end) continue;
      var sub = rText.slice(Math.max(0, start - rStart), Math.min(rText.length, end - rStart));
      if (sub) {
        out.push(Object.assign({}, r, { text: sub }));
      }
    }
    return out.length ? out : null;
  }

  function parseAnswerLetters(str) {
    var tokens = String(str || '').toUpperCase().replace(/[^A-F]+/g, ' ').trim().split(/\s+/);
    var indices = [];
    tokens.forEach(function (tk) {
      if (tk.length === 1 && LETTER_MAP[tk] !== undefined && indices.indexOf(LETTER_MAP[tk]) === -1) {
        indices.push(LETTER_MAP[tk]);
      }
    });
    return indices;
  }

  function extractAnswerKeySection(lines) {
    var keyHeaderIdx = -1;
    for (var i = 0; i < lines.length; i++) {
      var t = lines[i].trim();
      if (/^(?:BẢNG\s*ĐÁP\s*ÁN|ĐÁP\s*ÁN\s*(?:CHI\s*TIẾT|THAM\s*KHẢO)?|ANSWER\s*KEY|KEY)\s*[:.\-]*$/i.test(t)) {
        keyHeaderIdx = i;
        break;
      }
    }

    if (keyHeaderIdx === -1) {
      return { contentLines: lines, answerKeyMap: {} };
    }

    var contentLines = lines.slice(0, keyHeaderIdx);
    var keyLines = lines.slice(keyHeaderIdx + 1);
    var answerKeyMap = {};

    // Pattern 1: "1. B" / "1-B" / "Câu 1: B" / "1\tB"
    keyLines.forEach(function (line) {
      var pairRegex = /(?:Câu\s*)?(\d{1,3})\s*(?:[:.\-\t)]+)\s*([A-Fa-f](?:\s*[,;/]\s*[A-Fa-f])*)/gi;
      var m;
      var matchedPair = false;
      while ((m = pairRegex.exec(line)) !== null) {
        matchedPair = true;
        var qNum = Number(m[1]);
        var ans = parseAnswerLetters(m[2]);
        if (ans.length) answerKeyMap[qNum] = ans;
      }

      // Pattern 2: Horizontal table header row "1  2  3  4" followed by "A  B  C  D"
      if (!matchedPair) {
        // Handled below across consecutive rows
      }
    });

    // Check 2-row horizontal table chunks inside keyLines
    for (var r = 0; r < keyLines.length - 1; r++) {
      var nums = keyLines[r].trim().split(/[\t\s]+/);
      var lets = keyLines[r + 1].trim().split(/[\t\s]+/);
      if (
        nums.length >= 2 &&
        nums.length === lets.length &&
        nums.every(function (n) { return /^\d{1,3}$/.test(n); }) &&
        lets.every(function (l) { return /^[A-Fa-f]$/i.test(l); })
      ) {
        for (var c = 0; c < nums.length; c++) {
          answerKeyMap[Number(nums[c])] = [LETTER_MAP[lets[c].toUpperCase()]];
        }
      }
    }

    return { contentLines: contentLines, answerKeyMap: answerKeyMap };
  }

  function analyzeOptionFormattingClue(optionRichList) {
    if (!optionRichList || optionRichList.length < 2) {
      return { indices: [], kind: null };
    }

    var scorePerOption = optionRichList.map(function (runs) {
      if (!runs || !runs.length) {
        return { red: false, highlighted: false, underline: false, colored: false, fullBold: false, anyBold: false };
      }
      var hasRed = false;
      var hasHighlight = false;
      var hasUnderline = false;
      var hasColor = false;
      var hasAnyBold = false;
      var totalChars = 0;
      var boldChars = 0;

      runs.forEach(function (r) {
        var clean = String(r.text || '').replace(/\s+/g, '');
        if (!clean) return;
        totalChars += clean.length;
        if (r.red) hasRed = true;
        if (r.highlighted) hasHighlight = true;
        if (r.underline) hasUnderline = true;
        if (r.colored) hasColor = true;
        if (r.bold) {
          hasAnyBold = true;
          boldChars += clean.length;
        }
      });

      return {
        red: hasRed,
        highlighted: hasHighlight,
        underline: hasUnderline,
        colored: hasColor,
        fullBold: totalChars > 0 && (boldChars / totalChars) >= 0.7,
        anyBold: hasAnyBold
      };
    });

    var tiers = [
      { prop: 'red', kind: 'red' },
      { prop: 'highlighted', kind: 'highlighted' },
      { prop: 'underline', kind: 'underline' },
      { prop: 'colored', kind: 'colored' },
      { prop: 'fullBold', kind: 'bold' },
      { prop: 'anyBold', kind: 'bold' }
    ];

    for (var t = 0; t < tiers.length; t++) {
      var tier = tiers[t];
      var marked = [];
      for (var i = 0; i < scorePerOption.length; i++) {
        if (scorePerOption[i][tier.prop]) marked.push(i);
      }
      if (marked.length >= 1 && marked.length < scorePerOption.length) {
        return { indices: marked, kind: tier.kind };
      }
    }
    return { indices: [], kind: null };
  }

  function parseDocumentToQuiz(extracted, fileName) {
    var rawLines = Array.isArray(extracted.lines)
      ? extracted.lines
      : String(extracted.rawText || '').replace(/\r\n/g, '\n').split('\n');

    var richParagraphs = Array.isArray(extracted.richParagraphs) ? extracted.richParagraphs : null;
    var keySplit = extractAnswerKeySection(rawLines);
    var contentLines = keySplit.contentLines;
    var answerKeyMap = keySplit.answerKeyMap;

    // Expand inline options (A. ... B. ... C. ... D. ...) while slicing rich runs accurately
    var expandedItems = [];
    for (var i = 0; i < contentLines.length; i++) {
      var line = contentLines[i];
      var richRuns = richParagraphs && richParagraphs[i] ? richParagraphs[i].runs : null;
      var segments = splitInlineOptionSegments(line);
      segments.forEach(function (seg) {
        expandedItems.push({
          text: seg.text,
          runs: richRuns ? sliceRunsByRange(richRuns, seg.start, seg.end) : null
        });
      });
    }

    // Group into question blocks
    var qStartRegex = /^(?:(?:Câu\s*(?:hỏi\s*)?|Question\s*|Q\s*|Bài\s*)(\d+)\s*[:.)\-]?|(\d+)\s*[.)])\s*(.*)$/i;
    var blocks = [];
    var currentBlock = null;
    var sequentialNum = 0;

    expandedItems.forEach(function (entry) {
      var trimmed = entry.text.trim();
      if (!trimmed) return;

      var qm = trimmed.match(qStartRegex);
      if (qm) {
        // Avoid falsely splitting on numbered prose like "2024." inside options if currentBlock already has options and number jumps wildly
        var qNum = Number(qm[1] || qm[2]);
        var rest = (qm[3] || '').trim();
        var isExplicitPrefix = Boolean(qm[1]);
        var reasonableNumber = isExplicitPrefix || (qNum >= 1 && qNum <= 300);

        if (reasonableNumber && (!currentBlock || currentBlock.options.length >= 2 || isExplicitPrefix || qNum === sequentialNum + 1)) {
          if (currentBlock) blocks.push(currentBlock);
          sequentialNum = qNum;
          currentBlock = {
            number: qNum,
            promptLines: rest ? [rest] : [],
            options: [],
            optionRuns: [],
            starCorrect: [],
            explicitCorrect: [],
            explanationLines: [],
            inOptions: false,
            inExplanation: false
          };
          return;
        }
      }

      if (!currentBlock) return;

      // Option line: "A. ...", "*B. ...", "C) ...", "D*. ..."
      var optMatch = trimmed.match(/^(\*?)\s*([A-Fa-f])\s*(\*?)\s*[.)]\s*(.+)$/);
      if (optMatch) {
        currentBlock.inOptions = true;
        currentBlock.inExplanation = false;
        var hasStar = optMatch[1] === '*' || optMatch[3] === '*';
        var optBody = optMatch[4].trim();

        if (/\[\s*(?:Đúng|True|Correct)\s*\]|\(\s*(?:Đúng|True|Correct)\s*\)$/i.test(optBody)) {
          hasStar = true;
          optBody = optBody.replace(/\s*(?:\[\s*(?:Đúng|True|Correct)\s*\]|\(\s*(?:Đúng|True|Correct)\s*\))\s*$/i, '').trim();
        }

        var idx = currentBlock.options.length;
        if (idx < 6) {
          currentBlock.options.push(optBody);
          currentBlock.optionRuns.push(entry.runs);
          if (hasStar) currentBlock.starCorrect.push(idx);
        }
        return;
      }

      // Per-question answer line: "Đáp án: B", "Đ/A: A, C", "Chọn B", "Answer: D"
      var ansMatch = trimmed.match(/^(?:Đáp\s*án(?:\s*đúng)?|Dap\s*an|Đ\/A|Chọn|Answer)\s*[:\-]?\s*([A-Fa-f](?:\s*[,;/&\s]\s*[A-Fa-f])*)\s*\.?$/i);
      if (ansMatch) {
        var parsedAns = parseAnswerLetters(ansMatch[1]);
        parsedAns.forEach(function (idxVal) {
          if (currentBlock.explicitCorrect.indexOf(idxVal) === -1) {
            currentBlock.explicitCorrect.push(idxVal);
          }
        });
        currentBlock.inExplanation = false;
        return;
      }

      // Explanation line
      var expMatch = trimmed.match(/^(?:Giải\s*thích|Giai\s*thich|Lời\s*giải|Loi\s*giai|Hướng\s*dẫn|Explanation)\s*[:\-]\s*(.+)$/i);
      if (expMatch) {
        currentBlock.inExplanation = true;
        currentBlock.explanationLines.push(expMatch[1].trim());
        return;
      }

      // Continuation text
      if (currentBlock.inExplanation) {
        currentBlock.explanationLines.push(trimmed);
      } else if (!currentBlock.inOptions) {
        currentBlock.promptLines.push(trimmed);
      } else if (currentBlock.options.length > 0 && !/^(?:Câu|Question)/i.test(trimmed)) {
        // Wrapped continuation line of the last option
        var lastIdx = currentBlock.options.length - 1;
        currentBlock.options[lastIdx] += ' ' + trimmed;
      }
    });

    if (currentBlock) blocks.push(currentBlock);

    var questions = [];
    var warnings = [];
    var detectedCount = 0;
    var needsReviewCount = 0;

    blocks.forEach(function (blk, idx) {
      var qText = blk.promptLines.join('\n').trim();
      if (!qText || blk.options.length < 2) {
        warnings.push('Câu ' + (blk.number || idx + 1) + ' bị bỏ qua do thiếu nội dung hoặc có ít hơn 2 đáp án.');
        return;
      }

      var correctIndices = [];
      var answerSource = 'missing';

      if (blk.starCorrect.length > 0) {
        correctIndices = blk.starCorrect;
        answerSource = 'marker';
      } else if (blk.explicitCorrect.length > 0) {
        correctIndices = blk.explicitCorrect;
        answerSource = 'explicit';
      } else if (answerKeyMap[blk.number] && answerKeyMap[blk.number].length > 0) {
        correctIndices = answerKeyMap[blk.number];
        answerSource = 'key_table';
      } else {
        var fmtClue = analyzeOptionFormattingClue(blk.optionRuns);
        if (fmtClue.indices.length > 0) {
          correctIndices = fmtClue.indices;
          answerSource = fmtClue.kind ? 'format_' + fmtClue.kind : 'format';
        }
      }

      correctIndices = correctIndices.filter(function (val, pos, arr) {
        return val >= 0 && val < blk.options.length && arr.indexOf(val) === pos;
      });

      var needsReview = correctIndices.length === 0;
      if (needsReview) {
        needsReviewCount += 1;
      } else {
        detectedCount += 1;
      }

      var qType = correctIndices.length > 1 ? 'multiple' : 'single';
      if (
        blk.options.length === 2 &&
        blk.options[0].toLowerCase() === 'đúng' &&
        blk.options[1].toLowerCase() === 'sai'
      ) {
        qType = 'true_false';
      }

      questions.push({
        id: U.uid('q'),
        number: blk.number || questions.length + 1,
        type: qType,
        text: qText,
        imageUrl: '',
        options: blk.options,
        correctIndices: correctIndices,
        explanation: blk.explanationLines.join('\n').trim(),
        answerSource: answerSource,
        needsReview: needsReview
      });
    });

    if (questions.length === 0 && warnings.length === 0) {
      warnings.push('Không tìm thấy câu hỏi theo định dạng "Câu 1: ... A. ... B. ...". Bạn có thể xem lại văn bản trích xuất để chỉnh sửa nhanh.');
    }

    return {
      suggestedTitle: suggestTitleFromFileOrLines(fileName, rawLines),
      rawText: extracted.rawText || rawLines.join('\n'),
      questions: questions,
      stats: {
        total: questions.length,
        detectedCount: detectedCount,
        needsReviewCount: needsReviewCount
      },
      warnings: warnings
    };
  }

  function parseRawText(rawText, fileName) {
    var clean = String(rawText || '').replace(/\r\n/g, '\n');
    return parseDocumentToQuiz({ lines: clean.split('\n'), richParagraphs: null, rawText: clean }, fileName);
  }

  /* ------------------------------------------------------------------------
     Main File Entry Point
     ------------------------------------------------------------------------ */
  function readFileAsArrayBuffer(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function (e) { resolve(e.target.result); };
      reader.onerror = function () { reject(new Error('Không thể đọc tệp từ máy.')); };
      reader.readAsArrayBuffer(file);
    });
  }

  function readFileAsText(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function (e) { resolve(String(e.target.result || '')); };
      reader.onerror = function () { reject(new Error('Không thể đọc tệp văn bản.')); };
      reader.readAsText(file, 'utf-8');
    });
  }

  async function processFile(file) {
    if (!file) throw new Error('Vui lòng chọn một tệp hợp lệ.');
    if (file.size > MAX_FILE_BYTES) {
      throw new Error('Dung lượng tệp vượt quá giới hạn 15 MB.');
    }

    var name = String(file.name || '');
    var ext = name.toLowerCase().split('.').pop();
    var extracted;

    if (ext === 'docx') {
      var docxBuf = await readFileAsArrayBuffer(file);
      extracted = await extractDocx(docxBuf);
    } else if (ext === 'pdf') {
      var pdfBuf = await readFileAsArrayBuffer(file);
      extracted = await extractPdf(pdfBuf);
    } else if (ext === 'txt' || ext === 'md') {
      var txt = await readFileAsText(file);
      extracted = { lines: txt.replace(/\r\n/g, '\n').split('\n'), richParagraphs: null, rawText: txt };
    } else if (ext === 'doc') {
      var docBuf = await readFileAsArrayBuffer(file);
      var headerBytes = new Uint8Array(docBuf.slice(0, 8));
      var isOle2 = headerBytes[0] === 0xd0 && headerBytes[1] === 0xcf && headerBytes[2] === 0x11 && headerBytes[3] === 0xe0;
      if (isOle2) {
        throw new Error('Tệp .doc (Word 97–2003 nhị phân) chưa được hỗ trợ trực tiếp trên trình duyệt. Vui lòng mở bằng Word và chọn Lưu dưới dạng .docx hoặc .pdf rồi tải lên lại.');
      }
      var docTxt = decodeUtf8(new Uint8Array(docBuf)).replace(/<[^>]+>/g, '\n');
      extracted = { lines: docTxt.replace(/\r\n/g, '\n').split('\n'), richParagraphs: null, rawText: docTxt };
    } else {
      throw new Error('Định dạng .' + ext + ' chưa được hỗ trợ. Vui lòng chọn file Word (.docx), PDF (.pdf) hoặc văn bản (.txt).');
    }

    var parsed = parseDocumentToQuiz(extracted, name);
    parsed.fileName = name;
    parsed.fileType = ext.toUpperCase();
    return parsed;
  }

  QF.fileImport = {
    processFile: processFile,
    parseRawText: parseRawText
  };
})(window);
