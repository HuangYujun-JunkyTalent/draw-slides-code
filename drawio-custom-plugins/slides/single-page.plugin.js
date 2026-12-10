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
// The editor takes the bounds of its background page from the page layout, but a temporary graph,
// such as that of a preview, takes them from getBackgroundPageBounds of the view of draw.io, which
// covers the content with pages of its own and never asks the page layout.  The hook therefore also
// gives the view the bounds of the one page, so that a preview, an export of the bounds of the
// background page, has the size of a slide and is not shrunk by content past the edge.
//
// The VS Code extension yujunhuang.drawslidescode loads the plugin from its own folder
// drawio-custom-plugins/slides/ for every drawing whose setting "drawSlidesCode.slides" is true,
// without asking, after graph-hooks.js.
Draw.loadPlugin(function (ui) {
  var size = (window.drawSlidesCodeSettings || {}).slideSize || {};

  function isSlidePage(graph) {
    var format = graph.pageFormat;

    return graph.pageVisible && format != null && format.width == size.width &&
      format.height == size.height;
  }

  function keepOnePage(graph) {
    var getPageLayout = graph.getPageLayout;
    var view = graph.view;
    var getBackgroundPageBounds = view.getBackgroundPageBounds;

    graph.getPageLayout = function () {
      if (isSlidePage(this)) {
        return new mxRectangle(0, 0, 1, 1);
      }

      return getPageLayout.apply(this, arguments);
    };

    view.getBackgroundPageBounds = function () {
      if (isSlidePage(this.graph)) {
        var page = this.graph.getPageSize();

        return new mxRectangle(this.scale * this.translate.x, this.scale * this.translate.y,
          this.scale * page.width, this.scale * page.height);
      }

      return getBackgroundPageBounds.apply(this, arguments);
    };
  }

  if (typeof addSlideGraphHook == 'function') {
    addSlideGraphHook(keepOnePage);
  }

  keepOnePage(ui.editor.graph);

  // Draws the background page again, for a page that the editor showed before the plugin ran.
  ui.editor.graph.refresh();
});
