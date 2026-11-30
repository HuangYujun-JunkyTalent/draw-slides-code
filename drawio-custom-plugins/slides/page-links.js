// The links to the pages of a drawing in the text of a page, as Edit Link › Page of draw.io writes
// them, for the VS Code extension yujunhuang.drawslidescode.
//
// A link to a page is the address data:page/id,<id of the page>.  The link of a cell ends at a
// quote and the link of a label at an escaped quote, so the id ends at a quote, an ampersand, an
// angle bracket or a space.
//
// The script touches no object of draw.io.  It defines the global function pageLinkTargets, which
// returns the ids of the pages that a text links to, the global function replacePageLinks, which
// leads the links of a text to other pages, and the global PAGE_LINK_PREFIX, the start of the
// address.  The extension reads the links of the saved section files with it, the build reads the
// prefix, and the Slides list reads the links of the pages of the drawing and leads the links of a
// copy of a slide to the copies of its pages.
//
// The VS Code extension yujunhuang.drawslidescode loads this file from its own folder
// drawio-custom-plugins/slides/ before slide-navigator.plugin.js, as SLIDE_PLUGIN_USERS of
// src/DrawioClient/deckSession.ts lists them.
//
// Yujun Huang grants an additional permission for this file under section 7 of the GNU General
// Public License, version 3, in LICENSE-EXCEPTION.md of DrawSlidesCode.
var PAGE_LINK_PREFIX = 'data:page/id,';

function pageLinkPattern() {
  return /data:page\/id,([^"'&<>\s]+)/g;
}

// The ids of the pages that the text links to, each once, in the order of their first links.
function pageLinkTargets(text) {
  var link = pageLinkPattern();
  var targets = [];
  var match;

  while ((match = link.exec(String(text))) != null) {
    if (targets.indexOf(match[1]) < 0) {
      targets.push(match[1]);
    }
  }

  return targets;
}

// The text with each link to a page led to the id that target gives for the id of the page, and
// each link for which target gives null kept.
function replacePageLinks(text, target) {
  return String(text).replace(pageLinkPattern(), function (link, id) {
    var replacement = target(id);

    return replacement != null ? PAGE_LINK_PREFIX + replacement : link;
  });
}

// The tests of Node.js and the extension load the file through require, while the editor, where
// module is undefined, loads it as a script.
if (typeof module == 'object' && module.exports) {
  module.exports = {
    pageLinkTargets: pageLinkTargets,
    replacePageLinks: replacePageLinks,
    PAGE_LINK_PREFIX: PAGE_LINK_PREFIX
  };
}
