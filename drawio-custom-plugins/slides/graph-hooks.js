// The changes that the slide plugins make to how a graph draws its cells, kept in one list so that a
// graph other than the graph of the editor draws the cells alike, for the slide plugins of the VS
// Code extension yujunhuang.drawslidescode.
//
// A plugin that wraps a function of the graph of the editor to change how it draws, such as the
// style of a cell or its label, registers the wrap as a hook, a function of a graph, and applies
// it to the graph of the editor itself.  A plugin that draws a page in a temporary graph of its
// own, such as the previews of slide-navigator.plugin.js, applies every hook to that graph, so a
// preview shows the pictures of the deck, the linked colors and the page of a slide as the editor
// does.
//
// The extension loads this file before the plugins that use it, as SLIDE_PLUGIN_USERS of
// src/DrawioClient/deckSession.ts lists them, and the script defines two global functions.
// addSlideGraphHook(hook) adds a hook to the list, and applySlideGraphHooks(graph, pageId, file)
// calls each hook of the list with the graph, the id of the page that the graph draws, and the
// section file of a saved page of another section file or null for a page of the drawing, in the
// order of registration.  A hook that depends on the page, such as the slide number of
// slide-numbers.plugin.js, reads the id and the file, because two section files may hold pages of
// one id.
//
// Yujun Huang grants an additional permission for this file under section 7 of the GNU General
// Public License, version 3, in LICENSE-EXCEPTION.md of DrawSlidesCode.
var addSlideGraphHook;
var applySlideGraphHooks;

(function () {
  var hooks = [];

  addSlideGraphHook = function (hook) {
    hooks.push(hook);
  };

  applySlideGraphHooks = function (graph, pageId, file) {
    hooks.forEach(function (hook) {
      try {
        hook(graph, pageId, file == null ? null : file);
      } catch (error) {
        console.error('graph-hooks.js: a hook failed on a graph', error);
      }
    });
  };
})();
