sap.ui.define([
  "campusassist/controller/BaseController",
  "sap/ui/model/json/JSONModel"
], function (BaseController, JSONModel) {
  "use strict";

  return BaseController.extend("campusassist.controller.StaffDashboard", {
    onInit: function () {
      this.getView().setModel(new JSONModel({
        busy: false,
        stats: {},
        recentAssigned: [],
        priorityChartSvg: "",
        categoryChartSvg: ""
      }), "st");

      this.getRouter().getRoute("staffDashboard").attachPatternMatched(this.onRefresh, this);
    },

    onRefresh: async function () {
      var m = this.getView().getModel("st");
      m.setProperty("/busy", true);
      try {
        var res = await Promise.all([
          this.models.odataGet("getDashboardStats()"),
          this.models.odataGet("Complaints?$orderby=CreatedAt desc&$top=8")
        ]);
        var stats = res[0] || {};
        m.setProperty("/stats", stats);
        m.setProperty("/recentAssigned", (res[1] && res[1].value) || []);
        m.setProperty("/priorityChartSvg", this.models.buildHorizontalBarSvg(stats.ByPriority || [], "#df6e0c"));
        m.setProperty("/categoryChartSvg", this.models.buildHorizontalBarSvg(stats.ByCategory || [], "#0070f2"));
      } catch (err) {
        this.showError(err);
      } finally {
        m.setProperty("/busy", false);
      }
    },

    onGoAssigned: function () {
      this.navTo("assignedComplaints");
    },

    onOpenComplaint: function (oEvent) {
      var id = oEvent.getSource().getBindingContext("st").getProperty("ID");
      this.navTo("staffComplaintDetail", { id: id });
    }
  });
});
