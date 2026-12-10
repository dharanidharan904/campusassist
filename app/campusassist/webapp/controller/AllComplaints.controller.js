sap.ui.define([
  "campusassist/controller/BaseController",
  "sap/ui/model/json/JSONModel"
], function (BaseController, JSONModel) {
  "use strict";

  return BaseController.extend("campusassist.controller.AllComplaints", {
    onInit: function () {
      this.getView().setModel(new JSONModel({
        busy: false,
        all: [],
        filtered: [],
        search: "",
        statusFilter: "ALL",
        priorityFilter: "ALL",
        overdueOnly: false
      }), "alc");

      this.getRouter().getRoute("allComplaints").attachPatternMatched(this.onRefresh, this);
    },

    onRefresh: async function () {
      var m = this.getView().getModel("alc");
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
      var m = this.getView().getModel("alc");
      var q = (m.getProperty("/search") || "").trim().toLowerCase();
      var st = m.getProperty("/statusFilter");
      var pr = m.getProperty("/priorityFilter");
      var overdueOnly = m.getProperty("/overdueOnly");
      var rows = m.getProperty("/all") || [];
      var modelsRef = this.models;

      m.setProperty("/filtered", rows.filter(function (c) {
        if (st !== "ALL" && c.Status !== st) return false;
        if (pr !== "ALL" && c.Priority !== pr) return false;
        if (overdueOnly && !modelsRef.isOverdue(c.DueAt, c.Status)) return false;
        if (q) {
          var hay = ((c.ComplaintNumber || "") + " " + (c.Title || "") + " " + (c.StudentName || "") + " " + (c.AssignedStaffName || "") + " " + (c.DepartmentName || "")).toLowerCase();
          if (hay.indexOf(q) === -1) return false;
        }
        return true;
      }));
    },

    onOpenDetail: function (oEvent) {
      var id = oEvent.getSource().getBindingContext("alc").getProperty("ID");
      this.navTo("complaintDetail", { id: id });
    }
  });
});
