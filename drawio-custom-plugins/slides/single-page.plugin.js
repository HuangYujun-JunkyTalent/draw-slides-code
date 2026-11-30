// Keeps the page view of the draw.io editor at one page for a slide, whatever the content
// reaches past the page.
//
// The editor draws as many copies of the page as cover the content, so a label or a shape that
// reaches past the edge of a slide adds a page beside it.  The build cuts every slide at the edge
// of its page, so content past the edge is hidden from the slide, and the extra page only gets
// in the way.  This plugin gives the graph a page layout of the one page at the origin when the
// page view is on and the page has the size of a slide, the setting "drawSlidesCode.slideSize" of the
// extension, which the extension gives in window.drawSlidesCodeSettings.  Content past the edge stays
// on the grey canvas, where it can still be selected and edited.  Every other page keeps the layout
// of the editor.  The wrap is a hook of graph-hooks.js, so a preview of the Slides list shows the
// one page of a slide as well.
//
// The VS Code extension yujunhuang.drawslidescode loads the plugin from its own folder
// drawio-custom-plugins/slides/ for every drawing whose setting "drawSlidesCode.slides" is true,
// without asking, after graph-hooks.js.
Draw.loadPlugin(function (ui) {
  var size = (window.drawSlidesCodeSettings || {}).slideSize || {};

  function keepOnePage(graph) {
    var getPageLayout = graph.getPageLayout;

    graph.getPageLayout = function () {
      var format = this.pageFormat;

      if (this.pageVisible && format != null && format.width == size.width &&
          format.height == size.height) {
        return new mxRectangle(0, 0, 1, 1);
      }

      return getPageLayout.apply(this, arguments);
    };
  }

  if (typeof addSlideGraphHook == 'function') {
    addSlideGraphHook(keepOnePage);
  }

  keepOnePage(ui.editor.graph);

  // Draws the background page again, for a page that the editor showed before the plugin ran.
  ui.editor.graph.refresh();
});
