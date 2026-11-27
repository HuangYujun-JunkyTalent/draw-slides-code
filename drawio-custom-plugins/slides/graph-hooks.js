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
// The extension loads this file before deck-color-links.plugin.js, single-page.plugin.js,
// deck-pictures.plugin.js and slide-navigator.plugin.js, and the script defines two global
// functions.  addSlideGraphHook(hook) adds a hook to the list, and applySlideGraphHooks(graph)
// calls each hook of the list with the graph, in the order of registration.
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

  applySlideGraphHooks = function (graph) {
    hooks.forEach(function (hook) {
      try {
        hook(graph);
      } catch (error) {
        console.error('graph-hooks.js: a hook failed on a graph', error);
      }
    });
  };
})();
