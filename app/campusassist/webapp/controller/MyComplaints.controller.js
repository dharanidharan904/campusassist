sap.ui.define([
  "campusassist/controller/BaseController",
  "sap/ui/model/json/JSONModel"
], function (BaseController, JSONModel) {
  "use strict";

  return BaseController.extend("campusassist.controller.MyComplaints", {
    onInit: function () {
      this.getView().setModel(new JSONModel({
        busy: false,
        all: [],
        filtered: [],
        search: "",
        statusFilter: "ALL",
        priorityFilter: "ALL"
      }), "mc");

      this.getRouter().getRoute("myComplaints").attachPatternMatched(this.onRefresh, this);
    },

    onRefresh: async function () {
      var m = this.getView().getModel("mc");
      m.setProperty("/busy", true);
      try {
        var res = await this.models.odataGet("Complaints?$orderby=CreatedAt desc");
        m.setProperty("/all", (res && res.value) || []);
        this.onApplyFilters();
      } catch (err) {
        this.showError(err);
      } finally {
        m.setProperty("/busy", false);
      }
    },

    onApplyFilters: function () {
      var m = this.getView().getModel("mc");
      var q = (m.getProperty("/search") || "").trim().toLowerCase();
      var st = m.getProperty("/statusFilter");
      var pr = m.getProperty("/priorityFilter");
      var rows = m.getProperty("/all") || [];

      var out = rows.filter(function (c) {
        if (st !== "ALL" && c.Status !== st) return false;
        if (pr !== "ALL" && c.Priority !== pr) return false;
        if (q) {
          var hay = ((c.ComplaintNumber || "") + " " + (c.Title || "") + " " + (c.Location || "") + " " + (c.Category || "")).toLowerCase();
          if (hay.indexOf(q) === -1) return false;
        }
        return true;
      });
      m.setProperty("/filtered", out);
    },

    onGoSubmit: function () {
      this.navTo("submitComplaint");
    },

    onOpenDetail: function (oEvent) {
      var id = oEvent.getSource().getBindingContext("mc").getProperty("ID");
      this.navTo("complaintDetail", { id: id });
    }
  });
});
