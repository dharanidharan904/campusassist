sap.ui.define([
  "campusassist/controller/BaseController",
  "sap/ui/model/json/JSONModel"
], function (BaseController, JSONModel) {
  "use strict";

  return BaseController.extend("campusassist.controller.Reports", {
    onInit: function () {
      this.getView().setModel(new JSONModel({
        busy: false,
        stats: {},
        feedbacks: [],
        auditLogs: []
      }), "rp");

      this.getRouter().getRoute("reports").attachPatternMatched(this.onRefresh, this);
    },

    onRefresh: async function () {
      var m = this.getView().getModel("rp");
      m.setProperty("/busy", true);
      try {
        var res = await Promise.all([
          this.models.odataGet("getDashboardStats()"),
          this.models.odataGet("Feedback?$orderby=CreatedAt desc"),
          this.models.odataGet("AuditLogs?$orderby=CreatedAt desc&$top=100")
        ]);
        m.setProperty("/stats", res[0] || {});
        m.setProperty("/feedbacks", (res[1] && res[1].value) || []);
        m.setProperty("/auditLogs", (res[2] && res[2].value) || []);
      } catch (err) {
        this.showError(err);
      } finally {
        m.setProperty("/busy", false);
      }
    },

    onExport: function (sType) {
      window.open("/api/reports/export?type=" + encodeURIComponent(sType), "_blank");
    }
  });
});
