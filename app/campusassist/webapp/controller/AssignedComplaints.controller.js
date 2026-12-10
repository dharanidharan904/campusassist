sap.ui.define([
  "campusassist/controller/BaseController",
  "sap/ui/model/json/JSONModel"
], function (BaseController, JSONModel) {
  "use strict";

  return BaseController.extend("campusassist.controller.AssignedComplaints", {
    onInit: function () {
      this.getView().setModel(new JSONModel({
        busy: false,
        all: [],
        filtered: [],
        search: "",
        statusFilter: "ALL",
        priorityFilter: "ALL"
      }), "ac");

      this.getRouter().getRoute("assignedComplaints").attachPatternMatched(this.onRefresh, this);
    },

    onRefresh: async function () {
      var m = this.getView().getModel("ac");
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
      var m = this.getView().getModel("ac");
      var q = (m.getProperty("/search") || "").trim().toLowerCase();
      var st = m.getProperty("/statusFilter");
      var pr = m.getProperty("/priorityFilter");
      var rows = m.getProperty("/all") || [];

      m.setProperty("/filtered", rows.filter(function (c) {
        if (st !== "ALL" && c.Status !== st) return false;
        if (pr !== "ALL" && c.Priority !== pr) return false;
        if (q) {
          var hay = ((c.ComplaintNumber || "") + " " + (c.Title || "") + " " + (c.StudentName || "") + " " + (c.Location || "")).toLowerCase();
          if (hay.indexOf(q) === -1) return false;
        }
        return true;
      }));
    },

    onOpenDetail: function (oEvent) {
      var id = oEvent.getSource().getBindingContext("ac").getProperty("ID");
      this.navTo("staffComplaintDetail", { id: id });
    },

    onQuickStart: async function (oEvent) {
      var comp = oEvent.getSource().getBindingContext("ac").getObject();
      var m = this.getView().getModel("ac");
      m.setProperty("/busy", true);
      try {
        await this.models.odataPost("updateComplaintStatus", {
          ComplaintID: comp.ID,
          NewStatus: "In Progress",
          Comment: "Accepted and started investigation."
        });
        this.showToast(comp.ComplaintNumber + " moved to In Progress.");
        await this.onRefresh();
      } catch (err) {
        this.showError(err);
      } finally {
        m.setProperty("/busy", false);
      }
    }
  });
});
